using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using XNK.API.Filters;
using XNK.API.Security;
using XNK.API.Services;
using XNK.Core.DTOs;
using XNK.Core.Interfaces;
using XNK.Core.Security;
using XNK.Infrastructure.Data;
using XNK.Infrastructure.Repositories;
using XNK.Infrastructure.Services;

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: true);

// ========== Kestrel & Upload Limits Hardening ==========
builder.WebHost.ConfigureKestrel(options =>
{
    options.AddServerHeader = false; // Hide Kestrel server fingerprint
    options.Limits.MaxRequestBodySize = 16L * 1024 * 1024; // 16 MB envelope for strict 15 MB uploads
});

builder.Services.Configure<FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = 16L * 1024 * 1024;
    options.ValueLengthLimit = 2 * 1024 * 1024;
});

// ========== Response Compression (Brotli + Gzip Fastest for JSON APIs) ==========
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
    options.Providers.Add<BrotliCompressionProvider>();
    options.Providers.Add<GzipCompressionProvider>();
});
builder.Services.Configure<BrotliCompressionProviderOptions>(o => o.Level = CompressionLevel.Fastest);
builder.Services.Configure<GzipCompressionProviderOptions>(o => o.Level = CompressionLevel.Fastest);

// Support reverse proxy (Nginx / Cloudflare / Caddy on VPS) for real public client IP in Rate Limiter & Audit Log
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.ForwardLimit = 2;
    options.KnownNetworks.Clear();
    options.KnownProxies.Clear();
});

// ========== Rate Limiting (Login Brute-Force Guard + Global API Guard) ==========
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        context.HttpContext.Response.ContentType = "application/json; charset=utf-8";
        context.HttpContext.Response.Headers.RetryAfter = "60";
        var payload = JsonSerializer.Serialize(
            ApiResponse<object>.Error("Quá nhiều yêu cầu trong thời gian ngắn. Vui lòng chờ 1 phút rồi thử lại."),
            new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });
        await context.HttpContext.Response.WriteAsync(payload, cancellationToken);
    };

    // Strict login/auth rate limiter: max 5 attempts per minute per Public IP
    options.AddPolicy("LoginStrict", httpContext =>
    {
        var sec = httpContext.RequestServices.GetRequiredService<AdminSecurityService>();
        var ip = sec.ResolveClientPublicIp(httpContext);
        return RateLimitPartition.GetFixedWindowLimiter(ip, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 5,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
            AutoReplenishment = true
        });
    });

    // Global API rate limiter: 180 requests per minute per Public IP
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(httpContext =>
    {
        // Only throttle API endpoints; static frontend assets are exempt
        if (!httpContext.Request.Path.StartsWithSegments("/api"))
            return RateLimitPartition.GetNoLimiter("static");

        var sec = httpContext.RequestServices.GetRequiredService<AdminSecurityService>();
        var ip = sec.ResolveClientPublicIp(httpContext);
        return RateLimitPartition.GetFixedWindowLimiter(ip, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 180,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
            AutoReplenishment = true
        });
    });
});

// ========== Database ==========
builder.Services.AddHttpContextAccessor();
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

// ========== Repositories ==========
builder.Services.AddScoped<IUnitOfWork, UnitOfWork>();

// ========== Services ==========
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<ISearchService, SearchService>();
builder.Services.AddScoped<IExportPackExcelService, ExportPackExcelService>();
builder.Services.AddSingleton<ICloudStorageService>(sp =>
    new CloudflareR2Service(
        builder.Configuration,
        builder.Environment.ContentRootPath,
        sp.GetRequiredService<ILogger<CloudflareR2Service>>()));
builder.Services.AddSingleton<IFileService>(sp =>
{
    var uploadPath = builder.Configuration["FileStorage:UploadPath"]
        ?? Path.Combine(Directory.GetCurrentDirectory(), "uploads");
    return new FileService(
        uploadPath,
        sp.GetRequiredService<ICloudStorageService>(),
        sp.GetService<ILogger<FileService>>());
});
builder.Services.AddSingleton<AdminSecurityService>();
builder.Services.AddSingleton<BackupManagerService>();
builder.Services.AddSingleton<ScheduledBackupService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<ScheduledBackupService>());
builder.Services.AddSingleton<FcmPushService>();
builder.Services.AddSingleton<ScheduledFcmPushService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<ScheduledFcmPushService>());

// ========== JWT Authentication ==========
builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = builder.Configuration["Jwt:Issuer"],
        ValidAudience = builder.Configuration["Jwt:Audience"],
        IssuerSigningKey = new SymmetricSecurityKey(
            Encoding.UTF8.GetBytes(builder.Configuration["Jwt:Key"]!)),
        ClockSkew = TimeSpan.Zero
    };
});

builder.Services.AddAuthorization();

// ========== CORS (Configurable for Production VPS) ==========
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>();
if (allowedOrigins == null || allowedOrigins.Length == 0)
{
    allowedOrigins = new[] { "http://localhost:4200", "http://localhost:4201" };
}

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        policy.WithOrigins(allowedOrigins)
        .AllowAnyMethod()
        .AllowAnyHeader()
        .AllowCredentials()
        .SetPreflightMaxAge(TimeSpan.FromHours(12));
    });
});

// ========== Controllers & Strict Global RBAC Filter + Write-Invalidated Read Cache ==========
builder.Services.AddScoped<RbacAuthorizationFilter>();
builder.Services.AddSingleton<ApiReadCacheFilter>();
builder.Services.AddControllers(options =>
{
    options.Filters.AddService<RbacAuthorizationFilter>(order: 1);
    options.Filters.AddService<ApiReadCacheFilter>(order: 2);
})
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase;
        options.JsonSerializerOptions.DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull;
    });

// ========== Swagger ==========
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "XNK API",
        Version = "v1",
        Description = "Hệ thống Quản lý Xuất Nhập Khẩu"
    });
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        In = ParameterLocation.Header,
        Description = "Nhập JWT token",
        Name = "Authorization",
        Type = SecuritySchemeType.ApiKey,
        BearerFormat = "JWT",
        Scheme = "Bearer"
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

// Production startup check for JWT secret strength
if (!app.Environment.IsDevelopment())
{
    var jwtKey = app.Configuration["Jwt:Key"] ?? string.Empty;
    if (jwtKey.Length < 32 || jwtKey.Contains("SuperSecretKey", StringComparison.OrdinalIgnoreCase))
    {
        app.Logger.LogCritical("SECURITY WARNING: Jwt:Key is weak or using default development secret in Production! Set env var Jwt__Key (>= 32 random chars).");
    }
}

// ========== Security & Global Exception Middleware Pipeline ==========
app.UseForwardedHeaders();
app.UseResponseCompression();

// 0. Real Client Public IP Resolution + Live IP Ban Firewall Middleware (enforced before auth & controllers)
app.Use(async (context, next) =>
{
    var sec = context.RequestServices.GetRequiredService<AdminSecurityService>();
    var clientPublicIp = sec.ResolveClientPublicIp(context);
    context.Items["XnkResolvedPublicIp"] = clientPublicIp;

    var (isBanned, banEntry) = await sec.CheckIpBannedAsync(clientPublicIp, context.RequestServices);
    if (isBanned && banEntry != null)
    {
        _ = sec.IncrementBanHitAsync(banEntry.Id, context.RequestServices);
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        context.Response.ContentType = "application/json; charset=utf-8";
        var payload = JsonSerializer.Serialize(
            ApiResponse<object>.Error("Địa chỉ IP Public của bạn đã bị chặn truy cập bởi Quản trị viên hệ thống."),
            new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });
        await context.Response.WriteAsync(payload);
        return;
    }
    await next();
});

// 1. Global sanitized exception handler (NEVER leak stack traces or SQL internals to clients)
app.Use(async (context, next) =>
{
    try
    {
        await next();
    }
    catch (StorageQuotaExceededException ex)
    {
        if (!context.Response.HasStarted)
        {
            context.Response.StatusCode = StatusCodes.Status413PayloadTooLarge;
            context.Response.ContentType = "application/json; charset=utf-8";
            var payload = JsonSerializer.Serialize(
                ApiResponse<object>.Error(ex.Message),
                new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });
            await context.Response.WriteAsync(payload);
        }
    }
    catch (BadHttpRequestException ex) when (ex.StatusCode == StatusCodes.Status413PayloadTooLarge)
    {
        if (!context.Response.HasStarted)
        {
            context.Response.StatusCode = StatusCodes.Status413PayloadTooLarge;
            context.Response.ContentType = "application/json; charset=utf-8";
            var payload = JsonSerializer.Serialize(
                ApiResponse<object>.Error("Dung lượng tệp hoặc dữ liệu tải lên vượt quá giới hạn tối đa 15MB."),
                new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });
            await context.Response.WriteAsync(payload);
        }
    }
    catch (Exception ex)
    {
        var logger = context.RequestServices.GetRequiredService<ILogger<Program>>();
        logger.LogError(ex, "Unhandled server exception on {Method} {Path}", context.Request.Method, context.Request.Path);
        if (!context.Response.HasStarted)
        {
            context.Response.StatusCode = StatusCodes.Status500InternalServerError;
            context.Response.ContentType = "application/json; charset=utf-8";
            var payload = JsonSerializer.Serialize(
                ApiResponse<object>.Error("Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau hoặc liên hệ Quản trị viên."),
                new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });
            await context.Response.WriteAsync(payload);
        }
    }
});

// 2. Hardened Security Headers (Browser & Clickjacking / XSS / MIME / Referrer Protection)
var isDev = app.Environment.IsDevelopment();
var cspHeader = isDev
    ? "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: http://localhost:5000; connect-src 'self' http://localhost:5000 http://localhost:4200 https:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none';"
    : "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self' https:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; upgrade-insecure-requests;";

app.Use(async (context, next) =>
{
    var headers = context.Response.Headers;
    headers["X-Content-Type-Options"] = "nosniff";
    headers["X-Frame-Options"] = "DENY";
    headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=(), usb=()";
    headers["Cross-Origin-Opener-Policy"] = "same-origin";
    headers["Cross-Origin-Resource-Policy"] = isDev ? "same-site" : "same-origin";
    headers["X-Permitted-Cross-Domain-Policies"] = "none";
    headers["Content-Security-Policy"] = cspHeader;
    if (!isDev || context.Request.IsHttps)
    {
        headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
    }
    if (context.Request.Path.StartsWithSegments("/api/auth"))
    {
        headers["Cache-Control"] = "no-store, no-cache, must-revalidate";
        headers["Pragma"] = "no-cache";
    }
    await next();
});

// 3. Swagger UI ONLY in Development (disabled in Production VPS)
if (isDev)
{
    app.UseSwagger();
    app.UseSwaggerUI(c =>
    {
        c.SwaggerEndpoint("/swagger/v1/swagger.json", "XNK API v1");
        c.RoutePrefix = "swagger";
    });
}

var frontendPath = Path.GetFullPath(Path.Combine(builder.Environment.ContentRootPath, "../../frontend"));
if (Directory.Exists(frontendPath))
{
    var fileProvider = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(frontendPath);
    app.UseDefaultFiles(new DefaultFilesOptions
    {
        FileProvider = fileProvider
    });
    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = fileProvider
    });
}
else
{
    app.UseDefaultFiles();
    app.UseStaticFiles();
}

app.UseCors("AllowFrontend");
app.UseRateLimiter();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

if (Directory.Exists(frontendPath))
{
    var fileProvider = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(frontendPath);
    app.MapFallbackToFile("{*path:regex(^(?!api|swagger).*$)}", "index.html", new StaticFileOptions { FileProvider = fileProvider });
}
else
{
    app.MapFallbackToFile("{*path:regex(^(?!api|swagger).*$)}", "index.html");
}

// ========== Auto-migrate & Seed on startup ==========
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.Migrate();
    await db.Database.ExecuteSqlRawAsync(@"
        ALTER TABLE ""Shipments"" ADD COLUMN IF NOT EXISTS ""RequireCO"" boolean NOT NULL DEFAULT false;
        ALTER TABLE ""ShipmentItems"" ADD COLUMN IF NOT EXISTS ""SortOrder"" integer NOT NULL DEFAULT 0;
        ALTER TABLE ""ShipmentItems"" ADD COLUMN IF NOT EXISTS ""Packages"" integer NULL;

        ALTER TABLE ""Suppliers"" ADD COLUMN IF NOT EXISTS ""Fax"" varchar(50) NULL;
        ALTER TABLE ""Suppliers"" ADD COLUMN IF NOT EXISTS ""BankAccount"" varchar(120) NULL;
        ALTER TABLE ""Suppliers"" ADD COLUMN IF NOT EXISTS ""BankName"" varchar(200) NULL;
        ALTER TABLE ""Suppliers"" ADD COLUMN IF NOT EXISTS ""BankAddress"" varchar(400) NULL;
        ALTER TABLE ""Suppliers"" ADD COLUMN IF NOT EXISTS ""Representative"" varchar(150) NULL;
        ALTER TABLE ""Suppliers"" ADD COLUMN IF NOT EXISTS ""DefaultPortOfDestination"" varchar(200) NULL;
        ALTER TABLE ""Suppliers"" ADD COLUMN IF NOT EXISTS ""DefaultShippingTerm"" varchar(200) NULL;
        ALTER TABLE ""Suppliers"" ADD COLUMN IF NOT EXISTS ""ContractArt2Title"" varchar(150) NULL;
        ALTER TABLE ""Suppliers"" ADD COLUMN IF NOT EXISTS ""ContractArt2Body"" text NULL;
        ALTER TABLE ""Suppliers"" ADD COLUMN IF NOT EXISTS ""ContractArt3Title"" varchar(150) NULL;
        ALTER TABLE ""Suppliers"" ADD COLUMN IF NOT EXISTS ""ContractArt3Body"" text NULL;
        ALTER TABLE ""Suppliers"" ADD COLUMN IF NOT EXISTS ""ContractArt4Title"" varchar(150) NULL;
        ALTER TABLE ""Suppliers"" ADD COLUMN IF NOT EXISTS ""ContractArt4Body"" text NULL;

        ALTER TABLE ""Customers"" ADD COLUMN IF NOT EXISTS ""Fax"" varchar(50) NULL;
        ALTER TABLE ""Customers"" ADD COLUMN IF NOT EXISTS ""BankAccount"" varchar(120) NULL;
        ALTER TABLE ""Customers"" ADD COLUMN IF NOT EXISTS ""BankName"" varchar(200) NULL;
        ALTER TABLE ""Customers"" ADD COLUMN IF NOT EXISTS ""BankAddress"" varchar(400) NULL;
        ALTER TABLE ""Customers"" ADD COLUMN IF NOT EXISTS ""Representative"" varchar(150) NULL;
        ALTER TABLE ""Customers"" ADD COLUMN IF NOT EXISTS ""DefaultPortOfDestination"" varchar(200) NULL;
        ALTER TABLE ""Customers"" ADD COLUMN IF NOT EXISTS ""DefaultShippingTerm"" varchar(200) NULL;
        ALTER TABLE ""Customers"" ADD COLUMN IF NOT EXISTS ""ContractArt2Title"" varchar(150) NULL;
        ALTER TABLE ""Customers"" ADD COLUMN IF NOT EXISTS ""ContractArt2Body"" text NULL;
        ALTER TABLE ""Customers"" ADD COLUMN IF NOT EXISTS ""ContractArt3Title"" varchar(150) NULL;
        ALTER TABLE ""Customers"" ADD COLUMN IF NOT EXISTS ""ContractArt3Body"" text NULL;
        ALTER TABLE ""Customers"" ADD COLUMN IF NOT EXISTS ""ContractArt4Title"" varchar(150) NULL;
        ALTER TABLE ""Customers"" ADD COLUMN IF NOT EXISTS ""ContractArt4Body"" text NULL;

        CREATE TABLE IF NOT EXISTS ""CompanyProfiles"" (
            ""Id"" uuid NOT NULL PRIMARY KEY,
            ""CompanyName"" varchar(200) NOT NULL,
            ""CompanyNameCn"" varchar(200) NULL,
            ""CompanyNameVi"" varchar(250) NULL,
            ""TaxCode"" varchar(50) NULL,
            ""AddressLine1"" varchar(400) NULL,
            ""AddressLine2"" varchar(400) NULL,
            ""ShortAddress"" varchar(400) NULL,
            ""Tel"" varchar(60) NULL,
            ""Fax"" varchar(60) NULL,
            ""Email"" varchar(100) NULL,
            ""BankAccount"" varchar(120) NULL,
            ""BankName"" varchar(200) NULL,
            ""BankAddress"" varchar(400) NULL,
            ""SwiftCode"" varchar(50) NULL,
            ""Representative"" varchar(150) NULL,
            ""RepresentativeTitle"" varchar(100) NULL,
            ""DefaultMarksPrefix"" varchar(40) NULL,
            ""DefaultPortOfLoading"" varchar(200) NULL,
            ""IsDefault"" boolean NOT NULL DEFAULT false,
            ""Notes"" varchar(500) NULL,
            ""CreatedAt"" timestamp with time zone NOT NULL,
            ""UpdatedAt"" timestamp with time zone NULL,
            ""CreatedBy"" text NULL,
            ""UpdatedBy"" text NULL,
            ""IsDeleted"" boolean NOT NULL DEFAULT false
        );

        CREATE TABLE IF NOT EXISTS ""ExportDocumentPacks"" (
            ""Id"" uuid NOT NULL PRIMARY KEY,
            ""ShipmentId"" uuid NOT NULL REFERENCES ""Shipments""(""Id"") ON DELETE CASCADE,
            ""CompanyProfileId"" uuid NULL REFERENCES ""CompanyProfiles""(""Id"") ON DELETE SET NULL,
            ""ContractNo"" varchar(100) NOT NULL,
            ""DocumentDate"" timestamp with time zone NOT NULL,
            ""PackingDate"" timestamp with time zone NULL,
            ""SailingDate"" timestamp with time zone NULL,
            ""PortOfLoading"" varchar(200) NULL,
            ""PortOfDestination"" varchar(200) NULL,
            ""ShippingTerm"" varchar(200) NULL,
            ""ContainerNo"" varchar(100) NULL,
            ""SealNo"" varchar(100) NULL,
            ""NmPkgNo"" varchar(60) NULL,
            ""HideCno"" boolean NOT NULL DEFAULT false,
            ""CommodityHeader"" varchar(200) NULL,
            ""MarksPrefix"" varchar(40) NULL,
            ""DeliveryNoteNo"" varchar(80) NULL,
            ""DeliveryDate"" varchar(50) NULL,
            ""PoNo"" varchar(80) NULL,
            ""LicensePlate"" varchar(60) NULL,
            ""DeliveryCustomerName"" varchar(250) NULL,
            ""DeliveryTaxCode"" varchar(60) NULL,
            ""DeliveryAddress"" varchar(500) NULL,
            ""DeliveryTel"" varchar(60) NULL,
            ""DeliveryFax"" varchar(60) NULL,
            ""BuyerCompanyName"" varchar(250) NULL,
            ""BuyerAddress"" varchar(500) NULL,
            ""BuyerTel"" varchar(60) NULL,
            ""BuyerFax"" varchar(60) NULL,
            ""BuyerBankAccount"" varchar(120) NULL,
            ""BuyerBankName"" varchar(200) NULL,
            ""BuyerBankAddress"" varchar(400) NULL,
            ""BuyerRepresentative"" varchar(150) NULL,
            ""Art2Title"" varchar(150) NULL,
            ""Art2Body"" text NULL,
            ""Art3Title"" varchar(150) NULL,
            ""Art3Body"" text NULL,
            ""Art4Title"" varchar(150) NULL,
            ""Art4Body"" text NULL,
            ""Notes"" varchar(500) NULL,
            ""CreatedAt"" timestamp with time zone NOT NULL,
            ""UpdatedAt"" timestamp with time zone NULL,
            ""CreatedBy"" text NULL,
            ""UpdatedBy"" text NULL,
            ""IsDeleted"" boolean NOT NULL DEFAULT false
        );
        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_ExportDocumentPacks_ShipmentId"" ON ""ExportDocumentPacks""(""ShipmentId"");

        CREATE TABLE IF NOT EXISTS ""ExportPackingLots"" (
            ""Id"" uuid NOT NULL PRIMARY KEY,
            ""ExportDocumentPackId"" uuid NOT NULL REFERENCES ""ExportDocumentPacks""(""Id"") ON DELETE CASCADE,
            ""ShipmentItemId"" uuid NULL,
            ""ProductId"" uuid NULL,
            ""LotOrder"" integer NOT NULL DEFAULT 0,
            ""GoodsName"" varchar(300) NOT NULL,
            ""ItemCode"" varchar(100) NULL,
            ""ChineseName"" varchar(200) NULL,
            ""UnitPrice"" decimal(18,4) NOT NULL DEFAULT 0,
            ""ColorBelt"" varchar(100) NULL,
            ""ColorCone"" varchar(100) NULL,
            ""WeightPerCone"" decimal(18,4) NOT NULL DEFAULT 0,
            ""CartonRangeText"" varchar(150) NULL,
            ""CartonCount"" integer NOT NULL DEFAULT 0,
            ""TotalNetWeight"" decimal(18,4) NOT NULL DEFAULT 0,
            ""TotalGrossWeight"" decimal(18,4) NOT NULL DEFAULT 0,
            ""TotalAmount"" decimal(18,4) NOT NULL DEFAULT 0,
            ""CreatedAt"" timestamp with time zone NOT NULL,
            ""UpdatedAt"" timestamp with time zone NULL,
            ""CreatedBy"" text NULL,
            ""UpdatedBy"" text NULL,
            ""IsDeleted"" boolean NOT NULL DEFAULT false
        );
        CREATE INDEX IF NOT EXISTS ""IX_ExportPackingLots_PackOrder"" ON ""ExportPackingLots""(""ExportDocumentPackId"", ""LotOrder"");

        CREATE TABLE IF NOT EXISTS ""ExportPackingCartons"" (
            ""Id"" uuid NOT NULL PRIMARY KEY,
            ""ExportPackingLotId"" uuid NOT NULL REFERENCES ""ExportPackingLots""(""Id"") ON DELETE CASCADE,
            ""CartonNo"" integer NOT NULL,
            ""SortOrder"" integer NOT NULL DEFAULT 0,
            ""NetWeight"" decimal(18,4) NOT NULL DEFAULT 0,
            ""GrossWeight"" decimal(18,4) NOT NULL DEFAULT 0,
            ""ColorBelt"" varchar(100) NULL,
            ""ColorCone"" varchar(100) NULL,
            ""WeightPerCone"" decimal(18,4) NOT NULL DEFAULT 0,
            ""CreatedAt"" timestamp with time zone NOT NULL,
            ""UpdatedAt"" timestamp with time zone NULL,
            ""CreatedBy"" text NULL,
            ""UpdatedBy"" text NULL,
            ""IsDeleted"" boolean NOT NULL DEFAULT false
        );
        CREATE INDEX IF NOT EXISTS ""IX_ExportPackingCartons_LotSort"" ON ""ExportPackingCartons""(""ExportPackingLotId"", ""SortOrder"");

        CREATE TABLE IF NOT EXISTS ""ExportPackUploadHistories"" (
            ""Id"" uuid NOT NULL PRIMARY KEY,
            ""ExportDocumentPackId"" uuid NOT NULL REFERENCES ""ExportDocumentPacks""(""Id"") ON DELETE CASCADE,
            ""VersionNumber"" integer NOT NULL,
            ""OriginalFileName"" varchar(300) NOT NULL,
            ""StoredFilePath"" varchar(500) NOT NULL,
            ""FileSize"" bigint NOT NULL DEFAULT 0,
            ""LotCount"" integer NOT NULL DEFAULT 0,
            ""TotalCartons"" integer NOT NULL DEFAULT 0,
            ""TotalNetWeight"" decimal(18,4) NOT NULL DEFAULT 0,
            ""TotalGrossWeight"" decimal(18,4) NOT NULL DEFAULT 0,
            ""TotalValue"" decimal(18,4) NOT NULL DEFAULT 0,
            ""SnapshotJson"" text NULL,
            ""UploadedBy"" varchar(100) NULL,
            ""UploadedAt"" timestamp with time zone NOT NULL,
            ""CreatedAt"" timestamp with time zone NOT NULL,
            ""UpdatedAt"" timestamp with time zone NULL,
            ""CreatedBy"" text NULL,
            ""UpdatedBy"" text NULL,
            ""IsDeleted"" boolean NOT NULL DEFAULT false
        );
        CREATE INDEX IF NOT EXISTS ""IX_ExportPackUploadHistories_PackDate"" ON ""ExportPackUploadHistories""(""ExportDocumentPackId"", ""UploadedAt"");

        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""IsHidden"" boolean NOT NULL DEFAULT false;
        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""TokenVersion"" integer NOT NULL DEFAULT 1;

        CREATE TABLE IF NOT EXISTS admin_security_state (
            id integer PRIMARY KEY DEFAULT 1,
            admin_pin_hash text NULL,
            require_pin_on_enter boolean NOT NULL DEFAULT true,
            require_pin_on_critical boolean NOT NULL DEFAULT true,
            require_secret_key boolean NOT NULL DEFAULT false,
            elevation_timeout_minutes integer NOT NULL DEFAULT 15,
            updated_at timestamp with time zone NULL,
            updated_by varchar(100) NULL
        );
        INSERT INTO admin_security_state (id, require_pin_on_enter, require_pin_on_critical, require_secret_key, elevation_timeout_minutes)
        VALUES (1, true, true, false, 15)
        ON CONFLICT (id) DO NOTHING;

        CREATE TABLE IF NOT EXISTS admin_banned_ips (
            id uuid PRIMARY KEY,
            ip_address varchar(64) NOT NULL UNIQUE,
            reason varchar(500) NULL,
            banned_by varchar(100) NULL,
            banned_at timestamp with time zone NOT NULL DEFAULT NOW(),
            expires_at timestamp with time zone NULL,
            is_active boolean NOT NULL DEFAULT true,
            hit_count integer NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS ix_admin_banned_ips_active ON admin_banned_ips(is_active, ip_address);

        CREATE TABLE IF NOT EXISTS admin_announcements (
            id uuid PRIMARY KEY,
            title varchar(200) NOT NULL,
            message text NOT NULL,
            severity varchar(20) NOT NULL DEFAULT 'info',
            target_role varchar(50) NOT NULL DEFAULT 'ALL',
            is_active boolean NOT NULL DEFAULT true,
            is_pinned boolean NOT NULL DEFAULT false,
            starts_at timestamp with time zone NULL,
            expires_at timestamp with time zone NULL,
            created_by varchar(100) NULL,
            created_at timestamp with time zone NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS admin_platform_config (
            key varchar(64) PRIMARY KEY,
            value jsonb NOT NULL,
            updated_at timestamp with time zone NOT NULL DEFAULT NOW(),
            updated_by varchar(100) NULL
        );

        CREATE TABLE IF NOT EXISTS fcm_device_tokens (
            id uuid PRIMARY KEY,
            user_id uuid NOT NULL,
            role_name varchar(50) NOT NULL DEFAULT 'Staff',
            fcm_token text NOT NULL UNIQUE,
            platform varchar(20) NOT NULL DEFAULT 'android',
            device_name varchar(120) NULL,
            app_version varchar(30) NULL,
            is_active boolean NOT NULL DEFAULT true,
            created_at timestamp with time zone NOT NULL DEFAULT NOW(),
            updated_at timestamp with time zone NOT NULL DEFAULT NOW(),
            last_seen_at timestamp with time zone NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS ix_fcm_device_tokens_active_role ON fcm_device_tokens(is_active, role_name);
        CREATE INDEX IF NOT EXISTS ix_fcm_device_tokens_user ON fcm_device_tokens(user_id);

        CREATE TABLE IF NOT EXISTS fcm_push_logs (
            id uuid PRIMARY KEY,
            slot_key varchar(120) NOT NULL,
            rule_type varchar(40) NOT NULL,
            title varchar(200) NOT NULL,
            body text NOT NULL,
            shipment_id uuid NULL,
            target_count integer NOT NULL DEFAULT 0,
            success_count integer NOT NULL DEFAULT 0,
            fail_count integer NOT NULL DEFAULT 0,
            error_summary text NULL,
            triggered_by varchar(100) NULL,
            created_at timestamp with time zone NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS ix_fcm_push_logs_slot ON fcm_push_logs(slot_key);
        CREATE INDEX IF NOT EXISTS ix_fcm_push_logs_created ON fcm_push_logs(created_at DESC);

        CREATE TABLE IF NOT EXISTS shipment_timeline_notes (
            id uuid PRIMARY KEY,
            shipment_id uuid NOT NULL,
            text text NOT NULL,
            is_system boolean NOT NULL DEFAULT false,
            status_code varchar(40) NULL,
            milestone_date date NULL,
            created_by varchar(100) NULL,
            created_at timestamp with time zone NOT NULL DEFAULT NOW(),
            updated_at timestamp with time zone NULL,
            is_edited boolean NOT NULL DEFAULT false
        );
        CREATE INDEX IF NOT EXISTS ix_shipment_timeline_notes_ship_created
            ON shipment_timeline_notes(shipment_id, created_at DESC);

        -- Performance composite indexes (non-destructive, idempotent) for pagination, filters & dashboards
        CREATE INDEX IF NOT EXISTS ""IX_Shipments_IsDeleted_CreatedAt"" ON ""Shipments"" (""IsDeleted"", ""CreatedAt"" DESC);
        CREATE INDEX IF NOT EXISTS ""IX_Shipments_IsDeleted_Type_CreatedAt"" ON ""Shipments"" (""IsDeleted"", ""Type"", ""CreatedAt"" DESC);
        CREATE INDEX IF NOT EXISTS ""IX_Shipments_IsDeleted_Type_Status"" ON ""Shipments"" (""IsDeleted"", ""Type"", ""Status"");
        CREATE INDEX IF NOT EXISTS ""IX_Products_IsDeleted_CreatedAt"" ON ""Products"" (""IsDeleted"", ""CreatedAt"" DESC);
        CREATE INDEX IF NOT EXISTS ""IX_Suppliers_IsDeleted_CreatedAt"" ON ""Suppliers"" (""IsDeleted"", ""CreatedAt"" DESC);
        CREATE INDEX IF NOT EXISTS ""IX_Customers_IsDeleted_CreatedAt"" ON ""Customers"" (""IsDeleted"", ""CreatedAt"" DESC);
        CREATE INDEX IF NOT EXISTS ""IX_Invoices_IsDeleted_InvoiceDate"" ON ""Invoices"" (""IsDeleted"", ""InvoiceDate"" DESC);
        CREATE INDEX IF NOT EXISTS ""IX_Documents_IsDeleted_CreatedAt"" ON ""Documents"" (""IsDeleted"", ""CreatedAt"" DESC);
        CREATE INDEX IF NOT EXISTS ""IX_CustomsDeclarations_IsDeleted_CreatedAt"" ON ""CustomsDeclarations"" (""IsDeleted"", ""CreatedAt"" DESC);
        CREATE INDEX IF NOT EXISTS ""IX_AuditLogs_Module_Timestamp"" ON ""AuditLogs"" (""Module"", ""Timestamp"" DESC);
        CREATE INDEX IF NOT EXISTS ""IX_AuditLogs_Action_Timestamp"" ON ""AuditLogs"" (""Action"", ""Timestamp"" DESC);
        CREATE INDEX IF NOT EXISTS ""IX_PurchaseOrders_IsDeleted_PODate"" ON ""PurchaseOrders"" (""IsDeleted"", ""PODate"" DESC);
        CREATE INDEX IF NOT EXISTS ""IX_SalesOrders_IsDeleted_SODate"" ON ""SalesOrders"" (""IsDeleted"", ""SODate"" DESC);
    ");

    // Optional pg_trgm GIN indexes for fast ILIKE substring search (graceful skip if PG role lacks CREATE EXTENSION)
    try
    {
        await db.Database.ExecuteSqlRawAsync(@"
            CREATE EXTENSION IF NOT EXISTS pg_trgm;
            CREATE INDEX IF NOT EXISTS ""IX_Shipments_Code_Trgm"" ON ""Shipments"" USING gin (""ShipmentCode"" gin_trgm_ops);
            CREATE INDEX IF NOT EXISTS ""IX_Products_SKU_Trgm"" ON ""Products"" USING gin (""SKU"" gin_trgm_ops);
            CREATE INDEX IF NOT EXISTS ""IX_Products_Name_Trgm"" ON ""Products"" USING gin (""Name"" gin_trgm_ops);
            CREATE INDEX IF NOT EXISTS ""IX_Suppliers_CompanyName_Trgm"" ON ""Suppliers"" USING gin (""CompanyName"" gin_trgm_ops);
            CREATE INDEX IF NOT EXISTS ""IX_Customers_CompanyName_Trgm"" ON ""Customers"" USING gin (""CompanyName"" gin_trgm_ops);
            CREATE INDEX IF NOT EXISTS ""IX_Invoices_Number_Trgm"" ON ""Invoices"" USING gin (""InvoiceNumber"" gin_trgm_ops);
            CREATE INDEX IF NOT EXISTS ""IX_CustomsDeclarations_Number_Trgm"" ON ""CustomsDeclarations"" USING gin (""DeclarationNumber"" gin_trgm_ops);
        ");
    }
    catch (Exception trgmEx)
    {
        app.Logger.LogWarning(trgmEx, "pg_trgm extension or GIN trigram indexes skipped (insufficient privileges or unavailable); standard B-tree indexes remain active.");
    }
    await DbInitializer.SeedAsync(db);
    await DbInitializer.SeedExportDefaultsAsync(db);
    await DbInitializer.SeedRbacRolesAsync(db);
    var adminSec = app.Services.GetRequiredService<AdminSecurityService>();
    await adminSec.ReloadIpBanCacheInternalAsync(db);
    await adminSec.ReloadNavigationCacheInternalAsync(db);
    await adminSec.WarmPublicWanIpAsync();
}

app.Run();

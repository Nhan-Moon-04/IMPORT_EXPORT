using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.Caching.Memory;
using XNK.Infrastructure.Data;

namespace XNK.API.Filters;

/// <summary>
/// Write-invalidated in-memory read cache running AFTER RbacAuthorizationFilter.
/// Eliminates redundant PostgreSQL queries across Web &amp; Android clients on 1-vCPU VPS
/// while guaranteeing instant freshness via AppDbContext.DataVersion on every DB write.
/// </summary>
public sealed class ApiReadCacheFilter : IAsyncActionFilter
{
    private static readonly MemoryCache Cache = new(new MemoryCacheOptions
    {
        SizeLimit = 256
    });

    // Fixed 64-stripe lock pool prevents cache-miss stampede on concurrent requests with zero unbounded memory growth
    private static readonly SemaphoreSlim[] LockStripes = Enumerable.Range(0, 64)
        .Select(_ => new SemaphoreSlim(1, 1))
        .ToArray();

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull
    };

    private static readonly string[] CacheablePrefixes =
    {
        "/api/dashboard",
        "/api/shipments",
        "/api/invoices",
        "/api/packinglists",
        "/api/documents",
        "/api/customsdeclarations",
        "/api/products",
        "/api/suppliers",
        "/api/customers",
        "/api/companyprofiles",
        "/api/purchase-prices",
        "/api/sale-prices",
        "/api/orders"
    };

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var req = context.HttpContext.Request;
        if (!HttpMethods.IsGet(req.Method))
        {
            await next();
            return;
        }

        var path = (req.Path.Value ?? string.Empty).ToLowerInvariant();
        if (!IsCacheablePath(path))
        {
            await next();
            return;
        }

        var key = $"v{AppDbContext.DataVersion}:{path}{req.QueryString.Value}";
        if (TryServeCached(context, key))
            return;

        var stripe = LockStripes[(uint)key.GetHashCode() % (uint)LockStripes.Length];
        await stripe.WaitAsync(context.HttpContext.RequestAborted);
        try
        {
            // Re-check with fresh DataVersion in case a concurrent request populated or invalidated while waiting
            key = $"v{AppDbContext.DataVersion}:{path}{req.QueryString.Value}";
            if (TryServeCached(context, key))
                return;

            var executed = await next();
            if (executed.Exception == null && executed.Result is OkObjectResult ok && ok.Value != null)
            {
                var json = JsonSerializer.Serialize(ok.Value, JsonOpts);
                Cache.Set(key, json, new MemoryCacheEntryOptions
                {
                    AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(60),
                    Size = 1
                });
                context.HttpContext.Response.Headers["X-Cache"] = "MISS";
            }
        }
        finally
        {
            stripe.Release();
        }
    }

    private static bool TryServeCached(ActionExecutingContext context, string key)
    {
        if (Cache.TryGetValue(key, out string? cachedJson) && cachedJson != null)
        {
            context.HttpContext.Response.Headers["X-Cache"] = "HIT";
            context.Result = new ContentResult
            {
                Content = cachedJson,
                ContentType = "application/json; charset=utf-8",
                StatusCode = StatusCodes.Status200OK
            };
            return true;
        }
        return false;
    }

    private static bool IsCacheablePath(string lowerPath)
    {
        if (lowerPath.Contains("/download") ||
            lowerPath.Contains("/export") ||
            lowerPath.Contains("/xlsm") ||
            lowerPath.Contains("/pdf") ||
            lowerPath.Contains("/preview") ||
            lowerPath.Contains("/storage-status"))
        {
            return false;
        }

        foreach (var prefix in CacheablePrefixes)
        {
            if (lowerPath == prefix || lowerPath.StartsWith(prefix + "/", StringComparison.Ordinal))
                return true;
        }
        return false;
    }
}

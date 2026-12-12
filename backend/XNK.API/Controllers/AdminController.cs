using System.Security.Claims;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using XNK.API.Security;
using XNK.API.Services;
using XNK.Core.DTOs;
using XNK.Core.Entities;
using XNK.Core.Enums;
using XNK.Core.Security;
using XNK.Infrastructure.Data;

namespace XNK.API.Controllers;

[ApiController]
[Route("api/admin")]
public class AdminController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AdminSecurityService _security;
    private readonly ScheduledBackupService _backupService;
    private readonly BackupManagerService _backupManager;
    private readonly FcmPushService _fcmPush;
    private readonly ScheduledFcmPushService _fcmScheduler;
    private readonly IWebHostEnvironment _env;
    private readonly ILogger<AdminController> _logger;

    private const int BcryptWorkFactor = 12;
    private static readonly Regex HexColorRegex = new(@"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$", RegexOptions.Compiled);
    private static readonly Regex PinDigitsRegex = new(@"^\d{6,8}$", RegexOptions.Compiled);

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    public AdminController(
        AppDbContext db,
        AdminSecurityService security,
        ScheduledBackupService backupService,
        BackupManagerService backupManager,
        FcmPushService fcmPush,
        ScheduledFcmPushService fcmScheduler,
        IWebHostEnvironment env,
        ILogger<AdminController> logger)
    {
        _db = db;
        _security = security;
        _backupService = backupService;
        _backupManager = backupManager;
        _fcmPush = fcmPush;
        _fcmScheduler = fcmScheduler;
        _env = env;
        _logger = logger;
    }

    private string CurrentUsername => User.FindFirstValue(ClaimTypes.Name) ?? "admin";
    private string? CurrentUserIdStr => User.FindFirstValue(ClaimTypes.NameIdentifier);
    private Guid? CurrentUserId => Guid.TryParse(CurrentUserIdStr, out var g) ? g : null;
    private string ClientIp => _security.ResolveClientPublicIp(HttpContext);
    private string RawSocketIp => AdminSecurityService.NormalizeIp(HttpContext.Connection.RemoteIpAddress?.ToString());

    private string BrandingAssetsDir
    {
        get
        {
            var dir = Path.Combine(_env.ContentRootPath, "uploads", "Branding");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return dir;
        }
    }

    // =========================================================================
    // 1. PUBLIC RUNTIME BRANDING, ASSETS & ACTIVE USER PUSH ANNOUNCEMENTS
    // =========================================================================

    [AllowAnonymous]
    [HttpGet("public/branding")]
    public async Task<IActionResult> GetPublicBranding()
    {
        if (_security.TryGetCachedPublicBranding(out var cached) && cached != null)
            return Ok(ApiResponse<object>.Ok(cached));

        var branding = await LoadPlatformConfigAsync<AdminBrandingConfig>("branding") ?? new AdminBrandingConfig();
        var navigation = await LoadPlatformConfigAsync<AdminNavigationConfig>("navigation") ?? new AdminNavigationConfig();
        var payload = new { branding, navigation };
        _security.SetCachedPublicBranding(payload);
        return Ok(ApiResponse<object>.Ok(payload));
    }

    [AllowAnonymous]
    [HttpGet("public/asset/{fileName}")]
    public IActionResult GetBrandingAsset(string fileName)
    {
        var safeName = Path.GetFileName((fileName ?? string.Empty).Trim());
        if (string.IsNullOrWhiteSpace(safeName) || safeName.Contains("..") || safeName.IndexOfAny(new[] { '/', '\\' }) >= 0)
            return BadRequest();

        var rootFull = Path.GetFullPath(BrandingAssetsDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var fullPath = Path.GetFullPath(Path.Combine(rootFull, safeName));
        if (!fullPath.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase) || !System.IO.File.Exists(fullPath))
            return NotFound();

        var ext = Path.GetExtension(fullPath).ToLowerInvariant();
        var contentType = ext switch
        {
            ".png" => "image/png",
            ".jpg" or ".jpeg" => "image/jpeg",
            ".webp" => "image/webp",
            _ => "application/octet-stream"
        };

        Response.Headers.CacheControl = "public, max-age=3600";
        return PhysicalFile(fullPath, contentType);
    }

    [Authorize]
    [HttpGet("announcements/active")]
    public async Task<IActionResult> GetActiveAnnouncementsForUser()
    {
        var roleName = User.FindFirstValue(ClaimTypes.Role) ?? "Staff";
        if (_security.TryGetCachedAnnouncements(roleName, out var cached) && cached != null)
            return Ok(ApiResponse<object>.Ok(cached));

        var conn = await OpenConnAsync();
        var list = new List<object>();

        await using var cmd = new NpgsqlCommand(@"
            SELECT id, title, message, severity, target_role, is_pinned, starts_at, expires_at, created_by, created_at
            FROM admin_announcements
            WHERE is_active = true
              AND (starts_at IS NULL OR starts_at <= NOW())
              AND (expires_at IS NULL OR expires_at > NOW())
              AND (UPPER(target_role) = 'ALL' OR LOWER(target_role) = LOWER(@role))
            ORDER BY is_pinned DESC, created_at DESC
            LIMIT 10;", conn);
        cmd.Parameters.AddWithValue("role", roleName);

        await using var r = await cmd.ExecuteReaderAsync();
        while (await r.ReadAsync())
        {
            list.Add(new
            {
                id = r.GetGuid(0),
                title = r.GetString(1),
                message = r.GetString(2),
                severity = r.GetString(3),
                targetRole = r.GetString(4),
                isPinned = r.GetBoolean(5),
                startsAt = r.IsDBNull(6) ? (DateTime?)null : r.GetDateTime(6),
                expiresAt = r.IsDBNull(7) ? (DateTime?)null : r.GetDateTime(7),
                createdBy = r.IsDBNull(8) ? "admin" : r.GetString(8),
                createdAt = r.GetDateTime(9)
            });
        }

        _security.SetCachedAnnouncements(roleName, list);
        return Ok(ApiResponse<object>.Ok(list));
    }

    // =========================================================================
    // 2. ADMIN STEP-UP SECURITY GATE (PIN / PASSWORD / SECRET KEY + ELEVATION TOKEN)
    // =========================================================================

    [Authorize]
    [HttpGet("security/status")]
    public async Task<IActionResult> GetSecurityStatus()
    {
        Response.Headers.CacheControl = "no-store";
        var dbAdmin = await VerifyAdminDbUserAsync();
        if (dbAdmin == null)
            return StatusCode(403, ApiResponse<object>.Error("Chỉ Quản trị viên (Admin) mới được phép truy cập."));

        var (policy, _) = await _security.LoadPolicyAsync(_db);
        var elevToken = Request.Headers["X-Admin-Elevation-Token"].FirstOrDefault();
        var (valid, payload, _) = _security.ValidateElevationToken(elevToken, dbAdmin.Id, ClientIp);

        return Ok(ApiResponse<object>.Ok(new
        {
            isAdmin = true,
            unlocked = valid,
            expiresAt = valid && payload != null ? DateTimeOffset.FromUnixTimeSeconds(payload.Exp).UtcDateTime : (DateTime?)null,
            clientIp = ClientIp,
            isPublicIp = AdminSecurityService.IsPublicIpAddress(ClientIp),
            socketIp = RawSocketIp,
            policy
        }));
    }

    [Authorize]
    [EnableRateLimiting("LoginStrict")]
    [HttpPost("security/unlock")]
    public async Task<IActionResult> UnlockAdminVault([FromBody] AdminUnlockRequest dto)
    {
        Response.Headers.CacheControl = "no-store";
        var dbAdmin = await VerifyAdminDbUserAsync();
        if (dbAdmin == null)
            return StatusCode(403, ApiResponse<object>.Error("Chỉ Quản trị viên (Admin) mới có quyền mở khóa Trung tâm Quản trị."));

        var (policy, pinHash) = await _security.LoadPolicyAsync(_db);
        var credential = (dto?.Credential ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(credential))
            return BadRequest(ApiResponse<object>.Error("Vui lòng nhập mã PIN quản trị hoặc mật khẩu tài khoản Admin."));

        // Optional Server Master Secret Key verification (never stored on frontend)
        if (policy.RequireSecretKey && policy.ServerSecretKeyConfigured)
        {
            if (!_security.VerifyMasterPassphrase(dto?.SecretKey))
            {
                await RecordAdminAuditAsync(AuditAction.Login, "AdminSecurity", "VaultUnlockFailed",
                    $"Mở khóa Admin Vault thất bại: Secret Key không khớp (@{dbAdmin.Username} · IP {ClientIp})");
                return StatusCode(403, ApiResponse<object>.Error("Secret Key quản trị không chính xác."));
            }
        }

        var mode = (dto?.Mode ?? "auto").Trim().ToLowerInvariant();
        bool verified = false;
        string methodLabel;

        if (mode == "pin")
        {
            if (string.IsNullOrWhiteSpace(pinHash))
                return BadRequest(ApiResponse<object>.Error("Chưa thiết lập mã PIN quản trị. Hãy mở khóa bằng mật khẩu tài khoản để tạo mã PIN."));
            verified = BCrypt.Net.BCrypt.Verify(credential, pinHash);
            methodLabel = "PIN";
        }
        else if (mode == "password")
        {
            verified = BCrypt.Net.BCrypt.Verify(credential, dbAdmin.PasswordHash);
            methodLabel = "Password";
        }
        else
        {
            if (!string.IsNullOrWhiteSpace(pinHash) && BCrypt.Net.BCrypt.Verify(credential, pinHash))
            {
                verified = true;
                methodLabel = "PIN";
            }
            else if (BCrypt.Net.BCrypt.Verify(credential, dbAdmin.PasswordHash))
            {
                verified = true;
                methodLabel = "Password";
            }
            else
            {
                methodLabel = "Unknown";
            }
        }

        if (!verified)
        {
            await RecordAdminAuditAsync(AuditAction.Login, "AdminSecurity", "VaultUnlockFailed",
                $"Nhập sai mã PIN / mật khẩu khi mở khóa Admin Vault (@{dbAdmin.Username} · IP {ClientIp})");
            return Unauthorized(ApiResponse<object>.Error("Mã PIN quản trị hoặc mật khẩu không chính xác."));
        }

        var (token, expiresAtUtc, _) = _security.IssueElevationToken(dbAdmin.Id, ClientIp, policy.ElevationTimeoutMinutes);
        await RecordAdminAuditAsync(AuditAction.Login, "AdminSecurity", "VaultUnlocked",
            $"Mở khóa Trung tâm Quản trị thành công bằng {methodLabel} (@{dbAdmin.Username} · IP {ClientIp} · Hạn {policy.ElevationTimeoutMinutes} phút)");

        return Ok(ApiResponse<object>.Ok(new
        {
            elevatedToken = token,
            expiresAt = expiresAtUtc,
            method = methodLabel,
            policy
        }, "Đã mở khóa phiên Quản trị viên bảo mật."));
    }

    [Authorize]
    [HttpPost("security/lock")]
    public async Task<IActionResult> LockAdminVault()
    {
        var elevToken = Request.Headers["X-Admin-Elevation-Token"].FirstOrDefault();
        _security.RevokeElevationToken(elevToken);
        await RecordAdminAuditAsync(AuditAction.Logout, "AdminSecurity", "VaultLocked",
            $"Đã khóa thủ công Trung tâm Quản trị (@{CurrentUsername})");
        return Ok(ApiResponse<object>.Ok(null!, "Đã khóa phiên Quản trị viên."));
    }

    [Authorize]
    [AdminElevated(requirePinConfirm: true)]
    [HttpPut("security/policy")]
    public async Task<IActionResult> UpdateSecurityPolicy([FromBody] AdminSecurityPolicyUpdateDto dto)
    {
        if (dto == null) return BadRequest(ApiResponse<object>.Error("Dữ liệu không hợp lệ."));

        string? newPinHash = null;
        if (!string.IsNullOrWhiteSpace(dto.NewPin))
        {
            var trimmedPin = dto.NewPin.Trim();
            if (!PinDigitsRegex.IsMatch(trimmedPin))
                return BadRequest(ApiResponse<object>.Error("Mã PIN quản trị phải gồm đúng 6 đến 8 chữ số (0-9)."));
            newPinHash = BCrypt.Net.BCrypt.HashPassword(trimmedPin, workFactor: BcryptWorkFactor);
        }

        var timeout = Math.Clamp(dto.ElevationTimeoutMinutes <= 0 ? 15 : dto.ElevationTimeoutMinutes, 5, 120);
        await _security.SavePolicyAsync(
            _db,
            newPinHash: newPinHash,
            clearPin: dto.ClearPin,
            requirePinOnEnter: dto.RequirePinOnEnter,
            requirePinOnCritical: dto.RequirePinOnCritical,
            requireSecretKey: dto.RequireSecretKey && _security.HasServerMasterPassphrase,
            elevationTimeoutMinutes: timeout,
            updatedBy: CurrentUsername);

        var (updatedPolicy, _) = await _security.LoadPolicyAsync(_db);
        await RecordAdminAuditAsync(AuditAction.Update, "AdminSecurity", "SecurityPolicy",
            $"Cập nhật chính sách bảo mật Admin (PIN={(newPinHash != null ? "Đổi mới" : dto.ClearPin ? "Gỡ bỏ" : "Giữ nguyên")}, Timeout={timeout}m, ConfirmCritical={dto.RequirePinOnCritical})");

        return Ok(ApiResponse<AdminSecurityPolicyDto>.Ok(updatedPolicy, "Đã cập nhật chính sách bảo mật & mã PIN Quản trị viên."));
    }

    // =========================================================================
    // 3. EXECUTIVE REVENUE, USER & SYSTEM ANALYTICS
    // =========================================================================

    [Authorize]
    [AdminElevated]
    [HttpGet("analytics/overview")]
    public async Task<IActionResult> GetAnalyticsOverview([FromQuery] int? year)
    {
        var targetYear = year ?? DateTime.UtcNow.Year;
        var shipments = await _db.Shipments
            .AsNoTracking()
            .Include(s => s.Supplier)
            .Include(s => s.Customer)
            .Where(s => !s.IsDeleted && s.Status != ShipmentStatus.Cancelled)
            .ToListAsync();

        var customs = await _db.CustomsDeclarations
            .AsNoTracking()
            .Where(c => !c.IsDeleted)
            .ToListAsync();

        var users = await _db.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .Where(u => !u.IsDeleted)
            .ToListAsync();

        decimal totalImportUsd = 0, totalExportUsd = 0, totalImportVnd = 0, totalExportVnd = 0;
        decimal totalImportKg = 0, totalExportKg = 0;
        var monthlyImportUsd = new decimal[12];
        var monthlyExportUsd = new decimal[12];
        var monthlyImportKg = new decimal[12];
        var monthlyExportKg = new decimal[12];

        var topSuppliers = new Dictionary<string, (decimal Usd, decimal Kg, int Count)>(StringComparer.OrdinalIgnoreCase);
        var topCustomers = new Dictionary<string, (decimal Usd, decimal Kg, int Count)>(StringComparer.OrdinalIgnoreCase);

        foreach (var s in shipments)
        {
            var isExp = s.Type == ShipmentType.Export;
            var isVnd = string.Equals(s.Currency, "VND", StringComparison.OrdinalIgnoreCase);
            var val = s.TotalValue ?? 0m;
            var kg = s.TotalQuantity ?? 0m;

            if (isExp)
            {
                totalExportKg += kg;
                if (isVnd) totalExportVnd += val;
                else totalExportUsd += val;
            }
            else
            {
                totalImportKg += kg;
                if (isVnd) totalImportVnd += val;
                else totalImportUsd += val;
            }

            var dt = s.ExpectedDate ?? s.CreatedAt;
            if (dt.Year == targetYear)
            {
                var idx = Math.Clamp(dt.Month - 1, 0, 11);
                if (isExp)
                {
                    if (!isVnd) monthlyExportUsd[idx] += val;
                    monthlyExportKg[idx] += kg;
                }
                else
                {
                    if (!isVnd) monthlyImportUsd[idx] += val;
                    monthlyImportKg[idx] += kg;
                }
            }

            if (isExp && !string.IsNullOrWhiteSpace(s.Customer?.CompanyName))
            {
                var k = s.Customer.CompanyName.Trim();
                topCustomers.TryGetValue(k, out var cur);
                topCustomers[k] = (cur.Usd + (isVnd ? 0 : val), cur.Kg + kg, cur.Count + 1);
            }
            else if (!isExp && !string.IsNullOrWhiteSpace(s.Supplier?.CompanyName))
            {
                var k = s.Supplier.CompanyName.Trim();
                topSuppliers.TryGetValue(k, out var cur);
                topSuppliers[k] = (cur.Usd + (isVnd ? 0 : val), cur.Kg + kg, cur.Count + 1);
            }
        }

        // User & security telemetry
        var since7d = DateTime.UtcNow.AddDays(-7);
        var since24h = DateTime.UtcNow.AddHours(-24);
        var logins7d = await _db.AuditLogs.CountAsync(a => a.Action == AuditAction.Login && a.Timestamp >= since7d);
        var actions24h = await _db.AuditLogs.CountAsync(a => a.Timestamp >= since24h);

        var conn = await OpenConnAsync();
        long dbSizeBytes = 0;
        int activeBansCount = 0;
        int activeAnnouncementsCount = 0;

        await using (var cmd = new NpgsqlCommand(@"
            SELECT
                pg_database_size(current_database()),
                (SELECT COUNT(*)::int FROM admin_banned_ips WHERE is_active = true AND (expires_at IS NULL OR expires_at > NOW())),
                (SELECT COUNT(*)::int FROM admin_announcements WHERE is_active = true AND (expires_at IS NULL OR expires_at > NOW()));", conn))
        await using (var r = await cmd.ExecuteReaderAsync())
        {
            if (await r.ReadAsync())
            {
                dbSizeBytes = r.GetInt64(0);
                activeBansCount = r.GetInt32(1);
                activeAnnouncementsCount = r.GetInt32(2);
            }
        }

        var roleBreakdown = users
            .GroupBy(u => u.Role?.Name ?? "Staff")
            .Select(g => new { role = g.Key, count = g.Count(), active = g.Count(x => x.IsActive), hidden = g.Count(x => x.IsHidden) })
            .OrderByDescending(x => x.count)
            .ToList();

        return Ok(ApiResponse<object>.Ok(new
        {
            year = targetYear,
            revenue = new
            {
                totalImportUsd,
                totalExportUsd,
                tradeBalanceUsd = totalExportUsd - totalImportUsd,
                totalImportVnd,
                totalExportVnd,
                totalImportKg,
                totalExportKg,
                totalShipments = shipments.Count,
                importShipments = shipments.Count(s => s.Type == ShipmentType.Import),
                exportShipments = shipments.Count(s => s.Type == ShipmentType.Export),
                totalCustomsDeclarations = customs.Count
            },
            monthly = Enumerable.Range(0, 12).Select(i => new
            {
                month = i + 1,
                importUsd = Math.Round(monthlyImportUsd[i], 2),
                exportUsd = Math.Round(monthlyExportUsd[i], 2),
                importKg = Math.Round(monthlyImportKg[i], 2),
                exportKg = Math.Round(monthlyExportKg[i], 2)
            }),
            topCustomers = topCustomers.OrderByDescending(kv => kv.Value.Usd).Take(6)
                .Select(kv => new { name = kv.Key, usd = Math.Round(kv.Value.Usd, 2), kg = Math.Round(kv.Value.Kg, 1), count = kv.Value.Count }),
            topSuppliers = topSuppliers.OrderByDescending(kv => kv.Value.Usd).Take(6)
                .Select(kv => new { name = kv.Key, usd = Math.Round(kv.Value.Usd, 2), kg = Math.Round(kv.Value.Kg, 1), count = kv.Value.Count }),
            users = new
            {
                total = users.Count,
                active = users.Count(u => u.IsActive),
                blocked = users.Count(u => !u.IsActive),
                hidden = users.Count(u => u.IsHidden),
                loggedIn7d = users.Count(u => u.LastLoginAt >= since7d),
                logins7d,
                actions24h,
                roleBreakdown
            },
            system = new
            {
                dbSizeBytes,
                activeBansCount,
                activeAnnouncementsCount,
                serverTimeUtc = DateTime.UtcNow
            }
        }));
    }

    // =========================================================================
    // 4. ADVANCED USER CONTROL (EDIT, BLOCK, HIDE/UNHIDE, FORCE LOGOUT, ACTIVITY)
    // =========================================================================

    [Authorize]
    [AdminElevated]
    [HttpGet("users")]
    public async Task<IActionResult> GetAllUsersForAdmin()
    {
        var users = await _db.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .Where(u => !u.IsDeleted)
            .OrderBy(u => u.Username)
            .ToListAsync();

        var roles = await _db.Roles
            .AsNoTracking()
            .Where(r => !r.IsDeleted)
            .OrderBy(r => r.Name)
            .Select(r => new { r.Id, r.Name, r.Description })
            .ToListAsync();

        // Aggregate audit stats per username
        var logStats = await _db.AuditLogs
            .AsNoTracking()
            .Where(a => a.UserName != null)
            .GroupBy(a => a.UserName!)
            .Select(g => new
            {
                userName = g.Key,
                totalActions = g.Count(),
                loginCount = g.Count(x => x.Action == AuditAction.Login),
                lastIp = g.OrderByDescending(x => x.Timestamp).Select(x => x.IpAddress).FirstOrDefault(),
                lastActivityAt = g.Max(x => x.Timestamp)
            })
            .ToDictionaryAsync(x => x.userName, StringComparer.OrdinalIgnoreCase);

        var items = users.Select(u =>
        {
            logStats.TryGetValue(u.Username, out var st);
            return new
            {
                u.Id,
                u.Username,
                u.FullName,
                u.Email,
                u.Phone,
                u.Department,
                u.Position,
                u.IsActive,
                u.IsHidden,
                u.TokenVersion,
                u.RoleId,
                roleName = u.Role?.Name ?? "Staff",
                u.LastLoginAt,
                u.CreatedAt,
                totalActions = st?.totalActions ?? 0,
                loginCount = st?.loginCount ?? 0,
                lastIp = st?.lastIp,
                lastActivityAt = st?.lastActivityAt
            };
        }).ToList();

        return Ok(ApiResponse<object>.Ok(new { users = items, roles }));
    }

    [Authorize]
    [AdminElevated(requirePinConfirm: true)]
    [HttpPut("users/{id:guid}")]
    public async Task<IActionResult> AdminUpdateUser(Guid id, [FromBody] AdminEditUserDto dto)
    {
        var user = await _db.Users.Include(u => u.Role).FirstOrDefaultAsync(u => u.Id == id && !u.IsDeleted);
        if (user == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy tài khoản."));

        if (CurrentUserId == id && !dto.IsActive)
            return BadRequest(ApiResponse<object>.Error("Không thể tự khóa tài khoản Admin đang đăng nhập."));

        var role = await _db.Roles.FindAsync(dto.RoleId);
        if (role == null) return BadRequest(ApiResponse<object>.Error("Vai trò không tồn tại."));

        if (CurrentUserId == id && !string.Equals(role.Name, "Admin", StringComparison.OrdinalIgnoreCase))
            return BadRequest(ApiResponse<object>.Error("Không thể tự hạ quyền tài khoản Admin của chính bạn."));

        var emailNorm = (dto.Email ?? string.Empty).Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(emailNorm))
            return BadRequest(ApiResponse<object>.Error("Email không được để trống."));
        if (await _db.Users.AnyAsync(u => u.Email.ToLower() == emailNorm && u.Id != id && !u.IsDeleted))
            return BadRequest(ApiResponse<object>.Error("Email đã được sử dụng bởi tài khoản khác."));

        var roleChanged = user.RoleId != role.Id;
        var blockedNow = user.IsActive && !dto.IsActive;

        user.FullName = (dto.FullName ?? user.FullName).Trim();
        user.Email = dto.Email!.Trim();
        user.Phone = dto.Phone?.Trim();
        user.Department = dto.Department?.Trim();
        user.Position = dto.Position?.Trim();
        user.RoleId = role.Id;
        user.IsActive = dto.IsActive;
        user.IsHidden = dto.IsHidden;
        user.UpdatedAt = DateTime.UtcNow;
        user.UpdatedBy = CurrentUsername;

        if (blockedNow || roleChanged)
        {
            user.TokenVersion++;
            if (blockedNow)
            {
                user.RefreshToken = null;
                user.RefreshTokenExpiryTime = null;
            }
        }

        await _db.SaveChangesAsync();
        await RecordAdminAuditAsync(AuditAction.Update, "AdminUsers", "User",
            $"Admin cập nhật @{user.Username} (Role={role.Name}, Active={user.IsActive}, Hidden={user.IsHidden})", user.Id);

        return Ok(ApiResponse<object>.Ok(new { user.Id, user.IsActive, user.IsHidden, roleName = role.Name },
            $"Đã cập nhật tài khoản @{user.Username}."));
    }

    [Authorize]
    [AdminElevated(requirePinConfirm: true)]
    [HttpPatch("users/{id:guid}/block")]
    public async Task<IActionResult> ToggleBlockUser(Guid id, [FromBody] AdminToggleFlagDto? dto)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id && !u.IsDeleted);
        if (user == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy tài khoản."));
        if (CurrentUserId == id)
            return BadRequest(ApiResponse<object>.Error("Không thể tự khóa tài khoản Admin đang đăng nhập."));

        var nextBlocked = dto?.Value ?? user.IsActive; // true = block (IsActive=false)
        user.IsActive = !nextBlocked;
        user.TokenVersion++;
        if (nextBlocked)
        {
            user.RefreshToken = null;
            user.RefreshTokenExpiryTime = null;
        }
        user.UpdatedAt = DateTime.UtcNow;
        user.UpdatedBy = CurrentUsername;
        await _db.SaveChangesAsync();

        await RecordAdminAuditAsync(AuditAction.Update, "AdminUsers", "User",
            nextBlocked ? $"Admin khóa (Block) tài khoản @{user.Username}" : $"Admin mở khóa tài khoản @{user.Username}", user.Id);

        return Ok(ApiResponse<object>.Ok(new { user.Id, user.IsActive },
            nextBlocked ? $"Đã khóa tài khoản @{user.Username} và thu hồi phiên đăng nhập." : $"Đã mở khóa tài khoản @{user.Username}."));
    }

    [Authorize]
    [AdminElevated]
    [HttpPatch("users/{id:guid}/visibility")]
    public async Task<IActionResult> ToggleHideUser(Guid id, [FromBody] AdminToggleFlagDto? dto)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id && !u.IsDeleted);
        if (user == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy tài khoản."));

        user.IsHidden = dto?.Value ?? !user.IsHidden;
        user.UpdatedAt = DateTime.UtcNow;
        user.UpdatedBy = CurrentUsername;
        await _db.SaveChangesAsync();

        await RecordAdminAuditAsync(AuditAction.Update, "AdminUsers", "User",
            user.IsHidden ? $"Admin ẩn (Hide) tài khoản @{user.Username}" : $"Admin hiện lại tài khoản @{user.Username}", user.Id);

        return Ok(ApiResponse<object>.Ok(new { user.Id, user.IsHidden },
            user.IsHidden ? $"Đã ẩn tài khoản @{user.Username} khỏi danh sách thông thường." : $"Đã hiển thị lại tài khoản @{user.Username}."));
    }

    [Authorize]
    [AdminElevated(requirePinConfirm: true)]
    [HttpPost("users/{id:guid}/force-logout")]
    public async Task<IActionResult> ForceLogoutUser(Guid id)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id && !u.IsDeleted);
        if (user == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy tài khoản."));

        user.TokenVersion++;
        user.RefreshToken = null;
        user.RefreshTokenExpiryTime = null;
        user.UpdatedAt = DateTime.UtcNow;
        user.UpdatedBy = CurrentUsername;
        await _db.SaveChangesAsync();

        await RecordAdminAuditAsync(AuditAction.Logout, "AdminUsers", "User",
            $"Admin thu hồi toàn bộ phiên đăng nhập (Force Logout) của @{user.Username}", user.Id);

        return Ok(ApiResponse<object>.Ok(new { user.Id, user.TokenVersion },
            $"Đã đăng xuất bắt buộc tài khoản @{user.Username} trên mọi thiết bị."));
    }

    [Authorize]
    [AdminElevated(requirePinConfirm: true)]
    [HttpPost("users/{id:guid}/reset-password")]
    public async Task<IActionResult> AdminResetPassword(Guid id, [FromBody] ResetUserPasswordDto dto)
    {
        var pwd = (dto?.NewPassword ?? string.Empty).Trim();
        if (pwd.Length < 8)
            return BadRequest(ApiResponse<object>.Error("Mật khẩu mới phải có ít nhất 8 ký tự."));

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id && !u.IsDeleted);
        if (user == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy tài khoản."));

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(pwd, workFactor: BcryptWorkFactor);
        user.TokenVersion++;
        user.RefreshToken = null;
        user.RefreshTokenExpiryTime = null;
        user.UpdatedAt = DateTime.UtcNow;
        user.UpdatedBy = CurrentUsername;
        await _db.SaveChangesAsync();

        await RecordAdminAuditAsync(AuditAction.Update, "AdminUsers", "User",
            $"Admin đặt lại mật khẩu & thu hồi phiên cũ của @{user.Username}", user.Id);

        return Ok(ApiResponse<object>.Ok(null!, $"Đã đặt lại mật khẩu cho @{user.Username}."));
    }

    [Authorize]
    [AdminElevated]
    [HttpGet("users/{id:guid}/activity")]
    public async Task<IActionResult> GetUserActivity(Guid id, [FromQuery] int limit = 60)
    {
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == id && !u.IsDeleted);
        if (user == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy tài khoản."));

        var safeLimit = Math.Clamp(limit, 10, 200);
        var logs = await _db.AuditLogs
            .AsNoTracking()
            .Where(a => a.UserName == user.Username || a.UserId == id.ToString())
            .OrderByDescending(a => a.Timestamp)
            .Take(safeLimit)
            .Select(a => new
            {
                a.Id,
                a.Timestamp,
                action = a.Action.ToString(),
                a.Module,
                a.EntityType,
                a.IpAddress,
                a.Description
            })
            .ToListAsync();

        return Ok(ApiResponse<object>.Ok(new
        {
            user = new { user.Id, user.Username, user.FullName, user.Email, user.IsActive, user.IsHidden, user.LastLoginAt },
            logs
        }));
    }

    // =========================================================================
    // 5. IP BAN FIREWALL & FULL AUDIT LOGS
    // =========================================================================

    [Authorize]
    [AdminElevated]
    [HttpGet("ip-bans")]
    public async Task<IActionResult> GetIpBans()
    {
        var conn = await OpenConnAsync();
        var items = new List<object>();

        await using var cmd = new NpgsqlCommand(@"
            SELECT id, ip_address, reason, banned_by, banned_at, expires_at, is_active, hit_count
            FROM admin_banned_ips
            ORDER BY is_active DESC, banned_at DESC
            LIMIT 200;", conn);

        await using var r = await cmd.ExecuteReaderAsync();
        while (await r.ReadAsync())
        {
            var exp = r.IsDBNull(5) ? (DateTime?)null : r.GetDateTime(5);
            var active = r.GetBoolean(6) && (!exp.HasValue || exp.Value > DateTime.UtcNow);
            items.Add(new
            {
                id = r.GetGuid(0),
                ipAddress = r.GetString(1),
                reason = r.IsDBNull(2) ? string.Empty : r.GetString(2),
                bannedBy = r.IsDBNull(3) ? "admin" : r.GetString(3),
                bannedAt = r.GetDateTime(4),
                expiresAt = exp,
                isActive = active,
                hitCount = r.GetInt32(7)
            });
        }

        return Ok(ApiResponse<object>.Ok(new
        {
            currentAdminIp = ClientIp,
            isPublicIp = AdminSecurityService.IsPublicIpAddress(ClientIp),
            socketIp = RawSocketIp,
            items
        }));
    }

    [Authorize]
    [AdminElevated(requirePinConfirm: true)]
    [HttpPost("ip-bans")]
    public async Task<IActionResult> BanIpAddress([FromBody] AdminBanIpDto dto)
    {
        var ip = AdminSecurityService.NormalizeIp(dto?.IpAddress);
        if (!AdminSecurityService.IsValidIpAddress(ip))
            return BadRequest(ApiResponse<object>.Error("Địa chỉ IP không hợp lệ (hỗ trợ chuẩn IPv4 hoặc IPv6)."));

        if (!AdminSecurityService.IsPublicIpAddress(ip))
            return BadRequest(ApiResponse<object>.Error("Chỉ cho phép chặn địa chỉ IP Public (không chấp nhận IP nội bộ/loopback như 127.0.0.1, 10.x.x.x, 172.16-31.x.x, 192.168.x.x, ::1)."));

        if (string.Equals(ip, ClientIp, StringComparison.OrdinalIgnoreCase))
            return BadRequest(ApiResponse<object>.Error($"Không thể tự chặn địa chỉ IP Public hiện tại của chính Admin ({ClientIp})."));

        var reason = (dto?.Reason ?? "Chặn truy cập bởi Quản trị viên").Trim();
        if (reason.Length > 450) reason = reason[..450];

        DateTime? expiresAt = dto?.DurationHours is > 0
            ? DateTime.UtcNow.AddHours(Math.Clamp(dto.DurationHours.Value, 1, 8760))
            : null;

        var id = Guid.NewGuid();
        var conn = await OpenConnAsync();
        await using (var cmd = new NpgsqlCommand(@"
            INSERT INTO admin_banned_ips (id, ip_address, reason, banned_by, banned_at, expires_at, is_active, hit_count)
            VALUES (@id, @ip, @reason, @by, NOW(), @exp, true, 0)
            ON CONFLICT (ip_address) DO UPDATE SET
                reason = EXCLUDED.reason,
                banned_by = EXCLUDED.banned_by,
                banned_at = NOW(),
                expires_at = EXCLUDED.expires_at,
                is_active = true;", conn))
        {
            cmd.Parameters.AddWithValue("id", id);
            cmd.Parameters.AddWithValue("ip", ip);
            cmd.Parameters.AddWithValue("reason", reason);
            cmd.Parameters.AddWithValue("by", CurrentUsername);
            cmd.Parameters.AddWithValue("exp", (object?)expiresAt ?? DBNull.Value);
            await cmd.ExecuteNonQueryAsync();
        }

        await _security.ReloadIpBanCacheInternalAsync(_db);
        await RecordAdminAuditAsync(AuditAction.Create, "AdminSecurity", "IpBan",
            $"Ban IP {ip} (Hạn: {(expiresAt.HasValue ? expiresAt.Value.ToString("dd/MM/yyyy HH:mm UTC") : "Vĩnh viễn")}) · Lý do: {reason}");

        return Ok(ApiResponse<object>.Ok(new { ipAddress = ip, expiresAt }, $"Đã chặn truy cập từ IP {ip}."));
    }

    [Authorize]
    [AdminElevated(requirePinConfirm: true)]
    [HttpDelete("ip-bans/{id:guid}")]
    public async Task<IActionResult> UnbanIpAddress(Guid id)
    {
        var conn = await OpenConnAsync();
        string? unbannedIp;
        await using (var sel = new NpgsqlCommand("SELECT ip_address FROM admin_banned_ips WHERE id = @id;", conn))
        {
            sel.Parameters.AddWithValue("id", id);
            unbannedIp = await sel.ExecuteScalarAsync() as string;
        }
        if (string.IsNullOrWhiteSpace(unbannedIp))
            return NotFound(ApiResponse<object>.Error("Không tìm thấy bản ghi chặn IP."));

        await using (var del = new NpgsqlCommand("DELETE FROM admin_banned_ips WHERE id = @id;", conn))
        {
            del.Parameters.AddWithValue("id", id);
            await del.ExecuteNonQueryAsync();
        }

        await _security.ReloadIpBanCacheInternalAsync(_db);
        await RecordAdminAuditAsync(AuditAction.Delete, "AdminSecurity", "IpBan", $"Gỡ chặn (Unban) IP {unbannedIp}");

        return Ok(ApiResponse<object>.Ok(null!, $"Đã gỡ chặn IP {unbannedIp}."));
    }

    [Authorize]
    [AdminElevated]
    [HttpGet("audit-logs")]
    public async Task<IActionResult> GetAdminAuditLogs(
        [FromQuery] string? search,
        [FromQuery] string? module,
        [FromQuery] string? action,
        [FromQuery] string? userName,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 30)
    {
        var q = _db.AuditLogs.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            q = q.Where(a =>
                (a.Description != null && a.Description.ToLower().Contains(s)) ||
                (a.UserName != null && a.UserName.ToLower().Contains(s)) ||
                (a.IpAddress != null && a.IpAddress.ToLower().Contains(s)) ||
                (a.Module != null && a.Module.ToLower().Contains(s)));
        }
        if (!string.IsNullOrWhiteSpace(module) && module != "ALL")
            q = q.Where(a => a.Module == module);
        if (!string.IsNullOrWhiteSpace(userName) && userName != "ALL")
            q = q.Where(a => a.UserName == userName);
        if (!string.IsNullOrWhiteSpace(action) && action != "ALL" && Enum.TryParse<AuditAction>(action, true, out var actEnum))
            q = q.Where(a => a.Action == actEnum);

        var safePage = Math.Max(1, page);
        var safeSize = Math.Clamp(pageSize, 10, 100);
        var total = await q.CountAsync();
        var items = await q
            .OrderByDescending(a => a.Timestamp)
            .Skip((safePage - 1) * safeSize)
            .Take(safeSize)
            .Select(a => new
            {
                a.Id,
                a.Timestamp,
                a.UserName,
                action = a.Action.ToString(),
                a.Module,
                a.EntityType,
                a.IpAddress,
                a.Description,
                a.OldValues,
                a.NewValues
            })
            .ToListAsync();

        return Ok(ApiResponse<object>.Ok(new { total, page = safePage, pageSize = safeSize, items }));
    }

    // =========================================================================
    // 6. BRANDING, NAVBAR THEME, LOGO & LOGIN BACKGROUND STUDIO
    // =========================================================================

    [Authorize]
    [AdminElevated]
    [HttpPut("branding")]
    public async Task<IActionResult> SaveBranding([FromBody] AdminBrandingConfig dto)
    {
        if (dto == null) return BadRequest(ApiResponse<object>.Error("Dữ liệu giao diện không hợp lệ."));

        // Validate hex colors strictly on server
        foreach (var color in new[] { dto.CustomSidebarBg, dto.CustomSidebarText, dto.CustomSidebarMuted, dto.CustomSidebarAccent, dto.CustomSidebarBorder, dto.CustomBrandPrimary })
        {
            if (!string.IsNullOrWhiteSpace(color) && !HexColorRegex.IsMatch(color.Trim()))
                return BadRequest(ApiResponse<object>.Error($"Mã màu '{color}' không hợp lệ (chỉ chấp nhận dạng #RRGGBB)."));
        }

        var existing = await LoadPlatformConfigAsync<AdminBrandingConfig>("branding") ?? new AdminBrandingConfig();
        existing.AppName = ClampStr(dto.AppName, 40, "IMEX N");
        existing.AppSubtitle = ClampStr(dto.AppSubtitle, 60, "Quản lý xuất nhập khẩu");
        existing.CompanyName = ClampStr(dto.CompanyName, 160, "CÔNG TY TNHH HIỆP LỢI");
        existing.BrowserTitle = ClampStr(dto.BrowserTitle, 120, "IMEX N — Hệ Thống Quản Lý Xuất Nhập Khẩu");
        existing.LoginHeadline = ClampStr(dto.LoginHeadline, 180, "Nền tảng điều hành xuất nhập khẩu sợi & kế toán hải quan");
        existing.LoginDescription = ClampStr(dto.LoginDescription, 420, existing.LoginDescription);
        existing.LoginBgOverlay = Math.Clamp(dto.LoginBgOverlay, 0, 85);
        existing.NavbarThemeId = ClampStr(dto.NavbarThemeId, 40, "navy-default");
        existing.CustomSidebarBg = dto.CustomSidebarBg?.Trim();
        existing.CustomSidebarText = dto.CustomSidebarText?.Trim();
        existing.CustomSidebarMuted = dto.CustomSidebarMuted?.Trim();
        existing.CustomSidebarAccent = dto.CustomSidebarAccent?.Trim();
        existing.CustomSidebarBorder = dto.CustomSidebarBorder?.Trim();
        existing.CustomBrandPrimary = dto.CustomBrandPrimary?.Trim();

        await SavePlatformConfigAsync("branding", existing);
        await RecordAdminAuditAsync(AuditAction.Update, "AdminBranding", "Branding",
            $"Cập nhật Thương hiệu & Theme Navbar ({existing.AppName} · Theme: {existing.NavbarThemeId})");

        return Ok(ApiResponse<AdminBrandingConfig>.Ok(existing, "Đã lưu cấu hình thương hiệu, tiêu đề và màu Navbar."));
    }

    [Authorize]
    [AdminElevated]
    [RequestSizeLimit(16 * 1024 * 1024)]
    [HttpPost("branding/upload")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadBrandingAsset([FromForm] string target, [FromForm] IFormFile file)
    {
        var normTarget = (target ?? string.Empty).Trim().ToLowerInvariant();
        if (normTarget is not ("logo" or "loginbg"))
            return BadRequest(ApiResponse<object>.Error("Loại ảnh không hợp lệ (chỉ hỗ trợ 'logo' hoặc 'loginBg')."));

        if (file == null || file.Length == 0)
            return BadRequest(ApiResponse<object>.Error("Vui lòng chọn tệp ảnh hợp lệ."));

        var maxBytes = normTarget == "logo" ? 5L * 1024 * 1024 : FileUploadValidator.MaxFileSizeBytes;
        if (file.Length > maxBytes)
            return BadRequest(ApiResponse<object>.Error($"Dung lượng ảnh vượt giới hạn tối đa {maxBytes / (1024 * 1024)}MB."));

        await using var stream = file.OpenReadStream();
        var (isValid, err, _, ext) = FileUploadValidator.ValidateDocument(stream, file.FileName, file.Length);
        if (!isValid || ext is not (".png" or ".jpg" or ".jpeg" or ".webp"))
            return BadRequest(ApiResponse<object>.Error(isValid ? "Chỉ chấp nhận ảnh định dạng PNG, JPG hoặc WEBP." : err));

        var fileName = $"{normTarget}_{DateTime.UtcNow:yyyyMMddHHmmss}_{Guid.NewGuid().ToString("N")[..6]}{ext}";
        var fullPath = Path.Combine(BrandingAssetsDir, fileName);
        if (stream.CanSeek) stream.Position = 0;
        await using (var fs = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
        {
            await stream.CopyToAsync(fs);
        }

        var existing = await LoadPlatformConfigAsync<AdminBrandingConfig>("branding") ?? new AdminBrandingConfig();
        var publicUrl = $"/api/admin/public/asset/{fileName}";
        if (normTarget == "logo") existing.LogoUrl = publicUrl;
        else existing.LoginBgUrl = publicUrl;

        await SavePlatformConfigAsync("branding", existing);
        await RecordAdminAuditAsync(AuditAction.Update, "AdminBranding", "BrandingAsset",
            $"Tải lên ảnh {(normTarget == "logo" ? "Logo trang chủ" : "Hình nền Đăng nhập")}: {fileName}");

        return Ok(ApiResponse<object>.Ok(new { url = publicUrl, branding = existing },
            normTarget == "logo" ? "Đã cập nhật Logo trang chủ thành công!" : "Đã cập nhật hình nền đăng nhập thành công!"));
    }

    [Authorize]
    [AdminElevated]
    [HttpDelete("branding/asset/{target}")]
    public async Task<IActionResult> ResetBrandingAsset(string target)
    {
        var normTarget = (target ?? string.Empty).Trim().ToLowerInvariant();
        if (normTarget is not ("logo" or "loginbg"))
            return BadRequest(ApiResponse<object>.Error("Loại ảnh không hợp lệ."));

        var existing = await LoadPlatformConfigAsync<AdminBrandingConfig>("branding") ?? new AdminBrandingConfig();
        if (normTarget == "logo") existing.LogoUrl = null;
        else existing.LoginBgUrl = null;

        await SavePlatformConfigAsync("branding", existing);
        await RecordAdminAuditAsync(AuditAction.Delete, "AdminBranding", "BrandingAsset",
            $"Khôi phục mặc định ảnh {(normTarget == "logo" ? "Logo trang chủ" : "Hình nền Đăng nhập")}");

        return Ok(ApiResponse<AdminBrandingConfig>.Ok(existing, "Đã khôi phục ảnh mặc định."));
    }

    // =========================================================================
    // 7. PAGES VISIBILITY, MAINTENANCE MODE & SIDEBAR MENU ORDER MANAGER APIs
    // =========================================================================

    private static readonly (string Id, string Label)[] DefaultNavGroups =
    {
        ("overview",  "TỔNG QUAN"),
        ("goods",     "HÀNG HÓA"),
        ("xnk",       "XUẤT NHẬP KHẨU"),
        ("docs",      "CHỨNG TỪ"),
        ("logistics", "VẬN CHUYỂN"),
        ("customs",   "HẢI QUAN"),
        ("partners",  "ĐỐI TÁC"),
        ("finance",   "TÀI CHÍNH"),
        ("search",    "TRA CỨU"),
        ("reports",   "BÁO CÁO"),
        ("system",    "HỆ THỐNG")
    };

    private static readonly (string Tab, string Label, string GroupId, string GroupLabel)[] DefaultNavPages =
    {
        ("dashboard",             "Dashboard Tổng quan",        "overview",  "TỔNG QUAN"),
        ("products",              "Sản phẩm sợi",               "goods",     "HÀNG HÓA"),
        ("product-history",       "Lịch sử nhập/xuất",          "goods",     "HÀNG HÓA"),
        ("hs-codes",              "HS Code & Biểu thuế",        "goods",     "HÀNG HÓA"),
        ("purchase-prices",       "Giá Mua Vào",                "goods",     "HÀNG HÓA"),
        ("sale-prices",           "Giá Bán Ra",                 "goods",     "HÀNG HÓA"),
        ("pricing-summary",       "Tổng hợp Giá Mua/Bán",       "goods",     "HÀNG HÓA"),
        ("shipments-import",      "Nhập khẩu",                  "xnk",       "XUẤT NHẬP KHẨU"),
        ("shipments-export",      "Xuất khẩu",                  "xnk",       "XUẤT NHẬP KHẨU"),
        ("shipments",             "Tất cả lô hàng",             "xnk",       "XUẤT NHẬP KHẨU"),
        ("orders",                "PO / SO",                    "xnk",       "XUẤT NHẬP KHẨU"),
        ("invoices",              "Invoice",                    "docs",      "CHỨNG TỪ"),
        ("sales-contracts",       "Sales Contract",             "docs",      "CHỨNG TỪ"),
        ("packing-lists",         "Packing List",               "docs",      "CHỨNG TỪ"),
        ("bill-of-lading",        "Vận đơn (B/L)",              "docs",      "CHỨNG TỪ"),
        ("certificate-of-origin", "Chứng nhận C/O",             "docs",      "CHỨNG TỪ"),
        ("documents",             "Kho chứng từ & Upload",      "docs",      "CHỨNG TỪ"),
        ("booking",               "Booking",                    "logistics", "VẬN CHUYỂN"),
        ("containers",            "Container & Seal",           "logistics", "VẬN CHUYỂN"),
        ("tracking",              "Theo dõi tàu / ETD / ETA",   "logistics", "VẬN CHUYỂN"),
        ("customs-declarations",  "Tờ khai hải quan",           "customs",   "HẢI QUAN"),
        ("customs-taxes",         "Thuế hải quan",              "customs",   "HẢI QUAN"),
        ("company-profile",       "Công ty của tôi (Bên A)",    "partners",  "ĐỐI TÁC"),
        ("partners-suppliers",    "Nhà cung cấp",               "partners",  "ĐỐI TÁC"),
        ("partners-customers",    "Khách hàng",                 "partners",  "ĐỐI TÁC"),
        ("forwarders",            "Hãng tàu / Forwarder",       "partners",  "ĐỐI TÁC"),
        ("costs",                 "Giá trị lô hàng nhập",       "finance",   "TÀI CHÍNH"),
        ("payments",              "Thanh toán & Dòng tiền",     "finance",   "TÀI CHÍNH"),
        ("cost-allocation",       "Phân bổ giá vốn",            "finance",   "TÀI CHÍNH"),
        ("search",                "Tìm kiếm tổng hợp",          "search",    "TRA CỨU"),
        ("search-products",       "Tra cứu sản phẩm",           "search",    "TRA CỨU"),
        ("search-suppliers",      "Tra cứu nhà cung cấp",       "search",    "TRA CỨU"),
        ("search-customers",      "Tra cứu khách hàng",         "search",    "TRA CỨU"),
        ("reports-import",        "Báo cáo nhập khẩu",          "reports",   "BÁO CÁO"),
        ("reports-export",        "Báo cáo xuất khẩu",          "reports",   "BÁO CÁO"),
        ("reports-summary",       "Tổng hợp lô Nhập/Xuất",      "reports",   "BÁO CÁO"),
        ("excel",                 "Xuất Excel / PDF",           "reports",   "BÁO CÁO"),
        ("system-settings",       "Cấu hình hệ thống",          "system",    "HỆ THỐNG"),
        ("users",                 "Người dùng & Phân quyền",    "system",    "HỆ THỐNG"),
        ("audit-logs",            "Nhật ký thao tác",           "system",    "HỆ THỐNG"),
        ("backup",                "Sao lưu PostgreSQL",         "system",    "HỆ THỐNG")
    };

    private static readonly HashSet<string> ValidGroupIds = DefaultNavGroups.Select(g => g.Id).ToHashSet(StringComparer.OrdinalIgnoreCase);
    private static readonly HashSet<string> ValidTabIds = DefaultNavPages.Select(p => p.Tab).ToHashSet(StringComparer.OrdinalIgnoreCase);

    [Authorize]
    [AdminElevated]
    [HttpGet("navigation")]
    public async Task<IActionResult> GetNavigationConfig()
    {
        var (nav, updatedAt, updatedBy) = await LoadPlatformConfigWithMetaAsync<AdminNavigationConfig>("navigation");
        var sanitized = SanitizeNavigationConfig(nav ?? new AdminNavigationConfig());
        return Ok(ApiResponse<object>.Ok(new
        {
            navigation = sanitized,
            defaultGroups = DefaultNavGroups.Select(g => new { id = g.Id, label = g.Label }),
            defaultPages = DefaultNavPages.Select(p => new { tab = p.Tab, label = p.Label, groupId = p.GroupId, groupLabel = p.GroupLabel }),
            updatedAt,
            updatedBy
        }));
    }

    [Authorize]
    [AdminElevated]
    [HttpPut("navigation")]
    public async Task<IActionResult> SaveNavigationConfig([FromBody] AdminNavigationConfig dto)
    {
        if (dto == null) return BadRequest(ApiResponse<object>.Error("Dữ liệu cấu hình menu không hợp lệ."));

        var clean = SanitizeNavigationConfig(dto);
        await SavePlatformConfigAsync("navigation", clean);
        _security.UpdateNavigationCache(clean.MaintenanceTabs, clean.MaintenanceMessage);

        await RecordAdminAuditAsync(AuditAction.Update, "AdminNavigation", "NavigationConfig",
            $"Cập nhật toàn bộ thứ tự danh mục & trạng thái trang (Nhóm ẩn: {clean.HiddenGroups.Count}, Trang ẩn: {clean.HiddenTabs.Count}, Bảo trì: {clean.MaintenanceTabs.Count})");

        return Ok(ApiResponse<AdminNavigationConfig>.Ok(clean, "Đã lưu thứ tự danh mục, trang con và cấu hình hiển thị thành công."));
    }

    [Authorize]
    [AdminElevated]
    [HttpPatch("navigation/order")]
    public async Task<IActionResult> PatchNavigationOrder([FromBody] AdminNavigationOrderPatchDto dto)
    {
        if (dto == null) return BadRequest(ApiResponse<object>.Error("Dữ liệu thứ tự menu không hợp lệ."));

        var existing = await LoadPlatformConfigAsync<AdminNavigationConfig>("navigation") ?? new AdminNavigationConfig();
        if (dto.GroupOrder != null)
            existing.GroupOrder = dto.GroupOrder;
        if (dto.ItemOrder != null)
        {
            existing.ItemOrder ??= new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
            foreach (var kv in dto.ItemOrder)
            {
                if (ValidGroupIds.Contains(kv.Key))
                    existing.ItemOrder[kv.Key.Trim().ToLowerInvariant()] = kv.Value ?? new List<string>();
            }
        }

        var clean = SanitizeNavigationConfig(existing);
        await SavePlatformConfigAsync("navigation", clean);
        await RecordAdminAuditAsync(AuditAction.Update, "AdminNavigation", "MenuOrder",
            $"Cập nhật tức thì thứ tự menu ({string.Join(" → ", clean.GroupOrder.Take(4))}...)");

        return Ok(ApiResponse<AdminNavigationConfig>.Ok(clean, "Đã cập nhật thứ tự menu."));
    }

    [Authorize]
    [AdminElevated]
    [HttpPatch("navigation/group")]
    public async Task<IActionResult> PatchNavigationGroup([FromBody] AdminNavigationGroupPatchDto dto)
    {
        var gid = (dto?.GroupId ?? string.Empty).Trim().ToLowerInvariant();
        if (!ValidGroupIds.Contains(gid))
            return BadRequest(ApiResponse<object>.Error($"Nhóm danh mục '{gid}' không tồn tại."));

        var existing = SanitizeNavigationConfig(await LoadPlatformConfigAsync<AdminNavigationConfig>("navigation") ?? new AdminNavigationConfig());

        if (dto!.Hidden.HasValue)
        {
            existing.HiddenGroups.RemoveAll(x => string.Equals(x, gid, StringComparison.OrdinalIgnoreCase));
            if (dto.Hidden.Value) existing.HiddenGroups.Add(gid);
        }

        if (dto.Label != null)
        {
            var trimmed = dto.Label.Trim();
            if (string.IsNullOrWhiteSpace(trimmed)) existing.GroupLabels.Remove(gid);
            else existing.GroupLabels[gid] = ClampStr(trimmed, 40, trimmed);
        }

        var clean = SanitizeNavigationConfig(existing);
        await SavePlatformConfigAsync("navigation", clean);
        await RecordAdminAuditAsync(AuditAction.Update, "AdminNavigation", "MenuGroup",
            $"Cập nhật nhóm menu '{gid}' (Ẩn={clean.HiddenGroups.Contains(gid)}, Nhãn={(clean.GroupLabels.TryGetValue(gid, out var l) ? l : "Mặc định")})");

        return Ok(ApiResponse<AdminNavigationConfig>.Ok(clean, $"Đã cập nhật nhóm danh mục '{gid}'."));
    }

    [Authorize]
    [AdminElevated]
    [HttpPatch("navigation/page")]
    public async Task<IActionResult> PatchNavigationPage([FromBody] AdminNavigationPagePatchDto dto)
    {
        var tab = (dto?.Tab ?? string.Empty).Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(tab) || tab == "admin-center" || !ValidTabIds.Contains(tab))
            return BadRequest(ApiResponse<object>.Error($"Trang '{tab}' không hợp lệ hoặc không thể thay đổi."));

        var existing = SanitizeNavigationConfig(await LoadPlatformConfigAsync<AdminNavigationConfig>("navigation") ?? new AdminNavigationConfig());

        if (dto!.Hidden.HasValue)
        {
            existing.HiddenTabs.RemoveAll(x => string.Equals(x, tab, StringComparison.OrdinalIgnoreCase));
            if (dto.Hidden.Value) existing.HiddenTabs.Add(tab);
        }

        if (dto.Maintenance.HasValue)
        {
            existing.MaintenanceTabs.RemoveAll(x => string.Equals(x, tab, StringComparison.OrdinalIgnoreCase));
            if (dto.Maintenance.Value) existing.MaintenanceTabs.Add(tab);
        }

        if (dto.Label != null)
        {
            var trimmed = dto.Label.Trim();
            if (string.IsNullOrWhiteSpace(trimmed)) existing.PageLabels.Remove(tab);
            else existing.PageLabels[tab] = ClampStr(trimmed, 50, trimmed);
        }

        var clean = SanitizeNavigationConfig(existing);
        await SavePlatformConfigAsync("navigation", clean);
        _security.UpdateNavigationCache(clean.MaintenanceTabs, clean.MaintenanceMessage);

        await RecordAdminAuditAsync(AuditAction.Update, "AdminNavigation", "MenuPage",
            $"Cập nhật trang '/{tab}' (Ẩn={clean.HiddenTabs.Contains(tab)}, Bảo trì={clean.MaintenanceTabs.Contains(tab)})");

        return Ok(ApiResponse<AdminNavigationConfig>.Ok(clean, $"Đã cập nhật cấu hình trang '/{tab}'."));
    }

    [Authorize]
    [AdminElevated]
    [HttpPost("navigation/reset")]
    public async Task<IActionResult> ResetNavigationConfig()
    {
        var defaults = SanitizeNavigationConfig(new AdminNavigationConfig
        {
            GroupOrder = DefaultNavGroups.Select(g => g.Id).ToList()
        });
        await SavePlatformConfigAsync("navigation", defaults);
        _security.UpdateNavigationCache(defaults.MaintenanceTabs, defaults.MaintenanceMessage);

        await RecordAdminAuditAsync(AuditAction.Update, "AdminNavigation", "NavigationReset",
            "Khôi phục toàn bộ thứ tự menu, nhãn và trạng thái trang về mặc định");

        return Ok(ApiResponse<AdminNavigationConfig>.Ok(defaults, "Đã khôi phục toàn bộ thứ tự danh mục và trạng thái trang về mặc định."));
    }

    private static AdminNavigationConfig SanitizeNavigationConfig(AdminNavigationConfig src)
    {
        var validOrder = (src.GroupOrder ?? new List<string>())
            .Select(x => (x ?? string.Empty).Trim().ToLowerInvariant())
            .Where(x => ValidGroupIds.Contains(x))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        foreach (var g in DefaultNavGroups)
        {
            if (!validOrder.Contains(g.Id, StringComparer.OrdinalIgnoreCase))
                validOrder.Add(g.Id);
        }

        var cleanItemOrder = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
        if (src.ItemOrder != null)
        {
            foreach (var kv in src.ItemOrder)
            {
                var gid = (kv.Key ?? string.Empty).Trim().ToLowerInvariant();
                if (!ValidGroupIds.Contains(gid)) continue;
                var groupTabs = DefaultNavPages.Where(p => p.GroupId == gid).Select(p => p.Tab).ToList();
                var ordered = (kv.Value ?? new List<string>())
                    .Select(t => (t ?? string.Empty).Trim().ToLowerInvariant())
                    .Where(t => groupTabs.Contains(t, StringComparer.OrdinalIgnoreCase))
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToList();
                foreach (var gt in groupTabs)
                {
                    if (!ordered.Contains(gt, StringComparer.OrdinalIgnoreCase))
                        ordered.Add(gt);
                }
                cleanItemOrder[gid] = ordered;
            }
        }

        var cleanGroupLabels = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (src.GroupLabels != null)
        {
            foreach (var kv in src.GroupLabels)
            {
                var gid = (kv.Key ?? string.Empty).Trim().ToLowerInvariant();
                var val = (kv.Value ?? string.Empty).Trim();
                if (ValidGroupIds.Contains(gid) && !string.IsNullOrWhiteSpace(val))
                    cleanGroupLabels[gid] = val.Length > 40 ? val[..40] : val;
            }
        }

        var cleanPageLabels = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (src.PageLabels != null)
        {
            foreach (var kv in src.PageLabels)
            {
                var tab = (kv.Key ?? string.Empty).Trim().ToLowerInvariant();
                var val = (kv.Value ?? string.Empty).Trim();
                if (ValidTabIds.Contains(tab) && !string.IsNullOrWhiteSpace(val))
                    cleanPageLabels[tab] = val.Length > 50 ? val[..50] : val;
            }
        }

        return new AdminNavigationConfig
        {
            GroupOrder = validOrder,
            HiddenGroups = (src.HiddenGroups ?? new List<string>())
                .Select(x => (x ?? string.Empty).Trim().ToLowerInvariant())
                .Where(x => ValidGroupIds.Contains(x))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList(),
            GroupLabels = cleanGroupLabels,
            ItemOrder = cleanItemOrder,
            PageLabels = cleanPageLabels,
            HiddenTabs = (src.HiddenTabs ?? new List<string>())
                .Select(x => (x ?? string.Empty).Trim().ToLowerInvariant())
                .Where(x => ValidTabIds.Contains(x) && x != "admin-center")
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList(),
            MaintenanceTabs = (src.MaintenanceTabs ?? new List<string>())
                .Select(x => (x ?? string.Empty).Trim().ToLowerInvariant())
                .Where(x => ValidTabIds.Contains(x) && x != "admin-center")
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList(),
            MaintenanceMessage = ClampStr(src.MaintenanceMessage, 300, "Phân hệ này đang được Quản trị viên bảo trì định kỳ. Vui lòng quay lại sau.")
        };
    }

    // =========================================================================
    // 8. PUSH BROADCAST ANNOUNCEMENTS
    // =========================================================================

    [Authorize]
    [AdminElevated]
    [HttpGet("announcements")]
    public async Task<IActionResult> GetAllAnnouncements()
    {
        var conn = await OpenConnAsync();
        var list = new List<object>();
        await using var cmd = new NpgsqlCommand(@"
            SELECT id, title, message, severity, target_role, is_active, is_pinned, starts_at, expires_at, created_by, created_at
            FROM admin_announcements
            ORDER BY is_active DESC, is_pinned DESC, created_at DESC
            LIMIT 100;", conn);
        await using var r = await cmd.ExecuteReaderAsync();
        while (await r.ReadAsync())
        {
            list.Add(new
            {
                id = r.GetGuid(0),
                title = r.GetString(1),
                message = r.GetString(2),
                severity = r.GetString(3),
                targetRole = r.GetString(4),
                isActive = r.GetBoolean(5),
                isPinned = r.GetBoolean(6),
                startsAt = r.IsDBNull(7) ? (DateTime?)null : r.GetDateTime(7),
                expiresAt = r.IsDBNull(8) ? (DateTime?)null : r.GetDateTime(8),
                createdBy = r.IsDBNull(9) ? "admin" : r.GetString(9),
                createdAt = r.GetDateTime(10)
            });
        }
        return Ok(ApiResponse<object>.Ok(list));
    }

    [Authorize]
    [AdminElevated]
    [HttpPost("announcements")]
    public async Task<IActionResult> CreateAnnouncement([FromBody] AdminAnnouncementDto dto)
    {
        var title = (dto?.Title ?? string.Empty).Trim();
        var message = (dto?.Message ?? string.Empty).Trim();
        if (title.Length < 3 || message.Length < 5)
            return BadRequest(ApiResponse<object>.Error("Tiêu đề (≥ 3 ký tự) và nội dung thông báo (≥ 5 ký tự) không được để trống."));

        var severity = (dto?.Severity ?? "info").Trim().ToLowerInvariant();
        if (severity is not ("info" or "warning" or "urgent" or "maintenance")) severity = "info";
        var targetRole = string.IsNullOrWhiteSpace(dto?.TargetRole) ? "ALL" : dto!.TargetRole.Trim();

        var id = Guid.NewGuid();
        var conn = await OpenConnAsync();
        await using (var cmd = new NpgsqlCommand(@"
            INSERT INTO admin_announcements (id, title, message, severity, target_role, is_active, is_pinned, starts_at, expires_at, created_by, created_at)
            VALUES (@id, @title, @msg, @sev, @role, @act, @pin, NOW(), @exp, @by, NOW());", conn))
        {
            cmd.Parameters.AddWithValue("id", id);
            cmd.Parameters.AddWithValue("title", ClampStr(title, 200, title));
            cmd.Parameters.AddWithValue("msg", ClampStr(message, 2000, message));
            cmd.Parameters.AddWithValue("sev", severity);
            cmd.Parameters.AddWithValue("role", targetRole);
            cmd.Parameters.AddWithValue("act", dto?.IsActive ?? true);
            cmd.Parameters.AddWithValue("pin", dto?.IsPinned ?? false);
            cmd.Parameters.AddWithValue("exp", (object?)dto?.ExpiresAt?.ToUniversalTime() ?? DBNull.Value);
            cmd.Parameters.AddWithValue("by", CurrentUsername);
            await cmd.ExecuteNonQueryAsync();
        }

        _security.InvalidateAnnouncementsCache();
        await RecordAdminAuditAsync(AuditAction.Create, "AdminAnnouncement", "Announcement",
            $"Đẩy thông báo [{severity.ToUpperInvariant()}] tới {targetRole}: {title}", id);

        // Also push via Android FCM if Firebase is configured & announcement is active
        var fcmSent = 0;
        if (dto?.IsActive ?? true)
        {
            try
            {
                var cred = await _fcmPush.GetCredentialStatusAsync(_db);
                if (cred.Configured)
                {
                    var tokens = await FcmPushService.GetActiveTokensAsync(_db, new[] { targetRole });
                    if (tokens.Count > 0)
                    {
                        var fcmRes = await _fcmPush.SendToTokensAsync(
                            _db,
                            tokens,
                            title,
                            message,
                            new Dictionary<string, string>
                            {
                                ["ruleType"] = "admin_announcement",
                                ["route"] = "announcements",
                                ["announcementId"] = id.ToString()
                            });
                        fcmSent = fcmRes.SuccessCount;
                        await FcmPushService.LogPushAsync(
                            _db,
                            $"ann|{id:N}",
                            "admin_announcement",
                            title,
                            message,
                            null,
                            fcmRes,
                            CurrentUsername);
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "FCM push for admin announcement {Id} failed.", id);
            }
        }

        var okMsg = fcmSent > 0
            ? $"Đã đẩy thông báo hệ thống (và gửi FCM tới {fcmSent} máy Android)!"
            : "Đã đẩy thông báo hệ thống thành công!";
        return Ok(ApiResponse<object>.Ok(new { id, fcmSent }, okMsg));
    }

    [Authorize]
    [AdminElevated]
    [HttpPatch("announcements/{id:guid}/toggle")]
    public async Task<IActionResult> ToggleAnnouncement(Guid id)
    {
        var conn = await OpenConnAsync();
        await using var cmd = new NpgsqlCommand(
            "UPDATE admin_announcements SET is_active = NOT is_active WHERE id = @id RETURNING is_active;", conn);
        cmd.Parameters.AddWithValue("id", id);
        var res = await cmd.ExecuteScalarAsync();
        if (res == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy thông báo."));
        var nextActive = (bool)res;
        _security.InvalidateAnnouncementsCache();
        await RecordAdminAuditAsync(AuditAction.Update, "AdminAnnouncement", "Announcement",
            nextActive ? "Bật hiển thị thông báo hệ thống" : "Tắt thông báo hệ thống", id);
        return Ok(ApiResponse<object>.Ok(new { id, isActive = nextActive }, nextActive ? "Đã bật thông báo." : "Đã tắt thông báo."));
    }

    [Authorize]
    [AdminElevated]
    [HttpDelete("announcements/{id:guid}")]
    public async Task<IActionResult> DeleteAnnouncement(Guid id)
    {
        var conn = await OpenConnAsync();
        await using var cmd = new NpgsqlCommand("DELETE FROM admin_announcements WHERE id = @id;", conn);
        cmd.Parameters.AddWithValue("id", id);
        var affected = await cmd.ExecuteNonQueryAsync();
        if (affected == 0) return NotFound(ApiResponse<object>.Error("Không tìm thấy thông báo."));
        _security.InvalidateAnnouncementsCache();
        await RecordAdminAuditAsync(AuditAction.Delete, "AdminAnnouncement", "Announcement", "Xóa thông báo hệ thống", id);
        return Ok(ApiResponse<object>.Ok(null!, "Đã xóa thông báo."));
    }

    // =========================================================================
    // 9. AUTOMATED BACKUP SCHEDULER CONTROLS
    // =========================================================================

    [Authorize]
    [AdminElevated]
    [HttpGet("backup-schedule")]
    public async Task<IActionResult> GetBackupSchedule()
    {
        var cfg = await ScheduledBackupService.LoadScheduleAsync(_db);
        var overview = await _backupManager.GetOverviewAsync(_db, forceRefreshQuota: false, HttpContext.RequestAborted);
        var files = overview.Backups
            .Select(f => new
            {
                fileName = f.FileName,
                sizeBytes = f.SizeBytes,
                createdAt = f.CreatedAt,
                rank = f.Rank,
                storageLocation = f.StorageLocation,
                storageLabel = f.StorageLabel,
                isAuto = f.FileName.StartsWith("xnk_auto_", StringComparison.OrdinalIgnoreCase)
            })
            .ToList();

        return Ok(ApiResponse<object>.Ok(new
        {
            schedule = cfg,
            recentBackups = files,
            cloudCount = overview.CloudCount,
            vpsVisibleCount = overview.VpsVisibleCount,
            maxCloudBackups = overview.MaxCloudBackups,
            maxTotalBackups = overview.MaxTotalBackups,
            cloudStorage = overview.CloudStorage
        }));
    }

    [Authorize]
    [AdminElevated]
    [HttpPut("backup-schedule")]
    public async Task<IActionResult> UpdateBackupSchedule([FromBody] BackupScheduleConfig dto)
    {
        if (dto == null) return BadRequest(ApiResponse<object>.Error("Cấu hình lịch sao lưu không hợp lệ."));
        var existing = await ScheduledBackupService.LoadScheduleAsync(_db);

        var freq = (dto.Frequency ?? "daily").Trim().ToLowerInvariant();
        if (freq is not ("daily" or "every_6h" or "every_12h" or "weekly")) freq = "daily";

        existing.Enabled = dto.Enabled;
        existing.Frequency = freq;
        existing.TimeOfDay = Regex.IsMatch(dto.TimeOfDay ?? "", @"^\d{2}:\d{2}$") ? dto.TimeOfDay! : "02:00";
        existing.DayOfWeek = Math.Clamp(dto.DayOfWeek, 0, 6);
        existing.RetentionDays = Math.Clamp(dto.RetentionDays <= 0 ? 30 : dto.RetentionDays, 1, 365);
        existing.MaxFiles = BackupManagerService.MaxTotalBackups;

        await ScheduledBackupService.SaveScheduleAsync(_db, existing, CurrentUsername);
        await RecordAdminAuditAsync(AuditAction.Update, "Backup", "BackupSchedule",
            $"Cập nhật lịch sao lưu tự động (Bật={existing.Enabled}, Tần suất={existing.Frequency}, Giờ={existing.TimeOfDay}, Tối đa 5 Cloud + 10 VPS)");

        return Ok(ApiResponse<BackupScheduleConfig>.Ok(existing, "Đã lưu lịch sao lưu tự động PostgreSQL (5 bản mới nhất trên Cloudflare R2 + 10 bản cận kề trên VPS)."));
    }

    [Authorize]
    [AdminElevated]
    [HttpPost("backup-schedule/run-now")]
    public async Task<IActionResult> TriggerBackupNow()
    {
        var (ok, fileName, sizeBytes, _) = await _backupService.RunBackupNowAsync(_db, isAuto: false, triggeredBy: CurrentUsername);
        if (!ok)
            return StatusCode(500, ApiResponse<object>.Error("Không thể chạy sao lưu PostgreSQL lúc này. Vui lòng kiểm tra nhật ký máy chủ."));

        return Ok(ApiResponse<object>.Ok(new { fileName, sizeBytes }, $"Đã tạo bản sao lưu {fileName} thành công!"));
    }

    // =========================================================================
    // INTERNAL HELPERS
    // =========================================================================

    private async Task<User?> VerifyAdminDbUserAsync()
    {
        if (!CurrentUserId.HasValue) return null;
        var user = await _db.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.Id == CurrentUserId.Value && !u.IsDeleted);
        if (user == null || !user.IsActive || !string.Equals(user.Role?.Name, "Admin", StringComparison.OrdinalIgnoreCase))
            return null;
        return user;
    }

    private async Task<NpgsqlConnection> OpenConnAsync()
    {
        var conn = (NpgsqlConnection)_db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();
        return conn;
    }

    private async Task<T?> LoadPlatformConfigAsync<T>(string key) where T : class
    {
        var (val, _, _) = await LoadPlatformConfigWithMetaAsync<T>(key);
        return val;
    }

    private async Task<(T? Value, DateTime? UpdatedAt, string? UpdatedBy)> LoadPlatformConfigWithMetaAsync<T>(string key) where T : class
    {
        var conn = await OpenConnAsync();
        await using var cmd = new NpgsqlCommand("SELECT value::text, updated_at, updated_by FROM admin_platform_config WHERE key = @k;", conn);
        cmd.Parameters.AddWithValue("k", key);
        await using var r = await cmd.ExecuteReaderAsync();
        if (!await r.ReadAsync()) return (null, null, null);
        var raw = r.IsDBNull(0) ? null : r.GetString(0);
        var updatedAt = r.IsDBNull(1) ? (DateTime?)null : r.GetDateTime(1);
        var updatedBy = r.IsDBNull(2) ? null : r.GetString(2);
        if (string.IsNullOrWhiteSpace(raw)) return (null, updatedAt, updatedBy);
        try { return (JsonSerializer.Deserialize<T>(raw, JsonOpts), updatedAt, updatedBy); }
        catch { return (null, updatedAt, updatedBy); }
    }

    private async Task SavePlatformConfigAsync<T>(string key, T value)
    {
        var conn = await OpenConnAsync();
        var json = JsonSerializer.Serialize(value, JsonOpts);
        await using var cmd = new NpgsqlCommand(@"
            INSERT INTO admin_platform_config (key, value, updated_at, updated_by)
            VALUES (@k, @val::jsonb, NOW(), @by)
            ON CONFLICT (key) DO UPDATE SET
                value = EXCLUDED.value,
                updated_at = EXCLUDED.updated_at,
                updated_by = EXCLUDED.updated_by;", conn);
        cmd.Parameters.AddWithValue("k", key);
        cmd.Parameters.AddWithValue("val", json);
        cmd.Parameters.AddWithValue("by", CurrentUsername);
        await cmd.ExecuteNonQueryAsync();
        if (key is "branding" or "navigation")
            _security.InvalidatePublicBrandingCache();
    }

    private async Task RecordAdminAuditAsync(AuditAction action, string module, string entityType, string description, Guid? entityId = null)
    {
        try
        {
            _db.AuditLogs.Add(new AuditLog
            {
                UserId = CurrentUserIdStr,
                UserName = CurrentUsername,
                Timestamp = DateTime.UtcNow,
                Action = action,
                Module = module,
                EntityType = entityType,
                EntityId = entityId,
                IpAddress = ClientIp,
                Description = description
            });
            await _db.SaveChangesAsync();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to persist admin audit entry.");
        }
    }

    // =========================================================================
    // 10. ANDROID FCM PUSH NOTIFICATIONS (CONFIG, CREDENTIALS, TEST & SCHEDULER)
    // =========================================================================

    [AdminElevated]
    [HttpGet("fcm/status")]
    public async Task<IActionResult> GetFcmStatus(CancellationToken ct)
    {
        var cred = await _fcmPush.GetCredentialStatusAsync(_db, ct);
        var config = await ScheduledFcmPushService.LoadConfigAsync(_db, ct);

        var conn = await OpenConnAsync();
        var devices = new List<object>();
        await using (var cmd = new NpgsqlCommand(@"
            SELECT d.id, d.user_id, COALESCE(u.""Username"", ''), COALESCE(u.""FullName"", ''),
                   d.role_name, d.platform, d.device_name, d.app_version, d.is_active, d.last_seen_at
            FROM fcm_device_tokens d
            LEFT JOIN ""Users"" u ON u.""Id"" = d.user_id
            WHERE d.is_active = true
            ORDER BY d.last_seen_at DESC
            LIMIT 100;", conn))
        await using (var r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                devices.Add(new
                {
                    id = r.GetGuid(0),
                    userId = r.GetGuid(1),
                    username = r.GetString(2),
                    fullName = r.GetString(3),
                    roleName = r.GetString(4),
                    platform = r.GetString(5),
                    deviceName = r.IsDBNull(6) ? null : r.GetString(6),
                    appVersion = r.IsDBNull(7) ? null : r.GetString(7),
                    isActive = r.GetBoolean(8),
                    lastSeenAt = r.GetDateTime(9)
                });
            }
        }

        var logs = new List<object>();
        await using (var cmd = new NpgsqlCommand(@"
            SELECT id, rule_type, title, body, shipment_id, target_count, success_count, fail_count, error_summary, triggered_by, created_at
            FROM fcm_push_logs
            ORDER BY created_at DESC
            LIMIT 30;", conn))
        await using (var r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                logs.Add(new
                {
                    id = r.GetGuid(0),
                    ruleType = r.GetString(1),
                    title = r.GetString(2),
                    body = r.GetString(3),
                    shipmentId = r.IsDBNull(4) ? (Guid?)null : r.GetGuid(4),
                    targetCount = r.GetInt32(5),
                    successCount = r.GetInt32(6),
                    failCount = r.GetInt32(7),
                    errorSummary = r.IsDBNull(8) ? null : r.GetString(8),
                    triggeredBy = r.IsDBNull(9) ? null : r.GetString(9),
                    createdAt = r.GetDateTime(10)
                });
            }
        }

        return Ok(ApiResponse<object>.Ok(new
        {
            credentials = cred,
            config,
            activeDeviceCount = devices.Count,
            devices,
            logs
        }));
    }

    [AdminElevated]
    [HttpPut("fcm/config")]
    public async Task<IActionResult> UpdateFcmConfig([FromBody] FcmPushConfig dto, CancellationToken ct)
    {
        if (dto == null) return BadRequest(ApiResponse<object>.Error("Thiếu dữ liệu cấu hình FCM."));

        var existing = await ScheduledFcmPushService.LoadConfigAsync(_db, ct);
        var normalizedTimes = ScheduledFcmPushService.NormalizeScheduleTimes(dto.ScheduleTimes);
        if (dto.Enabled && normalizedTimes.Count == 0)
            return BadRequest(ApiResponse<object>.Error("Vui lòng chọn ít nhất 1 khung giờ gửi hợp lệ (HH:mm)."));

        existing.Enabled = dto.Enabled;
        existing.ScheduleTimes = normalizedTimes;
        existing.TargetRoles = ScheduledFcmPushService.NormalizeRoles(dto.TargetRoles);
        existing.EtaDaysBefore = ScheduledFcmPushService.NormalizeEtaDays(dto.EtaDaysBefore);
        existing.NotifyOnArrivalDay = dto.NotifyOnArrivalDay;
        existing.NotifyOverdueEta = dto.NotifyOverdueEta;
        existing.NotifyMissingDocs = dto.NotifyMissingDocs;
        existing.NotifyIncompleteShipment = dto.NotifyIncompleteShipment;
        existing.GroupDigestMode = dto.GroupDigestMode;
        existing.QuietWeekends = dto.QuietWeekends;

        await ScheduledFcmPushService.SaveConfigAsync(_db, existing, CurrentUsername, ct);
        await RecordAdminAuditAsync(
            AuditAction.Update,
            "AdminCenter",
            "FcmPushConfig",
            $"Cập nhật cấu hình FCM Push Android (Bật={existing.Enabled}, Giờ=[{string.Join(",", existing.ScheduleTimes)}], ETA=[{string.Join(",", existing.EtaDaysBefore)}])");

        return Ok(ApiResponse<FcmPushConfig>.Ok(existing, "Đã lưu cấu hình thông báo đẩy FCM Android."));
    }

    [AdminElevated(requirePinConfirm: true)]
    [HttpPost("fcm/credentials")]
    public async Task<IActionResult> SaveFcmCredentials([FromBody] AdminFcmCredentialsDto dto, CancellationToken ct)
    {
        var raw = (dto?.ServiceAccountJson ?? string.Empty).Trim();
        if (raw.Length < 100 || raw.Length > 32768)
            return BadRequest(ApiResponse<object>.Error("Nội dung Firebase Service Account JSON không hợp lệ."));

        var (ok, status, err) = await _fcmPush.SaveServiceAccountJsonAsync(_db, raw, CurrentUsername, ct);
        if (!ok)
            return BadRequest(ApiResponse<object>.Error(err));

        await RecordAdminAuditAsync(
            AuditAction.Update,
            "AdminCenter",
            "FcmCredentials",
            $"Cập nhật Firebase Service Account cho project '{status.ProjectId}' ({status.ClientEmail}).");

        return Ok(ApiResponse<FcmCredentialStatus>.Ok(status, $"Đã kết nối Firebase project '{status.ProjectId}'."));
    }

    [AdminElevated]
    [HttpPost("fcm/test")]
    public async Task<IActionResult> SendFcmTest([FromBody] AdminFcmTestDto? dto, CancellationToken ct)
    {
        var cred = await _fcmPush.GetCredentialStatusAsync(_db, ct);
        if (!cred.Configured)
            return BadRequest(ApiResponse<object>.Error("Chưa cấu hình Firebase Service Account JSON."));

        var cfg = await ScheduledFcmPushService.LoadConfigAsync(_db, ct);
        var tokens = await FcmPushService.GetActiveTokensAsync(_db, cfg.TargetRoles, ct);
        if (tokens.Count == 0)
            return BadRequest(ApiResponse<object>.Error("Chưa có thiết bị Android nào đăng ký FCM token. Hãy mở app IMEX N trên điện thoại và đăng nhập."));

        var title = ClampStr(dto?.Title, 140, "🔔 Kiểm tra thông báo IMEX N");
        var body = ClampStr(dto?.Body, 400, $"Kết nối FCM Push thành công lúc {DateTime.UtcNow.AddHours(7):HH:mm dd/MM/yyyy} (giờ VN).");

        var res = await _fcmPush.SendToTokensAsync(_db, tokens, title, body, new Dictionary<string, string>
        {
            ["ruleType"] = "manual_test",
            ["route"] = "alerts"
        }, ct);

        await FcmPushService.LogPushAsync(
            _db,
            $"test|{DateTime.UtcNow:yyyy-MM-ddTHH:mm:ss}",
            "manual_test",
            title,
            body,
            null,
            res,
            CurrentUsername,
            ct);

        return Ok(ApiResponse<FcmSendResult>.Ok(
            res,
            $"Đã gửi Push Test tới {res.TargetCount} thiết bị (Thành công: {res.SuccessCount}, Lỗi: {res.FailCount})."));
    }

    [AdminElevated]
    [HttpPost("fcm/run-now")]
    public async Task<IActionResult> RunFcmRulesNow([FromBody] AdminFcmRunNowDto? dto, CancellationToken ct)
    {
        var cfg = await ScheduledFcmPushService.LoadConfigAsync(_db, ct);
        var dryRun = dto?.DryRun ?? false;
        var summary = await _fcmScheduler.RunRulesNowAsync(_db, cfg, triggeredBy: CurrentUsername, dryRun: dryRun, ct: ct);

        if (!dryRun)
        {
            cfg.LastRunAt = DateTime.UtcNow;
            cfg.LastRunSlot = $"manual|{DateTime.UtcNow:HH:mm}";
            cfg.LastRunSummary = summary.Note;
            await ScheduledFcmPushService.SaveConfigAsync(_db, cfg, CurrentUsername, ct);
        }

        return Ok(ApiResponse<FcmRunSummary>.Ok(summary, summary.Note ?? "Đã hoàn tất kiểm tra."));
    }

    private static string ClampStr(string? val, int maxLen, string fallback)
    {
        var s = (val ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(s)) return fallback;
        return s.Length > maxLen ? s[..maxLen] : s;
    }
}

// ─── Request / Config DTOs ───────────────────────────────────────────────────
public class AdminUnlockRequest
{
    public string Credential { get; set; } = string.Empty;
    public string Mode { get; set; } = "auto"; // auto | pin | password
    public string? SecretKey { get; set; }
}

public class AdminSecurityPolicyUpdateDto
{
    public string? NewPin { get; set; }
    public bool ClearPin { get; set; }
    public bool RequirePinOnEnter { get; set; } = true;
    public bool RequirePinOnCritical { get; set; } = true;
    public bool RequireSecretKey { get; set; } = false;
    public int ElevationTimeoutMinutes { get; set; } = 15;
}

public class AdminEditUserDto
{
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public string? Department { get; set; }
    public string? Position { get; set; }
    public Guid RoleId { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsHidden { get; set; } = false;
}

public class AdminToggleFlagDto
{
    public bool Value { get; set; }
}

public class AdminBanIpDto
{
    public string IpAddress { get; set; } = string.Empty;
    public string? Reason { get; set; }
    public int? DurationHours { get; set; } // null or <= 0 => permanent
}

public class AdminBrandingConfig
{
    public string AppName { get; set; } = "IMEX N";
    public string AppSubtitle { get; set; } = "Quản lý xuất nhập khẩu";
    public string CompanyName { get; set; } = "CÔNG TY TNHH HIỆP LỢI";
    public string BrowserTitle { get; set; } = "IMEX N — Hệ Thống Quản Lý Xuất Nhập Khẩu";
    public string LoginHeadline { get; set; } = "Nền tảng điều hành xuất nhập khẩu sợi & kế toán hải quan";
    public string LoginDescription { get; set; } = "Quản lý xuyên suốt vòng đời lô hàng quốc tế từ Hợp đồng ngoại thương, Invoice, Packing List, Vận đơn đường biển B/L đến Tờ khai VNACCS và phân bổ giá vốn.";
    public string? LogoUrl { get; set; }
    public string? LoginBgUrl { get; set; }
    public int LoginBgOverlay { get; set; } = 32;
    public string NavbarThemeId { get; set; } = "navy-default";
    public string? CustomSidebarBg { get; set; }
    public string? CustomSidebarText { get; set; }
    public string? CustomSidebarMuted { get; set; }
    public string? CustomSidebarAccent { get; set; }
    public string? CustomSidebarBorder { get; set; }
    public string? CustomBrandPrimary { get; set; }
}

public class AdminNavigationConfig
{
    public List<string> GroupOrder { get; set; } = new();
    public List<string> HiddenGroups { get; set; } = new();
    public Dictionary<string, string> GroupLabels { get; set; } = new();
    public Dictionary<string, List<string>> ItemOrder { get; set; } = new();
    public Dictionary<string, string> PageLabels { get; set; } = new();
    public List<string> HiddenTabs { get; set; } = new();
    public List<string> MaintenanceTabs { get; set; } = new();
    public string MaintenanceMessage { get; set; } = "Phân hệ này đang được Quản trị viên bảo trì định kỳ. Vui lòng quay lại sau.";
}

public class AdminNavigationOrderPatchDto
{
    public List<string>? GroupOrder { get; set; }
    public Dictionary<string, List<string>>? ItemOrder { get; set; }
}

public class AdminNavigationGroupPatchDto
{
    public string GroupId { get; set; } = string.Empty;
    public bool? Hidden { get; set; }
    public string? Label { get; set; }
}

public class AdminNavigationPagePatchDto
{
    public string Tab { get; set; } = string.Empty;
    public bool? Hidden { get; set; }
    public bool? Maintenance { get; set; }
    public string? Label { get; set; }
}

public class AdminAnnouncementDto
{
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string Severity { get; set; } = "info"; // info | warning | urgent | maintenance
    public string TargetRole { get; set; } = "ALL";
    public bool IsActive { get; set; } = true;
    public bool IsPinned { get; set; } = false;
    public DateTime? ExpiresAt { get; set; }
}

public class AdminFcmCredentialsDto
{
    public string ServiceAccountJson { get; set; } = string.Empty;
}

public class AdminFcmTestDto
{
    public string? Title { get; set; }
    public string? Body { get; set; }
}

public class AdminFcmRunNowDto
{
    public bool DryRun { get; set; } = false;
}

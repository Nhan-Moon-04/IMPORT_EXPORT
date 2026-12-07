using System.Diagnostics;
using System.IO.Compression;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using XNK.Core.DTOs;
using XNK.Core.Entities;
using XNK.Core.Enums;
using XNK.Core.Security;
using XNK.Infrastructure.Data;

namespace XNK.API.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public class SystemController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IConfiguration _config;
    private readonly IWebHostEnvironment _env;
    private readonly ILogger<SystemController> _logger;
    private const int BcryptWorkFactor = 12;

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = false
    };

    private static readonly (string Module, string Label)[] DefaultModules =
    {
        ("Shipments", "Quản lý Lô hàng XNK"),
        ("Documents", "Chứng từ & Kho Upload"),
        ("Customs",   "Tờ khai & Thuế Hải quan"),
        ("Products",  "Sản phẩm sợi & HS Code"),
        ("Pricing",   "Bảng giá Mua vào / Bán ra"),
        ("Partners",  "Đối tác (NCC, Khách hàng, Hãng tàu)"),
        ("Reports",   "Tra cứu & Báo cáo Kế toán"),
        ("System",    "Cấu hình, Người dùng, Nhật ký & Sao lưu")
    };

    public SystemController(AppDbContext db, IConfiguration config, IWebHostEnvironment env, ILogger<SystemController> logger)
    {
        _db = db;
        _config = config;
        _env = env;
        _logger = logger;
    }

    private string CurrentUsername => User.FindFirstValue(ClaimTypes.Name) ?? "admin";
    private string? CurrentUserId => User.FindFirstValue(ClaimTypes.NameIdentifier);
    private string BackupDirectory
    {
        get
        {
            var dir = Path.Combine(_env.ContentRootPath, "backups");
            Directory.CreateDirectory(dir);
            return dir;
        }
    }

    private string ClientIp
    {
        get
        {
            if (HttpContext.Items.TryGetValue("XnkResolvedPublicIp", out var resolved) && resolved is string s && !string.IsNullOrWhiteSpace(s))
                return s;
            var ip = HttpContext.Connection.RemoteIpAddress?.ToString();
            return ip == "::1" ? "127.0.0.1" : (ip ?? "127.0.0.1");
        }
    }

    // ==================== 1. SYSTEM SETTINGS ====================

    private async Task EnsureSettingsTableAsync()
    {
        await _db.Database.ExecuteSqlRawAsync(@"
            CREATE TABLE IF NOT EXISTS system_settings (
                key VARCHAR(100) PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_by VARCHAR(100) NULL
            );");
    }

    [HttpGet("settings")]
    public async Task<IActionResult> GetSettings()
    {
        await EnsureSettingsTableAsync();
        var conn = (NpgsqlConnection)_db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();

        await using var cmd = new NpgsqlCommand("SELECT value, updated_at, updated_by FROM system_settings WHERE key = 'default'", conn);
        await using var reader = await cmd.ExecuteReaderAsync();
        if (await reader.ReadAsync())
        {
            var json = reader.GetString(0);
            var dto = JsonSerializer.Deserialize<SystemSettingsDto>(json, JsonOpts) ?? new SystemSettingsDto();
            dto.UpdatedAt = reader.GetDateTime(1);
            dto.UpdatedBy = reader.IsDBNull(2) ? null : reader.GetString(2);
            return Ok(ApiResponse<SystemSettingsDto>.Ok(dto));
        }

        return Ok(ApiResponse<SystemSettingsDto>.Ok(new SystemSettingsDto()));
    }

    [HttpPut("settings")]
    public async Task<IActionResult> SaveSettings([FromBody] SystemSettingsDto dto)
    {
        await EnsureSettingsTableAsync();
        var now = DateTime.UtcNow;
        dto.UpdatedAt = now;
        dto.UpdatedBy = CurrentUsername;

        var json = JsonSerializer.Serialize(dto, JsonOpts);
        var conn = (NpgsqlConnection)_db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();

        string? oldJson = null;
        await using (var sel = new NpgsqlCommand("SELECT value FROM system_settings WHERE key = 'default'", conn))
        {
            var res = await sel.ExecuteScalarAsync();
            if (res != null && res != DBNull.Value) oldJson = res.ToString();
        }

        await using (var upsert = new NpgsqlCommand(@"
            INSERT INTO system_settings (key, value, updated_at, updated_by)
            VALUES ('default', @val, @ts, @by)
            ON CONFLICT (key) DO UPDATE SET value = @val, updated_at = @ts, updated_by = @by;", conn))
        {
            upsert.Parameters.AddWithValue("val", json);
            upsert.Parameters.AddWithValue("ts", now);
            upsert.Parameters.AddWithValue("by", CurrentUsername);
            await upsert.ExecuteNonQueryAsync();
        }

        _db.AuditLogs.Add(new AuditLog
        {
            UserId = CurrentUserId,
            UserName = CurrentUsername,
            Timestamp = now,
            Action = AuditAction.Update,
            Module = "SystemSettings",
            EntityType = "SystemSettings",
            OldValues = oldJson,
            NewValues = json,
            IpAddress = ClientIp,
            Description = $"Cập nhật cấu hình hệ thống ({dto.CompanyName}, Tỷ giá {dto.ExchangeRate:N0})"
        });
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<SystemSettingsDto>.Ok(dto, "Đã lưu cấu hình hệ thống vào PostgreSQL"));
    }

    // ==================== 2. USERS & ROLES & PERMISSIONS ====================

    [HttpGet("users")]
    public async Task<IActionResult> GetUsers([FromQuery] string? search, [FromQuery] Guid? roleId, [FromQuery] bool? isActive)
    {
        var isAdminCaller = string.Equals(User.FindFirstValue(ClaimTypes.Role), "Admin", StringComparison.OrdinalIgnoreCase);
        var query = _db.Users
            .Include(u => u.Role)
            .AsNoTracking()
            .Where(u => isAdminCaller || !u.IsHidden)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var kw = search.Trim().ToLower();
            query = query.Where(u =>
                u.Username.ToLower().Contains(kw) ||
                u.FullName.ToLower().Contains(kw) ||
                u.Email.ToLower().Contains(kw) ||
                (u.Department != null && u.Department.ToLower().Contains(kw)));
        }

        if (roleId.HasValue)
            query = query.Where(u => u.RoleId == roleId.Value);

        if (isActive.HasValue)
            query = query.Where(u => u.IsActive == isActive.Value);

        var items = await query
            .OrderByDescending(u => u.Role.Name == "Admin")
            .ThenBy(u => u.Username)
            .Select(u => new AdminUserDto
            {
                Id = u.Id,
                FullName = u.FullName,
                Username = u.Username,
                Email = u.Email,
                Phone = u.Phone,
                Department = u.Department,
                Position = u.Position,
                IsActive = u.IsActive,
                RoleId = u.RoleId,
                RoleName = u.Role.Name,
                RoleDescription = u.Role.Description,
                LastLoginAt = u.LastLoginAt,
                CreatedAt = u.CreatedAt
            })
            .ToListAsync();

        return Ok(ApiResponse<List<AdminUserDto>>.Ok(items));
    }

    private static string AppendDeletedSuffix(string value, int maxLen)
    {
        var suffix = $"_del_{Guid.NewGuid():N}"[..12];
        var keep = Math.Max(1, maxLen - suffix.Length);
        return (value.Length > keep ? value[..keep] : value) + suffix;
    }

    private async Task ReleaseSoftDeletedUniqueFieldsAsync(string? unameLower, string? emailLower)
    {
        var conflicts = await _db.Users
            .IgnoreQueryFilters()
            .Where(u => u.IsDeleted &&
                ((unameLower != null && u.Username.ToLower() == unameLower) ||
                 (emailLower != null && u.Email.ToLower() == emailLower)))
            .ToListAsync();

        foreach (var stale in conflicts)
        {
            if (unameLower != null && stale.Username.Equals(unameLower, StringComparison.OrdinalIgnoreCase))
                stale.Username = AppendDeletedSuffix(stale.Username, 50);
            if (emailLower != null && stale.Email.Equals(emailLower, StringComparison.OrdinalIgnoreCase))
                stale.Email = AppendDeletedSuffix(stale.Email, 100);
        }
    }

    [HttpPost("users")]
    public async Task<IActionResult> CreateUser([FromBody] CreateAdminUserDto dto)
    {
        var uname = dto.Username.Trim().ToLower();
        var email = dto.Email.Trim().ToLower();

        if (await _db.Users.AnyAsync(u => u.Username.ToLower() == uname))
            return BadRequest(ApiResponse<object>.Error($"Tên đăng nhập '@{dto.Username}' đã tồn tại."));

        if (await _db.Users.AnyAsync(u => u.Email.ToLower() == email))
            return BadRequest(ApiResponse<object>.Error($"Email '{dto.Email}' đã được sử dụng."));

        var role = await _db.Roles.FindAsync(dto.RoleId);
        if (role == null)
            return BadRequest(ApiResponse<object>.Error("Vai trò được chọn không tồn tại."));

        await ReleaseSoftDeletedUniqueFieldsAsync(uname, email);

        var user = new User
        {
            Id = Guid.NewGuid(),
            Username = dto.Username.Trim(),
            FullName = dto.FullName.Trim(),
            Email = dto.Email.Trim(),
            Phone = dto.Phone?.Trim(),
            Department = dto.Department?.Trim(),
            Position = dto.Position?.Trim(),
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password, workFactor: BcryptWorkFactor),
            RoleId = role.Id,
            IsActive = dto.IsActive,
            CreatedAt = DateTime.UtcNow,
            CreatedBy = CurrentUsername
        };

        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<AdminUserDto>.Ok(new AdminUserDto
        {
            Id = user.Id,
            FullName = user.FullName,
            Username = user.Username,
            Email = user.Email,
            Phone = user.Phone,
            Department = user.Department,
            Position = user.Position,
            IsActive = user.IsActive,
            RoleId = role.Id,
            RoleName = role.Name,
            RoleDescription = role.Description,
            CreatedAt = user.CreatedAt
        }, $"Đã tạo tài khoản @{user.Username}"));
    }

    [HttpPut("users/{id}")]
    public async Task<IActionResult> UpdateUser(Guid id, [FromBody] UpdateAdminUserDto dto)
    {
        var user = await _db.Users.Include(u => u.Role).FirstOrDefaultAsync(u => u.Id == id && !u.IsDeleted);
        if (user == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy tài khoản."));

        var email = dto.Email.Trim().ToLower();
        if (await _db.Users.AnyAsync(u => u.Email.ToLower() == email && u.Id != id && !u.IsDeleted))
            return BadRequest(ApiResponse<object>.Error($"Email '{dto.Email}' đã thuộc tài khoản khác."));

        var role = await _db.Roles.FindAsync(dto.RoleId);
        if (role == null)
            return BadRequest(ApiResponse<object>.Error("Vai trò không hợp lệ."));

        if (CurrentUserId == id.ToString() && !dto.IsActive)
            return BadRequest(ApiResponse<object>.Error("Không thể tự khóa tài khoản đang đăng nhập."));

        await ReleaseSoftDeletedUniqueFieldsAsync(null, email);

        user.FullName = dto.FullName.Trim();
        user.Email = dto.Email.Trim();
        user.Phone = dto.Phone?.Trim();
        user.Department = dto.Department?.Trim();
        user.Position = dto.Position?.Trim();
        user.RoleId = role.Id;
        user.IsActive = dto.IsActive;
        user.UpdatedAt = DateTime.UtcNow;
        user.UpdatedBy = CurrentUsername;

        await _db.SaveChangesAsync();

        return Ok(ApiResponse<AdminUserDto>.Ok(new AdminUserDto
        {
            Id = user.Id,
            FullName = user.FullName,
            Username = user.Username,
            Email = user.Email,
            Phone = user.Phone,
            Department = user.Department,
            Position = user.Position,
            IsActive = user.IsActive,
            RoleId = role.Id,
            RoleName = role.Name,
            RoleDescription = role.Description,
            LastLoginAt = user.LastLoginAt,
            CreatedAt = user.CreatedAt
        }, $"Đã cập nhật tài khoản @{user.Username}"));
    }

    [HttpPatch("users/{id}/toggle-active")]
    public async Task<IActionResult> ToggleUserActive(Guid id)
    {
        var user = await _db.Users.Include(u => u.Role).FirstOrDefaultAsync(u => u.Id == id && !u.IsDeleted);
        if (user == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy tài khoản."));

        if (CurrentUserId == id.ToString())
            return BadRequest(ApiResponse<object>.Error("Không thể tự khóa tài khoản đang đăng nhập."));

        user.IsActive = !user.IsActive;
        user.UpdatedAt = DateTime.UtcNow;
        user.UpdatedBy = CurrentUsername;
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<object>.Ok(
            new { user.Id, user.IsActive },
            user.IsActive ? $"Đã mở khóa tài khoản @{user.Username}" : $"Đã khóa tài khoản @{user.Username}"
        ));
    }

    [HttpPost("users/{id}/reset-password")]
    public async Task<IActionResult> ResetUserPassword(Guid id, [FromBody] ResetUserPasswordDto dto)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id && !u.IsDeleted);
        if (user == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy tài khoản."));

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.NewPassword, workFactor: BcryptWorkFactor);
        user.UpdatedAt = DateTime.UtcNow;
        user.UpdatedBy = CurrentUsername;

        _db.AuditLogs.Add(new AuditLog
        {
            UserId = CurrentUserId,
            UserName = CurrentUsername,
            Timestamp = DateTime.UtcNow,
            Action = AuditAction.Update,
            Module = "System",
            EntityType = "User",
            EntityId = user.Id,
            IpAddress = ClientIp,
            Description = $"Admin đặt lại mật khẩu cho @{user.Username}"
        });
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<object>.Ok(null!, $"Đã đặt lại mật khẩu cho @{user.Username}"));
    }

    [HttpDelete("users/{id}")]
    public async Task<IActionResult> DeleteUser(Guid id)
    {
        var user = await _db.Users.Include(u => u.Role).FirstOrDefaultAsync(u => u.Id == id && !u.IsDeleted);
        if (user == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy tài khoản."));

        if (CurrentUserId == id.ToString())
            return BadRequest(ApiResponse<object>.Error("Không thể xóa tài khoản đang đăng nhập."));

        if (user.Role.Name == "Admin")
        {
            var adminCount = await _db.Users.CountAsync(u => !u.IsDeleted && u.Role.Name == "Admin");
            if (adminCount <= 1)
                return BadRequest(ApiResponse<object>.Error("Phải giữ lại ít nhất 1 tài khoản Admin trong hệ thống."));
        }

        var deletedUsername = user.Username;
        user.Username = AppendDeletedSuffix(user.Username, 50);
        user.Email = AppendDeletedSuffix(user.Email, 100);
        user.IsDeleted = true;
        user.IsActive = false;
        user.UpdatedAt = DateTime.UtcNow;
        user.UpdatedBy = CurrentUsername;
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<object>.Ok(null!, $"Đã xóa tài khoản @{deletedUsername}"));
    }

    [HttpGet("roles")]
    public async Task<IActionResult> GetRoles()
    {
        await DbInitializer.SeedRbacRolesAsync(_db);

        var roles = await _db.Roles
            .Include(r => r.Permissions)
            .Include(r => r.Users)
            .ToListAsync();

        var ordered = roles
            .OrderBy(r => RbacCatalog.RoleSortOrder(r.Name))
            .ThenBy(r => r.Name)
            .ToList();

        var result = ordered.Select(r =>
        {
            var defaults = RbacCatalog.BuildDefaultPermissionDtos(r.Name);
            return new RoleDto
            {
                Id = r.Id,
                Name = r.Name,
                Description = r.Description,
                UserCount = r.Users.Count(u => !u.IsDeleted),
                Permissions = defaults.Select(def =>
                {
                    var p = r.Permissions.FirstOrDefault(x => string.Equals(x.Module, def.Module, StringComparison.OrdinalIgnoreCase));
                    return new RolePermissionItemDto
                    {
                        Module = def.Module,
                        Name = def.Name,
                        CanView = p?.CanView ?? def.CanView,
                        CanCreate = p?.CanCreate ?? def.CanCreate,
                        CanEdit = p?.CanEdit ?? def.CanEdit,
                        CanDelete = p?.CanDelete ?? def.CanDelete,
                        CanUpload = p?.CanUpload ?? def.CanUpload,
                        CanDownload = p?.CanDownload ?? def.CanDownload,
                        CanExport = p?.CanExport ?? def.CanExport
                    };
                }).ToList()
            };
        }).ToList();

        return Ok(ApiResponse<List<RoleDto>>.Ok(result));
    }

    [HttpPut("roles/{roleId}/permissions")]
    public async Task<IActionResult> UpdateRolePermissions(Guid roleId, [FromBody] UpdateRolePermissionsDto dto)
    {
        var role = await _db.Roles.Include(r => r.Permissions).FirstOrDefaultAsync(r => r.Id == roleId);
        if (role == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy vai trò."));

        var isAdminRole = string.Equals(role.Name, "Admin", StringComparison.OrdinalIgnoreCase);

        foreach (var item in dto.Permissions)
        {
            // Chống tự khóa quyền quản trị của vai trò Admin
            var canView = item.CanView;
            var canCreate = canView && item.CanCreate;
            var canEdit = canView && item.CanEdit;
            var canDelete = canView && item.CanDelete;
            var canUpload = canView && item.CanUpload;
            var canDownload = canView && item.CanDownload;
            var canExport = canView && item.CanExport;

            if (isAdminRole && string.Equals(item.Module, "System", StringComparison.OrdinalIgnoreCase))
            {
                canView = canCreate = canEdit = canDelete = canUpload = canDownload = canExport = true;
            }

            var existing = role.Permissions.FirstOrDefault(p => string.Equals(p.Module, item.Module, StringComparison.OrdinalIgnoreCase));
            if (existing == null)
            {
                _db.Permissions.Add(new Permission
                {
                    Id = Guid.NewGuid(),
                    RoleId = role.Id,
                    Module = item.Module,
                    Name = string.IsNullOrWhiteSpace(item.Name) ? item.Module : item.Name,
                    CanView = canView,
                    CanCreate = canCreate,
                    CanEdit = canEdit,
                    CanDelete = canDelete,
                    CanUpload = canUpload,
                    CanDownload = canDownload,
                    CanExport = canExport,
                    CreatedAt = DateTime.UtcNow
                });
            }
            else
            {
                existing.CanView = canView;
                existing.CanCreate = canCreate;
                existing.CanEdit = canEdit;
                existing.CanDelete = canDelete;
                existing.CanUpload = canUpload;
                existing.CanDownload = canDownload;
                existing.CanExport = canExport;
                existing.UpdatedAt = DateTime.UtcNow;
            }
        }

        _db.AuditLogs.Add(new AuditLog
        {
            UserId = CurrentUserId,
            UserName = CurrentUsername,
            Timestamp = DateTime.UtcNow,
            Action = AuditAction.Update,
            Module = "System",
            EntityType = "Role",
            EntityId = role.Id,
            IpAddress = ClientIp,
            Description = $"Cập nhật ma trận phân quyền cho vai trò [{role.Name}]"
        });
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<object>.Ok(null!, $"Đã lưu phân quyền cho vai trò {role.Name}"));
    }

    [HttpPost("roles/{roleId}/reset-defaults")]
    public async Task<IActionResult> ResetRoleDefaults(Guid roleId)
    {
        var role = await _db.Roles.Include(r => r.Permissions).FirstOrDefaultAsync(r => r.Id == roleId);
        if (role == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy vai trò."));

        var defaults = RbacCatalog.BuildDefaultPermissionDtos(role.Name);
        foreach (var def in defaults)
        {
            var existing = role.Permissions.FirstOrDefault(p => string.Equals(p.Module, def.Module, StringComparison.OrdinalIgnoreCase));
            if (existing == null)
            {
                _db.Permissions.Add(RbacCatalog.BuildPermissionEntity(role.Id, def));
            }
            else
            {
                existing.Name = def.Name;
                existing.CanView = def.CanView;
                existing.CanCreate = def.CanCreate;
                existing.CanEdit = def.CanEdit;
                existing.CanDelete = def.CanDelete;
                existing.CanUpload = def.CanUpload;
                existing.CanDownload = def.CanDownload;
                existing.CanExport = def.CanExport;
                existing.UpdatedAt = DateTime.UtcNow;
            }
        }

        _db.AuditLogs.Add(new AuditLog
        {
            UserId = CurrentUserId,
            UserName = CurrentUsername,
            Timestamp = DateTime.UtcNow,
            Action = AuditAction.Update,
            Module = "System",
            EntityType = "Role",
            EntityId = role.Id,
            IpAddress = ClientIp,
            Description = $"Khôi phục ma trận phân quyền chuẩn cho vai trò [{role.Name}]"
        });
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<object>.Ok(null!, $"Đã khôi phục quyền chuẩn cho vai trò {role.Name}"));
    }

    // ==================== 3. AUDIT LOGS ====================

    [HttpGet("audit-logs")]
    public async Task<IActionResult> GetAuditLogs(
        [FromQuery] string? search,
        [FromQuery] string? action,
        [FromQuery] string? module,
        [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 30)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 10, 500);

        var baseQuery = _db.AuditLogs.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var kw = search.Trim().ToLower();
            baseQuery = baseQuery.Where(l =>
                (l.UserName != null && l.UserName.ToLower().Contains(kw)) ||
                (l.Description != null && l.Description.ToLower().Contains(kw)) ||
                (l.EntityType != null && l.EntityType.ToLower().Contains(kw)) ||
                (l.Module != null && l.Module.ToLower().Contains(kw)) ||
                (l.IpAddress != null && l.IpAddress.ToLower().Contains(kw)));
        }

        if (!string.IsNullOrWhiteSpace(action) && Enum.TryParse<AuditAction>(action, true, out var parsedAction))
        {
            baseQuery = baseQuery.Where(l => l.Action == parsedAction);
        }

        if (!string.IsNullOrWhiteSpace(module))
        {
            baseQuery = baseQuery.Where(l => l.Module == module);
        }

        if (fromDate.HasValue)
        {
            var fUtc = DateTime.SpecifyKind(fromDate.Value.Date, DateTimeKind.Utc);
            baseQuery = baseQuery.Where(l => l.Timestamp >= fUtc);
        }

        if (toDate.HasValue)
        {
            var tUtc = DateTime.SpecifyKind(toDate.Value.Date.AddDays(1), DateTimeKind.Utc);
            baseQuery = baseQuery.Where(l => l.Timestamp < tUtc);
        }

        var totalCount = await baseQuery.CountAsync();
        var todayUtc = DateTime.UtcNow.Date;
        var todayCount = await _db.AuditLogs.CountAsync(l => l.Timestamp >= todayUtc);
        var createCount = await baseQuery.CountAsync(l => l.Action == AuditAction.Create);
        var updateCount = await baseQuery.CountAsync(l => l.Action == AuditAction.Update);
        var deleteCount = await baseQuery.CountAsync(l => l.Action == AuditAction.Delete);
        var loginCount = await baseQuery.CountAsync(l => l.Action == AuditAction.Login || l.Action == AuditAction.Logout);

        var items = await baseQuery
            .OrderByDescending(l => l.Timestamp)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(l => new AuditLogDto
            {
                Id = l.Id,
                UserId = l.UserId,
                UserName = l.UserName,
                Timestamp = l.Timestamp,
                Action = l.Action.ToString(),
                Module = l.Module,
                EntityType = l.EntityType,
                EntityId = l.EntityId,
                OldValues = l.OldValues,
                NewValues = l.NewValues,
                IpAddress = l.IpAddress,
                Description = l.Description
            })
            .ToListAsync();

        return Ok(ApiResponse<object>.Ok(new
        {
            items,
            totalCount,
            page,
            pageSize,
            stats = new { todayCount, createCount, updateCount, deleteCount, loginCount }
        }));
    }

    [HttpDelete("audit-logs/cleanup")]
    public async Task<IActionResult> CleanupOldAuditLogs([FromQuery] int olderThanDays = 90)
    {
        if (olderThanDays < 7)
            return BadRequest(ApiResponse<object>.Error("Chỉ cho phép dọn nhật ký cũ hơn tối thiểu 7 ngày."));

        var cutoff = DateTime.UtcNow.AddDays(-olderThanDays);
        var deleted = await _db.AuditLogs.Where(l => l.Timestamp < cutoff).ExecuteDeleteAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            UserId = CurrentUserId,
            UserName = CurrentUsername,
            Timestamp = DateTime.UtcNow,
            Action = AuditAction.Delete,
            Module = "System",
            EntityType = "AuditLog",
            IpAddress = ClientIp,
            Description = $"Dọn dẹp {deleted} bản ghi nhật ký cũ hơn {olderThanDays} ngày"
        });
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<object>.Ok(new { deleted }, $"Đã xóa {deleted} bản ghi nhật ký cũ hơn {olderThanDays} ngày."));
    }

    // ==================== 4. POSTGRESQL BACKUP & RESTORE ====================

    private (string Host, int Port, string Database, string Username, string Password) ParsePgConnection()
    {
        var cs = _config.GetConnectionString("DefaultConnection") ?? string.Empty;
        var sb = new NpgsqlConnectionStringBuilder(cs);
        return (sb.Host ?? "localhost", sb.Port, sb.Database ?? "xnk_db", sb.Username ?? "xnk_admin", sb.Password ?? "");
    }

    private static string FormatBytes(long bytes)
    {
        if (bytes >= 1024L * 1024 * 1024) return $"{bytes / (1024.0 * 1024 * 1024):F2} GB";
        if (bytes >= 1024L * 1024) return $"{bytes / (1024.0 * 1024):F2} MB";
        if (bytes >= 1024L) return $"{bytes / 1024.0:F1} KB";
        return $"{bytes} B";
    }

    private List<BackupFileDto> ListBackupFiles()
    {
        var dir = BackupDirectory;
        var allowedExts = new[] { ".sql", ".gz", ".dump" };
        return Directory.GetFiles(dir)
            .Select(path => new FileInfo(path))
            .Where(fi => allowedExts.Any(ext => fi.Name.EndsWith(ext, StringComparison.OrdinalIgnoreCase)) &&
                         !fi.Name.EndsWith(".tmp", StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(fi => fi.CreationTimeUtc)
            .Select(fi => new BackupFileDto
            {
                FileName = fi.Name,
                SizeBytes = fi.Length,
                SizeFormatted = FormatBytes(fi.Length),
                CreatedAt = fi.CreationTimeUtc,
                Type = fi.Name.Contains("_upload", StringComparison.OrdinalIgnoreCase) || fi.Name.StartsWith("upload_", StringComparison.OrdinalIgnoreCase)
                    ? "Tải lên thủ công"
                    : (fi.Name.Contains("_auto", StringComparison.OrdinalIgnoreCase) ? "Tự động" : "Thủ công (pg_dump)"),
                Status = "Success"
            })
            .ToList();
    }

    [HttpGet("backups")]
    public async Task<IActionResult> GetBackupsOverview()
    {
        var pg = ParsePgConnection();
        var overview = new BackupOverviewDto
        {
            DatabaseName = pg.Database,
            Backups = ListBackupFiles()
        };

        try
        {
            var conn = (NpgsqlConnection)_db.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();
            overview.Connected = true;

            await using (var cmd = new NpgsqlCommand("SELECT version(), pg_database_size(current_database()), (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database())::int", conn))
            await using (var r = await cmd.ExecuteReaderAsync())
            {
                if (await r.ReadAsync())
                {
                    var ver = r.GetString(0);
                    var parts = ver.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                    overview.DatabaseEngine = parts.Length >= 2 ? $"PostgreSQL {parts[1]}" : "PostgreSQL";
                    overview.DatabaseSizeBytes = r.GetInt64(1);
                    overview.DatabaseSizeFormatted = FormatBytes(overview.DatabaseSizeBytes);
                    overview.ActiveConnections = r.GetInt32(2);
                }
            }

            long totalRows = 0;
            totalRows += await _db.Shipments.CountAsync();
            totalRows += await _db.Products.CountAsync();
            totalRows += await _db.Invoices.CountAsync();
            totalRows += await _db.Documents.CountAsync();
            totalRows += await _db.Users.CountAsync();
            totalRows += await _db.AuditLogs.CountAsync();
            overview.TotalRecords = totalRows;
        }
        catch
        {
            overview.Connected = false;
        }

        return Ok(ApiResponse<BackupOverviewDto>.Ok(overview));
    }

    [HttpPost("backups")]
    public async Task<IActionResult> CreateBackup()
    {
        var pg = ParsePgConnection();
        var stamp = DateTime.UtcNow.AddHours(7).ToString("yyyyMMdd_HHmmss");
        var fileName = $"backup_{pg.Database}_{stamp}.sql.gz";
        var destPath = Path.Combine(BackupDirectory, fileName);

        var (ok, sqlBytes, err) = await RunPgDumpAsync(pg);
        if (!ok || sqlBytes.Length == 0)
        {
            _logger.LogError("pg_dump failed while creating backup {FileName}: {Error}", fileName, err);
            return StatusCode(500, ApiResponse<object>.Error("Không thể tạo bản sao lưu cơ sở dữ liệu lúc này. Vui lòng kiểm tra nhật ký máy chủ."));
        }

        await using (var fs = new FileStream(destPath, FileMode.Create, FileAccess.Write))
        await using (var gz = new GZipStream(fs, CompressionLevel.Optimal))
        {
            await gz.WriteAsync(sqlBytes);
        }

        var fi = new FileInfo(destPath);
        _db.AuditLogs.Add(new AuditLog
        {
            UserId = CurrentUserId,
            UserName = CurrentUsername,
            Timestamp = DateTime.UtcNow,
            Action = AuditAction.Create,
            Module = "Backup",
            EntityType = "DatabaseBackup",
            IpAddress = ClientIp,
            Description = $"Sao lưu PostgreSQL thành công: {fileName} ({FormatBytes(fi.Length)})"
        });
        await _db.SaveChangesAsync();

        var dto = new BackupFileDto
        {
            FileName = fi.Name,
            SizeBytes = fi.Length,
            SizeFormatted = FormatBytes(fi.Length),
            CreatedAt = fi.CreationTimeUtc,
            Type = "Thủ công (pg_dump)",
            Status = "Success"
        };
        return Ok(ApiResponse<BackupFileDto>.Ok(dto, $"Đã tạo bản sao lưu {fileName}"));
    }

    [HttpPost("backups/upload")]
    [RequestSizeLimit(100_000_000)]
    [RequestFormLimits(MultipartBodyLengthLimit = 100_000_000)]
    public async Task<IActionResult> UploadBackup(IFormFile? file)
    {
        if (file == null || file.Length <= 0)
            return BadRequest(ApiResponse<object>.Error("Vui lòng chọn tệp sao lưu hợp lệ (.sql, .sql.gz hoặc .dump)."));

        const long maxBytes = 100L * 1024 * 1024;
        if (file.Length > maxBytes)
            return StatusCode(413, ApiResponse<object>.Error("Dung lượng tệp sao lưu vượt quá giới hạn 100 MB."));

        var origName = Path.GetFileName(file.FileName ?? string.Empty).Trim();
        var lower = origName.ToLowerInvariant();
        string ext;
        if (lower.EndsWith(".sql.gz")) ext = ".sql.gz";
        else if (lower.EndsWith(".sql")) ext = ".sql";
        else if (lower.EndsWith(".dump")) ext = ".dump";
        else if (lower.EndsWith(".gz")) ext = ".gz";
        else
            return BadRequest(ApiResponse<object>.Error("Chỉ chấp nhận tệp sao lưu PostgreSQL định dạng .sql, .sql.gz, .gz hoặc .dump."));

        var rawStem = origName[..^ext.Length];
        var safeStem = System.Text.RegularExpressions.Regex.Replace(rawStem, @"[^a-zA-Z0-9._-]+", "_").Trim('_', '.');
        if (string.IsNullOrWhiteSpace(safeStem)) safeStem = "backup";
        if (safeStem.Length > 64) safeStem = safeStem[..64];

        var stamp = DateTime.UtcNow.AddHours(7).ToString("yyyyMMdd_HHmmss");
        var finalName = safeStem.StartsWith("upload_", StringComparison.OrdinalIgnoreCase)
            ? $"{safeStem}{ext}"
            : $"upload_{safeStem}_{stamp}{ext}";
        var rootFull = Path.GetFullPath(BackupDirectory).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var destPath = Path.GetFullPath(Path.Combine(rootFull, finalName));
        if (!destPath.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase))
            return BadRequest(ApiResponse<object>.Error("Tên tệp sao lưu không hợp lệ."));
        if (System.IO.File.Exists(destPath))
        {
            finalName = $"upload_{safeStem}_{stamp}_{Guid.NewGuid().ToString("N")[..4]}{ext}";
            destPath = Path.GetFullPath(Path.Combine(rootFull, finalName));
        }

        // Validate file signature (Defense-in-Depth) before persisting
        var headerBuf = new byte[Math.Min(4096, (int)file.Length)];
        await using (var peek = file.OpenReadStream())
        {
            var read = await peek.ReadAsync(headerBuf);
            if (read < 2)
                return BadRequest(ApiResponse<object>.Error("Tệp sao lưu quá nhỏ hoặc bị hỏng."));

            if (ext is ".sql.gz" or ".gz")
            {
                if (headerBuf[0] != 0x1F || headerBuf[1] != 0x8B)
                    return BadRequest(ApiResponse<object>.Error("Tệp .gz không đúng chuẩn GZip (sai chữ ký đầu tệp)."));
            }
            else if (ext == ".dump")
            {
                var sig = System.Text.Encoding.ASCII.GetString(headerBuf, 0, Math.Min(5, read));
                if (sig != "PGDMP")
                    return BadRequest(ApiResponse<object>.Error("Tệp .dump không đúng định dạng PostgreSQL Custom Dump (PGDMP)."));
            }
            else
            {
                for (int i = 0; i < read; i++)
                {
                    if (headerBuf[i] == 0x00)
                        return BadRequest(ApiResponse<object>.Error("Tệp .sql chứa dữ liệu nhị phân không hợp lệ."));
                }
            }
        }

        var tmpPath = destPath + ".tmp";
        try
        {
            await using (var fs = new FileStream(tmpPath, FileMode.Create, FileAccess.Write, FileShare.None))
            {
                await file.CopyToAsync(fs);
            }

            if (ext is ".sql.gz" or ".gz")
            {
                await using var checkFs = new FileStream(tmpPath, FileMode.Open, FileAccess.Read);
                await using var gz = new GZipStream(checkFs, CompressionMode.Decompress);
                var testBuf = new byte[512];
                var n = await gz.ReadAsync(testBuf);
                if (n <= 0) throw new InvalidDataException("Empty gzip payload.");
            }

            System.IO.File.Move(tmpPath, destPath, overwrite: false);
        }
        catch (Exception ex)
        {
            if (System.IO.File.Exists(tmpPath)) System.IO.File.Delete(tmpPath);
            _logger.LogWarning(ex, "Uploaded backup file failed validation: {FileName}", origName);
            return BadRequest(ApiResponse<object>.Error("Tệp sao lưu bị lỗi nén hoặc không thể giải nén. Vui lòng kiểm tra lại tệp."));
        }

        var fi = new FileInfo(destPath);
        _db.AuditLogs.Add(new AuditLog
        {
            UserId = CurrentUserId,
            UserName = CurrentUsername,
            Timestamp = DateTime.UtcNow,
            Action = AuditAction.Create,
            Module = "Backup",
            EntityType = "DatabaseBackup",
            IpAddress = ClientIp,
            Description = $"Tải tệp sao lưu PostgreSQL lên máy chủ: {finalName} (tệp gốc: {origName}, {FormatBytes(fi.Length)})"
        });
        await _db.SaveChangesAsync();

        var dto = new BackupFileDto
        {
            FileName = fi.Name,
            SizeBytes = fi.Length,
            SizeFormatted = FormatBytes(fi.Length),
            CreatedAt = fi.CreationTimeUtc,
            Type = "Tải lên thủ công",
            Status = "Success"
        };
        return Ok(ApiResponse<BackupFileDto>.Ok(dto, $"Đã tải lên bản sao lưu {finalName} ({FormatBytes(fi.Length)})"));
    }

    [HttpGet("backups/{fileName}/download")]
    public IActionResult DownloadBackup(string fileName)
    {
        var safeName = Path.GetFileName(fileName);
        var fullPath = Path.Combine(BackupDirectory, safeName);
        if (!System.IO.File.Exists(fullPath))
            return NotFound(ApiResponse<object>.Error("Không tìm thấy tệp sao lưu."));

        var stream = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read);
        return File(stream, "application/gzip", safeName);
    }

    [HttpPost("backups/{fileName}/restore")]
    public async Task<IActionResult> RestoreBackup(string fileName)
    {
        var safeName = Path.GetFileName(fileName);
        var fullPath = Path.Combine(BackupDirectory, safeName);
        if (!System.IO.File.Exists(fullPath))
            return NotFound(ApiResponse<object>.Error("Không tìm thấy tệp sao lưu."));

        var pg = ParsePgConnection();
        bool ok;
        string err;

        if (safeName.EndsWith(".dump", StringComparison.OrdinalIgnoreCase))
        {
            var dumpBytes = await System.IO.File.ReadAllBytesAsync(fullPath);
            (ok, err) = await RunPgRestoreAsync(pg, dumpBytes);
        }
        else
        {
            byte[] sqlBytes;
            if (safeName.EndsWith(".gz", StringComparison.OrdinalIgnoreCase))
            {
                await using var fs = new FileStream(fullPath, FileMode.Open, FileAccess.Read);
                await using var gz = new GZipStream(fs, CompressionMode.Decompress);
                using var ms = new MemoryStream();
                await gz.CopyToAsync(ms);
                sqlBytes = ms.ToArray();
            }
            else
            {
                sqlBytes = await System.IO.File.ReadAllBytesAsync(fullPath);
            }
            (ok, err) = await RunPsqlRestoreAsync(pg, sqlBytes);
        }

        if (!ok)
        {
            _logger.LogError("Restore failed for backup {FileName}: {Error}", safeName, err);
            return StatusCode(500, ApiResponse<object>.Error("Khôi phục cơ sở dữ liệu thất bại. Vui lòng kiểm tra tệp sao lưu và nhật ký máy chủ."));
        }

        AppDbContext.BumpDataVersion();
        _db.AuditLogs.Add(new AuditLog
        {
            UserId = CurrentUserId,
            UserName = CurrentUsername,
            Timestamp = DateTime.UtcNow,
            Action = AuditAction.Update,
            Module = "Backup",
            EntityType = "DatabaseBackup",
            IpAddress = ClientIp,
            Description = $"Khôi phục cơ sở dữ liệu PostgreSQL từ bản sao lưu {safeName}"
        });
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<object>.Ok(null!, $"Khôi phục CSDL từ {safeName} thành công!"));
    }

    [HttpDelete("backups/{fileName}")]
    public async Task<IActionResult> DeleteBackup(string fileName)
    {
        var safeName = Path.GetFileName(fileName);
        var fullPath = Path.Combine(BackupDirectory, safeName);
        if (!System.IO.File.Exists(fullPath))
            return NotFound(ApiResponse<object>.Error("Không tìm thấy tệp sao lưu."));

        System.IO.File.Delete(fullPath);
        _db.AuditLogs.Add(new AuditLog
        {
            UserId = CurrentUserId,
            UserName = CurrentUsername,
            Timestamp = DateTime.UtcNow,
            Action = AuditAction.Delete,
            Module = "Backup",
            EntityType = "DatabaseBackup",
            IpAddress = ClientIp,
            Description = $"Xóa bản sao lưu {safeName}"
        });
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<object>.Ok(null!, $"Đã xóa bản sao lưu {safeName}"));
    }

    private static async Task<(bool Ok, byte[] Data, string Error)> RunPgDumpAsync((string Host, int Port, string Database, string Username, string Password) pg)
    {
        // Primary: run inside Docker container xnk_postgres via ArgumentList (no shell interpolation)
        var dockerPsi = new ProcessStartInfo
        {
            FileName = "docker",
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        dockerPsi.ArgumentList.Add("exec");
        dockerPsi.ArgumentList.Add("-e");
        dockerPsi.ArgumentList.Add($"PGPASSWORD={pg.Password}");
        dockerPsi.ArgumentList.Add("xnk_postgres");
        dockerPsi.ArgumentList.Add("pg_dump");
        dockerPsi.ArgumentList.Add("-U");
        dockerPsi.ArgumentList.Add(pg.Username);
        dockerPsi.ArgumentList.Add("-d");
        dockerPsi.ArgumentList.Add(pg.Database);
        dockerPsi.ArgumentList.Add("--clean");
        dockerPsi.ArgumentList.Add("--if-exists");
        dockerPsi.ArgumentList.Add("--no-owner");

        try
        {
            using var proc = Process.Start(dockerPsi);
            if (proc != null)
            {
                using var ms = new MemoryStream();
                var copyTask = proc.StandardOutput.BaseStream.CopyToAsync(ms);
                var errTask = proc.StandardError.ReadToEndAsync();
                await Task.WhenAll(copyTask, errTask);
                await proc.WaitForExitAsync();
                if (proc.ExitCode == 0) return (true, ms.ToArray(), string.Empty);
                var errStr = await errTask;
                var nativeRes = await RunNativePgDumpAsync(pg);
                return nativeRes.Ok ? nativeRes : (false, Array.Empty<byte>(), errStr);
            }
        }
        catch { /* fallback to native */ }

        return await RunNativePgDumpAsync(pg);
    }

    private static async Task<(bool Ok, byte[] Data, string Error)> RunNativePgDumpAsync((string Host, int Port, string Database, string Username, string Password) pg)
    {
        var psi = new ProcessStartInfo
        {
            FileName = "pg_dump",
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        psi.ArgumentList.Add("-h");
        psi.ArgumentList.Add(pg.Host);
        psi.ArgumentList.Add("-p");
        psi.ArgumentList.Add(pg.Port.ToString());
        psi.ArgumentList.Add("-U");
        psi.ArgumentList.Add(pg.Username);
        psi.ArgumentList.Add("-d");
        psi.ArgumentList.Add(pg.Database);
        psi.ArgumentList.Add("--clean");
        psi.ArgumentList.Add("--if-exists");
        psi.ArgumentList.Add("--no-owner");
        psi.Environment["PGPASSWORD"] = pg.Password;
        try
        {
            using var proc = Process.Start(psi);
            if (proc == null) return (false, Array.Empty<byte>(), "Cannot start pg_dump.");
            using var ms = new MemoryStream();
            var copyTask = proc.StandardOutput.BaseStream.CopyToAsync(ms);
            var errTask = proc.StandardError.ReadToEndAsync();
            await Task.WhenAll(copyTask, errTask);
            await proc.WaitForExitAsync();
            return proc.ExitCode == 0
                ? (true, ms.ToArray(), string.Empty)
                : (false, Array.Empty<byte>(), await errTask);
        }
        catch (Exception ex)
        {
            return (false, Array.Empty<byte>(), ex.Message);
        }
    }

    private static async Task<(bool Ok, string Error)> RunPsqlRestoreAsync((string Host, int Port, string Database, string Username, string Password) pg, byte[] sqlBytes)
    {
        var dockerPsi = new ProcessStartInfo
        {
            FileName = "docker",
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        dockerPsi.ArgumentList.Add("exec");
        dockerPsi.ArgumentList.Add("-i");
        dockerPsi.ArgumentList.Add("-e");
        dockerPsi.ArgumentList.Add($"PGPASSWORD={pg.Password}");
        dockerPsi.ArgumentList.Add("xnk_postgres");
        dockerPsi.ArgumentList.Add("psql");
        dockerPsi.ArgumentList.Add("-v");
        dockerPsi.ArgumentList.Add("ON_ERROR_STOP=0");
        dockerPsi.ArgumentList.Add("-U");
        dockerPsi.ArgumentList.Add(pg.Username);
        dockerPsi.ArgumentList.Add("-d");
        dockerPsi.ArgumentList.Add(pg.Database);

        try
        {
            using var proc = Process.Start(dockerPsi);
            if (proc != null)
            {
                await proc.StandardInput.BaseStream.WriteAsync(sqlBytes);
                await proc.StandardInput.BaseStream.FlushAsync();
                proc.StandardInput.Close();
                var outTask = proc.StandardOutput.ReadToEndAsync();
                var errTask = proc.StandardError.ReadToEndAsync();
                await Task.WhenAll(outTask, errTask);
                await proc.WaitForExitAsync();
                if (proc.ExitCode == 0) return (true, string.Empty);
                var dockerErr = await errTask;
                var nativeRes = await RunNativePsqlRestoreAsync(pg, sqlBytes);
                return nativeRes.Ok ? nativeRes : (false, dockerErr);
            }
        }
        catch { /* fallback to native psql on VPS */ }

        return await RunNativePsqlRestoreAsync(pg, sqlBytes);
    }

    private static async Task<(bool Ok, string Error)> RunNativePsqlRestoreAsync((string Host, int Port, string Database, string Username, string Password) pg, byte[] sqlBytes)
    {
        var psi = new ProcessStartInfo
        {
            FileName = "psql",
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        psi.ArgumentList.Add("-h");
        psi.ArgumentList.Add(pg.Host);
        psi.ArgumentList.Add("-p");
        psi.ArgumentList.Add(pg.Port.ToString());
        psi.ArgumentList.Add("-U");
        psi.ArgumentList.Add(pg.Username);
        psi.ArgumentList.Add("-d");
        psi.ArgumentList.Add(pg.Database);
        psi.ArgumentList.Add("-v");
        psi.ArgumentList.Add("ON_ERROR_STOP=0");
        psi.Environment["PGPASSWORD"] = pg.Password;

        try
        {
            using var proc = Process.Start(psi);
            if (proc == null) return (false, "Cannot start native psql.");
            await proc.StandardInput.BaseStream.WriteAsync(sqlBytes);
            await proc.StandardInput.BaseStream.FlushAsync();
            proc.StandardInput.Close();
            var outTask = proc.StandardOutput.ReadToEndAsync();
            var errTask = proc.StandardError.ReadToEndAsync();
            await Task.WhenAll(outTask, errTask);
            await proc.WaitForExitAsync();
            return proc.ExitCode == 0 ? (true, string.Empty) : (false, await errTask);
        }
        catch (Exception ex)
        {
            return (false, ex.Message);
        }
    }

    private static async Task<(bool Ok, string Error)> RunPgRestoreAsync((string Host, int Port, string Database, string Username, string Password) pg, byte[] dumpBytes)
    {
        var psi = new ProcessStartInfo
        {
            FileName = "pg_restore",
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        psi.ArgumentList.Add("-h");
        psi.ArgumentList.Add(pg.Host);
        psi.ArgumentList.Add("-p");
        psi.ArgumentList.Add(pg.Port.ToString());
        psi.ArgumentList.Add("-U");
        psi.ArgumentList.Add(pg.Username);
        psi.ArgumentList.Add("-d");
        psi.ArgumentList.Add(pg.Database);
        psi.ArgumentList.Add("--clean");
        psi.ArgumentList.Add("--if-exists");
        psi.ArgumentList.Add("--no-owner");
        psi.Environment["PGPASSWORD"] = pg.Password;

        try
        {
            using var proc = Process.Start(psi);
            if (proc == null) return (false, "Cannot start pg_restore.");
            await proc.StandardInput.BaseStream.WriteAsync(dumpBytes);
            await proc.StandardInput.BaseStream.FlushAsync();
            proc.StandardInput.Close();
            var outTask = proc.StandardOutput.ReadToEndAsync();
            var errTask = proc.StandardError.ReadToEndAsync();
            await Task.WhenAll(outTask, errTask);
            await proc.WaitForExitAsync();
            return proc.ExitCode == 0 ? (true, string.Empty) : (false, await errTask);
        }
        catch (Exception ex)
        {
            return (false, ex.Message);
        }
    }
}

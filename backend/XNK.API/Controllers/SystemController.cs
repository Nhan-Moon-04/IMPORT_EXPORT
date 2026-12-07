using System.Diagnostics;
using System.IO.Compression;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using XNK.API.Services;
using XNK.Core.DTOs;
using XNK.Core.Entities;
using XNK.Core.Enums;
using XNK.Core.Interfaces;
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
    private readonly BackupManagerService _backupManager;
    private readonly ICloudStorageService _cloud;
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

    public SystemController(
        AppDbContext db,
        IConfiguration config,
        IWebHostEnvironment env,
        BackupManagerService backupManager,
        ICloudStorageService cloud,
        ILogger<SystemController> logger)
    {
        _db = db;
        _config = config;
        _env = env;
        _backupManager = backupManager;
        _cloud = cloud;
        _logger = logger;
    }

    private string CurrentUsername => User.FindFirstValue(ClaimTypes.Name) ?? "admin";
    private string? CurrentUserId => User.FindFirstValue(ClaimTypes.NameIdentifier);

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

    // ==================== 4. POSTGRESQL BACKUP & RESTORE (5 CLOUD R2 + 10 VPS) ====================

    [HttpGet("backups")]
    public async Task<IActionResult> GetBackupsOverview([FromQuery] bool refreshQuota = false)
    {
        var overview = await _backupManager.GetOverviewAsync(_db, refreshQuota, HttpContext.RequestAborted);
        return Ok(ApiResponse<BackupOverviewDto>.Ok(overview));
    }

    [HttpGet("storage-status")]
    public async Task<IActionResult> GetStorageStatus([FromQuery] bool refresh = false)
    {
        var quota = await _cloud.GetQuotaStatusAsync(refresh, HttpContext.RequestAborted);
        return Ok(ApiResponse<CloudStorageQuotaDto>.Ok(quota));
    }

    [HttpPost("backups")]
    public async Task<IActionResult> CreateBackup()
    {
        var dbName = new NpgsqlConnectionStringBuilder(_config.GetConnectionString("DefaultConnection") ?? string.Empty).Database ?? "xnk_db";
        var (ok, dto, err) = await _backupManager.CreateBackupAsync(
            _db, $"backup_{dbName}", CurrentUsername, HttpContext.RequestAborted);

        if (!ok || dto == null)
        {
            _logger.LogError("CreateBackup failed: {Error}", err);
            return StatusCode(500, ApiResponse<object>.Error("Không thể tạo bản sao lưu cơ sở dữ liệu lúc này. Vui lòng kiểm tra nhật ký máy chủ."));
        }

        _db.AuditLogs.Add(new AuditLog
        {
            UserId = CurrentUserId,
            UserName = CurrentUsername,
            Timestamp = DateTime.UtcNow,
            Action = AuditAction.Create,
            Module = "Backup",
            EntityType = "DatabaseBackup",
            IpAddress = ClientIp,
            Description = $"Sao lưu PostgreSQL thành công ({dto.StorageLabel}): {dto.FileName} ({dto.SizeFormatted})"
        });
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<BackupFileDto>.Ok(dto, $"Đã tạo bản sao lưu {dto.FileName} ({dto.StorageLabel})"));
    }

    [HttpPost("backups/upload")]
    [RequestSizeLimit(100_000_000)]
    [RequestFormLimits(MultipartBodyLengthLimit = 100_000_000)]
    public async Task<IActionResult> UploadBackup(IFormFile? file)
    {
        var origName = Path.GetFileName(file?.FileName ?? string.Empty).Trim();
        var (ok, statusCode, dto, err) = await _backupManager.UploadBackupAsync(
            _db, file, CurrentUsername, HttpContext.RequestAborted);

        if (!ok || dto == null)
            return StatusCode(statusCode, ApiResponse<object>.Error(err));

        _db.AuditLogs.Add(new AuditLog
        {
            UserId = CurrentUserId,
            UserName = CurrentUsername,
            Timestamp = DateTime.UtcNow,
            Action = AuditAction.Create,
            Module = "Backup",
            EntityType = "DatabaseBackup",
            IpAddress = ClientIp,
            Description = $"Tải tệp sao lưu PostgreSQL ({dto.StorageLabel}): {dto.FileName} (tệp gốc: {origName}, {dto.SizeFormatted})"
        });
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<BackupFileDto>.Ok(dto, $"Đã tải lên bản sao lưu {dto.FileName} ({dto.SizeFormatted})"));
    }

    [HttpGet("backups/{fileName}/download")]
    public async Task<IActionResult> DownloadBackup(string fileName)
    {
        var (found, stream, contentType, safeName) = await _backupManager.OpenBackupReadAsync(
            _db, fileName, HttpContext.RequestAborted);

        if (!found || stream == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy tệp sao lưu."));

        return File(stream, contentType, safeName);
    }

    [HttpPost("backups/{fileName}/restore")]
    public async Task<IActionResult> RestoreBackup(string fileName)
    {
        var safeName = Path.GetFileName(fileName);
        var (found, ok, err) = await _backupManager.RestoreBackupAsync(_db, safeName, HttpContext.RequestAborted);
        if (!found)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy tệp sao lưu."));

        if (!ok)
        {
            _logger.LogError("Restore failed for backup {FileName}: {Error}", safeName, err);
            return StatusCode(500, ApiResponse<object>.Error("Khôi phục cơ sở dữ liệu thất bại. Vui lòng kiểm tra tệp sao lưu và nhật ký máy chủ."));
        }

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
        var (found, safeName) = await _backupManager.DeleteBackupAsync(
            _db, fileName, CurrentUsername, HttpContext.RequestAborted);
        if (!found)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy tệp sao lưu."));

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
}

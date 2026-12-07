using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;
using XNK.Core.DTOs;
using XNK.Core.Entities;
using XNK.Core.Interfaces;
using XNK.Core.Security;
using XNK.Infrastructure.Data;

namespace XNK.Infrastructure.Services;

public class AuthService : IAuthService
{
    private readonly AppDbContext _context;
    private readonly IConfiguration _config;

    public AuthService(AppDbContext context, IConfiguration config)
    {
        _context = context;
        _config = config;
    }

    private const string CurrentPolicyVersion = "PDP-91/2025-v1.0";
    private const int BcryptWorkFactor = 12;
    // Constant-time dummy hash to prevent timing-based username enumeration
    private static readonly string DummyBcryptHash = BCrypt.Net.BCrypt.HashPassword("imexn-dummy-timing-guard", workFactor: BcryptWorkFactor);

    public async Task<AuthResponseDto> LoginAsync(LoginDto dto, string? clientIp = null, string? userAgent = null)
    {
        if (dto.ConsentAccepted == false)
            throw new InvalidOperationException("Bạn cần tích chọn đồng ý xử lý dữ liệu cá nhân theo Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 trước khi đăng nhập.");

        var user = await _context.Users
            .Include(u => u.Role)
                .ThenInclude(r => r.Permissions)
            .FirstOrDefaultAsync(u => u.Username == dto.Username && !u.IsDeleted);

        if (user == null)
        {
            BCrypt.Net.BCrypt.Verify(dto.Password ?? string.Empty, DummyBcryptHash);
            throw new UnauthorizedAccessException("Tên đăng nhập hoặc mật khẩu không đúng.");
        }

        if (!BCrypt.Net.BCrypt.Verify(dto.Password ?? string.Empty, user.PasswordHash))
            throw new UnauthorizedAccessException("Tên đăng nhập hoặc mật khẩu không đúng.");

        if (!user.IsActive)
            throw new UnauthorizedAccessException("Tài khoản đã bị khóa.");

        var nowUtc = DateTime.UtcNow;
        user.LastLoginAt = nowUtc;
        var (accessToken, expiresAt) = GenerateAccessToken(user);
        var refreshToken = GenerateRefreshToken();

        user.RefreshToken = refreshToken;
        user.RefreshTokenExpiryTime = nowUtc.AddDays(7);

        var policyVer = string.IsNullOrWhiteSpace(dto.ConsentPolicyVersion)
            ? CurrentPolicyVersion
            : dto.ConsentPolicyVersion.Trim();
        var purposes = new List<string> { "auth_rbac_audit" };
        if (dto.ConsentPersistSession == true)
            purposes.Add("persist_session_local_storage");

        var consentPayload = JsonSerializer.Serialize(new
        {
            lawRef = "Luật số 91/2025/QH15 & Nghị định 356/2025/NĐ-CP",
            policyVersion = policyVer,
            consentAccepted = dto.ConsentAccepted ?? true,
            consentExplicitUi = dto.ConsentAccepted == true,
            consentPersistSession = dto.ConsentPersistSession == true,
            purposes,
            consentAtUtc = nowUtc.ToString("O"),
            clientTime = dto.ConsentClientTime,
            userAgent = string.IsNullOrWhiteSpace(userAgent)
                ? null
                : (userAgent.Length > 240 ? userAgent[..240] : userAgent)
        });

        _context.AuditLogs.Add(new AuditLog
        {
            UserId = user.Id.ToString(),
            UserName = user.Username,
            Timestamp = nowUtc,
            Action = Core.Enums.AuditAction.Login,
            Module = "Auth",
            EntityType = "User",
            EntityId = user.Id,
            IpAddress = string.IsNullOrWhiteSpace(clientIp) ? null : (clientIp.Length > 50 ? clientIp[..50] : clientIp),
            NewValues = consentPayload,
            Description = dto.ConsentAccepted == true
                ? $"Đăng nhập thành công (@{user.Username}) · Xác nhận đồng ý BVDLCN {policyVer}"
                : $"Đăng nhập thành công (@{user.Username})"
        });
        await _context.SaveChangesAsync();

        return new AuthResponseDto
        {
            AccessToken = accessToken,
            RefreshToken = refreshToken,
            ExpiresAt = expiresAt,
            User = MapToUserDto(user)
        };
    }

    public async Task<AuthResponseDto> RegisterAsync(RegisterDto dto)
    {
        if (await _context.Users.AnyAsync(u => u.Username == dto.Username))
            throw new InvalidOperationException("Tên đăng nhập đã tồn tại.");

        if (await _context.Users.AnyAsync(u => u.Email == dto.Email))
            throw new InvalidOperationException("Email đã được sử dụng.");

        var staffRole = await _context.Roles
            .Include(r => r.Permissions)
            .FirstOrDefaultAsync(r => r.Name == "Staff")
            ?? throw new InvalidOperationException("Role 'Staff' not found.");

        var user = new User
        {
            FullName = dto.FullName,
            Username = dto.Username,
            Email = dto.Email,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password, workFactor: BcryptWorkFactor),
            Phone = dto.Phone,
            Department = dto.Department,
            Position = dto.Position,
            RoleId = staffRole.Id,
            IsActive = true
        };

        _context.Users.Add(user);
        await _context.SaveChangesAsync();

        // Load role for response
        user.Role = staffRole;
        var (accessToken, expiresAt) = GenerateAccessToken(user);
        var refreshToken = GenerateRefreshToken();

        user.RefreshToken = refreshToken;
        user.RefreshTokenExpiryTime = DateTime.UtcNow.AddDays(7);
        _context.AuditLogs.Add(new AuditLog
        {
            UserId = user.Id.ToString(),
            UserName = user.Username,
            Timestamp = DateTime.UtcNow,
            Action = Core.Enums.AuditAction.Login,
            Module = "Auth",
            EntityType = "User",
            EntityId = user.Id,
            Description = $"Đăng nhập thành công (@{user.Username})"
        });
        await _context.SaveChangesAsync();

        return new AuthResponseDto
        {
            AccessToken = accessToken,
            RefreshToken = refreshToken,
            ExpiresAt = expiresAt,
            User = MapToUserDto(user)
        };
    }

    public async Task<AuthResponseDto> RefreshTokenAsync(string refreshToken)
    {
        var user = await _context.Users
            .Include(u => u.Role)
                .ThenInclude(r => r.Permissions)
            .FirstOrDefaultAsync(u => u.RefreshToken == refreshToken && !u.IsDeleted);

        if (user == null || user.RefreshTokenExpiryTime <= DateTime.UtcNow)
            throw new UnauthorizedAccessException("Refresh token không hợp lệ hoặc đã hết hạn.");

        var (newAccessToken, expiresAt) = GenerateAccessToken(user);
        var newRefreshToken = GenerateRefreshToken();

        user.RefreshToken = newRefreshToken;
        user.RefreshTokenExpiryTime = DateTime.UtcNow.AddDays(7);
        await _context.SaveChangesAsync();

        return new AuthResponseDto
        {
            AccessToken = newAccessToken,
            RefreshToken = newRefreshToken,
            ExpiresAt = expiresAt,
            User = MapToUserDto(user)
        };
    }

    public async Task RevokeTokenAsync(string userId)
    {
        var user = await _context.Users.FindAsync(Guid.Parse(userId));
        if (user != null)
        {
            user.RefreshToken = null;
            user.RefreshTokenExpiryTime = null;
            _context.AuditLogs.Add(new AuditLog
            {
                UserId = user.Id.ToString(),
                UserName = user.Username,
                Timestamp = DateTime.UtcNow,
                Action = Core.Enums.AuditAction.Logout,
                Module = "Auth",
                EntityType = "User",
                EntityId = user.Id,
                Description = $"Đăng xuất hệ thống (@{user.Username})"
            });
            await _context.SaveChangesAsync();
        }
    }

    public async Task<UserDto> GetProfileAsync(Guid userId)
    {
        var user = await _context.Users
            .Include(u => u.Role)
                .ThenInclude(r => r.Permissions)
            .FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted)
            ?? throw new KeyNotFoundException("Không tìm thấy tài khoản người dùng.");
        return MapToUserDto(user);
    }

    public async Task<UserDto> UpdateProfileAsync(Guid userId, UpdateProfileDto dto)
    {
        var user = await _context.Users
            .Include(u => u.Role)
                .ThenInclude(r => r.Permissions)
            .FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted)
            ?? throw new KeyNotFoundException("Không tìm thấy tài khoản người dùng.");

        var emailInUse = await _context.Users.AnyAsync(u => u.Email == dto.Email && u.Id != userId && !u.IsDeleted);
        if (emailInUse) throw new InvalidOperationException("Email đã được sử dụng bởi tài khoản khác.");

        user.FullName = dto.FullName.Trim();
        user.Email = dto.Email.Trim();
        user.Phone = dto.Phone?.Trim();
        user.Department = dto.Department?.Trim();
        user.Position = dto.Position?.Trim();
        user.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();
        return MapToUserDto(user);
    }

    public async Task ChangePasswordAsync(Guid userId, ChangePasswordDto dto)
    {
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted)
            ?? throw new KeyNotFoundException("Không tìm thấy tài khoản người dùng.");

        if (!BCrypt.Net.BCrypt.Verify(dto.CurrentPassword, user.PasswordHash))
            throw new InvalidOperationException("Mật khẩu hiện tại không chính xác.");

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.NewPassword, workFactor: BcryptWorkFactor);
        user.UpdatedAt = DateTime.UtcNow;
        _context.AuditLogs.Add(new AuditLog
        {
            UserId = user.Id.ToString(),
            UserName = user.Username,
            Timestamp = DateTime.UtcNow,
            Action = Core.Enums.AuditAction.Update,
            Module = "Auth",
            EntityType = "User",
            EntityId = user.Id,
            Description = $"Đổi mật khẩu đăng nhập (@{user.Username})"
        });
        await _context.SaveChangesAsync();
    }

    public async Task<LegalControllerInfoDto> GetLegalControllerInfoAsync()
    {
        var cp = await _context.CompanyProfiles
            .AsNoTracking()
            .OrderByDescending(c => c.IsDefault)
            .ThenBy(c => c.CreatedAt)
            .FirstOrDefaultAsync();

        if (cp == null)
            return new LegalControllerInfoDto();

        var addressParts = new[] { cp.AddressLine1, cp.AddressLine2 }
            .Where(s => !string.IsNullOrWhiteSpace(s))
            .Select(s => s!.Trim());

        return new LegalControllerInfoDto
        {
            PolicyVersion = CurrentPolicyVersion,
            EffectiveDate = "01/01/2026",
            LawReference = "Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 & Nghị định 356/2025/NĐ-CP",
            ControllerNameVi = !string.IsNullOrWhiteSpace(cp.CompanyNameVi) ? cp.CompanyNameVi : cp.CompanyName,
            ControllerName = cp.CompanyName,
            TaxCode = cp.TaxCode,
            Address = string.Join(", ", addressParts),
            Tel = cp.Tel,
            Email = cp.Email,
            Representative = cp.Representative,
            DpoDepartment = "Bộ phận Quản trị Hệ thống & Bảo vệ Dữ liệu Cá nhân (DPO)",
            IncidentNotificationMaxHours = 72
        };
    }

    public async Task<MyPrivacyDataDto> GetMyPrivacyDataAsync(Guid userId)
    {
        var user = await _context.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted)
            ?? throw new KeyNotFoundException("Không tìm thấy tài khoản người dùng.");

        var userIdStr = userId.ToString();

        var consentLogs = await _context.AuditLogs
            .AsNoTracking()
            .Where(a => a.UserId == userIdStr && a.Module == "Auth" && a.Action == Core.Enums.AuditAction.Login)
            .OrderByDescending(a => a.Timestamp)
            .Take(20)
            .Select(a => new ConsentAuditItemDto
            {
                AuditId = a.Id,
                TimestampUtc = a.Timestamp,
                IpAddress = a.IpAddress,
                Description = a.Description,
                PayloadJson = a.NewValues
            })
            .ToListAsync();

        var rightsLogs = await _context.AuditLogs
            .AsNoTracking()
            .Where(a => a.UserId == userIdStr && a.Module == "Privacy")
            .OrderByDescending(a => a.Timestamp)
            .Take(20)
            .Select(a => new ConsentAuditItemDto
            {
                AuditId = a.Id,
                TimestampUtc = a.Timestamp,
                IpAddress = a.IpAddress,
                Description = a.Description,
                PayloadJson = a.NewValues
            })
            .ToListAsync();

        return new MyPrivacyDataDto
        {
            ExportedAtUtc = DateTime.UtcNow,
            LegalBasis = "Điều 4, Điều 9 & Điều 10 Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15",
            Profile = MapToUserDto(user),
            ConsentRecords = consentLogs,
            RightsRequests = rightsLogs
        };
    }

    public async Task<PrivacyRequestReceiptDto> SubmitPrivacyRequestAsync(Guid userId, PrivacyRequestDto dto, string? clientIp = null)
    {
        var user = await _context.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted)
            ?? throw new KeyNotFoundException("Không tìm thấy tài khoản người dùng.");

        var normalizedType = (dto.RequestType ?? string.Empty).Trim().ToUpperInvariant();
        var allowed = new Dictionary<string, (string Label, string LegalBasis)>
        {
            ["WITHDRAW_CONSENT"] = ("Rút lại sự đồng ý xử lý dữ liệu cá nhân", "Điều 10 Luật số 91/2025/QH15"),
            ["RESTRICT_PROCESSING"] = ("Hạn chế / Phản đối xử lý dữ liệu cá nhân", "Điều 4 & Điều 10 Luật số 91/2025/QH15"),
            ["DELETE_DATA"] = ("Yêu cầu xóa, hủy hoặc khử nhận dạng dữ liệu cá nhân", "Điều 14 Luật số 91/2025/QH15"),
            ["RECTIFY_DATA"] = ("Yêu cầu chỉnh sửa dữ liệu cá nhân", "Điều 13 Luật số 91/2025/QH15"),
            ["COMPLAINT"] = ("Khiếu nại / Phản ánh về bảo vệ dữ liệu cá nhân", "Điều 4 Luật số 91/2025/QH15")
        };

        if (!allowed.TryGetValue(normalizedType, out var meta))
            throw new InvalidOperationException("Loại yêu cầu quyền chủ thể dữ liệu không hợp lệ.");

        var reason = (dto.Reason ?? string.Empty).Trim();
        if (reason.Length < 5)
            throw new InvalidOperationException("Vui lòng mô tả ngắn gọn nội dung yêu cầu (tối thiểu 5 ký tự).");

        var nowUtc = DateTime.UtcNow;
        var receiptCode = $"DSR-{nowUtc:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";

        var payloadJson = JsonSerializer.Serialize(new
        {
            receiptCode,
            requestType = normalizedType,
            requestLabel = meta.Label,
            legalBasis = meta.LegalBasis,
            policyVersion = CurrentPolicyVersion,
            reason,
            submittedAtUtc = nowUtc.ToString("O"),
            status = "RECEIVED"
        });

        _context.AuditLogs.Add(new AuditLog
        {
            UserId = user.Id.ToString(),
            UserName = user.Username,
            Timestamp = nowUtc,
            Action = Core.Enums.AuditAction.Create,
            Module = "Privacy",
            EntityType = "DataSubjectRequest",
            EntityId = user.Id,
            IpAddress = string.IsNullOrWhiteSpace(clientIp) ? null : (clientIp.Length > 50 ? clientIp[..50] : clientIp),
            NewValues = payloadJson,
            Description = $"[{receiptCode}] {meta.Label} (@{user.Username})"
        });

        await _context.SaveChangesAsync();

        return new PrivacyRequestReceiptDto
        {
            ReceiptCode = receiptCode,
            RequestType = normalizedType,
            SubmittedAtUtc = nowUtc,
            PolicyVersion = CurrentPolicyVersion,
            LegalBasis = meta.LegalBasis,
            Message = $"Đã ghi nhận yêu cầu điện tử mã {receiptCode} ({meta.Label}). Bộ phận BVDLCN (DPO) / Quản trị hệ thống sẽ xử lý và phản hồi đúng thời hạn theo Luật 91/2025/QH15."
        };
    }

    private (string Token, DateTime ExpiresAt) GenerateAccessToken(User user)
    {
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_config["Jwt:Key"]!));
        var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var expireHours = double.TryParse(_config["Jwt:ExpireHours"], out var parsedHours) && parsedHours > 0
            ? parsedHours
            : 168d; // Default 1 week (7 days = 168 hours)
        var expiresAt = DateTime.UtcNow.AddHours(expireHours);

        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Name, user.Username),
            new Claim(ClaimTypes.Email, user.Email),
            new Claim(ClaimTypes.GivenName, user.FullName),
            new Claim(ClaimTypes.Role, user.Role.Name),
            new Claim("RoleId", user.RoleId.ToString()),
            new Claim("ver", user.TokenVersion.ToString())
        };

        var token = new JwtSecurityToken(
            issuer: _config["Jwt:Issuer"],
            audience: _config["Jwt:Audience"],
            claims: claims,
            expires: expiresAt,
            signingCredentials: credentials
        );

        return (new JwtSecurityTokenHandler().WriteToken(token), expiresAt);
    }

    private static string GenerateRefreshToken()
    {
        var randomBytes = new byte[64];
        using var rng = RandomNumberGenerator.Create();
        rng.GetBytes(randomBytes);
        return Convert.ToBase64String(randomBytes);
    }

    private static UserDto MapToUserDto(User user)
    {
        var roleName = user.Role?.Name ?? "Staff";
        var defaults = RbacCatalog.BuildDefaultPermissionDtos(roleName);
        var dbPerms = user.Role?.Permissions ?? new List<Permission>();

        var resolvedPerms = defaults.Select(def =>
        {
            if (string.Equals(roleName, "Admin", StringComparison.OrdinalIgnoreCase))
                return def;
            var p = dbPerms.FirstOrDefault(x => string.Equals(x.Module, def.Module, StringComparison.OrdinalIgnoreCase));
            if (p == null) return def;
            return new RolePermissionItemDto
            {
                Module = def.Module,
                Name = def.Name,
                CanView = p.CanView,
                CanCreate = p.CanView && p.CanCreate,
                CanEdit = p.CanView && p.CanEdit,
                CanDelete = p.CanView && p.CanDelete,
                CanUpload = p.CanView && p.CanUpload,
                CanDownload = p.CanView && p.CanDownload,
                CanExport = p.CanView && p.CanExport
            };
        }).ToList();

        return new UserDto
        {
            Id = user.Id,
            FullName = user.FullName,
            Username = user.Username,
            Email = user.Email,
            Phone = user.Phone,
            Department = user.Department,
            Position = user.Position,
            IsActive = user.IsActive,
            RoleName = roleName,
            RoleDescription = user.Role?.Description,
            LastLoginAt = user.LastLoginAt,
            Permissions = resolvedPerms
        };
    }
}

using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;
using XNK.Core.DTOs;
using XNK.Infrastructure.Data;

namespace XNK.API.Security;

/// <summary>
/// Strict per-action Admin Security Gate:
/// 1. Re-verifies real-time PostgreSQL User (IsActive, !IsDeleted, Role == "Admin").
/// 2. Validates HMAC-SHA256 signed X-Admin-Elevation-Token (bound to UserId, IP, Server Secret Key & expiry).
/// 3. For critical destructive actions (RequirePinConfirm = true), validates X-Admin-Confirm-Secret
///    against the Admin's BCrypt PIN or Account Password when policy RequirePinOnCritical is enabled.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class AdminElevatedAttribute : TypeFilterAttribute
{
    public AdminElevatedAttribute(bool requirePinConfirm = false)
        : base(typeof(AdminElevatedFilter))
    {
        Arguments = new object[] { requirePinConfirm };
    }
}

public class AdminElevatedFilter : IAsyncActionFilter
{
    private readonly AppDbContext _db;
    private readonly AdminSecurityService _security;
    private readonly bool _requirePinConfirm;

    public AdminElevatedFilter(AppDbContext db, AdminSecurityService security, bool requirePinConfirm)
    {
        _db = db;
        _security = security;
        _requirePinConfirm = requirePinConfirm;
    }

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var principal = context.HttpContext.User;
        if (principal?.Identity?.IsAuthenticated != true)
        {
            context.Result = new UnauthorizedObjectResult(ApiResponse<object>.Error("Vui lòng đăng nhập."));
            return;
        }

        var uidStr = principal.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(uidStr, out var userId))
        {
            context.Result = new UnauthorizedObjectResult(ApiResponse<object>.Error("Token không hợp lệ."));
            return;
        }

        // Layer 1: Real-time PostgreSQL Admin verification (NEVER trust JWT role claim alone)
        var dbUser = await _db.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted);

        if (dbUser == null || !dbUser.IsActive ||
            !string.Equals(dbUser.Role?.Name, "Admin", StringComparison.OrdinalIgnoreCase))
        {
            context.Result = new ObjectResult(ApiResponse<object>.Error(
                "Chỉ Quản trị viên tối cao (Admin) mới được phép truy cập chức năng này."))
            {
                StatusCode = StatusCodes.Status403Forbidden
            };
            return;
        }

        var clientIp = AdminSecurityService.NormalizeIp(context.HttpContext.Connection.RemoteIpAddress?.ToString());
        var (policy, pinHash) = await _security.LoadPolicyAsync(_db);

        // Layer 2: HMAC-signed Elevation Token check (bound to server Secret Key + IP + UserId + expiry)
        var elevToken = context.HttpContext.Request.Headers["X-Admin-Elevation-Token"].FirstOrDefault();
        var (valid, _, err) = _security.ValidateElevationToken(elevToken, userId, clientIp);
        if (!valid)
        {
            context.Result = new ObjectResult(new
            {
                success = false,
                code = "ADMIN_ELEVATION_REQUIRED",
                message = err,
                pinConfigured = policy.PinConfigured,
                requireSecretKey = policy.RequireSecretKey && policy.ServerSecretKeyConfigured
            })
            {
                StatusCode = StatusCodes.Status423Locked
            };
            return;
        }

        // Layer 3: Critical action second-factor confirmation (PIN or Account Password)
        if (_requirePinConfirm && policy.RequirePinOnCritical)
        {
            var confirmSecret = context.HttpContext.Request.Headers["X-Admin-Confirm-Secret"].FirstOrDefault();
            if (string.IsNullOrWhiteSpace(confirmSecret))
            {
                context.Result = new ObjectResult(new
                {
                    success = false,
                    code = "ADMIN_CONFIRM_REQUIRED",
                    message = "Thao tác nhạy cảm yêu cầu nhập lại mã PIN quản trị hoặc mật khẩu để xác nhận."
                })
                {
                    StatusCode = StatusCodes.Status428PreconditionRequired
                };
                return;
            }

            var pinMatch = !string.IsNullOrWhiteSpace(pinHash) && BCrypt.Net.BCrypt.Verify(confirmSecret, pinHash);
            var pwdMatch = !pinMatch && BCrypt.Net.BCrypt.Verify(confirmSecret, dbUser.PasswordHash);
            if (!pinMatch && !pwdMatch)
            {
                context.Result = new ObjectResult(new
                {
                    success = false,
                    code = "ADMIN_CONFIRM_INVALID",
                    message = "Mã PIN hoặc mật khẩu xác nhận không chính xác."
                })
                {
                    StatusCode = StatusCodes.Status403Forbidden
                };
                return;
            }
        }

        await next();
    }
}

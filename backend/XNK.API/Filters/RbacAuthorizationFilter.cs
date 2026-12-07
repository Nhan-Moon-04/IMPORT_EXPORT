using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;
using XNK.API.Security;
using XNK.Core.DTOs;
using XNK.Core.Security;
using XNK.Infrastructure.Data;

namespace XNK.API.Filters;

/// <summary>
/// Global Strict RBAC Action Filter — Kiểm tra quyền thực tế theo thời gian thực từ PostgreSQL
/// và chế độ Bảo trì phân hệ cho mọi API endpoint đã xác thực.
/// </summary>
public class RbacAuthorizationFilter : IAsyncActionFilter
{
    private readonly AppDbContext _db;
    private readonly AdminSecurityService _adminSecurity;

    public RbacAuthorizationFilter(AppDbContext db, AdminSecurityService adminSecurity)
    {
        _db = db;
        _adminSecurity = adminSecurity;
    }

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        // 1. Bỏ qua các endpoint [AllowAnonymous]
        var endpoint = context.HttpContext.GetEndpoint();
        if (endpoint?.Metadata?.GetMetadata<IAllowAnonymous>() != null)
        {
            await next();
            return;
        }

        var userPrincipal = context.HttpContext.User;
        if (userPrincipal?.Identity?.IsAuthenticated != true)
        {
            await next();
            return;
        }

        var controller = (context.RouteData.Values["controller"]?.ToString() ?? string.Empty).Trim();
        var action = (context.RouteData.Values["action"]?.ToString() ?? string.Empty).Trim();
        var method = context.HttpContext.Request.Method.ToUpperInvariant();
        var path = (context.HttpContext.Request.Path.Value ?? string.Empty).ToLowerInvariant();

        // 2. Xác minh người dùng vẫn tồn tại & chưa bị khóa (hiệu lực tức thì khi Admin khóa tài khoản)
        var idStr = userPrincipal.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(idStr, out var userId))
        {
            context.Result = new UnauthorizedObjectResult(ApiResponse<object>.Error("Phiên đăng nhập không hợp lệ."));
            return;
        }

        var dbUser = await _adminSecurity.GetOrLoadRbacUserAsync(userId, _db);

        if (dbUser == null || !dbUser.IsActive)
        {
            context.Result = new UnauthorizedObjectResult(ApiResponse<object>.Error("Tài khoản đã bị khóa hoặc không còn tồn tại."));
            return;
        }

        // 2b. Kiểm tra TokenVersion (hiệu lực tức thì khi Admin đá phiên / đổi mật khẩu)
        var verClaim = userPrincipal.FindFirstValue("ver");
        if (int.TryParse(verClaim, out var tokenVer))
        {
            if (tokenVer != dbUser.TokenVersion)
            {
                context.Result = new UnauthorizedObjectResult(ApiResponse<object>.Error("Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại."));
                return;
            }
        }
        else if (dbUser.TokenVersion > 1)
        {
            context.Result = new UnauthorizedObjectResult(ApiResponse<object>.Error("Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại."));
            return;
        }

        // 3. Vai trò Admin có toàn quyền
        if (string.Equals(dbUser.RoleName, "Admin", StringComparison.OrdinalIgnoreCase))
        {
            await next();
            return;
        }

        // 4. Các endpoint tự phục vụ (tài khoản cá nhân, đổi mật khẩu, quyền riêng tư 91/2025, thông báo)
        if (IsSelfServiceAllowed(controller, action, method, path))
        {
            await next();
            return;
        }

        // 4b. Kiểm tra chế độ Bảo trì phân hệ (chặn ngay ở Backend bằng HTTP 503 cho non-Admin)
        var maintTab = ResolveMaintenanceTab(controller, path);
        if (!string.IsNullOrEmpty(maintTab))
        {
            var (inMaint, maintMsg) = _adminSecurity.CheckTabMaintenance(maintTab);
            if (inMaint)
            {
                context.Result = new ObjectResult(new
                {
                    success = false,
                    code = "MODULE_MAINTENANCE",
                    tab = maintTab,
                    message = maintMsg
                })
                {
                    StatusCode = StatusCodes.Status503ServiceUnavailable
                };
                return;
            }
        }

        // 5. Xác định phân hệ & hành động bắt buộc
        var requirement = ResolveRequirement(controller, action, method, path);
        if (requirement == null)
        {
            await next();
            return;
        }

        var (allowedModules, requiredAction, actionLabelVi) = requirement.Value;
        var perms = dbUser.Permissions;

        bool hasPerm = allowedModules.Any(mod =>
        {
            var p = perms.FirstOrDefault(x => string.Equals(x.Module, mod, StringComparison.OrdinalIgnoreCase));
            if (p == null)
            {
                var def = RbacCatalog.BuildDefaultPermissionDtos(dbUser.RoleName)
                    .FirstOrDefault(x => string.Equals(x.Module, mod, StringComparison.OrdinalIgnoreCase));
                return def != null && CheckDtoAction(def, requiredAction);
            }
            return CheckEntityAction(p, requiredAction);
        });

        if (!hasPerm)
        {
            var primaryMod = allowedModules[0];
            context.Result = new ObjectResult(ApiResponse<object>.Error(
                $"Bạn không có quyền thực hiện thao tác này (Vai trò: {dbUser.RoleName} · Phân hệ: {primaryMod} · Quyền yêu cầu: {actionLabelVi})."))
            {
                StatusCode = StatusCodes.Status403Forbidden
            };
            return;
        }

        await next();
    }

    private static bool IsSelfServiceAllowed(string controller, string action, string method, string path)
    {
        if (controller.Equals("Auth", StringComparison.OrdinalIgnoreCase))
        {
            // Chặn tự đăng ký (Register) với tài khoản thường; cho phép các API tự phục vụ cá nhân
            return !action.Equals("Register", StringComparison.OrdinalIgnoreCase);
        }

        if (controller.Equals("System", StringComparison.OrdinalIgnoreCase))
        {
            if (path.Contains("/notifications")) return true;
            if (method == "GET" && (path.EndsWith("/settings") || path.EndsWith("/storage-status"))) return true;
        }

        if (controller.Equals("Documents", StringComparison.OrdinalIgnoreCase))
        {
            if (method == "GET" && path.EndsWith("/storage-status")) return true;
        }

        if (controller.Equals("Admin", StringComparison.OrdinalIgnoreCase))
        {
            if (method == "GET" && path.EndsWith("/announcements/active")) return true;
        }

        return false;
    }

    private static string? ResolveMaintenanceTab(string controller, string path)
    {
        var ctrl = controller.ToLowerInvariant();
        return ctrl switch
        {
            "dashboard" => "dashboard",
            "products" when path.Contains("hs-code") || path.Contains("hscode") => "hs-codes",
            "products" => "products",
            "pricing" when path.Contains("purchase") => "purchase-prices",
            "pricing" when path.Contains("sale") => "sale-prices",
            "pricing" => "pricing-summary",
            "orders" => "orders",
            "shipments" when path.Contains("import") => "shipments-import",
            "shipments" when path.Contains("export") => "shipments-export",
            "shipments" => "shipments",
            "invoices" => "invoices",
            "documents" => "documents",
            "customsdeclarations" => "customs-declarations",
            "companyprofiles" => "company-profile",
            "suppliers" when path.Contains("customer") => "partners-customers",
            "suppliers" => "partners-suppliers",
            "search" => "search",
            _ => null
        };
    }

    private static (string[] Modules, string ActionKey, string ActionLabelVi)? ResolveRequirement(
        string controller, string action, string method, string path)
    {
        var actLower = action.ToLowerInvariant();
        var (actionKey, actionLabel) = ResolveActionKind(method, actLower, path);

        return controller.ToLowerInvariant() switch
        {
            "auth" when actLower == "register" => (new[] { "System" }, "CanCreate", "Tạo tài khoản"),

            "dashboard" => (new[] { "Reports" }, "CanView", "Xem tổng quan tài chính"),

            "shipments" or "orders" => (new[] { "Shipments" }, actionKey, actionLabel),

            "documents" or "invoices" or "exportpacks" => (new[] { "Documents" }, actionKey, actionLabel),

            "customsdeclarations" => (new[] { "Customs" }, actionKey, actionLabel),

            "products" => (new[] { "Products" }, actionKey, actionLabel),

            "pricing" => path.Contains("batch-adjust")
                ? (new[] { "Pricing" }, "CanEdit", "Điều chỉnh giá")
                : (new[] { "Pricing" }, actionKey, actionLabel),

            "suppliers" => method == "GET"
                ? (new[] { "Partners", "Shipments", "Documents", "Pricing" }, "CanView", "Xem danh bạ đối tác")
                : (new[] { "Partners" }, actionKey, actionLabel),

            "companyprofiles" => method == "GET"
                ? (new[] { "Partners", "Documents", "Shipments" }, "CanView", "Xem thông tin Công ty Bên A")
                : (new[] { "Partners" }, actionKey, actionLabel),

            "search" => (new[] { "Reports", "Shipments", "Products" }, "CanView", "Tra cứu dữ liệu"),

            "system" => (new[] { "System" }, actionKey, actionLabel),

            // Toàn bộ API /api/admin/** chỉ dành riêng cho vai trò Admin (không có quyền mở cho role khác)
            "admin" => (new[] { "__ADMIN_ONLY__" }, actionKey, "Quyền Quản trị viên tối cao"),

            _ => (new[] { "System" }, actionKey, actionLabel)
        };
    }

    private static (string Key, string Label) ResolveActionKind(string method, string actLower, string path)
    {
        if (actLower.Contains("upload") || path.Contains("/upload"))
            return ("CanUpload", "Tải tệp lên");

        if (actLower.Contains("download") || path.Contains("/download") || path.Contains("/xlsm"))
            return ("CanDownload", "Tải tệp xuống");

        if (actLower.Contains("export") || path.Contains("/export"))
            return ("CanExport", "Xuất Excel");

        return method switch
        {
            "GET" or "HEAD" => ("CanView", "Xem dữ liệu"),
            "POST"          => ("CanCreate", "Tạo mới"),
            "PUT" or "PATCH"=> ("CanEdit", "Chỉnh sửa"),
            "DELETE"        => ("CanDelete", "Xóa dữ liệu"),
            _               => ("CanView", "Truy cập")
        };
    }

    private static bool CheckEntityAction(Core.Entities.Permission p, string key) => key switch
    {
        "CanView"     => p.CanView,
        "CanCreate"   => p.CanView && p.CanCreate,
        "CanEdit"     => p.CanView && p.CanEdit,
        "CanDelete"   => p.CanView && p.CanDelete,
        "CanUpload"   => p.CanView && p.CanUpload,
        "CanDownload" => p.CanView && p.CanDownload,
        "CanExport"   => p.CanView && p.CanExport,
        _             => p.CanView
    };

    private static bool CheckDtoAction(RolePermissionItemDto p, string key) => key switch
    {
        "CanView"     => p.CanView,
        "CanCreate"   => p.CanView && p.CanCreate,
        "CanEdit"     => p.CanView && p.CanEdit,
        "CanDelete"   => p.CanView && p.CanDelete,
        "CanUpload"   => p.CanView && p.CanUpload,
        "CanDownload" => p.CanView && p.CanDownload,
        "CanExport"   => p.CanView && p.CanExport,
        _             => p.CanView
    };
}

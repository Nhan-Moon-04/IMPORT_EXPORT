using XNK.Core.DTOs;
using XNK.Core.Entities;

namespace XNK.Core.Security;

/// <summary>
/// Danh mục chuẩn 5 vai trò RBAC chặt chẽ của IMEX N:
/// 1. Admin (Quản trị viên)
/// 2. Accountant (Kế toán)
/// 3. ImportExport (Xuất nhập khẩu)
/// 4. Staff (Nhân viên)
/// 5. Worker (Người lao động / Công nhân kho xưởng - Quyền tối thiểu)
/// </summary>
public static class RbacCatalog
{
    public static readonly Guid AdminRoleId        = Guid.Parse("11111111-1111-1111-1111-111111111111");
    public static readonly Guid StaffRoleId        = Guid.Parse("22222222-2222-2222-2222-222222222222");
    public static readonly Guid LegacyViewerRoleId = Guid.Parse("33333333-3333-3333-3333-333333333333");
    public static readonly Guid AccountantRoleId   = Guid.Parse("44444444-4444-4444-4444-444444444444");
    public static readonly Guid ImportExportRoleId = Guid.Parse("55555555-5555-5555-5555-555555555555");
    public static readonly Guid WorkerRoleId       = Guid.Parse("66666666-6666-6666-6666-666666666666");

    public static readonly (string Module, string Label)[] Modules =
    {
        ("Shipments", "Quản lý Lô hàng XNK & Vận tải"),
        ("Documents", "Chứng từ, Invoice, Hợp đồng, B/L & C/O"),
        ("Customs",   "Tờ khai VNACCS & Thuế Hải quan"),
        ("Products",  "Danh mục Sản phẩm sợi & HS Code"),
        ("Pricing",   "Bảng giá Mua vào / Bán ra & Biên lợi nhuận"),
        ("Partners",  "Đối tác (NCC, Khách hàng, Hãng tàu, Bên A)"),
        ("Reports",   "Tài chính, Giá vốn, Tra cứu & Báo cáo"),
        ("System",    "Quản trị Hệ thống, Người dùng, Audit & Sao lưu")
    };

    public static readonly (Guid Id, string Name, string Description)[] StandardRoles =
    {
        (AdminRoleId,        "Admin",        "Quản trị viên hệ thống — Toàn quyền trên mọi phân hệ và quản lý bảo mật"),
        (AccountantRoleId,   "Accountant",   "Kế toán — Quản lý Tài chính, Giá vốn, Bảng giá Mua/Bán, Chứng từ kế toán & Báo cáo"),
        (ImportExportRoleId, "ImportExport", "Xuất nhập khẩu — Điều hành Lô hàng XNK, Chứng từ, Hải quan VNACCS, Sản phẩm & Đối tác"),
        (StaffRoleId,        "Staff",        "Nhân viên — Tác nghiệp Lô hàng, Chứng từ & Sản phẩm (không xem Bảng giá & không xóa)"),
        (WorkerRoleId,       "Worker",       "Người lao động — Chỉ xem danh mục sợi, quy cách & thông tin lô/đóng gói phục vụ kho xưởng")
    };

    public static int RoleSortOrder(string? roleName) => (roleName ?? string.Empty) switch
    {
        "Admin"        => 0,
        "Accountant"   => 1,
        "ImportExport" => 2,
        "Staff"        => 3,
        "Worker"       => 4,
        _              => 99
    };

    public static bool IsStandardRole(string? roleName) => roleName is "Admin" or "Accountant" or "ImportExport" or "Staff" or "Worker";

    public static List<RolePermissionItemDto> BuildDefaultPermissionDtos(string? roleName)
    {
        var role = (roleName ?? string.Empty).Trim();
        var list = new List<RolePermissionItemDto>(Modules.Length);

        foreach (var (mod, label) in Modules)
        {
            list.Add(GetDefaultForModule(role, mod, label));
        }

        return list;
    }

    public static Permission BuildPermissionEntity(Guid roleId, RolePermissionItemDto dto) => new()
    {
        Id = Guid.NewGuid(),
        RoleId = roleId,
        Module = dto.Module,
        Name = dto.Name,
        CanView = dto.CanView,
        CanCreate = dto.CanCreate,
        CanEdit = dto.CanEdit,
        CanDelete = dto.CanDelete,
        CanUpload = dto.CanUpload,
        CanDownload = dto.CanDownload,
        CanExport = dto.CanExport,
        CreatedAt = DateTime.UtcNow
    };

    private static RolePermissionItemDto GetDefaultForModule(string role, string mod, string label)
    {
        if (role == "Admin")
        {
            return new RolePermissionItemDto
            {
                Module = mod, Name = label,
                CanView = true, CanCreate = true, CanEdit = true, CanDelete = true,
                CanUpload = true, CanDownload = true, CanExport = true
            };
        }

        if (role == "Accountant")
        {
            return mod switch
            {
                "Pricing" or "Reports" => new RolePermissionItemDto
                {
                    Module = mod, Name = label,
                    CanView = true, CanCreate = true, CanEdit = true, CanDelete = true,
                    CanUpload = true, CanDownload = true, CanExport = true
                },
                "Documents" => new RolePermissionItemDto
                {
                    Module = mod, Name = label,
                    CanView = true, CanCreate = true, CanEdit = true, CanDelete = false,
                    CanUpload = true, CanDownload = true, CanExport = true
                },
                "Partners" => new RolePermissionItemDto
                {
                    Module = mod, Name = label,
                    CanView = true, CanCreate = true, CanEdit = true, CanDelete = false,
                    CanUpload = false, CanDownload = true, CanExport = true
                },
                "Customs" => new RolePermissionItemDto
                {
                    Module = mod, Name = label,
                    CanView = true, CanCreate = false, CanEdit = true, CanDelete = false,
                    CanUpload = false, CanDownload = true, CanExport = true
                },
                "Shipments" or "Products" => new RolePermissionItemDto
                {
                    Module = mod, Name = label,
                    CanView = true, CanCreate = false, CanEdit = false, CanDelete = false,
                    CanUpload = false, CanDownload = true, CanExport = true
                },
                _ => None(mod, label) // System: 0/7
            };
        }

        if (role == "ImportExport")
        {
            return mod switch
            {
                "Shipments" or "Documents" or "Customs" or "Products" => new RolePermissionItemDto
                {
                    Module = mod, Name = label,
                    CanView = true, CanCreate = true, CanEdit = true, CanDelete = true,
                    CanUpload = true, CanDownload = true, CanExport = true
                },
                "Pricing" or "Partners" => new RolePermissionItemDto
                {
                    Module = mod, Name = label,
                    CanView = true, CanCreate = true, CanEdit = true, CanDelete = false,
                    CanUpload = false, CanDownload = true, CanExport = true
                },
                "Reports" => new RolePermissionItemDto
                {
                    Module = mod, Name = label,
                    CanView = true, CanCreate = false, CanEdit = false, CanDelete = false,
                    CanUpload = false, CanDownload = true, CanExport = true
                },
                _ => None(mod, label) // System: 0/7
            };
        }

        if (role == "Staff")
        {
            return mod switch
            {
                "Shipments" or "Documents" => new RolePermissionItemDto
                {
                    Module = mod, Name = label,
                    CanView = true, CanCreate = true, CanEdit = true, CanDelete = false,
                    CanUpload = true, CanDownload = true, CanExport = false
                },
                "Products" => new RolePermissionItemDto
                {
                    Module = mod, Name = label,
                    CanView = true, CanCreate = true, CanEdit = true, CanDelete = false,
                    CanUpload = false, CanDownload = true, CanExport = false
                },
                "Customs" or "Partners" or "Reports" => new RolePermissionItemDto
                {
                    Module = mod, Name = label,
                    CanView = true, CanCreate = false, CanEdit = false, CanDelete = false,
                    CanUpload = false, CanDownload = true, CanExport = false
                },
                _ => None(mod, label) // Pricing & System: 0/7
            };
        }

        if (role == "Worker")
        {
            return mod switch
            {
                "Products" or "Shipments" or "Documents" => new RolePermissionItemDto
                {
                    Module = mod, Name = label,
                    CanView = true, CanCreate = false, CanEdit = false, CanDelete = false,
                    CanUpload = false, CanDownload = false, CanExport = false
                },
                _ => None(mod, label) // Customs, Pricing, Partners, Reports, System: 0/7
            };
        }

        // Default least-privilege for unknown/custom roles (e.g. Viewer)
        return mod is "Products" or "Shipments"
            ? new RolePermissionItemDto { Module = mod, Name = label, CanView = true }
            : None(mod, label);
    }

    private static RolePermissionItemDto None(string mod, string label) => new()
    {
        Module = mod,
        Name = label,
        CanView = false,
        CanCreate = false,
        CanEdit = false,
        CanDelete = false,
        CanUpload = false,
        CanDownload = false,
        CanExport = false
    };
}

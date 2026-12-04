using System.ComponentModel.DataAnnotations;

namespace XNK.Core.Entities;

/// <summary>
/// Thông tin Công ty của tôi (Bên A / Seller / Shipper) dùng chung cho toàn bộ bộ chứng từ xuất khẩu
/// (Sales Contract, Commercial Invoice, Packing List, Detail Packing List, Phiếu Xuất Kho, 首頁 Đài Loan).
/// </summary>
public class CompanyProfile : BaseEntity
{
    [Required, MaxLength(200)]
    public string CompanyName { get; set; } = string.Empty;

    [MaxLength(200)]
    public string? CompanyNameCn { get; set; } // VD: 越南協利撚線有限公司

    [MaxLength(250)]
    public string? CompanyNameVi { get; set; } // VD: CÔNG TY TNHH HIỆP LỢI

    [MaxLength(50)]
    public string? TaxCode { get; set; } // VD: 3701609885

    [MaxLength(400)]
    public string? AddressLine1 { get; set; }

    [MaxLength(400)]
    public string? AddressLine2 { get; set; }

    [MaxLength(400)]
    public string? ShortAddress { get; set; } // Địa chỉ rút gọn cho Sales Contract

    [MaxLength(60)]
    public string? Tel { get; set; }

    [MaxLength(60)]
    public string? Fax { get; set; }

    [MaxLength(100)]
    public string? Email { get; set; }

    [MaxLength(120)]
    public string? BankAccount { get; set; }

    [MaxLength(200)]
    public string? BankName { get; set; }

    [MaxLength(400)]
    public string? BankAddress { get; set; }

    [MaxLength(50)]
    public string? SwiftCode { get; set; }

    [MaxLength(150)]
    public string? Representative { get; set; } // Người đại diện ký HĐ (VD: WU PEI YAO)

    [MaxLength(100)]
    public string? RepresentativeTitle { get; set; }

    [MaxLength(40)]
    public string? DefaultMarksPrefix { get; set; } // VD: H.L

    [MaxLength(200)]
    public string? DefaultPortOfLoading { get; set; } // VD: HO CHI MINH CITY, VIETNAM

    public bool IsDefault { get; set; } = false;

    [MaxLength(500)]
    public string? Notes { get; set; }
}

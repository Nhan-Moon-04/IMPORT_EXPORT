using System.ComponentModel.DataAnnotations;

namespace XNK.Core.DTOs;

// ==================== COMPANY PROFILE (PARTY A / BÊN A) ====================
public class CompanyProfileDto
{
    public Guid Id { get; set; }
    public string CompanyName { get; set; } = string.Empty;
    public string? CompanyNameCn { get; set; }
    public string? CompanyNameVi { get; set; }
    public string? TaxCode { get; set; }
    public string? AddressLine1 { get; set; }
    public string? AddressLine2 { get; set; }
    public string? ShortAddress { get; set; }
    public string? Tel { get; set; }
    public string? Fax { get; set; }
    public string? Email { get; set; }
    public string? BankAccount { get; set; }
    public string? BankName { get; set; }
    public string? BankAddress { get; set; }
    public string? SwiftCode { get; set; }
    public string? Representative { get; set; }
    public string? RepresentativeTitle { get; set; }
    public string? DefaultMarksPrefix { get; set; }
    public string? DefaultPortOfLoading { get; set; }
    public bool IsDefault { get; set; }
    public string? Notes { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class UpsertCompanyProfileDto
{
    [Required, MaxLength(200)]
    public string CompanyName { get; set; } = string.Empty;
    public string? CompanyNameCn { get; set; }
    public string? CompanyNameVi { get; set; }
    public string? TaxCode { get; set; }
    public string? AddressLine1 { get; set; }
    public string? AddressLine2 { get; set; }
    public string? ShortAddress { get; set; }
    public string? Tel { get; set; }
    public string? Fax { get; set; }
    public string? Email { get; set; }
    public string? BankAccount { get; set; }
    public string? BankName { get; set; }
    public string? BankAddress { get; set; }
    public string? SwiftCode { get; set; }
    public string? Representative { get; set; }
    public string? RepresentativeTitle { get; set; }
    public string? DefaultMarksPrefix { get; set; }
    public string? DefaultPortOfLoading { get; set; }
    public bool IsDefault { get; set; }
    public string? Notes { get; set; }
}

// ==================== EXPORT DOCUMENT PACK ====================
public class ExportDocumentPackDto
{
    public Guid Id { get; set; }
    public Guid ShipmentId { get; set; }
    public string ShipmentCode { get; set; } = string.Empty;
    public string ShipmentStatus { get; set; } = string.Empty;
    public string ShipmentType { get; set; } = "Export";
    public Guid? CustomerId { get; set; }

    public Guid? CompanyProfileId { get; set; }
    public CompanyProfileDto? CompanyProfile { get; set; }

    public string ContractNo { get; set; } = string.Empty;
    public DateTime DocumentDate { get; set; }
    public DateTime? PackingDate { get; set; }
    public DateTime? SailingDate { get; set; }
    public string? PortOfLoading { get; set; }
    public string? PortOfDestination { get; set; }
    public string? ShippingTerm { get; set; }
    public string? ContainerNo { get; set; }
    public string? SealNo { get; set; }
    public string? NmPkgNo { get; set; }
    public bool HideCno { get; set; }
    public string? CommodityHeader { get; set; }
    public string? MarksPrefix { get; set; }

    // Delivery Note
    public string? DeliveryNoteNo { get; set; }
    public string? DeliveryDate { get; set; }
    public string? PoNo { get; set; }
    public string? LicensePlate { get; set; }
    public string? DeliveryCustomerName { get; set; }
    public string? DeliveryTaxCode { get; set; }
    public string? DeliveryAddress { get; set; }
    public string? DeliveryTel { get; set; }
    public string? DeliveryFax { get; set; }

    // Party B
    public string? BuyerCompanyName { get; set; }
    public string? BuyerAddress { get; set; }
    public string? BuyerTel { get; set; }
    public string? BuyerFax { get; set; }
    public string? BuyerBankAccount { get; set; }
    public string? BuyerBankName { get; set; }
    public string? BuyerBankAddress { get; set; }
    public string? BuyerRepresentative { get; set; }

    // Articles
    public string? Art2Title { get; set; }
    public string? Art2Body { get; set; }
    public string? Art3Title { get; set; }
    public string? Art3Body { get; set; }
    public string? Art4Title { get; set; }
    public string? Art4Body { get; set; }
    public string? Notes { get; set; }

    // Computed Summary
    public int TotalCartons { get; set; }
    public int MaxCartonNo { get; set; }
    public decimal TotalNetWeight { get; set; }
    public decimal TotalGrossWeight { get; set; }
    public decimal TotalAmount { get; set; }
    public string SayAmountText { get; set; } = string.Empty;

    public List<ExportPackingLotDto> Lots { get; set; } = new();
    public List<ExportPackUploadHistoryDto> UploadHistories { get; set; } = new();

    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class ExportPackingLotDto
{
    public Guid? Id { get; set; }
    public Guid? ShipmentItemId { get; set; }
    public Guid? ProductId { get; set; }
    public int LotOrder { get; set; }
    public string GoodsName { get; set; } = string.Empty;
    public string? ItemCode { get; set; }
    public string? ChineseName { get; set; }
    public decimal UnitPrice { get; set; }
    public string? ColorBelt { get; set; }
    public string? ColorCone { get; set; }
    public decimal WeightPerCone { get; set; }
    public string? CartonRangeText { get; set; }
    public int CartonCount { get; set; }
    public decimal TotalNetWeight { get; set; }
    public decimal TotalGrossWeight { get; set; }
    public decimal TotalAmount { get; set; }
    public List<ExportPackingCartonDto> Cartons { get; set; } = new();
}

public class ExportPackingCartonDto
{
    public Guid? Id { get; set; }
    public int CartonNo { get; set; }
    public int SortOrder { get; set; }
    public decimal NetWeight { get; set; }
    public decimal GrossWeight { get; set; }
    public string? ColorBelt { get; set; }
    public string? ColorCone { get; set; }
    public decimal WeightPerCone { get; set; }
}

public class ExportPackUploadHistoryDto
{
    public Guid Id { get; set; }
    public int VersionNumber { get; set; }
    public string OriginalFileName { get; set; } = string.Empty;
    public long FileSize { get; set; }
    public int LotCount { get; set; }
    public int TotalCartons { get; set; }
    public decimal TotalNetWeight { get; set; }
    public decimal TotalGrossWeight { get; set; }
    public decimal TotalValue { get; set; }
    public string? UploadedBy { get; set; }
    public DateTime UploadedAt { get; set; }
}

public class SaveExportDocumentPackDto
{
    public Guid? CompanyProfileId { get; set; }
    [Required, MaxLength(100)]
    public string ContractNo { get; set; } = string.Empty;
    public DateTime DocumentDate { get; set; }
    public DateTime? PackingDate { get; set; }
    public DateTime? SailingDate { get; set; }
    public string? PortOfLoading { get; set; }
    public string? PortOfDestination { get; set; }
    public string? ShippingTerm { get; set; }
    public string? ContainerNo { get; set; }
    public string? SealNo { get; set; }
    public string? NmPkgNo { get; set; }
    public bool HideCno { get; set; }
    public string? CommodityHeader { get; set; }
    public string? MarksPrefix { get; set; }

    public string? DeliveryNoteNo { get; set; }
    public string? DeliveryDate { get; set; }
    public string? PoNo { get; set; }
    public string? LicensePlate { get; set; }
    public string? DeliveryCustomerName { get; set; }
    public string? DeliveryTaxCode { get; set; }
    public string? DeliveryAddress { get; set; }
    public string? DeliveryTel { get; set; }
    public string? DeliveryFax { get; set; }

    public string? BuyerCompanyName { get; set; }
    public string? BuyerAddress { get; set; }
    public string? BuyerTel { get; set; }
    public string? BuyerFax { get; set; }
    public string? BuyerBankAccount { get; set; }
    public string? BuyerBankName { get; set; }
    public string? BuyerBankAddress { get; set; }
    public string? BuyerRepresentative { get; set; }

    public string? Art2Title { get; set; }
    public string? Art2Body { get; set; }
    public string? Art3Title { get; set; }
    public string? Art3Body { get; set; }
    public string? Art4Title { get; set; }
    public string? Art4Body { get; set; }
    public string? Notes { get; set; }

    /// <summary>Có lưu điều khoản HĐ + thông tin ngân hàng Party B về hồ sơ Khách hàng hay không</summary>
    public bool SaveTermsToCustomer { get; set; } = false;

    public List<ExportPackingLotDto> Lots { get; set; } = new();
}

/// <summary>
/// Gợi ý cấu hình đóng gói đã từng xuất cho cùng Khách hàng + Mặt hàng
/// (Tên tiếng Hoa 品名, Color Belt 打包帶, Color Cone 管色, Weight/Cone)
/// </summary>
public class CustomerProductSpecSuggestionDto
{
    public Guid? ProductId { get; set; }
    public string? ItemCode { get; set; }
    public string GoodsName { get; set; } = string.Empty;
    public string? ChineseName { get; set; }
    public string? ColorBelt { get; set; }
    public string? ColorCone { get; set; }
    public decimal WeightPerCone { get; set; }
    public string? SourceContractNo { get; set; }
    public Guid SourceShipmentId { get; set; }
    public DateTime UpdatedAt { get; set; }
}

using System.ComponentModel.DataAnnotations;

namespace XNK.Core.Entities;

/// <summary>
/// Hồ sơ Bộ Chứng Từ Xuất Khẩu liên kết thống nhất (Single Source of Truth) cho 1 lô hàng Xuất khẩu.
/// Liên kết trực tiếp: Detail Packing List ↔ Packing List ↔ Commercial Invoice ↔ Sales Contract ↔ Phiếu Xuất Kho ↔ 首頁 Đài Loan.
/// </summary>
public class ExportDocumentPack : BaseEntity
{
    public Guid ShipmentId { get; set; }
    public Shipment Shipment { get; set; } = null!;

    public Guid? CompanyProfileId { get; set; }
    public CompanyProfile? CompanyProfile { get; set; }

    /// <summary>Mã chứng từ dùng chung cho Sales Contract No., Invoice No., Packing List No., Detail PL</summary>
    [Required, MaxLength(100)]
    public string ContractNo { get; set; } = string.Empty;

    public DateTime DocumentDate { get; set; } = DateTime.UtcNow;

    public DateTime? PackingDate { get; set; } // Ngày đóng hàng (裝櫃)

    public DateTime? SailingDate { get; set; } // Ngày tàu chạy (走船)

    [MaxLength(200)]
    public string? PortOfLoading { get; set; }

    [MaxLength(200)]
    public string? PortOfDestination { get; set; }

    [MaxLength(200)]
    public string? ShippingTerm { get; set; } // VD: CIF/TAICHUNG, TAIWAN

    [MaxLength(100)]
    public string? ContainerNo { get; set; }

    [MaxLength(100)]
    public string? SealNo { get; set; }

    [MaxLength(60)]
    public string? NmPkgNo { get; set; } // F9: nếu có -> hiện N/M & Pkg/No:X

    public bool HideCno { get; set; } = false; // F10: ẩn dòng C/NO:1-N

    [MaxLength(200)]
    public string? CommodityHeader { get; set; } = "100% POLYESTER YARN";

    [MaxLength(40)]
    public string? MarksPrefix { get; set; } // Mặc định lấy từ CompanyProfile.DefaultMarksPrefix (H.L)

    // Delivery Note (Phiếu Xuất Kho)
    [MaxLength(80)]
    public string? DeliveryNoteNo { get; set; }

    [MaxLength(50)]
    public string? DeliveryDate { get; set; }

    [MaxLength(80)]
    public string? PoNo { get; set; }

    [MaxLength(60)]
    public string? LicensePlate { get; set; }

    [MaxLength(250)]
    public string? DeliveryCustomerName { get; set; }

    [MaxLength(60)]
    public string? DeliveryTaxCode { get; set; }

    [MaxLength(500)]
    public string? DeliveryAddress { get; set; }

    [MaxLength(60)]
    public string? DeliveryTel { get; set; }

    [MaxLength(60)]
    public string? DeliveryFax { get; set; }

    // Party B snapshot / overrides (đồng bộ từ Customer, có thể điều chỉnh riêng cho lô nếu cần)
    [MaxLength(250)]
    public string? BuyerCompanyName { get; set; }

    [MaxLength(500)]
    public string? BuyerAddress { get; set; }

    [MaxLength(60)]
    public string? BuyerTel { get; set; }

    [MaxLength(60)]
    public string? BuyerFax { get; set; }

    [MaxLength(120)]
    public string? BuyerBankAccount { get; set; }

    [MaxLength(200)]
    public string? BuyerBankName { get; set; }

    [MaxLength(400)]
    public string? BuyerBankAddress { get; set; }

    [MaxLength(150)]
    public string? BuyerRepresentative { get; set; }

    // Sales Contract Articles 2, 3, 4 (đồng bộ từ Customer hoặc tùy chỉnh theo lô)
    [MaxLength(150)]
    public string? Art2Title { get; set; }
    public string? Art2Body { get; set; }

    [MaxLength(150)]
    public string? Art3Title { get; set; }
    public string? Art3Body { get; set; }

    [MaxLength(150)]
    public string? Art4Title { get; set; }
    public string? Art4Body { get; set; }

    [MaxLength(500)]
    public string? Notes { get; set; }

    public ICollection<ExportPackingLot> Lots { get; set; } = new List<ExportPackingLot>();
    public ICollection<ExportPackUploadHistory> UploadHistories { get; set; } = new List<ExportPackUploadHistory>();
}

/// <summary>
/// Một dòng hàng (Lot) trong Bộ Chứng Từ Xuất Khẩu — liên kết chặt với ShipmentItem và Product.
/// Sửa tên hàng / mã hàng / đơn giá / thêm thùng ở đây sẽ tự đồng bộ sang tất cả các chứng từ và Lô hàng.
/// </summary>
public class ExportPackingLot : BaseEntity
{
    public Guid ExportDocumentPackId { get; set; }
    public ExportDocumentPack ExportDocumentPack { get; set; } = null!;

    public Guid? ShipmentItemId { get; set; }
    public Guid? ProductId { get; set; }

    public int LotOrder { get; set; }

    [Required, MaxLength(300)]
    public string GoodsName { get; set; } = string.Empty;

    [MaxLength(100)]
    public string? ItemCode { get; set; }

    [MaxLength(200)]
    public string? ChineseName { get; set; } // 品名

    public decimal UnitPrice { get; set; }

    [MaxLength(100)]
    public string? ColorBelt { get; set; } // 打包帶

    [MaxLength(100)]
    public string? ColorCone { get; set; } // 管色

    public decimal WeightPerCone { get; set; } // 管重 (kg)

    [MaxLength(150)]
    public string? CartonRangeText { get; set; } // VD: 1-263 hoặc 1-263, 429-438

    public int CartonCount { get; set; }
    public decimal TotalNetWeight { get; set; }
    public decimal TotalGrossWeight { get; set; }
    public decimal TotalAmount { get; set; }

    public ICollection<ExportPackingCarton> Cartons { get; set; } = new List<ExportPackingCarton>();
}

/// <summary>
/// Chi tiết từng thùng hàng (Carton) trong Detail Packing List.
/// </summary>
public class ExportPackingCarton : BaseEntity
{
    public Guid ExportPackingLotId { get; set; }
    public ExportPackingLot ExportPackingLot { get; set; } = null!;

    public int CartonNo { get; set; }
    public int SortOrder { get; set; }

    public decimal NetWeight { get; set; }
    public decimal GrossWeight { get; set; }

    [MaxLength(100)]
    public string? ColorBelt { get; set; }

    [MaxLength(100)]
    public string? ColorCone { get; set; }

    public decimal WeightPerCone { get; set; }
}

/// <summary>
/// Lịch sử tải lên file Excel (.xlsm / .xlsx) — giữ đúng 3 lần tải lên gần nhất cho mỗi lô hàng xuất khẩu.
/// </summary>
public class ExportPackUploadHistory : BaseEntity
{
    public Guid ExportDocumentPackId { get; set; }
    public ExportDocumentPack ExportDocumentPack { get; set; } = null!;

    public int VersionNumber { get; set; }

    [Required, MaxLength(300)]
    public string OriginalFileName { get; set; } = string.Empty;

    [Required, MaxLength(500)]
    public string StoredFilePath { get; set; } = string.Empty;

    public long FileSize { get; set; }

    public int LotCount { get; set; }
    public int TotalCartons { get; set; }
    public decimal TotalNetWeight { get; set; }
    public decimal TotalGrossWeight { get; set; }
    public decimal TotalValue { get; set; }

    /// <summary>JSON snapshot bộ dữ liệu tại thời điểm upload để xem nhanh hoặc khôi phục lại</summary>
    public string? SnapshotJson { get; set; }

    [MaxLength(100)]
    public string? UploadedBy { get; set; }

    public DateTime UploadedAt { get; set; } = DateTime.UtcNow;
}

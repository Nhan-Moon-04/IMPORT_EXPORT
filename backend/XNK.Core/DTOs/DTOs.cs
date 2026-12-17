using System.ComponentModel.DataAnnotations;

namespace XNK.Core.DTOs;

// ==================== AUTH ====================
public class LoginDto
{
    [Required]
    public string Username { get; set; } = string.Empty;
    [Required]
    public string Password { get; set; } = string.Empty;

    // Luật BVDLCN 91/2025/QH15 (Điều 9) — Ghi nhận sự đồng ý kiểm chứng được (tùy chọn để tương thích ngược)
    public bool? ConsentAccepted { get; set; }
    public bool? ConsentPersistSession { get; set; }
    [MaxLength(64)]
    public string? ConsentPolicyVersion { get; set; }
    [MaxLength(64)]
    public string? ConsentClientTime { get; set; }
}

public class LegalControllerInfoDto
{
    public string PolicyVersion { get; set; } = "PDP-91/2025-v1.0";
    public string EffectiveDate { get; set; } = "01/01/2026";
    public string LawReference { get; set; } = "Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 & Nghị định 356/2025/NĐ-CP";
    public string ControllerNameVi { get; set; } = "Đơn vị vận hành Hệ thống Quản trị Xuất Nhập Khẩu IMEX N";
    public string ControllerName { get; set; } = "IMEX N Enterprise";
    public string? TaxCode { get; set; }
    public string? Address { get; set; }
    public string? Tel { get; set; }
    public string? Email { get; set; }
    public string? Representative { get; set; }
    public string DpoDepartment { get; set; } = "Bộ phận Quản trị Hệ thống & Bảo vệ Dữ liệu Cá nhân (DPO)";
    public int IncidentNotificationMaxHours { get; set; } = 72;
}

public class PrivacyRequestDto
{
    [Required, MaxLength(40)]
    public string RequestType { get; set; } = string.Empty; // WITHDRAW_CONSENT | RESTRICT_PROCESSING | DELETE_DATA | RECTIFY_DATA | COMPLAINT
    [Required, MaxLength(1000)]
    public string Reason { get; set; } = string.Empty;
}

public class PrivacyRequestReceiptDto
{
    public string ReceiptCode { get; set; } = string.Empty;
    public string RequestType { get; set; } = string.Empty;
    public DateTime SubmittedAtUtc { get; set; }
    public string PolicyVersion { get; set; } = "PDP-91/2025-v1.0";
    public string LegalBasis { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
}

public class ConsentAuditItemDto
{
    public Guid AuditId { get; set; }
    public DateTime TimestampUtc { get; set; }
    public string? IpAddress { get; set; }
    public string? Description { get; set; }
    public string? PayloadJson { get; set; }
}

public class MyPrivacyDataDto
{
    public DateTime ExportedAtUtc { get; set; }
    public string LegalBasis { get; set; } = "Điều 4 & Điều 9 Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15";
    public UserDto Profile { get; set; } = null!;
    public List<ConsentAuditItemDto> ConsentRecords { get; set; } = new();
    public List<ConsentAuditItemDto> RightsRequests { get; set; } = new();
}

public class RegisterDto
{
    [Required, MaxLength(100)]
    public string FullName { get; set; } = string.Empty;
    [Required, MaxLength(50)]
    public string Username { get; set; } = string.Empty;
    [Required, EmailAddress]
    public string Email { get; set; } = string.Empty;
    [Required, MinLength(6)]
    public string Password { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public string? Department { get; set; }
    public string? Position { get; set; }
}

public class AuthResponseDto
{
    public string AccessToken { get; set; } = string.Empty;
    public string RefreshToken { get; set; } = string.Empty;
    public DateTime ExpiresAt { get; set; }
    public UserDto User { get; set; } = null!;
}

public class RefreshTokenDto
{
    [Required]
    public string RefreshToken { get; set; } = string.Empty;
}

// ==================== USER ====================
public class UserDto
{
    public Guid Id { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Username { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public string? Department { get; set; }
    public string? Position { get; set; }
    public bool IsActive { get; set; }
    public string RoleName { get; set; } = string.Empty;
    public string? RoleDescription { get; set; }
    public DateTime? LastLoginAt { get; set; }
    public List<RolePermissionItemDto> Permissions { get; set; } = new();
}

// ==================== PRODUCT ====================
public class ProductDto
{
    public Guid Id { get; set; }
    public string SKU { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? NameEn { get; set; }
    public string? NameVi { get; set; }
    public string? ProductGroup { get; set; }
    public string? Description { get; set; }
    public string? Unit { get; set; }
    public string? Composition { get; set; }
    public string? Manufacturer { get; set; }
    public string? CountryOfOrigin { get; set; }
    public Guid? SupplierId { get; set; }
    public string? SupplierName { get; set; }
    public string? HSCode { get; set; }
    public string? Notes { get; set; }
    public ProductSpecDto? Specification { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class CreateProductDto
{
    [Required, MaxLength(50)]
    public string SKU { get; set; } = string.Empty;
    [Required, MaxLength(200)]
    public string Name { get; set; } = string.Empty;
    public string? NameEn { get; set; }
    public string? NameVi { get; set; }
    public string? ProductGroup { get; set; }
    public string? Description { get; set; }
    public string? Unit { get; set; }
    public string? Composition { get; set; }
    public string? Manufacturer { get; set; }
    public string? CountryOfOrigin { get; set; }
    public string? HSCode { get; set; }
    public string? Notes { get; set; }
    public ProductSpecDto? Specification { get; set; }
}

public class ProductSpecDto
{
    public string? YarnType { get; set; }
    public string? Composition { get; set; }
    public string? DenierCount { get; set; }
    public int? FilamentCount { get; set; }
    public string? TwistDirection { get; set; }
    public string? TPM { get; set; }
    public string? Color { get; set; }
    public string? SDorTBR { get; set; }
    public string? PackagingType { get; set; }
    public decimal? WeightPerUnit { get; set; }
    public string? QualityStandard { get; set; }
    public string? Certifications { get; set; }
}

// ==================== SUPPLIER ====================
public class SupplierDto
{
    public Guid Id { get; set; }
    public string CompanyName { get; set; } = string.Empty;
    public string Name => CompanyName;
    public string? TradeName { get; set; }
    public string? Code => TradeName;
    public string? Address { get; set; }
    public string? Country { get; set; }
    public string? TaxCode { get; set; }
    public string? ContactPerson { get; set; }
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? Fax { get; set; }
    public string? BankAccount { get; set; }
    public string? BankName { get; set; }
    public string? BankAddress { get; set; }
    public string? Representative { get; set; }
    public string? PaymentTerms { get; set; }
    public string? DeliveryTerm { get; set; }
    public string? DefaultPortOfDestination { get; set; }
    public string? DefaultShippingTerm { get; set; }
    public string? ContractArt2Title { get; set; }
    public string? ContractArt2Body { get; set; }
    public string? ContractArt3Title { get; set; }
    public string? ContractArt3Body { get; set; }
    public string? ContractArt4Title { get; set; }
    public string? ContractArt4Body { get; set; }
    public string? Notes { get; set; }
    public int ShipmentCount { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class CreateSupplierDto
{
    private string _companyName = string.Empty;
    [Required, MaxLength(200)]
    public string CompanyName
    {
        get => !string.IsNullOrEmpty(_companyName) ? _companyName : (Name ?? string.Empty);
        set => _companyName = value;
    }
    public string? Name { get; set; }
    public string? Code { get; set; }
    private string? _tradeName;
    public string? TradeName
    {
        get => _tradeName ?? Code;
        set => _tradeName = value;
    }
    public string? Address { get; set; }
    public string? Country { get; set; }
    public string? TaxCode { get; set; }
    public string? ContactPerson { get; set; }
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? Fax { get; set; }
    public string? BankAccount { get; set; }
    public string? BankName { get; set; }
    public string? BankAddress { get; set; }
    public string? Representative { get; set; }
    public string? PaymentTerms { get; set; }
    public string? DeliveryTerm { get; set; }
    public string? DefaultPortOfDestination { get; set; }
    public string? DefaultShippingTerm { get; set; }
    public string? ContractArt2Title { get; set; }
    public string? ContractArt2Body { get; set; }
    public string? ContractArt3Title { get; set; }
    public string? ContractArt3Body { get; set; }
    public string? ContractArt4Title { get; set; }
    public string? ContractArt4Body { get; set; }
    public string? Notes { get; set; }
}

public class SupplierHistoryDto
{
    public Guid SupplierId { get; set; }
    public string CompanyName { get; set; } = string.Empty;
    public string? Country { get; set; }
    public int TotalShipments { get; set; }
    public decimal TotalValue { get; set; }
    public decimal TotalQuantity { get; set; }
    public DateTime? LatestShipmentDate { get; set; }
    public List<SupplierHistoryItemDto> History { get; set; } = new();
}

public class SupplierHistoryItemDto
{
    public Guid ShipmentId { get; set; }
    public string ShipmentCode { get; set; } = string.Empty;
    public DateTime? Date { get; set; }
    public string? InvoiceNumber { get; set; }
    public decimal Quantity { get; set; }
    public decimal TotalValue { get; set; }
    public string Status { get; set; } = string.Empty;
}

// ==================== CUSTOMER ====================
public class CustomerDto
{
    public Guid Id { get; set; }
    public string CompanyName { get; set; } = string.Empty;
    public string Name => CompanyName;
    public string? Address { get; set; }
    public string? Country { get; set; }
    public string? TaxCode { get; set; }
    public string? ContactPerson { get; set; }
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? Fax { get; set; }
    public string? BankAccount { get; set; }
    public string? BankName { get; set; }
    public string? BankAddress { get; set; }
    public string? Representative { get; set; }
    public string? PaymentTerms { get; set; }
    public string? DeliveryTerm { get; set; }
    public string? DefaultPortOfDestination { get; set; }
    public string? DefaultShippingTerm { get; set; }
    public string? ContractArt2Title { get; set; }
    public string? ContractArt2Body { get; set; }
    public string? ContractArt3Title { get; set; }
    public string? ContractArt3Body { get; set; }
    public string? ContractArt4Title { get; set; }
    public string? ContractArt4Body { get; set; }
    public string? Notes { get; set; }
    public int ShipmentCount { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class CreateCustomerDto
{
    private string _companyName = string.Empty;
    [Required, MaxLength(200)]
    public string CompanyName
    {
        get => !string.IsNullOrEmpty(_companyName) ? _companyName : (Name ?? string.Empty);
        set => _companyName = value;
    }
    public string? Name { get; set; }
    public string? Code { get; set; }
    public string? Address { get; set; }
    public string? Country { get; set; }
    public string? TaxCode { get; set; }
    public string? ContactPerson { get; set; }
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? Fax { get; set; }
    public string? BankAccount { get; set; }
    public string? BankName { get; set; }
    public string? BankAddress { get; set; }
    public string? Representative { get; set; }
    public string? PaymentTerms { get; set; }
    public string? DeliveryTerm { get; set; }
    public string? DefaultPortOfDestination { get; set; }
    public string? DefaultShippingTerm { get; set; }
    public string? ContractArt2Title { get; set; }
    public string? ContractArt2Body { get; set; }
    public string? ContractArt3Title { get; set; }
    public string? ContractArt3Body { get; set; }
    public string? ContractArt4Title { get; set; }
    public string? ContractArt4Body { get; set; }
    public string? Notes { get; set; }
}

// ==================== SHIPMENT ====================
public class ShipmentDto
{
    public Guid Id { get; set; }
    public string ShipmentCode { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public DateTime? ExpectedDate { get; set; }
    public string? PortOfLoading { get; set; }
    public string? PortOfDischarge { get; set; }
    public string? DeliveryTerm { get; set; }
    public decimal? TotalQuantity { get; set; }
    public decimal? TotalGrossWeight { get; set; }
    public decimal? TotalValue { get; set; }
    public string? Currency { get; set; }
    public string Status { get; set; } = string.Empty;
    public bool RequireCO { get; set; }
    public string? Notes { get; set; }
    public string? SupplierName { get; set; }
    public string? CustomerName { get; set; }
    public string? SupplierCode { get; set; }
    public string? CustomerCode { get; set; }
    public string? ContactPerson { get; set; }
    public string? ContactPhone { get; set; }
    public string? ContactEmail { get; set; }
    public string? BLNumber { get; set; }
    public Guid? SupplierId { get; set; }
    public Guid? CustomerId { get; set; }
    public int ItemCount { get; set; }
    public int InvoiceCount { get; set; }
    public int DocumentCount { get; set; }
    public DateTime CreatedAt { get; set; }
    public List<ShipmentItemDto> Items { get; set; } = new();
    public List<BookingDto> Bookings { get; set; } = new();
    public List<ContainerDto> Containers { get; set; } = new();
    public List<CustomsDeclarationDto> CustomsDeclarations { get; set; } = new();
    public List<string> InvoiceNumbers { get; set; } = new();
    public List<string> ProductNames { get; set; } = new();
    public List<string> ContainerNumbers { get; set; } = new();
    public List<string> DeclarationNumbers { get; set; } = new();
}

public class BookingDto
{
    public Guid Id { get; set; }
    public string BookingNumber { get; set; } = string.Empty;
    public DateTime? ETD { get; set; }
    public DateTime? ETA { get; set; }
    public string? ShippingLine { get; set; }
    public string? Vessel { get; set; }
    public string? Voyage { get; set; }
    public string? Notes { get; set; }
}

public class ContainerDto
{
    public Guid Id { get; set; }
    public string ContainerNumber { get; set; } = string.Empty;
    public string? SealNumber { get; set; }
    public string? ContainerType { get; set; }
    public decimal? PayloadWeight { get; set; }
    public decimal? TareWeight { get; set; }
    public string? Notes { get; set; }
}

public class CustomsDeclarationDto
{
    public Guid Id { get; set; }
    public string DeclarationNumber { get; set; } = string.Empty;
    public DateTime? DeclarationDate { get; set; }
    public string? DeclarationType { get; set; }
    public string? CustomsBranch { get; set; }
    public int? Status { get; set; }
    public string? Notes { get; set; }
    public Guid ShipmentId { get; set; }
    public string? ShipmentCode { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class CreateCustomsDeclarationDto
{
    public string DeclarationNumber { get; set; } = string.Empty;
    public DateTime? DeclarationDate { get; set; }
    public string? DeclarationType { get; set; }
    public string? CustomsBranch { get; set; }
    public int? Status { get; set; }
    public string? Notes { get; set; }
    public Guid ShipmentId { get; set; }
}

public class ShipmentItemDto
{
    public Guid Id { get; set; }
    public Guid ProductId { get; set; }
    public Guid? SupplierId { get; set; }
    public string? SupplierName { get; set; }
    public string? ProductName { get; set; }
    public string? SKU { get; set; }
    public string? Unit { get; set; }
    public string? HSCode { get; set; }
    public string? Origin { get; set; }
    public decimal? Quantity { get; set; }
    public decimal? UnitPrice { get; set; }
    public decimal? TotalValue { get; set; }
    public decimal? GrossWeight { get; set; }
    public decimal? NetWeight { get; set; }
    public int? Packages { get; set; }
    public string? Notes { get; set; }
}

public class CreateShipmentItemDto
{
    public Guid ProductId { get; set; }
    public decimal? Quantity { get; set; }
    public decimal? UnitPrice { get; set; }
    public decimal? GrossWeight { get; set; }
    public decimal? NetWeight { get; set; }
    public int? Packages { get; set; }
    public string? Notes { get; set; }
}

public class UpsertShipmentItemsDto
{
    public List<CreateShipmentItemDto> Items { get; set; } = new();
}

public class CreateShipmentDto
{
    [Required, MaxLength(50)]
    public string ShipmentCode { get; set; } = string.Empty;
    [Required]
    public string Type { get; set; } = "Import";
    public DateTime? ExpectedDate { get; set; }
    public string? PortOfLoading { get; set; }
    public string? PortOfDischarge { get; set; }
    public string? DeliveryTerm { get; set; }
    public decimal? TotalQuantity { get; set; }
    public decimal? TotalGrossWeight { get; set; }
    public decimal? TotalValue { get; set; }
    public string? Currency { get; set; }
    public bool RequireCO { get; set; }
    public string? Notes { get; set; }
    public Guid? SupplierId { get; set; }
    public Guid? CustomerId { get; set; }
}

public class UpdateShipmentStatusDto
{
    [Required]
    public string Status { get; set; } = string.Empty;
    public bool SkipTimelineLog { get; set; } = false;
}

public class ShipmentTimelineNoteDto
{
    public string Text { get; set; } = string.Empty;
    public bool IsSystem { get; set; } = false;
    public string? StatusCode { get; set; }
}

public class ToggleRequireCODto
{
    public bool RequireCO { get; set; }
}

// ==================== INVOICE ====================
public class InvoiceDto
{
    public Guid Id { get; set; }
    public string InvoiceNumber { get; set; } = string.Empty;
    public DateTime InvoiceDate { get; set; }
    public string Type { get; set; } = string.Empty;
    public string? PaymentTerms { get; set; }
    public string? Currency { get; set; }
    public decimal? SubTotal { get; set; }
    public decimal? Discount { get; set; }
    public decimal? OtherCharges { get; set; }
    public decimal? TotalValue { get; set; }
    public string? Notes { get; set; }
    public Guid ShipmentId { get; set; }
    public string? ShipmentCode { get; set; }
    public string? PartnerName { get; set; }
    public string? ShipmentType { get; set; }
    public List<InvoiceItemDto> Items { get; set; } = new();
    public DateTime CreatedAt { get; set; }
}

public class CreateInvoiceDto
{
    [Required, MaxLength(50)]
    public string InvoiceNumber { get; set; } = string.Empty;
    public DateTime InvoiceDate { get; set; }
    public string Type { get; set; } = "CommercialInvoice";
    public string? PaymentTerms { get; set; }
    public string? Currency { get; set; }
    public decimal? Discount { get; set; }
    public decimal? OtherCharges { get; set; }
    public string? Notes { get; set; }
    [Required]
    public Guid ShipmentId { get; set; }
    public List<CreateInvoiceItemDto> Items { get; set; } = new();
}

public class InvoiceItemDto
{
    public Guid Id { get; set; }
    public string? ProductName { get; set; }
    public string? ProductCode { get; set; }
    public string? Description { get; set; }
    public decimal? Quantity { get; set; }
    public string? Unit { get; set; }
    public decimal? UnitPrice { get; set; }
    public decimal? Amount { get; set; }
    public string? HSCode { get; set; }
    public string? CountryOfOrigin { get; set; }
    public Guid? ProductId { get; set; }
}

public class CreateInvoiceItemDto
{
    public string? ProductName { get; set; }
    public string? ProductCode { get; set; }
    public string? Description { get; set; }
    public decimal? Quantity { get; set; }
    public string? Unit { get; set; }
    public decimal? UnitPrice { get; set; }
    public string? HSCode { get; set; }
    public string? CountryOfOrigin { get; set; }
    public Guid? ProductId { get; set; }
}

// ==================== PACKING LIST ====================
public class PackingListDto
{
    public Guid Id { get; set; }
    public string PackingListNumber { get; set; } = string.Empty;
    public DateTime Date { get; set; }
    public int? TotalPackages { get; set; }
    public decimal? TotalGrossWeight { get; set; }
    public decimal? TotalNetWeight { get; set; }
    public int? TotalPallets { get; set; }
    public string? PackagingType { get; set; }
    public string? PackagingMaterial { get; set; }
    public string? Notes { get; set; }
    public Guid ShipmentId { get; set; }
    public string? ShipmentCode { get; set; }
    public Guid? InvoiceId { get; set; }
    public string? InvoiceNumber { get; set; }
    public List<PackingListItemDto> Items { get; set; } = new();
    public DateTime CreatedAt { get; set; }
}

public class CreatePackingListDto
{
    [Required, MaxLength(50)]
    public string PackingListNumber { get; set; } = string.Empty;
    public DateTime Date { get; set; }
    public int? TotalPackages { get; set; }
    public decimal? TotalGrossWeight { get; set; }
    public decimal? TotalNetWeight { get; set; }
    public int? TotalPallets { get; set; }
    public string? PackagingType { get; set; }
    public string? PackagingMaterial { get; set; }
    public string? Notes { get; set; }
    [Required]
    public Guid ShipmentId { get; set; }
    public Guid? InvoiceId { get; set; }
    public List<CreatePackingListItemDto> Items { get; set; } = new();
}

public class PackingListItemDto
{
    public Guid Id { get; set; }
    public string? ProductName { get; set; }
    public string? ProductCode { get; set; }
    public int? NumberOfUnits { get; set; }
    public decimal? WeightPerUnit { get; set; }
    public decimal? TotalWeight { get; set; }
    public int? NumberOfPackages { get; set; }
    public string? LotNumber { get; set; }
    public string? ContainerNumber { get; set; }
    public Guid? ProductId { get; set; }
}

public class CreatePackingListItemDto
{
    public string? ProductName { get; set; }
    public string? ProductCode { get; set; }
    public int? NumberOfUnits { get; set; }
    public decimal? WeightPerUnit { get; set; }
    public decimal? TotalWeight { get; set; }
    public int? NumberOfPackages { get; set; }
    public string? LotNumber { get; set; }
    public string? ContainerNumber { get; set; }
    public Guid? ProductId { get; set; }
}

// ==================== DOCUMENT ====================
public class DocumentDto
{
    public Guid Id { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string? OriginalFileName { get; set; }
    public string? FileType { get; set; }
    public long? FileSize { get; set; }
    public string Category { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int Version { get; set; }
    public string? EntityType { get; set; }
    public Guid? EntityId { get; set; }
    public Guid? ShipmentId { get; set; }
    public string? ShipmentCode { get; set; }
    public DateTime CreatedAt { get; set; }
    public string? CreatedBy { get; set; }
}

// ==================== DASHBOARD ====================
public class DashboardDto
{
    public int TotalImportShipments { get; set; }
    public int TotalExportShipments { get; set; }
    public decimal TotalImportValue { get; set; }
    public decimal TotalExportValue { get; set; }
    public int TotalProducts { get; set; }
    public int TotalSuppliers { get; set; }
    public int TotalCustomers { get; set; }
    public int PendingShipments { get; set; }
    public int MissingDocuments { get; set; }
    public List<MonthlyValueDto> MonthlyImportValues { get; set; } = new();
    public List<MonthlyValueDto> MonthlyExportValues { get; set; } = new();
    public List<RecentShipmentDto> RecentShipments { get; set; } = new();
}

public class MonthlyValueDto
{
    public int Year { get; set; }
    public int Month { get; set; }
    public decimal Value { get; set; }
    public int Count { get; set; }
}

public class RecentShipmentDto
{
    public Guid Id { get; set; }
    public string ShipmentCode { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string? PartnerName { get; set; }
    public decimal? TotalValue { get; set; }
    public DateTime CreatedAt { get; set; }
}

// ==================== COMMON ====================
public class PagedResultDto<T>
{
    public List<T> Items { get; set; } = new();
    public int TotalCount { get; set; }
    public int Page { get; set; }
    public int PageSize { get; set; }
    public int TotalPages => (int)Math.Ceiling((double)TotalCount / PageSize);
}

public class SearchQueryDto
{
    public string? Keyword { get; set; }
    public string? EntityType { get; set; }
    public DateTime? DateFrom { get; set; }
    public DateTime? DateTo { get; set; }
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 20;
    public string? SortBy { get; set; }
    public bool SortDesc { get; set; } = true;
}

public class SearchResultDto
{
    public string EntityType { get; set; } = string.Empty;
    public Guid Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? SubTitle { get; set; }
    public string? Description { get; set; }
    public DateTime? Date { get; set; }
}

public class ApiResponse<T>
{
    public bool Success { get; set; }
    public string? Message { get; set; }
    public T? Data { get; set; }

    public static ApiResponse<T> Ok(T data, string? message = null)
        => new() { Success = true, Data = data, Message = message };

    public static ApiResponse<T> Error(string message)
        => new() { Success = false, Message = message };
}

// ==================== PRODUCT HISTORY ====================
public class ProductHistoryDto
{
    public Guid ProductId { get; set; }
    public string SKU { get; set; } = string.Empty;
    public string ProductName { get; set; } = string.Empty;
    public string? Unit { get; set; }
    public int TotalImports { get; set; }
    public int TotalExports { get; set; }
    public decimal TotalImportQuantity { get; set; }
    public decimal TotalExportQuantity { get; set; }
    public decimal TotalImportValue { get; set; }
    public decimal TotalExportValue { get; set; }
    public decimal RemainingQuantity { get; set; }
    public decimal? LatestImportPrice { get; set; }
    public decimal? AverageImportPrice { get; set; }
    public List<ProductHistoryItemDto> History { get; set; } = new();
}

public class ProductHistoryItemDto
{
    public Guid ShipmentId { get; set; }
    public string ShipmentCode { get; set; } = string.Empty;
    public string ShipmentType { get; set; } = string.Empty; // Import / Export
    public DateTime? Date { get; set; }
    public string? PartnerName { get; set; }
    public string? PartnerCountry { get; set; }
    public string? InvoiceNumber { get; set; }
    public DateTime? InvoiceDate { get; set; }
    public string? DeclarationNumber { get; set; }
    public decimal Quantity { get; set; }
    public string? Unit { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal TotalAmount { get; set; }
    public string Currency { get; set; } = "USD";
    public string? Status { get; set; }
    public Guid? ProductId { get; set; }
    public string? SKU { get; set; }
    public string? ProductName { get; set; }
    public decimal BalanceQuantity { get; set; }
}

public class GlobalProductHistoryDto
{
    public decimal TotalImportQuantity { get; set; }
    public decimal TotalExportQuantity { get; set; }
    public decimal TotalRemainingQuantity { get; set; }
    public decimal TotalImportValue { get; set; }
    public decimal TotalExportValue { get; set; }
    public int TotalTransactions { get; set; }
    public int ProductCount { get; set; }
    public List<ProductHistoryItemDto> Items { get; set; } = new();
}

// ==================== ORDERS ====================
public class PurchaseOrderDto
{
    public Guid Id { get; set; }
    public string PONumber { get; set; } = string.Empty;
    public DateTime PODate { get; set; }
    public decimal? TotalValue { get; set; }
    public string? Currency { get; set; }
    public string? DeliveryTerm { get; set; }
    public DateTime? ExpectedDeliveryDate { get; set; }
    public string Status { get; set; } = string.Empty;
    public decimal? OrderedQuantity { get; set; }
    public decimal? DeliveredQuantity { get; set; }
    public string? Notes { get; set; }
    public Guid SupplierId { get; set; }
    public string? SupplierName { get; set; }
    public List<OrderItemDto> Items { get; set; } = new();
    public DateTime CreatedAt { get; set; }
}

public class SalesOrderDto
{
    public Guid Id { get; set; }
    public string SONumber { get; set; } = string.Empty;
    public DateTime SODate { get; set; }
    public decimal? TotalValue { get; set; }
    public string? Currency { get; set; }
    public string? DeliveryTerm { get; set; }
    public DateTime? ExpectedDeliveryDate { get; set; }
    public string Status { get; set; } = string.Empty;
    public decimal? OrderedQuantity { get; set; }
    public decimal? DeliveredQuantity { get; set; }
    public string? Notes { get; set; }
    public Guid CustomerId { get; set; }
    public string? CustomerName { get; set; }
    public List<OrderItemDto> Items { get; set; } = new();
    public DateTime CreatedAt { get; set; }
}

public class OrderItemDto
{
    public Guid Id { get; set; }
    public Guid ProductId { get; set; }
    public string? ProductName { get; set; }
    public string? SKU { get; set; }
    public decimal? Quantity { get; set; }
    public decimal? UnitPrice { get; set; }
    public decimal? TotalValue { get; set; }
}

public class CreatePurchaseOrderDto
{
    [Required, MaxLength(50)]
    public string PONumber { get; set; } = string.Empty;
    public DateTime PODate { get; set; } = DateTime.UtcNow;
    public string? Currency { get; set; } = "USD";
    public string? DeliveryTerm { get; set; }
    public DateTime? ExpectedDeliveryDate { get; set; }
    public string? Notes { get; set; }
    [Required]
    public Guid SupplierId { get; set; }
    public List<CreateOrderItemDto> Items { get; set; } = new();
}

public class CreateSalesOrderDto
{
    [Required, MaxLength(50)]
    public string SONumber { get; set; } = string.Empty;
    public DateTime SODate { get; set; } = DateTime.UtcNow;
    public string? Currency { get; set; } = "USD";
    public string? DeliveryTerm { get; set; }
    public DateTime? ExpectedDeliveryDate { get; set; }
    public string? Notes { get; set; }
    [Required]
    public Guid CustomerId { get; set; }
    public List<CreateOrderItemDto> Items { get; set; } = new();
}

public class CreateOrderItemDto
{
    [Required]
    public Guid ProductId { get; set; }
    public decimal Quantity { get; set; }
    public decimal UnitPrice { get; set; }
}


// ==================== PRODUCT PURCHASE PRICE ====================
public class ProductPurchasePriceDto
{
    public Guid Id { get; set; }
    public Guid ProductId { get; set; }
    public string ProductSku { get; set; } = string.Empty;
    public string ProductName { get; set; } = string.Empty;
    public string? CountryOfOrigin { get; set; }
    public Guid? SupplierId { get; set; }
    public string? SupplierName { get; set; }
    public string Currency { get; set; } = "USD";
    public decimal UnitPrice { get; set; }
    public bool IsActive { get; set; }
    public string? Notes { get; set; }
    public DateTime EffectiveDate { get; set; }
    public string? CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; }
    // History entries for this product
    public List<ProductPurchasePriceDto>? History { get; set; }
}

public class CascadeSalePriceAdjustmentDto
{
    [Required]
    public Guid SalePriceId { get; set; }
    [Required]
    public decimal NewUnitPrice { get; set; }
    public string? Notes { get; set; }
}

public class BatchAdjustSalePricesDto
{
    public DateTime? EffectiveDate { get; set; }
    [Required]
    public List<CascadeSalePriceAdjustmentDto> Adjustments { get; set; } = new();
}

public class CreateProductPurchasePriceDto
{
    [Required]
    public Guid ProductId { get; set; }
    public Guid? SupplierId { get; set; }
    public string? SupplierName { get; set; }
    [Required, MaxLength(20)]
    public string Currency { get; set; } = "USD";
    [Required]
    public decimal UnitPrice { get; set; }
    public string? Notes { get; set; }
    public DateTime? EffectiveDate { get; set; }
    public bool IsPriceAdjustment { get; set; } = false;
    /// <summary>Tùy chọn điều chỉnh giá bán ra riêng lẻ cho từng khách hàng chịu ảnh hưởng</summary>
    public List<CascadeSalePriceAdjustmentDto>? SalePriceAdjustments { get; set; }
}

// ==================== PRODUCT SALE PRICE ====================
public class ProductSalePriceDto
{
    public Guid Id { get; set; }
    public Guid PurchasePriceId { get; set; }
    // Input product info
    public string InputProductSku { get; set; } = string.Empty;
    public string InputProductName { get; set; } = string.Empty;
    public string? InputCountryOfOrigin { get; set; }
    public Guid? InputSupplierId { get; set; }
    public string? InputSupplierName { get; set; }
    public string InputCurrency { get; set; } = "USD";
    public decimal InputUnitPrice { get; set; }
    // Output product info
    public string OutputSku { get; set; } = string.Empty;
    public string? OutputProductName { get; set; }
    // Customer & Market info
    public Guid? CustomerId { get; set; }
    public string? CustomerName { get; set; }
    public string? CustomerType { get; set; }
    public string? DestinationCountry { get; set; }
    public string Currency { get; set; } = "USD";
    public decimal UnitPrice { get; set; }
    public decimal? ExchangeRate { get; set; }
    public bool IsActive { get; set; }
    public string? Notes { get; set; }
    public DateTime EffectiveDate { get; set; }
    public string? CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; }
    public List<ProductSalePriceDto>? History { get; set; }
}

public class CreateProductSalePriceDto
{
    [Required]
    public Guid PurchasePriceId { get; set; }
    [Required, MaxLength(100)]
    public string OutputSku { get; set; } = string.Empty;
    [MaxLength(300)]
    public string? OutputProductName { get; set; }
    public Guid? CustomerId { get; set; }
    [MaxLength(200)]
    public string? CustomerName { get; set; }
    [MaxLength(50)]
    public string? CustomerType { get; set; }
    [MaxLength(100)]
    public string? DestinationCountry { get; set; }
    [Required, MaxLength(20)]
    public string Currency { get; set; } = "USD";
    [Required]
    public decimal UnitPrice { get; set; }
    public decimal? ExchangeRate { get; set; }
    public string? Notes { get; set; }
    public DateTime? EffectiveDate { get; set; }
    public bool IsPriceAdjustment { get; set; } = false;
}

// ==================== SYSTEM, PROFILE, AUDIT & BACKUP ====================
public class UpdateProfileDto
{
    [Required, MaxLength(100)]
    public string FullName { get; set; } = string.Empty;
    [Required, EmailAddress, MaxLength(100)]
    public string Email { get; set; } = string.Empty;
    [MaxLength(20)]
    public string? Phone { get; set; }
    [MaxLength(100)]
    public string? Department { get; set; }
    [MaxLength(100)]
    public string? Position { get; set; }
}

public class ChangePasswordDto
{
    [Required]
    public string CurrentPassword { get; set; } = string.Empty;
    [Required, MinLength(6)]
    public string NewPassword { get; set; } = string.Empty;
}

public class AdminUserDto
{
    public Guid Id { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Username { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public string? Department { get; set; }
    public string? Position { get; set; }
    public bool IsActive { get; set; }
    public Guid RoleId { get; set; }
    public string RoleName { get; set; } = string.Empty;
    public string? RoleDescription { get; set; }
    public DateTime? LastLoginAt { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class CreateAdminUserDto
{
    [Required, MaxLength(50)]
    public string Username { get; set; } = string.Empty;
    [Required, MinLength(6)]
    public string Password { get; set; } = string.Empty;
    [Required, MaxLength(100)]
    public string FullName { get; set; } = string.Empty;
    [Required, EmailAddress, MaxLength(100)]
    public string Email { get; set; } = string.Empty;
    [MaxLength(20)]
    public string? Phone { get; set; }
    [MaxLength(100)]
    public string? Department { get; set; }
    [MaxLength(100)]
    public string? Position { get; set; }
    [Required]
    public Guid RoleId { get; set; }
    public bool IsActive { get; set; } = true;
}

public class UpdateAdminUserDto
{
    [Required, MaxLength(100)]
    public string FullName { get; set; } = string.Empty;
    [Required, EmailAddress, MaxLength(100)]
    public string Email { get; set; } = string.Empty;
    [MaxLength(20)]
    public string? Phone { get; set; }
    [MaxLength(100)]
    public string? Department { get; set; }
    [MaxLength(100)]
    public string? Position { get; set; }
    [Required]
    public Guid RoleId { get; set; }
    public bool IsActive { get; set; } = true;
}

public class ResetUserPasswordDto
{
    [Required, MinLength(6)]
    public string NewPassword { get; set; } = string.Empty;
}

public class RolePermissionItemDto
{
    public string Module { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public bool CanView { get; set; }
    public bool CanCreate { get; set; }
    public bool CanEdit { get; set; }
    public bool CanDelete { get; set; }
    public bool CanUpload { get; set; }
    public bool CanDownload { get; set; }
    public bool CanExport { get; set; }
}

public class RoleDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int UserCount { get; set; }
    public List<RolePermissionItemDto> Permissions { get; set; } = new();
}

public class UpdateRolePermissionsDto
{
    public List<RolePermissionItemDto> Permissions { get; set; } = new();
}

public class SystemSettingsDto
{
    public string CompanyName { get; set; } = "CÔNG TY CP XUẤT NHẬP KHẨU HIỆP LỢI";
    public string TaxCode { get; set; } = "0316889922";
    public string Address { get; set; } = "Tầng 12, Tòa nhà Pearl Plaza, 561A Điện Biên Phủ, P. 25, Bình Thạnh, TP.HCM";
    public string Phone { get; set; } = "028 3899 8899";
    public string Email { get; set; } = "contact@hieploigroup.com";
    public string Currency { get; set; } = "USD";
    public decimal ExchangeRate { get; set; } = 25450m;
    public string DefaultCustoms { get; set; } = "02IK";
    public string DefaultIncoterm { get; set; } = "CIF";
    public int NotifyEtaDays { get; set; } = 3;
    public bool AutoBackup { get; set; } = true;
    public int BackupRetentionDays { get; set; } = 30;
    public DateTime? UpdatedAt { get; set; }
    public string? UpdatedBy { get; set; }
}

public class AuditLogDto
{
    public Guid Id { get; set; }
    public string? UserId { get; set; }
    public string? UserName { get; set; }
    public DateTime Timestamp { get; set; }
    public string Action { get; set; } = string.Empty;
    public string? Module { get; set; }
    public string? EntityType { get; set; }
    public Guid? EntityId { get; set; }
    public string? OldValues { get; set; }
    public string? NewValues { get; set; }
    public string? IpAddress { get; set; }
    public string? Description { get; set; }
}

public class CloudStorageQuotaDto
{
    public bool IsConfigured { get; set; }
    public string Provider { get; set; } = "Cloudflare R2";
    public string Bucket { get; set; } = string.Empty;
    public long UsedBytes { get; set; }
    public string UsedFormatted { get; set; } = "0 B";
    public long QuotaBytes { get; set; } = 9_000_000_000L;
    public string QuotaFormatted { get; set; } = "9.00 GB";
    public long RemainingBytes { get; set; } = 9_000_000_000L;
    public string RemainingFormatted { get; set; } = "9.00 GB";
    public double UsedPercent { get; set; }
    public int ObjectCount { get; set; }
    public long DocumentUsedBytes { get; set; }
    public string DocumentUsedFormatted { get; set; } = "0 B";
    public int DocumentObjectCount { get; set; }
    public long BackupUsedBytes { get; set; }
    public string BackupUsedFormatted { get; set; } = "0 B";
    public int BackupObjectCount { get; set; }
    public DateTime CheckedAtUtc { get; set; } = DateTime.UtcNow;
}

public class BackupFileDto
{
    public string FileName { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public string SizeFormatted { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public string Type { get; set; } = "Manual";
    public string Status { get; set; } = "Success";
    public int Rank { get; set; }
    public string StorageLocation { get; set; } = "Vps"; // "Cloud" (1-5) | "Vps" (6-15)
    public string StorageLabel { get; set; } = "VPS";
    public bool MirroredOnVps { get; set; }
    public bool HasEncryptedRef { get; set; }
}

public class BackupOverviewDto
{
    public string DatabaseEngine { get; set; } = "PostgreSQL 16";
    public string DatabaseName { get; set; } = "xnk_db";
    public long DatabaseSizeBytes { get; set; }
    public string DatabaseSizeFormatted { get; set; } = "0 MB";
    public int ActiveConnections { get; set; }
    public long TotalRecords { get; set; }
    public bool Connected { get; set; }
    public int CloudCount { get; set; }
    public int VpsVisibleCount { get; set; }
    public int TotalStoredOnVps { get; set; }
    public int MaxCloudBackups { get; set; } = 5;
    public int MaxTotalBackups { get; set; } = 15;
    public CloudStorageQuotaDto? CloudStorage { get; set; }
    public List<BackupFileDto> Backups { get; set; } = new();
}

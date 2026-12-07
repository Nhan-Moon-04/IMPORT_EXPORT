using XNK.Core.DTOs;
using XNK.Core.Entities;

namespace XNK.Core.Interfaces;

public interface IAuthService
{
    Task<AuthResponseDto> LoginAsync(LoginDto dto, string? clientIp = null, string? userAgent = null);
    Task<AuthResponseDto> RegisterAsync(RegisterDto dto);
    Task<AuthResponseDto> RefreshTokenAsync(string refreshToken);
    Task RevokeTokenAsync(string userId);
    Task<UserDto> GetProfileAsync(Guid userId);
    Task<UserDto> UpdateProfileAsync(Guid userId, UpdateProfileDto dto);
    Task ChangePasswordAsync(Guid userId, ChangePasswordDto dto);
    Task<LegalControllerInfoDto> GetLegalControllerInfoAsync();
    Task<MyPrivacyDataDto> GetMyPrivacyDataAsync(Guid userId);
    Task<PrivacyRequestReceiptDto> SubmitPrivacyRequestAsync(Guid userId, PrivacyRequestDto dto, string? clientIp = null);
}

public interface IDashboardService
{
    Task<DashboardDto> GetDashboardAsync();
}

public interface ISearchService
{
    Task<List<SearchResultDto>> SearchAsync(SearchQueryDto query);
}

public class R2ObjectInfo
{
    public string Key { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public DateTime LastModifiedUtc { get; set; }
}

public interface ICloudStorageService
{
    bool IsConfigured { get; }
    long QuotaBytes { get; }
    bool IsEncryptedRef(string? path);
    string EncryptKey(string objectKey);
    string DecryptKey(string encryptedRef);
    Task<CloudStorageQuotaDto> GetQuotaStatusAsync(bool forceRefresh = false, CancellationToken ct = default);
    Task<CloudStorageQuotaDto> EnsureQuotaForUploadAsync(long incomingBytes, long bytesBeingFreed = 0, CancellationToken ct = default);
    Task<string> UploadAsync(Stream content, string objectKey, string contentType, long bytesBeingFreed = 0, CancellationToken ct = default);
    Task<(Stream Stream, string ContentType, long ContentLength)> DownloadAsync(string refOrKey, CancellationToken ct = default);
    Task DeleteAsync(string refOrKey, CancellationToken ct = default);
    Task<List<R2ObjectInfo>> ListObjectsAsync(string? prefix = null, CancellationToken ct = default);
}

public interface IFileService
{
    Task<string> SaveFileAsync(Stream fileStream, string fileName, string category);
    Task<(Stream Stream, string ContentType, string FileName)> GetFileAsync(string filePath);
    Task DeleteFileAsync(string filePath);
    string GetContentType(string fileName);
}

public class ParsedExportExcelResult
{
    public string? ContractNo { get; set; }
    public DateTime? DocumentDate { get; set; }
    public DateTime? PackingDate { get; set; }
    public DateTime? SailingDate { get; set; }
    public string? PortOfLoading { get; set; }
    public string? PortOfDestination { get; set; }
    public string? ShippingTerm { get; set; }
    public string? ContainerNo { get; set; }
    public string? SealNo { get; set; }
    public string? NmPkgNo { get; set; }
    public bool? HideCno { get; set; }

    public string? BuyerCompanyName { get; set; }
    public string? BuyerAddress { get; set; }
    public string? BuyerTel { get; set; }
    public string? BuyerFax { get; set; }
    public string? BuyerBankAccount { get; set; }
    public string? BuyerBankName { get; set; }
    public string? BuyerBankAddress { get; set; }
    public string? BuyerRepresentative { get; set; }

    public string? DeliveryNoteNo { get; set; }
    public string? DeliveryDate { get; set; }
    public string? PoNo { get; set; }
    public string? LicensePlate { get; set; }
    public string? DeliveryCustomerName { get; set; }
    public string? DeliveryTaxCode { get; set; }
    public string? DeliveryAddress { get; set; }
    public string? DeliveryTel { get; set; }
    public string? DeliveryFax { get; set; }

    public string? Art2Title { get; set; }
    public string? Art2Body { get; set; }
    public string? Art3Title { get; set; }
    public string? Art3Body { get; set; }
    public string? Art4Title { get; set; }
    public string? Art4Body { get; set; }

    public List<ExportPackingLotDto> Lots { get; set; } = new();
}

public interface IExportPackExcelService
{
    byte[] GenerateXlsm(ExportDocumentPack pack, CompanyProfile seller, string templatePath);
    ParsedExportExcelResult ParseUploadedExcel(Stream fileStream);
    string FormatCartonRanges(IEnumerable<int> cartonNos);
    string SpellDollars(decimal amount);
}

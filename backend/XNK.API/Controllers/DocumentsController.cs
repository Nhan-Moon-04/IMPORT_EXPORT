using System.IO.Compression;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using XNK.Core.DTOs;
using XNK.Core.Entities;
using XNK.Core.Enums;
using XNK.Core.Interfaces;
using XNK.Core.Security;
using XNK.Infrastructure.Data;

namespace XNK.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class DocumentsController : ControllerBase
{
    private readonly IUnitOfWork _uow;
    private readonly IFileService _fileService;
    private readonly ICloudStorageService _cloud;
    private readonly AppDbContext _context;

    public DocumentsController(IUnitOfWork uow, IFileService fileService, ICloudStorageService cloud, AppDbContext context)
    {
        _uow = uow;
        _fileService = fileService;
        _cloud = cloud;
        _context = context;
    }

    [HttpGet("storage-status")]
    public async Task<IActionResult> GetStorageStatus([FromQuery] bool refresh = false)
    {
        var quota = await _cloud.GetQuotaStatusAsync(refresh, HttpContext.RequestAborted);
        return Ok(ApiResponse<CloudStorageQuotaDto>.Ok(quota));
    }

    private async Task<Shipment?> ResolveLinkedShipmentAsync(Guid? shipmentId, string? entityType, Guid? entityId)
    {
        if (shipmentId.HasValue)
        {
            var direct = await _context.Shipments.AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == shipmentId.Value && !s.IsDeleted);
            if (direct != null) return direct;
        }

        if (!entityId.HasValue) return null;
        var eid = entityId.Value;

        if (string.Equals(entityType, "Shipment", StringComparison.OrdinalIgnoreCase))
        {
            var byEntity = await _context.Shipments.AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == eid && !s.IsDeleted);
            if (byEntity != null) return byEntity;
        }

        Guid? resolvedShipmentId =
            await _context.Invoices.AsNoTracking().Where(x => x.Id == eid && !x.IsDeleted).Select(x => (Guid?)x.ShipmentId).FirstOrDefaultAsync()
            ?? await _context.PackingLists.AsNoTracking().Where(x => x.Id == eid && !x.IsDeleted).Select(x => (Guid?)x.ShipmentId).FirstOrDefaultAsync()
            ?? await _context.CustomsDeclarations.AsNoTracking().Where(x => x.Id == eid && !x.IsDeleted).Select(x => (Guid?)x.ShipmentId).FirstOrDefaultAsync()
            ?? await _context.Bookings.AsNoTracking().Where(x => x.Id == eid && !x.IsDeleted).Select(x => (Guid?)x.ShipmentId).FirstOrDefaultAsync()
            ?? await _context.ExportDocumentPacks.AsNoTracking().Where(x => x.Id == eid && !x.IsDeleted).Select(x => (Guid?)x.ShipmentId).FirstOrDefaultAsync();

        if (!resolvedShipmentId.HasValue) return null;
        return await _context.Shipments.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == resolvedShipmentId.Value && !s.IsDeleted);
    }

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] string? search, [FromQuery] string? category,
        [FromQuery] Guid? shipmentId, [FromQuery] string? entityType, [FromQuery] Guid? entityId,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20)
    {
        var result = await _uow.Documents.GetPagedAsync(search, category, shipmentId, entityType, entityId, page, pageSize);
        var dto = new PagedResultDto<DocumentDto>
        {
            Items = result.Items.Select(MapToDto).ToList(),
            TotalCount = result.TotalCount, Page = result.Page, PageSize = result.PageSize
        };
        return Ok(ApiResponse<PagedResultDto<DocumentDto>>.Ok(dto));
    }

    [HttpPost("upload")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(16 * 1024 * 1024)]
    public async Task<IActionResult> Upload([FromForm] DocumentUploadRequest request)
    {
        var file = request.File;
        if (file == null || file.Length == 0)
            return BadRequest(ApiResponse<object>.Error("Vui lòng chọn file"));

        await using var uploadStream = file.OpenReadStream();
        var (isValid, validationError, safeFileName, ext) = FileUploadValidator.ValidateDocument(
            uploadStream, file.FileName, file.Length, excelOnly: false);
        if (!isValid)
            return BadRequest(ApiResponse<object>.Error(validationError));

        var linkedShipment = await ResolveLinkedShipmentAsync(request.ShipmentId, request.EntityType, request.EntityId);
        if (linkedShipment?.Status == ShipmentStatus.Completed)
            return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể tải lên chứng từ mới. Vui lòng mở khóa lô hàng trước khi thay đổi."));

        var cat = ParseDocumentCategory(request.Category, safeFileName, request.EntityType);
        if (uploadStream.CanSeek) uploadStream.Position = 0;
        var filePath = await _fileService.SaveFileAsync(uploadStream, safeFileName, cat.ToString());

        var storedDisplayName = _cloud.IsEncryptedRef(filePath)
            ? Path.GetFileName(_cloud.DecryptKey(filePath))
            : Path.GetFileName(filePath);
        if (storedDisplayName.Length > 200) storedDisplayName = storedDisplayName[..200];

        var doc = new Document
        {
            FileName = storedDisplayName,
            OriginalFileName = safeFileName.Length > 200 ? safeFileName[..200] : safeFileName,
            FilePath = filePath,
            FileType = ext.TrimStart('.'),
            FileSize = file.Length,
            Category = cat,
            Description = request.Description,
            ShipmentId = request.ShipmentId,
            EntityType = request.EntityType,
            EntityId = request.EntityId,
            CreatedBy = User.Identity?.Name
        };

        await _uow.Documents.AddAsync(doc);
        await _uow.SaveChangesAsync();
        return Ok(ApiResponse<DocumentDto>.Ok(MapToDto(doc), "Upload file thành công"));
    }

    [HttpGet("{id}/download")]
    public async Task<IActionResult> Download(Guid id)
    {
        var doc = await _uow.Documents.GetByIdAsync(id);
        if (doc == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy file"));

        var (stream, contentType, fileName) = await _fileService.GetFileAsync(doc.FilePath);
        return File(stream, contentType, doc.OriginalFileName ?? fileName);
    }

    [HttpPost("download-zip")]
    public async Task<IActionResult> DownloadZip([FromBody] DownloadZipRequest request)
    {
        List<Document> docs;
        if (request.DocumentIds != null && request.DocumentIds.Count > 0)
        {
            var idSet = request.DocumentIds.ToHashSet();
            docs = await _context.Documents
                .Where(d => !d.IsDeleted && idSet.Contains(d.Id))
                .OrderByDescending(d => d.CreatedAt)
                .ToListAsync();
        }
        else if (request.ShipmentId.HasValue)
        {
            var sid = request.ShipmentId.Value;
            var detail = await _uow.Shipments.GetWithDetailsAsync(sid);
            var linkedIds = new HashSet<Guid>();
            if (detail != null)
            {
                foreach (var i in detail.Invoices.Where(x => !x.IsDeleted)) linkedIds.Add(i.Id);
                foreach (var p in detail.PackingLists.Where(x => !x.IsDeleted)) linkedIds.Add(p.Id);
                foreach (var c in detail.CustomsDeclarations.Where(x => !x.IsDeleted)) linkedIds.Add(c.Id);
                foreach (var b in detail.Bookings.Where(x => !x.IsDeleted)) linkedIds.Add(b.Id);
            }
            docs = await _context.Documents
                .Where(d => !d.IsDeleted && (d.ShipmentId == sid || (d.EntityId.HasValue && linkedIds.Contains(d.EntityId.Value))))
                .OrderByDescending(d => d.CreatedAt)
                .ToListAsync();
        }
        else
        {
            return BadRequest(ApiResponse<object>.Error("Vui lòng chọn ít nhất một chứng từ hoặc cung cấp mã lô hàng."));
        }

        if (docs.Count == 0)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy chứng từ nào để tải xuống."));

        using var ms = new MemoryStream();
        using (var archive = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
        {
            var usedNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var doc in docs)
            {
                try
                {
                    var (fileStream, _, fallbackName) = await _fileService.GetFileAsync(doc.FilePath);
                    await using (fileStream)
                    {
                        var rawName = string.IsNullOrWhiteSpace(doc.OriginalFileName) ? fallbackName : doc.OriginalFileName;
                        rawName = Path.GetFileName(rawName);
                        if (string.IsNullOrWhiteSpace(rawName)) rawName = $"{doc.Id}.{doc.FileType ?? "bin"}";

                        var entryName = rawName;
                        if (!usedNames.Add(entryName))
                        {
                            var baseName = Path.GetFileNameWithoutExtension(rawName);
                            var ext = Path.GetExtension(rawName);
                            int counter = 2;
                            do
                            {
                                entryName = $"{baseName}_{counter}{ext}";
                                counter++;
                            } while (!usedNames.Add(entryName));
                        }

                        var entry = archive.CreateEntry(entryName, CompressionLevel.Optimal);
                        await using var entryStream = entry.Open();
                        await fileStream.CopyToAsync(entryStream);
                    }
                }
                catch
                {
                    // Skip missing physical file on disk rather than failing entire archive
                }
            }
        }

        var safeZipName = string.IsNullOrWhiteSpace(request.ZipFileName)
            ? $"ChungTu_{DateTime.Now:yyyyMMdd_HHmm}.zip"
            : Regex.Replace(request.ZipFileName.Trim(), @"[^a-zA-Z0-9_\-\.]", "_");
        if (!safeZipName.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
            safeZipName += ".zip";

        return File(ms.ToArray(), "application/zip", safeZipName);
    }

    private static DocumentCategory ParseDocumentCategory(string? raw, string? fileName, string? entityType)
    {
        if (!string.IsNullOrWhiteSpace(raw))
        {
            var trimmed = raw.Trim();
            if (Enum.TryParse<DocumentCategory>(trimmed, true, out var parsed) && parsed != DocumentCategory.Other)
                return parsed;

            var lower = trimmed.ToLowerInvariant().Replace(" ", "").Replace("_", "").Replace("-", "").Replace("/", "");
            switch (lower)
            {
                case "salescontract":
                case "hopdong":
                case "sc":
                    return DocumentCategory.Contract;
                case "invoice":
                case "commercialinvoice":
                case "ci":
                case "inv":
                    return DocumentCategory.CommercialInvoice;
                case "proformainvoice":
                case "pi":
                    return DocumentCategory.CommercialInvoice;
                case "packing":
                case "packinglist":
                case "pl":
                case "pk":
                    return DocumentCategory.PackingList;
                case "bl":
                case "billoflading":
                case "vandon":
                    return DocumentCategory.BillOfLading;
                case "co":
                case "certificateoforigin":
                case "xuatxu":
                    return DocumentCategory.CertificateOfOrigin;
                case "customs":
                case "customsdeclaration":
                case "tokhai":
                case "tkhq":
                    return DocumentCategory.CustomsDeclaration;
                case "insurance":
                case "insurancecertificate":
                case "baohiem":
                    return DocumentCategory.InsuranceCertificate;
                case "booking":
                case "bookingconfirmation":
                    return DocumentCategory.BookingConfirmation;
            }
        }

        var fn = (fileName ?? string.Empty).ToLowerInvariant();
        if (fn.Contains("sales contract") || fn.Contains("sales_contract") || fn.Contains("contract") || fn.Contains("hop dong") || fn.Contains("hopdong"))
            return DocumentCategory.Contract;
        if (fn.Contains("tokhai") || fn.Contains("to khai") || fn.Contains("tkhq") || fn.Contains("customs"))
            return DocumentCategory.CustomsDeclaration;
        if (fn.Contains("packing") || Regex.IsMatch(fn, @"(^|[^a-z])p[/_-]?l([^a-z]|$)"))
            return DocumentCategory.PackingList;
        if (fn.Contains("invoice") || Regex.IsMatch(fn, @"(^|[^a-z])inv([^a-z]|$)"))
            return DocumentCategory.CommercialInvoice;
        if (fn.Contains("bill of lading") || fn.Contains("billoflading") || Regex.IsMatch(fn, @"(^|[^a-z])b[/_-]?l([^a-z]|$)"))
            return DocumentCategory.BillOfLading;
        if (fn.Contains("certificate of origin") || fn.Contains("origin") || Regex.IsMatch(fn, @"(^|[^a-z])c[/_-]?o([^a-z]|$)"))
            return DocumentCategory.CertificateOfOrigin;

        if (!string.IsNullOrWhiteSpace(entityType))
        {
            var et = entityType.Trim().ToLowerInvariant();
            if (et == "customsdeclaration") return DocumentCategory.CustomsDeclaration;
            if (et == "packinglist") return DocumentCategory.PackingList;
            if (et == "booking") return DocumentCategory.BookingConfirmation;
        }

        return DocumentCategory.Other;
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var doc = await _uow.Documents.GetByIdAsync(id);
        if (doc != null)
        {
            var linkedShipment = await ResolveLinkedShipmentAsync(doc.ShipmentId, doc.EntityType, doc.EntityId);
            if (linkedShipment?.Status == ShipmentStatus.Completed)
                return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể xóa tệp đính kèm. Vui lòng mở khóa lô hàng trước khi xóa."));

            await _fileService.DeleteFileAsync(doc.FilePath);
            await _uow.Documents.DeleteAsync(id);
            await _uow.SaveChangesAsync();
        }
        return Ok(ApiResponse<object>.Ok(null!, "Xóa file thành công"));
    }

    private static DocumentDto MapToDto(Document d) => new()
    {
        Id = d.Id, FileName = d.FileName, OriginalFileName = d.OriginalFileName,
        FileType = d.FileType, FileSize = d.FileSize, Category = d.Category.ToString(),
        Description = d.Description, Version = d.Version, EntityType = d.EntityType,
        EntityId = d.EntityId, ShipmentId = d.ShipmentId,
        ShipmentCode = d.Shipment?.ShipmentCode, CreatedAt = d.CreatedAt, CreatedBy = d.CreatedBy
    };
}

public class DocumentUploadRequest
{
    public IFormFile File { get; set; } = null!;
    public string? Category { get; set; }
    public string? Description { get; set; }
    public Guid? ShipmentId { get; set; }
    public string? EntityType { get; set; }
    public Guid? EntityId { get; set; }
}

public class DownloadZipRequest
{
    public List<Guid>? DocumentIds { get; set; }
    public Guid? ShipmentId { get; set; }
    public string? ZipFileName { get; set; }
}

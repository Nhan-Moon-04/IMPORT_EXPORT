using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using XNK.Core.DTOs;
using XNK.Core.Entities;
using XNK.Core.Enums;
using XNK.Core.Interfaces;
using XNK.Infrastructure.Data;

namespace XNK.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class ShipmentsController : ControllerBase
{
    private readonly IUnitOfWork _uow;
    private readonly AppDbContext _context;
    private readonly IExportPackExcelService _exportPackExcel;
    public ShipmentsController(IUnitOfWork uow, AppDbContext context, IExportPackExcelService exportPackExcel)
    {
        _uow = uow;
        _context = context;
        _exportPackExcel = exportPackExcel;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] string? search, [FromQuery] string? type,
        [FromQuery] string? status, [FromQuery] int page = 1, [FromQuery] int pageSize = 20,
        [FromQuery] string? sortBy = null, [FromQuery] bool sortDesc = true)
    {
        var result = await _uow.Shipments.GetPagedAsync(search, type, status, page, pageSize, sortBy, sortDesc);
        var dto = new PagedResultDto<ShipmentDto>
        {
            Items = result.Items.Select(MapToDto).ToList(),
            TotalCount = result.TotalCount, Page = result.Page, PageSize = result.PageSize
        };
        return Ok(ApiResponse<PagedResultDto<ShipmentDto>>.Ok(dto));
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(Guid id)
    {
        var entity = await _uow.Shipments.GetWithDetailsAsync(id);
        if (entity == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng"));
        return Ok(ApiResponse<ShipmentDto>.Ok(MapToDto(entity)));
    }

    private static DateTime? ToUtcDate(DateTime? dt)
    {
        if (!dt.HasValue) return null;
        return dt.Value.Kind switch
        {
            DateTimeKind.Utc => dt.Value,
            DateTimeKind.Local => dt.Value.ToUniversalTime(),
            _ => DateTime.SpecifyKind(dt.Value, DateTimeKind.Utc)
        };
    }

    private async Task ReleaseSoftDeletedShipmentCodeAsync(string code, Guid? excludeId = null)
    {
        var norm = code.ToLower();
        var deletedDuplicates = await _context.Shipments
            .IgnoreQueryFilters()
            .Where(s => s.IsDeleted && s.ShipmentCode.ToLower() == norm && (!excludeId.HasValue || s.Id != excludeId.Value))
            .ToListAsync();

        foreach (var old in deletedDuplicates)
        {
            var suffix = $"_DEL_{old.Id.ToString()[..8]}";
            var maxBase = Math.Max(0, 50 - suffix.Length);
            var prefix = old.ShipmentCode.Length > maxBase ? old.ShipmentCode[..maxBase] : old.ShipmentCode;
            old.ShipmentCode = prefix + suffix;
        }
        if (deletedDuplicates.Count > 0)
            await _context.SaveChangesAsync();
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateShipmentDto dto)
    {
        var code = (dto.ShipmentCode ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(code))
            return BadRequest(ApiResponse<object>.Error("Vui lòng nhập mã lô hàng"));

        if (await _uow.Shipments.CodeExistsAsync(code))
            return BadRequest(ApiResponse<object>.Error("Mã lô hàng đã tồn tại"));

        await ReleaseSoftDeletedShipmentCodeAsync(code);

        var entity = new Shipment
        {
            ShipmentCode = code,
            Type = Enum.TryParse<ShipmentType>(dto.Type, true, out var st) ? st : ShipmentType.Import,
            ExpectedDate = ToUtcDate(dto.ExpectedDate), PortOfLoading = dto.PortOfLoading,
            PortOfDischarge = dto.PortOfDischarge,
            DeliveryTerm = Enum.TryParse<DeliveryTerm>(dto.DeliveryTerm, true, out var dt) ? dt : null,
            TotalQuantity = dto.TotalQuantity, TotalGrossWeight = dto.TotalGrossWeight,
            TotalValue = dto.TotalValue, Currency = dto.Currency, RequireCO = dto.RequireCO, Notes = dto.Notes,
            SupplierId = dto.SupplierId, CustomerId = dto.CustomerId,
            Status = ShipmentStatus.Draft, CreatedBy = User.Identity?.Name
        };

        await _uow.Shipments.AddAsync(entity);
        await _uow.SaveChangesAsync();
        return CreatedAtAction(nameof(GetById), new { id = entity.Id }, ApiResponse<ShipmentDto>.Ok(MapToDto(entity), "Tạo lô hàng thành công"));
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] CreateShipmentDto dto)
    {
        var entity = await _uow.Shipments.GetByIdAsync(id);
        if (entity == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng"));

        if (entity.Status == ShipmentStatus.Completed)
            return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể chỉnh sửa thông tin. Vui lòng mở khóa (đổi trạng thái) trước khi sửa."));

        var code = (dto.ShipmentCode ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(code))
            return BadRequest(ApiResponse<object>.Error("Vui lòng nhập mã lô hàng"));

        if (await _uow.Shipments.CodeExistsAsync(code, id))
            return BadRequest(ApiResponse<object>.Error("Mã lô hàng đã tồn tại"));

        await ReleaseSoftDeletedShipmentCodeAsync(code, id);

        entity.ShipmentCode = code;
        // Lock shipment flow type (Import / Export cannot be switched after creation)
        entity.ExpectedDate = ToUtcDate(dto.ExpectedDate); entity.PortOfLoading = dto.PortOfLoading;
        entity.PortOfDischarge = dto.PortOfDischarge;
        entity.DeliveryTerm = Enum.TryParse<DeliveryTerm>(dto.DeliveryTerm, true, out var dt2) ? dt2 : null;
        entity.TotalQuantity = dto.TotalQuantity; entity.TotalGrossWeight = dto.TotalGrossWeight;
        entity.TotalValue = dto.TotalValue; entity.Currency = dto.Currency;
        entity.RequireCO = dto.RequireCO; entity.Notes = dto.Notes;
        entity.SupplierId = dto.SupplierId; entity.CustomerId = dto.CustomerId;
        entity.UpdatedBy = User.Identity?.Name;

        await _uow.Shipments.UpdateAsync(entity);

        // Keep ExportDocumentPack ports & customer synced when user edits Shipment Form
        if (entity.Type == ShipmentType.Export)
        {
            var pack = await _context.ExportDocumentPacks.FirstOrDefaultAsync(p => p.ShipmentId == id);
            if (pack != null)
            {
                if (!string.IsNullOrWhiteSpace(entity.PortOfLoading))
                    pack.PortOfLoading = entity.PortOfLoading.Trim();
                if (!string.IsNullOrWhiteSpace(entity.PortOfDischarge))
                    pack.PortOfDestination = entity.PortOfDischarge.Trim();
                pack.UpdatedBy = User.Identity?.Name;
                pack.UpdatedAt = DateTime.UtcNow;
            }
        }

        await _uow.SaveChangesAsync();
        return Ok(ApiResponse<ShipmentDto>.Ok(MapToDto(entity), "Cập nhật lô hàng thành công"));
    }

    [HttpPatch("{id}/status")]
    public async Task<IActionResult> UpdateStatus(Guid id, [FromBody] UpdateShipmentStatusDto dto)
    {
        var entity = await _uow.Shipments.GetByIdAsync(id);
        if (entity == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng"));

        if (!Enum.TryParse<ShipmentStatus>(dto.Status, true, out var newStatus))
            return BadRequest(ApiResponse<object>.Error("Trạng thái không hợp lệ"));

        if (newStatus == ShipmentStatus.Completed)
        {
            var detail = await _uow.Shipments.GetWithDetailsAsync(id);
            if (detail == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng"));

            var missing = ValidateShipmentCompletion(detail, await GetShipmentLinkedDocumentsAsync(id, detail));
            if (missing.Count > 0)
            {
                return BadRequest(ApiResponse<object>.Error(
                    "Chưa thể chốt sổ (Hoàn thành) vì lô hàng còn thiếu: " + string.Join("; ", missing)));
            }
        }

        entity.Status = newStatus;
        entity.UpdatedBy = User.Identity?.Name;
        await _uow.Shipments.UpdateAsync(entity);
        await _uow.SaveChangesAsync();
        return Ok(ApiResponse<ShipmentDto>.Ok(MapToDto(entity), "Cập nhật trạng thái thành công"));
    }

    [HttpPatch("{id}/require-co")]
    public async Task<IActionResult> ToggleRequireCO(Guid id, [FromBody] ToggleRequireCODto dto)
    {
        var entity = await _uow.Shipments.GetByIdAsync(id);
        if (entity == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng"));
        if (entity.Status == ShipmentStatus.Completed)
            return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể thay đổi tuỳ chọn C/O. Vui lòng mở khóa lô hàng trước khi sửa."));

        entity.RequireCO = dto.RequireCO;
        entity.UpdatedBy = User.Identity?.Name;
        await _uow.Shipments.UpdateAsync(entity);
        await _uow.SaveChangesAsync();
        return Ok(ApiResponse<ShipmentDto>.Ok(MapToDto(entity), dto.RequireCO ? "Đã bật yêu cầu C/O cho lô hàng" : "Đã tắt yêu cầu C/O cho lô hàng"));
    }

    private async Task<List<Document>> GetShipmentLinkedDocumentsAsync(Guid shipmentId, Shipment detail)
    {
        var invoiceIds = detail.Invoices.Where(i => !i.IsDeleted).Select(i => i.Id);
        var packingIds = detail.PackingLists.Where(p => !p.IsDeleted).Select(p => p.Id);
        var customsIds = detail.CustomsDeclarations.Where(c => !c.IsDeleted).Select(c => c.Id);
        var bookingIds = detail.Bookings.Where(b => !b.IsDeleted).Select(b => b.Id);
        var linkedEntityIds = invoiceIds.Concat(packingIds).Concat(customsIds).Concat(bookingIds).ToHashSet();

        return await _context.Documents
            .Where(d => !d.IsDeleted && (d.ShipmentId == shipmentId || (d.EntityId.HasValue && linkedEntityIds.Contains(d.EntityId.Value))))
            .ToListAsync();
    }

    private static List<string> ValidateShipmentCompletion(Shipment detail, List<Document> docs)
    {
        var missing = new List<string>();
        if (!detail.Items.Any(i => !i.IsDeleted))
            missing.Add("Hàng hóa (chưa có dòng hàng)");
        if (!detail.ExpectedDate.HasValue)
            missing.Add("Ngày dự kiến cập cảng (ETA)");

        var invoices = detail.Invoices.Where(i => !i.IsDeleted).ToList();
        var contracts = invoices.Where(i => i.Type == InvoiceType.SalesContract).ToList();
        var commercialInvoices = invoices.Where(i =>
            i.Type == InvoiceType.CommercialInvoice || i.Type == InvoiceType.ProformaInvoice).ToList();
        var packingListInvoices = invoices.Where(i => i.Type == InvoiceType.PackingList).ToList();
        var packingListEntities = detail.PackingLists.Where(p => !p.IsDeleted).ToList();
        var blInvoices = invoices.Where(i => i.Type == InvoiceType.BillOfLading).ToList();
        var bookings = detail.Bookings.Where(b => !b.IsDeleted && !string.IsNullOrWhiteSpace(b.BookingNumber)).ToList();
        var customs = detail.CustomsDeclarations.Where(c => !c.IsDeleted).ToList();

        bool HasMatchingDoc(IEnumerable<Guid> entityIds, IEnumerable<string?> docNumbers, params DocumentCategory[] categories)
        {
            var idSet = entityIds.ToHashSet();
            var numList = docNumbers
                .Where(n => !string.IsNullOrWhiteSpace(n))
                .Select(n => n!.Trim().ToLowerInvariant())
                .ToList();
            var catSet = categories.ToHashSet();

            return docs.Any(d =>
                (d.EntityId.HasValue && idSet.Contains(d.EntityId.Value))
                || (d.ShipmentId == detail.Id && catSet.Contains(d.Category))
                || (numList.Count > 0 && numList.Any(num =>
                    (d.FileName ?? string.Empty).ToLowerInvariant().Contains(num)
                    || (d.OriginalFileName ?? string.Empty).ToLowerInvariant().Contains(num)
                    || (d.Description ?? string.Empty).ToLowerInvariant().Contains(num))));
        }

        if (!contracts.Any())
            missing.Add("Chưa lập Hợp đồng ngoại thương (Sales Contract)");
        else if (!HasMatchingDoc(contracts.Select(c => c.Id), contracts.Select(c => c.InvoiceNumber), DocumentCategory.Contract))
            missing.Add("Hợp đồng ngoại thương thiếu file đính kèm");

        if (!commercialInvoices.Any())
            missing.Add("Chưa lập Invoice (Commercial/Proforma)");
        else if (!HasMatchingDoc(commercialInvoices.Select(c => c.Id), commercialInvoices.Select(c => c.InvoiceNumber), DocumentCategory.CommercialInvoice))
            missing.Add("Invoice thiếu file đính kèm");

        if (!packingListInvoices.Any() && !packingListEntities.Any())
            missing.Add("Chưa lập Packing List");
        else if (!HasMatchingDoc(
            packingListInvoices.Select(p => p.Id).Concat(packingListEntities.Select(p => p.Id)),
            packingListInvoices.Select(p => p.InvoiceNumber).Concat(packingListEntities.Select(p => p.PackingListNumber)),
            DocumentCategory.PackingList))
            missing.Add("Packing List thiếu file đính kèm");

        if (!blInvoices.Any())
            missing.Add("Chưa lập Vận đơn (B/L)");
        else if (!HasMatchingDoc(
            blInvoices.Select(b => b.Id).Concat(bookings.Select(b => b.Id)),
            blInvoices.Select(b => b.InvoiceNumber).Concat(bookings.Select(b => b.BookingNumber)),
            DocumentCategory.BillOfLading, DocumentCategory.BookingConfirmation))
            missing.Add("Vận đơn (B/L) thiếu file đính kèm");

        if (!customs.Any())
            missing.Add("Chưa lập Tờ khai Hải quan (TKHQ)");
        else if (!HasMatchingDoc(
            customs.Select(c => c.Id),
            customs.Select(c => c.DeclarationNumber),
            DocumentCategory.CustomsDeclaration))
            missing.Add("Tờ khai Hải quan thiếu file đính kèm");

        if (detail.RequireCO)
        {
            var hasCO = docs.Any(d => d.Category == DocumentCategory.CertificateOfOrigin);
            if (!hasCO)
                missing.Add("Chứng nhận xuất xứ (C/O) thiếu file đính kèm");
        }

        return missing;
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var entity = await _uow.Shipments.GetByIdAsync(id);
        if (entity == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng"));

        if (entity.Status == ShipmentStatus.Completed)
            return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể xóa. Vui lòng mở khóa (chuyển khỏi trạng thái Hoàn thành) trước khi xóa."));

        await _uow.Shipments.DeleteAsync(id);
        await _uow.SaveChangesAsync();
        return Ok(ApiResponse<object>.Ok(null!, "Xóa lô hàng thành công"));
    }

    [HttpGet("{id}/items")]
    public async Task<IActionResult> GetItems(Guid id)
    {
        var entity = await _uow.Shipments.GetWithDetailsAsync(id);
        if (entity == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng"));
        var items = entity.Items.OrderBy(i => i.SortOrder).ThenBy(i => i.CreatedAt).Select(MapItemToDto).ToList();
        return Ok(ApiResponse<List<ShipmentItemDto>>.Ok(items));
    }

    [HttpPost("{id}/items")]
    public async Task<IActionResult> UpsertItems(Guid id, [FromBody] UpsertShipmentItemsDto dto)
    {
        var entity = await _uow.Shipments.GetWithDetailsAsync(id);
        if (entity == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng"));

        if (entity.Status == ShipmentStatus.Completed)
            return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể thêm hoặc sửa hàng hóa. Vui lòng mở khóa lô hàng trước khi sửa."));

        // Remove old items
        _context.Set<ShipmentItem>().RemoveRange(entity.Items);

        // Add new items
        var newItems = new List<ShipmentItem>();
        var sortIdx = 0;
        foreach (var itemDto in dto.Items)
        {
            var item = new ShipmentItem
            {
                SortOrder = sortIdx++,
                ShipmentId = id,
                ProductId = itemDto.ProductId,
                Quantity = itemDto.Quantity,
                UnitPrice = itemDto.UnitPrice,
                TotalValue = (itemDto.Quantity ?? 0) * (itemDto.UnitPrice ?? 0),
                GrossWeight = itemDto.GrossWeight,
                NetWeight = itemDto.NetWeight,
                Packages = itemDto.Packages,
                Notes = itemDto.Notes,
                CreatedBy = User.Identity?.Name
            };
            newItems.Add(item);
            await _context.Set<ShipmentItem>().AddAsync(item);
        }

        // Keep shipment header totals in sync with actual line items
        entity.TotalQuantity = newItems.Sum(i => i.Quantity ?? 0);
        entity.TotalGrossWeight = newItems.Sum(i => i.GrossWeight ?? i.Quantity ?? 0);
        entity.TotalValue = newItems.Sum(i => i.TotalValue ?? 0);
        entity.UpdatedBy = User.Identity?.Name;
        entity.UpdatedAt = DateTime.UtcNow;

        await _uow.SaveChangesAsync();

        // Automatically sync updated Packages / UnitPrice / Items into ExportDocumentPack (if initialized)
        if (entity.Type == ShipmentType.Export)
        {
            var pack = await _context.ExportDocumentPacks
                .Include(p => p.Lots.OrderBy(l => l.LotOrder))
                    .ThenInclude(l => l.Cartons.OrderBy(c => c.SortOrder).ThenBy(c => c.CartonNo))
                .FirstOrDefaultAsync(p => p.ShipmentId == id);
            if (pack != null)
            {
                var reloadedShipment = await _context.Shipments
                    .Include(s => s.Items).ThenInclude(i => i.Product).ThenInclude(p => p.Specification)
                    .FirstOrDefaultAsync(s => s.Id == id);
                if (reloadedShipment != null)
                {
                    var (changed, _, _) = await ExportPacksController.ReconcilePackFromShipmentItemsAsync(
                        _context, _exportPackExcel, pack, reloadedShipment, User.Identity?.Name ?? "admin", forceSyncAll: true);
                    if (changed) await _context.SaveChangesAsync();
                }
            }
        }

        var updated = await _uow.Shipments.GetWithDetailsAsync(id);
        return Ok(ApiResponse<ShipmentDto>.Ok(MapToDto(updated!), "Cập nhật danh sách sản phẩm thành công"));
    }

    private static ShipmentDto MapToDto(Shipment s) => new()
    {
        Id = s.Id, ShipmentCode = s.ShipmentCode, Type = s.Type.ToString(),
        ExpectedDate = s.ExpectedDate, PortOfLoading = s.PortOfLoading,
        PortOfDischarge = s.PortOfDischarge, DeliveryTerm = s.DeliveryTerm?.ToString(),
        TotalQuantity = s.TotalQuantity, TotalGrossWeight = s.TotalGrossWeight,
        TotalValue = s.TotalValue, Currency = s.Currency, Status = s.Status.ToString(),
        RequireCO = s.RequireCO,
        Notes = s.Notes, SupplierName = s.Supplier?.CompanyName, CustomerName = s.Customer?.CompanyName,
        SupplierCode = s.Supplier?.TradeName ?? s.Supplier?.TaxCode,
        CustomerCode = s.Customer?.TaxCode,
        ContactPerson = s.Type == ShipmentType.Export ? s.Customer?.ContactPerson : s.Supplier?.ContactPerson,
        ContactPhone = s.Type == ShipmentType.Export ? s.Customer?.Phone : s.Supplier?.Phone,
        ContactEmail = s.Type == ShipmentType.Export ? s.Customer?.Email : s.Supplier?.Email,
        BLNumber = s.Invoices?.FirstOrDefault(inv => inv.Type == InvoiceType.BillOfLading)?.InvoiceNumber,
        SupplierId = s.SupplierId, CustomerId = s.CustomerId,
        ItemCount = s.Items?.Count ?? 0,
        InvoiceCount = s.Invoices?.Count(inv => inv.Type != InvoiceType.PackingList && inv.Type != InvoiceType.SalesContract && inv.Type != InvoiceType.BillOfLading) ?? 0,
        DocumentCount = s.Documents?.Count ?? 0, CreatedAt = s.CreatedAt,
        Items = s.Items?.OrderBy(i => i.SortOrder).ThenBy(i => i.CreatedAt).Select(MapItemToDto).ToList() ?? new(),
        Bookings = s.Bookings?.Select(b => new BookingDto
        {
            Id = b.Id, BookingNumber = b.BookingNumber, ETD = b.ETD, ETA = b.ETA,
            ShippingLine = b.ShippingLine, Vessel = b.Vessel, Voyage = b.Voyage, Notes = b.Notes
        }).ToList() ?? new(),
        Containers = s.Containers?.Select(c => new ContainerDto
        {
            Id = c.Id, ContainerNumber = c.ContainerNumber, SealNumber = c.SealNumber,
            ContainerType = c.ContainerType, PayloadWeight = c.PayloadWeight,
            TareWeight = c.TareWeight, Notes = c.Notes
        }).ToList() ?? new(),
        CustomsDeclarations = s.CustomsDeclarations?.Select(c => new CustomsDeclarationDto
        {
            Id = c.Id, DeclarationNumber = c.DeclarationNumber, DeclarationDate = c.DeclarationDate,
            DeclarationType = c.DeclarationType, CustomsBranch = c.CustomsBranch,
            Status = c.Status, Notes = c.Notes
        }).ToList() ?? new(),
        InvoiceNumbers = s.Invoices?
            .Where(inv => inv.Type != InvoiceType.PackingList && inv.Type != InvoiceType.SalesContract && inv.Type != InvoiceType.BillOfLading && !string.IsNullOrWhiteSpace(inv.InvoiceNumber))
            .Select(inv => inv.InvoiceNumber.Trim())
            .Distinct()
            .ToList() ?? new(),
        ProductNames = s.Items?.OrderBy(i => i.SortOrder).ThenBy(i => i.CreatedAt).Select(it => it.Product?.Name ?? it.Notes ?? "Sợi Polyester").Distinct().ToList() ?? new(),
        ContainerNumbers = s.Containers?.Select(c => c.ContainerNumber).Distinct().ToList() ?? new(),
        DeclarationNumbers = s.CustomsDeclarations?.Select(d => d.DeclarationNumber).Distinct().ToList() ?? new()
    };

    private static ShipmentItemDto MapItemToDto(ShipmentItem i) => new()
    {
        Id = i.Id,
        ProductId = i.ProductId,
        ProductName = i.Product?.Name,
        SKU = i.Product?.SKU,
        Unit = i.Product?.Unit,
        HSCode = i.Product?.HSCode,
        Origin = i.Product?.CountryOfOrigin,
        Quantity = i.Quantity,
        UnitPrice = i.UnitPrice,
        TotalValue = i.TotalValue,
        GrossWeight = i.GrossWeight,
        NetWeight = i.NetWeight,
        Packages = i.Packages,
        Notes = i.Notes
    };
}

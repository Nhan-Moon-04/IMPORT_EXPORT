using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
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

        var oldStatus = entity.Status;
        entity.Status = newStatus;
        entity.UpdatedBy = User.Identity?.Name;
        await _uow.Shipments.UpdateAsync(entity);
        await _uow.SaveChangesAsync();

        if (!dto.SkipTimelineLog && oldStatus != newStatus)
        {
            await AppendTimelineNoteInternalAsync(
                id,
                $"Đổi trạng thái: {GetStatusLabelVi(newStatus)}",
                isSystem: true,
                statusCode: newStatus.ToString(),
                milestoneDate: null,
                createdBy: User.Identity?.Name ?? "Hệ thống");
        }

        return Ok(ApiResponse<ShipmentDto>.Ok(MapToDto(entity), "Cập nhật trạng thái thành công"));
    }

    // ==================== TIMELINE NOTES & MILESTONE REMINDERS ====================

    private static readonly Regex FullDateRegex = new(
        @"(?<!\d)(0?[1-9]|[12][0-9]|3[01])[\/\-](0?[1-9]|1[0-2])[\/\-](20\d{2})(?!\d)",
        RegexOptions.Compiled);

    private static DateTime GetVietnamToday()
    {
        foreach (var id in new[] { "Asia/Ho_Chi_Minh", "SE Asia Standard Time" })
        {
            try { return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TimeZoneInfo.FindSystemTimeZoneById(id)).Date; }
            catch { }
        }
        return DateTime.UtcNow.AddHours(7).Date;
    }

    /// <summary>
    /// Extracts a strict dd/MM/yyyy or dd-MM-yyyy date from timeline text.
    /// Returns the date ONLY if it is strictly greater than today (Vietnam time) when recorded.
    /// </summary>
    public static DateTime? TryExtractFutureMilestoneDate(string? text, DateTime? referenceTodayVn = null)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        var today = (referenceTodayVn ?? GetVietnamToday()).Date;
        DateTime? best = null;
        foreach (Match m in FullDateRegex.Matches(text))
        {
            if (int.TryParse(m.Groups[1].Value, out var d) &&
                int.TryParse(m.Groups[2].Value, out var mo) &&
                int.TryParse(m.Groups[3].Value, out var y))
            {
                try
                {
                    var dt = new DateTime(y, mo, d);
                    if (dt > today && (!best.HasValue || dt < best.Value))
                    {
                        best = dt;
                    }
                }
                catch { }
            }
        }
        return best;
    }

    private static string GetStatusLabelVi(ShipmentStatus status) => status switch
    {
        ShipmentStatus.Draft => "Bản nháp",
        ShipmentStatus.PreparingDocuments => "Chuẩn bị chứng từ",
        ShipmentStatus.BookingRequested => "Yêu cầu Booking",
        ShipmentStatus.BookingConfirmed => "Đã xác nhận Booking",
        ShipmentStatus.InTransit => "Đang vận chuyển",
        ShipmentStatus.Arrived => "Đã cập cảng",
        ShipmentStatus.CustomsProcessing => "Đang làm thủ tục HQ",
        ShipmentStatus.CustomsCleared => "Đã thông quan",
        ShipmentStatus.Completed => "Đã hoàn thành",
        ShipmentStatus.Cancelled => "Đã hủy",
        ShipmentStatus.PendingPayment => "Chờ thanh toán",
        ShipmentStatus.Paid30 => "Đã thanh toán 30%",
        ShipmentStatus.Paid70 => "Đã thanh toán 70%",
        ShipmentStatus.PendingImport => "Chờ nhập hàng",
        _ => status.ToString()
    };

    private async Task<Guid> AppendTimelineNoteInternalAsync(
        Guid shipmentId, string text, bool isSystem, string? statusCode, DateTime? milestoneDate, string createdBy)
    {
        var conn = (NpgsqlConnection)_context.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();

        var noteId = Guid.NewGuid();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            INSERT INTO shipment_timeline_notes
                (id, shipment_id, text, is_system, status_code, milestone_date, created_by, created_at, is_edited)
            VALUES
                (@id, @sid, @txt, @sys, @st, @ms, @by, NOW(), false);";
        cmd.Parameters.AddWithValue("id", noteId);
        cmd.Parameters.AddWithValue("sid", shipmentId);
        cmd.Parameters.AddWithValue("txt", text.Length > 1000 ? text[..1000] : text);
        cmd.Parameters.AddWithValue("sys", isSystem);
        cmd.Parameters.AddWithValue("st", (object?)statusCode ?? DBNull.Value);
        cmd.Parameters.AddWithValue("ms", milestoneDate.HasValue ? milestoneDate.Value.Date : (object)DBNull.Value);
        cmd.Parameters.AddWithValue("by", string.IsNullOrWhiteSpace(createdBy) ? "admin" : createdBy);
        await cmd.ExecuteNonQueryAsync();
        return noteId;
    }

    [HttpGet("timeline/latest")]
    public async Task<IActionResult> GetLatestTimelineMap(CancellationToken ct)
    {
        var conn = (NpgsqlConnection)_context.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

        var map = new Dictionary<string, object>();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            SELECT DISTINCT ON (shipment_id)
                shipment_id, id, text, is_system, status_code, milestone_date, created_by, created_at, is_edited
            FROM shipment_timeline_notes
            ORDER BY shipment_id, created_at DESC;";
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            var sid = r.GetGuid(0).ToString();
            map[sid] = new
            {
                id = r.GetGuid(1).ToString(),
                text = r.GetString(2),
                isSystem = r.GetBoolean(3),
                statusCode = r.IsDBNull(4) ? null : r.GetString(4),
                milestoneDate = r.IsDBNull(5) ? null : r.GetDateTime(5).ToString("yyyy-MM-dd"),
                by = r.IsDBNull(6) ? "admin" : r.GetString(6),
                createdAt = r.GetDateTime(7),
                edited = r.GetBoolean(8)
            };
        }
        return Ok(ApiResponse<object>.Ok(map));
    }

    [HttpGet("{id}/timeline")]
    public async Task<IActionResult> GetTimeline(Guid id, CancellationToken ct)
    {
        var conn = (NpgsqlConnection)_context.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

        var list = new List<object>();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            SELECT id, text, is_system, status_code, milestone_date, created_by, created_at, is_edited
            FROM shipment_timeline_notes
            WHERE shipment_id = @sid
            ORDER BY created_at ASC;";
        cmd.Parameters.AddWithValue("sid", id);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            var createdAt = r.GetDateTime(6);
            list.Add(new
            {
                id = r.GetGuid(0).ToString(),
                text = r.GetString(1),
                isSystem = r.GetBoolean(2),
                statusCode = r.IsDBNull(3) ? null : r.GetString(3),
                milestoneDate = r.IsDBNull(4) ? null : r.GetDateTime(4).ToString("yyyy-MM-dd"),
                by = r.IsDBNull(5) ? "admin" : r.GetString(5),
                createdAt,
                edited = r.GetBoolean(7)
            });
        }
        return Ok(ApiResponse<object>.Ok(list));
    }

    [HttpPost("{id}/timeline")]
    public async Task<IActionResult> AddTimelineNote(Guid id, [FromBody] ShipmentTimelineNoteDto dto, CancellationToken ct)
    {
        var text = (dto?.Text ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(text))
            return BadRequest(ApiResponse<object>.Error("Nội dung ghi chú tiến độ không được để trống."));

        var exists = await _context.Shipments.AsNoTracking().AnyAsync(s => s.Id == id, ct);
        if (!exists) return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng."));

        var isSystem = dto?.IsSystem ?? false;
        var milestone = isSystem ? null : TryExtractFutureMilestoneDate(text);
        var by = User.Identity?.Name ?? "admin";
        var noteId = await AppendTimelineNoteInternalAsync(id, text, isSystem, dto?.StatusCode, milestone, by);

        return Ok(ApiResponse<object>.Ok(new
        {
            id = noteId.ToString(),
            text,
            isSystem,
            statusCode = dto?.StatusCode,
            milestoneDate = milestone?.ToString("yyyy-MM-dd"),
            by,
            createdAt = DateTime.UtcNow,
            edited = false
        }, "Đã lưu ghi chú tiến độ."));
    }

    [HttpPut("{id}/timeline/{noteId}")]
    public async Task<IActionResult> UpdateTimelineNote(Guid id, Guid noteId, [FromBody] ShipmentTimelineNoteDto dto, CancellationToken ct)
    {
        var text = (dto?.Text ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(text))
            return BadRequest(ApiResponse<object>.Error("Nội dung ghi chú không được để trống."));

        var milestone = TryExtractFutureMilestoneDate(text);
        var conn = (NpgsqlConnection)_context.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            UPDATE shipment_timeline_notes
            SET text = @txt, milestone_date = @ms, is_edited = true, updated_at = NOW()
            WHERE id = @nid AND shipment_id = @sid AND is_system = false;";
        cmd.Parameters.AddWithValue("txt", text.Length > 1000 ? text[..1000] : text);
        cmd.Parameters.AddWithValue("ms", milestone.HasValue ? milestone.Value.Date : (object)DBNull.Value);
        cmd.Parameters.AddWithValue("nid", noteId);
        cmd.Parameters.AddWithValue("sid", id);
        var affected = await cmd.ExecuteNonQueryAsync(ct);
        if (affected == 0) return NotFound(ApiResponse<object>.Error("Không tìm thấy ghi chú để sửa (ghi chú hệ thống không thể sửa)."));

        return Ok(ApiResponse<object>.Ok(new
        {
            id = noteId.ToString(),
            text,
            milestoneDate = milestone?.ToString("yyyy-MM-dd"),
            edited = true
        }, "Đã cập nhật ghi chú."));
    }

    [HttpDelete("{id}/timeline/{noteId}")]
    public async Task<IActionResult> DeleteTimelineNote(Guid id, Guid noteId, CancellationToken ct)
    {
        var conn = (NpgsqlConnection)_context.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "DELETE FROM shipment_timeline_notes WHERE id = @nid AND shipment_id = @sid;";
        cmd.Parameters.AddWithValue("nid", noteId);
        cmd.Parameters.AddWithValue("sid", id);
        await cmd.ExecuteNonQueryAsync(ct);
        return Ok(ApiResponse<object>.Ok(new { deleted = true }, "Đã xóa ghi chú."));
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

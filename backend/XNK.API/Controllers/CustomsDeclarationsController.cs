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
public class CustomsDeclarationsController : ControllerBase
{
    private readonly IUnitOfWork _uow;
    private readonly AppDbContext _db;
    private readonly ILogger<CustomsDeclarationsController> _logger;

    public CustomsDeclarationsController(IUnitOfWork uow, AppDbContext db, ILogger<CustomsDeclarationsController> logger)
    {
        _uow = uow;
        _db = db;
        _logger = logger;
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

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] string? search, [FromQuery] Guid? shipmentId, [FromQuery] int page = 1, [FromQuery] int pageSize = 20)
    {
        var result = await _uow.CustomsDeclarations.GetPagedAsync(search, shipmentId, page, pageSize);
        var dto = new PagedResultDto<CustomsDeclarationDto>
        {
            Items = result.Items.Select(c => new CustomsDeclarationDto
            {
                Id = c.Id,
                DeclarationNumber = c.DeclarationNumber,
                DeclarationDate = c.DeclarationDate,
                DeclarationType = c.DeclarationType,
                CustomsBranch = c.CustomsBranch,
                Status = c.Status,
                Notes = c.Notes,
                ShipmentId = c.ShipmentId,
                ShipmentCode = c.Shipment?.ShipmentCode,
                CreatedAt = c.CreatedAt
            }).ToList(),
            TotalCount = result.TotalCount,
            Page = result.Page,
            PageSize = result.PageSize
        };
        return Ok(ApiResponse<PagedResultDto<CustomsDeclarationDto>>.Ok(dto));
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(Guid id)
    {
        var entity = await _uow.CustomsDeclarations.GetByIdAsync(id);
        if (entity == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy tờ khai"));

        var dto = new CustomsDeclarationDto
        {
            Id = entity.Id,
            DeclarationNumber = entity.DeclarationNumber,
            DeclarationDate = entity.DeclarationDate,
            DeclarationType = entity.DeclarationType,
            CustomsBranch = entity.CustomsBranch,
            Status = entity.Status,
            Notes = entity.Notes,
            ShipmentId = entity.ShipmentId,
            CreatedAt = entity.CreatedAt
        };
        return Ok(ApiResponse<CustomsDeclarationDto>.Ok(dto));
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateCustomsDeclarationDto dto)
    {
        var declNumber = (dto.DeclarationNumber ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(declNumber))
            return BadRequest(ApiResponse<object>.Error("Vui lòng nhập số tờ khai"));
        if (declNumber.Length > 50) declNumber = declNumber[..50];

        var linkedShipment = await _db.Shipments.FirstOrDefaultAsync(s => s.Id == dto.ShipmentId && !s.IsDeleted);
        if (linkedShipment == null)
            return BadRequest(ApiResponse<object>.Error("Lô hàng liên kết không tồn tại"));
        if (linkedShipment.Status == ShipmentStatus.Completed)
            return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể thêm tờ khai hải quan. Vui lòng mở khóa lô hàng trước khi thay đổi."));

        if (await _uow.CustomsDeclarations.DeclarationNumberExistsAsync(declNumber))
            return BadRequest(ApiResponse<object>.Error($"Số tờ khai \"{declNumber}\" đã tồn tại"));

        // Release unique index if a soft-deleted record holds the same declaration number
        var deletedDuplicates = await _db.CustomsDeclarations
            .IgnoreQueryFilters()
            .Where(x => x.IsDeleted && x.DeclarationNumber == declNumber)
            .ToListAsync();
        foreach (var old in deletedDuplicates)
        {
            var suffix = $"_DEL_{old.Id.ToString()[..8]}";
            var maxBase = Math.Max(0, 50 - suffix.Length);
            var prefix = old.DeclarationNumber.Length > maxBase ? old.DeclarationNumber[..maxBase] : old.DeclarationNumber;
            old.DeclarationNumber = prefix + suffix;
        }

        var declType = string.IsNullOrWhiteSpace(dto.DeclarationType) ? null : dto.DeclarationType.Trim();
        if (declType != null && declType.Length > 50) declType = declType[..50];

        var branch = string.IsNullOrWhiteSpace(dto.CustomsBranch) ? null : dto.CustomsBranch.Trim();
        if (branch != null && branch.Length > 200) branch = branch[..200];

        var notes = dto.Notes;
        if (notes != null && notes.Length > 4000) notes = notes[..4000];

        var entity = new CustomsDeclaration
        {
            DeclarationNumber = declNumber,
            DeclarationDate = ToUtcDate(dto.DeclarationDate),
            DeclarationType = declType,
            CustomsBranch = branch,
            Status = dto.Status,
            Notes = notes,
            ShipmentId = dto.ShipmentId,
            CreatedBy = User.Identity?.Name
        };

        try
        {
            await _uow.CustomsDeclarations.AddAsync(entity);
            await _uow.SaveChangesAsync();
        }
        catch (DbUpdateException ex)
        {
            _logger.LogError(ex, "Database error while creating customs declaration {DeclarationNumber}", declNumber);
            return BadRequest(ApiResponse<object>.Error("Không thể lưu tờ khai hải quan. Vui lòng kiểm tra dữ liệu và thử lại."));
        }

        return CreatedAtAction(nameof(GetById), new { id = entity.Id }, ApiResponse<CustomsDeclarationDto>.Ok(new CustomsDeclarationDto { Id = entity.Id }, "Tạo tờ khai thành công"));
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] CreateCustomsDeclarationDto dto)
    {
        var entity = await _uow.CustomsDeclarations.GetByIdAsync(id);
        if (entity == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy tờ khai"));

        var linkedShipment = await _db.Shipments.FirstOrDefaultAsync(s => s.Id == entity.ShipmentId && !s.IsDeleted);
        if (linkedShipment?.Status == ShipmentStatus.Completed)
            return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể chỉnh sửa tờ khai. Vui lòng mở khóa lô hàng trước khi sửa."));

        if (dto.ShipmentId != entity.ShipmentId)
        {
            var targetShipment = await _db.Shipments.FirstOrDefaultAsync(s => s.Id == dto.ShipmentId && !s.IsDeleted);
            if (targetShipment == null)
                return BadRequest(ApiResponse<object>.Error("Lô hàng đích liên kết không tồn tại"));
            if (targetShipment.Status == ShipmentStatus.Completed)
                return BadRequest(ApiResponse<object>.Error("Lô hàng đích đã hoàn thành (đã chốt sổ), không thể gắn tờ khai vào lô hàng này. Vui lòng mở khóa lô hàng trước."));
        }

        var declNumber = (dto.DeclarationNumber ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(declNumber))
            return BadRequest(ApiResponse<object>.Error("Vui lòng nhập số tờ khai"));
        if (declNumber.Length > 50) declNumber = declNumber[..50];

        if (await _uow.CustomsDeclarations.DeclarationNumberExistsAsync(declNumber, id))
            return BadRequest(ApiResponse<object>.Error($"Số tờ khai \"{declNumber}\" đã tồn tại"));

        var deletedDuplicates = await _db.CustomsDeclarations
            .IgnoreQueryFilters()
            .Where(x => x.IsDeleted && x.Id != id && x.DeclarationNumber == declNumber)
            .ToListAsync();
        foreach (var old in deletedDuplicates)
        {
            var suffix = $"_DEL_{old.Id.ToString()[..8]}";
            var maxBase = Math.Max(0, 50 - suffix.Length);
            var prefix = old.DeclarationNumber.Length > maxBase ? old.DeclarationNumber[..maxBase] : old.DeclarationNumber;
            old.DeclarationNumber = prefix + suffix;
        }

        var declType = string.IsNullOrWhiteSpace(dto.DeclarationType) ? null : dto.DeclarationType.Trim();
        if (declType != null && declType.Length > 50) declType = declType[..50];

        var branch = string.IsNullOrWhiteSpace(dto.CustomsBranch) ? null : dto.CustomsBranch.Trim();
        if (branch != null && branch.Length > 200) branch = branch[..200];

        var notes = dto.Notes;
        if (notes != null && notes.Length > 4000) notes = notes[..4000];

        entity.DeclarationNumber = declNumber;
        entity.DeclarationDate = ToUtcDate(dto.DeclarationDate);
        entity.DeclarationType = declType;
        entity.CustomsBranch = branch;
        entity.Status = dto.Status;
        entity.Notes = notes;
        entity.ShipmentId = dto.ShipmentId;
        entity.UpdatedBy = User.Identity?.Name;

        try
        {
            await _uow.CustomsDeclarations.UpdateAsync(entity);
            await _uow.SaveChangesAsync();
        }
        catch (DbUpdateException ex)
        {
            _logger.LogError(ex, "Database error while updating customs declaration {Id}", id);
            return BadRequest(ApiResponse<object>.Error("Không thể cập nhật tờ khai hải quan. Vui lòng kiểm tra dữ liệu và thử lại."));
        }

        return Ok(ApiResponse<object>.Ok(null!, "Cập nhật tờ khai thành công"));
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var entity = await _uow.CustomsDeclarations.GetByIdAsync(id);
        if (entity == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy tờ khai"));

        var linkedShipment = await _db.Shipments.FirstOrDefaultAsync(s => s.Id == entity.ShipmentId && !s.IsDeleted);
        if (linkedShipment?.Status == ShipmentStatus.Completed)
            return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể xóa tờ khai. Vui lòng mở khóa lô hàng trước khi xóa."));

        await _uow.CustomsDeclarations.DeleteAsync(id);
        await _uow.SaveChangesAsync();

        return Ok(ApiResponse<object>.Ok(null!, "Xóa tờ khai thành công"));
    }
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using XNK.Core.DTOs;
using XNK.Core.Entities;
using XNK.Infrastructure.Data;

namespace XNK.API.Controllers;

[ApiController]
[Route("api/company-profiles")]
[Authorize]
public class CompanyProfilesController : ControllerBase
{
    private readonly AppDbContext _context;

    public CompanyProfilesController(AppDbContext context)
    {
        _context = context;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var items = await _context.CompanyProfiles
            .OrderByDescending(c => c.IsDefault)
            .ThenBy(c => c.CompanyName)
            .ToListAsync();
        return Ok(ApiResponse<List<CompanyProfileDto>>.Ok(items.Select(MapToDto).ToList()));
    }

    [HttpGet("default")]
    public async Task<IActionResult> GetDefault()
    {
        var item = await _context.CompanyProfiles
            .OrderByDescending(c => c.IsDefault)
            .ThenBy(c => c.CreatedAt)
            .FirstOrDefaultAsync();
        if (item == null) return NotFound(ApiResponse<object>.Error("Chưa cấu hình thông tin Công ty Bên A"));
        return Ok(ApiResponse<CompanyProfileDto>.Ok(MapToDto(item)));
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(Guid id)
    {
        var item = await _context.CompanyProfiles.FirstOrDefaultAsync(c => c.Id == id);
        if (item == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy hồ sơ công ty"));
        return Ok(ApiResponse<CompanyProfileDto>.Ok(MapToDto(item)));
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] UpsertCompanyProfileDto dto)
    {
        var hasAny = await _context.CompanyProfiles.AnyAsync();
        var makeDefault = dto.IsDefault || !hasAny;

        if (makeDefault)
        {
            var prevDefaults = await _context.CompanyProfiles.Where(c => c.IsDefault).ToListAsync();
            foreach (var p in prevDefaults) p.IsDefault = false;
        }

        var entity = new CompanyProfile
        {
            CompanyName = dto.CompanyName.Trim(),
            CompanyNameCn = dto.CompanyNameCn?.Trim(),
            CompanyNameVi = dto.CompanyNameVi?.Trim(),
            TaxCode = dto.TaxCode?.Trim(),
            AddressLine1 = dto.AddressLine1?.Trim(),
            AddressLine2 = dto.AddressLine2?.Trim(),
            ShortAddress = dto.ShortAddress?.Trim(),
            Tel = dto.Tel?.Trim(),
            Fax = dto.Fax?.Trim(),
            Email = dto.Email?.Trim(),
            BankAccount = dto.BankAccount?.Trim(),
            BankName = dto.BankName?.Trim(),
            BankAddress = dto.BankAddress?.Trim(),
            SwiftCode = dto.SwiftCode?.Trim(),
            Representative = dto.Representative?.Trim(),
            RepresentativeTitle = dto.RepresentativeTitle?.Trim(),
            DefaultMarksPrefix = string.IsNullOrWhiteSpace(dto.DefaultMarksPrefix) ? "H.L" : dto.DefaultMarksPrefix.Trim(),
            DefaultPortOfLoading = dto.DefaultPortOfLoading?.Trim(),
            IsDefault = makeDefault,
            Notes = dto.Notes?.Trim(),
            CreatedBy = User.Identity?.Name ?? "admin",
            CreatedAt = DateTime.UtcNow
        };

        await _context.CompanyProfiles.AddAsync(entity);
        await _context.SaveChangesAsync();

        return CreatedAtAction(nameof(GetById), new { id = entity.Id },
            ApiResponse<CompanyProfileDto>.Ok(MapToDto(entity), "Đã tạo hồ sơ Công ty Bên A thành công"));
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpsertCompanyProfileDto dto)
    {
        var entity = await _context.CompanyProfiles.FirstOrDefaultAsync(c => c.Id == id);
        if (entity == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy hồ sơ công ty"));

        if (dto.IsDefault && !entity.IsDefault)
        {
            var prevDefaults = await _context.CompanyProfiles.Where(c => c.IsDefault && c.Id != id).ToListAsync();
            foreach (var p in prevDefaults) p.IsDefault = false;
        }

        entity.CompanyName = dto.CompanyName.Trim();
        entity.CompanyNameCn = dto.CompanyNameCn?.Trim();
        entity.CompanyNameVi = dto.CompanyNameVi?.Trim();
        entity.TaxCode = dto.TaxCode?.Trim();
        entity.AddressLine1 = dto.AddressLine1?.Trim();
        entity.AddressLine2 = dto.AddressLine2?.Trim();
        entity.ShortAddress = dto.ShortAddress?.Trim();
        entity.Tel = dto.Tel?.Trim();
        entity.Fax = dto.Fax?.Trim();
        entity.Email = dto.Email?.Trim();
        entity.BankAccount = dto.BankAccount?.Trim();
        entity.BankName = dto.BankName?.Trim();
        entity.BankAddress = dto.BankAddress?.Trim();
        entity.SwiftCode = dto.SwiftCode?.Trim();
        entity.Representative = dto.Representative?.Trim();
        entity.RepresentativeTitle = dto.RepresentativeTitle?.Trim();
        entity.DefaultMarksPrefix = string.IsNullOrWhiteSpace(dto.DefaultMarksPrefix) ? "H.L" : dto.DefaultMarksPrefix.Trim();
        entity.DefaultPortOfLoading = dto.DefaultPortOfLoading?.Trim();
        entity.IsDefault = dto.IsDefault || entity.IsDefault;
        entity.Notes = dto.Notes?.Trim();
        entity.UpdatedBy = User.Identity?.Name ?? "admin";
        entity.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();
        return Ok(ApiResponse<CompanyProfileDto>.Ok(MapToDto(entity), "Đã cập nhật thông tin Công ty Bên A"));
    }

    [HttpPatch("{id}/set-default")]
    public async Task<IActionResult> SetDefault(Guid id)
    {
        var entity = await _context.CompanyProfiles.FirstOrDefaultAsync(c => c.Id == id);
        if (entity == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy hồ sơ công ty"));

        var all = await _context.CompanyProfiles.ToListAsync();
        foreach (var item in all)
        {
            item.IsDefault = item.Id == id;
            item.UpdatedAt = DateTime.UtcNow;
        }
        await _context.SaveChangesAsync();
        return Ok(ApiResponse<CompanyProfileDto>.Ok(MapToDto(entity), $"Đã đặt '{entity.CompanyName}' làm hồ sơ Bên A mặc định"));
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var all = await _context.CompanyProfiles.ToListAsync();
        var entity = all.FirstOrDefault(c => c.Id == id);
        if (entity == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy hồ sơ công ty"));
        if (all.Count <= 1)
            return BadRequest(ApiResponse<object>.Error("Không thể xóa hồ sơ Công ty Bên A duy nhất trong hệ thống."));

        entity.IsDeleted = true;
        entity.IsDefault = false;
        entity.UpdatedBy = User.Identity?.Name ?? "admin";
        entity.UpdatedAt = DateTime.UtcNow;

        var remaining = all.FirstOrDefault(c => c.Id != id && !c.IsDeleted);
        if (remaining != null && !all.Any(c => c.Id != id && !c.IsDeleted && c.IsDefault))
        {
            remaining.IsDefault = true;
        }

        await _context.SaveChangesAsync();
        return Ok(ApiResponse<object>.Ok(null!, "Đã xóa hồ sơ công ty"));
    }

    internal static CompanyProfileDto MapToDto(CompanyProfile c) => new()
    {
        Id = c.Id,
        CompanyName = c.CompanyName,
        CompanyNameCn = c.CompanyNameCn,
        CompanyNameVi = c.CompanyNameVi,
        TaxCode = c.TaxCode,
        AddressLine1 = c.AddressLine1,
        AddressLine2 = c.AddressLine2,
        ShortAddress = c.ShortAddress,
        Tel = c.Tel,
        Fax = c.Fax,
        Email = c.Email,
        BankAccount = c.BankAccount,
        BankName = c.BankName,
        BankAddress = c.BankAddress,
        SwiftCode = c.SwiftCode,
        Representative = c.Representative,
        RepresentativeTitle = c.RepresentativeTitle,
        DefaultMarksPrefix = c.DefaultMarksPrefix,
        DefaultPortOfLoading = c.DefaultPortOfLoading,
        IsDefault = c.IsDefault,
        Notes = c.Notes,
        CreatedAt = c.CreatedAt,
        UpdatedAt = c.UpdatedAt
    };
}

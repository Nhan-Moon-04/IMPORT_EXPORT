using Microsoft.EntityFrameworkCore;
using XNK.Core.DTOs;
using XNK.Core.Entities;
using XNK.Core.Interfaces;
using XNK.Infrastructure.Data;

namespace XNK.Infrastructure.Repositories;

public class CustomsDeclarationRepository : GenericRepository<CustomsDeclaration>, ICustomsDeclarationRepository
{
    public CustomsDeclarationRepository(AppDbContext context) : base(context) { }

    public async Task<PagedResultDto<CustomsDeclaration>> GetPagedAsync(string? search, Guid? shipmentId, int page, int pageSize)
    {
        (page, pageSize) = RepoQueryHelpers.ClampPaging(page, pageSize);
        var baseQuery = _dbSet.AsNoTracking().AsQueryable();

        if (shipmentId.HasValue)
        {
            baseQuery = baseQuery.Where(x => x.ShipmentId == shipmentId.Value);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pat = RepoQueryHelpers.BuildILikePattern(search);
            baseQuery = baseQuery.Where(x => EF.Functions.ILike(x.DeclarationNumber, pat) ||
                                             (x.Shipment.ShipmentCode != null && EF.Functions.ILike(x.Shipment.ShipmentCode, pat)));
        }

        var total = await baseQuery.CountAsync();
        var items = await baseQuery
                               .Include(x => x.Shipment)
                               .OrderByDescending(x => x.CreatedAt)
                               .Skip((page - 1) * pageSize)
                               .Take(pageSize)
                               .ToListAsync();

        return new PagedResultDto<CustomsDeclaration>
        {
            Items = items,
            TotalCount = total,
            Page = page,
            PageSize = pageSize
        };
    }

    public async Task<bool> DeclarationNumberExistsAsync(string number, Guid? excludeId = null)
    {
        var query = _dbSet.Where(x => x.DeclarationNumber == number);
        if (excludeId.HasValue)
        {
            query = query.Where(x => x.Id != excludeId.Value);
        }
        return await query.AnyAsync();
    }
}

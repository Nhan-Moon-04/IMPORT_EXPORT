using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using XNK.Core.DTOs;
using XNK.Core.Enums;
using XNK.Infrastructure.Data;

namespace XNK.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class DashboardController : ControllerBase
{
    private readonly AppDbContext _db;

    public DashboardController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> GetDashboard()
    {
        var now = DateTime.UtcNow;

        // Project only lightweight scalar columns (zero entity tracking & zero heavy child joins)
        var shipments = await _db.Shipments
            .AsNoTracking()
            .Select(s => new
            {
                s.Id,
                s.ShipmentCode,
                s.Type,
                s.Status,
                s.TotalValue,
                PartnerName = s.Supplier != null
                    ? s.Supplier.CompanyName
                    : (s.Customer != null ? s.Customer.CompanyName : null),
                s.CreatedAt
            })
            .ToListAsync();

        var totalProducts = await _db.Products.AsNoTracking().CountAsync();
        var totalSuppliers = await _db.Suppliers.AsNoTracking().CountAsync();
        var totalCustomers = await _db.Customers.AsNoTracking().CountAsync();

        var dashboard = new DashboardDto
        {
            TotalImportShipments = shipments.Count(s => s.Type == ShipmentType.Import),
            TotalExportShipments = shipments.Count(s => s.Type == ShipmentType.Export),
            TotalImportValue = shipments.Where(s => s.Type == ShipmentType.Import).Sum(s => s.TotalValue ?? 0),
            TotalExportValue = shipments.Where(s => s.Type == ShipmentType.Export).Sum(s => s.TotalValue ?? 0),
            TotalProducts = totalProducts,
            TotalSuppliers = totalSuppliers,
            TotalCustomers = totalCustomers,
            PendingShipments = shipments.Count(s => s.Status != ShipmentStatus.Completed && s.Status != ShipmentStatus.Cancelled),
            MissingDocuments = 0,
            RecentShipments = shipments
                .OrderByDescending(s => s.CreatedAt)
                .Take(10)
                .Select(s => new RecentShipmentDto
                {
                    Id = s.Id,
                    ShipmentCode = s.ShipmentCode,
                    Type = s.Type.ToString(),
                    Status = s.Status.ToString(),
                    TotalValue = s.TotalValue,
                    PartnerName = s.PartnerName,
                    CreatedAt = s.CreatedAt
                })
                .ToList(),
            MonthlyImportValues = shipments
                .Where(s => s.Type == ShipmentType.Import && s.CreatedAt.Year == now.Year)
                .GroupBy(s => s.CreatedAt.Month)
                .OrderBy(g => g.Key)
                .Select(g => new MonthlyValueDto
                {
                    Year = now.Year,
                    Month = g.Key,
                    Value = g.Sum(s => s.TotalValue ?? 0),
                    Count = g.Count()
                })
                .ToList(),
            MonthlyExportValues = shipments
                .Where(s => s.Type == ShipmentType.Export && s.CreatedAt.Year == now.Year)
                .GroupBy(s => s.CreatedAt.Month)
                .OrderBy(g => g.Key)
                .Select(g => new MonthlyValueDto
                {
                    Year = now.Year,
                    Month = g.Key,
                    Value = g.Sum(s => s.TotalValue ?? 0),
                    Count = g.Count()
                })
                .ToList()
        };

        return Ok(ApiResponse<DashboardDto>.Ok(dashboard));
    }
}

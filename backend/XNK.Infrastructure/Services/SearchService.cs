using Microsoft.EntityFrameworkCore;
using XNK.Core.DTOs;
using XNK.Core.Interfaces;
using XNK.Infrastructure.Data;

namespace XNK.Infrastructure.Services;

public class SearchService : ISearchService
{
    private readonly AppDbContext _db;

    public SearchService(AppDbContext db)
    {
        _db = db;
    }

    private static string BuildILikePattern(string raw)
    {
        var escaped = raw.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
        return $"%{escaped}%";
    }

    public async Task<List<SearchResultDto>> SearchAsync(SearchQueryDto query)
    {
        var results = new List<SearchResultDto>();
        var keyword = query.Keyword?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(keyword)) return results;

        var pattern = BuildILikePattern(keyword);
        var entityType = query.EntityType?.Trim().ToLowerInvariant();

        // 1. Products (AsNoTracking + ILike uses pg_trgm GIN indexes)
        if (string.IsNullOrEmpty(entityType) || entityType == "all" || entityType == "product" || entityType == "products")
        {
            var products = await _db.Products
                .AsNoTracking()
                .Where(p => EF.Functions.ILike(p.SKU, pattern) ||
                            EF.Functions.ILike(p.Name, pattern) ||
                            (p.NameEn != null && EF.Functions.ILike(p.NameEn, pattern)) ||
                            (p.NameVi != null && EF.Functions.ILike(p.NameVi, pattern)) ||
                            (p.ProductGroup != null && EF.Functions.ILike(p.ProductGroup, pattern)) ||
                            (p.HSCode != null && EF.Functions.ILike(p.HSCode, pattern)))
                .OrderByDescending(p => p.CreatedAt)
                .Take(15)
                .Select(p => new SearchResultDto
                {
                    EntityType = "Product",
                    Id = p.Id,
                    Title = $"{p.SKU} - {p.Name}",
                    SubTitle = p.ProductGroup ?? p.HSCode,
                    Description = p.Description ?? p.Composition,
                    Date = p.CreatedAt
                })
                .ToListAsync();
            results.AddRange(products);
        }

        // 2. Shipments
        if (string.IsNullOrEmpty(entityType) || entityType == "all" || entityType == "shipment" || entityType == "shipments")
        {
            var shipments = await _db.Shipments
                .AsNoTracking()
                .Where(s => EF.Functions.ILike(s.ShipmentCode, pattern) ||
                            (s.PortOfLoading != null && EF.Functions.ILike(s.PortOfLoading, pattern)) ||
                            (s.PortOfDischarge != null && EF.Functions.ILike(s.PortOfDischarge, pattern)) ||
                            (s.Supplier != null && EF.Functions.ILike(s.Supplier.CompanyName, pattern)) ||
                            (s.Customer != null && EF.Functions.ILike(s.Customer.CompanyName, pattern)))
                .OrderByDescending(s => s.CreatedAt)
                .Take(15)
                .Select(s => new SearchResultDto
                {
                    EntityType = "Shipment",
                    Id = s.Id,
                    Title = s.ShipmentCode,
                    SubTitle = $"{s.Type} | {s.Status} | {s.TotalValue} {s.Currency}",
                    Description = $"{s.PortOfLoading} -> {s.PortOfDischarge} ({(s.Supplier != null ? s.Supplier.CompanyName : s.Customer != null ? s.Customer.CompanyName : "")})",
                    Date = s.ExpectedDate ?? s.CreatedAt
                })
                .ToListAsync();
            results.AddRange(shipments);
        }

        // 3. Suppliers
        if (string.IsNullOrEmpty(entityType) || entityType == "all" || entityType == "supplier" || entityType == "suppliers")
        {
            var suppliers = await _db.Suppliers
                .AsNoTracking()
                .Where(s => EF.Functions.ILike(s.CompanyName, pattern) ||
                            (s.TradeName != null && EF.Functions.ILike(s.TradeName, pattern)) ||
                            (s.TaxCode != null && EF.Functions.ILike(s.TaxCode, pattern)) ||
                            (s.Country != null && EF.Functions.ILike(s.Country, pattern)) ||
                            (s.ContactPerson != null && EF.Functions.ILike(s.ContactPerson, pattern)))
                .OrderByDescending(s => s.CreatedAt)
                .Take(15)
                .Select(s => new SearchResultDto
                {
                    EntityType = "Supplier",
                    Id = s.Id,
                    Title = s.CompanyName,
                    SubTitle = $"{s.Country} | MST: {s.TaxCode}",
                    Description = $"Liên hệ: {s.ContactPerson} - {s.Phone ?? s.Email}",
                    Date = s.CreatedAt
                })
                .ToListAsync();
            results.AddRange(suppliers);
        }

        // 4. Customers
        if (string.IsNullOrEmpty(entityType) || entityType == "all" || entityType == "customer" || entityType == "customers")
        {
            var customers = await _db.Customers
                .AsNoTracking()
                .Where(c => EF.Functions.ILike(c.CompanyName, pattern) ||
                            (c.TaxCode != null && EF.Functions.ILike(c.TaxCode, pattern)) ||
                            (c.Country != null && EF.Functions.ILike(c.Country, pattern)) ||
                            (c.ContactPerson != null && EF.Functions.ILike(c.ContactPerson, pattern)))
                .OrderByDescending(c => c.CreatedAt)
                .Take(15)
                .Select(c => new SearchResultDto
                {
                    EntityType = "Customer",
                    Id = c.Id,
                    Title = c.CompanyName,
                    SubTitle = $"{c.Country} | MST: {c.TaxCode}",
                    Description = $"Liên hệ: {c.ContactPerson} - {c.Phone ?? c.Email}",
                    Date = c.CreatedAt
                })
                .ToListAsync();
            results.AddRange(customers);
        }

        // 5. Invoices
        if (string.IsNullOrEmpty(entityType) || entityType == "all" || entityType == "invoice" || entityType == "invoices")
        {
            var invoices = await _db.Invoices
                .AsNoTracking()
                .Where(i => EF.Functions.ILike(i.InvoiceNumber, pattern))
                .OrderByDescending(i => i.InvoiceDate)
                .Take(15)
                .Select(i => new SearchResultDto
                {
                    EntityType = "Invoice",
                    Id = i.Id,
                    Title = $"Invoice #{i.InvoiceNumber}",
                    SubTitle = $"{i.Type} | {i.TotalValue} {i.Currency}",
                    Description = $"Lô hàng: {i.Shipment.ShipmentCode} - Ngày: {i.InvoiceDate:yyyy-MM-dd}",
                    Date = i.InvoiceDate
                })
                .ToListAsync();
            results.AddRange(invoices);
        }

        // 6. Bookings
        if (string.IsNullOrEmpty(entityType) || entityType == "all" || entityType == "booking" || entityType == "bookings")
        {
            var bookings = await _db.Bookings
                .AsNoTracking()
                .Where(b => EF.Functions.ILike(b.BookingNumber, pattern) ||
                            (b.ShippingLine != null && EF.Functions.ILike(b.ShippingLine, pattern)) ||
                            (b.Vessel != null && EF.Functions.ILike(b.Vessel, pattern)))
                .OrderByDescending(b => b.CreatedAt)
                .Take(15)
                .Select(b => new SearchResultDto
                {
                    EntityType = "Booking",
                    Id = b.Id,
                    Title = $"Booking #{b.BookingNumber}",
                    SubTitle = $"{b.ShippingLine} | {b.Vessel} V.{b.Voyage}",
                    Description = $"Lô hàng: {b.Shipment.ShipmentCode} - ETD: {(b.ETD.HasValue ? b.ETD.Value.ToString("yyyy-MM-dd") : "N/A")}",
                    Date = b.ETD ?? b.CreatedAt
                })
                .ToListAsync();
            results.AddRange(bookings);
        }

        // 7. Containers
        if (string.IsNullOrEmpty(entityType) || entityType == "all" || entityType == "container" || entityType == "containers")
        {
            var containers = await _db.Containers
                .AsNoTracking()
                .Where(c => EF.Functions.ILike(c.ContainerNumber, pattern) ||
                            (c.SealNumber != null && EF.Functions.ILike(c.SealNumber, pattern)))
                .OrderByDescending(c => c.CreatedAt)
                .Take(15)
                .Select(c => new SearchResultDto
                {
                    EntityType = "Container",
                    Id = c.Id,
                    Title = $"Container #{c.ContainerNumber}",
                    SubTitle = $"Seal: {c.SealNumber} | Loại: {c.ContainerType}",
                    Description = $"Lô hàng: {c.Shipment.ShipmentCode}",
                    Date = c.CreatedAt
                })
                .ToListAsync();
            results.AddRange(containers);
        }

        // 8. CustomsDeclarations
        if (string.IsNullOrEmpty(entityType) || entityType == "all" || entityType == "customsdeclaration" || entityType == "customsdeclarations")
        {
            var declarations = await _db.CustomsDeclarations
                .AsNoTracking()
                .Where(c => EF.Functions.ILike(c.DeclarationNumber, pattern) ||
                            (c.CustomsBranch != null && EF.Functions.ILike(c.CustomsBranch, pattern)))
                .OrderByDescending(c => c.CreatedAt)
                .Take(15)
                .Select(c => new SearchResultDto
                {
                    EntityType = "CustomsDeclaration",
                    Id = c.Id,
                    Title = $"Tờ khai #{c.DeclarationNumber}",
                    SubTitle = $"Loại: {c.DeclarationType} | Chi cục: {c.CustomsBranch}",
                    Description = $"Lô hàng: {c.Shipment.ShipmentCode} - Ngày: {(c.DeclarationDate.HasValue ? c.DeclarationDate.Value.ToString("yyyy-MM-dd") : "N/A")}",
                    Date = c.DeclarationDate ?? c.CreatedAt
                })
                .ToListAsync();
            results.AddRange(declarations);
        }

        return results.OrderByDescending(r => r.Date).ToList();
    }
}

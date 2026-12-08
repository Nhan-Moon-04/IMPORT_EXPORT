using Microsoft.EntityFrameworkCore;
using XNK.Core.DTOs;
using XNK.Core.Entities;
using XNK.Core.Interfaces;
using XNK.Infrastructure.Data;

namespace XNK.Infrastructure.Repositories;

internal static class RepoQueryHelpers
{
    internal static string BuildILikePattern(string raw)
        => $"%{raw.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_")}%";

    internal static (int page, int pageSize) ClampPaging(int page, int pageSize)
        => (Math.Max(1, page), Math.Clamp(pageSize, 1, 1000));
}

public class ProductRepository : GenericRepository<Product>, IProductRepository
{
    public ProductRepository(AppDbContext context) : base(context) { }

    public async Task<PagedResultDto<Product>> GetPagedAsync(string? search, string? group, int page, int pageSize, string? sortBy, bool sortDesc)
    {
        (page, pageSize) = RepoQueryHelpers.ClampPaging(page, pageSize);
        var baseQuery = _dbSet.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pat = RepoQueryHelpers.BuildILikePattern(search);
            baseQuery = baseQuery.Where(p => EF.Functions.ILike(p.Name, pat) || EF.Functions.ILike(p.SKU, pat) ||
                                             (p.NameEn != null && EF.Functions.ILike(p.NameEn, pat)) ||
                                             (p.HSCode != null && EF.Functions.ILike(p.HSCode, pat)));
        }
        if (!string.IsNullOrWhiteSpace(group))
            baseQuery = baseQuery.Where(p => p.ProductGroup == group);

        var totalCount = await baseQuery.CountAsync();

        var query = baseQuery.Include(p => p.Specification).AsQueryable();
        query = sortBy?.ToLower() switch
        {
            "name" => sortDesc ? query.OrderByDescending(p => p.Name) : query.OrderBy(p => p.Name),
            "sku" => sortDesc ? query.OrderByDescending(p => p.SKU) : query.OrderBy(p => p.SKU),
            _ => query.OrderByDescending(p => p.CreatedAt)
        };

        var items = await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();

        return new PagedResultDto<Product> { Items = items, TotalCount = totalCount, Page = page, PageSize = pageSize };
    }

    public async Task<Product?> GetBySkuAsync(string sku)
        => await _dbSet.AsNoTracking().FirstOrDefaultAsync(p => p.SKU == sku);

    public async Task<Product?> GetWithSpecificationAsync(Guid id)
        => await _dbSet.AsNoTracking().Include(p => p.Specification).FirstOrDefaultAsync(p => p.Id == id);

    public async Task<bool> SkuExistsAsync(string sku, Guid? excludeId = null)
    {
        var norm = (sku ?? string.Empty).Trim().ToLower();
        var query = _dbSet.AsNoTracking().Where(p => p.SKU.ToLower() == norm);
        if (excludeId.HasValue) query = query.Where(p => p.Id != excludeId.Value);
        return await query.AnyAsync();
    }

    public async Task<ProductHistoryDto?> GetHistoryAsync(Guid id)
    {
        var product = await _dbSet.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id);
        if (product == null) return null;

        var globalHistory = await GetAllHistoryAsync(id, null, null, null, null);
        var importItems = globalHistory.Items.Where(h => h.ShipmentType == "Import").ToList();
        var exportItems = globalHistory.Items.Where(h => h.ShipmentType == "Export").ToList();

        return new ProductHistoryDto
        {
            ProductId = product.Id,
            SKU = product.SKU,
            ProductName = product.Name,
            Unit = product.Unit,
            TotalImports = importItems.Count,
            TotalExports = exportItems.Count,
            TotalImportQuantity = globalHistory.TotalImportQuantity,
            TotalExportQuantity = globalHistory.TotalExportQuantity,
            TotalImportValue = globalHistory.TotalImportValue,
            TotalExportValue = globalHistory.TotalExportValue,
            RemainingQuantity = globalHistory.TotalRemainingQuantity,
            LatestImportPrice = importItems.FirstOrDefault()?.UnitPrice,
            AverageImportPrice = importItems.Any() ? importItems.Average(h => h.UnitPrice) : null,
            History = globalHistory.Items
        };
    }

    public async Task<GlobalProductHistoryDto> GetAllHistoryAsync(Guid? productId, string? search, string? type, DateTime? fromDate, DateTime? toDate)
    {
        // 1. Fetch ShipmentItems with active (non-deleted) Shipment and Product only
        var shipmentQuery = _context.ShipmentItems
            .AsNoTracking()
            .AsSplitQuery()
            .Include(si => si.Product)
            .Include(si => si.Shipment).ThenInclude(s => s.Supplier)
            .Include(si => si.Shipment).ThenInclude(s => s.Customer)
            .Include(si => si.Shipment).ThenInclude(s => s.Invoices)
            .Include(si => si.Shipment).ThenInclude(s => s.CustomsDeclarations)
            .Where(si => !si.IsDeleted &&
                         si.Shipment != null && !si.Shipment.IsDeleted &&
                         si.Product != null && !si.Product.IsDeleted)
            .AsQueryable();

        if (productId.HasValue)
            shipmentQuery = shipmentQuery.Where(si => si.ProductId == productId.Value);

        var shipmentItems = await shipmentQuery.ToListAsync();
        var historyList = new List<ProductHistoryItemDto>();

        foreach (var si in shipmentItems)
        {
            var s = si.Shipment;
            if (s == null || si.Product == null) continue;

            var invoices = s.Invoices?
                .Where(inv => !inv.IsDeleted &&
                              inv.Type != Core.Enums.InvoiceType.PackingList &&
                              inv.Type != Core.Enums.InvoiceType.SalesContract &&
                              inv.Type != Core.Enums.InvoiceType.BillOfLading &&
                              !string.IsNullOrWhiteSpace(inv.InvoiceNumber))
                .ToList() ?? new();

            var invNum = invoices.Any() ? string.Join(", ", invoices.Select(i => i.InvoiceNumber.Trim()).Distinct()) : null;
            var invDate = invoices.FirstOrDefault()?.InvoiceDate;
            var declNum = s.CustomsDeclarations?.FirstOrDefault(cd => !cd.IsDeleted)?.DeclarationNumber;

            historyList.Add(new ProductHistoryItemDto
            {
                ShipmentId = s.Id,
                ShipmentCode = s.ShipmentCode,
                ShipmentType = s.Type.ToString(),
                Date = s.ExpectedDate ?? s.CreatedAt,
                PartnerName = s.Type == Core.Enums.ShipmentType.Import ? s.Supplier?.CompanyName : s.Customer?.CompanyName,
                PartnerCountry = s.Type == Core.Enums.ShipmentType.Import ? s.Supplier?.Country : s.Customer?.Country,
                InvoiceNumber = invNum,
                InvoiceDate = invDate,
                DeclarationNumber = declNum,
                Quantity = si.Quantity ?? 0,
                Unit = si.Product.Unit ?? "kg",
                UnitPrice = si.UnitPrice ?? 0,
                TotalAmount = si.TotalValue ?? ((si.Quantity ?? 0) * (si.UnitPrice ?? 0)),
                Currency = s.Currency ?? "USD",
                Status = s.Status.ToString(),
                ProductId = si.ProductId,
                SKU = si.Product.SKU ?? "",
                ProductName = si.Product.Name ?? ""
            });
        }

        // 2. Fallback to InvoiceItems ONLY for standalone invoices or shipments without any active ShipmentItems
        // (prevents stale/orphan invoice lines or soft-deleted products from leaking into shipments that already have ShipmentItems)
        var shipmentsWithActiveItems = new HashSet<Guid>(
            await _context.ShipmentItems
                .Where(si => !si.IsDeleted && si.Product != null && !si.Product.IsDeleted)
                .Select(si => si.ShipmentId)
                .Distinct()
                .ToListAsync()
        );

        var invQuery = _context.InvoiceItems
            .Include(ii => ii.Product)
            .Include(ii => ii.Invoice).ThenInclude(i => i.Shipment).ThenInclude(s => s.Supplier)
            .Include(ii => ii.Invoice).ThenInclude(i => i.Shipment).ThenInclude(s => s.Customer)
            .Include(ii => ii.Invoice).ThenInclude(i => i.Shipment).ThenInclude(s => s.CustomsDeclarations)
            .Where(ii => !ii.IsDeleted &&
                         ii.ProductId.HasValue &&
                         ii.Product != null && !ii.Product.IsDeleted &&
                         ii.Invoice != null && !ii.Invoice.IsDeleted &&
                         (ii.Invoice.Shipment == null || !ii.Invoice.Shipment.IsDeleted) &&
                         ii.Invoice.Type != Core.Enums.InvoiceType.PackingList &&
                         ii.Invoice.Type != Core.Enums.InvoiceType.SalesContract &&
                         ii.Invoice.Type != Core.Enums.InvoiceType.BillOfLading);

        if (productId.HasValue)
            invQuery = invQuery.Where(ii => ii.ProductId == productId.Value);

        var standaloneInvoiceItems = await invQuery.ToListAsync();

        foreach (var ii in standaloneInvoiceItems)
        {
            if (ii.Product == null || !ii.ProductId.HasValue) continue;
            var pId = ii.ProductId.Value;
            var sId = ii.Invoice?.ShipmentId ?? Guid.Empty;
            if (sId != Guid.Empty && shipmentsWithActiveItems.Contains(sId))
                continue;

            var s = ii.Invoice?.Shipment;
            historyList.Add(new ProductHistoryItemDto
            {
                ShipmentId = sId,
                ShipmentCode = s?.ShipmentCode ?? "",
                ShipmentType = s?.Type.ToString() ?? "Import",
                Date = ii.Invoice?.InvoiceDate ?? s?.CreatedAt,
                PartnerName = s?.Type == Core.Enums.ShipmentType.Export ? s?.Customer?.CompanyName : s?.Supplier?.CompanyName,
                PartnerCountry = s?.Type == Core.Enums.ShipmentType.Export ? s?.Customer?.Country : s?.Supplier?.Country,
                InvoiceNumber = ii.Invoice?.InvoiceNumber,
                InvoiceDate = ii.Invoice?.InvoiceDate,
                DeclarationNumber = s?.CustomsDeclarations?.FirstOrDefault(cd => !cd.IsDeleted)?.DeclarationNumber,
                Quantity = ii.Quantity ?? 0,
                Unit = ii.Unit ?? ii.Product.Unit ?? "kg",
                UnitPrice = ii.UnitPrice ?? 0,
                TotalAmount = ii.Amount ?? ((ii.Quantity ?? 0) * (ii.UnitPrice ?? 0)),
                Currency = ii.Invoice?.Currency ?? "USD",
                Status = s?.Status.ToString() ?? "Completed",
                ProductId = pId,
                SKU = ii.Product.SKU ?? "",
                ProductName = ii.Product.Name ?? ""
            });
        }

        // 3. Compute running balance (Lũy kế tồn / sử dụng) per product in chronological order
        var groupedByProduct = historyList.GroupBy(h => h.ProductId ?? Guid.Empty);
        foreach (var group in groupedByProduct)
        {
            decimal balance = 0;
            foreach (var item in group.OrderBy(h => h.Date ?? DateTime.MinValue))
            {
                if (item.ShipmentType == "Import")
                    balance += item.Quantity;
                else
                    balance -= item.Quantity;

                item.BalanceQuantity = balance;
            }
        }

        // 4. Apply Filters (search, type, date range)
        var filtered = historyList.AsEnumerable();

        if (!string.IsNullOrWhiteSpace(type))
            filtered = filtered.Where(h => string.Equals(h.ShipmentType, type, StringComparison.OrdinalIgnoreCase));

        if (fromDate.HasValue)
            filtered = filtered.Where(h => h.Date >= fromDate.Value.Date);

        if (toDate.HasValue)
            filtered = filtered.Where(h => h.Date <= toDate.Value.Date.AddDays(1).AddTicks(-1));

        if (!string.IsNullOrWhiteSpace(search))
        {
            var q = search.Trim().ToLower();
            filtered = filtered.Where(h =>
                (!string.IsNullOrEmpty(h.SKU) && h.SKU.ToLower().Contains(q)) ||
                (!string.IsNullOrEmpty(h.ProductName) && h.ProductName.ToLower().Contains(q)) ||
                (!string.IsNullOrEmpty(h.ShipmentCode) && h.ShipmentCode.ToLower().Contains(q)) ||
                (!string.IsNullOrEmpty(h.InvoiceNumber) && h.InvoiceNumber.ToLower().Contains(q)) ||
                (!string.IsNullOrEmpty(h.DeclarationNumber) && h.DeclarationNumber.ToLower().Contains(q)) ||
                (!string.IsNullOrEmpty(h.PartnerName) && h.PartnerName.ToLower().Contains(q))
            );
        }

        var sortedItems = filtered.OrderByDescending(h => h.Date ?? DateTime.MinValue).ToList();

        // 5. Build Global Summary
        var importList = sortedItems.Where(h => h.ShipmentType == "Import").ToList();
        var exportList = sortedItems.Where(h => h.ShipmentType == "Export").ToList();

        var totalImportQty = importList.Sum(h => h.Quantity);
        var totalExportQty = exportList.Sum(h => h.Quantity);
        var totalImportVal = importList.Sum(h => h.TotalAmount);
        var totalExportVal = exportList.Sum(h => h.TotalAmount);

        return new GlobalProductHistoryDto
        {
            TotalImportQuantity = totalImportQty,
            TotalExportQuantity = totalExportQty,
            TotalRemainingQuantity = totalImportQty - totalExportQty,
            TotalImportValue = totalImportVal,
            TotalExportValue = totalExportVal,
            TotalTransactions = sortedItems.Count,
            ProductCount = sortedItems.Select(h => h.ProductId).Distinct().Count(),
            Items = sortedItems
        };
    }
}

public class SupplierRepository : GenericRepository<Supplier>, ISupplierRepository
{
    public SupplierRepository(AppDbContext context) : base(context) { }

    public async Task<PagedResultDto<Supplier>> GetPagedAsync(string? search, string? country, int page, int pageSize)
    {
        (page, pageSize) = RepoQueryHelpers.ClampPaging(page, pageSize);
        var query = _dbSet.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var pat = RepoQueryHelpers.BuildILikePattern(search);
            query = query.Where(s => EF.Functions.ILike(s.CompanyName, pat) ||
                                     (s.TradeName != null && EF.Functions.ILike(s.TradeName, pat)) ||
                                     (s.ContactPerson != null && EF.Functions.ILike(s.ContactPerson, pat)));
        }
        if (!string.IsNullOrWhiteSpace(country))
            query = query.Where(s => s.Country == country);

        var totalCount = await query.CountAsync();
        var items = await query.OrderByDescending(s => s.CreatedAt).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return new PagedResultDto<Supplier> { Items = items, TotalCount = totalCount, Page = page, PageSize = pageSize };
    }

    public async Task<SupplierHistoryDto?> GetHistoryAsync(Guid id)
    {
        var supplier = await _dbSet.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id);
        if (supplier == null) return null;

        var shipments = await _context.Shipments
            .AsNoTracking()
            .Include(s => s.Invoices)
            .Where(s => s.SupplierId == id)
            .OrderByDescending(s => s.ExpectedDate ?? s.CreatedAt)
            .ToListAsync();

        var historyItems = shipments.Select(s => new SupplierHistoryItemDto
        {
            ShipmentId = s.Id,
            ShipmentCode = s.ShipmentCode,
            Date = s.ExpectedDate ?? s.CreatedAt,
            InvoiceNumber = s.Invoices.FirstOrDefault(inv => inv.Type != Core.Enums.InvoiceType.PackingList && inv.Type != Core.Enums.InvoiceType.SalesContract && inv.Type != Core.Enums.InvoiceType.BillOfLading)?.InvoiceNumber,
            Quantity = s.TotalQuantity ?? 0,
            TotalValue = s.TotalValue ?? 0,
            Status = s.Status.ToString()
        }).ToList();

        return new SupplierHistoryDto
        {
            SupplierId = supplier.Id,
            CompanyName = supplier.CompanyName,
            Country = supplier.Country,
            TotalShipments = shipments.Count,
            TotalValue = shipments.Sum(s => s.TotalValue ?? 0),
            TotalQuantity = shipments.Sum(s => s.TotalQuantity ?? 0),
            LatestShipmentDate = shipments.FirstOrDefault()?.ExpectedDate ?? shipments.FirstOrDefault()?.CreatedAt,
            History = historyItems
        };
    }
}

public class CustomerRepository : GenericRepository<Customer>, ICustomerRepository
{
    public CustomerRepository(AppDbContext context) : base(context) { }

    public async Task<PagedResultDto<Customer>> GetPagedAsync(string? search, string? country, int page, int pageSize)
    {
        (page, pageSize) = RepoQueryHelpers.ClampPaging(page, pageSize);
        var query = _dbSet.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var pat = RepoQueryHelpers.BuildILikePattern(search);
            query = query.Where(c => EF.Functions.ILike(c.CompanyName, pat) ||
                                     (c.ContactPerson != null && EF.Functions.ILike(c.ContactPerson, pat)));
        }
        if (!string.IsNullOrWhiteSpace(country))
            query = query.Where(c => c.Country == country);

        var totalCount = await query.CountAsync();
        var items = await query.OrderByDescending(c => c.CreatedAt).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return new PagedResultDto<Customer> { Items = items, TotalCount = totalCount, Page = page, PageSize = pageSize };
    }
}

public class ShipmentRepository : GenericRepository<Shipment>, IShipmentRepository
{
    public ShipmentRepository(AppDbContext context) : base(context) { }

    public async Task<PagedResultDto<Shipment>> GetPagedAsync(string? search, string? type, string? status, int page, int pageSize, string? sortBy, bool sortDesc)
    {
        (page, pageSize) = RepoQueryHelpers.ClampPaging(page, pageSize);
        var baseQuery = _dbSet.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pat = RepoQueryHelpers.BuildILikePattern(search);
            baseQuery = baseQuery.Where(s => EF.Functions.ILike(s.ShipmentCode, pat) ||
                                             (s.Supplier != null && EF.Functions.ILike(s.Supplier.CompanyName, pat)) ||
                                             (s.Customer != null && EF.Functions.ILike(s.Customer.CompanyName, pat)));
        }
        if (!string.IsNullOrWhiteSpace(type) && Enum.TryParse<Core.Enums.ShipmentType>(type, true, out var shipType))
            baseQuery = baseQuery.Where(s => s.Type == shipType);
        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<Core.Enums.ShipmentStatus>(status, true, out var shipStatus))
            baseQuery = baseQuery.Where(s => s.Status == shipStatus);

        var totalCount = await baseQuery.CountAsync();

        var query = baseQuery
            .AsSplitQuery()
            .Include(s => s.Supplier)
            .Include(s => s.Customer)
            .Include(s => s.Items.OrderBy(i => i.SortOrder).ThenBy(i => i.CreatedAt)).ThenInclude(i => i.Product)
            .Include(s => s.Invoices)
            .Include(s => s.Containers)
            .Include(s => s.CustomsDeclarations)
            .Include(s => s.Bookings)
            .AsQueryable();

        query = sortBy?.ToLower() switch
        {
            "code" => sortDesc ? query.OrderByDescending(s => s.ShipmentCode) : query.OrderBy(s => s.ShipmentCode),
            "value" => sortDesc ? query.OrderByDescending(s => s.TotalValue) : query.OrderBy(s => s.TotalValue),
            "date" => sortDesc ? query.OrderByDescending(s => s.ExpectedDate) : query.OrderBy(s => s.ExpectedDate),
            _ => query.OrderByDescending(s => s.CreatedAt)
        };

        var items = await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return new PagedResultDto<Shipment> { Items = items, TotalCount = totalCount, Page = page, PageSize = pageSize };
    }

    public async Task<Shipment?> GetWithDetailsAsync(Guid id)
        => await _dbSet
            .AsNoTracking()
            .AsSplitQuery()
            .Include(s => s.Supplier)
            .Include(s => s.Customer)
            .Include(s => s.Items.OrderBy(i => i.SortOrder).ThenBy(i => i.CreatedAt)).ThenInclude(i => i.Product)
            .Include(s => s.Invoices).ThenInclude(i => i.Items)
            .Include(s => s.PackingLists).ThenInclude(pl => pl.Items)
            .Include(s => s.Documents)
            .Include(s => s.Bookings)
            .Include(s => s.Containers)
            .Include(s => s.CustomsDeclarations)
            .FirstOrDefaultAsync(s => s.Id == id);

    public async Task<bool> CodeExistsAsync(string code, Guid? excludeId = null)
    {
        var norm = (code ?? string.Empty).Trim().ToLower();
        var query = _dbSet.AsNoTracking().Where(s => s.ShipmentCode.ToLower() == norm);
        if (excludeId.HasValue) query = query.Where(s => s.Id != excludeId.Value);
        return await query.AnyAsync();
    }
}

public class InvoiceRepository : GenericRepository<Invoice>, IInvoiceRepository
{
    public InvoiceRepository(AppDbContext context) : base(context) { }

    public async Task<PagedResultDto<Invoice>> GetPagedAsync(string? search, Guid? shipmentId, int page, int pageSize)
    {
        (page, pageSize) = RepoQueryHelpers.ClampPaging(page, pageSize);
        var baseQuery = _dbSet.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var pat = RepoQueryHelpers.BuildILikePattern(search);
            baseQuery = baseQuery.Where(i => EF.Functions.ILike(i.InvoiceNumber, pat));
        }
        if (shipmentId.HasValue)
            baseQuery = baseQuery.Where(i => i.ShipmentId == shipmentId.Value);

        var totalCount = await baseQuery.CountAsync();
        var items = await baseQuery
            .AsSplitQuery()
            .Include(i => i.Items)
            .Include(i => i.Shipment).ThenInclude(s => s.Supplier)
            .Include(i => i.Shipment).ThenInclude(s => s.Customer)
            .OrderByDescending(i => i.InvoiceDate)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();
        return new PagedResultDto<Invoice> { Items = items, TotalCount = totalCount, Page = page, PageSize = pageSize };
    }

    public async Task<Invoice?> GetWithItemsAsync(Guid id)
        => await _dbSet.AsNoTracking().AsSplitQuery()
                       .Include(i => i.Items).ThenInclude(ii => ii.Product)
                       .Include(i => i.Shipment).ThenInclude(s => s.Supplier)
                       .Include(i => i.Shipment).ThenInclude(s => s.Customer)
                       .FirstOrDefaultAsync(i => i.Id == id);

    public async Task<bool> NumberExistsAsync(string number, XNK.Core.Enums.InvoiceType type, Guid? excludeId = null)
    {
        var query = _dbSet.Where(i => i.InvoiceNumber == number && i.Type == type);
        if (excludeId.HasValue) query = query.Where(i => i.Id != excludeId.Value);
        return await query.AnyAsync();
    }
}

public class PackingListRepository : GenericRepository<PackingList>, IPackingListRepository
{
    public PackingListRepository(AppDbContext context) : base(context) { }

    public async Task<PagedResultDto<PackingList>> GetPagedAsync(string? search, Guid? shipmentId, int page, int pageSize)
    {
        (page, pageSize) = RepoQueryHelpers.ClampPaging(page, pageSize);
        var baseQuery = _dbSet.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var pat = RepoQueryHelpers.BuildILikePattern(search);
            baseQuery = baseQuery.Where(pl => EF.Functions.ILike(pl.PackingListNumber, pat));
        }
        if (shipmentId.HasValue)
            baseQuery = baseQuery.Where(pl => pl.ShipmentId == shipmentId.Value);

        var totalCount = await baseQuery.CountAsync();
        var items = await baseQuery
            .Include(pl => pl.Shipment)
            .Include(pl => pl.Invoice)
            .OrderByDescending(pl => pl.Date)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();
        return new PagedResultDto<PackingList> { Items = items, TotalCount = totalCount, Page = page, PageSize = pageSize };
    }

    public async Task<PackingList?> GetWithItemsAsync(Guid id)
        => await _dbSet.AsNoTracking().AsSplitQuery()
                       .Include(pl => pl.Items).ThenInclude(pli => pli.Product)
                       .Include(pl => pl.Shipment)
                       .Include(pl => pl.Invoice)
                       .FirstOrDefaultAsync(pl => pl.Id == id);
}

public class DocumentRepository : GenericRepository<Document>, IDocumentRepository
{
    public DocumentRepository(AppDbContext context) : base(context) { }

    public async Task<PagedResultDto<Document>> GetPagedAsync(string? search, string? category, Guid? shipmentId, string? entityType, Guid? entityId, int page, int pageSize)
    {
        (page, pageSize) = RepoQueryHelpers.ClampPaging(page, pageSize);
        var baseQuery = _dbSet.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var pat = RepoQueryHelpers.BuildILikePattern(search);
            baseQuery = baseQuery.Where(d => EF.Functions.ILike(d.FileName, pat) ||
                                             (d.OriginalFileName != null && EF.Functions.ILike(d.OriginalFileName, pat)));
        }
        if (!string.IsNullOrWhiteSpace(category) && Enum.TryParse<Core.Enums.DocumentCategory>(category, true, out var cat))
            baseQuery = baseQuery.Where(d => d.Category == cat);
        if (shipmentId.HasValue)
            baseQuery = baseQuery.Where(d => d.ShipmentId == shipmentId.Value);
        if (!string.IsNullOrWhiteSpace(entityType) && entityId.HasValue)
            baseQuery = baseQuery.Where(d => d.EntityType == entityType && d.EntityId == entityId.Value);

        var totalCount = await baseQuery.CountAsync();
        var items = await baseQuery
            .Include(d => d.Shipment)
            .OrderByDescending(d => d.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();
        return new PagedResultDto<Document> { Items = items, TotalCount = totalCount, Page = page, PageSize = pageSize };
    }

    public async Task<IEnumerable<Document>> GetByEntityAsync(string entityType, Guid entityId)
        => await _dbSet.AsNoTracking().Where(d => d.EntityType == entityType && d.EntityId == entityId).OrderByDescending(d => d.CreatedAt).ToListAsync();
}

public class AuditLogRepository : IAuditLogRepository
{
    private readonly AppDbContext _context;
    public AuditLogRepository(AppDbContext context) { _context = context; }

    public async Task AddAsync(AuditLog log)
    {
        await _context.AuditLogs.AddAsync(log);
        await _context.SaveChangesAsync();
    }

    public async Task<PagedResultDto<AuditLog>> GetPagedAsync(string? userId, string? module, DateTime? from, DateTime? to, int page, int pageSize)
    {
        var query = _context.AuditLogs.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(userId)) query = query.Where(a => a.UserId == userId);
        if (!string.IsNullOrWhiteSpace(module)) query = query.Where(a => a.Module == module);
        if (from.HasValue) query = query.Where(a => a.Timestamp >= from.Value);
        if (to.HasValue) query = query.Where(a => a.Timestamp <= to.Value);

        var totalCount = await query.CountAsync();
        var items = await query.OrderByDescending(a => a.Timestamp).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return new PagedResultDto<AuditLog> { Items = items, TotalCount = totalCount, Page = page, PageSize = pageSize };
    }
}

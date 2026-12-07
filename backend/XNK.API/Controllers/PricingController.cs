using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using XNK.Core.DTOs;
using XNK.Core.Entities;
using XNK.Infrastructure.Data;

namespace XNK.API.Controllers;

[ApiController]
[Authorize]
public class PricingController : ControllerBase
{
    private readonly AppDbContext _db;

    public PricingController(AppDbContext db) => _db = db;

    // ─────────────────────────────────────────────────────────────────────────
    // PURCHASE PRICES (Giá Mua Vào)
    // ─────────────────────────────────────────────────────────────────────────

    /// <summary>GET /api/purchase-prices — list current active purchase prices</summary>
    [HttpGet("api/purchase-prices")]
    public async Task<IActionResult> GetPurchasePrices([FromQuery] Guid? productId)
    {
        var query = _db.ProductPurchasePrices
            .AsNoTracking()
            .Include(p => p.Product)
            .Include(p => p.Supplier)
            .Where(p => p.IsActive && !p.IsDeleted);

        if (productId.HasValue)
            query = query.Where(p => p.ProductId == productId.Value);

        var items = await query
            .OrderBy(p => p.Product.SKU)
            .ThenByDescending(p => p.EffectiveDate)
            .ToListAsync();

        return Ok(ApiResponse<List<ProductPurchasePriceDto>>.Ok(items.Select(MapPurchase).ToList()));
    }

    /// <summary>GET /api/purchase-prices/{id} — single purchase price with full history</summary>
    [HttpGet("api/purchase-prices/{id}")]
    public async Task<IActionResult> GetPurchasePrice(Guid id)
    {
        var item = await _db.ProductPurchasePrices
            .AsNoTracking()
            .Include(p => p.Product)
            .Include(p => p.Supplier)
            .FirstOrDefaultAsync(p => p.Id == id && !p.IsDeleted);

        if (item == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy bản ghi giá mua vào"));

        var dto = MapPurchase(item);

        // Load full history for this product
        var history = await _db.ProductPurchasePrices
            .AsNoTracking()
            .Include(p => p.Product)
            .Include(p => p.Supplier)
            .Where(p => p.ProductId == item.ProductId && !p.IsDeleted)
            .OrderByDescending(p => p.EffectiveDate)
            .ToListAsync();

        dto.History = history.Select(MapPurchase).ToList();

        return Ok(ApiResponse<ProductPurchasePriceDto>.Ok(dto));
    }

    /// <summary>POST /api/purchase-prices — create new purchase price entry</summary>
    [HttpPost("api/purchase-prices")]
    public async Task<IActionResult> CreatePurchasePrice([FromBody] CreateProductPurchasePriceDto dto)
    {
        // Verify product exists
        var product = await _db.Products.FirstOrDefaultAsync(p => p.Id == dto.ProductId && !p.IsDeleted);
        if (product == null)
            return BadRequest(ApiResponse<object>.Error("Sản phẩm không tồn tại"));

        Supplier? supplier = null;
        if (dto.SupplierId.HasValue)
        {
            supplier = await _db.Suppliers.FirstOrDefaultAsync(s => s.Id == dto.SupplierId.Value && !s.IsDeleted);
            if (supplier == null)
                return BadRequest(ApiResponse<object>.Error("Nhà cung cấp không tồn tại"));
        }

        string? supplierName = !string.IsNullOrWhiteSpace(dto.SupplierName)
            ? dto.SupplierName.Trim()
            : supplier?.CompanyName?.Trim();

        // Validate supplier country == product country of origin
        if (supplier != null
            && !string.IsNullOrWhiteSpace(supplier.Country)
            && !string.IsNullOrWhiteSpace(product.CountryOfOrigin)
            && NormalizeCountryKey(supplier.Country) != NormalizeCountryKey(product.CountryOfOrigin))
        {
            return BadRequest(ApiResponse<object>.Error(
                $"Quốc gia của nhà cung cấp ({supplier.Country}) phải trùng với nước xuất xứ của sản phẩm ({product.CountryOfOrigin})."));
        }

        // Ràng buộc 1 mã hàng chỉ được gắn với tối đa 1 nhà cung cấp
        var activeForProduct = await _db.ProductPurchasePrices
            .Where(p => p.ProductId == dto.ProductId && p.IsActive && !p.IsDeleted)
            .ToListAsync();

        var matchingSupplierPrices = activeForProduct.Where(p => IsSameSupplier(p, dto.SupplierId, supplierName)).ToList();
        var otherSupplierPrices = activeForProduct.Where(p => !IsSameSupplier(p, dto.SupplierId, supplierName)).ToList();

        if (otherSupplierPrices.Count > 0)
        {
            var ownerSup = otherSupplierPrices[0].SupplierName ?? "---";
            return BadRequest(ApiResponse<object>.Error(
                dto.IsPriceAdjustment
                    ? $"Không được thay đổi Nhà cung cấp khi điều chỉnh giá mua vào (NCC hiện tại: \"{ownerSup}\"). Chỉ được thay đổi Đơn giá mua mới."
                    : $"Sản phẩm [{product.SKU}] đã được gắn với nhà cung cấp \"{ownerSup}\". Mỗi mã hàng chỉ được gắn với 1 nhà cung cấp."));
        }

        if (!dto.IsPriceAdjustment && matchingSupplierPrices.Count > 0)
        {
            return BadRequest(ApiResponse<object>.Error(
                $"Nhà cung cấp \"{supplierName ?? "---"}\" đã có giá mua vào cho sản phẩm [{product.SKU}]. Vui lòng dùng chức năng Điều chỉnh giá."));
        }

        if (dto.UnitPrice < 0)
            return BadRequest(ApiResponse<object>.Error("Đơn giá mua vào không được âm"));

        var effectiveDate = dto.EffectiveDate ?? DateTime.UtcNow;
        var lockedSupplierId = dto.SupplierId;
        var lockedSupplierName = supplierName;
        var lockedCurrency = dto.Currency;

        if (dto.IsPriceAdjustment)
        {
            var anchor = matchingSupplierPrices.FirstOrDefault() ?? activeForProduct.FirstOrDefault();
            if (anchor == null)
                return BadRequest(ApiResponse<object>.Error("Không tìm thấy bảng giá mua vào đang áp dụng để điều chỉnh"));

            // Khóa chặt đối tác NCC & Tiền tệ khi điều chỉnh giá mua vào
            lockedSupplierId = anchor.SupplierId;
            lockedSupplierName = anchor.SupplierName;
            lockedCurrency = anchor.Currency;

            foreach (var prev in matchingSupplierPrices)
            {
                prev.IsActive = false;
                prev.UpdatedAt = DateTime.UtcNow;
                prev.UpdatedBy = User.Identity?.Name;
            }
        }

        var entry = new ProductPurchasePrice
        {
            ProductId = dto.ProductId,
            SupplierId = lockedSupplierId,
            SupplierName = lockedSupplierName,
            Currency = lockedCurrency,
            UnitPrice = dto.UnitPrice,
            Notes = dto.Notes,
            EffectiveDate = effectiveDate,
            IsActive = true,
            CreatedBy = User.Identity?.Name
        };

        _db.ProductPurchasePrices.Add(entry);

        int updatedSalesCount = 0;
        if (dto.IsPriceAdjustment)
        {
            var adjMap = new Dictionary<Guid, CascadeSalePriceAdjustmentDto>();
            if (dto.SalePriceAdjustments != null)
            {
                foreach (var adj in dto.SalePriceAdjustments)
                {
                    if (adj.NewUnitPrice < 0)
                        return BadRequest(ApiResponse<object>.Error("Đơn giá bán ra mới không được âm"));
                    adjMap[adj.SalePriceId] = adj;
                }
            }

            // Lấy toàn bộ giá bán ra đang hoạt động của mặt hàng + NCC này để đồng bộ liên kết giá vốn mới
            var activeLinkedSales = await _db.ProductSalePrices
                .Include(s => s.PurchasePrice)
                .Where(s => s.IsActive && !s.IsDeleted
                         && !s.PurchasePrice.IsDeleted
                         && s.PurchasePrice.ProductId == dto.ProductId)
                .ToListAsync();

            var sameSupSales = activeLinkedSales
                .Where(s => IsSameSupplier(s.PurchasePrice, lockedSupplierId, lockedSupplierName))
                .ToList();

            foreach (var activeSale in sameSupSales)
            {
                if (adjMap.TryGetValue(activeSale.Id, out var adj) && adj.NewUnitPrice != activeSale.UnitPrice)
                {
                    // Bảo lưu giá bán cũ (vẫn trỏ vào giá mua cũ) vào lịch sử
                    activeSale.IsActive = false;
                    activeSale.UpdatedAt = DateTime.UtcNow;
                    activeSale.UpdatedBy = User.Identity?.Name;

                    var newSale = new ProductSalePrice
                    {
                        PurchasePriceId = entry.Id,
                        OutputSku = activeSale.OutputSku,
                        OutputProductName = activeSale.OutputProductName,
                        CustomerId = activeSale.CustomerId,
                        CustomerName = activeSale.CustomerName,
                        CustomerType = activeSale.CustomerType,
                        DestinationCountry = activeSale.DestinationCountry,
                        Currency = activeSale.Currency,
                        UnitPrice = adj.NewUnitPrice,
                        ExchangeRate = activeSale.ExchangeRate,
                        Notes = !string.IsNullOrWhiteSpace(adj.Notes)
                            ? adj.Notes.Trim()
                            : $"Điều chỉnh từ {activeSale.UnitPrice} sang {adj.NewUnitPrice} theo giá mua mới",
                        EffectiveDate = effectiveDate,
                        IsActive = true,
                        CreatedBy = User.Identity?.Name
                    };
                    _db.ProductSalePrices.Add(newSale);
                    updatedSalesCount++;
                }
                else
                {
                    // Khách hàng giữ nguyên giá bán cũ -> cập nhật liên kết sang giá mua mới để biên lợi nhuận/lỗ luôn chính xác
                    activeSale.PurchasePriceId = entry.Id;
                    activeSale.UpdatedAt = DateTime.UtcNow;
                    activeSale.UpdatedBy = User.Identity?.Name;
                }
            }
        }

        await _db.SaveChangesAsync();

        // Reload with navigation
        await _db.Entry(entry).Reference(e => e.Product).LoadAsync();
        if (entry.SupplierId.HasValue)
            await _db.Entry(entry).Reference(e => e.Supplier).LoadAsync();

        var msg = dto.IsPriceAdjustment
            ? (updatedSalesCount > 0
                ? $"Đã lưu giá mua mới và cập nhật giá bán cho {updatedSalesCount} khách hàng"
                : "Đã lưu mức giá mua mới và đồng bộ giá vốn")
            : "Tạo giá mua vào thành công";
        return Ok(ApiResponse<ProductPurchasePriceDto>.Ok(MapPurchase(entry), msg));
    }

    /// <summary>DELETE /api/purchase-prices/{id}</summary>
    [HttpDelete("api/purchase-prices/{id}")]
    public async Task<IActionResult> DeletePurchasePrice(Guid id)
    {
        var item = await _db.ProductPurchasePrices.FirstOrDefaultAsync(p => p.Id == id && !p.IsDeleted);
        if (item == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy bản ghi"));

        item.IsDeleted = true;
        item.UpdatedAt = DateTime.UtcNow;
        item.UpdatedBy = User.Identity?.Name;

        // If this was the active price, reactivate the most recent previous price for the same supplier
        if (item.IsActive)
        {
            item.IsActive = false;
            var candidates = await _db.ProductPurchasePrices
                .Where(p => p.ProductId == item.ProductId && !p.IsDeleted && p.Id != id)
                .OrderByDescending(p => p.EffectiveDate)
                .ToListAsync();
            var prev = candidates.FirstOrDefault(p => IsSameSupplier(p, item.SupplierId, item.SupplierName));
            if (prev != null)
            {
                prev.IsActive = true;
                prev.UpdatedAt = DateTime.UtcNow;

                // Khôi phục liên kết các giá bán ra đang hoạt động trỏ về giá mua trước đó
                var orphanSales = await _db.ProductSalePrices
                    .Where(s => s.PurchasePriceId == id && s.IsActive && !s.IsDeleted)
                    .ToListAsync();
                foreach (var s in orphanSales)
                {
                    s.PurchasePriceId = prev.Id;
                    s.UpdatedAt = DateTime.UtcNow;
                    s.UpdatedBy = User.Identity?.Name;
                }
            }
        }

        await _db.SaveChangesAsync();
        return Ok(ApiResponse<object>.Ok(null!, "Xóa giá mua vào thành công"));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // SALE PRICES (Giá Bán Ra)
    // ─────────────────────────────────────────────────────────────────────────

    /// <summary>GET /api/sale-prices — list all current active sale prices</summary>
    [HttpGet("api/sale-prices")]
    public async Task<IActionResult> GetSalePrices([FromQuery] Guid? purchasePriceId)
    {
        var query = _db.ProductSalePrices
            .AsNoTracking()
            .AsSplitQuery()
            .Include(s => s.PurchasePrice)
                .ThenInclude(pp => pp.Product)
            .Include(s => s.PurchasePrice)
                .ThenInclude(pp => pp.Supplier)
            .Where(s => s.IsActive && !s.IsDeleted && !s.PurchasePrice.IsDeleted);

        if (purchasePriceId.HasValue)
            query = query.Where(s => s.PurchasePriceId == purchasePriceId.Value);

        var items = await query
            .OrderBy(s => s.PurchasePrice.Product.SKU)
            .ThenBy(s => s.OutputSku)
            .ThenByDescending(s => s.EffectiveDate)
            .ToListAsync();

        return Ok(ApiResponse<List<ProductSalePriceDto>>.Ok(items.Select(MapSale).ToList()));
    }

    /// <summary>GET /api/sale-prices/{id} — single sale price with history</summary>
    [HttpGet("api/sale-prices/{id}")]
    public async Task<IActionResult> GetSalePrice(Guid id)
    {
        var item = await _db.ProductSalePrices
            .AsNoTracking()
            .AsSplitQuery()
            .Include(s => s.PurchasePrice)
                .ThenInclude(pp => pp.Product)
            .Include(s => s.PurchasePrice)
                .ThenInclude(pp => pp.Supplier)
            .FirstOrDefaultAsync(s => s.Id == id && !s.IsDeleted);

        if (item == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy bản ghi giá bán ra"));

        var dto = MapSale(item);

        // Load history for the same Raw Product + OutputSku (and Customer if specified)
        var rawProductId = item.PurchasePrice.ProductId;
        var historyQuery = _db.ProductSalePrices
            .AsNoTracking()
            .AsSplitQuery()
            .Include(s => s.PurchasePrice)
                .ThenInclude(pp => pp.Product)
            .Include(s => s.PurchasePrice)
                .ThenInclude(pp => pp.Supplier)
            .Where(s => s.PurchasePrice.ProductId == rawProductId
                     && s.OutputSku == item.OutputSku
                     && !s.IsDeleted);

        if (!string.IsNullOrEmpty(item.CustomerName))
            historyQuery = historyQuery.Where(s => s.CustomerName == item.CustomerName);

        var history = await historyQuery
            .OrderByDescending(s => s.EffectiveDate)
            .ToListAsync();

        dto.History = history.Select(MapSale).ToList();

        return Ok(ApiResponse<ProductSalePriceDto>.Ok(dto));
    }

    /// <summary>POST /api/sale-prices — create new sale price entry</summary>
    [HttpPost("api/sale-prices")]
    public async Task<IActionResult> CreateSalePrice([FromBody] CreateProductSalePriceDto dto)
    {
        // Verify purchase price exists
        var purchasePrice = await _db.ProductPurchasePrices
            .Include(p => p.Product)
            .FirstOrDefaultAsync(p => p.Id == dto.PurchasePriceId && !p.IsDeleted);

        if (purchasePrice == null)
            return BadRequest(ApiResponse<object>.Error("Giá mua vào không tồn tại"));

        string? customerName = !string.IsNullOrWhiteSpace(dto.CustomerName) ? dto.CustomerName.Trim() : null;
        if (dto.CustomerId.HasValue && string.IsNullOrWhiteSpace(customerName))
        {
            var cust = await _db.Customers.FindAsync(dto.CustomerId.Value);
            customerName = cust?.CompanyName?.Trim();
        }

        // Composite primary key: (PurchasePriceId + Customer + CustomerType + DestinationCountry)
        var activeForPurchase = await _db.ProductSalePrices
            .Where(s => s.PurchasePriceId == dto.PurchasePriceId && s.IsActive && !s.IsDeleted)
            .ToListAsync();

        var matchingComposite = activeForPurchase
            .Where(s => IsSameSaleCompositeKey(s, dto.CustomerId, customerName, dto.CustomerType, dto.DestinationCountry))
            .ToList();

        if (!dto.IsPriceAdjustment && matchingComposite.Count > 0)
        {
            return BadRequest(ApiResponse<object>.Error(
                "Đã tồn tại giá bán ra cho cặp (Giá mua vào + Khách hàng + Phân loại + Thị trường xuất bán) này. Vui lòng dùng chức năng Điều chỉnh giá."));
        }

        if (dto.IsPriceAdjustment)
        {
            foreach (var prev in matchingComposite)
            {
                prev.IsActive = false;
                prev.UpdatedAt = DateTime.UtcNow;
                prev.UpdatedBy = User.Identity?.Name;
            }
        }

        var entry = new ProductSalePrice
        {
            PurchasePriceId = dto.PurchasePriceId,
            OutputSku = dto.OutputSku,
            OutputProductName = dto.OutputProductName,
            CustomerId = dto.CustomerId,
            CustomerName = customerName,
            CustomerType = dto.CustomerType?.Trim(),
            DestinationCountry = dto.DestinationCountry?.Trim(),
            Currency = dto.Currency,
            UnitPrice = dto.UnitPrice,
            ExchangeRate = dto.ExchangeRate,
            Notes = dto.Notes,
            EffectiveDate = dto.EffectiveDate ?? DateTime.UtcNow,
            IsActive = true,
            CreatedBy = User.Identity?.Name
        };

        _db.ProductSalePrices.Add(entry);
        await _db.SaveChangesAsync();

        // Reload navigation
        await _db.Entry(entry).Reference(e => e.PurchasePrice).LoadAsync();
        await _db.Entry(entry.PurchasePrice).Reference(e => e.Product).LoadAsync();
        if (entry.PurchasePrice.SupplierId.HasValue)
            await _db.Entry(entry.PurchasePrice).Reference(e => e.Supplier).LoadAsync();

        return Ok(ApiResponse<ProductSalePriceDto>.Ok(MapSale(entry), "Tạo giá bán ra thành công"));
    }

    /// <summary>POST /api/sale-prices/batch-adjust — điều chỉnh riêng lẻ nhiều giá bán ra theo từng khách hàng trong 1 transaction</summary>
    [HttpPost("api/sale-prices/batch-adjust")]
    public async Task<IActionResult> BatchAdjustSalePrices([FromBody] BatchAdjustSalePricesDto dto)
    {
        if (dto.Adjustments == null || dto.Adjustments.Count == 0)
            return BadRequest(ApiResponse<object>.Error("Vui lòng chọn ít nhất 1 khách hàng để điều chỉnh giá bán"));

        var adjMap = new Dictionary<Guid, CascadeSalePriceAdjustmentDto>();
        foreach (var adj in dto.Adjustments)
        {
            if (adj.NewUnitPrice < 0)
                return BadRequest(ApiResponse<object>.Error("Đơn giá bán ra mới không được âm"));
            adjMap[adj.SalePriceId] = adj;
        }

        var ids = adjMap.Keys.ToList();
        var targets = await _db.ProductSalePrices
            .Include(s => s.PurchasePrice)
            .Where(s => ids.Contains(s.Id) && s.IsActive && !s.IsDeleted)
            .ToListAsync();

        if (targets.Count == 0)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy bảng giá bán ra đang áp dụng phù hợp"));

        // Đảm bảo giá bán mới luôn trỏ vào bản ghi giá mua vào đang kích hoạt mới nhất của sản phẩm đó
        var productIds = targets.Select(t => t.PurchasePrice.ProductId).Distinct().ToList();
        var activePurchases = await _db.ProductPurchasePrices
            .Where(p => productIds.Contains(p.ProductId) && p.IsActive && !p.IsDeleted)
            .ToListAsync();

        var effectiveDate = dto.EffectiveDate ?? DateTime.UtcNow;
        int updated = 0;

        foreach (var current in targets)
        {
            var adj = adjMap[current.Id];
            if (adj.NewUnitPrice == current.UnitPrice) continue;

            var latestPp = activePurchases.FirstOrDefault(p =>
                p.ProductId == current.PurchasePrice.ProductId
                && IsSameSupplier(p, current.PurchasePrice.SupplierId, current.PurchasePrice.SupplierName));

            current.IsActive = false;
            current.UpdatedAt = DateTime.UtcNow;
            current.UpdatedBy = User.Identity?.Name;

            _db.ProductSalePrices.Add(new ProductSalePrice
            {
                PurchasePriceId = latestPp?.Id ?? current.PurchasePriceId,
                OutputSku = current.OutputSku,
                OutputProductName = current.OutputProductName,
                CustomerId = current.CustomerId,
                CustomerName = current.CustomerName,
                CustomerType = current.CustomerType,
                DestinationCountry = current.DestinationCountry,
                Currency = current.Currency,
                UnitPrice = adj.NewUnitPrice,
                ExchangeRate = current.ExchangeRate,
                Notes = !string.IsNullOrWhiteSpace(adj.Notes)
                    ? adj.Notes.Trim()
                    : $"Điều chỉnh giá bán từ {current.UnitPrice} sang {adj.NewUnitPrice}",
                EffectiveDate = effectiveDate,
                IsActive = true,
                CreatedBy = User.Identity?.Name
            });
            updated++;
        }

        await _db.SaveChangesAsync();
        return Ok(ApiResponse<object>.Ok(
            new { updatedCount = updated },
            updated > 0
                ? $"Đã điều chỉnh giá bán ra cho {updated} khách hàng và bảo lưu giá cũ vào lịch sử"
                : "Không có mức giá bán nào thay đổi"));
    }

    /// <summary>DELETE /api/sale-prices/{id}</summary>
    [HttpDelete("api/sale-prices/{id}")]
    public async Task<IActionResult> DeleteSalePrice(Guid id)
    {
        var item = await _db.ProductSalePrices.FirstOrDefaultAsync(s => s.Id == id && !s.IsDeleted);
        if (item == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy bản ghi"));

        item.IsDeleted = true;
        item.UpdatedAt = DateTime.UtcNow;
        item.UpdatedBy = User.Identity?.Name;

        if (item.IsActive)
        {
            item.IsActive = false;
            var prev = await _db.ProductSalePrices
                .Where(s => s.PurchasePriceId == item.PurchasePriceId
                         && s.OutputSku == item.OutputSku
                         && !s.IsDeleted
                         && s.Id != id)
                .OrderByDescending(s => s.EffectiveDate)
                .FirstOrDefaultAsync();
            if (prev != null)
            {
                prev.IsActive = true;
                prev.UpdatedAt = DateTime.UtcNow;
            }
        }

        await _db.SaveChangesAsync();
        return Ok(ApiResponse<object>.Ok(null!, "Xóa giá bán ra thành công"));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Key & Country Helpers
    // ─────────────────────────────────────────────────────────────────────────

    private static string NormalizeTextKey(string? val) =>
        (val ?? string.Empty).Trim().ToLowerInvariant();

    private static string NormalizeCountryKey(string? country)
    {
        if (string.IsNullOrWhiteSpace(country)) return string.Empty;
        var c = country.Trim().ToLowerInvariant();
        if (c.Contains("taiwan") || c.Contains("đài loan") || c.Contains("dai loan") || c == "tw") return "TW";
        if (c.Contains("china") || c.Contains("trung quốc") || c.Contains("trung quoc") || c == "cn") return "CN";
        if (c.Contains("vietnam") || c.Contains("việt nam") || c.Contains("viet nam") || c == "vn") return "VN";
        if (c.Contains("korea") || c.Contains("hàn quốc") || c.Contains("han quoc") || c == "kr") return "KR";
        if (c.Contains("japan") || c.Contains("nhật bản") || c.Contains("nhat ban") || c == "jp") return "JP";
        if (c.Contains("usa") || c.Contains("united states") || c.Contains("hoa kỳ") || c.Contains("hoa ky") || c == "mỹ" || c == "my" || c == "us") return "US";
        if (c.Contains("thailand") || c.Contains("thái lan") || c.Contains("thai lan") || c == "th") return "TH";
        if (c.Contains("indonesia") || c == "id") return "ID";
        if (c.Contains("india") || c.Contains("ấn độ") || c.Contains("an do") || c == "in") return "IN";
        return c.ToUpperInvariant();
    }

    private static bool IsSameSupplier(ProductPurchasePrice p, Guid? supplierId, string? supplierName)
    {
        if (supplierId.HasValue && p.SupplierId.HasValue)
            return p.SupplierId.Value == supplierId.Value;

        var normTarget = NormalizeTextKey(supplierName);
        var normExisting = NormalizeTextKey(p.SupplierName);
        return !string.IsNullOrEmpty(normTarget) && normExisting == normTarget;
    }

    private static bool IsSameSaleCompositeKey(
        ProductSalePrice s,
        Guid? customerId,
        string? customerName,
        string? customerType,
        string? destinationCountry)
    {
        bool sameCustomer = (customerId.HasValue && s.CustomerId.HasValue)
            ? s.CustomerId.Value == customerId.Value
            : (!string.IsNullOrEmpty(NormalizeTextKey(customerName)) && NormalizeTextKey(s.CustomerName) == NormalizeTextKey(customerName));

        if (!sameCustomer) return false;
        if (NormalizeTextKey(s.CustomerType) != NormalizeTextKey(customerType)) return false;

        return NormalizeCountryKey(s.DestinationCountry) == NormalizeCountryKey(destinationCountry);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Mappers
    // ─────────────────────────────────────────────────────────────────────────

    private static ProductPurchasePriceDto MapPurchase(ProductPurchasePrice p) => new()
    {
        Id = p.Id,
        ProductId = p.ProductId,
        ProductSku = p.Product?.SKU ?? string.Empty,
        ProductName = p.Product?.Name ?? string.Empty,
        CountryOfOrigin = p.Product?.CountryOfOrigin ?? string.Empty,
        SupplierId = p.SupplierId,
        SupplierName = p.SupplierName ?? p.Supplier?.CompanyName ?? string.Empty,
        Currency = p.Currency,
        UnitPrice = p.UnitPrice,
        IsActive = p.IsActive,
        Notes = p.Notes,
        EffectiveDate = p.EffectiveDate,
        CreatedBy = p.CreatedBy,
        CreatedAt = p.CreatedAt
    };

    private static ProductSalePriceDto MapSale(ProductSalePrice s) => new()
    {
        Id = s.Id,
        PurchasePriceId = s.PurchasePriceId,
        InputProductSku = s.PurchasePrice?.Product?.SKU ?? string.Empty,
        InputProductName = s.PurchasePrice?.Product?.Name ?? string.Empty,
        InputCountryOfOrigin = s.PurchasePrice?.Product?.CountryOfOrigin ?? string.Empty,
        InputSupplierId = s.PurchasePrice?.SupplierId,
        InputSupplierName = s.PurchasePrice?.SupplierName ?? s.PurchasePrice?.Supplier?.CompanyName ?? string.Empty,
        InputCurrency = s.PurchasePrice?.Currency ?? "USD",
        InputUnitPrice = s.PurchasePrice?.UnitPrice ?? 0,
        OutputSku = s.OutputSku,
        OutputProductName = s.OutputProductName,
        CustomerId = s.CustomerId,
        CustomerName = s.CustomerName ?? string.Empty,
        CustomerType = s.CustomerType ?? string.Empty,
        DestinationCountry = s.DestinationCountry ?? string.Empty,
        Currency = s.Currency,
        UnitPrice = s.UnitPrice,
        ExchangeRate = s.ExchangeRate,
        IsActive = s.IsActive,
        Notes = s.Notes,
        EffectiveDate = s.EffectiveDate,
        CreatedBy = s.CreatedBy,
        CreatedAt = s.CreatedAt
    };
}

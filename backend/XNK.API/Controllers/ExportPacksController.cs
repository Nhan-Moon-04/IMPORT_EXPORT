using System.Text.Json;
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
[Route("api/export-packs")]
[Authorize]
public class ExportPacksController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IExportPackExcelService _excelService;
    private readonly IFileService _fileService;
    private readonly IWebHostEnvironment _env;
    private readonly ILogger<ExportPacksController> _logger;

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    public ExportPacksController(
        AppDbContext context,
        IExportPackExcelService excelService,
        IFileService fileService,
        IWebHostEnvironment env,
        ILogger<ExportPacksController> logger)
    {
        _context = context;
        _excelService = excelService;
        _fileService = fileService;
        _env = env;
        _logger = logger;
    }

    private string TemplatePath => Path.Combine(_env.ContentRootPath, "Templates", "ExportTemplate.xlsm");

    // -------------------------------------------------------------------------
    // GET /api/export-packs/customer-specs — Remembered ChineseName / ColorBelt / ColorCone / WeightPerCone
    // per (Customer + Product) from prior export shipments in PostgreSQL
    // -------------------------------------------------------------------------
    [HttpGet("customer-specs")]
    public async Task<IActionResult> GetCustomerPackingSpecs(
        [FromQuery] Guid? customerId,
        [FromQuery] string? buyerName,
        [FromQuery] Guid? excludeShipmentId = null)
    {
        if (!customerId.HasValue && string.IsNullOrWhiteSpace(buyerName))
            return Ok(ApiResponse<List<CustomerProductSpecSuggestionDto>>.Ok(new List<CustomerProductSpecSuggestionDto>()));

        var normBuyer = buyerName?.Trim();
        var query = _context.ExportPackingLots
            .AsNoTracking()
            .AsSplitQuery()
            .Include(l => l.ExportDocumentPack).ThenInclude(p => p.Shipment)
            .Include(l => l.Cartons)
            .Where(l => !l.IsDeleted && !l.ExportDocumentPack.IsDeleted && !l.ExportDocumentPack.Shipment.IsDeleted);

        if (customerId.HasValue && !string.IsNullOrWhiteSpace(normBuyer))
        {
            query = query.Where(l =>
                l.ExportDocumentPack.Shipment.CustomerId == customerId.Value ||
                (l.ExportDocumentPack.BuyerCompanyName != null &&
                 l.ExportDocumentPack.BuyerCompanyName.ToLower() == normBuyer.ToLower()));
        }
        else if (customerId.HasValue)
        {
            query = query.Where(l => l.ExportDocumentPack.Shipment.CustomerId == customerId.Value);
        }
        else
        {
            query = query.Where(l =>
                l.ExportDocumentPack.BuyerCompanyName != null &&
                l.ExportDocumentPack.BuyerCompanyName.ToLower() == normBuyer!.ToLower());
        }

        var lots = await query
            .OrderByDescending(l => l.UpdatedAt ?? l.CreatedAt)
            .ToListAsync();

        // Prioritize entries with filled specs; prefer most recent across all shipments for this customer
        var seenKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var suggestions = new List<CustomerProductSpecSuggestionDto>();

        var orderedLots = lots
            .OrderByDescending(l => excludeShipmentId.HasValue && l.ExportDocumentPack.ShipmentId != excludeShipmentId.Value ? 1 : 0)
            .ThenByDescending(l => l.UpdatedAt ?? l.CreatedAt);

        foreach (var l in orderedLots)
        {
            var cn = l.ChineseName?.Trim();
            var belt = !string.IsNullOrWhiteSpace(l.ColorBelt)
                ? l.ColorBelt.Trim()
                : l.Cartons.Select(c => c.ColorBelt).FirstOrDefault(s => !string.IsNullOrWhiteSpace(s))?.Trim();
            var cone = !string.IsNullOrWhiteSpace(l.ColorCone)
                ? l.ColorCone.Trim()
                : l.Cartons.Select(c => c.ColorCone).FirstOrDefault(s => !string.IsNullOrWhiteSpace(s))?.Trim();
            var wCone = l.WeightPerCone > 0
                ? l.WeightPerCone
                : l.Cartons.Select(c => c.WeightPerCone).FirstOrDefault(w => w > 0);

            if (string.IsNullOrWhiteSpace(cn) && string.IsNullOrWhiteSpace(belt) && string.IsNullOrWhiteSpace(cone) && wCone <= 0)
                continue;

            var skuKey = !string.IsNullOrWhiteSpace(l.ItemCode) ? $"sku:{l.ItemCode.Trim()}" : "";
            var nameKey = !string.IsNullOrWhiteSpace(l.GoodsName) ? $"name:{l.GoodsName.Trim()}" : "";
            var prodKey = l.ProductId.HasValue ? $"pid:{l.ProductId.Value}" : "";
            var dedupeKey = !string.IsNullOrEmpty(skuKey) ? skuKey : (!string.IsNullOrEmpty(nameKey) ? nameKey : prodKey);
            if (string.IsNullOrEmpty(dedupeKey) || !seenKeys.Add(dedupeKey))
                continue;

            suggestions.Add(new CustomerProductSpecSuggestionDto
            {
                ProductId = l.ProductId,
                ItemCode = l.ItemCode?.Trim(),
                GoodsName = l.GoodsName,
                ChineseName = cn,
                ColorBelt = belt,
                ColorCone = cone,
                WeightPerCone = wCone,
                SourceContractNo = string.IsNullOrWhiteSpace(l.ExportDocumentPack.ContractNo)
                    ? l.ExportDocumentPack.Shipment.ShipmentCode
                    : l.ExportDocumentPack.ContractNo,
                SourceShipmentId = l.ExportDocumentPack.ShipmentId,
                UpdatedAt = l.UpdatedAt ?? l.CreatedAt
            });
        }

        return Ok(ApiResponse<List<CustomerProductSpecSuggestionDto>>.Ok(suggestions));
    }

    // -------------------------------------------------------------------------
    // GET /api/export-packs/{shipmentId} — Load or Auto-Initialize from Shipment
    // -------------------------------------------------------------------------
    [HttpGet("{shipmentId:guid}")]
    public async Task<IActionResult> GetOrCreateByShipment(Guid shipmentId)
    {
        var shipment = await LoadShipmentFullAsync(shipmentId);
        if (shipment == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng."));

        var pack = await LoadPackFullAsync(shipmentId);
        if (pack == null)
        {
            pack = await InitializePackFromShipmentAsync(shipment);
            await _context.ExportDocumentPacks.AddAsync(pack);
            await _context.SaveChangesAsync();
            pack = await LoadPackFullAsync(shipmentId);
        }
        else if (shipment.Status != ShipmentStatus.Completed)
        {
            var (reconciled, _, _) = await ReconcilePackFromShipmentItemsAsync(
                _context, _excelService, pack, shipment, User.Identity?.Name ?? "admin", forceSyncAll: false);
            if (reconciled)
            {
                await _context.SaveChangesAsync();
                pack = await LoadPackFullAsync(shipmentId);
            }
        }

        // Auto-replace legacy placeholder "Tokyo Port" with Customer's configured DefaultPortOfDestination
        if (shipment.Status != ShipmentStatus.Completed && shipment.Customer != null &&
            !string.IsNullOrWhiteSpace(shipment.Customer.DefaultPortOfDestination) &&
            IsEmptyOrLegacyTokyoPort(pack!.PortOfDestination))
        {
            pack.PortOfDestination = shipment.Customer.DefaultPortOfDestination.Trim();
            if (IsEmptyOrLegacyTokyoPort(shipment.PortOfDischarge))
                shipment.PortOfDischarge = pack.PortOfDestination;
            await _context.SaveChangesAsync();
        }

        // Refresh unit prices from latest active Giá Bán Ra (if any changed in SalePrices master data)
        if (shipment.Status != ShipmentStatus.Completed)
        {
            var officialPrices = await LoadCustomerSalePricesAsync(shipment);
            bool priceSynced = false;
            foreach (var lot in pack!.Lots)
            {
                var fixedPrice = ResolveOfficialSalePrice(officialPrices, lot.ProductId, lot.ItemCode, lot.GoodsName, shipment.Currency);
                if (fixedPrice.HasValue && lot.UnitPrice != fixedPrice.Value)
                {
                    lot.UnitPrice = fixedPrice.Value;
                    lot.TotalAmount = Math.Round(lot.TotalNetWeight * lot.UnitPrice, 4);
                    priceSynced = true;
                }
            }
            if (priceSynced)
            {
                await _context.SaveChangesAsync();
            }
        }

        var seller = await ResolveSellerAsync(pack!.CompanyProfileId);
        return Ok(ApiResponse<ExportDocumentPackDto>.Ok(MapPackToDto(pack, shipment, seller)));
    }

    // -------------------------------------------------------------------------
    // PUT /api/export-packs/{shipmentId} — Save Web Studio edits & Sync Shipment
    // -------------------------------------------------------------------------
    [HttpPut("{shipmentId:guid}")]
    public async Task<IActionResult> SavePack(Guid shipmentId, [FromBody] SaveExportDocumentPackDto dto)
    {
        var shipment = await LoadShipmentFullAsync(shipmentId);
        if (shipment == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng."));

        if (shipment.Status == ShipmentStatus.Completed)
            return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể chỉnh sửa bộ chứng từ. Vui lòng mở khóa lô hàng trước khi sửa."));

        var pack = await LoadPackFullAsync(shipmentId);
        if (pack == null)
        {
            pack = await InitializePackFromShipmentAsync(shipment);
            await _context.ExportDocumentPacks.AddAsync(pack);
            await _context.SaveChangesAsync();
            pack = await LoadPackFullAsync(shipmentId);
        }

        var userName = User.Identity?.Name ?? "admin";

        // 1. Update Pack Header & Party B & Articles
        pack!.CompanyProfileId = dto.CompanyProfileId ?? pack.CompanyProfileId;
        pack.ContractNo = string.IsNullOrWhiteSpace(dto.ContractNo) ? shipment.ShipmentCode : dto.ContractNo.Trim();
        pack.DocumentDate = ToUtcDate(dto.DocumentDate) ?? DateTime.UtcNow;
        pack.PackingDate = ToUtcDate(dto.PackingDate);
        pack.SailingDate = ToUtcDate(dto.SailingDate);
        pack.PortOfLoading = dto.PortOfLoading?.Trim();
        pack.PortOfDestination = dto.PortOfDestination?.Trim();
        pack.ShippingTerm = dto.ShippingTerm?.Trim();
        pack.ContainerNo = dto.ContainerNo?.Trim();
        pack.SealNo = dto.SealNo?.Trim();
        pack.NmPkgNo = dto.NmPkgNo?.Trim();
        pack.HideCno = dto.HideCno;
        pack.CommodityHeader = string.IsNullOrWhiteSpace(dto.CommodityHeader) ? "100% POLYESTER YARN" : dto.CommodityHeader.Trim();
        pack.MarksPrefix = dto.MarksPrefix?.Trim();

        pack.DeliveryNoteNo = dto.DeliveryNoteNo?.Trim();
        pack.DeliveryDate = dto.DeliveryDate?.Trim();
        pack.PoNo = dto.PoNo?.Trim();
        pack.LicensePlate = dto.LicensePlate?.Trim();
        pack.DeliveryCustomerName = dto.DeliveryCustomerName?.Trim();
        pack.DeliveryTaxCode = dto.DeliveryTaxCode?.Trim();
        pack.DeliveryAddress = dto.DeliveryAddress?.Trim();
        pack.DeliveryTel = dto.DeliveryTel?.Trim();
        pack.DeliveryFax = dto.DeliveryFax?.Trim();

        pack.BuyerCompanyName = dto.BuyerCompanyName?.Trim();
        pack.BuyerAddress = dto.BuyerAddress?.Trim();
        pack.BuyerTel = dto.BuyerTel?.Trim();
        pack.BuyerFax = dto.BuyerFax?.Trim();
        pack.BuyerBankAccount = dto.BuyerBankAccount?.Trim();
        pack.BuyerBankName = dto.BuyerBankName?.Trim();
        pack.BuyerBankAddress = dto.BuyerBankAddress?.Trim();
        pack.BuyerRepresentative = dto.BuyerRepresentative?.Trim();

        pack.Art2Title = dto.Art2Title?.Trim();
        pack.Art2Body = dto.Art2Body;
        pack.Art3Title = dto.Art3Title?.Trim();
        pack.Art3Body = dto.Art3Body;
        pack.Art4Title = dto.Art4Title?.Trim();
        pack.Art4Body = dto.Art4Body;
        pack.Notes = dto.Notes?.Trim();
        pack.UpdatedBy = userName;
        pack.UpdatedAt = DateTime.UtcNow;

        // 2. Replace Lots + Cartons cleanly with recalculated totals (enforce fixed UnitPrice from Giá Bán Ra!)
        var officialSalePrices = await LoadCustomerSalePricesAsync(shipment);
        var incomingLots = dto.Lots ?? new List<ExportPackingLotDto>();
        foreach (var lDto in incomingLots)
        {
            var matchedPrice = ResolveOfficialSalePrice(officialSalePrices, lDto.ProductId, lDto.ItemCode, lDto.GoodsName, shipment.Currency);
            if (matchedPrice.HasValue)
            {
                lDto.UnitPrice = matchedPrice.Value;
            }
            else
            {
                // Keep previously persisted lot price if existing lot (prevent manual price tampering)
                var prevLot = pack.Lots.FirstOrDefault(pl =>
                    (lDto.Id != Guid.Empty && pl.Id == lDto.Id) ||
                    (lDto.ShipmentItemId.HasValue && pl.ShipmentItemId == lDto.ShipmentItemId));
                if (prevLot != null && prevLot.UnitPrice > 0)
                    lDto.UnitPrice = prevLot.UnitPrice;
            }
        }
        ReplacePackLots(pack, incomingLots, userName);

        // 3. Optionally persist Party B bank & contract articles back to Customer master data
        if (dto.SaveTermsToCustomer && shipment.Customer != null)
        {
            var cus = shipment.Customer;
            if (!string.IsNullOrWhiteSpace(pack.BuyerAddress)) cus.Address = pack.BuyerAddress;
            if (!string.IsNullOrWhiteSpace(pack.BuyerTel)) cus.Phone = pack.BuyerTel;
            if (!string.IsNullOrWhiteSpace(pack.BuyerFax)) cus.Fax = pack.BuyerFax;
            if (!string.IsNullOrWhiteSpace(pack.BuyerBankAccount)) cus.BankAccount = pack.BuyerBankAccount;
            if (!string.IsNullOrWhiteSpace(pack.BuyerBankName)) cus.BankName = pack.BuyerBankName;
            if (!string.IsNullOrWhiteSpace(pack.BuyerBankAddress)) cus.BankAddress = pack.BuyerBankAddress;
            if (!string.IsNullOrWhiteSpace(pack.BuyerRepresentative)) cus.Representative = pack.BuyerRepresentative;
            if (!string.IsNullOrWhiteSpace(pack.PortOfDestination)) cus.DefaultPortOfDestination = pack.PortOfDestination;
            if (!string.IsNullOrWhiteSpace(pack.ShippingTerm)) cus.DefaultShippingTerm = pack.ShippingTerm;
            cus.ContractArt2Title = pack.Art2Title;
            cus.ContractArt2Body = pack.Art2Body;
            cus.ContractArt3Title = pack.Art3Title;
            cus.ContractArt3Body = pack.Art3Body;
            cus.ContractArt4Title = pack.Art4Title;
            cus.ContractArt4Body = pack.Art4Body;
            cus.UpdatedBy = userName;
            cus.UpdatedAt = DateTime.UtcNow;
        }

        // 4. Sync Pack back to Shipment, ShipmentItems, linked Invoices & PackingLists!
        await SyncPackToShipmentAsync(pack, shipment, userName);

        await _context.SaveChangesAsync();

        var reloaded = await LoadPackFullAsync(shipmentId);
        var seller = await ResolveSellerAsync(reloaded!.CompanyProfileId);
        return Ok(ApiResponse<ExportDocumentPackDto>.Ok(
            MapPackToDto(reloaded, shipment, seller),
            "Đã lưu bộ chứng từ xuất khẩu và đồng bộ số lượng / số kiện / mã hợp đồng về lô hàng!"));
    }

    // -------------------------------------------------------------------------
    // GET /api/export-packs/{shipmentId}/download-xlsm — Export .xlsm with Formulas + Macros
    // -------------------------------------------------------------------------
    [HttpGet("{shipmentId:guid}/download-xlsm")]
    public async Task<IActionResult> DownloadXlsm(Guid shipmentId)
    {
        var shipment = await LoadShipmentFullAsync(shipmentId);
        if (shipment == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng."));

        var pack = await LoadPackFullAsync(shipmentId);
        if (pack == null)
        {
            pack = await InitializePackFromShipmentAsync(shipment);
            await _context.ExportDocumentPacks.AddAsync(pack);
            await _context.SaveChangesAsync();
            pack = await LoadPackFullAsync(shipmentId);
        }
        else if (shipment.Status != ShipmentStatus.Completed)
        {
            var (reconciled, _, _) = await ReconcilePackFromShipmentItemsAsync(
                _context, _excelService, pack, shipment, User.Identity?.Name ?? "admin", forceSyncAll: false);
            if (reconciled)
            {
                await _context.SaveChangesAsync();
                pack = await LoadPackFullAsync(shipmentId);
            }
        }

        if (shipment.Status != ShipmentStatus.Completed && shipment.Customer != null &&
            !string.IsNullOrWhiteSpace(shipment.Customer.DefaultPortOfDestination) &&
            IsEmptyOrLegacyTokyoPort(pack!.PortOfDestination))
        {
            pack.PortOfDestination = shipment.Customer.DefaultPortOfDestination.Trim();
            if (IsEmptyOrLegacyTokyoPort(shipment.PortOfDischarge))
                shipment.PortOfDischarge = pack.PortOfDestination;
            await _context.SaveChangesAsync();
        }

        var seller = await ResolveSellerAsync(pack!.CompanyProfileId);
        var bytes = _excelService.GenerateXlsm(pack, seller, TemplatePath);

        var safeCode = Regex.Replace(string.IsNullOrWhiteSpace(pack.ContractNo) ? shipment.ShipmentCode : pack.ContractNo, @"[^A-Za-z0-9_\-]", "_");
        var fileName = $"{safeCode}_ExportPack.xlsm";

        return File(bytes, "application/vnd.ms-excel.sheet.macroEnabled.12", fileName);
    }

    // -------------------------------------------------------------------------
    // POST /api/export-packs/{shipmentId}/upload-excel — Import .xlsm/.xlsx + Sync Shipment + Keep Last 3 History
    // -------------------------------------------------------------------------
    [HttpPost("{shipmentId:guid}/upload-excel")]
    [RequestSizeLimit(16 * 1024 * 1024)]
    public async Task<IActionResult> UploadExcel(Guid shipmentId, [FromForm] IFormFile file)
    {
        if (file == null || file.Length == 0)
            return BadRequest(ApiResponse<object>.Error("Vui lòng chọn tệp Excel (.xlsm hoặc .xlsx)."));

        // Copy uploaded stream into memory & enforce strict 15 MB + ZIP magic-byte validation
        if (file.Length > FileUploadValidator.MaxFileSizeBytes)
            return BadRequest(ApiResponse<object>.Error($"Dung lượng tệp Excel vượt quá giới hạn tối đa {FileUploadValidator.MaxFileSizeMB}MB."));

        using var ms = new MemoryStream();
        await file.CopyToAsync(ms);
        ms.Position = 0;

        var (isValid, validationError, safeFileName, _) = FileUploadValidator.ValidateDocument(
            ms, file.FileName, ms.Length, excelOnly: true);
        if (!isValid)
            return BadRequest(ApiResponse<object>.Error(validationError));

        var shipment = await LoadShipmentFullAsync(shipmentId);
        if (shipment == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng."));

        if (shipment.Status == ShipmentStatus.Completed)
            return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể ghi đè từ Excel. Vui lòng mở khóa lô hàng trước khi sửa."));

        var pack = await LoadPackFullAsync(shipmentId);
        if (pack == null)
        {
            pack = await InitializePackFromShipmentAsync(shipment);
            await _context.ExportDocumentPacks.AddAsync(pack);
            await _context.SaveChangesAsync();
            pack = await LoadPackFullAsync(shipmentId);
        }

        ms.Position = 0;

        ParsedExportExcelResult parsed;
        try
        {
            parsed = _excelService.ParseUploadedExcel(ms);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to parse uploaded export pack Excel {FileName} for shipment {ShipmentId}", safeFileName, shipmentId);
            return BadRequest(ApiResponse<object>.Error("Không thể đọc tệp Excel. Vui lòng kiểm tra đúng mẫu chuẩn (.xlsx / .xlsm) và không bị khóa mật khẩu."));
        }

        if (parsed.Lots.Count == 0)
            return BadRequest(ApiResponse<object>.Error("Không tìm thấy dòng hàng (NAME OF GOODS) nào trong sheet DETAIL PACKING LIST."));

        var userName = User.Identity?.Name ?? "admin";

        // Apply parsed metadata (keep existing value if Excel cell was blank)
        if (!string.IsNullOrWhiteSpace(parsed.ContractNo)) pack!.ContractNo = parsed.ContractNo.Trim();
        if (parsed.DocumentDate.HasValue) pack!.DocumentDate = parsed.DocumentDate.Value;
        if (parsed.PackingDate.HasValue) pack!.PackingDate = parsed.PackingDate.Value;
        if (parsed.SailingDate.HasValue) pack!.SailingDate = parsed.SailingDate.Value;
        if (!string.IsNullOrWhiteSpace(parsed.PortOfLoading)) pack!.PortOfLoading = parsed.PortOfLoading;
        if (!string.IsNullOrWhiteSpace(parsed.PortOfDestination)) pack!.PortOfDestination = parsed.PortOfDestination;
        if (!string.IsNullOrWhiteSpace(parsed.ShippingTerm)) pack!.ShippingTerm = parsed.ShippingTerm;
        if (!string.IsNullOrWhiteSpace(parsed.ContainerNo)) pack!.ContainerNo = parsed.ContainerNo;
        if (!string.IsNullOrWhiteSpace(parsed.SealNo)) pack!.SealNo = parsed.SealNo;
        if (parsed.NmPkgNo != null) pack!.NmPkgNo = parsed.NmPkgNo;
        if (parsed.HideCno.HasValue) pack!.HideCno = parsed.HideCno.Value;

        if (!string.IsNullOrWhiteSpace(parsed.BuyerCompanyName)) pack!.BuyerCompanyName = parsed.BuyerCompanyName;
        if (!string.IsNullOrWhiteSpace(parsed.BuyerAddress)) pack!.BuyerAddress = parsed.BuyerAddress;
        if (!string.IsNullOrWhiteSpace(parsed.BuyerTel)) pack!.BuyerTel = parsed.BuyerTel;
        if (!string.IsNullOrWhiteSpace(parsed.BuyerFax)) pack!.BuyerFax = parsed.BuyerFax;
        if (!string.IsNullOrWhiteSpace(parsed.BuyerBankAccount)) pack!.BuyerBankAccount = parsed.BuyerBankAccount;
        if (!string.IsNullOrWhiteSpace(parsed.BuyerBankName)) pack!.BuyerBankName = parsed.BuyerBankName;
        if (!string.IsNullOrWhiteSpace(parsed.BuyerBankAddress)) pack!.BuyerBankAddress = parsed.BuyerBankAddress;
        if (!string.IsNullOrWhiteSpace(parsed.BuyerRepresentative)) pack!.BuyerRepresentative = parsed.BuyerRepresentative;

        if (!string.IsNullOrWhiteSpace(parsed.DeliveryNoteNo)) pack!.DeliveryNoteNo = parsed.DeliveryNoteNo;
        if (!string.IsNullOrWhiteSpace(parsed.DeliveryDate)) pack!.DeliveryDate = parsed.DeliveryDate;
        if (!string.IsNullOrWhiteSpace(parsed.PoNo)) pack!.PoNo = parsed.PoNo;
        if (!string.IsNullOrWhiteSpace(parsed.LicensePlate)) pack!.LicensePlate = parsed.LicensePlate;
        if (!string.IsNullOrWhiteSpace(parsed.DeliveryCustomerName)) pack!.DeliveryCustomerName = parsed.DeliveryCustomerName;
        if (!string.IsNullOrWhiteSpace(parsed.DeliveryTaxCode)) pack!.DeliveryTaxCode = parsed.DeliveryTaxCode;
        if (!string.IsNullOrWhiteSpace(parsed.DeliveryAddress)) pack!.DeliveryAddress = parsed.DeliveryAddress;
        if (!string.IsNullOrWhiteSpace(parsed.DeliveryTel)) pack!.DeliveryTel = parsed.DeliveryTel;
        if (!string.IsNullOrWhiteSpace(parsed.DeliveryFax)) pack!.DeliveryFax = parsed.DeliveryFax;

        if (!string.IsNullOrWhiteSpace(parsed.Art2Title)) pack!.Art2Title = parsed.Art2Title;
        if (!string.IsNullOrWhiteSpace(parsed.Art2Body)) pack!.Art2Body = parsed.Art2Body;
        if (!string.IsNullOrWhiteSpace(parsed.Art3Title)) pack!.Art3Title = parsed.Art3Title;
        if (!string.IsNullOrWhiteSpace(parsed.Art3Body)) pack!.Art3Body = parsed.Art3Body;
        if (!string.IsNullOrWhiteSpace(parsed.Art4Title)) pack!.Art4Title = parsed.Art4Title;
        if (!string.IsNullOrWhiteSpace(parsed.Art4Body)) pack!.Art4Body = parsed.Art4Body;

        // Preserve existing ShipmentItemId/ProductId mapping where ItemCode or GoodsName matches
        var existingLots = pack!.Lots.ToList();
        foreach (var newLot in parsed.Lots)
        {
            var matched = existingLots.FirstOrDefault(e =>
                (!string.IsNullOrWhiteSpace(newLot.ItemCode) && string.Equals(e.ItemCode, newLot.ItemCode, StringComparison.OrdinalIgnoreCase)) ||
                string.Equals(e.GoodsName, newLot.GoodsName, StringComparison.OrdinalIgnoreCase));
            if (matched != null)
            {
                newLot.ProductId = matched.ProductId;
                newLot.ShipmentItemId = matched.ShipmentItemId;
            }
        }

        ReplacePackLots(pack, parsed.Lots, userName);
        pack.UpdatedBy = userName;
        pack.UpdatedAt = DateTime.UtcNow;

        // Sync back to Shipment, ShipmentItems, linked Invoices & PackingLists!
        await SyncPackToShipmentAsync(pack, shipment, userName);

        // Persist uploaded file to storage & keep ONLY last 3 versions!
        ms.Position = 0;
        var savedRelPath = await _fileService.SaveFileAsync(ms, safeFileName, Path.Combine("ExportPacks", shipmentId.ToString("N")));

        var nextVersion = (pack.UploadHistories.Any() ? pack.UploadHistories.Max(h => h.VersionNumber) : 0) + 1;
        var snapshotDto = BuildSaveSnapshot(pack);

        var historyRecord = new ExportPackUploadHistory
        {
            Id = Guid.NewGuid(),
            ExportDocumentPackId = pack.Id,
            VersionNumber = nextVersion,
            OriginalFileName = safeFileName,
            StoredFilePath = savedRelPath,
            FileSize = file.Length,
            LotCount = pack.Lots.Count,
            TotalCartons = pack.Lots.Sum(l => l.CartonCount),
            TotalNetWeight = pack.Lots.Sum(l => l.TotalNetWeight),
            TotalGrossWeight = pack.Lots.Sum(l => l.TotalGrossWeight),
            TotalValue = pack.Lots.Sum(l => l.TotalAmount),
            SnapshotJson = JsonSerializer.Serialize(snapshotDto, JsonOpts),
            UploadedBy = userName,
            UploadedAt = DateTime.UtcNow,
            CreatedBy = userName,
            CreatedAt = DateTime.UtcNow
        };
        await _context.ExportPackUploadHistories.AddAsync(historyRecord);
        await _context.SaveChangesAsync();

        // Keep strictly the 3 most recent uploads per shipment
        var allHistories = await _context.ExportPackUploadHistories
            .Where(h => h.ExportDocumentPackId == pack.Id)
            .OrderByDescending(h => h.UploadedAt)
            .ThenByDescending(h => h.VersionNumber)
            .ToListAsync();

        if (allHistories.Count > 3)
        {
            var toRemove = allHistories.Skip(3).ToList();
            foreach (var old in toRemove)
            {
                try { await _fileService.DeleteFileAsync(old.StoredFilePath); } catch { /* ignore */ }
            }
            _context.ExportPackUploadHistories.RemoveRange(toRemove);
            await _context.SaveChangesAsync();
        }

        var reloaded = await LoadPackFullAsync(shipmentId);
        var seller = await ResolveSellerAsync(reloaded!.CompanyProfileId);
        return Ok(ApiResponse<ExportDocumentPackDto>.Ok(
            MapPackToDto(reloaded, shipment, seller),
            $"Đã nạp tệp '{file.FileName}' (Lần #{nextVersion}: {historyRecord.TotalCartons} thùng · {historyRecord.TotalNetWeight:N2} kg) và cập nhật đồng bộ vào lô hàng xuất khẩu!"));
    }

    // -------------------------------------------------------------------------
    // GET /api/export-packs/{shipmentId}/history/{historyId}/download
    // -------------------------------------------------------------------------
    [HttpGet("{shipmentId:guid}/history/{historyId:guid}/download")]
    public async Task<IActionResult> DownloadHistoryFile(Guid shipmentId, Guid historyId)
    {
        var hist = await _context.ExportPackUploadHistories
            .AsNoTracking()
            .Include(h => h.ExportDocumentPack)
            .FirstOrDefaultAsync(h => h.Id == historyId && h.ExportDocumentPack.ShipmentId == shipmentId);
        if (hist == null)
            return NotFound(ApiResponse<object>.Error("Không tìm thấy lịch sử tải lên."));

        try
        {
            var (stream, contentType, _) = await _fileService.GetFileAsync(hist.StoredFilePath);
            return File(stream, contentType, hist.OriginalFileName);
        }
        catch (FileNotFoundException)
        {
            return NotFound(ApiResponse<object>.Error("Tệp gốc không còn tồn tại trên máy chủ."));
        }
    }

    // -------------------------------------------------------------------------
    // POST /api/export-packs/{shipmentId}/history/{historyId}/restore
    // -------------------------------------------------------------------------
    [HttpPost("{shipmentId:guid}/history/{historyId:guid}/restore")]
    public async Task<IActionResult> RestoreHistoryVersion(Guid shipmentId, Guid historyId)
    {
        var shipment = await LoadShipmentFullAsync(shipmentId);
        if (shipment == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng."));
        if (shipment.Status == ShipmentStatus.Completed)
            return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể khôi phục bộ chứng từ. Vui lòng mở khóa lô hàng trước khi sửa."));

        var hist = await _context.ExportPackUploadHistories
            .Include(h => h.ExportDocumentPack)
            .FirstOrDefaultAsync(h => h.Id == historyId && h.ExportDocumentPack.ShipmentId == shipmentId);
        if (hist == null || string.IsNullOrWhiteSpace(hist.SnapshotJson))
            return NotFound(ApiResponse<object>.Error("Không có dữ liệu snapshot cho phiên bản này."));

        var snap = JsonSerializer.Deserialize<SaveExportDocumentPackDto>(hist.SnapshotJson, JsonOpts);
        if (snap == null) return BadRequest(ApiResponse<object>.Error("Dữ liệu snapshot không hợp lệ."));

        var pack = await LoadPackFullAsync(shipmentId);
        if (pack == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy bộ chứng từ."));

        var userName = User.Identity?.Name ?? "admin";
        pack.ContractNo = snap.ContractNo;
        pack.DocumentDate = ToUtcDate(snap.DocumentDate) ?? pack.DocumentDate;
        pack.PackingDate = ToUtcDate(snap.PackingDate);
        pack.SailingDate = ToUtcDate(snap.SailingDate);
        pack.PortOfLoading = snap.PortOfLoading;
        pack.PortOfDestination = snap.PortOfDestination;
        pack.ShippingTerm = snap.ShippingTerm;
        pack.ContainerNo = snap.ContainerNo;
        pack.SealNo = snap.SealNo;
        pack.NmPkgNo = snap.NmPkgNo;
        pack.HideCno = snap.HideCno;
        pack.BuyerCompanyName = snap.BuyerCompanyName;
        pack.BuyerAddress = snap.BuyerAddress;
        pack.BuyerTel = snap.BuyerTel;
        pack.BuyerFax = snap.BuyerFax;
        pack.BuyerBankAccount = snap.BuyerBankAccount;
        pack.BuyerBankName = snap.BuyerBankName;
        pack.BuyerBankAddress = snap.BuyerBankAddress;
        pack.BuyerRepresentative = snap.BuyerRepresentative;
        pack.Art2Title = snap.Art2Title;
        pack.Art2Body = snap.Art2Body;
        pack.Art3Title = snap.Art3Title;
        pack.Art3Body = snap.Art3Body;
        pack.Art4Title = snap.Art4Title;
        pack.Art4Body = snap.Art4Body;
        pack.UpdatedBy = userName;
        pack.UpdatedAt = DateTime.UtcNow;

        ReplacePackLots(pack, snap.Lots ?? new List<ExportPackingLotDto>(), userName);
        await SyncPackToShipmentAsync(pack, shipment, userName);
        await _context.SaveChangesAsync();

        var reloaded = await LoadPackFullAsync(shipmentId);
        var seller = await ResolveSellerAsync(reloaded!.CompanyProfileId);
        return Ok(ApiResponse<ExportDocumentPackDto>.Ok(
            MapPackToDto(reloaded, shipment, seller),
            $"Đã khôi phục dữ liệu từ bản upload #{hist.VersionNumber} ({hist.OriginalFileName})!"));
    }

    // -------------------------------------------------------------------------
    // POST /api/export-packs/{shipmentId}/sync-buyer — Pull latest Party B info & Articles from Customer
    // -------------------------------------------------------------------------
    [HttpPost("{shipmentId:guid}/sync-buyer")]
    public async Task<IActionResult> SyncBuyerFromCustomer(Guid shipmentId)
    {
        var shipment = await LoadShipmentFullAsync(shipmentId);
        if (shipment == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng."));
        if (shipment.Status == ShipmentStatus.Completed)
            return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể đồng bộ chỉnh sửa bộ chứng từ. Vui lòng mở khóa lô hàng trước khi sửa."));
        if (shipment.Customer == null) return BadRequest(ApiResponse<object>.Error("Lô hàng chưa gắn Khách hàng (Bên B)."));

        var pack = await LoadPackFullAsync(shipmentId);
        if (pack == null) return NotFound(ApiResponse<object>.Error("Chưa khởi tạo bộ chứng từ."));

        ApplyCustomerToPack(pack, shipment.Customer, overwritePortAndTerm: true);
        if (!string.IsNullOrWhiteSpace(pack.PortOfDestination))
            shipment.PortOfDischarge = pack.PortOfDestination;
        pack.UpdatedBy = User.Identity?.Name ?? "admin";
        pack.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();

        var seller = await ResolveSellerAsync(pack.CompanyProfileId);
        return Ok(ApiResponse<ExportDocumentPackDto>.Ok(
            MapPackToDto(pack, shipment, seller),
            $"Đã đồng bộ thông tin ngân hàng & điều khoản từ khách hàng '{shipment.Customer.CompanyName}'!"));
    }

    // -------------------------------------------------------------------------
    // POST /api/export-packs/{shipmentId}/sync-items-from-shipment — Pull new ShipmentItems into Pack
    // -------------------------------------------------------------------------
    [HttpPost("{shipmentId:guid}/sync-items-from-shipment")]
    public async Task<IActionResult> SyncItemsFromShipment(Guid shipmentId)
    {
        var shipment = await LoadShipmentFullAsync(shipmentId);
        if (shipment == null) return NotFound(ApiResponse<object>.Error("Không tìm thấy lô hàng."));
        if (shipment.Status == ShipmentStatus.Completed)
            return BadRequest(ApiResponse<object>.Error("Lô hàng đã hoàn thành (đã chốt sổ), không thể đồng bộ chỉnh sửa bộ chứng từ. Vui lòng mở khóa lô hàng trước khi sửa."));
        var pack = await LoadPackFullAsync(shipmentId);
        if (pack == null)
        {
            pack = await InitializePackFromShipmentAsync(shipment);
            await _context.ExportDocumentPacks.AddAsync(pack);
            await _context.SaveChangesAsync();
            pack = await LoadPackFullAsync(shipmentId);
            var seller0 = await ResolveSellerAsync(pack!.CompanyProfileId);
            return Ok(ApiResponse<ExportDocumentPackDto>.Ok(MapPackToDto(pack, shipment, seller0), "Đã khởi tạo bộ chứng từ từ lô hàng!"));
        }

        var userName = User.Identity?.Name ?? "admin";
        var (changed, addedCount, updatedCount) = await ReconcilePackFromShipmentItemsAsync(
            _context, _excelService, pack, shipment, userName, forceSyncAll: true);

        if (changed)
            await _context.SaveChangesAsync();

        var reloaded = await LoadPackFullAsync(shipmentId);
        var seller = await ResolveSellerAsync(reloaded!.CompanyProfileId);
        var msg = (addedCount, updatedCount) switch
        {
            ( > 0, > 0) => $"Đã bổ sung {addedCount} mặt hàng mới và cập nhật số kiện/đơn giá cho {updatedCount} mặt hàng từ Lô XK!",
            ( > 0, 0) => $"Đã bổ sung {addedCount} mặt hàng mới từ Lô hàng vào Detail Packing List!",
            (0, > 0) => $"Đã đồng bộ lại số kiện / đơn giá cho {updatedCount} mặt hàng từ Lô hàng xuất khẩu!",
            _ => "Toàn bộ sản phẩm & số kiện đã khớp 100% với Lô hàng xuất khẩu."
        };
        return Ok(ApiResponse<ExportDocumentPackDto>.Ok(MapPackToDto(reloaded, shipment, seller), msg));
    }

    // -------------------------------------------------------------------------
    // SHARED RECONCILER — Keeps ExportDocumentPack in sync when ShipmentItems change (e.g. Packages 1 -> 12)
    // -------------------------------------------------------------------------
    internal static async Task<(bool Changed, int AddedCount, int UpdatedCount)> ReconcilePackFromShipmentItemsAsync(
        AppDbContext context,
        IExportPackExcelService excelService,
        ExportDocumentPack pack,
        Shipment shipment,
        string userName,
        bool forceSyncAll)
    {
        bool changed = false;
        int addedCount = 0;
        int updatedCount = 0;

        var packLastTouched = pack.UpdatedAt ?? pack.CreatedAt;
        var shipmentLastTouched = shipment.UpdatedAt ?? shipment.CreatedAt;
        bool shipmentNewer = shipmentLastTouched > packLastTouched.AddSeconds(1);

        int maxCarton = pack.Lots.SelectMany(l => l.Cartons).Select(c => c.CartonNo).DefaultIfEmpty(0).Max();
        int nextOrder = pack.Lots.Select(l => l.LotOrder).DefaultIfEmpty(0).Max();
        var usedLotIds = new HashSet<Guid>();

        var orderedItems = shipment.Items
            .Where(i => !i.IsDeleted)
            .OrderBy(i => i.SortOrder)
            .ThenBy(i => i.CreatedAt)
            .ToList();

        foreach (var item in orderedItems)
        {
            var sku = item.Product?.SKU ?? "";
            var matchedLot = pack.Lots.FirstOrDefault(l =>
                !usedLotIds.Contains(l.Id) &&
                ((l.ShipmentItemId.HasValue && l.ShipmentItemId == item.Id) ||
                 (l.ProductId.HasValue && l.ProductId == item.ProductId) ||
                 (!string.IsNullOrWhiteSpace(sku) && string.Equals(l.ItemCode, sku, StringComparison.OrdinalIgnoreCase))));

            int targetPkgs = ResolvePackagesCount(item);

            if (matchedLot != null)
            {
                usedLotIds.Add(matchedLot.Id);
                if (matchedLot.ShipmentItemId != item.Id)
                {
                    matchedLot.ShipmentItemId = item.Id;
                }

                bool lotAllEmpty = matchedLot.Cartons.Count == 0 ||
                                   matchedLot.Cartons.All(c => c.NetWeight == 0m && c.GrossWeight == 0m);
                bool shouldSyncLot = forceSyncAll || shipmentNewer || lotAllEmpty;

                if (shouldSyncLot)
                {
                    bool lotChanged = false;

                    if (item.UnitPrice.HasValue && item.UnitPrice.Value > 0 && matchedLot.UnitPrice != item.UnitPrice.Value)
                    {
                        matchedLot.UnitPrice = item.UnitPrice.Value;
                        matchedLot.TotalAmount = Math.Round(matchedLot.TotalNetWeight * matchedLot.UnitPrice, 4);
                        lotChanged = true;
                    }

                    if (targetPkgs > 0 && targetPkgs != matchedLot.Cartons.Count)
                    {
                        if (targetPkgs > matchedLot.Cartons.Count)
                        {
                            int toAdd = targetPkgs - matchedLot.Cartons.Count;
                            int nextSort = matchedLot.Cartons.Select(c => c.SortOrder).DefaultIfEmpty(0).Max();
                            for (int i = 0; i < toAdd; i++)
                            {
                                maxCarton++;
                                nextSort++;
                                var ct = new ExportPackingCarton
                                {
                                    Id = Guid.NewGuid(),
                                    ExportPackingLotId = matchedLot.Id,
                                    CartonNo = maxCarton,
                                    SortOrder = nextSort,
                                    NetWeight = 0m,
                                    GrossWeight = 0m,
                                    ColorBelt = matchedLot.ColorBelt,
                                    ColorCone = matchedLot.ColorCone,
                                    WeightPerCone = matchedLot.WeightPerCone,
                                    CreatedBy = userName,
                                    CreatedAt = DateTime.UtcNow
                                };
                                matchedLot.Cartons.Add(ct);
                                await context.ExportPackingCartons.AddAsync(ct);
                            }
                            lotChanged = true;
                        }
                        else if (forceSyncAll || lotAllEmpty)
                        {
                            int toRemoveCount = matchedLot.Cartons.Count - targetPkgs;
                            var candidates = matchedLot.Cartons
                                .OrderByDescending(c => c.NetWeight == 0m && c.GrossWeight == 0m)
                                .ThenByDescending(c => c.SortOrder)
                                .ThenByDescending(c => c.CartonNo)
                                .Take(toRemoveCount)
                                .ToList();

                            foreach (var rm in candidates)
                            {
                                matchedLot.Cartons.Remove(rm);
                                context.ExportPackingCartons.Remove(rm);
                            }
                            lotChanged = true;
                        }

                        if (lotChanged)
                        {
                            var sortedCartons = matchedLot.Cartons.OrderBy(c => c.SortOrder).ThenBy(c => c.CartonNo).ToList();
                            matchedLot.CartonCount = sortedCartons.Count;
                            matchedLot.CartonRangeText = excelService.FormatCartonRanges(sortedCartons.Select(c => c.CartonNo));
                            matchedLot.TotalNetWeight = Math.Round(sortedCartons.Sum(c => c.NetWeight), 4);
                            matchedLot.TotalGrossWeight = Math.Round(sortedCartons.Sum(c => c.GrossWeight), 4);
                            matchedLot.TotalAmount = Math.Round(matchedLot.TotalNetWeight * matchedLot.UnitPrice, 4);
                        }
                    }

                    if (lotChanged)
                    {
                        matchedLot.UpdatedBy = userName;
                        matchedLot.UpdatedAt = DateTime.UtcNow;
                        changed = true;
                        updatedCount++;
                    }
                }
                continue;
            }

            int pkgCount = targetPkgs > 0 ? targetPkgs : 1;
            var newLot = new ExportPackingLot
            {
                Id = Guid.NewGuid(),
                ExportDocumentPackId = pack.Id,
                ShipmentItemId = item.Id,
                ProductId = item.ProductId,
                LotOrder = ++nextOrder,
                GoodsName = !string.IsNullOrWhiteSpace(item.Product?.NameEn) ? item.Product!.NameEn! : (item.Product?.Name ?? "100% POLYESTER YARN"),
                ItemCode = item.Product?.SKU,
                ChineseName = item.Product?.NameVi,
                UnitPrice = item.UnitPrice ?? 0m,
                ColorBelt = "",
                ColorCone = item.Product?.Specification?.Color ?? "",
                WeightPerCone = item.Product?.Specification?.WeightPerUnit ?? 0m,
                CartonCount = pkgCount,
                CreatedBy = userName,
                CreatedAt = DateTime.UtcNow
            };
            var cartonNos = new List<int>();
            for (int c = 1; c <= pkgCount; c++)
            {
                maxCarton++;
                cartonNos.Add(maxCarton);
                newLot.Cartons.Add(new ExportPackingCarton
                {
                    Id = Guid.NewGuid(),
                    ExportPackingLotId = newLot.Id,
                    CartonNo = maxCarton,
                    SortOrder = c,
                    NetWeight = 0m,
                    GrossWeight = 0m,
                    ColorBelt = newLot.ColorBelt,
                    ColorCone = newLot.ColorCone,
                    WeightPerCone = newLot.WeightPerCone,
                    CreatedBy = userName,
                    CreatedAt = DateTime.UtcNow
                });
            }
            newLot.CartonRangeText = excelService.FormatCartonRanges(cartonNos);
            pack.Lots.Add(newLot);
            await context.ExportPackingLots.AddAsync(newLot);
            usedLotIds.Add(newLot.Id);
            addedCount++;
            changed = true;
        }

        if (forceSyncAll)
        {
            var removedLots = pack.Lots.Where(l => !usedLotIds.Contains(l.Id)).ToList();
            foreach (var rl in removedLots)
            {
                if (rl.Cartons.Count > 0) context.ExportPackingCartons.RemoveRange(rl.Cartons);
                pack.Lots.Remove(rl);
                context.ExportPackingLots.Remove(rl);
                changed = true;
            }
        }

        if (changed)
        {
            bool allDraft = pack.Lots.SelectMany(l => l.Cartons).All(c => c.NetWeight == 0m && c.GrossWeight == 0m);
            if (allDraft)
            {
                int seq = 0;
                int lotOrd = 0;
                foreach (var lot in pack.Lots.OrderBy(l => l.LotOrder))
                {
                    lot.LotOrder = ++lotOrd;
                    int s = 0;
                    var nos = new List<int>();
                    foreach (var ct in lot.Cartons.OrderBy(c => c.SortOrder).ThenBy(c => c.CartonNo))
                    {
                        ct.CartonNo = ++seq;
                        ct.SortOrder = ++s;
                        nos.Add(ct.CartonNo);
                    }
                    lot.CartonCount = nos.Count;
                    lot.CartonRangeText = excelService.FormatCartonRanges(nos);
                }
            }

            pack.UpdatedBy = userName;
            pack.UpdatedAt = DateTime.UtcNow;
        }

        return (changed, addedCount, updatedCount);
    }

    // =========================================================================
    // INTERNAL CORE ENGINE — INITIALIZE, REPLACE, SYNC BACK TO SHIPMENT
    // =========================================================================
    private async Task<Shipment?> LoadShipmentFullAsync(Guid shipmentId)
    {
        return await _context.Shipments
            .AsSplitQuery()
            .Include(s => s.Customer)
            .Include(s => s.Supplier)
            .Include(s => s.Items).ThenInclude(i => i.Product).ThenInclude(p => p.Specification)
            .Include(s => s.Invoices).ThenInclude(inv => inv.Items)
            .Include(s => s.PackingLists)
            .Include(s => s.Containers)
            .Include(s => s.Bookings)
            .FirstOrDefaultAsync(s => s.Id == shipmentId);
    }

    private async Task<ExportDocumentPack?> LoadPackFullAsync(Guid shipmentId)
    {
        return await _context.ExportDocumentPacks
            .AsSplitQuery()
            .Include(p => p.CompanyProfile)
            .Include(p => p.Lots.OrderBy(l => l.LotOrder))
                .ThenInclude(l => l.Cartons.OrderBy(c => c.SortOrder).ThenBy(c => c.CartonNo))
            .Include(p => p.UploadHistories.OrderByDescending(h => h.UploadedAt).ThenByDescending(h => h.VersionNumber))
            .FirstOrDefaultAsync(p => p.ShipmentId == shipmentId);
    }

    private async Task<CompanyProfile> ResolveSellerAsync(Guid? companyProfileId)
    {
        CompanyProfile? seller = null;
        if (companyProfileId.HasValue)
        {
            seller = await _context.CompanyProfiles.FirstOrDefaultAsync(c => c.Id == companyProfileId.Value);
        }
        seller ??= await _context.CompanyProfiles
            .OrderByDescending(c => c.IsDefault)
            .ThenBy(c => c.CreatedAt)
            .FirstOrDefaultAsync();

        return seller ?? new CompanyProfile
        {
            CompanyName = "HIEP LOI CO., LTD",
            CompanyNameCn = "越南協利撚線有限公司",
            TaxCode = "3701609885",
            AddressLine1 = "NO. 23A, STREET NO. 3, VIETNAM - SINGAPORE INDUSTRIAL PARK II,",
            AddressLine2 = "BINH DUONG INDUSTRIAL - SERVICE - URBAN COMPLEX, BINH DUONG WARD, HO CHI MINH CITY, VIETNAM",
            ShortAddress = "No. 23A, Street No. 3, VSIP II, Binh Duong, HCMC, Vietnam",
            Tel = "+84-274-3865 168",
            Fax = "+84-274-3865 138",
            BankAccount = "920.10.000.881.81",
            BankName = "FIRST COMMERCIAL BANK HCM",
            BankAddress = "76A Le Lai St., Ben Thanh Ward, Ho Chi Minh City, Vietnam",
            Representative = "WU PEI YAO",
            DefaultMarksPrefix = "H.L",
            DefaultPortOfLoading = "HO CHI MINH CITY, VIETNAM"
        };
    }

    private async Task<ExportDocumentPack> InitializePackFromShipmentAsync(Shipment shipment)
    {
        var seller = await ResolveSellerAsync(null);
        var userName = User.Identity?.Name ?? "admin";
        var existingContract = shipment.Invoices.FirstOrDefault(i => i.Type == InvoiceType.SalesContract && !i.IsDeleted);
        var existingInv = shipment.Invoices.FirstOrDefault(i => i.Type == InvoiceType.CommercialInvoice && !i.IsDeleted);
        var primaryContainer = shipment.Containers.FirstOrDefault(c => !c.IsDeleted);
        var primaryBooking = shipment.Bookings.FirstOrDefault(b => !b.IsDeleted);

        var defaultContractNo = existingContract?.InvoiceNumber
            ?? existingInv?.InvoiceNumber
            ?? shipment.ShipmentCode;

        var defaultTerm = shipment.Customer?.DefaultShippingTerm;
        if (string.IsNullOrWhiteSpace(defaultTerm))
        {
            var incoterm = shipment.DeliveryTerm?.ToString() ?? shipment.Customer?.DeliveryTerm?.ToString() ?? "CIF";
            var pod = shipment.PortOfDischarge ?? shipment.Customer?.DefaultPortOfDestination ?? "";
            defaultTerm = string.IsNullOrWhiteSpace(pod) ? incoterm : $"{incoterm}/{pod.ToUpperInvariant()}";
        }

        var pack = new ExportDocumentPack
        {
            Id = Guid.NewGuid(),
            ShipmentId = shipment.Id,
            CompanyProfileId = seller.Id != Guid.Empty ? seller.Id : null,
            ContractNo = defaultContractNo,
            DocumentDate = DateTime.SpecifyKind(DateTime.UtcNow.Date, DateTimeKind.Utc),
            PackingDate = DateTime.SpecifyKind(DateTime.UtcNow.Date, DateTimeKind.Utc),
            SailingDate = primaryBooking?.ETD ?? shipment.ExpectedDate,
            PortOfLoading = !string.IsNullOrWhiteSpace(shipment.PortOfLoading) ? shipment.PortOfLoading : (seller.DefaultPortOfLoading ?? "HO CHI MINH CITY, VIETNAM"),
            PortOfDestination = !IsEmptyOrLegacyTokyoPort(shipment.PortOfDischarge)
                ? shipment.PortOfDischarge
                : shipment.Customer?.DefaultPortOfDestination,
            ShippingTerm = defaultTerm,
            ContainerNo = primaryContainer?.ContainerNumber,
            SealNo = primaryContainer?.SealNumber,
            CommodityHeader = "100% POLYESTER YARN",
            MarksPrefix = seller.DefaultMarksPrefix ?? "H.L",
            CreatedBy = userName,
            CreatedAt = DateTime.UtcNow
        };

        if (shipment.Customer != null)
        {
            ApplyCustomerToPack(pack, shipment.Customer);
        }

        // Build Lots + sequential Cartons from Shipment.Items (using item.Packages!)
        int runningCarton = 0;
        int lotOrder = 0;
        foreach (var item in shipment.Items.OrderBy(i => i.SortOrder).ThenBy(i => i.CreatedAt))
        {
            lotOrder++;
            int pkgCount = ResolvePackagesCount(item);
            if (pkgCount <= 0) pkgCount = 1;

            decimal itemNw = item.NetWeight ?? item.Quantity ?? 0m;
            decimal itemGw = item.GrossWeight ?? 0m;
            decimal perCartonNw = (itemNw > 0 && pkgCount > 0) ? Math.Round(itemNw / pkgCount, 2) : 0m;
            decimal perCartonGw = (itemGw > 0 && pkgCount > 0) ? Math.Round(itemGw / pkgCount, 2) : 0m;

            var lot = new ExportPackingLot
            {
                Id = Guid.NewGuid(),
                ExportDocumentPackId = pack.Id,
                ShipmentItemId = item.Id,
                ProductId = item.ProductId,
                LotOrder = lotOrder,
                GoodsName = !string.IsNullOrWhiteSpace(item.Product?.NameEn) ? item.Product!.NameEn! : (item.Product?.Name ?? "100% POLYESTER YARN"),
                ItemCode = item.Product?.SKU,
                ChineseName = item.Product?.NameVi,
                UnitPrice = item.UnitPrice ?? 0m,
                ColorBelt = "",
                ColorCone = item.Product?.Specification?.Color ?? "",
                WeightPerCone = item.Product?.Specification?.WeightPerUnit ?? 0m,
                CartonCount = pkgCount,
                CreatedBy = userName,
                CreatedAt = DateTime.UtcNow
            };

            var cartonNos = new List<int>();
            decimal sumNw = 0m, sumGw = 0m;
            for (int c = 1; c <= pkgCount; c++)
            {
                runningCarton++;
                cartonNos.Add(runningCarton);
                // Keep exact item total on last carton if pre-filled; otherwise 0 (ready for user to enter in Web or Excel!)
                decimal cNw = c == pkgCount && itemNw > 0 ? Math.Max(0, itemNw - sumNw) : perCartonNw;
                decimal cGw = c == pkgCount && itemGw > 0 ? Math.Max(0, itemGw - sumGw) : perCartonGw;
                sumNw += cNw;
                sumGw += cGw;

                lot.Cartons.Add(new ExportPackingCarton
                {
                    Id = Guid.NewGuid(),
                    ExportPackingLotId = lot.Id,
                    CartonNo = runningCarton,
                    SortOrder = c,
                    NetWeight = Math.Round(cNw, 4),
                    GrossWeight = Math.Round(cGw, 4),
                    ColorBelt = lot.ColorBelt,
                    ColorCone = lot.ColorCone,
                    WeightPerCone = lot.WeightPerCone,
                    CreatedBy = userName,
                    CreatedAt = DateTime.UtcNow
                });
            }

            lot.CartonRangeText = _excelService.FormatCartonRanges(cartonNos);
            lot.TotalNetWeight = Math.Round(sumNw, 4);
            lot.TotalGrossWeight = Math.Round(sumGw, 4);
            lot.TotalAmount = Math.Round(sumNw * lot.UnitPrice, 4);

            pack.Lots.Add(lot);
        }

        return pack;
    }

    private static bool IsEmptyOrLegacyTokyoPort(string? port)
    {
        if (string.IsNullOrWhiteSpace(port)) return true;
        var p = port.Trim();
        return string.Equals(p, "Tokyo Port", StringComparison.OrdinalIgnoreCase) ||
               string.Equals(p, "Tokyo Port, Japan", StringComparison.OrdinalIgnoreCase);
    }

    private static void ApplyCustomerToPack(ExportDocumentPack pack, Customer cus, bool overwritePortAndTerm = false)
    {
        pack.BuyerCompanyName = cus.CompanyName;
        pack.BuyerAddress = cus.Address;
        pack.BuyerTel = cus.Phone;
        pack.BuyerFax = cus.Fax;
        pack.BuyerBankAccount = cus.BankAccount;
        pack.BuyerBankName = cus.BankName;
        pack.BuyerBankAddress = cus.BankAddress;
        pack.BuyerRepresentative = !string.IsNullOrWhiteSpace(cus.Representative) ? cus.Representative : cus.ContactPerson;
        if ((overwritePortAndTerm || IsEmptyOrLegacyTokyoPort(pack.PortOfDestination)) && !string.IsNullOrWhiteSpace(cus.DefaultPortOfDestination))
            pack.PortOfDestination = cus.DefaultPortOfDestination.Trim();
        if ((overwritePortAndTerm || string.IsNullOrWhiteSpace(pack.ShippingTerm)) && !string.IsNullOrWhiteSpace(cus.DefaultShippingTerm))
            pack.ShippingTerm = cus.DefaultShippingTerm.Trim();

        pack.Art2Title = string.IsNullOrWhiteSpace(cus.ContractArt2Title) ? "Payment term" : cus.ContractArt2Title;
        pack.Art2Body = cus.ContractArt2Body;
        pack.Art3Title = string.IsNullOrWhiteSpace(cus.ContractArt3Title) ? "Shipment" : cus.ContractArt3Title;
        pack.Art3Body = cus.ContractArt3Body;
        pack.Art4Title = string.IsNullOrWhiteSpace(cus.ContractArt4Title) ? "Other conditions" : cus.ContractArt4Title;
        pack.Art4Body = cus.ContractArt4Body;
    }

    private void ReplacePackLots(ExportDocumentPack pack, List<ExportPackingLotDto> incomingLots, string userName)
    {
        // Remove previous cartons & lots cleanly
        var existingCartons = pack.Lots.SelectMany(l => l.Cartons).ToList();
        if (existingCartons.Count > 0) _context.ExportPackingCartons.RemoveRange(existingCartons);
        if (pack.Lots.Count > 0) _context.ExportPackingLots.RemoveRange(pack.Lots);
        pack.Lots.Clear();

        int order = 0;
        foreach (var lDto in incomingLots)
        {
            order++;
            var lot = new ExportPackingLot
            {
                Id = Guid.NewGuid(),
                ExportDocumentPackId = pack.Id,
                ShipmentItemId = lDto.ShipmentItemId,
                ProductId = lDto.ProductId,
                LotOrder = order,
                GoodsName = string.IsNullOrWhiteSpace(lDto.GoodsName) ? $"Mặt hàng {order}" : lDto.GoodsName.Trim(),
                ItemCode = lDto.ItemCode?.Trim(),
                ChineseName = lDto.ChineseName?.Trim(),
                UnitPrice = lDto.UnitPrice,
                ColorBelt = lDto.ColorBelt?.Trim(),
                ColorCone = lDto.ColorCone?.Trim(),
                WeightPerCone = lDto.WeightPerCone,
                CreatedBy = userName,
                CreatedAt = DateTime.UtcNow
            };

            int sortC = 0;
            var cartonNos = new List<int>();
            decimal sumNw = 0m, sumGw = 0m;

            foreach (var cDto in (lDto.Cartons ?? new List<ExportPackingCartonDto>()).OrderBy(x => x.SortOrder).ThenBy(x => x.CartonNo))
            {
                sortC++;
                var ctNo = cDto.CartonNo > 0 ? cDto.CartonNo : sortC;
                cartonNos.Add(ctNo);
                sumNw += cDto.NetWeight;
                sumGw += cDto.GrossWeight;

                lot.Cartons.Add(new ExportPackingCarton
                {
                    Id = Guid.NewGuid(),
                    ExportPackingLotId = lot.Id,
                    CartonNo = ctNo,
                    SortOrder = sortC,
                    NetWeight = Math.Round(cDto.NetWeight, 4),
                    GrossWeight = Math.Round(cDto.GrossWeight, 4),
                    ColorBelt = string.IsNullOrWhiteSpace(cDto.ColorBelt) ? lot.ColorBelt : cDto.ColorBelt.Trim(),
                    ColorCone = string.IsNullOrWhiteSpace(cDto.ColorCone) ? lot.ColorCone : cDto.ColorCone.Trim(),
                    WeightPerCone = cDto.WeightPerCone != 0 ? cDto.WeightPerCone : lot.WeightPerCone,
                    CreatedBy = userName,
                    CreatedAt = DateTime.UtcNow
                });
            }

            lot.CartonCount = lot.Cartons.Count;
            lot.CartonRangeText = cartonNos.Count > 0 ? _excelService.FormatCartonRanges(cartonNos) : (lDto.CartonRangeText ?? "");
            lot.TotalNetWeight = Math.Round(sumNw, 4);
            lot.TotalGrossWeight = Math.Round(sumGw, 4);
            lot.TotalAmount = Math.Round(sumNw * lot.UnitPrice, 4);

            pack.Lots.Add(lot);
            _context.ExportPackingLots.Add(lot);
        }
    }

    private async Task SyncPackToShipmentAsync(ExportDocumentPack pack, Shipment shipment, string userName)
    {
        // Include soft-deleted products so unique SKU index never collides (and can safely restore/avoid duplicate SKUs)
        var allProducts = await _context.Products.IgnoreQueryFilters().ToListAsync();
        var activeProducts = allProducts.Where(p => !p.IsDeleted).ToList();
        var oldItemsById = shipment.Items.ToDictionary(i => i.Id);

        // Rebuild ShipmentItems cleanly in sync with ExportPackingLots (preserving Order, Packages, NW, GW, Price, Value)
        _context.ShipmentItems.RemoveRange(shipment.Items);
        shipment.Items.Clear();

        int sortIdx = 0;
        var syncedItems = new List<ShipmentItem>();

        foreach (var lot in pack.Lots.OrderBy(l => l.LotOrder))
        {
            Product? prod = null;
            if (lot.ProductId.HasValue)
                prod = activeProducts.FirstOrDefault(p => p.Id == lot.ProductId.Value);
            if (prod == null && !string.IsNullOrWhiteSpace(lot.ItemCode))
                prod = activeProducts.FirstOrDefault(p => string.Equals(p.SKU, lot.ItemCode.Trim(), StringComparison.OrdinalIgnoreCase));
            if (prod == null && !string.IsNullOrWhiteSpace(lot.GoodsName))
                prod = activeProducts.FirstOrDefault(p =>
                    string.Equals(p.Name, lot.GoodsName.Trim(), StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(p.NameEn, lot.GoodsName.Trim(), StringComparison.OrdinalIgnoreCase));

            // If a soft-deleted product holds this exact SKU, restore it cleanly instead of colliding on unique index
            if (prod == null && !string.IsNullOrWhiteSpace(lot.ItemCode))
            {
                var deletedMatch = allProducts.FirstOrDefault(p => p.IsDeleted && string.Equals(p.SKU, lot.ItemCode.Trim(), StringComparison.OrdinalIgnoreCase));
                if (deletedMatch != null)
                {
                    deletedMatch.IsDeleted = false;
                    deletedMatch.Name = lot.GoodsName;
                    deletedMatch.NameEn = lot.GoodsName;
                    if (!string.IsNullOrWhiteSpace(lot.ChineseName)) deletedMatch.NameVi = lot.ChineseName;
                    deletedMatch.UpdatedBy = userName;
                    deletedMatch.UpdatedAt = DateTime.UtcNow;
                    prod = deletedMatch;
                    activeProducts.Add(prod);
                }
            }

            if (prod == null)
            {
                // Auto-register missing yarn SKU into Products catalog so FK integrity holds cleanly
                var baseSku = !string.IsNullOrWhiteSpace(lot.ItemCode)
                    ? lot.ItemCode.Trim()
                    : $"EXP-{DateTime.UtcNow:yyMMdd}-{sortIdx + 1:00}";
                var uniqueSku = baseSku;
                int suffix = 1;
                while (allProducts.Any(p => string.Equals(p.SKU, uniqueSku, StringComparison.OrdinalIgnoreCase)))
                {
                    uniqueSku = $"{baseSku}-{suffix++}";
                }

                prod = new Product
                {
                    Id = Guid.NewGuid(),
                    SKU = uniqueSku,
                    Name = lot.GoodsName,
                    NameEn = lot.GoodsName,
                    NameVi = lot.ChineseName,
                    Unit = "kg",
                    Composition = "100% Polyester",
                    CountryOfOrigin = "Vietnam",
                    HSCode = "5402.47.00",
                    CreatedBy = userName,
                    CreatedAt = DateTime.UtcNow
                };
                await _context.Products.AddAsync(prod);
                allProducts.Add(prod);
                activeProducts.Add(prod);
            }

            lot.ProductId = prod.Id;

            // Only match prevItem by exact ShipmentItemId (NEVER copy Lot 1's weights onto a brand-new Lot 2!)
            ShipmentItem? prevItem = null;
            if (lot.ShipmentItemId.HasValue && oldItemsById.TryGetValue(lot.ShipmentItemId.Value, out var foundById))
                prevItem = foundById;

            // Detail Packing List cartons are the exact source of truth for NW / GW (0 kg if cartons are not filled yet!)
            decimal effQty = Math.Round(lot.TotalNetWeight, 4);
            decimal effGw = Math.Round(lot.TotalGrossWeight, 4);
            decimal effPrice = lot.UnitPrice > 0 ? lot.UnitPrice : (prevItem?.UnitPrice ?? 0m);
            decimal effVal = Math.Round(effQty * effPrice, 4);

            var newItem = new ShipmentItem
            {
                Id = Guid.NewGuid(),
                ShipmentId = shipment.Id,
                ProductId = prod.Id,
                SortOrder = sortIdx++,
                Quantity = effQty,
                NetWeight = effQty,
                GrossWeight = effGw,
                UnitPrice = effPrice,
                TotalValue = effVal,
                Packages = lot.CartonCount,
                Notes = $"{lot.CartonCount} kiện ({lot.CartonRangeText})",
                CreatedBy = userName,
                CreatedAt = DateTime.UtcNow
            };
            lot.ShipmentItemId = newItem.Id;
            syncedItems.Add(newItem);
            await _context.ShipmentItems.AddAsync(newItem);
        }

        // Update Shipment Header Totals & Ports
        shipment.TotalQuantity = syncedItems.Sum(i => i.Quantity ?? 0m);
        shipment.TotalGrossWeight = syncedItems.Sum(i => i.GrossWeight ?? 0m);
        shipment.TotalValue = syncedItems.Sum(i => i.TotalValue ?? 0m);
        if (!string.IsNullOrWhiteSpace(pack.PortOfLoading)) shipment.PortOfLoading = pack.PortOfLoading;
        if (!string.IsNullOrWhiteSpace(pack.PortOfDestination)) shipment.PortOfDischarge = pack.PortOfDestination;
        shipment.UpdatedBy = userName;
        shipment.UpdatedAt = DateTime.UtcNow;

        // Sync shared ContractNo & totals to any existing SalesContract / CommercialInvoice / PackingList records on this shipment!
        var sharedCode = pack.ContractNo?.Trim();
        var grandTotalVal = syncedItems.Sum(i => i.TotalValue ?? 0m);
        var grandTotalPkgs = pack.Lots.Sum(l => l.CartonCount);
        var grandTotalNw = syncedItems.Sum(i => i.NetWeight ?? 0m);
        var grandTotalGw = syncedItems.Sum(i => i.GrossWeight ?? 0m);

        if (!string.IsNullOrWhiteSpace(sharedCode))
        {
            var linkedDocTypes = new[] { InvoiceType.SalesContract, InvoiceType.CommercialInvoice, InvoiceType.PackingList };
            foreach (var inv in shipment.Invoices.Where(i => !i.IsDeleted && linkedDocTypes.Contains(i.Type)))
            {
                // Ensure unique index (InvoiceNumber, Type) won't conflict with another shipment
                var conflict = await _context.Invoices.AnyAsync(other =>
                    other.Id != inv.Id && !other.IsDeleted &&
                    other.Type == inv.Type &&
                    other.InvoiceNumber == sharedCode);

                if (!conflict)
                {
                    inv.InvoiceNumber = sharedCode;
                }
                inv.InvoiceDate = pack.DocumentDate;
                inv.SubTotal = grandTotalVal;
                inv.TotalValue = grandTotalVal;
                inv.UpdatedBy = userName;
                inv.UpdatedAt = DateTime.UtcNow;

                // Keep invoice line items synced to pack lots (so GoodsName / Qty / Price match everywhere!)
                if (inv.Items.Count > 0)
                {
                    _context.InvoiceItems.RemoveRange(inv.Items);
                    inv.Items.Clear();
                }
                foreach (var lot in pack.Lots.OrderBy(l => l.LotOrder))
                {
                    inv.Items.Add(new InvoiceItem
                    {
                        Id = Guid.NewGuid(),
                        InvoiceId = inv.Id,
                        ProductId = lot.ProductId,
                        ProductName = lot.GoodsName,
                        ProductCode = lot.ItemCode,
                        Quantity = lot.TotalNetWeight,
                        Unit = "KGS",
                        UnitPrice = lot.UnitPrice,
                        Amount = lot.TotalAmount,
                        CountryOfOrigin = "Vietnam",
                        CreatedBy = userName,
                        CreatedAt = DateTime.UtcNow
                    });
                }
            }

            foreach (var pl in shipment.PackingLists.Where(p => !p.IsDeleted))
            {
                pl.PackingListNumber = sharedCode;
                pl.Date = pack.DocumentDate;
                pl.TotalPackages = grandTotalPkgs;
                pl.TotalNetWeight = grandTotalNw;
                pl.TotalGrossWeight = grandTotalGw;
                pl.UpdatedBy = userName;
                pl.UpdatedAt = DateTime.UtcNow;
            }
        }
    }

    private async Task<List<ProductSalePrice>> LoadCustomerSalePricesAsync(Shipment shipment)
    {
        var query = _context.ProductSalePrices
            .AsNoTracking()
            .Include(sp => sp.PurchasePrice)
            .Where(sp => sp.IsActive && !sp.IsDeleted);

        var all = await query.OrderByDescending(sp => sp.EffectiveDate).ThenByDescending(sp => sp.CreatedAt).ToListAsync();
        if (shipment.CustomerId.HasValue)
        {
            var cusName = shipment.Customer?.CompanyName?.Trim();
            var filtered = all.Where(sp =>
                sp.CustomerId == shipment.CustomerId.Value ||
                (!string.IsNullOrWhiteSpace(cusName) && string.Equals(sp.CustomerName?.Trim(), cusName, StringComparison.OrdinalIgnoreCase))
            ).ToList();
            if (filtered.Count > 0) return filtered;
        }
        return all;
    }

    private static decimal? ResolveOfficialSalePrice(
        List<ProductSalePrice> salePrices,
        Guid? productId,
        string? itemCode,
        string? goodsName,
        string? targetCurrency)
    {
        if (salePrices == null || salePrices.Count == 0) return null;

        ProductSalePrice? match = null;
        if (!string.IsNullOrWhiteSpace(itemCode))
        {
            var sku = itemCode.Trim();
            match = salePrices.FirstOrDefault(sp => string.Equals(sp.OutputSku?.Trim(), sku, StringComparison.OrdinalIgnoreCase));
        }
        if (match == null && productId.HasValue)
        {
            match = salePrices.FirstOrDefault(sp => sp.PurchasePrice != null && sp.PurchasePrice.ProductId == productId.Value);
        }
        if (match == null && !string.IsNullOrWhiteSpace(goodsName))
        {
            var name = goodsName.Trim();
            match = salePrices.FirstOrDefault(sp => string.Equals(sp.OutputProductName?.Trim(), name, StringComparison.OrdinalIgnoreCase));
        }
        if (match == null || match.UnitPrice <= 0) return null;

        var dst = string.IsNullOrWhiteSpace(targetCurrency) ? "USD" : targetCurrency.Trim().ToUpperInvariant();
        var src = string.IsNullOrWhiteSpace(match.Currency) ? "USD" : match.Currency.Trim().ToUpperInvariant();
        var exRate = match.ExchangeRate.HasValue && match.ExchangeRate.Value > 0 ? match.ExchangeRate.Value : 25450m;
        if (dst == src) return match.UnitPrice;
        if (dst == "VND" && src == "USD") return Math.Round(match.UnitPrice * exRate, 0);
        if (dst == "USD" && src == "VND") return Math.Round(match.UnitPrice / exRate, 4);
        return match.UnitPrice;
    }

    private static int ResolvePackagesCount(ShipmentItem item)
    {
        if (item.Packages.HasValue && item.Packages.Value > 0) return item.Packages.Value;
        if (!string.IsNullOrWhiteSpace(item.Notes))
        {
            var m = Regex.Match(item.Notes, @"(\d+)\s*(kiện|thùng|carton|ctn|pkg)", RegexOptions.IgnoreCase);
            if (m.Success && int.TryParse(m.Groups[1].Value, out var n) && n > 0) return n;
            if (int.TryParse(item.Notes.Trim(), out var pure) && pure > 0) return pure;
        }
        return 0;
    }

    private static DateTime? ToUtcDate(DateTime? dt)
    {
        if (!dt.HasValue || dt.Value == default) return null;
        return dt.Value.Kind switch
        {
            DateTimeKind.Utc => dt.Value,
            DateTimeKind.Local => dt.Value.ToUniversalTime(),
            _ => DateTime.SpecifyKind(dt.Value, DateTimeKind.Utc)
        };
    }

    private SaveExportDocumentPackDto BuildSaveSnapshot(ExportDocumentPack pack) => new()
    {
        CompanyProfileId = pack.CompanyProfileId,
        ContractNo = pack.ContractNo,
        DocumentDate = pack.DocumentDate,
        PackingDate = pack.PackingDate,
        SailingDate = pack.SailingDate,
        PortOfLoading = pack.PortOfLoading,
        PortOfDestination = pack.PortOfDestination,
        ShippingTerm = pack.ShippingTerm,
        ContainerNo = pack.ContainerNo,
        SealNo = pack.SealNo,
        NmPkgNo = pack.NmPkgNo,
        HideCno = pack.HideCno,
        CommodityHeader = pack.CommodityHeader,
        MarksPrefix = pack.MarksPrefix,
        DeliveryNoteNo = pack.DeliveryNoteNo,
        DeliveryDate = pack.DeliveryDate,
        PoNo = pack.PoNo,
        LicensePlate = pack.LicensePlate,
        DeliveryCustomerName = pack.DeliveryCustomerName,
        DeliveryTaxCode = pack.DeliveryTaxCode,
        DeliveryAddress = pack.DeliveryAddress,
        DeliveryTel = pack.DeliveryTel,
        DeliveryFax = pack.DeliveryFax,
        BuyerCompanyName = pack.BuyerCompanyName,
        BuyerAddress = pack.BuyerAddress,
        BuyerTel = pack.BuyerTel,
        BuyerFax = pack.BuyerFax,
        BuyerBankAccount = pack.BuyerBankAccount,
        BuyerBankName = pack.BuyerBankName,
        BuyerBankAddress = pack.BuyerBankAddress,
        BuyerRepresentative = pack.BuyerRepresentative,
        Art2Title = pack.Art2Title,
        Art2Body = pack.Art2Body,
        Art3Title = pack.Art3Title,
        Art3Body = pack.Art3Body,
        Art4Title = pack.Art4Title,
        Art4Body = pack.Art4Body,
        Notes = pack.Notes,
        Lots = pack.Lots.OrderBy(l => l.LotOrder).Select(l => new ExportPackingLotDto
        {
            ShipmentItemId = l.ShipmentItemId,
            ProductId = l.ProductId,
            LotOrder = l.LotOrder,
            GoodsName = l.GoodsName,
            ItemCode = l.ItemCode,
            ChineseName = l.ChineseName,
            UnitPrice = l.UnitPrice,
            ColorBelt = l.ColorBelt,
            ColorCone = l.ColorCone,
            WeightPerCone = l.WeightPerCone,
            CartonRangeText = l.CartonRangeText,
            CartonCount = l.CartonCount,
            TotalNetWeight = l.TotalNetWeight,
            TotalGrossWeight = l.TotalGrossWeight,
            TotalAmount = l.TotalAmount,
            Cartons = l.Cartons.OrderBy(c => c.SortOrder).ThenBy(c => c.CartonNo).Select(c => new ExportPackingCartonDto
            {
                CartonNo = c.CartonNo,
                SortOrder = c.SortOrder,
                NetWeight = c.NetWeight,
                GrossWeight = c.GrossWeight,
                ColorBelt = c.ColorBelt,
                ColorCone = c.ColorCone,
                WeightPerCone = c.WeightPerCone
            }).ToList()
        }).ToList()
    };

    private ExportDocumentPackDto MapPackToDto(ExportDocumentPack pack, Shipment shipment, CompanyProfile seller)
    {
        var lots = pack.Lots.OrderBy(l => l.LotOrder).ToList();
        var totalCartons = lots.Sum(l => l.CartonCount);
        var maxCartonNo = lots.SelectMany(l => l.Cartons).Select(c => c.CartonNo).DefaultIfEmpty(0).Max();
        var totalNw = lots.Sum(l => l.TotalNetWeight);
        var totalGw = lots.Sum(l => l.TotalGrossWeight);
        var totalAmt = lots.Sum(l => l.TotalAmount);

        return new ExportDocumentPackDto
        {
            Id = pack.Id,
            ShipmentId = pack.ShipmentId,
            ShipmentCode = shipment.ShipmentCode,
            ShipmentStatus = shipment.Status.ToString(),
            ShipmentType = shipment.Type.ToString(),
            CustomerId = shipment.CustomerId,
            CompanyProfileId = seller.Id != Guid.Empty ? seller.Id : pack.CompanyProfileId,
            CompanyProfile = CompanyProfilesController.MapToDto(seller),
            ContractNo = pack.ContractNo,
            DocumentDate = pack.DocumentDate,
            PackingDate = pack.PackingDate,
            SailingDate = pack.SailingDate,
            PortOfLoading = pack.PortOfLoading,
            PortOfDestination = pack.PortOfDestination,
            ShippingTerm = pack.ShippingTerm,
            ContainerNo = pack.ContainerNo,
            SealNo = pack.SealNo,
            NmPkgNo = pack.NmPkgNo,
            HideCno = pack.HideCno,
            CommodityHeader = pack.CommodityHeader,
            MarksPrefix = string.IsNullOrWhiteSpace(pack.MarksPrefix) ? (seller.DefaultMarksPrefix ?? "H.L") : pack.MarksPrefix,
            DeliveryNoteNo = pack.DeliveryNoteNo,
            DeliveryDate = pack.DeliveryDate,
            PoNo = pack.PoNo,
            LicensePlate = pack.LicensePlate,
            DeliveryCustomerName = pack.DeliveryCustomerName,
            DeliveryTaxCode = pack.DeliveryTaxCode,
            DeliveryAddress = pack.DeliveryAddress,
            DeliveryTel = pack.DeliveryTel,
            DeliveryFax = pack.DeliveryFax,
            BuyerCompanyName = pack.BuyerCompanyName,
            BuyerAddress = pack.BuyerAddress,
            BuyerTel = pack.BuyerTel,
            BuyerFax = pack.BuyerFax,
            BuyerBankAccount = pack.BuyerBankAccount,
            BuyerBankName = pack.BuyerBankName,
            BuyerBankAddress = pack.BuyerBankAddress,
            BuyerRepresentative = pack.BuyerRepresentative,
            Art2Title = pack.Art2Title,
            Art2Body = pack.Art2Body,
            Art3Title = pack.Art3Title,
            Art3Body = pack.Art3Body,
            Art4Title = pack.Art4Title,
            Art4Body = pack.Art4Body,
            Notes = pack.Notes,
            TotalCartons = totalCartons,
            MaxCartonNo = maxCartonNo,
            TotalNetWeight = Math.Round(totalNw, 4),
            TotalGrossWeight = Math.Round(totalGw, 4),
            TotalAmount = Math.Round(totalAmt, 4),
            SayAmountText = $"SAY : {_excelService.SpellDollars(totalAmt)}",
            Lots = lots.Select(l => new ExportPackingLotDto
            {
                Id = l.Id,
                ShipmentItemId = l.ShipmentItemId,
                ProductId = l.ProductId,
                LotOrder = l.LotOrder,
                GoodsName = l.GoodsName,
                ItemCode = l.ItemCode,
                ChineseName = l.ChineseName,
                UnitPrice = l.UnitPrice,
                ColorBelt = l.ColorBelt,
                ColorCone = l.ColorCone,
                WeightPerCone = l.WeightPerCone,
                CartonRangeText = l.CartonRangeText,
                CartonCount = l.CartonCount,
                TotalNetWeight = l.TotalNetWeight,
                TotalGrossWeight = l.TotalGrossWeight,
                TotalAmount = l.TotalAmount,
                Cartons = l.Cartons.OrderBy(c => c.SortOrder).ThenBy(c => c.CartonNo).Select(c => new ExportPackingCartonDto
                {
                    Id = c.Id,
                    CartonNo = c.CartonNo,
                    SortOrder = c.SortOrder,
                    NetWeight = c.NetWeight,
                    GrossWeight = c.GrossWeight,
                    ColorBelt = c.ColorBelt,
                    ColorCone = c.ColorCone,
                    WeightPerCone = c.WeightPerCone
                }).ToList()
            }).ToList(),
            UploadHistories = pack.UploadHistories
                .OrderByDescending(h => h.UploadedAt)
                .ThenByDescending(h => h.VersionNumber)
                .Take(3)
                .Select(h => new ExportPackUploadHistoryDto
                {
                    Id = h.Id,
                    VersionNumber = h.VersionNumber,
                    OriginalFileName = h.OriginalFileName,
                    FileSize = h.FileSize,
                    LotCount = h.LotCount,
                    TotalCartons = h.TotalCartons,
                    TotalNetWeight = h.TotalNetWeight,
                    TotalGrossWeight = h.TotalGrossWeight,
                    TotalValue = h.TotalValue,
                    UploadedBy = h.UploadedBy,
                    UploadedAt = h.UploadedAt
                }).ToList(),
            CreatedAt = pack.CreatedAt,
            UpdatedAt = pack.UpdatedAt
        };
    }
}

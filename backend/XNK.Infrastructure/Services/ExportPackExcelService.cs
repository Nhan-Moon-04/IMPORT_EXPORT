using System.Globalization;
using System.Text;
using ClosedXML.Excel;
using XNK.Core.DTOs;
using XNK.Core.Entities;
using XNK.Core.Interfaces;

namespace XNK.Infrastructure.Services;

/// <summary>
/// Engine sinh & đọc tệp Excel xuất khẩu (.xlsm / .xlsx) tương thích 100% với LCW.xlsm & Module5.bas.
/// - Giữ nguyên macro VBA (xl/vbaProject.bin) từ ExportTemplate.xlsm khi tải về.
/// - Đặt đầy đủ công thức sống (=SUM, =COUNTA, tham chiếu chéo 'DETAIL PACKING LIST'!D/E/F) trên tất cả các sheet:
///   INPUT, DETAIL PACKING LIST, PACKING LIST, INVOICE, SALES CONTRACT, 首頁 (Đài Loan), PHIEU XUAT KHO.
/// - Không gắn hình mộc (stamp) để user in ra đóng mộc rồi lưu chứng từ sạch.
/// </summary>
public class ExportPackExcelService : IExportPackExcelService
{
    private const string DefaultArt2Title = "Payment term";
    private const string DefaultArt2Body =
        "   By Telegraphic Transfers Remittance (TTR) or by Cash Transfers  100% value of contract.\n" +
        "from the day Party A deliver cargoes. Pay through the bank for {SellerName}.";

    private const string DefaultArt3Title = "Shipment";
    private const string DefaultArt3Body =
        "   Shipment : Within 30 days with the following details\n" +
        "   - Port  of loading : {PortOfLoading}\n" +
        "   - Port of Destination: {PortOfDestination}\n" +
        "   Following shipment documents are required :Bill of lading, Commercial invoice , packing list ,all in triplicate";

    private const string DefaultArt4Title = "Other conditions";
    private const string DefaultArt4Body =
        "   This contract comes into effect from the day of signing. In cases of any amendment of this contract, the parties\n" +
        "concerned shall agree to confirm in writing. Other term not mentioned in this contract should be referred to Incoterms 2010.\n" +
        "   This contract is made in four (02) in English with the same value. Each party keeps two ( 01) with equal value.";

    public string FormatCartonRanges(IEnumerable<int> cartonNos)
    {
        var sorted = cartonNos.Where(n => n > 0).Distinct().OrderBy(n => n).ToList();
        if (sorted.Count == 0) return string.Empty;

        var ranges = new List<string>();
        int start = sorted[0];
        int prev = sorted[0];

        for (int i = 1; i < sorted.Count; i++)
        {
            int cur = sorted[i];
            if (cur == prev + 1)
            {
                prev = cur;
            }
            else
            {
                ranges.Add(start == prev ? start.ToString() : $"{start}-{prev}");
                start = cur;
                prev = cur;
            }
        }
        ranges.Add(start == prev ? start.ToString() : $"{start}-{prev}");
        return string.Join(", ", ranges);
    }

    public string SpellDollars(decimal amount)
    {
        if (amount < 0) amount = Math.Abs(amount);
        long dollars = (long)Math.Floor(amount);
        long cents = (long)Math.Round((amount - dollars) * 100m, MidpointRounding.AwayFromZero);
        if (cents >= 100)
        {
            dollars += 1;
            cents -= 100;
        }
        var s = $"{SpellNumber(dollars)} DOLLARS";
        if (cents > 0) s += $" AND {SpellNumber(cents)} CENTS";
        return $"{s} ONLY";
    }

    private static string SpellNumber(long n)
    {
        if (n == 0) return "ZERO";
        string[] ones =
        {
            "", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE",
            "TEN", "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN",
            "SEVENTEEN", "EIGHTEEN", "NINETEEN"
        };
        string[] tens = { "", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY" };

        var sb = new StringBuilder();
        if (n >= 1_000_000_000)
        {
            sb.Append(SpellNumber(n / 1_000_000_000)).Append(" BILLION ");
            n %= 1_000_000_000;
        }
        if (n >= 1_000_000)
        {
            sb.Append(SpellNumber(n / 1_000_000)).Append(" MILLION ");
            n %= 1_000_000;
        }
        if (n >= 1_000)
        {
            sb.Append(SpellNumber(n / 1_000)).Append(" THOUSAND ");
            n %= 1_000;
        }
        if (n >= 100)
        {
            sb.Append(ones[n / 100]).Append(" HUNDRED ");
            n %= 100;
        }
        if (n >= 20)
        {
            sb.Append(tens[n / 10]).Append(' ');
            n %= 10;
        }
        if (n >= 1)
        {
            sb.Append(ones[n]).Append(' ');
        }
        return sb.ToString().Trim();
    }

    public byte[] GenerateXlsm(ExportDocumentPack pack, CompanyProfile seller, string templatePath)
    {
        using var tplMs = File.Exists(templatePath)
            ? new MemoryStream(File.ReadAllBytes(templatePath))
            : null;
        using var wb = tplMs != null
            ? new XLWorkbook(tplMs)
            : new XLWorkbook();

        // Remove raw scratch sheet if inherited from template
        if (wb.Worksheets.TryGetWorksheet("Sheet1", out var scratch))
        {
            scratch.Delete();
        }

        var lots = (pack.Lots ?? new List<ExportPackingLot>())
            .OrderBy(l => l.LotOrder)
            .ToList();

        var docDate = pack.DocumentDate == default ? DateTime.Today : pack.DocumentDate;
        var dDate = docDate.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);
        var dDateLong = docDate.ToString("MMMM dd, yyyy", CultureInfo.InvariantCulture);
        var cNo = string.IsNullOrWhiteSpace(pack.ContractNo) ? "CONTRACT-NO" : pack.ContractNo.Trim();
        var pFrom = string.IsNullOrWhiteSpace(pack.PortOfLoading) ? (seller.DefaultPortOfLoading ?? "HO CHI MINH CITY, VIETNAM") : pack.PortOfLoading.Trim();
        var pTo = string.IsNullOrWhiteSpace(pack.PortOfDestination) ? "" : pack.PortOfDestination.Trim();
        var sTerm = string.IsNullOrWhiteSpace(pack.ShippingTerm) ? "" : pack.ShippingTerm.Trim();
        var commodityHdr = string.IsNullOrWhiteSpace(pack.CommodityHeader) ? "100% POLYESTER YARN" : pack.CommodityHeader.Trim();
        var marksPrefix = string.IsNullOrWhiteSpace(pack.MarksPrefix) ? (seller.DefaultMarksPrefix ?? "H.L") : pack.MarksPrefix.Trim();

        var sellerName = string.IsNullOrWhiteSpace(seller.CompanyName) ? "HIEP LOI CO., LTD" : seller.CompanyName.Trim();
        var sellerNameCn = string.IsNullOrWhiteSpace(seller.CompanyNameCn) ? "越南協利撚線有限公司" : seller.CompanyNameCn.Trim();
        var sellerAddr1 = seller.AddressLine1 ?? "";
        var sellerAddr2 = seller.AddressLine2 ?? "";
        var sellerShortAddr = string.IsNullOrWhiteSpace(seller.ShortAddress)
            ? string.Join(" ", new[] { sellerAddr1, sellerAddr2 }.Where(x => !string.IsNullOrWhiteSpace(x)))
            : seller.ShortAddress.Trim();
        var sellerTel = seller.Tel ?? "";
        var sellerFax = seller.Fax ?? "";
        var sellerAcc = seller.BankAccount ?? "";
        var sellerBankFull = string.Join(", ", new[] { seller.BankName, seller.BankAddress }.Where(x => !string.IsNullOrWhiteSpace(x)));
        var sellerRep = seller.Representative ?? "";
        var sellerTax = seller.TaxCode ?? "";

        var buyerName = pack.BuyerCompanyName ?? "";
        var buyerAddr = pack.BuyerAddress ?? "";
        var buyerTel = pack.BuyerTel ?? "";
        var buyerFax = pack.BuyerFax ?? "";
        var buyerAcc = pack.BuyerBankAccount ?? "";
        var buyerBank = pack.BuyerBankName ?? "";
        var buyerBankAddr = pack.BuyerBankAddress ?? "";
        var buyerBankFull = string.Join(", ", new[] { buyerBank, buyerBankAddr }.Where(x => !string.IsNullOrWhiteSpace(x)));
        var buyerRep = pack.BuyerRepresentative ?? "";

        string ResolveArticleBody(string? raw, string fallback)
        {
            var text = string.IsNullOrWhiteSpace(raw) ? fallback : raw;
            return text
                .Replace("{PortOfLoading}", pFrom, StringComparison.OrdinalIgnoreCase)
                .Replace("{PortOfDestination}", pTo, StringComparison.OrdinalIgnoreCase)
                .Replace("{SellerName}", sellerName, StringComparison.OrdinalIgnoreCase);
        }

        var art2Title = string.IsNullOrWhiteSpace(pack.Art2Title) ? DefaultArt2Title : pack.Art2Title.Trim();
        var art2Body = ResolveArticleBody(pack.Art2Body, DefaultArt2Body);
        var art3Title = string.IsNullOrWhiteSpace(pack.Art3Title) ? DefaultArt3Title : pack.Art3Title.Trim();
        var art3Body = ResolveArticleBody(pack.Art3Body, DefaultArt3Body);
        var art4Title = string.IsNullOrWhiteSpace(pack.Art4Title) ? DefaultArt4Title : pack.Art4Title.Trim();
        var art4Body = ResolveArticleBody(pack.Art4Body, DefaultArt4Body);

        // Compute max carton number & ranges across lots
        int maxCartonNo = 0;
        var lotCartonsList = new List<List<ExportPackingCarton>>();
        var lotRanges = new List<string>();
        foreach (var lot in lots)
        {
            var cartons = (lot.Cartons ?? new List<ExportPackingCarton>())
                .OrderBy(c => c.SortOrder)
                .ThenBy(c => c.CartonNo)
                .ToList();
            lotCartonsList.Add(cartons);
            foreach (var c in cartons)
            {
                if (c.CartonNo > maxCartonNo) maxCartonNo = c.CartonNo;
            }
            var rangeStr = cartons.Count > 0
                ? FormatCartonRanges(cartons.Select(c => c.CartonNo))
                : (lot.CartonRangeText ?? "");
            lotRanges.Add(rangeStr);
        }

        bool showNmPkg = !string.IsNullOrWhiteSpace(pack.NmPkgNo);
        string marksLine1 = showNmPkg ? "N/M" : marksPrefix;
        string marksLine2 = showNmPkg
            ? $"Pkg/No:{pack.NmPkgNo!.Trim()}"
            : (pack.HideCno || maxCartonNo <= 0 ? "" : $"C/NO:1-{maxCartonNo}");

        // =========================================================================
        // 1. DETAIL PACKING LIST
        // =========================================================================
        var wsD = ResetSheet(wb, "DETAIL PACKING LIST");
        wsD.Style.Font.FontName = "Arial";
        wsD.Style.Font.FontSize = 11;
        wsD.Column(1).Width = 3;
        wsD.Column(2).Width = 22;
        wsD.Column(3).Width = 38;
        wsD.Column(4).Width = 11;
        wsD.Column(5).Width = 13;
        wsD.Column(6).Width = 13;
        wsD.Column(7).Width = 14;
        wsD.Column(8).Width = 14;
        wsD.Column(9).Width = 16;
        wsD.Column(10).Width = 10;

        wsD.Range("A1:J1").Merge();
        var titleD = wsD.Cell(1, 1);
        titleD.Value = "DETAIL PACKING LIST";
        titleD.Style.Font.FontSize = 19;
        titleD.Style.Font.Bold = true;
        titleD.Style.Font.Underline = XLFontUnderlineValues.Double;
        titleD.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        wsD.Row(1).Height = 28;

        int sR = 3;
        int r = sR;
        wsD.Cell(r++, 6).Value = "TOTAL NET WEIGHT:";
        wsD.Cell(r++, 6).Value = "TOTAL GROSS WEIGHT:";
        wsD.Cell(r++, 6).Value = "TOTAL CARTONS:";
        wsD.Cell(r, 6).Value = "NAME OF DOCUMENT:";
        SetTextCell(wsD.Cell(r++, 9), cNo);
        wsD.Cell(r, 6).Value = "DATE OF DOCUMENT:";
        SetTextCell(wsD.Cell(r++, 9), dDate);

        for (int sr2 = sR; sr2 < r; sr2++)
        {
            wsD.Range(sr2, 6, sr2, 8).Merge();
            wsD.Cell(sr2, 6).Style.Font.Bold = true;
            wsD.Cell(sr2, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            wsD.Cell(sr2, 9).Style.Font.Bold = true;
            wsD.Cell(sr2, 9).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        }

        int hdRow = r; // row 8
        string[] dHeaders = { "DETAIL", "", "CARTON NO.", "NET WEIGHT", "GROSS WEIGHT", "COLOR BELT", "COLOR CONE", "WEIGHT/CONE", "PRICE" };
        for (int ci = 2; ci <= 10; ci++)
        {
            var cell = wsD.Cell(hdRow, ci);
            cell.Value = dHeaders[ci - 2];
            cell.Style.Font.Bold = true;
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            cell.Style.Alignment.WrapText = true;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#F1F5F9");
            ApplyThinBorder(cell);
        }
        wsD.Row(hdRow).Height = 26;
        r = hdRow + 1;

        var totalRows = new int[lots.Count];
        decimal grandTotalAmount = 0m;

        for (int i = 0; i < lots.Count; i++)
        {
            var lot = lots[i];
            var cartons = lotCartonsList[i];
            int ls = r;
            int eR = cartons.Count > 7 ? ls + cartons.Count - 1 : ls + 6;
            int cnRow = ls + 6;

            // Left metadata block B:C
            wsD.Cell(ls + 0, 2).Value = "NAME OF GOODS:"; wsD.Cell(ls + 0, 2).Style.Font.Bold = true;
            wsD.Cell(ls + 0, 3).Value = lot.GoodsName; wsD.Cell(ls + 0, 3).Style.Alignment.WrapText = true;
            wsD.Cell(ls + 0, 10).Value = (double)lot.UnitPrice;
            wsD.Cell(ls + 0, 10).Style.Font.Bold = true;
            wsD.Cell(ls + 0, 10).Style.NumberFormat.Format = "#,##0.00";
            wsD.Cell(ls + 0, 10).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

            wsD.Cell(ls + 1, 2).Value = "QUANTITY OF CNTS:"; wsD.Cell(ls + 1, 2).Style.Font.Bold = true;
            wsD.Cell(ls + 1, 3).FormulaA1 = $"=COUNTA(D{ls}:D{eR})";
            wsD.Cell(ls + 1, 3).Style.NumberFormat.Format = "#,##0";

            wsD.Cell(ls + 2, 2).Value = "CTNS NO.:"; wsD.Cell(ls + 2, 2).Style.Font.Bold = true;
            SetTextCell(wsD.Cell(ls + 2, 3), lotRanges[i]);

            wsD.Cell(ls + 3, 2).Value = "NET WEIGHT:"; wsD.Cell(ls + 3, 2).Style.Font.Bold = true;
            wsD.Cell(ls + 3, 3).FormulaA1 = $"=SUM(E{ls}:E{eR})";
            wsD.Cell(ls + 3, 3).Style.NumberFormat.Format = "#,##0.00";

            wsD.Cell(ls + 4, 2).Value = "GROSS WEIGHT:"; wsD.Cell(ls + 4, 2).Style.Font.Bold = true;
            wsD.Cell(ls + 4, 3).FormulaA1 = $"=SUM(F{ls}:F{eR})";
            wsD.Cell(ls + 4, 3).Style.NumberFormat.Format = "#,##0.00";

            wsD.Cell(ls + 5, 2).Value = "ITEM CODE:"; wsD.Cell(ls + 5, 2).Style.Font.Bold = true;
            SetTextCell(wsD.Cell(ls + 5, 3), lot.ItemCode ?? "");
            wsD.Cell(ls + 5, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;

            wsD.Cell(ls + 6, 2).Value = "品名"; wsD.Cell(ls + 6, 2).Style.Font.Bold = true;
            wsD.Cell(ls + 6, 3).Value = lot.ChineseName ?? "";
            wsD.Cell(ls + 6, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            wsD.Cell(ls + 6, 3).Style.Alignment.WrapText = true;

            // Carton rows D..I
            decimal lotNwSum = 0m;
            for (int cIdx = 0; cIdx < cartons.Count; cIdx++)
            {
                var ct = cartons[cIdx];
                int cr = ls + cIdx;
                wsD.Cell(cr, 4).Value = ct.CartonNo;

                var nwCell = wsD.Cell(cr, 5);
                if (ct.NetWeight > 0)
                {
                    nwCell.Value = (double)ct.NetWeight;
                    lotNwSum += ct.NetWeight;
                }
                else
                {
                    nwCell.Style.Fill.BackgroundColor = XLColor.FromHtml("#FEF9C3"); // yellow hint cell for manual weight input
                }
                nwCell.Style.NumberFormat.Format = "0.00";

                var gwCell = wsD.Cell(cr, 6);
                if (ct.GrossWeight > 0)
                {
                    gwCell.Value = (double)ct.GrossWeight;
                }
                else
                {
                    gwCell.Style.Fill.BackgroundColor = XLColor.FromHtml("#FEF9C3");
                }
                gwCell.Style.NumberFormat.Format = "0.00";

                wsD.Cell(cr, 7).Value = ct.ColorBelt ?? lot.ColorBelt ?? "";
                wsD.Cell(cr, 8).Value = ct.ColorCone ?? lot.ColorCone ?? "";
                wsD.Cell(cr, 9).Value = (double)(ct.WeightPerCone != 0 ? ct.WeightPerCone : lot.WeightPerCone);
                wsD.Cell(cr, 9).Style.NumberFormat.Format = "0.00";

                for (int col = 4; col <= 9; col++)
                {
                    wsD.Cell(cr, col).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                    wsD.Cell(cr, col).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                }
            }

            grandTotalAmount += lotNwSum * lot.UnitPrice;

            // Borders matching Module5.bas: B,C bordered up to cnRow; D..J bordered all the way to eR
            for (int fixR = ls; fixR <= eR; fixR++)
            {
                for (int fixC = 2; fixC <= 10; fixC++)
                {
                    var cell = wsD.Cell(fixR, fixC);
                    cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                    if (fixR > cnRow && (fixC == 2 || fixC == 3))
                    {
                        cell.Style.Border.OutsideBorder = XLBorderStyleValues.None;
                    }
                    else
                    {
                        ApplyThinBorder(cell);
                    }
                }
            }

            // Lot TOTAL row
            int tRow = eR + 1;
            totalRows[i] = tRow;
            wsD.Range(tRow, 2, tRow, 3).Merge();
            wsD.Cell(tRow, 2).Value = "TOTAL";
            wsD.Cell(tRow, 4).FormulaA1 = $"=COUNTA(D{ls}:D{eR})";
            wsD.Cell(tRow, 4).Style.NumberFormat.Format = "#,##0";
            wsD.Cell(tRow, 5).FormulaA1 = $"=SUM(E{ls}:E{eR})";
            wsD.Cell(tRow, 5).Style.NumberFormat.Format = "#,##0.00";
            wsD.Cell(tRow, 6).FormulaA1 = $"=SUM(F{ls}:F{eR})";
            wsD.Cell(tRow, 6).Style.NumberFormat.Format = "#,##0.00";

            for (int bc = 2; bc <= 10; bc++)
            {
                var cell = wsD.Cell(tRow, bc);
                cell.Style.Font.Bold = true;
                cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#F8FAFC");
                ApplyThinBorder(cell);
            }
            wsD.Row(tRow).Height = 22;

            r = tRow + 2;
        }

        // Summary formulas in I3, I4, I5 + shared formula strings fN, fG, fC, fA
        string fN = lots.Count > 0 ? "=" + string.Join("+", totalRows.Select(tr => $"'DETAIL PACKING LIST'!E{tr}")) : "=0";
        string fG = lots.Count > 0 ? "=" + string.Join("+", totalRows.Select(tr => $"'DETAIL PACKING LIST'!F{tr}")) : "=0";
        string fC = lots.Count > 0 ? "=" + string.Join("+", totalRows.Select(tr => $"'DETAIL PACKING LIST'!D{tr}")) : "=0";
        string fA = lots.Count > 0
            ? "=" + string.Join("+", totalRows.Select((tr, idx) => $"'DETAIL PACKING LIST'!E{tr}*{lots[idx].UnitPrice.ToString(CultureInfo.InvariantCulture)}"))
            : "=0";

        wsD.Cell(sR, 9).FormulaA1 = fN; wsD.Cell(sR, 9).Style.NumberFormat.Format = "#,##0.00";
        wsD.Cell(sR + 1, 9).FormulaA1 = fG; wsD.Cell(sR + 1, 9).Style.NumberFormat.Format = "#,##0.00";
        wsD.Cell(sR + 2, 9).FormulaA1 = fC; wsD.Cell(sR + 2, 9).Style.NumberFormat.Format = "#,##0";

        int lastTotalRowD = totalRows.Length > 0 ? totalRows[^1] : hdRow + 1;
        ApplyMediumOutsideBorder(wsD.Range(hdRow, 2, lastTotalRowD, 10));

        wsD.PageSetup.PaperSize = XLPaperSize.A4Paper;
        wsD.PageSetup.PageOrientation = XLPageOrientation.Portrait;
        wsD.PageSetup.FitToPages(1, 0);
        wsD.PageSetup.CenterHorizontally = true;

        // =========================================================================
        // 2. PACKING LIST
        // =========================================================================
        var wsPL = ResetSheet(wb, "PACKING LIST");
        wsPL.Style.Font.FontName = "Arial";
        wsPL.Style.Font.FontSize = 11;
        wsPL.Column(1).Width = 24;
        wsPL.Column(2).Width = 46;
        wsPL.Column(3).Width = 18;
        wsPL.Column(4).Width = 18;
        wsPL.Column(5).Width = 18;

        WriteCompanyHeader5Col(wsPL, sellerName, sellerAddr1, sellerAddr2, sellerTel, sellerFax);

        wsPL.Range("A7:E7").Merge();
        wsPL.Cell(7, 1).Value = "PACKING LIST";
        wsPL.Cell(7, 1).Style.Font.FontSize = 19;
        wsPL.Cell(7, 1).Style.Font.Bold = true;
        wsPL.Cell(7, 1).Style.Font.Underline = XLFontUnderlineValues.Double;
        wsPL.Cell(7, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        wsPL.Cell(9, 1).Value = "PACKING LIST NO.:"; wsPL.Cell(9, 1).Style.Font.Bold = true;
        SetTextCell(wsPL.Cell(9, 2), cNo); wsPL.Cell(9, 2).Style.Font.Bold = true;
        wsPL.Cell(9, 4).Value = "DATE:"; wsPL.Cell(9, 4).Style.Font.Bold = true;
        SetTextCell(wsPL.Cell(9, 5), dDateLong); wsPL.Cell(9, 5).Style.Font.Bold = true;

        wsPL.Cell(11, 1).Value = $"Shipped by: {sellerName}"; wsPL.Cell(11, 1).Style.Font.Bold = true;
        wsPL.Cell(12, 1).Value = sellerAddr1;
        wsPL.Cell(13, 1).Value = sellerAddr2;

        wsPL.Cell(15, 1).Value = $"Messrs: {buyerName}"; wsPL.Cell(15, 1).Style.Font.Bold = true;
        wsPL.Cell(16, 1).Value = buyerAddr;
        wsPL.Cell(17, 1).Value = $"   TEL: {buyerTel}       FAX: {buyerFax}";

        wsPL.Cell(19, 1).Value = "From:"; wsPL.Cell(19, 1).Style.Font.Bold = true;
        wsPL.Cell(19, 3).Value = "To:"; wsPL.Cell(19, 3).Style.Font.Bold = true;
        wsPL.Cell(20, 2).Value = pFrom; wsPL.Cell(20, 2).Style.Font.Bold = true;
        wsPL.Cell(20, 4).Value = pTo; wsPL.Cell(20, 4).Style.Font.Bold = true;

        int plHdRow = 21;
        string[] plHeaders = { "Marks & Numbers", "Description of Goods", "No of Pkg (CARTONS)", "Net.W (KGS)", "Gross.W (KGS)" };
        for (int ci = 1; ci <= 5; ci++)
        {
            var c = wsPL.Cell(plHdRow, ci);
            c.Value = plHeaders[ci - 1];
            c.Style.Font.Bold = true;
            c.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            c.Style.Alignment.WrapText = true;
            ApplyThinBorder(c);
        }

        r = 22;
        WriteMarksBlock(wsPL, r, 5, marksLine1, marksLine2, commodityHdr, sTerm);
        r += 2;

        int plFirstLotRow = r;
        for (int i = 0; i < lots.Count; i++)
        {
            wsPL.Cell(r, 2).Value = lots[i].GoodsName;
            wsPL.Cell(r, 3).FormulaA1 = $"='DETAIL PACKING LIST'!D{totalRows[i]}"; wsPL.Cell(r, 3).Style.NumberFormat.Format = "#,##0";
            wsPL.Cell(r, 4).FormulaA1 = $"='DETAIL PACKING LIST'!E{totalRows[i]}"; wsPL.Cell(r, 4).Style.NumberFormat.Format = "#,##0.00";
            wsPL.Cell(r, 5).FormulaA1 = $"='DETAIL PACKING LIST'!F{totalRows[i]}"; wsPL.Cell(r, 5).Style.NumberFormat.Format = "#,##0.00";
            for (int ci = 1; ci <= 5; ci++)
            {
                var c = wsPL.Cell(r, ci);
                ApplyThinBorder(c);
                c.Style.Alignment.Horizontal = ci == 2 ? XLAlignmentHorizontalValues.Left : XLAlignmentHorizontalValues.Center;
                c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                if (ci == 2) c.Style.Alignment.WrapText = true;
            }
            r++;
        }
        int plLastLotRow = Math.Max(plFirstLotRow, r - 1);

        wsPL.Cell(r, 2).Value = "TOTAL:";
        wsPL.Cell(r, 3).FormulaA1 = lots.Count > 0 ? $"=SUM(C{plFirstLotRow}:C{plLastLotRow})" : "=0"; wsPL.Cell(r, 3).Style.NumberFormat.Format = "#,##0";
        wsPL.Cell(r, 4).FormulaA1 = lots.Count > 0 ? $"=SUM(D{plFirstLotRow}:D{plLastLotRow})" : "=0"; wsPL.Cell(r, 4).Style.NumberFormat.Format = "#,##0.00";
        wsPL.Cell(r, 5).FormulaA1 = lots.Count > 0 ? $"=SUM(E{plFirstLotRow}:E{plLastLotRow})" : "=0"; wsPL.Cell(r, 5).Style.NumberFormat.Format = "#,##0.00";
        for (int ci = 1; ci <= 5; ci++)
        {
            var c = wsPL.Cell(r, ci);
            c.Style.Font.Bold = true;
            c.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            ApplyThinBorder(c);
        }
        int plTotalRow = r;

        r += 2;
        wsPL.Cell(r, 2).Value = "Package:"; wsPL.Cell(r, 2).Style.Font.Bold = true; wsPL.Cell(r, 2).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        wsPL.Cell(r, 3).FormulaA1 = $"=C{plTotalRow}"; wsPL.Cell(r, 3).Style.Font.Bold = true; wsPL.Cell(r, 3).Style.NumberFormat.Format = "#,##0";
        r++;
        wsPL.Cell(r, 2).Value = "Net Weight:"; wsPL.Cell(r, 2).Style.Font.Bold = true; wsPL.Cell(r, 2).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        wsPL.Cell(r, 3).FormulaA1 = $"=D{plTotalRow}"; wsPL.Cell(r, 3).Style.Font.Bold = true; wsPL.Cell(r, 3).Style.NumberFormat.Format = "#,##0.00";
        r++;
        wsPL.Cell(r, 2).Value = "Gross Weight:"; wsPL.Cell(r, 2).Style.Font.Bold = true; wsPL.Cell(r, 2).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        wsPL.Cell(r, 3).FormulaA1 = $"=E{plTotalRow}"; wsPL.Cell(r, 3).Style.Font.Bold = true; wsPL.Cell(r, 3).Style.NumberFormat.Format = "#,##0.00";

        ApplyMediumOutsideBorder(wsPL.Range(plHdRow, 1, r, 5));
        r += 3;
        wsPL.Cell(r, 4).Value = sellerName; wsPL.Cell(r, 4).Style.Font.Bold = true;

        wsPL.PageSetup.PaperSize = XLPaperSize.A4Paper;
        wsPL.PageSetup.PageOrientation = XLPageOrientation.Portrait;
        wsPL.PageSetup.FitToPages(1, 1);
        wsPL.PageSetup.CenterHorizontally = true;

        // =========================================================================
        // 3. INVOICE (COMMERCIAL INVOICE)
        // =========================================================================
        var wsInv = ResetSheet(wb, "INVOICE");
        wsInv.Style.Font.FontName = "Arial";
        wsInv.Style.Font.FontSize = 11;
        wsInv.Column(1).Width = 24;
        wsInv.Column(2).Width = 46;
        wsInv.Column(3).Width = 18;
        wsInv.Column(4).Width = 18;
        wsInv.Column(5).Width = 18;

        WriteCompanyHeader5Col(wsInv, sellerName, sellerAddr1, sellerAddr2, sellerTel, sellerFax);

        wsInv.Range("A7:E7").Merge();
        wsInv.Cell(7, 1).Value = "COMMERCIAL INVOICE";
        wsInv.Cell(7, 1).Style.Font.FontSize = 19;
        wsInv.Cell(7, 1).Style.Font.Bold = true;
        wsInv.Cell(7, 1).Style.Font.Underline = XLFontUnderlineValues.Double;
        wsInv.Cell(7, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        wsInv.Cell(9, 1).Value = "INVOICE NO.:"; wsInv.Cell(9, 1).Style.Font.Bold = true;
        SetTextCell(wsInv.Cell(9, 2), cNo); wsInv.Cell(9, 2).Style.Font.Bold = true;
        wsInv.Cell(9, 4).Value = "Date:"; wsInv.Cell(9, 4).Style.Font.Bold = true;
        SetTextCell(wsInv.Cell(9, 5), dDateLong); wsInv.Cell(9, 5).Style.Font.Bold = true;

        wsInv.Cell(11, 1).Value = $"Shipped by: {sellerName}"; wsInv.Cell(11, 1).Style.Font.Bold = true;
        wsInv.Cell(12, 1).Value = sellerAddr1;
        wsInv.Cell(13, 1).Value = sellerAddr2;

        wsInv.Cell(15, 1).Value = $"Messrs: {buyerName}"; wsInv.Cell(15, 1).Style.Font.Bold = true;
        wsInv.Cell(16, 1).Value = buyerAddr;
        wsInv.Cell(17, 1).Value = $"   TEL: {buyerTel}       FAX: {buyerFax}";

        wsInv.Cell(19, 1).Value = "From:"; wsInv.Cell(19, 1).Style.Font.Bold = true;
        wsInv.Cell(19, 3).Value = "To:"; wsInv.Cell(19, 3).Style.Font.Bold = true;
        wsInv.Cell(20, 2).Value = pFrom; wsInv.Cell(20, 2).Style.Font.Bold = true;
        wsInv.Cell(20, 4).Value = pTo; wsInv.Cell(20, 4).Style.Font.Bold = true;

        int invHdRow = 21;
        string[] invHeaders = { "Marks & Numbers", "Description of Goods", "Quantity\n(KGS)", "Unit\nPrice\n(USD)", "Amount\n(USD)" };
        for (int ci = 1; ci <= 5; ci++)
        {
            var c = wsInv.Cell(invHdRow, ci);
            c.Value = invHeaders[ci - 1];
            c.Style.Font.Bold = true;
            c.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            c.Style.Alignment.WrapText = true;
            ApplyThinBorder(c);
        }

        r = 22;
        WriteMarksBlock(wsInv, r, 5, marksLine1, marksLine2, commodityHdr, sTerm);
        r += 2;

        int invFirstLotRow = r;
        for (int i = 0; i < lots.Count; i++)
        {
            wsInv.Cell(r, 2).Value = lots[i].GoodsName;
            wsInv.Cell(r, 3).FormulaA1 = $"='DETAIL PACKING LIST'!E{totalRows[i]}"; wsInv.Cell(r, 3).Style.NumberFormat.Format = "#,##0.00";
            wsInv.Cell(r, 4).Value = (double)lots[i].UnitPrice; wsInv.Cell(r, 4).Style.NumberFormat.Format = "#,##0.00";
            wsInv.Cell(r, 5).FormulaA1 = $"=C{r}*D{r}"; wsInv.Cell(r, 5).Style.NumberFormat.Format = "#,##0.000";
            for (int ci = 1; ci <= 5; ci++)
            {
                var c = wsInv.Cell(r, ci);
                ApplyThinBorder(c);
                c.Style.Alignment.Horizontal = ci == 2 ? XLAlignmentHorizontalValues.Left : XLAlignmentHorizontalValues.Center;
                c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                if (ci == 2) c.Style.Alignment.WrapText = true;
            }
            r++;
        }
        int invLastLotRow = Math.Max(invFirstLotRow, r - 1);

        wsInv.Cell(r, 2).Value = "TOTAL:";
        wsInv.Cell(r, 3).FormulaA1 = lots.Count > 0 ? $"=SUM(C{invFirstLotRow}:C{invLastLotRow})" : "=0"; wsInv.Cell(r, 3).Style.NumberFormat.Format = "#,##0.00";
        wsInv.Cell(r, 4).Value = "KGS";
        wsInv.Cell(r, 5).FormulaA1 = lots.Count > 0 ? $"=SUM(E{invFirstLotRow}:E{invLastLotRow})" : "=0"; wsInv.Cell(r, 5).Style.NumberFormat.Format = "#,##0.00";
        for (int ci = 1; ci <= 5; ci++)
        {
            var c = wsInv.Cell(r, ci);
            c.Style.Font.Bold = true;
            c.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            ApplyThinBorder(c);
        }
        ApplyMediumOutsideBorder(wsInv.Range(invHdRow, 1, r, 5));

        r += 4;
        wsInv.Cell(r, 4).Value = sellerName; wsInv.Cell(r, 4).Style.Font.Bold = true;

        wsInv.PageSetup.PaperSize = XLPaperSize.A4Paper;
        wsInv.PageSetup.PageOrientation = XLPageOrientation.Portrait;
        wsInv.PageSetup.FitToPages(1, 1);
        wsInv.PageSetup.CenterHorizontally = true;

        // =========================================================================
        // 4. SALES CONTRACT
        // =========================================================================
        var wsSC = ResetSheet(wb, "SALES CONTRACT");
        wsSC.Style.Font.FontName = "Arial";
        wsSC.Style.Font.FontSize = 11;
        wsSC.Column(1).Width = 20;
        wsSC.Column(2).Width = 42;
        wsSC.Column(3).Width = 15;
        wsSC.Column(4).Width = 10;
        wsSC.Column(5).Width = 18;
        wsSC.Column(6).Width = 18;

        wsSC.Range("A1:F1").Merge();
        wsSC.Cell(1, 1).Value = "SALES CONTRACT";
        wsSC.Cell(1, 1).Style.Font.FontSize = 19;
        wsSC.Cell(1, 1).Style.Font.Bold = true;
        wsSC.Cell(1, 1).Style.Font.Underline = XLFontUnderlineValues.Double;
        wsSC.Cell(1, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        wsSC.Cell(3, 1).Value = "CONTRACT NO.:"; wsSC.Cell(3, 1).Style.Font.Bold = true;
        SetTextCell(wsSC.Cell(3, 2), cNo); wsSC.Cell(3, 2).Style.Font.Bold = true;
        wsSC.Cell(3, 5).Value = "Date:"; wsSC.Cell(3, 5).Style.Font.Bold = true;
        SetTextCell(wsSC.Cell(3, 6), dDateLong); wsSC.Cell(3, 6).Style.Font.Bold = true;

        wsSC.Cell(4, 1).Value = "Party A:"; wsSC.Cell(4, 1).Style.Font.Bold = true;
        wsSC.Cell(4, 2).Value = sellerName; wsSC.Cell(4, 2).Style.Font.Bold = true;
        wsSC.Cell(5, 1).Value = "Address:"; wsSC.Cell(5, 2).Value = sellerShortAddr;
        wsSC.Cell(6, 1).Value = "TEL:"; wsSC.Cell(6, 2).Value = $"{sellerTel}   FAX: {sellerFax}";
        wsSC.Cell(7, 1).Value = "Account:"; SetTextCell(wsSC.Cell(7, 2), sellerAcc); wsSC.Cell(7, 2).Style.Font.Bold = true;
        wsSC.Cell(8, 1).Value = "Bank:"; wsSC.Cell(8, 2).Value = sellerBankFull; wsSC.Cell(8, 2).Style.Font.Bold = true;
        wsSC.Cell(9, 1).Value = "Represented:"; wsSC.Cell(9, 2).Value = sellerRep; wsSC.Cell(9, 2).Style.Font.Bold = true;
        wsSC.Cell(10, 1).Value = "Hereinafter Called The Seller"; wsSC.Cell(10, 1).Style.Font.Italic = true; wsSC.Cell(10, 1).Style.Font.Bold = true;

        wsSC.Cell(12, 1).Value = "Party B:"; wsSC.Cell(12, 1).Style.Font.Bold = true;
        wsSC.Cell(12, 2).Value = buyerName; wsSC.Cell(12, 2).Style.Font.Bold = true;
        wsSC.Cell(13, 1).Value = "Address:"; wsSC.Cell(13, 2).Value = buyerAddr;
        wsSC.Cell(14, 1).Value = "TEL:"; wsSC.Cell(14, 2).Value = $"{buyerTel}   FAX: {buyerFax}";
        wsSC.Cell(15, 1).Value = "Account:"; SetTextCell(wsSC.Cell(15, 2), buyerAcc); wsSC.Cell(15, 2).Style.Font.Bold = true;
        wsSC.Cell(16, 1).Value = "Bank:"; wsSC.Cell(16, 2).Value = buyerBankFull; wsSC.Cell(16, 2).Style.Font.Bold = true;
        wsSC.Cell(17, 1).Value = "Represented:"; wsSC.Cell(17, 2).Value = buyerRep; wsSC.Cell(17, 2).Style.Font.Bold = true;
        wsSC.Cell(18, 1).Value = "Hereinafter Called The Buyer"; wsSC.Cell(18, 1).Style.Font.Italic = true; wsSC.Cell(18, 1).Style.Font.Bold = true;

        wsSC.Cell(19, 1).Value = "This contract is made between the buyer and the seller, where by the buyer agrees to buy and the seller";
        wsSC.Cell(20, 1).Value = "agrees to sell the under mentioned commodities according to the term and conditions stipulated as follow:";

        wsSC.Cell(21, 1).Value = "Article1:"; wsSC.Cell(21, 1).Style.Font.Bold = true; wsSC.Cell(21, 1).Style.Font.Underline = XLFontUnderlineValues.Single;
        wsSC.Cell(21, 2).Value = "Commodity- Quantity- Unit price- Amount"; wsSC.Cell(21, 2).Style.Font.Bold = true;

        int scHdRow = 22;
        string[] scHeaders = { "MARKS.", "DESCRIPTION OF GOODS", "Q'TY", "UNIT", "U.PRICE(USD)", "AMOUNT(USD)" };
        for (int ci = 1; ci <= 6; ci++)
        {
            var c = wsSC.Cell(scHdRow, ci);
            c.Value = scHeaders[ci - 1];
            c.Style.Font.Bold = true;
            c.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            c.Style.Alignment.WrapText = true;
            ApplyThinBorder(c);
        }

        r = 23;
        WriteMarksBlock(wsSC, r, 6, marksLine1, marksLine2, commodityHdr, sTerm);
        r += 2;

        int scFirstLotRow = r;
        for (int i = 0; i < lots.Count; i++)
        {
            wsSC.Cell(r, 2).Value = lots[i].GoodsName;
            wsSC.Cell(r, 3).FormulaA1 = $"='DETAIL PACKING LIST'!E{totalRows[i]}"; wsSC.Cell(r, 3).Style.NumberFormat.Format = "#,##0.00";
            wsSC.Cell(r, 4).Value = "KGS";
            wsSC.Cell(r, 5).Value = (double)lots[i].UnitPrice; wsSC.Cell(r, 5).Style.NumberFormat.Format = "#,##0.00";
            wsSC.Cell(r, 6).FormulaA1 = $"=C{r}*E{r}"; wsSC.Cell(r, 6).Style.NumberFormat.Format = "#,##0.00";
            for (int ci = 1; ci <= 6; ci++)
            {
                var c = wsSC.Cell(r, ci);
                ApplyThinBorder(c);
                c.Style.Alignment.Horizontal = ci == 2 ? XLAlignmentHorizontalValues.Left : XLAlignmentHorizontalValues.Center;
                c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                if (ci == 2) c.Style.Alignment.WrapText = true;
            }
            r++;
        }
        int scLastLotRow = Math.Max(scFirstLotRow, r - 1);

        wsSC.Cell(r, 2).Value = "TOTAL:";
        wsSC.Cell(r, 3).FormulaA1 = lots.Count > 0 ? $"=SUM(C{scFirstLotRow}:C{scLastLotRow})" : "=0"; wsSC.Cell(r, 3).Style.NumberFormat.Format = "#,##0.00";
        wsSC.Cell(r, 4).Value = "KGS";
        wsSC.Cell(r, 6).FormulaA1 = lots.Count > 0 ? $"=SUM(F{scFirstLotRow}:F{scLastLotRow})" : "=0"; wsSC.Cell(r, 6).Style.NumberFormat.Format = "#,##0.00";
        for (int ci = 1; ci <= 6; ci++)
        {
            var c = wsSC.Cell(r, ci);
            c.Style.Font.Bold = true;
            c.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            ApplyThinBorder(c);
        }
        ApplyMediumOutsideBorder(wsSC.Range(scHdRow, 1, r, 6));

        r++;
        int sayRow = r;
        wsSC.Cell(r, 1).Value = "Say:"; wsSC.Cell(r, 1).Style.Font.Bold = true; wsSC.Cell(r, 1).Style.Font.FontSize = 12;
        wsSC.Range(r, 2, r, 6).Merge();
        SetTextCell(wsSC.Cell(r, 2), $"SAY : {SpellDollars(grandTotalAmount)}");
        wsSC.Cell(r, 2).Style.Font.Bold = true;
        wsSC.Cell(r, 2).Style.Font.FontSize = 11.5;

        r++;
        wsSC.Cell(r, 1).Value = "Article 2:"; wsSC.Cell(r, 1).Style.Font.Bold = true;
        wsSC.Cell(r, 2).Value = art2Title; wsSC.Cell(r, 2).Style.Font.Bold = true;
        r++;
        r = WriteMultiLine(wsSC, r, 1, art2Body);

        r++;
        wsSC.Cell(r, 1).Value = "Article 3:"; wsSC.Cell(r, 1).Style.Font.Bold = true;
        wsSC.Cell(r, 2).Value = art3Title; wsSC.Cell(r, 2).Style.Font.Bold = true;
        r++;
        r = WriteMultiLine(wsSC, r, 1, art3Body);

        r++;
        wsSC.Cell(r, 1).Value = "Article 4:"; wsSC.Cell(r, 1).Style.Font.Bold = true;
        wsSC.Cell(r, 2).Value = art4Title; wsSC.Cell(r, 2).Style.Font.Bold = true;
        r++;
        r = WriteMultiLine(wsSC, r, 1, art4Body);

        r += 2;
        wsSC.Cell(r, 2).Value = sellerName; wsSC.Cell(r, 2).Style.Font.Bold = true;
        wsSC.Cell(r, 4).Value = buyerName; wsSC.Cell(r, 4).Style.Font.Bold = true;

        wsSC.PageSetup.PaperSize = XLPaperSize.A4Paper;
        wsSC.PageSetup.PageOrientation = XLPageOrientation.Portrait;
        wsSC.PageSetup.FitToPages(1, 1);
        wsSC.PageSetup.CenterHorizontally = true;

        // =========================================================================
        // 5. 首頁 (TAIWAN TRADITIONAL CHINESE SUMMARY)
        // =========================================================================
        var wsT = ResetSheet(wb, "首頁");
        wsT.Style.Font.FontName = "Arial";
        wsT.Style.Font.FontSize = 12;
        wsT.Column(1).Width = 6;
        wsT.Column(2).Width = 14;
        wsT.Column(3).Width = 18;
        wsT.Column(4).Width = 14;
        wsT.Column(5).Width = 17;
        wsT.Column(6).Width = 13;
        wsT.Column(7).Width = 13;
        wsT.Column(8).Width = 16;
        wsT.Column(9).Width = 9;
        wsT.Column(10).Width = 14;

        wsT.Range("D1:F1").Merge();
        wsT.Cell(1, 4).Value = sellerNameCn;
        wsT.Cell(1, 4).Style.Font.Bold = true;
        wsT.Cell(1, 4).Style.Font.FontSize = 22;
        wsT.Cell(1, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        wsT.Row(1).Height = 32;

        var sailDate = pack.SailingDate ?? docDate;
        var dDateMain = $"{docDate:yyyy}年{docDate.Month}月{docDate.Day}日";
        var dDateGo = $"{sailDate:yyyy}年 {sailDate:MM} 月 {sailDate:dd} 日";
        var dDatePack = pack.PackingDate.HasValue
            ? $"{pack.PackingDate.Value:yyyy}年 {pack.PackingDate.Value:MM} 月 {pack.PackingDate.Value:dd} 日"
            : "";

        wsT.Cell(2, 2).Value = "走船:"; wsT.Cell(2, 2).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        SetTextCell(wsT.Cell(2, 3), dDateGo);
        wsT.Range("D2:F2").Merge();
        wsT.Cell(2, 4).Value = dDateMain; wsT.Cell(2, 4).Style.Font.FontSize = 18; wsT.Cell(2, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        wsT.Cell(2, 9).Value = "裝櫃:"; wsT.Cell(2, 9).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        SetTextCell(wsT.Cell(2, 10), dDatePack);
        wsT.Row(2).Height = 28;

        int tHdRow = 4;
        string[] twHeaders = { "序號", "品名", "批號", "打包帶", "管色/規格", "淨重", "毛重", "編號", "箱數", "管重(公斤)" };
        for (int ci = 1; ci <= 10; ci++)
        {
            var c = wsT.Cell(tHdRow, ci);
            c.Value = twHeaders[ci - 1];
            c.Style.Font.Bold = true;
            c.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            c.Style.Alignment.WrapText = true;
            ApplyThinBorder(c);
        }
        wsT.Row(tHdRow).Height = 30;

        r = tHdRow + 1;
        for (int i = 0; i < lots.Count; i++)
        {
            wsT.Cell(r, 1).Value = i + 1;
            wsT.Cell(r, 2).Value = lots[i].ChineseName ?? ""; wsT.Cell(r, 2).Style.Alignment.WrapText = true;
            SetTextCell(wsT.Cell(r, 3), lots[i].ItemCode ?? "");
            wsT.Cell(r, 4).Value = lots[i].ColorBelt ?? "";
            wsT.Cell(r, 5).Value = lots[i].ColorCone ?? "";
            wsT.Cell(r, 6).FormulaA1 = $"='DETAIL PACKING LIST'!E{totalRows[i]}"; wsT.Cell(r, 6).Style.NumberFormat.Format = "#,##0.00";
            wsT.Cell(r, 7).FormulaA1 = $"='DETAIL PACKING LIST'!F{totalRows[i]}"; wsT.Cell(r, 7).Style.NumberFormat.Format = "#,##0.00";
            SetTextCell(wsT.Cell(r, 8), string.IsNullOrWhiteSpace(lotRanges[i]) ? "" : $"({lotRanges[i]})");
            wsT.Cell(r, 9).FormulaA1 = $"='DETAIL PACKING LIST'!D{totalRows[i]}"; wsT.Cell(r, 9).Style.NumberFormat.Format = "#,##0";
            wsT.Cell(r, 10).Value = (double)lots[i].WeightPerCone; wsT.Cell(r, 10).Style.NumberFormat.Format = "0.00";

            for (int ci = 1; ci <= 10; ci++)
            {
                var c = wsT.Cell(r, ci);
                ApplyThinBorder(c);
                c.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            }
            wsT.Row(r).Height = 22;
            r++;
        }

        int twTotalRow = r;
        wsT.Range(r, 1, r, 5).Merge();
        wsT.Cell(r, 1).Value = "合計 :";
        wsT.Cell(r, 6).FormulaA1 = lots.Count > 0 ? $"=SUM(F{tHdRow + 1}:F{twTotalRow - 1})" : "=0"; wsT.Cell(r, 6).Style.NumberFormat.Format = "#,##0.00";
        wsT.Cell(r, 7).FormulaA1 = lots.Count > 0 ? $"=SUM(G{tHdRow + 1}:G{twTotalRow - 1})" : "=0"; wsT.Cell(r, 7).Style.NumberFormat.Format = "#,##0.00";
        wsT.Cell(r, 9).FormulaA1 = lots.Count > 0 ? $"=SUM(I{tHdRow + 1}:I{twTotalRow - 1})" : "=0"; wsT.Cell(r, 9).Style.NumberFormat.Format = "#,##0";
        for (int ci = 1; ci <= 10; ci++)
        {
            var c = wsT.Cell(r, ci);
            c.Style.Font.Bold = true;
            c.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            ApplyThinBorder(c);
        }
        ApplyMediumOutsideBorder(wsT.Range(tHdRow, 1, twTotalRow, 10));
        wsT.Row(r).Height = 25;

        r++;
        wsT.Cell(r, 5).Value = "實際數量 :"; wsT.Cell(r, 5).Style.Font.Bold = true; wsT.Cell(r, 5).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        wsT.Cell(r, 6).FormulaA1 = $"=F{twTotalRow}"; wsT.Cell(r, 6).Style.Font.Bold = true; wsT.Cell(r, 6).Style.NumberFormat.Format = "#,##0.00"; wsT.Cell(r, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        wsT.Cell(r, 7).FormulaA1 = $"=G{twTotalRow}"; wsT.Cell(r, 7).Style.Font.Bold = true; wsT.Cell(r, 7).Style.NumberFormat.Format = "#,##0.00"; wsT.Cell(r, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        r += 2;
        wsT.Cell(r, 2).Value = "備註欄 :"; wsT.Cell(r, 2).Style.Font.Bold = true;
        r++;
        wsT.Cell(r, 3).Value = $"櫃號: {pack.ContainerNo ?? ""}";
        r++;
        wsT.Cell(r, 3).Value = $"封條: {pack.SealNo ?? ""}";
        wsT.Cell(r, 6).Value = "筆記:"; wsT.Cell(r, 6).Style.Font.Bold = true; wsT.Cell(r, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;

        wsT.PageSetup.PaperSize = XLPaperSize.A4Paper;
        wsT.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        wsT.PageSetup.FitToPages(1, 1);
        wsT.PageSetup.CenterHorizontally = true;

        // =========================================================================
        // 6. PHIEU XUAT KHO (DELIVERY NOTE) — generated dynamically with Seller Tax Code
        // =========================================================================
        var wsPX = ResetSheet(wb, "PHIEU XUAT KHO");
        wsPX.Style.Font.FontName = "Arial";
        wsPX.Style.Font.FontSize = 11;
        wsPX.Column(1).Width = 4;
        wsPX.Column(2).Width = 14;
        wsPX.Column(3).Width = 48;
        wsPX.Column(4).Width = 13;
        wsPX.Column(5).Width = 13;
        wsPX.Column(6).Width = 13;
        wsPX.Column(7).Width = 18;
        wsPX.Column(8).Width = 18;

        wsPX.Range("B4:E4").Merge(); wsPX.Cell(4, 2).Value = $"SHIPPER (SELLER)  : {sellerName}"; wsPX.Cell(4, 2).Style.Font.Bold = true;
        wsPX.Range("B5:E5").Merge(); wsPX.Cell(5, 2).Value = $"TAX CODE:{sellerTax}";
        wsPX.Range("B6:E6").Merge(); wsPX.Cell(6, 2).Value = $"ADDRESS: {sellerAddr1}";
        wsPX.Range("B7:E7").Merge(); wsPX.Cell(7, 2).Value = sellerAddr2;
        wsPX.Range("B8:E8").Merge(); wsPX.Cell(8, 2).Value = $"TEL: {sellerTel}    FAX: {sellerFax}";
        ApplyMediumOutsideBorder(wsPX.Range("B4:E8"));

        wsPX.Range("G4:H4").Merge(); wsPX.Cell(4, 7).Value = "DELIVERY NOTE"; wsPX.Cell(4, 7).Style.Font.FontSize = 18; wsPX.Cell(4, 7).Style.Font.Bold = true; wsPX.Cell(4, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        wsPX.Cell(5, 7).Value = "DELIVERY NOTE NO:"; wsPX.Cell(5, 7).Style.Font.Bold = true;
        SetTextCell(wsPX.Cell(5, 8), pack.DeliveryNoteNo ?? ""); wsPX.Cell(5, 8).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        wsPX.Cell(6, 7).Value = "DATE:"; wsPX.Cell(6, 7).Style.Font.Bold = true;
        SetTextCell(wsPX.Cell(6, 8), string.IsNullOrWhiteSpace(pack.DeliveryDate) ? dDate : pack.DeliveryDate!); wsPX.Cell(6, 8).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        for (int rr = 4; rr <= 8; rr++) for (int cc = 7; cc <= 8; cc++) ApplyThinBorder(wsPX.Cell(rr, cc));
        ApplyMediumOutsideBorder(wsPX.Range("G4:H8"));

        wsPX.Range("B11:E11").Merge(); wsPX.Cell(11, 2).Value = "DELIVER TO:"; wsPX.Cell(11, 2).Style.Font.Bold = true;
        wsPX.Range("B12:E12").Merge(); wsPX.Cell(12, 2).Value = $"Customer Name: {pack.DeliveryCustomerName ?? buyerName}";
        wsPX.Range("B13:E13").Merge(); wsPX.Cell(13, 2).Value = $"TAX CODE: {pack.DeliveryTaxCode ?? ""}";
        wsPX.Range("B14:E15").Merge(); wsPX.Cell(14, 2).Value = $"Customer Address: {pack.DeliveryAddress ?? buyerAddr}"; wsPX.Cell(14, 2).Style.Alignment.WrapText = true;
        wsPX.Range("B16:E16").Merge(); wsPX.Cell(16, 2).Value = $"Tel:{pack.DeliveryTel ?? buyerTel}    FAX: {pack.DeliveryFax ?? buyerFax}";
        ApplyMediumOutsideBorder(wsPX.Range("B11:E16"));

        wsPX.Range("G12:H12").Merge(); wsPX.Cell(12, 7).Value = $"Shipped by : {sellerName}"; wsPX.Cell(12, 7).Style.Font.Bold = true;
        wsPX.Range("G13:H13").Merge();
        wsPX.Range("G14:H14").Merge(); wsPX.Cell(14, 7).Value = "Transport by:Truck"; wsPX.Cell(14, 7).Style.Font.Bold = true;
        wsPX.Range("G15:H16").Merge(); wsPX.Cell(15, 7).Value = $"LICENSE PLATES: {pack.LicensePlate ?? ""}"; wsPX.Cell(15, 7).Style.Font.Bold = true;
        for (int rr = 12; rr <= 16; rr++) for (int cc = 7; cc <= 8; cc++) ApplyThinBorder(wsPX.Cell(rr, cc));
        ApplyMediumOutsideBorder(wsPX.Range("G12:H16"));

        wsPX.Cell(19, 2).Value = "I. SHIPMENT DETAIL"; wsPX.Cell(19, 2).Style.Font.Bold = true; wsPX.Cell(19, 2).Style.Font.Underline = XLFontUnderlineValues.Single;
        int pxHdRow = 20;
        string[] pxHeaders = { "NO", "Description of Goods", "PO NO.", "No of Pkg\n(Beam/carton)", "Quantity\n(KGS)", "Net.W\n(KGS)", "Gross.W\n(KGS)" };
        for (int ci = 2; ci <= 8; ci++)
        {
            var c = wsPX.Cell(pxHdRow, ci);
            c.Value = pxHeaders[ci - 2];
            c.Style.Font.Bold = true;
            c.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            c.Style.Alignment.WrapText = true;
            ApplyThinBorder(c);
        }
        wsPX.Row(pxHdRow).Height = 32;

        r = 21;
        int pxFirst = r;
        for (int i = 0; i < lots.Count; i++)
        {
            wsPX.Cell(r, 2).Value = i + 1;
            wsPX.Cell(r, 3).Value = lots[i].GoodsName;
            SetTextCell(wsPX.Cell(r, 4), pack.PoNo ?? "");
            wsPX.Cell(r, 5).FormulaA1 = $"='DETAIL PACKING LIST'!D{totalRows[i]}"; wsPX.Cell(r, 5).Style.NumberFormat.Format = "#,##0";
            wsPX.Cell(r, 6).FormulaA1 = $"='DETAIL PACKING LIST'!E{totalRows[i]}"; wsPX.Cell(r, 6).Style.NumberFormat.Format = "#,##0.00";
            wsPX.Cell(r, 7).FormulaA1 = $"='DETAIL PACKING LIST'!E{totalRows[i]}"; wsPX.Cell(r, 7).Style.NumberFormat.Format = "#,##0.00";
            wsPX.Cell(r, 8).FormulaA1 = $"='DETAIL PACKING LIST'!F{totalRows[i]}"; wsPX.Cell(r, 8).Style.NumberFormat.Format = "#,##0.00";
            for (int ci = 2; ci <= 8; ci++)
            {
                var c = wsPX.Cell(r, ci);
                ApplyThinBorder(c);
                c.Style.Alignment.Horizontal = ci == 3 ? XLAlignmentHorizontalValues.Left : XLAlignmentHorizontalValues.Center;
                c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                if (ci == 3) c.Style.Alignment.WrapText = true;
            }
            r++;
        }
        int pxLast = Math.Max(pxFirst, r - 1);

        wsPX.Range(r, 2, r, 4).Merge();
        wsPX.Cell(r, 2).Value = "TOTAL (KGS)";
        wsPX.Cell(r, 5).FormulaA1 = lots.Count > 0 ? $"=SUM(E{pxFirst}:E{pxLast})" : "=0"; wsPX.Cell(r, 5).Style.NumberFormat.Format = "#,##0";
        wsPX.Cell(r, 6).FormulaA1 = lots.Count > 0 ? $"=SUM(F{pxFirst}:F{pxLast})" : "=0"; wsPX.Cell(r, 6).Style.NumberFormat.Format = "#,##0.00";
        wsPX.Cell(r, 7).FormulaA1 = lots.Count > 0 ? $"=SUM(G{pxFirst}:G{pxLast})" : "=0"; wsPX.Cell(r, 7).Style.NumberFormat.Format = "#,##0.00";
        wsPX.Cell(r, 8).FormulaA1 = lots.Count > 0 ? $"=SUM(H{pxFirst}:H{pxLast})" : "=0"; wsPX.Cell(r, 8).Style.NumberFormat.Format = "#,##0.00";
        for (int ci = 2; ci <= 8; ci++)
        {
            var c = wsPX.Cell(r, ci);
            c.Style.Font.Bold = true;
            c.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            c.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            ApplyThinBorder(c);
        }
        ApplyMediumOutsideBorder(wsPX.Range(pxHdRow, 2, r, 8));

        r += 3;
        wsPX.Range(r, 2, r, 3).Merge(); wsPX.Cell(r, 2).Value = "Warehouse keeper"; wsPX.Cell(r, 2).Style.Font.Bold = true; wsPX.Cell(r, 2).Style.Font.Underline = XLFontUnderlineValues.Single; wsPX.Cell(r, 2).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        wsPX.Cell(r, 4).Value = "Prepared by"; wsPX.Cell(r, 4).Style.Font.Bold = true; wsPX.Cell(r, 4).Style.Font.Underline = XLFontUnderlineValues.Single; wsPX.Cell(r, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        wsPX.Cell(r, 6).Value = "Deliverer"; wsPX.Cell(r, 6).Style.Font.Bold = true; wsPX.Cell(r, 6).Style.Font.Underline = XLFontUnderlineValues.Single; wsPX.Cell(r, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        wsPX.Cell(r, 8).Value = "Receiver"; wsPX.Cell(r, 8).Style.Font.Bold = true; wsPX.Cell(r, 8).Style.Font.Underline = XLFontUnderlineValues.Single; wsPX.Cell(r, 8).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        // =========================================================================
        // 7. UPDATE INPUT SHEET (Keep original template styling, sync all values + J1/J2)
        // =========================================================================
        var wsI = wb.Worksheets.TryGetWorksheet("INPUT", out var existingInput)
            ? existingInput
            : wb.Worksheets.Add("INPUT");

        wsI.Cell("J1").Value = sayRow;
        wsI.Cell("J2").FormulaA1 = fA;
        wsI.Cell("C6").Value = docDate;
        wsI.Cell("C6").Style.DateFormat.Format = "dd/mm/yyyy";
        SetTextCell(wsI.Cell("F6"), cNo);
        wsI.Cell("C7").Value = pFrom;
        wsI.Cell("F7").Value = pTo;
        wsI.Cell("C8").Value = sTerm;
        SetTextCell(wsI.Cell("F8"), pack.ContainerNo ?? "");
        SetTextCell(wsI.Cell("C9"), pack.SealNo ?? "");
        SetTextCell(wsI.Cell("F9"), pack.NmPkgNo ?? "");
        if (pack.PackingDate.HasValue)
        {
            wsI.Cell("C10").Value = pack.PackingDate.Value;
            wsI.Cell("C10").Style.DateFormat.Format = "dd/mm/yyyy";
        }
        else wsI.Cell("C10").Clear(XLClearOptions.Contents);
        SetTextCell(wsI.Cell("F10"), pack.HideCno ? "KHONG" : "");

        wsI.Cell("C13").Value = buyerName;
        wsI.Cell("C14").Value = buyerAddr;
        SetTextCell(wsI.Cell("C15"), buyerTel);
        SetTextCell(wsI.Cell("C16"), buyerFax);
        SetTextCell(wsI.Cell("C17"), buyerAcc);
        wsI.Cell("C18").Value = buyerBank;
        wsI.Cell("C19").Value = buyerBankAddr;
        wsI.Cell("C20").Value = buyerRep;

        SetTextCell(wsI.Cell("C23"), pack.DeliveryNoteNo ?? "");
        SetTextCell(wsI.Cell("C24"), pack.DeliveryDate ?? "");
        SetTextCell(wsI.Cell("C25"), pack.PoNo ?? "");
        wsI.Cell("F23").Value = pack.DeliveryCustomerName ?? "";
        SetTextCell(wsI.Cell("F24"), pack.DeliveryTaxCode ?? "");
        SetTextCell(wsI.Cell("F25"), pack.LicensePlate ?? "");
        wsI.Cell("C26").Value = pack.DeliveryAddress ?? "";
        SetTextCell(wsI.Cell("C27"), pack.DeliveryTel ?? "");
        SetTextCell(wsI.Cell("F27"), pack.DeliveryFax ?? "");

        wsI.Cell("K5").Value = art2Title;
        wsI.Cell("K6").Value = art2Body;
        wsI.Cell("K7").Value = art3Title;
        wsI.Cell("K8").Value = art3Body;
        wsI.Cell("K9").Value = art4Title;
        wsI.Cell("K10").Value = art4Body;

        // Clear old sample lot rows 31..60 so exported file contains only this shipment's lots
        wsI.Range("B31:I60").Clear(XLClearOptions.Contents);
        for (int i = 0; i < lots.Count; i++)
        {
            int rowIdx = 31 + i;
            wsI.Cell(rowIdx, 1).Value = i + 1;
            wsI.Cell(rowIdx, 2).Value = lots[i].GoodsName;
            SetTextCell(wsI.Cell(rowIdx, 3), lots[i].ItemCode ?? "");
            wsI.Cell(rowIdx, 4).Value = lots[i].ChineseName ?? "";
            wsI.Cell(rowIdx, 5).Value = (double)lots[i].UnitPrice;
            wsI.Cell(rowIdx, 6).Value = lots[i].ColorBelt ?? "";
            wsI.Cell(rowIdx, 7).Value = lots[i].ColorCone ?? "";
            SetTextCell(wsI.Cell(rowIdx, 8), lotRanges[i]);
            wsI.Cell(rowIdx, 9).Value = (double)lots[i].WeightPerCone;
        }

        // Order tabs cleanly: INPUT, DETAIL PACKING LIST, PACKING LIST, INVOICE, SALES CONTRACT, 首頁, PHIEU XUAT KHO
        wsD.Position = 2;
        wsPL.Position = 3;
        wsInv.Position = 4;
        wsSC.Position = 5;
        wsT.Position = 6;
        wsPX.Position = 7;

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public ParsedExportExcelResult ParseUploadedExcel(Stream fileStream)
    {
        var result = new ParsedExportExcelResult();
        using var wb = new XLWorkbook(fileStream);

        // 1. Read INPUT metadata (if present)
        var inputLotFallback = new List<(string GoodsName, string ItemCode, string ChineseName, decimal UnitPrice, string ColorBelt, string ColorCone, string Range, decimal WeightPerCone)>();
        if (wb.Worksheets.TryGetWorksheet("INPUT", out var wsI))
        {
            result.ContractNo = ReadStr(wsI.Cell("F6"));
            result.DocumentDate = ReadDate(wsI.Cell("C6"));
            result.PortOfLoading = ReadStr(wsI.Cell("C7"));
            result.PortOfDestination = ReadStr(wsI.Cell("F7"));
            result.ShippingTerm = ReadStr(wsI.Cell("C8"));
            result.ContainerNo = ReadStr(wsI.Cell("F8"));
            result.SealNo = ReadStr(wsI.Cell("C9"));
            result.NmPkgNo = ReadStr(wsI.Cell("F9"));
            result.PackingDate = ReadDate(wsI.Cell("C10"));

            var cnoOpt = (ReadStr(wsI.Cell("F10")) ?? "").Trim().ToUpperInvariant();
            if (!string.IsNullOrEmpty(cnoOpt))
            {
                result.HideCno = cnoOpt is "KHONG" or "NO" or "0" or "AN" or "HIDE";
            }

            result.BuyerCompanyName = ReadStr(wsI.Cell("C13"));
            result.BuyerAddress = ReadStr(wsI.Cell("C14"));
            result.BuyerTel = ReadStr(wsI.Cell("C15"));
            result.BuyerFax = ReadStr(wsI.Cell("C16"));
            result.BuyerBankAccount = ReadStr(wsI.Cell("C17"));
            result.BuyerBankName = ReadStr(wsI.Cell("C18"));
            result.BuyerBankAddress = ReadStr(wsI.Cell("C19"));
            result.BuyerRepresentative = ReadStr(wsI.Cell("C20"));

            result.DeliveryNoteNo = ReadStr(wsI.Cell("C23"));
            result.DeliveryDate = ReadStr(wsI.Cell("C24"));
            result.PoNo = ReadStr(wsI.Cell("C25"));
            result.DeliveryCustomerName = ReadStr(wsI.Cell("F23"));
            result.DeliveryTaxCode = ReadStr(wsI.Cell("F24"));
            result.LicensePlate = ReadStr(wsI.Cell("F25"));
            result.DeliveryAddress = ReadStr(wsI.Cell("C26"));
            result.DeliveryTel = ReadStr(wsI.Cell("C27"));
            result.DeliveryFax = ReadStr(wsI.Cell("F27"));

            result.Art2Title = ReadStr(wsI.Cell("K5"));
            result.Art2Body = ReadStr(wsI.Cell("K6"));
            result.Art3Title = ReadStr(wsI.Cell("K7"));
            result.Art3Body = ReadStr(wsI.Cell("K8"));
            result.Art4Title = ReadStr(wsI.Cell("K9"));
            result.Art4Body = ReadStr(wsI.Cell("K10"));

            // Scan rows 31..45 for lot fallbacks (stops at first blank row after 40)
            for (int r = 31; r <= 45; r++)
            {
                var gn = ReadStr(wsI.Cell(r, 2));
                if (string.IsNullOrWhiteSpace(gn))
                {
                    if (r >= 40) break;
                    continue;
                }
                inputLotFallback.Add((
                    gn,
                    ReadStr(wsI.Cell(r, 3)) ?? "",
                    ReadStr(wsI.Cell(r, 4)) ?? "",
                    ReadDec(wsI.Cell(r, 5)),
                    ReadStr(wsI.Cell(r, 6)) ?? "",
                    ReadStr(wsI.Cell(r, 7)) ?? "",
                    ReadStr(wsI.Cell(r, 8)) ?? "",
                    ReadDec(wsI.Cell(r, 9))
                ));
            }
        }

        // Also check 首頁 for ContainerNo / SealNo if blank on INPUT (real LCW.xlsm puts them on 首頁 D15/D16!)
        if (wb.Worksheets.TryGetWorksheet("首頁", out var wsTw))
        {
            int lastTwR = wsTw.LastRowUsed()?.RowNumber() ?? 0;
            for (int r = 1; r <= Math.Min(lastTwR, 40); r++)
            {
                var c3 = ReadStr(wsTw.Cell(r, 3)) ?? "";
                var c4 = ReadStr(wsTw.Cell(r, 4)) ?? "";
                if (string.IsNullOrWhiteSpace(result.ContainerNo) && c3.Contains("櫃號"))
                {
                    var afterColon = c3.Split(':').Skip(1).FirstOrDefault()?.Trim();
                    result.ContainerNo = !string.IsNullOrWhiteSpace(afterColon) ? afterColon : c4;
                }
                if (string.IsNullOrWhiteSpace(result.SealNo) && c3.Contains("封條"))
                {
                    var afterColon = c3.Split(':').Skip(1).FirstOrDefault()?.Trim();
                    result.SealNo = !string.IsNullOrWhiteSpace(afterColon) ? afterColon : c4;
                }
            }
        }

        // Read Invoice prices as secondary fallback (in case user updated price on INVOICE)
        var invoicePriceByOrder = new List<decimal>();
        if (wb.Worksheets.TryGetWorksheet("INVOICE", out var wsInv))
        {
            if (string.IsNullOrWhiteSpace(result.ContractNo))
            {
                result.ContractNo = ReadStr(wsInv.Cell("B9"));
            }
            int lastInvR = wsInv.LastRowUsed()?.RowNumber() ?? 0;
            for (int r = 24; r <= lastInvR; r++)
            {
                var desc = ReadStr(wsInv.Cell(r, 2)) ?? "";
                if (desc.StartsWith("TOTAL", StringComparison.OrdinalIgnoreCase)) break;
                if (!string.IsNullOrWhiteSpace(desc))
                {
                    invoicePriceByOrder.Add(ReadDec(wsInv.Cell(r, 4)));
                }
            }
        }

        // 2. Parse DETAIL PACKING LIST (Primary Source of Truth for Lots + Cartons + Weights)
        var wsD = wb.Worksheets.FirstOrDefault(s => s.Name.Equals("DETAIL PACKING LIST", StringComparison.OrdinalIgnoreCase));
        if (wsD == null)
        {
            throw new InvalidOperationException("Không tìm thấy sheet 'DETAIL PACKING LIST' trong tệp Excel tải lên.");
        }

        if (string.IsNullOrWhiteSpace(result.ContractNo))
        {
            result.ContractNo = ReadStr(wsD.Cell("I6"));
        }
        if (!result.DocumentDate.HasValue)
        {
            result.DocumentDate = ReadDate(wsD.Cell("I7"));
        }

        int maxRow = wsD.LastRowUsed()?.RowNumber() ?? 0;
        int lotIndex = 0;

        for (int r = 1; r <= maxRow; r++)
        {
            var labelB = (ReadStr(wsD.Cell(r, 2)) ?? "").Trim();
            if (!labelB.StartsWith("NAME OF GOODS", StringComparison.OrdinalIgnoreCase)) continue;

            lotIndex++;
            int ls = r;
            var fallback = lotIndex - 1 < inputLotFallback.Count ? inputLotFallback[lotIndex - 1] : default;

            string goodsName = ReadStr(wsD.Cell(ls, 3)) ?? fallback.GoodsName ?? $"Mặt hàng {lotIndex}";
            decimal unitPrice = ReadDec(wsD.Cell(ls, 10));
            if (unitPrice <= 0 && fallback.UnitPrice > 0) unitPrice = fallback.UnitPrice;
            if (unitPrice <= 0 && lotIndex - 1 < invoicePriceByOrder.Count && invoicePriceByOrder[lotIndex - 1] > 0)
                unitPrice = invoicePriceByOrder[lotIndex - 1];

            string? itemCode = fallback.ItemCode;
            string? chineseName = fallback.ChineseName;
            string? rawRange = fallback.Range;

            // Scan metadata lines ls..ls+8 in columns B & C
            for (int m = ls; m <= Math.Min(ls + 8, maxRow); m++)
            {
                var lb = (ReadStr(wsD.Cell(m, 2)) ?? "").Trim();
                if (lb.Equals("TOTAL", StringComparison.OrdinalIgnoreCase)) break;
                if (lb.StartsWith("CTNS NO", StringComparison.OrdinalIgnoreCase))
                {
                    var v = ReadStr(wsD.Cell(m, 3));
                    if (!string.IsNullOrWhiteSpace(v)) rawRange = v;
                }
                else if (lb.StartsWith("ITEM CODE", StringComparison.OrdinalIgnoreCase))
                {
                    var v = ReadStr(wsD.Cell(m, 3));
                    if (!string.IsNullOrWhiteSpace(v)) itemCode = v;
                }
                else if (lb.Contains("品名"))
                {
                    var v = ReadStr(wsD.Cell(m, 3));
                    if (!string.IsNullOrWhiteSpace(v)) chineseName = v;
                }
            }

            // Scan carton rows from ls until TOTAL row or next NAME OF GOODS
            var cartons = new List<ExportPackingCartonDto>();
            int endBlockRow = ls;
            int sortOrder = 0;

            for (int cr = ls; cr <= maxRow; cr++)
            {
                var colB = (ReadStr(wsD.Cell(cr, 2)) ?? "").Trim();
                if (cr > ls && colB.StartsWith("NAME OF GOODS", StringComparison.OrdinalIgnoreCase))
                {
                    endBlockRow = cr - 1;
                    break;
                }
                if (colB.Equals("TOTAL", StringComparison.OrdinalIgnoreCase))
                {
                    endBlockRow = cr;
                    break;
                }

                int cartonNo = ReadInt(wsD.Cell(cr, 4));
                decimal nw = ReadDec(wsD.Cell(cr, 5));
                decimal gw = ReadDec(wsD.Cell(cr, 6));
                var belt = ReadStr(wsD.Cell(cr, 7));
                var cone = ReadStr(wsD.Cell(cr, 8));
                decimal wCone = ReadDec(wsD.Cell(cr, 9));

                if (cartonNo > 0 || nw > 0 || gw > 0)
                {
                    sortOrder++;
                    cartons.Add(new ExportPackingCartonDto
                    {
                        CartonNo = cartonNo > 0 ? cartonNo : sortOrder,
                        SortOrder = sortOrder,
                        NetWeight = Math.Round(nw, 4),
                        GrossWeight = Math.Round(gw, 4),
                        ColorBelt = !string.IsNullOrWhiteSpace(belt) ? belt : fallback.ColorBelt,
                        ColorCone = !string.IsNullOrWhiteSpace(cone) ? cone : fallback.ColorCone,
                        WeightPerCone = wCone > 0 ? wCone : fallback.WeightPerCone
                    });
                }

                endBlockRow = cr;
            }

            var lotBelt = cartons.FirstOrDefault(c => !string.IsNullOrWhiteSpace(c.ColorBelt))?.ColorBelt ?? fallback.ColorBelt ?? "";
            var lotCone = cartons.FirstOrDefault(c => !string.IsNullOrWhiteSpace(c.ColorCone))?.ColorCone ?? fallback.ColorCone ?? "";
            var lotWCone = cartons.FirstOrDefault(c => c.WeightPerCone > 0)?.WeightPerCone ?? fallback.WeightPerCone;

            decimal totalNw = cartons.Sum(c => c.NetWeight);
            decimal totalGw = cartons.Sum(c => c.GrossWeight);
            string computedRange = cartons.Count > 0 ? FormatCartonRanges(cartons.Select(c => c.CartonNo)) : (rawRange ?? "");

            result.Lots.Add(new ExportPackingLotDto
            {
                LotOrder = lotIndex,
                GoodsName = goodsName,
                ItemCode = itemCode,
                ChineseName = chineseName,
                UnitPrice = unitPrice,
                ColorBelt = lotBelt,
                ColorCone = lotCone,
                WeightPerCone = lotWCone,
                CartonRangeText = computedRange,
                CartonCount = cartons.Count,
                TotalNetWeight = Math.Round(totalNw, 4),
                TotalGrossWeight = Math.Round(totalGw, 4),
                TotalAmount = Math.Round(totalNw * unitPrice, 4),
                Cartons = cartons
            });

            r = endBlockRow; // advance loop past this lot
        }

        return result;
    }

    // ==================== EXCEL STYLING & SAFE READ HELPERS ====================
    private static IXLWorksheet ResetSheet(XLWorkbook wb, string name)
    {
        if (wb.Worksheets.TryGetWorksheet(name, out var ws))
        {
            while (ws.Pictures.Any())
            {
                ws.Pictures.First().Delete();
            }
            ws.Unmerge();
            ws.Clear(XLClearOptions.All);
            return ws;
        }
        return wb.Worksheets.Add(name);
    }

    private static void WriteCompanyHeader5Col(IXLWorksheet ws, string name, string addr1, string addr2, string tel, string fax)
    {
        ws.Range("A1:E1").Merge();
        ws.Cell(1, 1).Value = name;
        ws.Cell(1, 1).Style.Font.Bold = true;
        ws.Cell(1, 1).Style.Font.FontSize = 22;
        ws.Cell(1, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        ws.Range("A2:E2").Merge();
        ws.Cell(2, 1).Value = addr1;
        ws.Cell(2, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        ws.Range("A3:E3").Merge();
        ws.Cell(3, 1).Value = addr2;
        ws.Cell(3, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        ws.Cell(4, 4).Value = $"TEL: {tel}";
        ws.Cell(5, 4).Value = $"FAX: {fax}";
    }

    private static void WriteMarksBlock(IXLWorksheet ws, int r, int lastCol, string marksLine1, string marksLine2, string commodityHdr, string shippingTerm)
    {
        SetTextCell(ws.Cell(r, 1), marksLine1);
        ws.Cell(r, 1).Style.Font.Bold = true;
        ws.Cell(r, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Cell(r, 1).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Cell(r, 1).Style.Alignment.WrapText = true;

        SetTextCell(ws.Cell(r + 1, 1), marksLine2);
        ws.Cell(r + 1, 1).Style.Font.Bold = true;
        ws.Cell(r + 1, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Cell(r + 1, 1).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Cell(r + 1, 1).Style.Alignment.WrapText = true;

        ws.Range(r, 2, r + 1, 2).Merge();
        ws.Cell(r, 2).Value = commodityHdr;
        ws.Cell(r, 2).Style.Font.Bold = true;
        ws.Cell(r, 2).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Cell(r, 2).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;

        ws.Range(r, 3, r + 1, lastCol).Merge();
        ws.Cell(r, 3).Value = shippingTerm;
        ws.Cell(r, 3).Style.Font.Bold = true;
        ws.Cell(r, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Cell(r, 3).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;

        for (int ci = 1; ci <= lastCol; ci++)
        {
            ApplyThinBorder(ws.Cell(r, ci));
            ApplyThinBorder(ws.Cell(r + 1, ci));
        }
    }

    private static int WriteMultiLine(IXLWorksheet ws, int startRow, int col, string text)
    {
        if (string.IsNullOrEmpty(text)) return startRow;
        var lines = text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
        for (int i = 0; i < lines.Length; i++)
        {
            ws.Cell(startRow + i, col).Value = lines[i];
            ws.Cell(startRow + i, col).Style.Alignment.Vertical = XLAlignmentVerticalValues.Top;
        }
        return startRow + lines.Length;
    }

    private static void SetTextCell(IXLCell cell, string value)
    {
        cell.Style.NumberFormat.Format = "@";
        cell.Value = value ?? "";
    }

    private static void ApplyThinBorder(IXLCell cell)
    {
        cell.Style.Border.TopBorder = XLBorderStyleValues.Thin;
        cell.Style.Border.BottomBorder = XLBorderStyleValues.Thin;
        cell.Style.Border.LeftBorder = XLBorderStyleValues.Thin;
        cell.Style.Border.RightBorder = XLBorderStyleValues.Thin;
    }

    private static void ApplyMediumOutsideBorder(IXLRange range)
    {
        range.Style.Border.OutsideBorder = XLBorderStyleValues.Medium;
    }

    private static string? ReadStr(IXLCell cell)
    {
        try
        {
            if (cell.IsEmpty()) return null;
            if (cell.HasFormula)
            {
                var cv = cell.CachedValue;
                if (!cv.IsBlank) return cv.ToString()?.Trim();
            }
            var str = cell.GetFormattedString()?.Trim();
            if (string.IsNullOrEmpty(str)) str = cell.Value.ToString()?.Trim();
            return string.IsNullOrWhiteSpace(str) ? null : str;
        }
        catch
        {
            return null;
        }
    }

    private static decimal ReadDec(IXLCell cell)
    {
        try
        {
            if (cell.IsEmpty()) return 0m;
            if (cell.HasFormula)
            {
                var cv = cell.CachedValue;
                if (cv.IsNumber) return (decimal)cv.GetNumber();
                var txt = cv.ToString()?.Trim();
                if (!string.IsNullOrEmpty(txt) && TryParseFlexDecimal(txt, out var parsed)) return parsed;
            }
            if (cell.DataType == XLDataType.Number) return (decimal)cell.GetDouble();
            var raw = cell.GetString()?.Trim();
            if (!string.IsNullOrEmpty(raw) && TryParseFlexDecimal(raw, out var d)) return d;
            return 0m;
        }
        catch
        {
            return 0m;
        }
    }

    private static int ReadInt(IXLCell cell)
    {
        var dec = ReadDec(cell);
        return dec > 0 ? (int)Math.Round(dec, MidpointRounding.AwayFromZero) : 0;
    }

    private static DateTime? ReadDate(IXLCell cell)
    {
        try
        {
            if (cell.IsEmpty()) return null;
            if (cell.DataType == XLDataType.DateTime) return DateTime.SpecifyKind(cell.GetDateTime(), DateTimeKind.Utc);
            var raw = ReadStr(cell);
            if (string.IsNullOrWhiteSpace(raw)) return null;
            string[] formats = { "dd/MM/yyyy", "d/M/yyyy", "yyyy-MM-dd", "MMMM dd, yyyy", "MMM dd, yyyy", "dd-MM-yyyy" };
            if (DateTime.TryParseExact(raw, formats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var dt))
                return DateTime.SpecifyKind(dt, DateTimeKind.Utc);
            if (DateTime.TryParse(raw, CultureInfo.InvariantCulture, DateTimeStyles.None, out var dt2))
                return DateTime.SpecifyKind(dt2, DateTimeKind.Utc);
            return null;
        }
        catch
        {
            return null;
        }
    }

    private static bool TryParseFlexDecimal(string raw, out decimal value)
    {
        raw = raw.Trim();
        if (decimal.TryParse(raw, NumberStyles.Any, CultureInfo.InvariantCulture, out value)) return true;
        // Handle Vietnamese/European comma decimal like "4,8" (seen in LCW.xlsm INPUT E49!)
        var norm = raw.Replace(",", ".");
        return decimal.TryParse(norm, NumberStyles.Any, CultureInfo.InvariantCulture, out value);
    }
}

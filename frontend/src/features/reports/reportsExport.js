/**
 * IMEX N — Xuất Excel Kế Toán Đa Sheet (.xlsx) & In Báo Cáo A4 / PDF (reportsExport.js)
 */
import { toast } from '../../core/api.js';
import { CHANNEL_INFO, esc, fmtDate, fmtQty, fmtUsd, fmtVnd } from '../shared/tradeDataStore.js';

export function exportReportsWorkbook({ flowMode, periodLabel, shipments, items, partnerGroups, productGroups }) {
  const XLSX = window.XLSX;
  if (!XLSX) {
    toast('Thư viện SheetJS chưa sẵn sàng', 'error');
    return;
  }
  if (shipments.length === 0 && items.length === 0) {
    toast('Không có số liệu báo cáo nào để xuất Excel', 'warning');
    return;
  }

  const wb = XLSX.utils.book_new();

  // Sheet 1: Tổng hợp lô hàng & Thuế Hải quan
  const s1 = shipments.map((s, idx) => {
    const ch = s.customsChannel !== null ? (CHANNEL_INFO[s.customsChannel]?.label || '') : '';
    return {
      'STT': idx + 1,
      'Mã Lô Hàng': s.shipmentCode,
      'Ngày Tạo': fmtDate(s.date),
      'Loại Hình': s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu',
      'Đối Tác (NCC / KH)': s.partnerName,
      'Quốc Gia': s.partnerCountry || '',
      'Số Invoice': s.invoiceNumbers.join(', '),
      'Số Tờ Khai HQ': s.declarationNumbers.join(', '),
      'Phân Luồng HQ': ch,
      'Tỷ Giá HQ': s.customsExchangeRate || '',
      'Sản Lượng (kg)': s.totalQuantity,
      'Loại Tiền': s.currency,
      'Trị Giá USD': s.totalUsd || '',
      'Trị Giá VNĐ': s.totalVnd || '',
      'Thuế HQ Phải Nộp (VNĐ)': s.customsTaxVnd || '',
      'Trạng Thái': s.statusVi
    };
  });
  const ws1 = XLSX.utils.json_to_sheet(s1);
  ws1['!cols'] = [
    { wch: 5 }, { wch: 15 }, { wch: 12 }, { wch: 11 }, { wch: 28 }, { wch: 12 },
    { wch: 18 }, { wch: 16 }, { wch: 13 }, { wch: 11 }, { wch: 14 }, { wch: 9 },
    { wch: 15 }, { wch: 17 }, { wch: 18 }, { wch: 18 }
  ];
  XLSX.utils.book_append_sheet(wb, ws1, '1_TongHop_LoHang');

  // Sheet 2: Sổ chi tiết mặt hàng
  const s2 = items.map((it, idx) => ({
    'STT': idx + 1,
    'Ngày GD': fmtDate(it.date),
    'Loại Hình': it.shipmentType === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu',
    'Mã Lô Hàng': it.shipmentCode,
    'Số Invoice': it.invoiceNumber || '',
    'Số TKHQ': it.declarationNumber || '',
    'Đối Tác': it.partnerName,
    'Mã SKU': it.sku,
    'Tên Mặt Hàng': it.productName,
    'Mã HS': it.hsCode || '',
    'ĐVT': it.unit,
    'Số Lượng': it.quantity,
    'Loại Tiền': it.currency,
    'Đơn Giá': it.unitPrice,
    'Thành Tiền USD': it.totalAmountUsd || '',
    'Thành Tiền VNĐ': it.totalAmountVnd || '',
    'Trạng Thái': it.statusVi
  }));
  const ws2 = XLSX.utils.json_to_sheet(s2);
  ws2['!cols'] = [
    { wch: 5 }, { wch: 12 }, { wch: 11 }, { wch: 15 }, { wch: 16 }, { wch: 15 },
    { wch: 28 }, { wch: 18 }, { wch: 30 }, { wch: 12 }, { wch: 7 }, { wch: 13 },
    { wch: 9 }, { wch: 11 }, { wch: 15 }, { wch: 17 }, { wch: 16 }
  ];
  XLSX.utils.book_append_sheet(wb, ws2, '2_SoChiTiet_HangHoa');

  // Sheet 3: Tổng hợp theo đối tác
  const s3 = partnerGroups.map((g, idx) => ({
    'STT': idx + 1,
    'Tên Đối Tác': g.partnerName,
    'Loại Hình': g.shipmentType === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu',
    'Quốc Gia': g.partnerCountry || '',
    'Số Lô': g.shipmentCount,
    'Sản Lượng (kg)': g.totalQty,
    'Tỷ Trọng SL (%)': Number(g.qtySharePct.toFixed(2)),
    'Giá BQ USD/kg': g.avgUsdPerKg ? Number(g.avgUsdPerKg.toFixed(4)) : '',
    'Kim Ngạch USD': g.totalUsd || '',
    'Kim Ngạch VNĐ': g.totalVnd || '',
    'Tổng Thuế HQ (VNĐ)': g.customsTaxVnd || ''
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(s3), '3_TongHop_DoiTac');

  // Sheet 4: Tổng hợp theo mặt hàng sợi
  const s4 = productGroups.map((g, idx) => ({
    'STT': idx + 1,
    'Mã SKU': g.sku,
    'Tên Mặt Hàng Sợi': g.productName,
    'Mã HS': g.hsCode || '',
    'Số Lô': g.shipmentCount,
    'Tổng Sản Lượng (kg)': g.totalQty,
    'Tỷ Trọng SL (%)': Number(g.qtySharePct.toFixed(2)),
    'Đơn Giá BQ (USD)': g.avgUsd ? Number(g.avgUsd.toFixed(4)) : '',
    'Kim Ngạch USD': g.totalUsd || '',
    'Kim Ngạch VNĐ': g.totalVnd || ''
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(s4), '4_TongHop_MatHang');

  const prefix = flowMode === 'Import' ? 'NhapKhau' : (flowMode === 'Export' ? 'XuatKhau' : 'TongHopXNK');
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  XLSX.writeFile(wb, `IMEX_BaoCao_${prefix}_${stamp}.xlsx`);
  toast(`Đã xuất báo cáo Excel 4 sheet (${periodLabel})`, 'success');
}

export function printExecutiveReport({ title, periodLabel, activeTab, shipments, items, partnerGroups, productGroups }) {
  const win = window.open('', '_blank');
  if (!win) {
    toast('Vui lòng cho phép mở cửa sổ bật lên (popup) để in báo cáo A4', 'warning');
    return;
  }

  const sumQty = shipments.reduce((a, s) => a + s.totalQuantity, 0);
  const sumUsd = shipments.reduce((a, s) => a + s.totalUsd, 0);
  const sumVnd = shipments.reduce((a, s) => a + s.totalVnd, 0);
  const sumTax = shipments.reduce((a, s) => a + s.customsTaxVnd, 0);
  const todayStr = new Date().toLocaleDateString('vi-VN');

  let tableHtml = '';
  if (activeTab === 'by-partner') {
    tableHtml = `
      <table>
        <thead>
          <tr><th>#</th><th>Đối tác (NCC / KH)</th><th>Loại</th><th>Số lô</th><th class="r">Sản lượng (kg)</th><th class="r">Tỷ trọng</th><th class="r">Kim ngạch USD</th><th class="r">Kim ngạch VNĐ</th><th class="r">Thuế HQ (₫)</th></tr>
        </thead>
        <tbody>
          ${partnerGroups.map((g, i) => `
            <tr>
              <td class="c">${i + 1}</td>
              <td><strong>${esc(g.partnerName)}</strong></td>
              <td class="c">${g.shipmentType === 'Export' ? 'Xuất' : 'Nhập'}</td>
              <td class="c">${g.shipmentCount}</td>
              <td class="r">${fmtQty(g.totalQty)}</td>
              <td class="r">${g.qtySharePct.toFixed(1)}%</td>
              <td class="r">${g.totalUsd > 0 ? `$${fmtUsd(g.totalUsd)}` : '—'}</td>
              <td class="r">${g.totalVnd > 0 ? `${fmtVnd(g.totalVnd)} ₫` : '—'}</td>
              <td class="r">${g.customsTaxVnd > 0 ? `${fmtVnd(g.customsTaxVnd)} ₫` : '—'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } else if (activeTab === 'by-product') {
    tableHtml = `
      <table>
        <thead>
          <tr><th>#</th><th>Mã SKU</th><th>Tên mặt hàng sợi</th><th>Mã HS</th><th>Số lô</th><th class="r">Sản lượng (kg)</th><th class="r">Giá BQ USD</th><th class="r">Kim ngạch USD</th><th class="r">Kim ngạch VNĐ</th></tr>
        </thead>
        <tbody>
          ${productGroups.map((g, i) => `
            <tr>
              <td class="c">${i + 1}</td>
              <td><strong>${esc(g.sku)}</strong></td>
              <td>${esc(g.productName)}</td>
              <td class="c">${esc(g.hsCode || '—')}</td>
              <td class="c">${g.shipmentCount}</td>
              <td class="r">${fmtQty(g.totalQty)}</td>
              <td class="r">${g.avgUsd > 0 ? `$${fmtUsd(g.avgUsd)}` : '—'}</td>
              <td class="r">${g.totalUsd > 0 ? `$${fmtUsd(g.totalUsd)}` : '—'}</td>
              <td class="r">${g.totalVnd > 0 ? `${fmtVnd(g.totalVnd)} ₫` : '—'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } else if (activeTab === 'by-shipment') {
    tableHtml = `
      <table>
        <thead>
          <tr><th>#</th><th>Mã lô</th><th>Ngày</th><th>Loại</th><th>Đối tác</th><th>Invoice / TKHQ</th><th class="r">Sản lượng (kg)</th><th class="r">Trị giá USD</th><th class="r">Trị giá VNĐ</th><th class="r">Thuế HQ (₫)</th></tr>
        </thead>
        <tbody>
          ${shipments.map((s, i) => `
            <tr>
              <td class="c">${i + 1}</td>
              <td><strong>${esc(s.shipmentCode)}</strong></td>
              <td class="c">${fmtDate(s.date)}</td>
              <td class="c">${s.type === 'Export' ? 'Xuất' : 'Nhập'}</td>
              <td>${esc(s.partnerName)}</td>
              <td>${esc([...s.invoiceNumbers, ...s.declarationNumbers].join(' / ') || '—')}</td>
              <td class="r">${fmtQty(s.totalQuantity)}</td>
              <td class="r">${s.totalUsd > 0 ? `$${fmtUsd(s.totalUsd)}` : '—'}</td>
              <td class="r">${s.totalVnd > 0 ? `${fmtVnd(s.totalVnd)} ₫` : '—'}</td>
              <td class="r">${s.customsTaxVnd > 0 ? `${fmtVnd(s.customsTaxVnd)} ₫` : '—'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } else {
    tableHtml = `
      <table>
        <thead>
          <tr><th>#</th><th>Ngày</th><th>Mã lô</th><th>Invoice</th><th>Đối tác</th><th>SKU &amp; Mặt hàng</th><th class="r">SL (kg)</th><th class="r">Đơn giá</th><th class="r">USD</th><th class="r">VNĐ</th></tr>
        </thead>
        <tbody>
          ${items.map((it, i) => `
            <tr>
              <td class="c">${i + 1}</td>
              <td class="c">${fmtDate(it.date)}</td>
              <td><strong>${esc(it.shipmentCode)}</strong></td>
              <td>${esc(it.invoiceNumber || '—')}</td>
              <td>${esc(it.partnerName)}</td>
              <td><strong>${esc(it.sku)}</strong> — ${esc(it.productName)}</td>
              <td class="r">${fmtQty(it.quantity)}</td>
              <td class="r">${it.isVnd ? fmtVnd(it.unitPrice) : `$${fmtUsd(it.unitPrice)}`}</td>
              <td class="r">${it.totalAmountUsd > 0 ? `$${fmtUsd(it.totalAmountUsd)}` : '—'}</td>
              <td class="r">${it.totalAmountVnd > 0 ? `${fmtVnd(it.totalAmountVnd)} ₫` : '—'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  win.document.write(`
    <!DOCTYPE html>
    <html lang="vi">
    <head>
      <meta charset="UTF-8">
      <title>${esc(title)}</title>
      <style>
        @page { size: A4 landscape; margin: 12mm; }
        body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.4; margin: 0; }
        .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; }
        .co { font-size: 11px; }
        .title { text-align: center; flex: 1; }
        .title h1 { margin: 0; font-size: 16px; text-transform: uppercase; letter-spacing: 0.4px; }
        .title p { margin: 3px 0 0; color: #475569; font-size: 11px; }
        .kpi-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 10px; }
        .kpi { border: 1px solid #cbd5e1; border-radius: 4px; padding: 6px 10px; background: #f8fafc; }
        .kpi .l { font-size: 10px; color: #64748b; text-transform: uppercase; }
        .kpi .v { font-size: 13px; font-weight: 700; margin-top: 2px; }
        table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
        th, td { border: 1px solid #cbd5e1; padding: 4px 6px; }
        th { background: #f1f5f9; font-weight: 700; text-align: left; }
        .r { text-align: right; font-variant-numeric: tabular-nums; }
        .c { text-align: center; }
        .sig { display: grid; grid-template-columns: repeat(3, 1fr); margin-top: 24px; text-align: center; font-size: 11px; }
        .sig em { color: #64748b; font-size: 10px; }
      </style>
    </head>
    <body onload="window.print(); window.close();">
      <div class="head">
        <div class="co"><strong>CÔNG TY TNHH / CP XUẤT NHẬP KHẨU IMEX</strong><br>Hệ thống Quản trị XNK Sợi</div>
        <div class="title">
          <h1>${esc(title)}</h1>
          <p>Kỳ báo cáo: <strong>${esc(periodLabel)}</strong> · Ngày in: ${todayStr}</p>
        </div>
        <div class="co" style="text-align:right;">Mẫu sổ kế toán XNK<br>Đơn vị tiền tệ: USD / VNĐ</div>
      </div>

      <div class="kpi-row">
        <div class="kpi"><div class="l">Tổng lô hàng</div><div class="v">${shipments.length} lô (${items.length} dòng)</div></div>
        <div class="kpi"><div class="l">Tổng sản lượng sợi</div><div class="v">${fmtQty(sumQty)} kg</div></div>
        <div class="kpi"><div class="l">Tổng kim ngạch USD / VNĐ</div><div class="v">$${fmtUsd(sumUsd)}${sumVnd > 0 ? ` · ${fmtVnd(sumVnd)} ₫` : ''}</div></div>
        <div class="kpi"><div class="l">Tổng thuế Hải quan</div><div class="v">${fmtVnd(sumTax)} ₫</div></div>
      </div>

      ${tableHtml}

      <div class="sig">
        <div><strong>NGƯỜI LẬP BIỂU</strong><br><em>(Ký, ghi rõ họ tên)</em></div>
        <div><strong>KẾ TOÁN TRƯỞNG</strong><br><em>(Ký, ghi rõ họ tên)</em></div>
        <div><strong>GIÁM ĐỐC ĐIỀU HÀNH</strong><br><em>(Ký tên, đóng dấu)</em></div>
      </div>
    </body>
    </html>
  `);
  win.document.close();
}

/**
 * IMEX N — Trình tổng hợp & hiển thị 4 góc nhìn Bảng Báo Cáo (reportsTables.js)
 * Views:
 * 1. detailed     — Sổ chi tiết từng dòng hàng XNK
 * 2. by-partner   — Báo cáo tổng hợp theo Nhà cung cấp / Khách hàng (có % tỷ trọng & dòng con)
 * 3. by-product   — Báo cáo tổng hợp theo Mặt hàng sợi SKU (có giá min/tb/max & dòng con)
 * 4. by-shipment  — Sổ tổng hợp Lô hàng, Chứng từ & Thuế Hải quan
 */
import {
  CHANNEL_INFO,
  esc,
  fmtDate,
  fmtQty,
  fmtUsd,
  fmtVnd,
  fmtCurrencyAmount,
  getSortSVG
} from '../shared/tradeDataStore.js';

export const REPORT_DETAIL_COLUMNS = [
  { key: 'date',              label: 'Ngày GD',            visible: true,  sortable: true,  width: '94px',  align: 'center' },
  { key: 'shipmentCode',      label: 'Mã lô hàng',         visible: true,  sortable: true,  width: '124px' },
  { key: 'invoiceNumber',     label: 'Số Invoice',         visible: true,  sortable: true,  width: '132px' },
  { key: 'declarationNumber', label: 'Số TKHQ',            visible: true,  sortable: false, width: '124px' },
  { key: 'partnerName',       label: 'Đối tác (NCC / KH)', visible: true,  sortable: true,  minWidth: '175px' },
  { key: 'sku',               label: 'Mã SKU',             visible: true,  sortable: true,  width: '150px' },
  { key: 'productName',       label: 'Tên mặt hàng sợi',   visible: true,  sortable: true,  minWidth: '185px' },
  { key: 'quantity',          label: 'Số lượng (kg)',      visible: true,  sortable: true,  width: '106px', align: 'right' },
  { key: 'unitPrice',         label: 'Đơn giá',            visible: true,  sortable: true,  width: '96px',  align: 'right' },
  { key: 'totalAmountUsd',    label: 'Thành tiền (USD)',   visible: true,  sortable: true,  width: '124px', align: 'right' },
  { key: 'totalAmountVnd',    label: 'Thành tiền (VNĐ)',   visible: true,  sortable: true,  width: '126px', align: 'right' },
  { key: 'deliveryTerm',      label: 'Incoterm',           visible: false, sortable: false, width: '82px',  align: 'center' },
  { key: 'portOfDischarge',   label: 'Cảng dỡ hàng',       visible: false, sortable: false, width: '135px' },
  { key: 'statusVi',          label: 'Trạng thái',         visible: true,  sortable: false, width: '122px', align: 'center' }
];

function refreshIcons() {
  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
}

// ── Aggregation Helpers ──────────────────────────────────────────────────────
export function aggregateByPartner(filteredItems, filteredShipments) {
  const taxByPartner = new Map();
  const shipCountByPartner = new Map();

  filteredShipments.forEach(s => {
    const key = `${s.type}::${s.partnerName}`;
    taxByPartner.set(key, (taxByPartner.get(key) || 0) + Number(s.customsTaxVnd || 0));
    shipCountByPartner.set(key, (shipCountByPartner.get(key) || 0) + 1);
  });

  const map = new Map();
  filteredItems.forEach(it => {
    const key = `${it.shipmentType}::${it.partnerName}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        partnerName: it.partnerName,
        partnerCountry: it.partnerCountry || '',
        shipmentType: it.shipmentType,
        shipmentIds: new Set(),
        lineCount: 0,
        totalQty: 0,
        totalUsd: 0,
        totalVnd: 0,
        customsTaxVnd: taxByPartner.get(key) || 0,
        items: []
      });
    }
    const g = map.get(key);
    if (it.shipmentId) g.shipmentIds.add(it.shipmentId);
    g.lineCount++;
    g.totalQty += Number(it.quantity || 0);
    g.totalUsd += Number(it.totalAmountUsd || 0);
    g.totalVnd += Number(it.totalAmountVnd || 0);
    g.items.push(it);
  });

  // Đảm bảo lô hàng chưa có dòng hàng vẫn xuất hiện trong tổng hợp đối tác
  filteredShipments.forEach(s => {
    const key = `${s.type}::${s.partnerName}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        partnerName: s.partnerName,
        partnerCountry: s.partnerCountry || '',
        shipmentType: s.type,
        shipmentIds: new Set([s.id]),
        lineCount: s.items.length,
        totalQty: s.totalQuantity,
        totalUsd: s.totalUsd,
        totalVnd: s.totalVnd,
        customsTaxVnd: s.customsTaxVnd,
        items: []
      });
    }
  });

  const totalAllQty = Array.from(map.values()).reduce((sum, g) => sum + g.totalQty, 0);

  return Array.from(map.values())
    .map(g => ({
      ...g,
      shipmentCount: Math.max(g.shipmentIds.size, shipCountByPartner.get(g.key) || 0),
      avgUsdPerKg: g.totalQty > 0 && g.totalUsd > 0 ? g.totalUsd / g.totalQty : 0,
      qtySharePct: totalAllQty > 0 ? (g.totalQty / totalAllQty) * 100 : 0
    }))
    .sort((a, b) => (b.totalUsd + b.totalVnd / 25000) - (a.totalUsd + a.totalVnd / 25000));
}

export function aggregateByProduct(filteredItems) {
  const map = new Map();
  filteredItems.forEach(it => {
    const key = (it.sku || it.productName || 'UNKNOWN').toUpperCase();
    if (!map.has(key)) {
      map.set(key, {
        key,
        sku: it.sku || '—',
        productName: it.productName || '—',
        hsCode: it.hsCode || '',
        unit: it.unit || 'kg',
        shipmentIds: new Set(),
        lineCount: 0,
        totalQty: 0,
        totalUsd: 0,
        totalVnd: 0,
        minUsd: Infinity,
        maxUsd: 0,
        usdQtySum: 0,
        items: []
      });
    }
    const g = map.get(key);
    if (it.shipmentId) g.shipmentIds.add(it.shipmentId);
    g.lineCount++;
    g.totalQty += Number(it.quantity || 0);
    g.totalUsd += Number(it.totalAmountUsd || 0);
    g.totalVnd += Number(it.totalAmountVnd || 0);
    if (!it.isVnd && it.unitPrice > 0) {
      if (it.unitPrice < g.minUsd) g.minUsd = it.unitPrice;
      if (it.unitPrice > g.maxUsd) g.maxUsd = it.unitPrice;
      g.usdQtySum += Number(it.quantity || 0);
    }
    g.items.push(it);
  });

  const totalAllQty = Array.from(map.values()).reduce((sum, g) => sum + g.totalQty, 0);

  return Array.from(map.values())
    .map(g => ({
      ...g,
      shipmentCount: g.shipmentIds.size,
      avgUsd: g.usdQtySum > 0 ? g.totalUsd / g.usdQtySum : 0,
      minUsd: Number.isFinite(g.minUsd) ? g.minUsd : 0,
      qtySharePct: totalAllQty > 0 ? (g.totalQty / totalAllQty) * 100 : 0
    }))
    .sort((a, b) => b.totalQty - a.totalQty);
}

// ── View 1: Sổ Chi Tiết Hàng Hóa ─────────────────────────────────────────────
export function renderDetailedReportTable({ thead, tbody, pageItems, allFiltered, state, onSort }) {
  const visCols = state.cols.filter(c => c.visible);

  thead.innerHTML = `
    <tr>
      <th class="rpt-center" style="width:44px;"><span class="uwx-th-content">#</span></th>
      ${visCols.map(c => {
        const st = [c.width ? `width:${c.width};` : '', c.minWidth ? `min-width:${c.minWidth};` : ''].filter(Boolean).join(' ');
        const cls = [
          c.sortable ? 'is-sortable' : '',
          c.align === 'right' ? 'uwx-th-right rpt-right' : '',
          c.align === 'center' ? 'rpt-center' : ''
        ].filter(Boolean).join(' ');
        return `
          <th class="${cls}" ${c.sortable ? `data-sort="${c.key}"` : ''} style="${st}">
            <span class="uwx-th-content">
              <span>${esc(c.label)}</span>
              ${c.sortable ? `<span class="uwx-sort-ind ${state.sortCol === c.key ? 'is-sorted' : ''}">${getSortSVG(state.sortCol, state.sortDir, c.key)}</span>` : ''}
            </span>
          </th>
        `;
      }).join('')}
    </tr>
  `;

  thead.querySelectorAll('th.is-sortable').forEach(th => {
    th.addEventListener('click', () => onSort(th.getAttribute('data-sort')));
  });

  if (pageItems.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${visCols.length + 1}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="file-bar-chart" style="width:28px;height:28px;opacity:0.45;"></i>
            <span class="uwx-empty-title">Không có dòng hàng báo cáo nào trong kỳ lọc</span>
            <span class="uwx-empty-sub">Thay đổi khoảng thời gian, đối tác hoặc mặt hàng để xem số liệu</span>
          </div>
        </td>
      </tr>
    `;
    refreshIcons();
    return;
  }

  const startOffset = (state.page - 1) * state.pageSize;
  const rowsHtml = pageItems.map((it, idx) => {
    const cells = visCols.map(c => {
      switch (c.key) {
        case 'date':
          return `<td class="rpt-center"><span class="rpt-mono" style="color:var(--text-secondary);">${fmtDate(it.date)}</span></td>`;
        case 'shipmentCode':
          return `<td><button type="button" class="srx-ship-pill" data-goto-ship="${esc(it.shipmentId)}">${esc(it.shipmentCode)}</button></td>`;
        case 'invoiceNumber':
          return `<td><div class="srx-ellipsis srx-doc-code" style="max-width:130px;" title="${esc(it.invoiceNumber || '')}">${esc(it.invoiceNumber || '—')}</div></td>`;
        case 'declarationNumber':
          return `<td><div class="srx-ellipsis srx-cd-code" style="max-width:124px;" title="${esc(it.declarationNumber || '')}">${esc(it.declarationNumber || '—')}</div></td>`;
        case 'partnerName':
          return `<td><div class="srx-ellipsis" style="font-weight:600; max-width:195px;" title="${esc(it.partnerName)}">${esc(it.partnerName)}</div></td>`;
        case 'sku':
          return `<td><span class="rpt-sku-badge">${esc(it.sku || '—')}</span></td>`;
        case 'productName':
          return `<td><div class="srx-ellipsis" style="max-width:210px;" title="${esc(it.productName)}">${esc(it.productName)}</div></td>`;
        case 'quantity':
          return `<td class="rpt-right"><span class="rpt-mono">${fmtQty(it.quantity)} ${esc(it.unit)}</span></td>`;
        case 'unitPrice':
          return `<td class="rpt-right"><span class="rpt-mono" style="color:var(--text-secondary);">${fmtCurrencyAmount(it.unitPrice, it.currency)}</span></td>`;
        case 'totalAmountUsd':
          return `<td class="rpt-right">${it.totalAmountUsd > 0 ? `<span class="rpt-mono is-usd">$${fmtUsd(it.totalAmountUsd)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'totalAmountVnd':
          return `<td class="rpt-right">${it.totalAmountVnd > 0 ? `<span class="rpt-mono is-vnd">${fmtVnd(it.totalAmountVnd)} ₫</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'deliveryTerm':
          return `<td class="rpt-center"><span class="rpt-sku-badge">${esc(it.deliveryTerm || '—')}</span></td>`;
        case 'portOfDischarge':
          return `<td><div class="srx-ellipsis" style="max-width:135px;">${esc(it.portOfDischarge || '—')}</div></td>`;
        case 'statusVi':
          return `<td class="rpt-center"><span class="srx-status-pill ${it.status === 'Completed' ? 'is-done' : ''}">${esc(it.statusVi)}</span></td>`;
        default:
          return `<td>—</td>`;
      }
    }).join('');

    return `
      <tr>
        <td class="rpt-center"><span class="rpt-mono" style="color:var(--text-muted);">${startOffset + idx + 1}</span></td>
        ${cells}
      </tr>
    `;
  }).join('');

  // Pinned Summary Total Row across ALL filtered items
  const sumQty = allFiltered.reduce((s, x) => s + Number(x.quantity || 0), 0);
  const sumUsd = allFiltered.reduce((s, x) => s + Number(x.totalAmountUsd || 0), 0);
  const sumVnd = allFiltered.reduce((s, x) => s + Number(x.totalAmountVnd || 0), 0);

  const totalCells = visCols.map((c, i) => {
    if (i === 0) return `<td>CỘNG KỲ LỌC (${allFiltered.length} dòng)</td>`;
    if (c.key === 'quantity') return `<td class="rpt-right"><span class="rpt-mono">${fmtQty(sumQty)} kg</span></td>`;
    if (c.key === 'totalAmountUsd') return `<td class="rpt-right">${sumUsd > 0 ? `<span class="rpt-mono is-usd">$${fmtUsd(sumUsd)}</span>` : '—'}</td>`;
    if (c.key === 'totalAmountVnd') return `<td class="rpt-right">${sumVnd > 0 ? `<span class="rpt-mono is-vnd">${fmtVnd(sumVnd)} ₫</span>` : '—'}</td>`;
    return `<td></td>`;
  }).join('');

  tbody.innerHTML = rowsHtml + `<tr class="rpt-total-row"><td class="rpt-center">Σ</td>${totalCells}</tr>`;

  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship'));
    });
  });
}

// ── View 2: Tổng Hợp Theo Đối Tác (NCC / Khách hàng) ─────────────────────────
export function renderPartnerReportTable({ thead, tbody, pageItems, allGroups, state, onToggleExpand }) {
  thead.innerHTML = `
    <tr>
      <th class="rpt-center" style="width:36px;"></th>
      <th style="min-width:230px;"><span class="uwx-th-content">Tên Đối tác (NCC / Khách hàng)</span></th>
      <th class="rpt-center" style="width:94px;"><span class="uwx-th-content">Loại hình</span></th>
      <th class="rpt-center" style="width:78px;"><span class="uwx-th-content">Số lô</span></th>
      <th class="uwx-th-right rpt-right" style="width:118px;"><span class="uwx-th-content">Sản lượng (kg)</span></th>
      <th class="uwx-th-right rpt-right" style="width:118px;"><span class="uwx-th-content">Tỷ trọng SL</span></th>
      <th class="uwx-th-right rpt-right" style="width:105px;"><span class="uwx-th-content">Giá TB / kg</span></th>
      <th class="uwx-th-right rpt-right" style="width:128px;"><span class="uwx-th-content">Kim ngạch USD</span></th>
      <th class="uwx-th-right rpt-right" style="width:128px;"><span class="uwx-th-content">Kim ngạch VNĐ</span></th>
      <th class="uwx-th-right rpt-right" style="width:124px;"><span class="uwx-th-content">Thuế HQ (₫)</span></th>
    </tr>
  `;

  if (pageItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" class="uwx-empty-cell">Chưa có số liệu tổng hợp theo đối tác trong kỳ lọc.</td></tr>`;
    return;
  }

  const rowsHtml = pageItems.map(g => {
    const isExp = state.expandedKeys.has(g.key);
    const pct = Math.min(100, Math.max(0, g.qtySharePct));
    const mainRow = `
      <tr>
        <td class="rpt-center">
          <button type="button" class="srx-exp-btn ${isExp ? 'is-open' : ''}" data-exp-key="${esc(g.key)}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </td>
        <td>
          <div class="srx-ellipsis" style="font-weight:700; max-width:280px;" title="${esc(g.partnerName)}">${esc(g.partnerName)}</div>
          ${g.partnerCountry ? `<div style="font-size:11px; color:var(--text-muted);">${esc(g.partnerCountry)}</div>` : ''}
        </td>
        <td class="rpt-center">
          <span class="srx-flow-pill ${g.shipmentType === 'Export' ? 'is-export' : 'is-import'}">
            ${g.shipmentType === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'}
          </span>
        </td>
        <td class="rpt-center"><span class="srx-items-pill" data-exp-key="${esc(g.key)}">${g.shipmentCount} lô</span></td>
        <td class="rpt-right"><span class="rpt-mono">${fmtQty(g.totalQty)} kg</span></td>
        <td class="rpt-right">
          <div class="rpt-share-wrap">
            <div class="rpt-share-track"><div class="rpt-share-fill" style="width:${pct.toFixed(1)}%;"></div></div>
            <span class="rpt-share-txt">${pct.toFixed(1)}%</span>
          </div>
        </td>
        <td class="rpt-right"><span class="rpt-mono" style="color:var(--text-secondary);">${g.avgUsdPerKg > 0 ? `$${fmtUsd(g.avgUsdPerKg)}` : '—'}</span></td>
        <td class="rpt-right">${g.totalUsd > 0 ? `<span class="rpt-mono is-usd">$${fmtUsd(g.totalUsd)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>
        <td class="rpt-right">${g.totalVnd > 0 ? `<span class="rpt-mono is-vnd">${fmtVnd(g.totalVnd)} ₫</span>` : '<span class="uwx-muted-dash">—</span>'}</td>
        <td class="rpt-right">${g.customsTaxVnd > 0 ? `<span class="rpt-mono is-tax">${fmtVnd(g.customsTaxVnd)} ₫</span>` : '<span class="uwx-muted-dash">—</span>'}</td>
      </tr>
    `;

    if (!isExp) return mainRow;
    const subRow = `
      <tr class="srx-subrow">
        <td colspan="10">
          <div class="srx-subbox">
            <table class="srx-subtbl">
              <thead>
                <tr>
                  <th style="width:94px;">Ngày</th>
                  <th style="width:128px;">Mã lô hàng</th>
                  <th style="width:140px;">SKU</th>
                  <th>Mặt hàng</th>
                  <th style="width:105px; text-align:right;">Số lượng</th>
                  <th style="width:95px; text-align:right;">Đơn giá</th>
                  <th style="width:122px; text-align:right;">Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                ${g.items.length === 0 ? `<tr><td colspan="7" style="text-align:center; color:var(--text-muted);">Không có chi tiết dòng hàng</td></tr>` : g.items.map(it => `
                  <tr>
                    <td style="font-family:var(--font-mono);">${fmtDate(it.date)}</td>
                    <td><button type="button" class="srx-ship-pill" data-goto-ship="${esc(it.shipmentId)}">${esc(it.shipmentCode)}</button></td>
                    <td><span class="rpt-sku-badge">${esc(it.sku || '—')}</span></td>
                    <td>${esc(it.productName)}</td>
                    <td style="text-align:right; font-family:var(--font-mono);">${fmtQty(it.quantity)} ${esc(it.unit)}</td>
                    <td style="text-align:right; font-family:var(--font-mono);">${fmtCurrencyAmount(it.unitPrice, it.currency)}</td>
                    <td style="text-align:right; font-family:var(--font-mono); font-weight:700;">${fmtCurrencyAmount(it.totalAmount, it.currency)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </td>
      </tr>
    `;
    return mainRow + subRow;
  }).join('');

  const sumShip = allGroups.reduce((s, g) => s + g.shipmentCount, 0);
  const sumQty = allGroups.reduce((s, g) => s + g.totalQty, 0);
  const sumUsd = allGroups.reduce((s, g) => s + g.totalUsd, 0);
  const sumVnd = allGroups.reduce((s, g) => s + g.totalVnd, 0);
  const sumTax = allGroups.reduce((s, g) => s + g.customsTaxVnd, 0);

  const totalRow = `
    <tr class="rpt-total-row">
      <td class="rpt-center">Σ</td>
      <td colspan="2">TỔNG CỘNG (${allGroups.length} đối tác)</td>
      <td class="rpt-center">${sumShip} lô</td>
      <td class="rpt-right"><span class="rpt-mono">${fmtQty(sumQty)} kg</span></td>
      <td class="rpt-right"><span class="rpt-mono">100.0%</span></td>
      <td class="rpt-right">—</td>
      <td class="rpt-right">${sumUsd > 0 ? `<span class="rpt-mono is-usd">$${fmtUsd(sumUsd)}</span>` : '—'}</td>
      <td class="rpt-right">${sumVnd > 0 ? `<span class="rpt-mono is-vnd">${fmtVnd(sumVnd)} ₫</span>` : '—'}</td>
      <td class="rpt-right">${sumTax > 0 ? `<span class="rpt-mono is-tax">${fmtVnd(sumTax)} ₫</span>` : '—'}</td>
    </tr>
  `;

  tbody.innerHTML = rowsHtml + totalRow;

  tbody.querySelectorAll('[data-exp-key]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleExpand(btn.getAttribute('data-exp-key'));
    });
  });

  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship'));
    });
  });
}

// ── View 3: Tổng Hợp Theo Mặt Hàng Sợi (SKU) ─────────────────────────────────
export function renderProductReportTable({ thead, tbody, pageItems, allGroups, state, onToggleExpand }) {
  thead.innerHTML = `
    <tr>
      <th class="rpt-center" style="width:36px;"></th>
      <th style="width:168px;"><span class="uwx-th-content">Mã sợi (SKU)</span></th>
      <th style="min-width:215px;"><span class="uwx-th-content">Tên mặt hàng / Quy cách</span></th>
      <th style="width:92px;"><span class="uwx-th-content">Mã HS</span></th>
      <th class="rpt-center" style="width:76px;"><span class="uwx-th-content">Số lô</span></th>
      <th class="uwx-th-right rpt-right" style="width:118px;"><span class="uwx-th-content">Tổng SL (kg)</span></th>
      <th class="uwx-th-right rpt-right" style="width:118px;"><span class="uwx-th-content">Tỷ trọng SL</span></th>
      <th class="uwx-th-right rpt-right" style="width:118px;"><span class="uwx-th-content">Giá BQ (USD)</span></th>
      <th class="uwx-th-right rpt-right" style="width:128px;"><span class="uwx-th-content">Kim ngạch USD</span></th>
      <th class="uwx-th-right rpt-right" style="width:128px;"><span class="uwx-th-content">Kim ngạch VNĐ</span></th>
    </tr>
  `;

  if (pageItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" class="uwx-empty-cell">Chưa có số liệu tổng hợp theo mặt hàng sợi trong kỳ lọc.</td></tr>`;
    return;
  }

  const rowsHtml = pageItems.map(g => {
    const isExp = state.expandedKeys.has(g.key);
    const pct = Math.min(100, Math.max(0, g.qtySharePct));
    const mainRow = `
      <tr>
        <td class="rpt-center">
          <button type="button" class="srx-exp-btn ${isExp ? 'is-open' : ''}" data-exp-key="${esc(g.key)}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </td>
        <td><span class="rpt-sku-badge">${esc(g.sku)}</span></td>
        <td><div class="srx-ellipsis" style="font-weight:600; max-width:255px;" title="${esc(g.productName)}">${esc(g.productName)}</div></td>
        <td><span class="rpt-mono" style="color:var(--text-secondary);">${esc(g.hsCode || '—')}</span></td>
        <td class="rpt-center"><span class="srx-items-pill" data-exp-key="${esc(g.key)}">${g.shipmentCount} lô</span></td>
        <td class="rpt-right"><span class="rpt-mono">${fmtQty(g.totalQty)} ${esc(g.unit)}</span></td>
        <td class="rpt-right">
          <div class="rpt-share-wrap">
            <div class="rpt-share-track"><div class="rpt-share-fill" style="width:${pct.toFixed(1)}%;"></div></div>
            <span class="rpt-share-txt">${pct.toFixed(1)}%</span>
          </div>
        </td>
        <td class="rpt-right"><span class="rpt-mono" style="color:var(--text-secondary);">${g.avgUsd > 0 ? `$${fmtUsd(g.avgUsd)}` : '—'}</span></td>
        <td class="rpt-right">${g.totalUsd > 0 ? `<span class="rpt-mono is-usd">$${fmtUsd(g.totalUsd)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>
        <td class="rpt-right">${g.totalVnd > 0 ? `<span class="rpt-mono is-vnd">${fmtVnd(g.totalVnd)} ₫</span>` : '<span class="uwx-muted-dash">—</span>'}</td>
      </tr>
    `;

    if (!isExp) return mainRow;
    const subRow = `
      <tr class="srx-subrow">
        <td colspan="10">
          <div class="srx-subbox">
            <table class="srx-subtbl">
              <thead>
                <tr>
                  <th style="width:94px;">Ngày</th>
                  <th style="width:128px;">Mã lô hàng</th>
                  <th>Đối tác (NCC / KH)</th>
                  <th style="width:130px;">Số Invoice</th>
                  <th style="width:108px; text-align:right;">Số lượng</th>
                  <th style="width:98px; text-align:right;">Đơn giá</th>
                  <th style="width:125px; text-align:right;">Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                ${g.items.map(it => `
                  <tr>
                    <td style="font-family:var(--font-mono);">${fmtDate(it.date)}</td>
                    <td><button type="button" class="srx-ship-pill" data-goto-ship="${esc(it.shipmentId)}">${esc(it.shipmentCode)}</button></td>
                    <td>${esc(it.partnerName)}</td>
                    <td style="font-family:var(--font-mono); color:var(--brand-primary);">${esc(it.invoiceNumber || '—')}</td>
                    <td style="text-align:right; font-family:var(--font-mono);">${fmtQty(it.quantity)} ${esc(it.unit)}</td>
                    <td style="text-align:right; font-family:var(--font-mono);">${fmtCurrencyAmount(it.unitPrice, it.currency)}</td>
                    <td style="text-align:right; font-family:var(--font-mono); font-weight:700;">${fmtCurrencyAmount(it.totalAmount, it.currency)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </td>
      </tr>
    `;
    return mainRow + subRow;
  }).join('');

  const sumQty = allGroups.reduce((s, g) => s + g.totalQty, 0);
  const sumUsd = allGroups.reduce((s, g) => s + g.totalUsd, 0);
  const sumVnd = allGroups.reduce((s, g) => s + g.totalVnd, 0);

  const totalRow = `
    <tr class="rpt-total-row">
      <td class="rpt-center">Σ</td>
      <td colspan="4">TỔNG CỘNG (${allGroups.length} mặt hàng sợi)</td>
      <td class="rpt-right"><span class="rpt-mono">${fmtQty(sumQty)} kg</span></td>
      <td class="rpt-right"><span class="rpt-mono">100.0%</span></td>
      <td class="rpt-right">—</td>
      <td class="rpt-right">${sumUsd > 0 ? `<span class="rpt-mono is-usd">$${fmtUsd(sumUsd)}</span>` : '—'}</td>
      <td class="rpt-right">${sumVnd > 0 ? `<span class="rpt-mono is-vnd">${fmtVnd(sumVnd)} ₫</span>` : '—'}</td>
    </tr>
  `;

  tbody.innerHTML = rowsHtml + totalRow;

  tbody.querySelectorAll('[data-exp-key]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleExpand(btn.getAttribute('data-exp-key'));
    });
  });

  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship'));
    });
  });
}

// ── View 4: Sổ Tổng Hợp Lô Hàng, Chứng Từ & Thuế Hải Quan ────────────────────
export function renderShipmentReportTable({ thead, tbody, pageItems, allShipments, state, onToggleExpand }) {
  thead.innerHTML = `
    <tr>
      <th class="rpt-center" style="width:36px;"></th>
      <th style="width:128px;"><span class="uwx-th-content">Mã lô hàng</span></th>
      <th class="rpt-center" style="width:92px;"><span class="uwx-th-content">Ngày tạo</span></th>
      <th class="rpt-center" style="width:88px;"><span class="uwx-th-content">Loại hình</span></th>
      <th style="min-width:185px;"><span class="uwx-th-content">Đối tác (NCC / KH)</span></th>
      <th style="width:138px;"><span class="uwx-th-content">Số Invoice</span></th>
      <th style="width:154px;"><span class="uwx-th-content">TKHQ &amp; Phân luồng</span></th>
      <th class="uwx-th-right rpt-right" style="width:108px;"><span class="uwx-th-content">Sản lượng</span></th>
      <th class="uwx-th-right rpt-right" style="width:124px;"><span class="uwx-th-content">Trị giá USD</span></th>
      <th class="uwx-th-right rpt-right" style="width:124px;"><span class="uwx-th-content">Trị giá VNĐ</span></th>
      <th class="uwx-th-right rpt-right" style="width:120px;"><span class="uwx-th-content">Thuế HQ (₫)</span></th>
      <th class="rpt-center" style="width:118px;"><span class="uwx-th-content">Trạng thái</span></th>
    </tr>
  `;

  if (pageItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="12" class="uwx-empty-cell">Chưa có lô hàng xuất nhập khẩu nào trong kỳ lọc.</td></tr>`;
    return;
  }

  const rowsHtml = pageItems.map(s => {
    const isExp = state.expandedKeys.has(s.id);
    const ch = s.customsChannel !== null ? (CHANNEL_INFO[s.customsChannel] || CHANNEL_INFO[0]) : null;
    const invTxt = s.invoiceNumbers.join(', ') || '—';
    const cdTxt = s.declarationNumbers.join(', ');

    const mainRow = `
      <tr>
        <td class="rpt-center">
          <button type="button" class="srx-exp-btn ${isExp ? 'is-open' : ''}" data-exp-key="${esc(s.id)}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </td>
        <td><button type="button" class="srx-ship-pill" data-goto-ship="${esc(s.id)}">${esc(s.shipmentCode)}</button></td>
        <td class="rpt-center"><span class="rpt-mono" style="color:var(--text-secondary);">${fmtDate(s.date)}</span></td>
        <td class="rpt-center">
          <span class="srx-flow-pill ${s.type === 'Export' ? 'is-export' : 'is-import'}">
            ${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'}
          </span>
        </td>
        <td><div class="srx-ellipsis" style="font-weight:600; max-width:205px;" title="${esc(s.partnerName)}">${esc(s.partnerName)}</div></td>
        <td><div class="srx-ellipsis srx-doc-code" style="max-width:136px;" title="${esc(invTxt)}">${esc(invTxt)}</div></td>
        <td>
          ${cdTxt ? `
            <div style="display:flex; align-items:center; gap:5px;">
              <span class="srx-cd-code">${esc(cdTxt)}</span>
              ${ch ? `<span class="rpt-ch-pill ${ch.cls}">${esc(ch.short)}</span>` : ''}
            </div>
          ` : '<span class="uwx-muted-dash">—</span>'}
        </td>
        <td class="rpt-right"><span class="rpt-mono">${fmtQty(s.totalQuantity)} kg</span></td>
        <td class="rpt-right">${s.totalUsd > 0 ? `<span class="rpt-mono is-usd">$${fmtUsd(s.totalUsd)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>
        <td class="rpt-right">${s.totalVnd > 0 ? `<span class="rpt-mono is-vnd">${fmtVnd(s.totalVnd)} ₫</span>` : '<span class="uwx-muted-dash">—</span>'}</td>
        <td class="rpt-right">${s.customsTaxVnd > 0 ? `<span class="rpt-mono is-tax">${fmtVnd(s.customsTaxVnd)} ₫</span>` : '<span class="uwx-muted-dash">—</span>'}</td>
        <td class="rpt-center"><span class="srx-status-pill ${s.status === 'Completed' ? 'is-done' : ''}">${esc(s.statusVi)}</span></td>
      </tr>
    `;

    if (!isExp) return mainRow;
    const subRow = `
      <tr class="srx-subrow">
        <td colspan="12">
          <div class="srx-subbox">
            ${s.items.length === 0 ? `<div style="font-size:12px; color:var(--text-muted);">Chưa có dòng hàng sợi chi tiết.</div>` : `
              <table class="srx-subtbl">
                <thead>
                  <tr>
                    <th style="width:36px; text-align:center;">#</th>
                    <th style="width:160px;">Mã SKU</th>
                    <th>Tên mặt hàng sợi</th>
                    <th style="width:92px;">Mã HS</th>
                    <th style="width:105px; text-align:right;">Số lượng</th>
                    <th style="width:95px; text-align:right;">Đơn giá</th>
                    <th style="width:125px; text-align:right;">Thành tiền</th>
                  </tr>
                </thead>
                <tbody>
                  ${s.items.map(it => `
                    <tr>
                      <td style="text-align:center; font-family:var(--font-mono);">${it.index}</td>
                      <td><span class="rpt-sku-badge">${esc(it.sku || '—')}</span></td>
                      <td>${esc(it.productName)}</td>
                      <td style="font-family:var(--font-mono);">${esc(it.hsCode || '—')}</td>
                      <td style="text-align:right; font-family:var(--font-mono);">${fmtQty(it.quantity)} ${esc(it.unit)}</td>
                      <td style="text-align:right; font-family:var(--font-mono);">${fmtCurrencyAmount(it.unitPrice, s.currency)}</td>
                      <td style="text-align:right; font-family:var(--font-mono); font-weight:700;">${fmtCurrencyAmount(it.totalAmount, s.currency)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </td>
      </tr>
    `;
    return mainRow + subRow;
  }).join('');

  const sumQty = allShipments.reduce((a, s) => a + s.totalQuantity, 0);
  const sumUsd = allShipments.reduce((a, s) => a + s.totalUsd, 0);
  const sumVnd = allShipments.reduce((a, s) => a + s.totalVnd, 0);
  const sumTax = allShipments.reduce((a, s) => a + s.customsTaxVnd, 0);

  const totalRow = `
    <tr class="rpt-total-row">
      <td class="rpt-center">Σ</td>
      <td colspan="6">TỔNG CỘNG (${allShipments.length} lô hàng)</td>
      <td class="rpt-right"><span class="rpt-mono">${fmtQty(sumQty)} kg</span></td>
      <td class="rpt-right">${sumUsd > 0 ? `<span class="rpt-mono is-usd">$${fmtUsd(sumUsd)}</span>` : '—'}</td>
      <td class="rpt-right">${sumVnd > 0 ? `<span class="rpt-mono is-vnd">${fmtVnd(sumVnd)} ₫</span>` : '—'}</td>
      <td class="rpt-right">${sumTax > 0 ? `<span class="rpt-mono is-tax">${fmtVnd(sumTax)} ₫</span>` : '—'}</td>
      <td></td>
    </tr>
  `;

  tbody.innerHTML = rowsHtml + totalRow;

  tbody.querySelectorAll('[data-exp-key]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleExpand(btn.getAttribute('data-exp-key'));
    });
  });

  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship'));
    });
  });
}

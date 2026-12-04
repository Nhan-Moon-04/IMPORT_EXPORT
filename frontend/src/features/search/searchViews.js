/**
 * IMEX N — Trình hiển thị 4 Bảng Tra Cứu, Ngăn kéo Đối Chiếu Nhanh & Xuất Excel (searchViews.js)
 */
import { openModal, closeModal, toast } from '../../core/api.js';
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

function refreshIcons() {
  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
}

// ── 1. TAB CHỨNG TỪ & LÔ HÀNG (Gọn 1 dòng, mở rộng xem mặt hàng) ─────────────
export function renderShipmentsSearchTable({ thead, tbody, pageItems, state, onSort, onToggleExpand, onInspect }) {
  const cols = [
    { key: '_exp', label: '', width: '36px', align: 'center', sortable: false },
    { key: 'shipmentCode', label: 'Mã lô hàng', width: '132px', sortable: true },
    { key: 'date', label: 'Ngày tạo', width: '96px', align: 'center', sortable: true },
    { key: 'type', label: 'Loại hình', width: '92px', align: 'center', sortable: false },
    { key: 'partnerName', label: 'Đối tác (NCC / KH)', minWidth: '185px', sortable: true },
    { key: 'invoices', label: 'Số Invoice / HĐ', width: '150px', sortable: false },
    { key: 'customs', label: 'Tờ khai HQ & Luồng', width: '158px', sortable: false },
    { key: 'items', label: 'Mặt hàng trong lô', width: '138px', align: 'center', sortable: false },
    { key: 'totalQuantity', label: 'Sản lượng (kg)', width: '112px', align: 'right', sortable: true },
    { key: 'totalValue', label: 'Trị giá lô hàng', width: '126px', align: 'right', sortable: true },
    { key: 'status', label: 'Trạng thái', width: '126px', align: 'center', sortable: false }
  ];

  thead.innerHTML = `
    <tr>
      ${cols.map(c => {
        const st = [c.width ? `width:${c.width};` : '', c.minWidth ? `min-width:${c.minWidth};` : ''].filter(Boolean).join(' ');
        const cls = [
          c.sortable ? 'is-sortable' : '',
          c.align === 'right' ? 'uwx-th-right srx-right' : '',
          c.align === 'center' ? 'srx-center' : ''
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
      <th class="uwx-col-actions" style="width:94px;">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll('th.is-sortable').forEach(th => {
    th.addEventListener('click', () => onSort(th.getAttribute('data-sort')));
  });

  if (pageItems.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${cols.length + 1}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="search-x" style="width:28px;height:28px;opacity:0.45;"></i>
            <span class="uwx-empty-title">Không tìm thấy lô hàng hoặc chứng từ phù hợp</span>
            <span class="uwx-empty-sub">Thử đổi từ khóa, chọn lại kỳ thời gian hoặc bấm "Đặt lại" bộ lọc</span>
          </div>
        </td>
      </tr>
    `;
    refreshIcons();
    return;
  }

  tbody.innerHTML = pageItems.map(s => {
    const isExp = state.expandedShipmentIds.has(s.id);
    const ch = s.customsChannel !== null ? (CHANNEL_INFO[s.customsChannel] || CHANNEL_INFO[0]) : null;
    const invDisplay = s.invoiceNumbers.length > 0 ? s.invoiceNumbers.join(', ') : '—';
    const cdDisplay = s.declarationNumbers.length > 0 ? s.declarationNumbers.join(', ') : '';
    const valTxt = fmtCurrencyAmount(s.totalValue, s.currency);

    const mainRow = `
      <tr class="srx-row" data-inspect-id="${esc(s.id)}">
        <td class="srx-center">
          <button type="button" class="srx-exp-btn ${isExp ? 'is-open' : ''}" data-exp-ship="${esc(s.id)}" title="${isExp ? 'Thu gọn danh sách mặt hàng' : 'Mở xem nhanh các mặt hàng trong lô'}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </td>
        <td>
          <button type="button" class="srx-ship-pill" data-goto-ship="${esc(s.id)}" title="Mở chi tiết lô hàng ${esc(s.shipmentCode)}">
            <span>${esc(s.shipmentCode)}</span>
            <i data-lucide="arrow-up-right" style="width:11px;height:11px;"></i>
          </button>
        </td>
        <td class="srx-center"><span class="srx-mono" style="color:var(--text-secondary);">${fmtDate(s.date)}</span></td>
        <td class="srx-center">
          <span class="srx-flow-pill ${s.type === 'Export' ? 'is-export' : 'is-import'}">
            ${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'}
          </span>
        </td>
        <td>
          <div class="srx-ellipsis" style="font-weight:600;" title="${esc(s.partnerName)}">${esc(s.partnerName)}</div>
          ${s.blNumber ? `<div class="srx-ellipsis" style="font-size:11px; color:var(--text-muted); font-family:var(--font-mono);" title="B/L: ${esc(s.blNumber)}">B/L: ${esc(s.blNumber)}</div>` : ''}
        </td>
        <td>
          <div class="srx-ellipsis srx-doc-code" style="max-width:148px;" title="${esc(invDisplay)}">${esc(invDisplay)}</div>
        </td>
        <td>
          ${cdDisplay ? `
            <div style="display:flex; align-items:center; gap:5px; flex-wrap:nowrap;">
              <span class="srx-cd-code" title="${esc(cdDisplay)}">${esc(cdDisplay)}</span>
              ${ch ? `<span class="rpt-ch-pill ${ch.cls}" title="${esc(ch.label)}">${esc(ch.short)}</span>` : ''}
            </div>
          ` : '<span class="uwx-muted-dash">—</span>'}
        </td>
        <td class="srx-center">
          <button type="button" class="srx-items-pill" data-exp-ship="${esc(s.id)}" title="Nhấn để xem ${s.items.length} mặt hàng sợi trong lô">
            <i data-lucide="layers"></i>
            <span>${s.items.length} mặt hàng</span>
          </button>
        </td>
        <td class="srx-right"><span class="srx-mono">${fmtQty(s.totalQuantity)} kg</span></td>
        <td class="srx-right"><span class="srx-mono ${s.isVnd ? 'is-vnd' : 'is-usd'}">${valTxt}</span></td>
        <td class="srx-center">
          <span class="srx-status-pill ${s.status === 'Completed' ? 'is-done' : ''}">${esc(s.statusVi)}</span>
        </td>
        <td class="uwx-col-actions">
          <div class="uwx-action-group">
            <button type="button" class="uwx-icon-btn" data-inspect-btn="${esc(s.id)}" title="Đối chiếu nhanh chứng từ &amp; mặt hàng">
              <i data-lucide="eye"></i>
            </button>
            <button type="button" class="uwx-icon-btn" data-goto-ship="${esc(s.id)}" title="Mở hồ sơ chi tiết lô hàng">
              <i data-lucide="external-link"></i>
            </button>
          </div>
        </td>
      </tr>
    `;

    if (!isExp) return mainRow;

    const subRow = `
      <tr class="srx-subrow">
        <td colspan="${cols.length + 1}">
          <div class="srx-subbox">
            ${s.items.length === 0 ? `<div style="font-size:12px; color:var(--text-muted);">Lô hàng chưa kê khai chi tiết dòng hàng.</div>` : `
              <table class="srx-subtbl">
                <thead>
                  <tr>
                    <th style="width:36px; text-align:center;">#</th>
                    <th style="width:170px;">Mã sợi (SKU)</th>
                    <th>Tên mặt hàng / Quy cách</th>
                    <th style="width:95px;">Mã HS</th>
                    <th style="width:110px; text-align:right;">Số lượng</th>
                    <th style="width:100px; text-align:right;">Đơn giá</th>
                    <th style="width:125px; text-align:right;">Thành tiền</th>
                  </tr>
                </thead>
                <tbody>
                  ${s.items.map(it => `
                    <tr>
                      <td style="text-align:center; font-family:var(--font-mono); color:var(--text-muted);">${it.index}</td>
                      <td><span class="rpt-sku-badge">${esc(it.sku || '—')}</span></td>
                      <td>${esc(it.productName)}</td>
                      <td style="font-family:var(--font-mono);">${esc(it.hsCode || '—')}</td>
                      <td style="text-align:right; font-family:var(--font-mono);">${fmtQty(it.quantity)} ${esc(it.unit)}</td>
                      <td style="text-align:right; font-family:var(--font-mono);">${fmtCurrencyAmount(it.unitPrice, s.currency)}</td>
                      <td style="text-align:right; font-family:var(--font-mono); font-weight:700; color:${s.isVnd ? 'var(--brand-primary)' : 'var(--amis-green)'};">${fmtCurrencyAmount(it.totalAmount, s.currency)}</td>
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

  refreshIcons();

  tbody.querySelectorAll('[data-exp-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleExpand(btn.getAttribute('data-exp-ship'));
    });
  });

  tbody.querySelectorAll('[data-inspect-btn]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onInspect(btn.getAttribute('data-inspect-btn'));
    });
  });

  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship'));
    });
  });

  tbody.querySelectorAll('tr.srx-row').forEach(tr => {
    tr.addEventListener('dblclick', (e) => {
      if (e.target.closest('button, a')) return;
      onInspect(tr.getAttribute('data-inspect-id'));
    });
  });
}

// ── 2. TAB MẶT HÀNG & LỊCH SỬ SỢI (Nhóm theo SKU, mở rộng xem từng lô) ──────
export function renderProductsSearchTable({ thead, tbody, pageItems, state, onToggleExpand }) {
  thead.innerHTML = `
    <tr>
      <th class="srx-center" style="width:36px;"></th>
      <th style="width:175px;"><span class="uwx-th-content">Mã sợi (SKU)</span></th>
      <th style="min-width:220px;"><span class="uwx-th-content">Tên mặt hàng / Quy cách</span></th>
      <th style="width:96px;"><span class="uwx-th-content">Mã HS</span></th>
      <th class="srx-center" style="width:82px;"><span class="uwx-th-content">Số lô</span></th>
      <th class="uwx-th-right srx-right" style="width:118px;"><span class="uwx-th-content">Tổng SL (kg)</span></th>
      <th class="uwx-th-right srx-right" style="width:130px;"><span class="uwx-th-content">Khoảng giá USD</span></th>
      <th class="uwx-th-right srx-right" style="width:128px;"><span class="uwx-th-content">Kim ngạch USD</span></th>
      <th class="uwx-th-right srx-right" style="width:130px;"><span class="uwx-th-content">Kim ngạch VNĐ</span></th>
    </tr>
  `;

  if (pageItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" class="uwx-empty-cell">Không tìm thấy mặt hàng sợi nào khớp điều kiện tra cứu.</td></tr>`;
    return;
  }

  tbody.innerHTML = pageItems.map(g => {
    const isExp = state.expandedProductKeys.has(g.key);
    const priceRange = g.priceCount > 0
      ? (g.minPrice === g.maxPrice ? `$${fmtUsd(g.avgPrice)}` : `$${fmtUsd(g.minPrice)} – $${fmtUsd(g.maxPrice)}`)
      : '—';

    const mainRow = `
      <tr>
        <td class="srx-center">
          <button type="button" class="srx-exp-btn ${isExp ? 'is-open' : ''}" data-exp-prod="${esc(g.key)}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </td>
        <td><span class="rpt-sku-badge">${esc(g.sku)}</span></td>
        <td><div class="srx-ellipsis" style="font-weight:600; max-width:280px;" title="${esc(g.productName)}">${esc(g.productName)}</div></td>
        <td><span class="srx-mono" style="color:var(--text-secondary);">${esc(g.hsCode || '—')}</span></td>
        <td class="srx-center"><span class="srx-items-pill" data-exp-prod="${esc(g.key)}">${g.shipmentCount} lô</span></td>
        <td class="srx-right"><span class="srx-mono">${fmtQty(g.totalQty)} ${esc(g.unit)}</span></td>
        <td class="srx-right"><span class="srx-mono" style="color:var(--text-secondary);">${priceRange}</span></td>
        <td class="srx-right">${g.totalUsd > 0 ? `<span class="srx-mono is-usd">$${fmtUsd(g.totalUsd)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>
        <td class="srx-right">${g.totalVnd > 0 ? `<span class="srx-mono is-vnd">${fmtVnd(g.totalVnd)} ₫</span>` : '<span class="uwx-muted-dash">—</span>'}</td>
      </tr>
    `;

    if (!isExp) return mainRow;

    const subRow = `
      <tr class="srx-subrow">
        <td colspan="9">
          <div class="srx-subbox">
            <table class="srx-subtbl">
              <thead>
                <tr>
                  <th style="width:96px;">Ngày</th>
                  <th style="width:130px;">Mã lô hàng</th>
                  <th style="width:92px;">Loại hình</th>
                  <th>Đối tác (NCC / KH)</th>
                  <th style="width:135px;">Invoice</th>
                  <th style="width:110px; text-align:right;">Số lượng</th>
                  <th style="width:100px; text-align:right;">Đơn giá</th>
                  <th style="width:125px; text-align:right;">Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                ${g.history.map(h => `
                  <tr>
                    <td style="font-family:var(--font-mono);">${fmtDate(h.date)}</td>
                    <td><button type="button" class="srx-ship-pill" data-goto-ship="${esc(h.shipmentId)}">${esc(h.shipmentCode)}</button></td>
                    <td><span class="srx-flow-pill ${h.type === 'Export' ? 'is-export' : 'is-import'}">${h.type === 'Export' ? 'Xuất' : 'Nhập'}</span></td>
                    <td>${esc(h.partnerName)}</td>
                    <td style="font-family:var(--font-mono); color:var(--brand-primary);">${esc(h.invoiceNumber || '—')}</td>
                    <td style="text-align:right; font-family:var(--font-mono);">${fmtQty(h.quantity)} ${esc(h.unit)}</td>
                    <td style="text-align:right; font-family:var(--font-mono);">${fmtCurrencyAmount(h.unitPrice, h.currency)}</td>
                    <td style="text-align:right; font-family:var(--font-mono); font-weight:700;">${fmtCurrencyAmount(h.totalAmount, h.currency)}</td>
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

  tbody.querySelectorAll('[data-exp-prod]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleExpand(btn.getAttribute('data-exp-prod'));
    });
  });

  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship'));
    });
  });
}

// ── 3. TAB ĐỐI TÁC (NCC & KHÁCH HÀNG) ───────────────────────────────────────
export function renderPartnersSearchTable({ thead, tbody, pageItems, state, onToggleExpand }) {
  thead.innerHTML = `
    <tr>
      <th class="srx-center" style="width:36px;"></th>
      <th style="min-width:240px;"><span class="uwx-th-content">Tên đối tác (NCC / Khách hàng)</span></th>
      <th class="srx-center" style="width:110px;"><span class="uwx-th-content">Vai trò</span></th>
      <th style="width:110px;"><span class="uwx-th-content">Quốc gia</span></th>
      <th class="srx-center" style="width:88px;"><span class="uwx-th-content">Số lô GD</span></th>
      <th class="srx-center" style="width:100px;"><span class="uwx-th-content">GD gần nhất</span></th>
      <th class="uwx-th-right srx-right" style="width:120px;"><span class="uwx-th-content">Tổng SL (kg)</span></th>
      <th class="uwx-th-right srx-right" style="width:130px;"><span class="uwx-th-content">Kim ngạch USD</span></th>
      <th class="uwx-th-right srx-right" style="width:132px;"><span class="uwx-th-content">Kim ngạch VNĐ</span></th>
    </tr>
  `;

  if (pageItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" class="uwx-empty-cell">Không tìm thấy đối tác giao dịch phù hợp bộ lọc.</td></tr>`;
    return;
  }

  tbody.innerHTML = pageItems.map(g => {
    const isExp = state.expandedPartnerKeys.has(g.key);
    const mainRow = `
      <tr>
        <td class="srx-center">
          <button type="button" class="srx-exp-btn ${isExp ? 'is-open' : ''}" data-exp-pt="${esc(g.key)}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </td>
        <td><div class="srx-ellipsis" style="font-weight:700; max-width:290px;" title="${esc(g.partnerName)}">${esc(g.partnerName)}</div></td>
        <td class="srx-center">
          <span class="srx-flow-pill ${g.type === 'Export' ? 'is-export' : 'is-import'}">${esc(g.role)}</span>
        </td>
        <td>${esc(g.partnerCountry || '—')}</td>
        <td class="srx-center"><span class="srx-items-pill" data-exp-pt="${esc(g.key)}">${g.shipmentCount} lô</span></td>
        <td class="srx-center"><span class="srx-mono" style="color:var(--text-secondary);">${fmtDate(g.lastDate)}</span></td>
        <td class="srx-right"><span class="srx-mono">${fmtQty(g.totalQty)} kg</span></td>
        <td class="srx-right">${g.totalUsd > 0 ? `<span class="srx-mono is-usd">$${fmtUsd(g.totalUsd)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>
        <td class="srx-right">${g.totalVnd > 0 ? `<span class="srx-mono is-vnd">${fmtVnd(g.totalVnd)} ₫</span>` : '<span class="uwx-muted-dash">—</span>'}</td>
      </tr>
    `;

    if (!isExp) return mainRow;

    const subRow = `
      <tr class="srx-subrow">
        <td colspan="9">
          <div class="srx-subbox">
            <table class="srx-subtbl">
              <thead>
                <tr>
                  <th style="width:96px;">Ngày</th>
                  <th style="width:130px;">Mã lô hàng</th>
                  <th>Số Invoice / TKHQ</th>
                  <th style="width:110px; text-align:right;">Sản lượng</th>
                  <th style="width:130px; text-align:right;">Trị giá</th>
                  <th style="width:130px; text-align:center;">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                ${g.shipments.map(s => `
                  <tr>
                    <td style="font-family:var(--font-mono);">${fmtDate(s.date)}</td>
                    <td><button type="button" class="srx-ship-pill" data-goto-ship="${esc(s.id)}">${esc(s.shipmentCode)}</button></td>
                    <td style="font-family:var(--font-mono); font-size:11.5px;">${esc([...s.invoiceNumbers, ...s.declarationNumbers].join(' · ') || '—')}</td>
                    <td style="text-align:right; font-family:var(--font-mono);">${fmtQty(s.totalQuantity)} kg</td>
                    <td style="text-align:right; font-family:var(--font-mono); font-weight:700;">${fmtCurrencyAmount(s.totalValue, s.currency)}</td>
                    <td style="text-align:center;"><span class="srx-status-pill">${esc(s.statusVi)}</span></td>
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

  tbody.querySelectorAll('[data-exp-pt]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleExpand(btn.getAttribute('data-exp-pt'));
    });
  });

  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship'));
    });
  });
}

// ── 4. TAB HÓA ĐƠN, TỜ KHAI HQ & B/L (Tra cứu trực tiếp theo số chứng từ) ───
export function renderDocumentsSearchTable({ thead, tbody, pageItems }) {
  thead.innerHTML = `
    <tr>
      <th style="width:160px;"><span class="uwx-th-content">Số chứng từ</span></th>
      <th style="width:165px;"><span class="uwx-th-content">Loại chứng từ</span></th>
      <th class="srx-center" style="width:98px;"><span class="uwx-th-content">Ngày CT</span></th>
      <th style="width:132px;"><span class="uwx-th-content">Mã lô hàng</span></th>
      <th style="min-width:190px;"><span class="uwx-th-content">Đối tác</span></th>
      <th style="min-width:170px;"><span class="uwx-th-content">Chi tiết / Chi cục / Tàu</span></th>
      <th class="uwx-th-right srx-right" style="width:135px;"><span class="uwx-th-content">Trị giá / Tiền thuế</span></th>
      <th class="srx-center" style="width:118px;"><span class="uwx-th-content">Trạng thái</span></th>
    </tr>
  `;

  if (pageItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="uwx-empty-cell">Không có số Hóa đơn, Tờ khai hoặc Vận đơn nào phù hợp.</td></tr>`;
    return;
  }

  tbody.innerHTML = pageItems.map(d => `
    <tr>
      <td><span class="${d.docKind === 'CustomsDeclaration' ? 'srx-cd-code' : 'srx-doc-code'}">${esc(d.docNumber)}</span></td>
      <td><span class="rpt-sku-badge">${esc(d.docKindLabel)}</span></td>
      <td class="srx-center"><span class="srx-mono" style="color:var(--text-secondary);">${fmtDate(d.date)}</span></td>
      <td>
        ${d.shipmentId
          ? `<button type="button" class="srx-ship-pill" data-goto-ship="${esc(d.shipmentId)}">${esc(d.shipmentCode)}</button>`
          : esc(d.shipmentCode)}
      </td>
      <td><div class="srx-ellipsis" style="font-weight:500;" title="${esc(d.partnerName)}">${esc(d.partnerName)}</div></td>
      <td><div class="srx-ellipsis" style="font-size:12px; color:var(--text-secondary);" title="${esc(d.extraInfo)}">${esc(d.extraInfo || '—')}</div></td>
      <td class="srx-right">
        ${d.amount > 0
          ? `<span class="srx-mono ${d.docKind === 'CustomsDeclaration' ? 'is-tax' : (d.isVnd ? 'is-vnd' : 'is-usd')}">${fmtCurrencyAmount(d.amount, d.currency)}</span>`
          : '<span class="uwx-muted-dash">—</span>'}
      </td>
      <td class="srx-center">
        ${d.channel
          ? `<span class="rpt-ch-pill ${d.channel.cls}">${esc(d.channel.label)}</span>`
          : `<span class="srx-status-pill">${esc(d.statusText || '—')}</span>`}
      </td>
    </tr>
  `).join('');

  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship'));
    });
  });
}

// ── 5. SLIDE-OVER QUICK AUDIT DRAWER (780px) ─────────────────────────────────
export function openSearchShipmentDrawer(shipment) {
  if (!shipment) return;
  const ch = shipment.customsChannel !== null ? (CHANNEL_INFO[shipment.customsChannel] || CHANNEL_INFO[0]) : null;

  const titleHtml = `
    <span class="ptn-drw-head">
      <span class="ptn-drw-badge">${esc(shipment.shipmentCode)}</span>
      <span class="ptn-drw-title">Đối chiếu nhanh hồ sơ &amp; chứng từ lô hàng</span>
    </span>
  `;

  const bodyHtml = `
    <div class="srx-drw-root">
      <div class="srx-drw-hero">
        <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:10px; flex-wrap:wrap;">
          <div>
            <div style="font-size:15px; font-weight:700; color:var(--text-main);">${esc(shipment.partnerName)}</div>
            <div style="margin-top:4px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <span class="srx-flow-pill ${shipment.type === 'Export' ? 'is-export' : 'is-import'}">${shipment.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'}</span>
              <span class="srx-status-pill ${shipment.status === 'Completed' ? 'is-done' : ''}">${esc(shipment.statusVi)}</span>
              ${ch ? `<span class="rpt-ch-pill ${ch.cls}">${esc(ch.label)}</span>` : ''}
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:11px; color:var(--text-muted);">Tổng trị giá lô hàng</div>
            <div class="srx-mono ${shipment.isVnd ? 'is-vnd' : 'is-usd'}" style="font-size:17px;">${fmtCurrencyAmount(shipment.totalValue, shipment.currency)}</div>
          </div>
        </div>

        <div class="srx-drw-grid">
          <div class="srx-kv">
            <span class="srx-kv-lbl">Ngày lập hồ sơ</span>
            <span class="srx-kv-val srx-mono">${fmtDate(shipment.date)}</span>
          </div>
          <div class="srx-kv">
            <span class="srx-kv-lbl">Sản lượng Net / Gross</span>
            <span class="srx-kv-val srx-mono">${fmtQty(shipment.totalQuantity)} / ${fmtQty(shipment.totalGrossWeight)} kg</span>
          </div>
          <div class="srx-kv">
            <span class="srx-kv-lbl">Tỷ giá &amp; Thuế HQ</span>
            <span class="srx-kv-val srx-mono">${shipment.customsTaxVnd ? `${fmtVnd(shipment.customsTaxVnd)} ₫` : '—'}</span>
          </div>
          <div class="srx-kv">
            <span class="srx-kv-lbl">Vận đơn (B/L) / Cảng</span>
            <span class="srx-kv-val" title="${esc(shipment.blNumber || shipment.portOfDischarge)}">${esc(shipment.blNumber || shipment.portOfDischarge || '—')}</span>
          </div>
        </div>
      </div>

      <!-- Linked Documents Chips -->
      <div class="srx-doc-chips">
        ${shipment.invoiceNumbers.map(n => `<span class="srx-doc-chip">Invoice: <strong>${esc(n)}</strong></span>`).join('')}
        ${shipment.contractNumbers.map(n => `<span class="srx-doc-chip">Contract: <strong>${esc(n)}</strong></span>`).join('')}
        ${shipment.declarationNumbers.map(n => `<span class="srx-doc-chip">TKHQ: <strong style="color:var(--amis-orange);">${esc(n)}</strong></span>`).join('')}
        ${shipment.containerNumbers.map(n => `<span class="srx-doc-chip">Cont: <strong>${esc(n)}</strong></span>`).join('')}
      </div>

      <!-- Yarn Items Breakdown -->
      <div style="border:1px solid var(--border-color); border-radius:9px; overflow:hidden;">
        <div style="padding:9px 12px; background:var(--bg-subtle); border-bottom:1px solid var(--border-color); font-size:12px; font-weight:700; color:var(--text-secondary);">
          Danh sách mặt hàng sợi trong lô (${shipment.items.length} dòng)
        </div>
        <div style="max-height:300px; overflow:auto;">
          <table class="srx-subtbl" style="border:none; border-radius:0;">
            <thead>
              <tr>
                <th style="width:34px; text-align:center;">#</th>
                <th>SKU &amp; Tên mặt hàng</th>
                <th style="width:92px;">Mã HS</th>
                <th style="width:105px; text-align:right;">Số lượng</th>
                <th style="width:98px; text-align:right;">Đơn giá</th>
                <th style="width:120px; text-align:right;">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              ${shipment.items.length === 0 ? `<tr><td colspan="6" style="text-align:center; padding:18px; color:var(--text-muted);">Chưa có dòng hàng</td></tr>` : shipment.items.map(it => `
                <tr>
                  <td style="text-align:center; font-family:var(--font-mono);">${it.index}</td>
                  <td>
                    <div style="font-weight:600;">${esc(it.productName)}</div>
                    <span style="font-size:11px; font-family:var(--font-mono); color:var(--brand-primary);">${esc(it.sku || '')}</span>
                  </td>
                  <td style="font-family:var(--font-mono);">${esc(it.hsCode || '—')}</td>
                  <td style="text-align:right; font-family:var(--font-mono);">${fmtQty(it.quantity)} ${esc(it.unit)}</td>
                  <td style="text-align:right; font-family:var(--font-mono);">${fmtCurrencyAmount(it.unitPrice, shipment.currency)}</td>
                  <td style="text-align:right; font-family:var(--font-mono); font-weight:700;">${fmtCurrencyAmount(it.totalAmount, shipment.currency)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const footerHtml = `
    <div style="display:flex; justify-content:space-between; width:100%;">
      <button type="button" class="uwx-btn" id="srxDrwClose">Đóng</button>
      <button type="button" class="uwx-btn uwx-btn-primary" id="srxDrwGoto">
        <i data-lucide="external-link"></i>
        <span>Mở toàn bộ hồ sơ lô hàng</span>
      </button>
    </div>
  `;

  openModal(titleHtml, bodyHtml, footerHtml, { variant: 'drawer', width: '780px' });
  refreshIcons();

  document.getElementById('srxDrwClose')?.addEventListener('click', () => closeModal());
  document.getElementById('srxDrwGoto')?.addEventListener('click', () => {
    closeModal();
    window.appNavigateTo?.('shipment-detail', shipment.id);
  });
}

// ── 6. XUẤT EXCEL ĐA SHEET (4 SHEETS) ────────────────────────────────────────
export function exportSearchWorkbook({ shipments, productGroups, partnerGroups, docsList }) {
  const XLSX = window.XLSX;
  if (!XLSX) {
    toast('Thư viện SheetJS chưa sẵn sàng', 'error');
    return;
  }
  if (shipments.length === 0 && docsList.length === 0) {
    toast('Không có dữ liệu tra cứu để xuất Excel', 'warning');
    return;
  }

  const wb = XLSX.utils.book_new();

  // Sheet 1: Lô hàng & Chứng từ
  const s1 = shipments.map((s, idx) => ({
    'STT': idx + 1,
    'Mã Lô Hàng': s.shipmentCode,
    'Ngày Tạo': fmtDate(s.date),
    'Loại Hình': s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu',
    'Đối Tác (NCC / KH)': s.partnerName,
    'Số Invoice': s.invoiceNumbers.join(', '),
    'Số Tờ Khai HQ': s.declarationNumbers.join(', '),
    'Số B/L': s.blNumber,
    'Số Mặt Hàng': s.items.length,
    'Sản Lượng (kg)': s.totalQuantity,
    'Loại Tiền': s.currency,
    'Trị Giá USD': s.totalUsd || '',
    'Trị Giá VNĐ': s.totalVnd || '',
    'Tiền Thuế HQ (VNĐ)': s.customsTaxVnd || '',
    'Trạng Thái': s.statusVi
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(s1), '1_LoHang_ChungTu');

  // Sheet 2: Mặt hàng sợi
  const s2 = productGroups.map((g, idx) => ({
    'STT': idx + 1,
    'Mã SKU': g.sku,
    'Tên Mặt Hàng': g.productName,
    'Mã HS': g.hsCode,
    'Số Lô': g.shipmentCount,
    'SL Nhập (kg)': g.importQty,
    'SL Xuất (kg)': g.exportQty,
    'Tổng SL (kg)': g.totalQty,
    'Đơn Giá TB (USD)': g.avgPrice ? Number(g.avgPrice.toFixed(4)) : '',
    'Kim Ngạch USD': g.totalUsd || '',
    'Kim Ngạch VNĐ': g.totalVnd || ''
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(s2), '2_MatHang_Soi');

  // Sheet 3: Đối tác
  const s3 = partnerGroups.map((g, idx) => ({
    'STT': idx + 1,
    'Tên Đối Tác': g.partnerName,
    'Vai Trò': g.role,
    'Quốc Gia': g.partnerCountry,
    'Số Lô GD': g.shipmentCount,
    'Tổng SL (kg)': g.totalQty,
    'Kim Ngạch USD': g.totalUsd || '',
    'Kim Ngạch VNĐ': g.totalVnd || '',
    'Thuế HQ (VNĐ)': g.customsTaxVnd || ''
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(s3), '3_DoiTac_NCC_KH');

  // Sheet 4: Chứng từ
  const s4 = docsList.map((d, idx) => ({
    'STT': idx + 1,
    'Số Chứng Từ': d.docNumber,
    'Loại Chứng Từ': d.docKindLabel,
    'Ngày': fmtDate(d.date),
    'Mã Lô Hàng': d.shipmentCode,
    'Đối Tác': d.partnerName,
    'Giá Trị / Thuế': d.amount || '',
    'Tiền Tệ': d.currency,
    'Chi Tiết': d.extraInfo
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(s4), '4_HoaDon_ToKhai_BL');

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  XLSX.writeFile(wb, `IMEX_TraCuuTongHop_${stamp}.xlsx`);
  toast(`Đã xuất gói tra cứu 4 sheet (${shipments.length} lô hàng)`, 'success');
}

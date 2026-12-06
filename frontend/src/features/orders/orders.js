/**
 * IMEX N — Đơn Mua / Bán Sợi (PO / SO) (/orders)
 * Canonical Master Data Workspace (.uwx-*) & .ord-* styles.
 * Kết nối trực tiếp cả 2 luồng API hiện có:
 *   - Purchase Orders (PO — Mua vào): /api/orders/purchase
 *   - Sales Orders    (SO — Bán ra) : /api/orders/sales
 */
import { api, showToast, showConfirm, openModal, closeModal } from "../../core/api.js";
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from "../../core/pagination.js";

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function refreshIcons() {
  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
}

function fmtOrderDate(raw) {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtOrderMoney(val, currency = 'USD') {
  const num = Number(val || 0);
  const curr = String(currency || 'USD').toUpperCase().trim();
  if (curr === 'VND' || curr === 'VNĐ') {
    return `${Math.round(num).toLocaleString('vi-VN')} ₫`;
  }
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getOrderStatusMeta(status) {
  const s = String(status || 'Draft').trim();
  const dict = {
    Draft:              { label: 'Bản nháp',       dot: '#94a3b8' },
    Pending:            { label: 'Chờ xác nhận',   dot: '#d97706' },
    Confirmed:          { label: 'Đã xác nhận',    dot: '#154d86' },
    InProgress:         { label: 'Đang thực hiện', dot: '#0284c7' },
    PartiallyDelivered: { label: 'Giao một phần',  dot: '#d97706' },
    Completed:          { label: 'Hoàn thành',     dot: '#0d736b' },
    Cancelled:          { label: 'Đã hủy',         dot: '#be123c' }
  };
  return dict[s] || { label: s || 'Bản nháp', dot: '#64748b' };
}

function normalizePurchaseOrder(o) {
  return {
    ...o,
    kind: 'PO',
    orderNumber: o.poNumber || o.PONumber || '',
    orderDate: o.poDate || o.PODate || o.createdAt,
    partnerId: o.supplierId,
    partnerName: o.supplierName || '—',
    deliveryTerm: o.deliveryTerm || 'CIF',
    currency: (o.currency || 'USD').toUpperCase(),
    orderedQuantity: Number(o.orderedQuantity || 0),
    totalValue: Number(o.totalValue || 0),
    status: o.status || 'Draft'
  };
}

function normalizeSalesOrder(o) {
  return {
    ...o,
    kind: 'SO',
    orderNumber: o.soNumber || o.SONumber || '',
    orderDate: o.soDate || o.SODate || o.createdAt,
    partnerId: o.customerId,
    partnerName: o.customerName || '—',
    deliveryTerm: o.deliveryTerm || 'FOB',
    currency: (o.currency || 'USD').toUpperCase(),
    orderedQuantity: Number(o.orderedQuantity || 0),
    totalValue: Number(o.totalValue || 0),
    status: o.status || 'Draft'
  };
}

let allOrders = [];
let selectedKey = null; // `${kind}:${id}`
const state = {
  kindTab: 'ALL',     // 'ALL' | 'PO' | 'SO'
  keyword: '',
  statusFilter: '',
  currencyFilter: '',
  sortBy: 'date:desc',
  page: 1,
  pageSize: getMisaPageSize('xnk_orders_page_size', 20)
};

function orderRowKey(o) {
  return `${o.kind}:${o.id}`;
}

export async function renderOrders(container) {
  selectedKey = null;
  Object.assign(state, {
    kindTab: 'ALL',
    keyword: '',
    statusFilter: '',
    currencyFilter: '',
    sortBy: 'date:desc',
    page: 1,
    pageSize: getMisaPageSize('xnk_orders_page_size', 20)
  });

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- 1. PRIMARY COMMAND BAR -->
      <div class="uwx-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="btnOrderAdd" class="uwx-btn uwx-btn-primary">
            <i data-lucide="plus"></i>
            <span>Tạo đơn PO</span>
          </button>
          <button type="button" id="btnOrderAddSo" class="uwx-btn">
            <i data-lucide="file-plus-2"></i>
            <span>Tạo đơn SO</span>
          </button>
          <button type="button" id="btnOrderDelete" class="uwx-btn uwx-btn-danger" disabled title="Xóa đơn hàng đang chọn">
            <i data-lucide="trash-2"></i>
            <span>Xóa</span>
          </button>
        </div>

        <div class="uwx-tb-right">
          <select id="orderSortSelect" class="uwx-select" title="Sắp xếp danh sách đơn hàng">
            <option value="date:desc">Ngày đơn mới nhất</option>
            <option value="date:asc">Ngày đơn cũ nhất</option>
            <option value="value:desc">Giá trị cao → thấp</option>
            <option value="qty:desc">Khối lượng lớn → nhỏ</option>
            <option value="code:asc">Số đơn A → Z</option>
          </select>

          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="orderSearchInput" placeholder="Tìm số PO/SO, NCC, Khách hàng..." autocomplete="off">
            <button type="button" id="btnOrderClearSearch" class="uwx-search-clear" title="Xóa từ khóa">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <button type="button" id="btnOrderExport" class="uwx-btn" title="Xuất danh sách PO/SO ra Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span>Xuất Excel</span>
          </button>

          <button type="button" id="btnOrderRefresh" class="uwx-btn uwx-btn-icon" title="Làm mới danh sách">
            <i data-lucide="refresh-cw"></i>
          </button>
        </div>
      </div>

      <!-- 2. SEGMENTED PO/SO TABS & FILTER SUBBAR -->
      <div class="uwx-subbar">
        <div class="uwx-subbar-left">
          <div class="ord-seg-tray" role="tablist" aria-label="Phân loại đơn hàng">
            <button type="button" class="ord-seg-btn active" data-ord-tab="ALL" role="tab" aria-selected="true">
              <span>Tất cả</span>
              <span class="ord-seg-count" id="ordCountAll">0</span>
            </button>
            <button type="button" class="ord-seg-btn" data-ord-tab="PO" role="tab" aria-selected="false">
              <span>PO Mua vào</span>
              <span class="ord-seg-count" id="ordCountPo">0</span>
            </button>
            <button type="button" class="ord-seg-btn" data-ord-tab="SO" role="tab" aria-selected="false">
              <span>SO Bán ra</span>
              <span class="ord-seg-count" id="ordCountSo">0</span>
            </button>
          </div>

          <select id="orderStatusFilter" class="uwx-select shi-sub-select" title="Lọc theo trạng thái đơn hàng">
            <option value="">Tất cả trạng thái</option>
            <option value="Draft">Bản nháp</option>
            <option value="Confirmed">Đã xác nhận</option>
            <option value="InProgress">Đang thực hiện</option>
            <option value="Completed">Hoàn thành</option>
            <option value="Cancelled">Đã hủy</option>
          </select>

          <select id="orderCurrencyFilter" class="uwx-select shi-sub-select" title="Lọc theo tiền tệ">
            <option value="">Mọi tiền tệ</option>
            <option value="USD">USD ($)</option>
            <option value="VND">VNĐ (₫)</option>
          </select>
        </div>

        <div class="uwx-subbar-right">
          <span id="ordFilterMeta" class="shi-date-meta">Đang tải...</span>
          <button type="button" id="btnOrderResetFilter" class="uwx-btn uwx-btn-xs" style="display:none;">
            <i data-lucide="rotate-ccw"></i>
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      <!-- 3. DATA TABLE -->
      <div class="uwx-table-scroll" id="ordTableScroll">
        <table class="uwx-table" id="ordersTable">
          <thead>
            <tr>
              <th class="uwx-col-check" style="width:38px; text-align:center;">
                <input type="checkbox" id="ordCheckAll" aria-label="Chọn dòng">
              </th>
              <th style="width:82px;">Loại</th>
              <th style="width:170px;">Số đơn (PO / SO)</th>
              <th style="width:118px;">Ngày đơn</th>
              <th>Đối tác (NCC / Khách hàng)</th>
              <th style="width:94px;">Incoterm</th>
              <th class="uwx-th-right" style="width:136px;">Khối lượng (KG)</th>
              <th class="uwx-th-right" style="width:146px;">Tổng giá trị</th>
              <th class="ord-status-cell" style="width:146px;">Trạng thái</th>
              <th class="uwx-col-actions" style="width:104px;">Thao tác</th>
            </tr>
          </thead>
          <tbody id="ordersTbody">
            <tr>
              <td colspan="10" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">Đang tải danh sách đơn mua / bán sợi...</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 4. LEDGER FOOTER SUMMARY -->
      <div class="uwx-ledger-foot" id="ordLedgerFoot"></div>

      <!-- 5. PAGINATION -->
      <div id="ordersPaginationBar"></div>
    </div>
  `;

  refreshIcons();
  setupOrderEvents();
  await loadOrdersData();
}

async function loadOrdersData() {
  try {
    const [poRes, soRes] = await Promise.all([
      api.get("/api/orders/purchase?pageSize=500").catch(() => ({ data: { items: [] } })),
      api.get("/api/orders/sales?pageSize=500").catch(() => ({ data: { items: [] } }))
    ]);

    const poItems = (poRes?.data?.items || poRes?.data || []).map(normalizePurchaseOrder);
    const soItems = (soRes?.data?.items || soRes?.data || []).map(normalizeSalesOrder);
    allOrders = [...poItems, ...soItems];

    if (selectedKey && !allOrders.some(o => orderRowKey(o) === selectedKey)) {
      selectedKey = null;
    }

    renderOrdersView();
  } catch {
    showToast("Không thể tải danh sách đơn mua / bán sợi", "error");
  }
}

function getFilteredOrders() {
  let list = [...allOrders];

  if (state.kindTab !== 'ALL') {
    list = list.filter(o => o.kind === state.kindTab);
  }
  if (state.statusFilter) {
    list = list.filter(o => String(o.status || '').toLowerCase() === state.statusFilter.toLowerCase());
  }
  if (state.currencyFilter) {
    list = list.filter(o => o.currency === state.currencyFilter);
  }

  const q = state.keyword.trim().toLowerCase();
  if (q) {
    list = list.filter(o =>
      o.orderNumber.toLowerCase().includes(q) ||
      o.partnerName.toLowerCase().includes(q) ||
      o.deliveryTerm.toLowerCase().includes(q) ||
      o.status.toLowerCase().includes(q) ||
      o.kind.toLowerCase().includes(q)
    );
  }

  const [col, dir] = String(state.sortBy || 'date:desc').split(':');
  const mult = dir === 'asc' ? 1 : -1;
  list.sort((a, b) => {
    if (col === 'value') return (a.totalValue - b.totalValue) * mult;
    if (col === 'qty') return (a.orderedQuantity - b.orderedQuantity) * mult;
    if (col === 'code') return a.orderNumber.localeCompare(b.orderNumber, 'vi', { numeric: true }) * mult;
    const da = a.orderDate ? new Date(a.orderDate).getTime() : 0;
    const db = b.orderDate ? new Date(b.orderDate).getTime() : 0;
    return (da - db) * mult;
  });

  return list;
}

function renderOrdersView() {
  const poCount = allOrders.filter(o => o.kind === 'PO').length;
  const soCount = allOrders.filter(o => o.kind === 'SO').length;

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('ordCountAll', allOrders.length);
  setTxt('ordCountPo', poCount);
  setTxt('ordCountSo', soCount);

  document.querySelectorAll('.ord-seg-btn[data-ord-tab]').forEach(btn => {
    const active = btn.getAttribute('data-ord-tab') === state.kindTab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  const filtered = getFilteredOrders();
  const hasFilter = Boolean(state.kindTab !== 'ALL' || state.keyword.trim() || state.statusFilter || state.currencyFilter);

  const resetBtn = document.getElementById('btnOrderResetFilter');
  if (resetBtn) resetBtn.style.display = hasFilter ? 'inline-flex' : 'none';

  const metaEl = document.getElementById('ordFilterMeta');
  if (metaEl) {
    metaEl.classList.toggle('is-filtered', hasFilter);
    metaEl.textContent = hasFilter
      ? `Hiển thị ${filtered.length}/${allOrders.length} đơn hàng`
      : `Tổng ${allOrders.length} đơn (${poCount} PO · ${soCount} SO)`;
  }

  renderOrdersTable(filtered);
  renderOrdersLedgerFoot(filtered);

  const delBtn = document.getElementById('btnOrderDelete');
  if (delBtn) delBtn.disabled = !selectedKey;
}

function renderOrdersTable(items) {
  const tbody = document.getElementById("ordersTbody");
  if (!tbody) return;

  const sliced = sliceMisaPage(items, state.page, state.pageSize);
  state.page = sliced.page;

  if (sliced.total === 0) {
    const hasFilter = Boolean(state.kindTab !== 'ALL' || state.keyword.trim() || state.statusFilter || state.currencyFilter);
    const emptyTitle = state.kindTab === 'PO'
      ? 'Chưa có Đơn mua hàng (PO) nào'
      : (state.kindTab === 'SO' ? 'Chưa có Đơn bán hàng (SO) nào' : 'Chưa có đơn hàng PO / SO nào');
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="clipboard-list" style="width:28px;height:28px;opacity:0.45;"></i>
            <span class="uwx-empty-title">${esc(emptyTitle)}</span>
            <span class="uwx-empty-sub">${hasFilter ? 'Thử đặt lại bộ lọc hoặc thay đổi từ khóa tìm kiếm.' : 'Khởi tạo đơn đặt mua sợi (PO) với nhà cung cấp hoặc đơn bán ra (SO) với khách hàng.'}</span>
            ${!hasFilter ? `
              <div class="ord-empty-acts">
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="btnEmptyAddPo">
                  <i data-lucide="plus"></i><span>Tạo đơn PO</span>
                </button>
                <button type="button" class="uwx-btn uwx-btn-xs" id="btnEmptyAddSo">
                  <i data-lucide="file-plus-2"></i><span>Tạo đơn SO</span>
                </button>
              </div>
            ` : ''}
          </div>
        </td>
      </tr>
    `;
    refreshIcons();
    document.getElementById('btnEmptyAddPo')?.addEventListener('click', () => openOrderForm('PO'));
    document.getElementById('btnEmptyAddSo')?.addEventListener('click', () => openOrderForm('SO'));

    renderMisaPagination('ordersPaginationBar', {
      total: 0, page: 1, pageSize: state.pageSize,
      storageKey: 'xnk_orders_page_size', label: 'đơn hàng',
      scrollTarget: '#ordTableScroll',
      onPageChange: (p) => { state.page = p; renderOrdersView(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderOrdersView(); }
    });
    return;
  }

  tbody.innerHTML = sliced.pageItems.map(o => {
    const key = orderRowKey(o);
    const isSel = selectedKey === key;
    const st = getOrderStatusMeta(o.status);
    const idSafe = esc(o.id);
    const kindSafe = esc(o.kind);

    return `
      <tr data-key="${esc(key)}" data-id="${idSafe}" data-kind="${kindSafe}" class="${isSel ? 'is-selected' : ''}">
        <td class="uwx-col-check" style="text-align:center;">
          <input type="checkbox" class="row-checkbox" value="${esc(key)}" ${isSel ? 'checked' : ''} aria-label="Chọn đơn ${esc(o.orderNumber)}">
        </td>
        <td>
          <span class="ord-type-pill ${o.kind === 'SO' ? 'is-so' : 'is-po'}">${kindSafe}</span>
        </td>
        <td>
          <button type="button" class="ord-num-link" data-ord-view="${idSafe}" data-ord-kind="${kindSafe}" title="Xem chi tiết đơn hàng">
            ${esc(o.orderNumber)}
          </button>
        </td>
        <td style="font-family:var(--font-mono); font-size:12px; color:var(--text-secondary); white-space:nowrap;">
          ${fmtOrderDate(o.orderDate)}
        </td>
        <td>
          <div style="font-weight:600; color:var(--text-main); max-width:340px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${esc(o.partnerName)}">
            ${esc(o.partnerName)}
          </div>
          ${o.expectedDeliveryDate ? `<div style="font-size:11px; color:var(--text-muted);">Giao dự kiến: ${fmtOrderDate(o.expectedDeliveryDate)}</div>` : ''}
        </td>
        <td>
          <span class="shi-doc-pill">${esc(o.deliveryTerm)}</span>
        </td>
        <td class="uwx-num-cell">
          <span class="shi-qty-val">${o.orderedQuantity.toLocaleString('vi-VN')}</span><span class="shi-qty-unit">kg</span>
        </td>
        <td class="uwx-num-cell">
          <span class="shi-val-money ${o.currency === 'USD' ? 'is-usd' : ''}">${fmtOrderMoney(o.totalValue, o.currency)}</span>
        </td>
        <td class="ord-status-cell">
          <span class="ord-status-pill">
            <span class="ord-status-dot" style="background:${st.dot};"></span>
            <span>${esc(st.label)}</span>
          </span>
        </td>
        <td class="uwx-col-actions">
          <div class="uwx-action-group">
            <button type="button" class="uwx-icon-btn" data-ord-view="${idSafe}" data-ord-kind="${kindSafe}" title="Xem chi tiết">
              <i data-lucide="eye"></i>
            </button>
            <button type="button" class="uwx-icon-btn is-danger" data-ord-del="${idSafe}" data-ord-kind="${kindSafe}" title="Xóa đơn ${kindSafe}">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  refreshIcons();

  renderMisaPagination('ordersPaginationBar', {
    total: sliced.total,
    page: state.page,
    pageSize: state.pageSize,
    storageKey: 'xnk_orders_page_size',
    label: 'đơn hàng',
    scrollTarget: '#ordTableScroll',
    onPageChange: (p) => { state.page = p; renderOrdersView(); },
    onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderOrdersView(); }
  });

  tbody.querySelectorAll("tr[data-key]").forEach(tr => {
    tr.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      const key = tr.getAttribute("data-key");
      selectOrderRow(selectedKey === key ? null : key);
    });
    tr.addEventListener("dblclick", (e) => {
      if (e.target.closest("button") || e.target.closest("input")) return;
      viewOrder(tr.getAttribute("data-id"), tr.getAttribute("data-kind"));
    });
  });

  tbody.querySelectorAll("[data-ord-view]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      viewOrder(btn.getAttribute("data-ord-view"), btn.getAttribute("data-ord-kind"));
    });
  });

  tbody.querySelectorAll("[data-ord-del]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteOrder(btn.getAttribute("data-ord-del"), btn.getAttribute("data-ord-kind"));
    });
  });
}

function renderOrdersLedgerFoot(items) {
  const foot = document.getElementById('ordLedgerFoot');
  if (!foot) return;

  let totalKg = 0;
  let totalUsd = 0;
  let totalVnd = 0;
  let usdCount = 0;
  let vndCount = 0;

  items.forEach(o => {
    if (String(o.status || '').toLowerCase() === 'cancelled') return;
    totalKg += o.orderedQuantity;
    if (o.currency === 'VND') {
      totalVnd += o.totalValue;
      vndCount++;
    } else {
      totalUsd += o.totalValue;
      usdCount++;
    }
  });

  const tons = (totalKg / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
  foot.innerHTML = `
    <div class="uwx-ledger-metrics">
      <span class="uwx-ledger-metric">Tổng đơn hiển thị: <strong>${items.length} đơn</strong></span>
      <span class="uwx-ledger-metric is-in">Tổng lượng đặt: <strong>${totalKg.toLocaleString('vi-VN')} kg</strong> <span>(${tons} tấn)</span></span>
      ${usdCount > 0 || vndCount === 0 ? `<span class="uwx-ledger-metric">Giá trị USD (${usdCount}): <strong>$${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>` : ''}
      ${vndCount > 0 ? `<span class="uwx-ledger-metric">Giá trị VNĐ (${vndCount}): <strong>${Math.round(totalVnd).toLocaleString('vi-VN')} ₫</strong></span>` : ''}
    </div>
    <div style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp vào dòng để xem chi tiết mặt hàng đặt mua / bán</div>
  `;
}

function selectOrderRow(key) {
  selectedKey = key;
  const tbody = document.getElementById("ordersTbody");
  if (tbody) {
    tbody.querySelectorAll("tr[data-key]").forEach(tr => {
      const isCur = tr.getAttribute("data-key") === key;
      tr.classList.toggle("is-selected", isCur);
      const cb = tr.querySelector(".row-checkbox");
      if (cb) cb.checked = isCur;
    });
  }
  const delBtn = document.getElementById("btnOrderDelete");
  if (delBtn) delBtn.disabled = !selectedKey;
}

function exportOrdersExcel() {
  const items = getFilteredOrders();
  if (!items.length) {
    showToast("Không có dữ liệu đơn hàng để xuất", "warning");
    return;
  }

  const headers = ["STT", "Loại", "Số đơn hàng", "Ngày đơn", "Đối tác", "Incoterm", "Tiền tệ", "Khối lượng (KG)", "Tổng giá trị", "Trạng thái"];
  const rows = items.map((o, idx) => [
    idx + 1,
    o.kind,
    o.orderNumber,
    fmtOrderDate(o.orderDate),
    o.partnerName,
    o.deliveryTerm,
    o.currency,
    o.orderedQuantity,
    o.totalValue,
    getOrderStatusMeta(o.status).label
  ]);
  const stamp = new Date().toISOString().slice(0, 10);

  if (typeof window.XLSX !== 'undefined') {
    const wb = window.XLSX.utils.book_new();
    const ws = window.XLSX.utils.aoa_to_sheet([headers, ...rows]);
    ws['!cols'] = [{ wch: 6 }, { wch: 8 }, { wch: 18 }, { wch: 13 }, { wch: 30 }, { wch: 10 }, { wch: 9 }, { wch: 16 }, { wch: 18 }, { wch: 16 }];
    window.XLSX.utils.book_append_sheet(wb, ws, 'Don_Hang_PO_SO');
    window.XLSX.writeFile(wb, `Don_Hang_PO_SO_${stamp}.xlsx`);
    showToast(`Đã xuất ${items.length} đơn hàng ra file Excel!`, 'success');
    return;
  }

  const csv = "\uFEFF" + [
    headers.map(h => `"${h}"`).join(","),
    ...rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(","))
  ].join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Don_Hang_PO_SO_${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Đã xuất ${items.length} đơn hàng ra CSV!`, 'success');
}

function setupOrderEvents() {
  document.getElementById("btnOrderRefresh")?.addEventListener("click", loadOrdersData);
  document.getElementById("btnOrderAdd")?.addEventListener("click", () => openOrderForm('PO'));
  document.getElementById("btnOrderAddSo")?.addEventListener("click", () => openOrderForm('SO'));
  document.getElementById("btnOrderExport")?.addEventListener("click", exportOrdersExcel);

  document.getElementById("btnOrderDelete")?.addEventListener("click", () => {
    if (!selectedKey) return;
    const [kind, id] = selectedKey.split(':');
    if (id) deleteOrder(id, kind || 'PO');
  });

  document.querySelectorAll('.ord-seg-btn[data-ord-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.kindTab = btn.getAttribute('data-ord-tab') || 'ALL';
      state.page = 1;
      renderOrdersView();
    });
  });

  document.getElementById("orderStatusFilter")?.addEventListener("change", (e) => {
    state.statusFilter = e.target.value || '';
    state.page = 1;
    renderOrdersView();
  });

  document.getElementById("orderCurrencyFilter")?.addEventListener("change", (e) => {
    state.currencyFilter = e.target.value || '';
    state.page = 1;
    renderOrdersView();
  });

  document.getElementById("orderSortSelect")?.addEventListener("change", (e) => {
    state.sortBy = e.target.value || 'date:desc';
    state.page = 1;
    renderOrdersView();
  });

  const searchInp = document.getElementById("orderSearchInput");
  const clearBtn = document.getElementById("btnOrderClearSearch");
  searchInp?.addEventListener("input", () => {
    state.keyword = searchInp.value;
    clearBtn?.classList.toggle("visible", state.keyword.trim().length > 0);
    state.page = 1;
    renderOrdersView();
  });

  clearBtn?.addEventListener("click", () => {
    if (searchInp) {
      searchInp.value = '';
      searchInp.focus();
    }
    clearBtn.classList.remove("visible");
    state.keyword = '';
    state.page = 1;
    renderOrdersView();
  });

  document.getElementById("btnOrderResetFilter")?.addEventListener("click", () => {
    state.kindTab = 'ALL';
    state.keyword = '';
    state.statusFilter = '';
    state.currencyFilter = '';
    state.page = 1;
    if (searchInp) searchInp.value = '';
    clearBtn?.classList.remove("visible");
    const stEl = document.getElementById("orderStatusFilter");
    const cuEl = document.getElementById("orderCurrencyFilter");
    if (stEl) stEl.value = '';
    if (cuEl) cuEl.value = '';
    renderOrdersView();
  });

  window.xnkViewOrder = (id, kind = 'PO') => viewOrder(id, kind);
  window.xnkDeleteOrder = (id, kind = 'PO') => deleteOrder(id, kind);
}

// ==================== CREATE PO / SO MODAL (MULTI-LINE) ====================
async function openOrderForm(kind = 'PO') {
  const isSo = kind === 'SO';
  const [partnerRes, prodRes] = await Promise.all([
    api.get(isSo ? "/api/customers?pageSize=200" : "/api/suppliers?pageSize=200"),
    api.get("/api/products?pageSize=300")
  ]);

  const partners = partnerRes?.data?.items || partnerRes?.data || [];
  const products = prodRes?.data?.items || prodRes?.data || [];

  const title = document.getElementById("modalTitle");
  const tabs = document.getElementById("modalTabs");
  const body = document.getElementById("modalBody");
  const footer = document.getElementById("modalFooter");

  if (tabs) tabs.style.display = "none";
  const prefix = isSo ? 'SO' : 'PO';
  const defaultNum = `${prefix}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const todayIso = new Date().toISOString().split('T')[0];

  title.innerHTML = isSo
    ? `<span class="ord-type-pill is-so" style="margin-right:8px;">SO</span>Tạo mới Đơn bán hàng (Sales Order)`
    : `<span class="ord-type-pill is-po" style="margin-right:8px;">PO</span>Tạo mới Đơn mua hàng quốc tế (Purchase Order)`;

  const productOptionsHtml = `<option value="">-- Chọn mặt hàng sợi --</option>` +
    products.map(p => `<option value="${esc(p.id)}">${esc(p.sku)} — ${esc(p.name)}</option>`).join('');

  body.innerHTML = `
    <form id="orderForm">
      <div class="form-row-3">
        <div class="form-group">
          <label class="form-label required" for="poNum">Số ${prefix}</label>
          <input type="text" id="poNum" class="form-input" style="font-family:var(--font-mono); font-weight:600;" required value="${defaultNum}">
        </div>
        <div class="form-group">
          <label class="form-label required" for="poDate">Ngày lập đơn</label>
          <input type="date" id="poDate" class="form-input" required value="${todayIso}">
        </div>
        <div class="form-group">
          <label class="form-label required" for="poSupplier">${isSo ? 'Khách hàng' : 'Nhà cung cấp'}</label>
          <select id="poSupplier" class="form-select" required>
            <option value="">-- Chọn ${isSo ? 'khách hàng' : 'nhà cung cấp'} --</option>
            ${partners.map(p => `<option value="${esc(p.id)}">${esc(p.companyName)}${p.country ? ` (${esc(p.country)})` : ''}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="form-row-3">
        <div class="form-group">
          <label class="form-label" for="poTerm">Điều kiện giao hàng (Incoterm)</label>
          <select id="poTerm" class="form-select">
            <option value="CIF" ${!isSo ? 'selected' : ''}>CIF</option>
            <option value="FOB" ${isSo ? 'selected' : ''}>FOB</option>
            <option value="CFR">CFR</option>
            <option value="EXW">EXW</option>
            <option value="DDP">DDP</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="poCurrency">Tiền tệ</label>
          <select id="poCurrency" class="form-select">
            <option value="USD" selected>USD ($)</option>
            <option value="VND">VNĐ (₫)</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="poExpectedDate">Ngày giao dự kiến</label>
          <input type="date" id="poExpectedDate" class="form-input">
        </div>
      </div>

      <div class="ord-modal-items-head">
        <span class="ord-modal-items-title">Chi tiết mặt hàng ${isSo ? 'bán ra' : 'đặt mua'}</span>
        <button type="button" id="btnAddOrderLine" class="uwx-btn uwx-btn-xs">
          <i data-lucide="plus"></i>
          <span>Thêm dòng sợi</span>
        </button>
      </div>

      <div class="ord-modal-table-wrap">
        <table class="ord-modal-table">
          <thead>
            <tr>
              <th>Sản phẩm / Mã sợi</th>
              <th style="width:128px; text-align:right;">Số lượng (kg)</th>
              <th style="width:136px; text-align:right;" id="ordUnitPriceHead">Đơn giá ($)</th>
              <th style="width:146px; text-align:right;">Thành tiền</th>
              <th style="width:42px; text-align:center;"></th>
            </tr>
          </thead>
          <tbody id="ordLinesBody"></tbody>
          <tfoot>
            <tr>
              <td style="text-align:right; color:var(--text-secondary);">Tổng cộng:</td>
              <td style="text-align:right; font-family:var(--font-mono);" id="ordGrandQty">0 kg</td>
              <td></td>
              <td style="text-align:right; font-family:var(--font-mono); color:var(--brand-primary);" id="ordGrandTotal">$0.00</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div class="form-group" style="margin-bottom:0;">
        <label class="form-label" for="poNotes">Ghi chú đơn hàng</label>
        <textarea id="poNotes" class="form-textarea" rows="2" placeholder="Ghi chú điều khoản thanh toán, quy cách đóng gói..."></textarea>
      </div>
    </form>
  `;

  footer.innerHTML = `
    <button type="button" class="uwx-btn" id="btnCancelOrderModal">Hủy bỏ</button>
    <button type="button" id="btnSaveOrder" class="uwx-btn uwx-btn-primary">
      <i data-lucide="check"></i>
      <span>Lưu đơn ${prefix}</span>
    </button>
  `;

  const linesBody = document.getElementById('ordLinesBody');
  const currSel = document.getElementById('poCurrency');

  const recalcLines = () => {
    const curr = currSel?.value || 'USD';
    const headEl = document.getElementById('ordUnitPriceHead');
    if (headEl) headEl.textContent = curr === 'VND' ? 'Đơn giá (₫)' : 'Đơn giá ($)';

    let sumQty = 0;
    let sumVal = 0;
    linesBody?.querySelectorAll('tr.ord-line-row').forEach(tr => {
      const q = parseFloat(tr.querySelector('.ord-line-qty')?.value) || 0;
      const p = parseFloat(tr.querySelector('.ord-line-price')?.value) || 0;
      const tot = q * p;
      sumQty += q;
      sumVal += tot;
      const cell = tr.querySelector('.ord-line-total');
      if (cell) cell.textContent = fmtOrderMoney(tot, curr);
    });

    const gq = document.getElementById('ordGrandQty');
    const gt = document.getElementById('ordGrandTotal');
    if (gq) gq.textContent = `${sumQty.toLocaleString('vi-VN')} kg`;
    if (gt) gt.textContent = fmtOrderMoney(sumVal, curr);

    const rows = linesBody?.querySelectorAll('tr.ord-line-row') || [];
    rows.forEach(r => {
      const del = r.querySelector('.ord-line-del');
      if (del) del.disabled = rows.length <= 1;
    });
  };

  const addLineRow = (defaultQty = 1000, defaultPrice = 2.30) => {
    const tr = document.createElement('tr');
    tr.className = 'ord-line-row';
    tr.innerHTML = `
      <td>
        <select class="form-select ord-line-prod" required aria-label="Sản phẩm sợi">${productOptionsHtml}</select>
      </td>
      <td>
        <input type="number" class="form-input ord-line-qty" style="text-align:right; font-family:var(--font-mono);" value="${defaultQty}" min="0.01" step="any" aria-label="Số lượng kg">
      </td>
      <td>
        <input type="number" class="form-input ord-line-price" style="text-align:right; font-family:var(--font-mono);" value="${defaultPrice}" min="0" step="any" aria-label="Đơn giá">
      </td>
      <td style="text-align:right; font-family:var(--font-mono); font-weight:700;" class="ord-line-total"></td>
      <td style="text-align:center;">
        <button type="button" class="uwx-icon-btn is-danger ord-line-del" title="Xóa dòng">
          <i data-lucide="x"></i>
        </button>
      </td>
    `;
    tr.querySelector('.ord-line-qty')?.addEventListener('input', recalcLines);
    tr.querySelector('.ord-line-price')?.addEventListener('input', recalcLines);
    tr.querySelector('.ord-line-del')?.addEventListener('click', () => {
      if ((linesBody?.querySelectorAll('tr.ord-line-row').length || 0) <= 1) return;
      tr.remove();
      recalcLines();
    });
    linesBody?.appendChild(tr);
    refreshIcons();
    recalcLines();
  };

  addLineRow(10000, 2.30);

  document.getElementById('btnAddOrderLine')?.addEventListener('click', () => addLineRow(1000, 2.30));
  currSel?.addEventListener('change', recalcLines);
  document.getElementById('btnCancelOrderModal')?.addEventListener('click', () => closeModal());

  document.getElementById("btnSaveOrder").onclick = async () => {
    const orderNum = document.getElementById("poNum").value.trim();
    const orderDateVal = document.getElementById("poDate").value;
    const partnerId = document.getElementById("poSupplier").value;
    const currency = document.getElementById("poCurrency").value || 'USD';

    const items = [];
    let invalidRow = false;
    linesBody?.querySelectorAll('tr.ord-line-row').forEach(tr => {
      const productId = tr.querySelector('.ord-line-prod')?.value;
      const quantity = parseFloat(tr.querySelector('.ord-line-qty')?.value) || 0;
      const unitPrice = parseFloat(tr.querySelector('.ord-line-price')?.value) || 0;
      if (!productId || quantity <= 0) {
        invalidRow = true;
      } else {
        items.push({ productId, quantity, unitPrice });
      }
    });

    if (!orderNum || !orderDateVal || !partnerId || items.length === 0 || invalidRow) {
      showToast(`Vui lòng nhập đầy đủ số ${prefix}, đối tác và các dòng mặt hàng hợp lệ`, "error");
      return;
    }

    const expectedVal = document.getElementById("poExpectedDate").value;
    const basePayload = {
      deliveryTerm: document.getElementById("poTerm").value,
      expectedDeliveryDate: expectedVal ? new Date(expectedVal).toISOString() : null,
      currency,
      notes: document.getElementById("poNotes").value.trim() || null,
      items
    };

    const payload = isSo
      ? { ...basePayload, soNumber: orderNum, soDate: new Date(orderDateVal).toISOString(), customerId: partnerId }
      : { ...basePayload, poNumber: orderNum, poDate: new Date(orderDateVal).toISOString(), supplierId: partnerId };

    try {
      await api.post(isSo ? "/api/orders/sales" : "/api/orders/purchase", payload);
      showToast(`Tạo Đơn ${isSo ? 'bán hàng SO' : 'mua hàng PO'} thành công!`, "success");
      closeModal();
      await loadOrdersData();
    } catch {
      // Handled by api helper
    }
  };

  openModal();
  refreshIcons();
}

// ==================== VIEW ORDER DETAIL MODAL ====================
async function viewOrder(id, kind = 'PO') {
  const isSo = kind === 'SO';
  try {
    const res = await api.get(isSo ? `/api/orders/sales/${id}` : `/api/orders/purchase/${id}`);
    const raw = res.data;
    const o = isSo ? normalizeSalesOrder(raw) : normalizePurchaseOrder(raw);
    const items = raw?.items || [];
    const st = getOrderStatusMeta(o.status);

    const title = document.getElementById("modalTitle");
    const tabs = document.getElementById("modalTabs");
    const body = document.getElementById("modalBody");
    const footer = document.getElementById("modalFooter");

    if (tabs) tabs.style.display = "none";
    title.innerHTML = `<span class="ord-type-pill ${isSo ? 'is-so' : 'is-po'}" style="margin-right:8px;">${esc(o.kind)}</span>Chi tiết đơn hàng <strong style="font-family:var(--font-mono); color:var(--brand-primary); margin-left:4px;">${esc(o.orderNumber)}</strong>`;

    body.innerHTML = `
      <div class="ord-modal-summary">
        <div>
          <span class="ord-modal-kv-label">${isSo ? 'Khách hàng' : 'Nhà cung cấp'}</span>
          <strong>${esc(o.partnerName)}</strong>
        </div>
        <div>
          <span class="ord-modal-kv-label">Ngày lập đơn</span>
          <strong style="font-family:var(--font-mono);">${fmtOrderDate(o.orderDate)}</strong>
        </div>
        <div>
          <span class="ord-modal-kv-label">Incoterm / Tiền tệ</span>
          <span class="shi-doc-pill">${esc(o.deliveryTerm)} · ${esc(o.currency)}</span>
        </div>
        <div>
          <span class="ord-modal-kv-label">Tổng lượng đặt</span>
          <strong style="font-family:var(--font-mono);">${o.orderedQuantity.toLocaleString('vi-VN')} kg</strong>
        </div>
        <div>
          <span class="ord-modal-kv-label">Tổng giá trị</span>
          <strong style="color:var(--amis-green); font-family:var(--font-mono); font-size:14.5px;">${fmtOrderMoney(o.totalValue, o.currency)}</strong>
        </div>
        <div>
          <span class="ord-modal-kv-label">Trạng thái</span>
          <span class="ord-status-pill"><span class="ord-status-dot" style="background:${st.dot};"></span>${esc(st.label)}</span>
        </div>
      </div>

      ${o.notes ? `<div style="margin-bottom:14px; font-size:12.5px; color:var(--text-secondary);"><strong>Ghi chú:</strong> ${esc(o.notes)}</div>` : ''}

      <div class="ord-modal-items-head" style="margin-top:0;">
        <span class="ord-modal-items-title">Danh sách mặt hàng (${items.length} dòng)</span>
      </div>
      <div class="ord-modal-table-wrap" style="margin-bottom:0;">
        <table class="ord-modal-table">
          <thead>
            <tr>
              <th style="width:150px;">Mã SKU</th>
              <th>Tên hàng hóa</th>
              <th style="width:120px; text-align:right;">Số lượng (kg)</th>
              <th style="width:120px; text-align:right;">Đơn giá</th>
              <th style="width:140px; text-align:right;">Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            ${items.length ? items.map(it => `
              <tr>
                <td><span class="shi-doc-pill is-inv">${esc(it.sku || '—')}</span></td>
                <td style="font-weight:500;">${esc(it.productName || '—')}</td>
                <td style="text-align:right; font-family:var(--font-mono);">${Number(it.quantity || 0).toLocaleString('vi-VN')}</td>
                <td style="text-align:right; font-family:var(--font-mono);">${o.currency === 'VND' ? `${Math.round(Number(it.unitPrice || 0)).toLocaleString('vi-VN')} ₫` : `$${Number(it.unitPrice || 0).toFixed(4)}`}</td>
                <td style="text-align:right; font-family:var(--font-mono); font-weight:700;">${fmtOrderMoney(it.totalValue || (Number(it.quantity || 0) * Number(it.unitPrice || 0)), o.currency)}</td>
              </tr>
            `).join('') : `<tr><td colspan="5" style="text-align:center; padding:20px; color:var(--text-muted);">Không có dòng hàng chi tiết.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;

    footer.innerHTML = `<button type="button" class="uwx-btn" id="btnCloseOrderDetail">Đóng</button>`;
    document.getElementById('btnCloseOrderDetail')?.addEventListener('click', () => closeModal());
    openModal();
  } catch {
    // Handled by api helper
  }
}

async function deleteOrder(id, kind = 'PO') {
  const isSo = kind === 'SO';
  const o = allOrders.find(x => x.id === id && x.kind === kind);
  const confirmed = await showConfirm({
    title: isSo ? 'Xóa Đơn bán hàng (SO)' : 'Xóa Đơn mua hàng (PO)',
    message: 'Bạn có chắc chắn muốn xóa đơn hàng này khỏi hệ thống?',
    highlight: o?.orderNumber || id,
    type: 'danger',
    confirmText: `Xóa đơn ${kind}`,
    cancelText: 'Hủy bỏ'
  });
  if (!confirmed) return;

  try {
    await api.delete(isSo ? `/api/orders/sales/${id}` : `/api/orders/purchase/${id}`);
    showToast(`Đã xóa đơn hàng ${o?.orderNumber || ''} thành công!`, "success");
    selectedKey = null;
    await loadOrdersData();
  } catch {
    // Handled
  }
}

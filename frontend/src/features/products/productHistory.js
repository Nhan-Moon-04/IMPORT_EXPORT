/**
 * IMEX N — Lịch Sử Nhập / Xuất Hàng Hóa (/product-history)
 * Synchronized 1:1 with /products on the Canonical Master Data Workspace (.uwx-*) UI Standard.
 * Zero top KPI boxes · Pure Toolbar + Full-Height Data Table + Pagination · Real .xlsx Export.
 */
import { api, showToast } from "../../core/api.js";
import { getMisaPageSize, renderMisaPagination } from "../../core/pagination.js";

// ─── Column Schema ────────────────────────────────────────────────────────────
const DEFAULT_COLS = [
  { key: 'date',              label: 'Ngày GD',          visible: true,  sortable: true  },
  { key: 'type',              label: 'Loại hình',        visible: true,  sortable: true  },
  { key: 'sku',               label: 'Mã SKU',           visible: true,  sortable: true  },
  { key: 'productName',       label: 'Tên mặt hàng',     visible: true,  sortable: true  },
  { key: 'shipmentCode',      label: 'Mã lô hàng',       visible: true,  sortable: false },
  { key: 'invoiceNumber',     label: 'Số Invoice',       visible: true,  sortable: false },
  { key: 'declarationNumber', label: 'Tờ khai HQ',       visible: true,  sortable: false },
  { key: 'partnerName',       label: 'Đối tác',          visible: true,  sortable: true  },
  { key: 'quantity',          label: 'Số lượng',         visible: true,  sortable: true, right: true },
  { key: 'unitPrice',         label: 'Đơn giá',          visible: true,  sortable: true, right: true },
  { key: 'totalAmount',       label: 'Thành tiền',       visible: true,  sortable: true, right: true },
  { key: 'balanceQuantity',   label: 'Lũy kế sau GD',    visible: false, sortable: true, right: true },
  { key: 'status',            label: 'Trạng thái',       visible: true,  sortable: false },
];

const COL_STORAGE_KEY = 'xnk_prod_history_cols_v2';

function loadSavedCols() {
  try {
    const raw = localStorage.getItem(COL_STORAGE_KEY);
    if (!raw) return DEFAULT_COLS.map(c => ({ ...c }));
    const saved = JSON.parse(raw);
    return DEFAULT_COLS.map(c => ({
      ...c,
      visible: typeof saved[c.key] === 'boolean' ? saved[c.key] : c.visible
    }));
  } catch {
    return DEFAULT_COLS.map(c => ({ ...c }));
  }
}

function saveColsState(cols) {
  try {
    const map = {};
    cols.forEach(c => { map[c.key] = c.visible; });
    localStorage.setItem(COL_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

const STATUS_LABELS = {
  Draft: 'Bản nháp',
  PreparingDocuments: 'Chuẩn bị CT',
  BookingRequested: 'Yêu cầu Booking',
  BookingConfirmed: 'Đã Booking',
  InTransit: 'Đang vận chuyển',
  Arrived: 'Đã cập cảng',
  CustomsProcessing: 'Thủ tục HQ',
  CustomsCleared: 'Đã thông quan',
  PendingPayment: 'Chờ thanh toán',
  Paid30: 'Đã TT 30%',
  Paid70: 'Đã TT 70%',
  PendingImport: 'Chờ nhập kho',
  Completed: 'Hoàn thành',
  Cancelled: 'Đã hủy'
};

// ─── Module State ─────────────────────────────────────────────────────────────
let historyItems      = [];
let productsList      = [];
let selectedProductId = '';
let selectedType      = ''; // '' | 'Import' | 'Export'
let searchQuery       = '';
let dateFrom          = '';
let dateTo            = '';
let currentPage       = 1;
let pageSize          = getMisaPageSize('xnk_product_history_page_size', 20);
let sortCol           = 'date';
let sortDir           = 'desc';
let columns           = loadSavedCols();
let docClickCleanup   = null;

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function fmtPriceCell(val, currency = 'USD', decimals = 2) {
  const num = Number(val || 0);
  if (String(currency || 'USD').toUpperCase() === 'VND') {
    return `${Math.round(num).toLocaleString('vi-VN')} ₫`;
  }
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

// ─── Entry Point ──────────────────────────────────────────────────────────────
export async function renderProductHistory(container, defaultProductId = null) {
  if (typeof docClickCleanup === 'function') {
    docClickCleanup();
    docClickCleanup = null;
  }

  selectedProductId = defaultProductId || '';
  selectedType = '';
  searchQuery = '';
  dateFrom = '';
  dateTo = '';
  currentPage = 1;
  sortCol = 'date';
  sortDir = 'desc';

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- UNIFIED COMMAND & FILTER BAR (ZERO TOP KPI CLUTTER) -->
      <div class="uwx-toolbar">
        <div class="uwx-tb-left">
          <!-- Segmented Flow Type -->
          <div class="uwx-seg" role="group" aria-label="Lọc loại hình giao dịch">
            <button type="button" class="uwx-seg-item active" data-hist-type="">Tất cả</button>
            <button type="button" class="uwx-seg-item" data-hist-type="Import">Nhập khẩu</button>
            <button type="button" class="uwx-seg-item" data-hist-type="Export">Xuất khẩu</button>
          </div>

          <!-- Product Selector -->
          <select id="histProductSelect" class="uwx-select" style="max-width:250px;" aria-label="Lọc theo mặt hàng">
            <option value="">Tất cả mặt hàng</option>
          </select>

          <!-- Date Range -->
          <div class="uwx-date-range" title="Lọc khoảng ngày giao dịch">
            <input type="date" id="histDateFrom" class="uwx-date-input" aria-label="Từ ngày">
            <span class="uwx-date-sep">→</span>
            <input type="date" id="histDateTo" class="uwx-date-input" aria-label="Đến ngày">
          </div>

          <button type="button" id="btnHistResetFilter" class="uwx-btn uwx-btn-danger" style="display:none;" title="Xóa bộ lọc đang chọn">
            <span>Đặt lại lọc</span>
          </button>
        </div>

        <div class="uwx-tb-right">
          <!-- Instant Search -->
          <div class="uwx-search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="text" id="histSearchInput" placeholder="Tìm SKU, mã lô, Invoice, tờ khai..." autocomplete="off">
            <button type="button" id="btnClearHistSearch" class="uwx-search-clear" title="Xóa từ khóa">&times;</button>
          </div>

          <!-- Export Excel -->
          <button type="button" id="btnHistExportExcel" class="uwx-btn" title="Xuất lịch sử giao dịch ra tệp Excel (.xlsx)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            <span>Xuất Excel</span>
          </button>

          <!-- Refresh -->
          <button type="button" id="btnHistRefresh" class="uwx-btn uwx-btn-icon" title="Làm mới dữ liệu">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          </button>

          <!-- Column Picker -->
          <div class="uwx-col-wrap" id="colPickerWrapHist">
            <button type="button" id="btnColPickerHist" class="uwx-btn uwx-btn-icon" title="Tùy chỉnh cột hiển thị">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/></svg>
            </button>
            <div class="uwx-col-popover" id="colDropdownHist">
              <div class="uwx-col-head">Cột hiển thị</div>
              <div class="uwx-col-list" id="colCheckListHist"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="btnResetColsHist">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="btnApplyColsHist">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- FULL-HEIGHT DATA TABLE -->
      <div class="uwx-table-scroll">
        <table class="uwx-table" id="histTable">
          <thead id="histThead"></thead>
          <tbody id="histTbody">
            <tr>
              <td colspan="14" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">Đang tải lịch sử giao dịch nhập/xuất...</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- PAGINATION BAR -->
      <div id="histPaginationBar"></div>
    </div>
  `;

  setupEvents();
  renderHeader();
  await initData();
}

// ─── Data Loading ─────────────────────────────────────────────────────────────
async function initData() {
  try {
    const prodRes = await api.get("/api/products?pageSize=200");
    productsList = prodRes?.data?.items || [];

    const sel = document.getElementById("histProductSelect");
    if (sel) {
      sel.innerHTML = `<option value="">Tất cả mặt hàng (${productsList.length})</option>` +
        productsList.map(p => `<option value="${esc(p.id)}" ${p.id === selectedProductId ? 'selected' : ''}>${esc(p.sku)} — ${esc(p.name)}</option>`).join('');
    }

    syncResetFilterBtn();
    await loadHistoryData();
  } catch (e) {
    showToast("Lỗi khởi tạo dữ liệu: " + e.message, "error");
  }
}

function syncResetFilterBtn() {
  const hasFilter = Boolean(selectedProductId || selectedType || dateFrom || dateTo || searchQuery);
  const btn = document.getElementById("btnHistResetFilter");
  if (btn) btn.style.display = hasFilter ? 'inline-flex' : 'none';
}

async function loadHistoryData() {
  const tbody = document.getElementById("histTbody");
  if (!tbody) return;

  try {
    const params = new URLSearchParams();
    if (selectedProductId) params.append("productId", selectedProductId);
    if (selectedType)      params.append("type", selectedType);
    if (searchQuery)       params.append("search", searchQuery);
    if (dateFrom)          params.append("fromDate", dateFrom);
    if (dateTo)            params.append("toDate", dateTo);

    const res  = await api.get(`/api/products/history?${params.toString()}`);
    const data = res?.data || {};
    historyItems = data.items || [];

    applySortAndRender();
  } catch {
    const visCols = columns.filter(c => c.visible);
    if (tbody) {
      tbody.innerHTML = `
        <tr>
          <td colspan="${visCols.length + 2}" class="uwx-empty-cell">
            <div class="uwx-empty-box">
              <span class="uwx-empty-title" style="color:var(--amis-red);">Không thể tải dữ liệu lịch sử</span>
              <span class="uwx-empty-sub">Vui lòng nhấn nút Làm mới để thử lại</span>
            </div>
          </td>
        </tr>
      `;
    }
  }
}

function getSortVal(row, col) {
  switch (col) {
    case 'date':            return row.date ? new Date(row.date).getTime() : 0;
    case 'type':            return row.shipmentType || '';
    case 'sku':             return (row.sku || '').toLowerCase();
    case 'productName':     return (row.productName || '').toLowerCase();
    case 'partnerName':     return (row.partnerName || '').toLowerCase();
    case 'quantity':        return Number(row.quantity || 0);
    case 'unitPrice':       return Number(row.unitPrice || 0);
    case 'totalAmount':     return Number(row.totalAmount || 0);
    case 'balanceQuantity': return Number(row.balanceQuantity || 0);
    default:                return '';
  }
}

function applySortAndRender(resetPage = true) {
  if (sortCol) {
    historyItems.sort((a, b) => {
      const va = getSortVal(a, sortCol);
      const vb = getSortVal(b, sortCol);
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      const cmp = String(va).localeCompare(String(vb), 'vi', { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }
  if (resetPage) currentPage = 1;
  renderTable();
}

// ─── Header & Rows ────────────────────────────────────────────────────────────
function getSortSVG(col) {
  if (sortCol !== col) {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 15l5 5 5-5"/><path d="M7 9l5-5 5 5"/></svg>`;
  }
  return sortDir === 'asc'
    ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"/></svg>`
    : `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>`;
}

function renderHeader() {
  const thead = document.getElementById("histThead");
  if (!thead) return;

  const visCols = columns.filter(c => c.visible);

  thead.innerHTML = `
    <tr>
      <th class="uwx-col-check">
        <input type="checkbox" id="chkAllHist" title="Chọn tất cả trang này">
      </th>
      ${visCols.map(col => `
        <th class="${col.sortable ? 'is-sortable' : ''} ${col.right ? 'uwx-th-right' : ''}" data-col="${col.key}">
          <span class="uwx-th-content">
            <span>${esc(col.label)}</span>
            ${col.sortable ? `<span class="uwx-sort-ind ${sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(col.key)}</span>` : ''}
          </span>
        </th>
      `).join('')}
      <th class="uwx-col-actions" style="width:78px; min-width:78px;">Chi tiết</th>
    </tr>
  `;

  thead.querySelectorAll("th.is-sortable").forEach(th => {
    th.addEventListener("click", () => {
      const col = th.dataset.col;
      if (sortCol === col) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      else { sortCol = col; sortDir = 'asc'; }
      renderHeader();
      applySortAndRender(false);
    });
  });

  document.getElementById("chkAllHist")?.addEventListener("change", (e) => {
    const checked = e.target.checked;
    document.querySelectorAll("#histTbody .row-chk").forEach(cb => {
      cb.checked = checked;
      cb.closest("tr")?.classList.toggle("is-selected", checked);
    });
  });
}

function renderTable() {
  const tbody = document.getElementById("histTbody");
  if (!tbody) return;

  const total = historyItems.length;
  const maxPage = Math.max(1, Math.ceil(total / pageSize));
  if (currentPage > maxPage) currentPage = maxPage;

  const start = (currentPage - 1) * pageSize;
  const items = historyItems.slice(start, start + pageSize);
  const visCols = columns.filter(c => c.visible);

  if (total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${visCols.length + 2}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <span class="uwx-empty-title">Chưa có giao dịch xuất nhập khẩu phù hợp</span>
            <span class="uwx-empty-sub">Thử điều chỉnh mặt hàng, khoảng thời gian hoặc từ khóa tìm kiếm</span>
          </div>
        </td>
      </tr>
    `;
    renderPagination();
    return;
  }

  tbody.innerHTML = items.map(row => {
    const isImport = row.shipmentType === 'Import';
    const dateStr  = row.date ? new Date(row.date).toLocaleDateString('vi-VN') : '—';
    const qtySign  = isImport
      ? `+${Number(row.quantity || 0).toLocaleString('vi-VN')}`
      : `−${Number(row.quantity || 0).toLocaleString('vi-VN')}`;
    const qtyColor = isImport ? 'var(--brand-primary)' : 'var(--amis-green)';

    const cells = visCols.map(col => {
      switch (col.key) {
        case 'date':
          return `<td style="white-space:nowrap; color:var(--text-secondary);">${dateStr}</td>`;
        case 'type':
          return `<td><span class="uwx-flow-badge ${isImport ? 'uwx-flow-in' : 'uwx-flow-out'}">${isImport ? 'Nhập khẩu' : 'Xuất khẩu'}</span></td>`;
        case 'sku':
          return `<td><span class="uwx-mono-text" style="font-weight:600; color:var(--text-main);">${esc(row.sku || '—')}</span></td>`;
        case 'productName':
          return `
            <td>
              <div class="uwx-primary-stack" title="${esc(row.productName || '')}">
                <span class="uwx-primary-title">${esc(row.productName || '—')}</span>
              </div>
            </td>
          `;
        case 'shipmentCode':
          return `<td><button type="button" class="uwx-code-btn" data-open-shp="${esc(row.shipmentId || '')}">${esc(row.shipmentCode || '—')}</button></td>`;
        case 'invoiceNumber':
          return `<td>${row.invoiceNumber ? `<span class="uwx-mono-text">${esc(row.invoiceNumber)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'declarationNumber':
          return `<td>${row.declarationNumber ? `<span class="uwx-mono-text">${esc(row.declarationNumber)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'partnerName':
          return `<td style="max-width:210px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${esc(row.partnerName || '')}">${row.partnerName ? esc(row.partnerName) : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'quantity':
          return `<td class="uwx-num-cell"><span style="font-weight:600; color:${qtyColor};">${qtySign}</span> <span style="font-family:var(--font-family); font-size:11.5px; color:var(--text-muted);">${esc(row.unit || 'kg')}</span></td>`;
        case 'unitPrice':
          return `<td class="uwx-num-cell" style="color:var(--text-secondary);">${fmtPriceCell(row.unitPrice, row.currency, 4)}</td>`;
        case 'totalAmount':
          return `<td class="uwx-num-cell"><strong>${fmtPriceCell(row.totalAmount, row.currency, 2)}</strong></td>`;
        case 'balanceQuantity':
          return `<td class="uwx-num-cell">${Number(row.balanceQuantity || 0).toLocaleString('vi-VN')} <span style="font-family:var(--font-family); font-size:11.5px; color:var(--text-muted);">${esc(row.unit || 'kg')}</span></td>`;
        case 'status': {
          const isDone = row.status === 'Completed' || row.status === 'Hoàn tất' || !row.status;
          const stText = STATUS_LABELS[row.status] || row.status || 'Hoàn thành';
          return `<td><span class="status-chip ${isDone ? 'chip-delivered' : 'chip-transit'}">${esc(stText)}</span></td>`;
        }
        default:
          return `<td></td>`;
      }
    }).join('');

    return `
      <tr>
        <td class="uwx-col-check">
          <input type="checkbox" class="row-chk" value="${esc(row.shipmentId || '')}">
        </td>
        ${cells}
        <td class="uwx-col-actions" style="width:78px; min-width:78px;">
          <div class="uwx-action-group">
            <button type="button" class="uwx-icon-btn" data-open-shp="${esc(row.shipmentId || '')}" title="Mở hồ sơ lô hàng">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll(".row-chk").forEach(chk => {
    chk.addEventListener("change", (e) => {
      e.target.closest("tr")?.classList.toggle("is-selected", e.target.checked);
    });
  });

  tbody.querySelectorAll("[data-open-shp]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const shpId = btn.getAttribute("data-open-shp");
      if (shpId) window.appNavigateTo?.('shipment-detail', shpId);
    });
  });

  renderPagination();
}

function renderPagination() {
  renderMisaPagination('histPaginationBar', {
    total: historyItems.length,
    page: currentPage,
    pageSize,
    storageKey: 'xnk_product_history_page_size',
    label: 'giao dịch',
    scrollTarget: '.uwx-table-scroll',
    onPageChange: (p) => { currentPage = p; renderTable(); },
    onPageSizeChange: (sz) => { pageSize = sz; currentPage = 1; renderTable(); }
  });
}

// ─── Column Picker, Events & Excel Export ─────────────────────────────────────
function openColPicker() {
  const list = document.getElementById("colCheckListHist");
  if (!list) return;
  list.innerHTML = columns.map((col, i) => `
    <label class="uwx-col-option">
      <input type="checkbox" data-idx="${i}" ${col.visible ? 'checked' : ''}>
      <span>${esc(col.label)}</span>
    </label>
  `).join('');
}

function exportHistoryExcel() {
  if (historyItems.length === 0) {
    showToast("Không có dữ liệu giao dịch để xuất", "warning");
    return;
  }

  const rows = historyItems.map((h, idx) => ({
    "STT": idx + 1,
    "Ngày giao dịch": h.date ? new Date(h.date).toLocaleDateString('vi-VN') : '',
    "Loại hình": h.shipmentType === 'Import' ? 'Nhập khẩu' : 'Xuất khẩu',
    "Mã SKU": h.sku || '',
    "Tên mặt hàng": h.productName || '',
    "Mã lô hàng": h.shipmentCode || '',
    "Số Invoice": h.invoiceNumber || '',
    "Số Tờ khai HQ": h.declarationNumber || '',
    "Đối tác": h.partnerName || '',
    "Số lượng": Number(h.quantity || 0),
    "ĐVT": h.unit || 'kg',
    "Đơn giá": Number(h.unitPrice || 0),
    "Tiền tệ": h.currency || 'USD',
    "Thành tiền": Number(h.totalAmount || 0),
    "Trạng thái": STATUS_LABELS[h.status] || h.status || 'Hoàn thành'
  }));

  if (typeof XLSX !== 'undefined') {
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "LichSuNhapXuat");
    XLSX.writeFile(wb, `Lich_Su_Nhap_Xuat_Soi_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast(`Đã xuất ${rows.length} giao dịch ra tệp Excel`, "success");
  }
}

function setupEvents() {
  // Segmented Flow Filter
  document.querySelectorAll("[data-hist-type]").forEach(btn => {
    btn.addEventListener("click", () => {
      selectedType = btn.getAttribute("data-hist-type") || '';
      document.querySelectorAll("[data-hist-type]").forEach(b => b.classList.toggle("active", b === btn));
      currentPage = 1;
      syncResetFilterBtn();
      loadHistoryData();
    });
  });

  document.getElementById("histProductSelect")?.addEventListener("change", (e) => {
    selectedProductId = e.target.value;
    currentPage = 1;
    syncResetFilterBtn();
    loadHistoryData();
  });

  const onDateChange = () => {
    dateFrom = document.getElementById("histDateFrom")?.value || '';
    dateTo   = document.getElementById("histDateTo")?.value || '';
    currentPage = 1;
    syncResetFilterBtn();
    loadHistoryData();
  };
  document.getElementById("histDateFrom")?.addEventListener("change", onDateChange);
  document.getElementById("histDateTo")?.addEventListener("change", onDateChange);

  document.getElementById("btnHistResetFilter")?.addEventListener("click", () => {
    selectedProductId = '';
    selectedType = '';
    searchQuery = '';
    dateFrom = '';
    dateTo = '';
    const pSel = document.getElementById("histProductSelect");
    const df = document.getElementById("histDateFrom");
    const dt = document.getElementById("histDateTo");
    const sInp = document.getElementById("histSearchInput");
    if (pSel) pSel.value = '';
    if (df) df.value = '';
    if (dt) dt.value = '';
    if (sInp) sInp.value = '';
    document.getElementById("btnClearHistSearch")?.classList.remove("visible");
    document.querySelectorAll("[data-hist-type]").forEach(b => b.classList.toggle("active", b.getAttribute("data-hist-type") === ''));
    currentPage = 1;
    syncResetFilterBtn();
    loadHistoryData();
  });

  // Instant Search
  let searchTimer = null;
  const searchInp = document.getElementById("histSearchInput");
  const clearBtn = document.getElementById("btnClearHistSearch");
  const syncClear = () => clearBtn?.classList.toggle("visible", Boolean(searchInp?.value.trim()));

  searchInp?.addEventListener("input", () => {
    syncClear();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = searchInp.value.trim();
      currentPage = 1;
      syncResetFilterBtn();
      loadHistoryData();
    }, 240);
  });

  clearBtn?.addEventListener("click", () => {
    if (searchInp) searchInp.value = '';
    syncClear();
    searchQuery = '';
    currentPage = 1;
    syncResetFilterBtn();
    loadHistoryData();
    searchInp?.focus();
  });

  document.getElementById("btnHistRefresh")?.addEventListener("click", async () => {
    await loadHistoryData();
    showToast("Đã làm mới dữ liệu lịch sử", "info");
  });

  document.getElementById("btnHistExportExcel")?.addEventListener("click", exportHistoryExcel);

  // Column Picker
  const btnCol  = document.getElementById("btnColPickerHist");
  const colDrop = document.getElementById("colDropdownHist");
  btnCol?.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = !colDrop?.classList.contains("open");
    colDrop?.classList.toggle("open", willOpen);
    if (willOpen) openColPicker();
  });

  const onOutsideClick = (e) => {
    if (!document.getElementById("colPickerWrapHist")?.contains(e.target)) {
      colDrop?.classList.remove("open");
    }
  };
  document.addEventListener("click", onOutsideClick);
  docClickCleanup = () => document.removeEventListener("click", onOutsideClick);

  document.getElementById("btnApplyColsHist")?.addEventListener("click", () => {
    document.querySelectorAll("#colCheckListHist input[type=checkbox]").forEach(cb => {
      columns[parseInt(cb.dataset.idx, 10)].visible = cb.checked;
    });
    saveColsState(columns);
    colDrop?.classList.remove("open");
    renderHeader();
    renderTable();
  });

  document.getElementById("btnResetColsHist")?.addEventListener("click", () => {
    columns = DEFAULT_COLS.map(c => ({ ...c }));
    saveColsState(columns);
    openColPicker();
  });
}

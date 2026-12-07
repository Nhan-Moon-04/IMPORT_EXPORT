/**
 * IMEX N — Lịch Sử Nhập / Xuất & Thẻ Kho Mặt Hàng (/product-history)
 * Canonical Master Data Workspace (.uwx-*) · Crisp Lucide Icons · Strict Accounting Constraints ·
 * Dual View (Transaction Ledger + SKU Summary Matrix) · Slide-Over Stock Card with Apache ECharts 5 · A4 Print.
 */
import { api, showToast, openDrawer } from "../../core/api.js";
import { getMisaPageSize, renderMisaPagination } from "../../core/pagination.js";

const EMPTY_GUID = '00000000-0000-0000-0000-000000000000';
const MIN_VISIBLE_COLS = 3;
const COL_STORAGE_KEY = 'xnk_prod_history_cols_v3';

// ─── Column Schema (Transaction Ledger View) ──────────────────────────────────
const DEFAULT_COLS = [
  { key: 'date',              label: 'Ngày GD',        visible: true,  sortable: true  },
  { key: 'type',              label: 'Loại hình',      visible: true,  sortable: true  },
  { key: 'sku',               label: 'Mã SKU',         visible: true,  sortable: true  },
  { key: 'productName',       label: 'Tên mặt hàng',   visible: true,  sortable: true  },
  { key: 'shipmentCode',      label: 'Mã lô hàng',     visible: true,  sortable: true  },
  { key: 'invoiceNumber',     label: 'Số Invoice',     visible: true,  sortable: false },
  { key: 'declarationNumber', label: 'Tờ khai HQ',     visible: true,  sortable: false },
  { key: 'partnerName',       label: 'Đối tác',        visible: true,  sortable: true  },
  { key: 'quantity',          label: 'Số lượng',       visible: true,  sortable: true, right: true },
  { key: 'unitPrice',         label: 'Đơn giá',        visible: true,  sortable: true, right: true },
  { key: 'totalAmount',       label: 'Thành tiền',     visible: true,  sortable: true, right: true },
  { key: 'computedBalance',   label: 'Tồn sau GD',     visible: true,  sortable: true, right: true },
  { key: 'status',            label: 'Trạng thái',     visible: true,  sortable: false },
];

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

function loadSavedCols() {
  try {
    const raw = localStorage.getItem(COL_STORAGE_KEY);
    if (!raw) return DEFAULT_COLS.map(c => ({ ...c }));
    const saved = JSON.parse(raw);
    const loaded = DEFAULT_COLS.map(c => ({
      ...c,
      visible: typeof saved[c.key] === 'boolean' ? saved[c.key] : c.visible
    }));
    if (loaded.filter(c => c.visible).length < MIN_VISIBLE_COLS) {
      return DEFAULT_COLS.map(c => ({ ...c }));
    }
    return loaded;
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

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function isValidGuid(id) {
  if (!id) return false;
  const s = String(id).trim().toLowerCase();
  return s.length >= 32 && s !== EMPTY_GUID;
}

function fmtPriceCell(val, currency = 'USD', decimals = 2) {
  const num = Number(val || 0);
  if (String(currency || 'USD').toUpperCase() === 'VND') {
    return `${Math.round(num).toLocaleString('vi-VN')} ₫`;
  }
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

function fmtDateVi(val) {
  if (!val) return '—';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function refreshIcons(root = document) {
  if (window.lucide?.createIcons) {
    window.lucide.createIcons({
      attrs: { 'stroke-width': 1.85 }
    });
  }
}

// ─── Module State ─────────────────────────────────────────────────────────────
let rawApiItems        = [];   // Raw items returned from API
let processedItems     = [];   // Filtered + balance-recomputed + anomaly-annotated items
let skuSummaryRows     = [];   // Aggregated per-SKU rows for Summary Matrix view
let productsList       = [];
let selectedProductId  = '';
let selectedType       = '';   // '' | 'Import' | 'Export'
let viewMode           = 'ledger'; // 'ledger' | 'sku'
let statusScope        = 'valid';  // 'valid' (exclude Cancelled) | 'completed' | 'active' | 'all'
let onlyAnomalies      = false;
let datePreset         = 'all';    // 'all' | '30d' | 'quarter' | 'year' | 'custom'
let searchQuery        = '';
let dateFrom           = '';
let dateTo             = '';
let currentPage        = 1;
let pageSize           = getMisaPageSize('xnk_product_history_page_size', 20);
let sortCol            = 'date';
let sortDir            = 'desc';
let selectedRowKeys    = new Set();
let columns            = loadSavedCols();
let pageCleanup        = null;
let drawerChartCleanup = null;

// ─── Constraint & Data Auditing Engine ────────────────────────────────────────
function auditRowAnomalies(row) {
  const issues = [];
  const isDone = row.status === 'Completed' || row.status === 'CustomsCleared';
  if (Number(row.computedBalance || 0) < 0 && row.status !== 'Cancelled') {
    issues.push({ code: 'neg_stock', severity: 'danger', text: 'Xuất vượt lượng nhập lũy kế (âm kho)' });
  }
  if (Number(row.quantity || 0) <= 0) {
    issues.push({ code: 'zero_qty', severity: 'warning', text: 'Số lượng bằng 0 hoặc chưa khai báo' });
  }
  if (Number(row.unitPrice || 0) <= 0) {
    issues.push({ code: 'zero_price', severity: 'warning', text: 'Chưa cập nhật đơn giá' });
  }
  if (isDone && !row.invoiceNumber) {
    issues.push({ code: 'no_inv', severity: 'warning', text: 'Lô đã thông quan/chốt sổ nhưng thiếu số Invoice' });
  }
  if (isDone && !row.declarationNumber) {
    issues.push({ code: 'no_decl', severity: 'warning', text: 'Lô đã thông quan/chốt sổ nhưng thiếu số Tờ khai HQ' });
  }
  if (!isValidGuid(row.shipmentId)) {
    issues.push({ code: 'orphan_shp', severity: 'info', text: 'Hóa đơn độc lập chưa gắn hồ sơ lô hàng' });
  }
  return issues;
}

function buildProcessedData() {
  // 1. Assign deterministic row keys & compute accurate running balance per SKU
  //    CONSTRAINT: Cancelled shipments NEVER add to or subtract from actual inventory balance!
  const withKeys = rawApiItems.map((item, idx) => ({
    ...item,
    _rowKey: `${item.shipmentId || 'no-shp'}_${item.productId || item.sku || 'no-sku'}_${idx}`
  }));

  // Group chronologically per SKU to compute true accounting balance
  const byProd = new Map();
  withKeys.forEach(item => {
    const key = String(item.productId || item.sku || '');
    if (!byProd.has(key)) byProd.set(key, []);
    byProd.get(key).push(item);
  });

  byProd.forEach(group => {
    group.sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      if (da !== db) return da - db;
      // Import before Export on same timestamp to avoid false negative balance on same-day back-to-back trade
      if (a.shipmentType !== b.shipmentType) return a.shipmentType === 'Import' ? -1 : 1;
      return 0;
    });
    let running = 0;
    group.forEach(item => {
      if (item.status !== 'Cancelled') {
        const q = Number(item.quantity || 0);
        running += item.shipmentType === 'Import' ? q : -q;
      }
      item.computedBalance = running;
      item._anomalies = auditRowAnomalies(item);
      item._hasWarning = item._anomalies.some(a => a.severity === 'danger' || a.severity === 'warning');
    });
  });

  // 2. Apply Status Scope Constraint
  let scoped = withKeys.filter(item => {
    if (statusScope === 'valid') return item.status !== 'Cancelled';
    if (statusScope === 'completed') return item.status === 'Completed';
    if (statusScope === 'active') return item.status !== 'Completed' && item.status !== 'Cancelled';
    return true; // 'all' includes Cancelled (rendered with strikethrough)
  });

  // 3. Apply Anomaly Filter if active
  const totalWarningCount = scoped.filter(x => x._hasWarning).length;
  if (onlyAnomalies) {
    scoped = scoped.filter(x => x._hasWarning);
  }

  // 4. Sort Ledger Rows
  scoped.sort((a, b) => {
    const va = getSortVal(a, sortCol);
    const vb = getSortVal(b, sortCol);
    if (typeof va === 'number' && typeof vb === 'number') {
      return sortDir === 'asc' ? va - vb : vb - va;
    }
    const cmp = String(va).localeCompare(String(vb), 'vi', { numeric: true });
    return sortDir === 'asc' ? cmp : -cmp;
  });

  processedItems = scoped;

  // 5. Build SKU Summary Matrix (for 'sku' view mode)
  const skuMap = new Map();
  scoped.forEach(r => {
    if (r.status === 'Cancelled') return;
    const key = String(r.productId || r.sku || 'unknown');
    let agg = skuMap.get(key);
    if (!agg) {
      agg = {
        productId: r.productId,
        sku: r.sku || '—',
        productName: r.productName || '—',
        unit: r.unit || 'kg',
        impCount: 0,
        expCount: 0,
        impQty: 0,
        expQty: 0,
        impValUsd: 0,
        expValUsd: 0,
        latestImpPrice: null,
        latestImpDate: 0,
        warningCount: 0
      };
      skuMap.set(key, agg);
    }
    const qty = Number(r.quantity || 0);
    const val = Number(r.totalAmount || 0);
    const dt = r.date ? new Date(r.date).getTime() : 0;
    if (r.shipmentType === 'Import') {
      agg.impCount += 1;
      agg.impQty += qty;
      agg.impValUsd += val;
      if (dt >= agg.latestImpDate && Number(r.unitPrice || 0) > 0) {
        agg.latestImpDate = dt;
        agg.latestImpPrice = Number(r.unitPrice);
      }
    } else {
      agg.expCount += 1;
      agg.expQty += qty;
      agg.expValUsd += val;
    }
    if (r._hasWarning) agg.warningCount += 1;
  });

  skuSummaryRows = Array.from(skuMap.values()).map(agg => {
    const avgImpPrice = agg.impQty > 0 ? agg.impValUsd / agg.impQty : null;
    const diffPct = (avgImpPrice && agg.latestImpPrice)
      ? ((agg.latestImpPrice - avgImpPrice) / avgImpPrice) * 100
      : null;
    return {
      ...agg,
      netQty: agg.impQty - agg.expQty,
      avgImpPrice,
      diffPct
    };
  }).sort((a, b) => b.impQty - a.impQty || a.sku.localeCompare(b.sku));

  // Prune stale selections
  const validKeySet = new Set(processedItems.map(x => x._rowKey));
  selectedRowKeys.forEach(k => {
    if (!validKeySet.has(k)) selectedRowKeys.delete(k);
  });

  return { totalWarningCount };
}

function getSortVal(row, col) {
  switch (col) {
    case 'date':            return row.date ? new Date(row.date).getTime() : 0;
    case 'type':            return row.shipmentType || '';
    case 'sku':             return (row.sku || '').toLowerCase();
    case 'productName':     return (row.productName || '').toLowerCase();
    case 'shipmentCode':    return (row.shipmentCode || '').toLowerCase();
    case 'partnerName':     return (row.partnerName || '').toLowerCase();
    case 'quantity':        return Number(row.quantity || 0);
    case 'unitPrice':       return Number(row.unitPrice || 0);
    case 'totalAmount':     return Number(row.totalAmount || 0);
    case 'computedBalance': return Number(row.computedBalance || 0);
    default:                return '';
  }
}

// ─── Entry Point ──────────────────────────────────────────────────────────────
export async function renderProductHistory(container, defaultProductId = null) {
  if (typeof pageCleanup === 'function') {
    pageCleanup();
    pageCleanup = null;
  }

  selectedProductId = defaultProductId ? String(defaultProductId) : '';
  selectedType = '';
  viewMode = 'ledger';
  statusScope = 'valid';
  onlyAnomalies = false;
  datePreset = 'all';
  searchQuery = '';
  dateFrom = '';
  dateTo = '';
  currentPage = 1;
  sortCol = 'date';
  sortDir = 'desc';
  selectedRowKeys.clear();

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- PRIMARY COMMAND & FILTER BAR -->
      <div class="uwx-toolbar">
        <div class="uwx-tb-left">
          <!-- View Mode Switcher: Ledger vs SKU Matrix -->
          <div class="uwx-seg" role="tablist" aria-label="Chế độ xem">
            <button type="button" class="uwx-seg-item active" data-view-mode="ledger">
              <i data-lucide="list" style="width:13px;height:13px;vertical-align:-2px;margin-right:4px;"></i>Sổ giao dịch
            </button>
            <button type="button" class="uwx-seg-item" data-view-mode="sku">
              <i data-lucide="layers" style="width:13px;height:13px;vertical-align:-2px;margin-right:4px;"></i>Tổng hợp SKU
            </button>
          </div>

          <div class="uwx-divider"></div>

          <!-- Flow Type Segmented Filter -->
          <div class="uwx-seg" role="group" aria-label="Lọc loại hình">
            <button type="button" class="uwx-seg-item active" data-hist-type="">Tất cả</button>
            <button type="button" class="uwx-seg-item" data-hist-type="Import">Nhập khẩu</button>
            <button type="button" class="uwx-seg-item" data-hist-type="Export">Xuất khẩu</button>
          </div>

          <!-- Searchable Product Combobox -->
          <div class="uwx-combo" id="histProdCombo">
            <button type="button" class="uwx-combo-trigger" id="histProdComboBtn" title="Chọn mặt hàng sợi để xem Thẻ kho">
              <i data-lucide="package" style="width:14px;height:14px;color:var(--text-muted);flex-shrink:0;"></i>
              <span class="uwx-combo-text is-placeholder" id="histProdComboLabel">Tất cả mặt hàng</span>
              <i data-lucide="chevron-down" style="width:13px;height:13px;color:var(--text-muted);flex-shrink:0;"></i>
            </button>
            <div class="uwx-combo-dropdown" id="histProdComboMenu">
              <div class="uwx-combo-search-box">
                <i data-lucide="search"></i>
                <input type="text" id="histProdComboSearch" placeholder="Tìm nhanh mã SKU hoặc tên sợi…" aria-label="Tìm nhanh mặt hàng sợi" autocomplete="off">
              </div>
              <div class="uwx-combo-list" id="histProdComboList"></div>
            </div>
          </div>

          <!-- Selection Chip -->
          <span id="histSelectionChip" class="uwx-sel-chip" style="display:none;">
            <span id="histSelectionText">1 đã chọn</span>
            <button type="button" id="btnClearHistSelection" title="Bỏ chọn tất cả" aria-label="Bỏ chọn">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </span>
        </div>

        <div class="uwx-tb-right">
          <!-- Instant Search -->
          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="histSearchInput" placeholder="Tìm SKU, mã lô, Invoice, tờ khai…" aria-label="Tìm kiếm lịch sử giao dịch" autocomplete="off">
            <button type="button" id="btnClearHistSearch" class="uwx-search-clear" title="Xóa từ khóa" aria-label="Xóa từ khóa tìm kiếm">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <!-- Export Excel (.xlsx) -->
          <button type="button" id="btnHistExportExcel" class="uwx-btn" title="Xuất dữ liệu ra tệp Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span id="btnHistExportLabel">Xuất Excel</span>
          </button>

          <!-- Print A4 Stock Card / Ledger -->
          <button type="button" id="btnHistPrint" class="uwx-btn uwx-btn-icon" title="In Sổ chi tiết / Thẻ kho A4" aria-label="In Sổ chi tiết hoặc Thẻ kho A4">
            <i data-lucide="printer"></i>
          </button>

          <!-- Refresh -->
          <button type="button" id="btnHistRefresh" class="uwx-btn uwx-btn-icon" title="Làm mới dữ liệu" aria-label="Làm mới lịch sử nhập xuất">
            <i data-lucide="refresh-cw"></i>
          </button>

          <!-- Column Picker -->
          <div class="uwx-col-wrap" id="colPickerWrapHist">
            <button type="button" id="btnColPickerHist" class="uwx-btn uwx-btn-icon" title="Tùy chỉnh cột hiển thị (tối thiểu 3 cột)" aria-label="Tùy chỉnh cột hiển thị">
              <i data-lucide="sliders-horizontal"></i>
            </button>
            <div class="uwx-col-popover" id="colDropdownHist">
              <div class="uwx-col-head">Cột hiển thị (tối thiểu 3)</div>
              <div class="uwx-col-list" id="colCheckListHist"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="btnResetColsHist">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="btnApplyColsHist">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- COMPACT ACCOUNTING CONSTRAINT & DATE FILTER SUBBAR -->
      <div class="uwx-subbar">
        <div class="uwx-subbar-left">
          <div class="uwx-date-range" id="histDateRangeBox" title="Ràng buộc: Từ ngày phải nhỏ hơn hoặc bằng Đến ngày">
            <i data-lucide="calendar"></i>
            <input type="date" id="histDateFrom" class="uwx-date-input" aria-label="Từ ngày">
            <i data-lucide="arrow-right" style="width:12px;height:12px;"></i>
            <input type="date" id="histDateTo" class="uwx-date-input" aria-label="Đến ngày">
          </div>

          <button type="button" class="uwx-preset-chip active" data-preset="all">Toàn thời gian</button>
          <button type="button" class="uwx-preset-chip" data-preset="30d">30 ngày qua</button>
          <button type="button" class="uwx-preset-chip" data-preset="quarter">Quý này</button>
          <button type="button" class="uwx-preset-chip" data-preset="year">Năm nay</button>

          <button type="button" id="btnHistResetFilter" class="uwx-btn uwx-btn-xs uwx-btn-danger" style="display:none;">
            <i data-lucide="rotate-ccw" style="width:12px;height:12px;"></i>
            <span>Đặt lại lọc</span>
          </button>
        </div>

        <div class="uwx-subbar-right">
          <!-- Accounting Scope Constraint -->
          <select id="histStatusScope" class="uwx-select" aria-label="Phạm vi trạng thái hạch toán" title="Ràng buộc trạng thái hạch toán lô hàng">
            <option value="valid">Hạch toán chuẩn (Trừ lô Đã hủy)</option>
            <option value="completed">Chỉ lô Đã chốt sổ (Completed)</option>
            <option value="active">Chỉ lô Đang vận hành</option>
            <option value="all">Hiển thị cả lô Đã hủy</option>
          </select>

          <!-- Anomaly Audit Filter Chip -->
          <button type="button" id="btnHistAnomalyFilter" class="uwx-preset-chip" style="display:none;" title="Chỉ hiển thị các dòng có cảnh báo thiếu chứng từ, thiếu giá hoặc âm kho">
            <i data-lucide="alert-triangle" style="width:12px;height:12px;color:var(--amis-orange);"></i>
            <span id="histAnomalyCountText">0 cần kiểm tra</span>
          </button>
        </div>
      </div>

      <!-- FULL-HEIGHT DATA TABLE -->
      <div class="uwx-table-scroll">
        <table class="uwx-table" id="histTable">
          <thead id="histThead"></thead>
          <tbody id="histTbody">
            <tr>
              <td colspan="15" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">Đang tải sổ lịch sử nhập/xuất…</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- QUIET 1-LINE BOTTOM ACCOUNTING VERIFICATION BAR -->
      <div class="uwx-ledger-foot" id="histBottomSummaryBar">
        <div class="uwx-ledger-metrics" id="histBottomMetrics"></div>
        <span id="histScopeHint" style="font-size:11.5px; color:var(--text-muted);"></span>
      </div>

      <!-- PAGINATION BAR -->
      <div id="histPaginationBar"></div>
    </div>
  `;

  refreshIcons(container);
  setupEvents();
  renderHeader();
  await initData();
}

// ─── Data Initialization & Combobox ───────────────────────────────────────────
async function initData() {
  try {
    const prodRes = await api.get("/api/products?pageSize=300");
    productsList = prodRes?.data?.items || [];
    syncComboTriggerLabel();
    renderComboList('');
    syncResetFilterBtn();
    await loadHistoryData();
  } catch (e) {
    showToast("Lỗi khởi tạo danh mục sản phẩm: " + e.message, "error");
  }
}

function syncComboTriggerLabel() {
  const lbl = document.getElementById("histProdComboLabel");
  if (!lbl) return;
  if (!selectedProductId) {
    lbl.textContent = `Tất cả mặt hàng (${productsList.length})`;
    lbl.classList.add("is-placeholder");
    return;
  }
  const found = productsList.find(p => String(p.id) === String(selectedProductId));
  if (found) {
    lbl.textContent = `${found.sku} — ${found.name}`;
    lbl.classList.remove("is-placeholder");
  } else {
    lbl.textContent = "Mặt hàng đang chọn";
    lbl.classList.remove("is-placeholder");
  }
}

function renderComboList(keyword = '') {
  const listEl = document.getElementById("histProdComboList");
  if (!listEl) return;
  const q = keyword.trim().toLowerCase();
  const matched = productsList.filter(p =>
    !q ||
    (p.sku || '').toLowerCase().includes(q) ||
    (p.name || '').toLowerCase().includes(q) ||
    (p.hsCode || '').toLowerCase().includes(q)
  );

  let html = `
    <button type="button" class="uwx-combo-item ${!selectedProductId ? 'is-active' : ''}" data-combo-val="">
      <span class="uwx-combo-name" style="font-weight:600; color:var(--text-main);">Tất cả mặt hàng (${productsList.length})</span>
    </button>
  `;

  if (matched.length === 0) {
    html += `<div class="uwx-combo-empty">Không tìm thấy mã sợi phù hợp</div>`;
  } else {
    html += matched.map(p => {
      const isAct = String(p.id) === String(selectedProductId);
      return `
        <button type="button" class="uwx-combo-item ${isAct ? 'is-active' : ''}" data-combo-val="${esc(p.id)}">
          <span class="uwx-combo-sku">${esc(p.sku)}</span>
          <span class="uwx-combo-name" title="${esc(p.name)}">${esc(p.name)}</span>
        </button>
      `;
    }).join('');
  }

  listEl.innerHTML = html;
  listEl.querySelectorAll("[data-combo-val]").forEach(btn => {
    btn.addEventListener("click", () => {
      selectedProductId = btn.getAttribute("data-combo-val") || '';
      document.getElementById("histProdCombo")?.classList.remove("open");
      syncComboTriggerLabel();
      currentPage = 1;
      syncResetFilterBtn();
      loadHistoryData();
    });
  });
}

// ─── Strict Date Range Constraint Validation ──────────────────────────────────
function validateAndSyncDateRange() {
  const dfEl = document.getElementById("histDateFrom");
  const dtEl = document.getElementById("histDateTo");
  const boxEl = document.getElementById("histDateRangeBox");
  const fVal = dfEl?.value || '';
  const tVal = dtEl?.value || '';

  // Enforce native picker min/max constraints
  if (dfEl) dfEl.max = tVal || '';
  if (dtEl) dtEl.min = fVal || '';

  if (fVal && tVal && new Date(fVal) > new Date(tVal)) {
    boxEl?.classList.add("is-invalid");
    showToast("Ràng buộc thời gian: 'Từ ngày' không được lớn hơn 'Đến ngày'", "warning");
    return false;
  }

  boxEl?.classList.remove("is-invalid");
  dateFrom = fVal;
  dateTo = tVal;
  return true;
}

function applyDatePreset(preset) {
  datePreset = preset;
  const now = new Date();
  const fmtIso = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  if (preset === 'all') {
    dateFrom = '';
    dateTo = '';
  } else if (preset === '30d') {
    const start = new Date(now);
    start.setDate(start.getDate() - 30);
    dateFrom = fmtIso(start);
    dateTo = fmtIso(now);
  } else if (preset === 'quarter') {
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
    dateFrom = fmtIso(new Date(now.getFullYear(), qStartMonth, 1));
    dateTo = fmtIso(now);
  } else if (preset === 'year') {
    dateFrom = `${now.getFullYear()}-01-01`;
    dateTo = fmtIso(now);
  }

  const dfEl = document.getElementById("histDateFrom");
  const dtEl = document.getElementById("histDateTo");
  if (dfEl) { dfEl.value = dateFrom; dfEl.max = dateTo || ''; }
  if (dtEl) { dtEl.value = dateTo; dtEl.min = dateFrom || ''; }
  document.getElementById("histDateRangeBox")?.classList.remove("is-invalid");

  document.querySelectorAll("[data-preset]").forEach(btn => {
    btn.classList.toggle("active", btn.getAttribute("data-preset") === preset);
  });
}

function syncResetFilterBtn() {
  const hasFilter = Boolean(
    selectedProductId ||
    selectedType ||
    dateFrom ||
    dateTo ||
    searchQuery ||
    statusScope !== 'valid' ||
    onlyAnomalies
  );
  const btn = document.getElementById("btnHistResetFilter");
  if (btn) btn.style.display = hasFilter ? 'inline-flex' : 'none';
}

// ─── API Fetch & Render Pipeline ──────────────────────────────────────────────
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
    rawApiItems = res?.data?.items || [];

    recomputeAndRender(true);
  } catch {
    tbody.innerHTML = `
      <tr>
        <td colspan="15" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <span class="uwx-empty-title" style="color:var(--amis-red);">Không thể tải dữ liệu lịch sử</span>
            <span class="uwx-empty-sub">Vui lòng kiểm tra kết nối máy chủ và nhấn nút Làm mới</span>
          </div>
        </td>
      </tr>
    `;
  }
}

function recomputeAndRender(resetPage = false) {
  const { totalWarningCount } = buildProcessedData();
  if (resetPage) currentPage = 1;

  // Update Anomaly Filter Chip
  const anomBtn = document.getElementById("btnHistAnomalyFilter");
  const anomTxt = document.getElementById("histAnomalyCountText");
  if (anomBtn && anomTxt) {
    if (totalWarningCount > 0 || onlyAnomalies) {
      anomBtn.style.display = 'inline-flex';
      anomBtn.classList.toggle("active", onlyAnomalies);
      anomTxt.textContent = `${totalWarningCount} cần kiểm tra`;
    } else {
      anomBtn.style.display = 'none';
    }
  }

  // Toggle Column Picker availability (applies to Ledger view)
  const colWrap = document.getElementById("colPickerWrapHist");
  if (colWrap) colWrap.style.display = viewMode === 'ledger' ? 'block' : 'none';

  renderHeader();
  renderTable();
  updateSelectionAndFooterUI();
}

// ─── Header Rendering ─────────────────────────────────────────────────────────
function getSortSVG(col) {
  if (sortCol !== col) {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`;
  }
  return sortDir === 'asc'
    ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>`
    : `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
}

function renderHeader() {
  const thead = document.getElementById("histThead");
  if (!thead) return;

  if (viewMode === 'sku') {
    thead.innerHTML = `
      <tr>
        <th style="width:48px; text-align:center;">#</th>
        <th>Mã SKU</th>
        <th>Tên mặt hàng sợi</th>
        <th class="uwx-th-right">Số lần GD</th>
        <th class="uwx-th-right">Tổng lượng nhập</th>
        <th class="uwx-th-right">Tổng lượng xuất</th>
        <th class="uwx-th-right">Tồn chênh lệch</th>
        <th class="uwx-th-right">Giá nhập BQ</th>
        <th class="uwx-th-right">Giá nhập gần nhất</th>
        <th>Kiểm tra dữ liệu</th>
        <th class="uwx-col-actions" style="width:92px; min-width:92px;">Thẻ kho</th>
      </tr>
    `;
    return;
  }

  const visCols = columns.filter(c => c.visible);

  thead.innerHTML = `
    <tr>
      <th class="uwx-col-check">
        <input type="checkbox" id="chkAllHist" title="Chọn tất cả trang hiện tại">
      </th>
      ${visCols.map(col => `
        <th class="${col.sortable ? 'is-sortable' : ''} ${col.right ? 'uwx-th-right' : ''}" data-col="${col.key}">
          <span class="uwx-th-content">
            <span>${esc(col.label)}</span>
            ${col.sortable ? `<span class="uwx-sort-ind ${sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(col.key)}</span>` : ''}
          </span>
        </th>
      `).join('')}
      <th class="uwx-col-actions" style="width:94px; min-width:94px;">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll("th.is-sortable").forEach(th => {
    th.addEventListener("click", () => {
      const col = th.dataset.col;
      if (sortCol === col) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      else { sortCol = col; sortDir = 'asc'; }
      recomputeAndRender(false);
    });
  });

  document.getElementById("chkAllHist")?.addEventListener("change", (e) => {
    const pageItems = getCurrentLedgerPageItems();
    if (e.target.checked) {
      pageItems.forEach(r => selectedRowKeys.add(r._rowKey));
    } else {
      pageItems.forEach(r => selectedRowKeys.delete(r._rowKey));
    }
    renderTable();
    updateSelectionAndFooterUI();
  });
}

function getCurrentLedgerPageItems() {
  const start = (currentPage - 1) * pageSize;
  return processedItems.slice(start, start + pageSize);
}

// ─── Table Body Rendering (Ledger View & SKU Summary Matrix View) ─────────────
function renderTable() {
  const tbody = document.getElementById("histTbody");
  if (!tbody) return;

  if (viewMode === 'sku') {
    renderSkuMatrixBody(tbody);
    return;
  }

  const total = processedItems.length;
  const maxPage = Math.max(1, Math.ceil(total / pageSize));
  if (currentPage > maxPage) currentPage = maxPage;

  const items = getCurrentLedgerPageItems();
  const visCols = columns.filter(c => c.visible);

  if (total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${visCols.length + 2}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="inbox" style="width:28px;height:28px;opacity:0.45;"></i>
            <span class="uwx-empty-title">Không có giao dịch xuất nhập khẩu phù hợp</span>
            <span class="uwx-empty-sub">Thử điều chỉnh mặt hàng, khoảng thời gian hoặc chế độ lọc</span>
          </div>
        </td>
      </tr>
    `;
    refreshIcons(tbody);
    renderPagination(0);
    return;
  }

  tbody.innerHTML = items.map(row => {
    const isImport = row.shipmentType === 'Import';
    const isCancelled = row.status === 'Cancelled';
    const isSelected = selectedRowKeys.has(row._rowKey);
    const hasValidShipment = isValidGuid(row.shipmentId);
    const isDone = row.status === 'Completed' || row.status === 'CustomsCleared';

    const qtySign = isImport
      ? `+${Number(row.quantity || 0).toLocaleString('vi-VN')}`
      : `−${Number(row.quantity || 0).toLocaleString('vi-VN')}`;
    const qtyColor = isImport ? 'var(--brand-primary)' : 'var(--amis-green)';
    const balVal = Number(row.computedBalance || 0);

    const cells = visCols.map(col => {
      switch (col.key) {
        case 'date':
          return `<td style="white-space:nowrap; color:var(--text-secondary);">${fmtDateVi(row.date)}</td>`;

        case 'type':
          return `<td><span class="uwx-flow-badge ${isImport ? 'uwx-flow-in' : 'uwx-flow-out'}">${isImport ? 'Nhập khẩu' : 'Xuất khẩu'}</span></td>`;

        case 'sku':
          return `<td><button type="button" class="uwx-code-btn hist-sku-btn" data-filter-prod="${esc(row.productId || '')}" title="Nhấn để lọc riêng Thẻ kho của mã ${esc(row.sku || '')}">${esc(row.sku || '—')}</button></td>`;

        case 'productName':
          return `
            <td>
              <div class="uwx-primary-clamp hist-prod-clamp" title="${esc(row.productName || '')}">${esc(row.productName || '—')}</div>
            </td>
          `;

        case 'shipmentCode':
          return hasValidShipment
            ? `<td><button type="button" class="uwx-code-btn" data-open-shp="${esc(row.shipmentId)}" title="Mở hồ sơ lô hàng ${esc(row.shipmentCode)}">${esc(row.shipmentCode || '—')}</button></td>`
            : `<td><span class="uwx-mono-text" style="color:var(--text-muted);" title="Giao dịch từ hóa đơn độc lập, chưa gắn lô hàng">HĐ độc lập</span></td>`;

        case 'invoiceNumber':
          if (row.invoiceNumber) {
            return `<td><span class="uwx-mono-text" title="${row.invoiceDate ? 'Ngày Invoice: ' + fmtDateVi(row.invoiceDate) : ''}">${esc(row.invoiceNumber)}</span></td>`;
          }
          return isDone
            ? `<td><span class="uwx-warn-inline" title="Lô đã hoàn tất/thông quan nhưng chưa ghi nhận số Invoice"><i data-lucide="alert-circle"></i>Thiếu số</span></td>`
            : `<td><span class="uwx-muted-dash">—</span></td>`;

        case 'declarationNumber':
          if (row.declarationNumber) {
            return `<td><span class="uwx-mono-text">${esc(row.declarationNumber)}</span></td>`;
          }
          return isDone
            ? `<td><span class="uwx-warn-inline" title="Lô đã hoàn tất/thông quan nhưng chưa ghi nhận số Tờ khai HQ"><i data-lucide="alert-circle"></i>Thiếu TKHQ</span></td>`
            : `<td><span class="uwx-muted-dash">—</span></td>`;

        case 'partnerName':
          return `<td class="hist-partner-cell" title="${esc(row.partnerName || '')}${row.partnerCountry ? ' (' + esc(row.partnerCountry) + ')' : ''}">${row.partnerName ? esc(row.partnerName) : '<span class="uwx-muted-dash">—</span>'}</td>`;

        case 'quantity':
          if (Number(row.quantity || 0) <= 0) {
            return `<td class="uwx-num-cell"><span class="uwx-warn-inline" title="Số lượng chưa khai báo"><i data-lucide="alert-circle"></i>0 ${esc(row.unit || 'kg')}</span></td>`;
          }
          return `<td class="uwx-num-cell"><span style="font-weight:600; color:${qtyColor};">${qtySign}</span> <span style="font-family:var(--font-family); font-size:11.5px; color:var(--text-muted);">${esc(row.unit || 'kg')}</span></td>`;

        case 'unitPrice':
          if (Number(row.unitPrice || 0) <= 0) {
            return `<td class="uwx-num-cell"><span class="uwx-warn-inline" title="Chưa cập nhật đơn giá"><i data-lucide="alert-circle"></i>Chưa có giá</span></td>`;
          }
          return `<td class="uwx-num-cell" style="color:var(--text-secondary);">${fmtPriceCell(row.unitPrice, row.currency, 4)}</td>`;

        case 'totalAmount':
          return `<td class="uwx-num-cell"><strong>${fmtPriceCell(row.totalAmount, row.currency, 2)}</strong></td>`;

        case 'computedBalance':
          if (balVal < 0 && !isCancelled) {
            return `<td class="uwx-num-cell"><span class="uwx-warn-inline is-danger" title="Cảnh báo: Xuất vượt quá lượng nhập lũy kế tính đến thời điểm này"><i data-lucide="alert-triangle"></i>${balVal.toLocaleString('vi-VN')} ${esc(row.unit || 'kg')}</span></td>`;
          }
          return `<td class="uwx-num-cell"><span style="font-weight:600;">${balVal.toLocaleString('vi-VN')}</span> <span style="font-family:var(--font-family); font-size:11.5px; color:var(--text-muted);">${esc(row.unit || 'kg')}</span></td>`;

        case 'status': {
          const chipCls = isCancelled ? 'chip-cancelled'
            : (row.status === 'Completed' ? 'chip-delivered' : 'chip-transit');
          const stText = STATUS_LABELS[row.status] || row.status || 'Hoàn thành';
          return `<td><span class="status-chip ${chipCls}">${esc(stText)}</span></td>`;
        }

        default:
          return `<td></td>`;
      }
    }).join('');

    const isFilteredToThisSku = selectedProductId && String(row.productId) === String(selectedProductId);

    return `
      <tr data-row-key="${esc(row._rowKey)}" class="${isSelected ? 'is-selected' : ''} ${isCancelled ? 'uwx-row-cancelled' : ''}">
        <td class="uwx-col-check">
          <input type="checkbox" class="row-chk" value="${esc(row._rowKey)}" aria-label="Chọn dòng giao dịch ${esc(row.sku || '')}" ${isSelected ? 'checked' : ''}>
        </td>
        ${cells}
        <td class="uwx-col-actions" style="width:94px; min-width:94px;">
          <div class="uwx-action-group">
            <button type="button" class="uwx-icon-btn" data-inspect-key="${esc(row._rowKey)}" title="Xem chi tiết giao dịch & Thẻ kho ECharts" aria-label="Xem Thẻ kho ${esc(row.sku || '')}">
              <i data-lucide="eye"></i>
            </button>
            <button type="button" class="uwx-icon-btn" data-filter-prod="${esc(row.productId || '')}" title="${isFilteredToThisSku ? 'Đang lọc mã này (Nhấn để bỏ lọc)' : 'Lọc riêng Thẻ kho của mã SKU này'}" aria-label="Lọc theo mã ${esc(row.sku || '')}" style="${isFilteredToThisSku ? 'color:var(--brand-primary);background:var(--amis-blue-light);' : ''}">
              <i data-lucide="filter"></i>
            </button>
            <button type="button" class="uwx-icon-btn" data-open-shp="${hasValidShipment ? esc(row.shipmentId) : ''}" ${!hasValidShipment ? 'disabled' : ''} title="${hasValidShipment ? 'Mở hồ sơ lô hàng ' + esc(row.shipmentCode) : 'Hóa đơn độc lập, chưa gắn hồ sơ lô hàng'}" aria-label="Mở hồ sơ lô hàng ${esc(row.shipmentCode || '')}">
              <i data-lucide="external-link"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  refreshIcons(tbody);
  syncCheckAllBox();
  renderPagination(total);

  // Bind Row Events
  tbody.querySelectorAll("tr[data-row-key]").forEach(tr => {
    tr.addEventListener("dblclick", (e) => {
      if (e.target.closest("button") || e.target.type === 'checkbox') return;
      openStockCardDrawer(tr.getAttribute("data-row-key"));
    });
  });

  tbody.querySelectorAll(".row-chk").forEach(chk => {
    chk.addEventListener("change", (e) => {
      e.stopPropagation();
      const k = chk.value;
      if (chk.checked) selectedRowKeys.add(k);
      else selectedRowKeys.delete(k);
      chk.closest("tr")?.classList.toggle("is-selected", chk.checked);
      syncCheckAllBox();
      updateSelectionAndFooterUI();
    });
  });

  tbody.querySelectorAll("[data-inspect-key]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openStockCardDrawer(btn.getAttribute("data-inspect-key"));
    });
  });

  tbody.querySelectorAll("[data-filter-prod]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const pid = btn.getAttribute("data-filter-prod") || '';
      if (!pid) return;
      selectedProductId = String(selectedProductId) === String(pid) ? '' : pid;
      syncComboTriggerLabel();
      currentPage = 1;
      syncResetFilterBtn();
      loadHistoryData();
    });
  });

  tbody.querySelectorAll("[data-open-shp]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const shpId = btn.getAttribute("data-open-shp");
      if (!isValidGuid(shpId)) {
        showToast("Giao dịch thuộc hóa đơn độc lập, chưa gắn hồ sơ lô hàng", "info");
        return;
      }
      window.appNavigateTo?.('shipment-detail', shpId);
    });
  });
}

// ─── View Mode 2: SKU Summary Matrix Body ─────────────────────────────────────
function renderSkuMatrixBody(tbody) {
  const total = skuSummaryRows.length;
  const maxPage = Math.max(1, Math.ceil(total / pageSize));
  if (currentPage > maxPage) currentPage = maxPage;

  const start = (currentPage - 1) * pageSize;
  const items = skuSummaryRows.slice(start, start + pageSize);

  if (total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="11" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="layers" style="width:28px;height:28px;opacity:0.45;"></i>
            <span class="uwx-empty-title">Không có dữ liệu tổng hợp theo SKU</span>
            <span class="uwx-empty-sub">Thử điều chỉnh bộ lọc thời gian hoặc loại hình</span>
          </div>
        </td>
      </tr>
    `;
    refreshIcons(tbody);
    renderPagination(0, 'mã SKU');
    return;
  }

  tbody.innerHTML = items.map((s, idx) => {
    const isNeg = s.netQty < 0;
    const diffBadge = s.diffPct !== null && Math.abs(s.diffPct) >= 0.5
      ? `<span style="font-size:11px; margin-left:4px; color:${s.diffPct > 0 ? 'var(--amis-orange)' : 'var(--amis-green)'};">(${s.diffPct > 0 ? '+' : ''}${s.diffPct.toFixed(1)}%)</span>`
      : '';

    return `
      <tr data-sku-pid="${esc(s.productId || '')}">
        <td style="text-align:center; color:var(--text-muted); font-family:var(--font-mono); font-size:12px;">${start + idx + 1}</td>
        <td><button type="button" class="uwx-code-btn" data-drill-pid="${esc(s.productId || '')}">${esc(s.sku)}</button></td>
        <td>
          <div class="uwx-primary-clamp" title="${esc(s.productName)}">${esc(s.productName)}</div>
        </td>
        <td class="uwx-num-cell" style="color:var(--text-secondary);">${s.impCount} nhập · ${s.expCount} xuất</td>
        <td class="uwx-num-cell"><strong style="color:var(--brand-primary);">+${s.impQty.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}</strong> <span style="font-size:11.5px;color:var(--text-muted);">${esc(s.unit)}</span></td>
        <td class="uwx-num-cell"><strong style="color:var(--amis-green);">−${s.expQty.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}</strong> <span style="font-size:11.5px;color:var(--text-muted);">${esc(s.unit)}</span></td>
        <td class="uwx-num-cell">
          ${isNeg
            ? `<span class="uwx-warn-inline is-danger"><i data-lucide="alert-triangle"></i>${s.netQty.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} ${esc(s.unit)}</span>`
            : `<strong>${s.netQty.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}</strong> <span style="font-size:11.5px;color:var(--text-muted);">${esc(s.unit)}</span>`}
        </td>
        <td class="uwx-num-cell">${s.avgImpPrice !== null ? '$' + s.avgImpPrice.toFixed(4) : '<span class="uwx-muted-dash">—</span>'}</td>
        <td class="uwx-num-cell">${s.latestImpPrice !== null ? `<strong>$${s.latestImpPrice.toFixed(4)}</strong>${diffBadge}` : '<span class="uwx-muted-dash">—</span>'}</td>
        <td>
          ${s.warningCount > 0
            ? `<span class="uwx-warn-inline"><i data-lucide="alert-circle"></i>${s.warningCount} dòng cần rà soát</span>`
            : `<span class="status-chip chip-delivered">Khớp chứng từ</span>`}
        </td>
        <td class="uwx-col-actions" style="width:92px; min-width:92px;">
          <div class="uwx-action-group">
            <button type="button" class="uwx-icon-btn" data-card-pid="${esc(s.productId || '')}" title="Mở biểu đồ & Thẻ kho chi tiết">
              <i data-lucide="eye"></i>
            </button>
            <button type="button" class="uwx-icon-btn" data-drill-pid="${esc(s.productId || '')}" title="Chuyển sang Sổ giao dịch của mã SKU này">
              <i data-lucide="list-filter"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  refreshIcons(tbody);
  renderPagination(total, 'mã SKU');

  tbody.querySelectorAll("[data-drill-pid]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const pid = btn.getAttribute("data-drill-pid");
      if (!pid) return;
      selectedProductId = pid;
      viewMode = 'ledger';
      document.querySelectorAll("[data-view-mode]").forEach(b => b.classList.toggle("active", b.getAttribute("data-view-mode") === 'ledger'));
      syncComboTriggerLabel();
      currentPage = 1;
      syncResetFilterBtn();
      loadHistoryData();
    });
  });

  tbody.querySelectorAll("[data-card-pid]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const pid = btn.getAttribute("data-card-pid");
      const sampleRow = processedItems.find(x => String(x.productId) === String(pid));
      if (sampleRow) openStockCardDrawer(sampleRow._rowKey);
    });
  });
}

// ─── Selection & Quiet 1-Line Bottom Footer Sync ──────────────────────────────
function syncCheckAllBox() {
  const chk = document.getElementById("chkAllHist");
  if (!chk) return;
  const pageItems = getCurrentLedgerPageItems();
  chk.checked = pageItems.length > 0 && pageItems.every(r => selectedRowKeys.has(r._rowKey));
  chk.indeterminate = !chk.checked && pageItems.some(r => selectedRowKeys.has(r._rowKey));
}

function updateSelectionAndFooterUI() {
  const selCount = viewMode === 'ledger' ? selectedRowKeys.size : 0;
  const chip = document.getElementById("histSelectionChip");
  const chipTxt = document.getElementById("histSelectionText");
  const expBtn = document.getElementById("btnHistExportExcel");
  const expLbl = document.getElementById("btnHistExportLabel");
  const prtBtn = document.getElementById("btnHistPrint");

  if (chip && chipTxt) {
    chip.style.display = selCount > 0 ? 'inline-flex' : 'none';
    chipTxt.textContent = `${selCount} đã chọn`;
  }

  const activeDataLen = viewMode === 'sku' ? skuSummaryRows.length : processedItems.length;
  if (expBtn) expBtn.disabled = activeDataLen === 0;
  if (prtBtn) prtBtn.disabled = activeDataLen === 0;
  if (expLbl) {
    expLbl.textContent = selCount > 0 ? `Xuất Excel (${selCount})` : 'Xuất Excel';
  }

  // Quiet 1-line bottom accounting summary (shows selected sum if rows checked, else filtered sum)
  const metricsEl = document.getElementById("histBottomMetrics");
  const hintEl = document.getElementById("histScopeHint");
  if (!metricsEl) return;

  const baseRows = selCount > 0
    ? processedItems.filter(r => selectedRowKeys.has(r._rowKey) && r.status !== 'Cancelled')
    : processedItems.filter(r => r.status !== 'Cancelled');

  let impKg = 0, expKg = 0, impUsd = 0, expUsd = 0;
  baseRows.forEach(r => {
    const q = Number(r.quantity || 0);
    const v = Number(r.totalAmount || 0);
    if (r.shipmentType === 'Import') { impKg += q; impUsd += v; }
    else { expKg += q; expUsd += v; }
  });
  const netKg = impKg - expKg;

  metricsEl.innerHTML = `
    <span style="font-weight:600; color:var(--text-secondary);">${selCount > 0 ? `Tổng ${selCount} dòng đang chọn:` : 'Tổng kết theo bộ lọc:'}</span>
    <span class="uwx-ledger-metric is-in">Nhập: <strong>+${impKg.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} kg</strong> (${fmtPriceCell(impUsd, 'USD', 2)})</span>
    <span class="uwx-ledger-metric is-out">Xuất: <strong>−${expKg.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} kg</strong> (${fmtPriceCell(expUsd, 'USD', 2)})</span>
    <span class="uwx-ledger-metric">Chênh lệch: <strong style="color:${netKg < 0 ? 'var(--amis-red)' : 'var(--text-main)'};">${netKg.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} kg</strong></span>
  `;

  if (hintEl) {
    hintEl.textContent = statusScope === 'valid'
      ? 'Đã loại trừ các lô Đã hủy khỏi số dư tồn'
      : statusScope === 'completed'
      ? 'Chỉ tính các lô Đã chốt sổ'
      : '';
  }
}

function renderPagination(totalCount, unitLabel = 'giao dịch') {
  renderMisaPagination('histPaginationBar', {
    total: totalCount,
    page: currentPage,
    pageSize,
    storageKey: 'xnk_product_history_page_size',
    label: unitLabel,
    scrollTarget: '.uwx-table-scroll',
    onPageChange: (p) => { currentPage = p; renderTable(); },
    onPageSizeChange: (sz) => { pageSize = sz; currentPage = 1; renderTable(); }
  });
}

// ─── Slide-Over Stock Card & Apache ECharts 5 Drawer ──────────────────────────
async function openStockCardDrawer(rowKey) {
  if (typeof drawerChartCleanup === 'function') {
    drawerChartCleanup();
    drawerChartCleanup = null;
  }

  const row = processedItems.find(x => x._rowKey === rowKey);
  if (!row) return;

  const hasValidShp = isValidGuid(row.shipmentId);
  const titleHtml = `<span class="sdw-badge">Thẻ kho &amp; Chứng từ</span><span><strong style="font-family:var(--font-mono);">${esc(row.sku || '—')}</strong> — ${esc(row.productName || '')}</span>`;

  // Collect all valid chronological rows of this SKU from rawApiItems (or fetch full SKU history if available)
  let skuSeriesRows = rawApiItems.filter(x => String(x.productId || x.sku) === String(row.productId || row.sku) && x.status !== 'Cancelled');
  if (isValidGuid(row.productId)) {
    try {
      const fullRes = await api.get(`/api/products/${row.productId}/history`);
      if (fullRes?.data?.history?.length) {
        skuSeriesRows = fullRes.data.history.filter(x => x.status !== 'Cancelled');
      }
    } catch {}
  }

  // Compute chronological running stock for this SKU
  const chron = [...skuSeriesRows].sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
  let bal = 0;
  const chartPoints = chron.map(pt => {
    const q = Number(pt.quantity || 0);
    bal += pt.shipmentType === 'Import' ? q : -q;
    return {
      ...pt,
      label: `${fmtDateVi(pt.date)} (${pt.shipmentCode || 'HĐ'})`,
      unitPriceNum: Number(pt.unitPrice || 0),
      balanceAfter: bal
    };
  });

  const hasInv = Boolean(row.invoiceNumber);
  const hasDecl = Boolean(row.declarationNumber);
  const hasPrice = Number(row.unitPrice || 0) > 0;
  const stockOk = Number(row.computedBalance || 0) >= 0;

  const bodyHtml = `
    <div class="sdw-form">
      <!-- 1. Data Integrity & Constraint Audit Strip -->
      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">Kiểm tra ràng buộc chứng từ &amp; Hạch toán</span>
          <span class="sdw-section-sub">Đối chiếu tự động trên dòng giao dịch đang chọn</span>
        </div>
        <div class="uwx-check-list" style="margin-bottom:14px;">
          <span class="uwx-audit-tag ${hasValidShp ? 'is-ok' : 'is-missing'}">
            <i data-lucide="${hasValidShp ? 'check-circle-2' : 'info'}" style="width:13.5px;height:13.5px;"></i>
            <span>${hasValidShp ? `Lô hàng: ${esc(row.shipmentCode)}` : 'Hóa đơn độc lập (chưa gắn lô)'}</span>
          </span>
          <span class="uwx-audit-tag ${hasInv ? 'is-ok' : 'is-missing'}">
            <i data-lucide="${hasInv ? 'check-circle-2' : 'alert-circle'}" style="width:13.5px;height:13.5px;"></i>
            <span>${hasInv ? `Invoice: ${esc(row.invoiceNumber)}` : 'Thiếu số Commercial Invoice'}</span>
          </span>
          <span class="uwx-audit-tag ${hasDecl ? 'is-ok' : 'is-missing'}">
            <i data-lucide="${hasDecl ? 'check-circle-2' : 'alert-circle'}" style="width:13.5px;height:13.5px;"></i>
            <span>${hasDecl ? `Tờ khai: ${esc(row.declarationNumber)}` : 'Chưa có số Tờ khai HQ'}</span>
          </span>
          <span class="uwx-audit-tag ${hasPrice && stockOk ? 'is-ok' : 'is-missing'}">
            <i data-lucide="${hasPrice && stockOk ? 'check-circle-2' : 'alert-triangle'}" style="width:13.5px;height:13.5px;"></i>
            <span>${!hasPrice ? 'Chưa cập nhật đơn giá' : (stockOk ? 'Số dư tồn kho hợp lệ' : 'Cảnh báo xuất vượt tồn')}</span>
          </span>
        </div>

        <div class="uwx-detail-grid">
          <div class="uwx-kv">
            <span class="uwx-kv-label">Ngày giao dịch</span>
            <span class="uwx-kv-val">${fmtDateVi(row.date)}</span>
          </div>
          <div class="uwx-kv">
            <span class="uwx-kv-label">Loại hình</span>
            <span class="uwx-kv-val">${row.shipmentType === 'Import' ? 'Nhập khẩu' : 'Xuất khẩu'}</span>
          </div>
          <div class="uwx-kv">
            <span class="uwx-kv-label">Trạng thái lô</span>
            <span class="uwx-kv-val">${esc(STATUS_LABELS[row.status] || row.status || 'Hoàn thành')}</span>
          </div>
          <div class="uwx-kv">
            <span class="uwx-kv-label">Đối tác giao dịch</span>
            <span class="uwx-kv-val" title="${esc(row.partnerName || '')}">${esc(row.partnerName || '—')}${row.partnerCountry ? ` (${esc(row.partnerCountry)})` : ''}</span>
          </div>
          <div class="uwx-kv">
            <span class="uwx-kv-label">Số lượng &amp; Đơn giá</span>
            <span class="uwx-kv-val" style="font-family:var(--font-mono);">${Number(row.quantity || 0).toLocaleString('vi-VN')} ${esc(row.unit || 'kg')} × ${fmtPriceCell(row.unitPrice, row.currency, 4)}</span>
          </div>
          <div class="uwx-kv">
            <span class="uwx-kv-label">Thành tiền nguyên tệ</span>
            <span class="uwx-kv-val" style="font-family:var(--font-mono); color:var(--brand-primary);">${fmtPriceCell(row.totalAmount, row.currency, 2)}</span>
          </div>
        </div>
      </div>

      <!-- 2. Apache ECharts 5: Stock Balance & Unit Price Evolution -->
      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">Biến động Tồn lũy kế &amp; Đơn giá của mã ${esc(row.sku || '')}</span>
          <span class="sdw-section-sub">${chartPoints.length} lần phát sinh hợp lệ</span>
        </div>
        <div id="histDrawerEchart" style="width:100%; height:228px;"></div>
      </div>

      <!-- 3. Chronological Stock Card Table for this SKU -->
      <div class="sdw-section" style="padding:0; overflow:hidden;">
        <div style="padding:12px 16px; border-bottom:1px solid var(--border-color); display:flex; justify-content:space-between; align-items:center;">
          <span class="sdw-section-title">Thẻ kho đối chiếu theo thời gian (${esc(row.sku || '')})</span>
          <span class="sdw-section-sub">Tồn cuối: <strong style="font-family:var(--font-mono); color:var(--text-main);">${bal.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} ${esc(row.unit || 'kg')}</strong></span>
        </div>
        <div style="max-height:240px; overflow:auto;">
          <table class="uwx-table">
            <thead>
              <tr>
                <th>Ngày</th>
                <th>Loại</th>
                <th>Mã lô</th>
                <th>Invoice</th>
                <th class="uwx-th-right">Biến động</th>
                <th class="uwx-th-right">Đơn giá</th>
                <th class="uwx-th-right">Tồn sau GD</th>
              </tr>
            </thead>
            <tbody>
              ${[...chartPoints].reverse().map(pt => {
                const isImp = pt.shipmentType === 'Import';
                const isCur = pt.shipmentCode === row.shipmentCode && Number(pt.quantity) === Number(row.quantity);
                return `
                  <tr class="${isCur ? 'is-selected' : ''}">
                    <td style="white-space:nowrap;">${fmtDateVi(pt.date)}</td>
                    <td><span class="uwx-flow-badge ${isImp ? 'uwx-flow-in' : 'uwx-flow-out'}">${isImp ? 'Nhập' : 'Xuất'}</span></td>
                    <td><span class="uwx-mono-text" style="font-weight:600;">${esc(pt.shipmentCode || 'HĐ')}</span></td>
                    <td><span class="uwx-mono-text">${esc(pt.invoiceNumber || '—')}</span></td>
                    <td class="uwx-num-cell" style="color:${isImp ? 'var(--brand-primary)' : 'var(--amis-green)'}; font-weight:600;">${isImp ? '+' : '−'}${Number(pt.quantity || 0).toLocaleString('vi-VN')}</td>
                    <td class="uwx-num-cell">${fmtPriceCell(pt.unitPrice, pt.currency, 4)}</td>
                    <td class="uwx-num-cell"><strong style="color:${pt.balanceAfter < 0 ? 'var(--amis-red)' : 'var(--text-main)'};">${pt.balanceAfter.toLocaleString('vi-VN')}</strong></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const footerHtml = `
    <div style="display:flex; gap:8px; flex-wrap:wrap;">
      <button type="button" class="btn btn-default btn-sm" id="btnDrawerPrintSku">
        <i data-lucide="printer" style="width:13.5px;height:13.5px;"></i>
        <span>In Thẻ kho mã này</span>
      </button>
    </div>
    <div class="sdw-footer-right">
      <button type="button" class="btn btn-default" onclick="window.closeModal()">Đóng</button>
      ${hasValidShp ? `
        <button type="button" class="btn btn-primary" id="btnDrawerOpenShp">
          <i data-lucide="external-link" style="width:14px;height:14px;"></i>
          <span>Mở hồ sơ lô hàng</span>
        </button>
      ` : ''}
    </div>
  `;

  openDrawer(titleHtml, bodyHtml, footerHtml, '840px');
  refreshIcons(document.getElementById('modalContainer') || document);

  document.getElementById("btnDrawerOpenShp")?.addEventListener("click", () => {
    window.closeModal();
    window.appNavigateTo?.('shipment-detail', row.shipmentId);
  });

  document.getElementById("btnDrawerPrintSku")?.addEventListener("click", () => {
    printHistoryLedger(chartPoints, `THẺ KHO MẶT HÀNG: ${row.sku} — ${row.productName}`);
  });

  // Mount Apache ECharts 5 inside Drawer
  const chartEl = document.getElementById("histDrawerEchart");
  if (chartEl && window.echarts && chartPoints.length > 0) {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const chart = window.echarts.init(chartEl);
    chart.setOption({
      grid: { left: 54, right: 56, top: 54, bottom: 26 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(15, 23, 42, 0.94)',
        borderColor: 'rgba(148, 163, 184, 0.22)',
        textStyle: { color: '#f8fafc', fontSize: 12 }
      },
      legend: {
        top: 0,
        left: 0,
        itemWidth: 14,
        itemHeight: 8,
        textStyle: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 11.5 }
      },
      xAxis: {
        type: 'category',
        data: chartPoints.map(p => fmtDateVi(p.date)),
        axisLabel: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 11 },
        axisTick: { show: false }
      },
      yAxis: [
        {
          type: 'value',
          name: 'Tồn (kg)',
          nameTextStyle: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 11 },
          splitLine: { lineStyle: { color: isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.06)' } },
          axisLabel: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }
        },
        {
          type: 'value',
          name: 'Đơn giá ($)',
          nameTextStyle: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 11 },
          splitLine: { show: false },
          axisLabel: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 11, formatter: (v) => `$${v}` }
        }
      ],
      series: [
        {
          name: 'Tồn lũy kế (kg)',
          type: 'bar',
          barMaxWidth: 22,
          itemStyle: {
            borderRadius: [3, 3, 0, 0],
            color: (p) => p.value < 0
              ? (isDark ? '#fb7185' : '#be123c')
              : (isDark ? '#4fa3e3' : '#16528e')
          },
          data: chartPoints.map(p => p.balanceAfter)
        },
        {
          name: 'Đơn giá',
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.25,
          symbolSize: 6,
          lineStyle: { width: 2, color: isDark ? '#2dd4bf' : '#0f766e' },
          itemStyle: { color: isDark ? '#2dd4bf' : '#0f766e' },
          data: chartPoints.map(p => p.unitPriceNum)
        }
      ]
    });
    const resizeFn = () => chart.resize();
    window.addEventListener('resize', resizeFn);
    drawerChartCleanup = () => {
      window.removeEventListener('resize', resizeFn);
      chart.dispose();
    };
    window.registerRouteCleanup?.(() => {
      drawerChartCleanup?.();
      drawerChartCleanup = null;
    });
  }
}

// ─── Column Picker with Minimum 3-Column Constraint ───────────────────────────
function openColPicker() {
  const list = document.getElementById("colCheckListHist");
  if (!list) return;
  list.innerHTML = columns.map((col, i) => `
    <label class="uwx-col-option">
      <input type="checkbox" data-idx="${i}" ${col.visible ? 'checked' : ''}>
      <span>${esc(col.label)}</span>
    </label>
  `).join('');

  // Enforce at least MIN_VISIBLE_COLS checked live
  list.querySelectorAll("input[type=checkbox]").forEach(cb => {
    cb.addEventListener("change", () => {
      const checkedCount = list.querySelectorAll("input[type=checkbox]:checked").length;
      if (checkedCount < MIN_VISIBLE_COLS) {
        cb.checked = true;
        showToast(`Ràng buộc hiển thị: Cần giữ lại ít nhất ${MIN_VISIBLE_COLS} cột dữ liệu`, "warning");
      }
    });
  });
}

// ─── Excel (.xlsx) Export & A4 Accounting Print ───────────────────────────────
function exportHistoryExcel() {
  if (viewMode === 'sku') {
    if (!skuSummaryRows.length) {
      showToast("Không có dữ liệu tổng hợp SKU để xuất", "warning");
      return;
    }
    const rows = skuSummaryRows.map((s, idx) => ({
      "STT": idx + 1,
      "Mã SKU": s.sku,
      "Tên mặt hàng": s.productName,
      "ĐVT": s.unit,
      "Số lần nhập": s.impCount,
      "Số lần xuất": s.expCount,
      "Tổng lượng nhập": Number(s.impQty.toFixed(2)),
      "Tổng lượng xuất": Number(s.expQty.toFixed(2)),
      "Tồn chênh lệch": Number(s.netQty.toFixed(2)),
      "Đơn giá nhập BQ (USD)": s.avgImpPrice !== null ? Number(s.avgImpPrice.toFixed(4)) : '',
      "Đơn giá nhập gần nhất (USD)": s.latestImpPrice !== null ? Number(s.latestImpPrice.toFixed(4)) : ''
    }));
    if (typeof XLSX !== 'undefined') {
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "TongHopTonSKU");
      XLSX.writeFile(wb, `Tong_Hop_Nhap_Xuat_Ton_SKU_${new Date().toISOString().slice(0, 10)}.xlsx`);
      showToast(`Đã xuất bảng tổng hợp ${rows.length} mã SKU ra Excel`, "success");
    }
    return;
  }

  const targetRows = selectedRowKeys.size > 0
    ? processedItems.filter(r => selectedRowKeys.has(r._rowKey))
    : processedItems;

  if (!targetRows.length) {
    showToast("Không có dữ liệu giao dịch để xuất", "warning");
    return;
  }

  const rows = targetRows.map((h, idx) => ({
    "STT": idx + 1,
    "Ngày giao dịch": fmtDateVi(h.date),
    "Loại hình": h.shipmentType === 'Import' ? 'Nhập khẩu' : 'Xuất khẩu',
    "Mã SKU": h.sku || '',
    "Tên mặt hàng": h.productName || '',
    "Mã lô hàng": isValidGuid(h.shipmentId) ? (h.shipmentCode || '') : 'HĐ độc lập',
    "Số Invoice": h.invoiceNumber || '',
    "Số Tờ khai HQ": h.declarationNumber || '',
    "Đối tác": h.partnerName || '',
    "Số lượng": Number(h.quantity || 0),
    "ĐVT": h.unit || 'kg',
    "Đơn giá": Number(h.unitPrice || 0),
    "Tiền tệ": h.currency || 'USD',
    "Thành tiền": Number(h.totalAmount || 0),
    "Tồn sau GD": Number((h.computedBalance ?? h.balanceQuantity) || 0),
    "Trạng thái": STATUS_LABELS[h.status] || h.status || 'Hoàn thành'
  }));

  if (typeof XLSX !== 'undefined') {
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "SoGiaoDichXNK");
    XLSX.writeFile(wb, `So_Lich_Su_Nhap_Xuat_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast(`Đã xuất ${rows.length} dòng giao dịch ra tệp Excel`, "success");
  }
}

function printHistoryLedger(customRows = null, customTitle = null) {
  const rowsToPrint = customRows || (
    selectedRowKeys.size > 0
      ? processedItems.filter(r => selectedRowKeys.has(r._rowKey))
      : processedItems
  );

  if (!rowsToPrint.length) {
    showToast("Không có dữ liệu để in sổ", "warning");
    return;
  }

  const title = customTitle || (selectedProductId
    ? `THẺ KHO CHI TIẾT MẶT HÀNG (${document.getElementById("histProdComboLabel")?.textContent || ''})`
    : 'SỔ CHI TIẾT NHẬP XUẤT HÀNG HÓA SỢI');

  let sumImp = 0, sumExp = 0;
  rowsToPrint.forEach(r => {
    if (r.status === 'Cancelled') return;
    if (r.shipmentType === 'Import') sumImp += Number(r.quantity || 0);
    else sumExp += Number(r.quantity || 0);
  });

  const win = window.open('', '_blank', 'width=1080,height=780');
  if (!win) {
    showToast("Trình duyệt đang chặn cửa sổ bật lên (Pop-up). Vui lòng cho phép để in sổ.", "warning");
    return;
  }

  win.document.write(`
    <!DOCTYPE html>
    <html lang="vi">
    <head>
      <meta charset="UTF-8">
      <title>${esc(title)}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 24px; font-size: 12px; }
        .head { display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:16px; border-bottom:2px solid #0f172a; padding-bottom:10px; }
        h1 { font-size: 17px; margin: 0 0 4px 0; text-transform: uppercase; }
        .meta { color: #475569; font-size: 11.5px; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
        th { background: #f1f5f9; font-weight: 700; font-size: 11px; }
        .r { text-align: right; font-variant-numeric: tabular-nums; }
        tfoot td { font-weight: 700; background: #f8fafc; }
        .sigs { display: grid; grid-template-columns: repeat(3, 1fr); text-align: center; margin-top: 28px; page-break-inside: avoid; }
        .sigs div p { margin: 4px 0 56px 0; color: #475569; font-style: italic; font-size: 11px; }
        @media print { @page { size: A4 landscape; margin: 12mm; } }
      </style>
    </head>
    <body>
      <div class="head">
        <div>
          <strong>IMEX N — HỆ THỐNG QUẢN LÝ XUẤT NHẬP KHẨU</strong>
          <div class="meta">Phòng Kế toán &amp; Chứng từ XNK</div>
        </div>
        <div class="meta" style="text-align:right;">
          Ngày in: ${new Date().toLocaleString('vi-VN')}<br>
          Kỳ lọc: ${dateFrom || 'Đầu kỳ'} đến ${dateTo || 'Hiện tại'}
        </div>
      </div>
      <div style="text-align:center; margin-bottom:12px;">
        <h1>${esc(title)}</h1>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:34px;">STT</th>
            <th>Ngày GD</th>
            <th>Loại</th>
            <th>Mã SKU</th>
            <th>Tên mặt hàng</th>
            <th>Mã lô hàng</th>
            <th>Số Invoice</th>
            <th>Tờ khai HQ</th>
            <th>Đối tác</th>
            <th class="r">Số lượng (kg)</th>
            <th class="r">Đơn giá</th>
            <th class="r">Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          ${rowsToPrint.map((r, i) => `
            <tr>
              <td>${i + 1}</td>
              <td>${fmtDateVi(r.date)}</td>
              <td>${r.shipmentType === 'Import' ? 'Nhập' : 'Xuất'}</td>
              <td><strong>${esc(r.sku || '')}</strong></td>
              <td>${esc(r.productName || '')}</td>
              <td>${esc(r.shipmentCode || '—')}</td>
              <td>${esc(r.invoiceNumber || '—')}</td>
              <td>${esc(r.declarationNumber || '—')}</td>
              <td>${esc(r.partnerName || '—')}</td>
              <td class="r">${r.shipmentType === 'Import' ? '+' : '−'}${Number(r.quantity || 0).toLocaleString('vi-VN')}</td>
              <td class="r">${fmtPriceCell(r.unitPrice, r.currency, 4)}</td>
              <td class="r">${fmtPriceCell(r.totalAmount, r.currency, 2)}</td>
            </tr>
          `).join('')}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="9" class="r">TỔNG CỘNG (HỢP LỆ):</td>
            <td class="r">Nhập: +${sumImp.toLocaleString('vi-VN')} | Xuất: −${sumExp.toLocaleString('vi-VN')}</td>
            <td colspan="2" class="r">Chênh lệch: ${(sumImp - sumExp).toLocaleString('vi-VN')} kg</td>
          </tr>
        </tfoot>
      </table>
      <div class="sigs">
        <div><strong>Người lập biểu</strong><p>(Ký, ghi rõ họ tên)</p></div>
        <div><strong>Phụ trách XNK / Kho</strong><p>(Ký, ghi rõ họ tên)</p></div>
        <div><strong>Kế toán trưởng</strong><p>(Ký, ghi rõ họ tên)</p></div>
      </div>
      <script>window.onload = () => { window.print(); };<\/script>
    </body>
    </html>
  `);
  win.document.close();
}

// ─── Event Wiring ─────────────────────────────────────────────────────────────
function setupEvents() {
  // View Mode Switcher (Ledger vs SKU Matrix)
  document.querySelectorAll("[data-view-mode]").forEach(btn => {
    btn.addEventListener("click", () => {
      viewMode = btn.getAttribute("data-view-mode") || 'ledger';
      document.querySelectorAll("[data-view-mode]").forEach(b => b.classList.toggle("active", b === btn));
      currentPage = 1;
      recomputeAndRender(true);
    });
  });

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

  // Searchable Product Combobox
  const comboWrap = document.getElementById("histProdCombo");
  const comboBtn = document.getElementById("histProdComboBtn");
  const comboSearch = document.getElementById("histProdComboSearch");

  comboBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = !comboWrap?.classList.contains("open");
    comboWrap?.classList.toggle("open", willOpen);
    if (willOpen) {
      if (comboSearch) comboSearch.value = '';
      renderComboList('');
      setTimeout(() => comboSearch?.focus(), 15);
    }
  });

  comboSearch?.addEventListener("input", (e) => {
    renderComboList(e.target.value);
  });

  // Date Inputs with Strict Validation
  const onDateInput = () => {
    if (!validateAndSyncDateRange()) return;
    datePreset = (dateFrom || dateTo) ? 'custom' : 'all';
    document.querySelectorAll("[data-preset]").forEach(b => b.classList.toggle("active", b.getAttribute("data-preset") === datePreset));
    currentPage = 1;
    syncResetFilterBtn();
    loadHistoryData();
  };
  document.getElementById("histDateFrom")?.addEventListener("change", onDateInput);
  document.getElementById("histDateTo")?.addEventListener("change", onDateInput);

  // Quick Date Presets
  document.querySelectorAll("[data-preset]").forEach(btn => {
    btn.addEventListener("click", () => {
      applyDatePreset(btn.getAttribute("data-preset") || 'all');
      currentPage = 1;
      syncResetFilterBtn();
      loadHistoryData();
    });
  });

  // Status Scope Constraint
  document.getElementById("histStatusScope")?.addEventListener("change", (e) => {
    statusScope = e.target.value || 'valid';
    syncResetFilterBtn();
    recomputeAndRender(true);
  });

  // Anomaly Filter Toggle
  document.getElementById("btnHistAnomalyFilter")?.addEventListener("click", () => {
    onlyAnomalies = !onlyAnomalies;
    syncResetFilterBtn();
    recomputeAndRender(true);
  });

  // Clear Selection
  document.getElementById("btnClearHistSelection")?.addEventListener("click", () => {
    selectedRowKeys.clear();
    renderTable();
    updateSelectionAndFooterUI();
  });

  // Full Filter Reset
  document.getElementById("btnHistResetFilter")?.addEventListener("click", () => {
    selectedProductId = '';
    selectedType = '';
    statusScope = 'valid';
    onlyAnomalies = false;
    searchQuery = '';
    applyDatePreset('all');
    syncComboTriggerLabel();
    const scopeSel = document.getElementById("histStatusScope");
    const sInp = document.getElementById("histSearchInput");
    if (scopeSel) scopeSel.value = 'valid';
    if (sInp) sInp.value = '';
    document.getElementById("btnClearHistSearch")?.classList.remove("visible");
    document.querySelectorAll("[data-hist-type]").forEach(b => b.classList.toggle("active", b.getAttribute("data-hist-type") === ''));
    currentPage = 1;
    syncResetFilterBtn();
    loadHistoryData();
  });

  // Debounced Instant Search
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

  // Refresh, Export & Print
  document.getElementById("btnHistRefresh")?.addEventListener("click", async (e) => {
    const icon = e.currentTarget.querySelector('svg');
    if (icon) icon.style.animation = 'spin 0.65s linear infinite';
    await loadHistoryData();
    if (icon) icon.style.animation = '';
    showToast("Đã làm mới sổ lịch sử nhập/xuất", "info");
  });

  document.getElementById("btnHistExportExcel")?.addEventListener("click", exportHistoryExcel);
  document.getElementById("btnHistPrint")?.addEventListener("click", () => printHistoryLedger());

  // Column Picker Popover
  const btnCol  = document.getElementById("btnColPickerHist");
  const colDrop = document.getElementById("colDropdownHist");
  btnCol?.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = !colDrop?.classList.contains("open");
    colDrop?.classList.toggle("open", willOpen);
    if (willOpen) openColPicker();
  });

  document.getElementById("btnApplyColsHist")?.addEventListener("click", () => {
    const checkedBoxes = document.querySelectorAll("#colCheckListHist input[type=checkbox]:checked");
    if (checkedBoxes.length < MIN_VISIBLE_COLS) {
      showToast(`Cần hiển thị tối thiểu ${MIN_VISIBLE_COLS} cột`, "warning");
      return;
    }
    document.querySelectorAll("#colCheckListHist input[type=checkbox]").forEach(cb => {
      columns[parseInt(cb.dataset.idx, 10)].visible = cb.checked;
    });
    saveColsState(columns);
    colDrop?.classList.remove("open");
    recomputeAndRender(false);
  });

  document.getElementById("btnResetColsHist")?.addEventListener("click", () => {
    columns = DEFAULT_COLS.map(c => ({ ...c }));
    saveColsState(columns);
    openColPicker();
  });

  // Outside click cleanup for Combobox & Column Picker
  const onDocClick = (e) => {
    if (!document.getElementById("colPickerWrapHist")?.contains(e.target)) {
      colDrop?.classList.remove("open");
    }
    if (!document.getElementById("histProdCombo")?.contains(e.target)) {
      comboWrap?.classList.remove("open");
    }
  };
  document.addEventListener("click", onDocClick);
  pageCleanup = () => document.removeEventListener("click", onDocClick);
  window.registerRouteCleanup?.(() => {
    pageCleanup?.();
    pageCleanup = null;
  });
}

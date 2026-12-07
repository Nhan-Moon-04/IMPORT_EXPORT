/**
 * IMEX N — Hóa Đơn Thương Mại (/invoices) & Phiếu Đóng Gói (/packing-lists)
 * Đồng bộ 100% giao diện & tính năng với Sales Contracts (/sales-contracts)
 * trên nền tảng Canonical Master Data Workspace (.uwx-*) & .sct-* / .invx-*.
 * Bảo toàn 100% API, ràng buộc 1 chứng từ/lô và hàm export openCreateInvoiceModal cho shipmentDetail.js.
 */
import { api, toast, showConfirm, openDrawer, closeModal, API_BASE, getToken } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';
import { resolvePartnerInvoicePolicy, extractInvoiceMetrics, computeDualInvoiceComparison } from '../../core/tradeConfig.js';

const MIN_VISIBLE_COLS = 4;

const MODE_META = {
  Invoice: {
    mode: 'Invoice',
    addBtn: 'Lập hóa đơn',
    codeLabel: 'Số Invoice',
    dateLabel: 'Ngày lập',
    flowAll: 'Tất cả',
    flowImport: 'HĐ Nhập khẩu',
    flowExport: 'HĐ Xuất khẩu',
    searchPlaceholder: 'Tìm số Invoice, mã lô hàng, đối tác...',
    colStorageKey: 'xnk_invoices_cols_v2',
    pageSizeKey: 'xnk_invoices_page_size',
    pageLabel: 'hóa đơn',
    excelSheet: 'Hoa_Don_Thuong_Mai',
    excelPrefix: 'Danh_Sach_Invoice',
    loadingText: 'Đang tải danh sách hóa đơn thương mại...',
    emptyTitle: 'Chưa có hóa đơn thương mại phù hợp',
    columns: [
      { key: 'invoiceNumber', label: 'Số Invoice',       visible: true,  sortable: true,  width: '165px' },
      { key: 'invoiceDate',   label: 'Ngày lập',         visible: true,  sortable: true,  width: '112px' },
      { key: 'type',          label: 'Phân loại',        visible: true,  sortable: true,  width: '125px' },
      { key: 'shipmentType',  label: 'Loại hình',        visible: true,  sortable: true,  width: '120px' },
      { key: 'shipmentCode',  label: 'Mã lô hàng',       visible: true,  sortable: true,  width: '155px' },
      { key: 'partnerName',   label: 'Đối tác',          visible: true,  sortable: true,  minWidth: '210px' },
      { key: 'currency',      label: 'Tiền tệ',          visible: true,  sortable: true,  width: '84px', center: true },
      { key: 'paymentTerms',  label: 'Điều kiện TT',     visible: false, sortable: true,  width: '130px' },
      { key: 'totalValue',    label: 'Tổng tiền',        visible: true,  sortable: true,  width: '150px', right: true },
      { key: 'status',        label: 'Trạng thái',       visible: true,  sortable: true,  width: '126px' }
    ]
  },
  PackingList: {
    mode: 'PackingList',
    addBtn: 'Lập Packing List',
    codeLabel: 'Số Packing List',
    dateLabel: 'Ngày lập',
    flowAll: 'Tất cả',
    flowImport: 'PL Nhập khẩu',
    flowExport: 'PL Xuất khẩu',
    searchPlaceholder: 'Tìm số Packing List, mã lô hàng, đối tác...',
    colStorageKey: 'xnk_packing_lists_cols_v2',
    pageSizeKey: 'xnk_packing_lists_page_size',
    pageLabel: 'Packing List',
    excelSheet: 'Packing_Lists',
    excelPrefix: 'Danh_Sach_Packing_List',
    loadingText: 'Đang tải danh sách Packing List...',
    emptyTitle: 'Chưa có Packing List phù hợp',
    columns: [
      { key: 'invoiceNumber', label: 'Số Packing List',  visible: true,  sortable: true,  width: '165px' },
      { key: 'invoiceDate',   label: 'Ngày lập',         visible: true,  sortable: true,  width: '112px' },
      { key: 'shipmentType',  label: 'Loại hình',        visible: true,  sortable: true,  width: '120px' },
      { key: 'shipmentCode',  label: 'Mã lô hàng',       visible: true,  sortable: true,  width: '155px' },
      { key: 'partnerName',   label: 'Đối tác',          visible: true,  sortable: true,  minWidth: '205px' },
      { key: 'packages',      label: 'Số kiện',          visible: true,  sortable: true,  width: '98px',  right: true },
      { key: 'netWeight',     label: 'Net Weight',       visible: true,  sortable: true,  width: '120px', right: true },
      { key: 'grossWeight',   label: 'Gross Weight',     visible: true,  sortable: true,  width: '124px', right: true },
      { key: 'totalValue',    label: 'Trị giá lô',       visible: false, sortable: true,  width: '142px', right: true },
      { key: 'status',        label: 'Trạng thái',       visible: true,  sortable: true,  width: '124px' }
    ]
  }
};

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

function toLocalYmd(val) {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return val.trim();
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function fmtDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtMoney(val, currency = 'USD', maxDec = 2) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const num = Number(val);
  const curr = String(currency || 'USD').toUpperCase();
  if (curr === 'VND' || curr === 'VNĐ') {
    return `${Math.round(num).toLocaleString('vi-VN')} ₫`;
  }
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: maxDec })}`;
}

function getStatusInfo(status) {
  if (!status) return { cls: 'is-pending', label: 'Chờ xử lý' };
  const s = String(status).trim().toLowerCase();
  if (s.includes('paid') || s.includes('done') || s.includes('complete') || s === 'hoàn thành') {
    return { cls: 'is-paid', label: status === 'Paid' ? 'Đã thanh toán' : status === 'Completed' ? 'Hoàn thành' : status };
  }
  if (s.includes('partial')) return { cls: 'is-partial', label: status === 'PartiallyPaid' ? 'TT một phần' : status };
  if (s.includes('overdue') || s.includes('late')) return { cls: 'is-overdue', label: 'Quá hạn' };
  if (s.includes('cancel')) return { cls: 'is-cancel', label: 'Đã hủy' };
  if (s === 'pending' || s === 'draft' || s === 'unpaid') {
    return { cls: 'is-pending', label: s === 'draft' ? 'Bản nháp' : 'Đang hiệu lực' };
  }
  return { cls: 'is-pending', label: status };
}

function docTypeBadge(type) {
  const map = {
    CommercialInvoice: ['is-commercial', 'Commercial'],
    ProformaInvoice:   ['is-proforma',   'Proforma'],
    DebitNote:         ['is-debit',      'Debit Note'],
    PackingList:       ['is-packing',    'Packing List'],
    TaxInvoice:        ['is-commercial', 'Tax Invoice']
  };
  const [cls, label] = map[type] || ['is-commercial', type || 'Invoice'];
  return `<span class="invx-type-pill ${cls}">${esc(label)}</span>`;
}

function getSortSVG(activeCol, sortDir, colKey) {
  if (activeCol !== colKey) {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`;
  }
  return sortDir === 'asc'
    ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>`
    : `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
}

function parsePackingMeta(inv) {
  let meta = {};
  try {
    if (inv.notes && String(inv.notes).trim().startsWith('{')) {
      meta = JSON.parse(inv.notes);
    }
  } catch { /* ignore */ }
  const itemsQty = Array.isArray(inv.items) && inv.items.length
    ? inv.items.reduce((s, it) => s + Number(it.quantity || 0), 0)
    : 0;
  return {
    packages: Number(meta.totalPackages || inv.totalPackages || 0),
    netWeight: Number(meta.netWeight || inv.netWeight || itemsQty || 0),
    grossWeight: Number(meta.grossWeight || inv.grossWeight || 0)
  };
}

// ─── Module State ─────────────────────────────────────────────────────────────
let currentDocType = 'Invoice';
let allRecords = [];
let selectedIds = new Set();
let docCleanupFn = null;

const state = {
  keyword: '',
  flowFilter: 'ALL',
  subTypeFilter: '',
  partnerFilter: '',
  statusFilter: '',
  dateFrom: '',
  dateTo: '',
  preset: '',
  sortCol: 'invoiceDate',
  sortDir: 'desc',
  page: 1,
  pageSize: 20,
  cols: []
};

function getMeta() {
  return MODE_META[currentDocType] || MODE_META.Invoice;
}

function loadSavedCols(meta) {
  try {
    const raw = localStorage.getItem(meta.colStorageKey);
    if (!raw) return meta.columns.map(c => ({ ...c }));
    const saved = JSON.parse(raw);
    const loaded = meta.columns.map(c => ({
      ...c,
      visible: typeof saved[c.key] === 'boolean' ? saved[c.key] : c.visible
    }));
    if (loaded.filter(c => c.visible).length < MIN_VISIBLE_COLS) {
      return meta.columns.map(c => ({ ...c }));
    }
    return loaded;
  } catch {
    return meta.columns.map(c => ({ ...c }));
  }
}

function saveCols(meta, cols) {
  try {
    const map = {};
    cols.forEach(c => { map[c.key] = c.visible; });
    localStorage.setItem(meta.colStorageKey, JSON.stringify(map));
  } catch {}
}

// ─── Entry Point ──────────────────────────────────────────────────────────────
export async function renderInvoices(container, docType = 'Invoice') {
  if (typeof docCleanupFn === 'function') {
    docCleanupFn();
    docCleanupFn = null;
  }

  currentDocType = docType === 'PackingList' ? 'PackingList' : 'Invoice';
  const meta = getMeta();

  selectedIds.clear();
  Object.assign(state, {
    keyword: '',
    flowFilter: 'ALL',
    subTypeFilter: '',
    partnerFilter: '',
    statusFilter: '',
    dateFrom: '',
    dateTo: '',
    preset: '',
    sortCol: 'invoiceDate',
    sortDir: 'desc',
    page: 1,
    pageSize: getMisaPageSize(meta.pageSizeKey, 20),
    cols: loadSavedCols(meta)
  });

  const isPacking = currentDocType === 'PackingList';

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- 1. PRIMARY COMMAND & FILTER BAR (ĐỒNG BỘ SALES CONTRACT) -->
      <div class="uwx-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="invBtnAdd" class="uwx-btn uwx-btn-primary">
            <i data-lucide="plus"></i>
            <span>${esc(meta.addBtn)}</span>
          </button>

          <span id="invSelChip" class="uwx-sel-chip" style="display:none;">
            <span id="invSelText">1 đã chọn</span>
            <button type="button" id="invBtnClearSel" title="Bỏ chọn">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </span>

          <button type="button" id="invBtnDelete" class="uwx-btn uwx-btn-danger" disabled title="Xóa chứng từ đang chọn">
            <i data-lucide="trash-2"></i>
            <span>Xóa</span>
          </button>

          <span class="sct-tb-sep" aria-hidden="true"></span>

          <div class="uwx-seg" id="invFlowSeg" role="group" aria-label="Lọc loại hình XNK">
            <button type="button" class="uwx-seg-item active" data-flow="ALL">${esc(meta.flowAll)}</button>
            <button type="button" class="uwx-seg-item" data-flow="Import">${esc(meta.flowImport)}</button>
            <button type="button" class="uwx-seg-item" data-flow="Export">${esc(meta.flowExport)}</button>
          </div>
        </div>

        <div class="uwx-tb-right">
          <select id="invQuickSort" class="uwx-select" title="Sắp xếp danh sách">
            <option value="invoiceDate:desc">Ngày lập mới nhất</option>
            <option value="invoiceDate:asc">Ngày lập cũ nhất</option>
            ${isPacking
              ? `<option value="grossWeight:desc">Gross Weight cao → thấp</option>
                 <option value="packages:desc">Số kiện nhiều → ít</option>`
              : `<option value="totalValue:desc">Giá trị cao → thấp</option>`}
            <option value="invoiceNumber:asc">${esc(meta.codeLabel)} A → Z</option>
          </select>

          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="invSearchInput" placeholder="${esc(meta.searchPlaceholder)}" autocomplete="off">
            <button type="button" id="invBtnClearSearch" class="uwx-search-clear" title="Xóa từ khóa">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <button type="button" id="invBtnExportExcel" class="uwx-btn" title="Xuất danh sách ra Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span id="invExportText">Xuất Excel</span>
          </button>

          <button type="button" id="invBtnRefresh" class="uwx-btn uwx-btn-icon" title="Làm mới dữ liệu">
            <i data-lucide="refresh-cw"></i>
          </button>

          <div class="uwx-col-wrap" id="invColWrap">
            <button type="button" id="invBtnCols" class="uwx-btn uwx-btn-icon" title="Tùy chỉnh cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS} cột)">
              <i data-lucide="sliders-horizontal"></i>
            </button>
            <div class="uwx-col-popover" id="invColPopover">
              <div class="uwx-col-head">Cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS})</div>
              <div class="uwx-col-list" id="invColList"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="invBtnResetCols">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="invBtnApplyCols">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. SECONDARY PARTNER, TYPE, STATUS & DATE RANGE SUBBAR -->
      <div class="uwx-subbar">
        <div class="uwx-subbar-left">
          <select id="invPartnerSelect" class="uwx-select sct-sub-select" title="Lọc theo Đối tác">
            <option value="">Tất cả Đối tác</option>
          </select>

          ${!isPacking ? `
            <select id="invSubTypeSelect" class="uwx-select sct-sub-select" title="Lọc theo phân loại hóa đơn">
              <option value="">Tất cả loại HĐ</option>
              <option value="CommercialInvoice">Commercial Invoice</option>
              <option value="ProformaInvoice">Proforma Invoice</option>
              <option value="DebitNote">Debit Note</option>
            </select>
          ` : ''}

          <select id="invStatusSelect" class="uwx-select sct-sub-select" title="Lọc theo Trạng thái">
            <option value="">Mọi trạng thái</option>
          </select>

          <div class="uwx-date-range sct-date-range" id="invDateRangeBox" title="Khoảng ngày lập chứng từ">
            <i data-lucide="calendar"></i>
            <input type="date" id="invDateFrom" class="uwx-date-input" aria-label="Từ ngày">
            <span class="uwx-date-sep">→</span>
            <input type="date" id="invDateTo" class="uwx-date-input" aria-label="Đến ngày">
          </div>

          <button type="button" class="uwx-preset-chip" data-preset="month">Tháng này</button>
          <button type="button" class="uwx-preset-chip" data-preset="quarter">Quý này</button>
          <button type="button" class="uwx-preset-chip" data-preset="year">Năm nay</button>
        </div>

        <div class="uwx-subbar-right">
          <span id="invDateMeta" class="sct-date-meta">Toàn bộ thời gian</span>
          <button type="button" id="invBtnResetFilters" class="uwx-btn uwx-btn-xs" style="display:none;">
            <i data-lucide="rotate-ccw"></i>
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      <!-- 3. FULL-HEIGHT SCROLLABLE TABLE -->
      <div class="uwx-table-scroll" id="invTableScroll">
        <table class="uwx-table invx-table" id="invTable">
          <thead id="invThead"></thead>
          <tbody id="invTbody">
            <tr>
              <td colspan="12" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">${esc(meta.loadingText)}</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 4. QUIET SINGLE-LINE LEDGER FOOTER -->
      <div class="uwx-ledger-foot" id="invLedgerFoot"></div>

      <!-- 5. PAGINATION BAR -->
      <div id="invPaginationBar"></div>
    </div>
  `;

  refreshIcons();
  bindEvents();
  await loadInvoices();
}

// ─── Data Loading ─────────────────────────────────────────────────────────────
async function loadInvoices() {
  const tbody = document.getElementById('invTbody');
  try {
    const res = await api.get('/api/invoices');
    const raw = res?.data?.items || res?.data || [];
    let list;
    if (currentDocType === 'PackingList') {
      list = raw.filter(d => d.type === 'PackingList');
    } else {
      list = raw.filter(d => d.type !== 'PackingList' && d.type !== 'SalesContract' && d.type !== 'BillOfLading');
    }

    allRecords = list.map(inv => {
      const pk = parsePackingMeta(inv);
      return {
        ...inv,
        _packages: pk.packages,
        _netWeight: pk.netWeight,
        _grossWeight: pk.grossWeight
      };
    });

    for (const id of Array.from(selectedIds)) {
      if (!allRecords.some(r => r.id === id)) selectedIds.delete(id);
    }

    populateFilterOptions();
    renderAll();
  } catch (err) {
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="12" class="uwx-empty-cell" style="color:var(--amis-red);">Lỗi tải dữ liệu: ${esc(err.message)}</td></tr>`;
    }
  }
}

function populateFilterOptions() {
  const pSel = document.getElementById('invPartnerSelect');
  if (pSel) {
    const partners = Array.from(new Set(allRecords.map(r => (r.partnerName || '').trim()).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'vi'));
    pSel.innerHTML = `<option value="">Tất cả Đối tác (${partners.length})</option>` +
      partners.map(n => `<option value="${esc(n)}" ${state.partnerFilter === n ? 'selected' : ''}>${esc(n)}</option>`).join('');
  }

  const sSel = document.getElementById('invStatusSelect');
  if (sSel) {
    const statuses = Array.from(new Set(allRecords.map(r => getStatusInfo(r.status).label).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'vi'));
    sSel.innerHTML = `<option value="">Mọi trạng thái</option>` +
      statuses.map(st => `<option value="${esc(st)}" ${state.statusFilter === st ? 'selected' : ''}>${esc(st)}</option>`).join('');
  }
}

function getFilteredRecords() {
  let list = [...allRecords];

  if (state.flowFilter !== 'ALL') {
    list = list.filter(r => r.shipmentType === state.flowFilter);
  }
  if (state.subTypeFilter) {
    list = list.filter(r => r.type === state.subTypeFilter);
  }
  if (state.partnerFilter) {
    list = list.filter(r => (r.partnerName || '').trim() === state.partnerFilter);
  }
  if (state.statusFilter) {
    list = list.filter(r => getStatusInfo(r.status).label === state.statusFilter);
  }

  const invalidDate = Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo);
  if (!invalidDate && (state.dateFrom || state.dateTo)) {
    list = list.filter(r => {
      const ymd = toLocalYmd(r.invoiceDate);
      if (!ymd) return false;
      if (state.dateFrom && ymd < state.dateFrom) return false;
      if (state.dateTo && ymd > state.dateTo) return false;
      return true;
    });
  }

  const q = state.keyword.trim().toLowerCase();
  if (q) {
    list = list.filter(r => {
      const hay = [
        r.invoiceNumber,
        r.shipmentCode,
        r.partnerName,
        r.type,
        r.currency,
        r.paymentTerms,
        String(r.totalValue || '')
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }

  if (state.sortCol) {
    const dir = state.sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      switch (state.sortCol) {
        case 'invoiceDate': {
          const da = a.invoiceDate ? new Date(a.invoiceDate).getTime() : 0;
          const db = b.invoiceDate ? new Date(b.invoiceDate).getTime() : 0;
          return (da - db) * dir;
        }
        case 'totalValue':
          return (Number(a.totalValue || 0) - Number(b.totalValue || 0)) * dir;
        case 'packages':
          return (Number(a._packages || 0) - Number(b._packages || 0)) * dir;
        case 'netWeight':
          return (Number(a._netWeight || 0) - Number(b._netWeight || 0)) * dir;
        case 'grossWeight':
          return (Number(a._grossWeight || 0) - Number(b._grossWeight || 0)) * dir;
        default: {
          const va = String(a[state.sortCol] || '');
          const vb = String(b[state.sortCol] || '');
          return va.localeCompare(vb, 'vi', { numeric: true }) * dir;
        }
      }
    });
  }

  return list;
}

function renderAll() {
  const meta = getMeta();
  const items = getFilteredRecords();

  const hasDate = Boolean(state.dateFrom || state.dateTo);
  const hasAny = Boolean(hasDate || state.keyword || state.flowFilter !== 'ALL' || state.subTypeFilter || state.partnerFilter || state.statusFilter);

  const resetBtn = document.getElementById('invBtnResetFilters');
  if (resetBtn) resetBtn.style.display = hasAny ? 'inline-flex' : 'none';

  const metaEl = document.getElementById('invDateMeta');
  if (metaEl) {
    if (state.dateFrom && state.dateTo && state.dateFrom > state.dateTo) {
      metaEl.classList.add('is-filtered');
      metaEl.style.color = 'var(--amis-red)';
      metaEl.textContent = 'Từ ngày không được lớn hơn Đến ngày!';
    } else {
      metaEl.style.color = '';
      metaEl.classList.toggle('is-filtered', hasDate);
      if (!hasDate) {
        metaEl.textContent = `Toàn bộ thời gian (${allRecords.length} ${meta.pageLabel})`;
      } else {
        const f = state.dateFrom ? state.dateFrom.split('-').reverse().join('/') : '…';
        const t = state.dateTo ? state.dateTo.split('-').reverse().join('/') : '…';
        metaEl.textContent = `${f} → ${t} · ${items.length} ${meta.pageLabel}`;
      }
    }
  }

  document.querySelectorAll('.uwx-preset-chip[data-preset]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-preset') === state.preset);
  });

  renderHeader();
  renderTable(items);
  renderLedgerSummary(items);
  syncToolbarSelection();
}

function renderHeader() {
  const thead = document.getElementById('invThead');
  if (!thead) return;
  const visCols = state.cols.filter(c => c.visible);

  thead.innerHTML = `
    <tr>
      <th class="uwx-col-check">
        <input type="checkbox" id="invCheckAll" title="Chọn tất cả trang này">
      </th>
      ${visCols.map(col => {
        const st = [
          col.width ? `width:${col.width};` : '',
          col.minWidth ? `min-width:${col.minWidth};` : '',
          col.center ? 'text-align:center;' : ''
        ].filter(Boolean).join(' ');
        return `
          <th class="${col.sortable ? 'is-sortable' : ''} ${col.right ? 'uwx-th-right' : ''}" data-sort="${col.key}" style="${st}">
            <span class="uwx-th-content" ${col.center ? 'style="justify-content:center;"' : ''}>
              <span>${esc(col.label)}</span>
              ${col.sortable ? `<span class="uwx-sort-ind ${state.sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(state.sortCol, state.sortDir, col.key)}</span>` : ''}
            </span>
          </th>
        `;
      }).join('')}
      <th class="uwx-col-actions invx-col-actions">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll('th.is-sortable').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.getAttribute('data-sort');
      if (state.sortCol === col) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else {
        state.sortCol = col;
        state.sortDir = ['invoiceDate', 'totalValue', 'packages', 'netWeight', 'grossWeight'].includes(col) ? 'desc' : 'asc';
      }
      renderAll();
    });
  });
}

function renderTable(items) {
  const meta = getMeta();
  const tbody = document.getElementById('invTbody');
  if (!tbody) return;

  const visCols = state.cols.filter(c => c.visible);
  const totalColSpan = visCols.length + 2;
  const sliced = sliceMisaPage(items, state.page, state.pageSize);
  state.page = sliced.page;

  if (sliced.total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${totalColSpan}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="${currentDocType === 'PackingList' ? 'package' : 'receipt'}" style="width:28px;height:28px;opacity:0.45;"></i>
            <span class="uwx-empty-title">${esc(meta.emptyTitle)}</span>
            <span class="uwx-empty-sub">Thử thay đổi bộ lọc hoặc bấm "${esc(meta.addBtn)}" để tạo mới</span>
          </div>
        </td>
      </tr>
    `;
    refreshIcons();
    renderMisaPagination('invPaginationBar', {
      total: 0,
      page: 1,
      pageSize: state.pageSize,
      storageKey: meta.pageSizeKey,
      label: meta.pageLabel,
      scrollTarget: '#invTableScroll',
      onPageChange: (p) => { state.page = p; renderAll(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderAll(); }
    });
    return;
  }

  const pageItems = sliced.pageItems;
  tbody.innerHTML = pageItems.map(r => {
    const idSafe = esc(r.id);
    const isSel = selectedIds.has(r.id);
    const curr = String(r.currency || 'USD').toUpperCase() === 'VND' ? 'VND' : (r.currency || 'USD').toUpperCase();
    const stInfo = getStatusInfo(r.status);

    const cellsHtml = visCols.map(col => {
      switch (col.key) {
        case 'invoiceNumber':
          return `<td><button type="button" class="sct-num-btn" data-detail="${idSafe}" title="Xem chi tiết">${esc(r.invoiceNumber || '—')}</button></td>`;
        case 'invoiceDate':
          return `<td><span class="sct-date-txt">${fmtDate(r.invoiceDate)}</span></td>`;
        case 'type':
          return `<td>${docTypeBadge(r.type)}</td>`;
        case 'shipmentType':
          if (r.shipmentType === 'Import') return `<td><span class="sct-flow-badge is-import">Nhập khẩu</span></td>`;
          if (r.shipmentType === 'Export') return `<td><span class="sct-flow-badge is-export">Xuất khẩu</span></td>`;
          return `<td><span class="uwx-muted-dash">—</span></td>`;
        case 'shipmentCode':
          return `
            <td>
              ${r.shipmentCode && r.shipmentId
                ? `<button type="button" class="sct-ship-pill" data-goto-ship="${esc(r.shipmentId)}" title="Mở hồ sơ lô hàng ${esc(r.shipmentCode)}">
                     <span>${esc(r.shipmentCode)}</span>
                     <i data-lucide="arrow-up-right"></i>
                   </button>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;
        case 'partnerName':
          return `<td><div class="sct-partner-name" title="${esc(r.partnerName || '')}">${esc(r.partnerName || '—')}</div></td>`;
        case 'currency':
          return `<td style="text-align:center;"><span class="sct-curr-tag">${esc(curr)}</span></td>`;
        case 'paymentTerms':
          return `<td>${r.paymentTerms ? `<span style="font-size:12px;color:var(--text-secondary);">${esc(r.paymentTerms)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'packages':
          return `<td class="uwx-num-cell">${r._packages ? `<span class="invx-metric-mono">${r._packages.toLocaleString('vi-VN')}</span><span class="invx-metric-unit">kiện</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'netWeight':
          return `<td class="uwx-num-cell">${r._netWeight ? `<span class="invx-metric-mono">${r._netWeight.toLocaleString('vi-VN')}</span><span class="invx-metric-unit">kg</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'grossWeight':
          return `<td class="uwx-num-cell">${r._grossWeight ? `<span class="invx-metric-mono">${r._grossWeight.toLocaleString('vi-VN')}</span><span class="invx-metric-unit">kg</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'totalValue':
          return `<td class="uwx-num-cell"><span class="sct-money ${curr === 'USD' ? 'is-usd' : ''}">${fmtMoney(r.totalValue, curr, 2)}</span></td>`;
        case 'status':
          return `<td><span class="sct-status ${stInfo.cls}">${esc(stInfo.label)}</span></td>`;
        default:
          return `<td></td>`;
      }
    }).join('');

    return `
      <tr data-id="${idSafe}" class="invx-main-row ${isSel ? 'is-selected' : ''}">
        <td class="uwx-col-check">
          <input type="checkbox" class="invx-row-chk" value="${idSafe}" ${isSel ? 'checked' : ''}>
        </td>
        ${cellsHtml}
        <td class="uwx-col-actions invx-col-actions">
          <div class="uwx-action-group">
            <button type="button" class="uwx-icon-btn" data-detail="${idSafe}" title="Xem chi tiết">
              <i data-lucide="eye"></i>
            </button>
            <button type="button" class="uwx-icon-btn" data-download="${idSafe}" title="Tải file đính kèm">
              <i data-lucide="download"></i>
            </button>
            <button type="button" class="uwx-icon-btn is-danger" data-del="${idSafe}" data-num="${esc(r.invoiceNumber || '')}" title="Xóa chứng từ">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  refreshIcons();

  // CheckAll Sync
  const chkAll = document.getElementById('invCheckAll');
  const syncChkAll = () => {
    if (!chkAll) return;
    chkAll.checked = pageItems.length > 0 && pageItems.every(r => selectedIds.has(r.id));
    chkAll.indeterminate = !chkAll.checked && pageItems.some(r => selectedIds.has(r.id));
  };
  syncChkAll();

  chkAll?.addEventListener('change', (e) => {
    const on = e.target.checked;
    pageItems.forEach(r => { if (on) selectedIds.add(r.id); else selectedIds.delete(r.id); });
    tbody.querySelectorAll('tr.invx-main-row').forEach(tr => {
      const sel = selectedIds.has(tr.getAttribute('data-id'));
      tr.classList.toggle('is-selected', sel);
      const cb = tr.querySelector('.invx-row-chk');
      if (cb) cb.checked = sel;
    });
    syncChkAll();
    syncToolbarSelection();
  });

  tbody.querySelectorAll('.invx-row-chk').forEach(cb => {
    cb.addEventListener('click', e => e.stopPropagation());
    cb.addEventListener('change', () => {
      if (cb.checked) selectedIds.add(cb.value);
      else selectedIds.delete(cb.value);
      cb.closest('tr.invx-main-row')?.classList.toggle('is-selected', cb.checked);
      syncChkAll();
      syncToolbarSelection();
    });
  });

  tbody.querySelectorAll('tr.invx-main-row').forEach(tr => {
    tr.addEventListener('click', (e) => {
      if (e.target.closest('button') || e.target.closest('input')) return;
      const id = tr.getAttribute('data-id');
      if (selectedIds.has(id) && selectedIds.size === 1) selectedIds.clear();
      else { selectedIds.clear(); selectedIds.add(id); }
      tbody.querySelectorAll('tr.invx-main-row').forEach(r => {
        const on = selectedIds.has(r.getAttribute('data-id'));
        r.classList.toggle('is-selected', on);
        const cb = r.querySelector('.invx-row-chk');
        if (cb) cb.checked = on;
      });
      syncChkAll();
      syncToolbarSelection();
    });

    tr.addEventListener('dblclick', (e) => {
      if (e.target.closest('button') || e.target.closest('input')) return;
      viewInvoiceDetail(tr.getAttribute('data-id'));
    });
  });

  tbody.querySelectorAll('[data-detail]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); viewInvoiceDetail(btn.getAttribute('data-detail')); });
  });
  tbody.querySelectorAll('[data-download]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); downloadInvoiceDoc(btn.getAttribute('data-download')); });
  });
  tbody.querySelectorAll('[data-del]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); confirmDeleteInvoice(btn.getAttribute('data-del'), btn.getAttribute('data-num')); });
  });
  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship')); });
  });

  renderMisaPagination('invPaginationBar', {
    total: sliced.total,
    page: state.page,
    pageSize: state.pageSize,
    storageKey: meta.pageSizeKey,
    label: meta.pageLabel,
    scrollTarget: '#invTableScroll',
    onPageChange: (p) => { state.page = p; renderAll(); },
    onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderAll(); }
  });
}

function renderLedgerSummary(items) {
  const foot = document.getElementById('invLedgerFoot');
  if (!foot) return;

  let impCount = 0, expCount = 0, totalUsd = 0, totalVnd = 0, usdCount = 0, vndCount = 0;
  let totalPkgs = 0, totalNw = 0, totalGw = 0;

  items.forEach(r => {
    if (String(r.status || '').toLowerCase().includes('cancel')) return;
    if (r.shipmentType === 'Import') impCount++;
    else if (r.shipmentType === 'Export') expCount++;
    totalPkgs += Number(r._packages || 0);
    totalNw += Number(r._netWeight || 0);
    totalGw += Number(r._grossWeight || 0);
    const val = Number(r.totalValue || 0);
    if (String(r.currency || 'USD').toUpperCase() === 'VND') {
      totalVnd += val; vndCount++;
    } else {
      totalUsd += val; usdCount++;
    }
  });

  if (currentDocType === 'PackingList') {
    foot.innerHTML = `
      <div class="uwx-ledger-metrics">
        <span class="uwx-ledger-metric">Tổng Packing List: <strong>${items.length}</strong> <span>(Nhập: ${impCount} · Xuất: ${expCount})</span></span>
        <span class="uwx-ledger-metric">Tổng số kiện: <strong>${totalPkgs.toLocaleString('vi-VN')} kiện</strong></span>
        <span class="uwx-ledger-metric is-in">Tổng NW: <strong>${totalNw.toLocaleString('vi-VN')} kg</strong></span>
        <span class="uwx-ledger-metric">Tổng GW: <strong>${totalGw.toLocaleString('vi-VN')} kg</strong></span>
      </div>
      <div style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp dòng để xem chi tiết phiếu đóng gói</div>
    `;
    return;
  }

  foot.innerHTML = `
    <div class="uwx-ledger-metrics">
      <span class="uwx-ledger-metric">Tổng hóa đơn: <strong>${items.length}</strong> <span>(Nhập: ${impCount} · Xuất: ${expCount})</span></span>
      ${usdCount > 0 || vndCount === 0 ? `<span class="uwx-ledger-metric is-in">Tổng giá trị USD (${usdCount}): <strong>$${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>` : ''}
      ${vndCount > 0 ? `<span class="uwx-ledger-metric">Tổng giá trị VNĐ (${vndCount}): <strong>${Math.round(totalVnd).toLocaleString('vi-VN')} ₫</strong></span>` : ''}
    </div>
    <div style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp dòng để xem chi tiết hóa đơn</div>
  `;
}

function syncToolbarSelection() {
  const count = selectedIds.size;
  const delBtn = document.getElementById('invBtnDelete');
  const selChip = document.getElementById('invSelChip');
  const selText = document.getElementById('invSelText');
  const expText = document.getElementById('invExportText');

  if (delBtn) delBtn.disabled = count === 0;
  if (selChip && selText) {
    selChip.style.display = count > 0 ? 'inline-flex' : 'none';
    selText.textContent = `${count} đã chọn`;
  }
  if (expText) expText.textContent = count > 0 ? `Xuất Excel (${count})` : 'Xuất Excel';
}

// ─── Excel Export ─────────────────────────────────────────────────────────────
function exportInvoicesExcel() {
  const meta = getMeta();
  const filtered = getFilteredRecords();
  const list = selectedIds.size > 0 ? filtered.filter(r => selectedIds.has(r.id)) : filtered;
  if (!list.length) {
    toast(`Không có dữ liệu ${meta.pageLabel} để xuất`, 'warning');
    return;
  }

  const isPacking = currentDocType === 'PackingList';
  const headers = isPacking
    ? ['STT', 'Số Packing List', 'Ngày lập', 'Loại hình', 'Mã lô hàng', 'Đối tác', 'Số kiện', 'Net Weight (kg)', 'Gross Weight (kg)', 'Trị giá', 'Tiền tệ', 'Trạng thái']
    : ['STT', 'Số Invoice', 'Ngày lập', 'Phân loại', 'Loại hình', 'Mã lô hàng', 'Đối tác', 'Điều kiện TT', 'Tiền tệ', 'Tổng tiền', 'Trạng thái'];

  const rows = list.map((r, idx) => {
    const flowTxt = r.shipmentType === 'Export' ? 'Xuất khẩu' : r.shipmentType === 'Import' ? 'Nhập khẩu' : '';
    const stTxt = getStatusInfo(r.status).label;
    if (isPacking) {
      return [
        idx + 1, r.invoiceNumber || '', fmtDate(r.invoiceDate), flowTxt, r.shipmentCode || '', r.partnerName || '',
        Number(r._packages || 0), Number(r._netWeight || 0), Number(r._grossWeight || 0),
        Number(r.totalValue || 0), r.currency || 'USD', stTxt
      ];
    }
    return [
      idx + 1, r.invoiceNumber || '', fmtDate(r.invoiceDate), r.type || 'CommercialInvoice', flowTxt,
      r.shipmentCode || '', r.partnerName || '', r.paymentTerms || '', r.currency || 'USD',
      Number(r.totalValue || 0), stTxt
    ];
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  if (typeof window.XLSX !== 'undefined') {
    const wb = window.XLSX.utils.book_new();
    const ws = window.XLSX.utils.aoa_to_sheet([headers, ...rows]);
    ws['!cols'] = headers.map(() => ({ wch: 18 }));
    window.XLSX.utils.book_append_sheet(wb, ws, meta.excelSheet);
    window.XLSX.writeFile(wb, `${meta.excelPrefix}_${dateStamp}.xlsx`);
    toast(`Đã xuất ${list.length} ${meta.pageLabel} ra Excel (.xlsx)!`, 'success');
    return;
  }

  const csv = '\uFEFF' + [headers, ...rows].map(row => row.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: `${meta.excelPrefix}_${dateStamp}.csv` });
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
  toast(`Đã xuất ${list.length} ${meta.pageLabel} ra CSV!`, 'success');
}

// ─── Event Wiring ─────────────────────────────────────────────────────────────
function bindEvents() {
  const meta = getMeta();

  document.getElementById('invBtnAdd')?.addEventListener('click', () => openCreateInvoiceModal(null, currentDocType));
  document.getElementById('invBtnRefresh')?.addEventListener('click', loadInvoices);
  document.getElementById('invBtnExportExcel')?.addEventListener('click', exportInvoicesExcel);

  document.getElementById('invBtnClearSel')?.addEventListener('click', () => {
    selectedIds.clear();
    renderAll();
  });

  document.getElementById('invBtnDelete')?.addEventListener('click', async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    if (ids.length === 1) {
      const rec = allRecords.find(r => r.id === ids[0]);
      await confirmDeleteInvoice(ids[0], rec?.invoiceNumber || '');
      return;
    }
    const ok = await showConfirm({
      title: `Xóa ${ids.length} ${meta.pageLabel}`,
      message: `Bạn có chắc chắn muốn xóa ${ids.length} chứng từ đã chọn không? Hành động này không thể hoàn tác.`,
      type: 'danger',
      confirmText: `Xóa ${ids.length} mục`,
      cancelText: 'Hủy bỏ'
    });
    if (!ok) return;
    try {
      for (const id of ids) await api.delete(`/api/invoices/${id}`);
      toast(`Đã xóa ${ids.length} ${meta.pageLabel}!`, 'success');
      selectedIds.clear();
      await loadInvoices();
    } catch (err) {
      toast(`Lỗi xóa: ${err.message}`, 'error');
    }
  });

  // Flow Segmented Buttons
  document.querySelectorAll('#invFlowSeg .uwx-seg-item').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#invFlowSeg .uwx-seg-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.flowFilter = btn.getAttribute('data-flow') || 'ALL';
      state.page = 1;
      renderAll();
    });
  });

  document.getElementById('invQuickSort')?.addEventListener('change', (e) => {
    const [col, dir] = String(e.target.value || 'invoiceDate:desc').split(':');
    state.sortCol = col;
    state.sortDir = dir || 'desc';
    state.page = 1;
    renderAll();
  });

  // Search Input
  const searchInp = document.getElementById('invSearchInput');
  const clearBtn = document.getElementById('invBtnClearSearch');
  let timer;
  searchInp?.addEventListener('input', () => {
    clearBtn?.classList.toggle('visible', searchInp.value.trim().length > 0);
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.keyword = searchInp.value;
      state.page = 1;
      renderAll();
    }, 120);
  });
  clearBtn?.addEventListener('click', () => {
    if (searchInp) { searchInp.value = ''; searchInp.focus(); }
    clearBtn.classList.remove('visible');
    state.keyword = '';
    state.page = 1;
    renderAll();
  });

  document.getElementById('invPartnerSelect')?.addEventListener('change', (e) => {
    state.partnerFilter = e.target.value || '';
    state.page = 1;
    renderAll();
  });
  document.getElementById('invSubTypeSelect')?.addEventListener('change', (e) => {
    state.subTypeFilter = e.target.value || '';
    state.page = 1;
    renderAll();
  });
  document.getElementById('invStatusSelect')?.addEventListener('change', (e) => {
    state.statusFilter = e.target.value || '';
    state.page = 1;
    renderAll();
  });

  const fromEl = document.getElementById('invDateFrom');
  const toEl = document.getElementById('invDateTo');
  const rangeBox = document.getElementById('invDateRangeBox');
  const onDateChange = () => {
    state.dateFrom = fromEl?.value || '';
    state.dateTo = toEl?.value || '';
    state.preset = '';
    rangeBox?.classList.toggle('is-invalid', Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo));
    state.page = 1;
    renderAll();
  };
  fromEl?.addEventListener('change', onDateChange);
  toEl?.addEventListener('change', onDateChange);

  // Date Presets
  document.querySelectorAll('.uwx-preset-chip[data-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.getAttribute('data-preset');
      if (state.preset === p) {
        state.preset = ''; state.dateFrom = ''; state.dateTo = '';
      } else {
        const now = new Date();
        const y = now.getFullYear();
        state.preset = p;
        if (p === 'month') {
          const m = String(now.getMonth() + 1).padStart(2, '0');
          const last = new Date(y, now.getMonth() + 1, 0).getDate();
          state.dateFrom = `${y}-${m}-01`;
          state.dateTo = `${y}-${m}-${String(last).padStart(2, '0')}`;
        } else if (p === 'quarter') {
          const qStart = Math.floor(now.getMonth() / 3) * 3;
          state.dateFrom = toLocalYmd(new Date(y, qStart, 1));
          state.dateTo = toLocalYmd(new Date(y, qStart + 3, 0));
        } else if (p === 'year') {
          state.dateFrom = `${y}-01-01`;
          state.dateTo = `${y}-12-31`;
        }
      }
      if (fromEl) fromEl.value = state.dateFrom;
      if (toEl) toEl.value = state.dateTo;
      rangeBox?.classList.remove('is-invalid');
      state.page = 1;
      renderAll();
    });
  });

  // Reset Filters
  document.getElementById('invBtnResetFilters')?.addEventListener('click', () => {
    Object.assign(state, {
      keyword: '', flowFilter: 'ALL', subTypeFilter: '', partnerFilter: '', statusFilter: '',
      dateFrom: '', dateTo: '', preset: '', page: 1
    });
    if (searchInp) searchInp.value = '';
    clearBtn?.classList.remove('visible');
    document.querySelectorAll('#invFlowSeg .uwx-seg-item').forEach(b => b.classList.toggle('active', b.getAttribute('data-flow') === 'ALL'));
    if (document.getElementById('invPartnerSelect')) document.getElementById('invPartnerSelect').value = '';
    if (document.getElementById('invSubTypeSelect')) document.getElementById('invSubTypeSelect').value = '';
    if (document.getElementById('invStatusSelect')) document.getElementById('invStatusSelect').value = '';
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';
    rangeBox?.classList.remove('is-invalid');
    renderAll();
  });

  // Column Popover
  const colBtn = document.getElementById('invBtnCols');
  const colPop = document.getElementById('invColPopover');
  const colList = document.getElementById('invColList');
  const renderColOpts = () => {
    if (!colList) return;
    colList.innerHTML = state.cols.map(c => `
      <label class="uwx-col-option">
        <input type="checkbox" value="${esc(c.key)}" ${c.visible ? 'checked' : ''}>
        <span>${esc(c.label)}</span>
      </label>
    `).join('');
  };

  colBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    renderColOpts();
    colPop?.classList.toggle('open');
  });
  colPop?.addEventListener('click', e => e.stopPropagation());

  document.getElementById('invBtnApplyCols')?.addEventListener('click', () => {
    const checked = Array.from(colList.querySelectorAll('input[type="checkbox"]:checked')).map(i => i.value);
    if (checked.length < MIN_VISIBLE_COLS) {
      toast(`Cần hiển thị tối thiểu ${MIN_VISIBLE_COLS} cột`, 'warning');
      return;
    }
    state.cols.forEach(c => { c.visible = checked.includes(c.key); });
    saveCols(meta, state.cols);
    colPop?.classList.remove('open');
    renderAll();
  });

  document.getElementById('invBtnResetCols')?.addEventListener('click', () => {
    state.cols = meta.columns.map(c => ({ ...c }));
    saveCols(meta, state.cols);
    colPop?.classList.remove('open');
    renderAll();
  });

  const onOut = (e) => {
    if (colPop?.classList.contains('open') && !e.target.closest('#invColWrap')) colPop.classList.remove('open');
  };
  document.addEventListener('click', onOut);
  docCleanupFn = () => { document.removeEventListener('click', onOut); };
}

// ─── Detail Slide-Over Drawer (Chuẩn Sales Contract) ─────────────────────────
async function viewInvoiceDetail(id) {
  try {
    const res = await api.get(`/api/invoices/${id}`);
    const inv = res.data;
    if (!inv) return;

    const isPacking = inv.type === 'PackingList' || currentDocType === 'PackingList';
    const pk = parsePackingMeta(inv);
    const curr = String(inv.currency || 'USD').toUpperCase();
    const stInfo = getStatusInfo(inv.status);
    const items = inv.items || [];

    const itemsRows = items.map((it, idx) => {
      const codeTrim = String(it.productCode || '').trim().toLowerCase();
      const descTrim = String(it.description || '').trim();
      const displayDesc = (descTrim && descTrim.toLowerCase() !== codeTrim)
        ? descTrim
        : (it.productName || descTrim || '—');
      return `
      <tr>
        <td style="text-align:center; color:var(--text-muted); white-space:nowrap;">${idx + 1}</td>
        <td style="white-space:nowrap;"><strong style="font-family:var(--font-mono); color:var(--brand-primary);">${esc(it.productCode || '—')}</strong></td>
        <td style="min-width:260px; line-height:1.45;">${esc(displayDesc)}</td>
        <td style="text-align:right; font-family:var(--font-mono); white-space:nowrap;">${Number(it.quantity || 0).toLocaleString('vi-VN')}</td>
        <td style="text-align:center; white-space:nowrap;">${esc(it.unit || 'kg')}</td>
        <td style="text-align:right; font-family:var(--font-mono); white-space:nowrap;">${fmtMoney(it.unitPrice || 0, curr, 4)}</td>
        <td style="text-align:right; font-family:var(--font-mono); font-weight:700; color:var(--amis-green); white-space:nowrap;">${fmtMoney(it.totalAmount || ((it.quantity || 0) * (it.unitPrice || 0)), curr, 2)}</td>
      </tr>
    `;
    }).join('');

    const titleHtml = `<span class="sdw-badge">${isPacking ? 'Packing List' : 'Invoice'}</span><span>${esc(inv.invoiceNumber || 'Chi tiết chứng từ')}</span>`;
    const bodyHtml = `
      <div class="invx-drw-wrap">
        <div class="invx-drw-hero">
          <div>
            <div class="invx-drw-kicker">${isPacking ? 'PHIẾU ĐÓNG GÓI HÀNG HÓA (PACKING LIST)' : 'HÓA ĐƠN THƯƠNG MẠI (COMMERCIAL INVOICE)'}</div>
            <div class="invx-drw-num">${esc(inv.invoiceNumber || '—')}</div>
          </div>
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            ${docTypeBadge(inv.type)}
            <span class="sct-status ${stInfo.cls}">${esc(stInfo.label)}</span>
          </div>
        </div>

        <div class="invx-drw-grid">
          <div class="invx-drw-kv"><span class="invx-drw-k">Ngày lập</span><span class="invx-drw-v" style="font-family:var(--font-mono);">${fmtDate(inv.invoiceDate)}</span></div>
          <div class="invx-drw-kv"><span class="invx-drw-k">Mã lô hàng</span><span class="invx-drw-v">${inv.shipmentCode ? `<button type="button" class="sct-ship-pill" id="invDrwGotoShip">${esc(inv.shipmentCode)}</button>` : '—'}</span></div>
          <div class="invx-drw-kv"><span class="invx-drw-k">Đối tác</span><span class="invx-drw-v">${esc(inv.partnerName || '—')}</span></div>
          <div class="invx-drw-kv"><span class="invx-drw-k">Tiền tệ / TT</span><span class="invx-drw-v">${esc(curr)}${inv.paymentTerms ? ` · ${esc(inv.paymentTerms)}` : ''}</span></div>
          ${isPacking ? `
            <div class="invx-drw-kv"><span class="invx-drw-k">Tổng số kiện</span><span class="invx-drw-v" style="font-family:var(--font-mono);">${pk.packages.toLocaleString('vi-VN')} kiện</span></div>
            <div class="invx-drw-kv"><span class="invx-drw-k">NW / GW</span><span class="invx-drw-v" style="font-family:var(--font-mono);">${pk.netWeight.toLocaleString('vi-VN')} / ${pk.grossWeight.toLocaleString('vi-VN')} kg</span></div>
          ` : ''}
        </div>

        <div class="invx-drw-tbl-wrap">
          <table class="invx-drw-tbl">
            <thead>
              <tr>
                <th style="width:40px; text-align:center;">#</th>
                <th style="width:1%;">Mã hàng</th>
                <th>Mô tả mặt hàng</th>
                <th style="width:1%; text-align:right;">Số lượng</th>
                <th style="width:1%; text-align:center;">ĐVT</th>
                <th style="width:1%; text-align:right;">Đơn giá</th>
                <th style="width:1%; text-align:right;">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              ${itemsRows || '<tr><td colspan="7" style="text-align:center; padding:22px; color:var(--text-muted);">Không có chi tiết dòng hàng</td></tr>'}
            </tbody>
          </table>
        </div>

        <div class="invx-drw-totals">
          <div class="invx-drw-tot-row"><span>Tiền hàng:</span><strong>${fmtMoney(inv.subTotal ?? inv.totalValue ?? 0, curr)}</strong></div>
          ${inv.discount ? `<div class="invx-drw-tot-row"><span>Chiết khấu:</span><strong>-${fmtMoney(inv.discount, curr)}</strong></div>` : ''}
          ${inv.otherCharges ? `<div class="invx-drw-tot-row"><span>Phí khác:</span><strong>+${fmtMoney(inv.otherCharges, curr)}</strong></div>` : ''}
          <div class="invx-drw-tot-row is-grand"><span>TỔNG CỘNG:</span><strong>${fmtMoney(inv.totalValue ?? 0, curr)}</strong></div>
        </div>
      </div>
    `;

    const footerHtml = `
      <div class="sdw-footer-left"></div>
      <div class="sdw-footer-right">
        <button type="button" class="uwx-btn" id="invDrwDownload">
          <i data-lucide="download"></i> Tải file đính kèm
        </button>
        <button type="button" class="uwx-btn uwx-btn-primary" onclick="window.closeModal()">Đóng</button>
      </div>
    `;

    openDrawer(titleHtml, bodyHtml, footerHtml, 'min(980px, 94vw)');
    refreshIcons();

    document.getElementById('invDrwDownload')?.addEventListener('click', () => downloadInvoiceDoc(inv.id));
    document.getElementById('invDrwGotoShip')?.addEventListener('click', () => {
      closeModal();
      if (inv.shipmentId) window.appNavigateTo?.('shipment-detail', inv.shipmentId);
    });
  } catch (err) {
    toast(`Lỗi: ${err.message}`, 'error');
  }
}

// ─── Create Invoice / Packing List / Sales Contract Drawer (Preserved 100%) ──
window.xnkCreateInvoiceModal = openCreateInvoiceModal;
export async function openCreateInvoiceModal(defaultShipmentId = null, forceType = null, onSuccessCallback = null, options = {}) {
  let shipments = [], existingInvoices = [], suppliers = [], customers = [];
  try {
    const [s, invRes, supRes, custRes] = await Promise.all([
      api.get('/api/shipments?pageSize=200'),
      api.get('/api/invoices?pageSize=500').catch(() => ({ data: [] })),
      api.get('/api/suppliers?pageSize=200').catch(() => ({ data: [] })),
      api.get('/api/customers?pageSize=200').catch(() => ({ data: [] }))
    ]);
    shipments = s.data?.items || s.data || [];
    existingInvoices = invRes.data?.items || invRes.data || [];
    suppliers = supRes.data?.items || supRes.data || [];
    customers = custRes.data?.items || custRes.data || [];
  } catch {}

  const docToCreate = forceType || currentDocType;
  const isPacking   = docToCreate === 'PackingList';
  const isSales     = docToCreate === 'SalesContract';
  const isInvoiceMode = !isPacking && !isSales;
  const docLabel    = isPacking ? 'Packing List' : isSales ? 'Hợp đồng (Sales Contract)' : 'Hóa đơn (Invoice)';

  const getPolicyForShipment = (ship) => {
    if (options?.partnerPolicy && defaultShipmentId && ship && String(ship.id).toLowerCase() === String(defaultShipmentId).toLowerCase()) {
      return options.partnerPolicy;
    }
    if (!ship) return { dualInvoice: false, depositPercent: 30, tolerancePercent: 10 };
    const isExp = String(ship.type || '').toLowerCase() === 'export';
    const partner = isExp
      ? customers.find(c => String(c.id).toLowerCase() === String(ship.customerId || '').toLowerCase())
      : suppliers.find(s => String(s.id).toLowerCase() === String(ship.supplierId || '').toLowerCase());
    return resolvePartnerInvoicePolicy(partner);
  };

  const getShipmentTrueInvoices = (shipId) => {
    const sid = String(shipId || '').toLowerCase();
    if (!sid) return [];
    return existingInvoices.filter(i =>
      String(i.shipmentId || '').toLowerCase() === sid &&
      i.type !== 'PackingList' && i.type !== 'SalesContract' && i.type !== 'BillOfLading'
    );
  };

  const canAddDocForShipment = (shipId, checkType) => {
    const sid = String(shipId || '').toLowerCase();
    if (!sid) return true;
    const ship = shipments.find(s => String(s.id).toLowerCase() === sid);
    if (checkType === 'SalesContract') {
      return !existingInvoices.some(i => String(i.shipmentId || '').toLowerCase() === sid && i.type === 'SalesContract');
    }
    if (checkType === 'PackingList') {
      return !existingInvoices.some(i => String(i.shipmentId || '').toLowerCase() === sid && i.type === 'PackingList');
    }
    const existing = getShipmentTrueInvoices(sid);
    const policy = getPolicyForShipment(ship);
    if (!policy.dualInvoice) {
      return existing.length === 0;
    }
    if (existing.length >= 2) return false;
    if (checkType === 'ProformaInvoice') return !existing.some(i => i.type === 'ProformaInvoice');
    if (checkType === 'CommercialInvoice') return !existing.some(i => i.type === 'CommercialInvoice');
    return existing.length < 2;
  };

  const getRecommendedInvoiceType = (shipId) => {
    if (!isInvoiceMode) return docToCreate;
    const existing = getShipmentTrueInvoices(shipId);
    const ship = shipments.find(s => String(s.id).toLowerCase() === String(shipId || '').toLowerCase());
    const policy = getPolicyForShipment(ship);
    if (policy.dualInvoice) {
      const hasPI = existing.some(i => i.type === 'ProformaInvoice');
      const hasCI = existing.some(i => i.type === 'CommercialInvoice');
      if (forceType === 'ProformaInvoice' && !hasPI) return 'ProformaInvoice';
      if (forceType === 'CommercialInvoice' && !hasCI) return 'CommercialInvoice';
      if (!hasPI) return 'ProformaInvoice';
      if (!hasCI) return 'CommercialInvoice';
    }
    return forceType === 'ProformaInvoice' ? 'ProformaInvoice' : 'CommercialInvoice';
  };

  if (defaultShipmentId) {
    const target = shipments.find(s => String(s.id).toLowerCase() === String(defaultShipmentId).toLowerCase());
    if (target && (target.status === 'Completed' || target.status === 'Cancelled')) {
      toast(`Lô hàng ${target.shipmentCode} đã [${target.status === 'Completed' ? 'Hoàn thành' : 'Hủy'}] và bị KHÓA. Không thể thêm chứng từ mới!`, 'warning');
      return;
    }
    if (!canAddDocForShipment(defaultShipmentId, isInvoiceMode ? 'Invoice' : docToCreate)) {
      const pol = getPolicyForShipment(target);
      toast(pol.dualInvoice && isInvoiceMode
        ? 'Lô hàng này đã lập đủ 2/2 hóa đơn (Proforma + Commercial)! Hãy xóa bản cũ nếu cần lập lại.'
        : `Mỗi lô hàng chỉ được phép có 1 ${docLabel}! Vui lòng xóa chứng từ hiện tại nếu muốn lập lại.`, 'warning');
      return;
    }
  }

  const initialRecType = defaultShipmentId ? getRecommendedInvoiceType(defaultShipmentId) : docToCreate;
  const numLabel = isPacking ? 'Số Packing List' : isSales ? 'Số Hợp Đồng' : 'Số Invoice';
  const typeOpts = isPacking
    ? `<option value="PackingList" selected>Packing List</option>`
    : isSales
    ? `<option value="SalesContract" selected>Sales Contract</option>`
    : `<option value="CommercialInvoice" ${initialRecType === 'CommercialInvoice' ? 'selected' : ''}>Commercial Invoice (Hóa đơn thương mại)</option>
       <option value="ProformaInvoice" ${initialRecType === 'ProformaInvoice' ? 'selected' : ''}>Proforma Invoice (Hóa đơn chiếu lệ / Đặt cọc)</option>
       <option value="DebitNote">Debit Note</option>`;

  const activeShipments = shipments.filter(s => {
    if (defaultShipmentId && String(s.id).toLowerCase() === String(defaultShipmentId).toLowerCase()) return true;
    if (s.status === 'Completed' || s.status === 'Cancelled') return false;
    return canAddDocForShipment(s.id, isInvoiceMode ? 'Invoice' : docToCreate);
  });

  const shipOpts = activeShipments.map(s => {
    const pol = getPolicyForShipment(s);
    const curCnt = isInvoiceMode ? getShipmentTrueInvoices(s.id).length : 0;
    const suffix = isInvoiceMode && pol.dualInvoice ? ` [2 HĐ: ${curCnt}/2]` : '';
    return `
      <option value="${s.id}" ${defaultShipmentId && String(s.id).toLowerCase() === String(defaultShipmentId).toLowerCase() ? 'selected' : ''}>
        ${esc(s.shipmentCode)} – ${esc(s.supplierName || s.customerName || '')} (${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'})${suffix}
      </option>
    `;
  }).join('');

  const badgeText = isPacking ? 'Packing List' : isSales ? 'Contract' : 'Invoice';
  const drawerTitleText = isPacking ? 'Lập Packing List Mới' : isSales ? 'Lập Hợp Đồng Mới' : 'Lập Hóa Đơn Mới';
  const drawerTitleHtml = `<span class="sdw-badge">${badgeText}</span><span>${drawerTitleText}</span>`;

  const drawerBodyHtml = `
    <form id="create-invoice-form" class="sdw-form" autocomplete="off">
      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">1. Thông tin chứng từ</span>
          <span class="sdw-section-sub" id="inv-policy-sub">${isInvoiceMode ? 'Hỗ trợ 1 CI hoặc 2 HĐ (PI + CI) tùy chính sách đối tác' : `Tối đa 1 ${docLabel} cho mỗi lô hàng`}</span>
        </div>
        <div class="sdw-grid-2" style="margin-bottom:10px;">
          <div class="sdw-field">
            <label class="sdw-label required">${numLabel}</label>
            <input type="text" id="inv-num" class="sdw-input" required style="font-weight:600;" autocomplete="off">
          </div>
          <div class="sdw-field">
            <label class="sdw-label required">Ngày Lập</label>
            <input type="date" id="inv-date" class="sdw-input" required value="${new Date().toISOString().slice(0, 10)}">
          </div>
        </div>
        <div class="sdw-grid-2">
          <div class="sdw-field">
            <label class="sdw-label required">Lô Hàng Liên Quan</label>
            <select id="inv-shipment" class="sdw-select" required ${defaultShipmentId ? 'disabled' : ''}>
              <option value="">-- Chọn lô hàng phù hợp --</option>
              ${shipOpts}
            </select>
            <div id="inv-shipment-locked-hint" class="sdw-hint" style="display:none; color:#dc2626; font-weight:600;"></div>
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Phân Loại Chứng Từ</label>
            <select id="inv-type" class="sdw-select">${typeOpts}</select>
          </div>
        </div>
      </div>

      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">2. Tài liệu đính kèm</span>
          <span class="sdw-section-sub">Lưu tự động vào Kho chứng từ</span>
        </div>
        <div class="sdw-file-drop">
          <input type="file" id="inv-file" class="sdw-input" accept=".pdf,.xlsx,.xlsm,.xls,.docx,.doc,.png,.jpg,.jpeg,.webp" style="height:auto; padding:6px 8px;">
          <span class="sdw-hint">Hỗ trợ tệp PDF, hình ảnh scan, Excel, Word...</span>
        </div>
      </div>

      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">3. Chi tiết hàng hóa &amp; số lượng trên chứng từ</span>
          <span class="sdw-section-sub">${isInvoiceMode ? 'Có thể điều chỉnh số lượng / đơn giá thực tế theo từng bản PI hoặc CI' : 'Tự động đồng bộ từ danh sách hàng hóa'}</span>
        </div>
        <div class="invx-drw-tbl-wrap">
          <table class="invx-drw-tbl">
            <thead><tr>
              <th>Mặt Hàng</th>
              <th style="text-align:right">${isInvoiceMode ? 'Số lượng (kg)' : 'Net Weight'}</th>
              <th style="text-align:right">Gross Weight</th>
              <th style="text-align:right">Đơn Giá</th>
              <th style="text-align:right">Thành Tiền</th>
            </tr></thead>
            <tbody id="inv-items-body">
              <tr><td colspan="5" style="text-align:center; padding:16px; color:var(--text-muted);">Vui lòng chọn lô hàng...</td></tr>
            </tbody>
          </table>
        </div>
        <div id="inv-live-variance" style="display:none;"></div>
      </div>
    </form>
  `;

  const drawerFooterHtml = `
    <div class="sdw-footer-left">Kéo bôi đen văn bản thoải mái — nhấn Hủy hoặc ✕ để đóng</div>
    <div class="sdw-footer-right">
      <button type="button" class="uwx-btn" id="btn-cancel-inv">Hủy</button>
      <button type="submit" form="create-invoice-form" class="uwx-btn uwx-btn-primary" id="btn-submit-inv">
        <i data-lucide="check"></i>
        <span>${isPacking ? 'Lập Packing List' : isSales ? 'Lập Hợp Đồng' : 'Lập Hóa Đơn'}</span>
      </button>
    </div>
  `;

  openDrawer(drawerTitleHtml, drawerBodyHtml, drawerFooterHtml, '780px');
  refreshIcons();

  document.getElementById('btn-cancel-inv')?.addEventListener('click', () => closeModal());

  let activeShipObj = null;
  let activePolicyObj = { dualInvoice: false, depositPercent: 30, tolerancePercent: 10 };

  const updateLiveVariancePreview = () => {
    const varBox = document.getElementById('inv-live-variance');
    if (!varBox) return;
    if (!isInvoiceMode || !activeShipObj) {
      varBox.style.display = 'none';
      return;
    }

    const chosenType = document.getElementById('inv-type')?.value || 'CommercialInvoice';
    const existing = getShipmentTrueInvoices(activeShipObj.id);
    const existingPI = existing.find(i => i.type === 'ProformaInvoice');
    const existingCI = existing.find(i => i.type === 'CommercialInvoice');
    const shipCurr = activeShipObj.currency || 'USD';

    const rowArr = Array.from(document.querySelectorAll('#inv-items-body tr[data-productid]'));
    const curQty = rowArr.reduce((s, r) => s + Number(r.dataset.qty || 0), 0);
    const curVal = rowArr.reduce((s, r) => s + (Number(r.dataset.qty || 0) * Number(r.dataset.price || 0)), 0);

    // Only show comparison preview when counterpart exists (e.g., creating CI while PI exists, or creating PI while CI exists)
    const counterpartPI = chosenType === 'CommercialInvoice' ? existingPI : null;
    const counterpartCI = chosenType === 'ProformaInvoice' ? existingCI : null;
    if (!counterpartPI && !counterpartCI) {
      if (activePolicyObj.dualInvoice) {
        const depAmt = (curVal * activePolicyObj.depositPercent) / 100;
        varBox.className = 'invx-live-var';
        varBox.style.display = 'flex';
        varBox.innerHTML = `
          <div style="font-weight:700; color:var(--brand-primary);">Chính sách đối tác: Thanh toán 2 đợt (Proforma + Commercial)</div>
          <div>• Tổng SL đang nhập: <strong>${curQty.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} kg</strong> · Tổng tiền: <strong>${fmtMoney(curVal, shipCurr, 2)}</strong></div>
          <div>• Đặt cọc đợt 1 (${activePolicyObj.depositPercent}%): <strong>${fmtMoney(depAmt, shipCurr, 2)}</strong> · Biên độ dung sai hợp đồng cho phép: <strong>±${activePolicyObj.tolerancePercent}%</strong></div>
        `;
      } else {
        varBox.style.display = 'none';
      }
      return;
    }

    const mockCurrent = { totalQuantity: curQty, totalValue: curVal };
    const cmp = computeDualInvoiceComparison({
      pi: chosenType === 'ProformaInvoice' ? mockCurrent : counterpartPI,
      ci: chosenType === 'CommercialInvoice' ? mockCurrent : counterpartCI,
      policy: activePolicyObj
    });

    const signQty = cmp.qtyDiff >= 0 ? '+' : '';
    const signVal = cmp.valDiff >= 0 ? '+' : '';
    varBox.className = `invx-live-var ${cmp.isWithinTolerance ? 'is-ok' : 'is-over'}`;
    varBox.style.display = 'flex';
    varBox.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
        <strong style="color:${cmp.isWithinTolerance ? '#047857' : '#b91c1c'};">
          ${cmp.isWithinTolerance ? '✓ Hợp lệ trong biên độ dung sai' : '⚠ CẢNH BÁO: Vượt biên độ dung sai hợp đồng'} (±${cmp.tolerancePercent}%)
        </strong>
        <span style="font-family:var(--font-mono); font-weight:700; color:${cmp.qtyExceeded ? '#dc2626' : '#059669'};">
          Độ lệch SL: ${signQty}${cmp.qtyDiffPct.toFixed(2)}%
        </span>
      </div>
      <div>• Số lượng: Proforma <strong>${cmp.pi.quantity.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} kg</strong> → Commercial <strong>${cmp.ci.quantity.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} kg</strong> (chênh <strong>${signQty}${cmp.qtyDiff.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} kg</strong>)</div>
      <div>• Giá trị: Proforma <strong>${fmtMoney(cmp.pi.value, shipCurr, 2)}</strong> → Commercial <strong>${fmtMoney(cmp.ci.value, shipCurr, 2)}</strong> (lệch <strong>${signVal}${cmp.valDiffPct.toFixed(2)}%</strong>)</div>
      <div>• Thanh toán: Đợt 1 (${cmp.depositPercent}% PI) = <strong>${fmtMoney(cmp.depositAmount, shipCurr, 2)}</strong> → <strong>Còn lại Đợt 2: ${fmtMoney(cmp.balanceAmount, shipCurr, 2)}</strong></div>
    `;
  };

  const syncTypeOptionsForShipment = (ship) => {
    if (!isInvoiceMode) return;
    const typeSel = document.getElementById('inv-type');
    const subEl = document.getElementById('inv-policy-sub');
    if (!typeSel || !ship) return;

    const pol = getPolicyForShipment(ship);
    activePolicyObj = pol;
    const existing = getShipmentTrueInvoices(ship.id);
    const hasPI = existing.some(i => i.type === 'ProformaInvoice');
    const hasCI = existing.some(i => i.type === 'CommercialInvoice');

    if (subEl) {
      subEl.textContent = pol.dualInvoice
        ? `Đối tác áp dụng 2 HĐ (PI + CI) · Cọc ${pol.depositPercent}% · Dung sai ±${pol.tolerancePercent}%`
        : 'Đối tác áp dụng 1 Hóa đơn thương mại (Commercial Invoice) / lô';
    }

    const optCI = typeSel.querySelector('option[value="CommercialInvoice"]');
    const optPI = typeSel.querySelector('option[value="ProformaInvoice"]');
    if (optCI) {
      optCI.disabled = hasCI;
      optCI.textContent = hasCI ? 'Commercial Invoice (đã lập)' : 'Commercial Invoice (Hóa đơn thương mại)';
    }
    if (optPI) {
      optPI.disabled = hasPI;
      optPI.textContent = hasPI ? 'Proforma Invoice (đã lập)' : 'Proforma Invoice (Hóa đơn chiếu lệ / Đặt cọc)';
    }
    const rec = getRecommendedInvoiceType(ship.id);
    if (typeSel.querySelector(`option[value="${rec}"]`) && !typeSel.querySelector(`option[value="${rec}"]`).disabled) {
      typeSel.value = rec;
    }
  };

  const loadItems = async (shipId) => {
    const tb = document.getElementById('inv-items-body');
    const lockedHint = document.getElementById('inv-shipment-locked-hint');
    const submitBtn = document.getElementById('btn-submit-inv');
    if (!tb) return;

    if (!shipId) {
      activeShipObj = null;
      if (lockedHint) lockedHint.style.display = 'none';
      if (submitBtn) submitBtn.disabled = false;
      tb.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:14px; color:var(--text-muted);">Vui lòng chọn lô hàng...</td></tr>`;
      updateLiveVariancePreview();
      return;
    }

    const ship = shipments.find(s => String(s.id).toLowerCase() === String(shipId).toLowerCase());
    activeShipObj = ship || null;
    if (ship) syncTypeOptionsForShipment(ship);

    const shipCurr = ship?.currency || 'USD';
    if (ship && (ship.status === 'Completed' || ship.status === 'Cancelled')) {
      if (lockedHint) {
        lockedHint.style.display = 'block';
        lockedHint.textContent = `Lô hàng ${ship.shipmentCode} đã [${ship.status === 'Completed' ? 'Hoàn thành' : 'Hủy'}] và bị KHÓA.`;
      }
      if (submitBtn) submitBtn.disabled = true;
      tb.innerHTML = `<tr><td colspan="5" style="text-align:center; color:var(--amis-red); padding:16px; font-weight:600;">Lô hàng đã chốt sổ — không thể lập thêm chứng từ.</td></tr>`;
      return;
    }
    if (lockedHint) lockedHint.style.display = 'none';
    if (submitBtn) submitBtn.disabled = false;

    tb.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:14px; color:var(--text-muted);">Đang tải sản phẩm từ lô hàng...</td></tr>`;
    try {
      let its = (ship && Array.isArray(ship.items) && ship.items.length > 0) ? ship.items : null;
      if (!its) {
        const r = await api.get(`/api/shipments/${shipId}/items`);
        its = r?.data?.items || r?.data || [];
      }
      if (!its.length) {
        tb.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:14px; color:var(--text-muted);">Lô hàng chưa có mặt hàng nào</td></tr>`;
        return;
      }
      tb.innerHTML = its.map(si => {
        const qty = +si.quantity || 0, gross = +si.grossWeight || 0, net = +(si.netWeight ?? qty) || 0, price = +si.unitPrice || 0;
        let pkgs = +(si.packages || si.numberOfPackages || 0);
        if (!pkgs && si.notes) {
          const m = String(si.notes).match(/(\d+)\s*kiện/i);
          if (m) pkgs = parseInt(m[1], 10);
        }
        const pName = si.productName || si.product?.name || 'Sợi';
        const pSku = si.sku || si.product?.sku || si.productCode || '';
        const pUnit = si.unit || si.product?.unit || 'kg';
        const pId = si.productId || si.id;
        return `<tr data-productid="${esc(pId)}" data-productname="${esc(pName)}" data-sku="${esc(pSku)}" data-qty="${qty}" data-net="${net}" data-gross="${gross}" data-packages="${pkgs}" data-unit="${esc(pUnit)}" data-price="${price}">
          <td><strong>${esc(pSku)}</strong>${pSku ? ' – ' : ''}${esc(pName)}</td>
          <td style="text-align:right; font-family:var(--font-mono);">
            ${isInvoiceMode
              ? `<input type="number" class="invx-inline-num invx-edit-qty" step="any" min="0" value="${qty}">`
              : `${qty.toLocaleString('vi-VN')} ${esc(pUnit)}`}
          </td>
          <td style="text-align:right; font-family:var(--font-mono);">${gross.toLocaleString('vi-VN')} ${esc(pUnit)}</td>
          <td style="text-align:right; font-family:var(--font-mono);">
            ${isInvoiceMode
              ? `<input type="number" class="invx-inline-num invx-edit-price" step="any" min="0" value="${price}">`
              : fmtMoney(price, shipCurr, 4)}
          </td>
          <td class="invx-line-amt" style="text-align:right; font-family:var(--font-mono); font-weight:700; color:var(--amis-green);">${fmtMoney(qty * price, shipCurr, 2)}</td>
        </tr>`;
      }).join('');

      if (isInvoiceMode) {
        tb.querySelectorAll('tr[data-productid]').forEach(tr => {
          const qIn = tr.querySelector('.invx-edit-qty');
          const pIn = tr.querySelector('.invx-edit-price');
          const amtTd = tr.querySelector('.invx-line-amt');
          const recalcRow = () => {
            const q = Math.max(0, parseFloat(qIn?.value) || 0);
            const pr = Math.max(0, parseFloat(pIn?.value) || 0);
            tr.dataset.qty = String(q);
            tr.dataset.net = String(q);
            tr.dataset.price = String(pr);
            if (amtTd) amtTd.textContent = fmtMoney(q * pr, shipCurr, 2);
            updateLiveVariancePreview();
          };
          qIn?.addEventListener('input', recalcRow);
          pIn?.addEventListener('input', recalcRow);
        });
      }
      updateLiveVariancePreview();
    } catch (e) {
      tb.innerHTML = `<tr><td colspan="5" style="text-align:center; color:var(--amis-red); padding:14px;">Lỗi: ${esc(e.message)}</td></tr>`;
    }
  };

  const shipmentSelect = document.getElementById('inv-shipment');
  shipmentSelect?.addEventListener('change', e => loadItems(e.target.value));
  document.getElementById('inv-type')?.addEventListener('change', () => updateLiveVariancePreview());
  if (defaultShipmentId) loadItems(defaultShipmentId);
  else if (shipmentSelect?.value) loadItems(shipmentSelect.value);

  document.getElementById('create-invoice-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const selectedShipId = defaultShipmentId || document.getElementById('inv-shipment')?.value;
    if (!selectedShipId) { toast('Vui lòng chọn lô hàng liên kết!', 'warning'); return; }

    const chosenType = document.getElementById('inv-type').value;
    const ship = shipments.find(s => String(s.id).toLowerCase() === String(selectedShipId).toLowerCase());
    if (ship && (ship.status === 'Completed' || ship.status === 'Cancelled')) {
      toast(`Lô hàng ${ship.shipmentCode} đã hoàn thành (đã khóa). Không thể lập chứng từ!`, 'error');
      return;
    }
    if (!canAddDocForShipment(selectedShipId, chosenType)) {
      const pol = getPolicyForShipment(ship);
      toast(pol.dualInvoice && isInvoiceMode
        ? `Lô hàng này đã có bản ${chosenType === 'ProformaInvoice' ? 'Proforma Invoice' : 'Commercial Invoice'} rồi!`
        : `Mỗi lô hàng chỉ được phép có 1 ${docLabel}!`, 'warning');
      return;
    }

    const rowArr = Array.from(document.querySelectorAll('#inv-items-body tr[data-productid]'));
    const items = rowArr.map(r => ({
      productId: r.dataset.productid,
      productName: r.dataset.productname,
      productCode: r.dataset.sku,
      description: r.dataset.sku,
      quantity: +r.dataset.qty,
      unit: r.dataset.unit,
      unitPrice: +r.dataset.price
    }));
    if (!items.length) { toast('Lô hàng chưa có sản phẩm hoặc chưa chọn lô hàng hợp lệ', 'warning'); return; }

    const totalQtySnapshot = items.reduce((s, it) => s + (+it.quantity || 0), 0);
    const totalValSnapshot = items.reduce((s, it) => s + ((+it.quantity || 0) * (+it.unitPrice || 0)), 0);
    const totalNetSnapshot = rowArr.reduce((s, r) => s + (+r.dataset.net || +r.dataset.qty || 0), 0);
    const totalGrossSnapshot = rowArr.reduce((s, r) => s + (+r.dataset.gross || 0), 0);
    const totalPkgsSnapshot = rowArr.reduce((s, r) => s + (+r.dataset.packages || 0), 0);

    const payload = {
      invoiceNumber: document.getElementById('inv-num').value.trim(),
      invoiceDate:   new Date(document.getElementById('inv-date').value).toISOString(),
      type:          chosenType,
      currency:      ship?.currency || 'USD',
      shipmentId:    selectedShipId,
      notes:         chosenType === 'PackingList'
        ? JSON.stringify({
            totalPackages: totalPkgsSnapshot || ship?.totalPackages || 0,
            netWeight: totalNetSnapshot,
            grossWeight: totalGrossSnapshot || ship?.totalGrossWeight || totalNetSnapshot
          })
        : isInvoiceMode
          ? JSON.stringify({
              invoiceRole: chosenType,
              totalQuantity: totalQtySnapshot,
              totalValue: Number(totalValSnapshot.toFixed(2))
            })
          : null,
      items
    };

    try {
      const created = await api.post('/api/invoices', payload);
      const invoiceId = created?.data?.id;
      const fileInput = document.getElementById('inv-file');
      if (fileInput?.files.length && invoiceId) {
        const fd = new FormData();
        fd.append('File', fileInput.files[0]);
        fd.append('Category', isPacking ? 'PackingList' : isSales ? 'SalesContract' : 'CommercialInvoice');
        fd.append('EntityType', 'Invoice');
        fd.append('EntityId', invoiceId);
        if (payload.shipmentId) fd.append('ShipmentId', payload.shipmentId);
        await api.upload('/api/documents/upload', fd);
      }
      toast(`Tạo ${docLabel} thành công!`, 'success');
      closeModal();
      if (typeof onSuccessCallback === 'function') await onSuccessCallback(created?.data);
      if (document.getElementById('invTbody')) await loadInvoices();
    } catch (err) {
      toast(`Lỗi: ${err.message}`, 'error');
    }
  });
}

// ─── Download & Delete ────────────────────────────────────────────────────────
async function downloadInvoiceDoc(invoiceId) {
  try {
    const res = await api.get(`/api/documents?entityType=Invoice&entityId=${invoiceId}`);
    const docs = res.data?.items || res.data || [];
    if (!docs.length) { toast('Không có file đính kèm cho chứng từ này', 'info'); return; }
    const doc = docs[0];
    const dlRes = await fetch(`${API_BASE}/api/documents/${doc.id}/download`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    if (!dlRes.ok) throw new Error('Không thể tải file');
    const blob = await dlRes.blob();
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: doc.originalFileName || doc.fileName || 'Document_File' });
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    toast('Đã tải file thành công!', 'success');
  } catch (err) {
    toast(`Lỗi: ${err.message}`, 'error');
  }
}

async function confirmDeleteInvoice(id, num) {
  const meta = getMeta();
  const ok = await showConfirm({
    title: `Xóa ${meta.pageLabel}`,
    message: 'Bạn có chắc chắn muốn xóa chứng từ này không? Hành động này không thể hoàn tác.',
    highlight: num || id,
    type: 'danger',
    confirmText: 'Xóa chứng từ',
    cancelText: 'Hủy bỏ'
  });
  if (!ok) return;
  try {
    await api.delete(`/api/invoices/${id}`);
    toast(`Đã xóa ${meta.pageLabel} thành công!`, 'success');
    selectedIds.delete(id);
    await loadInvoices();
  } catch (err) {
    toast(`Lỗi: ${err.message}`, 'error');
  }
}

// frontend/src/features/billOfLading/billOfLading.js
/**
 * IMEX N — Quản Lý Vận Đơn Đường Biển (Bill of Lading — /bill-of-lading)
 * Đồng bộ 100% giao diện & tính năng với Sales Contracts (/sales-contracts)
 * trên nền tảng Canonical Master Data Workspace (.uwx-*) & .sct-* / .blx-*.
 * Bảo toàn 100% viewBLDetail, openBLModal, deleteBL, exportBLExcel & liên kết shipmentDetail.js.
 */
import { api, toast, openModal, openDrawer, closeModal, showConfirm, API_BASE, getToken } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';

const MIN_VISIBLE_COLS = 4;
const BL_COL_STORAGE_KEY = 'xnk_bl_cols_v2';

const DEFAULT_BL_COLUMNS = [
  { key: 'blNumber',     label: 'Số vận đơn (B/L)',  visible: true,  sortable: true,  width: '176px' },
  { key: 'issueDate',    label: 'Ngày On-Board',     visible: true,  sortable: true,  width: '98px' },
  { key: 'shipmentType', label: 'Loại hình',         visible: true,  sortable: true,  width: '96px' },
  { key: 'shipmentCode', label: 'Mã lô hàng',        visible: true,  sortable: true,  width: '128px' },
  { key: 'partnerName',  label: 'Đối tác',           visible: true,  sortable: true,  width: '176px' },
  { key: 'shippingLine', label: 'Hãng tàu & Chuyến', visible: true,  sortable: true,  width: '146px' },
  { key: 'route',        label: 'Cảng đi → đến',     visible: true,  sortable: false, width: '146px' },
  { key: 'containerNo',  label: 'Container / Seal',  visible: true,  sortable: true,  width: '126px' },
  { key: 'grossWeight',  label: 'Khối lượng / Kiện', visible: true,  sortable: true,  width: '116px', right: true },
  { key: 'status',       label: 'Trạng thái',        visible: true,  sortable: true,  width: '108px' },
  { key: 'fileScan',     label: 'File Scan',         visible: true,  sortable: false, width: '74px',  center: true }
];

let currentBLs = [];
let currentFilteredBLs = [];
let selectedId = null;
let selectedIds = new Set();
let expandedIds = new Set();
let blCleanupFn = null;

const blState = {
  keyword: '',
  flowFilter: 'ALL',
  blTypeFilter: '',
  carrierFilter: '',
  partnerFilter: '',
  statusFilter: '',
  dateFrom: '',
  dateTo: '',
  preset: '',
  sortCol: 'issueDate',
  sortDir: 'desc',
  page: 1,
  pageSize: getMisaPageSize('xnk_bl_page_size', 20),
  cols: loadSavedBLCols()
};

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function refreshBLIcons() {
  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
}

function toLocalYmd(val) {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return val.trim();
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtBLDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function loadSavedBLCols() {
  try {
    const raw = localStorage.getItem(BL_COL_STORAGE_KEY);
    if (!raw) return DEFAULT_BL_COLUMNS.map(c => ({ ...c }));
    const saved = JSON.parse(raw);
    const loaded = DEFAULT_BL_COLUMNS.map(c => ({
      ...c,
      visible: typeof saved[c.key] === 'boolean' ? saved[c.key] : c.visible
    }));
    if (loaded.filter(c => c.visible).length < MIN_VISIBLE_COLS) {
      return DEFAULT_BL_COLUMNS.map(c => ({ ...c }));
    }
    return loaded;
  } catch {
    return DEFAULT_BL_COLUMNS.map(c => ({ ...c }));
  }
}

function saveBLCols(cols) {
  try {
    const map = {};
    cols.forEach(c => { map[c.key] = c.visible; });
    localStorage.setItem(BL_COL_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

function getBLTypeShort(blType) {
  const t = String(blType || '').toLowerCase();
  if (t.includes('house')) return 'HBL';
  if (t.includes('seaway')) return 'Seaway';
  if (t.includes('telex') || t.includes('surrender')) return 'Telex';
  return 'MBL';
}

function getBLStatusMeta(status) {
  switch (status) {
    case 'Draft':         return { label: 'Draft B/L',       cls: 'bl-st-draft',   sctCls: 'is-pending' };
    case 'Confirmed':     return { label: 'B/L Confirmed',   cls: 'bl-st-info',    sctCls: 'is-pending' };
    case 'OnBoard':       return { label: 'On Board',        cls: 'bl-st-info',    sctCls: 'is-pending' };
    case 'Surrendered':
    case 'Telex':         return { label: 'Telex Release',   cls: 'bl-st-success', sctCls: 'is-paid' };
    case 'ArrivalNotice': return { label: 'Arrival Notice',  cls: 'bl-st-warn',    sctCls: 'is-partial' };
    case 'EDO':           return { label: 'Đã nhận EDO',     cls: 'bl-st-info',    sctCls: 'is-pending' };
    case 'Released':
    case 'Delivered':     return { label: 'Đã giao hàng',    cls: 'bl-st-success', sctCls: 'is-paid' };
    default:              return { label: 'Bản gốc',         cls: 'bl-st-neutral', sctCls: 'is-pending' };
  }
}

function getSortSVG(activeCol, sortDir, colKey) {
  if (activeCol !== colKey) {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`;
  }
  return sortDir === 'asc'
    ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>`
    : `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
}

/**
 * Render trang Quản lý Vận Đơn (Bill of Lading — đồng bộ Sales Contract)
 */
export async function renderBillOfLading(container) {
  if (typeof blCleanupFn === 'function') {
    blCleanupFn();
    blCleanupFn = null;
  }

  selectedId = null;
  selectedIds.clear();
  expandedIds.clear();
  Object.assign(blState, {
    keyword: '',
    flowFilter: 'ALL',
    blTypeFilter: '',
    carrierFilter: '',
    partnerFilter: '',
    statusFilter: '',
    dateFrom: '',
    dateTo: '',
    preset: '',
    sortCol: 'issueDate',
    sortDir: 'desc',
    page: 1,
    pageSize: getMisaPageSize('xnk_bl_page_size', 20),
    cols: loadSavedBLCols()
  });

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- 1. PRIMARY COMMAND & FILTER BAR (ĐỒNG BỘ SALES CONTRACT) -->
      <div class="uwx-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="btnBLAdd" class="uwx-btn uwx-btn-primary">
            <i data-lucide="plus"></i>
            <span>Lập vận đơn B/L</span>
          </button>

          <span id="blSelChip" class="uwx-sel-chip" style="display:none;">
            <span id="blSelText">1 đã chọn</span>
            <button type="button" id="blBtnClearSel" title="Bỏ chọn">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </span>

          <button type="button" id="btnBLEdit" class="uwx-btn" disabled title="Chỉnh sửa vận đơn đang chọn">
            <i data-lucide="square-pen"></i>
            <span>Sửa</span>
          </button>

          <button type="button" id="btnBLPrint" class="uwx-btn" disabled title="In bản vận đơn B/L (A4)">
            <i data-lucide="printer"></i>
            <span>In B/L</span>
          </button>

          <button type="button" id="btnBLDelete" class="uwx-btn uwx-btn-danger" disabled title="Xóa vận đơn đang chọn">
            <i data-lucide="trash-2"></i>
            <span>Xóa</span>
          </button>

          <span class="sct-tb-sep" aria-hidden="true"></span>

          <div class="uwx-seg" id="blFlowSeg" role="group" aria-label="Lọc loại hình XNK">
            <button type="button" class="uwx-seg-item active" data-flow="ALL">Tất cả</button>
            <button type="button" class="uwx-seg-item" data-flow="Import">Nhập khẩu</button>
            <button type="button" class="uwx-seg-item" data-flow="Export">Xuất khẩu</button>
          </div>
        </div>

        <div class="uwx-tb-right">
          <select id="blQuickSort" class="uwx-select" title="Sắp xếp danh sách vận đơn">
            <option value="issueDate:desc">Ngày phát hành mới nhất</option>
            <option value="issueDate:asc">Ngày phát hành cũ nhất</option>
            <option value="grossWeight:desc">Gross Weight cao → thấp</option>
            <option value="blNumber:asc">Số vận đơn A → Z</option>
          </select>

          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="blSearchInput" placeholder="Tìm số B/L, mã lô, hãng tàu, container..." autocomplete="off">
            <button type="button" id="blBtnClearSearch" class="uwx-search-clear" title="Xóa từ khóa">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <button type="button" id="btnBLExport" class="uwx-btn" title="Xuất danh sách vận đơn ra Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span id="blExportText">Xuất Excel</span>
          </button>

          <button type="button" id="btnBLRefresh" class="uwx-btn uwx-btn-icon" title="Làm mới dữ liệu">
            <i data-lucide="refresh-cw"></i>
          </button>

          <div class="uwx-col-wrap" id="blColWrap">
            <button type="button" id="blBtnCols" class="uwx-btn uwx-btn-icon" title="Tùy chỉnh cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS} cột)">
              <i data-lucide="sliders-horizontal"></i>
            </button>
            <div class="uwx-col-popover" id="blColPopover">
              <div class="uwx-col-head">Cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS})</div>
              <div class="uwx-col-list" id="blColList"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="blBtnResetCols">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="blBtnApplyCols">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. SECONDARY TYPE, CARRIER, PARTNER & DATE RANGE SUBBAR -->
      <div class="uwx-subbar">
        <div class="uwx-subbar-left">
          <select id="filterBLType" class="uwx-select sct-sub-select" aria-label="Lọc loại B/L">
            <option value="">Tất cả loại B/L</option>
            <option value="Master B/L">Master B/L (MBL)</option>
            <option value="House B/L">House B/L (HBL)</option>
            <option value="Telex Release">Surrendered / Telex</option>
            <option value="Seaway Bill">Seaway Bill</option>
          </select>

          <select id="filterBLCarrier" class="uwx-select sct-sub-select" aria-label="Lọc hãng tàu">
            <option value="">Tất cả Hãng tàu</option>
          </select>

          <select id="filterBLPartner" class="uwx-select sct-sub-select" aria-label="Lọc đối tác">
            <option value="">Tất cả Đối tác</option>
          </select>

          <select id="filterBLStatus" class="uwx-select sct-sub-select" aria-label="Lọc trạng thái">
            <option value="">Mọi trạng thái</option>
          </select>

          <div class="uwx-date-range sct-date-range" id="blDateRangeBox" title="Khoảng ngày On-Board / phát hành B/L">
            <i data-lucide="calendar"></i>
            <input type="date" id="blDateFrom" class="uwx-date-input" aria-label="Từ ngày">
            <span class="uwx-date-sep">→</span>
            <input type="date" id="blDateTo" class="uwx-date-input" aria-label="Đến ngày">
          </div>

          <button type="button" class="uwx-preset-chip" data-preset="month">Tháng này</button>
          <button type="button" class="uwx-preset-chip" data-preset="quarter">Quý này</button>
          <button type="button" class="uwx-preset-chip" data-preset="year">Năm nay</button>
        </div>

        <div class="uwx-subbar-right">
          <span id="blDateMeta" class="sct-date-meta">Toàn bộ thời gian</span>
          <button type="button" id="blBtnResetFilters" class="uwx-btn uwx-btn-xs" style="display:none;">
            <i data-lucide="rotate-ccw"></i>
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      <!-- 3. FULL-HEIGHT SCROLLABLE TABLE -->
      <div class="uwx-table-scroll" id="blTableScroll">
        <table class="uwx-table blx-table" id="blTable">
          <thead id="blThead"></thead>
          <tbody id="blTbody">
            <tr>
              <td colspan="14" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">Đang tải danh sách vận đơn đường biển...</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 4. QUIET SINGLE-LINE LEDGER FOOTER -->
      <div class="uwx-ledger-foot" id="blLedgerFoot"></div>

      <!-- 5. PAGINATION BAR -->
      <div id="blPaginationBar"></div>
    </div>
  `;

  refreshBLIcons();
  setupBLEvents();
  await loadBLsData();
}

function setupBLEvents() {
  document.getElementById('btnBLAdd')?.addEventListener('click', () => openBLModal());

  document.getElementById('btnBLEdit')?.addEventListener('click', () => {
    const id = selectedIds.size === 1 ? Array.from(selectedIds)[0] : selectedId;
    if (id) {
      const bl = currentBLs.find(b => b.id === id);
      if (bl) openBLModal(bl);
    }
  });

  document.getElementById('btnBLPrint')?.addEventListener('click', () => {
    const id = selectedIds.size === 1 ? Array.from(selectedIds)[0] : selectedId;
    if (id) window.printBL?.(id);
  });

  document.getElementById('btnBLDelete')?.addEventListener('click', async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 1) {
      const bl = currentBLs.find(b => b.id === ids[0]);
      if (bl) deleteBL(bl.id, bl.blNumber);
      return;
    }
    if (ids.length > 1) {
      const ok = await showConfirm({
        title: `Xóa ${ids.length} vận đơn B/L`,
        message: `Bạn có chắc chắn muốn xóa ${ids.length} vận đơn đã chọn không? Hành động này không thể hoàn tác.`,
        type: 'danger',
        confirmText: `Xóa ${ids.length} vận đơn`,
        cancelText: 'Hủy bỏ'
      });
      if (!ok) return;
      try {
        for (const id of ids) await api.delete(`/api/invoices/${id}`);
        toast(`Đã xóa ${ids.length} vận đơn thành công!`, 'success');
        selectedIds.clear();
        selectedId = null;
        await loadBLsData();
      } catch (err) {
        toast(`Lỗi xóa: ${err.message}`, 'error');
      }
    }
  });

  document.getElementById('blBtnClearSel')?.addEventListener('click', () => {
    selectedIds.clear();
    selectedId = null;
    renderAllBL();
  });

  document.getElementById('btnBLRefresh')?.addEventListener('click', async () => {
    await loadBLsData();
    toast('Đã nạp lại dữ liệu vận đơn!', 'info');
  });

  document.getElementById('btnBLExport')?.addEventListener('click', () => exportBLExcel());

  // Flow Segmented Buttons
  document.querySelectorAll('#blFlowSeg .uwx-seg-item').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#blFlowSeg .uwx-seg-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      blState.flowFilter = btn.getAttribute('data-flow') || 'ALL';
      blState.page = 1;
      renderAllBL();
    });
  });

  document.getElementById('blQuickSort')?.addEventListener('change', (e) => {
    const [col, dir] = String(e.target.value || 'issueDate:desc').split(':');
    blState.sortCol = col;
    blState.sortDir = dir || 'desc';
    blState.page = 1;
    renderAllBL();
  });

  // Search Input
  const searchInp = document.getElementById('blSearchInput');
  const clearBtn = document.getElementById('blBtnClearSearch');
  let searchTimer;
  searchInp?.addEventListener('input', () => {
    clearBtn?.classList.toggle('visible', searchInp.value.trim().length > 0);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      blState.keyword = searchInp.value;
      blState.page = 1;
      renderAllBL();
    }, 120);
  });
  clearBtn?.addEventListener('click', () => {
    if (searchInp) { searchInp.value = ''; searchInp.focus(); }
    clearBtn.classList.remove('visible');
    blState.keyword = '';
    blState.page = 1;
    renderAllBL();
  });

  // Secondary filters
  document.getElementById('filterBLType')?.addEventListener('change', (e) => {
    blState.blTypeFilter = e.target.value || '';
    blState.page = 1;
    renderAllBL();
  });
  document.getElementById('filterBLCarrier')?.addEventListener('change', (e) => {
    blState.carrierFilter = e.target.value || '';
    blState.page = 1;
    renderAllBL();
  });
  document.getElementById('filterBLPartner')?.addEventListener('change', (e) => {
    blState.partnerFilter = e.target.value || '';
    blState.page = 1;
    renderAllBL();
  });
  document.getElementById('filterBLStatus')?.addEventListener('change', (e) => {
    blState.statusFilter = e.target.value || '';
    blState.page = 1;
    renderAllBL();
  });

  const fromEl = document.getElementById('blDateFrom');
  const toEl = document.getElementById('blDateTo');
  const rangeBox = document.getElementById('blDateRangeBox');
  const onDateChange = () => {
    blState.dateFrom = fromEl?.value || '';
    blState.dateTo = toEl?.value || '';
    blState.preset = '';
    rangeBox?.classList.toggle('is-invalid', Boolean(blState.dateFrom && blState.dateTo && blState.dateFrom > blState.dateTo));
    blState.page = 1;
    renderAllBL();
  };
  fromEl?.addEventListener('change', onDateChange);
  toEl?.addEventListener('change', onDateChange);

  // Date Presets
  document.querySelectorAll('.uwx-preset-chip[data-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.getAttribute('data-preset');
      if (blState.preset === p) {
        blState.preset = ''; blState.dateFrom = ''; blState.dateTo = '';
      } else {
        const now = new Date();
        const y = now.getFullYear();
        blState.preset = p;
        if (p === 'month') {
          const m = String(now.getMonth() + 1).padStart(2, '0');
          const last = new Date(y, now.getMonth() + 1, 0).getDate();
          blState.dateFrom = `${y}-${m}-01`;
          blState.dateTo = `${y}-${m}-${String(last).padStart(2, '0')}`;
        } else if (p === 'quarter') {
          const qStart = Math.floor(now.getMonth() / 3) * 3;
          blState.dateFrom = toLocalYmd(new Date(y, qStart, 1));
          blState.dateTo = toLocalYmd(new Date(y, qStart + 3, 0));
        } else if (p === 'year') {
          blState.dateFrom = `${y}-01-01`;
          blState.dateTo = `${y}-12-31`;
        }
      }
      if (fromEl) fromEl.value = blState.dateFrom;
      if (toEl) toEl.value = blState.dateTo;
      rangeBox?.classList.remove('is-invalid');
      blState.page = 1;
      renderAllBL();
    });
  });

  // Reset Filters
  document.getElementById('blBtnResetFilters')?.addEventListener('click', () => {
    Object.assign(blState, {
      keyword: '', flowFilter: 'ALL', blTypeFilter: '', carrierFilter: '', partnerFilter: '',
      statusFilter: '', dateFrom: '', dateTo: '', preset: '', page: 1
    });
    if (searchInp) searchInp.value = '';
    clearBtn?.classList.remove('visible');
    document.querySelectorAll('#blFlowSeg .uwx-seg-item').forEach(b => b.classList.toggle('active', b.getAttribute('data-flow') === 'ALL'));
    ['filterBLType', 'filterBLCarrier', 'filterBLPartner', 'filterBLStatus'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';
    rangeBox?.classList.remove('is-invalid');
    renderAllBL();
  });

  // Column Popover
  const colBtn = document.getElementById('blBtnCols');
  const colPop = document.getElementById('blColPopover');
  const colList = document.getElementById('blColList');
  const renderColOpts = () => {
    if (!colList) return;
    colList.innerHTML = blState.cols.map(c => `
      <label class="uwx-col-option">
        <input type="checkbox" value="${escapeHtml(c.key)}" ${c.visible ? 'checked' : ''}>
        <span>${escapeHtml(c.label)}</span>
      </label>
    `).join('');
  };

  colBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    renderColOpts();
    colPop?.classList.toggle('open');
  });
  colPop?.addEventListener('click', e => e.stopPropagation());

  document.getElementById('blBtnApplyCols')?.addEventListener('click', () => {
    const checked = Array.from(colList.querySelectorAll('input[type="checkbox"]:checked')).map(i => i.value);
    if (checked.length < MIN_VISIBLE_COLS) {
      toast(`Cần hiển thị tối thiểu ${MIN_VISIBLE_COLS} cột`, 'warning');
      return;
    }
    blState.cols.forEach(c => { c.visible = checked.includes(c.key); });
    saveBLCols(blState.cols);
    colPop?.classList.remove('open');
    renderAllBL();
  });

  document.getElementById('blBtnResetCols')?.addEventListener('click', () => {
    blState.cols = DEFAULT_BL_COLUMNS.map(c => ({ ...c }));
    saveBLCols(blState.cols);
    colPop?.classList.remove('open');
    renderAllBL();
  });

  const onOut = (e) => {
    if (colPop?.classList.contains('open') && !e.target.closest('#blColWrap')) colPop.classList.remove('open');
  };
  document.addEventListener('click', onOut);
  blCleanupFn = () => { document.removeEventListener('click', onOut); };
}

/**
 * Tải dữ liệu B/L từ Backend
 */
async function loadBLsData() {
  const tbody = document.getElementById('blTbody');
  if (!tbody) return;

  try {
    const [invRes, docRes, shpRes] = await Promise.all([
      api.get('/api/invoices'),
      api.get('/api/documents?category=BillOfLading'),
      api.get('/api/shipments')
    ]);

    const invoices = invRes.data?.items || invRes.data || [];
    const blDocs = docRes.data?.items || docRes.data || [];
    const shipments = shpRes.data?.items || shpRes.data || [];

    currentBLs = invoices.filter(i => i.type === 'BillOfLading').map(inv => {
      let meta = {};
      try {
        if (inv.notes && inv.notes.startsWith('{')) meta = JSON.parse(inv.notes);
      } catch (e) {}

      const doc = blDocs.find(d =>
        (d.entityId && String(d.entityId).toLowerCase() === String(inv.id).toLowerCase()) ||
        (d.shipmentId && inv.shipmentId && String(d.shipmentId).toLowerCase() === String(inv.shipmentId).toLowerCase() &&
          (!d.entityId || String(d.entityId).toLowerCase() === String(inv.id).toLowerCase()))
      );

      const shp = shipments.find(s => s.id === inv.shipmentId);

      return {
        id: inv.id,
        blNumber: inv.invoiceNumber,
        issueDate: inv.invoiceDate,
        shipmentId: inv.shipmentId,
        shipmentCode: inv.shipmentCode || shp?.shipmentCode || '---',
        partnerName: inv.partnerName || shp?.supplierName || shp?.customerName || '---',
        shipmentType: inv.shipmentType || shp?.type || 'Import',
        totalPackages: meta.packages || shp?.totalPackages || 0,
        grossWeight: meta.grossWeight || shp?.totalGrossWeight || 0,
        shippingLine: meta.shippingLine || '---',
        vesselVoyage: meta.vesselVoyage || (meta.vessel ? `${meta.vessel} / ${meta.voyage || ''}` : '---'),
        pol: meta.pol || shp?.portOfLoading || '---',
        pod: meta.pod || shp?.portOfDischarge || '---',
        containerNo: meta.containerNo || '---',
        sealNo: meta.sealNo || '---',
        blType: meta.blType || 'Master B/L',
        freightTerm: inv.paymentTerms || meta.freightTerm || (shp?.deliveryTerm === 'CIF' ? 'Freight Prepaid' : 'Freight Collect'),
        status: meta.status || 'Original',
        docId: doc?.id,
        docName: doc?.originalFileName || doc?.fileName || meta.attachedFileName,
        notes: meta.notes || (inv.notes && !inv.notes.startsWith('{') ? inv.notes : '')
      };
    });

    for (const id of Array.from(selectedIds)) {
      if (!currentBLs.some(b => b.id === id)) selectedIds.delete(id);
    }
    selectedId = selectedIds.size === 1 ? Array.from(selectedIds)[0] : null;

    populateBLFilterOptions();
    renderAllBL();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="14" class="uwx-empty-cell" style="color:var(--amis-red);">Lỗi tải dữ liệu vận đơn: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function populateBLFilterOptions() {
  const cSel = document.getElementById('filterBLCarrier');
  if (cSel) {
    const carriers = Array.from(new Set(currentBLs.map(b => (b.shippingLine || '').trim()).filter(v => v && v !== '---')))
      .sort((a, b) => a.localeCompare(b, 'vi'));
    cSel.innerHTML = `<option value="">Tất cả Hãng tàu (${carriers.length})</option>` +
      carriers.map(c => `<option value="${escapeHtml(c)}" ${blState.carrierFilter === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('');
  }

  const pSel = document.getElementById('filterBLPartner');
  if (pSel) {
    const partners = Array.from(new Set(currentBLs.map(b => (b.partnerName || '').trim()).filter(v => v && v !== '---')))
      .sort((a, b) => a.localeCompare(b, 'vi'));
    pSel.innerHTML = `<option value="">Tất cả Đối tác (${partners.length})</option>` +
      partners.map(p => `<option value="${escapeHtml(p)}" ${blState.partnerFilter === p ? 'selected' : ''}>${escapeHtml(p)}</option>`).join('');
  }

  const sSel = document.getElementById('filterBLStatus');
  if (sSel) {
    const statuses = Array.from(new Set(currentBLs.map(b => getBLStatusMeta(b.status).label).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'vi'));
    sSel.innerHTML = `<option value="">Mọi trạng thái</option>` +
      statuses.map(st => `<option value="${escapeHtml(st)}" ${blState.statusFilter === st ? 'selected' : ''}>${escapeHtml(st)}</option>`).join('');
  }
}

function getFilteredBLs() {
  let list = [...currentBLs];

  if (blState.flowFilter !== 'ALL') {
    list = list.filter(b => b.shipmentType === blState.flowFilter);
  }
  if (blState.blTypeFilter) {
    list = list.filter(b => (b.blType || '').toLowerCase().includes(blState.blTypeFilter.toLowerCase()));
  }
  if (blState.carrierFilter) {
    list = list.filter(b => (b.shippingLine || '').trim() === blState.carrierFilter);
  }
  if (blState.partnerFilter) {
    list = list.filter(b => (b.partnerName || '').trim() === blState.partnerFilter);
  }
  if (blState.statusFilter) {
    list = list.filter(b => getBLStatusMeta(b.status).label === blState.statusFilter);
  }

  const invalidDate = Boolean(blState.dateFrom && blState.dateTo && blState.dateFrom > blState.dateTo);
  if (!invalidDate && (blState.dateFrom || blState.dateTo)) {
    list = list.filter(b => {
      const ymd = toLocalYmd(b.issueDate);
      if (!ymd) return false;
      if (blState.dateFrom && ymd < blState.dateFrom) return false;
      if (blState.dateTo && ymd > blState.dateTo) return false;
      return true;
    });
  }

  const q = blState.keyword.trim().toLowerCase();
  if (q) {
    list = list.filter(b => {
      const hay = [b.blNumber, b.shipmentCode, b.shippingLine, b.vesselVoyage, b.containerNo, b.sealNo, b.partnerName, b.pol, b.pod]
        .filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }

  if (blState.sortCol) {
    const dir = blState.sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      switch (blState.sortCol) {
        case 'issueDate': {
          const da = a.issueDate ? new Date(a.issueDate).getTime() : 0;
          const db = b.issueDate ? new Date(b.issueDate).getTime() : 0;
          return (da - db) * dir;
        }
        case 'grossWeight':
          return (Number(a.grossWeight || 0) - Number(b.grossWeight || 0)) * dir;
        default: {
          const va = String(a[blState.sortCol] || '');
          const vb = String(b[blState.sortCol] || '');
          return va.localeCompare(vb, 'vi', { numeric: true }) * dir;
        }
      }
    });
  }

  currentFilteredBLs = list;
  return list;
}

function renderAllBL() {
  const items = getFilteredBLs();
  const hasDate = Boolean(blState.dateFrom || blState.dateTo);
  const hasAny = Boolean(
    hasDate || blState.keyword || blState.flowFilter !== 'ALL' ||
    blState.blTypeFilter || blState.carrierFilter || blState.partnerFilter || blState.statusFilter
  );

  const resetBtn = document.getElementById('blBtnResetFilters');
  if (resetBtn) resetBtn.style.display = hasAny ? 'inline-flex' : 'none';

  const metaEl = document.getElementById('blDateMeta');
  if (metaEl) {
    if (blState.dateFrom && blState.dateTo && blState.dateFrom > blState.dateTo) {
      metaEl.classList.add('is-filtered');
      metaEl.style.color = 'var(--amis-red)';
      metaEl.textContent = 'Từ ngày không được lớn hơn Đến ngày!';
    } else {
      metaEl.style.color = '';
      metaEl.classList.toggle('is-filtered', hasDate);
      if (!hasDate) {
        metaEl.textContent = `Toàn bộ thời gian (${currentBLs.length} vận đơn)`;
      } else {
        const f = blState.dateFrom ? blState.dateFrom.split('-').reverse().join('/') : '…';
        const t = blState.dateTo ? blState.dateTo.split('-').reverse().join('/') : '…';
        metaEl.textContent = `${f} → ${t} · ${items.length} vận đơn`;
      }
    }
  }

  document.querySelectorAll('.uwx-preset-chip[data-preset]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-preset') === blState.preset);
  });

  renderBLHeader();
  renderBLTable(items);
  renderBLLedgerSummary(items);
  syncToolbarButtons();
}

function renderBLHeader() {
  const thead = document.getElementById('blThead');
  if (!thead) return;
  const visCols = blState.cols.filter(c => c.visible);

  thead.innerHTML = `
    <tr>
      <th class="uwx-col-check"><input type="checkbox" id="chkAllBL" title="Chọn tất cả trang này"></th>
      ${visCols.map(col => {
        const st = [
          col.width ? `width:${col.width};` : '',
          col.minWidth ? `min-width:${col.minWidth};` : '',
          col.center ? 'text-align:center;' : ''
        ].filter(Boolean).join(' ');
        return `
          <th class="${col.sortable ? 'is-sortable' : ''} ${col.right ? 'uwx-th-right' : ''}" data-sort="${col.key}" style="${st}">
            <span class="uwx-th-content" ${col.center ? 'style="justify-content:center;"' : ''}>
              <span>${escapeHtml(col.label)}</span>
              ${col.sortable ? `<span class="uwx-sort-ind ${blState.sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(blState.sortCol, blState.sortDir, col.key)}</span>` : ''}
            </span>
          </th>
        `;
      }).join('')}
      <th class="uwx-col-actions blx-col-actions">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll('th.is-sortable').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.getAttribute('data-sort');
      if (blState.sortCol === col) blState.sortDir = blState.sortDir === 'asc' ? 'desc' : 'asc';
      else { blState.sortCol = col; blState.sortDir = ['issueDate', 'grossWeight'].includes(col) ? 'desc' : 'asc'; }
      renderAllBL();
    });
  });
}

function renderBLTable(items) {
  const tbody = document.getElementById('blTbody');
  if (!tbody) return;

  const visCols = blState.cols.filter(c => c.visible);
  const totalColSpan = visCols.length + 2;
  const sliced = sliceMisaPage(items, blState.page, blState.pageSize);
  blState.page = sliced.page;

  if (sliced.total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${totalColSpan}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="ship" style="width:28px;height:28px;opacity:0.45;"></i>
            <span class="uwx-empty-title">Không tìm thấy vận đơn B/L phù hợp</span>
            <span class="uwx-empty-sub">Thử thay đổi bộ lọc hoặc bấm "Lập vận đơn B/L" để tạo mới</span>
          </div>
        </td>
      </tr>
    `;
    refreshBLIcons();
    renderMisaPagination('blPaginationBar', {
      total: 0,
      page: 1,
      pageSize: blState.pageSize,
      storageKey: 'xnk_bl_page_size',
      label: 'vận đơn',
      scrollTarget: '#blTableScroll',
      onPageChange: (p) => { blState.page = p; renderAllBL(); },
      onPageSizeChange: (sz) => { blState.pageSize = sz; blState.page = 1; renderAllBL(); }
    });
    return;
  }

  const pageItems = sliced.pageItems;
  tbody.innerHTML = pageItems.map(b => {
    const idSafe = escapeHtml(b.id);
    const isSel = selectedIds.has(b.id);
    const isExp = expandedIds.has(b.id);
    const dateStr = fmtBLDate(b.issueDate);
    const typeShort = getBLTypeShort(b.blType);
    const st = getBLStatusMeta(b.status);
    const hasFile = !!b.docId;
    const polShort = b.pol && b.pol !== '---' ? b.pol.split(',')[0] : '—';
    const podShort = b.pod && b.pod !== '---' ? b.pod.split(',')[0] : '—';
    const routeText = `${polShort} → ${podShort}`;

    const cellsHtml = visCols.map(col => {
      switch (col.key) {
        case 'blNumber':
          return `
            <td>
              <div class="blx-num-cell">
                <button type="button" class="blx-exp-btn ${isExp ? 'is-open' : ''}" data-expand="${idSafe}" title="Mở rộng hải trình &amp; container">
                  <i data-lucide="chevron-right"></i>
                </button>
                <div class="blx-stack">
                  <div class="blx-num-row">
                    <button type="button" class="sct-num-btn" data-view="${idSafe}" title="Xem chi tiết vận đơn">${escapeHtml(b.blNumber || '—')}</button>
                    <span class="blx-type-tag">${typeShort}</span>
                  </div>
                  <div class="blx-sub">${escapeHtml(b.freightTerm || 'Freight Prepaid')}</div>
                </div>
              </div>
            </td>
          `;
        case 'issueDate':
          return `<td><span class="sct-date-txt">${dateStr}</span></td>`;
        case 'shipmentType':
          if (b.shipmentType === 'Export') return `<td><span class="sct-flow-badge is-export">Xuất khẩu</span></td>`;
          return `<td><span class="sct-flow-badge is-import">Nhập khẩu</span></td>`;
        case 'shipmentCode':
          return `
            <td>
              ${b.shipmentCode && b.shipmentCode !== '---' && b.shipmentId
                ? `<button type="button" class="sct-ship-pill" data-goto-ship="${escapeHtml(b.shipmentId)}" title="Mở hồ sơ lô hàng ${escapeHtml(b.shipmentCode)}">
                     <span>${escapeHtml(b.shipmentCode)}</span>
                     <i data-lucide="arrow-up-right"></i>
                   </button>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;
        case 'partnerName':
          return `<td class="blx-col-partner"><div class="blx-partner-name" title="${escapeHtml(b.partnerName || '')}">${escapeHtml(b.partnerName && b.partnerName !== '---' ? b.partnerName : '—')}</div></td>`;
        case 'shippingLine':
          return `
            <td>
              <div class="blx-stack">
                <div class="blx-carrier">${escapeHtml(b.shippingLine && b.shippingLine !== '---' ? b.shippingLine : '—')}</div>
                <div class="blx-sub" title="${escapeHtml(b.vesselVoyage || '')}">${escapeHtml(b.vesselVoyage && b.vesselVoyage !== '---' ? b.vesselVoyage : '—')}</div>
              </div>
            </td>
          `;
        case 'route':
          return `<td><div class="blx-route" title="${escapeHtml(`${b.pol || '—'} → ${b.pod || '—'}`)}">${escapeHtml(routeText)}</div></td>`;
        case 'containerNo':
          return `
            <td>
              <div class="blx-stack">
                <div class="blx-cont">${escapeHtml(b.containerNo && b.containerNo !== '---' ? b.containerNo : '—')}</div>
                <div class="blx-sub">Seal: ${escapeHtml(b.sealNo && b.sealNo !== '---' ? b.sealNo : '—')}</div>
              </div>
            </td>
          `;
        case 'grossWeight':
          return `
            <td class="uwx-num-cell">
              <div class="blx-stack" style="align-items:flex-end;">
                <span class="blx-weight">${Number(b.grossWeight || 0).toLocaleString('vi-VN')} kg</span>
                <span class="blx-sub">${Number(b.totalPackages || 0).toLocaleString('vi-VN')} kiện</span>
              </div>
            </td>
          `;
        case 'status':
          return `<td><span class="sct-status ${st.sctCls}">${escapeHtml(st.label)}</span></td>`;
        case 'fileScan':
          return `
            <td style="text-align:center;">
              ${hasFile
                ? `<button type="button" class="blx-file-pill" data-dl-doc="${escapeHtml(b.docId)}" data-dl-name="${escapeHtml(b.docName || '')}" title="Tải file: ${escapeHtml(b.docName || '')}">
                     <i data-lucide="paperclip"></i> File
                   </button>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;
        default:
          return `<td></td>`;
      }
    }).join('');

    return `
      <tr data-id="${idSafe}" class="bl-main-row ${isSel ? 'is-selected' : ''}">
        <td class="uwx-col-check">
          <input type="checkbox" class="blx-row-chk" value="${idSafe}" ${isSel ? 'checked' : ''}>
        </td>
        ${cellsHtml}
        <td class="uwx-col-actions blx-col-actions">
          <div class="uwx-action-group">
            <button type="button" class="uwx-icon-btn" data-view="${idSafe}" title="Xem chi tiết / In B/L">
              <i data-lucide="eye"></i>
            </button>
            <button type="button" class="uwx-icon-btn" data-edit="${idSafe}" title="Chỉnh sửa vận đơn">
              <i data-lucide="square-pen"></i>
            </button>
            <button type="button" class="uwx-icon-btn" data-download="${idSafe}" title="Tải chứng từ B/L">
              <i data-lucide="download"></i>
            </button>
            <button type="button" class="uwx-icon-btn is-danger" data-del="${idSafe}" data-num="${escapeHtml(b.blNumber || '')}" title="Xóa vận đơn">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        </td>
      </tr>
      <tr id="expand-row-${idSafe}" class="blx-exp-row" style="display:${isExp ? 'table-row' : 'none'};">
        <td colspan="${totalColSpan}">
          <div class="bl-expand-grid">
            <div class="bl-expand-card">
              <div class="bl-expand-title">Hải trình &amp; Cảng biển</div>
              <div class="bl-expand-kv">
                <div><span class="k">Hãng tàu:</span> <strong>${escapeHtml(b.shippingLine || '—')}</strong></div>
                <div><span class="k">Tàu / Chuyến:</span> <strong>${escapeHtml(b.vesselVoyage || '—')}</strong></div>
                <div><span class="k">Cảng xếp (POL):</span> <strong>${escapeHtml(b.pol || '—')}</strong></div>
                <div><span class="k">Cảng dỡ (POD):</span> <strong>${escapeHtml(b.pod || '—')}</strong></div>
                <div><span class="k">Ngày phát hành:</span> <strong>${dateStr}</strong></div>
              </div>
            </div>
            <div class="bl-expand-card">
              <div class="bl-expand-title">Container &amp; Quy cách hàng</div>
              <div class="bl-expand-kv">
                <div><span class="k">Số Container:</span> <strong style="color:var(--brand-primary); font-family:var(--font-mono);">${escapeHtml(b.containerNo || '—')}</strong></div>
                <div><span class="k">Số Chì (Seal):</span> <strong style="font-family:var(--font-mono);">${escapeHtml(b.sealNo || '—')}</strong></div>
                <div><span class="k">Số lượng kiện:</span> <strong>${Number(b.totalPackages || 0).toLocaleString('vi-VN')} kiện</strong></div>
                <div><span class="k">Gross Weight:</span> <strong>${Number(b.grossWeight || 0).toLocaleString('vi-VN')} kg</strong></div>
                <div><span class="k">Điều kiện cước:</span> <strong>${escapeHtml(b.freightTerm || '—')}</strong></div>
              </div>
            </div>
            <div class="bl-expand-card">
              <div class="bl-expand-title">Chứng từ &amp; Ghi chú</div>
              <div class="bl-expand-kv">
                <div><span class="k">Loại / Trạng thái:</span> <strong>${escapeHtml(b.blType || 'Master B/L')} · ${escapeHtml(st.label)}</strong></div>
                <div><span class="k">File đính kèm:</span> <strong>${escapeHtml(b.docName || 'Chưa tải lên')}</strong></div>
                <div><span class="k">Ghi chú:</span> ${escapeHtml(b.notes || 'Không có ghi chú thêm.')}</div>
                <div style="margin-top:8px; display:flex; gap:6px;">
                  <button type="button" class="uwx-btn uwx-btn-xs" data-view="${idSafe}">Xem bản in B/L</button>
                  <button type="button" class="uwx-btn uwx-btn-xs" data-download="${idSafe}">Tải chứng từ</button>
                </div>
              </div>
            </div>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  refreshBLIcons();

  // CheckAll Sync
  const chkAll = document.getElementById('chkAllBL');
  const syncChkAll = () => {
    if (!chkAll) return;
    chkAll.checked = pageItems.length > 0 && pageItems.every(b => selectedIds.has(b.id));
    chkAll.indeterminate = !chkAll.checked && pageItems.some(b => selectedIds.has(b.id));
  };
  syncChkAll();

  chkAll?.addEventListener('change', (e) => {
    const on = e.target.checked;
    pageItems.forEach(b => { if (on) selectedIds.add(b.id); else selectedIds.delete(b.id); });
    selectedId = selectedIds.size === 1 ? Array.from(selectedIds)[0] : null;
    tbody.querySelectorAll('tr.bl-main-row').forEach(tr => {
      const sel = selectedIds.has(tr.getAttribute('data-id'));
      tr.classList.toggle('is-selected', sel);
      const cb = tr.querySelector('.blx-row-chk');
      if (cb) cb.checked = sel;
    });
    syncChkAll();
    syncToolbarButtons();
  });

  tbody.querySelectorAll('.blx-row-chk').forEach(cb => {
    cb.addEventListener('click', e => e.stopPropagation());
    cb.addEventListener('change', () => {
      if (cb.checked) selectedIds.add(cb.value);
      else selectedIds.delete(cb.value);
      selectedId = selectedIds.size === 1 ? Array.from(selectedIds)[0] : null;
      cb.closest('tr.bl-main-row')?.classList.toggle('is-selected', cb.checked);
      syncChkAll();
      syncToolbarButtons();
    });
  });

  tbody.querySelectorAll('tr.bl-main-row').forEach(tr => {
    tr.addEventListener('click', (e) => {
      if (e.target.closest('button') || e.target.closest('input') || e.target.closest('a')) return;
      const id = tr.getAttribute('data-id');
      if (selectedIds.has(id) && selectedIds.size === 1) selectedIds.clear();
      else { selectedIds.clear(); selectedIds.add(id); }
      selectedId = selectedIds.size === 1 ? Array.from(selectedIds)[0] : null;
      tbody.querySelectorAll('tr.bl-main-row').forEach(r => {
        const on = selectedIds.has(r.getAttribute('data-id'));
        r.classList.toggle('is-selected', on);
        const cb = r.querySelector('.blx-row-chk');
        if (cb) cb.checked = on;
      });
      syncChkAll();
      syncToolbarButtons();
    });

    tr.addEventListener('dblclick', (e) => {
      if (e.target.closest('button') || e.target.closest('input') || e.target.closest('a')) return;
      viewBLDetail(tr.getAttribute('data-id'));
    });
  });

  tbody.querySelectorAll('[data-expand]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-expand');
      if (expandedIds.has(id)) expandedIds.delete(id);
      else expandedIds.add(id);
      const row = document.getElementById(`expand-row-${id}`);
      const isOpen = expandedIds.has(id);
      if (row) row.style.display = isOpen ? 'table-row' : 'none';
      btn.classList.toggle('is-open', isOpen);
    });
  });

  tbody.querySelectorAll('[data-view]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); viewBLDetail(btn.getAttribute('data-view')); });
  });
  tbody.querySelectorAll('[data-edit]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const bl = currentBLs.find(x => x.id === btn.getAttribute('data-edit'));
      if (bl) openBLModal(bl);
    });
  });
  tbody.querySelectorAll('[data-download]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); window.handleDownloadBL?.(btn.getAttribute('data-download')); });
  });
  tbody.querySelectorAll('[data-dl-doc]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.downloadBLDoc?.(btn.getAttribute('data-dl-doc'), btn.getAttribute('data-dl-name'));
    });
  });
  tbody.querySelectorAll('[data-del]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteBL(btn.getAttribute('data-del'), btn.getAttribute('data-num'));
    });
  });
  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship'));
    });
  });

  renderMisaPagination('blPaginationBar', {
    total: sliced.total,
    page: blState.page,
    pageSize: blState.pageSize,
    storageKey: 'xnk_bl_page_size',
    label: 'vận đơn',
    scrollTarget: '#blTableScroll',
    onPageChange: (p) => { blState.page = p; renderAllBL(); },
    onPageSizeChange: (sz) => { blState.pageSize = sz; blState.page = 1; renderAllBL(); }
  });
}

function renderBLLedgerSummary(items) {
  const foot = document.getElementById('blLedgerFoot');
  if (!foot) return;
  let imp = 0, exp = 0, pkgs = 0, gw = 0, withFile = 0;
  items.forEach(b => {
    if (b.shipmentType === 'Export') exp++; else imp++;
    pkgs += Number(b.totalPackages || 0);
    gw += Number(b.grossWeight || 0);
    if (b.docId) withFile++;
  });
  const tons = (gw / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
  foot.innerHTML = `
    <div class="uwx-ledger-metrics">
      <span class="uwx-ledger-metric">Tổng vận đơn: <strong>${items.length}</strong> <span>(Nhập: ${imp} · Xuất: ${exp})</span></span>
      <span class="uwx-ledger-metric">Tổng số kiện: <strong>${pkgs.toLocaleString('vi-VN')} kiện</strong></span>
      <span class="uwx-ledger-metric is-in">Tổng Gross Weight: <strong>${gw.toLocaleString('vi-VN')} kg</strong> <span>(${tons} tấn)</span></span>
      <span class="uwx-ledger-metric">Đã có File Scan: <strong>${withFile}/${items.length}</strong></span>
    </div>
    <div style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp dòng để xem chi tiết &amp; bản in B/L</div>
  `;
}

function syncToolbarButtons() {
  const count = selectedIds.size;
  const btnEdit = document.getElementById('btnBLEdit');
  const btnPrint = document.getElementById('btnBLPrint');
  const btnDelete = document.getElementById('btnBLDelete');
  const selChip = document.getElementById('blSelChip');
  const selText = document.getElementById('blSelText');
  const expText = document.getElementById('blExportText');

  if (btnEdit) btnEdit.disabled = count !== 1;
  if (btnPrint) btnPrint.disabled = count !== 1;
  if (btnDelete) btnDelete.disabled = count === 0;
  if (selChip && selText) {
    selChip.style.display = count > 0 ? 'inline-flex' : 'none';
    selText.textContent = `${count} đã chọn`;
  }
  if (expText) expText.textContent = count > 0 ? `Xuất Excel (${count})` : 'Xuất Excel';
}

/**
 * Xuất dữ liệu B/L ra Excel qua SheetJS
 */
export function exportBLExcel() {
  const targetList = selectedIds.size > 0
    ? currentFilteredBLs.filter(b => selectedIds.has(b.id))
    : currentFilteredBLs;

  if (targetList.length === 0) {
    toast('Không có dữ liệu vận đơn để xuất Excel!', 'warning');
    return;
  }

  if (typeof window.XLSX === 'undefined') {
    toast('Thư viện SheetJS chưa được tải!', 'error');
    return;
  }

  try {
    const excelData = targetList.map((b, index) => ({
      'STT': index + 1,
      'Số Vận Đơn (B/L No.)': b.blNumber,
      'Loại B/L': b.blType || 'Master B/L',
      'Mã Lô Hàng': b.shipmentCode || '---',
      'Đối Tác': b.partnerName || '---',
      'Loại Lô Hàng': b.shipmentType === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu',
      'Hãng Tàu': b.shippingLine || '---',
      'Tên Tàu & Chuyến': b.vesselVoyage || '---',
      'Cảng Đi (POL)': b.pol || '---',
      'Cảng Đến (POD)': b.pod || '---',
      'Ngày Phát Hành / On-Board': fmtBLDate(b.issueDate),
      'Số Container': b.containerNo || '---',
      'Số Chì (Seal No.)': b.sealNo || '---',
      'Số Kiện': Number(b.totalPackages || 0),
      'Gross Weight (KG)': Number(b.grossWeight || 0),
      'Điều Kiện Cước': b.freightTerm || 'Freight Prepaid',
      'Trạng Thái': getBLStatusMeta(b.status).label,
      'File Scan': b.docName || 'Chưa đính kèm',
      'Ghi Chú': b.notes || ''
    }));

    const worksheet = window.XLSX.utils.json_to_sheet(excelData);
    const workbook = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(workbook, worksheet, 'Van_Don_BL');

    const todayStr = new Date().toISOString().slice(0, 10);
    window.XLSX.writeFile(workbook, `Danh_Sach_Van_Don_BL_${todayStr}.xlsx`);
    toast(`Đã xuất ${targetList.length} vận đơn ra Excel thành công!`, 'success');
  } catch (err) {
    toast(`Lỗi khi xuất file Excel: ${err.message}`, 'error');
  }
}
window.exportBLExcel = exportBLExcel;

/**
 * Modal Xem Chi Tiết Vận Đơn Quốc Tế (Bill of Lading Viewer)
 */
export async function viewBLDetail(blId, blData = null) {
  let bl = blData || currentBLs.find(b => b.id === blId);
  if (!bl && blId) {
    try {
      const res = await api.get(`/api/invoices/${blId}`);
      const inv = res.data;
      if (inv) {
        let meta = {};
        try { if (inv.notes && inv.notes.startsWith('{')) meta = JSON.parse(inv.notes); } catch (e) {}
        bl = {
          id: inv.id,
          blNumber: inv.invoiceNumber,
          issueDate: inv.invoiceDate,
          shipmentId: inv.shipmentId,
          shipmentCode: inv.shipmentCode || '---',
          partnerName: inv.partnerName || '---',
          shippingLine: meta.shippingLine || 'COSCO SHIPPING',
          vesselVoyage: meta.vesselVoyage || 'COSCO PRIDE / 024E',
          pol: meta.pol || 'Shanghai Port, China',
          pod: meta.pod || 'Cat Lai Port, Ho Chi Minh City',
          containerNo: meta.containerNo || 'TGHU9843210',
          sealNo: meta.sealNo || 'SL-88992',
          totalPackages: meta.packages || 0,
          grossWeight: meta.grossWeight || 0,
          blType: meta.blType || 'Master B/L',
          freightTerm: inv.paymentTerms || meta.freightTerm || 'Freight Prepaid',
          status: meta.status || 'Original',
          notes: meta.notes || ''
        };
      }
    } catch(e) {}
  }
  if (!bl) return;

  const content = `
    <div style="padding: 10px 0;">
      <div class="bl-doc-container" id="bl-print-area">
        <!-- 1. B/L Official Header -->
        <div class="bl-doc-header">
          <div>
            <div class="bl-doc-carrier-brand">${bl.shippingLine}</div>
            <div class="bl-doc-carrier-sub">BILL OF LADING FOR OCEAN TRANSPORT OR MULTIMODAL TRANSPORT</div>
            <div class="bl-doc-type-text">Standard BIMCO / FIATA Format • Negotiable Ocean Bill of Lading</div>
          </div>
          <div class="bl-doc-number-box">
            <div class="bl-doc-number-label">B/L NUMBER (SỐ VẬN ĐƠN)</div>
            <div class="bl-doc-number-val">${bl.blNumber}</div>
            <div style="margin-top: 4px; display: flex; gap: 4px; justify-content: flex-end;">
              <span class="status-chip chip-transit" style="background:#e0f2fe; color:#0369a1; font-weight:700;">${bl.blType}</span>
              <span class="status-chip chip-completed" style="font-weight:700;">${bl.status}</span>
            </div>
          </div>
        </div>

        <!-- 2. Parties Grid (Shipper, Consignee) -->
        <div class="bl-doc-grid-2">
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">SHIPPER / CONSIGNOR (NGƯỜI GỬI HÀNG):</div>
            <div class="bl-doc-box-title">${bl.partnerName}</div>
            <div class="bl-doc-box-sub">NO. 128, GONGYE 2ND RD., DOULIU CITY, YUNLIN COUNTY 640, TAIWAN<br>TEL: +886 5 551 8899 | TAX CODE: TW89234102</div>
          </div>
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">CONSIGNEE (NGƯỜI NHẬN HÀNG):</div>
            <div class="bl-doc-box-title">CONG TY TNHH XUAT NHAP KHAU IMEX N VIETNAM</div>
            <div class="bl-doc-box-sub">CAT LAI INDUSTRIAL ZONE, THU DUC CITY, HO CHI MINH CITY, VIETNAM<br>TAX CODE: 0318992011 | EMAIL: LOGISTICS@IMEXN.COM</div>
          </div>
        </div>

        <!-- 3. Notify Party -->
        <div class="bl-doc-box" style="border-bottom: 1px solid #cbd5e1; background: #fafafa;">
          <div class="bl-doc-box-label">NOTIFY PARTY (BÊN ĐƯỢC THÔNG BÁO HÀNG ĐẾN):</div>
          <div style="font-size: 12px; font-weight: 700; color: #0f172a;">SAME AS CONSIGNEE (HOẶC ĐẠI LÝ FORWARDER TẠI CẢNG ĐÍCH)</div>
          <div style="font-size: 11px; color: #64748b; margin-top: 2px;">Lô hàng liên kết: <strong>${bl.shipmentCode}</strong></div>
        </div>

        <!-- 4. Vessel, POL, POD Grid -->
        <div class="bl-doc-grid-4">
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">OCEAN VESSEL & VOY NO.</div>
            <div style="font-size: 12.5px; font-weight: 800; color: #0369a1;">${bl.vesselVoyage}</div>
          </div>
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">PORT OF LOADING (POL)</div>
            <div style="font-size: 12px; font-weight: 700; color: #0f172a;">${bl.pol}</div>
          </div>
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">PORT OF DISCHARGE (POD)</div>
            <div style="font-size: 12px; font-weight: 700; color: #0f172a;">${bl.pod}</div>
          </div>
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">PLACE OF DELIVERY</div>
            <div style="font-size: 12px; font-weight: 700; color: #0f172a;">Cat Lai CY / ICD, Vietnam</div>
          </div>
        </div>

        <!-- 5. Cargo Table -->
        <table class="bl-doc-table-cargo">
          <thead>
            <tr>
              <th style="width: 25%;">Container No. / Seal No.</th>
              <th style="width: 15%;">Marks & Numbers</th>
              <th style="width: 35%;">No. of Packages & Description of Goods</th>
              <th style="width: 13%; text-align: right;">Gross Weight</th>
              <th style="width: 12%; text-align: right;">Measurement</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <div style="font-family: monospace; font-size: 13px; font-weight: 800; color: #0284c7;">${bl.containerNo || 'TGHU9843210'}</div>
                <div style="font-size: 11px; color: #64748b; margin-top: 3px;">Seal No: <strong>${bl.sealNo || 'SL-88992'}</strong></div>
                <div style="font-size: 10.5px; color: #475569; margin-top: 2px;">40' High Cube Dry (40HQ)</div>
              </td>
              <td>
                <div style="font-weight: 700;">N/M</div>
                <div style="font-size: 10.5px; color: #64748b;">(SHP: ${bl.shipmentCode})</div>
              </td>
              <td>
                <div style="font-weight: 800; color: #0f172a;">${bl.totalPackages || 222} PACKAGES / KIỆN</div>
                <div style="color: #334155; margin-top: 2px;">100% POLYESTER FILAMENT YARN (SỢI DỆT CÔNG NGHIỆP)</div>
                <div style="font-size: 10.5px; color: #64748b; margin-top: 3px; font-style: italic;">SAID TO CONTAIN / SHIPPED ON BOARD CLEAN</div>
              </td>
              <td style="text-align: right;">
                <div style="font-weight: 800; color: #0f172a; font-size: 12.5px;">${Number(bl.grossWeight || 22).toLocaleString()} KGS</div>
                <div style="font-size: 10.5px; color: #64748b;">Net: ${(Number(bl.grossWeight || 22) * 0.95).toFixed(0)} KGS</div>
              </td>
              <td style="text-align: right; font-weight: 700; color: #0f172a;">
                15.50 CBM
              </td>
            </tr>
          </tbody>
        </table>

        <!-- 6. Freight Details & Issue Information -->
        <div class="bl-doc-footer-meta">
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">FREIGHT & CHARGES</div>
            <div style="font-size: 12.5px; font-weight: 800; color: #15803d;">${bl.freightTerm}</div>
            <div style="font-size: 10.5px; color: #64748b; margin-top: 2px;">Freight payable at destination / origin</div>
          </div>
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">SHIPPED ON BOARD DATE</div>
            <div style="font-size: 12.5px; font-weight: 700; color: #0f172a;">${bl.issueDate ? new Date(bl.issueDate).toLocaleDateString('vi-VN') : '---'}</div>
            <div style="font-size: 10.5px; color: #64748b; margin-top: 2px;">Originals: 3/3 (THREE ORIGINAL B/L)</div>
          </div>
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">PLACE & DATE OF ISSUE</div>
            <div style="font-size: 12px; font-weight: 700; color: #0f172a;">Cat Lai, ${bl.issueDate ? new Date(bl.issueDate).toLocaleDateString('vi-VN') : '---'}</div>
          </div>
        </div>

        <!-- 7. Stamp & Signature Block -->
        <div class="bl-doc-sign-area">
          <div>
            <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase;">SPECIAL INSTRUCTIONS / NOTES:</div>
            <div style="font-size: 11px; color: #334155; max-width: 450px; margin-top: 2px;">${bl.notes || 'Hàng nguyên container FCL/FCL. Miễn phí lưu bãi DEM/DET 14 ngày tại cảng đến.'}</div>
          </div>
          <div class="bl-doc-stamp-box">
            <div>SIGNED FOR THE CARRIER</div>
            <div style="font-weight: 800; font-size: 12px; margin-top: 2px;">${bl.shippingLine}</div>
            <div style="font-size: 10px; color: #64748b;">AS CARRIER / AUTHORIZED AGENT</div>
          </div>
        </div>

        ${bl.docName ? `
          <div style="padding: 10px 16px; background: #f8fafc; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: center;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-weight: 600; color: #334155; font-size: 12px;">File scan đính kèm:</span>
              <span style="font-weight: 600; font-size: 12px; color: #0f172a;">${escapeHtml(bl.docName)}</span>
            </div>
            ${bl.docId ? `
              <button type="button" class="btn btn-default btn-sm" onclick="window.downloadBLDoc('${bl.docId}', '${escapeHtml(bl.docName)}')">
                Tải file scan B/L
              </button>
            ` : ''}
          </div>
        ` : ''}
      </div>

      <!-- Bottom Actions Toolbar (No-Print) -->
      <div class="no-print" style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; max-width: 860px; margin-left: auto; margin-right: auto;">
        <button class="btn btn-default" onclick="window.handleDownloadBL('${bl.id}')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
          Tải dữ liệu B/L
        </button>
        <button class="btn btn-default" onclick="window.printBL('${bl.id}')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
          In khổ A4
        </button>
        <button class="btn btn-primary" onclick="window.editBL('${bl.id}')" style="color: #ffffff;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>
          Chỉnh sửa
        </button>
        <button class="btn btn-default" id="btn-close-bl-view">
          Đóng
        </button>
      </div>
    </div>
  `;

  openModal(`Chi Tiết Vận Đơn Đường Biển: ${bl.blNumber}`, content);
  document.getElementById('btn-close-bl-view')?.addEventListener('click', closeModal);
}
window.viewBLDetail = viewBLDetail;

/**
 * Tải file đính kèm của B/L
 */
window.downloadBLDoc = async function(docId, fileName) {
  try {
    const token = getToken();
    const res = await fetch(`${API_BASE}/api/documents/${docId}/download`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Không thể tải file đính kèm');
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'Bill_of_Lading_File';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    toast('Đã tải file B/L thành công!', 'success');
  } catch (err) {
    toast(`Lỗi khi tải file: ${err.message}`, 'error');
  }
};

/**
 * Tải dữ liệu B/L
 */
window.handleDownloadBL = async function(blId, blData = null) {
  let bl = blData || currentBLs.find(b => b.id === blId);
  if (!bl && blId) {
    try {
      const [invRes, docRes] = await Promise.all([
        api.get(`/api/invoices/${blId}`).catch(() => null),
        api.get(`/api/documents?entityType=Invoice&entityId=${blId}`).catch(() => ({ data: [] }))
      ]);
      const inv = invRes?.data;
      const docs = docRes?.data?.items || docRes?.data || [];
      if (inv) {
        let meta = {};
        try { if (inv.notes && inv.notes.startsWith('{')) meta = JSON.parse(inv.notes); } catch (e) {}
        bl = {
          id: inv.id,
          blNumber: inv.invoiceNumber,
          issueDate: inv.invoiceDate,
          shipmentId: inv.shipmentId,
          shipmentCode: inv.shipmentCode || '---',
          partnerName: inv.partnerName || '---',
          shippingLine: meta.shippingLine || 'COSCO SHIPPING',
          vesselVoyage: meta.vesselVoyage || 'COSCO PRIDE / 024E',
          pol: meta.pol || 'Shanghai Port, China',
          pod: meta.pod || 'Cat Lai Port, Ho Chi Minh City',
          containerNo: meta.containerNo || 'TGHU9843210',
          sealNo: meta.sealNo || 'SL-88992',
          totalPackages: meta.packages || 0,
          grossWeight: meta.grossWeight || 0,
          blType: meta.blType || 'Master B/L',
          freightTerm: inv.paymentTerms || meta.freightTerm || 'Freight Prepaid',
          status: meta.status || 'Original',
          docId: docs[0]?.id,
          docName: docs[0]?.originalFileName || docs[0]?.fileName,
          notes: meta.notes || ''
        };
      }
    } catch(e) {}
  }
  if (!bl) return;

  if (bl.docId) {
    await window.downloadBLDoc(bl.docId, bl.docName);
  } else {
    toast(`Đang xuất dữ liệu vận đơn ${bl.blNumber}...`, 'info');
    const content = `================================================================================
                    BILL OF LADING FOR OCEAN TRANSPORT
                          ${bl.shippingLine}
================================================================================
B/L NUMBER:          ${bl.blNumber}
B/L TYPE:            ${bl.blType}
STATUS:              ${bl.status}
FREIGHT TERM:        ${bl.freightTerm}
ISSUE DATE:          ${bl.issueDate ? new Date(bl.issueDate).toLocaleDateString('vi-VN') : 'N/A'}

SHIPPER:             ${bl.partnerName}
CONSIGNEE:           CONG TY TNHH XUAT NHAP KHAU IMEX N VIETNAM
NOTIFY PARTY:        SAME AS CONSIGNEE

VESSEL / VOYAGE:     ${bl.vesselVoyage}
PORT OF LOADING:     ${bl.pol}
PORT OF DISCHARGE:   ${bl.pod}
PLACE OF DELIVERY:   Cat Lai CY, Ho Chi Minh City, Vietnam

CONTAINER NO.:       ${bl.containerNo}
SEAL NO.:            ${bl.sealNo}
TOTAL PACKAGES:      ${bl.totalPackages} PACKAGES / KIEN
GROSS WEIGHT:        ${bl.grossWeight} KGS
MEASUREMENT:         15.50 CBM
GOODS DESCRIPTION:   100% POLYESTER FILAMENT YARN (SOI DET CONG NGHIEP)
LINKED SHIPMENT:     ${bl.shipmentCode}
NOTES:               ${bl.notes || 'None'}
================================================================================
Signed for the Carrier: ${bl.shippingLine}
`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bill_of_Lading_${bl.blNumber}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    toast(`Đã tải chứng từ vận đơn ${bl.blNumber} thành công!`, 'success');
  }
};

/**
 * In B/L khổ A4 chuẩn
 */
window.printBL = function(blId) {
  const printContent = document.getElementById('bl-print-area');
  if (printContent) {
    window.print();
  } else {
    window.viewBLDetail(blId);
    setTimeout(() => window.print(), 350);
  }
};

/**
 * Mở modal chỉnh sửa B/L
 */
window.editBL = function(blId) {
  const bl = currentBLs.find(b => b.id === blId);
  openBLModal(bl);
};

/**
 * Mở modal tạo mới hoặc chỉnh sửa B/L
 */
export async function openBLModal(bl = null, onSaved = null, defaultShipmentId = null) {
  const isEdit = !!bl;
  let shipments = [], existingBLs = [];
  try {
    const [res, invRes] = await Promise.all([
      api.get('/api/shipments?pageSize=200'),
      api.get('/api/invoices?pageSize=500').catch(() => ({ data: [] }))
    ]);
    shipments = res.data?.items || res.data || [];
    const allInvs = invRes.data?.items || invRes.data || [];
    existingBLs = allInvs.filter(i => i.type === 'BillOfLading');
  } catch (e) {}

  const hasExistingBL = (shipId) => {
    const sid = String(shipId || '').toLowerCase();
    if (!sid) return false;
    return existingBLs.some(i => String(i.shipmentId || '').toLowerCase() === sid && (!isEdit || String(i.id || '').toLowerCase() !== String(bl?.id || '').toLowerCase()));
  };

  const targetShipmentId = bl?.shipmentId || defaultShipmentId;
  if (!isEdit && targetShipmentId && hasExistingBL(targetShipmentId)) {
    toast('Mỗi lô hàng chỉ được phép có 1 Vận đơn (B/L)! Vui lòng xóa vận đơn hiện tại nếu muốn tạo lại.', 'warning');
    return;
  }

  const activeShipments = shipments.filter(s => {
    if (targetShipmentId && String(s.id).toLowerCase() === String(targetShipmentId).toLowerCase()) return true;
    if (s.status === 'Completed' || s.status === 'Cancelled') return false;
    return !hasExistingBL(s.id);
  });

  const shpOptions = activeShipments.map(s => `
    <option value="${s.id}" ${targetShipmentId && String(s.id).toLowerCase() === String(targetShipmentId).toLowerCase() ? 'selected' : ''} 
      data-code="${s.shipmentCode}" 
      data-pol="${s.portOfLoading || ''}" 
      data-pod="${s.portOfDischarge || ''}" 
      data-partner="${s.supplierName || s.customerName || ''}"
      data-gw="${s.totalGrossWeight || ''}"
      data-qty="${s.totalQuantity || ''}">
      ${s.shipmentCode} - ${s.supplierName || s.customerName || 'Lô hàng'} (${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'})
    </option>
  `).join('');

  const defaultDate = bl?.issueDate ? bl.issueDate.split('T')[0] : new Date().toISOString().split('T')[0];

  const content = `
    <form id="form-bl" class="sdw-form">
      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">1. Thông tin vận đơn &amp; Lô hàng</span>
          <span class="sdw-section-sub">Tối đa 1 Vận đơn (B/L) mỗi lô hàng</span>
        </div>
        <div class="sdw-grid-2" style="margin-bottom:10px;">
          <div class="sdw-field">
            <label class="sdw-label required">Lô Hàng Liên Kết</label>
            <select id="bl-shipment-id" class="sdw-select" required ${defaultShipmentId ? 'disabled' : ''}>
              <option value="">-- Chọn lô hàng liên kết --</option>
              ${shpOptions}
            </select>
          </div>
          <div class="sdw-field">
            <label class="sdw-label required">Số Vận Đơn (B/L Number)</label>
            <input type="text" id="bl-number" class="sdw-input" required placeholder="VD: COSU63289104, ONE12345678..." value="${bl?.blNumber || ''}" style="font-family: ui-monospace, Consolas, monospace; font-weight: 700; color: #0266b3;">
          </div>
        </div>
        <div class="sdw-grid-3">
          <div class="sdw-field">
            <label class="sdw-label">Loại Vận Đơn (B/L Type)</label>
            <select id="bl-type" class="sdw-select">
              <option value="Master B/L" ${bl?.blType === 'Master B/L' ? 'selected' : ''}>Master B/L (MBL)</option>
              <option value="House B/L" ${bl?.blType === 'House B/L' ? 'selected' : ''}>House B/L (HBL)</option>
              <option value="Telex Release" ${bl?.blType === 'Telex Release' ? 'selected' : ''}>Surrendered / Telex Release</option>
              <option value="Seaway Bill" ${bl?.blType === 'Seaway Bill' ? 'selected' : ''}>Seaway Bill</option>
            </select>
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Ngày On-Board / Phát Hành</label>
            <input type="date" id="bl-issue-date" class="sdw-input" value="${defaultDate}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Trạng Thái Vận Đơn</label>
            <select id="bl-status" class="sdw-select">
              <option value="Draft" ${bl?.status === 'Draft' ? 'selected' : ''}>1. Draft B/L (Đang kiểm tra)</option>
              <option value="Confirmed" ${bl?.status === 'Confirmed' ? 'selected' : ''}>2. B/L Confirmed (Đã xác nhận nội dung)</option>
              <option value="OnBoard" ${bl?.status === 'OnBoard' ? 'selected' : ''}>3. On Board (Đã xếp lên tàu)</option>
              <option value="Original" ${(!bl?.status || bl?.status === 'Original') ? 'selected' : ''}>4. Original (B/L Gốc phát hành)</option>
              <option value="Surrendered" ${bl?.status === 'Surrendered' ? 'selected' : ''}>5. Telex Release / Surrendered (Đã điện giao)</option>
              <option value="ArrivalNotice" ${bl?.status === 'ArrivalNotice' ? 'selected' : ''}>6. Arrival Notice (Đã có thông báo hàng đến)</option>
              <option value="EDO" ${bl?.status === 'EDO' ? 'selected' : ''}>7. EDO (Đã nhận lệnh giao hàng điện tử)</option>
              <option value="Released" ${bl?.status === 'Released' ? 'selected' : ''}>8. Delivery Completed (Đã hoàn tất giao nhận)</option>
            </select>
          </div>
        </div>
      </div>

      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">2. Tuyến vận chuyển &amp; Container</span>
          <span class="sdw-section-sub">Thông tin tàu, cảng, container &amp; trọng lượng</span>
        </div>
        <div class="sdw-grid-2" style="margin-bottom:10px;">
          <div class="sdw-field">
            <label class="sdw-label">Hãng Tàu / Vận Chuyển</label>
            <input type="text" id="bl-shipping-line" class="sdw-input" placeholder="Nhập tên hãng tàu (VD: COSCO, EVERGREEN, ONE, MAERSK...)" value="${escapeHtml(bl?.shippingLine || '')}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Tên Tàu &amp; Chuyến (Vessel/Voy)</label>
            <input type="text" id="bl-vessel-voyage" class="sdw-input" placeholder="VD: COSCO PRIDE / 024E" value="${escapeHtml(bl?.vesselVoyage || '')}">
          </div>
        </div>
        <div class="sdw-grid-3" style="margin-bottom:10px;">
          <div class="sdw-field">
            <label class="sdw-label">Cảng Xếp Hàng (POL)</label>
            <input type="text" id="bl-pol" class="sdw-input" placeholder="Cảng xếp hàng (POL)..." value="${escapeHtml(bl?.pol || '')}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Cảng Dỡ Hàng (POD)</label>
            <input type="text" id="bl-pod" class="sdw-input" placeholder="Cảng dỡ hàng (POD)..." value="${escapeHtml(bl?.pod || '')}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Điều Kiện Cước (Freight)</label>
            <select id="bl-freight-term" class="sdw-select">
              <option value="Freight Prepaid" ${bl?.freightTerm === 'Freight Prepaid' ? 'selected' : ''}>Freight Prepaid (CIF, CFR)</option>
              <option value="Freight Collect" ${bl?.freightTerm === 'Freight Collect' ? 'selected' : ''}>Freight Collect (FOB, EXW)</option>
            </select>
          </div>
        </div>
        <div class="sdw-grid-4">
          <div class="sdw-field">
            <label class="sdw-label">Số Container</label>
            <input type="text" id="bl-container-no" class="sdw-input" placeholder="TGHU9843210..." value="${bl?.containerNo || ''}" style="font-family: ui-monospace, Consolas, monospace;">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Số Chì (Seal No.)</label>
            <input type="text" id="bl-seal-no" class="sdw-input" placeholder="SL-88992..." value="${bl?.sealNo || ''}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Số Kiện (Packages)</label>
            <input type="number" id="bl-packages" class="sdw-input" placeholder="222" value="${bl?.totalPackages || ''}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Tổng GW (kg)</label>
            <input type="number" step="0.01" id="bl-gw" class="sdw-input" placeholder="0" value="${bl?.grossWeight || ''}">
          </div>
        </div>
      </div>

      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">3. Tệp Scan B/L &amp; Ghi chú</span>
        </div>
        <div class="sdw-file-drop" style="margin-bottom:10px;">
          <input type="file" id="bl-file" class="sdw-input" accept=".pdf,.xlsx,.xlsm,.xls,.docx,.doc,.png,.jpg,.jpeg,.webp" style="height:auto; padding:6px 8px;">
          ${bl?.docName
            ? `<div class="sdw-hint" style="color:#15803d;">File hiện tại: <strong>${escapeHtml(bl.docName)}</strong> (chọn file mới nếu muốn thay thế)</div>`
            : `<span class="sdw-hint">Hệ thống tự động lưu file vào Kho chứng từ danh mục "Vận đơn (B/L)".</span>`}
        </div>
        <div class="sdw-field">
          <label class="sdw-label">Ghi Chú</label>
          <textarea id="bl-notes" class="sdw-textarea" rows="2" placeholder="Ghi chú về đại lý giao nhận, điều kiện trả vỏ container, free time DEM/DET...">${bl?.notes || ''}</textarea>
        </div>
      </div>
    </form>
  `;

  const blFooter = `
    <div class="sdw-footer-left">Kéo bôi đen văn bản thoải mái — không tự đóng khi di chuột ra ngoài</div>
    <div class="sdw-footer-right">
      <button type="button" class="btn btn-default" id="btn-cancel-bl">Hủy Bỏ</button>
      <button type="submit" form="form-bl" class="btn btn-primary" style="color: #ffffff;">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
        ${isEdit ? 'Lưu Thay Đổi' : 'Tạo Vận Đơn'}
      </button>
    </div>
  `;

  const blTitle = `<span class="sdw-badge">B/L</span><span>${isEdit ? `Chỉnh Sửa Vận Đơn: ${escapeHtml(bl.blNumber)}` : 'Tạo Mới Vận Đơn Đường Biển (Bill of Lading)'}</span>`;
  openDrawer(blTitle, content, blFooter, '800px');

  // Auto-fill POL, POD, Packages & Gross Weight from linked shipment's actual items & voyage info
  const selShp = document.getElementById('bl-shipment-id');
  const syncFromShipment = async (shipId) => {
    if (!shipId || isEdit) return;
    const polEl = document.getElementById('bl-pol');
    const podEl = document.getElementById('bl-pod');
    const pkgEl = document.getElementById('bl-packages');
    const gwEl = document.getElementById('bl-gw');

    // Quick fallback from option attributes while full detail loads
    const opt = selShp?.options?.[selShp.selectedIndex];
    if (opt && opt.value === shipId) {
      const optPol = opt.getAttribute('data-pol') || '';
      const optPod = opt.getAttribute('data-pod') || '';
      const optGw = opt.getAttribute('data-gw') || '';
      if (polEl) polEl.value = optPol;
      if (podEl) podEl.value = optPod;
      if (gwEl && optGw) gwEl.value = optGw;
    }

    try {
      const detailRes = await api.get(`/api/shipments/${shipId}`);
      const detail = detailRes?.data || detailRes;
      if (!detail) return;
      // Ensure user didn't close modal or switch to a different shipment mid-flight
      const curSelected = defaultShipmentId || document.getElementById('bl-shipment-id')?.value;
      if (String(curSelected || '').toLowerCase() !== String(shipId).toLowerCase()) return;

      const items = Array.isArray(detail.items) ? detail.items : [];
      const sumPackages = items.reduce((acc, it) => acc + (Number(it.packages) || 0), 0);
      const sumGw = items.reduce((acc, it) => acc + (Number(it.grossWeight) || 0), 0);
      const finalGw = sumGw > 0 ? sumGw : (Number(detail.totalGrossWeight) || 0);

      if (polEl) polEl.value = detail.portOfLoading || '';
      if (podEl) podEl.value = detail.portOfDischarge || '';
      if (pkgEl) pkgEl.value = sumPackages > 0 ? String(Math.round(sumPackages)) : '';
      if (gwEl) gwEl.value = finalGw > 0 ? String(Math.round(finalGw * 1000) / 1000) : '';
    } catch (_) {}
  };

  selShp?.addEventListener('change', (e) => {
    const shipId = e.target?.value;
    if (shipId) syncFromShipment(shipId);
  });

  if (!isEdit && targetShipmentId) {
    syncFromShipment(targetShipmentId);
  }

  document.getElementById('btn-cancel-bl')?.addEventListener('click', closeModal);

  document.getElementById('form-bl')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const shipmentId = defaultShipmentId || document.getElementById('bl-shipment-id').value;
    const blNumber = document.getElementById('bl-number').value.trim();
    if (!shipmentId) { toast('Vui lòng chọn lô hàng liên kết!', 'warning'); return; }
    if (!blNumber) { toast('Vui lòng nhập số vận đơn B/L!', 'warning'); return; }
    if (!isEdit && hasExistingBL(shipmentId)) {
      toast('Mỗi lô hàng chỉ được phép có 1 Vận đơn (B/L)!', 'warning');
      return;
    }

    const meta = {
      blType: document.getElementById('bl-type').value,
      shippingLine: document.getElementById('bl-shipping-line').value.trim(),
      vesselVoyage: document.getElementById('bl-vessel-voyage').value.trim(),
      pol: document.getElementById('bl-pol').value.trim(),
      pod: document.getElementById('bl-pod').value.trim(),
      containerNo: document.getElementById('bl-container-no').value.trim(),
      sealNo: document.getElementById('bl-seal-no').value.trim(),
      packages: parseFloat(document.getElementById('bl-packages').value) || 0,
      grossWeight: parseFloat(document.getElementById('bl-gw').value) || 0,
      freightTerm: document.getElementById('bl-freight-term').value,
      status: document.getElementById('bl-status').value,
      notes: document.getElementById('bl-notes').value.trim()
    };

    const payload = {
      invoiceNumber: blNumber,
      invoiceDate: document.getElementById('bl-issue-date').value ? new Date(document.getElementById('bl-issue-date').value).toISOString() : new Date().toISOString(),
      type: 'BillOfLading',
      paymentTerms: meta.freightTerm,
      currency: 'USD',
      notes: JSON.stringify(meta),
      shipmentId: shipmentId,
      items: []
    };

    try {
      let savedInvoiceId = bl?.id;
      if (isEdit && !bl.isSample && !bl.isDocVirtual) {
        await api.put(`/api/invoices/${bl.id}`, payload);
      } else {
        const createRes = await api.post('/api/invoices', payload);
        savedInvoiceId = createRes.data?.id;
      }

      // Upload file if selected
      const fileInput = document.getElementById('bl-file');
      if (fileInput?.files?.[0]) {
        const file = fileInput.files[0];
        const formData = new FormData();
        formData.append('File', file);
        formData.append('Category', 'BillOfLading');
        formData.append('ShipmentId', shipmentId);
        if (savedInvoiceId) {
          formData.append('EntityType', 'Invoice');
          formData.append('EntityId', savedInvoiceId);
        }
        formData.append('Description', `Vận đơn B/L: ${blNumber}`);

        const token = getToken();
        await fetch(`${API_BASE}/api/documents/upload`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` },
          body: formData
        });
      }

      closeModal();
      toast(isEdit ? `Cập nhật vận đơn ${blNumber} thành công!` : `Tạo mới vận đơn ${blNumber} thành công!`, 'success');
      if (onSaved) onSaved();
      await loadBLsData();
    } catch (err) {
      toast(`Lỗi khi lưu vận đơn: ${err.message}`, 'error');
    }
  });
}
window.openBLModal = openBLModal;

/**
 * Xóa 1 B/L với modal xác nhận chuẩn đẹp
 */
export async function deleteBL(blId, blNumber, onDeleted = null) {
  const isConfirm = await showConfirm({
    title: 'Xóa Vận Đơn Đường Biển',
    message: 'Bạn có chắc chắn muốn xóa chứng từ vận đơn này khỏi hệ thống?',
    highlight: blNumber,
    type: 'danger',
    confirmText: 'Xóa Vận Đơn'
  });
  if (!isConfirm) return;

  try {
    const bl = currentBLs.find(b => b.id === blId);
    if (bl && !bl.isSample && !bl.isDocVirtual) {
      await api.delete(`/api/invoices/${blId}`);
    } else if (bl?.isDocVirtual) {
      await api.delete(`/api/documents/${blId}`);
    } else {
      await api.delete(`/api/invoices/${blId}`).catch(() => api.delete(`/api/documents/${blId}`));
    }
    toast(`Đã xóa vận đơn ${blNumber} thành công!`, 'success');
    if (onDeleted) onDeleted();
    selectedId = null;
    await loadBLsData();
  } catch (err) {
    toast(`Lỗi khi xóa: ${err.message}`, 'error');
  }
}
window.deleteBL = deleteBL;

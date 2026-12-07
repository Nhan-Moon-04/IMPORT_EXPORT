/**
 * IMEX N — Tờ Khai Hải Quan Điện Tử VNACCS/VCIS (/customs-declarations)
 * Built on Canonical Master Data Workspace (.uwx-*) & Dedicated customs-declarations.css (.tkhq-*).
 * Powered by vnaccsExcelParser.js for 100% accurate VNACCS 7N / 7X Excel reading.
 */
import { api, toast, openModal, closeModal, showConfirm, API_BASE, getToken } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';
import {
  DECLARATION_TYPES,
  parseCustomsDeclarationExcel,
  parseCustomsMeta,
  serializeCustomsMeta,
  findBestMatchingProduct
} from './vnaccsExcelParser.js';

export {
  parseCustomsDeclarationExcel,
  parseCustomsMeta,
  findBestMatchingProduct
};

const MIN_VISIBLE_COLS = 4;
const COL_STORAGE_KEY = 'xnk_tkhq_cols_v2';

const CHANNEL_META = {
  1: { code: 1, label: 'Luồng Xanh', fullLabel: 'Luồng Xanh (1) — Miễn kiểm tra chi tiết (Thông quan)', cls: 'is-green', printColor: '#15803d' },
  2: { code: 2, label: 'Luồng Vàng', fullLabel: 'Luồng Vàng (2) — Kiểm tra chi tiết hồ sơ Hải quan', cls: 'is-yellow', printColor: '#b45309' },
  3: { code: 3, label: 'Luồng Đỏ', fullLabel: 'Luồng Đỏ (3) — Kiểm tra hồ sơ & Kiểm hóa thực tế', cls: 'is-red', printColor: '#dc2626' },
  0: { code: 0, label: 'Chưa phân luồng', fullLabel: 'Chưa có kết quả phân luồng', cls: 'is-pending', printColor: '#475569' }
};

const DEFAULT_COLUMNS = [
  { key: 'declarationNumber', label: 'Số tờ khai',            visible: true,  sortable: true,  width: '136px' },
  { key: 'status',            label: 'Phân luồng',            visible: true,  sortable: true,  width: '110px' },
  { key: 'declarationType',   label: 'Loại hình',             visible: true,  sortable: true,  width: '96px',  align: 'center' },
  { key: 'shipmentCode',      label: 'Mã lô hàng',            visible: true,  sortable: true,  width: '124px' },
  { key: 'declarationDate',   label: 'Ngày ĐK',               visible: true,  sortable: true,  width: '96px',  align: 'center' },
  { key: 'customsBranch',     label: 'Chi cục HQ',            visible: true,  sortable: true,  width: '118px' },
  { key: 'partnerName',       label: 'Đối tác',               visible: true,  sortable: true,  minWidth: '155px' },
  { key: 'valueUsd',          label: 'Trị giá nguyên tệ',     visible: true,  sortable: true,  width: '132px', align: 'right' },
  { key: 'exchangeRate',      label: 'Tỷ giá HQ',             visible: true,  sortable: true,  width: '84px',  align: 'right' },
  { key: 'taxableValueVnd',   label: 'Trị giá tính thuế (₫)', visible: true,  sortable: true,  width: '136px', align: 'right' },
  { key: 'totalTaxAmount',    label: 'Tiền thuế (₫)',         visible: true,  sortable: true,  width: '120px', align: 'right' },
  { key: 'hasFile',           label: 'Tệp TKHQ',              visible: false, sortable: false, width: '136px' }
];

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

function loadSavedCols() {
  try {
    const raw = localStorage.getItem(COL_STORAGE_KEY);
    if (!raw) return DEFAULT_COLUMNS.map(c => ({ ...c }));
    const saved = JSON.parse(raw);
    const loaded = DEFAULT_COLUMNS.map(c => ({
      ...c,
      visible: typeof saved[c.key] === 'boolean' ? saved[c.key] : c.visible
    }));
    if (loaded.filter(c => c.visible).length < MIN_VISIBLE_COLS) {
      return DEFAULT_COLUMNS.map(c => ({ ...c }));
    }
    return loaded;
  } catch {
    return DEFAULT_COLUMNS.map(c => ({ ...c }));
  }
}

function saveCols(cols) {
  try {
    const map = {};
    cols.forEach(c => { map[c.key] = c.visible; });
    localStorage.setItem(COL_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

function toLocalYmd(val) {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return val.trim();
  if (typeof val === 'string' && /^\d{1,2}\/\d{1,2}\/\d{4}/.test(val.trim())) {
    const m = val.trim().match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return `${m[3]}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
  }
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtVnd(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('vi-VN');
}

function fmtForeign(val, cur = 'USD') {
  if (val === null || val === undefined || val === '') return '—';
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  return `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;
}

function getSortSVG(activeCol, activeDir, colKey) {
  if (activeCol !== colKey) {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`;
  }
  return activeDir === 'asc'
    ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m18 15-6-6-6 6"/></svg>`
    : `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m6 9 6 6 6-6"/></svg>`;
}

// ── Module State ─────────────────────────────────────────────────────────────
let allDeclarations = [];
let allShipments = [];
let allProducts = [];
let allDocs = [];
let selectedIds = new Set();
let docCleanupFn = null;

const state = {
  keyword: '',
  channelFilter: 'ALL',     // 'ALL' | '1' | '2' | '3' | '0'
  flowFilter: 'ALL',        // 'ALL' | 'Import' | 'Export'
  scopeFilter: 'ALL',       // 'ALL' | 'foreign' | 'domestic'
  branchFilter: '',
  dateFrom: '',
  dateTo: '',
  preset: '',
  sortCol: 'declarationDate',
  sortDir: 'desc',
  page: 1,
  pageSize: getMisaPageSize('xnk_customs_page_size', 20),
  cols: loadSavedCols()
};

// ── Main Entry Point (/customs-declarations) ─────────────────────────────────
export async function renderCustomsDeclarations(container) {
  if (typeof docCleanupFn === 'function') {
    docCleanupFn();
    docCleanupFn = null;
  }

  selectedIds.clear();
  Object.assign(state, {
    keyword: '',
    channelFilter: 'ALL',
    flowFilter: 'ALL',
    scopeFilter: 'ALL',
    branchFilter: '',
    dateFrom: '',
    dateTo: '',
    preset: '',
    sortCol: 'declarationDate',
    sortDir: 'desc',
    page: 1,
    cols: loadSavedCols()
  });

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- 1. PRIMARY COMMAND & SORT / SEARCH TOOLBAR (Single-Row Guaranteed) -->
      <div class="uwx-toolbar tkhq-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="tkhqBtnAdd" class="uwx-btn uwx-btn-primary" title="Khai báo tờ khai hải quan mới">
            <i data-lucide="plus"></i>
            <span>Khai báo TKHQ</span>
          </button>

          <button type="button" id="tkhqBtnReadExcel" class="uwx-btn" title="Tải lên file Excel tờ khai VNACCS/ECUS (.xlsx) để tự động bóc tách Luồng, Tỷ giá, Thuế &amp; Dòng hàng">
            <i data-lucide="file-up"></i>
            <span>Đọc từ Excel</span>
          </button>
          <input type="file" id="tkhqQuickExcelInput" accept=".xlsx,.xls" style="display:none;">

          <span id="tkhqSelChip" class="uwx-sel-chip" style="display:none;">
            <span id="tkhqSelText">1 đã chọn</span>
            <button type="button" id="tkhqBtnClearSel" title="Bỏ chọn">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </span>

          <button type="button" id="tkhqBtnEdit" class="uwx-btn" disabled title="Chỉnh sửa tờ khai đang chọn">
            <i data-lucide="pencil"></i>
            <span>Sửa</span>
          </button>

          <button type="button" id="tkhqBtnPrint" class="uwx-btn" disabled title="In tờ khai hải quan chuẩn A4">
            <i data-lucide="printer"></i>
            <span>In A4</span>
          </button>

          <button type="button" id="tkhqBtnDelete" class="uwx-btn uwx-btn-danger" disabled title="Xóa các tờ khai đang chọn">
            <i data-lucide="trash-2"></i>
            <span>Xóa</span>
          </button>
        </div>

        <div class="uwx-tb-right">
          <select id="tkhqQuickSort" class="uwx-select" title="Sắp xếp danh sách tờ khai">
            <option value="declarationDate:desc">Ngày ĐK mới nhất</option>
            <option value="declarationDate:asc">Ngày ĐK cũ nhất</option>
            <option value="totalTaxAmount:desc">Tổng thuế cao → thấp</option>
            <option value="taxableValueVnd:desc">Trị giá tính thuế cao → thấp</option>
            <option value="exchangeRate:desc">Tỷ giá HQ cao → thấp</option>
            <option value="declarationNumber:asc">Số tờ khai A → Z</option>
          </select>

          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="tkhqSearchInput" placeholder="Tìm số TK, B/L, mã lô, chi cục..." autocomplete="off">
            <button type="button" id="tkhqBtnClearSearch" class="uwx-search-clear" title="Xóa từ khóa">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <button type="button" id="tkhqBtnExportExcel" class="uwx-btn" title="Xuất danh sách tờ khai hải quan ra Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span id="tkhqExportText">Xuất Excel</span>
          </button>

          <button type="button" id="tkhqBtnRefresh" class="uwx-btn uwx-btn-icon" title="Nạp lại dữ liệu">
            <i data-lucide="refresh-cw"></i>
          </button>

          <div class="uwx-col-wrap" id="tkhqColWrap">
            <button type="button" id="tkhqBtnCols" class="uwx-btn uwx-btn-icon" title="Tùy chỉnh cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS} cột)">
              <i data-lucide="sliders-horizontal"></i>
            </button>
            <div class="uwx-col-popover" id="tkhqColPopover">
              <div class="uwx-col-head">Cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS})</div>
              <div class="uwx-col-list" id="tkhqColList"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="tkhqBtnResetCols">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="tkhqBtnApplyCols">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. SECONDARY CHANNEL, FLOW, SCOPE, BRANCH & DATE RANGE SUBBAR -->
      <div class="uwx-subbar tkhq-subbar">
        <div class="uwx-subbar-left">
          <div class="uwx-seg tkhq-channel-seg" id="tkhqChannelSeg" role="group" aria-label="Phân luồng Hải quan">
            <button type="button" class="uwx-seg-item active" data-ch="ALL">
              <span>Tất cả</span>
              <span class="tkhq-seg-cnt" id="tkhqCntALL">0</span>
            </button>
            <button type="button" class="uwx-seg-item" data-ch="1" title="Luồng Xanh (1)">
              <span class="tkhq-seg-dot is-green"></span>
              <span>Xanh</span>
              <span class="tkhq-seg-cnt" id="tkhqCnt1">0</span>
            </button>
            <button type="button" class="uwx-seg-item" data-ch="2" title="Luồng Vàng (2)">
              <span class="tkhq-seg-dot is-yellow"></span>
              <span>Vàng</span>
              <span class="tkhq-seg-cnt" id="tkhqCnt2">0</span>
            </button>
            <button type="button" class="uwx-seg-item" data-ch="3" title="Luồng Đỏ (3)">
              <span class="tkhq-seg-dot is-red"></span>
              <span>Đỏ</span>
              <span class="tkhq-seg-cnt" id="tkhqCnt3">0</span>
            </button>
          </div>

          <span class="tkhq-tb-sep" aria-hidden="true"></span>

          <select id="tkhqFlowSelect" class="uwx-select tkhq-sub-select" title="Lọc theo loại hình Nhập / Xuất">
            <option value="ALL">Mọi loại hình</option>
            <option value="Import">Nhập khẩu</option>
            <option value="Export">Xuất khẩu</option>
            <option value="PENDING_CH">Chưa phân luồng</option>
          </select>

          <select id="tkhqScopeSelect" class="uwx-select tkhq-sub-select" title="Lọc nguồn gốc tờ khai">
            <option value="ALL">Mọi nguồn gốc</option>
            <option value="foreign">Ngoại thương (USD)</option>
            <option value="domestic">Trong nước (VNĐ)</option>
          </select>

          <select id="tkhqBranchSelect" class="uwx-select tkhq-sub-select" title="Lọc theo Chi cục Hải quan">
            <option value="">Tất cả Chi cục HQ</option>
          </select>

          <div class="uwx-date-range tkhq-date-range" id="tkhqDateRangeBox" title="Khoảng ngày đăng ký tờ khai">
            <i data-lucide="calendar"></i>
            <input type="date" id="tkhqDateFrom" class="uwx-date-input" aria-label="Từ ngày">
            <span class="uwx-date-sep">→</span>
            <input type="date" id="tkhqDateTo" class="uwx-date-input" aria-label="Đến ngày">
          </div>

          <button type="button" class="uwx-preset-chip" data-preset="month">Tháng này</button>
          <button type="button" class="uwx-preset-chip" data-preset="quarter">Quý này</button>
          <button type="button" class="uwx-preset-chip" data-preset="year">Năm nay</button>
        </div>

        <div class="uwx-subbar-right">
          <span id="tkhqDateMeta" class="tkhq-date-meta">Toàn bộ thời gian</span>

          <button type="button" id="tkhqBtnResetFilters" class="uwx-btn uwx-btn-xs" style="display:none;">
            <i data-lucide="rotate-ccw"></i>
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      <!-- 3. FULL-HEIGHT SCROLLABLE DATA GRID -->
      <div class="uwx-table-scroll" id="tkhqTableScroll">
        <table class="uwx-table tkhq-table" id="tkhqTable">
          <thead id="tkhqThead"></thead>
          <tbody id="tkhqTbody">
            <tr>
              <td colspan="14" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">Đang tải danh sách tờ khai hải quan VNACCS...</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 4. QUIET SINGLE-LINE LEDGER SUMMARY BAR -->
      <div class="uwx-ledger-foot" id="tkhqLedgerFoot"></div>

      <!-- 5. PAGINATION BAR -->
      <div id="tkhqPaginationBar"></div>
    </div>
  `;

  refreshIcons();
  bindWorkspaceEvents();
  registerGlobalHooks();
  await loadCustomsDeclarationsData();
}

// ── Data Loading & Hydration ─────────────────────────────────────────────────
async function loadCustomsDeclarationsData() {
  const tbody = document.getElementById('tkhqTbody');
  try {
    const [cdRes, shpRes, docRes, prodRes] = await Promise.all([
      api.get('/api/customsDeclarations?pageSize=500'),
      api.get('/api/shipments?pageSize=500'),
      api.get('/api/documents?pageSize=500'),
      api.get('/api/products?pageSize=500')
    ]);

    const rawDecls = cdRes?.data?.items || cdRes?.data || [];
    allShipments = shpRes?.data?.items || shpRes?.data || [];
    allDocs = docRes?.data?.items || docRes?.data || [];
    allProducts = prodRes?.data?.items || prodRes?.data || [];

    const shpMap = new Map(allShipments.map(s => [String(s.id).toLowerCase(), s]));

    allDeclarations = rawDecls.map(cd => {
      const sid = cd.shipmentId ? String(cd.shipmentId).toLowerCase() : '';
      const shp = (sid && shpMap.get(sid)) || allShipments.find(s => s.shipmentCode && s.shipmentCode === cd.shipmentCode) || null;
      const meta = parseCustomsMeta(cd.notes);

      // Tìm tệp đính kèm của tờ khai
      const cdIdLower = String(cd.id).toLowerCase();
      const declNumLower = String(cd.declarationNumber || '').toLowerCase();
      const doc = allDocs.find(d => {
        if (d.entityId && String(d.entityId).toLowerCase() === cdIdLower) return true;
        const fn = String(d.originalFileName || d.fileName || '').toLowerCase();
        if (declNumLower && declNumLower.length >= 8 && fn.includes(declNumLower)) return true;
        if (d.entityType === 'CustomsDeclaration' && sid && String(d.shipmentId || '').toLowerCase() === sid) return true;
        return false;
      });

      const shpCurrency = (shp?.currency || meta.currency || 'USD').toUpperCase();
      const isDomestic = meta.isDomestic || shpCurrency === 'VND';
      const currency = isDomestic ? 'VND' : (meta.currency || shpCurrency || 'USD');

      let valueUsd = meta.valueUsd;
      let exchangeRate = meta.exchangeRate;
      let taxableValueVnd = meta.taxableValueVnd;
      let importTaxAmount = meta.importTaxAmount || 0;
      let otherTaxAmount = meta.otherTaxAmount || 0;
      let vatAmount = meta.vatAmount || 0;
      let totalTaxAmount = meta.totalTaxAmount || 0;

      if (isDomestic) {
        if (taxableValueVnd === null || taxableValueVnd === undefined) {
          taxableValueVnd = shp?.totalValue || 0;
        }
        if (!vatAmount && taxableValueVnd) {
          vatAmount = Math.round(taxableValueVnd * (meta.vatRate ?? 8) / 100);
        }
        if (!totalTaxAmount) totalTaxAmount = vatAmount;
        valueUsd = null;
        exchangeRate = null;
      } else {
        if (valueUsd === null || valueUsd === undefined) {
          valueUsd = shp?.totalValue ?? null;
        }
        if ((taxableValueVnd === null || taxableValueVnd === undefined) && valueUsd && exchangeRate) {
          taxableValueVnd = Math.round(valueUsd * exchangeRate);
        }
        if (!totalTaxAmount && taxableValueVnd) {
          if (!importTaxAmount && meta.importTaxRate) {
            importTaxAmount = Math.round(taxableValueVnd * meta.importTaxRate / 100);
          }
          if (!vatAmount && meta.vatRate !== undefined) {
            vatAmount = Math.round((taxableValueVnd + importTaxAmount + otherTaxAmount) * meta.vatRate / 100);
          }
          totalTaxAmount = importTaxAmount + otherTaxAmount + vatAmount;
        }
      }

      const declType = (cd.declarationType || (shp?.type === 'Export' ? 'B11' : 'A12')).toUpperCase();
      const isExportType = declType.startsWith('B') || declType === 'E52' || declType === 'E62' || declType === 'H21';
      const shipmentType = shp?.type || (isExportType ? 'Export' : 'Import');
      const partnerFromMeta = shipmentType === 'Export'
        ? (meta.importerName || meta.exporterName)
        : (meta.exporterName || meta.importerName);
      const partnerName = partnerFromMeta || shp?.supplierName || shp?.customerName || '';

      const rawStatus = typeof cd.status === 'number' ? cd.status : 1;
      const status = [0, 1, 2, 3].includes(rawStatus) ? rawStatus : 1;
      const declDate = cd.declarationDate || cd.createdAt;

      return {
        id: String(cd.id),
        declarationNumber: cd.declarationNumber || '—',
        declarationDate: declDate,
        declYmd: toLocalYmd(declDate),
        declTs: new Date(declDate || 0).getTime(),
        declarationType: declType,
        customsBranch: cd.customsBranch || '—',
        status,
        isDomestic,
        scope: isDomestic ? 'domestic' : 'foreign',
        currency,
        incoterms: meta.incoterms || '',
        valueUsd,
        exchangeRate,
        taxableValueVnd: taxableValueVnd || 0,
        importTaxRate: meta.importTaxRate || 0,
        importTaxAmount,
        otherTaxAmount,
        vatRate: meta.vatRate ?? 8,
        vatAmount,
        totalTaxAmount: totalTaxAmount || 0,
        shipmentId: cd.shipmentId || shp?.id || null,
        shipment: shp,
        shipmentCode: cd.shipmentCode || shp?.shipmentCode || '',
        shipmentType,
        partnerName,
        meta,
        notes: meta.userNotes || '',
        items: meta.items || [],
        docId: doc?.id || null,
        docName: doc ? (doc.originalFileName || doc.fileName) : ''
      };
    });

    const validIds = new Set(allDeclarations.map(x => x.id));
    for (const id of Array.from(selectedIds)) {
      if (!validIds.has(id)) selectedIds.delete(id);
    }

    populateBranchFilterOptions();
    renderAll();
  } catch {
    if (tbody) {
      tbody.innerHTML = `
        <tr>
          <td colspan="14" class="uwx-empty-cell" style="color:var(--amis-red);">
            Không thể kết nối máy chủ để tải danh sách tờ khai hải quan.
          </td>
        </tr>
      `;
    }
  }
}

function populateBranchFilterOptions() {
  const sel = document.getElementById('tkhqBranchSelect');
  if (!sel) return;
  const prev = state.branchFilter;
  const branches = Array.from(new Set(allDeclarations.map(d => d.customsBranch).filter(b => b && b !== '—'))).sort((a, b) => a.localeCompare(b, 'vi'));
  sel.innerHTML = `<option value="">Tất cả Chi cục Hải quan</option>` +
    branches.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join('');
  sel.value = prev;
  if (sel.value !== prev) {
    state.branchFilter = '';
    sel.value = '';
  }
}

// ── Filtering & Sorting ──────────────────────────────────────────────────────
function getBaseFilteredWithoutChannel() {
  const kw = state.keyword.trim().toLowerCase();
  const invalidDate = Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo);

  return allDeclarations.filter(d => {
    if (state.flowFilter === 'Import' && d.shipmentType !== 'Import') return false;
    if (state.flowFilter === 'Export' && d.shipmentType !== 'Export') return false;
    if (state.flowFilter === 'PENDING_CH' && d.status !== 0) return false;

    if (state.scopeFilter !== 'ALL' && d.scope !== state.scopeFilter) return false;
    if (state.branchFilter && d.customsBranch !== state.branchFilter) return false;

    if (!invalidDate) {
      if (state.dateFrom && (!d.declYmd || d.declYmd < state.dateFrom)) return false;
      if (state.dateTo && (!d.declYmd || d.declYmd > state.dateTo)) return false;
    }

    if (kw) {
      const hay = [
        d.declarationNumber,
        d.declarationType,
        d.shipmentCode,
        d.customsBranch,
        d.partnerName,
        d.meta.billOfLading,
        d.meta.invoiceNumber,
        d.meta.vesselName,
        d.meta.coFormNote,
        d.notes,
        d.docName
      ].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(kw)) return false;
    }

    return true;
  });
}

function getFilteredSortedRows() {
  const base = getBaseFilteredWithoutChannel();

  // Cập nhật bộ đếm phân luồng theo tập lọc cơ sở
  const counts = { ALL: base.length, 1: 0, 2: 0, 3: 0 };
  base.forEach(d => {
    if (counts[d.status] !== undefined) counts[d.status]++;
  });
  ['ALL', '1', '2', '3'].forEach(k => {
    const el = document.getElementById(`tkhqCnt${k}`);
    if (el) el.textContent = String(counts[k] ?? 0);
  });

  const filtered = state.channelFilter === 'ALL'
    ? [...base]
    : base.filter(d => Number(d.status) === Number(state.channelFilter));

  const dir = state.sortDir === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    switch (state.sortCol) {
      case 'declarationNumber':
        return a.declarationNumber.localeCompare(b.declarationNumber, 'vi') * dir;
      case 'status':
        return ((a.status || 9) - (b.status || 9)) * dir;
      case 'declarationType':
        return a.declarationType.localeCompare(b.declarationType, 'vi') * dir;
      case 'shipmentCode':
        return (a.shipmentCode || 'zzz').localeCompare(b.shipmentCode || 'zzz', 'vi') * dir;
      case 'customsBranch':
        return a.customsBranch.localeCompare(b.customsBranch, 'vi') * dir;
      case 'partnerName':
        return (a.partnerName || 'zzz').localeCompare(b.partnerName || 'zzz', 'vi') * dir;
      case 'valueUsd':
        return ((a.valueUsd || 0) - (b.valueUsd || 0)) * dir;
      case 'exchangeRate':
        return ((a.exchangeRate || 0) - (b.exchangeRate || 0)) * dir;
      case 'taxableValueVnd':
        return ((a.taxableValueVnd || 0) - (b.taxableValueVnd || 0)) * dir;
      case 'totalTaxAmount':
        return ((a.totalTaxAmount || 0) - (b.totalTaxAmount || 0)) * dir;
      case 'declarationDate':
      default:
        return (a.declTs - b.declTs) * dir;
    }
  });

  return filtered;
}

// ── Render Workspace Views ───────────────────────────────────────────────────
function renderAll() {
  const rows = getFilteredSortedRows();
  syncSubbarMeta();
  renderHeader();
  renderTable(rows);
  renderLedgerFooter(rows);
  syncToolbarSelection(rows);
}

function syncSubbarMeta() {
  const clearBtn = document.getElementById('tkhqBtnClearSearch');
  const metaEl = document.getElementById('tkhqDateMeta');
  const resetBtn = document.getElementById('tkhqBtnResetFilters');
  const rangeBox = document.getElementById('tkhqDateRangeBox');

  if (clearBtn) clearBtn.style.display = state.keyword ? 'inline-flex' : 'none';

  const invalidDate = Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo);
  if (rangeBox) rangeBox.style.borderColor = invalidDate ? 'var(--amis-red)' : '';

  if (metaEl) {
    if (invalidDate) {
      metaEl.textContent = 'Từ ngày phải nhỏ hơn hoặc bằng Đến ngày';
      metaEl.classList.add('is-filtered');
      metaEl.style.color = 'var(--amis-red)';
    } else if (state.dateFrom || state.dateTo) {
      const f = state.dateFrom ? fmtDate(state.dateFrom) : '...';
      const t = state.dateTo ? fmtDate(state.dateTo) : '...';
      metaEl.textContent = `Ngày ĐK: ${f} → ${t}`;
      metaEl.classList.add('is-filtered');
      metaEl.style.color = '';
    } else {
      metaEl.textContent = 'Toàn bộ thời gian';
      metaEl.classList.remove('is-filtered');
      metaEl.style.color = '';
    }
  }

  const hasFilter = Boolean(
    state.keyword ||
    state.channelFilter !== 'ALL' ||
    state.flowFilter !== 'ALL' ||
    state.scopeFilter !== 'ALL' ||
    state.branchFilter ||
    state.dateFrom ||
    state.dateTo
  );
  if (resetBtn) resetBtn.style.display = hasFilter ? 'inline-flex' : 'none';

  document.querySelectorAll('.uwx-preset-chip').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-preset') === state.preset && Boolean(state.preset));
  });
}

function renderHeader() {
  const thead = document.getElementById('tkhqThead');
  if (!thead) return;
  const visCols = state.cols.filter(c => c.visible);

  thead.innerHTML = `
    <tr>
      <th class="uwx-col-check">
        <input type="checkbox" id="tkhqCheckAll" title="Chọn tất cả trang này">
      </th>
      ${visCols.map(col => {
        const st = [
          col.width ? `width:${col.width};` : '',
          col.minWidth ? `min-width:${col.minWidth};` : ''
        ].filter(Boolean).join(' ');
        const alignCls = col.align === 'right'
          ? 'uwx-th-right tkhq-col-right'
          : (col.align === 'center' ? 'tkhq-col-center' : '');
        return `
          <th class="${col.sortable ? 'is-sortable' : ''} ${alignCls}" data-sort="${col.key}" style="${st}">
            <span class="uwx-th-content">
              <span>${esc(col.label)}</span>
              ${col.sortable ? `<span class="uwx-sort-ind ${state.sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(state.sortCol, state.sortDir, col.key)}</span>` : ''}
            </span>
          </th>
        `;
      }).join('')}
      <th class="uwx-col-actions tkhq-col-actions">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll('th.is-sortable').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.getAttribute('data-sort');
      if (state.sortCol === col) {
        state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        state.sortCol = col;
        state.sortDir = ['declarationDate', 'valueUsd', 'exchangeRate', 'taxableValueVnd', 'totalTaxAmount'].includes(col) ? 'desc' : 'asc';
      }
      const qs = document.getElementById('tkhqQuickSort');
      const pair = `${state.sortCol}:${state.sortDir}`;
      if (qs && Array.from(qs.options).some(o => o.value === pair)) qs.value = pair;
      renderAll();
    });
  });
}

function renderTable(rows) {
  const tbody = document.getElementById('tkhqTbody');
  if (!tbody) return;

  const visCols = state.cols.filter(c => c.visible);
  const sliced = sliceMisaPage(rows, state.page, state.pageSize);
  state.page = sliced.page;

  if (sliced.total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${visCols.length + 2}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="file-spreadsheet" style="width:28px;height:28px;opacity:0.45;"></i>
            <span class="uwx-empty-title">Chưa có tờ khai hải quan nào phù hợp</span>
            <span class="uwx-empty-sub">Nhấn <strong>"Đọc từ Excel"</strong> để tải file tờ khai VNACCS (.xlsx) lên hoặc nhấn <strong>"Khai báo TKHQ"</strong> để tạo mới</span>
          </div>
        </td>
      </tr>
    `;
    refreshIcons();
    renderMisaPagination('tkhqPaginationBar', {
      total: 0,
      page: 1,
      pageSize: state.pageSize,
      storageKey: 'xnk_customs_page_size',
      label: 'tờ khai hải quan',
      scrollTarget: '#tkhqTableScroll',
      onPageChange: (p) => { state.page = p; renderAll(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderAll(); }
    });
    return;
  }

  const pageItems = sliced.pageItems;

  tbody.innerHTML = pageItems.map(r => {
    const idSafe = esc(r.id);
    const isSel = selectedIds.has(r.id);
    const isLocked = r.shipment?.status === 'Completed';
    const ch = CHANNEL_META[r.status] || CHANNEL_META[0];

    const subRefs = [];
    if (r.meta.invoiceNumber) subRefs.push(`Inv: ${r.meta.invoiceNumber}`);
    if (r.meta.billOfLading) subRefs.push(`B/L: ${r.meta.billOfLading}`);
    else if (r.meta.coFormNote) subRefs.push(r.meta.coFormNote);

    const logisticsSub = [
      r.meta.vesselName,
      (r.meta.loadingPort && r.meta.dischargePort) ? `${r.meta.loadingPort} → ${r.meta.dischargePort}` : (r.meta.dischargePort || '')
    ].filter(Boolean).join(' · ');

    const taxBreakdownTip = r.isDomestic
      ? `Thuế GTGT (${r.vatRate}%): ${fmtVnd(r.vatAmount)} ₫`
      : [
          `Thuế NK (${r.importTaxRate}%): ${fmtVnd(r.importTaxAmount)} ₫`,
          r.otherTaxAmount ? `Thuế CBPG/Khác: ${fmtVnd(r.otherTaxAmount)} ₫` : '',
          `Thuế GTGT (${r.vatRate}%): ${fmtVnd(r.vatAmount)} ₫`
        ].filter(Boolean).join(' | ');

    const cellsHtml = visCols.map(col => {
      switch (col.key) {
        case 'declarationNumber':
          return `
            <td>
              <div class="tkhq-decl-stack">
                <div class="tkhq-num-row">
                  <button type="button" class="tkhq-num-btn" data-view-id="${idSafe}" title="Xem chi tiết tờ khai VNACCS ${esc(r.declarationNumber)}">
                    ${esc(r.declarationNumber)}
                  </button>
                  ${r.incoterms ? `<span class="tkhq-mini-tag">${esc(r.incoterms)}</span>` : ''}
                  ${r.meta.clearanceStatus ? `<span class="tkhq-mini-tag is-cleared">${esc(r.meta.clearanceStatus)}</span>` : ''}
                </div>
                ${subRefs.length ? `<div class="tkhq-decl-sub" title="${esc(subRefs.join(' · '))}">${esc(subRefs.join(' · '))}</div>` : ''}
              </div>
            </td>
          `;

        case 'status':
          return `
            <td>
              <span class="tkhq-channel-pill ${ch.cls}" title="${esc(ch.fullLabel)}">
                <span class="tkhq-dot"></span>
                <span>${esc(ch.label)}</span>
              </span>
            </td>
          `;

        case 'declarationType':
          return `
            <td class="tkhq-col-center">
              <span class="tkhq-type-pill ${r.shipmentType === 'Export' ? 'is-export' : 'is-import'}" title="${r.shipmentType === 'Export' ? 'Tờ khai Xuất khẩu' : 'Tờ khai Nhập khẩu'}">
                <span>${esc(r.declarationType)}</span>
                <span style="font-weight:500; opacity:0.8;">· ${r.shipmentType === 'Export' ? 'Xuất' : 'Nhập'}</span>
              </span>
            </td>
          `;

        case 'shipmentCode':
          return `
            <td>
              ${r.shipmentId && r.shipmentCode
                ? `<button type="button" class="tkhq-ship-pill" data-goto-ship="${esc(r.shipmentId)}" title="Mở hồ sơ lô hàng ${esc(r.shipmentCode)}">
                     <span>${esc(r.shipmentCode)}</span>
                     <i data-lucide="arrow-up-right"></i>
                   </button>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;

        case 'declarationDate':
          return `
            <td class="tkhq-col-center">
              <span class="tkhq-date-txt" title="${r.meta.clearedAt ? `Thông quan: ${fmtDate(r.meta.clearedAt)}` : ''}">
                ${fmtDate(r.declarationDate)}
              </span>
            </td>
          `;

        case 'customsBranch':
          return `<td><div class="tkhq-branch-cell" title="${esc(r.customsBranch)}">${esc(r.customsBranch)}</div></td>`;

        case 'partnerName':
          return `
            <td>
              <div class="tkhq-decl-stack">
                <div class="tkhq-partner-cell" title="${esc(r.partnerName || '—')}">${esc(r.partnerName || '—')}</div>
                ${logisticsSub ? `<div class="tkhq-sub-line" title="${esc(logisticsSub)}">${esc(logisticsSub)}</div>` : ''}
              </div>
            </td>
          `;

        case 'valueUsd': {
          const domVal = r.taxableValueVnd || r.shipment?.totalValue || 0;
          return `
            <td class="tkhq-col-right">
              ${r.isDomestic
                ? (domVal
                    ? `<span class="tkhq-mono-num is-vnd" title="Nhập khẩu trong nước (VNĐ)">${fmtVnd(domVal)} ₫</span>`
                    : '<span class="uwx-muted-dash">—</span>')
                : (r.valueUsd !== null && r.valueUsd !== undefined
                    ? `<span class="tkhq-mono-num is-usd">${esc(fmtForeign(r.valueUsd, r.currency))}</span>`
                    : (domVal
                        ? `<span class="tkhq-mono-num is-vnd">${fmtVnd(domVal)} ₫</span>`
                        : '<span class="uwx-muted-dash">—</span>'))}
            </td>
          `;
        }

        case 'exchangeRate':
          return `
            <td class="tkhq-col-right">
              ${(!r.isDomestic && r.exchangeRate)
                ? `<span class="tkhq-mono-num is-rate" title="Tỷ giá tính thuế Hải quan">${fmtVnd(r.exchangeRate)}</span>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;

        case 'taxableValueVnd':
          return `
            <td class="tkhq-col-right">
              ${r.taxableValueVnd
                ? `<span class="tkhq-mono-num is-taxable">${fmtVnd(r.taxableValueVnd)} ₫</span>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;

        case 'totalTaxAmount':
          return `
            <td class="tkhq-col-right">
              <span class="tkhq-mono-num is-tax" title="${esc(taxBreakdownTip)}">${fmtVnd(r.totalTaxAmount)} ₫</span>
            </td>
          `;

        case 'hasFile':
          return `
            <td>
              ${(r.docId || r.docName)
                ? `<button type="button" class="tkhq-file-pill" data-dl-decl="${idSafe}" title="Tải tệp đính kèm: ${esc(r.docName)}">
                     <i data-lucide="file-check-2"></i>
                     <span>${esc(r.docName || 'Tải tệp')}</span>
                   </button>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;

        default:
          return `<td></td>`;
      }
    }).join('');

    const actionsHtml = `
      <div class="uwx-action-group">
        <button type="button" class="uwx-icon-btn" data-view-id="${idSafe}" title="Xem chi tiết tờ khai VNACCS">
          <i data-lucide="eye"></i>
        </button>
        ${(r.docId || r.docName) ? `
          <button type="button" class="uwx-icon-btn" data-dl-decl="${idSafe}" title="Tải tệp đính kèm: ${esc(r.docName)}">
            <i data-lucide="download"></i>
          </button>
        ` : ''}
        <button type="button" class="uwx-icon-btn" data-print-id="${idSafe}" title="In tờ khai A4">
          <i data-lucide="printer"></i>
        </button>
        ${!isLocked ? `
          <button type="button" class="uwx-icon-btn" data-edit-id="${idSafe}" title="Chỉnh sửa tờ khai">
            <i data-lucide="pencil"></i>
          </button>
          <button type="button" class="uwx-icon-btn is-danger" data-del-id="${idSafe}" title="Xóa tờ khai">
            <i data-lucide="trash-2"></i>
          </button>
        ` : ''}
      </div>
    `;

    return `
      <tr data-id="${idSafe}" class="tkhq-main-row ${isSel ? 'is-selected' : ''}">
        <td class="uwx-col-check">
          <input type="checkbox" class="tkhq-row-chk" value="${idSafe}" ${isSel ? 'checked' : ''}>
        </td>
        ${cellsHtml}
        <td class="uwx-col-actions tkhq-col-actions">${actionsHtml}</td>
      </tr>
    `;
  }).join('');

  refreshIcons();

  // Sync CheckAll & Row Selection
  const chkAll = document.getElementById('tkhqCheckAll');
  const syncChkAll = () => {
    if (!chkAll) return;
    chkAll.checked = pageItems.length > 0 && pageItems.every(r => selectedIds.has(r.id));
    chkAll.indeterminate = !chkAll.checked && pageItems.some(r => selectedIds.has(r.id));
  };
  syncChkAll();

  chkAll?.addEventListener('change', (e) => {
    const on = e.target.checked;
    pageItems.forEach(r => {
      if (on) selectedIds.add(r.id);
      else selectedIds.delete(r.id);
    });
    tbody.querySelectorAll('tr.tkhq-main-row').forEach(tr => {
      const id = tr.getAttribute('data-id');
      const sel = selectedIds.has(id);
      tr.classList.toggle('is-selected', sel);
      const cb = tr.querySelector('.tkhq-row-chk');
      if (cb) cb.checked = sel;
    });
    syncChkAll();
    syncToolbarSelection(rows);
  });

  tbody.querySelectorAll('.tkhq-row-chk').forEach(cb => {
    cb.addEventListener('click', e => e.stopPropagation());
    cb.addEventListener('change', () => {
      if (cb.checked) selectedIds.add(cb.value);
      else selectedIds.delete(cb.value);
      cb.closest('tr.tkhq-main-row')?.classList.toggle('is-selected', cb.checked);
      syncChkAll();
      syncToolbarSelection(rows);
    });
  });

  tbody.querySelectorAll('tr.tkhq-main-row').forEach(tr => {
    tr.addEventListener('dblclick', (e) => {
      if (e.target.closest('button, a, input')) return;
      openCustomsDetailDrawer(tr.getAttribute('data-id'));
    });
  });

  tbody.querySelectorAll('[data-view-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openCustomsDetailDrawer(btn.getAttribute('data-view-id'));
    });
  });

  tbody.querySelectorAll('[data-print-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      printCustomsVNACCS(btn.getAttribute('data-print-id'));
    });
  });

  tbody.querySelectorAll('[data-edit-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.editCustomsDeclaration(btn.getAttribute('data-edit-id'), () => loadCustomsDeclarationsData());
    });
  });

  tbody.querySelectorAll('[data-del-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.deleteCustomsDeclaration(btn.getAttribute('data-del-id'), () => loadCustomsDeclarationsData());
    });
  });

  tbody.querySelectorAll('[data-dl-decl]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.viewCustomsDoc(btn.getAttribute('data-dl-decl'));
    });
  });

  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship'));
    });
  });

  renderMisaPagination('tkhqPaginationBar', {
    total: sliced.total,
    page: state.page,
    pageSize: state.pageSize,
    storageKey: 'xnk_customs_page_size',
    label: 'tờ khai hải quan',
    scrollTarget: '#tkhqTableScroll',
    onPageChange: (p) => { state.page = p; renderAll(); },
    onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderAll(); }
  });
}

function renderLedgerFooter(rows) {
  const foot = document.getElementById('tkhqLedgerFoot');
  if (!foot) return;

  const greenCnt = rows.filter(r => r.status === 1).length;
  const yellowCnt = rows.filter(r => r.status === 2).length;
  const redCnt = rows.filter(r => r.status === 3).length;
  const sumTaxable = rows.reduce((s, r) => s + (r.taxableValueVnd || 0), 0);
  const sumTax = rows.reduce((s, r) => s + (r.totalTaxAmount || 0), 0);

  foot.innerHTML = `
    <div class="uwx-ledger-metrics">
      <span class="uwx-ledger-metric">Tổng tờ khai: <strong>${rows.length}</strong> <span>(Xanh: ${greenCnt} · Vàng: ${yellowCnt} · Đỏ: ${redCnt})</span></span>
      <span class="uwx-ledger-metric is-out">Tổng trị giá tính thuế: <strong>${fmtVnd(sumTaxable)} ₫</strong></span>
      <span class="uwx-ledger-metric">Tổng tiền thuế phải nộp: <strong style="color:var(--amis-orange);">${fmtVnd(sumTax)} ₫</strong></span>
    </div>
    <div style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp dòng để xem chi tiết thông quan VNACCS &amp; in A4</div>
  `;
}

function syncToolbarSelection(rows = []) {
  const count = selectedIds.size;
  const selRows = rows.filter(r => selectedIds.has(r.id));
  const editable = selRows.length === 1 && selRows[0].shipment?.status !== 'Completed';
  const deletable = selRows.filter(r => r.shipment?.status !== 'Completed').length > 0;

  const selChip = document.getElementById('tkhqSelChip');
  const selTxt = document.getElementById('tkhqSelText');
  const btnEdit = document.getElementById('tkhqBtnEdit');
  const btnPrint = document.getElementById('tkhqBtnPrint');
  const btnDel = document.getElementById('tkhqBtnDelete');
  const expTxt = document.getElementById('tkhqExportText');

  if (selChip) selChip.style.display = count > 0 ? 'inline-flex' : 'none';
  if (selTxt) selTxt.textContent = `${count} đã chọn`;
  if (btnEdit) btnEdit.disabled = !editable;
  if (btnPrint) btnPrint.disabled = count !== 1;
  if (btnDel) btnDel.disabled = !deletable;
  if (expTxt) expTxt.textContent = count > 0 ? `Xuất Excel (${count})` : 'Xuất Excel';
}

// ── Bind Toolbar & Subbar Events ─────────────────────────────────────────────
function bindWorkspaceEvents() {
  document.getElementById('tkhqBtnAdd')?.addEventListener('click', () => {
    openCreateCustomsModal(null, () => loadCustomsDeclarationsData());
  });

  const quickExcelBtn = document.getElementById('tkhqBtnReadExcel');
  const quickExcelIn = document.getElementById('tkhqQuickExcelInput');
  quickExcelBtn?.addEventListener('click', () => quickExcelIn?.click());
  quickExcelIn?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) openCreateCustomsModal(null, () => loadCustomsDeclarationsData(), file);
    e.target.value = '';
  });

  document.getElementById('tkhqBtnClearSel')?.addEventListener('click', () => {
    selectedIds.clear();
    renderAll();
  });

  document.getElementById('tkhqBtnEdit')?.addEventListener('click', () => {
    const id = Array.from(selectedIds)[0];
    if (id) window.editCustomsDeclaration(id, () => loadCustomsDeclarationsData());
  });

  document.getElementById('tkhqBtnPrint')?.addEventListener('click', () => {
    const id = Array.from(selectedIds)[0];
    if (id) printCustomsVNACCS(id);
  });

  document.getElementById('tkhqBtnDelete')?.addEventListener('click', async () => {
    const rows = getFilteredSortedRows();
    const targets = rows.filter(r => selectedIds.has(r.id) && r.shipment?.status !== 'Completed');
    if (targets.length === 0) return;

    if (targets.length === 1) {
      await window.deleteCustomsDeclaration(targets[0].id, () => loadCustomsDeclarationsData());
      return;
    }

    const ok = await showConfirm({
      title: 'Xóa Nhiều Tờ Khai Hải Quan',
      message: `Bạn có chắc chắn muốn xóa ${targets.length} tờ khai hải quan đã chọn không?`,
      type: 'danger',
      confirmText: `Xóa (${targets.length})`
    });
    if (!ok) return;

    let deleted = 0;
    for (const item of targets) {
      try {
        await api.delete(`/api/customsDeclarations/${item.id}`);
        selectedIds.delete(item.id);
        deleted++;
      } catch {}
    }
    toast(`Đã xóa ${deleted}/${targets.length} tờ khai hải quan`, 'success');
    await loadCustomsDeclarationsData();
  });

  // Channel Segmented Filter
  document.querySelectorAll('#tkhqChannelSeg .uwx-seg-item').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#tkhqChannelSeg .uwx-seg-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.channelFilter = btn.getAttribute('data-ch') || 'ALL';
      state.page = 1;
      renderAll();
    });
  });

  // Quick Sort
  document.getElementById('tkhqQuickSort')?.addEventListener('change', (e) => {
    const [col, dir] = String(e.target.value || 'declarationDate:desc').split(':');
    state.sortCol = col || 'declarationDate';
    state.sortDir = dir || 'desc';
    state.page = 1;
    renderAll();
  });

  // Search
  const searchIn = document.getElementById('tkhqSearchInput');
  let cdSearchTimer = null;
  searchIn?.addEventListener('input', () => {
    clearTimeout(cdSearchTimer);
    cdSearchTimer = setTimeout(() => {
      state.keyword = searchIn.value || '';
      state.page = 1;
      renderAll();
    }, 160);
  });

  document.getElementById('tkhqBtnClearSearch')?.addEventListener('click', () => {
    if (searchIn) searchIn.value = '';
    state.keyword = '';
    state.page = 1;
    renderAll();
  });

  // Subbar Selects
  document.getElementById('tkhqFlowSelect')?.addEventListener('change', (e) => {
    state.flowFilter = e.target.value || 'ALL';
    state.page = 1;
    renderAll();
  });

  document.getElementById('tkhqScopeSelect')?.addEventListener('change', (e) => {
    state.scopeFilter = e.target.value || 'ALL';
    state.page = 1;
    renderAll();
  });

  document.getElementById('tkhqBranchSelect')?.addEventListener('change', (e) => {
    state.branchFilter = e.target.value || '';
    state.page = 1;
    renderAll();
  });

  // Date Range & Presets
  const fromEl = document.getElementById('tkhqDateFrom');
  const toEl = document.getElementById('tkhqDateTo');

  fromEl?.addEventListener('change', () => {
    state.dateFrom = fromEl.value || '';
    state.preset = '';
    state.page = 1;
    renderAll();
  });

  toEl?.addEventListener('change', () => {
    state.dateTo = toEl.value || '';
    state.preset = '';
    state.page = 1;
    renderAll();
  });

  document.querySelectorAll('.uwx-preset-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.getAttribute('data-preset');
      if (state.preset === p) {
        state.preset = '';
        state.dateFrom = '';
        state.dateTo = '';
      } else {
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = now.getMonth();
        let start;
        let end;
        if (p === 'month') {
          start = new Date(yyyy, mm, 1);
          end = new Date(yyyy, mm + 1, 0);
        } else if (p === 'quarter') {
          const qStart = Math.floor(mm / 3) * 3;
          start = new Date(yyyy, qStart, 1);
          end = new Date(yyyy, qStart + 3, 0);
        } else {
          start = new Date(yyyy, 0, 1);
          end = new Date(yyyy, 11, 31);
        }
        state.preset = p;
        state.dateFrom = toLocalYmd(start);
        state.dateTo = toLocalYmd(end);
      }
      if (fromEl) fromEl.value = state.dateFrom;
      if (toEl) toEl.value = state.dateTo;
      state.page = 1;
      renderAll();
    });
  });

  // Reset Filters
  document.getElementById('tkhqBtnResetFilters')?.addEventListener('click', () => {
    state.keyword = '';
    state.channelFilter = 'ALL';
    state.flowFilter = 'ALL';
    state.scopeFilter = 'ALL';
    state.branchFilter = '';
    state.dateFrom = '';
    state.dateTo = '';
    state.preset = '';
    state.page = 1;

    if (searchIn) searchIn.value = '';
    const flowSel = document.getElementById('tkhqFlowSelect');
    const scopeSel = document.getElementById('tkhqScopeSelect');
    const branchSel = document.getElementById('tkhqBranchSelect');
    if (flowSel) flowSel.value = 'ALL';
    if (scopeSel) scopeSel.value = 'ALL';
    if (branchSel) branchSel.value = '';
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';

    document.querySelectorAll('#tkhqChannelSeg .uwx-seg-item').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-ch') === 'ALL');
    });

    renderAll();
  });

  // Export Excel
  document.getElementById('tkhqBtnExportExcel')?.addEventListener('click', () => {
    exportCustomsDeclarationsExcel();
  });

  // Refresh
  document.getElementById('tkhqBtnRefresh')?.addEventListener('click', async () => {
    await loadCustomsDeclarationsData();
    toast('Đã làm mới danh sách tờ khai hải quan', 'info');
  });

  // Column Picker
  const colWrap = document.getElementById('tkhqColWrap');
  const colBtn = document.getElementById('tkhqBtnCols');
  const colPop = document.getElementById('tkhqColPopover');
  const colList = document.getElementById('tkhqColList');
  let draftCols = state.cols.map(c => ({ ...c }));

  const renderColDraft = () => {
    if (!colList) return;
    const visCount = draftCols.filter(c => c.visible).length;
    colList.innerHTML = draftCols.map(c => {
      const lock = c.visible && visCount <= MIN_VISIBLE_COLS;
      return `
        <label class="uwx-col-item ${lock ? 'is-disabled' : ''}">
          <input type="checkbox" value="${c.key}" ${c.visible ? 'checked' : ''} ${lock ? 'disabled' : ''}>
          <span>${esc(c.label)}</span>
        </label>
      `;
    }).join('');

    colList.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      cb.addEventListener('change', () => {
        const target = draftCols.find(x => x.key === cb.value);
        if (target) target.visible = cb.checked;
        renderColDraft();
      });
    });
  };

  colBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    draftCols = state.cols.map(c => ({ ...c }));
    renderColDraft();
    colPop?.classList.toggle('open');
  });

  colPop?.addEventListener('click', e => e.stopPropagation());

  document.getElementById('tkhqBtnResetCols')?.addEventListener('click', () => {
    draftCols = DEFAULT_COLUMNS.map(c => ({ ...c }));
    renderColDraft();
  });

  document.getElementById('tkhqBtnApplyCols')?.addEventListener('click', () => {
    state.cols = draftCols.map(c => ({ ...c }));
    saveCols(state.cols);
    colPop?.classList.remove('open');
    renderAll();
  });

  const onDocClick = (e) => {
    if (colWrap && !colWrap.contains(e.target)) {
      colPop?.classList.remove('open');
    }
  };
  document.addEventListener('click', onDocClick);
  docCleanupFn = () => document.removeEventListener('click', onDocClick);
}

// ── Export Excel (.xlsx) ─────────────────────────────────────────────────────
function exportCustomsDeclarationsExcel() {
  const XLSX = window.XLSX;
  if (!XLSX) {
    toast('Thư viện SheetJS chưa sẵn sàng', 'warning');
    return;
  }

  const allRows = getFilteredSortedRows();
  const rows = selectedIds.size > 0 ? allRows.filter(r => selectedIds.has(r.id)) : allRows;
  if (rows.length === 0) {
    toast('Không có tờ khai hải quan nào để xuất Excel', 'warning');
    return;
  }

  const sheetData = rows.map((r, idx) => ({
    'STT': idx + 1,
    'Số Tờ Khai': r.declarationNumber,
    'Phân Luồng': (CHANNEL_META[r.status] || CHANNEL_META[0]).label,
    'Trạng Thái Thông Quan': r.meta.clearanceStatus || 'Thông quan',
    'Mã Loại Hình': r.declarationType,
    'Luồng XNK': r.shipmentType === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu',
    'Mã Lô Hàng': r.shipmentCode || '',
    'Ngày Đăng Ký': fmtDate(r.declarationDate),
    'Ngày Thông Quan': r.meta.clearedAt ? fmtDate(r.meta.clearedAt) : '',
    'Chi Cục Hải Quan': r.customsBranch,
    'Đối Tác Thương Mại': r.partnerName,
    'Số Hóa Đơn (Invoice)': r.meta.invoiceNumber || '',
    'Số Vận Đơn (B/L)': r.meta.billOfLading || '',
    'Tàu / Chuyến': r.meta.vesselName || '',
    'Incoterms': r.incoterms || '',
    'Loại Tiền': r.currency,
    'Trị Giá Nguyên Tệ': r.isDomestic ? '' : (r.valueUsd ?? ''),
    'Tỷ Giá HQ (VNĐ)': r.isDomestic ? '' : (r.exchangeRate ?? ''),
    'Trị Giá Tính Thuế (VNĐ)': r.taxableValueVnd || 0,
    'Thuế Nhập Khẩu (VNĐ)': r.importTaxAmount || 0,
    'Thuế CBPG / Khác (VNĐ)': r.otherTaxAmount || 0,
    'Thuế GTGT (VNĐ)': r.vatAmount || 0,
    'Tổng Tiền Thuế (VNĐ)': r.totalTaxAmount || 0,
    'C/O Ưu Đãi': r.meta.coFormNote || '',
    'Tệp Đính Kèm': r.docName || '',
    'Ghi Chú': r.notes || ''
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sheetData);
  ws['!cols'] = [
    { wch: 5 },  { wch: 16 }, { wch: 14 }, { wch: 15 }, { wch: 11 },
    { wch: 11 }, { wch: 15 }, { wch: 13 }, { wch: 13 }, { wch: 30 },
    { wch: 30 }, { wch: 16 }, { wch: 24 }, { wch: 22 }, { wch: 10 },
    { wch: 9 },  { wch: 16 }, { wch: 13 }, { wch: 20 }, { wch: 18 },
    { wch: 18 }, { wch: 18 }, { wch: 20 }, { wch: 24 }, { wch: 26 }, { wch: 34 }
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'ToKhaiHaiQuan');

  const stamp = toLocalYmd(new Date()).replace(/-/g, '');
  XLSX.writeFile(wb, `IMEX_ToKhaiHaiQuan_${stamp}.xlsx`);
  toast(`Đã xuất ${rows.length} tờ khai ra tệp Excel (.xlsx)`, 'success');
}

// ── Slide-Over Create / Edit Customs Declaration Drawer (920px) ──────────────
async function ensureLookups(targetShipmentId = null) {
  const tasks = [
    api.get('/api/shipments?pageSize=500').then(r => { allShipments = r?.data?.items || r?.data || []; }).catch(() => {}),
    api.get('/api/customsDeclarations?pageSize=500').then(r => {
      const items = r?.data?.items || r?.data || [];
      if (!allDeclarations.length) allDeclarations = items;
    }).catch(() => {})
  ];
  if (!allProducts.length) {
    tasks.push(api.get('/api/products?pageSize=1000').then(r => { allProducts = r?.data?.items || r?.data || []; }).catch(() => {}));
  }
  await Promise.all(tasks);

  if (targetShipmentId && !allShipments.some(s => String(s.id).toLowerCase() === String(targetShipmentId).toLowerCase())) {
    try {
      const shpRes = await api.get(`/api/shipments/${targetShipmentId}`);
      if (shpRes?.data) allShipments.push(shpRes.data);
    } catch {}
  }
}

export async function openCreateCustomsModal(defaultShipmentId = null, onSuccess = null, initialFile = null) {
  await openCustomsFormDrawer({ mode: 'create', defaultShipmentId, onSuccess, initialFile });
}

async function openCustomsFormDrawer({ mode = 'create', record = null, defaultShipmentId = null, onSuccess = null, initialFile = null }) {
  await ensureLookups(defaultShipmentId || record?.shipmentId || null);

  const isEdit = mode === 'edit' && Boolean(record);
  const rawDeclList = await api.get('/api/customsDeclarations?pageSize=500').then(r => r?.data?.items || r?.data || []).catch(() => []);

  const hasExistingCustoms = (shipId) => {
    const sid = String(shipId || '').toLowerCase();
    if (!sid) return false;
    return rawDeclList.some(d =>
      String(d.shipmentId || '').toLowerCase() === sid &&
      (!isEdit || String(d.id || '').toLowerCase() !== String(record?.id || '').toLowerCase())
    );
  };

  if (!isEdit && defaultShipmentId && hasExistingCustoms(defaultShipmentId)) {
    toast('Mỗi lô hàng chỉ có 1 Tờ khai Hải quan. Vui lòng sửa hoặc xóa tờ khai hiện tại nếu muốn khai báo lại.', 'warning');
    return;
  }

  const meta = isEdit ? parseCustomsMeta(record.notes) : parseCustomsMeta(null);
  const linkedShpId = isEdit ? record.shipmentId : defaultShipmentId;
  const linkedShp = linkedShpId
    ? allShipments.find(s => String(s.id).toLowerCase() === String(linkedShpId).toLowerCase())
    : null;

  const initIsDom = isEdit ? Boolean(meta.isDomestic) : ((linkedShp?.currency || 'USD').toUpperCase() === 'VND');
  const initNum = isEdit ? (record.declarationNumber || '') : '';
  const initType = isEdit ? (record.declarationType || 'A12') : (linkedShp?.type === 'Export' ? 'B11' : 'A12');
  const initChannel = isEdit ? (typeof record.status === 'number' ? record.status : 1) : 1;
  const initBranch = isEdit ? (record.customsBranch || '') : '02IK - Chi cục HQ CK Cảng Cát Lái';
  const initRegDate = isEdit ? (toLocalYmd(record.declarationDate) || toLocalYmd(new Date())) : toLocalYmd(new Date());
  const initClearedDate = isEdit ? (meta.clearedAt || '') : '';
  const initCurrency = isEdit ? (meta.currency || (initIsDom ? 'VND' : 'USD')) : (linkedShp?.currency || 'USD').toUpperCase();
  const initIncoterms = isEdit ? (meta.incoterms || '') : (linkedShp?.incoterm || 'CIF');
  const initValForeign = isEdit ? (meta.valueUsd ?? '') : (!initIsDom && linkedShp?.totalValue ? linkedShp.totalValue : '');
  const initRate = isEdit ? (meta.exchangeRate || 25450) : 25450;
  const initTaxableVnd = isEdit ? (meta.taxableValueVnd || 0) : (initIsDom && linkedShp?.totalValue ? linkedShp.totalValue : 0);
  const initImpRate = isEdit ? (meta.importTaxRate || 0) : 0;
  const initImpAmt = isEdit ? (meta.importTaxAmount || 0) : 0;
  const initOtherAmt = isEdit ? (meta.otherTaxAmount || 0) : 0;
  const initVatRate = isEdit ? (meta.vatRate ?? 8) : 8;
  const initVatAmt = isEdit ? (meta.vatAmount || 0) : 0;

  let extractedItems = isEdit && Array.isArray(meta.items) ? [...meta.items] : [];
  let pendingUploadFile = initialFile || null;
  let exactVnaccsTaxLock = Boolean(isEdit && meta.taxableValueVnd); // Giữ nguyên số tiền thuế chính xác từ quyết định thông quan cho tới khi user tự gõ sửa tỷ giá/trị giá
  let extraLogisticsMeta = {
    clearanceStatus: meta.clearanceStatus || 'Thông quan',
    paymentMethod: meta.paymentMethod || '',
    invoiceDate: meta.invoiceDate || '',
    loadingPort: meta.loadingPort || '',
    dischargePort: meta.dischargePort || '',
    warehouse: meta.warehouse || '',
    packageCount: meta.packageCount || 0,
    packageUnit: meta.packageUnit || '',
    grossWeight: meta.grossWeight || 0,
    containerCount: meta.containerCount || 0,
    importerName: meta.importerName || '',
    importerTaxCode: meta.importerTaxCode || '',
    exporterCountry: meta.exporterCountry || '',
    coFormNote: meta.coFormNote || '',
    valuationDetail: meta.valuationDetail || ''
  };

  const availableShipments = allShipments.filter(s => {
    if (linkedShpId && String(s.id).toLowerCase() === String(linkedShpId).toLowerCase()) return true;
    if (s.status === 'Completed' || s.status === 'Cancelled') return false;
    return !hasExistingCustoms(s.id);
  });

  const titleHtml = `
    <span class="tkhq-drw-head">
      <span class="tkhq-drw-badge">VNACCS</span>
      <span class="tkhq-drw-title">${isEdit ? `Chỉnh sửa Tờ khai Hải quan: ${esc(record.declarationNumber)}` : 'Khai báo Tờ khai Hải quan Điện tử (VNACCS/VCIS)'}</span>
    </span>
  `;

  const typeOptionsHtml = (() => {
    const hasInit = DECLARATION_TYPES.some(t => t.code === initType);
    const list = hasInit ? DECLARATION_TYPES : [{ code: initType, flow: 'Import', label: `${initType} — Mã loại hình khác` }, ...DECLARATION_TYPES];
    return list.map(t => `<option value="${esc(t.code)}" ${t.code === initType ? 'selected' : ''}>${esc(t.label)}</option>`).join('');
  })();

  const bodyHtml = `
    <form class="tkhq-form" id="tkhqModalForm" onsubmit="return false;">
      <!-- SMART VNACCS EXCEL DROPZONE -->
      <div class="tkhq-excel-drop" id="tkhqExcelDrop">
        <div class="tkhq-excel-drop-left">
          <div class="tkhq-excel-icon">
            <i data-lucide="file-spreadsheet"></i>
          </div>
          <div>
            <div class="tkhq-excel-title">Tự động đọc Tờ khai Hải quan từ file Excel VNACCS / ECUS (.xlsx)</div>
            <div class="tkhq-excel-sub">Kéo thả hoặc nhấp để chọn tệp <strong>ToKhaiHQ7N_QDTQ_*.xlsx</strong> — tự bóc tách Luồng Xanh/Vàng/Đỏ, Tỷ giá, Vận đơn, Sắc thuế &amp; Dòng hàng</div>
          </div>
        </div>
        <button type="button" class="uwx-btn uwx-btn-primary" id="tkhqBtnPickExcel">
          <i data-lucide="upload"></i>
          <span>Chọn file Excel</span>
        </button>
        <input type="file" id="tkhqExcelFileInput" accept=".xlsx,.xls" style="display:none;">
      </div>

      <!-- PARSED HIGHLIGHTS BANNER -->
      <div id="tkhqParsedHost"></div>

      <!-- SECTION 1: ĐỊNH DANH TỜ KHAI & PHÂN LUỒNG HẢI QUAN -->
      <div class="tkhq-section">
        <div class="tkhq-section-head">
          <span class="tkhq-section-title">
            <i data-lucide="shield-check"></i>
            <span>1. Thông tin định danh &amp; Kết quả phân luồng</span>
          </span>
          <div style="display:flex; align-items:center; gap:12px; font-size:12px;">
            <label style="display:inline-flex; align-items:center; gap:5px; cursor:pointer;">
              <input type="radio" name="tkhqScopeRadio" value="foreign" ${!initIsDom ? 'checked' : ''}>
              <span>Ngoại thương (Ngoại tệ)</span>
            </label>
            <label style="display:inline-flex; align-items:center; gap:5px; cursor:pointer;">
              <input type="radio" name="tkhqScopeRadio" value="domestic" ${initIsDom ? 'checked' : ''}>
              <span>Nội địa / Tại chỗ (VNĐ)</span>
            </label>
          </div>
        </div>

        <!-- 4-Card Interactive Channel Selector -->
        <div class="tkhq-field">
          <label class="tkhq-label is-req">Kết quả phân luồng kiểm tra Hải quan (Mã phân loại kiểm tra)</label>
          <div class="tkhq-channel-selector" id="tkhqChannelCards">
            <label class="tkhq-ch-card is-green ${initChannel === 1 ? 'active' : ''}" data-val="1">
              <input type="radio" name="tkhqChannelRadio" value="1" ${initChannel === 1 ? 'checked' : ''}>
              <span class="tkhq-ch-dot" style="background:#16a34a;"></span>
              <span class="tkhq-ch-txt">
                <span class="tkhq-ch-name">Luồng Xanh (1)</span>
                <span class="tkhq-ch-desc">Miễn kiểm tra — Thông quan</span>
              </span>
            </label>
            <label class="tkhq-ch-card is-yellow ${initChannel === 2 ? 'active' : ''}" data-val="2">
              <input type="radio" name="tkhqChannelRadio" value="2" ${initChannel === 2 ? 'checked' : ''}>
              <span class="tkhq-ch-dot" style="background:#d97706;"></span>
              <span class="tkhq-ch-txt">
                <span class="tkhq-ch-name">Luồng Vàng (2)</span>
                <span class="tkhq-ch-desc">Kiểm tra chi tiết hồ sơ</span>
              </span>
            </label>
            <label class="tkhq-ch-card is-red ${initChannel === 3 ? 'active' : ''}" data-val="3">
              <input type="radio" name="tkhqChannelRadio" value="3" ${initChannel === 3 ? 'checked' : ''}>
              <span class="tkhq-ch-dot" style="background:#dc2626;"></span>
              <span class="tkhq-ch-txt">
                <span class="tkhq-ch-name">Luồng Đỏ (3)</span>
                <span class="tkhq-ch-desc">Kiểm tra hồ sơ &amp; Kiểm hóa</span>
              </span>
            </label>
            <label class="tkhq-ch-card is-pending ${initChannel === 0 ? 'active' : ''}" data-val="0">
              <input type="radio" name="tkhqChannelRadio" value="0" ${initChannel === 0 ? 'checked' : ''}>
              <span class="tkhq-ch-dot" style="background:#94a3b8;"></span>
              <span class="tkhq-ch-txt">
                <span class="tkhq-ch-name">Chưa phân luồng</span>
                <span class="tkhq-ch-desc">Đang chờ truyền tờ khai</span>
              </span>
            </label>
          </div>
        </div>

        <div class="tkhq-grid-3">
          <div class="tkhq-field">
            <label class="tkhq-label is-req" for="tkhqInNumber">Số tờ khai (12 chữ số)</label>
            <div style="display:flex; gap:6px;">
              <input type="text" id="tkhqInNumber" class="tkhq-input is-code" value="${esc(initNum)}" placeholder="VD: 108832325560" required>
              <button type="button" class="uwx-btn" id="tkhqBtnGenNum" title="Sinh mã nháp 12 số">Tạo số</button>
            </div>
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label is-req" for="tkhqInType">Mã loại hình</label>
            <select id="tkhqInType" class="tkhq-select" required>${typeOptionsHtml}</select>
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label is-req" for="tkhqInShipment">Lô hàng liên kết (1 TK / lô)</label>
            <select id="tkhqInShipment" class="tkhq-select" required ${defaultShipmentId ? 'disabled' : ''}>
              <option value="">-- Chọn lô hàng liên kết --</option>
              ${availableShipments.map(s => `
                <option value="${esc(s.id)}" ${linkedShpId && String(s.id).toLowerCase() === String(linkedShpId).toLowerCase() ? 'selected' : ''}>
                  ${esc(s.shipmentCode)} (${s.type === 'Export' ? 'Xuất' : 'Nhập'}) — ${esc(s.supplierName || s.customerName || '')}
                </option>
              `).join('')}
            </select>
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInRegDate">Ngày đăng ký tờ khai</label>
            <input type="date" id="tkhqInRegDate" class="tkhq-input" value="${esc(initRegDate)}">
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInClearedDate">Ngày cấp phép / Thông quan</label>
            <input type="date" id="tkhqInClearedDate" class="tkhq-input" value="${esc(initClearedDate)}">
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInBranch">Chi cục Hải quan tiếp nhận</label>
            <input type="text" id="tkhqInBranch" class="tkhq-input" list="tkhqBranchDatalist" value="${esc(initBranch)}" placeholder="VD: HQTDMOT - Chi cục Hải quan Thủ Dầu Một">
            <datalist id="tkhqBranchDatalist">
              <option value="HQTDMOT - Chi cục Hải quan Thủ Dầu Một">
              <option value="02CI - Chi cục HQ CK Cảng Sài Gòn KV1">
              <option value="02IK - Chi cục HQ CK Cảng Cát Lái">
              <option value="43K1 - Chi cục HQ KCN Việt Nam - Singapore (VSIP)">
              <option value="43IH - Chi cục HQ Quản lý hàng ĐT-GC Bình Dương">
              <option value="18A1 - Chi cục HQ CK Cảng Cái Mép">
              <option value="03EE - Chi cục HQ CK Cảng Hải Phòng KV1">
              <option value="02B1 - Chi cục HQ CK Sân bay QT Tân Sơn Nhất">
            </datalist>
          </div>
        </div>
      </div>

      <!-- SECTION 2: ĐỐI TÁC, HÓA ĐƠN & VẬN TẢI TRÊN TỜ KHAI -->
      <div class="tkhq-section">
        <div class="tkhq-section-head">
          <span class="tkhq-section-title">
            <i data-lucide="ship"></i>
            <span>2. Chứng từ thương mại &amp; Vận tải ghi nhận trên tờ khai</span>
          </span>
        </div>

        <div class="tkhq-grid-4">
          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInPartner">Đối tác nước ngoài / Xuất-Nhập</label>
            <input type="text" id="tkhqInPartner" class="tkhq-input" value="${esc(meta.exporterName || linkedShp?.supplierName || linkedShp?.customerName || '')}" placeholder="VD: HANGZHOU TITA INDUSTRY CO.,LTD">
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInInvoice">Số Hóa đơn (Invoice)</label>
            <input type="text" id="tkhqInInvoice" class="tkhq-input is-mono" value="${esc(meta.invoiceNumber || '')}" placeholder="VD: T26-9512">
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInBL">Số Vận đơn (Bill of Lading)</label>
            <input type="text" id="tkhqInBL" class="tkhq-input is-mono" value="${esc(meta.billOfLading || '')}" placeholder="VD: EGLV143669245136">
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInVessel">Tàu / Chuyến vận chuyển</label>
            <input type="text" id="tkhqInVessel" class="tkhq-input" value="${esc(meta.vesselName || '')}" placeholder="VD: EVER OPUS 0137-074S">
          </div>
        </div>
      </div>

      <!-- SECTION 3: TRỊ GIÁ HẢI QUAN, TỶ GIÁ TÍNH THUẾ & SẮC THUẾ -->
      <div class="tkhq-section">
        <div class="tkhq-section-head">
          <span class="tkhq-section-title">
            <i data-lucide="calculator"></i>
            <span>3. Trị giá Hải quan, Tỷ giá tính thuế &amp; Tiền thuế phải nộp</span>
          </span>
          <span id="tkhqExactModeHint" style="font-size:11px; color:var(--amis-green); font-weight:600; display:${exactVnaccsTaxLock ? 'inline' : 'none'};">
            Đang giữ nguyên số tiền thuế chính xác từ Tờ khai VNACCS
          </span>
        </div>

        <div id="tkhqForeignValRow" class="tkhq-grid-4" style="${initIsDom ? 'display:none;' : ''}">
          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInIncoterms">Điều kiện &amp; Tiền tệ</label>
            <div style="display:flex; gap:6px;">
              <input type="text" id="tkhqInIncoterms" class="tkhq-input is-mono" style="width:76px;" value="${esc(initIncoterms)}" placeholder="CIF">
              <select id="tkhqInCurrency" class="tkhq-select" style="flex:1;">
                ${['USD', 'CNY', 'EUR', 'JPY', 'TWD', 'KRW'].map(c => `<option value="${c}" ${initCurrency === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInValForeign">Tổng trị giá hóa đơn</label>
            <input type="number" step="0.01" id="tkhqInValForeign" class="tkhq-input is-mono" value="${initValForeign}" placeholder="0.00">
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInRate">Tỷ giá tính thuế (VNĐ)</label>
            <input type="number" step="0.01" id="tkhqInRate" class="tkhq-input is-mono" value="${initRate}" placeholder="25490">
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInTaxableVnd">Tổng trị giá tính thuế (VNĐ)</label>
            <input type="number" step="1" id="tkhqInTaxableVnd" class="tkhq-input is-mono" value="${initTaxableVnd || ''}" placeholder="0">
          </div>
        </div>

        <div id="tkhqDomesticValRow" style="${initIsDom ? '' : 'display:none;'}">
          <div class="tkhq-field" style="max-width:320px;">
            <label class="tkhq-label" for="tkhqInDomesticVnd">Trị giá tính thuế nội địa (VNĐ)</label>
            <input type="number" step="1000" id="tkhqInDomesticVnd" class="tkhq-input is-mono" value="${initIsDom ? (initTaxableVnd || '') : ''}" placeholder="0">
          </div>
        </div>

        <div class="tkhq-grid-4">
          <div class="tkhq-field" id="tkhqGrpImpRate" style="${initIsDom ? 'display:none;' : ''}">
            <label class="tkhq-label" for="tkhqInImpRate">Thuế NK (%) &amp; Tiền thuế NK (₫)</label>
            <div style="display:flex; gap:6px;">
              <input type="number" step="0.1" id="tkhqInImpRate" class="tkhq-input is-mono" style="width:74px;" value="${initImpRate}" title="Thuế suất NK (%)">
              <input type="number" step="1" id="tkhqInImpAmt" class="tkhq-input is-mono" style="flex:1;" value="${initImpAmt}" title="Số tiền thuế NK (VNĐ)">
            </div>
          </div>

          <div class="tkhq-field" id="tkhqGrpOtherTax" style="${initIsDom ? 'display:none;' : ''}">
            <label class="tkhq-label" for="tkhqInOtherAmt">Thuế CBPG / Tự vệ / Khác (₫)</label>
            <input type="number" step="1" id="tkhqInOtherAmt" class="tkhq-input is-mono" value="${initOtherAmt}" placeholder="0">
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInVatRate">Thuế GTGT (%) &amp; Tiền VAT (₫)</label>
            <div style="display:flex; gap:6px;">
              <input type="number" step="0.5" id="tkhqInVatRate" class="tkhq-input is-mono" style="width:74px;" value="${initVatRate}" title="Thuế suất GTGT (%)">
              <input type="number" step="1" id="tkhqInVatAmt" class="tkhq-input is-mono" style="flex:1;" value="${initVatAmt}" title="Số tiền thuế GTGT (VNĐ)">
            </div>
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label">Tổng tiền thuế phải nộp</label>
            <div class="tkhq-tax-banner" style="height:35px; padding:0 12px; box-sizing:border-box;">
              <span class="tkhq-tax-total-val" id="tkhqTxtTotalTax">0 ₫</span>
            </div>
          </div>
        </div>
      </div>

      <!-- SECTION 4: DANH SÁCH DÒNG HÀNG TRÊN TỜ KHAI -->
      <div class="tkhq-section" id="tkhqItemsSection" style="display:none;">
        <div class="tkhq-section-head">
          <span class="tkhq-section-title">
            <i data-lucide="list-checks"></i>
            <span>4. Chi tiết dòng hàng trên tờ khai (<span id="tkhqItemsCount">0</span> dòng)</span>
          </span>
          <span id="tkhqItemsMatchedInfo" style="font-size:11.5px; color:var(--brand-primary); font-weight:600;"></span>
        </div>

        <div class="tkhq-items-wrap">
          <table class="tkhq-items-tbl">
            <thead>
              <tr>
                <th style="width:34px; text-align:center;">#</th>
                <th>Mô tả hàng hóa trên tờ khai</th>
                <th style="width:90px;">Mã HS</th>
                <th style="width:52px; text-align:center;">XX</th>
                <th style="width:98px; text-align:right;">Số lượng</th>
                <th style="width:80px; text-align:right;">Đơn giá</th>
                <th style="width:98px; text-align:right;">Trị giá</th>
                <th style="width:76px; text-align:center;">NK / VAT</th>
                <th style="width:195px;">Khớp mã sợi hệ thống</th>
              </tr>
            </thead>
            <tbody id="tkhqItemsTbody"></tbody>
          </table>
        </div>
      </div>

      <!-- SECTION 5: FILE ĐÍNH KÈM & GHI CHÚ -->
      <div class="tkhq-section">
        <div class="tkhq-grid-2">
          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInAttachFile">Tệp tờ khai đính kèm lưu trữ (.xlsx, .pdf, .xml)</label>
            <input type="file" id="tkhqInAttachFile" class="tkhq-input" style="padding:5px 8px;" accept=".xlsx,.xls,.pdf,.xml">
            <span id="tkhqAttachHint" style="font-size:11.5px; color:var(--text-muted);">Khi đọc từ Excel phía trên, tệp sẽ tự động được đính kèm theo tờ khai</span>
          </div>

          <div class="tkhq-field">
            <label class="tkhq-label" for="tkhqInNotes">Phần ghi chú tờ khai (C/O ưu đãi, PTTT, hợp đồng...)</label>
            <input type="text" id="tkhqInNotes" class="tkhq-input" value="${esc(meta.userNotes || '')}" placeholder="VD: CO FORM E: E267966814370044...">
          </div>
        </div>
      </div>
    </form>
  `;

  const footerHtml = `
    <div class="tkhq-drw-footer">
      <span style="font-size:11.5px; color:var(--text-muted);">Hỗ trợ chuẩn xác mẫu Tờ khai 7N / 7X VNACCS (TKN / TKX)</span>
      <div style="display:flex; align-items:center; gap:8px;">
        <button type="button" class="uwx-btn" id="tkhqFormBtnCancel">Hủy bỏ</button>
        <button type="button" class="uwx-btn uwx-btn-primary" id="tkhqFormBtnSave">
          <i data-lucide="check"></i>
          <span>${isEdit ? 'Lưu cập nhật tờ khai' : 'Lưu tờ khai hải quan'}</span>
        </button>
      </div>
    </div>
  `;

  openModal(titleHtml, bodyHtml, footerHtml, {
    variant: 'drawer',
    width: '920px',
    staticBackdrop: true
  });
  refreshIcons();

  // Channel Cards Interaction
  const setChannelUI = (val) => {
    const numVal = Number(val);
    document.querySelectorAll('#tkhqChannelCards .tkhq-ch-card').forEach(card => {
      const cVal = Number(card.getAttribute('data-val'));
      card.classList.toggle('active', cVal === numVal);
      const rad = card.querySelector('input[type="radio"]');
      if (rad) rad.checked = cVal === numVal;
    });
  };

  document.querySelectorAll('#tkhqChannelCards .tkhq-ch-card').forEach(card => {
    card.addEventListener('click', () => setChannelUI(card.getAttribute('data-val')));
  });

  // Random Number Generator
  document.getElementById('tkhqBtnGenNum')?.addEventListener('click', () => {
    const typeVal = document.getElementById('tkhqInType')?.value || 'A12';
    const prefix = typeVal.startsWith('B') ? '30' : '10';
    document.getElementById('tkhqInNumber').value = `${prefix}${Math.floor(1000000000 + Math.random() * 9000000000)}`;
  });

  // Scope Toggle & Tax Computation
  const syncTotalDisplay = () => {
    const isDom = document.querySelector('input[name="tkhqScopeRadio"]:checked')?.value === 'domestic';
    const impAmt = isDom ? 0 : Math.round(Number(document.getElementById('tkhqInImpAmt')?.value || 0));
    const othAmt = isDom ? 0 : Math.round(Number(document.getElementById('tkhqInOtherAmt')?.value || 0));
    const vatAmt = Math.round(Number(document.getElementById('tkhqInVatAmt')?.value || 0));
    const total = impAmt + othAmt + vatAmt;
    const totalEl = document.getElementById('tkhqTxtTotalTax');
    if (totalEl) totalEl.textContent = `${fmtVnd(total)} ₫`;
  };

  const recalcTaxesFromRates = (recalcTaxable = true) => {
    exactVnaccsTaxLock = false;
    const hint = document.getElementById('tkhqExactModeHint');
    if (hint) hint.style.display = 'none';

    const isDom = document.querySelector('input[name="tkhqScopeRadio"]:checked')?.value === 'domestic';
    let taxableVnd = 0;

    if (isDom) {
      taxableVnd = Math.round(Number(document.getElementById('tkhqInDomesticVnd')?.value || 0));
    } else {
      if (recalcTaxable) {
        const vf = Number(document.getElementById('tkhqInValForeign')?.value || 0);
        const rt = Number(document.getElementById('tkhqInRate')?.value || 0);
        taxableVnd = Math.round(vf * rt);
        const txEl = document.getElementById('tkhqInTaxableVnd');
        if (txEl) txEl.value = taxableVnd || '';
      } else {
        taxableVnd = Math.round(Number(document.getElementById('tkhqInTaxableVnd')?.value || 0));
      }
    }

    const impRate = isDom ? 0 : Number(document.getElementById('tkhqInImpRate')?.value || 0);
    const othAmt = isDom ? 0 : Math.round(Number(document.getElementById('tkhqInOtherAmt')?.value || 0));
    const vatRate = Number(document.getElementById('tkhqInVatRate')?.value || 0);

    const impAmt = Math.round(taxableVnd * (impRate / 100));
    const vatAmt = Math.round((taxableVnd + impAmt + othAmt) * (vatRate / 100));

    const impEl = document.getElementById('tkhqInImpAmt');
    const vatEl = document.getElementById('tkhqInVatAmt');
    if (impEl) impEl.value = impAmt;
    if (vatEl) vatEl.value = vatAmt;
    syncTotalDisplay();
  };

  const updateScopeLayout = (scope) => {
    const isDom = scope === 'domestic';
    const fRow = document.getElementById('tkhqForeignValRow');
    const dRow = document.getElementById('tkhqDomesticValRow');
    const gImp = document.getElementById('tkhqGrpImpRate');
    const gOth = document.getElementById('tkhqGrpOtherTax');
    if (fRow) fRow.style.display = isDom ? 'none' : '';
    if (dRow) dRow.style.display = isDom ? '' : 'none';
    if (gImp) gImp.style.display = isDom ? 'none' : '';
    if (gOth) gOth.style.display = isDom ? 'none' : '';
    if (!exactVnaccsTaxLock) recalcTaxesFromRates(true);
    else syncTotalDisplay();
  };

  document.querySelectorAll('input[name="tkhqScopeRadio"]').forEach(r => {
    r.addEventListener('change', () => {
      exactVnaccsTaxLock = false;
      updateScopeLayout(r.value);
    });
  });

  ['tkhqInValForeign', 'tkhqInRate', 'tkhqInDomesticVnd'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => recalcTaxesFromRates(true));
  });
  ['tkhqInTaxableVnd', 'tkhqInImpRate', 'tkhqInVatRate'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => recalcTaxesFromRates(false));
  });
  ['tkhqInImpAmt', 'tkhqInOtherAmt', 'tkhqInVatAmt'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => {
      exactVnaccsTaxLock = true;
      syncTotalDisplay();
    });
  });

  // Auto-fill when Shipment changes manually (only if user hasn't loaded an Excel file yet)
  document.getElementById('tkhqInShipment')?.addEventListener('change', (e) => {
    if (isEdit || pendingUploadFile) return;
    const s = allShipments.find(x => String(x.id) === String(e.target.value));
    if (!s) return;
    const isDom = (s.currency || 'USD').toUpperCase() === 'VND';
    const rad = document.querySelector(`input[name="tkhqScopeRadio"][value="${isDom ? 'domestic' : 'foreign'}"]`);
    if (rad) rad.checked = true;
    if (isDom) {
      document.getElementById('tkhqInDomesticVnd').value = s.totalValue || '';
    } else {
      document.getElementById('tkhqInValForeign').value = s.totalValue || '';
      const curSel = document.getElementById('tkhqInCurrency');
      if (curSel && s.currency) curSel.value = s.currency.toUpperCase();
    }
    const pIn = document.getElementById('tkhqInPartner');
    if (pIn && !pIn.value) pIn.value = s.supplierName || s.customerName || '';
    document.getElementById('tkhqInType').value = s.type === 'Export' ? 'B11' : 'A12';
    updateScopeLayout(isDom ? 'domestic' : 'foreign');
  });

  // Render Extracted Items Table
  const renderFormItems = (items) => {
    const sec = document.getElementById('tkhqItemsSection');
    const tb = document.getElementById('tkhqItemsTbody');
    const cntEl = document.getElementById('tkhqItemsCount');
    const matchEl = document.getElementById('tkhqItemsMatchedInfo');
    if (!sec || !tb) return;

    if (!items || items.length === 0) {
      sec.style.display = 'none';
      return;
    }

    extractedItems = items;
    if (cntEl) cntEl.textContent = String(items.length);
    let matchedCount = 0;

    tb.innerHTML = items.map((it, idx) => {
      const preId = it.productId || findBestMatchingProduct(it, allProducts)?.id || '';
      if (preId) matchedCount++;
      return `
        <tr>
          <td style="text-align:center; font-family:var(--font-mono); color:var(--text-muted);">${it.index || idx + 1}</td>
          <td><div class="tkhq-item-desc" title="${esc(it.customsName)}">${esc(it.customsName || '—')}</div></td>
          <td style="font-family:var(--font-mono); font-weight:700;">${esc(it.hsCode || '—')}</td>
          <td style="text-align:center; font-family:var(--font-mono);">${esc(it.originCode || '—')}</td>
          <td style="text-align:right; font-family:var(--font-mono);">${Number(it.quantity || 0).toLocaleString('vi-VN')} ${esc(it.unit || 'kg')}</td>
          <td style="text-align:right; font-family:var(--font-mono);">${it.unitPrice ? Number(it.unitPrice).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : '—'}</td>
          <td style="text-align:right; font-family:var(--font-mono); font-weight:600;">${it.totalPrice ? Number(it.totalPrice).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}</td>
          <td style="text-align:center; font-family:var(--font-mono); font-size:11px;">${it.importTaxRate ?? 0}% / ${it.vatRate ?? 8}%</td>
          <td>
            <select class="tkhq-select tkhq-item-prod-sel" style="height:28px; font-size:11.5px; padding:0 6px;" data-idx="${idx}">
              <option value="">-- Khớp mã sợi --</option>
              ${allProducts.map(p => `
                <option value="${esc(p.id)}" data-sku="${esc(p.sku)}" ${String(preId) === String(p.id) ? 'selected' : ''}>
                  ${esc(p.sku)} — ${esc(p.name)}
                </option>
              `).join('')}
            </select>
          </td>
        </tr>
      `;
    }).join('');

    if (matchEl) {
      matchEl.textContent = matchedCount > 0 ? `Tự động khớp ${matchedCount}/${items.length} mã sợi trong danh mục` : '';
    }
    sec.style.display = 'flex';
  };

  // Parse VNACCS Excel File Handler
  const handleExcelFile = async (file, syncFileInput = true) => {
    if (!file) return;
    pendingUploadFile = file;

    if (syncFileInput) {
      const attachIn = document.getElementById('tkhqInAttachFile');
      if (attachIn && typeof DataTransfer !== 'undefined') {
        try {
          const dt = new DataTransfer();
          dt.items.add(file);
          attachIn.files = dt.files;
        } catch {}
      }
    }

    const attachHint = document.getElementById('tkhqAttachHint');
    if (attachHint) {
      attachHint.style.color = 'var(--amis-green)';
      attachHint.style.fontWeight = '600';
      attachHint.textContent = `Sẽ đính kèm tệp gốc: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
    }

    try {
      const ab = await file.arrayBuffer();
      if (!window.XLSX) throw new Error('Thư viện SheetJS chưa sẵn sàng');
      const wb = window.XLSX.read(ab, { type: 'array' });
      const parsed = parseCustomsDeclarationExcel(wb, window.XLSX);

      // 1. Điền Số tờ khai, Phân luồng (Xanh/Vàng/Đỏ), Mã loại hình, Ngày ĐK, Ngày thông quan, Chi cục
      if (parsed.declarationNumber) document.getElementById('tkhqInNumber').value = parsed.declarationNumber;
      if (parsed.channel !== '') setChannelUI(parsed.channel);
      if (parsed.declarationType) {
        const tSel = document.getElementById('tkhqInType');
        if (tSel) {
          if (!Array.from(tSel.options).some(o => o.value === parsed.declarationType)) {
            tSel.add(new Option(`${parsed.declarationType} — Mã loại hình trên tờ khai`, parsed.declarationType));
          }
          tSel.value = parsed.declarationType;
        }
      }
      if (parsed.registeredAt) document.getElementById('tkhqInRegDate').value = parsed.registeredAt;
      if (parsed.clearedAt) document.getElementById('tkhqInClearedDate').value = parsed.clearedAt;
      if (parsed.customsBranch) document.getElementById('tkhqInBranch').value = parsed.customsBranch;

      // 2. Điền Đối tác, Invoice, B/L, Tàu/Chuyến
      const counterparty = parsed.flowType === 'Export'
        ? (parsed.importerName || parsed.exporterName)
        : (parsed.exporterName || parsed.importerName);
      if (counterparty) document.getElementById('tkhqInPartner').value = counterparty;
      if (parsed.invoiceNumber) document.getElementById('tkhqInInvoice').value = parsed.invoiceNumber;
      if (parsed.billOfLading) document.getElementById('tkhqInBL').value = parsed.billOfLading;
      if (parsed.vesselName) document.getElementById('tkhqInVessel').value = parsed.vesselName;

      // Lưu thêm các trường logistics chi tiết từ VNACCS
      extraLogisticsMeta = {
        clearanceStatus: parsed.clearanceStatus || 'Thông quan',
        paymentMethod: parsed.paymentMethod || '',
        invoiceDate: parsed.invoiceDate || '',
        loadingPort: [parsed.loadingPortCode, parsed.loadingPortName].filter(Boolean).join(' - '),
        dischargePort: [parsed.dischargePortCode, parsed.dischargePortName].filter(Boolean).join(' - '),
        warehouse: [parsed.warehouseCode, parsed.warehouseName].filter(Boolean).join(' - '),
        packageCount: parsed.packageCount || 0,
        packageUnit: parsed.packageUnit || '',
        grossWeight: parsed.grossWeight || 0,
        containerCount: parsed.containerCount || 0,
        importerName: parsed.importerName || '',
        importerTaxCode: parsed.importerTaxCode || '',
        exporterCountry: parsed.exporterCountry || '',
        coFormNote: parsed.coFormNote || '',
        valuationDetail: parsed.valuationDetail || ''
      };

      // 3. Điền Trị giá, Tiền tệ, Incoterms, Tỷ giá & Chính xác từng đồng tiền thuế VNACCS
      const isDom = parsed.currency === 'VND';
      const rad = document.querySelector(`input[name="tkhqScopeRadio"][value="${isDom ? 'domestic' : 'foreign'}"]`);
      if (rad) rad.checked = true;

      if (!isDom) {
        if (parsed.incoterms) document.getElementById('tkhqInIncoterms').value = parsed.incoterms;
        const curSel = document.getElementById('tkhqInCurrency');
        if (curSel && parsed.currency) {
          if (!Array.from(curSel.options).some(o => o.value === parsed.currency)) {
            curSel.add(new Option(parsed.currency, parsed.currency));
          }
          curSel.value = parsed.currency;
        }
        if (parsed.valueForeign !== null) document.getElementById('tkhqInValForeign').value = parsed.valueForeign;
        if (parsed.exchangeRate !== null) document.getElementById('tkhqInRate').value = parsed.exchangeRate;
        if (parsed.taxableValueVnd !== null) document.getElementById('tkhqInTaxableVnd').value = parsed.taxableValueVnd;
      } else if (parsed.taxableValueVnd !== null) {
        document.getElementById('tkhqInDomesticVnd').value = parsed.taxableValueVnd;
      }

      document.getElementById('tkhqInImpRate').value = parsed.importTaxRate ?? 0;
      document.getElementById('tkhqInVatRate').value = parsed.vatRate ?? 8;

      if (parsed.taxableValueVnd !== null || parsed.totalTaxAmount !== null) {
        exactVnaccsTaxLock = true;
        document.getElementById('tkhqInImpAmt').value = parsed.importTaxAmount || 0;
        document.getElementById('tkhqInOtherAmt').value = parsed.otherTaxAmount || 0;
        document.getElementById('tkhqInVatAmt').value = parsed.vatAmount || 0;
        const hint = document.getElementById('tkhqExactModeHint');
        if (hint) hint.style.display = 'inline';
      } else {
        recalcTaxesFromRates(true);
      }
      updateScopeLayout(isDom ? 'domestic' : 'foreign');

      // 4. Phần ghi chú
      if (parsed.notes) {
        document.getElementById('tkhqInNotes').value = parsed.notes;
      }

      // 5. Tự động gợi ý Lô hàng liên kết nếu chưa khóa
      if (!linkedShpId && availableShipments.length > 0) {
        const blLow = (parsed.billOfLading || '').toLowerCase();
        const invLow = (parsed.invoiceNumber || '').toLowerCase();
        const partLow = (counterparty || '').toLowerCase();
        const matchedShp = availableShipments.find(s => {
          const sBl = (s.blNumber || '').toLowerCase();
          const sInv = (s.invoiceNumber || '').toLowerCase();
          const sPart = (s.supplierName || s.customerName || '').toLowerCase();
          if (blLow && sBl && (blLow.includes(sBl) || sBl.includes(blLow))) return true;
          if (invLow && sInv && (invLow.includes(sInv) || sInv.includes(invLow))) return true;
          if (partLow && sPart && (partLow.includes(sPart.slice(0, 10)) || sPart.includes(partLow.slice(0, 10)))) return true;
          return false;
        });
        if (matchedShp) {
          document.getElementById('tkhqInShipment').value = matchedShp.id;
        }
      }

      // 6. Render bảng dòng hàng & Banner kết quả bóc tách
      renderFormItems(parsed.items || []);

      const chInfo = CHANNEL_META[Number(parsed.channel)] || CHANNEL_META[0];
      const parsedHost = document.getElementById('tkhqParsedHost');
      if (parsedHost) {
        parsedHost.innerHTML = `
          <div class="tkhq-parsed-card">
            <div class="tkhq-parsed-top">
              <span>Đã bóc tách chuẩn xác tờ khai VNACCS từ tệp: ${esc(file.name)}</span>
              <span class="tkhq-channel-pill ${chInfo.cls}">
                <span class="tkhq-dot"></span>
                <span>${esc(chInfo.label)} (${esc(parsed.channel)})</span>
              </span>
            </div>
            <div class="tkhq-parsed-chips">
              ${parsed.declarationNumber ? `<span class="tkhq-parsed-chip">Số TK: <strong>${esc(parsed.declarationNumber)}</strong></span>` : ''}
              ${parsed.declarationType ? `<span class="tkhq-parsed-chip">Loại hình: <strong>${esc(parsed.declarationType)}</strong></span>` : ''}
              ${parsed.exchangeRate ? `<span class="tkhq-parsed-chip">Tỷ giá HQ: <strong>${fmtVnd(parsed.exchangeRate)} ₫/${esc(parsed.currency)}</strong></span>` : ''}
              ${parsed.valueForeign ? `<span class="tkhq-parsed-chip">Trị giá HĐ: <strong>${esc(parsed.incoterms)} ${fmtForeign(parsed.valueForeign, parsed.currency)}</strong></span>` : ''}
              ${parsed.totalTaxAmount !== null ? `<span class="tkhq-parsed-chip">Tổng thuế: <strong style="color:var(--amis-red);">${fmtVnd(parsed.totalTaxAmount)} ₫</strong></span>` : ''}
              ${parsed.grossWeight ? `<span class="tkhq-parsed-chip"> Lượng/Kiện: <strong>${parsed.packageCount || 0} ${esc(parsed.packageUnit || 'CT')} · ${Number(parsed.grossWeight).toLocaleString('vi-VN')} KGM</strong></span>` : ''}
              ${parsed.coFormNote ? `<span class="tkhq-parsed-chip">Ưu đãi: <strong>${esc(parsed.coFormNote)}</strong></span>` : ''}
            </div>
          </div>
        `;
      }

      toast(`Đã đọc tờ khai ${parsed.declarationNumber || ''} — ${chInfo.label}, tỷ giá ${parsed.exchangeRate ? fmtVnd(parsed.exchangeRate) : '—'}`, 'success');
    } catch (err) {
      toast('Không thể đọc file Excel tờ khai: ' + (err.message || ''), 'error');
    }
  };

  // Dropzone & File Input Bindings
  const dropEl = document.getElementById('tkhqExcelDrop');
  const excelIn = document.getElementById('tkhqExcelFileInput');
  document.getElementById('tkhqBtnPickExcel')?.addEventListener('click', (e) => {
    e.stopPropagation();
    excelIn?.click();
  });
  dropEl?.addEventListener('click', () => excelIn?.click());
  dropEl?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropEl.classList.add('is-dragover');
  });
  dropEl?.addEventListener('dragleave', () => dropEl.classList.remove('is-dragover'));
  dropEl?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropEl.classList.remove('is-dragover');
    const f = e.dataTransfer?.files?.[0];
    if (f) handleExcelFile(f, true);
  });
  excelIn?.addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (f) handleExcelFile(f, true);
    excelIn.value = '';
  });

  document.getElementById('tkhqInAttachFile')?.addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    pendingUploadFile = f;
    const attachHint = document.getElementById('tkhqAttachHint');
    if (attachHint) {
      attachHint.style.color = 'var(--amis-green)';
      attachHint.style.fontWeight = '600';
      attachHint.textContent = `Sẽ đính kèm tệp: ${f.name} (${(f.size / 1024).toFixed(1)} KB)`;
    }
    if (/\.(xlsx|xls)$/i.test(f.name)) {
      handleExcelFile(f, false);
    }
  });

  // Initial state hydration
  if (initialFile) {
    handleExcelFile(initialFile, true);
  } else {
    if (extractedItems.length > 0) renderFormItems(extractedItems);
    if (!exactVnaccsTaxLock) recalcTaxesFromRates(true);
    else syncTotalDisplay();
  }

  document.getElementById('tkhqFormBtnCancel')?.addEventListener('click', () => closeModal());

  // Save Handler
  document.getElementById('tkhqFormBtnSave')?.addEventListener('click', async () => {
    const declNum = (document.getElementById('tkhqInNumber')?.value || '').trim();
    const sid = document.getElementById('tkhqInShipment')?.value || linkedShpId || '';

    if (!declNum) {
      toast('Vui lòng nhập Số tờ khai hải quan', 'warning');
      document.getElementById('tkhqInNumber')?.focus();
      return;
    }
    if (!sid) {
      toast('Vui lòng chọn Lô hàng liên kết cho tờ khai này', 'warning');
      document.getElementById('tkhqInShipment')?.focus();
      return;
    }
    if (!isEdit && hasExistingCustoms(sid)) {
      toast('Lô hàng này đã có tờ khai hải quan! Mỗi lô hàng chỉ gắn 1 tờ khai.', 'warning');
      return;
    }

    const isDom = document.querySelector('input[name="tkhqScopeRadio"]:checked')?.value === 'domestic';
    const channelVal = parseInt(document.querySelector('input[name="tkhqChannelRadio"]:checked')?.value ?? '1', 10);
    const declType = document.getElementById('tkhqInType')?.value || 'A12';
    const branchVal = (document.getElementById('tkhqInBranch')?.value || '').trim();
    const regDateVal = document.getElementById('tkhqInRegDate')?.value || '';
    const clearedDateVal = document.getElementById('tkhqInClearedDate')?.value || '';

    const currency = isDom ? 'VND' : (document.getElementById('tkhqInCurrency')?.value || 'USD');
    const incoterms = isDom ? '' : (document.getElementById('tkhqInIncoterms')?.value || '').trim().toUpperCase();
    const valForeign = isDom ? null : Number(document.getElementById('tkhqInValForeign')?.value || 0);
    const rate = isDom ? null : Number(document.getElementById('tkhqInRate')?.value || 0);
    const taxableVnd = isDom
      ? Math.round(Number(document.getElementById('tkhqInDomesticVnd')?.value || 0))
      : Math.round(Number(document.getElementById('tkhqInTaxableVnd')?.value || (valForeign * rate) || 0));

    const impRate = isDom ? 0 : Number(document.getElementById('tkhqInImpRate')?.value || 0);
    const impAmt = isDom ? 0 : Math.round(Number(document.getElementById('tkhqInImpAmt')?.value || 0));
    const othAmt = isDom ? 0 : Math.round(Number(document.getElementById('tkhqInOtherAmt')?.value || 0));
    const vatRate = Number(document.getElementById('tkhqInVatRate')?.value || 0);
    const vatAmt = Math.round(Number(document.getElementById('tkhqInVatAmt')?.value || 0));
    const totalTax = impAmt + othAmt + vatAmt;

    const finalItems = extractedItems.map((it, idx) => {
      const sel = document.querySelector(`.tkhq-item-prod-sel[data-idx="${idx}"]`);
      const productId = sel ? (sel.value || null) : (it.productId || null);
      const productSku = sel ? (sel.selectedOptions?.[0]?.dataset?.sku || null) : (it.productSku || null);
      return { ...it, productId, productSku };
    });

    const partnerVal = (document.getElementById('tkhqInPartner')?.value || '').trim();
    const isExportFlow = declType.startsWith('B') || declType === 'E52' || declType === 'E62';

    const metaObj = {
      ...extraLogisticsMeta,
      scope: isDom ? 'domestic' : 'foreign',
      isDomestic: isDom,
      currency,
      incoterms,
      valueUsd: valForeign,
      exchangeRate: rate,
      taxableValueVnd: taxableVnd,
      importTaxRate: impRate,
      importTaxAmount: impAmt,
      otherTaxAmount: othAmt,
      vatRate,
      vatAmount: vatAmt,
      totalTaxAmount: totalTax,
      clearedAt: clearedDateVal,
      exporterName: isExportFlow ? extraLogisticsMeta.exporterName : (partnerVal || extraLogisticsMeta.exporterName),
      importerName: isExportFlow ? (partnerVal || extraLogisticsMeta.importerName) : extraLogisticsMeta.importerName,
      invoiceNumber: (document.getElementById('tkhqInInvoice')?.value || '').trim(),
      billOfLading: (document.getElementById('tkhqInBL')?.value || '').trim(),
      vesselName: (document.getElementById('tkhqInVessel')?.value || '').trim(),
      userNotes: (document.getElementById('tkhqInNotes')?.value || '').trim(),
      items: finalItems
    };

    const payload = {
      declarationNumber: declNum,
      declarationType: declType,
      customsBranch: branchVal,
      shipmentId: sid,
      status: channelVal,
      declarationDate: regDateVal ? new Date(regDateVal).toISOString() : (record?.declarationDate || new Date().toISOString()),
      notes: serializeCustomsMeta(metaObj, 3900)
    };

    const saveBtn = document.getElementById('tkhqFormBtnSave');
    if (saveBtn) saveBtn.disabled = true;

    try {
      let declId = record?.id;
      if (isEdit) {
        await api.put(`/api/customsDeclarations/${declId}`, payload);
      } else {
        const res = await api.post('/api/customsDeclarations', payload);
        declId = res?.data?.id;
      }

      // Đính kèm tệp tờ khai gốc (.xlsx / .pdf) với Category = 'CustomsDeclaration' chuẩn Enum Backend
      const attachFileEl = document.getElementById('tkhqInAttachFile');
      const fileToSave = attachFileEl?.files?.[0] || pendingUploadFile;
      if (fileToSave && declId) {
        try {
          const fd = new FormData();
          fd.append('File', fileToSave);
          fd.append('Category', 'CustomsDeclaration');
          fd.append('EntityType', 'CustomsDeclaration');
          fd.append('EntityId', declId);
          if (sid) fd.append('ShipmentId', sid);
          fd.append('Description', `Tờ khai HQ số ${declNum} (${(CHANNEL_META[channelVal] || CHANNEL_META[1]).label})`);
          await api.upload('/api/documents/upload', fd);
        } catch {}
      }

      // Đồng bộ hàng hóa sang lô hàng nếu lô hiện chưa có dòng hàng nào (không ghi đè lô đã có sẵn)
      if (!isEdit && sid) {
        const mappedItems = finalItems
          .filter(it => it.productId && Number(it.quantity) > 0)
          .map(it => {
            const q = Number(it.quantity) || 0;
            return {
              productId: it.productId,
              quantity: q,
              netWeight: q,
              grossWeight: Math.round(q * 1.04 * 100) / 100,
              unitPrice: Number(it.unitPrice) || 0,
              notes: it.customsName || ''
            };
          });
        if (mappedItems.length > 0) {
          try {
            const existRes = await api.get(`/api/shipments/${sid}/items`);
            const existList = existRes?.data?.items || existRes?.data || [];
            if (!Array.isArray(existList) || existList.length === 0) {
              await api.post(`/api/shipments/${sid}/items`, { items: mappedItems });
            }
          } catch {}
        }
      }

      toast(isEdit ? 'Đã cập nhật tờ khai hải quan thành công!' : 'Đã lưu tờ khai hải quan thành công!', 'success');
      closeModal();
      if (typeof onSuccess === 'function') onSuccess();
      else await loadCustomsDeclarationsData();
    } catch {
      if (saveBtn) saveBtn.disabled = false;
    }
  });
}

// ── Slide-Over VNACCS Inspection & Clearance Detail Drawer (880px) ───────────
export function openCustomsDetailDrawer(id) {
  const cd = allDeclarations.find(x => String(x.id) === String(id));
  if (!cd) {
    toast('Không tìm thấy thông tin tờ khai hải quan', 'error');
    return;
  }

  const ch = CHANNEL_META[cd.status] || CHANNEL_META[0];
  const isLocked = cd.shipment?.status === 'Completed';
  const m = cd.meta || {};

  const titleHtml = `
    <span class="tkhq-drw-head">
      <span class="tkhq-drw-badge">${esc(cd.declarationType)}</span>
      <span class="tkhq-drw-title">Hồ sơ Tờ khai Hải quan VNACCS</span>
      <span class="tkhq-channel-pill ${ch.cls}">
        <span class="tkhq-dot"></span>
        <span>${esc(ch.label)}</span>
      </span>
    </span>
  `;

  const itemsList = Array.isArray(cd.items) && cd.items.length > 0
    ? cd.items
    : [{
        index: 1,
        hsCode: '5402.47.00',
        customsName: 'Sợi filament tổng hợp (Polyester Yarn)',
        originCode: m.exporterCountry || '—',
        quantity: 0,
        unit: 'kg',
        unitPrice: 0,
        totalPrice: cd.valueUsd || 0,
        taxableValueVnd: cd.taxableValueVnd || 0,
        importTaxRate: cd.importTaxRate || 0,
        vatRate: cd.vatRate ?? 8
      }];

  const bodyHtml = `
    <div style="display:flex; flex-direction:column; gap:14px;">
      <!-- HERO METADATA CARD -->
      <div class="tkhq-insp-hero">
        <div class="tkhq-insp-top">
          <div>
            <div style="font-size:11px; color:var(--text-muted); font-weight:600; text-transform:uppercase;">Số tờ khai Hải quan điện tử</div>
            <div class="tkhq-insp-num">${esc(cd.declarationNumber)}</div>
            <div style="margin-top:4px; font-size:12px; color:var(--text-secondary);">
              ${esc(ch.fullLabel)} ${m.clearanceStatus ? `· <strong>${esc(m.clearanceStatus)}</strong>` : ''}
            </div>
          </div>

          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            ${cd.shipmentId && cd.shipmentCode ? `
              <button type="button" class="tkhq-ship-pill" id="tkhqInspGotoShip">
                <span>Lô hàng: ${esc(cd.shipmentCode)}</span>
                <i data-lucide="arrow-up-right"></i>
              </button>
            ` : ''}
            ${(cd.docId || cd.docName) ? `
              <button type="button" class="tkhq-file-pill" id="tkhqInspDlFile">
                <i data-lucide="download"></i>
                <span>${esc(cd.docName || 'Tải file TKHQ')}</span>
              </button>
            ` : ''}
          </div>
        </div>

        <div class="tkhq-kv-grid">
          <div class="tkhq-kv">
            <span class="tkhq-kv-lbl">Ngày đăng ký</span>
            <span class="tkhq-kv-val is-mono">${fmtDate(cd.declarationDate)}</span>
          </div>
          <div class="tkhq-kv">
            <span class="tkhq-kv-lbl">Ngày thông quan</span>
            <span class="tkhq-kv-val is-mono">${m.clearedAt ? fmtDate(m.clearedAt) : fmtDate(cd.declarationDate)}</span>
          </div>
          <div class="tkhq-kv">
            <span class="tkhq-kv-lbl">Chi cục Hải quan</span>
            <span class="tkhq-kv-val" title="${esc(cd.customsBranch)}">${esc(cd.customsBranch)}</span>
          </div>
          <div class="tkhq-kv">
            <span class="tkhq-kv-lbl">Đối tác thương mại</span>
            <span class="tkhq-kv-val" title="${esc(cd.partnerName)}">${esc(cd.partnerName || '—')}</span>
          </div>
          <div class="tkhq-kv">
            <span class="tkhq-kv-lbl">Số Hóa đơn (Invoice)</span>
            <span class="tkhq-kv-val is-mono">${esc(m.invoiceNumber || '—')}</span>
          </div>
          <div class="tkhq-kv">
            <span class="tkhq-kv-lbl">Số Vận đơn (B/L)</span>
            <span class="tkhq-kv-val is-mono" title="${esc(m.billOfLading || '')}">${esc(m.billOfLading || '—')}</span>
          </div>
          <div class="tkhq-kv">
            <span class="tkhq-kv-lbl">Phương tiện / Cảng</span>
            <span class="tkhq-kv-val" title="${esc([m.vesselName, m.loadingPort, m.dischargePort].filter(Boolean).join(' · '))}">
              ${esc(m.vesselName || m.dischargePort || '—')}
            </span>
          </div>
          <div class="tkhq-kv">
            <span class="tkhq-kv-lbl">Số kiện &amp; Trọng lượng</span>
            <span class="tkhq-kv-val is-mono">
              ${m.packageCount ? `${m.packageCount} ${esc(m.packageUnit || 'CT')}` : '—'}
              ${m.grossWeight ? ` · ${Number(m.grossWeight).toLocaleString('vi-VN')} KGM` : ''}
            </span>
          </div>
        </div>
      </div>

      <!-- TAX & EXCHANGE RATE CARDS -->
      <div class="tkhq-tax-cards">
        <div class="tkhq-tax-card">
          <span class="tkhq-tax-card-lbl">Trị giá HĐ &amp; Tỷ giá HQ</span>
          <span class="tkhq-tax-card-val">
            ${cd.isDomestic ? 'Nội địa (VNĐ)' : `${esc(cd.incoterms)} ${fmtForeign(cd.valueUsd, cd.currency)}`}
          </span>
          ${(!cd.isDomestic && cd.exchangeRate) ? `<span style="font-size:11px; color:var(--text-muted); font-family:var(--font-mono);">Tỷ giá: ${fmtVnd(cd.exchangeRate)} ₫/${esc(cd.currency)}</span>` : ''}
        </div>

        <div class="tkhq-tax-card">
          <span class="tkhq-tax-card-lbl">Tổng trị giá tính thuế</span>
          <span class="tkhq-tax-card-val">${fmtVnd(cd.taxableValueVnd)} ₫</span>
          ${m.coFormNote ? `<span style="font-size:11px; color:var(--amis-green); font-weight:600;">${esc(m.coFormNote)}</span>` : ''}
        </div>

        <div class="tkhq-tax-card">
          <span class="tkhq-tax-card-lbl">Thuế NK &amp; Thuế GTGT</span>
          <span class="tkhq-tax-card-val" style="font-size:12.5px;">
            NK: ${fmtVnd(cd.importTaxAmount)} ₫ · VAT: ${fmtVnd(cd.vatAmount)} ₫
          </span>
          ${cd.otherTaxAmount ? `<span style="font-size:11px; color:var(--amis-orange);">CBPG/Khác: ${fmtVnd(cd.otherTaxAmount)} ₫</span>` : `<span style="font-size:11px; color:var(--text-muted);">Thuế suất ĐD: NK ${cd.importTaxRate}% · VAT ${cd.vatRate}%</span>`}
        </div>

        <div class="tkhq-tax-card is-highlight">
          <span class="tkhq-tax-card-lbl">Tổng tiền thuế phải nộp</span>
          <span class="tkhq-tax-card-val">${fmtVnd(cd.totalTaxAmount)} ₫</span>
          <span style="font-size:11px; color:var(--text-muted);">Quyết định thông quan VNACCS</span>
        </div>
      </div>

      <!-- LINE ITEMS TABLE -->
      <div class="tkhq-section" style="padding:12px;">
        <div class="tkhq-section-head">
          <span class="tkhq-section-title">
            <i data-lucide="package-check"></i>
            <span>Danh sách dòng hàng khai báo (${itemsList.length} dòng)</span>
          </span>
        </div>
        <div class="tkhq-items-wrap" style="max-height:300px;">
          <table class="tkhq-items-tbl">
            <thead>
              <tr>
                <th style="width:32px; text-align:center;">#</th>
                <th style="width:88px;">Mã HS</th>
                <th>Mô tả hàng hóa khai báo</th>
                <th style="width:48px; text-align:center;">XX</th>
                <th style="width:95px; text-align:right;">Số lượng</th>
                <th style="width:82px; text-align:right;">Đơn giá</th>
                <th style="width:105px; text-align:right;">Trị giá</th>
                <th style="width:120px; text-align:right;">Trị giá tính thuế</th>
                <th style="width:74px; text-align:center;">NK / VAT</th>
              </tr>
            </thead>
            <tbody>
              ${itemsList.map((it, idx) => `
                <tr>
                  <td style="text-align:center; font-family:var(--font-mono);">${it.index || idx + 1}</td>
                  <td style="font-family:var(--font-mono); font-weight:700;">${esc(it.hsCode || '—')}</td>
                  <td>
                    <div class="tkhq-item-desc" title="${esc(it.customsName)}">${esc(it.customsName || '—')}</div>
                    ${it.productSku ? `<span class="tkhq-mini-tag" style="margin-top:3px;">SKU: ${esc(it.productSku)}</span>` : ''}
                  </td>
                  <td style="text-align:center; font-family:var(--font-mono);">${esc(it.originCode || '—')}</td>
                  <td style="text-align:right; font-family:var(--font-mono);">${it.quantity ? `${Number(it.quantity).toLocaleString('vi-VN')} ${esc(it.unit || 'kg')}` : '—'}</td>
                  <td style="text-align:right; font-family:var(--font-mono);">${it.unitPrice ? Number(it.unitPrice).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : '—'}</td>
                  <td style="text-align:right; font-family:var(--font-mono); font-weight:600;">${it.totalPrice ? Number(it.totalPrice).toLocaleString('en-US', { minimumFractionDigits: 2 }) : '—'}</td>
                  <td style="text-align:right; font-family:var(--font-mono);">${it.taxableValueVnd ? `${fmtVnd(it.taxableValueVnd)} ₫` : '—'}</td>
                  <td style="text-align:center; font-family:var(--font-mono); font-size:11px;">${it.importTaxRate ?? cd.importTaxRate ?? 0}% / ${it.vatRate ?? cd.vatRate ?? 8}%</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      ${cd.notes ? `
        <div style="padding:10px 13px; border-radius:8px; background:var(--bg-subtle); border:1px solid var(--border-color); font-size:12px; color:var(--text-secondary);">
          <strong>Ghi chú tờ khai:</strong> ${esc(cd.notes)}
        </div>
      ` : ''}
    </div>
  `;

  const footerHtml = `
    <div class="tkhq-drw-footer">
      <div>
        ${!isLocked ? `
          <button type="button" class="uwx-btn" id="tkhqInspBtnEdit">
            <i data-lucide="pencil"></i>
            <span>Chỉnh sửa</span>
          </button>
        ` : `<span style="font-size:11.5px; color:var(--text-muted);">Lô hàng đã chốt sổ (chỉ xem)</span>`}
      </div>
      <div style="display:flex; align-items:center; gap:8px;">
        <button type="button" class="uwx-btn" id="tkhqInspBtnClose">Đóng</button>
        <button type="button" class="uwx-btn uwx-btn-primary" id="tkhqInspBtnPrint">
          <i data-lucide="printer"></i>
          <span>In Tờ Khai (A4)</span>
        </button>
      </div>
    </div>
  `;

  openModal(titleHtml, bodyHtml, footerHtml, { variant: 'drawer', width: '880px' });
  refreshIcons();

  document.getElementById('tkhqInspBtnClose')?.addEventListener('click', () => closeModal());
  document.getElementById('tkhqInspBtnPrint')?.addEventListener('click', () => printCustomsVNACCS(cd.id));
  document.getElementById('tkhqInspBtnEdit')?.addEventListener('click', () => {
    closeModal();
    window.editCustomsDeclaration(cd.id, () => loadCustomsDeclarationsData());
  });
  document.getElementById('tkhqInspGotoShip')?.addEventListener('click', () => {
    closeModal();
    window.appNavigateTo?.('shipment-detail', cd.shipmentId);
  });
  document.getElementById('tkhqInspDlFile')?.addEventListener('click', () => {
    window.viewCustomsDoc(cd.id);
  });
}

// ── Print Authentic A4 VNACCS Sheet (Prints ALL Items & Full Tax Breakdown) ──
export function printCustomsVNACCS(id) {
  const cd = allDeclarations.find(x => String(x.id) === String(id));
  if (!cd) return;

  const printWin = window.open('', '_blank');
  if (!printWin) {
    toast('Vui lòng cho phép mở cửa sổ bật lên (popup) để in tờ khai A4', 'warning');
    return;
  }

  const ch = CHANNEL_META[cd.status] || CHANNEL_META[0];
  const m = cd.meta || {};
  const dDate = fmtDate(cd.declarationDate);
  const itemsToPrint = Array.isArray(cd.items) && cd.items.length > 0
    ? cd.items
    : [{
        index: 1,
        hsCode: '5402.47.00',
        customsName: 'Sợi filament tổng hợp dạng dệt (Polyester Yarn)',
        originCode: m.exporterCountry || '—',
        quantity: 0,
        unit: 'kg',
        unitPrice: 0,
        totalPrice: cd.valueUsd || 0,
        taxableValueVnd: cd.taxableValueVnd || 0,
        importTaxRate: cd.importTaxRate || 0,
        vatRate: cd.vatRate ?? 8
      }];

  printWin.document.write(`
    <!DOCTYPE html>
    <html lang="vi">
    <head>
      <meta charset="UTF-8">
      <title>ToKhaiHQ_${esc(cd.declarationNumber)}</title>
      <style>
        body { font-family: 'Times New Roman', serif; padding: 16px; color: #000; font-size: 12.5px; line-height: 1.35; }
        .sheet { max-width: 820px; margin: 0 auto; border: 1.5px solid #000; padding: 18px 22px; }
        .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 10px; gap: 12px; }
        .emblem { text-align: center; flex: 1; }
        .sec-title { font-family: Arial, sans-serif; font-size: 11.5px; font-weight: bold; background: #f1f5f9; padding: 4px 7px; border: 1px solid #666; margin-top: 10px; text-transform: uppercase; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #666; border-top: none; font-family: Arial, sans-serif; font-size: 11.5px; }
        .cell { padding: 5px 7px; border-right: 1px solid #666; border-bottom: 1px solid #666; }
        .cell:nth-child(2n) { border-right: none; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; font-family: Arial, sans-serif; font-size: 11px; }
        th, td { border: 1px solid #000; padding: 4px 6px; }
        th { background: #f1f5f9; }
        .sig { display: grid; grid-template-columns: 1fr 1fr; margin-top: 22px; text-align: center; font-family: Arial, sans-serif; font-size: 11.5px; }
        .stamp { display: inline-block; padding: 6px 14px; border: 2px dashed #dc2626; color: #dc2626; font-weight: bold; margin-top: 8px; }
        @media print { body { padding: 0; } .sheet { border: 1px solid #000; } }
      </style>
    </head>
    <body onload="window.print(); window.close();">
      <div class="sheet">
        <div class="header">
          <div style="font-family:Arial,sans-serif; font-size:11px;">
            <strong>TỔNG CỤC HẢI QUAN</strong><br>HẢI QUAN VIỆT NAM<br><em>Hệ thống VNACCS/VCIS</em>
          </div>
          <div class="emblem">
            <div style="font-weight:bold; font-size:13px;">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
            <div style="font-size:11.5px; font-style:italic;">Độc lập - Tự do - Hạnh phúc</div>
            <div style="font-size:16px; font-weight:bold; margin-top:6px;">
              TỜ KHAI HÀNG HÓA ${cd.shipmentType === 'Export' ? 'XUẤT KHẨU' : 'NHẬP KHẨU'} (${esc((m.clearanceStatus || 'THÔNG QUAN').toUpperCase())})
            </div>
          </div>
          <div style="border:1px solid #000; padding:5px 9px; font-family:Arial,sans-serif; font-size:11px; min-width:195px;">
            Số TK: <strong>${esc(cd.declarationNumber)}</strong><br>
            Ngày ĐK: <strong>${dDate}</strong><br>
            Mã LH: <strong>${esc(cd.declarationType)}</strong><br>
            Phân luồng: <strong style="color:${ch.printColor};">${esc(ch.label.toUpperCase())} (${cd.status})</strong>
          </div>
        </div>

        <div class="sec-title">1. Cơ quan Hải quan &amp; Hồ sơ lô hàng</div>
        <div class="grid">
          <div class="cell">Chi cục Hải quan: <strong>${esc(cd.customsBranch)}</strong></div>
          <div class="cell">Mã lô hàng XNK: <strong>${esc(cd.shipmentCode || '—')}</strong></div>
          <div class="cell">Số Hóa đơn: <strong>${esc(m.invoiceNumber || '—')}</strong> ${cd.incoterms ? `(${esc(cd.incoterms)})` : ''}</div>
          <div class="cell">Số Vận đơn (B/L): <strong>${esc(m.billOfLading || '—')}</strong></div>
          <div class="cell">Tàu / Chuyến: <strong>${esc(m.vesselName || '—')}</strong></div>
          <div class="cell">Số kiện / Trọng lượng: <strong>${m.packageCount ? `${m.packageCount} ${esc(m.packageUnit || 'CT')}` : '—'} ${m.grossWeight ? `/ ${Number(m.grossWeight).toLocaleString('vi-VN')} KGM` : ''}</strong></div>
        </div>

        <div class="sec-title">2. Thông tin Người Nhập khẩu &amp; Đối tác Thương mại</div>
        <div class="grid">
          <div class="cell">
            Người khai / Nhập khẩu: <strong>${esc(m.importerName || 'CÔNG TY CỔ PHẦN XNK IMEX')}</strong>
            ${m.importerTaxCode ? `<br>Mã số thuế: ${esc(m.importerTaxCode)}` : ''}
          </div>
          <div class="cell">
            Đối tác thương mại: <strong>${esc(cd.partnerName || '—')}</strong>
            ${m.exporterCountry ? `<br>Quốc gia: ${esc(m.exporterCountry)}` : ''}
          </div>
        </div>

        <div class="sec-title">3. Chi tiết Hàng hóa, Tỷ giá (${cd.exchangeRate ? `${fmtVnd(cd.exchangeRate)} ₫/${esc(cd.currency)}` : 'VNĐ'}) &amp; Sắc thuế</div>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Mã HS</th>
              <th>Mô tả hàng hóa</th>
              <th>XX</th>
              <th>Số lượng</th>
              ${!cd.isDomestic ? `<th>Trị giá (${esc(cd.currency)})</th>` : ''}
              <th>Trị giá tính thuế (₫)</th>
              <th>NK / VAT</th>
            </tr>
          </thead>
          <tbody>
            ${itemsToPrint.map((it, idx) => `
              <tr>
                <td align="center">${it.index || idx + 1}</td>
                <td align="center"><strong>${esc(it.hsCode || '—')}</strong></td>
                <td>${esc(it.customsName || '—')}</td>
                <td align="center">${esc(it.originCode || '—')}</td>
                <td align="right">${it.quantity ? `${Number(it.quantity).toLocaleString('vi-VN')} ${esc(it.unit || 'kg')}` : '—'}</td>
                ${!cd.isDomestic ? `<td align="right">${Number(it.totalPrice || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>` : ''}
                <td align="right">${fmtVnd(it.taxableValueVnd || 0)}</td>
                <td align="center">${it.importTaxRate ?? cd.importTaxRate ?? 0}% / ${it.vatRate ?? cd.vatRate ?? 8}%</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="grid" style="border-top:1px solid #666; margin-top:8px;">
          <div class="cell">Tổng trị giá tính thuế: <strong>${fmtVnd(cd.taxableValueVnd)} ₫</strong></div>
          <div class="cell">Thuế NK: <strong>${fmtVnd(cd.importTaxAmount)} ₫</strong> · Thuế GTGT: <strong>${fmtVnd(cd.vatAmount)} ₫</strong></div>
          <div class="cell">Ghi chú / C-O: ${esc(cd.notes || m.coFormNote || '—')}</div>
          <div class="cell">Tổng tiền thuế phải nộp: <strong style="color:#dc2626; font-size:13px;">${fmtVnd(cd.totalTaxAmount)} ₫</strong></div>
        </div>

        <div class="sig">
          <div>
            <strong>NGƯỜI KHAI HẢI QUAN</strong><br>
            <em>(Chữ ký số hợp lệ)</em><br>
            <div style="margin-top:14px; color:#0266b3; font-weight:bold;">ĐÃ KHAI BÁO VNACCS</div>
          </div>
          <div>
            <strong>CƠ QUAN HẢI QUAN VIỆT NAM</strong><br>
            <em>(Quyết định thông quan điện tử)</em><br>
            <div class="stamp">ĐÃ THÔNG QUAN (${esc(ch.label.toUpperCase())})</div>
          </div>
        </div>
      </div>
    </body>
    </html>
  `);
  printWin.document.close();
}

// ── Global Cross-Module Hooks (Used by shipmentDetail.js & search.js) ────────
export function registerGlobalHooks() {
  window.viewCustomsVNACCS = (id) => openCustomsDetailDrawer(id);
  window.printCustomsVNACCS = (id) => printCustomsVNACCS(id);

  window.editCustomsDeclaration = async (id, onSuccess = null) => {
    try {
      const res = await api.get(`/api/customsDeclarations/${id}`);
      await openCustomsFormDrawer({ mode: 'edit', record: res?.data, onSuccess });
    } catch (err) {
      toast('Không thể tải chi tiết tờ khai: ' + (err.message || ''), 'error');
    }
  };

  window.deleteCustomsDeclaration = async (id, onSuccess = null) => {
    const cd = allDeclarations.find(x => String(x.id) === String(id));
    const num = cd ? cd.declarationNumber : '';
    const ok = await showConfirm({
      title: 'Xóa Tờ Khai Hải Quan',
      message: 'Bạn có chắc chắn muốn xóa tờ khai hải quan này khỏi hệ thống?',
      highlight: num || '',
      type: 'danger',
      confirmText: 'Xóa tờ khai'
    });
    if (!ok) return;

    try {
      await api.delete(`/api/customsDeclarations/${id}`);
      selectedIds.delete(String(id));
      toast('Đã xóa tờ khai hải quan thành công', 'success');
      if (typeof onSuccess === 'function') onSuccess();
      else await loadCustomsDeclarationsData();
    } catch (err) {
      toast('Không thể xóa tờ khai: ' + (err.message || ''), 'error');
    }
  };

  window.viewCustomsDoc = async (declarationId) => {
    try {
      const cd = allDeclarations.find(x => String(x.id) === String(declarationId));
      const res = await api.get('/api/documents?pageSize=500');
      const docs = res?.data?.items || res?.data || [];
      const didLow = String(declarationId).toLowerCase();
      const numLow = String(cd?.declarationNumber || '').toLowerCase();
      const sidLow = String(cd?.shipmentId || '').toLowerCase();

      const doc = docs.find(d => {
        if (d.entityId && String(d.entityId).toLowerCase() === didLow) return true;
        const fn = String(d.originalFileName || d.fileName || '').toLowerCase();
        if (numLow && numLow.length >= 8 && fn.includes(numLow)) return true;
        if (d.entityType === 'CustomsDeclaration' && sidLow && String(d.shipmentId || '').toLowerCase() === sidLow) return true;
        return false;
      });

      if (!doc) {
        toast('Tờ khai này chưa có tệp đính kèm (.xlsx / .pdf)', 'info');
        return;
      }

      const dlRes = await fetch(`${API_BASE}/api/documents/${doc.id}/download`, {
        headers: { Authorization: `Bearer ${getToken()}` }
      });
      if (!dlRes.ok) throw new Error('Không thể tải tệp từ máy chủ');

      const blob = await dlRes.blob();
      const url = window.URL.createObjectURL(blob);
      const fileName = doc.originalFileName || doc.fileName || `ToKhaiHQ_${cd?.declarationNumber || 'VNACCS'}.xlsx`;

      if (blob.type === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf')) {
        window.open(url, '_blank');
        toast('Đã mở tệp PDF tờ khai trong tab mới', 'success');
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        toast(`Đã tải tệp "${fileName}"`, 'success');
      }
    } catch (err) {
      toast('Lỗi khi tải tệp tờ khai: ' + (err.message || ''), 'error');
    }
  };
}

// Khởi tạo sẵn các global hook để chi tiết lô hàng (shipmentDetail.js) gọi trực tiếp bất kỳ lúc nào
registerGlobalHooks();

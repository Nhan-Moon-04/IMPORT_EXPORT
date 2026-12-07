/**
 * IMEX N — Chứng Nhận Xuất Xứ Hàng Hóa / Certificate of Origin (/certificate-of-origin)
 * Built on Canonical Master Data Workspace (.uwx-*) & Dedicated certificate-of-origin.css (.coo-*).
 * 100% UI-synchronized with Sales Contracts & Trade Document Suite.
 */
import { api, toast, openModal, closeModal, showConfirm, API_BASE, getToken } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';

const MIN_VISIBLE_COLS = 4;
const COL_STORAGE_KEY = 'xnk_co_cols_v1';

const CO_FORMS = [
  'Form E',
  'Form D',
  'Form AK',
  'Form VK',
  'Form AJ',
  'Form VJ',
  'Form AI',
  'Form RCEP',
  'Form CPTPP',
  'Form EUR.1',
  'C/O Đài Loan',
  'C/O thường'
];

const DEFAULT_COLUMNS = [
  { key: 'coNumber',     label: 'Form & Số C/O',       visible: true,  sortable: true,  minWidth: '185px' },
  { key: 'shipmentCode', label: 'Mã lô hàng',          visible: true,  sortable: true,  width: '150px' },
  { key: 'partnerName',  label: 'Đối tác',             visible: true,  sortable: true,  minWidth: '195px' },
  { key: 'shipmentType', label: 'Loại hình',           visible: true,  sortable: true,  width: '120px' },
  { key: 'fileName',     label: 'Tệp Scan C/O',        visible: true,  sortable: true,  minWidth: '210px' },
  { key: 'issueDate',    label: 'Ngày cấp',            visible: true,  sortable: true,  width: '108px' },
  { key: 'uploadDate',   label: 'Ngày tải lên',        visible: true,  sortable: true,  width: '112px' },
  { key: 'status',       label: 'Trạng thái',          visible: true,  sortable: true,  width: '122px' },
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

function formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (!b) return '—';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function toLocalYmd(val) {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return val.trim();
  // Also support dd/mm/yyyy parsed from description
  if (typeof val === 'string' && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(val.trim())) {
    const [dd, mm, yyyy] = val.trim().split('/');
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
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
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function parseCoMeta(desc) {
  const text = String(desc || '').trim();
  const formMatch = CO_FORMS.find(f => text.toLowerCase().includes(f.toLowerCase()));
  const numMatch = text.match(/Số\s*C\/O\s*:\s*([^|]+)/i);
  const dateMatch = text.match(/Ngày\s*cấp\s*:\s*([^|]+)/i);
  const parts = text.split('|').map(s => s.trim()).filter(Boolean);
  const extraNotes = parts.filter(p =>
    (!formMatch || p.toLowerCase() !== formMatch.toLowerCase()) &&
    !/^Số\s*C\/O\s*:/i.test(p) &&
    !/^Ngày\s*cấp\s*:/i.test(p)
  ).join(' · ');
  const issueDateStr = dateMatch ? dateMatch[1].trim() : '';
  return {
    form: formMatch || '',
    coNumber: numMatch ? numMatch[1].trim() : '',
    issueDate: issueDateStr,
    issueYmd: toLocalYmd(issueDateStr),
    note: extraNotes,
    raw: text
  };
}

function suggestFormByShipment(shp) {
  if (!shp) return 'Form E';
  const country = String(shp.originCountry || shp.portOfLoading || shp.portOfDischarge || '').toLowerCase();
  if (country.includes('taiwan') || country.includes('đài loan') || country.includes('kaohsiung') || country.includes('keelung')) return 'C/O Đài Loan';
  if (country.includes('china') || country.includes('trung quốc') || country.includes('shanghai') || country.includes('ningbo')) return 'Form E';
  if (country.includes('korea') || country.includes('hàn quốc') || country.includes('busan')) return 'Form VK';
  if (country.includes('japan') || country.includes('nhật')) return 'Form VJ';
  if (country.includes('india') || country.includes('ấn độ')) return 'Form AI';
  if (country.includes('thailand') || country.includes('malaysia') || country.includes('indonesia')) return 'Form D';
  return 'Form E';
}

function getSortSVG(activeCol, sortDir, colKey) {
  if (activeCol !== colKey) {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`;
  }
  return sortDir === 'asc'
    ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>`
    : `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
}

// ─── Module State ─────────────────────────────────────────────────────────────
let allShipments = [];
let allCoDocs = [];
let selectedKeys = new Set();
let docCleanupFn = null;
let previewBlobUrl = null;

const state = {
  keyword: '',
  flowFilter: 'ALL',     // 'ALL' | 'Import' | 'Export'
  statusFilter: 'all',   // 'all' | 'uploaded' | 'missing'
  onlyMissing: false,
  formFilter: 'all',
  partnerFilter: '',
  dateFrom: '',
  dateTo: '',
  preset: '',            // '' | 'month' | 'quarter' | 'year'
  sortCol: 'priority',   // 'priority' | column key
  sortDir: 'desc',
  page: 1,
  pageSize: getMisaPageSize('xnk_co_page_size', 20),
  cols: loadSavedCols()
};

function revokePreviewBlob() {
  if (previewBlobUrl) {
    try { URL.revokeObjectURL(previewBlobUrl); } catch {}
    previewBlobUrl = null;
  }
}

export async function renderCertificateOfOrigin(container) {
  if (typeof docCleanupFn === 'function') {
    docCleanupFn();
    docCleanupFn = null;
  }
  revokePreviewBlob();

  selectedKeys.clear();
  Object.assign(state, {
    keyword: '',
    flowFilter: 'ALL',
    statusFilter: 'all',
    onlyMissing: false,
    formFilter: 'all',
    partnerFilter: '',
    dateFrom: '',
    dateTo: '',
    preset: '',
    sortCol: 'priority',
    sortDir: 'desc',
    page: 1,
    cols: loadSavedCols()
  });

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- 1. PRIMARY COMMAND & TRADE FLOW TOOLBAR (100% Synced with Invoice / Sales Contract) -->
      <div class="uwx-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="cooBtnAdd" class="uwx-btn uwx-btn-primary">
            <i data-lucide="plus"></i>
            <span>Thêm C/O</span>
          </button>

          <span id="cooSelChip" class="uwx-sel-chip" style="display:none;">
            <span id="cooSelText">1 đã chọn</span>
            <button type="button" id="cooBtnClearSel" title="Bỏ chọn">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </span>

          <button type="button" id="cooBtnDownload" class="uwx-btn" disabled title="Tải xuống tệp C/O đang chọn">
            <i data-lucide="download"></i>
            <span>Tải xuống</span>
          </button>

          <button type="button" id="cooBtnDelete" class="uwx-btn uwx-btn-danger" disabled title="Xóa tệp C/O đang chọn">
            <i data-lucide="trash-2"></i>
            <span>Xóa</span>
          </button>

          <span class="coo-tb-sep" aria-hidden="true"></span>

          <div class="uwx-seg" id="cooFlowSeg" role="group" aria-label="Lọc loại hình XNK">
            <button type="button" class="uwx-seg-item active" data-flow="ALL">Tất cả</button>
            <button type="button" class="uwx-seg-item" data-flow="Import">C/O Nhập khẩu</button>
            <button type="button" class="uwx-seg-item" data-flow="Export">C/O Xuất khẩu</button>
          </div>
        </div>

        <div class="uwx-tb-right">
          <select id="cooQuickSort" class="uwx-select" title="Sắp xếp danh sách C/O">
            <option value="priority:desc">Ưu tiên thiếu C/O &amp; mới nhất</option>
            <option value="uploadDate:desc">Ngày tải lên mới nhất</option>
            <option value="issueDate:desc">Ngày cấp C/O mới nhất</option>
            <option value="coNumber:asc">Số C/O A → Z</option>
            <option value="shipmentCode:asc">Mã lô hàng A → Z</option>
          </select>

          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="cooSearchInput" placeholder="Tìm số C/O, Form, mã lô, đối tác..." autocomplete="off">
            <button type="button" id="cooBtnClearSearch" class="uwx-search-clear" title="Xóa từ khóa">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <button type="button" id="cooBtnExportExcel" class="uwx-btn" title="Xuất danh sách C/O ra Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span id="cooExportText">Xuất Excel</span>
          </button>

          <button type="button" id="cooBtnRefresh" class="uwx-btn uwx-btn-icon" title="Làm mới dữ liệu">
            <i data-lucide="refresh-cw"></i>
          </button>

          <div class="uwx-col-wrap" id="cooColWrap">
            <button type="button" id="cooBtnCols" class="uwx-btn uwx-btn-icon" title="Tùy chỉnh cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS} cột)">
              <i data-lucide="sliders-horizontal"></i>
            </button>
            <div class="uwx-col-popover" id="cooColPopover">
              <div class="uwx-col-head">Cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS})</div>
              <div class="uwx-col-list" id="cooColList"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="cooBtnResetCols">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="cooBtnApplyCols">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. SECONDARY FORM, PARTNER, STATUS & DATE RANGE SUBBAR -->
      <div class="uwx-subbar">
        <div class="uwx-subbar-left">
          <select id="cooStatusSelect" class="uwx-select coo-sub-select" title="Lọc trạng thái hồ sơ C/O">
            <option value="all">Mọi trạng thái</option>
            <option value="uploaded">Đã có tệp C/O</option>
            <option value="missing">Đang thiếu C/O</option>
          </select>

          <select id="cooFormSelect" class="uwx-select coo-sub-select" title="Lọc theo mẫu Form C/O">
            <option value="all">Tất cả Form C/O</option>
            ${CO_FORMS.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('')}
          </select>

          <select id="cooPartnerSelect" class="uwx-select coo-sub-select" title="Lọc theo Đối tác">
            <option value="">Tất cả Đối tác</option>
          </select>

          <div class="uwx-date-range coo-date-range" id="cooDateRangeBox" title="Khoảng ngày cấp / tải lên C/O">
            <i data-lucide="calendar"></i>
            <input type="date" id="cooDateFrom" class="uwx-date-input" aria-label="Từ ngày">
            <span class="uwx-date-sep">→</span>
            <input type="date" id="cooDateTo" class="uwx-date-input" aria-label="Đến ngày">
          </div>

          <button type="button" class="uwx-preset-chip" data-preset="month">Tháng này</button>
          <button type="button" class="uwx-preset-chip" data-preset="quarter">Quý này</button>
          <button type="button" class="uwx-preset-chip" data-preset="year">Năm nay</button>
        </div>

        <div class="uwx-subbar-right">
          <button type="button" id="cooMissingChip" class="coo-missing-chip" title="Lọc nhanh các lô hàng yêu cầu C/O nhưng chưa tải tệp lên">
            <i data-lucide="alert-circle"></i>
            <span id="cooMissingText">Thiếu C/O (0)</span>
          </button>

          <span id="cooDateMeta" class="coo-date-meta">Toàn bộ thời gian</span>

          <button type="button" id="cooBtnResetFilters" class="uwx-btn uwx-btn-xs" style="display:none;">
            <i data-lucide="rotate-ccw"></i>
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      <!-- 3. FULL-HEIGHT SCROLLABLE TABLE -->
      <div class="uwx-table-scroll" id="cooTableScroll">
        <table class="uwx-table coo-table" id="cooTable">
          <thead id="cooThead"></thead>
          <tbody id="cooTbody">
            <tr>
              <td colspan="10" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">Đang tải danh sách chứng nhận xuất xứ (C/O)...</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 4. QUIET SINGLE-LINE LEDGER SUMMARY BAR -->
      <div class="uwx-ledger-foot" id="cooLedgerFoot"></div>

      <!-- 5. PAGINATION BAR -->
      <div id="cooPaginationBar"></div>
    </div>
  `;

  refreshIcons();
  bindEvents();
  await loadCOData();
}

async function loadCOData() {
  const tbody = document.getElementById('cooTbody');
  try {
    const [shpRes, docRes] = await Promise.all([
      api.get('/api/shipments?pageSize=500'),
      api.get('/api/documents?category=CertificateOfOrigin&pageSize=500')
    ]);
    allShipments = shpRes?.data?.items || shpRes?.data || [];
    allCoDocs = docRes?.data?.items || docRes?.data || [];

    const validKeys = new Set(buildRawRows().map(r => r.key));
    for (const k of Array.from(selectedKeys)) {
      if (!validKeys.has(k)) selectedKeys.delete(k);
    }

    populatePartnerOptions();
    renderAll();
  } catch {
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="10" class="uwx-empty-cell" style="color:var(--amis-red);">Không thể tải dữ liệu C/O. Vui lòng thử lại.</td></tr>`;
    }
  }
}

function buildRawRows() {
  const shpMap = new Map(allShipments.map(s => [String(s.id).toLowerCase(), s]));
  const docsByShipment = new Map();
  const orphanDocs = [];

  for (const doc of allCoDocs) {
    const sid = doc.shipmentId ? String(doc.shipmentId).toLowerCase() : '';
    if (sid && shpMap.has(sid)) {
      if (!docsByShipment.has(sid)) docsByShipment.set(sid, []);
      docsByShipment.get(sid).push(doc);
    } else {
      orphanDocs.push(doc);
    }
  }

  const rows = [];

  for (const [sid, docs] of docsByShipment.entries()) {
    const shp = shpMap.get(sid);
    for (const doc of docs) {
      const meta = parseCoMeta(doc.description);
      const partnerName = shp?.supplierName || shp?.customerName || '';
      const uploadYmd = toLocalYmd(doc.createdAt);
      rows.push({
        key: `doc-${doc.id}`,
        shipment: shp,
        doc,
        meta,
        partnerName,
        shipmentCode: shp?.shipmentCode || '',
        shipmentType: shp?.type || '',
        fileName: doc.originalFileName || doc.fileName || '',
        uploadYmd,
        effectiveYmd: meta.issueYmd || uploadYmd || toLocalYmd(shp?.createdAt),
        status: 'uploaded',
        sortTs: new Date(doc.createdAt || shp?.createdAt || 0).getTime()
      });
    }
  }

  for (const shp of allShipments) {
    const sid = String(shp.id).toLowerCase();
    if (shp.requireCO && !docsByShipment.has(sid)) {
      rows.push({
        key: `missing-${shp.id}`,
        shipment: shp,
        doc: null,
        meta: { form: suggestFormByShipment(shp), coNumber: '', issueDate: '', issueYmd: '', note: '', raw: '' },
        partnerName: shp.supplierName || shp.customerName || '',
        shipmentCode: shp.shipmentCode || '',
        shipmentType: shp.type || '',
        fileName: '',
        uploadYmd: '',
        effectiveYmd: toLocalYmd(shp.expectedDate || shp.createdAt),
        status: 'missing',
        sortTs: new Date(shp.createdAt || 0).getTime()
      });
    }
  }

  for (const doc of orphanDocs) {
    const meta = parseCoMeta(doc.description);
    const uploadYmd = toLocalYmd(doc.createdAt);
    rows.push({
      key: `doc-${doc.id}`,
      shipment: null,
      doc,
      meta,
      partnerName: '',
      shipmentCode: '',
      shipmentType: '',
      fileName: doc.originalFileName || doc.fileName || '',
      uploadYmd,
      effectiveYmd: meta.issueYmd || uploadYmd,
      status: 'uploaded',
      sortTs: new Date(doc.createdAt || 0).getTime()
    });
  }

  return rows;
}

function populatePartnerOptions() {
  const sel = document.getElementById('cooPartnerSelect');
  if (!sel) return;
  const partners = Array.from(new Set(
    buildRawRows().map(r => r.partnerName.trim()).filter(Boolean)
  )).sort((a, b) => a.localeCompare(b, 'vi'));

  sel.innerHTML = `<option value="">Tất cả Đối tác (${partners.length})</option>` +
    partners.map(p => `<option value="${esc(p)}" ${state.partnerFilter === p ? 'selected' : ''}>${esc(p)}</option>`).join('');
}

function getFilteredRows({ skipMissingChip = false } = {}) {
  let list = buildRawRows();

  if (state.flowFilter !== 'ALL') {
    list = list.filter(r => r.shipmentType === state.flowFilter);
  }

  if (state.partnerFilter) {
    list = list.filter(r => r.partnerName.trim() === state.partnerFilter);
  }

  if (state.formFilter !== 'all') {
    list = list.filter(r => r.meta.form.toLowerCase() === state.formFilter.toLowerCase());
  }

  const invalidRange = Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo);
  if (!invalidRange && (state.dateFrom || state.dateTo)) {
    list = list.filter(r => {
      if (!r.effectiveYmd) return false;
      if (state.dateFrom && r.effectiveYmd < state.dateFrom) return false;
      if (state.dateTo && r.effectiveYmd > state.dateTo) return false;
      return true;
    });
  }

  const q = state.keyword.trim().toLowerCase();
  if (q) {
    list = list.filter(r => {
      const hay = [
        r.meta.coNumber,
        r.meta.form,
        r.meta.note,
        r.shipmentCode,
        r.partnerName,
        r.fileName,
        r.doc?.description
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }

  if (!skipMissingChip) {
    if (state.onlyMissing) {
      list = list.filter(r => r.status === 'missing');
    } else if (state.statusFilter !== 'all') {
      list = list.filter(r => r.status === state.statusFilter);
    }
  }

  const dir = state.sortDir === 'asc' ? 1 : -1;
  list.sort((a, b) => {
    if (state.sortCol === 'priority') {
      if (a.status !== b.status) return a.status === 'missing' ? -1 : 1;
      return b.sortTs - a.sortTs;
    }
    if (state.sortCol === 'uploadDate') {
      return ((a.uploadYmd || '').localeCompare(b.uploadYmd || '')) * dir;
    }
    if (state.sortCol === 'issueDate') {
      return ((a.meta.issueYmd || '').localeCompare(b.meta.issueYmd || '')) * dir;
    }
    if (state.sortCol === 'coNumber') {
      const ca = a.meta.coNumber || a.meta.form || '';
      const cb = b.meta.coNumber || b.meta.form || '';
      return ca.localeCompare(cb, 'vi', { numeric: true }) * dir;
    }
    const va = String(a[state.sortCol] || '');
    const vb = String(b[state.sortCol] || '');
    return va.localeCompare(vb, 'vi', { numeric: true }) * dir;
  });

  return list;
}

function renderAll() {
  const baseRows = getFilteredRows({ skipMissingChip: true });
  const rows = getFilteredRows({ skipMissingChip: false });
  const missingCount = baseRows.filter(r => r.status === 'missing').length;

  const missChip = document.getElementById('cooMissingChip');
  const missTxt = document.getElementById('cooMissingText');
  if (missChip && missTxt) {
    missTxt.textContent = `Thiếu C/O (${missingCount})`;
    missChip.classList.toggle('has-missing', missingCount > 0 && !state.onlyMissing);
    missChip.classList.toggle('active', state.onlyMissing);
  }

  const hasDateFilter = Boolean(state.dateFrom || state.dateTo);
  const hasAnyFilter = Boolean(
    hasDateFilter ||
    state.keyword ||
    state.flowFilter !== 'ALL' ||
    state.statusFilter !== 'all' ||
    state.onlyMissing ||
    state.formFilter !== 'all' ||
    state.partnerFilter
  );

  const resetBtn = document.getElementById('cooBtnResetFilters');
  if (resetBtn) resetBtn.style.display = hasAnyFilter ? 'inline-flex' : 'none';

  const metaEl = document.getElementById('cooDateMeta');
  if (metaEl) {
    if (state.dateFrom && state.dateTo && state.dateFrom > state.dateTo) {
      metaEl.classList.add('is-filtered');
      metaEl.style.color = 'var(--amis-red)';
      metaEl.textContent = 'Từ ngày không được lớn hơn Đến ngày!';
    } else {
      metaEl.style.color = '';
      metaEl.classList.toggle('is-filtered', hasDateFilter);
      if (!hasDateFilter) {
        metaEl.textContent = `Tổng ${baseRows.length} hồ sơ C/O`;
      } else {
        const f = state.dateFrom ? state.dateFrom.split('-').reverse().join('/') : '…';
        const t = state.dateTo ? state.dateTo.split('-').reverse().join('/') : '…';
        metaEl.textContent = `${f} → ${t} · ${rows.length} hồ sơ`;
      }
    }
  }

  document.querySelectorAll('.uwx-preset-chip[data-preset]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-preset') === state.preset);
  });

  const quickSortSel = document.getElementById('cooQuickSort');
  if (quickSortSel) {
    const pair = `${state.sortCol}:${state.sortDir}`;
    if (Array.from(quickSortSel.options).some(o => o.value === pair)) {
      quickSortSel.value = pair;
    }
  }

  renderHeader();
  renderTable(rows);
  renderLedgerSummary(rows);
  syncToolbarSelection(rows);
}

function renderHeader() {
  const thead = document.getElementById('cooThead');
  if (!thead) return;
  const visCols = state.cols.filter(c => c.visible);

  thead.innerHTML = `
    <tr>
      <th class="uwx-col-check">
        <input type="checkbox" id="cooCheckAll" title="Chọn tất cả trang này">
      </th>
      ${visCols.map(col => {
        const st = [
          col.width ? `width:${col.width};` : '',
          col.minWidth ? `min-width:${col.minWidth};` : ''
        ].filter(Boolean).join(' ');
        return `
          <th class="${col.sortable ? 'is-sortable' : ''}" data-sort="${col.key}" style="${st}">
            <span class="uwx-th-content">
              <span>${esc(col.label)}</span>
              ${col.sortable ? `<span class="uwx-sort-ind ${state.sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(state.sortCol, state.sortDir, col.key)}</span>` : ''}
            </span>
          </th>
        `;
      }).join('')}
      <th class="uwx-col-actions coo-col-actions">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll('th.is-sortable').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.getAttribute('data-sort');
      if (state.sortCol === col) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else { state.sortCol = col; state.sortDir = col === 'uploadDate' || col === 'issueDate' ? 'desc' : 'asc'; }
      renderAll();
    });
  });
}

function renderTable(rows) {
  const tbody = document.getElementById('cooTbody');
  if (!tbody) return;

  const visCols = state.cols.filter(c => c.visible);
  const sliced = sliceMisaPage(rows, state.page, state.pageSize);
  state.page = sliced.page;

  if (sliced.total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${visCols.length + 2}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="award" style="width:28px;height:28px;opacity:0.45;"></i>
            <span class="uwx-empty-title">Chưa có chứng nhận xuất xứ (C/O) phù hợp</span>
            <span class="uwx-empty-sub">Nhấn "Thêm C/O" để tải lên bản scan C/O hoặc thay đổi điều kiện lọc</span>
          </div>
        </td>
      </tr>
    `;
    refreshIcons();
    renderMisaPagination('cooPaginationBar', {
      total: 0,
      page: 1,
      pageSize: state.pageSize,
      storageKey: 'xnk_co_page_size',
      label: 'hồ sơ C/O',
      scrollTarget: '#cooTableScroll',
      onPageChange: (p) => { state.page = p; renderAll(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderAll(); }
    });
    return;
  }

  const pageItems = sliced.pageItems;

  tbody.innerHTML = pageItems.map(r => {
    const keySafe = esc(r.key);
    const isSel = selectedKeys.has(r.key);
    const shp = r.shipment;
    const doc = r.doc;
    const isLocked = shp?.status === 'Completed';

    const cellsHtml = visCols.map(col => {
      switch (col.key) {
        case 'coNumber': {
          if (r.status === 'missing') {
            return `
              <td>
                <div class="coo-stack">
                  <div class="coo-num-row">
                    <span class="coo-form-badge" title="Mẫu C/O gợi ý theo xuất xứ">${esc(r.meta.form || 'C/O')}</span>
                    <span style="font-size:12px; color:var(--text-muted);">Chưa tải bản scan</span>
                  </div>
                </div>
              </td>
            `;
          }
          return `
            <td>
              <div class="coo-stack">
                <div class="coo-num-row">
                  <button type="button" class="coo-num-btn" data-detail-key="${keySafe}" title="Xem chi tiết &amp; bản scan C/O">
                    ${esc(r.meta.coNumber || r.meta.form || 'Xem C/O')}
                  </button>
                  ${r.meta.coNumber && r.meta.form ? `<span class="coo-form-badge">${esc(r.meta.form)}</span>` : ''}
                </div>
                ${r.meta.note ? `<div class="coo-note-sub" title="${esc(r.meta.note)}">${esc(r.meta.note)}</div>` : ''}
              </div>
            </td>
          `;
        }

        case 'shipmentCode':
          return `
            <td>
              ${shp
                ? `<button type="button" class="coo-ship-pill" data-goto-ship="${esc(shp.id)}" title="Mở hồ sơ lô hàng ${esc(shp.shipmentCode)}">
                     <span>${esc(shp.shipmentCode)}</span>
                     <i data-lucide="arrow-up-right"></i>
                   </button>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;

        case 'partnerName':
          return `<td>${r.partnerName ? `<div class="coo-partner-name" title="${esc(r.partnerName)}">${esc(r.partnerName)}</div>` : '<span class="uwx-muted-dash">—</span>'}</td>`;

        case 'shipmentType':
          if (r.shipmentType === 'Import') return `<td><span class="coo-flow-badge is-import">Nhập khẩu</span></td>`;
          if (r.shipmentType === 'Export') return `<td><span class="coo-flow-badge is-export">Xuất khẩu</span></td>`;
          return `<td><span class="uwx-muted-dash">—</span></td>`;

        case 'fileName':
          if (!doc) {
            return `<td><span style="font-size:12px; color:var(--text-muted);">Chưa đính kèm tệp C/O</span></td>`;
          }
          return `
            <td>
              <div class="coo-stack">
                <button type="button" class="coo-file-btn" data-detail-key="${keySafe}" title="Xem trước / Tải xuống ${esc(r.fileName)}">
                  <i data-lucide="file-check-2"></i>
                  <span class="coo-file-name">${esc(r.fileName)}</span>
                </button>
                <span class="coo-file-size">${formatBytes(doc.fileSize)}</span>
              </div>
            </td>
          `;

        case 'issueDate':
          return `<td><span class="coo-date-txt">${esc(r.meta.issueDate || '—')}</span></td>`;

        case 'uploadDate':
          return `<td><span class="coo-date-txt">${doc?.createdAt ? fmtDate(doc.createdAt) : '—'}</span></td>`;

        case 'status':
          return `
            <td>
              ${r.status === 'uploaded'
                ? `<span class="coo-status is-uploaded">Đã có C/O</span>`
                : `<span class="coo-status is-missing">Thiếu C/O</span>`}
            </td>
          `;

        default:
          return `<td></td>`;
      }
    }).join('');

    const actionsHtml = doc
      ? `
        <div class="uwx-action-group">
          <button type="button" class="uwx-icon-btn" data-detail-key="${keySafe}" title="Xem chi tiết &amp; bản scan C/O">
            <i data-lucide="eye"></i>
          </button>
          <button type="button" class="uwx-icon-btn" data-dl-id="${esc(doc.id)}" data-dl-name="${esc(r.fileName)}" title="Tải xuống tệp C/O">
            <i data-lucide="download"></i>
          </button>
          ${shp ? `
            <button type="button" class="uwx-icon-btn" data-goto-ship="${esc(shp.id)}" title="Mở hồ sơ lô hàng">
              <i data-lucide="external-link"></i>
            </button>
          ` : ''}
          ${!isLocked ? `
            <button type="button" class="uwx-icon-btn is-danger" data-del-id="${esc(doc.id)}" data-del-name="${esc(r.fileName)}" title="Xóa tệp C/O">
              <i data-lucide="trash-2"></i>
            </button>
          ` : ''}
        </div>
      `
      : `
        <div class="uwx-action-group" style="opacity:1;">
          ${!isLocked && shp ? `
            <button type="button" class="coo-upload-cta" data-upload-ship="${esc(shp.id)}" title="Tải lên C/O cho lô ${esc(shp.shipmentCode)}">
              <i data-lucide="upload"></i>
              <span>Tải C/O</span>
            </button>
          ` : '<span class="uwx-muted-dash">—</span>'}
        </div>
      `;

    return `
      <tr data-key="${keySafe}" class="coo-main-row ${isSel ? 'is-selected' : ''} ${r.status === 'missing' ? 'coo-row-missing' : ''}">
        <td class="uwx-col-check">
          <input type="checkbox" class="coo-row-chk" value="${keySafe}" ${isSel ? 'checked' : ''}>
        </td>
        ${cellsHtml}
        <td class="uwx-col-actions coo-col-actions">${actionsHtml}</td>
      </tr>
    `;
  }).join('');

  refreshIcons();

  // CheckAll Sync
  const chkAll = document.getElementById('cooCheckAll');
  const syncChkAll = () => {
    if (!chkAll) return;
    chkAll.checked = pageItems.length > 0 && pageItems.every(r => selectedKeys.has(r.key));
    chkAll.indeterminate = !chkAll.checked && pageItems.some(r => selectedKeys.has(r.key));
  };
  syncChkAll();

  chkAll?.addEventListener('change', (e) => {
    const on = e.target.checked;
    pageItems.forEach(r => {
      if (on) selectedKeys.add(r.key);
      else selectedKeys.delete(r.key);
    });
    tbody.querySelectorAll('tr.coo-main-row').forEach(tr => {
      const k = tr.getAttribute('data-key');
      const sel = selectedKeys.has(k);
      tr.classList.toggle('is-selected', sel);
      const cb = tr.querySelector('.coo-row-chk');
      if (cb) cb.checked = sel;
    });
    syncChkAll();
    syncToolbarSelection(rows);
  });

  tbody.querySelectorAll('.coo-row-chk').forEach(cb => {
    cb.addEventListener('click', e => e.stopPropagation());
    cb.addEventListener('change', () => {
      if (cb.checked) selectedKeys.add(cb.value);
      else selectedKeys.delete(cb.value);
      cb.closest('tr.coo-main-row')?.classList.toggle('is-selected', cb.checked);
      syncChkAll();
      syncToolbarSelection(rows);
    });
  });

  tbody.querySelectorAll('tr.coo-main-row').forEach(tr => {
    tr.addEventListener('click', (e) => {
      if (e.target.closest('button') || e.target.closest('input')) return;
      const k = tr.getAttribute('data-key');
      if (selectedKeys.has(k) && selectedKeys.size === 1) selectedKeys.clear();
      else { selectedKeys.clear(); selectedKeys.add(k); }
      tbody.querySelectorAll('tr.coo-main-row').forEach(rowEl => {
        const rk = rowEl.getAttribute('data-key');
        const on = selectedKeys.has(rk);
        rowEl.classList.toggle('is-selected', on);
        const cb = rowEl.querySelector('.coo-row-chk');
        if (cb) cb.checked = on;
      });
      syncChkAll();
      syncToolbarSelection(rows);
    });

    tr.addEventListener('dblclick', (e) => {
      if (e.target.closest('button') || e.target.closest('input')) return;
      const targetRow = rows.find(x => x.key === tr.getAttribute('data-key'));
      if (!targetRow) return;
      if (targetRow.doc) openCoDetailDrawer(targetRow);
      else if (targetRow.shipment && targetRow.shipment.status !== 'Completed') openCODrawer(targetRow.shipment.id);
    });
  });

  tbody.querySelectorAll('[data-detail-key]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetRow = rows.find(x => x.key === btn.getAttribute('data-detail-key'));
      if (targetRow) openCoDetailDrawer(targetRow);
    });
  });

  tbody.querySelectorAll('[data-dl-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      downloadCoFile(btn.getAttribute('data-dl-id'), btn.getAttribute('data-dl-name'));
    });
  });

  tbody.querySelectorAll('[data-del-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteCoDoc(btn.getAttribute('data-del-id'), btn.getAttribute('data-del-name'));
    });
  });

  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship'));
    });
  });

  tbody.querySelectorAll('[data-upload-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openCODrawer(btn.getAttribute('data-upload-ship'));
    });
  });

  renderMisaPagination('cooPaginationBar', {
    total: sliced.total,
    page: state.page,
    pageSize: state.pageSize,
    storageKey: 'xnk_co_page_size',
    label: 'hồ sơ C/O',
    scrollTarget: '#cooTableScroll',
    onPageChange: (p) => { state.page = p; renderAll(); },
    onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderAll(); }
  });
}

function renderLedgerSummary(rows) {
  const foot = document.getElementById('cooLedgerFoot');
  if (!foot) return;

  const uploaded = rows.filter(r => r.status === 'uploaded').length;
  const missing = rows.filter(r => r.status === 'missing').length;
  const impCnt = rows.filter(r => r.shipmentType === 'Import').length;
  const expCnt = rows.filter(r => r.shipmentType === 'Export').length;

  foot.innerHTML = `
    <div class="uwx-ledger-metrics">
      <span class="uwx-ledger-metric">Tổng hồ sơ hiển thị: <strong>${rows.length}</strong> <span>(${impCnt} Nhập · ${expCnt} Xuất)</span></span>
      <span class="uwx-ledger-metric is-out">Đã có tệp C/O: <strong>${uploaded}</strong></span>
      <span class="uwx-ledger-metric">Đang thiếu C/O: <strong style="color:${missing > 0 ? 'var(--amis-orange)' : 'var(--text-main)'};">${missing}</strong></span>
    </div>
    <div style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp vào dòng để xem trực tiếp bản scan PDF/ảnh C/O</div>
  `;
}

function syncToolbarSelection(rows = []) {
  const count = selectedKeys.size;
  const selectedObjs = rows.filter(r => selectedKeys.has(r.key));
  const downloadable = selectedObjs.filter(r => Boolean(r.doc));
  const deletable = selectedObjs.filter(r => Boolean(r.doc) && r.shipment?.status !== 'Completed');

  const dlBtn = document.getElementById('cooBtnDownload');
  const delBtn = document.getElementById('cooBtnDelete');
  const selChip = document.getElementById('cooSelChip');
  const selTxt = document.getElementById('cooSelText');
  const expTxt = document.getElementById('cooExportText');

  if (dlBtn) dlBtn.disabled = downloadable.length === 0;
  if (delBtn) delBtn.disabled = deletable.length === 0;

  if (selChip && selTxt) {
    selChip.style.display = count > 0 ? 'inline-flex' : 'none';
    selTxt.textContent = `${count} đã chọn`;
  }
  if (expTxt) {
    expTxt.textContent = count > 0 ? `Xuất Excel (${count})` : 'Xuất Excel';
  }
}

// ─── Drawer 1: Chi Tiết & Xem Trước Bản Scan C/O ─────────────────────────────
async function openCoDetailDrawer(row) {
  revokePreviewBlob();
  const doc = row.doc;
  const shp = row.shipment;
  if (!doc) return;

  const fileName = row.fileName || 'CO_Document';
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const isPdf = ext === 'pdf';
  const isImage = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext);

  const titleHtml = `
    <span class="coo-drw-head">
      <span class="coo-drw-badge">${esc(row.meta.form || 'C/O')}</span>
      <span class="coo-drw-title">${esc(row.meta.coNumber || fileName)}</span>
    </span>
  `;

  const content = `
    <div class="coo-drw-root">
      <div class="coo-hero-card">
        <div class="coo-hero-top">
          <div>
            <div class="coo-hero-kicker">Certificate of Origin · Chứng nhận xuất xứ hàng hóa</div>
            <div class="coo-hero-no">${esc(row.meta.coNumber || row.meta.form || fileName)}</div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            ${row.shipmentType === 'Import'
              ? '<span class="coo-flow-badge is-import">Nhập khẩu</span>'
              : row.shipmentType === 'Export'
              ? '<span class="coo-flow-badge is-export">Xuất khẩu</span>'
              : ''}
            <span class="coo-status is-uploaded">Đã có C/O</span>
          </div>
        </div>

        <div class="coo-kv-grid">
          <div class="coo-kv">
            <span class="coo-kv-lbl">Loại mẫu C/O</span>
            <span class="coo-kv-val">${esc(row.meta.form || 'C/O thường')}</span>
          </div>
          <div class="coo-kv">
            <span class="coo-kv-lbl">Ngày cấp C/O</span>
            <span class="coo-kv-val" style="font-family:var(--font-mono);">${esc(row.meta.issueDate || '—')}</span>
          </div>
          <div class="coo-kv">
            <span class="coo-kv-lbl">Lô hàng liên kết</span>
            <span class="coo-kv-val">
              ${shp
                ? `<button type="button" class="coo-ship-pill" id="cooDrwGoShip">
                     <span>${esc(shp.shipmentCode)}</span>
                     <i data-lucide="arrow-up-right"></i>
                   </button>`
                : '—'}
            </span>
          </div>
          <div class="coo-kv">
            <span class="coo-kv-lbl">Đối tác</span>
            <span class="coo-kv-val" title="${esc(row.partnerName)}">${esc(row.partnerName || '—')}</span>
          </div>
          <div class="coo-kv">
            <span class="coo-kv-lbl">Tên tệp đính kèm</span>
            <span class="coo-kv-val" title="${esc(fileName)}">${esc(fileName)}</span>
          </div>
          <div class="coo-kv">
            <span class="coo-kv-lbl">Dung lượng · Tải lên</span>
            <span class="coo-kv-val" style="font-family:var(--font-mono);">${formatBytes(doc.fileSize)} · ${fmtDate(doc.createdAt)}</span>
          </div>
        </div>
        ${row.meta.note ? `<div style="font-size:12px; color:var(--text-secondary); padding-top:8px; border-top:1px dashed var(--border-color);"><strong>Ghi chú:</strong> ${esc(row.meta.note)}</div>` : ''}
      </div>

      <div class="coo-preview-box">
        <div class="coo-preview-head">
          <span>Xem trước chứng từ (${esc(fileName)})</span>
          <span style="font-family:var(--font-mono); font-size:11px; color:var(--text-muted);">${esc(ext.toUpperCase())}</span>
        </div>
        <div class="coo-preview-body" id="cooPreviewStage">
          ${(isPdf || isImage)
            ? `<div class="uwx-empty-box"><div class="spinner"></div><span class="uwx-empty-sub">Đang nạp bản xem trước C/O...</span></div>`
            : `<div class="uwx-empty-box">
                 <i data-lucide="file-spreadsheet" style="width:30px;height:30px;opacity:0.5;"></i>
                 <span class="uwx-empty-title">Định dạng .${esc(ext)} không hỗ trợ xem trực tiếp</span>
                 <span class="uwx-empty-sub">Nhấn "Tải xuống tệp C/O" ở thanh dưới để mở bằng phần mềm chuyên dụng</span>
               </div>`}
        </div>
      </div>
    </div>
  `;

  const footer = `
    <div class="coo-drw-footer">
      <div style="display:flex; gap:8px;">
        <button type="button" class="uwx-btn uwx-btn-primary" id="cooDrwBtnDl">
          <i data-lucide="download"></i>
          <span>Tải xuống tệp C/O</span>
        </button>
        ${shp && shp.status !== 'Completed' ? `
          <button type="button" class="uwx-btn" id="cooDrwBtnAddMore">
            <i data-lucide="upload"></i>
            <span>Tải thêm bản C/O</span>
          </button>
        ` : ''}
      </div>
      <button type="button" class="uwx-btn" onclick="window.closeModal()">Đóng</button>
    </div>
  `;

  openModal(titleHtml, content, footer, { variant: 'drawer', width: '720px', staticBackdrop: false });
  refreshIcons();

  document.getElementById('cooDrwGoShip')?.addEventListener('click', () => {
    closeModal();
    window.appNavigateTo?.('shipment-detail', shp.id);
  });
  document.getElementById('cooDrwBtnDl')?.addEventListener('click', () => downloadCoFile(doc.id, fileName));
  document.getElementById('cooDrwBtnAddMore')?.addEventListener('click', () => {
    closeModal();
    openCODrawer(shp.id);
  });

  if (isPdf || isImage) {
    try {
      const res = await fetch(`${API_BASE}/api/documents/${doc.id}/download`, {
        headers: { Authorization: `Bearer ${getToken()}` }
      });
      if (!res.ok) {
        const missingMsg = res.status === 404 || res.status === 500
          ? 'Tệp C/O vật lý không còn tồn tại trên máy chủ (hoặc đã bị di chuyển). Vui lòng tải lên lại tệp mới.'
          : 'Không thể tải bản xem trước. Vui lòng thử nhấn "Tải xuống tệp C/O".';
        throw new Error(missingMsg);
      }
      const rawBlob = await res.blob();
      const mime = isPdf ? 'application/pdf' : rawBlob.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`;
      const typedBlob = new Blob([rawBlob], { type: mime });
      previewBlobUrl = URL.createObjectURL(typedBlob);

      const stage = document.getElementById('cooPreviewStage');
      if (stage) {
        stage.innerHTML = isPdf
          ? `<iframe src="${previewBlobUrl}" title="${esc(fileName)}"></iframe>`
          : `<img src="${previewBlobUrl}" alt="${esc(fileName)}">`;
      }
    } catch (err) {
      const stage = document.getElementById('cooPreviewStage');
      if (stage) {
        stage.innerHTML = `<div class="uwx-empty-box"><i data-lucide="file-warning" style="width:24px;height:24px;color:var(--amis-orange);"></i><span class="uwx-empty-sub" style="color:var(--text-secondary);max-width:440px;">${esc(err?.message || 'Không thể hiển thị bản xem trước.')}</span></div>`;
        refreshIcons();
      }
    }
  }
}

// ─── Drawer 2: Thêm Mới / Tải Lên C/O (Fixes old [object Object] footer bug!)
export async function openCODrawer(presetShipmentId = null, onSaved = null) {
  if (!allShipments || allShipments.length === 0) {
    try {
      const res = await api.get('/api/shipments?pageSize=500');
      allShipments = res?.data?.items || res?.data || [];
    } catch {}
  }

  const openShipments = allShipments
    .filter(s => {
      if (presetShipmentId && String(s.id).toLowerCase() === String(presetShipmentId).toLowerCase()) return true;
      return s.status !== 'Completed' && s.status !== 'Cancelled';
    })
    .sort((a, b) => {
      if (a.requireCO !== b.requireCO) return a.requireCO ? -1 : 1;
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });

  const presetShp = presetShipmentId
    ? allShipments.find(s => String(s.id).toLowerCase() === String(presetShipmentId).toLowerCase())
    : null;
  const defaultForm = suggestFormByShipment(presetShp);
  const today = new Date().toISOString().slice(0, 10);

  const titleHtml = `
    <span class="coo-drw-head">
      <span class="coo-drw-badge">C/O Origin</span>
      <span class="coo-drw-title">Thêm mới Chứng nhận xuất xứ (C/O)</span>
    </span>
  `;

  const content = `
    <form id="form-co" class="coo-form" autocomplete="off">
      <div class="coo-section">
        <div class="coo-section-head">
          <span class="coo-section-title">
            <i data-lucide="award"></i>
            <span>1. Thông tin C/O &amp; Lô hàng liên kết</span>
          </span>
          <span class="coo-section-sub">Hưởng ưu đãi thuế FTA / Miễn trừ CBPG</span>
        </div>

        <div class="coo-grid-2">
          <div class="coo-field">
            <label class="coo-label is-req">Lô hàng liên kết</label>
            <select id="co-shipment-id" class="coo-select" required ${presetShipmentId ? 'disabled' : ''}>
              <option value="">-- Chọn lô hàng liên kết (${openShipments.length} lô) --</option>
              ${openShipments.map(s => {
                const partner = s.supplierName || s.customerName || '---';
                const tag = s.requireCO ? ' · [Yêu cầu C/O]' : '';
                const sel = presetShipmentId && String(presetShipmentId).toLowerCase() === String(s.id).toLowerCase() ? 'selected' : '';
                return `<option value="${esc(s.id)}" ${sel}>${esc(s.shipmentCode)} — ${esc(partner)}${tag}</option>`;
              }).join('')}
            </select>
          </div>
          <div class="coo-field">
            <label class="coo-label">Loại mẫu Form C/O</label>
            <select id="co-form-type" class="coo-select">
              ${CO_FORMS.map(f => `<option value="${esc(f)}" ${f === defaultForm ? 'selected' : ''}>${esc(f)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="coo-grid-2">
          <div class="coo-field">
            <label class="coo-label">Số tham chiếu C/O (Reference No.)</label>
            <input type="text" id="co-number" class="coo-input coo-input-code" placeholder="VD: E26123456789">
          </div>
          <div class="coo-field">
            <label class="coo-label">Ngày cấp C/O</label>
            <input type="date" id="co-issue-date" class="coo-input" value="${today}">
          </div>
        </div>
      </div>

      <div class="coo-section">
        <div class="coo-section-head">
          <span class="coo-section-title">
            <i data-lucide="upload-cloud"></i>
            <span>2. Tệp Scan C/O &amp; Ghi chú kiểm tra</span>
          </span>
          <span class="coo-section-sub">PDF, ảnh scan, Excel, Word (tối đa 15MB)</span>
        </div>

        <div class="coo-field">
          <label class="coo-label is-req">Chọn tệp chứng từ C/O</label>
          <div class="coo-file-drop">
            <input type="file" id="co-file-input" required accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.doc,.docx">
            <span class="coo-hint">Tự động lưu vào Kho chứng từ và đánh dấu hoàn tất C/O cho lô hàng</span>
          </div>
        </div>

        <div class="coo-field">
          <label class="coo-label">Ghi chú bổ sung</label>
          <input type="text" id="co-note" class="coo-input" placeholder="VD: C/O điện tử e-Form D / Bản gốc đã đối chiếu dấu...">
        </div>
      </div>
    </form>
  `;

  const footer = `
    <div class="coo-drw-footer is-end">
      <button type="button" class="uwx-btn" id="btn-co-cancel">Hủy</button>
      <button type="submit" form="form-co" class="uwx-btn uwx-btn-primary" id="btn-co-save">
        <i data-lucide="check"></i>
        <span>Lưu &amp; Tải lên C/O</span>
      </button>
    </div>
  `;

  openModal(titleHtml, content, footer, { variant: 'drawer', width: '640px', staticBackdrop: true });
  refreshIcons();

  document.getElementById('btn-co-cancel')?.addEventListener('click', closeModal);

  const shpSel = document.getElementById('co-shipment-id');
  const formSel = document.getElementById('co-form-type');
  shpSel?.addEventListener('change', () => {
    const chosen = allShipments.find(s => String(s.id).toLowerCase() === String(shpSel.value).toLowerCase());
    if (chosen && formSel) {
      formSel.value = suggestFormByShipment(chosen);
    }
  });

  document.getElementById('form-co')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const shipmentId = presetShipmentId || shpSel?.value;
    const formType = formSel?.value || 'Form E';
    const coNum = document.getElementById('co-number')?.value.trim();
    const issueDate = document.getElementById('co-issue-date')?.value;
    const note = document.getElementById('co-note')?.value.trim();
    const file = document.getElementById('co-file-input')?.files?.[0];

    if (!shipmentId) {
      toast('Vui lòng chọn lô hàng cần liên kết C/O', 'warning');
      return;
    }
    if (!file) {
      toast('Vui lòng chọn tệp C/O để tải lên', 'warning');
      return;
    }

    const parts = [formType];
    if (coNum) parts.push(`Số C/O: ${coNum}`);
    if (issueDate) parts.push(`Ngày cấp: ${new Date(issueDate).toLocaleDateString('vi-VN')}`);
    if (note) parts.push(note);

    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', 'CertificateOfOrigin');
    fd.append('shipmentId', shipmentId);
    fd.append('entityType', 'CertificateOfOrigin');
    fd.append('description', parts.join(' | '));

    const saveBtn = document.getElementById('btn-co-save');
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.innerHTML = '<span>Đang tải lên...</span>';
    }

    try {
      await api.upload('/api/documents/upload', fd);
      const shp = allShipments.find(s => String(s.id).toLowerCase() === String(shipmentId).toLowerCase());
      if (shp && !shp.requireCO) {
        try { await api.patch(`/api/shipments/${shipmentId}/require-co`, { requireCO: true }); } catch {}
      }
      toast('Đã lưu và tải lên chứng từ C/O thành công!', 'success');
      closeModal();
      if (typeof onSaved === 'function') onSaved();
      else if (document.getElementById('cooTbody')) await loadCOData();
    } catch {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = '<i data-lucide="check"></i><span>Lưu &amp; Tải lên C/O</span>';
        refreshIcons();
      }
    }
  });
}

// ─── Download, Delete & Excel Export ──────────────────────────────────────────
async function downloadCoFile(docId, fileName) {
  try {
    const res = await fetch(`${API_BASE}/api/documents/${docId}/download`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    if (!res.ok) {
      throw new Error(res.status === 404 || res.status === 500
        ? 'Tệp vật lý không tồn tại trên máy chủ — vui lòng tải lên lại tệp C/O'
        : 'Không thể tải tệp C/O');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'CO_Document.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast('Đã tải xuống tệp C/O thành công!', 'success');
  } catch (err) {
    toast(`Lỗi khi tải tệp: ${err.message}`, 'error');
  }
}

async function deleteCoDoc(docId, fileName) {
  const ok = await showConfirm({
    title: 'Xóa Chứng nhận xuất xứ (C/O)',
    message: 'Bạn có chắc chắn muốn xóa tệp C/O này không? Hành động này không thể hoàn tác.',
    highlight: fileName,
    type: 'danger',
    confirmText: 'Xóa tệp C/O',
    cancelText: 'Hủy'
  });
  if (!ok) return;

  try {
    await api.delete(`/api/documents/${docId}`);
    toast('Đã xóa tệp chứng từ C/O!', 'success');
    await loadCOData();
  } catch {}
}

function exportCoToExcel() {
  const rows = getFilteredRows();
  const target = selectedKeys.size > 0
    ? rows.filter(r => selectedKeys.has(r.key))
    : rows;

  if (!target.length) {
    toast('Không có dữ liệu C/O để xuất!', 'warning');
    return;
  }

  const headers = [
    "STT",
    "Mẫu Form C/O",
    "Số C/O",
    "Mã Lô Hàng",
    "Đối Tác",
    "Loại Hình XNK",
    "Tên Tệp Đính Kèm",
    "Ngày Cấp",
    "Ngày Tải Lên",
    "Trạng Thái",
    "Ghi Chú"
  ];

  const dataRows = target.map((r, idx) => [
    idx + 1,
    r.meta.form || '',
    r.meta.coNumber || '',
    r.shipmentCode || '',
    r.partnerName || '',
    r.shipmentType === 'Import' ? 'Nhập khẩu' : r.shipmentType === 'Export' ? 'Xuất khẩu' : '',
    r.fileName || '',
    r.meta.issueDate || '',
    r.doc?.createdAt ? fmtDate(r.doc.createdAt) : '',
    r.status === 'uploaded' ? 'Đã có C/O' : 'Thiếu C/O',
    r.meta.note || ''
  ]);

  const dateStamp = new Date().toISOString().slice(0, 10);

  if (typeof window.XLSX !== 'undefined') {
    const wb = window.XLSX.utils.book_new();
    const ws = window.XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
    ws['!cols'] = [
      { wch: 6 }, { wch: 15 }, { wch: 20 }, { wch: 18 }, { wch: 28 },
      { wch: 13 }, { wch: 30 }, { wch: 13 }, { wch: 13 }, { wch: 14 }, { wch: 28 }
    ];
    window.XLSX.utils.book_append_sheet(wb, ws, 'Chung_Nhan_Xuat_Xu_CO');
    window.XLSX.writeFile(wb, `Danh_Sach_CO_${dateStamp}.xlsx`);
    toast(`Đã xuất ${target.length} hồ sơ C/O ra Excel (.xlsx)!`, 'success');
    return;
  }

  const csvContent = "\uFEFF" + [
    headers.map(h => `"${h.replace(/"/g, '""')}"`).join(","),
    ...dataRows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(","))
  ].join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Danh_Sach_CO_${dateStamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast(`Đã xuất ${target.length} hồ sơ C/O ra CSV!`, 'success');
}

// ─── Event Wiring ─────────────────────────────────────────────────────────────
function bindEvents() {
  document.getElementById('cooBtnAdd')?.addEventListener('click', () => openCODrawer(null));
  document.getElementById('cooBtnRefresh')?.addEventListener('click', async () => {
    await loadCOData();
    toast('Đã làm mới danh sách chứng nhận xuất xứ (C/O)', 'success');
  });
  document.getElementById('cooBtnExportExcel')?.addEventListener('click', exportCoToExcel);

  document.getElementById('cooBtnClearSel')?.addEventListener('click', () => {
    selectedKeys.clear();
    renderAll();
  });

  document.getElementById('cooBtnDownload')?.addEventListener('click', async () => {
    const rows = getFilteredRows().filter(r => selectedKeys.has(r.key) && r.doc);
    for (const r of rows) {
      await downloadCoFile(r.doc.id, r.fileName);
    }
  });

  document.getElementById('cooBtnDelete')?.addEventListener('click', async () => {
    const rows = getFilteredRows().filter(r => selectedKeys.has(r.key) && r.doc && r.shipment?.status !== 'Completed');
    if (rows.length === 1) {
      await deleteCoDoc(rows[0].doc.id, rows[0].fileName);
    } else if (rows.length > 1) {
      const ok = await showConfirm({
        title: 'Xóa nhiều tệp C/O',
        message: `Bạn có chắc chắn muốn xóa ${rows.length} tệp C/O đã chọn không?`,
        type: 'danger',
        confirmText: `Xóa ${rows.length} tệp`,
        cancelText: 'Hủy'
      });
      if (!ok) return;
      try {
        for (const r of rows) {
          await api.delete(`/api/documents/${r.doc.id}`);
        }
        toast(`Đã xóa ${rows.length} tệp C/O!`, 'success');
        selectedKeys.clear();
        await loadCOData();
      } catch {}
    }
  });

  document.querySelectorAll('#cooFlowSeg .uwx-seg-item').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#cooFlowSeg .uwx-seg-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.flowFilter = btn.getAttribute('data-flow') || 'ALL';
      state.page = 1;
      renderAll();
    });
  });

  document.getElementById('cooQuickSort')?.addEventListener('change', (e) => {
    const [col, dir] = String(e.target.value || 'priority:desc').split(':');
    state.sortCol = col;
    state.sortDir = dir || 'desc';
    state.page = 1;
    renderAll();
  });

  const searchInp = document.getElementById('cooSearchInput');
  const clearBtn = document.getElementById('cooBtnClearSearch');
  let timer;
  searchInp?.addEventListener('input', () => {
    const val = searchInp.value;
    clearBtn?.classList.toggle('visible', val.trim().length > 0);
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.keyword = val;
      state.page = 1;
      renderAll();
    }, 120);
  });

  clearBtn?.addEventListener('click', () => {
    if (searchInp) {
      searchInp.value = '';
      searchInp.focus();
    }
    clearBtn.classList.remove('visible');
    state.keyword = '';
    state.page = 1;
    renderAll();
  });

  document.getElementById('cooStatusSelect')?.addEventListener('change', (e) => {
    state.statusFilter = e.target.value;
    if (state.statusFilter !== 'all') state.onlyMissing = false;
    state.page = 1;
    renderAll();
  });

  document.getElementById('cooFormSelect')?.addEventListener('change', (e) => {
    state.formFilter = e.target.value;
    state.page = 1;
    renderAll();
  });

  document.getElementById('cooPartnerSelect')?.addEventListener('change', (e) => {
    state.partnerFilter = e.target.value;
    state.page = 1;
    renderAll();
  });

  document.getElementById('cooMissingChip')?.addEventListener('click', () => {
    state.onlyMissing = !state.onlyMissing;
    if (state.onlyMissing) {
      state.statusFilter = 'all';
      if (document.getElementById('cooStatusSelect')) document.getElementById('cooStatusSelect').value = 'all';
    }
    state.page = 1;
    renderAll();
  });

  const fromEl = document.getElementById('cooDateFrom');
  const toEl = document.getElementById('cooDateTo');
  const rangeBox = document.getElementById('cooDateRangeBox');

  const onDateChange = () => {
    state.dateFrom = fromEl?.value || '';
    state.dateTo = toEl?.value || '';
    state.preset = '';
    const invalid = Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo);
    rangeBox?.classList.toggle('is-invalid', invalid);
    state.page = 1;
    renderAll();
  };
  fromEl?.addEventListener('change', onDateChange);
  toEl?.addEventListener('change', onDateChange);

  document.querySelectorAll('.uwx-preset-chip[data-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.getAttribute('data-preset');
      if (state.preset === p) {
        state.preset = '';
        state.dateFrom = '';
        state.dateTo = '';
        if (fromEl) fromEl.value = '';
        if (toEl) toEl.value = '';
        rangeBox?.classList.remove('is-invalid');
        state.page = 1;
        renderAll();
        return;
      }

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

      if (fromEl) fromEl.value = state.dateFrom;
      if (toEl) toEl.value = state.dateTo;
      rangeBox?.classList.remove('is-invalid');
      state.page = 1;
      renderAll();
    });
  });

  document.getElementById('cooBtnResetFilters')?.addEventListener('click', () => {
    Object.assign(state, {
      keyword: '',
      flowFilter: 'ALL',
      statusFilter: 'all',
      onlyMissing: false,
      formFilter: 'all',
      partnerFilter: '',
      dateFrom: '',
      dateTo: '',
      preset: '',
      page: 1
    });
    if (searchInp) searchInp.value = '';
    clearBtn?.classList.remove('visible');
    if (document.getElementById('cooStatusSelect')) document.getElementById('cooStatusSelect').value = 'all';
    if (document.getElementById('cooFormSelect')) document.getElementById('cooFormSelect').value = 'all';
    if (document.getElementById('cooPartnerSelect')) document.getElementById('cooPartnerSelect').value = '';
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';
    rangeBox?.classList.remove('is-invalid');
    document.querySelectorAll('#cooFlowSeg .uwx-seg-item').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-flow') === 'ALL');
    });
    renderAll();
  });

  // Column Picker Popover
  const colBtn = document.getElementById('cooBtnCols');
  const colPop = document.getElementById('cooColPopover');
  const colList = document.getElementById('cooColList');

  const renderColCheckboxes = () => {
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
    renderColCheckboxes();
    colPop?.classList.toggle('open');
  });

  colPop?.addEventListener('click', e => e.stopPropagation());

  document.getElementById('cooBtnApplyCols')?.addEventListener('click', () => {
    const checked = Array.from(colList.querySelectorAll('input[type="checkbox"]:checked')).map(i => i.value);
    if (checked.length < MIN_VISIBLE_COLS) {
      toast(`Cần hiển thị tối thiểu ${MIN_VISIBLE_COLS} cột`, 'warning');
      return;
    }
    state.cols.forEach(c => { c.visible = checked.includes(c.key); });
    saveCols(state.cols);
    colPop?.classList.remove('open');
    renderAll();
  });

  document.getElementById('cooBtnResetCols')?.addEventListener('click', () => {
    state.cols = DEFAULT_COLUMNS.map(c => ({ ...c }));
    saveCols(state.cols);
    colPop?.classList.remove('open');
    renderAll();
  });

  const onOutside = (e) => {
    if (colPop?.classList.contains('open') && !e.target.closest('#cooColWrap')) {
      colPop.classList.remove('open');
    }
  };
  document.addEventListener('click', onOutside);
  docCleanupFn = () => {
    document.removeEventListener('click', onOutside);
    revokePreviewBlob();
  };
}

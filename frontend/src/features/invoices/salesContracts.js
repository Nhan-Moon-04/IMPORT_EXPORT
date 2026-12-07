/**
 * IMEX N — Hợp Đồng Mua Bán Ngoại Thương / Sales Contracts (/sales-contracts)
 * Dedicated modular workspace built on Canonical Master Data Workspace (.uwx-*) & sales-contracts.css (.sct-*).
 * Decoupled from invoices.js while preserving 100% API contracts & 1-Contract-per-Shipment rules.
 */
import { api, toast, showConfirm, openModal, closeModal, API_BASE, getToken } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';

const MIN_VISIBLE_COLS = 4;
const COL_STORAGE_KEY = 'xnk_sales_contracts_cols_v1';

const DEFAULT_COLUMNS = [
  { key: 'invoiceNumber', label: 'Số hợp đồng',       visible: true,  sortable: true,  width: '165px' },
  { key: 'invoiceDate',   label: 'Ngày ký',           visible: true,  sortable: true,  width: '112px' },
  { key: 'shipmentType',  label: 'Loại hình',         visible: true,  sortable: true,  width: '125px' },
  { key: 'shipmentCode',  label: 'Mã lô hàng',        visible: true,  sortable: true,  width: '155px' },
  { key: 'partnerName',   label: 'Đối tác ký kết',    visible: true,  sortable: true,  minWidth: '220px' },
  { key: 'currency',      label: 'Tiền tệ',           visible: true,  sortable: true,  width: '86px', center: true },
  { key: 'paymentTerms',  label: 'Điều kiện TT',      visible: false, sortable: true,  width: '135px' },
  { key: 'totalValue',    label: 'Tổng giá trị HĐ',   visible: true,  sortable: true,  width: '155px', right: true },
  { key: 'status',        label: 'Trạng thái',        visible: true,  sortable: true,  width: '126px' },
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
    return { cls: 'is-paid', label: status === 'Paid' ? 'Đã tất toán' : status === 'Completed' ? 'Hoàn thành' : status };
  }
  if (s.includes('partial')) {
    return { cls: 'is-partial', label: status === 'PartiallyPaid' ? 'TT một phần' : status };
  }
  if (s.includes('overdue') || s.includes('late')) {
    return { cls: 'is-overdue', label: 'Quá hạn' };
  }
  if (s.includes('cancel')) {
    return { cls: 'is-cancel', label: 'Đã hủy' };
  }
  if (s === 'pending' || s === 'draft' || s === 'unpaid') {
    return { cls: 'is-pending', label: s === 'draft' ? 'Bản nháp' : 'Đang hiệu lực' };
  }
  return { cls: 'is-pending', label: status };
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
let allContracts = [];
let selectedIds = new Set();
let docCleanupFn = null;

const state = {
  keyword: '',
  flowFilter: 'ALL',      // 'ALL' | 'Import' | 'Export'
  partnerFilter: '',
  statusFilter: '',
  dateFrom: '',
  dateTo: '',
  preset: '',             // '' | 'month' | 'quarter' | 'year'
  sortCol: 'invoiceDate',
  sortDir: 'desc',
  page: 1,
  pageSize: getMisaPageSize('xnk_sales_contracts_page_size', 20),
  cols: loadSavedCols()
};

export async function renderSalesContracts(container) {
  if (typeof docCleanupFn === 'function') {
    docCleanupFn();
    docCleanupFn = null;
  }

  selectedIds.clear();
  Object.assign(state, {
    keyword: '',
    flowFilter: 'ALL',
    partnerFilter: '',
    statusFilter: '',
    dateFrom: '',
    dateTo: '',
    preset: '',
    sortCol: 'invoiceDate',
    sortDir: 'desc',
    page: 1,
    cols: loadSavedCols()
  });

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- 1. PRIMARY COMMAND & FILTER BAR -->
      <div class="uwx-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="sctBtnAdd" class="uwx-btn uwx-btn-primary">
            <i data-lucide="plus"></i>
            <span>Lập hợp đồng</span>
          </button>

          <span id="sctSelChip" class="uwx-sel-chip" style="display:none;">
            <span id="sctSelText">1 đã chọn</span>
            <button type="button" id="sctBtnClearSel" title="Bỏ chọn">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </span>

          <button type="button" id="sctBtnDelete" class="uwx-btn uwx-btn-danger" disabled title="Xóa hợp đồng đang chọn">
            <i data-lucide="trash-2"></i>
            <span>Xóa</span>
          </button>

          <span class="sct-tb-sep" aria-hidden="true"></span>

          <div class="uwx-seg" id="sctFlowSeg" role="group" aria-label="Lọc loại hình XNK">
            <button type="button" class="uwx-seg-item active" data-flow="ALL">Tất cả</button>
            <button type="button" class="uwx-seg-item" data-flow="Import">HĐ Nhập khẩu</button>
            <button type="button" class="uwx-seg-item" data-flow="Export">HĐ Xuất khẩu</button>
          </div>
        </div>

        <div class="uwx-tb-right">
          <select id="sctQuickSort" class="uwx-select" title="Sắp xếp danh sách hợp đồng">
            <option value="invoiceDate:desc">Ngày ký mới nhất</option>
            <option value="invoiceDate:asc">Ngày ký cũ nhất</option>
            <option value="totalValue:desc">Giá trị cao → thấp</option>
            <option value="invoiceNumber:asc">Số hợp đồng A → Z</option>
          </select>

          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="sctSearchInput" placeholder="Tìm số HĐ, mã lô hàng, đối tác..." autocomplete="off">
            <button type="button" id="sctBtnClearSearch" class="uwx-search-clear" title="Xóa từ khóa">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <button type="button" id="sctBtnExportExcel" class="uwx-btn" title="Xuất danh sách hợp đồng ra Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span id="sctExportText">Xuất Excel</span>
          </button>

          <button type="button" id="sctBtnRefresh" class="uwx-btn uwx-btn-icon" title="Làm mới dữ liệu">
            <i data-lucide="refresh-cw"></i>
          </button>

          <div class="uwx-col-wrap" id="sctColWrap">
            <button type="button" id="sctBtnCols" class="uwx-btn uwx-btn-icon" title="Tùy chỉnh cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS} cột)">
              <i data-lucide="sliders-horizontal"></i>
            </button>
            <div class="uwx-col-popover" id="sctColPopover">
              <div class="uwx-col-head">Cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS})</div>
              <div class="uwx-col-list" id="sctColList"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="sctBtnResetCols">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="sctBtnApplyCols">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. SECONDARY PARTNER, STATUS & DATE RANGE SUBBAR -->
      <div class="uwx-subbar">
        <div class="uwx-subbar-left">
          <select id="sctPartnerSelect" class="uwx-select sct-sub-select" title="Lọc theo Đối tác ký kết">
            <option value="">Tất cả Đối tác</option>
          </select>

          <select id="sctStatusSelect" class="uwx-select sct-sub-select" title="Lọc theo Trạng thái">
            <option value="">Mọi trạng thái</option>
          </select>

          <div class="uwx-date-range sct-date-range" id="sctDateRangeBox" title="Khoảng ngày ký hợp đồng">
            <i data-lucide="calendar"></i>
            <input type="date" id="sctDateFrom" class="uwx-date-input" aria-label="Từ ngày">
            <span class="uwx-date-sep">→</span>
            <input type="date" id="sctDateTo" class="uwx-date-input" aria-label="Đến ngày">
          </div>

          <button type="button" class="uwx-preset-chip" data-preset="month">Tháng này</button>
          <button type="button" class="uwx-preset-chip" data-preset="quarter">Quý này</button>
          <button type="button" class="uwx-preset-chip" data-preset="year">Năm nay</button>
        </div>

        <div class="uwx-subbar-right">
          <span id="sctDateMeta" class="sct-date-meta">Toàn bộ thời gian</span>
          <button type="button" id="sctBtnResetFilters" class="uwx-btn uwx-btn-xs" style="display:none;">
            <i data-lucide="rotate-ccw"></i>
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      <!-- 3. FULL-HEIGHT SCROLLABLE TABLE -->
      <div class="uwx-table-scroll" id="sctTableScroll">
        <table class="uwx-table sct-table" id="sctTable">
          <thead id="sctThead"></thead>
          <tbody id="sctTbody">
            <tr>
              <td colspan="11" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">Đang tải danh sách hợp đồng ngoại thương...</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 4. QUIET SINGLE-LINE LEDGER FOOTER -->
      <div class="uwx-ledger-foot" id="sctLedgerFoot"></div>

      <!-- 5. PAGINATION BAR -->
      <div id="sctPaginationBar"></div>
    </div>
  `;

  refreshIcons();
  bindEvents();
  await loadContracts();
}

async function loadContracts() {
  const tbody = document.getElementById('sctTbody');
  try {
    const res = await api.get('/api/invoices');
    const raw = res?.data?.items || res?.data || [];
    allContracts = raw.filter(d => d.type === 'SalesContract');

    for (const id of Array.from(selectedIds)) {
      if (!allContracts.some(c => c.id === id)) selectedIds.delete(id);
    }

    populatePartnerAndStatusOptions();
    renderAll();
  } catch (err) {
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="11" class="uwx-empty-cell" style="color:var(--amis-red);">Lỗi tải danh sách hợp đồng: ${esc(err.message)}</td></tr>`;
    }
  }
}

function populatePartnerAndStatusOptions() {
  const partSel = document.getElementById('sctPartnerSelect');
  if (partSel) {
    const partners = Array.from(new Set(
      allContracts.map(c => (c.partnerName || '').trim()).filter(Boolean)
    )).sort((a, b) => a.localeCompare(b, 'vi'));
    partSel.innerHTML = `<option value="">Tất cả Đối tác (${partners.length})</option>` +
      partners.map(p => `<option value="${esc(p)}" ${state.partnerFilter === p ? 'selected' : ''}>${esc(p)}</option>`).join('');
  }

  const stSel = document.getElementById('sctStatusSelect');
  if (stSel) {
    const statuses = Array.from(new Set(
      allContracts.map(c => String(c.status || '').trim()).filter(Boolean)
    ));
    stSel.innerHTML = `<option value="">Mọi trạng thái</option>` +
      statuses.map(st => `<option value="${esc(st)}" ${state.statusFilter === st ? 'selected' : ''}>${esc(getStatusInfo(st).label)}</option>`).join('');
  }
}

function getFilteredContracts() {
  let list = [...allContracts];

  if (state.flowFilter !== 'ALL') {
    list = list.filter(c => c.shipmentType === state.flowFilter);
  }

  if (state.partnerFilter) {
    list = list.filter(c => (c.partnerName || '').trim() === state.partnerFilter);
  }

  if (state.statusFilter) {
    list = list.filter(c => String(c.status || '').trim() === state.statusFilter);
  }

  const invalidRange = Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo);
  if (!invalidRange && (state.dateFrom || state.dateTo)) {
    list = list.filter(c => {
      const ymd = toLocalYmd(c.invoiceDate);
      if (!ymd) return false;
      if (state.dateFrom && ymd < state.dateFrom) return false;
      if (state.dateTo && ymd > state.dateTo) return false;
      return true;
    });
  }

  const q = state.keyword.trim().toLowerCase();
  if (q) {
    list = list.filter(c => {
      const hay = [
        c.invoiceNumber,
        c.shipmentCode,
        c.partnerName,
        c.paymentTerms,
        c.currency,
        c.status,
        String(c.totalValue || '')
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }

  if (state.sortCol) {
    const dir = state.sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (state.sortCol === 'invoiceDate') {
        const da = a.invoiceDate ? new Date(a.invoiceDate).getTime() : 0;
        const db = b.invoiceDate ? new Date(b.invoiceDate).getTime() : 0;
        return (da - db) * dir;
      }
      if (state.sortCol === 'totalValue') {
        return (Number(a.totalValue || 0) - Number(b.totalValue || 0)) * dir;
      }
      const va = String(a[state.sortCol] || '');
      const vb = String(b[state.sortCol] || '');
      return va.localeCompare(vb, 'vi', { numeric: true }) * dir;
    });
  }

  return list;
}

function renderAll() {
  const items = getFilteredContracts();

  const hasDateFilter = Boolean(state.dateFrom || state.dateTo);
  const hasAnyFilter = Boolean(
    hasDateFilter ||
    state.keyword ||
    state.flowFilter !== 'ALL' ||
    state.partnerFilter ||
    state.statusFilter
  );

  const resetBtn = document.getElementById('sctBtnResetFilters');
  if (resetBtn) resetBtn.style.display = hasAnyFilter ? 'inline-flex' : 'none';

  const metaEl = document.getElementById('sctDateMeta');
  if (metaEl) {
    if (state.dateFrom && state.dateTo && state.dateFrom > state.dateTo) {
      metaEl.classList.add('is-filtered');
      metaEl.style.color = 'var(--amis-red)';
      metaEl.textContent = 'Từ ngày không được lớn hơn Đến ngày!';
    } else {
      metaEl.style.color = '';
      metaEl.classList.toggle('is-filtered', hasDateFilter);
      if (!hasDateFilter) {
        metaEl.textContent = `Tổng ${allContracts.length} hợp đồng`;
      } else {
        const f = state.dateFrom ? state.dateFrom.split('-').reverse().join('/') : '…';
        const t = state.dateTo ? state.dateTo.split('-').reverse().join('/') : '…';
        metaEl.textContent = `${f} → ${t} · ${items.length} hợp đồng`;
      }
    }
  }

  document.querySelectorAll('.uwx-preset-chip[data-preset]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-preset') === state.preset);
  });

  const quickSortSel = document.getElementById('sctQuickSort');
  if (quickSortSel) {
    const pair = `${state.sortCol}:${state.sortDir}`;
    if (Array.from(quickSortSel.options).some(o => o.value === pair)) {
      quickSortSel.value = pair;
    }
  }

  renderHeader();
  renderTable(items);
  renderLedgerSummary(items);
  syncToolbarSelection();
}

function renderHeader() {
  const thead = document.getElementById('sctThead');
  if (!thead) return;
  const visCols = state.cols.filter(c => c.visible);

  thead.innerHTML = `
    <tr>
      <th class="uwx-col-check">
        <input type="checkbox" id="sctCheckAll" title="Chọn tất cả trang này">
      </th>
      ${visCols.map(col => {
        const st = [
          col.width ? `width:${col.width};` : '',
          col.minWidth ? `min-width:${col.minWidth};` : '',
          col.center ? 'text-align:center;' : ''
        ].filter(Boolean).join(' ');
        return `
          <th class="${col.sortable ? 'is-sortable' : ''} ${col.right ? 'uwx-th-right' : ''}" data-sort="${col.key}" style="${st}">
            <span class="uwx-th-content" ${col.center ? 'style="justify-content:center;width:100%;"' : ''}>
              <span>${esc(col.label)}</span>
              ${col.sortable ? `<span class="uwx-sort-ind ${state.sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(state.sortCol, state.sortDir, col.key)}</span>` : ''}
            </span>
          </th>
        `;
      }).join('')}
      <th class="uwx-col-actions sct-col-actions">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll('th.is-sortable').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.getAttribute('data-sort');
      if (state.sortCol === col) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else { state.sortCol = col; state.sortDir = col === 'totalValue' || col === 'invoiceDate' ? 'desc' : 'asc'; }
      renderAll();
    });
  });
}

function renderTable(items) {
  const tbody = document.getElementById('sctTbody');
  if (!tbody) return;

  const visCols = state.cols.filter(c => c.visible);
  const sliced = sliceMisaPage(items, state.page, state.pageSize);
  state.page = sliced.page;

  if (sliced.total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${visCols.length + 2}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="file-signature" style="width:28px;height:28px;opacity:0.45;"></i>
            <span class="uwx-empty-title">Không tìm thấy hợp đồng phù hợp</span>
            <span class="uwx-empty-sub">Nhấn "Lập hợp đồng" hoặc điều chỉnh điều kiện lọc</span>
          </div>
        </td>
      </tr>
    `;
    refreshIcons();
    renderMisaPagination('sctPaginationBar', {
      total: 0,
      page: 1,
      pageSize: state.pageSize,
      storageKey: 'xnk_sales_contracts_page_size',
      label: 'hợp đồng',
      scrollTarget: '#sctTableScroll',
      onPageChange: (p) => { state.page = p; renderAll(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderAll(); }
    });
    return;
  }

  const pageItems = sliced.pageItems;

  tbody.innerHTML = pageItems.map(c => {
    const idSafe = esc(c.id);
    const isSel = selectedIds.has(c.id);
    const curr = String(c.currency || 'USD').toUpperCase();
    const stInfo = getStatusInfo(c.status);

    const cellsHtml = visCols.map(col => {
      switch (col.key) {
        case 'invoiceNumber':
          return `
            <td>
              <button type="button" class="sct-num-btn" data-detail="${idSafe}" title="Xem chi tiết Hợp đồng ${esc(c.invoiceNumber || '')}">
                ${esc(c.invoiceNumber || '—')}
              </button>
            </td>
          `;
        case 'invoiceDate':
          return `<td><span class="sct-date-txt">${fmtDate(c.invoiceDate)}</span></td>`;
        case 'shipmentType':
          if (c.shipmentType === 'Import') {
            return `<td><span class="sct-flow-badge is-import">HĐ Nhập khẩu</span></td>`;
          }
          if (c.shipmentType === 'Export') {
            return `<td><span class="sct-flow-badge is-export">HĐ Xuất khẩu</span></td>`;
          }
          return `<td><span class="uwx-muted-dash">—</span></td>`;
        case 'shipmentCode':
          return `
            <td>
              ${c.shipmentCode && c.shipmentId
                ? `<button type="button" class="sct-ship-pill" data-goto-ship="${esc(c.shipmentId)}" title="Mở hồ sơ lô hàng ${esc(c.shipmentCode)}">
                     <span>${esc(c.shipmentCode)}</span>
                     <i data-lucide="arrow-up-right"></i>
                   </button>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;
        case 'partnerName':
          return `<td><div class="sct-partner-name" title="${esc(c.partnerName || '')}">${esc(c.partnerName || '—')}</div></td>`;
        case 'currency':
          return `<td style="text-align:center;"><span class="sct-curr-tag">${esc(curr)}</span></td>`;
        case 'paymentTerms':
          return `<td>${c.paymentTerms ? `<span style="font-size:12px;color:var(--text-secondary);">${esc(c.paymentTerms)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'totalValue':
          return `<td class="uwx-num-cell"><span class="sct-money ${curr === 'USD' ? 'is-usd' : ''}">${fmtMoney(c.totalValue, curr, 2)}</span></td>`;
        case 'status':
          return `<td><span class="sct-status ${stInfo.cls}">${esc(stInfo.label)}</span></td>`;
        default:
          return `<td></td>`;
      }
    }).join('');

    return `
      <tr data-id="${idSafe}" class="sct-main-row ${isSel ? 'is-selected' : ''}">
        <td class="uwx-col-check">
          <input type="checkbox" class="sct-row-chk" value="${idSafe}" ${isSel ? 'checked' : ''}>
        </td>
        ${cellsHtml}
        <td class="uwx-col-actions sct-col-actions">
          <div class="uwx-action-group">
            <button type="button" class="uwx-icon-btn" data-detail="${idSafe}" title="Xem chi tiết hợp đồng">
              <i data-lucide="eye"></i>
            </button>
            <button type="button" class="uwx-icon-btn" data-print="${idSafe}" title="In hợp đồng (A4)">
              <i data-lucide="printer"></i>
            </button>
            <button type="button" class="uwx-icon-btn" data-download="${idSafe}" title="Tải file hợp đồng đính kèm">
              <i data-lucide="download"></i>
            </button>
            <button type="button" class="uwx-icon-btn is-danger" data-del="${idSafe}" data-num="${esc(c.invoiceNumber || '')}" title="Xóa hợp đồng">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  refreshIcons();

  // CheckAll Sync
  const chkAll = document.getElementById('sctCheckAll');
  const syncChkAll = () => {
    if (!chkAll) return;
    chkAll.checked = pageItems.length > 0 && pageItems.every(c => selectedIds.has(c.id));
    chkAll.indeterminate = !chkAll.checked && pageItems.some(c => selectedIds.has(c.id));
  };
  syncChkAll();

  chkAll?.addEventListener('change', (e) => {
    const on = e.target.checked;
    pageItems.forEach(c => {
      if (on) selectedIds.add(c.id);
      else selectedIds.delete(c.id);
    });
    tbody.querySelectorAll('tr.sct-main-row').forEach(tr => {
      const id = tr.getAttribute('data-id');
      const sel = selectedIds.has(id);
      tr.classList.toggle('is-selected', sel);
      const cb = tr.querySelector('.sct-row-chk');
      if (cb) cb.checked = sel;
    });
    syncChkAll();
    syncToolbarSelection();
  });

  tbody.querySelectorAll('.sct-row-chk').forEach(cb => {
    cb.addEventListener('click', e => e.stopPropagation());
    cb.addEventListener('change', () => {
      if (cb.checked) selectedIds.add(cb.value);
      else selectedIds.delete(cb.value);
      cb.closest('tr.sct-main-row')?.classList.toggle('is-selected', cb.checked);
      syncChkAll();
      syncToolbarSelection();
    });
  });

  tbody.querySelectorAll('tr.sct-main-row').forEach(tr => {
    tr.addEventListener('click', (e) => {
      if (e.target.closest('button') || e.target.closest('input')) return;
      const id = tr.getAttribute('data-id');
      if (selectedIds.has(id) && selectedIds.size === 1) selectedIds.clear();
      else { selectedIds.clear(); selectedIds.add(id); }
      tbody.querySelectorAll('tr.sct-main-row').forEach(r => {
        const rid = r.getAttribute('data-id');
        const on = selectedIds.has(rid);
        r.classList.toggle('is-selected', on);
        const cb = r.querySelector('.sct-row-chk');
        if (cb) cb.checked = on;
      });
      syncChkAll();
      syncToolbarSelection();
    });

    tr.addEventListener('dblclick', (e) => {
      if (e.target.closest('button') || e.target.closest('input')) return;
      openContractDetailDrawer(tr.getAttribute('data-id'));
    });
  });

  tbody.querySelectorAll('[data-detail]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openContractDetailDrawer(btn.getAttribute('data-detail'));
    });
  });

  tbody.querySelectorAll('[data-print]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      printContractById(btn.getAttribute('data-print'));
    });
  });

  tbody.querySelectorAll('[data-download]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      downloadContractAttachment(btn.getAttribute('data-download'));
    });
  });

  tbody.querySelectorAll('[data-del]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteSingleContract(btn.getAttribute('data-del'), btn.getAttribute('data-num'));
    });
  });

  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship'));
    });
  });

  renderMisaPagination('sctPaginationBar', {
    total: sliced.total,
    page: state.page,
    pageSize: state.pageSize,
    storageKey: 'xnk_sales_contracts_page_size',
    label: 'hợp đồng',
    scrollTarget: '#sctTableScroll',
    onPageChange: (p) => { state.page = p; renderAll(); },
    onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderAll(); }
  });
}

function renderLedgerSummary(items) {
  const foot = document.getElementById('sctLedgerFoot');
  if (!foot) return;

  let impCount = 0;
  let expCount = 0;
  let totalUsd = 0;
  let totalVnd = 0;
  let usdCount = 0;
  let vndCount = 0;

  items.forEach(c => {
    if (String(c.status || '').toLowerCase().includes('cancel')) return;
    if (c.shipmentType === 'Import') impCount++;
    else if (c.shipmentType === 'Export') expCount++;

    const val = Number(c.totalValue || 0);
    if (String(c.currency || 'USD').toUpperCase() === 'VND') {
      totalVnd += val;
      vndCount++;
    } else {
      totalUsd += val;
      usdCount++;
    }
  });

  foot.innerHTML = `
    <div class="uwx-ledger-metrics">
      <span class="uwx-ledger-metric">Tổng số HĐ: <strong>${items.length}</strong> <span>(${impCount} Nhập · ${expCount} Xuất)</span></span>
      ${usdCount > 0 || vndCount === 0 ? `<span class="uwx-ledger-metric is-in">Tổng giá trị USD (${usdCount} HĐ): <strong>$${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>` : ''}
      ${vndCount > 0 ? `<span class="uwx-ledger-metric is-out">Tổng giá trị VNĐ (${vndCount} HĐ): <strong>${Math.round(totalVnd).toLocaleString('vi-VN')} ₫</strong></span>` : ''}
    </div>
    <div style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp dòng hoặc bấm số hợp đồng để xem chi tiết &amp; in A4</div>
  `;
}

function syncToolbarSelection() {
  const count = selectedIds.size;
  const delBtn = document.getElementById('sctBtnDelete');
  const selChip = document.getElementById('sctSelChip');
  const selTxt = document.getElementById('sctSelText');
  const expTxt = document.getElementById('sctExportText');

  if (delBtn) delBtn.disabled = count === 0;
  if (selChip && selTxt) {
    selChip.style.display = count > 0 ? 'inline-flex' : 'none';
    selTxt.textContent = `${count} đã chọn`;
  }
  if (expTxt) {
    expTxt.textContent = count > 0 ? `Xuất Excel (${count})` : 'Xuất Excel';
  }
}

// ─── Drawer 1: Chi Tiết Hợp Đồng Ngoại Thương & In A4 ─────────────────────────
async function openContractDetailDrawer(id) {
  try {
    const res = await api.get(`/api/invoices/${id}`);
    const inv = res.data;
    if (!inv) return;

    const curr = String(inv.currency || 'USD').toUpperCase();
    const stInfo = getStatusInfo(inv.status);
    const items = inv.items || [];
    const totalQty = items.reduce((s, it) => s + Number(it.quantity || 0), 0);

    const titleHtml = `
      <span class="sct-drw-head">
        <span class="sct-drw-badge">Sales Contract</span>
        <span class="sct-drw-title">${esc(inv.invoiceNumber || 'Chi tiết hợp đồng')}</span>
      </span>
    `;

    const itemsRowsHtml = items.length > 0 ? items.map((it, idx) => {
      const qty = Number(it.quantity || 0);
      const price = Number(it.unitPrice || 0);
      const amt = Number(it.totalAmount ?? (qty * price));
      return `
        <tr>
          <td class="sct-cell-nowrap" style="text-align:center; color:var(--text-muted);">${idx + 1}</td>
          <td class="sct-cell-nowrap"><span class="sct-drw-badge">${esc(it.productCode || '—')}</span></td>
          <td><div class="sct-item-desc">${esc(it.productName || it.description || '—')}</div></td>
          <td class="uwx-num-cell sct-cell-nowrap">${qty.toLocaleString('vi-VN')}</td>
          <td class="sct-cell-nowrap" style="text-align:center;">${esc(it.unit || 'KG')}</td>
          <td class="uwx-num-cell sct-cell-nowrap">${fmtMoney(price, curr, 4)}</td>
          <td class="uwx-num-cell sct-cell-nowrap"><strong>${fmtMoney(amt, curr, 2)}</strong></td>
        </tr>
      `;
    }).join('') : `<tr><td colspan="7" style="padding:20px; text-align:center; color:var(--text-muted);">Chưa có danh mục mặt hàng trong hợp đồng</td></tr>`;

    const content = `
      <div class="sct-drw-root">
        <div class="sct-sheet-hero">
          <div class="sct-sheet-top">
            <div>
              <div class="sct-sheet-doc-type">Sales Contract · Hợp đồng mua bán ngoại thương</div>
              <div class="sct-sheet-no">${esc(inv.invoiceNumber || '—')}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              ${inv.shipmentType === 'Import'
                ? '<span class="sct-flow-badge is-import">HĐ Nhập khẩu</span>'
                : inv.shipmentType === 'Export'
                ? '<span class="sct-flow-badge is-export">HĐ Xuất khẩu</span>'
                : ''}
              <span class="sct-status ${stInfo.cls}">${esc(stInfo.label)}</span>
            </div>
          </div>

          <div class="sct-kv-grid">
            <div class="sct-kv is-span-2">
              <span class="sct-kv-lbl">Đối tác ký kết</span>
              <span class="sct-kv-val">${esc(inv.partnerName || '—')}</span>
            </div>
            <div class="sct-kv">
              <span class="sct-kv-lbl">Lô hàng liên kết</span>
              <span class="sct-kv-val">
                ${inv.shipmentCode && inv.shipmentId
                  ? `<button type="button" class="sct-ship-pill" id="sctDrwGoShip">
                       <span>${esc(inv.shipmentCode)}</span>
                       <i data-lucide="arrow-up-right"></i>
                     </button>`
                  : '—'}
              </span>
            </div>
            <div class="sct-kv">
              <span class="sct-kv-lbl">Ngày ký hợp đồng</span>
              <span class="sct-kv-val" style="font-family:var(--font-mono);">${fmtDate(inv.invoiceDate)}</span>
            </div>
            <div class="sct-kv">
              <span class="sct-kv-lbl">Đồng tiền · Thanh toán</span>
              <span class="sct-kv-val"><span style="font-family:var(--font-mono);">${esc(curr)}</span> · ${esc(inv.paymentTerms || 'Theo thỏa thuận HĐ')}</span>
            </div>
            <div class="sct-kv">
              <span class="sct-kv-lbl">Tổng khối lượng</span>
              <span class="sct-kv-val" style="font-family:var(--font-mono);">${totalQty.toLocaleString('vi-VN')} KG</span>
            </div>
          </div>
        </div>

        <div class="sct-items-wrap">
          <table class="sct-items-table">
            <thead>
              <tr>
                <th style="width:44px; text-align:center;">STT</th>
                <th style="width:1%;">Mã hàng</th>
                <th>Mô tả mặt hàng sợi</th>
                <th style="width:1%; text-align:right;">Số lượng</th>
                <th style="width:1%; text-align:center;">ĐVT</th>
                <th style="width:1%; text-align:right;">Đơn giá</th>
                <th style="width:1%; text-align:right;">Thành tiền</th>
              </tr>
            </thead>
            <tbody>${itemsRowsHtml}</tbody>
          </table>
        </div>

        <div class="sct-totals-row">
          <div class="sct-totals-card">
            <div class="sct-tot-line">
              <span>Giá trị tiền hàng:</span>
              <strong>${fmtMoney(inv.subTotal ?? inv.totalValue ?? 0, curr, 2)}</strong>
            </div>
            ${inv.discount ? `
              <div class="sct-tot-line">
                <span>Chiết khấu thương mại:</span>
                <strong>-${fmtMoney(inv.discount, curr, 2)}</strong>
              </div>
            ` : ''}
            ${inv.otherCharges ? `
              <div class="sct-tot-line">
                <span>Chi phí khác:</span>
                <strong>+${fmtMoney(inv.otherCharges, curr, 2)}</strong>
              </div>
            ` : ''}
            <div class="sct-tot-grand">
              <span>TỔNG GIÁ TRỊ HỢP ĐỒNG</span>
              <span>${fmtMoney(inv.totalValue ?? 0, curr, 2)}</span>
            </div>
          </div>
        </div>
      </div>
    `;

    const footer = `
      <div class="sct-drw-footer">
        <div style="display:flex; gap:8px;">
          <button type="button" class="uwx-btn" id="sctDrwBtnDownload">
            <i data-lucide="download"></i>
            <span>Tải file đính kèm</span>
          </button>
          <button type="button" class="uwx-btn uwx-btn-primary" id="sctDrwBtnPrint">
            <i data-lucide="printer"></i>
            <span>In Hợp đồng (A4)</span>
          </button>
        </div>
        <button type="button" class="uwx-btn" onclick="window.closeModal()">Đóng</button>
      </div>
    `;

    openModal(titleHtml, content, footer, { variant: 'drawer', width: 'min(1020px, 94vw)', staticBackdrop: false });
    refreshIcons();

    document.getElementById('sctDrwGoShip')?.addEventListener('click', () => {
      closeModal();
      window.appNavigateTo?.('shipment-detail', inv.shipmentId);
    });
    document.getElementById('sctDrwBtnDownload')?.addEventListener('click', () => downloadContractAttachment(inv.id));
    document.getElementById('sctDrwBtnPrint')?.addEventListener('click', () => renderContractPrintWindow(inv));
  } catch (err) {
    toast(`Không thể tải chi tiết hợp đồng: ${err.message}`, 'error');
  }
}

async function printContractById(id) {
  try {
    const res = await api.get(`/api/invoices/${id}`);
    if (res?.data) renderContractPrintWindow(res.data);
  } catch (err) {
    toast(`Lỗi tải dữ liệu in: ${err.message}`, 'error');
  }
}

function renderContractPrintWindow(inv) {
  const win = window.open('', '_blank', 'width=940,height=820');
  if (!win) {
    toast('Trình duyệt đã chặn cửa sổ in. Vui lòng cho phép pop-up.', 'warning');
    return;
  }
  const curr = String(inv.currency || 'USD').toUpperCase();
  const items = inv.items || [];
  const totalQty = items.reduce((s, it) => s + Number(it.quantity || 0), 0);

  win.document.write(`
    <!DOCTYPE html>
    <html lang="vi">
    <head>
      <meta charset="UTF-8">
      <title>Sales Contract — ${esc(inv.invoiceNumber || '')}</title>
      <style>
        @page { size: A4 portrait; margin: 16mm; }
        body { font-family: "Times New Roman", serif; font-size: 13px; color: #0f172a; line-height: 1.5; margin: 0; }
        .head { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 16px; }
        .head h1 { font-size: 20px; margin: 0; letter-spacing: 1px; }
        .head h2 { font-size: 14px; font-weight: normal; margin: 2px 0 0; color: #334155; }
        .meta-row { display: flex; justify-content: space-between; margin-bottom: 14px; font-size: 13px; }
        .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
        .party-box { border: 1px solid #94a3b8; padding: 10px 12px; }
        .party-title { font-weight: bold; text-transform: uppercase; font-size: 11.5px; color: #334155; margin-bottom: 4px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-family: Arial, sans-serif; font-size: 12px; }
        th, td { border: 1px solid #64748b; padding: 6px 8px; }
        th { background: #f1f5f9; text-align: left; }
        .num { text-align: right; font-family: Consolas, monospace; }
        .signs { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 38px; text-align: center; }
      </style>
    </head>
    <body>
      <div class="head">
        <h1>SALES CONTRACT</h1>
        <h2>HỢP ĐỒNG MUA BÁN NGOẠI THƯƠNG</h2>
      </div>
      <div class="meta-row">
        <div><strong>No. / Số HĐ:</strong> ${esc(inv.invoiceNumber || '—')}</div>
        <div><strong>Date / Ngày ký:</strong> ${fmtDate(inv.invoiceDate)}</div>
      </div>
      <div class="parties">
        <div class="party-box">
          <div class="party-title">${inv.shipmentType === 'Import' ? 'THE SELLER (BÊN BÁN)' : 'THE BUYER (BÊN MUA)'}</div>
          <div><strong>${esc(inv.partnerName || '—')}</strong></div>
        </div>
        <div class="party-box">
          <div class="party-title">${inv.shipmentType === 'Import' ? 'THE BUYER (BÊN MUA)' : 'THE SELLER (BÊN BÁN)'}</div>
          <div><strong>CÔNG TY XNK SỢI IMEX N</strong></div>
          <div style="font-size:12px;color:#475569;">Ref Shipment: ${esc(inv.shipmentCode || '—')} · Currency: ${esc(curr)}</div>
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:36px;text-align:center;">No.</th>
            <th style="width:110px;">Item Code</th>
            <th>Commodity &amp; Specification</th>
            <th class="num" style="width:95px;">Quantity</th>
            <th style="width:55px;text-align:center;">Unit</th>
            <th class="num" style="width:105px;">Unit Price</th>
            <th class="num" style="width:120px;">Amount (${esc(curr)})</th>
          </tr>
        </thead>
        <tbody>
          ${items.map((it, i) => {
            const q = Number(it.quantity || 0);
            const p = Number(it.unitPrice || 0);
            const a = Number(it.totalAmount ?? (q * p));
            return `
              <tr>
                <td style="text-align:center;">${i + 1}</td>
                <td><strong>${esc(it.productCode || '—')}</strong></td>
                <td>${esc(it.productName || it.description || '—')}</td>
                <td class="num">${q.toLocaleString('vi-VN')}</td>
                <td style="text-align:center;">${esc(it.unit || 'KG')}</td>
                <td class="num">${fmtMoney(p, curr, 4)}</td>
                <td class="num"><strong>${fmtMoney(a, curr, 2)}</strong></td>
              </tr>
            `;
          }).join('')}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="3" style="text-align:right;font-weight:bold;">TOTAL / TỔNG CỘNG:</td>
            <td class="num"><strong>${totalQty.toLocaleString('vi-VN')}</strong></td>
            <td style="text-align:center;">KG</td>
            <td></td>
            <td class="num"><strong>${fmtMoney(inv.totalValue ?? 0, curr, 2)}</strong></td>
          </tr>
        </tfoot>
      </table>
      <div><strong>Payment Terms / Điều khoản thanh toán:</strong> ${esc(inv.paymentTerms || 'As mutually agreed / Theo thỏa thuận hợp đồng')}</div>
      <div class="signs">
        <div><strong>FOR THE SELLER</strong><br/><em>(Signature &amp; Stamp)</em></div>
        <div><strong>FOR THE BUYER</strong><br/><em>(Signature &amp; Stamp)</em></div>
      </div>
      <script>window.onload = () => { window.print(); };<\/script>
    </body>
    </html>
  `);
  win.document.close();
}

// ─── Drawer 2: Lập Hợp Đồng Mới (Preserves Exact 1-Contract-per-Shipment Rule)
async function openCreateContractDrawer() {
  let shipments = [];
  let existingInvoices = [];
  try {
    const [sRes, invRes] = await Promise.all([
      api.get('/api/shipments?pageSize=300'),
      api.get('/api/invoices?pageSize=500').catch(() => ({ data: [] }))
    ]);
    shipments = sRes?.data?.items || sRes?.data || [];
    existingInvoices = invRes?.data?.items || invRes?.data || [];
  } catch {}

  const hasExistingContract = (shipId) => {
    const sid = String(shipId || '').toLowerCase();
    if (!sid) return false;
    return existingInvoices.some(i =>
      String(i.shipmentId || '').toLowerCase() === sid && i.type === 'SalesContract'
    );
  };

  const eligibleShipments = shipments.filter(s => {
    if (s.status === 'Completed' || s.status === 'Cancelled') return false;
    return !hasExistingContract(s.id);
  });

  const generateSuggestedCode = () => {
    const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const rnd = Math.floor(100 + Math.random() * 900);
    return `SC-${ymd}-${rnd}`;
  };

  const titleHtml = `
    <span class="sct-drw-head">
      <span class="sct-drw-badge">Sales Contract</span>
      <span class="sct-drw-title">Lập Hợp đồng mua bán mới</span>
    </span>
  `;

  const content = `
    <form id="sctCreateForm" class="sct-form" autocomplete="off">
      <div class="sct-section">
        <div class="sct-section-head">
          <span class="sct-section-title">
            <i data-lucide="file-signature"></i>
            <span>1. Thông tin định danh hợp đồng</span>
          </span>
          <span class="sct-section-sub">Tối đa 1 Sales Contract / lô hàng</span>
        </div>

        <div class="sct-grid-2">
          <div class="sct-field">
            <label class="sct-label is-req" style="display:flex; justify-content:space-between; align-items:center;">
              <span>Số hợp đồng</span>
              <button type="button" id="sctBtnGenCode" style="border:none;background:none;color:var(--brand-primary);font-size:11.5px;font-weight:600;cursor:pointer;padding:0;">Tạo mã tự động</button>
            </label>
            <input type="text" id="sctInpNumber" class="sct-input sct-input-code" required placeholder="VD: SC-2026-0001" value="${generateSuggestedCode()}">
          </div>
          <div class="sct-field">
            <label class="sct-label is-req">Ngày ký hợp đồng</label>
            <input type="date" id="sctInpDate" class="sct-input" required value="${new Date().toISOString().slice(0, 10)}">
          </div>
        </div>

        <div class="sct-field">
          <label class="sct-label is-req">Lô hàng liên kết (chỉ hiển thị lô đang mở &amp; chưa có Hợp đồng)</label>
          <select id="sctInpShipment" class="sct-select" required>
            <option value="">-- Chọn lô hàng để đồng bộ đối tác &amp; mặt hàng (${eligibleShipments.length} lô khả dụng) --</option>
            ${eligibleShipments.map(s => `
              <option value="${esc(s.id)}">
                ${esc(s.shipmentCode)} — ${esc(s.supplierName || s.customerName || '---')} (${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'} · ${esc(s.currency || 'USD')})
              </option>
            `).join('')}
          </select>
          <div id="sctLockedAlert" class="sct-lock-alert" style="display:none;"></div>
        </div>
      </div>

      <div class="sct-section">
        <div class="sct-section-head">
          <span class="sct-section-title">
            <i data-lucide="paperclip"></i>
            <span>2. Bản scan / Tệp hợp đồng đính kèm</span>
          </span>
          <span class="sct-section-sub">Tự động lưu vào Kho chứng từ</span>
        </div>
        <div class="sct-file-zone">
          <input type="file" id="sctInpFile" accept=".pdf,.xlsx,.xlsm,.xls,.docx,.doc,.png,.jpg,.jpeg,.webp">
          <span class="sct-file-hint">Hỗ trợ PDF, ảnh scan hợp đồng đóng dấu, Word (.docx), Excel (.xlsx)...</span>
        </div>
      </div>

      <div class="sct-section">
        <div class="sct-section-head">
          <span class="sct-section-title">
            <i data-lucide="package-check"></i>
            <span>3. Bảng kê mặt hàng sợi đồng bộ từ lô hàng</span>
          </span>
          <span class="sct-section-sub" id="sctShipCurrLabel">Tiền tệ: USD</span>
        </div>

        <div class="sct-items-wrap">
          <table class="sct-items-table">
            <thead>
              <tr>
                <th>Mặt hàng sợi</th>
                <th style="text-align:right; width:115px;">Net Weight</th>
                <th style="text-align:right; width:115px;">Gross Weight</th>
                <th style="text-align:right; width:115px;">Đơn giá</th>
                <th style="text-align:right; width:130px;">Thành tiền</th>
              </tr>
            </thead>
            <tbody id="sctItemsPreviewBody">
              <tr>
                <td colspan="5" style="padding:18px; text-align:center; color:var(--text-muted);">
                  Vui lòng chọn lô hàng ở mục 1 để tự động nạp danh mục mặt hàng...
                </td>
              </tr>
            </tbody>
            <tfoot id="sctItemsPreviewFoot" style="display:none;">
              <tr>
                <td>Tổng cộng hợp đồng</td>
                <td class="uwx-num-cell" id="sctFootNet">0 KG</td>
                <td class="uwx-num-cell" id="sctFootGross">0 KG</td>
                <td></td>
                <td class="uwx-num-cell" id="sctFootTotal" style="color:var(--brand-primary);">$0.00</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </form>
  `;

  const footer = `
    <div class="sct-drw-footer is-end">
      <button type="button" class="uwx-btn" onclick="window.closeModal()">Hủy</button>
      <button type="submit" form="sctCreateForm" class="uwx-btn uwx-btn-primary" id="sctBtnSubmitCreate">
        <i data-lucide="check"></i>
        <span>Lưu &amp; Lập hợp đồng</span>
      </button>
    </div>
  `;

  openModal(titleHtml, content, footer, { variant: 'drawer', width: 'min(880px, 94vw)', staticBackdrop: true });
  refreshIcons();

  document.getElementById('sctBtnGenCode')?.addEventListener('click', () => {
    const inp = document.getElementById('sctInpNumber');
    if (inp) inp.value = generateSuggestedCode();
  });

  const shipSel = document.getElementById('sctInpShipment');
  const tb = document.getElementById('sctItemsPreviewBody');
  const tf = document.getElementById('sctItemsPreviewFoot');
  const lockedEl = document.getElementById('sctLockedAlert');
  const submitBtn = document.getElementById('sctBtnSubmitCreate');
  const currLbl = document.getElementById('sctShipCurrLabel');

  const syncShipmentItems = async (shipId) => {
    if (!tb) return;
    if (!shipId) {
      if (lockedEl) lockedEl.style.display = 'none';
      if (tf) tf.style.display = 'none';
      if (submitBtn) submitBtn.disabled = false;
      tb.innerHTML = `<tr><td colspan="5" style="padding:18px; text-align:center; color:var(--text-muted);">Vui lòng chọn lô hàng ở mục 1 để tự động nạp danh mục mặt hàng...</td></tr>`;
      return;
    }

    const ship = shipments.find(s => String(s.id).toLowerCase() === String(shipId).toLowerCase());
    const curr = String(ship?.currency || 'USD').toUpperCase();
    if (currLbl) currLbl.textContent = `Tiền tệ: ${curr}`;

    if (ship && (ship.status === 'Completed' || ship.status === 'Cancelled')) {
      if (lockedEl) {
        lockedEl.style.display = 'block';
        lockedEl.textContent = `Lô hàng ${ship.shipmentCode} đã khóa (${ship.status}). Không thể lập thêm hợp đồng!`;
      }
      if (submitBtn) submitBtn.disabled = true;
      if (tf) tf.style.display = 'none';
      tb.innerHTML = `<tr><td colspan="5" style="padding:16px; text-align:center; color:var(--amis-red); font-weight:600;">Lô hàng đã khóa.</td></tr>`;
      return;
    }

    if (lockedEl) lockedEl.style.display = 'none';
    if (submitBtn) submitBtn.disabled = false;
    tb.innerHTML = `<tr><td colspan="5" style="padding:16px; text-align:center; color:var(--text-muted);">Đang đồng bộ mặt hàng từ lô hàng...</td></tr>`;

    try {
      let its = (ship && Array.isArray(ship.items) && ship.items.length > 0) ? ship.items : null;
      if (!its) {
        const r = await api.get(`/api/shipments/${shipId}/items`);
        its = r?.data?.items || r?.data || [];
      }

      if (!its.length) {
        if (tf) tf.style.display = 'none';
        tb.innerHTML = `<tr><td colspan="5" style="padding:16px; text-align:center; color:var(--text-muted);">Lô hàng này chưa khai báo mặt hàng nào.</td></tr>`;
        return;
      }

      let sumNet = 0;
      let sumGross = 0;
      let sumAmt = 0;

      tb.innerHTML = its.map(si => {
        const qty = Number(si.quantity || 0);
        const gross = Number(si.grossWeight || 0);
        const net = Number(si.netWeight ?? qty);
        const price = Number(si.unitPrice || 0);
        const amt = qty * price;
        sumNet += net;
        sumGross += gross;
        sumAmt += amt;

        const pName = si.productName || si.product?.name || 'Sợi';
        const pSku = si.sku || si.product?.sku || si.productCode || '';
        const pUnit = si.unit || si.product?.unit || 'KG';
        const pId = si.productId || si.id;

        return `
          <tr data-productid="${esc(pId)}" data-productname="${esc(pName)}" data-sku="${esc(pSku)}" data-qty="${qty}" data-unit="${esc(pUnit)}" data-price="${price}">
            <td><strong>${esc(pSku)}</strong>${pSku ? ' — ' : ''}${esc(pName)}</td>
            <td class="uwx-num-cell">${qty.toLocaleString('vi-VN')} ${esc(pUnit)}</td>
            <td class="uwx-num-cell">${gross.toLocaleString('vi-VN')} ${esc(pUnit)}</td>
            <td class="uwx-num-cell">${fmtMoney(price, curr, 4)}</td>
            <td class="uwx-num-cell"><strong>${fmtMoney(amt, curr, 2)}</strong></td>
          </tr>
        `;
      }).join('');

      if (tf) {
        tf.style.display = 'table-footer-group';
        document.getElementById('sctFootNet').textContent = `${sumNet.toLocaleString('vi-VN')} KG`;
        document.getElementById('sctFootGross').textContent = `${sumGross.toLocaleString('vi-VN')} KG`;
        document.getElementById('sctFootTotal').textContent = fmtMoney(sumAmt, curr, 2);
      }
    } catch (err) {
      if (tf) tf.style.display = 'none';
      tb.innerHTML = `<tr><td colspan="5" style="padding:16px; text-align:center; color:var(--amis-red);">Lỗi tải mặt hàng: ${esc(err.message)}</td></tr>`;
    }
  };

  shipSel?.addEventListener('change', (e) => syncShipmentItems(e.target.value));

  document.getElementById('sctCreateForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const contractNo = document.getElementById('sctInpNumber')?.value.trim();
    const contractDate = document.getElementById('sctInpDate')?.value;
    const selectedShipId = shipSel?.value;

    if (!contractNo) {
      toast('Vui lòng nhập Số hợp đồng!', 'warning');
      return;
    }
    if (!selectedShipId) {
      toast('Vui lòng chọn lô hàng liên kết!', 'warning');
      return;
    }
    if (hasExistingContract(selectedShipId)) {
      toast('Mỗi lô hàng chỉ được phép có 1 Sales Contract!', 'warning');
      return;
    }

    const ship = shipments.find(s => String(s.id).toLowerCase() === String(selectedShipId).toLowerCase());
    if (ship && (ship.status === 'Completed' || ship.status === 'Cancelled')) {
      toast(`Lô hàng ${ship.shipmentCode} đã khóa, không thể lập hợp đồng!`, 'error');
      return;
    }

    const itemRows = Array.from(document.querySelectorAll('#sctItemsPreviewBody tr[data-productid]'));
    if (!itemRows.length) {
      toast('Lô hàng chưa có mặt hàng hợp lệ để lập hợp đồng!', 'warning');
      return;
    }

    const items = itemRows.map(r => ({
      productId: r.dataset.productid,
      productName: r.dataset.productname,
      productCode: r.dataset.sku,
      description: r.dataset.sku || r.dataset.productname,
      quantity: Number(r.dataset.qty || 0),
      unit: r.dataset.unit || 'KG',
      unitPrice: Number(r.dataset.price || 0)
    }));

    const payload = {
      invoiceNumber: contractNo,
      invoiceDate: contractDate ? new Date(contractDate).toISOString() : new Date().toISOString(),
      type: 'SalesContract',
      currency: ship?.currency || 'USD',
      shipmentId: selectedShipId,
      notes: null,
      items
    };

    try {
      const created = await api.post('/api/invoices', payload);
      const invoiceId = created?.data?.id;
      const fileInp = document.getElementById('sctInpFile');
      if (fileInp?.files?.length && invoiceId) {
        const fd = new FormData();
        fd.append('File', fileInp.files[0]);
        fd.append('Category', 'SalesContract');
        fd.append('EntityType', 'Invoice');
        fd.append('EntityId', invoiceId);
        fd.append('ShipmentId', selectedShipId);
        await api.upload('/api/documents/upload', fd);
      }
      toast('Đã lập Hợp đồng (Sales Contract) thành công!', 'success');
      closeModal();
      await loadContracts();
    } catch (err) {
      toast(`Lỗi lập hợp đồng: ${err.message}`, 'error');
    }
  });
}

// ─── Download Attachment, Delete & Excel Export ──────────────────────────────
async function downloadContractAttachment(contractId) {
  try {
    const res = await api.get(`/api/documents?entityType=Invoice&entityId=${contractId}`);
    const docs = res?.data?.items || res?.data || [];
    if (!docs.length) {
      toast('Hợp đồng này chưa có tệp đính kèm được tải lên', 'info');
      return;
    }
    const doc = docs[0];
    const dlRes = await fetch(`${API_BASE}/api/documents/${doc.id}/download`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    if (!dlRes.ok) throw new Error('Không thể tải tệp đính kèm');
    const blob = await dlRes.blob();
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), {
      href: url,
      download: doc.originalFileName || doc.fileName || 'Sales_Contract'
    });
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast('Đã tải tệp hợp đồng thành công!', 'success');
  } catch (err) {
    toast(`Lỗi tải tệp: ${err.message}`, 'error');
  }
}

async function deleteSingleContract(id, num) {
  const confirmed = await showConfirm({
    title: 'Xóa hợp đồng mua bán',
    message: 'Bạn có chắc chắn muốn xóa hợp đồng này không? Hành động này không thể hoàn tác.',
    highlight: num || id,
    type: 'danger',
    confirmText: 'Xóa hợp đồng',
    cancelText: 'Hủy'
  });
  if (!confirmed) return;

  try {
    await api.delete(`/api/invoices/${id}`);
    toast(`Đã xóa hợp đồng ${num || ''} thành công!`, 'success');
    selectedIds.delete(id);
    await loadContracts();
  } catch (err) {
    toast(`Lỗi xóa hợp đồng: ${err.message}`, 'error');
  }
}

function exportContractsToExcel() {
  const filtered = getFilteredContracts();
  const target = selectedIds.size > 0
    ? filtered.filter(c => selectedIds.has(c.id))
    : filtered;

  if (!target.length) {
    toast('Không có dữ liệu hợp đồng để xuất!', 'warning');
    return;
  }

  const headers = [
    "STT",
    "Số Hợp Đồng",
    "Ngày Ký",
    "Loại Hình XNK",
    "Mã Lô Hàng",
    "Đối Tác Ký Kết",
    "Tiền Tệ",
    "Điều Kiện Thanh Toán",
    "Tổng Giá Trị HĐ",
    "Trạng Thái"
  ];

  const rows = target.map((c, idx) => [
    idx + 1,
    c.invoiceNumber || '',
    fmtDate(c.invoiceDate),
    c.shipmentType === 'Import' ? 'HĐ Nhập khẩu' : c.shipmentType === 'Export' ? 'HĐ Xuất khẩu' : '',
    c.shipmentCode || '',
    c.partnerName || '',
    c.currency || 'USD',
    c.paymentTerms || '',
    Number(c.totalValue || 0),
    getStatusInfo(c.status).label
  ]);

  const dateStamp = new Date().toISOString().slice(0, 10);

  if (typeof window.XLSX !== 'undefined') {
    const wb = window.XLSX.utils.book_new();
    const ws = window.XLSX.utils.aoa_to_sheet([headers, ...rows]);
    ws['!cols'] = [
      { wch: 6 }, { wch: 20 }, { wch: 13 }, { wch: 15 }, { wch: 18 },
      { wch: 30 }, { wch: 10 }, { wch: 20 }, { wch: 18 }, { wch: 16 }
    ];
    window.XLSX.utils.book_append_sheet(wb, ws, 'Danh_Sach_Hop_Dong');
    window.XLSX.writeFile(wb, `Hop_Dong_Mua_Ban_${dateStamp}.xlsx`);
    toast(`Đã xuất ${target.length} hợp đồng ra Excel (.xlsx)!`, 'success');
    return;
  }

  const csvContent = "\uFEFF" + [
    headers.map(h => `"${h.replace(/"/g, '""')}"`).join(","),
    ...rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(","))
  ].join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Hop_Dong_Mua_Ban_${dateStamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast(`Đã xuất ${target.length} hợp đồng ra CSV!`, 'success');
}

// ─── Event Wiring ─────────────────────────────────────────────────────────────
function bindEvents() {
  document.getElementById('sctBtnAdd')?.addEventListener('click', openCreateContractDrawer);
  document.getElementById('sctBtnRefresh')?.addEventListener('click', loadContracts);
  document.getElementById('sctBtnExportExcel')?.addEventListener('click', exportContractsToExcel);

  document.getElementById('sctBtnClearSel')?.addEventListener('click', () => {
    selectedIds.clear();
    renderAll();
  });

  document.getElementById('sctBtnDelete')?.addEventListener('click', async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 1) {
      const target = allContracts.find(x => x.id === ids[0]);
      await deleteSingleContract(ids[0], target?.invoiceNumber || '');
    } else if (ids.length > 1) {
      const confirmed = await showConfirm({
        title: 'Xóa nhiều hợp đồng',
        message: `Bạn có chắc chắn muốn xóa ${ids.length} hợp đồng đã chọn không? Hành động này không thể hoàn tác.`,
        type: 'danger',
        confirmText: `Xóa ${ids.length} HĐ`,
        cancelText: 'Hủy'
      });
      if (!confirmed) return;
      try {
        for (const id of ids) {
          await api.delete(`/api/invoices/${id}`);
        }
        toast(`Đã xóa ${ids.length} hợp đồng thành công!`, 'success');
        selectedIds.clear();
        await loadContracts();
      } catch (err) {
        toast(`Lỗi xóa hợp đồng: ${err.message}`, 'error');
      }
    }
  });

  document.querySelectorAll('#sctFlowSeg .uwx-seg-item').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#sctFlowSeg .uwx-seg-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.flowFilter = btn.getAttribute('data-flow') || 'ALL';
      state.page = 1;
      renderAll();
    });
  });

  document.getElementById('sctQuickSort')?.addEventListener('change', (e) => {
    const [col, dir] = String(e.target.value || 'invoiceDate:desc').split(':');
    state.sortCol = col;
    state.sortDir = dir || 'desc';
    state.page = 1;
    renderAll();
  });

  const searchInp = document.getElementById('sctSearchInput');
  const clearBtn = document.getElementById('sctBtnClearSearch');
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

  document.getElementById('sctPartnerSelect')?.addEventListener('change', (e) => {
    state.partnerFilter = e.target.value;
    state.page = 1;
    renderAll();
  });

  document.getElementById('sctStatusSelect')?.addEventListener('change', (e) => {
    state.statusFilter = e.target.value;
    state.page = 1;
    renderAll();
  });

  const fromEl = document.getElementById('sctDateFrom');
  const toEl = document.getElementById('sctDateTo');
  const rangeBox = document.getElementById('sctDateRangeBox');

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

  document.getElementById('sctBtnResetFilters')?.addEventListener('click', () => {
    Object.assign(state, {
      keyword: '',
      flowFilter: 'ALL',
      partnerFilter: '',
      statusFilter: '',
      dateFrom: '',
      dateTo: '',
      preset: '',
      page: 1
    });
    if (searchInp) searchInp.value = '';
    clearBtn?.classList.remove('visible');
    if (document.getElementById('sctPartnerSelect')) document.getElementById('sctPartnerSelect').value = '';
    if (document.getElementById('sctStatusSelect')) document.getElementById('sctStatusSelect').value = '';
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';
    rangeBox?.classList.remove('is-invalid');
    document.querySelectorAll('#sctFlowSeg .uwx-seg-item').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-flow') === 'ALL');
    });
    renderAll();
  });

  // Column Picker Popover
  const colBtn = document.getElementById('sctBtnCols');
  const colPop = document.getElementById('sctColPopover');
  const colList = document.getElementById('sctColList');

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

  document.getElementById('sctBtnApplyCols')?.addEventListener('click', () => {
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

  document.getElementById('sctBtnResetCols')?.addEventListener('click', () => {
    state.cols = DEFAULT_COLUMNS.map(c => ({ ...c }));
    saveCols(state.cols);
    colPop?.classList.remove('open');
    renderAll();
  });

  const onOutside = (e) => {
    if (colPop?.classList.contains('open') && !e.target.closest('#sctColWrap')) {
      colPop.classList.remove('open');
    }
  };
  document.addEventListener('click', onOutside);
  docCleanupFn = () => document.removeEventListener('click', onOutside);
}

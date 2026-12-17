/**
 * IMEX N — Bảng Giá Bán Ra & Ánh Xạ Xuất Khẩu (/sale-prices)
 * Built on the Canonical Master Data Workspace (.uwx-*) & Modular sale-prices.css (.slp-*).
 * Strictly preserves 100% existing API contracts, currency-flow rules, and shipment handoffs.
 */
import { api, showToast, showConfirm, openModal, closeModal } from "../../core/api.js";
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from "../../core/pagination.js";
import { loadColumnPrefs, saveColumnPrefs, renderDraggableColumnList, reorderColumnsInPlace } from "../../core/columnPrefs.js";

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

function formatDate(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return String(dateStr);
  }
}

function formatCountryText(country) {
  if (!country || !String(country).trim()) return '—';
  const c = String(country).trim().toLowerCase();
  if (c.includes('taiwan') || c.includes('đài loan') || c.includes('dai loan') || c === 'tw') return 'Đài Loan';
  if (c.includes('china') || c.includes('trung quốc') || c.includes('trung quoc') || c === 'cn') return 'Trung Quốc';
  if (c.includes('vietnam') || c.includes('việt nam') || c.includes('viet nam') || c === 'vn') return 'Việt Nam';
  if (c.includes('korea') || c.includes('hàn quốc') || c.includes('han quoc') || c === 'kr') return 'Hàn Quốc';
  if (c.includes('japan') || c.includes('nhật bản') || c.includes('nhat ban') || c === 'jp') return 'Nhật Bản';
  if (c.includes('usa') || c.includes('united states') || c.includes('hoa kỳ') || c.includes('hoa ky') || c === 'mỹ' || c === 'us') return 'Hoa Kỳ';
  if (c.includes('thailand') || c.includes('thái lan') || c.includes('thai lan') || c === 'th') return 'Thái Lan';
  if (c.includes('malaysia') || c === 'my') return 'Malaysia';
  if (c.includes('indonesia') || c === 'id') return 'Indonesia';
  if (c.includes('india') || c.includes('ấn độ') || c.includes('an do') || c === 'in') return 'Ấn Độ';
  return String(country).trim();
}

function normalizeCountryKey(country) {
  if (!country || !String(country).trim()) return '';
  const c = String(country).trim().toLowerCase();
  if (c.includes('taiwan') || c.includes('đài loan') || c.includes('dai loan') || c === 'tw') return 'TW';
  if (c.includes('china') || c.includes('trung quốc') || c.includes('trung quoc') || c === 'cn') return 'CN';
  if (c.includes('vietnam') || c.includes('việt nam') || c.includes('viet nam') || c === 'vn') return 'VN';
  if (c.includes('korea') || c.includes('hàn quốc') || c.includes('han quoc') || c === 'kr') return 'KR';
  if (c.includes('japan') || c.includes('nhật bản') || c.includes('nhat ban') || c === 'jp') return 'JP';
  if (c.includes('usa') || c.includes('united states') || c.includes('hoa kỳ') || c.includes('hoa ky') || c === 'mỹ' || c === 'us') return 'US';
  if (c.includes('thailand') || c.includes('thái lan') || c.includes('thai lan') || c === 'th') return 'TH';
  if (c.includes('malaysia') || c === 'my') return 'MY';
  if (c.includes('indonesia') || c === 'id') return 'ID';
  if (c.includes('india') || c.includes('ấn độ') || c.includes('an do') || c === 'in') return 'IN';
  return c.toUpperCase();
}

function normalizeTextKey(val) {
  return String(val || '').trim().toLowerCase();
}

function formatCustomerTypeLabel(type) {
  if (!type) return '';
  const t = String(type).trim().toLowerCase();
  if (t === 'parentcompany' || t === 'cty mẹ' || t === 'parent') return 'Cty Mẹ';
  if (t === 'foreignbuyer' || t === 'khách ngoại' || t === 'foreign') return 'Khách ngoại';
  if (t === 'domestic' || t === 'nội địa' || t === 'local') return 'Nội địa';
  return type;
}

function getCustomerBadgeClass(type) {
  const t = String(type || '').trim().toLowerCase();
  if (t === 'parentcompany' || t === 'cty mẹ' || t === 'parent') return 'is-parent';
  if (t === 'foreignbuyer' || t === 'khách ngoại' || t === 'foreign') return 'is-foreign';
  if (t === 'domestic' || t === 'nội địa' || t === 'local') return 'is-domestic';
  return 'is-general';
}

function formatMoneyHtml(amount, currency = 'USD', isSaleEmphasis = false) {
  const val = Number(amount || 0);
  const curr = String(currency || 'USD').toUpperCase().trim();
  const valCls = isSaleEmphasis ? 'slp-sale-val' : 'slp-cost-val';
  if (curr === 'VND') {
    const txt = `${Math.round(val).toLocaleString('vi-VN')} ₫`;
    return `<span class="slp-money-wrap" title="${txt} / kg"><span class="${valCls}">${txt}</span><span class="slp-unit">/kg</span></span>`;
  }
  const full = `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  const disp = `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `<span class="slp-money-wrap" title="${full} / kg"><span class="${valCls}">${disp}</span><span class="slp-unit">/kg</span></span>`;
}

/**
 * Searchable Combobox (.slp-combo) scoped to sale-prices.css
 */
function createSaleCombo(hostEl, {
  placeholder = 'Chọn...',
  searchPlaceholder = 'Tìm kiếm...',
  emptyText = 'Không có dữ liệu phù hợp',
  options = [],
  value = '',
  disabled = false,
  onChange = () => {}
} = {}) {
  if (!hostEl) return null;

  let currentOptions = Array.isArray(options) ? options : [];
  let selectedValue = value || '';
  let isDisabled = Boolean(disabled);
  let isOpen = false;
  let currentPlaceholder = placeholder;

  hostEl.innerHTML = `
    <div class="slp-combo ${isDisabled ? 'is-disabled' : ''}">
      <button type="button" class="slp-combo-trigger" ${isDisabled ? 'disabled' : ''}>
        <span class="slp-combo-label is-placeholder">${esc(currentPlaceholder)}</span>
        <svg class="slp-combo-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </button>
      <div class="slp-combo-menu">
        <div class="slp-combo-search-wrap">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input type="text" class="slp-combo-search" placeholder="${esc(searchPlaceholder)}" autocomplete="off">
        </div>
        <div class="slp-combo-list"></div>
      </div>
    </div>
  `;

  const root = hostEl.querySelector('.slp-combo');
  const trigger = hostEl.querySelector('.slp-combo-trigger');
  const labelEl = hostEl.querySelector('.slp-combo-label');
  const searchInp = hostEl.querySelector('.slp-combo-search');
  const listEl = hostEl.querySelector('.slp-combo-list');

  const getSelectedOption = () => currentOptions.find(o => String(o.value) === String(selectedValue)) || null;

  const updateTriggerLabel = () => {
    const opt = getSelectedOption();
    if (opt) {
      labelEl.textContent = opt.displayLabel || opt.label;
      labelEl.classList.remove('is-placeholder');
      trigger.title = opt.displayLabel || opt.label;
    } else {
      labelEl.textContent = currentPlaceholder;
      labelEl.classList.add('is-placeholder');
      trigger.title = '';
    }
  };

  const renderList = (keyword = '') => {
    const q = String(keyword || '').trim().toLowerCase();
    const matched = currentOptions.filter(o => {
      if (!q) return true;
      const hay = (o.searchText || `${o.label || ''} ${o.sublabel || ''} ${o.rightText || ''}`).toLowerCase();
      return hay.includes(q);
    });

    if (matched.length === 0) {
      listEl.innerHTML = `<div class="slp-combo-empty">${esc(emptyText)}</div>`;
      return;
    }

    listEl.innerHTML = matched.map(o => {
      const isSel = String(o.value) === String(selectedValue);
      return `
        <button type="button" class="slp-combo-option ${isSel ? 'is-selected' : ''} ${o.isSpecial ? 'is-special' : ''}" data-val="${esc(o.value)}">
          <div class="slp-combo-opt-main">
            <div class="slp-combo-opt-label">${esc(o.label)}</div>
            ${o.sublabel ? `<div class="slp-combo-opt-sub">${esc(o.sublabel)}</div>` : ''}
          </div>
          ${o.rightText ? `<div class="slp-combo-opt-right">${esc(o.rightText)}</div>` : ''}
        </button>
      `;
    }).join('');

    listEl.querySelectorAll('.slp-combo-option').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-val') ?? '';
        selectedValue = val;
        updateTriggerLabel();
        closeMenu();
        onChange(getSelectedOption(), selectedValue);
      });
    });
  };

  const openMenu = () => {
    if (isDisabled) return;
    document.querySelectorAll('.slp-combo.is-open').forEach(el => {
      if (el !== root) el.classList.remove('is-open');
    });
    isOpen = true;
    root.classList.add('is-open');
    searchInp.value = '';
    renderList('');
    setTimeout(() => searchInp.focus(), 10);
  };

  const closeMenu = () => {
    isOpen = false;
    root.classList.remove('is-open');
  };

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isOpen) closeMenu();
    else openMenu();
  });

  searchInp.addEventListener('input', () => renderList(searchInp.value));
  searchInp.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeMenu();
      trigger.focus();
    }
  });

  const onDocClick = (e) => {
    if (!document.body.contains(root)) {
      document.removeEventListener('click', onDocClick);
      return;
    }
    if (isOpen && !root.contains(e.target)) closeMenu();
  };
  document.addEventListener('click', onDocClick);

  updateTriggerLabel();

  return {
    getValue: () => selectedValue,
    getOption: getSelectedOption,
    setValue: (val, silent = true) => {
      selectedValue = val || '';
      updateTriggerLabel();
      if (!silent) onChange(getSelectedOption(), selectedValue);
    },
    setOptions: (newOpts, { preserveValue = true, newPlaceholder = null, newEmptyText = null } = {}) => {
      currentOptions = Array.isArray(newOpts) ? newOpts : [];
      if (newPlaceholder !== null) currentPlaceholder = newPlaceholder;
      if (newEmptyText !== null) emptyText = newEmptyText;
      if (!preserveValue || !currentOptions.some(o => String(o.value) === String(selectedValue))) {
        selectedValue = '';
      }
      updateTriggerLabel();
      if (isOpen) renderList(searchInp.value);
    },
    setDisabled: (flag, newPlaceholder = null) => {
      isDisabled = Boolean(flag);
      if (newPlaceholder !== null) currentPlaceholder = newPlaceholder;
      root.classList.toggle('is-disabled', isDisabled);
      trigger.disabled = isDisabled;
      if (isDisabled) closeMenu();
      updateTriggerLabel();
    },
    focus: () => trigger.focus()
  };
}

// ─── Module State & Column Preferences ────────────────────────────────────────
const SALE_MIN_VISIBLE_COLS = 4;
const SALE_COL_STORAGE_KEY = 'xnk_sale_prices_cols_v1';

const DEFAULT_SALE_COLUMNS = [
  { key: 'inputProductSku',      label: 'SKU đầu vào',            visible: true,  sortable: true,  width: '120px' },
  { key: 'inputProductName',     label: 'Tên hàng hóa mua',       visible: true,  sortable: true,  minWidth: '220px' },
  { key: 'inputSupplierName',    label: 'Nhà cung cấp',           visible: true,  sortable: true,  minWidth: '175px' },
  { key: 'inputCountryOfOrigin', label: 'Xuất xứ mua',            visible: false, sortable: true,  width: '112px' },
  { key: 'inputUnitPrice',       label: 'Giá mua',                visible: true,  sortable: true,  width: '112px', right: true },
  { key: 'outputSku',            label: 'Mã bán',                 visible: true,  sortable: true,  width: '104px' },
  { key: 'outputProductName',    label: 'Tên hàng bán ra',        visible: true,  sortable: true,  minWidth: '190px' },
  { key: 'customerName',         label: 'Khách hàng',             visible: true,  sortable: true,  minWidth: '175px' },
  { key: 'customerFlow',         label: 'Phân loại & Luồng tiền', visible: false, sortable: true,  width: '164px' },
  { key: 'destinationCountry',   label: 'Thị trường',             visible: true,  sortable: true,  width: '108px' },
  { key: 'unitPrice',            label: 'Giá bán',                visible: true,  sortable: true,  width: '114px', right: true },
  { key: 'marginPct',            label: 'Biên độ',                visible: false, sortable: true,  width: '112px', right: true },
  { key: 'effectiveDate',        label: 'Hiệu lực',               visible: true,  sortable: true,  width: '104px' },
  { key: 'notes',                label: 'Ghi chú',                visible: false, sortable: false, minWidth: '160px' },
];

function loadSavedSaleCols() {
  return loadColumnPrefs(SALE_COL_STORAGE_KEY, DEFAULT_SALE_COLUMNS, SALE_MIN_VISIBLE_COLS);
}

function saveSaleCols(cols) {
  saveColumnPrefs(SALE_COL_STORAGE_KEY, cols);
}

let saleColumns = loadSavedSaleCols();
let saleDocCleanupFn = null;
let salePricesList = [];
let saleFilteredList = [];
let activeFlowFilter = 'ALL';
let activeCustTypeFilter = 'ALL';
let activeSaleSupplierFilter = 'ALL';
let activeSaleCustomerFilter = 'ALL';
let activeSaleMarketFilter = 'ALL';
let salePage = 1;
let salePageSize = getMisaPageSize('xnk_sale_prices_page_size', 20);
let sortCol = '';
let sortDir = 'asc';

function findDuplicateSalePrice({ purchasePriceId, customerId, customerName, customerType, destinationCountry }) {
  if (!purchasePriceId) return null;
  const normCustName = normalizeTextKey(customerName);
  const normType = normalizeTextKey(customerType);
  const normDest = normalizeCountryKey(destinationCountry);

  return salePricesList.find(s => {
    if (String(s.purchasePriceId || '').toLowerCase() !== String(purchasePriceId).toLowerCase()) return false;
    const sameCustomer = (customerId && s.customerId)
      ? String(s.customerId).toLowerCase() === String(customerId).toLowerCase()
      : (normCustName && normalizeTextKey(s.customerName) === normCustName);
    if (!sameCustomer) return false;
    if (normalizeTextKey(s.customerType) !== normType) return false;
    return normalizeCountryKey(s.destinationCountry) === normDest;
  }) || null;
}

function computeMarginStats(it) {
  const inCurr = (it.inputCurrency || 'USD').toUpperCase();
  const outCurr = (it.currency || 'USD').toUpperCase();
  const inVal = Number(it.inputUnitPrice || 0);
  const outVal = Number(it.unitPrice || 0);
  const rate = Number(it.exchangeRate || 25450);

  let cost = inVal;
  if (inCurr === 'VND' && outCurr === 'USD') {
    cost = rate > 0 ? (inVal / rate) : 0;
  } else if (inCurr === 'USD' && outCurr === 'VND') {
    cost = inVal * rate;
  }

  if (cost <= 0) {
    return { valid: false, pct: -Infinity, diff: 0, inCurr, outCurr, rate };
  }

  const diff = outVal - cost;
  const pct = (diff / cost) * 100;
  return { valid: true, pct, diff, inCurr, outCurr, rate };
}

function renderSaleMarginCell(it) {
  const m = computeMarginStats(it);
  if (!m.valid) {
    return `<span class="slp-margin-pill is-neu">—</span>`;
  }

  const isPos = m.diff >= 0;
  const sign = isPos ? '+' : '';
  const pctStr = `${sign}${m.pct.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

  const subText = m.inCurr === m.outCurr
    ? (m.outCurr === 'VND'
        ? `${sign}${Math.round(m.diff).toLocaleString('vi-VN')} ₫`
        : `${sign}$${m.diff.toFixed(2)}`)
    : `TG ${m.rate.toLocaleString('vi-VN')}`;

  return `
    <div class="slp-margin-stack">
      <span class="slp-margin-pill ${isPos ? 'is-pos' : 'is-neg'}">${pctStr}</span>
      <span class="slp-margin-sub">${subText}</span>
    </div>
  `;
}

function getSortSVG(col) {
  if (sortCol !== col) {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`;
  }
  return sortDir === 'asc'
    ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>`
    : `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
}

// ─── Entry Point ──────────────────────────────────────────────────────────────
export async function renderSalePrices(container) {
  if (typeof saleDocCleanupFn === 'function') {
    saleDocCleanupFn();
    saleDocCleanupFn = null;
  }
  saleColumns = loadSavedSaleCols();
  activeFlowFilter = 'ALL';
  activeCustTypeFilter = 'ALL';
  activeSaleSupplierFilter = 'ALL';
  activeSaleCustomerFilter = 'ALL';
  activeSaleMarketFilter = 'ALL';
  salePage = 1;
  sortCol = '';
  sortDir = 'asc';
  const initVisCount = saleColumns.filter(c => c.visible).length;

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- UNIFIED TOOLBAR -->
      <div class="uwx-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="btnSalePriceAdd" class="uwx-btn uwx-btn-primary">
            <i data-lucide="plus"></i>
            <span>Thêm mới</span>
          </button>

          <span class="slp-tb-sep" aria-hidden="true"></span>

          <div class="uwx-seg" id="flowTabs" role="group" aria-label="Lọc luồng tiền tệ mua - bán">
            <button type="button" class="uwx-seg-item active" data-flow="ALL">Tất cả</button>
            <button type="button" class="uwx-seg-item" data-flow="VND_USD">VND → USD</button>
            <button type="button" class="uwx-seg-item" data-flow="USD_USD">USD → USD</button>
            <button type="button" class="uwx-seg-item" data-flow="USD_VND">USD → VND</button>
            <button type="button" class="uwx-seg-item" data-flow="VND_VND">VND → VND</button>
          </div>

          <select id="custTypeFilter" class="uwx-select slp-cust-select" aria-label="Lọc đối tượng khách hàng">
            <option value="ALL">Tất cả khách hàng</option>
            <option value="ParentCompany">Công ty Mẹ</option>
            <option value="ForeignBuyer">Khách Nước Ngoài</option>
            <option value="Domestic">Khách Nội Địa</option>
          </select>
        </div>

        <div class="uwx-tb-right">
          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="saleSearchInput" placeholder="Tìm mã SP, tên hàng, NCC, khách hàng…" aria-label="Tìm kiếm bảng giá bán ra" autocomplete="off">
            <button type="button" id="btnClearSaleSearch" class="uwx-search-clear" title="Xóa từ khóa" aria-label="Xóa từ khóa tìm kiếm">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <button type="button" id="btnSaleExportExcel" class="uwx-btn" title="Xuất bảng giá bán ra ra Excel">
            <i data-lucide="file-spreadsheet"></i>
            <span>Xuất Excel</span>
          </button>

          <div class="uwx-col-wrap" id="slpColWrap">
            <button type="button" id="btnSaleCols" class="uwx-btn uwx-col-btn" title="Tùy chọn hiển thị cột (tối thiểu ${SALE_MIN_VISIBLE_COLS} cột)" aria-label="Tùy chọn cột hiển thị" aria-expanded="false">
              <i data-lucide="columns-3"></i>
              <span>Cột</span>
              <span class="uwx-col-badge" id="slpColBadge">${initVisCount}/${saleColumns.length}</span>
            </button>
            <div class="uwx-col-popover" id="slpColPopover" role="dialog" aria-label="Tùy chọn cột bảng giá bán">
              <div class="uwx-col-head">
                <span>Cột hiển thị (tối thiểu ${SALE_MIN_VISIBLE_COLS})</span>
                <button type="button" class="uwx-col-toggle-all" id="btnSaleColsAll">Hiện tất cả</button>
              </div>
              <div class="uwx-col-list" id="slpColList"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="btnSaleColsReset">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="btnSaleColsDone">Xong</button>
              </div>
            </div>
          </div>

          <button type="button" id="btnSaleRefresh" class="uwx-btn uwx-btn-icon" title="Nạp lại dữ liệu" aria-label="Làm mới bảng giá bán ra">
            <i data-lucide="refresh-cw"></i>
          </button>
        </div>
      </div>

      <!-- VISUAL FILTER SUBBAR (NCC, KHÁCH HÀNG, THỊ TRƯỜNG) -->
      <div class="uwx-subbar">
        <div class="uwx-subbar-left">
          <select id="slpFilterSupplier" class="uwx-select" aria-label="Lọc theo Nhà cung cấp" title="Lọc theo Nhà cung cấp">
            <option value="ALL">Tất cả Nhà cung cấp</option>
          </select>

          <select id="slpFilterCustomer" class="uwx-select" aria-label="Lọc theo Khách hàng" title="Lọc theo Khách hàng">
            <option value="ALL">Tất cả Khách hàng</option>
          </select>

          <select id="slpFilterMarket" class="uwx-select" aria-label="Lọc theo Thị trường" title="Lọc theo Thị trường">
            <option value="ALL">Tất cả Thị trường</option>
          </select>
        </div>

        <div class="uwx-subbar-right">
          <button type="button" id="btnResetSaleFilters" class="uwx-btn uwx-btn-xs" style="display:none;" title="Xóa toàn bộ bộ lọc">
            <i data-lucide="rotate-ccw"></i>
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      <!-- FULL-HEIGHT DATA TABLE -->
      <div class="uwx-table-scroll">
        <table class="uwx-table slp-table" id="saleTable">
          <thead id="saleThead"></thead>
          <tbody id="saleTbody">
            <tr>
              <td colspan="${initVisCount + 2}" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">Đang nạp dữ liệu giá bán ra…</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- QUIET 1-LINE SALE PRICING LEDGER FOOTER -->
      <div class="uwx-ledger-foot" id="slpLedgerFoot"></div>

      <!-- PAGINATION BAR -->
      <div id="salePaginationBar"></div>
    </div>
  `;

  refreshIcons();
  updateSaleColBadge();
  renderSaleHeader();
  setupSaleEvents();
  await loadSalePrices();

  try {
    const raw = sessionStorage.getItem('xnk_pending_price_context');
    if (raw) {
      const ctx = JSON.parse(raw);
      if (ctx?.mode === 'sale') {
        sessionStorage.removeItem('xnk_pending_price_context');
        await openAddSaleModal(ctx);
      }
    }
  } catch {}
}

function updateSaleColBadge() {
  const visCount = saleColumns.filter(c => c.visible).length;
  const badge = document.getElementById('slpColBadge');
  const btn = document.getElementById('btnSaleCols');
  if (badge) badge.textContent = `${visCount}/${saleColumns.length}`;
  if (btn) {
    const isCustomized = saleColumns.some((c, i) => c.visible !== DEFAULT_SALE_COLUMNS[i].visible);
    btn.classList.toggle('is-customized', isCustomized);
  }
}

function renderSaleHeader() {
  const thead = document.getElementById('saleThead');
  if (!thead) return;
  const visCols = saleColumns.filter(c => c.visible);

  thead.innerHTML = `
    <tr>
      <th class="slp-col-stt">STT</th>
      ${visCols.map(col => {
        const styleParts = [];
        if (col.width) styleParts.push(`width:${col.width};`);
        if (col.minWidth) styleParts.push(`min-width:${col.minWidth};`);
        return `
          <th class="${col.sortable ? 'is-sortable' : ''} ${col.right ? 'uwx-th-right' : ''}" data-col="${col.key}" style="${styleParts.join(' ')}">
            <span class="uwx-th-content">
              <span>${esc(col.label)}</span>
              ${col.sortable ? `<span class="uwx-sort-ind ${sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(col.key)}</span>` : ''}
            </span>
          </th>
        `;
      }).join('')}
      <th class="uwx-col-actions slp-col-actions">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll('th.is-sortable').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.getAttribute('data-col');
      if (sortCol === col) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      else { sortCol = col; sortDir = 'asc'; }
      applySaleFilters(false);
    });
  });
}

function populateSaleFilterOptions() {
  const fillSelect = (id, label, counts, currentVal) => {
    const sel = document.getElementById(id);
    if (!sel) return currentVal;
    const sorted = Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], 'vi'));
    sel.innerHTML = `<option value="ALL">${label} (${sorted.length})</option>` +
      sorted.map(([name, cnt]) => `<option value="${esc(name)}">${esc(name)} (${cnt})</option>`).join('');
    const nextVal = counts.has(currentVal) ? currentVal : 'ALL';
    sel.value = nextVal;
    return nextVal;
  };

  const supCounts = new Map();
  const cusCounts = new Map();
  const mktCounts = new Map();

  salePricesList.forEach(it => {
    const sup = String(it.inputSupplierName || '').trim();
    if (sup) supCounts.set(sup, (supCounts.get(sup) || 0) + 1);
    const cus = String(it.customerName || '').trim();
    if (cus) cusCounts.set(cus, (cusCounts.get(cus) || 0) + 1);
    const mkt = formatCountryText(it.destinationCountry);
    if (mkt && mkt !== '—') mktCounts.set(mkt, (mktCounts.get(mkt) || 0) + 1);
  });

  activeSaleSupplierFilter = fillSelect('slpFilterSupplier', 'Tất cả Nhà cung cấp', supCounts, activeSaleSupplierFilter);
  activeSaleCustomerFilter = fillSelect('slpFilterCustomer', 'Tất cả Khách hàng', cusCounts, activeSaleCustomerFilter);
  activeSaleMarketFilter = fillSelect('slpFilterMarket', 'Tất cả Thị trường', mktCounts, activeSaleMarketFilter);
}

async function loadSalePrices() {
  try {
    const res = await api.get('/api/sale-prices');
    salePricesList = res.data || [];
    populateSaleFilterOptions();
    applySaleFilters(false);
  } catch {
    showToast('Lỗi khi tải bảng giá bán ra', 'error');
  }
}

function applySaleFilters(resetPage = true) {
  const searchInp = document.getElementById('saleSearchInput');
  const clearBtn = document.getElementById('btnClearSaleSearch');
  const resetBtn = document.getElementById('btnResetSaleFilters');
  const q = (searchInp?.value || '').toLowerCase().trim();
  clearBtn?.classList.toggle('visible', q.length > 0);

  const hasFilter = Boolean(
    q ||
    activeFlowFilter !== 'ALL' ||
    activeCustTypeFilter !== 'ALL' ||
    activeSaleSupplierFilter !== 'ALL' ||
    activeSaleCustomerFilter !== 'ALL' ||
    activeSaleMarketFilter !== 'ALL'
  );
  if (resetBtn) resetBtn.style.display = hasFilter ? 'inline-flex' : 'none';

  saleFilteredList = salePricesList.filter(it => {
    if (activeFlowFilter !== 'ALL') {
      const inCurr = (it.inputCurrency || 'USD').toUpperCase();
      const outCurr = (it.currency || 'USD').toUpperCase();
      const pair = `${inCurr}_${outCurr}`;
      if (pair !== activeFlowFilter) return false;
    }

    if (activeCustTypeFilter !== 'ALL') {
      const cType = (it.customerType || '').toLowerCase();
      if (cType !== activeCustTypeFilter.toLowerCase()) return false;
    }

    if (activeSaleSupplierFilter !== 'ALL' && String(it.inputSupplierName || '').trim() !== activeSaleSupplierFilter) {
      return false;
    }

    if (activeSaleCustomerFilter !== 'ALL' && String(it.customerName || '').trim() !== activeSaleCustomerFilter) {
      return false;
    }

    if (activeSaleMarketFilter !== 'ALL' && formatCountryText(it.destinationCountry) !== activeSaleMarketFilter) {
      return false;
    }

    if (q) {
      const textToSearch = [
        it.inputProductSku,
        it.inputProductName,
        it.inputCountryOfOrigin,
        formatCountryText(it.inputCountryOfOrigin),
        it.inputSupplierName,
        it.outputSku,
        it.outputProductName,
        it.customerName,
        it.destinationCountry,
        formatCountryText(it.destinationCountry),
        it.notes
      ].filter(Boolean).join(' ').toLowerCase();

      if (!textToSearch.includes(q)) return false;
    }

    return true;
  });

  if (sortCol) {
    saleFilteredList.sort((a, b) => {
      if (sortCol === 'inputUnitPrice' || sortCol === 'unitPrice') {
        const va = Number(a[sortCol] || 0);
        const vb = Number(b[sortCol] || 0);
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      if (sortCol === 'marginPct') {
        const ma = computeMarginStats(a).pct;
        const mb = computeMarginStats(b).pct;
        return sortDir === 'asc' ? ma - mb : mb - ma;
      }
      if (sortCol === 'effectiveDate') {
        const da = a.effectiveDate ? new Date(a.effectiveDate).getTime() : 0;
        const db = b.effectiveDate ? new Date(b.effectiveDate).getTime() : 0;
        return sortDir === 'asc' ? da - db : db - da;
      }
      const getSortText = (it) => {
        if (sortCol === 'destinationCountry') return formatCountryText(it.destinationCountry);
        if (sortCol === 'inputCountryOfOrigin') return formatCountryText(it.inputCountryOfOrigin);
        if (sortCol === 'customerFlow') {
          return `${formatCustomerTypeLabel(it.customerType)} ${(it.inputCurrency || 'USD').toUpperCase()} ${(it.currency || 'USD').toUpperCase()}`;
        }
        return String(it[sortCol] || '');
      };
      const va = getSortText(a);
      const vb = getSortText(b);
      const cmp = va.localeCompare(vb, 'vi', { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }

  if (resetPage) salePage = 1;
  renderSaleHeader();
  renderSaleTable(saleFilteredList);
}

function renderSaleLedgerFoot(items) {
  const foot = document.getElementById('slpLedgerFoot');
  if (!foot) return;
  let posCnt = 0;
  let negCnt = 0;
  items.forEach(it => {
    const m = computeMarginStats(it);
    if (!m.valid) return;
    if (m.diff >= 0) posCnt++;
    else negCnt++;
  });
  const custCnt = new Set(items.map(it => (it.customerName || '').trim()).filter(Boolean)).size;

  foot.innerHTML = `
    <div class="uwx-ledger-metrics">
      <span class="uwx-ledger-metric is-in">Tổng ánh xạ bán: <strong>${items.length}</strong></span>
      <span class="uwx-ledger-metric is-out">Biên dương: <strong>${posCnt}</strong></span>
      <span class="uwx-ledger-metric">Biên âm: <strong style="color:${negCnt > 0 ? 'var(--amis-red)' : 'var(--text-main)'};">${negCnt}</strong></span>
      <span class="uwx-ledger-metric">Khách hàng: <strong>${custCnt}</strong></span>
    </div>
    <span style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp dòng hoặc mã bán để xem lịch sử điều chỉnh giá bán</span>
  `;
}

function renderSaleTable(items) {
  const tbody = document.getElementById('saleTbody');
  if (!tbody) return;

  renderSaleLedgerFoot(items);

  const visCols = saleColumns.filter(c => c.visible);
  const totalColSpan = visCols.length + 2;
  const sliced = sliceMisaPage(items, salePage, salePageSize);
  salePage = sliced.page;

  if (sliced.total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${totalColSpan}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="inbox" style="width:28px; height:28px; opacity:0.45;"></i>
            <span class="uwx-empty-title">Chưa có dữ liệu giá bán ra phù hợp</span>
            <span class="uwx-empty-sub">Nhấn "Thêm mới" để thiết lập giá bán hoặc thay đổi điều kiện lọc</span>
          </div>
        </td>
      </tr>
    `;
    refreshIcons();
    renderMisaPagination('salePaginationBar', {
      total: 0,
      page: 1,
      pageSize: salePageSize,
      storageKey: 'xnk_sale_prices_page_size',
      label: 'bảng giá bán',
      scrollTarget: '.uwx-table-scroll',
      onPageChange: (p) => { salePage = p; renderSaleTable(saleFilteredList); },
      onPageSizeChange: (sz) => { salePageSize = sz; salePage = 1; renderSaleTable(saleFilteredList); }
    });
    return;
  }

  tbody.innerHTML = sliced.pageItems.map((it, idx) => {
    const inCurr = (it.inputCurrency || 'USD').toUpperCase();
    const outCurr = (it.currency || 'USD').toUpperCase();
    const custTypeLabel = formatCustomerTypeLabel(it.customerType);
    const custBadgeCls = getCustomerBadgeClass(it.customerType);
    const originText = formatCountryText(it.inputCountryOfOrigin);
    const destText = formatCountryText(it.destinationCountry);
    const idSafe = esc(it.id);

    const cellsHtml = visCols.map(col => {
      switch (col.key) {
        case 'inputProductSku':
          return `<td><span class="slp-sku-in">${esc(it.inputProductSku || '---')}</span></td>`;
        case 'inputProductName':
          return `<td><div class="slp-full-name" title="${esc(it.inputProductName || '')}">${esc(it.inputProductName || '---')}</div></td>`;
        case 'inputSupplierName':
          return `
            <td>
              ${it.inputSupplierName
                ? `<div class="slp-sup-name" title="${esc(it.inputSupplierName)}">${esc(it.inputSupplierName)}</div>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;
        case 'inputCountryOfOrigin':
          return `
            <td>
              ${originText !== '—'
                ? `<span class="slp-market-tag">${esc(originText)}</span>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;
        case 'inputUnitPrice':
          return `<td class="uwx-num-cell">${formatMoneyHtml(it.inputUnitPrice, inCurr, false)}</td>`;
        case 'outputSku':
          return `
            <td>
              <button type="button" class="slp-sku-out-btn" data-open-history="${idSafe}" title="Xem lịch sử điều chỉnh giá bán của mã ${esc(it.outputSku || '')}">
                ${esc(it.outputSku || '---')}
              </button>
            </td>
          `;
        case 'outputProductName':
          return `<td><div class="slp-full-name" title="${esc(it.outputProductName || it.outputSku || '')}">${esc(it.outputProductName || it.outputSku || '---')}</div></td>`;
        case 'customerName':
          return `<td><div class="slp-cust-name" title="${esc(it.customerName || '')}">${esc(it.customerName || '---')}</div></td>`;
        case 'customerFlow':
          return `
            <td>
              <div class="slp-cust-meta">
                ${custTypeLabel ? `<span class="slp-cust-badge ${custBadgeCls}">${esc(custTypeLabel)}</span>` : ''}
                <span class="slp-flow-tag">${esc(inCurr)} → ${esc(outCurr)}</span>
              </div>
            </td>
          `;
        case 'destinationCountry':
          return `
            <td>
              ${destText !== '—'
                ? `<span class="slp-market-tag">${esc(destText)}</span>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;
        case 'unitPrice':
          return `<td class="uwx-num-cell">${formatMoneyHtml(it.unitPrice, outCurr, true)}</td>`;
        case 'marginPct':
          return `<td class="uwx-num-cell">${renderSaleMarginCell(it)}</td>`;
        case 'effectiveDate':
          return `<td><span class="slp-date-cell">${formatDate(it.effectiveDate)}</span></td>`;
        case 'notes':
          return `
            <td>
              ${it.notes
                ? `<div class="slp-note-cell" title="${esc(it.notes)}">${esc(it.notes)}</div>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;
        default:
          return `<td></td>`;
      }
    }).join('');

    return `
      <tr data-id="${idSafe}">
        <td class="slp-col-stt">${(salePage - 1) * salePageSize + idx + 1}</td>
        ${cellsHtml}
        <td class="uwx-col-actions slp-col-actions">
          <div class="uwx-action-group">
            <button type="button" class="uwx-icon-btn" title="Điều chỉnh giá bán mới" aria-label="Điều chỉnh giá bán ${esc(it.outputSku || '')}" data-act="update" data-id="${idSafe}">
              <i data-lucide="square-pen"></i>
            </button>
            <button type="button" class="uwx-icon-btn" title="Lịch sử điều chỉnh giá" aria-label="Lịch sử giá bán ${esc(it.outputSku || '')}" data-act="history" data-id="${idSafe}">
              <i data-lucide="history"></i>
            </button>
            <button type="button" class="uwx-icon-btn is-danger" title="Xóa" aria-label="Xóa giá bán ${esc(it.outputSku || '')}" data-act="delete" data-id="${idSafe}">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  refreshIcons();

  tbody.querySelectorAll('[data-open-history]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.xnkOpenSaleHistoryModal(btn.getAttribute('data-open-history'));
    });
  });

  tbody.querySelectorAll('tr[data-id]').forEach(tr => {
    tr.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      window.xnkOpenSaleHistoryModal(tr.getAttribute('data-id'));
    });
  });

  tbody.querySelectorAll('[data-act]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-id');
      const act = btn.getAttribute('data-act');
      if (act === 'update') window.xnkOpenUpdateSaleModal(id);
      else if (act === 'history') window.xnkOpenSaleHistoryModal(id);
      else if (act === 'delete') window.xnkDeleteSalePrice(id);
    });
  });

  renderMisaPagination('salePaginationBar', {
    total: sliced.total,
    page: salePage,
    pageSize: salePageSize,
    storageKey: 'xnk_sale_prices_page_size',
    label: 'bảng giá bán',
    scrollTarget: '.uwx-table-scroll',
    onPageChange: (p) => { salePage = p; renderSaleTable(saleFilteredList); },
    onPageSizeChange: (sz) => { salePageSize = sz; salePage = 1; renderSaleTable(saleFilteredList); }
  });
}

function setupSaleEvents() {
  document.getElementById('btnSaleRefresh')?.addEventListener('click', loadSalePrices);
  document.getElementById('btnSalePriceAdd')?.addEventListener('click', () => openAddSaleModal());
  document.getElementById('btnSaleExportExcel')?.addEventListener('click', () => exportSaleToExcel());

  document.querySelectorAll('#flowTabs .uwx-seg-item').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#flowTabs .uwx-seg-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeFlowFilter = btn.getAttribute('data-flow');
      applySaleFilters(true);
    });
  });

  document.getElementById('custTypeFilter')?.addEventListener('change', (e) => {
    activeCustTypeFilter = e.target.value;
    applySaleFilters(true);
  });

  const searchInp = document.getElementById('saleSearchInput');
  const clearBtn = document.getElementById('btnClearSaleSearch');

  searchInp?.addEventListener('input', () => {
    applySaleFilters(true);
  });

  clearBtn?.addEventListener('click', () => {
    if (searchInp) {
      searchInp.value = '';
      searchInp.focus();
    }
    applySaleFilters(true);
  });

  document.getElementById('slpFilterSupplier')?.addEventListener('change', (e) => {
    activeSaleSupplierFilter = e.target.value || 'ALL';
    applySaleFilters(true);
  });
  document.getElementById('slpFilterCustomer')?.addEventListener('change', (e) => {
    activeSaleCustomerFilter = e.target.value || 'ALL';
    applySaleFilters(true);
  });
  document.getElementById('slpFilterMarket')?.addEventListener('change', (e) => {
    activeSaleMarketFilter = e.target.value || 'ALL';
    applySaleFilters(true);
  });
  document.getElementById('btnResetSaleFilters')?.addEventListener('click', () => {
    activeFlowFilter = 'ALL';
    activeCustTypeFilter = 'ALL';
    activeSaleSupplierFilter = 'ALL';
    activeSaleCustomerFilter = 'ALL';
    activeSaleMarketFilter = 'ALL';
    if (searchInp) searchInp.value = '';
    document.querySelectorAll('#flowTabs .uwx-seg-item').forEach(b => b.classList.toggle('active', b.getAttribute('data-flow') === 'ALL'));
    const cSel = document.getElementById('custTypeFilter'); if (cSel) cSel.value = 'ALL';
    const s1 = document.getElementById('slpFilterSupplier'); if (s1) s1.value = 'ALL';
    const s2 = document.getElementById('slpFilterCustomer'); if (s2) s2.value = 'ALL';
    const s3 = document.getElementById('slpFilterMarket'); if (s3) s3.value = 'ALL';
    applySaleFilters(true);
  });

  // Column Visibility Customizer (instant preview + localStorage persistence)
  const colBtn = document.getElementById('btnSaleCols');
  const colPop = document.getElementById('slpColPopover');
  const colList = document.getElementById('slpColList');

  const closePopover = () => {
    colPop?.classList.remove('open');
    colBtn?.setAttribute('aria-expanded', 'false');
  };

  const renderColCheckboxes = () => {
    if (!colList) return;
    renderDraggableColumnList(colList, saleColumns, (fromKey, toKey, insertAfter) => {
      if (!reorderColumnsInPlace(saleColumns, fromKey, toKey, insertAfter)) return;
      saveSaleCols(saleColumns);
      renderColCheckboxes();
      updateSaleColBadge();
      renderSaleHeader();
      renderSaleTable(saleFilteredList);
    });
  };

  colBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = !colPop?.classList.contains('open');
    if (opening) renderColCheckboxes();
    colPop?.classList.toggle('open', opening);
    colBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
  });

  colPop?.addEventListener('click', (e) => e.stopPropagation());

  colList?.addEventListener('change', (e) => {
    const cb = e.target.closest('input[type="checkbox"]');
    if (!cb) return;
    const checkedKeys = Array.from(colList.querySelectorAll('input[type="checkbox"]:checked')).map(i => i.value);
    if (checkedKeys.length < SALE_MIN_VISIBLE_COLS) {
      cb.checked = true;
      showToast(`Cần hiển thị tối thiểu ${SALE_MIN_VISIBLE_COLS} cột`, 'warning');
      return;
    }
    saleColumns.forEach(c => { c.visible = checkedKeys.includes(c.key); });
    saveSaleCols(saleColumns);
    updateSaleColBadge();
    renderSaleHeader();
    renderSaleTable(saleFilteredList);
  });

  document.getElementById('btnSaleColsAll')?.addEventListener('click', () => {
    saleColumns.forEach(c => { c.visible = true; });
    saveSaleCols(saleColumns);
    renderColCheckboxes();
    updateSaleColBadge();
    renderSaleHeader();
    renderSaleTable(saleFilteredList);
  });

  document.getElementById('btnSaleColsReset')?.addEventListener('click', () => {
    saleColumns = DEFAULT_SALE_COLUMNS.map(c => ({ ...c }));
    saveSaleCols(saleColumns);
    renderColCheckboxes();
    updateSaleColBadge();
    renderSaleHeader();
    renderSaleTable(saleFilteredList);
  });

  document.getElementById('btnSaleColsDone')?.addEventListener('click', closePopover);

  const onOutsideClick = (e) => {
    if (colPop?.classList.contains('open') && !e.target.closest('#slpColWrap')) {
      closePopover();
    }
  };
  const onEscKey = (e) => {
    if (e.key === 'Escape' && colPop?.classList.contains('open')) {
      closePopover();
    }
  };
  document.addEventListener('click', onOutsideClick);
  document.addEventListener('keydown', onEscKey);
  saleDocCleanupFn = () => {
    document.removeEventListener('click', onOutsideClick);
    document.removeEventListener('keydown', onEscKey);
  };
  window.registerRouteCleanup?.(() => {
    saleDocCleanupFn?.();
    saleDocCleanupFn = null;
  });
}

function exportSaleToExcel() {
  if (saleFilteredList.length === 0) {
    showToast('Không có dữ liệu để xuất', 'warning');
    return;
  }

  const headers = [
    "STT",
    "Mã SP Mua Vào",
    "Tên SP Mua Vào",
    "Nước Nhập Khẩu",
    "NCC (Nhà Cung Cấp)",
    "Giá Mua Nguồn",
    "Tiền Tệ Mua",
    "Mã Xuất Khẩu (Output)",
    "Tên Hàng Bán Ra",
    "Khách Hàng",
    "Phân Loại Khách",
    "Thị Trường Đến",
    "Giá Bán Ra",
    "Tiền Tệ Bán",
    "Tỷ Giá Tham Chiếu",
    "Ngày Hiệu Lực",
    "Ghi Chú"
  ];

  const rows = saleFilteredList.map((it, idx) => [
    idx + 1,
    it.inputProductSku || '',
    it.inputProductName || '',
    formatCountryText(it.inputCountryOfOrigin),
    it.inputSupplierName || '',
    Number(it.inputUnitPrice || 0),
    it.inputCurrency || 'USD',
    it.outputSku || '',
    it.outputProductName || '',
    it.customerName || '',
    formatCustomerTypeLabel(it.customerType) || it.customerType || '',
    formatCountryText(it.destinationCountry),
    Number(it.unitPrice || 0),
    it.currency || 'USD',
    it.exchangeRate || '',
    formatDate(it.effectiveDate),
    it.notes || ''
  ]);

  const dateStamp = new Date().toISOString().slice(0, 10);

  if (typeof window.XLSX !== 'undefined') {
    const wb = window.XLSX.utils.book_new();
    const ws = window.XLSX.utils.aoa_to_sheet([headers, ...rows]);
    ws['!cols'] = [
      { wch: 6 }, { wch: 14 }, { wch: 30 }, { wch: 15 }, { wch: 24 },
      { wch: 14 }, { wch: 11 }, { wch: 16 }, { wch: 28 }, { wch: 26 },
      { wch: 16 }, { wch: 15 }, { wch: 14 }, { wch: 11 }, { wch: 16 },
      { wch: 14 }, { wch: 26 }
    ];
    window.XLSX.utils.book_append_sheet(wb, ws, 'Bang_Gia_Ban_Ra');
    window.XLSX.writeFile(wb, `Bang_Gia_Ban_Ra_Xuat_Khau_${dateStamp}.xlsx`);
    showToast('Đã xuất file Excel bảng giá bán ra thành công!', 'success');
    return;
  }

  const csvContent = "\uFEFF" + [
    headers.map(h => `"${h.replace(/"/g, '""')}"`).join(","),
    ...rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(","))
  ].join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Bang_Gia_Ban_Ra_Xuat_Khau_${dateStamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Đã xuất file bảng giá bán ra thành công!', 'success');
}

// ─── Drawer 1: Thiết Lập Giá Bán Ra Mới ───────────────────────────────────────
async function openAddSaleModal(prefill = null) {
  let purchases = [];
  let customers = [];
  let existingSales = [];
  try {
    const [pRes, cRes, sRes] = await Promise.all([
      api.get('/api/purchase-prices'),
      api.get('/api/customers?pageSize=1000'),
      api.get('/api/sale-prices').catch(() => ({ data: [] }))
    ]);
    purchases = pRes.data?.items || pRes.data || [];
    customers = cRes.data?.items || cRes.items || cRes.data || [];
    existingSales = sRes.data?.items || sRes.data || [];
  } catch {}

  if (purchases.length === 0) {
    showToast('Cần có ít nhất 1 bản ghi giá mua vào trước khi thiết lập giá bán ra', 'warning');
    return;
  }

  const prefillCust = prefill?.partnerId
    ? customers.find(c => String(c.id).toLowerCase() === String(prefill.partnerId).toLowerCase())
    : null;

  const titleHtml = `
    <span class="slp-drawer-head">
      <span class="slp-sku-pill">Giá bán ra</span>
      <span class="slp-drawer-sub">Thiết lập giá bán &amp; ánh xạ mã xuất</span>
    </span>
  `;

  const content = `
    <div class="slp-form">
      ${prefill?.returnToShipment ? `
        <div class="slp-context-banner">
          <span>Bổ sung giá bán từ Lô hàng xuất khẩu${prefill.partnerName ? ` · <strong>${esc(prefill.partnerName)}</strong>` : ''}</span>
          <button type="button" id="btnBackToShipmentFromSale" class="slp-link-btn">
            <i data-lucide="arrow-left"></i>
            <span>Quay lại Lô hàng</span>
          </button>
        </div>
      ` : ''}

      <!-- 1. Khách hàng & Thị trường -->
      <div class="slp-section">
        <div class="slp-section-title">
          <i data-lucide="users"></i>
          <span>1. Khách hàng &amp; Thị trường xuất</span>
        </div>

        <div class="slp-field">
          <label class="slp-label is-req">Khách hàng (Đối tác)</label>
          <div id="spAddCustomerCombo"></div>
          <input type="text" id="spAddCustomerName" class="slp-input" placeholder="Nhập tên khách hàng..." style="margin-top:6px; display:none;">
        </div>

        <div class="slp-grid-2">
          <div class="slp-field">
            <label class="slp-label is-req">Phân loại đối tượng</label>
            <select id="spAddCustomerType" class="slp-select">
              <option value="ParentCompany">Công ty Mẹ (Tongkun Global)</option>
              <option value="ForeignBuyer" selected>Khách Nước Ngoài</option>
              <option value="Domestic">Khách Nội Địa VN</option>
            </select>
          </div>
          <div class="slp-field">
            <label class="slp-label">Thị trường / Nước đến</label>
            <input type="text" id="spAddDestCountry" class="slp-input" placeholder="VD: Trung Quốc, Đài Loan..." value="">
          </div>
        </div>
      </div>

      <!-- 2. Nguồn hàng mua vào -->
      <div class="slp-section">
        <div class="slp-section-title">
          <i data-lucide="package-search"></i>
          <span>2. Nguồn nguyên liệu mua vào</span>
        </div>

        <div class="slp-field">
          <label class="slp-label">Lọc theo Nhà cung cấp</label>
          <div id="spAddSupplierCombo"></div>
        </div>

        <div class="slp-field">
          <label class="slp-label is-req">Sản phẩm mua vào</label>
          <div id="spAddPurchaseCombo"></div>
        </div>
      </div>

      <!-- 3. Thông tin hàng bán ra -->
      <div class="slp-section">
        <div class="slp-section-title">
          <i data-lucide="arrow-right-left"></i>
          <span>3. Thông tin hàng bán ra (Ánh xạ xuất khẩu)</span>
        </div>

        <div class="slp-grid-2">
          <div class="slp-field">
            <label class="slp-label is-req">Mã bán ra (Output SKU)</label>
            <input type="text" id="spAddOutputSku" class="slp-input slp-input-sku" value="${esc(prefill?.keyword || '')}" placeholder="VD: VN905">
          </div>
          <div class="slp-field">
            <label class="slp-label is-req">Tên hàng hóa bán ra</label>
            <input type="text" id="spAddOutputName" class="slp-input" placeholder="Tên hàng xuất bán...">
          </div>
        </div>
      </div>

      <!-- 4. Đơn giá & Tiền tệ -->
      <div class="slp-section">
        <div class="slp-section-title">
          <i data-lucide="coins"></i>
          <span>4. Đơn giá, Tỷ giá &amp; Hiệu lực</span>
        </div>

        <div class="slp-grid-2">
          <div class="slp-field">
            <label class="slp-label is-req">Tiền tệ bán ra</label>
            <select id="spAddCurrency" class="slp-select">
              <option value="USD">USD ($)</option>
              <option value="VND">VND (₫)</option>
            </select>
          </div>
          <div class="slp-field">
            <label class="slp-label">Ngày hiệu lực</label>
            <input type="date" id="spAddEffectiveDate" class="slp-input" value="${new Date().toISOString().slice(0, 10)}">
          </div>
        </div>

        <div class="slp-grid-2">
          <div class="slp-field">
            <label class="slp-label slp-label-flex">
              <span>Giá mua vào (1 KG)</span>
              <span class="slp-lock-tag" title="Chỉ xem để đối chiếu">
                <i data-lucide="lock"></i>
                <span>Khóa</span>
              </span>
            </label>
            <input type="text" id="spAddLockedBuyPrice" class="slp-input slp-input-locked" value="—" readonly disabled>
          </div>
          <div class="slp-field">
            <label class="slp-label is-req slp-label-flex">
              <span>Đơn giá bán ra (1 KG)</span>
              <span id="spAddInlineMargin" class="slp-margin-inline"></span>
            </label>
            <input type="number" id="spAddUnitPrice" step="0.0001" min="0" class="slp-input slp-input-sell" placeholder="0.00">
          </div>
        </div>

        <div id="spAddRateRow" class="slp-rate-box" style="display:none;">
          <div class="slp-rate-top">
            <label class="slp-label is-req" style="margin:0;">Tỷ giá quy đổi (1 USD = ? VNĐ)</label>
            <input type="number" id="spAddExchangeRate" step="1" min="1" class="slp-input slp-rate-input" value="25450">
          </div>
          <div class="slp-rate-meta">
            <span>Giá vốn quy đổi: <strong id="spAddConvertedCost">---</strong></span>
            <span>Chênh lệch: <strong id="spAddMarginPreview">---</strong></span>
          </div>
        </div>

        <div class="slp-field">
          <label class="slp-label">Ghi chú</label>
          <textarea id="spAddNotes" class="slp-textarea" rows="2" placeholder="Điều kiện giao hàng (FOB/CIF), thanh toán..."></textarea>
        </div>
      </div>

      <div id="spAddValidationAlert" class="slp-alert-box" style="display:none;"></div>
    </div>
  `;

  const footer = `
    <div class="slp-drawer-footer">
      <button type="button" class="uwx-btn" onclick="window.closeModal()">Hủy</button>
      <button type="button" class="uwx-btn uwx-btn-primary" id="btnConfirmAddSale">
        <i data-lucide="check"></i>
        <span>Tạo giá bán ra</span>
      </button>
    </div>
  `;

  openModal(titleHtml, content, footer, { variant: 'drawer', width: '600px', staticBackdrop: true });
  refreshIcons();

  const custCustomInp = document.getElementById('spAddCustomerName');
  const destInp = document.getElementById('spAddDestCountry');
  const typeSel = document.getElementById('spAddCustomerType');
  const currencySel = document.getElementById('spAddCurrency');
  const lockedBuyInp = document.getElementById('spAddLockedBuyPrice');
  const unitPriceInp = document.getElementById('spAddUnitPrice');
  const inlineMarginEl = document.getElementById('spAddInlineMargin');
  const rateRow = document.getElementById('spAddRateRow');
  const exchangeRateInp = document.getElementById('spAddExchangeRate');
  const convertedCostEl = document.getElementById('spAddConvertedCost');
  const marginPreviewEl = document.getElementById('spAddMarginPreview');
  const saleAlertBox = document.getElementById('spAddValidationAlert');
  const confirmSaleBtn = document.getElementById('btnConfirmAddSale');

  document.getElementById('btnBackToShipmentFromSale')?.addEventListener('click', () => {
    closeModal();
    window.appNavigateTo?.('shipment-form', prefill?.shipmentId || null);
  });

  const customerOptions = [
    ...customers.map(c => {
      const name = c.companyName || c.name || '';
      const country = c.country ? formatCountryText(c.country) : '';
      return {
        value: String(c.id),
        label: name,
        sublabel: country !== '—' ? country : '',
        displayLabel: country && country !== '—' ? `${name} (${country})` : name,
        searchText: `${name} ${c.country || ''} ${country}`,
        raw: c
      };
    }),
    {
      value: 'CUSTOM_OTHER',
      label: '+ Nhập khách hàng khác...',
      isSpecial: true,
      searchText: 'nhap khac other'
    }
  ];

  const supplierNameList = Array.from(new Set(
    purchases.map(p => (p.supplierName || '').trim()).filter(Boolean)
  )).sort((a, b) => a.localeCompare(b));

  const supplierFilterOptions = [
    { value: '', label: 'Tất cả nhà cung cấp', displayLabel: 'Tất cả nhà cung cấp', searchText: 'tat ca all' },
    ...supplierNameList.map(name => {
      const cnt = purchases.filter(p => (p.supplierName || '').trim() === name).length;
      return {
        value: name,
        label: name,
        rightText: `${cnt} SP`,
        displayLabel: name,
        searchText: name
      };
    })
  ];

  let custCombo = null;
  let supFilterCombo = null;
  let purchaseCombo = null;

  const getSaleKeyValues = () => {
    const purchasePriceId = purchaseCombo?.getValue() || '';
    const custVal = custCombo?.getValue() || '';
    const custOpt = custCombo?.getOption();
    const isCustomCust = custVal === 'CUSTOM_OTHER';
    const customerId = (!isCustomCust && custVal) ? custVal : null;
    const customerName = isCustomCust
      ? (custCustomInp?.value.trim() || '')
      : (custOpt?.raw?.companyName || custOpt?.raw?.name || '');
    const customerType = typeSel?.value || 'ForeignBuyer';
    const destinationCountry = destInp?.value.trim() || '';
    return { purchasePriceId, isCustomCust, customerId, customerName, customerType, destinationCountry };
  };

  const isAlreadyPricedForCustomer = (purchaseItem, custInfo) => {
    if (!custInfo.customerId && !custInfo.customerName) return false;
    const normCustId = String(custInfo.customerId || '').toLowerCase();
    const normCustName = String(custInfo.customerName || '').trim().toLowerCase();
    const pId = String(purchaseItem.id || '').toLowerCase();

    return existingSales.some(s => {
      if (String(s.purchasePriceId || '').toLowerCase() !== pId) return false;
      const sCustId = String(s.customerId || '').toLowerCase();
      const sCustName = String(s.customerName || '').trim().toLowerCase();
      if (normCustId && sCustId && normCustId === sCustId) return true;
      if (normCustName && sCustName && normCustName === sCustName) return true;
      return false;
    });
  };

  const buildAvailablePurchaseOptions = () => {
    const custInfo = getSaleKeyValues();
    if (!custInfo.customerId && !custInfo.customerName) return [];
    const selectedSup = supFilterCombo?.getValue() || '';

    return purchases
      .filter(p => {
        if (selectedSup && (p.supplierName || '').trim() !== selectedSup) return false;
        if (isAlreadyPricedForCustomer(p, custInfo)) return false;
        return true;
      })
      .map(p => {
        const curr = String(p.currency || 'USD').toUpperCase();
        const priceTxt = curr === 'VND'
          ? `${Math.round(Number(p.unitPrice || 0)).toLocaleString('vi-VN')} ₫/kg`
          : `$${Number(p.unitPrice || 0).toFixed(2)}/kg`;
        const countryText = p.countryOfOrigin ? formatCountryText(p.countryOfOrigin) : '';
        const subParts = [p.supplierName, countryText !== '—' ? countryText : ''].filter(Boolean);
        return {
          value: String(p.id),
          label: `${p.productSku} — ${p.productName}`,
          sublabel: subParts.join(' · '),
          rightText: priceTxt,
          displayLabel: `[${p.productSku}] ${p.productName}`,
          searchText: `${p.productSku || ''} ${p.productName || ''} ${p.supplierName || ''} ${p.countryOfOrigin || ''} ${countryText}`,
          raw: p
        };
      });
  };

  const setMarginDisplay = (el, txt, isPos) => {
    if (!el) return;
    el.textContent = txt;
    el.classList.toggle('is-pos', Boolean(txt) && isPos);
    el.classList.toggle('is-neg', Boolean(txt) && !isPos);
  };

  const updatePriceAndMarginPreview = () => {
    const pOpt = purchaseCombo?.getOption();
    const p = pOpt?.raw || null;

    if (!p) {
      if (lockedBuyInp) lockedBuyInp.value = '—';
      setMarginDisplay(inlineMarginEl, '', true);
      if (rateRow) rateRow.style.display = 'none';
      return;
    }

    const inCurr = String(p.currency || 'USD').toUpperCase();
    const inPrice = Number(p.unitPrice || 0);
    if (lockedBuyInp) {
      lockedBuyInp.value = inCurr === 'VND'
        ? `${Math.round(inPrice).toLocaleString('vi-VN')} ₫ / kg`
        : `$${inPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} / kg`;
    }

    const outCurr = currencySel.value;
    const sVal = parseFloat(unitPriceInp.value);
    const hasSaleVal = !isNaN(sVal) && sVal > 0;
    const isCross = inCurr !== outCurr;

    if (isCross) {
      rateRow.style.display = 'flex';
      const rate = parseFloat(exchangeRateInp.value) || 25450;
      if (inCurr === 'VND' && outCurr === 'USD') {
        const costUSD = rate > 0 ? (inPrice / rate) : 0;
        convertedCostEl.textContent = `$${costUSD.toFixed(3)} / kg`;
        if (hasSaleVal && costUSD > 0) {
          const diff = sVal - costUSD;
          const pct = (diff / costUSD) * 100;
          const isPos = diff >= 0;
          const txt = `${isPos ? '+' : ''}$${diff.toFixed(2)} (${isPos ? '+' : ''}${pct.toFixed(1)}%)`;
          setMarginDisplay(marginPreviewEl, txt, isPos);
          setMarginDisplay(inlineMarginEl, txt, isPos);
        } else {
          setMarginDisplay(marginPreviewEl, '---', true);
          marginPreviewEl?.classList.remove('is-pos', 'is-neg');
          setMarginDisplay(inlineMarginEl, '', true);
        }
      } else if (inCurr === 'USD' && outCurr === 'VND') {
        const costVND = inPrice * rate;
        convertedCostEl.textContent = `${Math.round(costVND).toLocaleString('vi-VN')} ₫ / kg`;
        if (hasSaleVal && costVND > 0) {
          const diff = sVal - costVND;
          const pct = (diff / costVND) * 100;
          const isPos = diff >= 0;
          const txt = `${isPos ? '+' : ''}${Math.round(diff).toLocaleString('vi-VN')} ₫ (${isPos ? '+' : ''}${pct.toFixed(1)}%)`;
          setMarginDisplay(marginPreviewEl, txt, isPos);
          setMarginDisplay(inlineMarginEl, txt, isPos);
        } else {
          setMarginDisplay(marginPreviewEl, '---', true);
          marginPreviewEl?.classList.remove('is-pos', 'is-neg');
          setMarginDisplay(inlineMarginEl, '', true);
        }
      }
    } else {
      rateRow.style.display = 'none';
      if (hasSaleVal && inPrice > 0) {
        const diff = sVal - inPrice;
        const pct = (diff / inPrice) * 100;
        const isPos = diff >= 0;
        const diffStr = outCurr === 'VND'
          ? `${isPos ? '+' : ''}${Math.round(diff).toLocaleString('vi-VN')} ₫`
          : `${isPos ? '+' : ''}$${diff.toFixed(2)}`;
        setMarginDisplay(inlineMarginEl, `${diffStr} (${isPos ? '+' : ''}${pct.toFixed(1)}%)`, isPos);
      } else {
        setMarginDisplay(inlineMarginEl, '', true);
      }
    }
  };

  const validateSaleState = () => {
    const { purchasePriceId, customerId, customerName, customerType, destinationCountry } = getSaleKeyValues();
    let dupSale = null;
    if (purchasePriceId && customerName) {
      dupSale = findDuplicateSalePrice({ purchasePriceId, customerId, customerName, customerType, destinationCountry });
    }

    if (saleAlertBox) {
      if (dupSale) {
        const curPrice = dupSale.currency === 'VND'
          ? `${Number(dupSale.unitPrice).toLocaleString('vi-VN')} ₫`
          : `$${Number(dupSale.unitPrice).toFixed(2)}`;
        saleAlertBox.style.display = 'flex';
        saleAlertBox.innerHTML = `
          <i data-lucide="alert-circle"></i>
          <div style="flex:1; min-width:0;">
            <div>Khách hàng <strong>${esc(customerName)}</strong> đã có giá bán cho mã <strong>${esc(dupSale.inputProductSku)}</strong> → <strong>${esc(dupSale.outputSku)}</strong> (${curPrice}/kg).</div>
            <div style="margin-top:8px;">
              <button type="button" id="btnSwitchToUpdateSale" class="uwx-btn uwx-btn-xs">
                <i data-lucide="square-pen"></i>
                <span>Mở Điều chỉnh giá</span>
              </button>
            </div>
          </div>
        `;
        refreshIcons();
        document.getElementById('btnSwitchToUpdateSale')?.addEventListener('click', () => {
          closeModal();
          window.xnkOpenUpdateSaleModal(dupSale.id);
        });
      } else {
        saleAlertBox.style.display = 'none';
        saleAlertBox.innerHTML = '';
      }
    }

    if (confirmSaleBtn) {
      confirmSaleBtn.disabled = Boolean(dupSale);
    }

    return dupSale;
  };

  const refreshPurchaseOptions = () => {
    const custInfo = getSaleKeyValues();
    const hasCust = Boolean(custInfo.customerId || custInfo.customerName);
    if (!hasCust) {
      purchaseCombo.setOptions([], { preserveValue: false });
      purchaseCombo.setDisabled(true, 'Chọn khách hàng trước...');
    } else {
      const opts = buildAvailablePurchaseOptions();
      purchaseCombo.setDisabled(false, opts.length ? `Chọn sản phẩm mua vào (${opts.length} mã)...` : 'Khách hàng này đã có đủ giá bán cho các SP của NCC này');
      purchaseCombo.setOptions(opts, {
        preserveValue: true,
        newEmptyText: 'Khách hàng này đã có giá bán cho tất cả sản phẩm phù hợp'
      });
    }
    updatePriceAndMarginPreview();
    validateSaleState();
  };

  const applyCustomerMeta = (custObj) => {
    if (!custObj) return;
    const name = custObj.companyName || custObj.name || '';
    const country = custObj.country || 'Việt Nam';
    if (destInp) destInp.value = country;
    if (typeSel) {
      const lCountry = country.toLowerCase();
      const lName = name.toLowerCase();
      if (lName.includes('tongkun') || lName.includes('cty mẹ') || lName.includes('mẹ')) {
        typeSel.value = 'ParentCompany';
      } else if (lCountry.includes('viet') || lCountry.includes('vn')) {
        typeSel.value = 'Domestic';
      } else {
        typeSel.value = 'ForeignBuyer';
      }
    }
  };

  custCombo = createSaleCombo(document.getElementById('spAddCustomerCombo'), {
    placeholder: 'Chọn khách hàng...',
    searchPlaceholder: 'Tìm tên khách hàng, quốc gia...',
    emptyText: 'Không tìm thấy khách hàng',
    options: customerOptions,
    value: prefillCust ? String(prefillCust.id) : '',
    onChange: (opt, val) => {
      if (val === 'CUSTOM_OTHER') {
        custCustomInp.style.display = 'block';
        custCustomInp.value = '';
        custCustomInp.focus();
      } else {
        custCustomInp.style.display = 'none';
        custCustomInp.value = opt?.raw?.companyName || opt?.raw?.name || '';
        applyCustomerMeta(opt?.raw);
      }
      refreshPurchaseOptions();
    }
  });

  supFilterCombo = createSaleCombo(document.getElementById('spAddSupplierCombo'), {
    placeholder: 'Tất cả nhà cung cấp',
    searchPlaceholder: 'Tìm nhà cung cấp...',
    emptyText: 'Không tìm thấy nhà cung cấp',
    options: supplierFilterOptions,
    value: '',
    onChange: () => {
      refreshPurchaseOptions();
    }
  });

  purchaseCombo = createSaleCombo(document.getElementById('spAddPurchaseCombo'), {
    placeholder: 'Chọn khách hàng trước...',
    searchPlaceholder: 'Tìm mã SKU, tên sản phẩm, NCC...',
    emptyText: 'Không có sản phẩm phù hợp',
    options: [],
    disabled: !prefillCust,
    onChange: (opt) => {
      const p = opt?.raw;
      if (p) {
        if (currencySel && p.currency) {
          currencySel.value = String(p.currency).toUpperCase() === 'VND' ? 'VND' : 'USD';
        }
        const outNameInp = document.getElementById('spAddOutputName');
        if (outNameInp && !outNameInp.value.trim() && p.productName) {
          outNameInp.value = p.productName;
        }
      }
      updatePriceAndMarginPreview();
      validateSaleState();
    }
  });

  if (prefillCust) {
    applyCustomerMeta(prefillCust);
    refreshPurchaseOptions();
  }

  custCustomInp?.addEventListener('input', refreshPurchaseOptions);
  currencySel?.addEventListener('change', updatePriceAndMarginPreview);
  unitPriceInp?.addEventListener('input', updatePriceAndMarginPreview);
  exchangeRateInp?.addEventListener('input', updatePriceAndMarginPreview);
  typeSel?.addEventListener('change', validateSaleState);
  destInp?.addEventListener('input', validateSaleState);

  document.getElementById('btnConfirmAddSale')?.addEventListener('click', async () => {
    const outputSku = document.getElementById('spAddOutputSku').value.trim();
    const outputProductName = document.getElementById('spAddOutputName').value.trim();
    const { purchasePriceId, isCustomCust, customerId, customerName, customerType, destinationCountry } = getSaleKeyValues();
    const currency = currencySel.value;
    const unitPrice = parseFloat(unitPriceInp.value);
    const exchangeRate = rateRow.style.display !== 'none' ? parseFloat(exchangeRateInp.value) : null;
    const effectiveDate = document.getElementById('spAddEffectiveDate').value;
    const notes = document.getElementById('spAddNotes').value;

    if (!customerName) {
      showToast('Vui lòng chọn hoặc nhập khách hàng', 'warning');
      if (isCustomCust) custCustomInp?.focus();
      else custCombo?.focus();
      return;
    }
    if (!purchasePriceId) {
      showToast('Vui lòng chọn sản phẩm mua vào', 'warning');
      purchaseCombo?.focus();
      return;
    }
    if (!outputSku) {
      showToast('Vui lòng nhập mã bán ra (Output SKU)', 'warning');
      document.getElementById('spAddOutputSku')?.focus();
      return;
    }
    const dupSale = validateSaleState();
    if (dupSale) {
      showToast('Khách hàng đã có giá bán cho mặt hàng này!', 'warning');
      return;
    }
    if (isNaN(unitPrice) || unitPrice < 0) {
      showToast('Đơn giá bán ra không hợp lệ', 'warning');
      unitPriceInp?.focus();
      return;
    }

    try {
      await api.post('/api/sale-prices', {
        purchasePriceId,
        outputSku: outputSku.toUpperCase(),
        outputProductName: outputProductName || null,
        customerId,
        customerName: customerName || null,
        customerType: customerType || null,
        destinationCountry: destinationCountry || null,
        currency,
        unitPrice,
        exchangeRate,
        notes: notes.trim() || null,
        effectiveDate: effectiveDate ? new Date(effectiveDate).toISOString() : new Date().toISOString(),
        isPriceAdjustment: false
      });
      showToast('Đã thiết lập giá bán ra thành công!', 'success');
      closeModal();
      await loadSalePrices();
      if (prefill?.returnToShipment) {
        window.appNavigateTo?.('shipment-form', prefill.shipmentId || null);
      }
    } catch {
      // api.post đã hiển thị chi tiết lỗi từ server
    }
  });
}

// ─── Drawer 2: Điều Chỉnh Giá Bán Ra ─────────────────────────────────────────
window.xnkOpenUpdateSaleModal = async function(id) {
  let item = null;
  try {
    const res = await api.get(`/api/sale-prices/${id}`);
    item = res.data;
  } catch {
    showToast('Lỗi khi tải thông tin giá bán', 'error');
    return;
  }

  const inCurr = String(item.inputCurrency || 'USD').toUpperCase();
  const outCurr = String(item.currency || 'USD').toUpperCase();
  const isCross = inCurr !== outCurr;

  const curSaleFormatted = outCurr === 'VND'
    ? `${Number(item.unitPrice).toLocaleString('vi-VN')} ₫`
    : `$${Number(item.unitPrice).toFixed(2)}`;

  const refCostFormatted = inCurr === 'VND'
    ? `${Number(item.inputUnitPrice || 0).toLocaleString('vi-VN')} ₫`
    : `$${Number(item.inputUnitPrice || 0).toFixed(2)}`;

  const titleHtml = `
    <span class="slp-drawer-head">
      <span class="slp-sku-pill">${esc(item.outputSku)}</span>
      <span class="slp-drawer-sub">Điều chỉnh giá bán ra</span>
    </span>
  `;

  const content = `
    <div class="slp-form">
      <!-- Mapping & Current Price Summary Card -->
      <div class="slp-summary-card">
        <div class="slp-map-row">
          <span class="slp-sku-in">Mua vào: ${esc(item.inputProductSku)}</span>
          ${item.inputCountryOfOrigin ? `<span>· ${esc(formatCountryText(item.inputCountryOfOrigin))}</span>` : ''}
          ${item.inputSupplierName ? `<span>· ${esc(item.inputSupplierName)}</span>` : ''}
          <span class="slp-map-arrow"><i data-lucide="arrow-right"></i></span>
          <span class="slp-sku-pill">Bán ra: ${esc(item.outputSku)}</span>
        </div>

        <div class="slp-summary-title">${esc(item.outputProductName || item.outputSku)}</div>

        <div class="slp-summary-meta">
          <span>Khách hàng: <strong>${esc(item.customerName || '---')}</strong></span>
          ${item.customerType ? `<span class="slp-cust-badge ${getCustomerBadgeClass(item.customerType)}">${esc(formatCustomerTypeLabel(item.customerType))}</span>` : ''}
          ${item.destinationCountry ? `<span>· Thị trường: <strong>${esc(formatCountryText(item.destinationCountry))}</strong></span>` : ''}
        </div>

        <div class="slp-summary-prices">
          <div class="slp-sum-kv">
            <span class="slp-sum-lbl">Giá vốn tham chiếu</span>
            <span class="slp-sum-val">${refCostFormatted}<small>/kg</small></span>
          </div>
          <div class="slp-sum-kv">
            <span class="slp-sum-lbl">Giá bán hiện tại</span>
            <span class="slp-sum-val is-sale">${curSaleFormatted}<small>/kg</small></span>
          </div>
        </div>
      </div>

      <!-- Adjustment Form Section -->
      <div class="slp-section">
        <div class="slp-section-title">
          <i data-lucide="sliders-horizontal"></i>
          <span>Thông tin mức giá bán mới</span>
        </div>

        <div class="slp-grid-2">
          <div class="slp-field">
            <label class="slp-label is-req">Tiền tệ</label>
            <select id="spUpdCurrency" class="slp-select">
              <option value="USD" ${outCurr === 'USD' ? 'selected' : ''}>USD ($ - Đô la Mỹ)</option>
              <option value="VND" ${outCurr === 'VND' ? 'selected' : ''}>VND (₫ - Đồng Việt Nam)</option>
            </select>
          </div>
          <div class="slp-field">
            <label class="slp-label is-req slp-label-flex">
              <span>Đơn giá bán mới (1 KG)</span>
              <span id="spUpdInlineMargin" class="slp-margin-inline"></span>
            </label>
            <input type="number" id="spUpdUnitPrice" step="0.0001" min="0" class="slp-input slp-input-sell" value="${item.unitPrice}">
          </div>
        </div>

        <div id="spUpdRateRow" class="slp-rate-box" style="display:${isCross ? 'flex' : 'none'};">
          <div class="slp-rate-top">
            <label class="slp-label is-req" style="margin:0;">Tỷ giá Hải quan / Quy đổi tham chiếu</label>
            <input type="number" id="spUpdExchangeRate" step="1" min="1" class="slp-input slp-rate-input" value="${item.exchangeRate || 25450}">
          </div>
        </div>

        <div class="slp-field">
          <label class="slp-label is-req">Ngày bắt đầu áp dụng mức giá mới</label>
          <input type="date" id="spUpdEffectiveDate" class="slp-input" value="${new Date().toISOString().slice(0, 10)}">
        </div>

        <div class="slp-field">
          <label class="slp-label">Lý do điều chỉnh giá bán ra</label>
          <textarea id="spUpdNotes" class="slp-textarea" rows="2" placeholder="VD: Điều chỉnh giá bán theo biến động thị trường xuất khẩu..."></textarea>
        </div>
      </div>

      <!-- Data Integrity Notice -->
      <div class="slp-integrity-note">
        <i data-lucide="shield-check"></i>
        <div>
          Mức giá bán cũ (<strong>${curSaleFormatted}</strong>) sẽ được lưu lại vào <strong>Lịch sử giá bán</strong>. Tờ khai xuất khẩu và hóa đơn cũ đã chốt giữ nguyên giá bán lịch sử.
        </div>
      </div>
    </div>
  `;

  const footer = `
    <div class="slp-drawer-footer">
      <button type="button" class="uwx-btn" onclick="window.closeModal()">Hủy bỏ</button>
      <button type="button" class="uwx-btn uwx-btn-primary" id="btnConfirmUpdSale">
        <i data-lucide="check"></i>
        <span>Lưu mức giá mới</span>
      </button>
    </div>
  `;

  openModal(titleHtml, content, footer, { variant: 'drawer', width: '560px', staticBackdrop: true });
  refreshIcons();

  const currSel = document.getElementById('spUpdCurrency');
  const priceInp = document.getElementById('spUpdUnitPrice');
  const rateRow = document.getElementById('spUpdRateRow');
  const rateInp = document.getElementById('spUpdExchangeRate');
  const updMarginEl = document.getElementById('spUpdInlineMargin');

  const syncUpdMargin = () => {
    const selCurr = currSel.value;
    const isNowCross = inCurr !== selCurr;
    rateRow.style.display = isNowCross ? 'flex' : 'none';

    const sVal = parseFloat(priceInp.value);
    const inVal = Number(item.inputUnitPrice || 0);
    const rate = parseFloat(rateInp?.value) || 25450;

    let cost = inVal;
    if (inCurr === 'VND' && selCurr === 'USD') cost = rate > 0 ? inVal / rate : 0;
    else if (inCurr === 'USD' && selCurr === 'VND') cost = inVal * rate;

    if (!isNaN(sVal) && sVal > 0 && cost > 0 && updMarginEl) {
      const diff = sVal - cost;
      const pct = (diff / cost) * 100;
      const isPos = diff >= 0;
      updMarginEl.textContent = `${isPos ? '+' : ''}${pct.toFixed(1)}%`;
      updMarginEl.classList.toggle('is-pos', isPos);
      updMarginEl.classList.toggle('is-neg', !isPos);
    } else if (updMarginEl) {
      updMarginEl.textContent = '';
      updMarginEl.classList.remove('is-pos', 'is-neg');
    }
  };

  currSel?.addEventListener('change', syncUpdMargin);
  priceInp?.addEventListener('input', syncUpdMargin);
  rateInp?.addEventListener('input', syncUpdMargin);
  syncUpdMargin();

  document.getElementById('btnConfirmUpdSale')?.addEventListener('click', async () => {
    const currency = currSel.value;
    const unitPrice = parseFloat(priceInp.value);
    const exchangeRate = rateRow.style.display !== 'none' ? parseFloat(rateInp.value) : null;
    const effectiveDate = document.getElementById('spUpdEffectiveDate').value;
    const notes = document.getElementById('spUpdNotes').value;

    if (isNaN(unitPrice) || unitPrice < 0) {
      showToast('Đơn giá bán mới không hợp lệ', 'warning');
      return;
    }

    try {
      await api.post('/api/sale-prices', {
        purchasePriceId: item.purchasePriceId,
        outputSku: item.outputSku,
        outputProductName: item.outputProductName,
        customerId: item.customerId || null,
        customerName: item.customerName,
        customerType: item.customerType,
        destinationCountry: item.destinationCountry,
        currency,
        unitPrice,
        exchangeRate,
        notes: notes.trim() || `Điều chỉnh từ ${item.unitPrice} sang ${unitPrice}`,
        effectiveDate: effectiveDate ? new Date(effectiveDate).toISOString() : new Date().toISOString(),
        isPriceAdjustment: true
      });
      showToast('Đã lưu mức giá bán mới và bảo lưu giá cũ vào lịch sử!', 'success');
      closeModal();
      if (document.getElementById('saleTbody')) await loadSalePrices();
      window.dispatchEvent(new CustomEvent('xnk:pricing-updated'));
    } catch {
      // api.post đã hiển thị lỗi chi tiết
    }
  });
};

// ─── Drawer 3: Lịch Sử Biến Động Giá Bán Ra ───────────────────────────────────
window.xnkOpenSaleHistoryModal = async function(id) {
  let item = null;
  try {
    const res = await api.get(`/api/sale-prices/${id}`);
    item = res.data;
  } catch {
    showToast('Lỗi khi tải lịch sử giá bán', 'error');
    return;
  }

  const rawHistory = Array.isArray(item.history) && item.history.length ? item.history : [item];
  const history = [...rawHistory].sort((a, b) => {
    if (Boolean(a.isActive) !== Boolean(b.isActive)) return a.isActive ? -1 : 1;
    const effDiff = new Date(b.effectiveDate || 0).getTime() - new Date(a.effectiveDate || 0).getTime();
    if (effDiff !== 0) return effDiff;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
  const inCurr = String(item.inputCurrency || 'USD').toUpperCase();
  const outCurr = String(item.currency || 'USD').toUpperCase();

  const curSaleTxt = outCurr === 'VND'
    ? `${Math.round(Number(item.unitPrice || 0)).toLocaleString('vi-VN')} ₫`
    : `$${Number(item.unitPrice || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

  const refCostTxt = inCurr === 'VND'
    ? `${Math.round(Number(item.inputUnitPrice || 0)).toLocaleString('vi-VN')} ₫`
    : `$${Number(item.inputUnitPrice || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

  const titleHtml = `
    <span class="slp-drawer-head">
      <span class="slp-sku-pill">${esc(item.outputSku)}</span>
      <span class="slp-drawer-sub">Lịch sử giá bán ra</span>
    </span>
  `;

  const timelineHtml = history.map((h, idx) => {
    const isActive = Boolean(h.isActive);
    const hCurr = String(h.currency || 'USD').toUpperCase();
    const hVal = Number(h.unitPrice || 0);
    const priceFormatted = hCurr === 'VND'
      ? `${Math.round(hVal).toLocaleString('vi-VN')} ₫`
      : `$${hVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

    const prev = history[idx + 1];
    let deltaHtml = '';
    if (prev && String(prev.currency || 'USD').toUpperCase() === hCurr) {
      const d = hVal - Number(prev.unitPrice || 0);
      if (Math.abs(d) > 0.0001) {
        const sign = d > 0 ? '+' : '-';
        const dTxt = hCurr === 'VND'
          ? `${sign}${Math.round(Math.abs(d)).toLocaleString('vi-VN')} ₫`
          : `${sign}$${Math.abs(d).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
        deltaHtml = `<span class="slp-delta ${d > 0 ? 'is-up' : 'is-down'}">${dTxt}</span>`;
      }
    }

    return `
      <div class="slp-audit-row ${isActive ? 'is-active' : ''}">
        <div class="slp-audit-dot"></div>
        <div class="slp-audit-main">
          <div class="slp-audit-top">
            <div class="slp-audit-price-grp">
              <span class="slp-audit-price">${priceFormatted}<span>/kg</span></span>
              ${deltaHtml}
              ${isActive
                ? '<span class="slp-active-badge">Đang áp dụng</span>'
                : '<span class="slp-old-badge">Giá cũ</span>'}
            </div>
            <span class="slp-audit-date">${formatDate(h.effectiveDate)}</span>
          </div>
          <div class="slp-audit-sub">
            <span>Người cập nhật: <strong>${esc(h.createdBy || 'Hệ thống')}</strong></span>
            <span>·</span>
            <span>Lưu lúc: ${formatDate(h.createdAt)}</span>
            ${h.exchangeRate ? `<span>· Tỷ giá: <strong>${Number(h.exchangeRate).toLocaleString('vi-VN')}</strong></span>` : ''}
          </div>
          ${h.notes ? `<div class="slp-audit-note">${esc(h.notes)}</div>` : ''}
        </div>
      </div>
    `;
  }).join('');

  const content = `
    <div class="slp-hist-root">
      <!-- Mapping Summary Card -->
      <div class="slp-summary-card">
        <div class="slp-map-row">
          <span class="slp-sku-in">${esc(item.inputProductSku)}</span>
          ${item.inputCountryOfOrigin ? `<span>· ${esc(formatCountryText(item.inputCountryOfOrigin))}</span>` : ''}
          ${item.inputSupplierName ? `<span>· ${esc(item.inputSupplierName)}</span>` : ''}
          <span class="slp-map-arrow"><i data-lucide="arrow-right"></i></span>
          <span class="slp-sku-pill">${esc(item.outputSku)}</span>
        </div>

        <div class="slp-summary-title">${esc(item.outputProductName || item.outputSku)}</div>

        <div class="slp-summary-meta">
          <span>Khách hàng: <strong>${esc(item.customerName || '---')}</strong></span>
          ${item.customerType ? `<span class="slp-cust-badge ${getCustomerBadgeClass(item.customerType)}">${esc(formatCustomerTypeLabel(item.customerType))}</span>` : ''}
          ${item.destinationCountry ? `<span>· Thị trường: <strong>${esc(formatCountryText(item.destinationCountry))}</strong></span>` : ''}
        </div>

        <div class="slp-summary-prices">
          <div class="slp-sum-kv">
            <span class="slp-sum-lbl">Giá mua nguồn</span>
            <span class="slp-sum-val">${refCostTxt}<small>/kg</small></span>
          </div>
          <div class="slp-sum-kv">
            <span class="slp-sum-lbl">Giá bán hiện hành</span>
            <span class="slp-sum-val is-sale">${curSaleTxt}<small>/kg</small></span>
          </div>
        </div>
      </div>

      <!-- Audit Timeline -->
      <div class="slp-hist-head">
        <div class="slp-hist-title">
          <i data-lucide="history"></i>
          <span>Lịch sử điều chỉnh giá bán</span>
          <span class="slp-hist-count">${history.length}</span>
        </div>
        <button type="button" class="slp-link-btn" onclick="window.xnkOpenUpdateSaleModal('${esc(item.id)}')">
          <i data-lucide="square-pen"></i>
          <span>Điều chỉnh giá</span>
        </button>
      </div>

      <div class="slp-timeline">
        ${timelineHtml}
      </div>
    </div>
  `;

  const footer = `
    <div class="slp-drawer-footer is-split">
      <button type="button" class="uwx-btn" onclick="window.closeModal(); window.appNavigateTo?.('pricing-summary');">
        <i data-lucide="layers"></i>
        <span>Xem bảng tổng hợp giá</span>
      </button>
      <button type="button" class="uwx-btn" onclick="window.closeModal()">Đóng</button>
    </div>
  `;

  openModal(titleHtml, content, footer, { variant: 'drawer', width: '580px', staticBackdrop: false });
  refreshIcons();
};

// ─── Xóa Giá Bán Ra ───────────────────────────────────────────────────────────
window.xnkDeleteSalePrice = async function(id) {
  const confirmed = await showConfirm({
    title: 'Xác nhận xóa giá bán ra',
    message: 'Bạn có chắc chắn muốn xóa bản ghi giá bán này không? Nếu đang là giá hiện hành, hệ thống sẽ khôi phục giá bán liền kề trước đó.',
    type: 'danger',
    confirmText: 'Xóa bản ghi',
    cancelText: 'Hủy'
  });
  if (!confirmed) return;

  try {
    await api.delete(`/api/sale-prices/${id}`);
    showToast('Đã xóa bản ghi giá bán thành công!', 'success');
    await loadSalePrices();
  } catch {
    showToast('Lỗi khi xóa bản ghi', 'error');
  }
};

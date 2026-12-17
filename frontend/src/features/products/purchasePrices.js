/**
 * IMEX N — Bảng Giá Mua Vào Sợi Nguyên Liệu (/purchase-prices)
 * Built on the Canonical Master Data Workspace (.uwx-*) & Modular purchase-prices.css (.pp-*).
 * Strictly preserves 100% existing API contracts, business validations, and workflows.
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

function formatPriceHtml(amount, currency = 'USD') {
  const val = Number(amount || 0);
  const curr = String(currency || 'USD').toUpperCase().trim();
  if (curr === 'VND') {
    const txt = `${Math.round(val).toLocaleString('vi-VN')} ₫`;
    return `<span class="pp-price-wrap" title="${txt} / kg"><span class="pp-price-val">${txt}</span><span class="pp-price-unit">/kg</span></span>`;
  }
  const full = `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  const disp = `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `<span class="pp-price-wrap" title="${full} / kg"><span class="pp-price-val">${disp}</span><span class="pp-price-unit">/kg</span></span>`;
}

/**
 * Searchable Combobox (.pp-combo) scoped to purchase-prices.css
 */
function createPurchaseCombo(hostEl, {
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
    <div class="pp-combo ${isDisabled ? 'is-disabled' : ''}">
      <button type="button" class="pp-combo-trigger" ${isDisabled ? 'disabled' : ''}>
        <span class="pp-combo-label is-placeholder">${esc(currentPlaceholder)}</span>
        <svg class="pp-combo-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </button>
      <div class="pp-combo-menu">
        <div class="pp-combo-search-wrap">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input type="text" class="pp-combo-search" placeholder="${esc(searchPlaceholder)}" autocomplete="off">
        </div>
        <div class="pp-combo-list"></div>
      </div>
    </div>
  `;

  const root = hostEl.querySelector('.pp-combo');
  const trigger = hostEl.querySelector('.pp-combo-trigger');
  const labelEl = hostEl.querySelector('.pp-combo-label');
  const searchInp = hostEl.querySelector('.pp-combo-search');
  const listEl = hostEl.querySelector('.pp-combo-list');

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
      listEl.innerHTML = `<div class="pp-combo-empty">${esc(emptyText)}</div>`;
      return;
    }

    listEl.innerHTML = matched.map(o => {
      const isSel = String(o.value) === String(selectedValue);
      return `
        <button type="button" class="pp-combo-option ${isSel ? 'is-selected' : ''} ${o.isSpecial ? 'is-special' : ''}" data-val="${esc(o.value)}">
          <div class="pp-combo-opt-main">
            <div class="pp-combo-opt-label">${esc(o.label)}</div>
            ${o.sublabel ? `<div class="pp-combo-opt-sub">${esc(o.sublabel)}</div>` : ''}
          </div>
          ${o.rightText ? `<div class="pp-combo-opt-right">${esc(o.rightText)}</div>` : ''}
        </button>
      `;
    }).join('');

    listEl.querySelectorAll('.pp-combo-option').forEach(btn => {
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
    document.querySelectorAll('.pp-combo.is-open').forEach(el => {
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
const PURCHASE_MIN_VISIBLE_COLS = 4;
const PURCHASE_COL_STORAGE_KEY = 'xnk_purchase_prices_cols_v1';

const DEFAULT_PURCHASE_COLUMNS = [
  { key: 'productSku',      label: 'Mã SKU',               visible: true, sortable: true,  width: '116px' },
  { key: 'productName',     label: 'Tên hàng hóa mua vào', visible: true, sortable: true,  minWidth: '220px' },
  { key: 'supplierName',    label: 'Nhà cung cấp',         visible: true, sortable: true,  minWidth: '195px' },
  { key: 'countryOfOrigin', label: 'Xuất xứ',              visible: true, sortable: true,  width: '118px' },
  { key: 'currency',        label: 'Tiền tệ',              visible: true, sortable: true,  width: '84px', center: true },
  { key: 'unitPrice',       label: 'Đơn giá',              visible: true, sortable: true,  width: '132px', right: true },
  { key: 'effectiveDate',   label: 'Hiệu lực',             visible: true, sortable: true,  width: '112px' },
  { key: 'notes',           label: 'Ghi chú',              visible: true, sortable: false, minWidth: '170px' },
  { key: 'createdBy',       label: 'Người tạo',            visible: true, sortable: true,  width: '116px' },
];

function loadSavedPurchaseCols() {
  return loadColumnPrefs(PURCHASE_COL_STORAGE_KEY, DEFAULT_PURCHASE_COLUMNS, PURCHASE_MIN_VISIBLE_COLS);
}

function savePurchaseCols(cols) {
  saveColumnPrefs(PURCHASE_COL_STORAGE_KEY, cols);
}

let purchaseColumns = loadSavedPurchaseCols();
let purchaseDocCleanupFn = null;
let purchasePricesList = [];
let purchaseFilteredList = [];
let activePurchaseSupplier = 'ALL';
let activePurchaseOrigin = 'ALL';
let activePurchaseCurrency = 'ALL';
let purchasePage = 1;
let purchasePageSize = getMisaPageSize('xnk_purchase_prices_page_size', 20);
let sortCol = '';
let sortDir = 'asc';

function findDuplicatePurchasePrice({ productId }) {
  if (!productId) return null;
  return purchasePricesList.find(p =>
    String(p.productId || '').toLowerCase() === String(productId).toLowerCase()
  ) || null;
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
export async function renderPurchasePrices(container) {
  if (typeof purchaseDocCleanupFn === 'function') {
    purchaseDocCleanupFn();
    purchaseDocCleanupFn = null;
  }
  purchaseColumns = loadSavedPurchaseCols();
  activePurchaseSupplier = 'ALL';
  activePurchaseOrigin = 'ALL';
  activePurchaseCurrency = 'ALL';
  purchasePage = 1;
  sortCol = '';
  sortDir = 'asc';
  const initVisCount = purchaseColumns.filter(c => c.visible).length;

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- UNIFIED TOOLBAR -->
      <div class="uwx-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="btnPurchasePriceAdd" class="uwx-btn uwx-btn-primary">
            <i data-lucide="plus"></i>
            <span>Thêm mới</span>
          </button>

          <span class="pp-tb-sep" aria-hidden="true"></span>

          <div class="pp-policy-pill" title="Khi điều chỉnh giá mua mới, mức giá cũ được lưu vào lịch sử và giữ nguyên trên tờ khai hải quan cũ">
            <i data-lucide="shield-check"></i>
            <strong>Giá mua vào đang áp dụng</strong>
            <span class="pp-policy-sub"><span class="pp-policy-dot">·</span> Bảo lưu trên tờ khai cũ</span>
          </div>
        </div>

        <div class="uwx-tb-right">
          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="purchaseSearchInput" placeholder="Tìm mã SKU, tên hàng, NCC…" aria-label="Tìm kiếm bảng giá mua vào" autocomplete="off">
            <button type="button" id="btnClearPurchaseSearch" class="uwx-search-clear" title="Xóa từ khóa" aria-label="Xóa từ khóa tìm kiếm">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <button type="button" id="btnPurchaseExportExcel" class="uwx-btn" title="Xuất bảng giá mua vào ra Excel">
            <i data-lucide="file-spreadsheet"></i>
            <span>Xuất Excel</span>
          </button>

          <div class="uwx-col-wrap" id="ppColWrap">
            <button type="button" id="btnPurchaseCols" class="uwx-btn uwx-col-btn" title="Tùy chọn hiển thị cột (tối thiểu ${PURCHASE_MIN_VISIBLE_COLS} cột)" aria-label="Tùy chọn cột hiển thị" aria-expanded="false">
              <i data-lucide="columns-3"></i>
              <span>Cột</span>
              <span class="uwx-col-badge" id="ppColBadge">${initVisCount}/${purchaseColumns.length}</span>
            </button>
            <div class="uwx-col-popover" id="ppColPopover" role="dialog" aria-label="Tùy chọn cột bảng giá mua">
              <div class="uwx-col-head">
                <span>Cột hiển thị (tối thiểu ${PURCHASE_MIN_VISIBLE_COLS})</span>
                <button type="button" class="uwx-col-toggle-all" id="btnPurchaseColsAll">Hiện tất cả</button>
              </div>
              <div class="uwx-col-list" id="ppColList"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="btnPurchaseColsReset">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="btnPurchaseColsDone">Xong</button>
              </div>
            </div>
          </div>

          <button type="button" id="btnPurchaseRefresh" class="uwx-btn uwx-btn-icon" title="Nạp lại dữ liệu" aria-label="Làm mới bảng giá mua vào">
            <i data-lucide="refresh-cw"></i>
          </button>
        </div>
      </div>

      <!-- VISUAL FILTER SUBBAR -->
      <div class="uwx-subbar">
        <div class="uwx-subbar-left">
          <select id="ppFilterSupplier" class="uwx-select" aria-label="Lọc theo Nhà cung cấp" title="Lọc theo Nhà cung cấp">
            <option value="ALL">Tất cả Nhà cung cấp</option>
          </select>

          <select id="ppFilterOrigin" class="uwx-select" aria-label="Lọc theo Xuất xứ" title="Lọc theo Xuất xứ">
            <option value="ALL">Tất cả Xuất xứ</option>
          </select>

          <select id="ppFilterCurrency" class="uwx-select" aria-label="Lọc theo Tiền tệ" title="Lọc theo Tiền tệ">
            <option value="ALL">Mọi tiền tệ</option>
            <option value="USD">USD</option>
            <option value="VND">VND</option>
          </select>
        </div>

        <div class="uwx-subbar-right">
          <button type="button" id="btnResetPurchaseFilters" class="uwx-btn uwx-btn-xs" style="display:none;" title="Xóa toàn bộ bộ lọc">
            <i data-lucide="rotate-ccw"></i>
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      <!-- FULL-HEIGHT DATA TABLE -->
      <div class="uwx-table-scroll">
        <table class="uwx-table pp-table" id="purchaseTable">
          <thead id="purchaseThead"></thead>
          <tbody id="purchaseTbody">
            <tr>
              <td colspan="${initVisCount + 2}" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">Đang nạp dữ liệu giá mua vào…</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- QUIET 1-LINE PURCHASE LEDGER FOOTER -->
      <div class="uwx-ledger-foot" id="ppLedgerFoot"></div>

      <!-- PAGINATION BAR -->
      <div id="purchasePaginationBar"></div>
    </div>
  `;

  refreshIcons();
  updatePurchaseColBadge();
  renderPurchaseHeader();
  setupPurchaseEvents();
  await loadPurchasePrices();

  try {
    const raw = sessionStorage.getItem('xnk_pending_price_context');
    if (raw) {
      const ctx = JSON.parse(raw);
      if (ctx?.mode === 'purchase') {
        sessionStorage.removeItem('xnk_pending_price_context');
        await openAddPurchaseModal(ctx);
      }
    }
  } catch {}
}

function updatePurchaseColBadge() {
  const visCount = purchaseColumns.filter(c => c.visible).length;
  const badge = document.getElementById('ppColBadge');
  const btn = document.getElementById('btnPurchaseCols');
  if (badge) badge.textContent = `${visCount}/${purchaseColumns.length}`;
  if (btn) {
    const isCustomized = purchaseColumns.some((c, i) => c.visible !== DEFAULT_PURCHASE_COLUMNS[i].visible);
    btn.classList.toggle('is-customized', isCustomized);
  }
}

function renderPurchaseHeader() {
  const thead = document.getElementById('purchaseThead');
  if (!thead) return;
  const visCols = purchaseColumns.filter(c => c.visible);

  thead.innerHTML = `
    <tr>
      <th class="pp-col-stt">STT</th>
      ${visCols.map(col => {
        const styleParts = [];
        if (col.width) styleParts.push(`width:${col.width};`);
        if (col.minWidth) styleParts.push(`min-width:${col.minWidth};`);
        if (col.center) styleParts.push('text-align:center;');
        return `
          <th class="${col.sortable ? 'is-sortable' : ''} ${col.right ? 'uwx-th-right' : ''}" data-col="${col.key}" style="${styleParts.join(' ')}">
            <span class="uwx-th-content" ${col.center ? 'style="justify-content:center; width:100%;"' : ''}>
              <span>${esc(col.label)}</span>
              ${col.sortable ? `<span class="uwx-sort-ind ${sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(col.key)}</span>` : ''}
            </span>
          </th>
        `;
      }).join('')}
      <th class="uwx-col-actions pp-col-actions">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll('th.is-sortable').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.getAttribute('data-col');
      if (sortCol === col) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      else { sortCol = col; sortDir = 'asc'; }
      applyPurchaseFilterAndSort(false);
    });
  });
}

function populatePurchaseFilterOptions() {
  const supSel = document.getElementById('ppFilterSupplier');
  const oriSel = document.getElementById('ppFilterOrigin');

  if (supSel) {
    const counts = new Map();
    purchasePricesList.forEach(it => {
      const name = String(it.supplierName || '').trim();
      if (!name) return;
      counts.set(name, (counts.get(name) || 0) + 1);
    });
    const sorted = Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], 'vi'));
    supSel.innerHTML = `<option value="ALL">Tất cả Nhà cung cấp (${sorted.length})</option>` +
      sorted.map(([name, cnt]) => `<option value="${esc(name)}">${esc(name)} (${cnt})</option>`).join('');
    supSel.value = counts.has(activePurchaseSupplier) ? activePurchaseSupplier : 'ALL';
    if (supSel.value !== activePurchaseSupplier) activePurchaseSupplier = 'ALL';
  }

  if (oriSel) {
    const counts = new Map();
    purchasePricesList.forEach(it => {
      const txt = formatCountryText(it.countryOfOrigin);
      if (!txt || txt === '—') return;
      counts.set(txt, (counts.get(txt) || 0) + 1);
    });
    const sorted = Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], 'vi'));
    oriSel.innerHTML = `<option value="ALL">Tất cả Xuất xứ (${sorted.length})</option>` +
      sorted.map(([txt, cnt]) => `<option value="${esc(txt)}">${esc(txt)} (${cnt})</option>`).join('');
    oriSel.value = counts.has(activePurchaseOrigin) ? activePurchaseOrigin : 'ALL';
    if (oriSel.value !== activePurchaseOrigin) activePurchaseOrigin = 'ALL';
  }
}

async function loadPurchasePrices() {
  try {
    const res = await api.get('/api/purchase-prices');
    purchasePricesList = res.data || [];
    populatePurchaseFilterOptions();
    applyPurchaseFilterAndSort(false);
  } catch {
    showToast('Lỗi khi tải bảng giá mua vào', 'error');
  }
}

function applyPurchaseFilterAndSort(resetPage = true) {
  const inp = document.getElementById('purchaseSearchInput');
  const clearBtn = document.getElementById('btnClearPurchaseSearch');
  const resetBtn = document.getElementById('btnResetPurchaseFilters');
  const q = (inp?.value || '').toLowerCase().trim();
  clearBtn?.classList.toggle('visible', q.length > 0);

  const hasFilter = Boolean(
    q ||
    activePurchaseSupplier !== 'ALL' ||
    activePurchaseOrigin !== 'ALL' ||
    activePurchaseCurrency !== 'ALL'
  );
  if (resetBtn) resetBtn.style.display = hasFilter ? 'inline-flex' : 'none';

  purchaseFilteredList = purchasePricesList.filter(it => {
    if (activePurchaseSupplier !== 'ALL' && String(it.supplierName || '').trim() !== activePurchaseSupplier) {
      return false;
    }
    if (activePurchaseOrigin !== 'ALL' && formatCountryText(it.countryOfOrigin) !== activePurchaseOrigin) {
      return false;
    }
    if (activePurchaseCurrency !== 'ALL') {
      const curr = String(it.currency || 'USD').toUpperCase().trim();
      if (curr !== activePurchaseCurrency) return false;
    }
    if (q) {
      return (
        (it.productSku || '').toLowerCase().includes(q) ||
        (it.productName || '').toLowerCase().includes(q) ||
        (it.countryOfOrigin || '').toLowerCase().includes(q) ||
        formatCountryText(it.countryOfOrigin).toLowerCase().includes(q) ||
        (it.supplierName || '').toLowerCase().includes(q) ||
        (it.notes || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  if (sortCol) {
    purchaseFilteredList.sort((a, b) => {
      if (sortCol === 'unitPrice') {
        const va = Number(a.unitPrice || 0);
        const vb = Number(b.unitPrice || 0);
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      if (sortCol === 'effectiveDate') {
        const da = a.effectiveDate ? new Date(a.effectiveDate).getTime() : 0;
        const db = b.effectiveDate ? new Date(b.effectiveDate).getTime() : 0;
        return sortDir === 'asc' ? da - db : db - da;
      }
      const va = sortCol === 'countryOfOrigin'
        ? formatCountryText(a.countryOfOrigin)
        : String(a[sortCol] || '');
      const vb = sortCol === 'countryOfOrigin'
        ? formatCountryText(b.countryOfOrigin)
        : String(b[sortCol] || '');
      const cmp = va.localeCompare(vb, 'vi', { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }

  if (resetPage) purchasePage = 1;
  renderPurchaseHeader();
  renderPurchaseTable(purchaseFilteredList);
}

function renderPurchaseLedgerFoot(items) {
  const foot = document.getElementById('ppLedgerFoot');
  if (!foot) return;
  const usdCnt = items.filter(it => String(it.currency || 'USD').toUpperCase() !== 'VND').length;
  const vndCnt = items.length - usdCnt;
  const supCnt = new Set(items.map(it => (it.supplierName || '').trim()).filter(Boolean)).size;

  foot.innerHTML = `
    <div class="uwx-ledger-metrics">
      <span class="uwx-ledger-metric is-in">Tổng bảng giá: <strong>${items.length}</strong></span>
      <span class="uwx-ledger-metric">Giá USD: <strong>${usdCnt}</strong></span>
      <span class="uwx-ledger-metric is-out">Giá VND: <strong>${vndCnt}</strong></span>
      <span class="uwx-ledger-metric">Nhà cung cấp: <strong>${supCnt}</strong></span>
    </div>
    <span style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp vào dòng hoặc mã SKU để xem kênh bán ra &amp; lịch sử điều chỉnh giá</span>
  `;
}

function renderPurchaseTable(items) {
  const tbody = document.getElementById('purchaseTbody');
  if (!tbody) return;

  renderPurchaseLedgerFoot(items);

  const visCols = purchaseColumns.filter(c => c.visible);
  const totalColSpan = visCols.length + 2;
  const sliced = sliceMisaPage(items, purchasePage, purchasePageSize);
  purchasePage = sliced.page;

  if (sliced.total === 0) {
    const hasSearch = Boolean((document.getElementById('purchaseSearchInput')?.value || '').trim());
    tbody.innerHTML = `
      <tr>
        <td colspan="${totalColSpan}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="inbox" style="width:28px; height:28px; opacity:0.45;"></i>
            <span class="uwx-empty-title">${hasSearch ? 'Không tìm thấy bản ghi giá mua phù hợp' : 'Chưa có dữ liệu giá mua vào'}</span>
            <span class="uwx-empty-sub">${hasSearch ? 'Thử thay đổi từ khóa tra cứu mã SKU, tên hàng hoặc nhà cung cấp' : 'Nhấn nút "Thêm mới" để bắt đầu thiết lập giá nguyên liệu'}</span>
          </div>
        </td>
      </tr>
    `;
    refreshIcons();
    renderMisaPagination('purchasePaginationBar', {
      total: 0,
      page: 1,
      pageSize: purchasePageSize,
      storageKey: 'xnk_purchase_prices_page_size',
      label: 'bảng giá mua',
      scrollTarget: '.uwx-table-scroll',
      onPageChange: (p) => { purchasePage = p; renderPurchaseTable(purchaseFilteredList); },
      onPageSizeChange: (sz) => { purchasePageSize = sz; purchasePage = 1; renderPurchaseTable(purchaseFilteredList); }
    });
    return;
  }

  tbody.innerHTML = sliced.pageItems.map((it, idx) => {
    const curr = String(it.currency || 'USD').toUpperCase().trim();
    const countryTxt = formatCountryText(it.countryOfOrigin);
    const idSafe = esc(it.id);

    const cellsHtml = visCols.map(col => {
      switch (col.key) {
        case 'productSku':
          return `
            <td>
              <button type="button" class="pp-sku-btn" data-open-overview="${idSafe}" title="Xem chi tiết kênh bán ra & lịch sử giá mua">
                ${esc(it.productSku || '---')}
              </button>
            </td>
          `;
        case 'productName':
          return `<td><div class="pp-prod-name" title="${esc(it.productName || '')}">${esc(it.productName || '---')}</div></td>`;
        case 'supplierName':
          return `
            <td>
              ${it.supplierName
                ? `<div class="pp-sup-name" title="${esc(it.supplierName)}">${esc(it.supplierName)}</div>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;
        case 'countryOfOrigin':
          return `
            <td>
              ${countryTxt !== '—'
                ? `<span class="pp-origin-tag">${esc(countryTxt)}</span>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;
        case 'currency':
          return `
            <td style="text-align:center;">
              <span class="pp-curr-badge ${curr === 'VND' ? 'is-vnd' : 'is-usd'}">${esc(curr)}</span>
            </td>
          `;
        case 'unitPrice':
          return `<td class="uwx-num-cell">${formatPriceHtml(it.unitPrice, curr)}</td>`;
        case 'effectiveDate':
          return `<td><span class="pp-date-cell">${formatDate(it.effectiveDate)}</span></td>`;
        case 'notes':
          return `
            <td>
              <div class="pp-note-cell" title="${esc(it.notes || '')}">
                ${it.notes ? esc(it.notes) : '<span class="uwx-muted-dash">—</span>'}
              </div>
            </td>
          `;
        case 'createdBy':
          return `<td><span class="pp-author-cell">${esc(it.createdBy || 'Hệ thống')}</span></td>`;
        default:
          return `<td></td>`;
      }
    }).join('');

    return `
      <tr data-id="${idSafe}">
        <td class="pp-col-stt">${(purchasePage - 1) * purchasePageSize + idx + 1}</td>
        ${cellsHtml}
        <td class="uwx-col-actions pp-col-actions">
          <div class="uwx-action-group">
            <button type="button" class="uwx-icon-btn pp-act-sales" title="Xem mặt hàng này bán cho ai &amp; giá bán ra" aria-label="Xem kênh bán ra của ${esc(it.productSku || '')}" data-act="sales" data-id="${idSafe}">
              <i data-lucide="users"></i>
            </button>
            <button type="button" class="uwx-icon-btn" title="Điều chỉnh giá mua mới (lưu giá cũ vào lịch sử)" aria-label="Điều chỉnh giá mua ${esc(it.productSku || '')}" data-act="update" data-id="${idSafe}">
              <i data-lucide="square-pen"></i>
            </button>
            <button type="button" class="uwx-icon-btn" title="Xem lịch sử biến động giá" aria-label="Lịch sử giá mua ${esc(it.productSku || '')}" data-act="history" data-id="${idSafe}">
              <i data-lucide="history"></i>
            </button>
            <button type="button" class="uwx-icon-btn is-danger" title="Xóa" aria-label="Xóa bảng giá ${esc(it.productSku || '')}" data-act="delete" data-id="${idSafe}">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  refreshIcons();

  tbody.querySelectorAll('[data-open-overview]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openPurchaseOverviewModal(btn.getAttribute('data-open-overview'), 'sales');
    });
  });

  tbody.querySelectorAll('tr[data-id]').forEach(tr => {
    tr.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      openPurchaseOverviewModal(tr.getAttribute('data-id'), 'sales');
    });
  });

  tbody.querySelectorAll('[data-act]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-id');
      const act = btn.getAttribute('data-act');
      if (act === 'sales') window.xnkOpenPurchaseSalesModal(id);
      else if (act === 'update') window.xnkOpenUpdatePurchaseModal(id);
      else if (act === 'history') window.xnkOpenPurchaseHistoryModal(id);
      else if (act === 'delete') window.xnkDeletePurchasePrice(id);
    });
  });

  renderMisaPagination('purchasePaginationBar', {
    total: sliced.total,
    page: purchasePage,
    pageSize: purchasePageSize,
    storageKey: 'xnk_purchase_prices_page_size',
    label: 'bảng giá mua',
    scrollTarget: '.uwx-table-scroll',
    onPageChange: (p) => { purchasePage = p; renderPurchaseTable(purchaseFilteredList); },
    onPageSizeChange: (sz) => { purchasePageSize = sz; purchasePage = 1; renderPurchaseTable(purchaseFilteredList); }
  });
}

function setupPurchaseEvents() {
  document.getElementById('btnPurchaseRefresh')?.addEventListener('click', loadPurchasePrices);
  document.getElementById('btnPurchasePriceAdd')?.addEventListener('click', () => openAddPurchaseModal());
  document.getElementById('btnPurchaseExportExcel')?.addEventListener('click', () => exportPurchaseToExcel());

  const searchInp = document.getElementById('purchaseSearchInput');
  const clearBtn = document.getElementById('btnClearPurchaseSearch');

  searchInp?.addEventListener('input', () => {
    applyPurchaseFilterAndSort(true);
  });

  clearBtn?.addEventListener('click', () => {
    if (searchInp) {
      searchInp.value = '';
      searchInp.focus();
    }
    applyPurchaseFilterAndSort(true);
  });

  document.getElementById('ppFilterSupplier')?.addEventListener('change', (e) => {
    activePurchaseSupplier = e.target.value || 'ALL';
    applyPurchaseFilterAndSort(true);
  });
  document.getElementById('ppFilterOrigin')?.addEventListener('change', (e) => {
    activePurchaseOrigin = e.target.value || 'ALL';
    applyPurchaseFilterAndSort(true);
  });
  document.getElementById('ppFilterCurrency')?.addEventListener('change', (e) => {
    activePurchaseCurrency = e.target.value || 'ALL';
    applyPurchaseFilterAndSort(true);
  });
  document.getElementById('btnResetPurchaseFilters')?.addEventListener('click', () => {
    activePurchaseSupplier = 'ALL';
    activePurchaseOrigin = 'ALL';
    activePurchaseCurrency = 'ALL';
    if (searchInp) searchInp.value = '';
    const s1 = document.getElementById('ppFilterSupplier'); if (s1) s1.value = 'ALL';
    const s2 = document.getElementById('ppFilterOrigin'); if (s2) s2.value = 'ALL';
    const s3 = document.getElementById('ppFilterCurrency'); if (s3) s3.value = 'ALL';
    applyPurchaseFilterAndSort(true);
  });

  // Column Visibility Customizer (instant preview + localStorage persistence)
  const colBtn = document.getElementById('btnPurchaseCols');
  const colPop = document.getElementById('ppColPopover');
  const colList = document.getElementById('ppColList');

  const closePopover = () => {
    colPop?.classList.remove('open');
    colBtn?.setAttribute('aria-expanded', 'false');
  };

  const renderColCheckboxes = () => {
    if (!colList) return;
    renderDraggableColumnList(colList, purchaseColumns, (fromKey, toKey, insertAfter) => {
      if (!reorderColumnsInPlace(purchaseColumns, fromKey, toKey, insertAfter)) return;
      savePurchaseCols(purchaseColumns);
      renderColCheckboxes();
      updatePurchaseColBadge();
      renderPurchaseHeader();
      renderPurchaseTable(purchaseFilteredList);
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
    if (checkedKeys.length < PURCHASE_MIN_VISIBLE_COLS) {
      cb.checked = true;
      showToast(`Cần hiển thị tối thiểu ${PURCHASE_MIN_VISIBLE_COLS} cột`, 'warning');
      return;
    }
    purchaseColumns.forEach(c => { c.visible = checkedKeys.includes(c.key); });
    savePurchaseCols(purchaseColumns);
    updatePurchaseColBadge();
    renderPurchaseHeader();
    renderPurchaseTable(purchaseFilteredList);
  });

  document.getElementById('btnPurchaseColsAll')?.addEventListener('click', () => {
    purchaseColumns.forEach(c => { c.visible = true; });
    savePurchaseCols(purchaseColumns);
    renderColCheckboxes();
    updatePurchaseColBadge();
    renderPurchaseHeader();
    renderPurchaseTable(purchaseFilteredList);
  });

  document.getElementById('btnPurchaseColsReset')?.addEventListener('click', () => {
    purchaseColumns = DEFAULT_PURCHASE_COLUMNS.map(c => ({ ...c }));
    savePurchaseCols(purchaseColumns);
    renderColCheckboxes();
    updatePurchaseColBadge();
    renderPurchaseHeader();
    renderPurchaseTable(purchaseFilteredList);
  });

  document.getElementById('btnPurchaseColsDone')?.addEventListener('click', closePopover);

  const onOutsideClick = (e) => {
    if (colPop?.classList.contains('open') && !e.target.closest('#ppColWrap')) {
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
  purchaseDocCleanupFn = () => {
    document.removeEventListener('click', onOutsideClick);
    document.removeEventListener('keydown', onEscKey);
  };
  window.registerRouteCleanup?.(() => {
    purchaseDocCleanupFn?.();
    purchaseDocCleanupFn = null;
  });
}

function exportPurchaseToExcel() {
  if (purchaseFilteredList.length === 0) {
    showToast('Không có dữ liệu để xuất', 'warning');
    return;
  }

  const headers = [
    "STT",
    "Mã SKU",
    "Tên Hàng Hoá Mua Vào",
    "Nhà Cung Cấp",
    "Nước Xuất Xứ / Nước Nhập",
    "Tiền Tệ",
    "Đơn Giá Hiện Hành",
    "Ngày Hiệu Lực",
    "Ghi Chú",
    "Người Tạo"
  ];

  const rows = purchaseFilteredList.map((it, idx) => [
    idx + 1,
    it.productSku || '',
    it.productName || '',
    it.supplierName || '',
    formatCountryText(it.countryOfOrigin),
    it.currency || 'USD',
    Number(it.unitPrice || 0),
    formatDate(it.effectiveDate),
    it.notes || '',
    it.createdBy || ''
  ]);

  const dateStamp = new Date().toISOString().slice(0, 10);

  if (typeof window.XLSX !== 'undefined') {
    const wb = window.XLSX.utils.book_new();
    const ws = window.XLSX.utils.aoa_to_sheet([headers, ...rows]);
    ws['!cols'] = [
      { wch: 6 }, { wch: 14 }, { wch: 34 }, { wch: 28 }, { wch: 16 },
      { wch: 10 }, { wch: 16 }, { wch: 14 }, { wch: 28 }, { wch: 16 }
    ];
    window.XLSX.utils.book_append_sheet(wb, ws, 'Bang_Gia_Mua_Vao');
    window.XLSX.writeFile(wb, `Bang_Gia_Mua_Vao_${dateStamp}.xlsx`);
    showToast('Đã xuất file Excel bảng giá mua vào thành công!', 'success');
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
  a.download = `Bang_Gia_Mua_Vao_${dateStamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Đã xuất file bảng giá mua vào thành công!', 'success');
}

// ─── Drawer 1: Thêm Giá Mua Vào Mới ──────────────────────────────────────────
async function openAddPurchaseModal(prefill = null) {
  let products = [];
  let suppliers = [];
  try {
    const [pRes, sRes] = await Promise.all([
      api.get('/api/products?pageSize=1000'),
      api.get('/api/suppliers?pageSize=1000')
    ]);
    products = pRes.data?.items || pRes.items || pRes.data || [];
    suppliers = sRes.data?.items || sRes.items || sRes.data || [];
  } catch {}

  const prefillSup = prefill?.partnerId
    ? suppliers.find(s => String(s.id).toLowerCase() === String(prefill.partnerId).toLowerCase())
    : null;

  const titleHtml = `
    <span class="pp-drawer-head">
      <span class="pp-sku-pill">Giá mua vào</span>
      <span class="pp-drawer-sub">Thêm mới giá nguyên liệu</span>
    </span>
  `;

  const content = `
    <div class="pp-form">
      ${prefill?.returnToShipment ? `
        <div class="pp-context-banner">
          <span>Bổ sung giá mua từ Lô hàng${prefill.partnerName ? ` · <strong>${esc(prefill.partnerName)}</strong>` : ''}</span>
          <button type="button" id="btnBackToShipmentFromPurchase" class="pp-link-btn">
            <i data-lucide="arrow-left"></i>
            <span>Quay lại Lô hàng</span>
          </button>
        </div>
      ` : ''}

      <div class="pp-section">
        <div class="pp-section-title">
          <i data-lucide="building-2"></i>
          <span>Đối tác cung ứng &amp; Mặt hàng sợi</span>
        </div>

        <div class="pp-field">
          <label class="pp-label is-req">Nhà cung cấp</label>
          <div id="ppAddSupplierCombo"></div>
          <input type="text" id="ppAddSupplierName" class="pp-input" placeholder="Nhập tên nhà cung cấp..." style="margin-top:6px; display:none;">
        </div>

        <div class="pp-field">
          <label class="pp-label is-req">Sản phẩm mua vào</label>
          <div id="ppAddProductCombo"></div>
        </div>

        <div id="ppAddValidationAlert" class="pp-alert-box" style="display:none;"></div>
      </div>

      <div class="pp-section">
        <div class="pp-section-title">
          <i data-lucide="coins"></i>
          <span>Đơn giá mua &amp; Thời điểm hiệu lực</span>
        </div>

        <div class="pp-grid-2">
          <div class="pp-field">
            <label class="pp-label is-req">Tiền tệ</label>
            <select id="ppAddCurrency" class="pp-select">
              <option value="USD">USD ($)</option>
              <option value="VND">VND (₫)</option>
            </select>
          </div>
          <div class="pp-field">
            <label class="pp-label is-req">Đơn giá mua vào (1 KG)</label>
            <input type="number" id="ppAddUnitPrice" step="0.0001" min="0" class="pp-input pp-input-price" placeholder="0.00">
          </div>
        </div>

        <div class="pp-field">
          <label class="pp-label">Ngày hiệu lực</label>
          <input type="date" id="ppAddEffectiveDate" class="pp-input" value="${new Date().toISOString().slice(0, 10)}">
        </div>

        <div class="pp-field">
          <label class="pp-label">Ghi chú</label>
          <textarea id="ppAddNotes" class="pp-textarea" rows="2" placeholder="Số hợp đồng, điều kiện mua (CIF/FOB)..."></textarea>
        </div>
      </div>
    </div>
  `;

  const footer = `
    <div class="pp-drawer-footer">
      <button type="button" class="uwx-btn" onclick="window.closeModal()">Hủy</button>
      <button type="button" class="uwx-btn uwx-btn-primary" id="btnConfirmAddPurchase">
        <i data-lucide="check"></i>
        <span>Tạo giá mua vào</span>
      </button>
    </div>
  `;

  openModal(titleHtml, content, footer, { variant: 'drawer', width: '540px', staticBackdrop: true });
  refreshIcons();

  const supCustomInp = document.getElementById('ppAddSupplierName');
  const alertBox = document.getElementById('ppAddValidationAlert');
  const confirmBtn = document.getElementById('btnConfirmAddPurchase');

  document.getElementById('btnBackToShipmentFromPurchase')?.addEventListener('click', () => {
    closeModal();
    window.appNavigateTo?.('shipment-form', prefill?.shipmentId || null);
  });

  const supplierOptions = [
    ...suppliers.map(s => {
      const name = s.companyName || s.name || '';
      const country = s.country ? formatCountryText(s.country) : '';
      return {
        value: String(s.id),
        label: name,
        sublabel: country !== '—' ? country : '',
        displayLabel: country && country !== '—' ? `${name} (${country})` : name,
        searchText: `${name} ${s.country || ''} ${country}`,
        raw: s
      };
    }),
    {
      value: 'CUSTOM_OTHER',
      label: '+ Nhập nhà cung cấp khác...',
      isSpecial: true,
      searchText: 'nhap khac other'
    }
  ];

  let supCombo = null;
  let prodCombo = null;

  const getCurrentSupplierInfo = () => {
    const val = supCombo?.getValue() || '';
    const opt = supCombo?.getOption();
    const isCustomSup = val === 'CUSTOM_OTHER';
    const supplierId = (!isCustomSup && val) ? val : null;
    const supplierName = isCustomSup
      ? (supCustomInp?.value.trim() || '')
      : (opt?.raw?.companyName || opt?.raw?.name || '');
    const supplierCountry = (!isCustomSup && opt?.raw?.country) ? opt.raw.country : '';
    return { isCustomSup, supplierId, supplierName, supplierCountry };
  };

  const buildProductComboOptions = (supInfo) => {
    if (!supInfo || (!supInfo.supplierId && !supInfo.supplierName)) return [];
    const supCountryKey = normalizeCountryKey(supInfo.supplierCountry);
    return products
      .filter(p => {
        if (findDuplicatePurchasePrice({ productId: p.id })) return false;
        const pKey = normalizeCountryKey(p.countryOfOrigin);
        if (supCountryKey && pKey && supCountryKey !== pKey) return false;
        return true;
      })
      .map(p => {
        const countryText = p.countryOfOrigin ? formatCountryText(p.countryOfOrigin) : '';
        return {
          value: String(p.id),
          label: `${p.sku} — ${p.name}`,
          sublabel: countryText && countryText !== '—' ? countryText : undefined,
          displayLabel: `[${p.sku}] ${p.name}`,
          searchText: `${p.sku || ''} ${p.name || ''} ${p.countryOfOrigin || ''} ${countryText} ${p.manufacturer || ''}`,
          raw: p
        };
      });
  };

  const validatePurchaseState = () => {
    const prodOpt = prodCombo?.getOption();
    const productId = prodOpt?.value || '';
    const prodCountry = prodOpt?.raw?.countryOfOrigin || '';
    const prodSku = prodOpt?.raw?.sku || '';
    const { supplierName, supplierCountry } = getCurrentSupplierInfo();

    let errorMsg = '';
    let dupRecord = null;

    if (productId && supplierCountry && prodCountry) {
      if (normalizeCountryKey(supplierCountry) !== normalizeCountryKey(prodCountry)) {
        errorMsg = `Quốc gia của NCC <strong>${esc(supplierName)}</strong> (${esc(formatCountryText(supplierCountry))}) không khớp xuất xứ sản phẩm (${esc(formatCountryText(prodCountry))}).`;
      }
    }

    if (!errorMsg && productId) {
      dupRecord = findDuplicatePurchasePrice({ productId });
      if (dupRecord) {
        const curPrice = dupRecord.currency === 'VND'
          ? `${Number(dupRecord.unitPrice).toLocaleString('vi-VN')} ₫`
          : `$${Number(dupRecord.unitPrice).toFixed(2)}`;
        errorMsg = `Mã hàng <strong>${esc(prodSku || dupRecord.productSku)}</strong> đã được gắn với NCC <strong>${esc(dupRecord.supplierName || '---')}</strong> (${curPrice}/kg). Mỗi mã hàng chỉ được gắn với 1 nhà cung cấp.`;
      }
    }

    if (alertBox) {
      if (errorMsg) {
        alertBox.style.display = 'flex';
        alertBox.innerHTML = `
          <i data-lucide="alert-circle"></i>
          <div style="flex:1; min-width:0;">
            <div>${errorMsg}</div>
            ${dupRecord ? `
              <div style="margin-top:8px;">
                <button type="button" id="btnSwitchToUpdatePurchase" class="uwx-btn uwx-btn-xs">
                  <i data-lucide="square-pen"></i>
                  <span>Mở Điều chỉnh giá</span>
                </button>
              </div>
            ` : ''}
          </div>
        `;
        refreshIcons();
        document.getElementById('btnSwitchToUpdatePurchase')?.addEventListener('click', () => {
          closeModal();
          window.xnkOpenUpdatePurchaseModal(dupRecord.id);
        });
      } else {
        alertBox.style.display = 'none';
        alertBox.innerHTML = '';
      }
    }

    if (confirmBtn) {
      confirmBtn.disabled = Boolean(errorMsg);
    }

    return { errorMsg, dupRecord };
  };

  const refreshProductsForSupplier = () => {
    const supInfo = getCurrentSupplierInfo();
    const hasSup = Boolean(supInfo.supplierId || supInfo.supplierName);
    if (!hasSup) {
      prodCombo.setOptions([], { preserveValue: false });
      prodCombo.setDisabled(true, 'Chọn nhà cung cấp trước...');
    } else {
      const opts = buildProductComboOptions(supInfo);
      prodCombo.setDisabled(false, opts.length ? `Chọn sản phẩm (${opts.length} mã)...` : 'Không còn sản phẩm chưa có giá cho NCC này');
      prodCombo.setOptions(opts, {
        preserveValue: true,
        newEmptyText: 'Không còn sản phẩm nào chưa có giá cho NCC này'
      });
    }
    validatePurchaseState();
  };

  supCombo = createPurchaseCombo(document.getElementById('ppAddSupplierCombo'), {
    placeholder: 'Chọn nhà cung cấp...',
    searchPlaceholder: 'Tìm tên nhà cung cấp, quốc gia...',
    emptyText: 'Không tìm thấy nhà cung cấp',
    options: supplierOptions,
    value: prefillSup ? String(prefillSup.id) : '',
    onChange: (opt, val) => {
      if (val === 'CUSTOM_OTHER') {
        supCustomInp.style.display = 'block';
        supCustomInp.value = '';
        supCustomInp.focus();
      } else {
        supCustomInp.style.display = 'none';
        supCustomInp.value = opt?.raw?.companyName || opt?.raw?.name || '';
      }
      refreshProductsForSupplier();
    }
  });

  prodCombo = createPurchaseCombo(document.getElementById('ppAddProductCombo'), {
    placeholder: 'Chọn nhà cung cấp trước...',
    searchPlaceholder: 'Tìm mã SKU, tên sản phẩm...',
    emptyText: 'Không còn sản phẩm phù hợp',
    options: [],
    disabled: !prefillSup,
    onChange: () => {
      validatePurchaseState();
    }
  });

  supCustomInp?.addEventListener('input', refreshProductsForSupplier);

  if (prefillSup) {
    refreshProductsForSupplier();
  }

  document.getElementById('btnConfirmAddPurchase')?.addEventListener('click', async () => {
    const productId = prodCombo?.getValue() || '';
    const currency = document.getElementById('ppAddCurrency').value;
    const unitPrice = parseFloat(document.getElementById('ppAddUnitPrice').value);
    const effectiveDate = document.getElementById('ppAddEffectiveDate').value;
    const notes = document.getElementById('ppAddNotes').value;
    const { isCustomSup, supplierId, supplierName } = getCurrentSupplierInfo();

    if (!supplierName) {
      showToast('Vui lòng chọn hoặc nhập nhà cung cấp', 'warning');
      if (isCustomSup) supCustomInp?.focus();
      else supCombo?.focus();
      return;
    }
    if (!productId) {
      showToast('Vui lòng chọn sản phẩm mua vào', 'warning');
      prodCombo?.focus();
      return;
    }
    const { errorMsg } = validatePurchaseState();
    if (errorMsg) {
      showToast(errorMsg.replace(/<[^>]+>/g, ''), 'warning');
      return;
    }
    if (isNaN(unitPrice) || unitPrice < 0) {
      showToast('Đơn giá mua không hợp lệ', 'warning');
      document.getElementById('ppAddUnitPrice')?.focus();
      return;
    }

    try {
      await api.post('/api/purchase-prices', {
        productId,
        supplierId,
        supplierName: supplierName || null,
        currency,
        unitPrice,
        notes: notes.trim() || null,
        effectiveDate: effectiveDate ? new Date(effectiveDate).toISOString() : new Date().toISOString(),
        isPriceAdjustment: false
      });
      showToast('Đã tạo giá mua vào thành công!', 'success');
      closeModal();
      await loadPurchasePrices();
      if (prefill?.returnToShipment) {
        window.appNavigateTo?.('shipment-form', prefill.shipmentId || null);
      }
    } catch {
      // api.post đã hiển thị chi tiết lỗi từ server
    }
  });
}

// ─── Shared Helpers: Linked Sale Prices & Selective Cascade Matrix ───────────
const SALE_CUST_TYPE_MAP = {
  ParentCompany: 'Công ty Mẹ',
  ForeignBuyer: 'Khách ngoại',
  Domestic: 'Nội địa'
};

function fmtAmountPlain(amount, currency = 'USD', maxDec = 4) {
  const val = Number(amount || 0);
  const curr = String(currency || 'USD').toUpperCase().trim();
  if (curr === 'VND') return `${Math.round(val).toLocaleString('vi-VN')} ₫`;
  return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: maxDec })}`;
}

function roundSalePrice(val, currency = 'USD') {
  const num = Math.max(0, Number(val || 0));
  const curr = String(currency || 'USD').toUpperCase().trim();
  if (curr === 'VND') return Math.round(num);
  return Math.round(num * 10000) / 10000;
}

function findLinkedSalePricesForPurchase(item, allSalePrices) {
  const history = item?.history || (item ? [item] : []);
  const historyIdSet = new Set([
    String(item?.id || '').toLowerCase(),
    ...history.map(h => String(h.id || '').toLowerCase())
  ].filter(Boolean));
  const itemSkuNorm = String(item?.productSku || '').trim().toLowerCase();
  const itemSupNorm = String(item?.supplierName || '').trim().toLowerCase();

  return (allSalePrices || []).filter(s => {
    const ppId = String(s.purchasePriceId || '').toLowerCase();
    if (ppId && historyIdSet.has(ppId)) return true;
    const sSku = String(s.inputProductSku || '').trim().toLowerCase();
    const sSup = String(s.inputSupplierName || '').trim().toLowerCase();
    return Boolean(itemSkuNorm && sSku === itemSkuNorm && (!itemSupNorm || !sSup || sSup === itemSupNorm));
  });
}

function calcSaleMarginMetrics(sale, sellVal, buyVal, buyCurr) {
  const sCurr = String(sale.currency || 'USD').toUpperCase();
  const bCurr = String(buyCurr || 'USD').toUpperCase();
  const sNum = Number(sellVal || 0);
  const bNum = Number(buyVal || 0);
  const rate = Number(sale.exchangeRate || 25450);

  if (bCurr === sCurr) {
    const diff = sNum - bNum;
    const pct = bNum > 0 ? (diff / bNum) * 100 : null;
    const sign = diff >= 0 ? '+' : '-';
    const diffTxt = sCurr === 'VND'
      ? `${sign}${Math.round(Math.abs(diff)).toLocaleString('vi-VN')} ₫`
      : `${sign}$${Math.abs(diff).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
    const cls = diff < -0.00005 ? 'is-neg' : (pct !== null && pct < 3 ? 'is-warn' : 'is-pos');
    return { diff, diffTxt, pct, cls, isLoss: diff < -0.00005, crossCurr: false };
  }

  const buyUsd = bCurr === 'USD' ? bNum : (rate > 0 ? bNum / rate : 0);
  const sellUsd = sCurr === 'USD' ? sNum : (rate > 0 ? sNum / rate : 0);
  const diffUsd = sellUsd - buyUsd;
  const pct = buyUsd > 0 ? (diffUsd / buyUsd) * 100 : null;
  const sign = diffUsd >= 0 ? '+' : '-';
  const cls = diffUsd < -0.00005 ? 'is-neg' : (pct !== null && pct < 3 ? 'is-warn' : 'is-pos');
  return {
    diff: diffUsd,
    diffTxt: `${sign}$${Math.abs(diffUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`,
    pct,
    cls,
    isLoss: diffUsd < -0.00005,
    crossCurr: true
  };
}

/**
 * Reusable Selective Per-Customer Sale Price Matrix (handles 1 to 100+ customers smoothly).
 * Each customer keeps its own independent checked state & custom price across search/filter switches.
 */
function mountSaleCascadeMatrix(hostEl, {
  item,
  linkedSales,
  getNewBuyPrice,
  showPurchasePresets = true,
  onStateChange = () => {}
}) {
  if (!hostEl) return null;

  const buyCurr = String(item.currency || 'USD').toUpperCase();
  const oldBuyVal = Number(item.unitPrice || 0);
  const hasCrossCurr = linkedSales.some(s => String(s.currency || 'USD').toUpperCase() !== buyCurr);

  const rowStates = new Map();
  linkedSales.forEach(s => {
    const oldP = Number(s.unitPrice || 0);
    rowStates.set(String(s.id), {
      sale: s,
      oldPrice: oldP,
      newPrice: oldP,
      checked: false
    });
  });

  let searchKw = '';
  let activeFilter = 'ALL'; // ALL | MODIFIED | LOSS | CROSS

  hostEl.innerHTML = `
    <div class="pp-section pp-cas-section">
      <div class="pp-cas-head">
        <div class="pp-cas-head-title">
          <i data-lucide="users"></i>
          <span>Điều chỉnh giá bán ra theo từng khách hàng</span>
          <span class="pp-ov-count">${linkedSales.length} KH</span>
        </div>
        <span class="pp-cas-head-hint">Chỉ các dòng được tích chọn &amp; có mức giá mới khác giá cũ mới được cập nhật</span>
      </div>

      <div class="pp-cas-controls">
        <div class="pp-cas-search">
          <i data-lucide="search"></i>
          <input type="text" id="ppCasSearchInp" placeholder="Tìm khách hàng, SKU xuất bán, thị trường..." autocomplete="off">
        </div>
        <div class="pp-cas-tabs" id="ppCasTabs">
          <button type="button" class="pp-cas-tab is-active" data-filter="ALL">Tất cả (${linkedSales.length})</button>
          <button type="button" class="pp-cas-tab" data-filter="MODIFIED" id="ppCasTabMod">Đã chọn sửa (0)</button>
          <button type="button" class="pp-cas-tab is-loss-tab" data-filter="LOSS" id="ppCasTabLoss">Lỗ / Biên âm (0)</button>
          ${hasCrossCurr ? `<button type="button" class="pp-cas-tab" data-filter="CROSS">Khác tiền tệ</button>` : ''}
        </div>
      </div>

      <div class="pp-cas-formula">
        <div class="pp-cas-formula-group">
          ${showPurchasePresets ? `
            <button type="button" class="pp-cas-preset-btn" id="ppCasPresetDelta" title="Cộng đúng mức chênh lệch giá mua vào cho các khách hàng đang tích chọn">
              <i data-lucide="plus-circle"></i>
              <span>+ Chênh lệch mua</span>
            </button>
            <button type="button" class="pp-cas-preset-btn" id="ppCasPresetPct" title="Tăng/giảm theo đúng % biến động giá mua để giữ nguyên biên lợi nhuận %">
              <i data-lucide="percent"></i>
              <span>Giữ biên % cũ</span>
            </button>
          ` : ''}
          <div class="pp-cas-custom-bar">
            <select id="ppCasCustomOp" class="pp-cas-mini-sel" aria-label="Tăng hoặc giảm">
              <option value="add">Tăng (+)</option>
              <option value="sub">Giảm (-)</option>
            </select>
            <input type="number" id="ppCasCustomVal" class="pp-cas-mini-inp" step="0.01" min="0" placeholder="0.00" aria-label="Mức điều chỉnh">
            <select id="ppCasCustomUnit" class="pp-cas-mini-sel" aria-label="Đơn vị điều chỉnh">
              <option value="ABS">${buyCurr === 'VND' ? '₫' : '$'}</option>
              <option value="PCT">%</option>
            </select>
            <button type="button" class="pp-cas-preset-btn" id="ppCasApplyCustom">
              <i data-lucide="check"></i>
              <span id="ppCasApplyCustomLbl">Áp cho đã chọn</span>
            </button>
          </div>
        </div>
        <button type="button" class="pp-cas-preset-btn" id="ppCasResetChecked" title="Khôi phục về giá bán hiện hành cho các dòng đang tích chọn">
          <i data-lucide="rotate-ccw"></i>
          <span>Đặt lại giá cũ</span>
        </button>
      </div>

      <div class="pp-cas-table-wrap">
        <table class="pp-cas-table">
          <thead>
            <tr>
              <th class="pp-cas-chk-col">
                <input type="checkbox" id="ppCasCheckAll" class="pp-cas-chk" title="Chọn / bỏ chọn toàn bộ dòng đang hiển thị">
              </th>
              <th>Khách hàng &amp; Kênh bán</th>
              <th class="is-right">Giá bán cũ</th>
              <th class="is-right">Giá bán mới (1 KG)</th>
              <th class="is-right">Biên gộp mới</th>
            </tr>
          </thead>
          <tbody id="ppCasTbody"></tbody>
        </table>
      </div>
    </div>
  `;

  refreshIcons();

  const searchInp = hostEl.querySelector('#ppCasSearchInp');
  const tabsWrap = hostEl.querySelector('#ppCasTabs');
  const tabModBtn = hostEl.querySelector('#ppCasTabMod');
  const tabLossBtn = hostEl.querySelector('#ppCasTabLoss');
  const checkAllEl = hostEl.querySelector('#ppCasCheckAll');
  const tbodyEl = hostEl.querySelector('#ppCasTbody');
  const applyCustomLbl = hostEl.querySelector('#ppCasApplyCustomLbl');

  const isRowModified = (st) => st.checked && Math.abs(Number(st.newPrice) - Number(st.oldPrice)) > 0.00001;

  const getFilteredEntries = () => {
    const newBuy = Number(getNewBuyPrice() || 0);
    const q = searchKw.trim().toLowerCase();
    return Array.from(rowStates.values()).filter(st => {
      const s = st.sale;
      if (q) {
        const hay = `${s.customerName || ''} ${s.outputSku || ''} ${s.outputProductName || ''} ${s.destinationCountry || ''} ${formatCountryText(s.destinationCountry)} ${SALE_CUST_TYPE_MAP[s.customerType] || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (activeFilter === 'MODIFIED') return isRowModified(st);
      if (activeFilter === 'LOSS') {
        const effectiveSell = st.checked ? st.newPrice : st.oldPrice;
        return calcSaleMarginMetrics(s, effectiveSell, newBuy, buyCurr).isLoss;
      }
      if (activeFilter === 'CROSS') {
        return String(s.currency || 'USD').toUpperCase() !== buyCurr;
      }
      return true;
    });
  };

  const getSummary = () => {
    const newBuy = Number(getNewBuyPrice() || 0);
    let checkedCount = 0;
    let modifiedCount = 0;
    let lossCount = 0;
    rowStates.forEach(st => {
      if (st.checked) checkedCount++;
      if (isRowModified(st)) modifiedCount++;
      const effSell = st.checked ? st.newPrice : st.oldPrice;
      if (calcSaleMarginMetrics(st.sale, effSell, newBuy, buyCurr).isLoss) lossCount++;
    });
    return { total: rowStates.size, checkedCount, modifiedCount, lossCount };
  };

  const syncHeaderAndBadges = () => {
    const sum = getSummary();
    if (tabModBtn) tabModBtn.textContent = `Đã chọn sửa (${sum.modifiedCount})`;
    if (tabLossBtn) {
      tabLossBtn.textContent = `Lỗ / Biên âm (${sum.lossCount})`;
      tabLossBtn.classList.toggle('is-has-loss', sum.lossCount > 0);
    }
    if (applyCustomLbl) {
      applyCustomLbl.textContent = sum.checkedCount > 0
        ? `Áp cho ${sum.checkedCount} KH`
        : 'Áp cho đã chọn';
    }

    const visible = getFilteredEntries();
    if (checkAllEl) {
      const visChecked = visible.filter(st => st.checked).length;
      checkAllEl.checked = visible.length > 0 && visChecked === visible.length;
      checkAllEl.indeterminate = visChecked > 0 && visChecked < visible.length;
    }

    onStateChange(sum);
  };

  const formatDeltaHtml = (st) => {
    const sCurr = String(st.sale.currency || 'USD').toUpperCase();
    const diff = Number(st.newPrice) - Number(st.oldPrice);
    if (!st.checked || Math.abs(diff) <= 0.00001) {
      return `<div class="pp-cas-delta-sub is-same">Giữ nguyên</div>`;
    }
    const sign = diff > 0 ? '+' : '-';
    const diffStr = sCurr === 'VND'
      ? `${sign}${Math.round(Math.abs(diff)).toLocaleString('vi-VN')} ₫`
      : `${sign}$${Math.abs(diff).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
    const pct = st.oldPrice > 0 ? ` (${sign}${Math.abs((diff / st.oldPrice) * 100).toFixed(1)}%)` : '';
    return `<div class="pp-cas-delta-sub ${diff > 0 ? 'is-up' : 'is-down'}">${diffStr}${pct}</div>`;
  };

  const formatMarginHtml = (st, newBuy) => {
    const effSell = st.checked ? st.newPrice : st.oldPrice;
    const m = calcSaleMarginMetrics(st.sale, effSell, newBuy, buyCurr);
    const pctTxt = m.pct !== null ? `${m.pct >= 0 ? '+' : ''}${m.pct.toFixed(1)}%` : '—';
    return {
      isLoss: m.isLoss,
      html: `
        <div class="pp-cas-margin-val ${m.cls}">${m.diffTxt}</div>
        <div class="pp-cas-margin-sub ${m.isLoss ? 'is-neg' : ''}">${m.isLoss ? `Lỗ (${pctTxt})` : `Biên ${pctTxt}`}${m.crossCurr ? ' · QĐ' : ''}</div>
      `
    };
  };

  const updateRowDomInPlace = (tr, st) => {
    const newBuy = Number(getNewBuyPrice() || 0);
    const mod = isRowModified(st);
    const marginObj = formatMarginHtml(st, newBuy);

    tr.classList.toggle('is-modified', mod);
    tr.classList.toggle('is-loss', marginObj.isLoss);

    const chk = tr.querySelector('.pp-cas-row-chk');
    if (chk) chk.checked = st.checked;

    const inp = tr.querySelector('.pp-cas-price-inp');
    if (inp) inp.classList.toggle('is-changed', mod);

    const deltaSlot = tr.querySelector('.pp-cas-delta-slot');
    if (deltaSlot) deltaSlot.innerHTML = formatDeltaHtml(st);

    const marginSlot = tr.querySelector('.pp-cas-margin-cell');
    if (marginSlot) marginSlot.innerHTML = marginObj.html;
  };

  const renderRows = () => {
    const visible = getFilteredEntries();
    const newBuy = Number(getNewBuyPrice() || 0);

    if (visible.length === 0) {
      tbodyEl.innerHTML = `
        <tr>
          <td colspan="5" class="pp-cas-empty-row">Không có khách hàng nào khớp bộ lọc hiện tại.</td>
        </tr>
      `;
      syncHeaderAndBadges();
      return;
    }

    tbodyEl.innerHTML = visible.map(st => {
      const s = st.sale;
      const idSafe = esc(s.id);
      const sCurr = String(s.currency || 'USD').toUpperCase();
      const cType = SALE_CUST_TYPE_MAP[s.customerType] || s.customerType || '';
      const market = s.destinationCountry ? formatCountryText(s.destinationCountry) : '';
      const mod = isRowModified(st);
      const marginObj = formatMarginHtml(st, newBuy);
      const step = sCurr === 'VND' ? '100' : '0.0001';

      return `
        <tr data-sale-id="${idSafe}" class="${mod ? 'is-modified' : ''} ${marginObj.isLoss ? 'is-loss' : ''}">
          <td class="pp-cas-chk-col">
            <input type="checkbox" class="pp-cas-chk pp-cas-row-chk" data-sale-id="${idSafe}" ${st.checked ? 'checked' : ''} aria-label="Chọn điều chỉnh giá cho ${esc(s.customerName || '')}">
          </td>
          <td>
            <div class="pp-cas-cust-name">${esc(s.customerName || 'Khách lẻ / Chung')}</div>
            <div class="pp-cas-cust-sub">
              ${s.outputSku ? `<span class="pp-cas-sku-chip">${esc(s.outputSku)}</span>` : ''}
              ${cType ? `<span>${esc(cType)}</span>` : ''}
              ${market && market !== '—' ? `<span>· ${esc(market)}</span>` : ''}
              <span class="pp-curr-badge ${sCurr === 'VND' ? 'is-vnd' : 'is-usd'}" style="min-width:32px; padding:0 4px; font-size:10px;">${esc(sCurr)}</span>
            </div>
          </td>
          <td class="pp-cas-old-price">${fmtAmountPlain(st.oldPrice, sCurr)}</td>
          <td class="pp-cas-edit-cell">
            <input type="number" class="pp-cas-price-inp ${mod ? 'is-changed' : ''}" data-sale-id="${idSafe}" step="${step}" min="0" value="${st.newPrice}" aria-label="Giá bán mới cho ${esc(s.customerName || '')}">
            <div class="pp-cas-delta-slot">${formatDeltaHtml(st)}</div>
          </td>
          <td class="pp-cas-margin-cell">${marginObj.html}</td>
        </tr>
      `;
    }).join('');

    tbodyEl.querySelectorAll('.pp-cas-row-chk').forEach(chk => {
      chk.addEventListener('change', () => {
        const sid = chk.getAttribute('data-sale-id');
        const st = rowStates.get(sid);
        if (!st) return;
        st.checked = chk.checked;
        const tr = chk.closest('tr');
        if (tr) updateRowDomInPlace(tr, st);
        syncHeaderAndBadges();
      });
    });

    tbodyEl.querySelectorAll('.pp-cas-price-inp').forEach(inp => {
      inp.addEventListener('input', () => {
        const sid = inp.getAttribute('data-sale-id');
        const st = rowStates.get(sid);
        if (!st) return;
        const val = parseFloat(inp.value);
        st.newPrice = Number.isNaN(val) ? st.oldPrice : Math.max(0, val);
        st.checked = Math.abs(st.newPrice - st.oldPrice) > 0.00001;
        const tr = inp.closest('tr');
        if (tr) updateRowDomInPlace(tr, st);
        syncHeaderAndBadges();
      });
    });

    syncHeaderAndBadges();
  };

  const applyFormulaToChecked = (fn, emptyWarn) => {
    const targets = Array.from(rowStates.values()).filter(st => st.checked);
    if (targets.length === 0) {
      showToast(emptyWarn || 'Hãy tích chọn ít nhất 1 khách hàng cần áp dụng công thức', 'warning');
      return;
    }
    let applied = 0;
    targets.forEach(st => {
      const next = fn(st);
      if (next !== null && !Number.isNaN(next)) {
        st.newPrice = roundSalePrice(next, st.sale.currency);
        st.checked = Math.abs(st.newPrice - st.oldPrice) > 0.00001;
        applied++;
      }
    });
    renderRows();
    if (applied > 0) {
      showToast(`Đã áp mức giá đề xuất cho ${applied} khách hàng (có thể chỉnh tay từng dòng)`, 'info');
    }
  };

  searchInp?.addEventListener('input', () => {
    searchKw = searchInp.value || '';
    renderRows();
  });

  tabsWrap?.querySelectorAll('.pp-cas-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      activeFilter = btn.getAttribute('data-filter') || 'ALL';
      tabsWrap.querySelectorAll('.pp-cas-tab').forEach(b => b.classList.toggle('is-active', b === btn));
      renderRows();
    });
  });

  checkAllEl?.addEventListener('change', () => {
    const visible = getFilteredEntries();
    visible.forEach(st => { st.checked = checkAllEl.checked; });
    renderRows();
  });

  hostEl.querySelector('#ppCasPresetDelta')?.addEventListener('click', () => {
    const newBuy = Number(getNewBuyPrice() || 0);
    const buyDelta = newBuy - oldBuyVal;
    if (Math.abs(buyDelta) <= 0.00001) {
      showToast('Hãy nhập Đơn giá mua mới khác giá cũ trước khi áp chênh lệch', 'warning');
      return;
    }
    applyFormulaToChecked((st) => {
      const sCurr = String(st.sale.currency || 'USD').toUpperCase();
      const rate = Number(st.sale.exchangeRate || 25450);
      if (sCurr === buyCurr) return st.oldPrice + buyDelta;
      if (buyCurr === 'USD' && sCurr === 'VND') return st.oldPrice + buyDelta * rate;
      if (buyCurr === 'VND' && sCurr === 'USD' && rate > 0) return st.oldPrice + buyDelta / rate;
      return null;
    });
  });

  hostEl.querySelector('#ppCasPresetPct')?.addEventListener('click', () => {
    const newBuy = Number(getNewBuyPrice() || 0);
    if (oldBuyVal <= 0 || Math.abs(newBuy - oldBuyVal) <= 0.00001) {
      showToast('Hãy nhập Đơn giá mua mới khác giá cũ trước khi áp theo % biến động', 'warning');
      return;
    }
    const ratio = newBuy / oldBuyVal;
    applyFormulaToChecked((st) => st.oldPrice * ratio);
  });

  hostEl.querySelector('#ppCasApplyCustom')?.addEventListener('click', () => {
    const op = hostEl.querySelector('#ppCasCustomOp')?.value || 'add';
    const rawVal = parseFloat(hostEl.querySelector('#ppCasCustomVal')?.value || '');
    const unit = hostEl.querySelector('#ppCasCustomUnit')?.value || 'ABS';
    if (Number.isNaN(rawVal) || rawVal <= 0) {
      showToast('Nhập số tiền hoặc % cần điều chỉnh (> 0)', 'warning');
      hostEl.querySelector('#ppCasCustomVal')?.focus();
      return;
    }
    const sign = op === 'sub' ? -1 : 1;
    applyFormulaToChecked((st) => {
      if (unit === 'PCT') {
        return st.oldPrice * (1 + (sign * rawVal) / 100);
      }
      const sCurr = String(st.sale.currency || 'USD').toUpperCase();
      const rate = Number(st.sale.exchangeRate || 25450);
      if (sCurr === buyCurr) return st.oldPrice + sign * rawVal;
      if (buyCurr === 'USD' && sCurr === 'VND') return st.oldPrice + sign * rawVal * rate;
      if (buyCurr === 'VND' && sCurr === 'USD' && rate > 0) return st.oldPrice + (sign * rawVal) / rate;
      return st.oldPrice + sign * rawVal;
    });
  });

  hostEl.querySelector('#ppCasResetChecked')?.addEventListener('click', () => {
    const targets = Array.from(rowStates.values()).filter(st => st.checked);
    if (targets.length === 0) {
      showToast('Hãy tích chọn các dòng muốn đặt lại về giá bán cũ', 'warning');
      return;
    }
    targets.forEach(st => {
      st.newPrice = st.oldPrice;
      st.checked = false;
    });
    renderRows();
  });

  renderRows();

  return {
    refreshForBuyPrice: () => {
      if (activeFilter === 'LOSS') {
        renderRows();
        return;
      }
      tbodyEl.querySelectorAll('tr[data-sale-id]').forEach(tr => {
        const st = rowStates.get(tr.getAttribute('data-sale-id'));
        if (st) updateRowDomInPlace(tr, st);
      });
      syncHeaderAndBadges();
    },
    getSelectedAdjustments: () => {
      const list = [];
      rowStates.forEach(st => {
        if (isRowModified(st)) {
          list.push({
            salePriceId: st.sale.id,
            newUnitPrice: Number(st.newPrice)
          });
        }
      });
      return list;
    },
    getSummary
  };
}

// ─── Drawer 2: Điều Chỉnh Giá Mua Vào (Khóa NCC + Tùy biến Giá Bán từng KH) ───
window.xnkOpenUpdatePurchaseModal = async function(id) {
  let item = null;
  let allSalePrices = [];
  try {
    const [res, spRes] = await Promise.all([
      api.get(`/api/purchase-prices/${id}`),
      api.get('/api/sale-prices').catch(() => ({ data: [] }))
    ]);
    item = res.data;
    allSalePrices = spRes?.data?.items || spRes?.data || [];
  } catch {
    showToast('Lỗi khi tải thông tin giá mua', 'error');
    return;
  }

  const linkedSales = findLinkedSalePricesForPurchase(item, allSalePrices);
  const buyCurr = String(item.currency || 'USD').toUpperCase();
  const oldBuyVal = Number(item.unitPrice || 0);
  const curPriceFormatted = fmtAmountPlain(oldBuyVal, buyCurr);
  const supplierDisplay = item.supplierName
    ? `${item.supplierName}${item.countryOfOrigin ? ` (${formatCountryText(item.countryOfOrigin)})` : ''}`
    : 'Chưa thiết lập';
  const currencyDisplay = buyCurr === 'VND' ? 'VND (₫ - Đồng Việt Nam)' : 'USD ($ - Đô la Mỹ)';

  const titleHtml = `
    <span class="pp-drawer-head">
      <span class="pp-sku-pill">${esc(item.productSku)}</span>
      <span class="pp-drawer-sub">Điều chỉnh giá mua vào</span>
    </span>
  `;

  const content = `
    <div class="pp-form">
      <!-- Current Item Summary Card -->
      <div class="pp-current-card">
        <div class="pp-current-top">
          <div class="pp-current-title">
            <span>${esc(item.productName)}</span>
          </div>
        </div>
        <div class="pp-current-meta">
          ${item.countryOfOrigin ? `<span>Xuất xứ: <strong>${esc(formatCountryText(item.countryOfOrigin))}</strong></span>` : ''}
          ${item.supplierName ? `<span>· NCC: <strong>${esc(item.supplierName)}</strong></span>` : ''}
          <span>· Kênh bán ảnh hưởng: <strong>${linkedSales.length} khách hàng</strong></span>
        </div>
        <div class="pp-current-price-bar">
          <span class="pp-current-price-lbl">Giá mua hiện hành (từ ${formatDate(item.effectiveDate)})</span>
          <span class="pp-current-price-val">${curPriceFormatted}<small>/kg</small></span>
        </div>
      </div>

      <!-- Locked Supplier + Editable Unit Price Only -->
      <div class="pp-section">
        <div class="pp-section-title">
          <i data-lucide="sliders-horizontal"></i>
          <span>Thông tin mức giá mua mới</span>
        </div>

        <div class="pp-grid-2">
          <div class="pp-field">
            <label class="pp-label pp-label-flex">
              <span>Đối tác (Nhà cung cấp)</span>
              <span class="pp-lock-tag" title="Không được thay đổi Nhà cung cấp khi điều chỉnh giá mua vào">
                <i data-lucide="lock"></i>
                <span>Khóa</span>
              </span>
            </label>
            <input type="text" class="pp-input is-locked" value="${esc(supplierDisplay)}" readonly disabled>
          </div>
          <div class="pp-field">
            <label class="pp-label pp-label-flex">
              <span>Tiền tệ</span>
              <span class="pp-lock-tag" title="Tiền tệ được khóa theo bảng giá hiện hành">
                <i data-lucide="lock"></i>
                <span>Khóa</span>
              </span>
            </label>
            <input type="text" class="pp-input is-locked" value="${esc(currencyDisplay)}" readonly disabled>
          </div>
        </div>

        <div class="pp-grid-2">
          <div class="pp-field">
            <label class="pp-label is-req pp-label-flex">
              <span>Đơn giá mua mới (1 KG)</span>
              <span id="ppUpdDeltaPill" class="pp-price-delta-pill is-flat">Không đổi</span>
            </label>
            <input type="number" id="ppUpdUnitPrice" step="${buyCurr === 'VND' ? '100' : '0.0001'}" min="0" class="pp-input pp-input-price" value="${oldBuyVal}">
          </div>
          <div class="pp-field">
            <label class="pp-label is-req">Ngày bắt đầu áp dụng</label>
            <input type="date" id="ppUpdEffectiveDate" class="pp-input" value="${new Date().toISOString().slice(0, 10)}">
          </div>
        </div>

        <div class="pp-field">
          <label class="pp-label">Lý do điều chỉnh giá mua</label>
          <textarea id="ppUpdNotes" class="pp-textarea" rows="2" placeholder="VD: Nhà cung cấp báo tăng giá nguyên liệu theo phụ lục tháng mới..."></textarea>
        </div>
      </div>

      ${linkedSales.length > 0 ? `<div id="ppUpdCascadeHost"></div>` : ''}

      <!-- Data Integrity Notice -->
      <div class="pp-integrity-note">
        <i data-lucide="shield-check"></i>
        <div>
          <strong>Bảo toàn lịch sử &amp; Đồng bộ giá vốn:</strong> Mức giá mua cũ (<strong>${curPriceFormatted}</strong>) được tự động lưu vào <strong>Lịch sử giá</strong>. Các khách hàng không tích chọn sẽ <strong>giữ nguyên giá bán cũ</strong> nhưng tự động cập nhật giá vốn mới để theo dõi biên lợi nhuận chính xác.
        </div>
      </div>
    </div>
  `;

  const footer = `
    <div class="pp-drawer-footer is-split">
      <div class="pp-cas-footer-meta" id="ppUpdFooterSummary">
        ${linkedSales.length > 0
          ? `<span>Giữ nguyên giá bán cho <strong>${linkedSales.length}</strong> khách hàng</span>`
          : `<span>Chỉ thay đổi Đơn giá mua mới (1 KG)</span>`}
      </div>
      <div style="display:flex; align-items:center; gap:8px;">
        <button type="button" class="uwx-btn" onclick="window.closeModal()">Hủy bỏ</button>
        <button type="button" class="uwx-btn uwx-btn-primary" id="btnConfirmUpdPurchase">
          <i data-lucide="check"></i>
          <span id="ppUpdSaveLabel">Lưu mức giá mới</span>
        </button>
      </div>
    </div>
  `;

  const drawerWidth = linkedSales.length > 0 ? 'min(920px, 96vw)' : '540px';
  openModal(titleHtml, content, footer, { variant: 'drawer', width: drawerWidth, staticBackdrop: true });
  refreshIcons();

  const priceInp = document.getElementById('ppUpdUnitPrice');
  const deltaPill = document.getElementById('ppUpdDeltaPill');
  const footerSummaryEl = document.getElementById('ppUpdFooterSummary');
  const saveLabelEl = document.getElementById('ppUpdSaveLabel');

  const getNewBuyVal = () => {
    const v = parseFloat(priceInp?.value ?? '');
    return Number.isNaN(v) ? oldBuyVal : Math.max(0, v);
  };

  const renderFooterSummary = (sum) => {
    if (!footerSummaryEl) return;
    if (!sum || sum.total === 0) return;
    const kept = sum.total - sum.modifiedCount;
    const parts = [
      `<span>Điều chỉnh giá bán: <strong>${sum.modifiedCount}/${sum.total}</strong> KH · Giữ nguyên: <strong>${kept}</strong> KH</span>`
    ];
    if (sum.lossCount > 0) {
      parts.push(`
        <span class="pp-cas-loss-warn">
          <i data-lucide="alert-triangle"></i>
          <span>${sum.lossCount} KH đang bán dưới giá vốn mới</span>
        </span>
      `);
    }
    footerSummaryEl.innerHTML = parts.join('');
    if (saveLabelEl) {
      saveLabelEl.textContent = sum.modifiedCount > 0
        ? `Lưu giá mua & ${sum.modifiedCount} giá bán`
        : 'Lưu mức giá mới';
    }
    refreshIcons();
  };

  const cascadeCtrl = linkedSales.length > 0
    ? mountSaleCascadeMatrix(document.getElementById('ppUpdCascadeHost'), {
        item,
        linkedSales,
        getNewBuyPrice: getNewBuyVal,
        showPurchasePresets: true,
        onStateChange: renderFooterSummary
      })
    : null;

  const updateBuyDeltaPill = () => {
    const newVal = getNewBuyVal();
    const diff = newVal - oldBuyVal;
    if (deltaPill) {
      if (Math.abs(diff) <= 0.00001) {
        deltaPill.className = 'pp-price-delta-pill is-flat';
        deltaPill.textContent = 'Không đổi';
      } else {
        const sign = diff > 0 ? '+' : '-';
        const txt = buyCurr === 'VND'
          ? `${sign}${Math.round(Math.abs(diff)).toLocaleString('vi-VN')} ₫`
          : `${sign}$${Math.abs(diff).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
        const pct = oldBuyVal > 0 ? ` (${sign}${Math.abs((diff / oldBuyVal) * 100).toFixed(1)}%)` : '';
        deltaPill.className = `pp-price-delta-pill ${diff > 0 ? 'is-up' : 'is-down'}`;
        deltaPill.textContent = `${txt}${pct}`;
      }
    }
    cascadeCtrl?.refreshForBuyPrice();
  };

  priceInp?.addEventListener('input', updateBuyDeltaPill);
  setTimeout(() => { priceInp?.focus(); priceInp?.select(); }, 40);

  document.getElementById('btnConfirmUpdPurchase')?.addEventListener('click', async () => {
    const unitPrice = parseFloat(priceInp?.value ?? '');
    const effectiveDate = document.getElementById('ppUpdEffectiveDate')?.value;
    const notes = document.getElementById('ppUpdNotes')?.value || '';

    if (Number.isNaN(unitPrice) || unitPrice < 0) {
      showToast('Đơn giá mua mới không hợp lệ', 'warning');
      priceInp?.focus();
      return;
    }

    const salePriceAdjustments = cascadeCtrl ? cascadeCtrl.getSelectedAdjustments() : [];

    try {
      const res = await api.post('/api/purchase-prices', {
        productId: item.productId,
        supplierId: item.supplierId || null,
        supplierName: item.supplierName || null,
        currency: buyCurr,
        unitPrice,
        notes: notes.trim() || `Điều chỉnh từ ${oldBuyVal} sang ${unitPrice}`,
        effectiveDate: effectiveDate ? new Date(effectiveDate).toISOString() : new Date().toISOString(),
        isPriceAdjustment: true,
        salePriceAdjustments: salePriceAdjustments.length > 0 ? salePriceAdjustments : null
      });
      showToast(res?.message || 'Đã lưu mức giá mới và bảo lưu giá cũ vào lịch sử!', 'success');
      closeModal();
      if (document.getElementById('purchaseTbody')) await loadPurchasePrices();
      window.dispatchEvent(new CustomEvent('xnk:pricing-updated'));
    } catch {
      // api.post đã hiển thị lỗi chi tiết từ server
    }
  });
};

// ─── Drawer 2B: Điều Chỉnh Hàng Loạt Giá Bán Ra (Cho các KH còn lại sau này) ─
async function openBatchSaleAdjustModal(item, linkedSales) {
  if (!linkedSales || linkedSales.length === 0) {
    showToast('Chưa có khách hàng nào gắn giá bán với mặt hàng này', 'warning');
    return;
  }

  const buyCurr = String(item.currency || 'USD').toUpperCase();
  const buyVal = Number(item.unitPrice || 0);
  const currentPriceText = fmtAmountPlain(buyVal, buyCurr);

  const titleHtml = `
    <span class="pp-drawer-head">
      <span class="pp-sku-pill">${esc(item.productSku)}</span>
      <span class="pp-drawer-sub">Điều chỉnh giá bán theo nhóm khách hàng</span>
    </span>
  `;

  const content = `
    <div class="pp-form">
      <div class="pp-current-card">
        <div class="pp-current-top">
          <div class="pp-current-title"><span>${esc(item.productName)}</span></div>
        </div>
        <div class="pp-current-meta">
          <span>NCC: <strong>${esc(item.supplierName || '—')}</strong></span>
          <span>· Giá mua vào hiện hành: <strong>${currentPriceText}/kg</strong></span>
        </div>
      </div>

      <div class="pp-section">
        <div class="pp-grid-2">
          <div class="pp-field">
            <label class="pp-label is-req">Ngày hiệu lực mức giá bán mới</label>
            <input type="date" id="ppBatchEffectiveDate" class="pp-input" value="${new Date().toISOString().slice(0, 10)}">
          </div>
          <div class="pp-field">
            <label class="pp-label">Ghi chú chung (tùy chọn)</label>
            <input type="text" id="ppBatchNotes" class="pp-input" placeholder="VD: Cập nhật giá bán đợt 2 sau khi thống nhất với khách...">
          </div>
        </div>
      </div>

      <div id="ppBatchCascadeHost"></div>
    </div>
  `;

  const footer = `
    <div class="pp-drawer-footer is-split">
      <div class="pp-cas-footer-meta" id="ppBatchFooterSummary">
        <span>Chọn các khách hàng cần điều chỉnh giá bán</span>
      </div>
      <div style="display:flex; align-items:center; gap:8px;">
        <button type="button" class="uwx-btn" onclick="window.closeModal()">Hủy bỏ</button>
        <button type="button" class="uwx-btn uwx-btn-primary" id="btnConfirmBatchSale" disabled>
          <i data-lucide="check"></i>
          <span id="ppBatchSaveLabel">Lưu giá bán mới</span>
        </button>
      </div>
    </div>
  `;

  openModal(titleHtml, content, footer, { variant: 'drawer', width: 'min(920px, 96vw)', staticBackdrop: true });
  refreshIcons();

  const footerSummaryEl = document.getElementById('ppBatchFooterSummary');
  const saveBtn = document.getElementById('btnConfirmBatchSale');
  const saveLabelEl = document.getElementById('ppBatchSaveLabel');

  const cascadeCtrl = mountSaleCascadeMatrix(document.getElementById('ppBatchCascadeHost'), {
    item,
    linkedSales,
    getNewBuyPrice: () => buyVal,
    showPurchasePresets: false,
    onStateChange: (sum) => {
      if (footerSummaryEl) {
        const parts = [`<span>Đã chọn sửa: <strong>${sum.modifiedCount}/${sum.total}</strong> khách hàng</span>`];
        if (sum.lossCount > 0) {
          parts.push(`
            <span class="pp-cas-loss-warn">
              <i data-lucide="alert-triangle"></i>
              <span>${sum.lossCount} KH đang bán dưới giá vốn</span>
            </span>
          `);
        }
        footerSummaryEl.innerHTML = parts.join('');
        refreshIcons();
      }
      if (saveBtn) saveBtn.disabled = sum.modifiedCount === 0;
      if (saveLabelEl) {
        saveLabelEl.textContent = sum.modifiedCount > 0
          ? `Cập nhật ${sum.modifiedCount} giá bán`
          : 'Lưu giá bán mới';
      }
    }
  });

  saveBtn?.addEventListener('click', async () => {
    const rawAdjs = cascadeCtrl?.getSelectedAdjustments() || [];
    if (rawAdjs.length === 0) {
      showToast('Chưa có khách hàng nào thay đổi mức giá bán', 'warning');
      return;
    }
    const effectiveDate = document.getElementById('ppBatchEffectiveDate')?.value;
    const sharedNote = document.getElementById('ppBatchNotes')?.value.trim() || null;

    try {
      const res = await api.post('/api/sale-prices/batch-adjust', {
        effectiveDate: effectiveDate ? new Date(effectiveDate).toISOString() : new Date().toISOString(),
        adjustments: rawAdjs.map(a => ({ ...a, notes: sharedNote }))
      });
      showToast(res?.message || `Đã cập nhật giá bán cho ${rawAdjs.length} khách hàng!`, 'success');
      closeModal();
      window.dispatchEvent(new CustomEvent('xnk:pricing-updated'));
    } catch {
      // api.post đã hiển thị lỗi chi tiết
    }
  });
}

// ─── Drawer 3: Tổng Quan Kênh Bán Ra & Lịch Sử Giá Mua ────────────────────────
async function openPurchaseOverviewModal(id, focusSection = 'sales') {
  let item = null;
  let allSalePrices = [];
  try {
    const [ppRes, spRes] = await Promise.all([
      api.get(`/api/purchase-prices/${id}`),
      api.get('/api/sale-prices').catch(() => ({ data: [] }))
    ]);
    item = ppRes.data;
    allSalePrices = spRes?.data?.items || spRes?.data || [];
  } catch {
    showToast('Lỗi khi tải thông tin giá mua vào', 'error');
    return;
  }

  const history = item.history || [item];
  const linkedSales = findLinkedSalePricesForPurchase(item, allSalePrices);

  const CUST_TYPE_MAP = {
    ParentCompany: 'Công ty Mẹ',
    ForeignBuyer: 'Khách Nước Ngoài',
    Domestic: 'Khách Nội Địa'
  };

  const buyCurr = String(item.currency || 'USD').toUpperCase();
  const buyVal = Number(item.unitPrice || 0);
  const currentPriceText = fmtAmountPlain(buyVal, buyCurr);

  const computeSaleMargin = (s) => {
    const m = calcSaleMarginMetrics(s, s.unitPrice, buyVal, buyCurr);
    return { diffTxt: m.diffTxt, pct: m.pct, isPos: !m.isLoss };
  };

  const salesListHtml = linkedSales.length === 0 ? `
    <div class="pp-ov-empty">
      <span>Chưa có khách hàng nào áp dụng giá bán ra từ mặt hàng nhập này.</span>
      <button type="button" class="pp-link-btn" onclick="window.closeModal(); window.appNavigateTo?.('sale-prices');">
        <span>Thiết lập ngay</span>
        <i data-lucide="arrow-right"></i>
      </button>
    </div>
  ` : `
    <div class="pp-ov-sales-list">
      ${linkedSales.map(s => {
        const sCurr = String(s.currency || 'USD').toUpperCase();
        const sVal = Number(s.unitPrice || 0);
        const sPriceTxt = fmtAmountPlain(sVal, sCurr);
        const m = computeSaleMargin(s);
        const cType = CUST_TYPE_MAP[s.customerType] || s.customerType || '';
        const market = s.destinationCountry ? formatCountryText(s.destinationCountry) : '';
        const metaLine = [cType, market !== '—' ? market : '', s.outputSku ? `SKU xuất: ${s.outputSku}` : ''].filter(Boolean).join(' · ');
        return `
          <div class="pp-ov-sale-row">
            <div class="pp-ov-sale-left">
              <div class="pp-ov-sale-cust">${esc(s.customerName || 'Khách lẻ / Chung')}</div>
              <div class="pp-ov-sale-meta">${esc(metaLine || '—')}</div>
              ${s.notes ? `<div class="pp-ov-sale-note">${esc(s.notes)}</div>` : ''}
            </div>
            <div class="pp-ov-sale-right">
              <div class="pp-ov-sale-price">${sPriceTxt}<span>/kg</span></div>
              <div class="pp-ov-sale-margin ${m.isPos ? 'is-pos' : 'is-neg'}">
                ${m.diffTxt}${m.pct !== null ? ` (${m.pct >= 0 ? '+' : ''}${m.pct.toFixed(1)}%)` : ''}
              </div>
              <div class="pp-ov-sale-date">HL: ${formatDate(s.effectiveDate)}</div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  const historyListHtml = `
    <div class="pp-ov-timeline">
      ${history.map((h, idx) => {
        const isActive = h.isActive;
        const hCurr = String(h.currency || 'USD').toUpperCase();
        const hVal = Number(h.unitPrice || 0);
        const priceFormatted = fmtAmountPlain(hVal, hCurr);
        const prev = history[idx + 1];
        let deltaHtml = '';
        if (prev && String(prev.currency || 'USD').toUpperCase() === hCurr) {
          const d = hVal - Number(prev.unitPrice || 0);
          if (Math.abs(d) > 0.0001) {
            const sign = d > 0 ? '+' : '-';
            const dTxt = hCurr === 'VND'
              ? `${sign}${Math.round(Math.abs(d)).toLocaleString('vi-VN')} ₫`
              : `${sign}$${Math.abs(d).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
            deltaHtml = `<span class="pp-ov-delta ${d > 0 ? 'is-up' : 'is-down'}">${dTxt}</span>`;
          }
        }
        return `
          <div class="pp-ov-audit-row ${isActive ? 'is-active' : ''}">
            <div class="pp-ov-audit-dot"></div>
            <div class="pp-ov-audit-main">
              <div class="pp-ov-audit-top">
                <div class="pp-ov-audit-price-grp">
                  <span class="pp-ov-audit-price">${priceFormatted}<span>/kg</span></span>
                  ${deltaHtml}
                  ${isActive ? '<span class="pp-ov-active-badge">Đang áp dụng</span>' : ''}
                </div>
                <span class="pp-ov-audit-date">${formatDate(h.effectiveDate)}</span>
              </div>
              <div class="pp-ov-audit-sub">
                <span>${esc(h.supplierName || '—')}</span>
                <span>·</span>
                <span>${esc(h.createdBy || 'Hệ thống')} (${formatDate(h.createdAt)})</span>
              </div>
              ${h.notes ? `<div class="pp-ov-audit-note">${esc(h.notes)}</div>` : ''}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  const titleHtml = `
    <span class="pp-drawer-head">
      <span class="pp-sku-pill">${esc(item.productSku)}</span>
      <span class="pp-drawer-sub">Chi tiết giá nhập</span>
    </span>
  `;

  const content = `
    <div class="pp-ov-root">
      <!-- 1. Hero Summary Card -->
      <div class="pp-ov-hero">
        <div class="pp-ov-prod-name">${esc(item.productName)}</div>
        <div class="pp-ov-kv-grid">
          <div class="pp-ov-kv">
            <span class="pp-ov-kv-label">Giá mua hiện tại</span>
            <span class="pp-ov-kv-val pp-ov-kv-price">${currentPriceText}<span>/kg</span></span>
          </div>
          <div class="pp-ov-kv">
            <span class="pp-ov-kv-label">Ngày hiệu lực</span>
            <span class="pp-ov-kv-val pp-ov-mono">${formatDate(item.effectiveDate)}</span>
          </div>
          <div class="pp-ov-kv">
            <span class="pp-ov-kv-label">Nhà cung cấp</span>
            <span class="pp-ov-kv-val">${esc(item.supplierName || '—')}</span>
          </div>
          <div class="pp-ov-kv">
            <span class="pp-ov-kv-label">Xuất xứ · Tiền tệ</span>
            <span class="pp-ov-kv-val">${esc(item.countryOfOrigin ? formatCountryText(item.countryOfOrigin) : '—')} · ${esc(buyCurr)}</span>
          </div>
        </div>
      </div>

      <!-- 2. Linked Sales Channels -->
      <div class="pp-ov-block" id="pmd-sec-sales">
        <div class="pp-ov-head">
          <div class="pp-ov-title">
            <i data-lucide="users"></i>
            <span>Kênh bán ra (Khách hàng &amp; Giá bán)</span>
            <span class="pp-ov-count">${linkedSales.length}</span>
          </div>
          <div style="display:flex; align-items:center; gap:12px;">
            ${linkedSales.length > 0 ? `
              <button type="button" class="pp-link-btn" id="btnOvBatchAdjustSales">
                <i data-lucide="sliders-horizontal"></i>
                <span>Điều chỉnh nhóm KH</span>
              </button>
            ` : ''}
            <button type="button" class="pp-link-btn" onclick="window.closeModal(); window.appNavigateTo?.('sale-prices');">
              <i data-lucide="plus"></i>
              <span>Thêm giá bán</span>
            </button>
          </div>
        </div>
        ${salesListHtml}
      </div>

      <!-- 3. Purchase Price History -->
      <div class="pp-ov-block" id="pmd-sec-history">
        <div class="pp-ov-head">
          <div class="pp-ov-title">
            <i data-lucide="history"></i>
            <span>Lịch sử biến động giá mua</span>
            <span class="pp-ov-count">${history.length}</span>
          </div>
          <button type="button" class="pp-link-btn" onclick="window.xnkOpenUpdatePurchaseModal('${esc(item.id)}')">
            <i data-lucide="square-pen"></i>
            <span>Điều chỉnh giá</span>
          </button>
        </div>
        ${historyListHtml}
      </div>
    </div>
  `;

  const footer = `
    <div class="pp-drawer-footer is-split">
      <button type="button" class="uwx-btn" onclick="window.closeModal(); window.appNavigateTo?.('pricing-summary');">
        <i data-lucide="layers"></i>
        <span>Xem bảng tổng hợp giá</span>
      </button>
      <button type="button" class="uwx-btn" onclick="window.closeModal()">Đóng</button>
    </div>
  `;

  openModal(titleHtml, content, footer, { variant: 'drawer', width: '600px', staticBackdrop: false });
  refreshIcons();

  document.getElementById('btnOvBatchAdjustSales')?.addEventListener('click', () => {
    openBatchSaleAdjustModal(item, linkedSales);
  });

  if (focusSection === 'history') {
    setTimeout(() => {
      document.getElementById('pmd-sec-history')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }
}

window.xnkOpenPurchaseSalesModal = function(id) {
  return openPurchaseOverviewModal(id, 'sales');
};

window.xnkOpenPurchaseHistoryModal = function(id) {
  return openPurchaseOverviewModal(id, 'history');
};

// ─── Xóa Giá Mua Vào ──────────────────────────────────────────────────────────
window.xnkDeletePurchasePrice = async function(id) {
  const confirmed = await showConfirm({
    title: 'Xác nhận xóa giá mua vào',
    message: 'Bạn có chắc chắn muốn xóa bản ghi giá này không? Nếu đây là giá đang kích hoạt, hệ thống sẽ tự động khôi phục giá liền kề trước đó.',
    type: 'danger',
    confirmText: 'Xóa bản ghi',
    cancelText: 'Hủy'
  });
  if (!confirmed) return;

  try {
    await api.delete(`/api/purchase-prices/${id}`);
    showToast('Đã xóa bản ghi giá thành công!', 'success');
    await loadPurchasePrices();
  } catch {
    showToast('Lỗi khi xóa bản ghi', 'error');
  }
};

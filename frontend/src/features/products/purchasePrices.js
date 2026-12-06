/**
 * IMEX N — Bảng Giá Mua Vào Sợi Nguyên Liệu (/purchase-prices)
 * Built on the Canonical Master Data Workspace (.uwx-*) & Modular purchase-prices.css (.pp-*).
 * Strictly preserves 100% existing API contracts, business validations, and workflows.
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

// ─── Module State ─────────────────────────────────────────────────────────────
const TABLE_COLUMNS = [
  { key: 'productSku',      label: 'Mã SKU',               sortable: true,  width: '116px' },
  { key: 'productName',     label: 'Tên hàng hóa mua vào', sortable: true,  minWidth: '210px' },
  { key: 'supplierName',    label: 'Nhà cung cấp',         sortable: true,  minWidth: '195px' },
  { key: 'countryOfOrigin', label: 'Xuất xứ',              sortable: true,  width: '118px' },
  { key: 'currency',        label: 'Tiền tệ',              sortable: true,  width: '84px', center: true },
  { key: 'unitPrice',       label: 'Đơn giá',              sortable: true,  width: '132px', right: true },
  { key: 'effectiveDate',   label: 'Hiệu lực',             sortable: true,  width: '112px' },
  { key: 'notes',           label: 'Ghi chú',              sortable: false, minWidth: '170px' },
  { key: 'createdBy',       label: 'Người tạo',            sortable: true,  width: '116px' },
];

let purchasePricesList = [];
let purchaseFilteredList = [];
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
  purchasePage = 1;
  sortCol = '';
  sortDir = 'asc';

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

          <button type="button" id="btnPurchaseRefresh" class="uwx-btn uwx-btn-icon" title="Nạp lại dữ liệu" aria-label="Làm mới bảng giá mua vào">
            <i data-lucide="refresh-cw"></i>
          </button>
        </div>
      </div>

      <!-- FULL-HEIGHT DATA TABLE -->
      <div class="uwx-table-scroll">
        <table class="uwx-table pp-table" id="purchaseTable">
          <thead id="purchaseThead"></thead>
          <tbody id="purchaseTbody">
            <tr>
              <td colspan="11" class="uwx-empty-cell">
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

function renderPurchaseHeader() {
  const thead = document.getElementById('purchaseThead');
  if (!thead) return;

  thead.innerHTML = `
    <tr>
      <th class="pp-col-stt">STT</th>
      ${TABLE_COLUMNS.map(col => {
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

async function loadPurchasePrices() {
  try {
    const res = await api.get('/api/purchase-prices');
    purchasePricesList = res.data || [];
    applyPurchaseFilterAndSort(false);
  } catch {
    showToast('Lỗi khi tải bảng giá mua vào', 'error');
  }
}

function applyPurchaseFilterAndSort(resetPage = true) {
  const inp = document.getElementById('purchaseSearchInput');
  const clearBtn = document.getElementById('btnClearPurchaseSearch');
  const q = (inp?.value || '').toLowerCase().trim();
  clearBtn?.classList.toggle('visible', q.length > 0);

  if (!q) {
    purchaseFilteredList = [...purchasePricesList];
  } else {
    purchaseFilteredList = purchasePricesList.filter(it =>
      (it.productSku || '').toLowerCase().includes(q) ||
      (it.productName || '').toLowerCase().includes(q) ||
      (it.countryOfOrigin || '').toLowerCase().includes(q) ||
      formatCountryText(it.countryOfOrigin).toLowerCase().includes(q) ||
      (it.supplierName || '').toLowerCase().includes(q) ||
      (it.notes || '').toLowerCase().includes(q)
    );
  }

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

  const sliced = sliceMisaPage(items, purchasePage, purchasePageSize);
  purchasePage = sliced.page;

  if (sliced.total === 0) {
    const hasSearch = Boolean((document.getElementById('purchaseSearchInput')?.value || '').trim());
    tbody.innerHTML = `
      <tr>
        <td colspan="11" class="uwx-empty-cell">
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

    return `
      <tr data-id="${idSafe}">
        <td class="pp-col-stt">${(purchasePage - 1) * purchasePageSize + idx + 1}</td>
        <td>
          <button type="button" class="pp-sku-btn" data-open-overview="${idSafe}" title="Xem chi tiết kênh bán ra & lịch sử giá mua">
            ${esc(it.productSku || '---')}
          </button>
        </td>
        <td>
          <div class="pp-prod-name" title="${esc(it.productName || '')}">${esc(it.productName || '---')}</div>
        </td>
        <td>
          ${it.supplierName
            ? `<div class="pp-sup-name" title="${esc(it.supplierName)}">${esc(it.supplierName)}</div>`
            : '<span class="uwx-muted-dash">—</span>'}
        </td>
        <td>
          ${countryTxt !== '—'
            ? `<span class="pp-origin-tag">${esc(countryTxt)}</span>`
            : '<span class="uwx-muted-dash">—</span>'}
        </td>
        <td style="text-align:center;">
          <span class="pp-curr-badge ${curr === 'VND' ? 'is-vnd' : 'is-usd'}">${esc(curr)}</span>
        </td>
        <td class="uwx-num-cell">
          ${formatPriceHtml(it.unitPrice, curr)}
        </td>
        <td>
          <span class="pp-date-cell">${formatDate(it.effectiveDate)}</span>
        </td>
        <td>
          <div class="pp-note-cell" title="${esc(it.notes || '')}">
            ${it.notes ? esc(it.notes) : '<span class="uwx-muted-dash">—</span>'}
          </div>
        </td>
        <td>
          <span class="pp-author-cell">${esc(it.createdBy || 'Hệ thống')}</span>
        </td>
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

// ─── Drawer 2: Điều Chỉnh Giá Mua Vào ────────────────────────────────────────
window.xnkOpenUpdatePurchaseModal = async function(id) {
  let item = null;
  let suppliers = [];
  try {
    const [res, sRes] = await Promise.all([
      api.get(`/api/purchase-prices/${id}`),
      api.get('/api/suppliers?pageSize=1000').catch(() => ({ data: [] }))
    ]);
    item = res.data;
    suppliers = sRes.data?.items || sRes.items || sRes.data || [];
  } catch {
    showToast('Lỗi khi tải thông tin giá mua', 'error');
    return;
  }

  const curPriceFormatted = item.currency === 'VND'
    ? `${Number(item.unitPrice).toLocaleString('vi-VN')} ₫`
    : `$${Number(item.unitPrice).toFixed(2)}`;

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
        </div>
        <div class="pp-current-price-bar">
          <span class="pp-current-price-lbl">Giá hiện hành (từ ${formatDate(item.effectiveDate)})</span>
          <span class="pp-current-price-val">${curPriceFormatted}<small>/kg</small></span>
        </div>
      </div>

      <!-- Adjustment Form Fields -->
      <div class="pp-section">
        <div class="pp-section-title">
          <i data-lucide="sliders-horizontal"></i>
          <span>Thông tin mức giá điều chỉnh mới</span>
        </div>

        <div class="pp-field">
          <label class="pp-label">Đối tác (Nhà cung cấp)</label>
          <select id="ppUpdSupplierSelect" class="pp-select">
            <option value="">— Giữ nguyên (${esc(item.supplierName || 'Chưa thiết lập')}) —</option>
            ${suppliers.map(s => `
              <option value="${esc(s.id)}" data-name="${esc(s.companyName || s.name)}" data-country="${esc(s.country || '')}" ${item.supplierId === s.id ? 'selected' : ''}>
                ${esc(s.companyName || s.name)} ${s.country ? `(${esc(formatCountryText(s.country))})` : ''}
              </option>
            `).join('')}
            <option value="CUSTOM_OTHER">+ Nhà cung cấp khác (nhập tay)...</option>
          </select>
          <input type="text" id="ppUpdSupplierName" class="pp-input" placeholder="Nhập tên Nhà cung cấp mới..." value="${esc(item.supplierName || '')}" style="margin-top:6px; display:none;">
        </div>

        <div class="pp-grid-2">
          <div class="pp-field">
            <label class="pp-label is-req">Tiền tệ</label>
            <select id="ppUpdCurrency" class="pp-select">
              <option value="USD" ${item.currency === 'USD' ? 'selected' : ''}>USD ($ - Đô la Mỹ)</option>
              <option value="VND" ${item.currency === 'VND' ? 'selected' : ''}>VND (₫ - Đồng Việt Nam)</option>
            </select>
          </div>
          <div class="pp-field">
            <label class="pp-label is-req">Đơn giá mua mới (1 KG)</label>
            <input type="number" id="ppUpdUnitPrice" step="0.0001" min="0" class="pp-input pp-input-price" value="${item.unitPrice}">
          </div>
        </div>

        <div class="pp-field">
          <label class="pp-label is-req">Ngày bắt đầu áp dụng mức giá mới</label>
          <input type="date" id="ppUpdEffectiveDate" class="pp-input" value="${new Date().toISOString().slice(0, 10)}">
        </div>

        <div class="pp-field">
          <label class="pp-label">Lý do điều chỉnh giá mua</label>
          <textarea id="ppUpdNotes" class="pp-textarea" rows="2" placeholder="VD: Điều chỉnh đơn giá theo phụ lục hợp đồng mới..."></textarea>
        </div>
      </div>

      <!-- Data Integrity Notice -->
      <div class="pp-integrity-note">
        <i data-lucide="shield-check"></i>
        <div>
          <strong>Bảo toàn lịch sử tờ khai:</strong> Mức giá mới áp dụng từ ngày hiệu lực đã chọn. Mức giá cũ (<strong>${curPriceFormatted}</strong>) được tự động lưu vào <strong>Lịch sử giá</strong>; các tờ khai và lô hàng quá khứ không bị ảnh hưởng.
        </div>
      </div>
    </div>
  `;

  const footer = `
    <div class="pp-drawer-footer">
      <button type="button" class="uwx-btn" onclick="window.closeModal()">Hủy bỏ</button>
      <button type="button" class="uwx-btn uwx-btn-primary" id="btnConfirmUpdPurchase">
        <i data-lucide="check"></i>
        <span>Lưu mức giá mới</span>
      </button>
    </div>
  `;

  openModal(titleHtml, content, footer, { variant: 'drawer', width: '540px', staticBackdrop: true });
  refreshIcons();

  const supUpdSel = document.getElementById('ppUpdSupplierSelect');
  const supUpdCustomInp = document.getElementById('ppUpdSupplierName');

  supUpdSel?.addEventListener('change', () => {
    if (supUpdSel.value === 'CUSTOM_OTHER') {
      supUpdCustomInp.style.display = 'block';
      supUpdCustomInp.focus();
    } else {
      supUpdCustomInp.style.display = 'none';
      const opt = supUpdSel.options[supUpdSel.selectedIndex];
      if (opt && opt.value) {
        supUpdCustomInp.value = opt.getAttribute('data-name') || opt.text.trim();
      }
    }
  });

  document.getElementById('btnConfirmUpdPurchase')?.addEventListener('click', async () => {
    const currency = document.getElementById('ppUpdCurrency').value;
    const unitPrice = parseFloat(document.getElementById('ppUpdUnitPrice').value);
    const effectiveDate = document.getElementById('ppUpdEffectiveDate').value;
    const notes = document.getElementById('ppUpdNotes').value;

    const isCustomSup = supUpdSel?.value === 'CUSTOM_OTHER';
    let supplierId = item.supplierId;
    let supplierName = item.supplierName;

    if (isCustomSup) {
      supplierId = null;
      supplierName = supUpdCustomInp?.value.trim() || item.supplierName;
    } else if (supUpdSel?.value) {
      const supOpt = supUpdSel.options[supUpdSel.selectedIndex];
      const supCountry = supOpt?.getAttribute('data-country') || '';
      if (supCountry && item.countryOfOrigin && normalizeCountryKey(supCountry) !== normalizeCountryKey(item.countryOfOrigin)) {
        showToast(`Quốc gia NCC (${formatCountryText(supCountry)}) phải trùng với nước xuất xứ sản phẩm (${formatCountryText(item.countryOfOrigin)})`, 'warning');
        return;
      }
      supplierId = supUpdSel.value;
      supplierName = supOpt?.getAttribute('data-name') || supOpt?.text.trim();
    }

    if (isNaN(unitPrice) || unitPrice < 0) {
      showToast('Đơn giá mua mới không hợp lệ', 'warning');
      return;
    }

    try {
      await api.post('/api/purchase-prices', {
        productId: item.productId,
        supplierId,
        supplierName: supplierName || null,
        currency,
        unitPrice,
        notes: notes.trim() || `Điều chỉnh từ ${item.unitPrice} sang ${unitPrice}`,
        effectiveDate: effectiveDate ? new Date(effectiveDate).toISOString() : new Date().toISOString(),
        isPriceAdjustment: true
      });
      showToast('Đã lưu mức giá mới và bảo lưu giá cũ vào lịch sử!', 'success');
      closeModal();
      if (document.getElementById('purchaseTbody')) await loadPurchasePrices();
      window.dispatchEvent(new CustomEvent('xnk:pricing-updated'));
    } catch {
      // api.post đã hiển thị lỗi chi tiết
    }
  });
};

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
  const historyIdSet = new Set([
    String(item.id || '').toLowerCase(),
    ...history.map(h => String(h.id || '').toLowerCase())
  ].filter(Boolean));
  const itemSkuNorm = String(item.productSku || '').trim().toLowerCase();
  const itemSupNorm = String(item.supplierName || '').trim().toLowerCase();

  const linkedSales = allSalePrices.filter(s => {
    const ppId = String(s.purchasePriceId || '').toLowerCase();
    if (ppId && historyIdSet.has(ppId)) return true;
    const sSku = String(s.inputProductSku || '').trim().toLowerCase();
    const sSup = String(s.inputSupplierName || '').trim().toLowerCase();
    return Boolean(itemSkuNorm && sSku === itemSkuNorm && (!itemSupNorm || !sSup || sSup === itemSupNorm));
  });

  const CUST_TYPE_MAP = {
    ParentCompany: 'Công ty Mẹ',
    ForeignBuyer: 'Khách Nước Ngoài',
    Domestic: 'Khách Nội Địa'
  };

  const buyCurr = String(item.currency || 'USD').toUpperCase();
  const buyVal = Number(item.unitPrice || 0);
  const currentPriceText = buyCurr === 'VND'
    ? `${Math.round(buyVal).toLocaleString('vi-VN')} ₫`
    : `$${buyVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

  const computeSaleMargin = (s) => {
    const sCurr = String(s.currency || 'USD').toUpperCase();
    const sVal = Number(s.unitPrice || 0);
    const rate = Number(s.exchangeRate || 25450);
    if (buyCurr === sCurr) {
      const diff = sVal - buyVal;
      const pct = buyVal > 0 ? (diff / buyVal) * 100 : null;
      const sign = diff >= 0 ? '+' : '-';
      const diffTxt = sCurr === 'VND'
        ? `${sign}${Math.round(Math.abs(diff)).toLocaleString('vi-VN')} ₫`
        : `${sign}$${Math.abs(diff).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
      return { diffTxt, pct, isPos: diff >= 0 };
    }
    const buyUsd = buyCurr === 'USD' ? buyVal : (rate > 0 ? buyVal / rate : 0);
    const sellUsd = sCurr === 'USD' ? sVal : (rate > 0 ? sVal / rate : 0);
    const diffUsd = sellUsd - buyUsd;
    const pct = buyUsd > 0 ? (diffUsd / buyUsd) * 100 : null;
    const sign = diffUsd >= 0 ? '+' : '-';
    return {
      diffTxt: `${sign}$${Math.abs(diffUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`,
      pct,
      isPos: diffUsd >= 0
    };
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
        const sPriceTxt = sCurr === 'VND'
          ? `${Math.round(sVal).toLocaleString('vi-VN')} ₫`
          : `$${sVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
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
          <button type="button" class="pp-link-btn" onclick="window.closeModal(); window.appNavigateTo?.('sale-prices');">
            <i data-lucide="plus"></i>
            <span>Thêm giá bán</span>
          </button>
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

  openModal(titleHtml, content, footer, { variant: 'drawer', width: '580px', staticBackdrop: false });
  refreshIcons();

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

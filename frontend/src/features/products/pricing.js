/**
 * Pricing Feature Module — Quản Lý Giá Mua Vào & Giá Bán Ra (Ánh Xạ Xuất Khẩu)
 * MISA AMIS Enterprise Style
 * 
 * Quy tắc nghiệp vụ trọng tâm:
 * 1. Giá mua vào: Quản lý theo từng mã sản phẩm nguyên liệu (VD: VL0572), hiển thị nước nhập/xuất xứ từ sản phẩm sợi.
 * 2. Đa dạng tiền tệ: Hỗ trợ linh hoạt 4 luồng tiền:
 *    - VND ➔ USD (Mua VNĐ, xuất bán USD)
 *    - USD ➔ USD (Mua USD, xuất bán USD)
 *    - USD ➔ VND (Nhập USD, bán nội địa VNĐ)
 *    - VND ➔ VND (Mua VNĐ, bán nội địa VNĐ)
 *    Tiền tệ nào giữ nguyên tiền tệ đó ("đô là đô, vnd là vnd"), không tự ý gộp ép giá.
 *    Khi khác tiền tệ, hỗ trợ Tỷ Giá Quy Đổi Tham Chiếu (VD: 25.450) để tính vốn quy đổi và biên độ lãi/lỗ.
 * 3. Giá bán ra: Ánh xạ chuyển đổi mã (VD: Mua VL0572 ➔ Bán VN905), gắn liền với Khách Hàng và Phân Loại:
 *    - 🏢 Công ty Mẹ (ParentCompany): Chính sách giá chuyển nhượng / gia công cty mẹ
 *    - 🌐 Khách Nước Ngoài (ForeignBuyer): Khách hàng quốc tế mua sợi xuất khẩu
 *    - 🏬 Khách Nội Địa (Domestic): Doanh nghiệp dệt may trong nước
 *    Kèm Thị trường / Nước xuất bán đến (Destination Country).
 * 4. Bảo lưu lịch sử: Khi cập nhật giá mới (VD: từ 4$ lên 5$), giá cũ được bảo lưu vào dòng thời gian (timeline).
 *    Các tờ khai hải quan và lô hàng quá khứ đã hoàn thành giữ nguyên mức giá snapshot lúc chốt.
 */
import { api, showToast, showConfirm, openModal, openDrawer, closeModal } from "../../core/api.js";
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from "../../core/pagination.js";

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Unified Searchable Dropdown (Combobox):
 * Bấm vào ô chọn để mở danh sách + ô tìm kiếm ngay bên trong dropdown.
 */
function createSearchableSelect(hostEl, {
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
    <div class="pcombo ${isDisabled ? 'is-disabled' : ''}">
      <button type="button" class="pcombo-trigger" ${isDisabled ? 'disabled' : ''}>
        <span class="pcombo-label is-placeholder">${escapeHtml(currentPlaceholder)}</span>
        <svg class="pcombo-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </button>
      <div class="pcombo-menu">
        <div class="pcombo-search-wrap">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input type="text" class="pcombo-search" placeholder="${escapeHtml(searchPlaceholder)}" autocomplete="off">
        </div>
        <div class="pcombo-list"></div>
      </div>
    </div>
  `;

  const root = hostEl.querySelector('.pcombo');
  const trigger = hostEl.querySelector('.pcombo-trigger');
  const labelEl = hostEl.querySelector('.pcombo-label');
  const searchInp = hostEl.querySelector('.pcombo-search');
  const listEl = hostEl.querySelector('.pcombo-list');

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
      listEl.innerHTML = `<div class="pcombo-empty">${escapeHtml(emptyText)}</div>`;
      return;
    }

    listEl.innerHTML = matched.map(o => {
      const isSel = String(o.value) === String(selectedValue);
      return `
        <button type="button" class="pcombo-option ${isSel ? 'is-selected' : ''} ${o.isSpecial ? 'is-special' : ''}" data-val="${escapeHtml(o.value)}">
          <div class="pcombo-opt-main">
            <div class="pcombo-opt-label">${escapeHtml(o.label)}</div>
            ${o.sublabel ? `<div class="pcombo-opt-sub">${escapeHtml(o.sublabel)}</div>` : ''}
          </div>
          ${o.rightText ? `<div class="pcombo-opt-right">${escapeHtml(o.rightText)}</div>` : ''}
        </button>
      `;
    }).join('');

    listEl.querySelectorAll('.pcombo-option').forEach(btn => {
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
    // Đóng các combobox khác đang mở
    document.querySelectorAll('.pcombo.is-open').forEach(el => {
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

function formatMoney(amount, currency = 'USD') {
  const val = Number(amount || 0);
  const curr = String(currency || 'USD').toUpperCase().trim();
  if (curr === 'VND') {
    return `<span class="price-pill price-vnd" title="${val.toLocaleString('vi-VN')} ₫">${val.toLocaleString('vi-VN')} <small>₫</small></span>`;
  }
  return `<span class="price-pill price-usd" title="$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}"><small>$</small>${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>`;
}

function formatDate(dateStr) {
  if (!dateStr) return '---';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return String(dateStr);
  }
}

function formatCleanMoney(amount, currency = 'USD', isEmphasis = false) {
  const val = Number(amount || 0);
  const curr = String(currency || 'USD').toUpperCase().trim();
  const cls = isEmphasis ? 'sp-money sp-money-sale' : 'sp-money';
  if (curr === 'VND') {
    return `<span class="${cls}" title="${val.toLocaleString('vi-VN')} ₫">${val.toLocaleString('vi-VN')} ₫</span>`;
  }
  const full = `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  return `<span class="${cls}" title="${full}">$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>`;
}

function formatCountryText(country) {
  if (!country || !country.trim()) return '—';
  const c = country.trim().toLowerCase();
  if (c.includes('taiwan') || c.includes('đài loan') || c.includes('dai loan') || c === 'tw') return 'Đài Loan';
  if (c.includes('china') || c.includes('trung quốc') || c.includes('trung quoc') || c === 'cn') return 'Trung Quốc';
  if (c.includes('vietnam') || c.includes('việt nam') || c.includes('viet nam') || c === 'vn') return 'Việt Nam';
  if (c.includes('korea') || c.includes('hàn quốc') || c.includes('han quoc') || c === 'kr') return 'Hàn Quốc';
  if (c.includes('japan') || c.includes('nhật bản') || c.includes('nhat ban') || c === 'jp') return 'Nhật Bản';
  if (c.includes('usa') || c.includes('united states') || c.includes('hoa kỳ') || c.includes('hoa ky') || c === 'mỹ' || c === 'us') return 'Hoa Kỳ';
  if (c.includes('thailand') || c.includes('thái lan') || c.includes('thai lan') || c === 'th') return 'Thái Lan';
  if (c.includes('indonesia') || c === 'id') return 'Indonesia';
  if (c.includes('india') || c.includes('ấn độ') || c.includes('an do') || c === 'in') return 'Ấn Độ';
  return country.trim();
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
  if (c.includes('indonesia') || c === 'id') return 'ID';
  if (c.includes('india') || c.includes('ấn độ') || c.includes('an do') || c === 'in') return 'IN';
  return c.toUpperCase();
}

function normalizeTextKey(val) {
  return String(val || '').trim().toLowerCase();
}

function findDuplicatePurchasePrice({ productId, supplierId, supplierName }) {
  if (!productId) return null;
  const normSupName = normalizeTextKey(supplierName);
  return purchasePricesList.find(p => {
    if (String(p.productId || '').toLowerCase() !== String(productId).toLowerCase()) return false;
    if (supplierId && p.supplierId) {
      return String(p.supplierId).toLowerCase() === String(supplierId).toLowerCase();
    }
    return normSupName && normalizeTextKey(p.supplierName) === normSupName;
  }) || null;
}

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

function formatCustomerTypeLabel(type) {
  if (!type) return '';
  const t = String(type).trim().toLowerCase();
  if (t === 'parentcompany' || t === 'cty mẹ' || t === 'parent') return 'Cty Mẹ';
  if (t === 'foreignbuyer' || t === 'khách ngoại' || t === 'foreign') return 'Khách ngoại';
  if (t === 'domestic' || t === 'nội địa' || t === 'local') return 'Nội địa';
  return type;
}

function formatCountryBadge(country) {
  if (!country || !country.trim()) {
    return `<span class="country-pill pill-default"><span class="country-flag">🌍</span> Chưa rõ</span>`;
  }
  const c = country.trim().toLowerCase();
  if (c.includes('taiwan') || c.includes('đài loan') || c.includes('tw')) {
    return `<span class="country-pill pill-tw"><span class="country-flag">🇹🇼</span> Đài Loan</span>`;
  }
  if (c.includes('china') || c.includes('trung quốc') || c.includes('trung quoc') || c.includes('cn')) {
    return `<span class="country-pill pill-cn"><span class="country-flag">🇨🇳</span> Trung Quốc</span>`;
  }
  if (c.includes('vietnam') || c.includes('việt nam') || c.includes('viet nam') || c.includes('vn')) {
    return `<span class="country-pill pill-vn"><span class="country-flag">🇻🇳</span> Việt Nam</span>`;
  }
  if (c.includes('korea') || c.includes('hàn quốc') || c.includes('han quoc') || c.includes('kr')) {
    return `<span class="country-pill pill-kr"><span class="country-flag">🇰🇷</span> Hàn Quốc</span>`;
  }
  if (c.includes('japan') || c.includes('nhật bản') || c.includes('nhat ban') || c.includes('jp')) {
    return `<span class="country-pill pill-jp"><span class="country-flag">🇯🇵</span> Nhật Bản</span>`;
  }
  if (c.includes('usa') || c.includes('mỹ') || c.includes('hoa kỳ') || c.includes('us')) {
    return `<span class="country-pill pill-us"><span class="country-flag">🇺🇸</span> Hoa Kỳ</span>`;
  }
  return `<span class="country-pill pill-default"><span class="country-flag">🌐</span> ${escapeHtml(country)}</span>`;
}

function formatCustomerTypeBadge(type) {
  if (!type) return '';
  const t = String(type).trim().toLowerCase();
  if (t === 'parentcompany' || t === 'cty mẹ' || t === 'parent') {
    return `<span class="badge-cust-type badge-parent" title="Công ty Mẹ tập đoàn"><span class="cust-icon">🏢</span> Cty Mẹ</span>`;
  }
  if (t === 'foreignbuyer' || t === 'khách ngoại' || t === 'foreign') {
    return `<span class="badge-cust-type badge-foreign" title="Khách nước ngoài độc lập"><span class="cust-icon">🌐</span> Khách Ngoại</span>`;
  }
  if (t === 'domestic' || t === 'nội địa' || t === 'local') {
    return `<span class="badge-cust-type badge-domestic" title="Doanh nghiệp khách hàng nội địa"><span class="cust-icon">🏬</span> Nội Địa</span>`;
  }
  return `<span class="badge-cust-type badge-general">${escapeHtml(type)}</span>`;
}

function formatCurrencyPairBadge(inCurr, outCurr) {
  const inC = (inCurr || 'USD').toUpperCase();
  const outC = (outCurr || 'USD').toUpperCase();
  return `<span class="currency-pair-tag pair-${inC.toLowerCase()}-${outC.toLowerCase()}">${inC} ➔ ${outC}</span>`;
}

function renderMarginCell(it) {
  const inCurr = (it.inputCurrency || 'USD').toUpperCase();
  const outCurr = (it.currency || 'USD').toUpperCase();
  const inVal = Number(it.inputUnitPrice || 0);
  const outVal = Number(it.unitPrice || 0);
  const rate = Number(it.exchangeRate || 25450);

  if (inCurr === outCurr) {
    if (inVal <= 0) return `<span class="spread-badge spread-neutral">---</span>`;
    const diff = outVal - inVal;
    const pct = (diff / inVal) * 100;
    const isPos = diff >= 0;
    const diffStr = inCurr === 'VND' 
      ? `${Math.round(diff).toLocaleString('vi-VN')} ₫` 
      : `$${diff.toFixed(2)}`;
    return `
      <div style="display:flex; flex-direction:column; align-items:center; gap:2px;">
        <span class="spread-badge ${isPos ? 'spread-positive' : 'spread-negative'}" title="Chênh lệch: ${diffStr}">
          ${isPos ? '▲ +' : '▼ '}${pct.toFixed(1)}%
        </span>
        <span style="font-size:10.5px; color:#64748b; font-family:monospace;">${diffStr}</span>
      </div>
    `;
  }

  // Cross-currency: VND ➔ USD
  if (inCurr === 'VND' && outCurr === 'USD') {
    const costInUSD = rate > 0 ? (inVal / rate) : 0;
    const diff = outVal - costInUSD;
    const pct = costInUSD > 0 ? (diff / costInUSD) * 100 : 0;
    const isPos = diff >= 0;
    return `
      <div style="display:flex; flex-direction:column; align-items:center; gap:2px;">
        <span class="spread-badge ${isPos ? 'spread-positive' : 'spread-negative'}" title="Vốn quy đổi: $${costInUSD.toFixed(3)} | Lãi: $${diff.toFixed(2)}/kg">
          ${isPos ? '▲ +' : '▼ '}${pct.toFixed(1)}%
        </span>
        <span class="rate-subtext" title="Tỷ giá quy đổi tham chiếu: 1 USD = ${rate.toLocaleString('vi-VN')} ₫">
          TG: ${rate.toLocaleString('vi-VN')}
        </span>
      </div>
    `;
  }

  // Cross-currency: USD ➔ VND
  if (inCurr === 'USD' && outCurr === 'VND') {
    const costInVND = inVal * rate;
    const diff = outVal - costInVND;
    const pct = costInVND > 0 ? (diff / costInVND) * 100 : 0;
    const isPos = diff >= 0;
    return `
      <div style="display:flex; flex-direction:column; align-items:center; gap:2px;">
        <span class="spread-badge ${isPos ? 'spread-positive' : 'spread-negative'}" title="Vốn quy đổi: ${Math.round(costInVND).toLocaleString('vi-VN')} ₫ | Lãi: ${Math.round(diff).toLocaleString('vi-VN')} ₫/kg">
          ${isPos ? '▲ +' : '▼ '}${pct.toFixed(1)}%
        </span>
        <span class="rate-subtext" title="Tỷ giá quy đổi tham chiếu: 1 USD = ${rate.toLocaleString('vi-VN')} ₫">
          TG: ${rate.toLocaleString('vi-VN')}
        </span>
      </div>
    `;
  }

  return `<span class="spread-badge spread-neutral">---</span>`;
}


// =============================================================================
// TRANG 1: GIÁ MUA VÀO (PURCHASE PRICES)
// =============================================================================

let purchasePricesList = [];
let purchaseFilteredList = [];
let purchasePage = 1;
let purchasePageSize = getMisaPageSize('xnk_purchase_prices_page_size', 20);

export async function renderPurchasePrices(container) {
  purchasePage = 1;
  container.innerHTML = `
    <div class="sp-page">
      <!-- Toolbar -->
      <div class="sp-toolbar">
        <div class="sp-toolbar-left">
          <button id="btnPurchasePriceAdd" class="sp-btn sp-btn-primary">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Thêm mới
          </button>
          <div class="sp-divider"></div>
          <span class="sp-toolbar-title">Giá mua vào đang áp dụng</span>
          <span class="sp-info-pill">Bảo lưu trên tờ khai cũ</span>
        </div>
        <div class="sp-toolbar-right">
          <div class="sp-search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="text" id="purchaseSearchInput" placeholder="Tìm mã SKU, tên hàng, NCC...">
          </div>
          <button id="btnPurchaseExportExcel" class="sp-btn sp-btn-ghost">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            Xuất Excel
          </button>
          <button id="btnPurchaseRefresh" class="sp-btn sp-btn-ghost sp-btn-icon" title="Nạp lại dữ liệu">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          </button>
        </div>
      </div>

      <!-- Data Table -->
      <div class="sp-table-wrap">
        <table class="sp-table" id="purchaseTable">
          <thead>
            <tr>
              <th class="sp-col-stt">STT</th>
              <th style="width:110px;">Mã SKU</th>
              <th style="min-width:200px;">Tên hàng hóa mua vào</th>
              <th style="min-width:190px;">Nhà cung cấp</th>
              <th style="width:110px;">Xuất xứ</th>
              <th style="width:74px; text-align:center;">Tiền tệ</th>
              <th style="width:120px; text-align:right;">Đơn giá</th>
              <th style="width:100px;">Hiệu lực</th>
              <th style="min-width:160px;">Ghi chú</th>
              <th style="width:110px;">Người tạo</th>
              <th class="sp-col-actions">Thao tác</th>
            </tr>
          </thead>
          <tbody id="purchaseTbody">
            <tr><td colspan="11" class="sp-empty-state">Đang nạp dữ liệu giá mua vào...</td></tr>
          </tbody>
        </table>
      </div>

      <!-- Footer -->
      <div id="purchasePaginationBar"></div>
    </div>
  `;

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

async function loadPurchasePrices() {
  try {
    const res = await api.get('/api/purchase-prices');
    purchasePricesList = res.data || [];
    purchaseFilteredList = [...purchasePricesList];
    updatePurchaseKpi(purchasePricesList);
    renderPurchaseTable(purchaseFilteredList);
  } catch {
    showToast('Lỗi khi tải bảng giá mua vào', 'error');
  }
}

function updatePurchaseKpi(items) {
  const total = items.length;
  let usdSum = 0, usdCount = 0;
  let vndSum = 0, vndCount = 0;
  let latestDate = null;

  items.forEach(it => {
    const val = Number(it.unitPrice || 0);
    const curr = (it.currency || 'USD').toUpperCase();
    if (curr === 'VND') {
      vndSum += val;
      vndCount++;
    } else {
      usdSum += val;
      usdCount++;
    }
    if (it.effectiveDate) {
      const d = new Date(it.effectiveDate);
      if (!latestDate || d > latestDate) latestDate = d;
    }
  });

  const avgUsd = usdCount > 0 ? (usdSum / usdCount) : 0;
  const avgVnd = vndCount > 0 ? (vndSum / vndCount) : 0;

  const kpiTot = document.getElementById('kpiPurchaseTotal');
  const kpiUsd = document.getElementById('kpiPurchaseAvgUsd');
  const kpiUsdCnt = document.getElementById('kpiPurchaseUsdCount');
  const kpiVnd = document.getElementById('kpiPurchaseAvgVnd');
  const kpiVndCnt = document.getElementById('kpiPurchaseVndCount');
  const kpiLast = document.getElementById('kpiPurchaseLastUpdate');

  if (kpiTot) kpiTot.textContent = `${total} mặt hàng`;
  if (kpiUsd) kpiUsd.textContent = `$${avgUsd.toFixed(2)} / kg`;
  if (kpiUsdCnt) kpiUsdCnt.textContent = `${usdCount} mặt hàng USD`;
  if (kpiVnd) kpiVnd.textContent = `${Math.round(avgVnd).toLocaleString('vi-VN')} ₫ / kg`;
  if (kpiVndCnt) kpiVndCnt.textContent = `${vndCount} mặt hàng VNĐ`;
  if (kpiLast) kpiLast.textContent = latestDate ? formatDate(latestDate) : 'Chưa có';
}

function renderPurchaseTable(items) {
  const tbody = document.getElementById('purchaseTbody');
  if (!tbody) return;

  const sliced = sliceMisaPage(items, purchasePage, purchasePageSize);
  purchasePage = sliced.page;

  if (sliced.total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="11" class="sp-empty-state">
          <div class="sp-empty-title">Chưa có dữ liệu giá mua vào</div>
          <div class="sp-empty-desc">Nhấn nút "Thêm mới" để bắt đầu thiết lập giá nguyên liệu</div>
        </td>
      </tr>
    `;
    renderMisaPagination('purchasePaginationBar', {
      total: 0, page: 1, pageSize: purchasePageSize,
      storageKey: 'xnk_purchase_prices_page_size', label: 'bảng giá mua',
      onPageChange: (p) => { purchasePage = p; renderPurchaseTable(purchaseFilteredList); },
      onPageSizeChange: (sz) => { purchasePageSize = sz; purchasePage = 1; renderPurchaseTable(purchaseFilteredList); }
    });
    return;
  }

  tbody.innerHTML = sliced.pageItems.map((it, idx) => `
    <tr>
      <td class="sp-col-stt">${(purchasePage - 1) * purchasePageSize + idx + 1}</td>
      <td>
        <span class="sp-sku-in">${escapeHtml(it.productSku || '---')}</span>
      </td>
      <td>
        <div class="sp-product-out">${escapeHtml(it.productName || '---')}</div>
      </td>
      <td>
        <div class="sp-cust-name">${escapeHtml(it.supplierName || '---')}</div>
      </td>
      <td>
        <span class="sp-country-text">${escapeHtml(formatCountryText(it.countryOfOrigin))}</span>
      </td>
      <td style="text-align:center;">
        <span class="sp-currency-code">${escapeHtml((it.currency || 'USD').toUpperCase())}</span>
      </td>
      <td class="sp-num-cell">
        ${formatCleanMoney(it.unitPrice, it.currency, true)}<span class="sp-unit">/kg</span>
      </td>
      <td>
        <span class="sp-date-text">${formatDate(it.effectiveDate)}</span>
      </td>
      <td>
        <div class="sp-note-cell" title="${escapeHtml(it.notes || '')}">
          ${it.notes ? escapeHtml(it.notes) : '<span style="color:#94a3b8;">—</span>'}
        </div>
      </td>
      <td>
        <span style="font-size:12.5px; color:#64748b;">${escapeHtml(it.createdBy || 'Hệ thống')}</span>
      </td>
      <td class="sp-col-actions">
        <div class="sp-row-actions">
          <button type="button" class="sp-action-btn sp-action-btn-sales" title="Xem mặt hàng này bán cho ai &amp; giá bán ra" onclick="window.xnkOpenPurchaseSalesModal('${it.id}')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
            </svg>
          </button>
          <button type="button" class="sp-action-btn" title="Điều chỉnh giá mua mới (lưu giá cũ vào lịch sử)" onclick="window.xnkOpenUpdatePurchaseModal('${it.id}')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
          </button>
          <button type="button" class="sp-action-btn" title="Xem lịch sử biến động giá" onclick="window.xnkOpenPurchaseHistoryModal('${it.id}')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12 6 12 12 16 14"/>
            </svg>
          </button>
          <button type="button" class="sp-action-btn sp-action-btn-danger" title="Xóa" onclick="window.xnkDeletePurchasePrice('${it.id}')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
          </button>
        </div>
      </td>
    </tr>
  `).join('');

  renderMisaPagination('purchasePaginationBar', {
    total: sliced.total,
    page: purchasePage,
    pageSize: purchasePageSize,
    storageKey: 'xnk_purchase_prices_page_size',
    label: 'bảng giá mua',
    scrollTarget: '.sp-table-wrap',
    onPageChange: (p) => { purchasePage = p; renderPurchaseTable(purchaseFilteredList); },
    onPageSizeChange: (sz) => { purchasePageSize = sz; purchasePage = 1; renderPurchaseTable(purchaseFilteredList); }
  });
}

function setupPurchaseEvents() {
  document.getElementById('btnPurchaseRefresh')?.addEventListener('click', loadPurchasePrices);
  document.getElementById('btnPurchasePriceAdd')?.addEventListener('click', () => openAddPurchaseModal());
  document.getElementById('btnPurchaseExportExcel')?.addEventListener('click', () => exportPurchaseToExcel());

  document.getElementById('purchaseSearchInput')?.addEventListener('input', (e) => {
    purchasePage = 1;
    const q = (e.target.value || '').toLowerCase().trim();
    if (!q) {
      purchaseFilteredList = [...purchasePricesList];
    } else {
      purchaseFilteredList = purchasePricesList.filter(it => 
        (it.productSku || '').toLowerCase().includes(q) ||
        (it.productName || '').toLowerCase().includes(q) ||
        (it.countryOfOrigin || '').toLowerCase().includes(q) ||
        (it.supplierName || '').toLowerCase().includes(q) ||
        (it.notes || '').toLowerCase().includes(q)
      );
    }
    renderPurchaseTable(purchaseFilteredList);
  });
}

function exportPurchaseToExcel() {
  if (purchaseFilteredList.length === 0) {
    showToast('Không có dữ liệu để xuất', 'warning');
    return;
  }
  const headers = ["STT", "Mã SKU", "Tên Hàng Hoá Mua Vào", "Nước Xuất Xứ / Nước Nhập", "Tiền Tệ", "Đơn Giá Hiện Hành", "Ngày Hiệu Lực", "Ghi Chú", "Người Tạo"];
  const rows = purchaseFilteredList.map((it, idx) => [
    idx + 1,
    it.productSku || '',
    it.productName || '',
    it.countryOfOrigin || '',
    it.currency || 'USD',
    it.unitPrice || 0,
    formatDate(it.effectiveDate),
    it.notes || '',
    it.createdBy || ''
  ]);
  const csvContent = "\uFEFF" + [
    headers.map(h => `"${h.replace(/"/g, '""')}"`).join(","),
    ...rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(","))
  ].join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Bang_Gia_Mua_Vao_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Đã xuất file bảng giá mua vào thành công!', 'success');
}

// Side-Drawer Thêm Giá Mua Vào Mới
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
  } catch { }

  const prefillSup = prefill?.partnerId
    ? suppliers.find(s => String(s.id).toLowerCase() === String(prefill.partnerId).toLowerCase())
    : null;

  const content = `
    <div class="pform-root">
      ${prefill?.returnToShipment ? `
        <div class="pform-banner">
          <span>Bổ sung giá mua từ Lô hàng${prefill.partnerName ? ` · <strong>${escapeHtml(prefill.partnerName)}</strong>` : ''}</span>
          <button type="button" id="btnBackToShipmentFromPurchase" class="pmd-link-btn">← Quay lại Lô hàng</button>
        </div>
      ` : ''}

      <div class="pform-group">
        <label class="pform-label required">Nhà cung cấp</label>
        <div id="ppAddSupplierCombo"></div>
        <input type="text" id="ppAddSupplierName" class="pform-input" placeholder="Nhập tên nhà cung cấp..." style="margin-top:8px; display:none;">
      </div>

      <div class="pform-group">
        <label class="pform-label required">Sản phẩm mua vào</label>
        <div id="ppAddProductCombo"></div>
      </div>

      <div id="ppAddValidationAlert" class="pform-alert" style="display:none;"></div>

      <div class="pform-grid-2">
        <div class="pform-group">
          <label class="pform-label required">Tiền tệ</label>
          <select id="ppAddCurrency" class="pform-select">
            <option value="USD">USD ($)</option>
            <option value="VND">VND (₫)</option>
          </select>
        </div>
        <div class="pform-group">
          <label class="pform-label required">Đơn giá mua vào (1 KG)</label>
          <input type="number" id="ppAddUnitPrice" step="0.0001" min="0" class="pform-input pform-input-num" placeholder="0.00">
        </div>
      </div>

      <div class="pform-group">
        <label class="pform-label">Ngày hiệu lực</label>
        <input type="date" id="ppAddEffectiveDate" class="pform-input" value="${new Date().toISOString().slice(0, 10)}">
      </div>

      <div class="pform-group">
        <label class="pform-label">Ghi chú</label>
        <textarea id="ppAddNotes" class="pform-textarea" rows="2" placeholder="Số hợp đồng, điều kiện mua..."></textarea>
      </div>
    </div>
  `;

  const footer = `
    <div style="display:flex; justify-content:flex-end; gap:8px; width:100%;">
      <button type="button" class="misa-btn misa-btn-default" onclick="window.closeModal()">Hủy</button>
      <button type="button" class="misa-btn misa-btn-primary" id="btnConfirmAddPurchase">Tạo giá mua vào</button>
    </div>
  `;

  openModal('Thêm Giá Mua Vào', content, footer, { variant: 'drawer', width: '560px', staticBackdrop: true });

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
        sublabel: country,
        displayLabel: country ? `${name} (${country})` : name,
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
        if (findDuplicatePurchasePrice({ productId: p.id, supplierId: supInfo.supplierId, supplierName: supInfo.supplierName })) return false;
        const pKey = normalizeCountryKey(p.countryOfOrigin);
        if (supCountryKey && pKey && supCountryKey !== pKey) return false;
        return true;
      })
      .map(p => {
        const countryText = p.countryOfOrigin ? formatCountryText(p.countryOfOrigin) : '';
        return {
          value: String(p.id),
          label: `${p.sku} — ${p.name}`,
          sublabel: countryText || undefined,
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
    const { supplierId, supplierName, supplierCountry } = getCurrentSupplierInfo();

    let errorMsg = '';
    let dupRecord = null;

    if (productId && supplierCountry && prodCountry) {
      if (normalizeCountryKey(supplierCountry) !== normalizeCountryKey(prodCountry)) {
        errorMsg = `Quốc gia của NCC <strong>${escapeHtml(supplierName)}</strong> (${escapeHtml(formatCountryText(supplierCountry))}) không khớp xuất xứ sản phẩm (${escapeHtml(formatCountryText(prodCountry))}).`;
      }
    }

    if (!errorMsg && productId && supplierName) {
      dupRecord = findDuplicatePurchasePrice({ productId, supplierId, supplierName });
      if (dupRecord) {
        const curPrice = dupRecord.currency === 'VND'
          ? `${Number(dupRecord.unitPrice).toLocaleString('vi-VN')} ₫`
          : `$${Number(dupRecord.unitPrice).toFixed(2)}`;
        errorMsg = `NCC <strong>${escapeHtml(supplierName)}</strong> đã có giá <strong>${curPrice}/kg</strong> cho mã <strong>${escapeHtml(prodSku || dupRecord.productSku)}</strong>.`;
      }
    }

    if (alertBox) {
      if (errorMsg) {
        alertBox.style.display = 'block';
        alertBox.innerHTML = `
          <div>${errorMsg}</div>
          ${dupRecord ? `
            <div style="margin-top:8px;">
              <button type="button" id="btnSwitchToUpdatePurchase" class="misa-btn misa-btn-default" style="height:28px; font-size:12px;">
                Mở Điều chỉnh giá
              </button>
            </div>
          ` : ''}
        `;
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

  supCombo = createSearchableSelect(document.getElementById('ppAddSupplierCombo'), {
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

  prodCombo = createSearchableSelect(document.getElementById('ppAddProductCombo'), {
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

// Modal Cập Nhật Giá Mua Vào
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

  const content = `
    <div style="padding: 10px 0;">
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px; margin-bottom:16px;">
        <div style="font-size:11.5px; font-weight:600; color:#64748b; text-transform:uppercase; letter-spacing:0.3px; margin-bottom:4px;">Sản phẩm nguyên liệu</div>
        <div style="font-size:13.5px; font-weight:600; color:#0f172a; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span class="sp-sku-in">${escapeHtml(item.productSku)}</span>
          <span>${escapeHtml(item.productName)}</span>
          ${item.countryOfOrigin ? `<span style="font-size:12px; font-weight:400; color:#64748b;">· ${escapeHtml(formatCountryText(item.countryOfOrigin))}</span>` : ''}
          ${item.supplierName ? `<span style="font-size:12px; font-weight:400; color:#64748b;">· NCC: ${escapeHtml(item.supplierName)}</span>` : ''}
        </div>
        <div style="margin-top:8px; font-size:13px; color:#475569;">
          Giá hiện tại đang áp dụng: <strong style="color:#0266b3; font-size:15px; font-variant-numeric:tabular-nums;">${item.currency === 'VND' ? `${Number(item.unitPrice).toLocaleString('vi-VN')} ₫` : `$${Number(item.unitPrice).toFixed(2)}`}</strong>
          <span style="font-size:11.5px; color:#94a3b8; margin-left:6px;">(Hiệu lực từ ${formatDate(item.effectiveDate)})</span>
        </div>
      </div>

      <!-- Chọn Đối Tác (Nhà Cung Cấp) -->
      <div style="margin-bottom: 14px;">
        <label class="form-label" style="font-weight:600; font-size:13px; margin-bottom:5px; display:block;">
          Đối Tác (Nhà Cung Cấp)
        </label>
        <select id="ppUpdSupplierSelect" class="form-select" style="width:100%; font-size:13px; padding:8px 10px;">
          <option value="">-- Giữ nguyên (${escapeHtml(item.supplierName || 'Chưa thiết lập')}) --</option>
          ${suppliers.map(s => `
            <option value="${s.id}" data-name="${escapeHtml(s.companyName || s.name)}" data-country="${escapeHtml(s.country || '')}" ${item.supplierId === s.id ? 'selected' : ''}>
              ${escapeHtml(s.companyName || s.name)} ${s.country ? `(${escapeHtml(formatCountryText(s.country))})` : ''}
            </option>
          `).join('')}
          <option value="CUSTOM_OTHER">+ Nhà cung cấp khác (nhập tay)...</option>
        </select>
        <input type="text" id="ppUpdSupplierName" class="form-input" placeholder="Nhập tên Nhà Cung Cấp mới..." value="${escapeHtml(item.supplierName || '')}" style="width:100%; font-size:12.5px; padding:6px 10px; margin-top:5px; display:none;">
      </div>

      <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px; margin-bottom: 14px;">
        <div>
          <label class="form-label required" style="font-weight:600; font-size:13px; margin-bottom:5px; display:block;">
            Tiền Tệ
          </label>
          <select id="ppUpdCurrency" class="form-select" style="width:100%; font-size:13.5px; padding:8px 10px;">
            <option value="USD" ${item.currency === 'USD' ? 'selected' : ''}>USD ($ - Đô la Mỹ)</option>
            <option value="VND" ${item.currency === 'VND' ? 'selected' : ''}>VND (₫ - Đồng Việt Nam)</option>
          </select>
        </div>
        <div>
          <label class="form-label required" style="font-weight:600; font-size:13px; margin-bottom:5px; display:block;">
            Đơn Giá Mua Mới (trên 1 KG)
          </label>
          <input type="number" id="ppUpdUnitPrice" step="0.0001" min="0" class="form-input" value="${item.unitPrice}" style="width:100%; font-size:14px; padding:8px 10px; font-weight:700; color:#0266b3;">
        </div>
      </div>

      <div style="margin-bottom: 14px;">
        <label class="form-label required" style="font-weight:600; font-size:13px; margin-bottom:5px; display:block;">
          Ngày Bắt Đầu Áp Dụng Mức Giá Mới
        </label>
        <input type="date" id="ppUpdEffectiveDate" class="form-input" value="${new Date().toISOString().slice(0, 10)}" style="width:100%; font-size:13px; padding:7px 10px;">
      </div>

      <div style="margin-bottom: 14px;">
        <label class="form-label" style="font-weight:600; font-size:13px; margin-bottom:5px; display:block;">
          Lý Do Điều Chỉnh Giá Mua
        </label>
        <textarea id="ppUpdNotes" class="form-input" rows="2" placeholder="VD: Tăng giá mua từ 4$ lên 5$ theo phụ lục hợp đồng mới..." style="width:100%; font-size:13px; padding:8px 10px;"></textarea>
      </div>

      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:10px 12px; font-size:12px; color:#475569; line-height:1.4;">
        <strong>Cam kết tính toàn vẹn dữ liệu:</strong> Mức giá mới sẽ áp dụng từ ngày hiệu lực này. Mức giá cũ (${item.currency === 'VND' ? `${Number(item.unitPrice).toLocaleString('vi-VN')} ₫` : `$${Number(item.unitPrice).toFixed(2)}`}) sẽ được tự động lưu lại vào <strong>Lịch sử giá</strong>. Các tờ khai và lô hàng trong quá khứ không bị ảnh hưởng.
      </div>

      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:18px; border-top:1px solid #e2e8f0; padding-top:12px;">
        <button type="button" class="btn btn-default" onclick="window.closeModal()">Hủy bỏ</button>
        <button type="button" class="btn btn-primary" id="btnConfirmUpdPurchase">Lưu mức giá mới</button>
      </div>
    </div>
  `;

  openModal(`Điều Chỉnh Giá Mua Vào: ${item.productSku}`, content);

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
      await loadPurchasePrices();
    } catch {
      // api.post đã hiển thị lỗi chi tiết
    }
  });
};

// Side-Drawer Tổng Quan Giá Mua Vào (chuẩn Stripe / Linear / MISA AMIS)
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
    <div class="pmd-empty-inline">
      <span>Chưa có khách hàng nào áp dụng giá bán ra từ mặt hàng nhập này.</span>
      <button type="button" class="pmd-link-btn" onclick="window.closeModal(); window.appNavigateTo?.('sale-prices');">Thiết lập ngay →</button>
    </div>
  ` : `
    <div class="pmd-list">
      ${linkedSales.map(s => {
        const sCurr = String(s.currency || 'USD').toUpperCase();
        const sVal = Number(s.unitPrice || 0);
        const sPriceTxt = sCurr === 'VND'
          ? `${Math.round(sVal).toLocaleString('vi-VN')} ₫`
          : `$${sVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
        const m = computeSaleMargin(s);
        const cType = CUST_TYPE_MAP[s.customerType] || s.customerType || '';
        const market = s.destinationCountry ? formatCountryText(s.destinationCountry) : '';
        const metaLine = [cType, market, s.outputSku ? `SKU: ${s.outputSku}` : ''].filter(Boolean).join(' · ');
        return `
          <div class="pmd-sale-row">
            <div class="pmd-sale-left">
              <div class="pmd-sale-cust">${escapeHtml(s.customerName || 'Khách lẻ / Chung')}</div>
              <div class="pmd-sale-meta">${escapeHtml(metaLine || '---')}</div>
              ${s.notes ? `<div class="pmd-sale-note">${escapeHtml(s.notes)}</div>` : ''}
            </div>
            <div class="pmd-sale-right">
              <div class="pmd-sale-price">${sPriceTxt}<span>/kg</span></div>
              <div class="pmd-sale-margin ${m.isPos ? 'is-pos' : 'is-neg'}">
                ${m.diffTxt}${m.pct !== null ? ` (${m.pct >= 0 ? '+' : ''}${m.pct.toFixed(1)}%)` : ''}
              </div>
              <div class="pmd-sale-date">HL: ${formatDate(s.effectiveDate)}</div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  const historyListHtml = `
    <div class="pmd-audit-list">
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
            deltaHtml = `<span class="pmd-delta ${d > 0 ? 'is-up' : 'is-down'}">${dTxt}</span>`;
          }
        }
        return `
          <div class="pmd-audit-row ${isActive ? 'is-active' : ''}">
            <div class="pmd-audit-dot"></div>
            <div class="pmd-audit-main">
              <div class="pmd-audit-top">
                <div class="pmd-audit-price-group">
                  <span class="pmd-audit-price">${priceFormatted}<span>/kg</span></span>
                  ${deltaHtml}
                  ${isActive ? '<span class="pmd-active-tag">Đang áp dụng</span>' : ''}
                </div>
                <span class="pmd-audit-date">${formatDate(h.effectiveDate)}</span>
              </div>
              <div class="pmd-audit-sub">
                <span>${escapeHtml(h.supplierName || '---')}</span>
                <span>·</span>
                <span>${escapeHtml(h.createdBy || 'Hệ thống')} (${formatDate(h.createdAt)})</span>
              </div>
              ${h.notes ? `<div class="pmd-audit-note">${escapeHtml(h.notes)}</div>` : ''}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  const content = `
    <div class="pmd-root">
      <!-- 1. Flat Header & Key-Value Metadata -->
      <div class="pmd-section">
        <div class="pmd-product-name">${escapeHtml(item.productName)}</div>
        <div class="pmd-kv-grid">
          <div class="pmd-kv">
            <span class="pmd-kv-label">Giá mua hiện tại</span>
            <span class="pmd-kv-value pmd-kv-price">${currentPriceText}<span>/kg</span></span>
          </div>
          <div class="pmd-kv">
            <span class="pmd-kv-label">Ngày hiệu lực</span>
            <span class="pmd-kv-value pmd-mono">${formatDate(item.effectiveDate)}</span>
          </div>
          <div class="pmd-kv">
            <span class="pmd-kv-label">Nhà cung cấp</span>
            <span class="pmd-kv-value">${escapeHtml(item.supplierName || '---')}</span>
          </div>
          <div class="pmd-kv">
            <span class="pmd-kv-label">Xuất xứ · Tiền tệ</span>
            <span class="pmd-kv-value">${escapeHtml(item.countryOfOrigin ? formatCountryText(item.countryOfOrigin) : '---')} · ${escapeHtml(buyCurr)}</span>
          </div>
        </div>
      </div>

      <!-- 2. Đầu ra: Bán cho ai & Giá bán -->
      <div class="pmd-section" id="pmd-sec-sales">
        <div class="pmd-section-head">
          <div class="pmd-section-title">
            Kênh bán ra (Khách hàng &amp; Giá bán)
            <span class="pmd-count">${linkedSales.length}</span>
          </div>
          <button type="button" class="pmd-link-btn" onclick="window.closeModal(); window.appNavigateTo?.('sale-prices');">+ Thêm giá bán</button>
        </div>
        ${salesListHtml}
      </div>

      <!-- 3. Lịch sử biến động giá mua -->
      <div class="pmd-section" id="pmd-sec-history">
        <div class="pmd-section-head">
          <div class="pmd-section-title">
            Lịch sử biến động giá mua
            <span class="pmd-count">${history.length}</span>
          </div>
          <button type="button" class="pmd-link-btn" onclick="window.xnkOpenUpdatePurchaseModal('${item.id}')">Điều chỉnh giá</button>
        </div>
        ${historyListHtml}
      </div>
    </div>
  `;

  const footer = `
    <div style="display:flex; align-items:center; justify-content:space-between; width:100%;">
      <button type="button" class="misa-btn misa-btn-default" onclick="window.closeModal(); window.appNavigateTo?.('pricing-summary');">
        Xem bảng tổng hợp giá
      </button>
      <button type="button" class="misa-btn misa-btn-default" onclick="window.closeModal()">Đóng</button>
    </div>
  `;

  openModal(
    `<span class="pmd-drawer-title"><span class="sp-sku-in">${escapeHtml(item.productSku)}</span><span class="pmd-drawer-sub">Chi tiết giá nhập</span></span>`,
    content,
    footer,
    { variant: 'drawer', width: '580px', staticBackdrop: false }
  );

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

// Xóa giá mua vào
window.xnkDeletePurchasePrice = async function(id) {
  const confirmed = await showConfirm({
    title: 'Xác nhận xóa giá mua vào',
    message: 'Bạn có chắc chắn muốn xóa bản ghi giá này không? Nếu đây là giá đang kích hoạt, hệ thống sẽ tự động khôi phục giá liền kề trước đó.',
    type: 'danger',
    confirmText: '✔ Xóa',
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


// =============================================================================
// TRANG 2: GIÁ BÁN RA / ÁNH XẠ XUẤT KHẨU (SALE PRICES)
// =============================================================================

let salePricesList = [];
let saleFilteredList = [];
let activeFlowFilter = 'ALL';
let activeCustTypeFilter = 'ALL';
let salePage = 1;
let salePageSize = getMisaPageSize('xnk_sale_prices_page_size', 20);

function renderSaleMarginCell(it) {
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
    return `<span class="sp-margin-pct sp-margin-neu">—</span>`;
  }

  const diff = outVal - cost;
  const pct = (diff / cost) * 100;
  const isPos = diff >= 0;
  const sign = isPos ? '+' : '';
  const pctStr = `${sign}${pct.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

  const subText = inCurr === outCurr
    ? (outCurr === 'VND'
        ? `${sign}${Math.round(diff).toLocaleString('vi-VN')} ₫`
        : `${sign}$${diff.toFixed(2)}`)
    : `TG ${rate.toLocaleString('vi-VN')}`;

  return `
    <div class="sp-cell-stack" style="align-items:flex-end;">
      <span class="sp-margin-pct ${isPos ? 'sp-margin-pos' : 'sp-margin-neg'}">${pctStr}</span>
      <span class="sp-margin-sub">${subText}</span>
    </div>
  `;
}

export async function renderSalePrices(container) {
  activeFlowFilter = 'ALL';
  activeCustTypeFilter = 'ALL';
  salePage = 1;

  container.innerHTML = `
    <div class="sp-page">
      <!-- Toolbar -->
      <div class="sp-toolbar">
        <div class="sp-toolbar-left">
          <button id="btnSalePriceAdd" class="sp-btn sp-btn-primary">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Thêm mới
          </button>
          <div class="sp-divider"></div>
          <div class="sp-segment-group" id="flowTabs">
            <button type="button" class="flow-tab-btn active" data-flow="ALL">Tất cả</button>
            <button type="button" class="flow-tab-btn" data-flow="VND_USD">VND → USD</button>
            <button type="button" class="flow-tab-btn" data-flow="USD_USD">USD → USD</button>
            <button type="button" class="flow-tab-btn" data-flow="USD_VND">USD → VND</button>
            <button type="button" class="flow-tab-btn" data-flow="VND_VND">VND → VND</button>
          </div>
          <select id="custTypeFilter" class="sp-select" aria-label="Lọc đối tượng khách hàng">
            <option value="ALL">Tất cả khách hàng</option>
            <option value="ParentCompany">Công ty Mẹ</option>
            <option value="ForeignBuyer">Khách Nước Ngoài</option>
            <option value="Domestic">Khách Nội Địa</option>
          </select>
        </div>

        <div class="sp-toolbar-right">
          <div class="sp-search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="text" id="saleSearchInput" placeholder="Tìm mã SP, khách hàng, thị trường...">
          </div>
          <button id="btnSaleExportExcel" class="sp-btn sp-btn-ghost">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            Xuất Excel
          </button>
          <button id="btnSaleRefresh" class="sp-btn sp-btn-ghost sp-btn-icon" title="Nạp lại dữ liệu">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          </button>
        </div>
      </div>

      <!-- Data Table -->
      <div class="sp-table-wrap">
        <table class="sp-table" id="saleTable">
          <thead>
            <tr>
              <th class="sp-col-stt">STT</th>
              <th style="min-width:210px;">Nguyên liệu đầu vào</th>
              <th style="width:105px; text-align:right;">Giá mua</th>
              <th style="width:96px;">Mã bán</th>
              <th style="min-width:165px;">Tên hàng bán ra</th>
              <th style="min-width:175px;">Khách hàng</th>
              <th style="width:110px;">Thị trường</th>
              <th style="width:110px; text-align:right;">Giá bán</th>
              <th style="width:105px; text-align:right;">Biên độ</th>
              <th style="width:100px;">Hiệu lực</th>
              <th class="sp-col-actions">Thao tác</th>
            </tr>
          </thead>
          <tbody id="saleTbody">
            <tr><td colspan="11" class="sp-empty-state">Đang nạp dữ liệu giá bán ra...</td></tr>
          </tbody>
        </table>
      </div>

      <!-- Footer -->
      <div id="salePaginationBar"></div>
    </div>
  `;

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

async function loadSalePrices() {
  try {
    const res = await api.get('/api/sale-prices');
    salePricesList = res.data || [];
    applySaleFilters();
  } catch {
    showToast('Lỗi khi tải bảng giá bán ra', 'error');
  }
}

function applySaleFilters() {
  const q = (document.getElementById('saleSearchInput')?.value || '').toLowerCase().trim();

  saleFilteredList = salePricesList.filter(it => {
    // 1. Flow Filter
    if (activeFlowFilter !== 'ALL') {
      const inCurr = (it.inputCurrency || 'USD').toUpperCase();
      const outCurr = (it.currency || 'USD').toUpperCase();
      const pair = `${inCurr}_${outCurr}`;
      if (pair !== activeFlowFilter) return false;
    }

    // 2. Customer Type Filter
    if (activeCustTypeFilter !== 'ALL') {
      const cType = (it.customerType || '').toLowerCase();
      if (cType !== activeCustTypeFilter.toLowerCase()) return false;
    }

    // 3. Keyword Search
    if (q) {
      const textToSearch = [
        it.inputProductSku,
        it.inputProductName,
        it.inputCountryOfOrigin,
        it.inputSupplierName,
        it.outputSku,
        it.outputProductName,
        it.customerName,
        it.destinationCountry,
        it.notes
      ].filter(Boolean).join(' ').toLowerCase();

      if (!textToSearch.includes(q)) return false;
    }

    return true;
  });

  updateSaleKpi(saleFilteredList);
  salePage = 1;
  renderSaleTable(saleFilteredList);
}

function updateSaleKpi(items) {
  const total = items.length;
  let usdSum = 0, usdCount = 0;
  let vndSum = 0, vndCount = 0;
  let marginTotal = 0, marginCount = 0;

  items.forEach(it => {
    const sVal = Number(it.unitPrice || 0);
    const pVal = Number(it.inputUnitPrice || 0);
    const curr = (it.currency || 'USD').toUpperCase();
    const inCurr = (it.inputCurrency || 'USD').toUpperCase();
    const rate = Number(it.exchangeRate || 25450);

    if (curr === 'VND') {
      vndSum += sVal;
      vndCount++;
    } else {
      usdSum += sVal;
      usdCount++;
    }

    // Calculate margin based on currency
    if (curr === inCurr && pVal > 0) {
      marginTotal += ((sVal - pVal) / pVal) * 100;
      marginCount++;
    } else if (inCurr === 'VND' && curr === 'USD' && rate > 0) {
      const costUSD = pVal / rate;
      if (costUSD > 0) {
        marginTotal += ((sVal - costUSD) / costUSD) * 100;
        marginCount++;
      }
    } else if (inCurr === 'USD' && curr === 'VND' && rate > 0) {
      const costVND = pVal * rate;
      if (costVND > 0) {
        marginTotal += ((sVal - costVND) / costVND) * 100;
        marginCount++;
      }
    }
  });

  const avgUsd = usdCount > 0 ? (usdSum / usdCount) : 0;
  const avgVnd = vndCount > 0 ? (vndSum / vndCount) : 0;
  const avgMargin = marginCount > 0 ? (marginTotal / marginCount) : 0;

  const kpiTot = document.getElementById('kpiSaleTotal');
  const kpiUsd = document.getElementById('kpiSaleAvgUsd');
  const kpiUsdCnt = document.getElementById('kpiSaleUsdCount');
  const kpiVnd = document.getElementById('kpiSaleAvgVnd');
  const kpiVndCnt = document.getElementById('kpiSaleVndCount');
  const kpiMargin = document.getElementById('kpiSaleMargin');

  if (kpiTot) kpiTot.textContent = `${total} cặp mã`;
  if (kpiUsd) kpiUsd.textContent = `$${avgUsd.toFixed(2)} / kg`;
  if (kpiUsdCnt) kpiUsdCnt.textContent = `${usdCount} sản phẩm USD`;
  if (kpiVnd) kpiVnd.textContent = `${Math.round(avgVnd).toLocaleString('vi-VN')} ₫ / kg`;
  if (kpiVndCnt) kpiVndCnt.textContent = `${vndCount} sản phẩm VNĐ`;
  if (kpiMargin) kpiMargin.textContent = avgMargin >= 0 ? `+${avgMargin.toFixed(1)}%` : `${avgMargin.toFixed(1)}%`;
}

function renderSaleTable(items) {
  const tbody = document.getElementById('saleTbody');
  if (!tbody) return;

  const sliced = sliceMisaPage(items, salePage, salePageSize);
  salePage = sliced.page;

  if (sliced.total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="11" class="sp-empty-state">
          <div class="sp-empty-title">Chưa có dữ liệu giá bán ra phù hợp</div>
          <div class="sp-empty-desc">Nhấn "Thêm mới" để thiết lập giá bán hoặc thay đổi điều kiện lọc</div>
        </td>
      </tr>
    `;
    renderMisaPagination('salePaginationBar', {
      total: 0, page: 1, pageSize: salePageSize,
      storageKey: 'xnk_sale_prices_page_size', label: 'bảng giá bán',
      onPageChange: (p) => { salePage = p; renderSaleTable(saleFilteredList); },
      onPageSizeChange: (sz) => { salePageSize = sz; salePage = 1; renderSaleTable(saleFilteredList); }
    });
    return;
  }

  tbody.innerHTML = sliced.pageItems.map((it, idx) => {
    const inCurr = (it.inputCurrency || 'USD').toUpperCase();
    const outCurr = (it.currency || 'USD').toUpperCase();
    const custTypeLabel = formatCustomerTypeLabel(it.customerType);
    const originText = it.inputCountryOfOrigin ? formatCountryText(it.inputCountryOfOrigin) : '';
    const supplierMeta = [it.inputSupplierName, originText].filter(Boolean).join(' · ');
    const customerMeta = [custTypeLabel, `${inCurr} → ${outCurr}`].filter(Boolean).join(' · ');

    return `
      <tr>
        <td class="sp-col-stt">${(salePage - 1) * salePageSize + idx + 1}</td>
        <td>
          <div class="sp-cell-stack">
            <div class="sp-line-primary">
              <span class="sp-sku-in">${escapeHtml(it.inputProductSku || '---')}</span>
              <span class="sp-product-name" title="${escapeHtml(it.inputProductName || '')}">${escapeHtml(it.inputProductName || '---')}</span>
            </div>
            ${supplierMeta ? `<div class="sp-subline" title="${escapeHtml(supplierMeta)}">${escapeHtml(supplierMeta)}</div>` : ''}
          </div>
        </td>
        <td class="sp-num-cell">
          ${formatCleanMoney(it.inputUnitPrice, it.inputCurrency, false)}<span class="sp-unit">/kg</span>
        </td>
        <td>
          <span class="sp-sku-out">${escapeHtml(it.outputSku || '---')}</span>
        </td>
        <td>
          <div class="sp-product-out">${escapeHtml(it.outputProductName || it.outputSku || '---')}</div>
        </td>
        <td>
          <div class="sp-cell-stack">
            <div class="sp-cust-name">${escapeHtml(it.customerName || '---')}</div>
            <div class="sp-subline">${escapeHtml(customerMeta)}</div>
          </div>
        </td>
        <td>
          <span class="sp-country-text">${escapeHtml(formatCountryText(it.destinationCountry))}</span>
        </td>
        <td class="sp-num-cell">
          ${formatCleanMoney(it.unitPrice, it.currency, true)}<span class="sp-unit">/kg</span>
        </td>
        <td class="sp-num-cell">
          ${renderSaleMarginCell(it)}
        </td>
        <td>
          <span class="sp-date-text">${formatDate(it.effectiveDate)}</span>
        </td>
        <td class="sp-col-actions">
          <div class="sp-row-actions">
            <button type="button" class="sp-action-btn" title="Điều chỉnh giá bán mới" onclick="window.xnkOpenUpdateSaleModal('${it.id}')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
            </button>
            <button type="button" class="sp-action-btn" title="Lịch sử điều chỉnh giá" onclick="window.xnkOpenSaleHistoryModal('${it.id}')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
                <polyline points="12 6 12 12 16 14"/>
              </svg>
            </button>
            <button type="button" class="sp-action-btn sp-action-btn-danger" title="Xóa" onclick="window.xnkDeleteSalePrice('${it.id}')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
              </svg>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  renderMisaPagination('salePaginationBar', {
    total: sliced.total,
    page: salePage,
    pageSize: salePageSize,
    storageKey: 'xnk_sale_prices_page_size',
    label: 'bảng giá bán',
    scrollTarget: '.sp-table-wrap',
    onPageChange: (p) => { salePage = p; renderSaleTable(saleFilteredList); },
    onPageSizeChange: (sz) => { salePageSize = sz; salePage = 1; renderSaleTable(saleFilteredList); }
  });
}

function setupSaleEvents() {
  document.getElementById('btnSaleRefresh')?.addEventListener('click', loadSalePrices);
  document.getElementById('btnSalePriceAdd')?.addEventListener('click', () => openAddSaleModal());
  document.getElementById('btnSaleExportExcel')?.addEventListener('click', () => exportSaleToExcel());

  // Currency Flow filter tabs
  document.querySelectorAll('#flowTabs .flow-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#flowTabs .flow-tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeFlowFilter = btn.getAttribute('data-flow');
      applySaleFilters();
    });
  });

  // Customer Type filter
  document.getElementById('custTypeFilter')?.addEventListener('change', (e) => {
    activeCustTypeFilter = e.target.value;
    applySaleFilters();
  });

  // Search input
  document.getElementById('saleSearchInput')?.addEventListener('input', () => {
    applySaleFilters();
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
    it.inputCountryOfOrigin || '',
    it.inputSupplierName || '',
    it.inputUnitPrice || 0,
    it.inputCurrency || 'USD',
    it.outputSku || '',
    it.outputProductName || '',
    it.customerName || '',
    it.customerType || '',
    it.destinationCountry || '',
    it.unitPrice || 0,
    it.currency || 'USD',
    it.exchangeRate || '',
    formatDate(it.effectiveDate),
    it.notes || ''
  ]);
  const csvContent = "\uFEFF" + [
    headers.map(h => `"${h.replace(/"/g, '""')}"`).join(","),
    ...rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(","))
  ].join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Bang_Gia_Ban_Ra_Xuat_Khau_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Đã xuất file bảng giá bán ra thành công!', 'success');
}

// Side-Drawer Thiết Lập Giá Bán Ra Mới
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
  } catch { }

  if (purchases.length === 0) {
    showToast('Cần có ít nhất 1 bản ghi giá mua vào trước khi thiết lập giá bán ra', 'warning');
    return;
  }

  const prefillCust = prefill?.partnerId
    ? customers.find(c => String(c.id).toLowerCase() === String(prefill.partnerId).toLowerCase())
    : null;

  const content = `
    <div class="pform-root">
      ${prefill?.returnToShipment ? `
        <div class="pform-banner">
          <span>Bổ sung giá bán từ Lô hàng xuất khẩu${prefill.partnerName ? ` · <strong>${escapeHtml(prefill.partnerName)}</strong>` : ''}</span>
          <button type="button" id="btnBackToShipmentFromSale" class="pmd-link-btn">← Quay lại Lô hàng</button>
        </div>
      ` : ''}

      <!-- 1. Khách hàng & Thị trường -->
      <div class="pform-section">
        <div class="pform-section-label">1. Khách hàng</div>
        <div class="pform-group">
          <label class="pform-label required">Khách hàng (Đối tác)</label>
          <div id="spAddCustomerCombo"></div>
          <input type="text" id="spAddCustomerName" class="pform-input" placeholder="Nhập tên khách hàng..." style="margin-top:8px; display:none;">
        </div>
        <div class="pform-grid-2">
          <div class="pform-group">
            <label class="pform-label required">Phân loại đối tượng</label>
            <select id="spAddCustomerType" class="pform-select">
              <option value="ParentCompany">Công ty Mẹ (Tongkun Global)</option>
              <option value="ForeignBuyer" selected>Khách Nước Ngoài</option>
              <option value="Domestic">Khách Nội Địa VN</option>
            </select>
          </div>
          <div class="pform-group">
            <label class="pform-label">Thị trường / Nước đến</label>
            <input type="text" id="spAddDestCountry" class="pform-input" placeholder="VD: Trung Quốc, Đài Loan..." value="">
          </div>
        </div>
      </div>

      <!-- 2. Nhà cung cấp & Sản phẩm nguồn (Mua vào) -->
      <div class="pform-section">
        <div class="pform-section-label">2. Nguồn hàng mua vào</div>
        <div class="pform-group">
          <label class="pform-label">Nhà cung cấp</label>
          <div id="spAddSupplierCombo"></div>
        </div>
        <div class="pform-group">
          <label class="pform-label required">Sản phẩm mua vào</label>
          <div id="spAddPurchaseCombo"></div>
        </div>
      </div>

      <!-- 3. Thông tin hàng bán ra -->
      <div class="pform-section">
        <div class="pform-section-label">3. Thông tin hàng bán ra</div>
        <div class="pform-grid-2">
          <div class="pform-group">
            <label class="pform-label required">Mã bán ra (Output SKU)</label>
            <input type="text" id="spAddOutputSku" class="pform-input pform-input-sku" value="${escapeHtml(prefill?.keyword || '')}" placeholder="VD: VN905">
          </div>
          <div class="pform-group">
            <label class="pform-label required">Tên hàng hóa bán ra</label>
            <input type="text" id="spAddOutputName" class="pform-input" placeholder="Tên hàng xuất bán...">
          </div>
        </div>
      </div>

      <!-- 4. Đơn giá & Tiền tệ -->
      <div class="pform-section">
        <div class="pform-section-label">4. Đơn giá &amp; Hiệu lực</div>
        <div class="pform-grid-2">
          <div class="pform-group">
            <label class="pform-label required">Tiền tệ bán ra</label>
            <select id="spAddCurrency" class="pform-select">
              <option value="USD">USD ($)</option>
              <option value="VND">VND (₫)</option>
            </select>
          </div>
          <div class="pform-group">
            <label class="pform-label">Ngày hiệu lực</label>
            <input type="date" id="spAddEffectiveDate" class="pform-input" value="${new Date().toISOString().slice(0, 10)}">
          </div>
        </div>

        <div class="pform-grid-2">
          <div class="pform-group">
            <label class="pform-label pform-label-flex">
              <span>Giá mua vào (1 KG)</span>
              <span class="pform-lock-tag" title="Chỉ xem để đối chiếu">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                Khóa
              </span>
            </label>
            <input type="text" id="spAddLockedBuyPrice" class="pform-input pform-input-locked" value="—" readonly disabled>
          </div>
          <div class="pform-group">
            <label class="pform-label required pform-label-flex">
              <span>Đơn giá bán ra (1 KG)</span>
              <span id="spAddInlineMargin" class="pform-margin-inline"></span>
            </label>
            <input type="number" id="spAddUnitPrice" step="0.0001" min="0" class="pform-input pform-input-sell" placeholder="0.00">
          </div>
        </div>

        <div id="spAddRateRow" class="pform-rate-row" style="display:none;">
          <div class="pform-rate-top">
            <label class="pform-label required" style="margin:0;">Tỷ giá quy đổi (1 USD = ? VNĐ)</label>
            <input type="number" id="spAddExchangeRate" step="1" min="1" class="pform-input pform-rate-input" value="25450">
          </div>
          <div class="pform-rate-meta">
            <span>Giá vốn quy đổi: <strong id="spAddConvertedCost">---</strong></span>
            <span>Chênh lệch: <strong id="spAddMarginPreview">---</strong></span>
          </div>
        </div>

        <div class="pform-group" style="margin-top:4px;">
          <label class="pform-label">Ghi chú</label>
          <textarea id="spAddNotes" class="pform-textarea" rows="2" placeholder="Điều kiện giao hàng, thanh toán..."></textarea>
        </div>
      </div>

      <div id="spAddValidationAlert" class="pform-alert" style="display:none;"></div>
    </div>
  `;

  const footer = `
    <div style="display:flex; justify-content:flex-end; gap:8px; width:100%;">
      <button type="button" class="misa-btn misa-btn-default" onclick="window.closeModal()">Hủy</button>
      <button type="button" class="misa-btn misa-btn-primary" id="btnConfirmAddSale">Tạo giá bán ra</button>
    </div>
  `;

  openModal('Thiết Lập Giá Bán Ra', content, footer, { variant: 'drawer', width: '600px', staticBackdrop: true });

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

  // Danh sách khách hàng cho combobox
  const customerOptions = [
    ...customers.map(c => {
      const name = c.companyName || c.name || '';
      const country = c.country ? formatCountryText(c.country) : '';
      return {
        value: String(c.id),
        label: name,
        sublabel: country,
        displayLabel: country ? `${name} (${country})` : name,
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

  // Danh sách NCC trích từ các bản ghi giá mua vào hiện có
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

  // Kiểm tra khách hàng đã có giá bán cho sản phẩm mua vào p chưa (ẩn luôn khỏi list)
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
        const subParts = [p.supplierName, p.countryOfOrigin ? formatCountryText(p.countryOfOrigin) : ''].filter(Boolean);
        return {
          value: String(p.id),
          label: `${p.productSku} — ${p.productName}`,
          sublabel: subParts.join(' · '),
          rightText: priceTxt,
          displayLabel: `[${p.productSku}] ${p.productName}`,
          searchText: `${p.productSku || ''} ${p.productName || ''} ${p.supplierName || ''} ${p.countryOfOrigin || ''}`,
          raw: p
        };
      });
  };

  const updatePriceAndMarginPreview = () => {
    const pOpt = purchaseCombo?.getOption();
    const p = pOpt?.raw || null;

    if (!p) {
      if (lockedBuyInp) lockedBuyInp.value = '—';
      if (inlineMarginEl) inlineMarginEl.innerHTML = '';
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
      rateRow.style.display = 'block';
      const rate = parseFloat(exchangeRateInp.value) || 25450;
      if (inCurr === 'VND' && outCurr === 'USD') {
        const costUSD = rate > 0 ? (inPrice / rate) : 0;
        convertedCostEl.textContent = `$${costUSD.toFixed(3)} / kg`;
        if (hasSaleVal && costUSD > 0) {
          const diff = sVal - costUSD;
          const pct = (diff / costUSD) * 100;
          const color = diff >= 0 ? '#059669' : '#dc2626';
          const txt = `${diff >= 0 ? '+' : ''}$${diff.toFixed(2)} (${diff >= 0 ? '+' : ''}${pct.toFixed(1)}%)`;
          marginPreviewEl.innerHTML = `<span style="color:${color};">${txt}</span>`;
          if (inlineMarginEl) inlineMarginEl.innerHTML = `<span style="color:${color};">${txt}</span>`;
        } else {
          marginPreviewEl.textContent = '---';
          if (inlineMarginEl) inlineMarginEl.innerHTML = '';
        }
      } else if (inCurr === 'USD' && outCurr === 'VND') {
        const costVND = inPrice * rate;
        convertedCostEl.textContent = `${Math.round(costVND).toLocaleString('vi-VN')} ₫ / kg`;
        if (hasSaleVal && costVND > 0) {
          const diff = sVal - costVND;
          const pct = (diff / costVND) * 100;
          const color = diff >= 0 ? '#059669' : '#dc2626';
          const txt = `${diff >= 0 ? '+' : ''}${Math.round(diff).toLocaleString('vi-VN')} ₫ (${diff >= 0 ? '+' : ''}${pct.toFixed(1)}%)`;
          marginPreviewEl.innerHTML = `<span style="color:${color};">${txt}</span>`;
          if (inlineMarginEl) inlineMarginEl.innerHTML = `<span style="color:${color};">${txt}</span>`;
        } else {
          marginPreviewEl.textContent = '---';
          if (inlineMarginEl) inlineMarginEl.innerHTML = '';
        }
      }
    } else {
      rateRow.style.display = 'none';
      if (hasSaleVal && inPrice > 0) {
        const diff = sVal - inPrice;
        const pct = (diff / inPrice) * 100;
        const color = diff >= 0 ? '#059669' : '#dc2626';
        const diffStr = outCurr === 'VND'
          ? `${diff >= 0 ? '+' : ''}${Math.round(diff).toLocaleString('vi-VN')} ₫`
          : `${diff >= 0 ? '+' : ''}$${diff.toFixed(2)}`;
        if (inlineMarginEl) {
          inlineMarginEl.innerHTML = `<span style="color:${color};">${diffStr} (${diff >= 0 ? '+' : ''}${pct.toFixed(1)}%)</span>`;
        }
      } else if (inlineMarginEl) {
        inlineMarginEl.innerHTML = '';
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
        saleAlertBox.style.display = 'block';
        saleAlertBox.innerHTML = `
          <div>Khách hàng <strong>${escapeHtml(customerName)}</strong> đã có giá bán cho mã <strong>${escapeHtml(dupSale.inputProductSku)}</strong> → <strong>${escapeHtml(dupSale.outputSku)}</strong> (${curPrice}/kg).</div>
          <div style="margin-top:8px;">
            <button type="button" id="btnSwitchToUpdateSale" class="misa-btn misa-btn-default" style="height:28px; font-size:12px;">
              Mở Điều chỉnh giá
            </button>
          </div>
        `;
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

  custCombo = createSearchableSelect(document.getElementById('spAddCustomerCombo'), {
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

  supFilterCombo = createSearchableSelect(document.getElementById('spAddSupplierCombo'), {
    placeholder: 'Tất cả nhà cung cấp',
    searchPlaceholder: 'Tìm nhà cung cấp...',
    emptyText: 'Không tìm thấy nhà cung cấp',
    options: supplierFilterOptions,
    value: '',
    onChange: () => {
      refreshPurchaseOptions();
    }
  });

  purchaseCombo = createSearchableSelect(document.getElementById('spAddPurchaseCombo'), {
    placeholder: 'Chọn khách hàng trước...',
    searchPlaceholder: 'Tìm mã SKU, tên sản phẩm, NCC...',
    emptyText: 'Không có sản phẩm phù hợp',
    options: [],
    disabled: !prefillCust,
    onChange: (opt) => {
      const p = opt?.raw;
      if (p) {
        // Mặc định chọn tiền tệ bán ra cùng tiền tệ mua vào để dễ nhập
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

// Modal Cập Nhật Giá Bán Ra Mới
window.xnkOpenUpdateSaleModal = async function(id) {
  let item = null;
  try {
    const res = await api.get(`/api/sale-prices/${id}`);
    item = res.data;
  } catch {
    showToast('Lỗi khi tải thông tin giá bán', 'error');
    return;
  }

  const isCross = (item.inputCurrency || 'USD') !== (item.currency || 'USD');

  const content = `
    <div style="padding: 10px 0;">
      <!-- Header mapping card -->
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px; margin-bottom:16px;">
        <div style="display:flex; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap; font-size:12.5px;">
          <span class="sp-sku-in">Mua vào: ${escapeHtml(item.inputProductSku)}</span>
          ${item.inputCountryOfOrigin ? `<span style="color:#64748b;">· ${escapeHtml(formatCountryText(item.inputCountryOfOrigin))}</span>` : ''}
          ${item.inputSupplierName ? `<span style="color:#64748b;">· NCC: ${escapeHtml(item.inputSupplierName)}</span>` : ''}
          <span style="color:#94a3b8;">→</span>
          <span class="sp-sku-out">Bán ra: ${escapeHtml(item.outputSku)}</span>
        </div>
        <div style="font-size:13.5px; font-weight:600; color:#0f172a;">
          ${escapeHtml(item.outputProductName || item.outputSku)}
        </div>
        <div style="display:flex; align-items:center; gap:8px; margin-top:4px; flex-wrap:wrap; font-size:12px; color:#475569;">
          <span>Khách hàng: <strong>${escapeHtml(item.customerName || '---')}</strong></span>
          ${item.customerType ? `<span>· ${escapeHtml(formatCustomerTypeLabel(item.customerType))}</span>` : ''}
          ${item.destinationCountry ? `<span>· Thị trường: ${escapeHtml(formatCountryText(item.destinationCountry))}</span>` : ''}
        </div>
        <div style="margin-top:8px; font-size:13px; color:#475569;">
          Giá bán hiện tại: <strong style="color:#0266b3; font-size:15px; font-variant-numeric:tabular-nums;">${item.currency === 'VND' ? `${Number(item.unitPrice).toLocaleString('vi-VN')} ₫` : `$${Number(item.unitPrice).toFixed(2)}`}</strong>
          <span style="font-size:11.5px; color:#94a3b8; margin-left:6px;">(Giá vốn tham chiếu: ${item.inputCurrency === 'VND' ? `${Number(item.inputUnitPrice).toLocaleString('vi-VN')} ₫` : `$${Number(item.inputUnitPrice).toFixed(2)}`})</span>
        </div>
      </div>

      <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px; margin-bottom: 14px;">
        <div>
          <label class="form-label required" style="font-weight:600; font-size:13px; margin-bottom:5px; display:block;">
            Tiền Tệ
          </label>
          <select id="spUpdCurrency" class="form-select" style="width:100%; font-size:13.5px; padding:8px 10px;">
            <option value="USD" ${item.currency === 'USD' ? 'selected' : ''}>USD ($ - Đô la Mỹ)</option>
            <option value="VND" ${item.currency === 'VND' ? 'selected' : ''}>VND (₫ - Đồng Việt Nam)</option>
          </select>
        </div>
        <div>
          <label class="form-label required" style="font-weight:600; font-size:13px; margin-bottom:5px; display:block;">
            Đơn Giá Bán Ra Mới (trên 1 KG)
          </label>
          <input type="number" id="spUpdUnitPrice" step="0.0001" min="0" class="form-input" value="${item.unitPrice}" style="width:100%; font-size:14px; padding:8px 10px; font-weight:700; color:#059669;">
        </div>
      </div>

      <div id="spUpdRateRow" style="display:${isCross ? 'block' : 'none'}; margin-bottom:14px;">
        <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; padding:10px 12px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
            <label class="form-label required" style="font-weight:600; font-size:12.5px; margin:0; color:#1e40af;">
              Tỷ Giá Hải Quan / Quy Đổi Tham Chiếu
            </label>
            <input type="number" id="spUpdExchangeRate" step="1" min="1" class="form-input" value="${item.exchangeRate || 25450}" style="width:130px; font-size:13px; padding:4px 8px; font-weight:700; text-align:right;">
          </div>
        </div>
      </div>

      <div style="margin-bottom: 14px;">
        <label class="form-label required" style="font-weight:600; font-size:13px; margin-bottom:5px; display:block;">
          Ngày Bắt Đầu Áp Dụng Mức Giá Mới
        </label>
        <input type="date" id="spUpdEffectiveDate" class="form-input" value="${new Date().toISOString().slice(0, 10)}" style="width:100%; font-size:13px; padding:7px 10px;">
      </div>

      <div style="margin-bottom: 14px;">
        <label class="form-label" style="font-weight:600; font-size:13px; margin-bottom:5px; display:block;">
          Lý Do Điều Chỉnh Giá Bán Ra
        </label>
        <textarea id="spUpdNotes" class="form-input" rows="2" placeholder="VD: Điều chỉnh giá bán theo biến động thị trường xuất khẩu..." style="width:100%; font-size:13px; padding:8px 10px;"></textarea>
      </div>

      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:10px 12px; font-size:12px; color:#475569; line-height:1.4;">
        Mức giá bán cũ (${item.currency === 'VND' ? `${Number(item.unitPrice).toLocaleString('vi-VN')} ₫` : `$${Number(item.unitPrice).toFixed(2)}`}) sẽ được lưu lại vào <strong>Lịch sử giá bán</strong>. Tờ khai xuất khẩu và hóa đơn cũ đã chốt giữ nguyên giá bán lịch sử.
      </div>

      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:18px; border-top:1px solid #e2e8f0; padding-top:12px;">
        <button type="button" class="btn btn-default" onclick="window.closeModal()">Hủy bỏ</button>
        <button type="button" class="btn btn-primary" id="btnConfirmUpdSale">Lưu mức giá mới</button>
      </div>
    </div>
  `;

  openModal(`Điều Chỉnh Giá Bán Ra: ${item.outputSku}`, content);

  const currSel = document.getElementById('spUpdCurrency');
  const rateRow = document.getElementById('spUpdRateRow');

  currSel?.addEventListener('change', () => {
    const isNowCross = (item.inputCurrency || 'USD') !== currSel.value;
    rateRow.style.display = isNowCross ? 'block' : 'none';
  });

  document.getElementById('btnConfirmUpdSale')?.addEventListener('click', async () => {
    const currency = currSel.value;
    const unitPrice = parseFloat(document.getElementById('spUpdUnitPrice').value);
    const exchangeRate = rateRow.style.display !== 'none' ? parseFloat(document.getElementById('spUpdExchangeRate').value) : null;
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
      await loadSalePrices();
    } catch {
      // api.post đã hiển thị lỗi chi tiết
    }
  });
};

// Modal Xem Toàn Bộ Lịch Sử Biến Động Giá Bán Ra
window.xnkOpenSaleHistoryModal = async function(id) {
  let item = null;
  try {
    const res = await api.get(`/api/sale-prices/${id}`);
    item = res.data;
  } catch {
    showToast('Lỗi khi tải lịch sử giá bán', 'error');
    return;
  }

  const history = item.history || [item];

  const content = `
    <div style="padding: 6px 0;">
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px; margin-bottom:16px;">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
          <div>
            <div style="font-size:11.5px; font-weight:600; color:#64748b; text-transform:uppercase; letter-spacing:0.3px;">Ánh xạ chuyển đổi &amp; khách hàng</div>
            <div style="display:flex; align-items:center; gap:8px; margin-top:4px; font-size:13.5px; font-weight:600;">
              <span class="sp-sku-in">${escapeHtml(item.inputProductSku)}</span>
              ${item.inputCountryOfOrigin ? `<span style="font-size:12px; color:#64748b; font-weight:400;">· ${escapeHtml(formatCountryText(item.inputCountryOfOrigin))}</span>` : ''}
              ${item.inputSupplierName ? `<span style="font-size:12px; color:#64748b; font-weight:400;">· NCC: ${escapeHtml(item.inputSupplierName)}</span>` : ''}
              <span style="color:#94a3b8;">→</span>
              <span class="sp-sku-out">${escapeHtml(item.outputSku)}</span>
            </div>
            <div style="font-size:13px; color:#334155; margin-top:4px; font-weight:500;">${escapeHtml(item.outputProductName || '')}</div>
            <div style="display:flex; align-items:center; gap:6px; margin-top:4px; font-size:12px; color:#64748b;">
              <span>Khách hàng: <strong style="color:#0f172a;">${escapeHtml(item.customerName || '---')}</strong></span>
              ${item.customerType ? `<span>· ${escapeHtml(formatCustomerTypeLabel(item.customerType))}</span>` : ''}
              ${item.destinationCountry ? `<span>· ${escapeHtml(formatCountryText(item.destinationCountry))}</span>` : ''}
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:11.5px; color:#64748b;">Số mốc giá bán ra</div>
            <div style="font-size:16px; font-weight:700; color:#0266b3;">${history.length} lần điều chỉnh</div>
          </div>
        </div>
      </div>

      <div style="max-height: 420px; overflow-y: auto; padding-right: 6px;">
        <div class="price-history-timeline">
          ${history.map((h) => {
            const isActive = h.isActive;
            const priceFormatted = h.currency === 'VND' 
              ? `${Number(h.unitPrice).toLocaleString('vi-VN')} ₫ / kg`
              : `$${Number(h.unitPrice).toFixed(2)} / kg`;
            return `
              <div class="timeline-item ${isActive ? 'active' : ''}">
                <div class="timeline-node"></div>
                <div class="timeline-content">
                  <div class="timeline-header">
                    <span class="timeline-price" style="color:${isActive ? '#0266b3' : '#334155'}; font-size:15px;">
                      ${priceFormatted}
                    </span>
                    <span class="timeline-badge ${isActive ? 'badge-active' : 'badge-history'}">
                      ${isActive ? 'Đang áp dụng' : 'Giá cũ'}
                    </span>
                  </div>
                  <div class="timeline-meta">
                    <span><strong>Hiệu lực:</strong> ${formatDate(h.effectiveDate)}</span>
                    <span><strong>Người cập nhật:</strong> ${escapeHtml(h.createdBy || 'Hệ thống')}</span>
                    <span><strong>Thời điểm lưu:</strong> ${formatDate(h.createdAt)}</span>
                    ${h.exchangeRate ? `<span><strong>Tỷ giá:</strong> ${Number(h.exchangeRate).toLocaleString('vi-VN')}</span>` : ''}
                  </div>
                  ${h.notes ? `<div class="timeline-notes">${escapeHtml(h.notes)}</div>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div style="display:flex; justify-content:flex-end; margin-top:16px; border-top:1px solid #e2e8f0; padding-top:12px;">
        <button type="button" class="btn btn-default" onclick="window.closeModal()">Đóng</button>
      </div>
    </div>
  `;

  openModal(`Lịch Sử Giá Bán: ${item.outputSku}`, content);
};

// Xóa giá bán ra
window.xnkDeleteSalePrice = async function(id) {
  const confirmed = await showConfirm({
    title: 'Xác nhận xóa giá bán ra',
    message: 'Bạn có chắc chắn muốn xóa bản ghi giá bán này không? Nếu đang là giá hiện hành, hệ thống sẽ khôi phục giá bán liền kề trước đó.',
    type: 'danger',
    confirmText: '✔ Xóa',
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

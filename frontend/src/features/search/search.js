// frontend/src/features/search/search.js
import { api, toast } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';

const STATUS_VI = {
  Draft: 'Bản nháp',
  PreparingDocuments: 'Chuẩn bị chứng từ',
  BookingRequested: 'Yêu cầu Booking',
  BookingConfirmed: 'Đã xác nhận Booking',
  InTransit: 'Đang vận chuyển',
  Arrived: 'Đã cập cảng',
  CustomsProcessing: 'Thủ tục Hải quan',
  CustomsCleared: 'Đã thông quan',
  PendingPayment: 'Chờ thanh toán',
  Paid30: 'Đã TT 30%',
  Paid70: 'Đã TT 70%',
  PendingImport: 'Chờ nhập kho',
  Completed: 'Hoàn thành (Chốt sổ)',
  Cancelled: 'Đã hủy'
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

function fmtMoney(val, currency = 'USD') {
  const num = Number(val || 0);
  const curr = String(currency || 'USD').toUpperCase();
  if (curr === 'VND' || curr === 'VNĐ') {
    return `${Math.round(num).toLocaleString('vi-VN')} ₫`;
  }
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(val) {
  if (!val) return '---';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function normalizeDateKey(val) {
  if (!val) return '';
  const s = String(val);
  return s.length >= 10 ? s.slice(0, 10) : '';
}

const ICONS = {
  search: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
  excel: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>`,
  reset: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>`,
  chevron: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>`,
  arrowRight: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>`,
  refresh: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>`,
  filter: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`,
  ship: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 21h20M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.26.59 4.38 1.62 6M12 10V4M8 6h8"/></svg>`,
  box: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`,
  dollar: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
  doc: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`
};

export async function renderSearchCenter(container, initialType = 'all', initialQuery = '') {
  const defaultTab = initialType === 'products' ? 'products' : (initialType === 'suppliers' || initialType === 'customers' ? 'partners' : 'shipments');
  const defaultFlow = initialType === 'suppliers' ? 'Import' : (initialType === 'customers' ? 'Export' : 'ALL');

  const state = {
    keyword: initialQuery || '',
    exactWeight: '',
    minWeight: '',
    maxWeight: '',
    exactAmount: '',
    minAmount: '',
    maxAmount: '',
    flowType: defaultFlow,      // 'ALL' | 'Import' | 'Export'
    datePreset: 'all',          // 'all' | 'thisMonth' | 'lastMonth' | 'thisQuarter' | 'thisYear' | 'custom'
    monthPicker: '',            // YYYY-MM
    dateFrom: '',
    dateTo: '',
    partnerKeys: [],            // multi-select partner names / ids
    productKeys: [],            // multi-select productIds / SKUs
    activeTab: defaultTab,      // 'shipments' | 'products' | 'partners'
    page: 1,
    pageSize: getMisaPageSize('xnk_search_page_size', 20),
    showAdvanced: false,
    expandedPartnerKeys: new Set(),
    expandedProductKeys: new Set()
  };

  let master = {
    shipments: [],
    invoices: [],
    customs: [],
    historyItems: [],
    suppliers: [],
    customers: [],
    products: []
  };

  container.innerHTML = `
    <div class="reports-page">
      <div style="padding: 40px; text-align:center; color:#64748b;">
        <div class="spinner"></div>
        <p style="margin-top:8px;">Đang nạp toàn bộ dữ liệu chứng từ, lô hàng, hóa đơn và lịch sử mặt hàng...</p>
      </div>
    </div>
  `;

  async function loadMasterData() {
    const [shpRes, invRes, cdRes, histRes, supRes, cusRes, prodRes] = await Promise.allSettled([
      api.get('/api/shipments?pageSize=200'),
      api.get('/api/invoices?pageSize=500'),
      api.get('/api/customsDeclarations?pageSize=200'),
      api.get('/api/products/history'),
      api.get('/api/suppliers?pageSize=200'),
      api.get('/api/customers?pageSize=200'),
      api.get('/api/products?pageSize=200')
    ]);

    const valOf = (res) => (res.status === 'fulfilled' ? (res.value?.data?.items || res.value?.data || []) : []);
    master.shipments = valOf(shpRes);
    master.invoices = valOf(invRes);
    master.customs = valOf(cdRes);
    master.historyItems = valOf(histRes);
    master.suppliers = valOf(supRes);
    master.customers = valOf(cusRes);
    master.products = valOf(prodRes);
  }

  await loadMasterData();

  // Build normalized searchable Shipment records enriched with Invoices, Customs & Items
  const buildEnrichedShipments = () => {
    const invByShipment = new Map();
    master.invoices.forEach(inv => {
      const sid = String(inv.shipmentId || '').toLowerCase();
      if (!sid) return;
      if (!invByShipment.has(sid)) invByShipment.set(sid, []);
      invByShipment.get(sid).push(inv);
    });

    const cdByShipment = new Map();
    master.customs.forEach(cd => {
      const sid = String(cd.shipmentId || '').toLowerCase();
      if (!sid) return;
      if (!cdByShipment.has(sid)) cdByShipment.set(sid, []);
      cdByShipment.get(sid).push(cd);
    });

    const histByShipment = new Map();
    master.historyItems.forEach(h => {
      const sid = String(h.shipmentId || '').toLowerCase();
      if (!sid) return;
      if (!histByShipment.has(sid)) histByShipment.set(sid, []);
      histByShipment.get(sid).push(h);
    });

    const prodById = new Map();
    master.products.forEach(p => prodById.set(String(p.id).toLowerCase(), p));

    return master.shipments.map(s => {
      const sid = String(s.id || '').toLowerCase();
      const invs = invByShipment.get(sid) || [];
      const trueInvoices = invs.filter(i => !['PackingList', 'SalesContract', 'BillOfLading'].includes(i.type));
      const salesContracts = invs.filter(i => i.type === 'SalesContract');
      const blInvoices = invs.filter(i => i.type === 'BillOfLading');
      const decls = (cdByShipment.get(sid)?.length ? cdByShipment.get(sid) : (s.customsDeclarations || []));
      const lineItems = (s.items && s.items.length > 0) ? s.items : (histByShipment.get(sid) || []);

      const invoiceNumbers = Array.from(new Set([
        ...(s.invoiceNumbers || []),
        ...trueInvoices.map(i => i.invoiceNumber),
        ...salesContracts.map(i => i.invoiceNumber)
      ].filter(Boolean)));

      const declarationNumbers = Array.from(new Set([
        ...(s.declarationNumbers || []),
        ...decls.map(c => c.declarationNumber)
      ].filter(Boolean)));

      const blNumber = s.blNumber || blInvoices[0]?.invoiceNumber || '';
      const containerNumbers = Array.from(new Set([
        ...(s.containerNumbers || []),
        ...(s.containers || []).map(c => c.containerNumber)
      ].filter(Boolean)));

      const itemsNormalized = lineItems.map(it => {
        const pid = String(it.productId || '').toLowerCase();
        const prod = prodById.get(pid);
        const qty = Number(it.quantity || 0);
        const price = Number(it.unitPrice || 0);
        const amount = Number(it.totalValue ?? it.totalAmount ?? (qty * price) ?? 0);
        return {
          productId: it.productId || prod?.id || '',
          sku: it.sku || prod?.sku || '',
          productName: it.productName || prod?.name || '---',
          unit: it.unit || prod?.unit || 'kg',
          quantity: qty,
          netWeight: Number(it.netWeight ?? qty),
          grossWeight: Number(it.grossWeight ?? qty),
          unitPrice: price,
          totalAmount: amount
        };
      });

      const primaryInvoiceAmount = trueInvoices.reduce((sum, i) => sum + Number(i.totalAmount ?? i.totalValue ?? 0), 0);
      const totalQty = Number(s.totalQuantity ?? itemsNormalized.reduce((sum, i) => sum + i.quantity, 0));
      const totalGross = Number(s.totalGrossWeight ?? itemsNormalized.reduce((sum, i) => sum + i.grossWeight, 0));
      const totalVal = Number(s.totalValue ?? (primaryInvoiceAmount || itemsNormalized.reduce((sum, i) => sum + i.totalAmount, 0)));
      const dateStr = normalizeDateKey(s.createdAt) || normalizeDateKey(trueInvoices[0]?.invoiceDate) || normalizeDateKey(s.expectedDate);
      const partnerName = s.type === 'Export' ? (s.customerName || 'Chưa gán khách hàng') : (s.supplierName || 'Chưa gán NCC');
      const partnerId = s.type === 'Export' ? (s.customerId || partnerName) : (s.supplierId || partnerName);

      return {
        id: s.id,
        shipmentCode: s.shipmentCode || '---',
        type: s.type || 'Import',
        status: s.status || 'Draft',
        currency: String(s.currency || 'USD').toUpperCase(),
        date: dateStr,
        expectedDate: normalizeDateKey(s.expectedDate),
        partnerId: String(partnerId),
        partnerName,
        partnerCode: s.type === 'Export' ? (s.customerCode || '') : (s.supplierCode || ''),
        invoiceNumbers,
        trueInvoices,
        declarationNumbers,
        blNumber,
        containerNumbers,
        totalQuantity: totalQty,
        totalGrossWeight: totalGross,
        totalValue: totalVal,
        invoiceValues: trueInvoices.map(i => Number(i.totalAmount ?? i.totalValue ?? 0)).filter(v => v > 0),
        items: itemsNormalized
      };
    });
  };

  const getPartnerOptions = () => {
    const map = new Map();
    master.suppliers.forEach(s => {
      map.set(`Import:${s.companyName}`, { key: s.companyName, name: s.companyName, role: 'NCC', country: s.country || '' });
    });
    master.customers.forEach(c => {
      map.set(`Export:${c.companyName}`, { key: c.companyName, name: c.companyName, role: 'KH', country: c.country || '' });
    });
    master.shipments.forEach(s => {
      const name = s.type === 'Export' ? s.customerName : s.supplierName;
      if (name && !Array.from(map.values()).some(x => x.name === name)) {
        map.set(`${s.type}:${name}`, { key: name, name, role: s.type === 'Export' ? 'KH' : 'NCC', country: '' });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  };

  const getProductOptions = () => {
    const map = new Map();
    master.products.forEach(p => {
      map.set(String(p.id).toLowerCase(), {
        key: String(p.id).toLowerCase(),
        sku: p.sku || '',
        name: p.name || p.nameVi || '',
        origin: p.countryOfOrigin || ''
      });
    });
    master.historyItems.forEach(h => {
      const k = String(h.productId || h.sku || h.productName || '').toLowerCase();
      if (k && !map.has(k)) {
        map.set(k, { key: k, sku: h.sku || '', name: h.productName || k, origin: '' });
      }
    });
    return Array.from(map.values()).sort((a, b) => (a.sku || a.name).localeCompare(b.sku || b.name));
  };

  const numberMatches = (targetVal, exactStr, minStr, maxStr, candidateValues = []) => {
    const values = [targetVal, ...candidateValues].map(v => Number(v)).filter(v => !Number.isNaN(v) && v > 0);
    if (exactStr !== '') {
      const qNum = Number(String(exactStr).replace(/,/g, ''));
      if (!Number.isNaN(qNum)) {
        const tol = Math.max(0.05, Math.abs(qNum) * 0.005); // khớp chính xác hoặc sai số làm tròn 0.5%
        if (!values.some(v => Math.abs(v - qNum) <= tol)) return false;
      }
    }
    if (minStr !== '') {
      const mn = Number(minStr);
      if (!Number.isNaN(mn) && !values.some(v => v >= mn)) return false;
    }
    if (maxStr !== '') {
      const mx = Number(maxStr);
      if (!Number.isNaN(mx) && !values.some(v => v <= mx)) return false;
    }
    return true;
  };

  const applyFilters = () => {
    const enriched = buildEnrichedShipments();
    const selectedPartners = new Set(state.partnerKeys.map(x => x.toLowerCase()));
    const selectedProducts = new Set(state.productKeys.map(x => x.toLowerCase()));
    const kw = state.keyword.trim().toLowerCase();
    const numericKw = kw ? Number(kw.replace(/[$,\s]/g, '')) : NaN;
    const isNumericKw = kw !== '' && !Number.isNaN(numericKw) && /^[0-9.,$\s]+$/.test(kw);

    const matchedShipments = enriched.filter(s => {
      if (state.flowType !== 'ALL' && s.type !== state.flowType) return false;

      if (state.dateFrom && (!s.date || s.date < state.dateFrom)) return false;
      if (state.dateTo && (!s.date || s.date > state.dateTo)) return false;

      if (selectedPartners.size > 0 && !selectedPartners.has(s.partnerName.toLowerCase())) {
        return false;
      }

      if (selectedProducts.size > 0) {
        const hasChosenProd = s.items.some(it =>
          selectedProducts.has(String(it.productId || '').toLowerCase()) ||
          selectedProducts.has(String(it.sku || '').toLowerCase())
        );
        if (!hasChosenProd) return false;
      }

      if (state.exactWeight !== '' || state.minWeight !== '' || state.maxWeight !== '') {
        const itemQtys = s.items.flatMap(i => [i.quantity, i.grossWeight, i.netWeight]);
        if (!numberMatches(s.totalQuantity, state.exactWeight, state.minWeight, state.maxWeight, [s.totalGrossWeight, ...itemQtys])) {
          return false;
        }
      }

      if (state.exactAmount !== '' || state.minAmount !== '' || state.maxAmount !== '') {
        const itemAmts = s.items.map(i => i.totalAmount);
        if (!numberMatches(s.totalValue, state.exactAmount, state.minAmount, state.maxAmount, [...s.invoiceValues, ...itemAmts])) {
          return false;
        }
      }

      if (kw) {
        const haystack = [
          s.shipmentCode,
          s.partnerName,
          s.partnerCode,
          s.blNumber,
          ...s.invoiceNumbers,
          ...s.declarationNumbers,
          ...s.containerNumbers,
          ...s.items.flatMap(i => [i.sku, i.productName])
        ].filter(Boolean).join(' ').toLowerCase();

        let textMatched = haystack.includes(kw);
        if (!textMatched && isNumericKw) {
          const allNums = [
            s.totalQuantity,
            s.totalGrossWeight,
            s.totalValue,
            ...s.invoiceValues,
            ...s.items.flatMap(i => [i.quantity, i.totalAmount, i.unitPrice])
          ].map(n => Number(n || 0));
          const tol = Math.max(0.05, Math.abs(numericKw) * 0.005);
          textMatched = allNums.some(v => v > 0 && Math.abs(v - numericKw) <= tol);
        }
        if (!textMatched) return false;
      }

      return true;
    });

    // Flattened line items matching product & numeric filters
    const matchedLines = [];
    matchedShipments.forEach(s => {
      s.items.forEach(it => {
        if (selectedProducts.size > 0) {
          const ok = selectedProducts.has(String(it.productId || '').toLowerCase()) ||
            selectedProducts.has(String(it.sku || '').toLowerCase());
          if (!ok) return;
        }
        if (state.exactWeight !== '' || state.minWeight !== '' || state.maxWeight !== '') {
          // If shipment matched via total weight, keep all lines if line itself doesn't match OR keep matching lines if line filter used
          const lineMatchesW = numberMatches(it.quantity, state.exactWeight, state.minWeight, state.maxWeight, [it.grossWeight, it.netWeight]);
          const shpMatchesW = numberMatches(s.totalQuantity, state.exactWeight, state.minWeight, state.maxWeight, [s.totalGrossWeight]);
          if (!lineMatchesW && !shpMatchesW) return;
        }
        matchedLines.push({
          shipmentId: s.id,
          shipmentCode: s.shipmentCode,
          type: s.type,
          status: s.status,
          date: s.date,
          partnerName: s.partnerName,
          invoiceNumbers: s.invoiceNumbers,
          declarationNumbers: s.declarationNumbers,
          currency: s.currency,
          ...it
        });
      });
    });

    return { matchedShipments, matchedLines };
  };

  const renderShell = () => {
    const partnerOpts = getPartnerOptions();
    const productOpts = getProductOptions();

    container.innerHTML = `
      <div class="reports-page">
        <!-- 1. Enterprise Header -->
        <div class="reports-header ux-anim" style="--stagger:0;">
          <div class="reports-header-title">
            <h1 class="reports-title">
              <span>Tra Cứu Chứng Từ &amp; Lịch Sử Xuất Nhập Khẩu</span>
            </h1>
          </div>
          <div class="reports-actions">
            <div class="ux-segmented">
              <button type="button" class="ux-seg-btn ${state.flowType === 'ALL' ? 'active' : ''}" data-flow="ALL">Tất cả</button>
              <button type="button" class="ux-seg-btn ${state.flowType === 'Import' ? 'active' : ''}" data-flow="Import">Nhập khẩu</button>
              <button type="button" class="ux-seg-btn ${state.flowType === 'Export' ? 'active' : ''}" data-flow="Export">Xuất khẩu</button>
            </div>
            <button type="button" class="ux-btn" id="srchRefreshBtn">${ICONS.refresh} Nạp lại</button>
            <button type="button" class="ux-btn ux-btn-primary" id="srchExportExcelBtn">${ICONS.excel} Xuất Excel</button>
          </div>
        </div>

        <!-- 2. Hairline KPI Scorecard Strip -->
        <div class="reports-kpi-grid ux-anim" id="srchKpiGrid" style="--stagger:1;"></div>

        <!-- 3. Unified Carbon Workspace (Filter Toolbar + Tabs + DataTable) -->
        <div class="ent-workspace ux-anim" style="--stagger:2;">
          <div class="reports-filter-card">
            <div class="ux-filter-grid">
              <div class="ux-filter-cell">
                <div class="filter-item-search">
                  <span class="input-prefix">${ICONS.search}</span>
                  <input type="text" id="srchKeywordInput" class="filter-control-compact" value="${esc(state.keyword)}"
                    placeholder="Số Invoice, Tờ khai HQ, mã lô, B/L, mã sợi, kg hoặc số tiền...">
                  <button type="button" class="ux-clear-kw" id="srchClearKwBtn" style="display:${state.keyword ? 'inline-flex' : 'none'};" title="Xóa từ khóa">&times;</button>
                </div>
              </div>

              <div class="ux-filter-cell">
                <div class="supplier-dropdown-wrapper" id="srchPartnerWrap">
                  <div class="supplier-dropdown-trigger" id="srchPartnerTrigger">
                    <span class="supplier-trigger-text" id="srchPartnerTriggerText">Tất cả NCC / Khách hàng</span>
                    <span id="srchPartnerBadge"></span>
                    <span>${ICONS.chevron}</span>
                  </div>
                  <div class="supplier-dropdown-menu" id="srchPartnerMenu">
                    <div class="supplier-search-box">
                      <input type="text" id="srchPartnerSearch" class="supplier-search-input" placeholder="Lọc tên NCC / Khách hàng...">
                    </div>
                    <div class="supplier-quick-actions">
                      <a href="#" class="supplier-quick-link" id="srchPartnerSelectAll">Chọn tất cả</a>
                      <a href="#" class="supplier-quick-link" id="srchPartnerClearAll" style="color:var(--cds-red);">Bỏ chọn</a>
                    </div>
                    <div class="supplier-list-container" id="srchPartnerList">
                      ${partnerOpts.map(p => `
                        <label class="supplier-item-label">
                          <input type="checkbox" class="srch-partner-cb" value="${esc(p.key)}" ${state.partnerKeys.includes(p.key) ? 'checked' : ''}>
                          <span class="supplier-item-name">${esc(p.name)}</span>
                          <span class="supplier-item-country">${esc(p.role)}${p.country ? ' · ' + esc(p.country) : ''}</span>
                        </label>
                      `).join('')}
                    </div>
                  </div>
                </div>
              </div>

              <div class="ux-filter-cell">
                <div class="supplier-dropdown-wrapper" id="srchProductWrap">
                  <div class="supplier-dropdown-trigger" id="srchProductTrigger">
                    <span class="supplier-trigger-text" id="srchProductTriggerText">Tất cả mặt hàng</span>
                    <span id="srchProductBadge"></span>
                    <span>${ICONS.chevron}</span>
                  </div>
                  <div class="supplier-dropdown-menu" id="srchProductMenu">
                    <div class="supplier-search-box">
                      <input type="text" id="srchProductSearch" class="supplier-search-input" placeholder="Lọc mã SKU hoặc tên sợi...">
                    </div>
                    <div class="supplier-quick-actions">
                      <a href="#" class="supplier-quick-link" id="srchProductSelectAll">Chọn tất cả</a>
                      <a href="#" class="supplier-quick-link" id="srchProductClearAll" style="color:var(--cds-red);">Bỏ chọn</a>
                    </div>
                    <div class="supplier-list-container" id="srchProductList">
                      ${productOpts.map(p => `
                        <label class="supplier-item-label">
                          <input type="checkbox" class="srch-product-cb" value="${esc(p.key)}" ${state.productKeys.includes(p.key) ? 'checked' : ''}>
                          <span class="supplier-item-name"><strong>${esc(p.sku)}</strong> ${p.name ? '- ' + esc(p.name) : ''}</span>
                          ${p.origin ? `<span class="supplier-item-country">${esc(p.origin)}</span>` : ''}
                        </label>
                      `).join('')}
                    </div>
                  </div>
                </div>
              </div>

              <div class="ux-filter-cell">
                <select id="srchDatePreset" class="filter-control-compact" style="min-width:136px; flex:1;">
                  <option value="all" ${state.datePreset === 'all' ? 'selected' : ''}>Mọi thời gian</option>
                  <option value="thisMonth" ${state.datePreset === 'thisMonth' ? 'selected' : ''}>Tháng này</option>
                  <option value="lastMonth" ${state.datePreset === 'lastMonth' ? 'selected' : ''}>Tháng trước</option>
                  <option value="thisQuarter" ${state.datePreset === 'thisQuarter' ? 'selected' : ''}>Quý này</option>
                  <option value="thisYear" ${state.datePreset === 'thisYear' ? 'selected' : ''}>Năm nay</option>
                  <option value="custom" ${state.datePreset === 'custom' ? 'selected' : ''}>Tùy chọn...</option>
                </select>
                <input type="month" id="srchMonthInput" class="filter-control-compact" style="width:130px; flex-shrink:0;" value="${esc(state.monthPicker)}" title="Chọn theo tháng">
              </div>

              <div class="ux-filter-cell" style="justify-content:flex-end;">
                <button type="button" class="ux-btn ${state.showAdvanced ? 'is-active' : ''}" id="srchToggleAdvBtn" title="Lọc theo Số KG, Số tiền, Khoảng ngày">
                  ${ICONS.filter} <span>KG / Tiền / Ngày</span>
                </button>
                <button type="button" class="btn-reset-filters" id="srchResetBtn" title="Đặt lại bộ lọc">
                  ${ICONS.reset}
                </button>
              </div>
            </div>

            <div class="filter-secondary-row" id="srchAdvRow" style="display:${state.showAdvanced ? 'flex' : 'none'};">
              <div class="filter-inline-group">
                <span class="inline-label">Khoảng ngày</span>
                <input type="date" id="srchDateFrom" class="filter-control-compact date-input" value="${esc(state.dateFrom)}">
                <span class="range-dash">→</span>
                <input type="date" id="srchDateTo" class="filter-control-compact date-input" value="${esc(state.dateTo)}">
              </div>

              <div class="filter-inline-group">
                <span class="inline-label">Số KG chính xác</span>
                <input type="number" step="0.01" id="srchExactWeight" class="filter-control-compact num-input" style="width:92px;" placeholder="23566.6" value="${esc(state.exactWeight)}">
                <span class="inline-label">hoặc</span>
                <input type="number" step="0.01" id="srchMinWeight" class="filter-control-compact num-input" placeholder="Từ kg" value="${esc(state.minWeight)}">
                <span class="range-dash">-</span>
                <input type="number" step="0.01" id="srchMaxWeight" class="filter-control-compact num-input" placeholder="Đến kg" value="${esc(state.maxWeight)}">
              </div>

              <div class="filter-inline-group">
                <span class="inline-label">Số tiền chính xác</span>
                <input type="number" step="0.01" id="srchExactAmount" class="filter-control-compact num-input" style="width:96px;" placeholder="52413.9" value="${esc(state.exactAmount)}">
                <span class="inline-label">hoặc</span>
                <input type="number" step="0.01" id="srchMinAmount" class="filter-control-compact num-input" placeholder="Từ" value="${esc(state.minAmount)}">
                <span class="range-dash">-</span>
                <input type="number" step="0.01" id="srchMaxAmount" class="filter-control-compact num-input" placeholder="Đến" value="${esc(state.maxAmount)}">
              </div>
            </div>
          </div>

          <!-- Underline Tabs -->
          <div class="reports-tabs-bar">
            <div class="reports-tabs">
              <button type="button" class="report-tab-btn ${state.activeTab === 'shipments' ? 'active' : ''}" data-srch-tab="shipments">
                <span>Chứng Từ &amp; Lô Hàng</span>
                <span class="report-tab-count" id="srchCountShipments">0</span>
              </button>
              <button type="button" class="report-tab-btn ${state.activeTab === 'products' ? 'active' : ''}" data-srch-tab="products">
                <span>Mặt Hàng &amp; Lịch Sử</span>
                <span class="report-tab-count" id="srchCountProducts">0</span>
              </button>
              <button type="button" class="report-tab-btn ${state.activeTab === 'partners' ? 'active' : ''}" data-srch-tab="partners">
                <span>Theo NCC / Khách Hàng</span>
                <span class="report-tab-count" id="srchCountPartners">0</span>
              </button>
            </div>
            <div class="reports-tab-meta" id="srchMetaText"></div>
          </div>

          <!-- Attached DataTable -->
          <div class="reports-table-card">
            <div class="table-responsive" id="srchResultsContainer"></div>
            <div id="srchPaginationBar"></div>
          </div>
        </div>
      </div>
    `;

    bindEvents();
    renderResults();
  };

  const updateMultiTriggerLabels = () => {
    const pText = document.getElementById('srchPartnerTriggerText');
    const pBadge = document.getElementById('srchPartnerBadge');
    if (pText) {
      if (state.partnerKeys.length === 0) {
        pText.textContent = 'Tất cả NCC / Khách hàng';
        if (pBadge) pBadge.innerHTML = '';
      } else if (state.partnerKeys.length === 1) {
        pText.textContent = state.partnerKeys[0];
        if (pBadge) pBadge.innerHTML = `<span class="supplier-trigger-badge">1</span>`;
      } else {
        pText.textContent = `Đã chọn ${state.partnerKeys.length} đối tác`;
        if (pBadge) pBadge.innerHTML = `<span class="supplier-trigger-badge">${state.partnerKeys.length}</span>`;
      }
    }

    const prText = document.getElementById('srchProductTriggerText');
    const prBadge = document.getElementById('srchProductBadge');
    const productOpts = getProductOptions();
    if (prText) {
      if (state.productKeys.length === 0) {
        prText.textContent = 'Chọn 1 hoặc nhiều mặt hàng';
        if (prBadge) prBadge.innerHTML = '';
      } else if (state.productKeys.length === 1) {
        const found = productOpts.find(x => x.key === state.productKeys[0]);
        prText.textContent = found ? `${found.sku} - ${found.name}` : state.productKeys[0];
        if (prBadge) prBadge.innerHTML = `<span class="supplier-trigger-badge">1</span>`;
      } else {
        prText.textContent = `Đã chọn ${state.productKeys.length} mặt hàng`;
        if (prBadge) prBadge.innerHTML = `<span class="supplier-trigger-badge">${state.productKeys.length}</span>`;
      }
    }
  };

  const renderResults = () => {
    updateMultiTriggerLabels();
    const { matchedShipments, matchedLines } = applyFilters();

    const impShipments = matchedShipments.filter(s => s.type === 'Import');
    const expShipments = matchedShipments.filter(s => s.type === 'Export');

    const totalQtyKg = state.productKeys.length > 0
      ? matchedLines.reduce((sum, l) => sum + Number(l.quantity || 0), 0)
      : matchedShipments.reduce((sum, s) => sum + Number(s.totalQuantity || 0), 0);

    const usdSource = state.productKeys.length > 0
      ? matchedLines.filter(x => x.currency === 'USD')
      : matchedShipments.filter(x => x.currency === 'USD');
    const vndSource = state.productKeys.length > 0
      ? matchedLines.filter(x => x.currency !== 'USD')
      : matchedShipments.filter(x => x.currency !== 'USD');

    const totalUsd = usdSource.reduce((sum, x) => sum + Number(x.totalAmount ?? x.totalValue ?? 0), 0);
    const totalVnd = vndSource.reduce((sum, x) => sum + Number(x.totalAmount ?? x.totalValue ?? 0), 0);
    const distinctInvoices = new Set(matchedShipments.flatMap(s => s.invoiceNumbers)).size;
    const distinctDecls = new Set(matchedShipments.flatMap(s => s.declarationNumbers)).size;

    const kpiGrid = document.getElementById('srchKpiGrid');
    if (kpiGrid) {
      kpiGrid.innerHTML = `
        <div class="kpi-card kpi-blue">
          <div class="kpi-icon">${ICONS.ship}</div>
          <div class="kpi-body">
            <div class="kpi-label">Số Lô Hàng Khớp</div>
            <div class="kpi-value">${matchedShipments.length} lô</div>
            <div class="kpi-sub">${impShipments.length} nhập khẩu · ${expShipments.length} xuất khẩu</div>
          </div>
        </div>
        <div class="kpi-card kpi-orange">
          <div class="kpi-icon">${ICONS.box}</div>
          <div class="kpi-body">
            <div class="kpi-label">Tổng Sản Lượng${state.productKeys.length ? ' (Đã chọn)' : ''}</div>
            <div class="kpi-value">${totalQtyKg.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} kg</div>
            <div class="kpi-sub">≈ ${(totalQtyKg / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tấn · ${matchedLines.length} dòng hàng</div>
          </div>
        </div>
        <div class="kpi-card kpi-green">
          <div class="kpi-icon">${ICONS.dollar}</div>
          <div class="kpi-body">
            <div class="kpi-label">Tổng Giá Trị (USD)</div>
            <div class="kpi-value">$${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <div class="kpi-sub">${usdSource.length} giao dịch ngoại tệ USD</div>
          </div>
        </div>
        <div class="kpi-card kpi-indigo">
          <div class="kpi-icon">${ICONS.doc}</div>
          <div class="kpi-body">
            <div class="kpi-label">Tiền VNĐ &amp; Chứng Từ</div>
            <div class="kpi-value">${Math.round(totalVnd).toLocaleString('vi-VN')} ₫</div>
            <div class="kpi-sub">${distinctInvoices} Invoice · ${distinctDecls} Tờ khai HQ</div>
          </div>
        </div>
      `;
    }

    // Aggregate Product groups
    const prodGroupMap = new Map();
    matchedLines.forEach(line => {
      const k = `${line.sku || line.productName}`.toLowerCase();
      if (!prodGroupMap.has(k)) {
        prodGroupMap.set(k, {
          key: k,
          sku: line.sku || '---',
          productName: line.productName || '---',
          unit: line.unit || 'kg',
          impShipments: new Set(),
          expShipments: new Set(),
          impQty: 0,
          expQty: 0,
          impUsd: 0,
          expUsd: 0,
          impVnd: 0,
          expVnd: 0,
          lines: []
        });
      }
      const g = prodGroupMap.get(k);
      g.lines.push(line);
      if (line.type === 'Export') {
        g.expShipments.add(line.shipmentId);
        g.expQty += Number(line.quantity || 0);
        if (line.currency === 'USD') g.expUsd += Number(line.totalAmount || 0);
        else g.expVnd += Number(line.totalAmount || 0);
      } else {
        g.impShipments.add(line.shipmentId);
        g.impQty += Number(line.quantity || 0);
        if (line.currency === 'USD') g.impUsd += Number(line.totalAmount || 0);
        else g.impVnd += Number(line.totalAmount || 0);
      }
    });
    const prodGroups = Array.from(prodGroupMap.values()).sort((a, b) => (b.impQty + b.expQty) - (a.impQty + a.expQty));

    // Aggregate Partner groups
    const partnerGroupMap = new Map();
    matchedShipments.forEach(s => {
      const k = `${s.partnerName}`.toLowerCase();
      if (!partnerGroupMap.has(k)) {
        partnerGroupMap.set(k, {
          key: k,
          partnerName: s.partnerName,
          impShipments: [],
          expShipments: [],
          allShipments: [],
          totalQty: 0,
          impUsd: 0,
          expUsd: 0,
          impVnd: 0,
          expVnd: 0,
          productsSummary: new Map()
        });
      }
      const g = partnerGroupMap.get(k);
      g.allShipments.push(s);
      g.totalQty += Number(s.totalQuantity || 0);
      if (s.type === 'Export') {
        g.expShipments.push(s);
        if (s.currency === 'USD') g.expUsd += Number(s.totalValue || 0);
        else g.expVnd += Number(s.totalValue || 0);
      } else {
        g.impShipments.push(s);
        if (s.currency === 'USD') g.impUsd += Number(s.totalValue || 0);
        else g.impVnd += Number(s.totalValue || 0);
      }
      s.items.forEach(it => {
        if (state.productKeys.length > 0) {
          const selSet = new Set(state.productKeys);
          if (!selSet.has(String(it.productId || '').toLowerCase()) && !selSet.has(String(it.sku || '').toLowerCase())) return;
        }
        const pk = `${it.sku || it.productName}`;
        const prev = g.productsSummary.get(pk) || { sku: it.sku, name: it.productName, qty: 0, amt: 0, currency: s.currency };
        prev.qty += Number(it.quantity || 0);
        prev.amt += Number(it.totalAmount || 0);
        g.productsSummary.set(pk, prev);
      });
    });
    const partnerGroups = Array.from(partnerGroupMap.values()).sort((a, b) => (b.impUsd + b.expUsd) - (a.impUsd + a.expUsd));

    document.getElementById('srchCountShipments').textContent = matchedShipments.length;
    document.getElementById('srchCountProducts').textContent = prodGroups.length;
    document.getElementById('srchCountPartners').textContent = partnerGroups.length;
    document.getElementById('srchMetaText').textContent = `${matchedShipments.length} lô hàng · ${prodGroups.length} mặt hàng · ${partnerGroups.length} đối tác`;

    const resEl = document.getElementById('srchResultsContainer');
    if (!resEl) return;

    let currentTotal = 0;
    let currentLabel = 'bản ghi';

    if (state.activeTab === 'shipments') {
      currentTotal = matchedShipments.length;
      currentLabel = 'lô hàng';
      const sliced = sliceMisaPage(matchedShipments, state.page, state.pageSize);
      state.page = sliced.page;
      if (matchedShipments.length === 0) {
        resEl.innerHTML = `<div style="padding:46px 20px; text-align:center; color:#64748b;">Không tìm thấy lô hàng, invoice hoặc tờ khai nào khớp với điều kiện tìm kiếm.</div>`;
      } else {
        resEl.innerHTML = `
          <table class="misa-report-table">
            <thead>
              <tr>
                <th style="width:42px; text-align:center;">STT</th>
                <th>Mã Lô Hàng</th>
                <th>Ngày</th>
                <th>Loại Hình</th>
                <th>Nhà Cung Cấp / Khách Hàng</th>
                <th>Số Invoice / Hóa Đơn</th>
                <th>Số Tờ Khai HQ</th>
                <th>Mặt Hàng Trong Lô</th>
                <th class="align-right">Sản Lượng (KG)</th>
                <th class="align-right">Trị Giá Invoice / Lô</th>
                <th class="align-center">Trạng Thái</th>
                <th class="align-center">Chi Tiết</th>
              </tr>
            </thead>
            <tbody>
              ${sliced.pageItems.map((s, idx) => {
                const itemsDesc = s.items.length
                  ? s.items.map(it => `${it.sku || it.productName} (${Number(it.quantity || 0).toLocaleString('vi-VN')} ${it.unit})`).join(', ')
                  : '---';
                const invDisplay = s.invoiceNumbers.length ? s.invoiceNumbers.join(', ') : '---';
                const cdDisplay = s.declarationNumbers.length ? s.declarationNumbers.join(', ') : '---';
                return `
                  <tr class="srch-clickable-row" data-shipment-id="${esc(s.id)}" style="cursor:pointer;">
                    <td style="text-align:center; color:#94a3b8;">${(state.page - 1) * state.pageSize + idx + 1}</td>
                    <td><a href="/shipment-detail?id=${esc(s.id)}" class="badge-code" onclick="event.preventDefault(); event.stopPropagation(); window.appNavigateTo('shipment-detail', '${esc(s.id)}')">${esc(s.shipmentCode)}</a></td>
                    <td style="white-space:nowrap;">${fmtDate(s.date)}</td>
                    <td><span class="badge-status ${s.type === 'Export' ? 'status-usd' : 'status-completed'}">${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'}</span></td>
                    <td><strong>${esc(s.partnerName)}</strong></td>
                    <td style="font-family:monospace; color:#0266b3; font-weight:600;">${esc(invDisplay)}</td>
                    <td style="font-family:monospace; color:#b45309; font-weight:600;">${esc(cdDisplay)}</td>
                    <td style="max-width:260px;" title="${esc(itemsDesc)}">${esc(itemsDesc)}</td>
                    <td class="align-right num-val qty">${s.totalQuantity.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} kg</td>
                    <td class="align-right num-val ${s.currency === 'USD' ? 'money-usd' : 'money-vnd'}" style="font-weight:700;">${fmtMoney(s.totalValue, s.currency)}</td>
                    <td class="align-center"><span class="badge-status status-draft">${esc(STATUS_VI[s.status] || s.status)}</span></td>
                    <td class="align-center">
                      <button type="button" class="ux-btn ux-btn-sm ux-btn-ghost" onclick="event.stopPropagation(); window.appNavigateTo('shipment-detail', '${esc(s.id)}')">Mở lô →</button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        `;
      }
    } else if (state.activeTab === 'products') {
      currentTotal = prodGroups.length;
      currentLabel = 'mặt hàng';
      const sliced = sliceMisaPage(prodGroups, state.page, state.pageSize);
      state.page = sliced.page;
      if (prodGroups.length === 0) {
        resEl.innerHTML = `<div style="padding:46px 20px; text-align:center; color:#64748b;">Không có dữ liệu mặt hàng khớp điều kiện lọc.</div>`;
      } else {
        resEl.innerHTML = `
          <table class="misa-report-table">
            <thead>
              <tr>
                <th style="width:40px;"></th>
                <th style="width:42px; text-align:center;">STT</th>
                <th>Mã SKU</th>
                <th>Tên Mặt Hàng</th>
                <th class="align-right">Lô Nhập</th>
                <th class="align-right">SL Nhập (KG)</th>
                <th class="align-right">Lô Xuất</th>
                <th class="align-right">SL Xuất (KG)</th>
                <th class="align-right">Giá Trị Nhập</th>
                <th class="align-right">Giá Trị Xuất</th>
              </tr>
            </thead>
            <tbody>
              ${sliced.pageItems.map((g, idx) => {
                const isOpen = state.expandedProductKeys.has(g.key) || sliced.pageItems.length <= 3;
                return `
                  <tr class="group-parent-row srch-prod-row" data-key="${esc(g.key)}">
                    <td style="text-align:center;"><span class="expand-chevron ${isOpen ? 'rotated' : ''}">${ICONS.arrowRight}</span></td>
                    <td style="text-align:center; color:var(--cds-text-muted);">${(state.page - 1) * state.pageSize + idx + 1}</td>
                    <td><span class="badge-code">${esc(g.sku)}</span></td>
                    <td><strong style="font-weight:600;">${esc(g.productName)}</strong></td>
                    <td class="align-right num-val ${g.impShipments.size === 0 ? 'num-muted' : ''}">${g.impShipments.size}</td>
                    <td class="align-right num-val qty ${g.impQty === 0 ? 'num-muted' : ''}">${g.impQty.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}</td>
                    <td class="align-right num-val ${g.expShipments.size === 0 ? 'num-muted' : ''}">${g.expShipments.size}</td>
                    <td class="align-right num-val qty ${g.expQty === 0 ? 'num-muted' : ''}">${g.expQty.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}</td>
                    <td class="align-right num-val money-usd">
                      ${g.impUsd > 0 ? fmtMoney(g.impUsd, 'USD') : ''}${g.impVnd > 0 ? (g.impUsd > 0 ? ' / ' : '') + fmtMoney(g.impVnd, 'VND') : (g.impUsd === 0 ? '<span class="num-muted">—</span>' : '')}
                    </td>
                    <td class="align-right num-val money-usd">
                      ${g.expUsd > 0 ? fmtMoney(g.expUsd, 'USD') : ''}${g.expVnd > 0 ? (g.expUsd > 0 ? ' / ' : '') + fmtMoney(g.expVnd, 'VND') : (g.expUsd === 0 ? '<span class="num-muted">—</span>' : '')}
                    </td>
                  </tr>
                  <tr class="nested-detail-row" style="display:${isOpen ? 'table-row' : 'none'};">
                    <td colspan="10">
                      <div class="ux-nested-wrap">
                        <table class="nested-table">
                          <thead>
                            <tr>
                              <th>Ngày</th>
                              <th>Mã Lô Hàng</th>
                              <th>Loại Hình</th>
                              <th>Đối Tác</th>
                              <th>Số Invoice</th>
                              <th>Tờ Khai HQ</th>
                              <th style="text-align:right;">Số Lượng (KG)</th>
                              <th style="text-align:right;">Đơn Giá</th>
                              <th style="text-align:right;">Thành Tiền</th>
                              <th style="text-align:center;">Xem Lô</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${g.lines.map(l => `
                              <tr class="srch-clickable-row" data-shipment-id="${esc(l.shipmentId)}" style="cursor:pointer;">
                                <td>${fmtDate(l.date)}</td>
                                <td><a href="/shipment-detail?id=${esc(l.shipmentId)}" class="badge-code" onclick="event.preventDefault(); event.stopPropagation(); window.appNavigateTo('shipment-detail', '${esc(l.shipmentId)}')">${esc(l.shipmentCode)}</a></td>
                                <td>${l.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'}</td>
                                <td><strong>${esc(l.partnerName)}</strong></td>
                                <td style="font-family:monospace;">${esc((l.invoiceNumbers || []).join(', ') || '---')}</td>
                                <td style="font-family:monospace;">${esc((l.declarationNumbers || []).join(', ') || '---')}</td>
                                <td style="text-align:right; font-weight:700;">${Number(l.quantity || 0).toLocaleString('vi-VN')} ${esc(l.unit)}</td>
                                <td style="text-align:right;">${fmtMoney(l.unitPrice, l.currency)}</td>
                                <td style="text-align:right; font-weight:700;">${fmtMoney(l.totalAmount, l.currency)}</td>
                                <td style="text-align:center;"><button type="button" class="ux-btn ux-btn-sm ux-btn-ghost" onclick="event.stopPropagation(); window.appNavigateTo('shipment-detail', '${esc(l.shipmentId)}')">Chi tiết →</button></td>
                              </tr>
                            `).join('')}
                          </tbody>
                        </table>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        `;
      }
    } else {
      currentTotal = partnerGroups.length;
      currentLabel = 'đối tác';
      const sliced = sliceMisaPage(partnerGroups, state.page, state.pageSize);
      state.page = sliced.page;
      if (partnerGroups.length === 0) {
        resEl.innerHTML = `<div style="padding:46px 20px; text-align:center; color:#64748b;">Không có đối tác nào khớp điều kiện lọc.</div>`;
      } else {
        resEl.innerHTML = `
          <table class="misa-report-table">
            <thead>
              <tr>
                <th style="width:40px;"></th>
                <th style="width:42px; text-align:center;">STT</th>
                <th>Nhà Cung Cấp / Khách Hàng</th>
                <th class="align-right">Lô Nhập</th>
                <th class="align-right">Lô Xuất</th>
                <th class="align-right">Tổng SL (KG)</th>
                <th>Các Mặt Hàng Đã Giao Dịch</th>
                <th class="align-right">Tổng Giá Trị Nhập</th>
                <th class="align-right">Tổng Giá Trị Xuất</th>
              </tr>
            </thead>
            <tbody>
              ${sliced.pageItems.map((g, idx) => {
                const isOpen = state.expandedPartnerKeys.has(g.key) || sliced.pageItems.length <= 2;
                const prodBadges = Array.from(g.productsSummary.values()).map(p =>
                  `<span class="badge-status status-draft" style="margin:1px 3px 1px 0;"><strong>${esc(p.sku || p.name)}</strong>: ${p.qty.toLocaleString('vi-VN')} kg</span>`
                ).join('');
                return `
                  <tr class="group-parent-row srch-partner-row" data-key="${esc(g.key)}">
                    <td style="text-align:center;"><span class="expand-chevron ${isOpen ? 'rotated' : ''}">${ICONS.arrowRight}</span></td>
                    <td style="text-align:center; color:var(--cds-text-muted);">${(state.page - 1) * state.pageSize + idx + 1}</td>
                    <td><strong style="font-weight:600; color:var(--cds-text-primary);">${esc(g.partnerName)}</strong></td>
                    <td class="align-right num-val ${g.impShipments.length === 0 ? 'num-muted' : ''}">${g.impShipments.length}</td>
                    <td class="align-right num-val ${g.expShipments.length === 0 ? 'num-muted' : ''}">${g.expShipments.length}</td>
                    <td class="align-right num-val qty">${g.totalQty.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}</td>
                    <td style="max-width:300px;">${prodBadges || '---'}</td>
                    <td class="align-right num-val money-usd">${g.impUsd > 0 ? fmtMoney(g.impUsd, 'USD') : ''}${g.impVnd > 0 ? (g.impUsd > 0 ? ' / ' : '') + fmtMoney(g.impVnd, 'VND') : (g.impUsd === 0 ? '<span class="num-muted">—</span>' : '')}</td>
                    <td class="align-right num-val money-usd">${g.expUsd > 0 ? fmtMoney(g.expUsd, 'USD') : ''}${g.expVnd > 0 ? (g.expUsd > 0 ? ' / ' : '') + fmtMoney(g.expVnd, 'VND') : (g.expUsd === 0 ? '<span class="num-muted">—</span>' : '')}</td>
                  </tr>
                  <tr class="nested-detail-row" style="display:${isOpen ? 'table-row' : 'none'};">
                    <td colspan="9">
                      <div class="ux-nested-wrap">
                        <table class="nested-table">
                          <thead>
                            <tr>
                              <th>Ngày</th>
                              <th>Mã Lô Hàng</th>
                              <th>Loại Hình</th>
                              <th>Số Invoice</th>
                              <th>Số Tờ Khai HQ</th>
                              <th>Mặt Hàng &amp; SL</th>
                              <th style="text-align:right;">Tổng KG</th>
                              <th style="text-align:right;">Giá Trị Lô</th>
                              <th style="text-align:center;">Chi Tiết</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${g.allShipments.map(s => `
                              <tr class="srch-clickable-row" data-shipment-id="${esc(s.id)}" style="cursor:pointer;">
                                <td>${fmtDate(s.date)}</td>
                                <td><a href="/shipment-detail?id=${esc(s.id)}" class="badge-code" onclick="event.preventDefault(); event.stopPropagation(); window.appNavigateTo('shipment-detail', '${esc(s.id)}')">${esc(s.shipmentCode)}</a></td>
                                <td>${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'}</td>
                                <td style="font-family:monospace;">${esc(s.invoiceNumbers.join(', ') || '---')}</td>
                                <td style="font-family:monospace;">${esc(s.declarationNumbers.join(', ') || '---')}</td>
                                <td>${esc(s.items.map(it => `${it.sku || it.productName} (${it.quantity.toLocaleString('vi-VN')} ${it.unit})`).join(', ') || '---')}</td>
                                <td style="text-align:right; font-weight:700;">${s.totalQuantity.toLocaleString('vi-VN')} kg</td>
                                <td style="text-align:right; font-weight:700;">${fmtMoney(s.totalValue, s.currency)}</td>
                                <td style="text-align:center;"><button type="button" class="ux-btn ux-btn-sm ux-btn-ghost" onclick="event.stopPropagation(); window.appNavigateTo('shipment-detail', '${esc(s.id)}')">Mở lô →</button></td>
                              </tr>
                            `).join('')}
                          </tbody>
                        </table>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        `;
      }
    }

    renderMisaPagination('srchPaginationBar', {
      total: currentTotal,
      page: state.page,
      pageSize: state.pageSize,
      storageKey: 'xnk_search_page_size',
      label: currentLabel,
      scrollTarget: '#srchResultsContainer',
      onPageChange: (p) => { state.page = p; renderResults(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderResults(); }
    });

    resEl.querySelectorAll('.srch-clickable-row').forEach(tr => {
      tr.addEventListener('click', () => {
        const sid = tr.getAttribute('data-shipment-id');
        if (sid) window.appNavigateTo('shipment-detail', sid);
      });
    });

    resEl.querySelectorAll('.srch-prod-row').forEach(tr => {
      tr.addEventListener('click', () => {
        const key = tr.getAttribute('data-key');
        const next = tr.nextElementSibling;
        const chev = tr.querySelector('.expand-chevron');
        const hidden = next && next.style.display === 'none';
        if (next) next.style.display = hidden ? 'table-row' : 'none';
        if (chev) chev.classList.toggle('rotated', hidden);
        if (hidden) state.expandedProductKeys.add(key);
        else state.expandedProductKeys.delete(key);
      });
    });

    resEl.querySelectorAll('.srch-partner-row').forEach(tr => {
      tr.addEventListener('click', () => {
        const key = tr.getAttribute('data-key');
        const next = tr.nextElementSibling;
        const chev = tr.querySelector('.expand-chevron');
        const hidden = next && next.style.display === 'none';
        if (next) next.style.display = hidden ? 'table-row' : 'none';
        if (chev) chev.classList.toggle('rotated', hidden);
        if (hidden) state.expandedPartnerKeys.add(key);
        else state.expandedPartnerKeys.delete(key);
      });
    });
  };

  const wireMultiDropdown = (triggerId, menuId, searchId, listId, cbCls, selectAllId, clearAllId, stateArrKey) => {
    const trigger = document.getElementById(triggerId);
    const menu = document.getElementById(menuId);
    trigger?.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('.supplier-dropdown-menu.show').forEach(m => {
        if (m !== menu) m.classList.remove('show');
      });
      menu?.classList.toggle('show');
    });
    menu?.addEventListener('click', (e) => e.stopPropagation());

    document.getElementById(searchId)?.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase().trim();
      document.querySelectorAll(`#${listId} .supplier-item-label`).forEach(lbl => {
        lbl.style.display = (lbl.textContent || '').toLowerCase().includes(q) ? 'flex' : 'none';
      });
    });

    const sync = () => {
      state[stateArrKey] = Array.from(document.querySelectorAll(`#${listId} .${cbCls}:checked`)).map(c => c.value);
      state.page = 1;
      renderResults();
    };
    document.querySelectorAll(`#${listId} .${cbCls}`).forEach(cb => cb.addEventListener('change', sync));
    document.getElementById(selectAllId)?.addEventListener('click', (e) => {
      e.preventDefault();
      document.querySelectorAll(`#${listId} .${cbCls}`).forEach(c => { c.checked = true; });
      sync();
    });
    document.getElementById(clearAllId)?.addEventListener('click', (e) => {
      e.preventDefault();
      document.querySelectorAll(`#${listId} .${cbCls}`).forEach(c => { c.checked = false; });
      sync();
    });
  };

  const bindEvents = () => {
    document.addEventListener('click', () => {
      document.querySelectorAll('.supplier-dropdown-menu.show').forEach(m => m.classList.remove('show'));
    });

    wireMultiDropdown('srchPartnerTrigger', 'srchPartnerMenu', 'srchPartnerSearch', 'srchPartnerList', 'srch-partner-cb', 'srchPartnerSelectAll', 'srchPartnerClearAll', 'partnerKeys');
    wireMultiDropdown('srchProductTrigger', 'srchProductMenu', 'srchProductSearch', 'srchProductList', 'srch-product-cb', 'srchProductSelectAll', 'srchProductClearAll', 'productKeys');

    container.querySelectorAll('[data-flow]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.flowType = btn.getAttribute('data-flow');
        state.page = 1;
        renderShell();
      });
    });

    container.querySelectorAll('[data-srch-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.getAttribute('data-srch-tab');
        state.page = 1;
        container.querySelectorAll('[data-srch-tab]').forEach(b => b.classList.toggle('active', b === btn));
        renderResults();
      });
    });

    let kwTimer;
    document.getElementById('srchKeywordInput')?.addEventListener('input', (e) => {
      clearTimeout(kwTimer);
      const clr = document.getElementById('srchClearKwBtn');
      if (clr) clr.style.display = e.target.value ? 'inline-flex' : 'none';
      kwTimer = setTimeout(() => {
        state.keyword = e.target.value;
        state.page = 1;
        renderResults();
      }, 200);
    });

    document.getElementById('srchClearKwBtn')?.addEventListener('click', () => {
      state.keyword = '';
      state.page = 1;
      const inp = document.getElementById('srchKeywordInput');
      if (inp) { inp.value = ''; inp.focus(); }
      const clr = document.getElementById('srchClearKwBtn');
      if (clr) clr.style.display = 'none';
      renderResults();
    });

    document.getElementById('srchDatePreset')?.addEventListener('change', (e) => {
      const val = e.target.value;
      state.datePreset = val;
      state.monthPicker = '';
      const today = new Date();
      const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

      if (val === 'all') { state.dateFrom = ''; state.dateTo = ''; }
      else if (val === 'thisMonth') {
        state.dateFrom = fmt(new Date(today.getFullYear(), today.getMonth(), 1));
        state.dateTo = fmt(new Date(today.getFullYear(), today.getMonth() + 1, 0));
      } else if (val === 'lastMonth') {
        state.dateFrom = fmt(new Date(today.getFullYear(), today.getMonth() - 1, 1));
        state.dateTo = fmt(new Date(today.getFullYear(), today.getMonth(), 0));
      } else if (val === 'thisQuarter') {
        const q = Math.floor(today.getMonth() / 3);
        state.dateFrom = fmt(new Date(today.getFullYear(), q * 3, 1));
        state.dateTo = fmt(new Date(today.getFullYear(), q * 3 + 3, 0));
      } else if (val === 'thisYear') {
        state.dateFrom = fmt(new Date(today.getFullYear(), 0, 1));
        state.dateTo = fmt(new Date(today.getFullYear(), 11, 31));
      } else if (val === 'custom') {
        state.showAdvanced = true;
        document.getElementById('srchAdvRow').style.display = 'flex';
      }
      document.getElementById('srchMonthInput').value = '';
      document.getElementById('srchDateFrom').value = state.dateFrom;
      document.getElementById('srchDateTo').value = state.dateTo;
      state.page = 1;
      renderResults();
    });

    document.getElementById('srchMonthInput')?.addEventListener('change', (e) => {
      const m = e.target.value;
      state.monthPicker = m;
      if (m) {
        const [y, mm] = m.split('-').map(Number);
        const lastDay = new Date(y, mm, 0).getDate();
        state.dateFrom = `${m}-01`;
        state.dateTo = `${m}-${String(lastDay).padStart(2, '0')}`;
        state.datePreset = 'custom';
      } else {
        state.dateFrom = '';
        state.dateTo = '';
        state.datePreset = 'all';
      }
      document.getElementById('srchDatePreset').value = state.datePreset;
      document.getElementById('srchDateFrom').value = state.dateFrom;
      document.getElementById('srchDateTo').value = state.dateTo;
      state.page = 1;
      renderResults();
    });

    document.getElementById('srchToggleAdvBtn')?.addEventListener('click', (e) => {
      state.showAdvanced = !state.showAdvanced;
      e.currentTarget.classList.toggle('is-active', state.showAdvanced);
      const row = document.getElementById('srchAdvRow');
      if (row) row.style.display = state.showAdvanced ? 'flex' : 'none';
    });

    const bindNumDate = (id, key, isDate = false) => {
      document.getElementById(id)?.addEventListener(isDate ? 'change' : 'input', (e) => {
        state[key] = e.target.value;
        if (isDate) {
          state.datePreset = 'custom';
          document.getElementById('srchDatePreset').value = 'custom';
        }
        state.page = 1;
        renderResults();
      });
    };
    bindNumDate('srchDateFrom', 'dateFrom', true);
    bindNumDate('srchDateTo', 'dateTo', true);
    bindNumDate('srchExactWeight', 'exactWeight');
    bindNumDate('srchMinWeight', 'minWeight');
    bindNumDate('srchMaxWeight', 'maxWeight');
    bindNumDate('srchExactAmount', 'exactAmount');
    bindNumDate('srchMinAmount', 'minAmount');
    bindNumDate('srchMaxAmount', 'maxAmount');

    document.getElementById('srchResetBtn')?.addEventListener('click', () => {
      Object.assign(state, {
        keyword: '', exactWeight: '', minWeight: '', maxWeight: '',
        exactAmount: '', minAmount: '', maxAmount: '',
        flowType: 'ALL', datePreset: 'all', monthPicker: '', dateFrom: '', dateTo: '',
        partnerKeys: [], productKeys: [], page: 1, showAdvanced: false
      });
      renderShell();
    });

    document.getElementById('srchRefreshBtn')?.addEventListener('click', async () => {
      await loadMasterData();
      renderShell();
      toast('Đã cập nhật dữ liệu tra cứu mới nhất', 'success');
    });

    document.getElementById('srchExportExcelBtn')?.addEventListener('click', () => {
      if (typeof XLSX === 'undefined') {
        toast('Thư viện SheetJS chưa sẵn sàng.', 'error');
        return;
      }
      const { matchedShipments, matchedLines } = applyFilters();
      if (matchedShipments.length === 0) {
        toast('Không có dữ liệu phù hợp để xuất Excel!', 'warning');
        return;
      }
      const wb = XLSX.utils.book_new();
      const shpRows = [
        ['STT', 'Mã Lô Hàng', 'Ngày', 'Loại Hình', 'Đối Tác', 'Số Invoice', 'Số Tờ Khai HQ', 'Mặt Hàng', 'Sản Lượng (KG)', 'Trị Giá', 'Tiền Tệ', 'Trạng Thái'],
        ...matchedShipments.map((s, idx) => [
          idx + 1, s.shipmentCode, s.date, s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu',
          s.partnerName, s.invoiceNumbers.join(', '), s.declarationNumbers.join(', '),
          s.items.map(i => `${i.sku || i.productName} (${i.quantity})`).join('; '),
          s.totalQuantity, s.totalValue, s.currency, STATUS_VI[s.status] || s.status
        ])
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(shpRows), 'LoHang_ChungTu');

      if (matchedLines.length > 0) {
        const lineRows = [
          ['STT', 'Ngày', 'Mã Lô Hàng', 'Loại Hình', 'Đối Tác', 'Số Invoice', 'Tờ Khai HQ', 'Mã SKU', 'Tên Mặt Hàng', 'Số Lượng (KG)', 'Đơn Giá', 'Thành Tiền', 'Tiền Tệ'],
          ...matchedLines.map((l, idx) => [
            idx + 1, l.date, l.shipmentCode, l.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu',
            l.partnerName, (l.invoiceNumbers || []).join(', '), (l.declarationNumbers || []).join(', '),
            l.sku, l.productName, l.quantity, l.unitPrice, l.totalAmount, l.currency
          ])
        ];
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(lineRows), 'ChiTiet_MatHang');
      }

      const fileName = `TraCuu_KeToan_${new Date().toISOString().slice(0, 10)}.xlsx`;
      XLSX.writeFile(wb, fileName);
      toast(`Đã xuất file ${fileName}`, 'success');
    });
  };

  renderShell();
}

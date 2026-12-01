/**
 * IMEX N — Tổng Hợp Giá Mua Vào & Giá Bán Ra Theo Từng Nhà Cung Cấp / Khách Hàng
 * Route: /pricing-summary
 */
import { api, toast } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';

const CUST_TYPE_LABELS = {
  ParentCompany: 'Công ty Mẹ',
  ForeignBuyer: 'Khách Nước Ngoài',
  Domestic: 'Khách Nội Địa'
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

function fmtPrice(val, currency = 'USD') {
  const num = Number(val || 0);
  const curr = String(currency || 'USD').toUpperCase();
  if (curr === 'VND' || curr === 'VNĐ') {
    return `${Math.round(num).toLocaleString('vi-VN')} ₫`;
  }
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

function fmtDate(val) {
  if (!val) return '---';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export async function renderPricingSummary(container) {
  const state = {
    keyword: '',
    supplierFilter: '',
    customerFilter: '',
    customerType: 'ALL',
    currencyFlow: 'ALL',
    refExchangeRate: 25450,
    includeUnmappedPurchases: true,
    activeTab: 'matrix', // 'matrix' | 'by-supplier' | 'by-customer'
    page: 1,
    pageSize: getMisaPageSize('xnk_pricing_summary_page_size', 20),
    expandedSuppliers: new Set(),
    expandedCustomers: new Set()
  };

  let purchasePrices = [];
  let salePrices = [];
  let suppliers = [];
  let customers = [];

  container.innerHTML = `
    <div class="reports-page">
      <div style="padding: 40px; text-align:center; color:#64748b;">
        <div class="spinner"></div>
        <p style="margin-top:8px;">Đang tổng hợp bảng giá mua vào và bán ra theo Nhà cung cấp &amp; Khách hàng...</p>
      </div>
    </div>
  `;

  async function loadData() {
    const [ppRes, spRes, supRes, cusRes] = await Promise.allSettled([
      api.get('/api/purchase-prices'),
      api.get('/api/sale-prices'),
      api.get('/api/suppliers?pageSize=200'),
      api.get('/api/customers?pageSize=200')
    ]);
    const valOf = (res) => (res.status === 'fulfilled' ? (res.value?.data?.items || res.value?.data || []) : []);
    purchasePrices = valOf(ppRes);
    salePrices = valOf(spRes);
    suppliers = valOf(supRes);
    customers = valOf(cusRes);
  }

  await loadData();

  const computeMargin = (buyVal, buyCurr, sellVal, sellCurr, rowExRate) => {
    const bCurr = String(buyCurr || 'USD').toUpperCase();
    const sCurr = String(sellCurr || 'USD').toUpperCase();
    const rate = Number(rowExRate || state.refExchangeRate || 25450);

    if (bCurr === sCurr) {
      const diff = Number(sellVal || 0) - Number(buyVal || 0);
      const pct = Number(buyVal || 0) > 0 ? (diff / Number(buyVal)) * 100 : null;
      return { diffDisplay: fmtPrice(diff, sCurr), diffNum: diff, pct, sameCurrency: true };
    }
    const buyUsd = bCurr === 'USD' ? Number(buyVal || 0) : (rate > 0 ? Number(buyVal || 0) / rate : 0);
    const sellUsd = sCurr === 'USD' ? Number(sellVal || 0) : (rate > 0 ? Number(sellVal || 0) / rate : 0);
    const diffUsd = sellUsd - buyUsd;
    const pct = buyUsd > 0 ? (diffUsd / buyUsd) * 100 : null;
    return {
      diffDisplay: `${diffUsd >= 0 ? '+' : '-'}${fmtPrice(Math.abs(diffUsd), 'USD')} (quy đổi)`,
      diffNum: diffUsd,
      pct,
      sameCurrency: false
    };
  };

  const getFilteredData = () => {
    const kw = state.keyword.trim().toLowerCase();

    // Build complete matrix rows from salePrices + optionally unmapped purchasePrices
    const mappedPurchaseIds = new Set(salePrices.map(s => String(s.purchasePriceId || '').toLowerCase()));

    let rows = salePrices.map(s => {
      const m = computeMargin(s.inputUnitPrice, s.inputCurrency, s.unitPrice, s.currency, s.exchangeRate);
      return {
        kind: 'mapped',
        purchasePriceId: s.purchasePriceId,
        salePriceId: s.id,
        supplierName: s.inputSupplierName || 'Chưa gán NCC',
        countryOfOrigin: s.inputCountryOfOrigin || '---',
        inputSku: s.inputProductSku || '---',
        inputName: s.inputProductName || '---',
        buyPrice: Number(s.inputUnitPrice || 0),
        buyCurrency: String(s.inputCurrency || 'USD').toUpperCase(),
        customerName: s.customerName || 'Khách lẻ / Chung',
        customerType: s.customerType || '',
        destinationCountry: s.destinationCountry || '---',
        outputSku: s.outputSku || '---',
        outputName: s.outputProductName || '---',
        sellPrice: Number(s.unitPrice || 0),
        sellCurrency: String(s.currency || 'USD').toUpperCase(),
        exchangeRate: s.exchangeRate,
        marginDisplay: m.diffDisplay,
        marginPct: m.pct,
        effectiveDate: s.effectiveDate,
        notes: s.notes || ''
      };
    });

    if (state.includeUnmappedPurchases && !state.customerFilter && state.customerType === 'ALL') {
      purchasePrices.forEach(p => {
        if (!mappedPurchaseIds.has(String(p.id).toLowerCase())) {
          rows.push({
            kind: 'unmapped',
            purchasePriceId: p.id,
            salePriceId: null,
            supplierName: p.supplierName || 'Chưa gán NCC',
            countryOfOrigin: p.countryOfOrigin || '---',
            inputSku: p.productSku || '---',
            inputName: p.productName || '---',
            buyPrice: Number(p.unitPrice || 0),
            buyCurrency: String(p.currency || 'USD').toUpperCase(),
            customerName: '— Chưa ánh xạ giá bán —',
            customerType: '',
            destinationCountry: '---',
            outputSku: '—',
            outputName: 'Chưa thiết lập giá bán ra',
            sellPrice: null,
            sellCurrency: '',
            exchangeRate: null,
            marginDisplay: '—',
            marginPct: null,
            effectiveDate: p.effectiveDate,
            notes: p.notes || ''
          });
        }
      });
    }

    rows = rows.filter(r => {
      if (state.supplierFilter && r.supplierName !== state.supplierFilter) return false;
      if (state.customerFilter && r.customerName !== state.customerFilter) return false;
      if (state.customerType !== 'ALL' && r.customerType !== state.customerType) return false;
      if (state.currencyFlow !== 'ALL') {
        const flow = `${r.buyCurrency}-${r.sellCurrency || r.buyCurrency}`;
        if (flow !== state.currencyFlow) return false;
      }
      if (kw) {
        const hay = [
          r.supplierName, r.countryOfOrigin, r.inputSku, r.inputName,
          r.customerName, r.destinationCountry, r.outputSku, r.outputName, r.notes
        ].join(' ').toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    return rows;
  };

  const renderShell = () => {
    const supplierOpts = Array.from(new Set([
      ...suppliers.map(s => s.companyName),
      ...purchasePrices.map(p => p.supplierName)
    ].filter(Boolean))).sort();

    const customerOpts = Array.from(new Set([
      ...customers.map(c => c.companyName),
      ...salePrices.map(s => s.customerName)
    ].filter(Boolean))).sort();

    container.innerHTML = `
      <div class="reports-page">
        <!-- 1. Enterprise Header -->
        <div class="reports-header ux-anim" style="--stagger:0;">
          <div class="reports-header-title">
            <h1 class="reports-title">
              <span>Tổng Hợp Giá Mua Vào &amp; Giá Bán Ra Theo NCC / Khách Hàng</span>
            </h1>
          </div>

          <div class="reports-actions">
            <button type="button" class="ux-btn ux-btn-ghost" id="psGoPurchaseBtn">Bảng Giá Mua Vào</button>
            <button type="button" class="ux-btn ux-btn-ghost" id="psGoSaleBtn">Bảng Giá Bán Ra</button>
            <button type="button" class="ux-btn" id="psRefreshBtn">Nạp lại</button>
            <button type="button" class="ux-btn ux-btn-primary" id="psExportExcelBtn">Xuất Excel</button>
          </div>
        </div>

        <!-- 2. Hairline KPI Scorecard Strip -->
        <div class="reports-kpi-grid ux-anim" id="psKpiGrid" style="--stagger:1;"></div>

        <!-- 3. Unified Carbon Workspace -->
        <div class="ent-workspace ux-anim" style="--stagger:2;">
          <div class="reports-filter-card">
            <div class="ux-filter-grid" style="grid-template-columns: minmax(210px, 1.8fr) minmax(160px, 1fr) minmax(160px, 1fr) minmax(145px, 0.9fr) auto;">
              <div class="ux-filter-cell">
                <div class="filter-item-search">
                  <span class="input-prefix"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span>
                  <input type="text" id="psSearchInput" class="filter-control-compact" value="${esc(state.keyword)}"
                    placeholder="Tìm mã sợi, tên sợi, NCC, khách hàng, thị trường...">
                </div>
              </div>

              <div class="ux-filter-cell">
                <select id="psSupplierSelect" class="filter-control-compact">
                  <option value="">Tất cả Nhà cung cấp</option>
                  ${supplierOpts.map(n => `<option value="${esc(n)}" ${state.supplierFilter === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}
                </select>
              </div>

              <div class="ux-filter-cell">
                <select id="psCustomerSelect" class="filter-control-compact">
                  <option value="">Tất cả Khách hàng</option>
                  ${customerOpts.map(n => `<option value="${esc(n)}" ${state.customerFilter === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}
                </select>
              </div>

              <div class="ux-filter-cell">
                <select id="psCustTypeSelect" class="filter-control-compact">
                  <option value="ALL" ${state.customerType === 'ALL' ? 'selected' : ''}>Mọi phân loại KH</option>
                  <option value="ParentCompany" ${state.customerType === 'ParentCompany' ? 'selected' : ''}>Công ty Mẹ</option>
                  <option value="ForeignBuyer" ${state.customerType === 'ForeignBuyer' ? 'selected' : ''}>Khách Nước Ngoài</option>
                  <option value="Domestic" ${state.customerType === 'Domestic' ? 'selected' : ''}>Khách Nội Địa</option>
                </select>
              </div>

              <div class="ux-filter-cell" style="justify-content:flex-end;">
                <select id="psFlowSelect" class="filter-control-compact" style="width:130px;">
                  <option value="ALL" ${state.currencyFlow === 'ALL' ? 'selected' : ''}>Mọi luồng tiền</option>
                  <option value="USD-USD" ${state.currencyFlow === 'USD-USD' ? 'selected' : ''}>USD ➔ USD</option>
                  <option value="USD-VND" ${state.currencyFlow === 'USD-VND' ? 'selected' : ''}>USD ➔ VNĐ</option>
                  <option value="VND-USD" ${state.currencyFlow === 'VND-USD' ? 'selected' : ''}>VNĐ ➔ USD</option>
                  <option value="VND-VND" ${state.currencyFlow === 'VND-VND' ? 'selected' : ''}>VNĐ ➔ VNĐ</option>
                </select>
                <div class="filter-inline-group">
                  <span class="inline-label">Tỷ giá</span>
                  <input type="number" id="psExRateInput" class="filter-control-compact num-input" style="width:78px;" value="${state.refExchangeRate}" min="1000" step="50">
                </div>
                <button type="button" class="btn-reset-filters" id="psResetBtn" title="Đặt lại bộ lọc">Đặt lại</button>
              </div>
            </div>
          </div>

          <div class="reports-tabs-bar">
            <div class="reports-tabs">
              <button type="button" class="report-tab-btn ${state.activeTab === 'matrix' ? 'active' : ''}" data-ps-tab="matrix">
                <span>Ma Trận Mua Vào ➔ Bán Ra</span>
                <span class="report-tab-count" id="psCountMatrix">0</span>
              </button>
              <button type="button" class="report-tab-btn ${state.activeTab === 'by-supplier' ? 'active' : ''}" data-ps-tab="by-supplier">
                <span>Theo Nhà Cung Cấp</span>
                <span class="report-tab-count" id="psCountSuppliers">0</span>
              </button>
              <button type="button" class="report-tab-btn ${state.activeTab === 'by-customer' ? 'active' : ''}" data-ps-tab="by-customer">
                <span>Theo Khách Hàng</span>
                <span class="report-tab-count" id="psCountCustomers">0</span>
              </button>
            </div>
            <div class="reports-tab-meta" id="psMetaText"></div>
          </div>

          <div class="reports-table-card">
            <div class="table-responsive" id="psTableContainer"></div>
            <div id="psPaginationBar"></div>
          </div>
        </div>
      </div>
    `;

    bindEvents();
    renderTables();
  };

  const renderTables = () => {
    const rows = getFilteredData();
    const mappedRows = rows.filter(r => r.kind === 'mapped');
    const validMargins = mappedRows.map(r => r.marginPct).filter(p => p !== null && Number.isFinite(p));
    const avgMargin = validMargins.length ? (validMargins.reduce((s, x) => s + x, 0) / validMargins.length) : null;

    const distinctSup = new Set(purchasePrices.map(p => p.supplierName).filter(Boolean)).size;
    const distinctCus = new Set(salePrices.map(s => s.customerName).filter(Boolean)).size;
    const unmappedCount = rows.filter(r => r.kind === 'unmapped').length;

    const kpiGrid = document.getElementById('psKpiGrid');
    if (kpiGrid) {
      kpiGrid.innerHTML = `
        <div class="kpi-card kpi-blue">
          <div class="kpi-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></div>
          <div class="kpi-body">
            <div class="kpi-label">Bảng Giá Mua Vào</div>
            <div class="kpi-value">${purchasePrices.length} mã</div>
            <div class="kpi-sub">Từ ${distinctSup} nhà cung cấp đang áp dụng</div>
          </div>
        </div>
        <div class="kpi-card kpi-green">
          <div class="kpi-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg></div>
          <div class="kpi-body">
            <div class="kpi-label">Bảng Giá Bán Ra</div>
            <div class="kpi-value">${salePrices.length} kênh</div>
            <div class="kpi-sub">Áp dụng cho ${distinctCus} khách hàng / thị trường</div>
          </div>
        </div>
        <div class="kpi-card kpi-orange">
          <div class="kpi-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></div>
          <div class="kpi-body">
            <div class="kpi-label">Cặp NCC ➔ Khách Hàng</div>
            <div class="kpi-value">${mappedRows.length} cặp</div>
            <div class="kpi-sub">${unmappedCount} giá mua chưa tạo giá bán</div>
          </div>
        </div>
        <div class="kpi-card kpi-indigo">
          <div class="kpi-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg></div>
          <div class="kpi-body">
            <div class="kpi-label">Biên Lợi Nhuận TB</div>
            <div class="kpi-value">${avgMargin !== null ? `${avgMargin >= 0 ? '+' : ''}${avgMargin.toFixed(1)}%` : '---'}</div>
            <div class="kpi-sub">Theo tỷ giá ${Number(state.refExchangeRate).toLocaleString('vi-VN')} ₫/USD</div>
          </div>
        </div>
      `;
    }

    // Group by Supplier
    const supMap = new Map();
    purchasePrices.forEach(p => {
      const sName = p.supplierName || 'Chưa gán NCC';
      if (state.supplierFilter && sName !== state.supplierFilter) return;
      if (state.keyword) {
        const kw = state.keyword.toLowerCase();
        const linkedSales = salePrices.filter(sp => sp.purchasePriceId === p.id);
        const matchSelf = [sName, p.productSku, p.productName, p.countryOfOrigin].join(' ').toLowerCase().includes(kw);
        const matchSale = linkedSales.some(sp => [sp.customerName, sp.outputSku, sp.outputProductName].join(' ').toLowerCase().includes(kw));
        if (!matchSelf && !matchSale) return;
      }
      if (!supMap.has(sName)) {
        supMap.set(sName, { supplierName: sName, country: p.countryOfOrigin || '---', items: [], linkedCustomerSet: new Set() });
      }
      const g = supMap.get(sName);
      const linked = salePrices.filter(sp => sp.purchasePriceId === p.id);
      linked.forEach(sp => { if (sp.customerName) g.linkedCustomerSet.add(sp.customerName); });
      g.items.push({ purchase: p, sales: linked });
    });
    const supGroups = Array.from(supMap.values()).sort((a, b) => a.supplierName.localeCompare(b.supplierName));

    // Group by Customer
    const cusMap = new Map();
    mappedRows.forEach(r => {
      const cName = r.customerName || 'Khách lẻ';
      if (!cusMap.has(cName)) {
        cusMap.set(cName, {
          customerName: cName,
          customerType: CUST_TYPE_LABELS[r.customerType] || r.customerType || '---',
          markets: new Set(),
          suppliers: new Set(),
          rows: []
        });
      }
      const g = cusMap.get(cName);
      if (r.destinationCountry && r.destinationCountry !== '---') g.markets.add(r.destinationCountry);
      if (r.supplierName) g.suppliers.add(r.supplierName);
      g.rows.push(r);
    });
    const cusGroups = Array.from(cusMap.values()).sort((a, b) => a.customerName.localeCompare(b.customerName));

    document.getElementById('psCountMatrix').textContent = rows.length;
    document.getElementById('psCountSuppliers').textContent = supGroups.length;
    document.getElementById('psCountCustomers').textContent = cusGroups.length;
    document.getElementById('psMetaText').textContent = `${rows.length} dòng · ${supGroups.length} NCC · ${cusGroups.length} khách hàng`;

    const el = document.getElementById('psTableContainer');
    if (!el) return;

    let currentTotal = 0;
    let currentLabel = 'bản ghi';

    if (state.activeTab === 'matrix') {
      currentTotal = rows.length;
      const sliced = sliceMisaPage(rows, state.page, state.pageSize);
      state.page = sliced.page;
      if (rows.length === 0) {
        el.innerHTML = `<div style="padding:46px; text-align:center; color:#64748b;">Không có dữ liệu bảng giá phù hợp với điều kiện lọc.</div>`;
      } else {
        el.innerHTML = `
          <table class="misa-report-table">
            <thead>
              <tr>
                <th style="width:40px; text-align:center;">STT</th>
                <th>Nhà Cung Cấp</th>
                <th>Xuất Xứ</th>
                <th>Mã SP Mua</th>
                <th class="align-right">Giá Mua Vào</th>
                <th>Khách Hàng (Bán Ra)</th>
                <th>Phân Loại / Thị Trường</th>
                <th>Mã SP Bán</th>
                <th class="align-right">Giá Bán Ra</th>
                <th class="align-right">Chênh Lệch / Biên LN</th>
                <th class="align-center">Ngày Hiệu Lực</th>
              </tr>
            </thead>
            <tbody>
              ${sliced.pageItems.map((r, idx) => {
                const pctColor = r.marginPct === null ? '#64748b' : (r.marginPct >= 10 ? '#059669' : r.marginPct >= 0 ? '#0266b3' : '#dc2626');
                return `
                  <tr>
                    <td style="text-align:center; color:#94a3b8;">${(state.page - 1) * state.pageSize + idx + 1}</td>
                    <td><strong style="color:#0266b3;">${esc(r.supplierName)}</strong></td>
                    <td><span class="badge-status status-draft">${esc(r.countryOfOrigin)}</span></td>
                    <td>
                      <div><span class="badge-code">${esc(r.inputSku)}</span></div>
                      <div style="font-size:11.5px; color:#64748b; margin-top:2px;">${esc(r.inputName)}</div>
                    </td>
                    <td class="align-right num-val money-usd" style="font-weight:700;">${fmtPrice(r.buyPrice, r.buyCurrency)}</td>
                    <td>
                      ${r.kind === 'mapped'
                        ? `<strong style="color:#0f172a;">${esc(r.customerName)}</strong>`
                        : `<span style="color:#d97706; font-style:italic;">${esc(r.customerName)}</span>`}
                    </td>
                    <td>
                      ${r.kind === 'mapped'
                        ? `<span class="badge-status status-draft">${esc(CUST_TYPE_LABELS[r.customerType] || r.customerType || '---')}</span>
                           <div style="font-size:11px; color:#64748b; margin-top:2px;">${esc(r.destinationCountry)}</div>`
                        : '—'}
                    </td>
                    <td>
                      ${r.kind === 'mapped'
                        ? `<div><span class="badge-code" style="background:#ecfdf5; color:#059669;">${esc(r.outputSku)}</span></div>
                           <div style="font-size:11.5px; color:#64748b; margin-top:2px;">${esc(r.outputName)}</div>`
                        : '—'}
                    </td>
                    <td class="align-right num-val money-usd" style="font-weight:700;">
                      ${r.sellPrice !== null ? fmtPrice(r.sellPrice, r.sellCurrency) : '<span style="color:#cbd5e1;">—</span>'}
                    </td>
                    <td class="align-right num-val" style="font-weight:700; color:${pctColor};">
                      ${r.marginPct !== null
                        ? `<div>${esc(r.marginDisplay)}</div><div style="font-size:11px;">(${r.marginPct >= 0 ? '+' : ''}${r.marginPct.toFixed(1)}%)</div>`
                        : '<span style="color:#94a3b8;">—</span>'}
                    </td>
                    <td class="align-center" style="white-space:nowrap;">${fmtDate(r.effectiveDate)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        `;
      }
    } else if (state.activeTab === 'by-supplier') {
      currentTotal = supGroups.length;
      currentLabel = 'nhà cung cấp';
      const sliced = sliceMisaPage(supGroups, state.page, state.pageSize);
      state.page = sliced.page;
      if (supGroups.length === 0) {
        el.innerHTML = `<div style="padding:46px; text-align:center; color:#64748b;">Không có dữ liệu nhà cung cấp.</div>`;
      } else {
        el.innerHTML = `
          <table class="misa-report-table">
            <thead>
              <tr>
                <th style="width:40px;"></th>
                <th style="width:40px; text-align:center;">STT</th>
                <th>Nhà Cung Cấp</th>
                <th>Quốc Gia / Xuất Xứ</th>
                <th class="align-center">Số Mặt Hàng Mua</th>
                <th class="align-center">Số Khách Hàng Liên Kết</th>
                <th>Danh Sách Mã Sợi Mua Vào</th>
              </tr>
            </thead>
            <tbody>
              ${sliced.pageItems.map((g, idx) => {
                const isOpen = state.expandedSuppliers.has(g.supplierName) || sliced.pageItems.length <= 2;
                return `
                  <tr class="group-parent-row ps-sup-row" data-sup="${esc(g.supplierName)}">
                    <td style="text-align:center;"><span class="expand-chevron ${isOpen ? 'rotated' : ''}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg></span></td>
                    <td style="text-align:center; color:var(--cds-text-helper, #6f6f6f);">${(state.page - 1) * state.pageSize + idx + 1}</td>
                    <td><strong style="color:var(--cds-link, #0f62fe);">${esc(g.supplierName)}</strong></td>
                    <td><span style="color:var(--cds-text-secondary, #525252);">${esc(g.country)}</span></td>
                    <td class="align-center num-val" style="font-weight:600;">${g.items.length}</td>
                    <td class="align-center num-val" style="font-weight:600; color:var(--cds-support-success, #198038);">${g.linkedCustomerSet.size}</td>
                    <td>${g.items.map(it => `<span class="badge-code" style="margin:1px 4px 1px 0;">${esc(it.purchase.productSku)}: ${fmtPrice(it.purchase.unitPrice, it.purchase.currency)}</span>`).join('')}</td>
                  </tr>
                  <tr class="nested-detail-row" style="display:${isOpen ? 'table-row' : 'none'};">
                    <td colspan="7">
                      <div class="ux-nested-wrap">
                        <table class="nested-table">
                          <thead>
                            <tr>
                              <th>Mã SP Mua</th>
                              <th>Tên Mặt Hàng</th>
                              <th style="text-align:right;">Giá Mua Vào</th>
                              <th>Ngày HL</th>
                              <th>Đang Bán Cho Khách Hàng &amp; Giá Bán Ra</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${g.items.map(it => `
                              <tr>
                                <td><span class="badge-code">${esc(it.purchase.productSku)}</span></td>
                                <td><strong>${esc(it.purchase.productName)}</strong></td>
                                <td style="text-align:right; font-weight:700;">${fmtPrice(it.purchase.unitPrice, it.purchase.currency)}</td>
                                <td>${fmtDate(it.purchase.effectiveDate)}</td>
                                <td>
                                  ${it.sales.length
                                    ? it.sales.map(sp => {
                                        const m = computeMargin(it.purchase.unitPrice, it.purchase.currency, sp.unitPrice, sp.currency, sp.exchangeRate);
                                        return `<div style="margin:2px 0;"><strong>${esc(sp.customerName)}</strong> (${esc(sp.destinationCountry || '---')}): Mã <code>${esc(sp.outputSku)}</code> — <strong>${fmtPrice(sp.unitPrice, sp.currency)}</strong> <span style="color:#059669; font-weight:600;">(${m.pct !== null ? (m.pct >= 0 ? '+' : '') + m.pct.toFixed(1) + '%' : ''})</span></div>`;
                                      }).join('')
                                    : `<span style="color:#94a3b8; font-style:italic;">Chưa thiết lập giá bán ra</span>`}
                                </td>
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
      currentTotal = cusGroups.length;
      currentLabel = 'khách hàng';
      const sliced = sliceMisaPage(cusGroups, state.page, state.pageSize);
      state.page = sliced.page;
      if (cusGroups.length === 0) {
        el.innerHTML = `<div style="padding:46px; text-align:center; color:#64748b;">Không có dữ liệu khách hàng.</div>`;
      } else {
        el.innerHTML = `
          <table class="misa-report-table">
            <thead>
              <tr>
                <th style="width:40px;"></th>
                <th style="width:40px; text-align:center;">STT</th>
                <th>Khách Hàng</th>
                <th>Phân Loại</th>
                <th>Thị Trường Xuất</th>
                <th class="align-center">Số Mặt Hàng Bán</th>
                <th class="align-center">Nguồn Từ NCC</th>
                <th class="align-right">Biên LN Trung Bình</th>
              </tr>
            </thead>
            <tbody>
              ${sliced.pageItems.map((g, idx) => {
                const isOpen = state.expandedCustomers.has(g.customerName) || sliced.pageItems.length <= 2;
                const pcts = g.rows.map(r => r.marginPct).filter(p => p !== null && Number.isFinite(p));
                const avgP = pcts.length ? (pcts.reduce((s, x) => s + x, 0) / pcts.length) : null;
                return `
                  <tr class="group-parent-row ps-cus-row" data-cus="${esc(g.customerName)}">
                    <td style="text-align:center;"><span class="expand-chevron ${isOpen ? 'rotated' : ''}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg></span></td>
                    <td style="text-align:center; color:var(--cds-text-helper, #6f6f6f);">${(state.page - 1) * state.pageSize + idx + 1}</td>
                    <td><strong style="color:var(--cds-link, #0f62fe);">${esc(g.customerName)}</strong></td>
                    <td><span style="color:var(--cds-text-secondary, #525252);">${esc(g.customerType)}</span></td>
                    <td>${esc(Array.from(g.markets).join(', ') || '---')}</td>
                    <td class="align-center num-val" style="font-weight:600; color:var(--cds-support-success, #198038);">${g.rows.length}</td>
                    <td class="align-center num-val" style="font-weight:600;">${g.suppliers.size}</td>
                    <td class="align-right num-val" style="font-weight:700; color:${avgP !== null && avgP >= 0 ? '#059669' : '#dc2626'};">
                      ${avgP !== null ? `${avgP >= 0 ? '+' : ''}${avgP.toFixed(1)}%` : '---'}
                    </td>
                  </tr>
                  <tr class="nested-detail-row" style="display:${isOpen ? 'table-row' : 'none'};">
                    <td colspan="8">
                      <div class="ux-nested-wrap">
                        <table class="nested-table">
                          <thead>
                            <tr>
                              <th>Mã SP Bán</th>
                              <th>Tên Mặt Hàng Bán</th>
                              <th style="text-align:right;">Giá Bán Ra</th>
                              <th>Nguồn Từ Nhà Cung Cấp</th>
                              <th>Mã SP Mua Gốc</th>
                              <th style="text-align:right;">Giá Mua Gốc</th>
                              <th style="text-align:right;">Biên LN (%)</th>
                              <th>Ngày HL</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${g.rows.map(r => `
                              <tr>
                                <td><span class="badge-code" style="background:#ecfdf5; color:#059669;">${esc(r.outputSku)}</span></td>
                                <td><strong>${esc(r.outputName)}</strong></td>
                                <td style="text-align:right; font-weight:700;">${fmtPrice(r.sellPrice, r.sellCurrency)}</td>
                                <td><strong>${esc(r.supplierName)}</strong> (${esc(r.countryOfOrigin)})</td>
                                <td><span class="badge-code">${esc(r.inputSku)}</span></td>
                                <td style="text-align:right;">${fmtPrice(r.buyPrice, r.buyCurrency)}</td>
                                <td style="text-align:right; font-weight:700; color:${r.marginPct !== null && r.marginPct >= 0 ? '#059669' : '#dc2626'};">
                                  ${r.marginPct !== null ? `${r.marginPct >= 0 ? '+' : ''}${r.marginPct.toFixed(1)}%` : '---'}
                                </td>
                                <td>${fmtDate(r.effectiveDate)}</td>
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

    renderMisaPagination('psPaginationBar', {
      total: currentTotal,
      page: state.page,
      pageSize: state.pageSize,
      storageKey: 'xnk_pricing_summary_page_size',
      label: currentLabel,
      scrollTarget: '#psTableContainer',
      onPageChange: (p) => { state.page = p; renderTables(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderTables(); }
    });

    el.querySelectorAll('.ps-sup-row').forEach(tr => {
      tr.addEventListener('click', () => {
        const key = tr.getAttribute('data-sup');
        const next = tr.nextElementSibling;
        const chev = tr.querySelector('.expand-chevron');
        const show = next && next.style.display === 'none';
        if (next) next.style.display = show ? 'table-row' : 'none';
        if (chev) chev.classList.toggle('rotated', show);
        if (show) state.expandedSuppliers.add(key);
        else state.expandedSuppliers.delete(key);
      });
    });

    el.querySelectorAll('.ps-cus-row').forEach(tr => {
      tr.addEventListener('click', () => {
        const key = tr.getAttribute('data-cus');
        const next = tr.nextElementSibling;
        const chev = tr.querySelector('.expand-chevron');
        const show = next && next.style.display === 'none';
        if (next) next.style.display = show ? 'table-row' : 'none';
        if (chev) chev.classList.toggle('rotated', show);
        if (show) state.expandedCustomers.add(key);
        else state.expandedCustomers.delete(key);
      });
    });
  };

  const bindEvents = () => {
    document.getElementById('psGoPurchaseBtn')?.addEventListener('click', () => window.appNavigateTo('purchase-prices'));
    document.getElementById('psGoSaleBtn')?.addEventListener('click', () => window.appNavigateTo('sale-prices'));
    document.getElementById('psRefreshBtn')?.addEventListener('click', async () => {
      await loadData();
      renderShell();
      toast('Đã cập nhật bảng tổng hợp giá mua/bán mới nhất', 'success');
    });

    let timer;
    document.getElementById('psSearchInput')?.addEventListener('input', (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.keyword = e.target.value;
        state.page = 1;
        renderTables();
      }, 180);
    });

    const bindSel = (id, key, isNum = false) => {
      document.getElementById(id)?.addEventListener(isNum ? 'input' : 'change', (e) => {
        state[key] = isNum ? Number(e.target.value || 25450) : e.target.value;
        state.page = 1;
        renderTables();
      });
    };
    bindSel('psSupplierSelect', 'supplierFilter');
    bindSel('psCustomerSelect', 'customerFilter');
    bindSel('psCustTypeSelect', 'customerType');
    bindSel('psFlowSelect', 'currencyFlow');
    bindSel('psExRateInput', 'refExchangeRate', true);

    document.getElementById('psResetBtn')?.addEventListener('click', () => {
      Object.assign(state, {
        keyword: '', supplierFilter: '', customerFilter: '', customerType: 'ALL',
        currencyFlow: 'ALL', refExchangeRate: 25450, page: 1
      });
      renderShell();
    });

    container.querySelectorAll('[data-ps-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.getAttribute('data-ps-tab');
        state.page = 1;
        container.querySelectorAll('[data-ps-tab]').forEach(b => b.classList.toggle('active', b === btn));
        renderTables();
      });
    });

    document.getElementById('psExportExcelBtn')?.addEventListener('click', () => {
      if (typeof XLSX === 'undefined') {
        toast('Thư viện SheetJS chưa sẵn sàng.', 'error');
        return;
      }
      const rows = getFilteredData();
      if (!rows.length) {
        toast('Không có dữ liệu bảng giá để xuất!', 'warning');
        return;
      }
      const wb = XLSX.utils.book_new();
      const sheet1 = [
        ['STT', 'Nhà Cung Cấp', 'Xuất Xứ', 'Mã SP Mua', 'Tên SP Mua', 'Giá Mua Vào', 'Tiền Mua', 'Khách Hàng', 'Phân Loại KH', 'Thị Trường', 'Mã SP Bán', 'Tên SP Bán', 'Giá Bán Ra', 'Tiền Bán', 'Chênh Lệch', 'Biên LN (%)', 'Ngày Hiệu Lực'],
        ...rows.map((r, i) => [
          i + 1, r.supplierName, r.countryOfOrigin, r.inputSku, r.inputName,
          r.buyPrice, r.buyCurrency, r.customerName,
          CUST_TYPE_LABELS[r.customerType] || r.customerType, r.destinationCountry,
          r.outputSku, r.outputName, r.sellPrice ?? '', r.sellCurrency,
          r.marginDisplay, r.marginPct !== null ? Number(r.marginPct.toFixed(2)) : '', fmtDate(r.effectiveDate)
        ])
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheet1), 'TongHop_GiaMua_GiaBan');
      const fileName = `TongHop_GiaMuaBan_NCC_KH_${new Date().toISOString().slice(0, 10)}.xlsx`;
      XLSX.writeFile(wb, fileName);
      toast(`Đã xuất thành công ${fileName}`, 'success');
    });
  };

  renderShell();
}

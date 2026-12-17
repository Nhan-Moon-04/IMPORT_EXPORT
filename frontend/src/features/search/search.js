/**
 * IMEX N — Trung Tâm Tra Cứu Đa Chiều Toàn Hệ Thống (/search, /search-*)
 * Built on Canonical .uwx-workspace + search.css (.srx-*), powered by:
 * - shared/tradeDataStore.js
 * - search/searchFilters.js
 * - search/searchViews.js
 */
import { toast } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';
import {
  SHIPMENT_STATUS_VI,
  esc,
  fmtQty,
  fmtUsd,
  fmtVnd,
  computePresetDateRange,
  loadTradeDataset
} from '../shared/tradeDataStore.js';
import {
  filterShipments,
  buildProductGroups,
  buildPartnerGroups,
  filterTradeDocuments
} from './searchFilters.js';
import {
  renderShipmentsSearchTable,
  renderProductsSearchTable,
  renderPartnersSearchTable,
  renderDocumentsSearchTable,
  openSearchShipmentDrawer,
  exportSearchWorkbook
} from './searchViews.js';

let searchCleanupFn = null;

function refreshIcons() {
  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
}

export async function renderSearchCenter(container, initialType = 'all', initialQuery = '', pageConfig = null) {
  if (typeof searchCleanupFn === 'function') {
    searchCleanupFn();
    searchCleanupFn = null;
  }

  const defaultTab = initialType === 'products'
    ? 'products'
    : (initialType === 'suppliers' || initialType === 'customers')
      ? 'partners'
      : (initialType === 'invoices' || initialType === 'customs' || initialType === 'containers')
        ? 'documents'
        : 'shipments';

  const defaultFlow = initialType === 'suppliers' ? 'Import' : (initialType === 'customers' ? 'Export' : 'ALL');
  const defaultDocKind = initialType === 'customs'
    ? 'CustomsDeclaration'
    : (initialType === 'invoices' ? 'CommercialInvoice' : 'ALL');

  const cfg = {
    pageClass: 'srx-page-general',
    badgeLabel: '',
    badgeIcon: 'search',
    lockedTab: null,           // null = show general tabs (shipments + documents), or 'products' | 'partners'
    lockedFlow: null,          // null | 'Import' | 'Export'
    partnerNoun: 'Đối tác',
    partnerScope: 'all',       // 'all' | 'suppliers' | 'customers'
    searchPlaceholder: 'Tìm Invoice, TKHQ, mã lô, B/L, SKU sợi, số kg hoặc tiền...',
    pageSizeKey: 'xnk_search_page_size',
    ...(pageConfig || {})
  };

  const state = {
    keyword: initialQuery || '',
    flowType: cfg.lockedFlow || defaultFlow,
    statusFilter: 'ALL',
    channelFilter: 'ALL',
    docKindFilter: defaultDocKind,
    dateFrom: '',
    dateTo: '',
    preset: '',
    partnerKeys: [],
    productKeys: [],
    exactWeight: '',
    minWeight: '',
    maxWeight: '',
    exactAmount: '',
    minAmount: '',
    maxAmount: '',
    showAdv: false,
    activeTab: cfg.lockedTab || defaultTab,      // 'shipments' | 'products' | 'partners' | 'documents'
    sortCol: 'date',
    sortDir: 'desc',
    page: 1,
    pageSize: getMisaPageSize(cfg.pageSizeKey, 20),
    expandedShipmentIds: new Set(),
    expandedProductKeys: new Set(),
    expandedPartnerKeys: new Set()
  };

  const flowControlHtml = cfg.lockedFlow
    ? `<span class="srx-scope-badge ${cfg.lockedFlow === 'Import' ? 'is-import' : 'is-export'}">
         <i data-lucide="${esc(cfg.badgeIcon)}"></i>
         <span>${esc(cfg.badgeLabel)}</span>
       </span>`
    : `${cfg.badgeLabel ? `<span class="srx-scope-badge is-neutral"><i data-lucide="${esc(cfg.badgeIcon)}"></i><span>${esc(cfg.badgeLabel)}</span></span>` : ''}
       <div class="uwx-seg" id="srxFlowSeg" role="group" aria-label="Loại hình XNK">
         <button type="button" class="uwx-seg-item ${state.flowType === 'ALL' ? 'active' : ''}" data-flow="ALL">Tất cả</button>
         <button type="button" class="uwx-seg-item ${state.flowType === 'Import' ? 'active' : ''}" data-flow="Import">Nhập khẩu</button>
         <button type="button" class="uwx-seg-item ${state.flowType === 'Export' ? 'active' : ''}" data-flow="Export">Xuất khẩu</button>
       </div>`;

  const tabStripHtml = cfg.lockedTab
    ? ''
    : `
      <!-- 4. GENERAL LOOKUP TABS STRIP (Shipments & Trade Documents only) -->
      <div class="srx-tab-strip">
        <div class="srx-tabs" id="srxViewTabs">
          <button type="button" class="srx-tab ${state.activeTab === 'shipments' ? 'active' : ''}" data-tab="shipments">
            <i data-lucide="ship"></i>
            <span>Chứng từ &amp; Lô hàng</span>
            <span class="srx-tab-cnt" id="srxTabCntShipments">0</span>
          </button>
          <button type="button" class="srx-tab ${state.activeTab === 'documents' ? 'active' : ''}" data-tab="documents">
            <i data-lucide="file-text"></i>
            <span>Hóa đơn, Tờ khai &amp; B/L</span>
            <span class="srx-tab-cnt" id="srxTabCntDocs">0</span>
          </button>
        </div>

        <div id="srxDocKindWrap" style="display:${state.activeTab === 'documents' ? 'inline-flex' : 'none'}; align-items:center; gap:6px;">
          <select id="srxDocKindSelect" class="uwx-select srx-sub-select">
            <option value="ALL">Mọi loại chứng từ</option>
            <option value="CommercialInvoice" ${state.docKindFilter === 'CommercialInvoice' ? 'selected' : ''}>Commercial Invoice</option>
            <option value="CustomsDeclaration" ${state.docKindFilter === 'CustomsDeclaration' ? 'selected' : ''}>Tờ khai Hải quan</option>
            <option value="SalesContract">Sales Contract</option>
            <option value="PackingList">Packing List</option>
            <option value="BillOfLading">Vận đơn B/L</option>
          </select>
        </div>
      </div>
    `;

  container.innerHTML = `
    <div class="uwx-workspace ${esc(cfg.pageClass)}">
      <!-- 1. PRIMARY SINGLE-ROW SEARCH & SCOPE TOOLBAR -->
      <div class="uwx-toolbar srx-toolbar">
        <div class="uwx-tb-left">
          <div class="uwx-search srx-search-main">
            <i data-lucide="search"></i>
            <input type="text" id="srxKeywordInput" value="${esc(state.keyword)}" placeholder="${esc(cfg.searchPlaceholder)}" autocomplete="off">
            <button type="button" id="srxBtnClearKw" class="uwx-search-clear" title="Xóa từ khóa">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <span class="srx-sep" aria-hidden="true"></span>

          ${flowControlHtml}

          <button type="button" id="srxBtnToggleAdv" class="uwx-btn" title="Lọc theo khoảng số KG hoặc số tiền chính xác">
            <i data-lucide="sliders-horizontal"></i>
            <span>Lọc KG / Tiền</span>
            <span id="srxAdvBadge" class="srx-ms-badge" style="display:none;">0</span>
          </button>
        </div>

        <div class="uwx-tb-right">
          <select id="srxQuickSort" class="uwx-select" title="Sắp xếp kết quả tra cứu">
            <option value="date:desc">Ngày mới nhất</option>
            <option value="date:asc">Ngày cũ nhất</option>
            <option value="totalValue:desc">Trị giá cao → thấp</option>
            <option value="totalQuantity:desc">Sản lượng (kg) cao → thấp</option>
            <option value="shipmentCode:asc">Mã lô A → Z</option>
          </select>

          <button type="button" id="srxBtnExport" class="uwx-btn uwx-btn-primary" title="Xuất kết quả tra cứu 4 sheet ra Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span>Xuất Excel</span>
          </button>

          <button type="button" id="srxBtnRefresh" class="uwx-btn uwx-btn-icon" title="Nạp mới toàn bộ dữ liệu tra cứu">
            <i data-lucide="refresh-cw"></i>
          </button>
        </div>
      </div>

      <!-- 2. SECONDARY MULTI-DIMENSIONAL FILTER SUBBAR -->
      <div class="uwx-subbar srx-subbar">
        <div class="uwx-subbar-left">
          <!-- Multi-Select Partner Popover -->
          <div class="srx-ms-wrap" id="srxPartnerMsWrap">
            <button type="button" class="srx-ms-btn" id="srxPartnerMsBtn">
              <i data-lucide="building-2"></i>
              <span class="srx-ms-lbl" id="srxPartnerMsLbl">Tất cả ${esc(cfg.partnerNoun)}</span>
              <span class="srx-ms-badge" id="srxPartnerMsBadge" style="display:none;">0</span>
            </button>
            <div class="srx-ms-pop" id="srxPartnerMsPop">
              <div class="srx-ms-search">
                <input type="text" id="srxPartnerMsSearch" placeholder="Tìm nhanh ${esc(cfg.partnerNoun)}..." autocomplete="off">
              </div>
              <div class="srx-ms-actions">
                <button type="button" class="srx-ms-link" id="srxPartnerSelectAll">Chọn tất cả</button>
                <button type="button" class="srx-ms-link is-danger" id="srxPartnerClearAll">Bỏ chọn</button>
              </div>
              <div class="srx-ms-list" id="srxPartnerMsList"></div>
            </div>
          </div>

          <!-- Multi-Select Product Popover -->
          <div class="srx-ms-wrap" id="srxProductMsWrap">
            <button type="button" class="srx-ms-btn" id="srxProductMsBtn">
              <i data-lucide="package"></i>
              <span class="srx-ms-lbl" id="srxProductMsLbl">Tất cả Mặt hàng</span>
              <span class="srx-ms-badge" id="srxProductMsBadge" style="display:none;">0</span>
            </button>
            <div class="srx-ms-pop" id="srxProductMsPop">
              <div class="srx-ms-search">
                <input type="text" id="srxProductMsSearch" placeholder="Tìm nhanh mã SKU hoặc tên sợi..." autocomplete="off">
              </div>
              <div class="srx-ms-actions">
                <button type="button" class="srx-ms-link" id="srxProductSelectAll">Chọn tất cả</button>
                <button type="button" class="srx-ms-link is-danger" id="srxProductClearAll">Bỏ chọn</button>
              </div>
              <div class="srx-ms-list" id="srxProductMsList"></div>
            </div>
          </div>

          <select id="srxStatusSelect" class="uwx-select srx-sub-select" title="Lọc theo trạng thái lô hàng">
            <option value="ALL">Mọi trạng thái</option>
            ${Object.entries(SHIPMENT_STATUS_VI).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
          </select>

          <select id="srxChannelSelect" class="uwx-select srx-sub-select" title="Lọc theo phân luồng Hải quan">
            <option value="ALL">Mọi luồng HQ</option>
            <option value="1">Luồng Xanh (1)</option>
            <option value="2">Luồng Vàng (2)</option>
            <option value="3">Luồng Đỏ (3)</option>
          </select>

          <div class="uwx-date-range srx-date-range" id="srxDateBox" title="Lọc theo khoảng ngày chứng từ / lô hàng">
            <i data-lucide="calendar"></i>
            <input type="date" id="srxDateFrom" class="uwx-date-input" aria-label="Từ ngày">
            <span class="uwx-date-sep">→</span>
            <input type="date" id="srxDateTo" class="uwx-date-input" aria-label="Đến ngày">
          </div>

          <button type="button" class="uwx-preset-chip" data-preset="month">Tháng này</button>
          <button type="button" class="uwx-preset-chip" data-preset="quarter">Quý này</button>
          <button type="button" class="uwx-preset-chip" data-preset="year">Năm nay</button>
        </div>

        <div class="uwx-subbar-right">
          <button type="button" id="srxBtnReset" class="uwx-btn uwx-btn-xs" style="display:none;">
            <i data-lucide="rotate-ccw"></i>
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      <!-- 3. COLLAPSIBLE NUMERIC FILTER BAR (KG & AMOUNT) -->
      <div class="srx-adv-bar" id="srxAdvBar">
        <div class="srx-adv-group">
          <span class="srx-adv-lbl">Sản lượng (kg):</span>
          <input type="text" id="srxExactW" class="srx-adv-input" placeholder="Chính xác">
          <input type="text" id="srxMinW" class="srx-adv-input" placeholder="Từ kg">
          <span style="color:var(--text-muted);">→</span>
          <input type="text" id="srxMaxW" class="srx-adv-input" placeholder="Đến kg">
        </div>
        <span class="srx-sep" aria-hidden="true"></span>
        <div class="srx-adv-group">
          <span class="srx-adv-lbl">Trị giá lô / Invoice:</span>
          <input type="text" id="srxExactA" class="srx-adv-input" placeholder="Chính xác">
          <input type="text" id="srxMinA" class="srx-adv-input" placeholder="Từ tiền">
          <span style="color:var(--text-muted);">→</span>
          <input type="text" id="srxMaxA" class="srx-adv-input" placeholder="Đến tiền">
        </div>
        <button type="button" id="srxClearAdv" class="uwx-btn uwx-btn-xs">Xóa lọc số</button>
      </div>

      ${tabStripHtml}

      <!-- 5. SCROLLABLE DATA GRID -->
      <div class="uwx-table-scroll" id="srxTableScroll">
        <table class="uwx-table srx-table">
          <thead id="srxThead"></thead>
          <tbody id="srxTbody">
            <tr>
              <td colspan="12" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">Đang nạp chỉ mục tra cứu chứng từ, lô hàng &amp; lịch sử mặt hàng...</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 6. QUIET SINGLE-LINE LEDGER FOOTER -->
      <div class="uwx-ledger-foot" id="srxLedgerFoot"></div>

      <!-- 7. PAGINATION BAR -->
      <div id="srxPaginationBar"></div>
    </div>
  `;

  refreshIcons();

  let dataset = null;
  let lastComputed = { shipments: [], productGroups: [], partnerGroups: [], docsList: [] };

  const populateMultiSelectLists = () => {
    if (!dataset) return;

    // Partners options (strictly scoped to Suppliers / Customers on dedicated pages)
    const pMap = new Map();
    if (cfg.partnerScope !== 'customers') {
      dataset.suppliers.forEach(s => { if (s.companyName) pMap.set(s.companyName.toLowerCase(), { name: s.companyName, tag: 'NCC' }); });
    }
    if (cfg.partnerScope !== 'suppliers') {
      dataset.customers.forEach(c => { if (c.companyName) pMap.set(c.companyName.toLowerCase(), { name: c.companyName, tag: 'KH' }); });
    }
    dataset.shipments.forEach(s => {
      if (cfg.lockedFlow && s.type !== cfg.lockedFlow) return;
      if (s.partnerName && !pMap.has(s.partnerName.toLowerCase())) {
        pMap.set(s.partnerName.toLowerCase(), { name: s.partnerName, tag: s.type === 'Export' ? 'KH' : 'NCC' });
      }
    });
    const pOpts = Array.from(pMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'vi'));

    const pListEl = document.getElementById('srxPartnerMsList');
    const renderPartnerMs = (q = '') => {
      if (!pListEl) return;
      const ql = q.trim().toLowerCase();
      const filtered = pOpts.filter(o => !ql || o.name.toLowerCase().includes(ql));
      const selSet = new Set(state.partnerKeys.map(x => x.toLowerCase()));
      pListEl.innerHTML = filtered.length === 0
        ? `<div style="padding:12px; text-align:center; font-size:12px; color:var(--text-muted);">Không tìm thấy đối tác</div>`
        : filtered.map(o => `
          <label class="srx-ms-item">
            <input type="checkbox" value="${esc(o.name)}" ${selSet.has(o.name.toLowerCase()) ? 'checked' : ''}>
            <span class="srx-ms-item-txt" title="${esc(o.name)}">${esc(o.name)}</span>
            <span class="srx-ms-item-tag">${o.tag}</span>
          </label>
        `).join('');
      pListEl.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.addEventListener('change', () => {
          const val = cb.value;
          if (cb.checked) {
            if (!state.partnerKeys.includes(val)) state.partnerKeys.push(val);
          } else {
            state.partnerKeys = state.partnerKeys.filter(x => x.toLowerCase() !== val.toLowerCase());
          }
          syncMsTriggers();
          state.page = 1;
          renderView();
        });
      });
    };
    renderPartnerMs();
    document.getElementById('srxPartnerMsSearch')?.addEventListener('input', (e) => renderPartnerMs(e.target.value));
    document.getElementById('srxPartnerSelectAll')?.addEventListener('click', () => {
      state.partnerKeys = pOpts.map(o => o.name);
      renderPartnerMs(document.getElementById('srxPartnerMsSearch')?.value || '');
      syncMsTriggers();
      state.page = 1;
      renderView();
    });
    document.getElementById('srxPartnerClearAll')?.addEventListener('click', () => {
      state.partnerKeys = [];
      renderPartnerMs(document.getElementById('srxPartnerMsSearch')?.value || '');
      syncMsTriggers();
      state.page = 1;
      renderView();
    });

    // Products options
    const prodMap = new Map();
    dataset.products.forEach(p => { if (p.sku) prodMap.set(p.sku.toLowerCase(), { sku: p.sku, name: p.name || '' }); });
    dataset.shipments.forEach(s => s.items.forEach(it => {
      if (it.sku && !prodMap.has(it.sku.toLowerCase())) {
        prodMap.set(it.sku.toLowerCase(), { sku: it.sku, name: it.productName || '' });
      }
    }));
    const prodOpts = Array.from(prodMap.values()).sort((a, b) => a.sku.localeCompare(b.sku, 'vi'));

    const prodListEl = document.getElementById('srxProductMsList');
    const renderProductMs = (q = '') => {
      if (!prodListEl) return;
      const ql = q.trim().toLowerCase();
      const filtered = prodOpts.filter(o => !ql || `${o.sku} ${o.name}`.toLowerCase().includes(ql));
      const selSet = new Set(state.productKeys.map(x => x.toLowerCase()));
      prodListEl.innerHTML = filtered.length === 0
        ? `<div style="padding:12px; text-align:center; font-size:12px; color:var(--text-muted);">Không tìm thấy mặt hàng</div>`
        : filtered.map(o => `
          <label class="srx-ms-item">
            <input type="checkbox" value="${esc(o.sku)}" ${selSet.has(o.sku.toLowerCase()) ? 'checked' : ''}>
            <span class="srx-ms-item-txt" title="${esc(o.sku)} — ${esc(o.name)}"><strong>${esc(o.sku)}</strong> ${o.name ? `· ${esc(o.name)}` : ''}</span>
          </label>
        `).join('');
      prodListEl.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.addEventListener('change', () => {
          const val = cb.value;
          if (cb.checked) {
            if (!state.productKeys.includes(val)) state.productKeys.push(val);
          } else {
            state.productKeys = state.productKeys.filter(x => x.toLowerCase() !== val.toLowerCase());
          }
          syncMsTriggers();
          state.page = 1;
          renderView();
        });
      });
    };
    renderProductMs();
    document.getElementById('srxProductMsSearch')?.addEventListener('input', (e) => renderProductMs(e.target.value));
    document.getElementById('srxProductSelectAll')?.addEventListener('click', () => {
      state.productKeys = prodOpts.map(o => o.sku);
      renderProductMs(document.getElementById('srxProductMsSearch')?.value || '');
      syncMsTriggers();
      state.page = 1;
      renderView();
    });
    document.getElementById('srxProductClearAll')?.addEventListener('click', () => {
      state.productKeys = [];
      renderProductMs(document.getElementById('srxProductMsSearch')?.value || '');
      syncMsTriggers();
      state.page = 1;
      renderView();
    });
  };

  const syncMsTriggers = () => {
    const pCnt = state.partnerKeys.length;
    const pBtn = document.getElementById('srxPartnerMsBtn');
    const pLbl = document.getElementById('srxPartnerMsLbl');
    const pBdg = document.getElementById('srxPartnerMsBadge');
    if (pBtn) pBtn.classList.toggle('has-value', pCnt > 0);
    if (pLbl) pLbl.textContent = pCnt === 0 ? `Tất cả ${cfg.partnerNoun}` : (pCnt === 1 ? state.partnerKeys[0] : `${cfg.partnerNoun} đã chọn`);
    if (pBdg) { pBdg.style.display = pCnt > 0 ? 'inline-flex' : 'none'; pBdg.textContent = String(pCnt); }

    const prCnt = state.productKeys.length;
    const prBtn = document.getElementById('srxProductMsBtn');
    const prLbl = document.getElementById('srxProductMsLbl');
    const prBdg = document.getElementById('srxProductMsBadge');
    if (prBtn) prBtn.classList.toggle('has-value', prCnt > 0);
    if (prLbl) prLbl.textContent = prCnt === 0 ? 'Tất cả Mặt hàng' : (prCnt === 1 ? state.productKeys[0] : 'Mặt hàng đã chọn');
    if (prBdg) { prBdg.style.display = prCnt > 0 ? 'inline-flex' : 'none'; prBdg.textContent = String(prCnt); }

    const advCnt = [state.exactWeight, state.minWeight, state.maxWeight, state.exactAmount, state.minAmount, state.maxAmount].filter(Boolean).length;
    const advBdg = document.getElementById('srxAdvBadge');
    if (advBdg) { advBdg.style.display = advCnt > 0 ? 'inline-flex' : 'none'; advBdg.textContent = String(advCnt); }
  };

  const renderView = () => {
    if (!dataset) return;
    const shipments = filterShipments(dataset.shipments, state);
    const productGroups = buildProductGroups(shipments, state);
    const partnerGroups = buildPartnerGroups(shipments);
    const docsList = filterTradeDocuments(dataset.documentsIndex, shipments, state);
    lastComputed = { shipments, productGroups, partnerGroups, docsList };

    // Sync tab counters
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    setTxt('srxTabCntShipments', shipments.length);
    setTxt('srxTabCntProducts', productGroups.length);
    setTxt('srxTabCntPartners', partnerGroups.length);
    setTxt('srxTabCntDocs', docsList.length);

    // Sync clear/reset controls
    const clrKw = document.getElementById('srxBtnClearKw');
    if (clrKw) clrKw.style.display = state.keyword ? 'inline-flex' : 'none';
    const hasFilter = Boolean(
      state.keyword || (!cfg.lockedFlow && state.flowType !== 'ALL') || state.statusFilter !== 'ALL' ||
      state.channelFilter !== 'ALL' || state.dateFrom || state.dateTo ||
      state.partnerKeys.length || state.productKeys.length ||
      state.exactWeight || state.minWeight || state.maxWeight ||
      state.exactAmount || state.minAmount || state.maxAmount
    );
    const rstBtn = document.getElementById('srxBtnReset');
    if (rstBtn) rstBtn.style.display = hasFilter ? 'inline-flex' : 'none';

    const docKindWrap = document.getElementById('srxDocKindWrap');
    if (docKindWrap) docKindWrap.style.display = state.activeTab === 'documents' ? 'inline-flex' : 'none';

    document.querySelectorAll('.uwx-preset-chip').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-preset') === state.preset && Boolean(state.preset));
    });

    const thead = document.getElementById('srxThead');
    const tbody = document.getElementById('srxTbody');
    if (!thead || !tbody) return;

    const activeDataset = state.activeTab === 'shipments'
      ? shipments
      : state.activeTab === 'products'
        ? productGroups
        : state.activeTab === 'partners'
          ? partnerGroups
          : docsList;

    const sliced = sliceMisaPage(activeDataset, state.page, state.pageSize);
    state.page = sliced.page;

    if (state.activeTab === 'shipments') {
      renderShipmentsSearchTable({
        thead,
        tbody,
        pageItems: sliced.pageItems,
        state,
        onSort: (col) => {
          if (state.sortCol === col) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
          else { state.sortCol = col; state.sortDir = ['date', 'totalQuantity', 'totalValue'].includes(col) ? 'desc' : 'asc'; }
          renderView();
        },
        onToggleExpand: (id) => {
          if (state.expandedShipmentIds.has(id)) state.expandedShipmentIds.delete(id);
          else state.expandedShipmentIds.add(id);
          renderView();
        },
        onInspect: (id) => {
          const found = shipments.find(x => String(x.id) === String(id));
          if (found) openSearchShipmentDrawer(found);
        }
      });
    } else if (state.activeTab === 'products') {
      renderProductsSearchTable({
        thead,
        tbody,
        pageItems: sliced.pageItems,
        state,
        onToggleExpand: (k) => {
          if (state.expandedProductKeys.has(k)) state.expandedProductKeys.delete(k);
          else state.expandedProductKeys.add(k);
          renderView();
        }
      });
    } else if (state.activeTab === 'partners') {
      renderPartnersSearchTable({
        thead,
        tbody,
        pageItems: sliced.pageItems,
        state,
        onToggleExpand: (k) => {
          if (state.expandedPartnerKeys.has(k)) state.expandedPartnerKeys.delete(k);
          else state.expandedPartnerKeys.add(k);
          renderView();
        }
      });
    } else {
      renderDocumentsSearchTable({ thead, tbody, pageItems: sliced.pageItems });
    }

    // Quiet Ledger Footer Summary (Separate USD & VNĐ faithfully!)
    const foot = document.getElementById('srxLedgerFoot');
    if (foot) {
      const sumQty = shipments.reduce((a, s) => a + s.totalQuantity, 0);
      const sumUsd = shipments.reduce((a, s) => a + s.totalUsd, 0);
      const sumVnd = shipments.reduce((a, s) => a + s.totalVnd, 0);
      const sumTax = shipments.reduce((a, s) => a + s.customsTaxVnd, 0);
      foot.innerHTML = `
        <div class="uwx-ledger-metrics">
          <span class="uwx-ledger-metric">Khớp: <strong>${shipments.length} lô</strong> · <strong>${productGroups.length} mặt hàng</strong> · <strong>${partnerGroups.length} đối tác</strong></span>
          <span class="uwx-ledger-metric">Sản lượng: <strong>${fmtQty(sumQty)} kg</strong></span>
          ${sumUsd > 0 ? `<span class="uwx-ledger-metric is-out">Kim ngạch USD: <strong>$${fmtUsd(sumUsd)}</strong></span>` : ''}
          ${sumVnd > 0 ? `<span class="uwx-ledger-metric">Kim ngạch VNĐ: <strong>${fmtVnd(sumVnd)} ₫</strong></span>` : ''}
          ${sumTax > 0 ? `<span class="uwx-ledger-metric">Thuế HQ: <strong style="color:var(--amis-orange);">${fmtVnd(sumTax)} ₫</strong></span>` : ''}
        </div>
        <div style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp lô hàng để đối chiếu nhanh toàn bộ bộ chứng từ</div>
      `;
    }

    const labelMap = { shipments: 'lô hàng', products: 'mặt hàng sợi', partners: 'đối tác', documents: 'chứng từ' };
    renderMisaPagination('srxPaginationBar', {
      total: sliced.total,
      page: state.page,
      pageSize: state.pageSize,
      storageKey: 'xnk_search_page_size',
      label: labelMap[state.activeTab] || 'bản ghi',
      scrollTarget: '#srxTableScroll',
      onPageChange: (p) => { state.page = p; renderView(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderView(); }
    });
  };

  // ── Bind All Interactive Controls ──────────────────────────────────────────
  const kwInput = document.getElementById('srxKeywordInput');
  kwInput?.addEventListener('input', () => {
    state.keyword = kwInput.value || '';
    state.page = 1;
    renderView();
  });
  document.getElementById('srxBtnClearKw')?.addEventListener('click', () => {
    if (kwInput) kwInput.value = '';
    state.keyword = '';
    state.page = 1;
    renderView();
  });

  document.querySelectorAll('#srxFlowSeg .uwx-seg-item').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#srxFlowSeg .uwx-seg-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.flowType = btn.getAttribute('data-flow') || 'ALL';
      state.page = 1;
      renderView();
    });
  });

  document.getElementById('srxQuickSort')?.addEventListener('change', (e) => {
    const [col, dir] = String(e.target.value || 'date:desc').split(':');
    state.sortCol = col || 'date';
    state.sortDir = dir || 'desc';
    state.page = 1;
    renderView();
  });

  document.getElementById('srxBtnToggleAdv')?.addEventListener('click', () => {
    state.showAdv = !state.showAdv;
    document.getElementById('srxAdvBar')?.classList.toggle('open', state.showAdv);
  });

  [
    ['srxExactW', 'exactWeight'],
    ['srxMinW', 'minWeight'],
    ['srxMaxW', 'maxWeight'],
    ['srxExactA', 'exactAmount'],
    ['srxMinA', 'minAmount'],
    ['srxMaxA', 'maxAmount']
  ].forEach(([id, key]) => {
    document.getElementById(id)?.addEventListener('input', (e) => {
      state[key] = e.target.value || '';
      syncMsTriggers();
      state.page = 1;
      renderView();
    });
  });

  document.getElementById('srxClearAdv')?.addEventListener('click', () => {
    state.exactWeight = state.minWeight = state.maxWeight = '';
    state.exactAmount = state.minAmount = state.maxAmount = '';
    ['srxExactW', 'srxMinW', 'srxMaxW', 'srxExactA', 'srxMinA', 'srxMaxA'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    syncMsTriggers();
    state.page = 1;
    renderView();
  });

  // Popover toggles
  const pPop = document.getElementById('srxPartnerMsPop');
  const prPop = document.getElementById('srxProductMsPop');
  document.getElementById('srxPartnerMsBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    prPop?.classList.remove('open');
    pPop?.classList.toggle('open');
  });
  document.getElementById('srxProductMsBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    pPop?.classList.remove('open');
    prPop?.classList.toggle('open');
  });
  pPop?.addEventListener('click', e => e.stopPropagation());
  prPop?.addEventListener('click', e => e.stopPropagation());

  const onDocClick = () => {
    pPop?.classList.remove('open');
    prPop?.classList.remove('open');
  };
  document.addEventListener('click', onDocClick);
  searchCleanupFn = () => document.removeEventListener('click', onDocClick);

  document.getElementById('srxStatusSelect')?.addEventListener('change', (e) => {
    state.statusFilter = e.target.value || 'ALL';
    state.page = 1;
    renderView();
  });

  document.getElementById('srxChannelSelect')?.addEventListener('change', (e) => {
    state.channelFilter = e.target.value || 'ALL';
    state.page = 1;
    renderView();
  });

  document.getElementById('srxDocKindSelect')?.addEventListener('change', (e) => {
    state.docKindFilter = e.target.value || 'ALL';
    state.page = 1;
    renderView();
  });

  const fromEl = document.getElementById('srxDateFrom');
  const toEl = document.getElementById('srxDateTo');
  fromEl?.addEventListener('change', () => { state.dateFrom = fromEl.value || ''; state.preset = ''; state.page = 1; renderView(); });
  toEl?.addEventListener('change', () => { state.dateTo = toEl.value || ''; state.preset = ''; state.page = 1; renderView(); });

  document.querySelectorAll('.uwx-preset-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.getAttribute('data-preset');
      if (state.preset === p) {
        state.preset = '';
        state.dateFrom = '';
        state.dateTo = '';
      } else {
        const range = computePresetDateRange(p);
        state.preset = p;
        state.dateFrom = range.from;
        state.dateTo = range.to;
      }
      if (fromEl) fromEl.value = state.dateFrom;
      if (toEl) toEl.value = state.dateTo;
      state.page = 1;
      renderView();
    });
  });

  document.getElementById('srxBtnReset')?.addEventListener('click', () => {
    Object.assign(state, {
      keyword: '',
      flowType: cfg.lockedFlow || 'ALL',
      statusFilter: 'ALL',
      channelFilter: 'ALL',
      docKindFilter: 'ALL',
      dateFrom: '',
      dateTo: '',
      preset: '',
      partnerKeys: [],
      productKeys: [],
      exactWeight: '',
      minWeight: '',
      maxWeight: '',
      exactAmount: '',
      minAmount: '',
      maxAmount: '',
      page: 1
    });
    if (kwInput) kwInput.value = '';
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';
    ['srxStatusSelect', 'srxChannelSelect', 'srxDocKindSelect'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = 'ALL';
    });
    ['srxExactW', 'srxMinW', 'srxMaxW', 'srxExactA', 'srxMinA', 'srxMaxA'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    document.querySelectorAll('#srxFlowSeg .uwx-seg-item').forEach(b => b.classList.toggle('active', b.getAttribute('data-flow') === 'ALL'));
    populateMultiSelectLists();
    syncMsTriggers();
    renderView();
  });

  document.querySelectorAll('#srxViewTabs .srx-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#srxViewTabs .srx-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.activeTab = btn.getAttribute('data-tab') || 'shipments';
      state.page = 1;
      renderView();
    });
  });

  document.getElementById('srxBtnExport')?.addEventListener('click', () => exportSearchWorkbook(lastComputed));
  document.getElementById('srxBtnRefresh')?.addEventListener('click', async () => {
    dataset = await loadTradeDataset(true);
    populateMultiSelectLists();
    syncMsTriggers();
    renderView();
    toast('Đã nạp mới toàn bộ dữ liệu tra cứu', 'info');
  });

  // Initial Load
  try {
    dataset = await loadTradeDataset(false);
    populateMultiSelectLists();
    syncMsTriggers();
    renderView();
  } catch {
    const tbody = document.getElementById('srxTbody');
    if (tbody) tbody.innerHTML = `<tr><td colspan="12" class="uwx-empty-cell" style="color:var(--amis-red);">Không thể nạp dữ liệu tra cứu. Vui lòng thử lại.</td></tr>`;
  }
}

/**
 * IMEX N — Tổng Hợp & Đối Soát Giá Mua Vào / Giá Bán Ra (/pricing-summary)
 * Built on Canonical Master Data Workspace (.uwx-*) & Dedicated pricing-summary.css (.psm-*).
 * Features:
 * - 3 Synchronized Views: Matrix (Mua -> Bán), By Supplier, By Customer
 * - Native Currency Pricing (USD stays USD, VND stays VND — zero FX conversion)
 * - Slide-Over Portfolio Analytics Drawer powered by Apache ECharts 5
 * - Slide-Over Landed Cost & Net Profit Simulator per SKU pair (Native Currency + Container Qty)
 * - 3-Sheet Excel (.xlsx) Export & Clean A4 Landscape Print
 */
import { api, toast, openModal, closeModal } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';

const MIN_VISIBLE_COLS = 4;
const GROUP_MIN_VISIBLE_COLS = 3;
const COL_STORAGE_KEY = 'xnk_pricing_summary_cols_v3';
const SUP_COL_STORAGE_KEY = 'xnk_pricing_summary_sup_cols_v1';
const CUS_COL_STORAGE_KEY = 'xnk_pricing_summary_cus_cols_v1';

const DEFAULT_MATRIX_COLS = [
  { key: 'inputSku',           label: 'SKU đầu vào',               visible: true,  sortable: true,  width: '116px' },
  { key: 'inputName',          label: 'Tên hàng hóa mua',          visible: true,  sortable: true,  minWidth: '215px' },
  { key: 'supplierName',       label: 'Nhà cung cấp',              visible: true,  sortable: true,  minWidth: '175px' },
  { key: 'countryOfOrigin',    label: 'Xuất xứ',                   visible: true,  sortable: true,  width: '96px' },
  { key: 'buyPrice',           label: 'Giá mua vào',               visible: true,  sortable: true,  width: '108px', right: true },
  { key: 'outputSku',          label: 'Mã SP bán',                 visible: true,  sortable: true,  width: '108px' },
  { key: 'outputName',         label: 'Tên hàng bán ra',           visible: true,  sortable: true,  minWidth: '190px' },
  { key: 'customerName',       label: 'Khách hàng (Đầu ra)',       visible: true,  sortable: true,  minWidth: '175px' },
  { key: 'destinationCountry', label: 'Thị trường',                visible: true,  sortable: true,  width: '106px' },
  { key: 'customerType',       label: 'Phân loại KH & Luồng tiền', visible: false, sortable: true,  width: '162px' },
  { key: 'sellPrice',          label: 'Giá bán ra',                visible: true,  sortable: true,  width: '108px', right: true },
  { key: 'marginPct',          label: 'Biên độ / Chênh lệch',      visible: false, sortable: true,  width: '126px', right: true },
  { key: 'effectiveDate',      label: 'Hiệu lực',                  visible: true,  sortable: true,  width: '98px' },
];

const DEFAULT_SUPPLIER_COLS = [
  { key: 'supplierName',  label: 'Nhà cung cấp',             visible: true,  minWidth: '210px' },
  { key: 'country',       label: 'Xuất xứ',                  visible: true,  width: '120px' },
  { key: 'itemCount',     label: 'Số SP mua',                visible: true,  width: '108px', right: true },
  { key: 'customerCount', label: 'KH liên kết',              visible: true,  width: '116px', right: true },
  { key: 'avgMargin',     label: 'Biên gộp TB',              visible: false, width: '126px', right: true },
  { key: 'skuList',       label: 'Danh sách mã sợi mua vào', visible: true,  minWidth: '240px' },
];

const DEFAULT_CUSTOMER_COLS = [
  { key: 'customerName',  label: 'Khách hàng',      visible: true,  minWidth: '210px' },
  { key: 'customerType',  label: 'Phân loại KH',    visible: false, width: '130px' },
  { key: 'markets',       label: 'Thị trường xuất', visible: true,  minWidth: '150px' },
  { key: 'saleCount',     label: 'Số mã bán',       visible: true,  width: '108px', right: true },
  { key: 'supplierCount', label: 'Nguồn NCC',       visible: true,  width: '108px', right: true },
  { key: 'avgMargin',     label: 'Biên gộp TB',     visible: false, width: '132px', right: true },
];

const CUST_TYPE_LABELS = {
  ParentCompany: 'Công ty Mẹ',
  ForeignBuyer: 'Khách ngoại',
  Domestic: 'Nội địa'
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

function refreshIcons() {
  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
}

function loadSavedCols(storageKey = COL_STORAGE_KEY, defaults = DEFAULT_MATRIX_COLS, minCols = MIN_VISIBLE_COLS) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return defaults.map(c => ({ ...c }));
    const saved = JSON.parse(raw);
    const loaded = defaults.map(c => ({
      ...c,
      visible: typeof saved[c.key] === 'boolean' ? saved[c.key] : c.visible
    }));
    if (loaded.filter(c => c.visible).length < minCols) {
      return defaults.map(c => ({ ...c }));
    }
    return loaded;
  } catch {
    return defaults.map(c => ({ ...c }));
  }
}

function saveCols(cols, storageKey = COL_STORAGE_KEY) {
  try {
    const map = {};
    cols.forEach(c => { map[c.key] = c.visible; });
    localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {}
}

function formatCountryText(country) {
  if (!country || !String(country).trim() || country === '---') return '—';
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

function fmtPrice(val, currency = 'USD', maxDec = 4) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const num = Number(val);
  const curr = String(currency || 'USD').toUpperCase();
  if (curr === 'VND' || curr === 'VNĐ') {
    return `${Math.round(num).toLocaleString('vi-VN')} ₫`;
  }
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: maxDec })}`;
}

function fmtDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function getCustBadgeCls(type) {
  const t = String(type || '').trim();
  if (t === 'ParentCompany') return 'is-parent';
  if (t === 'ForeignBuyer') return 'is-foreign';
  if (t === 'Domestic') return 'is-domestic';
  return 'is-general';
}

function getSortSVG(activeCol, sortDir, colKey) {
  if (activeCol !== colKey) {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`;
  }
  return sortDir === 'asc'
    ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>`
    : `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
}

let activeChartInstances = [];
let docCleanupFn = null;

function disposeActiveCharts() {
  activeChartInstances.forEach(ch => {
    try { ch.dispose(); } catch {}
  });
  activeChartInstances = [];
}

export async function renderPricingSummary(container) {
  if (typeof docCleanupFn === 'function') {
    docCleanupFn();
    docCleanupFn = null;
  }
  disposeActiveCharts();

  const state = {
    keyword: '',
    supplierFilter: '',
    customerFilter: '',
    customerType: 'ALL',
    currencyFlow: 'ALL',
    mappingScope: 'ALL',       // 'ALL' | 'MAPPED' | 'UNMAPPED' | 'RISK'
    activeTab: 'matrix',       // 'matrix' | 'by-supplier' | 'by-customer'
    sortCol: 'inputSku',
    sortDir: 'asc',
    page: 1,
    pageSize: getMisaPageSize('xnk_pricing_summary_page_size', 20),
    cols: loadSavedCols(COL_STORAGE_KEY, DEFAULT_MATRIX_COLS, MIN_VISIBLE_COLS),
    supCols: loadSavedCols(SUP_COL_STORAGE_KEY, DEFAULT_SUPPLIER_COLS, GROUP_MIN_VISIBLE_COLS),
    cusCols: loadSavedCols(CUS_COL_STORAGE_KEY, DEFAULT_CUSTOMER_COLS, GROUP_MIN_VISIBLE_COLS),
    expandedSuppliers: new Set(),
    expandedCustomers: new Set(),
    expandAllGroups: false
  };

  const getActiveColConfig = () => {
    if (state.activeTab === 'by-supplier') {
      return {
        cols: state.supCols,
        defaults: DEFAULT_SUPPLIER_COLS,
        storageKey: SUP_COL_STORAGE_KEY,
        minCols: GROUP_MIN_VISIBLE_COLS,
        setCols: (next) => { state.supCols = next; }
      };
    }
    if (state.activeTab === 'by-customer') {
      return {
        cols: state.cusCols,
        defaults: DEFAULT_CUSTOMER_COLS,
        storageKey: CUS_COL_STORAGE_KEY,
        minCols: GROUP_MIN_VISIBLE_COLS,
        setCols: (next) => { state.cusCols = next; }
      };
    }
    return {
      cols: state.cols,
      defaults: DEFAULT_MATRIX_COLS,
      storageKey: COL_STORAGE_KEY,
      minCols: MIN_VISIBLE_COLS,
      setCols: (next) => { state.cols = next; }
    };
  };

  let purchasePrices = [];
  let salePrices = [];
  let suppliers = [];
  let customers = [];
  let productsMapBySku = new Map();

  container.innerHTML = `
    <div class="uwx-workspace">
      <div class="uwx-empty-cell" style="flex:1; display:flex; align-items:center; justify-content:center;">
        <div class="uwx-empty-box">
          <div class="spinner"></div>
          <span class="uwx-empty-sub">Đang tổng hợp ma trận giá mua vào &amp; giá bán ra theo NCC / Khách hàng…</span>
        </div>
      </div>
    </div>
  `;

  async function loadData() {
    const [ppRes, spRes, supRes, cusRes, prodRes] = await Promise.allSettled([
      api.get('/api/purchase-prices'),
      api.get('/api/sale-prices'),
      api.get('/api/suppliers?pageSize=500'),
      api.get('/api/customers?pageSize=500'),
      api.get('/api/products?pageSize=500')
    ]);
    const valOf = (res) => (res.status === 'fulfilled' ? (res.value?.data?.items || res.value?.data || []) : []);
    purchasePrices = valOf(ppRes);
    salePrices = valOf(spRes);
    suppliers = valOf(supRes);
    customers = valOf(cusRes);
    const prods = valOf(prodRes);
    productsMapBySku = new Map();
    prods.forEach(p => {
      if (p.sku) productsMapBySku.set(String(p.sku).trim().toUpperCase(), p);
    });
  }

  await loadData();

  const computeMargin = (buyVal, buyCurr, sellVal, sellCurr) => {
    const bCurr = String(buyCurr || 'USD').toUpperCase();
    const sCurr = String(sellCurr || 'USD').toUpperCase();
    const bNum = Number(buyVal || 0);
    const sNum = Number(sellVal || 0);

    if (bCurr === sCurr) {
      const diff = sNum - bNum;
      const pct = bNum > 0 ? (diff / bNum) * 100 : null;
      const sign = diff >= 0 ? '+' : '-';
      const diffDisplay = `${sign}${fmtPrice(Math.abs(diff), sCurr, 2)}`;
      return {
        diffDisplay,
        diffNum: diff,
        pct,
        sameCurrency: true
      };
    }

    return {
      diffDisplay: 'Khác tiền tệ',
      diffNum: null,
      pct: null,
      sameCurrency: false
    };
  };

  const buildAllDataset = () => {
    const mappedPurchaseIds = new Set(salePrices.map(s => String(s.purchasePriceId || '').toLowerCase()));

    const allRows = salePrices.map((s, idx) => {
      const m = computeMargin(s.inputUnitPrice, s.inputCurrency, s.unitPrice, s.currency);
      const inSku = s.inputProductSku || '---';
      const prodMeta = productsMapBySku.get(String(inSku).trim().toUpperCase()) || null;
      const isLoss = m.pct !== null && m.pct < 0;
      const isThin = m.pct !== null && m.pct >= 0 && m.pct < 3;

      return {
        _key: `map_${s.id || idx}`,
        kind: 'mapped',
        purchasePriceId: s.purchasePriceId,
        salePriceId: s.id,
        supplierName: s.inputSupplierName || 'Chưa gán NCC',
        countryOfOrigin: formatCountryText(s.inputCountryOfOrigin),
        rawOrigin: s.inputCountryOfOrigin || '',
        inputSku: inSku,
        inputName: s.inputProductName || '---',
        hsCode: prodMeta?.hsCode || '',
        buyPrice: Number(s.inputUnitPrice || 0),
        buyCurrency: String(s.inputCurrency || 'USD').toUpperCase(),
        customerName: s.customerName || 'Khách lẻ / Chung',
        customerType: s.customerType || '',
        destinationCountry: formatCountryText(s.destinationCountry),
        outputSku: s.outputSku || '---',
        outputName: s.outputProductName || s.outputSku || '---',
        sellPrice: Number(s.unitPrice || 0),
        sellCurrency: String(s.currency || 'USD').toUpperCase(),
        sameCurrency: m.sameCurrency,
        marginDisplay: m.diffDisplay,
        marginPct: m.pct,
        effectiveDate: s.effectiveDate,
        notes: s.notes || '',
        isLoss,
        isThin,
        isUnmapped: false
      };
    });

    purchasePrices.forEach((p, idx) => {
      if (!mappedPurchaseIds.has(String(p.id).toLowerCase())) {
        const bCurr = String(p.currency || 'USD').toUpperCase();
        const bVal = Number(p.unitPrice || 0);
        const prodMeta = productsMapBySku.get(String(p.productSku || '').trim().toUpperCase()) || null;
        allRows.push({
          _key: `unmap_${p.id || idx}`,
          kind: 'unmapped',
          purchasePriceId: p.id,
          salePriceId: null,
          supplierName: p.supplierName || 'Chưa gán NCC',
          countryOfOrigin: formatCountryText(p.countryOfOrigin),
          rawOrigin: p.countryOfOrigin || '',
          inputSku: p.productSku || '---',
          inputName: p.productName || '---',
          hsCode: prodMeta?.hsCode || '',
          buyPrice: bVal,
          buyCurrency: bCurr,
          customerName: '',
          customerType: '',
          destinationCountry: '—',
          outputSku: '',
          outputName: '',
          sellPrice: null,
          sellCurrency: '',
          sameCurrency: true,
          marginDisplay: '—',
          marginPct: null,
          effectiveDate: p.effectiveDate,
          notes: p.notes || '',
          isLoss: false,
          isThin: false,
          isUnmapped: true
        });
      }
    });

    return allRows;
  };

  const getFilteredDataset = () => {
    const allRows = buildAllDataset();
    const kw = state.keyword.trim().toLowerCase();

    // Base filters (supplier, customer, custType, currencyFlow, keyword)
    let scoped = allRows.filter(r => {
      if (state.supplierFilter && r.supplierName !== state.supplierFilter) return false;
      if (state.customerFilter) {
        if (r.kind === 'unmapped' || r.customerName !== state.customerFilter) return false;
      }
      if (state.customerType !== 'ALL') {
        if (r.kind === 'unmapped' || r.customerType !== state.customerType) return false;
      }
      if (state.currencyFlow !== 'ALL') {
        if (r.kind === 'unmapped') return false;
        const flow = `${r.buyCurrency}-${r.sellCurrency}`;
        if (flow !== state.currencyFlow) return false;
      }
      if (kw) {
        const hay = [
          r.supplierName, r.countryOfOrigin, r.inputSku, r.inputName, r.hsCode,
          r.customerName, r.destinationCountry, r.outputSku, r.outputName, r.notes
        ].join(' ').toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    // Mapping scope filter
    let rows = scoped.filter(r => {
      if (state.mappingScope === 'MAPPED' && r.kind !== 'mapped') return false;
      if (state.mappingScope === 'UNMAPPED' && r.kind !== 'unmapped') return false;
      if (state.mappingScope === 'RISK' && !(r.isLoss || r.isThin)) return false;
      return true;
    });

    // Sort matrix rows (native currency, zero FX conversion)
    if (state.sortCol) {
      rows.sort((a, b) => {
        const col = state.sortCol;
        if (col === 'buyPrice') {
          const currCmp = a.buyCurrency.localeCompare(b.buyCurrency);
          if (currCmp !== 0) return state.sortDir === 'asc' ? currCmp : -currCmp;
          return state.sortDir === 'asc' ? a.buyPrice - b.buyPrice : b.buyPrice - a.buyPrice;
        }
        if (col === 'sellPrice') {
          const sa = a.sellPrice ?? -Infinity;
          const sb = b.sellPrice ?? -Infinity;
          if (a.sellPrice !== null && b.sellPrice !== null && a.sellCurrency !== b.sellCurrency) {
            const currCmp = a.sellCurrency.localeCompare(b.sellCurrency);
            return state.sortDir === 'asc' ? currCmp : -currCmp;
          }
          return state.sortDir === 'asc' ? sa - sb : sb - sa;
        }
        if (col === 'marginPct') {
          const ma = a.marginPct ?? -999999;
          const mb = b.marginPct ?? -999999;
          return state.sortDir === 'asc' ? ma - mb : mb - ma;
        }
        if (col === 'effectiveDate') {
          const da = a.effectiveDate ? new Date(a.effectiveDate).getTime() : 0;
          const db = b.effectiveDate ? new Date(b.effectiveDate).getTime() : 0;
          return state.sortDir === 'asc' ? da - db : db - da;
        }
        const va = String(a[col] || '');
        const vb = String(b[col] || '');
        const cmp = va.localeCompare(vb, 'vi', { numeric: true });
        return state.sortDir === 'asc' ? cmp : -cmp;
      });
    }

    // Build Supplier Groups
    const supMap = new Map();
    purchasePrices.forEach(p => {
      const sName = p.supplierName || 'Chưa gán NCC';
      if (state.supplierFilter && sName !== state.supplierFilter) return;

      const linked = rows.filter(r => r.kind === 'mapped' && String(r.purchasePriceId).toLowerCase() === String(p.id).toLowerCase());
      const unmappedMatch = rows.find(r => r.kind === 'unmapped' && String(r.purchasePriceId).toLowerCase() === String(p.id).toLowerCase());

      if (linked.length === 0 && !unmappedMatch) return;

      if (!supMap.has(sName)) {
        supMap.set(sName, {
          supplierName: sName,
          country: formatCountryText(p.countryOfOrigin),
          items: [],
          linkedCustomerSet: new Set(),
          margins: [],
          unmappedCount: 0
        });
      }
      const g = supMap.get(sName);
      linked.forEach(r => {
        if (r.customerName) g.linkedCustomerSet.add(r.customerName);
        if (r.marginPct !== null && Number.isFinite(r.marginPct)) g.margins.push(r.marginPct);
      });
      if (linked.length === 0) g.unmappedCount++;
      g.items.push({ purchase: p, sales: linked });
    });
    const supGroups = Array.from(supMap.values()).sort((a, b) => a.supplierName.localeCompare(b.supplierName, 'vi'));

    // Build Customer Groups
    const cusMap = new Map();
    rows.filter(r => r.kind === 'mapped').forEach(r => {
      const cName = r.customerName || 'Khách lẻ / Chung';
      if (!cusMap.has(cName)) {
        cusMap.set(cName, {
          customerName: cName,
          customerType: r.customerType,
          customerTypeLabel: CUST_TYPE_LABELS[r.customerType] || r.customerType || '—',
          markets: new Set(),
          suppliers: new Set(),
          rows: []
        });
      }
      const g = cusMap.get(cName);
      if (r.destinationCountry && r.destinationCountry !== '—') g.markets.add(r.destinationCountry);
      if (r.supplierName) g.suppliers.add(r.supplierName);
      g.rows.push(r);
    });
    const cusGroups = Array.from(cusMap.values()).sort((a, b) => a.customerName.localeCompare(b.customerName, 'vi'));

    return { allRows, rows, supGroups, cusGroups };
  };

  const renderShell = () => {
    const supplierOpts = Array.from(new Set([
      ...suppliers.map(s => s.companyName || s.name),
      ...purchasePrices.map(p => p.supplierName)
    ].filter(Boolean))).sort((a, b) => a.localeCompare(b, 'vi'));

    const customerOpts = Array.from(new Set([
      ...customers.map(c => c.companyName || c.name),
      ...salePrices.map(s => s.customerName)
    ].filter(Boolean))).sort((a, b) => a.localeCompare(b, 'vi'));

    container.innerHTML = `
      <div class="uwx-workspace">
        <!-- 1. PRIMARY COMMAND & VIEW BAR -->
        <div class="uwx-toolbar">
          <div class="uwx-tb-left">
            <div class="uwx-seg" id="psViewTabs" role="group" aria-label="Chế độ xem tổng hợp giá">
              <button type="button" class="uwx-seg-item ${state.activeTab === 'matrix' ? 'active' : ''}" data-ps-tab="matrix">
                <span>Ma trận Mua → Bán</span>
                <span class="psm-seg-count" id="psCountMatrix">0</span>
              </button>
              <button type="button" class="uwx-seg-item ${state.activeTab === 'by-supplier' ? 'active' : ''}" data-ps-tab="by-supplier">
                <span>Theo Nhà cung cấp</span>
                <span class="psm-seg-count" id="psCountSuppliers">0</span>
              </button>
              <button type="button" class="uwx-seg-item ${state.activeTab === 'by-customer' ? 'active' : ''}" data-ps-tab="by-customer">
                <span>Theo Khách hàng</span>
                <span class="psm-seg-count" id="psCountCustomers">0</span>
              </button>
            </div>

            <span class="psm-tb-sep" aria-hidden="true"></span>

            <button type="button" class="uwx-btn" id="psOpenAnalyticsBtn" title="Mở biểu đồ phân tích biên lợi nhuận & rủi ro giá">
              <i data-lucide="bar-chart-3"></i>
              <span>Phân tích biểu đồ</span>
            </button>
          </div>

          <div class="uwx-tb-right">
            <div class="uwx-search">
              <i data-lucide="search"></i>
              <input type="text" id="psSearchInput" value="${esc(state.keyword)}" placeholder="Tìm mã SKU, tên sợi, NCC, KH…" aria-label="Tìm kiếm trong tổng hợp giá mua bán" autocomplete="off">
              <button type="button" id="psClearSearchBtn" class="uwx-search-clear ${state.keyword ? 'visible' : ''}" title="Xóa từ khóa" aria-label="Xóa từ khóa tìm kiếm">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <button type="button" class="uwx-btn" id="psToggleExpandBtn" style="display:${state.activeTab === 'matrix' ? 'none' : 'inline-flex'};" title="Mở rộng hoặc thu gọn toàn bộ nhóm">
              <i data-lucide="chevrons-up-down"></i>
              <span id="psToggleExpandLbl">${state.expandAllGroups ? 'Thu gọn' : 'Mở rộng'}</span>
            </button>

            <button type="button" class="uwx-btn uwx-btn-icon" id="psPrintBtn" title="In báo cáo đối soát bảng giá (A4 ngang)" aria-label="In báo cáo đối soát bảng giá">
              <i data-lucide="printer"></i>
            </button>

            <button type="button" class="uwx-btn uwx-btn-primary" id="psExportExcelBtn" title="Xuất báo cáo Excel 3 Sheet (.xlsx)">
              <i data-lucide="file-spreadsheet"></i>
              <span>Xuất Excel</span>
            </button>

            <button type="button" class="uwx-btn uwx-btn-icon" id="psRefreshBtn" title="Làm mới dữ liệu" aria-label="Làm mới tổng hợp bảng giá">
              <i data-lucide="refresh-cw"></i>
            </button>

            <div class="uwx-col-wrap" id="psColWrap">
              <button type="button" id="psColBtn" class="uwx-btn uwx-col-btn" title="Tùy chọn cột hiển thị" aria-label="Tùy chọn cột hiển thị" aria-expanded="false">
                <i data-lucide="columns-3"></i>
                <span>Cột</span>
                <span class="uwx-col-badge" id="psColBadge"></span>
              </button>
              <div class="uwx-col-popover" id="psColPopover" role="dialog" aria-label="Tùy chọn cột bảng tổng hợp giá">
                <div class="uwx-col-head">
                  <span id="psColHeadTitle">Cột hiển thị</span>
                  <button type="button" class="uwx-col-toggle-all" id="psAllColsBtn">Hiện tất cả</button>
                </div>
                <div class="uwx-col-list" id="psColList"></div>
                <div class="uwx-col-foot">
                  <button type="button" class="uwx-btn uwx-btn-xs" id="psResetColsBtn">Mặc định</button>
                  <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="psDoneColsBtn">Xong</button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 2. SECONDARY FILTER SUBBAR -->
        <div class="uwx-subbar">
          <div class="uwx-subbar-left">
            <select id="psSupplierSelect" class="uwx-select psm-sub-select" aria-label="Lọc theo Nhà cung cấp">
              <option value="">Tất cả Nhà cung cấp</option>
              ${supplierOpts.map(n => `<option value="${esc(n)}" ${state.supplierFilter === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}
            </select>

            <select id="psCustomerSelect" class="uwx-select psm-sub-select" aria-label="Lọc theo Khách hàng">
              <option value="">Tất cả Khách hàng</option>
              ${customerOpts.map(n => `<option value="${esc(n)}" ${state.customerFilter === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}
            </select>

            <select id="psCustTypeSelect" class="uwx-select psm-sub-select" aria-label="Lọc phân loại khách hàng">
              <option value="ALL" ${state.customerType === 'ALL' ? 'selected' : ''}>Mọi phân loại KH</option>
              <option value="ParentCompany" ${state.customerType === 'ParentCompany' ? 'selected' : ''}>Công ty Mẹ</option>
              <option value="ForeignBuyer" ${state.customerType === 'ForeignBuyer' ? 'selected' : ''}>Khách Nước Ngoài</option>
              <option value="Domestic" ${state.customerType === 'Domestic' ? 'selected' : ''}>Khách Nội Địa</option>
            </select>

            <select id="psFlowSelect" class="uwx-select psm-sub-select" aria-label="Lọc luồng tiền tệ">
              <option value="ALL" ${state.currencyFlow === 'ALL' ? 'selected' : ''}>Mọi luồng tiền</option>
              <option value="USD-USD" ${state.currencyFlow === 'USD-USD' ? 'selected' : ''}>USD → USD</option>
              <option value="USD-VND" ${state.currencyFlow === 'USD-VND' ? 'selected' : ''}>USD → VND</option>
              <option value="VND-USD" ${state.currencyFlow === 'VND-USD' ? 'selected' : ''}>VND → USD</option>
              <option value="VND-VND" ${state.currencyFlow === 'VND-VND' ? 'selected' : ''}>VND → VND</option>
            </select>

            <select id="psScopeSelect" class="uwx-select psm-sub-select" aria-label="Lọc trạng thái ánh xạ">
              <option value="ALL" ${state.mappingScope === 'ALL' ? 'selected' : ''}>Tất cả trạng thái</option>
              <option value="MAPPED" ${state.mappingScope === 'MAPPED' ? 'selected' : ''}>Đã ánh xạ giá bán</option>
              <option value="UNMAPPED" ${state.mappingScope === 'UNMAPPED' ? 'selected' : ''}>Chưa có giá bán</option>
              <option value="RISK" ${state.mappingScope === 'RISK' ? 'selected' : ''}>Biên âm / Mỏng (&lt;3%)</option>
            </select>
          </div>

          <div class="uwx-subbar-right">
            <button type="button" id="psResetBtn" class="uwx-btn uwx-btn-xs" style="display:none;" title="Đặt lại toàn bộ bộ lọc">
              <i data-lucide="rotate-ccw"></i>
              <span>Đặt lại</span>
            </button>
          </div>
        </div>

        <!-- 3. FULL-HEIGHT SCROLLABLE TABLE -->
        <div class="uwx-table-scroll" id="psTableScroll">
          <div id="psTableContainer"></div>
        </div>

        <!-- 4. QUIET SINGLE-LINE LEDGER FOOTER -->
        <div class="uwx-ledger-foot" id="psLedgerFoot"></div>

        <!-- 5. PAGINATION BAR -->
        <div id="psPaginationBar"></div>
      </div>
    `;

    refreshIcons();
    bindEvents();
    renderWorkspaceContent();
  };

  const renderMarginHtml = (r) => {
    if (r.kind === 'unmapped') {
      return `<span class="uwx-muted-dash">—</span>`;
    }
    if (!r.sameCurrency) {
      return `<span class="uwx-muted-dash" title="Giá mua (${esc(r.buyCurrency)}) và giá bán (${esc(r.sellCurrency)}) khác tiền tệ — tính theo nguyên tệ">${esc(r.buyCurrency)} / ${esc(r.sellCurrency)}</span>`;
    }
    if (r.marginPct === null || !Number.isFinite(r.marginPct)) {
      return `<span class="uwx-muted-dash">—</span>`;
    }
    const cls = r.isLoss ? 'is-loss' : r.isThin ? 'is-thin' : 'is-good';
    const pctTxt = `${r.marginPct >= 0 ? '+' : ''}${r.marginPct.toFixed(1)}%`;
    return `
      <div class="psm-margin-box">
        <span class="psm-margin-pill ${cls}" title="${r.isLoss ? 'Giá bán thấp hơn giá mua!' : r.isThin ? 'Biên lợi nhuận gộp mỏng (< 3%)' : 'Biên lợi nhuận gộp an toàn'}">
          ${pctTxt}
        </span>
        <span class="psm-margin-sub">${esc(r.marginDisplay)}</span>
      </div>
    `;
  };

  const renderWorkspaceContent = () => {
    const { allRows, rows, supGroups, cusGroups } = getFilteredDataset();

    // Update counts
    const countMat = document.getElementById('psCountMatrix');
    const countSup = document.getElementById('psCountSuppliers');
    const countCus = document.getElementById('psCountCustomers');
    if (countMat) countMat.textContent = rows.length;
    if (countSup) countSup.textContent = supGroups.length;
    if (countCus) countCus.textContent = cusGroups.length;

    const hasActiveFilter = Boolean(
      state.keyword ||
      state.supplierFilter ||
      state.customerFilter ||
      state.customerType !== 'ALL' ||
      state.currencyFlow !== 'ALL' ||
      state.mappingScope !== 'ALL'
    );
    const resetBtn = document.getElementById('psResetBtn');
    if (resetBtn) resetBtn.style.display = hasActiveFilter ? 'inline-flex' : 'none';

    const expBtn = document.getElementById('psToggleExpandBtn');
    const expLbl = document.getElementById('psToggleExpandLbl');
    if (expBtn) expBtn.style.display = state.activeTab === 'matrix' ? 'none' : 'inline-flex';
    if (expLbl) expLbl.textContent = state.expandAllGroups ? 'Thu gọn' : 'Mở rộng';

    const activeCfg = getActiveColConfig();
    const visActiveCount = activeCfg.cols.filter(c => c.visible).length;
    const colBadge = document.getElementById('psColBadge');
    const colBtnEl = document.getElementById('psColBtn');
    const colHeadTitle = document.getElementById('psColHeadTitle');
    if (colBadge) colBadge.textContent = `${visActiveCount}/${activeCfg.cols.length}`;
    if (colHeadTitle) colHeadTitle.textContent = `Cột hiển thị (tối thiểu ${activeCfg.minCols})`;
    if (colBtnEl) {
      const isCustomized = activeCfg.cols.some((c, i) => c.visible !== activeCfg.defaults[i].visible);
      colBtnEl.classList.toggle('is-customized', isCustomized);
    }

    // Render Ledger Summary Footer
    const mappedInView = rows.filter(r => r.kind === 'mapped');
    const unmappedInView = rows.filter(r => r.kind === 'unmapped');
    const lossInView = mappedInView.filter(r => r.isLoss).length;
    const thinInView = mappedInView.filter(r => r.isThin).length;
    const validMargins = mappedInView.map(r => r.marginPct).filter(p => p !== null && Number.isFinite(p));
    const avgMargin = validMargins.length
      ? validMargins.reduce((acc, v) => acc + v, 0) / validMargins.length
      : null;

    const footEl = document.getElementById('psLedgerFoot');
    if (footEl) {
      footEl.innerHTML = `
        <div class="uwx-ledger-metrics">
          <span class="uwx-ledger-metric">Đã ánh xạ: <strong>${mappedInView.length}</strong></span>
          <span class="uwx-ledger-metric">Chưa ánh xạ: <strong>${unmappedInView.length}</strong></span>
          <span class="uwx-ledger-metric ${avgMargin !== null && avgMargin >= 0 ? 'is-out' : ''}">
            Biên gộp TB: <strong>${avgMargin !== null ? `${avgMargin >= 0 ? '+' : ''}${avgMargin.toFixed(1)}%` : '—'}</strong>
          </span>
          <span class="uwx-ledger-metric">
            Bán lỗ / Biên mỏng: <strong style="color:${lossInView > 0 ? 'var(--amis-red)' : thinInView > 0 ? 'var(--amis-orange)' : 'var(--text-main)'};">${lossInView} lỗ · ${thinInView} mỏng</strong>
          </span>
        </div>
        <div class="psm-quick-links">
          <button type="button" class="psm-quick-link" id="psQuickGoBuy">Bảng Giá Mua →</button>
          <button type="button" class="psm-quick-link" id="psQuickGoSell">Bảng Giá Bán →</button>
        </div>
      `;
      document.getElementById('psQuickGoBuy')?.addEventListener('click', () => window.appNavigateTo?.('purchase-prices'));
      document.getElementById('psQuickGoSell')?.addEventListener('click', () => window.appNavigateTo?.('sale-prices'));
    }

    const host = document.getElementById('psTableContainer');
    if (!host) return;

    let currentTotal = 0;
    let currentLabel = 'bản ghi';

    if (state.activeTab === 'matrix') {
      currentTotal = rows.length;
      currentLabel = 'dòng đối soát';
      const visCols = state.cols.filter(c => c.visible);
      const sliced = sliceMisaPage(rows, state.page, state.pageSize);
      state.page = sliced.page;

      const theadHtml = `
        <thead>
          <tr>
            <th class="psm-col-stt">STT</th>
            ${visCols.map(col => {
              const st = [
                col.width ? `width:${col.width};` : '',
                col.minWidth ? `min-width:${col.minWidth};` : ''
              ].filter(Boolean).join(' ');
              return `
                <th class="${col.sortable ? 'is-sortable' : ''} ${col.right ? 'uwx-th-right' : ''}" data-sort-col="${col.key}" style="${st}">
                  <span class="uwx-th-content">
                    <span>${esc(col.label)}</span>
                    ${col.sortable ? `<span class="uwx-sort-ind ${state.sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(state.sortCol, state.sortDir, col.key)}</span>` : ''}
                  </span>
                </th>
              `;
            }).join('')}
            <th class="uwx-col-actions psm-col-actions">Thao tác</th>
          </tr>
        </thead>
      `;

      if (rows.length === 0) {
        host.innerHTML = `
          <table class="uwx-table psm-table">
            ${theadHtml}
            <tbody>
              <tr>
                <td colspan="${visCols.length + 2}" class="uwx-empty-cell">
                  <div class="uwx-empty-box">
                    <i data-lucide="inbox" style="width:28px;height:28px;opacity:0.45;"></i>
                    <span class="uwx-empty-title">Không có dòng đối soát giá nào phù hợp</span>
                    <span class="uwx-empty-sub">Thử thay đổi bộ lọc Nhà cung cấp, Khách hàng hoặc trạng thái ánh xạ</span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        `;
      } else {
        const tbodyRows = sliced.pageItems.map((r, idx) => {
          const cells = visCols.map(col => {
            switch (col.key) {
              case 'supplierName':
                return `
                  <td>
                    <div class="psm-partner-name">${esc(r.supplierName)}</div>
                  </td>
                `;
              case 'countryOfOrigin':
                return `<td>${r.countryOfOrigin !== '—' ? `<span class="uwx-spec-badge">${esc(r.countryOfOrigin)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
              case 'inputSku':
                return `<td><span class="psm-sku-in">${esc(r.inputSku)}</span></td>`;
              case 'inputName':
                return `<td><div class="psm-item-name">${esc(r.inputName)}</div></td>`;
              case 'buyPrice':
                return `<td class="uwx-num-cell"><span class="psm-money">${fmtPrice(r.buyPrice, r.buyCurrency, 2)}<small>/kg</small></span></td>`;
              case 'customerName':
                return `
                  <td>
                    ${r.kind === 'mapped'
                      ? `<div class="psm-partner-name">${esc(r.customerName)}</div>`
                      : `<span class="psm-unmapped-pill"><i data-lucide="alert-circle"></i><span>Chưa ánh xạ đầu ra</span></span>`}
                  </td>
                `;
              case 'destinationCountry':
                return `
                  <td>
                    ${r.kind === 'mapped' && r.destinationCountry !== '—'
                      ? `<span class="uwx-spec-badge">${esc(r.destinationCountry)}</span>`
                      : '<span class="uwx-muted-dash">—</span>'}
                  </td>
                `;
              case 'customerType':
                return `
                  <td>
                    ${r.kind === 'mapped'
                      ? `<div class="psm-partner-sub">
                           <span class="psm-cust-badge ${getCustBadgeCls(r.customerType)}">${esc(CUST_TYPE_LABELS[r.customerType] || r.customerType || '—')}</span>
                           <span class="psm-flow-tag">${esc(r.buyCurrency)} → ${esc(r.sellCurrency)}</span>
                         </div>`
                      : '<span class="uwx-muted-dash">—</span>'}
                  </td>
                `;
              case 'outputSku':
                return `
                  <td>
                    ${r.kind === 'mapped'
                      ? `<span class="psm-sku-out">${esc(r.outputSku)}</span>`
                      : `<button type="button" class="psm-map-cta" data-map-pp="${esc(r.purchasePriceId)}" title="Chuyển sang thiết lập giá bán cho mặt hàng này">
                           <i data-lucide="plus"></i>
                           <span>Áp giá bán</span>
                         </button>`}
                  </td>
                `;
              case 'outputName':
                return `
                  <td>
                    ${r.kind === 'mapped'
                      ? `<div class="psm-item-name">${esc(r.outputName || r.outputSku)}</div>`
                      : '<span class="uwx-muted-dash">—</span>'}
                  </td>
                `;
              case 'sellPrice':
                return `
                  <td class="uwx-num-cell">
                    ${r.sellPrice !== null
                      ? `<span class="psm-money is-sale">${fmtPrice(r.sellPrice, r.sellCurrency, 2)}<small>/kg</small></span>`
                      : '<span class="uwx-muted-dash">—</span>'}
                  </td>
                `;
              case 'marginPct':
                return `<td class="uwx-num-cell">${renderMarginHtml(r)}</td>`;
              case 'effectiveDate':
                return `<td><span class="uwx-mono-text">${fmtDate(r.effectiveDate)}</span></td>`;
              default:
                return `<td></td>`;
            }
          }).join('');

          return `
            <tr class="${r.isLoss ? 'psm-row-loss' : ''}" data-row-key="${esc(r._key)}">
              <td class="psm-col-stt">${(state.page - 1) * state.pageSize + idx + 1}</td>
              ${cells}
              <td class="uwx-col-actions psm-col-actions">
                <div class="uwx-action-group">
                  <button type="button" class="uwx-icon-btn" data-sim-key="${esc(r._key)}" title="Mô phỏng Giá vốn Landed Cost &amp; Lợi nhuận ròng">
                    <i data-lucide="calculator"></i>
                  </button>
                  <button type="button" class="uwx-icon-btn" data-upd-buy="${esc(r.purchasePriceId)}" title="Điều chỉnh giá mua vào">
                    <i data-lucide="package"></i>
                  </button>
                  ${r.kind === 'mapped' ? `
                    <button type="button" class="uwx-icon-btn" data-upd-sell="${esc(r.salePriceId)}" title="Điều chỉnh giá bán ra">
                      <i data-lucide="square-pen"></i>
                    </button>
                    <button type="button" class="uwx-icon-btn" data-hist-sell="${esc(r.salePriceId)}" title="Xem lịch sử giá bán">
                      <i data-lucide="history"></i>
                    </button>
                  ` : `
                    <button type="button" class="uwx-icon-btn" data-ov-buy="${esc(r.purchasePriceId)}" title="Xem chi tiết giá nhập">
                      <i data-lucide="eye"></i>
                    </button>
                  `}
                </div>
              </td>
            </tr>
          `;
        }).join('');

        host.innerHTML = `
          <table class="uwx-table psm-table">
            ${theadHtml}
            <tbody>${tbodyRows}</tbody>
          </table>
        `;
      }

      // Bind sort headers & row actions
      host.querySelectorAll('th.is-sortable').forEach(th => {
        th.addEventListener('click', () => {
          const col = th.getAttribute('data-sort-col');
          if (state.sortCol === col) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
          else { state.sortCol = col; state.sortDir = 'asc'; }
          renderWorkspaceContent();
        });
      });

      host.querySelectorAll('tr[data-row-key]').forEach(tr => {
        tr.addEventListener('dblclick', (e) => {
          if (e.target.closest('button')) return;
          const rowObj = rows.find(x => x._key === tr.getAttribute('data-row-key'));
          if (rowObj) openRowSimulatorDrawer(rowObj, allRows);
        });
      });

      host.querySelectorAll('[data-sim-key]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const rowObj = rows.find(x => x._key === btn.getAttribute('data-sim-key'));
          if (rowObj) openRowSimulatorDrawer(rowObj, allRows);
        });
      });
    } else if (state.activeTab === 'by-supplier') {
      currentTotal = supGroups.length;
      currentLabel = 'nhà cung cấp';
      const sliced = sliceMisaPage(supGroups, state.page, state.pageSize);
      state.page = sliced.page;

      if (supGroups.length === 0) {
        host.innerHTML = `
          <div class="uwx-empty-cell" style="padding:60px 24px;">
            <div class="uwx-empty-box">
              <i data-lucide="building-2" style="width:28px;height:28px;opacity:0.45;"></i>
              <span class="uwx-empty-title">Không có dữ liệu Nhà cung cấp phù hợp</span>
            </div>
          </div>
        `;
      } else {
        const visSupCols = state.supCols.filter(c => c.visible);
        const showSupMargin = state.supCols.some(c => c.key === 'avgMargin' && c.visible);
        const supColSpan = visSupCols.length + 2;

        host.innerHTML = `
          <table class="uwx-table psm-group-table">
            <thead>
              <tr>
                <th style="width:42px; text-align:center;"></th>
                <th style="width:46px; text-align:center;">STT</th>
                ${visSupCols.map(col => {
                  const st = [
                    col.width ? `width:${col.width};` : '',
                    col.minWidth ? `min-width:${col.minWidth};` : ''
                  ].filter(Boolean).join(' ');
                  return `<th class="${col.right ? 'uwx-th-right' : ''}" style="${st}">${esc(col.label)}</th>`;
                }).join('')}
              </tr>
            </thead>
            <tbody>
              ${sliced.pageItems.map((g, idx) => {
                const isOpen = state.expandAllGroups || state.expandedSuppliers.has(g.supplierName) || sliced.pageItems.length <= 2;
                const avgM = g.margins.length ? g.margins.reduce((s, x) => s + x, 0) / g.margins.length : null;
                const mCls = avgM === null ? '' : avgM < 0 ? 'is-loss' : avgM < 3 ? 'is-thin' : 'is-good';

                const supCells = visSupCols.map(col => {
                  switch (col.key) {
                    case 'supplierName':
                      return `
                        <td>
                          <div class="psm-partner-name">${esc(g.supplierName)}</div>
                          ${g.unmappedCount > 0 ? `<div class="psm-partner-sub" style="color:var(--amis-orange);">${g.unmappedCount} mã chưa có giá bán</div>` : ''}
                        </td>
                      `;
                    case 'country':
                      return `<td>${g.country !== '—' ? `<span class="uwx-spec-badge">${esc(g.country)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
                    case 'itemCount':
                      return `<td class="uwx-num-cell"><strong>${g.items.length}</strong></td>`;
                    case 'customerCount':
                      return `<td class="uwx-num-cell"><strong style="color:var(--brand-primary);">${g.linkedCustomerSet.size}</strong></td>`;
                    case 'avgMargin':
                      return `<td class="uwx-num-cell">${avgM !== null ? `<span class="psm-margin-pill ${mCls}">${avgM >= 0 ? '+' : ''}${avgM.toFixed(1)}%</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
                    case 'skuList':
                      return `
                        <td>
                          <div class="psm-sku-strip">
                            ${g.items.slice(0, 6).map(it => `<span class="psm-sku-chip"><strong>${esc(it.purchase.productSku)}</strong> ${fmtPrice(it.purchase.unitPrice, it.purchase.currency, 2)}</span>`).join('')}
                            ${g.items.length > 6 ? `<span class="psm-sku-chip">+${g.items.length - 6} mã</span>` : ''}
                          </div>
                        </td>
                      `;
                    default:
                      return `<td></td>`;
                  }
                }).join('');

                return `
                  <tr class="psm-parent-row" data-sup="${esc(g.supplierName)}">
                    <td style="text-align:center;">
                      <span class="psm-chevron ${isOpen ? 'is-open' : ''}"><i data-lucide="chevron-right"></i></span>
                    </td>
                    <td style="text-align:center;" class="uwx-mono-text">${(state.page - 1) * state.pageSize + idx + 1}</td>
                    ${supCells}
                  </tr>
                  <tr class="psm-nested-tr" style="display:${isOpen ? 'table-row' : 'none'};">
                    <td colspan="${supColSpan}">
                      <div class="psm-nested-wrap">
                        <table class="psm-nested-table">
                          <thead>
                            <tr>
                              <th style="width:116px;">SKU đầu vào</th>
                              <th>Tên hàng hóa mua</th>
                              <th style="width:125px; text-align:right;">Giá mua vào</th>
                              <th style="width:105px;">Hiệu lực</th>
                              <th>${showSupMargin ? 'Kênh khách hàng đầu ra &amp; Biên lợi nhuận' : 'Kênh khách hàng đầu ra'}</th>
                              <th style="width:70px; text-align:center;">Sửa</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${g.items.map(it => `
                              <tr>
                                <td><span class="psm-sku-in">${esc(it.purchase.productSku)}</span></td>
                                <td><strong>${esc(it.purchase.productName)}</strong></td>
                                <td class="uwx-num-cell"><span class="psm-money">${fmtPrice(it.purchase.unitPrice, it.purchase.currency, 2)}<small>/kg</small></span></td>
                                <td><span class="uwx-mono-text">${fmtDate(it.purchase.effectiveDate)}</span></td>
                                <td>
                                  ${it.sales.length ? `
                                    <div class="psm-nested-channel-list">
                                      ${it.sales.map(sp => `
                                        <div class="psm-nested-channel">
                                          <div>
                                            <strong>${esc(sp.customerName)}</strong>
                                            <span style="color:var(--text-muted);">(${esc(sp.destinationCountry)}) · Mã bán:</span>
                                            <span class="psm-sku-out">${esc(sp.outputSku)}</span>
                                          </div>
                                          <div style="display:inline-flex; align-items:center; gap:8px;">
                                            <span class="psm-money is-sale">${fmtPrice(sp.sellPrice, sp.sellCurrency, 2)}</span>
                                            ${showSupMargin ? (sp.marginPct !== null
                                              ? `<span class="psm-margin-pill ${sp.isLoss ? 'is-loss' : sp.isThin ? 'is-thin' : 'is-good'}">${sp.marginPct >= 0 ? '+' : ''}${sp.marginPct.toFixed(1)}%</span>`
                                              : `<span class="uwx-muted-dash">${!sp.sameCurrency ? `${esc(sp.buyCurrency)}/${esc(sp.sellCurrency)}` : '—'}</span>`) : ''}
                                            <button type="button" class="uwx-icon-btn" style="width:24px;height:24px;" data-upd-sell="${esc(sp.salePriceId)}" title="Điều chỉnh giá bán">
                                              <i data-lucide="square-pen"></i>
                                            </button>
                                          </div>
                                        </div>
                                      `).join('')}
                                    </div>
                                  ` : `
                                    <button type="button" class="psm-map-cta" data-map-pp="${esc(it.purchase.id)}">
                                      <i data-lucide="plus"></i>
                                      <span>Thiết lập giá bán đầu ra</span>
                                    </button>
                                  `}
                                </td>
                                <td style="text-align:center;">
                                  <button type="button" class="uwx-icon-btn" data-upd-buy="${esc(it.purchase.id)}" title="Điều chỉnh giá mua">
                                    <i data-lucide="package"></i>
                                  </button>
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

      host.querySelectorAll('.psm-parent-row[data-sup]').forEach(tr => {
        tr.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          const key = tr.getAttribute('data-sup');
          const next = tr.nextElementSibling;
          const chev = tr.querySelector('.psm-chevron');
          const show = next && next.style.display === 'none';
          if (next) next.style.display = show ? 'table-row' : 'none';
          if (chev) chev.classList.toggle('is-open', show);
          if (show) state.expandedSuppliers.add(key);
          else state.expandedSuppliers.delete(key);
        });
      });
    } else {
      currentTotal = cusGroups.length;
      currentLabel = 'khách hàng';
      const sliced = sliceMisaPage(cusGroups, state.page, state.pageSize);
      state.page = sliced.page;

      if (cusGroups.length === 0) {
        host.innerHTML = `
          <div class="uwx-empty-cell" style="padding:60px 24px;">
            <div class="uwx-empty-box">
              <i data-lucide="users" style="width:28px;height:28px;opacity:0.45;"></i>
              <span class="uwx-empty-title">Không có dữ liệu Khách hàng phù hợp</span>
            </div>
          </div>
        `;
      } else {
        const visCusCols = state.cusCols.filter(c => c.visible);
        const showCusMargin = state.cusCols.some(c => c.key === 'avgMargin' && c.visible);
        const cusColSpan = visCusCols.length + 2;

        host.innerHTML = `
          <table class="uwx-table psm-group-table">
            <thead>
              <tr>
                <th style="width:42px; text-align:center;"></th>
                <th style="width:46px; text-align:center;">STT</th>
                ${visCusCols.map(col => {
                  const st = [
                    col.width ? `width:${col.width};` : '',
                    col.minWidth ? `min-width:${col.minWidth};` : ''
                  ].filter(Boolean).join(' ');
                  return `<th class="${col.right ? 'uwx-th-right' : ''}" style="${st}">${esc(col.label)}</th>`;
                }).join('')}
              </tr>
            </thead>
            <tbody>
              ${sliced.pageItems.map((g, idx) => {
                const isOpen = state.expandAllGroups || state.expandedCustomers.has(g.customerName) || sliced.pageItems.length <= 2;
                const pcts = g.rows.map(r => r.marginPct).filter(p => p !== null && Number.isFinite(p));
                const avgP = pcts.length ? (pcts.reduce((s, x) => s + x, 0) / pcts.length) : null;
                const mCls = avgP === null ? '' : avgP < 0 ? 'is-loss' : avgP < 3 ? 'is-thin' : 'is-good';

                const cusCells = visCusCols.map(col => {
                  switch (col.key) {
                    case 'customerName':
                      return `<td><div class="psm-partner-name">${esc(g.customerName)}</div></td>`;
                    case 'customerType':
                      return `<td><span class="psm-cust-badge ${getCustBadgeCls(g.customerType)}">${esc(g.customerTypeLabel)}</span></td>`;
                    case 'markets':
                      return `<td>${esc(Array.from(g.markets).join(', ') || '—')}</td>`;
                    case 'saleCount':
                      return `<td class="uwx-num-cell"><strong style="color:var(--amis-green);">${g.rows.length}</strong></td>`;
                    case 'supplierCount':
                      return `<td class="uwx-num-cell"><strong>${g.suppliers.size}</strong></td>`;
                    case 'avgMargin':
                      return `<td class="uwx-num-cell">${avgP !== null ? `<span class="psm-margin-pill ${mCls}">${avgP >= 0 ? '+' : ''}${avgP.toFixed(1)}%</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
                    default:
                      return `<td></td>`;
                  }
                }).join('');

                return `
                  <tr class="psm-parent-row" data-cus="${esc(g.customerName)}">
                    <td style="text-align:center;">
                      <span class="psm-chevron ${isOpen ? 'is-open' : ''}"><i data-lucide="chevron-right"></i></span>
                    </td>
                    <td style="text-align:center;" class="uwx-mono-text">${(state.page - 1) * state.pageSize + idx + 1}</td>
                    ${cusCells}
                  </tr>
                  <tr class="psm-nested-tr" style="display:${isOpen ? 'table-row' : 'none'};">
                    <td colspan="${cusColSpan}">
                      <div class="psm-nested-wrap">
                        <table class="psm-nested-table">
                          <thead>
                            <tr>
                              <th style="width:105px;">Mã SP bán</th>
                              <th>Tên mặt hàng xuất bán</th>
                              <th style="width:120px; text-align:right;">Giá bán ra</th>
                              <th style="width:112px;">SKU đầu vào</th>
                              <th>Tên hàng hóa mua</th>
                              <th>Nhà cung cấp</th>
                              <th style="width:120px; text-align:right;">Giá mua gốc</th>
                              ${showCusMargin ? '<th style="width:130px; text-align:right;">Biên gộp</th>' : ''}
                              <th style="width:100px;">Hiệu lực</th>
                              <th style="width:86px; text-align:center;">Thao tác</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${g.rows.map(r => `
                              <tr>
                                <td><span class="psm-sku-out">${esc(r.outputSku)}</span></td>
                                <td><strong>${esc(r.outputName)}</strong></td>
                                <td class="uwx-num-cell"><span class="psm-money is-sale">${fmtPrice(r.sellPrice, r.sellCurrency, 2)}<small>/kg</small></span></td>
                                <td><span class="psm-sku-in">${esc(r.inputSku)}</span></td>
                                <td>${esc(r.inputName)}</td>
                                <td><strong>${esc(r.supplierName)}</strong> <span style="color:var(--text-muted);">(${esc(r.countryOfOrigin)})</span></td>
                                <td class="uwx-num-cell"><span class="psm-money">${fmtPrice(r.buyPrice, r.buyCurrency, 2)}<small>/kg</small></span></td>
                                ${showCusMargin ? `<td class="uwx-num-cell">${renderMarginHtml(r)}</td>` : ''}
                                <td><span class="uwx-mono-text">${fmtDate(r.effectiveDate)}</span></td>
                                <td style="text-align:center;">
                                  <div class="uwx-action-group" style="opacity:1;">
                                    <button type="button" class="uwx-icon-btn" data-upd-sell="${esc(r.salePriceId)}" title="Điều chỉnh giá bán">
                                      <i data-lucide="square-pen"></i>
                                    </button>
                                    <button type="button" class="uwx-icon-btn" data-hist-sell="${esc(r.salePriceId)}" title="Lịch sử giá bán">
                                      <i data-lucide="history"></i>
                                    </button>
                                  </div>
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

      host.querySelectorAll('.psm-parent-row[data-cus]').forEach(tr => {
        tr.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          const key = tr.getAttribute('data-cus');
          const next = tr.nextElementSibling;
          const chev = tr.querySelector('.psm-chevron');
          const show = next && next.style.display === 'none';
          if (next) next.style.display = show ? 'table-row' : 'none';
          if (chev) chev.classList.toggle('is-open', show);
          if (show) state.expandedCustomers.add(key);
          else state.expandedCustomers.delete(key);
        });
      });
    }

    // Common Cross-Module Action Delegates (works across Matrix, By-Supplier & By-Customer!)
    host.querySelectorAll('[data-upd-buy]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-upd-buy');
        if (id && window.xnkOpenUpdatePurchaseModal) window.xnkOpenUpdatePurchaseModal(id);
      });
    });

    host.querySelectorAll('[data-ov-buy]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-ov-buy');
        if (id && window.xnkOpenPurchaseSalesModal) window.xnkOpenPurchaseSalesModal(id);
      });
    });

    host.querySelectorAll('[data-upd-sell]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-upd-sell');
        if (id && window.xnkOpenUpdateSaleModal) window.xnkOpenUpdateSaleModal(id);
      });
    });

    host.querySelectorAll('[data-hist-sell]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-hist-sell');
        if (id && window.xnkOpenSaleHistoryModal) window.xnkOpenSaleHistoryModal(id);
      });
    });

    host.querySelectorAll('[data-map-pp]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sessionStorage.setItem('xnk_pending_price_context', JSON.stringify({ mode: 'sale' }));
        window.appNavigateTo?.('sale-prices');
      });
    });

    refreshIcons();

    renderMisaPagination('psPaginationBar', {
      total: currentTotal,
      page: state.page,
      pageSize: state.pageSize,
      storageKey: 'xnk_pricing_summary_page_size',
      label: currentLabel,
      scrollTarget: '#psTableScroll',
      onPageChange: (p) => { state.page = p; renderWorkspaceContent(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderWorkspaceContent(); }
    });
  };

  // ─── Drawer A: Portfolio Analytics (Apache ECharts 5) ───────────────────────
  const openPortfolioAnalyticsDrawer = () => {
    disposeActiveCharts();
    const { rows } = getFilteredDataset();
    const allMapped = rows.filter(r => r.kind === 'mapped');
    const mapped = allMapped.filter(r => r.marginPct !== null && Number.isFinite(r.marginPct));
    const crossCurrCount = allMapped.length - mapped.length;
    const unmapped = rows.filter(r => r.kind === 'unmapped');
    const lossRows = mapped.filter(r => r.isLoss);
    const thinRows = mapped.filter(r => r.isThin);
    const avgPct = mapped.length ? mapped.reduce((s, r) => s + r.marginPct, 0) / mapped.length : 0;

    const riskList = [...lossRows, ...thinRows, ...unmapped].slice(0, 12);

    const titleHtml = `
      <span class="psm-drw-head">
        <span class="psm-drw-badge">ECharts Analytics</span>
        <span class="psm-drw-title">Phân tích Biên lợi nhuận &amp; Rủi ro Bảng giá</span>
      </span>
    `;

    const content = `
      <div class="psm-drw-root">
        <div class="psm-kpi-strip">
          <div class="psm-kpi-box">
            <span class="psm-kpi-lbl">Cặp mã đã ánh xạ</span>
            <span class="psm-kpi-val is-primary">${allMapped.length}</span>
          </div>
          <div class="psm-kpi-box" title="${crossCurrCount > 0 ? `Tính trên ${mapped.length} cặp cùng nguyên tệ (${crossCurrCount} cặp khác tiền tệ không quy đổi)` : 'Biên lợi nhuận gộp bình quân theo nguyên tệ'}">
            <span class="psm-kpi-lbl">Biên lợi nhuận gộp TB</span>
            <span class="psm-kpi-val ${avgPct >= 3 ? 'is-good' : avgPct >= 0 ? 'is-warn' : 'is-danger'}">${mapped.length ? `${avgPct >= 0 ? '+' : ''}${avgPct.toFixed(1)}%` : '—'}</span>
          </div>
          <div class="psm-kpi-box">
            <span class="psm-kpi-lbl">Chưa ánh xạ giá bán</span>
            <span class="psm-kpi-val ${unmapped.length ? 'is-warn' : ''}">${unmapped.length}</span>
          </div>
          <div class="psm-kpi-box">
            <span class="psm-kpi-lbl">Bán lỗ / Biên mỏng (&lt;3%)</span>
            <span class="psm-kpi-val ${lossRows.length ? 'is-danger' : thinRows.length ? 'is-warn' : 'is-good'}">${lossRows.length} / ${thinRows.length}</span>
          </div>
        </div>

        <div class="psm-card">
          <div class="psm-card-title">
            <span class="psm-card-title-left">
              <i data-lucide="bar-chart-2"></i>
              <span>Biên lợi nhuận gộp (%) theo cặp Mã Mua → Mã Bán</span>
            </span>
            <span style="font-size:11px; color:var(--text-muted);">Tính trực tiếp theo nguyên tệ (USD / VND)</span>
          </div>
          <div id="psmChartMarginPairs" class="psm-chart-canvas"></div>
        </div>

        <div class="psm-card">
          <div class="psm-card-title">
            <span class="psm-card-title-left">
              <i data-lucide="pie-chart"></i>
              <span>Hiệu suất theo Phân loại Khách hàng</span>
            </span>
          </div>
          <div id="psmChartBySegment" class="psm-chart-canvas" style="height:210px;"></div>
        </div>

        ${riskList.length > 0 ? `
          <div class="psm-card">
            <div class="psm-card-title">
              <span class="psm-card-title-left">
                <i data-lucide="alert-triangle"></i>
                <span>Danh mục cần rà soát (${riskList.length})</span>
              </span>
            </div>
            <table class="psm-nested-table">
              <thead>
                <tr>
                  <th>Mã Mua → Bán</th>
                  <th>Đối tác</th>
                  <th style="text-align:right;">Tình trạng</th>
                </tr>
              </thead>
              <tbody>
                ${riskList.map(r => `
                  <tr>
                    <td>
                      <span class="psm-sku-in">${esc(r.inputSku)}</span>
                      ${r.kind === 'mapped' ? ` → <span class="psm-sku-out">${esc(r.outputSku)}</span>` : ''}
                    </td>
                    <td>${esc(r.kind === 'mapped' ? r.customerName : r.supplierName)}</td>
                    <td style="text-align:right;">
                      ${r.isLoss
                        ? `<span class="psm-margin-pill is-loss">Bán lỗ ${r.marginPct.toFixed(1)}%</span>`
                        : r.isThin
                        ? `<span class="psm-margin-pill is-thin">Biên mỏng +${r.marginPct.toFixed(1)}%</span>`
                        : `<span class="psm-unmapped-pill">Chưa có giá bán</span>`}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : ''}
      </div>
    `;

    const footer = `
      <div class="psm-drw-footer">
        <span style="font-size:12px; color:var(--text-muted);">Đang tính theo bộ lọc hiện hành (${rows.length} bản ghi)</span>
        <button type="button" class="uwx-btn" onclick="window.closeModal()">Đóng</button>
      </div>
    `;

    openModal(titleHtml, content, footer, { variant: 'drawer', width: '740px', staticBackdrop: false });
    refreshIcons();

    if (typeof window.echarts === 'undefined') return;

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textMuted = isDark ? '#94a3b8' : '#64748b';
    const borderCol = isDark ? '#334155' : '#e2e8f0';

    setTimeout(() => {
      // Chart 1: Top/Bottom 10 SKU Pair Margins
      const dom1 = document.getElementById('psmChartMarginPairs');
      if (dom1) {
        const ch1 = window.echarts.init(dom1);
        activeChartInstances.push(ch1);
        const sortedPairs = [...mapped].sort((a, b) => a.marginPct - b.marginPct).slice(0, 10);

        if (sortedPairs.length === 0) {
          dom1.innerHTML = `<div class="uwx-empty-box" style="height:100%;"><span class="uwx-empty-sub">Chưa có cặp giá đã ánh xạ để vẽ biểu đồ</span></div>`;
        } else {
          ch1.setOption({
            grid: { top: 10, right: 56, bottom: 22, left: 10, containLabel: true },
            tooltip: {
              trigger: 'axis',
              axisPointer: { type: 'shadow' },
              formatter: (params) => {
                const p = params[0];
                const d = sortedPairs[p.dataIndex];
                return `<strong>${esc(d.inputSku)} → ${esc(d.outputSku)}</strong><br/>KH: ${esc(d.customerName)}<br/>Biên gộp: <strong>${d.marginPct >= 0 ? '+' : ''}${d.marginPct.toFixed(2)}%</strong> (${esc(d.marginDisplay)})`;
              }
            },
            xAxis: {
              type: 'value',
              axisLabel: { color: textMuted, fontSize: 11, formatter: '{value}%' },
              splitLine: { lineStyle: { color: borderCol, type: 'dashed' } }
            },
            yAxis: {
              type: 'category',
              data: sortedPairs.map(d => `${d.inputSku} → ${d.outputSku}`),
              axisLabel: {
                color: textMuted,
                fontSize: 11,
                fontFamily: 'JetBrains Mono, monospace',
                formatter: (val) => {
                  const s = String(val || '');
                  return s.length > 26 ? `${s.slice(0, 14)}…${s.slice(-11)}` : s;
                }
              },
              axisLine: { lineStyle: { color: borderCol } }
            },
            series: [{
              type: 'bar',
              barMaxWidth: 18,
              data: sortedPairs.map(d => ({
                value: Number(d.marginPct.toFixed(2)),
                itemStyle: {
                  borderRadius: [0, 3, 3, 0],
                  color: d.isLoss
                    ? (isDark ? '#fb7185' : '#be123c')
                    : d.isThin
                      ? (isDark ? '#f59e0b' : '#b45309')
                      : (isDark ? '#2dd4bf' : '#0f766e')
                }
              })),
              label: {
                show: true,
                position: 'right',
                fontSize: 11,
                color: textMuted,
                formatter: ({ value }) => `${value >= 0 ? '+' : ''}${value}%`
              }
            }]
          });
        }
      }

      // Chart 2: Margin & Count by Customer Type
      const dom2 = document.getElementById('psmChartBySegment');
      if (dom2) {
        const ch2 = window.echarts.init(dom2);
        activeChartInstances.push(ch2);
        const segKeys = ['ParentCompany', 'ForeignBuyer', 'Domestic'];
        const segLabels = segKeys.map(k => CUST_TYPE_LABELS[k]);
        const segCounts = segKeys.map(k => allMapped.filter(r => r.customerType === k).length);
        const segAvgMargins = segKeys.map(k => {
          const list = mapped.filter(r => r.customerType === k);
          return list.length ? Number((list.reduce((s, x) => s + x.marginPct, 0) / list.length).toFixed(2)) : 0;
        });

        ch2.setOption({
          tooltip: { trigger: 'axis' },
          legend: { top: 0, textStyle: { color: textMuted, fontSize: 11 } },
          grid: { top: 32, right: 44, bottom: 24, left: 44 },
          xAxis: {
            type: 'category',
            data: segLabels,
            axisLabel: { color: textMuted, fontSize: 11.5 },
            axisLine: { lineStyle: { color: borderCol } }
          },
          yAxis: [
            {
              type: 'value',
              name: 'Số cặp',
              nameTextStyle: { color: textMuted, fontSize: 10 },
              axisLabel: { color: textMuted, fontSize: 11 },
              splitLine: { lineStyle: { color: borderCol, type: 'dashed' } }
            },
            {
              type: 'value',
              name: 'Biên TB (%)',
              nameTextStyle: { color: textMuted, fontSize: 10 },
              axisLabel: { color: textMuted, fontSize: 11, formatter: '{value}%' },
              splitLine: { show: false }
            }
          ],
          series: [
            {
              name: 'Số cặp mã',
              type: 'bar',
              barMaxWidth: 26,
              data: segCounts,
              itemStyle: { color: isDark ? '#4fa3e3' : '#16528e', borderRadius: [3, 3, 0, 0] }
            },
            {
              name: 'Biên gộp TB (%)',
              type: 'line',
              yAxisIndex: 1,
              smooth: 0.25,
              symbolSize: 6,
              data: segAvgMargins,
              itemStyle: { color: isDark ? '#2dd4bf' : '#0f766e' }
            }
          ]
        });
      }
    }, 60);
  };

  // ─── Drawer B: Landed Cost & Net Profit Simulator per SKU Row (Native Currency) ─
  const openRowSimulatorDrawer = (row) => {
    const simCurr = String(row.buyCurrency || 'USD').toUpperCase();
    const isVnd = simCurr === 'VND' || simCurr === 'VNĐ';
    const unitTag = isVnd ? '₫/kg' : '$/kg';
    const stepPrice = isVnd ? '100' : '0.01';
    const defaultFreight = isVnd ? 2000 : 0.08;
    const simSellInit = (row.sellPrice !== null && row.sameCurrency)
      ? row.sellPrice
      : (isVnd ? Math.round(row.buyPrice * 1.08) : Number((row.buyPrice * 1.08).toFixed(3)));

    const titleHtml = `
      <span class="psm-drw-head">
        <span class="psm-drw-badge">${esc(row.inputSku)}${row.outputSku ? ` → ${esc(row.outputSku)}` : ''}</span>
        <span class="psm-drw-title">Mô phỏng Landed Cost &amp; Lãi ròng (${esc(simCurr)})</span>
      </span>
    `;

    const content = `
      <div class="psm-drw-root">
        <div class="psm-flow-grid">
          <div class="psm-flow-side">
            <span style="font-size:11px; font-weight:700; text-transform:uppercase; color:var(--text-muted);">Đầu vào (Mua nguyên liệu)</span>
            <div><span class="psm-sku-in">${esc(row.inputSku)}</span> ${row.hsCode ? `<span class="uwx-mono-text">· HS ${esc(row.hsCode)}</span>` : ''}</div>
            <strong style="font-size:13px; color:var(--text-main);">${esc(row.inputName)}</strong>
            <span style="font-size:12px; color:var(--text-secondary);">NCC: <strong>${esc(row.supplierName)}</strong> (${esc(row.countryOfOrigin)})</span>
            <span class="psm-money" style="font-size:15px; color:var(--brand-primary); margin-top:2px;">${fmtPrice(row.buyPrice, row.buyCurrency, 4)}<small>/kg</small></span>
          </div>

          <div class="psm-flow-arrow">
            <i data-lucide="arrow-right" style="width:18px; height:18px;"></i>
          </div>

          <div class="psm-flow-side">
            <span style="font-size:11px; font-weight:700; text-transform:uppercase; color:var(--text-muted);">Đầu ra (Xuất bán)</span>
            ${row.kind === 'mapped' ? `
              <div><span class="psm-sku-out">${esc(row.outputSku)}</span> <span class="psm-cust-badge ${getCustBadgeCls(row.customerType)}">${esc(CUST_TYPE_LABELS[row.customerType] || row.customerType)}</span></div>
              <strong style="font-size:13px; color:var(--text-main);">${esc(row.outputName)}</strong>
              <span style="font-size:12px; color:var(--text-secondary);">KH: <strong>${esc(row.customerName)}</strong> (${esc(row.destinationCountry)})</span>
              <span class="psm-money is-sale" style="font-size:15px; color:var(--amis-green); margin-top:2px;">${fmtPrice(row.sellPrice, row.sellCurrency, 4)}<small>/kg</small></span>
            ` : `
              <span class="psm-unmapped-pill"><i data-lucide="alert-circle"></i><span>Chưa có giá bán chính thức</span></span>
              <span style="font-size:12px; color:var(--text-muted);">Bạn có thể nhập giá bán dự kiến bên dưới để tính thử biên lãi ròng trước khi chốt báo giá.</span>
            `}
          </div>
        </div>

        <div class="psm-card">
          <div class="psm-card-title">
            <span class="psm-card-title-left">
              <i data-lucide="calculator"></i>
              <span>Tham số giả lập Giá vốn tại kho (Landed Cost) &amp; Sản lượng (${esc(simCurr)})</span>
            </span>
          </div>

          ${row.kind === 'mapped' && !row.sameCurrency ? `
            <div style="font-size:12px; color:var(--text-muted); margin-bottom:10px;">
              Giá mua (${esc(row.buyCurrency)}) và giá bán (${esc(row.sellCurrency)}) khác đơn vị tiền tệ — đang mô phỏng theo nguyên tệ <strong>${esc(simCurr)}</strong>.
            </div>
          ` : ''}

          <div class="psm-sim-grid">
            <div class="psm-sim-field">
              <label>Giá bán dự kiến (${esc(simCurr)}/kg)</label>
              <input type="number" id="psmSimSellVal" class="psm-sim-input" step="${stepPrice}" min="0" value="${simSellInit}">
            </div>
            <div class="psm-sim-field">
              <label>Cước &amp; phí HQ (${unitTag})</label>
              <input type="number" id="psmSimFreight" class="psm-sim-input" step="${stepPrice}" min="0" value="${defaultFreight}">
            </div>
            <div class="psm-sim-field">
              <label>Thuế NK + CBPG (%)</label>
              <input type="number" id="psmSimDutyPct" class="psm-sim-input" step="0.1" min="0" max="100" value="0">
            </div>
            <div class="psm-sim-field">
              <label>Sản lượng lô (kg)</label>
              <input type="number" id="psmSimQtyKg" class="psm-sim-input" step="1000" min="1" value="20000">
            </div>
          </div>

          <div class="psm-sim-results">
            <div class="psm-sim-res-box">
              <span class="psm-sim-res-lbl">Giá vốn Landed Cost / kg</span>
              <span class="psm-sim-res-val" id="psmResLanded">—</span>
              <span class="psm-sim-res-sub" id="psmResLandedBase"></span>
            </div>
            <div class="psm-sim-res-box">
              <span class="psm-sim-res-lbl">Biên lãi ròng thực tế</span>
              <span class="psm-sim-res-val" id="psmResNetPct">0.0%</span>
              <span class="psm-sim-res-sub" id="psmResNetPerKg">—</span>
            </div>
            <div class="psm-sim-res-box">
              <span class="psm-sim-res-lbl">Tổng lãi ròng cả lô</span>
              <span class="psm-sim-res-val" id="psmResTotalProfit">—</span>
              <span class="psm-sim-res-sub" id="psmResTotalQty"></span>
            </div>
          </div>
        </div>
      </div>
    `;

    const footer = `
      <div class="psm-drw-footer">
        <div style="display:flex; gap:8px;">
          <button type="button" class="uwx-btn" id="psmSimBtnEditBuy">
            <i data-lucide="package"></i>
            <span>Sửa giá mua</span>
          </button>
          ${row.kind === 'mapped' ? `
            <button type="button" class="uwx-btn uwx-btn-primary" id="psmSimBtnEditSell">
              <i data-lucide="square-pen"></i>
              <span>Sửa giá bán</span>
            </button>
          ` : `
            <button type="button" class="uwx-btn uwx-btn-primary" id="psmSimBtnCreateSell">
              <i data-lucide="plus"></i>
              <span>Tạo giá bán</span>
            </button>
          `}
        </div>
        <button type="button" class="uwx-btn" onclick="window.closeModal()">Đóng</button>
      </div>
    `;

    openModal(titleHtml, content, footer, { variant: 'drawer', width: '680px', staticBackdrop: false });
    refreshIcons();

    const recalcSim = () => {
      const sellVal = Math.max(0, parseFloat(document.getElementById('psmSimSellVal')?.value) || 0);
      const freight = Math.max(0, parseFloat(document.getElementById('psmSimFreight')?.value) || 0);
      const dutyPct = Math.max(0, parseFloat(document.getElementById('psmSimDutyPct')?.value) || 0);
      const qtyKg = Math.max(1, parseFloat(document.getElementById('psmSimQtyKg')?.value) || 20000);

      const baseBuy = Number(row.buyPrice || 0);
      const dutyAmt = baseBuy * (dutyPct / 100);
      const landed = baseBuy + dutyAmt + freight;
      const netPerKg = sellVal - landed;
      const netPct = landed > 0 ? (netPerKg / landed) * 100 : 0;
      const totalProfit = netPerKg * qtyKg;

      const landedEl = document.getElementById('psmResLanded');
      const landedBaseEl = document.getElementById('psmResLandedBase');
      const netPctEl = document.getElementById('psmResNetPct');
      const netKgEl = document.getElementById('psmResNetPerKg');
      const totEl = document.getElementById('psmResTotalProfit');
      const totQtyEl = document.getElementById('psmResTotalQty');

      const fmtMoney = (v, dec = 3) => isVnd
        ? `${Math.round(v).toLocaleString('vi-VN')} ₫`
        : `$${v.toLocaleString('en-US', { minimumFractionDigits: Math.min(2, dec), maximumFractionDigits: dec })}`;

      if (landedEl) landedEl.textContent = fmtMoney(landed, 3);
      if (landedBaseEl) landedBaseEl.textContent = `Giá mua: ${fmtMoney(baseBuy, 3)} / kg`;
      if (netPctEl) {
        netPctEl.textContent = `${netPct >= 0 ? '+' : ''}${netPct.toFixed(2)}%`;
        netPctEl.style.color = netPct < 0 ? 'var(--amis-red)' : netPct < 3 ? 'var(--amis-orange)' : 'var(--amis-green)';
      }
      if (netKgEl) netKgEl.textContent = `${netPerKg >= 0 ? '+' : '-'}${fmtMoney(Math.abs(netPerKg), 3)} / kg`;
      if (totEl) {
        totEl.textContent = `${totalProfit >= 0 ? '+' : '-'}${fmtMoney(Math.abs(totalProfit), 2)}`;
        totEl.style.color = totalProfit < 0 ? 'var(--amis-red)' : 'var(--amis-green)';
      }
      if (totQtyEl) {
        totQtyEl.textContent = `Sản lượng: ${qtyKg.toLocaleString('vi-VN')} kg (${simCurr})`;
      }
    };

    ['psmSimSellVal', 'psmSimFreight', 'psmSimDutyPct', 'psmSimQtyKg'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', recalcSim);
    });
    recalcSim();

    document.getElementById('psmSimBtnEditBuy')?.addEventListener('click', () => {
      closeModal();
      window.xnkOpenUpdatePurchaseModal?.(row.purchasePriceId);
    });
    document.getElementById('psmSimBtnEditSell')?.addEventListener('click', () => {
      closeModal();
      window.xnkOpenUpdateSaleModal?.(row.salePriceId);
    });
    document.getElementById('psmSimBtnCreateSell')?.addEventListener('click', () => {
      closeModal();
      sessionStorage.setItem('xnk_pending_price_context', JSON.stringify({ mode: 'sale' }));
      window.appNavigateTo?.('sale-prices');
    });
  };

  // ─── Print A4 Landscape Report ──────────────────────────────────────────────
  const printReportA4 = () => {
    const { rows } = getFilteredDataset();
    if (!rows.length) {
      toast('Không có dữ liệu bảng giá để in!', 'warning');
      return;
    }
    const win = window.open('', '_blank', 'width=1120,height=780');
    if (!win) {
      toast('Trình duyệt đã chặn cửa sổ in. Vui lòng cho phép pop-up.', 'warning');
      return;
    }
    const nowStr = new Date().toLocaleString('vi-VN');
    win.document.write(`
      <!DOCTYPE html>
      <html lang="vi">
      <head>
        <meta charset="UTF-8">
        <title>Báo Cáo Đối Soát Giá Mua Vào & Bán Ra — IMEX N</title>
        <style>
          @page { size: A4 landscape; margin: 12mm; }
          body { font-family: Arial, sans-serif; font-size: 11px; color: #0f172a; margin: 0; }
          h1 { font-size: 16px; margin: 0 0 4px; text-transform: uppercase; }
          .meta { font-size: 11px; color: #475569; margin-bottom: 12px; display:flex; justify-content:space-between; }
          table { width: 100%; border-collapse: collapse; }
          th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
          th { background: #f1f5f9; font-weight: 700; font-size: 10.5px; }
          .num { text-align: right; font-family: Consolas, monospace; }
          .loss { color: #dc2626; font-weight: 700; }
          .pos { color: #047857; font-weight: 700; }
        </style>
      </head>
      <body>
        <h1>IMEX N — Báo Cáo Tổng Hợp &amp; Đối Soát Bảng Giá Mua / Bán</h1>
        <div class="meta">
          <span>Tổng số dòng: <strong>${rows.length}</strong> · Tính trực tiếp theo nguyên tệ (USD / VND)</span>
          <span>Ngày in: ${esc(nowStr)}</span>
        </div>
        <table>
          <thead>
            <tr>
              <th>STT</th>
              <th>Nhà cung cấp</th>
              <th>Xuất xứ</th>
              <th>Mã SP mua</th>
              <th class="num">Giá mua</th>
              <th>Khách hàng</th>
              <th>Phân loại / Thị trường</th>
              <th>Mã SP bán</th>
              <th class="num">Giá bán</th>
              <th class="num">Biên gộp</th>
              <th>Hiệu lực</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r, i) => `
              <tr>
                <td>${i + 1}</td>
                <td>${esc(r.supplierName)}</td>
                <td>${esc(r.countryOfOrigin)}</td>
                <td><strong>${esc(r.inputSku)}</strong></td>
                <td class="num">${fmtPrice(r.buyPrice, r.buyCurrency, 2)}</td>
                <td>${esc(r.kind === 'mapped' ? r.customerName : 'Chưa ánh xạ')}</td>
                <td>${esc(r.kind === 'mapped' ? `${CUST_TYPE_LABELS[r.customerType] || r.customerType} · ${r.destinationCountry}` : '—')}</td>
                <td>${esc(r.outputSku || '—')}</td>
                <td class="num">${r.sellPrice !== null ? fmtPrice(r.sellPrice, r.sellCurrency, 2) : '—'}</td>
                <td class="num ${r.marginPct === null ? '' : r.isLoss ? 'loss' : 'pos'}">${r.marginPct !== null ? `${r.marginPct >= 0 ? '+' : ''}${r.marginPct.toFixed(1)}%` : (!r.sameCurrency ? `${esc(r.buyCurrency)}/${esc(r.sellCurrency)}` : '—')}</td>
                <td>${fmtDate(r.effectiveDate)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <script>window.onload = () => { window.print(); };<\/script>
      </body>
      </html>
    `);
    win.document.close();
  };

  // ─── Bind Toolbar, Subbar & Column Picker Events ────────────────────────────
  const bindEvents = () => {
    document.getElementById('psOpenAnalyticsBtn')?.addEventListener('click', openPortfolioAnalyticsDrawer);
    document.getElementById('psPrintBtn')?.addEventListener('click', printReportA4);

    document.getElementById('psRefreshBtn')?.addEventListener('click', async () => {
      await loadData();
      renderShell();
      toast('Đã cập nhật bảng đối soát giá mua / bán mới nhất', 'success');
    });

    const searchInp = document.getElementById('psSearchInput');
    const clearSearchBtn = document.getElementById('psClearSearchBtn');
    let timer;
    searchInp?.addEventListener('input', (e) => {
      const val = e.target.value;
      clearSearchBtn?.classList.toggle('visible', val.trim().length > 0);
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.keyword = val;
        state.page = 1;
        renderWorkspaceContent();
      }, 150);
    });

    clearSearchBtn?.addEventListener('click', () => {
      if (searchInp) {
        searchInp.value = '';
        searchInp.focus();
      }
      clearSearchBtn.classList.remove('visible');
      state.keyword = '';
      state.page = 1;
      renderWorkspaceContent();
    });

    const bindSel = (id, key) => {
      document.getElementById(id)?.addEventListener('change', (e) => {
        state[key] = e.target.value;
        state.page = 1;
        renderWorkspaceContent();
      });
    };
    bindSel('psSupplierSelect', 'supplierFilter');
    bindSel('psCustomerSelect', 'customerFilter');
    bindSel('psCustTypeSelect', 'customerType');
    bindSel('psFlowSelect', 'currencyFlow');
    bindSel('psScopeSelect', 'mappingScope');

    document.getElementById('psToggleExpandBtn')?.addEventListener('click', () => {
      state.expandAllGroups = !state.expandAllGroups;
      if (!state.expandAllGroups) {
        state.expandedSuppliers.clear();
        state.expandedCustomers.clear();
      }
      renderWorkspaceContent();
    });

    document.getElementById('psResetBtn')?.addEventListener('click', () => {
      Object.assign(state, {
        keyword: '',
        supplierFilter: '',
        customerFilter: '',
        customerType: 'ALL',
        currencyFlow: 'ALL',
        mappingScope: 'ALL',
        page: 1
      });
      renderShell();
    });

    const colBtn = document.getElementById('psColBtn');
    const colPop = document.getElementById('psColPopover');
    const colList = document.getElementById('psColList');

    const closeColPop = () => {
      colPop?.classList.remove('open');
      colBtn?.setAttribute('aria-expanded', 'false');
    };

    container.querySelectorAll('[data-ps-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        closeColPop();
        state.activeTab = btn.getAttribute('data-ps-tab');
        state.page = 1;
        container.querySelectorAll('[data-ps-tab]').forEach(b => b.classList.toggle('active', b === btn));
        renderWorkspaceContent();
      });
    });

    // Column Visibility Popover (works across all 3 views with instant toggle)

    const renderColCheckboxes = () => {
      if (!colList) return;
      const cfg = getActiveColConfig();
      const headTitle = document.getElementById('psColHeadTitle');
      if (headTitle) headTitle.textContent = `Cột hiển thị (tối thiểu ${cfg.minCols})`;
      colList.innerHTML = cfg.cols.map(c => `
        <label class="uwx-col-option">
          <input type="checkbox" value="${esc(c.key)}" ${c.visible ? 'checked' : ''}>
          <span>${esc(c.label)}</span>
        </label>
      `).join('');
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
      const cfg = getActiveColConfig();
      const checked = Array.from(colList.querySelectorAll('input[type="checkbox"]:checked')).map(i => i.value);
      if (checked.length < cfg.minCols) {
        cb.checked = true;
        toast(`Cần hiển thị tối thiểu ${cfg.minCols} cột`, 'warning');
        return;
      }
      cfg.cols.forEach(c => { c.visible = checked.includes(c.key); });
      saveCols(cfg.cols, cfg.storageKey);
      renderWorkspaceContent();
    });

    document.getElementById('psAllColsBtn')?.addEventListener('click', () => {
      const cfg = getActiveColConfig();
      cfg.cols.forEach(c => { c.visible = true; });
      saveCols(cfg.cols, cfg.storageKey);
      renderColCheckboxes();
      renderWorkspaceContent();
    });

    document.getElementById('psResetColsBtn')?.addEventListener('click', () => {
      const cfg = getActiveColConfig();
      const fresh = cfg.defaults.map(c => ({ ...c }));
      cfg.setCols(fresh);
      saveCols(fresh, cfg.storageKey);
      renderColCheckboxes();
      renderWorkspaceContent();
    });

    document.getElementById('psDoneColsBtn')?.addEventListener('click', closeColPop);

    const onOutsideClick = (e) => {
      if (colPop?.classList.contains('open') && !e.target.closest('#psColWrap')) {
        closeColPop();
      }
    };
    const onEscKey = (e) => {
      if (e.key === 'Escape' && colPop?.classList.contains('open')) {
        closeColPop();
      }
    };
    const onPricingUpdated = async () => {
      if (!document.getElementById('psTableContainer')) return;
      await loadData();
      renderWorkspaceContent();
    };
    document.addEventListener('click', onOutsideClick);
    document.addEventListener('keydown', onEscKey);
    window.addEventListener('xnk:pricing-updated', onPricingUpdated);
    docCleanupFn = () => {
      document.removeEventListener('click', onOutsideClick);
      document.removeEventListener('keydown', onEscKey);
      window.removeEventListener('xnk:pricing-updated', onPricingUpdated);
    };
    window.registerRouteCleanup?.(() => {
      docCleanupFn?.();
      docCleanupFn = null;
    });

    // 3-Sheet Excel (.xlsx) Export
    document.getElementById('psExportExcelBtn')?.addEventListener('click', async () => {
      try { await window.ensureXlsx?.(); } catch {}
      if (typeof window.XLSX === 'undefined') {
        toast('Thư viện SheetJS chưa sẵn sàng.', 'error');
        return;
      }
      const { rows, supGroups, cusGroups } = getFilteredDataset();
      if (!rows.length) {
        toast('Không có dữ liệu bảng giá để xuất!', 'warning');
        return;
      }

      const wb = window.XLSX.utils.book_new();

      // Sheet 1: Matrix (Native Currency — No FX Conversion)
      const s1 = [
        ['STT', 'Nhà Cung Cấp', 'Xuất Xứ', 'Mã SP Mua', 'Tên SP Mua', 'Giá Mua Vào', 'Tiền Mua', 'Khách Hàng', 'Phân Loại KH', 'Thị Trường', 'Mã SP Bán', 'Tên SP Bán', 'Giá Bán Ra', 'Tiền Bán', 'Chênh Lệch', 'Biên Gộp (%)', 'Trạng Thái', 'Ngày Hiệu Lực'],
        ...rows.map((r, i) => [
          i + 1,
          r.supplierName,
          r.countryOfOrigin,
          r.inputSku,
          r.inputName,
          r.buyPrice,
          r.buyCurrency,
          r.kind === 'mapped' ? r.customerName : 'Chưa ánh xạ',
          CUST_TYPE_LABELS[r.customerType] || r.customerType || '',
          r.destinationCountry,
          r.outputSku || '',
          r.outputName || '',
          r.sellPrice ?? '',
          r.sellCurrency || '',
          r.marginDisplay,
          r.marginPct !== null ? Number(r.marginPct.toFixed(2)) : '',
          r.isUnmapped ? 'Chưa có giá bán' : !r.sameCurrency ? 'Khác tiền tệ' : r.isLoss ? 'Bán lỗ (<0%)' : r.isThin ? 'Biên mỏng (<3%)' : 'Bình thường',
          fmtDate(r.effectiveDate)
        ])
      ];
      const ws1 = window.XLSX.utils.aoa_to_sheet(s1);
      ws1['!cols'] = [
        { wch: 6 }, { wch: 26 }, { wch: 14 }, { wch: 14 }, { wch: 28 }, { wch: 14 }, { wch: 10 },
        { wch: 26 }, { wch: 15 }, { wch: 14 }, { wch: 14 }, { wch: 26 }, { wch: 14 }, { wch: 10 },
        { wch: 15 }, { wch: 13 }, { wch: 18 }, { wch: 14 }
      ];
      window.XLSX.utils.book_append_sheet(wb, ws1, 'Ma_Tran_Mua_Ban');

      // Sheet 2: By Supplier
      const s2 = [
        ['STT', 'Nhà Cung Cấp', 'Xuất Xứ', 'Tổng SP Mua', 'Chưa Ánh Xạ', 'Số KH Liên Kết', 'Biên Gộp TB (%)'],
        ...supGroups.map((g, i) => {
          const avg = g.margins.length ? Number((g.margins.reduce((s, x) => s + x, 0) / g.margins.length).toFixed(2)) : '';
          return [i + 1, g.supplierName, g.country, g.items.length, g.unmappedCount, g.linkedCustomerSet.size, avg];
        })
      ];
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(s2), 'Theo_Nha_Cung_Cap');

      // Sheet 3: By Customer
      const s3 = [
        ['STT', 'Khách Hàng', 'Phân Loại', 'Thị Trường Xuất', 'Số Mã Bán', 'Số Nguồn NCC', 'Biên Gộp TB (%)'],
        ...cusGroups.map((g, i) => {
          const pcts = g.rows.map(r => r.marginPct).filter(p => p !== null && Number.isFinite(p));
          const avg = pcts.length ? Number((pcts.reduce((s, x) => s + x, 0) / pcts.length).toFixed(2)) : '';
          return [i + 1, g.customerName, g.customerTypeLabel, Array.from(g.markets).join(', '), g.rows.length, g.suppliers.size, avg];
        })
      ];
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(s3), 'Theo_Khach_Hang');

      const fileName = `DoiSoat_GiaMuaBan_IMEX_${new Date().toISOString().slice(0, 10)}.xlsx`;
      window.XLSX.writeFile(wb, fileName);
      toast(`Đã xuất thành công 3 sheet Excel: ${fileName}`, 'success');
    });
  };

  renderShell();
}

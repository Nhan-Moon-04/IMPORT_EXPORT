/**
 * IMEX N — Danh Bạ Nhà Cung Cấp, Khách Hàng & Hãng Tàu / Forwarder
 * Routes: /partners-suppliers | /partners-customers | /forwarders
 * Built on Canonical Master Data Workspace (.uwx-*) & Dedicated partners.css (.ptn-*).
 *
 * Key UX Improvements:
 * - Zero redundant "Vai trò đối tác (Buyer / Supplier)" switcher inside form (automatically scoped to active module)
 * - Slide-Over Form Drawer with staticBackdrop: true (dragging text selection outside edges NEVER closes the form)
 * - Pixel-aligned columns, Quick Sort, Region Segmented Filter, Activity Filter, SheetJS Export & Profile History Drawer
 */
import { api, showToast, openModal, closeModal, showConfirm } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';
import {
  getCountriesCatalog,
  registerCountry,
  syncCountriesFromPartners,
  normalizeCountryName,
  parseDualInvoiceTag,
  buildDualInvoiceTag,
  inferDualInvoiceFromPaymentTerms,
  resolvePartnerInvoicePolicy
} from '../../core/tradeConfig.js';

const MIN_VISIBLE_COLS = 4;
const PT_COL_STORAGE_KEY = 'xnk_partners_col_config_v4';
const FW_STORAGE_KEY = 'xnk_forwarders_catalog_v1';

const DEFAULT_FORWARDERS = [
  { id: 'fw-cosco', code: 'COSCO', name: 'COSCO SHIPPING LINES CO., LTD', type: 'SHIPPING_LINE', contactPerson: 'Booking Desk VN', phone: '028 3823 9000', email: 'booking.sgn@coscon.com', trackingUrl: 'https://elines.coscoshipping.com', notes: 'Tuyến Thượng Hải / Ninh Ba / Thanh Đảo về Cát Lái & Hải Phòng' },
  { id: 'fw-sitc', code: 'SITC', name: 'SITC CONTAINER LINES', type: 'SHIPPING_LINE', contactPerson: 'Customer Service', phone: '028 3910 5588', email: 'cs.hcm@sitc.com', trackingUrl: 'https://www.sitcline.com', notes: 'Chuyên tuyến Intra-Asia (Trung Quốc, Đài Loan, Hàn Quốc, Nhật Bản)' },
  { id: 'fw-evergreen', code: 'EMC', name: 'EVERGREEN MARINE CORP.', type: 'SHIPPING_LINE', contactPerson: 'Docs Dept', phone: '028 3822 1234', email: 'sgn@evergreen-marine.com', trackingUrl: 'https://www.shipmentlink.com', notes: 'Tuyến Đài Loan (Kaohsiung/Keelung), Trung Quốc & Âu Mỹ' },
  { id: 'fw-one', code: 'ONE', name: 'OCEAN NETWORK EXPRESS (ONE)', type: 'SHIPPING_LINE', contactPerson: 'Import/Export Counter', phone: '028 3939 0100', email: 'vn.ofs.aigne@one-line.com', trackingUrl: 'https://ecomm.one-line.com', notes: 'Tuyến Nhật Bản, Hàn Quốc, Đông Nam Á' },
  { id: 'fw-wanhai', code: 'WHL', name: 'WAN HAI LINES LTD.', type: 'SHIPPING_LINE', contactPerson: 'Operations Team', phone: '028 3827 6868', email: 'whlsgn@wanhai.com', trackingUrl: 'https://www.wanhai.com', notes: 'Tuyến Đài Loan, Hoa Nam, Ấn Độ' }
];

const DEFAULT_PARTNER_COLS = [
  { key: 'code',          label: 'Mã đối tác',            visible: true,  sortable: true,  width: '124px' },
  { key: 'name',          label: 'Tên công ty & Địa chỉ', visible: true,  sortable: true,  minWidth: '235px' },
  { key: 'country',       label: 'Quốc gia',              visible: true,  sortable: true,  width: '116px' },
  { key: 'taxCode',       label: 'Mã số thuế',            visible: true,  sortable: true,  width: '118px' },
  { key: 'contactPerson', label: 'Người liên hệ (PIC)',   visible: true,  sortable: true,  minWidth: '185px' },
  { key: 'incoterm',      label: 'Incoterm',              visible: true,  sortable: true,  width: '86px',  align: 'center' },
  { key: 'paymentTerms',  label: 'Thanh toán & Tiền tệ',  visible: true,  sortable: true,  minWidth: '165px' },
  { key: 'shipments',     label: 'Lô hàng',               visible: true,  sortable: true,  width: '88px',  align: 'center' },
  { key: 'notes',         label: 'Ngân hàng / Ghi chú',   visible: false, sortable: false, minWidth: '175px' },
  { key: 'address',       label: 'Địa chỉ trụ sở',        visible: false, sortable: false, minWidth: '200px' }
];

// ── Module State ─────────────────────────────────────────────────────────────
let activePartnerTab = 'partners-suppliers';
let customersCache = [];
let suppliersCache = [];
let allShipmentsCache = [];
let docCleanupFn = null;

const ptState = {
  keyword: '',
  regionFilter: 'ALL',      // 'ALL' | 'INTL' | 'VN'
  countryFilter: 'ALL',
  incotermFilter: 'ALL',
  activityFilter: 'ALL',    // 'ALL' | 'ACTIVE' | 'EMPTY'
  sortCol: 'code',
  sortDir: 'asc',
  page: 1,
  pageSize: getMisaPageSize('xnk_partners_page_size', 20),
  cols: loadPartnerColumns()
};
let selectedPartnerIds = new Set();

const fwState = {
  keyword: '',
  typeFilter: 'ALL',
  sortCol: 'code',
  sortDir: 'asc',
  page: 1,
  pageSize: getMisaPageSize('xnk_forwarders_page_size', 20)
};
let selectedForwarderIds = new Set();

// ── Utilities ────────────────────────────────────────────────────────────────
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

function isVietnamCountry(country) {
  const c = (country || '').trim().toLowerCase();
  return c === 'vietnam' || c === 'việt nam' || c === 'vn' || c === 'viet nam';
}

function getSortSVG(activeCol, activeDir, colKey) {
  if (activeCol !== colKey) {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`;
  }
  return activeDir === 'asc'
    ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m18 15-6-6-6 6"/></svg>`
    : `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m6 9 6 6 6-6"/></svg>`;
}

function loadPartnerColumns() {
  try {
    const raw = localStorage.getItem(PT_COL_STORAGE_KEY);
    if (!raw) return DEFAULT_PARTNER_COLS.map(c => ({ ...c }));
    const saved = JSON.parse(raw);
    const loaded = DEFAULT_PARTNER_COLS.map(c => ({
      ...c,
      visible: typeof saved[c.key] === 'boolean' ? saved[c.key] : c.visible
    }));
    if (loaded.filter(c => c.visible).length < MIN_VISIBLE_COLS) {
      return DEFAULT_PARTNER_COLS.map(c => ({ ...c }));
    }
    return loaded;
  } catch {
    return DEFAULT_PARTNER_COLS.map(c => ({ ...c }));
  }
}

function savePartnerColumns(cols) {
  try {
    const map = {};
    cols.forEach(c => { map[c.key] = c.visible; });
    localStorage.setItem(PT_COL_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

function loadForwardersCatalog() {
  try {
    const raw = localStorage.getItem(FW_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return DEFAULT_FORWARDERS.map(f => ({ ...f }));
}

function saveForwardersCatalog(list) {
  try {
    localStorage.setItem(FW_STORAGE_KEY, JSON.stringify(list));
  } catch {}
}

function parsePartnerNotes(rawNotes) {
  const result = {
    partnerCode: '',
    currency: 'USD',
    defaultPort: '',
    bankInfo: '',
    dualInvoice: false,
    dualInvoiceExplicit: false,
    depositPercent: 30,
    tolerancePercent: 10,
    cleanNotes: ''
  };
  if (!rawNotes) return result;
  let text = String(rawNotes);

  const dualParsed = parseDualInvoiceTag(text);
  if (dualParsed.found) {
    result.dualInvoice = dualParsed.dualInvoice;
    result.dualInvoiceExplicit = true;
    result.depositPercent = dualParsed.depositPercent;
    result.tolerancePercent = dualParsed.tolerancePercent;
    text = dualParsed.stripped;
  }

  const codeMatch = text.match(/\[Mã:\s*([^\]]+)\]/i);
  if (codeMatch) {
    result.partnerCode = codeMatch[1].trim();
    text = text.replace(codeMatch[0], '');
  }
  const curMatch = text.match(/\[Tiền tệ:\s*([^\]]+)\]/i);
  if (curMatch) {
    result.currency = curMatch[1].trim();
    text = text.replace(curMatch[0], '');
  }
  const portMatch = text.match(/\[Cảng:\s*([^\]]+)\]/i);
  if (portMatch) {
    result.defaultPort = portMatch[1].trim();
    text = text.replace(portMatch[0], '');
  }
  const bankMatch = text.match(/\[Ngân hàng:\s*([^\]]+)\]/i);
  if (bankMatch) {
    result.bankInfo = bankMatch[1].trim();
    text = text.replace(bankMatch[0], '');
  }
  result.cleanNotes = text.replace(/^\s*\|\s*|\s*\|\s*$/g, '').trim();
  return result;
}

function buildPartnerNotes({ partnerCode, isCustomer, currency, defaultPort, bankInfo, dualInvoice, depositPercent, tolerancePercent, cleanNotes }) {
  const parts = [];
  if (isCustomer && partnerCode) parts.push(`[Mã: ${partnerCode}]`);
  if (currency && currency !== 'USD') parts.push(`[Tiền tệ: ${currency}]`);
  if (defaultPort) parts.push(`[Cảng: ${defaultPort}]`);
  if (bankInfo) parts.push(`[Ngân hàng: ${bankInfo}]`);
  const dualTag = buildDualInvoiceTag({ dualInvoice, depositPercent, tolerancePercent });
  if (dualTag) parts.push(dualTag);
  if (cleanNotes) parts.push(cleanNotes);
  return parts.join(' ').trim() || null;
}

function normalizePartnerDto(item, type, index) {
  const meta = parsePartnerNotes(item.notes);
  const isCust = type === 'CUSTOMER';
  const fallbackPrefix = isCust ? 'KH' : 'NCC';
  const fallbackCode = `${fallbackPrefix}-${String(index + 1).padStart(3, '0')}`;
  const rawCode = item.tradeName || item.code || meta.partnerCode || fallbackCode;

  return {
    id: item.id,
    type,
    code: rawCode,
    name: item.companyName || item.name || '—',
    companyName: item.companyName || item.name || '—',
    tradeName: item.tradeName || rawCode,
    country: item.country || (isCust ? 'Vietnam' : 'China'),
    taxCode: item.taxCode || '',
    address: item.address || '',
    contactPerson: item.contactPerson || '',
    phone: item.phone || '',
    fax: item.fax || '',
    email: item.email || '',
    bankAccount: item.bankAccount || '',
    bankName: item.bankName || '',
    bankAddress: item.bankAddress || '',
    representative: item.representative || '',
    defaultIncoterm: item.deliveryTerm || item.defaultIncoterm || '',
    deliveryTerm: item.deliveryTerm || item.defaultIncoterm || '',
    defaultPortOfDestination: item.defaultPortOfDestination || meta.defaultPort || '',
    defaultShippingTerm: item.defaultShippingTerm || '',
    contractArt2Title: item.contractArt2Title || '',
    contractArt2Body: item.contractArt2Body || '',
    contractArt3Title: item.contractArt3Title || '',
    contractArt3Body: item.contractArt3Body || '',
    contractArt4Title: item.contractArt4Title || '',
    contractArt4Body: item.contractArt4Body || '',
    paymentTerms: item.paymentTerms || '',
    shipmentCount: item.shipmentCount ?? 0,
    notes: item.notes || '',
    createdAt: item.createdAt || ''
  };
}

function generateSuggestedPartnerCode(type) {
  const isCust = type === 'CUSTOMER';
  const prefix = isCust ? 'KH' : 'NCC';
  const year = new Date().getFullYear();
  const list = isCust ? customersCache : suppliersCache;
  const nextIndex = String(list.length + 1).padStart(3, '0');
  const candidate = `${prefix}-${year}-${nextIndex}`;
  const exists = list.some(p => (p.code || '').toUpperCase() === candidate);
  if (!exists) return candidate;
  return `${prefix}-${year}-${Math.floor(100 + Math.random() * 900)}`;
}

// ── Main Entry Point ─────────────────────────────────────────────────────────
export async function renderPartners(container, subTab = 'partners-suppliers') {
  if (typeof docCleanupFn === 'function') {
    docCleanupFn();
    docCleanupFn = null;
  }

  activePartnerTab = subTab || 'partners-suppliers';

  try {
    const [custRes, supRes, shipRes] = await Promise.all([
      api.get('/api/customers?page=1&pageSize=500').catch(() => ({ data: { items: [] } })),
      api.get('/api/suppliers?page=1&pageSize=500').catch(() => ({ data: { items: [] } })),
      api.get('/api/shipments?page=1&pageSize=500').catch(() => ({ data: { items: [] } }))
    ]);

    const rawCusts = Array.isArray(custRes?.data) ? custRes.data : (custRes?.data?.items || []);
    const rawSups = Array.isArray(supRes?.data) ? supRes.data : (supRes?.data?.items || []);
    allShipmentsCache = Array.isArray(shipRes?.data) ? shipRes.data : (shipRes?.data?.items || []);

    customersCache = rawCusts.map((c, idx) => normalizePartnerDto(c, 'CUSTOMER', idx));
    suppliersCache = rawSups.map((s, idx) => normalizePartnerDto(s, 'SUPPLIER', idx));
  } catch {
    customersCache = [];
    suppliersCache = [];
    allShipmentsCache = [];
  }

  if (activePartnerTab === 'forwarders') {
    await renderForwardersWorkspace(container);
  } else {
    syncCountriesFromPartners([...suppliersCache, ...customersCache]);
    const typeFilter = activePartnerTab === 'partners-customers' ? 'CUSTOMER' : 'SUPPLIER';
    await renderPartnersWorkspace(container, typeFilter);
  }
}

// ============================================================================
// 1. DANH BẠ NHÀ CUNG CẤP & KHÁCH HÀNG (.uwx-workspace + .ptn-*)
// ============================================================================
async function renderPartnersWorkspace(container, typeFilter) {
  const isCustomer = typeFilter === 'CUSTOMER';
  const entityLabel = isCustomer ? 'Khách hàng' : 'Nhà cung cấp';
  const currentTypeList = isCustomer ? customersCache : suppliersCache;

  // Map shipments linked to each partner
  const shipmentMap = new Map();
  currentTypeList.forEach(p => {
    const pNameLow = (p.name || '').trim().toLowerCase();
    const matched = allShipmentsCache.filter(s => {
      if (isCustomer && s.customerId === p.id) return true;
      if (!isCustomer && s.supplierId === p.id) return true;
      const sName = ((isCustomer ? s.customerName : s.supplierName) || '').trim().toLowerCase();
      return sName && sName === pNameLow;
    });
    shipmentMap.set(p.id, matched);
  });

  const validIds = new Set(currentTypeList.map(p => p.id));
  for (const id of Array.from(selectedPartnerIds)) {
    if (!validIds.has(id)) selectedPartnerIds.delete(id);
  }

  const uniqueCountries = Array.from(new Set(currentTypeList.map(p => (p.country || '').trim()).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'vi'));

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- 1. SINGLE-ROW COMMAND, SORT & SEARCH TOOLBAR -->
      <div class="uwx-toolbar ptn-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="ptnBtnAdd" class="uwx-btn uwx-btn-primary">
            <i data-lucide="plus"></i>
            <span>Thêm ${entityLabel}</span>
          </button>

          <span id="ptnSelChip" class="uwx-sel-chip" style="display:none;">
            <span id="ptnSelText">1 đã chọn</span>
            <button type="button" id="ptnBtnClearSel" title="Bỏ chọn">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </span>

          <button type="button" id="ptnBtnView" class="uwx-btn" disabled title="Xem hồ sơ chi tiết &amp; lịch sử lô hàng">
            <i data-lucide="eye"></i>
            <span>Xem hồ sơ</span>
          </button>

          <button type="button" id="ptnBtnEdit" class="uwx-btn" disabled title="Chỉnh sửa thông tin ${entityLabel.toLowerCase()}">
            <i data-lucide="pencil"></i>
            <span>Sửa</span>
          </button>

          <button type="button" id="ptnBtnDelete" class="uwx-btn uwx-btn-danger" disabled title="Xóa ${entityLabel.toLowerCase()} đã chọn">
            <i data-lucide="trash-2"></i>
            <span>Xóa</span>
          </button>
        </div>

        <div class="uwx-tb-right">
          <select id="ptnQuickSort" class="uwx-select" title="Sắp xếp danh bạ ${entityLabel.toLowerCase()}">
            <option value="code:asc">Mã đối tác A → Z</option>
            <option value="name:asc">Tên công ty A → Z</option>
            <option value="shipments:desc">Nhiều lô giao dịch nhất</option>
            <option value="country:asc">Theo Quốc gia A → Z</option>
            <option value="createdAt:desc">Mới thêm gần nhất</option>
          </select>

          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="ptnSearchInput" value="${esc(ptState.keyword)}" placeholder="Tìm mã, tên công ty, MST, liên hệ..." autocomplete="off">
            <button type="button" id="ptnBtnClearSearch" class="uwx-search-clear" title="Xóa từ khóa">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <button type="button" id="ptnBtnExport" class="uwx-btn" title="Xuất danh sách ${entityLabel} ra Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span id="ptnExportText">Xuất Excel</span>
          </button>

          <button type="button" id="ptnBtnRefresh" class="uwx-btn uwx-btn-icon" title="Nạp lại danh bạ">
            <i data-lucide="refresh-cw"></i>
          </button>

          <div class="uwx-col-wrap" id="ptnColWrap">
            <button type="button" id="ptnBtnCols" class="uwx-btn uwx-btn-icon" title="Tùy chỉnh cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS} cột)">
              <i data-lucide="sliders-horizontal"></i>
            </button>
            <div class="uwx-col-popover" id="ptnColPopover">
              <div class="uwx-col-head">Cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS})</div>
              <div class="uwx-col-list" id="ptnColList"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="ptnBtnResetCols">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="ptnBtnApplyCols">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. SECONDARY REGION, COUNTRY, INCOTERM & ACTIVITY SUBBAR -->
      <div class="uwx-subbar">
        <div class="uwx-subbar-left">
          <div class="uwx-seg ptn-seg" id="ptnRegionSeg" role="group" aria-label="Khu vực đối tác">
            <button type="button" class="uwx-seg-item ${ptState.regionFilter === 'ALL' ? 'active' : ''}" data-region="ALL">
              <span>Tất cả</span>
              <span class="ptn-seg-cnt" id="ptnCntALL">0</span>
            </button>
            <button type="button" class="uwx-seg-item ${ptState.regionFilter === 'INTL' ? 'active' : ''}" data-region="INTL">
              <span>Quốc tế</span>
              <span class="ptn-seg-cnt" id="ptnCntINTL">0</span>
            </button>
            <button type="button" class="uwx-seg-item ${ptState.regionFilter === 'VN' ? 'active' : ''}" data-region="VN">
              <span>Nội địa VN</span>
              <span class="ptn-seg-cnt" id="ptnCntVN">0</span>
            </button>
          </div>

          <span class="ptn-tb-sep" aria-hidden="true"></span>

          <select id="ptnCountrySelect" class="uwx-select ptn-sub-select" title="Lọc theo quốc gia">
            <option value="ALL">Tất cả quốc gia</option>
            ${uniqueCountries.map(c => `<option value="${esc(c)}" ${ptState.countryFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>

          <select id="ptnIncotermSelect" class="uwx-select ptn-sub-select" title="Lọc theo Incoterms mặc định">
            <option value="ALL">Mọi Incoterm</option>
            ${['FOB', 'CIF', 'CFR', 'EXW', 'FCA', 'CPT', 'CIP', 'DAP', 'DDP'].map(ic =>
              `<option value="${ic}" ${ptState.incotermFilter === ic ? 'selected' : ''}>${ic}</option>`
            ).join('')}
          </select>

          <select id="ptnActivitySelect" class="uwx-select ptn-sub-select" title="Lọc theo phát sinh giao dịch">
            <option value="ALL" ${ptState.activityFilter === 'ALL' ? 'selected' : ''}>Mọi trạng thái GD</option>
            <option value="ACTIVE" ${ptState.activityFilter === 'ACTIVE' ? 'selected' : ''}>Đã phát sinh lô hàng</option>
            <option value="EMPTY" ${ptState.activityFilter === 'EMPTY' ? 'selected' : ''}>Chưa có lô hàng</option>
          </select>
        </div>

        <div class="uwx-subbar-right">
          <span class="ptn-meta-txt" id="ptnFilterMeta">Danh bạ ${entityLabel}</span>
          <button type="button" id="ptnBtnResetFilters" class="uwx-btn uwx-btn-xs" style="display:none;">
            <i data-lucide="rotate-ccw"></i>
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      <!-- 3. FULL-HEIGHT SCROLLABLE DATA GRID -->
      <div class="uwx-table-scroll" id="ptnTableScroll">
        <table class="uwx-table ptn-table" id="ptnMainTable">
          <thead id="ptnThead"></thead>
          <tbody id="ptnTbody"></tbody>
        </table>
      </div>

      <!-- 4. QUIET SINGLE-LINE LEDGER SUMMARY BAR -->
      <div class="uwx-ledger-foot" id="ptnLedgerFoot"></div>

      <!-- 5. PAGINATION BAR -->
      <div id="ptnPaginationBar"></div>
    </div>
  `;

  refreshIcons();

  const getShipCount = (p) => Math.max(shipmentMap.get(p.id)?.length || 0, p.shipmentCount || 0);

  const getFilteredSortedPartners = () => {
    const kw = ptState.keyword.trim().toLowerCase();

    // Base without region filter for segmented counters
    const base = currentTypeList.filter(p => {
      if (ptState.countryFilter !== 'ALL' && (p.country || '').trim() !== ptState.countryFilter) return false;
      if (ptState.incotermFilter !== 'ALL' && (p.defaultIncoterm || '').toUpperCase() !== ptState.incotermFilter) return false;
      const sc = getShipCount(p);
      if (ptState.activityFilter === 'ACTIVE' && sc === 0) return false;
      if (ptState.activityFilter === 'EMPTY' && sc > 0) return false;
      if (kw) {
        const hay = [
          p.code, p.name, p.country, p.taxCode,
          p.contactPerson, p.phone, p.email, p.paymentTerms, p.address, p.notes
        ].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    const cntAll = base.length;
    const cntVn = base.filter(p => isVietnamCountry(p.country)).length;
    const cntIntl = cntAll - cntVn;
    const elAll = document.getElementById('ptnCntALL');
    const elIntl = document.getElementById('ptnCntINTL');
    const elVn = document.getElementById('ptnCntVN');
    if (elAll) elAll.textContent = String(cntAll);
    if (elIntl) elIntl.textContent = String(cntIntl);
    if (elVn) elVn.textContent = String(cntVn);

    const filtered = base.filter(p => {
      if (ptState.regionFilter === 'INTL' && isVietnamCountry(p.country)) return false;
      if (ptState.regionFilter === 'VN' && !isVietnamCountry(p.country)) return false;
      return true;
    });

    const dir = ptState.sortDir === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      if (ptState.sortCol === 'shipments') {
        return (getShipCount(a) - getShipCount(b)) * dir;
      }
      if (ptState.sortCol === 'createdAt') {
        return (new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()) * dir;
      }
      const key = ptState.sortCol === 'incoterm' ? 'defaultIncoterm' : ptState.sortCol;
      return String(a[key] || '').localeCompare(String(b[key] || ''), 'vi') * dir;
    });

    return filtered;
  };

  const renderAll = () => {
    const rows = getFilteredSortedPartners();
    const visCols = ptState.cols.filter(c => c.visible);

    // Sync Search clear & Reset filter buttons
    const clrBtn = document.getElementById('ptnBtnClearSearch');
    if (clrBtn) clrBtn.style.display = ptState.keyword ? 'inline-flex' : 'none';
    const hasFilter = Boolean(
      ptState.keyword ||
      ptState.regionFilter !== 'ALL' ||
      ptState.countryFilter !== 'ALL' ||
      ptState.incotermFilter !== 'ALL' ||
      ptState.activityFilter !== 'ALL'
    );
    const rstBtn = document.getElementById('ptnBtnResetFilters');
    if (rstBtn) rstBtn.style.display = hasFilter ? 'inline-flex' : 'none';

    // Sync Quick Sort dropdown
    const qs = document.getElementById('ptnQuickSort');
    const pair = `${ptState.sortCol}:${ptState.sortDir}`;
    if (qs && Array.from(qs.options).some(o => o.value === pair)) qs.value = pair;

    // 1. Render THEAD
    const thead = document.getElementById('ptnThead');
    if (thead) {
      thead.innerHTML = `
        <tr>
          <th class="uwx-col-check">
            <input type="checkbox" id="ptnCheckAll" title="Chọn tất cả trang này">
          </th>
          ${visCols.map(col => {
            const st = [
              col.width ? `width:${col.width};` : '',
              col.minWidth ? `min-width:${col.minWidth};` : ''
            ].filter(Boolean).join(' ');
            const alignCls = col.align === 'center'
              ? 'ptn-col-center'
              : (col.align === 'right' ? 'uwx-th-right ptn-col-right' : '');
            return `
              <th class="${col.sortable ? 'is-sortable' : ''} ${alignCls}" data-sort="${col.key}" style="${st}">
                <span class="uwx-th-content">
                  <span>${esc(col.label)}</span>
                  ${col.sortable ? `<span class="uwx-sort-ind ${ptState.sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(ptState.sortCol, ptState.sortDir, col.key)}</span>` : ''}
                </span>
              </th>
            `;
          }).join('')}
          <th class="uwx-col-actions ptn-col-actions">Thao tác</th>
        </tr>
      `;

      thead.querySelectorAll('th.is-sortable').forEach(th => {
        th.addEventListener('click', () => {
          const col = th.getAttribute('data-sort');
          if (ptState.sortCol === col) {
            ptState.sortDir = ptState.sortDir === 'asc' ? 'desc' : 'asc';
          } else {
            ptState.sortCol = col;
            ptState.sortDir = col === 'shipments' ? 'desc' : 'asc';
          }
          renderAll();
        });
      });
    }

    // 2. Render TBODY
    const tbody = document.getElementById('ptnTbody');
    const sliced = sliceMisaPage(rows, ptState.page, ptState.pageSize);
    ptState.page = sliced.page;
    const pageItems = sliced.pageItems;

    if (tbody) {
      if (sliced.total === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="${visCols.length + 2}" class="uwx-empty-cell">
              <div class="uwx-empty-box">
                <i data-lucide="building-2" style="width:28px;height:28px;opacity:0.45;"></i>
                <span class="uwx-empty-title">Chưa có ${entityLabel.toLowerCase()} nào phù hợp</span>
                <span class="uwx-empty-sub">Nhấn <strong>"Thêm ${entityLabel}"</strong> để khởi tạo hồ sơ mới hoặc đặt lại bộ lọc</span>
              </div>
            </td>
          </tr>
        `;
      } else {
        tbody.innerHTML = pageItems.map(p => {
          const idSafe = esc(p.id);
          const isSel = selectedPartnerIds.has(p.id);
          const shipCount = getShipCount(p);
          const meta = parsePartnerNotes(p.notes);
          const isVn = isVietnamCountry(p.country);

          const cellsHtml = visCols.map(col => {
            switch (col.key) {
              case 'code':
                return `
                  <td>
                    <button type="button" class="ptn-code-btn" data-view-id="${idSafe}" title="Xem hồ sơ &amp; lịch sử giao dịch">
                      ${esc(p.code)}
                    </button>
                  </td>
                `;

              case 'name':
                return `
                  <td>
                    <div class="ptn-stack">
                      <button type="button" class="ptn-name-btn" data-view-id="${idSafe}" title="${esc(p.name)}">
                        ${esc(p.name)}
                      </button>
                      ${p.address ? `<div class="ptn-subline" title="${esc(p.address)}">${esc(p.address)}</div>` : ''}
                    </div>
                  </td>
                `;

              case 'country':
                return `
                  <td>
                    <span class="ptn-country-pill ${isVn ? 'is-vn' : 'is-intl'}">
                      ${esc(p.country || '—')}
                    </span>
                  </td>
                `;

              case 'taxCode':
                return `<td>${p.taxCode ? `<span class="ptn-mono-txt">${esc(p.taxCode)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;

              case 'contactPerson': {
                const channels = [p.phone, p.email].filter(Boolean).join(' · ');
                return `
                  <td>
                    <div class="ptn-stack">
                      <span style="font-size:12.5px; font-weight:500; color:${p.contactPerson ? 'var(--text-main)' : 'var(--text-muted)'};">
                        ${esc(p.contactPerson || 'Chưa cập nhật')}
                      </span>
                      ${channels ? `<div class="ptn-subline" style="max-width:205px;" title="${esc(channels)}">${esc(channels)}</div>` : ''}
                    </div>
                  </td>
                `;
              }

              case 'incoterm':
                return `
                  <td class="ptn-col-center">
                    ${p.defaultIncoterm
                      ? `<span class="ptn-incoterm-badge">${esc(p.defaultIncoterm)}</span>`
                      : '<span class="uwx-muted-dash">—</span>'}
                  </td>
                `;

              case 'paymentTerms': {
                const subPay = [meta.currency, meta.defaultPort].filter(Boolean).join(' · ');
                const invPolicy = resolvePartnerInvoicePolicy(p);
                return `
                  <td>
                    <div class="ptn-stack">
                      <span style="font-size:12.5px; color:var(--text-main); max-width:190px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${esc(p.paymentTerms || '')}">
                        ${esc(p.paymentTerms || '—')}
                      </span>
                      ${subPay ? `<div class="ptn-subline" style="max-width:190px;" title="${esc(subPay)}">${esc(subPay)}</div>` : ''}
                      ${invPolicy.dualInvoice ? `<span class="ptn-dual-badge" title="Cho phép lập 2 hóa đơn (Proforma + Commercial), đặt cọc ${invPolicy.depositPercent}%, dung sai tối đa ±${invPolicy.tolerancePercent}%">2 HĐ (PI+CI) · ±${invPolicy.tolerancePercent}%</span>` : ''}
                    </div>
                  </td>
                `;
              }

              case 'shipments':
                return `
                  <td class="ptn-col-center">
                    ${shipCount > 0
                      ? `<button type="button" class="ptn-ship-pill" data-view-id="${idSafe}" title="Xem ${shipCount} lô hàng đã giao dịch">${shipCount} lô</button>`
                      : '<span class="uwx-muted-dash">—</span>'}
                  </td>
                `;

              case 'notes':
                return `
                  <td>
                    <div class="ptn-stack">
                      ${meta.bankInfo ? `<div class="ptn-bank-line" title="${esc(meta.bankInfo)}">${esc(meta.bankInfo)}</div>` : ''}
                      <div class="ptn-subline" style="max-width:205px;" title="${esc(meta.cleanNotes || '')}">
                        ${esc(meta.cleanNotes || (!meta.bankInfo ? '—' : ''))}
                      </div>
                    </div>
                  </td>
                `;

              case 'address':
                return `<td><div class="ptn-subline" style="color:var(--text-secondary);" title="${esc(p.address || '')}">${esc(p.address || '—')}</div></td>`;

              default:
                return `<td></td>`;
            }
          }).join('');

          return `
            <tr data-id="${idSafe}" class="ptn-main-row ${isSel ? 'is-selected' : ''}">
              <td class="uwx-col-check">
                <input type="checkbox" class="ptn-row-chk" value="${idSafe}" ${isSel ? 'checked' : ''}>
              </td>
              ${cellsHtml}
              <td class="uwx-col-actions ptn-col-actions">
                <div class="uwx-action-group">
                  <button type="button" class="uwx-icon-btn" data-view-id="${idSafe}" title="Xem hồ sơ &amp; lịch sử lô hàng">
                    <i data-lucide="eye"></i>
                  </button>
                  <button type="button" class="uwx-icon-btn" data-edit-id="${idSafe}" title="Chỉnh sửa ${entityLabel.toLowerCase()}">
                    <i data-lucide="pencil"></i>
                  </button>
                  <button type="button" class="uwx-icon-btn" data-dup-id="${idSafe}" title="Nhân bản hồ sơ này">
                    <i data-lucide="copy"></i>
                  </button>
                  <button type="button" class="uwx-icon-btn is-danger" data-del-id="${idSafe}" data-del-name="${esc(p.name)}" title="Xóa ${entityLabel.toLowerCase()}">
                    <i data-lucide="trash-2"></i>
                  </button>
                </div>
              </td>
            </tr>
          `;
        }).join('');
      }
    }

    refreshIcons();

    // Sync CheckAll & Row Selection
    const chkAll = document.getElementById('ptnCheckAll');
    const syncChkAll = () => {
      if (!chkAll) return;
      chkAll.checked = pageItems.length > 0 && pageItems.every(r => selectedPartnerIds.has(r.id));
      chkAll.indeterminate = !chkAll.checked && pageItems.some(r => selectedPartnerIds.has(r.id));
    };
    syncChkAll();

    const syncToolbarSel = () => {
      const cnt = selectedPartnerIds.size;
      const chip = document.getElementById('ptnSelChip');
      const txt = document.getElementById('ptnSelText');
      const bView = document.getElementById('ptnBtnView');
      const bEdit = document.getElementById('ptnBtnEdit');
      const bDel = document.getElementById('ptnBtnDelete');
      const bExpTxt = document.getElementById('ptnExportText');

      if (chip) chip.style.display = cnt > 0 ? 'inline-flex' : 'none';
      if (txt) txt.textContent = `${cnt} đã chọn`;
      if (bView) bView.disabled = cnt !== 1;
      if (bEdit) bEdit.disabled = cnt !== 1;
      if (bDel) bDel.disabled = cnt === 0;
      if (bExpTxt) bExpTxt.textContent = cnt > 0 ? `Xuất Excel (${cnt})` : 'Xuất Excel';
    };
    syncToolbarSel();

    chkAll?.addEventListener('change', (e) => {
      const on = e.target.checked;
      pageItems.forEach(r => {
        if (on) selectedPartnerIds.add(r.id);
        else selectedPartnerIds.delete(r.id);
      });
      tbody?.querySelectorAll('tr.ptn-main-row').forEach(tr => {
        const id = tr.getAttribute('data-id');
        const sel = selectedPartnerIds.has(id);
        tr.classList.toggle('is-selected', sel);
        const cb = tr.querySelector('.ptn-row-chk');
        if (cb) cb.checked = sel;
      });
      syncChkAll();
      syncToolbarSel();
    });

    tbody?.querySelectorAll('.ptn-row-chk').forEach(cb => {
      cb.addEventListener('click', e => e.stopPropagation());
      cb.addEventListener('change', () => {
        if (cb.checked) selectedPartnerIds.add(cb.value);
        else selectedPartnerIds.delete(cb.value);
        cb.closest('tr.ptn-main-row')?.classList.toggle('is-selected', cb.checked);
        syncChkAll();
        syncToolbarSel();
      });
    });

    tbody?.querySelectorAll('tr.ptn-main-row').forEach(tr => {
      tr.addEventListener('dblclick', (e) => {
        if (e.target.closest('button, a, input')) return;
        window.openPartnerModal(tr.getAttribute('data-id'), typeFilter);
      });
    });

    tbody?.querySelectorAll('[data-view-id]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.openPartnerDetailModal(btn.getAttribute('data-view-id'), typeFilter);
      });
    });

    tbody?.querySelectorAll('[data-edit-id]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.openPartnerModal(btn.getAttribute('data-edit-id'), typeFilter);
      });
    });

    tbody?.querySelectorAll('[data-dup-id]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.duplicatePartnerRecord(btn.getAttribute('data-dup-id'), typeFilter);
      });
    });

    tbody?.querySelectorAll('[data-del-id]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.deletePartnerRecord(btn.getAttribute('data-del-id'), btn.getAttribute('data-del-name'), typeFilter);
      });
    });

    // 3. Quiet Ledger Summary Bar
    const foot = document.getElementById('ptnLedgerFoot');
    if (foot) {
      const intlCnt = rows.filter(p => !isVietnamCountry(p.country)).length;
      const vnCnt = rows.length - intlCnt;
      const activeCnt = rows.filter(p => getShipCount(p) > 0).length;
      const totalLinkedShipments = rows.reduce((sum, p) => sum + getShipCount(p), 0);
      foot.innerHTML = `
        <div class="uwx-ledger-metrics">
          <span class="uwx-ledger-metric">Tổng ${entityLabel}: <strong>${rows.length}</strong> <span>(Quốc tế: ${intlCnt} · Nội địa VN: ${vnCnt})</span></span>
          <span class="uwx-ledger-metric is-out">Đang giao dịch: <strong>${activeCnt}</strong></span>
          <span class="uwx-ledger-metric">Tổng lô liên kết: <strong>${totalLinkedShipments} lô</strong></span>
        </div>
        <div style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp vào dòng để chỉnh sửa hồ sơ · Nhấp vào mã để xem lịch sử giao dịch</div>
      `;
    }

    // 4. Pagination
    renderMisaPagination('ptnPaginationBar', {
      total: sliced.total,
      page: ptState.page,
      pageSize: ptState.pageSize,
      storageKey: 'xnk_partners_page_size',
      label: entityLabel.toLowerCase(),
      scrollTarget: '#ptnTableScroll',
      onPageChange: (p) => { ptState.page = p; renderAll(); },
      onPageSizeChange: (sz) => { ptState.pageSize = sz; ptState.page = 1; renderAll(); }
    });
  };

  renderAll();

  // ── Bind Workspace Events ──────────────────────────────────────────────────
  document.getElementById('ptnBtnAdd')?.addEventListener('click', () => window.openPartnerModal(null, typeFilter));
  document.getElementById('ptnBtnClearSel')?.addEventListener('click', () => { selectedPartnerIds.clear(); renderAll(); });
  document.getElementById('ptnBtnView')?.addEventListener('click', () => {
    const id = Array.from(selectedPartnerIds)[0];
    if (id) window.openPartnerDetailModal(id, typeFilter);
  });
  document.getElementById('ptnBtnEdit')?.addEventListener('click', () => {
    const id = Array.from(selectedPartnerIds)[0];
    if (id) window.openPartnerModal(id, typeFilter);
  });

  document.getElementById('ptnBtnDelete')?.addEventListener('click', async () => {
    const ids = Array.from(selectedPartnerIds);
    if (ids.length === 0) return;
    if (ids.length === 1) {
      const target = currentTypeList.find(p => p.id === ids[0]);
      if (target) await window.deletePartnerRecord(target.id, target.name, typeFilter);
      return;
    }
    const ok = await showConfirm({
      title: `Xóa ${ids.length} ${entityLabel} đã chọn`,
      message: `Bạn có chắc chắn muốn xóa ${ids.length} ${entityLabel.toLowerCase()} đang chọn khỏi danh bạ?`,
      type: 'danger',
      confirmText: `Xóa (${ids.length})`
    });
    if (!ok) return;
    const endpoint = isCustomer ? '/api/customers' : '/api/suppliers';
    let okCount = 0;
    for (const id of ids) {
      try {
        await api.delete(`${endpoint}/${id}`);
        selectedPartnerIds.delete(id);
        okCount++;
      } catch {}
    }
    showToast(`Đã xóa ${okCount}/${ids.length} ${entityLabel.toLowerCase()}`, 'success');
    await renderPartners(container, activePartnerTab);
  });

  document.getElementById('ptnQuickSort')?.addEventListener('change', (e) => {
    const [col, dir] = String(e.target.value || 'code:asc').split(':');
    ptState.sortCol = col || 'code';
    ptState.sortDir = dir || 'asc';
    ptState.page = 1;
    renderAll();
  });

  const searchIn = document.getElementById('ptnSearchInput');
  let ptSearchTimer = null;
  searchIn?.addEventListener('input', () => {
    clearTimeout(ptSearchTimer);
    ptSearchTimer = setTimeout(() => {
      ptState.keyword = searchIn.value || '';
      ptState.page = 1;
      renderAll();
    }, 160);
  });
  document.getElementById('ptnBtnClearSearch')?.addEventListener('click', () => {
    if (searchIn) searchIn.value = '';
    ptState.keyword = '';
    ptState.page = 1;
    renderAll();
  });

  document.querySelectorAll('#ptnRegionSeg .uwx-seg-item').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#ptnRegionSeg .uwx-seg-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      ptState.regionFilter = btn.getAttribute('data-region') || 'ALL';
      ptState.page = 1;
      renderAll();
    });
  });

  document.getElementById('ptnCountrySelect')?.addEventListener('change', (e) => {
    ptState.countryFilter = e.target.value || 'ALL';
    ptState.page = 1;
    renderAll();
  });

  document.getElementById('ptnIncotermSelect')?.addEventListener('change', (e) => {
    ptState.incotermFilter = e.target.value || 'ALL';
    ptState.page = 1;
    renderAll();
  });

  document.getElementById('ptnActivitySelect')?.addEventListener('change', (e) => {
    ptState.activityFilter = e.target.value || 'ALL';
    ptState.page = 1;
    renderAll();
  });

  document.getElementById('ptnBtnResetFilters')?.addEventListener('click', () => {
    ptState.keyword = '';
    ptState.regionFilter = 'ALL';
    ptState.countryFilter = 'ALL';
    ptState.incotermFilter = 'ALL';
    ptState.activityFilter = 'ALL';
    ptState.page = 1;

    if (searchIn) searchIn.value = '';
    const cSel = document.getElementById('ptnCountrySelect');
    const iSel = document.getElementById('ptnIncotermSelect');
    const aSel = document.getElementById('ptnActivitySelect');
    if (cSel) cSel.value = 'ALL';
    if (iSel) iSel.value = 'ALL';
    if (aSel) aSel.value = 'ALL';
    document.querySelectorAll('#ptnRegionSeg .uwx-seg-item').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-region') === 'ALL');
    });
    renderAll();
  });

  document.getElementById('ptnBtnExport')?.addEventListener('click', () => {
    const allFiltered = getFilteredSortedPartners();
    const rows = selectedPartnerIds.size > 0
      ? allFiltered.filter(p => selectedPartnerIds.has(p.id))
      : allFiltered;
    if (rows.length === 0) {
      showToast(`Không có dữ liệu ${entityLabel.toLowerCase()} để xuất Excel`, 'warning');
      return;
    }
    if (!window.XLSX) {
      showToast('Thư viện SheetJS chưa sẵn sàng', 'error');
      return;
    }
    const data = rows.map((p, idx) => {
      const m = parsePartnerNotes(p.notes);
      return {
        'STT': idx + 1,
        'Mã Đối Tác': p.code || '',
        'Tên Công Ty / Đối Tác': p.name || '',
        'Phân Loại': entityLabel,
        'Quốc Gia': p.country || '',
        'Mã Số Thuế': p.taxCode || '',
        'Người Liên Hệ': p.contactPerson || '',
        'Điện Thoại': p.phone || '',
        'Email': p.email || '',
        'Incoterm Mặc Định': p.defaultIncoterm || '',
        'Điều Khoản Thanh Toán': p.paymentTerms || '',
        'Tiền Tệ': m.currency || 'USD',
        'Cảng Thường Dùng': m.defaultPort || '',
        'Thông Tin Ngân Hàng': m.bankInfo || '',
        'Số Lô Hàng Giao Dịch': getShipCount(p),
        'Địa Chỉ Trụ Sở': p.address || '',
        'Ghi Chú': m.cleanNotes || ''
      };
    });
    const wb = window.XLSX.utils.book_new();
    const ws = window.XLSX.utils.json_to_sheet(data);
    ws['!cols'] = [
      { wch: 5 },  { wch: 15 }, { wch: 34 }, { wch: 14 }, { wch: 14 },
      { wch: 16 }, { wch: 20 }, { wch: 18 }, { wch: 24 }, { wch: 12 },
      { wch: 28 }, { wch: 10 }, { wch: 22 }, { wch: 30 }, { wch: 14 },
      { wch: 36 }, { wch: 28 }
    ];
    window.XLSX.utils.book_append_sheet(wb, ws, isCustomer ? 'KhachHang' : 'NhaCungCap');
    const fname = `IMEX_${isCustomer ? 'KhachHang' : 'NhaCungCap'}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    window.XLSX.writeFile(wb, fname);
    showToast(`Đã xuất ${rows.length} ${entityLabel.toLowerCase()} ra tệp ${fname}`, 'success');
  });

  document.getElementById('ptnBtnRefresh')?.addEventListener('click', async () => {
    await renderPartners(container, activePartnerTab);
    showToast(`Đã làm mới danh bạ ${entityLabel}`, 'info');
  });

  // Column Visibility Picker
  const colWrap = document.getElementById('ptnColWrap');
  const colBtn = document.getElementById('ptnBtnCols');
  const colPop = document.getElementById('ptnColPopover');
  const colList = document.getElementById('ptnColList');
  let draftCols = ptState.cols.map(c => ({ ...c }));

  const renderColDraft = () => {
    if (!colList) return;
    const visCount = draftCols.filter(c => c.visible).length;
    colList.innerHTML = draftCols.map(c => {
      const lock = c.visible && visCount <= MIN_VISIBLE_COLS;
      return `
        <label class="uwx-col-item ${lock ? 'is-disabled' : ''}">
          <input type="checkbox" value="${c.key}" ${c.visible ? 'checked' : ''} ${lock ? 'disabled' : ''}>
          <span>${esc(c.label)}</span>
        </label>
      `;
    }).join('');
    colList.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      cb.addEventListener('change', () => {
        const target = draftCols.find(x => x.key === cb.value);
        if (target) target.visible = cb.checked;
        renderColDraft();
      });
    });
  };

  colBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    draftCols = ptState.cols.map(c => ({ ...c }));
    renderColDraft();
    colPop?.classList.toggle('open');
  });
  colPop?.addEventListener('click', e => e.stopPropagation());

  document.getElementById('ptnBtnResetCols')?.addEventListener('click', () => {
    draftCols = DEFAULT_PARTNER_COLS.map(c => ({ ...c }));
    renderColDraft();
  });
  document.getElementById('ptnBtnApplyCols')?.addEventListener('click', () => {
    ptState.cols = draftCols.map(c => ({ ...c }));
    savePartnerColumns(ptState.cols);
    colPop?.classList.remove('open');
    renderAll();
  });

  const onDocClick = (e) => {
    if (colWrap && !colWrap.contains(e.target)) {
      colPop?.classList.remove('open');
    }
  };
  document.addEventListener('click', onDocClick);
  docCleanupFn = () => document.removeEventListener('click', onDocClick);
}

// ============================================================================
// 2. SLIDE-OVER FORM THÊM / SỬA ĐỐI TÁC (STATIC BACKDROP — KHÔNG BAO GIỜ TỰ ĐÓNG)
//    Đã gỡ bỏ dòng "Vai trò đối tác: Khách hàng / Nhà cung cấp" thừa
// ============================================================================
window.openPartnerModal = async (id = null, defaultType = null, prefillData = null) => {
  const isEdit = Boolean(id);
  const resolvedType = defaultType || (activePartnerTab === 'partners-customers' ? 'CUSTOMER' : 'SUPPLIER');
  const sourceList = resolvedType === 'CUSTOMER' ? customersCache : suppliersCache;

  let partner = prefillData || {
    type: resolvedType,
    country: resolvedType === 'CUSTOMER' ? 'Vietnam' : 'China',
    defaultIncoterm: resolvedType === 'CUSTOMER' ? 'FOB' : 'CIF',
    code: generateSuggestedPartnerCode(resolvedType)
  };

  if (isEdit) {
    const found = sourceList.find(x => x.id === id) || customersCache.find(x => x.id === id) || suppliersCache.find(x => x.id === id);
    if (found) partner = { ...found };
  }

  const currentType = partner.type || resolvedType;
  const isCustomer = currentType === 'CUSTOMER';
  const entityLabel = isCustomer ? 'Khách hàng' : 'Nhà cung cấp';
  const meta = parsePartnerNotes(partner.notes);
  const resolvedPolicy = resolvePartnerInvoicePolicy(partner);
  const isVn = isVietnamCountry(partner.country);
  const countryCatalog = syncCountriesFromPartners([...suppliersCache, ...customersCache]);

  const titleHtml = `
    <span class="ptn-drw-head">
      <span class="ptn-drw-badge ${isCustomer ? 'is-customer' : ''}">${isCustomer ? 'KHÁCH HÀNG' : 'NHÀ CUNG CẤP'}</span>
      <span class="ptn-drw-title">${isEdit ? `Chỉnh sửa hồ sơ: ${esc(partner.code)}` : `Thêm mới ${entityLabel}`}</span>
    </span>
  `;

  const bodyHtml = `
    <form class="ptn-form" id="ptnDrawerForm" autocomplete="off">
      <input type="hidden" id="p_type" value="${esc(currentType)}">

      <!-- SECTION 1: ĐỊNH DANH PHÁP LÝ & ĐỊA CHỈ -->
      <div class="ptn-section">
        <div class="ptn-section-head">
          <span class="ptn-section-title">
            <i data-lucide="building-2"></i>
            <span>1. Thông tin định danh doanh nghiệp</span>
          </span>
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="ptn-section-sub">Khu vực:</span>
            <div class="ptn-region-toggle">
              <button type="button" class="ptn-region-btn ${!isVn ? 'active' : ''}" id="ptnBtnIntl">Quốc tế</button>
              <button type="button" class="ptn-region-btn ${isVn ? 'active' : ''}" id="ptnBtnVn">Nội địa (VN)</button>
            </div>
          </div>
        </div>

        <div class="ptn-grid-3">
          <div class="ptn-field">
            <label class="ptn-label is-req" for="p_code">Mã ${entityLabel.toLowerCase()} / Tên viết tắt</label>
            <div class="ptn-code-group">
              <input type="text" id="p_code" class="ptn-input is-code" value="${esc(partner.code || '')}" autocomplete="off" required>
              <button type="button" class="uwx-btn" id="btnGenPartnerCode" title="Tự sinh mã theo thứ tự">Tự sinh</button>
            </div>
          </div>

          <div class="ptn-field">
            <label class="ptn-label" for="p_tax">Mã số thuế / Business Reg No.</label>
            <input type="text" id="p_tax" class="ptn-input" value="${esc(partner.taxCode || '')}" autocomplete="off">
          </div>

          <div class="ptn-field">
            <label class="ptn-label is-req" for="p_country">Quốc gia (Country — liên kết Xuất xứ sản phẩm)</label>
            <input type="text" id="p_country" class="ptn-input" list="ptnCountryDatalist" value="${esc(partner.country || (isCustomer ? 'Vietnam' : 'China'))}" autocomplete="off" required>
            <datalist id="ptnCountryDatalist">
              ${countryCatalog.map(c => `<option value="${esc(c.code)}">${esc(c.label)}</option>`).join('')}
            </datalist>
          </div>
        </div>

        <div class="ptn-quick-chips">
          <span class="ptn-chip-lbl">Chọn nhanh quốc gia:</span>
          ${countryCatalog.slice(0, 10).map(c =>
            `<button type="button" class="ptn-quick-chip" data-country-chip="${esc(c.code)}">${esc(c.code)}</button>`
          ).join('')}
        </div>

        <div class="ptn-field">
          <label class="ptn-label is-req" for="p_name">Tên công ty / ${entityLabel} đầy đủ (Company Name)</label>
          <input type="text" id="p_name" class="ptn-input is-bold" value="${esc(partner.name || '')}" autocomplete="off" required>
        </div>

        <div class="ptn-field">
          <label class="ptn-label" for="p_address">Địa chỉ trụ sở / Kho giao nhận (In trên Hợp đồng, Invoice &amp; B/L)</label>
          <input type="text" id="p_address" class="ptn-input" value="${esc(partner.address || '')}" autocomplete="off">
        </div>
      </div>

      <!-- SECTION 2: NGƯỜI LIÊN HỆ & KÊNH CHỨNG TỪ (PIC) -->
      <div class="ptn-section">
        <div class="ptn-section-head">
          <span class="ptn-section-title">
            <i data-lucide="phone-call"></i>
            <span>2. Người liên hệ &amp; Kênh trao đổi chứng từ (PIC)</span>
          </span>
          <span class="ptn-section-sub">Dùng trao đổi đơn hàng, nháp B/L &amp; chứng từ gốc</span>
        </div>

        <div class="ptn-grid-3">
          <div class="ptn-field">
            <label class="ptn-label" for="p_contact">Người liên hệ chính (PIC)</label>
            <input type="text" id="p_contact" class="ptn-input" value="${esc(partner.contactPerson || '')}" autocomplete="off">
          </div>

          <div class="ptn-field">
            <label class="ptn-label" for="p_phone">Điện thoại (TEL)</label>
            <input type="text" id="p_phone" class="ptn-input" value="${esc(partner.phone || '')}" autocomplete="off">
          </div>

          <div class="ptn-field">
            <label class="ptn-label" for="p_fax">Số Fax (FAX)</label>
            <input type="text" id="p_fax" class="ptn-input" value="${esc(partner.fax || '')}" autocomplete="off">
          </div>
        </div>

        <div class="ptn-grid-2">
          <div class="ptn-field">
            <label class="ptn-label" for="p_representative">Người đại diện ký Hợp đồng (Represented — Party B)</label>
            <input type="text" id="p_representative" class="ptn-input" value="${esc(partner.representative || partner.contactPerson || '')}" autocomplete="off">
          </div>

          <div class="ptn-field">
            <label class="ptn-label" for="p_email">Email nhận chứng từ</label>
            <input type="email" id="p_email" class="ptn-input" value="${esc(partner.email || '')}" autocomplete="off">
          </div>
        </div>
      </div>

      <!-- SECTION 3: ĐIỀU KHOẢN THƯƠNG MẠI & NGÂN HÀNG -->
      <div class="ptn-section">
        <div class="ptn-section-head">
          <span class="ptn-section-title">
            <i data-lucide="landmark"></i>
            <span>3. Điều khoản thương mại, Ngân hàng &amp; Ghi chú</span>
          </span>
          <span class="ptn-section-sub">Tự động điền sẵn khi tạo Lô hàng &amp; Hợp đồng</span>
        </div>

        <div class="ptn-grid-3">
          <div class="ptn-field">
            <label class="ptn-label" for="p_incoterm">Điều kiện Incoterms 2020</label>
            <select id="p_incoterm" class="ptn-select">
              <option value="">-- Chọn Incoterm --</option>
              ${[
                ['FOB', 'FOB — Giao lên tàu'],
                ['CIF', 'CIF — Tiền hàng, BH & Cước'],
                ['CFR', 'CFR — Tiền hàng & Cước phí'],
                ['EXW', 'EXW — Giao tại xưởng'],
                ['FCA', 'FCA — Giao cho người vận chuyển'],
                ['CPT', 'CPT — Cước phí trả tới'],
                ['CIP', 'CIP — Cước & BH trả tới'],
                ['DAP', 'DAP — Giao tại nơi đến'],
                ['DPU', 'DPU — Giao đã dỡ hàng'],
                ['DDP', 'DDP — Giao đã nộp thuế']
              ].map(([code, desc]) =>
                `<option value="${code}" ${(partner.defaultIncoterm || partner.deliveryTerm) === code ? 'selected' : ''}>${desc}</option>`
              ).join('')}
            </select>
          </div>

          <div class="ptn-field">
            <label class="ptn-label" for="p_currency">Đồng tiền giao dịch mặc định</label>
            <select id="p_currency" class="ptn-select">
              ${['USD', 'VND', 'CNY', 'EUR', 'JPY', 'KRW'].map(cur =>
                `<option value="${cur}" ${meta.currency === cur ? 'selected' : ''}>${cur}</option>`
              ).join('')}
            </select>
          </div>

          <div class="ptn-field">
            <label class="ptn-label" for="p_port">Cảng đích / Cảng thường dùng (Port of Destination)</label>
            <input type="text" id="p_port" class="ptn-input" value="${esc(partner.defaultPortOfDestination || meta.defaultPort || '')}" autocomplete="off">
          </div>
        </div>

        <div class="ptn-grid-2">
          <div class="ptn-field">
            <label class="ptn-label" for="p_shipping_term">Shipping Term in trên HĐ / Invoice (Incoterm &amp; Cảng đích)</label>
            <input type="text" id="p_shipping_term" class="ptn-input" value="${esc(partner.defaultShippingTerm || '')}" autocomplete="off">
          </div>
          <div class="ptn-field">
            <label class="ptn-label" for="p_payment">Điều khoản thanh toán ngắn (Payment Terms)</label>
            <input type="text" id="p_payment" class="ptn-input" value="${esc(partner.paymentTerms || '')}" autocomplete="off">
          </div>
        </div>
        <div class="ptn-quick-chips">
          <span class="ptn-chip-lbl">Mẫu phổ biến:</span>
          ${[
            'TTR / Cash Transfers 100%',
            'T/T 30% Deposit, 70% Against Copy B/L',
            'T/T 100% Before Shipment',
            'T/T 100% Within 15 Days After B/L',
            'Irrevocable L/C At Sight',
            'Chuyển khoản công nợ 30 ngày'
          ].map(term => `<button type="button" class="ptn-quick-chip" data-pay-chip="${esc(term)}">${esc(term)}</button>`).join('')}
        </div>

        <div class="ptn-dual-box ${resolvedPolicy.dualInvoice ? 'is-enabled' : ''}" id="ptnDualBox">
          <label class="ptn-dual-toggle" for="p_dual_invoice">
            <input type="checkbox" id="p_dual_invoice" ${resolvedPolicy.dualInvoice ? 'checked' : ''}>
            <span>
              <span class="ptn-dual-title">Thanh toán 2 đợt — Có cả Proforma Invoice (PI) &amp; Commercial Invoice (CI)</span>
              <span class="ptn-dual-desc">Cho phép mỗi lô hàng của ${entityLabel.toLowerCase()} này lập tối đa 2 hóa đơn (1 Proforma đặt cọc + 1 Commercial quyết toán khi tàu chạy) và tự động tính % độ lệch số lượng / giá trị.</span>
            </span>
          </label>
          <div class="ptn-dual-params" id="ptnDualParams" style="display:${resolvedPolicy.dualInvoice ? 'grid' : 'none'};">
            <div class="ptn-field">
              <label class="ptn-label" for="p_deposit_pct">Tỷ lệ thanh toán đợt 1 theo Proforma (%)</label>
              <input type="number" id="p_deposit_pct" class="ptn-input" min="1" max="99" step="1" value="${esc(resolvedPolicy.depositPercent)}">
            </div>
            <div class="ptn-field">
              <label class="ptn-label" for="p_tolerance_pct">Biên độ chênh lệch tối đa cho phép (± %)</label>
              <input type="number" id="p_tolerance_pct" class="ptn-input" min="0" max="100" step="0.5" value="${esc(resolvedPolicy.tolerancePercent)}">
            </div>
          </div>
        </div>

        <div class="ptn-grid-2">
          <div class="ptn-field">
            <label class="ptn-label" for="p_bank_account">Số tài khoản Ngân hàng (Account No. — Party B)</label>
            <input type="text" id="p_bank_account" class="ptn-input is-code" value="${esc(partner.bankAccount || '')}" autocomplete="off">
          </div>

          <div class="ptn-field">
            <label class="ptn-label" for="p_bank_name">Tên Ngân hàng (Bank Name — Party B)</label>
            <input type="text" id="p_bank_name" class="ptn-input" value="${esc(partner.bankName || meta.bankInfo || '')}" autocomplete="off">
          </div>
        </div>

        <div class="ptn-grid-2">
          <div class="ptn-field">
            <label class="ptn-label" for="p_bank_address">Địa chỉ Ngân hàng (Bank Address)</label>
            <input type="text" id="p_bank_address" class="ptn-input" value="${esc(partner.bankAddress || '')}" autocomplete="off">
          </div>

          <div class="ptn-field">
            <label class="ptn-label" for="p_notes">Ghi chú &amp; Đánh giá đối tác</label>
            <input type="text" id="p_notes" class="ptn-input" value="${esc(meta.cleanNotes || '')}" autocomplete="off">
          </div>
        </div>
      </div>

      <!-- SECTION 4: ĐIỀU KHOẢN SALES CONTRACT RIÊNG CHO ĐỐI TÁC -->
      <div class="ptn-section">
        <div class="ptn-section-head">
          <span class="ptn-section-title">
            <i data-lucide="file-signature"></i>
            <span>4. Điều khoản Hợp đồng Sales Contract (Article 2, 3, 4)</span>
          </span>
          <button type="button" class="uwx-btn uwx-btn-xs" id="btnFillDefaultArticles">Áp dụng mẫu điều khoản chuẩn</button>
        </div>

        <div class="ptn-field">
          <label class="ptn-label" for="p_art2_title">Article 2 — Tiêu đề (mặc định: Payment term)</label>
          <input type="text" id="p_art2_title" class="ptn-input" value="${esc(partner.contractArt2Title || 'Payment term')}" autocomplete="off">
          <textarea id="p_art2_body" class="ptn-input" rows="2" style="height:auto; min-height:56px; margin-top:4px; line-height:1.45;">${esc(partner.contractArt2Body || '')}</textarea>
        </div>

        <div class="ptn-field">
          <label class="ptn-label" for="p_art3_title">Article 3 — Tiêu đề (mặc định: Shipment · hỗ trợ {PortOfLoading}, {PortOfDestination})</label>
          <input type="text" id="p_art3_title" class="ptn-input" value="${esc(partner.contractArt3Title || 'Shipment')}" autocomplete="off">
          <textarea id="p_art3_body" class="ptn-input" rows="3" style="height:auto; min-height:74px; margin-top:4px; line-height:1.45;">${esc(partner.contractArt3Body || '')}</textarea>
        </div>

        <div class="ptn-field">
          <label class="ptn-label" for="p_art4_title">Article 4 — Tiêu đề (mặc định: Other conditions)</label>
          <input type="text" id="p_art4_title" class="ptn-input" value="${esc(partner.contractArt4Title || 'Other conditions')}" autocomplete="off">
          <textarea id="p_art4_body" class="ptn-input" rows="3" style="height:auto; min-height:74px; margin-top:4px; line-height:1.45;">${esc(partner.contractArt4Body || '')}</textarea>
        </div>
      </div>
    </form>
  `;

  const footerHtml = `
    <div class="ptn-drw-footer">
      <span style="font-size:11.5px; color:var(--text-muted);">Bôi đen sao chép thoải mái — form được khóa chống đóng nhầm khi kéo chuột ra ngoài rìa</span>
      <div style="display:flex; align-items:center; gap:8px;">
        <button type="button" class="uwx-btn" id="ptnFormCancel">Hủy bỏ</button>
        ${!isEdit ? `
          <button type="button" class="uwx-btn" id="btnPartnerSaveAndNew">
            <i data-lucide="plus"></i>
            <span>Lưu &amp; Thêm tiếp</span>
          </button>
        ` : ''}
        <button type="button" class="uwx-btn uwx-btn-primary" id="btnPartnerSaveSubmit">
          <i data-lucide="check"></i>
          <span>${isEdit ? 'Cập nhật hồ sơ' : `Lưu ${entityLabel.toLowerCase()}`}</span>
        </button>
      </div>
    </div>
  `;

  openModal(titleHtml, bodyHtml, footerHtml, {
    variant: 'drawer',
    width: '760px',
    staticBackdrop: true
  });
  refreshIcons();

  // Region toggle
  const btnIntl = document.getElementById('ptnBtnIntl');
  const btnVn = document.getElementById('ptnBtnVn');
  btnIntl?.addEventListener('click', () => {
    btnIntl.classList.add('active');
    btnVn?.classList.remove('active');
    const cIn = document.getElementById('p_country');
    if (cIn && isVietnamCountry(cIn.value)) cIn.value = 'China';
    const curSel = document.getElementById('p_currency');
    if (curSel) curSel.value = 'USD';
  });
  btnVn?.addEventListener('click', () => {
    btnVn.classList.add('active');
    btnIntl?.classList.remove('active');
    const cIn = document.getElementById('p_country');
    if (cIn) cIn.value = 'Vietnam';
    const curSel = document.getElementById('p_currency');
    if (curSel) curSel.value = 'VND';
  });

  document.getElementById('btnGenPartnerCode')?.addEventListener('click', () => {
    const codeEl = document.getElementById('p_code');
    if (codeEl) {
      codeEl.value = generateSuggestedPartnerCode(currentType);
      codeEl.focus();
    }
  });

  document.querySelectorAll('[data-country-chip]').forEach(chip => {
    chip.addEventListener('click', () => {
      const c = chip.getAttribute('data-country-chip');
      const cIn = document.getElementById('p_country');
      if (cIn) cIn.value = c;
      const vn = isVietnamCountry(c);
      btnVn?.classList.toggle('active', vn);
      btnIntl?.classList.toggle('active', !vn);
      const curSel = document.getElementById('p_currency');
      if (curSel) curSel.value = vn ? 'VND' : 'USD';
    });
  });

  const dualChk = document.getElementById('p_dual_invoice');
  const dualBox = document.getElementById('ptnDualBox');
  const dualParams = document.getElementById('ptnDualParams');
  const syncDualUi = () => {
    const on = Boolean(dualChk?.checked);
    dualBox?.classList.toggle('is-enabled', on);
    if (dualParams) dualParams.style.display = on ? 'grid' : 'none';
  };
  dualChk?.addEventListener('change', syncDualUi);

  document.querySelectorAll('[data-pay-chip]').forEach(chip => {
    chip.addEventListener('click', () => {
      const term = chip.getAttribute('data-pay-chip') || '';
      const pIn = document.getElementById('p_payment');
      if (pIn) pIn.value = term;
      const inferred = inferDualInvoiceFromPaymentTerms(term);
      if (inferred.suggested && dualChk) {
        dualChk.checked = true;
        const depEl = document.getElementById('p_deposit_pct');
        if (depEl) depEl.value = String(inferred.depositPercent);
        syncDualUi();
      }
    });
  });

  document.getElementById('btnFillDefaultArticles')?.addEventListener('click', () => {
    const a2t = document.getElementById('p_art2_title');
    const a2b = document.getElementById('p_art2_body');
    const a3t = document.getElementById('p_art3_title');
    const a3b = document.getElementById('p_art3_body');
    const a4t = document.getElementById('p_art4_title');
    const a4b = document.getElementById('p_art4_body');
    if (a2t) a2t.value = 'Payment term';
    if (a2b) a2b.value = '   By Telegraphic Transfers Remittance (TTR) or by Cash Transfers  100% value of contract.\nfrom the day Party A deliver cargoes. Pay through the bank for {SellerName}.';
    if (a3t) a3t.value = 'Shipment';
    if (a3b) a3b.value = '   Shipment : Within 30 days with the following details\n   - Port  of loading : {PortOfLoading}\n   - Port of Destination: {PortOfDestination}\n   Following shipment documents are required :Bill of lading, Commercial invoice , packing list ,all in triplicate';
    if (a4t) a4t.value = 'Other conditions';
    if (a4b) a4b.value = '   This contract comes into effect from the day of signing. In cases of any amendment of this contract, the parties\nconcerned shall agree to confirm in writing. Other term not mentioned in this contract should be referred to Incoterms 2010.\n   This contract is made in four (02) in English with the same value. Each party keeps two ( 01) with equal value.';
    showToast('Đã điền mẫu điều khoản Sales Contract chuẩn!', 'info');
  });

  document.getElementById('ptnFormCancel')?.addEventListener('click', () => closeModal());

  const submitPartner = async (keepOpenForNew = false) => {
    const code = (document.getElementById('p_code')?.value || '').trim().toUpperCase();
    const companyName = (document.getElementById('p_name')?.value || '').trim();
    const country = registerCountry(
      normalizeCountryName((document.getElementById('p_country')?.value || '').trim()) || (isCustomer ? 'Vietnam' : 'China')
    );
    const endpoint = isCustomer ? '/api/customers' : '/api/suppliers';

    if (!code) {
      showToast(`Vui lòng nhập Mã ${entityLabel.toLowerCase()}`, 'warning');
      document.getElementById('p_code')?.focus();
      return;
    }
    if (!companyName) {
      showToast(`Vui lòng nhập Tên công ty ${entityLabel.toLowerCase()}`, 'warning');
      document.getElementById('p_name')?.focus();
      return;
    }

    const dualInvoice = Boolean(document.getElementById('p_dual_invoice')?.checked);
    const depositPercent = Number(document.getElementById('p_deposit_pct')?.value || 30);
    const tolerancePercent = Number(document.getElementById('p_tolerance_pct')?.value ?? 10);

    const bankAccount = (document.getElementById('p_bank_account')?.value || '').trim();
    const bankName = (document.getElementById('p_bank_name')?.value || '').trim();
    const bankAddress = (document.getElementById('p_bank_address')?.value || '').trim();
    const bankSummary = [bankName, bankAccount].filter(Boolean).join(' · ');

    const combinedNotes = buildPartnerNotes({
      partnerCode: code,
      isCustomer,
      currency: document.getElementById('p_currency')?.value || 'USD',
      defaultPort: (document.getElementById('p_port')?.value || '').trim(),
      bankInfo: bankSummary,
      dualInvoice,
      depositPercent,
      tolerancePercent,
      cleanNotes: (document.getElementById('p_notes')?.value || '').trim()
    });

    const payload = {
      companyName,
      name: companyName,
      tradeName: code,
      code,
      country,
      taxCode: (document.getElementById('p_tax')?.value || '').trim() || null,
      address: (document.getElementById('p_address')?.value || '').trim() || null,
      contactPerson: (document.getElementById('p_contact')?.value || '').trim() || null,
      phone: (document.getElementById('p_phone')?.value || '').trim() || null,
      fax: (document.getElementById('p_fax')?.value || '').trim() || null,
      email: (document.getElementById('p_email')?.value || '').trim() || null,
      representative: (document.getElementById('p_representative')?.value || '').trim() || null,
      bankAccount: bankAccount || null,
      bankName: bankName || null,
      bankAddress: bankAddress || null,
      deliveryTerm: document.getElementById('p_incoterm')?.value || null,
      defaultPortOfDestination: (document.getElementById('p_port')?.value || '').trim() || null,
      defaultShippingTerm: (document.getElementById('p_shipping_term')?.value || '').trim() || null,
      paymentTerms: (document.getElementById('p_payment')?.value || '').trim() || null,
      contractArt2Title: (document.getElementById('p_art2_title')?.value || '').trim() || null,
      contractArt2Body: (document.getElementById('p_art2_body')?.value || '').trim() || null,
      contractArt3Title: (document.getElementById('p_art3_title')?.value || '').trim() || null,
      contractArt3Body: (document.getElementById('p_art3_body')?.value || '').trim() || null,
      contractArt4Title: (document.getElementById('p_art4_title')?.value || '').trim() || null,
      contractArt4Body: (document.getElementById('p_art4_body')?.value || '').trim() || null,
      notes: combinedNotes
    };

    const submitBtn = document.getElementById('btnPartnerSaveSubmit');
    if (submitBtn) submitBtn.disabled = true;

    try {
      if (isEdit) {
        await api.put(`${endpoint}/${id}`, payload);
        showToast(`Đã cập nhật thông tin ${entityLabel.toLowerCase()} ${code}`, 'success');
      } else {
        await api.post(endpoint, payload);
        showToast(`Đã thêm mới ${entityLabel.toLowerCase()} ${code} thành công`, 'success');
      }

      const mainEl = document.getElementById('main-content');
      const targetTab = isCustomer ? 'partners-customers' : 'partners-suppliers';

      if (keepOpenForNew) {
        if (mainEl) await renderPartners(mainEl, targetTab);
        window.openPartnerModal(null, currentType);
      } else {
        closeModal();
        if (mainEl) await renderPartners(mainEl, targetTab);
      }
    } catch {
      if (submitBtn) submitBtn.disabled = false;
    }
  };

  document.getElementById('btnPartnerSaveSubmit')?.addEventListener('click', () => submitPartner(false));
  document.getElementById('btnPartnerSaveAndNew')?.addEventListener('click', () => submitPartner(true));
  document.getElementById('ptnDrawerForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    submitPartner(false);
  });
};

window.duplicatePartnerRecord = (id, typeFilter) => {
  const list = typeFilter === 'CUSTOMER' ? customersCache : suppliersCache;
  const source = list.find(p => p.id === id);
  if (!source) return;
  const copy = {
    ...source,
    id: null,
    code: generateSuggestedPartnerCode(typeFilter),
    name: `${source.name} (Chi nhánh)`
  };
  window.openPartnerModal(null, typeFilter, copy);
};

window.deletePartnerRecord = async (id, name, typeFilter) => {
  const isCust = typeFilter === 'CUSTOMER';
  const entityLabel = isCust ? 'Khách hàng' : 'Nhà cung cấp';
  const endpoint = isCust ? '/api/customers' : '/api/suppliers';
  const ok = await showConfirm({
    title: `Xóa ${entityLabel}`,
    message: `Bạn có chắc chắn muốn xóa ${entityLabel.toLowerCase()} này khỏi danh bạ?`,
    highlight: name || '',
    type: 'danger',
    confirmText: `Xóa ${entityLabel.toLowerCase()}`
  });
  if (!ok) return;
  try {
    await api.delete(`${endpoint}/${id}`);
    selectedPartnerIds.delete(id);
    showToast(`Đã xóa ${entityLabel.toLowerCase()} ${name}`, 'success');
    const mainEl = document.getElementById('main-content');
    if (mainEl) await renderPartners(mainEl, isCust ? 'partners-customers' : 'partners-suppliers');
  } catch {}
};

// ============================================================================
// 3. SLIDE-OVER HỒ SƠ CHI TIẾT ĐỐI TÁC & LỊCH SỬ LÔ HÀNG (820px)
// ============================================================================
window.openPartnerDetailModal = async (id, typeFilter = 'SUPPLIER') => {
  const list = typeFilter === 'CUSTOMER' ? customersCache : suppliersCache;
  const partner = list.find(p => p.id === id) || customersCache.find(p => p.id === id) || suppliersCache.find(p => p.id === id);
  if (!partner) return;

  const isCustomer = partner.type === 'CUSTOMER';
  const entityLabel = isCustomer ? 'Khách hàng' : 'Nhà cung cấp';
  const meta = parsePartnerNotes(partner.notes);

  const pNameLow = (partner.name || '').trim().toLowerCase();
  const linkedShipments = allShipmentsCache.filter(s => {
    if (isCustomer && s.customerId === partner.id) return true;
    if (!isCustomer && s.supplierId === partner.id) return true;
    const sPartner = ((isCustomer ? s.customerName : s.supplierName) || '').trim().toLowerCase();
    return sPartner && sPartner === pNameLow;
  });

  const usdTotal = linkedShipments
    .filter(s => (s.currency || 'USD').toUpperCase() !== 'VND')
    .reduce((sum, s) => sum + Number(s.totalValue || s.totalValueUsd || s.totalAmount || 0), 0);
  const vndTotal = linkedShipments
    .filter(s => (s.currency || 'USD').toUpperCase() === 'VND')
    .reduce((sum, s) => sum + Number(s.totalValue || s.totalAmount || 0), 0);

  const turnoverDisplay = (vndTotal > 0 && usdTotal === 0)
    ? `${Math.round(vndTotal).toLocaleString('vi-VN')} ₫`
    : `$${usdTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const titleHtml = `
    <span class="ptn-drw-head">
      <span class="ptn-drw-badge ${isCustomer ? 'is-customer' : ''}">${esc(partner.code)}</span>
      <span class="ptn-drw-title">Hồ sơ ${entityLabel}: ${esc(partner.name)}</span>
    </span>
  `;

  const bodyHtml = `
    <div class="ptn-prof-root">
      <div class="ptn-prof-stats">
        <div class="ptn-stat-card">
          <span class="ptn-stat-lbl">Phân loại &amp; Quốc gia</span>
          <span class="ptn-stat-val" style="font-family:inherit; font-size:14.5px;">${entityLabel} · ${esc(partner.country || '—')}</span>
          <span class="ptn-stat-sub">MST: ${esc(partner.taxCode || 'Chưa cập nhật')}</span>
        </div>

        <div class="ptn-stat-card">
          <span class="ptn-stat-lbl">Tổng lô hàng đã giao dịch</span>
          <span class="ptn-stat-val is-primary">${Math.max(linkedShipments.length, partner.shipmentCount || 0)} lô</span>
          <span class="ptn-stat-sub">Incoterm: <strong>${esc(partner.defaultIncoterm || '—')}</strong> · Tiền tệ: <strong>${esc(meta.currency)}</strong></span>
        </div>

        <div class="ptn-stat-card">
          <span class="ptn-stat-lbl">Tổng kim ngạch lũy kế</span>
          <span class="ptn-stat-val is-green">${turnoverDisplay}</span>
          <span class="ptn-stat-sub">PTTT: ${esc(partner.paymentTerms || 'Theo hợp đồng')}</span>
        </div>
      </div>

      <div class="ptn-section">
        <div class="ptn-section-head">
          <span class="ptn-section-title">
            <i data-lucide="contact"></i>
            <span>Thông tin liên hệ, Địa chỉ &amp; Ngân hàng</span>
          </span>
        </div>
        <div class="ptn-kv-grid">
          <div class="ptn-kv-row">
            <span class="ptn-kv-lbl">Người đại diện ký HĐ (Represented)</span>
            <span class="ptn-kv-val">${esc(partner.representative || partner.contactPerson || '—')}</span>
          </div>
          <div class="ptn-kv-row">
            <span class="ptn-kv-lbl">Điện thoại / Fax</span>
            <span class="ptn-kv-val">${esc([partner.phone, partner.fax ? `FAX: ${partner.fax}` : ''].filter(Boolean).join(' · ') || '—')}</span>
          </div>
          <div class="ptn-kv-row">
            <span class="ptn-kv-lbl">Email chứng từ</span>
            <span class="ptn-kv-val" style="color:var(--brand-primary);">${esc(partner.email || '—')}</span>
          </div>
          <div class="ptn-kv-row">
            <span class="ptn-kv-lbl">Cảng đích &amp; Shipping Term</span>
            <span class="ptn-kv-val">${esc([partner.defaultPortOfDestination || meta.defaultPort, partner.defaultShippingTerm].filter(Boolean).join(' · ') || '—')}</span>
          </div>
          <div class="ptn-kv-row is-full">
            <span class="ptn-kv-lbl">Địa chỉ trụ sở</span>
            <span class="ptn-kv-val">${esc(partner.address || '—')}</span>
          </div>
          ${(partner.bankAccount || partner.bankName || meta.bankInfo) ? `
            <div class="ptn-kv-row is-full">
              <span class="ptn-kv-lbl">Ngân hàng đối tác (Party B Bank)</span>
              <span class="ptn-kv-val" style="color:var(--brand-primary);">
                ${partner.bankAccount ? `<strong>STK: ${esc(partner.bankAccount)}</strong> · ` : ''}
                ${esc([partner.bankName || meta.bankInfo, partner.bankAddress].filter(Boolean).join(', '))}
              </span>
            </div>
          ` : ''}
          ${(partner.contractArt2Body || partner.contractArt3Body || partner.contractArt4Body) ? `
            <div class="ptn-kv-row is-full">
              <span class="ptn-kv-lbl">Điều khoản Sales Contract (Art. 2 / 3 / 4)</span>
              <span class="ptn-kv-val" style="font-weight:400; font-size:12px; white-space:pre-line; line-height:1.45;">
                ${partner.contractArt2Body ? `<strong>Article 2 (${esc(partner.contractArt2Title || 'Payment term')}):</strong> ${esc(partner.contractArt2Body)}\n` : ''}${partner.contractArt3Body ? `<strong>Article 3 (${esc(partner.contractArt3Title || 'Shipment')}):</strong> ${esc(partner.contractArt3Body)}\n` : ''}${partner.contractArt4Body ? `<strong>Article 4 (${esc(partner.contractArt4Title || 'Other conditions')}):</strong> ${esc(partner.contractArt4Body)}` : ''}
              </span>
            </div>
          ` : ''}
          ${meta.cleanNotes ? `
            <div class="ptn-kv-row is-full">
              <span class="ptn-kv-lbl">Ghi chú nội bộ</span>
              <span class="ptn-kv-val" style="font-weight:400;">${esc(meta.cleanNotes)}</span>
            </div>
          ` : ''}
        </div>
      </div>

      <div class="ptn-hist-wrap">
        <div class="ptn-hist-head">
          <span style="font-size:12.5px; font-weight:700; color:var(--text-main);">Lịch sử lô hàng xuất nhập khẩu (${linkedShipments.length})</span>
          <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="ptnProfNewShipment">
            <i data-lucide="plus"></i>
            <span>Tạo lô hàng mới</span>
          </button>
        </div>

        ${linkedShipments.length === 0 ? `
          <div style="padding:26px; text-align:center; color:var(--text-muted); font-size:12.5px;">
            Chưa có lô hàng nào được liên kết trực tiếp với ${entityLabel.toLowerCase()} này.
          </div>
        ` : `
          <div class="ptn-hist-scroll">
            <table class="ptn-hist-tbl">
              <thead>
                <tr>
                  <th>Mã lô hàng</th>
                  <th>Loại hình</th>
                  <th>Hành trình (POL → POD)</th>
                  <th style="text-align:center;">Incoterm</th>
                  <th style="text-align:right;">Kim ngạch</th>
                  <th style="text-align:center;">Mở hồ sơ</th>
                </tr>
              </thead>
              <tbody>
                ${linkedShipments.map(s => {
                  const cur = (s.currency || 'USD').toUpperCase();
                  const val = Number(s.totalValue || s.totalValueUsd || 0);
                  const valTxt = cur === 'VND'
                    ? `${Math.round(val).toLocaleString('vi-VN')} ₫`
                    : (cur === 'USD'
                      ? `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : `${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`);
                  return `
                    <tr>
                      <td>
                        <button type="button" class="ptn-code-btn" data-prof-ship="${esc(s.id)}">
                          ${esc(s.shipmentCode || s.code || '—')}
                        </button>
                      </td>
                      <td>${(s.type || '').toUpperCase().includes('EXPORT') ? 'Xuất khẩu' : 'Nhập khẩu'}</td>
                      <td>${esc(s.portOfLoading || '—')} → ${esc(s.portOfDischarge || '—')}</td>
                      <td style="text-align:center;"><span class="ptn-incoterm-badge">${esc(s.deliveryTerm || s.incoterm || 'CIF')}</span></td>
                      <td style="text-align:right; font-family:var(--font-mono); font-weight:600; color:var(--amis-green);">${valTxt}</td>
                      <td style="text-align:center;">
                        <button type="button" class="uwx-btn uwx-btn-xs" data-prof-ship="${esc(s.id)}">Chứng từ →</button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    </div>
  `;

  const footerHtml = `
    <div class="ptn-drw-footer">
      <button type="button" class="uwx-btn" id="ptnProfClose">Đóng</button>
      <button type="button" class="uwx-btn uwx-btn-primary" id="ptnProfEdit">
        <i data-lucide="pencil"></i>
        <span>Chỉnh sửa hồ sơ</span>
      </button>
    </div>
  `;

  openModal(titleHtml, bodyHtml, footerHtml, { variant: 'drawer', width: '820px' });
  refreshIcons();

  document.getElementById('ptnProfClose')?.addEventListener('click', () => closeModal());
  document.getElementById('ptnProfEdit')?.addEventListener('click', () => {
    closeModal();
    window.openPartnerModal(partner.id, partner.type);
  });
  document.getElementById('ptnProfNewShipment')?.addEventListener('click', () => {
    closeModal();
    window.appNavigateTo?.('shipment-form');
  });
  document.querySelectorAll('[data-prof-ship]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeModal();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-prof-ship'));
    });
  });
};

// ============================================================================
// 4. HÃNG TÀU & ĐẠI LÝ FORWARDER (.uwx-workspace + .ptn-*)
// ============================================================================
async function renderForwardersWorkspace(container) {
  const catalog = loadForwardersCatalog();
  const validIds = new Set(catalog.map(f => f.id));
  for (const id of Array.from(selectedForwarderIds)) {
    if (!validIds.has(id)) selectedForwarderIds.delete(id);
  }

  container.innerHTML = `
    <div class="uwx-workspace">
      <div class="uwx-toolbar ptn-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="fwBtnAdd" class="uwx-btn uwx-btn-primary">
            <i data-lucide="plus"></i>
            <span>Thêm Hãng tàu / Forwarder</span>
          </button>

          <button type="button" id="fwBtnEdit" class="uwx-btn" disabled>
            <i data-lucide="pencil"></i>
            <span>Sửa</span>
          </button>

          <button type="button" id="fwBtnDelete" class="uwx-btn uwx-btn-danger" disabled>
            <i data-lucide="trash-2"></i>
            <span>Xóa</span>
          </button>
        </div>

        <div class="uwx-tb-right">
          <select id="fwTypeSelect" class="uwx-select">
            <option value="ALL" ${fwState.typeFilter === 'ALL' ? 'selected' : ''}>Tất cả loại hình</option>
            <option value="SHIPPING_LINE" ${fwState.typeFilter === 'SHIPPING_LINE' ? 'selected' : ''}>Hãng tàu (Carrier)</option>
            <option value="FORWARDER" ${fwState.typeFilter === 'FORWARDER' ? 'selected' : ''}>Đại lý Forwarder</option>
          </select>

          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="fwSearchInput" value="${esc(fwState.keyword)}" placeholder="Tìm mã, tên hãng tàu, liên hệ..." autocomplete="off">
          </div>

          <button type="button" id="fwBtnRefresh" class="uwx-btn uwx-btn-icon" title="Nạp lại">
            <i data-lucide="refresh-cw"></i>
          </button>
        </div>
      </div>

      <div class="uwx-table-scroll" id="fwTableScroll">
        <table class="uwx-table ptn-table">
          <thead id="fwThead"></thead>
          <tbody id="fwTbody"></tbody>
        </table>
      </div>

      <div class="uwx-ledger-foot" id="fwLedgerFoot"></div>
      <div id="fwPaginationBar"></div>
    </div>
  `;

  refreshIcons();

  const renderFwAll = () => {
    const list = loadForwardersCatalog();
    const kw = fwState.keyword.trim().toLowerCase();
    const filtered = list.filter(f => {
      if (fwState.typeFilter !== 'ALL' && f.type !== fwState.typeFilter) return false;
      if (!kw) return true;
      return [f.code, f.name, f.contactPerson, f.phone, f.email, f.notes].filter(Boolean).join(' ').toLowerCase().includes(kw);
    });
    filtered.sort((a, b) => String(a[fwState.sortCol] || '').localeCompare(String(b[fwState.sortCol] || ''), 'vi') * (fwState.sortDir === 'asc' ? 1 : -1));

    const sliced = sliceMisaPage(filtered, fwState.page, fwState.pageSize);
    fwState.page = sliced.page;
    const pageItems = sliced.pageItems;

    const thead = document.getElementById('fwThead');
    if (thead) {
      thead.innerHTML = `
        <tr>
          <th class="uwx-col-check"><input type="checkbox" id="fwCheckAll"></th>
          <th style="width:115px;">Mã đơn vị</th>
          <th style="min-width:230px;">Tên Hãng tàu / Đại lý Forwarder</th>
          <th class="ptn-col-center" style="width:120px;">Phân loại</th>
          <th style="min-width:210px;">Người liên hệ (Booking / Docs)</th>
          <th style="width:150px;">Tra cứu Vận đơn</th>
          <th style="min-width:210px;">Ghi chú tuyến vận chuyển</th>
          <th class="uwx-col-actions ptn-col-actions">Thao tác</th>
        </tr>
      `;
    }

    const tbody = document.getElementById('fwTbody');
    if (tbody) {
      if (sliced.total === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="uwx-empty-cell">Chưa có dữ liệu Hãng tàu / Forwarder phù hợp.</td></tr>`;
      } else {
        tbody.innerHTML = pageItems.map(f => {
          const isSel = selectedForwarderIds.has(f.id);
          const contactMeta = [f.phone, f.email].filter(Boolean).join(' · ');
          return `
            <tr data-id="${esc(f.id)}" class="ptn-main-row ${isSel ? 'is-selected' : ''}">
              <td class="uwx-col-check"><input type="checkbox" class="fw-row-chk" value="${esc(f.id)}" ${isSel ? 'checked' : ''}></td>
              <td><span class="ptn-code-btn" style="cursor:default;">${esc(f.code)}</span></td>
              <td style="font-weight:600;">${esc(f.name)}</td>
              <td class="ptn-col-center"><span class="ptn-incoterm-badge">${f.type === 'SHIPPING_LINE' ? 'Hãng tàu' : 'Forwarder'}</span></td>
              <td>
                <div class="ptn-stack">
                  <span style="font-size:12.5px; font-weight:500;">${esc(f.contactPerson || '—')}</span>
                  ${contactMeta ? `<div class="ptn-subline">${esc(contactMeta)}</div>` : ''}
                </div>
              </td>
              <td>
                ${f.trackingUrl
                  ? `<a href="${esc(f.trackingUrl)}" target="_blank" rel="noopener" style="color:var(--brand-primary); font-size:12px; font-weight:600; text-decoration:none;">Tra cứu Cont/B-L ↗</a>`
                  : '<span class="uwx-muted-dash">—</span>'}
              </td>
              <td><div class="ptn-subline" style="color:var(--text-secondary);" title="${esc(f.notes || '')}">${esc(f.notes || '—')}</div></td>
              <td class="uwx-col-actions ptn-col-actions">
                <div class="uwx-action-group">
                  <button type="button" class="uwx-icon-btn" data-fw-edit="${esc(f.id)}" title="Chỉnh sửa"><i data-lucide="pencil"></i></button>
                  <button type="button" class="uwx-icon-btn is-danger" data-fw-del="${esc(f.id)}" data-fw-code="${esc(f.code)}" title="Xóa"><i data-lucide="trash-2"></i></button>
                </div>
              </td>
            </tr>
          `;
        }).join('');
      }
    }

    refreshIcons();

    const syncFwSel = () => {
      const cnt = selectedForwarderIds.size;
      const bEdit = document.getElementById('fwBtnEdit');
      const bDel = document.getElementById('fwBtnDelete');
      if (bEdit) bEdit.disabled = cnt !== 1;
      if (bDel) bDel.disabled = cnt === 0;
    };
    syncFwSel();

    const chkAll = document.getElementById('fwCheckAll');
    if (chkAll) {
      chkAll.checked = pageItems.length > 0 && pageItems.every(r => selectedForwarderIds.has(r.id));
      chkAll.addEventListener('change', (e) => {
        pageItems.forEach(r => e.target.checked ? selectedForwarderIds.add(r.id) : selectedForwarderIds.delete(r.id));
        renderFwAll();
      });
    }

    tbody?.querySelectorAll('.fw-row-chk').forEach(cb => {
      cb.addEventListener('change', () => {
        if (cb.checked) selectedForwarderIds.add(cb.value);
        else selectedForwarderIds.delete(cb.value);
        cb.closest('tr')?.classList.toggle('is-selected', cb.checked);
        syncFwSel();
      });
    });

    tbody?.querySelectorAll('[data-fw-edit]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.openForwarderModal(btn.getAttribute('data-fw-edit'));
      });
    });

    tbody?.querySelectorAll('[data-fw-del]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.deleteForwarderRecord(btn.getAttribute('data-fw-del'), btn.getAttribute('data-fw-code'));
      });
    });

    const foot = document.getElementById('fwLedgerFoot');
    if (foot) {
      const linesCnt = filtered.filter(f => f.type === 'SHIPPING_LINE').length;
      const fwdCnt = filtered.length - linesCnt;
      foot.innerHTML = `
        <div class="uwx-ledger-metrics">
          <span class="uwx-ledger-metric">Tổng đơn vị vận tải: <strong>${filtered.length}</strong> <span>(Hãng tàu: ${linesCnt} · Forwarder: ${fwdCnt})</span></span>
        </div>
        <div style="font-size:11.5px; color:var(--text-muted);">Danh mục phục vụ chọn Hãng tàu &amp; Tra cứu hành trình vận đơn</div>
      `;
    }

    renderMisaPagination('fwPaginationBar', {
      total: sliced.total,
      page: fwState.page,
      pageSize: fwState.pageSize,
      storageKey: 'xnk_forwarders_page_size',
      label: 'đơn vị vận tải',
      scrollTarget: '#fwTableScroll',
      onPageChange: (p) => { fwState.page = p; renderFwAll(); },
      onPageSizeChange: (sz) => { fwState.pageSize = sz; fwState.page = 1; renderFwAll(); }
    });
  };

  renderFwAll();

  document.getElementById('fwBtnAdd')?.addEventListener('click', () => window.openForwarderModal(null));
  document.getElementById('fwBtnEdit')?.addEventListener('click', () => {
    const id = Array.from(selectedForwarderIds)[0];
    if (id) window.openForwarderModal(id);
  });
  document.getElementById('fwBtnDelete')?.addEventListener('click', async () => {
    const ids = Array.from(selectedForwarderIds);
    if (ids.length === 1) {
      const target = loadForwardersCatalog().find(f => f.id === ids[0]);
      if (target) await window.deleteForwarderRecord(target.id, target.code);
    }
  });
  document.getElementById('fwBtnRefresh')?.addEventListener('click', () => renderPartners(container, 'forwarders'));
  document.getElementById('fwSearchInput')?.addEventListener('input', (e) => {
    fwState.keyword = e.target.value || '';
    fwState.page = 1;
    renderFwAll();
  });
  document.getElementById('fwTypeSelect')?.addEventListener('change', (e) => {
    fwState.typeFilter = e.target.value || 'ALL';
    fwState.page = 1;
    renderFwAll();
  });
}

window.openForwarderModal = async (id = null) => {
  const isEdit = Boolean(id);
  const currentFw = loadForwardersCatalog();
  let fw = { type: 'SHIPPING_LINE', code: `FW-${new Date().getFullYear()}-${String(currentFw.length + 1).padStart(3, '0')}` };
  if (isEdit) {
    const found = currentFw.find(x => x.id === id);
    if (found) fw = { ...found };
  }

  const titleHtml = `
    <span class="ptn-drw-head">
      <span class="ptn-drw-badge">VẬN TẢI</span>
      <span class="ptn-drw-title">${isEdit ? `Chỉnh sửa Hãng tàu / Forwarder: ${esc(fw.code)}` : 'Thêm mới Hãng tàu &amp; Đại lý Forwarder'}</span>
    </span>
  `;

  const bodyHtml = `
    <form class="ptn-form" id="fwDrawerForm" autocomplete="off">
      <div class="ptn-section">
        <div class="ptn-grid-2">
          <div class="ptn-field">
            <label class="ptn-label is-req" for="f_code">Mã hãng tàu / Forwarder</label>
            <input type="text" id="f_code" class="ptn-input is-code" value="${esc(fw.code || '')}" autocomplete="off" required>
          </div>
          <div class="ptn-field">
            <label class="ptn-label is-req" for="f_type">Loại hình đơn vị</label>
            <select id="f_type" class="ptn-select">
              <option value="SHIPPING_LINE" ${fw.type === 'SHIPPING_LINE' ? 'selected' : ''}>Hãng Tàu Biển (Shipping Line)</option>
              <option value="FORWARDER" ${fw.type === 'FORWARDER' ? 'selected' : ''}>Đại Lý Giao Nhận (Forwarder)</option>
            </select>
          </div>
        </div>

        <div class="ptn-field">
          <label class="ptn-label is-req" for="f_name">Tên đầy đủ Hãng tàu / Đại lý vận tải</label>
          <input type="text" id="f_name" class="ptn-input is-bold" value="${esc(fw.name || '')}" autocomplete="off" required>
        </div>

        <div class="ptn-grid-3">
          <div class="ptn-field">
            <label class="ptn-label" for="f_contact">Người liên hệ (Booking / Docs)</label>
            <input type="text" id="f_contact" class="ptn-input" value="${esc(fw.contactPerson || '')}" autocomplete="off">
          </div>
          <div class="ptn-field">
            <label class="ptn-label" for="f_phone">Số điện thoại</label>
            <input type="text" id="f_phone" class="ptn-input" value="${esc(fw.phone || '')}" autocomplete="off">
          </div>
          <div class="ptn-field">
            <label class="ptn-label" for="f_email">Email chứng từ / Arrival Notice</label>
            <input type="email" id="f_email" class="ptn-input" value="${esc(fw.email || '')}" autocomplete="off">
          </div>
        </div>

        <div class="ptn-field">
          <label class="ptn-label" for="f_url">Đường dẫn tra cứu Container / B-L (Tracking URL)</label>
          <input type="url" id="f_url" class="ptn-input" value="${esc(fw.trackingUrl || '')}" autocomplete="off">
        </div>

        <div class="ptn-field">
          <label class="ptn-label" for="f_notes">Ghi chú tuyến thế mạnh &amp; Local Charges</label>
          <textarea id="f_notes" class="ptn-textarea" rows="3">${esc(fw.notes || '')}</textarea>
        </div>
      </div>
    </form>
  `;

  const footerHtml = `
    <div class="ptn-drw-footer" style="justify-content:flex-end;">
      <button type="button" class="uwx-btn" id="fwFormCancel">Hủy bỏ</button>
      <button type="button" class="uwx-btn uwx-btn-primary" id="btnSaveFwSubmit">
        <i data-lucide="check"></i>
        <span>${isEdit ? 'Cập nhật đơn vị' : 'Lưu đơn vị'}</span>
      </button>
    </div>
  `;

  openModal(titleHtml, bodyHtml, footerHtml, {
    variant: 'drawer',
    width: '660px',
    staticBackdrop: true
  });
  refreshIcons();

  document.getElementById('fwFormCancel')?.addEventListener('click', () => closeModal());
  document.getElementById('btnSaveFwSubmit')?.addEventListener('click', async () => {
    const code = (document.getElementById('f_code')?.value || '').trim().toUpperCase();
    const name = (document.getElementById('f_name')?.value || '').trim();
    if (!code || !name) {
      showToast('Vui lòng nhập Mã và Tên đơn vị vận tải!', 'warning');
      return;
    }
    const list = loadForwardersCatalog();
    const item = {
      id: isEdit ? id : `fw-${Date.now()}`,
      code,
      name,
      type: document.getElementById('f_type')?.value || 'SHIPPING_LINE',
      contactPerson: (document.getElementById('f_contact')?.value || '').trim(),
      phone: (document.getElementById('f_phone')?.value || '').trim(),
      email: (document.getElementById('f_email')?.value || '').trim(),
      trackingUrl: (document.getElementById('f_url')?.value || '').trim(),
      notes: (document.getElementById('f_notes')?.value || '').trim()
    };
    if (isEdit) {
      const idx = list.findIndex(x => x.id === id);
      if (idx >= 0) list[idx] = item;
      showToast('Đã cập nhật thông tin hãng tàu / forwarder', 'success');
    } else {
      list.unshift(item);
      showToast('Đã thêm mới hãng tàu / forwarder', 'success');
    }
    saveForwardersCatalog(list);
    closeModal();
    const mainEl = document.getElementById('main-content');
    if (mainEl) await renderPartners(mainEl, 'forwarders');
  });
};

window.deleteForwarderRecord = async (id, code) => {
  const ok = await showConfirm({
    title: 'Xóa Hãng tàu / Forwarder',
    message: 'Bạn có chắc chắn muốn xóa đơn vị vận tải này khỏi danh mục?',
    highlight: code || '',
    type: 'danger',
    confirmText: 'Xóa'
  });
  if (!ok) return;
  const list = loadForwardersCatalog().filter(x => x.id !== id);
  saveForwardersCatalog(list);
  selectedForwarderIds.delete(id);
  showToast(`Đã xóa đơn vị vận tải ${code}`, 'success');
  const mainEl = document.getElementById('main-content');
  if (mainEl) await renderPartners(mainEl, 'forwarders');
};

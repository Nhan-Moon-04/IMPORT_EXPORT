/**
 * IMEX N — Quản Lý Danh Sách Lô Hàng Hợp Nhất (/shipments-import, /shipments-export, /shipments)
 * Canonical Master Data Workspace (.uwx-*) & shipments-import.css (.shi-*).
 * Hỗ trợ 3 chế độ đồng bộ giao diện:
 *   - 'Import' : /shipments-import (Lô hàng Nhập khẩu)
 *   - 'Export' : /shipments-export (Lô hàng Xuất khẩu)
 *   - 'All'    : /shipments        (Tất cả lô hàng XNK)
 */
import { api, API_BASE, getToken, showToast, showConfirm, openModal, closeModal } from "../../core/api.js";
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from "../../core/pagination.js";
import { loadColumnPrefs, saveColumnPrefs, renderDraggableColumnList, reorderColumnsInPlace } from "../../core/columnPrefs.js";
import { openShipmentForm, setShipmentFilterContext } from "./shipments.js";

const MIN_VISIBLE_COLS = 4;

const MODE_CONFIG = {
  Import: {
    mode: 'Import',
    filterContext: 'Import',
    addLabel: 'Thêm lô nhập',
    codeHeader: 'Mã lô nhập',
    partnerLabel: 'Nhà cung cấp',
    partnerAllLabel: 'Tất cả Nhà cung cấp',
    productHeader: 'Mặt hàng sợi nhập',
    pageLabel: 'lô nhập khẩu',
    ledgerQtyLabel: 'Tổng khối lượng nhập',
    excelSheet: 'Lo_Hang_Nhap_Khau',
    excelPrefix: 'Lo_Hang_Nhap_Khau',
    colStorageKey: 'xnk_shipments_import_cols_v2',
    pageSizeKey: 'xnk_shipments_import_page_size',
    searchPlaceholder: 'Tìm mã lô, NCC, Invoice, tờ khai, cont...',
    emptyTitle: 'Không tìm thấy lô hàng nhập khẩu phù hợp',
    loadingText: 'Đang tải danh sách lô hàng nhập khẩu...'
  },
  Export: {
    mode: 'Export',
    filterContext: 'Export',
    addLabel: 'Thêm lô xuất',
    codeHeader: 'Mã lô xuất',
    partnerLabel: 'Khách hàng',
    partnerAllLabel: 'Tất cả Khách hàng',
    productHeader: 'Mặt hàng sợi xuất',
    pageLabel: 'lô xuất khẩu',
    ledgerQtyLabel: 'Tổng khối lượng xuất',
    excelSheet: 'Lo_Hang_Xuat_Khau',
    excelPrefix: 'Lo_Hang_Xuat_Khau',
    colStorageKey: 'xnk_shipments_export_cols_v1',
    pageSizeKey: 'xnk_shipments_export_page_size',
    searchPlaceholder: 'Tìm mã lô, Khách hàng, Invoice, tờ khai, cont...',
    emptyTitle: 'Không tìm thấy lô hàng xuất khẩu phù hợp',
    loadingText: 'Đang tải danh sách lô hàng xuất khẩu...'
  },
  All: {
    mode: 'All',
    filterContext: 'All',
    addLabel: 'Thêm lô hàng',
    codeHeader: 'Mã lô hàng',
    partnerLabel: 'Đối tác (NCC / KH)',
    partnerAllLabel: 'Tất cả Đối tác',
    productHeader: 'Mặt hàng sợi XNK',
    pageLabel: 'lô hàng',
    ledgerQtyLabel: 'Tổng khối lượng',
    excelSheet: 'Tat_Ca_Lo_Hang_XNK',
    excelPrefix: 'Tat_Ca_Lo_Hang_XNK',
    colStorageKey: 'xnk_shipments_all_cols_v1',
    pageSizeKey: 'xnk_shipments_all_page_size',
    searchPlaceholder: 'Tìm mã lô, NCC/KH, Invoice, tờ khai, cont...',
    emptyTitle: 'Không tìm thấy lô hàng phù hợp',
    loadingText: 'Đang tải danh sách toàn bộ lô hàng...'
  }
};

function getDefaultColumnsForMode(mode) {
  const cfg = MODE_CONFIG[mode] || MODE_CONFIG.Import;
  const isAll = mode === 'All';
  const cols = [];
  if (isAll) {
    cols.push({ key: 'flow', label: 'Loại hình', visible: true, sortable: true, width: '92px' });
  }
  cols.push(
    { key: 'partner',      label: cfg.partnerLabel,        visible: true,  sortable: true,  minWidth: isAll ? '200px' : '220px' },
    { key: 'products',     label: cfg.productHeader,       visible: true,  sortable: true,  minWidth: isAll ? '280px' : '320px' },
    { key: 'quantity',     label: 'Khối lượng (KG)',       visible: true,  sortable: true,  width: '116px', right: true },
    { key: 'invoices',     label: 'Số Invoice',            visible: true,  sortable: true,  width: '112px' },
    { key: 'declarations', label: 'Tờ khai HQ',            visible: true,  sortable: true,  width: '124px' },
    { key: 'containers',   label: 'Container',             visible: true,  sortable: true,  width: '104px' },
    { key: 'etd',          label: 'ETD',                   visible: false, sortable: true,  width: '104px' },
    { key: 'eta',          label: 'Ngày cập cảng (ETA)',   visible: true,  sortable: true,  width: '126px' },
    { key: 'value',        label: 'Tổng giá trị',          visible: true,  sortable: true,  width: '120px', right: true },
    { key: 'status',       label: 'Trạng thái',            visible: true,  sortable: true,  minWidth: '150px' }
  );
  return cols;
}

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

function isExportShipment(s) {
  return String(s?.type || '').toLowerCase() === 'export';
}

function getPartnerName(s) {
  if (isExportShipment(s)) return (s?.customerName || s?.supplierName || '').trim();
  return (s?.supplierName || s?.customerName || '').trim();
}

function loadSavedCols(mode) {
  const cfg = MODE_CONFIG[mode] || MODE_CONFIG.Import;
  return loadColumnPrefs(cfg.colStorageKey, getDefaultColumnsForMode(mode), MIN_VISIBLE_COLS);
}

function saveCols(mode, cols) {
  const cfg = MODE_CONFIG[mode] || MODE_CONFIG.Import;
  saveColumnPrefs(cfg.colStorageKey, cols);
}

function getStatusMeta(status) {
  const sStr = String(status ?? '').trim();
  const dict = {
    '0':                  { label: 'Bản nháp',            dot: '#94a3b8', order: 1 },
    'Draft':              { label: 'Bản nháp',            dot: '#94a3b8', order: 1 },
    '1':                  { label: 'Chuẩn bị chứng từ',   dot: '#f59e0b', order: 2 },
    'PreparingDocuments': { label: 'Chuẩn bị chứng từ',   dot: '#f59e0b', order: 2 },
    '10':                 { label: 'Chờ thanh toán',      dot: '#ea580c', order: 3 },
    'PendingPayment':     { label: 'Chờ thanh toán',      dot: '#ea580c', order: 3 },
    '11':                 { label: 'Đã thanh toán 30%',   dot: '#ea580c', order: 4 },
    'Paid30':             { label: 'Đã thanh toán 30%',   dot: '#ea580c', order: 4 },
    '12':                 { label: 'Đã thanh toán 70%',   dot: '#ea580c', order: 5 },
    'Paid70':             { label: 'Đã thanh toán 70%',   dot: '#ea580c', order: 5 },
    '13':                 { label: 'Chờ nhập hàng',       dot: '#f59e0b', order: 6 },
    'PendingImport':      { label: 'Chờ nhập hàng',       dot: '#f59e0b', order: 6 },
    '2':                  { label: 'Yêu cầu Booking',     dot: '#0284c7', order: 7 },
    'BookingRequested':   { label: 'Yêu cầu Booking',     dot: '#0284c7', order: 7 },
    '3':                  { label: 'Đã xác nhận Booking', dot: '#0284c7', order: 8 },
    'BookingConfirmed':   { label: 'Đã xác nhận Booking', dot: '#0284c7', order: 8 },
    '4':                  { label: 'Đang vận chuyển',     dot: '#6366f1', order: 9 },
    'InTransit':          { label: 'Đang vận chuyển',     dot: '#6366f1', order: 9 },
    '5':                  { label: 'Đã đến cảng',         dot: '#14b8a6', order: 10 },
    'Arrived':            { label: 'Đã đến cảng',         dot: '#14b8a6', order: 10 },
    '6':                  { label: 'Làm thủ tục HQ',      dot: '#eab308', order: 11 },
    'CustomsProcessing':  { label: 'Làm thủ tục HQ',      dot: '#eab308', order: 11 },
    '7':                  { label: 'Đã thông quan',       dot: '#10b981', order: 12 },
    'CustomsCleared':     { label: 'Đã thông quan',       dot: '#10b981', order: 12 },
    '8':                  { label: 'Đã hoàn thành',       dot: '#16a34a', order: 13 },
    'Completed':          { label: 'Đã hoàn thành',       dot: '#16a34a', order: 13 },
    'WarehouseStored':    { label: 'Đã nhập kho',         dot: '#16a34a', order: 13 },
    '9':                  { label: 'Đã hủy',              dot: '#ef4444', order: 14 },
    'Cancelled':          { label: 'Đã hủy',              dot: '#ef4444', order: 14 }
  };
  return dict[sStr] || { label: sStr || 'Bản nháp', dot: '#64748b', order: 99 };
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

function getEffectiveEtd(s) {
  const stored = localStorage.getItem(`xnk_shipment_etd_${s.id}`);
  return stored || s.bookings?.[0]?.etd || s.etd || null;
}

function getEffectiveEta(s) {
  return s.expectedDate || s.bookings?.[0]?.eta || null;
}

function getEffectiveDateYmd(s, mode = 'auto') {
  const etdVal = getEffectiveEtd(s);
  const etaVal = getEffectiveEta(s);
  if (mode === 'eta') return toLocalYmd(etaVal);
  if (mode === 'etd') return toLocalYmd(etdVal);
  if (mode === 'created') return toLocalYmd(s.createdAt);
  return toLocalYmd(etaVal || etdVal || s.customsDeclarations?.[0]?.declarationDate || s.createdAt);
}

function getEtaWarning(s) {
  const st = String(s?.status ?? '').trim();
  const isDone = st === 'Completed' || st === 'Cancelled' || st === 'WarehouseStored' || st === '8' || st === '9';
  const etaRaw = getEffectiveEta(s);

  if (!etaRaw) {
    if (isDone) return { level: 'normal', badge: '', hint: '', dateStr: '', sortTs: 0 };
    return {
      level: 'missing',
      badge: 'Chưa có ETA',
      hint: 'Lô hàng chưa cập nhật ngày dự kiến cập cảng (ETA)',
      dateStr: '',
      sortTs: 0
    };
  }

  const etaDate = new Date(etaRaw);
  if (Number.isNaN(etaDate.getTime())) {
    return { level: 'missing', badge: 'Chưa có ETA', hint: 'Ngày ETA không hợp lệ', dateStr: '', sortTs: 0 };
  }

  const dateStr = etaDate.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const ts = etaDate.getTime();
  if (isDone) {
    return { level: 'normal', badge: '', hint: 'Đã hoàn tất', dateStr, sortTs: ts };
  }

  const now = new Date();
  const etaMid = new Date(etaDate.getFullYear(), etaDate.getMonth(), etaDate.getDate());
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((etaMid.getTime() - todayMid.getTime()) / 86400000);

  if (diffDays < 0) {
    return {
      level: 'overdue',
      diffDays,
      badge: `Quá ETA ${Math.abs(diffDays)}N`,
      hint: `Đã quá ETA (${dateStr}) ${Math.abs(diffDays)} ngày`,
      dateStr,
      sortTs: ts
    };
  }
  if (diffDays === 0) {
    return {
      level: 'today',
      diffDays,
      badge: 'Hôm nay',
      hint: `Dự kiến cập cảng hôm nay (${dateStr})`,
      dateStr,
      sortTs: ts
    };
  }
  if (diffDays <= 3) {
    return {
      level: 'soon',
      diffDays,
      badge: diffDays === 1 ? 'Ngày mai' : `Còn ${diffDays}N`,
      hint: `Sắp cập cảng sau ${diffDays} ngày (${dateStr})`,
      dateStr,
      sortTs: ts
    };
  }
  return { level: 'normal', diffDays, badge: '', hint: `Còn ${diffDays} ngày (${dateStr})`, dateStr, sortTs: ts };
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
let activeMode = 'Import';
let lastFilteredItems = [];
let loadedShipments = [];
let latestTimelineMap = {};
let partnerCatalog = []; // [{ name, count }]
let selectedIds = new Set();
let expandedIds = new Set();
let docCleanupFn = null;
let rowMenuCleanupFn = null;

const state = {
  keyword: '',
  flowFilter: 'ALL',      // Chỉ dùng ở chế độ 'All' ('ALL' | 'Import' | 'Export')
  partnerFilters: new Set(),
  onlyEtaAlert: false,
  dateField: 'auto',      // 'auto' | 'eta' | 'etd' | 'created'
  year: '',
  month: '',
  dateFrom: '',
  dateTo: '',
  preset: '',             // '' | 'next7' | 'month' | 'quarter'
  sortCol: 'createdAt',
  sortDir: 'desc',
  page: 1,
  pageSize: 20,
  cols: []
};

function getActiveConfig() {
  return MODE_CONFIG[activeMode] || MODE_CONFIG.Import;
}

function closeFloatingRowMenu() {
  if (typeof rowMenuCleanupFn === 'function') {
    rowMenuCleanupFn();
    rowMenuCleanupFn = null;
  }
  document.getElementById('shiFloatingRowMenu')?.remove();
}

export async function renderShipmentsImport(container) {
  return renderShipmentsWorkspace(container, 'Import');
}

export async function renderShipmentsExport(container) {
  return renderShipmentsWorkspace(container, 'Export');
}

export async function renderShipmentsAll(container) {
  return renderShipmentsWorkspace(container, 'All');
}

export async function renderShipmentsWorkspace(container, mode = 'Import') {
  if (typeof docCleanupFn === 'function') {
    docCleanupFn();
    docCleanupFn = null;
  }
  closeFloatingRowMenu();

  activeMode = MODE_CONFIG[mode] ? mode : 'Import';
  const cfg = getActiveConfig();
  setShipmentFilterContext(cfg.filterContext);

  selectedIds.clear();
  expandedIds.clear();
  Object.assign(state, {
    keyword: '',
    flowFilter: 'ALL',
    statusFilter: 'ALL',
    partnerFilters: new Set(),
    onlyEtaAlert: false,
    dateField: 'auto',
    year: '',
    month: '',
    dateFrom: '',
    dateTo: '',
    preset: '',
    sortCol: 'createdAt',
    sortDir: 'desc',
    page: 1,
    pageSize: getMisaPageSize(cfg.pageSizeKey, 20),
    cols: loadSavedCols(activeMode)
  });

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- 1. PRIMARY COMMAND & SEARCH BAR -->
      <div class="uwx-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="shiBtnAdd" class="uwx-btn uwx-btn-primary">
            <i data-lucide="plus"></i>
            <span>${esc(cfg.addLabel)}</span>
          </button>

          <span id="shiSelChip" class="uwx-sel-chip" style="display:none;">
            <span id="shiSelCountText">1 đã chọn</span>
            <button type="button" id="shiBtnClearSel" title="Bỏ chọn">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </span>

          <button type="button" id="shiBtnEdit" class="uwx-btn" disabled title="Chỉnh sửa lô hàng đang chọn">
            <i data-lucide="square-pen"></i>
            <span>Sửa</span>
          </button>

          <button type="button" id="shiBtnStatus" class="uwx-btn" disabled title="Cập nhật trạng thái lô hàng">
            <i data-lucide="refresh-ccw"></i>
            <span>Trạng thái</span>
          </button>

          <button type="button" id="shiBtnDelete" class="uwx-btn uwx-btn-danger" disabled title="Xóa lô hàng đang chọn">
            <i data-lucide="trash-2"></i>
            <span>Xóa</span>
          </button>
        </div>

        <div class="uwx-tb-right">
          <select id="shiQuickSort" class="uwx-select" title="Sắp xếp nhanh danh sách lô hàng">
            <option value="createdAt:desc">Mới tạo gần nhất</option>
            <option value="eta:asc">ETA cập cảng sớm nhất</option>
            <option value="eta:desc">ETA muộn nhất</option>
            <option value="quantity:desc">Khối lượng lớn → nhỏ</option>
            <option value="value:desc">Giá trị cao → thấp</option>
            <option value="code:asc">Mã lô A → Z</option>
          </select>

          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="shiSearchInput" placeholder="${esc(cfg.searchPlaceholder)}" autocomplete="off">
            <button type="button" id="shiBtnClearSearch" class="uwx-search-clear" title="Xóa từ khóa">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <button type="button" id="shiBtnExportExcel" class="uwx-btn" title="Xuất danh sách lô hàng ra tệp Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span id="shiExportBtnText">Xuất Excel</span>
          </button>

          <button type="button" id="shiBtnRefresh" class="uwx-btn uwx-btn-icon" title="Làm mới danh sách">
            <i data-lucide="refresh-cw"></i>
          </button>

          <div class="uwx-col-wrap" id="shiColWrap">
            <button type="button" id="shiBtnCols" class="uwx-btn uwx-btn-icon" title="Tùy chỉnh cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS} cột)">
              <i data-lucide="sliders-horizontal"></i>
            </button>
            <div class="uwx-col-popover" id="shiColPopover">
              <div class="uwx-col-head">Cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS})</div>
              <div class="uwx-col-list" id="shiColList"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="shiBtnResetCols">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="shiBtnApplyCols">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. DATE RANGE, PRESETS & PARTNER FILTER SUBBAR (KHÔNG CÓ THANH 6 TRẠNG THÁI RƯỜM RÀ) -->
      <div class="uwx-subbar">
        <div class="uwx-subbar-left">
          ${activeMode === 'All' ? `
            <select id="shiFlowSelect" class="uwx-select shi-sub-select" title="Lọc theo loại hình XNK">
              <option value="ALL">Mọi loại hình</option>
              <option value="Import">Nhập khẩu</option>
              <option value="Export">Xuất khẩu</option>
            </select>
          ` : ''}

          <div class="srx-ms-wrap" id="shiPartnerMsWrap">
            <button type="button" class="srx-ms-btn" id="shiPartnerMsBtn" title="Tìm kiếm và chọn 1 hoặc nhiều ${esc(cfg.partnerLabel)}">
              <i data-lucide="building-2"></i>
              <span class="srx-ms-lbl" id="shiPartnerMsLbl">${esc(cfg.partnerAllLabel)}</span>
              <span class="srx-ms-badge" id="shiPartnerMsBadge" style="display:none;">0</span>
              <i data-lucide="chevron-down" style="width:12px; height:12px; opacity:0.65;"></i>
            </button>
            <div class="srx-ms-pop" id="shiPartnerMsPop" role="dialog" aria-label="Lọc theo ${esc(cfg.partnerLabel)}">
              <div class="srx-ms-search">
                <input type="text" id="shiPartnerMsSearch" placeholder="Tìm nhanh ${esc(cfg.partnerLabel)}..." autocomplete="off">
              </div>
              <div class="srx-ms-actions">
                <button type="button" class="srx-ms-link" id="shiPartnerSelectAll">Chọn tất cả</button>
                <button type="button" class="srx-ms-link is-danger" id="shiPartnerClearAll">Bỏ chọn</button>
              </div>
              <div class="srx-ms-list" id="shiPartnerMsList"></div>
            </div>
          </div>

          <select id="shiStatusSelect" class="uwx-select shi-sub-select" title="Lọc theo trạng thái lô hàng">
            <option value="ALL">Mọi trạng thái</option>
            <option value="OPEN">Chưa hoàn thành</option>
            <option value="Completed">Đã hoàn thành (Chốt sổ)</option>
            <option value="InTransit">Đang vận chuyển</option>
            <option value="Arrived">Đã cập cảng</option>
            <option value="CustomsProcessing">Thủ tục Hải quan</option>
            <option value="CustomsCleared">Đã thông quan</option>
            <option value="Draft">Bản nháp</option>
            <option value="Cancelled">Đã hủy</option>
          </select>

          <select id="shiDateField" class="uwx-select shi-sub-select" title="Chọn mốc thời gian lọc">
            <option value="auto" selected>Mốc: ETA / Tạo lô</option>
            <option value="eta">Ngày cập cảng (ETA)</option>
            <option value="etd">Ngày tàu chạy (ETD)</option>
            <option value="created">Ngày tạo lô</option>
          </select>

          <select id="shiYearSelect" class="uwx-select shi-sub-select" title="Lọc theo năm">
            <option value="">Tất cả năm</option>
          </select>

          <select id="shiMonthSelect" class="uwx-select shi-sub-select" title="Lọc theo tháng">
            <option value="">Tất cả tháng</option>
            <option value="01">Tháng 1</option>
            <option value="02">Tháng 2</option>
            <option value="03">Tháng 3</option>
            <option value="04">Tháng 4</option>
            <option value="05">Tháng 5</option>
            <option value="06">Tháng 6</option>
            <option value="07">Tháng 7</option>
            <option value="08">Tháng 8</option>
            <option value="09">Tháng 9</option>
            <option value="10">Tháng 10</option>
            <option value="11">Tháng 11</option>
            <option value="12">Tháng 12</option>
          </select>

          <div class="uwx-date-range shi-date-range" id="shiDateRangeBox" title="Khoảng ngày (Từ ngày — Đến ngày)">
            <i data-lucide="calendar"></i>
            <input type="date" id="shiDateFrom" class="uwx-date-input" aria-label="Từ ngày">
            <span class="uwx-date-sep">→</span>
            <input type="date" id="shiDateTo" class="uwx-date-input" aria-label="Đến ngày">
          </div>

          <button type="button" class="uwx-preset-chip" data-preset="next7" title="Các lô dự kiến cập cảng trong 7 ngày tới">7 ngày tới</button>
          <button type="button" class="uwx-preset-chip" data-preset="month" title="Lọc trong tháng hiện tại">Tháng này</button>
          <button type="button" class="uwx-preset-chip" data-preset="quarter" title="Lọc trong quý hiện tại">Quý này</button>
        </div>

        <div class="uwx-subbar-right">
          <button type="button" id="shiBtnEtaAlert" class="shi-eta-chip" style="display:none;" title="Lọc nhanh các lô quá ETA, sắp cập cảng trong 3 ngày hoặc chưa có ETA">
            <i data-lucide="ship"></i>
            <span id="shiEtaAlertText"></span>
          </button>
          <span id="shiDateMeta" class="shi-date-meta" style="display:none;"></span>
          <button type="button" id="shiBtnResetFilters" class="uwx-btn uwx-btn-xs" style="display:none;" title="Xóa toàn bộ bộ lọc">
            <i data-lucide="rotate-ccw"></i>
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      <!-- 3. FULL-HEIGHT SCROLLABLE DATA TABLE -->
      <div class="uwx-table-scroll" id="shiTableScroll">
        <table class="uwx-table shi-table ${activeMode === 'All' ? 'is-all-mode' : ''}" id="shiTable">
          <thead id="shiThead"></thead>
          <tbody id="shiTbody">
            <tr>
              <td colspan="14" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">${esc(cfg.loadingText)}</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 4. QUIET SINGLE-LINE LEDGER SUMMARY BAR -->
      <div class="uwx-ledger-foot" id="shiLedgerFoot"></div>

      <!-- 5. PAGINATION BAR -->
      <div id="shiPaginationBar"></div>
    </div>
  `;

  refreshIcons();
  bindEvents();
  await loadShipmentsList();
}

async function loadShipmentsList() {
  const cfg = getActiveConfig();
  try {
    setShipmentFilterContext(cfg.filterContext);
    const [res, tlRes] = await Promise.all([
      api.get("/api/shipments?pageSize=500"),
      api.get("/api/shipments/timeline/latest").catch(() => null)
    ]);
    const raw = res?.data?.items || res?.data || [];
    latestTimelineMap = (tlRes?.data && typeof tlRes.data === 'object') ? tlRes.data : {};

    if (activeMode === 'Import') {
      loadedShipments = raw.filter(s => String(s.type || '').toLowerCase() === 'import');
    } else if (activeMode === 'Export') {
      loadedShipments = raw.filter(s => String(s.type || '').toLowerCase() === 'export');
    } else {
      loadedShipments = raw;
    }

    for (const id of Array.from(selectedIds)) {
      if (!loadedShipments.some(s => s.id === id)) selectedIds.delete(id);
    }

    await populatePartnerAndYearOptions();
    renderAll();
    window.refreshShipmentStatusDots?.(false, raw);
  } catch {
    showToast(`Không thể tải danh sách ${cfg.pageLabel}`, 'error');
  }
}

async function fetchDirectoryPartnerNames(mode) {
  const endpoints = mode === 'Import'
    ? ['/api/suppliers?pageSize=500']
    : mode === 'Export'
      ? ['/api/customers?pageSize=500']
      : ['/api/suppliers?pageSize=500', '/api/customers?pageSize=500'];

  const names = [];
  await Promise.all(endpoints.map(async (ep) => {
    try {
      const json = await api.get(ep);
      const items = json?.data?.items || json?.data || [];
      items.forEach(p => {
        const n = (p.companyName || p.name || '').trim();
        if (n) names.push(n);
      });
    } catch {}
  }));
  return names;
}

function normalizeSearchText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function syncPartnerMsTrigger() {
  const cfg = getActiveConfig();
  const btn = document.getElementById('shiPartnerMsBtn');
  const lbl = document.getElementById('shiPartnerMsLbl');
  const badge = document.getElementById('shiPartnerMsBadge');
  if (!btn || !lbl || !badge) return;

  const selected = Array.from(state.partnerFilters);
  if (selected.length === 0) {
    lbl.textContent = cfg.partnerAllLabel;
    badge.style.display = 'none';
    badge.textContent = '0';
    btn.classList.remove('has-value');
    btn.title = `Tìm kiếm và chọn 1 hoặc nhiều ${cfg.partnerLabel}`;
  } else if (selected.length === 1) {
    lbl.textContent = selected[0];
    badge.style.display = 'inline-flex';
    badge.textContent = '1';
    btn.classList.add('has-value');
    btn.title = selected[0];
  } else {
    lbl.textContent = `${cfg.partnerLabel} đã chọn`;
    badge.style.display = 'inline-flex';
    badge.textContent = String(selected.length);
    btn.classList.add('has-value');
    btn.title = selected.join('\n');
  }
}

function renderPartnerMsList() {
  const cfg = getActiveConfig();
  const listEl = document.getElementById('shiPartnerMsList');
  if (!listEl) return;

  const rawQ = document.getElementById('shiPartnerMsSearch')?.value || '';
  const qNorm = normalizeSearchText(rawQ);
  const filtered = qNorm
    ? partnerCatalog.filter(p => normalizeSearchText(p.name).includes(qNorm))
    : partnerCatalog;

  if (!filtered.length) {
    listEl.innerHTML = `<div style="padding:14px 10px; text-align:center; color:var(--text-muted); font-size:12px;">Không tìm thấy ${esc(cfg.partnerLabel.toLowerCase())}</div>`;
    return;
  }

  listEl.innerHTML = filtered.map(p => {
    const checked = state.partnerFilters.has(p.name);
    return `
      <label class="srx-ms-item" title="${esc(p.name)}">
        <input type="checkbox" class="shi-partner-chk" value="${esc(p.name)}" ${checked ? 'checked' : ''}>
        <span class="srx-ms-item-txt">${esc(p.name)}</span>
        <span class="srx-ms-item-tag">${p.count} lô</span>
      </label>
    `;
  }).join('');

  listEl.querySelectorAll('.shi-partner-chk').forEach(chk => {
    chk.addEventListener('change', () => {
      const val = chk.value;
      if (chk.checked) state.partnerFilters.add(val);
      else state.partnerFilters.delete(val);
      state.page = 1;
      syncPartnerMsTrigger();
      renderAll();
    });
  });
}

async function populatePartnerAndYearOptions() {
  const counts = new Map();
  loadedShipments.forEach(s => {
    const n = getPartnerName(s);
    if (n) counts.set(n, (counts.get(n) || 0) + 1);
  });

  // Merge directory partners silently so users can search/select even if only 1 partner has shipments
  const dirNames = await fetchDirectoryPartnerNames(activeMode);
  dirNames.forEach(n => {
    if (!counts.has(n)) counts.set(n, 0);
  });

  partnerCatalog = Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => {
      if ((b.count > 0) !== (a.count > 0)) return b.count > 0 ? 1 : -1;
      if (b.count !== a.count) return b.count - a.count;
      return a.name.localeCompare(b.name, 'vi');
    });

  // Drop stale selections not in catalog
  for (const name of Array.from(state.partnerFilters)) {
    if (!counts.has(name)) state.partnerFilters.delete(name);
  }

  renderPartnerMsList();
  syncPartnerMsTrigger();

  const yearSel = document.getElementById('shiYearSelect');
  if (yearSel) {
    const nowY = new Date().getFullYear();
    const years = new Set([String(nowY - 1), String(nowY), String(nowY + 1)]);
    loadedShipments.forEach(s => {
      const ymd = getEffectiveDateYmd(s, 'auto');
      if (ymd && ymd.length >= 4) years.add(ymd.slice(0, 4));
    });
    const sorted = Array.from(years).sort((a, b) => Number(b) - Number(a));
    yearSel.innerHTML = `<option value="">Tất cả năm</option>` +
      sorted.map(y => `<option value="${y}" ${state.year === y ? 'selected' : ''}>Năm ${y}</option>`).join('');
  }
}

function getFilteredShipments({ skipEtaFilter = false } = {}) {
  let list = [...loadedShipments];

  // 1. Flow filter (only on 'All')
  if (activeMode === 'All' && state.flowFilter !== 'ALL') {
    list = list.filter(s => String(s.type || '').toLowerCase() === state.flowFilter.toLowerCase());
  }

  // 2. Multi-Partner filter (supports 1 or multiple selected partners)
  if (state.partnerFilters.size > 0) {
    list = list.filter(s => state.partnerFilters.has(getPartnerName(s)));
  }

  // 3. Date range / Year / Month filter
  const hasInvalidRange = Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo);
  if (!hasInvalidRange && (state.dateFrom || state.dateTo || state.year || state.month)) {
    list = list.filter(s => {
      const ymd = getEffectiveDateYmd(s, state.dateField);
      if (!ymd) return false;
      if (state.dateFrom || state.dateTo) {
        if (state.dateFrom && ymd < state.dateFrom) return false;
        if (state.dateTo && ymd > state.dateTo) return false;
        return true;
      }
      const [yy, mm] = ymd.split('-');
      if (state.year && yy !== state.year) return false;
      if (state.month && mm !== state.month) return false;
      return true;
    });
  }

  // 4. Status filter
  if (state.statusFilter && state.statusFilter !== 'ALL') {
    list = list.filter(s => {
      const st = String(s.status || '').trim();
      const isDone = st === 'Completed' || st === '8';
      const isCancel = st === 'Cancelled' || st === '9';
      if (state.statusFilter === 'OPEN') return !isDone && !isCancel;
      return st === state.statusFilter;
    });
  }

  // 4b. Keyword search
  const q = state.keyword.trim().toLowerCase();
  if (q) {
    list = list.filter(s => {
      const hay = [
        s.shipmentCode,
        s.supplierName,
        s.customerName,
        s.originCountry,
        s.incoterms || s.deliveryTerm,
        s.blNumber,
        s.portOfLoading,
        s.portOfDischarge,
        ...(s.productNames || []),
        ...(s.invoiceNumbers || []),
        ...(s.declarationNumbers || []),
        ...(s.containerNumbers || [])
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }

  // 5. ETA alert filter
  if (!skipEtaFilter && state.onlyEtaAlert) {
    list = list.filter(s => {
      const w = getEtaWarning(s).level;
      return w === 'overdue' || w === 'today' || w === 'soon' || w === 'missing';
    });
  }

  // 6. Multi-column sort
  if (state.sortCol) {
    const dir = state.sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      switch (state.sortCol) {
        case 'createdAt': {
          const da = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const db = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          if (da !== db) return (da - db) * dir;
          return String(a.shipmentCode || '').localeCompare(String(b.shipmentCode || ''), 'vi', { numeric: true }) * dir;
        }
        case 'code':
          return String(a.shipmentCode || '').localeCompare(String(b.shipmentCode || ''), 'vi', { numeric: true }) * dir;
        case 'flow':
          return String(a.type || '').localeCompare(String(b.type || ''), 'vi') * dir;
        case 'partner':
          return getPartnerName(a).localeCompare(getPartnerName(b), 'vi', { numeric: true }) * dir;
        case 'products':
          return String(a.productNames?.[0] || '').localeCompare(String(b.productNames?.[0] || ''), 'vi', { numeric: true }) * dir;
        case 'quantity':
          return (Number(a.totalQuantity || 0) - Number(b.totalQuantity || 0)) * dir;
        case 'invoices':
          return String(a.invoiceNumbers?.[0] || '').localeCompare(String(b.invoiceNumbers?.[0] || ''), 'vi', { numeric: true }) * dir;
        case 'declarations':
          return String(a.declarationNumbers?.[0] || '').localeCompare(String(b.declarationNumbers?.[0] || ''), 'vi', { numeric: true }) * dir;
        case 'containers':
          return String(a.containerNumbers?.[0] || '').localeCompare(String(b.containerNumbers?.[0] || ''), 'vi', { numeric: true }) * dir;
        case 'etd': {
          const ea = getEffectiveEtd(a) ? new Date(getEffectiveEtd(a)).getTime() : 0;
          const eb = getEffectiveEtd(b) ? new Date(getEffectiveEtd(b)).getTime() : 0;
          return (ea - eb) * dir;
        }
        case 'eta': {
          const ta = getEffectiveEta(a) ? new Date(getEffectiveEta(a)).getTime() : (state.sortDir === 'asc' ? Number.MAX_SAFE_INTEGER : 0);
          const tb = getEffectiveEta(b) ? new Date(getEffectiveEta(b)).getTime() : (state.sortDir === 'asc' ? Number.MAX_SAFE_INTEGER : 0);
          return (ta - tb) * dir;
        }
        case 'value':
          return (Number(a.totalValue || 0) - Number(b.totalValue || 0)) * dir;
        case 'status':
          return (getStatusMeta(a.status).order - getStatusMeta(b.status).order) * dir;
        default:
          return 0;
      }
    });
  }

  return list;
}

function renderAll() {
  const cfg = getActiveConfig();
  const baseList = getFilteredShipments({ skipEtaFilter: true });

  // 1. Update ETA Alert Chip (only display when etaAlertCount > 0)
  let etaAlertCount = 0;
  baseList.forEach(s => {
    const w = getEtaWarning(s).level;
    if (w === 'overdue' || w === 'today' || w === 'soon' || w === 'missing') etaAlertCount++;
  });

  if (etaAlertCount === 0 && state.onlyEtaAlert) {
    state.onlyEtaAlert = false;
  }
  const finalItems = getFilteredShipments({ skipEtaFilter: false });

  const etaChip = document.getElementById('shiBtnEtaAlert');
  const etaTxt = document.getElementById('shiEtaAlertText');
  if (etaChip && etaTxt) {
    if (etaAlertCount > 0) {
      etaChip.style.display = 'inline-flex';
      etaTxt.textContent = `Cảnh báo ETA (${etaAlertCount})`;
      etaChip.classList.toggle('has-urgent', !state.onlyEtaAlert);
      etaChip.classList.toggle('active', state.onlyEtaAlert);
    } else {
      etaChip.style.display = 'none';
      etaTxt.textContent = '';
      etaChip.classList.remove('has-urgent', 'active');
    }
  }

  // 2. Date Meta & Reset Button
  const hasDateFilter = Boolean(state.dateFrom || state.dateTo || state.year || state.month);
  const hasAnyFilter = Boolean(
    hasDateFilter ||
    state.keyword ||
    state.partnerFilters.size > 0 ||
    state.flowFilter !== 'ALL' ||
    state.statusFilter !== 'ALL' ||
    state.onlyEtaAlert
  );

  const resetBtn = document.getElementById('shiBtnResetFilters');
  if (resetBtn) resetBtn.style.display = hasAnyFilter ? 'inline-flex' : 'none';

  const metaEl = document.getElementById('shiDateMeta');
  if (metaEl) {
    if (state.dateFrom && state.dateTo && state.dateFrom > state.dateTo) {
      metaEl.style.display = '';
      metaEl.classList.add('is-filtered');
      metaEl.style.color = 'var(--amis-red)';
      metaEl.textContent = 'Từ ngày không được lớn hơn Đến ngày!';
    } else if (!hasDateFilter) {
      metaEl.style.display = 'none';
      metaEl.classList.remove('is-filtered');
      metaEl.style.color = '';
      metaEl.textContent = '';
    } else {
      metaEl.style.display = '';
      metaEl.style.color = '';
      metaEl.classList.add('is-filtered');
      if (state.month && state.year) {
        metaEl.textContent = `Tháng ${Number(state.month)}/${state.year} · ${baseList.length} lô`;
      } else if (state.year && !state.preset) {
        metaEl.textContent = `Năm ${state.year} · ${baseList.length} lô`;
      } else {
        const f = state.dateFrom ? state.dateFrom.split('-').reverse().join('/') : '…';
        const t = state.dateTo ? state.dateTo.split('-').reverse().join('/') : '…';
        metaEl.textContent = `${f} → ${t} · ${baseList.length} lô`;
      }
    }
  }

  document.querySelectorAll('.uwx-preset-chip[data-preset]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-preset') === state.preset);
  });

  const quickSortSel = document.getElementById('shiQuickSort');
  if (quickSortSel) {
    const curPair = `${state.sortCol}:${state.sortDir}`;
    if (Array.from(quickSortSel.options).some(o => o.value === curPair)) {
      quickSortSel.value = curPair;
    }
  }

  lastFilteredItems = finalItems;
  renderHeader();
  renderTable(finalItems);
  renderLedgerSummary(finalItems);
  syncToolbarSelectionState();
}

function renderHeader() {
  const cfg = getActiveConfig();
  const thead = document.getElementById('shiThead');
  if (!thead) return;
  const visCols = state.cols.filter(c => c.visible);

  thead.innerHTML = `
    <tr>
      <th class="uwx-col-check shi-col-check">
        <input type="checkbox" id="shiCheckAll" title="Chọn tất cả trang này">
      </th>
      <th class="shi-col-code is-sortable" data-sort="code">
        <span class="uwx-th-content">
          <span>${esc(cfg.codeHeader)}</span>
          <span class="uwx-sort-ind ${state.sortCol === 'code' ? 'is-sorted' : ''}">${getSortSVG(state.sortCol, state.sortDir, 'code')}</span>
        </span>
      </th>
      ${visCols.map(col => {
        const st = [
          col.width ? `width:${col.width};` : '',
          col.minWidth ? `min-width:${col.minWidth};` : ''
        ].filter(Boolean).join(' ');
        return `
          <th class="${col.sortable ? 'is-sortable' : ''} ${col.right ? 'uwx-th-right' : ''}" data-sort="${col.key}" style="${st}">
            <span class="uwx-th-content">
              <span>${esc(col.label)}</span>
              ${col.sortable ? `<span class="uwx-sort-ind ${state.sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(state.sortCol, state.sortDir, col.key)}</span>` : ''}
            </span>
          </th>
        `;
      }).join('')}
      <th class="uwx-col-actions shi-col-actions">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll('th.is-sortable').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.getAttribute('data-sort');
      if (state.sortCol === col) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else { state.sortCol = col; state.sortDir = col === 'quantity' || col === 'value' ? 'desc' : 'asc'; }
      renderAll();
    });
  });
}

function renderDocPills(arr, variant = '') {
  if (!arr || arr.length === 0) return '<span class="uwx-muted-dash">—</span>';
  const shown = arr.slice(0, 2);
  const rest = arr.length - shown.length;
  return `
    <div class="shi-doc-list" title="${esc(arr.join(', '))}">
      ${shown.map(v => `<span class="shi-doc-pill ${variant}">${esc(v)}</span>`).join('')}
      ${rest > 0 ? `<span class="shi-doc-pill">+${rest}</span>` : ''}
    </div>
  `;
}

function renderTable(items) {
  const cfg = getActiveConfig();
  const tbody = document.getElementById('shiTbody');
  if (!tbody) return;

  const visCols = state.cols.filter(c => c.visible);
  const totalColSpan = visCols.length + 3;
  const sliced = sliceMisaPage(items, state.page, state.pageSize);
  state.page = sliced.page;

  if (sliced.total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${totalColSpan}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="ship" style="width:28px;height:28px;opacity:0.45;"></i>
            <span class="uwx-empty-title">${esc(cfg.emptyTitle)}</span>
            <span class="uwx-empty-sub">Thử thay đổi từ khóa tìm kiếm, đối tác hoặc khoảng ngày</span>
          </div>
        </td>
      </tr>
    `;
    refreshIcons();
    renderMisaPagination('shiPaginationBar', {
      total: 0,
      page: 1,
      pageSize: state.pageSize,
      storageKey: cfg.pageSizeKey,
      label: cfg.pageLabel,
      scrollTarget: '#shiTableScroll',
      onPageChange: (p) => { state.page = p; renderAll(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderAll(); }
    });
    return;
  }

  const pageItems = sliced.pageItems;

  tbody.innerHTML = pageItems.map(s => {
    const idSafe = esc(s.id);
    const isSel = selectedIds.has(s.id);
    const isExp = expandedIds.has(s.id);
    const rawSt = String(s.status || '').trim();
    const isCompleted = rawSt === 'Completed' || rawSt === '8';
    const isCancelled = rawSt === 'Cancelled' || rawSt === '9';
    const isExpFlow = isExportShipment(s);

    const stMeta = getStatusMeta(s.status);
    const serverLatest = latestTimelineMap[s.id] || null;
    const tlEntries = (() => {
      try { return JSON.parse(localStorage.getItem(`xnk_timeline_${s.id}`) || '[]'); } catch { return []; }
    })();
    const localLatest = tlEntries.length > 0 ? tlEntries[tlEntries.length - 1] : null;
    const effectiveLatest = serverLatest || localLatest;
    const latestIsSystem = Boolean(effectiveLatest?.isSystem);
    const latestText = effectiveLatest?.text ? String(effectiveLatest.text).trim() : null;
    const statusLabel = (isCompleted || isCancelled || !latestText || latestIsSystem)
      ? stMeta.label
      : latestText;
    const milestoneIso = (!isCompleted && !isCancelled && effectiveLatest?.milestoneDate)
      ? effectiveLatest.milestoneDate
      : null;
    const milestoneStr = milestoneIso
      ? (String(milestoneIso).split('-').length === 3
          ? `${String(milestoneIso).split('-')[2]}/${String(milestoneIso).split('-')[1]}/${String(milestoneIso).split('-')[0]}`
          : String(milestoneIso))
      : '';

    const curr = String(s.currency || 'USD').toUpperCase() === 'VND' ? 'VND' : 'USD';
    const incoterm = s.incoterms || s.deliveryTerm || (isExpFlow ? 'FOB' : 'CIF');
    const partnerName = getPartnerName(s) || '—';
    const partnerMeta = [incoterm, curr, s.originCountry].filter(Boolean).join(' · ');

    const prodList = (s.productNames && s.productNames.length > 0)
      ? s.productNames
      : (s.items?.length ? [...new Set(s.items.map(i => i.productName).filter(Boolean))] : []);
    const primaryProd = prodList[0] || '—';
    const extraProd = Math.max(0, prodList.length - 1);
    const prodTooltip = prodList.map((p, idx) => `${idx + 1}. ${p}`).join('\n');

    const etdRaw = getEffectiveEtd(s);
    const etdText = etdRaw ? new Date(etdRaw).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';

    const etaWarn = getEtaWarning(s);
    let etaCellHtml = '<span class="uwx-muted-dash">—</span>';
    if (etaWarn.level === 'missing') {
      etaCellHtml = `<span class="shi-eta-badge is-missing" title="${esc(etaWarn.hint)}">Chưa có ETA</span>`;
    } else if (etaWarn.level === 'overdue' || etaWarn.level === 'today') {
      etaCellHtml = `
        <div class="shi-eta-wrap" title="${esc(etaWarn.hint)}">
          <span class="shi-eta-date">${esc(etaWarn.dateStr)}</span>
          <span class="shi-eta-badge is-danger">${esc(etaWarn.badge)}</span>
        </div>
      `;
    } else if (etaWarn.level === 'soon') {
      etaCellHtml = `
        <div class="shi-eta-wrap" title="${esc(etaWarn.hint)}">
          <span class="shi-eta-date">${esc(etaWarn.dateStr)}</span>
          <span class="shi-eta-badge is-warn">${esc(etaWarn.badge)}</span>
        </div>
      `;
    } else if (etaWarn.dateStr) {
      etaCellHtml = `<span class="shi-eta-date" title="${esc(etaWarn.hint)}">${esc(etaWarn.dateStr)}</span>`;
    }

    const valNum = Number(s.totalValue || 0);
    const valHtml = curr === 'VND'
      ? `<span class="shi-val-money">${Math.round(valNum).toLocaleString('vi-VN')} ₫</span>`
      : `<span class="shi-val-money is-usd">$${valNum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>`;

    const cellsHtml = visCols.map(col => {
      switch (col.key) {
        case 'flow':
          return `
            <td>
              <span class="shi-flow-badge ${isExpFlow ? 'is-export' : 'is-import'}">
                ${isExpFlow ? 'Xuất khẩu' : 'Nhập khẩu'}
              </span>
            </td>
          `;
        case 'partner':
          return `
            <td class="shi-col-partner-cell">
              <div class="shi-stack">
                <div class="shi-sup-name" title="${esc(partnerName)}">${esc(partnerName)}</div>
                <div class="shi-sup-meta" title="${esc(partnerMeta)}">${esc(partnerMeta)}</div>
              </div>
            </td>
          `;
        case 'products':
          return `
            <td class="shi-col-products-cell">
              <div class="shi-prod-line" title="${esc(prodTooltip)}">
                <span class="shi-prod-name">${esc(primaryProd)}</span>
                ${extraProd > 0 ? `<span class="shi-more-pill">+${extraProd} mặt hàng</span>` : ''}
              </div>
            </td>
          `;
        case 'quantity':
          return `
            <td class="uwx-num-cell">
              <span class="shi-qty-val">${Number(s.totalQuantity || 0).toLocaleString('vi-VN')}</span><span class="shi-qty-unit">kg</span>
            </td>
          `;
        case 'invoices':
          return `<td>${renderDocPills(s.invoiceNumbers, 'is-inv')}</td>`;
        case 'declarations':
          return `<td>${renderDocPills(s.declarationNumbers, 'is-decl')}</td>`;
        case 'containers':
          return `<td>${renderDocPills(s.containerNumbers, '')}</td>`;
        case 'etd':
          return `<td>${etdText ? `<span class="shi-eta-date">${esc(etdText)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'eta':
          return `<td>${etaCellHtml}</td>`;
        case 'value':
          return `<td class="uwx-num-cell">${valHtml}</td>`;
        case 'status': {
          const pillTip = statusLabel
            + (statusLabel !== stMeta.label ? ` (${stMeta.label})` : '')
            + (milestoneStr ? ` · Nhắc hẹn tự động: ${milestoneStr}` : '');
          return `
            <td>
              <span class="shi-status-pill" data-status-pill="${idSafe}" title="${esc(pillTip)}">
                <span class="shi-status-dot" style="background:${stMeta.dot};"></span>
                <span class="shi-status-txt">${esc(statusLabel)}</span>
                ${milestoneStr ? `<span style="margin-left:3px;font-size:11px;line-height:1;" title="Đang bật nhắc hẹn tự động (Web &amp; Android): ${esc(milestoneStr)}">🔔</span>` : ''}
              </span>
            </td>
          `;
        }
        default:
          return `<td></td>`;
      }
    }).join('');

    const isIncomplete = !isCompleted && !isCancelled;
    return `
      <tr data-id="${idSafe}" class="shi-main-row ${isSel ? 'is-selected' : ''} ${isCancelled ? 'shi-row-cancelled' : ''} ${isIncomplete ? 'shi-row-incomplete' : ''}">
        <td class="uwx-col-check shi-col-check">
          <input type="checkbox" class="shi-row-chk" value="${idSafe}" ${isSel ? 'checked' : ''}>
        </td>
        <td class="shi-col-code">
          <div class="shi-code-wrap">
            <button type="button" class="shi-expand-btn ${isExp ? 'is-open' : ''}" data-expand="${idSafe}" title="Xem nhanh chứng từ &amp; danh sách sợi trong lô">
              <i data-lucide="chevron-right"></i>
            </button>
            <button type="button" class="shi-code-link" data-view="${idSafe}" title="Mở hồ sơ chi tiết lô hàng">
              ${esc(s.shipmentCode)}
            </button>
          </div>
        </td>
        ${cellsHtml}
        <td class="uwx-col-actions shi-col-actions">
          <div class="uwx-action-group">
            <button type="button" class="uwx-icon-btn" data-view="${idSafe}" title="Xem chi tiết lô hàng">
              <i data-lucide="eye"></i>
            </button>
            ${isCompleted ? `
              <button type="button" class="uwx-icon-btn" data-unlock="${idSafe}" title="Mở khóa lô hàng đã chốt sổ">
                <i data-lucide="lock-open"></i>
              </button>
            ` : `
              <button type="button" class="uwx-icon-btn" data-edit="${idSafe}" title="Chỉnh sửa lô hàng">
                <i data-lucide="square-pen"></i>
              </button>
            `}
            <button type="button" class="uwx-icon-btn" data-more="${idSafe}" data-completed="${isCompleted ? '1' : '0'}" title="Thao tác khác (Nhân bản, Tải chứng từ, Đổi trạng thái, Xóa)">
              <i data-lucide="more-horizontal"></i>
            </button>
          </div>
        </td>
      </tr>
      <tr id="shi-exp-row-${idSafe}" class="shi-exp-tr" style="display:${isExp ? 'table-row' : 'none'};">
        <td colspan="${totalColSpan}">
          <div class="shi-exp-content" id="shi-exp-box-${idSafe}">
            <div style="padding:18px; text-align:center; color:var(--text-muted); font-size:12.5px;">Đang tải chi tiết mặt hàng...</div>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  refreshIcons();

  pageItems.forEach(s => {
    if (expandedIds.has(s.id)) loadInlineExpandDetail(s.id);
  });

  // CheckAll Sync
  const chkAll = document.getElementById('shiCheckAll');
  const syncChkAll = () => {
    if (!chkAll) return;
    chkAll.checked = pageItems.length > 0 && pageItems.every(s => selectedIds.has(s.id));
    chkAll.indeterminate = !chkAll.checked && pageItems.some(s => selectedIds.has(s.id));
  };
  syncChkAll();

  chkAll?.addEventListener('change', (e) => {
    const on = e.target.checked;
    pageItems.forEach(s => {
      if (on) selectedIds.add(s.id);
      else selectedIds.delete(s.id);
    });
    tbody.querySelectorAll('tr.shi-main-row').forEach(tr => {
      const id = tr.getAttribute('data-id');
      const sel = selectedIds.has(id);
      tr.classList.toggle('is-selected', sel);
      const cb = tr.querySelector('.shi-row-chk');
      if (cb) cb.checked = sel;
    });
    syncChkAll();
    syncToolbarSelectionState();
    renderLedgerSummary(lastFilteredItems);
  });

  tbody.querySelectorAll('.shi-row-chk').forEach(cb => {
    cb.addEventListener('click', e => e.stopPropagation());
    cb.addEventListener('change', () => {
      const id = cb.value;
      if (cb.checked) selectedIds.add(id);
      else selectedIds.delete(id);
      cb.closest('tr.shi-main-row')?.classList.toggle('is-selected', cb.checked);
      syncChkAll();
      syncToolbarSelectionState();
      renderLedgerSummary(lastFilteredItems);
    });
  });

  tbody.querySelectorAll('tr.shi-main-row').forEach(tr => {
    tr.addEventListener('click', (e) => {
      if (e.target.closest('button') || e.target.closest('input')) return;
      const id = tr.getAttribute('data-id');
      if (selectedIds.has(id) && selectedIds.size === 1) selectedIds.clear();
      else { selectedIds.clear(); selectedIds.add(id); }
      tbody.querySelectorAll('tr.shi-main-row').forEach(r => {
        const rid = r.getAttribute('data-id');
        const on = selectedIds.has(rid);
        r.classList.toggle('is-selected', on);
        const cb = r.querySelector('.shi-row-chk');
        if (cb) cb.checked = on;
      });
      syncChkAll();
      syncToolbarSelectionState();
      renderLedgerSummary(lastFilteredItems);
    });

    tr.addEventListener('dblclick', (e) => {
      if (e.target.closest('button') || e.target.closest('input')) return;
      window.appNavigateTo?.('shipment-detail', tr.getAttribute('data-id'));
    });
  });

  tbody.querySelectorAll('[data-expand]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleInlineExpand(btn.getAttribute('data-expand'));
    });
  });

  tbody.querySelectorAll('[data-view]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-view'));
    });
  });

  tbody.querySelectorAll('[data-edit]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      setShipmentFilterContext(cfg.filterContext);
      openShipmentForm(btn.getAttribute('data-edit'));
    });
  });

  tbody.querySelectorAll('[data-unlock]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockShipmentRow(btn.getAttribute('data-unlock'));
    });
  });

  tbody.querySelectorAll('[data-more]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openFloatingRowMenu(btn, btn.getAttribute('data-more'), btn.getAttribute('data-completed') === '1');
    });
  });

  renderMisaPagination('shiPaginationBar', {
    total: sliced.total,
    page: state.page,
    pageSize: state.pageSize,
    storageKey: cfg.pageSizeKey,
    label: cfg.pageLabel,
    scrollTarget: '#shiTableScroll',
    onPageChange: (p) => { state.page = p; renderAll(); },
    onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderAll(); }
  });
}

function renderLedgerSummary(items) {
  const cfg = getActiveConfig();
  const foot = document.getElementById('shiLedgerFoot');
  if (!foot) return;

  const selectedInView = items.filter(s => selectedIds.has(s.id));
  const isSelMode = selectedInView.length > 0;
  const targetItems = isSelMode ? selectedInView : items;

  let totalKg = 0;
  let totalUsd = 0;
  let totalVnd = 0;
  let usdCount = 0;
  let vndCount = 0;

  targetItems.forEach(s => {
    const st = String(s.status || '').trim();
    if (!isSelMode && (st === 'Cancelled' || st === '9')) return;
    totalKg += Number(s.totalQuantity || 0);
    const val = Number(s.totalValue || 0);
    if (String(s.currency || 'USD').toUpperCase() === 'VND') {
      totalVnd += val;
      vndCount++;
    } else {
      totalUsd += val;
      usdCount++;
    }
  });

  const tons = (totalKg / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 });

  foot.innerHTML = `
    <div class="uwx-ledger-metrics">
      ${isSelMode
        ? `<span class="uwx-ledger-metric shi-sel-sum-pill">
             Đang chọn: <strong>${selectedInView.length}/${items.length} lô</strong>
             <button type="button" id="shiFootClearSel" class="shi-foot-clear-btn" title="Bỏ chọn để xem tổng toàn bộ">× Bỏ chọn</button>
           </span>`
        : `<span class="uwx-ledger-metric">Tổng lô hiển thị: <strong>${items.length} lô</strong></span>`}
      <span class="uwx-ledger-metric is-in">${esc(cfg.ledgerQtyLabel)}: <strong>${totalKg.toLocaleString('vi-VN')} kg</strong> <span>(${tons} tấn)</span></span>
      ${usdCount > 0 || vndCount === 0 ? `<span class="uwx-ledger-metric">Giá trị USD (${usdCount} lô): <strong>$${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>` : ''}
      ${vndCount > 0 ? `<span class="uwx-ledger-metric">Giá trị VNĐ (${vndCount} lô): <strong>${Math.round(totalVnd).toLocaleString('vi-VN')} ₫</strong></span>` : ''}
    </div>
    <div style="font-size:11.5px; color:var(--text-muted);">${isSelMode ? 'Đang cộng tổng riêng các lô đã tick chọn' : 'Tick ô vuông đầu dòng để cộng nhanh tổng từng lô · Nhấp đúp để mở hồ sơ'}</div>
  `;

  document.getElementById('shiFootClearSel')?.addEventListener('click', () => {
    selectedIds.clear();
    renderAll();
  });
}

function syncToolbarSelectionState() {
  const count = selectedIds.size;
  const editBtn = document.getElementById('shiBtnEdit');
  const statusBtn = document.getElementById('shiBtnStatus');
  const delBtn = document.getElementById('shiBtnDelete');
  const selChip = document.getElementById('shiSelChip');
  const selTxt = document.getElementById('shiSelCountText');
  const expTxt = document.getElementById('shiExportBtnText');

  if (editBtn) editBtn.disabled = count !== 1;
  if (statusBtn) statusBtn.disabled = count !== 1;
  if (delBtn) delBtn.disabled = count === 0;

  if (selChip && selTxt) {
    selChip.style.display = count > 0 ? 'inline-flex' : 'none';
    selTxt.textContent = `${count} đã chọn`;
  }
  if (expTxt) {
    expTxt.textContent = count > 0 ? `Xuất Excel (${count})` : 'Xuất Excel';
  }
}

// ─── Inline Read-Only Expandable Row Preview ─────────────────────────────────
async function toggleInlineExpand(id) {
  const expRow = document.getElementById(`shi-exp-row-${id}`);
  const btn = document.querySelector(`[data-expand="${id}"]`);
  if (!expRow || !btn) return;

  if (expandedIds.has(id)) {
    expandedIds.delete(id);
    expRow.style.display = 'none';
    btn.classList.remove('is-open');
  } else {
    expandedIds.add(id);
    expRow.style.display = 'table-row';
    btn.classList.add('is-open');
    await loadInlineExpandDetail(id);
  }
}

async function loadInlineExpandDetail(id) {
  const box = document.getElementById(`shi-exp-box-${id}`);
  if (!box || box.dataset.loaded === '1') return;

  try {
    const res = await api.get(`/api/shipments/${id}`);
    const data = res.data;
    if (!data) return;

    const curr = String(data.currency || 'USD').toUpperCase() === 'VND' ? 'VND' : 'USD';
    const fmtMoney = (v) => curr === 'VND'
      ? `${Math.round(Number(v || 0)).toLocaleString('vi-VN')} ₫`
      : `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const fmtNum = (v) => Number(v || 0).toLocaleString('vi-VN', { maximumFractionDigits: 3 });

    const rawItems = data.items || [];
    const items = rawItems.map(it => {
      let pkgs = it.packages || it.numberOfPackages;
      if (!pkgs && it.notes) {
        const m = String(it.notes).match(/(\d+)\s*kiện/i);
        if (m) pkgs = parseInt(m[1], 10);
        else if (!Number.isNaN(parseInt(it.notes, 10))) pkgs = parseInt(it.notes, 10);
      }
      if (!pkgs && rawItems.length === 1 && data.totalPackages) pkgs = data.totalPackages;
      const qty = Number(it.quantity || 0);
      const total = Number(it.totalValue || (qty * Number(it.unitPrice || 0)) || 0);
      return { ...it, packages: Number(pkgs || 0), quantity: qty, totalValue: total };
    });

    const sumPkgs = items.reduce((s, i) => s + i.packages, 0);
    const sumQty = items.reduce((s, i) => s + i.quantity, 0);
    const sumVal = items.reduce((s, i) => s + i.totalValue, 0);

    const blNum = data.blNumber || data.bLNumber || data.BLNumber || '';
    const decls = (data.customsDeclarations || []).map(c => c.declarationNumber).filter(Boolean);
    const declTxt = decls.length ? decls.join(', ') : (data.declarationNumbers || []).join(', ');
    const etaTxt = data.expectedDate
      ? new Date(data.expectedDate).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
      : '';
    const incoterm = data.deliveryTerm || data.incoterms || 'CIF';
    const pol = (data.portOfLoading || '').split(',')[0] || '';
    const pod = (data.portOfDischarge || '').split(',')[0] || '';
    const route = (pol || pod) ? `${pol || '—'} → ${pod || '—'}` : '';

    box.innerHTML = `
      <div class="shi-exp-wrap">
        <div class="shi-exp-meta-bar">
          <span class="shi-exp-kv">Số vận đơn (B/L): <span class="shi-exp-mono">${blNum ? esc(blNum) : '—'}</span></span>
          <span class="shi-exp-kv">Tờ khai HQ: <span class="shi-exp-mono">${declTxt ? esc(declTxt) : '—'}</span></span>
          <span class="shi-exp-kv">Incoterms: <strong>${esc(incoterm)} (${esc(curr)})</strong></span>
          ${route ? `<span class="shi-exp-kv">Tuyến cảng: <strong>${esc(route)}</strong></span>` : ''}
          <span class="shi-exp-kv">Ngày cập cảng (ETA): <span class="shi-exp-mono">${etaTxt ? esc(etaTxt) : '—'}</span></span>
        </div>

        ${items.length > 0 ? `
          <table class="shi-exp-table">
            <thead>
              <tr>
                <th style="width:40px; text-align:center;">#</th>
                <th style="width:140px;">Mã SKU</th>
                <th>Tên mặt hàng sợi &amp; Quy cách</th>
                <th style="width:70px; text-align:center;">ĐVT</th>
                <th style="width:105px; text-align:right;">Số kiện</th>
                <th style="width:125px; text-align:right;">Khối lượng</th>
                <th style="width:120px; text-align:right;">Đơn giá</th>
                <th style="width:140px; text-align:right;">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              ${items.map((it, idx) => `
                <tr>
                  <td style="text-align:center; color:var(--text-muted);">${idx + 1}</td>
                  <td><span class="shi-doc-pill is-inv">${esc(it.sku || '—')}</span></td>
                  <td><strong>${esc(it.productName || '—')}</strong></td>
                  <td style="text-align:center;">${esc(it.unit || 'kg')}</td>
                  <td class="uwx-num-cell">${it.packages ? `${fmtNum(it.packages)} kiện` : '—'}</td>
                  <td class="uwx-num-cell"><strong>${fmtNum(it.quantity)}</strong></td>
                  <td class="uwx-num-cell">${fmtMoney(it.unitPrice)}</td>
                  <td class="uwx-num-cell"><strong>${fmtMoney(it.totalValue)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="4" style="text-align:right;">Tổng cộng (${items.length} mặt hàng):</td>
                <td class="uwx-num-cell">${sumPkgs ? `${fmtNum(sumPkgs)} kiện` : '—'}</td>
                <td class="uwx-num-cell">${fmtNum(sumQty)} kg</td>
                <td></td>
                <td class="uwx-num-cell" style="color:var(--brand-primary);">${fmtMoney(sumVal)}</td>
              </tr>
            </tfoot>
          </table>
        ` : `<div style="font-size:12.5px; color:var(--text-muted);">Chưa có mặt hàng nào được khai báo trong lô này.</div>`}
      </div>
    `;
    box.dataset.loaded = '1';
  } catch {
    box.innerHTML = `<div style="padding:16px; color:var(--amis-red); font-size:12.5px;">Không thể tải chi tiết mặt hàng của lô hàng.</div>`;
  }
}

// ─── Floating Row Actions Menu & Preserved Shipment Actions ──────────────────
function openFloatingRowMenu(triggerBtn, id, isCompleted) {
  const existing = document.getElementById('shiFloatingRowMenu');
  const isSame = existing && existing.dataset.shipmentId === String(id);
  closeFloatingRowMenu();
  if (isSame) return;

  const menu = document.createElement('div');
  menu.id = 'shiFloatingRowMenu';
  menu.className = 'shi-row-menu';
  menu.dataset.shipmentId = String(id);

  menu.innerHTML = `
    <button type="button" class="shi-row-menu-item" data-menu-act="detail">
      <i data-lucide="external-link"></i>
      <span>Mở hồ sơ lô hàng</span>
    </button>
    <button type="button" class="shi-row-menu-item" data-menu-act="clone">
      <i data-lucide="copy"></i>
      <span>Nhân bản lô hàng</span>
    </button>
    <button type="button" class="shi-row-menu-item" data-menu-act="docs">
      <i data-lucide="folder-down"></i>
      <span>Tải bộ chứng từ</span>
    </button>
    ${!isCompleted ? `
      <button type="button" class="shi-row-menu-item" data-menu-act="status">
        <i data-lucide="refresh-ccw"></i>
        <span>Đổi trạng thái</span>
      </button>
      <div class="shi-row-menu-sep"></div>
      <button type="button" class="shi-row-menu-item is-danger" data-menu-act="delete">
        <i data-lucide="trash-2"></i>
        <span>Xóa lô hàng</span>
      </button>
    ` : ''}
  `;

  document.body.appendChild(menu);
  refreshIcons();

  const rect = triggerBtn.getBoundingClientRect();
  const menuW = menu.offsetWidth || 184;
  const menuH = menu.offsetHeight || 170;
  let left = rect.right - menuW;
  let top = rect.bottom + 6;
  if (left < 8) left = 8;
  if (top + menuH > window.innerHeight - 10) {
    top = Math.max(8, rect.top - menuH - 6);
  }
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;

  menu.querySelectorAll('[data-menu-act]').forEach(item => {
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      const act = item.getAttribute('data-menu-act');
      closeFloatingRowMenu();
      if (act === 'detail') window.appNavigateTo?.('shipment-detail', id);
      else if (act === 'clone') cloneShipmentRow(id);
      else if (act === 'docs') window.xnkDownloadAllShipmentDocs?.(id);
      else if (act === 'status') openShipmentStatusDrawer(id);
      else if (act === 'delete') deleteShipmentRow(id);
    });
  });

  const scroller = document.getElementById('shiTableScroll');
  const onOut = (e) => {
    if (!e.target.closest('#shiFloatingRowMenu') && e.target !== triggerBtn) closeFloatingRowMenu();
  };
  const onEsc = (e) => {
    if (e.key === 'Escape') closeFloatingRowMenu();
  };

  rowMenuCleanupFn = () => {
    document.removeEventListener('click', onOut);
    document.removeEventListener('keydown', onEsc);
    scroller?.removeEventListener('scroll', closeFloatingRowMenu);
  };

  setTimeout(() => {
    document.addEventListener('click', onOut);
    document.addEventListener('keydown', onEsc);
    scroller?.addEventListener('scroll', closeFloatingRowMenu, { once: true });
  }, 0);
}

async function cloneShipmentRow(id) {
  let src = loadedShipments.find(x => x.id === id);
  if (!src) {
    try {
      src = (await api.get(`/api/shipments/${id}`)).data;
    } catch {
      showToast('Không thể tải thông tin lô hàng để nhân bản', 'error');
      return;
    }
  }
  if (!src) return;

  const srcType = isExportShipment(src) ? 'Export' : 'Import';
  sessionStorage.setItem('xnk_shipment_clone', JSON.stringify({
    sourceCode: src.shipmentCode || '',
    type: srcType,
    currency: src.currency || 'USD',
    supplierId: srcType === 'Import' ? (src.supplierId || '') : '',
    customerId: srcType === 'Export' ? (src.customerId || '') : '',
    contactPerson: src.contactPerson || '',
    deliveryTerm: src.deliveryTerm || (srcType === 'Export' ? 'FOB' : 'CIF'),
    portOfLoading: src.portOfLoading || '',
    portOfDischarge: src.portOfDischarge || '',
    requireCO: Boolean(src.requireCO),
    notes: src.notes || ''
  }));
  setShipmentFilterContext(srcType);
  showToast(`Đang nhân bản thông tin từ lô ${src.shipmentCode}. Vui lòng kiểm tra mã lô mới và chọn mặt hàng!`, 'info');
  openShipmentForm(null);
}

async function openShipmentStatusDrawer(id) {
  let s = loadedShipments.find(x => x.id === id);
  if (!s) {
    try {
      s = (await api.get(`/api/shipments/${id}`)).data;
    } catch {
      showToast('Lỗi khi tải thông tin lô hàng', 'error');
      return;
    }
  }
  if (!s) return;

  const isExpFlow = isExportShipment(s);
  const stMeta = getStatusMeta(s.status);
  const titleHtml = `
    <span style="display:inline-flex; align-items:center; gap:8px;">
      <span class="shi-doc-pill is-inv">${esc(s.shipmentCode)}</span>
      <span style="font-size:14px; font-weight:600;">Cập nhật trạng thái lô ${isExpFlow ? 'xuất' : 'nhập'}</span>
    </span>
  `;

  const content = `
    <div class="shi-status-form">
      <div class="shi-status-card">
        <div style="color:var(--text-muted); font-size:11.5px;">${isExpFlow ? 'Khách hàng' : 'Nhà cung cấp'}</div>
        <div style="font-weight:600; color:var(--text-main);">${esc(getPartnerName(s) || '—')}</div>
        <div style="margin-top:4px; font-size:12px; color:var(--text-secondary);">
          Trạng thái hiện tại: <strong>${esc(stMeta.label)}</strong>
        </div>
      </div>

      <div style="display:flex; flex-direction:column; gap:6px;">
        <label style="font-size:12.5px; font-weight:600; color:var(--text-secondary);">Chọn trạng thái nghiệp vụ mới</label>
        <select id="shiNewStatusSelect" class="shi-status-select">
          <optgroup label="Quy trình Vận tải &amp; Hải quan">
            <option value="Draft">Bản nháp (Draft)</option>
            <option value="PreparingDocuments">Chuẩn bị chứng từ</option>
            <option value="BookingRequested">Yêu cầu Booking hãng tàu</option>
            <option value="BookingConfirmed">Đã xác nhận Booking</option>
            <option value="InTransit">Đang vận chuyển trên biển</option>
            <option value="Arrived">Đã cập cảng đích</option>
            <option value="CustomsProcessing">Đang làm thủ tục hải quan</option>
            <option value="CustomsCleared">Đã thông quan hải quan</option>
            <option value="Completed">Đã hoàn thành / Chốt sổ</option>
          </optgroup>
          <optgroup label="Thanh toán &amp; Nghiệp vụ kế toán">
            <option value="PendingPayment">Chờ thanh toán</option>
            <option value="Paid30">Đã thanh toán 30%</option>
            <option value="Paid70">Đã thanh toán 70%</option>
            <option value="PendingImport">Chờ nhập hàng</option>
          </optgroup>
          <optgroup label="Trạng thái khác">
            <option value="Cancelled">Đã hủy</option>
          </optgroup>
        </select>
      </div>
    </div>
  `;

  const footer = `
    <div style="display:flex; justify-content:flex-end; gap:8px; width:100%;">
      <button type="button" class="uwx-btn" onclick="window.closeModal()">Hủy</button>
      <button type="button" class="uwx-btn uwx-btn-primary" id="shiBtnConfirmStatus">
        <i data-lucide="check"></i>
        <span>Xác nhận cập nhật</span>
      </button>
    </div>
  `;

  openModal(titleHtml, content, footer, { variant: 'drawer', width: '460px', staticBackdrop: true });
  refreshIcons();

  const sel = document.getElementById('shiNewStatusSelect');
  if (sel && s.status) sel.value = s.status;

  document.getElementById('shiBtnConfirmStatus')?.addEventListener('click', async () => {
    const newStatus = sel.value;
    try {
      await api.patch(`/api/shipments/${id}/status`, { status: newStatus });
      const statusText = sel.options[sel.selectedIndex]?.text || newStatus;
      const currentUser = (() => { try { return JSON.parse(localStorage.getItem('xnk_user') || '{}').username || 'admin'; } catch { return 'admin'; } })();
      const entries = (() => { try { return JSON.parse(localStorage.getItem('xnk_timeline_' + id) || '[]'); } catch { return []; } })();
      entries.push({ id: Date.now().toString(), text: statusText, ts: new Date().toLocaleString('vi-VN'), by: currentUser });
      localStorage.setItem('xnk_timeline_' + id, JSON.stringify(entries));

      showToast('Đã cập nhật trạng thái lô hàng!', 'success');
      closeModal();
      await loadShipmentsList();
      window.refreshNotificationBadge?.();
    } catch {}
  });
}

async function unlockShipmentRow(id) {
  const s = loadedShipments.find(x => x.id === id);
  const confirmed = await showConfirm({
    title: 'Mở khóa lô hàng đã chốt sổ',
    message: 'Lô hàng đang ở trạng thái Hoàn tất (đã chốt sổ). Bạn có muốn mở khóa để tiếp tục cập nhật chứng từ không?',
    highlight: s?.shipmentCode || id,
    type: 'warning',
    confirmText: 'Mở khóa',
    cancelText: 'Hủy'
  });
  if (!confirmed) return;

  try {
    await api.patch(`/api/shipments/${id}/status`, { status: 'PendingImport' });
    const currentUser = (() => { try { return JSON.parse(localStorage.getItem('xnk_user') || '{}').username || 'admin'; } catch { return 'admin'; } })();
    const entries = (() => { try { return JSON.parse(localStorage.getItem('xnk_timeline_' + id) || '[]'); } catch { return []; } })();
    entries.push({ id: Date.now().toString(), text: 'Đã mở khóa lô hàng', ts: new Date().toLocaleString('vi-VN'), by: currentUser });
    localStorage.setItem('xnk_timeline_' + id, JSON.stringify(entries));

    showToast(`Đã mở khóa lô hàng ${s?.shipmentCode || ''}!`, 'success');
    await loadShipmentsList();
    window.refreshNotificationBadge?.();
  } catch {}
}

async function deleteShipmentRow(id) {
  const s = loadedShipments.find(x => x.id === id);
  const confirmed = await showConfirm({
    title: 'Xóa lô hàng',
    message: 'Bạn có chắc chắn muốn xóa lô hàng này không? Hành động này không thể hoàn tác.',
    highlight: s?.shipmentCode || id,
    type: 'danger',
    confirmText: 'Xóa lô hàng',
    cancelText: 'Hủy bỏ'
  });
  if (!confirmed) return;

  try {
    await api.delete(`/api/shipments/${id}`);
    showToast(`Đã xóa lô hàng ${s?.shipmentCode || ''} thành công!`, 'success');
    selectedIds.delete(id);
    expandedIds.delete(id);
    await loadShipmentsList();
  } catch {}
}

// ─── Excel (.xlsx) Export ─────────────────────────────────────────────────────
function exportShipmentsExcel() {
  const cfg = getActiveConfig();
  const filtered = getFilteredShipments();
  const targetList = selectedIds.size > 0
    ? filtered.filter(s => selectedIds.has(s.id))
    : filtered;

  if (!targetList.length) {
    showToast(`Không có dữ liệu ${cfg.pageLabel} để xuất`, 'warning');
    return;
  }

  const isAll = activeMode === 'All';
  const headers = [
    "STT",
    cfg.codeHeader,
    ...(isAll ? ["Loại Hình"] : []),
    cfg.partnerLabel,
    "Xuất Xứ",
    "Incoterms",
    "Tiền Tệ",
    cfg.productHeader,
    "Khối Lượng (KG)",
    "Số Invoice",
    "Tờ Khai HQ",
    "Số Container",
    "Ngày Tàu Chạy (ETD)",
    "Ngày Cập Cảng (ETA)",
    "Tổng Giá Trị",
    "Trạng Thái"
  ];

  const rows = targetList.map((s, idx) => {
    const stMeta = getStatusMeta(s.status);
    const etdRaw = getEffectiveEtd(s);
    const etaRaw = getEffectiveEta(s);
    return [
      idx + 1,
      s.shipmentCode || '',
      ...(isAll ? [isExportShipment(s) ? 'Xuất khẩu' : 'Nhập khẩu'] : []),
      getPartnerName(s),
      s.originCountry || '',
      s.incoterms || s.deliveryTerm || (isExportShipment(s) ? 'FOB' : 'CIF'),
      s.currency || 'USD',
      (s.productNames || []).join('; '),
      Number(s.totalQuantity || 0),
      (s.invoiceNumbers || []).join('; '),
      (s.declarationNumbers || []).join('; '),
      (s.containerNumbers || []).join('; '),
      etdRaw ? new Date(etdRaw).toLocaleDateString('vi-VN') : '',
      etaRaw ? new Date(etaRaw).toLocaleDateString('vi-VN') : '',
      Number(s.totalValue || 0),
      stMeta.label
    ];
  });

  const dateStamp = new Date().toISOString().slice(0, 10);

  if (typeof window.XLSX !== 'undefined') {
    const wb = window.XLSX.utils.book_new();
    const ws = window.XLSX.utils.aoa_to_sheet([headers, ...rows]);
    ws['!cols'] = [
      { wch: 6 }, { wch: 18 }, ...(isAll ? [{ wch: 12 }] : []), { wch: 28 }, { wch: 14 }, { wch: 10 },
      { wch: 9 }, { wch: 34 }, { wch: 15 }, { wch: 18 }, { wch: 18 },
      { wch: 18 }, { wch: 14 }, { wch: 14 }, { wch: 16 }, { wch: 20 }
    ];
    window.XLSX.utils.book_append_sheet(wb, ws, cfg.excelSheet);
    window.XLSX.writeFile(wb, `${cfg.excelPrefix}_${dateStamp}.xlsx`);
    showToast(`Đã xuất ${targetList.length} ${cfg.pageLabel} ra file Excel (.xlsx)!`, 'success');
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
  a.download = `${cfg.excelPrefix}_${dateStamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Đã xuất ${targetList.length} ${cfg.pageLabel} ra CSV!`, 'success');
}

// ─── Event Wiring ─────────────────────────────────────────────────────────────
function bindEvents() {
  const cfg = getActiveConfig();

  document.getElementById('shiBtnAdd')?.addEventListener('click', () => {
    const isAllMode = activeMode === 'All';
    const defaultType = isAllMode
      ? (state.flowFilter === 'Export' ? 'Export' : 'Import')
      : (activeMode === 'Export' ? 'Export' : 'Import');
    sessionStorage.removeItem('xnk_shipment_clone');
    sessionStorage.setItem('xnk_shipment_draft', JSON.stringify({
      shipmentId: null,
      type: defaultType,
      lockedType: isAllMode ? null : defaultType,
      currency: 'USD',
      formItems: []
    }));
    setShipmentFilterContext(isAllMode ? 'All' : defaultType);
    openShipmentForm(null);
  });

  document.getElementById('shiBtnEdit')?.addEventListener('click', () => {
    if (selectedIds.size === 1) {
      setShipmentFilterContext(cfg.filterContext);
      openShipmentForm(Array.from(selectedIds)[0]);
    }
  });

  document.getElementById('shiBtnStatus')?.addEventListener('click', () => {
    if (selectedIds.size === 1) openShipmentStatusDrawer(Array.from(selectedIds)[0]);
  });

  document.getElementById('shiBtnDelete')?.addEventListener('click', async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 1) {
      await deleteShipmentRow(ids[0]);
    } else if (ids.length > 1) {
      const confirmed = await showConfirm({
        title: 'Xóa nhiều lô hàng',
        message: `Bạn có chắc chắn muốn xóa ${ids.length} lô hàng đã chọn không? Hành động này không thể hoàn tác.`,
        type: 'danger',
        confirmText: `Xóa ${ids.length} lô`,
        cancelText: 'Hủy bỏ'
      });
      if (!confirmed) return;
      try {
        for (const id of ids) {
          await api.delete(`/api/shipments/${id}`);
        }
        showToast(`Đã xóa ${ids.length} lô hàng!`, 'success');
        selectedIds.clear();
        await loadShipmentsList();
      } catch {}
    }
  });

  document.getElementById('shiBtnClearSel')?.addEventListener('click', () => {
    selectedIds.clear();
    renderAll();
  });

  document.getElementById('shiBtnRefresh')?.addEventListener('click', loadShipmentsList);
  document.getElementById('shiBtnExportExcel')?.addEventListener('click', exportShipmentsExcel);

  // Quick Sort Dropdown
  document.getElementById('shiQuickSort')?.addEventListener('change', (e) => {
    const [col, dir] = String(e.target.value || 'createdAt:desc').split(':');
    state.sortCol = col;
    state.sortDir = dir || 'desc';
    state.page = 1;
    renderAll();
  });

  // Search Input
  const searchInp = document.getElementById('shiSearchInput');
  const clearSearchBtn = document.getElementById('shiBtnClearSearch');
  let searchTimer;
  searchInp?.addEventListener('input', () => {
    const val = searchInp.value;
    clearSearchBtn?.classList.toggle('visible', val.trim().length > 0);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.keyword = val;
      state.page = 1;
      renderAll();
    }, 120);
  });

  clearSearchBtn?.addEventListener('click', () => {
    if (searchInp) {
      searchInp.value = '';
      searchInp.focus();
    }
    clearSearchBtn.classList.remove('visible');
    state.keyword = '';
    state.page = 1;
    renderAll();
  });

  // ETA Alert Chip
  document.getElementById('shiBtnEtaAlert')?.addEventListener('click', () => {
    state.onlyEtaAlert = !state.onlyEtaAlert;
    state.page = 1;
    renderAll();
  });

  // Flow Filter (only in 'All' mode)
  document.getElementById('shiFlowSelect')?.addEventListener('change', (e) => {
    state.flowFilter = e.target.value || 'ALL';
    state.page = 1;
    renderAll();
  });

  document.getElementById('shiStatusSelect')?.addEventListener('change', (e) => {
    state.statusFilter = e.target.value || 'ALL';
    state.page = 1;
    renderAll();
  });

  // Multi-Select Searchable Partner Popover
  const partnerBtn = document.getElementById('shiPartnerMsBtn');
  const partnerPop = document.getElementById('shiPartnerMsPop');
  const partnerSearchInp = document.getElementById('shiPartnerMsSearch');

  partnerBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('shiColPopover')?.classList.remove('open');
    const willOpen = !partnerPop?.classList.contains('open');
    partnerPop?.classList.toggle('open', willOpen);
    if (willOpen) {
      renderPartnerMsList();
      setTimeout(() => partnerSearchInp?.focus(), 20);
    }
  });

  partnerPop?.addEventListener('click', (e) => e.stopPropagation());

  partnerSearchInp?.addEventListener('input', () => {
    renderPartnerMsList();
  });

  document.getElementById('shiPartnerSelectAll')?.addEventListener('click', () => {
    const qNorm = normalizeSearchText(partnerSearchInp?.value || '');
    const visible = qNorm
      ? partnerCatalog.filter(p => normalizeSearchText(p.name).includes(qNorm))
      : partnerCatalog;
    visible.forEach(p => state.partnerFilters.add(p.name));
    state.page = 1;
    renderPartnerMsList();
    syncPartnerMsTrigger();
    renderAll();
  });

  document.getElementById('shiPartnerClearAll')?.addEventListener('click', () => {
    state.partnerFilters.clear();
    state.page = 1;
    renderPartnerMsList();
    syncPartnerMsTrigger();
    renderAll();
  });

  const dateFieldEl = document.getElementById('shiDateField');
  const yearEl = document.getElementById('shiYearSelect');
  const monthEl = document.getElementById('shiMonthSelect');
  const fromEl = document.getElementById('shiDateFrom');
  const toEl = document.getElementById('shiDateTo');
  const rangeBox = document.getElementById('shiDateRangeBox');

  const syncFromYearMonth = () => {
    state.preset = '';
    if (state.year && state.month) {
      const lastDay = new Date(Number(state.year), Number(state.month), 0).getDate();
      state.dateFrom = `${state.year}-${state.month}-01`;
      state.dateTo = `${state.year}-${state.month}-${String(lastDay).padStart(2, '0')}`;
    } else if (state.year) {
      state.dateFrom = `${state.year}-01-01`;
      state.dateTo = `${state.year}-12-31`;
    } else {
      state.dateFrom = '';
      state.dateTo = '';
    }
    if (fromEl) fromEl.value = state.dateFrom;
    if (toEl) toEl.value = state.dateTo;
    rangeBox?.classList.remove('is-invalid');
  };

  dateFieldEl?.addEventListener('change', (e) => {
    state.dateField = e.target.value || 'auto';
    state.page = 1;
    renderAll();
  });

  yearEl?.addEventListener('change', (e) => {
    state.year = e.target.value || '';
    syncFromYearMonth();
    state.page = 1;
    renderAll();
  });

  monthEl?.addEventListener('change', (e) => {
    state.month = e.target.value || '';
    syncFromYearMonth();
    state.page = 1;
    renderAll();
  });

  const onRangeInput = () => {
    state.dateFrom = fromEl?.value || '';
    state.dateTo = toEl?.value || '';
    state.year = '';
    state.month = '';
    state.preset = '';
    if (yearEl) yearEl.value = '';
    if (monthEl) monthEl.value = '';
    const invalid = Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo);
    rangeBox?.classList.toggle('is-invalid', invalid);
    state.page = 1;
    renderAll();
  };
  fromEl?.addEventListener('change', onRangeInput);
  toEl?.addEventListener('change', onRangeInput);

  // Quick Date Presets
  document.querySelectorAll('.uwx-preset-chip[data-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.getAttribute('data-preset');
      if (state.preset === p) {
        state.preset = '';
        state.dateFrom = '';
        state.dateTo = '';
        state.year = '';
        state.month = '';
        if (fromEl) fromEl.value = '';
        if (toEl) toEl.value = '';
        if (yearEl) yearEl.value = '';
        if (monthEl) monthEl.value = '';
        rangeBox?.classList.remove('is-invalid');
        state.page = 1;
        renderAll();
        return;
      }

      const now = new Date();
      state.preset = p;
      state.year = '';
      state.month = '';
      if (yearEl) yearEl.value = '';
      if (monthEl) monthEl.value = '';

      if (p === 'next7') {
        state.dateField = 'eta';
        if (dateFieldEl) dateFieldEl.value = 'eta';
        const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
        state.dateFrom = toLocalYmd(now);
        state.dateTo = toLocalYmd(end);
      } else if (p === 'month') {
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const last = new Date(y, now.getMonth() + 1, 0).getDate();
        state.year = String(y);
        state.month = m;
        if (yearEl) yearEl.value = state.year;
        if (monthEl) monthEl.value = state.month;
        state.dateFrom = `${y}-${m}-01`;
        state.dateTo = `${y}-${m}-${String(last).padStart(2, '0')}`;
      } else if (p === 'quarter') {
        const y = now.getFullYear();
        const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
        const startD = new Date(y, qStartMonth, 1);
        const endD = new Date(y, qStartMonth + 3, 0);
        state.dateFrom = toLocalYmd(startD);
        state.dateTo = toLocalYmd(endD);
      }

      if (fromEl) fromEl.value = state.dateFrom;
      if (toEl) toEl.value = state.dateTo;
      rangeBox?.classList.remove('is-invalid');
      state.page = 1;
      renderAll();
    });
  });

  // Reset All Filters
  document.getElementById('shiBtnResetFilters')?.addEventListener('click', () => {
    Object.assign(state, {
      keyword: '',
      flowFilter: 'ALL',
      statusFilter: 'ALL',
      partnerFilters: new Set(),
      onlyEtaAlert: false,
      dateField: 'auto',
      year: '',
      month: '',
      dateFrom: '',
      dateTo: '',
      preset: '',
      page: 1
    });
    if (searchInp) searchInp.value = '';
    clearSearchBtn?.classList.remove('visible');
    if (document.getElementById('shiFlowSelect')) document.getElementById('shiFlowSelect').value = 'ALL';
    if (document.getElementById('shiStatusSelect')) document.getElementById('shiStatusSelect').value = 'ALL';
    if (partnerSearchInp) partnerSearchInp.value = '';
    partnerPop?.classList.remove('open');
    renderPartnerMsList();
    syncPartnerMsTrigger();
    if (dateFieldEl) dateFieldEl.value = 'auto';
    if (yearEl) yearEl.value = '';
    if (monthEl) monthEl.value = '';
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';
    rangeBox?.classList.remove('is-invalid');
    renderAll();
  });

  // Column Visibility Popover
  const colBtn = document.getElementById('shiBtnCols');
  const colPop = document.getElementById('shiColPopover');
  const colList = document.getElementById('shiColList');

  const renderColCheckboxes = () => {
    if (!colList) return;
    renderDraggableColumnList(colList, state.cols, (fromKey, toKey, insertAfter) => {
      if (!reorderColumnsInPlace(state.cols, fromKey, toKey, insertAfter)) return;
      saveCols(activeMode, state.cols);
      renderColCheckboxes();
      renderAll();
    });
  };

  colBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    renderColCheckboxes();
    colPop?.classList.toggle('open');
  });

  colPop?.addEventListener('click', e => e.stopPropagation());

  document.getElementById('shiBtnApplyCols')?.addEventListener('click', () => {
    const checked = Array.from(colList.querySelectorAll('input[type="checkbox"]:checked')).map(i => i.value);
    if (checked.length < MIN_VISIBLE_COLS) {
      showToast(`Cần hiển thị tối thiểu ${MIN_VISIBLE_COLS} cột`, 'warning');
      return;
    }
    state.cols.forEach(c => { c.visible = checked.includes(c.key); });
    saveCols(activeMode, state.cols);
    colPop?.classList.remove('open');
    renderAll();
  });

  document.getElementById('shiBtnResetCols')?.addEventListener('click', () => {
    state.cols = getDefaultColumnsForMode(activeMode);
    saveCols(activeMode, state.cols);
    colPop?.classList.remove('open');
    renderAll();
  });

  const onOutsideClick = (e) => {
    if (colPop?.classList.contains('open') && !e.target.closest('#shiColWrap')) {
      colPop.classList.remove('open');
    }
    if (partnerPop?.classList.contains('open') && !e.target.closest('#shiPartnerMsWrap')) {
      partnerPop.classList.remove('open');
    }
  };

  const onEscapeKey = (e) => {
    if (e.key === 'Escape') {
      colPop?.classList.remove('open');
      partnerPop?.classList.remove('open');
    }
  };

  const onTimelineUpdated = (e) => {
    const { shipmentId } = e.detail || {};
    if (!shipmentId || !document.getElementById('shiTbody')) return;
    renderAll();
  };

  document.addEventListener('click', onOutsideClick);
  document.addEventListener('keydown', onEscapeKey);
  window.addEventListener('xnk:timeline-updated', onTimelineUpdated);
  docCleanupFn = () => {
    document.removeEventListener('click', onOutsideClick);
    document.removeEventListener('keydown', onEscapeKey);
    window.removeEventListener('xnk:timeline-updated', onTimelineUpdated);
    closeFloatingRowMenu();
  };
  window.registerRouteCleanup?.(() => {
    docCleanupFn?.();
    docCleanupFn = null;
  });
}

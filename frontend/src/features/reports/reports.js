/**
 * IMEX N — Báo Cáo Chi Tiết & Tổng Hợp Nhập Khẩu (MISA AMIS Enterprise Style)
 * Route: /reports-import & /reports-export
 */
import { api, toast, openModal, closeModal } from '../../core/api.js';

// ─── Constants & Column Definitions ──────────────────────────────────────────
const REPORT_COLUMNS = [
  { id: 'date',              label: 'Ngày Nhập',         default: true,  align: 'left',   sortable: true },
  { id: 'shipmentCode',      label: 'Mã Lô Hàng',        default: true,  align: 'left',   sortable: true },
  { id: 'invoiceNumber',     label: 'Số Invoice',        default: true,  align: 'left',   sortable: true },
  { id: 'declarationNumber', label: 'Tờ Khai HQ',        default: true,  align: 'left',   sortable: false },
  { id: 'partnerName',       label: 'Nhà Cung Cấp',      default: true,  align: 'left',   sortable: true },
  { id: 'partnerCountry',    label: 'Quốc Gia',          default: false, align: 'left',   sortable: true },
  { id: 'sku',               label: 'Mã SKU',            default: true,  align: 'left',   sortable: true },
  { id: 'productName',       label: 'Tên Mặt Hàng / Quy Cách', default: true, align: 'left', sortable: true },
  { id: 'unit',              label: 'ĐVT',               default: true,  align: 'center', sortable: false },
  { id: 'quantity',          label: 'Số Lượng (kg)',     default: true,  align: 'right',  sortable: true },
  { id: 'currency',          label: 'Loại Tiền',         default: true,  align: 'center', sortable: true },
  { id: 'unitPrice',         label: 'Đơn Giá',           default: true,  align: 'right',  sortable: true },
  { id: 'totalAmountUsd',    label: 'Thành Tiền (USD)',  default: true,  align: 'right',  sortable: true },
  { id: 'totalAmountVnd',    label: 'Thành Tiền (VNĐ)',  default: true,  align: 'right',  sortable: true },
  { id: 'deliveryTerm',      label: 'Điều Kiện (Inco)',  default: false, align: 'center', sortable: false },
  { id: 'portOfDischarge',   label: 'Cảng Dỡ Hàng',      default: false, align: 'left',   sortable: false },
  { id: 'status',            label: 'Trạng Thái',        default: true,  align: 'center', sortable: false },
  { id: 'notes',             label: 'Ghi Chú',           default: false, align: 'left',   sortable: false }
];

// ─── SVG Icons Helper ────────────────────────────────────────────────────────
const ICONS = {
  search: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>`,
  filter: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>`,
  reset:  `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="1 4 1 10 7 10"></polyline><polyline points="23 20 23 14 17 14"></polyline><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"></path></svg>`,
  excel:  `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="8" y1="13" x2="16" y2="13"></line><line x1="8" y1="17" x2="16" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>`,
  print:  `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>`,
  columns:`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="12" y1="3" x2="12" y2="21"></line></svg>`,
  refresh:`<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>`,
  chevronDown: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>`,
  chevronRight: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>`,
  check:  `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
  close:  `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`,
  box:    `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>`,
  dollar: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>`,
  building: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="22" x2="9" y2="22.01"></line><line x1="15" y1="22" x2="15" y2="22.01"></line><line x1="9" y1="6" x2="9" y2="6.01"></line><line x1="15" y1="6" x2="15" y2="6.01"></line><line x1="9" y1="10" x2="9" y2="10.01"></line><line x1="15" y1="10" x2="15" y2="10.01"></line><line x1="9" y1="14" x2="9" y2="14.01"></line><line x1="15" y1="14" x2="15" y2="14.01"></line><line x1="9" y1="18" x2="9" y2="18.01"></line><line x1="15" y1="18" x2="15" y2="18.01"></line></svg>`,
  ship:   `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 21h20M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.26.59 4.38 1.62 6M12 10V4M8 6h8"></path></svg>`
};

const STATUS_VI_MAP = {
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
  Completed: 'Hoàn thành',
  Cancelled: 'Đã hủy'
};

function fmtLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ─── Module State ────────────────────────────────────────────────────────────
let rawHistoryData = [];
let allShipmentsRaw = [];
let allInvoicesRaw = [];
let allCustomsRaw = [];
let allSuppliers = [];
let allCustomers = [];
let allProducts = [];
let activeReportTab = 'detailed'; // 'detailed' | 'by-supplier' | 'by-product' | 'by-partner-shipments'
let shipmentTypeMode = 'Import'; // 'Import' or 'Export' or 'All'

// Filter state
let filterState = {
  keyword: '',
  supplierIds: [], // multi-select partner IDs / names
  productIds: [],  // multi-select product IDs / SKUs
  datePreset: 'all',
  monthPicker: '',
  dateFrom: '',
  dateTo: '',
  productId: '',
  minQuantity: null,
  maxQuantity: null,
  minAmount: null,
  maxAmount: null
};

// Pagination & Sorting state
let paginationState = {
  page: 1,
  pageSize: 20
};

let sortState = {
  column: 'date',
  direction: 'desc'
};

// Set of expanded group keys for accordion/nested views
let expandedGroupKeys = new Set();

// ─── Column Visibility Storage ───────────────────────────────────────────────
function getStoredColumns() {
  try {
    const saved = localStorage.getItem('xnk_report_import_columns_v3');
    if (saved) {
      const parsed = JSON.parse(saved);
      return REPORT_COLUMNS.map(col => ({
        ...col,
        visible: parsed[col.id] !== undefined ? parsed[col.id] : col.default
      }));
    }
  } catch (e) {
    // fallback
  }
  return REPORT_COLUMNS.map(col => ({ ...col, visible: col.default }));
}

function saveStoredColumns(cols) {
  const map = {};
  cols.forEach(c => map[c.id] = c.visible);
  localStorage.setItem('xnk_report_import_columns_v3', JSON.stringify(map));
}

let activeColumns = getStoredColumns();

// ─── Main Render Function ────────────────────────────────────────────────────
export async function renderReports(container, subTab = 'import') {
  const lowerSub = String(subTab || '').toLowerCase();
  if (lowerSub.includes('summary') || lowerSub === 'all') {
    shipmentTypeMode = 'All';
    activeReportTab = 'by-partner-shipments';
  } else if (lowerSub.includes('export')) {
    shipmentTypeMode = 'Export';
  } else {
    shipmentTypeMode = 'Import';
  }
  
  // Reset pagination on route change
  paginationState.page = 1;

  const titleText = shipmentTypeMode === 'All'
    ? 'Báo Cáo Tổng Hợp Nhập - Xuất & Lô Hàng Theo Đối Tác'
    : shipmentTypeMode === 'Export'
      ? 'Báo Cáo Xuất Khẩu Hàng Hóa & Khách Hàng'
      : 'Báo Cáo Nhập Khẩu Hàng Hóa & Nhà Cung Cấp';

  container.innerHTML = `
    <div class="reports-page" id="reportsPageContainer">
      <!-- 1. Header Toolbar -->
      <div class="reports-header ux-anim" style="--stagger:0;">
        <div class="reports-header-title">
          <h1 class="reports-title">
            <span class="title-icon">${ICONS.excel}</span>
            <span id="reportHeaderMainTitle">${titleText}</span>
          </h1>
          <p class="reports-subtitle" id="reportHeaderSubtitle">
            Thống kê chi tiết theo lô hàng, đối tác (NCC / Khách hàng), nhiều mặt hàng cụ thể, số lượng KG &amp; trị giá theo tháng/khoảng ngày
          </p>
        </div>
        
        <div class="reports-actions">
          <div class="ux-segmented">
            <button type="button" class="ux-seg-btn ${shipmentTypeMode === 'All' ? 'active' : ''}" id="btnToggleAllFlow">
              Tổng hợp XNK
            </button>
            <button type="button" class="ux-seg-btn ${shipmentTypeMode === 'Import' ? 'active' : ''}" id="btnToggleImport">
              Nhập khẩu
            </button>
            <button type="button" class="ux-seg-btn ${shipmentTypeMode === 'Export' ? 'active' : ''}" id="btnToggleExport">
              Xuất khẩu
            </button>
          </div>

          <button type="button" class="ux-btn ux-btn-ghost" id="btnGoPricingSummary" title="Xem trang tổng hợp giá mua vào / bán ra theo NCC & Khách hàng">
            <span>Giá Mua / Bán</span>
          </button>

          <button type="button" class="ux-btn" id="btnRefreshReport" title="Tải lại dữ liệu mới nhất từ hệ thống">
            ${ICONS.refresh} <span>Nạp lại</span>
          </button>
          
          <button type="button" class="ux-btn" id="btnConfigureColumns" title="Tùy chọn hiển thị các cột trong bảng">
            ${ICONS.columns} <span>Cột hiển thị</span>
          </button>
          
          <button type="button" class="ux-btn ux-btn-primary" id="btnExportExcel" title="Xuất báo cáo ra file Excel (.xlsx)">
            ${ICONS.excel} <span>Xuất Excel</span>
          </button>
          
          <button type="button" class="ux-btn" id="btnPrintReport" title="In hoặc lưu file PDF">
            ${ICONS.print} <span>In / PDF</span>
          </button>
        </div>
      </div>

      <!-- 2. KPI Summary Cards -->
      <div class="reports-kpi-grid ux-anim" id="reportsKpiGrid" style="--stagger:1;">
        <div class="kpi-card kpi-blue">
          <div class="kpi-icon">${ICONS.box}</div>
          <div class="kpi-body">
            <div class="kpi-label" id="kpiQtyLabel">Tổng Sản Lượng</div>
            <div class="kpi-value" id="kpiTotalQuantity">0 kg</div>
            <div class="kpi-sub" id="kpiQuantitySub">0 tấn</div>
          </div>
        </div>

        <div class="kpi-card kpi-green">
          <div class="kpi-icon">${ICONS.dollar}</div>
          <div class="kpi-body">
            <div class="kpi-label">Tổng Kim Ngạch (USD)</div>
            <div class="kpi-value" id="kpiTotalValueUsd">$0.00</div>
            <div class="kpi-sub" id="kpiAvgUnitPrice">Đơn giá TB: $0.00 / kg</div>
          </div>
        </div>

        <div class="kpi-card kpi-indigo">
          <div class="kpi-icon">${ICONS.dollar}</div>
          <div class="kpi-body">
            <div class="kpi-label">Tổng Tiền (VNĐ)</div>
            <div class="kpi-value" id="kpiTotalValueVnd">0 ₫</div>
            <div class="kpi-sub" id="kpiExchangeRateNote">0 dòng hàng VNĐ (nội địa)</div>
          </div>
        </div>

        <div class="kpi-card kpi-orange">
          <div class="kpi-icon">${ICONS.building}</div>
          <div class="kpi-body">
            <div class="kpi-label">Số Lô Hàng &amp; Đối Tác</div>
            <div class="kpi-value" id="kpiTotalShipments">0 lô hàng</div>
            <div class="kpi-sub" id="kpiPartnersCount">0 đối tác • 0 mã hàng</div>
          </div>
        </div>
      </div>

      <!-- 3. Advanced Multi-Filter Studio -->
      <div class="reports-filter-card ux-anim" style="--stagger:2;">
        <div class="ux-filter-grid">
          <!-- Keyword Free Search -->
          <div class="ux-filter-cell">
            <div class="filter-item-search">
              <span class="input-prefix">${ICONS.search}</span>
              <input type="text" id="reportSearchInput" class="filter-control-compact" 
                placeholder="Tìm mã lô, invoice, hóa đơn, tờ khai HQ, mã sợi, hoặc nhập số kg / tiền..." 
                value="${filterState.keyword}">
            </div>
          </div>

          <!-- Multi-select Partner Dropdown -->
          <div class="ux-filter-cell">
            <div class="supplier-dropdown-wrapper" id="supplierDropdownWrapper">
              <div class="supplier-dropdown-trigger" id="supplierDropdownTrigger" title="Chọn một hoặc nhiều NCC / Khách hàng">
                <span class="supplier-trigger-text" id="supplierTriggerText">Tất cả đối tác</span>
                <span id="supplierTriggerBadgeContainer"></span>
                <span>${ICONS.chevronDown}</span>
              </div>
              
              <div class="supplier-dropdown-menu" id="supplierDropdownMenu">
                <div class="supplier-search-box">
                  <input type="text" id="supplierSearchInput" class="supplier-search-input" placeholder="Lọc nhanh NCC / Khách hàng...">
                </div>
                <div class="supplier-quick-actions">
                  <a href="#" class="supplier-quick-link" id="btnSelectAllSuppliers">Chọn tất cả</a>
                  <a href="#" class="supplier-quick-link" id="btnClearAllSuppliers" style="color:var(--ux-rose);">Bỏ chọn</a>
                </div>
                <div class="supplier-list-container" id="supplierListContainer">
                  <div style="padding:10px; text-align:center; color:#94a3b8; font-size:12px;">Đang tải danh sách...</div>
                </div>
              </div>
            </div>
          </div>

          <!-- Multi-select Product Dropdown -->
          <div class="ux-filter-cell">
            <div class="supplier-dropdown-wrapper" id="productDropdownWrapper">
              <div class="supplier-dropdown-trigger" id="productDropdownTrigger" title="Chọn 1 hoặc nhiều mặt hàng cụ thể">
                <span class="supplier-trigger-text" id="productTriggerText">Tất cả mặt hàng</span>
                <span id="productTriggerBadgeContainer"></span>
                <span>${ICONS.chevronDown}</span>
              </div>
              <div class="supplier-dropdown-menu" id="productDropdownMenu">
                <div class="supplier-search-box">
                  <input type="text" id="productSearchInput" class="supplier-search-input" placeholder="Lọc mã SKU hoặc tên mặt hàng...">
                </div>
                <div class="supplier-quick-actions">
                  <a href="#" class="supplier-quick-link" id="btnSelectAllProducts">Chọn tất cả</a>
                  <a href="#" class="supplier-quick-link" id="btnClearAllProducts" style="color:var(--ux-rose);">Bỏ chọn</a>
                </div>
                <div class="supplier-list-container" id="productListContainer">
                  <div style="padding:10px; text-align:center; color:#94a3b8; font-size:12px;">Đang tải mặt hàng...</div>
                </div>
              </div>
            </div>
          </div>

          <!-- Time Presets & Month Picker -->
          <div class="ux-filter-cell">
            <select id="reportDatePreset" class="filter-control-compact" style="flex:1; min-width:118px;" title="Chọn kỳ báo cáo">
              <option value="all">Toàn thời gian</option>
              <option value="today">Hôm nay</option>
              <option value="last7days">7 ngày qua</option>
              <option value="last30days">30 ngày qua</option>
              <option value="thisMonth">Tháng này</option>
              <option value="lastMonth">Tháng trước</option>
              <option value="thisQuarter">Quý này</option>
              <option value="thisYear">Năm ${new Date().getFullYear()}</option>
              <option value="custom">Tùy chọn...</option>
            </select>
            <input type="month" id="reportMonthPicker" class="filter-control-compact" style="width:128px; flex-shrink:0;" title="Chọn nhanh theo tháng (MM/YYYY)" value="${filterState.monthPicker || ''}">
          </div>

          <!-- Toggle Advanced Filter & Reset -->
          <div class="ux-filter-cell" style="justify-content:flex-end;">
            <button type="button" class="ux-btn" id="btnToggleAdvancedFilter" style="height:36px;" title="Mở rộng lọc: Khoảng ngày, Số lượng, Số tiền">
              ${ICONS.filter} <span>Lọc thêm</span> <span id="advFilterBadge" class="filter-active-dot" style="display:none;"></span>
            </button>
            <button type="button" class="btn-reset-filters" id="btnResetFilters" title="Khôi phục toàn bộ điều kiện lọc">
              ${ICONS.reset}
            </button>
          </div>
        </div>

        <!-- Row 2: Secondary / Advanced Filters -->
        <div class="filter-secondary-row" id="filterSecondaryRow" style="display:none;">
          <div class="filter-inline-group">
            <span class="inline-label">Từ ngày:</span>
            <input type="date" id="reportDateFrom" class="filter-control-compact date-input" value="${filterState.dateFrom}">
            <span class="range-dash">→</span>
            <input type="date" id="reportDateTo" class="filter-control-compact date-input" value="${filterState.dateTo}">
          </div>

          <div class="filter-inline-group">
            <span class="inline-label">SL (kg):</span>
            <input type="number" id="reportMinQty" class="filter-control-compact num-input" placeholder="Từ" min="0" value="${filterState.minQuantity || ''}">
            <span class="range-dash">-</span>
            <input type="number" id="reportMaxQty" class="filter-control-compact num-input" placeholder="Đến" min="0" value="${filterState.maxQuantity || ''}">
          </div>

          <div class="filter-inline-group">
            <span class="inline-label">Tiền ($):</span>
            <input type="number" id="reportMinAmount" class="filter-control-compact num-input" placeholder="Từ" min="0" value="${filterState.minAmount || ''}">
            <span class="range-dash">-</span>
            <input type="number" id="reportMaxAmount" class="filter-control-compact num-input" placeholder="Đến" min="0" value="${filterState.maxAmount || ''}">
          </div>

          <button type="button" class="ux-btn ux-btn-primary ux-btn-sm" id="btnApplyFilters" style="margin-left:auto;">
            ${ICONS.check} <span>Áp dụng lọc</span>
          </button>
        </div>

        <!-- Active Badges Strip -->
        <div class="filter-badges-strip" id="filterBadgesStrip" style="display:none;"></div>
      </div>

      <!-- 4. Report Views Tabs -->
      <div class="reports-tabs-bar ux-anim" style="--stagger:3;">
        <div class="reports-tabs">
          <button type="button" class="report-tab-btn ${activeReportTab === 'detailed' ? 'active' : ''}" data-tab="detailed" id="tabBtnDetailed">
            <span>Báo Cáo Chi Tiết</span>
            <span class="report-tab-count" id="badgeDetailedCount">0</span>
          </button>
          <button type="button" class="report-tab-btn ${activeReportTab === 'by-supplier' ? 'active' : ''}" data-tab="by-supplier" id="tabBtnBySupplier">
            <span>Tổng Hợp Theo Đối Tác</span>
            <span class="report-tab-count" id="badgeSupplierCount">0</span>
          </button>
          <button type="button" class="report-tab-btn ${activeReportTab === 'by-product' ? 'active' : ''}" data-tab="by-product" id="tabBtnByProduct">
            <span>Tổng Hợp Theo Mặt Hàng</span>
            <span class="report-tab-count" id="badgeProductCount">0</span>
          </button>
          <button type="button" class="report-tab-btn ${activeReportTab === 'by-partner-shipments' ? 'active' : ''}" data-tab="by-partner-shipments" id="tabBtnByPartnerShipments">
            <span>Số Lô Nhập/Xuất &amp; Giá Trị Theo Đối Tác</span>
            <span class="report-tab-count" id="badgePartnerShipmentsCount">0</span>
          </button>
        </div>

        <div class="reports-tab-meta" id="reportsResultMeta">
          Đang nạp dữ liệu báo cáo...
        </div>
      </div>

      <!-- 5. Main Report Table Card -->
      <div class="reports-table-card ux-anim" style="--stagger:4;">
        <div class="table-responsive" id="reportTableResponsive">
          <!-- Rendered dynamically -->
          <div style="padding: 40px; text-align: center; color: #64748b;">
            <div class="spinner"></div>
            <p style="margin-top: 10px;">Đang tải và tính toán số liệu báo cáo...</p>
          </div>
        </div>

        <!-- 6. Pagination Bar -->
        <div class="reports-pagination" id="reportsPaginationBar">
          <div class="pagination-info" id="paginationInfo">Hiển thị 0 dòng</div>
          <div class="page-size-selector">
            <label for="reportPageSize">Số dòng/trang:</label>
            <select id="reportPageSize">
              <option value="10">10 dòng</option>
              <option value="20" selected>20 dòng</option>
              <option value="50">50 dòng</option>
              <option value="100">100 dòng</option>
            </select>
          </div>
          <div class="pagination-nav" id="paginationNav">
            <!-- Dynamic buttons -->
          </div>
        </div>
      </div>
    </div>
  `;

  // Attach all event listeners and fetch data
  setupReportEvents();
  await loadReportData();
}

// ─── Data Fetching & Normalization ───────────────────────────────────────────
async function loadReportData() {
  try {
    // Parallel fetch: all history items, suppliers, customers, products, shipments, invoices & customs
    const [historyRes, suppRes, custRes, prodRes, shipRes, invRes, cdRes] = await Promise.allSettled([
      api.get(`/api/products/history`),
      api.get(`/api/suppliers?pageSize=200`),
      api.get(`/api/customers?pageSize=200`),
      api.get(`/api/products?pageSize=200`),
      api.get(`/api/shipments?pageSize=200`),
      api.get(`/api/invoices?pageSize=500`),
      api.get(`/api/customsDeclarations?pageSize=200`)
    ]);

    const valOf = (res) => (res.status === 'fulfilled' && res.value?.data ? (res.value.data.items || res.value.data || []) : []);

    allSuppliers = valOf(suppRes);
    allCustomers = valOf(custRes);
    allProducts = valOf(prodRes);
    allShipmentsRaw = valOf(shipRes);
    allInvoicesRaw = valOf(invRes);
    allCustomsRaw = valOf(cdRes);

    // 3. Process Shipments lookup
    const shipmentLookup = {};
    allShipmentsRaw.forEach(s => {
      shipmentLookup[s.id] = s;
      if (s.shipmentCode) shipmentLookup[s.shipmentCode] = s;
    });

    const invByShp = new Map();
    allInvoicesRaw.forEach(inv => {
      const sid = String(inv.shipmentId || '').toLowerCase();
      if (!sid) return;
      if (!invByShp.has(sid)) invByShp.set(sid, []);
      invByShp.get(sid).push(inv);
    });

    const cdByShp = new Map();
    allCustomsRaw.forEach(cd => {
      const sid = String(cd.shipmentId || '').toLowerCase();
      if (!sid) return;
      if (!cdByShp.has(sid)) cdByShp.set(sid, []);
      cdByShp.get(sid).push(cd);
    });

    // 4. Process History Line Items
    let items = [];
    if (historyRes.status === 'fulfilled' && historyRes.value && historyRes.value.data) {
      items = historyRes.value.data.items || [];
    }

    // Normalize each line item with rich metadata
    rawHistoryData = items.map((it, idx) => {
      const parentShipment = shipmentLookup[it.shipmentId] || shipmentLookup[it.shipmentCode] || {};
      const sidLower = String(it.shipmentId || parentShipment.id || '').toLowerCase();
      const extraInvs = (invByShp.get(sidLower) || []).filter(i => !['PackingList', 'SalesContract', 'BillOfLading'].includes(i.type));
      const extraCds = cdByShp.get(sidLower) || [];

      const invNum = it.invoiceNumber
        || (parentShipment.invoiceNumbers?.length ? parentShipment.invoiceNumbers.join(', ') : '')
        || extraInvs.map(i => i.invoiceNumber).filter(Boolean).join(', ');
      const declNum = it.declarationNumber
        || (parentShipment.declarationNumbers?.length ? parentShipment.declarationNumbers.join(', ') : '')
        || extraCds.map(c => c.declarationNumber).filter(Boolean).join(', ');

      const sType = it.shipmentType || parentShipment.type || 'Import';
      const suppName = it.partnerName
        || (sType === 'Export' ? parentShipment.customerName : parentShipment.supplierName)
        || (parentShipment.supplier ? parentShipment.supplier.companyName : '')
        || (parentShipment.customer ? parentShipment.customer.companyName : '')
        || 'Chưa định danh';
      const suppCountry = it.partnerCountry || (parentShipment.supplier ? parentShipment.supplier.country : '') || '';
      
      const curr = String(it.currency || parentShipment.currency || 'USD').toUpperCase().trim();
      const isVnd = curr === 'VND' || curr === 'VNĐ';
      const qty = Number(it.quantity || 0);
      const price = Number(it.unitPrice || 0);
      const totalAmt = Number(it.totalAmount || (qty * price) || 0);

      // Đô là đô, VNĐ là VNĐ — Tuyệt đối không tự ý nhân tỷ giá quy đổi!
      const totalUsd = isVnd ? null : totalAmt;
      const totalVnd = isVnd ? totalAmt : null;

      // Chuẩn hóa tên sản phẩm tiếng Việt nếu bị lỗi font ?
      let pName = it.productName || '';
      if (!pName || pName.includes('?')) {
        const foundProd = allProducts.find(p => p.id === it.productId || p.sku === it.sku);
        if (foundProd) pName = foundProd.name || foundProd.nameVi || 'Sợi dệt Polyester';
        else pName = (pName || 'Sợi dệt Polyester').replace(/S\?i/g, 'Sợi');
      }

      return {
        id: it.id || `item_${idx}_${it.shipmentId || ''}`,
        shipmentId: it.shipmentId || parentShipment.id,
        shipmentCode: it.shipmentCode || parentShipment.shipmentCode || 'N/A',
        shipmentType: sType,
        date: it.date ? it.date.slice(0, 10) : (parentShipment.createdAt ? parentShipment.createdAt.slice(0, 10) : ''),
        invoiceNumber: invNum,
        declarationNumber: declNum,
        partnerId: it.partnerId || (sType === 'Export' ? parentShipment.customerId : parentShipment.supplierId),
        partnerName: suppName,
        partnerCountry: suppCountry,
        productId: it.productId,
        sku: it.sku || '',
        productName: pName,
        unit: it.unit || 'kg',
        quantity: qty,
        currency: isVnd ? 'VNĐ' : 'USD',
        unitPrice: price,
        totalAmount: totalAmt,
        totalAmountUsd: totalUsd,
        totalAmountVnd: totalVnd,
        deliveryTerm: parentShipment.deliveryTerm || 'CIF',
        portOfLoading: parentShipment.portOfLoading || '',
        portOfDischarge: parentShipment.portOfDischarge || 'Cảng Cát Lái',
        status: STATUS_VI_MAP[it.status || parentShipment.status] || it.status || parentShipment.status || 'Hoàn tất',
        notes: (parentShipment.notes || it.notes || '').replace(/S\?i/g, 'Sợi')
      };
    });

    // Populate Product Multi-select Dropdown
    populateProductDropdown();

    // Populate Partner Multi-select Dropdown
    populateSupplierDropdown();

    // Perform initial filtering & render
    applyFiltersAndRender();
  } catch (err) {
    console.error('Error loading report data:', err);
    toast('Không thể nạp dữ liệu báo cáo. Vui lòng thử lại.', 'error');
  }
}

// ─── Dropdowns Setup ─────────────────────────────────────────────────────────
function populateProductDropdown() {
  const container = document.getElementById('productListContainer');
  if (!container) return;

  const productMap = new Map();
  allProducts.forEach(p => {
    if (p.id) productMap.set(String(p.id), { id: String(p.id), sku: p.sku || '', name: p.name || p.nameVi || '', origin: p.countryOfOrigin || '' });
  });
  rawHistoryData.forEach(r => {
    if (r.productId && !productMap.has(String(r.productId))) {
      productMap.set(String(r.productId), { id: String(r.productId), sku: r.sku || '', name: r.productName || '', origin: '' });
    }
  });

  const prodList = Array.from(productMap.values()).sort((a, b) => (a.sku || a.name).localeCompare(b.sku || b.name));
  if (prodList.length === 0) {
    container.innerHTML = `<div style="padding:10px; color:#94a3b8; font-size:12px; text-align:center;">Không có dữ liệu mặt hàng</div>`;
    return;
  }

  let html = '';
  prodList.forEach(p => {
    const checked = filterState.productIds.includes(p.id) || filterState.productId === p.id ? 'checked' : '';
    html += `
      <label class="supplier-item-label">
        <input type="checkbox" class="product-checkbox" value="${p.id}" ${checked}>
        <span class="supplier-item-name"><strong>${p.sku}</strong>${p.name ? ' - ' + p.name : ''}</span>
        ${p.origin ? `<span class="supplier-item-country">${p.origin}</span>` : ''}
      </label>
    `;
  });
  container.innerHTML = html;

  container.querySelectorAll('.product-checkbox').forEach(cb => {
    cb.addEventListener('change', () => {
      syncProductSelectionFromCheckboxes();
      applyFiltersAndRender();
    });
  });

  updateProductTriggerUI();
}

function syncProductSelectionFromCheckboxes() {
  const checkboxes = document.querySelectorAll('#productListContainer .product-checkbox:checked');
  filterState.productIds = Array.from(checkboxes).map(cb => cb.value);
  filterState.productId = filterState.productIds.length === 1 ? filterState.productIds[0] : '';
  updateProductTriggerUI();
}

function updateProductTriggerUI() {
  const triggerText = document.getElementById('productTriggerText');
  const badgeContainer = document.getElementById('productTriggerBadgeContainer');
  if (!triggerText) return;

  const count = filterState.productIds.length;
  if (count === 0) {
    triggerText.textContent = 'Tất cả mặt hàng';
    if (badgeContainer) badgeContainer.innerHTML = '';
  } else if (count === 1) {
    const found = allProducts.find(p => String(p.id) === String(filterState.productIds[0]));
    triggerText.textContent = found ? `${found.sku} - ${found.name}` : '1 mặt hàng';
    if (badgeContainer) badgeContainer.innerHTML = `<span class="supplier-trigger-badge">1</span>`;
  } else {
    triggerText.textContent = `Đã chọn ${count} mặt hàng`;
    if (badgeContainer) badgeContainer.innerHTML = `<span class="supplier-trigger-badge">${count}</span>`;
  }
}

function populateSupplierDropdown() {
  const container = document.getElementById('supplierListContainer');
  if (!container) return;

  // Distinct partners from suppliers, customers & history items based on shipmentTypeMode
  const supplierMap = new Map();
  if (shipmentTypeMode !== 'Export') {
    allSuppliers.forEach(s => {
      supplierMap.set(s.id, { id: s.id, name: s.companyName, country: s.country || '', role: 'NCC' });
    });
  }
  if (shipmentTypeMode !== 'Import') {
    allCustomers.forEach(c => {
      supplierMap.set(c.id, { id: c.id, name: c.companyName, country: c.country || '', role: 'KH' });
    });
  }
  rawHistoryData.forEach(r => {
    if (shipmentTypeMode !== 'All' && (r.shipmentType || '').toLowerCase() !== shipmentTypeMode.toLowerCase()) return;
    if (r.partnerId && !supplierMap.has(r.partnerId)) {
      supplierMap.set(r.partnerId, { id: r.partnerId, name: r.partnerName, country: r.partnerCountry || '', role: r.shipmentType === 'Export' ? 'KH' : 'NCC' });
    } else if (r.partnerName && !Array.from(supplierMap.values()).some(x => x.name === r.partnerName)) {
      supplierMap.set(r.partnerName, { id: r.partnerName, name: r.partnerName, country: r.partnerCountry || '', role: r.shipmentType === 'Export' ? 'KH' : 'NCC' });
    }
  });

  const suppList = Array.from(supplierMap.values()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  if (suppList.length === 0) {
    container.innerHTML = `<div style="padding:10px; color:#94a3b8; font-size:12px; text-align:center;">Không có dữ liệu đối tác</div>`;
    return;
  }

  let html = '';
  suppList.forEach(s => {
    const checked = filterState.supplierIds.includes(s.id) || filterState.supplierIds.includes(s.name) ? 'checked' : '';
    html += `
      <label class="supplier-item-label" data-id="${s.id}" data-name="${s.name}">
        <input type="checkbox" class="supplier-checkbox" value="${s.id}" ${checked}>
        <span class="supplier-item-name">${s.name}</span>
        <span class="supplier-item-country">${s.role}${s.country ? ' · ' + s.country : ''}</span>
      </label>
    `;
  });
  container.innerHTML = html;

  // Add click handlers on checkboxes
  container.querySelectorAll('.supplier-checkbox').forEach(cb => {
    cb.addEventListener('change', () => {
      syncSupplierSelectionFromCheckboxes();
      applyFiltersAndRender();
    });
  });

  updateSupplierTriggerUI();
}

function syncSupplierSelectionFromCheckboxes() {
  const checkboxes = document.querySelectorAll('#supplierListContainer .supplier-checkbox:checked');
  filterState.supplierIds = Array.from(checkboxes).map(cb => cb.value);
  updateSupplierTriggerUI();
}

function updateSupplierTriggerUI() {
  const triggerText = document.getElementById('supplierTriggerText');
  const countLabel = document.getElementById('supplierCountLabel');
  const badgeContainer = document.getElementById('supplierTriggerBadgeContainer');
  if (!triggerText) return;

  const count = filterState.supplierIds.length;
  if (count === 0) {
    triggerText.textContent = shipmentTypeMode === 'Export' ? 'Tất cả khách hàng' : (shipmentTypeMode === 'Import' ? 'Tất cả nhà cung cấp' : 'Tất cả NCC / Khách hàng');
    if (countLabel) countLabel.textContent = 'Tất cả';
    if (badgeContainer) badgeContainer.innerHTML = '';
  } else if (count === 1) {
    const found = allSuppliers.find(s => s.id === filterState.supplierIds[0])
      || allCustomers.find(c => c.id === filterState.supplierIds[0])
      || { companyName: filterState.supplierIds[0] };
    triggerText.textContent = found.companyName || found.name || '1 đối tác';
    if (countLabel) countLabel.textContent = '1 đối tác';
    if (badgeContainer) badgeContainer.innerHTML = `<span class="supplier-trigger-badge">1</span>`;
  } else {
    triggerText.textContent = `Đã chọn ${count} đối tác`;
    if (countLabel) countLabel.textContent = `${count} ĐT`;
    if (badgeContainer) badgeContainer.innerHTML = `<span class="supplier-trigger-badge">${count}</span>`;
  }
}

// ─── Filter Processing Engine ────────────────────────────────────────────────
function getFilteredData() {
  let list = [...rawHistoryData];

  // 1. Type mode (Import / Export)
  if (shipmentTypeMode && shipmentTypeMode !== 'All') {
    list = list.filter(item => (item.shipmentType || '').toLowerCase() === shipmentTypeMode.toLowerCase());
  }

  // 2. Keyword Filter (matches DTy, sku, name, shipment, invoice, declaration, partner, exact kg/money)
  if (filterState.keyword && filterState.keyword.trim() !== '') {
    const q = filterState.keyword.trim().toLowerCase();
    const numericQ = Number(q.replace(/[$,\s]/g, ''));
    const isNumQ = !Number.isNaN(numericQ) && /^[0-9.,$\s]+$/.test(q);
    list = list.filter(item => {
      const textMatch = (
        (item.sku && item.sku.toLowerCase().includes(q)) ||
        (item.productName && item.productName.toLowerCase().includes(q)) ||
        (item.shipmentCode && item.shipmentCode.toLowerCase().includes(q)) ||
        (item.partnerName && item.partnerName.toLowerCase().includes(q)) ||
        (item.invoiceNumber && item.invoiceNumber.toLowerCase().includes(q)) ||
        (item.declarationNumber && item.declarationNumber.toLowerCase().includes(q)) ||
        (item.notes && item.notes.toLowerCase().includes(q)) ||
        (item.portOfDischarge && item.portOfDischarge.toLowerCase().includes(q)) ||
        (item.portOfLoading && item.portOfLoading.toLowerCase().includes(q))
      );
      if (textMatch) return true;
      if (isNumQ) {
        const tol = Math.max(0.05, Math.abs(numericQ) * 0.005);
        return Math.abs(Number(item.quantity || 0) - numericQ) <= tol
          || Math.abs(Number(item.totalAmount || 0) - numericQ) <= tol;
      }
      return false;
    });
  }

  // 3. Multi-Select Partner Filter
  if (filterState.supplierIds && filterState.supplierIds.length > 0) {
    const allowed = new Set(filterState.supplierIds.map(x => String(x).toLowerCase()));
    const allowedNames = new Set(
      [...allSuppliers, ...allCustomers]
        .filter(p => allowed.has(String(p.id).toLowerCase()))
        .map(p => String(p.companyName || '').toLowerCase())
    );
    list = list.filter(item => {
      const pid = String(item.partnerId || '').toLowerCase();
      const pname = String(item.partnerName || '').toLowerCase();
      return allowed.has(pid) || allowed.has(pname) || allowedNames.has(pname);
    });
  }

  // 4. Multi-Select Product Filter
  const activeProdIds = (filterState.productIds && filterState.productIds.length > 0)
    ? filterState.productIds
    : (filterState.productId ? [filterState.productId] : []);
  if (activeProdIds.length > 0) {
    const prodSet = new Set(activeProdIds.map(x => String(x).toLowerCase()));
    list = list.filter(item => prodSet.has(String(item.productId || '').toLowerCase()) || prodSet.has(String(item.sku || '').toLowerCase()));
  }

  // 5. Date Range Filter
  if (filterState.dateFrom) {
    list = list.filter(item => item.date >= filterState.dateFrom);
  }
  if (filterState.dateTo) {
    list = list.filter(item => item.date <= filterState.dateTo);
  }

  // 6. Quantity Range Filter
  if (filterState.minQuantity !== null && filterState.minQuantity !== undefined && filterState.minQuantity !== '') {
    const min = Number(filterState.minQuantity);
    list = list.filter(item => item.quantity >= min);
  }
  if (filterState.maxQuantity !== null && filterState.maxQuantity !== undefined && filterState.maxQuantity !== '') {
    const max = Number(filterState.maxQuantity);
    list = list.filter(item => item.quantity <= max);
  }

  // 7. Amount Range Filter
  if (filterState.minAmount !== null && filterState.minAmount !== undefined && filterState.minAmount !== '') {
    const min = Number(filterState.minAmount);
    list = list.filter(item => item.totalAmount >= min);
  }
  if (filterState.maxAmount !== null && filterState.maxAmount !== undefined && filterState.maxAmount !== '') {
    const max = Number(filterState.maxAmount);
    list = list.filter(item => item.totalAmount <= max);
  }

  // 8. Sorting
  if (sortState.column) {
    const col = sortState.column;
    const dir = sortState.direction === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      let va = a[col];
      let vb = b[col];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === 'number' && typeof vb === 'number') {
        return (va - vb) * dir;
      }
      return String(va).localeCompare(String(vb)) * dir;
    });
  }

  return list;
}

// ─── Render Engine ───────────────────────────────────────────────────────────
function applyFiltersAndRender() {
  const filtered = getFilteredData();

  // 1. Update KPI Summary Cards
  updateKpiCards(filtered);

  // 2. Update Active Badges
  renderActiveBadges();

  // 3. Update Tab Badges Count
  updateTabCounts(filtered);

  // 4. Update Advanced Filter Active Dot Indicator
  updateAdvFilterBadge();

  // 4. Render Table according to active view
  if (activeReportTab === 'detailed') {
    renderDetailedTable(filtered);
  } else if (activeReportTab === 'by-supplier') {
    renderSupplierSummaryTable(filtered);
  } else if (activeReportTab === 'by-product') {
    renderProductSummaryTable(filtered);
  } else if (activeReportTab === 'by-partner-shipments') {
    renderPartnerShipmentsSummaryTable();
  }

  // 5. Update Pagination Bar
  updatePagination(filtered);
}

// ─── KPI Update ──────────────────────────────────────────────────────────────
function updateKpiCards(data) {
  const totalQty = data.reduce((sum, it) => sum + (it.quantity || 0), 0);

  // Giao dịch USD
  const usdItems = data.filter(it => it.currency === 'USD');
  const totalValUsd = usdItems.reduce((sum, it) => sum + (it.totalAmount || 0), 0);
  const usdQty = usdItems.reduce((sum, it) => sum + (it.quantity || 0), 0);
  const avgUsdPrice = usdQty > 0 ? (totalValUsd / usdQty) : 0;

  // Giao dịch VNĐ (nội địa / tiền đồng) — Không tự ý quy đổi tỷ giá
  const vndItems = data.filter(it => it.currency !== 'USD');
  const totalValVnd = vndItems.reduce((sum, it) => sum + (it.totalAmount || 0), 0);

  const distinctShipments = new Set(data.map(it => it.shipmentCode || it.shipmentId)).size;
  const distinctSuppliers = new Set(data.map(it => it.partnerName)).size;
  const distinctProducts = new Set(data.map(it => it.sku || it.productName)).size;

  const elQty = document.getElementById('kpiTotalQuantity');
  const elQtySub = document.getElementById('kpiQuantitySub');
  const elUsd = document.getElementById('kpiTotalValueUsd');
  const elAvg = document.getElementById('kpiAvgUnitPrice');
  const elVnd = document.getElementById('kpiTotalValueVnd');
  const elVndSub = document.getElementById('kpiExchangeRateNote');
  const elShip = document.getElementById('kpiTotalShipments');
  const elPart = document.getElementById('kpiPartnersCount');

  const elQtyLabel = document.getElementById('kpiQtyLabel');
  if (elQtyLabel) {
    elQtyLabel.textContent = shipmentTypeMode === 'Export'
      ? 'Tổng Sản Lượng Xuất'
      : (shipmentTypeMode === 'Import' ? 'Tổng Sản Lượng Nhập' : 'Tổng Sản Lượng XNK');
  }

  if (elQty) elQty.textContent = `${totalQty.toLocaleString('vi-VN')} kg`;
  if (elQtySub) elQtySub.textContent = `≈ ${(totalQty / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tấn hàng`;
  
  if (elUsd) elUsd.textContent = `$${totalValUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (elAvg) elAvg.textContent = `${usdItems.length} dòng USD • ĐTB: $${avgUsdPrice.toFixed(2)}/kg`;

  if (elVnd) elVnd.textContent = `${Math.round(totalValVnd).toLocaleString('vi-VN')} ₫`;
  if (elVndSub) {
    elVndSub.textContent = vndItems.length > 0
      ? `${vndItems.length} dòng VNĐ (hàng nội địa / tiền đồng)`
      : `0 dòng hàng VNĐ`;
  }

  if (elShip) elShip.textContent = `${distinctShipments} lô hàng (${data.length} dòng)`;
  if (elPart) elPart.textContent = `${distinctSuppliers} ${shipmentTypeMode === 'Import' ? 'NCC' : (shipmentTypeMode === 'Export' ? 'khách hàng' : 'đối tác')} • ${distinctProducts} mã hàng`;
}

// ─── Tab Counts ──────────────────────────────────────────────────────────────
function updateTabCounts(filtered) {
  const badgeDetailed = document.getElementById('badgeDetailedCount');
  const badgeSupplier = document.getElementById('badgeSupplierCount');
  const badgeProduct = document.getElementById('badgeProductCount');
  const badgePartnerShipments = document.getElementById('badgePartnerShipmentsCount');
  const metaResult = document.getElementById('reportsResultMeta');

  if (badgeDetailed) badgeDetailed.textContent = filtered.length;

  const supplierGroups = groupDataBySupplier(filtered);
  if (badgeSupplier) badgeSupplier.textContent = supplierGroups.length;

  const productGroups = groupDataByProduct(filtered);
  if (badgeProduct) badgeProduct.textContent = productGroups.length;

  const partnerShpGroups = getPartnerShipmentsGroups();
  if (badgePartnerShipments) badgePartnerShipments.textContent = partnerShpGroups.length;

  if (metaResult) {
    metaResult.innerHTML = `Tìm thấy <b>${filtered.length}</b> dòng hàng • <b>${partnerShpGroups.reduce((s, g) => s + g.totalShipments, 0)}</b> lô hàng phù hợp`;
  }
}

function updateAdvFilterBadge() {
  const dot = document.getElementById('advFilterBadge');
  if (!dot) return;
  const isAdvActive = Boolean(
    (filterState.datePreset === 'custom' && (filterState.dateFrom || filterState.dateTo)) ||
    filterState.minQuantity || filterState.maxQuantity ||
    filterState.minAmount || filterState.maxAmount
  );
  dot.style.display = isAdvActive ? 'inline-block' : 'none';
}

// ─── Active Badges Strip ─────────────────────────────────────────────────────
function renderActiveBadges() {
  const strip = document.getElementById('filterBadgesStrip');
  if (!strip) return;

  const badges = [];

  if (filterState.keyword) {
    badges.push({
      label: `Từ khóa: "${filterState.keyword}"`,
      clear: () => {
        filterState.keyword = '';
        const inp = document.getElementById('reportSearchInput');
        if (inp) inp.value = '';
      }
    });
  }

  if (filterState.supplierIds.length > 0) {
    filterState.supplierIds.forEach(sId => {
      const found = allSuppliers.find(s => s.id === sId) || { companyName: sId };
      const name = found.companyName || found.name || sId;
      badges.push({
        label: `NCC: ${name}`,
        clear: () => {
          filterState.supplierIds = filterState.supplierIds.filter(id => id !== sId);
          // uncheck in dropdown
          const cb = document.querySelector(`#supplierListContainer .supplier-checkbox[value="${sId}"]`);
          if (cb) cb.checked = false;
          updateSupplierTriggerUI();
        }
      });
    });
  }

  const activeProdIds = (filterState.productIds && filterState.productIds.length > 0)
    ? filterState.productIds
    : (filterState.productId ? [filterState.productId] : []);
  activeProdIds.forEach(pid => {
    const p = allProducts.find(x => String(x.id) === String(pid));
    badges.push({
      label: `Mặt hàng: ${p ? p.sku : pid}`,
      clear: () => {
        filterState.productIds = filterState.productIds.filter(x => String(x) !== String(pid));
        filterState.productId = filterState.productIds.length === 1 ? filterState.productIds[0] : '';
        const cb = document.querySelector(`#productListContainer .product-checkbox[value="${pid}"]`);
        if (cb) cb.checked = false;
        updateProductTriggerUI();
      }
    });
  });

  if (filterState.dateFrom || filterState.dateTo) {
    badges.push({
      label: `Ngày: ${filterState.dateFrom || '...'} → ${filterState.dateTo || '...'}`,
      clear: () => {
        filterState.dateFrom = '';
        filterState.dateTo = '';
        filterState.monthPicker = '';
        filterState.datePreset = 'all';
        const p = document.getElementById('reportDatePreset');
        const mp = document.getElementById('reportMonthPicker');
        const df = document.getElementById('reportDateFrom');
        const dt = document.getElementById('reportDateTo');
        if (p) p.value = 'all';
        if (mp) mp.value = '';
        if (df) df.value = '';
        if (dt) dt.value = '';
      }
    });
  }

  if (filterState.minQuantity || filterState.maxQuantity) {
    badges.push({
      label: `SL: ${filterState.minQuantity || 0} - ${filterState.maxQuantity || '∞'} kg`,
      clear: () => {
        filterState.minQuantity = null;
        filterState.maxQuantity = null;
        const mi = document.getElementById('reportMinQty');
        const ma = document.getElementById('reportMaxQty');
        if (mi) mi.value = '';
        if (ma) ma.value = '';
      }
    });
  }

  if (filterState.minAmount || filterState.maxAmount) {
    badges.push({
      label: `Tiền: $${filterState.minAmount || 0} - $${filterState.maxAmount || '∞'}`,
      clear: () => {
        filterState.minAmount = null;
        filterState.maxAmount = null;
        const mi = document.getElementById('reportMinAmount');
        const ma = document.getElementById('reportMaxAmount');
        if (mi) mi.value = '';
        if (ma) ma.value = '';
      }
    });
  }

  if (badges.length === 0) {
    strip.style.display = 'none';
    strip.innerHTML = '';
    return;
  }

  strip.style.display = 'flex';
  let html = `<span style="font-weight:600; color:#475569;">Đang lọc theo:</span>`;
  badges.forEach((b, idx) => {
    html += `
      <span class="filter-badge-item" data-badge-index="${idx}">
        <span>${b.label}</span>
        <span class="badge-close" title="Xóa điều kiện này">&times;</span>
      </span>
    `;
  });

  html += `
    <button class="btn btn-secondary btn-sm" id="btnStripResetAll" style="padding:1px 8px; font-size:11.5px; border-radius:4px; margin-left:4px;">
      ✕ Xóa tất cả lọc
    </button>
  `;
  strip.innerHTML = html;

  // Add click handlers
  strip.querySelectorAll('.filter-badge-item').forEach((itemEl, idx) => {
    itemEl.querySelector('.badge-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      badges[idx].clear();
      applyFiltersAndRender();
    });
  });

  strip.querySelector('#btnStripResetAll')?.addEventListener('click', () => {
    resetAllFilters();
  });
}

// ─── Table 1: Detailed Line Items ───────────────────────────────────────────
function renderDetailedTable(data) {
  const container = document.getElementById('reportTableResponsive');
  if (!container) return;

  if (data.length === 0) {
    container.innerHTML = `
      <div style="padding: 60px 20px; text-align: center; color: #64748b;">
        <div style="font-size: 36px; margin-bottom: 10px;">🔍</div>
        <h3 style="font-size: 16px; font-weight: 700; color: #1e293b; margin-bottom: 6px;">Không tìm thấy dữ liệu phù hợp</h3>
        <p style="font-size: 13px; max-width: 440px; margin: 0 auto 16px auto;">
          Không có giao dịch nào thỏa mãn bộ điều kiện lọc hiện tại. Thử nới lỏng từ khóa hoặc nhấn "Đặt lại" để xem toàn bộ.
        </p>
        <button class="btn btn-primary" onclick="window.xnkResetReportFilters()" style="margin: 0 auto;">
          ${ICONS.reset} Đặt lại điều kiện lọc
        </button>
      </div>
    `;
    return;
  }

  // Calculate paginated slice
  const startIdx = (paginationState.page - 1) * paginationState.pageSize;
  const pagedItems = data.slice(startIdx, startIdx + paginationState.pageSize);

  // Compute Total Summary Row
  const totalQty = data.reduce((s, x) => s + (x.quantity || 0), 0);
  const usdItems = data.filter(x => x.currency === 'USD');
  const totalUsd = usdItems.reduce((s, x) => s + (x.totalAmount || 0), 0);
  const vndItems = data.filter(x => x.currency !== 'USD');
  const totalVnd = vndItems.reduce((s, x) => s + (x.totalAmount || 0), 0);

  const visibleCols = activeColumns.filter(c => c.visible);

  let html = `
    <table class="misa-report-table" id="detailedReportTable">
      <thead>
        <tr>
          <th style="width: 40px; text-align: center;">STT</th>
  `;

  visibleCols.forEach(col => {
    const isSorted = sortState.column === col.id;
    const sortIcon = isSorted ? (sortState.direction === 'asc' ? ' ↑' : ' ↓') : '';
    const alignCls = col.align === 'right' ? 'align-right' : (col.align === 'center' ? 'align-center' : '');
    html += `
      <th class="${col.sortable ? 'sortable' : ''} ${alignCls}" data-col="${col.id}">
        ${col.label}${sortIcon}
      </th>
    `;
  });

  html += `
        </tr>
      </thead>
      <tbody>
  `;

  pagedItems.forEach((item, idx) => {
    const rowNum = startIdx + idx + 1;
    html += `<tr>`;
    html += `<td style="text-align:center; color:#94a3b8; font-weight:600;">${rowNum}</td>`;

    visibleCols.forEach(col => {
      html += renderDetailedCell(col.id, item);
    });

    html += `</tr>`;
  });

  html += `
      </tbody>
      <tfoot>
        <tr>
          <td colspan="2" style="text-align:left; font-weight:800; text-transform:uppercase; color:#0266b3;">
            TỔNG CỘNG TOÀN KỲ (${data.length} DÒNG)
          </td>
  `;

  // Render footers matching column alignment
  visibleCols.slice(1).forEach(col => {
    if (col.id === 'quantity') {
      html += `<td class="align-right num-val qty" style="font-weight:800; color:#0266b3;">${totalQty.toLocaleString('vi-VN')} kg</td>`;
    } else if (col.id === 'currency' || col.id === 'unitPrice') {
      html += `<td class="align-center" style="color:#94a3b8; font-weight:700;">-</td>`;
    } else if (col.id === 'totalAmountUsd') {
      html += `<td class="align-right num-val money-usd" style="font-size:13px; font-weight:800;">$${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>`;
    } else if (col.id === 'totalAmountVnd') {
      html += `<td class="align-right num-val money-vnd" style="font-size:13px; font-weight:800;">${Math.round(totalVnd).toLocaleString('vi-VN')} ₫</td>`;
    } else {
      html += `<td></td>`;
    }
  });

  html += `
        </tr>
      </tfoot>
    </table>
  `;

  container.innerHTML = html;

  // Add click handlers on sortable headers
  container.querySelectorAll('thead th.sortable').forEach(th => {
    th.addEventListener('click', () => {
      const colId = th.getAttribute('data-col');
      if (sortState.column === colId) {
        sortState.direction = sortState.direction === 'asc' ? 'desc' : 'asc';
      } else {
        sortState.column = colId;
        sortState.direction = 'asc';
      }
      applyFiltersAndRender();
    });
  });
}

function renderDetailedCell(colId, item) {
  switch (colId) {
    case 'date':
      return `<td><span style="font-weight:600; color:#334155;">${item.date || '-'}</span></td>`;
    case 'shipmentCode':
      return `
        <td>
          <a href="/shipments?id=${item.shipmentId}" class="badge-code" onclick="event.preventDefault(); window.appNavigateTo('shipment-detail', '${item.shipmentId}')" title="Xem chứng từ lô hàng">
            📦 ${item.shipmentCode}
          </a>
        </td>
      `;
    case 'invoiceNumber':
      return `<td><span style="font-family:monospace; font-weight:600; color:#0266b3;">${item.invoiceNumber || '-'}</span></td>`;
    case 'declarationNumber':
      return `<td><span style="font-family:monospace; font-weight:600; color:#b45309;">${item.declarationNumber || '-'}</span></td>`;
    case 'partnerName':
      return `
        <td>
          <div style="font-weight:600; color:#0f172a;">${item.partnerName || '-'}</div>
          ${item.partnerCountry ? `<div style="font-size:11px; color:#64748b;">${item.partnerCountry}</div>` : ''}
        </td>
      `;
    case 'partnerCountry':
      return `<td><span class="badge-status status-draft">${item.partnerCountry || '-'}</span></td>`;
    case 'sku':
      return `<td><span class="badge-code" style="color:#0266b3; background:#eff6ff;">${item.sku || '-'}</span></td>`;
    case 'productName':
      return `<td><span style="font-weight:600; color:#1e293b;">${item.productName || '-'}</span></td>`;
    case 'unit':
      return `<td class="align-center"><span style="color:#64748b;">${item.unit || 'kg'}</span></td>`;
    case 'quantity':
      return `<td class="align-right num-val qty">${(item.quantity || 0).toLocaleString('vi-VN')}</td>`;
    case 'currency':
      return `<td class="align-center"><span class="badge-status ${item.currency === 'USD' ? 'status-usd' : 'status-vnd'}">${item.currency}</span></td>`;
    case 'unitPrice':
      if (item.currency === 'USD') {
        return `<td class="align-right num-val">$${(item.unitPrice || 0).toFixed(2)}</td>`;
      } else {
        return `<td class="align-right num-val">${(item.unitPrice || 0).toLocaleString('vi-VN')} ₫</td>`;
      }
    case 'totalAmountUsd':
      if (item.currency === 'USD' && item.totalAmountUsd !== null) {
        return `<td class="align-right num-val money-usd">$${item.totalAmountUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>`;
      } else {
        return `<td class="align-right num-val" style="color:#cbd5e1;">-</td>`;
      }
    case 'totalAmountVnd':
      if (item.currency !== 'USD' && item.totalAmountVnd !== null) {
        return `<td class="align-right num-val money-vnd">${Math.round(item.totalAmountVnd).toLocaleString('vi-VN')} ₫</td>`;
      } else {
        return `<td class="align-right num-val" style="color:#cbd5e1;">-</td>`;
      }
    case 'deliveryTerm':
      return `<td class="align-center"><span class="badge-status status-draft">${item.deliveryTerm || 'CIF'}</span></td>`;
    case 'portOfDischarge':
      return `<td><span style="font-size:12px; color:#475569;">${item.portOfDischarge || '-'}</span></td>`;
    case 'status':
      return `<td class="align-center"><span class="badge-status status-completed">${item.status || 'Hoàn tất'}</span></td>`;
    case 'notes':
      return `<td><span style="font-size:11.5px; color:#64748b;">${item.notes || '-'}</span></td>`;
    default:
      return `<td>${item[colId] || '-'}</td>`;
  }
}

// ─── Table 2: Summary By Supplier (With Drilldown) ───────────────────────────
function groupDataBySupplier(data) {
  const groups = new Map();

  data.forEach(item => {
    const key = item.partnerName || 'Chưa định danh';
    if (!groups.has(key)) {
      groups.set(key, {
        supplierName: key,
        country: item.partnerCountry || '',
        shipments: new Set(),
        itemsCount: 0,
        totalQuantity: 0,
        totalAmountUsd: 0,
        totalAmountVnd: 0,
        productsMap: new Map() // sku_curr -> { sku, name, unit, currency, quantity, totalAmount, count, latestDate }
      });
    }

    const g = groups.get(key);
    g.shipments.add(item.shipmentCode || item.shipmentId);
    g.itemsCount += 1;
    g.totalQuantity += (item.quantity || 0);

    if (item.currency === 'USD') {
      g.totalAmountUsd += (item.totalAmount || 0);
    } else {
      g.totalAmountVnd += (item.totalAmount || 0);
    }

    // Track product details inside supplier
    const pKey = `${item.sku || item.productName}_${item.currency}`;
    if (!g.productsMap.has(pKey)) {
      g.productsMap.set(pKey, {
        sku: item.sku || '',
        productName: item.productName || '',
        unit: item.unit || 'kg',
        currency: item.currency,
        quantity: 0,
        totalAmount: 0,
        count: 0,
        latestDate: item.date || ''
      });
    }
    const p = g.productsMap.get(pKey);
    p.quantity += (item.quantity || 0);
    p.totalAmount += (item.totalAmount || 0);
    p.count += 1;
    if (item.date && item.date > p.latestDate) p.latestDate = item.date;
  });

  return Array.from(groups.values());
}

function renderSupplierSummaryTable(data) {
  const container = document.getElementById('reportTableResponsive');
  if (!container) return;

  const groups = groupDataBySupplier(data);

  if (groups.length === 0) {
    container.innerHTML = `<div style="padding:40px; text-align:center; color:#64748b;">Không có dữ liệu nhà cung cấp thỏa mãn bộ lọc.</div>`;
    return;
  }

  // Sort groups by totalAmountUsd + totalAmountVnd
  groups.sort((a, b) => (b.totalAmountUsd + b.totalAmountVnd) - (a.totalAmountUsd + a.totalAmountVnd));

  const grandTotalQty = groups.reduce((s, g) => s + g.totalQuantity, 0);
  const grandTotalUsd = groups.reduce((s, g) => s + g.totalAmountUsd, 0);
  const grandTotalVnd = groups.reduce((s, g) => s + g.totalAmountVnd, 0);

  let html = `
    <table class="misa-report-table" id="supplierSummaryTable">
      <thead>
        <tr>
          <th style="width: 44px; text-align: center;"></th>
          <th style="width: 40px; text-align: center;">STT</th>
          <th>Tên Nhà Cung Cấp</th>
          <th>Quốc Gia</th>
          <th class="align-center">Số Lô Hàng</th>
          <th class="align-center">Số Mặt Hàng</th>
          <th class="align-right">Tổng Sản Lượng (kg)</th>
          <th class="align-right">Kim Ngạch ($ USD)</th>
          <th class="align-right">Tổng Tiền (VNĐ)</th>
          <th class="align-right">Tỷ Trọng (%)</th>
        </tr>
      </thead>
      <tbody>
  `;

  groups.forEach((g, idx) => {
    const rowNum = idx + 1;
    const sharePct = grandTotalUsd > 0 && g.totalAmountUsd > 0
      ? ((g.totalAmountUsd / grandTotalUsd) * 100).toFixed(1)
      : (grandTotalVnd > 0 && g.totalAmountVnd > 0 ? ((g.totalAmountVnd / grandTotalVnd) * 100).toFixed(1) : '0.0');
    const isExpanded = expandedGroupKeys.has(`supp_${g.supplierName}`);

    html += `
      <tr class="group-parent-row" data-group-key="supp_${g.supplierName}">
        <td style="text-align: center;">
          <span class="expand-chevron ${isExpanded ? 'rotated' : ''}">${ICONS.chevronRight}</span>
        </td>
        <td style="text-align: center; color: #94a3b8; font-weight: 600;">${rowNum}</td>
        <td>
          <span style="font-weight: 700; color: #0266b3; font-size: 13px;">${g.supplierName}</span>
        </td>
        <td><span class="badge-status status-draft">${g.country || 'Quốc tế'}</span></td>
        <td class="align-center"><span class="badge-code">${g.shipments.size} lô</span></td>
        <td class="align-center"><span style="font-weight:600;">${g.productsMap.size} loại</span></td>
        <td class="align-right num-val qty" style="font-weight:700;">${g.totalQuantity.toLocaleString('vi-VN')} kg</td>
        <td class="align-right num-val money-usd" style="font-weight:700;">${g.totalAmountUsd > 0 ? '$' + g.totalAmountUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '<span style="color:#cbd5e1;">-</span>'}</td>
        <td class="align-right num-val money-vnd" style="font-weight:700;">${g.totalAmountVnd > 0 ? Math.round(g.totalAmountVnd).toLocaleString('vi-VN') + ' ₫' : '<span style="color:#cbd5e1;">-</span>'}</td>
        <td class="align-right num-val" style="font-weight:700; color:#0266b3;">${sharePct}%</td>
      </tr>
      
      <!-- Nested Detailed Products Accordion Row -->
      <tr class="nested-detail-row" id="nested_supp_${encodeURIComponent(g.supplierName)}" style="display: ${isExpanded ? 'table-row' : 'none'};">
        <td colspan="10">
          <div class="ux-nested-wrap">
            <div class="ux-nested-title">
              <span>Chi tiết các mặt hàng giao dịch với <strong style="color:var(--ux-blue);">${g.supplierName}</strong> trong kỳ</span>
              <span style="color:var(--ux-muted); font-weight:500;">${g.productsMap.size} mặt hàng</span>
            </div>
            <table class="nested-table">
              <thead>
                <tr>
                  <th style="width: 30px; text-align: center;">#</th>
                  <th>Mã SKU</th>
                  <th>Tên Mặt Hàng / Quy Cách</th>
                  <th style="text-align: center;">Loại Tiền</th>
                  <th style="text-align: right;">Sản Lượng (kg)</th>
                  <th style="text-align: right;">Đơn Giá TB</th>
                  <th style="text-align: right;">Thành Tiền</th>
                  <th style="text-align: center;">Số Lần Nhập</th>
                  <th style="text-align: center;">Ngày Nhập Gần Nhất</th>
                </tr>
              </thead>
              <tbody>
    `;

    const pList = Array.from(g.productsMap.values()).sort((a, b) => b.totalAmount - a.totalAmount);
    pList.forEach((p, pIdx) => {
      const pAvg = p.quantity > 0 ? (p.totalAmount / p.quantity) : 0;
      const isUsd = p.currency === 'USD';
      html += `
        <tr>
          <td style="text-align: center; color: #94a3b8;">${pIdx + 1}</td>
          <td><span class="badge-code" style="color:#0266b3;">${p.sku || '-'}</span></td>
          <td style="font-weight: 600; color: #1e293b;">${p.productName}</td>
          <td style="text-align: center;"><span class="badge-status ${isUsd ? 'status-usd' : 'status-vnd'}">${p.currency}</span></td>
          <td style="text-align: right; font-weight: 700;" class="num-val">${p.quantity.toLocaleString('vi-VN')} kg</td>
          <td style="text-align: right;" class="num-val">${isUsd ? '$' + pAvg.toFixed(2) : Math.round(pAvg).toLocaleString('vi-VN') + ' ₫'}</td>
          <td style="text-align: right; font-weight: 700;" class="num-val ${isUsd ? 'money-usd' : 'money-vnd'}">${isUsd ? '$' + p.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(p.totalAmount).toLocaleString('vi-VN') + ' ₫'}</td>
          <td style="text-align: center;"><span class="badge-status status-draft">${p.count} lần</span></td>
          <td style="text-align: center; color: #64748b;">${p.latestDate || '-'}</td>
        </tr>
      `;
    });

    html += `
              </tbody>
            </table>
          </div>
        </td>
      </tr>
    `;
  });

  html += `
      </tbody>
      <tfoot>
        <tr>
          <td colspan="4" style="font-weight:800; color:#0266b3;">TỔNG CỘNG TOÀN BỘ NHÀ CUNG CẤP</td>
          <td class="align-center" style="font-weight:800;">-</td>
          <td class="align-center" style="font-weight:800;">-</td>
          <td class="align-right num-val qty" style="font-weight:800;">${grandTotalQty.toLocaleString('vi-VN')} kg</td>
          <td class="align-right num-val money-usd" style="font-size:13px; font-weight:800;">$${grandTotalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          <td class="align-right num-val money-vnd" style="font-size:13px; font-weight:800;">${Math.round(grandTotalVnd).toLocaleString('vi-VN')} ₫</td>
          <td class="align-right num-val" style="font-weight:800; color:#0266b3;">100%</td>
        </tr>
      </tfoot>
    </table>
  `;

  container.innerHTML = html;

  // Add accordion click handlers
  container.querySelectorAll('.group-parent-row').forEach(tr => {
    tr.addEventListener('click', () => {
      const gKey = tr.getAttribute('data-group-key');
      const suppName = gKey.replace('supp_', '');
      const nestedTr = document.getElementById(`nested_supp_${encodeURIComponent(suppName)}`);
      const chevron = tr.querySelector('.expand-chevron');

      if (!nestedTr || !chevron) return;

      const isHidden = nestedTr.style.display === 'none';
      if (isHidden) {
        nestedTr.style.display = 'table-row';
        chevron.classList.add('rotated');
        expandedGroupKeys.add(gKey);
      } else {
        nestedTr.style.display = 'none';
        chevron.classList.remove('rotated');
        expandedGroupKeys.delete(gKey);
      }
    });
  });
}

// ─── Table 3: Summary By Product (With Supplier Breakdown) ───────────────────
function groupDataByProduct(data) {
  const groups = new Map();

  data.forEach(item => {
    const key = item.sku || item.productName || 'Chưa định danh';
    if (!groups.has(key)) {
      groups.set(key, {
        sku: item.sku || '',
        productName: item.productName || key,
        unit: item.unit || 'kg',
        shipments: new Set(),
        totalQuantity: 0,
        totalAmountUsd: 0,
        totalAmountVnd: 0,
        suppliersMap: new Map() // supp_curr -> { supplierName, country, currency, quantity, totalAmount, count }
      });
    }

    const g = groups.get(key);
    g.shipments.add(item.shipmentCode || item.shipmentId);
    g.totalQuantity += (item.quantity || 0);

    if (item.currency === 'USD') {
      g.totalAmountUsd += (item.totalAmount || 0);
    } else {
      g.totalAmountVnd += (item.totalAmount || 0);
    }

    const supp = item.partnerName || 'Chưa định danh';
    const suppKey = `${supp}_${item.currency}`;
    if (!g.suppliersMap.has(suppKey)) {
      g.suppliersMap.set(suppKey, {
        supplierName: supp,
        country: item.partnerCountry || '',
        currency: item.currency,
        quantity: 0,
        totalAmount: 0,
        count: 0
      });
    }
    const s = g.suppliersMap.get(suppKey);
    s.quantity += (item.quantity || 0);
    s.totalAmount += (item.totalAmount || 0);
    s.count += 1;
  });

  return Array.from(groups.values());
}

function renderProductSummaryTable(data) {
  const container = document.getElementById('reportTableResponsive');
  if (!container) return;

  const groups = groupDataByProduct(data);

  if (groups.length === 0) {
    container.innerHTML = `<div style="padding:40px; text-align:center; color:#64748b;">Không có dữ liệu mặt hàng thỏa mãn bộ lọc.</div>`;
    return;
  }

  // Sort groups by totalAmountUsd + totalAmountVnd desc
  groups.sort((a, b) => (b.totalAmountUsd + b.totalAmountVnd) - (a.totalAmountUsd + a.totalAmountVnd));

  const grandTotalQty = groups.reduce((s, g) => s + g.totalQuantity, 0);
  const grandTotalUsd = groups.reduce((s, g) => s + g.totalAmountUsd, 0);
  const grandTotalVnd = groups.reduce((s, g) => s + g.totalAmountVnd, 0);

  let html = `
    <table class="misa-report-table" id="productSummaryTable">
      <thead>
        <tr>
          <th style="width: 44px; text-align: center;"></th>
          <th style="width: 40px; text-align: center;">STT</th>
          <th>Mã SKU</th>
          <th>Tên Quy Cách Sợi</th>
          <th class="align-center">ĐVT</th>
          <th class="align-center">Số Lô Hàng</th>
          <th>Nhà Cung Cấp</th>
          <th class="align-right">Tổng Sản Lượng (kg)</th>
          <th class="align-right">Kim Ngạch ($ USD)</th>
          <th class="align-right">Tổng Tiền (VNĐ)</th>
          <th class="align-right">Tỷ Trọng (%)</th>
        </tr>
      </thead>
      <tbody>
  `;

  groups.forEach((g, idx) => {
    const rowNum = idx + 1;
    const sharePct = grandTotalUsd > 0 && g.totalAmountUsd > 0
      ? ((g.totalAmountUsd / grandTotalUsd) * 100).toFixed(1)
      : (grandTotalVnd > 0 && g.totalAmountVnd > 0 ? ((g.totalAmountVnd / grandTotalVnd) * 100).toFixed(1) : '0.0');
    const isExpanded = expandedGroupKeys.has(`prod_${g.sku || g.productName}`);

    // Build suppliers badges
    const suppList = Array.from(g.suppliersMap.values());
    const distinctSuppNames = [...new Set(suppList.map(s => s.supplierName))];
    const suppDisplay = distinctSuppNames.map(name => `<span class="badge-status status-draft" style="font-size:11px;">${name}</span>`).join(' ');

    html += `
      <tr class="group-parent-row" data-group-key="prod_${g.sku || g.productName}">
        <td style="text-align: center;">
          <span class="expand-chevron ${isExpanded ? 'rotated' : ''}">${ICONS.chevronRight}</span>
        </td>
        <td style="text-align: center; color: #94a3b8; font-weight: 600;">${rowNum}</td>
        <td><span class="badge-code" style="color:#0266b3; background:#eff6ff;">${g.sku || '-'}</span></td>
        <td><span style="font-weight: 700; color: #1e293b;">${g.productName}</span></td>
        <td class="align-center">${g.unit}</td>
        <td class="align-center"><span class="badge-code">${g.shipments.size} lô</span></td>
        <td>${suppDisplay}</td>
        <td class="align-right num-val qty" style="font-weight:700;">${g.totalQuantity.toLocaleString('vi-VN')}</td>
        <td class="align-right num-val money-usd" style="font-weight:700;">${g.totalAmountUsd > 0 ? '$' + g.totalAmountUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '<span style="color:#cbd5e1;">-</span>'}</td>
        <td class="align-right num-val money-vnd" style="font-weight:700;">${g.totalAmountVnd > 0 ? Math.round(g.totalAmountVnd).toLocaleString('vi-VN') + ' ₫' : '<span style="color:#cbd5e1;">-</span>'}</td>
        <td class="align-right num-val" style="font-weight:700; color:#0266b3;">${sharePct}%</td>
      </tr>

      <!-- Nested Suppliers Breakdown Row -->
      <tr class="nested-detail-row" id="nested_prod_${encodeURIComponent(g.sku || g.productName)}" style="display: ${isExpanded ? 'table-row' : 'none'};">
        <td colspan="11">
          <div class="ux-nested-wrap">
            <div class="ux-nested-title">
              <span>Chi tiết đối tác giao dịch mặt hàng <strong style="color:var(--ux-blue);">${g.productName} (${g.sku})</strong></span>
              <span style="color:var(--ux-muted); font-weight:500;">${g.suppliersMap.size} đối tác</span>
            </div>
            <table class="nested-table">
              <thead>
                <tr>
                  <th style="width: 30px; text-align: center;">#</th>
                  <th>Tên Nhà Cung Cấp</th>
                  <th>Quốc Gia</th>
                  <th style="text-align: center;">Loại Tiền</th>
                  <th style="text-align: right;">Sản Lượng (kg)</th>
                  <th style="text-align: right;">Đơn Giá TB</th>
                  <th style="text-align: right;">Thành Tiền</th>
                  <th style="text-align: center;">Số Lần Giao</th>
                </tr>
              </thead>
              <tbody>
    `;

    suppList.forEach((s, sIdx) => {
      const sAvg = s.quantity > 0 ? (s.totalAmount / s.quantity) : 0;
      const isUsd = s.currency === 'USD';
      html += `
        <tr>
          <td style="text-align: center; color: #94a3b8;">${sIdx + 1}</td>
          <td style="font-weight: 600; color: #0266b3;">${s.supplierName}</td>
          <td><span class="badge-status status-draft">${s.country || 'Quốc tế'}</span></td>
          <td style="text-align: center;"><span class="badge-status ${isUsd ? 'status-usd' : 'status-vnd'}">${s.currency}</span></td>
          <td style="text-align: right; font-weight: 700;" class="num-val">${s.quantity.toLocaleString('vi-VN')} kg</td>
          <td style="text-align: right;" class="num-val">${isUsd ? '$' + sAvg.toFixed(2) : Math.round(sAvg).toLocaleString('vi-VN') + ' ₫'}</td>
          <td style="text-align: right; font-weight: 700;" class="num-val ${isUsd ? 'money-usd' : 'money-vnd'}">${isUsd ? '$' + s.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(s.totalAmount).toLocaleString('vi-VN') + ' ₫'}</td>
          <td style="text-align: center;"><span class="badge-status status-draft">${s.count} lần</span></td>
        </tr>
      `;
    });

    html += `
              </tbody>
            </table>
          </div>
        </td>
      </tr>
    `;
  });

  html += `
      </tbody>
      <tfoot>
        <tr>
          <td colspan="5" style="font-weight:800; color:#0266b3;">TỔNG CỘNG TOÀN BỘ MẶT HÀNG</td>
          <td class="align-center" style="font-weight:800;">-</td>
          <td></td>
          <td class="align-right num-val qty" style="font-weight:800;">${grandTotalQty.toLocaleString('vi-VN')} kg</td>
          <td class="align-right num-val money-usd" style="font-size:13px; font-weight:800;">$${grandTotalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          <td class="align-right num-val money-vnd" style="font-size:13px; font-weight:800;">${Math.round(grandTotalVnd).toLocaleString('vi-VN')} ₫</td>
          <td class="align-right num-val" style="font-weight:800; color:#0266b3;">100%</td>
        </tr>
      </tfoot>
    </table>
  `;

  container.innerHTML = html;

  // Add accordion click handlers
  container.querySelectorAll('.group-parent-row').forEach(tr => {
    tr.addEventListener('click', () => {
      const gKey = tr.getAttribute('data-group-key');
      const keyName = gKey.replace('prod_', '');
      const nestedTr = document.getElementById(`nested_prod_${encodeURIComponent(keyName)}`);
      const chevron = tr.querySelector('.expand-chevron');

      if (!nestedTr || !chevron) return;

      const isHidden = nestedTr.style.display === 'none';
      if (isHidden) {
        nestedTr.style.display = 'table-row';
        chevron.classList.add('rotated');
        expandedGroupKeys.add(gKey);
      } else {
        nestedTr.style.display = 'none';
        chevron.classList.remove('rotated');
        expandedGroupKeys.delete(gKey);
      }
    });
  });
}

// ─── Table 4: Partner Import/Export Shipment Count & Values Summary ─────────
function getPartnerShipmentsGroups() {
  const invByShp = new Map();
  allInvoicesRaw.forEach(inv => {
    const sid = String(inv.shipmentId || '').toLowerCase();
    if (!sid) return;
    if (!invByShp.has(sid)) invByShp.set(sid, []);
    invByShp.get(sid).push(inv);
  });

  const cdByShp = new Map();
  allCustomsRaw.forEach(cd => {
    const sid = String(cd.shipmentId || '').toLowerCase();
    if (!sid) return;
    if (!cdByShp.has(sid)) cdByShp.set(sid, []);
    cdByShp.get(sid).push(cd);
  });

  const activeProdIds = (filterState.productIds && filterState.productIds.length > 0)
    ? new Set(filterState.productIds.map(x => String(x).toLowerCase()))
    : (filterState.productId ? new Set([String(filterState.productId).toLowerCase()]) : null);

  const allowedPartners = filterState.supplierIds?.length
    ? new Set(filterState.supplierIds.map(x => String(x).toLowerCase()))
    : null;
  const allowedPartnerNames = allowedPartners
    ? new Set([...allSuppliers, ...allCustomers]
        .filter(p => allowedPartners.has(String(p.id).toLowerCase()))
        .map(p => String(p.companyName || '').toLowerCase()))
    : null;

  const kw = (filterState.keyword || '').trim().toLowerCase();
  const numKw = kw ? Number(kw.replace(/[$,\s]/g, '')) : NaN;
  const isNumKw = kw !== '' && !Number.isNaN(numKw) && /^[0-9.,$\s]+$/.test(kw);

  const filteredShipments = allShipmentsRaw.filter(s => {
    const sType = s.type || 'Import';
    if (shipmentTypeMode && shipmentTypeMode !== 'All' && sType.toLowerCase() !== shipmentTypeMode.toLowerCase()) return false;

    const dateStr = (s.createdAt || s.expectedDate || '').slice(0, 10);
    if (filterState.dateFrom && (!dateStr || dateStr < filterState.dateFrom)) return false;
    if (filterState.dateTo && (!dateStr || dateStr > filterState.dateTo)) return false;

    const pId = String((sType === 'Export' ? s.customerId : s.supplierId) || '').toLowerCase();
    const pName = (sType === 'Export' ? s.customerName : s.supplierName) || 'Chưa định danh';
    if (allowedPartners && !allowedPartners.has(pId) && !allowedPartners.has(pName.toLowerCase()) && !allowedPartnerNames.has(pName.toLowerCase())) {
      return false;
    }

    const sid = String(s.id || '').toLowerCase();
    const items = s.items || [];
    if (activeProdIds && activeProdIds.size > 0) {
      const hasProd = items.some(i => activeProdIds.has(String(i.productId || '').toLowerCase()) || activeProdIds.has(String(i.sku || '').toLowerCase()));
      const hasInHist = rawHistoryData.some(h => String(h.shipmentId || '').toLowerCase() === sid && (activeProdIds.has(String(h.productId || '').toLowerCase()) || activeProdIds.has(String(h.sku || '').toLowerCase())));
      if (!hasProd && !hasInHist) return false;
    }

    const qty = Number(s.totalQuantity || 0);
    const amt = Number(s.totalValue || 0);
    if (filterState.minQuantity && qty < Number(filterState.minQuantity)) return false;
    if (filterState.maxQuantity && qty > Number(filterState.maxQuantity)) return false;
    if (filterState.minAmount && amt < Number(filterState.minAmount)) return false;
    if (filterState.maxAmount && amt > Number(filterState.maxAmount)) return false;

    if (kw) {
      const extraInvs = (invByShp.get(sid) || []).map(i => i.invoiceNumber);
      const extraCds = (cdByShp.get(sid) || []).map(c => c.declarationNumber);
      const hay = [
        s.shipmentCode, pName, s.blNumber,
        ...(s.invoiceNumbers || []), ...extraInvs,
        ...(s.declarationNumbers || []), ...extraCds,
        ...items.flatMap(i => [i.sku, i.productName])
      ].filter(Boolean).join(' ').toLowerCase();
      let matched = hay.includes(kw);
      if (!matched && isNumKw) {
        const tol = Math.max(0.05, Math.abs(numKw) * 0.005);
        matched = Math.abs(qty - numKw) <= tol || Math.abs(amt - numKw) <= tol;
      }
      if (!matched) return false;
    }
    return true;
  });

  const groups = new Map();
  filteredShipments.forEach(s => {
    const sType = s.type || 'Import';
    const pName = (sType === 'Export' ? s.customerName : s.supplierName) || 'Chưa định danh';
    const sid = String(s.id || '').toLowerCase();
    if (!groups.has(pName)) {
      groups.set(pName, {
        partnerName: pName,
        importCount: 0,
        exportCount: 0,
        totalShipments: 0,
        totalQuantity: 0,
        importUsd: 0,
        importVnd: 0,
        exportUsd: 0,
        exportVnd: 0,
        shipments: []
      });
    }
    const g = groups.get(pName);
    const curr = String(s.currency || 'USD').toUpperCase();
    const isVnd = curr === 'VND' || curr === 'VNĐ';
    const val = Number(s.totalValue || 0);
    const qty = Number(s.totalQuantity || 0);

    g.totalShipments += 1;
    g.totalQuantity += qty;
    if (sType === 'Export') {
      g.exportCount += 1;
      if (isVnd) g.exportVnd += val;
      else g.exportUsd += val;
    } else {
      g.importCount += 1;
      if (isVnd) g.importVnd += val;
      else g.importUsd += val;
    }

    const extraInvs = (invByShp.get(sid) || []).filter(i => !['PackingList', 'SalesContract', 'BillOfLading'].includes(i.type)).map(i => i.invoiceNumber);
    const extraCds = (cdByShp.get(sid) || []).map(c => c.declarationNumber);
    const invNums = Array.from(new Set([...(s.invoiceNumbers || []), ...extraInvs].filter(Boolean)));
    const cdNums = Array.from(new Set([...(s.declarationNumbers || []), ...extraCds].filter(Boolean)));

    g.shipments.push({
      id: s.id,
      shipmentCode: s.shipmentCode || '---',
      type: sType,
      date: (s.createdAt || s.expectedDate || '').slice(0, 10),
      invoiceDisplay: invNums.join(', ') || '---',
      declarationDisplay: cdNums.join(', ') || '---',
      itemsDisplay: (s.items || []).map(i => `${i.sku || i.productName} (${Number(i.quantity || 0).toLocaleString('vi-VN')} ${i.unit || 'kg'})`).join(', ') || `${s.itemCount || 0} mặt hàng`,
      quantity: qty,
      value: val,
      currency: isVnd ? 'VNĐ' : 'USD',
      status: STATUS_VI_MAP[s.status] || s.status || '---'
    });
  });

  const arr = Array.from(groups.values());
  arr.forEach(g => g.shipments.sort((a, b) => (b.date || '').localeCompare(a.date || '')));
  arr.sort((a, b) => (b.importUsd + b.exportUsd + b.importVnd + b.exportVnd) - (a.importUsd + a.exportUsd + a.importVnd + a.exportVnd));
  return arr;
}

function renderPartnerShipmentsSummaryTable() {
  const container = document.getElementById('reportTableResponsive');
  if (!container) return;

  const groups = getPartnerShipmentsGroups();
  if (groups.length === 0) {
    container.innerHTML = `<div style="padding:40px; text-align:center; color:#64748b;">Không có lô hàng nào phù hợp trong khoảng thời gian đã chọn.</div>`;
    return;
  }

  const grandImpCount = groups.reduce((s, g) => s + g.importCount, 0);
  const grandExpCount = groups.reduce((s, g) => s + g.exportCount, 0);
  const grandTotalShp = groups.reduce((s, g) => s + g.totalShipments, 0);
  const grandTotalQty = groups.reduce((s, g) => s + g.totalQuantity, 0);
  const grandImpUsd = groups.reduce((s, g) => s + g.importUsd, 0);
  const grandExpUsd = groups.reduce((s, g) => s + g.exportUsd, 0);
  const grandImpVnd = groups.reduce((s, g) => s + g.importVnd, 0);
  const grandExpVnd = groups.reduce((s, g) => s + g.exportVnd, 0);

  let html = `
    <table class="misa-report-table" id="partnerShipmentsSummaryTable">
      <thead>
        <tr>
          <th style="width:44px; text-align:center;"></th>
          <th style="width:40px; text-align:center;">STT</th>
          <th>Nhà Cung Cấp / Khách Hàng</th>
          <th class="align-center">Số Lô Nhập</th>
          <th class="align-center">Số Lô Xuất</th>
          <th class="align-center">Tổng Số Lô</th>
          <th class="align-right">Tổng Sản Lượng (KG)</th>
          <th class="align-right">Giá Trị Nhập ($ / ₫)</th>
          <th class="align-right">Giá Trị Xuất ($ / ₫)</th>
          <th class="align-right">Tổng Giá Trị Giao Dịch</th>
        </tr>
      </thead>
      <tbody>
  `;

  groups.forEach((g, idx) => {
    const gKey = `pshp_${g.partnerName}`;
    const isExpanded = expandedGroupKeys.has(gKey);
    const fmtPair = (usd, vnd) => {
      const parts = [];
      if (usd > 0) parts.push(`$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
      if (vnd > 0) parts.push(`${Math.round(vnd).toLocaleString('vi-VN')} ₫`);
      return parts.length ? parts.join(' + ') : '<span style="color:#cbd5e1;">-</span>';
    };

    html += `
      <tr class="group-parent-row" data-pshp-key="${encodeURIComponent(gKey)}">
        <td style="text-align:center;"><span class="expand-chevron ${isExpanded ? 'rotated' : ''}">${ICONS.chevronRight}</span></td>
        <td style="text-align:center; color:#94a3b8; font-weight:600;">${idx + 1}</td>
        <td><strong style="color:#0266b3;">${g.partnerName}</strong></td>
        <td class="align-center"><span class="badge-code">${g.importCount} lô</span></td>
        <td class="align-center"><span class="badge-code" style="background:#ecfdf5; color:#059669;">${g.exportCount} lô</span></td>
        <td class="align-center"><strong>${g.totalShipments} lô</strong></td>
        <td class="align-right num-val qty" style="font-weight:700;">${g.totalQuantity.toLocaleString('vi-VN')} kg</td>
        <td class="align-right num-val money-usd" style="font-weight:700;">${fmtPair(g.importUsd, g.importVnd)}</td>
        <td class="align-right num-val money-usd" style="font-weight:700;">${fmtPair(g.exportUsd, g.exportVnd)}</td>
        <td class="align-right num-val" style="font-weight:800; color:#0f172a;">${fmtPair(g.importUsd + g.exportUsd, g.importVnd + g.exportVnd)}</td>
      </tr>
      <tr class="nested-detail-row" id="nested_${encodeURIComponent(gKey)}" style="display:${isExpanded ? 'table-row' : 'none'};">
        <td colspan="10">
          <div class="ux-nested-wrap">
            <div class="ux-nested-title">
              <span>Danh sách từng lô hàng của <strong style="color:var(--ux-blue);">${g.partnerName}</strong> (bấm mã lô để mở chi tiết)</span>
              <span style="color:var(--ux-muted); font-weight:500;">${g.shipments.length} lô hàng</span>
            </div>
            <table class="nested-table">
              <thead>
                <tr>
                  <th style="width:32px; text-align:center;">#</th>
                  <th>Ngày</th>
                  <th>Mã Lô Hàng</th>
                  <th>Loại Hình</th>
                  <th>Số Invoice</th>
                  <th>Tờ Khai HQ</th>
                  <th>Mặt Hàng &amp; SL</th>
                  <th style="text-align:right;">Tổng KG</th>
                  <th style="text-align:right;">Giá Trị Lô Hàng</th>
                  <th style="text-align:center;">Trạng Thái</th>
                </tr>
              </thead>
              <tbody>
                ${g.shipments.map((s, sIdx) => `
                  <tr>
                    <td style="text-align:center; color:#94a3b8;">${sIdx + 1}</td>
                    <td>${s.date || '-'}</td>
                    <td>
                      <a href="/shipment-detail?id=${s.id}" class="badge-code" onclick="event.preventDefault(); window.appNavigateTo('shipment-detail', '${s.id}')">${s.shipmentCode}</a>
                    </td>
                    <td><span class="badge-status ${s.type === 'Export' ? 'status-usd' : 'status-completed'}">${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'}</span></td>
                    <td style="font-family:monospace; color:#0266b3;">${s.invoiceDisplay}</td>
                    <td style="font-family:monospace; color:#b45309;">${s.declarationDisplay}</td>
                    <td style="max-width:250px;">${s.itemsDisplay}</td>
                    <td style="text-align:right; font-weight:700;">${s.quantity.toLocaleString('vi-VN')} kg</td>
                    <td style="text-align:right; font-weight:700;" class="${s.currency === 'USD' ? 'money-usd' : 'money-vnd'}">
                      ${s.currency === 'USD' ? '$' + s.value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(s.value).toLocaleString('vi-VN') + ' ₫'}
                    </td>
                    <td style="text-align:center;"><span class="badge-status status-draft">${s.status}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </td>
      </tr>
    `;
  });

  const fmtGrandPair = (usd, vnd) => {
    const parts = [];
    if (usd > 0) parts.push(`$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    if (vnd > 0) parts.push(`${Math.round(vnd).toLocaleString('vi-VN')} ₫`);
    return parts.length ? parts.join(' + ') : '-';
  };

  html += `
      </tbody>
      <tfoot>
        <tr>
          <td colspan="3" style="font-weight:800; color:#0266b3;">TỔNG CỘNG TOÀN BỘ (${groups.length} ĐỐI TÁC)</td>
          <td class="align-center" style="font-weight:800;">${grandImpCount} lô</td>
          <td class="align-center" style="font-weight:800;">${grandExpCount} lô</td>
          <td class="align-center" style="font-weight:800;">${grandTotalShp} lô</td>
          <td class="align-right num-val qty" style="font-weight:800;">${grandTotalQty.toLocaleString('vi-VN')} kg</td>
          <td class="align-right num-val money-usd" style="font-weight:800;">${fmtGrandPair(grandImpUsd, grandImpVnd)}</td>
          <td class="align-right num-val money-usd" style="font-weight:800;">${fmtGrandPair(grandExpUsd, grandExpVnd)}</td>
          <td class="align-right num-val" style="font-weight:800; color:#0266b3;">${fmtGrandPair(grandImpUsd + grandExpUsd, grandImpVnd + grandExpVnd)}</td>
        </tr>
      </tfoot>
    </table>
  `;

  container.innerHTML = html;

  container.querySelectorAll('.group-parent-row[data-pshp-key]').forEach(tr => {
    tr.addEventListener('click', () => {
      const encoded = tr.getAttribute('data-pshp-key');
      const gKey = decodeURIComponent(encoded);
      const nestedTr = document.getElementById(`nested_${encoded}`);
      const chevron = tr.querySelector('.expand-chevron');
      if (!nestedTr || !chevron) return;
      const isHidden = nestedTr.style.display === 'none';
      nestedTr.style.display = isHidden ? 'table-row' : 'none';
      chevron.classList.toggle('rotated', isHidden);
      if (isHidden) expandedGroupKeys.add(gKey);
      else expandedGroupKeys.delete(gKey);
    });
  });
}

// ─── Pagination Controls ─────────────────────────────────────────────────────
function updatePagination(data) {
  const infoEl = document.getElementById('paginationInfo');
  const navEl = document.getElementById('paginationNav');
  const sizeSelect = document.getElementById('reportPageSize');
  if (!infoEl || !navEl) return;

  const total = data.length;
  if (total === 0) {
    infoEl.textContent = 'Tổng số: 0 bản ghi';
    navEl.innerHTML = '';
    return;
  }

  const { page, pageSize } = paginationState;
  const totalPages = Math.ceil(total / pageSize) || 1;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  infoEl.textContent = `Hiển thị ${start} - ${end} trên tổng số ${total} bản ghi`;

  if (sizeSelect && Number(sizeSelect.value) !== pageSize) {
    sizeSelect.value = pageSize;
  }

  // Generate pagination buttons
  let html = `
    <button class="page-btn" id="btnPageFirst" ${page <= 1 ? 'disabled' : ''} title="Trang đầu">&laquo;</button>
    <button class="page-btn" id="btnPagePrev" ${page <= 1 ? 'disabled' : ''} title="Trang trước">&lsaquo;</button>
  `;

  // Sliding window of page numbers
  const maxButtons = 5;
  let startPage = Math.max(1, page - Math.floor(maxButtons / 2));
  let endPage = Math.min(totalPages, startPage + maxButtons - 1);
  if (endPage - startPage < maxButtons - 1) {
    startPage = Math.max(1, endPage - maxButtons + 1);
  }

  for (let i = startPage; i <= endPage; i++) {
    html += `
      <button class="page-btn ${i === page ? 'active' : ''}" data-page="${i}">${i}</button>
    `;
  }

  html += `
    <button class="page-btn" id="btnPageNext" ${page >= totalPages ? 'disabled' : ''} title="Trang sau">&rsaquo;</button>
    <button class="page-btn" id="btnPageLast" ${page >= totalPages ? 'disabled' : ''} title="Trang cuối">&raquo;</button>
  `;

  navEl.innerHTML = html;

  // Add click handlers
  navEl.querySelectorAll('button[data-page]').forEach(btn => {
    btn.addEventListener('click', () => {
      paginationState.page = Number(btn.getAttribute('data-page'));
      applyFiltersAndRender();
    });
  });

  navEl.querySelector('#btnPageFirst')?.addEventListener('click', () => {
    paginationState.page = 1;
    applyFiltersAndRender();
  });

  navEl.querySelector('#btnPagePrev')?.addEventListener('click', () => {
    if (paginationState.page > 1) {
      paginationState.page -= 1;
      applyFiltersAndRender();
    }
  });

  navEl.querySelector('#btnPageNext')?.addEventListener('click', () => {
    if (paginationState.page < totalPages) {
      paginationState.page += 1;
      applyFiltersAndRender();
    }
  });

  navEl.querySelector('#btnPageLast')?.addEventListener('click', () => {
    paginationState.page = totalPages;
    applyFiltersAndRender();
  });
}

// ─── Reset All Filters ───────────────────────────────────────────────────────
function resetAllFilters() {
  filterState = {
    keyword: '',
    supplierIds: [],
    productIds: [],
    datePreset: 'all',
    monthPicker: '',
    dateFrom: '',
    dateTo: '',
    productId: '',
    minQuantity: null,
    maxQuantity: null,
    minAmount: null,
    maxAmount: null
  };

  paginationState.page = 1;

  // Reset Form inputs
  const searchInp = document.getElementById('reportSearchInput');
  const datePreset = document.getElementById('reportDatePreset');
  const monthInp = document.getElementById('reportMonthPicker');
  const dateFrom = document.getElementById('reportDateFrom');
  const dateTo = document.getElementById('reportDateTo');
  const minQty = document.getElementById('reportMinQty');
  const maxQty = document.getElementById('reportMaxQty');
  const minAmt = document.getElementById('reportMinAmount');
  const maxAmt = document.getElementById('reportMaxAmount');

  if (searchInp) searchInp.value = '';
  if (datePreset) datePreset.value = 'all';
  if (monthInp) monthInp.value = '';
  if (dateFrom) dateFrom.value = '';
  if (dateTo) dateTo.value = '';
  if (minQty) minQty.value = '';
  if (maxQty) maxQty.value = '';
  if (minAmt) minAmt.value = '';
  if (maxAmt) maxAmt.value = '';

  // Uncheck all partner & product checkboxes
  document.querySelectorAll('#supplierListContainer .supplier-checkbox').forEach(cb => {
    cb.checked = false;
  });
  document.querySelectorAll('#productListContainer .product-checkbox').forEach(cb => {
    cb.checked = false;
  });

  // Collapse advanced filters row on reset
  const secRow = document.getElementById('filterSecondaryRow');
  if (secRow) secRow.style.display = 'none';
  document.getElementById('btnToggleAdvancedFilter')?.classList.remove('active');

  updateSupplierTriggerUI();
  updateProductTriggerUI();
  applyFiltersAndRender();
  toast('Đã đặt lại toàn bộ điều kiện lọc về mặc định', 'info');
}

window.xnkResetReportFilters = resetAllFilters;

// ─── Column Configuration Modal ──────────────────────────────────────────────
function openColumnConfigModal() {
  let bodyHtml = `
    <div style="font-size:13px; color:#475569; margin-bottom:12px;">
      Chọn các cột thông tin cần hiển thị trong bảng chi tiết báo cáo:
    </div>
    <div class="col-config-grid" id="colConfigList">
  `;

  activeColumns.forEach(col => {
    bodyHtml += `
      <label class="col-config-item">
        <input type="checkbox" data-col-id="${col.id}" ${col.visible ? 'checked' : ''}>
        <span style="font-weight:500; color:#1e293b;">${col.label}</span>
      </label>
    `;
  });

  bodyHtml += `</div>`;

  const footerHtml = `
    <div style="display:flex; justify-content:space-between; width:100%; align-items:center;">
      <div>
        <button class="btn btn-secondary btn-sm" id="btnColSelectAll">Chọn tất cả</button>
        <button class="btn btn-secondary btn-sm" id="btnColDeselectAll">Bỏ chọn tất cả</button>
        <button class="btn btn-secondary btn-sm" id="btnColRestoreDefault">Mặc định</button>
      </div>
      <div style="display:flex; gap:8px;">
        <button class="btn btn-secondary" onclick="window.closeModal()">Đóng</button>
        <button class="btn btn-primary" id="btnSaveColumns">Áp dụng</button>
      </div>
    </div>
  `;

  openModal('⚙️ Tùy Chọn Cột Hiển Thị Báo Cáo', bodyHtml, footerHtml);

  // Modal events
  document.getElementById('btnColSelectAll')?.addEventListener('click', () => {
    document.querySelectorAll('#colConfigList input[type="checkbox"]').forEach(cb => cb.checked = true);
  });

  document.getElementById('btnColDeselectAll')?.addEventListener('click', () => {
    document.querySelectorAll('#colConfigList input[type="checkbox"]').forEach(cb => cb.checked = false);
  });

  document.getElementById('btnColRestoreDefault')?.addEventListener('click', () => {
    activeColumns.forEach(col => {
      const cb = document.querySelector(`#colConfigList input[data-col-id="${col.id}"]`);
      if (cb) cb.checked = col.default;
    });
  });

  document.getElementById('btnSaveColumns')?.addEventListener('click', () => {
    document.querySelectorAll('#colConfigList input[type="checkbox"]').forEach(cb => {
      const colId = cb.getAttribute('data-col-id');
      const found = activeColumns.find(c => c.id === colId);
      if (found) found.visible = cb.checked;
    });

    saveStoredColumns(activeColumns);
    closeModal();
    applyFiltersAndRender();
    toast('Đã lưu cấu hình cột hiển thị!', 'success');
  });
}

// ─── Export to Excel (SheetJS) ────────────────────────────────────────────────
function exportToExcel() {
  if (typeof XLSX === 'undefined') {
    toast('Thư viện xuất Excel (SheetJS) chưa sẵn sàng.', 'error');
    return;
  }

  const filtered = getFilteredData();
  if (filtered.length === 0) {
    toast('Không có dữ liệu để xuất Excel!', 'warning');
    return;
  }

  toast('Đang khởi tạo file Excel báo cáo...', 'info');

  const wb = XLSX.utils.book_new();

  if (activeReportTab === 'detailed') {
    // 1. Detailed Sheet
    const visibleCols = activeColumns.filter(c => c.visible);
    const headers = ['STT', ...visibleCols.map(c => c.label)];

    const rows = [headers];

    filtered.forEach((item, idx) => {
      const row = [idx + 1];
      visibleCols.forEach(col => {
        let val = item[col.id];
        if (col.id === 'totalAmountUsd') val = item.currency === 'USD' ? item.totalAmount : '';
        else if (col.id === 'totalAmountVnd') val = item.currency !== 'USD' ? Math.round(item.totalAmount) : '';
        else if (val === null || val === undefined) val = '';
        row.push(val);
      });
      rows.push(row);
    });

    // Total Row
    const totalQty = filtered.reduce((s, x) => s + (x.quantity || 0), 0);
    const totalUsd = filtered.filter(x => x.currency === 'USD').reduce((s, x) => s + (x.totalAmount || 0), 0);
    const totalVnd = filtered.filter(x => x.currency !== 'USD').reduce((s, x) => s + (x.totalAmount || 0), 0);

    const totalRow = ['TỔNG CỘNG'];
    visibleCols.forEach(col => {
      if (col.id === 'quantity') totalRow.push(totalQty);
      else if (col.id === 'totalAmountUsd') totalRow.push(totalUsd);
      else if (col.id === 'totalAmountVnd') totalRow.push(Math.round(totalVnd));
      else totalRow.push('');
    });
    rows.push(totalRow);

    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'ChiTiet_HangNhap');

  } else if (activeReportTab === 'by-supplier') {
    // 2. Supplier Summary Sheet
    const groups = groupDataBySupplier(filtered);
    const headers = ['STT', 'Nhà Cung Cấp', 'Quốc Gia', 'Số Lô Hàng', 'Số Loại Hàng', 'Sản Lượng (kg)', 'Kim Ngạch ($ USD)', 'Tổng Tiền (VNĐ)'];
    const rows = [headers];

    groups.forEach((g, idx) => {
      rows.push([
        idx + 1,
        g.supplierName,
        g.country || '',
        g.shipments.size,
        g.productsMap.size,
        g.totalQuantity,
        g.totalAmountUsd > 0 ? g.totalAmountUsd : '',
        g.totalAmountVnd > 0 ? Math.round(g.totalAmountVnd) : ''
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'TongHop_NhaCungCap');

  } else if (activeReportTab === 'by-partner-shipments') {
    const groups = getPartnerShipmentsGroups();
    const sumHeaders = ['STT', 'Đối Tác (NCC / KH)', 'Số Lô Nhập', 'Số Lô Xuất', 'Tổng Số Lô', 'Tổng Sản Lượng (kg)', 'Giá Trị Nhập (USD)', 'Giá Trị Xuất (USD)', 'Giá Trị Nhập (VNĐ)', 'Giá Trị Xuất (VNĐ)'];
    const sumRows = [sumHeaders];
    groups.forEach((g, idx) => {
      sumRows.push([
        idx + 1, g.partnerName, g.importCount, g.exportCount, g.totalShipments,
        g.totalQuantity, g.importUsd || '', g.exportUsd || '',
        g.importVnd ? Math.round(g.importVnd) : '', g.exportVnd ? Math.round(g.exportVnd) : ''
      ]);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sumRows), 'TongHop_LoNhapXuat');

    const detHeaders = ['Đối Tác', 'Ngày', 'Mã Lô Hàng', 'Loại Hình', 'Số Invoice', 'Tờ Khai HQ', 'Mặt Hàng', 'Tổng KG', 'Giá Trị', 'Tiền Tệ', 'Trạng Thái'];
    const detRows = [detHeaders];
    groups.forEach(g => {
      g.shipments.forEach(s => {
        detRows.push([
          g.partnerName, s.date, s.shipmentCode, s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu',
          s.invoiceDisplay, s.declarationDisplay, s.itemsDisplay, s.quantity, s.value, s.currency, s.status
        ]);
      });
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(detRows), 'ChiTiet_TungLo');

  } else {
    // 3. Product Summary Sheet
    const groups = groupDataByProduct(filtered);
    const headers = ['STT', 'Mã SKU', 'Tên Mặt Hàng', 'ĐVT', 'Số Lô', 'Sản Lượng (kg)', 'Kim Ngạch ($ USD)', 'Tổng Tiền (VNĐ)'];
    const rows = [headers];

    groups.forEach((g, idx) => {
      rows.push([
        idx + 1,
        g.sku,
        g.productName,
        g.unit,
        g.shipments.size,
        g.totalQuantity,
        g.totalAmountUsd > 0 ? g.totalAmountUsd : '',
        g.totalAmountVnd > 0 ? Math.round(g.totalAmountVnd) : ''
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'TongHop_MatHang');
  }

  const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const fileName = `BaoCao_${shipmentTypeMode}_${todayStr}.xlsx`;

  XLSX.writeFile(wb, fileName);
  toast(`Đã xuất thành công file ${fileName}`, 'success');
}

// ─── Setup Events ────────────────────────────────────────────────────────────
function setupReportEvents() {
  const updateFlowModeUI = (mode, titleText) => {
    shipmentTypeMode = mode;
    const hTitle = document.getElementById('reportHeaderMainTitle');
    if (hTitle) hTitle.textContent = titleText;
    const mapBtns = { All: 'btnToggleAllFlow', Import: 'btnToggleImport', Export: 'btnToggleExport' };
    Object.entries(mapBtns).forEach(([k, id]) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.classList.toggle('active', k === mode);
    });
    populateSupplierDropdown();
    applyFiltersAndRender();
  };

  document.getElementById('btnToggleAllFlow')?.addEventListener('click', () => {
    updateFlowModeUI('All', 'Báo Cáo Tổng Hợp Nhập - Xuất & Lô Hàng Theo Đối Tác');
  });

  document.getElementById('btnToggleImport')?.addEventListener('click', () => {
    updateFlowModeUI('Import', 'Báo Cáo Nhập Khẩu Hàng Hóa & Nhà Cung Cấp');
  });

  document.getElementById('btnToggleExport')?.addEventListener('click', () => {
    updateFlowModeUI('Export', 'Báo Cáo Xuất Khẩu Hàng Hóa & Khách Hàng');
  });

  document.getElementById('btnGoPricingSummary')?.addEventListener('click', () => {
    window.appNavigateTo?.('pricing-summary');
  });

  // Action Buttons
  document.getElementById('btnRefreshReport')?.addEventListener('click', () => {
    toast('Đang nạp lại dữ liệu...', 'info');
    loadReportData();
  });

  document.getElementById('btnConfigureColumns')?.addEventListener('click', () => {
    openColumnConfigModal();
  });

  document.getElementById('btnExportExcel')?.addEventListener('click', () => {
    exportToExcel();
  });

  document.getElementById('btnPrintReport')?.addEventListener('click', () => {
    window.print();
  });

  // Search Input with Debounce
  const searchInput = document.getElementById('reportSearchInput');
  if (searchInput) {
    let debounceTimer;
    searchInput.addEventListener('input', (e) => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        filterState.keyword = e.target.value;
        paginationState.page = 1;
        applyFiltersAndRender();
      }, 250);
    });
  }

  // Supplier Dropdown Trigger & Outside Click
  const suppTrigger = document.getElementById('supplierDropdownTrigger');
  const suppMenu = document.getElementById('supplierDropdownMenu');
  if (suppTrigger && suppMenu) {
    suppTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = suppMenu.classList.contains('show');
      suppMenu.classList.toggle('show', !isOpen);
      suppTrigger.classList.toggle('active', !isOpen);
    });

    document.addEventListener('click', (e) => {
      if (!suppTrigger.contains(e.target) && !suppMenu.contains(e.target)) {
        suppMenu.classList.remove('show');
        suppTrigger.classList.remove('active');
      }
    });

    suppMenu.addEventListener('click', (e) => {
      e.stopPropagation();
    });
  }

  // Supplier Search inside dropdown
  const suppSearchInp = document.getElementById('supplierSearchInput');
  if (suppSearchInp) {
    suppSearchInp.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase().trim();
      document.querySelectorAll('#supplierListContainer .supplier-item-label').forEach(item => {
        const text = (item.textContent || '').toLowerCase();
        item.style.display = text.includes(q) ? 'flex' : 'none';
      });
    });
  }

  // Select all / Deselect all Suppliers
  document.getElementById('btnSelectAllSuppliers')?.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelectorAll('#supplierListContainer .supplier-checkbox').forEach(cb => cb.checked = true);
    syncSupplierSelectionFromCheckboxes();
    applyFiltersAndRender();
  });

  document.getElementById('btnClearAllSuppliers')?.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelectorAll('#supplierListContainer .supplier-checkbox').forEach(cb => cb.checked = false);
    syncSupplierSelectionFromCheckboxes();
    applyFiltersAndRender();
  });

  // Date Preset handler
  const datePreset = document.getElementById('reportDatePreset');
  const dateFromInp = document.getElementById('reportDateFrom');
  const dateToInp = document.getElementById('reportDateTo');

  if (datePreset) {
    datePreset.addEventListener('change', (e) => {
      const val = e.target.value;
      filterState.datePreset = val;
      const today = new Date();
      
      const formatDate = (d) => fmtLocalDateStr(d);
      filterState.monthPicker = '';
      const monthInp = document.getElementById('reportMonthPicker');
      if (monthInp) monthInp.value = '';

      if (val === 'all') {
        filterState.dateFrom = '';
        filterState.dateTo = '';
      } else if (val === 'custom') {
        const secRow = document.getElementById('filterSecondaryRow');
        const btnToggleAdv = document.getElementById('btnToggleAdvancedFilter');
        if (secRow) secRow.style.display = 'flex';
        btnToggleAdv?.classList.add('active');
      } else if (val === 'today') {
        const dStr = formatDate(today);
        filterState.dateFrom = dStr;
        filterState.dateTo = dStr;
      } else if (val === 'last7days') {
        const d = new Date();
        d.setDate(d.getDate() - 7);
        filterState.dateFrom = formatDate(d);
        filterState.dateTo = formatDate(today);
      } else if (val === 'last30days') {
        const d = new Date();
        d.setDate(d.getDate() - 30);
        filterState.dateFrom = formatDate(d);
        filterState.dateTo = formatDate(today);
      } else if (val === 'thisMonth') {
        const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
        const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
        filterState.dateFrom = formatDate(firstDay);
        filterState.dateTo = formatDate(lastDay);
      } else if (val === 'lastMonth') {
        const firstDay = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        const lastDay = new Date(today.getFullYear(), today.getMonth(), 0);
        filterState.dateFrom = formatDate(firstDay);
        filterState.dateTo = formatDate(lastDay);
      } else if (val === 'thisQuarter') {
        const quarter = Math.floor(today.getMonth() / 3);
        const firstDay = new Date(today.getFullYear(), quarter * 3, 1);
        const lastDay = new Date(today.getFullYear(), quarter * 3 + 3, 0);
        filterState.dateFrom = formatDate(firstDay);
        filterState.dateTo = formatDate(lastDay);
      } else if (val === 'thisYear') {
        const firstDay = new Date(today.getFullYear(), 0, 1);
        const lastDay = new Date(today.getFullYear(), 11, 31);
        filterState.dateFrom = formatDate(firstDay);
        filterState.dateTo = formatDate(lastDay);
      }

      if (dateFromInp) dateFromInp.value = filterState.dateFrom;
      if (dateToInp) dateToInp.value = filterState.dateTo;

      paginationState.page = 1;
      applyFiltersAndRender();
    });
  }

  // Date From/To Manual inputs
  dateFromInp?.addEventListener('change', (e) => {
    filterState.dateFrom = e.target.value;
    filterState.datePreset = 'custom';
    if (datePreset) datePreset.value = 'custom';
    paginationState.page = 1;
    applyFiltersAndRender();
  });

  dateToInp?.addEventListener('change', (e) => {
    filterState.dateTo = e.target.value;
    filterState.datePreset = 'custom';
    if (datePreset) datePreset.value = 'custom';
    paginationState.page = 1;
    applyFiltersAndRender();
  });

  // Product Multi-Select Dropdown
  const prodTrigger = document.getElementById('productDropdownTrigger');
  const prodMenu = document.getElementById('productDropdownMenu');
  if (prodTrigger && prodMenu) {
    prodTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      suppMenu?.classList.remove('show');
      suppTrigger?.classList.remove('active');
      const isOpen = prodMenu.classList.contains('show');
      prodMenu.classList.toggle('show', !isOpen);
      prodTrigger.classList.toggle('active', !isOpen);
    });
    document.addEventListener('click', (e) => {
      if (!prodTrigger.contains(e.target) && !prodMenu.contains(e.target)) {
        prodMenu.classList.remove('show');
        prodTrigger.classList.remove('active');
      }
    });
    prodMenu.addEventListener('click', (e) => e.stopPropagation());
  }

  document.getElementById('productSearchInput')?.addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase().trim();
    document.querySelectorAll('#productListContainer .supplier-item-label').forEach(item => {
      const text = (item.textContent || '').toLowerCase();
      item.style.display = text.includes(q) ? 'flex' : 'none';
    });
  });

  document.getElementById('btnSelectAllProducts')?.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelectorAll('#productListContainer .product-checkbox').forEach(cb => cb.checked = true);
    syncProductSelectionFromCheckboxes();
    applyFiltersAndRender();
  });

  document.getElementById('btnClearAllProducts')?.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelectorAll('#productListContainer .product-checkbox').forEach(cb => cb.checked = false);
    syncProductSelectionFromCheckboxes();
    applyFiltersAndRender();
  });

  // Month Picker Quick Filter
  document.getElementById('reportMonthPicker')?.addEventListener('change', (e) => {
    const m = e.target.value;
    filterState.monthPicker = m;
    if (m) {
      const [y, mm] = m.split('-').map(Number);
      const lastDay = new Date(y, mm, 0).getDate();
      filterState.dateFrom = `${m}-01`;
      filterState.dateTo = `${m}-${String(lastDay).padStart(2, '0')}`;
      filterState.datePreset = 'custom';
    } else {
      filterState.dateFrom = '';
      filterState.dateTo = '';
      filterState.datePreset = 'all';
    }
    if (datePreset) datePreset.value = filterState.datePreset;
    if (dateFromInp) dateFromInp.value = filterState.dateFrom;
    if (dateToInp) dateToInp.value = filterState.dateTo;
    paginationState.page = 1;
    applyFiltersAndRender();
  });

  // Min / Max Qty & Amount
  document.getElementById('reportMinQty')?.addEventListener('input', (e) => {
    filterState.minQuantity = e.target.value;
  });
  document.getElementById('reportMaxQty')?.addEventListener('input', (e) => {
    filterState.maxQuantity = e.target.value;
  });
  document.getElementById('reportMinAmount')?.addEventListener('input', (e) => {
    filterState.minAmount = e.target.value;
  });
  document.getElementById('reportMaxAmount')?.addEventListener('input', (e) => {
    filterState.maxAmount = e.target.value;
  });

  // Toggle Advanced Filter Row
  const btnToggleAdv = document.getElementById('btnToggleAdvancedFilter');
  const secRow = document.getElementById('filterSecondaryRow');
  if (btnToggleAdv && secRow) {
    btnToggleAdv.addEventListener('click', () => {
      const isHidden = secRow.style.display === 'none';
      secRow.style.display = isHidden ? 'flex' : 'none';
      btnToggleAdv.classList.toggle('active', isHidden);
    });
  }

  ['reportMinQty', 'reportMaxQty', 'reportMinAmount', 'reportMaxAmount'].forEach(id => {
    document.getElementById(id)?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        paginationState.page = 1;
        applyFiltersAndRender();
      }
    });
  });

  // Apply Button
  document.getElementById('btnApplyFilters')?.addEventListener('click', () => {
    paginationState.page = 1;
    applyFiltersAndRender();
    toast('Đã áp dụng các điều kiện lọc dữ liệu', 'success');
  });

  // Reset Filters Button
  document.getElementById('btnResetFilters')?.addEventListener('click', () => {
    resetAllFilters();
  });

  // View Switcher Tabs
  const tabBtns = [
    { id: 'tabBtnDetailed', view: 'detailed' },
    { id: 'tabBtnBySupplier', view: 'by-supplier' },
    { id: 'tabBtnByProduct', view: 'by-product' },
    { id: 'tabBtnByPartnerShipments', view: 'by-partner-shipments' }
  ];

  tabBtns.forEach(t => {
    document.getElementById(t.id)?.addEventListener('click', () => {
      activeReportTab = t.view;
      tabBtns.forEach(other => {
        document.getElementById(other.id)?.classList.toggle('active', other.id === t.id);
      });
      applyFiltersAndRender();
    });
  });

  // Page Size change
  document.getElementById('reportPageSize')?.addEventListener('change', (e) => {
    paginationState.pageSize = Number(e.target.value);
    paginationState.page = 1;
    applyFiltersAndRender();
  });
}

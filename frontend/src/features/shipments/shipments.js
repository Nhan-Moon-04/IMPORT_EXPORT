/**
 * Shipments Feature Module - Full CRUD & Status Transitions
 * MISA AMIS Enterprise Style
 */
import { api, API_BASE, getToken, showToast, showConfirm, openModal, closeModal } from "../../core/api.js";
export { renderShipmentForm } from "./shipmentForm.js";

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

let shipmentsList = [];
let selectedId = null;
let selectedIds = new Set();
let currentShipmentFilter = 'All';
let currentStatusTab = 'ALL';
let filterDateField = 'auto'; // 'auto' | 'eta' | 'etd' | 'created'
let filterYear = '';
let filterMonth = '';
let filterDateFrom = '';
let filterDateTo = '';
let currentPage = 1;
let pageSize = (() => {
  const n = parseInt(localStorage.getItem('xnk_shipment_page_size_v2') || '20', 10);
  return [10, 20, 50, 100].includes(n) ? n : 20;
})();

// Cấu hình các cột hiển thị theo chuẩn nghiệp vụ người dùng
const COLUMN_CONFIG = [
  { id: 'code', label: 'Mã lô hàng', default: true },
  { id: 'type', label: 'Loại hình', default: true },
  { id: 'partner', label: 'Đối tác', default: true },
  { id: 'products', label: 'Hàng hóa', default: true },
  { id: 'quantity', label: 'Khối lượng (KG)', default: true },
  { id: 'invoices', label: 'Số Invoice', default: true },
  { id: 'declarations', label: 'Tờ khai HQ', default: true },
  { id: 'containers', label: 'Container', default: true },
  { id: 'etd', label: 'Ngày tàu chạy (ETD)', default: false },
  { id: 'eta', label: 'Ngày cập cảng (ETA)', default: true },
  { id: 'value', label: 'Tổng giá trị', default: true },
  { id: 'status', label: 'Trạng thái', default: true }
];

function getActiveColumns() {
  const saved = localStorage.getItem('xnk_shipment_columns');
  if (saved) {
    try { return JSON.parse(saved); } catch (e) { }
  }
  const initial = {};
  COLUMN_CONFIG.forEach(c => initial[c.id] = c.default);
  return initial;
}

function saveActiveColumns(cols) {
  localStorage.setItem('xnk_shipment_columns', JSON.stringify(cols));
}

function getShipmentStatusMeta(status) {
  const sStr = String(status ?? '').trim();
  const dict = {
    '0': { label: 'Bản nháp', cls: 'status-draft', dot: '#94a3b8' },
    'Draft': { label: 'Bản nháp', cls: 'status-draft', dot: '#94a3b8' },
    '1': { label: 'Chuẩn bị chứng từ', cls: 'status-prep', dot: '#f59e0b' },
    'PreparingDocuments': { label: 'Chuẩn bị chứng từ', cls: 'status-prep', dot: '#f59e0b' },
    '2': { label: 'Yêu cầu Booking', cls: 'status-booking', dot: '#0284c7' },
    'BookingRequested': { label: 'Yêu cầu Booking', cls: 'status-booking', dot: '#0284c7' },
    '3': { label: 'Đã xác nhận Booking', cls: 'status-booking', dot: '#0284c7' },
    'BookingConfirmed': { label: 'Đã xác nhận Booking', cls: 'status-booking', dot: '#0284c7' },
    '4': { label: 'Đang vận chuyển', cls: 'status-transit', dot: '#6366f1' },
    'InTransit': { label: 'Đang vận chuyển', cls: 'status-transit', dot: '#6366f1' },
    '5': { label: 'Đã đến cảng', cls: 'status-arrived', dot: '#14b8a6' },
    'Arrived': { label: 'Đã đến cảng', cls: 'status-arrived', dot: '#14b8a6' },
    '6': { label: 'Làm thủ tục HQ', cls: 'status-customs', dot: '#eab308' },
    'CustomsProcessing': { label: 'Làm thủ tục HQ', cls: 'status-customs', dot: '#eab308' },
    '7': { label: 'Đã thông quan', cls: 'status-cleared', dot: '#10b981' },
    'CustomsCleared': { label: 'Đã thông quan', cls: 'status-cleared', dot: '#10b981' },
    '8': { label: 'Đã hoàn thành', cls: 'status-completed', dot: '#22c55e' },
    'Completed': { label: 'Đã hoàn thành', cls: 'status-completed', dot: '#22c55e' },
    'WarehouseStored': { label: 'Đã nhập kho', cls: 'status-completed', dot: '#22c55e' },
    '9': { label: 'Đã hủy', cls: 'status-cancelled', dot: '#ef4444' },
    'Cancelled': { label: 'Đã hủy', cls: 'status-cancelled', dot: '#ef4444' },
    '10': { label: 'Chờ thanh toán', cls: 'status-payment', dot: '#ea580c' },
    'PendingPayment': { label: 'Chờ thanh toán', cls: 'status-payment', dot: '#ea580c' },
    '11': { label: 'Đã thanh toán 30%', cls: 'status-payment', dot: '#ea580c' },
    'Paid30': { label: 'Đã thanh toán 30%', cls: 'status-payment', dot: '#ea580c' },
    '12': { label: 'Đã thanh toán 70%', cls: 'status-payment', dot: '#ea580c' },
    'Paid70': { label: 'Đã thanh toán 70%', cls: 'status-payment', dot: '#ea580c' },
    '13': { label: 'Chờ nhập hàng', cls: 'status-prep', dot: '#f59e0b' },
    'PendingImport': { label: 'Chờ nhập hàng', cls: 'status-prep', dot: '#f59e0b' }
  };
  return dict[sStr] || { label: sStr || 'Bản nháp', cls: 'status-default', dot: '#64748b' };
}

function formatShipmentValue(value, currency = 'USD') {
  const num = Number(value || 0);
  const curr = String(currency || 'USD').toUpperCase().trim();
  if (curr === 'VND') {
    return `<div class="val-money val-vnd" title="${num.toLocaleString('vi-VN')} ₫">
      <span>${num.toLocaleString('vi-VN')}</span>
      <span class="val-unit">₫</span>
    </div>`;
  }
  return `<div class="val-money val-usd" title="$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}">
    <span class="val-symbol">$</span>
    <span>${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
  </div>`;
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

function getShipmentEffectiveDateYmd(s, mode = filterDateField) {
  const storedEtd = localStorage.getItem(`xnk_shipment_etd_${s.id}`);
  const etdVal = storedEtd || s.bookings?.[0]?.etd || s.etd || null;
  const etaVal = s.expectedDate || s.bookings?.[0]?.eta || null;
  if (mode === 'eta') return toLocalYmd(etaVal);
  if (mode === 'etd') return toLocalYmd(etdVal);
  if (mode === 'created') return toLocalYmd(s.createdAt);
  return toLocalYmd(etaVal || etdVal || s.customsDeclarations?.[0]?.declarationDate || s.createdAt);
}

function getFilteredShipments({ skipStatusTab = false } = {}) {
  let list = shipmentsList;

  // 1. Filter by Date (Year / Month / Range Date)
  if (filterDateFrom || filterDateTo || filterYear || filterMonth) {
    list = list.filter(s => {
      const ymd = getShipmentEffectiveDateYmd(s, filterDateField);
      if (!ymd) return false;
      if (filterDateFrom || filterDateTo) {
        if (filterDateFrom && ymd < filterDateFrom) return false;
        if (filterDateTo && ymd > filterDateTo) return false;
        return true;
      }
      const [yy, mm] = ymd.split('-');
      if (filterYear && yy !== filterYear) return false;
      if (filterMonth && mm !== filterMonth) return false;
      return true;
    });
  }

  // 2. Filter by search query
  const q = (document.getElementById("shipmentSearchInput")?.value || '').toLowerCase().trim();
  if (q) {
    list = list.filter(s => {
      const codeMatch = s.shipmentCode?.toLowerCase().includes(q);
      const partnerMatch = (s.supplierName || s.customerName || '').toLowerCase().includes(q);
      const prodMatch = (s.productNames || []).some(p => p.toLowerCase().includes(q));
      const invMatch = (s.invoiceNumbers || []).some(inv => inv.toLowerCase().includes(q));
      const declMatch = (s.declarationNumbers || []).some(d => d.toLowerCase().includes(q));
      const contMatch = (s.containerNumbers || []).some(c => c.toLowerCase().includes(q));
      return codeMatch || partnerMatch || prodMatch || invMatch || declMatch || contMatch;
    });
  }

  // 3. Filter by quick status tab
  if (!skipStatusTab && currentStatusTab !== 'ALL') {
    list = list.filter(s => {
      const st = String(s.status ?? '').trim();
      if (currentStatusTab === 'DRAFT') return ['Draft', '0'].includes(st);
      if (currentStatusTab === 'PAYMENT') return ['PendingPayment', 'Paid30', 'Paid70', '10', '11', '12'].includes(st);
      if (currentStatusTab === 'TRANSIT') return ['BookingRequested', 'BookingConfirmed', 'InTransit', 'PreparingDocuments', '1', '2', '3', '4'].includes(st);
      if (currentStatusTab === 'ARRIVED') return ['Arrived', 'CustomsProcessing', '5', '6'].includes(st);
      if (currentStatusTab === 'COMPLETED') return ['CustomsCleared', 'WarehouseStored', 'Completed', '7', '8'].includes(st);
      return true;
    });
  }

  return list;
}

function updateShipmentTabCounts(items) {
  const counts = { ALL: items.length, DRAFT: 0, PAYMENT: 0, TRANSIT: 0, ARRIVED: 0, COMPLETED: 0 };
  items.forEach(s => {
    const st = String(s.status ?? '').trim();
    if (['Draft', '0'].includes(st)) counts.DRAFT++;
    else if (['PendingPayment', 'Paid30', 'Paid70', '10', '11', '12'].includes(st)) counts.PAYMENT++;
    else if (['BookingRequested', 'BookingConfirmed', 'InTransit', 'PreparingDocuments', '1', '2', '3', '4'].includes(st)) counts.TRANSIT++;
    else if (['Arrived', 'CustomsProcessing', '5', '6'].includes(st)) counts.ARRIVED++;
    else if (['CustomsCleared', 'WarehouseStored', 'Completed', '7', '8'].includes(st)) counts.COMPLETED++;
  });
  ['ALL', 'DRAFT', 'PAYMENT', 'TRANSIT', 'ARRIVED', 'COMPLETED'].forEach(tab => {
    const el = document.getElementById(`tab-count-${tab}`);
    if (el) el.textContent = counts[tab] || 0;
  });
}

function populateShipmentYearOptions() {
  const sel = document.getElementById('shipmentYearFilter');
  if (!sel) return;
  const nowYear = new Date().getFullYear();
  const years = new Set([String(nowYear - 1), String(nowYear), String(nowYear + 1)]);
  shipmentsList.forEach(s => {
    const ymd = getShipmentEffectiveDateYmd(s, 'auto');
    if (ymd && ymd.length >= 4) years.add(ymd.slice(0, 4));
  });
  const sorted = Array.from(years).sort((a, b) => Number(b) - Number(a));
  sel.innerHTML = `<option value="">Tất cả năm</option>` +
    sorted.map(y => `<option value="${y}" ${filterYear === y ? 'selected' : ''}>Năm ${y}</option>`).join('');
}

function updateShipmentDateMeta(baseFilteredCount) {
  const metaEl = document.getElementById('shipmentDateFilterMeta');
  const resetBtn = document.getElementById('btnShipmentResetDate');
  const hasFilter = !!(filterDateFrom || filterDateTo || filterYear || filterMonth);
  if (resetBtn) resetBtn.style.display = hasFilter ? 'inline-flex' : 'none';
  if (!metaEl) return;

  metaEl.classList.toggle('is-filtered', hasFilter);
  if (!hasFilter) {
    metaEl.textContent = `Toàn bộ thời gian (${shipmentsList.length} lô)`;
    return;
  }
  const parts = [];
  if (filterMonth && filterYear) parts.push(`Tháng ${Number(filterMonth)}/${filterYear}`);
  else if (filterMonth) parts.push(`Tháng ${Number(filterMonth)} (mọi năm)`);
  else if (filterYear) parts.push(`Năm ${filterYear}`);
  else if (filterDateFrom || filterDateTo) {
    const f = filterDateFrom ? filterDateFrom.split('-').reverse().join('/') : '…';
    const t = filterDateTo ? filterDateTo.split('-').reverse().join('/') : '…';
    parts.push(`${f} → ${t}`);
  }
  metaEl.textContent = `Đang lọc: ${parts.join(' ')} · ${baseFilteredCount} lô`;
}

function applyShipmentFilters({ resetPage = false } = {}) {
  if (resetPage) currentPage = 1;
  const baseList = getFilteredShipments({ skipStatusTab: true });
  updateShipmentTabCounts(baseList);
  updateShipmentDateMeta(baseList.length);
  renderShipmentsTable(getFilteredShipments());
}

function updateKpiCards(items) {
  const totalCount = items.length;
  const importCount = items.filter(s => s.type === 'Import').length;
  const exportCount = items.filter(s => s.type === 'Export').length;

  let totalKg = 0;
  let totalUsd = 0;
  let totalVnd = 0;
  let usdCount = 0;
  let vndCount = 0;

  items.forEach(s => {
    totalKg += Number(s.totalQuantity || 0);
    const curr = String(s.currency || 'USD').toUpperCase().trim();
    const val = Number(s.totalValue || 0);
    if (curr === 'VND') {
      totalVnd += val;
      vndCount++;
    } else {
      totalUsd += val;
      usdCount++;
    }
  });

  const kpiCountEl = document.getElementById('kpiShipmentCount');
  const kpiCountSubEl = document.getElementById('kpiShipmentSub');
  const kpiQtyEl = document.getElementById('kpiShipmentQty');
  const kpiQtySubEl = document.getElementById('kpiShipmentQtySub');
  const kpiUsdEl = document.getElementById('kpiShipmentUsd');
  const kpiUsdSubEl = document.getElementById('kpiShipmentUsdSub');
  const kpiVndEl = document.getElementById('kpiShipmentVnd');
  const kpiVndSubEl = document.getElementById('kpiShipmentVndSub');

  if (kpiCountEl) kpiCountEl.textContent = `${totalCount} lô`;
  if (kpiCountSubEl) kpiCountSubEl.textContent = `${importCount} Nhập • ${exportCount} Xuất`;
  if (kpiQtyEl) kpiQtyEl.textContent = `${totalKg.toLocaleString('vi-VN')} kg`;
  if (kpiQtySubEl) kpiQtySubEl.textContent = `≈ ${(totalKg / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tấn`;
  if (kpiUsdEl) kpiUsdEl.textContent = `$${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (kpiUsdSubEl) kpiUsdSubEl.textContent = `${usdCount} lô USD`;
  if (kpiVndEl) kpiVndEl.textContent = `${totalVnd.toLocaleString('vi-VN')} ₫`;
  if (kpiVndSubEl) kpiVndSubEl.textContent = `${vndCount} lô VNĐ`;

  // Update tabs counts
  const counts = {
    ALL: items.length,
    DRAFT: 0,
    PAYMENT: 0,
    TRANSIT: 0,
    ARRIVED: 0,
    COMPLETED: 0
  };

  items.forEach(s => {
    const st = String(s.status ?? '').trim();
    if (['Draft', '0'].includes(st)) counts.DRAFT++;
    else if (['PendingPayment', 'Paid30', 'Paid70', '10', '11', '12'].includes(st)) counts.PAYMENT++;
    else if (['BookingRequested', 'BookingConfirmed', 'InTransit', 'PreparingDocuments', '1', '2', '3', '4'].includes(st)) counts.TRANSIT++;
    else if (['Arrived', 'CustomsProcessing', '5', '6'].includes(st)) counts.ARRIVED++;
    else if (['CustomsCleared', 'WarehouseStored', 'Completed', '7', '8'].includes(st)) counts.COMPLETED++;
  });

  ['ALL', 'DRAFT', 'PAYMENT', 'TRANSIT', 'ARRIVED', 'COMPLETED'].forEach(tab => {
    const el = document.getElementById(`tab-count-${tab}`);
    if (el) el.textContent = counts[tab] || 0;
  });
}

function exportShipmentsToExcel() {
  const items = getFilteredShipments();
  if (!items || items.length === 0) {
    showToast("Không có dữ liệu lô hàng để xuất", "warning");
    return;
  }

  const headers = [
    "Mã Lô Hàng",
    "Loại Hình",
    "Đối Tác",
    "Điều Kiện",
    "Tiền Tệ",
    "Sản Phẩm",
    "Số Lượng (KG)",
    "Invoice",
    "Tờ Khai HQ",
    "Container",
    "ETD",
    "ETA",
    "Tổng Giá Trị",
    "Trạng Thái"
  ];

  const rows = items.map(s => {
    const stMeta = getShipmentStatusMeta(s.status);
    const partnerName = s.supplierName || s.customerName || '';
    const prodNames = (s.productNames && s.productNames.length > 0) ? s.productNames.join('; ') : '';
    const invs = (s.invoiceNumbers && s.invoiceNumbers.length > 0) ? s.invoiceNumbers.join('; ') : '';
    const decls = (s.declarationNumbers && s.declarationNumbers.length > 0) ? s.declarationNumbers.join('; ') : '';
    const conts = (s.containerNumbers && s.containerNumbers.length > 0) ? s.containerNumbers.join('; ') : '';
    const etd = s.bookings?.[0]?.etd ? new Date(s.bookings[0].etd).toLocaleDateString('vi-VN') : '';
    const eta = s.expectedDate ? new Date(s.expectedDate).toLocaleDateString('vi-VN') : '';

    return [
      s.shipmentCode || '',
      s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu',
      partnerName,
      s.incoterms || s.deliveryTerm || '',
      s.currency || 'USD',
      prodNames,
      s.totalQuantity || 0,
      invs,
      decls,
      conts,
      etd,
      eta,
      s.totalValue || 0,
      stMeta.label
    ];
  });

  const csvContent = "\uFEFF" + [
    headers.map(h => `"${h.replace(/"/g, '""')}"`).join(","),
    ...rows.map(row => row.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(","))
  ].join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const fileName = `Danh_Sach_Lo_Hang_${currentShipmentFilter}_${new Date().toISOString().slice(0, 10)}.csv`;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Đã xuất ${items.length} lô hàng ra file Excel (CSV)!`, "success");
}

export async function renderShipments(container, filterType = 'All') {
  selectedId = null;
  selectedIds.clear();
  currentShipmentFilter = filterType;
  currentStatusTab = 'ALL';
  filterDateField = 'auto';
  filterYear = '';
  filterMonth = '';
  filterDateFrom = '';
  filterDateTo = '';
  currentPage = 1;

  let title = "Tất Cả Lô Hàng Xuất Nhập Khẩu";
  if (filterType === 'Import') title = "Lô Hàng Nhập Khẩu Sợi";
  if (filterType === 'Export') title = "Lô Hàng Xuất Khẩu Sợi";

  container.innerHTML = `
    <div class="shipments-page-wrapper">

      <!-- Toolbar Card -->
      <div class="shipments-toolbar-card">
        <div class="toolbar-left-actions">
          <button id="btnShipmentAdd" class="misa-btn misa-btn-primary">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
            Thêm mới
          </button>
          <button id="btnShipmentEdit" class="misa-btn misa-btn-default" disabled>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>
            Sửa
          </button>
          <button id="btnShipmentStatus" class="misa-btn misa-btn-default" disabled>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.59-9.21l-5.69 5.69"></path></svg>
            Đổi Trạng Thái
          </button>
          <button id="btnShipmentDelete" class="misa-btn misa-btn-default misa-btn-danger" disabled>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            Xóa
          </button>
          <div class="misa-toolbar-divider"></div>
          <button id="btnConfigureColumns" class="misa-btn misa-btn-default" title="Tùy chọn các cột hiển thị trong bảng">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
            Tùy chọn cột
          </button>
        </div>
        <div class="toolbar-right-actions">
          <div class="misa-search-box">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
            <input type="text" id="shipmentSearchInput" placeholder="Tìm kiếm...">
          </div>
          <button id="btnExportShipmentsExcel" class="misa-btn misa-btn-default" title="Xuất danh sách lô hàng ra Excel/CSV">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
            Xuất Excel
          </button>
          <button id="btnShipmentRefresh" class="misa-btn misa-btn-default" title="Nạp lại">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
            Nạp lại
          </button>
        </div>

        <!-- Date Range / Year / Month Filter Row -->
        <div class="shipments-date-filter-row">
          <div class="shipments-date-filter-controls">
            <span class="shipments-date-label">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              Thời gian:
            </span>
            <select id="shipmentDateField" class="shipments-filter-select" title="Chọn mốc ngày lọc">
              <option value="auto" selected>ETA / Tạo lô</option>
              <option value="eta">Ngày cập cảng (ETA)</option>
              <option value="etd">Ngày tàu chạy (ETD)</option>
              <option value="created">Ngày tạo lô</option>
            </select>
            <select id="shipmentYearFilter" class="shipments-filter-select" title="Chọn năm">
              <option value="">Tất cả năm</option>
            </select>
            <select id="shipmentMonthFilter" class="shipments-filter-select" title="Chọn tháng">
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
            <div class="shipments-range-group" title="Khoảng ngày (Từ ngày — Đến ngày)">
              <span>Từ</span>
              <input type="date" id="shipmentDateFrom" class="shipments-filter-date">
              <span>—</span>
              <span>Đến</span>
              <input type="date" id="shipmentDateTo" class="shipments-filter-date">
            </div>
            <button type="button" id="btnShipmentThisMonth" class="shipments-date-chip-btn" title="Lọc nhanh tháng hiện tại">Tháng này</button>
            <button type="button" id="btnShipmentResetDate" class="shipments-date-chip-btn is-reset" style="display:none;" title="Xóa bộ lọc ngày">Xóa lọc</button>
          </div>
          <div class="shipments-date-meta" id="shipmentDateFilterMeta">Toàn bộ thời gian</div>
        </div>
      </div>

      <!-- ETA Warning Strip -->
      <div id="shipmentEtaAlertBar" class="shipment-eta-banner" style="display:none;"></div>

      <!-- Table Card -->
      <div class="shipments-table-card">
        <div class="shipments-table-container">
          <table class="modern-shipment-table" id="shipmentsTable">
            <thead id="shipmentsThead"></thead>
            <tbody id="shipmentsTbody">
              <tr><td colspan="15" style="text-align:center; padding: 32px; color: #64748b;">Đang tải danh sách lô hàng...</td></tr>
            </tbody>
          </table>
        </div>
        <div class="shipments-pagination-bar">
          <div class="shipments-pagination-info" id="shipmentPaginationText">Tổng số: <strong>0</strong></div>
          <div class="shipments-pagination-right">
            <div class="shipments-page-size-select">
              <span>Số dòng/trang</span>
              <select id="shipmentPageSizeSelect">
                <option value="10" ${pageSize === 10 ? 'selected' : ''}>10</option>
                <option value="20" ${pageSize === 20 ? 'selected' : ''}>20</option>
                <option value="50" ${pageSize === 50 ? 'selected' : ''}>50</option>
                <option value="100" ${pageSize === 100 ? 'selected' : ''}>100</option>
              </select>
            </div>
            <div class="shipments-pagination-controls" id="shipmentPaginationControls"></div>
          </div>
        </div>
      </div>
    </div>
  `;

  setupShipmentEvents();
  await loadShipmentsData(currentShipmentFilter);
}

async function loadShipmentsData(filterType = currentShipmentFilter) {
  try {
    currentShipmentFilter = filterType;
    const res = await api.get("/api/shipments?pageSize=500");
    let items = res.data.items || [];

    if (currentShipmentFilter && currentShipmentFilter !== 'All') {
      items = items.filter(s => s.type?.toLowerCase() === currentShipmentFilter.toLowerCase());
    }
    shipmentsList = items;

    // Giữ trạng thái chọn hàng hoặc reset nếu không còn tồn tại
    for (const id of Array.from(selectedIds)) {
      if (!shipmentsList.some(s => s.id === id)) selectedIds.delete(id);
    }
    selectedId = selectedIds.size === 1 ? Array.from(selectedIds)[0] : null;
    updateShipmentToolbarStates();

    updateKpiCards(shipmentsList);
    updateEtaAlertBar(shipmentsList);
    populateShipmentYearOptions();
    applyShipmentFilters();
  } catch (err) {
    // Handled
  }
}

function getShipmentEtaWarning(s) {
  const st = String(s?.status ?? '').trim();
  const isDone = st === 'Completed' || st === 'Cancelled' || st === '8' || st === '9';
  if (!s?.expectedDate) {
    if (isDone) return { level: 'normal', badge: '---', hint: '', dateStr: '' };
    return {
      level: 'missing',
      badge: 'Chưa có ETA',
      hint: 'Lô hàng chưa cập nhật ngày dự kiến cập cảng (ETA)',
      dateStr: ''
    };
  }
  const etaDate = new Date(s.expectedDate);
  if (Number.isNaN(etaDate.getTime())) {
    return { level: 'missing', badge: 'Chưa có ETA', hint: 'Ngày ETA không hợp lệ', dateStr: '' };
  }
  const dateStr = etaDate.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  if (isDone) {
    return { level: 'normal', badge: dateStr, hint: 'Đã hoàn tất', dateStr };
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
      dateStr
    };
  }
  if (diffDays === 0) {
    return {
      level: 'today',
      diffDays,
      badge: 'Cập cảng hôm nay',
      hint: `Dự kiến cập cảng HÔM NAY (${dateStr})`,
      dateStr
    };
  }
  if (diffDays === 1) {
    return {
      level: 'soon',
      diffDays,
      badge: 'Cập cảng ngày mai',
      hint: `Sắp cập cảng ngày mai (${dateStr})`,
      dateStr
    };
  }
  if (diffDays <= 3) {
    return {
      level: 'soon',
      diffDays,
      badge: `Còn ${diffDays} ngày`,
      hint: `Sắp cập cảng sau ${diffDays} ngày (${dateStr})`,
      dateStr
    };
  }
  return { level: 'normal', diffDays, badge: dateStr, hint: `Còn ${diffDays} ngày (${dateStr})`, dateStr };
}

function updateEtaAlertBar(items) {
  const bar = document.getElementById('shipmentEtaAlertBar');
  if (!bar) return;
  const missingList = [];
  const urgentList = [];
  (items || []).forEach(s => {
    const meta = getShipmentEtaWarning(s);
    if (meta.level === 'missing') missingList.push({ s, meta });
    else if (meta.level === 'overdue' || meta.level === 'today' || meta.level === 'soon') urgentList.push({ s, meta });
  });

  if (missingList.length === 0 && urgentList.length === 0) {
    bar.style.display = 'none';
    bar.innerHTML = '';
    return;
  }

  const chips = [
    ...urgentList.slice(0, 6).map(({ s, meta }) => `
      <button type="button" class="eta-banner-chip ${meta.level === 'overdue' || meta.level === 'today' ? 'is-danger' : 'is-warn'}" onclick="window.appNavigateTo('shipment-detail', '${s.id}')" title="${escapeHtml(meta.hint)}">
        <strong>${escapeHtml(s.shipmentCode)}</strong> · ${escapeHtml(meta.badge)}
      </button>
    `),
    ...missingList.slice(0, 4).map(({ s }) => `
      <button type="button" class="eta-banner-chip is-missing" onclick="window.appNavigateTo('shipment-detail', '${s.id}')" title="Chưa nhập ngày ETA — bấm để mở lô hàng">
        <strong>${escapeHtml(s.shipmentCode)}</strong> · Chưa có ETA
      </button>
    `)
  ].join('');

  const summaryParts = [];
  if (urgentList.length > 0) summaryParts.push(`<strong>${urgentList.length}</strong> lô sắp cập cảng / quá ETA`);
  if (missingList.length > 0) summaryParts.push(`<strong>${missingList.length}</strong> lô chưa cập nhật ETA`);

  bar.style.display = 'flex';
  bar.innerHTML = `
    <div class="eta-banner-left">
      <span class="eta-banner-dot"></span>
      <span>Cảnh báo lịch tàu: ${summaryParts.join(' · ')}</span>
    </div>
    <div class="eta-banner-chips">
      ${chips}
      <button type="button" class="eta-banner-link" onclick="window.appNavigateTo('system-notifications')">Trung tâm thông báo →</button>
    </div>
  `;
}

function renderShipmentsTable(items) {
  const thead = document.getElementById("shipmentsThead");
  const tbody = document.getElementById("shipmentsTbody");
  if (!tbody || !thead) return;

  const cols = getActiveColumns();

  // 1. Build Thead (Cố định 2 cột đầu & 1 cột cuối)
  let theadHtml = `<tr>
    <th class="shipment-freeze-1" style="width: 38px; min-width: 38px; max-width: 38px; text-align:center;"><input type="checkbox" id="checkAllShipments" style="cursor:pointer;accent-color:#2563eb"></th>
    <th class="shipment-freeze-2" style="width: 148px; min-width: 148px;">Mã lô hàng</th>
  `;
  if (cols.type) theadHtml += `<th style="width: 88px; min-width: 88px;">Loại hình</th>`;
  if (cols.partner) theadHtml += `<th style="width: 175px; min-width: 165px; max-width: 210px;">Đối tác</th>`;
  if (cols.products) theadHtml += `<th style="width: 225px; min-width: 195px; max-width: 250px;">Hàng hóa</th>`;
  if (cols.quantity) theadHtml += `<th style="width: 112px; min-width: 112px; text-align:right;">Khối lượng (KG)</th>`;
  if (cols.invoices) theadHtml += `<th style="width: 115px; min-width: 115px;">Số Invoice</th>`;
  if (cols.declarations) theadHtml += `<th style="width: 128px; min-width: 128px;">Tờ khai HQ</th>`;
  if (cols.containers) theadHtml += `<th style="width: 105px; min-width: 105px;">Container</th>`;
  if (cols.etd) theadHtml += `<th style="width: 92px; min-width: 92px;">ETD</th>`;
  if (cols.eta) theadHtml += `<th style="width: 104px; min-width: 104px;">ETA</th>`;
  if (cols.value) theadHtml += `<th style="width: 125px; min-width: 125px; text-align:right;">Tổng giá trị</th>`;
  if (cols.status) theadHtml += `<th style="width: 135px; min-width: 135px;">Trạng thái</th>`;
  theadHtml += `<th class="shipment-freeze-actions" style="width: 130px; min-width: 130px; max-width: 130px; text-align:center;">Thao tác</th></tr>`;
  thead.innerHTML = theadHtml;

  // 2. Build Tbody (Client-side Pagination)
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;

  if (total === 0) {
    tbody.innerHTML = `<tr><td colspan="15" style="text-align:center; padding: 48px 16px; color: #64748b;">
      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="opacity:.3;margin-bottom:10px"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
      <div style="font-weight: 600; font-size: 14px; color: #334155;">Không tìm thấy lô hàng nào phù hợp</div>
      <div style="font-size: 12px; color: #94a3b8; margin-top: 4px;">Thử thay đổi từ khóa tìm kiếm hoặc chọn tab trạng thái khác</div>
    </td></tr>`;
    const pagText = document.getElementById("shipmentPaginationText");
    if (pagText) pagText.innerHTML = `Tổng số: <strong>0</strong>`;
    renderShipmentPagination(0);
    return;
  }

  const startIdx = (currentPage - 1) * pageSize;
  const pageItems = items.slice(startIdx, startIdx + pageSize);

  tbody.innerHTML = pageItems.map(s => {
    const isVnd = String(s.currency || '').toUpperCase() === 'VND';
    const curr = isVnd ? 'VND' : 'USD';
    const stMeta = getShipmentStatusMeta(s.status);

    // Read latest timeline note; ưu tiên trạng thái thực tế trong DB khi đã cập nhật khỏi Bản nháp
    const tlEntries = (() => {
      try { return JSON.parse(localStorage.getItem(`xnk_timeline_${s.id}`) || '[]'); } catch { return []; }
    })();
    const latestText = tlEntries.length > 0 ? tlEntries[tlEntries.length - 1].text : null;
    const isDraftStatus = !s.status || s.status === 'Draft' || s.status === '0';
    const statusLabel = (!isDraftStatus || !latestText) ? stMeta.label : latestText;
    const statusDisplay = statusLabel.length > 22 ? statusLabel.slice(0, 22) + '…' : statusLabel;

    const partnerName = s.supplierName || s.customerName || '---';
    const incoterm = s.incoterms || s.deliveryTerm || (s.type === 'Export' ? 'FOB' : 'CIF');

    const productList = (s.productNames && s.productNames.length > 0)
      ? s.productNames
      : (s.items?.length ? [...new Set(s.items.map(i => i.productName).filter(Boolean))] : []);
    const primaryProduct = productList[0] || '---';
    const extraProductCount = Math.max(0, productList.length - 1);
    const productTooltip = productList.length > 0
      ? productList.map((p, idx) => `${idx + 1}. ${p}`).join('\n')
      : '---';

    // Invoices
    let invoiceHtml = `<span class="doc-empty">---</span>`;
    if (s.invoiceNumbers && s.invoiceNumbers.length > 0) {
      invoiceHtml = s.invoiceNumbers.map(inv => `<span class="doc-pill invoice-pill" title="Invoice: ${inv}">${inv}</span>`).join(' ');
    }

    // Customs Declarations
    let declHtml = `<span class="doc-empty">---</span>`;
    if (s.declarationNumbers && s.declarationNumbers.length > 0) {
      declHtml = s.declarationNumbers.map(d => `<span class="doc-pill decl-pill" title="Tờ khai HQ: ${d}">${d}</span>`).join(' ');
    }

    // Containers
    let contHtml = `<span class="doc-empty">---</span>`;
    if (s.containerNumbers && s.containerNumbers.length > 0) {
      contHtml = s.containerNumbers.map(c => `<span class="doc-pill cont-pill" title="Số Cont: ${c}">${c}</span>`).join(' ');
    }

    // ETD
    const storedEtd = localStorage.getItem(`xnk_shipment_etd_${s.id}`);
    const effectiveEtd = storedEtd || s.bookings?.[0]?.etd || s.etd || null;
    const etdText = effectiveEtd ? new Date(effectiveEtd).toLocaleDateString('vi-VN') : '---';

    // ETA (cảnh báo thiếu ETA, sắp cập cảng, quá hạn)
    const etaWarn = getShipmentEtaWarning(s);
    let etaBadge = `<span class="doc-empty">---</span>`;
    if (etaWarn.level === 'missing') {
      etaBadge = `<span class="eta-alert-pill eta-missing" title="${escapeHtml(etaWarn.hint)}">Chưa có ETA</span>`;
    } else if (etaWarn.level === 'overdue' || etaWarn.level === 'today') {
      etaBadge = `<div class="eta-cell-wrap" title="${escapeHtml(etaWarn.hint)}"><span class="eta-date-sub">${etaWarn.dateStr}</span><span class="eta-alert-pill eta-danger">${escapeHtml(etaWarn.badge)}</span></div>`;
    } else if (etaWarn.level === 'soon') {
      etaBadge = `<div class="eta-cell-wrap" title="${escapeHtml(etaWarn.hint)}"><span class="eta-date-sub">${etaWarn.dateStr}</span><span class="eta-alert-pill eta-warn">${escapeHtml(etaWarn.badge)}</span></div>`;
    } else if (etaWarn.dateStr) {
      etaBadge = `<span class="eta-plain" title="${escapeHtml(etaWarn.hint)}">${etaWarn.dateStr}</span>`;
    }

    const rawSt = String(s.status || '').trim();
    const isCompletedRow = rawSt === 'Completed' || rawSt === '8';
    const isCancelledRow = rawSt === 'Cancelled' || rawSt === '9';
    const isIncompleteRow = !isCompletedRow && !isCancelledRow;

    let rowHtml = `
    <tr data-id="${s.id}" class="shipment-main-row ${isIncompleteRow ? 'is-incomplete' : 'is-completed'} ${selectedIds.has(s.id) ? 'selected' : ''}">
      <!-- Cột 1 cố định: Checkbox -->
      <td class="shipment-freeze-1" style="text-align:center;">
        <input type="checkbox" class="row-checkbox" value="${s.id}" ${selectedIds.has(s.id) ? 'checked' : ''} style="cursor:pointer;accent-color:#2563eb" onclick="event.stopPropagation();">
      </td>

      <!-- Cột 2 cố định: Mã Lô Hàng + Nút Expand -->
      <td class="shipment-freeze-2">
        <div class="shipment-code-cell">
          <span class="expand-btn expand-chevron" id="expand-icon-${s.id}" title="Mở rộng chi tiết lô hàng">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
          </span>
          <a href="javascript:void(0)" onclick="window.appNavigateTo('shipment-detail', '${s.id}')" class="shipment-code-badge" title="Nhấn để xem toàn bộ hồ sơ chi tiết">
            ${s.shipmentCode}
          </a>
        </div>
      </td>
    `;

    if (cols.type) {
      const isExp = s.type === 'Export';
      rowHtml += `<td><span class="erp-list-type-badge ${isExp ? 'is-export' : 'is-import'}">${isExp ? 'Xuất khẩu' : 'Nhập khẩu'}</span></td>`;
    }

    if (cols.partner) {
      const metaParts = [incoterm, curr, s.originCountry].filter(Boolean).map(escapeHtml);
      rowHtml += `<td>
        <div class="partner-cell">
          <div class="partner-name" title="${escapeHtml(partnerName)}">${escapeHtml(partnerName)}</div>
          <div class="partner-meta">${metaParts.join(' · ')}</div>
        </div>
      </td>`;
    }

    if (cols.products) {
      rowHtml += `<td>
        <div class="product-cell" title="${escapeHtml(productTooltip)}">
          <div class="product-main-name">${escapeHtml(primaryProduct)}</div>
          ${extraProductCount > 0 ? `<span class="product-more-pill">+${extraProductCount} mặt hàng khác</span>` : ''}
        </div>
      </td>`;
    }

    if (cols.quantity) {
      rowHtml += `<td class="qty-cell">
        <span>${Number(s.totalQuantity || 0).toLocaleString('vi-VN')}</span>
        <span class="qty-unit">kg</span>
      </td>`;
    }

    if (cols.invoices) {
      rowHtml += `<td>${invoiceHtml}</td>`;
    }

    if (cols.declarations) {
      rowHtml += `<td>${declHtml}</td>`;
    }

    if (cols.containers) {
      rowHtml += `<td>${contHtml}</td>`;
    }

    if (cols.etd) {
      rowHtml += `<td style="color:#64748b; font-size:12px; font-family:monospace;">${etdText}</td>`;
    }

    if (cols.eta) {
      rowHtml += `<td>${etaBadge}</td>`;
    }

    if (cols.value) {
      rowHtml += `<td style="text-align:right;">${formatShipmentValue(s.totalValue, s.currency)}</td>`;
    }

    if (cols.status) {
      rowHtml += `<td>
        <span class="status-badge ${stMeta.cls}" title="${escapeHtml(statusLabel)}">
          <span class="status-dot" style="background:${stMeta.dot};"></span>
          <span>${escapeHtml(statusDisplay)}</span>
        </span>
      </td>`;
    }

    rowHtml += `
      <td class="shipment-freeze-actions" style="text-align:center;">
        <div class="misa-row-actions">
          ${isCompletedRow ? `
            <button type="button" class="misa-row-link is-unlock" title="Mở khóa lô hàng đã chốt sổ" onclick="window.xnkUnlockShipment('${s.id}')">Mở khóa</button>
          ` : `
            <button type="button" class="misa-row-link" title="Chỉnh sửa lô hàng" onclick="window.xnkEditShipment('${s.id}')">Sửa</button>
          `}
          <span class="misa-row-sep"></span>
          <button type="button" class="misa-row-link" title="Xem chi tiết lô hàng" onclick="window.appNavigateTo('shipment-detail', '${s.id}')">Xem</button>
          <button type="button" class="misa-row-more-btn" title="Thao tác khác" onclick="window.xnkToggleRowActionMenu(event, '${s.id}', ${isCompletedRow})">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="6 9 12 15 18 9"/></svg>
          </button>
        </div>
      </td>
    </tr>
    <!-- Hidden Expandable Row -->
    <tr id="expand-row-${s.id}" class="expand-row" style="display:none;">
      <td colspan="15" style="padding: 0;">
        <div class="expand-drawer-container" id="expand-content-${s.id}">
          <div style="text-align:center; padding: 20px; color: #64748b;">Đang tải chi tiết lô hàng...</div>
        </div>
      </td>
    </tr>
    `;
    return rowHtml;
  }).join('');

  const start = startIdx + 1;
  const end = Math.min(startIdx + pageSize, total);
  const pagText = document.getElementById("shipmentPaginationText");
  if (pagText) {
    pagText.innerHTML = `Tổng số: <strong>${total.toLocaleString('vi-VN')}</strong>`;
    pagText.title = `Đang hiển thị ${start}–${end} trong tổng số ${total} bản ghi`;
  }
  renderShipmentPagination(totalPages);

  tbody.querySelectorAll(".shipment-main-row").forEach(tr => {
    tr.addEventListener("click", (e) => {
      if (e.target.closest("button") || e.target.closest("a") || e.target.closest(".row-checkbox")) return;
      if (e.target.closest('.expand-btn')) {
        toggleExpandRow(tr.getAttribute("data-id"));
        return;
      }
      selectShipmentRow(tr.getAttribute("data-id"));
    });
  });

  const syncCheckAllState = () => {
    const chk = document.getElementById("checkAllShipments");
    if (!chk) return;
    chk.checked = pageItems.length > 0 && pageItems.every(s => selectedIds.has(s.id));
    chk.indeterminate = !chk.checked && pageItems.some(s => selectedIds.has(s.id));
  };

  tbody.querySelectorAll(".row-checkbox").forEach(cb => {
    cb.addEventListener("change", function () {
      const id = this.value;
      const tr = this.closest("tr.shipment-main-row");
      if (this.checked) {
        selectedIds.add(id);
        if (tr) tr.classList.add("selected");
      } else {
        selectedIds.delete(id);
        if (tr) tr.classList.remove("selected");
      }
      selectedId = selectedIds.size === 1 ? Array.from(selectedIds)[0] : null;
      syncCheckAllState();
      updateShipmentToolbarStates();
    });
  });

  const checkAll = document.getElementById("checkAllShipments");
  if (checkAll) {
    syncCheckAllState();
    checkAll.addEventListener("change", (e) => {
      const isChecked = e.target.checked;
      pageItems.forEach(s => {
        if (isChecked) selectedIds.add(s.id);
        else selectedIds.delete(s.id);
      });
      tbody.querySelectorAll("tr.shipment-main-row").forEach(tr => {
        const id = tr.getAttribute("data-id");
        const on = selectedIds.has(id);
        tr.classList.toggle("selected", on);
        const cb = tr.querySelector(".row-checkbox");
        if (cb) cb.checked = on;
      });
      selectedId = selectedIds.size === 1 ? Array.from(selectedIds)[0] : null;
      syncCheckAllState();
      updateShipmentToolbarStates();
    });
  }
}

function getShipmentPageRange(cur, totalPages) {
  if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1);
  if (cur <= 3) return [1, 2, 3, '…', totalPages];
  if (cur >= totalPages - 2) return [1, '…', totalPages - 2, totalPages - 1, totalPages];
  return [1, '…', cur - 1, cur, cur + 1, '…', totalPages];
}

function renderShipmentPagination(totalPages) {
  const ctrl = document.getElementById("shipmentPaginationControls");
  if (!ctrl) return;

  if (totalPages <= 0) {
    ctrl.innerHTML = '';
    return;
  }

  const iconFirst = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 18L12 12L18 6"/><path d="M6 6v12"/></svg>`;
  const iconPrev = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>`;
  const iconNext = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`;
  const iconLast = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18l6-6-6-6"/><path d="M18 6v12"/></svg>`;

  let html = `
    <button type="button" class="shipments-pg-btn is-nav" data-page="1" ${currentPage === 1 ? 'disabled' : ''} title="Trang đầu">${iconFirst}</button>
    <button type="button" class="shipments-pg-btn is-nav" data-page="${currentPage - 1}" ${currentPage === 1 ? 'disabled' : ''} title="Trang trước">${iconPrev}</button>
  `;
  getShipmentPageRange(currentPage, totalPages).forEach(p => {
    if (p === '…') {
      html += `<span class="shipments-pg-ellipsis">...</span>`;
    } else {
      html += `<button type="button" class="shipments-pg-btn${p === currentPage ? ' active' : ''}" data-page="${p}">${p}</button>`;
    }
  });
  html += `
    <button type="button" class="shipments-pg-btn is-nav" data-page="${currentPage + 1}" ${currentPage >= totalPages ? 'disabled' : ''} title="Trang sau">${iconNext}</button>
    <button type="button" class="shipments-pg-btn is-nav" data-page="${totalPages}" ${currentPage >= totalPages ? 'disabled' : ''} title="Trang cuối">${iconLast}</button>
  `;
  ctrl.innerHTML = html;

  ctrl.querySelectorAll("[data-page]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      const targetPage = parseInt(btn.dataset.page, 10);
      if (Number.isNaN(targetPage) || targetPage === currentPage) return;
      currentPage = targetPage;
      document.querySelector('.shipments-table-container')?.scrollTo({ top: 0 });
      renderShipmentsTable(getFilteredShipments());
    });
  });
}

// Live-update cột Trạng Thái khi có entry timeline mới
window.addEventListener('xnk:timeline-updated', (e) => {
  const { shipmentId } = e.detail || {};
  if (!shipmentId) return;
  const mainRow = document.querySelector(`tr[data-id="${shipmentId}"].shipment-main-row`);
  if (!mainRow) return;
  const tlEntries = (() => {
    try { return JSON.parse(localStorage.getItem(`xnk_timeline_${shipmentId}`) || '[]'); } catch { return []; }
  })();
  const latestText = tlEntries.length > 0 ? tlEntries[tlEntries.length - 1].text : null;
  const cells = mainRow.querySelectorAll('td');
  const statusCell = cells[cells.length - 2];
  if (!statusCell || !latestText) return;
  const MAX = 22;
  const display = latestText.length > MAX ? latestText.slice(0, MAX) + '…' : latestText;
  statusCell.innerHTML = `<span class="status-badge status-prep" title="${escapeHtml(latestText)}">
    <span class="status-dot" style="background:#f59e0b;"></span>
    <span>${escapeHtml(display)}</span>
  </span>`;
});

function updateShipmentToolbarStates() {
  const count = selectedIds.size;
  const editBtn = document.getElementById("btnShipmentEdit");
  const statusBtn = document.getElementById("btnShipmentStatus");
  const deleteBtn = document.getElementById("btnShipmentDelete");
  if (editBtn) editBtn.disabled = count !== 1;
  if (statusBtn) statusBtn.disabled = count !== 1;
  if (deleteBtn) deleteBtn.disabled = count === 0;
}

function selectShipmentRow(id) {
  selectedIds.clear();
  if (id) selectedIds.add(id);
  selectedId = id || null;
  const tbody = document.getElementById("shipmentsTbody");
  if (!tbody) return;

  tbody.querySelectorAll("tr.shipment-main-row").forEach(tr => {
    const isCur = tr.getAttribute("data-id") === id;
    tr.classList.toggle("selected", isCur);
    const cb = tr.querySelector(".row-checkbox");
    if (cb) cb.checked = isCur;
  });

  updateShipmentToolbarStates();
}

function setupShipmentEvents() {
  document.getElementById("btnShipmentRefresh")?.addEventListener("click", () => loadShipmentsData(currentShipmentFilter));
  document.getElementById("btnExportShipmentsExcel")?.addEventListener("click", () => exportShipmentsToExcel());
  document.getElementById("btnShipmentAdd")?.addEventListener("click", () => openShipmentForm(null));
  document.getElementById("btnShipmentEdit")?.addEventListener("click", () => {
    if (selectedId) openShipmentForm(selectedId);
  });
  document.getElementById("btnShipmentDelete")?.addEventListener("click", async () => {
    const ids = Array.from(selectedIds);
    const lockedItems = ids
      .map(id => shipmentsList.find(x => x.id === id))
      .filter(s => s && (s.status === 'Completed' || String(s.status) === '8'));
    if (lockedItems.length > 0) {
      const codes = lockedItems.map(s => s.shipmentCode).filter(Boolean).join(', ');
      showToast(`Lô hàng đã hoàn thành (đã chốt sổ) không thể xóa: ${codes}. Vui lòng mở khóa trước khi xóa.`, "warning");
      return;
    }
    if (ids.length === 1) {
      deleteShipment(ids[0]);
    } else if (ids.length > 1) {
      const confirmed = await showConfirm({
        title: 'Xóa Lô Hàng',
        message: `Bạn có chắc chắn muốn xóa ${ids.length} lô hàng đã chọn không? Hành động này không thể hoàn tác.`,
        type: 'danger',
        confirmText: '✔ Xóa',
        cancelText: 'Hủy bỏ'
      });
      if (!confirmed) return;
      try {
        for (const id of ids) {
          await api.delete(`/api/shipments/${id}`);
        }
        showToast(`Đã xóa ${ids.length} lô hàng thành công!`, "success");
        selectedIds.clear();
        selectedId = null;
        await loadShipmentsData(currentShipmentFilter);
      } catch (err) { }
    }
  });
  document.getElementById("btnShipmentStatus")?.addEventListener("click", () => {
    if (selectedId) openStatusModal(selectedId);
  });
  document.getElementById("btnConfigureColumns")?.addEventListener("click", () => {
    openColumnConfigModal();
  });

  // Quick Status Tabs
  document.querySelectorAll('#shipmentsStatusTabs .misa-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#shipmentsStatusTabs .misa-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentStatusTab = btn.getAttribute('data-tab') || 'ALL';
      currentPage = 1;
      renderShipmentsTable(getFilteredShipments());
    });
  });

  // Real-time table search filtering
  document.getElementById("shipmentSearchInput")?.addEventListener("input", () => {
    applyShipmentFilters({ resetPage: true });
  });

  // Date Field / Year / Month / Range Date Filters
  const dateFieldEl = document.getElementById("shipmentDateField");
  const yearEl = document.getElementById("shipmentYearFilter");
  const monthEl = document.getElementById("shipmentMonthFilter");
  const fromEl = document.getElementById("shipmentDateFrom");
  const toEl = document.getElementById("shipmentDateTo");

  const syncRangeFromYearMonth = () => {
    if (filterYear && filterMonth) {
      const lastDay = new Date(Number(filterYear), Number(filterMonth), 0).getDate();
      filterDateFrom = `${filterYear}-${filterMonth}-01`;
      filterDateTo = `${filterYear}-${filterMonth}-${String(lastDay).padStart(2, '0')}`;
    } else if (filterYear) {
      filterDateFrom = `${filterYear}-01-01`;
      filterDateTo = `${filterYear}-12-31`;
    } else {
      filterDateFrom = '';
      filterDateTo = '';
    }
    if (fromEl) fromEl.value = filterDateFrom;
    if (toEl) toEl.value = filterDateTo;
  };

  dateFieldEl?.addEventListener("change", (e) => {
    filterDateField = e.target.value || 'auto';
    applyShipmentFilters({ resetPage: true });
  });

  yearEl?.addEventListener("change", (e) => {
    filterYear = e.target.value || '';
    syncRangeFromYearMonth();
    applyShipmentFilters({ resetPage: true });
  });

  monthEl?.addEventListener("change", (e) => {
    filterMonth = e.target.value || '';
    syncRangeFromYearMonth();
    applyShipmentFilters({ resetPage: true });
  });

  const onManualRangeChange = () => {
    filterDateFrom = fromEl?.value || '';
    filterDateTo = toEl?.value || '';
    filterYear = '';
    filterMonth = '';
    if (yearEl) yearEl.value = '';
    if (monthEl) monthEl.value = '';
    applyShipmentFilters({ resetPage: true });
  };
  fromEl?.addEventListener("change", onManualRangeChange);
  toEl?.addEventListener("change", onManualRangeChange);

  document.getElementById("btnShipmentThisMonth")?.addEventListener("click", () => {
    const now = new Date();
    filterYear = String(now.getFullYear());
    filterMonth = String(now.getMonth() + 1).padStart(2, '0');
    if (yearEl) yearEl.value = filterYear;
    if (monthEl) monthEl.value = filterMonth;
    syncRangeFromYearMonth();
    applyShipmentFilters({ resetPage: true });
  });

  document.getElementById("btnShipmentResetDate")?.addEventListener("click", () => {
    filterDateField = 'auto';
    filterYear = '';
    filterMonth = '';
    filterDateFrom = '';
    filterDateTo = '';
    if (dateFieldEl) dateFieldEl.value = 'auto';
    if (yearEl) yearEl.value = '';
    if (monthEl) monthEl.value = '';
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';
    applyShipmentFilters({ resetPage: true });
  });

  // Page size selector
  document.getElementById("shipmentPageSizeSelect")?.addEventListener("change", (e) => {
    const nextSize = parseInt(e.target.value, 10);
    if (!Number.isNaN(nextSize) && nextSize > 0) {
      pageSize = nextSize;
      localStorage.setItem('xnk_shipment_page_size_v2', String(pageSize));
      currentPage = 1;
      renderShipmentsTable(getFilteredShipments());
    }
  });
}

function openColumnConfigModal() {
  const currentCols = getActiveColumns();
  const content = `
    <div style="padding: 10px 0;">
      <p style="font-size: 13px; color: #64748b; margin-bottom: 16px;">
        Chọn các cột nghiệp vụ bạn muốn hiển thị trên danh sách tổng quan lô hàng.
      </p>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px 16px; margin-bottom: 20px;">
        ${COLUMN_CONFIG.map(c => `
          <label style="display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; padding: 6px 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px;">
            <input type="checkbox" id="col-check-${c.id}" ${currentCols[c.id] ? 'checked' : ''} style="accent-color: var(--amis-green);">
            <span style="font-weight: 500; color: #1e293b;">${c.label}</span>
          </label>
        `).join('')}
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #e2e8f0; padding-top: 14px;">
        <button type="button" class="btn btn-default btn-sm" id="btnResetCols">Mặc định</button>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-default" onclick="closeModal()">Hủy</button>
          <button type="button" class="btn btn-primary" id="btnSaveCols">Lưu thiết lập</button>
        </div>
      </div>
    </div>
  `;

  openModal('Tùy Chọn Cột Hiển Thị Lô Hàng', content);

  document.getElementById('btnResetCols')?.addEventListener('click', () => {
    COLUMN_CONFIG.forEach(c => {
      const el = document.getElementById(`col-check-${c.id}`);
      if (el) el.checked = c.default;
    });
  });

  document.getElementById('btnSaveCols')?.addEventListener('click', () => {
    const updated = {};
    COLUMN_CONFIG.forEach(c => {
      const el = document.getElementById(`col-check-${c.id}`);
      updated[c.id] = el ? el.checked : c.default;
    });
    saveActiveColumns(updated);
    closeModal();
    renderShipmentsTable(getFilteredShipments());
    showToast("Đã lưu cấu hình cột hiển thị!", "success");
  });
}

// ==================== SHIPMENT FORM ====================
export function setShipmentFilterContext(type) {
  currentShipmentFilter = type || 'Import';
}

export function openShipmentForm(id) {
  window.appNavigateTo('shipment-form', id);
}
window.xnkEditShipment = openShipmentForm;

window.xnkCloneShipment = async function (id) {
  let src = shipmentsList.find(x => x.id === id);
  if (!src) {
    try {
      src = (await api.get(`/api/shipments/${id}`)).data;
    } catch (e) {
      showToast('Không thể tải thông tin lô hàng để nhân bản', 'error');
      return;
    }
  }
  if (!src) return;
  sessionStorage.setItem('xnk_shipment_clone', JSON.stringify({
    sourceCode: src.shipmentCode || '',
    type: src.type || 'Import',
    currency: src.currency || 'USD',
    supplierId: src.supplierId || '',
    customerId: src.customerId || '',
    contactPerson: src.contactPerson || '',
    deliveryTerm: src.deliveryTerm || '',
    portOfLoading: src.portOfLoading || '',
    portOfDischarge: src.portOfDischarge || '',
    notes: src.notes || ''
  }));
  showToast(`Đang nhân bản thông tin từ lô ${src.shipmentCode}. Vui lòng nhập mã lô mới và chọn sản phẩm!`, 'info');
  openShipmentForm();
};


// renderShipmentForm đã được tách gọn sang ./shipmentForm.js

// ==================== STATUS MODAL ====================
window.xnkStatusShipment = openStatusModal;
async function openStatusModal(id) {
  let s = shipmentsList.find(x => x.id === id);
  if (!s) {
    try {
      s = (await api.get(`/api/shipments/${id}`)).data;
    } catch (e) {
      showToast("Lỗi khi tải thông tin lô hàng", "error"); return;
    }
  }

  window.openModal();

  const title = document.getElementById("modalTitle");
  const tabs = document.getElementById("modalTabs");
  const body = document.getElementById("modalBody");
  const footer = document.getElementById("modalFooter");

  if (tabs) tabs.style.display = "none";
  title.innerHTML = `🔄 Chuyển Trạng Thái: <strong>${escapeHtml(s.shipmentCode)}</strong>`;

  body.innerHTML = `
    <div style="padding: 10px 0;">
      <label class="form-label required" style="font-weight: 600; font-size: 13px; margin-bottom: 6px; display:block;">Chọn Trạng Thái Nghiệp Vụ</label>
      <select id="newStatusSelect" class="form-select" style="font-size: 13.5px; padding: 8px 10px; width: 100%;">
        <optgroup label="Quy trình Vận tải & Logistics">
          <option value="Draft">Bản nháp (Draft)</option>
          <option value="PreparingDocuments">Chuẩn bị chứng từ</option>
          <option value="BookingRequested">Yêu cầu Booking hãng tàu</option>
          <option value="BookingConfirmed">Đã xác nhận Booking</option>
          <option value="InTransit">Đang vận chuyển trên biển</option>
          <option value="Arrived">Đã cập cảng đích</option>
          <option value="CustomsProcessing">Đang làm thủ tục hải quan</option>
          <option value="CustomsCleared">Đã thông quan hải quan</option>
          <option value="Completed">Đã hoàn thành / Nhập kho</option>
        </optgroup>
        <optgroup label="Thanh toán & Nghiệp vụ kế toán">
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
  `;

  footer.innerHTML = `
    <button type="button" class="btn btn-default" onclick="window.closeModal()">Hủy</button>
    <button type="button" id="btnUpdateStatusConfirm" class="btn btn-primary">Xác nhận cập nhật</button>
  `;

  document.getElementById("newStatusSelect").value = s.status;

  document.getElementById("btnUpdateStatusConfirm").onclick = async () => {
    const select = document.getElementById("newStatusSelect");
    const newStatus = select.value;
    try {
      await api.patch(`/api/shipments/${id}/status`, { status: newStatus });

      const statusText = select.options[select.selectedIndex].text;
      const currentUser = (() => { try { return JSON.parse(localStorage.getItem('xnk_user') || '{}').username || 'admin'; } catch { return 'admin'; } })();
      const entries = (() => { try { return JSON.parse(localStorage.getItem('xnk_timeline_' + id) || '[]'); } catch { return []; } })();
      entries.push({ id: Date.now().toString(), text: statusText, ts: new Date().toLocaleString('vi-VN'), by: currentUser });
      localStorage.setItem('xnk_timeline_' + id, JSON.stringify(entries));

      showToast("Cập nhật trạng thái lô hàng thành công!");
      window.closeModal();
      await loadShipmentsData(currentShipmentFilter);
      window.refreshNotificationBadge?.();
    } catch (err) {
      // Handled
    }
  };
}

// ==================== MISA FLOATING ROW ACTION MENU & UNLOCK ====================
let _rowMenuCleanup = null;
function closeRowActionMenu() {
  if (_rowMenuCleanup) {
    _rowMenuCleanup();
    _rowMenuCleanup = null;
  }
  const existing = document.getElementById('xnkRowActionMenu');
  if (existing) existing.remove();
  document.querySelectorAll('.misa-row-more-btn.is-open').forEach(b => b.classList.remove('is-open'));
}

window.xnkUnlockShipment = async function (id) {
  closeRowActionMenu();
  const s = shipmentsList.find(x => x.id === id);
  const confirmed = await showConfirm({
    title: 'Mở Khóa Lô Hàng',
    message: 'Lô hàng đang ở trạng thái Hoàn tất (đã chốt sổ). Bạn muốn mở khóa để tiếp tục chỉnh sửa & cập nhật chứng từ không?',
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
    entries.push({ id: Date.now().toString(), text: 'Chờ nhập hàng (Đã mở khóa)', ts: new Date().toLocaleString('vi-VN'), by: currentUser });
    localStorage.setItem('xnk_timeline_' + id, JSON.stringify(entries));
    window.dispatchEvent(new CustomEvent('xnk:timeline-updated', { detail: { shipmentId: id } }));

    showToast(`Đã mở khóa lô hàng ${s?.shipmentCode || ''}!`, 'success');
    await loadShipmentsData(currentShipmentFilter);
    window.refreshNotificationBadge?.();
  } catch (err) {
    // Handled by api interceptor
  }
};

window.xnkToggleRowActionMenu = function (event, id, isCompleted) {
  event.stopPropagation();
  const triggerBtn = event.currentTarget;
  const existing = document.getElementById('xnkRowActionMenu');
  const isSameTrigger = existing && existing.dataset.shipmentId === String(id);
  closeRowActionMenu();
  if (isSameTrigger) return;

  triggerBtn.classList.add('is-open');

  const menu = document.createElement('div');
  menu.id = 'xnkRowActionMenu';
  menu.className = 'misa-row-dropdown-menu';
  menu.dataset.shipmentId = String(id);

  menu.innerHTML = `
    <button type="button" class="misa-row-menu-item" data-act="clone">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
      <span>Nhân bản</span>
    </button>
    <button type="button" class="misa-row-menu-item" data-act="download">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
      <span>Tải chứng từ</span>
    </button>
    ${!isCompleted ? `
      <button type="button" class="misa-row-menu-item" data-act="status">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.59-9.21l-5.69 5.69"/></svg>
        <span>Đổi trạng thái</span>
      </button>
      <div class="misa-row-menu-divider"></div>
      <button type="button" class="misa-row-menu-item is-danger" data-act="delete">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        <span>Xóa lô hàng</span>
      </button>
    ` : ''}
  `;

  document.body.appendChild(menu);

  const rect = triggerBtn.getBoundingClientRect();
  const menuW = menu.offsetWidth || 176;
  const menuH = menu.offsetHeight || 150;
  let left = rect.right - menuW;
  let top = rect.bottom + 6;
  if (left < 8) left = 8;
  if (top + menuH > window.innerHeight - 10) {
    top = Math.max(8, rect.top - menuH - 6);
  }
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;

  menu.querySelectorAll('.misa-row-menu-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      const act = item.dataset.act;
      closeRowActionMenu();
      if (act === 'clone') window.xnkCloneShipment(id);
      else if (act === 'download') window.xnkDownloadAllShipmentDocs(id);
      else if (act === 'status') window.xnkStatusShipment(id);
      else if (act === 'delete') window.xnkDeleteShipment(id);
    });
  });

  const tableScroller = document.querySelector('.shipments-table-container');
  const onOutside = (e) => {
    if (!e.target.closest('#xnkRowActionMenu') && !e.target.closest('.misa-row-more-btn')) {
      closeRowActionMenu();
    }
  };
  const onEsc = (e) => {
    if (e.key === 'Escape') closeRowActionMenu();
  };
  _rowMenuCleanup = () => {
    document.removeEventListener('click', onOutside);
    document.removeEventListener('keydown', onEsc);
    tableScroller?.removeEventListener('scroll', closeRowActionMenu);
  };
  setTimeout(() => {
    document.addEventListener('click', onOutside);
    document.addEventListener('keydown', onEsc);
    tableScroller?.addEventListener('scroll', closeRowActionMenu, { once: true });
  }, 0);
};

window.xnkDeleteShipment = deleteShipment;
async function deleteShipment(id) {
  const s = shipmentsList.find(x => x.id === id);
  if (s && (s.status === 'Completed' || String(s.status) === '8')) {
    showToast(`Lô hàng ${s.shipmentCode || ''} đã hoàn thành (đã chốt sổ), không thể xóa. Vui lòng mở khóa trước khi xóa.`, "warning");
    return;
  }
  const confirmed = await showConfirm({
    title: 'Xóa Lô Hàng',
    message: 'Bạn có chắc chắn muốn xóa lô hàng này không? Hành động này không thể hoàn tác.',
    highlight: s?.shipmentCode || id,
    type: 'danger',
    confirmText: '✔ Xóa',
    cancelText: 'Hủy bỏ'
  });
  if (!confirmed) return;

  try {
    await api.delete(`/api/shipments/${id}`);
    showToast("Đã xóa lô hàng thành công!", "success", `Xóa ${s?.shipmentCode || ''}`);
    selectedIds.delete(id);
    selectedId = null;
    await loadShipmentsData(currentShipmentFilter);
  } catch (err) {
    // Handled
  }
}

// -------------------------------------------------------------
// EXPANDABLE ROW LOGIC
// -------------------------------------------------------------
async function toggleExpandRow(id) {
  const tr = document.querySelector(`.shipment-main-row[data-id="${id}"]`);
  const expandRow = document.getElementById(`expand-row-${id}`);
  const contentDiv = document.getElementById(`expand-content-${id}`);
  const icon = document.getElementById(`expand-icon-${id}`);

  if (!expandRow || !tr || !icon) return;

  const isExpanded = expandRow.style.display !== 'none';

  if (isExpanded) {
    expandRow.style.display = 'none';
    icon.classList.remove('rotated');
  } else {
    expandRow.style.display = 'table-row';
    icon.classList.add('rotated');

    // Check if already loaded
    if (!contentDiv.classList.contains('loaded')) {
      contentDiv.innerHTML = '<div style="text-align:center; padding: 20px; color: #64748b;">Đang tải chi tiết lô hàng...</div>';
      try {
        const res = await api.get(`/api/shipments/${id}`);
        const shipment = res.data;
        renderExpandContent(contentDiv, shipment);
        contentDiv.classList.add('loaded');
      } catch (err) {
        contentDiv.innerHTML = '<div style="text-align:center; padding: 20px; color: var(--amis-red);">Lỗi khi tải chi tiết lô hàng.</div>';
      }
    }
  }
}

function renderExpandContent(container, data) {
  const curr = String(data.currency || 'USD').toUpperCase().trim();
  const isVnd = curr === 'VND';
  const fmtMoney = (v) => isVnd
    ? `${Number(v || 0).toLocaleString('vi-VN')} ₫`
    : `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const fmtNum = (v) => Number(v || 0).toLocaleString('vi-VN', { maximumFractionDigits: 3 });

  const rawItems = data.items || [];

  // Chuẩn hóa số kiện (giống logic trang chi tiết lô hàng)
  const items = rawItems.map(it => {
    let pkgs = it.packages || it.numberOfPackages;
    if (!pkgs && it.notes) {
      const m = String(it.notes).match(/(\d+)\s*kiện/i);
      if (m) pkgs = parseInt(m[1]);
      else if (!isNaN(parseInt(it.notes))) pkgs = parseInt(it.notes);
    }
    if (!pkgs && rawItems.length === 1 && data.totalPackages) pkgs = data.totalPackages;
    const qty = Number(it.quantity || 0);
    const total = Number(it.totalValue || (qty * Number(it.unitPrice || 0)) || 0);
    return { ...it, packages: Number(pkgs || 0), quantity: qty, totalValue: total };
  });

  const sumPkgs = items.reduce((s, i) => s + i.packages, 0);
  const sumQty = items.reduce((s, i) => s + i.quantity, 0);
  const sumVal = items.reduce((s, i) => s + i.totalValue, 0);

  // Thông tin chính: B/L, Tờ khai, ETA
  const blNumber = data.blNumber || data.bLNumber || data.BLNumber || '';
  const decls = (data.customsDeclarations || []).map(c => c.declarationNumber).filter(Boolean);
  const declText = decls.length > 0 ? decls.map(escapeHtml).join(', ') : ((data.declarationNumbers || []).map(escapeHtml).join(', '));
  const etaText = data.expectedDate ? new Date(data.expectedDate).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  const dash = '<span class="xp-muted">—</span>';

  let productsHtml = '<div class="xp-muted" style="padding: 8px 0;">Chưa có hàng hóa.</div>';
  if (items.length > 0) {
    productsHtml = `
      <table class="xp-table">
        <thead>
          <tr>
            <th style="width:36px; text-align:center;">#</th>
            <th style="width:140px;">Mã hàng (SKU)</th>
            <th>Tên hàng hóa & Quy cách</th>
            <th style="width:65px; text-align:center;">ĐVT</th>
            <th style="width:95px; text-align:right;">Số kiện</th>
            <th style="width:120px; text-align:right;">Số lượng</th>
            <th style="width:115px; text-align:right;">Đơn giá</th>
            <th style="width:135px; text-align:right;">Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          ${items.map((i, idx) => `
            <tr>
              <td style="text-align:center; color:#64748b;">${idx + 1}</td>
              <td class="xp-code">${escapeHtml(i.sku || '-')}</td>
              <td><strong>${escapeHtml(i.productName || '-')}</strong></td>
              <td style="text-align:center;">${escapeHtml(i.unit || 'kg')}</td>
              <td class="xp-num">${i.packages ? `${fmtNum(i.packages)} kiện` : dash}</td>
              <td class="xp-num"><strong>${fmtNum(i.quantity)}</strong></td>
              <td class="xp-num">${fmtMoney(i.unitPrice)}</td>
              <td class="xp-num xp-money">${fmtMoney(i.totalValue)}</td>
            </tr>
          `).join('')}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="4" style="text-align:right;">Tổng cộng (${items.length} dòng):</td>
            <td class="xp-num">${sumPkgs ? `${fmtNum(sumPkgs)} kiện` : dash}</td>
            <td class="xp-num">${fmtNum(sumQty)} kg</td>
            <td></td>
            <td class="xp-num xp-money">${fmtMoney(sumVal)}</td>
          </tr>
        </tfoot>
      </table>
    `;
  }

  const incotermText = data.deliveryTerm || data.incoterms || (data.type === 'Export' ? 'FOB' : 'CIF');
  const polShort = (data.portOfLoading || '').split(',')[0] || '';
  const podShort = (data.portOfDischarge || '').split(',')[0] || '';
  const routeText = (polShort || podShort) ? `${escapeHtml(polShort || '---')} → ${escapeHtml(podShort || '---')}` : '';

  container.innerHTML = `
    <div class="xp-wrap">
      <div class="xp-info">
        <div class="xp-kv-item"><span class="xp-label">Số vận đơn (B/L):</span> <span class="xp-val xp-mono">${blNumber ? escapeHtml(blNumber) : dash}</span></div>
        <div class="xp-kv-item"><span class="xp-label">Tờ khai HQ:</span> <span class="xp-val xp-mono">${declText || dash}</span></div>
        <div class="xp-kv-item"><span class="xp-label">Incoterms:</span> <span class="xp-val"><strong>${escapeHtml(incotermText)}</strong> (${escapeHtml(curr)})</span></div>
        ${routeText ? `<div class="xp-kv-item"><span class="xp-label">Tuyến cảng (POL → POD):</span> <span class="xp-val">${routeText}</span></div>` : ''}
        <div class="xp-kv-item"><span class="xp-label">Ngày cập cảng (ETA):</span> <span class="xp-val xp-mono"><strong>${etaText || dash}</strong></span></div>
      </div>
      ${productsHtml}
    </div>
  `;
}

window.xnkDownloadAllShipmentDocs = async function (shipmentId) {
  try {
    const res = await api.get('/api/documents?shipmentId=' + shipmentId);
    const docs = res.data?.items || res.data || [];

    if (docs.length === 0) {
      showToast('Lô hàng này chưa có file nào được tải lên.', 'warning');
      return;
    }

    const content = `
      <div style="padding: 10px 0;">
        <p style="margin-bottom: 10px; color: var(--text-muted); font-size: 13px;">Chọn các file bạn muốn tải xuống:</p>
        <div style="max-height: 350px; overflow-y: auto; border: 1px solid var(--border-color); border-radius: 6px; padding: 10px;">
          ${docs.map((d, i) => `
            <label style="display:flex; align-items:center; gap:10px; padding:8px; border-bottom: 1px solid #f1f5f9; cursor:pointer;">
              <input type="checkbox" class="doc-dl-chk" value="${d.id}" data-name="${d.originalFileName || d.fileName}" checked>
              <span>
                <strong>${d.originalFileName || d.fileName}</strong> 
                <span style="font-size:11px; color:#94a3b8; margin-left:8px;">(${(d.fileSize / 1024).toFixed(1)} KB)</span>
              </span>
            </label>
          `).join('')}
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-top: 20px;">
          <label style="font-size:13px; cursor:pointer;"><input type="checkbox" id="doc-dl-checkall" checked> Chọn tất cả</label>
          <div style="display: flex; gap: 8px;">
            <button class="btn btn-default" onclick="window.closeModal()">Đóng</button>
            <button class="btn btn-primary" id="btn-dl-selected-docs">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg> 
              Tải Xuống
            </button>
          </div>
        </div>
      </div>
    `;

    window.openModal('Tải File Lô Hàng', content);

    const chkAll = document.getElementById('doc-dl-checkall');
    const chks = document.querySelectorAll('.doc-dl-chk');

    chkAll.addEventListener('change', (e) => {
      chks.forEach(c => c.checked = e.target.checked);
    });

    chks.forEach(c => c.addEventListener('change', () => {
      const allChecked = Array.from(chks).every(x => x.checked);
      chkAll.checked = allChecked;
    }));

    document.getElementById('btn-dl-selected-docs').addEventListener('click', async () => {
      const selected = Array.from(chks).filter(c => c.checked);
      if (selected.length === 0) {
        showToast('Vui lòng chọn ít nhất 1 file để tải', 'warning');
        return;
      }

      const token = getToken();
      let count = 0;

      for (const sel of selected) {
        try {
          const downloadRes = await fetch(`${API_BASE}/api/documents/${sel.value}/download`, {
            headers: { 'Authorization': 'Bearer ' + token }
          });
          if (downloadRes.ok) {
            const blob = await downloadRes.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = sel.getAttribute('data-name');
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
            count++;
          }
        } catch (e) { }
      }
      showToast('Đã tải xuống ' + count + ' file.', 'success');
      window.closeModal();
    });
  } catch (e) {
    showToast('Lỗi tải danh sách file', 'error');
  }
};

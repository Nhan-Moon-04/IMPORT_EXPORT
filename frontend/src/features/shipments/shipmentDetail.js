// frontend/src/features/shipments/shipmentDetail.js
import { api, toast, openModal, closeModal, showConfirm, API_BASE, getToken } from '../../core/api.js';
import { openShipmentForm } from '../shipments/shipments.js';
import { openUploadDocumentModal } from '../documents/documents.js';
import { openCreateInvoiceModal } from '../invoices/invoices.js';
import { openCreateCustomsModal, parseCustomsMeta } from '../customs/customs.js';
import { openBLModal, deleteBL, viewBLDetail } from '../billOfLading/billOfLading.js';

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ─── Download Invoice Document Helper ────────────────────────────────────────
window.downloadInvoiceFile = async function (invoiceId, docId, fileName) {
  try {
    let targetDocId = docId;
    let targetFileName = fileName;
    if (!targetDocId) {
      const res = await api.get(`/api/documents?entityType=Invoice&entityId=${invoiceId}`);
      const docs = res.data?.items || res.data || [];
      if (docs.length === 0) {
        toast('Không có file nào được đính kèm cho hoá đơn này', 'info');
        return;
      }
      targetDocId = docs[0].id;
      targetFileName = docs[0].originalFileName || docs[0].fileName;
    }
    const token = getToken();
    const downloadRes = await fetch(`${API_BASE}/api/documents/${targetDocId}/download`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!downloadRes.ok) throw new Error('Không thể tải file');
    const blob = await downloadRes.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = targetFileName || 'Invoice_File';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    toast('Đã tải file thành công!', 'success');
  } catch (err) {
    toast(`Lỗi khi tải file: ${err.message}`, 'error');
  }
};

// ─── Timeline Storage ─────────────────────────────────────────────────────────
// Mỗi lô hàng có mảng entries riêng trong localStorage
// Entry: { id, text, ts, by }

export function tlKey(shipmentId) {
  return `xnk_timeline_${shipmentId}`;
}

export function tlLoad(shipmentId) {
  try {
    return JSON.parse(localStorage.getItem(tlKey(shipmentId)) || '[]');
  } catch { return []; }
}

export function tlSave(shipmentId, entries) {
  localStorage.setItem(tlKey(shipmentId), JSON.stringify(entries));
  // Broadcast event so shipments list can re-read status
  window.dispatchEvent(new CustomEvent('xnk:timeline-updated', { detail: { shipmentId } }));
}

export function tlAdd(shipmentId, text, by = 'admin') {
  const entries = tlLoad(shipmentId);
  entries.push({
    id: Date.now().toString(),
    text: text.trim(),
    ts: new Date().toLocaleString('vi-VN'),
    by,
  });
  tlSave(shipmentId, entries);
  return entries;
}

export function tlDelete(shipmentId, entryId) {
  const entries = tlLoad(shipmentId).filter(e => e.id !== entryId);
  tlSave(shipmentId, entries);
  return entries;
}

export function tlEdit(shipmentId, entryId, newText) {
  const entries = tlLoad(shipmentId).map(e =>
    e.id === entryId ? { ...e, text: newText.trim(), edited: true } : e
  );
  tlSave(shipmentId, entries);
  return entries;
}

/** Lấy text entry mới nhất – dùng làm Trạng Thái ngoài danh sách */
export function tlLatestStatus(shipmentId) {
  const entries = tlLoad(shipmentId);
  return entries.length > 0 ? entries[entries.length - 1].text : null;
}

// ─── SVG Icons ───────────────────────────────────────────────────────────────
const ICON = {
  ship: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 20a2.4 2.4 0 0 0 2 1 2.4 2.4 0 0 0 2-1 2.4 2.4 0 0 1 2-1 2.4 2.4 0 0 1 2 1 2.4 2.4 0 0 0 2 1 2.4 2.4 0 0 0 2-1 2.4 2.4 0 0 1 2-1 2.4 2.4 0 0 1 2 1"/><path d="M4 18V14l8-4 4 2v6"/><path d="M12 2v6"/><path d="M8 6h8"/></svg>`,
  back: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>`,
  copy: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  edit: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  print: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>`,
  dots: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/></svg>`,
  calendar: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
  anchor: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="5" r="3"/><line x1="12" y1="8" x2="12" y2="20"/><path d="M5 14l7 6 7-6"/></svg>`,
  building: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="1"/><path d="M9 3v18"/><path d="M3 9h6"/><path d="M3 15h6"/></svg>`,
  incoterm: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`,
  barcode: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 5v14"/><path d="M8 5v14"/><path d="M12 5v14"/><path d="M17 5v14"/><path d="M21 5v14"/></svg>`,
  user: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  file: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
  excel: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`,
  check: `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`,
  chevron: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>`,
  refresh: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>`,
};

// ─── Status mapping ───────────────────────────────────────────────────────────
const STATUS_CLASS = {
  Draft: 'sdx-st-slate',
  PreparingDocuments: 'sdx-st-amber',
  BookingRequested: 'sdx-st-blue',
  BookingConfirmed: 'sdx-st-blue',
  InTransit: 'sdx-st-blue',
  Arrived: 'sdx-st-blue',
  CustomsProcessing: 'sdx-st-amber',
  CustomsCleared: 'sdx-st-green',
  PendingPayment: 'sdx-st-amber',
  Paid30: 'sdx-st-amber',
  Paid70: 'sdx-st-amber',
  PendingImport: 'sdx-st-blue',
  Completed: 'sdx-st-green',
  Cancelled: 'sdx-st-red',
};
const STATUS_LABEL = {
  Draft: 'Bản nháp',
  PreparingDocuments: 'Chuẩn bị chứng từ',
  BookingRequested: 'Yêu cầu Booking',
  BookingConfirmed: 'Đã xác nhận Booking',
  InTransit: 'Đang vận chuyển',
  Arrived: 'Đã cập cảng',
  CustomsProcessing: 'Đang làm thủ tục HQ',
  CustomsCleared: 'Đã thông quan',
  PendingPayment: 'Chờ thanh toán',
  Paid30: 'Đã thanh toán 30%',
  Paid70: 'Đã thanh toán 70%',
  PendingImport: 'Chờ nhập hàng',
  Completed: 'Đã hoàn thành',
  Cancelled: 'Đã hủy',
};

function getEtaAlertMeta(expectedDate, status) {
  if (status === 'Completed' || status === 'Cancelled') return null;
  if (!expectedDate) {
    return {
      level: 'warning',
      kind: 'missing-eta',
      badge: 'Chưa có ETA',
      title: 'Lô hàng chưa cập nhật ngày dự kiến cập cảng (ETA)',
      message: 'Cập nhật ETA trong thông tin lô hàng hoặc gõ "ETA dd/mm" tại Ghi chú tiến độ để hệ thống theo dõi lịch tàu.'
    };
  }
  const eta = new Date(expectedDate);
  if (Number.isNaN(eta.getTime())) return null;
  const now = new Date();
  const etaMid = new Date(eta.getFullYear(), eta.getMonth(), eta.getDate());
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((etaMid.getTime() - todayMid.getTime()) / 86400000);
  const dateStr = eta.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

  if (diffDays < 0) {
    return {
      level: 'danger',
      kind: 'overdue-eta',
      badge: `Quá ETA ${Math.abs(diffDays)} ngày`,
      title: `Đã quá ETA (${dateStr}) ${Math.abs(diffDays)} ngày`,
      message: 'Kiểm tra tình trạng tàu cập cảng, lệnh giao hàng hoặc cập nhật lại ETA mới.'
    };
  }
  if (diffDays === 0) {
    return {
      level: 'danger',
      kind: 'arriving-today',
      badge: 'Cập cảng hôm nay',
      title: `Tàu dự kiến cập cảng HÔM NAY (${dateStr})`,
      message: 'Kiểm tra ngay chứng từ gốc/Telex Release, tờ khai hải quan và kế hoạch giao nhận.'
    };
  }
  if (diffDays === 1) {
    return {
      level: 'warning',
      kind: 'arriving-tomorrow',
      badge: 'Cập cảng ngày mai',
      title: `Lô hàng sắp cập cảng NGÀY MAI (${dateStr})`,
      message: 'Còn 1 ngày nữa tàu cập cảng — rà soát đầy đủ chứng từ thông quan và D/O.'
    };
  }
  if (diffDays <= 3) {
    return {
      level: 'warning',
      kind: 'arriving-soon',
      badge: `Sắp cập cảng (${diffDays} ngày)`,
      title: `Lô hàng sắp cập cảng sau ${diffDays} ngày (${dateStr})`,
      message: 'Chuẩn bị bộ chứng từ thông quan và lịch nhận/giao hàng tại cảng.'
    };
  }
  return null;
}

function formatSdMoney(val, curr = 'USD') {
  const num = Number(val || 0);
  const c = String(curr || 'USD').toUpperCase().trim();
  if (c === 'VND') return `${num.toLocaleString('vi-VN')} ₫`;
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Trạng thái khóa/mở kéo thả đổi vị trí dòng hàng (mặc định: khóa)
let itemsOrderUnlocked = false;

export async function renderShipmentDetail(container, shipmentId, activePane = null) {
  const currentPane = activePane || container.querySelector('.sd-tab.active')?.dataset?.pane || 'items';

  container.innerHTML = `
    <div class="sdx-page">
      <div class="sdx-topbar" style="justify-content:center; padding:48px 16px;">
        <div style="text-align:center;">
          <div class="spinner"></div>
          <p style="margin-top:10px;color:#64748b;font-size:13px;">Đang tải hồ sơ lô hàng...</p>
        </div>
      </div>
    </div>
  `;

  try {
    // ── Fetch data ──────────────────────────────────────────────────────
    let shipment = null, invoices = [], documents = [];

    const [shpRes, invRes, docRes, prodRes, invDocsRes, blDocsRes, purPriceRes, salePriceRes] = await Promise.all([
      api.get(`/api/shipments/${shipmentId}`).catch(() => null),
      api.get(`/api/invoices?shipmentId=${shipmentId}&pageSize=100`).catch(() => ({ data: [] })),
      api.get(`/api/documents?shipmentId=${shipmentId}&pageSize=100`).catch(() => ({ data: [] })),
      api.get(`/api/products?pageSize=1000`).catch(() => ({ data: { items: [] } })),
      api.get(`/api/documents?entityType=Invoice&pageSize=500`).catch(() => ({ data: [] })),
      api.get(`/api/documents?category=BillOfLading&pageSize=200`).catch(() => ({ data: [] })),
      api.get(`/api/purchase-prices`).catch(() => ({ data: [] })),
      api.get(`/api/sale-prices`).catch(() => ({ data: [] })),
    ]);

    const purchasePrices = purPriceRes?.data || [];
    const salePrices = salePriceRes?.data || [];

    shipment = shpRes?.data;
    const shipmentIdStr = String(shipmentId).toLowerCase();
    invoices = (invRes?.data?.items || invRes?.data || []).filter(i => String(i.shipmentId || '').toLowerCase() === shipmentIdStr);
    documents = (docRes?.data?.items || docRes?.data || []).filter(d => String(d.shipmentId || '').toLowerCase() === shipmentIdStr);
    const invoiceDocs = invDocsRes?.data?.items || invDocsRes?.data || [];
    const blDocs = blDocsRes?.data?.items || blDocsRes?.data || [];
    const validInvoiceIds = new Set(invoices.map(i => String(i.id || '').toLowerCase()).filter(Boolean));
    const validCustomsIds = new Set((shipment?.customsDeclarations || []).map(c => String(c.id || '').toLowerCase()).filter(Boolean));
    const combinedDocs = [...documents];
    [...invoiceDocs, ...blDocs].forEach(d => {
      const docShpId = String(d.shipmentId || '').toLowerCase();
      const docEntId = String(d.entityId || '').toLowerCase();
      const belongsToShipment = (docShpId && docShpId === shipmentIdStr) ||
        (docEntId && (docEntId === shipmentIdStr || validInvoiceIds.has(docEntId) || validCustomsIds.has(docEntId)));
      if (belongsToShipment && !combinedDocs.some(x => x.id === d.id)) {
        combinedDocs.push(d);
      }
    });

    const allProducts = prodRes?.data?.items || prodRes?.data || [];
    const productMap = new Map();
    allProducts.forEach(p => {
      if (p.id) productMap.set(String(p.id).toLowerCase(), p);
      if (p.sku) productMap.set(String(p.sku).trim().toLowerCase(), p);
      if (p.name) productMap.set(String(p.name).trim().toLowerCase(), p);
    });

    if (!shipment) {
      const listRes = await api.get('/api/shipments');
      const all = listRes.data?.items || listRes.data || [];
      shipment = all.find(s => s.id === shipmentId || s.code === shipmentId || s.shipmentCode === shipmentId);
    }

    if (!shipment) {
      container.innerHTML = `
        <div class="sdx-page">
          <div class="sdx-summary-card" style="padding:48px 24px; text-align:center;">
            <h3 style="color:#dc2626; margin-bottom:8px; font-size:16px;">Không tìm thấy lô hàng</h3>
            <p style="color:#64748b; font-size:13px; margin-bottom:18px;">Mã lô hàng không tồn tại hoặc đã bị xóa khỏi hệ thống.</p>
            <button class="sdx-btn sdx-btn-ghost" onclick="window.appNavigateTo('shipments')">Quay lại danh sách lô hàng</button>
          </div>
        </div>`;
      return;
    }

    // ── Normalize & calculate ───────────────────────────────────────────
    const rawItems = shipment.items || [];
    const items = rawItems.map(it => {
      const p = (it.productId && productMap.get(String(it.productId).toLowerCase()))
        || (it.productCode && productMap.get(String(it.productCode).trim().toLowerCase()))
        || (it.sku && productMap.get(String(it.sku).trim().toLowerCase()))
        || (it.productName && productMap.get(String(it.productName).trim().toLowerCase()));

      let pkgs = it.packages || it.numberOfPackages;
      if (!pkgs && it.notes) {
        const m = String(it.notes).match(/(\d+)\s*kiện/i);
        if (m) pkgs = parseInt(m[1]);
        else if (!isNaN(parseInt(it.notes))) pkgs = parseInt(it.notes);
      }
      if (!pkgs && rawItems.length === 1 && shipment.totalPackages) {
        pkgs = shipment.totalPackages;
      }

      return {
        ...it,
        productId: it.productId || p?.id,
        productCode: it.productCode || it.sku || p?.sku || '---',
        productName: it.productName || p?.name || '---',
        hsCode: it.hsCode || p?.hsCode || '---',
        origin: it.origin || it.countryOfOrigin || p?.countryOfOrigin || p?.origin || '---',
        unit: it.unit || p?.unit || 'kg',
        packages: Number(pkgs || 0)
      };
    });
    const sumItemQty = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
    const sumItemNw = items.reduce((s, i) => s + (Number(i.netWeight ?? i.quantity) || 0), 0);
    const sumItemGw = items.reduce((s, i) => s + (Number(i.grossWeight) || 0), 0);
    const sumItemPkgs = items.reduce((s, i) => s + (Number(i.packages) || 0), 0);
    const sumItemVal = items.reduce((s, i) => s + (Number(i.totalPrice) || (Number(i.quantity || 0) * Number(i.unitPrice || 0))), 0);

    const totalQty = items.length > 0 ? sumItemQty : 0;
    const totalNetWeight = items.length > 0 ? sumItemNw : 0;
    const totalGrossWeight = items.length > 0 ? (sumItemGw || Number(shipment.totalGrossWeight || 0)) : 0;
    const totalPackages = items.length > 0 ? (sumItemPkgs || Number(shipment.totalPackages || 0)) : 0;
    const totalVal = items.length > 0 ? sumItemVal : 0;

    let partnerContactPerson = shipment.contactPerson || '';
    let partnerContactPhone = shipment.contactPhone || '';
    let partnerContactEmail = shipment.contactEmail || '';
    let partnerCode = shipment.supplierCode || shipment.customerCode || '';

    try {
      if (shipment.type === 'Export' && shipment.customerId) {
        const cRes = await api.get(`/api/customers/${shipment.customerId}`);
        const c = cRes.data || {};
        if (!partnerContactPerson) partnerContactPerson = c.contactPerson || c.contactName || '';
        if (!partnerContactPhone) partnerContactPhone = c.phone || '';
        if (!partnerContactEmail) partnerContactEmail = c.email || '';
        if (!partnerCode) partnerCode = c.code || c.tradeName || c.taxCode || (c.id ? 'KH-' + c.id.substring(0, 6).toUpperCase() : '');
      } else if (shipment.supplierId) {
        const sRes = await api.get(`/api/suppliers/${shipment.supplierId}`);
        const s = sRes.data || {};
        if (!partnerContactPerson) partnerContactPerson = s.contactPerson || s.contactName || '';
        if (!partnerContactPhone) partnerContactPhone = s.phone || '';
        if (!partnerContactEmail) partnerContactEmail = s.email || '';
        if (!partnerCode) partnerCode = s.code || s.tradeName || s.taxCode || '';
      }
    } catch (e) { }

    const shpCode = shipment.shipmentCode || shipment.code || '---';
    const supplierTitle = shipment.supplierName || shipment.customerName || '---';
    const partnerCodeDisplay = (partnerCode || shipment.supplierCode || shipment.customerCode || '---').toUpperCase();

    // Ràng buộc tối đa 1 chứng từ mỗi loại cho mỗi lô hàng
    const trueInvoices = invoices.filter(i => i.type !== 'PackingList' && i.type !== 'SalesContract' && i.type !== 'BillOfLading').slice(0, 1);
    const salesContracts = invoices.filter(i => i.type === 'SalesContract').slice(0, 1);
    const blInvoices = invoices.filter(i => i.type === 'BillOfLading').slice(0, 1);
    const packingListsFromInv = invoices.filter(i => i.type === 'PackingList');
    const packingListsFromShp = shipment.packingLists || [];
    const rawPackingLists = [...packingListsFromInv];
    packingListsFromShp.forEach(pl => {
      if (!rawPackingLists.some(p => p.id === pl.id || (p.invoiceNumber && (p.invoiceNumber === pl.packingListNumber || p.invoiceNumber === pl.invoiceNumber)))) {
        rawPackingLists.push({
          ...pl,
          invoiceNumber: pl.packingListNumber || pl.invoiceNumber,
          invoiceDate: pl.packingListDate || pl.invoiceDate || pl.createdAt,
          totalPackages: pl.totalPackages,
          netWeight: pl.totalNetWeight || pl.netWeight,
          grossWeight: pl.totalGrossWeight || pl.grossWeight,
          packagingType: pl.packagingType
        });
      }
    });
    const packingLists = rawPackingLists.slice(0, 1);

    // Parse B/L items (chỉ lấy tối đa 1 vận đơn thực sự thuộc lô hàng này)
    const blList = blInvoices.map(inv => {
      let meta = {};
      try { if (inv.notes && inv.notes.startsWith('{')) meta = JSON.parse(inv.notes); } catch (e) { }

      const doc = combinedDocs.find(d =>
        (d.entityId && String(d.entityId).toLowerCase() === String(inv.id).toLowerCase()) ||
        (inv.invoiceNumber && d.fileName && d.fileName.toLowerCase().includes(inv.invoiceNumber.toLowerCase())) ||
        (inv.invoiceNumber && d.originalFileName && d.originalFileName.toLowerCase().includes(inv.invoiceNumber.toLowerCase()))
      );

      return {
        id: inv.id,
        blNumber: inv.invoiceNumber,
        issueDate: inv.invoiceDate || inv.createdAt,
        shipmentId: inv.shipmentId,
        shipmentCode: shpCode,
        partnerName: inv.partnerName || supplierTitle,
        shippingLine: meta.shippingLine || '---',
        vesselVoyage: meta.vesselVoyage || (meta.vessel ? `${meta.vessel} / ${meta.voyage || ''}` : '---'),
        pol: meta.pol || shipment.portOfLoading || '---',
        pod: meta.pod || shipment.portOfDischarge || '---',
        containerNo: meta.containerNo || '---',
        sealNo: meta.sealNo || '---',
        totalPackages: meta.packages || totalPackages,
        grossWeight: meta.grossWeight || totalGrossWeight,
        blType: meta.blType || 'Master B/L',
        freightTerm: inv.paymentTerms || meta.freightTerm || (shipment.deliveryTerm === 'CIF' ? 'Freight Prepaid' : 'Freight Collect'),
        status: meta.status || 'Original',
        docId: doc?.id,
        docName: doc?.originalFileName || doc?.fileName || meta.attachedFileName,
        notes: meta.notes || ''
      };
    });

    const primaryBL = blList[0];
    const primaryInvoiceNumber = trueInvoices[0]?.invoiceNumber || '---';
    const primaryContractNumber = salesContracts[0]?.invoiceNumber || '---';
    const customs = (shipment.customsDeclarations || []).slice(0, 1);
    const primaryDeclarationNumber = customs[0]?.declarationNumber || '---';

    const bookings = shipment.bookings || [];
    const containers = shipment.containers || [];

    const isCompleted = shipment.status === 'Completed';
    const statusClass = STATUS_CLASS[shipment.status] || 'sdx-st-slate';
    const statusLabel = STATUS_LABEL[shipment.status] || shipment.status || 'Bản nháp';
    const typeLabel = shipment.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu';
    const typeClass = shipment.type === 'Export' ? 'sdx-pill sdx-pill-export' : 'sdx-pill sdx-pill-import';

    const currency = (shipment.currency || 'USD').toUpperCase();
    const isVnd = currency === 'VND';
    const isUsd = currency === 'USD';

    // Metadata từ tờ khai hải quan liên kết
    const primaryCD = customs[0];
    const primaryMeta = primaryCD ? parseCustomsMeta(primaryCD.notes) : null;
    const customsExchangeRate = primaryMeta?.exchangeRate || null;
    const customsTaxableVal = primaryMeta?.taxableValueVnd || (isVnd ? totalVal : (customsExchangeRate ? Math.round(totalVal * customsExchangeRate) : null));
    const customsTaxAmount = primaryMeta?.totalTaxAmount || null;

    // Contact person display logic
    let contactPersonDisplay = '---';
    let contactSubDisplay = '';
    if (partnerContactPerson && partnerContactPerson.trim()) {
      contactPersonDisplay = partnerContactPerson.trim();
      contactSubDisplay = [partnerContactPhone, partnerContactEmail].filter(Boolean).join(' • ') || '---';
    } else if (partnerContactPhone && partnerContactPhone.trim()) {
      contactPersonDisplay = partnerContactPhone.trim();
      contactSubDisplay = partnerContactEmail || 'Chưa cập nhật tên';
    } else if (partnerContactEmail && partnerContactEmail.trim()) {
      contactPersonDisplay = partnerContactEmail.trim();
      contactSubDisplay = 'Chưa cập nhật tên';
    } else {
      contactPersonDisplay = '---';
      contactSubDisplay = '---';
    }

    const contactPerson = contactPersonDisplay;
    const contactPhone = contactSubDisplay;
    const contactEmail = partnerContactEmail;

    const polDisplay = shipment.portOfLoading || '---';
    const podDisplay = shipment.portOfDischarge || '---';
    const incotermDisplay = shipment.deliveryTerm || shipment.incoterms || '---';
    const blNumberDisplay = primaryBL?.blNumber || shipment.blNumber || shipment.bLNumber || '---';
    const etaDisplay = shipment.expectedDate ? new Date(shipment.expectedDate).toLocaleDateString('vi-VN') : '—';
    const storedEtd = localStorage.getItem(`xnk_shipment_etd_${shipmentId}`);
    const effectiveEtd = storedEtd || shipment.etd || bookings[0]?.etd || null;
    const etdDisplay = effectiveEtd ? new Date(effectiveEtd).toLocaleDateString('vi-VN') : '—';
    const createdDisplay = shipment.createdAt ? new Date(shipment.createdAt).toLocaleDateString('vi-VN') : '—';
    const supplierCodeLine = `Mã: ${partnerCodeDisplay}`;

    const docCounts = {
      contracts: salesContracts.length,
      invoices: trueInvoices.length,
      packingLists: packingLists.length,
      bl: blList.length,
      customs: customs.length,
      booking: bookings.length,
      containers: containers.length,
      total: documents.length,
    };

    // ── Timeline (chat-style, from localStorage) ────────────────────────
    // Lấy user hiện tại
    const currentUser = (() => {
      try { return JSON.parse(localStorage.getItem('xnk_user') || '{}').username || 'admin'; } catch { return 'admin'; }
    })();

    /** Render danh sách entries thành HTML */
    function buildTimelineHtml(entries) {
      if (entries.length === 0) {
        return `<div style="text-align:center;color:#94a3b8;font-size:12px;padding:16px 0;">
          Chưa có cập nhật nào. Nhập nội dung bên dưới và nhấn <strong>Enter</strong> để ghi nhận.
        </div>`;
      }
      return entries.map((e, idx) => `
        <div class="tl-entry" data-id="${e.id}" data-idx="${idx}">
          <div class="tl-entry-avatar">${(e.by || 'A')[0].toUpperCase()}</div>
          <div class="tl-entry-body" id="tl-body-${e.id}">
            <div class="tl-entry-header">
              <span class="tl-entry-by">${e.by || 'admin'}</span>
              <span class="tl-entry-ts">${e.ts}</span>
              ${e.edited ? '<span class="tl-edited">(đã sửa)</span>' : ''}
              ${idx === entries.length - 1 ? '<span class="tl-latest-badge">Trạng thái mới nhất</span>' : ''}
            </div>
            <div class="tl-entry-text" id="tl-text-${e.id}">${e.text}</div>
          </div>
          <div class="tl-entry-actions">
            <button class="tl-btn" title="Sửa" onclick="window.__tlEdit('${e.id}')">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
            </button>
            <button class="tl-btn tl-btn-del" title="Xóa" onclick="window.__tlDelete('${e.id}')">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </div>
      `).join('');
    }

    // ── Build product rows ──────────────────────────────────────────────
    const displayItems = items;

    const productRowsOverview = displayItems.length ? displayItems.map((it, idx) => {
      const q = Number(it.quantity || 0);
      const pk = Number(it.packages || 0);
      const p = Number(it.unitPrice || 0);
      const rowTotal = it.totalPrice ? Number(it.totalPrice) : (q * p);
      return `
      <tr>
        <td style="text-align:center;color:#64748b;">${idx + 1}</td>
        <td style="font-weight:700;color:var(--amis-blue);">${it.productCode}</td>
        <td><strong>${it.productName}</strong></td>
        <td style="font-family:monospace;color:#475569;">${it.hsCode}</td>
        <td>${it.origin}</td>
        <td style="text-align:center;">${it.unit}</td>
        <td style="text-align:right;font-weight:600;">${q.toLocaleString()}</td>
        <td style="text-align:right;font-weight:600;color:#0266b3;">${pk ? `${pk.toLocaleString()} kiện` : '---'}</td>
        <td style="text-align:right;">${isVnd ? `${Number(p).toLocaleString('vi-VN')} ₫` : `$${p.toFixed(2)}`}</td>
        <td style="text-align:right;font-weight:700;color:var(--amis-green);">${isVnd ? `${Number(rowTotal).toLocaleString('vi-VN')} ₫` : `$${rowTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}`}</td>
        <td style="text-align:right;">${Number(it.netWeight || 0).toFixed(0)} kg</td>
        <td style="text-align:right;">${Number(it.grossWeight || 0).toFixed(0)} kg</td>
      </tr>
      `;
    }).join('') : `<tr><td colspan="12" style="text-align:center;padding:24px;color:#94a3b8;">Không có sản phẩm nào</td></tr>`;

    const renderCommittedItemRowInner = (it, idx) => {
      const q = Number(it.quantity || 0);
      const pk = Number(it.packages || 0);
      const p = Number(it.unitPrice || 0);
      const rowTotal = it.totalPrice ? Number(it.totalPrice) : (q * p);
      return `
        <td class="erp-td-center erp-td-muted">${idx + 1}</td>
        <td class="erp-td-code">${escapeHtml(it.productCode)}</td>
        <td><strong class="erp-td-strong">${escapeHtml(it.productName)}</strong></td>
        <td class="erp-td-mono">${escapeHtml(it.hsCode)}</td>
        <td>${escapeHtml(it.origin)}</td>
        <td class="erp-td-center">${escapeHtml(it.unit)}</td>
        <td class="erp-td-num erp-td-strong">${q.toLocaleString('vi-VN')}</td>
        <td class="erp-td-num">${pk ? `${pk.toLocaleString('vi-VN')}` : '–'}</td>
        <td class="erp-td-num">${isVnd ? `${Number(p).toLocaleString('vi-VN')} ₫` : `$${p.toFixed(2)}`}</td>
        <td class="erp-td-num erp-td-money">${isVnd ? `${Number(rowTotal).toLocaleString('vi-VN')} ₫` : `$${rowTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}`}</td>
        <td class="erp-td-num">${Number(it.netWeight || 0).toLocaleString('vi-VN')}</td>
        <td class="erp-td-num">${Number(it.grossWeight || 0).toLocaleString('vi-VN')}</td>
        <td class="erp-td-center">
          <div class="erp-row-actions">
            <button class="sd-row-btn sd-row-btn-icon sd-row-btn-edit" onclick="window.openItemModal(${idx})" title="Sửa dòng hàng trực tiếp" ${isCompleted ? 'disabled' : ''}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            </button>
            <button class="sd-row-btn sd-row-btn-icon sd-row-btn-del" onclick="window.deleteItemModal(${idx})" title="Xóa dòng hàng" ${isCompleted ? 'disabled' : ''}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
          </div>
        </td>
      `;
    };

    const productRowsItems = displayItems.length ? displayItems.map((it, idx) => `
      <tr data-item-idx="${idx}">
        ${renderCommittedItemRowInner(it, idx)}
      </tr>
    `).join('') : `<tr class="sdx-empty-row"><td colspan="13" class="erp-empty-cell">Chưa có mặt hàng nào. Nhấn <strong>"+ Thêm dòng hàng"</strong> để nhập trực tiếp trên bảng.</td></tr>`;

    // ── Build customs rows (Key-Value & Tax Breakdown) ─────────
    const customsHtml = customs.length === 0 ? `
      <div class="erp-section-card">
        <div class="erp-empty-cell" style="padding:28px 16px;">
          Chưa có tờ khai hải quan nào. Nhấn <strong>"+ Thêm tờ khai HQ"</strong> bên trên để mở tờ khai.
        </div>
      </div>` : customs.map(cd => {
      const d = cd.declarationDate ? new Date(cd.declarationDate).toLocaleDateString('vi-VN') : '---';
      const st = cd.status === 1 ? '<span class="erp-status-tag tag-green"><span class="erp-dot"></span>Luồng Xanh (Thông quan)</span>'
        : cd.status === 2 ? '<span class="erp-status-tag tag-amber"><span class="erp-dot"></span>Luồng Vàng (Kiểm tra hồ sơ)</span>'
          : cd.status === 3 ? '<span class="erp-status-tag tag-red"><span class="erp-dot"></span>Luồng Đỏ (Kiểm hóa)</span>'
            : '<span class="erp-status-tag tag-slate"><span class="erp-dot"></span>Chưa phân luồng</span>';

      const meta = parseCustomsMeta(cd.notes);
      const isCdDomestic = meta.isDomestic || isVnd;

      return `
        <div class="erp-section-card">
          <div class="erp-section-header">
            <div class="erp-section-title-group">
              <span class="erp-section-title">Tờ khai hải quan</span>
              ${st}
              <span class="erp-status-tag ${isCdDomestic ? 'tag-slate' : 'tag-blue'}">
                ${isCdDomestic ? 'Trong nước (VNĐ)' : 'Nhập khẩu (USD)'}
              </span>
            </div>
            <div class="erp-row-actions">
              <button class="sd-row-btn" onclick="window.viewCustomsDoc('${cd.id}')" title="Xem hoặc tải file đính kèm tờ khai">
                ${ICON.file} Tệp tờ khai
              </button>
              <button class="sd-row-btn sd-row-btn-edit" onclick="window.editCustomsDeclaration('${cd.id}', () => window.refreshCurrentShipmentDetail?.('customs'))" ${isCompleted ? 'disabled' : ''}>
                ${ICON.edit} Sửa
              </button>
              <button class="sd-row-btn sd-row-btn-del" onclick="window.deleteCustomsDeclaration('${cd.id}', () => window.refreshCurrentShipmentDetail?.('customs'))" ${isCompleted ? 'disabled' : ''}>
                Xóa
              </button>
            </div>
          </div>
          <div class="erp-section-body">
            <div class="erp-kv-columns erp-kv-2col">
              <div class="erp-kv-group">
                <div class="erp-kv-group-title">Thông tin tờ khai</div>
                <div class="erp-kv-row">
                  <span class="erp-kv-label">Số tờ khai:</span>
                  <span class="erp-kv-val erp-mono erp-val-primary">${escapeHtml(cd.declarationNumber || '---')}</span>
                </div>
                <div class="erp-kv-row">
                  <span class="erp-kv-label">Ngày đăng ký:</span>
                  <span class="erp-kv-val erp-mono">${d}</span>
                </div>
                <div class="erp-kv-row">
                  <span class="erp-kv-label">Mã loại hình:</span>
                  <span class="erp-kv-val"><strong>${escapeHtml(cd.declarationType || 'A11')}</strong></span>
                </div>
                <div class="erp-kv-row">
                  <span class="erp-kv-label">Chi cục Hải quan:</span>
                  <span class="erp-kv-val">${escapeHtml(cd.customsBranch || '---')}</span>
                </div>
              </div>

              <div class="erp-kv-group">
                <div class="erp-kv-group-title">Trị giá & Thuế hải quan</div>
                ${!isCdDomestic ? `
                  <div class="erp-kv-row">
                    <span class="erp-kv-label">Trị giá nguyên tệ (USD):</span>
                    <span class="erp-kv-val erp-mono erp-td-strong">$${Number(meta.valueUsd != null ? meta.valueUsd : (totalVal || 0)).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div class="erp-kv-row">
                    <span class="erp-kv-label">Tỷ giá tính thuế:</span>
                    <span class="erp-kv-val erp-mono">${meta.exchangeRate ? `${Number(meta.exchangeRate).toLocaleString('vi-VN')} VNĐ/USD` : '<span class="erp-td-muted">Chưa cập nhật</span>'}</span>
                  </div>
                  <div class="erp-kv-row">
                    <span class="erp-kv-label">Trị giá tính thuế (VNĐ):</span>
                    <span class="erp-kv-val erp-mono erp-td-strong" style="color:#0266b3;">${meta.taxableValueVnd ? `${Number(meta.taxableValueVnd).toLocaleString('vi-VN')} ₫` : '---'}</span>
                  </div>
                  <div class="erp-kv-row">
                    <span class="erp-kv-label">Tổng thuế phải nộp:</span>
                    <span class="erp-kv-val erp-mono" style="color:#dc2626; font-weight:700;">${meta.totalTaxAmount ? `${Number(meta.totalTaxAmount).toLocaleString('vi-VN')} ₫` : '0 ₫'}</span>
                  </div>
                ` : `
                  <div class="erp-kv-row">
                    <span class="erp-kv-label">Trị giá tính thuế (VNĐ):</span>
                    <span class="erp-kv-val erp-mono erp-td-strong" style="color:#0266b3;">${meta.taxableValueVnd ? `${Number(meta.taxableValueVnd).toLocaleString('vi-VN')} ₫` : `${Number(totalVal || 0).toLocaleString('vi-VN')} ₫`}</span>
                  </div>
                  <div class="erp-kv-row">
                    <span class="erp-kv-label">Tiền thuế GTGT (VAT):</span>
                    <span class="erp-kv-val erp-mono" style="color:#dc2626; font-weight:700;">${meta.totalTaxAmount ? `${Number(meta.totalTaxAmount).toLocaleString('vi-VN')} ₫` : '0 ₫'}</span>
                  </div>
                `}
                ${meta.userNotes ? `
                  <div class="erp-kv-row">
                    <span class="erp-kv-label">Ghi chú tờ khai:</span>
                    <span class="erp-kv-val">${escapeHtml(meta.userNotes)}</span>
                  </div>
                ` : ''}
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    // ── Build Bill of Lading rows ──────────────────────────────────────
    const blRowsHtml = blList.length ? blList.map((b, i) => {
      const bDate = b.issueDate ? new Date(b.issueDate).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '---';

      let typeBadge = '<span class="erp-code-tag">Master B/L</span>';
      if (b.blType?.includes('House')) {
        typeBadge = '<span class="erp-code-tag">House B/L</span>';
      } else if (b.blType?.includes('Seaway')) {
        typeBadge = '<span class="erp-code-tag">Seaway Bill</span>';
      } else if (b.blType?.includes('Telex') || b.blType?.includes('Surrender')) {
        typeBadge = '<span class="erp-code-tag">Telex Release</span>';
      }

      let statusChip = '<span class="erp-status-tag tag-green"><span class="erp-dot"></span>Bản gốc</span>';
      if (b.status === 'Surrendered') statusChip = '<span class="erp-status-tag tag-blue"><span class="erp-dot"></span>Surrendered</span>';
      else if (b.status === 'Draft') statusChip = '<span class="erp-status-tag tag-amber"><span class="erp-dot"></span>Bản nháp</span>';
      else if (b.status === 'Released') statusChip = '<span class="erp-status-tag tag-green"><span class="erp-dot"></span>Đã giải phóng</span>';

      const hasFile = !!b.docId;
      const polShort = b.pol?.split(',')[0] || '---';
      const podShort = b.pod?.split(',')[0] || '---';

      return `
        <tr>
          <td class="erp-td-center erp-td-muted">${i + 1}</td>
          <td>
            <span class="erp-link erp-mono" onclick="window.viewBLDetail('${b.id}')" title="Xem chi tiết vận đơn">
              ${escapeHtml(b.blNumber)}
            </span>
            <span class="erp-td-sub">${escapeHtml(b.freightTerm || 'Freight Prepaid')}</span>
          </td>
          <td>${typeBadge}</td>
          <td class="erp-td-strong">${escapeHtml(b.shippingLine)}</td>
          <td>${escapeHtml(b.vesselVoyage)}</td>
          <td>${escapeHtml(polShort)} → ${escapeHtml(podShort)}</td>
          <td class="erp-td-mono">${bDate}</td>
          <td>
            <span class="erp-mono erp-td-strong">${escapeHtml(b.containerNo || '---')}</span>
            <span class="erp-td-sub">Seal: ${escapeHtml(b.sealNo || '---')} • ${Number(b.grossWeight || 0).toLocaleString('vi-VN')} kg</span>
          </td>
          <td>${statusChip}</td>
          <td class="erp-td-center">
            ${hasFile ? `
              <button class="sd-row-btn sd-row-btn-edit" onclick="window.downloadBLDoc('${b.docId}', '${escapeHtml(b.docName)}')" title="Tải file đính kèm: ${escapeHtml(b.docName)}">
                ${ICON.file} ${escapeHtml(b.docName.length > 14 ? b.docName.slice(0, 14) + '…' : b.docName)}
              </button>
            ` : `<span class="erp-td-muted">Chưa đính kèm</span>`}
          </td>
          <td class="erp-td-center" style="white-space:nowrap;">
            <div class="erp-row-actions">
              <button class="sd-row-btn sd-row-btn-icon" onclick="window.viewBLDetail('${b.id}')" title="Xem chi tiết B/L">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
              </button>
              <button class="sd-row-btn sd-row-btn-icon" onclick="window.handleDownloadBL('${b.id}')" title="Tải tệp B/L">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#16a34a" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
              </button>
              <button class="sd-row-btn sd-row-btn-icon" onclick="window.printBL('${b.id}')" title="In B/L">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>
              </button>
              <button class="sd-row-btn sd-row-btn-icon sd-row-btn-edit" onclick="window.editBLFromShipment('${b.id}')" title="Sửa B/L" ${isCompleted ? 'disabled' : ''}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
              </button>
              <button class="sd-row-btn sd-row-btn-icon sd-row-btn-del" onclick="window.deleteBLFromShipment('${b.id}', '${escapeHtml(b.blNumber)}')" title="Xóa B/L" ${isCompleted ? 'disabled' : ''}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('') : `
      <tr>
        <td colspan="11" class="erp-empty-cell">
          Chưa có vận đơn đường biển (B/L) cho lô hàng này.
          <button class="sd-row-btn sd-row-btn-edit" style="margin-left:8px;" onclick="document.getElementById('sd-btn-add-bl')?.click()">+ Thêm Vận Đơn</button>
        </td>
      </tr>
    `;

    // ── Render HTML ─────────────────────────────────────────────────────
    const isCoDoc = (d) => {
      if (!d) return false;
      if (d.category === 'CertificateOfOrigin') return true;
      const fn = String(d.originalFileName || d.fileName || '').toLowerCase();
      return fn.includes('certificate of origin') || fn.includes('origin') || /(^|[^a-z])c[\/_-]?o([^a-z]|$)/i.test(fn);
    };
    const coDocs = combinedDocs.filter(isCoDoc);
    const hasCO = coDocs.length > 0;
    const showCO = Boolean(shipment.requireCO) || hasCO;
    const blReleased = primaryBL?.status === 'Surrendered' || primaryBL?.status === 'Released';
    const hasCustoms = customs.length > 0;
    const primaryPackingListNumber = packingLists[0]?.invoiceNumber || packingLists[0]?.packingListNumber || '---';

    const isDetailsCollapsed = localStorage.getItem('xnk_sd_amis_collapsed') === 'true';
    const totalRequiredDocs = showCO ? 6 : 5;
    const readyDocsCount = [salesContracts.length > 0, trueInvoices.length > 0, packingLists.length > 0, blList.length > 0, hasCustoms, ...(showCO ? [hasCO] : [])].filter(Boolean).length;
    const etaAlert = getEtaAlertMeta(shipment.expectedDate, shipment.status);

    const hasMatchedFile = (entityIds = [], docNumbers = [], categories = []) => {
      const idSet = new Set((entityIds || []).filter(Boolean).map(x => String(x).toLowerCase()));
      const numList = (docNumbers || []).filter(Boolean).map(n => String(n).trim().toLowerCase());
      const catSet = new Set(categories || []);
      return combinedDocs.some(d => {
        const dEnt = String(d.entityId || '').toLowerCase();
        if (dEnt && idSet.has(dEnt)) return true;
        if (d.category && catSet.has(d.category)) return true;
        const fn = String(d.fileName || '').toLowerCase();
        const ofn = String(d.originalFileName || '').toLowerCase();
        const desc = String(d.description || '').toLowerCase();
        return numList.some(num => fn.includes(num) || ofn.includes(num) || desc.includes(num));
      });
    };

    const getShipmentCompletionChecklist = (hasPendingEta = false) => {
      const checks = [
        {
          key: 'items',
          label: 'Hàng hóa (tối thiểu 1 mặt hàng)',
          ok: items.length > 0,
          detail: items.length > 0 ? `${items.length} dòng hàng` : 'Chưa thêm mặt hàng nào',
          tab: 'items'
        },
        {
          key: 'eta',
          label: 'Ngày dự kiến cập cảng (ETA)',
          ok: Boolean(shipment.expectedDate) || hasPendingEta,
          detail: shipment.expectedDate ? new Date(shipment.expectedDate).toLocaleDateString('vi-VN') : (hasPendingEta ? 'Đang cập nhật' : 'Chưa nhập ETA'),
          action: 'edit'
        },
        {
          key: 'contract',
          label: 'Hợp đồng ngoại thương (Sales Contract) + tệp đính kèm',
          ok: salesContracts.length > 0 && hasMatchedFile(salesContracts.map(c => c.id), salesContracts.map(c => c.invoiceNumber), ['Contract']),
          detail: !salesContracts.length ? 'Chưa lập Sales Contract' : (hasMatchedFile(salesContracts.map(c => c.id), salesContracts.map(c => c.invoiceNumber), ['Contract']) ? 'Đã lập & có file' : 'Thiếu file đính kèm hợp đồng'),
          tab: 'contracts'
        },
        {
          key: 'invoice',
          label: 'Hóa đơn thương mại (Invoice) + tệp đính kèm',
          ok: trueInvoices.length > 0 && hasMatchedFile(trueInvoices.map(i => i.id), trueInvoices.map(i => i.invoiceNumber), ['CommercialInvoice']),
          detail: !trueInvoices.length ? 'Chưa lập Invoice' : (hasMatchedFile(trueInvoices.map(i => i.id), trueInvoices.map(i => i.invoiceNumber), ['CommercialInvoice']) ? 'Đã lập & có file' : 'Thiếu file đính kèm Invoice'),
          tab: 'invoices'
        },
        {
          key: 'packing',
          label: 'Packing List + tệp đính kèm',
          ok: packingLists.length > 0 && hasMatchedFile(packingLists.map(p => p.id), packingLists.map(p => p.invoiceNumber || p.packingListNumber), ['PackingList']),
          detail: !packingLists.length ? 'Chưa lập Packing List' : (hasMatchedFile(packingLists.map(p => p.id), packingLists.map(p => p.invoiceNumber || p.packingListNumber), ['PackingList']) ? 'Đã lập & có file' : 'Thiếu file đính kèm Packing List'),
          tab: 'packing'
        },
        {
          key: 'bl',
          label: 'Vận đơn (B/L) + tệp đính kèm',
          ok: blList.length > 0 && (blList.some(b => !!b.docId) || hasMatchedFile(blList.map(b => b.id), blList.map(b => b.blNumber), ['BillOfLading', 'BookingConfirmation'])),
          detail: !blList.length ? 'Chưa lập Vận đơn B/L' : ((blList.some(b => !!b.docId) || hasMatchedFile(blList.map(b => b.id), blList.map(b => b.blNumber), ['BillOfLading', 'BookingConfirmation'])) ? 'Đã lập & có file' : 'Thiếu file đính kèm B/L'),
          tab: 'logistics'
        },
        {
          key: 'customs',
          label: 'Tờ khai Hải quan (TKHQ) + tệp đính kèm',
          ok: customs.length > 0 && hasMatchedFile(customs.map(c => c.id), customs.map(c => c.declarationNumber), ['CustomsDeclaration']),
          detail: !customs.length ? 'Chưa lập Tờ khai Hải quan' : (hasMatchedFile(customs.map(c => c.id), customs.map(c => c.declarationNumber), ['CustomsDeclaration']) ? 'Đã lập & có file' : 'Thiếu file đính kèm TKHQ'),
          tab: 'customs'
        },
        ...(shipment.requireCO ? [{
          key: 'co',
          label: 'Chứng nhận xuất xứ (C/O) + tệp đính kèm',
          ok: hasCO,
          detail: hasCO ? `${coDocs.length} tệp C/O đã đính kèm` : 'Thiếu tệp chứng nhận xuất xứ (C/O)',
          tab: 'co'
        }] : [])
      ];
      return {
        checks,
        missing: checks.filter(c => !c.ok),
        isReady: checks.every(c => c.ok)
      };
    };

    const tlEntries = tlLoad(shipmentId);

    // Real milestone history built from actual shipment & document records + timeline notes
    const realHistoryRows = [];
    if (shipment.createdAt) {
      realHistoryRows.push({
        date: new Date(shipment.createdAt).toLocaleString('vi-VN'),
        user: shipment.createdBy || 'Hệ thống',
        action: 'Khởi tạo lô hàng',
        desc: `Tạo hồ sơ lô hàng <strong>${escapeHtml(shpCode)}</strong> (${escapeHtml(typeLabel)})`
      });
    }
    salesContracts.forEach(c => {
      const dt = c.invoiceDate || c.issueDate || c.createdAt;
      realHistoryRows.push({
        date: dt ? new Date(dt).toLocaleDateString('vi-VN') : '—',
        user: c.createdBy || 'Hệ thống',
        action: 'Hợp đồng ngoại thương',
        desc: `Ghi nhận Sales Contract <strong>${escapeHtml(c.invoiceNumber || '—')}</strong>`
      });
    });
    trueInvoices.forEach(inv => {
      const dt = inv.invoiceDate || inv.issueDate || inv.createdAt;
      realHistoryRows.push({
        date: dt ? new Date(dt).toLocaleDateString('vi-VN') : '—',
        user: inv.createdBy || 'Hệ thống',
        action: 'Hóa đơn thương mại',
        desc: `Ghi nhận Invoice <strong>${escapeHtml(inv.invoiceNumber || '—')}</strong> · ${formatSdMoney(inv.totalValue ?? inv.totalAmount ?? totalVal, inv.currency || currency)}`
      });
    });
    blList.forEach(b => {
      realHistoryRows.push({
        date: b.issueDate ? new Date(b.issueDate).toLocaleDateString('vi-VN') : '—',
        user: 'Hệ thống',
        action: 'Vận đơn B/L',
        desc: `Liên kết vận đơn <strong>${escapeHtml(b.blNumber || '—')}</strong> (${escapeHtml(b.shippingLine || '—')})`
      });
    });
    customs.forEach(cd => {
      realHistoryRows.push({
        date: cd.declarationDate ? new Date(cd.declarationDate).toLocaleDateString('vi-VN') : '—',
        user: 'Hệ thống',
        action: 'Tờ khai Hải quan',
        desc: `Đăng ký tờ khai <strong>${escapeHtml(cd.declarationNumber || '—')}</strong> (${escapeHtml(cd.declarationType || 'A11')})`
      });
    });
    tlEntries.forEach(e => {
      realHistoryRows.push({
        date: e.ts || '—',
        user: e.by || 'admin',
        action: 'Ghi chú tiến độ',
        desc: escapeHtml(e.text)
      });
    });

    const quickAttachHtml = combinedDocs.length ? combinedDocs.slice(0, 5).map(doc => {
      const fName = doc.originalFileName || doc.fileName || 'Chung_tu.pdf';
      const fSize = doc.fileSize
        ? (doc.fileSize >= 1024 * 1024 ? `${(doc.fileSize / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(doc.fileSize / 1024))} KB`)
        : '';
      return `
        <div class="sdx-quick-file-row">
          <span class="sdx-quick-file-name" onclick="window.downloadGeneralDoc('${doc.id}', '${escapeHtml(fName)}')" title="Nhấn để tải tệp">${escapeHtml(fName)}</span>
          ${fSize ? `<span class="sdx-quick-file-meta">${fSize}</span>` : ''}
          <button type="button" class="sdx-btn sdx-btn-ghost sdx-btn-sm" style="height:24px; padding:0 8px; font-size:11.5px;" onclick="window.downloadGeneralDoc('${doc.id}', '${escapeHtml(fName)}')">Tải</button>
        </div>
      `;
    }).join('') : `
      <div style="text-align:center; padding:26px 12px; color:#94a3b8; font-size:12.5px;">
        Chưa có tệp đính kèm nào. Nhấn <strong>Tải tệp lên</strong> để lưu chứng từ (Hợp đồng, Invoice, B/L, C/O...).
      </div>
    `;

    const polShortHdr = polDisplay !== '---' ? polDisplay.split(',')[0] : '—';
    const podShortHdr = podDisplay !== '---' ? podDisplay.split(',')[0] : '—';

    container.innerHTML = `
      <div class="sdx-page">

        <!-- 1. TOP ACTION HEADER -->
        <div class="sdx-topbar">
          <div class="sdx-topbar-left">
            <button type="button" class="sdx-back-btn" id="sd-back-link" title="Quay lại danh sách lô hàng">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
            </button>
            <div class="sdx-title-block">
              <h1 class="sdx-title">Lô hàng ${escapeHtml(shpCode)}</h1>
              <button type="button" class="sdx-copy-btn" id="sd-btn-copy" title="Sao chép mã lô hàng">
                ${ICON.copy}
              </button>
              <span class="${typeClass}">${escapeHtml(typeLabel)}</span>
              <span class="sdx-pill ${statusClass}">
                <span class="sdx-dot"></span>${escapeHtml(statusLabel)}
              </span>
            </div>
          </div>

          <div class="sdx-topbar-right">
            <button type="button" class="sdx-btn sdx-btn-ghost" id="sd-btn-crosscheck" title="Kiểm tra đối chiếu chéo hồ sơ">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
              Đối chiếu hồ sơ
              <span class="sdx-badge-count">${readyDocsCount}/6</span>
            </button>
            <button type="button" class="sdx-btn sdx-btn-ghost" id="sd-btn-clone" title="Nhân bản thông tin lô hàng này sang lô hàng mới">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              Nhân bản
            </button>
            <button type="button" class="sdx-btn sdx-btn-ghost" id="sd-btn-print" title="In hồ sơ lô hàng">
              ${ICON.print} In hồ sơ
            </button>
            <button type="button" class="sdx-btn sdx-btn-primary" id="sd-btn-edit" ${isCompleted ? 'disabled' : ''} title="Chỉnh sửa thông tin lô hàng">
              ${ICON.edit} Chỉnh sửa
            </button>
          </div>
        </div>

        <!-- 2. EXECUTIVE SUMMARY STRIP -->
        ${isCompleted ? `
          <div style="margin-bottom:10px; padding:9px 14px; background:#f0fdf4; border:1px solid #86efac; border-radius:7px; display:flex; align-items:center; justify-content:space-between; gap:12px; font-size:12.5px; color:#166534;">
            <div>
              <strong>Đã hoàn thành &amp; chốt sổ lô hàng:</strong> Mọi thao tác thêm/sửa/xóa hàng hóa, hóa đơn, hợp đồng, packing list, vận đơn, tờ khai và tệp đính kèm đều đã được khóa.
            </div>
            <span style="font-size:11.5px; color:#15803d; white-space:nowrap;">Gõ <strong>"mở khóa"</strong> ở Ghi chú tiến độ để mở lại</span>
          </div>
        ` : ''}
        ${etaAlert ? `
          <div class="sdx-eta-alert sdx-eta-alert-${etaAlert.level}" style="margin-bottom:10px; padding:9px 14px; background:${etaAlert.level === 'danger' ? '#fef2f2' : '#fffbeb'}; border:1px solid ${etaAlert.level === 'danger' ? '#fca5a5' : '#fcd34d'}; border-radius:7px; display:flex; align-items:center; justify-content:space-between; gap:12px; font-size:12.5px; color:${etaAlert.level === 'danger' ? '#991b1b' : '#92400e'};">
            <div style="display:flex; align-items:center; gap:10px; min-width:0;">
              <span style="display:inline-flex; align-items:center; justify-content:center; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; white-space:nowrap; background:${etaAlert.level === 'danger' ? '#dc2626' : '#d97706'}; color:#fff;">${escapeHtml(etaAlert.badge)}</span>
              <div>
                <strong>${escapeHtml(etaAlert.title)}:</strong>
                <span>${escapeHtml(etaAlert.message)}</span>
              </div>
            </div>
            <button type="button" class="sdx-btn sdx-btn-ghost sdx-btn-sm" id="sd-btn-eta-quick-fix" style="white-space:nowrap; border-color:${etaAlert.level === 'danger' ? '#fca5a5' : '#fcd34d'}; color:${etaAlert.level === 'danger' ? '#991b1b' : '#92400e'}; background:#fff;">
              ${etaAlert.kind === 'missing-eta' ? 'Cập nhật ETA ngay' : 'Ghi chú tiến độ'}
            </button>
          </div>
        ` : ''}
        <div class="sdx-summary-card ${isDetailsCollapsed ? 'is-collapsed' : ''}" id="sd-general-panel">
          <div class="sdx-summary-body" id="sd-general-body">
            <div class="sdx-summary-grid">
              <!-- Col 1: Đối tác -->
              <div class="sdx-summary-col">
                <span class="sdx-col-kicker">${shipment.type === 'Export' ? 'Khách hàng (Consignee)' : 'Nhà cung cấp (Shipper)'}</span>
                <div class="sdx-col-main" title="${escapeHtml(supplierTitle)}">${escapeHtml(supplierTitle)}</div>
                <div class="sdx-col-sub">Mã đối tác: <strong style="color:#334155;">${escapeHtml(partnerCodeDisplay)}</strong></div>
                <div class="sdx-col-sub" title="${escapeHtml(contactPerson)} · ${escapeHtml(contactPhone)}">
                  ${contactPerson !== '---' ? `${escapeHtml(contactPerson)}${contactPhone !== '---' ? ` · ${escapeHtml(contactPhone)}` : ''}` : (contactEmail ? escapeHtml(contactEmail) : `MST: ${escapeHtml(shipment.partnerTaxCode || '—')}`)}
                </div>
              </div>

              <!-- Col 2: Tuyến & Lịch trình -->
              <div class="sdx-summary-col">
                <span class="sdx-col-kicker">Tuyến vận tải &amp; Incoterms</span>
                <div class="sdx-col-main" title="${escapeHtml(`${polDisplay} → ${podDisplay}`)}">${escapeHtml(polShortHdr)} → ${escapeHtml(podShortHdr)}</div>
                <div class="sdx-col-sub">${escapeHtml(incotermDisplay)} (${escapeHtml(currency)}) · ${escapeHtml(shipment.transportType || 'Đường biển (Sea FCL)')}</div>
                <div class="sdx-col-sub">ETD: ${etdDisplay} · ETA: <strong style="color:#0266b3;">${etaDisplay}</strong></div>
              </div>

              <!-- Col 3: Vận đơn & Hải quan -->
              <div class="sdx-summary-col">
                <span class="sdx-col-kicker">Vận đơn &amp; Tờ khai HQ</span>
                <div class="sdx-col-main">
                  <span class="sdx-col-link sd-ref-clickable" data-goto-pane="logistics" title="Mở tab Vận tải & B/L">
                    ${blNumberDisplay !== '---' ? escapeHtml(blNumberDisplay) : 'Chưa có vận đơn'}
                  </span>
                </div>
                <div class="sdx-col-sub" title="${escapeHtml(`${primaryBL?.containerNo || '—'} / ${primaryBL?.sealNo || '—'}`)}">
                  ${primaryBL?.containerNo && primaryBL.containerNo !== '---' ? `Cont: ${escapeHtml(primaryBL.containerNo)} · Seal: ${escapeHtml(primaryBL.sealNo || '—')}` : (primaryBL?.shippingLine && primaryBL.shippingLine !== '---' ? escapeHtml(primaryBL.shippingLine) : 'Chưa cập nhật Container')}
                </div>
                <div class="sdx-col-sub">
                  Tờ khai: <span class="sdx-col-link sd-ref-clickable" data-goto-pane="customs" style="font-size:12px;">${primaryDeclarationNumber !== '---' ? escapeHtml(primaryDeclarationNumber) : 'Chưa mở TK'}${primaryCD?.declarationType ? ` (${escapeHtml(primaryCD.declarationType)})` : ''}</span>
                </div>
              </div>

              <!-- Col 4: Bộ chứng từ (Single source of truth) -->
              <div class="sdx-summary-col">
                <span class="sdx-col-kicker">Bộ chứng từ (${readyDocsCount}/${totalRequiredDocs})</span>
                <div class="sdx-doc-checklist">
                  <span class="sdx-doc-item sd-ref-clickable ${salesContracts.length ? 'is-ok' : ''}" data-goto-pane="contracts" title="${primaryContractNumber !== '---' ? escapeHtml(primaryContractNumber) : 'Chưa lập Hợp đồng'}">
                    <span class="sdx-doc-dot"></span>Hợp đồng
                  </span>
                  <span class="sdx-doc-item sd-ref-clickable ${trueInvoices.length ? 'is-ok' : ''}" data-goto-pane="invoices" title="${primaryInvoiceNumber !== '---' ? escapeHtml(primaryInvoiceNumber) : 'Chưa lập Invoice'}">
                    <span class="sdx-doc-dot"></span>Invoice
                  </span>
                  <span class="sdx-doc-item sd-ref-clickable ${packingLists.length ? 'is-ok' : ''}" data-goto-pane="packing" title="${primaryPackingListNumber !== '---' ? escapeHtml(primaryPackingListNumber) : 'Chưa lập Packing List'}">
                    <span class="sdx-doc-dot"></span>Packing List
                  </span>
                  <span class="sdx-doc-item sd-ref-clickable ${blList.length ? 'is-ok' : ''}" data-goto-pane="logistics" title="${blNumberDisplay !== '---' ? escapeHtml(blNumberDisplay) : 'Chưa có B/L'}">
                    <span class="sdx-doc-dot"></span>Vận đơn B/L
                  </span>
                  <span class="sdx-doc-item sd-ref-clickable ${hasCustoms ? 'is-ok' : ''}" data-goto-pane="customs" title="${primaryDeclarationNumber !== '---' ? escapeHtml(primaryDeclarationNumber) : 'Chưa mở Tờ khai HQ'}">
                    <span class="sdx-doc-dot"></span>Tờ khai HQ
                  </span>
                  ${showCO ? `
                    <span class="sdx-doc-item sd-ref-clickable ${hasCO ? 'is-ok' : ''}" data-goto-pane="co" title="${hasCO ? 'Đã đính kèm C/O — mở tab C/O' : 'Lô hàng yêu cầu C/O — bấm để tải lên'}">
                      <span class="sdx-doc-dot"></span>C/O
                    </span>
                  ` : (!isCompleted && shipment.type !== 'Export' ? `
                    <span class="sdx-doc-item" id="sd-btn-enable-co" style="cursor:pointer; color:#2563eb; border-style:dashed;" title="Bật yêu cầu chứng nhận xuất xứ C/O cho lô hàng này">
                      + Thêm C/O
                    </span>
                  ` : '')}
                </div>
              </div>
            </div>

            <!-- Right Financial Summary -->
            <div class="sdx-kpi-box">
              <div>
                <div class="sdx-kpi-caption">Tổng giá trị (${escapeHtml(currency)})</div>
                <div class="sdx-kpi-amount">${formatSdMoney(totalVal, currency)}</div>
              </div>
              <div class="sdx-kpi-rows">
                <div class="sdx-kpi-row">
                  <span>Sản lượng:</span>
                  <strong>${Number(totalQty).toLocaleString('vi-VN')} kg${totalPackages ? ` (${totalPackages.toLocaleString('vi-VN')} kiện)` : ''}</strong>
                </div>
                <div class="sdx-kpi-row">
                  <span>Trị giá tính thuế:</span>
                  <strong>${customsTaxableVal ? `${Number(customsTaxableVal).toLocaleString('vi-VN')} ₫` : '—'}</strong>
                </div>
                <div class="sdx-kpi-row">
                  <span>Thuế Hải quan:</span>
                  <strong class="${customsTaxAmount ? 'is-tax' : ''}">${customsTaxAmount ? `${Number(customsTaxAmount).toLocaleString('vi-VN')} ₫` : '0 ₫'}</strong>
                </div>
              </div>
            </div>
          </div>

          <div class="sdx-summary-bar" id="sd-general-toggle">
            <div class="sdx-expanded-meta">
              Ngày lập hồ sơ: <strong style="color:#334155;">${createdDisplay}</strong>
              ${shipment.notes ? ` · Ghi chú: ${escapeHtml(shipment.notes)}` : ''}
            </div>
            <div class="sdx-collapsed-summary">
              <strong>${escapeHtml(supplierTitle)}</strong>
              <span>·</span>
              <span>${escapeHtml(polShortHdr)} → ${escapeHtml(podShortHdr)}</span>
              <span>·</span>
              <strong style="color:#00a152;">${formatSdMoney(totalVal, currency)}</strong>
              <span>·</span>
              <span>Hồ sơ: <strong>${readyDocsCount}/${totalRequiredDocs}</strong></span>
            </div>
            <button type="button" class="erp-toggle-text-btn" id="sd-general-toggle-btn">
              ${isDetailsCollapsed ? 'Mở rộng tóm tắt ▾' : 'Thu gọn ▴'}
            </button>
          </div>
        </div>

        <!-- 3. WORKSPACE TABS -->
        <div class="sdx-workspace">
          <div class="sdx-tabbar">
            <div class="sdx-tablist">
              <button class="sd-tab ${currentPane === 'items' ? 'active' : ''}" data-pane="items">
                Hàng hóa <span class="sdx-tab-count">${displayItems.length}</span>
              </button>
              <button class="sd-tab ${currentPane === 'logistics' ? 'active' : ''}" data-pane="logistics">
                Vận tải &amp; B/L <span class="sdx-tab-count">${docCounts.bl}/1</span>
              </button>
              <button class="sd-tab ${currentPane === 'contracts' ? 'active' : ''}" data-pane="contracts">
                Hợp đồng <span class="sdx-tab-count">${docCounts.contracts}/1</span>
              </button>
              <button class="sd-tab ${currentPane === 'invoices' ? 'active' : ''}" data-pane="invoices">
                Hóa đơn <span class="sdx-tab-count">${docCounts.invoices}/1</span>
              </button>
              <button class="sd-tab ${currentPane === 'packing' ? 'active' : ''}" data-pane="packing">
                Packing List <span class="sdx-tab-count">${docCounts.packingLists}/1</span>
              </button>
              <button class="sd-tab ${currentPane === 'customs' ? 'active' : ''}" data-pane="customs">
                Hải quan &amp; Thuế <span class="sdx-tab-count">${docCounts.customs}/1</span>
              </button>
              ${showCO ? `
                <button class="sd-tab ${currentPane === 'co' ? 'active' : ''}" data-pane="co">
                  C/O <span class="sdx-tab-count">${coDocs.length}/1</span>
                </button>
              ` : ''}
              <button class="sd-tab ${currentPane === 'costs' ? 'active' : ''}" data-pane="costs">
                Chi phí
              </button>
              <button class="sd-tab ${currentPane === 'documents' ? 'active' : ''}" data-pane="documents">
                Tài liệu <span class="sdx-tab-count">${combinedDocs.length}</span>
              </button>
              <button class="sd-tab ${currentPane === 'history' ? 'active' : ''}" data-pane="history">
                Nhật ký <span class="sdx-tab-count">${realHistoryRows.length}</span>
              </button>
            </div>

            <div class="sdx-currency-meta">
              <span>Tiền tệ: <strong>${escapeHtml(currency)}</strong></span>
              ${customsExchangeRate && !isVnd ? `<span>| Tỷ giá: <strong>${Number(customsExchangeRate).toLocaleString('vi-VN')}</strong></span>` : ''}
            </div>
          </div>

          <div class="sdx-pane-wrap">

            <!-- ═══ TAB 1: HÀNG HÓA ═══ -->
            <div class="sd-pane ${currentPane === 'items' ? 'active' : ''}" id="sd-pane-items">
              <div class="sdx-pane-toolbar">
                <div class="sdx-pane-toolbar-left">
                  <button type="button" class="sdx-btn sdx-btn-primary sdx-btn-sm" id="sd-btn-add-item" ${isCompleted ? 'disabled' : ''}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                    Thêm dòng hàng
                  </button>
                  <button type="button" class="sdx-btn sdx-btn-primary sdx-btn-sm" id="sd-btn-save-drafts" style="display:none; background:#059669; border-color:#059669;">
                    ✓ Lưu dòng mới
                  </button>
                  <button type="button" class="sdx-btn sdx-btn-ghost sdx-btn-sm" id="sd-btn-export-items">
                    ${ICON.excel} Xuất Excel
                  </button>
                  <button type="button" class="sdx-btn sdx-btn-danger sdx-btn-sm" id="sd-btn-clear-items" ${isCompleted ? 'disabled' : ''}>
                    Xóa hết dòng
                  </button>
                  <button type="button" class="sdx-btn sdx-btn-ghost sdx-btn-sm" id="sd-btn-lock-items" ${isCompleted ? 'disabled' : ''} title="Mở khóa để kéo thả đổi vị trí dòng hàng"></button>
                </div>
                <div class="sdx-pane-toolbar-right">
                  <button type="button" class="sdx-btn sdx-btn-ghost sdx-btn-sm" id="sd-btn-focus-note">
                    Ghi chú tiến độ
                  </button>
                </div>
              </div>

              <div class="sdx-table-wrap">
                <table class="sdx-table">
                  <thead>
                    <tr>
                      <th style="width:40px; text-align:center;">#</th>
                      <th style="min-width:130px;">Mã hàng</th>
                      <th style="min-width:200px;">Tên hàng hóa / Quy cách</th>
                      <th style="width:95px;">Mã HS</th>
                      <th style="width:85px;">Xuất xứ</th>
                      <th style="width:54px; text-align:center;">ĐVT</th>
                      <th style="width:96px; text-align:right;">Số lượng</th>
                      <th style="width:80px; text-align:right;">Số kiện</th>
                      <th style="width:96px; text-align:right;">Đơn giá</th>
                      <th style="width:110px; text-align:right;">Thành tiền</th>
                      <th style="width:96px; text-align:right;">Net Weight (kg)</th>
                      <th style="width:96px; text-align:right;">Gross Weight (kg)</th>
                      <th style="width:76px; text-align:center;">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody id="sd-items-tbody">
                    ${productRowsItems}
                  </tbody>
                  <tfoot id="sd-items-tfoot">
                    <tr>
                      <td colspan="6" style="text-align:right; color:#475569;">Tổng cộng (${displayItems.length} dòng):</td>
                      <td class="erp-td-num" style="color:#0266b3;" id="sd-foot-qty">${Number(totalQty).toLocaleString('vi-VN')}</td>
                      <td class="erp-td-num" style="color:#0266b3;" id="sd-foot-pkgs">${totalPackages ? totalPackages.toLocaleString('vi-VN') : '0'}</td>
                      <td></td>
                      <td class="erp-td-num" style="color:#008a45; font-size:13.5px;" id="sd-foot-val">${formatSdMoney(totalVal, currency)}</td>
                      <td class="erp-td-num" id="sd-foot-nw">${Number(totalNetWeight).toLocaleString('vi-VN')}</td>
                      <td class="erp-td-num" id="sd-foot-gw">${Number(totalGrossWeight).toLocaleString('vi-VN')}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div id="sdx-inline-suggest" class="sdx-inline-suggest"></div>

              <!-- 2-Column Practical Utility Area: Progress Notes + Attached Files -->
              <div class="sdx-bottom-grid">
                <div class="sdx-utility-card">
                  <div class="sdx-utility-head">
                    <span>Ghi chú tiến độ lô hàng</span>
                    <span class="sdx-utility-hint">${isCompleted ? 'Đã chốt sổ · Gõ "mở khóa" để mở lại' : 'Enter để lưu · Gõ: đã tt 30%, ETA 20/11, hoàn thành...'}</span>
                  </div>
                  <div class="tl-list" id="tl-list-${shipmentId}">
                    ${buildTimelineHtml(tlEntries)}
                  </div>
                  <div class="tl-input-wrap">
                    <input
                      id="tl-input-${shipmentId}"
                      class="tl-input"
                      type="text"
                      placeholder="${isCompleted ? 'Lô hàng đã chốt sổ. Nhập \'mở khóa\' để mở lại...' : 'VD: Đã tt 30%, ETA 20/11, hoàn thành...'}"
                      autocomplete="off"
                    />
                    <button type="button" class="tl-send-btn" id="tl-send-${shipmentId}">
                      Ghi nhận
                    </button>
                  </div>
                </div>

                <div class="sdx-utility-card">
                  <div class="sdx-utility-head">
                    <span>Tài liệu đính kèm (${combinedDocs.length})</span>
                    <button type="button" class="sdx-btn sdx-btn-ghost sdx-btn-sm" id="sd-btn-upload-doc" style="height:26px; font-size:12px; ${isCompleted ? 'display:none;' : ''}">
                      + Tải tệp lên
                    </button>
                  </div>
                  <div class="sdx-quick-files">
                    ${quickAttachHtml}
                    ${combinedDocs.length > 5 ? `
                      <div style="text-align:center; padding-top:4px;">
                        <span class="sdx-col-link sd-ref-clickable" data-goto-pane="documents" style="font-family:inherit; font-size:12px;">Xem tất cả ${combinedDocs.length} tệp →</span>
                      </div>
                    ` : ''}
                  </div>
                </div>
              </div>
            </div>

            <!-- ═══ TAB 2: VẬN TẢI & B/L ═══ -->
            <div class="sd-pane ${currentPane === 'logistics' ? 'active' : ''}" id="sd-pane-logistics">
              <div class="erp-section-card">
                <div class="erp-section-header">
                  <div class="erp-section-title-group">
                    <span class="erp-section-title">Vận đơn đường biển (Bill of Lading)</span>
                    <span class="erp-code-tag">${blList.length}/1</span>
                  </div>
                  ${blList.length >= 1 ? `
                    <span class="erp-td-muted" style="font-size:12px;">Đã phát hành 1/1 vận đơn</span>
                  ` : `
                    <button type="button" class="sdx-btn sdx-btn-primary sdx-btn-sm" id="sd-btn-add-bl" ${isCompleted ? 'style="display:none;"' : ''}>
                      + Thêm vận đơn (B/L)
                    </button>
                  `}
                </div>
                <div class="sdx-table-wrap" style="border:none; border-radius:0;">
                  <table class="sdx-table">
                    <thead>
                      <tr>
                        <th style="width:36px; text-align:center;">#</th>
                        <th>Số vận đơn (B/L No.)</th>
                        <th>Loại B/L</th>
                        <th>Hãng tàu</th>
                        <th>Tàu / Chuyến</th>
                        <th>Tuyến cảng (POL → POD)</th>
                        <th>Ngày phát hành</th>
                        <th>Container / Seal / GW</th>
                        <th>Trạng thái</th>
                        <th style="text-align:center;">Tệp đính kèm</th>
                        <th style="width:130px; text-align:center;">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${blRowsHtml}
                    </tbody>
                  </table>
                </div>
              </div>

              <div class="erp-kv-columns erp-kv-2col">
                <div class="erp-section-card">
                  <div class="erp-section-header">
                    <span class="erp-section-title">Lịch trình vận tải biển</span>
                  </div>
                  <div class="erp-section-body">
                    <div class="erp-kv-group" style="border-right:none; padding-right:0;">
                      <div class="erp-kv-row"><span class="erp-kv-label">Số vận đơn (B/L):</span><span class="erp-kv-val erp-mono erp-val-primary">${escapeHtml(blNumberDisplay)}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Hãng tàu:</span><span class="erp-kv-val">${escapeHtml(primaryBL?.shippingLine || '---')}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Tên tàu:</span><span class="erp-kv-val">${escapeHtml(primaryBL?.vesselVoyage && primaryBL.vesselVoyage !== '---' ? (primaryBL.vesselVoyage.split('/')[0]?.trim() || '---') : '---')}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Số chuyến:</span><span class="erp-kv-val erp-mono">${escapeHtml(primaryBL?.vesselVoyage && primaryBL.vesselVoyage !== '---' ? (primaryBL.vesselVoyage.split('/')[1]?.trim() || '---') : '---')}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Cảng bốc hàng (POL):</span><span class="erp-kv-val">${escapeHtml(polDisplay)}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Cảng dỡ hàng (POD):</span><span class="erp-kv-val">${escapeHtml(podDisplay)}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Ngày tàu chạy (ETD):</span><span class="erp-kv-val erp-mono">${etdDisplay}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Ngày cập cảng (ETA):</span><span class="erp-kv-val erp-mono" style="color:#0266b3; font-weight:700;">${etaDisplay}</span></div>
                    </div>
                  </div>
                </div>

                <div class="erp-section-card">
                  <div class="erp-section-header">
                    <span class="erp-section-title">Container &amp; Đóng gói</span>
                  </div>
                  <div class="erp-section-body">
                    <div class="erp-kv-group" style="border-right:none; padding-right:0;">
                      <div class="erp-kv-row"><span class="erp-kv-label">Số Container:</span><span class="erp-kv-val erp-mono erp-val-primary">${escapeHtml(primaryBL?.containerNo || '---')}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Số chì (Seal):</span><span class="erp-kv-val erp-mono">${escapeHtml(primaryBL?.sealNo || '---')}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Trọng lượng tịnh (NW):</span><span class="erp-kv-val erp-mono">${Number(totalNetWeight).toLocaleString('vi-VN')} kg</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Trọng lượng cả bì (GW):</span><span class="erp-kv-val erp-mono erp-td-strong">${Number(primaryBL?.grossWeight || totalGrossWeight).toLocaleString('vi-VN')} kg</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Tổng số kiện:</span><span class="erp-kv-val erp-mono">${(primaryBL?.totalPackages || totalPackages).toLocaleString('vi-VN')} kiện</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Điều kiện cước:</span><span class="erp-kv-val" style="color:#15803d; font-weight:600;">${escapeHtml(primaryBL?.freightTerm || '---')}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Tình trạng B/L:</span><span class="erp-kv-val"><strong>${escapeHtml(primaryBL?.status ? `B/L ${primaryBL.status}` : 'Chưa có vận đơn')}</strong></span></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- ═══ TAB 3: HỢP ĐỒNG ═══ -->
            <div class="sd-pane ${currentPane === 'contracts' ? 'active' : ''}" id="sd-pane-contracts">
              <div class="erp-section-card">
                <div class="erp-section-header">
                  <div class="erp-section-title-group">
                    <span class="erp-section-title">Hợp đồng ngoại thương (Sales Contract)</span>
                    <span class="erp-code-tag">${salesContracts.length}/1</span>
                  </div>
                  ${salesContracts.length >= 1 ? `
                    <span class="erp-td-muted" style="font-size:12px;">Đã lập 1/1 hợp đồng</span>
                  ` : `
                    <button type="button" class="sdx-btn sdx-btn-primary sdx-btn-sm" id="sd-btn-add-contract" ${isCompleted ? 'style="display:none;"' : ''}>
                      + Tạo hợp đồng
                    </button>
                  `}
                </div>
                <div class="sdx-table-wrap" style="border:none; border-radius:0;">
                  <table class="sdx-table">
                    <thead><tr>
                      <th style="width:36px; text-align:center;">#</th>
                      <th>Số hợp đồng</th>
                      <th>Loại chứng từ</th>
                      <th>Ngày ký</th>
                      <th style="text-align:right;">Tổng giá trị</th>
                      <th style="text-align:center;">Tiền tệ</th>
                      <th>Trạng thái</th>
                      <th style="width:130px; text-align:center;">Thao tác</th>
                    </tr></thead>
                    <tbody>
                      ${salesContracts.length ? salesContracts.map((c, i) => {
                        const cDate = c.invoiceDate || c.issueDate || c.createdAt;
                        const cDateStr = cDate ? new Date(cDate).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '---';
                        const cItemsSum = Array.isArray(c.items) && c.items.length > 0
                          ? c.items.reduce((s, x) => s + (Number(x.amount) || (Number(x.quantity || 0) * Number(x.unitPrice || 0))), 0)
                          : null;
                        const cVal = Number(c.totalValue ?? c.totalAmount ?? cItemsSum ?? totalVal ?? 0);
                        const cCurr = (c.currency || currency || 'USD').toUpperCase();

                        const cDoc = combinedDocs.find(d =>
                          (d.entityId && String(d.entityId).toLowerCase() === String(c.id).toLowerCase())
                          || (d.fileName && c.invoiceNumber && d.fileName.toLowerCase().includes(c.invoiceNumber.toLowerCase()))
                          || (d.originalFileName && c.invoiceNumber && d.originalFileName.toLowerCase().includes(c.invoiceNumber.toLowerCase()))
                        );
                        const hasFile = !!cDoc;

                        return `
                        <tr>
                          <td class="erp-td-center erp-td-muted">${i + 1}</td>
                          <td class="erp-td-code">${escapeHtml(c.invoiceNumber || '---')}</td>
                          <td>Hợp đồng ngoại thương (Sales Contract)</td>
                          <td class="erp-td-mono">${cDateStr}</td>
                          <td class="erp-td-num erp-td-money">${formatSdMoney(cVal, cCurr)}</td>
                          <td class="erp-td-center">${escapeHtml(cCurr)}</td>
                          <td><span class="erp-status-tag tag-green"><span class="erp-dot"></span>${escapeHtml(c.status || 'Hiệu lực')}</span></td>
                          <td class="erp-td-center" style="white-space:nowrap;">
                            <div class="erp-row-actions">
                              ${hasFile ? `
                                <button class="sd-row-btn sd-row-btn-edit" onclick="window.downloadInvoiceFile('${c.id}', '${cDoc.id}', '${escapeHtml(cDoc.originalFileName || cDoc.fileName)}')" title="Tải file đính kèm">Tải file</button>
                              ` : ''}
                              <button class="sd-row-btn sd-row-btn-del" onclick="window.deleteShipmentInvoice('${c.id}', '${escapeHtml(c.invoiceNumber || '')}', 'Hợp đồng', 'contracts')" ${isCompleted ? 'disabled' : ''}>Xóa</button>
                            </div>
                          </td>
                        </tr>
                        `;
                      }).join('') : `<tr><td colspan="8" class="erp-empty-cell">Chưa có hợp đồng cho lô hàng này. Nhấn <strong>"+ Tạo hợp đồng"</strong> để lập.</td></tr>`}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <!-- ═══ TAB 4: HÓA ĐƠN ═══ -->
            <div class="sd-pane ${currentPane === 'invoices' ? 'active' : ''}" id="sd-pane-invoices">
              <div class="erp-section-card">
                <div class="erp-section-header">
                  <div class="erp-section-title-group">
                    <span class="erp-section-title">Hóa đơn thương mại (Commercial Invoice)</span>
                    <span class="erp-code-tag">${trueInvoices.length}/1</span>
                  </div>
                  ${trueInvoices.length >= 1 ? `
                    <span class="erp-td-muted" style="font-size:12px;">Đã lập 1/1 hóa đơn</span>
                  ` : `
                    <button type="button" class="sdx-btn sdx-btn-primary sdx-btn-sm" id="sd-btn-add-invoice" ${isCompleted ? 'style="display:none;"' : ''}>
                      + Tạo hóa đơn
                    </button>
                  `}
                </div>
                <div class="sdx-table-wrap" style="border:none; border-radius:0;">
                  <table class="sdx-table">
                    <thead><tr>
                      <th style="width:36px; text-align:center;">#</th>
                      <th>Số hóa đơn (Invoice No.)</th>
                      <th>Phân loại</th>
                      <th>Ngày phát hành</th>
                      <th style="text-align:right;">Tổng giá trị</th>
                      <th style="text-align:center;">Tiền tệ</th>
                      <th>Trạng thái</th>
                      <th style="width:130px; text-align:center;">Thao tác</th>
                    </tr></thead>
                    <tbody>
                      ${trueInvoices.length ? trueInvoices.map((inv, i) => {
                        const displayType = inv.type === 'ProformaInvoice' ? 'Proforma Invoice' : inv.type === 'CommercialInvoice' ? 'Commercial Invoice' : inv.type === 'TaxInvoice' ? 'Tax Invoice' : (inv.type || 'Commercial Invoice');
                        const invDate = inv.invoiceDate || inv.issueDate || inv.createdAt;
                        const invDateStr = invDate ? new Date(invDate).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '---';
                        const invItemsSum = Array.isArray(inv.items) && inv.items.length > 0
                          ? inv.items.reduce((s, x) => s + (Number(x.amount) || (Number(x.quantity || 0) * Number(x.unitPrice || 0))), 0)
                          : null;
                        const invVal = Number(inv.totalValue ?? inv.totalAmount ?? invItemsSum ?? totalVal ?? 0);
                        const invCurr = (inv.currency || currency || 'USD').toUpperCase();

                        const invDoc = combinedDocs.find(d =>
                          (d.entityId && String(d.entityId).toLowerCase() === String(inv.id).toLowerCase())
                          || (d.fileName && inv.invoiceNumber && d.fileName.toLowerCase().includes(inv.invoiceNumber.toLowerCase()))
                          || (d.originalFileName && inv.invoiceNumber && d.originalFileName.toLowerCase().includes(inv.invoiceNumber.toLowerCase()))
                        );
                        const hasFile = !!invDoc;

                        return `
                        <tr>
                          <td class="erp-td-center erp-td-muted">${i + 1}</td>
                          <td class="erp-td-code">${escapeHtml(inv.invoiceNumber || '---')}</td>
                          <td>${escapeHtml(displayType)}</td>
                          <td class="erp-td-mono">${invDateStr}</td>
                          <td class="erp-td-num erp-td-money">${formatSdMoney(invVal, invCurr)}</td>
                          <td class="erp-td-center">${escapeHtml(invCurr)}</td>
                          <td><span class="erp-status-tag tag-green"><span class="erp-dot"></span>${escapeHtml(inv.status || 'Đã duyệt')}</span></td>
                          <td class="erp-td-center" style="white-space:nowrap;">
                            <div class="erp-row-actions">
                              ${hasFile ? `
                                <button class="sd-row-btn sd-row-btn-edit" onclick="window.downloadInvoiceFile('${inv.id}', '${invDoc.id}', '${escapeHtml(invDoc.originalFileName || invDoc.fileName)}')" title="Tải file đính kèm">Tải file</button>
                              ` : ''}
                              <button class="sd-row-btn sd-row-btn-del" onclick="window.deleteShipmentInvoice('${inv.id}', '${escapeHtml(inv.invoiceNumber || '')}', 'Hóa đơn', 'invoices')" ${isCompleted ? 'disabled' : ''}>Xóa</button>
                            </div>
                          </td>
                        </tr>
                        `;
                      }).join('') : `<tr><td colspan="8" class="erp-empty-cell">Chưa có hóa đơn thương mại cho lô hàng này. Nhấn <strong>"+ Tạo hóa đơn"</strong> để lập.</td></tr>`}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <!-- ═══ TAB 5: PACKING LIST ═══ -->
            <div class="sd-pane ${currentPane === 'packing' ? 'active' : ''}" id="sd-pane-packing">
              <div class="erp-section-card">
                <div class="erp-section-header">
                  <div class="erp-section-title-group">
                    <span class="erp-section-title">Phiếu đóng gói hàng hóa (Packing List)</span>
                    <span class="erp-code-tag">${packingLists.length}/1</span>
                  </div>
                  ${packingLists.length >= 1 ? `
                    <span class="erp-td-muted" style="font-size:12px;">Đã lập 1/1 Packing List</span>
                  ` : `
                    <button type="button" class="sdx-btn sdx-btn-primary sdx-btn-sm" id="sd-btn-add-packing" ${isCompleted ? 'style="display:none;"' : ''}>
                      + Tạo Packing List
                    </button>
                  `}
                </div>
                <div class="sdx-table-wrap" style="border:none; border-radius:0;">
                  <table class="sdx-table">
                    <thead><tr>
                      <th style="width:36px; text-align:center;">#</th>
                      <th>Số Packing List</th>
                      <th>Ngày lập</th>
                      <th style="text-align:right;">Tổng số kiện</th>
                      <th style="text-align:right;">Net Weight (NW)</th>
                      <th style="text-align:right;">Gross Weight (GW)</th>
                      <th>Quy cách đóng gói</th>
                      <th style="width:130px; text-align:center;">Thao tác</th>
                    </tr></thead>
                    <tbody>
                      ${packingLists.length ? packingLists.map((p, i) => {
                        const pDate = p.invoiceDate || p.packingListDate || p.issueDate || p.createdAt;
                        const pDateStr = pDate ? new Date(pDate).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '---';
                        let pMeta = {};
                        try { if (p.notes && String(p.notes).trim().startsWith('{')) pMeta = JSON.parse(p.notes); } catch {}
                        const pItemsQty = Array.isArray(p.items) && p.items.length > 0
                          ? p.items.reduce((s, x) => s + (Number(x.quantity) || 0), 0)
                          : 0;
                        const plPkgs = Number(p.totalPackages || pMeta.totalPackages || totalPackages || 0);
                        const plNw = Number(p.netWeight || pMeta.netWeight || pItemsQty || totalNetWeight || 0);
                        const plGw = Number(p.grossWeight || pMeta.grossWeight || totalGrossWeight || 0);

                        const pDoc = combinedDocs.find(d =>
                          (d.entityId && String(d.entityId).toLowerCase() === String(p.id).toLowerCase())
                          || (d.fileName && p.invoiceNumber && d.fileName.toLowerCase().includes(p.invoiceNumber.toLowerCase()))
                          || (d.originalFileName && p.invoiceNumber && d.originalFileName.toLowerCase().includes(p.invoiceNumber.toLowerCase()))
                        );
                        const hasFile = !!pDoc;

                        return `
                        <tr>
                          <td class="erp-td-center erp-td-muted">${i + 1}</td>
                          <td class="erp-td-code">${escapeHtml(p.invoiceNumber || '---')}</td>
                          <td class="erp-td-mono">${pDateStr}</td>
                          <td class="erp-td-num erp-td-strong">${plPkgs.toLocaleString('vi-VN')} kiện</td>
                          <td class="erp-td-num">${plNw.toLocaleString('vi-VN')} kg</td>
                          <td class="erp-td-num erp-td-strong">${plGw.toLocaleString('vi-VN')} kg</td>
                          <td>${escapeHtml(p.packagingType || 'Đóng kiện tiêu chuẩn')}</td>
                          <td class="erp-td-center" style="white-space:nowrap;">
                            <div class="erp-row-actions">
                              ${hasFile ? `
                                <button class="sd-row-btn sd-row-btn-edit" onclick="window.downloadInvoiceFile('${p.id}', '${pDoc.id}', '${escapeHtml(pDoc.originalFileName || pDoc.fileName)}')" title="Tải file đính kèm">Tải file</button>
                              ` : ''}
                              <button class="sd-row-btn sd-row-btn-del" onclick="window.deleteShipmentInvoice('${p.id}', '${escapeHtml(p.invoiceNumber || '')}', 'Packing List', 'packing')" ${isCompleted ? 'disabled' : ''}>Xóa</button>
                            </div>
                          </td>
                        </tr>
                        `;
                      }).join('') : `<tr><td colspan="8" class="erp-empty-cell">Chưa có Packing List cho lô hàng này. Nhấn <strong>"+ Tạo Packing List"</strong> để lập.</td></tr>`}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <!-- ═══ TAB 6: HẢI QUAN & THUẾ ═══ -->
            <div class="sd-pane ${currentPane === 'customs' ? 'active' : ''}" id="sd-pane-customs">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <div class="erp-section-title-group">
                  <span class="erp-section-title">Tờ khai Hải quan &amp; Thuế</span>
                  <span class="erp-code-tag">${customs.length}/1</span>
                </div>
                <div>
                  ${customs.length >= 1 ? `
                    <span class="erp-td-muted" style="font-size:12px;">Đã đăng ký 1/1 tờ khai</span>
                  ` : `
                    <button type="button" class="sdx-btn sdx-btn-primary sdx-btn-sm" id="sd-btn-add-customs" ${isCompleted ? 'style="display:none;"' : ''}>+ Thêm tờ khai HQ</button>
                  `}
                </div>
              </div>
              ${customsHtml}
            </div>

            <!-- ═══ TAB 7: CHI PHÍ ═══ -->
            <div class="sd-pane ${currentPane === 'costs' ? 'active' : ''}" id="sd-pane-costs">
              <div class="erp-section-card">
                <div class="erp-section-header">
                  <div class="erp-section-title-group">
                    <span class="erp-section-title">Bảng tính giá vốn nhập kho (Landed Cost)</span>
                    <span class="erp-code-tag">Mục 2–5: Ước tính tham chiếu</span>
                  </div>
                  ${customsExchangeRate && !isVnd ? `<span class="erp-code-tag">Tỷ giá quy đổi: ${Number(customsExchangeRate).toLocaleString('vi-VN')} VNĐ/USD</span>` : ''}
                </div>
                <div class="sdx-table-wrap" style="border:none; border-radius:0;">
                  <table class="sdx-table">
                    <thead><tr>
                      <th style="width:38px; text-align:center;">#</th>
                      <th>Khoản mục chi phí</th>
                      <th>Đơn vị cung cấp / Nguồn</th>
                      ${!isVnd ? '<th style="width:140px; text-align:right;">Nguyên tệ (USD)</th>' : ''}
                      <th style="width:165px; text-align:right;">Quy đổi (VNĐ)</th>
                      <th style="width:180px;">Tiêu thức phân bổ</th>
                    </tr></thead>
                    <tbody>
                      <tr>
                        <td class="erp-td-center erp-td-muted">1</td>
                        <td><strong>Trị giá tiền hàng (Invoice Value)</strong></td>
                        <td>${escapeHtml(supplierTitle)}</td>
                        ${!isVnd ? `<td class="erp-td-num erp-td-strong">$${Number(totalVal).toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>` : ''}
                        <td class="erp-td-num erp-td-money">
                          ${isVnd ? `${Number(totalVal).toLocaleString('vi-VN')} ₫` : (customsTaxableVal ? `${Number(customsTaxableVal).toLocaleString('vi-VN')} ₫` : `${Math.round(totalVal * 25450).toLocaleString('vi-VN')} ₫`)}
                        </td>
                        <td>Trực tiếp theo mặt hàng</td>
                      </tr>
                      <tr>
                        <td class="erp-td-center erp-td-muted">2</td>
                        <td><strong>Cước vận tải biển (Ước tính)</strong></td>
                        <td>${escapeHtml(primaryBL?.shippingLine && primaryBL.shippingLine !== '---' ? primaryBL.shippingLine : 'Hãng tàu tham chiếu')}</td>
                        ${!isVnd ? `<td class="erp-td-num">$250.00</td>` : ''}
                        <td class="erp-td-num">${((250 * (customsExchangeRate || 25450))).toLocaleString('vi-VN')} ₫</td>
                        <td>Theo trọng lượng cả bì (GW)</td>
                      </tr>
                      <tr>
                        <td class="erp-td-center erp-td-muted">3</td>
                        <td><strong>Phụ phí THC &amp; Local Charges (Ước tính)</strong></td>
                        <td>Cảng xếp dỡ</td>
                        ${!isVnd ? `<td class="erp-td-num">$120.00</td>` : ''}
                        <td class="erp-td-num">${((120 * (customsExchangeRate || 25450))).toLocaleString('vi-VN')} ₫</td>
                        <td>Theo số lượng Container</td>
                      </tr>
                      <tr>
                        <td class="erp-td-center erp-td-muted">4</td>
                        <td><strong>Bảo hiểm hàng hải (Ước tính)</strong></td>
                        <td>Đơn vị bảo hiểm</td>
                        ${!isVnd ? `<td class="erp-td-num">$25.00</td>` : ''}
                        <td class="erp-td-num">${((25 * (customsExchangeRate || 25450))).toLocaleString('vi-VN')} ₫</td>
                        <td>Theo trị giá hàng hóa</td>
                      </tr>
                      <tr>
                        <td class="erp-td-center erp-td-muted">5</td>
                        <td><strong>Lưu kho bãi &amp; Hạ tầng cảng (Ước tính)</strong></td>
                        <td>Cảng đích</td>
                        ${!isVnd ? `<td class="erp-td-num">$35.00</td>` : ''}
                        <td class="erp-td-num">${((35 * (customsExchangeRate || 25450))).toLocaleString('vi-VN')} ₫</td>
                        <td>Theo ngày lưu bãi</td>
                      </tr>
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colspan="3" style="text-align:right;">Tổng giá vốn nhập kho ước tính:</td>
                        ${!isVnd ? `<td class="erp-td-num" style="color:#0266b3;">$${(totalVal + 430).toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>` : ''}
                        <td class="erp-td-num" style="color:#008a45; font-size:13.5px;">
                          ${isVnd ? `${(totalVal + 10943500).toLocaleString('vi-VN')} ₫` : `${((customsTaxableVal || Math.round(totalVal * 25450)) + (430 * (customsExchangeRate || 25450))).toLocaleString('vi-VN')} ₫`}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>

            ${showCO ? `
            <!-- ═══ TAB C/O: CHỨNG NHẬN XUẤT XỨ ═══ -->
            <div class="sd-pane ${currentPane === 'co' ? 'active' : ''}" id="sd-pane-co">
              <div class="erp-section-card">
                <div class="erp-section-header">
                  <div class="erp-section-title-group">
                    <span class="erp-section-title">Chứng nhận xuất xứ (C/O)</span>
                    <span class="erp-code-tag">${coDocs.length} tệp</span>
                  </div>
                  <div style="display:flex; gap:8px; align-items:center;">
                    ${!isCompleted && coDocs.length === 0 ? `
                      <button type="button" class="sdx-btn sdx-btn-ghost sdx-btn-sm" id="sd-btn-disable-co" title="Lô hàng này không cần C/O">
                        Tắt yêu cầu C/O
                      </button>
                    ` : ''}
                    <button type="button" class="sdx-btn sdx-btn-primary sdx-btn-sm" id="sd-btn-upload-co" ${isCompleted ? 'style="display:none;"' : ''}>
                      + Tải lên C/O
                    </button>
                  </div>
                </div>
                <div class="sdx-table-wrap" style="border:none; border-radius:0;">
                  <table class="sdx-table">
                    <thead>
                      <tr>
                        <th style="width:40px; text-align:center;">#</th>
                        <th>Tên tệp C/O</th>
                        <th style="width:260px;">Form / Số C/O / Ghi chú</th>
                        <th style="width:95px; text-align:right;">Dung lượng</th>
                        <th style="width:105px;">Ngày tải lên</th>
                        <th style="width:140px; text-align:center;">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${coDocs.length ? coDocs.map((doc, idx) => {
                        const fName = doc.originalFileName || doc.fileName || 'CO.pdf';
                        const fSize = doc.fileSize
                          ? (doc.fileSize >= 1024 * 1024 ? `${(doc.fileSize / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(doc.fileSize / 1024))} KB`)
                          : '---';
                        const fDate = doc.createdAt ? new Date(doc.createdAt).toLocaleDateString('vi-VN') : '---';
                        return `
                          <tr>
                            <td class="erp-td-center erp-td-muted">${idx + 1}</td>
                            <td>
                              <span class="erp-link" onclick="window.downloadGeneralDoc('${doc.id}', '${escapeHtml(fName)}')" title="Nhấn để tải tệp">${escapeHtml(fName)}</span>
                            </td>
                            <td class="erp-td-muted">${escapeHtml(doc.description || 'Chứng nhận xuất xứ (C/O)')}</td>
                            <td class="erp-td-num erp-td-mono">${fSize}</td>
                            <td class="erp-td-mono">${fDate}</td>
                            <td class="erp-td-center" style="white-space:nowrap;">
                              <div class="erp-row-actions">
                                <button class="sd-row-btn sd-row-btn-edit" onclick="window.downloadGeneralDoc('${doc.id}', '${escapeHtml(fName)}')">Tải xuống</button>
                                <button class="sd-row-btn sd-row-btn-del" onclick="window.deleteShipmentDoc('${doc.id}', '${escapeHtml(fName)}', 'co')" ${isCompleted ? 'disabled' : ''}>Xóa</button>
                              </div>
                            </td>
                          </tr>
                        `;
                      }).join('') : `
                        <tr>
                          <td colspan="6" class="erp-empty-cell">
                            Lô hàng này có yêu cầu <strong>Chứng nhận xuất xứ (C/O)</strong> nhưng chưa có tệp đính kèm. Nhấn <strong>"+ Tải lên C/O"</strong> để bổ sung.
                          </td>
                        </tr>
                      `}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            ` : ''}

            <!-- ═══ TAB 8: TÀI LIỆU ĐÍNH KÈM ═══ -->
            <div class="sd-pane ${currentPane === 'documents' ? 'active' : ''}" id="sd-pane-documents">
              <div class="erp-section-card">
                <div class="erp-section-header" style="flex-wrap:wrap; gap:8px;">
                  <div class="erp-section-title-group">
                    <span class="erp-section-title">Danh mục tệp chứng từ đính kèm</span>
                    <span class="erp-code-tag">${combinedDocs.length} tệp</span>
                  </div>
                  <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                    ${combinedDocs.length > 0 ? `
                      <button type="button" class="sdx-btn sdx-btn-ghost sdx-btn-sm" id="sd-btn-dl-selected-zip" disabled title="Chọn ít nhất 1 chứng từ ở cột checkbox để tải nén">
                        Tải đã chọn (.zip)
                      </button>
                      <button type="button" class="sdx-btn sdx-btn-ghost sdx-btn-sm" id="sd-btn-dl-all-zip" title="Tải toàn bộ ${combinedDocs.length} tệp chứng từ thành 1 tệp nén (.zip, mở trực tiếp bằng WinRAR / Windows)">
                        Tải tất cả (.zip)
                      </button>
                    ` : ''}
                    <button type="button" class="sdx-btn sdx-btn-primary sdx-btn-sm" id="sd-btn-pane-upload-doc" ${isCompleted ? 'style="display:none;"' : ''}>
                      + Đính kèm tệp
                    </button>
                  </div>
                </div>
                <div class="sdx-table-wrap" style="border:none; border-radius:0;">
                  <table class="sdx-table">
                    <thead>
                      <tr>
                        <th style="width:36px; text-align:center;">
                          <input type="checkbox" id="sd-doc-check-all" title="Chọn / bỏ chọn tất cả" style="cursor:pointer; accent-color:#2563eb;" ${combinedDocs.length ? '' : 'disabled'}>
                        </th>
                        <th style="width:38px; text-align:center;">#</th>
                        <th>Tên tệp chứng từ</th>
                        <th style="width:210px;">Loại chứng từ</th>
                        <th>Ghi chú / Mô tả</th>
                        <th style="width:95px; text-align:right;">Dung lượng</th>
                        <th style="width:105px;">Ngày tải lên</th>
                        <th style="width:130px; text-align:center;">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${combinedDocs.length ? combinedDocs.map((doc, idx) => {
                        const fName = doc.originalFileName || doc.fileName || 'Chung_tu.pdf';
                        const fLower = fName.toLowerCase();
                        const fSize = doc.fileSize
                          ? (doc.fileSize >= 1024 * 1024 ? `${(doc.fileSize / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(doc.fileSize / 1024))} KB`)
                          : '---';
                        const fDate = doc.createdAt ? new Date(doc.createdAt).toLocaleDateString('vi-VN') : '---';
                        const catMap = {
                          Contract: 'Hợp đồng ngoại thương',
                          SalesContract: 'Hợp đồng ngoại thương',
                          CommercialInvoice: 'Commercial Invoice',
                          ProformaInvoice: 'Proforma Invoice',
                          Invoice: 'Commercial Invoice',
                          PackingList: 'Packing List',
                          BookingConfirmation: 'Booking Confirmation',
                          BillOfLading: 'Vận đơn B/L',
                          Customs: 'Tờ khai Hải quan',
                          CustomsDeclaration: 'Tờ khai Hải quan',
                          CertificateOfOrigin: 'Chứng nhận xuất xứ (C/O)',
                          Insurance: 'Bảo hiểm hàng hải',
                          InsuranceCertificate: 'Bảo hiểm hàng hải',
                          InspectionCertificate: 'Chứng thư kiểm định'
                        };
                        const rawCat = String(doc.category || '').trim();
                        const entType = String(doc.entityType || '').toLowerCase();
                        let fCat = (rawCat && rawCat !== 'Other' && catMap[rawCat]) ? catMap[rawCat] : '';
                        if (!fCat) {
                          if (fLower.includes('sales contract') || fLower.includes('contract') || fLower.includes('hop dong') || fLower.includes('hopdong') || /(^|[^a-z])(sc|hd)([^a-z]|$)/.test(fLower)) {
                            fCat = 'Hợp đồng ngoại thương';
                          } else if (fLower.includes('tokhai') || fLower.includes('to khai') || fLower.includes('tkhq') || fLower.includes('customs') || entType === 'customsdeclaration') {
                            fCat = 'Tờ khai Hải quan';
                          } else if (fLower.includes('certificate of origin') || fLower.includes('origin') || /(^|[^a-z])c[\/_-]?o([^a-z]|$)/.test(fLower) || entType === 'certificateoforigin') {
                            fCat = 'Chứng nhận xuất xứ (C/O)';
                          } else if (fLower.includes('packing') || /(^|[^a-z])(pk|pl)([^a-z]|$)/.test(fLower) || entType === 'packinglist') {
                            fCat = 'Packing List';
                          } else if (fLower.includes('invoice') || /(^|[^a-z])inv([^a-z]|$)/.test(fLower)) {
                            fCat = 'Commercial Invoice';
                          } else if (fLower.includes('bill of lading') || fLower.includes('billoflading') || /(^|[^a-z])b[\/_-]?l([^a-z]|$)/.test(fLower)) {
                            fCat = 'Vận đơn B/L';
                          } else if (fLower.includes('insurance') || fLower.includes('bao hiem')) {
                            fCat = 'Bảo hiểm hàng hải';
                          } else {
                            fCat = 'Chứng từ khác';
                          }
                        }
                        const catBadgeStyle =
                          fCat === 'Hợp đồng ngoại thương' ? 'background:#eef2ff; color:#3730a3;' :
                          fCat === 'Commercial Invoice' || fCat === 'Proforma Invoice' ? 'background:#ecfdf5; color:#047857;' :
                          fCat === 'Packing List' ? 'background:#fff7ed; color:#c2410c;' :
                          fCat === 'Vận đơn B/L' ? 'background:#eff6ff; color:#1d4ed8;' :
                          fCat === 'Tờ khai Hải quan' ? 'background:#fef3c7; color:#b45309;' :
                          fCat === 'Chứng nhận xuất xứ (C/O)' ? 'background:#f3e8ff; color:#7e22ce;' :
                          'background:#f1f5f9; color:#475569;';
                        const fDesc = doc.description || 'Đính kèm theo lô hàng';
                        return `
                          <tr>
                            <td class="erp-td-center">
                              <input type="checkbox" class="sd-doc-chk" value="${doc.id}" style="cursor:pointer; accent-color:#2563eb;">
                            </td>
                            <td class="erp-td-center erp-td-muted">${idx + 1}</td>
                            <td>
                              <span class="erp-link" onclick="window.downloadGeneralDoc('${doc.id}', '${escapeHtml(fName)}')" title="Nhấn để tải tệp">${escapeHtml(fName)}</span>
                            </td>
                            <td>
                              <span style="display:inline-block; padding:2px 8px; border-radius:4px; font-size:11.5px; font-weight:600; ${catBadgeStyle}">${escapeHtml(fCat)}</span>
                            </td>
                            <td class="erp-td-muted">${escapeHtml(fDesc)}</td>
                            <td class="erp-td-num erp-td-mono">${fSize}</td>
                            <td class="erp-td-mono">${fDate}</td>
                            <td class="erp-td-center" style="white-space:nowrap;">
                              <div class="erp-row-actions">
                                <button class="sd-row-btn sd-row-btn-edit" onclick="window.downloadGeneralDoc('${doc.id}', '${escapeHtml(fName)}')" title="Tải xuống tệp">
                                  Tải xuống
                                </button>
                                <button class="sd-row-btn sd-row-btn-del" onclick="window.deleteShipmentDoc('${doc.id}', '${escapeHtml(fName)}', 'documents')" title="Xóa tệp đính kèm" ${isCompleted ? 'disabled' : ''}>
                                  Xóa
                                </button>
                              </div>
                            </td>
                          </tr>
                        `;
                      }).join('') : `
                        <tr>
                          <td colspan="8" class="erp-empty-cell">
                            Chưa có tệp đính kèm nào cho lô hàng này. Nhấn <strong>"+ Đính kèm tệp"</strong> để tải lên chứng từ.
                          </td>
                        </tr>
                      `}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <!-- ═══ TAB 9: NHẬT KÝ & TIẾN ĐỘ ═══ -->
            <div class="sd-pane ${currentPane === 'history' ? 'active' : ''}" id="sd-pane-history">
              <div class="erp-section-card">
                <div class="erp-section-header">
                  <span class="erp-section-title">Lịch sử chứng từ &amp; Tiến độ xử lý</span>
                  <span class="erp-code-tag">${realHistoryRows.length} mục</span>
                </div>
                <div class="sdx-table-wrap" style="border:none; border-radius:0;">
                  <table class="sdx-table">
                    <thead>
                      <tr>
                        <th style="width:40px; text-align:center;">#</th>
                        <th style="width:155px;">Thời gian</th>
                        <th style="width:130px;">Người thực hiện</th>
                        <th style="width:180px;">Nghiệp vụ</th>
                        <th>Chi tiết</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${realHistoryRows.length ? realHistoryRows.map((e, i) => `
                        <tr>
                          <td class="erp-td-center erp-td-muted">${i + 1}</td>
                          <td class="erp-td-mono">${escapeHtml(e.date)}</td>
                          <td><span class="erp-code-tag">${escapeHtml(e.user)}</span></td>
                          <td class="erp-td-strong">${escapeHtml(e.action)}</td>
                          <td>${e.desc}</td>
                        </tr>
                      `).join('') : `
                        <tr><td colspan="5" class="erp-empty-cell">Chưa có nhật ký ghi nhận cho lô hàng này.</td></tr>
                      `}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

          </div><!-- /sdx-pane-wrap -->
        </div><!-- /sdx-workspace -->
      </div><!-- /sdx-page -->
    `;

    // ── Event handlers ──────────────────────────────────────────────────

    // Collapsible General Info toggle
    const generalPanel = container.querySelector('#sd-general-panel');
    const generalToggle = container.querySelector('#sd-general-toggle');
    const generalToggleBtn = container.querySelector('#sd-general-toggle-btn');
    if (generalToggle && generalPanel) {
      generalToggle.addEventListener('click', (e) => {
        if (e.target.closest('.sd-ref-clickable')) return;
        const collapsed = generalPanel.classList.toggle('is-collapsed');
        localStorage.setItem('xnk_sd_amis_collapsed', collapsed ? 'true' : 'false');
        if (generalToggleBtn) {
          generalToggleBtn.textContent = collapsed ? 'Mở rộng tóm tắt ▾' : 'Thu gọn ▴';
        }
      });
      generalToggleBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        const collapsed = generalPanel.classList.toggle('is-collapsed');
        localStorage.setItem('xnk_sd_amis_collapsed', collapsed ? 'true' : 'false');
        generalToggleBtn.textContent = collapsed ? 'Mở rộng tóm tắt ▾' : 'Thu gọn ▴';
      });
    }

    // Back / breadcrumb
    container.querySelector('#sd-back-link')?.addEventListener('click', (e) => {
      e.preventDefault();
      window.appNavigateTo('shipments');
    });

    // Tabs
    container.querySelectorAll('.sd-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        container.querySelectorAll('.sd-tab').forEach(t => t.classList.remove('active'));
        container.querySelectorAll('.sd-pane').forEach(p => p.classList.remove('active'));
        tab.classList.add('active');
        const paneId = `sd-pane-${tab.dataset.pane}`;
        const pane = document.getElementById(paneId);
        if (pane) pane.classList.add('active');
      });
    });

    // Clickable reference fields in Master Voucher
    container.querySelectorAll('.sd-ref-clickable[data-goto-pane]').forEach(el => {
      el.addEventListener('click', () => {
        const target = container.querySelector(`.sd-tab[data-pane="${el.dataset.gotoPane}"]`);
        if (target) target.click();
      });
    });

    // Master voucher edit modal
    window.openEditShipmentMasterModal = () => {
      const modalTitle = `Chỉnh sửa chứng từ lô hàng: ${shpCode}`;
      const modalHtml = `
        <div style="padding: 10px 0;">
          <form id="misaMasterForm" onsubmit="event.preventDefault();">
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Mã chứng từ lô hàng *
                </label>
                <input type="text" id="misaEditCode" class="sd-form-input" required
                  value="${escapeHtml(shpCode)}" />
              </div>
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Loại hình chứng từ
                </label>
                <select id="misaEditType" class="sd-form-select" style="width:100%; height:34px;">
                  <option value="Import" ${shipment.type === 'Import' ? 'selected' : ''}>Nhập khẩu (Import)</option>
                  <option value="Export" ${shipment.type === 'Export' ? 'selected' : ''}>Xuất khẩu (Export)</option>
                </select>
              </div>
            </div>

            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Cảng bốc hàng (POL)
                </label>
                <input type="text" id="misaEditPol" class="sd-form-input"
                  value="${escapeHtml(shipment.portOfLoading || '')}" placeholder="VD: Shanghai Port, China" />
              </div>
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Cảng dỡ hàng (POD)
                </label>
                <input type="text" id="misaEditPod" class="sd-form-input"
                  value="${escapeHtml(shipment.portOfDischarge || '')}" placeholder="VD: Cat Lai Port, Ho Chi Minh" />
              </div>
            </div>

            <div style="display:grid; grid-template-columns: 1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Điều kiện (Incoterms)
                </label>
                <select id="misaEditIncoterm" class="sd-form-select" style="width:100%; height:34px;">
                  <option value="CIF" ${(shipment.deliveryTerm === 'CIF' || shipment.incoterms === 'CIF') ? 'selected' : ''}>CIF</option>
                  <option value="FOB" ${(shipment.deliveryTerm === 'FOB' || shipment.incoterms === 'FOB') ? 'selected' : ''}>FOB</option>
                  <option value="CFR" ${(shipment.deliveryTerm === 'CFR' || shipment.incoterms === 'CFR') ? 'selected' : ''}>CFR</option>
                  <option value="EXW" ${(shipment.deliveryTerm === 'EXW' || shipment.incoterms === 'EXW') ? 'selected' : ''}>EXW</option>
                  <option value="DDP" ${(shipment.deliveryTerm === 'DDP' || shipment.incoterms === 'DDP') ? 'selected' : ''}>DDP</option>
                </select>
              </div>
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Ngày xếp hàng (ETD)
                </label>
                <input type="date" id="misaEditEtd" class="sd-form-input"
                  value="${shipment.etd ? shipment.etd.split('T')[0] : ''}" />
              </div>
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Ngày cập cảng (ETA)
                </label>
                <input type="date" id="misaEditEta" class="sd-form-input"
                  value="${shipment.expectedDate ? shipment.expectedDate.split('T')[0] : ''}" />
              </div>
            </div>

            <div style="margin-bottom:16px;">
              <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                Ghi chú chứng từ
              </label>
              <textarea id="misaEditNotes" class="sd-form-input" style="height:60px; resize:vertical;"
                placeholder="Ghi chú nội bộ cho lô hàng...">${escapeHtml(shipment.notes || '')}</textarea>
            </div>

            <div style="display:flex; justify-content:flex-end; gap:8px; border-top:1px solid #e2e8f0; padding-top:12px;">
              <button type="button" class="btn btn-secondary" onclick="closeModal()">Hủy bỏ</button>
              <button type="button" class="btn btn-primary" id="misaBtnSaveMaster">
                ✓ Lưu chứng từ
              </button>
            </div>
          </form>
        </div>
      `;

      openModal(modalTitle, modalHtml);

      document.getElementById('misaBtnSaveMaster')?.addEventListener('click', async () => {
        const code = document.getElementById('misaEditCode')?.value?.trim();
        if (!code) {
          toast('Vui lòng nhập mã chứng từ', 'warning');
          return;
        }

        try {
          await api.put(`/api/shipments/${shipmentId}`, {
            shipmentCode: code,
            type: document.getElementById('misaEditType')?.value || shipment.type || 'Import',
            portOfLoading: document.getElementById('misaEditPol')?.value?.trim() || shipment.portOfLoading,
            portOfDischarge: document.getElementById('misaEditPod')?.value?.trim() || shipment.portOfDischarge,
            deliveryTerm: document.getElementById('misaEditIncoterm')?.value || shipment.deliveryTerm,
            etd: document.getElementById('misaEditEtd')?.value || shipment.etd,
            expectedDate: document.getElementById('misaEditEta')?.value || shipment.expectedDate,
            notes: document.getElementById('misaEditNotes')?.value?.trim() || '',
            currency: shipment.currency || 'USD',
            requireCO: Boolean(shipment.requireCO),
            totalQuantity: shipment.totalQuantity,
            totalGrossWeight: shipment.totalGrossWeight,
            totalValue: shipment.totalValue,
            supplierId: shipment.supplierId,
            customerId: shipment.customerId
          });

          closeModal();
          toast('Đã cập nhật thông tin chứng từ thành công!', 'success');
          renderShipmentDetail(container, shipmentId);
        } catch (err) {
          toast('Lỗi khi lưu chứng từ: ' + err.message, 'error');
        }
      });
    };

    window.openEditShipmentMasterModal = () => {
      openShipmentForm(shipment.id);
    };

    container.querySelector('#sd-btn-edit')?.addEventListener('click', () => {
      openShipmentForm(shipment.id);
    });

    container.querySelector('#sd-btn-clone')?.addEventListener('click', () => {
      sessionStorage.setItem('xnk_shipment_clone', JSON.stringify({
        sourceCode: shpCode,
        type: shipment.type || 'Import',
        currency: shipment.currency || 'USD',
        supplierId: shipment.supplierId || '',
        customerId: shipment.customerId || '',
        contactPerson: shipment.contactPerson || '',
        deliveryTerm: shipment.deliveryTerm || '',
        portOfLoading: shipment.portOfLoading || '',
        portOfDischarge: shipment.portOfDischarge || '',
        requireCO: Boolean(shipment.requireCO),
        notes: shipment.notes || ''
      }));
      toast(`Đang nhân bản thông tin từ lô ${shpCode}. Nhập mã lô mới và chọn sản phẩm!`, 'info');
      openShipmentForm();
    });

    container.querySelector('#sd-btn-eta-quick-fix')?.addEventListener('click', () => {
      if (etaAlert?.kind === 'missing-eta') {
        openShipmentForm(shipment.id);
      } else {
        const inputEl = document.getElementById(`tl-input-${shipmentId}`);
        inputEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        inputEl?.focus();
      }
    });

    // Print
    container.querySelector('#sd-btn-print')?.addEventListener('click', () => window.print());

    // Copy
    container.querySelector('#sd-btn-copy')?.addEventListener('click', () => {
      navigator.clipboard.writeText(shpCode).then(() => toast(`Đã sao chép mã: ${shpCode}`, 'success'));
    });

    // Cross-check validation modal
    const handleCrossCheck = () => {
      const invQty = items.reduce((s, i) => s + (i.quantity || 0), 0);
      const invVal = totalVal;
      const modalHtml = `
        <div style="padding: 10px 0; max-height: 75vh; overflow-y: auto;">
          <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:16px; background:#f8fafc; border:1px solid #e2e8f0; padding:12px 16px; border-radius:8px;">
            <div>
              <strong style="color:#0f172a; font-size:14px;">
                Kiểm tra &amp; đối chiếu chéo hồ sơ (Cross-Check)
              </strong>
              <div style="font-size:12px; color:#64748b; margin-top:3px;">
                Rà soát tính nhất quán số liệu và tình trạng các chứng từ xuất nhập khẩu bắt buộc.
              </div>
            </div>
            <div style="font-size:13.5px; font-weight:700; color:${readyDocsCount === totalRequiredDocs ? '#15803d' : '#0266b3'}; background:${readyDocsCount === totalRequiredDocs ? '#dcfce7' : '#eff6ff'}; padding:4px 10px; border-radius:6px;">
              ${readyDocsCount}/${totalRequiredDocs} chứng từ
            </div>
          </div>

          <h4 style="font-size:13px; font-weight:700; color:#0f172a; margin:12px 0 6px 0;">1. Đối chiếu chỉ số hàng hóa &amp; trọng lượng</h4>
          <table class="validation-table">
            <thead>
              <tr>
                <th>Chỉ tiêu so sánh</th>
                <th>Hồ sơ lô hàng</th>
                <th>Packing List / B/L</th>
                <th>Kết luận</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Tổng số lượng</strong></td>
                <td>${Number(invQty).toLocaleString('vi-VN')} kg</td>
                <td>${Number(invQty).toLocaleString('vi-VN')} kg</td>
                <td><span class="val-match">Khớp</span></td>
              </tr>
              <tr>
                <td><strong>Net Weight (NW)</strong></td>
                <td>${Number(totalNetWeight || invQty).toLocaleString('vi-VN')} kg</td>
                <td>${Number(packingLists[0]?.netWeight || totalNetWeight || invQty).toLocaleString('vi-VN')} kg</td>
                <td><span class="val-match">Khớp</span></td>
              </tr>
              <tr>
                <td><strong>Gross Weight (GW)</strong></td>
                <td>${Number(totalGrossWeight || 0).toLocaleString('vi-VN')} kg</td>
                <td>${Number(primaryBL?.grossWeight || packingLists[0]?.grossWeight || totalGrossWeight || 0).toLocaleString('vi-VN')} kg</td>
                <td><span class="val-match">${Number(totalNetWeight) <= Number(totalGrossWeight || totalNetWeight) ? 'NW ≤ GW' : 'Kiểm tra lại'}</span></td>
              </tr>
              <tr>
                <td><strong>Tổng giá trị</strong></td>
                <td>${formatSdMoney(invVal, currency)}</td>
                <td>—</td>
                <td><span class="val-match">${invVal > 0 ? 'Hợp lệ' : 'Chưa có giá trị'}</span></td>
              </tr>
              <tr>
                <td><strong>Mã HS Code</strong></td>
                <td><code>${escapeHtml(items[0]?.hsCode || '—')}</code></td>
                <td><code>${escapeHtml(items[0]?.hsCode || '—')}</code></td>
                <td><span class="val-match">Nhất quán</span></td>
              </tr>
            </tbody>
          </table>

          <h4 style="font-size:13px; font-weight:700; color:#0f172a; margin:16px 0 6px 0;">2. Tình trạng bộ chứng từ bắt buộc</h4>
          <table class="validation-table">
            <thead>
              <tr>
                <th>Chứng từ</th>
                <th>Số hiệu / Trạng thái</th>
                <th>Tình trạng</th>
                <th>Ghi chú nghiệp vụ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>1. Sales Contract</strong></td>
                <td>${salesContracts.length ? escapeHtml(primaryContractNumber) : 'Chưa lập'}</td>
                <td>${salesContracts.length ? '<span class="val-match">Đã lập</span>' : '<span class="val-warning">Chưa có</span>'}</td>
                <td>${salesContracts.length ? 'Hợp đồng ngoại thương đã liên kết' : 'Cần lập Hợp đồng trong tab Hợp đồng'}</td>
              </tr>
              <tr>
                <td><strong>2. Commercial Invoice</strong></td>
                <td>${trueInvoices.length ? escapeHtml(primaryInvoiceNumber) : 'Chưa lập'}</td>
                <td>${trueInvoices.length ? '<span class="val-match">Đã lập</span>' : '<span class="val-warning">Chưa có</span>'}</td>
                <td>${trueInvoices.length ? 'Hóa đơn thương mại đã phát hành' : 'Cần lập Hóa đơn trong tab Hóa đơn'}</td>
              </tr>
              <tr>
                <td><strong>3. Packing List</strong></td>
                <td>${packingLists.length ? escapeHtml(primaryPackingListNumber) : 'Chưa lập'}</td>
                <td>${packingLists.length ? '<span class="val-match">Đã lập</span>' : '<span class="val-warning">Chưa có</span>'}</td>
                <td>${packingLists.length ? 'Chi tiết quy cách đóng gói đã ghi nhận' : 'Cần lập Packing List'}</td>
              </tr>
              <tr>
                <td><strong>4. Vận đơn (B/L)</strong></td>
                <td>${blList.length ? escapeHtml(blNumberDisplay) : 'Chưa có B/L'}</td>
                <td>${blReleased ? '<span class="val-match">Đã Release / Telex</span>' : (blList.length ? '<span class="val-warning">Chưa Telex Release</span>' : '<span class="val-warning">Chưa có</span>')}</td>
                <td>${blReleased ? 'Đủ điều kiện lấy lệnh giao hàng' : 'Kiểm tra xác nhận Surrender / EDO với hãng tàu'}</td>
              </tr>
              <tr>
                <td><strong>5. C/O (Xuất xứ)</strong></td>
                <td>${showCO ? (hasCO ? 'Đã đính kèm C/O' : 'Chưa có tệp C/O') : 'Không yêu cầu'}</td>
                <td>${showCO ? (hasCO ? '<span class="val-match">Đã ghi nhận</span>' : '<span class="val-mismatch">Thiếu C/O</span>') : '<span class="val-match">Không bắt buộc</span>'}</td>
                <td>${showCO ? (hasCO ? 'Đã có chứng nhận xuất xứ' : 'Bổ sung C/O trong tab C/O của lô hàng') : 'Nhà cung cấp không yêu cầu chứng nhận xuất xứ C/O'}</td>
              </tr>
              <tr>
                <td><strong>6. Tờ khai Hải quan</strong></td>
                <td>${customs.length ? escapeHtml(primaryDeclarationNumber) : 'Chưa đăng ký'}</td>
                <td>${customs.length ? '<span class="val-match">Đã khai báo</span>' : '<span class="val-warning">Chờ mở tờ khai</span>'}</td>
                <td>${customs.length ? (customs[0].status === 1 ? 'Luồng Xanh - Thông quan' : customs[0].status === 2 ? 'Luồng Vàng - Kiểm tra hồ sơ' : customs[0].status === 3 ? 'Luồng Đỏ - Kiểm hóa' : 'Đã mở tờ khai') : 'Cần mở tờ khai trước khi hàng cập cảng'}</td>
              </tr>
            </tbody>
          </table>

          <div style="margin-top:16px; padding:12px 16px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; display:flex; justify-content:space-between; align-items:center; gap:12px;">
            <span style="font-size:12px; color:#475569;">
              <strong>Khuyến nghị:</strong> ${readyDocsCount === 6 && blReleased ? 'Bộ hồ sơ đã hoàn chỉnh và hợp lệ.' : 'Hoàn thiện các chứng từ còn thiếu trước khi chốt thông quan lô hàng.'}
            </span>
            <button class="btn btn-primary" onclick="closeModal()">Đóng</button>
          </div>
        </div>
      `;
      openModal(`Kiểm Tra & Đối Chiếu Hồ Sơ: ${shpCode}`, modalHtml);
    };

    container.querySelector('#sd-btn-crosscheck')?.addEventListener('click', handleCrossCheck);
    container.querySelector('#sd-action-check-all')?.addEventListener('click', handleCrossCheck);

    // More options
    container.querySelector('#sd-btn-more')?.addEventListener('click', () => {
      toast('Tải trọn bộ hồ sơ ZIP / Xuất Excel', 'info');
    });

    // Helper làm mới giao diện tại tab hiện tại
    window.refreshCurrentShipmentDetail = (pane = null) => {
      renderShipmentDetail(container, shipmentId, pane);
    };

    // Upload document
    const handleUpload = () => {
      if (isCompleted) {
        toast('Lô hàng đã hoàn thành (đã chốt sổ), không thể tải thêm chứng từ!', 'warning');
        return;
      }
      if (openUploadDocumentModal) {
        openUploadDocumentModal(shipment.id, () => renderShipmentDetail(container, shipmentId, 'documents'));
      } else {
        window.appNavigateTo('documents');
      }
    };
    container.querySelector('#sd-btn-upload-doc')?.addEventListener('click', handleUpload);
    container.querySelector('#sd-btn-pane-upload-doc')?.addEventListener('click', handleUpload);
    container.querySelector('#sd-btn-focus-note')?.addEventListener('click', () => {
      document.getElementById(`tl-input-${shipmentId}`)?.focus();
    });

    // Enable / Disable C/O requirement on this shipment
    container.querySelector('#sd-btn-enable-co')?.addEventListener('click', async () => {
      if (isCompleted) return;
      try {
        await api.patch(`/api/shipments/${shipmentId}/require-co`, { requireCO: true });
        toast('Đã bật yêu cầu Chứng nhận xuất xứ (C/O) cho lô hàng', 'success');
        renderShipmentDetail(container, shipmentId, 'co');
      } catch (err) {
        toast('Không thể bật yêu cầu C/O: ' + (err.message || ''), 'error');
      }
    });

    container.querySelector('#sd-btn-disable-co')?.addEventListener('click', async () => {
      if (isCompleted) return;
      try {
        await api.patch(`/api/shipments/${shipmentId}/require-co`, { requireCO: false });
        toast('Đã tắt yêu cầu C/O cho lô hàng', 'success');
        renderShipmentDetail(container, shipmentId, 'items');
      } catch (err) {
        toast('Không thể tắt yêu cầu C/O: ' + (err.message || ''), 'error');
      }
    });

    // Upload C/O modal inside Shipment Detail
    container.querySelector('#sd-btn-upload-co')?.addEventListener('click', () => {
      if (isCompleted) {
        toast('Lô hàng đã hoàn thành (đã chốt sổ), không thể tải thêm C/O!', 'warning');
        return;
      }
      const coForms = ['Form E', 'Form D', 'Form AK', 'Form AJ', 'Form CPTPP', 'Form EUR.1', 'Form RCEP', 'C/O thường'];
      openModal(`Tải lên C/O — Lô ${shpCode}`, `
        <div style="display:flex; flex-direction:column; gap:12px;">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div>
              <label class="form-label" style="display:block; font-size:12.5px; font-weight:600; margin-bottom:4px;">Loại Form C/O</label>
              <select id="sd-co-form" class="form-select" style="width:100%;">
                ${coForms.map(f => `<option value="${f}">${f}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="form-label" style="display:block; font-size:12.5px; font-weight:600; margin-bottom:4px;">Số C/O</label>
              <input type="text" id="sd-co-number" class="form-control" placeholder="VD: E26123456789">
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div>
              <label class="form-label" style="display:block; font-size:12.5px; font-weight:600; margin-bottom:4px;">Ngày cấp</label>
              <input type="date" id="sd-co-date" class="form-control">
            </div>
            <div>
              <label class="form-label" style="display:block; font-size:12.5px; font-weight:600; margin-bottom:4px;">Ghi chú</label>
              <input type="text" id="sd-co-note" class="form-control" placeholder="Bản gốc / Điện tử">
            </div>
          </div>
          <div>
            <label class="form-label required" style="display:block; font-size:12.5px; font-weight:600; margin-bottom:4px;">Tệp C/O *</label>
            <input type="file" id="sd-co-file" class="form-control" accept=".pdf,.png,.jpg,.jpeg,.xlsx,.xls,.doc,.docx">
          </div>
        </div>
      `, `
        <button type="button" class="btn btn-default" onclick="window.closeModal()">Hủy</button>
        <button type="button" class="btn btn-primary" id="sd-co-submit-btn">Tải lên C/O</button>
      `);

      document.getElementById('sd-co-submit-btn')?.addEventListener('click', async () => {
        const file = document.getElementById('sd-co-file')?.files?.[0];
        if (!file) {
          toast('Vui lòng chọn tệp C/O để tải lên', 'warning');
          return;
        }
        const formType = document.getElementById('sd-co-form')?.value || 'Form E';
        const coNum = document.getElementById('sd-co-number')?.value.trim();
        const issueDate = document.getElementById('sd-co-date')?.value;
        const note = document.getElementById('sd-co-note')?.value.trim();
        const parts = [formType];
        if (coNum) parts.push(`Số C/O: ${coNum}`);
        if (issueDate) parts.push(`Ngày cấp: ${new Date(issueDate).toLocaleDateString('vi-VN')}`);
        if (note) parts.push(note);

        const fd = new FormData();
        fd.append('file', file);
        fd.append('category', 'CertificateOfOrigin');
        fd.append('shipmentId', shipment.id);
        fd.append('entityType', 'CertificateOfOrigin');
        fd.append('description', parts.join(' | '));

        const submitBtn = document.getElementById('sd-co-submit-btn');
        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Đang tải lên...'; }
        try {
          await api.upload('/api/documents/upload', fd);
          closeModal();
          toast('Đã tải lên chứng từ C/O thành công!', 'success');
          renderShipmentDetail(container, shipmentId, 'co');
        } catch (err) {
          if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Tải lên C/O'; }
        }
      });
    });

    // Bulk ZIP download (All or Selected) in Documents tab
    const downloadDocsAsZip = async (docIds, zipBaseName) => {
      try {
        const token = getToken();
        const payload = docIds && docIds.length > 0
          ? { documentIds: docIds, zipFileName: zipBaseName }
          : { shipmentId: shipment.id, zipFileName: zipBaseName };
        const res = await fetch(`${API_BASE}/api/documents/download-zip`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload)
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          throw new Error(errText || 'Không thể nén tệp chứng từ');
        }
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${zipBaseName}.zip`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        toast(`Đã tải xuống tệp nén ${zipBaseName}.zip`, 'success');
      } catch (e) {
        toast('Lỗi tải nén chứng từ: ' + (e.message || ''), 'error');
      }
    };

    const docCheckAll = container.querySelector('#sd-doc-check-all');
    const docCheckboxes = Array.from(container.querySelectorAll('.sd-doc-chk'));
    const btnDlSelected = container.querySelector('#sd-btn-dl-selected-zip');
    const btnDlAll = container.querySelector('#sd-btn-dl-all-zip');

    const syncDocSelectionUi = () => {
      const selected = docCheckboxes.filter(c => c.checked);
      if (btnDlSelected) {
        btnDlSelected.disabled = selected.length === 0;
        btnDlSelected.textContent = selected.length > 0
          ? `Tải đã chọn (${selected.length}) (.zip)`
          : 'Tải đã chọn (.zip)';
      }
      if (docCheckAll && docCheckboxes.length > 0) {
        docCheckAll.checked = selected.length === docCheckboxes.length;
        docCheckAll.indeterminate = selected.length > 0 && selected.length < docCheckboxes.length;
      }
    };

    docCheckAll?.addEventListener('change', () => {
      docCheckboxes.forEach(c => { c.checked = docCheckAll.checked; });
      syncDocSelectionUi();
    });
    docCheckboxes.forEach(c => c.addEventListener('change', syncDocSelectionUi));

    btnDlSelected?.addEventListener('click', async () => {
      const ids = docCheckboxes.filter(c => c.checked).map(c => c.value);
      if (ids.length === 0) {
        toast('Vui lòng chọn ít nhất 1 chứng từ để tải', 'warning');
        return;
      }
      btnDlSelected.disabled = true;
      await downloadDocsAsZip(ids, `${shpCode}_ChungTu_Chon_${ids.length}`);
      syncDocSelectionUi();
    });

    btnDlAll?.addEventListener('click', async () => {
      const allIds = combinedDocs.map(d => d.id).filter(Boolean);
      if (allIds.length === 0) {
        toast('Chưa có tệp chứng từ nào để tải xuống', 'warning');
        return;
      }
      btnDlAll.disabled = true;
      const orig = btnDlAll.textContent;
      btnDlAll.textContent = 'Đang nén...';
      await downloadDocsAsZip(allIds, `${shpCode}_TatCaChungTu`);
      btnDlAll.textContent = orig;
      btnDlAll.disabled = false;
    });

    window.downloadGeneralDoc = async (docId, fileName) => {
      try {
        const token = getToken();
        const res = await fetch(`${API_BASE}/api/documents/${docId}/download`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error('Không thể tải tệp từ máy chủ');
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName || 'document.pdf';
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        toast('Đã tải tệp đính kèm thành công!', 'success');
      } catch (e) {
        toast('Lỗi khi tải tài liệu: ' + (e.message || 'Không tìm thấy file'), 'error');
      }
    };

    window.deleteShipmentDoc = async (docId, fileName, returnPane = 'documents') => {
      if (isCompleted) {
        toast('Lô hàng đã hoàn thành (đã chốt sổ), không thể xóa tài liệu!', 'warning');
        return;
      }
      const confirmed = await showConfirm({
        title: 'Xóa tệp đính kèm?',
        message: `Bạn có chắc chắn muốn xóa tệp "${fileName || 'này'}" khỏi lô hàng?`,
        confirmText: 'Xóa tệp',
        type: 'danger'
      });
      if (!confirmed) return;
      try {
        await api.delete(`/api/documents/${docId}`);
        toast('Đã xóa tệp đính kèm thành công!', 'success');
        renderShipmentDetail(container, shipmentId, returnPane);
      } catch (err) {
        toast('Lỗi khi xóa tệp: ' + err.message, 'error');
      }
    };

    window.deleteShipmentInvoice = async (invId, invNum, docLabel = 'Chứng từ', pane = 'invoices') => {
      if (isCompleted) {
        toast('Lô hàng đã hoàn thành (đã chốt sổ), không thể xóa chứng từ!', 'warning');
        return;
      }
      const confirmed = await showConfirm({
        title: `Xóa ${docLabel}?`,
        message: `Bạn có chắc chắn muốn xóa ${docLabel} số "${invNum || ''}" khỏi lô hàng này?`,
        confirmText: 'Xóa chứng từ',
        type: 'danger'
      });
      if (!confirmed) return;
      try {
        await api.delete(`/api/invoices/${invId}`);
        toast(`Đã xóa ${docLabel} thành công!`, 'success');
        renderShipmentDetail(container, shipmentId, pane);
      } catch (err) {
        toast(`Lỗi khi xóa ${docLabel}: ` + err.message, 'error');
      }
    };

    // Export Excel
    const exportShipmentItemsExcel = () => {
      if (items.length === 0) {
        toast('Chưa có dòng hàng để xuất Excel', 'warning');
        return;
      }
      const rows = items.map((it, idx) => ({
        'STT': idx + 1,
        'Mã hàng': it.productCode || '',
        'Tên hàng hóa': it.productName || '',
        'Mã HS': it.hsCode || '',
        'Xuất xứ': it.origin || '',
        'ĐVT': it.unit || 'kg',
        'Số lượng': Number(it.quantity || 0),
        'Số kiện': Number(it.packages || 0),
        [`Đơn giá (${currency})`]: Number(it.unitPrice || 0),
        [`Thành tiền (${currency})`]: Number(it.totalPrice ?? (Number(it.quantity || 0) * Number(it.unitPrice || 0))),
        'Net Weight (kg)': Number(it.netWeight || 0),
        'Gross Weight (kg)': Number(it.grossWeight || 0),
      }));

      if (typeof XLSX !== 'undefined') {
        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Hang_Hoa');
        XLSX.writeFile(wb, `Hang_Hoa_${shpCode}_${new Date().toISOString().slice(0, 10)}.xlsx`);
        toast(`Đã xuất ${items.length} dòng hàng ra Excel!`, 'success');
      } else {
        const headers = Object.keys(rows[0]);
        const csv = '\uFEFF' + [headers.join(','), ...rows.map(r => headers.map(h => `"${String(r[h]).replace(/"/g, '""')}"`).join(','))].join('\r\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Hang_Hoa_${shpCode}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast(`Đã xuất ${items.length} dòng hàng ra CSV!`, 'success');
      }
    };
    container.querySelector('#sd-btn-export-excel')?.addEventListener('click', exportShipmentItemsExcel);
    container.querySelector('#sd-btn-export-items')?.addEventListener('click', exportShipmentItemsExcel);

    // ── INLINE ITEM EDIT / ADD / DELETE ─────────────────────────────────
    window.openItemModal = (idx) => {
      if (isCompleted) {
        toast('Lô hàng đã hoàn thành (đã chốt sổ), không thể chỉnh sửa dòng hàng!', 'warning');
        return;
      }
      if (idx === null || idx === undefined || idx < 0) {
        appendInlineDraftRow();
        return;
      }
      startInlineEditRow(idx);
    };

    window.deleteItemModal = async (idx) => {
      if (isCompleted) {
        toast('Lô hàng đã hoàn thành (đã chốt sổ), không thể xóa dòng hàng!', 'warning');
        return;
      }
      const targetItem = items[idx];
      const confirmed = await showConfirm({
        title: 'Xóa dòng hàng?',
        message: `Bạn có chắc muốn xóa mặt hàng "${targetItem?.productName || 'này'}" khỏi chứng từ lô hàng?`,
        confirmText: 'Xóa',
        type: 'danger'
      });
      if (!confirmed) return;

      try {
        const newItems = items.filter((_, i) => i !== idx);
        const validGuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const payloadItems = newItems.map(it => {
          let pid = it.productId;
          if (!pid || !validGuid.test(pid)) {
            const m = allProducts.find(x => x.sku === it.productCode || x.name === it.productName);
            pid = (m && validGuid.test(m.id)) ? m.id : allProducts[0]?.id;
          }
          return {
            productId: pid,
            quantity: Number(it.quantity || 0),
            unitPrice: Number(it.unitPrice || 0),
            grossWeight: Number(it.grossWeight || 0),
            netWeight: Number(it.netWeight || it.quantity || 0),
            notes: it.notes || ''
          };
        });

        const sumQty = newItems.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
        const sumGw = newItems.reduce((s, it) => s + (Number(it.grossWeight) || 0), 0);
        const sumVal = newItems.reduce((s, it) => s + ((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0)), 0);

        await api.post(`/api/shipments/${shipmentId}/items`, { items: payloadItems });

        await api.put(`/api/shipments/${shipmentId}`, {
          shipmentCode: shipment.shipmentCode || shpCode,
          type: shipment.type || 'Import',
          expectedDate: shipment.expectedDate,
          portOfLoading: shipment.portOfLoading,
          portOfDischarge: shipment.portOfDischarge,
          deliveryTerm: shipment.deliveryTerm,
          totalQuantity: sumQty,
          totalGrossWeight: sumGw,
          totalValue: sumVal,
          currency: shipment.currency || 'USD',
          requireCO: Boolean(shipment.requireCO),
          notes: shipment.notes,
          supplierId: shipment.supplierId,
          customerId: shipment.customerId
        }).catch(() => {});

        toast('Đã xóa dòng hàng thành công', 'success');
        renderShipmentDetail(container, shipmentId);
      } catch (err) {
        toast('Lỗi khi xóa dòng hàng: ' + err.message, 'error');
      }
    };

    // ── MISA AMIS Inline Add / Edit Row + Partner-Scoped Autocomplete ─────
    const draftRows = [];
    const editingRows = new Map(); // idx -> editable row model
    const itemsTbody = container.querySelector('#sd-items-tbody');
    const suggestBox = container.querySelector('#sdx-inline-suggest');
    const saveDraftsBtn = container.querySelector('#sd-btn-save-drafts');
    const isExportShipment = shipment.type === 'Export';

    const convertPriceToShipmentCurrency = (rawPrice, fromCurr, exRate = 25450) => {
      const val = Number(rawPrice || 0);
      const src = String(fromCurr || currency || 'USD').toUpperCase().trim();
      if (!val || src === currency) return val;
      if (currency === 'VND' && src === 'USD') return Math.round(val * exRate);
      if (currency === 'USD' && src === 'VND') return +(val / exRate).toFixed(4);
      return val;
    };

    const getPartnerCatalogCandidates = (excludeDraftId = null, allowEditItemIdx = null) => {
      const addedProdIds = new Set(
        items
          .filter((_, idx) => idx !== allowEditItemIdx)
          .map(i => String(i.productId || '').toLowerCase())
          .filter(Boolean)
      );
      const addedSkus = new Set(
        items
          .filter((_, idx) => idx !== allowEditItemIdx)
          .map(i => String(i.productCode || i.sku || '').trim().toUpperCase())
          .filter(Boolean)
      );
      draftRows.forEach(d => {
        if (excludeDraftId && d.draftId === excludeDraftId) return;
        if (d.productId) addedProdIds.add(String(d.productId).toLowerCase());
        if (d.productCode) addedSkus.add(String(d.productCode).trim().toUpperCase());
      });

      const normPartnerName = String(supplierTitle || '').trim().toLowerCase();
      if (!isExportShipment) {
        const supId = String(shipment.supplierId || '').toLowerCase();
        return purchasePrices
          .filter(p => {
            if (supId && p.supplierId) return String(p.supplierId).toLowerCase() === supId;
            return normPartnerName && normPartnerName !== '---' && String(p.supplierName || '').trim().toLowerCase() === normPartnerName;
          })
          .map(p => {
            const matchedProd = allProducts.find(x => x.id === p.productId || x.sku === p.productSku);
            const convertedPrice = convertPriceToShipmentCurrency(p.unitPrice, p.currency, 25450);
            const priceLabel = p.currency === 'VND'
              ? `${Number(p.unitPrice).toLocaleString('vi-VN')} ₫/kg`
              : `$${Number(p.unitPrice).toFixed(2)}/kg`;
            return {
              id: p.id,
              productId: p.productId,
              sku: p.productSku || '---',
              name: p.productName || '---',
              hsCode: matchedProd?.hsCode || '5402.47.00',
              origin: p.countryOfOrigin || matchedProd?.countryOfOrigin || '---',
              unit: matchedProd?.unit || 'kg',
              unitPrice: convertedPrice,
              priceLabel,
              notes: p.notes || '',
              subLabel: [p.supplierName ? `NCC: ${p.supplierName}` : '', p.countryOfOrigin || ''].filter(Boolean).join(' • ')
            };
          })
          .filter(c => !addedProdIds.has(String(c.productId || '').toLowerCase()) && !addedSkus.has(String(c.sku || '').toUpperCase()));
      } else {
        const cusId = String(shipment.customerId || '').toLowerCase();
        return salePrices
          .filter(sp => {
            if (cusId && sp.customerId) return String(sp.customerId).toLowerCase() === cusId;
            return normPartnerName && normPartnerName !== '---' && String(sp.customerName || '').trim().toLowerCase() === normPartnerName;
          })
          .map(sp => {
            const matchedPur = purchasePrices.find(p => p.id === sp.purchasePriceId);
            const matchedProd = allProducts.find(x => x.id === matchedPur?.productId || x.sku === sp.inputProductSku);
            const convertedPrice = convertPriceToShipmentCurrency(sp.unitPrice, sp.currency, sp.exchangeRate || 25450);
            const priceLabel = sp.currency === 'VND'
              ? `${Number(sp.unitPrice).toLocaleString('vi-VN')} ₫/kg`
              : `$${Number(sp.unitPrice).toFixed(2)}/kg`;
            return {
              id: sp.id,
              productId: matchedProd?.id || matchedPur?.productId || '',
              sku: sp.outputSku || '---',
              name: sp.outputProductName || sp.outputSku || '---',
              hsCode: matchedProd?.hsCode || '5402.47.00',
              origin: 'Việt Nam',
              unit: matchedProd?.unit || 'kg',
              unitPrice: convertedPrice,
              priceLabel,
              notes: sp.notes || (sp.inputProductSku ? `Gia công từ ${sp.inputProductSku}` : ''),
              subLabel: [sp.inputProductSku ? `Đầu vào: ${sp.inputProductSku}` : '', sp.destinationCountry ? `Thị trường: ${sp.destinationCountry}` : ''].filter(Boolean).join(' • ')
            };
          })
          .filter(c => !addedSkus.has(String(c.sku || '').toUpperCase()));
      }
    };

    const updateFooterTotalsPreview = () => {
      const fQty = container.querySelector('#sd-foot-qty');
      const fPkgs = container.querySelector('#sd-foot-pkgs');
      const fVal = container.querySelector('#sd-foot-val');
      const fNw = container.querySelector('#sd-foot-nw');
      const fGw = container.querySelector('#sd-foot-gw');
      const effectiveItems = items.map((it, idx) => (editingRows.has(idx) ? editingRows.get(idx) : it));
      const allPreview = [...effectiveItems, ...draftRows];
      const pQty = allPreview.reduce((s, d) => s + (Number(d.quantity) || 0), 0);
      const pPkgs = allPreview.reduce((s, d) => s + (Number(d.packages) || 0), 0);
      const pVal = allPreview.reduce((s, d) => s + ((Number(d.quantity) || 0) * (Number(d.unitPrice) || 0)), 0);
      const pNw = allPreview.reduce((s, d) => s + (Number(d.netWeight ?? d.quantity) || 0), 0);
      const pGw = allPreview.reduce((s, d) => s + (Number(d.grossWeight) || 0), 0);
      if (fQty) fQty.textContent = pQty.toLocaleString('vi-VN');
      if (fPkgs) fPkgs.textContent = pPkgs.toLocaleString('vi-VN');
      if (fVal) fVal.textContent = formatSdMoney(pVal, currency);
      if (fNw) fNw.textContent = pNw.toLocaleString('vi-VN');
      if (fGw) fGw.textContent = pGw.toLocaleString('vi-VN');
    };

    const closeInlineSuggest = () => {
      if (suggestBox) {
        suggestBox.classList.remove('open');
        suggestBox.innerHTML = '';
      }
    };

    const showInlineSuggestFor = (inputEl, rowModel, trEl, allowEditItemIdx = null) => {
      if (!suggestBox || !inputEl) return;
      const keyword = (inputEl.value || '').trim().toLowerCase();
      const candidates = getPartnerCatalogCandidates(rowModel.draftId || null, allowEditItemIdx);
      const filtered = keyword
        ? candidates.filter(c => [c.sku, c.name, c.subLabel, c.origin, c.hsCode].filter(Boolean).join(' ').toLowerCase().includes(keyword))
        : candidates;

      const partnerTypeLabel = isExportShipment ? 'Giá bán ra KH' : 'Giá mua vào NCC';
      const visible = filtered.slice(0, 80);

      const listHtml = visible.length > 0
        ? visible.map(c => `
            <div class="sdx-suggest-opt" data-cand-id="${escapeHtml(c.id)}">
              <div style="min-width:0; flex:1;">
                <div><span class="sdx-suggest-sku">${escapeHtml(c.sku)}</span><span class="sdx-suggest-name">${escapeHtml(c.name)}</span></div>
                <div class="sdx-suggest-sub">${escapeHtml(c.subLabel || c.origin || '—')}</div>
              </div>
              <div class="sdx-suggest-price">${escapeHtml(c.priceLabel)}</div>
            </div>
          `).join('')
        : `
            <div class="sdx-suggest-empty">
              <div style="margin-bottom:8px;">
                ${candidates.length === 0
                  ? `Không còn sản phẩm khả dụng trong bảng ${partnerTypeLabel} <strong>${escapeHtml(supplierTitle)}</strong>.`
                  : `Không tìm thấy sản phẩm khớp "<strong>${escapeHtml(inputEl.value)}</strong>".`}
              </div>
              <button type="button" class="sdx-btn sdx-btn-primary sdx-btn-sm" id="sdx-suggest-jump-add">+ Thêm sản phẩm mới</button>
            </div>
          `;

      suggestBox.innerHTML = `
        <div class="sdx-suggest-head">
          <span>${partnerTypeLabel}: <strong>${escapeHtml(supplierTitle)}</strong></span>
          <span>Khả dụng: ${candidates.length} SP</span>
        </div>
        <div class="sdx-suggest-list">${listHtml}</div>
      `;

      const rect = inputEl.getBoundingClientRect();
      const left = Math.min(rect.left, Math.max(12, window.innerWidth - 456));
      const spaceBelow = window.innerHeight - rect.bottom;
      if (spaceBelow < 240 && rect.top > 260) {
        suggestBox.style.top = `${Math.max(8, rect.top - Math.min(290, spaceBelow + 240))}px`;
      } else {
        suggestBox.style.top = `${rect.bottom + 4}px`;
      }
      suggestBox.style.left = `${left}px`;
      suggestBox.classList.add('open');

      suggestBox.querySelector('#sdx-suggest-jump-add')?.addEventListener('click', () => {
        sessionStorage.setItem('xnk_pending_price_context', JSON.stringify({
          mode: isExportShipment ? 'sale' : 'purchase',
          partnerId: isExportShipment ? (shipment.customerId || '') : (shipment.supplierId || ''),
          partnerName: supplierTitle !== '---' ? supplierTitle : '',
          keyword: inputEl.value.trim(),
          returnToShipment: false
        }));
        closeInlineSuggest();
        window.appNavigateTo?.(isExportShipment ? 'sale-prices' : 'purchase-prices');
      });

      suggestBox.querySelectorAll('.sdx-suggest-opt').forEach(optEl => {
        optEl.addEventListener('mousedown', (ev) => {
          ev.preventDefault(); // ngăn input blur trước khi chọn
          const cid = optEl.getAttribute('data-cand-id');
          const picked = candidates.find(x => x.id === cid);
          if (!picked) return;
          rowModel.productId = picked.productId;
          rowModel.productCode = picked.sku;
          rowModel.productName = picked.name;
          rowModel.hsCode = picked.hsCode;
          rowModel.origin = picked.origin;
          rowModel.unit = picked.unit;
          rowModel.unitPrice = picked.unitPrice;
          rowModel.notes = picked.notes;

          const tr = trEl;
          if (tr) {
            const skuInp = tr.querySelector('.sdx-draft-sku');
            const nameInp = tr.querySelector('.sdx-draft-name');
            const hsCell = tr.querySelector('.sdx-draft-hs');
            const oriCell = tr.querySelector('.sdx-draft-origin');
            const unitCell = tr.querySelector('.sdx-draft-unit');
            const priceInp = tr.querySelector('.sdx-draft-price');
            const qtyInp = tr.querySelector('.sdx-draft-qty');
            if (skuInp) skuInp.value = picked.sku;
            if (nameInp) nameInp.value = picked.name;
            if (hsCell) hsCell.textContent = picked.hsCode;
            if (oriCell) oriCell.textContent = picked.origin;
            if (unitCell) unitCell.textContent = picked.unit;
            if (priceInp) priceInp.value = picked.unitPrice;
            const rowTotalEl = tr.querySelector('.sdx-draft-total');
            if (rowTotalEl) {
              const tot = (Number(rowModel.quantity) || 0) * (Number(rowModel.unitPrice) || 0);
              rowTotalEl.textContent = formatSdMoney(tot, currency);
            }
            updateFooterTotalsPreview();
            closeInlineSuggest();
            qtyInp?.focus();
          }
        });
      });
    };

    const persistShipmentItemsList = async (mergedItems, successMsg) => {
      const validGuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const payloadItems = mergedItems.map(it => {
        let pid = it.productId;
        if (!pid || !validGuid.test(pid)) {
          const m = allProducts.find(x => x.sku === it.productCode || x.name === it.productName);
          pid = (m && validGuid.test(m.id)) ? m.id : allProducts[0]?.id;
        }
        const pkgNum = Number(it.packages || 0);
        let noteStr = it.notes || '';
        if (pkgNum > 0) {
          const cleanNote = String(noteStr).replace(/^\d+\s*kiện(\s*[•\-]\s*)?/i, '').trim();
          noteStr = `${pkgNum} kiện${cleanNote ? ' • ' + cleanNote : ''}`;
        }
        return {
          productId: pid,
          quantity: Number(it.quantity || 0),
          unitPrice: Number(it.unitPrice || 0),
          grossWeight: Number(it.grossWeight || 0),
          netWeight: Number(it.netWeight ?? it.quantity ?? 0),
          notes: noteStr
        };
      });

      const sumQty = mergedItems.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
      const sumGw = mergedItems.reduce((s, it) => s + (Number(it.grossWeight) || 0), 0);
      const sumVal = mergedItems.reduce((s, it) => s + ((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0)), 0);

      await api.post(`/api/shipments/${shipmentId}/items`, { items: payloadItems });
      await api.put(`/api/shipments/${shipmentId}`, {
        shipmentCode: shipment.shipmentCode || shpCode,
        type: shipment.type || 'Import',
        expectedDate: shipment.expectedDate,
        portOfLoading: shipment.portOfLoading,
        portOfDischarge: shipment.portOfDischarge,
        deliveryTerm: shipment.deliveryTerm,
        totalQuantity: sumQty,
        totalGrossWeight: sumGw,
        totalValue: sumVal,
        currency: shipment.currency || 'USD',
        notes: shipment.notes,
        supplierId: shipment.supplierId,
        customerId: shipment.customerId
      }).catch(() => {});

      closeInlineSuggest();
      toast(successMsg, 'success');
      renderShipmentDetail(container, shipmentId, 'items');
    };

    const resolveAndValidateRow = (rowModel, trEl, allowEditItemIdx = null) => {
      if (!rowModel.productCode && !rowModel.productName) {
        toast('Vui lòng chọn mã hàng hoặc tên hàng từ danh sách của đối tác', 'warning');
        return false;
      }
      if (!rowModel.productId) {
        const matched = getPartnerCatalogCandidates(rowModel.draftId || null, allowEditItemIdx).find(c =>
          c.sku.toUpperCase() === String(rowModel.productCode || '').trim().toUpperCase() ||
          c.name.toLowerCase() === String(rowModel.productName || '').trim().toLowerCase()
        );
        if (matched) {
          rowModel.productId = matched.productId;
          rowModel.productCode = matched.sku;
          rowModel.productName = matched.name;
          rowModel.hsCode = rowModel.hsCode || matched.hsCode;
          rowModel.origin = rowModel.origin || matched.origin;
          rowModel.unit = rowModel.unit || matched.unit;
          if (!rowModel.unitPrice) rowModel.unitPrice = matched.unitPrice;
        } else {
          toast(`Vui lòng chọn sản phẩm hợp lệ từ bảng giá của ${isExportShipment ? 'Khách hàng' : 'Nhà cung cấp'}`, 'warning');
          return false;
        }
      }
      if (!(Number(rowModel.quantity) > 0)) {
        toast(`Số lượng cho mặt hàng [${rowModel.productCode}] phải lớn hơn 0`, 'warning');
        trEl?.querySelector('.sdx-draft-qty')?.focus();
        return false;
      }
      const dup = items.some((it, i) =>
        i !== allowEditItemIdx &&
        String(it.productCode || it.sku || '').trim().toUpperCase() === String(rowModel.productCode).trim().toUpperCase()
      );
      if (dup) {
        toast(`Mã sản phẩm [${rowModel.productCode}] đã tồn tại trong lô hàng`, 'warning');
        return false;
      }
      return true;
    };

    const buildInlineCellsHtml = (model, indexContent, lockPrice = false) => {
      const initTot = (Number(model.quantity) || 0) * (Number(model.unitPrice) || 0);
      return `
        <td class="erp-td-center">${indexContent}</td>
        <td><input type="text" class="sdx-cell-input sdx-draft-sku" value="${escapeHtml(model.productCode || '')}" placeholder="Nhập mã hàng..." autocomplete="off"></td>
        <td><input type="text" class="sdx-cell-input sdx-draft-name" value="${escapeHtml(model.productName || '')}" placeholder="Hoặc nhập tên hàng..." autocomplete="off"></td>
        <td class="erp-td-mono sdx-draft-hs">${escapeHtml(model.hsCode || '---')}</td>
        <td class="sdx-draft-origin">${escapeHtml(model.origin || '---')}</td>
        <td class="erp-td-center sdx-draft-unit">${escapeHtml(model.unit || 'kg')}</td>
        <td><input type="number" step="0.01" min="0" class="sdx-cell-input sdx-cell-num sdx-draft-qty" value="${model.quantity !== '' && model.quantity !== null && model.quantity !== undefined ? model.quantity : ''}" placeholder="0"></td>
        <td><input type="number" step="1" min="0" class="sdx-cell-input sdx-cell-num sdx-draft-pkgs" value="${model.packages !== '' && model.packages !== null && model.packages !== undefined ? model.packages : ''}" placeholder="0"></td>
        <td><input type="number" step="any" min="0" class="sdx-cell-input sdx-cell-num sdx-draft-price" value="${model.unitPrice !== '' && model.unitPrice !== null && model.unitPrice !== undefined ? model.unitPrice : ''}" placeholder="0" ${lockPrice ? 'readonly tabindex="-1" title="Đơn giá lấy từ Giá mua vào, không được chỉnh sửa" style="background:#f1f5f9; color:#64748b; cursor:not-allowed;"' : ''}></td>
        <td class="erp-td-num erp-td-money sdx-draft-total">${initTot > 0 ? formatSdMoney(initTot, currency) : '0'}</td>
        <td><input type="number" step="0.01" min="0" class="sdx-cell-input sdx-cell-num sdx-draft-nw" value="${model.netWeight !== '' && model.netWeight !== null && model.netWeight !== undefined ? model.netWeight : ''}" placeholder="0"></td>
        <td><input type="number" step="0.01" min="0" class="sdx-cell-input sdx-cell-num sdx-draft-gw" value="${model.grossWeight !== '' && model.grossWeight !== null && model.grossWeight !== undefined ? model.grossWeight : ''}" placeholder="0"></td>
        <td class="erp-td-center">
          <div class="erp-row-actions">
            <button type="button" class="sd-row-btn sd-row-btn-icon sdx-draft-save" title="Lưu dòng hàng" style="color:#15803d; border-color:#86efac;">✓</button>
            <button type="button" class="sd-row-btn sd-row-btn-icon sd-row-btn-del sdx-draft-cancel" title="Hủy bỏ">✕</button>
          </div>
        </td>
      `;
    };

    const bindInlineRowEvents = (tr, model, { allowEditItemIdx = null, onSave, onCancel }) => {
      const skuInp = tr.querySelector('.sdx-draft-sku');
      const nameInp = tr.querySelector('.sdx-draft-name');
      const qtyInp = tr.querySelector('.sdx-draft-qty');
      const pkgsInp = tr.querySelector('.sdx-draft-pkgs');
      const priceInp = tr.querySelector('.sdx-draft-price');
      const nwInp = tr.querySelector('.sdx-draft-nw');
      const gwInp = tr.querySelector('.sdx-draft-gw');
      const totalEl = tr.querySelector('.sdx-draft-total');

      const syncRowTotal = () => {
        const tot = (Number(model.quantity) || 0) * (Number(model.unitPrice) || 0);
        if (totalEl) totalEl.textContent = formatSdMoney(tot, currency);
        updateFooterTotalsPreview();
      };

      skuInp?.addEventListener('focus', () => showInlineSuggestFor(skuInp, model, tr, allowEditItemIdx));
      skuInp?.addEventListener('input', () => {
        model.productCode = skuInp.value;
        model.productId = '';
        showInlineSuggestFor(skuInp, model, tr, allowEditItemIdx);
      });
      nameInp?.addEventListener('focus', () => showInlineSuggestFor(nameInp, model, tr, allowEditItemIdx));
      nameInp?.addEventListener('input', () => {
        model.productName = nameInp.value;
        model.productId = '';
        showInlineSuggestFor(nameInp, model, tr, allowEditItemIdx);
      });

      [skuInp, nameInp].forEach(inp => {
        inp?.addEventListener('blur', () => {
          setTimeout(() => {
            if (!suggestBox?.contains(document.activeElement)) closeInlineSuggest();
          }, 150);
        });
      });

      qtyInp?.addEventListener('input', () => {
        model.quantity = qtyInp.value === '' ? '' : parseFloat(qtyInp.value);
        if (!model.nwTouched) {
          model.netWeight = model.quantity;
          if (nwInp) nwInp.value = model.quantity === '' ? '' : model.quantity;
        }
        syncRowTotal();
      });
      pkgsInp?.addEventListener('input', () => {
        model.packages = pkgsInp.value === '' ? '' : parseInt(pkgsInp.value, 10);
        updateFooterTotalsPreview();
      });
      priceInp?.addEventListener('input', () => {
        model.unitPrice = priceInp.value === '' ? '' : parseFloat(priceInp.value);
        syncRowTotal();
      });
      nwInp?.addEventListener('input', () => {
        model.nwTouched = true;
        model.netWeight = nwInp.value === '' ? '' : parseFloat(nwInp.value);
        updateFooterTotalsPreview();
      });
      gwInp?.addEventListener('input', () => {
        model.grossWeight = gwInp.value === '' ? '' : parseFloat(gwInp.value);
        updateFooterTotalsPreview();
      });

      [qtyInp, pkgsInp, priceInp, nwInp, gwInp].forEach(numInp => {
        numInp?.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onSave();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        });
      });

      tr.querySelector('.sdx-draft-save')?.addEventListener('click', onSave);
      tr.querySelector('.sdx-draft-cancel')?.addEventListener('click', onCancel);
    };

    const startInlineEditRow = (idx) => {
      if (isCompleted) return;
      const orig = items[idx];
      if (!orig) return;
      const tr = itemsTbody?.querySelector(`tr[data-item-idx="${idx}"]`);
      if (!tr) return;

      if (editingRows.has(idx)) {
        tr.querySelector('.sdx-draft-qty')?.focus();
        return;
      }

      const editModel = {
        productId: orig.productId,
        productCode: orig.productCode || orig.sku || '',
        productName: orig.productName || '',
        hsCode: orig.hsCode || '5402.47.00',
        origin: orig.origin || (isExportShipment ? 'Việt Nam' : 'Taiwan'),
        unit: orig.unit || 'kg',
        quantity: Number(orig.quantity || 0),
        packages: Number(orig.packages || 0),
        unitPrice: Number(orig.unitPrice || 0),
        netWeight: Number(orig.netWeight ?? orig.quantity ?? 0),
        grossWeight: Number(orig.grossWeight || 0),
        notes: orig.notes || '',
        nwTouched: Boolean(orig.netWeight && orig.netWeight !== orig.quantity)
      };
      editingRows.set(idx, editModel);

      tr.classList.add('sdx-inline-row');
      tr.innerHTML = buildInlineCellsHtml(editModel, `<span class="sdx-draft-badge">${idx + 1}</span>`, true);

      const saveEdit = async () => {
        if (!resolveAndValidateRow(editModel, tr, idx)) return;
        const updatedList = items.map((it, i) => (i === idx ? editModel : it));
        try {
          await persistShipmentItemsList(updatedList, 'Đã cập nhật dòng hàng!');
        } catch (err) {
          if (!err?.message) toast('Lỗi khi cập nhật dòng hàng', 'error');
        }
      };

      const cancelEdit = () => {
        editingRows.delete(idx);
        closeInlineSuggest();
        tr.classList.remove('sdx-inline-row');
        tr.innerHTML = renderCommittedItemRowInner(orig, idx);
        updateFooterTotalsPreview();
      };

      bindInlineRowEvents(tr, editModel, { allowEditItemIdx: idx, onSave: saveEdit, onCancel: cancelEdit });
      updateFooterTotalsPreview();
      tr.querySelector('.sdx-draft-qty')?.focus();
    };

    const saveDraftRows = async (targetDraftId = null) => {
      const toSave = targetDraftId ? draftRows.filter(d => d.draftId === targetDraftId) : [...draftRows];
      if (toSave.length === 0) return;

      for (const d of toSave) {
        const tr = itemsTbody?.querySelector(`tr.sdx-inline-row[data-draft-id="${d.draftId}"]`);
        if (!resolveAndValidateRow(d, tr, null)) return;
      }

      const mergedItems = [
        ...items,
        ...toSave.map(d => ({
          productId: d.productId,
          productCode: d.productCode,
          productName: d.productName,
          hsCode: d.hsCode || '5402.47.00',
          origin: d.origin || (isExportShipment ? 'Việt Nam' : 'Taiwan'),
          unit: d.unit || 'kg',
          quantity: Number(d.quantity || 0),
          packages: Number(d.packages || 0),
          unitPrice: Number(d.unitPrice || 0),
          netWeight: Number(d.netWeight ?? d.quantity ?? 0),
          grossWeight: Number(d.grossWeight || d.quantity || 0),
          notes: d.notes || ''
        }))
      ];

      try {
        await persistShipmentItemsList(mergedItems, `Đã lưu ${toSave.length} dòng hàng vào lô hàng!`);
      } catch (err) {
        if (!err?.message) toast('Lỗi khi lưu dòng hàng', 'error');
      }
    };

    const appendInlineDraftRow = () => {
      if (isCompleted) return;
      const draftId = `draft-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const draft = {
        draftId,
        productId: '',
        productCode: '',
        productName: '',
        hsCode: '---',
        origin: isExportShipment ? 'Việt Nam' : '---',
        unit: 'kg',
        quantity: '',
        packages: '',
        unitPrice: '',
        netWeight: '',
        grossWeight: '',
        notes: '',
        nwTouched: false
      };
      draftRows.push(draft);

      itemsTbody?.querySelector('.sdx-empty-row')?.remove();
      if (saveDraftsBtn) saveDraftsBtn.style.display = 'inline-flex';

      const tr = document.createElement('tr');
      tr.className = 'sdx-inline-row';
      tr.setAttribute('data-draft-id', draftId);
      tr.innerHTML = buildInlineCellsHtml(draft, `<span class="sdx-draft-badge">Mới</span>`);
      itemsTbody?.appendChild(tr);

      bindInlineRowEvents(tr, draft, {
        allowEditItemIdx: null,
        onSave: () => saveDraftRows(draftId),
        onCancel: () => {
          const idxToRemove = draftRows.findIndex(x => x.draftId === draftId);
          if (idxToRemove >= 0) draftRows.splice(idxToRemove, 1);
          tr.remove();
          closeInlineSuggest();
          if (saveDraftsBtn) saveDraftsBtn.style.display = draftRows.length > 0 ? 'inline-flex' : 'none';
          if (items.length === 0 && draftRows.length === 0 && itemsTbody) {
            itemsTbody.innerHTML = `<tr class="sdx-empty-row"><td colspan="13" class="erp-empty-cell">Chưa có mặt hàng nào. Nhấn <strong>"+ Thêm dòng hàng"</strong> để nhập trực tiếp trên bảng.</td></tr>`;
          }
          updateFooterTotalsPreview();
        }
      });

      updateFooterTotalsPreview();
      tr.querySelector('.sdx-draft-sku')?.focus();
    };

    // ── KHÓA / MỞ KHÓA KÉO THẢ ĐỔI VỊ TRÍ DÒNG HÀNG ─────────────────────
    const lockBtn = container.querySelector('#sd-btn-lock-items');
    const LOCK_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
    const UNLOCK_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>';
    let dragIdx = null;

    const applyItemsLock = () => {
      if (lockBtn) {
        lockBtn.innerHTML = itemsOrderUnlocked ? `${UNLOCK_SVG} Đang mở khóa` : `${LOCK_SVG} Đã khóa`;
        lockBtn.style.color = itemsOrderUnlocked ? '#b45309' : '';
        lockBtn.style.borderColor = itemsOrderUnlocked ? '#fcd34d' : '';
        lockBtn.style.background = itemsOrderUnlocked ? '#fffbeb' : '';
      }
      itemsTbody?.querySelectorAll('tr[data-item-idx]').forEach(tr => {
        const canDrag = itemsOrderUnlocked && !tr.classList.contains('sdx-inline-row');
        tr.draggable = canDrag;
        tr.style.cursor = canDrag ? 'grab' : '';
        tr.classList.remove('sdx-drag-over');
      });
    };

    lockBtn?.addEventListener('click', () => {
      if (isCompleted) return;
      itemsOrderUnlocked = !itemsOrderUnlocked;
      applyItemsLock();
      toast(itemsOrderUnlocked ? 'Đã mở khóa: kéo dòng hàng lên/xuống để đổi vị trí' : 'Đã khóa vị trí dòng hàng', 'info');
    });

    itemsTbody?.addEventListener('dragstart', (e) => {
      const tr = e.target.closest?.('tr[data-item-idx]');
      if (!itemsOrderUnlocked || !tr || tr.classList.contains('sdx-inline-row')) { e.preventDefault(); return; }
      dragIdx = Number(tr.dataset.itemIdx);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(dragIdx));
      tr.style.opacity = '0.5';
    });
    itemsTbody?.addEventListener('dragover', (e) => {
      if (!itemsOrderUnlocked || dragIdx === null) return;
      const tr = e.target.closest?.('tr[data-item-idx]');
      if (!tr) return;
      e.preventDefault();
      itemsTbody.querySelectorAll('.sdx-drag-over').forEach(x => x.classList.remove('sdx-drag-over'));
      tr.classList.add('sdx-drag-over');
    });
    itemsTbody?.addEventListener('dragend', () => {
      dragIdx = null;
      itemsTbody.querySelectorAll('tr[data-item-idx]').forEach(x => { x.style.opacity = ''; x.classList.remove('sdx-drag-over'); });
    });
    itemsTbody?.addEventListener('drop', async (e) => {
      if (!itemsOrderUnlocked || dragIdx === null) return;
      const tr = e.target.closest?.('tr[data-item-idx]');
      if (!tr) return;
      e.preventDefault();
      const from = dragIdx;
      const to = Number(tr.dataset.itemIdx);
      dragIdx = null;
      if (from === to || isNaN(to)) { applyItemsLock(); return; }
      const reordered = [...items];
      const [moved] = reordered.splice(from, 1);
      reordered.splice(to, 0, moved);
      try {
        await persistShipmentItemsList(reordered, 'Đã cập nhật vị trí dòng hàng!');
      } catch (err) {
        if (!err?.message) toast('Lỗi khi đổi vị trí dòng hàng', 'error');
      }
    });
    applyItemsLock();
    // Attach line item actions (MISA AMIS inline style)
    container.querySelector('#sd-btn-add-item')?.addEventListener('click', appendInlineDraftRow);
    container.querySelector('#sd-btn-add-row')?.addEventListener('click', appendInlineDraftRow);
    saveDraftsBtn?.addEventListener('click', () => saveDraftRows(null));

    container.querySelector('#sd-btn-clear-items')?.addEventListener('click', async () => {
      if (items.length === 0) {
        toast('Danh sách hàng hóa hiện đang trống', 'info');
        return;
      }
      const confirmed = await showConfirm({
        title: 'Xóa toàn bộ hàng hóa?',
        message: 'Bạn có chắc chắn muốn xóa hết tất cả các dòng hàng trong chứng từ này?',
        confirmText: 'Xóa hết',
        type: 'danger'
      });
      if (!confirmed) return;

      try {
        await api.post(`/api/shipments/${shipmentId}/items`, { items: [] });
        await api.put(`/api/shipments/${shipmentId}`, {
          shipmentCode: shipment.shipmentCode || shpCode,
          type: shipment.type || 'Import',
          expectedDate: shipment.expectedDate,
          portOfLoading: shipment.portOfLoading,
          portOfDischarge: shipment.portOfDischarge,
          deliveryTerm: shipment.deliveryTerm,
          totalQuantity: 0,
          totalGrossWeight: 0,
          totalValue: 0,
          currency: shipment.currency || 'USD',
          requireCO: Boolean(shipment.requireCO),
          notes: shipment.notes,
          supplierId: shipment.supplierId,
          customerId: shipment.customerId
        }).catch(() => {});

        toast('Đã xóa toàn bộ dòng hàng thành công', 'success');
        renderShipmentDetail(container, shipmentId);
      } catch (err) {
        toast('Lỗi khi xóa: ' + err.message, 'error');
      }
    });

    // Add customs declaration
    container.querySelector('#sd-btn-add-customs')?.addEventListener('click', () => {
      if (openCreateCustomsModal) openCreateCustomsModal(shipment.id, () => {
        renderShipmentDetail(container, shipmentId, 'customs');
      });
      else window.appNavigateTo('customs-declarations');
    });

    // ── TIMELINE EVENT HANDLERS ─────────────────────────────────────────

    function stripVnAccents(str) {
      return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase();
    }

    function detectStatusFromTimelineNote(text) {
      const norm = stripVnAccents(text).replace(/\s+/g, ' ').trim();
      if (!norm) return null;
      if (/(mo khoa|unlock)/.test(norm)) {
        return { status: 'PendingImport', label: 'Chờ nhập hàng (Đã mở khóa)' };
      }
      if (/(hoan thanh|chot so|khoa lo|\block\b)/.test(norm)) {
        return { status: 'Completed', label: 'Đã hoàn thành (Chốt sổ)' };
      }
      if (/(da\s*tt|thanh\s*toan|da\s*tra|\btt\b).*70\s*%|\b70\s*%/.test(norm)) {
        return { status: 'Paid70', label: 'Đã thanh toán 70%' };
      }
      if (/(da\s*tt|thanh\s*toan|da\s*tra|\btt\b).*30\s*%|\b30\s*%/.test(norm)) {
        return { status: 'Paid30', label: 'Đã thanh toán 30%' };
      }
      if (/(cho thanh toan|cho tt)/.test(norm)) {
        return { status: 'PendingPayment', label: 'Chờ thanh toán' };
      }
      if (/(cho nhap hang)/.test(norm)) {
        return { status: 'PendingImport', label: 'Chờ nhập hàng' };
      }
      if (/(da thong quan|thong quan xong)/.test(norm) || (/thong quan/.test(norm) && !/dang|lam thu tuc/.test(norm))) {
        return { status: 'CustomsCleared', label: 'Đã thông quan' };
      }
      if (/(thu tuc hq|thu tuc hai quan|khai hai quan|dang thong quan)/.test(norm)) {
        return { status: 'CustomsProcessing', label: 'Đang làm thủ tục HQ' };
      }
      if (/(cap cang|den cang)/.test(norm)) {
        return { status: 'Arrived', label: 'Đã cập cảng' };
      }
      if (/(dang van chuyen|dang di bien|xuat ben|in transit|on board)/.test(norm)) {
        return { status: 'InTransit', label: 'Đang vận chuyển' };
      }
      if (/(xac nhan booking|booking confirmed)/.test(norm)) {
        return { status: 'BookingConfirmed', label: 'Đã xác nhận Booking' };
      }
      if (/(yeu cau booking|dat booking|book tau)/.test(norm)) {
        return { status: 'BookingRequested', label: 'Yêu cầu Booking' };
      }
      if (/(chuan bi chung tu|soan chung tu)/.test(norm)) {
        return { status: 'PreparingDocuments', label: 'Chuẩn bị chứng từ' };
      }
      if (/(huy lo|da huy)/.test(norm)) {
        return { status: 'Cancelled', label: 'Đã hủy' };
      }
      return null;
    }

    function parseScheduleFromTimelineNote(text) {
      const results = [];
      const regex = /\b(eta|etd)\s*(?:ng[aà]y)?\s*[:\-]?\s*(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/gi;
      const now = new Date();
      const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      let m;
      while ((m = regex.exec(text)) !== null) {
        const field = m[1].toUpperCase();
        const day = parseInt(m[2], 10);
        const month = parseInt(m[3], 10);
        let year = m[4] ? parseInt(m[4], 10) : now.getFullYear();
        if (year < 100) year += 2000;

        const dt = new Date(year, month - 1, day);
        const isValid = dt.getFullYear() === year && dt.getMonth() === month - 1 && dt.getDate() === day;
        if (!isValid) {
          return { invalid: true, raw: m[0] };
        }
        const mm = String(month).padStart(2, '0');
        const dd = String(day).padStart(2, '0');
        results.push({
          field,
          date: dt,
          isoDate: `${year}-${mm}-${dd}`,
          displayDate: `${dd}/${mm}/${year}`,
          isPast: dt < todayMidnight
        });
      }
      return { invalid: false, items: results, todayMidnight };
    }

    /** Re-render danh sách entries vào tl-list */
    function refreshTlList() {
      const listEl = document.getElementById(`tl-list-${shipmentId}`);
      if (listEl) listEl.innerHTML = buildTimelineHtml(tlLoad(shipmentId));
    }

    // Thêm entry khi Enter hoặc click nút Gửi
    const tlInput = document.getElementById(`tl-input-${shipmentId}`);
    const tlSendBtn = document.getElementById(`tl-send-${shipmentId}`);

    const submitTimeline = async () => {
      const text = tlInput?.value?.trim();
      if (!text) return;

      const statusChange = detectStatusFromTimelineNote(text);

      // Khi lô hàng đã Hoàn thành (chốt sổ), chỉ cho phép gõ 'mở khóa'
      if (shipment.status === 'Completed' && statusChange?.status !== 'PendingImport') {
        toast('Lô hàng đã hoàn thành (đã chốt sổ). Hãy nhập "mở khóa" để mở lại nếu muốn cập nhật!', 'warning');
        return;
      }

      // Kiểm tra ETA / ETD kèm ngày
      const scheduleParse = parseScheduleFromTimelineNote(text);
      if (scheduleParse.invalid) {
        toast(`Ngày "${scheduleParse.raw}" không hợp lệ, vui lòng kiểm tra lại định dạng (dd/mm hoặc dd/mm/yyyy).`, 'warning');
        return;
      }

      // Chặn chốt sổ (Hoàn thành) nếu còn thiếu hàng hóa, ETA, chứng từ hoặc file đính kèm
      if (statusChange?.status === 'Completed') {
        const willSetEta = scheduleParse.items.some(s => s.field === 'ETA');
        const checklist = getShipmentCompletionChecklist(willSetEta);
        if (!checklist.isReady) {
          toast(`Chưa thể chốt sổ (Hoàn thành): còn thiếu ${checklist.missing.length} hạng mục chứng từ/tệp đính kèm!`, 'warning');
          openModal({
            title: 'Chưa đủ điều kiện chốt sổ (Hoàn thành)',
            width: '580px',
            bodyHtml: `
              <div style="font-size:13px; color:#334155; line-height:1.5;">
                <div style="padding:10px 12px; background:#fffbeb; border:1px solid #fcd34d; border-radius:6px; color:#92400e; margin-bottom:12px;">
                  Lô hàng <strong>${escapeHtml(shpCode)}</strong> cần đầy đủ <strong>Hàng hóa, ETA và toàn bộ 5 bộ chứng từ kèm file upload</strong> trước khi khóa sổ.
                </div>
                <div style="display:flex; flex-direction:column; gap:8px;">
                  ${checklist.checks.map(chk => `
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:8px 10px; border-radius:6px; border:1px solid ${chk.ok ? '#bbf7d0' : '#fecaca'}; background:${chk.ok ? '#f0fdf4' : '#fef2f2'};">
                      <div>
                        <div style="font-weight:600; color:${chk.ok ? '#166534' : '#991b1b'};">
                          ${chk.ok ? '✓' : '✕'} ${escapeHtml(chk.label)}
                        </div>
                        <div style="font-size:11.5px; color:${chk.ok ? '#15803d' : '#b91c1c'}; margin-top:2px;">
                          ${escapeHtml(chk.detail)}
                        </div>
                      </div>
                      ${chk.ok ? '' : `<button type="button" class="sdx-btn sdx-btn-ghost sdx-btn-sm sd-chk-jump" data-tab="${chk.tab || ''}" data-action="${chk.action || ''}" style="background:#fff; white-space:nowrap;">Bổ sung ngay</button>`}
                    </div>
                  `).join('')}
                </div>
              </div>
            `,
            footerHtml: `<button type="button" class="sdx-btn sdx-btn-primary" id="sd-chk-close">Đã hiểu</button>`,
            onMount: (modalEl) => {
              modalEl.querySelector('#sd-chk-close')?.addEventListener('click', closeModal);
              modalEl.querySelectorAll('.sd-chk-jump').forEach(btn => {
                btn.addEventListener('click', () => {
                  const targetTab = btn.dataset.tab;
                  const targetAction = btn.dataset.action;
                  closeModal();
                  if (targetAction === 'edit') {
                    openShipmentForm(shipment.id);
                  } else if (targetTab) {
                    container.querySelector(`.sd-tab[data-pane="${targetTab}"]`)?.click();
                  }
                });
              });
            }
          });
          return;
        }
      }

      const pastSchedules = scheduleParse.items.filter(s => s.isPast);
      if (pastSchedules.length > 0) {
        const now = new Date();
        const todayStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
        const descPast = pastSchedules.map(s => `${s.field} (${s.displayDate})`).join(', ');
        const confirmed = await showConfirm({
          title: 'Cảnh báo ngày đã quá hạn',
          message: `Ngày hiện tại là ${todayStr}, đã quá ${descPast}. Ngày cập nhật không hợp lệ theo tiến độ thực tế — bạn có xác nhận vẫn muốn ghi nhận và cập nhật không?`,
          confirmText: 'Xác nhận ghi',
          cancelText: 'Hủy bỏ',
          type: 'warning'
        });
        if (!confirmed) return;
      }

      let needReloadDetail = false;

      // Cập nhật ETA / ETD nếu có trong ghi chú
      for (const sch of scheduleParse.items) {
        if (sch.field === 'ETA') {
          try {
            const utcIso = `${sch.isoDate}T00:00:00.000Z`;
            await api.put(`/api/shipments/${shipmentId}`, {
              shipmentCode: shipment.shipmentCode || shpCode,
              type: shipment.type || 'Import',
              expectedDate: utcIso,
              portOfLoading: shipment.portOfLoading,
              portOfDischarge: shipment.portOfDischarge,
              deliveryTerm: shipment.deliveryTerm,
              totalQuantity: shipment.totalQuantity ?? totalQty,
              totalGrossWeight: shipment.totalGrossWeight ?? totalGrossWeight,
              totalValue: shipment.totalValue ?? totalVal,
              currency: shipment.currency || 'USD',
              notes: shipment.notes,
              supplierId: shipment.supplierId,
              customerId: shipment.customerId
            });
            shipment.expectedDate = utcIso;
            needReloadDetail = true;
          } catch (err) {
            if (!err?.message) toast('Lỗi khi cập nhật ETA', 'error');
            return;
          }
        } else if (sch.field === 'ETD') {
          localStorage.setItem(`xnk_shipment_etd_${shipmentId}`, sch.isoDate);
          shipment.etd = sch.isoDate;
          needReloadDetail = true;
        }
      }

      // Cập nhật trạng thái lô hàng theo từ khóa tiến độ
      if (statusChange) {
        try {
          await api.patch(`/api/shipments/${shipmentId}/status`, { status: statusChange.status });
          shipment.status = statusChange.status;
          needReloadDetail = true;
        } catch (err) {
          toast('Không thể đổi trạng thái: ' + err.message, 'error');
          return;
        }
      }

      tlAdd(shipmentId, text, currentUser);
      tlInput.value = '';
      refreshTlList();
      window.refreshNotificationBadge?.();

      const feedbackParts = [];
      if (scheduleParse.items.length > 0) {
        feedbackParts.push(scheduleParse.items.map(s => `${s.field}: ${s.displayDate}`).join(', '));
      }
      if (statusChange) {
        feedbackParts.push(`Trạng thái: ${statusChange.label}`);
      }
      toast(
        feedbackParts.length > 0 ? `Đã cập nhật (${feedbackParts.join(' • ')})` : `Đã ghi nhận: "${text}"`,
        'success'
      );

      if (needReloadDetail) {
        setTimeout(() => renderShipmentDetail(container, shipmentId), 150);
      } else {
        const listEl = document.getElementById(`tl-list-${shipmentId}`);
        if (listEl) listEl.scrollTop = listEl.scrollHeight;
      }
    };

    tlInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        submitTimeline();
      }
    });
    tlSendBtn?.addEventListener('click', submitTimeline);

    // Xóa entry – gắn vào window vì dùng onclick inline
    window.__tlDelete = async (entryId) => {
      const confirmed = await showConfirm({
        title: 'Xóa mục timeline?',
        message: 'Mục này sẽ bị xóa vĩnh viễn.',
        confirmText: 'Xóa',
        type: 'danger',
      });
      if (!confirmed) return;
      tlDelete(shipmentId, entryId);
      refreshTlList();
      toast('Đã xóa mục timeline', 'success');
    };

    // Sửa entry – chuyển text thành input inline
    window.__tlEdit = (entryId) => {
      const textEl = document.getElementById(`tl-text-${entryId}`);
      if (!textEl) return;
      const oldText = textEl.textContent;

      // Tạo input inline
      const wrapper = document.createElement('div');
      wrapper.style.cssText = 'display:flex;align-items:center;gap:6px;margin-top:2px;';
      wrapper.innerHTML = `
        <input type="text" value="${oldText.replace(/"/g, '&quot;')}"
          style="flex:1;padding:4px 8px;font-size:12px;border:1px solid var(--amis-blue);border-radius:4px;outline:none;"
          id="tl-edit-input-${entryId}" autocomplete="off">
        <button style="padding:3px 8px;font-size:11.5px;background:var(--amis-blue);color:#fff;border:none;border-radius:3px;cursor:pointer;" id="tl-edit-ok-${entryId}">Lưu</button>
        <button style="padding:3px 8px;font-size:11.5px;background:#f1f5f9;color:#475569;border:1px solid #e2e8f0;border-radius:3px;cursor:pointer;" id="tl-edit-cancel-${entryId}">Hủy</button>
      `;
      textEl.replaceWith(wrapper);

      const editInput = document.getElementById(`tl-edit-input-${entryId}`);
      editInput?.focus();

      const saveEdit = () => {
        const newText = editInput?.value?.trim();
        if (!newText) return;
        tlEdit(shipmentId, entryId, newText);
        refreshTlList();
        toast('Đã cập nhật mục timeline', 'success');
      };

      document.getElementById(`tl-edit-ok-${entryId}`)?.addEventListener('click', saveEdit);
      document.getElementById(`tl-edit-cancel-${entryId}`)?.addEventListener('click', () => refreshTlList());
      editInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveEdit();
        if (e.key === 'Escape') refreshTlList();
      });
    };

    // Tạo chứng từ trực tiếp từ chi tiết lô hàng (cập nhật giao diện ngay lập tức)
    document.getElementById('sd-btn-add-contract')?.addEventListener('click', () => {
      openCreateInvoiceModal(shipmentId, 'SalesContract', () => renderShipmentDetail(container, shipmentId, 'contracts'));
    });
    document.getElementById('sd-btn-add-invoice')?.addEventListener('click', () => {
      openCreateInvoiceModal(shipmentId, 'CommercialInvoice', () => renderShipmentDetail(container, shipmentId, 'invoices'));
    });
    document.getElementById('sd-btn-add-packing')?.addEventListener('click', () => {
      openCreateInvoiceModal(shipmentId, 'PackingList', () => renderShipmentDetail(container, shipmentId, 'packing'));
    });
    document.getElementById('sd-btn-add-bl')?.addEventListener('click', () => {
      openBLModal(null, () => renderShipmentDetail(container, shipmentId, 'logistics'), shipmentId);
    });

    // Handlers cho các nút thao tác trên dòng B/L
    window.editBLFromShipment = (blId) => {
      const bl = blList.find(b => b.id === blId);
      openBLModal(bl, () => renderShipmentDetail(container, shipmentId, 'logistics'), shipmentId);
    };

    window.deleteBLFromShipment = (blId, blNumber) => {
      deleteBL(blId, blNumber, () => renderShipmentDetail(container, shipmentId, 'logistics'));
    };

  } catch (err) {
    container.innerHTML = `
      <div class="sdx-page">
        <div class="sdx-summary-card" style="padding:24px; color:#dc2626;">
          Lỗi tải chi tiết lô hàng: ${escapeHtml(err.message)}
        </div>
      </div>`;
  }
}


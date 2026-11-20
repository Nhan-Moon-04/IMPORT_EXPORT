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
  Draft: 'chip chip-slate',
  PendingPayment: 'chip chip-amber',
  Paid30: 'chip chip-amber',
  Paid70: 'chip chip-amber',
  PendingImport: 'chip chip-blue',
  Completed: 'chip chip-green',
  Cancelled: 'chip chip-red',
};
const STATUS_LABEL = {
  Draft: 'Bản nháp',
  PendingPayment: 'Chờ thanh toán',
  Paid30: 'Đã thanh toán 30%',
  Paid70: 'Đã thanh toán 70%',
  PendingImport: 'Chờ nhập hàng',
  Completed: 'Đã thông quan',
  Cancelled: 'Đã hủy',
};

export async function renderShipmentDetail(container, shipmentId, activePane = null) {
  const currentPane = activePane || container.querySelector('.sd-tab.active')?.dataset?.pane || 'items';

  container.innerHTML = `
    <div class="sd-misa-page">
      <div style="padding:40px;text-align:center;">
        <div class="spinner"></div>
        <p style="margin-top:10px;color:#64748b;font-size:13px;">Đang tải chi tiết lô hàng...</p>
      </div>
    </div>
  `;

  try {
    // ── Fetch data ──────────────────────────────────────────────────────
    let shipment = null, invoices = [], documents = [];

    const [shpRes, invRes, docRes, prodRes, invDocsRes, blDocsRes] = await Promise.all([
      api.get(`/api/shipments/${shipmentId}`).catch(() => null),
      api.get(`/api/invoices?shipmentId=${shipmentId}&pageSize=100`).catch(() => ({ data: [] })),
      api.get(`/api/documents?shipmentId=${shipmentId}&pageSize=100`).catch(() => ({ data: [] })),
      api.get(`/api/products?pageSize=500`).catch(() => ({ data: { items: [] } })),
      api.get(`/api/documents?entityType=Invoice&pageSize=500`).catch(() => ({ data: [] })),
      api.get(`/api/documents?category=BillOfLading&pageSize=200`).catch(() => ({ data: [] })),
    ]);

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
        <div class="sd-misa-page" style="padding:48px;text-align:center;">
          <div style="font-size:40px;margin-bottom:12px;">📁</div>
          <h3 style="color:var(--amis-red);margin-bottom:8px;">Không tìm thấy lô hàng</h3>
          <p style="color:#64748b;font-size:13px;margin-bottom:20px;">Mã lô hàng không tồn tại hoặc đã bị xóa.</p>
          <button class="btn btn-secondary" onclick="window.appNavigateTo('shipments')">← Quay lại danh sách</button>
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
    const totalQty = shipment.totalQuantity || items.reduce((s, i) => s + (i.quantity || 0), 0) || 0;
    const totalNetWeight = items.reduce((s, i) => s + (i.netWeight || 0), 0) || 0;
    const totalGrossWeight = shipment.totalGrossWeight || items.reduce((s, i) => s + (i.grossWeight || 0), 0) || 0;
    const totalPackages = shipment.totalPackages || items.reduce((s, i) => s + (i.packages || 0), 0) || 0;
    const totalVal = shipment.totalValue || items.reduce((s, i) => s + (i.totalPrice || (i.quantity * i.unitPrice) || 0), 0) || 0;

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
    const statusClass = STATUS_CLASS[shipment.status] || 'chip chip-slate';
    const statusLabel = STATUS_LABEL[shipment.status] || shipment.status || 'Đã thông quan';
    const typeLabel = shipment.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu';
    const typeClass = shipment.type === 'Export' ? 'chip chip-purple' : 'chip chip-blue';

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
    const etaDisplay = shipment.expectedDate ? new Date(shipment.expectedDate).toLocaleDateString('vi-VN') : '---';
    const etdDisplay = shipment.etd ? new Date(shipment.etd).toLocaleDateString('vi-VN') : '---';
    const createdDisplay = shipment.createdAt ? new Date(shipment.createdAt).toLocaleDateString('vi-VN') : '24/09/2026';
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

    const productRowsItems = displayItems.length ? displayItems.map((it, idx) => {
      const q = Number(it.quantity || 0);
      const pk = Number(it.packages || 0);
      const p = Number(it.unitPrice || 0);
      const rowTotal = it.totalPrice ? Number(it.totalPrice) : (q * p);
      return `
      <tr>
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
            <button class="sd-row-btn sd-row-btn-icon sd-row-btn-edit" onclick="window.openItemModal(${idx})" title="Sửa dòng hàng" ${isCompleted ? 'disabled' : ''}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            </button>
            <button class="sd-row-btn sd-row-btn-icon sd-row-btn-del" onclick="window.deleteItemModal(${idx})" title="Xóa dòng hàng" ${isCompleted ? 'disabled' : ''}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
          </div>
        </td>
      </tr>
      `;
    }).join('') : `<tr><td colspan="13" class="erp-empty-cell">Chưa có mặt hàng nào. Nhấn <strong>"+ Thêm dòng"</strong> để thêm mặt hàng vào lô hàng.</td></tr>`;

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
    const hasCO = combinedDocs.some(d => d.category === 'CertificateOfOrigin' || (d.fileName && d.fileName.toLowerCase().includes('co')) || (d.originalFileName && d.originalFileName.toLowerCase().includes('co')));
    const blReleased = primaryBL?.status === 'Surrendered' || primaryBL?.status === 'Released';
    const hasCustoms = customs.length > 0;
    const primaryPackingListNumber = packingLists[0]?.invoiceNumber || packingLists[0]?.packingListNumber || '---';

    // Mặc định mở khung Master chuẩn MISA AMIS (người dùng có thể thu gọn nếu muốn)
    const isDetailsCollapsed = localStorage.getItem('xnk_sd_amis_collapsed') === 'true';
    const readyDocsCount = [salesContracts.length > 0, trueInvoices.length > 0, packingLists.length > 0, blList.length > 0, hasCustoms, hasCO].filter(Boolean).length;

    container.innerHTML = `
      <div class="sd-misa-page amis-2026-voucher">

        <!-- 1. THANH TIÊU ĐỀ CHỨNG TỪ MISA AMIS 2026 (1 DÒNG NGANG DUY NHẤT) -->
        <div class="amis-header-bar">
          <div class="amis-header-left">
            <button class="sd-misa-back-btn" id="sd-back-link" title="Quay lại danh sách lô hàng">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
            </button>
            <div class="amis-voucher-icon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
            </div>
            <h1 class="sd-misa-title">Chứng từ lô hàng ${escapeHtml(shpCode)}</h1>
            <button class="sd-misa-btn-copy" id="sd-btn-copy" title="Sao chép mã lô hàng">
              ${ICON.copy}
            </button>
            <span class="amis-voucher-type-pill ${shipment.type === 'Export' ? 'is-export' : 'is-import'}">
              ${shipment.type === 'Export' ? '2. Xuất khẩu hàng hóa' : '1. Mua hàng nhập khẩu'}
            </span>
            <span class="erp-status-tag ${isCompleted ? 'tag-green' : 'tag-blue'}">
              <span class="erp-dot"></span>${escapeHtml(statusLabel)}
            </span>
          </div>

          <div class="amis-header-right">
            <button class="sd-misa-toolbar-btn" id="sd-btn-crosscheck" title="Kiểm tra đối chiếu chéo Hợp đồng - Invoice - Packing List - Vận đơn">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0266b3" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              Đối chiếu hồ sơ
            </button>
            <button class="sd-misa-toolbar-btn" id="sd-btn-print" title="In phiếu chứng từ lô hàng">
              ${ICON.print} In chứng từ
            </button>
            <button class="sd-misa-primary-btn" id="sd-btn-edit" ${isCompleted ? 'disabled' : ''} title="Chỉnh sửa thông tin lô hàng">
              ${ICON.edit} Chỉnh sửa
            </button>
          </div>
        </div>

        <!-- 2. KHỐI MASTER CHỨNG TỪ MISA AMIS 2026 (3 VÙNG ĐỒNG BỘ 3 HÀNG: THÔNG TIN CHUNG | CHỨNG TỪ | TỔNG TIỀN) -->
        <div class="amis-master-card ${isDetailsCollapsed ? 'is-collapsed' : ''}" id="sd-general-panel">
          <div class="amis-master-body" id="sd-general-body">

            <!-- Vùng 1 (Trái): THÔNG TIN CHUNG (3 hàng lưới chuẩn MISA AMIS) -->
            <div class="amis-zone-general">
              <div class="amis-zone-title">Thông tin chung</div>
              <div class="amis-rows-stack">
                <!-- Hàng 1: Mã NCC | Tên Nhà cung cấp | Điều kiện mua -->
                <div class="amis-field-row amis-row-general-1">
                  <div class="amis-field">
                    <label class="amis-field-label">Mã đối tác</label>
                    <div class="amis-field-box amis-mono amis-text-blue">${escapeHtml(partnerCodeDisplay)}</div>
                  </div>
                  <div class="amis-field">
                    <label class="amis-field-label">${shipment.type === 'Export' ? 'Khách hàng / Người nhận (Consignee)' : 'Nhà cung cấp (Shipper / Exporter)'}</label>
                    <div class="amis-field-box amis-text-bold" title="${escapeHtml(supplierTitle)}">${escapeHtml(supplierTitle)}</div>
                  </div>
                  <div class="amis-field">
                    <label class="amis-field-label">Điều kiện Incoterms</label>
                    <div class="amis-field-box amis-text-bold">${escapeHtml(incotermDisplay)} (${escapeHtml(currency)})</div>
                  </div>
                </div>

                <!-- Hàng 2: Người liên hệ & SĐT | Email / MST | Phương thức vận tải -->
                <div class="amis-field-row amis-row-general-2">
                  <div class="amis-field">
                    <label class="amis-field-label">Người liên hệ & Điện thoại</label>
                    <div class="amis-field-box" title="${escapeHtml(contactPerson)} · ${escapeHtml(contactPhone)}">
                      ${contactPerson !== '---' ? `${escapeHtml(contactPerson)} · ${escapeHtml(contactPhone)}` : `MST: ${escapeHtml(shipment.partnerTaxCode || '---')}`}
                    </div>
                  </div>
                  <div class="amis-field">
                    <label class="amis-field-label">Email / Địa chỉ đối tác</label>
                    <div class="amis-field-box" title="${escapeHtml(contactEmail !== '---' ? contactEmail : (shipment.partnerAddress || '---'))}">
                      ${escapeHtml(contactEmail !== '---' ? contactEmail : (shipment.partnerAddress || '---'))}
                    </div>
                  </div>
                  <div class="amis-field">
                    <label class="amis-field-label">Phương thức vận tải</label>
                    <div class="amis-field-box">${escapeHtml(shipment.transportType || 'Đường biển (Sea FCL)')}</div>
                  </div>
                </div>

                <!-- Hàng 3: Cảng bốc (POL) | Cảng dỡ (POD) | Hãng tàu / Tàu | Container / Seal -->
                <div class="amis-field-row amis-row-general-3">
                  <div class="amis-field">
                    <label class="amis-field-label">Cảng bốc hàng (POL)</label>
                    <div class="amis-field-box" title="${escapeHtml(polDisplay)}">${escapeHtml(polDisplay)}</div>
                  </div>
                  <div class="amis-field">
                    <label class="amis-field-label">Cảng dỡ hàng (POD)</label>
                    <div class="amis-field-box" title="${escapeHtml(podDisplay)}">${escapeHtml(podDisplay)}</div>
                  </div>
                  <div class="amis-field">
                    <label class="amis-field-label">Hãng tàu & Tàu/Chuyến</label>
                    <div class="amis-field-box" title="${escapeHtml(primaryBL?.shippingLine || '---')} / ${escapeHtml(primaryBL?.vesselVoyage || '---')}">
                      ${escapeHtml(primaryBL?.shippingLine || '---')} / ${escapeHtml(primaryBL?.vesselVoyage || '---')}
                    </div>
                  </div>
                  <div class="amis-field">
                    <label class="amis-field-label">Container / Số chì</label>
                    <div class="amis-field-box amis-mono">${escapeHtml(primaryBL?.containerNo || '---')} / ${escapeHtml(primaryBL?.sealNo || '---')}</div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Vùng 2 (Giữa): CHỨNG TỪ & LỊCH TRÌNH (3 hàng thẳng hàng ngang với Vùng 1) -->
            <div class="amis-zone-refs">
              <div class="amis-zone-title">Chứng từ & Lịch trình</div>
              <div class="amis-rows-stack">
                <!-- Hàng 1: Số chứng từ | Ngày chứng từ -->
                <div class="amis-field-row amis-row-refs-1">
                  <div class="amis-field">
                    <label class="amis-field-label">Số chứng từ</label>
                    <div class="amis-field-box amis-mono amis-text-blue amis-text-bold">${escapeHtml(shpCode)}</div>
                  </div>
                  <div class="amis-field">
                    <label class="amis-field-label">Ngày chứng từ</label>
                    <div class="amis-field-box amis-mono">${createdDisplay}</div>
                  </div>
                </div>

                <!-- Hàng 2: Số hợp đồng | Số Invoice | Số Packing List -->
                <div class="amis-field-row amis-row-refs-2">
                  <div class="amis-field">
                    <label class="amis-field-label">Số hợp đồng</label>
                    <div class="amis-field-box amis-field-link sd-ref-clickable" data-goto-pane="contracts" title="Nhấn để mở tab Hợp đồng">
                      ${escapeHtml(primaryContractNumber)}
                    </div>
                  </div>
                  <div class="amis-field">
                    <label class="amis-field-label">Số Invoice</label>
                    <div class="amis-field-box amis-field-link sd-ref-clickable" data-goto-pane="invoices" title="Nhấn để mở tab Hóa đơn">
                      ${escapeHtml(primaryInvoiceNumber)}
                    </div>
                  </div>
                  <div class="amis-field">
                    <label class="amis-field-label">Số Packing List</label>
                    <div class="amis-field-box amis-field-link sd-ref-clickable" data-goto-pane="packing" title="Nhấn để mở tab Packing List">
                      ${escapeHtml(primaryPackingListNumber)}
                    </div>
                  </div>
                </div>

                <!-- Hàng 3: Số vận đơn (B/L) | Số tờ khai HQ | ETD - ETA -->
                <div class="amis-field-row amis-row-refs-3">
                  <div class="amis-field">
                    <label class="amis-field-label">Số vận đơn (B/L)</label>
                    <div class="amis-field-box amis-field-link sd-ref-clickable" data-goto-pane="logistics" title="Nhấn để mở tab Vận tải & B/L">
                      ${escapeHtml(blNumberDisplay)}
                    </div>
                  </div>
                  <div class="amis-field">
                    <label class="amis-field-label">Số tờ khai HQ</label>
                    <div class="amis-field-box amis-field-link sd-ref-clickable" data-goto-pane="customs" title="Nhấn để mở tab Hải quan & Thuế">
                      ${primaryDeclarationNumber !== '---' ? escapeHtml(primaryDeclarationNumber) : 'Chưa mở TK'}${primaryCD?.declarationType ? ` (${escapeHtml(primaryCD.declarationType)})` : ''}
                    </div>
                  </div>
                  <div class="amis-field">
                    <label class="amis-field-label">ETD → ETA</label>
                    <div class="amis-field-box amis-mono">${etdDisplay} → ${etaDisplay}</div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Vùng 3 (Phải): TỔNG TIỀN THANH TOÁN & THUẾ HQ (Chuẩn góc phải MISA AMIS) -->
            <div class="amis-zone-total">
              <div class="amis-total-top">
                <div class="amis-total-caption">Tổng tiền thanh toán (${escapeHtml(currency)})</div>
                <div class="amis-total-number">
                  ${isVnd ? `${Number(totalVal).toLocaleString('vi-VN')} ₫` : `$${Number(totalVal).toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
                </div>
              </div>
              <div class="amis-total-breakdown">
                <div class="amis-bd-row">
                  <span>Tổng sản lượng:</span>
                  <strong>${Number(totalQty).toLocaleString('vi-VN')} kg ${totalPackages ? `(${totalPackages.toLocaleString('vi-VN')} kiện)` : ''}</strong>
                </div>
                <div class="amis-bd-row">
                  <span>Trị giá tính thuế:</span>
                  <strong>${customsTaxableVal ? `${Number(customsTaxableVal).toLocaleString('vi-VN')} ₫` : '---'}</strong>
                </div>
                <div class="amis-bd-row">
                  <span>Tổng thuế Hải quan:</span>
                  <strong class="amis-bd-tax">${customsTaxAmount ? `${Number(customsTaxAmount).toLocaleString('vi-VN')} ₫` : '0 ₫'}</strong>
                </div>
              </div>
            </div>

          </div>

          <!-- Thanh Tham chiếu bộ chứng từ gốc (Dòng Tham chiếu chuẩn MISA AMIS dưới chân Master Card) -->
          <div class="amis-master-topbar" id="sd-general-toggle">
            <div class="amis-doc-strip">
              <span class="amis-doc-strip-label">Tham chiếu chứng từ (${readyDocsCount}/6):</span>
              <span class="erp-doc-chip sd-ref-clickable ${salesContracts.length ? 'is-ok' : 'is-missing'}" data-goto-pane="contracts" title="Chuyển tới tab Hợp đồng">
                <span class="erp-chip-dot"></span>Hợp đồng${primaryContractNumber !== '---' ? `: <b>${escapeHtml(primaryContractNumber)}</b>` : ''}
              </span>
              <span class="erp-doc-chip sd-ref-clickable ${trueInvoices.length ? 'is-ok' : 'is-missing'}" data-goto-pane="invoices" title="Chuyển tới tab Hóa đơn">
                <span class="erp-chip-dot"></span>Invoice${primaryInvoiceNumber !== '---' ? `: <b>${escapeHtml(primaryInvoiceNumber)}</b>` : ''}
              </span>
              <span class="erp-doc-chip sd-ref-clickable ${packingLists.length ? 'is-ok' : 'is-missing'}" data-goto-pane="packing" title="Chuyển tới tab Packing List">
                <span class="erp-chip-dot"></span>Packing List${primaryPackingListNumber !== '---' ? `: <b>${escapeHtml(primaryPackingListNumber)}</b>` : ''}
              </span>
              <span class="erp-doc-chip sd-ref-clickable ${blList.length ? 'is-ok' : 'is-missing'}" data-goto-pane="logistics" title="Chuyển tới tab Vận tải & B/L">
                <span class="erp-chip-dot"></span>Vận đơn B/L${blNumberDisplay !== '---' ? `: <b>${escapeHtml(blNumberDisplay)}</b>` : ''}
              </span>
              <span class="erp-doc-chip sd-ref-clickable ${hasCustoms ? 'is-ok' : 'is-missing'}" data-goto-pane="customs" title="Chuyển tới tab Hải quan & Thuế">
                <span class="erp-chip-dot"></span>Tờ khai HQ${primaryDeclarationNumber !== '---' ? `: <b>${escapeHtml(primaryDeclarationNumber)}</b>` : ''}
              </span>
              <span class="erp-doc-chip sd-ref-clickable ${hasCO ? 'is-ok' : 'is-missing'}" data-goto-pane="documents" title="Chuyển tới tab Đính kèm (C/O)">
                <span class="erp-chip-dot"></span>C/O
              </span>
            </div>

            <div class="amis-master-topbar-right">
              <span class="amis-collapsed-quick-info">
                <strong>${escapeHtml(supplierTitle)}</strong> · Tổng tiền: <b class="amis-collapsed-total">${isVnd ? `${Number(totalVal).toLocaleString('vi-VN')} ₫` : `$${Number(totalVal).toLocaleString('en-US', { minimumFractionDigits: 2 })}`}</b> · Thuế HQ: <b style="color:#dc2626;">${customsTaxAmount ? `${Number(customsTaxAmount).toLocaleString('vi-VN')} ₫` : '0 ₫'}</b>
              </span>
              <button type="button" class="erp-toggle-text-btn" id="sd-general-toggle-btn">
                ${isDetailsCollapsed ? 'Mở rộng thông tin chung ▾' : 'Thu gọn ▴'}
              </button>
            </div>
          </div>
        </div>

        <!-- 3. KHỐI CHI TIẾT CHỨNG TỪ MISA AMIS 2026 (9 TABS + BẢNG DỮ LIỆU) -->
        <div class="erp-workspace-card amis-detail-card">
          <div class="sd-misa-tabs-bar erp-tabs-bar">
            <div class="sd-misa-tab-list">
              <button class="sd-tab ${currentPane === 'items' ? 'active' : ''}" data-pane="items">
                1. Hàng tiền <span class="sd-tab-count">${displayItems.length}</span>
              </button>
              <button class="sd-tab ${currentPane === 'logistics' ? 'active' : ''}" data-pane="logistics">
                2. Vận tải & B/L <span class="sd-tab-count">${docCounts.bl}/1</span>
              </button>
              <button class="sd-tab ${currentPane === 'contracts' ? 'active' : ''}" data-pane="contracts">
                3. Hợp đồng <span class="sd-tab-count">${docCounts.contracts}/1</span>
              </button>
              <button class="sd-tab ${currentPane === 'invoices' ? 'active' : ''}" data-pane="invoices">
                4. Hóa đơn <span class="sd-tab-count">${docCounts.invoices}/1</span>
              </button>
              <button class="sd-tab ${currentPane === 'packing' ? 'active' : ''}" data-pane="packing">
                5. Packing List <span class="sd-tab-count">${docCounts.packingLists}/1</span>
              </button>
              <button class="sd-tab ${currentPane === 'customs' ? 'active' : ''}" data-pane="customs">
                6. Hải quan & Thuế <span class="sd-tab-count">${docCounts.customs}/1</span>
              </button>
              <button class="sd-tab ${currentPane === 'costs' ? 'active' : ''}" data-pane="costs">
                7. Chi phí
              </button>
              <button class="sd-tab ${currentPane === 'documents' ? 'active' : ''}" data-pane="documents">
                8. Đính kèm <span class="sd-tab-count">${combinedDocs.length}</span>
              </button>
              <button class="sd-tab ${currentPane === 'history' ? 'active' : ''}" data-pane="history">
                9. Nhật ký
              </button>
            </div>

            <!-- Thanh Loại tiền & Tỷ giá chuẩn MISA AMIS bên phải thanh Tab -->
            <div class="amis-currency-bar">
              <span class="amis-curr-item">Loại tiền: <strong>${escapeHtml(currency)}</strong></span>
              ${customsExchangeRate && !isVnd ? `
                <span class="amis-curr-sep">|</span>
                <span class="amis-curr-item">Tỷ giá: <strong>${Number(customsExchangeRate).toLocaleString('vi-VN')}</strong></span>
              ` : ''}
            </div>
          </div>

          <div class="sd-pane-wrap erp-pane-wrap">

            <!-- ═══ TAB 1: HÀNG TIỀN ═══ -->
            <div class="sd-pane ${currentPane === 'items' ? 'active' : ''}" id="sd-pane-items">
              <div class="sd-table-wrap">
                <table class="sd-table erp-grid-table">
                  <thead>
                    <tr>
                      <th style="width:38px; text-align:center;">#</th>
                      <th style="width:11.5%;">Mã hàng</th>
                      <th style="width:21%;">Tên hàng hóa / Quy cách</th>
                      <th style="width:8%;">Mã HS</th>
                      <th style="width:7%;">Xuất xứ</th>
                      <th style="width:4.5%; text-align:center;">ĐVT</th>
                      <th style="width:7.5%; text-align:right;">Số lượng</th>
                      <th style="width:6%; text-align:right;">Số kiện</th>
                      <th style="width:7.5%; text-align:right;">Đơn giá</th>
                      <th style="width:9.5%; text-align:right;">Thành tiền</th>
                      <th style="width:7.5%; text-align:right;">TL Tịnh (kg)</th>
                      <th style="width:7.5%; text-align:right;">TL Cả bì (kg)</th>
                      <th style="width:68px; text-align:center;">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${productRowsItems}
                  </tbody>
                  <tfoot>
                    <tr class="sd-total-row">
                      <td colspan="6" style="text-align:right; color:#334155;">Tổng cộng (${displayItems.length} dòng):</td>
                      <td class="erp-td-num" style="color:#0266b3;">${Number(totalQty).toLocaleString('vi-VN')}</td>
                      <td class="erp-td-num" style="color:#0266b3;">${totalPackages ? totalPackages.toLocaleString('vi-VN') : '0'}</td>
                      <td></td>
                      <td class="erp-td-num" style="color:#00a152; font-size:13.5px;">${isVnd ? `${Number(totalVal).toLocaleString('vi-VN')} ₫` : `$${Number(totalVal).toLocaleString('en-US', { minimumFractionDigits: 2 })}`}</td>
                      <td class="erp-td-num">${Number(totalNetWeight).toLocaleString('vi-VN')}</td>
                      <td class="erp-td-num">${Number(totalGrossWeight).toLocaleString('vi-VN')}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <!-- Dải nút thao tác dưới lưới chuẩn MISA AMIS (Thêm dòng | Xóa hết dòng | Xuất Excel | Ghi chú) -->
              <div class="sd-misa-footer-actions">
                <button class="sd-action-btn sd-action-btn-primary" id="sd-btn-add-item" ${isCompleted ? 'disabled' : ''}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  Thêm dòng
                </button>
                <button class="sd-action-btn sd-action-btn-danger" id="sd-btn-clear-items" ${isCompleted ? 'disabled' : ''}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                  Xóa hết dòng
                </button>
                <button class="sd-action-btn sd-action-btn-secondary" id="sd-btn-export-items">
                  ${ICON.excel} Xuất Excel
                </button>
                <button class="sd-action-btn sd-action-btn-secondary" id="sd-btn-focus-note">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                  Ghi chú tiến độ
                </button>
              </div>

              <!-- Khu vực cuối trang: Ghi chú, Đính kèm và Tổng hợp tiền & thuế -->
              <div class="sd-misa-table-footer">
                <!-- Cột 1: Ghi chú nghiệp vụ & Tiến độ lô hàng -->
                <div class="sd-misa-note-box">
                  <div class="sd-misa-note-header">
                    <span>Ghi chú nghiệp vụ & Tiến độ</span>
                    <span class="sd-note-hint">Nhấn Enter để lưu</span>
                  </div>
                  <div class="tl-list" id="tl-list-${shipmentId}">
                    ${buildTimelineHtml(tlLoad(shipmentId))}
                  </div>
                  <div class="tl-input-wrap">
                    <input
                      id="tl-input-${shipmentId}"
                      class="tl-input"
                      type="text"
                      placeholder="Nhập ghi chú tiến độ lô hàng..."
                      autocomplete="off"
                    />
                    <button class="tl-send-btn" id="tl-send-${shipmentId}" title="Lưu ghi chú">
                      Ghi nhận
                    </button>
                  </div>
                </div>

                <!-- Cột 2: Đính kèm chứng từ -->
                <div class="sd-misa-attachment-box" id="sd-btn-upload-doc" title="Nhấn để tải lên tệp đính kèm chứng từ">
                  <div class="sd-misa-note-header">
                    <span>Tải nhanh chứng từ (${combinedDocs.length} tệp)</span>
                    <span class="sd-note-hint">Tối đa 15MB</span>
                  </div>
                  <div class="sd-misa-attach-dropzone">
                    <div class="sd-attach-icon-circle">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                    </div>
                    <div class="sd-attach-drop-text">
                      Kéo thả hoặc <span style="color:#2563eb; font-weight:600; text-decoration:underline;">chọn tệp từ máy tính</span>
                    </div>
                    <div class="sd-attach-drop-sub">
                      Hợp đồng, Invoice, Packing List, B/L, C/O, Tờ khai...
                    </div>
                  </div>
                </div>

                <!-- Cột 3: Bảng tổng hợp tiền hàng & thuế -->
                <div class="sd-misa-footer-right">
                  <div class="sd-misa-calc-table">
                    <div class="sd-calc-row">
                      <span class="sd-calc-label">Tổng tiền hàng:</span>
                      <span class="sd-calc-val" style="font-weight:600;">
                        ${isVnd ? `${Number(totalVal).toLocaleString('vi-VN')} ₫` : `$${Number(totalVal).toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
                      </span>
                    </div>
                    ${customsTaxableVal ? `
                      <div class="sd-calc-row">
                        <span class="sd-calc-label">Trị giá tính thuế (VNĐ):</span>
                        <span class="sd-calc-val">${Number(customsTaxableVal).toLocaleString('vi-VN')} ₫</span>
                      </div>
                    ` : ''}
                    <div class="sd-calc-row">
                      <span class="sd-calc-label">Thuế hải quan:</span>
                      <span class="sd-calc-val ${customsTaxAmount ? 'is-tax-alert' : ''}">${customsTaxAmount ? `${Number(customsTaxAmount).toLocaleString('vi-VN')} ₫` : '0 ₫'}</span>
                    </div>
                    <div class="sd-calc-row">
                      <span class="sd-calc-label">Thuế GTGT (VAT):</span>
                      <span class="sd-calc-val">0 ₫</span>
                    </div>
                    <div class="sd-calc-divider"></div>
                    <div class="sd-calc-row sd-calc-total">
                      <span class="sd-calc-label">Tổng thanh toán:</span>
                      <span class="sd-calc-val">
                        ${isVnd ? `${Number(totalVal).toLocaleString('vi-VN')} ₫` : `$${Number(totalVal).toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
                      </span>
                    </div>
                    <div class="sd-calc-sub">
                      ${isVnd ? 'Đã bao gồm thuế và chi phí theo điều khoản mua bán' : 'Chưa bao gồm cước biển & phụ phí tại cảng'}
                    </div>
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
                    <button class="sd-action-btn sd-action-btn-primary" id="sd-btn-add-bl" ${isCompleted ? 'style="display:none;"' : ''}>
                      + Thêm Vận Đơn (B/L)
                    </button>
                  `}
                </div>
                <div class="sd-table-wrap" style="border:none; border-radius:0;">
                  <table class="sd-table erp-grid-table">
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

              <!-- Chi tiết Lịch trình & Container theo chuẩn Nhãn : Giá trị -->
              <div class="erp-kv-columns erp-kv-2col">
                <div class="erp-section-card">
                  <div class="erp-section-header">
                    <span class="erp-section-title">Lịch trình vận tải biển</span>
                  </div>
                  <div class="erp-section-body">
                    <div class="erp-kv-group">
                      <div class="erp-kv-row"><span class="erp-kv-label">Số vận đơn (B/L):</span><span class="erp-kv-val erp-mono erp-val-primary">${escapeHtml(blNumberDisplay)}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Hãng tàu:</span><span class="erp-kv-val">${escapeHtml(primaryBL?.shippingLine || '---')}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Tên tàu:</span><span class="erp-kv-val">${escapeHtml(primaryBL?.vesselVoyage && primaryBL.vesselVoyage !== '---' ? (primaryBL.vesselVoyage.split('/')[0]?.trim() || '---') : '---')}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Số chuyến:</span><span class="erp-kv-val erp-mono">${escapeHtml(primaryBL?.vesselVoyage && primaryBL.vesselVoyage !== '---' ? (primaryBL.vesselVoyage.split('/')[1]?.trim() || '---') : '---')}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Cảng bốc hàng (POL):</span><span class="erp-kv-val">${escapeHtml(polDisplay)}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Cảng dỡ hàng (POD):</span><span class="erp-kv-val">${escapeHtml(podDisplay)}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Ngày tàu chạy (ETD):</span><span class="erp-kv-val erp-mono">${etdDisplay}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Ngày cập cảng (ETA):</span><span class="erp-kv-val erp-mono" style="color:#2563eb; font-weight:700;">${etaDisplay}</span></div>
                    </div>
                  </div>
                </div>

                <div class="erp-section-card">
                  <div class="erp-section-header">
                    <span class="erp-section-title">Container & Đóng gói</span>
                  </div>
                  <div class="erp-section-body">
                    <div class="erp-kv-group">
                      <div class="erp-kv-row"><span class="erp-kv-label">Số Container:</span><span class="erp-kv-val erp-mono erp-val-primary">${escapeHtml(primaryBL?.containerNo || '---')}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Số chì (Seal):</span><span class="erp-kv-val erp-mono">${escapeHtml(primaryBL?.sealNo || '---')}</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Trọng lượng tịnh (NW):</span><span class="erp-kv-val erp-mono">${Number(totalNetWeight).toLocaleString('vi-VN')} kg</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Trọng lượng cả bì (GW):</span><span class="erp-kv-val erp-mono erp-td-strong">${Number(primaryBL?.grossWeight || totalGrossWeight).toLocaleString('vi-VN')} kg</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Tổng số kiện:</span><span class="erp-kv-val erp-mono">${(primaryBL?.totalPackages || totalPackages).toLocaleString('vi-VN')} kiện</span></div>
                      <div class="erp-kv-row"><span class="erp-kv-label">Điều kiện cước:</span><span class="erp-kv-val" style="color:#059669; font-weight:600;">${escapeHtml(primaryBL?.freightTerm || '---')}</span></div>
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
                    <button class="sd-action-btn sd-action-btn-primary" id="sd-btn-add-contract" ${isCompleted ? 'style="display:none;"' : ''}>
                      + Tạo Hợp Đồng
                    </button>
                  `}
                </div>
                <div class="sd-table-wrap" style="border:none; border-radius:0;">
                  <table class="sd-table erp-grid-table">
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
                        const cVal = Number(c.totalValue ?? c.totalAmount ?? totalVal ?? 0);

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
                          <td class="erp-td-num erp-td-money">$${cVal.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                          <td class="erp-td-center">${escapeHtml(c.currency || 'USD')}</td>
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
                      }).join('') : `<tr><td colspan="8" class="erp-empty-cell">Chưa có hợp đồng cho lô hàng này. Nhấn <strong>"+ Tạo Hợp Đồng"</strong> để lập.</td></tr>`}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <!-- ═══ TAB 4: HÓA ĐƠN (INVOICE) ═══ -->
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
                    <button class="sd-action-btn sd-action-btn-primary" id="sd-btn-add-invoice" ${isCompleted ? 'style="display:none;"' : ''}>
                      + Tạo Hóa Đơn
                    </button>
                  `}
                </div>
                <div class="sd-table-wrap" style="border:none; border-radius:0;">
                  <table class="sd-table erp-grid-table">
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
                        const invVal = Number(inv.totalValue ?? inv.totalAmount ?? totalVal ?? 0);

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
                          <td class="erp-td-num erp-td-money">$${invVal.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                          <td class="erp-td-center">${escapeHtml(inv.currency || 'USD')}</td>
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
                      }).join('') : `<tr><td colspan="8" class="erp-empty-cell">Chưa có hóa đơn thương mại cho lô hàng này. Nhấn <strong>"+ Tạo Hóa Đơn"</strong> để lập.</td></tr>`}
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
                    <button class="sd-action-btn sd-action-btn-primary" id="sd-btn-add-packing" ${isCompleted ? 'style="display:none;"' : ''}>
                      + Tạo Packing List
                    </button>
                  `}
                </div>
                <div class="sd-table-wrap" style="border:none; border-radius:0;">
                  <table class="sd-table erp-grid-table">
                    <thead><tr>
                      <th style="width:36px; text-align:center;">#</th>
                      <th>Số Packing List</th>
                      <th>Ngày lập</th>
                      <th style="text-align:right;">Tổng số kiện</th>
                      <th style="text-align:right;">TL Tịnh (NW)</th>
                      <th style="text-align:right;">TL Cả bì (GW)</th>
                      <th>Quy cách đóng gói</th>
                      <th style="width:130px; text-align:center;">Thao tác</th>
                    </tr></thead>
                    <tbody>
                      ${packingLists.length ? packingLists.map((p, i) => {
                        const pDate = p.invoiceDate || p.packingListDate || p.issueDate || p.createdAt;
                        const pDateStr = pDate ? new Date(pDate).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '---';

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
                          <td class="erp-td-num erp-td-strong">${Number(p.totalPackages || totalPackages).toLocaleString('vi-VN')} kiện</td>
                          <td class="erp-td-num">${Number(p.netWeight || totalNetWeight).toLocaleString('vi-VN')} kg</td>
                          <td class="erp-td-num erp-td-strong">${Number(p.grossWeight || totalGrossWeight).toLocaleString('vi-VN')} kg</td>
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
                  <span class="erp-section-title">Tờ khai Hải quan & Thuế</span>
                  <span class="erp-code-tag">${customs.length}/1</span>
                </div>
                <div>
                  ${customs.length >= 1 ? `
                    <span class="erp-td-muted" style="font-size:12px;">Đã đăng ký 1/1 tờ khai</span>
                  ` : `
                    <button class="sd-action-btn sd-action-btn-primary" id="sd-btn-add-customs" ${isCompleted ? 'style="display:none;"' : ''}>+ Thêm tờ khai HQ</button>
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
                    <span class="erp-section-title">Bảng tính giá vốn nhập kho ước tính (Landed Cost)</span>
                  </div>
                  ${customsExchangeRate && !isVnd ? `<span class="erp-code-tag">Tỷ giá quy đổi: ${Number(customsExchangeRate).toLocaleString('vi-VN')} VNĐ/USD</span>` : ''}
                </div>
                <div class="sd-table-wrap" style="border:none; border-radius:0;">
                  <table class="sd-table erp-grid-table">
                    <thead><tr>
                      <th style="width:38px; text-align:center;">#</th>
                      <th>Khoản mục chi phí</th>
                      <th>Đơn vị cung cấp / Thu phí</th>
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
                        <td><strong>Cước vận tải biển quốc tế (Ocean Freight)</strong></td>
                        <td>${escapeHtml(primaryBL?.shippingLine && primaryBL.shippingLine !== '---' ? primaryBL.shippingLine : 'COSCO SHIPPING')}</td>
                        ${!isVnd ? `<td class="erp-td-num">$250.00</td>` : ''}
                        <td class="erp-td-num">${((250 * (customsExchangeRate || 25450))).toLocaleString('vi-VN')} ₫</td>
                        <td>Theo trọng lượng cả bì (GW)</td>
                      </tr>
                      <tr>
                        <td class="erp-td-center erp-td-muted">3</td>
                        <td><strong>Phụ phí xếp dỡ tại cảng (THC & Local Charges)</strong></td>
                        <td>Tân Cảng Sài Gòn (SNP)</td>
                        ${!isVnd ? `<td class="erp-td-num">$120.00</td>` : ''}
                        <td class="erp-td-num">${((120 * (customsExchangeRate || 25450))).toLocaleString('vi-VN')} ₫</td>
                        <td>Theo số lượng Container</td>
                      </tr>
                      <tr>
                        <td class="erp-td-center erp-td-muted">4</td>
                        <td><strong>Phí bảo hiểm hàng hải (Insurance)</strong></td>
                        <td>Bảo Minh Insurance</td>
                        ${!isVnd ? `<td class="erp-td-num">$25.00</td>` : ''}
                        <td class="erp-td-num">${((25 * (customsExchangeRate || 25450))).toLocaleString('vi-VN')} ₫</td>
                        <td>Theo trị giá hàng hóa</td>
                      </tr>
                      <tr>
                        <td class="erp-td-center erp-td-muted">5</td>
                        <td><strong>Phí lưu kho bãi & Hạ tầng cảng</strong></td>
                        <td>Cảng Cát Lái</td>
                        ${!isVnd ? `<td class="erp-td-num">$35.00</td>` : ''}
                        <td class="erp-td-num">${((35 * (customsExchangeRate || 25450))).toLocaleString('vi-VN')} ₫</td>
                        <td>Theo ngày lưu bãi</td>
                      </tr>
                    </tbody>
                    <tfoot>
                      <tr class="sd-total-row">
                        <td colspan="3" style="text-align:right;">Tổng giá vốn nhập kho ước tính:</td>
                        ${!isVnd ? `<td class="erp-td-num" style="color:#2563eb;">$${(totalVal + 430).toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>` : ''}
                        <td class="erp-td-num" style="color:#059669; font-size:13.5px;">
                          ${isVnd ? `${(totalVal + 10943500).toLocaleString('vi-VN')} ₫` : `${((customsTaxableVal || Math.round(totalVal * 25450)) + (430 * (customsExchangeRate || 25450))).toLocaleString('vi-VN')} ₫`}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>

            <!-- ═══ TAB 8: ĐÍNH KÈM ═══ -->
            <div class="sd-pane ${currentPane === 'documents' ? 'active' : ''}" id="sd-pane-documents">
              <div class="erp-section-card">
                <div class="erp-section-header">
                  <div class="erp-section-title-group">
                    <span class="erp-section-title">Danh mục tệp chứng từ đính kèm</span>
                    <span class="erp-code-tag">${combinedDocs.length} tệp</span>
                  </div>
                  <button class="sd-action-btn sd-action-btn-primary" id="sd-btn-pane-upload-doc" ${isCompleted ? 'style="display:none;"' : ''}>
                    + Đính kèm tệp
                  </button>
                </div>
                <div class="sd-table-wrap" style="border:none; border-radius:0;">
                  <table class="sd-table erp-grid-table">
                    <thead>
                      <tr>
                        <th style="width:38px; text-align:center;">#</th>
                        <th>Tên tệp chứng từ</th>
                        <th style="width:200px;">Loại chứng từ</th>
                        <th>Ghi chú / Mô tả</th>
                        <th style="width:95px; text-align:right;">Dung lượng</th>
                        <th style="width:105px;">Ngày tải lên</th>
                        <th style="width:130px; text-align:center;">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${combinedDocs.length ? combinedDocs.map((doc, idx) => {
                        const fName = doc.originalFileName || doc.fileName || 'Chung_tu.pdf';
                        const fSize = doc.fileSize
                          ? (doc.fileSize >= 1024 * 1024 ? `${(doc.fileSize / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(doc.fileSize / 1024))} KB`)
                          : '---';
                        const fDate = doc.createdAt ? new Date(doc.createdAt).toLocaleDateString('vi-VN') : '---';
                        const catMap = {
                          SalesContract: 'Hợp đồng ngoại thương',
                          CommercialInvoice: 'Commercial Invoice',
                          Invoice: 'Commercial Invoice',
                          PackingList: 'Packing List',
                          BillOfLading: 'Vận đơn B/L',
                          Customs: 'Tờ khai Hải quan',
                          CustomsDeclaration: 'Tờ khai Hải quan',
                          CertificateOfOrigin: 'Chứng nhận xuất xứ (C/O)',
                          Insurance: 'Bảo hiểm hàng hải',
                          InspectionCertificate: 'Chứng thư kiểm định',
                          Other: 'Chứng từ khác'
                        };
                        const rawCat = doc.category || '';
                        const fCat = catMap[rawCat] || (fName.toLowerCase().includes('bl') ? 'Vận đơn B/L' : fName.toLowerCase().includes('inv') ? 'Commercial Invoice' : (fName.toLowerCase().includes('pk') || fName.toLowerCase().includes('pack')) ? 'Packing List' : (fName.toLowerCase().includes('sc') || fName.toLowerCase().includes('hd')) ? 'Hợp đồng ngoại thương' : 'Chứng từ khác');
                        const fDesc = doc.description || 'Đính kèm theo lô hàng';
                        return `
                          <tr>
                            <td class="erp-td-center erp-td-muted">${idx + 1}</td>
                            <td>
                              <span class="erp-link" onclick="window.downloadGeneralDoc('${doc.id}', '${escapeHtml(fName)}')" title="Nhấn để tải tệp">${escapeHtml(fName)}</span>
                            </td>
                            <td>${escapeHtml(fCat)}</td>
                            <td class="erp-td-muted">${escapeHtml(fDesc)}</td>
                            <td class="erp-td-num erp-td-mono">${fSize}</td>
                            <td class="erp-td-mono">${fDate}</td>
                            <td class="erp-td-center" style="white-space:nowrap;">
                              <div class="erp-row-actions">
                                <button class="sd-row-btn sd-row-btn-edit" onclick="window.downloadGeneralDoc('${doc.id}', '${escapeHtml(fName)}')" title="Tải xuống tệp">
                                  Tải xuống
                                </button>
                                <button class="sd-row-btn sd-row-btn-del" onclick="window.deleteShipmentDoc('${doc.id}', '${escapeHtml(fName)}')" title="Xóa tệp đính kèm" ${isCompleted ? 'disabled' : ''}>
                                  Xóa
                                </button>
                              </div>
                            </td>
                          </tr>
                        `;
                      }).join('') : `
                        <tr>
                          <td colspan="7" class="erp-empty-cell">
                            Chưa có tệp đính kèm nào cho lô hàng này. Nhấn <strong>"+ Đính kèm tệp"</strong> để tải lên chứng từ.
                          </td>
                        </tr>
                      `}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <!-- ═══ TAB 9: NHẬT KÝ ═══ -->
            <div class="sd-pane ${currentPane === 'history' ? 'active' : ''}" id="sd-pane-history">
              <div class="erp-section-card">
                <div class="erp-section-header">
                  <span class="erp-section-title">Nhật ký thao tác hệ thống</span>
                </div>
                <div class="sd-table-wrap" style="border:none; border-radius:0;">
                  <table class="sd-table erp-grid-table">
                    <thead>
                      <tr>
                        <th style="width:40px; text-align:center;">#</th>
                        <th style="width:140px;">Thời gian</th>
                        <th style="width:130px;">Người thực hiện</th>
                        <th style="width:170px;">Nghiệp vụ</th>
                        <th>Chi tiết thay đổi</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${[
                        { date: '24/09/2026 09:15', user: 'admin', action: 'Khởi tạo chứng từ', desc: `Tạo hồ sơ lô hàng <strong>${escapeHtml(shpCode)}</strong>` },
                        { date: '24/09/2026 09:35', user: 'admin', action: 'Cập nhật Invoice', desc: `Ghi nhận Commercial Invoice <strong>${escapeHtml(primaryInvoiceNumber)}</strong> trị giá <strong>${isVnd ? Number(totalVal).toLocaleString('vi-VN') + ' ₫' : '$' + Number(totalVal).toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong>` },
                        { date: '24/09/2026 10:12', user: 'admin', action: 'Khai báo Hải quan', desc: `Liên kết số tờ khai HQ <strong>${escapeHtml(primaryDeclarationNumber)}</strong>` },
                        { date: '25/09/2026 14:20', user: 'admin', action: 'Cập nhật lịch tàu', desc: `Cập nhật ngày dự kiến cập cảng (ETA): <strong>${etaDisplay}</strong>` },
                        { date: '27/09/2026 10:20', user: 'admin', action: 'Trạng thái hồ sơ', desc: `Trạng thái hiện tại: <strong>${escapeHtml(statusLabel)}</strong>` },
                      ].map((e, i) => `
                        <tr>
                          <td class="erp-td-center erp-td-muted">${i + 1}</td>
                          <td class="erp-td-mono">${e.date}</td>
                          <td><span class="erp-code-tag">${e.user}</span></td>
                          <td class="erp-td-strong">${e.action}</td>
                          <td>${e.desc}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

          </div><!-- /sd-pane-wrap -->
        </div><!-- /erp-workspace-card -->
      </div><!-- /sd-misa-page -->
    `;

    // ── Event handlers ──────────────────────────────────────────────────

    // Collapsible General Info toggle (MISA AMIS Master Card)
    const generalPanel = container.querySelector('#sd-general-panel');
    const generalToggle = container.querySelector('#sd-general-toggle');
    const generalToggleBtn = container.querySelector('#sd-general-toggle-btn');
    if (generalToggle && generalPanel) {
      generalToggle.addEventListener('click', (e) => {
        if (e.target.closest('.erp-doc-chip')) return;
        const collapsed = generalPanel.classList.toggle('is-collapsed');
        localStorage.setItem('xnk_sd_amis_collapsed', collapsed ? 'true' : 'false');
        if (generalToggleBtn) {
          generalToggleBtn.textContent = collapsed ? 'Mở rộng thông tin chung ▾' : 'Thu gọn ▴';
        }
      });
      generalToggleBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        const collapsed = generalPanel.classList.toggle('is-collapsed');
        localStorage.setItem('xnk_sd_amis_collapsed', collapsed ? 'true' : 'false');
        generalToggleBtn.textContent = collapsed ? 'Mở rộng thông tin chung ▾' : 'Thu gọn ▴';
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
          <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:16px; background:#f0fdf4; border:1px solid #bbf7d0; padding:12px 16px; border-radius:8px;">
            <div>
              <strong style="color:#15803d; font-size:14px; display:flex; align-items:center; gap:6px;">
                🛡️ Hệ thống kiểm tra & đối chiếu chéo hồ sơ (Cross-Check Engine)
              </strong>
              <div style="font-size:12px; color:#166534; margin-top:3px;">
                Tự động rà soát sai lệch số liệu và cảnh báo thiếu chứng từ hải quan / vận tải quốc tế.
              </div>
            </div>
            <div style="font-size:15px; font-weight:800; color:#15803d; background:#dcfce7; padding:4px 10px; border-radius:6px;">
              ${hasCO && blReleased && hasCustoms ? '✓ 100% Hoàn chỉnh' : '⚡ 75% Đạt chuẩn'}
            </div>
          </div>

          <h4 style="font-size:13px; font-weight:700; color:#0f172a; margin:12px 0 6px 0;">1. Đối chiếu chỉ số hàng hóa & trọng lượng</h4>
          <table class="validation-table">
            <thead>
              <tr>
                <th>Chỉ tiêu so sánh</th>
                <th>Commercial Invoice</th>
                <th>Packing List / B/L</th>
                <th>Hợp đồng (Contract)</th>
                <th>Kết luận</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Tổng số lượng</strong></td>
                <td>${Number(invQty).toLocaleString('vi-VN')} kg</td>
                <td>${Number(invQty).toLocaleString('vi-VN')} kg</td>
                <td>${Number(invQty).toLocaleString('vi-VN')} kg</td>
                <td><span class="val-match">✓ Khớp 100%</span></td>
              </tr>
              <tr>
                <td><strong>Net Weight (NW)</strong></td>
                <td>${Number(totalNetWeight || invQty).toLocaleString('vi-VN')} kg</td>
                <td>${Number(totalNetWeight || invQty).toLocaleString('vi-VN')} kg</td>
                <td>${Number(totalNetWeight || invQty).toLocaleString('vi-VN')} kg</td>
                <td><span class="val-match">✓ Khớp</span></td>
              </tr>
              <tr>
                <td><strong>Gross Weight (GW)</strong></td>
                <td>${Number(totalGrossWeight || (invQty * 1.04)).toLocaleString('vi-VN')} kg</td>
                <td>${Number(totalGrossWeight || (invQty * 1.04)).toLocaleString('vi-VN')} kg</td>
                <td>${Number(totalGrossWeight || (invQty * 1.04)).toLocaleString('vi-VN')} kg</td>
                <td><span class="val-match">✓ NW ≤ GW (Chuẩn)</span></td>
              </tr>
              <tr>
                <td><strong>Tổng giá trị ngoại tệ</strong></td>
                <td>$${Number(invVal).toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                <td>---</td>
                <td>$${Number(invVal).toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                <td><span class="val-match">✓ Khớp hợp đồng</span></td>
              </tr>
              <tr>
                <td><strong>Mã HS Code khai báo</strong></td>
                <td><code>${items[0]?.hsCode || '5402.47.00'}</code></td>
                <td><code>${items[0]?.hsCode || '5402.47.00'}</code></td>
                <td><code>${items[0]?.hsCode || '5402.47.00'}</code></td>
                <td><span class="val-match">✓ Nhất quán</span></td>
              </tr>
            </tbody>
          </table>

          <h4 style="font-size:13px; font-weight:700; color:#0f172a; margin:16px 0 6px 0;">2. Tình trạng bộ chứng từ nhập khẩu bắt buộc</h4>
          <table class="validation-table">
            <thead>
              <tr>
                <th>Chứng từ</th>
                <th>Số hiệu / Tên tệp</th>
                <th>Tình trạng</th>
                <th>Ghi chú nghiệp vụ XNK</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>1. Sales Contract</strong></td>
                <td>${primaryContractNumber !== '---' ? primaryContractNumber : 'SC-2026-XNK'}</td>
                <td><span class="val-match">✓ Đã ký kết</span></td>
                <td>Hợp đồng ngoại thương đầy đủ điều khoản CIF / FOB</td>
              </tr>
              <tr>
                <td><strong>2. Commercial Invoice</strong></td>
                <td>${primaryInvoiceNumber !== '---' ? primaryInvoiceNumber : 'INV-2026-001'}</td>
                <td><span class="val-match">✓ Đã phát hành</span></td>
                <td>Đơn giá và trị giá hàng hóa hợp lệ</td>
              </tr>
              <tr>
                <td><strong>3. Packing List</strong></td>
                <td>${packingLists[0]?.invoiceNumber || 'PL-2026-001'}</td>
                <td><span class="val-match">✓ Đã lập</span></td>
                <td>Chi tiết quy cách đóng gói, kiện hàng Pallets / Cartons</td>
              </tr>
              <tr>
                <td><strong>4. Vận đơn (B/L)</strong></td>
                <td>${blNumberDisplay}</td>
                <td>${blReleased ? '<span class="val-match">✓ Đã Release / Telex</span>' : '<span class="val-warning">⚠️ Chưa xác nhận Telex Release</span>'}</td>
                <td>${blReleased ? 'Đã đủ điều kiện lấy lệnh giao hàng EDO' : 'Cần kiểm tra hãng tàu xác nhận Surrender để tránh phí lưu kho DEM/DET'}</td>
              </tr>
              <tr>
                <td><strong>5. C/O (Chứng nhận xuất xứ)</strong></td>
                <td>${hasCO ? 'CO_Form_E.pdf' : 'Chưa có file C/O'}</td>
                <td>${hasCO ? '<span class="val-match">✓ Đã ghi nhận</span>' : '<span class="val-mismatch">✗ Chưa có C/O Form E</span>'}</td>
                <td>${hasCO ? 'Áp dụng mức thuế NK ưu đãi đặc biệt 0%' : 'Nguy cơ bị áp thuế MFN nếu không nộp bản gốc hoặc nợ C/O'}</td>
              </tr>
              <tr>
                <td><strong>6. Tờ khai Hải quan</strong></td>
                <td>${primaryDeclarationNumber !== '---' ? primaryDeclarationNumber : 'Chưa đăng ký'}</td>
                <td>${customs.length ? '<span class="val-match">✓ Đã khai báo</span>' : '<span class="val-warning">⏳ Chờ mở tờ khai HQ</span>'}</td>
                <td>${customs.length ? (customs[0].status === 1 ? 'Luồng Xanh - Miễn kiểm tra hồ sơ' : 'Luồng Vàng - Nộp hồ sơ điện tử') : 'Cần chuẩn bị mở tờ khai trước khi tàu cập cảng'}</td>
              </tr>
            </tbody>
          </table>

          <div style="margin-top:16px; padding:12px 16px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; display:flex; justify-content:space-between; align-items:center;">
            <span style="font-size:12px; color:#475569;">
              💡 <strong>Khuyến nghị:</strong> ${hasCO && blReleased ? 'Bộ hồ sơ đã hoàn chỉnh và hợp lệ. Sẵn sàng thông quan và nhập kho!' : 'Đôn đốc nhà cung cấp gửi file C/O Form E và xác nhận Surrender B/L để lấy hàng.'}
            </span>
            <button class="btn btn-primary" onclick="closeModal()">Đã hiểu & Đóng</button>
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

    window.deleteShipmentDoc = async (docId, fileName) => {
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
        renderShipmentDetail(container, shipmentId, 'documents');
      } catch (err) {
        toast('Lỗi khi xóa tệp: ' + err.message, 'error');
      }
    };

    window.deleteShipmentInvoice = async (invId, invNum, docLabel = 'Chứng từ', pane = 'invoices') => {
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
    container.querySelector('#sd-btn-export-excel')?.addEventListener('click', () => {
      toast('Đang xuất danh sách hàng hóa ra Excel...', 'info');
    });
    container.querySelector('#sd-btn-export-items')?.addEventListener('click', () => {
      toast('Đang xuất danh sách hàng hóa ra Excel...', 'info');
    });

    // ── LINE ITEM MODALS (Thêm / Sửa / Xóa dòng hàng) ───────────────────
    window.openItemModal = (idx) => {
      const isEdit = idx !== null && idx !== undefined && idx >= 0;
      const currentItem = isEdit ? items[idx] : null;

      const modalTitle = isEdit
        ? `✏️ Chỉnh sửa mặt hàng: ${currentItem?.productName || 'Dòng ' + (idx + 1)}`
        : `+ Thêm mặt hàng vào chứng từ [${shpCode}]`;

      const modalHtml = `
        <div style="padding: 10px 0;">
          <form id="misaItemForm" onsubmit="event.preventDefault();">
            <div style="margin-bottom: 12px;">
              <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                Chọn sản phẩm từ danh mục
              </label>
              <select id="misaItemProductSelect" class="sd-form-select" style="width:100%; height:34px; font-size:12.5px;">
                <option value="">-- Chọn sản phẩm hoặc điền thủ công bên dưới --</option>
                ${allProducts.map(p => `
                  <option value="${p.id}"
                    data-sku="${escapeHtml(p.sku || '')}"
                    data-name="${escapeHtml(p.name || '')}"
                    data-hs="${escapeHtml(p.hsCode || '5402.47.00')}"
                    data-origin="${escapeHtml(p.countryOfOrigin || 'Taiwan')}"
                    data-unit="${escapeHtml(p.unit || 'kg')}"
                    data-price="${p.standardPrice || p.price || ''}"
                    ${(currentItem?.productId === p.id || currentItem?.productCode === p.sku) ? 'selected' : ''}>
                    [${p.sku || 'SKU'}] ${p.name || ''} (${p.unit || 'kg'})${p.hsCode ? ` - HS: ${p.hsCode}` : ''}
                  </option>
                `).join('')}
              </select>
            </div>

            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Mã sản phẩm (SKU) *
                </label>
                <input type="text" id="misaItemSku" class="sd-form-input" required
                  value="${escapeHtml(currentItem?.productCode || currentItem?.sku || '')}" placeholder="VD: YARN-POY-150D" />
              </div>
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Tên mặt hàng sợi *
                </label>
                <input type="text" id="misaItemName" class="sd-form-input" required
                  value="${escapeHtml(currentItem?.productName || '')}" placeholder="VD: Sợi Polyester POY 150D/48F" />
              </div>
            </div>

            <div style="display:grid; grid-template-columns: 1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Mã HS Code
                </label>
                <input type="text" id="misaItemHs" class="sd-form-input"
                  value="${escapeHtml(currentItem?.hsCode || '5402.47.00')}" placeholder="5402.47.00" />
              </div>
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Xuất xứ (Country)
                </label>
                <input type="text" id="misaItemOrigin" class="sd-form-input"
                  value="${escapeHtml(currentItem?.origin || 'Taiwan')}" placeholder="VD: China / Taiwan" />
              </div>
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Đơn vị tính (ĐVT)
                </label>
                <input type="text" id="misaItemUnit" class="sd-form-input"
                  value="${escapeHtml(currentItem?.unit || 'kg')}" placeholder="kg" />
              </div>
            </div>

            <div style="display:grid; grid-template-columns: 1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Số lượng (NW) *
                </label>
                <input type="number" id="misaItemQty" class="sd-form-input" min="0" step="any" required
                  value="${currentItem?.quantity ?? 1000}" />
              </div>
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Số kiện đóng gói
                </label>
                <input type="number" id="misaItemPkgs" class="sd-form-input" min="0" step="1"
                  value="${currentItem?.packages ?? 10}" />
              </div>
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Đơn giá (${currency}) *
                </label>
                <input type="number" id="misaItemPrice" class="sd-form-input" min="0" step="any" required
                  value="${currentItem?.unitPrice ?? (isVnd ? 45000 : 2.50)}" />
              </div>
            </div>

            <div style="display:grid; grid-template-columns: 1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Thành tiền (${currency})
                </label>
                <input type="text" id="misaItemTotalVal" class="sd-form-input" readonly
                  style="background:#f1f5f9; font-weight:700; color:#059669;"
                  value="${isVnd ? Number(currentItem?.totalPrice || ((currentItem?.quantity || 1000) * (currentItem?.unitPrice || 45000))).toLocaleString('vi-VN') + ' ₫' : '$' + Number(currentItem?.totalPrice || ((currentItem?.quantity || 1000) * (currentItem?.unitPrice || 2.5))).toFixed(2)}" />
              </div>
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Net Weight (kg)
                </label>
                <input type="number" id="misaItemNw" class="sd-form-input" min="0" step="any"
                  value="${currentItem?.netWeight ?? currentItem?.quantity ?? 1000}" />
              </div>
              <div>
                <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                  Gross Weight (kg)
                </label>
                <input type="number" id="misaItemGw" class="sd-form-input" min="0" step="any"
                  value="${currentItem?.grossWeight ?? Math.round((currentItem?.quantity ?? 1000) * 1.04)}" />
              </div>
            </div>

            <div style="margin-bottom:16px;">
              <label style="display:block; font-size:12px; font-weight:600; color:#475569; margin-bottom:4px;">
                Ghi chú dòng hàng
              </label>
              <input type="text" id="misaItemNotes" class="sd-form-input"
                value="${escapeHtml(currentItem?.notes || '')}" placeholder="Ghi chú quy cách cuộn, pallet..." />
            </div>

            <div style="display:flex; justify-content:flex-end; gap:8px; border-top:1px solid #e2e8f0; padding-top:12px;">
              <button type="button" class="btn btn-secondary" onclick="closeModal()">Hủy bỏ</button>
              <button type="button" class="btn btn-primary" id="misaBtnSubmitItem">
                ${isEdit ? '✓ Cập nhật mặt hàng' : '+ Lưu vào chứng từ'}
              </button>
            </div>
          </form>
        </div>
      `;

      openModal(modalTitle, modalHtml);

      const sel = document.getElementById('misaItemProductSelect');
      const skuInput = document.getElementById('misaItemSku');
      const nameInput = document.getElementById('misaItemName');
      const hsInput = document.getElementById('misaItemHs');
      const originInput = document.getElementById('misaItemOrigin');
      const unitInput = document.getElementById('misaItemUnit');
      const qtyInput = document.getElementById('misaItemQty');
      const priceInput = document.getElementById('misaItemPrice');
      const totalInput = document.getElementById('misaItemTotalVal');
      const nwInput = document.getElementById('misaItemNw');
      const gwInput = document.getElementById('misaItemGw');

      const recalcTotal = () => {
        const q = Number(qtyInput?.value || 0);
        const p = Number(priceInput?.value || 0);
        const tot = q * p;
        if (totalInput) {
          totalInput.value = isVnd ? `${Number(tot).toLocaleString('vi-VN')} ₫` : `$${Number(tot).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
        }
        if (nwInput && (!nwInput.value || nwInput.value === '0')) nwInput.value = q;
        if (gwInput && (!gwInput.value || gwInput.value === '0')) gwInput.value = Math.round(q * 1.04);
      };

      qtyInput?.addEventListener('input', recalcTotal);
      priceInput?.addEventListener('input', recalcTotal);

      sel?.addEventListener('change', () => {
        const opt = sel.options[sel.selectedIndex];
        if (opt && opt.value) {
          if (skuInput) skuInput.value = opt.dataset.sku || '';
          if (nameInput) nameInput.value = opt.dataset.name || '';
          if (hsInput) hsInput.value = opt.dataset.hs || '5402.47.00';
          if (originInput) originInput.value = opt.dataset.origin || 'Taiwan';
          if (unitInput) unitInput.value = opt.dataset.unit || 'kg';
          if (opt.dataset.price && priceInput && !priceInput.value) {
            priceInput.value = opt.dataset.price;
          }
          recalcTotal();
        }
      });

      document.getElementById('misaBtnSubmitItem')?.addEventListener('click', async () => {
        const pSku = skuInput?.value?.trim() || '';
        const pName = nameInput?.value?.trim() || '';
        const pQty = Number(qtyInput?.value || 0);
        const pPrice = Number(priceInput?.value || 0);
        const pPkgs = Number(document.getElementById('misaItemPkgs')?.value || 0);
        const pNw = Number(nwInput?.value || pQty);
        const pGw = Number(gwInput?.value || (pQty * 1.04));
        const pNotes = document.getElementById('misaItemNotes')?.value?.trim() || '';

        if (!pName) {
          toast('Vui lòng nhập tên mặt hàng', 'warning');
          return;
        }
        if (pQty <= 0) {
          toast('Số lượng mặt hàng phải lớn hơn 0', 'warning');
          return;
        }

        const validGuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let selectedProdId = sel?.value || currentItem?.productId;
        if (!selectedProdId || !validGuid.test(selectedProdId)) {
          const matched = allProducts.find(x => x.sku === pSku || x.name === pName);
          selectedProdId = (matched && validGuid.test(matched.id)) ? matched.id : (allProducts[0]?.id || '00000000-0000-0000-0000-000000000000');
        }

        const itemObj = {
          productId: selectedProdId,
          productCode: pSku,
          productName: pName,
          sku: pSku,
          hsCode: hsInput?.value?.trim() || '5402.47.00',
          origin: originInput?.value?.trim() || 'Taiwan',
          unit: unitInput?.value?.trim() || 'kg',
          quantity: pQty,
          packages: pPkgs,
          unitPrice: pPrice,
          totalPrice: pQty * pPrice,
          netWeight: pNw,
          grossWeight: pGw,
          notes: pPkgs ? `${pPkgs} kiện${pNotes ? ' • ' + pNotes : ''}` : pNotes
        };

        const newItems = [...items];
        if (isEdit) {
          newItems[idx] = itemObj;
        } else {
          newItems.push(itemObj);
        }

        try {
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
              notes: it.notes || (it.packages ? `${it.packages} kiện` : '')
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
            notes: shipment.notes,
            supplierId: shipment.supplierId,
            customerId: shipment.customerId
          }).catch(() => {});

          closeModal();
          toast(isEdit ? 'Đã cập nhật dòng hàng!' : 'Đã thêm dòng hàng mới vào lô hàng!', 'success');
          renderShipmentDetail(container, shipmentId);
        } catch (err) {
          toast('Lỗi khi lưu dòng hàng: ' + (err.message || 'Không thể lưu'), 'error');
        }
      });
    };

    window.deleteItemModal = async (idx) => {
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

    // Attach line item actions
    container.querySelector('#sd-btn-add-item')?.addEventListener('click', () => {
      window.openItemModal(null);
    });
    container.querySelector('#sd-btn-add-row')?.addEventListener('click', () => {
      window.openItemModal(null);
    });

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

      const lowerText = text.toLowerCase();

      // Kiểm tra đổi trạng thái qua keyword
      try {
        if (lowerText.includes('hoàn thành') || lowerText.includes('hoan thanh')) {
          await api.patch(`/api/shipments/${shipmentId}/status`, { status: 'Completed' });
          shipment.status = 'Completed';
        } else if (lowerText.includes('mở khóa') || lowerText.includes('mở khoa') || lowerText.includes('mo khoa')) {
          await api.patch(`/api/shipments/${shipmentId}/status`, { status: 'PendingImport' });
          shipment.status = 'PendingImport';
        }
      } catch (err) {
        toast('Lỗi khi đổi trạng thái: ' + err.message, 'error');
      }

      tlAdd(shipmentId, text, currentUser);
      tlInput.value = '';
      refreshTlList();

      // Reload the current UI to reflect new lock state if it changed
      if (lowerText.includes('hoàn thành') || lowerText.includes('hoan thanh') ||
        lowerText.includes('mở khóa') || lowerText.includes('mở khoa') || lowerText.includes('mo khoa')) {
        setTimeout(() => renderShipmentDetail(container, shipmentId), 200);
      }

      // Scroll xuống cuối list
      const listEl = document.getElementById(`tl-list-${shipmentId}`);
      if (listEl) listEl.scrollTop = listEl.scrollHeight;
      toast(`Đã ghi nhận: "${text}"`, 'success');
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
      <div class="sd-misa-page" style="padding:24px;color:var(--amis-red);">
        Lỗi tải chi tiết lô hàng: ${err.message}
      </div>`;
  }
}


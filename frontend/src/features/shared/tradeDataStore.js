/**
 * IMEX N — Shared Trade Data Store & Normalizer (tradeDataStore.js)
 * Dùng chung cho phân hệ Tra cứu (/search*) và Báo cáo (/reports*).
 * - Nạp song song dữ liệu thật từ ASP.NET Core APIs với bộ nhớ đệm ngắn hạn (15s)
 * - Kết nối Lô hàng ↔ Invoice ↔ Hợp đồng ↔ B/L ↔ Tờ khai HQ (phân luồng, tỷ giá, thuế) ↔ Dòng hàng sợi
 * - Giữ nguyên nguyên tắc kế toán: USD tách biệt hoàn toàn với VNĐ (không tự ý quy đổi giả định)
 */
import { api } from '../../core/api.js';
import { parseCustomsMeta } from '../customs/vnaccsExcelParser.js';

export const SHIPMENT_STATUS_VI = {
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

export const CHANNEL_INFO = {
  1: { code: 1, label: 'Luồng Xanh', short: 'Xanh', cls: 'is-green' },
  2: { code: 2, label: 'Luồng Vàng', short: 'Vàng', cls: 'is-yellow' },
  3: { code: 3, label: 'Luồng Đỏ', short: 'Đỏ', cls: 'is-red' },
  0: { code: 0, label: 'Chưa phân luồng', short: 'Chưa PL', cls: 'is-pending' }
};

export function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function toYmd(val) {
  if (!val) return '';
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fmtDate(val) {
  if (!val) return '—';
  const ymd = toYmd(val);
  if (!ymd) return '—';
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

export function fmtQty(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
}

export function fmtUsd(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return '0.00';
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtVnd(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('vi-VN');
}

export function fmtCurrencyAmount(val, currency = 'USD') {
  const cur = String(currency || 'USD').toUpperCase();
  if (cur === 'VND' || cur === 'VNĐ') return `${fmtVnd(val)} ₫`;
  return `$${fmtUsd(val)}`;
}

export function computePresetDateRange(preset) {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const ymd = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;

  if (preset === 'month') {
    return { from: ymd(new Date(y, m, 1)), to: ymd(new Date(y, m + 1, 0)) };
  }
  if (preset === 'lastMonth') {
    return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) };
  }
  if (preset === 'quarter') {
    const qStart = Math.floor(m / 3) * 3;
    return { from: ymd(new Date(y, qStart, 1)), to: ymd(new Date(y, qStart + 3, 0)) };
  }
  if (preset === 'year') {
    return { from: ymd(new Date(y, 0, 1)), to: ymd(new Date(y, 11, 31)) };
  }
  return { from: '', to: '' };
}

export function getSortSVG(activeCol, activeDir, colKey) {
  if (activeCol !== colKey) {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`;
  }
  return activeDir === 'asc'
    ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m18 15-6-6-6 6"/></svg>`
    : `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m6 9 6 6 6-6"/></svg>`;
}

// ── In-Memory Short-Lived Cache (15s TTL) ────────────────────────────────────
let cachedDataset = null;
let cachedAt = 0;
const CACHE_TTL_MS = 15000;

export function invalidateTradeCache() {
  cachedDataset = null;
  cachedAt = 0;
}

export async function loadTradeDataset(forceRefresh = false) {
  if (!forceRefresh && cachedDataset && (Date.now() - cachedAt) < CACHE_TTL_MS) {
    return cachedDataset;
  }

  const [shpRes, invRes, cdRes, histRes, supRes, cusRes, prodRes, docRes] = await Promise.allSettled([
    api.get('/api/shipments?pageSize=500'),
    api.get('/api/invoices?pageSize=500'),
    api.get('/api/customsDeclarations?pageSize=500'),
    api.get('/api/products/history'),
    api.get('/api/suppliers?pageSize=500'),
    api.get('/api/customers?pageSize=500'),
    api.get('/api/products?pageSize=500'),
    api.get('/api/documents?pageSize=500')
  ]);

  const valOf = (res) => {
    if (res.status !== 'fulfilled' || !res.value?.data) return [];
    const d = res.value.data;
    return Array.isArray(d) ? d : (d.items || []);
  };

  const rawShipments = valOf(shpRes);
  const rawInvoices = valOf(invRes);
  const rawCustoms = valOf(cdRes);
  const rawHistory = valOf(histRes);
  const suppliers = valOf(supRes);
  const customers = valOf(cusRes);
  const products = valOf(prodRes);
  const documents = valOf(docRes);

  // Lookup maps
  const prodById = new Map();
  const prodBySku = new Map();
  products.forEach(p => {
    if (p.id) prodById.set(String(p.id).toLowerCase(), p);
    if (p.sku) prodBySku.set(String(p.sku).toLowerCase(), p);
  });

  const supById = new Map();
  suppliers.forEach(s => { if (s.id) supById.set(String(s.id).toLowerCase(), s); });

  const cusById = new Map();
  customers.forEach(c => { if (c.id) cusById.set(String(c.id).toLowerCase(), c); });

  const invByShp = new Map();
  rawInvoices.forEach(inv => {
    const sid = String(inv.shipmentId || '').toLowerCase();
    if (!sid) return;
    if (!invByShp.has(sid)) invByShp.set(sid, []);
    invByShp.get(sid).push(inv);
  });

  const cdByShp = new Map();
  rawCustoms.forEach(cd => {
    const sid = String(cd.shipmentId || '').toLowerCase();
    if (!sid) return;
    if (!cdByShp.has(sid)) cdByShp.set(sid, []);
    cdByShp.get(sid).push(cd);
  });

  const histByShp = new Map();
  rawHistory.forEach(h => {
    const sid = String(h.shipmentId || '').toLowerCase();
    if (!sid) return;
    if (!histByShp.has(sid)) histByShp.set(sid, []);
    histByShp.get(sid).push(h);
  });

  const docsByShp = new Map();
  documents.forEach(d => {
    const sid = String(d.shipmentId || '').toLowerCase();
    if (!sid) return;
    if (!docsByShp.has(sid)) docsByShp.set(sid, []);
    docsByShp.get(sid).push(d);
  });

  // 1. Enriched Shipments
  const enrichedShipments = rawShipments.map(s => {
    const sid = String(s.id || '').toLowerCase();
    const invs = invByShp.get(sid) || [];
    const commercialInvoices = invs.filter(i => !['PackingList', 'SalesContract', 'BillOfLading'].includes(i.type));
    const salesContracts = invs.filter(i => i.type === 'SalesContract');
    const packingLists = invs.filter(i => i.type === 'PackingList');
    const blDocs = invs.filter(i => i.type === 'BillOfLading');
    const declsRaw = cdByShp.get(sid)?.length ? cdByShp.get(sid) : (s.customsDeclarations || []);
    const decls = declsRaw.map(cd => {
      const m = parseCustomsMeta(cd.notes);
      return { ...cd, meta: m };
    });

    const primaryDecl = decls[0] || null;
    const customsChannel = primaryDecl && typeof primaryDecl.status === 'number' ? primaryDecl.status : null;
    const customsTaxVnd = decls.reduce((sum, d) => sum + Number(d.meta?.totalTaxAmount || 0), 0);
    const customsTaxableVnd = decls.reduce((sum, d) => sum + Number(d.meta?.taxableValueVnd || 0), 0);
    const customsExchangeRate = primaryDecl?.meta?.exchangeRate || null;

    const lineSource = (Array.isArray(s.items) && s.items.length > 0) ? s.items : (histByShp.get(sid) || []);
    const sType = s.type || 'Import';
    const curr = String(s.currency || 'USD').toUpperCase().trim();
    const isVnd = curr === 'VND' || curr === 'VNĐ';

    const items = lineSource.map((it, idx) => {
      const pRef = prodById.get(String(it.productId || '').toLowerCase()) || prodBySku.get(String(it.sku || '').toLowerCase());
      const qty = Number(it.quantity || 0);
      const price = Number(it.unitPrice || 0);
      const amt = Number(it.totalValue ?? it.totalAmount ?? (qty * price) ?? 0);
      let pName = it.productName || pRef?.name || 'Sợi Polyester';
      if (pName.includes('?') && pRef?.name) pName = pRef.name;

      return {
        index: idx + 1,
        productId: it.productId || pRef?.id || '',
        sku: it.sku || pRef?.sku || '',
        productName: pName.replace(/S\?i/g, 'Sợi'),
        hsCode: it.hsCode || pRef?.hsCode || '',
        unit: it.unit || pRef?.unit || 'kg',
        quantity: qty,
        netWeight: Number(it.netWeight ?? qty),
        grossWeight: Number(it.grossWeight ?? qty),
        unitPrice: price,
        totalAmount: amt
      };
    });

    const invoiceNumbers = Array.from(new Set([
      ...(s.invoiceNumbers || []),
      ...commercialInvoices.map(i => i.invoiceNumber)
    ].filter(Boolean)));

    const contractNumbers = Array.from(new Set(salesContracts.map(i => i.invoiceNumber).filter(Boolean)));
    const declarationNumbers = Array.from(new Set([
      ...(s.declarationNumbers || []),
      ...decls.map(c => c.declarationNumber)
    ].filter(Boolean)));

    const blNumber = s.blNumber || s.billOfLadingNumber || blDocs[0]?.invoiceNumber || primaryDecl?.meta?.billOfLading || '';
    const containerNumbers = Array.from(new Set([
      ...(s.containerNumbers || []),
      ...(s.containerNumber ? [s.containerNumber] : []),
      ...(s.containers || []).map(c => c.containerNumber)
    ].filter(Boolean)));

    const partnerObj = sType === 'Export'
      ? cusById.get(String(s.customerId || '').toLowerCase())
      : supById.get(String(s.supplierId || '').toLowerCase());

    const partnerName = sType === 'Export'
      ? (s.customerName || partnerObj?.companyName || partnerObj?.name || 'Chưa gán khách hàng')
      : (s.supplierName || partnerObj?.companyName || partnerObj?.name || 'Chưa gán nhà cung cấp');
    const partnerCountry = partnerObj?.country || s.partnerCountry || '';
    const partnerId = String((sType === 'Export' ? s.customerId : s.supplierId) || partnerName);

    const invSum = commercialInvoices.reduce((sum, i) => sum + Number(i.totalAmount ?? i.totalValue ?? 0), 0);
    const itemsSum = items.reduce((sum, i) => sum + i.totalAmount, 0);
    const totalValue = Number(s.totalValue ?? (invSum || itemsSum));
    const totalQuantity = Number(s.totalQuantity ?? items.reduce((sum, i) => sum + i.quantity, 0));
    const itemsNetSum = items.reduce((sum, i) => sum + Number(i.netWeight || 0), 0);
    const itemsGrossSum = items.reduce((sum, i) => sum + Number(i.grossWeight || 0), 0);
    const totalNetWeight = itemsNetSum > 0 ? itemsNetSum : totalQuantity;
    const totalGrossWeight = Number(s.totalGrossWeight || itemsGrossSum || totalQuantity);

    const dateStr = toYmd(s.createdAt) || toYmd(commercialInvoices[0]?.invoiceDate) || toYmd(primaryDecl?.declarationDate) || toYmd(s.expectedDate);

    return {
      id: s.id,
      shipmentCode: s.shipmentCode || '—',
      type: sType,
      status: s.status || 'Draft',
      statusVi: SHIPMENT_STATUS_VI[s.status] || s.status || 'Bản nháp',
      currency: isVnd ? 'VNĐ' : curr,
      isVnd,
      date: dateStr,
      expectedDate: toYmd(s.expectedDate),
      deliveryTerm: s.deliveryTerm || s.incoterm || primaryDecl?.meta?.incoterms || '',
      portOfLoading: s.portOfLoading || primaryDecl?.meta?.loadingPort || '',
      portOfDischarge: s.portOfDischarge || primaryDecl?.meta?.dischargePort || '',
      vesselName: s.vesselName || primaryDecl?.meta?.vesselName || '',
      partnerId,
      partnerName,
      partnerCountry,
      invoiceNumbers,
      contractNumbers,
      commercialInvoices,
      salesContracts,
      packingLists,
      blDocs,
      declarationNumbers,
      declarations: decls,
      customsChannel,
      customsTaxVnd,
      customsTaxableVnd,
      customsExchangeRate,
      blNumber,
      containerNumbers,
      attachedDocs: docsByShp.get(sid) || [],
      totalQuantity,
      totalNetWeight,
      totalGrossWeight,
      totalValue,
      totalUsd: isVnd ? 0 : totalValue,
      totalVnd: isVnd ? totalValue : 0,
      invoiceValues: commercialInvoices.map(i => Number(i.totalAmount ?? i.totalValue ?? 0)).filter(v => v > 0),
      items,
      notes: (s.notes || '').replace(/S\?i/g, 'Sợi')
    };
  });

  const shpById = new Map();
  enrichedShipments.forEach(s => shpById.set(String(s.id).toLowerCase(), s));

  // 2. Enriched Line-Item History (Sổ chi tiết mặt hàng cho Tra cứu & Báo cáo)
  const enrichedItems = [];
  if (rawHistory.length > 0) {
    rawHistory.forEach((it, idx) => {
      const parent = shpById.get(String(it.shipmentId || '').toLowerCase()) || null;
      const pRef = prodById.get(String(it.productId || '').toLowerCase()) || prodBySku.get(String(it.sku || '').toLowerCase());
      const sType = it.shipmentType || parent?.type || 'Import';
      const curr = String(it.currency || parent?.currency || 'USD').toUpperCase().trim();
      const isVnd = curr === 'VND' || curr === 'VNĐ';
      const qty = Number(it.quantity || 0);
      const price = Number(it.unitPrice || 0);
      const amt = Number(it.totalAmount ?? it.totalValue ?? (qty * price) ?? 0);
      let pName = it.productName || pRef?.name || 'Sợi Polyester';
      if (pName.includes('?') && pRef?.name) pName = pRef.name;

      const matchedShpItem = parent?.items?.find(x =>
        (it.productId && x.productId && String(x.productId).toLowerCase() === String(it.productId).toLowerCase()) ||
        (it.sku && x.sku && String(x.sku).toLowerCase() === String(it.sku).toLowerCase())
      );
      const netW = Number(it.netWeight ?? matchedShpItem?.netWeight ?? qty);
      const grossW = Number(it.grossWeight ?? matchedShpItem?.grossWeight ?? qty);

      enrichedItems.push({
        id: it.id || `hist_${idx}`,
        shipmentId: it.shipmentId || parent?.id || '',
        shipmentCode: it.shipmentCode || parent?.shipmentCode || '—',
        shipmentType: sType,
        date: toYmd(it.date) || parent?.date || '',
        invoiceNumber: it.invoiceNumber || (parent?.invoiceNumbers?.join(', ') || ''),
        declarationNumber: it.declarationNumber || (parent?.declarationNumbers?.join(', ') || ''),
        customsChannel: parent?.customsChannel ?? null,
        blNumber: parent?.blNumber || '',
        partnerId: String(it.partnerId || parent?.partnerId || ''),
        partnerName: it.partnerName || parent?.partnerName || 'Chưa định danh',
        partnerCountry: it.partnerCountry || parent?.partnerCountry || '',
        productId: it.productId || pRef?.id || '',
        sku: it.sku || pRef?.sku || '',
        productName: pName.replace(/S\?i/g, 'Sợi'),
        hsCode: it.hsCode || pRef?.hsCode || '',
        unit: it.unit || pRef?.unit || 'kg',
        quantity: qty,
        netWeight: netW,
        grossWeight: grossW,
        currency: isVnd ? 'VNĐ' : curr,
        isVnd,
        unitPrice: price,
        totalAmount: amt,
        totalAmountUsd: isVnd ? 0 : amt,
        totalAmountVnd: isVnd ? amt : 0,
        deliveryTerm: parent?.deliveryTerm || '',
        portOfLoading: parent?.portOfLoading || '',
        portOfDischarge: parent?.portOfDischarge || '',
        status: parent?.status || it.status || 'Draft',
        statusVi: parent?.statusVi || SHIPMENT_STATUS_VI[it.status] || it.status || 'Bản nháp',
        notes: (it.notes || parent?.notes || '').replace(/S\?i/g, 'Sợi')
      });
    });
  } else {
    // Fallback derive from enrichedShipments items
    enrichedShipments.forEach(s => {
      s.items.forEach((it, idx) => {
        enrichedItems.push({
          id: `${s.id}_${idx}`,
          shipmentId: s.id,
          shipmentCode: s.shipmentCode,
          shipmentType: s.type,
          date: s.date,
          invoiceNumber: s.invoiceNumbers.join(', '),
          declarationNumber: s.declarationNumbers.join(', '),
          customsChannel: s.customsChannel,
          blNumber: s.blNumber,
          partnerId: s.partnerId,
          partnerName: s.partnerName,
          partnerCountry: s.partnerCountry,
          productId: it.productId,
          sku: it.sku,
          productName: it.productName,
          hsCode: it.hsCode,
          unit: it.unit,
          quantity: it.quantity,
          netWeight: it.netWeight,
          grossWeight: it.grossWeight,
          currency: s.currency,
          isVnd: s.isVnd,
          unitPrice: it.unitPrice,
          totalAmount: it.totalAmount,
          totalAmountUsd: s.isVnd ? 0 : it.totalAmount,
          totalAmountVnd: s.isVnd ? it.totalAmount : 0,
          deliveryTerm: s.deliveryTerm,
          portOfLoading: s.portOfLoading,
          portOfDischarge: s.portOfDischarge,
          status: s.status,
          statusVi: s.statusVi,
          notes: s.notes
        });
      });
    });
  }

  // 3. Flat Document & Compliance Index (for Search Tab 4: Invoice / TKHQ / B-L / Container)
  const tradeDocumentsIndex = [];
  rawInvoices.forEach(inv => {
    const parent = shpById.get(String(inv.shipmentId || '').toLowerCase()) || null;
    const typeLabelMap = {
      CommercialInvoice: 'Commercial Invoice',
      ProformaInvoice: 'Proforma Invoice',
      SalesContract: 'Sales Contract',
      PackingList: 'Packing List',
      BillOfLading: 'Vận đơn B/L'
    };
    const curr = String(inv.currency || parent?.currency || 'USD').toUpperCase();
    const isVnd = curr === 'VND' || curr === 'VNĐ';
    tradeDocumentsIndex.push({
      id: `inv_${inv.id}`,
      docKind: inv.type || 'CommercialInvoice',
      docKindLabel: typeLabelMap[inv.type] || 'Commercial Invoice',
      docNumber: inv.invoiceNumber || '—',
      date: toYmd(inv.invoiceDate) || parent?.date || '',
      shipmentId: inv.shipmentId || parent?.id || '',
      shipmentCode: parent?.shipmentCode || inv.shipmentCode || '—',
      shipmentType: parent?.type || 'Import',
      partnerName: parent?.partnerName || inv.partnerName || '—',
      amount: Number(inv.totalAmount ?? inv.totalValue ?? 0),
      currency: isVnd ? 'VNĐ' : curr,
      isVnd,
      extraInfo: inv.type === 'BillOfLading' ? (parent?.vesselName || '') : (parent?.deliveryTerm || ''),
      statusText: parent?.statusVi || ''
    });
  });

  rawCustoms.forEach(cd => {
    const parent = shpById.get(String(cd.shipmentId || '').toLowerCase()) || null;
    const m = parseCustomsMeta(cd.notes);
    const ch = CHANNEL_INFO[typeof cd.status === 'number' ? cd.status : 0] || CHANNEL_INFO[0];
    tradeDocumentsIndex.push({
      id: `cd_${cd.id}`,
      docKind: 'CustomsDeclaration',
      docKindLabel: `Tờ khai HQ (${cd.declarationType || 'A12'})`,
      docNumber: cd.declarationNumber || '—',
      date: toYmd(cd.declarationDate) || parent?.date || '',
      shipmentId: cd.shipmentId || parent?.id || '',
      shipmentCode: parent?.shipmentCode || cd.shipmentCode || '—',
      shipmentType: parent?.type || 'Import',
      partnerName: parent?.partnerName || m.exporterName || '—',
      amount: Number(m.totalTaxAmount || 0),
      currency: 'VNĐ',
      isVnd: true,
      channel: ch,
      extraInfo: [cd.customsBranch, m.exchangeRate ? `TG: ${fmtVnd(m.exchangeRate)}` : ''].filter(Boolean).join(' · '),
      statusText: ch.label
    });
  });

  cachedDataset = {
    shipments: enrichedShipments,
    items: enrichedItems,
    documentsIndex: tradeDocumentsIndex,
    suppliers,
    customers,
    products,
    rawInvoices,
    rawCustoms,
    rawDocuments: documents
  };
  cachedAt = Date.now();
  return cachedDataset;
}

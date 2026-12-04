/**
 * IMEX N — Finance Data Store (Pure Import Goods Value & Supplier Payment Ledger)
 * Scope: STRICTLY tracks pure goods value of Import shipments (USD or VND) — ZERO sea freight,
 * ZERO local port charges, ZERO customs taxes.
 * Reads live PostgreSQL data (/api/shipments, /api/invoices, /api/suppliers, /api/customsDeclarations for FX rate only).
 * Persists payment vouchers cleanly in localStorage + optionally syncs real Shipment status via PATCH /api/shipments/{id}/status.
 */
import { api } from '../../core/api.js';
import { resolvePartnerInvoicePolicy, extractInvoiceMetrics } from '../../core/tradeConfig.js';
import { parseCustomsMeta } from '../customs/vnaccsExcelParser.js';

const RATE_STORAGE_KEY = 'xnk_finance_usd_rate_v1';
const PAYMENTS_STORAGE_KEY = 'xnk_finance_payments_v1';

export function getGlobalUsdRate() {
  try {
    const v = Number(localStorage.getItem(RATE_STORAGE_KEY));
    if (Number.isFinite(v) && v >= 10000 && v <= 100000) return v;
  } catch {}
  return 25500;
}

export function setGlobalUsdRate(rate) {
  const num = Number(rate);
  if (Number.isFinite(num) && num >= 10000 && num <= 100000) {
    try { localStorage.setItem(RATE_STORAGE_KEY, String(Math.round(num))); } catch {}
    return Math.round(num);
  }
  return getGlobalUsdRate();
}

export function loadPaymentRecords() {
  try {
    const raw = JSON.parse(localStorage.getItem(PAYMENTS_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function savePaymentRecords(list) {
  try {
    localStorage.setItem(PAYMENTS_STORAGE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
  } catch {}
}

export function addOrUpdatePaymentRecord(record) {
  const list = loadPaymentRecords();
  if (record.id) {
    const idx = list.findIndex(x => x.id === record.id);
    if (idx >= 0) list[idx] = { ...list[idx], ...record, updatedAt: new Date().toISOString() };
    else list.unshift({ ...record, createdAt: new Date().toISOString() });
  } else {
    list.unshift({
      ...record,
      id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString()
    });
  }
  savePaymentRecords(list);
  return list;
}

export function deletePaymentRecord(id) {
  const list = loadPaymentRecords().filter(x => x.id !== id);
  savePaymentRecords(list);
  return list;
}

export function fmtUsd(val, decimals = 2) {
  const num = Number(val || 0);
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

export function fmtVnd(val) {
  return `${Math.round(Number(val || 0)).toLocaleString('vi-VN')} ₫`;
}

export function fmtOrig(val, currency = 'USD', decimals = 2) {
  return String(currency).toUpperCase() === 'VND' ? fmtVnd(val) : fmtUsd(val, decimals);
}

export function fmtDateVi(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export const STAGE_LABELS = {
  deposit: 'Đặt cọc (Đợt 1)',
  balance: 'Quyết toán (Đợt 2)',
  full:    'Thanh toán 100%',
  partial: 'Thanh toán từng phần'
};

export async function loadImportFinanceDataset() {
  const [shpRes, invRes, supRes, cdRes] = await Promise.all([
    api.get('/api/shipments?pageSize=500').catch(() => ({ data: { items: [] } })),
    api.get('/api/invoices?pageSize=500').catch(() => ({ data: { items: [] } })),
    api.get('/api/suppliers?pageSize=200').catch(() => ({ data: [] })),
    api.get('/api/customsDeclarations?pageSize=200').catch(() => ({ data: { items: [] } }))
  ]);

  const rawShipments = shpRes?.data?.items || shpRes?.data || [];
  const allInvoices = invRes?.data?.items || invRes?.data || [];
  const suppliers = supRes?.data?.items || supRes?.data || [];
  const allCustoms = cdRes?.data?.items || cdRes?.data || [];
  const payments = loadPaymentRecords();
  const defaultUsdRate = getGlobalUsdRate();

  const supMap = new Map(suppliers.map(s => [String(s.id).toLowerCase(), s]));

  // Strictly Import shipments (non-cancelled) — pure goods value only!
  const importShipments = rawShipments.filter(s => {
    const isImp = String(s.type || '').toLowerCase() === 'import';
    const isCancelled = String(s.status || '').trim() === 'Cancelled' || String(s.status || '').trim() === '9';
    return isImp && !isCancelled;
  });

  const enriched = importShipments.map(s => {
    const sid = String(s.id).toLowerCase();
    const supplier = supMap.get(String(s.supplierId || '').toLowerCase()) || null;
    const policy = resolvePartnerInvoicePolicy(supplier);

    const shpInvs = allInvoices.filter(i => String(i.shipmentId || '').toLowerCase() === sid);
    const pi = shpInvs.find(i => i.type === 'ProformaInvoice') || null;
    const ci = shpInvs.find(i => i.type === 'CommercialInvoice') || null;
    const primaryInv = ci || pi || null;

    // Reference FX rate ONLY (no customs tax included!)
    const shpCd = allCustoms.find(c => String(c.shipmentId || '').toLowerCase() === sid);
    let cdRate = 0;
    if (shpCd?.notes) {
      const meta = parseCustomsMeta(shpCd.notes);
      if (Number(meta.exchangeRate) > 1000) cdRate = Number(meta.exchangeRate);
    }

    const currency = String(s.currency || primaryInv?.currency || 'USD').toUpperCase() === 'VND' ? 'VND' : 'USD';
    const baseQty = Number(s.totalQuantity || 0);
    const baseVal = Number(s.totalValue || 0);

    // Pure goods value: prefer Commercial Invoice value if present, else shipment totalValue
    const ciMetrics = ci ? extractInvoiceMetrics(ci, baseQty, baseVal) : null;
    const piMetrics = pi ? extractInvoiceMetrics(pi, baseQty, baseVal) : null;
    const goodsValue = (ciMetrics && ciMetrics.value > 0)
      ? ciMetrics.value
      : (baseVal > 0 ? baseVal : (piMetrics?.value || 0));
    const totalQtyKg = (ciMetrics && ciMetrics.quantity > 0)
      ? ciMetrics.quantity
      : (baseQty > 0 ? baseQty : (piMetrics?.quantity || 0));

    // Payments recorded for this shipment
    const shpPayments = payments.filter(p => String(p.shipmentId || '').toLowerCase() === sid);

    let paidOrig = 0;
    let paidVnd = 0;
    const refRate = currency === 'VND' ? 1 : (cdRate || defaultUsdRate);
    let weightedRate = refRate;
    let isStatusInferred = false;

    if (shpPayments.length > 0) {
      paidOrig = shpPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
      paidVnd = shpPayments.reduce((sum, p) => {
        if (currency === 'VND') return sum + Number(p.amount || 0);
        const r = Number(p.exchangeRate || refRate);
        return sum + (Number(p.amount || 0) * r);
      }, 0);
      if (currency === 'USD' && paidOrig > 0) {
        weightedRate = Math.round(paidVnd / paidOrig);
      }
    } else {
      // Infer clean baseline from shipment status if user hasn't logged manual payment rows yet
      const st = String(s.status || '').trim();
      if (st === 'Completed' || st === 'Paid70') {
        paidOrig = goodsValue;
        paidVnd = currency === 'VND' ? goodsValue : Math.round(goodsValue * refRate);
        isStatusInferred = true;
      } else if (st === 'Paid30') {
        const depPct = policy.depositPercent || 30;
        const depBase = piMetrics?.value || goodsValue;
        paidOrig = Number(((depBase * depPct) / 100).toFixed(2));
        paidVnd = currency === 'VND' ? paidOrig : Math.round(paidOrig * refRate);
        isStatusInferred = true;
      }
    }

    const remainingOrig = Math.max(0, goodsValue - paidOrig);
    let paymentStatus = 'unpaid';
    if (goodsValue > 0 && remainingOrig <= (currency === 'VND' ? 1000 : 0.05)) paymentStatus = 'paid';
    else if (paidOrig > 0) paymentStatus = 'partial';

    const paidVndRounded = Math.round(paidVnd);
    let remainingVnd = 0;
    let goodsValueVnd = 0;

    if (currency === 'VND') {
      goodsValueVnd = Math.round(goodsValue);
      remainingVnd = paymentStatus === 'paid' ? 0 : Math.max(0, goodsValueVnd - paidVndRounded);
    } else if (shpPayments.length > 0) {
      // Accounting-exact VND valuation: settled tranches at actual transfer FX + unpaid remainder at refRate
      remainingVnd = paymentStatus === 'paid' ? 0 : Math.round(remainingOrig * refRate);
      goodsValueVnd = paidVndRounded + remainingVnd;
      if (goodsValue > 0) weightedRate = Math.round(goodsValueVnd / goodsValue);
    } else {
      goodsValueVnd = Math.round(goodsValue * refRate);
      remainingVnd = paymentStatus === 'paid' ? 0 : Math.max(0, goodsValueVnd - paidVndRounded);
    }

    const paidPct = goodsValue > 0 ? Math.min(100, Math.round((paidOrig / goodsValue) * 100)) : 0;

    const unitPriceOrig = totalQtyKg > 0 ? goodsValue / totalQtyKg : 0;
    const unitPriceVnd = totalQtyKg > 0 ? goodsValueVnd / totalQtyKg : 0;

    const effDate = s.expectedDate || s.createdAt || '';
    const dObj = effDate ? new Date(effDate) : null;
    const monthKey = (dObj && !Number.isNaN(dObj.getTime()))
      ? `${dObj.getFullYear()}-${String(dObj.getMonth() + 1).padStart(2, '0')}`
      : '';

    return {
      id: s.id,
      shipmentCode: s.shipmentCode || '---',
      supplierId: s.supplierId || '',
      supplierName: s.supplierName || supplier?.companyName || supplier?.name || 'Nhà cung cấp chưa gán',
      status: s.status || 'Draft',
      createdAt: s.createdAt,
      expectedDate: s.expectedDate,
      monthKey,
      currency,
      exchangeRate: weightedRate,
      goodsValue,
      goodsValueVnd,
      totalQtyKg,
      unitPriceOrig,
      unitPriceVnd,
      pi,
      ci,
      piValue: piMetrics?.value || 0,
      ciValue: ciMetrics?.value || 0,
      policy,
      payments: shpPayments,
      isStatusInferred,
      paidOrig,
      paidVnd: Math.round(paidVnd),
      remainingOrig,
      remainingVnd,
      paidPct,
      paymentStatus,
      raw: s
    };
  });

  // Sort newest first
  enriched.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  return {
    shipments: enriched,
    payments,
    suppliers,
    defaultUsdRate
  };
}

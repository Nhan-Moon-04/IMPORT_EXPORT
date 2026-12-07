/**
 * IMEX N — Trung Tâm Thông Báo & Điều Phối Cảnh Báo Tự Động (/system-notifications)
 * Operations Triage Inbox (Split-Pane Command Center) — IMEX N Precision Harbor Ledger.
 * Quét trực tiếp dữ liệu PostgreSQL:
 *  1. Lịch tàu & ETA (quá hạn, hôm nay, sắp cập cảng, thiếu ETA)
 *  2. Hồ sơ & Bộ 5 chứng từ chốt sổ + tệp đính kèm + thiếu dòng hàng hóa
 *  3. Phân luồng Hải quan VNACCS (Luồng Đỏ, Luồng Vàng)
 *  4. Hóa đơn 2 đợt (PI ↔ CI vượt biên độ dung sai ±x%, hoặc thiếu CI)
 *  5. Lô hàng sẵn sàng chốt sổ & lô hàng tồn đọng lâu ngày
 * Bảo toàn 100% exports (computeSystemNotifications, getNotificationRules,
 * refreshNotificationBadge, renderNotificationsPage) và toàn bộ khóa localStorage.
 */
import { api, toast, openDrawer, closeModal, getToken } from '../../core/api.js';
import { resolvePartnerInvoicePolicy, computeDualInvoiceComparison } from '../../core/tradeConfig.js';

const READ_KEY = 'xnk_read_notif_ids';
const PIN_KEY = 'xnk_pinned_notif_ids';
const SNOOZE_KEY = 'xnk_snoozed_notif_map';
const RULES_KEY = 'xnk_notif_rules_v1';

const DEFAULT_RULES = {
  etaWarnDays: 3,
  staleDays: 14,
  ruleEta: true,
  ruleDocs: true,
  ruleCustoms: true,
  ruleDualInvoice: true,
  ruleReadyAndStale: true
};

const PANE_LABEL = {
  items: 'Hàng hóa',
  logistics: 'Vận tải & B/L',
  contracts: 'Hợp đồng (SC)',
  invoices: 'Hóa đơn',
  packing: 'Packing List',
  customs: 'Hải quan & Thuế',
  documents: 'Tài liệu'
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

function fmtDate2(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function getIdSet(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch {
    return new Set();
  }
}

function saveIdSet(key, setObj) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(setObj).slice(-600)));
  } catch {}
}

function getSnoozeMap() {
  const now = Date.now();
  try {
    const raw = JSON.parse(localStorage.getItem(SNOOZE_KEY) || '{}');
    const clean = {};
    if (raw && typeof raw === 'object') {
      Object.entries(raw).forEach(([k, until]) => {
        if (Number(until) > now) clean[k] = Number(until);
      });
    }
    return clean;
  } catch {
    return {};
  }
}

function saveSnoozeMap(mapObj) {
  try {
    localStorage.setItem(SNOOZE_KEY, JSON.stringify(mapObj));
  } catch {}
}

export function getNotificationRules() {
  let etaFromSys = null;
  try {
    const sysCfg = JSON.parse(localStorage.getItem('xnk_system_settings') || '{}');
    if (Number(sysCfg.notifyEtaDays) > 0) etaFromSys = Number(sysCfg.notifyEtaDays);
  } catch {}
  try {
    const saved = JSON.parse(localStorage.getItem(RULES_KEY) || '{}');
    return {
      ...DEFAULT_RULES,
      ...(etaFromSys ? { etaWarnDays: etaFromSys } : {}),
      ...(saved && typeof saved === 'object' ? saved : {})
    };
  } catch {
    return { ...DEFAULT_RULES, ...(etaFromSys ? { etaWarnDays: etaFromSys } : {}) };
  }
}

function saveNotificationRules(rules) {
  try {
    localStorage.setItem(RULES_KEY, JSON.stringify(rules));
    const sysCfg = JSON.parse(localStorage.getItem('xnk_system_settings') || '{}');
    sysCfg.notifyEtaDays = Number(rules.etaWarnDays || 3);
    localStorage.setItem('xnk_system_settings', JSON.stringify(sysCfg));
  } catch {}
}

function hasMatchedShipmentDoc(docs, entityIds, docNumbers, categories, shipmentId) {
  const idSet = new Set((entityIds || []).filter(Boolean).map(x => String(x).toLowerCase()));
  const numList = (docNumbers || []).filter(Boolean).map(n => String(n).trim().toLowerCase());
  const catSet = new Set(categories || []);
  const shpStr = String(shipmentId || '').toLowerCase();

  return (docs || []).some(d => {
    const dEnt = String(d.entityId || '').toLowerCase();
    const dShp = String(d.shipmentId || '').toLowerCase();
    if (dEnt && idSet.has(dEnt)) return true;
    if (dShp === shpStr && d.category && catSet.has(d.category)) return true;
    const fn = String(d.fileName || '').toLowerCase();
    const ofn = String(d.originalFileName || '').toLowerCase();
    const desc = String(d.description || '').toLowerCase();
    return numList.some(num => fn.includes(num) || ofn.includes(num) || desc.includes(num));
  });
}

// ============================================================================
// 1. LIVE AUTO-SCANNER ENGINE (EXPORTED FOR DASHBOARD, HEADER BELL & PAGE)
// ============================================================================
export async function computeSystemNotifications(options = {}) {
  if (!getToken()) return [];

  const includeSnoozed = Boolean(options?.includeSnoozed);
  const pre = options?.preloaded || null;
  const rules = getNotificationRules();

  const [shpRes, invRes, cdRes, docRes, supRes, custRes] = await Promise.all([
    pre?.shipments ? Promise.resolve({ data: { items: pre.shipments } }) : api.get('/api/shipments?pageSize=500').catch(() => ({ data: { items: [] } })),
    pre?.invoices ? Promise.resolve({ data: { items: pre.invoices } }) : api.get('/api/invoices?pageSize=500').catch(() => ({ data: { items: [] } })),
    pre?.customs ? Promise.resolve({ data: { items: pre.customs } }) : api.get('/api/customsDeclarations?pageSize=500').catch(() => ({ data: { items: [] } })),
    pre?.documents ? Promise.resolve({ data: { items: pre.documents } }) : api.get('/api/documents?pageSize=500').catch(() => ({ data: { items: [] } })),
    pre?.suppliers ? Promise.resolve({ data: pre.suppliers }) : api.get('/api/suppliers?pageSize=500').catch(() => ({ data: [] })),
    pre?.customers ? Promise.resolve({ data: pre.customers }) : api.get('/api/customers?pageSize=500').catch(() => ({ data: [] }))
  ]);

  const shipments = shpRes?.data?.items || shpRes?.data || [];
  const allInvoices = invRes?.data?.items || invRes?.data || [];
  const allCustoms = cdRes?.data?.items || cdRes?.data || [];
  const allDocs = docRes?.data?.items || docRes?.data || [];
  const suppliers = supRes?.data?.items || supRes?.data || [];
  const customers = custRes?.data?.items || custRes?.data || [];

  const supMap = new Map(suppliers.map(s => [String(s.id).toLowerCase(), s]));
  const custMap = new Map(customers.map(c => [String(c.id).toLowerCase(), c]));
  const shipmentMap = new Map(shipments.map(s => [String(s.id).toLowerCase(), s]));
  const shipmentContextMap = new Map();

  const readSet = getIdSet(READ_KEY);
  const pinSet = getIdSet(PIN_KEY);
  const snoozeMap = getSnoozeMap();
  const etaWarnDays = Math.max(1, Number(rules.etaWarnDays || 3));
  const staleDays = Math.max(3, Number(rules.staleDays || 14));

  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const list = [];

  const pushNotif = (item) => {
    const snoozedUntil = snoozeMap[item.id] || 0;
    const isSnoozed = snoozedUntil > Date.now();
    if (isSnoozed && !includeSnoozed) return;
    const ctx = shipmentContextMap.get(String(item.shipmentId || '').toLowerCase()) || null;
    list.push({
      ...item,
      etaDateStr: ctx?.etaDateStr || '',
      etaDiffDays: ctx?.etaDiffDays ?? null,
      docsChecklist: ctx?.docsChecklist || [],
      isRead: readSet.has(item.id),
      isPinned: pinSet.has(item.id),
      isSnoozed,
      snoozedUntil
    });
  };

  shipments.forEach(s => {
    const st = String(s.status || '').trim();
    if (st === 'Completed' || st === 'Cancelled' || st === '8' || st === '9') return;

    const shpIdLower = String(s.id).toLowerCase();
    const code = s.shipmentCode || '---';
    const isExport = String(s.type || '').toLowerCase() === 'export';
    const shipmentType = isExport ? 'Export' : 'Import';
    const typeLabel = isExport ? 'Xuất khẩu' : 'Nhập khẩu';
    const partner = isExport ? (s.customerName || 'Khách hàng') : (s.supplierName || 'Nhà cung cấp');
    const partnerObj = isExport
      ? custMap.get(String(s.customerId || '').toLowerCase())
      : supMap.get(String(s.supplierId || '').toLowerCase());

    const shpInvoices = allInvoices.filter(i => String(i.shipmentId || '').toLowerCase() === shpIdLower);
    const shpCustoms = allCustoms.filter(c => String(c.shipmentId || '').toLowerCase() === shpIdLower);
    const shpDocEntityIds = new Set([
      shpIdLower,
      ...shpInvoices.map(i => String(i.id).toLowerCase()),
      ...shpCustoms.map(c => String(c.id).toLowerCase()),
      ...(s.bookings || []).map(b => String(b.id).toLowerCase())
    ]);
    const shpDocs = allDocs.filter(d => {
      const ds = String(d.shipmentId || '').toLowerCase();
      const de = String(d.entityId || '').toLowerCase();
      return ds === shpIdLower || (de && shpDocEntityIds.has(de));
    });

    // Compute ETA & 5-Document Checklist context for Inspector
    let diffDays = null;
    let etaDateStr = '';
    if (s.expectedDate) {
      const eta = new Date(s.expectedDate);
      if (!Number.isNaN(eta.getTime())) {
        const etaMid = new Date(eta.getFullYear(), eta.getMonth(), eta.getDate());
        diffDays = Math.round((etaMid.getTime() - todayMid.getTime()) / 86400000);
        etaDateStr = eta.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
      }
    }

    const itemCount = s.itemCount ?? (Array.isArray(s.items) ? s.items.length : 0);
    const contracts = shpInvoices.filter(i => i.type === 'SalesContract');
    const comInvoices = shpInvoices.filter(i => i.type === 'CommercialInvoice' || i.type === 'ProformaInvoice');
    const packingLists = shpInvoices.filter(i => i.type === 'PackingList');
    const blInvoices = shpInvoices.filter(i => i.type === 'BillOfLading');
    const bookingsWithNum = (s.bookings || []).filter(b => b.bookingNumber);

    const hasContractFile = contracts.length > 0 && hasMatchedShipmentDoc(shpDocs, contracts.map(c => c.id), contracts.map(c => c.invoiceNumber), ['Contract'], s.id);
    const hasInvoiceFile = comInvoices.length > 0 && hasMatchedShipmentDoc(shpDocs, comInvoices.map(i => i.id), comInvoices.map(i => i.invoiceNumber), ['CommercialInvoice'], s.id);
    const hasPackingFile = packingLists.length > 0 && hasMatchedShipmentDoc(shpDocs, packingLists.map(p => p.id), packingLists.map(p => p.invoiceNumber), ['PackingList'], s.id);
    const hasBlRecord = blInvoices.length > 0 || Boolean(s.blNumber);
    const hasBlFile = hasBlRecord && hasMatchedShipmentDoc(shpDocs, [...blInvoices.map(b => b.id), ...bookingsWithNum.map(b => b.id)], [...blInvoices.map(b => b.invoiceNumber), ...bookingsWithNum.map(b => b.bookingNumber), s.blNumber], ['BillOfLading', 'BookingConfirmation'], s.id);
    const hasCustomsFile = shpCustoms.length > 0 && hasMatchedShipmentDoc(shpDocs, shpCustoms.map(c => c.id), shpCustoms.map(c => c.declarationNumber), ['CustomsDeclaration'], s.id);

    const docsChecklist = [
      { key: 'contracts', label: 'Hợp đồng (SC)',       pane: 'contracts', done: hasContractFile, note: !contracts.length ? 'Chưa lập' : (hasContractFile ? 'Đã đủ' : 'Thiếu file') },
      { key: 'invoices',  label: 'Commercial Invoice',  pane: 'invoices',  done: hasInvoiceFile,  note: !comInvoices.length ? 'Chưa lập' : (hasInvoiceFile ? 'Đã đủ' : 'Thiếu file') },
      { key: 'packing',   label: 'Packing List',        pane: 'packing',   done: hasPackingFile,  note: !packingLists.length ? 'Chưa lập' : (hasPackingFile ? 'Đã đủ' : 'Thiếu file') },
      { key: 'logistics', label: 'Vận đơn B/L',         pane: 'logistics', done: hasBlFile,       note: !hasBlRecord ? 'Chưa lập' : (hasBlFile ? 'Đã đủ' : 'Thiếu file') },
      { key: 'customs',   label: 'Tờ khai HQ',          pane: 'customs',   done: hasCustomsFile,  note: !shpCustoms.length ? 'Chưa mở TK' : (hasCustomsFile ? 'Đã đủ' : 'Thiếu file') }
    ];

    shipmentContextMap.set(shpIdLower, { etaDateStr, etaDiffDays: diffDays, docsChecklist });

    const missingParts = [];
    if (!contracts.length) missingParts.push('Hợp đồng');
    else if (!hasContractFile) missingParts.push('File Hợp đồng');

    if (!comInvoices.length) missingParts.push('Invoice');
    else if (!hasInvoiceFile) missingParts.push('File Invoice');

    if (!packingLists.length) missingParts.push('Packing List');
    else if (!hasPackingFile) missingParts.push('File Packing List');

    if (!hasBlRecord) missingParts.push('Vận đơn B/L');
    else if (!hasBlFile) missingParts.push('File B/L');

    if (!shpCustoms.length) missingParts.push('Tờ khai HQ');
    else if (!hasCustomsFile) missingParts.push('File TKHQ');

    // 1. RULE: LỊCH TÀU & ETA
    if (rules.ruleEta) {
      if (!s.expectedDate || diffDays === null) {
        pushNotif({
          id: `missing-eta:${s.id}`,
          shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
          category: 'eta', targetPane: 'logistics',
          severity: 'warning', severityLabel: 'Thiếu ETA',
          title: `${code}: Chưa có ngày dự kiến cập cảng (ETA)`,
          desc: `Lô ${typeLabel} (${partner}) chưa khai báo ETA. Bổ sung ngày cập cảng để kích hoạt nhắc lịch tàu.`,
          meta: `${typeLabel} · ${partner}`, sortDate: s.createdAt || ''
        });
      } else {
        const eta = new Date(s.expectedDate);
        const etaIso = eta.toISOString().slice(0, 10);

        if (diffDays < 0) {
          pushNotif({
            id: `overdue-eta:${s.id}:${etaIso}`,
            shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
            category: 'eta', targetPane: 'logistics',
            severity: 'danger', severityLabel: `Quá ETA ${Math.abs(diffDays)} ngày`,
            title: `${code}: Đã quá ngày dự kiến cập cảng (${etaDateStr}) ${Math.abs(diffDays)} ngày`,
            desc: `Lô ${typeLabel} (${partner}) đã quá lịch ETA — rà soát tình trạng cập cảng, lệnh giao hàng D/O và thông quan.`,
            meta: `ETA ${etaDateStr}`, sortDate: s.expectedDate
          });
        } else if (diffDays === 0) {
          pushNotif({
            id: `today-eta:${s.id}:${etaIso}`,
            shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
            category: 'eta', targetPane: 'logistics',
            severity: 'danger', severityLabel: 'Cập cảng hôm nay',
            title: `${code}: Tàu dự kiến cập cảng HÔM NAY (${etaDateStr})`,
            desc: `Kiểm tra ngay B/L (Telex/Original), tờ khai hải quan và kế hoạch kéo container cho lô ${partner}.`,
            meta: `ETA ${etaDateStr}`, sortDate: s.expectedDate
          });
        } else if (diffDays <= etaWarnDays) {
          const whenText = diffDays === 1 ? 'NGÀY MAI' : `sau ${diffDays} ngày`;
          pushNotif({
            id: `soon-eta:${s.id}:${etaIso}`,
            shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
            category: 'eta', targetPane: 'logistics',
            severity: 'warning', severityLabel: diffDays === 1 ? 'Cập cảng ngày mai' : `Còn ${diffDays} ngày`,
            title: `${code}: Sắp cập cảng ${whenText} (${etaDateStr})`,
            desc: `Lô ${typeLabel} (${partner}) chuẩn bị cập cảng — hoàn tất bộ chứng từ và thủ tục nhận hàng.`,
            meta: `ETA ${etaDateStr}`, sortDate: s.expectedDate
          });
        }
      }
    }

    // 2. RULE: HỒ SƠ & CHỨNG TỪ CHỐT SỔ
    if (rules.ruleDocs) {
      if (itemCount === 0) {
        pushNotif({
          id: `missing-items:${s.id}`,
          shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
          category: 'docs', targetPane: 'items',
          severity: 'info', severityLabel: 'Thiếu hàng hóa',
          title: `${code}: Chưa kê khai dòng hàng hóa`,
          desc: `Lô ${typeLabel} (${partner}) hiện chưa có sản phẩm sợi nào trong bảng hàng hóa.`,
          meta: `${typeLabel} · ${partner}`, sortDate: s.createdAt || ''
        });
      }

      if (missingParts.length > 0) {
        const sig = missingParts.join(',');
        const isUrgent = diffDays !== null && diffDays <= etaWarnDays;
        pushNotif({
          id: `missing-docs:${s.id}:${sig}`,
          shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
          category: 'docs', targetPane: 'documents',
          severity: isUrgent ? 'danger' : 'warning',
          severityLabel: `Thiếu ${missingParts.length} chứng từ`,
          title: `${code}: Hồ sơ chứng từ chưa đủ để chốt sổ`,
          desc: `Còn thiếu: ${missingParts.join(', ')}. Bổ sung đầy đủ chứng từ và tệp đính kèm trước khi Hoàn thành.`,
          meta: `${typeLabel} · ${partner}`, sortDate: s.expectedDate || s.createdAt || ''
        });
      }
    }

    // 3. RULE: HÓA ĐƠN 2 ĐỢT (PROFORMA ↔ COMMERCIAL) & ĐỘ LỆCH %
    if (rules.ruleDualInvoice) {
      const policy = resolvePartnerInvoicePolicy(partnerObj);
      const pi = shpInvoices.find(i => i.type === 'ProformaInvoice');
      const ci = shpInvoices.find(i => i.type === 'CommercialInvoice');

      if (policy.dualInvoice || (pi && ci)) {
        if (pi && ci) {
          const cmp = computeDualInvoiceComparison({
            pi, ci, policy,
            fallbackQty: Number(s.totalQuantity || 0),
            fallbackVal: Number(s.totalValue || 0)
          });
          if (!cmp.isWithinTolerance) {
            const pctStr = `${cmp.qtyDiffPct >= 0 ? '+' : ''}${cmp.qtyDiffPct.toFixed(2)}%`;
            pushNotif({
              id: `dual-inv-over:${s.id}:${pi.id}:${ci.id}`,
              shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
              category: 'invoice', targetPane: 'invoices',
              severity: 'danger', severityLabel: `Lệch ${pctStr} (> ±${cmp.tolerancePercent}%)`,
              title: `${code}: Commercial Invoice vượt biên độ dung sai ±${cmp.tolerancePercent}% so với Proforma`,
              desc: `SL PI ${cmp.pi.quantity.toLocaleString('vi-VN')} kg → CI ${cmp.ci.quantity.toLocaleString('vi-VN')} kg (lệch ${pctStr}). Cần xác nhận lại trước khi thanh toán đợt 2.`,
              meta: `PI ${pi.invoiceNumber || '—'} ↔ CI ${ci.invoiceNumber || '—'}`, sortDate: ci.invoiceDate || s.createdAt || ''
            });
          }
        } else if (pi && !ci && (diffDays !== null && diffDays <= etaWarnDays + 4)) {
          pushNotif({
            id: `dual-inv-need-ci:${s.id}:${pi.id}`,
            shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
            category: 'invoice', targetPane: 'invoices',
            severity: 'warning', severityLabel: 'Chờ Commercial Invoice',
            title: `${code}: Đã đặt cọc Proforma (${pi.invoiceNumber || 'PI'}), chưa lập Commercial Invoice`,
            desc: `Đối tác ${partner} áp dụng thanh toán 2 đợt (cọc ${policy.depositPercent}%). Cần lập bản Commercial Invoice khi tàu chạy để tính chênh lệch đợt 2.`,
            meta: `${typeLabel} · 2 Hóa đơn`, sortDate: s.expectedDate || s.createdAt || ''
          });
        }
      }
    }

    // 4. RULE: SẴN SÀNG CHỐT SỔ & TỒN ĐỌNG LÂU NGÀY
    if (rules.ruleReadyAndStale) {
      if (missingParts.length === 0 && itemCount > 0 && Boolean(s.expectedDate)) {
        pushNotif({
          id: `ready-lock:${s.id}`,
          shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
          category: 'docs', targetPane: 'items',
          severity: 'info', severityLabel: 'Sẵn sàng chốt sổ',
          title: `${code}: Đã đủ 5/5 bộ chứng từ & ETA — có thể chốt sổ hoàn thành`,
          desc: `Lô ${typeLabel} (${partner}) đã đầy đủ hồ sơ hợp lệ. Kiểm tra quyết toán và chuyển sang trạng thái Hoàn thành.`,
          meta: `${typeLabel} · Đủ hồ sơ`, sortDate: s.expectedDate || s.createdAt || ''
        });
      } else if (s.createdAt) {
        const cr = new Date(s.createdAt);
        if (!Number.isNaN(cr.getTime())) {
          const ageDays = Math.floor((todayMid.getTime() - cr.getTime()) / 86400000);
          if (ageDays >= staleDays) {
            const crStr = fmtDate2(cr);
            pushNotif({
              id: `stale-shp:${s.id}:${Math.floor(ageDays / 7)}`,
              shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
              category: 'eta', targetPane: 'items',
              severity: 'warning', severityLabel: `Mở ${ageDays} ngày`,
              title: `${code}: Lô hàng mở đã ${ageDays} ngày chưa hoàn thành`,
              desc: `Lô ${typeLabel} (${partner}) tạo từ ${crStr} nhưng vẫn đang ở trạng thái mở.`,
              meta: `Tạo ${crStr}`, sortDate: s.createdAt
            });
          }
        }
      }
    }
  });

  // 5. RULE: PHÂN LUỒNG HẢI QUAN VNACCS
  if (rules.ruleCustoms) {
    allCustoms.forEach(cd => {
      const shp = shipmentMap.get(String(cd.shipmentId || '').toLowerCase());
      if (!shp) return;
      const st = String(shp.status || '').trim();
      if (st === 'Completed' || st === 'Cancelled' || st === '8' || st === '9') return;

      const isExport = String(shp.type || '').toLowerCase() === 'export';
      const shipmentType = isExport ? 'Export' : 'Import';
      const partner = isExport ? (shp.customerName || 'Khách hàng') : (shp.supplierName || 'Nhà cung cấp');
      const cdStatus = cd.status;
      const isYellow = cdStatus === 2 || String(cdStatus).toLowerCase() === 'yellow';
      const isRed = cdStatus === 3 || String(cdStatus).toLowerCase() === 'red';
      if (!isYellow && !isRed) return;

      pushNotif({
        id: `customs-channel:${cd.id}:${cdStatus}`,
        shipmentId: shp.id, shipmentCode: shp.shipmentCode || '---', shipmentType, partnerName: partner,
        category: 'customs', targetPane: 'customs',
        severity: isRed ? 'danger' : 'warning',
        severityLabel: isRed ? 'Luồng Đỏ' : 'Luồng Vàng',
        title: `${shp.shipmentCode || '---'}: Tờ khai ${cd.declarationNumber || '---'} phân ${isRed ? 'Luồng Đỏ (Kiểm hóa)' : 'Luồng Vàng (Kiểm hồ sơ)'}`,
        desc: isRed
          ? 'Hải quan yêu cầu kiểm tra thực tế hàng hóa — ưu tiên hoàn thiện chứng từ và phối hợp kiểm hóa tại cảng.'
          : 'Hải quan yêu cầu kiểm tra chi tiết hồ sơ giấy — đối chiếu Hợp đồng, Invoice, Packing List và C/O.',
        meta: cd.declarationDate ? `ĐK ${fmtDate2(cd.declarationDate)}` : 'Hải quan VNACCS',
        sortDate: cd.declarationDate || ''
      });
    });
  }

  const severityRank = { danger: 0, warning: 1, info: 2 };
  list.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
    const ra = severityRank[a.severity] ?? 9;
    const rb = severityRank[b.severity] ?? 9;
    if (ra !== rb) return ra - rb;
    return String(a.shipmentCode || '').localeCompare(String(b.shipmentCode || ''));
  });

  return list;
}

// ============================================================================
// 2. HEADER BELL BADGE UPDATER
// ============================================================================
let _lastNotifBadgeFetch = 0;
let _pendingNotifBadge = null;

if (typeof window !== 'undefined' && !window.__xnkNotifMutListener) {
  window.__xnkNotifMutListener = true;
  window.addEventListener('xnk:data-mutated', () => { _lastNotifBadgeFetch = 0; });
}

function applyNotifBadgeDom(items) {
  const badge = document.getElementById('header-notif-badge') || document.querySelector('#btn-notif .notif-badge');
  const btn = document.getElementById('btn-notif');
  if (!badge) return;
  const unread = (items || []).filter(n => !n.isRead).length;
  badge.textContent = unread > 99 ? '99+' : String(unread);
  badge.style.display = unread > 0 ? 'flex' : 'none';
  if (btn) {
    btn.title = unread > 0
      ? `Thông báo tự động (${unread} chưa đọc / ${items.length} cảnh báo)`
      : 'Thông báo tự động (Không có cảnh báo mới)';
  }
}

export async function refreshNotificationBadge(force = false, precomputedItems = null) {
  const badge = document.getElementById('header-notif-badge') || document.querySelector('#btn-notif .notif-badge');
  if (!badge) return;

  if (!getToken()) {
    badge.style.display = 'none';
    badge.textContent = '0';
    return;
  }

  if (Array.isArray(precomputedItems)) {
    _lastNotifBadgeFetch = Date.now();
    applyNotifBadgeDom(precomputedItems);
    return;
  }

  const now = Date.now();
  // Avoid firing 6 background endpoints on every tab switch (re-syncs after 120s or immediately after any write)
  if (!force && now - _lastNotifBadgeFetch < 120000) return;
  if (_pendingNotifBadge) return _pendingNotifBadge;
  _lastNotifBadgeFetch = now;

  _pendingNotifBadge = (async () => {
    try {
      const items = await computeSystemNotifications();
      applyNotifBadgeDom(items);
    } catch {}
  })().finally(() => {
    _pendingNotifBadge = null;
  });
  return _pendingNotifBadge;
}
window.refreshNotificationBadge = refreshNotificationBadge;

// ============================================================================
// 3. OPERATIONS TRIAGE INBOX WORKSPACE (/system-notifications)
// ============================================================================
let activeKeyCleanup = null;

export async function renderNotificationsPage(container) {
  if (typeof activeKeyCleanup === 'function') {
    activeKeyCleanup();
    activeKeyCleanup = null;
  }

  container.innerHTML = `
    <div class="ntx-workspace" aria-busy="true">
      <div class="ntx-empty">
        <div class="spinner"></div>
        <span class="ntx-empty-sub">Đang quét tự động dữ liệu Lô hàng, Bộ chứng từ, Hóa đơn &amp; Hải quan VNACCS...</span>
      </div>
    </div>
  `;

  let allNotifsWithSnooze = [];
  let lastScanTime = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  const loadData = async () => {
    allNotifsWithSnooze = await computeSystemNotifications({ includeSnoozed: true });
    lastScanTime = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  try {
    await loadData();
  } catch (err) {
    container.innerHTML = `
      <div class="ntx-workspace">
        <div class="ntx-empty">
          <strong class="ntx-empty-title" style="color:var(--amis-red);">Không thể tải trung tâm thông báo</strong>
          <span class="ntx-empty-sub">${esc(err?.message || 'Kết nối máy chủ API bị gián đoạn.')}</span>
          <button type="button" class="uwx-btn uwx-btn-primary" id="ntxRetryBtn">Thử tải lại</button>
        </div>
      </div>
    `;
    document.getElementById('ntxRetryBtn')?.addEventListener('click', () => renderNotificationsPage(container));
    return;
  }

  const state = {
    scope: 'all',       // 'all' | 'unread' | 'pinned' | 'eta' | 'docs' | 'customs' | 'invoice' | 'snoozed'
    severity: 'all',    // 'all' | 'danger' | 'warning' | 'info'
    flow: 'ALL',        // 'ALL' | 'Import' | 'Export'
    viewMode: 'list',   // 'list' | 'grouped'
    search: '',
    activeId: null,
    selectedIds: new Set()
  };

  const catMeta = {
    eta:     { label: 'Lịch tàu & ETA',       icon: 'ship' },
    docs:    { label: 'Chứng từ & chốt sổ',   icon: 'file-text' },
    customs: { label: 'Hải quan VNACCS',      icon: 'shield-alert' },
    invoice: { label: 'Hóa đơn 2 đợt (PI/CI)', icon: 'receipt' }
  };

  const stripCodePrefix = (n) => {
    const prefix = String(n.shipmentCode || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return String(n.title || '').replace(new RegExp(`^${prefix}:\\s*`), '') || n.title || '';
  };

  const openAlertTarget = (n, overridePane = null) => {
    const readSet = getIdSet(READ_KEY);
    readSet.add(n.id);
    saveIdSet(READ_KEY, readSet);
    refreshNotificationBadge(true);
    const pane = overridePane || n.targetPane;
    if (pane) sessionStorage.setItem('xnk_sd_target_pane', pane);
    sessionStorage.setItem('xnk_shipment_return_tab', 'system-notifications');
    if (n.shipmentId) window.appNavigateTo?.('shipment-detail', n.shipmentId);
    else window.appNavigateTo?.('shipments');
  };

  const exportAlertsExcel = (rows) => {
    if (!rows.length) {
      toast('Không có cảnh báo nào để xuất Excel', 'warning');
      return;
    }
    if (!window.XLSX) {
      toast('Chưa tải được thư viện SheetJS', 'error');
      return;
    }
    const data = rows.map((n, idx) => ({
      'STT': idx + 1,
      'Mã lô hàng': n.shipmentCode || '',
      'Loại hình': n.shipmentType === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu',
      'Đối tác': n.partnerName || '',
      'Nhóm cảnh báo': catMeta[n.category]?.label || n.category,
      'Mức độ': n.severity === 'danger' ? 'Khẩn cấp' : n.severity === 'warning' ? 'Cảnh báo' : 'Thông tin',
      'Nhãn': n.severityLabel || '',
      'Nội dung': n.title || '',
      'Chi tiết xử lý': n.desc || '',
      'Trạng thái đọc': n.isRead ? 'Đã đọc' : 'Chưa đọc',
      'Đã ghim': n.isPinned ? 'Có' : ''
    }));
    const wb = window.XLSX.utils.book_new();
    const ws = window.XLSX.utils.json_to_sheet(data);
    ws['!cols'] = [
      { wch: 5 }, { wch: 18 }, { wch: 12 }, { wch: 28 }, { wch: 22 },
      { wch: 12 }, { wch: 20 }, { wch: 44 }, { wch: 52 }, { wch: 12 }, { wch: 9 }
    ];
    window.XLSX.utils.book_append_sheet(wb, ws, 'CanhBaoXNK');
    window.XLSX.writeFile(wb, `IMEX_ThongBao_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast(`Đã xuất ${rows.length} cảnh báo ra Excel!`, 'success');
  };

  const openRulesDrawer = () => {
    const r = getNotificationRules();
    const bodyHtml = `
      <form id="ntfxRulesForm" class="sdw-form" autocomplete="off">
        <div class="sdw-section">
          <div class="sdw-section-head">
            <span class="sdw-section-title">1. Ngưỡng thời gian cảnh báo</span>
            <span class="sdw-section-sub">Áp dụng tức thì cho cả Chuông thông báo &amp; Dashboard</span>
          </div>
          <div class="sdw-grid-2">
            <div class="sdw-field">
              <label class="sdw-label" for="ruleEtaDays">Nhắc trước ngày cập cảng ETA (ngày)</label>
              <input type="number" id="ruleEtaDays" class="sdw-input" min="1" max="30" value="${esc(r.etaWarnDays)}" required>
            </div>
            <div class="sdw-field">
              <label class="sdw-label" for="ruleStaleDays">Cảnh báo lô mở quá lâu (ngày)</label>
              <input type="number" id="ruleStaleDays" class="sdw-input" min="3" max="120" value="${esc(r.staleDays)}" required>
            </div>
          </div>
        </div>

        <div class="sdw-section">
          <div class="sdw-section-head">
            <span class="sdw-section-title">2. Bật / tắt các nhóm quy tắc quét tự động</span>
            <span class="sdw-section-sub">Tùy chỉnh theo quy trình vận hành thực tế</span>
          </div>
          <div style="display:flex; flex-direction:column; gap:8px;">
            <label class="ntx-rule-card">
              <div class="ntx-rule-info">
                <span class="ntx-rule-name">Lịch tàu &amp; ETA cập cảng</span>
                <span class="ntx-rule-desc">Quét lô quá ETA, cập cảng hôm nay, sắp cập cảng hoặc thiếu ETA.</span>
              </div>
              <input type="checkbox" id="chkRuleEta" class="ntx-switch" ${r.ruleEta ? 'checked' : ''}>
            </label>

            <label class="ntx-rule-card">
              <div class="ntx-rule-info">
                <span class="ntx-rule-name">Hồ sơ &amp; Bộ 5 chứng từ chốt sổ</span>
                <span class="ntx-rule-desc">Kiểm tra thiếu Hợp đồng, Invoice, Packing List, B/L, TKHQ hoặc thiếu tệp đính kèm.</span>
              </div>
              <input type="checkbox" id="chkRuleDocs" class="ntx-switch" ${r.ruleDocs ? 'checked' : ''}>
            </label>

            <label class="ntx-rule-card">
              <div class="ntx-rule-info">
                <span class="ntx-rule-name">Phân luồng Hải quan VNACCS</span>
                <span class="ntx-rule-desc">Nhắc ưu tiên tờ khai bị phân Luồng Đỏ (kiểm hóa) và Luồng Vàng (kiểm hồ sơ).</span>
              </div>
              <input type="checkbox" id="chkRuleCustoms" class="ntx-switch" ${r.ruleCustoms ? 'checked' : ''}>
            </label>

            <label class="ntx-rule-card">
              <div class="ntx-rule-info">
                <span class="ntx-rule-name">Hóa đơn 2 đợt (Proforma ↔ Commercial)</span>
                <span class="ntx-rule-desc">Cảnh báo khẩn khi Commercial Invoice vượt biên độ ±x% so với Proforma hoặc còn thiếu CI.</span>
              </div>
              <input type="checkbox" id="chkRuleDual" class="ntx-switch" ${r.ruleDualInvoice ? 'checked' : ''}>
            </label>

            <label class="ntx-rule-card">
              <div class="ntx-rule-info">
                <span class="ntx-rule-name">Sẵn sàng chốt sổ &amp; Lô tồn đọng lâu</span>
                <span class="ntx-rule-desc">Nhắc các lô đã đủ 5/5 bộ chứng từ để chốt sổ và lô mở quá số ngày quy định.</span>
              </div>
              <input type="checkbox" id="chkRuleReady" class="ntx-switch" ${r.ruleReadyAndStale ? 'checked' : ''}>
            </label>
          </div>
        </div>
      </form>
    `;

    const footerHtml = `
      <div class="sdw-footer-left">Cài đặt được lưu tự động cho phiên làm việc của bạn</div>
      <div class="sdw-footer-right">
        <button type="button" class="uwx-btn" id="ntfxRulesCancel">Đóng</button>
        <button type="submit" form="ntfxRulesForm" class="uwx-btn uwx-btn-primary">
          <i data-lucide="check"></i><span>Lưu &amp; Quét lại</span>
        </button>
      </div>
    `;

    openDrawer(
      `<span class="sdw-badge">Cấu hình</span><span>Quy tắc Thông báo tự động</span>`,
      bodyHtml,
      footerHtml,
      '580px'
    );
    refreshIcons();

    document.getElementById('ntfxRulesCancel')?.addEventListener('click', () => closeModal());
    document.getElementById('ntfxRulesForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nextRules = {
        etaWarnDays: Math.max(1, Math.min(30, Number(document.getElementById('ruleEtaDays')?.value || 3))),
        staleDays: Math.max(3, Math.min(120, Number(document.getElementById('ruleStaleDays')?.value || 14))),
        ruleEta: Boolean(document.getElementById('chkRuleEta')?.checked),
        ruleDocs: Boolean(document.getElementById('chkRuleDocs')?.checked),
        ruleCustoms: Boolean(document.getElementById('chkRuleCustoms')?.checked),
        ruleDualInvoice: Boolean(document.getElementById('chkRuleDual')?.checked),
        ruleReadyAndStale: Boolean(document.getElementById('chkRuleReady')?.checked)
      };
      saveNotificationRules(nextRules);
      closeModal();
      toast('Đã cập nhật quy tắc quét cảnh báo tự động', 'success');
      await loadData();
      draw();
    });
  };

  let lastFiltered = [];

  const toggleRead = (id) => {
    const set = getIdSet(READ_KEY);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    saveIdSet(READ_KEY, set);
    draw();
  };

  const togglePin = (id) => {
    const set = getIdSet(PIN_KEY);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    saveIdSet(PIN_KEY, set);
    draw();
  };

  const snoozeOne = (id) => {
    const map = getSnoozeMap();
    map[id] = Date.now() + 24 * 3600 * 1000;
    saveSnoozeMap(map);
    toast('Đã tạm ẩn cảnh báo này trong 24 giờ', 'info');
    draw();
  };

  const unsnoozeOne = (id) => {
    const map = getSnoozeMap();
    delete map[id];
    saveSnoozeMap(map);
    toast('Đã khôi phục cảnh báo', 'success');
    draw();
  };

  const draw = () => {
    const readSet = getIdSet(READ_KEY);
    const pinSet = getIdSet(PIN_KEY);
    const snoozeMap = getSnoozeMap();
    const nowMs = Date.now();

    allNotifsWithSnooze = allNotifsWithSnooze.map(n => ({
      ...n,
      isRead: readSet.has(n.id),
      isPinned: pinSet.has(n.id),
      isSnoozed: Number(snoozeMap[n.id] || 0) > nowMs
    }));

    const activeList = allNotifsWithSnooze.filter(n => !n.isSnoozed);
    const snoozedList = allNotifsWithSnooze.filter(n => n.isSnoozed);

    const counts = {
      all: activeList.length,
      unread: activeList.filter(n => !n.isRead).length,
      pinned: activeList.filter(n => n.isPinned).length,
      danger: activeList.filter(n => n.severity === 'danger').length,
      eta: activeList.filter(n => n.category === 'eta').length,
      docs: activeList.filter(n => n.category === 'docs').length,
      customs: activeList.filter(n => n.category === 'customs').length,
      invoice: activeList.filter(n => n.category === 'invoice').length,
      snoozed: snoozedList.length
    };

    const badge = document.getElementById('header-notif-badge') || document.querySelector('#btn-notif .notif-badge');
    if (badge) {
      badge.textContent = counts.unread > 99 ? '99+' : String(counts.unread);
      badge.style.display = counts.unread > 0 ? 'flex' : 'none';
    }

    const baseSource = state.scope === 'snoozed' ? snoozedList : activeList;
    const q = state.search.trim().toLowerCase();

    const filtered = baseSource.filter(n => {
      if (state.scope === 'unread' && n.isRead) return false;
      if (state.scope === 'pinned' && !n.isPinned) return false;
      if (['eta', 'docs', 'customs', 'invoice'].includes(state.scope) && n.category !== state.scope) return false;
      if (state.severity !== 'all' && n.severity !== state.severity) return false;
      if (state.flow !== 'ALL' && n.shipmentType !== state.flow) return false;
      if (q) {
        const hay = `${n.shipmentCode} ${n.partnerName || ''} ${n.title} ${n.desc} ${n.severityLabel} ${n.meta}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    lastFiltered = filtered;

    // Ensure valid active inspected item
    if (!state.activeId || !filtered.some(n => n.id === state.activeId)) {
      state.activeId = filtered[0]?.id || null;
    }
    const activeItem = filtered.find(n => n.id === state.activeId) || null;

    // Prune invalid bulk selections
    const visIdSet = new Set(filtered.map(n => n.id));
    for (const sid of Array.from(state.selectedIds)) {
      if (!visIdSet.has(sid)) state.selectedIds.delete(sid);
    }
    const selCount = state.selectedIds.size;
    const allVisChecked = filtered.length > 0 && filtered.every(n => state.selectedIds.has(n.id));

    const renderTriageRow = (n) => {
      const cleanTitle = stripCodePrefix(n);
      const isSel = state.selectedIds.has(n.id);
      const isAct = state.activeId === n.id;
      const isExp = n.shipmentType === 'Export';
      return `
        <article class="ntx-row ${n.isRead ? 'is-read-dim' : ''} ${isAct ? 'is-active' : ''}" data-nid="${esc(n.id)}" tabindex="0">
          <div class="ntx-row-lead">
            <input type="checkbox" class="ntx-row-chk" value="${esc(n.id)}" ${isSel ? 'checked' : ''} aria-label="Chọn cảnh báo">
            <span class="ntx-sev-dot sev-${esc(n.severity)}" title="${esc(n.severityLabel)}"></span>
          </div>

          <div class="ntx-row-main">
            <div class="ntx-row-top">
              ${!n.isRead ? `<span class="ntx-unread-dot" title="Chưa đọc"></span>` : ''}
              <span class="ntx-row-title">${esc(cleanTitle)}</span>
              ${n.isPinned ? `<span class="ntx-pin-mark" title="Đã ghim ưu tiên"><i data-lucide="pin"></i></span>` : ''}
            </div>
            <div class="ntx-row-desc">${esc(n.desc)}</div>
            <div class="ntx-row-meta">
              <span class="ntx-code">${esc(n.shipmentCode)}</span>
              <span class="ntx-flow ${isExp ? 'is-exp' : 'is-imp'}">${isExp ? 'Xuất' : 'Nhập'}</span>
              <span class="ntx-partner-txt" title="${esc(n.partnerName || '')}">${esc(n.partnerName || '')}</span>
              <span class="ntx-sev-tag sev-${esc(n.severity)}">${esc(n.severityLabel)}</span>
            </div>
          </div>

          <div class="ntx-row-acts">
            <button type="button" class="ntx-mini-btn ${n.isPinned ? 'is-pinned' : ''}" data-act-pin="${esc(n.id)}" title="${n.isPinned ? 'Bỏ ghim' : 'Ghim ưu tiên (P)'}">
              <i data-lucide="pin"></i>
            </button>
            <button type="button" class="ntx-mini-btn" data-act-read="${esc(n.id)}" title="${n.isRead ? 'Đánh dấu chưa đọc (E)' : 'Đánh dấu đã đọc (E)'}">
              <i data-lucide="${n.isRead ? 'mail' : 'mail-open'}"></i>
            </button>
            ${n.isSnoozed ? `
              <button type="button" class="ntx-mini-btn" data-act-unsnooze="${esc(n.id)}" title="Khôi phục cảnh báo">
                <i data-lucide="rotate-ccw"></i>
              </button>
            ` : `
              <button type="button" class="ntx-mini-btn" data-act-snooze="${esc(n.id)}" title="Tạm ẩn 24 giờ (S)">
                <i data-lucide="bell-off"></i>
              </button>
            `}
          </div>
        </article>
      `;
    };

    const renderGroupedList = () => {
      const groups = new Map();
      filtered.forEach(n => {
        const key = n.shipmentId || n.shipmentCode || 'other';
        if (!groups.has(key)) {
          groups.set(key, {
            shipmentId: n.shipmentId,
            shipmentCode: n.shipmentCode,
            shipmentType: n.shipmentType,
            partnerName: n.partnerName,
            items: []
          });
        }
        groups.get(key).items.push(n);
      });

      return Array.from(groups.values()).map(g => {
        const isExp = g.shipmentType === 'Export';
        const dangerCnt = g.items.filter(x => x.severity === 'danger').length;
        return `
          <div class="ntx-grp-block">
            <div class="ntx-grp-head">
              <div class="ntx-grp-title">
                <span class="ntx-code">${esc(g.shipmentCode)}</span>
                <span class="ntx-flow ${isExp ? 'is-exp' : 'is-imp'}">${isExp ? 'Xuất khẩu' : 'Nhập khẩu'}</span>
                <span class="ntx-grp-partner" title="${esc(g.partnerName || '')}">${esc(g.partnerName || '')}</span>
                <span class="ntx-sev-tag ${dangerCnt > 0 ? 'sev-danger' : 'sev-warning'}">${g.items.length} cảnh báo</span>
              </div>
              <button type="button" class="uwx-btn uwx-btn-xs" data-group-open="${esc(g.shipmentId)}">
                <span>Mở lô</span>
                <i data-lucide="arrow-up-right"></i>
              </button>
            </div>
            <div>${g.items.map(renderTriageRow).join('')}</div>
          </div>
        `;
      }).join('');
    };

    const renderInspectorHtml = () => {
      const rules = getNotificationRules();
      if (!activeItem) {
        const enabledRules = [
          rules.ruleEta ? `ETA (trước ${rules.etaWarnDays}N)` : null,
          rules.ruleDocs ? 'Bộ 5 chứng từ' : null,
          rules.ruleCustoms ? 'Phân luồng VNACCS' : null,
          rules.ruleDualInvoice ? 'Hóa đơn 2 đợt PI/CI' : null,
          rules.ruleReadyAndStale ? `Lô mở > ${rules.staleDays}N` : null
        ].filter(Boolean);

        return `
          <div class="ntx-empty">
            <span class="ntx-empty-ico"><i data-lucide="shield-check"></i></span>
            <strong class="ntx-empty-title">${counts.all === 0 ? 'Toàn bộ lô hàng đang ở trạng thái an toàn' : 'Không có cảnh báo nào được chọn'}</strong>
            <span class="ntx-empty-sub">
              ${counts.all === 0
                ? 'Không phát hiện rủi ro ETA, thiếu chứng từ hay bất thường tờ khai hải quan theo các quy tắc đang bật.'
                : 'Chọn một dòng cảnh báo bên trái hoặc đặt lại bộ lọc để xem chi tiết xử lý trực tiếp.'}
            </span>
            <div class="ntx-rules-pills">
              ${enabledRules.map(lbl => `<span class="ntx-rule-pill">${esc(lbl)}</span>`).join('')}
            </div>
            <div style="margin-top:6px;">
              <button type="button" class="uwx-btn" id="ntxEmptyRulesBtn">
                <i data-lucide="sliders-horizontal"></i><span>Cấu hình quy tắc quét</span>
              </button>
            </div>
          </div>
        `;
      }

      const cm = catMeta[activeItem.category] || { label: 'Nghiệp vụ', icon: 'bell' };
      const cleanTitle = stripCodePrefix(activeItem);
      const isExp = activeItem.shipmentType === 'Export';
      const checklist = activeItem.docsChecklist || [];
      const doneDocs = checklist.filter(d => d.done).length;
      const relatedAlerts = activeList.filter(x => x.shipmentId && x.shipmentId === activeItem.shipmentId && x.id !== activeItem.id);
      const targetPaneName = PANE_LABEL[activeItem.targetPane] || 'Hồ sơ';

      let etaDisplay = 'Chưa cập nhật ETA';
      if (activeItem.etaDateStr) {
        if (activeItem.etaDiffDays === 0) etaDisplay = `${activeItem.etaDateStr} · Hôm nay`;
        else if (activeItem.etaDiffDays === 1) etaDisplay = `${activeItem.etaDateStr} · Ngày mai (Còn 1N)`;
        else if (activeItem.etaDiffDays < 0) etaDisplay = `${activeItem.etaDateStr} · Quá ${Math.abs(activeItem.etaDiffDays)} ngày`;
        else if (typeof activeItem.etaDiffDays === 'number') etaDisplay = `${activeItem.etaDateStr} · Còn ${activeItem.etaDiffDays} ngày`;
        else etaDisplay = activeItem.etaDateStr;
      }

      return `
        <div class="ntx-insp-scroll">
          <!-- Inspector Primary Context Card -->
          <div class="ntx-insp-card">
            <div class="ntx-insp-badges">
              <div class="ntx-insp-badges-left">
                <span class="ntx-sev-tag sev-${esc(activeItem.severity)}">${esc(activeItem.severityLabel)}</span>
                <span class="ntx-flow ${isExp ? 'is-exp' : 'is-imp'}">${isExp ? 'Xuất khẩu' : 'Nhập khẩu'}</span>
                <span class="ntx-insp-cat"><i data-lucide="${cm.icon}"></i><span>${esc(cm.label)}</span></span>
              </div>
              ${activeItem.isPinned ? `<span class="ntx-sev-tag sev-warning">Đã ghim</span>` : ''}
            </div>

            <h2 class="ntx-insp-title">${esc(cleanTitle)}</h2>
            <p class="ntx-insp-desc">${esc(activeItem.desc)}</p>

            <div class="ntx-insp-kv-grid">
              <div class="ntx-insp-kv">
                <span class="ntx-insp-k">Mã lô hàng</span>
                <button type="button" class="ntx-ship-link" id="ntxInspGotoShip" title="Mở hồ sơ chi tiết lô hàng">
                  <span>${esc(activeItem.shipmentCode)}</span>
                  <i data-lucide="arrow-up-right"></i>
                </button>
              </div>
              <div class="ntx-insp-kv">
                <span class="ntx-insp-k">Lịch tàu (ETA)</span>
                <span class="ntx-insp-v" style="font-family:var(--font-mono);">${esc(etaDisplay)}</span>
              </div>
              <div class="ntx-insp-kv" style="grid-column: 1 / -1;">
                <span class="ntx-insp-k">${isExp ? 'Khách hàng (Consignee)' : 'Nhà cung cấp (Shipper)'}</span>
                <span class="ntx-insp-v" title="${esc(activeItem.partnerName || '')}">${esc(activeItem.partnerName || '—')}</span>
              </div>
            </div>
          </div>

          <!-- Interactive 5-Document Readiness Checklist -->
          ${checklist.length > 0 ? `
            <div class="ntx-insp-card">
              <div class="ntx-sec-head">
                <span class="ntx-sec-title">Tiến độ bộ 5 chứng từ chốt sổ</span>
                <span class="ntx-sec-progress">${doneDocs}/${checklist.length} hoàn tất</span>
              </div>
              <div class="ntx-checklist">
                ${checklist.map(c => `
                  <button type="button" class="ntx-chk-item" data-insp-pane="${esc(c.pane)}" title="Bấm để mở thẳng tab ${esc(c.label)} trong lô hàng">
                    <span class="ntx-chk-left">
                      <span class="ntx-chk-ico ${c.done ? 'is-ok' : 'is-miss'}">
                        <i data-lucide="${c.done ? 'check' : 'alert-circle'}"></i>
                      </span>
                      <span>${esc(c.label)}</span>
                    </span>
                    <span class="ntx-chk-right ${c.done ? 'is-ok' : 'is-miss'}">
                      <span>${esc(c.note)}</span>
                      <i data-lucide="chevron-right" style="width:13px;height:13px;"></i>
                    </span>
                  </button>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <!-- Related Alerts on Same Shipment -->
          ${relatedAlerts.length > 0 ? `
            <div class="ntx-insp-card">
              <div class="ntx-sec-head">
                <span class="ntx-sec-title">Cảnh báo khác cùng lô ${esc(activeItem.shipmentCode)}</span>
                <span class="ntx-sec-progress">${relatedAlerts.length} mục</span>
              </div>
              <div class="ntx-related-list">
                ${relatedAlerts.map(r => `
                  <button type="button" class="ntx-related-btn" data-select-nid="${esc(r.id)}">
                    <span class="ntx-related-left">
                      <span class="ntx-sev-dot sev-${esc(r.severity)}"></span>
                      <span class="ntx-related-txt">${esc(stripCodePrefix(r))}</span>
                    </span>
                    <span class="ntx-sev-tag sev-${esc(r.severity)}">${esc(r.severityLabel)}</span>
                  </button>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>

        <!-- Sticky Inspector Action Footer -->
        <div class="ntx-insp-foot">
          <div class="ntx-insp-foot-acts">
            <button type="button" class="uwx-btn uwx-btn-xs" id="ntxInspToggleRead" title="Phím tắt: E">
              <i data-lucide="${activeItem.isRead ? 'mail' : 'mail-open'}"></i>
              <span>${activeItem.isRead ? 'Chưa đọc' : 'Đã đọc'}</span>
            </button>
            <button type="button" class="uwx-btn uwx-btn-xs" id="ntxInspTogglePin" title="Phím tắt: P">
              <i data-lucide="pin"></i>
              <span>${activeItem.isPinned ? 'Bỏ ghim' : 'Ghim'}</span>
            </button>
            ${activeItem.isSnoozed ? `
              <button type="button" class="uwx-btn uwx-btn-xs" id="ntxInspUnsnooze">
                <i data-lucide="rotate-ccw"></i><span>Khôi phục</span>
              </button>
            ` : `
              <button type="button" class="uwx-btn uwx-btn-xs" id="ntxInspSnooze" title="Phím tắt: S">
                <i data-lucide="bell-off"></i><span>Ẩn 24h</span>
              </button>
            `}
          </div>
          <button type="button" class="uwx-btn uwx-btn-primary" id="ntxInspOpenPrimary" title="Phím tắt: Enter">
            <span>Mở tab ${esc(targetPaneName)}</span>
            <i data-lucide="arrow-right"></i>
          </button>
        </div>
      `;
    };

    const scopeTabs = [
      { key: 'all',     label: 'Tất cả',          cnt: counts.all },
      { key: 'unread',  label: 'Chưa đọc',        cnt: counts.unread, alert: counts.unread > 0 },
      { key: 'pinned',  label: 'Đã ghim',         cnt: counts.pinned },
      { key: 'eta',     label: 'Lịch tàu & ETA',  cnt: counts.eta },
      { key: 'docs',    label: 'Chứng từ',        cnt: counts.docs },
      { key: 'customs', label: 'Hải quan VNACCS', cnt: counts.customs },
      { key: 'invoice', label: 'PI / CI',         cnt: counts.invoice },
      { key: 'snoozed', label: 'Tạm ẩn',          cnt: counts.snoozed }
    ];

    container.innerHTML = `
      <div class="ntx-workspace">
        <!-- 1. SINGLE-ROW TRIAGE COMMAND BAR -->
        <header class="ntx-topbar">
          <div class="ntx-top-left">
            <span class="ntx-live-pill" title="Quét trực tiếp từ PostgreSQL">
              <span class="ntx-live-dot"></span>
              <span>Quét ${esc(lastScanTime)}</span>
            </span>

            <div class="ntx-metrics-bar" aria-label="Bộ lọc nhanh chỉ số cảnh báo">
              <button type="button" class="ntx-metric-chip ${state.scope === 'unread' && state.severity === 'all' ? 'is-active' : ''}" data-quick-scope="unread">
                <span class="ntx-metric-dot is-ocean"></span>
                <strong>${counts.unread}</strong><span>Chưa đọc</span>
              </button>
              <button type="button" class="ntx-metric-chip ${counts.danger > 0 ? 'is-danger-has' : ''} ${state.severity === 'danger' ? 'is-active' : ''}" data-quick-sev="danger">
                <span class="ntx-metric-dot is-danger"></span>
                <strong>${counts.danger}</strong><span>Khẩn cấp</span>
              </button>
              <button type="button" class="ntx-metric-chip ${state.scope === 'eta' ? 'is-active' : ''}" data-quick-scope="eta">
                <span class="ntx-metric-dot is-amber"></span>
                <strong>${counts.eta}</strong><span>Lịch tàu/ETA</span>
              </button>
              <button type="button" class="ntx-metric-chip ${state.scope === 'docs' ? 'is-active' : ''}" data-quick-scope="docs">
                <span class="ntx-metric-dot is-teal"></span>
                <strong>${counts.docs}</strong><span>Chứng từ</span>
              </button>
            </div>
          </div>

          <div class="ntx-top-right">
            <div class="ntx-seg" role="group" aria-label="Chế độ xem">
              <button type="button" class="ntx-seg-btn ${state.viewMode === 'list' ? 'active' : ''}" data-vmode="list">Danh sách</button>
              <button type="button" class="ntx-seg-btn ${state.viewMode === 'grouped' ? 'active' : ''}" data-vmode="grouped">Theo lô</button>
            </div>

            <div class="uwx-search ntx-search">
              <i data-lucide="search"></i>
              <input type="text" id="ntxSearchInput" value="${esc(state.search)}" placeholder="Tìm mã lô, đối tác, chứng từ..." autocomplete="off">
            </div>

            <button type="button" class="uwx-btn" id="ntxBtnRules" title="Cấu hình quy tắc quét tự động">
              <i data-lucide="sliders-horizontal"></i>
              <span>Quy tắc quét</span>
            </button>

            <button type="button" class="uwx-btn uwx-btn-primary" id="ntxMarkAllRead" ${counts.unread === 0 ? 'disabled' : ''}>
              <i data-lucide="check-check"></i>
              <span>Đọc tất cả</span>
            </button>

            <button type="button" class="uwx-btn" id="ntxBtnExport" title="Xuất danh sách cảnh báo ra Excel">
              <i data-lucide="file-spreadsheet"></i>
              <span>Xuất Excel</span>
            </button>

            <button type="button" class="uwx-btn uwx-btn-icon" id="ntxBtnRefresh" title="Quét lại dữ liệu mới nhất">
              <i data-lucide="refresh-cw"></i>
            </button>
          </div>
        </header>

        <!-- 2. HORIZONTAL SCOPE TABS & RECESSED SEVERITY FILTER -->
        <div class="ntx-subbar">
          <nav class="ntx-tabs" role="tablist" aria-label="Phân nhóm cảnh báo">
            ${scopeTabs.map(t => `
              <button type="button" role="tab" aria-selected="${state.scope === t.key ? 'true' : 'false'}"
                class="ntx-tab ${state.scope === t.key ? 'active' : ''} ${t.cnt === 0 ? 'is-zero' : ''}" data-scope="${t.key}">
                <span>${esc(t.label)}</span>
                <span class="ntx-tab-cnt ${t.alert ? 'is-alert' : ''}">${t.cnt}</span>
              </button>
            `).join('')}
          </nav>

          <div class="ntx-sub-right">
            <div class="ntx-seg" role="group" aria-label="Lọc mức độ cảnh báo">
              <button type="button" class="ntx-seg-btn ${state.severity === 'all' ? 'active' : ''}" data-sev="all">Mọi mức độ</button>
              <button type="button" class="ntx-seg-btn ${state.severity === 'danger' ? 'active' : ''}" data-sev="danger">Khẩn cấp</button>
              <button type="button" class="ntx-seg-btn ${state.severity === 'warning' ? 'active' : ''}" data-sev="warning">Cảnh báo</button>
              <button type="button" class="ntx-seg-btn ${state.severity === 'info' ? 'active' : ''}" data-sev="info">Thông tin</button>
            </div>

            <select id="ntxFlowSel" class="uwx-select ntx-flow-sel" aria-label="Lọc loại hình XNK">
              <option value="ALL" ${state.flow === 'ALL' ? 'selected' : ''}>Mọi loại hình</option>
              <option value="Import" ${state.flow === 'Import' ? 'selected' : ''}>Nhập khẩu</option>
              <option value="Export" ${state.flow === 'Export' ? 'selected' : ''}>Xuất khẩu</option>
            </select>
          </div>
        </div>

        <!-- 3. SPLIT-PANE TRIAGE STREAM (LEFT) + LIVE INSPECTOR (RIGHT) -->
        <div class="ntx-split">
          <section class="ntx-stream-pane" aria-label="Danh sách cảnh báo">
            <div class="ntx-stream-head">
              <label class="ntx-check-all">
                <input type="checkbox" id="ntxCheckAll" ${allVisChecked ? 'checked' : ''} ${filtered.length === 0 ? 'disabled' : ''}>
                <span>${selCount > 0 ? `Đã chọn ${selCount}/${filtered.length}` : `Danh sách (${filtered.length})`}</span>
              </label>

              ${selCount > 0 ? `
                <div class="ntx-bulk-bar">
                  <button type="button" class="uwx-btn uwx-btn-xs" id="ntxBulkRead"><i data-lucide="mail-open"></i><span>Đã đọc</span></button>
                  <button type="button" class="uwx-btn uwx-btn-xs" id="ntxBulkUnread"><i data-lucide="mail"></i><span>Chưa đọc</span></button>
                  ${state.scope === 'snoozed'
                    ? `<button type="button" class="uwx-btn uwx-btn-xs" id="ntxBulkUnsnooze"><i data-lucide="rotate-ccw"></i><span>Khôi phục</span></button>`
                    : `<button type="button" class="uwx-btn uwx-btn-xs" id="ntxBulkSnooze"><i data-lucide="bell-off"></i><span>Ẩn 24h</span></button>`}
                  <button type="button" class="uwx-btn uwx-btn-xs" id="ntxClearSel">Bỏ chọn</button>
                </div>
              ` : `
                <div class="ntx-kbd-hint" title="Phím tắt điều hành nhanh">
                  <span><span class="ntx-kbd">↑↓</span> chọn</span>
                  <span><span class="ntx-kbd">E</span> đọc</span>
                  <span><span class="ntx-kbd">P</span> ghim</span>
                  <span><span class="ntx-kbd">Enter</span> mở</span>
                </div>
              `}
            </div>

            <div class="ntx-stream-scroll">
              ${filtered.length === 0 ? `
                <div class="ntx-empty">
                  <span class="ntx-empty-ico"><i data-lucide="check-circle-2"></i></span>
                  <strong class="ntx-empty-title">
                    ${state.scope === 'snoozed'
                      ? 'Không có cảnh báo nào đang tạm ẩn'
                      : counts.all === 0
                        ? 'Inbox Zero — Mọi lô hàng đều ổn định'
                        : 'Không có thông báo khớp bộ lọc'}
                  </strong>
                  <span class="ntx-empty-sub">
                    ${counts.all === 0
                      ? 'Tất cả lô hàng đang mở đều đã đủ ETA, đủ chứng từ và không có bất thường.'
                      : 'Thử chuyển tab phân nhóm hoặc đặt lại bộ lọc để xem các cảnh báo khác.'}
                  </span>
                  ${counts.all > 0 ? `<button type="button" class="uwx-btn uwx-btn-xs" id="ntxResetFilter">Đặt lại bộ lọc</button>` : ''}
                </div>
              ` : (state.viewMode === 'grouped' ? renderGroupedList() : filtered.map(renderTriageRow).join(''))}
            </div>

            <div class="ntx-stream-foot">
              <span>Hiển thị <strong>${filtered.length}</strong> / ${baseSource.length} cảnh báo</span>
              <span>Chọn dòng để xem chi tiết · Nhấp đúp để mở hồ sơ lô</span>
            </div>
          </section>

          <aside class="ntx-inspector-pane" aria-label="Bảng chi tiết và xử lý trực tiếp">
            ${renderInspectorHtml()}
          </aside>
        </div>
      </div>
    `;

    refreshIcons();

    // ── Event Binding ────────────────────────────────────────────────────────
    container.querySelectorAll('[data-quick-scope]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sc = btn.getAttribute('data-quick-scope') || 'all';
        state.scope = (state.scope === sc && state.severity === 'all') ? 'all' : sc;
        state.severity = 'all';
        state.selectedIds.clear();
        draw();
      });
    });

    container.querySelectorAll('[data-quick-sev]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sv = btn.getAttribute('data-quick-sev') || 'all';
        state.scope = 'all';
        state.severity = state.severity === sv ? 'all' : sv;
        state.selectedIds.clear();
        draw();
      });
    });

    container.querySelectorAll('[data-scope]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.scope = btn.getAttribute('data-scope') || 'all';
        state.selectedIds.clear();
        draw();
      });
    });

    container.querySelectorAll('[data-sev]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.severity = btn.getAttribute('data-sev') || 'all';
        draw();
      });
    });

    container.querySelectorAll('[data-vmode]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.viewMode = btn.getAttribute('data-vmode') || 'list';
        draw();
      });
    });

    document.getElementById('ntxFlowSel')?.addEventListener('change', (e) => {
      state.flow = e.target.value || 'ALL';
      draw();
    });

    const searchEl = document.getElementById('ntxSearchInput');
    searchEl?.addEventListener('input', (e) => {
      state.search = e.target.value;
      const pos = e.target.selectionStart;
      draw();
      const next = document.getElementById('ntxSearchInput');
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    });

    document.getElementById('ntxResetFilter')?.addEventListener('click', () => {
      state.scope = 'all';
      state.severity = 'all';
      state.flow = 'ALL';
      state.search = '';
      state.selectedIds.clear();
      draw();
    });

    document.getElementById('ntxBtnRules')?.addEventListener('click', openRulesDrawer);
    document.getElementById('ntxEmptyRulesBtn')?.addEventListener('click', openRulesDrawer);
    document.getElementById('ntxBtnExport')?.addEventListener('click', () => exportAlertsExcel(filtered));
    document.getElementById('ntxBtnRefresh')?.addEventListener('click', async () => {
      await loadData();
      toast('Đã quét lại toàn bộ cảnh báo hệ thống', 'info');
      draw();
    });

    document.getElementById('ntxMarkAllRead')?.addEventListener('click', () => {
      const next = getIdSet(READ_KEY);
      activeList.forEach(n => next.add(n.id));
      saveIdSet(READ_KEY, next);
      toast('Đã đánh dấu tất cả cảnh báo là đã đọc', 'success');
      draw();
    });

    // Bulk Selection
    document.getElementById('ntxCheckAll')?.addEventListener('change', (e) => {
      if (e.target.checked) filtered.forEach(n => state.selectedIds.add(n.id));
      else filtered.forEach(n => state.selectedIds.delete(n.id));
      draw();
    });

    container.querySelectorAll('.ntx-row-chk').forEach(chk => {
      chk.addEventListener('click', e => e.stopPropagation());
      chk.addEventListener('change', () => {
        if (chk.checked) state.selectedIds.add(chk.value);
        else state.selectedIds.delete(chk.value);
        draw();
      });
    });

    document.getElementById('ntxClearSel')?.addEventListener('click', () => {
      state.selectedIds.clear();
      draw();
    });

    document.getElementById('ntxBulkRead')?.addEventListener('click', () => {
      const set = getIdSet(READ_KEY);
      state.selectedIds.forEach(id => set.add(id));
      saveIdSet(READ_KEY, set);
      toast(`Đã đánh dấu đã đọc ${state.selectedIds.size} cảnh báo`, 'success');
      state.selectedIds.clear();
      draw();
    });

    document.getElementById('ntxBulkUnread')?.addEventListener('click', () => {
      const set = getIdSet(READ_KEY);
      state.selectedIds.forEach(id => set.delete(id));
      saveIdSet(READ_KEY, set);
      toast(`Đã chuyển ${state.selectedIds.size} cảnh báo sang chưa đọc`, 'info');
      state.selectedIds.clear();
      draw();
    });

    document.getElementById('ntxBulkSnooze')?.addEventListener('click', () => {
      const map = getSnoozeMap();
      const until = Date.now() + 24 * 3600 * 1000;
      state.selectedIds.forEach(id => { map[id] = until; });
      saveSnoozeMap(map);
      toast(`Đã tạm ẩn ${state.selectedIds.size} cảnh báo trong 24 giờ`, 'info');
      state.selectedIds.clear();
      draw();
    });

    document.getElementById('ntxBulkUnsnooze')?.addEventListener('click', () => {
      const map = getSnoozeMap();
      state.selectedIds.forEach(id => { delete map[id]; });
      saveSnoozeMap(map);
      toast(`Đã khôi phục ${state.selectedIds.size} cảnh báo`, 'success');
      state.selectedIds.clear();
      draw();
    });

    // Row Select / Double-Click / Quick Hover Actions
    container.querySelectorAll('.ntx-row').forEach(row => {
      row.addEventListener('click', () => {
        const id = row.getAttribute('data-nid');
        if (id && state.activeId !== id) {
          state.activeId = id;
          draw();
        }
      });
      row.addEventListener('dblclick', () => {
        const id = row.getAttribute('data-nid');
        const item = filtered.find(x => x.id === id);
        if (item) openAlertTarget(item);
      });
    });

    container.querySelectorAll('[data-act-pin]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); togglePin(btn.getAttribute('data-act-pin')); });
    });
    container.querySelectorAll('[data-act-read]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); toggleRead(btn.getAttribute('data-act-read')); });
    });
    container.querySelectorAll('[data-act-snooze]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); snoozeOne(btn.getAttribute('data-act-snooze')); });
    });
    container.querySelectorAll('[data-act-unsnooze]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); unsnoozeOne(btn.getAttribute('data-act-unsnooze')); });
    });

    container.querySelectorAll('[data-group-open]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const shpId = btn.getAttribute('data-group-open');
        sessionStorage.setItem('xnk_shipment_return_tab', 'system-notifications');
        if (shpId) window.appNavigateTo?.('shipment-detail', shpId);
      });
    });

    // Inspector Actions
    if (activeItem) {
      document.getElementById('ntxInspGotoShip')?.addEventListener('click', () => openAlertTarget(activeItem, 'items'));
      document.getElementById('ntxInspOpenPrimary')?.addEventListener('click', () => openAlertTarget(activeItem));
      document.getElementById('ntxInspToggleRead')?.addEventListener('click', () => toggleRead(activeItem.id));
      document.getElementById('ntxInspTogglePin')?.addEventListener('click', () => togglePin(activeItem.id));
      document.getElementById('ntxInspSnooze')?.addEventListener('click', () => snoozeOne(activeItem.id));
      document.getElementById('ntxInspUnsnooze')?.addEventListener('click', () => unsnoozeOne(activeItem.id));

      container.querySelectorAll('[data-insp-pane]').forEach(btn => {
        btn.addEventListener('click', () => {
          openAlertTarget(activeItem, btn.getAttribute('data-insp-pane'));
        });
      });

      container.querySelectorAll('[data-select-nid]').forEach(btn => {
        btn.addEventListener('click', () => {
          const nid = btn.getAttribute('data-select-nid');
          if (!nid) return;
          if (!filtered.some(x => x.id === nid)) {
            state.scope = 'all';
            state.severity = 'all';
          }
          state.activeId = nid;
          draw();
        });
      });
    }
  };

  // Keyboard Triage Shortcuts (↑/↓ select, E read, P pin, S snooze 24h, Enter open)
  const onKeyDown = (e) => {
    if (!container.querySelector('.ntx-workspace')) {
      activeKeyCleanup?.();
      return;
    }
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag)) return;
    if (document.getElementById('modalOverlay')?.classList.contains('show')) return;
    if (!lastFiltered.length) return;

    const curIdx = Math.max(0, lastFiltered.findIndex(x => x.id === state.activeId));
    const curItem = lastFiltered[curIdx];
    if (!curItem) return;

    if (e.key === 'ArrowDown' || e.key === 'j' || e.key === 'J') {
      e.preventDefault();
      const next = lastFiltered[Math.min(lastFiltered.length - 1, curIdx + 1)];
      if (next && next.id !== state.activeId) { state.activeId = next.id; draw(); }
    } else if (e.key === 'ArrowUp' || e.key === 'k' || e.key === 'K') {
      e.preventDefault();
      const prev = lastFiltered[Math.max(0, curIdx - 1)];
      if (prev && prev.id !== state.activeId) { state.activeId = prev.id; draw(); }
    } else if (e.key === 'e' || e.key === 'E') {
      e.preventDefault();
      toggleRead(curItem.id);
    } else if (e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      togglePin(curItem.id);
    } else if (e.key === 's' || e.key === 'S') {
      e.preventDefault();
      if (curItem.isSnoozed) unsnoozeOne(curItem.id);
      else snoozeOne(curItem.id);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      openAlertTarget(curItem);
    }
  };

  document.addEventListener('keydown', onKeyDown);
  activeKeyCleanup = () => document.removeEventListener('keydown', onKeyDown);
  window.registerRouteCleanup?.(() => {
    activeKeyCleanup?.();
    activeKeyCleanup = null;
  });

  draw();
}

export { renderNotificationsPage as renderSystemNotifications };

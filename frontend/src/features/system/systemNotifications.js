/**
 * IMEX N — Trung Tâm Thông Báo & Cảnh Báo Nghiệp Vụ Tự Động (/system-notifications)
 * Quét trực tiếp dữ liệu PostgreSQL:
 *  1. Lịch tàu & ETA (quá hạn, hôm nay, sắp cập cảng, thiếu ETA)
 *  2. Hồ sơ & Bộ 5 chứng từ chốt sổ + tệp đính kèm + thiếu dòng hàng hóa
 *  3. Phân luồng Hải quan VNACCS (Luồng Đỏ, Luồng Vàng, chờ phân luồng)
 *  4. Hóa đơn 2 đợt (PI ↔ CI vượt biên độ dung sai ±x%, hoặc đã có PI nhưng chưa có CI khi tàu sắp cập)
 *  5. Lô hàng sẵn sàng chốt sổ & lô hàng tồn đọng lâu ngày
 * Hỗ trợ: Ghim ưu tiên, Tạm ẩn 24h (Snooze), Đánh dấu đọc/chưa đọc hàng loạt, Gộp theo Lô hàng,
 *         Cấu hình quy tắc quét trực tiếp, Xuất Excel & Deep-link thẳng đúng tab xử lý.
 */
import { api, toast, openDrawer, closeModal } from '../../core/api.js';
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
  if (!localStorage.getItem('xnk_token')) return [];

  const includeSnoozed = Boolean(options?.includeSnoozed);
  const rules = getNotificationRules();

  const [shpRes, invRes, cdRes, docRes, supRes, custRes] = await Promise.all([
    api.get('/api/shipments?pageSize=200').catch(() => ({ data: { items: [] } })),
    api.get('/api/invoices?pageSize=500').catch(() => ({ data: { items: [] } })),
    api.get('/api/customsDeclarations?pageSize=200').catch(() => ({ data: { items: [] } })),
    api.get('/api/documents?pageSize=500').catch(() => ({ data: { items: [] } })),
    api.get('/api/suppliers?pageSize=200').catch(() => ({ data: [] })),
    api.get('/api/customers?pageSize=200').catch(() => ({ data: [] }))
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
    list.push({
      ...item,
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

    // 1. RULE: LỊCH TÀU & ETA
    let diffDays = null;
    if (s.expectedDate) {
      const eta = new Date(s.expectedDate);
      if (!Number.isNaN(eta.getTime())) {
        const etaMid = new Date(eta.getFullYear(), eta.getMonth(), eta.getDate());
        diffDays = Math.round((etaMid.getTime() - todayMid.getTime()) / 86400000);
      }
    }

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
        const dateStr = eta.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
        const etaIso = eta.toISOString().slice(0, 10);

        if (diffDays < 0) {
          pushNotif({
            id: `overdue-eta:${s.id}:${etaIso}`,
            shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
            category: 'eta', targetPane: 'logistics',
            severity: 'danger', severityLabel: `Quá ETA ${Math.abs(diffDays)} ngày`,
            title: `${code}: Đã quá ngày dự kiến cập cảng (${dateStr}) ${Math.abs(diffDays)} ngày`,
            desc: `Lô ${typeLabel} (${partner}) đã quá lịch ETA — rà soát tình trạng cập cảng, lệnh giao hàng D/O và thông quan.`,
            meta: `ETA ${dateStr}`, sortDate: s.expectedDate
          });
        } else if (diffDays === 0) {
          pushNotif({
            id: `today-eta:${s.id}:${etaIso}`,
            shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
            category: 'eta', targetPane: 'logistics',
            severity: 'danger', severityLabel: 'Cập cảng hôm nay',
            title: `${code}: Tàu dự kiến cập cảng HÔM NAY (${dateStr})`,
            desc: `Kiểm tra ngay B/L (Telex/Original), tờ khai hải quan và kế hoạch kéo container cho lô ${partner}.`,
            meta: `ETA ${dateStr}`, sortDate: s.expectedDate
          });
        } else if (diffDays <= etaWarnDays) {
          const whenText = diffDays === 1 ? 'NGÀY MAI' : `sau ${diffDays} ngày`;
          pushNotif({
            id: `soon-eta:${s.id}:${etaIso}`,
            shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
            category: 'eta', targetPane: 'logistics',
            severity: 'warning', severityLabel: diffDays === 1 ? 'Cập cảng ngày mai' : `Còn ${diffDays} ngày`,
            title: `${code}: Sắp cập cảng ${whenText} (${dateStr})`,
            desc: `Lô ${typeLabel} (${partner}) chuẩn bị cập cảng — hoàn tất bộ chứng từ và thủ tục nhận hàng.`,
            meta: `ETA ${dateStr}`, sortDate: s.expectedDate
          });
        }
      }
    }

    // 2. RULE: HỒ SƠ & CHỨNG TỪ CHỐT SỔ
    const itemCount = s.itemCount ?? (Array.isArray(s.items) ? s.items.length : 0);
    const contracts = shpInvoices.filter(i => i.type === 'SalesContract');
    const comInvoices = shpInvoices.filter(i => i.type === 'CommercialInvoice' || i.type === 'ProformaInvoice');
    const packingLists = shpInvoices.filter(i => i.type === 'PackingList');
    const blInvoices = shpInvoices.filter(i => i.type === 'BillOfLading');
    const bookingsWithNum = (s.bookings || []).filter(b => b.bookingNumber);

    const missingParts = [];
    if (!contracts.length) missingParts.push('Hợp đồng');
    else if (!hasMatchedShipmentDoc(shpDocs, contracts.map(c => c.id), contracts.map(c => c.invoiceNumber), ['Contract'], s.id)) missingParts.push('File Hợp đồng');

    if (!comInvoices.length) missingParts.push('Invoice');
    else if (!hasMatchedShipmentDoc(shpDocs, comInvoices.map(i => i.id), comInvoices.map(i => i.invoiceNumber), ['CommercialInvoice'], s.id)) missingParts.push('File Invoice');

    if (!packingLists.length) missingParts.push('Packing List');
    else if (!hasMatchedShipmentDoc(shpDocs, packingLists.map(p => p.id), packingLists.map(p => p.invoiceNumber), ['PackingList'], s.id)) missingParts.push('File Packing List');

    if (!blInvoices.length && !s.blNumber) missingParts.push('Vận đơn B/L');
    else if (!hasMatchedShipmentDoc(shpDocs, [...blInvoices.map(b => b.id), ...bookingsWithNum.map(b => b.id)], [...blInvoices.map(b => b.invoiceNumber), ...bookingsWithNum.map(b => b.bookingNumber), s.blNumber], ['BillOfLading', 'BookingConfirmation'], s.id)) missingParts.push('File B/L');

    if (!shpCustoms.length) missingParts.push('Tờ khai HQ');
    else if (!hasMatchedShipmentDoc(shpDocs, shpCustoms.map(c => c.id), shpCustoms.map(c => c.declarationNumber), ['CustomsDeclaration'], s.id)) missingParts.push('File TKHQ');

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
            pushNotif({
              id: `stale-shp:${s.id}:${Math.floor(ageDays / 7)}`,
              shipmentId: s.id, shipmentCode: code, shipmentType, partnerName: partner,
              category: 'eta', targetPane: 'items',
              severity: 'warning', severityLabel: `Mở ${ageDays} ngày`,
              title: `${code}: Lô hàng mở đã ${ageDays} ngày chưa hoàn thành`,
              desc: `Lô ${typeLabel} (${partner}) tạo từ ${cr.toLocaleDateString('vi-VN')} nhưng vẫn đang ở trạng thái mở.`,
              meta: `Tạo ${cr.toLocaleDateString('vi-VN')}`, sortDate: s.createdAt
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
        meta: cd.declarationDate ? `ĐK ${new Date(cd.declarationDate).toLocaleDateString('vi-VN')}` : 'Hải quan VNACCS',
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
export async function refreshNotificationBadge(force = false) {
  const badge = document.getElementById('header-notif-badge') || document.querySelector('#btn-notif .notif-badge');
  const btn = document.getElementById('btn-notif');
  if (!badge) return;

  if (!localStorage.getItem('xnk_token')) {
    badge.style.display = 'none';
    badge.textContent = '0';
    return;
  }

  const now = Date.now();
  if (!force && now - _lastNotifBadgeFetch < 8000) return;
  _lastNotifBadgeFetch = now;

  try {
    const items = await computeSystemNotifications();
    const unread = items.filter(n => !n.isRead).length;
    badge.textContent = unread > 99 ? '99+' : String(unread);
    badge.style.display = unread > 0 ? 'flex' : 'none';
    if (btn) {
      btn.title = unread > 0
        ? `Thông báo tự động (${unread} chưa đọc / ${items.length} cảnh báo)`
        : 'Thông báo tự động (Không có cảnh báo mới)';
    }
  } catch {}
}
window.refreshNotificationBadge = refreshNotificationBadge;

// ============================================================================
// 3. NOTIFICATION CENTER WORKSPACE (/system-notifications)
// ============================================================================
export async function renderNotificationsPage(container) {
  container.innerHTML = `
    <div class="ntfx-page" aria-busy="true">
      <div class="ntfx-kpi-strip">
        ${Array(4).fill(0).map(() => `<div class="ntfx-kpi-card" style="height:98px; opacity:0.65;"></div>`).join('')}
      </div>
      <div class="ntfx-stream-card" style="padding:42px; text-align:center; color:var(--text-muted);">
        Đang quét tự động dữ liệu Lô hàng, Chứng từ, Hóa đơn &amp; Hải quan VNACCS...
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
      <div class="ntfx-page">
        <div class="ntfx-stream-card">
          <div class="ntfx-empty">
            <h3 style="margin:0; color:var(--nt-rose);">Không thể tải trung tâm thông báo</h3>
            <p style="margin:0; font-size:13px; color:var(--text-muted);">${esc(err?.message || 'Kết nối máy chủ API bị gián đoạn.')}</p>
            <button type="button" class="uwx-btn uwx-btn-primary" id="ntfxRetryBtn">Thử tải lại</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById('ntfxRetryBtn')?.addEventListener('click', () => renderNotificationsPage(container));
    return;
  }

  const state = {
    rail: 'all',       // 'all' | 'unread' | 'pinned' | 'eta' | 'docs' | 'customs' | 'invoice' | 'snoozed'
    severity: 'all',   // 'all' | 'danger' | 'warning' | 'info'
    flow: 'ALL',       // 'ALL' | 'Import' | 'Export'
    viewMode: 'list',  // 'list' | 'grouped'
    search: '',
    selectedIds: new Set()
  };

  const catMeta = {
    eta:     { label: 'Lịch tàu & ETA',       icon: 'ship' },
    docs:    { label: 'Chứng từ & chốt sổ',   icon: 'file-text' },
    customs: { label: 'Hải quan VNACCS',      icon: 'shield-alert' },
    invoice: { label: 'Hóa đơn 2 đợt (PI/CI)', icon: 'receipt' }
  };

  const openAlertTarget = (n) => {
    const readSet = getIdSet(READ_KEY);
    readSet.add(n.id);
    saveIdSet(READ_KEY, readSet);
    refreshNotificationBadge(true);
    if (n.targetPane) sessionStorage.setItem('xnk_sd_target_pane', n.targetPane);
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
          <div style="display:flex; flex-direction:column; gap:10px;">
            <label class="ntfx-rule-card">
              <div class="ntfx-rule-info">
                <span class="ntfx-rule-name">Lịch tàu &amp; ETA cập cảng</span>
                <span class="ntfx-rule-desc">Quét lô quá ETA, cập cảng hôm nay, sắp cập cảng hoặc thiếu ETA.</span>
              </div>
              <input type="checkbox" id="chkRuleEta" class="ntfx-switch" ${r.ruleEta ? 'checked' : ''}>
            </label>

            <label class="ntfx-rule-card">
              <div class="ntfx-rule-info">
                <span class="ntfx-rule-name">Hồ sơ &amp; Bộ 5 chứng từ chốt sổ</span>
                <span class="ntfx-rule-desc">Kiểm tra thiếu Hợp đồng, Invoice, Packing List, B/L, TKHQ hoặc thiếu tệp đính kèm.</span>
              </div>
              <input type="checkbox" id="chkRuleDocs" class="ntfx-switch" ${r.ruleDocs ? 'checked' : ''}>
            </label>

            <label class="ntfx-rule-card">
              <div class="ntfx-rule-info">
                <span class="ntfx-rule-name">Phân luồng Hải quan VNACCS</span>
                <span class="ntfx-rule-desc">Nhắc ưu tiên tờ khai bị phân Luồng Đỏ (kiểm hóa) và Luồng Vàng (kiểm hồ sơ).</span>
              </div>
              <input type="checkbox" id="chkRuleCustoms" class="ntfx-switch" ${r.ruleCustoms ? 'checked' : ''}>
            </label>

            <label class="ntfx-rule-card">
              <div class="ntfx-rule-info">
                <span class="ntfx-rule-name">Hóa đơn 2 đợt (Proforma ↔ Commercial)</span>
                <span class="ntfx-rule-desc">Cảnh báo khẩn khi Commercial Invoice vượt biên độ ±x% so với Proforma hoặc còn thiếu CI.</span>
              </div>
              <input type="checkbox" id="chkRuleDual" class="ntfx-switch" ${r.ruleDualInvoice ? 'checked' : ''}>
            </label>

            <label class="ntfx-rule-card">
              <div class="ntfx-rule-info">
                <span class="ntfx-rule-name">Sẵn sàng chốt sổ &amp; Lô tồn đọng lâu</span>
                <span class="ntfx-rule-desc">Nhắc các lô đã đủ 5/5 bộ chứng từ để chốt sổ và lô mở quá số ngày quy định.</span>
              </div>
              <input type="checkbox" id="chkRuleReady" class="ntfx-switch" ${r.ruleReadyAndStale ? 'checked' : ''}>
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

    // Sync top header bell badge immediately
    const badge = document.getElementById('header-notif-badge') || document.querySelector('#btn-notif .notif-badge');
    if (badge) {
      badge.textContent = counts.unread > 99 ? '99+' : String(counts.unread);
      badge.style.display = counts.unread > 0 ? 'flex' : 'none';
    }

    const baseSource = state.rail === 'snoozed' ? snoozedList : activeList;
    const q = state.search.trim().toLowerCase();

    const filtered = baseSource.filter(n => {
      if (state.rail === 'unread' && n.isRead) return false;
      if (state.rail === 'pinned' && !n.isPinned) return false;
      if (['eta', 'docs', 'customs', 'invoice'].includes(state.rail) && n.category !== state.rail) return false;
      if (state.severity !== 'all' && n.severity !== state.severity) return false;
      if (state.flow !== 'ALL' && n.shipmentType !== state.flow) return false;
      if (q) {
        const hay = `${n.shipmentCode} ${n.partnerName || ''} ${n.title} ${n.desc} ${n.severityLabel} ${n.meta}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Prune invalid selections
    const visIdSet = new Set(filtered.map(n => n.id));
    for (const sid of Array.from(state.selectedIds)) {
      if (!visIdSet.has(sid)) state.selectedIds.delete(sid);
    }
    const selCount = state.selectedIds.size;
    const allVisChecked = filtered.length > 0 && filtered.every(n => state.selectedIds.has(n.id));

    const renderSingleRow = (n) => {
      const cleanTitle = String(n.title || '').replace(new RegExp(`^${String(n.shipmentCode || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*`), '');
      const cm = catMeta[n.category] || { label: 'Nghiệp vụ', icon: 'bell' };
      const isSel = state.selectedIds.has(n.id);
      const isExp = n.shipmentType === 'Export';
      return `
        <article class="ntfx-row sev-${esc(n.severity)} ${n.isRead ? 'is-read-dim' : 'is-unread'} ${isSel ? 'is-selected' : ''}" data-nid="${esc(n.id)}">
          <div class="ntfx-row-left">
            <div class="ntfx-row-chk-wrap">
              <input type="checkbox" class="ntfx-row-chk" value="${esc(n.id)}" ${isSel ? 'checked' : ''}>
            </div>
            <div class="ntfx-row-icon sev-${esc(n.severity)}">
              <i data-lucide="${cm.icon}"></i>
            </div>
            <div class="ntfx-row-content">
              <div class="ntfx-row-head">
                ${!n.isRead ? `<span class="ntfx-unread-dot" title="Chưa đọc"></span>` : ''}
                <span class="ntfx-code-badge">${esc(n.shipmentCode)}</span>
                <span class="ntfx-flow-tag ${isExp ? 'is-exp' : 'is-imp'}">${isExp ? 'Xuất' : 'Nhập'}</span>
                <span class="ntfx-row-title">${esc(cleanTitle || n.title)}</span>
              </div>
              <div class="ntfx-row-desc">${esc(n.desc)}</div>
              <div class="ntfx-row-meta">
                <span class="ntfx-sev-pill sev-${esc(n.severity)}">${esc(n.severityLabel)}</span>
                <span>${esc(cm.label)}</span>
                <span>·</span>
                <span>${esc(n.meta || n.partnerName || '')}</span>
              </div>
            </div>
          </div>

          <div class="ntfx-row-actions">
            <button type="button" class="ntfx-act-icon ${n.isPinned ? 'is-pinned' : ''}" data-act-pin="${esc(n.id)}" title="${n.isPinned ? 'Bỏ ghim ưu tiên' : 'Ghim ưu tiên lên đầu'}">
              <i data-lucide="pin"></i>
            </button>
            <button type="button" class="ntfx-act-icon" data-act-read="${esc(n.id)}" title="${n.isRead ? 'Đánh dấu chưa đọc' : 'Đánh dấu đã đọc'}">
              <i data-lucide="${n.isRead ? 'mail' : 'mail-open'}"></i>
            </button>
            ${n.isSnoozed ? `
              <button type="button" class="ntfx-act-icon" data-act-unsnooze="${esc(n.id)}" title="Khôi phục cảnh báo">
                <i data-lucide="rotate-ccw"></i>
              </button>
            ` : `
              <button type="button" class="ntfx-act-icon" data-act-snooze="${esc(n.id)}" title="Tạm ẩn trong 24 giờ">
                <i data-lucide="bell-off"></i>
              </button>
            `}
            <button type="button" class="ntfx-open-btn" data-act-open="${esc(n.id)}">
              <span>Xử lý</span>
              <i data-lucide="arrow-right" style="width:13px;height:13px;"></i>
            </button>
          </div>
        </article>
      `;
    };

    const renderGroupedHtml = () => {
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

      return `
        <div class="ntfx-group-list">
          ${Array.from(groups.values()).map(g => {
            const isExp = g.shipmentType === 'Export';
            const dangerCnt = g.items.filter(x => x.severity === 'danger').length;
            return `
              <div class="ntfx-group-card">
                <div class="ntfx-group-head">
                  <div class="ntfx-group-title">
                    <span class="ntfx-code-badge">${esc(g.shipmentCode)}</span>
                    <span class="ntfx-flow-tag ${isExp ? 'is-exp' : 'is-imp'}">${isExp ? 'Xuất khẩu' : 'Nhập khẩu'}</span>
                    <strong style="font-size:13px; color:var(--text-main);">${esc(g.partnerName || '')}</strong>
                    <span class="ntfx-sev-pill ${dangerCnt > 0 ? 'sev-danger' : 'sev-warning'}">${g.items.length} cảnh báo</span>
                  </div>
                  <button type="button" class="uwx-btn uwx-btn-xs uwx-btn-primary" data-group-open="${esc(g.shipmentId)}">
                    <span>Mở hồ sơ lô</span>
                  </button>
                </div>
                <div class="ntfx-list">
                  ${g.items.map(renderSingleRow).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    };

    const rules = getNotificationRules();

    container.innerHTML = `
      <div class="ntfx-page">
        <!-- 1. 4-CELL TRIAGE SUMMARY STRIP -->
        <section class="ntfx-kpi-strip" aria-label="Tổng hợp cảnh báo tự động">
          <div class="ntfx-kpi-card" style="--nt-accent:var(--nt-blue); --nt-accent-soft:var(--nt-blue-soft);" data-kpi-rail="unread">
            <div class="ntfx-kpi-top">
              <span class="ntfx-kpi-label">Cảnh báo chưa đọc</span>
              <span class="ntfx-kpi-icon"><i data-lucide="bell-ring"></i></span>
            </div>
            <div class="ntfx-kpi-val">${counts.unread}</div>
            <span class="ntfx-kpi-sub">Trên tổng số ${counts.all} cảnh báo đang mở</span>
          </div>

          <div class="ntfx-kpi-card" style="--nt-accent:var(--nt-rose); --nt-accent-soft:var(--nt-rose-soft);" data-kpi-sev="danger">
            <div class="ntfx-kpi-top">
              <span class="ntfx-kpi-label">Khẩn cấp cần xử lý</span>
              <span class="ntfx-kpi-icon"><i data-lucide="alert-triangle"></i></span>
            </div>
            <div class="ntfx-kpi-val" style="color:${counts.danger > 0 ? 'var(--nt-rose)' : 'var(--text-main)'};">${counts.danger}</div>
            <span class="ntfx-kpi-sub">Quá ETA, cập hôm nay, Luồng Đỏ, vượt ±%</span>
          </div>

          <div class="ntfx-kpi-card" style="--nt-accent:var(--nt-amber); --nt-accent-soft:var(--nt-amber-soft);" data-kpi-rail="eta">
            <div class="ntfx-kpi-top">
              <span class="ntfx-kpi-label">Lịch tàu &amp; Hải quan</span>
              <span class="ntfx-kpi-icon"><i data-lucide="ship"></i></span>
            </div>
            <div class="ntfx-kpi-val">${counts.eta + counts.customs}</div>
            <span class="ntfx-kpi-sub">${counts.eta} lịch ETA (nhắc trước ${rules.etaWarnDays}N) · ${counts.customs} tờ khai</span>
          </div>

          <div class="ntfx-kpi-card" style="--nt-accent:var(--nt-emerald); --nt-accent-soft:var(--nt-emerald-soft);" data-kpi-rail="docs">
            <div class="ntfx-kpi-top">
              <span class="ntfx-kpi-label">Chứng từ &amp; Hóa đơn 2 đợt</span>
              <span class="ntfx-kpi-icon"><i data-lucide="file-check-2"></i></span>
            </div>
            <div class="ntfx-kpi-val">${counts.docs + counts.invoice}</div>
            <span class="ntfx-kpi-sub">${counts.docs} hồ sơ chứng từ · ${counts.invoice} hóa đơn PI/CI</span>
          </div>
        </section>

        <!-- 2. UNIFIED COMMAND & FILTER TOOLBAR -->
        <section class="ntfx-cmd-card">
          <div class="ntfx-cmd-row">
            <div class="ntfx-cmd-left">
              ${selCount > 0 ? `
                <span class="uwx-sel-chip">
                  <span>${selCount} đã chọn</span>
                  <button type="button" id="ntfxClearSel" title="Bỏ chọn">✕</button>
                </span>
                <button type="button" class="uwx-btn" id="ntfxBulkRead"><i data-lucide="mail-open"></i><span>Đã đọc</span></button>
                <button type="button" class="uwx-btn" id="ntfxBulkUnread"><i data-lucide="mail"></i><span>Chưa đọc</span></button>
                ${state.rail === 'snoozed'
                  ? `<button type="button" class="uwx-btn" id="ntfxBulkUnsnooze"><i data-lucide="rotate-ccw"></i><span>Khôi phục</span></button>`
                  : `<button type="button" class="uwx-btn" id="ntfxBulkSnooze"><i data-lucide="bell-off"></i><span>Tạm ẩn 24h</span></button>`}
              ` : `
                <button type="button" class="uwx-btn uwx-btn-primary" id="ntfxMarkAllRead" ${counts.unread === 0 ? 'disabled' : ''}>
                  <i data-lucide="check-check"></i>
                  <span>Đọc tất cả (${counts.unread})</span>
                </button>
                <button type="button" class="uwx-btn" id="ntfxBtnRules">
                  <i data-lucide="sliders-horizontal"></i>
                  <span>Quy tắc quét</span>
                </button>
                <span class="ntfx-scan-meta" title="Thời điểm quét dữ liệu gần nhất">
                  <span class="ntfx-live-dot"></span>
                  <span>Quét lúc ${esc(lastScanTime)}</span>
                </span>
              `}
            </div>

            <div class="ntfx-cmd-right">
              <div class="uwx-seg" role="group" aria-label="Chế độ hiển thị">
                <button type="button" class="uwx-seg-item ${state.viewMode === 'list' ? 'active' : ''}" data-vmode="list">Danh sách</button>
                <button type="button" class="uwx-seg-item ${state.viewMode === 'grouped' ? 'active' : ''}" data-vmode="grouped">Gộp theo lô</button>
              </div>

              <select id="ntfxFlowSel" class="uwx-select" title="Lọc theo loại hình XNK">
                <option value="ALL" ${state.flow === 'ALL' ? 'selected' : ''}>Mọi loại hình</option>
                <option value="Import" ${state.flow === 'Import' ? 'selected' : ''}>Nhập khẩu</option>
                <option value="Export" ${state.flow === 'Export' ? 'selected' : ''}>Xuất khẩu</option>
              </select>

              <div class="uwx-search">
                <i data-lucide="search"></i>
                <input type="text" id="ntfxSearchInput" value="${esc(state.search)}" placeholder="Tìm mã lô, đối tác, chứng từ..." autocomplete="off">
              </div>

              <button type="button" class="uwx-btn" id="ntfxBtnExport" title="Xuất danh sách cảnh báo hiện tại ra Excel">
                <i data-lucide="file-spreadsheet"></i>
                <span>Xuất Excel</span>
              </button>

              <button type="button" class="uwx-btn uwx-btn-icon" id="ntfxBtnRefresh" title="Quét lại dữ liệu mới nhất">
                <i data-lucide="refresh-cw"></i>
              </button>
            </div>
          </div>
        </section>

        <!-- 3. SPLIT RAIL & NOTIFICATION STREAM -->
        <section class="ntfx-body-grid">
          <aside class="ntfx-rail" aria-label="Danh mục thông báo">
            <div class="ntfx-rail-title">Hộp thư cảnh báo</div>
            <button type="button" class="ntfx-rail-item ${state.rail === 'all' ? 'active' : ''}" data-rail="all">
              <span class="ntfx-rail-left"><i data-lucide="inbox"></i><span>Tất cả cảnh báo</span></span>
              <span class="ntfx-rail-cnt">${counts.all}</span>
            </button>
            <button type="button" class="ntfx-rail-item ${state.rail === 'unread' ? 'active' : ''}" data-rail="unread">
              <span class="ntfx-rail-left"><i data-lucide="bell-ring"></i><span>Chưa đọc</span></span>
              <span class="ntfx-rail-cnt ${counts.unread > 0 ? 'has-urgent' : ''}">${counts.unread}</span>
            </button>
            <button type="button" class="ntfx-rail-item ${state.rail === 'pinned' ? 'active' : ''}" data-rail="pinned">
              <span class="ntfx-rail-left"><i data-lucide="pin"></i><span>Đã ghim ưu tiên</span></span>
              <span class="ntfx-rail-cnt">${counts.pinned}</span>
            </button>

            <div class="ntfx-rail-sep"></div>
            <div class="ntfx-rail-title">Theo phân hệ nghiệp vụ</div>

            <button type="button" class="ntfx-rail-item ${state.rail === 'eta' ? 'active' : ''}" data-rail="eta">
              <span class="ntfx-rail-left"><i data-lucide="ship"></i><span>Lịch tàu &amp; ETA</span></span>
              <span class="ntfx-rail-cnt">${counts.eta}</span>
            </button>
            <button type="button" class="ntfx-rail-item ${state.rail === 'docs' ? 'active' : ''}" data-rail="docs">
              <span class="ntfx-rail-left"><i data-lucide="file-text"></i><span>Hồ sơ &amp; Chứng từ</span></span>
              <span class="ntfx-rail-cnt">${counts.docs}</span>
            </button>
            <button type="button" class="ntfx-rail-item ${state.rail === 'customs' ? 'active' : ''}" data-rail="customs">
              <span class="ntfx-rail-left"><i data-lucide="shield-alert"></i><span>Hải quan VNACCS</span></span>
              <span class="ntfx-rail-cnt">${counts.customs}</span>
            </button>
            <button type="button" class="ntfx-rail-item ${state.rail === 'invoice' ? 'active' : ''}" data-rail="invoice">
              <span class="ntfx-rail-left"><i data-lucide="receipt"></i><span>Hóa đơn 2 đợt (PI/CI)</span></span>
              <span class="ntfx-rail-cnt">${counts.invoice}</span>
            </button>

            <div class="ntfx-rail-sep"></div>
            <button type="button" class="ntfx-rail-item ${state.rail === 'snoozed' ? 'active' : ''}" data-rail="snoozed">
              <span class="ntfx-rail-left"><i data-lucide="bell-off"></i><span>Đang tạm ẩn (24h)</span></span>
              <span class="ntfx-rail-cnt">${counts.snoozed}</span>
            </button>
          </aside>

          <div class="ntfx-stream-card">
            <div class="ntfx-stream-head">
              <label class="ntfx-check-all">
                <input type="checkbox" id="ntfxCheckAll" ${allVisChecked ? 'checked' : ''}>
                <span>Chọn tất cả (${filtered.length})</span>
              </label>

              <div class="uwx-seg" role="group" aria-label="Lọc theo mức độ">
                <button type="button" class="uwx-seg-item ${state.severity === 'all' ? 'active' : ''}" data-sev="all">Mọi mức độ</button>
                <button type="button" class="uwx-seg-item ${state.severity === 'danger' ? 'active' : ''}" data-sev="danger">Khẩn cấp</button>
                <button type="button" class="uwx-seg-item ${state.severity === 'warning' ? 'active' : ''}" data-sev="warning">Cảnh báo</button>
                <button type="button" class="uwx-seg-item ${state.severity === 'info' ? 'active' : ''}" data-sev="info">Thông tin</button>
              </div>
            </div>

            ${filtered.length === 0 ? `
              <div class="ntfx-empty">
                <span class="ntfx-empty-ico"><i data-lucide="check-circle-2"></i></span>
                <strong style="font-size:15px; color:var(--text-main);">
                  ${state.rail === 'snoozed'
                    ? 'Không có cảnh báo nào đang tạm ẩn'
                    : counts.all === 0
                      ? 'Toàn bộ lô hàng đang ở trạng thái an toàn'
                      : 'Không tìm thấy thông báo khớp bộ lọc'}
                </strong>
                <span style="font-size:13px; color:var(--text-muted); max-width:460px;">
                  ${counts.all === 0
                    ? 'Tất cả lô hàng đang hoạt động đều đã đủ ETA, đủ chứng từ và không có bất thường về phân luồng hay chênh lệch hóa đơn.'
                    : 'Thử chuyển danh mục, mức độ hoặc đặt lại bộ lọc để xem toàn bộ danh sách cảnh báo.'}
                </span>
                ${counts.all > 0 ? `<button type="button" class="uwx-btn" id="ntfxResetFilter">Đặt lại bộ lọc</button>` : ''}
              </div>
            ` : (state.viewMode === 'grouped'
              ? renderGroupedHtml()
              : `<div class="ntfx-list">${filtered.map(renderSingleRow).join('')}</div>`
            )}

            <div class="ntfx-stream-foot">
              <span>Hiển thị <strong>${filtered.length}</strong> / ${baseSource.length} cảnh báo</span>
              <span>Bấm vào dòng hoặc nút <strong>Xử lý</strong> để mở thẳng tab nghiệp vụ tương ứng trong Lô hàng</span>
            </div>
          </div>
        </section>
      </div>
    `;

    refreshIcons();

    // ── Bind Events ──────────────────────────────────────────────────────────
    container.querySelectorAll('[data-kpi-rail]').forEach(el => {
      el.addEventListener('click', () => {
        state.rail = el.getAttribute('data-kpi-rail') || 'all';
        state.severity = 'all';
        draw();
      });
    });
    container.querySelectorAll('[data-kpi-sev]').forEach(el => {
      el.addEventListener('click', () => {
        state.rail = 'all';
        state.severity = el.getAttribute('data-kpi-sev') || 'all';
        draw();
      });
    });

    container.querySelectorAll('[data-rail]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.rail = btn.getAttribute('data-rail') || 'all';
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

    document.getElementById('ntfxFlowSel')?.addEventListener('change', (e) => {
      state.flow = e.target.value || 'ALL';
      draw();
    });

    const searchEl = document.getElementById('ntfxSearchInput');
    searchEl?.addEventListener('input', (e) => {
      state.search = e.target.value;
      const pos = e.target.selectionStart;
      draw();
      const next = document.getElementById('ntfxSearchInput');
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    });

    document.getElementById('ntfxResetFilter')?.addEventListener('click', () => {
      state.rail = 'all';
      state.severity = 'all';
      state.flow = 'ALL';
      state.search = '';
      state.selectedIds.clear();
      draw();
    });

    document.getElementById('ntfxBtnRules')?.addEventListener('click', () => openRulesDrawer());
    document.getElementById('ntfxBtnExport')?.addEventListener('click', () => exportAlertsExcel(filtered));
    document.getElementById('ntfxBtnRefresh')?.addEventListener('click', async () => {
      await loadData();
      toast('Đã quét lại toàn bộ cảnh báo hệ thống', 'info');
      draw();
    });

    document.getElementById('ntfxMarkAllRead')?.addEventListener('click', () => {
      const next = getIdSet(READ_KEY);
      activeList.forEach(n => next.add(n.id));
      saveIdSet(READ_KEY, next);
      toast('Đã đánh dấu tất cả cảnh báo là đã đọc', 'success');
      draw();
    });

    // Multi-select checkboxes
    document.getElementById('ntfxCheckAll')?.addEventListener('change', (e) => {
      if (e.target.checked) filtered.forEach(n => state.selectedIds.add(n.id));
      else filtered.forEach(n => state.selectedIds.delete(n.id));
      draw();
    });

    container.querySelectorAll('.ntfx-row-chk').forEach(chk => {
      chk.addEventListener('click', e => e.stopPropagation());
      chk.addEventListener('change', () => {
        if (chk.checked) state.selectedIds.add(chk.value);
        else state.selectedIds.delete(chk.value);
        draw();
      });
    });

    document.getElementById('ntfxClearSel')?.addEventListener('click', () => {
      state.selectedIds.clear();
      draw();
    });

    document.getElementById('ntfxBulkRead')?.addEventListener('click', () => {
      const set = getIdSet(READ_KEY);
      state.selectedIds.forEach(id => set.add(id));
      saveIdSet(READ_KEY, set);
      toast(`Đã đánh dấu đã đọc ${state.selectedIds.size} cảnh báo`, 'success');
      state.selectedIds.clear();
      draw();
    });

    document.getElementById('ntfxBulkUnread')?.addEventListener('click', () => {
      const set = getIdSet(READ_KEY);
      state.selectedIds.forEach(id => set.delete(id));
      saveIdSet(READ_KEY, set);
      toast(`Đã chuyển ${state.selectedIds.size} cảnh báo sang chưa đọc`, 'info');
      state.selectedIds.clear();
      draw();
    });

    document.getElementById('ntfxBulkSnooze')?.addEventListener('click', () => {
      const map = getSnoozeMap();
      const until = Date.now() + 24 * 3600 * 1000;
      state.selectedIds.forEach(id => { map[id] = until; });
      saveSnoozeMap(map);
      toast(`Đã tạm ẩn ${state.selectedIds.size} cảnh báo trong 24 giờ`, 'info');
      state.selectedIds.clear();
      draw();
    });

    document.getElementById('ntfxBulkUnsnooze')?.addEventListener('click', () => {
      const map = getSnoozeMap();
      state.selectedIds.forEach(id => { delete map[id]; });
      saveSnoozeMap(map);
      toast(`Đã khôi phục ${state.selectedIds.size} cảnh báo`, 'success');
      state.selectedIds.clear();
      draw();
    });

    // Row Actions (Pin, Toggle Read, Snooze, Unsnooze, Open)
    container.querySelectorAll('[data-act-pin]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-act-pin');
        const set = getIdSet(PIN_KEY);
        if (set.has(id)) set.delete(id);
        else set.add(id);
        saveIdSet(PIN_KEY, set);
        draw();
      });
    });

    container.querySelectorAll('[data-act-read]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-act-read');
        const set = getIdSet(READ_KEY);
        if (set.has(id)) set.delete(id);
        else set.add(id);
        saveIdSet(READ_KEY, set);
        draw();
      });
    });

    container.querySelectorAll('[data-act-snooze]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-act-snooze');
        const map = getSnoozeMap();
        map[id] = Date.now() + 24 * 3600 * 1000;
        saveSnoozeMap(map);
        toast('Đã tạm ẩn cảnh báo này trong 24 giờ', 'info');
        draw();
      });
    });

    container.querySelectorAll('[data-act-unsnooze]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-act-unsnooze');
        const map = getSnoozeMap();
        delete map[id];
        saveSnoozeMap(map);
        toast('Đã khôi phục cảnh báo', 'success');
        draw();
      });
    });

    container.querySelectorAll('[data-act-open]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-act-open');
        const item = filtered.find(x => x.id === id);
        if (item) openAlertTarget(item);
      });
    });

    container.querySelectorAll('.ntfx-row').forEach(row => {
      row.addEventListener('click', () => {
        const id = row.getAttribute('data-nid');
        const item = filtered.find(x => x.id === id);
        if (item) openAlertTarget(item);
      });
    });

    container.querySelectorAll('[data-group-open]').forEach(btn => {
      btn.addEventListener('click', () => {
        const shpId = btn.getAttribute('data-group-open');
        sessionStorage.setItem('xnk_shipment_return_tab', 'system-notifications');
        if (shpId) window.appNavigateTo?.('shipment-detail', shpId);
      });
    });
  };

  draw();
}

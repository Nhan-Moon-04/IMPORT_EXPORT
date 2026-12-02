/**
 * IMEX N — Enterprise Trade & Accounting Dashboard
 * Preserves all API bindings, calculations, filters, charts, and navigation flows.
 */
import { api, toast } from '../../core/api.js';
import { auth } from '../../core/auth.js';
import { computeSystemNotifications, refreshNotificationBadge } from '../system/system.js';

const STATUS_META = {
  Draft:              { label: 'Bản nháp',             color: '#94a3b8', stage: 'draft' },
  PreparingDocuments: { label: 'Chuẩn bị chứng từ',    color: '#d97706', stage: 'prep' },
  BookingRequested:   { label: 'Yêu cầu Booking',      color: '#0284c7', stage: 'prep' },
  BookingConfirmed:   { label: 'Đã xác nhận Booking',  color: '#0369a1', stage: 'prep' },
  InTransit:          { label: 'Đang vận chuyển',      color: '#4338ca', stage: 'transit' },
  Arrived:            { label: 'Đã cập cảng',          color: '#0f766e', stage: 'customs' },
  CustomsProcessing:  { label: 'Thủ tục Hải quan',     color: '#b45309', stage: 'customs' },
  CustomsCleared:     { label: 'Đã thông quan',        color: '#047857', stage: 'customs' },
  PendingPayment:     { label: 'Chờ thanh toán',       color: '#c2410c', stage: 'payment' },
  Paid30:             { label: 'Đã TT 30%',            color: '#ea580c', stage: 'payment' },
  Paid70:             { label: 'Đã TT 70%',            color: '#1d4ed8', stage: 'payment' },
  PendingImport:      { label: 'Chờ nhập kho',         color: '#6d28d9', stage: 'customs' },
  Completed:          { label: 'Hoàn thành (Chốt sổ)', color: '#047857', stage: 'completed' },
  Cancelled:          { label: 'Đã hủy',               color: '#b91c1c', stage: 'cancelled' }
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

function fmtMoney(val, currency = 'USD') {
  const num = Number(val || 0);
  if (String(currency).toUpperCase() === 'VND') {
    return `${Math.round(num).toLocaleString('vi-VN')} ₫`;
  }
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtCompactMoney(val) {
  const num = Number(val || 0);
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}k`;
  return `${sign}$${abs.toFixed(0)}`;
}

function getEtaBadgeInfo(s) {
  const st = String(s.status || '');
  if (st === 'Completed' || st === 'Cancelled') {
    if (!s.expectedDate) return { text: '---', cls: '' };
    const dt = new Date(s.expectedDate);
    return { text: Number.isNaN(dt.getTime()) ? '---' : dt.toLocaleDateString('vi-VN'), cls: '' };
  }
  if (!s.expectedDate) {
    return { text: 'Chưa có ETA', cls: 'sev-warning' };
  }
  const eta = new Date(s.expectedDate);
  if (Number.isNaN(eta.getTime())) return { text: 'Chưa có ETA', cls: 'sev-warning' };
  const now = new Date();
  const etaMid = new Date(eta.getFullYear(), eta.getMonth(), eta.getDate());
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((etaMid.getTime() - todayMid.getTime()) / 86400000);
  const dateStr = eta.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });

  if (diffDays < 0) return { text: `${dateStr} (Quá ${Math.abs(diffDays)} ngày)`, cls: 'sev-danger', diffDays };
  if (diffDays === 0) return { text: `${dateStr} (Hôm nay)`, cls: 'sev-danger', diffDays };
  if (diffDays === 1) return { text: `${dateStr} (Ngày mai)`, cls: 'sev-warning', diffDays };
  if (diffDays <= 3) return { text: `${dateStr} (Còn ${diffDays} ngày)`, cls: 'sev-warning', diffDays };
  return { text: `${eta.toLocaleDateString('vi-VN')} (${diffDays}N)`, cls: '', diffDays };
}

function hasDocMatch(docs, entityIds, docNumbers, categories, shipmentId) {
  const idSet = new Set((entityIds || []).filter(Boolean).map(x => String(x).toLowerCase()));
  const numList = (docNumbers || []).filter(Boolean).map(n => String(n).trim().toLowerCase());
  const catSet = new Set(categories || []);
  const shpStr = String(shipmentId || '').toLowerCase();
  return (docs || []).some(d => {
    const de = String(d.entityId || '').toLowerCase();
    const ds = String(d.shipmentId || '').toLowerCase();
    if (de && idSet.has(de)) return true;
    if (ds === shpStr && d.category && catSet.has(d.category)) return true;
    const fn = String(d.fileName || '').toLowerCase();
    const ofn = String(d.originalFileName || '').toLowerCase();
    return numList.some(num => fn.includes(num) || ofn.includes(num));
  });
}

function computeShipmentReadiness(s, invoices, customs, docs) {
  const sid = String(s.id || '').toLowerCase();
  const shpInv = invoices.filter(i => String(i.shipmentId || '').toLowerCase() === sid);
  const shpCd = customs.filter(c => String(c.shipmentId || '').toLowerCase() === sid);
  const shpEntityIds = new Set([sid, ...shpInv.map(i => String(i.id).toLowerCase()), ...shpCd.map(c => String(c.id).toLowerCase())]);
  const shpDocs = docs.filter(d => String(d.shipmentId || '').toLowerCase() === sid || (d.entityId && shpEntityIds.has(String(d.entityId).toLowerCase())));

  const contracts = shpInv.filter(i => i.type === 'SalesContract');
  const comInv = shpInv.filter(i => i.type === 'CommercialInvoice' || i.type === 'ProformaInvoice');
  const packing = shpInv.filter(i => i.type === 'PackingList');
  const bls = shpInv.filter(i => i.type === 'BillOfLading');

  const hasContract = contracts.length > 0 && hasDocMatch(shpDocs, contracts.map(c => c.id), contracts.map(c => c.invoiceNumber), ['Contract'], s.id);
  const hasInvoice = comInv.length > 0 && hasDocMatch(shpDocs, comInv.map(i => i.id), comInv.map(i => i.invoiceNumber), ['CommercialInvoice'], s.id);
  const hasPacking = packing.length > 0 && hasDocMatch(shpDocs, packing.map(p => p.id), packing.map(p => p.invoiceNumber), ['PackingList'], s.id);
  const hasBL = (bls.length > 0 || !!s.blNumber) && hasDocMatch(shpDocs, bls.map(b => b.id), [...bls.map(b => b.invoiceNumber), s.blNumber], ['BillOfLading', 'BookingConfirmation'], s.id);
  const hasCustoms = shpCd.length > 0 && hasDocMatch(shpDocs, shpCd.map(c => c.id), shpCd.map(c => c.declarationNumber), ['CustomsDeclaration'], s.id);

  const checks = [hasContract, hasInvoice, hasPacking, hasBL, hasCustoms];
  const score = checks.filter(Boolean).length;
  return {
    score,
    total: 5,
    hasContract,
    hasInvoice,
    hasPacking,
    hasBL,
    hasCustoms,
    hasEta: Boolean(s.expectedDate),
    hasItems: (s.itemCount ?? s.items?.length ?? 0) > 0,
    isLockReady: score === 5 && Boolean(s.expectedDate) && (s.itemCount ?? s.items?.length ?? 0) > 0
  };
}

function renderSkeleton() {
  return `
    <div class="dash-root" aria-busy="true">
      <div class="dash-topbar">
        <div class="dash-topbar-left">
          <div class="dash-skel-line" style="width:240px; height:22px;"></div>
          <div class="dash-skel-line" style="width:320px; height:14px;"></div>
        </div>
        <div class="dash-skel-line" style="width:380px; height:32px;"></div>
      </div>
      <div class="dash-ledger-strip">
        ${Array(5).fill(0).map(() => `
          <div class="dash-ledger-cell" style="cursor:default;">
            <div class="dash-skel-line" style="width:62%; height:13px;"></div>
            <div class="dash-skel-line" style="width:84%; height:26px;"></div>
            <div class="dash-skel-line" style="width:50%; height:12px;"></div>
          </div>
        `).join('')}
      </div>
      <div class="dash-grid-main">
        <div class="dash-skel-block" style="height:348px;">
          <div class="dash-skel-line" style="width:220px; height:16px;"></div>
          <div class="dash-skel-line" style="flex:1; width:100%;"></div>
        </div>
        <div class="dash-skel-block" style="height:348px;">
          <div class="dash-skel-line" style="width:180px; height:16px;"></div>
          <div class="dash-skel-line" style="flex:1; width:100%;"></div>
        </div>
      </div>
    </div>
  `;
}

let activeDashCleanup = null;

export async function renderDashboard(container) {
  if (typeof activeDashCleanup === 'function') {
    activeDashCleanup();
    activeDashCleanup = null;
  }

  container.innerHTML = renderSkeleton();

  try {
    const [dashRes, shpRes, invRes, cdRes, docRes, notifications] = await Promise.all([
      api.get('/api/dashboard'),
      api.get('/api/shipments?pageSize=200').catch(() => ({ data: { items: [] } })),
      api.get('/api/invoices?pageSize=500').catch(() => ({ data: { items: [] } })),
      api.get('/api/customsDeclarations?pageSize=200').catch(() => ({ data: { items: [] } })),
      api.get('/api/documents?pageSize=500').catch(() => ({ data: { items: [] } })),
      computeSystemNotifications().catch(() => [])
    ]);

    refreshNotificationBadge(true);

    const dash = dashRes?.data || {};
    const allShipments = shpRes?.data?.items || shpRes?.data || [];
    const allInvoices = invRes?.data?.items || invRes?.data || [];
    const allCustoms = cdRes?.data?.items || cdRes?.data || [];
    const allDocs = docRes?.data?.items || docRes?.data || [];
    const user = auth.getUser();

    const readinessMap = new Map();
    allShipments.forEach(s => {
      readinessMap.set(s.id, computeShipmentReadiness(s, allInvoices, allCustoms, allDocs));
    });

    const state = {
      period: 'all',        // 'all' | 'year' | 'quarter' | 'month'
      typeFilter: 'all',    // 'all' | 'Import' | 'Export'
      chartMode: 'bar',     // 'bar' | 'trend' | 'net'
      alertTab: 'all',      // 'all' | 'eta' | 'docs' | 'customs'
      intelTab: 'eta',      // 'eta' | 'partners'
      recentFilter: 'all',  // 'all' | 'Import' | 'Export' | 'urgent'
      recentSearch: ''
    };

    const getScopedShipments = () => {
      const now = new Date();
      const curYear = now.getFullYear();
      const curMonth = now.getMonth();
      const curQuarter = Math.floor(curMonth / 3);

      return allShipments.filter(s => {
        if (state.typeFilter !== 'all' && s.type !== state.typeFilter) return false;
        if (state.period === 'all') return true;
        const dt = new Date(s.createdAt);
        if (Number.isNaN(dt.getTime())) return true;
        if (state.period === 'year') return dt.getFullYear() === curYear;
        if (state.period === 'quarter') return dt.getFullYear() === curYear && Math.floor(dt.getMonth() / 3) === curQuarter;
        if (state.period === 'month') return dt.getFullYear() === curYear && dt.getMonth() === curMonth;
        return true;
      });
    };

    const cloneShipmentById = (id) => {
      const src = allShipments.find(x => x.id === id);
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
      toast(`Đang nhân bản thông tin từ lô ${src.shipmentCode}`, 'info');
      window.appNavigateTo?.('shipment-form');
    };

    const openNewTypedShipment = (type) => {
      sessionStorage.removeItem('xnk_shipment_clone');
      sessionStorage.setItem('xnk_shipment_draft', JSON.stringify({
        shipmentId: null,
        type,
        currency: 'USD',
        formItems: []
      }));
      window.appNavigateTo?.('shipment-form');
    };

    let chartCleanup = null;

    const render = (animateChart = false) => {
      if (typeof chartCleanup === 'function') {
        chartCleanup();
        chartCleanup = null;
      }

      const scoped = getScopedShipments();
      const useBackendAllTotals = state.period === 'all' && state.typeFilter === 'all' && dash.totalImportShipments !== undefined;

      const impShipments = scoped.filter(s => s.type === 'Import');
      const expShipments = scoped.filter(s => s.type === 'Export');

      const totalImportVal = useBackendAllTotals
        ? Number(dash.totalImportValue || 0)
        : impShipments.reduce((sum, s) => sum + Number(s.totalValue || 0), 0);
      const totalExportVal = useBackendAllTotals
        ? Number(dash.totalExportValue || 0)
        : expShipments.reduce((sum, s) => sum + Number(s.totalValue || 0), 0);

      const impCount = useBackendAllTotals ? Number(dash.totalImportShipments || 0) : impShipments.length;
      const expCount = useBackendAllTotals ? Number(dash.totalExportShipments || 0) : expShipments.length;

      const totalTradeVal = totalImportVal + totalExportVal;
      const impShare = totalTradeVal > 0 ? Math.round((totalImportVal / totalTradeVal) * 100) : 0;
      const expShare = totalTradeVal > 0 ? 100 - impShare : 0;
      const netBalance = totalExportVal - totalImportVal;
      const totalQtyKg = scoped.reduce((sum, s) => sum + Number(s.totalQuantity || 0), 0);

      const activeList = scoped.filter(s => s.status !== 'Completed' && s.status !== 'Cancelled');
      const completedCount = scoped.filter(s => s.status === 'Completed').length;
      const pendingCount = useBackendAllTotals ? Number(dash.pendingShipments ?? activeList.length) : activeList.length;

      const urgentEtaList = activeList.filter(s => {
        const info = getEtaBadgeInfo(s);
        return info.cls === 'sev-danger' || info.cls === 'sev-warning';
      });
      const urgentEtaCount = urgentEtaList.length;

      const lockReadyCount = activeList.filter(s => readinessMap.get(s.id)?.isLockReady).length;
      const lockReadyPct = activeList.length > 0 ? Math.round((lockReadyCount / activeList.length) * 100) : 100;
      const pendingRatio = scoped.length > 0 ? Math.round((pendingCount / scoped.length) * 100) : 0;

      // Monthly Trade Data
      const nowYear = new Date().getFullYear();
      const monthlySeries = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, imp: 0, exp: 0, impCount: 0, expCount: 0 }));
      if (allShipments.length > 0) {
        allShipments.forEach(s => {
          const dt = new Date(s.createdAt);
          if (Number.isNaN(dt.getTime())) return;
          if (state.period !== 'all' && dt.getFullYear() !== nowYear) return;
          if (state.typeFilter !== 'all' && s.type !== state.typeFilter) return;
          const mIdx = dt.getMonth();
          if (s.type === 'Import') {
            monthlySeries[mIdx].imp += Number(s.totalValue || 0);
            monthlySeries[mIdx].impCount += 1;
          } else {
            monthlySeries[mIdx].exp += Number(s.totalValue || 0);
            monthlySeries[mIdx].expCount += 1;
          }
        });
      } else {
        (dash.monthlyImportValues || []).forEach(v => {
          if (monthlySeries[v.month - 1]) {
            monthlySeries[v.month - 1].imp = Number(v.value || 0);
            monthlySeries[v.month - 1].impCount = Number(v.count || 0);
          }
        });
        (dash.monthlyExportValues || []).forEach(v => {
          if (monthlySeries[v.month - 1]) {
            monthlySeries[v.month - 1].exp = Number(v.value || 0);
            monthlySeries[v.month - 1].expCount = Number(v.count || 0);
          }
        });
      }

      // Alerts filtered
      const alertCounts = {
        all: notifications.length,
        eta: notifications.filter(n => n.category === 'eta').length,
        docs: notifications.filter(n => n.category === 'docs').length,
        customs: notifications.filter(n => n.category === 'customs').length
      };
      const shownAlerts = notifications
        .filter(n => state.alertTab === 'all' || n.category === state.alertTab)
        .slice(0, 8);

      // Pipeline Stages
      const stages = [
        { key: 'draft',     label: 'Bản nháp',              color: '#94a3b8', statuses: ['Draft'] },
        { key: 'prep',      label: 'Chuẩn bị CT & Booking', color: '#0284c7', statuses: ['PreparingDocuments', 'BookingRequested', 'BookingConfirmed'] },
        { key: 'transit',   label: 'Đang vận chuyển',       color: '#4338ca', statuses: ['InTransit'] },
        { key: 'customs',   label: 'Cập cảng & Hải quan',   color: '#b45309', statuses: ['Arrived', 'CustomsProcessing', 'CustomsCleared', 'PendingImport'] },
        { key: 'payment',   label: 'Thanh toán ngoại tệ',   color: '#ea580c', statuses: ['PendingPayment', 'Paid30', 'Paid70'] },
        { key: 'completed', label: 'Hoàn thành (Chốt sổ)',  color: '#047857', statuses: ['Completed'] }
      ];
      const maxStageCount = Math.max(1, ...stages.map(st => scoped.filter(s => st.statuses.includes(s.status)).length));

      // Customs Donut Data
      const scopedIds = new Set(scoped.map(s => String(s.id).toLowerCase()));
      const scopedCustoms = allCustoms.filter(c => scopedIds.has(String(c.shipmentId || '').toLowerCase()));
      const greenCd = scopedCustoms.filter(c => c.status === 1 || String(c.status).toLowerCase() === 'green').length;
      const yellowCd = scopedCustoms.filter(c => c.status === 2 || String(c.status).toLowerCase() === 'yellow').length;
      const redCd = scopedCustoms.filter(c => c.status === 3 || String(c.status).toLowerCase() === 'red').length;
      const otherCd = Math.max(0, scopedCustoms.length - greenCd - yellowCd - redCd);
      const totalCd = scopedCustoms.length;
      const totalTaxVnd = scopedCustoms.reduce((s, c) => s + Number(c.totalTax || 0), 0);

      // Doc completeness matrix
      const docBase = activeList.length ? activeList : scoped;
      const pctOf = (fn) => docBase.length ? Math.round((docBase.filter(s => fn(readinessMap.get(s.id))).length / docBase.length) * 100) : 0;
      const docStats = [
        { label: 'Hợp đồng (Contract)', pct: pctOf(r => r?.hasContract) },
        { label: 'Commercial Invoice', pct: pctOf(r => r?.hasInvoice) },
        { label: 'Packing List', pct: pctOf(r => r?.hasPacking) },
        { label: 'Vận đơn B/L & HQ', pct: pctOf(r => r?.hasBL && r?.hasCustoms) }
      ];

      // Upcoming ETA & Top Partners
      const upcomingEtaList = [...activeList]
        .sort((a, b) => {
          if (!a.expectedDate && !b.expectedDate) return 0;
          if (!a.expectedDate) return 1;
          if (!b.expectedDate) return -1;
          return new Date(a.expectedDate) - new Date(b.expectedDate);
        })
        .slice(0, 5);

      const partnerAgg = new Map();
      scoped.forEach(s => {
        const name = s.type === 'Export' ? (s.customerName || 'Khách hàng lẻ') : (s.supplierName || 'NCC chưa gán');
        const key = `${s.type}:${name}`;
        const prev = partnerAgg.get(key) || { name, type: s.type, value: 0, count: 0 };
        prev.value += Number(s.totalValue || 0);
        prev.count += 1;
        partnerAgg.set(key, prev);
      });
      const topPartners = Array.from(partnerAgg.values()).sort((a, b) => b.value - a.value).slice(0, 5);
      const maxPartnerVal = Math.max(1, ...topPartners.map(p => p.value));

      // Recent Shipments Table Rows
      const recentSource = allShipments.length > 0 ? scoped : (dash.recentShipments || []).map(r => ({
        ...r,
        supplierName: r.partnerName,
        customerName: r.partnerName
      }));
      const qRecent = state.recentSearch.trim().toLowerCase();
      const recentFiltered = recentSource.filter(s => {
        if (state.recentFilter === 'Import' && s.type !== 'Import') return false;
        if (state.recentFilter === 'Export' && s.type !== 'Export') return false;
        if (state.recentFilter === 'urgent') {
          const etaMeta = getEtaBadgeInfo(s);
          const ready = readinessMap.get(s.id);
          if (s.status === 'Completed' || (!etaMeta.cls && ready?.isLockReady)) return false;
        }
        if (qRecent) {
          const hay = `${s.shipmentCode || ''} ${s.supplierName || ''} ${s.customerName || ''} ${s.blNumber || ''}`.toLowerCase();
          if (!hay.includes(qRecent)) return false;
        }
        return true;
      }).slice(0, 10);

      // Donut SVG segments (r=42 => C=263.89)
      const C = 2 * Math.PI * 42;
      const cdSegs = [
        { key: 'green', label: 'Luồng xanh', count: greenCd, color: '#047857' },
        { key: 'yellow', label: 'Luồng vàng', count: yellowCd, color: '#d97706' },
        { key: 'red', label: 'Luồng đỏ', count: redCd, color: '#b91c1c' },
        { key: 'other', label: 'Chờ phân luồng', count: otherCd, color: '#94a3b8' }
      ];
      let offsetAcc = 0;
      const donutCircles = totalCd > 0
        ? cdSegs.filter(seg => seg.count > 0).map(seg => {
            const len = (seg.count / totalCd) * C;
            const el = `<circle class="dash-donut-seg" data-donut-label="${esc(seg.label)}" data-donut-count="${seg.count}" cx="58" cy="58" r="42" fill="none" stroke="${seg.color}" stroke-width="11" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offsetAcc).toFixed(2)}" transform="rotate(-90 58 58)" />`;
            offsetAcc += len;
            return el;
          }).join('')
        : `<circle cx="58" cy="58" r="42" fill="none" stroke="var(--d-border)" stroke-width="11" />`;

      const todayVi = new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
      const displayName = user?.fullName || user?.name || user?.username || 'Quản trị viên';
      const firstUrgent = urgentEtaList[0];
      const firstUrgentEta = firstUrgent ? getEtaBadgeInfo(firstUrgent) : null;

      container.innerHTML = `
        <div class="dash-root">
          <!-- BAND 1: COMMAND TOPBAR -->
          <header class="dash-topbar">
            <div class="dash-topbar-left">
              <div class="dash-title-row">
                <h1 class="dash-title">Tổng quan xuất nhập khẩu</h1>
                ${firstUrgent ? `
                  <button type="button" class="dash-urgent-pill ${firstUrgentEta.cls === 'sev-danger' ? 'is-critical' : ''}" data-open-shipment="${esc(firstUrgent.id)}" title="Mở hồ sơ lô hàng cần chú ý lịch tàu">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                    <span>${esc(firstUrgent.shipmentCode)}: ${esc(firstUrgentEta.text)}</span>
                  </button>
                ` : ''}
              </div>
              <p class="dash-subtitle">Xin chào ${esc(displayName)}, ${esc(todayVi)}</p>
            </div>

            <div class="dash-topbar-right">
              <div class="dash-seg-group" role="group" aria-label="Lọc kỳ báo cáo">
                <button type="button" class="dash-seg-btn ${state.period === 'all' ? 'active' : ''}" data-period="all">Tất cả</button>
                <button type="button" class="dash-seg-btn ${state.period === 'year' ? 'active' : ''}" data-period="year">Năm nay</button>
                <button type="button" class="dash-seg-btn ${state.period === 'quarter' ? 'active' : ''}" data-period="quarter">Quý này</button>
                <button type="button" class="dash-seg-btn ${state.period === 'month' ? 'active' : ''}" data-period="month">Tháng này</button>
              </div>

              <div class="dash-seg-group" role="group" aria-label="Lọc loại hình">
                <button type="button" class="dash-seg-btn ${state.typeFilter === 'all' ? 'active' : ''}" data-type="all">Cả hai</button>
                <button type="button" class="dash-seg-btn ${state.typeFilter === 'Import' ? 'active' : ''}" data-type="Import">Nhập khẩu</button>
                <button type="button" class="dash-seg-btn ${state.typeFilter === 'Export' ? 'active' : ''}" data-type="Export">Xuất khẩu</button>
              </div>

              <div class="dash-actions">
                <button type="button" class="dash-btn dash-btn-primary" id="dash-btn-new-imp">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  Tạo lô nhập
                </button>
                <button type="button" class="dash-btn dash-btn-export" id="dash-btn-new-exp">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  Tạo lô xuất
                </button>
                <button type="button" class="dash-btn" id="dash-btn-docs" title="Mở kho chứng từ">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                  Kho chứng từ
                </button>
                <button type="button" class="dash-btn dash-btn-icon" id="dash-btn-refresh" title="Tải lại dữ liệu">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
                </button>
              </div>
            </div>
          </header>

          <!-- BAND 2: UNIFIED FINANCIAL LEDGER STRIP -->
          <section class="dash-ledger-strip" aria-label="Chỉ số tổng hợp xuất nhập khẩu">
            <article class="dash-ledger-cell" style="--cell-accent:var(--d-import); --cell-accent-soft:var(--d-import-soft);" data-nav="shipments-import">
              <div class="dash-ledger-head">
                <span class="dash-ledger-label">Kim ngạch nhập khẩu</span>
                <span class="dash-ledger-tag">${impShare}%</span>
              </div>
              <div class="dash-ledger-value" id="kpi-val-import">${fmtMoney(totalImportVal)}</div>
              <div class="dash-ledger-foot">
                <div class="dash-ledger-meta">
                  <span><strong>${impCount}</strong> lô nhập khẩu</span>
                  <span>Tỷ trọng nhập</span>
                </div>
                <div class="dash-meter"><div class="dash-meter-fill" style="width:${impShare}%;"></div></div>
              </div>
            </article>

            <article class="dash-ledger-cell" style="--cell-accent:var(--d-export); --cell-accent-soft:var(--d-export-soft);" data-nav="shipments-export">
              <div class="dash-ledger-head">
                <span class="dash-ledger-label">Kim ngạch xuất khẩu</span>
                <span class="dash-ledger-tag">${expShare}%</span>
              </div>
              <div class="dash-ledger-value" id="kpi-val-export">${fmtMoney(totalExportVal)}</div>
              <div class="dash-ledger-foot">
                <div class="dash-ledger-meta">
                  <span><strong>${expCount}</strong> lô xuất khẩu</span>
                  <span>Tỷ trọng xuất</span>
                </div>
                <div class="dash-meter"><div class="dash-meter-fill" style="width:${expShare}%;"></div></div>
              </div>
            </article>

            <article class="dash-ledger-cell" style="--cell-accent:${netBalance >= 0 ? 'var(--d-export)' : 'var(--d-crimson)'}; --cell-accent-soft:${netBalance >= 0 ? 'var(--d-export-soft)' : 'var(--d-crimson-soft)'};" data-nav="reports-summary">
              <div class="dash-ledger-head">
                <span class="dash-ledger-label">Cán cân thương mại</span>
                <span class="dash-ledger-tag">${netBalance >= 0 ? 'Xuất siêu' : 'Nhập siêu'}</span>
              </div>
              <div class="dash-ledger-value ${netBalance >= 0 ? 'is-positive' : 'is-negative'}" id="kpi-val-net">
                ${netBalance >= 0 ? '+' : '-'}${fmtMoney(Math.abs(netBalance))}
              </div>
              <div class="dash-ledger-foot">
                <div class="dash-ledger-meta">
                  <span>Sản lượng</span>
                  <strong>${(totalQtyKg / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tấn</strong>
                </div>
                <div class="dash-meter"><div class="dash-meter-fill" style="width:100%;"></div></div>
              </div>
            </article>

            <article class="dash-ledger-cell" style="--cell-accent:var(--d-amber); --cell-accent-soft:var(--d-amber-soft);" data-nav="shipments">
              <div class="dash-ledger-head">
                <span class="dash-ledger-label">Lô hàng đang xử lý</span>
                <span class="dash-ledger-tag">${urgentEtaCount > 0 ? `${urgentEtaCount} cảnh báo ETA` : 'Ổn định'}</span>
              </div>
              <div class="dash-ledger-value" id="kpi-val-pending">${pendingCount}</div>
              <div class="dash-ledger-foot">
                <div class="dash-ledger-meta">
                  <span>Đã chốt sổ: <strong>${completedCount}</strong> lô</span>
                  <span>${pendingRatio}%</span>
                </div>
                <div class="dash-meter"><div class="dash-meter-fill" style="width:${pendingRatio}%;"></div></div>
              </div>
            </article>

            <article class="dash-ledger-cell" style="--cell-accent:${lockReadyPct >= 80 ? 'var(--d-export)' : 'var(--d-indigo)'}; --cell-accent-soft:${lockReadyPct >= 80 ? 'var(--d-export-soft)' : 'var(--d-indigo-soft)'};" data-nav="system-notifications">
              <div class="dash-ledger-head">
                <span class="dash-ledger-label">Hồ sơ đủ chốt sổ</span>
                <span class="dash-ledger-tag">${notifications.length} cảnh báo</span>
              </div>
              <div class="dash-ledger-value" id="kpi-val-ready">${lockReadyPct}%</div>
              <div class="dash-ledger-foot">
                <div class="dash-ledger-meta">
                  <span><strong>${lockReadyCount}/${activeList.length}</strong> lô sẵn sàng</span>
                  <span>5 bộ CT</span>
                </div>
                <div class="dash-meter"><div class="dash-meter-fill" style="width:${lockReadyPct}%;"></div></div>
              </div>
            </article>
          </section>

          <!-- BAND 3: ASYMMETRIC ANALYTICS WORKSPACE -->
          <section class="dash-grid-main">
            <div class="dash-panel">
              <div class="dash-panel-head">
                <div class="dash-panel-heading">
                  <h2 class="dash-panel-title">Kim ngạch nhập xuất theo tháng (${nowYear})</h2>
                  <span class="dash-panel-sub">Di chuột qua từng tháng để xem chi tiết kim ngạch, số lô và cán cân ròng</span>
                </div>
                <div class="dash-seg-group" role="group" aria-label="Chế độ biểu đồ">
                  <button type="button" class="dash-seg-btn ${state.chartMode === 'bar' ? 'active' : ''}" data-chart="bar">So sánh cột</button>
                  <button type="button" class="dash-seg-btn ${state.chartMode === 'trend' ? 'active' : ''}" data-chart="trend">Xu hướng</button>
                  <button type="button" class="dash-seg-btn ${state.chartMode === 'net' ? 'active' : ''}" data-chart="net">Cán cân ròng</button>
                </div>
              </div>
              <div class="dash-panel-body">
                <div class="dash-chart-meta">
                  <div class="dash-legend">
                    <span class="dash-legend-item"><span class="dash-legend-mark" style="background:var(--d-import);"></span>Nhập khẩu (${fmtCompactMoney(totalImportVal)})</span>
                    <span class="dash-legend-item"><span class="dash-legend-mark" style="background:var(--d-export);"></span>Xuất khẩu (${fmtCompactMoney(totalExportVal)})</span>
                  </div>
                  <div class="dash-catalog-summary">
                    <span>Sản phẩm: <strong>${dash.totalProducts ?? 0}</strong></span>
                    <span>NCC: <strong>${dash.totalSuppliers ?? 0}</strong></span>
                    <span>Khách hàng: <strong>${dash.totalCustomers ?? 0}</strong></span>
                  </div>
                </div>
                <div class="dash-chart-stage" id="dashChartStage">
                  <canvas id="dashCanvas" class="dash-chart-canvas"></canvas>
                  <div id="dashChartTooltip" class="dash-chart-tooltip"></div>
                </div>
              </div>
            </div>

            <div class="dash-panel">
              <div class="dash-panel-head">
                <div class="dash-panel-heading">
                  <h2 class="dash-panel-title">Cảnh báo cần xử lý</h2>
                  <span class="dash-panel-sub">Quét tự động lịch tàu ETA, chứng từ và tờ khai hải quan</span>
                </div>
              </div>
              <div class="dash-filter-tabs" role="tablist">
                <button type="button" class="dash-filter-tab ${state.alertTab === 'all' ? 'active' : ''}" data-alert-tab="all">Tất cả (${alertCounts.all})</button>
                <button type="button" class="dash-filter-tab ${state.alertTab === 'eta' ? 'active' : ''}" data-alert-tab="eta">Lịch ETA (${alertCounts.eta})</button>
                <button type="button" class="dash-filter-tab ${state.alertTab === 'docs' ? 'active' : ''}" data-alert-tab="docs">Chứng từ (${alertCounts.docs})</button>
                <button type="button" class="dash-filter-tab ${state.alertTab === 'customs' ? 'active' : ''}" data-alert-tab="customs">Hải quan (${alertCounts.customs})</button>
              </div>
              <div class="dash-alert-feed">
                ${shownAlerts.length === 0 ? `
                  <div class="dash-empty">
                    <span>Không có cảnh báo nào ở nhóm này.</span>
                  </div>
                ` : shownAlerts.map(a => `
                  <div class="dash-alert-row sev-${esc(a.severity)}" data-open-shipment="${esc(a.shipmentId || '')}">
                    <div class="dash-alert-content">
                      <div class="dash-alert-top">
                        <span class="dash-alert-title">${esc(a.title)}</span>
                        <span class="dash-sev-tag sev-${esc(a.severity)}">${esc(a.severityLabel)}</span>
                      </div>
                      <span class="dash-alert-desc">${esc(a.desc)}</span>
                    </div>
                  </div>
                `).join('')}
              </div>
              <div class="dash-panel-foot">
                <span>Hiển thị ${shownAlerts.length} trên ${alertCounts[state.alertTab]} cảnh báo</span>
                <button type="button" class="dash-text-link" id="dash-btn-all-notifs">Trung tâm thông báo</button>
              </div>
            </div>
          </section>

          <!-- BAND 4: OPERATIONAL INTELLIGENCE -->
          <section class="dash-grid-ops">
            <div class="dash-panel">
              <div class="dash-panel-head">
                <div class="dash-panel-heading">
                  <h2 class="dash-panel-title">Tiến độ vòng đời lô hàng</h2>
                  <span class="dash-panel-sub">Phân bổ ${scoped.length} lô theo giai đoạn xử lý</span>
                </div>
                <button type="button" class="dash-text-link" id="dash-btn-all-shipments">Xem tất cả</button>
              </div>
              <div class="dash-panel-body">
                <div class="dash-pipeline-list">
                  ${stages.map(st => {
                    const cnt = scoped.filter(s => st.statuses.includes(s.status)).length;
                    const pct = Math.round((cnt / maxStageCount) * 100);
                    return `
                      <div class="dash-pipe-item" data-nav="shipments">
                        <div class="dash-pipe-head">
                          <span class="dash-pipe-name"><span class="dash-dot" style="background:${st.color};"></span>${esc(st.label)}</span>
                          <span class="dash-pipe-count"><strong>${cnt}</strong> lô</span>
                        </div>
                        <div class="dash-bar-track">
                          <div class="dash-bar-fill" style="width:${pct}%; background:${st.color};"></div>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>

            <div class="dash-panel">
              <div class="dash-panel-head">
                <div class="dash-panel-heading">
                  <h2 class="dash-panel-title">Hải quan và độ đủ hồ sơ</h2>
                  <span class="dash-panel-sub">Thuế ghi nhận: ${fmtMoney(totalTaxVnd, 'VND')}</span>
                </div>
                <button type="button" class="dash-text-link" id="dash-btn-customs">Mở tờ khai</button>
              </div>
              <div class="dash-panel-body">
                <div class="dash-donut-layout">
                  <div class="dash-donut-box">
                    <svg viewBox="0 0 116 116" width="116" height="116">
                      <circle cx="58" cy="58" r="42" fill="none" stroke="var(--d-surface-hover)" stroke-width="11"></circle>
                      ${donutCircles}
                    </svg>
                    <div class="dash-donut-center">
                      <span class="dash-donut-num" id="dashDonutCenterNum">${totalCd}</span>
                      <span class="dash-donut-lbl" id="dashDonutCenterLbl">Tờ khai</span>
                    </div>
                  </div>
                  <div class="dash-donut-legend">
                    ${cdSegs.map(seg => `
                      <div class="dash-donut-leg-row" data-donut-label="${esc(seg.label)}" data-donut-count="${seg.count}">
                        <span class="dash-pipe-name"><span class="dash-dot" style="background:${seg.color};"></span>${esc(seg.label)}</span>
                        <strong>${seg.count}</strong>
                      </div>
                    `).join('')}
                  </div>
                </div>
                <div class="dash-doc-grid">
                  ${docStats.map(ds => {
                    const barColor = ds.pct >= 80 ? 'var(--d-export)' : ds.pct >= 40 ? 'var(--d-amber)' : 'var(--d-crimson)';
                    return `
                      <div class="dash-doc-item">
                        <div class="dash-doc-top">
                          <span class="dash-doc-name">${esc(ds.label)}</span>
                          <span class="dash-doc-pct" style="color:${barColor};">${ds.pct}%</span>
                        </div>
                        <div class="dash-bar-track"><div class="dash-bar-fill" style="width:${ds.pct}%; background:${barColor};"></div></div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>

            <div class="dash-panel">
              <div class="dash-panel-head">
                <div class="dash-panel-heading">
                  <h2 class="dash-panel-title">${state.intelTab === 'eta' ? 'Lịch tàu sắp cập cảng' : 'Đối tác theo kim ngạch'}</h2>
                  <span class="dash-panel-sub">${state.intelTab === 'eta' ? 'Sắp xếp theo ngày ETA gần nhất' : 'Top 5 nhà cung cấp và khách hàng'}</span>
                </div>
                <div class="dash-seg-group" role="group" aria-label="Chuyển danh sách theo dõi">
                  <button type="button" class="dash-seg-btn ${state.intelTab === 'eta' ? 'active' : ''}" data-intel="eta">Lịch ETA</button>
                  <button type="button" class="dash-seg-btn ${state.intelTab === 'partners' ? 'active' : ''}" data-intel="partners">Đối tác</button>
                </div>
              </div>
              <div class="dash-panel-body">
                ${state.intelTab === 'eta' ? (
                  upcomingEtaList.length === 0 ? `
                    <div class="dash-empty"><span>Chưa có lô hàng nào đang chạy lịch tàu.</span></div>
                  ` : `<div class="dash-list-stack">${upcomingEtaList.map(s => {
                      const etaInfo = getEtaBadgeInfo(s);
                      const partner = s.type === 'Export' ? (s.customerName || '---') : (s.supplierName || '---');
                      return `
                        <div class="dash-list-row" data-open-shipment="${esc(s.id)}">
                          <div class="dash-list-primary">
                            <span class="dash-code">${esc(s.shipmentCode)} <span style="font-family:var(--d-font); font-weight:500; color:var(--d-ink-muted);">(${s.type === 'Export' ? 'Xuất' : 'Nhập'})</span></span>
                            <span class="dash-list-sub" title="${esc(partner)}">${esc(partner)}</span>
                          </div>
                          <span class="dash-sev-tag ${esc(etaInfo.cls || 'sev-info')}">${esc(etaInfo.text)}</span>
                        </div>
                      `;
                    }).join('')}</div>`
                ) : (
                  topPartners.length === 0 ? `
                    <div class="dash-empty"><span>Chưa có dữ liệu giao dịch theo đối tác trong kỳ này.</span></div>
                  ` : `<div class="dash-list-stack">${topPartners.map(p => {
                      const pct = Math.round((p.value / maxPartnerVal) * 100);
                      return `
                        <div class="dash-partner-item" data-nav="${p.type === 'Export' ? 'partners-customers' : 'partners-suppliers'}">
                          <div class="dash-partner-top">
                            <span class="dash-partner-name" title="${esc(p.name)}">${esc(p.name)}</span>
                            <span class="dash-partner-val">${fmtCompactMoney(p.value)}</span>
                          </div>
                          <div class="dash-partner-bar-row">
                            <div class="dash-bar-track" style="flex:1;"><div class="dash-bar-fill" style="width:${pct}%; background:${p.type === 'Export' ? 'var(--d-export)' : 'var(--d-import)'};"></div></div>
                            <span class="dash-partner-count">${p.count} lô</span>
                          </div>
                        </div>
                      `;
                    }).join('')}</div>`
                )}
              </div>
            </div>
          </section>

          <!-- BAND 5: RECENT SHIPMENTS LEDGER TABLE -->
          <section class="dash-panel">
            <div class="dash-panel-head">
              <div class="dash-panel-heading">
                <h2 class="dash-panel-title">Lô hàng xuất nhập khẩu gần đây</h2>
                <span class="dash-panel-sub">Hiển thị ${recentFiltered.length} lô phù hợp. Chọn mã lô để mở chi tiết hồ sơ hoặc nhân bản.</span>
              </div>
              <div class="dash-table-tools">
                <div class="dash-seg-group" role="group" aria-label="Lọc danh sách lô hàng gần đây">
                  <button type="button" class="dash-seg-btn ${state.recentFilter === 'all' ? 'active' : ''}" data-recent="all">Tất cả</button>
                  <button type="button" class="dash-seg-btn ${state.recentFilter === 'Import' ? 'active' : ''}" data-recent="Import">Nhập khẩu</button>
                  <button type="button" class="dash-seg-btn ${state.recentFilter === 'Export' ? 'active' : ''}" data-recent="Export">Xuất khẩu</button>
                  <button type="button" class="dash-seg-btn ${state.recentFilter === 'urgent' ? 'active' : ''}" data-recent="urgent">Cần xử lý</button>
                </div>
                <div class="dash-search-wrap">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                  <input type="text" id="dashRecentSearch" class="dash-search-input" value="${esc(state.recentSearch)}" placeholder="Tìm mã lô, đối tác, B/L...">
                </div>
              </div>
            </div>
            <div class="dash-table-wrap">
              <table class="dash-table">
                <thead>
                  <tr>
                    <th>Mã lô hàng</th>
                    <th>Loại hình</th>
                    <th>Đối tác</th>
                    <th>ETA cập cảng</th>
                    <th>Độ đủ chứng từ</th>
                    <th>Trạng thái</th>
                    <th style="text-align:right;">Tổng giá trị</th>
                    <th style="text-align:center;">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${recentFiltered.length === 0 ? `
                    <tr>
                      <td colspan="8">
                        <div class="dash-empty">
                          <span>Không có lô hàng nào phù hợp với bộ lọc hiện tại.</span>
                        </div>
                      </td>
                    </tr>
                  ` : recentFiltered.map(s => {
                    const stMeta = STATUS_META[s.status] || { label: s.status || 'Bản nháp', color: '#94a3b8' };
                    const etaMeta = getEtaBadgeInfo(s);
                    const ready = readinessMap.get(s.id) || { score: 0, total: 5 };
                    const readyPct = Math.round((ready.score / ready.total) * 100);
                    const partner = s.type === 'Export' ? (s.customerName || s.partnerName || '---') : (s.supplierName || s.partnerName || '---');
                    const readyColor = readyPct === 100 ? 'var(--d-export)' : readyPct >= 60 ? 'var(--d-import)' : 'var(--d-amber)';
                    return `
                      <tr>
                        <td><span class="dash-code-link" data-open-shipment="${esc(s.id)}">${esc(s.shipmentCode)}</span></td>
                        <td><span class="dash-type-tag ${s.type === 'Export' ? 'is-export' : 'is-import'}">${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'}</span></td>
                        <td style="max-width:220px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${esc(partner)}">${esc(partner)}</td>
                        <td>
                          ${etaMeta.cls
                            ? `<span class="dash-sev-tag ${esc(etaMeta.cls)}">${esc(etaMeta.text)}</span>`
                            : `<span style="color:var(--d-ink-muted); font-variant-numeric:tabular-nums;">${esc(etaMeta.text)}</span>`}
                        </td>
                        <td>
                          <div class="dash-readiness" title="Đã đủ ${ready.score}/5 bộ chứng từ và file đính kèm">
                            <span class="dash-readiness-bar"><span style="width:${readyPct}%; background:${readyColor};"></span></span>
                            <span>${ready.score}/5</span>
                          </div>
                        </td>
                        <td>
                          <span class="dash-status-pill">
                            <span class="dash-dot" style="background:${stMeta.color};"></span>
                            ${esc(stMeta.label)}
                          </span>
                        </td>
                        <td class="dash-money-cell">${fmtMoney(s.totalValue, s.currency)}</td>
                        <td style="text-align:center;">
                          <div class="dash-row-actions">
                            <button type="button" class="dash-row-action is-primary" data-open-shipment="${esc(s.id)}">Chi tiết</button>
                            <button type="button" class="dash-row-action" data-clone-shipment="${esc(s.id)}" title="Nhân bản thông tin lô hàng này">Nhân bản</button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      `;

      // Interactive Donut Hover Readout
      const centerNum = document.getElementById('dashDonutCenterNum');
      const centerLbl = document.getElementById('dashDonutCenterLbl');
      container.querySelectorAll('[data-donut-label]').forEach(el => {
        el.addEventListener('mouseenter', () => {
          if (centerNum) centerNum.textContent = el.getAttribute('data-donut-count');
          if (centerLbl) centerLbl.textContent = el.getAttribute('data-donut-label');
        });
        el.addEventListener('mouseleave', () => {
          if (centerNum) centerNum.textContent = String(totalCd);
          if (centerLbl) centerLbl.textContent = 'Tờ khai';
        });
      });

      // Bind interactive controls
      container.querySelectorAll('[data-period]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.period = btn.getAttribute('data-period');
          render(false);
        });
      });

      container.querySelectorAll('[data-type]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.typeFilter = btn.getAttribute('data-type');
          render(false);
        });
      });

      container.querySelectorAll('[data-chart]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.chartMode = btn.getAttribute('data-chart');
          render(false);
        });
      });

      container.querySelectorAll('[data-alert-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.alertTab = btn.getAttribute('data-alert-tab');
          render(false);
        });
      });

      container.querySelectorAll('[data-intel]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.intelTab = btn.getAttribute('data-intel');
          render(false);
        });
      });

      container.querySelectorAll('[data-recent]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.recentFilter = btn.getAttribute('data-recent');
          render(false);
        });
      });

      const recentSearchEl = container.querySelector('#dashRecentSearch');
      recentSearchEl?.addEventListener('input', (e) => {
        state.recentSearch = e.target.value;
        const pos = e.target.selectionStart;
        render(false);
        const nextInp = container.querySelector('#dashRecentSearch');
        if (nextInp) {
          nextInp.focus();
          nextInp.setSelectionRange(pos, pos);
        }
      });

      container.querySelector('#dash-btn-new-imp')?.addEventListener('click', () => openNewTypedShipment('Import'));
      container.querySelector('#dash-btn-new-exp')?.addEventListener('click', () => openNewTypedShipment('Export'));
      container.querySelector('#dash-btn-docs')?.addEventListener('click', () => window.appNavigateTo?.('documents'));
      container.querySelector('#dash-btn-all-notifs')?.addEventListener('click', () => window.appNavigateTo?.('system-notifications'));
      container.querySelector('#dash-btn-all-shipments')?.addEventListener('click', () => window.appNavigateTo?.('shipments'));
      container.querySelector('#dash-btn-customs')?.addEventListener('click', () => window.appNavigateTo?.('customs-declarations'));

      container.querySelector('#dash-btn-refresh')?.addEventListener('click', (e) => {
        const svg = e.currentTarget.querySelector('svg');
        svg?.classList.add('is-spinning');
        renderDashboard(container);
      });

      container.querySelectorAll('[data-nav]').forEach(el => {
        el.addEventListener('click', () => {
          const target = el.getAttribute('data-nav');
          if (target) window.appNavigateTo?.(target);
        });
      });

      container.querySelectorAll('[data-open-shipment]').forEach(el => {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = el.getAttribute('data-open-shipment');
          if (id) window.appNavigateTo?.('shipment-detail', id);
        });
      });

      container.querySelectorAll('[data-clone-shipment]').forEach(el => {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = el.getAttribute('data-clone-shipment');
          if (id) cloneShipmentById(id);
        });
      });

      chartCleanup = initInteractiveChart('dashCanvas', 'dashChartTooltip', monthlySeries, state.chartMode, animateChart);
      activeDashCleanup = chartCleanup;
    };

    render(true);
  } catch (err) {
    container.innerHTML = `
      <div class="dash-root">
        <div class="dash-panel dash-error-panel">
          <h2 class="dash-error-title">Không thể tải dữ liệu Dashboard</h2>
          <p class="dash-error-desc">${esc(err?.message || 'Kết nối đến máy chủ API bị gián đoạn. Kiểm tra trạng thái máy chủ và thử tải lại.')}</p>
          <button type="button" class="dash-btn dash-btn-primary" id="dash-retry-btn">Thử tải lại</button>
        </div>
      </div>
    `;
    container.querySelector('#dash-retry-btn')?.addEventListener('click', () => renderDashboard(container));
  }
}

function initInteractiveChart(canvasId, tooltipId, series, mode = 'bar', animate = true) {
  const cvs = document.getElementById(canvasId);
  const tooltip = document.getElementById(tooltipId);
  if (!cvs || !cvs.parentElement) return () => {};

  const ctx = cvs.getContext('2d');
  const months = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'];
  const rawMax = mode === 'net'
    ? Math.max(10000, ...series.map(s => Math.abs(s.exp - s.imp)))
    : Math.max(10000, ...series.flatMap(s => [s.imp, s.exp]));
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const niceMax = Math.ceil((rawMax * 1.18) / magnitude) * magnitude;

  let hoverIndex = -1;
  let animProgress = (animate && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) ? 0 : 1;
  let rafId = null;

  const drawFrame = () => {
    const parent = cvs.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = parent.clientWidth;
    const h = parent.clientHeight || 272;
    if (w <= 0) return;

    cvs.width = w * dpr;
    cvs.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.13)' : 'rgba(15, 23, 42, 0.07)';
    const zeroColor = isDark ? 'rgba(148, 163, 184, 0.36)' : 'rgba(15, 23, 42, 0.2)';
    const labelColor = isDark ? '#94a3b8' : '#64748b';
    const activeLabelColor = isDark ? '#f8fafc' : '#0f172a';
    const impColor = isDark ? '#60a5fa' : '#1d4ed8';
    const expColor = isDark ? '#34d399' : '#047857';
    const negColor = isDark ? '#f87171' : '#b91c1c';

    const padL = 58;
    const padR = 14;
    const padT = 18;
    const padB = 28;
    const cW = w - padL - padR;
    const cH = h - padT - padB;
    const slotW = cW / 12;

    if (mode === 'net') {
      const midY = padT + cH / 2;
      ctx.lineWidth = 1;
      ctx.font = '500 11px "IBM Plex Sans", Inter, sans-serif';
      for (let i = 0; i <= 4; i++) {
        const y = padT + (cH / 4) * i;
        const val = niceMax * (1 - i / 2);
        ctx.strokeStyle = i === 2 ? zeroColor : gridColor;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();

        ctx.fillStyle = labelColor;
        ctx.textAlign = 'right';
        ctx.fillText(fmtCompactMoney(val), padL - 10, y + 4);
      }

      if (hoverIndex >= 0 && hoverIndex < 12) {
        const hx = padL + hoverIndex * slotW;
        ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.08)' : 'rgba(15, 41, 66, 0.04)';
        ctx.fillRect(hx + 2, padT, slotW - 4, cH);
      }

      const barW = Math.max(10, Math.min(22, slotW * 0.42));
      series.forEach((pt, i) => {
        const cx = padL + i * slotW + slotW / 2;
        const net = pt.exp - pt.imp;
        const bh = (Math.abs(net) / niceMax) * (cH / 2) * animProgress;
        ctx.textAlign = 'center';
        ctx.fillStyle = i === hoverIndex ? activeLabelColor : labelColor;
        ctx.font = i === hoverIndex ? '600 11px "IBM Plex Sans", Inter, sans-serif' : '500 11px "IBM Plex Sans", Inter, sans-serif';
        ctx.fillText(months[i], cx, h - 8);

        if (bh > 1) {
          const pos = net >= 0;
          ctx.fillStyle = pos ? expColor : negColor;
          drawRoundedRect(ctx, cx - barW / 2, pos ? midY - bh : midY, barW, bh, 3, pos);
          ctx.fill();
        }
      });
      return;
    }

    // Standard horizontal gridlines & Y ticks
    ctx.lineWidth = 1;
    ctx.font = '500 11px "IBM Plex Sans", Inter, sans-serif';
    for (let i = 0; i <= 4; i++) {
      const y = padT + (cH / 4) * i;
      const tickVal = niceMax * (1 - i / 4);
      ctx.strokeStyle = i === 4 ? zeroColor : gridColor;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();

      ctx.fillStyle = labelColor;
      ctx.textAlign = 'right';
      ctx.fillText(fmtCompactMoney(tickVal), padL - 10, y + 4);
    }

    // Hover column highlight
    if (hoverIndex >= 0 && hoverIndex < 12) {
      const hx = padL + hoverIndex * slotW;
      ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.08)' : 'rgba(15, 41, 66, 0.04)';
      ctx.fillRect(hx + 2, padT, slotW - 4, cH);
    }

    // X-axis labels
    ctx.textAlign = 'center';
    for (let i = 0; i < 12; i++) {
      const cx = padL + i * slotW + slotW / 2;
      ctx.fillStyle = i === hoverIndex ? activeLabelColor : labelColor;
      ctx.font = i === hoverIndex ? '600 11px "IBM Plex Sans", Inter, sans-serif' : '500 11px "IBM Plex Sans", Inter, sans-serif';
      ctx.fillText(months[i], cx, h - 8);
    }

    if (mode === 'bar') {
      const barW = Math.max(8, Math.min(18, slotW * 0.28));
      const gap = 3;
      series.forEach((pt, i) => {
        const cx = padL + i * slotW + slotW / 2;
        const impH = (pt.imp / niceMax) * cH * animProgress;
        const expH = (pt.exp / niceMax) * cH * animProgress;

        if (impH > 0) {
          ctx.fillStyle = impColor;
          drawRoundedRect(ctx, cx - barW - gap / 2, padT + cH - impH, barW, impH, 3, true);
          ctx.fill();
          if (animProgress > 0.9) {
            ctx.fillStyle = labelColor;
            ctx.font = '600 10px "IBM Plex Sans", Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(fmtCompactMoney(pt.imp), cx - barW / 2 - gap / 2, Math.max(padT - 4, padT + cH - impH - 6));
          }
        }
        if (expH > 0) {
          ctx.fillStyle = expColor;
          drawRoundedRect(ctx, cx + gap / 2, padT + cH - expH, barW, expH, 3, true);
          ctx.fill();
          if (animProgress > 0.9) {
            ctx.fillStyle = labelColor;
            ctx.font = '600 10px "IBM Plex Sans", Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(fmtCompactMoney(pt.exp), cx + barW / 2 + gap / 2, Math.max(padT - 4, padT + cH - expH - 6));
          }
        }
      });
    } else {
      const impPoints = series.map((pt, i) => ({
        x: padL + i * slotW + slotW / 2,
        y: padT + cH - (pt.imp / niceMax) * cH * animProgress
      }));
      const expPoints = series.map((pt, i) => ({
        x: padL + i * slotW + slotW / 2,
        y: padT + cH - (pt.exp / niceMax) * cH * animProgress
      }));

      const impFill = ctx.createLinearGradient(0, padT, 0, padT + cH);
      impFill.addColorStop(0, isDark ? 'rgba(96, 165, 250, 0.2)' : 'rgba(29, 78, 216, 0.14)');
      impFill.addColorStop(1, 'rgba(29, 78, 216, 0.0)');

      const expFill = ctx.createLinearGradient(0, padT, 0, padT + cH);
      expFill.addColorStop(0, isDark ? 'rgba(52, 211, 153, 0.2)' : 'rgba(4, 120, 87, 0.14)');
      expFill.addColorStop(1, 'rgba(4, 120, 87, 0.0)');

      drawSmoothAreaLine(ctx, impPoints, padT + cH, impColor, impFill);
      drawSmoothAreaLine(ctx, expPoints, padT + cH, expColor, expFill);

      if (hoverIndex >= 0 && hoverIndex < 12) {
        [impPoints[hoverIndex], expPoints[hoverIndex]].forEach((pt, idx) => {
          const col = idx === 0 ? impColor : expColor;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = isDark ? '#111827' : '#ffffff';
          ctx.stroke();
        });
      }
    }
  };

  if (animProgress < 1) {
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / 480);
      animProgress = 1 - Math.pow(1 - t, 3);
      drawFrame();
      if (t < 1) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  } else {
    drawFrame();
  }

  const onMove = (e) => {
    const rect = cvs.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const padL = 58;
    const padR = 14;
    const cW = rect.width - padL - padR;
    if (x < padL || x > rect.width - padR || cW <= 0) {
      if (hoverIndex !== -1) {
        hoverIndex = -1;
        if (tooltip) tooltip.classList.remove('visible');
        drawFrame();
      }
      return;
    }
    const idx = Math.min(11, Math.max(0, Math.floor(((x - padL) / cW) * 12)));
    if (idx !== hoverIndex) {
      hoverIndex = idx;
      drawFrame();
    }
    if (tooltip) {
      const pt = series[idx];
      const net = pt.exp - pt.imp;
      tooltip.innerHTML = `
        <div class="dash-tt-head"><span>Tháng ${pt.month}</span><span>${pt.impCount + pt.expCount} lô</span></div>
        <div class="dash-tt-row"><span style="color:#93c5fd;">Nhập khẩu (${pt.impCount})</span><strong>${fmtMoney(pt.imp)}</strong></div>
        <div class="dash-tt-row"><span style="color:#6ee7b7;">Xuất khẩu (${pt.expCount})</span><strong>${fmtMoney(pt.exp)}</strong></div>
        <div class="dash-tt-row dash-tt-total">
          <span>Cán cân</span>
          <strong style="color:${net >= 0 ? '#6ee7b7' : '#fca5a5'};">${net >= 0 ? '+' : '-'}${fmtMoney(Math.abs(net))}</strong>
        </div>
      `;
      const ttW = 208;
      const leftPos = Math.min(rect.width - ttW - 8, Math.max(8, x + 14));
      tooltip.style.left = `${leftPos}px`;
      tooltip.style.top = '10px';
      tooltip.classList.add('visible');
    }
  };

  const onLeave = () => {
    hoverIndex = -1;
    if (tooltip) tooltip.classList.remove('visible');
    drawFrame();
  };

  const onResize = () => drawFrame();
  cvs.addEventListener('mousemove', onMove);
  cvs.addEventListener('mouseleave', onLeave);
  window.addEventListener('resize', onResize);

  const themeObserver = new MutationObserver(() => drawFrame());
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    cvs.removeEventListener('mousemove', onMove);
    cvs.removeEventListener('mouseleave', onLeave);
    window.removeEventListener('resize', onResize);
    themeObserver.disconnect();
  };
}

function drawRoundedRect(ctx, x, y, w, h, r, topRounded = true) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (topRounded) {
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h);
  } else {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  }
  ctx.closePath();
}

function drawSmoothAreaLine(ctx, points, baseY, strokeColor, fillStyle) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, baseY);
  ctx.lineTo(points[0].x, points[0].y);
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const mx = (p0.x + p1.x) / 2;
    ctx.bezierCurveTo(mx, p0.y, mx, p1.y, p1.x, p1.y);
  }
  ctx.lineTo(points[points.length - 1].x, baseY);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const mx = (p0.x + p1.x) / 2;
    ctx.bezierCurveTo(mx, p0.y, mx, p1.y, p1.x, p1.y);
  }
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  points.forEach(p => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = strokeColor;
    ctx.fill();
  });
}

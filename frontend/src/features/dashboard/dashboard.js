/**
 * IMEX N — Maritime Trade & Accounting Executive Dashboard
 * Powered by Apache ECharts 5 & Lucide Icons.
 * Strictly preserves 100% of API endpoints, business rules, readiness calculations, and navigation flows.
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
    checks,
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
          <div class="dash-skel-line" style="width:260px; height:24px;"></div>
          <div class="dash-skel-line" style="width:340px; height:14px;"></div>
        </div>
        <div class="dash-skel-line" style="width:420px; height:34px;"></div>
      </div>
      <div class="dash-ledger-strip">
        ${Array(5).fill(0).map(() => `
          <div class="dash-ledger-cell" style="cursor:default;">
            <div class="dash-skel-line" style="width:65%; height:14px;"></div>
            <div class="dash-skel-line" style="width:82%; height:28px;"></div>
            <div class="dash-skel-line" style="width:54%; height:12px;"></div>
          </div>
        `).join('')}
      </div>
      <div class="dash-grid-main">
        <div class="dash-skel-block" style="height:368px;">
          <div class="dash-skel-line" style="width:240px; height:18px;"></div>
          <div class="dash-skel-line" style="flex:1; width:100%;"></div>
        </div>
        <div class="dash-skel-block" style="height:368px;">
          <div class="dash-skel-line" style="width:190px; height:18px;"></div>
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

      // Monthly Trade Series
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
        { key: 'transit',   label: 'Đang vận chuyển biển',  color: '#4338ca', statuses: ['InTransit'] },
        { key: 'customs',   label: 'Cập cảng & Hải quan',   color: '#d97706', statuses: ['Arrived', 'CustomsProcessing', 'CustomsCleared', 'PendingImport'] },
        { key: 'payment',   label: 'Thanh toán ngoại tệ',   color: '#ea580c', statuses: ['PendingPayment', 'Paid30', 'Paid70'] },
        { key: 'completed', label: 'Hoàn thành (Chốt sổ)',  color: '#059669', statuses: ['Completed'] }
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

      const cdSegs = [
        { key: 'green',  label: 'Luồng xanh',    count: greenCd,  color: '#059669' },
        { key: 'yellow', label: 'Luồng vàng',    count: yellowCd, color: '#d97706' },
        { key: 'red',    label: 'Luồng đỏ',      count: redCd,    color: '#dc2626' },
        { key: 'other',  label: 'Chờ phân luồng', count: otherCd,  color: '#94a3b8' }
      ];

      // Doc completeness matrix
      const docBase = activeList.length ? activeList : scoped;
      const pctOf = (fn) => docBase.length ? Math.round((docBase.filter(s => fn(readinessMap.get(s.id))).length / docBase.length) * 100) : 0;
      const docStats = [
        { label: 'Hợp đồng (Contract)', pct: pctOf(r => r?.hasContract) },
        { label: 'Commercial Invoice',  pct: pctOf(r => r?.hasInvoice) },
        { label: 'Packing List',        pct: pctOf(r => r?.hasPacking) },
        { label: 'Vận đơn B/L & TKHQ',  pct: pctOf(r => r?.hasBL && r?.hasCustoms) }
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

      const todayVi = new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
      const displayName = user?.fullName || user?.name || user?.username || 'Quản trị viên';
      const firstUrgent = urgentEtaList[0];
      const firstUrgentEta = firstUrgent ? getEtaBadgeInfo(firstUrgent) : null;
      const docTitles = ['Sales Contract', 'Commercial Invoice', 'Packing List', 'Vận đơn B/L', 'Tờ khai HQ'];

      container.innerHTML = `
        <div class="dash-root">
          <!-- BAND 1: EXECUTIVE COMMAND BAR -->
          <header class="dash-topbar">
            <div class="dash-topbar-left">
              <div class="dash-title-row">
                <h1 class="dash-title">Trung tâm điều hành xuất nhập khẩu</h1>
                ${firstUrgent ? `
                  <button type="button" class="dash-urgent-pill ${firstUrgentEta.cls === 'sev-danger' ? 'is-critical' : ''}" data-open-shipment="${esc(firstUrgent.id)}" title="Mở hồ sơ lô hàng cần chú ý lịch tàu">
                    <i data-lucide="alert-circle" style="width:13px;height:13px;"></i>
                    <span>${esc(firstUrgent.shipmentCode)}: ${esc(firstUrgentEta.text)}</span>
                  </button>
                ` : ''}
              </div>
              <p class="dash-subtitle">
                <span class="dash-live-dot" aria-hidden="true"></span>
                <span>Xin chào <strong>${esc(displayName)}</strong> • ${esc(todayVi)}</span>
              </p>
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
                  <i data-lucide="arrow-down-left"></i>
                  <span>Tạo lô nhập</span>
                </button>
                <button type="button" class="dash-btn dash-btn-export" id="dash-btn-new-exp">
                  <i data-lucide="arrow-up-right"></i>
                  <span>Tạo lô xuất</span>
                </button>
                <button type="button" class="dash-btn" id="dash-btn-docs" title="Mở kho chứng từ">
                  <i data-lucide="folder-check"></i>
                  <span>Kho chứng từ</span>
                </button>
                <button type="button" class="dash-btn dash-btn-icon" id="dash-btn-refresh" title="Làm mới dữ liệu">
                  <i data-lucide="refresh-cw"></i>
                </button>
              </div>
            </div>
          </header>

          <!-- BAND 2: UNIFIED 5-CELL MARITIME FINANCIAL LEDGER STRIP -->
          <section class="dash-ledger-strip" aria-label="Chỉ số tổng hợp xuất nhập khẩu">
            <article class="dash-ledger-cell" style="--cell-accent:var(--d-import); --cell-accent-soft:var(--d-import-soft);" data-nav="shipments-import">
              <div class="dash-ledger-head">
                <div class="dash-ledger-title-wrap">
                  <span class="dash-ledger-icon"><i data-lucide="ship"></i></span>
                  <span class="dash-ledger-label">Kim ngạch nhập khẩu</span>
                </div>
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
                <div class="dash-ledger-title-wrap">
                  <span class="dash-ledger-icon"><i data-lucide="globe"></i></span>
                  <span class="dash-ledger-label">Kim ngạch xuất khẩu</span>
                </div>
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
                <div class="dash-ledger-title-wrap">
                  <span class="dash-ledger-icon"><i data-lucide="scale"></i></span>
                  <span class="dash-ledger-label">Cán cân thương mại</span>
                </div>
                <span class="dash-ledger-tag">${netBalance >= 0 ? 'Xuất siêu' : 'Nhập siêu'}</span>
              </div>
              <div class="dash-ledger-value ${netBalance >= 0 ? 'is-positive' : 'is-negative'}" id="kpi-val-net">
                ${netBalance >= 0 ? '+' : '-'}${fmtMoney(Math.abs(netBalance))}
              </div>
              <div class="dash-ledger-foot">
                <div class="dash-ledger-meta">
                  <span>Tổng sản lượng</span>
                  <strong>${(totalQtyKg / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tấn</strong>
                </div>
                <div class="dash-meter"><div class="dash-meter-fill" style="width:100%;"></div></div>
              </div>
            </article>

            <article class="dash-ledger-cell" style="--cell-accent:var(--d-amber); --cell-accent-soft:var(--d-amber-soft);" data-nav="shipments">
              <div class="dash-ledger-head">
                <div class="dash-ledger-title-wrap">
                  <span class="dash-ledger-icon"><i data-lucide="container"></i></span>
                  <span class="dash-ledger-label">Lô hàng đang xử lý</span>
                </div>
                <span class="dash-ledger-tag">${urgentEtaCount > 0 ? `${urgentEtaCount} lịch gấp` : 'Đúng hạn'}</span>
              </div>
              <div class="dash-ledger-value" id="kpi-val-pending">${pendingCount}</div>
              <div class="dash-ledger-foot">
                <div class="dash-ledger-meta">
                  <span>Đã chốt sổ: <strong>${completedCount}</strong> lô</span>
                  <span>${pendingRatio}% đang mở</span>
                </div>
                <div class="dash-meter"><div class="dash-meter-fill" style="width:${pendingRatio}%;"></div></div>
              </div>
            </article>

            <article class="dash-ledger-cell" style="--cell-accent:${lockReadyPct >= 80 ? 'var(--d-export)' : 'var(--d-indigo)'}; --cell-accent-soft:${lockReadyPct >= 80 ? 'var(--d-export-soft)' : 'var(--d-indigo-soft)'};" data-nav="system-notifications">
              <div class="dash-ledger-head">
                <div class="dash-ledger-title-wrap">
                  <span class="dash-ledger-icon"><i data-lucide="shield-check"></i></span>
                  <span class="dash-ledger-label">Hồ sơ đủ chốt sổ</span>
                </div>
                <span class="dash-ledger-tag">${notifications.length} nhắc việc</span>
              </div>
              <div class="dash-ledger-value" id="kpi-val-ready">${lockReadyPct}%</div>
              <div class="dash-ledger-foot">
                <div class="dash-ledger-meta">
                  <span><strong>${lockReadyCount}/${activeList.length}</strong> lô sẵn sàng</span>
                  <span>Chuẩn 5 bộ CT</span>
                </div>
                <div class="dash-meter"><div class="dash-meter-fill" style="width:${lockReadyPct}%;"></div></div>
              </div>
            </article>
          </section>

          <!-- BAND 3: APACHE ECHARTS 5 ANALYTICS & OPERATIONAL TRIAGE -->
          <section class="dash-grid-main">
            <div class="dash-panel">
              <div class="dash-panel-head">
                <div class="dash-panel-heading">
                  <h2 class="dash-panel-title">Biểu đồ kim ngạch &amp; dòng chảy thương mại (${nowYear})</h2>
                  <span class="dash-panel-sub">Tương tác trực tiếp trên biểu đồ để đối chiếu giá trị Nhập khẩu, Xuất khẩu và Cán cân ròng từng tháng</span>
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
                    <span class="dash-legend-item"><span class="dash-legend-mark" style="background:var(--d-import);"></span>Nhập khẩu: <strong>${fmtCompactMoney(totalImportVal)}</strong></span>
                    <span class="dash-legend-item"><span class="dash-legend-mark" style="background:var(--d-export);"></span>Xuất khẩu: <strong>${fmtCompactMoney(totalExportVal)}</strong></span>
                  </div>
                  <div class="dash-catalog-summary">
                    <span class="dash-stat-pill">Mã sợi: <strong>${dash.totalProducts ?? 0}</strong></span>
                    <span class="dash-stat-pill">NCC: <strong>${dash.totalSuppliers ?? 0}</strong></span>
                    <span class="dash-stat-pill">Khách hàng: <strong>${dash.totalCustomers ?? 0}</strong></span>
                  </div>
                </div>
                <div class="dash-echart-stage" id="dashMainEchart"></div>
              </div>
            </div>

            <div class="dash-panel">
              <div class="dash-panel-head">
                <div class="dash-panel-heading">
                  <h2 class="dash-panel-title">Cảnh báo nghiệp vụ cần xử lý</h2>
                  <span class="dash-panel-sub">Tự động rà soát lịch tàu cập cảng ETA, bộ chứng từ gốc &amp; tờ khai</span>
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
                    <i data-lucide="check-circle-2" style="width:28px;height:28px;color:var(--d-export);"></i>
                    <span>Tất cả hồ sơ trong nhóm này đều ổn định, không có cảnh báo tồn đọng.</span>
                  </div>
                ` : shownAlerts.map(a => {
                  const iconName = a.severity === 'danger' ? 'alert-triangle' : a.severity === 'warning' ? 'clock' : 'file-text';
                  return `
                    <div class="dash-alert-row sev-${esc(a.severity)}" data-open-shipment="${esc(a.shipmentId || '')}">
                      <div class="dash-alert-badge-icon sev-${esc(a.severity)}">
                        <i data-lucide="${iconName}"></i>
                      </div>
                      <div class="dash-alert-content">
                        <div class="dash-alert-top">
                          <span class="dash-alert-title">${esc(a.title)}</span>
                          <span class="dash-sev-tag sev-${esc(a.severity)}">${esc(a.severityLabel)}</span>
                        </div>
                        <span class="dash-alert-desc">${esc(a.desc)}</span>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
              <div class="dash-panel-foot">
                <span>Hiển thị ${shownAlerts.length} / ${alertCounts[state.alertTab]} mục nhắc việc</span>
                <button type="button" class="dash-text-link" id="dash-btn-all-notifs">Trung tâm thông báo</button>
              </div>
            </div>
          </section>

          <!-- BAND 4: OPERATIONAL INTELLIGENCE -->
          <section class="dash-grid-ops">
            <!-- Panel 4A: Shipment Lifecycle Pipeline -->
            <div class="dash-panel">
              <div class="dash-panel-head">
                <div class="dash-panel-heading">
                  <h2 class="dash-panel-title">Tiến độ vòng đời lô hàng</h2>
                  <span class="dash-panel-sub">Phân bổ ${scoped.length} lô hàng theo 6 bước nghiệp vụ</span>
                </div>
                <button type="button" class="dash-text-link" id="dash-btn-all-shipments">Danh sách lô</button>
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

            <!-- Panel 4B: VNACCS Customs ECharts Ring & Dossier Completeness -->
            <div class="dash-panel">
              <div class="dash-panel-head">
                <div class="dash-panel-heading">
                  <h2 class="dash-panel-title">Phân luồng Hải quan &amp; Hồ sơ</h2>
                  <span class="dash-panel-sub">Thuế ghi nhận: <strong>${fmtMoney(totalTaxVnd, 'VND')}</strong></span>
                </div>
                <button type="button" class="dash-text-link" id="dash-btn-customs">Mở tờ khai</button>
              </div>
              <div class="dash-panel-body">
                <div class="dash-donut-layout">
                  <div class="dash-donut-box">
                    <div id="dashCustomsEchart" class="dash-donut-echart"></div>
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

            <!-- Panel 4C: Upcoming Vessel ETA & Top Partners -->
            <div class="dash-panel">
              <div class="dash-panel-head">
                <div class="dash-panel-heading">
                  <h2 class="dash-panel-title">${state.intelTab === 'eta' ? 'Lịch tàu sắp cập cảng (ETA)' : 'Đối tác dẫn đầu kim ngạch'}</h2>
                  <span class="dash-panel-sub">${state.intelTab === 'eta' ? 'Ưu tiên các chuyến tàu sắp đến cảng dỡ' : 'Top 5 nhà cung cấp & khách hàng lớn nhất'}</span>
                </div>
                <div class="dash-seg-group" role="group" aria-label="Chuyển danh sách theo dõi">
                  <button type="button" class="dash-seg-btn ${state.intelTab === 'eta' ? 'active' : ''}" data-intel="eta">Lịch ETA</button>
                  <button type="button" class="dash-seg-btn ${state.intelTab === 'partners' ? 'active' : ''}" data-intel="partners">Đối tác</button>
                </div>
              </div>
              <div class="dash-panel-body">
                ${state.intelTab === 'eta' ? (
                  upcomingEtaList.length === 0 ? `
                    <div class="dash-empty">
                      <i data-lucide="anchor" style="width:26px;height:26px;opacity:0.6;"></i>
                      <span>Chưa có lô hàng nào đang chạy lịch tàu.</span>
                    </div>
                  ` : `<div class="dash-list-stack">${upcomingEtaList.map(s => {
                      const etaInfo = getEtaBadgeInfo(s);
                      const partner = s.type === 'Export' ? (s.customerName || '---') : (s.supplierName || '---');
                      const routeText = (s.portOfLoading || s.portOfDischarge)
                        ? `${s.portOfLoading || '?'} → ${s.portOfDischarge || '?'}`
                        : partner;
                      return `
                        <div class="dash-list-row" data-open-shipment="${esc(s.id)}">
                          <div class="dash-list-primary">
                            <span class="dash-code">${esc(s.shipmentCode)} <span style="font-family:var(--d-font); font-weight:500; color:var(--d-ink-muted);">(${s.type === 'Export' ? 'Xuất' : 'Nhập'})</span></span>
                            <span class="dash-list-sub" title="${esc(partner)} • ${esc(routeText)}">${esc(partner)}</span>
                          </div>
                          <span class="dash-sev-tag ${esc(etaInfo.cls || 'sev-info')}">${esc(etaInfo.text)}</span>
                        </div>
                      `;
                    }).join('')}</div>`
                ) : (
                  topPartners.length === 0 ? `
                    <div class="dash-empty">
                      <i data-lucide="building-2" style="width:26px;height:26px;opacity:0.6;"></i>
                      <span>Chưa có dữ liệu giao dịch theo đối tác trong kỳ này.</span>
                    </div>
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
                <h2 class="dash-panel-title">Sổ theo dõi lô hàng xuất nhập khẩu gần đây</h2>
                <span class="dash-panel-sub">Hiển thị ${recentFiltered.length} lô phù hợp • Nhấn vào mã lô để mở hồ sơ chứng từ chi tiết hoặc nhân bản nhanh</span>
              </div>
              <div class="dash-table-tools">
                <div class="dash-seg-group" role="group" aria-label="Lọc danh sách lô hàng gần đây">
                  <button type="button" class="dash-seg-btn ${state.recentFilter === 'all' ? 'active' : ''}" data-recent="all">Tất cả</button>
                  <button type="button" class="dash-seg-btn ${state.recentFilter === 'Import' ? 'active' : ''}" data-recent="Import">Nhập khẩu</button>
                  <button type="button" class="dash-seg-btn ${state.recentFilter === 'Export' ? 'active' : ''}" data-recent="Export">Xuất khẩu</button>
                  <button type="button" class="dash-seg-btn ${state.recentFilter === 'urgent' ? 'active' : ''}" data-recent="urgent">Cần xử lý</button>
                </div>
                <div class="dash-search-wrap">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                  <input type="text" id="dashRecentSearch" class="dash-search-input" value="${esc(state.recentSearch)}" placeholder="Lọc mã lô, đối tác, số B/L...">
                </div>
              </div>
            </div>
            <div class="dash-table-wrap">
              <table class="dash-table">
                <thead>
                  <tr>
                    <th>Mã lô hàng</th>
                    <th>Loại hình</th>
                    <th>Đối tác giao dịch</th>
                    <th>Lịch tàu ETA</th>
                    <th>Tiến độ 5 bộ chứng từ</th>
                    <th>Trạng thái xử lý</th>
                    <th style="text-align:right;">Tổng giá trị</th>
                    <th style="text-align:center;">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${recentFiltered.length === 0 ? `
                    <tr>
                      <td colspan="8">
                        <div class="dash-empty">
                          <span>Không tìm thấy lô hàng nào khớp với điều kiện lọc hiện tại.</span>
                        </div>
                      </td>
                    </tr>
                  ` : recentFiltered.map(s => {
                    const stMeta = STATUS_META[s.status] || { label: s.status || 'Bản nháp', color: '#94a3b8' };
                    const etaMeta = getEtaBadgeInfo(s);
                    const ready = readinessMap.get(s.id) || { score: 0, total: 5, checks: [false, false, false, false, false] };
                    const partner = s.type === 'Export' ? (s.customerName || s.partnerName || '---') : (s.supplierName || s.partnerName || '---');
                    const checks = ready.checks || [false, false, false, false, false];
                    return `
                      <tr>
                        <td><span class="dash-code-link" data-open-shipment="${esc(s.id)}">${esc(s.shipmentCode)}</span></td>
                        <td><span class="dash-type-tag ${s.type === 'Export' ? 'is-export' : 'is-import'}">${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'}</span></td>
                        <td style="max-width:230px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${esc(partner)}">${esc(partner)}</td>
                        <td>
                          ${etaMeta.cls
                            ? `<span class="dash-sev-tag ${esc(etaMeta.cls)}">${esc(etaMeta.text)}</span>`
                            : `<span style="color:var(--d-ink-muted); font-variant-numeric:tabular-nums;">${esc(etaMeta.text)}</span>`}
                        </td>
                        <td>
                          <div class="dash-doc-segments" title="Đã hoàn tất ${ready.score}/5 bộ chứng từ & tệp đính kèm">
                            <span class="dash-seg-pills">
                              ${checks.map((ok, i) => `<span class="dash-seg-pill ${ok ? 'is-ok' : ''}" title="${docTitles[i]}: ${ok ? 'Đã đủ' : 'Còn thiếu'}"></span>`).join('')}
                            </span>
                            <span class="dash-seg-score">${ready.score}/5</span>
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
                            <button type="button" class="dash-row-action is-primary" data-open-shipment="${esc(s.id)}">Hồ sơ</button>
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

      // Render crisp Lucide icons inside Dashboard
      window.lucide?.createIcons({ attrs: { 'stroke-width': 1.9 } });

      // Legend hover sync with Donut center readout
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

      chartCleanup = mountDashboardECharts({
        mainDomId: 'dashMainEchart',
        donutDomId: 'dashCustomsEchart',
        series: monthlySeries,
        mode: state.chartMode,
        cdSegs,
        totalCd,
        animate: animateChart
      });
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

// ==========================================================================
// APACHE ECHARTS 5 ENGINE (Main Trade Analytics + VNACCS Customs Ring)
// ==========================================================================
function mountDashboardECharts({ mainDomId, donutDomId, series, mode, cdSegs, totalCd, animate }) {
  const echartsLib = window.echarts;
  if (!echartsLib) return () => {};

  const mainEl = document.getElementById(mainDomId);
  const donutEl = document.getElementById(donutDomId);
  const months = ['Thg 1', 'Thg 2', 'Thg 3', 'Thg 4', 'Thg 5', 'Thg 6', 'Thg 7', 'Thg 8', 'Thg 9', 'Thg 10', 'Thg 11', 'Thg 12'];
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const shouldAnimate = animate && !reducedMotion;

  const mainChart = mainEl ? echartsLib.init(mainEl, null, { renderer: 'canvas' }) : null;
  const donutChart = donutEl ? echartsLib.init(donutEl, null, { renderer: 'canvas' }) : null;

  const applyOptions = () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const axisLabelColor = isDark ? '#94a3b8' : '#64748b';
    const splitLineColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)';
    const axisLineColor = isDark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(15, 23, 42, 0.14)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(15, 23, 42, 0.94)';
    const impSolid = isDark ? '#3b82f6' : '#1d4ed8';
    const expSolid = isDark ? '#10b981' : '#047857';
    const negSolid = isDark ? '#f87171' : '#dc2626';

    if (mainChart) {
      const impVals = series.map(s => Number(s.imp || 0));
      const expVals = series.map(s => Number(s.exp || 0));
      const netVals = series.map(s => Number((s.exp || 0) - (s.imp || 0)));

      let chartSeries = [];
      if (mode === 'bar') {
        chartSeries = [
          {
            name: 'Nhập khẩu',
            type: 'bar',
            barMaxWidth: 20,
            barGap: '22%',
            itemStyle: {
              borderRadius: [5, 5, 0, 0],
              color: new echartsLib.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: isDark ? '#60a5fa' : '#2563eb' },
                { offset: 1, color: isDark ? '#2563eb' : '#1e40af' }
              ])
            },
            emphasis: { focus: 'series' },
            data: impVals
          },
          {
            name: 'Xuất khẩu',
            type: 'bar',
            barMaxWidth: 20,
            itemStyle: {
              borderRadius: [5, 5, 0, 0],
              color: new echartsLib.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: isDark ? '#34d399' : '#10b981' },
                { offset: 1, color: isDark ? '#059669' : '#047857' }
              ])
            },
            emphasis: { focus: 'series' },
            data: expVals
          }
        ];
      } else if (mode === 'trend') {
        chartSeries = [
          {
            name: 'Nhập khẩu',
            type: 'line',
            smooth: 0.36,
            symbol: 'circle',
            symbolSize: 7,
            lineStyle: { width: 2.5, color: impSolid },
            itemStyle: { color: impSolid, borderWidth: 2, borderColor: isDark ? '#111827' : '#ffffff' },
            areaStyle: {
              color: new echartsLib.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: isDark ? 'rgba(59, 130, 246, 0.28)' : 'rgba(29, 78, 216, 0.18)' },
                { offset: 1, color: 'rgba(29, 78, 216, 0.0)' }
              ])
            },
            data: impVals
          },
          {
            name: 'Xuất khẩu',
            type: 'line',
            smooth: 0.36,
            symbol: 'circle',
            symbolSize: 7,
            lineStyle: { width: 2.5, color: expSolid },
            itemStyle: { color: expSolid, borderWidth: 2, borderColor: isDark ? '#111827' : '#ffffff' },
            areaStyle: {
              color: new echartsLib.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: isDark ? 'rgba(16, 185, 129, 0.28)' : 'rgba(4, 120, 87, 0.18)' },
                { offset: 1, color: 'rgba(4, 120, 87, 0.0)' }
              ])
            },
            data: expVals
          }
        ];
      } else {
        chartSeries = [
          {
            name: 'Cán cân ròng',
            type: 'bar',
            barMaxWidth: 26,
            data: netVals.map(v => ({
              value: v,
              itemStyle: {
                borderRadius: v >= 0 ? [5, 5, 0, 0] : [0, 0, 5, 5],
                color: v >= 0 ? expSolid : negSolid
              }
            }))
          }
        ];
      }

      mainChart.setOption({
        animation: shouldAnimate,
        animationDuration: 520,
        animationEasing: 'cubicOut',
        grid: { left: 56, right: 16, top: 18, bottom: 28 },
        tooltip: {
          trigger: 'axis',
          axisPointer: {
            type: mode === 'trend' ? 'line' : 'shadow',
            shadowStyle: { color: isDark ? 'rgba(148, 163, 184, 0.06)' : 'rgba(15, 23, 42, 0.035)' },
            lineStyle: { color: axisLineColor, type: 'dashed' }
          },
          backgroundColor: tooltipBg,
          borderColor: 'rgba(148, 163, 184, 0.22)',
          borderWidth: 1,
          padding: [10, 14],
          textStyle: { color: '#f8fafc', fontSize: 12, fontFamily: 'IBM Plex Sans, Inter, sans-serif' },
          formatter: (params) => {
            const idx = params?.[0]?.dataIndex ?? 0;
            const pt = series[idx] || { month: idx + 1, imp: 0, exp: 0, impCount: 0, expCount: 0 };
            const net = pt.exp - pt.imp;
            const netColor = net >= 0 ? '#6ee7b7' : '#fca5a5';
            return `
              <div style="min-width:196px;">
                <div style="display:flex;justify-content:space-between;font-weight:700;margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid rgba(148,163,184,0.2);">
                  <span>Tháng ${pt.month}</span>
                  <span style="color:#cbd5e1;font-weight:500;">${pt.impCount + pt.expCount} lô hàng</span>
                </div>
                <div style="display:flex;justify-content:space-between;gap:14px;line-height:1.7;">
                  <span style="color:#93c5fd;">● Nhập khẩu (${pt.impCount})</span>
                  <strong style="font-family:JetBrains Mono,monospace;">${fmtMoney(pt.imp)}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;gap:14px;line-height:1.7;">
                  <span style="color:#6ee7b7;">● Xuất khẩu (${pt.expCount})</span>
                  <strong style="font-family:JetBrains Mono,monospace;">${fmtMoney(pt.exp)}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;gap:14px;margin-top:5px;padding-top:5px;border-top:1px solid rgba(148,163,184,0.2);">
                  <span style="color:#cbd5e1;">Cán cân</span>
                  <strong style="color:${netColor};font-family:JetBrains Mono,monospace;">${net >= 0 ? '+' : '-'}${fmtMoney(Math.abs(net))}</strong>
                </div>
              </div>
            `;
          }
        },
        xAxis: {
          type: 'category',
          data: months,
          axisTick: { show: false },
          axisLine: { lineStyle: { color: axisLineColor } },
          axisLabel: { color: axisLabelColor, fontSize: 11.5, fontWeight: 500 }
        },
        yAxis: {
          type: 'value',
          splitNumber: 4,
          splitLine: { lineStyle: { color: splitLineColor } },
          axisLabel: {
            color: axisLabelColor,
            fontSize: 11,
            fontFamily: 'JetBrains Mono, IBM Plex Mono, monospace',
            formatter: (v) => fmtCompactMoney(v)
          }
        },
        series: chartSeries
      }, true);
    }

    if (donutChart) {
      const hasData = totalCd > 0;
      const pieData = hasData
        ? cdSegs.filter(s => s.count > 0).map(s => ({
            name: s.label,
            value: s.count,
            itemStyle: { color: s.color }
          }))
        : [{ name: 'Chưa có tờ khai', value: 1, itemStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } }];

      donutChart.setOption({
        animation: shouldAnimate,
        tooltip: {
          show: hasData,
          trigger: 'item',
          backgroundColor: tooltipBg,
          borderColor: 'rgba(148, 163, 184, 0.22)',
          textStyle: { color: '#f8fafc', fontSize: 12 },
          formatter: (p) => `<strong>${esc(p.name)}</strong>: ${p.value} tờ khai (${p.percent}%)`
        },
        series: [
          {
            type: 'pie',
            radius: ['66%', '88%'],
            center: ['50%', '50%'],
            avoidLabelOverlap: true,
            padAngle: hasData ? 3 : 0,
            itemStyle: {
              borderRadius: 4,
              borderColor: isDark ? '#111827' : '#ffffff',
              borderWidth: 1
            },
            label: { show: false },
            emphasis: {
              scale: hasData,
              scaleSize: 4
            },
            data: pieData
          }
        ]
      }, true);

      donutChart.off('mouseover');
      donutChart.off('mouseout');
      if (hasData) {
        const centerNum = document.getElementById('dashDonutCenterNum');
        const centerLbl = document.getElementById('dashDonutCenterLbl');
        donutChart.on('mouseover', (p) => {
          if (centerNum) centerNum.textContent = String(p.value);
          if (centerLbl) centerLbl.textContent = p.name;
        });
        donutChart.on('mouseout', () => {
          if (centerNum) centerNum.textContent = String(totalCd);
          if (centerLbl) centerLbl.textContent = 'Tờ khai';
        });
      }
    }
  };

  applyOptions();

  const onResize = () => {
    mainChart?.resize();
    donutChart?.resize();
  };

  let resizeObs = null;
  if (typeof ResizeObserver !== 'undefined' && mainEl) {
    resizeObs = new ResizeObserver(() => onResize());
    resizeObs.observe(mainEl);
  } else {
    window.addEventListener('resize', onResize);
  }

  const themeObserver = new MutationObserver(() => applyOptions());
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  return () => {
    resizeObs?.disconnect();
    window.removeEventListener('resize', onResize);
    themeObserver.disconnect();
    mainChart?.dispose();
    donutChart?.dispose();
  };
}

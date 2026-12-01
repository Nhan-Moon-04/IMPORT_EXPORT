/**
 * IMEX N — Executive Command & Telemetry Dashboard
 * Real-time trade analytics, SVG sparklines & radial rings, animated canvas charts,
 * interactive customs donut, ETA alerts, lifecycle pipeline & quick operations.
 */
import { api, toast } from '../../core/api.js';
import { auth } from '../../core/auth.js';
import { computeSystemNotifications, refreshNotificationBadge } from '../system/system.js';

const STATUS_META = {
  Draft:              { label: 'Bản nháp',             color: '#94a3b8', stage: 'draft' },
  PreparingDocuments: { label: 'Chuẩn bị chứng từ',    color: '#f59e0b', stage: 'prep' },
  BookingRequested:   { label: 'Yêu cầu Booking',      color: '#0ea5e9', stage: 'prep' },
  BookingConfirmed:   { label: 'Đã xác nhận Booking',  color: '#0284c7', stage: 'prep' },
  InTransit:          { label: 'Đang vận chuyển',      color: '#4f46e5', stage: 'transit' },
  Arrived:            { label: 'Đã cập cảng',          color: '#0d9488', stage: 'customs' },
  CustomsProcessing:  { label: 'Thủ tục Hải quan',     color: '#d97706', stage: 'customs' },
  CustomsCleared:     { label: 'Đã thông quan',        color: '#10b981', stage: 'customs' },
  PendingPayment:     { label: 'Chờ thanh toán',       color: '#ea580c', stage: 'payment' },
  Paid30:             { label: 'Đã TT 30%',            color: '#f97316', stage: 'payment' },
  Paid70:             { label: 'Đã TT 70%',            color: '#2563eb', stage: 'payment' },
  PendingImport:      { label: 'Chờ nhập kho',         color: '#8b5cf6', stage: 'customs' },
  Completed:          { label: 'Hoàn thành (Chốt sổ)', color: '#059669', stage: 'completed' },
  Cancelled:          { label: 'Đã hủy',               color: '#dc2626', stage: 'cancelled' }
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

  if (diffDays < 0) return { text: `${dateStr} · Quá ${Math.abs(diffDays)}N`, cls: 'sev-danger', diffDays };
  if (diffDays === 0) return { text: `${dateStr} · Hôm nay`, cls: 'sev-danger', diffDays };
  if (diffDays === 1) return { text: `${dateStr} · Ngày mai`, cls: 'sev-warning', diffDays };
  if (diffDays <= 3) return { text: `${dateStr} · Còn ${diffDays}N`, cls: 'sev-warning', diffDays };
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

function buildSparklineSvg(values, colorVar = 'var(--dash-blue)', gradId = 'sparkGrad') {
  const nums = (values && values.length ? values : [0, 0]).map(v => Number(v || 0));
  const min = Math.min(0, ...nums);
  const max = Math.max(1, ...nums);
  const range = Math.max(1, max - min);
  const w = 68;
  const h = 28;
  const padY = 4;
  const pts = nums.map((v, idx) => {
    const x = nums.length > 1 ? (idx / (nums.length - 1)) * w : w / 2;
    const y = h - padY - ((v - min) / range) * (h - padY * 2);
    return { x, y };
  });
  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${h} L ${pts[0].x.toFixed(1)} ${h} Z`;
  const last = pts[pts.length - 1];
  return `
    <svg class="dash-kpi-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${colorVar}" stop-opacity="0.28" />
          <stop offset="100%" stop-color="${colorVar}" stop-opacity="0.0" />
        </linearGradient>
      </defs>
      <path d="${areaPath}" fill="url(#${gradId})" />
      <path class="spark-stroke" d="${linePath}" />
      <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="2.6" fill="${colorVar}" />
    </svg>
  `;
}

function buildRadialRingSvg(pct, colorVar = 'var(--dash-emerald)') {
  const clamped = Math.max(0, Math.min(100, Number(pct || 0)));
  const r = 13;
  const c = 2 * Math.PI * r;
  const dash = (clamped / 100) * c;
  return `
    <svg class="dash-kpi-ring" viewBox="0 0 34 34" aria-hidden="true">
      <circle cx="17" cy="17" r="${r}" fill="none" stroke="var(--dash-surface-hover)" stroke-width="4" />
      <circle class="ring-fg" cx="17" cy="17" r="${r}" fill="none" stroke="${colorVar}" stroke-width="4"
        stroke-dasharray="${dash.toFixed(2)} ${c.toFixed(2)}" />
    </svg>
  `;
}

function renderSkeleton() {
  return `
    <div class="dash-shell" aria-busy="true">
      <div class="dash-skeleton-card" style="height:92px;">
        <div class="dash-skeleton-line" style="width:280px; height:18px;"></div>
        <div class="dash-skeleton-line" style="width:420px; height:12px;"></div>
      </div>
      <div class="dash-skeleton-kpi-grid">
        ${Array(5).fill(0).map(() => `
          <div class="dash-skeleton-card" style="height:132px;">
            <div class="dash-skeleton-line" style="width:60%; height:12px;"></div>
            <div class="dash-skeleton-line" style="width:82%; height:24px;"></div>
            <div class="dash-skeleton-line" style="width:45%; height:10px; margin-top:auto;"></div>
          </div>
        `).join('')}
      </div>
      <div class="dash-grid-12">
        <div class="dash-col-8 dash-skeleton-card" style="height:350px;">
          <div class="dash-skeleton-line" style="width:240px; height:16px;"></div>
          <div class="dash-skeleton-box" style="flex:1;"></div>
        </div>
        <div class="dash-col-4 dash-skeleton-card" style="height:350px;">
          <div class="dash-skeleton-line" style="width:180px; height:16px;"></div>
          <div class="dash-skeleton-box" style="flex:1;"></div>
        </div>
      </div>
    </div>
  `;
}

function animateCountUp(el, targetValue, formatter, duration = 700) {
  if (!el) return;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced || duration <= 0) {
    el.textContent = formatter(targetValue);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 4);
    el.textContent = formatter(targetValue * eased);
    if (progress < 1) {
      requestAnimationFrame(step);
    } else {
      el.textContent = formatter(targetValue);
    }
  };
  requestAnimationFrame(step);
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

    const render = (animateNumbers = false) => {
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

      // Monthly Trade Data (for Chart & Sparklines)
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

      const impSpark = monthlySeries.map(m => m.imp);
      const expSpark = monthlySeries.map(m => m.exp);
      const netSpark = monthlySeries.map(m => m.exp - m.imp);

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
        { key: 'prep',      label: 'Chuẩn bị CT & Booking', color: '#0ea5e9', statuses: ['PreparingDocuments', 'BookingRequested', 'BookingConfirmed'] },
        { key: 'transit',   label: 'Đang vận chuyển',       color: '#4f46e5', statuses: ['InTransit'] },
        { key: 'customs',   label: 'Cập cảng & Hải quan',   color: '#d97706', statuses: ['Arrived', 'CustomsProcessing', 'CustomsCleared', 'PendingImport'] },
        { key: 'payment',   label: 'Thanh toán ngoại tệ',   color: '#f97316', statuses: ['PendingPayment', 'Paid30', 'Paid70'] },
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

      // Doc completeness matrix
      const docBase = activeList.length ? activeList : scoped;
      const pctOf = (fn) => docBase.length ? Math.round((docBase.filter(s => fn(readinessMap.get(s.id))).length / docBase.length) * 100) : 0;
      const docStats = [
        { label: 'Sales Contract', pct: pctOf(r => r?.hasContract) },
        { label: 'Commercial Inv.', pct: pctOf(r => r?.hasInvoice) },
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

      // Donut SVG segments (r=44 => C=276.46)
      const C = 2 * Math.PI * 44;
      const cdSegs = [
        { key: 'green', label: 'Luồng Xanh', count: greenCd, color: '#10b981' },
        { key: 'yellow', label: 'Luồng Vàng', count: yellowCd, color: '#f59e0b' },
        { key: 'red', label: 'Luồng Đỏ', count: redCd, color: '#ef4444' },
        { key: 'other', label: 'Chờ phân luồng', count: otherCd, color: '#94a3b8' }
      ];
      let offsetAcc = 0;
      const donutCircles = totalCd > 0
        ? cdSegs.filter(seg => seg.count > 0).map(seg => {
            const len = (seg.count / totalCd) * C;
            const el = `<circle class="dash-donut-seg" data-donut-label="${esc(seg.label)}" data-donut-count="${seg.count}" cx="64" cy="64" r="44" fill="none" stroke="${seg.color}" stroke-width="14" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offsetAcc).toFixed(2)}" transform="rotate(-90 64 64)" />`;
            offsetAcc += len;
            return el;
          }).join('')
        : `<circle cx="64" cy="64" r="44" fill="none" stroke="var(--dash-border)" stroke-width="14" />`;

      const todayVi = new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
      const displayName = user?.fullName || user?.name || user?.username || 'Quản trị viên';
      const firstUrgent = urgentEtaList[0];
      const firstUrgentEta = firstUrgent ? getEtaBadgeInfo(firstUrgent) : null;

      container.innerHTML = `
        <div class="dash-shell">
          <!-- 1. EXECUTIVE COMMAND BANNER -->
          <section class="dash-command-banner dash-animate-in" style="--stagger:0;">
            <div class="dash-banner-left">
              <div class="dash-banner-meta-row">
                <span class="dash-live-pill"><span class="dash-live-dot"></span>Live Telemetry</span>
                <span>${esc(todayVi)}</span>
                ${firstUrgent ? `
                  <span class="dash-urgent-chip" data-open-shipment="${esc(firstUrgent.id)}" title="Mở nhanh lô hàng sắp cập cảng">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                    ${esc(firstUrgent.shipmentCode)} · ${esc(firstUrgentEta.text)}
                  </span>
                ` : ''}
              </div>
              <h1 class="dash-hero-heading">Trung Tâm Điều Hành Xuất Nhập Khẩu — ${esc(displayName)}</h1>
              <p class="dash-hero-sub">
                Theo dõi kim ngạch, lịch tàu ETA, phân luồng tờ khai và độ sẵn sàng chứng từ toàn hệ thống.
              </p>
            </div>

            <div class="dash-hero-controls">
              <div class="dash-segmented" role="group" aria-label="Lọc kỳ báo cáo">
                <button type="button" class="dash-seg-btn ${state.period === 'all' ? 'active' : ''}" data-period="all">Tất cả</button>
                <button type="button" class="dash-seg-btn ${state.period === 'year' ? 'active' : ''}" data-period="year">Năm nay</button>
                <button type="button" class="dash-seg-btn ${state.period === 'quarter' ? 'active' : ''}" data-period="quarter">Quý này</button>
                <button type="button" class="dash-seg-btn ${state.period === 'month' ? 'active' : ''}" data-period="month">Tháng này</button>
              </div>

              <div class="dash-segmented" role="group" aria-label="Lọc loại hình">
                <button type="button" class="dash-seg-btn ${state.typeFilter === 'all' ? 'active' : ''}" data-type="all">Cả hai</button>
                <button type="button" class="dash-seg-btn ${state.typeFilter === 'Import' ? 'active' : ''}" data-type="Import">Nhập khẩu</button>
                <button type="button" class="dash-seg-btn ${state.typeFilter === 'Export' ? 'active' : ''}" data-type="Export">Xuất khẩu</button>
              </div>

              <div class="dash-actions-group">
                <button type="button" class="dash-btn dash-btn-primary" id="dash-btn-new-imp">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  Lô nhập mới
                </button>
                <button type="button" class="dash-btn dash-btn-emerald" id="dash-btn-new-exp">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  Lô xuất mới
                </button>
                <button type="button" class="dash-btn" id="dash-btn-docs" title="Kho chứng từ & Upload">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                  Kho chứng từ
                </button>
                <button type="button" class="dash-btn dash-btn-icon" id="dash-btn-refresh" title="Làm mới Dashboard">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
                </button>
              </div>
            </div>
          </section>

          <!-- 2. 5 ANIMATED METRIC CARDS WITH SPARKLINES & RADIAL RINGS -->
          <section class="dash-kpi-grid">
            <article class="dash-kpi-card dash-animate-in" style="--stagger:1; --dash-accent:var(--dash-blue); --dash-accent-soft:var(--dash-blue-soft);" data-nav="shipments-import">
              <div class="dash-kpi-head">
                <span class="dash-kpi-label">Kim ngạch Nhập khẩu</span>
                <span class="dash-kpi-badge-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 3v12"/><polyline points="7 10 12 15 17 10"/><path d="M5 20h14"/></svg>
                </span>
              </div>
              <div class="dash-kpi-main">
                <div class="dash-kpi-value" id="kpi-val-import">${fmtMoney(totalImportVal)}</div>
                ${buildSparklineSvg(impSpark, 'var(--dash-blue)', 'sparkImp')}
              </div>
              <div class="dash-kpi-footer">
                <div class="dash-kpi-meta">
                  <span>${impCount} lô nhập khẩu</span>
                  <span class="dash-kpi-pill">${impShare}% tỷ trọng</span>
                </div>
                <div class="dash-kpi-track"><div class="dash-kpi-fill" style="width:${impShare}%;"></div></div>
              </div>
            </article>

            <article class="dash-kpi-card dash-animate-in" style="--stagger:2; --dash-accent:var(--dash-emerald); --dash-accent-soft:var(--dash-emerald-soft);" data-nav="shipments-export">
              <div class="dash-kpi-head">
                <span class="dash-kpi-label">Kim ngạch Xuất khẩu</span>
                <span class="dash-kpi-badge-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 15V3"/><polyline points="7 8 12 3 17 8"/><path d="M5 20h14"/></svg>
                </span>
              </div>
              <div class="dash-kpi-main">
                <div class="dash-kpi-value" id="kpi-val-export">${fmtMoney(totalExportVal)}</div>
                ${buildSparklineSvg(expSpark, 'var(--dash-emerald)', 'sparkExp')}
              </div>
              <div class="dash-kpi-footer">
                <div class="dash-kpi-meta">
                  <span>${expCount} lô xuất khẩu</span>
                  <span class="dash-kpi-pill">${expShare}% tỷ trọng</span>
                </div>
                <div class="dash-kpi-track"><div class="dash-kpi-fill" style="width:${expShare}%;"></div></div>
              </div>
            </article>

            <article class="dash-kpi-card dash-animate-in" style="--stagger:3; --dash-accent:${netBalance >= 0 ? 'var(--dash-emerald)' : 'var(--dash-rose)'}; --dash-accent-soft:${netBalance >= 0 ? 'var(--dash-emerald-soft)' : 'var(--dash-rose-soft)'};" data-nav="reports-summary">
              <div class="dash-kpi-head">
                <span class="dash-kpi-label">Cán cân &amp; Sản lượng</span>
                <span class="dash-kpi-badge-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>
                </span>
              </div>
              <div class="dash-kpi-main">
                <div class="dash-kpi-value" id="kpi-val-net" style="color:${netBalance >= 0 ? 'var(--dash-emerald)' : 'var(--dash-rose)'};">
                  ${netBalance >= 0 ? '+' : '-'}${fmtMoney(Math.abs(netBalance))}
                </div>
                ${buildSparklineSvg(netSpark, netBalance >= 0 ? 'var(--dash-emerald)' : 'var(--dash-rose)', 'sparkNet')}
              </div>
              <div class="dash-kpi-footer">
                <div class="dash-kpi-meta">
                  <span>Sản lượng: <strong>${(totalQtyKg / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tấn</strong></span>
                  <span class="dash-kpi-pill">${netBalance >= 0 ? 'Xuất siêu' : 'Nhập siêu'}</span>
                </div>
                <div class="dash-kpi-track"><div class="dash-kpi-fill" style="width:100%;"></div></div>
              </div>
            </article>

            <article class="dash-kpi-card dash-animate-in" style="--stagger:4; --dash-accent:var(--dash-amber); --dash-accent-soft:var(--dash-amber-soft);" data-nav="shipments">
              <div class="dash-kpi-head">
                <span class="dash-kpi-label">Lô hàng đang xử lý</span>
                <span class="dash-kpi-badge-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                </span>
              </div>
              <div class="dash-kpi-main">
                <div class="dash-kpi-value" id="kpi-val-pending">${pendingCount}</div>
                ${buildRadialRingSvg(pendingRatio, 'var(--dash-amber)')}
              </div>
              <div class="dash-kpi-footer">
                <div class="dash-kpi-meta">
                  <span>Đã chốt sổ: <strong>${completedCount}</strong> lô</span>
                  <span class="dash-kpi-pill">${urgentEtaCount > 0 ? `${urgentEtaCount} cảnh báo ETA` : 'Lịch ổn định'}</span>
                </div>
                <div class="dash-kpi-track"><div class="dash-kpi-fill" style="width:${pendingRatio}%;"></div></div>
              </div>
            </article>

            <article class="dash-kpi-card dash-animate-in" style="--stagger:5; --dash-accent:${lockReadyPct >= 80 ? 'var(--dash-emerald)' : 'var(--dash-indigo)'}; --dash-accent-soft:${lockReadyPct >= 80 ? 'var(--dash-emerald-soft)' : 'var(--dash-indigo-soft)'};" data-nav="system-notifications">
              <div class="dash-kpi-head">
                <span class="dash-kpi-label">Đủ hồ sơ chốt sổ</span>
                <span class="dash-kpi-badge-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
                </span>
              </div>
              <div class="dash-kpi-main">
                <div class="dash-kpi-value" id="kpi-val-ready">${lockReadyPct}%</div>
                ${buildRadialRingSvg(lockReadyPct, lockReadyPct >= 80 ? 'var(--dash-emerald)' : 'var(--dash-indigo)')}
              </div>
              <div class="dash-kpi-footer">
                <div class="dash-kpi-meta">
                  <span>${lockReadyCount}/${activeList.length} lô sẵn sàng</span>
                  <span class="dash-kpi-pill">${notifications.length} thông báo</span>
                </div>
                <div class="dash-kpi-track"><div class="dash-kpi-fill" style="width:${lockReadyPct}%;"></div></div>
              </div>
            </article>
          </section>

          <!-- 3. MAIN ANALYTICS ROW: TRADE CHART + LIVE ALERTS -->
          <section class="dash-grid-12">
            <div class="dash-panel dash-col-8 dash-animate-in" style="--stagger:3;">
              <div class="dash-panel-header">
                <div class="dash-panel-title-wrap">
                  <div class="dash-panel-title">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--dash-blue)" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 17v-5"/><path d="M12 17V9"/><path d="M16 17v-7"/></svg>
                    Biến Động Kim Ngạch Nhập / Xuất Theo Tháng (${nowYear})
                  </div>
                  <div class="dash-panel-sub">Di chuột lên từng tháng để xem chi tiết kim ngạch, số lô và cán cân</div>
                </div>
                <div class="dash-segmented">
                  <button type="button" class="dash-seg-btn ${state.chartMode === 'bar' ? 'active' : ''}" data-chart="bar">Cột so sánh</button>
                  <button type="button" class="dash-seg-btn ${state.chartMode === 'trend' ? 'active' : ''}" data-chart="trend">Xu hướng</button>
                  <button type="button" class="dash-seg-btn ${state.chartMode === 'net' ? 'active' : ''}" data-chart="net">Cán cân ròng</button>
                </div>
              </div>
              <div class="dash-panel-body">
                <div class="dash-chart-summary-strip">
                  <div class="dash-chart-legends">
                    <span class="dash-legend-item"><span class="dash-legend-swatch" style="background:var(--dash-blue);"></span>Nhập khẩu (${fmtCompactMoney(totalImportVal)})</span>
                    <span class="dash-legend-item"><span class="dash-legend-swatch" style="background:var(--dash-emerald);"></span>Xuất khẩu (${fmtCompactMoney(totalExportVal)})</span>
                  </div>
                  <div style="font-size:12px; color:var(--dash-muted);">
                    Danh mục: <strong>${dash.totalProducts ?? 0}</strong> SP · <strong>${dash.totalSuppliers ?? 0}</strong> NCC · <strong>${dash.totalCustomers ?? 0}</strong> KH
                  </div>
                </div>
                <div class="dash-chart-stage" id="dashChartStage">
                  <canvas id="dashCanvas" class="dash-chart-canvas"></canvas>
                  <div id="dashChartTooltip" class="dash-chart-tooltip"></div>
                </div>
              </div>
            </div>

            <div class="dash-panel dash-col-4 dash-animate-in" style="--stagger:4;">
              <div class="dash-panel-header">
                <div class="dash-panel-title-wrap">
                  <div class="dash-panel-title">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--dash-amber)" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                    Cảnh Báo Điều Hành Trực Tiếp
                  </div>
                  <div class="dash-panel-sub">Tự động quét ETA, file chứng từ &amp; luồng hải quan</div>
                </div>
              </div>
              <div class="dash-alert-tabs">
                <button type="button" class="dash-filter-pill ${state.alertTab === 'all' ? 'active' : ''}" data-alert-tab="all">Tất cả (${alertCounts.all})</button>
                <button type="button" class="dash-filter-pill ${state.alertTab === 'eta' ? 'active' : ''}" data-alert-tab="eta">Lịch ETA (${alertCounts.eta})</button>
                <button type="button" class="dash-filter-pill ${state.alertTab === 'docs' ? 'active' : ''}" data-alert-tab="docs">Chứng từ (${alertCounts.docs})</button>
                <button type="button" class="dash-filter-pill ${state.alertTab === 'customs' ? 'active' : ''}" data-alert-tab="customs">Hải quan (${alertCounts.customs})</button>
              </div>
              <div class="dash-alert-list">
                ${shownAlerts.length === 0 ? `
                  <div style="padding:28px 12px; text-align:center; color:var(--dash-muted); font-size:12.5px;">
                    Không có cảnh báo nào ở nhóm này. Tất cả nghiệp vụ đang ổn định.
                  </div>
                ` : shownAlerts.map(a => `
                  <div class="dash-alert-item sev-${esc(a.severity)}" data-open-shipment="${esc(a.shipmentId || '')}">
                    <span class="dash-alert-badge sev-${esc(a.severity)}">${esc(a.severityLabel)}</span>
                    <div style="min-width:0; flex:1;">
                      <div class="dash-alert-title">${esc(a.title)}</div>
                      <div class="dash-alert-desc">${esc(a.desc)}</div>
                    </div>
                  </div>
                `).join('')}
              </div>
              <div class="dash-panel-footer">
                <span style="color:var(--dash-muted);">Hiển thị ${shownAlerts.length}/${alertCounts[state.alertTab]} cảnh báo</span>
                <button type="button" class="dash-link-btn" id="dash-btn-all-notifs">Trung tâm Thông báo →</button>
              </div>
            </div>
          </section>

          <!-- 4. OPERATIONAL INTELLIGENCE ROW -->
          <section class="dash-grid-12">
            <div class="dash-panel dash-col-4 dash-animate-in" style="--stagger:4;">
              <div class="dash-panel-header">
                <div class="dash-panel-title-wrap">
                  <div class="dash-panel-title">Pipeline Vòng Đời Lô Hàng</div>
                  <div class="dash-panel-sub">Phân bổ ${scoped.length} lô theo giai đoạn xử lý</div>
                </div>
                <button type="button" class="dash-link-btn" id="dash-btn-all-shipments">Xem tất cả →</button>
              </div>
              <div class="dash-panel-body">
                <div class="dash-pipeline-list">
                  ${stages.map(st => {
                    const cnt = scoped.filter(s => st.statuses.includes(s.status)).length;
                    const pct = Math.round((cnt / maxStageCount) * 100);
                    return `
                      <div class="dash-pipe-row" data-nav="shipments">
                        <div class="dash-pipe-head">
                          <span class="dash-pipe-name"><span class="dash-dot" style="background:${st.color};"></span>${esc(st.label)}</span>
                          <span class="dash-pipe-stats"><strong>${cnt}</strong> lô</span>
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

            <div class="dash-panel dash-col-4 dash-animate-in" style="--stagger:5;">
              <div class="dash-panel-header">
                <div class="dash-panel-title-wrap">
                  <div class="dash-panel-title">Hải Quan &amp; Độ Đủ Hồ Sơ</div>
                  <div class="dash-panel-sub">Tổng thuế ghi nhận: ${fmtMoney(totalTaxVnd, 'VND')}</div>
                </div>
                <button type="button" class="dash-link-btn" id="dash-btn-customs">Tờ khai HQ →</button>
              </div>
              <div class="dash-panel-body">
                <div class="dash-donut-wrap">
                  <div class="dash-donut-svg-box">
                    <svg viewBox="0 0 128 128" width="128" height="128">
                      <circle cx="64" cy="64" r="44" fill="none" stroke="var(--dash-surface-subtle)" stroke-width="14"></circle>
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
                <div class="dash-doc-matrix">
                  ${docStats.map(ds => {
                    const barColor = ds.pct >= 80 ? 'var(--dash-emerald)' : ds.pct >= 40 ? 'var(--dash-amber)' : 'var(--dash-rose)';
                    return `
                      <div class="dash-doc-mini">
                        <div class="dash-doc-mini-top">
                          <span style="color:var(--dash-muted);">${esc(ds.label)}</span>
                          <strong style="color:${barColor};">${ds.pct}%</strong>
                        </div>
                        <div class="dash-doc-mini-bar"><span style="width:${ds.pct}%; background:${barColor};"></span></div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>

            <div class="dash-panel dash-col-4 dash-animate-in" style="--stagger:6;">
              <div class="dash-panel-header">
                <div class="dash-panel-title-wrap">
                  <div class="dash-panel-title">${state.intelTab === 'eta' ? 'Lịch Tàu Sắp Cập Cảng' : 'Top Đối Tác Giao Dịch'}</div>
                  <div class="dash-panel-sub">${state.intelTab === 'eta' ? 'Ưu tiên theo ETA gần nhất' : 'Xếp hạng theo kim ngạch ($)'}</div>
                </div>
                <div class="dash-segmented">
                  <button type="button" class="dash-seg-btn ${state.intelTab === 'eta' ? 'active' : ''}" data-intel="eta">Lịch ETA</button>
                  <button type="button" class="dash-seg-btn ${state.intelTab === 'partners' ? 'active' : ''}" data-intel="partners">Đối tác</button>
                </div>
              </div>
              <div class="dash-panel-body" style="gap:8px;">
                ${state.intelTab === 'eta' ? (
                  upcomingEtaList.length === 0 ? `<div style="padding:26px; text-align:center; color:var(--dash-muted);">Chưa có lô hàng đang chạy lịch tàu.</div>`
                  : upcomingEtaList.map(s => {
                      const etaInfo = getEtaBadgeInfo(s);
                      const partner = s.type === 'Export' ? (s.customerName || '---') : (s.supplierName || '---');
                      return `
                        <div class="dash-eta-row" data-open-shipment="${esc(s.id)}">
                          <div style="min-width:0; flex:1;">
                            <div style="font-weight:700; font-size:12.5px; color:var(--dash-text);">${esc(s.shipmentCode)} <span style="font-weight:500; color:var(--dash-muted);">· ${s.type === 'Export' ? 'Xuất' : 'Nhập'}</span></div>
                            <div style="font-size:11.5px; color:var(--dash-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(partner)}</div>
                          </div>
                          <span class="dash-alert-badge ${esc(etaInfo.cls || 'sev-info')}">${esc(etaInfo.text)}</span>
                        </div>
                      `;
                    }).join('')
                ) : (
                  topPartners.length === 0 ? `<div style="padding:26px; text-align:center; color:var(--dash-muted);">Chưa có dữ liệu giao dịch đối tác.</div>`
                  : topPartners.map(p => {
                      const pct = Math.round((p.value / maxPartnerVal) * 100);
                      return `
                        <div class="dash-partner-row" data-nav="${p.type === 'Export' ? 'partners-customers' : 'partners-suppliers'}">
                          <div style="flex:1; min-width:0;">
                            <div style="display:flex; justify-content:space-between; gap:8px; font-size:12.5px;">
                              <strong style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(p.name)}</strong>
                              <span style="font-variant-numeric:tabular-nums; font-weight:700;">${fmtCompactMoney(p.value)}</span>
                            </div>
                            <div style="display:flex; align-items:center; gap:8px; margin-top:5px;">
                              <div class="dash-bar-track" style="flex:1;"><div class="dash-bar-fill" style="width:${pct}%; background:${p.type === 'Export' ? 'var(--dash-emerald)' : 'var(--dash-blue)'};"></div></div>
                              <span style="font-size:11px; color:var(--dash-muted); white-space:nowrap;">${p.count} lô</span>
                            </div>
                          </div>
                        </div>
                      `;
                    }).join('')
                )}
              </div>
            </div>
          </section>

          <!-- 5. RECENT SHIPMENTS TABLE -->
          <section class="dash-panel dash-animate-in" style="--stagger:6;">
            <div class="dash-panel-header">
              <div class="dash-panel-title-wrap">
                <div class="dash-panel-title">Danh Sách Lô Hàng XNK Gần Đây</div>
                <div class="dash-panel-sub">Hiển thị ${recentFiltered.length} lô phù hợp · bấm vào mã lô để mở hồ sơ chi tiết hoặc nhân bản nhanh</div>
              </div>
              <div class="dash-table-tools">
                <div class="dash-segmented">
                  <button type="button" class="dash-seg-btn ${state.recentFilter === 'all' ? 'active' : ''}" data-recent="all">Tất cả</button>
                  <button type="button" class="dash-seg-btn ${state.recentFilter === 'Import' ? 'active' : ''}" data-recent="Import">Nhập khẩu</button>
                  <button type="button" class="dash-seg-btn ${state.recentFilter === 'Export' ? 'active' : ''}" data-recent="Export">Xuất khẩu</button>
                  <button type="button" class="dash-seg-btn ${state.recentFilter === 'urgent' ? 'active' : ''}" data-recent="urgent">Cần xử lý</button>
                </div>
                <input type="text" id="dashRecentSearch" class="dash-search-input" value="${esc(state.recentSearch)}" placeholder="Tìm mã lô, đối tác, B/L...">
              </div>
            </div>
            <div class="dash-table-wrap">
              <table class="dash-table">
                <thead>
                  <tr>
                    <th>Mã Lô Hàng</th>
                    <th>Loại Hình</th>
                    <th>Đối Tác</th>
                    <th>ETA Cập Cảng</th>
                    <th>Độ Đủ Chứng Từ</th>
                    <th>Trạng Thái</th>
                    <th style="text-align:right;">Tổng Giá Trị</th>
                    <th style="text-align:center;">Thao Tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${recentFiltered.length === 0 ? `
                    <tr>
                      <td colspan="8" style="text-align:center; padding:28px; color:var(--dash-muted);">
                        Không tìm thấy lô hàng nào phù hợp với bộ lọc hiện tại.
                      </td>
                    </tr>
                  ` : recentFiltered.map(s => {
                    const stMeta = STATUS_META[s.status] || { label: s.status || 'Bản nháp', color: '#94a3b8' };
                    const etaMeta = getEtaBadgeInfo(s);
                    const ready = readinessMap.get(s.id) || { score: 0, total: 5 };
                    const readyPct = Math.round((ready.score / ready.total) * 100);
                    const partner = s.type === 'Export' ? (s.customerName || s.partnerName || '---') : (s.supplierName || s.partnerName || '---');
                    return `
                      <tr>
                        <td><span class="dash-code-link" data-open-shipment="${esc(s.id)}">${esc(s.shipmentCode)}</span></td>
                        <td><span class="dash-type-badge ${s.type === 'Export' ? 'is-export' : 'is-import'}">${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'}</span></td>
                        <td style="max-width:210px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${esc(partner)}">${esc(partner)}</td>
                        <td>
                          ${etaMeta.cls
                            ? `<span class="dash-alert-badge ${esc(etaMeta.cls)}">${esc(etaMeta.text)}</span>`
                            : `<span style="color:var(--dash-muted); font-variant-numeric:tabular-nums;">${esc(etaMeta.text)}</span>`}
                        </td>
                        <td>
                          <div class="dash-readiness-chip" title="Đã đủ ${ready.score}/5 bộ chứng từ + file upload">
                            <span class="dash-mini-progress"><span style="width:${readyPct}%; background:${readyPct === 100 ? 'var(--dash-emerald)' : readyPct >= 60 ? 'var(--dash-blue)' : 'var(--dash-amber)'};"></span></span>
                            <span>${ready.score}/5</span>
                          </div>
                        </td>
                        <td>
                          <span class="dash-status-pill">
                            <span class="dash-dot" style="background:${stMeta.color};"></span>
                            ${esc(stMeta.label)}
                          </span>
                        </td>
                        <td style="text-align:right; font-weight:700; font-variant-numeric:tabular-nums;">${fmtMoney(s.totalValue, s.currency)}</td>
                        <td style="text-align:center;">
                          <div class="dash-row-actions">
                            <button type="button" class="dash-row-btn" data-open-shipment="${esc(s.id)}">Chi tiết</button>
                            <button type="button" class="dash-row-btn" data-clone-shipment="${esc(s.id)}" title="Nhân bản thông tin lô hàng này">Nhân bản</button>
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

      // Animate KPI values on initial render
      if (animateNumbers) {
        animateCountUp(document.getElementById('kpi-val-import'), totalImportVal, (v) => fmtMoney(v));
        animateCountUp(document.getElementById('kpi-val-export'), totalExportVal, (v) => fmtMoney(v));
        animateCountUp(document.getElementById('kpi-val-net'), Math.abs(netBalance), (v) => `${netBalance >= 0 ? '+' : '-'}${fmtMoney(v)}`);
        animateCountUp(document.getElementById('kpi-val-pending'), pendingCount, (v) => String(Math.round(v)));
        animateCountUp(document.getElementById('kpi-val-ready'), lockReadyPct, (v) => `${Math.round(v)}%`);
      }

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

      chartCleanup = initInteractiveChart('dashCanvas', 'dashChartTooltip', monthlySeries, state.chartMode, animateNumbers);
      activeDashCleanup = chartCleanup;
    };

    render(true);
  } catch (err) {
    container.innerHTML = `
      <div class="dash-shell">
        <div class="dash-panel" style="padding:36px; text-align:center;">
          <div style="font-size:15px; font-weight:700; color:var(--dash-rose); margin-bottom:8px;">Không thể tải dữ liệu Dashboard</div>
          <div style="font-size:13px; color:var(--dash-muted); margin-bottom:16px;">${esc(err?.message || 'Vui lòng kiểm tra kết nối máy chủ API và thử lại.')}</div>
          <div><button type="button" class="dash-btn dash-btn-primary" id="dash-retry-btn">Thử tải lại</button></div>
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
    const h = parent.clientHeight || 265;
    if (w <= 0) return;

    cvs.width = w * dpr;
    cvs.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.06)';
    const labelColor = isDark ? '#94a3b8' : '#64748b';
    const impTop = isDark ? '#60a5fa' : '#2563eb';
    const impBot = isDark ? '#1d4ed8' : '#1e40af';
    const expTop = isDark ? '#34d399' : '#10b981';
    const expBot = isDark ? '#059669' : '#047857';

    const padL = 56;
    const padR = 16;
    const padT = 20;
    const padB = 28;
    const cW = w - padL - padR;
    const cH = h - padT - padB;
    const slotW = cW / 12;

    if (mode === 'net') {
      const midY = padT + cH / 2;
      ctx.lineWidth = 1;
      ctx.font = '600 11px Inter, sans-serif';
      for (let i = 0; i <= 4; i++) {
        const y = padT + (cH / 4) * i;
        const val = niceMax * (1 - i / 2);
        ctx.strokeStyle = i === 2 ? (isDark ? 'rgba(148,163,184,0.38)' : 'rgba(15,23,42,0.18)') : gridColor;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();

        ctx.fillStyle = labelColor;
        ctx.textAlign = 'right';
        ctx.fillText(fmtCompactMoney(val), padL - 8, y + 4);
      }

      if (hoverIndex >= 0 && hoverIndex < 12) {
        const hx = padL + hoverIndex * slotW;
        ctx.fillStyle = isDark ? 'rgba(59, 130, 246, 0.1)' : 'rgba(37, 99, 235, 0.05)';
        ctx.fillRect(hx + 2, padT, slotW - 4, cH);
      }

      const barW = Math.max(10, Math.min(24, slotW * 0.42));
      series.forEach((pt, i) => {
        const cx = padL + i * slotW + slotW / 2;
        const net = pt.exp - pt.imp;
        const bh = (Math.abs(net) / niceMax) * (cH / 2) * animProgress;
        ctx.textAlign = 'center';
        ctx.fillStyle = i === hoverIndex ? (isDark ? '#f8fafc' : '#0f172a') : labelColor;
        ctx.font = i === hoverIndex ? '700 11px Inter, sans-serif' : '500 11px Inter, sans-serif';
        ctx.fillText(months[i], cx, h - 8);

        if (bh > 1) {
          const pos = net >= 0;
          const grad = ctx.createLinearGradient(0, pos ? midY - bh : midY, 0, pos ? midY : midY + bh);
          grad.addColorStop(0, pos ? expTop : '#f87171');
          grad.addColorStop(1, pos ? expBot : '#dc2626');
          ctx.fillStyle = grad;
          ctx.beginPath();
          if (pos) {
            drawRoundedRect(ctx, cx - barW / 2, midY - bh, barW, bh, 5, true);
          } else {
            drawRoundedRect(ctx, cx - barW / 2, midY, barW, bh, 5, false);
          }
          ctx.fill();
        }
      });
      return;
    }

    // Standard Grid lines & Y-axis ticks
    ctx.lineWidth = 1;
    ctx.font = '600 11px Inter, sans-serif';
    for (let i = 0; i <= 4; i++) {
      const y = padT + (cH / 4) * i;
      const tickVal = niceMax * (1 - i / 4);
      ctx.strokeStyle = gridColor;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();

      ctx.fillStyle = labelColor;
      ctx.textAlign = 'right';
      ctx.fillText(fmtCompactMoney(tickVal), padL - 8, y + 4);
    }

    // Hover column highlight & dashed crosshair
    if (hoverIndex >= 0 && hoverIndex < 12) {
      const hx = padL + hoverIndex * slotW;
      ctx.fillStyle = isDark ? 'rgba(59, 130, 246, 0.1)' : 'rgba(37, 99, 235, 0.05)';
      ctx.fillRect(hx + 2, padT, slotW - 4, cH);

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(37, 99, 235, 0.25)';
      ctx.beginPath();
      ctx.moveTo(hx + slotW / 2, padT);
      ctx.lineTo(hx + slotW / 2, padT + cH);
      ctx.stroke();
      ctx.restore();
    }

    // X-axis month labels
    ctx.textAlign = 'center';
    for (let i = 0; i < 12; i++) {
      const cx = padL + i * slotW + slotW / 2;
      ctx.fillStyle = i === hoverIndex ? (isDark ? '#f8fafc' : '#0f172a') : labelColor;
      ctx.font = i === hoverIndex ? '700 11px Inter, sans-serif' : '500 11px Inter, sans-serif';
      ctx.fillText(months[i], cx, h - 8);
    }

    if (mode === 'bar') {
      const barW = Math.max(8, Math.min(20, slotW * 0.3));
      const gap = 3;
      series.forEach((pt, i) => {
        const cx = padL + i * slotW + slotW / 2;

        // Subtle column backdrop track so empty months stay structurally balanced
        ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.04)' : 'rgba(15, 23, 42, 0.025)';
        drawRoundedRect(ctx, cx - barW - gap / 2, padT, barW, cH, 4, true);
        drawRoundedRect(ctx, cx + gap / 2, padT, barW, cH, 4, true);
        ctx.fill();

        const impH = (pt.imp / niceMax) * cH * animProgress;
        const expH = (pt.exp / niceMax) * cH * animProgress;

        if (impH > 0) {
          const gImp = ctx.createLinearGradient(0, padT + cH - impH, 0, padT + cH);
          gImp.addColorStop(0, impTop);
          gImp.addColorStop(1, impBot);
          drawRoundedTopBar(ctx, cx - barW - gap / 2, padT + cH - impH, barW, impH, 5, gImp);
          if (animProgress > 0.88) {
            ctx.fillStyle = impTop;
            ctx.font = '700 10px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(fmtCompactMoney(pt.imp), cx - barW / 2 - gap / 2, Math.max(padT - 5, padT + cH - impH - 6));
          }
        }
        if (expH > 0) {
          const gExp = ctx.createLinearGradient(0, padT + cH - expH, 0, padT + cH);
          gExp.addColorStop(0, expTop);
          gExp.addColorStop(1, expBot);
          drawRoundedTopBar(ctx, cx + gap / 2, padT + cH - expH, barW, expH, 5, gExp);
          if (animProgress > 0.88) {
            ctx.fillStyle = expTop;
            ctx.font = '700 10px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(fmtCompactMoney(pt.exp), cx + barW / 2 + gap / 2, Math.max(padT - 5, padT + cH - expH - 6));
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
      impFill.addColorStop(0, isDark ? 'rgba(59, 130, 246, 0.28)' : 'rgba(37, 99, 235, 0.22)');
      impFill.addColorStop(1, 'rgba(37, 99, 235, 0.0)');

      const expFill = ctx.createLinearGradient(0, padT, 0, padT + cH);
      expFill.addColorStop(0, isDark ? 'rgba(52, 211, 153, 0.28)' : 'rgba(5, 150, 105, 0.22)');
      expFill.addColorStop(1, 'rgba(5, 150, 105, 0.0)');

      drawSmoothAreaLine(ctx, impPoints, padT + cH, impTop, impFill);
      drawSmoothAreaLine(ctx, expPoints, padT + cH, expTop, expFill);

      if (hoverIndex >= 0 && hoverIndex < 12) {
        [impPoints[hoverIndex], expPoints[hoverIndex]].forEach((pt, idx) => {
          const col = idx === 0 ? impTop : expTop;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
          ctx.fillStyle = idx === 0 ? 'rgba(37,99,235,0.18)' : 'rgba(5,150,105,0.18)';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = isDark ? '#1e293b' : '#ffffff';
          ctx.stroke();
        });
      }
    }
  };

  if (animProgress < 1) {
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / 720);
      animProgress = 1 - Math.pow(1 - t, 4);
      drawFrame();
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
  } else {
    drawFrame();
  }

  const onMove = (e) => {
    const rect = cvs.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const padL = 56;
    const padR = 16;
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
        <div class="dash-tt-title"><span>Tháng ${pt.month}</span><span>${pt.impCount + pt.expCount} lô</span></div>
        <div class="dash-tt-row"><span style="color:#93c5fd;">Nhập khẩu (${pt.impCount}):</span><strong>${fmtMoney(pt.imp)}</strong></div>
        <div class="dash-tt-row"><span style="color:#6ee7b7;">Xuất khẩu (${pt.expCount}):</span><strong>${fmtMoney(pt.exp)}</strong></div>
        <div class="dash-tt-row" style="margin-top:5px; padding-top:5px; border-top:1px solid rgba(148,163,184,0.2);">
          <span>Cán cân:</span>
          <strong style="color:${net >= 0 ? '#6ee7b7' : '#fca5a5'};">${net >= 0 ? '+' : '-'}${fmtMoney(Math.abs(net))}</strong>
        </div>
      `;
      const ttW = 205;
      const leftPos = Math.min(rect.width - ttW - 8, Math.max(8, x + 14));
      tooltip.style.left = `${leftPos}px`;
      tooltip.style.top = '12px';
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

function drawRoundedTopBar(ctx, x, y, w, h, r, fill) {
  const rad = Math.min(r, w / 2, h);
  ctx.fillStyle = fill;
  drawRoundedRect(ctx, x, y, w, h, rad, true);
  ctx.fill();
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
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  points.forEach(p => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = strokeColor;
    ctx.fill();
  });
}

/**
 * IMEX N — Aurora Maritime Command Dashboard (2026 Redesign)
 * Powered by Apache ECharts 5.6, GSAP 3.12.7, SheetJS & Lucide Icons.
 * Preserves 100% of Backend APIs, readiness business rules, filters & navigation flows.
 */
import { api, toast } from '../../core/api.js';
import { auth } from '../../core/auth.js';
import { computeSystemNotifications, refreshNotificationBadge } from '../system/systemNotifications.js';
import { parseCustomsMeta } from '../customs/vnaccsExcelParser.js';
import { mountAuroraDashboardCharts } from './dashboardCharts.js';
import { mountDashboardMotion } from './dashboardMotion.js';

const STATUS_META = {
  Draft:              { label: 'Bản nháp',             color: '#94a3b8' },
  PreparingDocuments: { label: 'Chuẩn bị chứng từ',    color: '#64748b' },
  BookingRequested:   { label: 'Yêu cầu Booking',      color: '#475569' },
  BookingConfirmed:   { label: 'Đã xác nhận Booking',  color: '#3b82f6' },
  InTransit:          { label: 'Đang vận chuyển',      color: '#2563eb' },
  Arrived:            { label: 'Đã cập cảng',          color: '#1d4ed8' },
  CustomsProcessing:  { label: 'Thủ tục Hải quan',     color: '#b45309' },
  CustomsCleared:     { label: 'Đã thông quan',        color: '#0f766e' },
  PendingPayment:     { label: 'Chờ thanh toán',       color: '#be123c' },
  Paid30:             { label: 'Đã TT 30%',            color: '#b45309' },
  Paid70:             { label: 'Đã TT 70%',            color: '#1d4ed8' },
  PendingImport:      { label: 'Chờ nhập kho',         color: '#334155' },
  Completed:          { label: 'Hoàn thành (Chốt sổ)', color: '#0f766e' },
  Cancelled:          { label: 'Đã hủy',               color: '#94a3b8' }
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
    if (!s.expectedDate) return { text: '—', cls: '' };
    const dt = new Date(s.expectedDate);
    return { text: Number.isNaN(dt.getTime()) ? '—' : dt.toLocaleDateString('vi-VN'), cls: '' };
  }
  if (!s.expectedDate) return { text: 'Chưa có ETA', cls: 'sev-warning' };
  const eta = new Date(s.expectedDate);
  if (Number.isNaN(eta.getTime())) return { text: 'Chưa có ETA', cls: 'sev-warning' };
  const now = new Date();
  const etaMid = new Date(eta.getFullYear(), eta.getMonth(), eta.getDate());
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((etaMid.getTime() - todayMid.getTime()) / 86400000);
  const dateStr = eta.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });

  if (diffDays < 0) return { text: `${dateStr} (Quá ${Math.abs(diffDays)}N)`, cls: 'sev-danger', diffDays };
  if (diffDays === 0) return { text: `${dateStr} (Hôm nay)`, cls: 'sev-danger', diffDays };
  if (diffDays === 1) return { text: `${dateStr} (Ngày mai)`, cls: 'sev-warning', diffDays };
  if (diffDays <= 3) return { text: `${dateStr} (Còn ${diffDays}N)`, cls: 'sev-warning', diffDays };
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
      <div class="db-skel" style="height:98px;"></div>
      <div class="db-kpi-grid">
        ${Array(4).fill(0).map(() => `<div class="db-skel" style="height:122px;"></div>`).join('')}
      </div>
      <div class="db-grid-analytics">
        <div class="db-skel" style="height:348px;"></div>
        <div class="db-skel" style="height:348px;"></div>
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
    const [dashRes, shpRes, invRes, cdRes, docRes, supRes, custRes] = await Promise.all([
      api.get('/api/dashboard'),
      api.get('/api/shipments?pageSize=500').catch(() => ({ data: { items: [] } })),
      api.get('/api/invoices?pageSize=500').catch(() => ({ data: { items: [] } })),
      api.get('/api/customsDeclarations?pageSize=500').catch(() => ({ data: { items: [] } })),
      api.get('/api/documents?pageSize=500').catch(() => ({ data: { items: [] } })),
      api.get('/api/suppliers?pageSize=500').catch(() => ({ data: { items: [] } })),
      api.get('/api/customers?pageSize=500').catch(() => ({ data: { items: [] } }))
    ]);

    const dash = dashRes?.data || {};
    const allShipments = shpRes?.data?.items || shpRes?.data || [];
    const allInvoices = invRes?.data?.items || invRes?.data || [];
    const allCustoms = cdRes?.data?.items || cdRes?.data || [];
    const allDocs = docRes?.data?.items || docRes?.data || [];
    const allSuppliers = supRes?.data?.items || supRes?.data || [];
    const allCustomers = custRes?.data?.items || custRes?.data || [];
    const notifications = await computeSystemNotifications({
      preloaded: {
        shipments: allShipments,
        invoices: allInvoices,
        customs: allCustoms,
        documents: allDocs,
        suppliers: allSuppliers,
        customers: allCustomers
      }
    }).catch(() => []);

    refreshNotificationBadge(false, notifications);
    window.refreshShipmentStatusDots?.(false, allShipments);
    const user = auth.getUser();

    const readinessMap = new Map();
    allShipments.forEach(s => {
      readinessMap.set(s.id, computeShipmentReadiness(s, allInvoices, allCustoms, allDocs));
    });

    // Smart default Radar tab: avoid showing an empty void when there are 0 alerts
    const initActive = allShipments.filter(s => s.status !== 'Completed' && s.status !== 'Cancelled');
    const defaultRadar = notifications.length > 0 ? 'alerts' : initActive.length > 0 ? 'eta' : 'partners';

    const state = {
      period: 'all',         // 'all' | 'year' | 'quarter' | 'month'
      typeFilter: 'all',     // 'all' | 'Import' | 'Export'
      chartMode: 'flow',     // 'flow' | 'compare' | 'net'
      radarTab: defaultRadar,// 'alerts' | 'eta' | 'partners'
      alertCat: 'all',       // 'all' | 'eta' | 'docs' | 'customs'
      recentFilter: 'all',   // 'all' | 'Import' | 'Export' | 'urgent'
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
        lockedType: type,
        currency: 'USD',
        formItems: []
      }));
      window.appNavigateTo?.('shipment-form');
    };

    const exportDashboardExcel = async (scoped, summary) => {
      try { await window.ensureXlsx?.(); } catch {}
      if (!window.XLSX) {
        toast('Chưa tải được thư viện SheetJS để xuất Excel', 'error');
        return;
      }
      try {
        const wb = window.XLSX.utils.book_new();
        const kpiSheet = window.XLSX.utils.json_to_sheet([
          { 'Chỉ số': 'Tổng kim ngạch XNK (USD)', 'Giá trị': summary.totalTradeVal },
          { 'Chỉ số': 'Kim ngạch Nhập khẩu (USD)', 'Giá trị': summary.totalImportVal },
          { 'Chỉ số': 'Số lô Nhập khẩu', 'Giá trị': summary.impCount },
          { 'Chỉ số': 'Kim ngạch Xuất khẩu (USD)', 'Giá trị': summary.totalExportVal },
          { 'Chỉ số': 'Số lô Xuất khẩu', 'Giá trị': summary.expCount },
          { 'Chỉ số': 'Cán cân thương mại (USD)', 'Giá trị': summary.netBalance },
          { 'Chỉ số': 'Tổng sản lượng (Tấn)', 'Giá trị': Number((summary.totalQtyKg / 1000).toFixed(3)) },
          { 'Chỉ số': 'Thuế Hải quan ghi nhận (VNĐ)', 'Giá trị': summary.totalTaxVnd },
          { 'Chỉ số': 'Hồ sơ sẵn sàng chốt sổ (%)', 'Giá trị': summary.lockReadyPct }
        ]);
        window.XLSX.utils.book_append_sheet(wb, kpiSheet, 'TongQuan');

        const rows = scoped.map(s => ({
          'Mã lô hàng': s.shipmentCode || '',
          'Loại hình': s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu',
          'Đối tác': s.type === 'Export' ? (s.customerName || '') : (s.supplierName || ''),
          'Số B/L': s.blNumber || '',
          'Trạng thái': STATUS_META[s.status]?.label || s.status || '',
          'Tiền tệ': s.currency || 'USD',
          'Tổng giá trị': Number(s.totalValue || 0),
          'Sản lượng (kg)': Number(s.totalQuantity || 0),
          'Lịch ETA': s.expectedDate ? new Date(s.expectedDate).toLocaleDateString('vi-VN') : ''
        }));
        const shpSheet = window.XLSX.utils.json_to_sheet(rows);
        window.XLSX.utils.book_append_sheet(wb, shpSheet, 'DanhSachLoHang');

        window.XLSX.writeFile(wb, `IMEX_Dashboard_${new Date().toISOString().slice(0, 10)}.xlsx`);
        toast(`Đã xuất báo cáo nhanh (${rows.length} lô hàng) ra Excel!`, 'success');
      } catch (e) {
        toast(`Lỗi xuất Excel: ${e?.message || 'Không xác định'}`, 'error');
      }
    };

    let renderCleanup = null;

    const render = (animate = false) => {
      if (typeof renderCleanup === 'function') {
        renderCleanup();
        renderCleanup = null;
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
      const totalShipmentsCount = impCount + expCount;
      const impShare = totalTradeVal > 0 ? Math.round((totalImportVal / totalTradeVal) * 100) : 0;
      const expShare = totalTradeVal > 0 ? 100 - impShare : 0;
      const netBalance = totalExportVal - totalImportVal;
      const totalQtyKg = scoped.reduce((sum, s) => sum + Number(s.totalQuantity || 0), 0);
      const totalTons = totalQtyKg / 1000;
      const avgPerShipment = totalShipmentsCount > 0 ? totalTradeVal / totalShipmentsCount : 0;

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
      const completedPct = scoped.length > 0 ? Math.round((completedCount / scoped.length) * 100) : 100;

      // Monthly Trade Series (value + count + tonnage)
      const nowYear = new Date().getFullYear();
      const monthlySeries = Array.from({ length: 12 }, (_, i) => ({
        month: i + 1, imp: 0, exp: 0, impCount: 0, expCount: 0, qtyKg: 0
      }));
      if (allShipments.length > 0) {
        allShipments.forEach(s => {
          const dt = new Date(s.createdAt);
          if (Number.isNaN(dt.getTime())) return;
          if (state.period !== 'all' && dt.getFullYear() !== nowYear) return;
          if (state.typeFilter !== 'all' && s.type !== state.typeFilter) return;
          const mIdx = dt.getMonth();
          monthlySeries[mIdx].qtyKg += Number(s.totalQuantity || 0);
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

      // Peak month insight
      let peakMonth = null;
      let peakVal = 0;
      monthlySeries.forEach(m => {
        const tot = m.imp + m.exp;
        if (tot > peakVal) {
          peakVal = tot;
          peakMonth = m.month;
        }
      });

      // Customs VNACCS Ring Data
      const scopedIds = new Set(scoped.map(s => String(s.id).toLowerCase()));
      const scopedCustoms = allCustoms.filter(c => scopedIds.has(String(c.shipmentId || '').toLowerCase()));
      const greenCd = scopedCustoms.filter(c => c.status === 1 || String(c.status).toLowerCase() === 'green').length;
      const yellowCd = scopedCustoms.filter(c => c.status === 2 || String(c.status).toLowerCase() === 'yellow').length;
      const redCd = scopedCustoms.filter(c => c.status === 3 || String(c.status).toLowerCase() === 'red').length;
      const otherCd = Math.max(0, scopedCustoms.length - greenCd - yellowCd - redCd);
      const totalCd = scopedCustoms.length;
      const shpLookup = new Map(allShipments.map(s => [String(s.id).toLowerCase(), s]));
      const totalTaxVnd = scopedCustoms.reduce((sum, c) => {
        let tax = Number(c.totalTax || c.totalTaxAmount || 0);
        if (!tax && c.notes) {
          const meta = parseCustomsMeta(c.notes);
          tax = Number(meta.totalTaxAmount || 0);
          if (!tax) {
            const impT = Number(meta.importTaxAmount || 0);
            const othT = Number(meta.otherTaxAmount || 0);
            const vatT = Number(meta.vatAmount || 0);
            if (impT || othT || vatT) {
              tax = impT + othT + vatT;
            } else {
              const shp = shpLookup.get(String(c.shipmentId || '').toLowerCase());
              const tv = Number(meta.taxableValueVnd || (meta.valueUsd && meta.exchangeRate ? Math.round(meta.valueUsd * meta.exchangeRate) : (shp?.totalValue && meta.exchangeRate ? Math.round(shp.totalValue * meta.exchangeRate) : 0)));
              if (tv > 0) {
                const iCalc = meta.importTaxRate ? Math.round(tv * meta.importTaxRate / 100) : 0;
                const vRate = meta.vatRate !== undefined ? meta.vatRate : 8;
                const vCalc = Math.round((tv + iCalc) * vRate / 100);
                tax = iCalc + vCalc;
              }
            }
          }
        }
        return sum + tax;
      }, 0);

      const cdSegs = [
        { key: 'green',  label: 'Luồng xanh',     count: greenCd,  color: '#0f766e', gradFrom: '#14b8a6', gradTo: '#0f766e' },
        { key: 'yellow', label: 'Luồng vàng',     count: yellowCd, color: '#b45309', gradFrom: '#d97706', gradTo: '#b45309' },
        { key: 'red',    label: 'Luồng đỏ',       count: redCd,    color: '#be123c', gradFrom: '#e11d48', gradTo: '#be123c' },
        { key: 'other',  label: 'Chờ phân luồng', count: otherCd,  color: '#94a3b8', gradFrom: '#cbd5e1', gradTo: '#94a3b8' }
      ];

      // Lifecycle Stages — Cohesive Stepped Maritime-to-Teal Progression
      const stages = [
        { key: 'draft',     shortLabel: 'Bản nháp',        label: 'Bản nháp',              color: '#94a3b8', darkColor: '#64748b', statuses: ['Draft'] },
        { key: 'prep',      shortLabel: 'CT & Booking',    label: 'Chuẩn bị CT & Booking', color: '#64748b', darkColor: '#94a3b8', statuses: ['PreparingDocuments', 'BookingRequested', 'BookingConfirmed'] },
        { key: 'transit',   shortLabel: 'Vận tải biển',    label: 'Đang vận chuyển biển',  color: '#2b6cb0', darkColor: '#60a5fa', statuses: ['InTransit'] },
        { key: 'customs',   shortLabel: 'Cập cảng & HQ',   label: 'Cập cảng & Hải quan',   color: '#16528e', darkColor: '#4fa3e3', statuses: ['Arrived', 'CustomsProcessing', 'CustomsCleared', 'PendingImport'] },
        { key: 'payment',   shortLabel: 'Thanh toán TT',   label: 'Thanh toán ngoại tệ',   color: '#b45309', darkColor: '#f59e0b', statuses: ['PendingPayment', 'Paid30', 'Paid70'] },
        { key: 'completed', shortLabel: 'Đã chốt sổ',      label: 'Hoàn thành (Chốt sổ)',  color: '#0f766e', darkColor: '#2dd4bf', statuses: ['Completed'] }
      ].map(st => ({
        ...st,
        count: scoped.filter(s => st.statuses.includes(s.status)).length
      }));

      // Document Completeness Matrix — Crisp Solid Semantic Colors
      const docBase = activeList.length ? activeList : scoped;
      const pctOf = (fn) => docBase.length ? Math.round((docBase.filter(s => fn(readinessMap.get(s.id))).length / docBase.length) * 100) : 0;
      const docBarColor = (pct) => pct >= 80
        ? 'var(--db-ok)'
        : pct >= 40
          ? 'var(--db-warn)'
          : 'var(--db-danger)';
      const docStats = [
        { label: 'Hợp đồng (SC)',   pct: pctOf(r => r?.hasContract) },
        { label: 'Invoice',         pct: pctOf(r => r?.hasInvoice) },
        { label: 'Packing List',    pct: pctOf(r => r?.hasPacking) },
        { label: 'B/L & Tờ khai',   pct: pctOf(r => r?.hasBL && r?.hasCustoms) }
      ].map(d => ({ ...d, grad: docBarColor(d.pct) }));

      // Radar Hub Data (Alerts + ETA + Top Partners)
      const alertCounts = {
        all: notifications.length,
        eta: notifications.filter(n => n.category === 'eta').length,
        docs: notifications.filter(n => n.category === 'docs').length,
        customs: notifications.filter(n => n.category === 'customs').length
      };
      const shownAlerts = notifications
        .filter(n => state.alertCat === 'all' || n.category === state.alertCat)
        .slice(0, 6);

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

      const partnerBarColors = [
        'var(--db-accent)',
        'var(--db-ok)',
        '#475569',
        '#64748b',
        '#94a3b8'
      ];

      container.innerHTML = `
        <div class="dash-root">
          <!-- BAND 1: CLEAN MODERN COMMAND HEADER -->
          <header class="db-hero">
            <div class="db-hero-top">
              <div class="db-hero-left">
                <div class="db-hero-title-row">
                  <h1 class="db-hero-title">Tổng quan Xuất Nhập Khẩu</h1>
                  ${firstUrgent ? `
                    <button type="button" class="db-urgent-beacon ${firstUrgentEta.cls === 'sev-danger' ? 'is-critical' : ''}" data-open-shipment="${esc(firstUrgent.id)}">
                      <i data-lucide="alert-circle" style="width:13px;height:13px;"></i>
                      <span>${esc(firstUrgent.shipmentCode)} • ${esc(firstUrgentEta.text)}</span>
                    </button>
                  ` : ''}
                </div>
                <p class="db-hero-sub">
                  <span class="db-live-dot" aria-hidden="true"></span>
                  <span>Xin chào <strong>${esc(displayName)}</strong> • ${esc(todayVi)}</span>
                </p>
              </div>

              <div class="db-hero-controls">
                <div class="db-hero-actions">
                  <button type="button" class="db-cta is-import" id="dash-btn-new-imp">
                    <i data-lucide="arrow-down-left"></i>
                    <span>Tạo lô nhập</span>
                  </button>
                  <button type="button" class="db-cta is-export" id="dash-btn-new-exp">
                    <i data-lucide="arrow-up-right"></i>
                    <span>Tạo lô xuất</span>
                  </button>
                  <button type="button" class="db-cta" id="dash-btn-docs">
                    <i data-lucide="folder-check"></i>
                    <span>Kho chứng từ</span>
                  </button>
                  <button type="button" class="db-cta" id="dash-btn-excel" title="Xuất nhanh báo cáo tổng quan ra Excel">
                    <i data-lucide="file-spreadsheet"></i>
                    <span>Xuất Excel</span>
                  </button>
                  <button type="button" class="db-cta is-icon" id="dash-btn-refresh" title="Làm mới dữ liệu" aria-label="Làm mới dữ liệu Dashboard">
                    <i data-lucide="refresh-cw"></i>
                  </button>
                </div>
              </div>
            </div>

            <div class="db-hero-bottom">
              <div class="db-hero-filters">
                <div class="db-seg" role="group" aria-label="Lọc kỳ báo cáo">
                  <button type="button" class="db-seg-btn ${state.period === 'all' ? 'active' : ''}" data-period="all">Tất cả</button>
                  <button type="button" class="db-seg-btn ${state.period === 'year' ? 'active' : ''}" data-period="year">Năm nay</button>
                  <button type="button" class="db-seg-btn ${state.period === 'quarter' ? 'active' : ''}" data-period="quarter">Quý này</button>
                  <button type="button" class="db-seg-btn ${state.period === 'month' ? 'active' : ''}" data-period="month">Tháng này</button>
                </div>

                <div class="db-seg" role="group" aria-label="Lọc loại hình">
                  <button type="button" class="db-seg-btn ${state.typeFilter === 'all' ? 'active' : ''}" data-type="all">Cả hai</button>
                  <button type="button" class="db-seg-btn ${state.typeFilter === 'Import' ? 'active' : ''}" data-type="Import">Nhập khẩu</button>
                  <button type="button" class="db-seg-btn ${state.typeFilter === 'Export' ? 'active' : ''}" data-type="Export">Xuất khẩu</button>
                </div>
              </div>

              <div class="db-hero-pills">
                <button type="button" class="db-hero-pill" data-nav="shipments">
                  <i data-lucide="package"></i>
                  <span>Sản lượng:</span>
                  <strong data-count-val="${totalTons.toFixed(2)}" data-count-fmt="ton">${totalTons.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tấn</strong>
                </button>
                <button type="button" class="db-hero-pill" data-nav="products">
                  <i data-lucide="layers"></i>
                  <span>Mã sợi:</span>
                  <strong>${dash.totalProducts ?? 0}</strong>
                </button>
                <button type="button" class="db-hero-pill" data-nav="partners-suppliers">
                  <i data-lucide="building-2"></i>
                  <span>NCC:</span>
                  <strong>${dash.totalSuppliers ?? 0}</strong>
                </button>
                <button type="button" class="db-hero-pill" data-nav="partners-customers">
                  <i data-lucide="users"></i>
                  <span>Khách hàng:</span>
                  <strong>${dash.totalCustomers ?? 0}</strong>
                </button>
              </div>
            </div>
          </header>

          <!-- BAND 2: 4-CARD BENTO METRIC DECK (SUBTLE SPOTLIGHT + LIVE ECHARTS SPARKLINES) -->
          <section class="db-kpi-grid" aria-label="Chỉ số trọng tâm xuất nhập khẩu">
            <!-- Card 1: Ocean Blue — Nhập khẩu -->
            <article class="db-kpi-card theme-ocean" data-nav="shipments-import">
              <div class="db-kpi-head">
                <div class="db-kpi-id">
                  <span class="db-kpi-orb"><i data-lucide="ship"></i></span>
                  <div class="db-kpi-label-group">
                    <span class="db-kpi-label">Kim ngạch nhập khẩu</span>
                    <span class="db-kpi-sub">${impCount} lô nhập khẩu</span>
                  </div>
                </div>
                <span class="db-kpi-badge">${impShare}%</span>
              </div>
              <div class="db-kpi-body">
                <div class="db-kpi-val" data-count-val="${totalImportVal}" data-count-fmt="usd">${fmtMoney(totalImportVal)}</div>
                <div class="db-spark-box" id="dbSparkImport"></div>
              </div>
              <div class="db-kpi-foot">
                <div class="db-kpi-meta-row">
                  <span>Bình quân mỗi lô</span>
                  <strong>${fmtCompactMoney(impCount > 0 ? totalImportVal / impCount : 0)}</strong>
                </div>
              </div>
            </article>

            <!-- Card 2: Emerald — Xuất khẩu -->
            <article class="db-kpi-card theme-emerald" data-nav="shipments-export">
              <div class="db-kpi-head">
                <div class="db-kpi-id">
                  <span class="db-kpi-orb"><i data-lucide="globe"></i></span>
                  <div class="db-kpi-label-group">
                    <span class="db-kpi-label">Kim ngạch xuất khẩu</span>
                    <span class="db-kpi-sub">${expCount} lô xuất khẩu</span>
                  </div>
                </div>
                <span class="db-kpi-badge">${expShare}%</span>
              </div>
              <div class="db-kpi-body">
                <div class="db-kpi-val" data-count-val="${totalExportVal}" data-count-fmt="usd">${fmtMoney(totalExportVal)}</div>
                <div class="db-spark-box" id="dbSparkExport"></div>
              </div>
              <div class="db-kpi-foot">
                <div class="db-kpi-meta-row">
                  <span>Bình quân mỗi lô</span>
                  <strong>${fmtCompactMoney(expCount > 0 ? totalExportVal / expCount : 0)}</strong>
                </div>
              </div>
            </article>

            <!-- Card 3: Indigo — Cán cân & Sản lượng -->
            <article class="db-kpi-card theme-indigo" data-nav="reports-summary">
              <div class="db-kpi-head">
                <div class="db-kpi-id">
                  <span class="db-kpi-orb"><i data-lucide="scale"></i></span>
                  <div class="db-kpi-label-group">
                    <span class="db-kpi-label">Cán cân thương mại</span>
                    <span class="db-kpi-sub">${netBalance >= 0 ? 'Xuất siêu' : 'Nhập siêu'}</span>
                  </div>
                </div>
                <span class="db-kpi-badge">${totalTons.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tấn</span>
              </div>
              <div class="db-kpi-body">
                <div class="db-kpi-val ${netBalance >= 0 ? 'is-pos' : 'is-neg'}" data-count-val="${netBalance}" data-count-fmt="usd-signed">
                  ${netBalance >= 0 ? '+' : '-'}${fmtMoney(Math.abs(netBalance))}
                </div>
              </div>
              <div class="db-kpi-foot">
                <div class="db-kpi-meta-row">
                  <span>Nhập ${impShare}%</span>
                  <span>Xuất ${expShare}%</span>
                </div>
                <div class="db-dual-bar">
                  <div class="db-dual-seg" style="width:${impShare}%; background:var(--db-accent);"></div>
                  <div class="db-dual-seg" style="width:${expShare}%; background:var(--db-ok);"></div>
                </div>
              </div>
            </article>

            <!-- Card 4: Tiến độ & Thuế Hải quan -->
            <article class="db-kpi-card theme-amber" data-nav="customs-declarations">
              <div class="db-kpi-head">
                <div class="db-kpi-id">
                  <span class="db-kpi-orb"><i data-lucide="container"></i></span>
                  <div class="db-kpi-label-group">
                    <span class="db-kpi-label">Tiến độ &amp; Thuế HQ</span>
                    <span class="db-kpi-sub">${completedCount} chốt sổ • ${pendingCount} đang mở</span>
                  </div>
                </div>
                <span class="db-kpi-badge ${urgentEtaCount > 0 ? 'is-alert' : ''}">${urgentEtaCount > 0 ? `${urgentEtaCount} lịch gấp` : 'Đúng hạn'}</span>
              </div>
              <div class="db-kpi-body">
                <div class="db-kpi-val" data-count-val="${completedPct}" data-count-fmt="percent">${completedPct}%</div>
              </div>
              <div class="db-kpi-foot">
                <div class="db-kpi-meta-row">
                  <span>Thuế HQ ghi nhận</span>
                  <strong>${fmtMoney(totalTaxVnd, 'VND')}</strong>
                </div>
                <div class="db-bar-track">
                  <div class="db-bar-fill" style="width:${completedPct}%; background:var(--db-accent);"></div>
                </div>
              </div>
            </article>
          </section>

          <!-- BAND 3: ECHARTS 5.6 ANALYTICS + DOCUMENT COMPLETENESS GAUGE -->
          <section class="db-grid-analytics">
            <div class="db-panel">
              <div class="db-panel-head">
                <div class="db-panel-title-wrap">
                  <span class="db-panel-icon ic-blue"><i data-lucide="bar-chart-3"></i></span>
                  <div class="db-panel-heading">
                    <h2 class="db-panel-title">Biểu đồ kim ngạch Nhập – Xuất năm ${nowYear}</h2>
                    <span class="db-panel-sub">Đối chiếu giá trị Nhập khẩu, Xuất khẩu và sản lượng theo từng tháng</span>
                  </div>
                </div>
                <div class="db-seg" role="group" aria-label="Chế độ biểu đồ">
                  <button type="button" class="db-seg-btn ${state.chartMode === 'flow' ? 'active' : ''}" data-chart="flow">Xu hướng</button>
                  <button type="button" class="db-seg-btn ${state.chartMode === 'compare' ? 'active' : ''}" data-chart="compare">So sánh cột</button>
                  <button type="button" class="db-seg-btn ${state.chartMode === 'net' ? 'active' : ''}" data-chart="net">Cán cân &amp; Tấn</button>
                </div>
              </div>
              <div class="db-panel-body">
                <div class="db-chart-highlights">
                  <div class="db-legend-row">
                    <span class="db-legend-chip"><span class="db-dot" style="background:var(--db-accent);"></span>Nhập khẩu: <strong>${fmtCompactMoney(totalImportVal)}</strong></span>
                    <span class="db-legend-chip"><span class="db-dot" style="background:var(--db-ok);"></span>Xuất khẩu: <strong>${fmtCompactMoney(totalExportVal)}</strong></span>
                  </div>
                  <div class="db-insight-chips">
                    <span class="db-insight-chip">Cao điểm: <strong>${peakMonth ? `Tháng ${peakMonth}` : '—'}</strong></span>
                    <span class="db-insight-chip">TB / lô: <strong>${fmtCompactMoney(avgPerShipment)}</strong></span>
                  </div>
                </div>
                <div class="db-echart-main" id="dbMainChart"></div>
              </div>
            </div>

            <div class="db-panel">
              <div class="db-panel-head">
                <div class="db-panel-title-wrap">
                  <span class="db-panel-icon ic-emerald"><i data-lucide="shield-check"></i></span>
                  <div class="db-panel-heading">
                    <h2 class="db-panel-title">Hoàn thiện bộ chứng từ</h2>
                    <span class="db-panel-sub">${lockReadyCount}/${activeList.length} lô đang mở đủ 5 chứng từ chốt sổ</span>
                  </div>
                </div>
                <button type="button" class="db-link-btn" id="dash-btn-all-notifs">
                  <span>${notifications.length} nhắc việc</span>
                </button>
              </div>
              <div class="db-panel-body">
                <div class="db-gauge-wrap">
                  <div class="db-gauge-canvas" id="dbHealthGauge"></div>
                  <div class="db-doc-matrix">
                    ${docStats.map(ds => `
                      <div class="db-doc-card">
                        <div class="db-doc-top">
                          <span>${esc(ds.label)}</span>
                          <span class="db-doc-pct">${ds.pct}%</span>
                        </div>
                        <div class="db-bar-track">
                          <div class="db-bar-fill" style="width:${ds.pct}%; background:${ds.grad};"></div>
                        </div>
                      </div>
                    `).join('')}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- BAND 4: 3-COLUMN INTELLIGENCE BENTO -->
          <section class="db-grid-ops">
            <!-- 4A: ECharts Gradient Lifecycle Pipeline -->
            <div class="db-panel">
              <div class="db-panel-head">
                <div class="db-panel-title-wrap">
                  <span class="db-panel-icon ic-indigo"><i data-lucide="git-branch"></i></span>
                  <div class="db-panel-heading">
                    <h2 class="db-panel-title">Tiến độ lô hàng</h2>
                    <span class="db-panel-sub">Phân bổ ${scoped.length} lô theo 6 giai đoạn</span>
                  </div>
                </div>
                <button type="button" class="db-link-btn" id="dash-btn-all-shipments">Tất cả lô</button>
              </div>
              <div class="db-panel-body">
                <div class="db-echart-pipe" id="dbPipelineChart"></div>
              </div>
            </div>

            <!-- 4B: VNACCS Customs Ring & Tax Banner -->
            <div class="db-panel">
              <div class="db-panel-head">
                <div class="db-panel-title-wrap">
                  <span class="db-panel-icon ic-amber"><i data-lucide="file-check-2"></i></span>
                  <div class="db-panel-heading">
                    <h2 class="db-panel-title">Phân luồng tờ khai HQ</h2>
                    <span class="db-panel-sub">${totalCd} tờ khai hải quan liên kết</span>
                  </div>
                </div>
                <button type="button" class="db-link-btn" id="dash-btn-customs">Mở TKHQ</button>
              </div>
              <div class="db-panel-body">
                <div class="db-donut-grid">
                  <div class="db-donut-box">
                    <div id="dbCustomsDonut" class="db-donut-canvas"></div>
                    <div class="db-donut-center">
                      <span class="db-donut-num" id="dbDonutCenterNum">${totalCd}</span>
                      <span class="db-donut-lbl" id="dbDonutCenterLbl">Tờ khai</span>
                    </div>
                  </div>
                  <div class="db-donut-legend">
                    ${cdSegs.map(seg => `
                      <button type="button" class="db-donut-leg-item" data-donut-label="${esc(seg.label)}" data-donut-count="${seg.count}" data-nav="customs-declarations">
                        <span class="db-donut-leg-name"><span class="db-dot" style="background:${seg.color};"></span>${esc(seg.label)}</span>
                        <strong>${seg.count}</strong>
                      </button>
                    `).join('')}
                  </div>
                </div>
                <div class="db-tax-banner">
                  <span>Tổng thuế Hải quan ghi nhận</span>
                  <strong>${fmtMoney(totalTaxVnd, 'VND')}</strong>
                </div>
              </div>
            </div>

            <!-- 4C: 3-Tab Partners / ETA / Alerts Hub -->
            <div class="db-panel">
              <div class="db-panel-head">
                <div class="db-panel-title-wrap">
                  <span class="db-panel-icon ic-blue"><i data-lucide="building-2"></i></span>
                  <div class="db-panel-heading">
                    <h2 class="db-panel-title">Đối tác &amp; Lịch tàu</h2>
                    <span class="db-panel-sub">${state.radarTab === 'alerts' ? 'Nhắc việc nghiệp vụ tự động' : state.radarTab === 'eta' ? 'Lịch tàu sắp cập cảng dỡ' : 'Xếp hạng đối tác theo kim ngạch'}</span>
                  </div>
                </div>
                <div class="db-seg" role="group" aria-label="Chuyển danh sách theo dõi">
                  <button type="button" class="db-seg-btn ${state.radarTab === 'partners' ? 'active' : ''}" data-radar="partners">Đối tác</button>
                  <button type="button" class="db-seg-btn ${state.radarTab === 'eta' ? 'active' : ''}" data-radar="eta">ETA (${upcomingEtaList.length})</button>
                  <button type="button" class="db-seg-btn ${state.radarTab === 'alerts' ? 'active' : ''}" data-radar="alerts">Nhắc việc (${alertCounts.all})</button>
                </div>
              </div>
              <div class="db-panel-body">
                ${state.radarTab === 'alerts' ? `
                  <div class="db-subtabs">
                    <button type="button" class="db-subtab ${state.alertCat === 'all' ? 'active' : ''}" data-alert-cat="all">Tất cả (${alertCounts.all})</button>
                    <button type="button" class="db-subtab ${state.alertCat === 'eta' ? 'active' : ''}" data-alert-cat="eta">ETA (${alertCounts.eta})</button>
                    <button type="button" class="db-subtab ${state.alertCat === 'docs' ? 'active' : ''}" data-alert-cat="docs">Chứng từ (${alertCounts.docs})</button>
                    <button type="button" class="db-subtab ${state.alertCat === 'customs' ? 'active' : ''}" data-alert-cat="customs">Hải quan (${alertCounts.customs})</button>
                  </div>
                  ${shownAlerts.length === 0 ? `
                    <div class="db-empty-state">
                      <span class="db-empty-icon"><i data-lucide="check-circle-2"></i></span>
                      <strong>Mọi hồ sơ đang an toàn</strong>
                      <span>Không có cảnh báo tồn đọng trong nhóm này.</span>
                    </div>
                  ` : `
                    <div class="db-feed-list">
                      ${shownAlerts.map(a => {
                        const ic = a.severity === 'danger' ? 'alert-triangle' : a.severity === 'warning' ? 'clock' : 'file-text';
                        return `
                          <button type="button" class="db-feed-row sev-${esc(a.severity)}" data-open-shipment="${esc(a.shipmentId || '')}">
                            <div class="db-feed-left">
                              <span class="db-feed-icon sev-${esc(a.severity)}"><i data-lucide="${ic}"></i></span>
                              <div class="db-feed-text">
                                <span class="db-feed-title" title="${esc(a.title)}">${esc(a.title)}</span>
                                <span class="db-feed-desc" title="${esc(a.desc)}">${esc(a.desc)}</span>
                              </div>
                            </div>
                            <span class="db-sev-pill sev-${esc(a.severity)}">${esc(a.severityLabel)}</span>
                          </button>
                        `;
                      }).join('')}
                    </div>
                  `}
                ` : state.radarTab === 'eta' ? (
                  upcomingEtaList.length === 0 ? `
                    <div class="db-empty-state">
                      <span class="db-empty-icon"><i data-lucide="anchor"></i></span>
                      <strong>Lịch tàu thông thoáng</strong>
                      <span>Hiện không có lô hàng đang chạy lịch ETA.</span>
                    </div>
                  ` : `
                    <div class="db-feed-list">
                      ${upcomingEtaList.map(s => {
                        const etaInfo = getEtaBadgeInfo(s);
                        const partner = s.type === 'Export' ? (s.customerName || '—') : (s.supplierName || '—');
                        return `
                          <button type="button" class="db-feed-row ${esc(etaInfo.cls || 'sev-info')}" data-open-shipment="${esc(s.id)}">
                            <div class="db-feed-left">
                              <span class="db-feed-icon ${esc(etaInfo.cls || 'sev-info')}"><i data-lucide="ship"></i></span>
                              <div class="db-feed-text">
                                <span class="db-feed-title">${esc(s.shipmentCode)} (${s.type === 'Export' ? 'Xuất' : 'Nhập'})</span>
                                <span class="db-feed-desc" title="${esc(partner)}">${esc(partner)}</span>
                              </div>
                            </div>
                            <span class="db-sev-pill ${esc(etaInfo.cls || 'sev-ok')}">${esc(etaInfo.text)}</span>
                          </button>
                        `;
                      }).join('')}
                    </div>
                  `
                ) : (
                  topPartners.length === 0 ? `
                    <div class="db-empty-state">
                      <span class="db-empty-icon"><i data-lucide="building-2"></i></span>
                      <strong>Chưa có giao dịch đối tác</strong>
                      <span>Tạo lô hàng đầu tiên để xem xếp hạng kim ngạch.</span>
                    </div>
                  ` : `
                    <div class="db-feed-list">
                      ${topPartners.map((p, idx) => {
                        const pct = Math.max(8, Math.round((p.value / maxPartnerVal) * 100));
                        const barColor = partnerBarColors[idx % partnerBarColors.length];
                        return `
                          <button type="button" class="db-partner-row" data-nav="${p.type === 'Export' ? 'partners-customers' : 'partners-suppliers'}">
                            <div class="db-partner-top">
                              <span class="db-partner-name" title="${esc(p.name)}">${esc(p.name)}</span>
                              <span class="db-partner-val">${fmtMoney(p.value)}</span>
                            </div>
                            <div class="db-partner-bar-row">
                              <div class="db-bar-track" style="flex:1;">
                                <div class="db-bar-fill" style="width:${pct}%; background:${barColor};"></div>
                              </div>
                              <span class="db-partner-cnt">${p.count} lô • ${p.type === 'Export' ? 'KH' : 'NCC'}</span>
                            </div>
                          </button>
                        `;
                      }).join('')}
                    </div>
                  `
                )}
              </div>
            </div>
          </section>

          <!-- BAND 5: RECENT SHIPMENTS INTERACTIVE TABLE -->
          <section class="db-panel">
            <div class="db-panel-head">
              <div class="db-panel-title-wrap">
                <span class="db-panel-icon ic-blue"><i data-lucide="layers"></i></span>
                <div class="db-panel-heading">
                  <h2 class="db-panel-title">Sổ theo dõi lô hàng gần đây</h2>
                  <span class="db-panel-sub">Hiển thị ${recentFiltered.length} lô phù hợp • Nhấn mã lô để mở chi tiết hồ sơ</span>
                </div>
              </div>
              <div class="db-table-tools">
                <div class="db-seg" role="group" aria-label="Lọc danh sách lô hàng gần đây">
                  <button type="button" class="db-seg-btn ${state.recentFilter === 'all' ? 'active' : ''}" data-recent="all">Tất cả</button>
                  <button type="button" class="db-seg-btn ${state.recentFilter === 'Import' ? 'active' : ''}" data-recent="Import">Nhập khẩu</button>
                  <button type="button" class="db-seg-btn ${state.recentFilter === 'Export' ? 'active' : ''}" data-recent="Export">Xuất khẩu</button>
                  <button type="button" class="db-seg-btn ${state.recentFilter === 'urgent' ? 'active' : ''}" data-recent="urgent">Cần xử lý</button>
                </div>
                <div class="db-search-box">
                  <i data-lucide="search"></i>
                  <input type="text" id="dashRecentSearch" class="db-search-input" value="${esc(state.recentSearch)}" placeholder="Tìm mã lô, đối tác, B/L…" aria-label="Tìm lô hàng gần đây">
                </div>
              </div>
            </div>
            <div class="db-table-wrap">
              <table class="db-table">
                <thead>
                  <tr>
                    <th>Mã lô hàng</th>
                    <th>Loại hình</th>
                    <th>Đối tác giao dịch</th>
                    <th>Lịch tàu ETA</th>
                    <th>Bộ 5 chứng từ</th>
                    <th>Trạng thái</th>
                    <th style="text-align:right;">Tổng giá trị</th>
                    <th style="text-align:center;">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${recentFiltered.length === 0 ? `
                    <tr>
                      <td colspan="8" style="padding:32px; text-align:center; color:var(--db-ink-muted);">
                        Không tìm thấy lô hàng nào khớp với điều kiện lọc hiện tại.
                      </td>
                    </tr>
                  ` : recentFiltered.map(s => {
                    const stMeta = STATUS_META[s.status] || { label: s.status || 'Bản nháp', color: '#94a3b8' };
                    const etaMeta = getEtaBadgeInfo(s);
                    const ready = readinessMap.get(s.id) || { score: 0, total: 5, checks: [false, false, false, false, false] };
                    const partner = s.type === 'Export' ? (s.customerName || s.partnerName || '—') : (s.supplierName || s.partnerName || '—');
                    const checks = ready.checks || [false, false, false, false, false];
                    return `
                      <tr>
                        <td><button type="button" class="db-code-chip" data-open-shipment="${esc(s.id)}">${esc(s.shipmentCode)}</button></td>
                        <td><span class="db-type-badge ${s.type === 'Export' ? 'is-export' : 'is-import'}">${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'}</span></td>
                        <td class="db-partner-cell" title="${esc(partner)}">${esc(partner)}</td>
                        <td>
                          ${etaMeta.cls
                            ? `<span class="db-sev-pill ${esc(etaMeta.cls)}">${esc(etaMeta.text)}</span>`
                            : `<span class="db-eta-plain">${esc(etaMeta.text)}</span>`}
                        </td>
                        <td>
                          <div class="db-doc-pills" title="Hoàn tất ${ready.score}/5 bộ chứng từ & tệp đính kèm">
                            ${checks.map((ok, i) => `<span class="db-doc-dot ${ok ? 'is-ok' : ''}" title="${docTitles[i]}: ${ok ? 'Đã đủ' : 'Còn thiếu'}"></span>`).join('')}
                            <span class="db-doc-score">${ready.score}/5</span>
                          </div>
                        </td>
                        <td>
                          <span class="db-status-chip">
                            <span class="db-dot" style="background:${stMeta.color};"></span>
                            ${esc(stMeta.label)}
                          </span>
                        </td>
                        <td class="db-money">${fmtMoney(s.totalValue, s.currency)}</td>
                        <td style="text-align:center;">
                          <div class="db-row-acts">
                            <button type="button" class="db-act-btn is-primary" data-open-shipment="${esc(s.id)}">Hồ sơ</button>
                            <button type="button" class="db-act-btn" data-clone-shipment="${esc(s.id)}">Nhân bản</button>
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

      window.lucide?.createIcons({ attrs: { 'stroke-width': 1.9 } });

      // Donut hover legend sync
      const centerNum = document.getElementById('dbDonutCenterNum');
      const centerLbl = document.getElementById('dbDonutCenterLbl');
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

      // Bind filter & tab controls
      container.querySelectorAll('[data-period]').forEach(btn => {
        btn.addEventListener('click', () => { state.period = btn.getAttribute('data-period'); render(false); });
      });
      container.querySelectorAll('[data-type]').forEach(btn => {
        btn.addEventListener('click', () => { state.typeFilter = btn.getAttribute('data-type'); render(false); });
      });
      container.querySelectorAll('[data-chart]').forEach(btn => {
        btn.addEventListener('click', () => { state.chartMode = btn.getAttribute('data-chart'); render(false); });
      });
      container.querySelectorAll('[data-radar]').forEach(btn => {
        btn.addEventListener('click', () => { state.radarTab = btn.getAttribute('data-radar'); render(false); });
      });
      container.querySelectorAll('[data-alert-cat]').forEach(btn => {
        btn.addEventListener('click', () => { state.alertCat = btn.getAttribute('data-alert-cat'); render(false); });
      });
      container.querySelectorAll('[data-recent]').forEach(btn => {
        btn.addEventListener('click', () => { state.recentFilter = btn.getAttribute('data-recent'); render(false); });
      });

      const recentSearchEl = container.querySelector('#dashRecentSearch');
      let searchDebounceTimer = null;
      recentSearchEl?.addEventListener('input', (e) => {
        state.recentSearch = e.target.value;
        const pos = e.target.selectionStart;
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => {
          render(false);
          const nextInp = container.querySelector('#dashRecentSearch');
          if (nextInp) {
            nextInp.focus();
            nextInp.setSelectionRange(pos, pos);
          }
        }, 180);
      });

      // Bind primary actions
      container.querySelector('#dash-btn-new-imp')?.addEventListener('click', () => openNewTypedShipment('Import'));
      container.querySelector('#dash-btn-new-exp')?.addEventListener('click', () => openNewTypedShipment('Export'));
      container.querySelector('#dash-btn-docs')?.addEventListener('click', () => window.appNavigateTo?.('documents'));
      container.querySelector('#dash-btn-all-notifs')?.addEventListener('click', () => window.appNavigateTo?.('system-notifications'));
      container.querySelector('#dash-btn-all-shipments')?.addEventListener('click', () => window.appNavigateTo?.('shipments'));
      container.querySelector('#dash-btn-customs')?.addEventListener('click', () => window.appNavigateTo?.('customs-declarations'));
      container.querySelector('#dash-btn-excel')?.addEventListener('click', () => exportDashboardExcel(scoped, {
        totalTradeVal, totalImportVal, totalExportVal, impCount, expCount, netBalance, totalQtyKg, totalTaxVnd, lockReadyPct
      }));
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

      // Mount ECharts 5.6 Suite + GSAP 3 Choreography & Spotlight Motion
      const dashRootEl = container.querySelector('.dash-root');
      const stopCharts = mountAuroraDashboardCharts({
        series: monthlySeries,
        mode: state.chartMode,
        healthScore: lockReadyPct,
        stages,
        cdSegs,
        totalCd,
        animate,
        onNavigate: (tab) => window.appNavigateTo?.(tab)
      });
      const stopMotion = mountDashboardMotion(dashRootEl, animate);

      renderCleanup = () => {
        clearTimeout(searchDebounceTimer);
        stopMotion();
        stopCharts();
      };
      activeDashCleanup = renderCleanup;
    };

    window.registerRouteCleanup?.(() => {
      if (typeof activeDashCleanup === 'function') {
        activeDashCleanup();
        activeDashCleanup = null;
      }
    });

    render(true);
  } catch (err) {
    container.innerHTML = `
      <div class="dash-root">
        <div class="db-panel db-error-card">
          <h2 class="db-panel-title" style="font-size:18px;">Không thể tải dữ liệu Dashboard</h2>
          <p class="db-panel-sub">${esc(err?.message || 'Kết nối đến máy chủ API bị gián đoạn. Kiểm tra máy chủ và thử tải lại.')}</p>
          <button type="button" class="db-act-btn is-primary" style="height:36px; padding:0 18px;" id="dash-retry-btn">Thử tải lại</button>
        </div>
      </div>
    `;
    container.querySelector('#dash-retry-btn')?.addEventListener('click', () => renderDashboard(container));
  }
}

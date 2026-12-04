/**
 * IMEX N — Phân tích Biểu Đồ Trực Quan Apache ECharts 5 cho Báo Cáo (reportsAnalytics.js)
 * Hỗ trợ đầy đủ Light / Dark Mode động, thu hồi instance sạch tránh rò rỉ bộ nhớ.
 */
import { openModal, closeModal } from '../../core/api.js';
import { fmtQty, fmtUsd, fmtVnd } from '../shared/tradeDataStore.js';

const activeChartInstances = new Set();

export function disposeReportCharts() {
  activeChartInstances.forEach(inst => {
    try { inst.dispose(); } catch {}
  });
  activeChartInstances.clear();
}

function getThemePalette() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  return {
    isDark,
    text: isDark ? '#cbd5e1' : '#475569',
    textStrong: isDark ? '#f8fafc' : '#0f172a',
    gridLine: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.07)',
    tooltipBg: isDark ? '#1e293b' : '#ffffff',
    tooltipBorder: isDark ? '#334155' : '#e2e8f0',
    primary: isDark ? '#60a5fa' : '#1d4ed8',
    emerald: isDark ? '#34d399' : '#047857',
    amber: isDark ? '#fbbf24' : '#d97706',
    rose: isDark ? '#f87171' : '#dc2626',
    purple: isDark ? '#a78bfa' : '#7c3aed'
  };
}

function buildMonthlySeries(shipments) {
  const map = new Map();
  shipments.forEach(s => {
    const ym = s.date ? s.date.slice(0, 7) : 'Khác';
    if (!map.has(ym)) {
      map.set(ym, { ym, impUsd: 0, expUsd: 0, totalUsd: 0, totalVnd: 0, totalQty: 0, totalTax: 0, count: 0 });
    }
    const bucket = map.get(ym);
    bucket.count++;
    bucket.totalQty += Number(s.totalQuantity || 0);
    bucket.totalUsd += Number(s.totalUsd || 0);
    bucket.totalVnd += Number(s.totalVnd || 0);
    bucket.totalTax += Number(s.customsTaxVnd || 0);
    if (s.type === 'Export') bucket.expUsd += Number(s.totalUsd || 0);
    else bucket.impUsd += Number(s.totalUsd || 0);
  });
  return Array.from(map.values()).sort((a, b) => a.ym.localeCompare(b.ym));
}

function mountChart(el, option) {
  if (!el || !window.echarts) return null;
  const existing = window.echarts.getInstanceByDom(el);
  if (existing) {
    activeChartInstances.delete(existing);
    existing.dispose();
  }
  const inst = window.echarts.init(el);
  inst.setOption(option);
  activeChartInstances.add(inst);
  return inst;
}

/**
 * Render cặp biểu đồ thu gọn ngay trong trang Báo cáo (khi người dùng bật "Biểu đồ")
 */
export function renderInlineReportCharts({ monthlyEl, rankingEl, shipments, partnerGroups, productGroups, mode = 'partner' }) {
  if (!window.echarts) return;
  const pal = getThemePalette();

  // Chart 1: Monthly Trend (USD Bar + KG Line)
  const monthly = buildMonthlySeries(shipments);
  const labels = monthly.map(m => m.ym === 'Khác' ? 'Khác' : `${m.ym.slice(5)}/${m.ym.slice(0, 4)}`);

  mountChart(monthlyEl, {
    tooltip: {
      trigger: 'axis',
      backgroundColor: pal.tooltipBg,
      borderColor: pal.tooltipBorder,
      textStyle: { color: pal.textStrong, fontSize: 12 }
    },
    legend: {
      top: 0,
      right: 4,
      textStyle: { color: pal.text, fontSize: 11 }
    },
    grid: { left: 56, right: 56, top: 32, bottom: 26 },
    xAxis: {
      type: 'category',
      data: labels.length ? labels : ['Chưa có dữ liệu'],
      axisLabel: { color: pal.text, fontSize: 11 },
      axisLine: { lineStyle: { color: pal.gridLine } }
    },
    yAxis: [
      {
        type: 'value',
        name: 'USD',
        nameTextStyle: { color: pal.text, fontSize: 10 },
        axisLabel: { color: pal.text, fontSize: 10.5, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v },
        splitLine: { lineStyle: { color: pal.gridLine } }
      },
      {
        type: 'value',
        name: 'KG',
        nameTextStyle: { color: pal.text, fontSize: 10 },
        axisLabel: { color: pal.text, fontSize: 10.5, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(0)}T` : v },
        splitLine: { show: false }
      }
    ],
    series: [
      {
        name: 'Kim ngạch (USD)',
        type: 'bar',
        barMaxWidth: 32,
        itemStyle: { color: pal.primary, borderRadius: [5, 5, 0, 0] },
        data: monthly.map(m => Number(m.totalUsd.toFixed(2)))
      },
      {
        name: 'Sản lượng (kg)',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        symbolSize: 7,
        lineStyle: { width: 2.5, color: pal.emerald },
        itemStyle: { color: pal.emerald },
        data: monthly.map(m => Math.round(m.totalQty))
      }
    ]
  });

  // Chart 2: Top 6 Partners or Top 6 Yarn Products Horizontal Bar
  const sourceList = mode === 'product'
    ? productGroups.slice(0, 6).map(g => ({ name: g.sku, val: Math.round(g.totalQty), sub: `${fmtQty(g.totalQty)} kg` }))
    : partnerGroups.slice(0, 6).map(g => ({ name: g.partnerName, val: Number(g.totalUsd.toFixed(2)) || Math.round(g.totalQty), sub: g.totalUsd > 0 ? `$${fmtUsd(g.totalUsd)}` : `${fmtQty(g.totalQty)} kg` }));

  const rev = [...sourceList].reverse();
  mountChart(rankingEl, {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: pal.tooltipBg,
      borderColor: pal.tooltipBorder,
      textStyle: { color: pal.textStrong, fontSize: 12 }
    },
    grid: { left: 125, right: 24, top: 12, bottom: 24 },
    xAxis: {
      type: 'value',
      axisLabel: { color: pal.text, fontSize: 10.5, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v },
      splitLine: { lineStyle: { color: pal.gridLine } }
    },
    yAxis: {
      type: 'category',
      data: rev.map(x => x.name.length > 20 ? `${x.name.slice(0, 19)}…` : x.name),
      axisLabel: { color: pal.text, fontSize: 11 },
      axisLine: { lineStyle: { color: pal.gridLine } }
    },
    series: [
      {
        name: mode === 'product' ? 'Sản lượng (kg)' : 'Giá trị / SL',
        type: 'bar',
        barMaxWidth: 20,
        itemStyle: { color: mode === 'product' ? pal.purple : pal.emerald, borderRadius: [0, 5, 5, 0] },
        data: rev.map(x => x.val)
      }
    ]
  });
}

/**
 * Ngăn kéo Phân tích Điều hành Chuyên sâu (860px) — ECharts 5
 */
export function openReportAnalyticsDrawer({ title, shipments, partnerGroups, productGroups }) {
  const sumQty = shipments.reduce((s, x) => s + x.totalQuantity, 0);
  const sumUsd = shipments.reduce((s, x) => s + x.totalUsd, 0);
  const sumVnd = shipments.reduce((s, x) => s + x.totalVnd, 0);
  const sumTax = shipments.reduce((s, x) => s + x.customsTaxVnd, 0);

  const titleHtml = `
    <span class="ptn-drw-head">
      <span class="ptn-drw-badge">ANALYTICS</span>
      <span class="ptn-drw-title">Phân tích Trực quan — ${title}</span>
    </span>
  `;

  const bodyHtml = `
    <div class="rpt-drw-charts">
      <div class="rpt-drw-kpis">
        <div class="rpt-kpi-box">
          <span class="rpt-kpi-lbl">Tổng lô hàng</span>
          <span class="rpt-kpi-val">${shipments.length} lô</span>
        </div>
        <div class="rpt-kpi-box">
          <span class="rpt-kpi-lbl">Tổng sản lượng sợi</span>
          <span class="rpt-kpi-val">${fmtQty(sumQty)} kg</span>
        </div>
        <div class="rpt-kpi-box">
          <span class="rpt-kpi-lbl">Kim ngạch USD / VNĐ</span>
          <span class="rpt-kpi-val" style="color:var(--amis-green);">$${fmtUsd(sumUsd)}</span>
          ${sumVnd > 0 ? `<span style="font-size:11px; color:var(--brand-primary); font-family:var(--font-mono);">${fmtVnd(sumVnd)} ₫</span>` : ''}
        </div>
        <div class="rpt-kpi-box">
          <span class="rpt-kpi-lbl">Tổng thuế HQ phải nộp</span>
          <span class="rpt-kpi-val" style="color:var(--amis-orange);">${fmtVnd(sumTax)} ₫</span>
        </div>
      </div>

      <div class="rpt-chart-card">
        <div class="rpt-chart-head">
          <span class="rpt-chart-title">So sánh Kim ngạch Nhập khẩu vs Xuất khẩu &amp; Sản lượng theo tháng</span>
          <span class="rpt-chart-sub">Dữ liệu thực theo kỳ đang lọc</span>
        </div>
        <div class="rpt-chart-canvas" id="rptDrwChartFlow" style="height:250px;"></div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div class="rpt-chart-card">
          <div class="rpt-chart-head">
            <span class="rpt-chart-title">Phân bổ Phân luồng Hải quan (Xanh / Vàng / Đỏ)</span>
          </div>
          <div class="rpt-chart-canvas" id="rptDrwChartChannel" style="height:220px;"></div>
        </div>
        <div class="rpt-chart-card">
          <div class="rpt-chart-head">
            <span class="rpt-chart-title">Top 5 Mặt hàng sợi theo Sản lượng (kg)</span>
          </div>
          <div class="rpt-chart-canvas" id="rptDrwChartProducts" style="height:220px;"></div>
        </div>
      </div>
    </div>
  `;

  const footerHtml = `
    <div style="display:flex; justify-content:flex-end; width:100%;">
      <button type="button" class="uwx-btn uwx-btn-primary" id="rptDrwClose">Đóng phân tích</button>
    </div>
  `;

  openModal(titleHtml, bodyHtml, footerHtml, { variant: 'drawer', width: '860px' });
  document.getElementById('rptDrwClose')?.addEventListener('click', () => closeModal());

  if (!window.echarts) return;
  const pal = getThemePalette();
  const monthly = buildMonthlySeries(shipments);
  const labels = monthly.map(m => m.ym === 'Khác' ? 'Khác' : `${m.ym.slice(5)}/${m.ym.slice(0, 4)}`);

  mountChart(document.getElementById('rptDrwChartFlow'), {
    tooltip: { trigger: 'axis', backgroundColor: pal.tooltipBg, borderColor: pal.tooltipBorder, textStyle: { color: pal.textStrong, fontSize: 12 } },
    legend: { top: 0, right: 0, textStyle: { color: pal.text, fontSize: 11 } },
    grid: { left: 56, right: 56, top: 34, bottom: 26 },
    xAxis: { type: 'category', data: labels.length ? labels : ['—'], axisLabel: { color: pal.text, fontSize: 11 } },
    yAxis: [
      { type: 'value', name: 'USD', axisLabel: { color: pal.text, fontSize: 10.5 }, splitLine: { lineStyle: { color: pal.gridLine } } },
      { type: 'value', name: 'KG', axisLabel: { color: pal.text, fontSize: 10.5 }, splitLine: { show: false } }
    ],
    series: [
      { name: 'Nhập khẩu (USD)', type: 'bar', barMaxWidth: 26, itemStyle: { color: pal.primary, borderRadius: [4, 4, 0, 0] }, data: monthly.map(m => Number(m.impUsd.toFixed(2))) },
      { name: 'Xuất khẩu (USD)', type: 'bar', barMaxWidth: 26, itemStyle: { color: pal.emerald, borderRadius: [4, 4, 0, 0] }, data: monthly.map(m => Number(m.expUsd.toFixed(2))) },
      { name: 'Sản lượng (kg)', type: 'line', yAxisIndex: 1, smooth: true, lineStyle: { color: pal.amber, width: 2.5 }, itemStyle: { color: pal.amber }, data: monthly.map(m => Math.round(m.totalQty)) }
    ]
  });

  const chGreen = shipments.filter(s => s.customsChannel === 1).length;
  const chYellow = shipments.filter(s => s.customsChannel === 2).length;
  const chRed = shipments.filter(s => s.customsChannel === 3).length;
  const chNone = shipments.length - chGreen - chYellow - chRed;

  mountChart(document.getElementById('rptDrwChartChannel'), {
    tooltip: { trigger: 'item', backgroundColor: pal.tooltipBg, borderColor: pal.tooltipBorder, textStyle: { color: pal.textStrong, fontSize: 12 } },
    legend: { bottom: 0, textStyle: { color: pal.text, fontSize: 11 } },
    series: [{
      type: 'pie',
      radius: ['46%', '72%'],
      center: ['50%', '44%'],
      label: { show: false },
      data: [
        { value: chGreen, name: 'Luồng Xanh', itemStyle: { color: '#16a34a' } },
        { value: chYellow, name: 'Luồng Vàng', itemStyle: { color: '#d97706' } },
        { value: chRed, name: 'Luồng Đỏ', itemStyle: { color: '#dc2626' } },
        { value: chNone, name: 'Chưa khai / Khác', itemStyle: { color: '#94a3b8' } }
      ].filter(x => x.value > 0)
    }]
  });

  const top5 = [...productGroups.slice(0, 5)].reverse();
  mountChart(document.getElementById('rptDrwChartProducts'), {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: pal.tooltipBg, borderColor: pal.tooltipBorder, textStyle: { color: pal.textStrong, fontSize: 12 } },
    grid: { left: 110, right: 20, top: 10, bottom: 24 },
    xAxis: { type: 'value', axisLabel: { color: pal.text, fontSize: 10 }, splitLine: { lineStyle: { color: pal.gridLine } } },
    yAxis: { type: 'category', data: top5.map(x => x.sku.length > 16 ? `${x.sku.slice(0, 15)}…` : x.sku), axisLabel: { color: pal.text, fontSize: 10.5 } },
    series: [{ type: 'bar', barMaxWidth: 18, itemStyle: { color: pal.purple, borderRadius: [0, 4, 4, 0] }, data: top5.map(x => Math.round(x.totalQty)) }]
  });
}

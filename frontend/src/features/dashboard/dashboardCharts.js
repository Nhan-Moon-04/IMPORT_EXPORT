/**
 * IMEX N — Dashboard Apache ECharts 5.6 Visualization Engine (Precision Harbor Ledger)
 * Flat Enterprise ERP styling:
 *  - Import: Maritime Deep Blue (#16528e / #4fa3e3 dark)
 *  - Export: Port Teal (#0f766e / #2dd4bf dark) — immediate visual contrast
 *  - Crisp solid fills, tabular numerals, zero gimmicky ripples or glossy gradients
 */

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function fmtMoney(val) {
  const num = Number(val || 0);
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

export function mountAuroraDashboardCharts({
  series,
  mode,
  healthScore,
  stages,
  cdSegs,
  totalCd,
  animate,
  onNavigate
}) {
  const echarts = window.echarts;
  if (!echarts) return () => {};

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const shouldAnimate = animate && !reducedMotion;

  const mainEl = document.getElementById('dbMainChart');
  const sparkImpEl = document.getElementById('dbSparkImport');
  const sparkExpEl = document.getElementById('dbSparkExport');
  const gaugeEl = document.getElementById('dbHealthGauge');
  const pipeEl = document.getElementById('dbPipelineChart');
  const donutEl = document.getElementById('dbCustomsDonut');

  const charts = [];
  const initChart = (el) => {
    if (!el) return null;
    const c = echarts.init(el, null, { renderer: 'canvas' });
    charts.push(c);
    return c;
  };

  const mainChart = initChart(mainEl);
  const sparkImpChart = initChart(sparkImpEl);
  const sparkExpChart = initChart(sparkExpEl);
  const gaugeChart = initChart(gaugeEl);
  const pipeChart = initChart(pipeEl);
  const donutChart = initChart(donutEl);

  const months = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'];
  const impVals = series.map(s => Number(s.imp || 0));
  const expVals = series.map(s => Number(s.exp || 0));
  const totVals = series.map(s => Number((s.imp || 0) + (s.exp || 0)));
  const netVals = series.map(s => Number((s.exp || 0) - (s.imp || 0)));
  const tonVals = series.map(s => Number(((s.qtyKg || 0) / 1000).toFixed(2)));

  const applyAll = () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const axisLabelColor = isDark ? '#94a3b8' : '#64748b';
    const splitLineColor = isDark ? 'rgba(148, 163, 184, 0.12)' : '#e6ecf3';
    const axisLineColor = isDark ? '#2e3f5b' : '#cbd5e1';
    const tooltipBg = isDark ? '#0f172a' : '#0f1c2e';
    const surfaceBg = isDark ? '#111a2b' : '#ffffff';

    const impColor = isDark ? '#4fa3e3' : '#16528e';
    const expColor = isDark ? '#2dd4bf' : '#0f766e';
    const trendColor = isDark ? '#cbd5e1' : '#475569';
    const negColor = isDark ? '#fb7185' : '#be123c';

    // -----------------------------------------------------------------------
    // 1. MAIN TRADE ANALYTICS CHART
    // -----------------------------------------------------------------------
    if (mainChart) {
      let chartSeries = [];
      let yAxes = [
        {
          type: 'value',
          splitNumber: 4,
          splitLine: { lineStyle: { color: splitLineColor, type: 'dashed' } },
          axisLabel: {
            color: axisLabelColor,
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: v => fmtCompactMoney(v)
          }
        }
      ];

      if (mode === 'flow') {
        chartSeries = [
          {
            name: 'Tổng kim ngạch',
            type: 'line',
            smooth: false,
            showSymbol: true,
            symbol: 'circle',
            symbolSize: (val) => (val > 0 ? 5 : 0),
            z: 3,
            lineStyle: { width: 1.75, color: trendColor, type: 'dashed' },
            itemStyle: { color: trendColor, borderColor: surfaceBg, borderWidth: 1.5 },
            areaStyle: { color: isDark ? 'rgba(203, 213, 225, 0.04)' : 'rgba(21, 77, 134, 0.04)' },
            data: totVals
          },
          {
            name: 'Nhập khẩu',
            type: 'bar',
            barMaxWidth: 18,
            barMinHeight: 3,
            barGap: '18%',
            z: 2,
            itemStyle: { borderRadius: [3, 3, 0, 0], color: impColor },
            emphasis: { focus: 'series' },
            data: impVals.map(v => (v > 0 ? v : null))
          },
          {
            name: 'Xuất khẩu',
            type: 'bar',
            barMaxWidth: 18,
            barMinHeight: 3,
            z: 2,
            itemStyle: { borderRadius: [3, 3, 0, 0], color: expColor },
            emphasis: { focus: 'series' },
            data: expVals.map(v => (v > 0 ? v : null))
          }
        ];
      } else if (mode === 'compare') {
        chartSeries = [
          {
            name: 'Nhập khẩu',
            type: 'bar',
            barMaxWidth: 20,
            barMinHeight: 3,
            barGap: '20%',
            label: {
              show: true,
              position: 'top',
              color: impColor,
              fontSize: 10.5,
              fontFamily: 'JetBrains Mono, monospace',
              fontWeight: 600,
              formatter: p => (p.value > 0 ? fmtCompactMoney(p.value) : '')
            },
            itemStyle: { borderRadius: [3, 3, 0, 0], color: impColor },
            data: impVals.map(v => (v > 0 ? v : null))
          },
          {
            name: 'Xuất khẩu',
            type: 'bar',
            barMaxWidth: 20,
            barMinHeight: 3,
            label: {
              show: true,
              position: 'top',
              color: expColor,
              fontSize: 10.5,
              fontFamily: 'JetBrains Mono, monospace',
              fontWeight: 600,
              formatter: p => (p.value > 0 ? fmtCompactMoney(p.value) : '')
            },
            itemStyle: { borderRadius: [3, 3, 0, 0], color: expColor },
            data: expVals.map(v => (v > 0 ? v : null))
          }
        ];
      } else {
        // 'net' — Cán cân ròng + Sản lượng (tấn) Dual Axis
        yAxes.push({
          type: 'value',
          splitLine: { show: false },
          axisLabel: {
            color: axisLabelColor,
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: v => `${v}t`
          }
        });
        chartSeries = [
          {
            name: 'Cán cân ròng',
            type: 'bar',
            barMaxWidth: 20,
            data: netVals.map(v => ({
              value: v,
              itemStyle: {
                borderRadius: v >= 0 ? [3, 3, 0, 0] : [0, 0, 3, 3],
                color: v >= 0 ? expColor : negColor
              }
            }))
          },
          {
            name: 'Sản lượng (tấn)',
            type: 'line',
            yAxisIndex: 1,
            smooth: 0.25,
            symbol: 'circle',
            symbolSize: 5,
            lineStyle: { width: 2, color: impColor, type: 'dashed' },
            itemStyle: { color: impColor, borderWidth: 1.5, borderColor: surfaceBg },
            data: tonVals
          }
        ];
      }

      mainChart.setOption({
        animation: shouldAnimate,
        animationDuration: 360,
        animationEasing: 'cubicOut',
        grid: { left: 54, right: mode === 'net' ? 46 : 14, top: 20, bottom: 26 },
        tooltip: {
          trigger: 'axis',
          axisPointer: {
            type: 'shadow',
            shadowStyle: { color: isDark ? 'rgba(79, 163, 227, 0.08)' : 'rgba(22, 82, 142, 0.05)' }
          },
          backgroundColor: tooltipBg,
          borderColor: 'rgba(148, 163, 184, 0.25)',
          borderWidth: 1,
          padding: [10, 12],
          textStyle: { color: '#f8fafc', fontSize: 12, fontFamily: 'IBM Plex Sans, sans-serif' },
          formatter: (params) => {
            const idx = params?.[0]?.dataIndex ?? 0;
            const pt = series[idx] || { month: idx + 1, imp: 0, exp: 0, impCount: 0, expCount: 0, qtyKg: 0 };
            const net = pt.exp - pt.imp;
            const tons = ((pt.qtyKg || 0) / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
            return `
              <div style="min-width:204px;">
                <div style="display:flex;justify-content:space-between;align-items:center;font-weight:700;margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid rgba(148,163,184,0.2);">
                  <span style="color:#f8fafc;">Tháng ${pt.month}</span>
                  <span style="font-size:11px;padding:1px 6px;border-radius:4px;background:rgba(79,163,227,0.18);color:#93c5fd;">${pt.impCount + pt.expCount} lô • ${tons} tấn</span>
                </div>
                <div style="display:flex;justify-content:space-between;gap:12px;line-height:1.75;">
                  <span style="color:#93c5fd;">● Nhập khẩu (${pt.impCount})</span>
                  <strong style="font-family:JetBrains Mono,monospace;">${fmtMoney(pt.imp)}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;gap:12px;line-height:1.75;">
                  <span style="color:#5eead4;">● Xuất khẩu (${pt.expCount})</span>
                  <strong style="font-family:JetBrains Mono,monospace;">${fmtMoney(pt.exp)}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;gap:12px;margin-top:5px;padding-top:5px;border-top:1px solid rgba(148,163,184,0.18);">
                  <span style="color:#94a3b8;">Cán cân ròng</span>
                  <strong style="color:${net >= 0 ? '#5eead4' : '#fda4af'};font-family:JetBrains Mono,monospace;">${net >= 0 ? '+' : '-'}${fmtMoney(Math.abs(net))}</strong>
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
          axisLabel: { color: axisLabelColor, fontSize: 11, fontWeight: 600 }
        },
        yAxis: yAxes,
        series: chartSeries
      }, true);
    }

    // -----------------------------------------------------------------------
    // 2 & 3. MINI KPI SPARKLINES (IMPORT & EXPORT)
    // -----------------------------------------------------------------------
    const renderSpark = (chart, dataArr, lineHex, fillRgba) => {
      if (!chart) return;
      const hasAny = dataArr.some(v => v > 0);
      const displayData = hasAny ? dataArr : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      chart.setOption({
        animation: shouldAnimate,
        animationDuration: 320,
        grid: { left: 2, right: 2, top: 4, bottom: 2 },
        tooltip: {
          trigger: 'axis',
          confine: true,
          backgroundColor: tooltipBg,
          borderWidth: 0,
          padding: [4, 7],
          textStyle: { color: '#fff', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
          formatter: p => `${p[0]?.name}: ${fmtCompactMoney(p[0]?.value || 0)}`
        },
        xAxis: { type: 'category', show: false, data: months },
        yAxis: { type: 'value', show: false, min: 0 },
        series: [
          {
            type: 'line',
            smooth: false,
            showSymbol: true,
            symbol: 'circle',
            symbolSize: (val) => (val > 0 ? 4.5 : 0),
            lineStyle: { width: 1.75, color: lineHex },
            itemStyle: { color: lineHex },
            areaStyle: { color: fillRgba },
            data: displayData
          }
        ]
      }, true);
    };

    renderSpark(sparkImpChart, impVals, impColor, isDark ? 'rgba(79, 163, 227, 0.14)' : 'rgba(22, 82, 142, 0.10)');
    renderSpark(sparkExpChart, expVals, expColor, isDark ? 'rgba(45, 212, 191, 0.14)' : 'rgba(15, 118, 110, 0.10)');

    // -----------------------------------------------------------------------
    // 4. ARCHITECTURAL RADIAL COMPLIANCE GAUGE
    // -----------------------------------------------------------------------
    if (gaugeChart) {
      const score = Math.max(0, Math.min(100, Number(healthScore || 0)));
      const gaugeColor = score >= 80
        ? expColor
        : score >= 50
          ? (isDark ? '#f59e0b' : '#b45309')
          : negColor;

      gaugeChart.setOption({
        animation: shouldAnimate,
        animationDuration: 420,
        animationEasing: 'cubicOut',
        series: [
          {
            type: 'gauge',
            startAngle: 210,
            endAngle: -30,
            min: 0,
            max: 100,
            radius: '94%',
            center: ['50%', '58%'],
            progress: {
              show: score > 0,
              roundCap: true,
              width: 9,
              itemStyle: { color: gaugeColor }
            },
            pointer: { show: false },
            axisLine: {
              roundCap: true,
              lineStyle: {
                width: 9,
                color: [[1, isDark ? 'rgba(148, 163, 184, 0.16)' : '#e6ecf3']]
              }
            },
            axisTick: { show: false },
            splitLine: { show: false },
            axisLabel: { show: false },
            title: {
              show: true,
              offsetCenter: [0, '30%'],
              fontSize: 11.5,
              fontWeight: 600,
              fontFamily: 'IBM Plex Sans, sans-serif',
              color: axisLabelColor
            },
            detail: {
              valueAnimation: false,
              offsetCenter: [0, '-4%'],
              fontSize: 30,
              fontWeight: 800,
              fontFamily: 'Plus Jakarta Sans, sans-serif',
              color: isDark ? '#f1f5f9' : '#0f172a',
              formatter: '{value}%'
            },
            data: [{ value: score, name: score >= 80 ? 'Đủ bộ chứng từ' : 'Cần bổ sung CT' }]
          }
        ]
      }, true);
    }

    // -----------------------------------------------------------------------
    // 5. HORIZONTAL LIFECYCLE PIPELINE (CRISP SOLID BARS)
    // -----------------------------------------------------------------------
    if (pipeChart) {
      const labels = stages.map(s => s.shortLabel || s.label);
      const counts = stages.map(s => s.count);
      const maxVal = Math.max(1, ...counts);

      pipeChart.setOption({
        animation: shouldAnimate,
        animationDuration: 360,
        grid: { left: 4, right: 42, top: 6, bottom: 4, containLabel: true },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'none' },
          backgroundColor: tooltipBg,
          borderColor: 'rgba(148, 163, 184, 0.25)',
          textStyle: { color: '#f8fafc', fontSize: 12 },
          formatter: p => {
            const st = stages[p[0]?.dataIndex];
            return st ? `<strong>${esc(st.label)}</strong><br/>Số lượng: <strong>${st.count}</strong> lô hàng` : '';
          }
        },
        xAxis: { type: 'value', show: false, max: maxVal },
        yAxis: {
          type: 'category',
          inverse: true,
          data: labels,
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: {
            color: isDark ? '#cbd5e1' : '#334155',
            fontSize: 11.5,
            fontWeight: 600,
            fontFamily: 'IBM Plex Sans, sans-serif'
          }
        },
        series: [
          {
            type: 'bar',
            barWidth: 8,
            showBackground: true,
            backgroundStyle: {
              color: isDark ? 'rgba(148, 163, 184, 0.12)' : '#edf2f7',
              borderRadius: 3
            },
            label: {
              show: true,
              position: 'right',
              color: isDark ? '#f1f5f9' : '#0f172a',
              fontFamily: 'JetBrains Mono, monospace',
              fontSize: 11.5,
              fontWeight: 700,
              formatter: p => `${p.value} lô`
            },
            data: stages.map(st => ({
              value: st.count,
              itemStyle: {
                borderRadius: [0, 3, 3, 0],
                color: st.key === 'completed'
                  ? expColor
                  : (isDark && st.darkColor ? st.darkColor : st.color)
              }
            }))
          }
        ]
      }, true);

      pipeChart.off('click');
      pipeChart.on('click', () => onNavigate?.('shipments'));
    }

    // -----------------------------------------------------------------------
    // 6. VNACCS CUSTOMS RING CHART
    // -----------------------------------------------------------------------
    if (donutChart) {
      const hasData = totalCd > 0;
      const pieData = hasData
        ? cdSegs.filter(s => s.count > 0).map(s => ({
            name: s.label,
            value: s.count,
            itemStyle: { color: s.color }
          }))
        : [{ name: 'Chưa có tờ khai', value: 1, itemStyle: { color: isDark ? '#223047' : '#e2e8f0' } }];

      donutChart.setOption({
        animation: shouldAnimate,
        animationDuration: 380,
        tooltip: {
          show: hasData,
          trigger: 'item',
          backgroundColor: tooltipBg,
          borderColor: 'rgba(148, 163, 184, 0.28)',
          textStyle: { color: '#f8fafc', fontSize: 12 },
          formatter: p => `<strong>${esc(p.name)}</strong>: ${p.value} tờ khai (${p.percent}%)`
        },
        series: [
          {
            type: 'pie',
            radius: ['73%', '90%'],
            center: ['50%', '50%'],
            padAngle: hasData ? 2 : 0,
            itemStyle: {
              borderRadius: 3,
              borderColor: surfaceBg,
              borderWidth: 2
            },
            label: { show: false },
            emphasis: {
              scale: hasData,
              scaleSize: 3
            },
            data: pieData
          }
        ]
      }, true);

      donutChart.off('mouseover');
      donutChart.off('mouseout');
      if (hasData) {
        const centerNum = document.getElementById('dbDonutCenterNum');
        const centerLbl = document.getElementById('dbDonutCenterLbl');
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

  applyAll();

  const onResize = () => {
    charts.forEach(c => {
      try { c.resize(); } catch { /* ignore */ }
    });
  };

  let resizeObs = null;
  if (typeof ResizeObserver !== 'undefined' && mainEl) {
    resizeObs = new ResizeObserver(() => onResize());
    resizeObs.observe(mainEl);
  } else {
    window.addEventListener('resize', onResize);
  }

  const themeObserver = new MutationObserver(() => applyAll());
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  return () => {
    resizeObs?.disconnect();
    window.removeEventListener('resize', onResize);
    themeObserver.disconnect();
    charts.forEach(c => {
      try { c.dispose(); } catch { /* ignore */ }
    });
  };
}

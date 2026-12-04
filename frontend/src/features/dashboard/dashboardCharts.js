/**
 * IMEX N — Dashboard Apache ECharts 5.6 Visualization Engine
 * Powers 6 synchronized animated charts:
 *  1. Main Trade Analytics (Flow + Pulsing effectScatter Peak Beacon / Compare / Net + Tonnage)
 *  2. KPI Mini Sparkline — Import
 *  3. KPI Mini Sparkline — Export
 *  4. Multi-Color Radial Dossier Health Gauge
 *  5. Animated Gradient Horizontal Lifecycle Pipeline
 *  6. Glowing VNACCS Customs Ring Chart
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

  // Active peak ripples for effectScatter
  const peakPoints = totVals
    .map((v, idx) => (v > 0 ? { value: [months[idx], v], monthIdx: idx } : null))
    .filter(Boolean);

  const applyAll = () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const axisLabelColor = isDark ? '#94a3b8' : '#64748b';
    const splitLineColor = isDark ? 'rgba(148, 163, 184, 0.11)' : 'rgba(37, 99, 235, 0.07)';
    const axisLineColor = isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.28)';
    const tooltipBg = isDark ? 'rgba(11, 18, 34, 0.96)' : 'rgba(15, 23, 42, 0.94)';
    const surfaceBg = isDark ? '#11192a' : '#ffffff';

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
            smooth: 0.4,
            showSymbol: false,
            z: 1,
            lineStyle: {
              width: 2.5,
              color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                { offset: 0, color: '#38bdf8' },
                { offset: 1, color: '#2563eb' }
              ])
            },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: isDark ? 'rgba(59, 130, 246, 0.24)' : 'rgba(37, 99, 235, 0.14)' },
                { offset: 1, color: 'rgba(37, 99, 235, 0.0)' }
              ])
            },
            data: totVals
          },
          {
            name: 'Nhập khẩu',
            type: 'bar',
            barMaxWidth: 20,
            barGap: '20%',
            z: 2,
            itemStyle: {
              borderRadius: [7, 7, 2, 2],
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: '#38bdf8' },
                { offset: 1, color: '#2563eb' }
              ])
            },
            emphasis: { focus: 'series' },
            data: impVals
          },
          {
            name: 'Xuất khẩu',
            type: 'bar',
            barMaxWidth: 20,
            z: 2,
            itemStyle: {
              borderRadius: [7, 7, 2, 2],
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: '#34d399' },
                { offset: 1, color: '#059669' }
              ])
            },
            emphasis: { focus: 'series' },
            data: expVals
          },
          {
            name: 'Tháng phát sinh',
            type: 'effectScatter',
            coordinateSystem: 'cartesian2d',
            z: 5,
            symbolSize: 8,
            showEffectOn: 'render',
            rippleEffect: {
              brushType: 'stroke',
              scale: 3.0,
              period: 4.0
            },
            itemStyle: {
              color: '#2563eb',
              shadowBlur: 8,
              shadowColor: 'rgba(37, 99, 235, 0.45)'
            },
            data: peakPoints
          }
        ];
      } else if (mode === 'compare') {
        chartSeries = [
          {
            name: 'Nhập khẩu',
            type: 'bar',
            barMaxWidth: 24,
            barGap: '24%',
            label: {
              show: true,
              position: 'top',
              color: isDark ? '#93c5fd' : '#1d4ed8',
              fontSize: 10.5,
              fontFamily: 'JetBrains Mono, monospace',
              fontWeight: 700,
              formatter: p => (p.value > 0 ? fmtCompactMoney(p.value) : '')
            },
            itemStyle: {
              borderRadius: [8, 8, 2, 2],
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: '#06b6d4' },
                { offset: 1, color: '#2563eb' }
              ])
            },
            data: impVals
          },
          {
            name: 'Xuất khẩu',
            type: 'bar',
            barMaxWidth: 24,
            label: {
              show: true,
              position: 'top',
              color: isDark ? '#6ee7b7' : '#059669',
              fontSize: 10.5,
              fontFamily: 'JetBrains Mono, monospace',
              fontWeight: 700,
              formatter: p => (p.value > 0 ? fmtCompactMoney(p.value) : '')
            },
            itemStyle: {
              borderRadius: [8, 8, 2, 2],
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: '#34d399' },
                { offset: 1, color: '#0d9488' }
              ])
            },
            data: expVals
          }
        ];
      } else {
        // 'net' — Cán cân ròng + Sản lượng (tấn) Dual Axis
        yAxes.push({
          type: 'value',
          splitLine: { show: false },
          axisLabel: {
            color: isDark ? '#c4b5fd' : '#7c3aed',
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: v => `${v}t`
          }
        });
        chartSeries = [
          {
            name: 'Cán cân ròng',
            type: 'bar',
            barMaxWidth: 24,
            data: netVals.map(v => ({
              value: v,
              itemStyle: {
                borderRadius: v >= 0 ? [8, 8, 2, 2] : [2, 2, 8, 8],
                color: v >= 0
                  ? new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                      { offset: 0, color: '#34d399' },
                      { offset: 1, color: '#059669' }
                    ])
                  : new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                      { offset: 0, color: '#fb7185' },
                      { offset: 1, color: '#e11d48' }
                    ])
              }
            }))
          },
          {
            name: 'Sản lượng (tấn)',
            type: 'line',
            yAxisIndex: 1,
            smooth: 0.4,
            symbol: 'circle',
            symbolSize: 8,
            lineStyle: { width: 3, color: '#8b5cf6' },
            itemStyle: { color: '#8b5cf6', borderWidth: 2, borderColor: surfaceBg },
            data: tonVals
          }
        ];
      }

      mainChart.setOption({
        animation: shouldAnimate,
        animationDuration: 750,
        animationEasing: 'cubicOut',
        grid: { left: 56, right: mode === 'net' ? 48 : 18, top: 24, bottom: 28 },
        tooltip: {
          trigger: 'axis',
          axisPointer: {
            type: 'shadow',
            shadowStyle: { color: isDark ? 'rgba(99, 102, 241, 0.10)' : 'rgba(37, 99, 235, 0.06)' }
          },
          backgroundColor: tooltipBg,
          borderColor: 'rgba(129, 140, 248, 0.35)',
          borderWidth: 1,
          padding: [12, 14],
          textStyle: { color: '#f8fafc', fontSize: 12, fontFamily: 'IBM Plex Sans, sans-serif' },
          formatter: (params) => {
            const idx = params?.[0]?.dataIndex ?? 0;
            const pt = series[idx] || { month: idx + 1, imp: 0, exp: 0, impCount: 0, expCount: 0, qtyKg: 0 };
            const net = pt.exp - pt.imp;
            const tons = ((pt.qtyKg || 0) / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
            return `
              <div style="min-width:210px;">
                <div style="display:flex;justify-content:space-between;align-items:center;font-weight:700;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid rgba(148,163,184,0.22);">
                  <span style="color:#e0f2fe;">Tháng ${pt.month}</span>
                  <span style="font-size:11px;padding:2px 7px;border-radius:99px;background:rgba(56,189,248,0.18);color:#7dd3fc;">${pt.impCount + pt.expCount} lô • ${tons} tấn</span>
                </div>
                <div style="display:flex;justify-content:space-between;gap:14px;line-height:1.8;">
                  <span style="color:#7dd3fc;">● Nhập khẩu (${pt.impCount})</span>
                  <strong style="font-family:JetBrains Mono,monospace;">${fmtMoney(pt.imp)}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;gap:14px;line-height:1.8;">
                  <span style="color:#6ee7b7;">● Xuất khẩu (${pt.expCount})</span>
                  <strong style="font-family:JetBrains Mono,monospace;">${fmtMoney(pt.exp)}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;gap:14px;margin-top:6px;padding-top:6px;border-top:1px solid rgba(148,163,184,0.2);">
                  <span style="color:#cbd5e1;">Cán cân ròng</span>
                  <strong style="color:${net >= 0 ? '#34d399' : '#fb7185'};font-family:JetBrains Mono,monospace;">${net >= 0 ? '+' : '-'}${fmtMoney(Math.abs(net))}</strong>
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
          axisLabel: { color: axisLabelColor, fontSize: 11.5, fontWeight: 600 }
        },
        yAxis: yAxes,
        series: chartSeries
      }, true);
    }

    // -----------------------------------------------------------------------
    // 2 & 3. MINI KPI SPARKLINES (IMPORT & EXPORT)
    // -----------------------------------------------------------------------
    const renderSpark = (chart, dataArr, cTop, cBot, glowHex) => {
      if (!chart) return;
      const hasAny = dataArr.some(v => v > 0);
      const displayData = hasAny ? dataArr : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      chart.setOption({
        animation: shouldAnimate,
        animationDuration: 850,
        grid: { left: 2, right: 2, top: 6, bottom: 2 },
        tooltip: {
          trigger: 'axis',
          confine: true,
          backgroundColor: tooltipBg,
          borderWidth: 0,
          padding: [4, 8],
          textStyle: { color: '#fff', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
          formatter: p => `${p[0]?.name}: ${fmtCompactMoney(p[0]?.value || 0)}`
        },
        xAxis: { type: 'category', show: false, data: months },
        yAxis: { type: 'value', show: false, min: 0 },
        series: [
          {
            type: 'line',
            smooth: 0.45,
            showSymbol: false,
            lineStyle: { width: 2.5, color: cTop, shadowBlur: 6, shadowColor: glowHex },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: cBot },
                { offset: 1, color: 'rgba(255,255,255,0)' }
              ])
            },
            data: displayData
          }
        ]
      }, true);
    };

    renderSpark(sparkImpChart, impVals, '#2563eb', 'rgba(37, 99, 235, 0.34)', 'rgba(37, 99, 235, 0.4)');
    renderSpark(sparkExpChart, expVals, '#10b981', 'rgba(16, 185, 129, 0.34)', 'rgba(16, 185, 129, 0.4)');

    // -----------------------------------------------------------------------
    // 4. ANIMATED MULTI-COLOR RADIAL COMPLIANCE GAUGE
    // -----------------------------------------------------------------------
    if (gaugeChart) {
      const score = Math.max(0, Math.min(100, Number(healthScore || 0)));
      const gaugeColor = score >= 80
        ? new echarts.graphic.LinearGradient(0, 0, 1, 0, [
            { offset: 0, color: '#06b6d4' },
            { offset: 0.5, color: '#10b981' },
            { offset: 1, color: '#34d399' }
          ])
        : score >= 50
          ? new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: '#f59e0b' },
              { offset: 1, color: '#3b82f6' }
            ])
          : new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: '#f43f5e' },
              { offset: 1, color: '#f97316' }
            ]);

      gaugeChart.setOption({
        animation: shouldAnimate,
        animationDuration: 1100,
        animationEasing: 'cubicOut',
        series: [
          {
            type: 'gauge',
            startAngle: 215,
            endAngle: -35,
            min: 0,
            max: 100,
            radius: '96%',
            center: ['50%', '58%'],
            progress: {
              show: true,
              roundCap: true,
              width: 15,
              itemStyle: {
                color: gaugeColor,
                shadowBlur: 14,
                shadowColor: score >= 80 ? 'rgba(16, 185, 129, 0.42)' : 'rgba(245, 158, 11, 0.4)'
              }
            },
            pointer: { show: false },
            axisLine: {
              roundCap: true,
              lineStyle: {
                width: 15,
                color: [[1, isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.22)']]
              }
            },
            axisTick: {
              distance: -24,
              splitNumber: 4,
              length: 5,
              lineStyle: { color: isDark ? 'rgba(148,163,184,0.35)' : 'rgba(100,116,139,0.28)', width: 1.5 }
            },
            splitLine: { show: false },
            axisLabel: { show: false },
            title: {
              show: true,
              offsetCenter: [0, '32%'],
              fontSize: 12,
              fontWeight: 600,
              fontFamily: 'IBM Plex Sans, sans-serif',
              color: axisLabelColor
            },
            detail: {
              valueAnimation: shouldAnimate,
              offsetCenter: [0, '-4%'],
              fontSize: 34,
              fontWeight: 800,
              fontFamily: 'Plus Jakarta Sans, sans-serif',
              color: isDark ? '#f8fafc' : '#0f172a',
              formatter: '{value}%'
            },
            data: [{ value: score, name: score >= 80 ? 'Đủ bộ chứng từ' : 'Cần bổ sung CT' }]
          }
        ]
      }, true);
    }

    // -----------------------------------------------------------------------
    // 5. ANIMATED GRADIENT HORIZONTAL LIFECYCLE PIPELINE
    // -----------------------------------------------------------------------
    if (pipeChart) {
      const labels = stages.map(s => s.shortLabel || s.label);
      const counts = stages.map(s => s.count);
      const maxVal = Math.max(1, ...counts);

      pipeChart.setOption({
        animation: shouldAnimate,
        animationDuration: 750,
        grid: { left: 6, right: 42, top: 8, bottom: 6, containLabel: true },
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
            fontSize: 12,
            fontWeight: 600,
            fontFamily: 'IBM Plex Sans, sans-serif'
          }
        },
        series: [
          {
            type: 'bar',
            barWidth: 14,
            showBackground: true,
            backgroundStyle: {
              color: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.16)',
              borderRadius: 99
            },
            label: {
              show: true,
              position: 'right',
              color: isDark ? '#f8fafc' : '#0f172a',
              fontFamily: 'JetBrains Mono, monospace',
              fontSize: 12,
              fontWeight: 700,
              formatter: p => `${p.value} lô`
            },
            data: stages.map(st => ({
              value: st.count,
              itemStyle: {
                borderRadius: 99,
                color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                  { offset: 0, color: st.gradFrom || st.color },
                  { offset: 1, color: st.gradTo || st.color }
                ])
              }
            }))
          }
        ]
      }, true);

      pipeChart.off('click');
      pipeChart.on('click', () => onNavigate?.('shipments'));
    }

    // -----------------------------------------------------------------------
    // 6. GLOWING VNACCS CUSTOMS RING CHART
    // -----------------------------------------------------------------------
    if (donutChart) {
      const hasData = totalCd > 0;
      const pieData = hasData
        ? cdSegs.filter(s => s.count > 0).map(s => ({
            name: s.label,
            value: s.count,
            itemStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 1, 1, [
                { offset: 0, color: s.gradFrom || s.color },
                { offset: 1, color: s.gradTo || s.color }
              ]),
              shadowBlur: 10,
              shadowColor: `${s.color}55`
            }
          }))
        : [{ name: 'Chưa có tờ khai', value: 1, itemStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } }];

      donutChart.setOption({
        animation: shouldAnimate,
        animationDuration: 800,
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
            radius: ['66%', '89%'],
            center: ['50%', '50%'],
            padAngle: hasData ? 4 : 0,
            itemStyle: {
              borderRadius: 7,
              borderColor: surfaceBg,
              borderWidth: 2
            },
            label: { show: false },
            emphasis: {
              scale: hasData,
              scaleSize: 5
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

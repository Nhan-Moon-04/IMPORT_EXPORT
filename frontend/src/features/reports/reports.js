/**
 * IMEX N — Phân Hệ Báo Cáo & Phân Tích Xuất Nhập Khẩu (/reports-import, /reports-export, /reports-summary)
 * Built on Canonical .uwx-workspace + reports.css (.rpt-*), modularized across:
 * - shared/tradeDataStore.js
 * - reports/reportsTables.js
 * - reports/reportsAnalytics.js (Apache ECharts 5)
 * - reports/reportsExport.js (4-sheet Excel + A4 Print)
 */
import { toast } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';
import { loadColumnPrefs, saveColumnPrefs, renderDraggableColumnList, reorderColumnsInPlace } from '../../core/columnPrefs.js';
import {
  SHIPMENT_STATUS_VI,
  esc,
  fmtDate,
  fmtQty,
  fmtUsd,
  fmtVnd,
  computePresetDateRange,
  loadTradeDataset
} from '../shared/tradeDataStore.js?v=20261217-4';
import {
  REPORT_DETAIL_COLUMNS,
  aggregateByPartner,
  aggregateByProduct,
  renderDetailedReportTable,
  renderPartnerReportTable,
  renderProductReportTable,
  renderShipmentReportTable
} from './reportsTables.js?v=20261217-4';
import {
  disposeReportCharts,
  renderInlineReportCharts,
  openReportAnalyticsDrawer
} from './reportsAnalytics.js';
import {
  exportReportsWorkbook,
  printExecutiveReport
} from './reportsExport.js';

const MIN_VISIBLE_COLS = 4;
const COL_STORAGE_KEY = 'xnk_rpt_cols_v4';
let reportsCleanupFn = null;

function refreshIcons() {
  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
}

function loadSavedCols(storageKey = COL_STORAGE_KEY) {
  return loadColumnPrefs(storageKey, REPORT_DETAIL_COLUMNS, MIN_VISIBLE_COLS);
}

function saveCols(cols, storageKey = COL_STORAGE_KEY) {
  saveColumnPrefs(storageKey, cols);
}

export async function renderReports(container, subTab = 'reports-import', pageConfig = null) {
  if (typeof reportsCleanupFn === 'function') {
    reportsCleanupFn();
    reportsCleanupFn = null;
  }
  disposeReportCharts();

  const lowerSub = String(subTab || '').toLowerCase();
  const inferredFlow = lowerSub.includes('summary') || lowerSub === 'all'
    ? 'ALL'
    : (lowerSub.includes('export') ? 'Export' : 'Import');

  const cfg = {
    pageClass: inferredFlow === 'Import' ? 'rpt-page-import' : (inferredFlow === 'Export' ? 'rpt-page-export' : 'rpt-page-summary'),
    badgeLabel: inferredFlow === 'Import' ? 'Báo cáo Nhập khẩu' : (inferredFlow === 'Export' ? 'Báo cáo Xuất khẩu' : 'Tổng hợp XNK'),
    lockedFlow: inferredFlow === 'ALL' ? null : inferredFlow,
    partnerNoun: inferredFlow === 'Import' ? 'Nhà cung cấp' : (inferredFlow === 'Export' ? 'Khách hàng' : 'Đối tác'),
    partnerScope: inferredFlow === 'Import' ? 'suppliers' : (inferredFlow === 'Export' ? 'customers' : 'all'),
    searchPlaceholder: inferredFlow === 'Import'
      ? 'Tìm mã lô nhập, Invoice, TKHQ, SKU, NCC...'
      : (inferredFlow === 'Export'
        ? 'Tìm mã lô xuất, Invoice, TKHQ, SKU, Khách hàng...'
        : 'Tìm mã lô, Invoice, TKHQ, SKU, đối tác...'),
    colStorageKey: inferredFlow === 'Import' ? 'xnk_rpt_import_cols_v1' : (inferredFlow === 'Export' ? 'xnk_rpt_export_cols_v1' : 'xnk_rpt_summary_cols_v1'),
    pageSizeKey: inferredFlow === 'Import' ? 'xnk_rpt_import_page_size' : (inferredFlow === 'Export' ? 'xnk_rpt_export_page_size' : 'xnk_rpt_summary_page_size'),
    defaultTab: inferredFlow === 'ALL' ? 'by-shipment' : 'detailed',
    defaultShowCharts: inferredFlow === 'ALL',
    ...(pageConfig || {})
  };

  const initialFlow = cfg.lockedFlow || 'ALL';
  const initialView = cfg.defaultTab || (initialFlow === 'ALL' ? 'by-shipment' : 'detailed');

  const state = {
    flowMode: initialFlow,        // 'ALL' | 'Import' | 'Export'
    activeTab: initialView,       // 'detailed' | 'by-partner' | 'by-product' | 'by-shipment'
    keyword: '',
    partnerKeys: [],
    productKeys: [],
    statusFilter: 'ALL',
    channelFilter: 'ALL',
    dateFrom: '',
    dateTo: '',
    preset: '',
    showCharts: Boolean(cfg.defaultShowCharts),
    rankChartMode: 'partner',     // 'partner' | 'product'
    sortCol: 'date',
    sortDir: 'desc',
    page: 1,
    pageSize: getMisaPageSize(cfg.pageSizeKey, 20),
    cols: loadSavedCols(cfg.colStorageKey),
    expandedKeys: new Set(),
    selectedByTab: {
      detailed: new Set(),
      'by-partner': new Set(),
      'by-product': new Set(),
      'by-shipment': new Set()
    }
  };

  const flowHeaderHtml = cfg.lockedFlow
    ? `<span class="rpt-scope-badge ${cfg.lockedFlow === 'Import' ? 'is-import' : 'is-export'}">
         <i data-lucide="${cfg.lockedFlow === 'Import' ? 'arrow-down-to-line' : 'arrow-up-from-line'}"></i>
         <span>${esc(cfg.badgeLabel)}</span>
       </span>`
    : `<div class="uwx-seg" id="rptFlowSeg" role="group" aria-label="Phạm vi báo cáo">
         <button type="button" class="uwx-seg-item ${state.flowMode === 'ALL' ? 'active' : ''}" data-flow="ALL">Tổng hợp XNK</button>
         <button type="button" class="uwx-seg-item ${state.flowMode === 'Import' ? 'active' : ''}" data-flow="Import">Nhập khẩu</button>
         <button type="button" class="uwx-seg-item ${state.flowMode === 'Export' ? 'active' : ''}" data-flow="Export">Xuất khẩu</button>
       </div>`;

  container.innerHTML = `
    <div class="uwx-workspace ${esc(cfg.pageClass)}">
      <!-- 1. SINGLE-ROW COMMAND, SCOPE & ANALYTICS TOOLBAR -->
      <div class="uwx-toolbar rpt-toolbar">
        <div class="uwx-tb-left">
          ${flowHeaderHtml}

          <span class="rpt-sep" aria-hidden="true"></span>

          <button type="button" id="rptBtnToggleCharts" class="uwx-btn ${state.showCharts ? 'uwx-btn-primary' : ''}" title="Ẩn / Hiện biểu đồ xu hướng &amp; tỷ trọng ECharts ngay trên trang">
            <i data-lucide="bar-chart-3"></i>
            <span>Biểu đồ</span>
          </button>

          <button type="button" id="rptBtnAnalytics" class="uwx-btn" title="Mở ngăn kéo phân tích điều hành chuyên sâu (3 biểu đồ)">
            <i data-lucide="pie-chart"></i>
            <span>Phân tích sâu</span>
          </button>

          <button type="button" id="rptBtnPricing" class="uwx-btn" title="Chuyển nhanh sang Ma trận Giá Mua / Bán">
            <i data-lucide="trending-up"></i>
            <span>Giá Mua / Bán</span>
          </button>
        </div>

        <div class="uwx-tb-right">
          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="rptSearchInput" placeholder="${esc(cfg.searchPlaceholder)}" autocomplete="off">
            <button type="button" id="rptBtnClearSearch" class="uwx-search-clear" title="Xóa từ khóa">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <button type="button" id="rptBtnExport" class="uwx-btn uwx-btn-primary" title="Xuất báo cáo kế toán 4 sheet ra Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span>Xuất Excel</span>
          </button>

          <button type="button" id="rptBtnPrint" class="uwx-btn" title="In báo cáo khổ ngang A4 / Lưu PDF">
            <i data-lucide="printer"></i>
            <span>In A4</span>
          </button>

          <button type="button" id="rptBtnRefresh" class="uwx-btn uwx-btn-icon" title="Nạp mới số liệu báo cáo">
            <i data-lucide="refresh-cw"></i>
          </button>

          <div class="uwx-col-wrap" id="rptColWrap">
            <button type="button" id="rptBtnCols" class="uwx-btn uwx-btn-icon" title="Tùy chỉnh cột sổ chi tiết (tối thiểu ${MIN_VISIBLE_COLS} cột)">
              <i data-lucide="sliders-horizontal"></i>
            </button>
            <div class="uwx-col-popover" id="rptColPopover">
              <div class="uwx-col-head">Cột Sổ chi tiết (tối thiểu ${MIN_VISIBLE_COLS})</div>
              <div class="uwx-col-list" id="rptColList"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="rptBtnResetCols">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="rptBtnApplyCols">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. SECONDARY MULTI-PARTNER, PRODUCT, CHANNEL & DATE RANGE SUBBAR -->
      <div class="uwx-subbar">
        <div class="uwx-subbar-left">
          <div class="srx-ms-wrap" id="rptPartnerMsWrap">
            <button type="button" class="srx-ms-btn" id="rptPartnerMsBtn">
              <i data-lucide="building-2"></i>
              <span class="srx-ms-lbl" id="rptPartnerMsLbl">Tất cả ${esc(cfg.partnerNoun)}</span>
              <span class="srx-ms-badge" id="rptPartnerMsBadge" style="display:none;">0</span>
            </button>
            <div class="srx-ms-pop" id="rptPartnerMsPop">
              <div class="srx-ms-search">
                <input type="text" id="rptPartnerMsSearch" placeholder="Tìm nhanh ${esc(cfg.partnerNoun)}..." autocomplete="off">
              </div>
              <div class="srx-ms-actions">
                <button type="button" class="srx-ms-link" id="rptPartnerSelectAll">Chọn tất cả</button>
                <button type="button" class="srx-ms-link is-danger" id="rptPartnerClearAll">Bỏ chọn</button>
              </div>
              <div class="srx-ms-list" id="rptPartnerMsList"></div>
            </div>
          </div>

          <div class="srx-ms-wrap" id="rptProductMsWrap">
            <button type="button" class="srx-ms-btn" id="rptProductMsBtn">
              <i data-lucide="package"></i>
              <span class="srx-ms-lbl" id="rptProductMsLbl">Tất cả Mặt hàng</span>
              <span class="srx-ms-badge" id="rptProductMsBadge" style="display:none;">0</span>
            </button>
            <div class="srx-ms-pop" id="rptProductMsPop">
              <div class="srx-ms-search">
                <input type="text" id="rptProductMsSearch" placeholder="Tìm nhanh mã SKU hoặc tên sợi..." autocomplete="off">
              </div>
              <div class="srx-ms-actions">
                <button type="button" class="srx-ms-link" id="rptProductSelectAll">Chọn tất cả</button>
                <button type="button" class="srx-ms-link is-danger" id="rptProductClearAll">Bỏ chọn</button>
              </div>
              <div class="srx-ms-list" id="rptProductMsList"></div>
            </div>
          </div>

          <select id="rptChannelSelect" class="uwx-select rpt-sub-select" title="Lọc theo phân luồng Hải quan">
            <option value="ALL">Mọi luồng HQ</option>
            <option value="1">Luồng Xanh (1)</option>
            <option value="2">Luồng Vàng (2)</option>
            <option value="3">Luồng Đỏ (3)</option>
          </select>

          <select id="rptStatusSelect" class="uwx-select rpt-sub-select" title="Lọc theo trạng thái lô hàng">
            <option value="ALL">Mọi trạng thái</option>
            ${Object.entries(SHIPMENT_STATUS_VI).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
          </select>

          <div class="uwx-date-range rpt-date-range" id="rptDateBox" title="Kỳ báo cáo (Từ ngày → Đến ngày)">
            <i data-lucide="calendar"></i>
            <input type="date" id="rptDateFrom" class="uwx-date-input" aria-label="Từ ngày">
            <span class="uwx-date-sep">→</span>
            <input type="date" id="rptDateTo" class="uwx-date-input" aria-label="Đến ngày">
          </div>

          <button type="button" class="uwx-preset-chip" data-preset="month">Tháng này</button>
          <button type="button" class="uwx-preset-chip" data-preset="quarter">Quý này</button>
          <button type="button" class="uwx-preset-chip" data-preset="year">Năm nay</button>
        </div>

        <div class="uwx-subbar-right">
          <span id="rptDateMeta" class="rpt-date-meta">Toàn bộ thời gian</span>
          <button type="button" id="rptBtnReset" class="uwx-btn uwx-btn-xs" style="display:none;">
            <i data-lucide="rotate-ccw"></i>
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      <!-- 3. REPORT VIEW TABS STRIP -->
      <div class="rpt-tab-strip">
        <div class="rpt-tabs" id="rptViewTabs">
          <button type="button" class="rpt-tab ${state.activeTab === 'detailed' ? 'active' : ''}" data-tab="detailed">
            <i data-lucide="table-2"></i>
            <span>Sổ chi tiết hàng hóa</span>
            <span class="rpt-tab-cnt" id="rptCntDetailed">0</span>
          </button>
          <button type="button" class="rpt-tab ${state.activeTab === 'by-partner' ? 'active' : ''}" data-tab="by-partner">
            <i data-lucide="building-2"></i>
            <span>Tổng hợp theo ${esc(cfg.partnerNoun)}</span>
            <span class="rpt-tab-cnt" id="rptCntPartner">0</span>
          </button>
          <button type="button" class="rpt-tab ${state.activeTab === 'by-product' ? 'active' : ''}" data-tab="by-product">
            <i data-lucide="layers"></i>
            <span>Tổng hợp theo Mặt hàng</span>
            <span class="rpt-tab-cnt" id="rptCntProduct">0</span>
          </button>
          <button type="button" class="rpt-tab ${state.activeTab === 'by-shipment' ? 'active' : ''}" data-tab="by-shipment">
            <i data-lucide="ship"></i>
            <span>Sổ Lô hàng &amp; Thuế HQ</span>
            <span class="rpt-tab-cnt" id="rptCntShipment">0</span>
          </button>
        </div>

        <div style="display:flex; align-items:center; gap:6px;">
          <button type="button" id="rptBtnExpandAll" class="uwx-btn uwx-btn-xs" style="display:${state.activeTab !== 'detailed' ? 'inline-flex' : 'none'};">
            <span>Mở rộng / Thu gọn</span>
          </button>
        </div>
      </div>

      <!-- 4. COLLAPSIBLE INLINE ECHARTS 5 ANALYTICS DECK -->
      <div class="rpt-charts-panel ${state.showCharts ? 'open' : ''}" id="rptChartsPanel">
        <div class="rpt-chart-card">
          <div class="rpt-chart-head">
            <span class="rpt-chart-title">Xu hướng Kim ngạch (USD) &amp; Sản lượng (KG) theo tháng</span>
            <span class="rpt-chart-sub">Tự động cập nhật theo bộ lọc</span>
          </div>
          <div class="rpt-chart-canvas" id="rptChartMonthly"></div>
        </div>
        <div class="rpt-chart-card">
          <div class="rpt-chart-head">
            <span class="rpt-chart-title" id="rptRankChartTitle">Top 6 ${esc(cfg.partnerNoun)} dẫn đầu</span>
            <div class="uwx-seg" style="height:24px; padding:2px;" id="rptRankModeSeg">
              <button type="button" class="uwx-seg-item active" data-mode="partner" style="height:18px; font-size:11px; padding:0 7px;">${esc(cfg.partnerNoun)}</button>
              <button type="button" class="uwx-seg-item" data-mode="product" style="height:18px; font-size:11px; padding:0 7px;">Mặt hàng</button>
            </div>
          </div>
          <div class="rpt-chart-canvas" id="rptChartRanking"></div>
        </div>
      </div>

      <!-- 5. SCROLLABLE ACCOUNTING TABLE -->
      <div class="uwx-table-scroll" id="rptTableScroll">
        <table class="uwx-table rpt-table">
          <thead id="rptThead"></thead>
          <tbody id="rptTbody">
            <tr>
              <td colspan="12" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">Đang tổng hợp sổ chi tiết &amp; báo cáo xuất nhập khẩu...</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 6. QUIET SINGLE-LINE LEDGER SUMMARY BAR -->
      <div class="uwx-ledger-foot" id="rptLedgerFoot"></div>

      <!-- 7. PAGINATION BAR -->
      <div id="rptPaginationBar"></div>
    </div>
  `;

  refreshIcons();

  let dataset = null;
  let lastComputed = { shipments: [], items: [], partnerGroups: [], productGroups: [] };

  const getPeriodLabel = () => {
    if (state.dateFrom && state.dateTo) return `${fmtDate(state.dateFrom)} → ${fmtDate(state.dateTo)}`;
    if (state.dateFrom) return `Từ ${fmtDate(state.dateFrom)}`;
    if (state.dateTo) return `Đến ${fmtDate(state.dateTo)}`;
    return 'Toàn bộ thời gian';
  };

  const getReportTitle = () => {
    if (state.flowMode === 'Import') return 'Báo Cáo Nhập Khẩu Hàng Hóa & Nhà Cung Cấp';
    if (state.flowMode === 'Export') return 'Báo Cáo Xuất Khẩu Hàng Hóa & Khách Hàng';
    return 'Báo Cáo Tổng Hợp Xuất Nhập Khẩu & Thuế Hải Quan';
  };

  const populateFilterPopovers = () => {
    if (!dataset) return;

    const pMap = new Map();
    if (cfg.partnerScope !== 'customers') {
      dataset.suppliers.forEach(s => { if (s.companyName) pMap.set(s.companyName.toLowerCase(), { name: s.companyName, tag: 'NCC' }); });
    }
    if (cfg.partnerScope !== 'suppliers') {
      dataset.customers.forEach(c => { if (c.companyName) pMap.set(c.companyName.toLowerCase(), { name: c.companyName, tag: 'KH' }); });
    }
    dataset.shipments.forEach(s => {
      if (cfg.lockedFlow && s.type !== cfg.lockedFlow) return;
      if (s.partnerName && !pMap.has(s.partnerName.toLowerCase())) {
        pMap.set(s.partnerName.toLowerCase(), { name: s.partnerName, tag: s.type === 'Export' ? 'KH' : 'NCC' });
      }
    });
    const pOpts = Array.from(pMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'vi'));

    const pListEl = document.getElementById('rptPartnerMsList');
    const renderPartnerMs = (q = '') => {
      if (!pListEl) return;
      const ql = q.trim().toLowerCase();
      const filtered = pOpts.filter(o => !ql || o.name.toLowerCase().includes(ql));
      const selSet = new Set(state.partnerKeys.map(x => x.toLowerCase()));
      pListEl.innerHTML = filtered.length === 0
        ? `<div style="padding:12px; text-align:center; font-size:12px; color:var(--text-muted);">Không tìm thấy đối tác</div>`
        : filtered.map(o => `
          <label class="srx-ms-item">
            <input type="checkbox" value="${esc(o.name)}" ${selSet.has(o.name.toLowerCase()) ? 'checked' : ''}>
            <span class="srx-ms-item-txt" title="${esc(o.name)}">${esc(o.name)}</span>
            <span class="srx-ms-item-tag">${o.tag}</span>
          </label>
        `).join('');
      pListEl.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.addEventListener('change', () => {
          const val = cb.value;
          if (cb.checked) { if (!state.partnerKeys.includes(val)) state.partnerKeys.push(val); }
          else state.partnerKeys = state.partnerKeys.filter(x => x.toLowerCase() !== val.toLowerCase());
          syncMsTriggers();
          state.page = 1;
          renderAll();
        });
      });
    };
    renderPartnerMs();
    document.getElementById('rptPartnerMsSearch')?.addEventListener('input', e => renderPartnerMs(e.target.value));
    document.getElementById('rptPartnerSelectAll')?.addEventListener('click', () => {
      state.partnerKeys = pOpts.map(o => o.name);
      renderPartnerMs(document.getElementById('rptPartnerMsSearch')?.value || '');
      syncMsTriggers();
      state.page = 1;
      renderAll();
    });
    document.getElementById('rptPartnerClearAll')?.addEventListener('click', () => {
      state.partnerKeys = [];
      renderPartnerMs(document.getElementById('rptPartnerMsSearch')?.value || '');
      syncMsTriggers();
      state.page = 1;
      renderAll();
    });

    const prodMap = new Map();
    dataset.products.forEach(p => { if (p.sku) prodMap.set(p.sku.toLowerCase(), { sku: p.sku, name: p.name || '' }); });
    dataset.items.forEach(it => {
      if (it.sku && !prodMap.has(it.sku.toLowerCase())) {
        prodMap.set(it.sku.toLowerCase(), { sku: it.sku, name: it.productName || '' });
      }
    });
    const prodOpts = Array.from(prodMap.values()).sort((a, b) => a.sku.localeCompare(b.sku, 'vi'));

    const prodListEl = document.getElementById('rptProductMsList');
    const renderProductMs = (q = '') => {
      if (!prodListEl) return;
      const ql = q.trim().toLowerCase();
      const filtered = prodOpts.filter(o => !ql || `${o.sku} ${o.name}`.toLowerCase().includes(ql));
      const selSet = new Set(state.productKeys.map(x => x.toLowerCase()));
      prodListEl.innerHTML = filtered.length === 0
        ? `<div style="padding:12px; text-align:center; font-size:12px; color:var(--text-muted);">Không tìm thấy mặt hàng</div>`
        : filtered.map(o => `
          <label class="srx-ms-item">
            <input type="checkbox" value="${esc(o.sku)}" ${selSet.has(o.sku.toLowerCase()) ? 'checked' : ''}>
            <span class="srx-ms-item-txt" title="${esc(o.sku)} — ${esc(o.name)}"><strong>${esc(o.sku)}</strong> ${o.name ? `· ${esc(o.name)}` : ''}</span>
          </label>
        `).join('');
      prodListEl.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.addEventListener('change', () => {
          const val = cb.value;
          if (cb.checked) { if (!state.productKeys.includes(val)) state.productKeys.push(val); }
          else state.productKeys = state.productKeys.filter(x => x.toLowerCase() !== val.toLowerCase());
          syncMsTriggers();
          state.page = 1;
          renderAll();
        });
      });
    };
    renderProductMs();
    document.getElementById('rptProductMsSearch')?.addEventListener('input', e => renderProductMs(e.target.value));
    document.getElementById('rptProductSelectAll')?.addEventListener('click', () => {
      state.productKeys = prodOpts.map(o => o.sku);
      renderProductMs(document.getElementById('rptProductMsSearch')?.value || '');
      syncMsTriggers();
      state.page = 1;
      renderAll();
    });
    document.getElementById('rptProductClearAll')?.addEventListener('click', () => {
      state.productKeys = [];
      renderProductMs(document.getElementById('rptProductMsSearch')?.value || '');
      syncMsTriggers();
      state.page = 1;
      renderAll();
    });
  };

  const syncMsTriggers = () => {
    const pCnt = state.partnerKeys.length;
    const pBtn = document.getElementById('rptPartnerMsBtn');
    const pLbl = document.getElementById('rptPartnerMsLbl');
    const pBdg = document.getElementById('rptPartnerMsBadge');
    if (pBtn) pBtn.classList.toggle('has-value', pCnt > 0);
    if (pLbl) pLbl.textContent = pCnt === 0 ? `Tất cả ${cfg.partnerNoun}` : (pCnt === 1 ? state.partnerKeys[0] : `${cfg.partnerNoun} đã chọn`);
    if (pBdg) { pBdg.style.display = pCnt > 0 ? 'inline-flex' : 'none'; pBdg.textContent = String(pCnt); }

    const prCnt = state.productKeys.length;
    const prBtn = document.getElementById('rptProductMsBtn');
    const prLbl = document.getElementById('rptProductMsLbl');
    const prBdg = document.getElementById('rptProductMsBadge');
    if (prBtn) prBtn.classList.toggle('has-value', prCnt > 0);
    if (prLbl) prLbl.textContent = prCnt === 0 ? 'Tất cả Mặt hàng' : (prCnt === 1 ? state.productKeys[0] : 'Mặt hàng đã chọn');
    if (prBdg) { prBdg.style.display = prCnt > 0 ? 'inline-flex' : 'none'; prBdg.textContent = String(prCnt); }
  };

  const computeFiltered = () => {
    const kw = state.keyword.trim().toLowerCase();
    const invalidDate = Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo);
    const pSet = new Set(state.partnerKeys.map(x => x.toLowerCase()));
    const prSet = new Set(state.productKeys.map(x => x.toLowerCase()));

    const shipments = dataset.shipments.filter(s => {
      if (state.flowMode !== 'ALL' && s.type !== state.flowMode) return false;
      if (state.statusFilter !== 'ALL' && s.status !== state.statusFilter) return false;
      if (state.channelFilter !== 'ALL') {
        if (s.customsChannel === null || String(s.customsChannel) !== String(state.channelFilter)) return false;
      }
      if (!invalidDate) {
        if (state.dateFrom && (!s.date || s.date < state.dateFrom)) return false;
        if (state.dateTo && (!s.date || s.date > state.dateTo)) return false;
      }
      if (pSet.size > 0 && !pSet.has(String(s.partnerName || '').toLowerCase())) return false;
      if (prSet.size > 0 && !s.items.some(i => prSet.has(String(i.sku || '').toLowerCase()))) return false;
      if (kw) {
        const hay = [
          s.shipmentCode, s.partnerName, s.blNumber, s.statusVi,
          ...s.invoiceNumbers, ...s.declarationNumbers,
          ...s.items.map(i => `${i.sku} ${i.productName}`)
        ].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    }).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

    const allowedShpIds = new Set(shipments.map(s => String(s.id).toLowerCase()));

    const items = dataset.items.filter(it => {
      if (it.shipmentId && !allowedShpIds.has(String(it.shipmentId).toLowerCase())) return false;
      if (state.flowMode !== 'ALL' && it.shipmentType !== state.flowMode) return false;
      if (prSet.size > 0 && !prSet.has(String(it.sku || '').toLowerCase())) return false;
      if (kw) {
        const hay = [it.shipmentCode, it.invoiceNumber, it.declarationNumber, it.partnerName, it.sku, it.productName, it.statusVi].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    const dir = state.sortDir === 'asc' ? 1 : -1;
    items.sort((a, b) => {
      switch (state.sortCol) {
        case 'shipmentCode': return a.shipmentCode.localeCompare(b.shipmentCode, 'vi') * dir;
        case 'invoiceNumber': return (a.invoiceNumber || '').localeCompare(b.invoiceNumber || '', 'vi') * dir;
        case 'partnerName': return a.partnerName.localeCompare(b.partnerName, 'vi') * dir;
        case 'sku': return (a.sku || '').localeCompare(b.sku || '', 'vi') * dir;
        case 'productName': return a.productName.localeCompare(b.productName, 'vi') * dir;
        case 'quantity': return (a.quantity - b.quantity) * dir;
        case 'netWeight': return ((a.netWeight ?? a.quantity) - (b.netWeight ?? b.quantity)) * dir;
        case 'grossWeight': return ((a.grossWeight ?? a.quantity) - (b.grossWeight ?? b.quantity)) * dir;
        case 'unitPrice': return (a.unitPrice - b.unitPrice) * dir;
        case 'totalAmountUsd': return (a.totalAmountUsd - b.totalAmountUsd) * dir;
        case 'totalAmountVnd': return (a.totalAmountVnd - b.totalAmountVnd) * dir;
        case 'date':
        default:
          return String(a.date || '').localeCompare(String(b.date || '')) * dir;
      }
    });

    const partnerGroups = aggregateByPartner(items, shipments);
    const productGroups = aggregateByProduct(items);

    return { shipments, items, partnerGroups, productGroups };
  };

  const renderAll = () => {
    if (!dataset) return;
    const computed = computeFiltered();
    lastComputed = computed;

    const { shipments, items, partnerGroups, productGroups } = computed;
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    setTxt('rptCntDetailed', items.length);
    setTxt('rptCntPartner', partnerGroups.length);
    setTxt('rptCntProduct', productGroups.length);
    setTxt('rptCntShipment', shipments.length);

    // Date meta & filter reset visibility
    const invalidDate = Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo);
    const dateBox = document.getElementById('rptDateBox');
    const dateMeta = document.getElementById('rptDateMeta');
    if (dateBox) dateBox.style.borderColor = invalidDate ? 'var(--amis-red)' : '';
    if (dateMeta) {
      if (invalidDate) {
        dateMeta.textContent = 'Từ ngày phải ≤ Đến ngày';
        dateMeta.classList.add('is-filtered');
        dateMeta.style.color = 'var(--amis-red)';
      } else if (state.dateFrom || state.dateTo) {
        dateMeta.textContent = `Kỳ: ${getPeriodLabel()}`;
        dateMeta.classList.add('is-filtered');
        dateMeta.style.color = '';
      } else {
        dateMeta.textContent = 'Toàn bộ thời gian';
        dateMeta.classList.remove('is-filtered');
        dateMeta.style.color = '';
      }
    }

    const clrBtn = document.getElementById('rptBtnClearSearch');
    if (clrBtn) clrBtn.style.display = state.keyword ? 'inline-flex' : 'none';

    const hasFilter = Boolean(
      state.keyword || state.partnerKeys.length || state.productKeys.length ||
      state.channelFilter !== 'ALL' || state.statusFilter !== 'ALL' ||
      state.dateFrom || state.dateTo
    );
    const rstBtn = document.getElementById('rptBtnReset');
    if (rstBtn) rstBtn.style.display = hasFilter ? 'inline-flex' : 'none';

    const expBtn = document.getElementById('rptBtnExpandAll');
    if (expBtn) expBtn.style.display = state.activeTab !== 'detailed' ? 'inline-flex' : 'none';

    document.querySelectorAll('.uwx-preset-chip').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-preset') === state.preset && Boolean(state.preset));
    });

    // Inline ECharts rendering if panel open
    const chartsPanel = document.getElementById('rptChartsPanel');
    if (chartsPanel) {
      chartsPanel.classList.toggle('open', state.showCharts);
      if (state.showCharts) {
        const rankTitle = document.getElementById('rptRankChartTitle');
        if (rankTitle) rankTitle.textContent = state.rankChartMode === 'product' ? 'Top 6 Mặt hàng Sợi (kg)' : 'Top 6 Đối tác dẫn đầu';
        requestAnimationFrame(() => {
          renderInlineReportCharts({
            monthlyEl: document.getElementById('rptChartMonthly'),
            rankingEl: document.getElementById('rptChartRanking'),
            shipments,
            partnerGroups,
            productGroups,
            mode: state.rankChartMode
          });
        });
      }
    }

    // Active Table View
    const thead = document.getElementById('rptThead');
    const tbody = document.getElementById('rptTbody');
    if (!thead || !tbody) return;

    const listForTab = state.activeTab === 'detailed'
      ? items
      : state.activeTab === 'by-partner'
        ? partnerGroups
        : state.activeTab === 'by-product'
          ? productGroups
          : shipments;

    const sliced = sliceMisaPage(listForTab, state.page, state.pageSize);
    state.page = sliced.page;

    const toggleExpandKey = (k) => {
      if (state.expandedKeys.has(k)) state.expandedKeys.delete(k);
      else state.expandedKeys.add(k);
      renderAll();
    };

    const activeSelSet = state.selectedByTab[state.activeTab] || (state.selectedByTab[state.activeTab] = new Set());
    const toggleSelectKeys = (keys, checked) => {
      keys.forEach(k => {
        const keyStr = String(k || '');
        if (!keyStr) return;
        if (checked) activeSelSet.add(keyStr);
        else activeSelSet.delete(keyStr);
      });
      renderAll();
    };

    if (state.activeTab === 'detailed') {
      renderDetailedReportTable({
        thead,
        tbody,
        pageItems: sliced.pageItems,
        allFiltered: items,
        state,
        selectedKeys: activeSelSet,
        onToggleSelect: toggleSelectKeys,
        onSort: (col) => {
          if (state.sortCol === col) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
          else { state.sortCol = col; state.sortDir = ['date', 'quantity', 'netWeight', 'grossWeight', 'unitPrice', 'totalAmountUsd', 'totalAmountVnd'].includes(col) ? 'desc' : 'asc'; }
          renderAll();
        }
      });
    } else if (state.activeTab === 'by-partner') {
      renderPartnerReportTable({ thead, tbody, pageItems: sliced.pageItems, allGroups: partnerGroups, state, selectedKeys: activeSelSet, onToggleSelect: toggleSelectKeys, onToggleExpand: toggleExpandKey });
    } else if (state.activeTab === 'by-product') {
      renderProductReportTable({ thead, tbody, pageItems: sliced.pageItems, allGroups: productGroups, state, selectedKeys: activeSelSet, onToggleSelect: toggleSelectKeys, onToggleExpand: toggleExpandKey });
    } else {
      renderShipmentReportTable({ thead, tbody, pageItems: sliced.pageItems, allShipments: shipments, state, selectedKeys: activeSelSet, onToggleSelect: toggleSelectKeys, onToggleExpand: toggleExpandKey });
    }

    // Quiet Ledger Footer Summary (switches cleanly to Selected Rows totals when user ticks checkboxes)
    const foot = document.getElementById('rptLedgerFoot');
    if (foot) {
      let selList = [];
      let totalCountLabel = `${shipments.length} lô · ${items.length} dòng hàng`;
      let sumQty = 0, sumNet = 0, sumGross = 0, sumUsd = 0, sumVnd = 0, sumTax = 0;

      if (state.activeTab === 'detailed') {
        selList = items.filter(x => activeSelSet.has(String(x.id)));
        const src = selList.length > 0 ? selList : items;
        sumQty = src.reduce((a, x) => a + Number(x.quantity || 0), 0);
        sumNet = src.reduce((a, x) => a + Number(x.netWeight ?? x.quantity ?? 0), 0);
        sumGross = src.reduce((a, x) => a + Number(x.grossWeight ?? x.quantity ?? 0), 0);
        sumUsd = src.reduce((a, x) => a + Number(x.totalAmountUsd || 0), 0);
        sumVnd = src.reduce((a, x) => a + Number(x.totalAmountVnd || 0), 0);
        sumTax = selList.length > 0 ? 0 : shipments.reduce((a, s) => a + Number(s.customsTaxVnd || 0), 0);
        if (selList.length > 0) totalCountLabel = `Đã chọn ${selList.length}/${items.length} dòng`;
      } else if (state.activeTab === 'by-partner') {
        selList = partnerGroups.filter(g => activeSelSet.has(String(g.key)));
        const src = selList.length > 0 ? selList : partnerGroups;
        sumQty = src.reduce((a, g) => a + Number(g.totalQty || 0), 0);
        sumNet = src.reduce((a, g) => a + Number(g.totalNet || 0), 0);
        sumGross = src.reduce((a, g) => a + Number(g.totalGross || 0), 0);
        sumUsd = src.reduce((a, g) => a + Number(g.totalUsd || 0), 0);
        sumVnd = src.reduce((a, g) => a + Number(g.totalVnd || 0), 0);
        sumTax = src.reduce((a, g) => a + Number(g.customsTaxVnd || 0), 0);
        if (selList.length > 0) totalCountLabel = `Đã chọn ${selList.length}/${partnerGroups.length} ${cfg.partnerNoun.toLowerCase()}`;
      } else if (state.activeTab === 'by-product') {
        selList = productGroups.filter(g => activeSelSet.has(String(g.key)));
        const src = selList.length > 0 ? selList : productGroups;
        sumQty = src.reduce((a, g) => a + Number(g.totalQty || 0), 0);
        sumNet = src.reduce((a, g) => a + Number(g.totalNet || 0), 0);
        sumGross = src.reduce((a, g) => a + Number(g.totalGross || 0), 0);
        sumUsd = src.reduce((a, g) => a + Number(g.totalUsd || 0), 0);
        sumVnd = src.reduce((a, g) => a + Number(g.totalVnd || 0), 0);
        sumTax = selList.length > 0 ? 0 : shipments.reduce((a, s) => a + Number(s.customsTaxVnd || 0), 0);
        if (selList.length > 0) totalCountLabel = `Đã chọn ${selList.length}/${productGroups.length} mặt hàng`;
      } else {
        selList = shipments.filter(s => activeSelSet.has(String(s.id)));
        const src = selList.length > 0 ? selList : shipments;
        sumQty = src.reduce((a, s) => a + Number(s.totalQuantity || 0), 0);
        sumNet = src.reduce((a, s) => a + Number(s.totalNetWeight ?? s.totalQuantity ?? 0), 0);
        sumGross = src.reduce((a, s) => a + Number(s.totalGrossWeight ?? s.totalQuantity ?? 0), 0);
        sumUsd = src.reduce((a, s) => a + Number(s.totalUsd || 0), 0);
        sumVnd = src.reduce((a, s) => a + Number(s.totalVnd || 0), 0);
        sumTax = src.reduce((a, s) => a + Number(s.customsTaxVnd || 0), 0);
        if (selList.length > 0) totalCountLabel = `Đã chọn ${selList.length}/${shipments.length} lô hàng`;
      }

      foot.innerHTML = `
        <div class="uwx-ledger-metrics">
          <span class="uwx-ledger-metric ${selList.length > 0 ? 'rpt-sel-pill' : ''}">
            ${selList.length > 0 ? '' : 'Kỳ báo cáo: '}<strong>${esc(totalCountLabel)}</strong>
            ${selList.length > 0 ? `<button type="button" id="rptBtnClearSel" class="rpt-clear-sel-btn" title="Bỏ chọn để xem tổng toàn kỳ">× Bỏ chọn</button>` : ''}
          </span>
          <span class="uwx-ledger-metric">SL: <strong>${fmtQty(sumQty)} kg</strong></span>
          <span class="uwx-ledger-metric">Net: <strong>${fmtQty(sumNet)} kg</strong></span>
          <span class="uwx-ledger-metric">Gross: <strong>${fmtQty(sumGross)} kg</strong></span>
          ${sumUsd > 0 ? `<span class="uwx-ledger-metric is-out">USD: <strong>$${fmtUsd(sumUsd)}</strong></span>` : ''}
          ${sumVnd > 0 ? `<span class="uwx-ledger-metric">VNĐ: <strong>${fmtVnd(sumVnd)} ₫</strong></span>` : ''}
          ${sumTax > 0 ? `<span class="uwx-ledger-metric">Thuế HQ: <strong style="color:var(--amis-orange);">${fmtVnd(sumTax)} ₫</strong></span>` : ''}
        </div>
        <div style="font-size:11.5px; color:var(--text-muted);">Tick ô vuông ở đầu dòng để cộng nhanh tổng từng lô / mặt hàng</div>
      `;

      document.getElementById('rptBtnClearSel')?.addEventListener('click', () => {
        activeSelSet.clear();
        renderAll();
      });
    }

    const labelMap = { detailed: 'dòng hàng', 'by-partner': 'đối tác', 'by-product': 'mặt hàng sợi', 'by-shipment': 'lô hàng' };
    renderMisaPagination('rptPaginationBar', {
      total: sliced.total,
      page: state.page,
      pageSize: state.pageSize,
      storageKey: 'xnk_reports_page_size',
      label: labelMap[state.activeTab] || 'bản ghi',
      scrollTarget: '#rptTableScroll',
      onPageChange: (p) => { state.page = p; renderAll(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderAll(); }
    });
  };

  // ── Bind Events ────────────────────────────────────────────────────────────
  document.querySelectorAll('#rptFlowSeg .uwx-seg-item').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#rptFlowSeg .uwx-seg-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.flowMode = btn.getAttribute('data-flow') || 'ALL';
      state.page = 1;
      renderAll();
    });
  });

  document.getElementById('rptBtnToggleCharts')?.addEventListener('click', (e) => {
    state.showCharts = !state.showCharts;
    e.currentTarget.classList.toggle('uwx-btn-primary', state.showCharts);
    renderAll();
  });

  document.querySelectorAll('#rptRankModeSeg .uwx-seg-item').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#rptRankModeSeg .uwx-seg-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.rankChartMode = btn.getAttribute('data-mode') || 'partner';
      renderAll();
    });
  });

  document.getElementById('rptBtnAnalytics')?.addEventListener('click', () => {
    openReportAnalyticsDrawer({
      title: getReportTitle(),
      ...lastComputed
    });
  });

  document.getElementById('rptBtnPricing')?.addEventListener('click', () => {
    window.appNavigateTo?.('pricing-summary');
  });

  const searchIn = document.getElementById('rptSearchInput');
  searchIn?.addEventListener('input', () => { state.keyword = searchIn.value || ''; state.page = 1; renderAll(); });
  document.getElementById('rptBtnClearSearch')?.addEventListener('click', () => {
    if (searchIn) searchIn.value = '';
    state.keyword = '';
    state.page = 1;
    renderAll();
  });

  document.getElementById('rptChannelSelect')?.addEventListener('change', (e) => { state.channelFilter = e.target.value || 'ALL'; state.page = 1; renderAll(); });
  document.getElementById('rptStatusSelect')?.addEventListener('change', (e) => { state.statusFilter = e.target.value || 'ALL'; state.page = 1; renderAll(); });

  const fromEl = document.getElementById('rptDateFrom');
  const toEl = document.getElementById('rptDateTo');
  fromEl?.addEventListener('change', () => { state.dateFrom = fromEl.value || ''; state.preset = ''; state.page = 1; renderAll(); });
  toEl?.addEventListener('change', () => { state.dateTo = toEl.value || ''; state.preset = ''; state.page = 1; renderAll(); });

  document.querySelectorAll('.uwx-preset-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.getAttribute('data-preset');
      if (state.preset === p) {
        state.preset = '';
        state.dateFrom = '';
        state.dateTo = '';
      } else {
        const range = computePresetDateRange(p);
        state.preset = p;
        state.dateFrom = range.from;
        state.dateTo = range.to;
      }
      if (fromEl) fromEl.value = state.dateFrom;
      if (toEl) toEl.value = state.dateTo;
      state.page = 1;
      renderAll();
    });
  });

  document.getElementById('rptBtnReset')?.addEventListener('click', () => {
    Object.assign(state, {
      keyword: '',
      partnerKeys: [],
      productKeys: [],
      channelFilter: 'ALL',
      statusFilter: 'ALL',
      dateFrom: '',
      dateTo: '',
      preset: '',
      page: 1
    });
    if (searchIn) searchIn.value = '';
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';
    ['rptChannelSelect', 'rptStatusSelect'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = 'ALL';
    });
    populateFilterPopovers();
    syncMsTriggers();
    renderAll();
  });

  document.querySelectorAll('#rptViewTabs .rpt-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#rptViewTabs .rpt-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.activeTab = btn.getAttribute('data-tab') || 'detailed';
      state.page = 1;
      renderAll();
    });
  });

  document.getElementById('rptBtnExpandAll')?.addEventListener('click', () => {
    const keys = state.activeTab === 'by-partner'
      ? lastComputed.partnerGroups.map(g => g.key)
      : state.activeTab === 'by-product'
        ? lastComputed.productGroups.map(g => g.key)
        : lastComputed.shipments.map(s => s.id);
    if (state.expandedKeys.size > 0) state.expandedKeys.clear();
    else keys.forEach(k => state.expandedKeys.add(k));
    renderAll();
  });

  document.getElementById('rptBtnExport')?.addEventListener('click', () => {
    exportReportsWorkbook({
      flowMode: state.flowMode,
      periodLabel: getPeriodLabel(),
      ...lastComputed
    });
  });

  document.getElementById('rptBtnPrint')?.addEventListener('click', () => {
    printExecutiveReport({
      title: getReportTitle(),
      periodLabel: getPeriodLabel(),
      activeTab: state.activeTab,
      ...lastComputed
    });
  });

  document.getElementById('rptBtnRefresh')?.addEventListener('click', async () => {
    dataset = await loadTradeDataset(true);
    populateFilterPopovers();
    syncMsTriggers();
    renderAll();
    toast('Đã nạp mới số liệu báo cáo', 'info');
  });

  // Popovers & Column Picker
  const pPop = document.getElementById('rptPartnerMsPop');
  const prPop = document.getElementById('rptProductMsPop');
  const colWrap = document.getElementById('rptColWrap');
  const colPop = document.getElementById('rptColPopover');
  const colList = document.getElementById('rptColList');
  let draftCols = state.cols.map(c => ({ ...c }));

  const renderColDraft = () => {
    if (!colList) return;
    renderDraggableColumnList(colList, draftCols, (fromKey, toKey, insertAfter) => {
      if (!reorderColumnsInPlace(draftCols, fromKey, toKey, insertAfter)) return;
      renderColDraft();
    });
    colList.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      cb.addEventListener('change', () => {
        const checkedCount = draftCols.filter(x => x.visible).length + (cb.checked ? 1 : -1);
        if (!cb.checked && checkedCount < MIN_VISIBLE_COLS) {
          cb.checked = true;
          toast(`Cần hiển thị tối thiểu ${MIN_VISIBLE_COLS} cột`, 'warning');
          return;
        }
        const t = draftCols.find(x => x.key === cb.value);
        if (t) t.visible = cb.checked;
      });
    });
  };

  document.getElementById('rptPartnerMsBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    prPop?.classList.remove('open');
    colPop?.classList.remove('open');
    pPop?.classList.toggle('open');
  });
  document.getElementById('rptProductMsBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    pPop?.classList.remove('open');
    colPop?.classList.remove('open');
    prPop?.classList.toggle('open');
  });
  document.getElementById('rptBtnCols')?.addEventListener('click', (e) => {
    e.stopPropagation();
    pPop?.classList.remove('open');
    prPop?.classList.remove('open');
    draftCols = state.cols.map(c => ({ ...c }));
    renderColDraft();
    colPop?.classList.toggle('open');
  });

  [pPop, prPop, colPop].forEach(el => el?.addEventListener('click', e => e.stopPropagation()));

  document.getElementById('rptBtnResetCols')?.addEventListener('click', () => {
    draftCols = REPORT_DETAIL_COLUMNS.map(c => ({ ...c }));
    renderColDraft();
  });
  document.getElementById('rptBtnApplyCols')?.addEventListener('click', () => {
    state.cols = draftCols.map(c => ({ ...c }));
    saveCols(state.cols, cfg.colStorageKey);
    colPop?.classList.remove('open');
    renderAll();
  });

  const onDocClick = (e) => {
    pPop?.classList.remove('open');
    prPop?.classList.remove('open');
    if (colWrap && !colWrap.contains(e.target)) colPop?.classList.remove('open');
  };
  const onResize = () => {
    if (!state.showCharts || !window.echarts) return;
    ['rptChartMonthly', 'rptChartRanking'].forEach(id => {
      const dom = document.getElementById(id);
      if (dom) window.echarts.getInstanceByDom(dom)?.resize();
    });
  };
  document.addEventListener('click', onDocClick);
  window.addEventListener('resize', onResize);
  reportsCleanupFn = () => {
    document.removeEventListener('click', onDocClick);
    window.removeEventListener('resize', onResize);
    disposeReportCharts();
  };
  window.registerRouteCleanup?.(() => {
    reportsCleanupFn?.();
    reportsCleanupFn = null;
  });

  // Initial Data Load
  try {
    dataset = await loadTradeDataset(false);
    populateFilterPopovers();
    syncMsTriggers();
    renderAll();
  } catch {
    const tbody = document.getElementById('rptTbody');
    if (tbody) tbody.innerHTML = `<tr><td colspan="12" class="uwx-empty-cell" style="color:var(--amis-red);">Không thể nạp dữ liệu báo cáo. Vui lòng thử lại.</td></tr>`;
  }
}

/**
 * IMEX N — Tổng Hợp Lô Nhập / Xuất (/reports-summary)
 * Dedicated executive cross-flow summary module (Import + Export + Customs Tax).
 */
import { renderReports } from './reports.js?v=20261217-4';

export async function renderReportsSummary(container) {
  return renderReports(container, 'reports-summary', {
    pageClass: 'rpt-page-summary',
    badgeLabel: 'Tổng hợp XNK',
    lockedFlow: null,
    partnerNoun: 'Đối tác',
    partnerScope: 'all',
    searchPlaceholder: 'Tìm mã lô XNK, Invoice, TKHQ, SKU sợi, NCC / Khách hàng...',
    colStorageKey: 'xnk_rpt_summary_cols_v1',
    pageSizeKey: 'xnk_rpt_summary_page_size',
    defaultTab: 'by-shipment',
    defaultShowCharts: true
  });
}

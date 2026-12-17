/**
 * IMEX N — Báo Cáo Xuất Khẩu (/reports-export)
 * Dedicated module strictly scoped to Export shipments & Customers (KH).
 */
import { renderReports } from './reports.js?v=20261217-4';

export async function renderReportsExport(container) {
  return renderReports(container, 'reports-export', {
    pageClass: 'rpt-page-export',
    badgeLabel: 'Báo cáo Xuất khẩu',
    lockedFlow: 'Export',
    partnerNoun: 'Khách hàng',
    partnerScope: 'customers',
    searchPlaceholder: 'Tìm mã lô xuất, Invoice, TKHQ, SKU sợi, Khách hàng...',
    colStorageKey: 'xnk_rpt_export_cols_v1',
    pageSizeKey: 'xnk_rpt_export_page_size',
    defaultTab: 'detailed',
    defaultShowCharts: false
  });
}

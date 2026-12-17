/**
 * IMEX N — Báo Cáo Nhập Khẩu (/reports-import)
 * Dedicated module strictly scoped to Import shipments & Suppliers (NCC).
 */
import { renderReports } from './reports.js?v=20261217-4';

export async function renderReportsImport(container) {
  return renderReports(container, 'reports-import', {
    pageClass: 'rpt-page-import',
    badgeLabel: 'Báo cáo Nhập khẩu',
    lockedFlow: 'Import',
    partnerNoun: 'Nhà cung cấp',
    partnerScope: 'suppliers',
    searchPlaceholder: 'Tìm mã lô nhập, Invoice, TKHQ, SKU sợi, Nhà cung cấp...',
    colStorageKey: 'xnk_rpt_import_cols_v1',
    pageSizeKey: 'xnk_rpt_import_page_size',
    defaultTab: 'detailed',
    defaultShowCharts: false
  });
}

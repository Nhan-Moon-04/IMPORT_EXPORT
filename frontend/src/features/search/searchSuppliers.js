/**
 * IMEX N — Tra Cứu Nhà Cung Cấp (/search-suppliers)
 * Dedicated module strictly scoped to Suppliers (NCC) & Import lots.
 */
import { renderSearchCenter } from './search.js';

export async function renderSearchSuppliers(container, initialQuery = '') {
  return renderSearchCenter(container, 'suppliers', initialQuery, {
    pageClass: 'srx-page-suppliers',
    badgeLabel: 'Tra cứu Nhà cung cấp',
    badgeIcon: 'factory',
    lockedTab: 'partners',
    lockedFlow: 'Import',
    partnerNoun: 'Nhà cung cấp',
    partnerScope: 'suppliers',
    searchPlaceholder: 'Tìm tên Nhà cung cấp (NCC), mã lô nhập, Invoice, mã sợi...',
    pageSizeKey: 'xnk_search_suppliers_page_size'
  });
}

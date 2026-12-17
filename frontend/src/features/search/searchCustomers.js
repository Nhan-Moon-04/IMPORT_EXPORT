/**
 * IMEX N — Tra Cứu Khách Hàng (/search-customers)
 * Dedicated module strictly scoped to Customers (KH) & Export lots.
 */
import { renderSearchCenter } from './search.js';

export async function renderSearchCustomers(container, initialQuery = '') {
  return renderSearchCenter(container, 'customers', initialQuery, {
    pageClass: 'srx-page-customers',
    badgeLabel: 'Tra cứu Khách hàng',
    badgeIcon: 'users',
    lockedTab: 'partners',
    lockedFlow: 'Export',
    partnerNoun: 'Khách hàng',
    partnerScope: 'customers',
    searchPlaceholder: 'Tìm tên Khách hàng (KH), mã lô xuất, thị trường, Invoice, mã sợi...',
    pageSizeKey: 'xnk_search_customers_page_size'
  });
}

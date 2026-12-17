/**
 * IMEX N — Tìm Kiếm Tổng Hợp (/search, /search-invoices, /search-customs, /search-containers)
 * Dedicated module for cross-system Shipment & Trade Document lookup.
 */
import { renderSearchCenter } from './search.js';

export async function renderSearchGeneral(container, subType = 'all', initialQuery = '') {
  return renderSearchCenter(container, subType, initialQuery, {
    pageClass: 'srx-page-general',
    badgeLabel: '',
    lockedTab: null,
    lockedFlow: null,
    partnerNoun: 'Đối tác',
    partnerScope: 'all',
    searchPlaceholder: 'Tìm mã lô, Invoice, TKHQ, B/L, hợp đồng, container, số kg hoặc tiền...',
    pageSizeKey: 'xnk_search_general_page_size'
  });
}

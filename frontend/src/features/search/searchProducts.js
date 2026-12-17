/**
 * IMEX N — Tra Cứu Sản Phẩm Sợi (/search-products)
 * Dedicated module strictly focused on Yarn SKU, HS Code & Import/Export history.
 */
import { renderSearchCenter } from './search.js';

export async function renderSearchProducts(container, initialQuery = '') {
  return renderSearchCenter(container, 'products', initialQuery, {
    pageClass: 'srx-page-products',
    badgeLabel: 'Tra cứu Sản phẩm sợi',
    badgeIcon: 'package',
    lockedTab: 'products',
    lockedFlow: null,
    partnerNoun: 'Đối tác',
    partnerScope: 'all',
    searchPlaceholder: 'Tìm mã SKU sợi, tên mặt hàng, HS Code, xuất xứ, quy cách...',
    pageSizeKey: 'xnk_search_products_page_size'
  });
}

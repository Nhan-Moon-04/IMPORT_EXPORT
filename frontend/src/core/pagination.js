/**
 * Shared MISA AMIS Pagination Component
 * Matches layout: Left "Tổng số: X" | Right "Số dòng/trang [20 v] |< < 1 2 3 ... N > >|"
 */

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

export function getMisaPageSize(storageKey, defaultSize = 20) {
  if (!storageKey) return defaultSize;
  const n = parseInt(localStorage.getItem(storageKey) || String(defaultSize), 10);
  return PAGE_SIZE_OPTIONS.includes(n) ? n : defaultSize;
}

export function getMisaPageRange(cur, totalPages) {
  if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1);
  if (cur <= 3) return [1, 2, 3, '…', totalPages];
  if (cur >= totalPages - 2) return [1, '…', totalPages - 2, totalPages - 1, totalPages];
  return [1, '…', cur - 1, cur, cur + 1, '…', totalPages];
}

export function sliceMisaPage(items, page = 1, pageSize = 20) {
  const list = Array.isArray(items) ? items : [];
  const total = list.length;
  const size = Math.max(1, Number(pageSize) || 20);
  const totalPages = Math.max(1, Math.ceil(total / size));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const startIdx = (safePage - 1) * size;
  const pageItems = list.slice(startIdx, startIdx + size);
  const start = total === 0 ? 0 : startIdx + 1;
  const end = Math.min(startIdx + size, total);
  return { page: safePage, pageSize: size, totalPages, total, start, end, pageItems };
}

/**
 * Render MISA AMIS pagination bar into container element or ID.
 * @param {HTMLElement|string} target Container element or element ID
 * @param {Object} opts
 * @param {number} opts.total Total records
 * @param {number} opts.page Current 1-based page
 * @param {number} opts.pageSize Rows per page
 * @param {number[]} [opts.pageSizes] Allowed options
 * @param {string|null} [opts.storageKey] Optional localStorage key for persisting pageSize
 * @param {string} [opts.label] Unit label for tooltip
 * @param {Function} [opts.onPageChange] Callback(newPage)
 * @param {Function} [opts.onPageSizeChange] Callback(newSize)
 * @param {string|HTMLElement} [opts.scrollTarget] Optional scrollable table container to scroll top on page change
 */
export function renderMisaPagination(target, {
  total = 0,
  page = 1,
  pageSize = 20,
  pageSizes = PAGE_SIZE_OPTIONS,
  storageKey = null,
  label = 'bản ghi',
  onPageChange = null,
  onPageSizeChange = null,
  scrollTarget = null
} = {}) {
  const el = typeof target === 'string' ? document.getElementById(target) : target;
  if (!el) return;

  const safeTotal = Math.max(0, Number(total) || 0);
  const size = Math.max(1, Number(pageSize) || 20);
  const totalPages = Math.max(1, Math.ceil(safeTotal / size));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = safeTotal === 0 ? 0 : (safePage - 1) * size + 1;
  const end = Math.min(safePage * size, safeTotal);

  const iconFirst = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 18L12 12L18 6"/><path d="M6 6v12"/></svg>`;
  const iconPrev  = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>`;
  const iconNext  = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`;
  const iconLast  = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18l6-6-6-6"/><path d="M18 6v12"/></svg>`;

  const navHtml = safeTotal > 0 ? (() => {
    let h = `
      <button type="button" class="misa-pg-btn is-nav" data-page="1" ${safePage === 1 ? 'disabled' : ''} title="Trang đầu" aria-label="Trang đầu">${iconFirst}</button>
      <button type="button" class="misa-pg-btn is-nav" data-page="${safePage - 1}" ${safePage === 1 ? 'disabled' : ''} title="Trang trước" aria-label="Trang trước">${iconPrev}</button>
    `;
    getMisaPageRange(safePage, totalPages).forEach(p => {
      if (p === '…') {
        h += `<span class="misa-pg-ellipsis" aria-hidden="true">…</span>`;
      } else {
        h += `<button type="button" class="misa-pg-btn${p === safePage ? ' active' : ''}" data-page="${p}" ${p === safePage ? 'aria-current="page"' : ''}>${p}</button>`;
      }
    });
    h += `
      <button type="button" class="misa-pg-btn is-nav" data-page="${safePage + 1}" ${safePage >= totalPages ? 'disabled' : ''} title="Trang sau" aria-label="Trang sau">${iconNext}</button>
      <button type="button" class="misa-pg-btn is-nav" data-page="${totalPages}" ${safePage >= totalPages ? 'disabled' : ''} title="Trang cuối" aria-label="Trang cuối">${iconLast}</button>
    `;
    return h;
  })() : '';

  const optsList = pageSizes.includes(size) ? pageSizes : [...pageSizes, size].sort((a, b) => a - b);

  el.classList.add('misa-pg-bar');
  el.innerHTML = `
    <div class="misa-pg-info" title="${safeTotal > 0 ? `Đang hiển thị ${start}–${end} trong tổng số ${safeTotal.toLocaleString('vi-VN')} ${label}` : `Không có ${label}`}">
      Tổng số: <strong>${safeTotal.toLocaleString('vi-VN')}</strong>
    </div>
    <div class="misa-pg-right">
      <div class="misa-pg-size">
        <span>Số dòng/trang</span>
        <select class="misa-pg-select" aria-label="Số dòng mỗi trang">
          ${optsList.map(v => `<option value="${v}" ${v === size ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
      </div>
      <div class="misa-pg-controls">${navHtml}</div>
    </div>
  `;

  const sel = el.querySelector('.misa-pg-select');
  sel?.addEventListener('change', (e) => {
    const nextSize = parseInt(e.target.value, 10) || 20;
    if (storageKey) localStorage.setItem(storageKey, String(nextSize));
    if (typeof onPageSizeChange === 'function') onPageSizeChange(nextSize);
  });

  el.querySelectorAll('.misa-pg-btn[data-page]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      const targetPage = parseInt(btn.dataset.page, 10);
      if (Number.isNaN(targetPage) || targetPage === safePage) return;
      if (scrollTarget) {
        const sc = typeof scrollTarget === 'string' ? document.querySelector(scrollTarget) : scrollTarget;
        sc?.scrollTo?.({ top: 0 });
      }
      if (typeof onPageChange === 'function') onPageChange(targetPage);
    });
  });
}

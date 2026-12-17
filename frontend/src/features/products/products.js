/**
 * IMEX N — Danh Mục Sản Phẩm Sợi (/products)
 * Built on the Canonical Master Data Workspace (.uwx-*) UI Standard.
 * Zero top KPI clutter · Full-height sheet · Instant Yarn/Origin filter · Excel export · Full CRUD.
 */
import { api, showToast, showConfirm, openDrawer } from "../../core/api.js";
import { HS_CODE_DATA } from "./hsCodes.js";
import { getMisaPageSize, renderMisaPagination } from "../../core/pagination.js";
import { getCountriesCatalog, syncCountriesFromPartners, registerCountry, normalizeCountryName } from "../../core/tradeConfig.js";

// ─── Column Schema ────────────────────────────────────────────────────────────
const DEFAULT_COLUMNS = [
  { key: 'sku',             label: 'Mã SKU',             visible: true,  sortable: true  },
  { key: 'name',            label: 'Tên hàng hóa',       visible: true,  sortable: true  },
  { key: 'nameVi',          label: 'Tên khai báo hải quan', visible: true, sortable: true },
  { key: 'spec',            label: 'Quy cách sợi',       visible: true,  sortable: true  },
  { key: 'productGroup',    label: 'Nhóm hàng',          visible: true,  sortable: true  },
  { key: 'hsCode',          label: 'Mã HS',              visible: true,  sortable: true  },
  { key: 'unit',            label: 'ĐVT',                visible: true,  sortable: false },
  { key: 'countryOfOrigin', label: 'Xuất xứ',            visible: true,  sortable: true  },
  { key: 'manufacturer',    label: 'Nhà sản xuất',       visible: false, sortable: true  },
  { key: 'notes',           label: 'Ghi chú',            visible: false, sortable: false },
];

const COL_STORAGE_KEY = 'xnk_products_cols_v2';

function loadSavedColumns() {
  try {
    const raw = localStorage.getItem(COL_STORAGE_KEY);
    if (!raw) return DEFAULT_COLUMNS.map(c => ({ ...c }));
    const savedMap = JSON.parse(raw);
    return DEFAULT_COLUMNS.map(c => ({
      ...c,
      visible: typeof savedMap[c.key] === 'boolean' ? savedMap[c.key] : c.visible
    }));
  } catch {
    return DEFAULT_COLUMNS.map(c => ({ ...c }));
  }
}

function saveColumnsState(cols) {
  try {
    const map = {};
    cols.forEach(c => { map[c.key] = c.visible; });
    localStorage.setItem(COL_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

// ─── Module State ─────────────────────────────────────────────────────────────
let productsList   = [];
let filteredList   = [];
let selectedIds    = new Set();
let sortCol        = 'sku';
let sortDir        = 'asc';
let yarnFilter     = 'ALL'; // 'ALL' | 'FDY' | 'DTY' | 'POY'
let originFilter   = '';
let columns        = loadSavedColumns();
let pageSize       = getMisaPageSize('xnk_products_page_size', 20);
let pageCurrent    = 1;
let docClickCleanup = null;

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatSpec(p) {
  const s = p?.specification || {};
  if (!s.yarnType && !s.denierCount) return '';
  const parts = [];
  if (s.yarnType) parts.push(s.yarnType);
  const denFil = [s.denierCount, s.filamentCount ? `${s.filamentCount}F` : ''].filter(Boolean).join('/');
  if (denFil) parts.push(denFil);
  if (s.sDorTBR) {
    const shortOptic = s.sDorTBR.includes('Semi Dull') ? 'SD'
      : s.sDorTBR.includes('Bright') ? 'BR'
      : s.sDorTBR.includes('Full Dull') ? 'FD'
      : s.sDorTBR;
    parts.push(shortOptic);
  }
  return parts.join(' · ');
}

// ─── Entry Point ──────────────────────────────────────────────────────────────
export async function renderProducts(container) {
  if (typeof docClickCleanup === 'function') {
    docClickCleanup();
    docClickCleanup = null;
  }

  selectedIds.clear();
  sortCol = 'sku';
  sortDir = 'asc';
  yarnFilter = 'ALL';
  originFilter = '';
  pageCurrent = 1;

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- UNIFIED COMMAND & FILTER BAR -->
      <div class="uwx-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="btnProductAdd" class="uwx-btn uwx-btn-primary">
            <i data-lucide="plus"></i>
            <span>Thêm mặt hàng</span>
          </button>

          <span id="prodSelectionChip" class="uwx-sel-chip" style="display:none;">
            <span id="prodSelectionText">1 đã chọn</span>
            <button type="button" id="btnClearProdSelection" title="Bỏ chọn" aria-label="Bỏ chọn">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </span>

          <button type="button" id="btnProductEdit" class="uwx-btn" disabled title="Chỉnh sửa mặt hàng đang chọn">
            <i data-lucide="pencil"></i>
            <span>Sửa</span>
          </button>

          <button type="button" id="btnProductHistory" class="uwx-btn" disabled title="Xem lịch sử nhập/xuất của mặt hàng">
            <i data-lucide="history"></i>
            <span>Lịch sử GD</span>
          </button>

          <button type="button" id="btnProductDelete" class="uwx-btn uwx-btn-danger" disabled title="Xóa mặt hàng đang chọn">
            <i data-lucide="trash-2"></i>
            <span>Xóa</span>
          </button>
        </div>

        <div class="uwx-tb-right">
          <!-- Segmented Yarn Type Filter -->
          <div class="uwx-seg" role="group" aria-label="Lọc nhanh loại sợi">
            <button type="button" class="uwx-seg-item active" data-yarn="ALL">Tất cả</button>
            <button type="button" class="uwx-seg-item" data-yarn="FDY">FDY</button>
            <button type="button" class="uwx-seg-item" data-yarn="DTY">DTY</button>
            <button type="button" class="uwx-seg-item" data-yarn="POY">POY</button>
          </div>

          <!-- Origin Filter -->
          <select id="prodOriginFilter" class="uwx-select" aria-label="Lọc theo nước xuất xứ">
            <option value="">Tất cả xuất xứ</option>
          </select>

          <!-- Search Input -->
          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="productSearchInput" placeholder="Tìm mã SKU, tên sợi, mã HS…" aria-label="Tìm mã SKU, tên sợi, mã HS" autocomplete="off">
            <button type="button" id="btnClearProdSearch" class="uwx-search-clear" title="Xóa từ khóa" aria-label="Xóa từ khóa tìm kiếm">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <!-- Export Excel -->
          <button type="button" id="btnProductExportExcel" class="uwx-btn" title="Xuất danh mục sản phẩm ra tệp Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span>Xuất Excel</span>
          </button>

          <!-- Refresh -->
          <button type="button" id="btnProductRefresh" class="uwx-btn uwx-btn-icon" title="Làm mới dữ liệu" aria-label="Làm mới danh mục sản phẩm">
            <i data-lucide="refresh-cw"></i>
          </button>

          <!-- Column Picker -->
          <div class="uwx-col-wrap" id="colPickerWrap">
            <button type="button" id="btnColPicker" class="uwx-btn uwx-btn-icon" title="Tùy chỉnh cột hiển thị (tối thiểu 3 cột)" aria-label="Tùy chỉnh cột hiển thị">
              <i data-lucide="sliders-horizontal"></i>
            </button>
            <div class="uwx-col-popover" id="colDropdown">
              <div class="uwx-col-head">Cột hiển thị (tối thiểu 3)</div>
              <div class="uwx-col-list" id="colCheckList"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="btnResetCols">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="btnApplyCols">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- FULL-HEIGHT DATA TABLE -->
      <div class="uwx-table-scroll">
        <table class="uwx-table" id="productsTable">
          <thead id="productsThead"></thead>
          <tbody id="productsTbody">
            <tr>
              <td colspan="12" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">Đang tải danh mục mặt hàng sợi…</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- QUIET 1-LINE CATALOG LEDGER SUMMARY -->
      <div class="uwx-ledger-foot" id="prodLedgerFoot"></div>

      <!-- PAGINATION BAR -->
      <div id="productsPaginationBar"></div>
    </div>
  `;

  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
  setupEvents();
  renderColumnHeader();
  await loadProductsData();
}

// ─── Data Loading & Filtering ─────────────────────────────────────────────────
async function loadProductsData() {
  try {
    const res = await api.get("/api/products?pageSize=500");
    productsList = res?.data?.items || [];
    const validIds = new Set(productsList.map(p => p.id));
    for (const id of [...selectedIds]) {
      if (!validIds.has(id)) selectedIds.delete(id);
    }
    populateOriginFilter();
    applyFilterAndSort(false);
    updateToolbarState();
  } catch {}
}

function populateOriginFilter() {
  const sel = document.getElementById("prodOriginFilter");
  if (!sel) return;
  const prev = originFilter;
  const origins = Array.from(new Set(productsList.map(p => (p.countryOfOrigin || '').trim()).filter(Boolean))).sort();
  sel.innerHTML = `<option value="">Tất cả xuất xứ</option>` +
    origins.map(o => `<option value="${esc(o)}" ${o === prev ? 'selected' : ''}>${esc(o)}</option>`).join('');
}

function applyFilterAndSort(resetPage = true) {
  const q = (document.getElementById("productSearchInput")?.value || "").toLowerCase().trim();

  filteredList = productsList.filter(p => {
    const s = p.specification || {};
    if (yarnFilter !== 'ALL' && (s.yarnType || '').toUpperCase() !== yarnFilter) return false;
    if (originFilter && (p.countryOfOrigin || '').trim() !== originFilter) return false;
    if (!q) return true;
    return (
      (p.sku || '').toLowerCase().includes(q) ||
      (p.name || '').toLowerCase().includes(q) ||
      (p.nameVi || '').toLowerCase().includes(q) ||
      (p.nameEn || '').toLowerCase().includes(q) ||
      (p.hsCode || '').toLowerCase().includes(q) ||
      (p.productGroup || '').toLowerCase().includes(q) ||
      (p.manufacturer || '').toLowerCase().includes(q)
    );
  });

  if (sortCol) {
    filteredList.sort((a, b) => {
      const va = String(getCellValue(a, sortCol) || '').toLowerCase();
      const vb = String(getCellValue(b, sortCol) || '').toLowerCase();
      const cmp = va.localeCompare(vb, 'vi', { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }

  if (resetPage) pageCurrent = 1;
  const maxPage = Math.max(1, Math.ceil(filteredList.length / pageSize));
  if (pageCurrent > maxPage) pageCurrent = maxPage;

  renderTable();
  updateToolbarState();
}

function getCellValue(p, colKey) {
  switch (colKey) {
    case 'sku':             return p.sku || '';
    case 'name':            return p.name || '';
    case 'nameVi':          return p.nameVi || '';
    case 'spec':            return formatSpec(p);
    case 'productGroup':    return p.productGroup || '';
    case 'hsCode':          return p.hsCode || '';
    case 'unit':            return p.unit || '';
    case 'countryOfOrigin': return p.countryOfOrigin || '';
    case 'manufacturer':    return p.manufacturer || '';
    case 'notes':           return p.notes || '';
    default:                return '';
  }
}

// ─── Table Rendering ──────────────────────────────────────────────────────────
function getSortSVG(col) {
  if (sortCol !== col) {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 15l5 5 5-5"/><path d="M7 9l5-5 5 5"/></svg>`;
  }
  return sortDir === 'asc'
    ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"/></svg>`
    : `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>`;
}

function renderColumnHeader() {
  const thead = document.getElementById("productsThead");
  if (!thead) return;

  const visibleCols = columns.filter(c => c.visible);

  thead.innerHTML = `
    <tr>
      <th class="uwx-col-check">
        <input type="checkbox" id="checkAllProducts" title="Chọn tất cả trang này">
      </th>
      ${visibleCols.map(col => `
        <th class="${col.sortable ? 'is-sortable' : ''}" data-col="${col.key}">
          <span class="uwx-th-content">
            <span>${esc(col.label)}</span>
            ${col.sortable ? `<span class="uwx-sort-ind ${sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(col.key)}</span>` : ''}
          </span>
        </th>
      `).join('')}
      <th class="uwx-col-actions">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll("th.is-sortable").forEach(th => {
    th.addEventListener("click", () => {
      const col = th.dataset.col;
      if (sortCol === col) {
        sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        sortCol = col;
        sortDir = 'asc';
      }
      renderColumnHeader();
      applyFilterAndSort(false);
    });
  });

  document.getElementById("checkAllProducts")?.addEventListener("change", (e) => {
    const pageItems = getCurrentPageItems();
    if (e.target.checked) {
      pageItems.forEach(p => selectedIds.add(p.id));
    } else {
      pageItems.forEach(p => selectedIds.delete(p.id));
    }
    renderTable();
    updateToolbarState();
  });
}

function getCurrentPageItems() {
  const start = (pageCurrent - 1) * pageSize;
  return filteredList.slice(start, start + pageSize);
}

function renderTable() {
  const tbody = document.getElementById("productsTbody");
  if (!tbody) return;

  const items = getCurrentPageItems();
  const visibleCols = columns.filter(c => c.visible);

  if (items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${visibleCols.length + 2}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <span class="uwx-empty-title">Không tìm thấy mặt hàng sợi phù hợp</span>
            <span class="uwx-empty-sub">Thử thay đổi bộ lọc loại sợi, xuất xứ hoặc từ khóa tìm kiếm</span>
          </div>
        </td>
      </tr>
    `;
    renderProductsLedgerFoot();
    renderPagination();
    syncCheckAll();
    return;
  }

  tbody.innerHTML = items.map(p => {
    const specStr = formatSpec(p);
    const isSelected = selectedIds.has(p.id);
    const subMeta = p.nameEn && p.nameEn !== p.name ? p.nameEn : (p.manufacturer || '');

    const cells = visibleCols.map(col => {
      switch (col.key) {
        case 'sku':
          return `<td><button type="button" class="uwx-code-btn" data-edit-id="${esc(p.id)}" title="Mở chi tiết & chỉnh sửa">${esc(p.sku || '')}</button></td>`;
        case 'name':
          return `
            <td>
              <div class="uwx-primary-stack prod-name-full" title="${esc(p.name || '')}">
                <span class="uwx-primary-title">${esc(p.name || '')}</span>
                ${subMeta ? `<span class="uwx-primary-sub">${esc(subMeta)}</span>` : ''}
              </div>
            </td>
          `;
        case 'nameVi':
          return `<td title="${esc(p.nameVi || '')}">${p.nameVi ? `<div class="uwx-decl-clamp">${esc(p.nameVi)}</div>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'spec':
          return `<td>${specStr ? `<span class="uwx-spec-badge">${esc(specStr)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'productGroup':
          return `<td>${p.productGroup ? `<span class="prod-group-text">${esc(p.productGroup)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'hsCode':
          return `<td>${p.hsCode ? `<span class="uwx-mono-text">${esc(p.hsCode)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'unit':
          return `<td><span class="prod-unit-badge">${esc(p.unit || 'kg')}</span></td>`;
        case 'countryOfOrigin':
          return `<td>${p.countryOfOrigin ? `<span class="prod-origin-pill">${esc(p.countryOfOrigin)}</span>` : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'manufacturer':
          return `<td>${p.manufacturer ? esc(p.manufacturer) : '<span class="uwx-muted-dash">—</span>'}</td>`;
        case 'notes':
          return `<td class="prod-notes-cell" title="${esc(p.notes || '')}">${p.notes ? esc(p.notes) : '<span class="uwx-muted-dash">—</span>'}</td>`;
        default:
          return `<td></td>`;
      }
    }).join('');

    return `
      <tr data-id="${esc(p.id)}" class="${isSelected ? 'is-selected' : ''}">
        <td class="uwx-col-check">
          <input type="checkbox" class="row-checkbox" value="${esc(p.id)}" ${isSelected ? 'checked' : ''}>
        </td>
        ${cells}
        <td class="uwx-col-actions">
          <div class="uwx-action-group">
            <button type="button" class="uwx-icon-btn" data-hist-id="${esc(p.id)}" title="Lịch sử giao dịch" aria-label="Xem lịch sử giao dịch ${esc(p.sku || '')}">
              <i data-lucide="history"></i>
            </button>
            <button type="button" class="uwx-icon-btn" data-edit-id="${esc(p.id)}" title="Chỉnh sửa" aria-label="Chỉnh sửa ${esc(p.sku || '')}">
              <i data-lucide="pencil"></i>
            </button>
            <button type="button" class="uwx-icon-btn is-danger" data-del-id="${esc(p.id)}" title="Xóa" aria-label="Xóa ${esc(p.sku || '')}">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
  renderProductsLedgerFoot();
  renderPagination();
  syncCheckAll();

  // Row interactions
  tbody.querySelectorAll("tr[data-id]").forEach(tr => {
    tr.addEventListener("click", (e) => {
      if (e.target.closest("button") || e.target.type === 'checkbox') return;
      toggleSelect(tr.dataset.id);
    });
    tr.addEventListener("dblclick", (e) => {
      if (e.target.closest("button") || e.target.type === 'checkbox') return;
      openProductForm(tr.dataset.id);
    });
  });

  tbody.querySelectorAll(".row-checkbox").forEach(cb => {
    cb.addEventListener("change", (e) => {
      e.stopPropagation();
      const id = cb.value;
      if (cb.checked) selectedIds.add(id);
      else selectedIds.delete(id);
      cb.closest("tr")?.classList.toggle("is-selected", cb.checked);
      updateToolbarState();
      syncCheckAll();
    });
  });

  tbody.querySelectorAll("[data-edit-id]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openProductForm(btn.getAttribute("data-edit-id"));
    });
  });

  tbody.querySelectorAll("[data-hist-id]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      viewHistory(btn.getAttribute("data-hist-id"));
    });
  });

  tbody.querySelectorAll("[data-del-id]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteProduct(btn.getAttribute("data-del-id"));
    });
  });
}

function toggleSelect(id) {
  if (selectedIds.has(id) && selectedIds.size === 1) {
    selectedIds.clear();
  } else {
    selectedIds.clear();
    selectedIds.add(id);
  }
  renderTable();
  updateToolbarState();
}

function syncCheckAll() {
  const chk = document.getElementById("checkAllProducts");
  if (!chk) return;
  const pageItems = getCurrentPageItems();
  chk.checked = pageItems.length > 0 && pageItems.every(p => selectedIds.has(p.id));
  chk.indeterminate = !chk.checked && pageItems.some(p => selectedIds.has(p.id));
}

function updateToolbarState() {
  const count = selectedIds.size;
  const hasAny = count >= 1;
  const hasSingle = count === 1;
  document.getElementById("btnProductEdit")?.toggleAttribute("disabled", !hasSingle);
  document.getElementById("btnProductHistory")?.toggleAttribute("disabled", !hasSingle);

  const delBtn = document.getElementById("btnProductDelete");
  if (delBtn) {
    delBtn.toggleAttribute("disabled", !hasAny);
    const labelSpan = delBtn.querySelector("span");
    if (labelSpan) labelSpan.textContent = count > 1 ? `Xóa (${count})` : "Xóa";
  }

  const chip = document.getElementById("prodSelectionChip");
  const chipText = document.getElementById("prodSelectionText");
  if (chip && chipText) {
    chip.style.display = hasAny ? 'inline-flex' : 'none';
    chipText.textContent = `${count} đã chọn`;
  }
}

function renderProductsLedgerFoot() {
  const foot = document.getElementById("prodLedgerFoot");
  if (!foot) return;
  const countByType = (t) => filteredList.filter(p => (p.specification?.yarnType || '').toUpperCase() === t).length;
  const fdyCnt = countByType('FDY');
  const dtyCnt = countByType('DTY');
  const poyCnt = countByType('POY');
  const hsReady = filteredList.filter(p => Boolean((p.hsCode || '').trim())).length;

  foot.innerHTML = `
    <div class="uwx-ledger-metrics">
      <span class="uwx-ledger-metric is-in">Hiển thị: <strong>${filteredList.length}</strong> / ${productsList.length} mặt hàng</span>
      <span class="uwx-ledger-metric">FDY: <strong>${fdyCnt}</strong></span>
      <span class="uwx-ledger-metric">DTY: <strong>${dtyCnt}</strong></span>
      <span class="uwx-ledger-metric">POY: <strong>${poyCnt}</strong></span>
      <span class="uwx-ledger-metric is-out">Đã gắn mã HS: <strong>${hsReady}/${filteredList.length}</strong></span>
    </div>
    <span style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp vào dòng hoặc nhấn mã SKU để chỉnh sửa</span>
  `;
}

function renderPagination() {
  renderMisaPagination('productsPaginationBar', {
    total: filteredList.length,
    page: pageCurrent,
    pageSize,
    storageKey: 'xnk_products_page_size',
    label: 'mặt hàng',
    scrollTarget: '.uwx-table-scroll',
    onPageChange: (p) => { pageCurrent = p; renderTable(); },
    onPageSizeChange: (sz) => { pageSize = sz; pageCurrent = 1; renderTable(); }
  });
}

// ─── Column Picker & Events ───────────────────────────────────────────────────
function openColPicker() {
  const list = document.getElementById("colCheckList");
  if (!list) return;
  list.innerHTML = columns.map((col, i) => `
    <label class="uwx-col-option">
      <input type="checkbox" data-idx="${i}" ${col.visible ? 'checked' : ''}>
      <span>${esc(col.label)}</span>
    </label>
  `).join('');

  list.querySelectorAll("input[type=checkbox]").forEach(cb => {
    cb.addEventListener("change", () => {
      if (list.querySelectorAll("input[type=checkbox]:checked").length < 3) {
        cb.checked = true;
        showToast("Ràng buộc hiển thị: Cần giữ lại ít nhất 3 cột dữ liệu", "warning");
      }
    });
  });
}

function exportProductsExcel() {
  if (!filteredList.length) {
    showToast("Không có dữ liệu mặt hàng để xuất", "warning");
    return;
  }
  const rows = filteredList.map((p, idx) => {
    const s = p.specification || {};
    return {
      "STT": idx + 1,
      "Mã SKU": p.sku || '',
      "Tên hàng hóa": p.name || '',
      "Tên khai báo tờ khai (VN)": p.nameVi || '',
      "Tên tiếng Anh": p.nameEn || '',
      "Loại sợi": s.yarnType || '',
      "Denier": s.denierCount || '',
      "Filament": s.filamentCount || '',
      "Độ bóng": s.sDorTBR || '',
      "Nhóm hàng": p.productGroup || '',
      "Mã HS": p.hsCode || '',
      "ĐVT": p.unit || 'kg',
      "Xuất xứ": p.countryOfOrigin || '',
      "Nhà sản xuất": p.manufacturer || '',
      "Ghi chú": p.notes || ''
    };
  });

  if (typeof XLSX !== 'undefined') {
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DanhMucSoi");
    XLSX.writeFile(wb, `Danh_Muc_San_Pham_Soi_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast(`Đã xuất ${rows.length} mặt hàng ra tệp Excel`, "success");
  }
}

function setupEvents() {
  document.getElementById("btnProductRefresh")?.addEventListener("click", async () => {
    await loadProductsData();
    showToast("Đã làm mới danh mục sản phẩm", "info");
  });

  document.getElementById("btnProductAdd")?.addEventListener("click", () => openProductForm(null));

  document.getElementById("btnProductEdit")?.addEventListener("click", () => {
    const id = [...selectedIds][0];
    if (id) openProductForm(id);
  });

  document.getElementById("btnProductDelete")?.addEventListener("click", () => {
    const ids = [...selectedIds];
    if (ids.length === 1) deleteProduct(ids[0]);
    else if (ids.length > 1) deleteSelectedProducts(ids);
  });

  document.getElementById("btnProductHistory")?.addEventListener("click", () => {
    const id = [...selectedIds][0];
    if (id) viewHistory(id);
  });

  document.getElementById("btnClearProdSelection")?.addEventListener("click", () => {
    selectedIds.clear();
    renderTable();
    updateToolbarState();
  });

  // Segmented Yarn Type Filter
  document.querySelectorAll("[data-yarn]").forEach(btn => {
    btn.addEventListener("click", () => {
      yarnFilter = btn.getAttribute("data-yarn") || 'ALL';
      document.querySelectorAll("[data-yarn]").forEach(b => b.classList.toggle("active", b === btn));
      applyFilterAndSort(true);
    });
  });

  // Origin Filter
  document.getElementById("prodOriginFilter")?.addEventListener("change", (e) => {
    originFilter = e.target.value;
    applyFilterAndSort(true);
  });

  // Search Input + Clear button
  const searchInp = document.getElementById("productSearchInput");
  const clearSearchBtn = document.getElementById("btnClearProdSearch");
  const syncClear = () => {
    clearSearchBtn?.classList.toggle("visible", Boolean(searchInp?.value.trim()));
  };
  let prodSearchTimer = null;
  searchInp?.addEventListener("input", () => {
    syncClear();
    clearTimeout(prodSearchTimer);
    prodSearchTimer = setTimeout(() => applyFilterAndSort(true), 160);
  });
  clearSearchBtn?.addEventListener("click", () => {
    if (searchInp) searchInp.value = '';
    syncClear();
    applyFilterAndSort(true);
    searchInp?.focus();
  });

  document.getElementById("btnProductExportExcel")?.addEventListener("click", exportProductsExcel);

  // Column picker popover
  const btnColPicker = document.getElementById("btnColPicker");
  const colDropdown  = document.getElementById("colDropdown");
  btnColPicker?.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = !colDropdown?.classList.contains("open");
    colDropdown?.classList.toggle("open", willOpen);
    if (willOpen) openColPicker();
  });

  const onOutsideClick = (e) => {
    if (!document.getElementById("colPickerWrap")?.contains(e.target)) {
      colDropdown?.classList.remove("open");
    }
  };
  document.addEventListener("click", onOutsideClick);
  docClickCleanup = () => document.removeEventListener("click", onOutsideClick);

  document.getElementById("btnApplyCols")?.addEventListener("click", () => {
    document.querySelectorAll("#colCheckList input[type=checkbox]").forEach(cb => {
      columns[parseInt(cb.dataset.idx, 10)].visible = cb.checked;
    });
    saveColumnsState(columns);
    colDropdown?.classList.remove("open");
    renderColumnHeader();
    renderTable();
  });

  document.getElementById("btnResetCols")?.addEventListener("click", () => {
    columns = DEFAULT_COLUMNS.map(c => ({ ...c }));
    saveColumnsState(columns);
    openColPicker();
  });

  // Legacy global callbacks safety
  window.xnkViewHistory   = (id) => viewHistory(id);
  window.xnkEditProduct   = (id) => openProductForm(id);
  window.xnkDeleteProduct = (id) => deleteProduct(id);
}

// ─── CRUD Slide-Over Drawer ───────────────────────────────────────────────────
async function loadSyncedCountries() {
  try {
    const [supRes, custRes] = await Promise.all([
      api.get('/api/suppliers?pageSize=200').catch(() => ({ data: [] })),
      api.get('/api/customers?pageSize=200').catch(() => ({ data: [] }))
    ]);
    const sups = supRes?.data?.items || supRes?.data || [];
    const custs = custRes?.data?.items || custRes?.data || [];
    return syncCountriesFromPartners([...sups, ...custs]);
  } catch {
    return getCountriesCatalog();
  }
}

async function openProductForm(id) {
  let p = null;
  if (id) {
    p = productsList.find(x => x.id === id);
    if (!p) {
      const res = await api.get(`/api/products/${id}`);
      p = res.data;
    }
  }

  const countryCatalog = await loadSyncedCountries();

  const isEdit = !!p;
  const spec   = p?.specification || {};

  const curHs = p?.hsCode || '';
  const hsOpts = HS_CODE_DATA.map(h => {
    const short = h.description.length > 72 ? h.description.slice(0, 72) + '…' : h.description;
    return `<option value="${esc(h.code)}" ${h.code === curHs ? 'selected' : ''}>${esc(h.code)} — ${esc(short)}</option>`;
  }).join('');
  const hsMissing = curHs && !HS_CODE_DATA.some(h => h.code === curHs)
    ? `<option value="${esc(curHs)}" selected>${esc(curHs)} (mã HS tùy chỉnh)</option>` : '';

  const curOrigin = normalizeCountryName(p?.countryOfOrigin || '') || 'China';
  const originExtra = countryCatalog.some(o => o.code.toLowerCase() === curOrigin.toLowerCase())
    ? '' : `<option value="${esc(curOrigin)}" selected>${esc(curOrigin)}</option>`;
  const originOpts = countryCatalog.map(o =>
    `<option value="${esc(o.code)}" ${o.code.toLowerCase() === curOrigin.toLowerCase() ? 'selected' : ''}>${esc(o.label)}</option>`).join('') + originExtra;

  const curUnit = p?.unit || 'kg';
  const unitExtra = curUnit === 'kg' ? '' : `<option value="${esc(curUnit)}" selected>${esc(curUnit)}</option>`;

  const titleHtml = `<span class="sdw-badge">Danh mục sợi</span><span>${isEdit ? `Chỉnh sửa mặt hàng: <strong style="font-family:var(--font-mono);">${esc(p.sku)}</strong>` : 'Thêm mới mặt hàng sợi'}</span>`;

  const bodyHtml = `
    <form id="productModalForm" class="sdw-form" autocomplete="off">
      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">Thông tin định danh &amp; Hải quan</span>
          <span class="sdw-section-sub">Mã SKU, tên thương mại và tên khai báo tờ khai</span>
        </div>
        <div class="sdw-grid-2" style="margin-bottom:12px;">
          <div class="sdw-field">
            <label class="sdw-label required">Mã SKU / Mã sản phẩm</label>
            <input type="text" id="pSku" class="sdw-input" required value="${esc(p?.sku || '')}" placeholder="VD: YARN-FDY-10036" style="font-family:var(--font-mono); font-weight:600;">
          </div>
          <div class="sdw-field">
            <label class="sdw-label required">Tên hàng hóa thương mại</label>
            <input type="text" id="pName" class="sdw-input" required value="${esc(p?.name || '')}" placeholder="VD: Sợi Polyester FDY 100D/36F Semi Dull">
          </div>
        </div>
        <div class="sdw-field" style="margin-bottom:12px;">
          <label class="sdw-label">Tên khai báo trên Tờ khai Hải quan (Tiếng Việt)</label>
          <textarea id="pNameVi" class="sdw-textarea" rows="2" placeholder="VD: Sợi filament tổng hợp từ polyeste, dạng DTY 75D/36F Semi Dull, mới 100%">${esc(p?.nameVi || '')}</textarea>
        </div>
        <div class="sdw-grid-2" style="margin-bottom:12px;">
          <div class="sdw-field">
            <label class="sdw-label">Tên tiếng Anh (Invoice / Packing List)</label>
            <input type="text" id="pNameEn" class="sdw-input" value="${esc(p?.nameEn || '')}" placeholder="Polyester Fully Drawn Yarn 100D/36F">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Nhóm hàng hóa</label>
            <input type="text" id="pGroup" class="sdw-input" value="${esc(p?.productGroup || '')}" placeholder="VD: Sợi dệt thoi, Sợi dệt kim">
          </div>
        </div>
        <div class="sdw-field" style="margin-bottom:12px;">
          <label class="sdw-label">Mã HS Code (tham chiếu Biểu thuế)</label>
          <select id="pHsCode" class="sdw-select">
            <option value="">-- Chọn mã HS từ biểu thuế --</option>
            ${hsMissing}${hsOpts}
          </select>
          <div id="pHsHint" class="sdw-hint"></div>
        </div>
        <div class="sdw-grid-2" style="margin-bottom:12px;">
          <div class="sdw-field">
            <label class="sdw-label required">Đơn vị tính</label>
            <select id="pUnit" class="sdw-select" required>
              <option value="kg" ${curUnit === 'kg' ? 'selected' : ''}>kg</option>${unitExtra}
            </select>
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Nước xuất xứ</label>
            <select id="pOrigin" class="sdw-select">${originOpts}</select>
          </div>
        </div>
        <div class="sdw-grid-2">
          <div class="sdw-field">
            <label class="sdw-label">Nhà sản xuất</label>
            <input type="text" id="pManufacturer" class="sdw-input" value="${esc(p?.manufacturer || '')}" placeholder="Tên nhà máy sản xuất">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Ghi chú nội bộ</label>
            <input type="text" id="pNotes" class="sdw-input" value="${esc(p?.notes || '')}" placeholder="Lưu ý quy cách, mã đối chiếu...">
          </div>
        </div>
      </div>

      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">Thông số kỹ thuật sợi</span>
          <span class="sdw-section-sub">Cấu trúc sợi, đóng gói và tiêu chuẩn chất lượng</span>
        </div>
        <div class="sdw-grid-3" style="margin-bottom:12px;">
          <div class="sdw-field">
            <label class="sdw-label">Loại sợi (Yarn Type)</label>
            <select id="pYarnType" class="sdw-select">
              <option value="FDY"  ${spec.yarnType === 'FDY'  ? 'selected' : ''}>FDY — Fully Drawn Yarn</option>
              <option value="DTY"  ${spec.yarnType === 'DTY'  ? 'selected' : ''}>DTY — Drawn Textured Yarn</option>
              <option value="POY"  ${spec.yarnType === 'POY'  ? 'selected' : ''}>POY — Partially Oriented Yarn</option>
              <option value="PHTY" ${spec.yarnType === 'PHTY' ? 'selected' : ''}>PHTY</option>
              <option value="Khac" ${spec.yarnType === 'Khac' ? 'selected' : ''}>Khác</option>
            </select>
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Chỉ số Denier</label>
            <input type="text" id="pDenier" class="sdw-input" value="${esc(spec.denierCount || '')}" placeholder="75D, 100D, 150D">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Số Filament</label>
            <input type="number" id="pFilament" class="sdw-input" value="${spec.filamentCount || ''}" placeholder="36, 48, 72">
          </div>
        </div>
        <div class="sdw-grid-3" style="margin-bottom:12px;">
          <div class="sdw-field">
            <label class="sdw-label">Độ bóng quang học</label>
            <select id="pSdOrTbr" class="sdw-select">
              <option value="Semi Dull (SD)" ${spec.sDorTBR?.includes('Semi Dull') ? 'selected' : ''}>Semi Dull (SD — Bán mờ)</option>
              <option value="Bright (BR)"    ${spec.sDorTBR?.includes('Bright')    ? 'selected' : ''}>Bright (BR — Bóng)</option>
              <option value="Full Dull (FD)" ${spec.sDorTBR?.includes('Full Dull') ? 'selected' : ''}>Full Dull (FD — Mờ hoàn toàn)</option>
            </select>
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Màu sắc</label>
            <input type="text" id="pColor" class="sdw-input" value="${esc(spec.color || 'Raw White')}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Độ xoắn (TPM)</label>
            <input type="text" id="pTpm" class="sdw-input" value="${esc(spec.tpm || '0')}">
          </div>
        </div>
        <div class="sdw-grid-2" style="margin-bottom:12px;">
          <div class="sdw-field">
            <label class="sdw-label">Quy cách đóng gói</label>
            <input type="text" id="pPackaging" class="sdw-input" value="${esc(spec.packagingType || 'Carton (6 bobbins/carton)')}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label" for="pWeightUnit" style="display:inline-flex; align-items:center; gap:5px;">
              <span>Trọng lượng mỗi cuộn/cone (kg)</span>
              <span class="prod-locked-pill">Tạm khóa</span>
            </label>
            <input type="number" step="0.01" id="pWeightUnit" class="sdw-input prod-locked-input" value="${spec.weightPerUnit ?? ''}" placeholder="Thay đổi linh hoạt theo từng lô/thùng" disabled tabindex="-1" title="Tạm khóa vì trọng lượng mỗi cuộn/cone thay đổi linh hoạt theo từng lô/thùng hàng trong Detail Packing List">
          </div>
        </div>
        <div class="sdw-grid-2">
          <div class="sdw-field">
            <label class="sdw-label">Phân hạng chất lượng</label>
            <input type="text" id="pQuality" class="sdw-input" value="${esc(spec.qualityStandard || 'Grade AA')}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Chứng chỉ quốc tế</label>
            <input type="text" id="pCerts" class="sdw-input" value="${esc(spec.certifications || 'OEKO-TEX Standard 100, GRS')}">
          </div>
        </div>
      </div>
    </form>
  `;

  const footerHtml = `
    <div class="sdw-footer-left">Đồng bộ mã HS trực tiếp với Biểu thuế hải quan</div>
    <div class="sdw-footer-right">
      <button type="button" class="btn btn-default" id="btnCancelProduct">Hủy bỏ</button>
      <button type="submit" form="productModalForm" id="btnSaveProduct" class="btn btn-primary">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="20 6 9 17 4 12"/></svg>
        <span>${isEdit ? 'Lưu thay đổi' : 'Tạo mặt hàng'}</span>
      </button>
    </div>
  `;

  openDrawer(titleHtml, bodyHtml, footerHtml, '760px');

  document.getElementById("btnCancelProduct")?.addEventListener("click", () => window.closeModal());

  const hsSel  = document.getElementById("pHsCode");
  const hsHint = document.getElementById("pHsHint");
  const updateHsHint = () => {
    const h = HS_CODE_DATA.find(x => x.code === hsSel.value);
    hsHint.textContent = h
      ? `Thuế NK thông thường: ${h.importTax}% · Ưu đãi C/O: ${h.prefTax}% · VAT: ${h.vat}%${h.co ? ' · Yêu cầu: ' + h.co : ''}`
      : '';
  };
  hsSel?.addEventListener("change", updateHsHint);
  updateHsHint();

  document.getElementById("productModalForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const sku    = document.getElementById("pSku").value.trim();
    const name   = document.getElementById("pName").value.trim();
    const nameVi = document.getElementById("pNameVi")?.value.trim() || null;
    if (!sku || !name) {
      showToast("Vui lòng điền Mã SKU và Tên hàng hóa", "error");
      return;
    }

    const payload = {
      sku,
      name,
      nameEn:          document.getElementById("pNameEn").value.trim()       || null,
      nameVi:          nameVi || name,
      productGroup:    document.getElementById("pGroup").value.trim()        || null,
      hsCode:          document.getElementById("pHsCode").value              || null,
      unit:            document.getElementById("pUnit").value                || "kg",
      countryOfOrigin: document.getElementById("pOrigin").value              || null,
      manufacturer:    document.getElementById("pManufacturer").value.trim() || null,
      notes:           document.getElementById("pNotes").value.trim()        || null,
      specification: {
        yarnType:        document.getElementById("pYarnType").value,
        composition:     "100% Polyester",
        denierCount:     document.getElementById("pDenier").value.trim()      || null,
        filamentCount:   parseInt(document.getElementById("pFilament").value, 10) || null,
        sDorTBR:         document.getElementById("pSdOrTbr").value,
        color:           document.getElementById("pColor").value.trim()       || null,
        tpm:             document.getElementById("pTpm").value.trim()         || null,
        packagingType:   document.getElementById("pPackaging").value.trim()   || null,
        weightPerUnit:   spec.weightPerUnit ?? null,
        qualityStandard: document.getElementById("pQuality").value.trim()     || null,
        certifications:  document.getElementById("pCerts").value.trim()       || null,
      }
    };

    try {
      if (isEdit) {
        await api.put(`/api/products/${p.id}`, payload);
        showToast("Đã cập nhật mặt hàng thành công");
      } else {
        await api.post("/api/products", payload);
        showToast("Đã thêm mặt hàng mới thành công");
      }
      window.closeModal();
      selectedIds.clear();
      await loadProductsData();
    } catch {}
  });
}

// ─── Delete Product (Single & Bulk) ──────────────────────────────────────────
async function deleteProduct(id) {
  const p = productsList.find(x => x.id === id);
  const confirmed = await showConfirm({
    title: 'Xóa mặt hàng sợi',
    message: 'Bạn có chắc chắn muốn xóa mặt hàng này khỏi danh mục?',
    highlight: p?.sku || id,
    type: 'danger',
    confirmText: 'Xóa mặt hàng'
  });
  if (!confirmed) return;

  try {
    await api.delete(`/api/products/${id}`);
    showToast("Đã xóa mặt hàng khỏi danh mục");
    selectedIds.delete(id);
    await loadProductsData();
  } catch {}
}

async function deleteSelectedProducts(ids) {
  if (!ids || !ids.length) return;
  const skus = ids.map(id => productsList.find(x => x.id === id)?.sku || id);
  const preview = skus.length <= 5
    ? skus.join(', ')
    : `${skus.slice(0, 5).join(', ')} (+${skus.length - 5} mã khác)`;

  const confirmed = await showConfirm({
    title: `Xóa ${ids.length} mặt hàng sợi`,
    message: `Bạn có chắc chắn muốn xóa đồng loạt ${ids.length} mặt hàng đang chọn khỏi danh mục?`,
    highlight: preview,
    type: 'danger',
    confirmText: `Xóa ${ids.length} mặt hàng`
  });
  if (!confirmed) return;

  const delBtn = document.getElementById("btnProductDelete");
  if (delBtn) delBtn.disabled = true;

  let deletedCount = 0;
  let failedCount = 0;
  for (const id of ids) {
    try {
      await api.delete(`/api/products/${id}`);
      selectedIds.delete(id);
      deletedCount++;
    } catch {
      failedCount++;
    }
  }

  await loadProductsData();

  if (deletedCount > 0 && failedCount === 0) {
    showToast(`Đã xóa thành công ${deletedCount}/${ids.length} mặt hàng khỏi danh mục`, "success");
  } else if (deletedCount > 0 && failedCount > 0) {
    showToast(`Đã xóa ${deletedCount}/${ids.length} mặt hàng (${failedCount} mã không xóa được do đang phát sinh dữ liệu liên quan)`, "warning");
  }
}

// ─── Clean Slide-Over History Drawer (Zero Top KPI Box Clutter, Zero Emojis) ─
async function viewHistory(id) {
  try {
    const res = await api.get(`/api/products/${id}/history`);
    const h   = res.data || {};
    const rows = h.history || [];
    const unit = h.unit || 'kg';

    const titleHtml = `<span class="sdw-badge">Lịch sử GD</span><span><strong style="font-family:var(--font-mono);">${esc(h.sku || '')}</strong> — ${esc(h.productName || '')}</span>`;

    const bodyHtml = `
      <div class="uwx-workspace" style="height:calc(100vh - 156px); min-height:320px;">
        <div class="uwx-table-scroll">
          <table class="uwx-table">
            <thead>
              <tr>
                <th>Ngày GD</th>
                <th>Loại hình</th>
                <th>Mã lô hàng</th>
                <th>Số Invoice</th>
                <th>Đối tác</th>
                <th class="uwx-th-right">Số lượng (${esc(unit)})</th>
                <th class="uwx-th-right">Đơn giá</th>
                <th class="uwx-th-right">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              ${rows.length === 0 ? `
                <tr>
                  <td colspan="8" class="uwx-empty-cell">
                    <div class="uwx-empty-box">
                      <span class="uwx-empty-title">Chưa phát sinh giao dịch nhập/xuất</span>
                      <span class="uwx-empty-sub">Mặt hàng này chưa xuất hiện trong lô hàng nào</span>
                    </div>
                  </td>
                </tr>
              ` : rows.map(r => {
                const isImp = r.shipmentType === 'Import';
                return `
                  <tr>
                    <td style="white-space:nowrap; color:var(--text-secondary);">${r.date ? new Date(r.date).toLocaleDateString('vi-VN') : '—'}</td>
                    <td><span class="uwx-flow-badge ${isImp ? 'uwx-flow-in' : 'uwx-flow-out'}">${isImp ? 'Nhập khẩu' : 'Xuất khẩu'}</span></td>
                    <td><span class="uwx-mono-text" style="font-weight:600; color:var(--brand-primary);">${esc(r.shipmentCode || '—')}</span></td>
                    <td><span class="uwx-mono-text">${esc(r.invoiceNumber || '—')}</span></td>
                    <td style="max-width:200px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${esc(r.partnerName || '')}">${esc(r.partnerName || '—')}</td>
                    <td class="uwx-num-cell"><strong>${Number(r.quantity || 0).toLocaleString('vi-VN')}</strong></td>
                    <td class="uwx-num-cell" style="color:var(--text-secondary);">$${Number(r.unitPrice || 0).toFixed(4)}</td>
                    <td class="uwx-num-cell"><strong>$${Number(r.totalAmount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div class="uwx-ledger-foot">
          <div class="uwx-ledger-metrics">
            <span class="uwx-ledger-metric is-in">Tổng lượng nhập: <strong>${Number(h.totalImportQuantity || 0).toLocaleString('vi-VN')} ${esc(unit)}</strong> (${h.totalImports || 0} lần)</span>
            <span class="uwx-ledger-metric">Giá gần nhất: <strong>${h.latestImportPrice ? '$' + Number(h.latestImportPrice).toFixed(4) : '—'}</strong></span>
            <span class="uwx-ledger-metric">Giá bình quân: <strong>${h.averageImportPrice ? '$' + Number(h.averageImportPrice).toFixed(4) : '—'}</strong></span>
          </div>
        </div>
      </div>
    `;

    const footerHtml = `
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" class="btn btn-default btn-sm" onclick="window.closeModal(); window.appNavigateTo('purchase-prices')">Bảng giá mua vào</button>
        <button type="button" class="btn btn-default btn-sm" onclick="window.closeModal(); window.appNavigateTo('sale-prices')">Bảng giá bán ra</button>
      </div>
      <div class="sdw-footer-right">
        <button type="button" class="btn btn-default" onclick="window.closeModal()">Đóng</button>
        <button type="button" class="btn btn-primary" onclick="window.closeModal(); window.appNavigateTo('product-history','${esc(id)}')">Mở sổ lịch sử đầy đủ</button>
      </div>
    `;

    openDrawer(titleHtml, bodyHtml, footerHtml, '880px');
  } catch {}
}

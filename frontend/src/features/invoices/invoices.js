/**
 * Invoices / Packing List / Sales Contract — MISA AMIS UI Style
 * Sort, column picker, icon-only actions, status badges, CRUD full
 */
import { api, toast, openModal, openDrawer, closeModal, API_BASE, getToken } from '../../core/api.js';

// ─── State ────────────────────────────────────────────────────────────────────
let allInvoices      = [];
let filteredInvoices = [];
let currentPage      = 1;
let pageSize         = 25;
let currentDocType   = 'Invoice';
let sortCol          = 'invoiceDate';
let sortDir          = 'desc';

// ─── Column definitions ───────────────────────────────────────────────────────
const COL_DEFS = {
  Invoice: [
    { key: 'invoiceNumber', label: 'Số Invoice',       width: '160px', visible: true,  sortable: true  },
    { key: 'invoiceDate',   label: 'Ngày Lập',         width: '110px', visible: true,  sortable: true  },
    { key: 'type',          label: 'Loại Hóa Đơn',     width: '140px', visible: true,  sortable: true  },
    { key: 'shipmentCode',  label: 'Mã Lô Hàng',       width: '150px', visible: true,  sortable: false },
    { key: 'partnerName',   label: 'Đối Tác',          width: '200px', visible: true,  sortable: true  },
    { key: 'shipmentType',  label: 'Loại Hình',        width: '120px', visible: true,  sortable: true  },
    { key: 'currency',      label: 'Tiền Tệ',          width: '90px',  visible: false, sortable: false },
    { key: 'paymentTerms',  label: 'Điều Kiện TT',     width: '130px', visible: false, sortable: false },
    { key: 'totalValue',    label: 'Tổng Tiền',        width: '150px', visible: true,  sortable: true  },
    { key: 'status',        label: 'Trạng Thái',       width: '120px', visible: true,  sortable: false },
  ],
  PackingList: [
    { key: 'invoiceNumber', label: 'Số Packing List',  width: '160px', visible: true,  sortable: true  },
    { key: 'invoiceDate',   label: 'Ngày Lập',         width: '110px', visible: true,  sortable: true  },
    { key: 'shipmentCode',  label: 'Mã Lô Hàng',       width: '150px', visible: true,  sortable: false },
    { key: 'partnerName',   label: 'Đối Tác',          width: '220px', visible: true,  sortable: true  },
    { key: 'shipmentType',  label: 'Loại Hình',        width: '120px', visible: true,  sortable: true  },
    { key: 'totalValue',    label: 'Tổng Tiền',        width: '150px', visible: true,  sortable: true  },
    { key: 'status',        label: 'Trạng Thái',       width: '120px', visible: true,  sortable: false },
  ],
  SalesContract: [
    { key: 'invoiceNumber', label: 'Số Hợp Đồng',     width: '160px', visible: true,  sortable: true  },
    { key: 'invoiceDate',   label: 'Ngày Lập',         width: '110px', visible: true,  sortable: true  },
    { key: 'type',          label: 'Loại Hợp Đồng',   width: '140px', visible: true,  sortable: false },
    { key: 'shipmentCode',  label: 'Mã Lô Hàng',       width: '150px', visible: true,  sortable: false },
    { key: 'partnerName',   label: 'Đối Tác',          width: '220px', visible: true,  sortable: true  },
    { key: 'totalValue',    label: 'Tổng Tiền',        width: '150px', visible: true,  sortable: true  },
    { key: 'status',        label: 'Trạng Thái',       width: '120px', visible: true,  sortable: false },
  ],
};
let columns = [];

// ─── Label helpers ────────────────────────────────────────────────────────────
function getLabels(docType) {
  if (docType === 'PackingList')   return { title: 'Danh Sách Packing List', addBtn: 'Lập Packing List', search: 'Tìm số Packing List, lô hàng...' };
  if (docType === 'SalesContract') return { title: 'Danh Sách Hợp Đồng',    addBtn: 'Lập Hợp Đồng',    search: 'Tìm số hợp đồng, lô hàng...' };
  return { title: 'Danh Sách Hóa Đơn',   addBtn: 'Lập Hóa Đơn',   search: 'Tìm số Invoice, lô hàng, đối tác...' };
}

// ─── Entry ────────────────────────────────────────────────────────────────────
export async function renderInvoices(container, docType = 'Invoice') {
  currentDocType = docType;
  columns        = (COL_DEFS[docType] || COL_DEFS.Invoice).map(c => ({ ...c }));
  sortCol        = 'invoiceDate';
  sortDir        = 'desc';
  currentPage    = 1;

  const lbl = getLabels(docType);
  const showTypeFilter = docType === 'Invoice';

  container.innerHTML = `
    <div class="amis-list-page">

      <!-- TOOLBAR -->
      <div class="amis-toolbar-wrap">
        <div class="amis-toolbar-left">
          <button id="btn-add-invoice" class="misa-btn misa-btn-primary">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            ${lbl.addBtn}
          </button>
          <div class="misa-toolbar-divider"></div>
          <button id="btn-refresh-invoices" class="misa-btn misa-btn-default">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
            Nạp lại
          </button>
        </div>

        <div class="amis-toolbar-right">
          <!-- Filters -->
          <div class="ph-date-range">
            <input type="date" id="filter-date-from" class="ph-date-input" title="Từ ngày">
            <span class="ph-date-sep">—</span>
            <input type="date" id="filter-date-to" class="ph-date-input" title="Đến ngày">
          </div>

          ${showTypeFilter ? `
          <select id="filter-invoice-type" class="ph-filter-select">
            <option value="">Tất cả loại</option>
            <option value="CommercialInvoice">Commercial</option>
            <option value="ProformaInvoice">Proforma</option>
            <option value="DebitNote">Debit Note</option>
          </select>` : ''}

          <select id="filter-shipment-type" class="ph-filter-select">
            <option value="">Loại hình XNK</option>
            <option value="Import">Nhập khẩu</option>
            <option value="Export">Xuất khẩu</option>
          </select>

          <!-- Search -->
          <div class="misa-search-box">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="text" id="invoice-search-input" placeholder="${lbl.search}">
          </div>

          <!-- Column picker -->
          <div class="amis-col-picker-wrap" id="colPickerWrapInv">
            <button id="btnColPickerInv" class="misa-btn misa-btn-default misa-btn-icon-only" title="Tuỳ chỉnh cột">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
            </button>
            <div class="amis-col-dropdown" id="colDropdownInv" style="display:none">
              <div class="col-dropdown-header">Tuỳ chỉnh cột hiển thị</div>
              <div class="col-dropdown-list" id="colCheckListInv"></div>
              <div class="col-dropdown-footer">
                <button class="misa-btn misa-btn-default ph-btn-xs" id="btnResetColsInv">Đặt lại</button>
                <button class="misa-btn misa-btn-primary ph-btn-xs" id="btnApplyColsInv">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- TABLE -->
      <div class="amis-table-container">
        <table class="amis-data-table" id="invoices-table">
          <colgroup id="invoices-colgroup"></colgroup>
          <thead id="invoices-thead"></thead>
          <tbody id="invoices-table-body">
            <tr><td colspan="20" class="amis-table-empty">
              <div class="ph-loading"><div class="ph-spinner"></div><span>Đang tải dữ liệu...</span></div>
            </td></tr>
          </tbody>
        </table>
      </div>

      <!-- FOOTER -->
      <div class="amis-table-footer">
        <div class="amis-table-info" id="invoices-pagination-info">Tổng: 0 bản ghi</div>
        <div class="amis-pagination-controls" id="invoices-pagination-buttons"></div>
        <div class="amis-page-size-select">
          <span>Hiển thị</span>
          <select id="invoices-items-per-page">
            <option value="25" selected>25</option>
            <option value="50">50</option>
            <option value="100">100</option>
          </select>
          <span>dòng/trang</span>
        </div>
      </div>
    </div>
  `;

  setupEvents();
  renderHeader();
  await loadInvoices();
}

// ─── Data ─────────────────────────────────────────────────────────────────────
async function loadInvoices() {
  const tbody = document.getElementById('invoices-table-body');
  try {
    const res  = await api.get('/api/invoices');
    let data   = res.data?.items || res.data || [];

    if (currentDocType === 'PackingList') {
      data = data.filter(d => d.type === 'PackingList');
    } else if (currentDocType === 'SalesContract') {
      data = data.filter(d => d.type === 'SalesContract');
    } else {
      data = data.filter(d => d.type !== 'PackingList' && d.type !== 'SalesContract');
    }

    allInvoices = data;
    applyFilterSort();
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="20" class="amis-table-empty" style="color:var(--amis-red)">Lỗi tải dữ liệu: ${err.message}</td></tr>`;
  }
}

function applyFilterSort() {
  const q        = (document.getElementById('invoice-search-input')?.value || '').toLowerCase().trim();
  const dateFrom = document.getElementById('filter-date-from')?.value;
  const dateTo   = document.getElementById('filter-date-to')?.value;
  const invType  = document.getElementById('filter-invoice-type')?.value || '';
  const shipType = document.getElementById('filter-shipment-type')?.value || '';

  let result = allInvoices.filter(i => {
    if (q) {
      const text = [i.invoiceNumber, i.partnerName, i.type, i.shipmentCode, String(i.totalValue || '')].join(' ').toLowerCase();
      if (!text.includes(q)) return false;
    }
    if (invType  && i.type !== invType)         return false;
    if (shipType && i.shipmentType !== shipType) return false;
    if (dateFrom) {
      if (!i.invoiceDate || new Date(i.invoiceDate) < new Date(dateFrom)) return false;
    }
    if (dateTo) {
      const dTo = new Date(dateTo); dTo.setHours(23, 59, 59, 999);
      if (!i.invoiceDate || new Date(i.invoiceDate) > dTo) return false;
    }
    return true;
  });

  if (sortCol) {
    result.sort((a, b) => {
      let va = a[sortCol]; let vb = b[sortCol];
      if (sortCol === 'invoiceDate') { va = new Date(va || 0).getTime(); vb = new Date(vb || 0).getTime(); }
      else if (sortCol === 'totalValue') { va = +(va||0); vb = +(vb||0); }
      else { va = (va||'').toString().toLowerCase(); vb = (vb||'').toString().toLowerCase(); }
      if (va < vb) return sortDir === 'asc' ? -1 : 1;
      if (va > vb) return sortDir === 'asc' ? 1  : -1;
      return 0;
    });
  }

  filteredInvoices = result;
  currentPage      = 1;
  renderTable();
  renderPagination();
}

// ─── Header ───────────────────────────────────────────────────────────────────
function renderHeader() {
  const thead    = document.getElementById('invoices-thead');
  const colgroup = document.getElementById('invoices-colgroup');
  if (!thead) return;
  const visCols    = columns.filter(c => c.visible);
  const numKeys    = ['totalValue'];
  const centerKeys = ['status'];

  if (colgroup) {
    colgroup.innerHTML = `
      <col style="width: 44px">
      ${visCols.map(col => `<col style="width: ${col.width || '140px'}">`).join('')}
      <col style="width: 90px">
    `;
  }

  thead.innerHTML = `
    <tr>
      <th class="amis-th-check"><input type="checkbox" id="chk-all-invoices" title="Chọn tất cả" style="cursor:pointer;accent-color:#0266b3"></th>
      ${visCols.map(col => {
        const alignRight  = numKeys.includes(col.key);
        const alignCenter = centerKeys.includes(col.key);
        const justifyCls  = alignRight ? ' justify-end' : alignCenter ? ' justify-center' : '';
        const textAlign   = alignRight ? 'text-align:right' : alignCenter ? 'text-align:center' : '';

        return `
          <th class="amis-th${col.sortable ? ' sortable' : ''}" data-col="${col.key}" style="${textAlign}">
            <div class="amis-th-inner${justifyCls}">
              <span>${col.label}</span>
              ${col.sortable ? `<span class="sort-icon${sortCol === col.key ? (sortDir === 'asc' ? ' asc' : ' desc') : ''}">${sortSVG(col.key)}</span>` : ''}
            </div>
          </th>`;
      }).join('')}
      <th class="amis-th-actions" style="text-align:center">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll('th.sortable').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.dataset.col;
      if (sortCol === col) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      else { sortCol = col; sortDir = 'asc'; }
      renderHeader();
      applyFilterSort();
    });
  });

  document.getElementById('chk-all-invoices')?.addEventListener('change', e => {
    document.querySelectorAll('.chk-row-invoice').forEach(cb => cb.checked = e.target.checked);
  });
}

function sortSVG(col) {
  if (sortCol !== col) return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 15l5 5 5-5"/><path d="M7 9l5-5 5 5"/></svg>`;
  if (sortDir === 'asc') return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5l-7 7h14z" fill="currentColor" stroke="none"/></svg>`;
  return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 19l7-7H5z" fill="currentColor" stroke="none"/></svg>`;
}

// ─── Table rows ───────────────────────────────────────────────────────────────
function renderTable() {
  const tbody   = document.getElementById('invoices-table-body');
  if (!tbody) return;
  const visCols = columns.filter(c => c.visible);
  const total   = filteredInvoices.length;
  const start   = (currentPage - 1) * pageSize;
  const items   = filteredInvoices.slice(start, start + pageSize);
  const end     = Math.min(start + pageSize, total);

  const info = document.getElementById('invoices-pagination-info');
  if (info) info.textContent = `Tổng: ${total} bản ghi${total > 0 ? ` · Hiển thị ${start + 1}–${end}` : ''}`;

  if (items.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${visCols.length + 2}" class="amis-table-empty">Không tìm thấy chứng từ nào phù hợp điều kiện lọc.</td></tr>`;
    return;
  }

  tbody.innerHTML = items.map(inv => {
    const cells = visCols.map(col => {
      switch (col.key) {
        case 'invoiceNumber':
          return `<td><strong class="inv-num-link" data-id="${inv.id}">${inv.invoiceNumber || '—'}</strong></td>`;
        case 'invoiceDate':
          return `<td style="white-space:nowrap;color:var(--text-muted);font-size:12.5px">${inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString('vi-VN') : '—'}</td>`;
        case 'type':
          return `<td>${docTypeBadge(inv.type)}</td>`;
        case 'shipmentCode':
          return `<td>${inv.shipmentCode ? `<a class="ph-shipment-pill" href="javascript:void(0)" onclick="window.appNavigateTo('shipment-detail','${inv.shipmentId}')">${inv.shipmentCode}</a>` : '<span class="amis-td-muted">—</span>'}</td>`;
        case 'partnerName':
          return `<td style="max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500">${inv.partnerName || '—'}</td>`;
        case 'shipmentType':
          return `<td>${inv.shipmentType === 'Import' ? '<span class="ph-type-pill ph-type-in">Nhập khẩu</span>' : inv.shipmentType === 'Export' ? '<span class="ph-type-pill ph-type-out">Xuất khẩu</span>' : '<span class="amis-td-muted">—</span>'}</td>`;
        case 'currency':
          return `<td><span class="inv-currency">${inv.currency || 'USD'}</span></td>`;
        case 'paymentTerms':
          return `<td style="font-size:12px;color:var(--text-muted)">${inv.paymentTerms || '—'}</td>`;
        case 'totalValue':
          return `<td style="text-align:right;font-weight:600;white-space:nowrap;color:#111827">${formatMoney(inv.totalValue, inv.currency)}</td>`;
        case 'status':
          return `<td style="text-align:center">${statusBadge(inv.status)}</td>`;
        default:
          return `<td></td>`;
      }
    }).join('');

    return `
      <tr data-id="${inv.id}">
        <td class="amis-td-check"><input type="checkbox" class="chk-row-invoice" value="${inv.id}" style="cursor:pointer;accent-color:#0266b3"></td>
        ${cells}
        <td class="amis-td-actions">
          <div class="amis-row-actions">
            <button class="amis-icon-btn btn-view-invoice" data-id="${inv.id}" title="Xem chi tiết">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
            <button class="amis-icon-btn btn-download-doc" data-id="${inv.id}" title="Tải file đính kèm">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            </button>
            <button class="amis-icon-btn amis-icon-btn-danger btn-del-invoice" data-id="${inv.id}" data-num="${inv.invoiceNumber}" title="Xóa">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Bind events
  tbody.querySelectorAll('.btn-view-invoice').forEach(b => b.addEventListener('click', () => viewInvoiceDetail(b.dataset.id)));
  tbody.querySelectorAll('.btn-download-doc').forEach(b => b.addEventListener('click', () => downloadInvoiceDoc(b.dataset.id)));
  tbody.querySelectorAll('.btn-del-invoice').forEach(b => b.addEventListener('click', () => confirmDeleteInvoice(b.dataset.id, b.dataset.num)));
  tbody.querySelectorAll('.inv-num-link').forEach(el => el.addEventListener('click', () => viewInvoiceDetail(el.dataset.id)));
}

// ─── Badge helpers ────────────────────────────────────────────────────────────
function docTypeBadge(type) {
  const map = {
    CommercialInvoice: ['inv-badge-commercial', 'Commercial'],
    ProformaInvoice:   ['inv-badge-proforma',   'Proforma'],
    DebitNote:         ['inv-badge-debit',       'Debit Note'],
    PackingList:       ['inv-badge-packing',     'Packing List'],
    SalesContract:     ['inv-badge-contract',    'Sales Contract'],
    TaxInvoice:        ['inv-badge-tax',         'Tax Invoice'],
  };
  const [cls, label] = map[type] || ['inv-badge-commercial', type || 'Invoice'];
  return `<span class="inv-type-badge ${cls}">${label}</span>`;
}

function statusBadge(status) {
  if (!status) return '<span class="inv-status inv-status-default">—</span>';
  const s = status.toLowerCase();
  if (s.includes('paid') || s.includes('done') || s.includes('complete'))
    return `<span class="inv-status inv-status-paid">${status}</span>`;
  if (s.includes('partial'))
    return `<span class="inv-status inv-status-partial">${status}</span>`;
  if (s.includes('overdue') || s.includes('late'))
    return `<span class="inv-status inv-status-overdue">${status}</span>`;
  if (s.includes('cancel'))
    return `<span class="inv-status inv-status-cancel">${status}</span>`;
  return `<span class="inv-status inv-status-pending">${status}</span>`;
}

function formatMoney(val, currency = 'USD') {
  if (!val && val !== 0) return '—';
  return `${Number(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency || 'USD'}`;
}

// ─── Pagination ───────────────────────────────────────────────────────────────
function renderPagination() {
  const ctrl  = document.getElementById('invoices-pagination-buttons');
  if (!ctrl) return;
  const total = filteredInvoices.length;
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) { ctrl.innerHTML = ''; return; }

  const range = pRange(currentPage, pages);
  let html = `<button class="amis-pg-btn" data-page="${currentPage - 1}" ${currentPage === 1 ? 'disabled' : ''}>‹</button>`;
  range.forEach(p => {
    if (p === '…') html += `<span class="amis-pg-ellipsis">…</span>`;
    else html += `<button class="amis-pg-btn${p === currentPage ? ' active' : ''}" data-page="${p}">${p}</button>`;
  });
  html += `<button class="amis-pg-btn" data-page="${currentPage + 1}" ${currentPage === pages ? 'disabled' : ''}>›</button>`;
  ctrl.innerHTML = html;

  ctrl.querySelectorAll('[data-page]').forEach(btn => {
    btn.addEventListener('click', () => {
      currentPage = +btn.dataset.page; renderTable(); renderPagination();
    });
  });
}

function pRange(cur, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  if (cur <= 4)   return [1,2,3,4,5,'…',total];
  if (cur >= total - 3) return [1,'…',total-4,total-3,total-2,total-1,total];
  return [1,'…',cur-1,cur,cur+1,'…',total];
}

// ─── Column picker ────────────────────────────────────────────────────────────
function openColPicker() {
  const list = document.getElementById('colCheckListInv');
  if (!list) return;
  list.innerHTML = columns.map((col, i) => `
    <label class="col-check-row">
      <input type="checkbox" data-idx="${i}" ${col.visible ? 'checked' : ''}>
      <span>${col.label}</span>
    </label>`).join('');
}

// ─── Events ───────────────────────────────────────────────────────────────────
function setupEvents() {
  document.getElementById('btn-add-invoice')?.addEventListener('click', () => openCreateInvoiceModal());
  document.getElementById('btn-refresh-invoices')?.addEventListener('click', loadInvoices);

  ['invoice-search-input', 'filter-date-from', 'filter-date-to', 'filter-invoice-type', 'filter-shipment-type'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', applyFilterSort);
    document.getElementById(id)?.addEventListener('change', applyFilterSort);
  });

  document.getElementById('invoices-items-per-page')?.addEventListener('change', e => {
    pageSize = +e.target.value; currentPage = 1; renderTable(); renderPagination();
  });

  // Column picker
  const btnCol  = document.getElementById('btnColPickerInv');
  const colDrop = document.getElementById('colDropdownInv');
  btnCol?.addEventListener('click', e => {
    e.stopPropagation();
    const open = colDrop.style.display !== 'none';
    colDrop.style.display = open ? 'none' : 'block';
    if (!open) openColPicker();
  });
  document.addEventListener('click', e => {
    if (!document.getElementById('colPickerWrapInv')?.contains(e.target))
      if (colDrop) colDrop.style.display = 'none';
  });
  document.getElementById('btnApplyColsInv')?.addEventListener('click', () => {
    document.querySelectorAll('#colCheckListInv input[type=checkbox]').forEach(cb => {
      columns[+cb.dataset.idx].visible = cb.checked;
    });
    if (colDrop) colDrop.style.display = 'none';
    renderHeader(); renderTable();
  });
  document.getElementById('btnResetColsInv')?.addEventListener('click', () => {
    columns = (COL_DEFS[currentDocType] || COL_DEFS.Invoice).map(c => ({ ...c }));
    openColPicker();
  });
}

// ─── View detail ──────────────────────────────────────────────────────────────
async function viewInvoiceDetail(id) {
  try {
    const res = await api.get(`/api/invoices/${id}`);
    const inv = res.data;
    if (!inv) return;

    const isPacking = currentDocType === 'PackingList';
    const itemsHtml = (inv.items || []).map((it, idx) => `
      <tr>
        <td style="text-align:center;color:var(--text-muted)">${idx + 1}</td>
        <td><strong>${it.productCode || '—'}</strong></td>
        <td style="max-width:220px;white-space:normal;font-size:12.5px">${it.description || ''}</td>
        <td style="text-align:right">${Number(it.quantity||0).toLocaleString()}</td>
        <td style="text-align:center">${it.unit || 'KG'}</td>
        <td style="text-align:right">$${Number(it.unitPrice||0).toFixed(4)}</td>
        <td style="text-align:right;font-weight:700">$${Number(it.totalAmount||(it.quantity*it.unitPrice)||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}</td>
      </tr>`).join('');

    const title = isPacking ? 'PACKING LIST' : currentDocType === 'SalesContract' ? 'SALES CONTRACT' : 'COMMERCIAL INVOICE';

    openModal(`${isPacking ? 'Chi tiết Packing List' : 'Chi tiết Hóa đơn'}: ${inv.invoiceNumber}`, `
      <div style="font-size:13px">
        <div style="display:flex;justify-content:space-between;border-bottom:2px solid var(--amis-blue);padding-bottom:12px;margin-bottom:16px">
          <div>
            <div style="font-size:18px;font-weight:800;color:var(--amis-blue);margin-bottom:4px">${title}</div>
            <div><strong>Số:</strong> ${inv.invoiceNumber}</div>
            <div><strong>Ngày Lập:</strong> ${inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString('vi-VN') : '—'}</div>
            <div><strong>Đối Tác:</strong> ${inv.partnerName || '—'}</div>
          </div>
          <div style="text-align:right">
            <div>${docTypeBadge(inv.type)}</div>
            ${inv.paymentTerms ? `<div style="margin-top:6px;font-size:12px">TT: <strong>${inv.paymentTerms}</strong></div>` : ''}
            <div style="margin-top:4px;font-size:12px">Tiền tệ: <strong>${inv.currency || 'USD'}</strong></div>
          </div>
        </div>

        <table class="amis-data-table" style="margin-bottom:16px">
          <thead><tr>
            <th style="text-align:center;width:36px">STT</th>
            <th>Mã Hàng</th><th>Mô Tả Sản Phẩm</th>
            <th style="text-align:right">Số Lượng</th><th style="text-align:center">ĐVT</th>
            <th style="text-align:right">Đơn Giá</th><th style="text-align:right">Thành Tiền</th>
          </tr></thead>
          <tbody>${itemsHtml || '<tr><td colspan="7" class="amis-table-empty">Không có chi tiết mặt hàng</td></tr>'}</tbody>
        </table>

        <div style="display:flex;justify-content:flex-end">
          <div style="width:300px;font-size:13px;line-height:2;background:var(--bg-app);border:1px solid var(--border-color);border-radius:8px;padding:12px 16px">
            <div style="display:flex;justify-content:space-between"><span>Tiền hàng:</span><strong>$${Number(inv.subTotal||0).toLocaleString()}</strong></div>
            ${inv.discount ? `<div style="display:flex;justify-content:space-between"><span>Chiết khấu:</span><span>-$${Number(inv.discount).toLocaleString()}</span></div>` : ''}
            ${inv.otherCharges ? `<div style="display:flex;justify-content:space-between"><span>Phí khác:</span><span>+$${Number(inv.otherCharges).toLocaleString()}</span></div>` : ''}
            <div style="display:flex;justify-content:space-between;border-top:1px solid var(--border-color);padding-top:6px;margin-top:4px;font-size:15px;font-weight:800;color:var(--amis-blue)">
              <span>TỔNG CỘNG:</span><span>$${Number(inv.totalValue||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})} ${inv.currency||'USD'}</span>
            </div>
          </div>
        </div>
      </div>
    `);
  } catch (err) { toast(`Lỗi: ${err.message}`, 'error'); }
}

// ─── Create modal ──────────────────────────────────────────────────────────────
window.xnkCreateInvoiceModal = openCreateInvoiceModal;
export async function openCreateInvoiceModal(defaultShipmentId = null, forceType = null, onSuccessCallback = null) {
  let shipments = [], products = [], existingInvoices = [];
  try {
    const [s, p, invRes] = await Promise.all([
      api.get('/api/shipments?pageSize=200'),
      api.get('/api/products?pageSize=200'),
      api.get('/api/invoices?pageSize=500').catch(() => ({ data: [] }))
    ]);
    shipments = s.data?.items || s.data || [];
    products  = p.data?.items || p.data || [];
    existingInvoices = invRes.data?.items || invRes.data || [];
  } catch {}

  const docToCreate = forceType || currentDocType;
  const isPacking   = docToCreate === 'PackingList';
  const isSales     = docToCreate === 'SalesContract';
  const docLabel    = isPacking ? 'Packing List' : isSales ? 'Hợp đồng (Sales Contract)' : 'Hóa đơn (Invoice)';

  const hasExistingDocForShipment = (shipId, checkType) => {
    const sid = String(shipId || '').toLowerCase();
    if (!sid) return false;
    return existingInvoices.some(i => {
      if (String(i.shipmentId || '').toLowerCase() !== sid) return false;
      if (checkType === 'SalesContract') return i.type === 'SalesContract';
      if (checkType === 'PackingList') return i.type === 'PackingList';
      return i.type !== 'PackingList' && i.type !== 'SalesContract' && i.type !== 'BillOfLading';
    });
  };

  // Kiểm tra nếu lô hàng mặc định đã hoàn thành / khóa hoặc đã có đủ 1 chứng từ loại này
  if (defaultShipmentId) {
    const target = shipments.find(s => String(s.id).toLowerCase() === String(defaultShipmentId).toLowerCase());
    if (target && (target.status === 'Completed' || target.status === 'Cancelled')) {
      toast(`Lô hàng ${target.shipmentCode} đã [${target.status === 'Completed' ? 'Hoàn thành' : 'Hủy'}] và bị KHÓA. Không thể thêm chứng từ mới!`, 'warning');
      return;
    }
    if (hasExistingDocForShipment(defaultShipmentId, docToCreate)) {
      toast(`Mỗi lô hàng chỉ được phép có 1 ${docLabel}! Vui lòng xóa chứng từ hiện tại nếu muốn lập lại.`, 'warning');
      return;
    }
  }

  const numLabel = isPacking ? 'Số Packing List' : isSales ? 'Số Hợp Đồng' : 'Số Invoice';
  const numPH    = isPacking ? 'PL-2026-0001' : isSales ? 'SC-2026-0001' : 'INV-2026-0001';
  const typeOpts = isPacking
    ? `<option value="PackingList" selected>Packing List</option>`
    : isSales
    ? `<option value="SalesContract" selected>Sales Contract</option>`
    : `<option value="CommercialInvoice" selected>Commercial Invoice</option>
       <option value="ProformaInvoice">Proforma Invoice</option>
       <option value="DebitNote">Debit Note</option>`;

  // Lọc ẩn các lô hàng đã hoàn thành/hủy hoặc đã có chứng từ loại này (ràng buộc 1 chứng từ/lô)
  const activeShipments = shipments.filter(s => {
    if (defaultShipmentId && String(s.id).toLowerCase() === String(defaultShipmentId).toLowerCase()) return true;
    if (s.status === 'Completed' || s.status === 'Cancelled') return false;
    return !hasExistingDocForShipment(s.id, docToCreate);
  });

  const shipOpts = activeShipments.map(s => `
    <option value="${s.id}" ${defaultShipmentId && String(s.id).toLowerCase() === String(defaultShipmentId).toLowerCase() ? 'selected' : ''}>
      ${s.shipmentCode} – ${s.supplierName || s.customerName || ''} (${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'})
    </option>
  `).join('');

  const badgeText = isPacking ? 'Packing List' : isSales ? 'Contract' : 'Invoice';
  const drawerTitleText = isPacking ? 'Lập Packing List Mới' : isSales ? 'Lập Hợp Đồng Mới' : 'Lập Hóa Đơn Mới';
  const drawerTitleHtml = `<span class="sdw-badge">${badgeText}</span><span>${drawerTitleText}</span>`;

  const drawerBodyHtml = `
    <form id="create-invoice-form" class="sdw-form" autocomplete="off">
      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">1. Thông tin chứng từ</span>
          <span class="sdw-section-sub">Tối đa 1 ${docLabel} cho mỗi lô hàng</span>
        </div>
        <div class="sdw-grid-2" style="margin-bottom:10px;">
          <div class="sdw-field">
            <label class="sdw-label required">${numLabel}</label>
            <input type="text" id="inv-num" class="sdw-input" required placeholder="${numPH}" style="font-weight:600;">
          </div>
          <div class="sdw-field">
            <label class="sdw-label required">Ngày Lập</label>
            <input type="date" id="inv-date" class="sdw-input" required value="${new Date().toISOString().slice(0,10)}">
          </div>
        </div>
        <div class="sdw-grid-2">
          <div class="sdw-field">
            <label class="sdw-label required">Lô Hàng Liên Quan</label>
            <select id="inv-shipment" class="sdw-select" required ${defaultShipmentId ? 'disabled' : ''}>
              <option value="">-- Chọn lô hàng (chỉ hiện lô chưa có ${docLabel}) --</option>
              ${shipOpts}
            </select>
            <div id="inv-shipment-locked-hint" class="sdw-hint" style="display:none; color:#dc2626; font-weight:600;"></div>
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Phân Loại Chứng Từ</label>
            <select id="inv-type" class="sdw-select">${typeOpts}</select>
          </div>
        </div>
      </div>

      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">2. Tài liệu đính kèm</span>
          <span class="sdw-section-sub">Lưu tự động vào Kho chứng từ</span>
        </div>
        <div class="sdw-file-drop">
          <input type="file" id="inv-file" class="sdw-input" style="height:auto; padding:6px 8px;">
          <span class="sdw-hint">Hỗ trợ tệp PDF, hình ảnh scan, Excel, Word...</span>
        </div>
      </div>

      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">3. Chi tiết hàng hóa đối chiếu từ lô hàng</span>
          <span class="sdw-section-sub">Tự động đồng bộ từ danh sách hàng hóa</span>
        </div>
        <div style="border:1px solid #e2e8f0; border-radius:6px; overflow:hidden;">
          <table class="amis-data-table" style="margin:0;">
            <thead><tr>
              <th>Mặt Hàng</th>
              <th style="text-align:right">Net Weight</th>
              <th style="text-align:right">Gross Weight</th>
              <th style="text-align:right">Đơn Giá ($)</th>
              <th style="text-align:right">Thành Tiền ($)</th>
            </tr></thead>
            <tbody id="inv-items-body">
              <tr><td colspan="5" class="amis-table-empty" style="padding:16px">Vui lòng chọn lô hàng...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </form>
  `;

  const drawerFooterHtml = `
    <div class="sdw-footer-left">Kéo bôi đen văn bản thoải mái — nhấn Hủy hoặc ✕ để đóng</div>
    <div class="sdw-footer-right">
      <button type="button" class="btn btn-default" id="btn-cancel-inv">Hủy</button>
      <button type="submit" form="create-invoice-form" class="btn btn-primary" id="btn-submit-inv">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
        ${isPacking ? 'Lập Packing List' : isSales ? 'Lập Hợp Đồng' : 'Lập Hóa Đơn'}
      </button>
    </div>
  `;

  openDrawer(drawerTitleHtml, drawerBodyHtml, drawerFooterHtml, '740px');

  document.getElementById('btn-cancel-inv')?.addEventListener('click', () => {
    if (typeof window.closeModal === 'function') window.closeModal();
    else if (typeof window.closeGlobalModal === 'function') window.closeGlobalModal();
  });

  const loadItems = async (shipId) => {
    const tb = document.getElementById('inv-items-body');
    const lockedHint = document.getElementById('inv-shipment-locked-hint');
    const submitBtn = document.getElementById('btn-submit-inv');
    if (!tb) return;

    if (!shipId) {
      if (lockedHint) lockedHint.style.display = 'none';
      if (submitBtn) submitBtn.disabled = false;
      tb.innerHTML = `<tr><td colspan="5" class="amis-table-empty" style="padding:14px">Vui lòng chọn lô hàng...</td></tr>`;
      return;
    }

    const ship = shipments.find(s => String(s.id).toLowerCase() === String(shipId).toLowerCase());
    if (ship && (ship.status === 'Completed' || ship.status === 'Cancelled')) {
      if (lockedHint) {
        lockedHint.style.display = 'block';
        lockedHint.textContent = `⚠️ Lô hàng ${ship.shipmentCode} đã [${ship.status === 'Completed' ? 'Hoàn thành' : 'Hủy'}] và bị KHÓA. Không thể thêm chứng từ mới!`;
      }
      if (submitBtn) submitBtn.disabled = true;
      tb.innerHTML = `<tr><td colspan="5" class="amis-table-empty" style="color:var(--amis-red); padding:16px; font-weight:600;">🔒 Lô hàng này đã hoàn thành (Đã khóa). Không thể thêm chứng từ cho lô hàng đã khóa.</td></tr>`;
      return;
    } else {
      if (lockedHint) lockedHint.style.display = 'none';
      if (submitBtn) submitBtn.disabled = false;
    }

    tb.innerHTML = `<tr><td colspan="5" class="amis-table-empty"><div class="ph-loading"><div class="ph-spinner"></div><span>Đang tải sản phẩm từ lô hàng...</span></div></td></tr>`;
    try {
      let its = (ship && Array.isArray(ship.items) && ship.items.length > 0) ? ship.items : null;
      if (!its) {
        const r = await api.get(`/api/shipments/${shipId}/items`);
        its = r?.data?.items || r?.data || [];
      }
      if (!its.length) {
        tb.innerHTML = `<tr><td colspan="5" class="amis-table-empty">Lô hàng không có sản phẩm</td></tr>`;
        return;
      }
      tb.innerHTML = its.map(si => {
        const qty = +si.quantity || 0, gross = +si.grossWeight || 0, net = +(si.netWeight ?? qty) || 0, price = +si.unitPrice || 0;
        let pkgs = +(si.packages || si.numberOfPackages || 0);
        if (!pkgs && si.notes) {
          const m = String(si.notes).match(/(\d+)\s*kiện/i);
          if (m) pkgs = parseInt(m[1], 10);
        }
        const pName = si.productName || si.product?.name || 'Sợi';
        const pSku = si.sku || si.product?.sku || si.productCode || '';
        const pUnit = si.unit || si.product?.unit || 'KG';
        const pId = si.productId || si.id;
        return `<tr data-productid="${pId}" data-productname="${pName}" data-sku="${pSku}" data-qty="${qty}" data-net="${net}" data-gross="${gross}" data-packages="${pkgs}" data-unit="${pUnit}" data-price="${price}">
          <td><strong>${pSku}</strong>${pSku ? ' – ' : ''}${pName}</td>
          <td style="text-align:right">${qty.toLocaleString()} ${pUnit}</td>
          <td style="text-align:right">${gross.toLocaleString()} ${pUnit}</td>
          <td style="text-align:right">$${price.toLocaleString()}</td>
          <td style="text-align:right;font-weight:700;color:var(--amis-green);">$${(qty * price).toLocaleString()}</td>
        </tr>`;
      }).join('');
    } catch (e) {
      tb.innerHTML = `<tr><td colspan="5" class="amis-table-empty" style="color:var(--amis-red)">Lỗi: ${e.message}</td></tr>`;
    }
  };

  const shipmentSelect = document.getElementById('inv-shipment');
  if (shipmentSelect) {
    shipmentSelect.addEventListener('change', e => {
      loadItems(e.target.value);
    });
  }

  // Tự động load nếu có defaultShipmentId hoặc giá trị ban đầu
  if (defaultShipmentId) {
    loadItems(defaultShipmentId);
  } else if (shipmentSelect && shipmentSelect.value) {
    loadItems(shipmentSelect.value);
  }

  document.getElementById('create-invoice-form')?.addEventListener('submit', async e => {
    e.preventDefault();

    const selectedShipId = defaultShipmentId || document.getElementById('inv-shipment')?.value;
    if (!selectedShipId) {
      toast('Vui lòng chọn lô hàng liên kết!', 'warning');
      return;
    }

    const chosenType = document.getElementById('inv-type').value;
    const ship = shipments.find(s => String(s.id).toLowerCase() === String(selectedShipId).toLowerCase());
    if (ship && (ship.status === 'Completed' || ship.status === 'Cancelled')) {
      toast(`Lô hàng ${ship.shipmentCode} đã hoàn thành (đã khóa). Không thể lập chứng từ!`, 'error');
      return;
    }
    if (hasExistingDocForShipment(selectedShipId, chosenType)) {
      toast(`Mỗi lô hàng chỉ được phép có 1 ${docLabel}!`, 'warning');
      return;
    }

    const rowArr = Array.from(rows);
    const items = rowArr.map(r => ({
      productId: r.dataset.productid,
      productName: r.dataset.productname,
      productCode: r.dataset.sku,
      description: r.dataset.sku,
      quantity: +r.dataset.qty,
      unit: r.dataset.unit,
      unitPrice: +r.dataset.price,
    }));

    if (!items.length) {
      toast('Lô hàng chưa có sản phẩm hoặc chưa chọn lô hàng hợp lệ', 'warning');
      return;
    }

    const totalNetSnapshot = rowArr.reduce((s, r) => s + (+r.dataset.net || +r.dataset.qty || 0), 0);
    const totalGrossSnapshot = rowArr.reduce((s, r) => s + (+r.dataset.gross || 0), 0);
    const totalPkgsSnapshot = rowArr.reduce((s, r) => s + (+r.dataset.packages || 0), 0);

    const payload = {
      invoiceNumber: document.getElementById('inv-num').value.trim(),
      invoiceDate:   new Date(document.getElementById('inv-date').value).toISOString(),
      type:          chosenType,
      currency:      ship?.currency || 'USD',
      shipmentId:    selectedShipId,
      notes:         chosenType === 'PackingList'
        ? JSON.stringify({
            totalPackages: totalPkgsSnapshot || ship?.totalPackages || 0,
            netWeight: totalNetSnapshot,
            grossWeight: totalGrossSnapshot || ship?.totalGrossWeight || totalNetSnapshot
          })
        : null,
      items,
    };

    try {
      const created   = await api.post('/api/invoices', payload);
      const invoiceId = created?.data?.id;
      const fileInput = document.getElementById('inv-file');
      if (fileInput?.files.length && invoiceId) {
        const fd = new FormData();
        fd.append('File', fileInput.files[0]);
        fd.append('Category', isPacking ? 'PackingList' : isSales ? 'SalesContract' : 'CommercialInvoice');
        fd.append('EntityType', 'Invoice');
        fd.append('EntityId', invoiceId);
        if (payload.shipmentId) fd.append('ShipmentId', payload.shipmentId);
        await api.upload('/api/documents/upload', fd);
      }
      toast(`Tạo ${docLabel} thành công!`, 'success');
      if (typeof window.closeModal === 'function') window.closeModal();
      else if (typeof window.closeGlobalModal === 'function') window.closeGlobalModal();
      if (typeof onSuccessCallback === 'function') {
        await onSuccessCallback(created?.data);
      }
      if (document.getElementById('invoices-table-body')) {
        await loadInvoices();
      }
    } catch (err) {
      toast(`Lỗi: ${err.message}`, 'error');
    }
  });
}

// ─── Download ──────────────────────────────────────────────────────────────────
async function downloadInvoiceDoc(invoiceId) {
  try {
    const res  = await api.get(`/api/documents?entityType=Invoice&entityId=${invoiceId}`);
    const docs = res.data?.items || res.data || [];
    if (!docs.length) { toast('Không có file đính kèm cho hóa đơn này', 'info'); return; }
    const doc  = docs[0];
    const dlRes = await fetch(`${API_BASE}/api/documents/${doc.id}/download`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    if (!dlRes.ok) throw new Error('Không thể tải file');
    const blob = await dlRes.blob();
    const url  = URL.createObjectURL(blob);
    const a    = Object.assign(document.createElement('a'), { href: url, download: doc.originalFileName || doc.fileName || 'Invoice_File' });
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    toast('Đã tải file thành công!', 'success');
  } catch (err) { toast(`Lỗi: ${err.message}`, 'error'); }
}

// ─── Delete ───────────────────────────────────────────────────────────────────
function confirmDeleteInvoice(id, num) {
  const title  = document.getElementById('modalTitle');
  const tabs   = document.getElementById('modalTabs');
  const body   = document.getElementById('modalBody');
  const footer = document.getElementById('modalFooter');

  title.innerHTML = 'Xác nhận Xóa';
  tabs.style.display = 'none';
  body.innerHTML = `
    <div class="confirm-dialog-body">
      <div class="confirm-icon confirm-icon-danger">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
      </div>
      <p style="font-size:14px;margin-top:12px">Bạn có chắc muốn xóa chứng từ <strong style="color:var(--amis-red)">${num}</strong>?</p>
      <p style="font-size:12.5px;color:var(--text-muted)">Hành động này không thể hoàn tác.</p>
    </div>
  `;
  footer.innerHTML = `
    <button type="button" class="btn btn-default" onclick="window.closeGlobalModal()">Hủy</button>
    <button type="button" class="btn btn-danger" id="btn-confirm-del-inv">Xóa</button>
  `;
  window.openModal();

  document.getElementById('btn-confirm-del-inv').addEventListener('click', async () => {
    try {
      await api.delete(`/api/invoices/${id}`);
      toast('Đã xóa hóa đơn thành công!', 'success');
      window.closeGlobalModal();
      await loadInvoices();
    } catch (err) { toast(`Lỗi: ${err.message}`, 'error'); }
  });
}

// Legacy compat
window.xnkGoToInvoicePage = page => { currentPage = page; renderTable(); renderPagination(); };

// frontend/src/features/billOfLading/billOfLading.js
/**
 * Quản Lý Vận Đơn Đường Biển (Bill of Lading - B/L)
 * Giao diện chuẩn MISA AMIS 2025 đồng bộ với Shipments (Lô Hàng Nhập/Xuất)
 */
import { api, toast, openModal, openDrawer, closeModal, showConfirm, API_BASE, getToken } from '../../core/api.js';

let currentBLs = [];
let currentFilteredBLs = [];
let selectedId = null;
let currentPage = 1;
let itemsPerPage = 10;

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function getBLTypeShort(blType) {
  const t = String(blType || '').toLowerCase();
  if (t.includes('house')) return 'HBL';
  if (t.includes('seaway')) return 'Seaway';
  if (t.includes('telex') || t.includes('surrender')) return 'Telex';
  return 'MBL';
}

function getBLStatusMeta(status) {
  switch (status) {
    case 'Draft':         return { label: 'Draft B/L', cls: 'bl-st-draft' };
    case 'Confirmed':     return { label: 'B/L Confirmed', cls: 'bl-st-info' };
    case 'OnBoard':       return { label: 'On Board', cls: 'bl-st-info' };
    case 'Surrendered':
    case 'Telex':         return { label: 'Telex Release', cls: 'bl-st-success' };
    case 'ArrivalNotice': return { label: 'Arrival Notice', cls: 'bl-st-warn' };
    case 'EDO':           return { label: 'Đã nhận EDO', cls: 'bl-st-info' };
    case 'Released':
    case 'Delivered':     return { label: 'Đã giao hàng', cls: 'bl-st-success' };
    default:              return { label: 'Bản gốc', cls: 'bl-st-neutral' };
  }
}

/**
 * Render trang Quản lý Vận Đơn (Bill of Lading - B/L)
 * Chuẩn phong cách MISA AMIS tối giản
 */
export async function renderBillOfLading(container) {
  selectedId = null;

  container.innerHTML = `
    <div class="bl-page">

      <!-- TOOLBAR -->
      <div class="bl-toolbar">
        <div class="bl-toolbar-left">
          <button id="btnBLAdd" class="bl-btn bl-btn-primary" title="Tạo mới vận đơn đường biển">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Thêm mới
          </button>
          <div class="bl-divider"></div>
          <button id="btnBLEdit" class="bl-btn bl-btn-ghost" disabled title="Chỉnh sửa vận đơn đã chọn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
            Sửa
          </button>
          <button id="btnBLDetail" class="bl-btn bl-btn-ghost" disabled title="Xem chi tiết vận đơn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            Chi tiết
          </button>
          <button id="btnBLPrint" class="bl-btn bl-btn-ghost" disabled title="In bản B/L chuẩn A4">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
            In B/L
          </button>
          <button id="btnBLDelete" class="bl-btn bl-btn-ghost bl-btn-danger" disabled title="Xóa vận đơn đã chọn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            Xóa
          </button>
        </div>

        <div class="bl-toolbar-right">
          <select id="filterBLType" class="bl-select" aria-label="Lọc loại B/L">
            <option value="">Tất cả loại B/L</option>
            <option value="Master B/L">Master B/L (MBL)</option>
            <option value="House B/L">House B/L (HBL)</option>
            <option value="Telex Release">Surrendered / Telex</option>
            <option value="Seaway Bill">Seaway Bill</option>
          </select>
          <select id="filterBLCarrier" class="bl-select" aria-label="Lọc hãng tàu">
            <option value="">Tất cả hãng tàu</option>
            <option value="COSCO">COSCO</option>
            <option value="EVERGREEN">Evergreen</option>
            <option value="ONE">ONE</option>
            <option value="MAERSK">Maersk</option>
            <option value="WAN HAI">Wan Hai</option>
            <option value="SITC">SITC</option>
          </select>
          <div class="bl-search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="text" id="blSearchInput" placeholder="Tìm số B/L, tàu, container...">
          </div>
          <button id="btnBLExport" class="bl-btn bl-btn-ghost" title="Xuất danh sách ra file Excel">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            Xuất Excel
          </button>
          <button id="btnBLRefresh" class="bl-btn bl-btn-ghost bl-btn-icon" title="Nạp lại dữ liệu">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          </button>
        </div>
      </div>

      <!-- TABLE -->
      <div class="bl-table-wrap">
        <table class="bl-table" id="blTable">
          <thead>
            <tr>
              <th class="bl-col-check"><input type="checkbox" id="chkAllBL" title="Chọn tất cả"></th>
              <th class="bl-col-expand"></th>
              <th style="min-width:165px;">Số vận đơn (B/L)</th>
              <th style="min-width:150px;">Lô hàng &amp; Đối tác</th>
              <th style="min-width:155px;">Hãng tàu &amp; Chuyến</th>
              <th style="min-width:155px;">Cảng đi → đến</th>
              <th style="min-width:135px;">Container / Seal</th>
              <th style="width:105px; text-align:right;">Khối lượng</th>
              <th style="width:96px;">On-Board</th>
              <th style="width:120px;">Trạng thái</th>
              <th style="width:78px; text-align:center;">File Scan</th>
              <th class="bl-col-actions">Thao tác</th>
            </tr>
          </thead>
          <tbody id="blTbody">
            <tr><td colspan="12" class="bl-empty-state">Đang tải danh sách vận đơn...</td></tr>
          </tbody>
        </table>
      </div>

      <!-- FOOTER -->
      <div class="bl-footer">
        <div id="blPaginationText">Tổng số: 0 bản ghi</div>
        <div class="bl-pagination-controls" id="blPaginationButtons"></div>
        <div class="amis-page-size-select">
          <span>Hiển thị</span>
          <select id="blItemsPerPage" class="bl-select" style="min-width:62px; height:28px; padding:0 6px;">
            <option value="10" selected>10</option>
            <option value="25">25</option>
            <option value="50">50</option>
            <option value="100">100</option>
          </select>
          <span>dòng/trang</span>
        </div>
      </div>
    </div>
  `;

  setupBLEvents();
  await loadBLsData();
}

/**
 * Gán sự kiện cho các nút Toolbar và Filter
 */
function setupBLEvents() {
  document.getElementById('btnBLAdd')?.addEventListener('click', () => openBLModal());
  document.getElementById('btnBLEdit')?.addEventListener('click', () => {
    if (selectedId) {
      const bl = currentBLs.find(b => b.id === selectedId);
      if (bl) openBLModal(bl);
    }
  });
  document.getElementById('btnBLDetail')?.addEventListener('click', () => {
    if (selectedId) viewBLDetail(selectedId);
  });
  document.getElementById('btnBLPrint')?.addEventListener('click', () => {
    if (selectedId) printBL(selectedId);
  });
  document.getElementById('btnBLDelete')?.addEventListener('click', () => {
    if (selectedId) {
      const bl = currentBLs.find(b => b.id === selectedId);
      if (bl) deleteBL(selectedId, bl.blNumber);
    }
  });
  document.getElementById('btnBLRefresh')?.addEventListener('click', async () => {
    await loadBLsData();
    toast('Đã nạp lại dữ liệu vận đơn!', 'info');
  });
  document.getElementById('btnBLExport')?.addEventListener('click', () => exportBLExcel());

  // Filter events
  ['filterBLType', 'filterBLCarrier'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', filterBLsData);
  });
  document.getElementById('blSearchInput')?.addEventListener('input', filterBLsData);

  // Items per page
  document.getElementById('blItemsPerPage')?.addEventListener('change', (e) => {
    itemsPerPage = parseInt(e.target.value);
    currentPage = 1;
    renderPaginatedBLs();
  });

  // Check all header checkbox
  const chkAll = document.getElementById('chkAllBL');
  if (chkAll) {
    chkAll.addEventListener('change', (e) => {
      const checkboxes = document.querySelectorAll('.row-checkbox');
      checkboxes.forEach(cb => { cb.checked = e.target.checked; });
      if (e.target.checked && checkboxes.length > 0) {
        selectBLRow(checkboxes[0].value, false);
      } else {
        selectBLRow(null, false);
      }
    });
  }
}

/**
 * Tải dữ liệu B/L từ Backend
 */
async function loadBLsData() {
  const tbody = document.getElementById('blTbody');
  if (!tbody) return;

  try {
    const [invRes, docRes, shpRes] = await Promise.all([
      api.get('/api/invoices'),
      api.get('/api/documents?category=BillOfLading'),
      api.get('/api/shipments')
    ]);

    const invoices = invRes.data?.items || invRes.data || [];
    const blDocs = docRes.data?.items || docRes.data || [];
    const shipments = shpRes.data?.items || shpRes.data || [];

    // Filter B/Ls stored as invoices with type = 'BillOfLading'
    let blList = invoices.filter(i => i.type === 'BillOfLading').map(inv => {
      let meta = {};
      try {
        if (inv.notes && inv.notes.startsWith('{')) meta = JSON.parse(inv.notes);
      } catch (e) {}

      // Find matching document file strictly belonging to this B/L or shipment
      const doc = blDocs.find(d => 
        (d.entityId && String(d.entityId).toLowerCase() === String(inv.id).toLowerCase()) ||
        (d.shipmentId && inv.shipmentId && String(d.shipmentId).toLowerCase() === String(inv.shipmentId).toLowerCase() &&
          (!d.entityId || String(d.entityId).toLowerCase() === String(inv.id).toLowerCase()))
      );

      const shp = shipments.find(s => s.id === inv.shipmentId);

      return {
        id: inv.id,
        blNumber: inv.invoiceNumber,
        issueDate: inv.invoiceDate,
        shipmentId: inv.shipmentId,
        shipmentCode: inv.shipmentCode || shp?.shipmentCode || '---',
        partnerName: inv.partnerName || shp?.supplierName || shp?.customerName || '---',
        shipmentType: inv.shipmentType || shp?.type || 'Import',
        totalPackages: meta.packages || shp?.totalPackages || 0,
        grossWeight: meta.grossWeight || shp?.totalGrossWeight || 0,
        shippingLine: meta.shippingLine || '---',
        vesselVoyage: meta.vesselVoyage || (meta.vessel ? `${meta.vessel} / ${meta.voyage || ''}` : '---'),
        pol: meta.pol || shp?.portOfLoading || '---',
        pod: meta.pod || shp?.portOfDischarge || '---',
        containerNo: meta.containerNo || '---',
        sealNo: meta.sealNo || '---',
        blType: meta.blType || 'Master B/L',
        freightTerm: inv.paymentTerms || meta.freightTerm || (shp?.deliveryTerm === 'CIF' ? 'Freight Prepaid' : 'Freight Collect'),
        status: meta.status || 'Original',
        docId: doc?.id,
        docName: doc?.originalFileName || doc?.fileName || meta.attachedFileName,
        notes: meta.notes || (inv.notes && !inv.notes.startsWith('{') ? inv.notes : '')
      };
    });

    currentBLs = blList;
    filterBLsData();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="12" class="bl-empty-state" style="color:#dc2626;">Lỗi tải dữ liệu vận đơn: ${escapeHtml(err.message)}</td></tr>`;
  }
}

/**
 * Bộ lọc dữ liệu bảng
 */
function filterBLsData() {
  const q = document.getElementById('blSearchInput')?.value.toLowerCase().trim() || '';
  const blType = document.getElementById('filterBLType')?.value || '';
  const carrier = document.getElementById('filterBLCarrier')?.value || '';

  let filtered = currentBLs;

  if (q) {
    filtered = filtered.filter(b => {
      const blNum = (b.blNumber || '').toLowerCase();
      const shp = (b.shipmentCode || '').toLowerCase();
      const line = (b.shippingLine || '').toLowerCase();
      const vv = (b.vesselVoyage || '').toLowerCase();
      const cont = (b.containerNo || '').toLowerCase();
      const partner = (b.partnerName || '').toLowerCase();
      return blNum.includes(q) || shp.includes(q) || line.includes(q) || vv.includes(q) || cont.includes(q) || partner.includes(q);
    });
  }

  if (blType) {
    filtered = filtered.filter(b => (b.blType || '').toLowerCase().includes(blType.toLowerCase()));
  }

  if (carrier) {
    filtered = filtered.filter(b => (b.shippingLine || '').toLowerCase().includes(carrier.toLowerCase()));
  }

  currentFilteredBLs = filtered;
  currentPage = 1;
  renderPaginatedBLs();
}

/**
 * Phân trang dữ liệu
 */
function renderPaginatedBLs() {
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const pageItems = currentFilteredBLs.slice(startIndex, endIndex);

  renderBLTable(pageItems);

  const textEl = document.getElementById('blPaginationText');
  if (textEl) {
    textEl.textContent = currentFilteredBLs.length < currentBLs.length
      ? `Hiển thị: ${currentFilteredBLs.length} / ${currentBLs.length} bản ghi`
      : `Tổng số: ${currentFilteredBLs.length} bản ghi`;
  }

  renderPaginationControls();
  syncToolbarButtons();
}

/**
 * Render dữ liệu vào Table chuẩn MISA AMIS
 */
function renderBLTable(items) {
  const tbody = document.getElementById('blTbody');
  if (!tbody) return;

  if (items.length === 0) {
    tbody.innerHTML = `<tr><td colspan="12" class="bl-empty-state">Không có vận đơn nào phù hợp điều kiện lọc.</td></tr>`;
    return;
  }

  tbody.innerHTML = items.map(b => {
    const isCurSelected = selectedId === b.id;
    const dateStr = b.issueDate ? new Date(b.issueDate).toLocaleDateString('vi-VN') : '—';
    const typeShort = getBLTypeShort(b.blType);
    const st = getBLStatusMeta(b.status);
    const hasFile = !!b.docId;
    const polShort = b.pol?.split(',')[0] || '—';
    const podShort = b.pod?.split(',')[0] || '—';
    const routeText = `${polShort} → ${podShort}`;

    return `
      <tr data-id="${b.id}" class="bl-main-row ${isCurSelected ? 'selected' : ''}">
        <td class="bl-col-check">
          <input type="checkbox" class="row-checkbox" value="${b.id}" ${isCurSelected ? 'checked' : ''}>
        </td>
        <td class="bl-col-expand expand-btn" data-id="${b.id}" title="Mở rộng chi tiết">
          <svg class="chevron-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
        </td>
        <td>
          <div class="bl-cell-stack">
            <div class="bl-num-row">
              <span class="bl-code-link" onclick="window.viewBLDetail('${b.id}')" title="Xem chi tiết vận đơn">${escapeHtml(b.blNumber)}</span>
              <span class="bl-type-tag">${typeShort}</span>
            </div>
            <div class="bl-subline">${escapeHtml(b.freightTerm || 'Freight Prepaid')}</div>
          </div>
        </td>
        <td>
          <div class="bl-cell-stack">
            <a href="#" class="bl-shipment-link" onclick="window.appNavigateTo('shipment-detail', '${b.shipmentId}'); return false;" title="Mở lô hàng">${escapeHtml(b.shipmentCode || '—')}</a>
            <div class="bl-subline" style="max-width:165px;" title="${escapeHtml(b.partnerName || '')}">${escapeHtml(b.partnerName || '—')}</div>
          </div>
        </td>
        <td>
          <div class="bl-cell-stack">
            <div class="bl-carrier-name">${escapeHtml(b.shippingLine || '—')}</div>
            <div class="bl-subline" title="${escapeHtml(b.vesselVoyage || '')}">${escapeHtml(b.vesselVoyage || '—')}</div>
          </div>
        </td>
        <td>
          <div class="bl-route-text" title="${escapeHtml(`${b.pol || '—'} → ${b.pod || '—'}`)}">${escapeHtml(routeText)}</div>
        </td>
        <td>
          <div class="bl-cell-stack">
            <div class="bl-cont-code">${escapeHtml(b.containerNo || '—')}</div>
            <div class="bl-subline">Seal: ${escapeHtml(b.sealNo || '—')}</div>
          </div>
        </td>
        <td class="bl-num-cell">
          <div class="bl-cell-stack" style="align-items:flex-end;">
            <span class="bl-weight-val">${Number(b.grossWeight || 0).toLocaleString()} kg</span>
            <span class="bl-subline">${Number(b.totalPackages || 0).toLocaleString()} kiện</span>
          </div>
        </td>
        <td>
          <span class="bl-date-text">${dateStr}</span>
        </td>
        <td>
          <span class="bl-status-badge ${st.cls}">
            <span class="bl-status-dot"></span>
            ${st.label}
          </span>
        </td>
        <td style="text-align:center;">
          ${hasFile ? `
            <button type="button" class="bl-file-btn" onclick="window.downloadBLDoc('${b.docId}', '${escapeHtml(b.docName || '')}')" title="Tải file đính kèm: ${escapeHtml(b.docName || '')}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              File
            </button>
          ` : `<span style="color:#94a3b8; font-size:12px;">—</span>`}
        </td>
        <td class="bl-col-actions">
          <div class="bl-row-actions">
            <button type="button" class="bl-action-btn" title="Xem chi tiết / In B/L" onclick="window.viewBLDetail('${b.id}')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
            <button type="button" class="bl-action-btn" title="Chỉnh sửa" onclick="window.editBL('${b.id}')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
            </button>
            <button type="button" class="bl-action-btn bl-action-btn-danger" title="Xóa" onclick="window.deleteBL('${b.id}', '${escapeHtml(b.blNumber)}')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </td>
      </tr>

      <!-- Expandable Sub-Row -->
      <tr id="expand-row-${b.id}" class="expand-row" style="display: none;">
        <td colspan="12">
          <div class="bl-expand-grid">
            <div class="bl-expand-card">
              <div class="bl-expand-title">Hải trình &amp; Cảng biển</div>
              <div class="bl-expand-kv">
                <div><span class="k">Hãng tàu:</span> <strong>${escapeHtml(b.shippingLine || '—')}</strong></div>
                <div><span class="k">Tàu / Chuyến:</span> <strong>${escapeHtml(b.vesselVoyage || '—')}</strong></div>
                <div><span class="k">Cảng xếp (POL):</span> <strong>${escapeHtml(b.pol || '—')}</strong></div>
                <div><span class="k">Cảng dỡ (POD):</span> <strong>${escapeHtml(b.pod || '—')}</strong></div>
                <div><span class="k">Ngày phát hành:</span> <strong>${dateStr}</strong></div>
              </div>
            </div>

            <div class="bl-expand-card">
              <div class="bl-expand-title">Container &amp; Quy cách hàng</div>
              <div class="bl-expand-kv">
                <div><span class="k">Số Container:</span> <strong style="color:#0266b3; font-family:monospace;">${escapeHtml(b.containerNo || '—')}</strong></div>
                <div><span class="k">Số Chì (Seal):</span> <strong>${escapeHtml(b.sealNo || '—')}</strong></div>
                <div><span class="k">Số lượng kiện:</span> <strong>${Number(b.totalPackages || 0).toLocaleString()} kiện</strong></div>
                <div><span class="k">Gross Weight:</span> <strong>${Number(b.grossWeight || 0).toLocaleString()} kg</strong></div>
                <div><span class="k">Điều kiện cước:</span> <strong>${escapeHtml(b.freightTerm || '—')}</strong></div>
              </div>
            </div>

            <div class="bl-expand-card">
              <div class="bl-expand-title">Chứng từ &amp; Ghi chú</div>
              <div class="bl-expand-kv">
                <div><span class="k">Loại / Trạng thái:</span> <strong>${escapeHtml(b.blType || 'Master B/L')} · ${st.label}</strong></div>
                <div><span class="k">File đính kèm:</span> <strong>${escapeHtml(b.docName || 'Chưa tải lên')}</strong></div>
                <div><span class="k">Ghi chú:</span> ${escapeHtml(b.notes || 'Không có ghi chú thêm.')}</div>
                <div style="margin-top: 6px; display: flex; gap: 6px;">
                  <button type="button" class="bl-btn bl-btn-ghost" style="height:26px; font-size:12px;" onclick="window.viewBLDetail('${b.id}')">Xem bản in B/L</button>
                  <button type="button" class="bl-btn bl-btn-ghost" style="height:26px; font-size:12px;" onclick="window.handleDownloadBL('${b.id}')">Tải chứng từ</button>
                </div>
              </div>
            </div>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Row click & expand event listeners
  tbody.querySelectorAll('.bl-main-row').forEach(tr => {
    tr.addEventListener('click', (e) => {
      if (e.target.tagName === 'BUTTON' || e.target.closest('button') || e.target.tagName === 'A') return;
      if (e.target.closest('.expand-btn')) {
        toggleExpandRow(tr.getAttribute('data-id'));
        return;
      }
      selectBLRow(tr.getAttribute('data-id'));
    });
  });
}

/**
 * Mở/đóng dòng mở rộng chi tiết (Expandable row)
 */
function toggleExpandRow(id) {
  const row = document.getElementById(`expand-row-${id}`);
  const btn = document.querySelector(`.expand-btn[data-id="${id}"] .chevron-icon`);
  if (!row) return;

  const isHidden = row.style.display === 'none';
  row.style.display = isHidden ? 'table-row' : 'none';
  if (btn) {
    btn.style.transform = isHidden ? 'rotate(180deg)' : 'rotate(0deg)';
  }
}

/**
 * Chọn 1 dòng trong bảng và đồng bộ các nút Toolbar MISA AMIS
 */
function selectBLRow(id, toggle = true) {
  if (toggle && selectedId === id) {
    selectedId = null;
  } else {
    selectedId = id;
  }

  const tbody = document.getElementById('blTbody');
  if (tbody) {
    tbody.querySelectorAll('.bl-main-row').forEach(tr => {
      const isCur = tr.getAttribute('data-id') === selectedId;
      tr.classList.toggle('selected', isCur);
      const cb = tr.querySelector('.row-checkbox');
      if (cb) cb.checked = isCur;
    });
  }

  syncToolbarButtons();
}

/**
 * Đồng bộ trạng thái Enable/Disable của các nút trên Toolbar
 */
function syncToolbarButtons() {
  const hasSel = !!selectedId;
  const btnEdit = document.getElementById('btnBLEdit');
  const btnDetail = document.getElementById('btnBLDetail');
  const btnPrint = document.getElementById('btnBLPrint');
  const btnDelete = document.getElementById('btnBLDelete');

  if (btnEdit) btnEdit.disabled = !hasSel;
  if (btnDetail) btnDetail.disabled = !hasSel;
  if (btnPrint) btnPrint.disabled = !hasSel;
  if (btnDelete) btnDelete.disabled = !hasSel;
}

/**
 * Tạo các nút phân trang
 */
function renderPaginationControls() {
  const container = document.getElementById('blPaginationButtons');
  if (!container) return;

  const totalPages = Math.ceil(currentFilteredBLs.length / itemsPerPage) || 1;
  container.innerHTML = '';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'bl-page-btn';
  prevBtn.textContent = 'Trước';
  prevBtn.disabled = currentPage === 1;
  prevBtn.onclick = () => { currentPage--; renderPaginatedBLs(); };
  container.appendChild(prevBtn);

  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || (i >= currentPage - 2 && i <= currentPage + 2)) {
      const pageBtn = document.createElement('button');
      pageBtn.type = 'button';
      pageBtn.className = `bl-page-btn ${i === currentPage ? 'active' : ''}`;
      pageBtn.textContent = i;
      pageBtn.onclick = () => { currentPage = i; renderPaginatedBLs(); };
      container.appendChild(pageBtn);
    } else if (i === currentPage - 3 || i === currentPage + 3) {
      const dots = document.createElement('span');
      dots.textContent = '...';
      dots.style.padding = '0 4px';
      dots.style.color = '#94a3b8';
      container.appendChild(dots);
    }
  }

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'bl-page-btn';
  nextBtn.textContent = 'Sau';
  nextBtn.disabled = currentPage === totalPages;
  nextBtn.onclick = () => { currentPage++; renderPaginatedBLs(); };
  container.appendChild(nextBtn);
}

/**
 * Xuất dữ liệu B/L ra Excel qua SheetJS
 */
export function exportBLExcel() {
  if (currentFilteredBLs.length === 0) {
    toast('Không có dữ liệu vận đơn để xuất Excel!', 'warning');
    return;
  }

  if (typeof XLSX === 'undefined') {
    toast('Thư viện SheetJS chưa được tải!', 'error');
    return;
  }

  try {
    const excelData = currentFilteredBLs.map((b, index) => ({
      'STT': index + 1,
      'Số Vận Đơn (B/L No.)': b.blNumber,
      'Loại B/L': b.blType || 'Master B/L',
      'Mã Lô Hàng': b.shipmentCode || '---',
      'Đối Tác': b.partnerName || '---',
      'Loại Lô Hàng': b.shipmentType === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu',
      'Hãng Tàu': b.shippingLine || '---',
      'Tên Tàu & Chuyến': b.vesselVoyage || '---',
      'Cảng Đi (POL)': b.pol || '---',
      'Cảng Đến (POD)': b.pod || '---',
      'Ngày Phát Hành / On-Board': b.issueDate ? new Date(b.issueDate).toLocaleDateString('vi-VN') : '---',
      'Số Container': b.containerNo || '---',
      'Số Chì (Seal No.)': b.sealNo || '---',
      'Số Kiện': b.totalPackages || 0,
      'Gross Weight (KG)': b.grossWeight || 0,
      'Điều Kiện Cước': b.freightTerm || 'Freight Prepaid',
      'Trạng Thái': b.status || 'Original',
      'File Scan': b.docName || 'Chưa đính kèm',
      'Ghi Chú': b.notes || ''
    }));

    const worksheet = XLSX.utils.json_to_sheet(excelData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Van_Don_BL');

    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    XLSX.writeFile(workbook, `Danh_Sach_Van_Don_BL_${todayStr}.xlsx`);
    toast(`Đã xuất ${currentFilteredBLs.length} vận đơn ra Excel thành công!`, 'success');
  } catch (err) {
    toast(`Lỗi khi xuất file Excel: ${err.message}`, 'error');
  }
}
window.exportBLExcel = exportBLExcel;

/**
 * Modal Xem Chi Tiết Vận Đơn Quốc Tế (Bill of Lading Viewer)
 */
export async function viewBLDetail(blId, blData = null) {
  let bl = blData || currentBLs.find(b => b.id === blId);
  if (!bl && blId) {
    try {
      const res = await api.get(`/api/invoices/${blId}`);
      const inv = res.data;
      if (inv) {
        let meta = {};
        try { if (inv.notes && inv.notes.startsWith('{')) meta = JSON.parse(inv.notes); } catch (e) {}
        bl = {
          id: inv.id,
          blNumber: inv.invoiceNumber,
          issueDate: inv.invoiceDate,
          shipmentId: inv.shipmentId,
          shipmentCode: inv.shipmentCode || '---',
          partnerName: inv.partnerName || '---',
          shippingLine: meta.shippingLine || 'COSCO SHIPPING',
          vesselVoyage: meta.vesselVoyage || 'COSCO PRIDE / 024E',
          pol: meta.pol || 'Shanghai Port, China',
          pod: meta.pod || 'Cat Lai Port, Ho Chi Minh City',
          containerNo: meta.containerNo || 'TGHU9843210',
          sealNo: meta.sealNo || 'SL-88992',
          totalPackages: meta.packages || 0,
          grossWeight: meta.grossWeight || 0,
          blType: meta.blType || 'Master B/L',
          freightTerm: inv.paymentTerms || meta.freightTerm || 'Freight Prepaid',
          status: meta.status || 'Original',
          notes: meta.notes || ''
        };
      }
    } catch(e) {}
  }
  if (!bl) return;

  const content = `
    <div style="padding: 10px 0;">
      <div class="bl-doc-container" id="bl-print-area">
        <!-- 1. B/L Official Header -->
        <div class="bl-doc-header">
          <div>
            <div class="bl-doc-carrier-brand">${bl.shippingLine}</div>
            <div class="bl-doc-carrier-sub">BILL OF LADING FOR OCEAN TRANSPORT OR MULTIMODAL TRANSPORT</div>
            <div class="bl-doc-type-text">Standard BIMCO / FIATA Format • Negotiable Ocean Bill of Lading</div>
          </div>
          <div class="bl-doc-number-box">
            <div class="bl-doc-number-label">B/L NUMBER (SỐ VẬN ĐƠN)</div>
            <div class="bl-doc-number-val">${bl.blNumber}</div>
            <div style="margin-top: 4px; display: flex; gap: 4px; justify-content: flex-end;">
              <span class="status-chip chip-transit" style="background:#e0f2fe; color:#0369a1; font-weight:700;">${bl.blType}</span>
              <span class="status-chip chip-completed" style="font-weight:700;">${bl.status}</span>
            </div>
          </div>
        </div>

        <!-- 2. Parties Grid (Shipper, Consignee) -->
        <div class="bl-doc-grid-2">
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">SHIPPER / CONSIGNOR (NGƯỜI GỬI HÀNG):</div>
            <div class="bl-doc-box-title">${bl.partnerName}</div>
            <div class="bl-doc-box-sub">NO. 128, GONGYE 2ND RD., DOULIU CITY, YUNLIN COUNTY 640, TAIWAN<br>TEL: +886 5 551 8899 | TAX CODE: TW89234102</div>
          </div>
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">CONSIGNEE (NGƯỜI NHẬN HÀNG):</div>
            <div class="bl-doc-box-title">CONG TY TNHH XUAT NHAP KHAU IMEX N VIETNAM</div>
            <div class="bl-doc-box-sub">CAT LAI INDUSTRIAL ZONE, THU DUC CITY, HO CHI MINH CITY, VIETNAM<br>TAX CODE: 0318992011 | EMAIL: LOGISTICS@IMEXN.COM</div>
          </div>
        </div>

        <!-- 3. Notify Party -->
        <div class="bl-doc-box" style="border-bottom: 1px solid #cbd5e1; background: #fafafa;">
          <div class="bl-doc-box-label">NOTIFY PARTY (BÊN ĐƯỢC THÔNG BÁO HÀNG ĐẾN):</div>
          <div style="font-size: 12px; font-weight: 700; color: #0f172a;">SAME AS CONSIGNEE (HOẶC ĐẠI LÝ FORWARDER TẠI CẢNG ĐÍCH)</div>
          <div style="font-size: 11px; color: #64748b; margin-top: 2px;">Lô hàng liên kết: <strong>${bl.shipmentCode}</strong></div>
        </div>

        <!-- 4. Vessel, POL, POD Grid -->
        <div class="bl-doc-grid-4">
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">OCEAN VESSEL & VOY NO.</div>
            <div style="font-size: 12.5px; font-weight: 800; color: #0369a1;">${bl.vesselVoyage}</div>
          </div>
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">PORT OF LOADING (POL)</div>
            <div style="font-size: 12px; font-weight: 700; color: #0f172a;">${bl.pol}</div>
          </div>
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">PORT OF DISCHARGE (POD)</div>
            <div style="font-size: 12px; font-weight: 700; color: #0f172a;">${bl.pod}</div>
          </div>
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">PLACE OF DELIVERY</div>
            <div style="font-size: 12px; font-weight: 700; color: #0f172a;">Cat Lai CY / ICD, Vietnam</div>
          </div>
        </div>

        <!-- 5. Cargo Table -->
        <table class="bl-doc-table-cargo">
          <thead>
            <tr>
              <th style="width: 25%;">Container No. / Seal No.</th>
              <th style="width: 15%;">Marks & Numbers</th>
              <th style="width: 35%;">No. of Packages & Description of Goods</th>
              <th style="width: 13%; text-align: right;">Gross Weight</th>
              <th style="width: 12%; text-align: right;">Measurement</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <div style="font-family: monospace; font-size: 13px; font-weight: 800; color: #0284c7;">${bl.containerNo || 'TGHU9843210'}</div>
                <div style="font-size: 11px; color: #64748b; margin-top: 3px;">Seal No: <strong>${bl.sealNo || 'SL-88992'}</strong></div>
                <div style="font-size: 10.5px; color: #475569; margin-top: 2px;">40' High Cube Dry (40HQ)</div>
              </td>
              <td>
                <div style="font-weight: 700;">N/M</div>
                <div style="font-size: 10.5px; color: #64748b;">(SHP: ${bl.shipmentCode})</div>
              </td>
              <td>
                <div style="font-weight: 800; color: #0f172a;">${bl.totalPackages || 222} PACKAGES / KIỆN</div>
                <div style="color: #334155; margin-top: 2px;">100% POLYESTER FILAMENT YARN (SỢI DỆT CÔNG NGHIỆP)</div>
                <div style="font-size: 10.5px; color: #64748b; margin-top: 3px; font-style: italic;">SAID TO CONTAIN / SHIPPED ON BOARD CLEAN</div>
              </td>
              <td style="text-align: right;">
                <div style="font-weight: 800; color: #0f172a; font-size: 12.5px;">${Number(bl.grossWeight || 22).toLocaleString()} KGS</div>
                <div style="font-size: 10.5px; color: #64748b;">Net: ${(Number(bl.grossWeight || 22) * 0.95).toFixed(0)} KGS</div>
              </td>
              <td style="text-align: right; font-weight: 700; color: #0f172a;">
                15.50 CBM
              </td>
            </tr>
          </tbody>
        </table>

        <!-- 6. Freight Details & Issue Information -->
        <div class="bl-doc-footer-meta">
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">FREIGHT & CHARGES</div>
            <div style="font-size: 12.5px; font-weight: 800; color: #15803d;">${bl.freightTerm}</div>
            <div style="font-size: 10.5px; color: #64748b; margin-top: 2px;">Freight payable at destination / origin</div>
          </div>
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">SHIPPED ON BOARD DATE</div>
            <div style="font-size: 12.5px; font-weight: 700; color: #0f172a;">${bl.issueDate ? new Date(bl.issueDate).toLocaleDateString('vi-VN') : '---'}</div>
            <div style="font-size: 10.5px; color: #64748b; margin-top: 2px;">Originals: 3/3 (THREE ORIGINAL B/L)</div>
          </div>
          <div class="bl-doc-box">
            <div class="bl-doc-box-label">PLACE & DATE OF ISSUE</div>
            <div style="font-size: 12px; font-weight: 700; color: #0f172a;">Cat Lai, ${bl.issueDate ? new Date(bl.issueDate).toLocaleDateString('vi-VN') : '---'}</div>
          </div>
        </div>

        <!-- 7. Stamp & Signature Block -->
        <div class="bl-doc-sign-area">
          <div>
            <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase;">SPECIAL INSTRUCTIONS / NOTES:</div>
            <div style="font-size: 11px; color: #334155; max-width: 450px; margin-top: 2px;">${bl.notes || 'Hàng nguyên container FCL/FCL. Miễn phí lưu bãi DEM/DET 14 ngày tại cảng đến.'}</div>
          </div>
          <div class="bl-doc-stamp-box">
            <div>SIGNED FOR THE CARRIER</div>
            <div style="font-weight: 800; font-size: 12px; margin-top: 2px;">${bl.shippingLine}</div>
            <div style="font-size: 10px; color: #64748b;">AS CARRIER / AUTHORIZED AGENT</div>
          </div>
        </div>

        ${bl.docName ? `
          <div style="padding: 10px 16px; background: #f8fafc; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: center;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-weight: 600; color: #334155; font-size: 12px;">File scan đính kèm:</span>
              <span style="font-weight: 600; font-size: 12px; color: #0f172a;">${escapeHtml(bl.docName)}</span>
            </div>
            ${bl.docId ? `
              <button type="button" class="btn btn-default btn-sm" onclick="window.downloadBLDoc('${bl.docId}', '${escapeHtml(bl.docName)}')">
                Tải file scan B/L
              </button>
            ` : ''}
          </div>
        ` : ''}
      </div>

      <!-- Bottom Actions Toolbar (No-Print) -->
      <div class="no-print" style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; max-width: 860px; margin-left: auto; margin-right: auto;">
        <button class="btn btn-default" onclick="window.handleDownloadBL('${bl.id}')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
          Tải dữ liệu B/L
        </button>
        <button class="btn btn-default" onclick="window.printBL('${bl.id}')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
          In khổ A4
        </button>
        <button class="btn btn-primary" onclick="window.editBL('${bl.id}')" style="color: #ffffff;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>
          Chỉnh sửa
        </button>
        <button class="btn btn-default" id="btn-close-bl-view">
          Đóng
        </button>
      </div>
    </div>
  `;

  openModal(`Chi Tiết Vận Đơn Đường Biển: ${bl.blNumber}`, content);
  document.getElementById('btn-close-bl-view')?.addEventListener('click', closeModal);
}
window.viewBLDetail = viewBLDetail;

/**
 * Tải file đính kèm của B/L
 */
window.downloadBLDoc = async function(docId, fileName) {
  try {
    const token = getToken();
    const res = await fetch(`${API_BASE}/api/documents/${docId}/download`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Không thể tải file đính kèm');
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'Bill_of_Lading_File';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    toast('Đã tải file B/L thành công!', 'success');
  } catch (err) {
    toast(`Lỗi khi tải file: ${err.message}`, 'error');
  }
};

/**
 * Tải dữ liệu B/L
 */
window.handleDownloadBL = async function(blId, blData = null) {
  let bl = blData || currentBLs.find(b => b.id === blId);
  if (!bl && blId) {
    try {
      const [invRes, docRes] = await Promise.all([
        api.get(`/api/invoices/${blId}`).catch(() => null),
        api.get(`/api/documents?entityType=Invoice&entityId=${blId}`).catch(() => ({ data: [] }))
      ]);
      const inv = invRes?.data;
      const docs = docRes?.data?.items || docRes?.data || [];
      if (inv) {
        let meta = {};
        try { if (inv.notes && inv.notes.startsWith('{')) meta = JSON.parse(inv.notes); } catch (e) {}
        bl = {
          id: inv.id,
          blNumber: inv.invoiceNumber,
          issueDate: inv.invoiceDate,
          shipmentId: inv.shipmentId,
          shipmentCode: inv.shipmentCode || '---',
          partnerName: inv.partnerName || '---',
          shippingLine: meta.shippingLine || 'COSCO SHIPPING',
          vesselVoyage: meta.vesselVoyage || 'COSCO PRIDE / 024E',
          pol: meta.pol || 'Shanghai Port, China',
          pod: meta.pod || 'Cat Lai Port, Ho Chi Minh City',
          containerNo: meta.containerNo || 'TGHU9843210',
          sealNo: meta.sealNo || 'SL-88992',
          totalPackages: meta.packages || 0,
          grossWeight: meta.grossWeight || 0,
          blType: meta.blType || 'Master B/L',
          freightTerm: inv.paymentTerms || meta.freightTerm || 'Freight Prepaid',
          status: meta.status || 'Original',
          docId: docs[0]?.id,
          docName: docs[0]?.originalFileName || docs[0]?.fileName,
          notes: meta.notes || ''
        };
      }
    } catch(e) {}
  }
  if (!bl) return;

  if (bl.docId) {
    await window.downloadBLDoc(bl.docId, bl.docName);
  } else {
    toast(`Đang xuất dữ liệu vận đơn ${bl.blNumber}...`, 'info');
    const content = `================================================================================
                    BILL OF LADING FOR OCEAN TRANSPORT
                          ${bl.shippingLine}
================================================================================
B/L NUMBER:          ${bl.blNumber}
B/L TYPE:            ${bl.blType}
STATUS:              ${bl.status}
FREIGHT TERM:        ${bl.freightTerm}
ISSUE DATE:          ${bl.issueDate ? new Date(bl.issueDate).toLocaleDateString('vi-VN') : 'N/A'}

SHIPPER:             ${bl.partnerName}
CONSIGNEE:           CONG TY TNHH XUAT NHAP KHAU IMEX N VIETNAM
NOTIFY PARTY:        SAME AS CONSIGNEE

VESSEL / VOYAGE:     ${bl.vesselVoyage}
PORT OF LOADING:     ${bl.pol}
PORT OF DISCHARGE:   ${bl.pod}
PLACE OF DELIVERY:   Cat Lai CY, Ho Chi Minh City, Vietnam

CONTAINER NO.:       ${bl.containerNo}
SEAL NO.:            ${bl.sealNo}
TOTAL PACKAGES:      ${bl.totalPackages} PACKAGES / KIEN
GROSS WEIGHT:        ${bl.grossWeight} KGS
MEASUREMENT:         15.50 CBM
GOODS DESCRIPTION:   100% POLYESTER FILAMENT YARN (SOI DET CONG NGHIEP)
LINKED SHIPMENT:     ${bl.shipmentCode}
NOTES:               ${bl.notes || 'None'}
================================================================================
Signed for the Carrier: ${bl.shippingLine}
`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bill_of_Lading_${bl.blNumber}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    toast(`Đã tải chứng từ vận đơn ${bl.blNumber} thành công!`, 'success');
  }
};

/**
 * In B/L khổ A4 chuẩn
 */
window.printBL = function(blId) {
  const printContent = document.getElementById('bl-print-area');
  if (printContent) {
    window.print();
  } else {
    window.viewBLDetail(blId);
    setTimeout(() => window.print(), 350);
  }
};

/**
 * Mở modal chỉnh sửa B/L
 */
window.editBL = function(blId) {
  const bl = currentBLs.find(b => b.id === blId);
  openBLModal(bl);
};

/**
 * Mở modal tạo mới hoặc chỉnh sửa B/L
 */
export async function openBLModal(bl = null, onSaved = null, defaultShipmentId = null) {
  const isEdit = !!bl;
  let shipments = [], existingBLs = [];
  try {
    const [res, invRes] = await Promise.all([
      api.get('/api/shipments?pageSize=200'),
      api.get('/api/invoices?pageSize=500').catch(() => ({ data: [] }))
    ]);
    shipments = res.data?.items || res.data || [];
    const allInvs = invRes.data?.items || invRes.data || [];
    existingBLs = allInvs.filter(i => i.type === 'BillOfLading');
  } catch (e) {}

  const hasExistingBL = (shipId) => {
    const sid = String(shipId || '').toLowerCase();
    if (!sid) return false;
    return existingBLs.some(i => String(i.shipmentId || '').toLowerCase() === sid && (!isEdit || String(i.id || '').toLowerCase() !== String(bl?.id || '').toLowerCase()));
  };

  const targetShipmentId = bl?.shipmentId || defaultShipmentId;
  if (!isEdit && targetShipmentId && hasExistingBL(targetShipmentId)) {
    toast('Mỗi lô hàng chỉ được phép có 1 Vận đơn (B/L)! Vui lòng xóa vận đơn hiện tại nếu muốn tạo lại.', 'warning');
    return;
  }

  const activeShipments = shipments.filter(s => {
    if (targetShipmentId && String(s.id).toLowerCase() === String(targetShipmentId).toLowerCase()) return true;
    if (s.status === 'Completed' || s.status === 'Cancelled') return false;
    return !hasExistingBL(s.id);
  });

  const shpOptions = activeShipments.map(s => `
    <option value="${s.id}" ${targetShipmentId && String(s.id).toLowerCase() === String(targetShipmentId).toLowerCase() ? 'selected' : ''} 
      data-code="${s.shipmentCode}" 
      data-pol="${s.portOfLoading || ''}" 
      data-pod="${s.portOfDischarge || ''}" 
      data-partner="${s.supplierName || s.customerName || ''}"
      data-gw="${s.totalGrossWeight || ''}"
      data-qty="${s.totalQuantity || ''}">
      ${s.shipmentCode} - ${s.supplierName || s.customerName || 'Lô hàng'} (${s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'})
    </option>
  `).join('');

  const defaultDate = bl?.issueDate ? bl.issueDate.split('T')[0] : new Date().toISOString().split('T')[0];

  const content = `
    <form id="form-bl" class="sdw-form">
      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">1. Thông tin vận đơn &amp; Lô hàng</span>
          <span class="sdw-section-sub">Tối đa 1 Vận đơn (B/L) mỗi lô hàng</span>
        </div>
        <div class="sdw-grid-2" style="margin-bottom:10px;">
          <div class="sdw-field">
            <label class="sdw-label required">Lô Hàng Liên Kết</label>
            <select id="bl-shipment-id" class="sdw-select" required ${defaultShipmentId ? 'disabled' : ''}>
              <option value="">-- Chọn lô hàng liên kết --</option>
              ${shpOptions}
            </select>
          </div>
          <div class="sdw-field">
            <label class="sdw-label required">Số Vận Đơn (B/L Number)</label>
            <input type="text" id="bl-number" class="sdw-input" required placeholder="VD: COSU63289104, ONE12345678..." value="${bl?.blNumber || ''}" style="font-family: ui-monospace, Consolas, monospace; font-weight: 700; color: #0266b3;">
          </div>
        </div>
        <div class="sdw-grid-3">
          <div class="sdw-field">
            <label class="sdw-label">Loại Vận Đơn (B/L Type)</label>
            <select id="bl-type" class="sdw-select">
              <option value="Master B/L" ${bl?.blType === 'Master B/L' ? 'selected' : ''}>Master B/L (MBL)</option>
              <option value="House B/L" ${bl?.blType === 'House B/L' ? 'selected' : ''}>House B/L (HBL)</option>
              <option value="Telex Release" ${bl?.blType === 'Telex Release' ? 'selected' : ''}>Surrendered / Telex Release</option>
              <option value="Seaway Bill" ${bl?.blType === 'Seaway Bill' ? 'selected' : ''}>Seaway Bill</option>
            </select>
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Ngày On-Board / Phát Hành</label>
            <input type="date" id="bl-issue-date" class="sdw-input" value="${defaultDate}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Trạng Thái Vận Đơn</label>
            <select id="bl-status" class="sdw-select">
              <option value="Draft" ${bl?.status === 'Draft' ? 'selected' : ''}>1. Draft B/L (Đang kiểm tra)</option>
              <option value="Confirmed" ${bl?.status === 'Confirmed' ? 'selected' : ''}>2. B/L Confirmed (Đã xác nhận nội dung)</option>
              <option value="OnBoard" ${bl?.status === 'OnBoard' ? 'selected' : ''}>3. On Board (Đã xếp lên tàu)</option>
              <option value="Original" ${(!bl?.status || bl?.status === 'Original') ? 'selected' : ''}>4. Original (B/L Gốc phát hành)</option>
              <option value="Surrendered" ${bl?.status === 'Surrendered' ? 'selected' : ''}>5. Telex Release / Surrendered (Đã điện giao)</option>
              <option value="ArrivalNotice" ${bl?.status === 'ArrivalNotice' ? 'selected' : ''}>6. Arrival Notice (Đã có thông báo hàng đến)</option>
              <option value="EDO" ${bl?.status === 'EDO' ? 'selected' : ''}>7. EDO (Đã nhận lệnh giao hàng điện tử)</option>
              <option value="Released" ${bl?.status === 'Released' ? 'selected' : ''}>8. Delivery Completed (Đã hoàn tất giao nhận)</option>
            </select>
          </div>
        </div>
      </div>

      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">2. Tuyến vận chuyển &amp; Container</span>
          <span class="sdw-section-sub">Thông tin tàu, cảng, container &amp; trọng lượng</span>
        </div>
        <div class="sdw-grid-2" style="margin-bottom:10px;">
          <div class="sdw-field">
            <label class="sdw-label">Hãng Tàu / Vận Chuyển</label>
            <input type="text" id="bl-shipping-line" class="sdw-input" placeholder="COSCO, EVERGREEN, ONE, MAERSK..." value="${bl?.shippingLine || 'COSCO SHIPPING'}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Tên Tàu &amp; Chuyến (Vessel/Voy)</label>
            <input type="text" id="bl-vessel-voyage" class="sdw-input" placeholder="VD: COSCO PRIDE / 024E" value="${bl?.vesselVoyage || ''}">
          </div>
        </div>
        <div class="sdw-grid-3" style="margin-bottom:10px;">
          <div class="sdw-field">
            <label class="sdw-label">Cảng Xếp Hàng (POL)</label>
            <input type="text" id="bl-pol" class="sdw-input" placeholder="Cảng xếp hàng..." value="${bl?.pol || 'Shanghai Port, China'}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Cảng Dỡ Hàng (POD)</label>
            <input type="text" id="bl-pod" class="sdw-input" placeholder="Cảng dỡ hàng..." value="${bl?.pod || 'Cat Lai Port, Ho Chi Minh City'}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Điều Kiện Cước (Freight)</label>
            <select id="bl-freight-term" class="sdw-select">
              <option value="Freight Prepaid" ${bl?.freightTerm === 'Freight Prepaid' ? 'selected' : ''}>Freight Prepaid (CIF, CFR)</option>
              <option value="Freight Collect" ${bl?.freightTerm === 'Freight Collect' ? 'selected' : ''}>Freight Collect (FOB, EXW)</option>
            </select>
          </div>
        </div>
        <div class="sdw-grid-4">
          <div class="sdw-field">
            <label class="sdw-label">Số Container</label>
            <input type="text" id="bl-container-no" class="sdw-input" placeholder="TGHU9843210..." value="${bl?.containerNo || ''}" style="font-family: ui-monospace, Consolas, monospace;">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Số Chì (Seal No.)</label>
            <input type="text" id="bl-seal-no" class="sdw-input" placeholder="SL-88992..." value="${bl?.sealNo || ''}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Số Kiện (Packages)</label>
            <input type="number" id="bl-packages" class="sdw-input" placeholder="222" value="${bl?.totalPackages || ''}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Tổng GW (kg)</label>
            <input type="number" step="0.01" id="bl-gw" class="sdw-input" placeholder="0" value="${bl?.grossWeight || ''}">
          </div>
        </div>
      </div>

      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">3. Tệp Scan B/L &amp; Ghi chú</span>
        </div>
        <div class="sdw-file-drop" style="margin-bottom:10px;">
          <input type="file" id="bl-file" class="sdw-input" style="height:auto; padding:6px 8px;">
          ${bl?.docName
            ? `<div class="sdw-hint" style="color:#15803d;">File hiện tại: <strong>${escapeHtml(bl.docName)}</strong> (chọn file mới nếu muốn thay thế)</div>`
            : `<span class="sdw-hint">Hệ thống tự động lưu file vào Kho chứng từ danh mục "Vận đơn (B/L)".</span>`}
        </div>
        <div class="sdw-field">
          <label class="sdw-label">Ghi Chú</label>
          <textarea id="bl-notes" class="sdw-textarea" rows="2" placeholder="Ghi chú về đại lý giao nhận, điều kiện trả vỏ container, free time DEM/DET...">${bl?.notes || ''}</textarea>
        </div>
      </div>
    </form>
  `;

  const blFooter = `
    <div class="sdw-footer-left">Kéo bôi đen văn bản thoải mái — không tự đóng khi di chuột ra ngoài</div>
    <div class="sdw-footer-right">
      <button type="button" class="btn btn-default" id="btn-cancel-bl">Hủy Bỏ</button>
      <button type="submit" form="form-bl" class="btn btn-primary" style="color: #ffffff;">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
        ${isEdit ? 'Lưu Thay Đổi' : 'Tạo Vận Đơn'}
      </button>
    </div>
  `;

  const blTitle = `<span class="sdw-badge">B/L</span><span>${isEdit ? `Chỉnh Sửa Vận Đơn: ${escapeHtml(bl.blNumber)}` : 'Tạo Mới Vận Đơn Đường Biển (Bill of Lading)'}</span>`;
  openDrawer(blTitle, content, blFooter, '800px');

  // Auto-fill from shipment change
  const selShp = document.getElementById('bl-shipment-id');
  selShp?.addEventListener('change', (e) => {
    const sel = e.target;
    const opt = sel.options[sel.selectedIndex];
    if (opt && opt.value) {
      const pol = opt.getAttribute('data-pol');
      const pod = opt.getAttribute('data-pod');
      const gw = opt.getAttribute('data-gw');
      const qty = opt.getAttribute('data-qty');
      const code = opt.getAttribute('data-code');

      if (pol && !document.getElementById('bl-pol').value) document.getElementById('bl-pol').value = pol;
      if (pod && !document.getElementById('bl-pod').value) document.getElementById('bl-pod').value = pod;
      if (gw && !document.getElementById('bl-gw').value) document.getElementById('bl-gw').value = gw;
      if (qty && !document.getElementById('bl-packages').value) document.getElementById('bl-packages').value = qty;
      if (code && !document.getElementById('bl-number').value) document.getElementById('bl-number').value = `COSU-${code}`;
    }
  });

  if (!isEdit && targetShipmentId && selShp) {
    selShp.dispatchEvent(new Event('change'));
  }

  document.getElementById('btn-cancel-bl')?.addEventListener('click', closeModal);

  document.getElementById('form-bl')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const shipmentId = defaultShipmentId || document.getElementById('bl-shipment-id').value;
    const blNumber = document.getElementById('bl-number').value.trim();
    if (!shipmentId) { toast('Vui lòng chọn lô hàng liên kết!', 'warning'); return; }
    if (!blNumber) { toast('Vui lòng nhập số vận đơn B/L!', 'warning'); return; }
    if (!isEdit && hasExistingBL(shipmentId)) {
      toast('Mỗi lô hàng chỉ được phép có 1 Vận đơn (B/L)!', 'warning');
      return;
    }

    const meta = {
      blType: document.getElementById('bl-type').value,
      shippingLine: document.getElementById('bl-shipping-line').value.trim(),
      vesselVoyage: document.getElementById('bl-vessel-voyage').value.trim(),
      pol: document.getElementById('bl-pol').value.trim(),
      pod: document.getElementById('bl-pod').value.trim(),
      containerNo: document.getElementById('bl-container-no').value.trim(),
      sealNo: document.getElementById('bl-seal-no').value.trim(),
      packages: parseFloat(document.getElementById('bl-packages').value) || 0,
      grossWeight: parseFloat(document.getElementById('bl-gw').value) || 0,
      freightTerm: document.getElementById('bl-freight-term').value,
      status: document.getElementById('bl-status').value,
      notes: document.getElementById('bl-notes').value.trim()
    };

    const payload = {
      invoiceNumber: blNumber,
      invoiceDate: document.getElementById('bl-issue-date').value ? new Date(document.getElementById('bl-issue-date').value).toISOString() : new Date().toISOString(),
      type: 'BillOfLading',
      paymentTerms: meta.freightTerm,
      currency: 'USD',
      notes: JSON.stringify(meta),
      shipmentId: shipmentId,
      items: []
    };

    try {
      let savedInvoiceId = bl?.id;
      if (isEdit && !bl.isSample && !bl.isDocVirtual) {
        await api.put(`/api/invoices/${bl.id}`, payload);
      } else {
        const createRes = await api.post('/api/invoices', payload);
        savedInvoiceId = createRes.data?.id;
      }

      // Upload file if selected
      const fileInput = document.getElementById('bl-file');
      if (fileInput?.files?.[0]) {
        const file = fileInput.files[0];
        const formData = new FormData();
        formData.append('File', file);
        formData.append('Category', 'BillOfLading');
        formData.append('ShipmentId', shipmentId);
        if (savedInvoiceId) {
          formData.append('EntityType', 'Invoice');
          formData.append('EntityId', savedInvoiceId);
        }
        formData.append('Description', `Vận đơn B/L: ${blNumber}`);

        const token = getToken();
        await fetch(`${API_BASE}/api/documents/upload`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` },
          body: formData
        });
      }

      closeModal();
      toast(isEdit ? `Cập nhật vận đơn ${blNumber} thành công!` : `Tạo mới vận đơn ${blNumber} thành công!`, 'success');
      if (onSaved) onSaved();
      await loadBLsData();
    } catch (err) {
      toast(`Lỗi khi lưu vận đơn: ${err.message}`, 'error');
    }
  });
}
window.openBLModal = openBLModal;

/**
 * Xóa 1 B/L với modal xác nhận chuẩn đẹp
 */
export async function deleteBL(blId, blNumber, onDeleted = null) {
  const isConfirm = await showConfirm({
    title: 'Xóa Vận Đơn Đường Biển',
    message: 'Bạn có chắc chắn muốn xóa chứng từ vận đơn này khỏi hệ thống?',
    highlight: blNumber,
    type: 'danger',
    confirmText: 'Xóa Vận Đơn'
  });
  if (!isConfirm) return;

  try {
    const bl = currentBLs.find(b => b.id === blId);
    if (bl && !bl.isSample && !bl.isDocVirtual) {
      await api.delete(`/api/invoices/${blId}`);
    } else if (bl?.isDocVirtual) {
      await api.delete(`/api/documents/${blId}`);
    } else {
      await api.delete(`/api/invoices/${blId}`).catch(() => api.delete(`/api/documents/${blId}`));
    }
    toast(`Đã xóa vận đơn ${blNumber} thành công!`, 'success');
    if (onDeleted) onDeleted();
    selectedId = null;
    await loadBLsData();
  } catch (err) {
    toast(`Lỗi khi xóa: ${err.message}`, 'error');
  }
}
window.deleteBL = deleteBL;

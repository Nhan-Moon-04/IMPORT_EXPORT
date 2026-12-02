// frontend/src/features/documents/certificateOfOrigin.js
/**
 * Quản Lý Chứng Nhận Xuất Xứ (Certificate of Origin - C/O)
 * Giao diện chuẩn MISA AMIS đồng bộ với Invoice & Vận đơn (B/L)
 */
import { api, toast, openDrawer, closeModal, showConfirm, API_BASE, getToken } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';

const CO_FORMS = [
  'Form E',
  'Form D',
  'Form AK',
  'Form AJ',
  'Form CPTPP',
  'Form EUR.1',
  'Form RCEP',
  'C/O thường'
];

let allShipments = [];
let allCoDocs = [];
let filteredRows = [];
let selectedRowKey = null;
let currentPage = 1;
let itemsPerPage = getMisaPageSize('xnk_co_page_size', 20);

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (!b) return '—';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function parseCoMeta(desc) {
  const text = String(desc || '').trim();
  const formMatch = CO_FORMS.find(f => text.toLowerCase().includes(f.toLowerCase()));
  const numMatch = text.match(/Số\s*C\/O\s*:\s*([^|]+)/i);
  const dateMatch = text.match(/Ngày\s*cấp\s*:\s*([^|]+)/i);
  const parts = text.split('|').map(s => s.trim()).filter(Boolean);
  const extraNotes = parts.filter(p =>
    (!formMatch || p.toLowerCase() !== formMatch.toLowerCase()) &&
    !/^Số\s*C\/O\s*:/i.test(p) &&
    !/^Ngày\s*cấp\s*:/i.test(p)
  ).join(' · ');
  return {
    form: formMatch || '',
    coNumber: numMatch ? numMatch[1].trim() : '',
    issueDate: dateMatch ? dateMatch[1].trim() : '',
    note: extraNotes,
    raw: text
  };
}

export async function renderCertificateOfOrigin(container) {
  selectedRowKey = null;
  currentPage = 1;

  container.innerHTML = `
    <div class="bl-page">
      <!-- TOOLBAR -->
      <div class="bl-toolbar">
        <div class="bl-toolbar-left">
          <button id="btnCOAdd" class="bl-btn bl-btn-primary" title="Thêm mới / Tải lên chứng nhận xuất xứ (C/O)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Thêm mới
          </button>
          <div class="bl-divider"></div>
          <button id="btnCODownload" class="bl-btn bl-btn-ghost" disabled title="Tải xuống tệp C/O đã chọn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            Tải xuống
          </button>
          <button id="btnCOViewShipment" class="bl-btn bl-btn-ghost" disabled title="Mở hồ sơ chi tiết lô hàng liên kết">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            Xem lô hàng
          </button>
          <button id="btnCODelete" class="bl-btn bl-btn-ghost bl-btn-danger" disabled title="Xóa tệp C/O đã chọn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            Xóa
          </button>
        </div>

        <div class="bl-toolbar-right">
          <select id="filterCOStatus" class="bl-select" aria-label="Lọc trạng thái C/O">
            <option value="all">Tất cả trạng thái</option>
            <option value="uploaded">Đã có tệp C/O</option>
            <option value="missing">Đang thiếu C/O</option>
          </select>
          <select id="filterCOForm" class="bl-select" aria-label="Lọc Form C/O">
            <option value="all">Tất cả Form C/O</option>
            ${CO_FORMS.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('')}
          </select>
          <div class="bl-search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="text" id="coSearchInput" placeholder="Tìm số C/O, mã lô hàng, đối tác...">
          </div>
          <button id="btnCORefresh" class="bl-btn bl-btn-ghost bl-btn-icon" title="Nạp lại dữ liệu">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          </button>
        </div>
      </div>

      <!-- TABLE -->
      <div class="bl-table-wrap">
        <table class="bl-table" id="coTable">
          <thead>
            <tr>
              <th class="bl-col-check"><input type="checkbox" id="chkAllCO" title="Chọn tất cả"></th>
              <th style="min-width:155px;">Form &amp; Số C/O</th>
              <th style="min-width:165px;">Lô hàng &amp; Đối tác</th>
              <th style="width:100px;">Loại hình</th>
              <th style="min-width:210px;">Tệp Scan C/O</th>
              <th style="width:105px;">Ngày cấp</th>
              <th style="width:105px;">Ngày tải lên</th>
              <th style="width:120px;">Trạng thái</th>
              <th class="bl-col-actions">Thao tác</th>
            </tr>
          </thead>
          <tbody id="coTbody">
            <tr><td colspan="9" class="bl-empty-state">Đang tải danh sách chứng nhận xuất xứ (C/O)...</td></tr>
          </tbody>
        </table>
      </div>

      <!-- FOOTER -->
      <div id="coPaginationBar"></div>
    </div>
  `;

  setupCOEvents();
  await loadCOData();
}

function setupCOEvents() {
  document.getElementById('btnCOAdd')?.addEventListener('click', () => openCODrawer(null));

  document.getElementById('btnCODownload')?.addEventListener('click', () => {
    const row = getSelectedRow();
    if (row?.doc) downloadCoFile(row.doc.id, row.doc.originalFileName || row.doc.fileName);
  });

  document.getElementById('btnCOViewShipment')?.addEventListener('click', () => {
    const row = getSelectedRow();
    if (row?.shipment) window.appNavigateTo('shipment-detail', row.shipment.id);
  });

  document.getElementById('btnCODelete')?.addEventListener('click', () => {
    const row = getSelectedRow();
    if (row?.doc) deleteCoDoc(row.doc.id, row.doc.originalFileName || row.doc.fileName);
  });

  document.getElementById('btnCORefresh')?.addEventListener('click', async () => {
    await loadCOData();
    toast('Đã nạp lại danh sách C/O!', 'info');
  });

  ['filterCOStatus', 'filterCOForm'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => {
      currentPage = 1;
      applyCOFilter();
    });
  });

  document.getElementById('coSearchInput')?.addEventListener('input', () => {
    currentPage = 1;
    applyCOFilter();
  });

  document.getElementById('chkAllCO')?.addEventListener('change', (e) => {
    const checked = e.target.checked;
    const chks = document.querySelectorAll('#coTbody .co-row-chk');
    chks.forEach(c => { c.checked = checked; });
    selectedRowKey = checked && chks.length === 1 ? chks[0].value : null;
    updateToolbarState();
  });
}

function getSelectedRow() {
  if (!selectedRowKey) return null;
  return filteredRows.find(r => r.key === selectedRowKey) || null;
}

function updateToolbarState() {
  const row = getSelectedRow();
  const isLocked = row?.shipment?.status === 'Completed';
  const btnDl = document.getElementById('btnCODownload');
  const btnView = document.getElementById('btnCOViewShipment');
  const btnDel = document.getElementById('btnCODelete');
  if (btnDl) btnDl.disabled = !row?.doc;
  if (btnView) btnView.disabled = !row?.shipment;
  if (btnDel) btnDel.disabled = !row?.doc || isLocked;
}

async function loadCOData() {
  try {
    const [shpRes, docRes] = await Promise.all([
      api.get('/api/shipments?pageSize=500'),
      api.get('/api/documents?category=CertificateOfOrigin&pageSize=500')
    ]);
    allShipments = shpRes.data?.items || shpRes.data || [];
    allCoDocs = docRes.data?.items || docRes.data || [];
    selectedRowKey = null;
    applyCOFilter();
  } catch (err) {
    const tbody = document.getElementById('coTbody');
    if (tbody) tbody.innerHTML = `<tr><td colspan="9" class="bl-empty-state" style="color:#dc2626;">Không thể tải dữ liệu C/O. Vui lòng thử lại.</td></tr>`;
  }
}

function buildRows() {
  const shpMap = new Map(allShipments.map(s => [String(s.id).toLowerCase(), s]));
  const docsByShipment = new Map();
  const orphanDocs = [];

  for (const doc of allCoDocs) {
    const sid = doc.shipmentId ? String(doc.shipmentId).toLowerCase() : '';
    if (sid && shpMap.has(sid)) {
      if (!docsByShipment.has(sid)) docsByShipment.set(sid, []);
      docsByShipment.get(sid).push(doc);
    } else {
      orphanDocs.push(doc);
    }
  }

  const rows = [];
  for (const [sid, docs] of docsByShipment.entries()) {
    const shp = shpMap.get(sid);
    for (const doc of docs) {
      rows.push({
        key: `doc-${doc.id}`,
        shipment: shp,
        doc,
        meta: parseCoMeta(doc.description),
        status: 'uploaded',
        sortDate: new Date(doc.createdAt || shp.createdAt || 0).getTime()
      });
    }
  }

  for (const shp of allShipments) {
    const sid = String(shp.id).toLowerCase();
    if (shp.requireCO && !docsByShipment.has(sid)) {
      rows.push({
        key: `missing-${shp.id}`,
        shipment: shp,
        doc: null,
        meta: { form: '', coNumber: '', issueDate: '', note: '', raw: '' },
        status: 'missing',
        sortDate: new Date(shp.createdAt || 0).getTime()
      });
    }
  }

  for (const doc of orphanDocs) {
    rows.push({
      key: `doc-${doc.id}`,
      shipment: null,
      doc,
      meta: parseCoMeta(doc.description),
      status: 'uploaded',
      sortDate: new Date(doc.createdAt || 0).getTime()
    });
  }

  rows.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'missing' ? -1 : 1;
    return b.sortDate - a.sortDate;
  });

  return rows;
}

function applyCOFilter() {
  const statusVal = document.getElementById('filterCOStatus')?.value || 'all';
  const formVal = document.getElementById('filterCOForm')?.value || 'all';
  const q = (document.getElementById('coSearchInput')?.value || '').trim().toLowerCase();

  filteredRows = buildRows().filter(r => {
    if (statusVal !== 'all' && r.status !== statusVal) return false;
    if (formVal !== 'all' && r.meta.form.toLowerCase() !== formVal.toLowerCase()) return false;
    if (q) {
      const hay = [
        r.shipment?.shipmentCode,
        r.shipment?.supplierName,
        r.shipment?.customerName,
        r.doc?.originalFileName,
        r.doc?.description,
        r.meta.form,
        r.meta.coNumber
      ].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  renderCOTable();
}

function renderCOTable() {
  const tbody = document.getElementById('coTbody');
  if (!tbody) return;

  const sliced = sliceMisaPage(filteredRows, currentPage, itemsPerPage);
  currentPage = sliced.page;

  if (sliced.total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" class="bl-empty-state">
          Chưa có chứng nhận xuất xứ (C/O) nào phù hợp. Bấm <strong>"+ Thêm mới"</strong> để tải lên C/O hoặc bật tuỳ chọn <strong>Có yêu cầu C/O</strong> khi tạo lô hàng.
        </td>
      </tr>
    `;
  } else {
    tbody.innerHTML = sliced.pageItems.map(r => {
      const shp = r.shipment;
      const doc = r.doc;
      const isExp = shp?.type === 'Export';
      const partner = shp ? (shp.supplierName || shp.customerName || '---') : '---';
      const uploadDate = doc?.createdAt ? new Date(doc.createdAt).toLocaleDateString('vi-VN') : '—';
      const isLocked = shp?.status === 'Completed';
      const isSelected = selectedRowKey === r.key;

      const coTitle = r.meta.coNumber
        ? `<div class="bl-number-cell"><strong>${esc(r.meta.coNumber)}</strong>${r.meta.form ? `<span class="bl-type-pill">${esc(r.meta.form)}</span>` : ''}</div>`
        : (r.meta.form
          ? `<div class="bl-number-cell"><strong>${esc(r.meta.form)}</strong></div>`
          : `<span style="color:#94a3b8;">Chưa cập nhật số C/O</span>`);

      const coSub = r.meta.note ? `<div class="bl-sub-text">${esc(r.meta.note)}</div>` : '';

      const shpCell = shp
        ? `<div>
             <a href="javascript:void(0)" class="bl-link" onclick="window.appNavigateTo('shipment-detail', '${shp.id}')">${esc(shp.shipmentCode)}</a>
             <div class="bl-sub-text" title="${esc(partner)}">${esc(partner)}</div>
           </div>`
        : `<span style="color:#94a3b8;">Chưa gán lô</span>`;

      const typeBadge = shp
        ? `<span class="erp-list-type-badge ${isExp ? 'is-export' : 'is-import'}">${isExp ? 'Xuất khẩu' : 'Nhập khẩu'}</span>`
        : '—';

      const fileCell = doc
        ? `<div>
             <a href="javascript:void(0)" class="bl-link co-dl-link" data-doc-id="${doc.id}" data-file-name="${esc(doc.originalFileName || doc.fileName)}">${esc(doc.originalFileName || doc.fileName)}</a>
             <div class="bl-sub-text">${formatBytes(doc.fileSize)}</div>
           </div>`
        : `<span style="color:#94a3b8; font-style:italic; font-size:12px;">Chưa tải lên tệp C/O</span>`;

      const statusHtml = r.status === 'uploaded'
        ? `<span class="bl-status-pill bl-st-success">Đã có C/O</span>`
        : `<span class="bl-status-pill bl-st-warn">Thiếu C/O</span>`;

      const actionsHtml = doc
        ? `<div class="bl-row-actions">
             <button type="button" class="bl-act-btn co-act-dl" data-doc-id="${doc.id}" data-file-name="${esc(doc.originalFileName || doc.fileName)}" title="Tải xuống tệp C/O">
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
             </button>
             ${shp ? `<button type="button" class="bl-act-btn" onclick="window.appNavigateTo('shipment-detail', '${shp.id}')" title="Xem lô hàng">
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
             </button>` : ''}
             ${!isLocked ? `<button type="button" class="bl-act-btn bl-act-danger co-act-del" data-doc-id="${doc.id}" data-file-name="${esc(doc.originalFileName || doc.fileName)}" title="Xóa tệp C/O">
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
             </button>` : ''}
           </div>`
        : `<div class="bl-row-actions">
             ${!isLocked && shp ? `<button type="button" class="bl-btn bl-btn-primary co-act-upload" data-shp-id="${shp.id}" style="height:26px; padding:0 8px; font-size:11.5px;">+ Tải C/O</button>` : ''}
           </div>`;

      return `
        <tr class="bl-row ${isSelected ? 'selected' : ''}" data-key="${esc(r.key)}">
          <td class="bl-col-check">
            <input type="checkbox" class="co-row-chk" value="${esc(r.key)}" ${isSelected ? 'checked' : ''}>
          </td>
          <td>${coTitle}${coSub}</td>
          <td>${shpCell}</td>
          <td>${typeBadge}</td>
          <td>${fileCell}</td>
          <td style="font-variant-numeric:tabular-nums; color:#475569;">${esc(r.meta.issueDate || '—')}</td>
          <td style="font-variant-numeric:tabular-nums; color:#475569;">${uploadDate}</td>
          <td>${statusHtml}</td>
          <td class="bl-col-actions">${actionsHtml}</td>
        </tr>
      `;
    }).join('');
  }

  // Bind row events
  tbody.querySelectorAll('.co-row-chk').forEach(chk => {
    chk.addEventListener('change', (e) => {
      e.stopPropagation();
      if (chk.checked) {
        tbody.querySelectorAll('.co-row-chk').forEach(other => {
          if (other !== chk) other.checked = false;
        });
        selectedRowKey = chk.value;
      } else {
        selectedRowKey = null;
      }
      tbody.querySelectorAll('tr.bl-row').forEach(tr => {
        tr.classList.toggle('selected', tr.dataset.key === selectedRowKey);
      });
      updateToolbarState();
    });
  });

  tbody.querySelectorAll('.co-dl-link, .co-act-dl').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      downloadCoFile(el.dataset.docId, el.dataset.fileName);
    });
  });

  tbody.querySelectorAll('.co-act-del').forEach(el => {
    el.addEventListener('click', () => deleteCoDoc(el.dataset.docId, el.dataset.fileName));
  });

  tbody.querySelectorAll('.co-act-upload').forEach(el => {
    el.addEventListener('click', () => openCODrawer(el.dataset.shpId));
  });

  updateToolbarState();

  renderMisaPagination('coPaginationBar', {
    total: sliced.total,
    page: currentPage,
    pageSize: itemsPerPage,
    storageKey: 'xnk_co_page_size',
    label: 'chứng từ C/O',
    scrollTarget: '.bl-table-wrap',
    onPageChange: (p) => { currentPage = p; renderCOTable(); },
    onPageSizeChange: (sz) => { itemsPerPage = sz; currentPage = 1; renderCOTable(); }
  });
}

async function downloadCoFile(docId, fileName) {
  try {
    const token = getToken();
    const res = await fetch(`${API_BASE}/api/documents/${docId}/download`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Không thể tải tệp C/O');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'CO_Document.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast('Đã tải xuống tệp C/O thành công!', 'success');
  } catch (err) {
    toast(`Lỗi khi tải tệp: ${err.message}`, 'error');
  }
}

async function deleteCoDoc(docId, fileName) {
  const ok = await showConfirm({
    title: 'Xóa Chứng Nhận Xuất Xứ (C/O)',
    message: 'Bạn có chắc chắn muốn xóa tệp C/O này không?',
    highlight: fileName,
    type: 'danger',
    confirmText: 'Xóa',
    cancelText: 'Hủy'
  });
  if (!ok) return;
  try {
    await api.delete(`/api/documents/${docId}`);
    toast('Đã xóa tệp chứng từ C/O', 'success');
    await loadCOData();
  } catch (_) {}
}

/**
 * Drawer thêm mới C/O đồng bộ với cách thêm của B/L & Invoice (sdw-form + openDrawer)
 */
export function openCODrawer(presetShipmentId = null, onSaved = null) {
  const openShipments = allShipments
    .filter(s => s.status !== 'Completed' && s.status !== 'Cancelled')
    .sort((a, b) => {
      if (a.requireCO !== b.requireCO) return a.requireCO ? -1 : 1;
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });

  const shpOptions = openShipments.map(s => {
    const partner = s.supplierName || s.customerName || '';
    const tag = s.requireCO ? ' [Yêu cầu C/O]' : '';
    const selected = presetShipmentId && String(presetShipmentId).toLowerCase() === String(s.id).toLowerCase() ? 'selected' : '';
    return `<option value="${s.id}" ${selected}>${esc(s.shipmentCode)} — ${esc(partner)}${tag}</option>`;
  }).join('');

  const today = new Date().toISOString().split('T')[0];

  const content = `
    <form id="form-co" class="sdw-form">
      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">1. Thông tin C/O &amp; Lô hàng liên kết</span>
          <span class="sdw-section-sub">Liên kết chứng nhận xuất xứ trực tiếp vào hồ sơ lô hàng</span>
        </div>
        <div class="sdw-grid-2" style="margin-bottom:10px;">
          <div class="sdw-field">
            <label class="sdw-label required">Lô Hàng Liên Kết</label>
            <select id="co-shipment-id" class="sdw-select" required ${presetShipmentId ? 'disabled' : ''}>
              <option value="">-- Chọn lô hàng liên kết --</option>
              ${shpOptions}
            </select>
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Loại Form C/O</label>
            <select id="co-form-type" class="sdw-select">
              ${CO_FORMS.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="sdw-grid-2">
          <div class="sdw-field">
            <label class="sdw-label">Số C/O (Reference No.)</label>
            <input type="text" id="co-number" class="sdw-input" placeholder="VD: E26123456789" style="font-family: ui-monospace, Consolas, monospace; font-weight: 700; color: #0266b3;">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Ngày Cấp C/O</label>
            <input type="date" id="co-issue-date" class="sdw-input" value="${today}">
          </div>
        </div>
      </div>

      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">2. Tệp Scan C/O &amp; Ghi chú</span>
          <span class="sdw-section-sub">Hỗ trợ PDF, ảnh scan, Excel, Word (tối đa 50MB)</span>
        </div>
        <div class="sdw-field" style="margin-bottom:10px;">
          <label class="sdw-label required">Chọn Tệp Chứng Từ C/O</label>
          <input type="file" id="co-file-input" class="sdw-input" required accept=".pdf,.png,.jpg,.jpeg,.xlsx,.xls,.doc,.docx" style="padding-top:5px;">
        </div>
        <div class="sdw-field">
          <label class="sdw-label">Ghi chú bổ sung</label>
          <input type="text" id="co-note" class="sdw-input" placeholder="VD: Bản gốc / Điện tử / Kiểm tra dấu chữ ký...">
        </div>
      </div>

      <div class="sdw-footer">
        <button type="button" class="btn btn-default" id="btn-co-cancel">Hủy</button>
        <button type="submit" class="btn btn-primary" id="btn-co-save">Lưu &amp; Tải lên C/O</button>
      </div>
    </form>
  `;

  openDrawer('Thêm mới Chứng nhận xuất xứ (C/O)', content, { width: 640 });

  document.getElementById('btn-co-cancel')?.addEventListener('click', closeModal);
  document.getElementById('form-co')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const shipmentId = presetShipmentId || document.getElementById('co-shipment-id')?.value;
    const formType = document.getElementById('co-form-type')?.value || 'Form E';
    const coNum = document.getElementById('co-number')?.value.trim();
    const issueDate = document.getElementById('co-issue-date')?.value;
    const note = document.getElementById('co-note')?.value.trim();
    const file = document.getElementById('co-file-input')?.files?.[0];

    if (!shipmentId) {
      toast('Vui lòng chọn lô hàng cần liên kết C/O', 'warning');
      return;
    }
    if (!file) {
      toast('Vui lòng chọn tệp C/O để tải lên', 'warning');
      return;
    }

    const parts = [formType];
    if (coNum) parts.push(`Số C/O: ${coNum}`);
    if (issueDate) parts.push(`Ngày cấp: ${new Date(issueDate).toLocaleDateString('vi-VN')}`);
    if (note) parts.push(note);

    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', 'CertificateOfOrigin');
    fd.append('shipmentId', shipmentId);
    fd.append('entityType', 'CertificateOfOrigin');
    fd.append('description', parts.join(' | '));

    const saveBtn = document.getElementById('btn-co-save');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Đang tải lên...'; }

    try {
      await api.upload('/api/documents/upload', fd);
      const shp = allShipments.find(s => String(s.id).toLowerCase() === String(shipmentId).toLowerCase());
      if (shp && !shp.requireCO) {
        try { await api.patch(`/api/shipments/${shipmentId}/require-co`, { requireCO: true }); } catch (_) {}
      }
      toast('Đã lưu và tải lên chứng từ C/O thành công!', 'success');
      closeModal();
      if (typeof onSaved === 'function') onSaved();
      else await loadCOData();
    } catch (_) {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Lưu & Tải lên C/O'; }
    }
  });
}

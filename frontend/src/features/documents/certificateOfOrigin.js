// frontend/src/features/documents/certificateOfOrigin.js
import { api, toast, openModal, closeModal, showConfirm } from '../../core/api.js';
import { renderMisaPagination } from '../../core/pagination.js';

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
let filterSearch = '';
let filterStatus = 'all';
let filterForm = 'all';
let currentPage = 1;
let pageSize = 20;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
  return {
    form: formMatch || '',
    coNumber: numMatch ? numMatch[1].trim() : '',
    issueDate: dateMatch ? dateMatch[1].trim() : '',
    raw: text
  };
}

export async function renderCertificateOfOrigin(container) {
  currentPage = 1;
  container.innerHTML = `
    <div class="erp-page-shell" style="padding:16px 20px; display:flex; flex-direction:column; gap:14px;">
      <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
        <div>
          <h2 style="margin:0; font-size:18px; font-weight:700; color:var(--text-primary, #0f172a);">Chứng nhận xuất xứ (C/O)</h2>
          <p style="margin:3px 0 0; font-size:12.5px; color:var(--text-secondary, #64748b);">
            Quản lý chứng từ C/O liên kết trực tiếp với các lô hàng xuất nhập khẩu (chỉ áp dụng cho lô hàng có yêu cầu C/O hoặc đã đính kèm C/O).
          </p>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <button type="button" class="misa-btn misa-btn-default" id="co-btn-refresh">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            Làm mới
          </button>
          <button type="button" class="misa-btn misa-btn-primary" id="co-btn-upload-new">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Tải lên C/O mới
          </button>
        </div>
      </div>

      <!-- KPI Strip -->
      <div id="co-kpi-strip" style="display:grid; grid-template-columns:repeat(4, minmax(150px, 1fr)); gap:12px;"></div>

      <!-- Main Card -->
      <div style="background:var(--bg-surface, #fff); border:1px solid var(--border-color, #e2e8f0); border-radius:8px; overflow:hidden;">
        <!-- Toolbar -->
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; padding:12px 14px; border-bottom:1px solid var(--border-color, #e2e8f0); background:var(--bg-subtle, #f8fafc);">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <input type="text" id="co-search-input" class="form-control" placeholder="Tìm mã lô, NCC, số C/O, tên tệp..." value="${esc(filterSearch)}" style="width:270px; height:32px; font-size:12.5px;">
            <select id="co-status-filter" class="form-select" style="width:170px; height:32px; font-size:12.5px;">
              <option value="all" ${filterStatus === 'all' ? 'selected' : ''}>Tất cả trạng thái</option>
              <option value="uploaded" ${filterStatus === 'uploaded' ? 'selected' : ''}>Đã có tệp C/O</option>
              <option value="missing" ${filterStatus === 'missing' ? 'selected' : ''}>Đang thiếu C/O</option>
            </select>
            <select id="co-form-filter" class="form-select" style="width:155px; height:32px; font-size:12.5px;">
              <option value="all">Tất cả Form C/O</option>
              ${CO_FORMS.map(f => `<option value="${esc(f)}" ${filterForm === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}
            </select>
          </div>
          <div id="co-count-badge" style="font-size:12px; color:var(--text-secondary, #64748b);"></div>
        </div>

        <!-- Table -->
        <div style="overflow-x:auto;">
          <table class="sd-table" style="width:100%; border-collapse:collapse;">
            <thead>
              <tr>
                <th style="width:42px; text-align:center;">#</th>
                <th style="width:140px;">Mã lô hàng</th>
                <th style="width:95px;">Loại hình</th>
                <th style="min-width:170px;">Đối tác (NCC / KH)</th>
                <th style="width:190px;">Form &amp; Số C/O</th>
                <th style="min-width:200px;">Tệp chứng từ</th>
                <th style="width:125px;">Trạng thái</th>
                <th style="width:105px;">Ngày tải lên</th>
                <th style="width:175px; text-align:center;">Thao tác</th>
              </tr>
            </thead>
            <tbody id="co-table-body">
              <tr><td colspan="9" style="text-align:center; padding:36px; color:#64748b;">Đang tải dữ liệu chứng từ C/O...</td></tr>
            </tbody>
          </table>
        </div>

        <!-- Pagination -->
        <div id="co-pagination-bar"></div>
      </div>
    </div>
  `;

  document.getElementById('co-btn-refresh')?.addEventListener('click', () => loadData());
  document.getElementById('co-btn-upload-new')?.addEventListener('click', () => openUploadCOModal(null));
  document.getElementById('co-search-input')?.addEventListener('input', (e) => {
    filterSearch = e.target.value;
    currentPage = 1;
    renderTable();
  });
  document.getElementById('co-status-filter')?.addEventListener('change', (e) => {
    filterStatus = e.target.value;
    currentPage = 1;
    renderTable();
  });
  document.getElementById('co-form-filter')?.addEventListener('change', (e) => {
    filterForm = e.target.value;
    currentPage = 1;
    renderTable();
  });

  await loadData();
}

async function loadData() {
  try {
    const [shpRes, docRes] = await Promise.all([
      api.get('/api/shipments?pageSize=500'),
      api.get('/api/documents?category=CertificateOfOrigin&pageSize=500')
    ]);
    allShipments = shpRes.data?.items || shpRes.data || [];
    allCoDocs = docRes.data?.items || docRes.data || [];
    renderKpis();
    renderTable();
  } catch (err) {
    const tbody = document.getElementById('co-table-body');
    if (tbody) tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:32px; color:#dc2626;">Không thể tải dữ liệu C/O. Vui lòng thử lại.</td></tr>`;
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
  // 1. Uploaded C/O docs linked to shipments
  for (const [sid, docs] of docsByShipment.entries()) {
    const shp = shpMap.get(sid);
    for (const doc of docs) {
      rows.push({
        kind: 'doc',
        shipment: shp,
        doc,
        meta: parseCoMeta(doc.description),
        status: 'uploaded',
        sortDate: new Date(doc.createdAt || shp.createdAt || 0).getTime()
      });
    }
  }

  // 2. Shipments requiring C/O but not yet having any C/O file
  for (const shp of allShipments) {
    const sid = String(shp.id).toLowerCase();
    if (shp.requireCO && !docsByShipment.has(sid)) {
      rows.push({
        kind: 'missing',
        shipment: shp,
        doc: null,
        meta: { form: '', coNumber: '', issueDate: '', raw: '' },
        status: 'missing',
        sortDate: new Date(shp.createdAt || 0).getTime()
      });
    }
  }

  // 3. Unlinked C/O docs (if any)
  for (const doc of orphanDocs) {
    rows.push({
      kind: 'doc',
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

function renderKpis() {
  const el = document.getElementById('co-kpi-strip');
  if (!el) return;
  const docsByShp = new Set(allCoDocs.map(d => String(d.shipmentId || '').toLowerCase()).filter(Boolean));
  const reqShipments = allShipments.filter(s => s.requireCO || docsByShp.has(String(s.id).toLowerCase()));
  const completedCount = reqShipments.filter(s => docsByShp.has(String(s.id).toLowerCase())).length;
  const missingCount = reqShipments.filter(s => s.requireCO && !docsByShp.has(String(s.id).toLowerCase())).length;

  const card = (label, value, accent, sub) => `
    <div style="background:var(--bg-surface, #fff); border:1px solid var(--border-color, #e2e8f0); border-radius:8px; padding:12px 14px; border-left:3px solid ${accent};">
      <div style="font-size:11.5px; font-weight:600; color:var(--text-secondary, #64748b); text-transform:uppercase; letter-spacing:.03em;">${label}</div>
      <div style="font-size:22px; font-weight:700; color:var(--text-primary, #0f172a); margin-top:4px; font-variant-numeric:tabular-nums;">${value}</div>
      <div style="font-size:11.5px; color:var(--text-secondary, #64748b); margin-top:2px;">${sub}</div>
    </div>
  `;

  el.innerHTML = [
    card('Lô hàng áp dụng C/O', reqShipments.length, '#2563eb', 'Có bật yêu cầu hoặc đã đính kèm'),
    card('Đã có chứng từ C/O', completedCount, '#16a34a', 'Lô hàng đã đủ tệp C/O'),
    card('Đang thiếu C/O', missingCount, missingCount > 0 ? '#dc2626' : '#94a3b8', 'Cần bổ sung bản scan/PDF'),
    card('Tổng số tệp C/O', allCoDocs.length, '#7c3aed', 'Lưu trữ trong kho chứng từ')
  ].join('');
}

function renderTable() {
  const tbody = document.getElementById('co-table-body');
  const badge = document.getElementById('co-count-badge');
  const pagEl = document.getElementById('co-pagination-bar');
  if (!tbody) return;

  const q = filterSearch.trim().toLowerCase();
  const rows = buildRows().filter(r => {
    if (filterStatus !== 'all' && r.status !== filterStatus) return false;
    if (filterForm !== 'all' && r.meta.form.toLowerCase() !== filterForm.toLowerCase()) return false;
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

  if (badge) badge.textContent = `Hiển thị ${rows.length} bản ghi`;

  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (currentPage > totalPages) currentPage = totalPages;
  const startIdx = (currentPage - 1) * pageSize;
  const pageItems = rows.slice(startIdx, startIdx + pageSize);

  if (pageItems.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align:center; padding:42px 16px; color:#64748b;">
          <div style="font-weight:600; font-size:13.5px; color:var(--text-primary, #334155);">Chưa có chứng từ C/O nào phù hợp</div>
          <div style="font-size:12px; margin-top:4px;">Bật tuỳ chọn <strong>Có yêu cầu C/O</strong> khi tạo lô hàng nhập khẩu hoặc bấm <strong>Tải lên C/O mới</strong> ở góc trên.</div>
        </td>
      </tr>
    `;
  } else {
    tbody.innerHTML = pageItems.map((r, i) => {
      const shp = r.shipment;
      const doc = r.doc;
      const isExp = shp?.type === 'Export';
      const partner = shp ? (shp.supplierName || shp.customerName || '—') : '—';
      const dateStr = doc?.createdAt ? new Date(doc.createdAt).toLocaleDateString('vi-VN') : '—';
      const isLocked = shp?.status === 'Completed';

      const formDisplay = r.meta.form
        ? `<span style="display:inline-block; padding:2px 7px; border-radius:4px; background:#eff6ff; color:#1d4ed8; font-weight:600; font-size:11.5px;">${esc(r.meta.form)}</span>`
        : '<span style="color:#94a3b8;">—</span>';
      const numSub = r.meta.coNumber
        ? `<div style="font-size:11.5px; color:#475569; margin-top:2px; font-family:monospace;">Số: ${esc(r.meta.coNumber)}</div>`
        : (r.meta.raw && !r.meta.form ? `<div style="font-size:11.5px; color:#64748b; margin-top:2px;">${esc(r.meta.raw)}</div>` : '');

      const fileCell = doc
        ? `<a href="#" class="co-btn-dl-link" data-doc-id="${doc.id}" data-file-name="${esc(doc.originalFileName || doc.fileName)}" style="color:#2563eb; font-weight:500; text-decoration:none;">${esc(doc.originalFileName || doc.fileName)}</a>
           <div style="font-size:11px; color:#94a3b8;">${formatBytes(doc.fileSize)}</div>`
        : `<span style="color:#94a3b8; font-style:italic; font-size:12px;">Chưa tải lên tệp C/O</span>`;

      const statusBadge = r.status === 'uploaded'
        ? `<span style="display:inline-flex; align-items:center; gap:5px; padding:2px 8px; border-radius:99px; background:#dcfce7; color:#15803d; font-size:11.5px; font-weight:600;"><span style="width:6px; height:6px; border-radius:50%; background:#16a34a;"></span>Đã có C/O</span>`
        : `<span style="display:inline-flex; align-items:center; gap:5px; padding:2px 8px; border-radius:99px; background:#fef2f2; color:#dc2626; font-size:11.5px; font-weight:600;"><span style="width:6px; height:6px; border-radius:50%; background:#dc2626;"></span>Thiếu C/O</span>`;

      const actionsHtml = doc
        ? `<div style="display:inline-flex; gap:4px; align-items:center;">
             <button type="button" class="misa-btn misa-btn-default co-btn-dl" data-doc-id="${doc.id}" data-file-name="${esc(doc.originalFileName || doc.fileName)}" style="height:26px; padding:0 8px; font-size:12px;">Tải</button>
             ${shp ? `<button type="button" class="misa-btn misa-btn-default" onclick="window.appNavigateTo('shipment-detail', '${shp.id}')" style="height:26px; padding:0 8px; font-size:12px;">Lô hàng</button>` : ''}
             ${!isLocked ? `<button type="button" class="misa-btn misa-btn-default co-btn-del" data-doc-id="${doc.id}" data-file-name="${esc(doc.originalFileName || doc.fileName)}" style="height:26px; padding:0 8px; font-size:12px; color:#dc2626;">Xóa</button>` : ''}
           </div>`
        : `<div style="display:inline-flex; gap:4px; align-items:center;">
             ${!isLocked && shp ? `<button type="button" class="misa-btn misa-btn-primary co-btn-upload-row" data-shp-id="${shp.id}" style="height:26px; padding:0 9px; font-size:12px;">+ Tải lên C/O</button>` : ''}
             ${shp ? `<button type="button" class="misa-btn misa-btn-default" onclick="window.appNavigateTo('shipment-detail', '${shp.id}')" style="height:26px; padding:0 8px; font-size:12px;">Xem lô</button>` : ''}
           </div>`;

      return `
        <tr>
          <td style="text-align:center; color:#64748b;">${startIdx + i + 1}</td>
          <td>
            ${shp
              ? `<a href="javascript:void(0)" onclick="window.appNavigateTo('shipment-detail', '${shp.id}')" style="color:#2563eb; font-weight:600; text-decoration:none;">${esc(shp.shipmentCode)}</a>`
              : '<span style="color:#94a3b8;">Chưa gán lô</span>'}
          </td>
          <td>
            ${shp
              ? `<span class="erp-list-type-badge ${isExp ? 'is-export' : 'is-import'}">${isExp ? 'Xuất khẩu' : 'Nhập khẩu'}</span>`
              : '—'}
          </td>
          <td style="font-weight:500;">${esc(partner)}</td>
          <td>${formDisplay}${numSub}</td>
          <td>${fileCell}</td>
          <td>${statusBadge}</td>
          <td style="color:#64748b; font-size:12px; font-variant-numeric:tabular-nums;">${dateStr}</td>
          <td style="text-align:center;">${actionsHtml}</td>
        </tr>
      `;
    }).join('');
  }

  // Bind row actions
  tbody.querySelectorAll('.co-btn-dl, .co-btn-dl-link').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      downloadCoFile(btn.dataset.docId, btn.dataset.fileName);
    });
  });

  tbody.querySelectorAll('.co-btn-del').forEach(btn => {
    btn.addEventListener('click', async () => {
      const ok = await showConfirm({
        title: 'Xóa chứng từ C/O',
        message: 'Bạn có chắc chắn muốn xóa tệp C/O này không?',
        highlight: btn.dataset.fileName,
        type: 'danger',
        confirmText: 'Xóa',
        cancelText: 'Hủy'
      });
      if (!ok) return;
      try {
        await api.delete(`/api/documents/${btn.dataset.docId}`);
        toast('Đã xóa tệp chứng từ C/O', 'success');
        await loadData();
      } catch (_) {}
    });
  });

  tbody.querySelectorAll('.co-btn-upload-row').forEach(btn => {
    btn.addEventListener('click', () => openUploadCOModal(btn.dataset.shpId));
  });

  if (pagEl) {
    renderMisaPagination(pagEl, {
      total,
      page: currentPage,
      pageSize,
      onPageChange: (p) => { currentPage = p; renderTable(); },
      onPageSizeChange: (ps) => { pageSize = ps; currentPage = 1; renderTable(); }
    });
  }
}

async function downloadCoFile(docId, fileName) {
  try {
    const token = localStorage.getItem('xnk_token');
    const res = await fetch(`http://localhost:5000/api/documents/${docId}/download`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Không thể tải tệp');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'CO_Document.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    toast('Lỗi khi tải tệp C/O', 'error');
  }
}

function openUploadCOModal(presetShipmentId) {
  const openShipments = allShipments.filter(s => s.status !== 'Completed');
  const sortedShipments = [...openShipments].sort((a, b) => {
    if (a.requireCO !== b.requireCO) return a.requireCO ? -1 : 1;
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });

  openModal('Tải lên Chứng nhận xuất xứ (C/O)', `
    <div style="display:flex; flex-direction:column; gap:12px;">
      <div>
        <label class="form-label required" style="display:block; font-size:12.5px; font-weight:600; margin-bottom:4px;">Liên kết Lô hàng *</label>
        <select id="co-modal-shipment" class="form-select" style="width:100%;">
          <option value="">-- Chọn lô hàng --</option>
          ${sortedShipments.map(s => {
            const partner = s.supplierName || s.customerName || '';
            const tag = s.requireCO ? ' [Yêu cầu C/O]' : '';
            const selected = presetShipmentId && String(presetShipmentId).toLowerCase() === String(s.id).toLowerCase() ? 'selected' : '';
            return `<option value="${s.id}" ${selected}>${esc(s.shipmentCode)} — ${esc(partner)}${tag}</option>`;
          }).join('')}
        </select>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
        <div>
          <label class="form-label" style="display:block; font-size:12.5px; font-weight:600; margin-bottom:4px;">Loại Form C/O</label>
          <select id="co-modal-form" class="form-select" style="width:100%;">
            ${CO_FORMS.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="form-label" style="display:block; font-size:12.5px; font-weight:600; margin-bottom:4px;">Số C/O</label>
          <input type="text" id="co-modal-number" class="form-control" placeholder="VD: E26123456789">
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
        <div>
          <label class="form-label" style="display:block; font-size:12.5px; font-weight:600; margin-bottom:4px;">Ngày cấp C/O</label>
          <input type="date" id="co-modal-date" class="form-control">
        </div>
        <div>
          <label class="form-label" style="display:block; font-size:12.5px; font-weight:600; margin-bottom:4px;">Ghi chú thêm</label>
          <input type="text" id="co-modal-note" class="form-control" placeholder="VD: Bản gốc / Điện tử">
        </div>
      </div>

      <div>
        <label class="form-label required" style="display:block; font-size:12.5px; font-weight:600; margin-bottom:4px;">Chọn tệp C/O (PDF, ảnh, Excel) *</label>
        <input type="file" id="co-modal-file" class="form-control" accept=".pdf,.png,.jpg,.jpeg,.xlsx,.xls,.doc,.docx">
      </div>
    </div>
  `, `
    <button type="button" class="btn btn-default" onclick="window.closeModal()">Hủy</button>
    <button type="button" class="btn btn-primary" id="co-modal-submit">Tải lên C/O</button>
  `);

  document.getElementById('co-modal-submit')?.addEventListener('click', async () => {
    const shipmentId = document.getElementById('co-modal-shipment')?.value;
    const formType = document.getElementById('co-modal-form')?.value || 'Form E';
    const coNum = document.getElementById('co-modal-number')?.value.trim();
    const issueDate = document.getElementById('co-modal-date')?.value;
    const note = document.getElementById('co-modal-note')?.value.trim();
    const fileInput = document.getElementById('co-modal-file');
    const file = fileInput?.files?.[0];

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

    const btn = document.getElementById('co-modal-submit');
    if (btn) { btn.disabled = true; btn.textContent = 'Đang tải lên...'; }
    try {
      await api.upload('/api/documents/upload', fd);
      const shp = allShipments.find(s => String(s.id).toLowerCase() === String(shipmentId).toLowerCase());
      if (shp && !shp.requireCO) {
        try { await api.patch(`/api/shipments/${shipmentId}/require-co`, { requireCO: true }); } catch (_) {}
      }
      toast('Đã tải lên chứng từ C/O thành công!', 'success');
      closeModal();
      await loadData();
    } catch (_) {
      if (btn) { btn.disabled = false; btn.textContent = 'Tải lên C/O'; }
    }
  });
}

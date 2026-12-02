// frontend/src/features/documents/documents.js
/**
 * Kho Chứng Từ & Upload File — Tập trung toàn bộ tệp đính kèm theo lô hàng
 * Giao diện chuẩn MISA AMIS (không còn sidebar danh mục trùng lặp với navbar)
 */
import { api, showToast, openModal, closeModal, showConfirm, API_BASE, getToken } from "../../core/api.js";
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from "../../core/pagination.js";

let documentsList = [];
let filteredDocuments = [];
let shipments = [];
let selectedDocIds = new Set();
let docPage = 1;
let docPageSize = getMisaPageSize('xnk_documents_page_size', 20);

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function getCategoryMeta(cat, fileName = '') {
  const map = {
    Contract: { label: 'Hợp đồng ngoại thương', style: 'background:#eef2ff; color:#3730a3;' },
    SalesContract: { label: 'Hợp đồng ngoại thương', style: 'background:#eef2ff; color:#3730a3;' },
    CommercialInvoice: { label: 'Commercial Invoice', style: 'background:#ecfdf5; color:#047857;' },
    PackingList: { label: 'Packing List', style: 'background:#fff7ed; color:#c2410c;' },
    BookingConfirmation: { label: 'Booking Confirmation', style: 'background:#f0f9ff; color:#0369a1;' },
    BillOfLading: { label: 'Vận đơn B/L', style: 'background:#eff6ff; color:#1d4ed8;' },
    CertificateOfOrigin: { label: 'Chứng nhận xuất xứ (C/O)', style: 'background:#f3e8ff; color:#7e22ce;' },
    CustomsDeclaration: { label: 'Tờ khai Hải quan', style: 'background:#fef3c7; color:#b45309;' },
    Insurance: { label: 'Bảo hiểm hàng hải', style: 'background:#f0fdfa; color:#0f766e;' },
    InsuranceCertificate: { label: 'Bảo hiểm hàng hải', style: 'background:#f0fdfa; color:#0f766e;' },
    InspectionCertificate: { label: 'Chứng thư kiểm định', style: 'background:#fdf2f8; color:#be185d;' }
  };
  if (cat && cat !== 'Other' && map[cat]) return map[cat];

  const fn = String(fileName || '').toLowerCase();
  if (fn.includes('sales contract') || fn.includes('contract') || fn.includes('hop dong')) return map.Contract;
  if (fn.includes('tokhai') || fn.includes('to khai') || fn.includes('tkhq')) return map.CustomsDeclaration;
  if (fn.includes('packing')) return map.PackingList;
  if (fn.includes('invoice')) return map.CommercialInvoice;
  if (/(^|[^a-z])b[\/_-]?l([^a-z]|$)/.test(fn)) return map.BillOfLading;
  if (/(^|[^a-z])c[\/_-]?o([^a-z]|$)/.test(fn) || fn.includes('origin')) return map.CertificateOfOrigin;

  return { label: 'Chứng từ khác', style: 'background:#f1f5f9; color:#475569;' };
}

export async function renderDocuments(container) {
  docPage = 1;
  selectedDocIds.clear();

  container.innerHTML = `
    <div class="bl-page">
      <!-- TOOLBAR -->
      <div class="bl-toolbar">
        <div class="bl-toolbar-left">
          <button id="btnOpenUpload" class="bl-btn bl-btn-primary" title="Tải lên tệp chứng từ mới">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
            Tải lên tệp
          </button>
          <div class="bl-divider"></div>
          <button id="btnDocDownloadZip" class="bl-btn bl-btn-ghost" disabled title="Nén và tải xuống các tệp đã chọn (.zip)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            Tải đã chọn (.zip)
          </button>
          <button id="btnDocDeleteSelected" class="bl-btn bl-btn-ghost bl-btn-danger" disabled title="Xóa các tệp đã chọn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            Xóa
          </button>
        </div>

        <div class="bl-toolbar-right">
          <select id="filterDocShipment" class="bl-select" aria-label="Lọc theo lô hàng">
            <option value="">Tất cả lô hàng</option>
          </select>
          <select id="filterDocCategory" class="bl-select" aria-label="Lọc loại chứng từ">
            <option value="">Tất cả loại tệp</option>
            <option value="Contract">Hợp đồng ngoại thương</option>
            <option value="CommercialInvoice">Commercial Invoice</option>
            <option value="PackingList">Packing List</option>
            <option value="BillOfLading">Vận đơn B/L</option>
            <option value="CertificateOfOrigin">Chứng nhận C/O</option>
            <option value="CustomsDeclaration">Tờ khai Hải quan</option>
            <option value="InsuranceCertificate">Bảo hiểm hàng hải</option>
            <option value="InspectionCertificate">Chứng thư kiểm định</option>
            <option value="Other">Chứng từ khác</option>
          </select>
          <div class="bl-search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="text" id="docSearchInput" placeholder="Tìm tên tệp, mã lô hàng, mô tả...">
          </div>
          <button id="btnDocRefresh" class="bl-btn bl-btn-ghost bl-btn-icon" title="Nạp lại dữ liệu">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          </button>
        </div>
      </div>

      <!-- TABLE -->
      <div class="bl-table-wrap">
        <table class="bl-table" id="docsTable">
          <thead>
            <tr>
              <th class="bl-col-check"><input type="checkbox" id="chkAllDocs" title="Chọn tất cả trang này"></th>
              <th style="min-width:230px;">Tên tệp chứng từ</th>
              <th style="width:190px;">Loại chứng từ</th>
              <th style="width:155px;">Lô hàng liên kết</th>
              <th style="width:95px; text-align:right;">Dung lượng</th>
              <th style="width:80px; text-align:center;">Định dạng</th>
              <th style="width:105px;">Ngày tải lên</th>
              <th style="min-width:170px;">Ghi chú / Mô tả</th>
              <th class="bl-col-actions">Thao tác</th>
            </tr>
          </thead>
          <tbody id="docsTbody">
            <tr><td colspan="9" class="bl-empty-state">Đang tải danh sách tệp chứng từ...</td></tr>
          </tbody>
        </table>
      </div>

      <!-- FOOTER -->
      <div id="docsPaginationBar"></div>
    </div>
  `;

  setupEvents();
  await loadDocumentsData();
}

async function loadDocumentsData() {
  try {
    const [docRes, shpRes] = await Promise.all([
      api.get("/api/documents?pageSize=500"),
      api.get("/api/shipments?pageSize=500")
    ]);
    documentsList = docRes.data?.items || [];
    shipments = shpRes.data?.items || [];
    selectedDocIds.clear();

    // Populate shipment filter dropdown
    const shpSel = document.getElementById('filterDocShipment');
    if (shpSel) {
      const prev = shpSel.value;
      const shpMap = new Map(shipments.map(s => [String(s.id).toLowerCase(), s]));
      const usedShpIds = Array.from(new Set(documentsList.map(d => d.shipmentId).filter(Boolean)));
      const options = usedShpIds
        .map(id => shpMap.get(String(id).toLowerCase()))
        .filter(Boolean)
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
        .map(s => `<option value="${s.id}">${esc(s.shipmentCode)} (${s.type === 'Export' ? 'Xuất' : 'Nhập'})</option>`)
        .join('');
      shpSel.innerHTML = `<option value="">Tất cả lô hàng</option>${options}`;
      if (prev) shpSel.value = prev;
    }

    applyFilters();
  } catch (err) {
    showToast("Lỗi khi tải danh sách chứng từ", "error");
  }
}

function applyFilters() {
  const shpId = document.getElementById('filterDocShipment')?.value || '';
  const cat = document.getElementById('filterDocCategory')?.value || '';
  const q = (document.getElementById('docSearchInput')?.value || '').trim().toLowerCase();

  filteredDocuments = documentsList.filter(d => {
    if (shpId && String(d.shipmentId || '').toLowerCase() !== shpId.toLowerCase()) return false;
    if (cat) {
      const docCat = String(d.category || '');
      if (cat === 'Contract' && docCat !== 'Contract' && docCat !== 'SalesContract') return false;
      else if (cat === 'InsuranceCertificate' && docCat !== 'InsuranceCertificate' && docCat !== 'Insurance') return false;
      else if (cat !== 'Contract' && cat !== 'InsuranceCertificate' && docCat !== cat) return false;
    }
    if (q) {
      const hay = [d.originalFileName, d.fileName, d.description, d.shipmentCode].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  renderDocumentsTable(filteredDocuments);
}

function syncToolbarSelection() {
  const count = selectedDocIds.size;
  const btnZip = document.getElementById('btnDocDownloadZip');
  const btnDel = document.getElementById('btnDocDeleteSelected');
  if (btnZip) {
    btnZip.disabled = count === 0;
    btnZip.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
      ${count > 0 ? `Tải đã chọn (${count}) (.zip)` : 'Tải đã chọn (.zip)'}
    `;
  }
  if (btnDel) btnDel.disabled = count === 0;
}

function renderDocumentsTable(items) {
  const tbody = document.getElementById("docsTbody");
  if (!tbody) return;

  const sliced = sliceMisaPage(items, docPage, docPageSize);
  docPage = sliced.page;

  if (sliced.total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" class="bl-empty-state">
          Chưa có tệp chứng từ nào phù hợp. Nhấn <strong>"Tải lên tệp"</strong> để thêm chứng từ mới.
        </td>
      </tr>
    `;
  } else {
    tbody.innerHTML = sliced.pageItems.map(d => {
      const fName = d.originalFileName || d.fileName || 'Document';
      const sizeStr = d.fileSize
        ? (d.fileSize >= 1024 * 1024 ? `${(d.fileSize / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(d.fileSize / 1024))} KB`)
        : '—';
      const fileExt = (d.fileType || fName.split('.').pop() || '').toLowerCase();
      const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(fileExt);
      const iconColor = fileExt === 'pdf' ? '#ef4444' : (fileExt === 'xls' || fileExt === 'xlsx' ? '#10b981' : (fileExt === 'doc' || fileExt === 'docx' ? '#3b82f6' : (isImage ? '#f59e0b' : '#64748b')));
      const catMeta = getCategoryMeta(d.category, fName);
      const isChecked = selectedDocIds.has(d.id);

      const shpCell = d.shipmentId && d.shipmentCode
        ? `<a href="javascript:void(0)" class="bl-link" onclick="window.appNavigateTo('shipment-detail', '${d.shipmentId}')">${esc(d.shipmentCode)}</a>`
        : (d.shipmentCode ? `<strong>${esc(d.shipmentCode)}</strong>` : '<span style="color:#94a3b8;">—</span>');

      return `
        <tr class="bl-row ${isChecked ? 'selected' : ''}" data-doc-id="${d.id}">
          <td class="bl-col-check">
            <input type="checkbox" class="doc-row-chk" value="${d.id}" ${isChecked ? 'checked' : ''}>
          </td>
          <td>
            <div style="display:flex; align-items:center; gap:8px;">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${iconColor}" stroke-width="2" style="flex-shrink:0;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              <a href="javascript:void(0)" class="bl-link" onclick="window.xnkDownloadDoc('${d.id}', '${esc(fName)}')" title="Nhấn để tải xuống">${esc(fName)}</a>
            </div>
          </td>
          <td>
            <span style="display:inline-block; padding:2px 8px; border-radius:4px; font-size:11.5px; font-weight:600; ${catMeta.style}">${esc(catMeta.label)}</span>
          </td>
          <td>${shpCell}</td>
          <td style="text-align:right; color:#64748b; font-variant-numeric:tabular-nums;">${sizeStr}</td>
          <td style="text-align:center;">
            <span style="font-size:11px; padding:1px 6px; border-radius:4px; background:#f1f5f9; color:#475569; border:1px solid #e2e8f0; font-weight:600;">${esc(fileExt.toUpperCase() || 'FILE')}</span>
          </td>
          <td style="color:#64748b; font-variant-numeric:tabular-nums;">${d.createdAt ? new Date(d.createdAt).toLocaleDateString('vi-VN') : '—'}</td>
          <td style="color:#64748b;">${esc(d.description || '—')}</td>
          <td class="bl-col-actions">
            <div class="bl-row-actions">
              <button type="button" class="bl-act-btn" title="Tải xuống" onclick="window.xnkDownloadDoc('${d.id}', '${esc(fName)}')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              </button>
              <button type="button" class="bl-act-btn bl-act-danger" title="Xóa tệp" onclick="window.xnkDeleteDoc('${d.id}', '${esc(fName)}')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  // Bind row checkboxes
  const chkAll = document.getElementById('chkAllDocs');
  const rowChks = Array.from(tbody.querySelectorAll('.doc-row-chk'));
  const syncHeadChk = () => {
    if (!chkAll) return;
    const checkedCount = rowChks.filter(c => c.checked).length;
    chkAll.checked = rowChks.length > 0 && checkedCount === rowChks.length;
    chkAll.indeterminate = checkedCount > 0 && checkedCount < rowChks.length;
  };
  syncHeadChk();

  rowChks.forEach(chk => {
    chk.addEventListener('change', () => {
      if (chk.checked) selectedDocIds.add(chk.value);
      else selectedDocIds.delete(chk.value);
      chk.closest('tr')?.classList.toggle('selected', chk.checked);
      syncHeadChk();
      syncToolbarSelection();
    });
  });

  syncToolbarSelection();

  renderMisaPagination('docsPaginationBar', {
    total: sliced.total,
    page: docPage,
    pageSize: docPageSize,
    storageKey: 'xnk_documents_page_size',
    label: 'tệp chứng từ',
    scrollTarget: '.bl-table-wrap',
    onPageChange: (p) => { docPage = p; renderDocumentsTable(filteredDocuments); },
    onPageSizeChange: (sz) => { docPageSize = sz; docPage = 1; renderDocumentsTable(filteredDocuments); }
  });
}

function setupEvents() {
  document.getElementById("btnDocRefresh")?.addEventListener("click", async () => {
    await loadDocumentsData();
    showToast("Đã nạp lại kho chứng từ!", "info");
  });

  document.getElementById("docSearchInput")?.addEventListener("input", () => {
    docPage = 1;
    applyFilters();
  });

  ['filterDocShipment', 'filterDocCategory'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => {
      docPage = 1;
      applyFilters();
    });
  });

  document.getElementById('chkAllDocs')?.addEventListener('change', (e) => {
    const checked = e.target.checked;
    document.querySelectorAll('#docsTbody .doc-row-chk').forEach(chk => {
      chk.checked = checked;
      if (checked) selectedDocIds.add(chk.value);
      else selectedDocIds.delete(chk.value);
      chk.closest('tr')?.classList.toggle('selected', checked);
    });
    syncToolbarSelection();
  });

  document.getElementById("btnOpenUpload")?.addEventListener("click", () => {
    openUploadDocumentModal(null, () => loadDocumentsData());
  });

  document.getElementById("btnDocDownloadZip")?.addEventListener("click", async () => {
    const ids = Array.from(selectedDocIds);
    if (ids.length === 0) return;
    const btn = document.getElementById('btnDocDownloadZip');
    if (btn) btn.disabled = true;
    try {
      const res = await fetch(`${API_BASE}/api/documents/download-zip`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${getToken()}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          documentIds: ids,
          zipFileName: `KhoChungTu_${ids.length}_Tep`
        })
      });
      if (!res.ok) throw new Error('Không thể nén chứng từ');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `KhoChungTu_${ids.length}_Tep.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast(`Đã tải nén ${ids.length} tệp chứng từ (.zip)`, 'success');
    } catch (err) {
      showToast('Lỗi khi tải nén chứng từ: ' + err.message, 'error');
    } finally {
      syncToolbarSelection();
    }
  });

  document.getElementById("btnDocDeleteSelected")?.addEventListener("click", async () => {
    const ids = Array.from(selectedDocIds);
    if (ids.length === 0) return;
    const ok = await showConfirm({
      title: 'Xóa Chứng Từ Đã Chọn',
      message: `Bạn có chắc chắn muốn xóa ${ids.length} tệp chứng từ đã chọn không?`,
      type: 'danger',
      confirmText: `Xóa (${ids.length})`
    });
    if (!ok) return;
    let deleted = 0;
    for (const id of ids) {
      try {
        await api.delete(`/api/documents/${id}`);
        deleted++;
      } catch (_) {}
    }
    showToast(`Đã xóa ${deleted}/${ids.length} tệp chứng từ`, 'success');
    await loadDocumentsData();
  });

  window.xnkDownloadDoc = async (id, fileName) => {
    try {
      const res = await fetch(`${API_BASE}/api/documents/${id}/download`, {
        headers: { 'Authorization': `Bearer ${getToken()}` }
      });
      if (!res.ok) throw new Error("Không thể tải file");

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName || 'Document';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      a.remove();
      showToast('Đã tải xuống thành công!', 'success');
    } catch (e) {
      showToast('Lỗi khi tải xuống file: ' + e.message, 'error');
    }
  };

  window.xnkDeleteDoc = async (id, fileName) => {
    const isConfirm = await showConfirm({
      title: 'Xóa Chứng Từ',
      message: 'Bạn có chắc chắn muốn xóa file chứng từ này?',
      highlight: fileName,
      type: 'danger',
      confirmText: 'Xóa File'
    });

    if (isConfirm) {
      try {
        await api.delete(`/api/documents/${id}`);
        showToast("Đã xóa file thành công!", "success");
        await loadDocumentsData();
      } catch (err) {
        showToast("Lỗi khi xóa file", "error");
      }
    }
  };
}

window.xnkUploadDocumentModal = openUploadDocumentModal;
export async function openUploadDocumentModal(defaultShipmentId = null, onUploaded = null) {
  if (!shipments || shipments.length === 0) {
    try {
      const res = await api.get("/api/shipments?pageSize=200");
      shipments = res.data?.items || res.data || [];
    } catch (_) {}
  }

  const content = `
    <div style="padding: 6px 0;">
      <div class="dropzone" id="modalDocumentDropzone" style="cursor: pointer; background: #f8fafc; border: 1.5px dashed #cbd5e1; border-radius: 6px; padding: 24px 16px; text-align: center; transition: all 0.15s;">
        <div style="margin-bottom: 8px; color: #64748b;">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
        </div>
        <div style="font-weight: 600; font-size: 13.5px; color: #0f172a;">Chọn tệp hoặc kéo thả chứng từ vào đây</div>
        <div style="font-size: 12px; color: #64748b; margin-top: 4px;">Hỗ trợ: PDF, Excel, Word, Ảnh (Tối đa 50MB)</div>
        <input type="file" id="modalFilePickerInput" style="display: none;">
      </div>

      <div id="modalFileUploadForm" style="display: none; margin-top: 14px;">
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 10px 14px; border-radius: 6px; display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0266b3" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
            <div>
              <div style="font-weight: 600; font-size: 13px; color: #0f172a;" id="modalSelectedFileName">document.pdf</div>
              <div style="font-size: 11.5px; color: #64748b;" id="modalSelectedFileSize">1.2 MB</div>
            </div>
          </div>
          <button type="button" id="btnCancelFile" class="btn btn-default btn-sm">Chọn tệp khác</button>
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label required">Phân loại chứng từ</label>
            <select id="modalDocCategory" class="form-select">
              <option value="Contract">Hợp đồng ngoại thương (Sales Contract)</option>
              <option value="CommercialInvoice">Hóa đơn thương mại (Commercial Invoice)</option>
              <option value="PackingList">Phiếu đóng gói (Packing List)</option>
              <option value="BillOfLading">Vận đơn đường biển (Bill of Lading - B/L)</option>
              <option value="CustomsDeclaration">Tờ khai hải quan (Customs Declaration)</option>
              <option value="CertificateOfOrigin">Chứng nhận xuất xứ (C/O)</option>
              <option value="InsuranceCertificate">Chứng từ bảo hiểm hàng hải</option>
              <option value="InspectionCertificate">Chứng thư kiểm định / Giám định</option>
              <option value="Other">Chứng từ khác</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Lô hàng liên kết</label>
            <select id="modalDocShipmentId" class="form-select" ${defaultShipmentId ? 'disabled' : ''}>
              <option value="">-- Không liên kết --</option>
              ${(shipments || [])
              .filter(s => (defaultShipmentId && String(s.id).toLowerCase() === String(defaultShipmentId).toLowerCase()) || (s.status !== 'Completed' && s.status !== 'Cancelled'))
              .map(s => `<option value="${s.id}" ${defaultShipmentId && String(s.id).toLowerCase() === String(defaultShipmentId).toLowerCase() ? 'selected' : ''}>${esc(s.shipmentCode)} (${s.type === 'Export' ? 'Xuất' : 'Nhập'})</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Ghi chú / Mô tả</label>
          <input type="text" id="modalDocDesc" class="form-input" placeholder="VD: Bản scan có dấu xác nhận...">
        </div>

        <div style="display: flex; gap: 8px; justify-content: flex-end; margin-top: 18px; border-top: 1px solid #e2e8f0; padding-top: 14px;">
          <button type="button" class="btn btn-default" onclick="closeModal()">Hủy</button>
          <button type="button" id="btnStartModalUpload" class="btn btn-primary" style="padding: 0 20px;">
            Tải lên tệp
          </button>
        </div>
      </div>
    </div>
  `;

  openModal('Đính kèm tệp chứng từ', content);

  const dropzone = document.getElementById('modalDocumentDropzone');
  const fileInput = document.getElementById('modalFilePickerInput');
  const uploadForm = document.getElementById('modalFileUploadForm');
  let selectedFile = null;

  const handleFileSelected = (file) => {
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      showToast('File không được vượt quá 50MB', 'error');
      return;
    }
    selectedFile = file;
    document.getElementById('modalSelectedFileName').textContent = file.name;
    document.getElementById('modalSelectedFileSize').textContent =
      file.size >= 1024 * 1024 ? `${(file.size / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`;

    // Tự động gợi ý loại chứng từ theo tên tệp
    const fn = file.name.toLowerCase();
    const catSel = document.getElementById('modalDocCategory');
    if (catSel) {
      if (fn.includes('sales contract') || fn.includes('contract') || fn.includes('hop dong')) catSel.value = 'Contract';
      else if (fn.includes('tokhai') || fn.includes('tkhq') || fn.includes('customs')) catSel.value = 'CustomsDeclaration';
      else if (fn.includes('packing')) catSel.value = 'PackingList';
      else if (fn.includes('invoice')) catSel.value = 'CommercialInvoice';
      else if (/(^|[^a-z])b[\/_-]?l([^a-z]|$)/.test(fn)) catSel.value = 'BillOfLading';
      else if (/(^|[^a-z])c[\/_-]?o([^a-z]|$)/.test(fn) || fn.includes('origin')) catSel.value = 'CertificateOfOrigin';
    }

    dropzone.style.display = 'none';
    uploadForm.style.display = 'block';
  };

  dropzone?.addEventListener('click', () => fileInput?.click());
  dropzone?.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.style.borderColor = '#2563eb'; dropzone.style.background = '#eff6ff'; });
  dropzone?.addEventListener('dragleave', () => { dropzone.style.borderColor = '#cbd5e1'; dropzone.style.background = '#f8fafc'; });
  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.style.borderColor = '#cbd5e1';
    dropzone.style.background = '#f8fafc';
    handleFileSelected(e.dataTransfer?.files?.[0]);
  });

  fileInput?.addEventListener('change', (e) => handleFileSelected(e.target.files?.[0]));

  document.getElementById('btnCancelFile')?.addEventListener('click', () => {
    selectedFile = null;
    if (fileInput) fileInput.value = '';
    uploadForm.style.display = 'none';
    dropzone.style.display = 'block';
  });

  document.getElementById('btnStartModalUpload')?.addEventListener('click', async () => {
    if (!selectedFile) {
      showToast('Vui lòng chọn tệp để tải lên', 'warning');
      return;
    }
    const category = document.getElementById('modalDocCategory')?.value || 'Other';
    const shipmentId = defaultShipmentId || document.getElementById('modalDocShipmentId')?.value || '';
    const description = document.getElementById('modalDocDesc')?.value?.trim() || '';

    const fd = new FormData();
    fd.append('file', selectedFile);
    fd.append('category', category);
    if (shipmentId) fd.append('shipmentId', shipmentId);
    if (description) fd.append('description', description);

    const btn = document.getElementById('btnStartModalUpload');
    if (btn) { btn.disabled = true; btn.textContent = 'Đang tải lên...'; }

    try {
      await api.upload('/api/documents/upload', fd);
      showToast('Tải lên tệp chứng từ thành công!', 'success');
      closeModal();
      if (typeof onUploaded === 'function') onUploaded();
      else await loadDocumentsData();
    } catch (_) {
      if (btn) { btn.disabled = false; btn.textContent = 'Tải lên tệp'; }
    }
  });
}

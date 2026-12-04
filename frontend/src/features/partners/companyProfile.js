/**
 * IMEX N — Quản Lý Thông Tin Công Ty Của Tôi (Bên A / Seller / Shipper)
 * Route: /company-profile
 * Mọi thay đổi về Tên công ty, MST, Địa chỉ, Tài khoản Ngân hàng thụ hưởng, Người đại diện
 * sẽ tự động cập nhật trên toàn bộ Sales Contract, Commercial Invoice, Packing List,
 * Detail Packing List, Phiếu Xuất Kho và biểu mẫu tiếng Hoa (首頁).
 */
import { api, showToast, showConfirm } from '../../core/api.js';

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function refreshIcons() {
  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
}

export async function renderCompanyProfile(container) {
  let profiles = [];
  let selectedId = null;
  let isCreatingNew = false;

  const loadProfiles = async () => {
    const res = await api.get('/api/company-profiles');
    profiles = res?.data || [];
    if (!isCreatingNew) {
      if (!selectedId || !profiles.some(p => p.id === selectedId)) {
        selectedId = (profiles.find(p => p.isDefault) || profiles[0])?.id || null;
      }
    }
  };

  const getActiveDraft = () => {
    if (isCreatingNew || !selectedId) {
      return {
        id: null,
        companyName: '',
        companyNameCn: '',
        companyNameVi: '',
        taxCode: '',
        addressLine1: '',
        addressLine2: '',
        shortAddress: '',
        tel: '',
        fax: '',
        email: '',
        bankAccount: '',
        bankName: '',
        bankAddress: '',
        swiftCode: '',
        representative: '',
        representativeTitle: '',
        defaultMarksPrefix: 'H.L',
        defaultPortOfLoading: 'HO CHI MINH CITY, VIETNAM',
        isDefault: profiles.length === 0,
        notes: ''
      };
    }
    return profiles.find(p => p.id === selectedId) || profiles[0];
  };

  const renderPreview = (d) => {
    const pv = document.getElementById('cmpPreviewBox');
    if (!pv) return;
    const bankFull = [d.bankName, d.bankAddress].filter(Boolean).join(', ');
    const shortAddr = d.shortAddress || [d.addressLine1, d.addressLine2].filter(Boolean).join(' ');
    pv.innerHTML = `
      <div class="cmp-preview-paper">
        <div class="cmp-pv-hdr">
          <div class="cmp-pv-name">${esc(d.companyName || 'CHƯA NHẬP TÊN CÔNG TY')}</div>
          ${d.addressLine1 ? `<div class="cmp-pv-addr">${esc(d.addressLine1)}</div>` : ''}
          ${d.addressLine2 ? `<div class="cmp-pv-addr">${esc(d.addressLine2)}</div>` : ''}
          <div class="cmp-pv-contact">
            ${d.tel ? `TEL: ${esc(d.tel)}` : ''}
            ${d.fax ? `&nbsp;&nbsp;&nbsp;FAX: ${esc(d.fax)}` : ''}
          </div>
        </div>

        <div style="font-size:10.5px; font-weight:700; color:#64748b; text-transform:uppercase; margin-bottom:8px;">
          Trích xuất Party A trên Sales Contract &amp; Delivery Note
        </div>
        <div class="cmp-pv-kv">
          <div class="cmp-pv-k">Party A:</div><div class="cmp-pv-v"><strong>${esc(d.companyName || '—')}</strong></div>
          <div class="cmp-pv-k">Tax Code:</div><div class="cmp-pv-v">${esc(d.taxCode || '—')}</div>
          <div class="cmp-pv-k">Address:</div><div class="cmp-pv-v">${esc(shortAddr || '—')}</div>
          <div class="cmp-pv-k">TEL / FAX:</div><div class="cmp-pv-v">${esc([d.tel, d.fax ? `FAX: ${d.fax}` : ''].filter(Boolean).join('   ') || '—')}</div>
          <div class="cmp-pv-k">Account:</div><div class="cmp-pv-v"><strong>${esc(d.bankAccount || '—')}</strong></div>
          <div class="cmp-pv-k">Bank:</div><div class="cmp-pv-v"><strong>${esc(bankFull || '—')}</strong></div>
          ${d.swiftCode ? `<div class="cmp-pv-k">SWIFT/BIC:</div><div class="cmp-pv-v">${esc(d.swiftCode)}</div>` : ''}
          <div class="cmp-pv-k">Represented:</div><div class="cmp-pv-v"><strong>${esc(d.representative || '—')}</strong></div>
          <div class="cmp-pv-k">Shipping Mark:</div><div class="cmp-pv-v">${esc(d.defaultMarksPrefix || 'H.L')} · Cảng đi: ${esc(d.defaultPortOfLoading || '—')}</div>
        </div>

        <div class="cmp-pv-cn">
          <span style="color:#64748b; font-size:11px;">Tiêu đề bảng Đài Loan (首頁):</span>
          <strong style="font-size:14px;">${esc(d.companyNameCn || '—')}</strong>
        </div>
      </div>
    `;
  };

  const readFormValues = () => ({
    companyName: (document.getElementById('cmp_companyName')?.value || '').trim(),
    companyNameCn: (document.getElementById('cmp_companyNameCn')?.value || '').trim() || null,
    companyNameVi: (document.getElementById('cmp_companyNameVi')?.value || '').trim() || null,
    taxCode: (document.getElementById('cmp_taxCode')?.value || '').trim() || null,
    addressLine1: (document.getElementById('cmp_addressLine1')?.value || '').trim() || null,
    addressLine2: (document.getElementById('cmp_addressLine2')?.value || '').trim() || null,
    shortAddress: (document.getElementById('cmp_shortAddress')?.value || '').trim() || null,
    tel: (document.getElementById('cmp_tel')?.value || '').trim() || null,
    fax: (document.getElementById('cmp_fax')?.value || '').trim() || null,
    email: (document.getElementById('cmp_email')?.value || '').trim() || null,
    bankAccount: (document.getElementById('cmp_bankAccount')?.value || '').trim() || null,
    bankName: (document.getElementById('cmp_bankName')?.value || '').trim() || null,
    bankAddress: (document.getElementById('cmp_bankAddress')?.value || '').trim() || null,
    swiftCode: (document.getElementById('cmp_swiftCode')?.value || '').trim() || null,
    representative: (document.getElementById('cmp_representative')?.value || '').trim() || null,
    representativeTitle: (document.getElementById('cmp_representativeTitle')?.value || '').trim() || null,
    defaultMarksPrefix: (document.getElementById('cmp_defaultMarksPrefix')?.value || '').trim() || 'H.L',
    defaultPortOfLoading: (document.getElementById('cmp_defaultPortOfLoading')?.value || '').trim() || null,
    isDefault: Boolean(document.getElementById('cmp_isDefault')?.checked),
    notes: (document.getElementById('cmp_notes')?.value || '').trim() || null
  });

  const render = () => {
    const cur = getActiveDraft();
    container.innerHTML = `
      <div class="cmp-page">
        <header class="cmp-hero">
          <div class="cmp-hero-left">
            <h1 class="cmp-hero-title">Thông tin Công ty (Bên A — Seller / Shipper)</h1>
            <p class="cmp-hero-sub">Quản lý tập trung MST, địa chỉ, số tài khoản, ngân hàng thụ hưởng và người đại diện dùng chung cho toàn bộ chứng từ xuất khẩu &amp; tệp .xlsm.</p>
          </div>
          <div class="cmp-hero-acts">
            <button type="button" class="cmp-btn is-glass" id="cmpBtnAddNew">
              <i data-lucide="plus"></i>
              <span>Thêm công ty / chi nhánh</span>
            </button>
            <button type="button" class="cmp-btn is-primary" id="cmpBtnSaveTop">
              <i data-lucide="save"></i>
              <span>${isCreatingNew ? 'Lưu hồ sơ mới' : 'Lưu thay đổi'}</span>
            </button>
          </div>
        </header>

        <div class="cmp-profiles-bar">
          ${profiles.map(p => `
            <button type="button" class="cmp-prof-chip ${!isCreatingNew && p.id === selectedId ? 'is-active' : ''}" data-select-profile="${esc(p.id)}">
              <i data-lucide="building-2" style="width:15px;height:15px;"></i>
              <span class="cmp-prof-chip-name">${esc(p.companyName)}</span>
              ${p.taxCode ? `<span class="cmp-prof-chip-tax">MST: ${esc(p.taxCode)}</span>` : ''}
              ${p.isDefault ? `<span class="cmp-default-tag">Mặc định</span>` : ''}
            </button>
          `).join('')}
          ${isCreatingNew ? `
            <span class="cmp-prof-chip is-active">
              <i data-lucide="file-plus-2" style="width:15px;height:15px;"></i>
              <span class="cmp-prof-chip-name">Đang tạo hồ sơ mới...</span>
            </span>
          ` : ''}
        </div>

        <div class="cmp-layout">
          <form class="cmp-card" id="cmpForm">
            <div class="cmp-card-head">
              <span class="cmp-card-title">
                <i data-lucide="landmark"></i>
                <span>${isCreatingNew ? 'Tạo mới hồ sơ Công ty Bên A' : `Chỉnh sửa: ${esc(cur.companyName)}`}</span>
              </span>
              ${!isCreatingNew && cur.id && !cur.isDefault ? `
                <button type="button" class="cmp-btn" id="cmpBtnSetDefault" style="height:28px; font-size:12px;">
                  <i data-lucide="star"></i>
                  <span>Đặt làm mặc định</span>
                </button>
              ` : ''}
            </div>

            <div class="cmp-card-body">
              <div class="cmp-section-lbl">1. Định danh pháp lý &amp; Tên chứng từ quốc tế</div>
              <div class="cmp-grid-2">
                <div class="cmp-field">
                  <label class="cmp-label is-req" for="cmp_companyName">Tên công ty tiếng Anh (Sales Contract / Invoice / PL)</label>
                  <input type="text" id="cmp_companyName" class="cmp-input" value="${esc(cur.companyName || '')}" required>
                </div>
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_companyNameCn">Tên công ty tiếng Hoa (Cho sheet 首頁 Đài Loan)</label>
                  <input type="text" id="cmp_companyNameCn" class="cmp-input" value="${esc(cur.companyNameCn || '')}">
                </div>
              </div>

              <div class="cmp-grid-3">
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_companyNameVi">Tên tiếng Việt</label>
                  <input type="text" id="cmp_companyNameVi" class="cmp-input" value="${esc(cur.companyNameVi || '')}">
                </div>
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_taxCode">Mã số thuế (Tax Code)</label>
                  <input type="text" id="cmp_taxCode" class="cmp-input is-mono" value="${esc(cur.taxCode || '')}">
                </div>
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_defaultMarksPrefix">Shipping Mark mặc định (Marks &amp; Numbers)</label>
                  <input type="text" id="cmp_defaultMarksPrefix" class="cmp-input is-mono" value="${esc(cur.defaultMarksPrefix || 'H.L')}">
                </div>
              </div>

              <div class="cmp-section-lbl">2. Địa chỉ trụ sở, Liên hệ &amp; Người đại diện ký HĐ</div>
              <div class="cmp-field">
                <label class="cmp-label" for="cmp_addressLine1">Địa chỉ dòng 1 (In tiêu đề Invoice / Packing List / Phiếu XK)</label>
                <input type="text" id="cmp_addressLine1" class="cmp-input" value="${esc(cur.addressLine1 || '')}">
              </div>
              <div class="cmp-field">
                <label class="cmp-label" for="cmp_addressLine2">Địa chỉ dòng 2 (In tiếp tiêu đề Invoice / Packing List)</label>
                <input type="text" id="cmp_addressLine2" class="cmp-input" value="${esc(cur.addressLine2 || '')}">
              </div>
              <div class="cmp-field">
                <label class="cmp-label" for="cmp_shortAddress">Địa chỉ rút gọn 1 dòng (In mục Party A trên Sales Contract)</label>
                <input type="text" id="cmp_shortAddress" class="cmp-input" value="${esc(cur.shortAddress || '')}">
              </div>

              <div class="cmp-grid-3">
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_tel">Số điện thoại (TEL)</label>
                  <input type="text" id="cmp_tel" class="cmp-input is-mono" value="${esc(cur.tel || '')}">
                </div>
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_fax">Số Fax (FAX)</label>
                  <input type="text" id="cmp_fax" class="cmp-input is-mono" value="${esc(cur.fax || '')}">
                </div>
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_email">Email chứng từ</label>
                  <input type="email" id="cmp_email" class="cmp-input" value="${esc(cur.email || '')}">
                </div>
              </div>

              <div class="cmp-grid-3">
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_representative">Người đại diện ký HĐ (Represented)</label>
                  <input type="text" id="cmp_representative" class="cmp-input" value="${esc(cur.representative || '')}">
                </div>
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_representativeTitle">Chức vụ đại diện</label>
                  <input type="text" id="cmp_representativeTitle" class="cmp-input" value="${esc(cur.representativeTitle || '')}">
                </div>
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_defaultPortOfLoading">Cảng xếp hàng mặc định (Port of Loading)</label>
                  <input type="text" id="cmp_defaultPortOfLoading" class="cmp-input" value="${esc(cur.defaultPortOfLoading || '')}">
                </div>
              </div>

              <div class="cmp-section-lbl">3. Tài khoản Ngân hàng thụ hưởng (Bên A — Beneficiary Bank)</div>
              <div class="cmp-grid-2">
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_bankAccount">Số tài khoản ngoại tệ / thụ hưởng (Account No.)</label>
                  <input type="text" id="cmp_bankAccount" class="cmp-input is-mono" value="${esc(cur.bankAccount || '')}">
                </div>
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_swiftCode">Mã SWIFT / BIC (nếu có)</label>
                  <input type="text" id="cmp_swiftCode" class="cmp-input is-mono" value="${esc(cur.swiftCode || '')}">
                </div>
              </div>
              <div class="cmp-grid-2">
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_bankName">Tên ngân hàng thụ hưởng (Bank Name)</label>
                  <input type="text" id="cmp_bankName" class="cmp-input" value="${esc(cur.bankName || '')}">
                </div>
                <div class="cmp-field">
                  <label class="cmp-label" for="cmp_bankAddress">Địa chỉ chi nhánh ngân hàng (Bank Address)</label>
                  <input type="text" id="cmp_bankAddress" class="cmp-input" value="${esc(cur.bankAddress || '')}">
                </div>
              </div>

              <div class="cmp-field">
                <label class="cmp-label" for="cmp_notes">Ghi chú nội bộ</label>
                <textarea id="cmp_notes" class="cmp-textarea">${esc(cur.notes || '')}</textarea>
              </div>

              <label style="display:inline-flex; align-items:center; gap:8px; font-size:12.5px; font-weight:600; cursor:pointer;">
                <input type="checkbox" id="cmp_isDefault" ${cur.isDefault ? 'checked' : ''}>
                <span>Sử dụng làm hồ sơ Bên A mặc định khi tạo Bộ chứng từ xuất khẩu</span>
              </label>

              <div class="cmp-form-foot">
                <div>
                  ${!isCreatingNew && cur.id && profiles.length > 1 ? `
                    <button type="button" class="cmp-btn is-danger" id="cmpBtnDelete">
                      <i data-lucide="trash-2"></i>
                      <span>Xóa hồ sơ này</span>
                    </button>
                  ` : ''}
                  ${isCreatingNew ? `
                    <button type="button" class="cmp-btn" id="cmpBtnCancelNew">Hủy tạo mới</button>
                  ` : ''}
                </div>
                <button type="submit" class="cmp-btn is-primary" id="cmpBtnSave">
                  <i data-lucide="check"></i>
                  <span>${isCreatingNew ? 'Lưu hồ sơ Bên A mới' : 'Lưu & áp dụng cho chứng từ'}</span>
                </button>
              </div>
            </div>
          </form>

          <!-- LIVE PREVIEW -->
          <div class="cmp-card">
            <div class="cmp-card-head">
              <span class="cmp-card-title">
                <i data-lucide="eye"></i>
                <span>Xem trước hiển thị trên Chứng từ Xuất khẩu</span>
              </span>
            </div>
            <div class="cmp-card-body">
              <div id="cmpPreviewBox"></div>
              <div style="font-size:12px; color:var(--text-muted); line-height:1.5;">
                Mọi thay đổi sau khi bấm <strong>Lưu</strong> sẽ tự động được dùng khi mở trang Bộ Chứng Từ Xuất Khẩu hoặc tải tệp Excel <code>.xlsm</code> (không cần sửa tay lại từng sheet).
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    refreshIcons();
    renderPreview(cur);

    // Live preview updates as user types
    container.querySelectorAll('#cmpForm input, #cmpForm textarea').forEach(el => {
      el.addEventListener('input', () => renderPreview(readFormValues()));
    });

    container.querySelectorAll('[data-select-profile]').forEach(btn => {
      btn.addEventListener('click', () => {
        isCreatingNew = false;
        selectedId = btn.getAttribute('data-select-profile');
        render();
      });
    });

    document.getElementById('cmpBtnAddNew')?.addEventListener('click', () => {
      isCreatingNew = true;
      render();
      document.getElementById('cmp_companyName')?.focus();
    });

    document.getElementById('cmpBtnCancelNew')?.addEventListener('click', () => {
      isCreatingNew = false;
      render();
    });

    const handleSave = async (e) => {
      if (e) e.preventDefault();
      const payload = readFormValues();
      if (!payload.companyName) {
        showToast('Vui lòng nhập Tên công ty tiếng Anh (Bên A)', 'warning');
        document.getElementById('cmp_companyName')?.focus();
        return;
      }
      try {
        if (isCreatingNew || !selectedId) {
          const res = await api.post('/api/company-profiles', payload);
          isCreatingNew = false;
          selectedId = res?.data?.id || null;
          showToast('Đã tạo hồ sơ Công ty Bên A thành công!', 'success');
        } else {
          await api.put(`/api/company-profiles/${selectedId}`, payload);
          showToast('Đã cập nhật thông tin Công ty Bên A!', 'success');
        }
        await loadProfiles();
        render();
      } catch (err) {
        showToast(`Lỗi lưu hồ sơ công ty: ${err?.message || ''}`, 'error');
      }
    };

    document.getElementById('cmpForm')?.addEventListener('submit', handleSave);
    document.getElementById('cmpBtnSaveTop')?.addEventListener('click', handleSave);

    document.getElementById('cmpBtnSetDefault')?.addEventListener('click', async () => {
      if (!selectedId) return;
      try {
        await api.patch(`/api/company-profiles/${selectedId}/set-default`, {});
        showToast('Đã đặt làm Công ty Bên A mặc định!', 'success');
        await loadProfiles();
        render();
      } catch (err) {
        showToast(`Lỗi: ${err?.message || ''}`, 'error');
      }
    });

    document.getElementById('cmpBtnDelete')?.addEventListener('click', async () => {
      if (!selectedId) return;
      const ok = await showConfirm({
        title: 'Xóa hồ sơ Công ty Bên A',
        message: 'Bạn có chắc muốn xóa hồ sơ công ty này?',
        highlight: cur.companyName,
        type: 'danger',
        confirmText: 'Xóa hồ sơ'
      });
      if (!ok) return;
      try {
        await api.delete(`/api/company-profiles/${selectedId}`);
        selectedId = null;
        showToast('Đã xóa hồ sơ công ty', 'success');
        await loadProfiles();
        render();
      } catch (err) {
        showToast(`Lỗi xóa: ${err?.message || ''}`, 'error');
      }
    });
  };

  try {
    await loadProfiles();
    render();
  } catch (err) {
    container.innerHTML = `<div style="padding:32px; text-align:center; color:var(--text-muted);">Không thể tải Thông tin Công ty Bên A: ${esc(err?.message || '')}</div>`;
  }
}

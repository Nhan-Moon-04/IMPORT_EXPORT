// frontend/src/features/system/system.js
import { api, API_BASE, getToken, toast, openModal, closeModal, showConfirm } from '../../core/api.js';
import { auth } from '../../core/auth.js';
import { getMisaPageSize, renderMisaPagination } from '../../core/pagination.js';
import { renderUsersPage } from './systemUsers.js';
import { renderBackupPage } from './systemBackup.js';
export { renderProfile, renderChangePassword } from './systemAccount.js';

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function fmtDateTimeVi(val) {
  if (!val) return '---';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
}

function prettyJson(raw) {
  if (!raw) return '— Không có dữ liệu —';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return String(raw);
  }
}

// ============================================================================
// 3. SYSTEM ROUTER
// ============================================================================
export function renderSystem(container, subTab = 'settings') {
  if (subTab === 'settings' || subTab === 'system-settings') {
    renderSystemSettingsPage(container);
  } else if (subTab === 'users') {
    renderUsersPage(container);
  } else if (subTab === 'audit-logs') {
    renderAuditLogsPage(container);
  } else if (subTab === 'backup') {
    renderBackupPage(container);
  } else if (subTab === 'system-notifications') {
    renderNotificationsPage(container);
  } else {
    renderSystemSettingsPage(container);
  }
}

// ============================================================================
// 3A. CẤU HÌNH HỆ THỐNG (SETTINGS — REAL POSTGRESQL PERSISTENCE)
// ============================================================================
async function renderSystemSettingsPage(container) {
  container.innerHTML = `<div class="sys-page"><div class="profile-card" style="padding:36px; text-align:center; color:var(--amis-text-muted);">Đang tải cấu hình hệ thống từ cơ sở dữ liệu...</div></div>`;

  let s = {
    companyName: 'CÔNG TY CP XUẤT NHẬP KHẨU HIỆP LỢI',
    taxCode: '0316889922',
    address: 'Tầng 12, Tòa nhà Pearl Plaza, 561A Điện Biên Phủ, P. 25, Bình Thạnh, TP.HCM',
    phone: '028 3899 8899',
    email: 'contact@hieploigroup.com',
    currency: 'USD',
    exchangeRate: 25450,
    defaultCustoms: '02IK',
    defaultIncoterm: 'CIF',
    notifyEtaDays: 3,
    autoBackup: true,
    backupRetentionDays: 30,
    updatedAt: null,
    updatedBy: null
  };

  try {
    const res = await api.get('/api/system/settings');
    if (res?.data) {
      s = { ...s, ...res.data };
      localStorage.setItem('xnk_system_settings', JSON.stringify(s));
    }
  } catch {
    try {
      const local = JSON.parse(localStorage.getItem('xnk_system_settings') || '{}');
      s = { ...s, ...local };
    } catch {}
  }

  let activeTab = 'pane-company';

  const draw = () => {
    container.innerHTML = `
      <div class="sys-page">
        <div class="sys-header">
          <div>
            <h2 class="sys-title">Cấu Hình &amp; Thiết Lập Hệ Thống XNK</h2>
            <p class="sys-subtitle">
              Quản lý thông tin pháp nhân, tỷ giá quy đổi, mặc định hải quan &amp; tự động hóa sao lưu.
              ${s.updatedAt ? `<span>· Cập nhật lần cuối: <strong>${fmtDateTimeVi(s.updatedAt)}</strong> (${esc(s.updatedBy || 'admin')})</span>` : ''}
            </p>
          </div>
          <div class="sys-actions">
            <button type="button" class="btn btn-default" id="btn-reload-settings">Nạp lại</button>
            <button type="button" class="btn btn-primary" id="btn-save-all-settings" style="gap:6px;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
              Lưu Cấu Hình
            </button>
          </div>
        </div>

        <div class="profile-card">
          <div style="padding:0 18px; background:var(--amis-row-hover);">
            <div class="settings-tabs-header" style="margin-bottom:0;">
              <button type="button" class="settings-tab-btn ${activeTab === 'pane-company' ? 'active' : ''}" data-target="pane-company">Doanh Nghiệp</button>
              <button type="button" class="settings-tab-btn ${activeTab === 'pane-currency' ? 'active' : ''}" data-target="pane-currency">Tiền Tệ &amp; Tỷ Giá</button>
              <button type="button" class="settings-tab-btn ${activeTab === 'pane-logistics' ? 'active' : ''}" data-target="pane-logistics">Hải Quan &amp; Vận Tải</button>
              <button type="button" class="settings-tab-btn ${activeTab === 'pane-notify' ? 'active' : ''}" data-target="pane-notify">Cảnh Báo &amp; Sao Lưu</button>
            </div>
          </div>

          <form id="settings-form" class="profile-card-body">
            <!-- PANE 1: Company -->
            <div class="settings-pane ${activeTab === 'pane-company' ? 'active' : ''}" id="pane-company">
              <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 16px 20px;">
                <div class="form-group" style="grid-column: span 2;">
                  <label class="form-label required">Tên Công Ty (In trên Hợp đồng / Chứng từ)</label>
                  <input type="text" id="set-company-name" class="form-input" required value="${esc(s.companyName)}">
                </div>
                <div class="form-group">
                  <label class="form-label required">Mã Số Thuế (MST)</label>
                  <input type="text" id="set-tax-code" class="form-input" required value="${esc(s.taxCode)}">
                </div>
                <div class="form-group">
                  <label class="form-label required">Hotline / Số Điện Thoại</label>
                  <input type="text" id="set-phone" class="form-input" required value="${esc(s.phone)}">
                </div>
                <div class="form-group" style="grid-column: span 2;">
                  <label class="form-label required">Địa Chỉ Trụ Sở Chính</label>
                  <input type="text" id="set-address" class="form-input" required value="${esc(s.address)}">
                </div>
                <div class="form-group">
                  <label class="form-label required">Email Giao Dịch XNK</label>
                  <input type="email" id="set-email" class="form-input" required value="${esc(s.email)}">
                </div>
              </div>
            </div>

            <!-- PANE 2: Currency -->
            <div class="settings-pane ${activeTab === 'pane-currency' ? 'active' : ''}" id="pane-currency">
              <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 16px 20px;">
                <div class="form-group">
                  <label class="form-label required">Đồng Tiền Nghiệp Vụ Mặc Định</label>
                  <select id="set-currency" class="form-select">
                    <option value="USD" ${s.currency === 'USD' ? 'selected' : ''}>USD - Đô la Mỹ ($)</option>
                    <option value="VND" ${s.currency === 'VND' ? 'selected' : ''}>VND - Việt Nam Đồng (₫)</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label required">Tỷ Giá Quy Đổi Tham Chiếu (VNĐ / USD)</label>
                  <input type="number" id="set-rate" class="form-input" required min="1000" step="50" value="${Number(s.exchangeRate || 25450)}">
                  <div style="font-size:11.5px; color:var(--amis-text-muted); margin-top:4px;">Áp dụng cho quy đổi biên lợi nhuận và báo cáo kế toán.</div>
                </div>
              </div>
            </div>

            <!-- PANE 3: Logistics -->
            <div class="settings-pane ${activeTab === 'pane-logistics' ? 'active' : ''}" id="pane-logistics">
              <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 16px 20px;">
                <div class="form-group">
                  <label class="form-label required">Chi Cục Hải Quan Mặc Định</label>
                  <select id="set-customs" class="form-select">
                    <option value="02IK" ${String(s.defaultCustoms).startsWith('02IK') ? 'selected' : ''}>02IK - Chi cục HQ CK Cảng Sài Gòn KV1 (Cát Lái)</option>
                    <option value="02CI" ${String(s.defaultCustoms).startsWith('02CI') ? 'selected' : ''}>02CI - Chi cục HQ CK Cảng Sài Gòn KV3 (Cái Mép)</option>
                    <option value="03EE" ${String(s.defaultCustoms).startsWith('03EE') ? 'selected' : ''}>03EE - Chi cục HQ CK Cảng Hải Phòng KV1</option>
                    <option value="02B1" ${String(s.defaultCustoms).startsWith('02B1') ? 'selected' : ''}>02B1 - Chi cục HQ Chuyển phát nhanh TP.HCM</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label required">Điều Kiện Giao Hàng (Incoterms) Mặc Định</label>
                  <select id="set-incoterm" class="form-select">
                    <option value="CIF" ${s.defaultIncoterm === 'CIF' ? 'selected' : ''}>CIF - Cost, Insurance and Freight</option>
                    <option value="FOB" ${s.defaultIncoterm === 'FOB' ? 'selected' : ''}>FOB - Free on Board</option>
                    <option value="CFR" ${s.defaultIncoterm === 'CFR' ? 'selected' : ''}>CFR - Cost and Freight</option>
                    <option value="EXW" ${s.defaultIncoterm === 'EXW' ? 'selected' : ''}>EXW - Ex Works</option>
                    <option value="DDP" ${s.defaultIncoterm === 'DDP' ? 'selected' : ''}>DDP - Delivered Duty Paid</option>
                  </select>
                </div>
              </div>
            </div>

            <!-- PANE 4: Notify & Backup -->
            <div class="settings-pane ${activeTab === 'pane-notify' ? 'active' : ''}" id="pane-notify">
              <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px 20px;">
                <div class="form-group">
                  <label class="form-label">Cảnh Báo Trước Ngày Cập Cảng (ETA)</label>
                  <select id="set-notify-eta" class="form-select">
                    <option value="1" ${Number(s.notifyEtaDays) === 1 ? 'selected' : ''}>Trước 1 ngày</option>
                    <option value="3" ${Number(s.notifyEtaDays) === 3 ? 'selected' : ''}>Trước 3 ngày (Khuyên dùng)</option>
                    <option value="5" ${Number(s.notifyEtaDays) === 5 ? 'selected' : ''}>Trước 5 ngày</option>
                    <option value="7" ${Number(s.notifyEtaDays) === 7 ? 'selected' : ''}>Trước 7 ngày</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Tự Động Sao Lưu Cơ Sở Dữ Liệu</label>
                  <select id="set-autobackup" class="form-select">
                    <option value="true" ${s.autoBackup !== false ? 'selected' : ''}>Bật (Lưu trữ tự động)</option>
                    <option value="false" ${s.autoBackup === false ? 'selected' : ''}>Tắt</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Thời Gian Lưu Trữ Bản Sao Lưu (Ngày)</label>
                  <input type="number" id="set-retention-days" class="form-input" min="7" max="365" value="${Number(s.backupRetentionDays || 30)}">
                </div>
              </div>
            </div>
          </form>
        </div>
      </div>
    `;

    container.querySelectorAll('.settings-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-target') || 'pane-company';
        container.querySelectorAll('.settings-tab-btn').forEach(b => b.classList.toggle('active', b === btn));
        container.querySelectorAll('.settings-pane').forEach(p => p.classList.toggle('active', p.id === activeTab));
      });
    });

    const saveSettings = async () => {
      const btn = document.getElementById('btn-save-all-settings');
      if (btn) { btn.disabled = true; btn.textContent = 'Đang lưu...'; }
      try {
        const payload = {
          companyName: document.getElementById('set-company-name')?.value?.trim() || s.companyName,
          taxCode: document.getElementById('set-tax-code')?.value?.trim() || s.taxCode,
          address: document.getElementById('set-address')?.value?.trim() || s.address,
          phone: document.getElementById('set-phone')?.value?.trim() || s.phone,
          email: document.getElementById('set-email')?.value?.trim() || s.email,
          currency: document.getElementById('set-currency')?.value || 'USD',
          exchangeRate: Number(document.getElementById('set-rate')?.value || 25450),
          defaultCustoms: document.getElementById('set-customs')?.value || '02IK',
          defaultIncoterm: document.getElementById('set-incoterm')?.value || 'CIF',
          notifyEtaDays: Number(document.getElementById('set-notify-eta')?.value || 3),
          autoBackup: document.getElementById('set-autobackup')?.value === 'true',
          backupRetentionDays: Number(document.getElementById('set-retention-days')?.value || 30)
        };
        const res = await api.put('/api/system/settings', payload);
        s = { ...s, ...(res?.data || payload) };
        localStorage.setItem('xnk_system_settings', JSON.stringify(s));
        toast('Đã lưu cấu hình hệ thống vào PostgreSQL!', 'success');
        draw();
      } catch {
        if (btn) { btn.disabled = false; btn.textContent = 'Lưu Cấu Hình'; }
      }
    };

    document.getElementById('btn-save-all-settings')?.addEventListener('click', saveSettings);
    document.getElementById('btn-reload-settings')?.addEventListener('click', () => renderSystemSettingsPage(container));
    document.getElementById('settings-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      saveSettings();
    });
  };

  draw();
}

// ============================================================================
// 3C. NHẬT KÝ HỆ THỐNG (AUDIT LOGS — REAL POSTGRESQL + FILTER + DIFF + XLSX)
// ============================================================================
async function renderAuditLogsPage(container) {
  const state = {
    search: '',
    action: '',
    module: '',
    fromDate: '',
    toDate: '',
    page: 1,
    pageSize: getMisaPageSize('xnk_audit_page_size', 20),
    items: [],
    totalCount: 0,
    stats: { todayCount: 0, createCount: 0, updateCount: 0, deleteCount: 0, loginCount: 0 }
  };

  const buildQuery = (pageOverride = null, sizeOverride = null) => {
    const p = new URLSearchParams();
    if (state.search.trim()) p.set('search', state.search.trim());
    if (state.action) p.set('action', state.action);
    if (state.module) p.set('module', state.module);
    if (state.fromDate) p.set('fromDate', state.fromDate);
    if (state.toDate) p.set('toDate', state.toDate);
    p.set('page', String(pageOverride ?? state.page));
    p.set('pageSize', String(sizeOverride ?? state.pageSize));
    return p.toString();
  };

  const fetchLogs = async () => {
    try {
      const res = await api.get(`/api/system/audit-logs?${buildQuery()}`);
      const d = res?.data || {};
      state.items = d.items || [];
      state.totalCount = d.totalCount || 0;
      state.stats = d.stats || state.stats;
      draw();
    } catch {
      container.innerHTML = `<div class="sys-page"><div class="profile-card" style="padding:36px; text-align:center; color:#dc2626;">Không thể nạp nhật ký hệ thống.</div></div>`;
    }
  };

  const actionChip = (act) => {
    const a = String(act || '');
    if (a === 'Create') return `<span class="audit-chip audit-chip-create">TẠO MỚI</span>`;
    if (a === 'Update') return `<span class="audit-chip audit-chip-update">CẬP NHẬT</span>`;
    if (a === 'Delete') return `<span class="audit-chip audit-chip-delete">XÓA</span>`;
    if (a === 'Login' || a === 'Logout') return `<span class="audit-chip audit-chip-auth">${a === 'Login' ? 'ĐĂNG NHẬP' : 'ĐĂNG XUẤT'}</span>`;
    if (a === 'Upload' || a === 'Download') return `<span class="audit-chip audit-chip-status">${a.toUpperCase()}</span>`;
    return `<span class="audit-chip audit-chip-update">${esc(a)}</span>`;
  };

  const draw = () => {
    const totalPages = Math.max(1, Math.ceil(state.totalCount / state.pageSize));
    const startIdx = state.totalCount === 0 ? 0 : (state.page - 1) * state.pageSize + 1;
    const endIdx = Math.min(state.totalCount, state.page * state.pageSize);

    container.innerHTML = `
      <div class="sys-page">
        <div class="sys-header">
          <div>
            <h2 class="sys-title">Nhật Ký Hoạt Động Hệ Thống (Audit Logs)</h2>
            <p class="sys-subtitle">Tự động ghi nhận mọi thao tác tạo, sửa, xóa, đăng nhập và sao lưu trực tiếp trên PostgreSQL.</p>
          </div>
          <div class="sys-actions">
            <button type="button" class="btn btn-default" id="btn-cleanup-audit" title="Dọn nhật ký cũ hơn 90 ngày">Dọn Log &gt;90N</button>
            <button type="button" class="btn btn-default" id="btn-reload-audit">Nạp lại</button>
            <button type="button" class="btn btn-primary" id="btn-export-audit" style="gap:6px;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              Xuất Excel
            </button>
          </div>
        </div>

        <div class="backup-health-grid">
          <div class="backup-health-box"><div class="backup-health-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg></div><div class="backup-health-meta"><div class="label">Tổng Bản Ghi Khớp</div><div class="val">${state.totalCount.toLocaleString('vi-VN')}</div></div></div>
          <div class="backup-health-box"><div class="backup-health-icon" style="background:rgba(5,150,105,0.1); color:#059669;"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></div><div class="backup-health-meta"><div class="label">Hôm Nay (UTC)</div><div class="val" style="color:#059669;">${state.stats.todayCount}</div></div></div>
          <div class="backup-health-box"><div class="backup-health-icon" style="background:rgba(37,99,235,0.1); color:#2563eb;"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></div><div class="backup-health-meta"><div class="label">Tạo / Sửa / Xóa</div><div class="val">${state.stats.createCount} / ${state.stats.updateCount} / ${state.stats.deleteCount}</div></div></div>
          <div class="backup-health-box"><div class="backup-health-icon" style="background:rgba(124,58,237,0.1); color:#7c3aed;"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg></div><div class="backup-health-meta"><div class="label">Phiên Đăng Nhập</div><div class="val">${state.stats.loginCount}</div></div></div>
        </div>

        <div class="profile-card">
          <div class="sys-filter-bar">
            <input type="text" id="audSearch" class="form-input" value="${esc(state.search)}" placeholder="Tìm người dùng, đối tượng, mô tả, IP..." style="flex:1; min-width:220px;">
            <select id="audAction" class="form-select" style="width:145px;">
              <option value="">Mọi hành động</option>
              <option value="Create" ${state.action === 'Create' ? 'selected' : ''}>Tạo mới</option>
              <option value="Update" ${state.action === 'Update' ? 'selected' : ''}>Cập nhật</option>
              <option value="Delete" ${state.action === 'Delete' ? 'selected' : ''}>Xóa</option>
              <option value="Login" ${state.action === 'Login' ? 'selected' : ''}>Đăng nhập</option>
              <option value="Logout" ${state.action === 'Logout' ? 'selected' : ''}>Đăng xuất</option>
            </select>
            <select id="audModule" class="form-select" style="width:145px;">
              <option value="">Mọi phân hệ</option>
              <option value="Shipments" ${state.module === 'Shipments' ? 'selected' : ''}>Lô hàng</option>
              <option value="Documents" ${state.module === 'Documents' ? 'selected' : ''}>Chứng từ</option>
              <option value="Customs" ${state.module === 'Customs' ? 'selected' : ''}>Hải quan</option>
              <option value="Products" ${state.module === 'Products' ? 'selected' : ''}>Sản phẩm</option>
              <option value="Pricing" ${state.module === 'Pricing' ? 'selected' : ''}>Bảng giá</option>
              <option value="SystemSettings" ${state.module === 'SystemSettings' ? 'selected' : ''}>Cấu hình</option>
              <option value="System" ${state.module === 'System' ? 'selected' : ''}>Quản trị</option>
              <option value="Backup" ${state.module === 'Backup' ? 'selected' : ''}>Sao lưu</option>
              <option value="Auth" ${state.module === 'Auth' ? 'selected' : ''}>Xác thực</option>
            </select>
            <input type="date" id="audFrom" class="form-input" value="${esc(state.fromDate)}" style="width:140px;" title="Từ ngày">
            <input type="date" id="audTo" class="form-input" value="${esc(state.toDate)}" style="width:140px;" title="Đến ngày">
            <button type="button" class="btn btn-default btn-sm" id="audResetBtn">Đặt lại</button>
          </div>

          <div class="grid-scroll">
            <table class="misa-table">
              <thead>
                <tr>
                  <th style="width:155px;">Thời Gian</th>
                  <th style="width:110px;">Tài Khoản</th>
                  <th style="width:115px;">Hành Động</th>
                  <th style="width:115px;">Phân Hệ</th>
                  <th>Chi Tiết Thao Tác</th>
                  <th style="width:115px;">Địa Chỉ IP</th>
                  <th style="width:90px; text-align:center;">Dữ Liệu</th>
                </tr>
              </thead>
              <tbody>
                ${state.items.length === 0 ? `
                  <tr><td colspan="7" style="text-align:center; padding:36px; color:var(--amis-text-muted);">Chưa có nhật ký nào khớp điều kiện lọc.</td></tr>
                ` : state.items.map((l, idx) => `
                  <tr>
                    <td style="font-family:'IBM Plex Mono', monospace; font-size:12px; color:var(--amis-text-muted);">${fmtDateTimeVi(l.timestamp)}</td>
                    <td><strong style="color:#2563eb;">@${esc(l.userName || 'system')}</strong></td>
                    <td>${actionChip(l.action)}</td>
                    <td><span class="status-chip chip-draft">${esc(l.module || l.entityType || '---')}</span></td>
                    <td><strong>${esc(l.description || '---')}</strong></td>
                    <td style="font-family:'IBM Plex Mono', monospace; font-size:11.5px; color:var(--amis-text-muted);">${esc(l.ipAddress || '---')}</td>
                    <td style="text-align:center;">
                      ${(l.oldValues || l.newValues)
                        ? `<button type="button" class="btn btn-default btn-sm aud-view-diff" data-idx="${idx}">Diff JSON</button>`
                        : `<span style="color:var(--amis-text-muted); font-size:11.5px;">—</span>`}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>

          <div id="auditPaginationBar"></div>
        </div>
      </div>
    `;

    renderMisaPagination('auditPaginationBar', {
      total: state.totalCount,
      page: state.page,
      pageSize: state.pageSize,
      storageKey: 'xnk_audit_page_size',
      label: 'nhật ký',
      onPageChange: (p) => { state.page = p; fetchLogs(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; fetchLogs(); }
    });

    let searchDebounce;
    document.getElementById('audSearch')?.addEventListener('input', (e) => {
      state.search = e.target.value;
      state.page = 1;
      clearTimeout(searchDebounce);
      searchDebounce = setTimeout(fetchLogs, 280);
    });
    document.getElementById('audAction')?.addEventListener('change', (e) => { state.action = e.target.value; state.page = 1; fetchLogs(); });
    document.getElementById('audModule')?.addEventListener('change', (e) => { state.module = e.target.value; state.page = 1; fetchLogs(); });
    document.getElementById('audFrom')?.addEventListener('change', (e) => { state.fromDate = e.target.value; state.page = 1; fetchLogs(); });
    document.getElementById('audTo')?.addEventListener('change', (e) => { state.toDate = e.target.value; state.page = 1; fetchLogs(); });
    document.getElementById('audResetBtn')?.addEventListener('click', () => {
      state.search = ''; state.action = ''; state.module = ''; state.fromDate = ''; state.toDate = ''; state.page = 1;
      fetchLogs();
    });
    document.getElementById('btn-reload-audit')?.addEventListener('click', fetchLogs);

    container.querySelectorAll('.aud-view-diff').forEach(btn => {
      btn.addEventListener('click', () => {
        const log = state.items[Number(btn.dataset.idx)];
        if (!log) return;
        const body = `
          <div style="margin-bottom:10px; font-size:13px;">
            <strong>${esc(log.description)}</strong> · <span style="color:var(--amis-text-muted);">${fmtDateTimeVi(log.timestamp)} (@${esc(log.userName)})</span>
          </div>
          <div class="sys-diff-grid">
            <div>
              <div style="font-size:11.5px; font-weight:700; color:var(--amis-text-muted); margin-bottom:4px;">TRƯỚC KHI THAY ĐỔI (OLD)</div>
              <pre class="sys-diff-pre">${esc(prettyJson(log.oldValues))}</pre>
            </div>
            <div>
              <div style="font-size:11.5px; font-weight:700; color:var(--amis-text-muted); margin-bottom:4px;">SAU KHI THAY ĐỔI (NEW)</div>
              <pre class="sys-diff-pre">${esc(prettyJson(log.newValues))}</pre>
            </div>
          </div>
        `;
        openModal('Chi Tiết Thay Đổi Dữ Liệu', body, `<button type="button" class="btn btn-default" onclick="closeModal()">Đóng</button>`, { width: '780px' });
      });
    });

    document.getElementById('btn-cleanup-audit')?.addEventListener('click', async () => {
      const ok = await showConfirm({
        title: 'Dọn Dẹp Nhật Ký Cũ',
        message: 'Xóa toàn bộ bản ghi nhật ký cũ hơn 90 ngày khỏi cơ sở dữ liệu PostgreSQL?',
        type: 'warning',
        confirmText: 'Dọn dẹp',
        cancelText: 'Hủy'
      });
      if (!ok) return;
      try {
        const res = await api.delete('/api/system/audit-logs/cleanup?olderThanDays=90');
        toast(res?.message || 'Đã dọn nhật ký cũ', 'success');
        await fetchLogs();
      } catch {}
    });

    document.getElementById('btn-export-audit')?.addEventListener('click', async () => {
      try {
        const res = await api.get(`/api/system/audit-logs?${buildQuery(1, 500)}`);
        const rows = (res?.data?.items || []).map((l, i) => ({
          'STT': i + 1,
          'Thời Gian': fmtDateTimeVi(l.timestamp),
          'Người Dùng': l.userName || 'system',
          'Hành Động': l.action,
          'Phân Hệ': l.module || '',
          'Đối Tượng': l.entityType || '',
          'Chi Tiết': l.description || '',
          'IP': l.ipAddress || ''
        }));
        if (!window.XLSX) return toast('Chưa tải thư viện SheetJS XLSX', 'warning');
        const ws = window.XLSX.utils.json_to_sheet(rows);
        const wb = window.XLSX.utils.book_new();
        window.XLSX.utils.book_append_sheet(wb, ws, 'AuditLogs');
        window.XLSX.writeFile(wb, `AuditLogs_${new Date().toISOString().slice(0, 10)}.xlsx`);
        toast(`Đã xuất ${rows.length} dòng nhật ký ra Excel!`, 'success');
      } catch {}
    });
  };

  fetchLogs();
}

// ============================================================================
// 3E. THÔNG BÁO TỰ ĐỘNG (NOTIFICATIONS)
// ============================================================================
const READ_NOTIF_STORAGE_KEY = 'xnk_read_notif_ids';

function escapeNotifHtml(str) {
  return esc(str);
}

function getReadNotifIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(READ_NOTIF_STORAGE_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch {
    return new Set();
  }
}

function saveReadNotifIds(idSet) {
  try {
    const arr = Array.from(idSet).slice(-500);
    localStorage.setItem(READ_NOTIF_STORAGE_KEY, JSON.stringify(arr));
  } catch {}
}

function hasMatchedShipmentDoc(docs, entityIds, docNumbers, categories, shipmentId) {
  const idSet = new Set((entityIds || []).filter(Boolean).map(x => String(x).toLowerCase()));
  const numList = (docNumbers || []).filter(Boolean).map(n => String(n).trim().toLowerCase());
  const catSet = new Set(categories || []);
  const shpStr = String(shipmentId || '').toLowerCase();

  return (docs || []).some(d => {
    const dEnt = String(d.entityId || '').toLowerCase();
    const dShp = String(d.shipmentId || '').toLowerCase();
    if (dEnt && idSet.has(dEnt)) return true;
    if (dShp === shpStr && d.category && catSet.has(d.category)) return true;
    const fn = String(d.fileName || '').toLowerCase();
    const ofn = String(d.originalFileName || '').toLowerCase();
    const desc = String(d.description || '').toLowerCase();
    return numList.some(num => fn.includes(num) || ofn.includes(num) || desc.includes(num));
  });
}

export async function computeSystemNotifications() {
  if (!localStorage.getItem('xnk_token')) return [];

  const [shpRes, invRes, cdRes, docRes] = await Promise.all([
    api.get('/api/shipments?pageSize=200').catch(() => ({ data: { items: [] } })),
    api.get('/api/invoices?pageSize=500').catch(() => ({ data: { items: [] } })),
    api.get('/api/customsDeclarations?pageSize=200').catch(() => ({ data: { items: [] } })),
    api.get('/api/documents?pageSize=500').catch(() => ({ data: { items: [] } }))
  ]);

  const shipments = shpRes?.data?.items || shpRes?.data || [];
  const allInvoices = invRes?.data?.items || invRes?.data || [];
  const allCustoms = cdRes?.data?.items || cdRes?.data || [];
  const allDocs = docRes?.data?.items || docRes?.data || [];
  const readSet = getReadNotifIds();

  let etaWarnDays = 3;
  try {
    const cfg = JSON.parse(localStorage.getItem('xnk_system_settings') || '{}');
    if (Number(cfg.notifyEtaDays) > 0) etaWarnDays = Number(cfg.notifyEtaDays);
  } catch {}

  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const list = [];
  const shipmentMap = new Map();

  shipments.forEach(s => shipmentMap.set(String(s.id).toLowerCase(), s));

  shipments.forEach(s => {
    const st = String(s.status || '').trim();
    if (st === 'Completed' || st === 'Cancelled' || st === '8' || st === '9') return;

    const shpIdLower = String(s.id).toLowerCase();
    const code = s.shipmentCode || '---';
    const typeLabel = s.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu';
    const partner = s.type === 'Export' ? (s.customerName || 'Khách hàng') : (s.supplierName || 'Nhà cung cấp');

    const shpInvoices = allInvoices.filter(i => String(i.shipmentId || '').toLowerCase() === shpIdLower);
    const shpCustoms = allCustoms.filter(c => String(c.shipmentId || '').toLowerCase() === shpIdLower);
    const shpDocEntityIds = new Set([
      shpIdLower,
      ...shpInvoices.map(i => String(i.id).toLowerCase()),
      ...shpCustoms.map(c => String(c.id).toLowerCase()),
      ...(s.bookings || []).map(b => String(b.id).toLowerCase())
    ]);
    const shpDocs = allDocs.filter(d => {
      const ds = String(d.shipmentId || '').toLowerCase();
      const de = String(d.entityId || '').toLowerCase();
      return ds === shpIdLower || (de && shpDocEntityIds.has(de));
    });

    let diffDays = null;
    if (!s.expectedDate) {
      const id = `missing-eta:${s.id}`;
      list.push({
        id, shipmentId: s.id, shipmentCode: code, category: 'eta',
        severity: 'warning', severityLabel: 'Thiếu ETA',
        title: `${code}: Chưa có ngày dự kiến cập cảng (ETA)`,
        desc: `Lô hàng ${typeLabel} (${partner}) chưa cập nhật ETA. Cần bổ sung để hệ thống nhắc lịch tàu.`,
        meta: `${typeLabel} · ${partner}`, isRead: readSet.has(id), sortDate: s.createdAt || ''
      });
    } else {
      const eta = new Date(s.expectedDate);
      if (!Number.isNaN(eta.getTime())) {
        const etaMid = new Date(eta.getFullYear(), eta.getMonth(), eta.getDate());
        diffDays = Math.round((etaMid.getTime() - todayMid.getTime()) / 86400000);
        const dateStr = eta.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
        const etaIso = eta.toISOString().slice(0, 10);

        if (diffDays < 0) {
          const id = `overdue-eta:${s.id}:${etaIso}`;
          list.push({
            id, shipmentId: s.id, shipmentCode: code, category: 'eta',
            severity: 'danger', severityLabel: `Quá ETA ${Math.abs(diffDays)} ngày`,
            title: `${code}: Đã quá ngày dự kiến cập cảng (${dateStr}) ${Math.abs(diffDays)} ngày`,
            desc: `Lô ${typeLabel} (${partner}) đã quá ETA — kiểm tra tình trạng cập cảng, D/O và thông quan.`,
            meta: `ETA ${dateStr}`, isRead: readSet.has(id), sortDate: s.expectedDate
          });
        } else if (diffDays === 0) {
          const id = `today-eta:${s.id}:${etaIso}`;
          list.push({
            id, shipmentId: s.id, shipmentCode: code, category: 'eta',
            severity: 'danger', severityLabel: 'Cập cảng hôm nay',
            title: `${code}: Tàu dự kiến cập cảng HÔM NAY (${dateStr})`,
            desc: `Rà soát ngay chứng từ B/L (Telex/Original), tờ khai hải quan và lịch giao nhận cho lô ${partner}.`,
            meta: `ETA ${dateStr}`, isRead: readSet.has(id), sortDate: s.expectedDate
          });
        } else if (diffDays <= etaWarnDays) {
          const id = `soon-eta:${s.id}:${etaIso}`;
          const whenText = diffDays === 1 ? 'NGÀY MAI' : `sau ${diffDays} ngày`;
          list.push({
            id, shipmentId: s.id, shipmentCode: code, category: 'eta',
            severity: 'warning', severityLabel: diffDays === 1 ? 'Cập cảng ngày mai' : `Còn ${diffDays} ngày`,
            title: `${code}: Sắp cập cảng ${whenText} (${dateStr})`,
            desc: `Lô ${typeLabel} (${partner}) sắp cập cảng — chuẩn bị hoàn thiện bộ chứng từ và kế hoạch thông quan.`,
            meta: `ETA ${dateStr}`, isRead: readSet.has(id), sortDate: s.expectedDate
          });
        }
      }
    }

    const itemCount = s.itemCount ?? (Array.isArray(s.items) ? s.items.length : 0);
    if (itemCount === 0) {
      const id = `missing-items:${s.id}`;
      list.push({
        id, shipmentId: s.id, shipmentCode: code, category: 'docs',
        severity: 'info', severityLabel: 'Thiếu hàng hóa',
        title: `${code}: Chưa có dòng hàng hóa`,
        desc: `Lô hàng ${typeLabel} (${partner}) chưa có mặt hàng nào được kê khai.`,
        meta: `${typeLabel} · ${partner}`, isRead: readSet.has(id), sortDate: s.createdAt || ''
      });
    }

    const contracts = shpInvoices.filter(i => i.type === 'SalesContract');
    const comInvoices = shpInvoices.filter(i => i.type === 'CommercialInvoice' || i.type === 'ProformaInvoice');
    const packingLists = shpInvoices.filter(i => i.type === 'PackingList');
    const blInvoices = shpInvoices.filter(i => i.type === 'BillOfLading');
    const bookingsWithNum = (s.bookings || []).filter(b => b.bookingNumber);

    const missingParts = [];
    if (!contracts.length) missingParts.push('Hợp đồng');
    else if (!hasMatchedShipmentDoc(shpDocs, contracts.map(c => c.id), contracts.map(c => c.invoiceNumber), ['Contract'], s.id)) missingParts.push('File Hợp đồng');

    if (!comInvoices.length) missingParts.push('Invoice');
    else if (!hasMatchedShipmentDoc(shpDocs, comInvoices.map(i => i.id), comInvoices.map(i => i.invoiceNumber), ['CommercialInvoice'], s.id)) missingParts.push('File Invoice');

    if (!packingLists.length) missingParts.push('Packing List');
    else if (!hasMatchedShipmentDoc(shpDocs, packingLists.map(p => p.id), packingLists.map(p => p.invoiceNumber), ['PackingList'], s.id)) missingParts.push('File Packing List');

    if (!blInvoices.length && !s.blNumber) missingParts.push('Vận đơn B/L');
    else if (!hasMatchedShipmentDoc(shpDocs, [...blInvoices.map(b => b.id), ...bookingsWithNum.map(b => b.id)], [...blInvoices.map(b => b.invoiceNumber), ...bookingsWithNum.map(b => b.bookingNumber), s.blNumber], ['BillOfLading', 'BookingConfirmation'], s.id)) missingParts.push('File B/L');

    if (!shpCustoms.length) missingParts.push('Tờ khai HQ');
    else if (!hasMatchedShipmentDoc(shpDocs, shpCustoms.map(c => c.id), shpCustoms.map(c => c.declarationNumber), ['CustomsDeclaration'], s.id)) missingParts.push('File TKHQ');

    if (missingParts.length > 0) {
      const sig = missingParts.join(',');
      const id = `missing-docs:${s.id}:${sig}`;
      const isUrgent = diffDays !== null && diffDays <= etaWarnDays;
      list.push({
        id, shipmentId: s.id, shipmentCode: code, category: 'docs',
        severity: isUrgent ? 'danger' : 'warning',
        severityLabel: `Thiếu ${missingParts.length} chứng từ/file`,
        title: `${code}: Hồ sơ chứng từ chưa đủ để chốt sổ`,
        desc: `Còn thiếu: ${missingParts.join(', ')}. Cần bổ sung đầy đủ bản ghi và file upload trước khi Hoàn thành.`,
        meta: `${typeLabel} · ${partner}`, isRead: readSet.has(id), sortDate: s.expectedDate || s.createdAt || ''
      });
    }
  });

  allCustoms.forEach(cd => {
    const shp = shipmentMap.get(String(cd.shipmentId || '').toLowerCase());
    if (!shp) return;
    const st = String(shp.status || '').trim();
    if (st === 'Completed' || st === 'Cancelled' || st === '8' || st === '9') return;

    const cdStatus = cd.status;
    const isYellow = cdStatus === 2 || String(cdStatus).toLowerCase() === 'yellow';
    const isRed = cdStatus === 3 || String(cdStatus).toLowerCase() === 'red';
    if (!isYellow && !isRed) return;

    const id = `customs-channel:${cd.id}:${cdStatus}`;
    list.push({
      id, shipmentId: shp.id, shipmentCode: shp.shipmentCode || '---', category: 'customs',
      severity: isRed ? 'danger' : 'warning',
      severityLabel: isRed ? 'Luồng Đỏ' : 'Luồng Vàng',
      title: `${shp.shipmentCode || '---'}: Tờ khai ${cd.declarationNumber || '---'} phân ${isRed ? 'Luồng Đỏ (Kiểm hóa)' : 'Luồng Vàng (Kiểm tra hồ sơ)'}`,
      desc: isRed
        ? 'Hải quan yêu cầu kiểm tra thực tế hàng hóa — ưu tiên hoàn thiện chứng từ và phối hợp kiểm hóa.'
        : 'Hải quan yêu cầu kiểm tra chi tiết hồ sơ giấy — kiểm tra lại Hợp đồng, Invoice, Packing List, C/O.',
      meta: cd.declarationDate ? new Date(cd.declarationDate).toLocaleDateString('vi-VN') : 'Hải quan',
      isRead: readSet.has(id), sortDate: cd.declarationDate || ''
    });
  });

  const severityRank = { danger: 0, warning: 1, info: 2 };
  list.sort((a, b) => {
    if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
    const ra = severityRank[a.severity] ?? 9;
    const rb = severityRank[b.severity] ?? 9;
    if (ra !== rb) return ra - rb;
    return String(a.shipmentCode || '').localeCompare(String(b.shipmentCode || ''));
  });

  return list;
}

let _lastNotifBadgeFetch = 0;
export async function refreshNotificationBadge(force = false) {
  const badge = document.getElementById('header-notif-badge') || document.querySelector('#btn-notif .notif-badge');
  const btn = document.getElementById('btn-notif');
  if (!badge) return;

  if (!localStorage.getItem('xnk_token')) {
    badge.style.display = 'none';
    badge.textContent = '0';
    return;
  }

  const now = Date.now();
  if (!force && now - _lastNotifBadgeFetch < 8000) return;
  _lastNotifBadgeFetch = now;

  try {
    const items = await computeSystemNotifications();
    const unread = items.filter(n => !n.isRead).length;
    badge.textContent = unread > 99 ? '99+' : String(unread);
    badge.style.display = unread > 0 ? 'flex' : 'none';
    if (btn) {
      btn.title = unread > 0
        ? `Thông báo hệ thống (${unread} chưa đọc / ${items.length} cảnh báo)`
        : 'Thông báo hệ thống (Không có cảnh báo mới)';
    }
  } catch {}
}
window.refreshNotificationBadge = refreshNotificationBadge;

async function renderNotificationsPage(container) {
  container.innerHTML = `
    <div class="ntf-root" aria-busy="true">
      <div class="ntf-topbar">
        <div class="ntf-heading">
          <div class="ntf-skel-line" style="width:220px; height:22px;"></div>
          <div class="ntf-skel-line" style="width:360px; height:14px;"></div>
        </div>
        <div class="ntf-skel-line" style="width:240px; height:32px;"></div>
      </div>
      <div class="ntf-strip">
        ${Array(4).fill(0).map(() => `
          <div class="ntf-strip-cell" style="cursor:default;">
            <div class="ntf-skel-line" style="width:55%; height:13px;"></div>
            <div class="ntf-skel-line" style="width:40%; height:26px;"></div>
            <div class="ntf-skel-line" style="width:70%; height:12px;"></div>
          </div>
        `).join('')}
      </div>
      <div class="ntf-workspace">
        <div class="ntf-rail" style="height:220px;">
          <div class="ntf-skel-line" style="width:100%; height:32px;"></div>
          <div class="ntf-skel-line" style="width:100%; height:32px;"></div>
          <div class="ntf-skel-line" style="width:100%; height:32px;"></div>
        </div>
        <div class="ntf-stream-panel" style="padding:18px; gap:12px;">
          <div class="ntf-skel-line" style="width:100%; height:56px;"></div>
          <div class="ntf-skel-line" style="width:100%; height:56px;"></div>
          <div class="ntf-skel-line" style="width:100%; height:56px;"></div>
        </div>
      </div>
    </div>
  `;

  let allNotifs = [];
  let loadError = null;
  try {
    allNotifs = await computeSystemNotifications();
  } catch (err) {
    loadError = err?.message || 'Không thể tổng hợp cảnh báo từ dữ liệu máy chủ.';
  }

  if (loadError) {
    container.innerHTML = `
      <div class="ntf-root">
        <div class="ntf-stream-panel">
          <div class="ntf-empty">
            <h2 class="ntf-empty-title" style="color:var(--n-crimson);">Không thể tải trung tâm thông báo</h2>
            <p class="ntf-empty-desc">${escapeNotifHtml(loadError)}</p>
            <button type="button" class="ntf-btn ntf-btn-primary" id="btn-retry-notifs">Thử tải lại</button>
          </div>
        </div>
      </div>
    `;
    container.querySelector('#btn-retry-notifs')?.addEventListener('click', () => renderNotificationsPage(container));
    return;
  }

  let activeFilter = 'all';
  let activeSeverity = 'all';
  let searchQuery = '';

  const renderView = () => {
    const readSet = getReadNotifIds();
    allNotifs = allNotifs.map(n => ({ ...n, isRead: readSet.has(n.id) }));

    const counts = {
      all: allNotifs.length,
      unread: allNotifs.filter(n => !n.isRead).length,
      danger: allNotifs.filter(n => n.severity === 'danger').length,
      eta: allNotifs.filter(n => n.category === 'eta').length,
      docs: allNotifs.filter(n => n.category === 'docs').length,
      customs: allNotifs.filter(n => n.category === 'customs').length
    };

    const badge = document.getElementById('header-notif-badge') || document.querySelector('#btn-notif .notif-badge');
    if (badge) {
      badge.textContent = counts.unread > 99 ? '99+' : String(counts.unread);
      badge.style.display = counts.unread > 0 ? 'flex' : 'none';
    }

    const q = searchQuery.trim().toLowerCase();
    const filtered = allNotifs.filter(n => {
      if (activeFilter === 'unread' && n.isRead) return false;
      if (['eta', 'docs', 'customs'].includes(activeFilter) && n.category !== activeFilter) return false;
      if (activeSeverity !== 'all' && n.severity !== activeSeverity) return false;
      if (q) {
        const hay = `${n.shipmentCode} ${n.title} ${n.desc} ${n.severityLabel} ${n.meta}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const catIcon = (cat) => {
      if (cat === 'eta') return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
      if (cat === 'customs') return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;
      return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`;
    };

    const catLabel = (cat) => {
      if (cat === 'eta') return 'Lịch tàu ETA';
      if (cat === 'customs') return 'Hải quan';
      return 'Chứng từ & hồ sơ';
    };

    container.innerHTML = `
      <div class="ntf-root">
        <!-- BAND 1: FRAMELESS HEADER -->
        <header class="ntf-topbar">
          <div class="ntf-heading">
            <h1 class="ntf-title">Trung tâm thông báo</h1>
            <p class="ntf-subtitle">Cảnh báo thời gian thực về lịch tàu ETA, thiếu chứng từ chốt sổ và phân luồng hải quan.</p>
          </div>
          <div class="ntf-actions">
            <button type="button" class="ntf-btn" id="btn-mark-all-read" ${counts.unread === 0 ? 'disabled' : ''}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>
              Đánh dấu tất cả đã đọc (${counts.unread})
            </button>
            <button type="button" class="ntf-btn ntf-btn-primary" id="btn-refresh-notifs">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
              Làm mới
            </button>
          </div>
        </header>

        <!-- BAND 2: UNIFIED TRIAGE STRIP -->
        <section class="ntf-strip" aria-label="Tổng hợp cảnh báo">
          <div class="ntf-strip-cell" style="--strip-accent:var(--n-blue);" data-quick-filter="unread">
            <span class="ntf-strip-label">Chưa đọc</span>
            <span class="ntf-strip-val">${counts.unread}</span>
            <span class="ntf-strip-sub">Trên tổng số ${counts.all} cảnh báo</span>
          </div>
          <div class="ntf-strip-cell" style="--strip-accent:var(--n-crimson);" data-quick-sev="danger">
            <span class="ntf-strip-label">Mức độ khẩn cấp</span>
            <span class="ntf-strip-val" style="color:${counts.danger > 0 ? 'var(--n-crimson)' : 'var(--n-ink)'};">${counts.danger}</span>
            <span class="ntf-strip-sub">Quá ETA, cập hôm nay, luồng đỏ</span>
          </div>
          <div class="ntf-strip-cell" style="--strip-accent:var(--n-amber);" data-quick-filter="eta">
            <span class="ntf-strip-label">Lịch tàu và ETA</span>
            <span class="ntf-strip-val">${counts.eta}</span>
            <span class="ntf-strip-sub">Thiếu ETA hoặc sắp cập cảng</span>
          </div>
          <div class="ntf-strip-cell" style="--strip-accent:var(--n-emerald);" data-quick-filter="docs">
            <span class="ntf-strip-label">Chứng từ và hải quan</span>
            <span class="ntf-strip-val">${counts.docs + counts.customs}</span>
            <span class="ntf-strip-sub">${counts.docs} hồ sơ thiếu, ${counts.customs} tờ khai phân luồng</span>
          </div>
        </section>

        <!-- BAND 3: SPLIT OPERATIONAL INBOX -->
        <section class="ntf-workspace">
          <aside class="ntf-rail" id="notif-filter-tabs" aria-label="Lọc theo danh mục">
            <div class="ntf-rail-heading">Danh mục cảnh báo</div>
            <button type="button" class="ntf-rail-btn ${activeFilter === 'all' ? 'active' : ''}" data-filter="all">
              <span class="ntf-rail-btn-left">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/></svg>
                Tất cả thông báo
              </span>
              <span class="ntf-rail-count">${counts.all}</span>
            </button>
            <button type="button" class="ntf-rail-btn ${activeFilter === 'unread' ? 'active' : ''}" data-filter="unread">
              <span class="ntf-rail-btn-left">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41"/></svg>
                Chưa đọc
              </span>
              <span class="ntf-rail-count">${counts.unread}</span>
            </button>
            <button type="button" class="ntf-rail-btn ${activeFilter === 'eta' ? 'active' : ''}" data-filter="eta">
              <span class="ntf-rail-btn-left">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                Lịch tàu &amp; ETA
              </span>
              <span class="ntf-rail-count">${counts.eta}</span>
            </button>
            <button type="button" class="ntf-rail-btn ${activeFilter === 'docs' ? 'active' : ''}" data-filter="docs">
              <span class="ntf-rail-btn-left">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                Chứng từ &amp; chốt sổ
              </span>
              <span class="ntf-rail-count">${counts.docs}</span>
            </button>
            <button type="button" class="ntf-rail-btn ${activeFilter === 'customs' ? 'active' : ''}" data-filter="customs">
              <span class="ntf-rail-btn-left">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                Hải quan
              </span>
              <span class="ntf-rail-count">${counts.customs}</span>
            </button>
          </aside>

          <div class="ntf-stream-panel">
            <div class="ntf-stream-toolbar">
              <div class="ntf-stream-tools-left">
                <div class="ntf-seg" role="group" aria-label="Lọc theo mức độ">
                  <button type="button" class="ntf-seg-btn ${activeSeverity === 'all' ? 'active' : ''}" data-sev="all">Mọi mức độ</button>
                  <button type="button" class="ntf-seg-btn ${activeSeverity === 'danger' ? 'active' : ''}" data-sev="danger">Khẩn cấp</button>
                  <button type="button" class="ntf-seg-btn ${activeSeverity === 'warning' ? 'active' : ''}" data-sev="warning">Cảnh báo</button>
                  <button type="button" class="ntf-seg-btn ${activeSeverity === 'info' ? 'active' : ''}" data-sev="info">Thông tin</button>
                </div>
              </div>
              <div class="ntf-search-wrap">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                <input type="text" id="notifSearchInput" class="ntf-search-input" value="${escapeNotifHtml(searchQuery)}" placeholder="Tìm mã lô, chứng từ, đối tác...">
              </div>
            </div>

            <div class="ntf-list">
              ${filtered.length === 0 ? `
                <div class="ntf-empty">
                  <h3 class="ntf-empty-title">${allNotifs.length === 0 ? 'Không có cảnh báo nào cần xử lý' : 'Không tìm thấy thông báo phù hợp'}</h3>
                  <p class="ntf-empty-desc">
                    ${allNotifs.length === 0
                      ? 'Tất cả lô hàng đang hoạt động đều đã có ngày ETA và đủ hồ sơ chứng từ.'
                      : 'Thử đổi danh mục, mức độ hoặc xóa từ khóa tìm kiếm để xem toàn bộ cảnh báo.'}
                  </p>
                  ${allNotifs.length > 0 ? `<button type="button" class="ntf-btn" id="btn-reset-notif-filter">Đặt lại bộ lọc</button>` : ''}
                </div>
              ` : filtered.map(n => {
                const cleanTitle = String(n.title || '').replace(new RegExp(`^${String(n.shipmentCode || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*`), '');
                return `
                  <article class="ntf-row notif-center-row sev-${escapeNotifHtml(n.severity)} ${n.isRead ? '' : 'is-unread'}" data-notif-id="${escapeNotifHtml(n.id)}" data-shipment-id="${escapeNotifHtml(n.shipmentId)}">
                    <div class="ntf-row-main">
                      <div class="ntf-row-icon sev-${escapeNotifHtml(n.severity)}">${catIcon(n.category)}</div>
                      <div class="ntf-row-body">
                        <div class="ntf-row-head">
                          ${!n.isRead ? `<span class="ntf-unread-dot" title="Chưa đọc"></span>` : ''}
                          <span class="ntf-code">${escapeNotifHtml(n.shipmentCode)}</span>
                          <span class="ntf-row-title">${escapeNotifHtml(cleanTitle || n.title)}</span>
                        </div>
                        <div class="ntf-row-desc">${escapeNotifHtml(n.desc)}</div>
                        <div class="ntf-row-meta">
                          <span class="ntf-sev-tag sev-${escapeNotifHtml(n.severity)}">${escapeNotifHtml(n.severityLabel)}</span>
                          <span>${escapeNotifHtml(catLabel(n.category))}</span>
                          <span>${escapeNotifHtml(n.meta)}</span>
                        </div>
                      </div>
                    </div>
                    <div class="ntf-row-right">
                      ${!n.isRead
                        ? `<button type="button" class="ntf-action-btn btn-mark-one-read" data-mark-id="${escapeNotifHtml(n.id)}">Đã đọc</button>`
                        : `<span class="ntf-seen-label">Đã xem</span>`}
                      <button type="button" class="ntf-action-btn is-open">Mở lô</button>
                    </div>
                  </article>
                `;
              }).join('')}
            </div>

            <div class="ntf-stream-foot">
              <span>Hiển thị ${filtered.length} trên tổng số ${counts.all} cảnh báo</span>
              <span>Bấm vào từng dòng để mở trực tiếp hồ sơ lô hàng</span>
            </div>
          </div>
        </section>
      </div>
    `;

    container.querySelectorAll('#notif-filter-tabs button[data-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeFilter = btn.getAttribute('data-filter') || 'all';
        renderView();
      });
    });

    container.querySelectorAll('[data-sev]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeSeverity = btn.getAttribute('data-sev') || 'all';
        renderView();
      });
    });

    container.querySelectorAll('[data-quick-filter]').forEach(el => {
      el.addEventListener('click', () => {
        activeFilter = el.getAttribute('data-quick-filter') || 'all';
        activeSeverity = 'all';
        renderView();
      });
    });

    container.querySelectorAll('[data-quick-sev]').forEach(el => {
      el.addEventListener('click', () => {
        activeFilter = 'all';
        activeSeverity = el.getAttribute('data-quick-sev') || 'all';
        renderView();
      });
    });

    container.querySelector('#btn-reset-notif-filter')?.addEventListener('click', () => {
      activeFilter = 'all';
      activeSeverity = 'all';
      searchQuery = '';
      renderView();
    });

    const sInp = container.querySelector('#notifSearchInput');
    sInp?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      renderView();
      const refreshedInp = container.querySelector('#notifSearchInput');
      if (refreshedInp) { refreshedInp.focus(); refreshedInp.setSelectionRange(pos, pos); }
    });

    container.querySelector('#btn-refresh-notifs')?.addEventListener('click', () => renderNotificationsPage(container));
    container.querySelector('#btn-mark-all-read')?.addEventListener('click', () => {
      const nextRead = getReadNotifIds();
      allNotifs.forEach(n => nextRead.add(n.id));
      saveReadNotifIds(nextRead);
      toast('Đã đánh dấu tất cả thông báo là đã đọc', 'success');
      renderView();
    });

    container.querySelectorAll('.btn-mark-one-read').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-mark-id');
        if (!id) return;
        const nextRead = getReadNotifIds();
        nextRead.add(id);
        saveReadNotifIds(nextRead);
        renderView();
      });
    });

    container.querySelectorAll('.notif-center-row').forEach(row => {
      row.addEventListener('click', () => {
        const id = row.getAttribute('data-notif-id');
        const shpId = row.getAttribute('data-shipment-id');
        if (id) {
          const nextRead = getReadNotifIds();
          nextRead.add(id);
          saveReadNotifIds(nextRead);
        }
        refreshNotificationBadge(true);
        if (shpId) window.appNavigateTo('shipment-detail', shpId);
        else window.appNavigateTo('shipments');
      });
    });
  };

  renderView();
}

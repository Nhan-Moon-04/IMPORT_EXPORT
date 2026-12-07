// frontend/src/features/system/system.js
import { api, API_BASE, getToken, toast, openModal, closeModal, showConfirm } from '../../core/api.js';
import { auth } from '../../core/auth.js';
import { getMisaPageSize, renderMisaPagination } from '../../core/pagination.js';
import { ASSET_VERSION } from '../../core/vendorLoader.js';

export async function renderProfile(container) {
  const mod = await import(`./systemAccount.js?v=${ASSET_VERSION}`);
  return mod.renderProfile(container);
}

export async function renderChangePassword(container) {
  const mod = await import(`./systemAccount.js?v=${ASSET_VERSION}`);
  return mod.renderChangePassword(container);
}

export async function computeSystemNotifications(...args) {
  const mod = await import(`./systemNotifications.js?v=${ASSET_VERSION}`);
  return mod.computeSystemNotifications(...args);
}

export async function refreshNotificationBadge(...args) {
  const mod = await import(`./systemNotifications.js?v=${ASSET_VERSION}`);
  return mod.refreshNotificationBadge(...args);
}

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
export async function renderSystem(container, subTab = 'settings') {
  if (subTab === 'settings' || subTab === 'system-settings') {
    renderSystemSettingsPage(container);
  } else if (subTab === 'users') {
    const mod = await import(`./systemUsers.js?v=${ASSET_VERSION}`);
    mod.renderUsersPage(container);
  } else if (subTab === 'audit-logs') {
    renderAuditLogsPage(container);
  } else if (subTab === 'backup') {
    const mod = await import(`./systemBackup.js?v=${ASSET_VERSION}`);
    mod.renderBackupPage(container);
  } else if (subTab === 'system-notifications') {
    const mod = await import(`./systemNotifications.js?v=${ASSET_VERSION}`);
    mod.renderNotificationsPage(container);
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

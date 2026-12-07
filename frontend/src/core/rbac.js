/**
 * IMEX N — Frontend Strict RBAC Enforcement (5 Standard Roles)
 * Đồng bộ 1:1 với Backend RbacCatalog & RbacAuthorizationFilter:
 *   1. Admin        — Quản trị viên hệ thống
 *   2. Accountant   — Kế toán
 *   3. ImportExport — Xuất nhập khẩu
 *   4. Staff        — Nhân viên
 *   5. Worker       — Người lao động (Công nhân kho/xưởng)
 */
import { auth } from './auth.js';
import { api } from './api.js';
import { getHiddenNavTabs, getHiddenNavGroups } from './platformConfig.js';

export const ROLE_META = {
  Admin:        { vi: 'Quản trị viên',   en: 'Administrator',   shortVi: 'Admin',          pill: 'is-admin',      order: 0 },
  Accountant:   { vi: 'Kế toán',         en: 'Accountant',      shortVi: 'Kế toán',        pill: 'is-accountant', order: 1 },
  ImportExport: { vi: 'Xuất nhập khẩu',  en: 'Import / Export', shortVi: 'Xuất nhập khẩu', pill: 'is-imex',       order: 2 },
  Staff:        { vi: 'Nhân viên',       en: 'Staff',           shortVi: 'Nhân viên',      pill: 'is-staff',      order: 3 },
  Worker:       { vi: 'Người lao động',  en: 'Worker',          shortVi: 'Người lao động', pill: 'is-worker',     order: 4 },
};

export function getRoleDisplayLabel(roleName, withCode = false) {
  const key = String(roleName || '').trim();
  const m = ROLE_META[key];
  if (!m) return key || 'Nhân viên';
  if (withCode && key !== m.vi) return `${m.vi} (${key})`;
  return m.vi;
}

export function getRolePillClass(roleName) {
  const key = String(roleName || '').trim();
  return ROLE_META[key]?.pill || 'is-other';
}

export function getRoleOrder(roleName) {
  const key = String(roleName || '').trim();
  return ROLE_META[key]?.order ?? 99;
}

export const ROUTE_PERMISSIONS = {
  // Tổng quan tài chính (chặn Worker để bảo vệ số liệu kim ngạch/thuế)
  'dashboard':            { module: 'Reports',   action: 'canView' },

  // Hàng hóa
  'products':             { module: 'Products',  action: 'canView' },
  'hs-codes':             { module: 'Products',  action: 'canView' },
  'product-history':      { module: 'Products',  action: 'canView' },
  'purchase-prices':      { module: 'Pricing',   action: 'canView' },
  'sale-prices':          { module: 'Pricing',   action: 'canView' },
  'pricing-summary':      { module: 'Pricing',   action: 'canView' },

  // Xuất nhập khẩu & Vận chuyển
  'shipments':            { module: 'Shipments', action: 'canView' },
  'shipments-import':     { module: 'Shipments', action: 'canView' },
  'shipments-export':     { module: 'Shipments', action: 'canView' },
  'shipment-detail':      { module: 'Shipments', action: 'canView' },
  'shipment-form':        { module: 'Shipments', action: 'canCreate', editAction: 'canEdit' },
  'orders':               { module: 'Shipments', action: 'canView' },
  'booking':              { module: 'Shipments', action: 'canView' },
  'containers':           { module: 'Shipments', action: 'canView' },
  'tracking':             { module: 'Shipments', action: 'canView' },

  // Chứng từ
  'export-docs':          { module: 'Documents', action: 'canView' },
  'invoices':             { module: 'Documents', action: 'canView' },
  'sales-contracts':      { module: 'Documents', action: 'canView' },
  'packing-lists':        { module: 'Documents', action: 'canView' },
  'bill-of-lading':       { module: 'Documents', action: 'canView' },
  'certificate-of-origin':{ module: 'Documents', action: 'canView' },
  'documents':            { module: 'Documents', action: 'canView' },

  // Hải quan
  'customs-declarations': { module: 'Customs',   action: 'canView' },
  'customs-accounts':     { module: 'Customs',   action: 'canView' },
  'customs-taxes':        { module: 'Customs',   action: 'canView' },

  // Đối tác
  'partners-suppliers':   { module: 'Partners',  action: 'canView' },
  'partners-customers':   { module: 'Partners',  action: 'canView' },
  'company-profile':      { module: 'Partners',  action: 'canView' },
  'forwarders':           { module: 'Partners',  action: 'canView' },

  // Tài chính, Tra cứu & Báo cáo
  'costs':                { module: 'Reports',   action: 'canView' },
  'payments':             { module: 'Reports',   action: 'canView' },
  'cost-allocation':      { module: 'Reports',   action: 'canView' },
  'reports-import':       { module: 'Reports',   action: 'canView' },
  'reports-export':       { module: 'Reports',   action: 'canView' },
  'reports-summary':      { module: 'Reports',   action: 'canView' },
  'excel':                { module: 'Reports',   action: 'canExport' },
  'search':               { module: 'Reports',   action: 'canView' },
  'search-products':      { module: 'Products',  action: 'canView' },
  'search-suppliers':     { module: 'Partners',  action: 'canView' },
  'search-customers':     { module: 'Partners',  action: 'canView' },
  'search-invoices':      { module: 'Documents', action: 'canView' },
  'search-customs':       { module: 'Customs',   action: 'canView' },
  'search-containers':    { module: 'Shipments', action: 'canView' },

  // Hệ thống (chỉ Admin hoặc vai trò được cấp quyền System)
  'users':                { module: 'System',    action: 'canView' },
  'audit-logs':           { module: 'System',    action: 'canView' },
  'backup':               { module: 'System',    action: 'canView' },
  'settings':             { module: 'System',    action: 'canView' },
  'system-settings':      { module: 'System',    action: 'canView' },

  // Trung tâm Quản trị Toàn quyền (CHỈ ADMIN — kiểm tra cả FE + BE + PIN/Secret Key)
  'admin-center':         { adminOnly: true },

  // Tự phục vụ cá nhân (mọi người dùng đã đăng nhập đều truy cập được)
  'profile':              null,
  'user-profile':         null,
  'change-password':      null,
  'system-notifications': null,
};

const FALLBACK_ROLE_PERMS = {
  Admin: null, // full
  Accountant: {
    Shipments: { canView: true,  canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: true,  canExport: true  },
    Documents: { canView: true,  canCreate: true,  canEdit: true,  canDelete: false, canUpload: true,  canDownload: true,  canExport: true  },
    Customs:   { canView: true,  canCreate: false, canEdit: true,  canDelete: false, canUpload: false, canDownload: true,  canExport: true  },
    Products:  { canView: true,  canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: true,  canExport: true  },
    Pricing:   { canView: true,  canCreate: true,  canEdit: true,  canDelete: true,  canUpload: true,  canDownload: true,  canExport: true  },
    Partners:  { canView: true,  canCreate: true,  canEdit: true,  canDelete: false, canUpload: false, canDownload: true,  canExport: true  },
    Reports:   { canView: true,  canCreate: true,  canEdit: true,  canDelete: true,  canUpload: true,  canDownload: true,  canExport: true  },
    System:    { canView: false, canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: false, canExport: false },
  },
  ImportExport: {
    Shipments: { canView: true,  canCreate: true,  canEdit: true,  canDelete: true,  canUpload: true,  canDownload: true,  canExport: true  },
    Documents: { canView: true,  canCreate: true,  canEdit: true,  canDelete: true,  canUpload: true,  canDownload: true,  canExport: true  },
    Customs:   { canView: true,  canCreate: true,  canEdit: true,  canDelete: true,  canUpload: true,  canDownload: true,  canExport: true  },
    Products:  { canView: true,  canCreate: true,  canEdit: true,  canDelete: true,  canUpload: true,  canDownload: true,  canExport: true  },
    Pricing:   { canView: true,  canCreate: true,  canEdit: true,  canDelete: false, canUpload: false, canDownload: true,  canExport: true  },
    Partners:  { canView: true,  canCreate: true,  canEdit: true,  canDelete: false, canUpload: false, canDownload: true,  canExport: true  },
    Reports:   { canView: true,  canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: true,  canExport: true  },
    System:    { canView: false, canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: false, canExport: false },
  },
  Staff: {
    Shipments: { canView: true,  canCreate: true,  canEdit: true,  canDelete: false, canUpload: true,  canDownload: true,  canExport: false },
    Documents: { canView: true,  canCreate: true,  canEdit: true,  canDelete: false, canUpload: true,  canDownload: true,  canExport: false },
    Customs:   { canView: true,  canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: true,  canExport: false },
    Products:  { canView: true,  canCreate: true,  canEdit: true,  canDelete: false, canUpload: false, canDownload: true,  canExport: false },
    Pricing:   { canView: false, canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: false, canExport: false },
    Partners:  { canView: true,  canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: true,  canExport: false },
    Reports:   { canView: true,  canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: true,  canExport: false },
    System:    { canView: false, canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: false, canExport: false },
  },
  Worker: {
    Shipments: { canView: true,  canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: false, canExport: false },
    Documents: { canView: true,  canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: false, canExport: false },
    Customs:   { canView: false, canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: false, canExport: false },
    Products:  { canView: true,  canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: false, canExport: false },
    Pricing:   { canView: false, canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: false, canExport: false },
    Partners:  { canView: false, canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: false, canExport: false },
    Reports:   { canView: false, canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: false, canExport: false },
    System:    { canView: false, canCreate: false, canEdit: false, canDelete: false, canUpload: false, canDownload: false, canExport: false },
  },
};

export function isAdminUser() {
  const user = auth.getUser();
  return String(user?.roleName || '').toLowerCase() === 'admin';
}

export function can(moduleName, action = 'canView') {
  const user = auth.getUser();
  if (!user) return false;
  if (isAdminUser()) return true;

  const modLower = String(moduleName || '').toLowerCase();
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  let entry = perms.find(p => String(p.module || '').toLowerCase() === modLower);

  if (!entry) {
    const fb = FALLBACK_ROLE_PERMS[user.roleName];
    if (fb) entry = fb[moduleName];
  }
  if (!entry) return false;
  if (!entry.canView) return false;
  if (action === 'canView') return true;
  return Boolean(entry[action]);
}

export function canAccessTab(tab, param = null) {
  const user = auth.getUser();
  if (!user) return false;
  const key = String(tab || '').toLowerCase();
  const rule = (key in ROUTE_PERMISSIONS) ? ROUTE_PERMISSIONS[key] : undefined;

  if (rule?.adminOnly) {
    return isAdminUser();
  }
  if (isAdminUser()) return true;

  if (!(key in ROUTE_PERMISSIONS)) return true;
  if (!rule) return true;

  // Ẩn các trang đã bị Quản trị viên tắt hiển thị đối với người dùng thường
  const adminHidden = getHiddenNavTabs().map(x => String(x).toLowerCase());
  if (adminHidden.includes(key)) return false;

  // Worker ở phân hệ Chứng từ chỉ xem Packing List / Phiếu đóng gói phục vụ kho xưởng (chặn Invoice & Hợp đồng tài chính)
  if (String(user.roleName || '') === 'Worker' && (key === 'invoices' || key === 'sales-contracts' || key === 'export-docs' || key === 'orders')) {
    return false;
  }

  const act = (param && rule.editAction) ? rule.editAction : (rule.action || 'canView');
  return can(rule.module, act);
}

export function getDefaultLandingTab() {
  const candidates = ['dashboard', 'products', 'shipments-import', 'packing-lists', 'profile'];
  for (const tab of candidates) {
    if (canAccessTab(tab)) return tab;
  }
  return 'profile';
}

export async function syncMyPermissions() {
  if (!auth.isAuthenticated()) return null;
  try {
    const res = await api.get('/api/auth/me');
    if (res?.success && res?.data) {
      const json = JSON.stringify(res.data);
      if (sessionStorage.getItem('xnk_token')) {
        sessionStorage.setItem('xnk_user', json);
      } else {
        localStorage.setItem('xnk_user', json);
      }
      applyChromeRbac();
      return res.data;
    }
  } catch {
    // Ignore transient errors
  }
  return auth.getUser();
}

export function applyChromeRbac() {
  const adminFlag = isAdminUser();

  // 0. Ẩn toàn bộ thành phần chỉ dành riêng cho Super Admin đối với tài khoản khác
  document.querySelectorAll('[data-admin-only="true"]').forEach(el => {
    el.style.display = adminFlag ? '' : 'none';
  });

  // 1. Ẩn các mục Sidebar không thuộc phạm vi phân quyền
  document.querySelectorAll('.amis-sidebar .nav-item[data-tab]').forEach(item => {
    const tab = item.getAttribute('data-tab');
    const allowed = canAccessTab(tab);
    item.style.display = allowed ? '' : 'none';
  });

  // Ẩn các nhóm Sidebar rỗng hoặc bị Admin ẩn với tài khoản thường
  const hiddenGroups = new Set(getHiddenNavGroups().map(x => String(x).toLowerCase()));
  document.querySelectorAll('.amis-sidebar .nav-group').forEach(group => {
    if (group.getAttribute('data-admin-only') === 'true' && !adminFlag) {
      group.style.display = 'none';
      return;
    }
    const gid = (group.getAttribute('data-group') || '').toLowerCase();
    if (!adminFlag && hiddenGroups.has(gid)) {
      group.style.display = 'none';
      return;
    }
    const visibleItems = Array.from(group.querySelectorAll('.nav-item[data-tab]'))
      .filter(el => el.style.display !== 'none');
    group.style.display = visibleItems.length > 0 ? '' : 'none';
  });

  // 2. Ẩn mục quản trị trong dropdown User Profile nếu không có quyền System
  const hasSystem = can('System', 'canView');
  ['menu-user-settings', 'menu-user-permissions', 'menu-user-audit', 'menu-user-backup'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = hasSystem ? '' : 'none';
  });

  // 3. Ẩn nút "Tạo mới" trên Topbar nếu vai trò chỉ đọc (VD: Người lao động)
  const canCreateAny =
    can('Shipments', 'canCreate') ||
    can('Products', 'canCreate') ||
    can('Documents', 'canCreate') ||
    can('Partners', 'canCreate');
  const quickBtn = document.getElementById('btn-quick-create');
  if (quickBtn) quickBtn.style.display = canCreateAny ? '' : 'none';

  document.querySelectorAll('#quick-create-menu [data-quick-action]').forEach(btn => {
    const act = btn.getAttribute('data-quick-action') || '';
    let ok = true;
    if (act.includes('shipment')) ok = can('Shipments', 'canCreate');
    else if (act.includes('product')) ok = can('Products', 'canCreate');
    else if (act.includes('supplier') || act.includes('customer')) ok = can('Partners', 'canCreate');
    btn.style.display = ok ? '' : 'none';
  });
}

let actionGuardObserver = null;

export function enforceViewActionGuards(rootEl, tab) {
  if (actionGuardObserver) {
    actionGuardObserver.disconnect();
    actionGuardObserver = null;
  }
  if (!rootEl || isAdminUser()) return;

  const rule = ROUTE_PERMISSIONS[String(tab || '').toLowerCase()];
  if (!rule || !rule.module) return;

  const mod = rule.module;
  const allowCreate = can(mod, 'canCreate');
  const allowEdit   = can(mod, 'canEdit');
  const allowDelete = can(mod, 'canDelete');
  const allowExport = can(mod, 'canExport');
  const allowUpload = can(mod, 'canUpload');

  if (allowCreate && allowEdit && allowDelete && allowExport && allowUpload) return;

  const scan = () => {
    rootEl.querySelectorAll('button, a.uwx-btn').forEach(btn => {
      if (btn.closest('#pdpPolicyOverlay')) return;
      const id = (btn.id || '').toLowerCase();
      const act = (btn.getAttribute('data-act') || '').toLowerCase();
      const txt = (btn.textContent || '').trim().toLowerCase();
      const title = (btn.getAttribute('title') || '').toLowerCase();

      const isDelete = !allowDelete && (
        act === 'delete' || act === 'del' ||
        id.includes('del') || btn.classList.contains('uwx-btn-danger') || btn.classList.contains('is-danger') ||
        btn.hasAttribute('data-del') || title.startsWith('xóa') || txt === 'xóa'
      );
      const isCreate = !allowCreate && (
        id.includes('add') || id.includes('create') || id.includes('new') ||
        txt.startsWith('thêm mới') || txt.startsWith('tạo lô') || txt.startsWith('tạo mới') || txt.startsWith('thêm ')
      );
      const isEdit = !allowEdit && (
        act === 'edit' || act === 'update' ||
        btn.hasAttribute('data-edit') || btn.hasAttribute('data-upd-buy') || btn.hasAttribute('data-upd-sell') ||
        title.includes('chỉnh sửa') || title.includes('điều chỉnh') || title.includes('sửa')
      );
      const isExport = !allowExport && (
        id.includes('export') || txt.includes('xuất excel')
      );
      const isUpload = !allowUpload && (
        id.includes('upload') || txt.includes('tải lên') || txt.includes('nhập excel')
      );

      if (isDelete || isCreate || isEdit || isExport || isUpload) {
        btn.style.display = 'none';
        btn.disabled = true;
      }
    });
  };

  scan();
  actionGuardObserver = new MutationObserver(() => scan());
  actionGuardObserver.observe(rootEl, { childList: true, subtree: true });
}

export function renderAccessDenied(container, tab) {
  const user = auth.getUser();
  const roleLabel = getRoleDisplayLabel(user?.roleName, true);
  const rule = ROUTE_PERMISSIONS[String(tab || '').toLowerCase()];
  const mod = rule?.module || 'System';

  container.innerHTML = `
    <div class="uwx-workspace" style="align-items:center; justify-content:center; padding:48px 20px;">
      <div style="max-width:480px; width:100%; background:var(--bg-surface); border:1px solid var(--border-color); border-radius:14px; padding:28px 26px; text-align:center; box-shadow:var(--shadow-sm);">
        <div style="width:52px; height:52px; margin:0 auto 14px; border-radius:14px; background:rgba(190,18,60,0.1); color:var(--amis-red); display:flex; align-items:center; justify-content:center;">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
        </div>
        <h3 style="margin:0 0 6px; font-size:17px; font-weight:700; color:var(--text-main);">Không có quyền truy cập (HTTP 403)</h3>
        <p style="margin:0 0 14px; font-size:13px; color:var(--text-secondary); line-height:1.55;">
          Vai trò hiện tại của bạn là <strong>${roleLabel}</strong> — không được cấp quyền truy cập phân hệ <code>${mod}</code>.
          Vui lòng liên hệ Quản trị viên (Admin) nếu cần mở rộng quyền công việc.
        </p>
        <button type="button" id="rbacBackHomeBtn" class="uwx-btn uwx-btn-primary">
          Quay về trang được phép truy cập
        </button>
      </div>
    </div>
  `;

  document.getElementById('rbacBackHomeBtn')?.addEventListener('click', () => {
    window.appNavigateTo?.(getDefaultLandingTab(), true);
  });
}

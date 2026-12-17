// frontend/src/app.js
import { auth } from './core/auth.js';
import { api, toast, openModal, closeModal, showConfirm, beginRouteRequests } from './core/api.js';
import { initLoginLegalBindings, openLegalPolicyModal, PDP_POLICY_VERSION } from './core/legalPolicy.js';
import { initI18n, toggleLang, applyI18nToTree } from './core/i18n.js';
import {
  ASSET_VERSION,
  ensureRouteAssets,
  ensureStyles,
  scheduleIdleVendorPrefetch
} from './core/vendorLoader.js';
import {
  can,
  canAccessTab,
  isAdminUser,
  getDefaultLandingTab,
  applyChromeRbac,
  syncMyPermissions,
  enforceViewActionGuards,
  renderAccessDenied,
  getRoleDisplayLabel
} from './core/rbac.js';
import {
  loadAndApplyPlatformConfig,
  loadAndRenderAnnouncements,
  getTabMaintenanceInfo,
  getPlatformAppName,
  getPlatformBrowserTitle,
  applyPlatformConfig,
  getCachedPlatformConfig
} from './core/platformConfig.js';

// Dynamic ES-module cache with unified cache-busting so /login and initial routes never load unused features
const _modCache = new Map();
function loadModule(relPath) {
  if (!_modCache.has(relPath)) {
    const verPath = `${relPath}?v=${ASSET_VERSION}`;
    const p = import(verPath).catch((err) => {
      _modCache.delete(relPath);
      throw err;
    });
    _modCache.set(relPath, p);
  }
  return _modCache.get(relPath);
}

// Lightweight admin-elevation clear without statically importing adminCenter.js
function clearAdminElevationSession() {
  try {
    sessionStorage.removeItem('xnk_admin_elev_token');
    sessionStorage.removeItem('xnk_admin_elev_exp');
  } catch {}
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xnk:clear-admin-elevation'));
  }
}

// Route-level cleanup registry (clears listeners, timers & ECharts canvases automatically on route leave)
const _routeCleanups = [];
let _navSeq = 0;

export function registerRouteCleanup(fn) {
  if (typeof fn === 'function') _routeCleanups.push(fn);
}
if (typeof window !== 'undefined') {
  window.registerRouteCleanup = registerRouteCleanup;
}

function runRouteCleanups() {
  while (_routeCleanups.length > 0) {
    const fn = _routeCleanups.pop();
    try { fn(); } catch {}
  }
  const mainContent = document.getElementById('main-content');
  if (mainContent && window.echarts?.getInstanceByDom) {
    mainContent.querySelectorAll('[_echarts_instance_]').forEach((el) => {
      try {
        const inst = window.echarts.getInstanceByDom(el);
        if (inst && !inst.isDisposed?.()) inst.dispose();
      } catch {}
    });
  }
}

// Lazy background chrome sync (notification badge & status dots) — never competes with primary route paint
let _bgSyncTimer = null;
let _lastBgNotifSync = 0;

if (typeof window !== 'undefined' && !window.__xnkBgSyncMutListener) {
  window.__xnkBgSyncMutListener = true;
  window.addEventListener('xnk:data-mutated', () => { _lastBgNotifSync = 0; });
}

function scheduleBackgroundChromeSync(force = false) {
  if (!auth.isAuthenticated()) return;
  if (_bgSyncTimer) {
    clearTimeout(_bgSyncTimer);
    _bgSyncTimer = null;
  }
  const run = async () => {
    _bgSyncTimer = null;
    if (!auth.isAuthenticated()) return;
    const now = Date.now();
    if (!force && now - _lastBgNotifSync < 120000) return;
    _lastBgNotifSync = now;
    try {
      await refreshShipmentStatusDots(force);
      const sysMod = await loadModule('./features/system/systemNotifications.js');
      await sysMod.refreshNotificationBadge?.(force);
    } catch {}
  };
  _bgSyncTimer = setTimeout(() => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(() => { run(); }, { timeout: 2500 });
    } else {
      run();
    }
  }, force ? 1200 : 1800);
}

let currentTab = 'dashboard';
let currentParam = null;

// Route Titles Map
const ROUTE_TITLES = {
  'dashboard': 'Tổng Quan Hệ Thống (Dashboard)',
  'products': 'Danh Mục Sản Phẩm Sợi',
  'purchase-prices': 'Bảng Giá Mua Vào Sợi Nguyên Liệu',
  'sale-prices': 'Bảng Giá Bán Ra & Ánh Xạ Xuất Khẩu',
  'pricing-summary': 'Tổng Hợp Giá Mua Vào & Bán Ra (NCC / KH)',
  'product-history': 'Lịch Sử Nhập / Xuất Hàng Hóa',
  'hs-codes': 'Biểu Thuế & HS Code',
  'shipments-import': 'Lô Hàng Nhập Khẩu Sợi',
  'shipments-export': 'Lô Hàng Xuất Khẩu Sợi',
  'shipments': 'Tất Cả Lô Hàng & Vận Đơn',
  'shipment-detail': 'Chứng Từ Lô Hàng Xuất Nhập Khẩu',
  'shipment-form': 'Thêm / Sửa Lô Hàng',
  'export-docs': 'Bộ Chứng Từ Xuất Khẩu Liên Kết (Web Studio)',
  'orders': 'Đơn Mua / Bán Sợi (PO / SO)',
  'invoices': 'Hóa Đơn Thương Mại (Commercial Invoices)',
  'sales-contracts': 'Hợp Đồng Bán Hàng (Sales Contracts)',
  'packing-lists': 'Phiếu Đóng Gói (Packing Lists)',
  'bill-of-lading': 'Vận Đơn Đường Biển (Bill of Lading - B/L)',
  'certificate-of-origin': 'Chứng Nhận Xuất Xứ (C/O)',
  'documents': 'Kho Chứng Từ Bổ Trợ (Bảo Hiểm, Tàu & Giám Định)',
  'booking': 'Booking Vận Tải Biển',
  'containers': 'Quản Lý Container & Số Chì (Seal)',
  'tracking': 'Theo Dõi Hải Trình Tàu / ETD / ETA',
  'customs-accounts': 'Tài Khoản Hải Quan & Token Điện Tử',
  'customs-declarations': 'Tờ Khai Hải Quan Điện Tử (VNACCS/VCIS)',
  'customs-taxes': 'Thuế Hải Quan & C/O Form E',
  'partners-suppliers': 'Danh Bạ Nhà Cung Cấp',
  'partners-customers': 'Danh Bạ Khách Hàng',
  'company-profile': 'Thông Tin Công Ty Của Tôi (Bên A)',
  'forwarders': 'Hãng Tàu & Đại Lý Forwarder',
  'costs': 'Giá Trị Lô Hàng Nhập Khẩu',
  'payments': 'Thanh Toán & Dòng Tiền Nhà Cung Cấp',
  'cost-allocation': 'Phân Bổ Giá Vốn Thuần Hàng Hóa',
  'reports-import': 'Báo Cáo Nhập Khẩu',
  'reports-export': 'Báo Cáo Xuất Khẩu',
  'reports-summary': 'Tổng Hợp Lô Nhập/Xuất & Giá Trị Theo Đối Tác',
  'excel': 'Xuất / Nhập File Excel (SheetJS)',
  'system-notifications': 'Thông Báo Tự Động',
  'users': 'Người Dùng & Phân Quyền',
  'audit-logs': 'Nhật Ký Hệ Thống (Audit Log)',
  'backup': 'Sao Lưu Dữ Liệu PostgreSQL',
  'settings': 'Cấu Hình Hệ Thống',
  'system-settings': 'Cấu Hình Hệ Thống',
  'profile': 'Hồ Sơ Cá Nhân & Tài Khoản',
  'user-profile': 'Hồ Sơ Cá Nhân & Tài Khoản',
  'change-password': 'Đổi Mật Khẩu & Bảo Mật',
  'search': 'Tra Cứu Tổng Hợp Toàn Hệ Thống',
  'search-products': 'Tra Cứu Sản Phẩm',
  'search-suppliers': 'Tra Cứu Nhà Cung Cấp',
  'search-customers': 'Tra Cứu Khách Hàng',
  'search-invoices': 'Tra Cứu Invoice & Hợp Đồng',
  'search-customs': 'Tra Cứu Tờ Khai Hải Quan',
  'search-containers': 'Tra Cứu Container & Seal',
  'admin-center': 'Trung Tâm Quản Trị Admin Toàn Quyền'
};

const ADMIN_SUB_TITLES = {
  overview: 'Tổng Quan & Báo Cáo Doanh Thu Admin',
  users: 'Quản Trị Người Dùng (Khóa / Ẩn / Đá Phiên)',
  security: 'Tường Lửa Ban IP & Nhật Ký Toàn Hệ Thống',
  branding: 'Thương Hiệu, Hình Nền Login & Màu Navbar',
  navigation: 'Quản Lý Trang & Thứ Tự Danh Mục Menu',
  announcements: 'Đẩy Thông Báo Hệ Thống (Push Broadcast)',
  backup: 'Lịch Sao Lưu Tự Động & Chính Sách Mã PIN'
};

// Command Palette Catalog (Ctrl + K)
const CMDK_COMMANDS = [
  { id: 'act-new-imp', section: 'Thao tác nhanh', title: 'Tạo lô hàng Nhập khẩu mới', sub: 'Khởi tạo hồ sơ lô nhập khẩu sợi quốc tế', badge: 'Tạo mới', action: () => { sessionStorage.removeItem('xnk_shipment_clone'); sessionStorage.setItem('xnk_shipment_draft', JSON.stringify({ shipmentId: null, type: 'Import', lockedType: 'Import', currency: 'USD', formItems: [] })); navigateTo('shipment-form', true); } },
  { id: 'act-new-exp', section: 'Thao tác nhanh', title: 'Tạo lô hàng Xuất khẩu mới', sub: 'Khởi tạo hồ sơ lô xuất khẩu sợi', badge: 'Tạo mới', action: () => { sessionStorage.removeItem('xnk_shipment_clone'); sessionStorage.setItem('xnk_shipment_draft', JSON.stringify({ shipmentId: null, type: 'Export', lockedType: 'Export', currency: 'USD', formItems: [] })); navigateTo('shipment-form', true); } },
  { id: 'act-theme', section: 'Thao tác nhanh', title: 'Chuyển đổi giao diện Sáng / Tối', sub: 'Đổi chế độ hiển thị Light / Dark Mode', badge: 'Giao diện', action: () => document.getElementById('btn-theme-toggle')?.click() },
  { id: 'nav-dashboard', section: 'Điều hướng phân hệ', title: 'Dashboard điều hành XNK', sub: 'Kim ngạch, biểu đồ ECharts, tiến độ & cảnh báo ETA', badge: 'Tổng quan', tab: 'dashboard' },
  { id: 'nav-shp-imp', section: 'Điều hướng phân hệ', title: 'Lô hàng Nhập khẩu', sub: 'Danh sách lô nhập khẩu, lọc ngày & xuất Excel', badge: 'XNK', tab: 'shipments-import' },
  { id: 'nav-shp-exp', section: 'Điều hướng phân hệ', title: 'Lô hàng Xuất khẩu', sub: 'Danh sách lô xuất khẩu & chứng từ', badge: 'XNK', tab: 'shipments-export' },
  { id: 'nav-shp-all', section: 'Điều hướng phân hệ', title: 'Tất cả lô hàng & Vận đơn', sub: 'Toàn bộ hồ sơ lô hàng XNK', badge: 'XNK', tab: 'shipments' },
  { id: 'nav-products', section: 'Điều hướng phân hệ', title: 'Danh mục Sản phẩm sợi', sub: 'Quản lý mã sợi, Denier, Filament, Luster', badge: 'Hàng hóa', tab: 'products' },
  { id: 'nav-pricing-sum', section: 'Điều hướng phân hệ', title: 'Tổng hợp Giá Mua / Bán', sub: 'Ma trận giá NCC, Khách hàng & biên lợi nhuận', badge: 'Hàng hóa', tab: 'pricing-summary' },
  { id: 'nav-buy-price', section: 'Điều hướng phân hệ', title: 'Bảng Giá Mua Vào', sub: 'Lịch sử biến động giá mua sợi nguyên liệu', badge: 'Hàng hóa', tab: 'purchase-prices' },
  { id: 'nav-sale-price', section: 'Điều hướng phân hệ', title: 'Bảng Giá Bán Ra', sub: 'Quản lý giá xuất bán USD / VND', badge: 'Hàng hóa', tab: 'sale-prices' },
  { id: 'nav-hs', section: 'Điều hướng phân hệ', title: 'HS Code & Biểu thuế', sub: 'Thuế NK, Ưu đãi C/O Form E/D/AK & VAT', badge: 'Hàng hóa', tab: 'hs-codes' },
  { id: 'nav-invoices', section: 'Điều hướng phân hệ', title: 'Commercial Invoice', sub: 'Hóa đơn thương mại quốc tế', badge: 'Chứng từ', tab: 'invoices' },
  { id: 'nav-contracts', section: 'Điều hướng phân hệ', title: 'Sales Contract', sub: 'Hợp đồng mua bán ngoại thương', badge: 'Chứng từ', tab: 'sales-contracts' },
  { id: 'nav-pl', section: 'Điều hướng phân hệ', title: 'Packing List', sub: 'Phiếu đóng gói kiện, NW / GW', badge: 'Chứng từ', tab: 'packing-lists' },
  { id: 'nav-bl', section: 'Điều hướng phân hệ', title: 'Vận đơn đường biển (B/L)', sub: 'Bill of Lading, tàu, cảng xếp dỡ & in vận đơn', badge: 'Chứng từ', tab: 'bill-of-lading' },
  { id: 'nav-co', section: 'Điều hướng phân hệ', title: 'Chứng nhận xuất xứ (C/O)', sub: 'Quản lý hồ sơ C/O ưu đãi thuế quan', badge: 'Chứng từ', tab: 'certificate-of-origin' },
  { id: 'nav-docs', section: 'Điều hướng phân hệ', title: 'Kho chứng từ bổ trợ (Bảo hiểm & Tàu)', sub: 'Lưu trữ Bảo hiểm hàng hóa, Booking/A-N/D-O, SGS, GRS & Thuế', badge: 'Chứng từ', tab: 'documents' },
  { id: 'nav-customs', section: 'Điều hướng phân hệ', title: 'Tờ khai Hải quan VNACCS', sub: 'Phân luồng Xanh / Vàng / Đỏ & thông quan', badge: 'Hải quan', tab: 'customs-declarations' },
  { id: 'nav-taxes', section: 'Điều hướng phân hệ', title: 'Thuế Hải quan', sub: 'Theo dõi nghĩa vụ thuế nhập xuất & VAT', badge: 'Hải quan', tab: 'customs-taxes' },
  { id: 'nav-company', section: 'Điều hướng phân hệ', title: 'Thông tin Công ty (Bên A / Seller)', sub: 'Quản lý MST, địa chỉ, STK ngân hàng thụ hưởng & đại diện ký HĐ', badge: 'Đối tác', tab: 'company-profile' },
  { id: 'nav-suppliers', section: 'Điều hướng phân hệ', title: 'Danh bạ Nhà cung cấp', sub: 'Đối tác cung ứng sợi trong & ngoài nước', badge: 'Đối tác', tab: 'partners-suppliers' },
  { id: 'nav-customers', section: 'Điều hướng phân hệ', title: 'Danh bạ Khách hàng', sub: 'Đối tác mua hàng & lịch sử giao dịch', badge: 'Đối tác', tab: 'partners-customers' },
  { id: 'nav-reports', section: 'Điều hướng phân hệ', title: 'Báo cáo Tổng hợp Nhập / Xuất', sub: 'Phân tích kim ngạch theo đối tác, mặt hàng & kỳ', badge: 'Báo cáo', tab: 'reports-summary' },
  { id: 'nav-search', section: 'Điều hướng phân hệ', title: 'Tra cứu Kế toán đa chiều', sub: 'Tìm theo Invoice, Tờ khai, KG, trị giá, NCC', badge: 'Tra cứu', tab: 'search' },
  { id: 'nav-users', section: 'Điều hướng phân hệ', title: 'Người dùng & Phân quyền', sub: 'Quản lý tài khoản & ma trận quyền hạn 8 phân hệ', badge: 'Hệ thống', tab: 'users' },
  { id: 'nav-audit', section: 'Điều hướng phân hệ', title: 'Nhật ký thao tác (Audit Log)', sub: 'Lịch sử thay đổi dữ liệu chi tiết JSON Diff', badge: 'Hệ thống', tab: 'audit-logs' },
  { id: 'nav-backup', section: 'Điều hướng phân hệ', title: 'Sao lưu & Khôi phục PostgreSQL', sub: 'Quản lý bản sao lưu cơ sở dữ liệu an toàn', badge: 'Hệ thống', tab: 'backup' },
  { id: 'nav-admin-overview', section: 'Quản trị Admin (PIN)', title: 'Trung tâm Quản trị Admin Toàn quyền', sub: 'Báo cáo doanh thu, User, Ban IP, Theme Navbar & Lịch Backup', badge: 'Admin', tab: 'admin-center', param: 'overview' },
  { id: 'nav-admin-branding', section: 'Quản trị Admin (PIN)', title: 'Đổi Logo, Nền Login & Theme Navbar', sub: 'Tùy biến màu thanh điều hướng sáng/tối, tên công ty & tiêu đề', badge: 'Admin', tab: 'admin-center', param: 'branding' },
  { id: 'nav-admin-security', section: 'Quản trị Admin (PIN)', title: 'Ban IP & Bảo mật Mã PIN Admin', sub: 'Chặn IP vi phạm, xem log hoạt động & đổi mã PIN quản trị', badge: 'Admin', tab: 'admin-center', param: 'security' }
];

// Application Bootstrap
document.addEventListener('DOMContentLoaded', async () => {
  initGlobalEvents();
  initCommandPalette();
  initI18n();
  await loadAndApplyPlatformConfig();

  // Resolve initial route from URL
  const initial = parseCurrentUrl();

  if (!auth.isAuthenticated()) {
    showLoginScreen({ openForm: false, preserveReturnUrl: true });
  } else {
    await syncMyPermissions();
    showAppLayout();
    updateUserUI();
    applyChromeRbac();
    loadAndRenderAnnouncements();
    const defaultTab = getDefaultLandingTab();
    const destInitial = (initial.tab === 'login' || !canAccessTab(initial.tab, initial.param))
      ? defaultTab
      : initial.tab;
    if (initial.tab === 'login') {
      navigateTo(defaultTab, true);
    } else if (!canAccessTab(initial.tab, initial.param)) {
      navigateTo(defaultTab, true);
    } else {
      navigateTo(initial.tab, false, initial.param);
    }
    if (destInitial !== 'dashboard') {
      scheduleBackgroundChromeSync(true);
    }
    scheduleIdleVendorPrefetch();
  }
});

function setLoginFormOpen(open) {
  const pane = document.querySelector('.login-auth-pane');
  const container = document.querySelector('#login-screen .login-container');
  if (pane) pane.classList.toggle('is-form-open', Boolean(open));
  if (container) container.classList.toggle('is-open', Boolean(open));
  if (open) {
    setTimeout(() => document.getElementById('login-username-new')?.focus(), 140);
  }
}

function showLoginScreen({ openForm = false, preserveReturnUrl = false } = {}) {
  try { closeModal(); } catch {}
  document.getElementById('xnkConfirmOverlay')?.classList.remove('active');

  if (preserveReturnUrl) {
    const curPath = window.location.pathname;
    const curFull = curPath + window.location.search;
    if (curPath && curPath !== '/' && curPath.toLowerCase() !== '/login') {
      sessionStorage.setItem('xnk_post_login_path', curFull);
    }
  }

  if (window.location.pathname.toLowerCase() !== '/login' || window.location.search) {
    history.replaceState({ tab: 'login' }, '', '/login');
  }
  document.title = `Đăng nhập — ${getPlatformAppName()}`;

  const appEl = document.getElementById('app-layout');
  const loginEl = document.getElementById('login-screen');
  if (appEl) appEl.style.display = 'none';
  if (loginEl) loginEl.style.display = 'flex';
  setLoginFormOpen(openForm);
}

function showAppLayout() {
  const loginEl = document.getElementById('login-screen');
  const appEl = document.getElementById('app-layout');
  if (loginEl) loginEl.style.display = 'none';
  if (appEl) appEl.style.display = 'flex';
}

function parseUrlString(fullUrl) {
  let pathname = '/';
  let search = '';
  try {
    const u = new URL(fullUrl, window.location.origin);
    pathname = u.pathname;
    search = u.search;
  } catch {
    pathname = window.location.pathname;
    search = window.location.search;
  }
  const path = pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  const searchParams = new URLSearchParams(search);
  const idFromQuery = searchParams.get('id');

  const parts = path.split('/');
  if (parts.length >= 2 && (parts[0] === 'shipments' || parts[0] === 'shipment-detail' || parts[0] === 'shipment-form' || parts[0] === 'admin-center')) {
    return { tab: parts[0], param: parts[1] };
  }

  const baseTab = parts[0] || 'dashboard';
  return { tab: baseTab, param: idFromQuery };
}

function parseCurrentUrl() {
  return parseUrlString(window.location.pathname + window.location.search);
}

function initGlobalEvents() {
  // Collapsible Accordion Sidebar Groups
  document.querySelectorAll('.nav-group-header').forEach(header => {
    header.addEventListener('click', () => {
      const group = header.closest('.nav-group');
      if (group) group.classList.toggle('open');
    });
  });

  // Nav Items click handler + auto tooltip for collapsed rail
  document.querySelectorAll('.nav-item').forEach(item => {
    const label = item.querySelector('.nav-text')?.textContent?.trim();
    if (label && !item.getAttribute('title')) {
      item.setAttribute('title', label);
    }
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const tab = item.getAttribute('data-tab');
      const sub = item.getAttribute('data-sub') || null;
      document.querySelector('.amis-sidebar')?.classList.remove('mobile-open');
      document.getElementById('sidebar-mobile-backdrop')?.classList.remove('show');
      if (tab) navigateTo(tab, true, sub);
    });
  });

  // Browser Back / Forward handler (with strict auth guard)
  window.addEventListener('popstate', () => {
    if (!auth.isAuthenticated()) {
      showLoginScreen({ openForm: false, preserveReturnUrl: false });
      return;
    }
    const route = parseCurrentUrl();
    if (route.tab === 'login') {
      navigateTo('dashboard', true);
      return;
    }
    navigateTo(route.tab, false, route.param);
  });

  // Global Session Expiration & Logout Listeners
  let _handlingSessionExpired = false;
  const handleSessionExpired = () => {
    if (_handlingSessionExpired) return;
    const loginVisible = document.getElementById('login-screen')?.style.display === 'flex';
    if (loginVisible) {
      if (window.location.pathname.toLowerCase() !== '/login') {
        history.replaceState({ tab: 'login' }, '', '/login');
      }
      return;
    }
    _handlingSessionExpired = true;
    clearAdminElevationSession();
    auth.clearSession();
    showLoginScreen({ openForm: true, preserveReturnUrl: true });
    toast('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 'warning', 'Hết phiên làm việc');
    setTimeout(() => { _handlingSessionExpired = false; }, 1800);
  };

  window.addEventListener('xnk:session-expired', handleSessionExpired);
  window.addEventListener('xnk:logged-out', () => {
    clearAdminElevationSession();
    showLoginScreen({ openForm: false, preserveReturnUrl: false });
  });

  // Check token expiration whenever user returns to the tab or periodically while idle
  const checkIdleSession = () => {
    const appVisible = document.getElementById('app-layout')?.style.display === 'flex';
    if (appVisible && !auth.isAuthenticated()) {
      handleSessionExpired();
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkIdleSession();
  });
  window.addEventListener('focus', checkIdleSession);
  setInterval(checkIdleSession, 60000);

  // Login Screen On-Demand Form Toggle (Top-right "Đăng nhập" button + Close + Backdrop + Keyboard)
  document.getElementById('btn-open-login-modal')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setLoginFormOpen(true);
  });
  document.getElementById('btn-close-login-card')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setLoginFormOpen(false);
  });
  document.querySelector('.login-auth-pane')?.addEventListener('click', (e) => {
    if (
      !e.target.closest('.login-container') &&
      !e.target.closest('#btn-open-login-modal') &&
      !e.target.closest('#btn-login-lang-toggle') &&
      !e.target.closest('#btn-login-theme-toggle')
    ) {
      setLoginFormOpen(false);
    }
  });
  document.addEventListener('keydown', (e) => {
    const loginEl = document.getElementById('login-screen');
    if (!loginEl || loginEl.style.display !== 'flex') return;
    if (document.getElementById('pdpPolicyOverlay')?.classList.contains('is-open')) return;
    const isOpen = document.querySelector('#login-screen .login-container')?.classList.contains('is-open');
    if (e.key === 'Escape' && isOpen) {
      setLoginFormOpen(false);
    } else if (e.key === 'Enter' && !isOpen) {
      e.preventDefault();
      setLoginFormOpen(true);
    }
  });

  initLoginLegalBindings();

  // Sidebar toggle (supports desktop mini-rail persistence & tablet/mobile overlay drawer <= 1120px)
  const SIDEBAR_DRAWER_BP = 1120;
  const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
  const btnFooterCollapse = document.getElementById('btn-sidebar-collapse-footer');
  const sidebarBackdrop = document.getElementById('sidebar-mobile-backdrop');
  const sidebar = document.querySelector('.amis-sidebar');

  const closeMobileSidebar = () => {
    sidebar?.classList.remove('mobile-open');
    sidebarBackdrop?.classList.remove('show');
  };

  const toggleSidebarHandler = () => {
    if (!sidebar) return;
    if (window.innerWidth <= SIDEBAR_DRAWER_BP) {
      const opening = !sidebar.classList.contains('mobile-open');
      sidebar.classList.toggle('mobile-open', opening);
      sidebarBackdrop?.classList.toggle('show', opening);
    } else {
      const isCollapsed = sidebar.classList.toggle('collapsed');
      localStorage.setItem('xnk_sidebar_collapsed', isCollapsed ? '1' : '0');
      setTimeout(() => resizeActiveCharts(), 240);
    }
  };

  const resizeActiveCharts = () => {
    if (!window.echarts?.getInstanceByDom) return;
    document.querySelectorAll('[_echarts_instance_]').forEach((el) => {
      try { window.echarts.getInstanceByDom(el)?.resize(); } catch {}
    });
  };

  if (sidebar && localStorage.getItem('xnk_sidebar_collapsed') === '1' && window.innerWidth > SIDEBAR_DRAWER_BP) {
    sidebar.classList.add('collapsed');
  }

  btnToggleSidebar?.addEventListener('click', toggleSidebarHandler);
  btnFooterCollapse?.addEventListener('click', toggleSidebarHandler);
  sidebarBackdrop?.addEventListener('click', closeMobileSidebar);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sidebar?.classList.contains('mobile-open')) {
      closeMobileSidebar();
    }
  });

  let _resizeTimer;
  window.addEventListener('resize', () => {
    if (window.innerWidth > SIDEBAR_DRAWER_BP) closeMobileSidebar();
    clearTimeout(_resizeTimer);
    _resizeTimer = setTimeout(resizeActiveCharts, 140);
  });

  // Quick Create Dropdown toggle
  const btnQuickCreate = document.getElementById('btn-quick-create');
  const quickMenu = document.getElementById('quick-create-menu');
  if (btnQuickCreate && quickMenu) {
    btnQuickCreate.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = quickMenu.style.display === 'block';
      quickMenu.style.display = isOpen ? 'none' : 'block';
    });
    document.addEventListener('click', () => {
      quickMenu.style.display = 'none';
    });
  }
  window.closeQuickMenu = () => {
    if (quickMenu) quickMenu.style.display = 'none';
  };

  // Global search input with clear button, Enter shortcut & click-to-close
  const searchInput = document.getElementById('global-search-input');
  const searchResults = document.getElementById('global-search-results');
  const clearSearchBtn = document.getElementById('btn-clear-global-search');
  if (searchInput && searchResults) {
    let debounceTimer;
    const syncClearBtn = () => {
      if (clearSearchBtn) clearSearchBtn.classList.toggle('visible', searchInput.value.trim().length > 0);
    };

    searchInput.addEventListener('input', (e) => {
      syncClearBtn();
      clearTimeout(debounceTimer);
      const query = e.target.value.trim();
      if (query.length < 2) {
        searchResults.style.display = 'none';
        return;
      }
      debounceTimer = setTimeout(async () => {
        try {
          const res = await api.get(`/api/search?query=${encodeURIComponent(query)}`);
          renderSearchResults(res.data, searchResults);
        } catch {
          searchResults.style.display = 'none';
        }
      }, 240);
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        searchResults.style.display = 'none';
        searchInput.blur();
      } else if (e.key === 'Enter') {
        const q = searchInput.value.trim();
        if (q) {
          searchResults.style.display = 'none';
          navigateTo('search', true, q);
        }
      }
    });

    clearSearchBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      searchInput.value = '';
      syncClearBtn();
      searchResults.style.display = 'none';
      searchInput.focus();
    });

    searchResults.addEventListener('click', () => {
      searchResults.style.display = 'none';
    });

    document.addEventListener('click', (e) => {
      if (!searchInput.contains(e.target) && !searchResults.contains(e.target)) {
        searchResults.style.display = 'none';
      }
    });
  }

  // Bilingual Language Toggle (VN ⇄ EN across ALL pages, including Login & Legal Policy)
  const handleLangSwitch = (e) => {
    e?.stopPropagation?.();
    const next = toggleLang();
    toast(
      next === 'EN'
        ? 'Switched display language to English (EN)'
        : 'Đã chuyển đổi sang ngôn ngữ: Tiếng Việt (VN)',
      'success'
    );
  };
  document.getElementById('btn-lang-toggle')?.addEventListener('click', handleLangSwitch);
  document.getElementById('btn-login-lang-toggle')?.addEventListener('click', handleLangSwitch);

  // Theme toggle (sync Sun / Moon icons across BOTH App Topbar & Login Screen)
  const SUN_SVG = '<circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>';
  const MOON_SVG = '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>';

  const updateThemeIcon = (mode) => {
    const isDark = mode === 'dark';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isDark ? '#0b1220' : '#f1f4f8');

    const appIconEl = document.getElementById('theme-toggle-icon');
    if (appIconEl) appIconEl.innerHTML = isDark ? SUN_SVG : MOON_SVG;

    const loginIconEl = document.getElementById('login-theme-toggle-icon');
    const loginLblEl = document.getElementById('login-theme-toggle-label');
    const loginBtnEl = document.getElementById('btn-login-theme-toggle');
    if (loginIconEl) loginIconEl.innerHTML = isDark ? MOON_SVG : SUN_SVG;
    if (loginLblEl) loginLblEl.textContent = isDark ? 'Tối' : 'Sáng';
    if (loginBtnEl) {
      loginBtnEl.setAttribute('title', isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối');
    }
  };

  const handleThemeSwitch = (e) => {
    e?.stopPropagation?.();
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('theme', next);
    updateThemeIcon(next);
    applyPlatformConfig(getCachedPlatformConfig());
    applyI18nToTree(document.getElementById('btn-login-theme-toggle'));
    toast(`Đã chuyển sang giao diện ${next === 'dark' ? 'Tối' : 'Sáng'}`, 'info');
  };

  document.getElementById('btn-theme-toggle')?.addEventListener('click', handleThemeSwitch);
  document.getElementById('btn-login-theme-toggle')?.addEventListener('click', handleThemeSwitch);

  const savedTheme = localStorage.getItem('theme') || 'light';
  document.documentElement.setAttribute('data-theme', savedTheme);
  updateThemeIcon(savedTheme);

  // Login Form New
  const loginFormNew = document.getElementById('login-form-new');
  if (loginFormNew) {
    loginFormNew.addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = document.getElementById('login-username-new').value;
      const pass = document.getElementById('login-password-new').value;
      const consentRequiredEl = document.getElementById('login-consent-required');
      const consentBoxEl = document.getElementById('login-consent-box');
      const consentErrEl = document.getElementById('login-consent-error');
      const persistSession = Boolean(document.getElementById('login-remember-session')?.checked);

      // Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 (Điều 9.4): Bắt buộc đồng ý chủ động (không im lặng / không tích sẵn)
      if (consentRequiredEl && !consentRequiredEl.checked) {
        consentBoxEl?.classList.add('has-error');
        if (consentErrEl) consentErrEl.style.display = 'flex';
        consentRequiredEl.focus();
        toast(
          'Vui lòng tích chọn xác nhận đồng ý xử lý dữ liệu cá nhân theo Luật số 91/2025/QH15 trước khi đăng nhập.',
          'warning',
          'Yêu cầu xác nhận pháp lý'
        );
        return;
      }

      consentBoxEl?.classList.remove('has-error');
      if (consentErrEl) consentErrEl.style.display = 'none';

      const submitBtn = loginFormNew.querySelector('.btn-login-submit');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang xác thực...';

      try {
        await auth.login(user, pass, {
          consentAccepted: true,
          persistSession,
          policyVersion: PDP_POLICY_VERSION
        });
        showAppLayout();
        updateUserUI();
        applyChromeRbac();
        loadAndRenderAnnouncements();
        const savedPath = sessionStorage.getItem('xnk_post_login_path');
        sessionStorage.removeItem('xnk_post_login_path');
        const targetRoute = savedPath ? parseUrlString(savedPath) : { tab: getDefaultLandingTab(), param: null };
        let destTab = (!targetRoute.tab || targetRoute.tab === 'login') ? getDefaultLandingTab() : targetRoute.tab;
        if (!canAccessTab(destTab, targetRoute.param)) {
          destTab = getDefaultLandingTab();
        }
        navigateTo(destTab, true, targetRoute.param);
        if (destTab !== 'dashboard') {
          scheduleBackgroundChromeSync(true);
        }
        scheduleIdleVendorPrefetch();
        if (can('Shipments', 'canView') && can('Reports', 'canView')) {
          setTimeout(() => showIncompleteShipmentsLoginPopup(), 900);
        }
      } catch (err) {
        // Handled in api.js by toast
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Đăng nhập vào hệ thống';
      }
    });

    // Toggle password visibility
    const togglePwd = document.getElementById('toggle-password');
    if (togglePwd) {
      togglePwd.addEventListener('click', () => {
        const pwdInput = document.getElementById('login-password-new');
        if (pwdInput.type === 'password') {
          pwdInput.type = 'text';
          togglePwd.querySelector('.eye-slash').style.display = 'block';
        } else {
          pwdInput.type = 'password';
          togglePwd.querySelector('.eye-slash').style.display = 'none';
        }
      });
    }
  }

  // User Profile Dropdown toggle & actions
  const userProfileBtn = document.getElementById('user-profile-btn');
  const userProfileMenu = document.getElementById('user-profile-menu');
  if (userProfileBtn && userProfileMenu) {
    const toggleUserMenu = (e) => {
      e.stopPropagation();
      window.closeQuickMenu?.();
      const isOpen = userProfileMenu.style.display === 'block';
      userProfileMenu.style.display = isOpen ? 'none' : 'block';
      userProfileBtn.classList.toggle('active', !isOpen);
      userProfileBtn.setAttribute('aria-expanded', String(!isOpen));
    };

    userProfileBtn.addEventListener('click', toggleUserMenu);
    userProfileBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleUserMenu(e);
      } else if (e.key === 'Escape') {
        userProfileMenu.style.display = 'none';
        userProfileBtn.classList.remove('active');
        userProfileBtn.setAttribute('aria-expanded', 'false');
      }
    });

    document.addEventListener('click', () => {
      userProfileMenu.style.display = 'none';
      userProfileBtn.classList.remove('active');
      userProfileBtn.setAttribute('aria-expanded', 'false');
    });

    userProfileMenu.addEventListener('click', (e) => {
      e.stopPropagation();
    });
  }

  const closeUserMenu = () => {
    if (userProfileMenu) {
      userProfileMenu.style.display = 'none';
      userProfileBtn?.classList.remove('active');
      userProfileBtn?.setAttribute('aria-expanded', 'false');
    }
  };

  document.querySelector('.user-menu-header')?.addEventListener('click', () => {
    closeUserMenu();
    navigateTo('profile', true);
  });

  document.getElementById('menu-user-profile')?.addEventListener('click', () => {
    closeUserMenu();
    navigateTo('profile', true);
  });

  document.getElementById('menu-user-password')?.addEventListener('click', () => {
    closeUserMenu();
    navigateTo('change-password', true);
  });

  document.getElementById('menu-user-admin-center')?.addEventListener('click', () => {
    closeUserMenu();
    navigateTo('admin-center', true, 'overview');
  });

  document.getElementById('menu-user-settings')?.addEventListener('click', () => {
    closeUserMenu();
    navigateTo('settings', true);
  });

  document.getElementById('menu-user-permissions')?.addEventListener('click', () => {
    closeUserMenu();
    navigateTo('users', true);
  });

  document.getElementById('menu-user-audit')?.addEventListener('click', () => {
    closeUserMenu();
    navigateTo('audit-logs', true);
  });

  document.getElementById('menu-user-backup')?.addEventListener('click', () => {
    closeUserMenu();
    navigateTo('backup', true);
  });

  document.getElementById('menu-user-privacy')?.addEventListener('click', () => {
    closeUserMenu();
    openLegalPolicyModal({ tab: 'rights' });
  });

  document.getElementById('menu-user-logout')?.addEventListener('click', () => {
    closeUserMenu();
    handleLogout();
  });

  // Topbar notification button
  document.getElementById('btn-notif')?.addEventListener('click', () => {
    closeUserMenu();
    navigateTo('system-notifications', true);
  });

  const btnLogout = document.getElementById('btn-logout');
  if (btnLogout) {
    btnLogout.addEventListener('click', (e) => {
      e.stopPropagation();
      handleLogout();
    });
  }

  // Modal backdrop click (anti accidental close when selecting/dragging text out to edge)
  const modalOverlay = document.getElementById('modalOverlay');
  if (modalOverlay) {
    let modalMouseDownTarget = null;
    modalOverlay.addEventListener('mousedown', (e) => {
      modalMouseDownTarget = e.target;
    });
    modalOverlay.addEventListener('click', (e) => {
      if (modalOverlay.classList.contains('modal-static')) {
        modalMouseDownTarget = null;
        return;
      }
      const hasTextSelection = Boolean(window.getSelection?.()?.toString().trim());
      if (!hasTextSelection && e.target === modalOverlay && modalMouseDownTarget === modalOverlay) {
        closeModal();
      }
      modalMouseDownTarget = null;
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalOverlay?.classList.contains('show')) {
      const confirmActive = document.getElementById('xnkConfirmOverlay')?.classList.contains('active');
      if (confirmActive) return;
      // Avoid wiping unsaved form data if user hits Escape inside an input/datalist in a static form modal
      if (modalOverlay.classList.contains('modal-static')) {
        const tag = (document.activeElement?.tagName || '').toUpperCase();
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      }
      closeModal();
    }
  });
}

// =====================================================
// COMMAND PALETTE (Ctrl + K) — Spotlight Navigation & Live Search
// =====================================================
function initCommandPalette() {
  const backdrop = document.getElementById('cmdkBackdrop');
  const input = document.getElementById('cmdkInput');
  const body = document.getElementById('cmdkBody');
  const closeBtn = document.getElementById('cmdkClose');
  const triggerBtn = document.getElementById('btn-open-cmdk');
  if (!backdrop || !input || !body) return;

  let activeIdx = 0;
  let currentEntries = [];
  let apiDebounce = null;
  let liveApiEntries = [];

  const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const closeCmdk = () => {
    backdrop.classList.remove('open');
    backdrop.setAttribute('aria-hidden', 'true');
  };

  const openCmdk = () => {
    if (!auth.isAuthenticated()) return;
    backdrop.classList.add('open');
    backdrop.setAttribute('aria-hidden', 'false');
    input.value = '';
    liveApiEntries = [];
    activeIdx = 0;
    renderList();
    requestAnimationFrame(() => input.focus());
  };

  const executeEntry = (entry) => {
    if (!entry) return;
    closeCmdk();
    if (typeof entry.action === 'function') {
      entry.action();
    } else if (entry.tab) {
      navigateTo(entry.tab, true, entry.param || null);
    }
  };

  const renderList = () => {
    const q = input.value.trim().toLowerCase();
    const matchedStatic = CMDK_COMMANDS.filter(cmd => {
      if (cmd.tab && !canAccessTab(cmd.tab)) return false;
      if ((cmd.id === 'act-new-imp' || cmd.id === 'act-new-exp') && !can('Shipments', 'canCreate')) return false;
      return !q ||
        cmd.title.toLowerCase().includes(q) ||
        cmd.sub.toLowerCase().includes(q) ||
        cmd.badge.toLowerCase().includes(q);
    });

    currentEntries = [...liveApiEntries, ...matchedStatic].slice(0, 16);
    if (activeIdx >= currentEntries.length) activeIdx = 0;

    if (currentEntries.length === 0) {
      body.innerHTML = `<div class="search-empty-hint">Không tìm thấy lệnh hoặc dữ liệu phù hợp — nhấn Enter để mở Tra cứu nâng cao</div>`;
      return;
    }

    let lastSection = '';
    let html = '';
    currentEntries.forEach((item, idx) => {
      if (item.section !== lastSection) {
        lastSection = item.section;
        html += `<div class="cmdk-section-label">${escHtml(item.section)}</div>`;
      }
      html += `
        <div class="cmdk-item ${idx === activeIdx ? 'is-active' : ''}" data-cmdk-idx="${idx}">
          <div class="cmdk-item-left">
            <div class="cmdk-item-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="9 18 15 12 9 6"></polyline>
              </svg>
            </div>
            <div class="cmdk-item-meta">
              <span class="cmdk-item-title">${escHtml(item.title)}</span>
              <span class="cmdk-item-sub">${escHtml(item.sub)}</span>
            </div>
          </div>
          <span class="cmdk-item-badge">${escHtml(item.badge)}</span>
        </div>
      `;
    });
    body.innerHTML = html;

    body.querySelectorAll('[data-cmdk-idx]').forEach(el => {
      el.addEventListener('mouseenter', () => {
        activeIdx = Number(el.getAttribute('data-cmdk-idx'));
        body.querySelectorAll('.cmdk-item').forEach((row, rIdx) => row.classList.toggle('is-active', rIdx === activeIdx));
      });
      el.addEventListener('click', () => {
        const idx = Number(el.getAttribute('data-cmdk-idx'));
        executeEntry(currentEntries[idx]);
      });
    });
  };

  input.addEventListener('input', () => {
    activeIdx = 0;
    const q = input.value.trim();
    clearTimeout(apiDebounce);
    if (q.length < 2) {
      liveApiEntries = [];
      renderList();
      return;
    }
    renderList();
    apiDebounce = setTimeout(async () => {
      try {
        const res = await api.get(`/api/search?query=${encodeURIComponent(q)}`);
        const d = res?.data || {};
        const items = [];
        (d.shipments || []).slice(0, 4).forEach(s => {
          items.push({
            section: 'Kết quả dữ liệu trực tiếp',
            title: `Lô hàng ${s.code}`,
            sub: `B/L: ${s.blNumber || '---'} • Trạng thái: ${s.status || '---'}`,
            badge: 'Hồ sơ lô',
            tab: 'shipment-detail',
            param: s.id
          });
        });
        (d.products || []).slice(0, 3).forEach(p => {
          items.push({
            section: 'Kết quả dữ liệu trực tiếp',
            title: `${p.code} — ${p.name}`,
            sub: 'Danh mục sản phẩm sợi',
            badge: 'Sản phẩm',
            tab: 'products'
          });
        });
        (d.suppliers || []).slice(0, 3).forEach(sp => {
          items.push({
            section: 'Kết quả dữ liệu trực tiếp',
            title: `${sp.code} — ${sp.name}`,
            sub: 'Danh bạ nhà cung cấp',
            badge: 'Đối tác',
            tab: 'partners-suppliers'
          });
        });
        liveApiEntries = items;
        renderList();
      } catch {
        // Ignore live search network error silently inside palette
      }
    }, 220);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (currentEntries.length > 0) {
        activeIdx = (activeIdx + 1) % currentEntries.length;
        renderList();
        body.querySelector('.cmdk-item.is-active')?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (currentEntries.length > 0) {
        activeIdx = (activeIdx - 1 + currentEntries.length) % currentEntries.length;
        renderList();
        body.querySelector('.cmdk-item.is-active')?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (currentEntries[activeIdx]) {
        executeEntry(currentEntries[activeIdx]);
      } else if (input.value.trim()) {
        const q = input.value.trim();
        closeCmdk();
        navigateTo('search', true, q);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCmdk();
    }
  });

  closeBtn?.addEventListener('click', closeCmdk);
  const openCmdkClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    openCmdk();
  };
  triggerBtn?.addEventListener('click', openCmdkClick);
  document.getElementById('btn-mobile-search')?.addEventListener('click', openCmdkClick);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeCmdk();
  });

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (backdrop.classList.contains('open')) {
        closeCmdk();
      } else {
        openCmdk();
      }
    }
  });
}

let _lastDotsSyncAt = 0;
let _lastDotsResult = null;
let _pendingDotsPromise = null;

if (typeof window !== 'undefined' && !window.__xnkDotsMutListener) {
  window.__xnkDotsMutListener = true;
  window.addEventListener('xnk:data-mutated', () => { _lastDotsSyncAt = 0; });
}

function isIncompleteShipment(s) {
  const st = String(s?.status || '').trim();
  return st !== 'Completed' && st !== 'Cancelled' && st !== '8' && st !== '9';
}

const LOGIN_STATUS_LABELS = {
  Draft: 'Bản nháp',
  PreparingDocuments: 'Chuẩn bị chứng từ',
  BookingRequested: 'Yêu cầu Booking',
  BookingConfirmed: 'Đã xác nhận Booking',
  InTransit: 'Đang vận chuyển',
  Arrived: 'Đã cập cảng',
  CustomsProcessing: 'Thủ tục Hải quan',
  CustomsCleared: 'Đã thông quan',
  PendingPayment: 'Chờ thanh toán',
  Paid30: 'Đã TT 30%',
  Paid70: 'Đã TT 70%',
  PendingImport: 'Chờ nhập kho'
};

export async function refreshShipmentStatusDots(force = false, preloadedList = null) {
  const now = Date.now();
  if (!preloadedList && !force && _lastDotsResult && now - _lastDotsSyncAt < 120000) return _lastDotsResult;
  if (!auth.isAuthenticated()) return null;

  if (!preloadedList && _pendingDotsPromise) return _pendingDotsPromise;

  const run = async () => {
    let list = Array.isArray(preloadedList) ? preloadedList : null;
    if (!list) {
      try {
        const res = await api.get('/api/shipments?pageSize=500');
        list = res?.data?.items || res?.data || [];
        _lastDotsSyncAt = Date.now();
      } catch {
        return null;
      }
    } else {
      _lastDotsSyncAt = Date.now();
    }

    const incomplete = list.filter(isIncompleteShipment);
    const impPending = incomplete.filter(s => String(s.type || '').toLowerCase() === 'import');
    const expPending = incomplete.filter(s => String(s.type || '').toLowerCase() === 'export');

    const dotGroup = document.getElementById('navDotXnkGroup');
    const dotImp = document.getElementById('navDotImport');
    const dotExp = document.getElementById('navDotExport');

    if (dotGroup) {
      dotGroup.style.display = incomplete.length > 0 ? 'inline-block' : 'none';
      dotGroup.title = `${incomplete.length} lô hàng XNK chưa hoàn thành`;
    }
    if (dotImp) {
      dotImp.style.display = impPending.length > 0 ? 'inline-block' : 'none';
      dotImp.title = `${impPending.length} lô nhập khẩu chưa hoàn thành`;
    }
    if (dotExp) {
      dotExp.style.display = expPending.length > 0 ? 'inline-block' : 'none';
      dotExp.title = `${expPending.length} lô xuất khẩu chưa hoàn thành`;
    }

    _lastDotsResult = { incomplete, impPending, expPending };
    return _lastDotsResult;
  };

  if (!preloadedList) {
    _pendingDotsPromise = run().finally(() => { _pendingDotsPromise = null; });
    return _pendingDotsPromise;
  }
  return run();
}
window.refreshShipmentStatusDots = refreshShipmentStatusDots;

async function showIncompleteShipmentsLoginPopup() {
  if (!auth.isAuthenticated()) return;
  const info = await refreshShipmentStatusDots(false);
  if (!info || !info.incomplete.length) return;

  const { incomplete, impPending, expPending } = info;
  const escHtml = (str) => String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const rowsHtml = incomplete.slice(0, 15).map(s => {
    const isExp = String(s.type || '').toLowerCase() === 'export';
    const partner = isExp ? (s.customerName || s.partnerName || '—') : (s.supplierName || s.partnerName || '—');
    const stLabel = LOGIN_STATUS_LABELS[s.status] || s.status || 'Đang xử lý';
    const etaStr = s.expectedDate ? new Date(s.expectedDate).toLocaleDateString('vi-VN') : 'Chưa có ETA';
    return `
      <div class="xnk-pend-item">
        <div class="xnk-pend-info">
          <div class="xnk-pend-code">
            <span>${escHtml(s.shipmentCode || '---')}</span>
            <span class="xnk-pend-badge ${isExp ? 'is-exp' : 'is-imp'}" style="font-size:10.5px; padding:1px 7px;">${isExp ? 'Xuất khẩu' : 'Nhập khẩu'}</span>
          </div>
          <div class="xnk-pend-meta" title="${escHtml(partner)}">${escHtml(partner)} · Trạng thái: <strong>${escHtml(stLabel)}</strong> · ETA: ${escHtml(etaStr)}</div>
        </div>
        <button type="button" class="xnk-pend-open-btn" data-pend-open="${escHtml(s.id)}" data-pend-type="${isExp ? 'shipments-export' : 'shipments-import'}">
          Mở hồ sơ →
        </button>
      </div>
    `;
  }).join('');

  const moreNotice = incomplete.length > 15
    ? `<div style="text-align:center; font-size:12px; color:var(--text-muted);">... và còn ${incomplete.length - 15} lô hàng chưa hoàn thành khác</div>`
    : '';

  const bodyHtml = `
    <div class="xnk-pend-pop">
      <div class="xnk-pend-summary">
        <span>Hiện có <strong>${incomplete.length} lô hàng</strong> đang xử lý chưa hoàn thành (chưa chốt sổ).</span>
        <div class="xnk-pend-badges">
          ${impPending.length > 0 ? `<span class="xnk-pend-badge is-imp">Nhập khẩu: ${impPending.length}</span>` : ''}
          ${expPending.length > 0 ? `<span class="xnk-pend-badge is-exp">Xuất khẩu: ${expPending.length}</span>` : ''}
        </div>
      </div>
      <div class="xnk-pend-list">
        ${rowsHtml}
        ${moreNotice}
      </div>
    </div>
  `;

  const footerHtml = `
    <div style="display:flex; align-items:center; justify-content:space-between; width:100%; gap:8px; flex-wrap:wrap;">
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        ${impPending.length > 0 ? `<button type="button" class="btn btn-default" id="xnkPendGoImport">Mở Nhập khẩu (${impPending.length})</button>` : ''}
        ${expPending.length > 0 ? `<button type="button" class="btn btn-default" id="xnkPendGoExport">Mở Xuất khẩu (${expPending.length})</button>` : ''}
      </div>
      <button type="button" class="btn btn-primary" id="xnkPendCloseBtn">Đã hiểu</button>
    </div>
  `;

  openModal(
    `<span style="display:inline-flex; align-items:center; gap:8px;"><span style="width:9px; height:9px; border-radius:50%; background:#ef4444; display:inline-block;"></span><span>Nhắc việc: Lô hàng chưa hoàn thành (${incomplete.length})</span></span>`,
    bodyHtml,
    footerHtml,
    { width: '640px', staticBackdrop: false }
  );

  document.getElementById('xnkPendCloseBtn')?.addEventListener('click', () => closeModal());
  document.getElementById('xnkPendGoImport')?.addEventListener('click', () => {
    closeModal();
    navigateTo('shipments-import');
  });
  document.getElementById('xnkPendGoExport')?.addEventListener('click', () => {
    closeModal();
    navigateTo('shipments-export');
  });
  document.querySelectorAll('[data-pend-open]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-pend-open');
      const retTab = btn.getAttribute('data-pend-type');
      closeModal();
      if (retTab) sessionStorage.setItem('xnk_shipment_return_tab', retTab);
      if (id) navigateTo('shipment-detail', true, id);
    });
  });
}

export async function navigateTo(tab, updateHistory = true, param = null) {
  if (!auth.isAuthenticated()) {
    showLoginScreen({ openForm: true, preserveReturnUrl: true });
    return;
  }
  if (tab === 'login') {
    tab = getDefaultLandingTab();
    param = null;
  }
  if (tab === 'shipment-detail' && currentTab && currentTab !== 'shipment-detail' && currentTab !== 'shipment-form') {
    sessionStorage.setItem('xnk_shipment_return_tab', currentTab);
  }
  if (tab === 'shipment-form' && currentTab && currentTab !== 'shipment-form') {
    sessionStorage.setItem('xnk_shipment_form_origin', currentTab);
  }
  const navToken = ++_navSeq;
  runRouteCleanups();
  beginRouteRequests();

  currentTab = tab;
  currentParam = param;
  applyChromeRbac();

  // Build target path
  let targetPath = `/${tab}`;
  if (param) {
    targetPath = (tab === 'shipment-detail' || tab === 'shipment-form' || tab === 'export-docs') ? `/${tab}?id=${param}` : `/${tab}/${param}`;
  }

  // Update browser URL
  if (updateHistory && window.location.pathname + window.location.search !== targetPath) {
    history.pushState({ tab, param }, '', targetPath);
  }

  // Update active state in sidebar and expand parent group
  document.querySelectorAll('.nav-item').forEach(item => {
    const dTab = item.getAttribute('data-tab');
    const dSub = item.getAttribute('data-sub');
    const isCur = dTab === 'admin-center'
      ? (tab === 'admin-center' && (dSub || 'overview') === (param || 'overview'))
      : (dTab === tab || (tab === 'settings' && dTab === 'system-settings') || (tab === 'system-settings' && dTab === 'settings'));
    item.classList.toggle('active', isCur);
    if (isCur) {
      const parentGroup = item.closest('.nav-group');
      if (parentGroup) parentGroup.classList.add('open');
    }
  });

  // Update page title & breadcrumb
  const breadcrumbCurrentNav = document.getElementById('breadcrumb-current-nav');
  const breadcrumbGroup = document.getElementById('breadcrumb-group');
  const mainContent = document.getElementById('main-content');
  if (!mainContent) return;

  const displayTitle = tab === 'admin-center'
    ? (ADMIN_SUB_TITLES[param || 'overview'] || ROUTE_TITLES['admin-center'])
    : (ROUTE_TITLES[tab] || 'Hệ Thống XNK');
  if (breadcrumbCurrentNav) breadcrumbCurrentNav.textContent = displayTitle;
  document.title = tab === 'dashboard'
    ? getPlatformBrowserTitle()
    : `${displayTitle} — ${getPlatformAppName()}`;

  const activeNavItem = document.querySelector('.nav-item.active');
  if (activeNavItem && breadcrumbGroup) {
    const groupHeader = activeNavItem.closest('.nav-group')?.querySelector('.group-title');
    if (groupHeader) {
      breadcrumbGroup.textContent = groupHeader.textContent.replace(/\bPIN\b/g, '').trim();
    }
  } else if (breadcrumbGroup) {
    if (tab === 'admin-center') {
      breadcrumbGroup.textContent = 'QUẢN TRỊ ADMIN';
    } else if (tab === 'profile' || tab === 'user-profile' || tab === 'change-password') {
      breadcrumbGroup.textContent = 'TÀI KHOẢN & CÁ NHÂN';
    } else if (tab.startsWith('shipment') || tab === 'orders' || tab === 'export-docs') {
      breadcrumbGroup.textContent = 'XUẤT NHẬP KHẨU';
    } else if (tab.startsWith('search')) {
      breadcrumbGroup.textContent = 'TRA CỨU';
    } else if (tab.startsWith('reports') || tab === 'excel') {
      breadcrumbGroup.textContent = 'BÁO CÁO';
    } else if (tab === 'settings' || tab === 'system-settings' || tab === 'users' || tab === 'audit-logs' || tab === 'backup' || tab === 'system-notifications') {
      breadcrumbGroup.textContent = 'HỆ THỐNG';
    } else {
      breadcrumbGroup.textContent = 'TỔNG QUAN';
    }
  }

  // Strict RBAC Route Guard
  if (!canAccessTab(tab, param)) {
    renderAccessDenied(mainContent, tab);
    requestAnimationFrame(() => applyI18nToTree(mainContent));
    return;
  }

  // Maintenance Mode Guard (non-Admin users blocked cleanly while Admin retains access)
  const maint = getTabMaintenanceInfo(tab);
  if (maint.inMaintenance) {
    await ensureStyles(['admin-center.css']);
    if (navToken !== _navSeq) return;
    const safeMsg = String(maint.message || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    mainContent.innerHTML = `
      <div class="adm-maint-screen">
        <div class="adm-maint-card">
          <div class="adm-maint-icon">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path>
            </svg>
          </div>
          <h2>Phân hệ đang bảo trì định kỳ</h2>
          <p>${safeMsg}</p>
          <button type="button" class="btn btn-primary" onclick="window.appNavigateTo('${getDefaultLandingTab()}')">Quay về trang chính</button>
        </div>
      </div>
    `;
    requestAnimationFrame(() => applyI18nToTree(mainContent));
    return;
  }

  mainContent.innerHTML = '<div class="xnk-route-loader"><div class="spinner"></div><span>Đang tải dữ liệu phân hệ...</span></div>';

  // Resolve feature module path for lazy dynamic import (loaded in parallel with CSS & required vendor libs)
  const ROUTE_MODULE_MAP = {
    'dashboard': './features/dashboard/dashboard.js',
    'products': './features/products/products.js',
    'hs-codes': './features/products/hsCodes.js',
    'product-history': './features/products/productHistory.js',
    'purchase-prices': './features/products/purchasePrices.js',
    'sale-prices': './features/products/salePrices.js',
    'pricing-summary': './features/products/pricingSummary.js',
    'shipments': './features/shipments/shipmentsImport.js',
    'shipments-import': './features/shipments/shipmentsImport.js',
    'shipments-export': './features/shipments/shipmentsImport.js',
    'shipment-detail': './features/shipments/shipmentDetail.js',
    'shipment-form': './features/shipments/shipments.js',
    'export-docs': './features/exportPack/exportPackStudio.js',
    'company-profile': './features/partners/companyProfile.js',
    'orders': './features/orders/orders.js',
    'invoices': './features/invoices/invoices.js',
    'packing-lists': './features/invoices/invoices.js',
    'sales-contracts': './features/invoices/salesContracts.js',
    'bill-of-lading': './features/billOfLading/billOfLading.js',
    'certificate-of-origin': './features/documents/certificateOfOrigin.js',
    'documents': './features/documents/documents.js',
    'booking': './features/shipping/shipping.js',
    'containers': './features/shipping/shipping.js',
    'tracking': './features/shipping/shipping.js',
    'customs-declarations': './features/customs/customsDeclarations.js',
    'customs-accounts': './features/customs/customs.js',
    'customs-taxes': './features/customs/customs.js',
    'partners-suppliers': './features/partners/partners.js',
    'partners-customers': './features/partners/partners.js',
    'forwarders': './features/partners/partners.js',
    'costs': './features/finance/finance.js',
    'payments': './features/finance/finance.js',
    'cost-allocation': './features/finance/finance.js',
    'reports-import': './features/reports/reportsImport.js',
    'reports-export': './features/reports/reportsExportPage.js',
    'reports-summary': './features/reports/reportsSummary.js',
    'excel': './features/excel/excel.js',
    'profile': './features/system/system.js',
    'user-profile': './features/system/system.js',
    'change-password': './features/system/system.js',
    'system-settings': './features/system/system.js',
    'system-notifications': './features/system/system.js',
    'users': './features/system/system.js',
    'audit-logs': './features/system/system.js',
    'backup': './features/system/system.js',
    'settings': './features/system/system.js',
    'search': './features/search/searchGeneral.js',
    'search-products': './features/search/searchProducts.js',
    'search-suppliers': './features/search/searchSuppliers.js',
    'search-customers': './features/search/searchCustomers.js',
    'search-invoices': './features/search/searchGeneral.js',
    'search-customs': './features/search/searchGeneral.js',
    'search-containers': './features/search/searchGeneral.js',
    'admin-center': './features/admin/adminCenter.js'
  };

  const modPath = ROUTE_MODULE_MAP[tab] || './features/dashboard/dashboard.js';
  let mod;
  try {
    [, mod] = await Promise.all([
      ensureRouteAssets(tab),
      loadModule(modPath)
    ]);
  } catch (err) {
    if (navToken !== _navSeq) return;
    mainContent.innerHTML = `<div style="padding:32px; text-align:center; color:var(--text-muted);">Không thể tải phân hệ (${String(err?.message || 'Lỗi mạng')}). <button type="button" class="btn btn-primary" style="margin-left:8px;" onclick="window.appNavigateTo('${tab}')">Thử lại</button></div>`;
    return;
  }

  // Discard stale navigation if user already clicked another tab
  if (navToken !== _navSeq) return;

  // Render view corresponding to selected route
  switch (tab) {
    case 'dashboard':
      mod.renderDashboard(mainContent);
      break;
    case 'products':
      mod.renderProducts(mainContent);
      break;
    case 'hs-codes':
      mod.renderHsCodes(mainContent);
      break;
    case 'product-history':
      mod.renderProductHistory(mainContent, param);
      break;
    case 'purchase-prices':
      mod.renderPurchasePrices(mainContent);
      break;
    case 'sale-prices':
      mod.renderSalePrices(mainContent);
      break;
    case 'pricing-summary':
      mod.renderPricingSummary(mainContent);
      break;
    case 'shipments':
      mod.renderShipmentsAll(mainContent);
      break;
    case 'shipments-import':
      mod.renderShipmentsImport(mainContent);
      break;
    case 'shipments-export':
      mod.renderShipmentsExport(mainContent);
      break;
    case 'shipment-detail':
      mod.renderShipmentDetail(mainContent, param || 'SHP-20260806-LCW');
      break;
    case 'shipment-form':
      mod.renderShipmentForm(mainContent, param);
      break;
    case 'export-docs':
      mod.renderExportPackStudio(mainContent, param);
      break;
    case 'company-profile':
      mod.renderCompanyProfile(mainContent);
      break;
    case 'orders':
      mod.renderOrders(mainContent);
      break;
    case 'invoices':
      mod.renderInvoices(mainContent, 'Invoice');
      break;
    case 'sales-contracts':
      mod.renderSalesContracts(mainContent);
      break;
    case 'packing-lists':
      mod.renderInvoices(mainContent, 'PackingList');
      break;
    case 'bill-of-lading':
      mod.renderBillOfLading(mainContent);
      break;
    case 'certificate-of-origin':
      mod.renderCertificateOfOrigin(mainContent);
      break;
    case 'documents':
      mod.renderDocuments(mainContent);
      break;
    case 'booking':
    case 'containers':
    case 'tracking':
      mod.renderShipping(mainContent, tab);
      break;
    case 'customs-declarations':
      mod.renderCustomsDeclarations(mainContent);
      break;
    case 'customs-accounts':
    case 'customs-taxes':
      mod.renderCustoms(mainContent, tab);
      break;
    case 'partners-suppliers':
    case 'partners-customers':
    case 'forwarders':
      mod.renderPartners(mainContent, tab);
      break;
    case 'costs':
    case 'payments':
    case 'cost-allocation':
      mod.renderFinance(mainContent, tab);
      break;
    case 'reports-import':
      mod.renderReportsImport(mainContent);
      break;
    case 'reports-export':
      mod.renderReportsExport(mainContent);
      break;
    case 'reports-summary':
      mod.renderReportsSummary(mainContent);
      break;
    case 'excel':
      mod.renderExcelTool(mainContent);
      break;
    case 'profile':
    case 'user-profile':
      mod.renderProfile(mainContent);
      break;
    case 'change-password':
      mod.renderChangePassword(mainContent);
      break;
    case 'system-settings':
      mod.renderSystem(mainContent, 'settings');
      break;
    case 'system-notifications':
    case 'users':
    case 'audit-logs':
    case 'backup':
    case 'settings':
      mod.renderSystem(mainContent, tab);
      break;
    case 'search':
      mod.renderSearchGeneral(mainContent, 'all', param);
      break;
    case 'search-products':
      mod.renderSearchProducts(mainContent, param);
      break;
    case 'search-suppliers':
      mod.renderSearchSuppliers(mainContent, param);
      break;
    case 'search-customers':
      mod.renderSearchCustomers(mainContent, param);
      break;
    case 'search-invoices':
      mod.renderSearchGeneral(mainContent, 'invoices', param);
      break;
    case 'search-customs':
      mod.renderSearchGeneral(mainContent, 'customs', param);
      break;
    case 'search-containers':
      mod.renderSearchGeneral(mainContent, 'containers', param);
      break;
    case 'admin-center':
      mod.renderAdminCenter(mainContent, param || 'overview');
      break;
    default:
      mod.renderDashboard(mainContent);
  }

  if (tab !== 'dashboard' && tab !== 'system-notifications') {
    scheduleBackgroundChromeSync(false);
  }

  enforceViewActionGuards(mainContent, tab);
  requestAnimationFrame(() => {
    window.lucide?.createIcons();
    applyI18nToTree(document.body);
  });
}

function renderSearchResults(data, container) {
  if (!data || ((!data.products || data.products.length === 0) && (!data.shipments || data.shipments.length === 0) && (!data.suppliers || data.suppliers.length === 0))) {
    container.innerHTML = '<div class="search-empty-hint">Không tìm thấy kết quả phù hợp — nhấn Enter để mở Tra cứu nâng cao</div>';
    container.style.display = 'block';
    return;
  }

  let html = '<div class="search-dropdown-body">';

  if (data.shipments && data.shipments.length > 0) {
    html += '<div class="search-group-label">Lô hàng</div>';
    data.shipments.slice(0, 4).forEach(s => {
      html += `
        <div class="search-item" onclick="window.appNavigateTo('shipment-detail', '${s.id}')">
          <span><strong style="color:var(--brand-primary); font-family:var(--font-mono);">${s.code}</strong> <span style="color:var(--text-muted);">(B/L: ${s.blNumber || '---'})</span></span>
          <span class="status-chip chip-transit">${s.status}</span>
        </div>
      `;
    });
  }

  if (data.products && data.products.length > 0) {
    html += '<div class="search-group-label">Sản phẩm sợi</div>';
    data.products.slice(0, 4).forEach(p => {
      html += `
        <div class="search-item" onclick="window.appNavigateTo('products')">
          <span><strong style="color:var(--brand-primary); font-family:var(--font-mono);">${p.code}</strong> — ${p.name}</span>
        </div>
      `;
    });
  }

  if (data.suppliers && data.suppliers.length > 0) {
    html += '<div class="search-group-label">Nhà cung cấp</div>';
    data.suppliers.slice(0, 4).forEach(sp => {
      html += `
        <div class="search-item" onclick="window.appNavigateTo('partners-suppliers')">
          <span><strong style="color:var(--brand-primary); font-family:var(--font-mono);">${sp.code}</strong> — ${sp.name}</span>
        </div>
      `;
    });
  }

  html += '</div>';
  container.innerHTML = html;
  container.style.display = 'block';
}

function updateUserUI() {
  const user = auth.getUser();
  const userNameEl = document.getElementById('user-display-name');
  const userAvatarEl = document.getElementById('user-avatar');
  const displayName = user?.fullName || user?.name || user?.username || 'admin';
  const initial = (displayName || 'A')[0].toUpperCase();

  if (userNameEl) userNameEl.textContent = displayName;
  if (userAvatarEl) userAvatarEl.textContent = initial;

  const dropAvatar = document.getElementById('user-dropdown-avatar');
  const dropName = document.getElementById('user-dropdown-name');
  const dropEmail = document.getElementById('user-dropdown-email');
  const dropRole = document.getElementById('user-dropdown-role');

  if (dropAvatar) dropAvatar.textContent = initial;
  if (dropName) dropName.textContent = displayName;
  if (dropEmail) dropEmail.textContent = user?.email || (user?.username ? `${user.username}@xnk-logistics.vn` : 'admin@xnk-logistics.vn');
  if (dropRole) dropRole.textContent = getRoleDisplayLabel(user?.roleName || 'Admin');
}

window.updateUserUI = updateUserUI;

async function handleLogout() {
  const confirmed = await showConfirm({
    title: 'Đăng Xuất Tài Khoản',
    message: 'Bạn có chắc chắn muốn đăng xuất khỏi hệ thống IMEX N không?',
    type: 'warning',
    confirmText: 'Đăng xuất',
    cancelText: 'Ở lại'
  });

  if (confirmed) {
    clearAdminElevationSession();
    auth.logout();
  }
}

export function openUserProfileModal() {
  navigateTo('profile', true);
}

export function openChangePasswordModal() {
  navigateTo('change-password', true);
}

window.appNavigateTo = (tab, param = null) => navigateTo(tab, true, param);

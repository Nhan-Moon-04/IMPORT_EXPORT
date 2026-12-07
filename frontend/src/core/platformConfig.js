/**
 * IMEX N — Runtime Platform Branding, Navbar Theme Engine, Navigation Ordering & Push Announcements
 * Loads live public branding/navigation from PostgreSQL (/api/admin/public/branding)
 * and user-targeted push announcements (/api/admin/announcements/active).
 * Zero secrets stored on client.
 */
import { api, API_BASE } from './api.js';
import { auth } from './auth.js';
import { ensureStyles } from './vendorLoader.js';

const STORAGE_KEY_CFG = 'xnk_platform_cfg_cache_v1';
const DISMISSED_ANN_KEY = 'xnk_dismissed_ann_v1';

export const NAVBAR_THEMES = [
  {
    id: 'navy-default',
    name: 'Xanh Navy Mặc định',
    mode: 'dark',
    preview: ['#0f2440', '#17508a', '#3b9eff'],
    vars: null // resets to variables.css default
  },
  {
    id: 'light-porcelain',
    name: 'Trắng Sáng Tối Giản (Light)',
    mode: 'light',
    preview: ['#ffffff', '#e8f1fb', '#0f56b3'],
    vars: {
      '--amis-sidebar-bg': '#ffffff',
      '--amis-sidebar-surface': '#f8fafc',
      '--amis-sidebar-text': '#334155',
      '--amis-sidebar-text-hover': '#0f172a',
      '--amis-sidebar-muted': '#64748b',
      '--amis-sidebar-hover': '#f1f5f9',
      '--amis-sidebar-active-bg': '#e8f1fb',
      '--amis-sidebar-active-text': '#0f4c9c',
      '--amis-sidebar-active-accent': '#1565c0',
      '--amis-sidebar-border': '#e2e8f0'
    }
  },
  {
    id: 'light-ice',
    name: 'Xanh Băng Sáng (Light Ice)',
    mode: 'light',
    preview: ['#eff6ff', '#dbeafe', '#1d4ed8'],
    vars: {
      '--amis-sidebar-bg': '#f0f6fc',
      '--amis-sidebar-surface': '#e6f0fa',
      '--amis-sidebar-text': '#1e3a5f',
      '--amis-sidebar-text-hover': '#0f2440',
      '--amis-sidebar-muted': '#526d8a',
      '--amis-sidebar-hover': '#e1eefb',
      '--amis-sidebar-active-bg': '#d3e5fb',
      '--amis-sidebar-active-text': '#0f3f88',
      '--amis-sidebar-active-accent': '#1d4ed8',
      '--amis-sidebar-border': '#cfe0f2'
    }
  },
  {
    id: 'light-warm',
    name: 'Kem Sáng Nhã Nhặn (Warm Ivory)',
    mode: 'light',
    preview: ['#faf8f5', '#efe9df', '#b45309'],
    vars: {
      '--amis-sidebar-bg': '#faf8f5',
      '--amis-sidebar-surface': '#f3efe8',
      '--amis-sidebar-text': '#3f3a34',
      '--amis-sidebar-text-hover': '#1c1917',
      '--amis-sidebar-muted': '#78716c',
      '--amis-sidebar-hover': '#efeae1',
      '--amis-sidebar-active-bg': '#ebe3d5',
      '--amis-sidebar-active-text': '#7c2d12',
      '--amis-sidebar-active-accent': '#b45309',
      '--amis-sidebar-border': '#e7e0d6'
    }
  },
  {
    id: 'ocean-teal',
    name: 'Xanh Ngọc Đại Dương (Teal)',
    mode: 'dark',
    preview: ['#0c353d', '#115e59', '#2dd4bf'],
    vars: {
      '--amis-sidebar-bg': '#0c353d',
      '--amis-sidebar-surface': '#10414a',
      '--amis-sidebar-text': '#ccfbf1',
      '--amis-sidebar-text-hover': '#ffffff',
      '--amis-sidebar-muted': '#76b5b0',
      '--amis-sidebar-hover': 'rgba(45, 212, 191, 0.14)',
      '--amis-sidebar-active-bg': 'rgba(45, 212, 191, 0.22)',
      '--amis-sidebar-active-text': '#ffffff',
      '--amis-sidebar-active-accent': '#2dd4bf',
      '--amis-sidebar-border': 'rgba(94, 234, 212, 0.16)'
    }
  },
  {
    id: 'forest-emerald',
    name: 'Xanh Lục Bảo (Emerald)',
    mode: 'dark',
    preview: ['#0f2e24', '#166534', '#34d399'],
    vars: {
      '--amis-sidebar-bg': '#0f2e24',
      '--amis-sidebar-surface': '#153b2f',
      '--amis-sidebar-text': '#d1fae5',
      '--amis-sidebar-text-hover': '#ffffff',
      '--amis-sidebar-muted': '#7db39d',
      '--amis-sidebar-hover': 'rgba(52, 211, 153, 0.14)',
      '--amis-sidebar-active-bg': 'rgba(52, 211, 153, 0.22)',
      '--amis-sidebar-active-text': '#ffffff',
      '--amis-sidebar-active-accent': '#34d399',
      '--amis-sidebar-border': 'rgba(110, 231, 183, 0.16)'
    }
  },
  {
    id: 'indigo-royal',
    name: 'Chàm Hoàng Gia (Indigo)',
    mode: 'dark',
    preview: ['#1e1b4b', '#3730a3', '#818cf8'],
    vars: {
      '--amis-sidebar-bg': '#1e1b4b',
      '--amis-sidebar-surface': '#26235c',
      '--amis-sidebar-text': '#e0e7ff',
      '--amis-sidebar-text-hover': '#ffffff',
      '--amis-sidebar-muted': '#949bd0',
      '--amis-sidebar-hover': 'rgba(129, 140, 248, 0.15)',
      '--amis-sidebar-active-bg': 'rgba(129, 140, 248, 0.24)',
      '--amis-sidebar-active-text': '#ffffff',
      '--amis-sidebar-active-accent': '#818cf8',
      '--amis-sidebar-border': 'rgba(165, 180, 252, 0.16)'
    }
  },
  {
    id: 'slate-midnight',
    name: 'Than Chì Hiện Đại (Graphite)',
    mode: 'dark',
    preview: ['#18181b', '#27272a', '#60a5fa'],
    vars: {
      '--amis-sidebar-bg': '#18181b',
      '--amis-sidebar-surface': '#222226',
      '--amis-sidebar-text': '#e4e4e7',
      '--amis-sidebar-text-hover': '#ffffff',
      '--amis-sidebar-muted': '#9ca3af',
      '--amis-sidebar-hover': 'rgba(255, 255, 255, 0.07)',
      '--amis-sidebar-active-bg': 'rgba(96, 165, 250, 0.18)',
      '--amis-sidebar-active-text': '#ffffff',
      '--amis-sidebar-active-accent': '#60a5fa',
      '--amis-sidebar-border': 'rgba(255, 255, 255, 0.09)'
    }
  },
  {
    id: 'burgundy-exec',
    name: 'Đỏ Đô Điều Hành (Burgundy)',
    mode: 'dark',
    preview: ['#3b1220', '#6b1d35', '#fb7185'],
    vars: {
      '--amis-sidebar-bg': '#3b1220',
      '--amis-sidebar-surface': '#4c182a',
      '--amis-sidebar-text': '#ffe4e6',
      '--amis-sidebar-text-hover': '#ffffff',
      '--amis-sidebar-muted': '#cda0ae',
      '--amis-sidebar-hover': 'rgba(251, 113, 133, 0.14)',
      '--amis-sidebar-active-bg': 'rgba(251, 113, 133, 0.24)',
      '--amis-sidebar-active-text': '#ffffff',
      '--amis-sidebar-active-accent': '#fb7185',
      '--amis-sidebar-border': 'rgba(253, 164, 175, 0.16)'
    }
  },
  {
    id: 'custom',
    name: 'Tùy chỉnh màu riêng (Custom Hex)',
    mode: 'custom',
    preview: ['#1e293b', '#334155', '#38bdf8'],
    vars: null
  }
];

export const SIDEBAR_GROUP_CATALOG = [
  { id: 'overview',  label: 'TỔNG QUAN' },
  { id: 'goods',     label: 'HÀNG HÓA' },
  { id: 'xnk',       label: 'XUẤT NHẬP KHẨU' },
  { id: 'docs',      label: 'CHỨNG TỪ' },
  { id: 'logistics', label: 'VẬN CHUYỂN' },
  { id: 'customs',   label: 'HẢI QUAN' },
  { id: 'partners',  label: 'ĐỐI TÁC' },
  { id: 'finance',   label: 'TÀI CHÍNH' },
  { id: 'search',    label: 'TRA CỨU' },
  { id: 'reports',   label: 'BÁO CÁO' },
  { id: 'system',    label: 'HỆ THỐNG' }
];

export const MANAGED_PAGES_CATALOG = [
  { tab: 'dashboard',             label: 'Dashboard Tổng quan',        group: 'TỔNG QUAN' },
  { tab: 'products',              label: 'Sản phẩm sợi',               group: 'HÀNG HÓA' },
  { tab: 'product-history',       label: 'Lịch sử nhập/xuất',          group: 'HÀNG HÓA' },
  { tab: 'hs-codes',              label: 'HS Code & Biểu thuế',        group: 'HÀNG HÓA' },
  { tab: 'purchase-prices',       label: 'Giá Mua Vào',                group: 'HÀNG HÓA' },
  { tab: 'sale-prices',           label: 'Giá Bán Ra',                 group: 'HÀNG HÓA' },
  { tab: 'pricing-summary',       label: 'Tổng hợp Giá Mua/Bán',       group: 'HÀNG HÓA' },
  { tab: 'shipments-import',      label: 'Lô hàng Nhập khẩu',          group: 'XUẤT NHẬP KHẨU' },
  { tab: 'shipments-export',      label: 'Lô hàng Xuất khẩu',          group: 'XUẤT NHẬP KHẨU' },
  { tab: 'shipments',             label: 'Tất cả lô hàng',             group: 'XUẤT NHẬP KHẨU' },
  { tab: 'orders',                label: 'PO / SO',                    group: 'XUẤT NHẬP KHẨU' },
  { tab: 'invoices',              label: 'Invoice',                    group: 'CHỨNG TỪ' },
  { tab: 'sales-contracts',       label: 'Sales Contract',             group: 'CHỨNG TỪ' },
  { tab: 'packing-lists',         label: 'Packing List',               group: 'CHỨNG TỪ' },
  { tab: 'bill-of-lading',        label: 'Vận đơn (B/L)',              group: 'CHỨNG TỪ' },
  { tab: 'certificate-of-origin', label: 'Chứng nhận C/O',             group: 'CHỨNG TỪ' },
  { tab: 'documents',             label: 'Kho chứng từ & Upload',      group: 'CHỨNG TỪ' },
  { tab: 'booking',               label: 'Booking',                    group: 'VẬN CHUYỂN' },
  { tab: 'containers',            label: 'Container & Seal',           group: 'VẬN CHUYỂN' },
  { tab: 'tracking',              label: 'Theo dõi tàu / ETD / ETA',   group: 'VẬN CHUYỂN' },
  { tab: 'customs-declarations',  label: 'Tờ khai hải quan',           group: 'HẢI QUAN' },
  { tab: 'customs-taxes',         label: 'Thuế hải quan',              group: 'HẢI QUAN' },
  { tab: 'company-profile',       label: 'Công ty của tôi (Bên A)',    group: 'ĐỐI TÁC' },
  { tab: 'partners-suppliers',    label: 'Nhà cung cấp',               group: 'ĐỐI TÁC' },
  { tab: 'partners-customers',    label: 'Khách hàng',                 group: 'ĐỐI TÁC' },
  { tab: 'forwarders',            label: 'Hãng tàu / Forwarder',       group: 'ĐỐI TÁC' },
  { tab: 'costs',                 label: 'Giá trị lô hàng nhập',       group: 'TÀI CHÍNH' },
  { tab: 'payments',              label: 'Thanh toán & Dòng tiền',     group: 'TÀI CHÍNH' },
  { tab: 'cost-allocation',       label: 'Phân bổ giá vốn',            group: 'TÀI CHÍNH' },
  { tab: 'search',                label: 'Tìm kiếm tổng hợp',          group: 'TRA CỨU' },
  { tab: 'reports-import',        label: 'Báo cáo nhập khẩu',          group: 'BÁO CÁO' },
  { tab: 'reports-export',        label: 'Báo cáo xuất khẩu',          group: 'BÁO CÁO' },
  { tab: 'reports-summary',       label: 'Tổng hợp lô Nhập/Xuất',      group: 'BÁO CÁO' },
  { tab: 'excel',                 label: 'Xuất Excel / PDF',           group: 'BÁO CÁO' }
];

const SIDEBAR_VAR_KEYS = [
  '--amis-sidebar-bg',
  '--amis-sidebar-surface',
  '--amis-sidebar-text',
  '--amis-sidebar-text-hover',
  '--amis-sidebar-muted',
  '--amis-sidebar-hover',
  '--amis-sidebar-active-bg',
  '--amis-sidebar-active-text',
  '--amis-sidebar-active-accent',
  '--amis-sidebar-border'
];

let _cachedConfig = null;

function isHexColor(v) {
  return typeof v === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim());
}

function hexToRgb(hex) {
  let h = String(hex || '').replace('#', '').trim();
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function hexLuminance(hex) {
  if (!isHexColor(hex)) return 0.1;
  const { r, g, b } = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function resolveBrandingAssetUrl(url) {
  if (!url) return '';
  const s = String(url).trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s) || s.startsWith('data:')) return s;
  return `${API_BASE}${s.startsWith('/') ? '' : '/'}${s}`;
}

export function getCachedPlatformConfig() {
  if (_cachedConfig) return _cachedConfig;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CFG);
    if (raw) {
      _cachedConfig = JSON.parse(raw);
      return _cachedConfig;
    }
  } catch {}
  return { branding: {}, navigation: {} };
}

export function getPlatformAppName() {
  const cfg = getCachedPlatformConfig();
  return (cfg?.branding?.appName || 'IMEX N').trim();
}

export function getPlatformBrowserTitle() {
  const cfg = getCachedPlatformConfig();
  return (cfg?.branding?.browserTitle || 'IMEX N — Hệ Thống Quản Lý Xuất Nhập Khẩu').trim();
}

export function getHiddenNavTabs() {
  const cfg = getCachedPlatformConfig();
  const list = cfg?.navigation?.hiddenTabs;
  return Array.isArray(list) ? list : [];
}

export function getHiddenNavGroups() {
  const cfg = getCachedPlatformConfig();
  const list = cfg?.navigation?.hiddenGroups;
  return Array.isArray(list) ? list : [];
}

export function getTabMaintenanceInfo(tab) {
  const user = auth.getUser();
  const isAdmin = String(user?.roleName || '').toLowerCase() === 'admin';
  if (isAdmin) return { inMaintenance: false, message: '' };

  const cfg = getCachedPlatformConfig();
  const maintTabs = Array.isArray(cfg?.navigation?.maintenanceTabs) ? cfg.navigation.maintenanceTabs : [];
  const normTab = String(tab || '').toLowerCase();
  if (normTab && normTab !== 'admin-center' && maintTabs.map(x => String(x).toLowerCase()).includes(normTab)) {
    return {
      inMaintenance: true,
      message: cfg?.navigation?.maintenanceMessage || 'Phân hệ này đang được Quản trị viên bảo trì định kỳ. Vui lòng quay lại sau.'
    };
  }
  return { inMaintenance: false, message: '' };
}

function applyLogoContainer(el, logoUrl) {
  if (!el) return;
  if (!el.dataset.defaultSvg) {
    el.dataset.defaultSvg = el.innerHTML;
  }
  if (logoUrl) {
    const full = resolveBrandingAssetUrl(logoUrl);
    el.classList.add('has-custom-logo');
    el.innerHTML = `<img src="${full}" alt="Logo">`;
  } else {
    el.classList.remove('has-custom-logo');
    el.innerHTML = el.dataset.defaultSvg;
  }
}

export function applyNavbarThemeVars(branding = {}) {
  const root = document.documentElement;
  const themeId = branding.navbarThemeId || 'navy-default';
  const preset = NAVBAR_THEMES.find(t => t.id === themeId);

  // Clear previous inline overrides first
  SIDEBAR_VAR_KEYS.forEach(k => root.style.removeProperty(k));
  root.removeAttribute('data-navbar-mode');

  if (themeId === 'custom' && isHexColor(branding.customSidebarBg)) {
    const bg = branding.customSidebarBg.trim();
    const isLightBg = hexLuminance(bg) > 0.62;
    const text = isHexColor(branding.customSidebarText) ? branding.customSidebarText.trim() : (isLightBg ? '#334155' : '#e2e8f0');
    const muted = isHexColor(branding.customSidebarMuted) ? branding.customSidebarMuted.trim() : (isLightBg ? '#64748b' : '#94a3b8');
    const accent = isHexColor(branding.customSidebarAccent) ? branding.customSidebarAccent.trim() : (isLightBg ? '#1565c0' : '#3b9eff');
    const border = isHexColor(branding.customSidebarBorder) ? branding.customSidebarBorder.trim() : (isLightBg ? '#e2e8f0' : 'rgba(255,255,255,0.12)');
    const { r, g, b } = hexToRgb(accent);

    root.style.setProperty('--amis-sidebar-bg', bg);
    root.style.setProperty('--amis-sidebar-surface', isLightBg ? 'rgba(15,23,42,0.03)' : 'rgba(255,255,255,0.04)');
    root.style.setProperty('--amis-sidebar-text', text);
    root.style.setProperty('--amis-sidebar-text-hover', isLightBg ? '#0f172a' : '#ffffff');
    root.style.setProperty('--amis-sidebar-muted', muted);
    root.style.setProperty('--amis-sidebar-hover', isLightBg ? 'rgba(15,23,42,0.055)' : 'rgba(255,255,255,0.08)');
    root.style.setProperty('--amis-sidebar-active-bg', `rgba(${r},${g},${b},${isLightBg ? '0.13' : '0.24'})`);
    root.style.setProperty('--amis-sidebar-active-text', isLightBg ? accent : '#ffffff');
    root.style.setProperty('--amis-sidebar-active-accent', accent);
    root.style.setProperty('--amis-sidebar-border', border);
    root.setAttribute('data-navbar-mode', isLightBg ? 'light' : 'dark');
  } else if (preset && preset.vars) {
    Object.entries(preset.vars).forEach(([k, v]) => root.style.setProperty(k, v));
    root.setAttribute('data-navbar-mode', preset.mode || 'dark');
  }

  // Optional Brand Primary Color override
  if (isHexColor(branding.customBrandPrimary)) {
    root.style.setProperty('--brand-primary', branding.customBrandPrimary.trim());
  } else {
    root.style.removeProperty('--brand-primary');
  }
}

export function applyNavigationOrder(navigation = {}) {
  const accordion = document.querySelector('.amis-sidebar .sidebar-accordion');
  if (!accordion) return;

  const defaultGroupIds = SIDEBAR_GROUP_CATALOG.map(g => g.id);
  const rawOrder = Array.isArray(navigation.groupOrder) && navigation.groupOrder.length > 0
    ? navigation.groupOrder
    : defaultGroupIds;
  const finalGroupOrder = [
    ...new Set([
      ...rawOrder.filter(id => defaultGroupIds.includes(id)),
      ...defaultGroupIds
    ])
  ];

  const hiddenGroups = new Set((navigation.hiddenGroups || []).map(x => String(x).toLowerCase()));
  const hiddenTabs = new Set((navigation.hiddenTabs || []).map(x => String(x).toLowerCase()));
  const maintTabs = new Set((navigation.maintenanceTabs || []).map(x => String(x).toLowerCase()));
  const groupLabels = navigation.groupLabels || {};
  const pageLabels = navigation.pageLabels || {};
  const itemOrderMap = navigation.itemOrder || {};
  const user = auth.getUser();
  const isAdmin = String(user?.roleName || '').toLowerCase() === 'admin';

  // Snapshot original DOM order of items inside each group once so reset always works cleanly
  accordion.querySelectorAll('.nav-group[data-group]').forEach(groupEl => {
    const inner = groupEl.querySelector('.nav-group-inner');
    if (inner && !inner.dataset.defaultTabOrder) {
      const tabs = Array.from(inner.querySelectorAll('.nav-item[data-tab]'))
        .map(a => a.getAttribute('data-tab') || '')
        .filter(Boolean);
      inner.dataset.defaultTabOrder = JSON.stringify(tabs);
    }
  });

  // 1. Reorder sidebar groups (always keeping admin pinned below HỆ THỐNG)
  const adminGroup = accordion.querySelector('.nav-group[data-group="admin"]');
  finalGroupOrder.forEach(groupId => {
    if (groupId === 'admin') return;
    const el = accordion.querySelector(`.nav-group[data-group="${groupId}"]`);
    if (el) {
      if (adminGroup) accordion.insertBefore(el, adminGroup);
      else accordion.appendChild(el);
    }
  });
  if (adminGroup) accordion.appendChild(adminGroup);

  // 2. Apply Group Labels, Item Order, Page Labels & Admin-visible Status Pills
  defaultGroupIds.forEach(groupId => {
    const groupEl = accordion.querySelector(`.nav-group[data-group="${groupId}"]`);
    if (!groupEl) return;

    // Group Title Rename (preserving original default text & optional child icons)
    const titleEl = groupEl.querySelector('.group-title');
    if (titleEl) {
      const textNode = Array.from(titleEl.childNodes).find(n => n.nodeType === 3 && n.nodeValue.trim());
      if (textNode) {
        if (!titleEl.dataset.defaultLabel) titleEl.dataset.defaultLabel = textNode.nodeValue.trim();
        const customG = groupLabels[groupId];
        textNode.nodeValue = customG ? customG.toUpperCase() : titleEl.dataset.defaultLabel;
      }
      // Subtle Admin status pill on hidden group
      titleEl.querySelectorAll('.nav-status-pill').forEach(p => p.remove());
      if (isAdmin && hiddenGroups.has(groupId)) {
        const pill = document.createElement('span');
        pill.className = 'nav-status-pill is-hidden';
        pill.textContent = 'Ẩn';
        pill.title = 'Nhóm này đang ẩn với tài khoản thường';
        titleEl.appendChild(pill);
      }
    }

    // Reorder items inside this group
    const inner = groupEl.querySelector('.nav-group-inner');
    if (inner) {
      let defaultTabs = [];
      try { defaultTabs = JSON.parse(inner.dataset.defaultTabOrder || '[]'); } catch {}
      const customTabs = Array.isArray(itemOrderMap[groupId]) && itemOrderMap[groupId].length
        ? itemOrderMap[groupId]
        : defaultTabs;
      const finalTabs = [...new Set([...customTabs, ...defaultTabs])];
      finalTabs.forEach(tab => {
        const item = inner.querySelector(`.nav-item[data-tab="${tab}"]`);
        if (item) inner.appendChild(item);
      });

      // Apply Page Labels & Admin-visible status pills
      inner.querySelectorAll('.nav-item[data-tab]').forEach(item => {
        const tab = (item.getAttribute('data-tab') || '').toLowerCase();
        const textEl = item.querySelector('.nav-text');
        if (textEl) {
          if (!textEl.dataset.defaultLabel) textEl.dataset.defaultLabel = textEl.textContent.trim();
          const customP = pageLabels[tab];
          textEl.textContent = customP || textEl.dataset.defaultLabel;
          item.setAttribute('title', textEl.textContent);
        }
        item.querySelectorAll('.nav-status-pill').forEach(p => p.remove());
        if (isAdmin) {
          if (maintTabs.has(tab)) {
            const p = document.createElement('span');
            p.className = 'nav-status-pill is-maint';
            p.textContent = 'BT';
            p.title = 'Đang bật Chế độ Bảo trì (chặn user thường 503)';
            item.appendChild(p);
          } else if (hiddenTabs.has(tab)) {
            const p = document.createElement('span');
            p.className = 'nav-status-pill is-hidden';
            p.textContent = 'Ẩn';
            p.title = 'Đang ẩn khỏi menu user thường';
            item.appendChild(p);
          }
        }
      });
    }
  });
}

export function applyPlatformConfig(data) {
  if (!data || typeof data !== 'object') return;
  _cachedConfig = data;
  try { localStorage.setItem(STORAGE_KEY_CFG, JSON.stringify(data)); } catch {}

  const branding = data.branding || {};
  const navigation = data.navigation || {};

  // 1. Navbar / Sidebar Theme + Brand Accent
  applyNavbarThemeVars(branding);

  // 2. App Name, Subtitle, Company Name, Login Texts
  const appName = (branding.appName || 'IMEX N').trim();
  const appSub = (branding.appSubtitle || 'Quản lý xuất nhập khẩu').trim();
  const companyName = (branding.companyName || 'CÔNG TY TNHH HIỆP LỢI').trim();

  const sbTitle = document.querySelector('.amis-sidebar .brand-title');
  const sbSub = document.querySelector('.amis-sidebar .brand-sub');
  if (sbTitle) sbTitle.textContent = appName;
  if (sbSub) sbSub.textContent = appSub;

  const loginBrandName = document.querySelector('.login-brand-name');
  if (loginBrandName) loginBrandName.textContent = appName.includes('Enterprise') ? appName : `${appName} Enterprise`;

  const loginTag = document.querySelector('.login-logo-tag');
  if (loginTag) loginTag.textContent = `${appName} · Portal`;

  const legalCtrl = document.getElementById('login-legal-controller-name');
  if (legalCtrl) legalCtrl.textContent = companyName;

  const loginHeadline = document.querySelector('.login-showcase-headline');
  if (loginHeadline && branding.loginHeadline) loginHeadline.textContent = branding.loginHeadline;

  const loginDesc = document.querySelector('.login-showcase-desc');
  if (loginDesc && branding.loginDescription) loginDesc.textContent = branding.loginDescription;

  // 3. Home Logo across Sidebar & Login
  applyLogoContainer(document.querySelector('.amis-sidebar .brand-icon-box'), branding.logoUrl);
  applyLogoContainer(document.querySelector('#login-screen .login-brand-badge'), branding.logoUrl);
  applyLogoContainer(document.querySelector('#login-screen .login-logo-box'), branding.logoUrl);

  // 4. Custom Login Background & Overlay Darkness
  const authPane = document.querySelector('.login-auth-pane');
  if (authPane) {
    if (branding.loginBgUrl) {
      const bgUrl = resolveBrandingAssetUrl(branding.loginBgUrl);
      const overlayAlpha = Math.max(0, Math.min(85, Number(branding.loginBgOverlay ?? 32))) / 100;
      authPane.classList.add('has-custom-bg');
      authPane.style.setProperty('--custom-login-bg', `url("${bgUrl}")`);
      authPane.style.setProperty('--custom-login-overlay', String(overlayAlpha.toFixed(2)));
    } else {
      authPane.classList.remove('has-custom-bg');
      authPane.style.removeProperty('--custom-login-bg');
      authPane.style.removeProperty('--custom-login-overlay');
    }
  }

  // 5. Sidebar Group Ordering
  applyNavigationOrder(navigation);
}

export async function loadAndApplyPlatformConfig() {
  // Apply cached config immediately to avoid FOUC
  const cached = getCachedPlatformConfig();
  if (cached && (cached.branding || cached.navigation)) {
    applyPlatformConfig(cached);
  }

  try {
    const res = await fetch(`${API_BASE}/api/admin/public/branding`, { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      if (json?.success && json?.data) {
        applyPlatformConfig(json.data);
        return json.data;
      }
    }
  } catch {
    // Keep cached/default branding silently
  }
  return _cachedConfig;
}

// ── Live Broadcast Announcements Bar ─────────────────────────────────────────
function getDismissedIds() {
  try {
    const raw = sessionStorage.getItem(DISMISSED_ANN_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function dismissAnnouncementId(id) {
  const set = getDismissedIds();
  set.add(id);
  try { sessionStorage.setItem(DISMISSED_ANN_KEY, JSON.stringify(Array.from(set))); } catch {}
}

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export async function loadAndRenderAnnouncements() {
  const host = document.getElementById('xnk-announcement-bar');
  if (!host) return;
  if (!auth.isAuthenticated()) {
    host.style.display = 'none';
    host.innerHTML = '';
    return;
  }

  try {
    const res = await api.get('/api/admin/announcements/active');
    const items = Array.isArray(res?.data) ? res.data : [];
    const dismissed = getDismissedIds();
    const visible = items.filter(a => a.isPinned || !dismissed.has(String(a.id)));

    if (!visible.length) {
      host.style.display = 'none';
      host.innerHTML = '';
      return;
    }

    await ensureStyles(['admin-center.css']);

    const sevLabel = {
      info: 'Thông báo',
      warning: 'Lưu ý',
      urgent: 'Khẩn cấp',
      maintenance: 'Bảo trì'
    };

    host.innerHTML = visible.map(a => {
      const sev = ['info', 'warning', 'urgent', 'maintenance'].includes(a.severity) ? a.severity : 'info';
      return `
        <div class="xnk-ann-item is-${sev}" data-ann-id="${escHtml(a.id)}">
          <div class="xnk-ann-left">
            <span class="xnk-ann-badge">${escHtml(sevLabel[sev] || 'Thông báo')}</span>
            <strong class="xnk-ann-title">${escHtml(a.title)}</strong>
            <span class="xnk-ann-msg">${escHtml(a.message)}</span>
          </div>
          ${a.isPinned
            ? '<span class="xnk-ann-pin" title="Thông báo ghim bắt buộc">Ghim</span>'
            : `<button type="button" class="xnk-ann-close" data-dismiss-ann="${escHtml(a.id)}" aria-label="Đóng thông báo">&times;</button>`}
        </div>
      `;
    }).join('');
    host.style.display = 'flex';

    host.querySelectorAll('[data-dismiss-ann]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-dismiss-ann');
        dismissAnnouncementId(id);
        btn.closest('.xnk-ann-item')?.remove();
        if (!host.querySelector('.xnk-ann-item')) {
          host.style.display = 'none';
        }
      });
    });
  } catch {
    // Non-blocking
  }
}

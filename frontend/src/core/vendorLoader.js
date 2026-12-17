/**
 * On-demand Vendor JS & Route CSS Loader with unified cache-busting & cascade ordering.
 * Keeps cold-load (/login and initial route) minimal while preventing FOUC (CLS = 0).
 */
export const ASSET_VERSION = (typeof window !== 'undefined' && window.__XNK_ASSET_V) || '20261217-3';

const _scriptPromises = new Map();
const _stylePromises = new Map();

export function withVersion(url) {
  if (!url) return url;
  return url.includes('?') ? `${url}&v=${ASSET_VERSION}` : `${url}?v=${ASSET_VERSION}`;
}

export function loadScriptOnce(src) {
  const versioned = withVersion(src);
  if (_scriptPromises.has(src)) return _scriptPromises.get(src);

  const existing = document.querySelector(`script[data-xnk-src="${src}"], script[src^="${src}"]`);
  if (existing && existing.dataset.xnkLoaded === '1') {
    const p = Promise.resolve();
    _scriptPromises.set(src, p);
    return p;
  }

  const promise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = versioned;
    s.async = true;
    s.dataset.xnkSrc = src;
    s.onload = () => {
      s.dataset.xnkLoaded = '1';
      resolve();
    };
    s.onerror = () => {
      _scriptPromises.delete(src);
      reject(new Error(`Failed to load script: ${src}`));
    };
    document.head.appendChild(s);
  });

  _scriptPromises.set(src, promise);
  return promise;
}

export function ensureECharts() {
  if (typeof window !== 'undefined' && window.echarts) return Promise.resolve();
  return loadScriptOnce('/src/vendor/echarts.min.js');
}

export function ensureGsap() {
  if (typeof window !== 'undefined' && window.gsap) return Promise.resolve();
  return loadScriptOnce('/src/vendor/gsap.min.js').catch(() => {});
}

export function ensureXlsx() {
  if (typeof window !== 'undefined' && window.XLSX) return Promise.resolve();
  return loadScriptOnce('/src/vendor/xlsx.full.min.js');
}

let _xlsxIdleScheduled = false;
export function scheduleIdleVendorPrefetch() {
  if (_xlsxIdleScheduled || typeof window === 'undefined' || window.XLSX) return;
  _xlsxIdleScheduled = true;
  const run = () => {
    if (!window.XLSX) {
      ensureXlsx().catch(() => {});
    }
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 3500 });
  } else {
    setTimeout(run, 2500);
  }
}

export function ensureStyles(fileNames = []) {
  if (!Array.isArray(fileNames) || fileNames.length === 0) return Promise.resolve();
  const anchor = document.getElementById('xnk-enterprise-css');

  return Promise.all(fileNames.map((fileName) => {
    if (_stylePromises.has(fileName)) return _stylePromises.get(fileName);
    const baseHref = `/src/styles/${fileName}`;
    const already = document.querySelector(`link[rel="stylesheet"][data-xnk-css="${fileName}"], link[rel="stylesheet"][href^="${baseHref}"]`);
    if (already) {
      const p = Promise.resolve();
      _stylePromises.set(fileName, p);
      return p;
    }

    const promise = new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = withVersion(baseHref);
      link.dataset.xnkCss = fileName;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      link.onload = finish;
      link.onerror = finish;
      // Safety fallback so a slow stylesheet never hangs navigation
      setTimeout(finish, 1800);

      if (anchor && anchor.parentNode) {
        anchor.parentNode.insertBefore(link, anchor);
      } else {
        document.head.appendChild(link);
      }
    });

    _stylePromises.set(fileName, promise);
    return promise;
  }));
}

export const ROUTE_STYLES = {
  'dashboard': ['dashboard.css'],
  'products': ['products.css', 'hs-codes.css'],
  'product-history': ['products.css'],
  'hs-codes': ['products.css', 'hs-codes.css'],
  'purchase-prices': ['products.css', 'purchase-prices.css'],
  'sale-prices': ['products.css', 'sale-prices.css'],
  'pricing-summary': ['products.css', 'pricing-summary.css'],
  'shipments': ['shipments.css', 'shipments-import.css', 'shipment-form.css', 'search.css'],
  'shipments-import': ['shipments.css', 'shipments-import.css', 'shipment-form.css', 'search.css'],
  'shipments-export': ['shipments.css', 'shipments-import.css', 'shipment-form.css', 'search.css'],
  'shipment-detail': [
    'shipments.css', 'shipment-detail.css', 'shipment-form.css', 'documents.css',
    'export-pack.css', 'invoices.css', 'sales-contracts.css',
    'customs-declarations.css', 'bill-of-lading.css', 'company-profile.css', 'admin-center.css'
  ],
  'shipment-form': ['shipments.css', 'shipment-form.css'],
  'export-docs': ['export-pack.css', 'company-profile.css', 'admin-center.css'],
  'company-profile': ['partners.css', 'company-profile.css'],
  'orders': ['invoices.css', 'shipments.css', 'shipments-import.css'],
  'invoices': ['invoices.css', 'sales-contracts.css', 'shipment-detail.css'],
  'packing-lists': ['invoices.css', 'sales-contracts.css', 'shipment-detail.css'],
  'sales-contracts': ['invoices.css', 'sales-contracts.css'],
  'bill-of-lading': ['bill-of-lading.css', 'shipments.css', 'sales-contracts.css'],
  'certificate-of-origin': ['certificate-of-origin.css', 'documents.css'],
  'documents': ['documents.css'],
  'booking': ['shipments.css'],
  'containers': ['shipments.css'],
  'tracking': ['shipments.css'],
  'customs-declarations': ['customs.css', 'customs-declarations.css'],
  'customs-accounts': ['customs.css', 'customs-declarations.css'],
  'customs-taxes': ['customs.css', 'customs-declarations.css'],
  'partners-suppliers': ['partners.css'],
  'partners-customers': ['partners.css'],
  'forwarders': ['partners.css'],
  'costs': ['finance.css'],
  'payments': ['finance.css'],
  'cost-allocation': ['finance.css'],
  'reports-import': ['reports.css', 'reports-import.css', 'search.css', 'partners.css'],
  'reports-export': ['reports.css', 'reports-export.css', 'search.css', 'partners.css'],
  'reports-summary': ['reports.css', 'reports-summary.css', 'search.css', 'partners.css'],
  'excel': ['system.css'],
  'system-notifications': ['system.css', 'system-admin.css', 'system-notifications.css'],
  'users': ['system.css', 'system-admin.css'],
  'audit-logs': ['system.css', 'system-admin.css'],
  'backup': ['system.css', 'system-admin.css'],
  'settings': ['system.css', 'system-admin.css'],
  'system-settings': ['system.css', 'system-admin.css'],
  'profile': ['system.css', 'system-admin.css'],
  'user-profile': ['system.css', 'system-admin.css'],
  'change-password': ['system.css', 'system-admin.css'],
  'search': ['search.css', 'search-general.css', 'reports.css', 'partners.css'],
  'search-products': ['search.css', 'search-products.css', 'reports.css', 'partners.css'],
  'search-suppliers': ['search.css', 'search-suppliers.css', 'reports.css', 'partners.css'],
  'search-customers': ['search.css', 'search-customers.css', 'reports.css', 'partners.css'],
  'search-invoices': ['search.css', 'search-general.css', 'reports.css', 'partners.css'],
  'search-customs': ['search.css', 'search-general.css', 'reports.css', 'partners.css'],
  'search-containers': ['search.css', 'search-general.css', 'reports.css', 'partners.css'],
  'admin-center': ['admin-center.css', 'system-admin.css']
};

export const ROUTE_VENDORS = {
  'dashboard': ['echarts', 'gsap'],
  'product-history': ['echarts'],
  'pricing-summary': ['echarts'],
  'costs': ['echarts'],
  'payments': ['echarts'],
  'cost-allocation': ['echarts'],
  'reports-import': ['echarts'],
  'reports-export': ['echarts'],
  'reports-summary': ['echarts'],
  'admin-center': ['echarts'],
  'excel': ['xlsx']
};

export function ensureRouteAssets(tab) {
  const tasks = [];
  const cssList = ROUTE_STYLES[tab];
  if (cssList?.length) tasks.push(ensureStyles(cssList));

  const vendors = ROUTE_VENDORS[tab];
  if (vendors?.length) {
    for (const v of vendors) {
      if (v === 'echarts') tasks.push(ensureECharts());
      else if (v === 'gsap') tasks.push(ensureGsap());
      else if (v === 'xlsx') tasks.push(ensureXlsx());
    }
  }
  return Promise.all(tasks);
}

if (typeof window !== 'undefined') {
  window.ensureXlsx = ensureXlsx;
  window.ensureECharts = ensureECharts;
}

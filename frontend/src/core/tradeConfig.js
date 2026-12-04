/**
 * IMEX N — Shared Trade Policy & Dynamic Country Registry
 * 1. Synchronizes Countries between Partners (Suppliers/Customers) and Product Origin (CountryOfOrigin),
 *    persisting cleanly in localStorage so a dedicated Country Management module can plug right in later.
 * 2. Encodes/Decodes Partner Dual-Invoice Policy (Proforma + Commercial, deposit %, tolerance ±%)
 *    inside Partner.notes without requiring Backend/DB schema edits.
 * 3. Computes Dual-Invoice Quantity & Value Variance % and 2-stage payment split.
 */

const COUNTRIES_STORAGE_KEY = 'xnk_countries_catalog_v1';

export const DEFAULT_COUNTRIES = [
  { code: 'China',       label: 'China — Trung Quốc' },
  { code: 'Vietnam',     label: 'Vietnam — Việt Nam' },
  { code: 'Taiwan',      label: 'Taiwan — Đài Loan' },
  { code: 'South Korea', label: 'South Korea — Hàn Quốc' },
  { code: 'Japan',       label: 'Japan — Nhật Bản' },
  { code: 'Thailand',    label: 'Thailand — Thái Lan' },
  { code: 'Malaysia',    label: 'Malaysia' },
  { code: 'Indonesia',   label: 'Indonesia' },
  { code: 'India',       label: 'India — Ấn Độ' },
  { code: 'Singapore',   label: 'Singapore' },
  { code: 'USA',         label: 'USA — Hoa Kỳ' },
  { code: 'Germany',     label: 'Germany — Đức' },
  { code: 'Italy',       label: 'Italy — Ý' },
  { code: 'Turkey',      label: 'Turkey — Thổ Nhĩ Kỳ' },
  { code: 'Bangladesh',  label: 'Bangladesh' },
  { code: 'Pakistan',    label: 'Pakistan' }
];

const COUNTRY_ALIASES = {
  'vn': 'Vietnam',
  'viet nam': 'Vietnam',
  'việt nam': 'Vietnam',
  'vietnam': 'Vietnam',
  'cn': 'China',
  'trung quốc': 'China',
  'trung quoc': 'China',
  'china': 'China',
  'tw': 'Taiwan',
  'đài loan': 'Taiwan',
  'dai loan': 'Taiwan',
  'taiwan': 'Taiwan',
  'kr': 'South Korea',
  'korea': 'South Korea',
  'hàn quốc': 'South Korea',
  'han quoc': 'South Korea',
  'south korea': 'South Korea',
  'jp': 'Japan',
  'nhật bản': 'Japan',
  'nhat ban': 'Japan',
  'japan': 'Japan',
  'th': 'Thailand',
  'thái lan': 'Thailand',
  'thai lan': 'Thailand',
  'thailand': 'Thailand',
  'my': 'Malaysia',
  'malaysia': 'Malaysia',
  'id': 'Indonesia',
  'indonesia': 'Indonesia',
  'in': 'India',
  'ấn độ': 'India',
  'an do': 'India',
  'india': 'India',
  'sg': 'Singapore',
  'singapore': 'Singapore',
  'us': 'USA',
  'usa': 'USA',
  'mỹ': 'USA',
  'hoa kỳ': 'USA'
};

export function normalizeCountryName(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const alias = COUNTRY_ALIASES[s.toLowerCase()];
  return alias || s;
}

export function getCountriesCatalog() {
  const map = new Map();
  DEFAULT_COUNTRIES.forEach(c => {
    map.set(c.code.toLowerCase(), { code: c.code, label: c.label, isDefault: true });
  });

  try {
    const saved = JSON.parse(localStorage.getItem(COUNTRIES_STORAGE_KEY) || '[]');
    if (Array.isArray(saved)) {
      saved.forEach(item => {
        const rawCode = typeof item === 'string' ? item : item?.code;
        const code = normalizeCountryName(rawCode);
        if (!code) return;
        const key = code.toLowerCase();
        if (!map.has(key)) {
          map.set(key, {
            code,
            label: (typeof item === 'object' && item?.label) ? item.label : code,
            isDefault: false
          });
        }
      });
    }
  } catch { /* ignore storage errors */ }

  return Array.from(map.values());
}

export function registerCountry(rawName) {
  const code = normalizeCountryName(rawName);
  if (!code) return '';
  const existing = getCountriesCatalog();
  if (!existing.some(c => c.code.toLowerCase() === code.toLowerCase())) {
    const customOnly = existing.filter(c => !c.isDefault).map(c => ({ code: c.code, label: c.label }));
    customOnly.push({ code, label: code });
    try {
      localStorage.setItem(COUNTRIES_STORAGE_KEY, JSON.stringify(customOnly));
    } catch { /* ignore */ }
  }
  return code;
}

export function syncCountriesFromPartners(partners = []) {
  if (!Array.isArray(partners) || !partners.length) return getCountriesCatalog();
  const existing = getCountriesCatalog();
  const seen = new Set(existing.map(c => c.code.toLowerCase()));
  const customOnly = existing.filter(c => !c.isDefault).map(c => ({ code: c.code, label: c.label }));
  let changed = false;

  partners.forEach(p => {
    const code = normalizeCountryName(p?.country);
    if (!code) return;
    const key = code.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      customOnly.push({ code, label: code });
      changed = true;
    }
  });

  if (changed) {
    try {
      localStorage.setItem(COUNTRIES_STORAGE_KEY, JSON.stringify(customOnly));
    } catch { /* ignore */ }
  }
  return getCountriesCatalog();
}

export function formatCountryLabel(rawName) {
  const code = normalizeCountryName(rawName);
  if (!code) return '';
  const found = getCountriesCatalog().find(c => c.code.toLowerCase() === code.toLowerCase());
  return found ? found.label : code;
}

// ============================================================================
// DUAL-INVOICE POLICY (PROFORMA + COMMERCIAL, DEPOSIT %, TOLERANCE ±%)
// Stored inside Partner.notes as: [2HD: PI+CI | Coc: 30% | Lech: 10%]
// ============================================================================
export const DUAL_INVOICE_TAG_REGEX = /\[2HD:\s*([^\]]+)\]/i;

export function inferDualInvoiceFromPaymentTerms(paymentTerms) {
  const txt = String(paymentTerms || '').trim();
  if (!txt) return { suggested: false, depositPercent: 30, tolerancePercent: 10 };

  const low = txt.toLowerCase();
  // Detect split payment terms like "30% deposit, 70%", "TT 30/70", "đặt cọc 30%", "proforma"
  const splitMatch = low.match(/(\d{1,2})\s*%\s*(?:deposit|đặt cọc|dat coc|cọc|trước|truoc|advance|pi|proforma)/i)
    || low.match(/(?:deposit|đặt cọc|dat coc|cọc|t\/t|tt)\s*(\d{1,2})\s*(?:%|\/)/i)
    || low.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/);

  if (splitMatch) {
    const pct = Number(splitMatch[1]);
    if (pct > 0 && pct < 100) {
      return { suggested: true, depositPercent: pct, tolerancePercent: 10 };
    }
  }
  if (/proforma|2\s*đợt|2\s*phan|hai\s*đợt|deposit|đặt cọc/i.test(low)) {
    return { suggested: true, depositPercent: 30, tolerancePercent: 10 };
  }
  return { suggested: false, depositPercent: 30, tolerancePercent: 10 };
}

export function parseDualInvoiceTag(rawNotes) {
  if (!rawNotes) return { found: false, dualInvoice: false, depositPercent: 30, tolerancePercent: 10, stripped: '' };
  const text = String(rawNotes);
  const m = text.match(DUAL_INVOICE_TAG_REGEX);
  if (!m) return { found: false, dualInvoice: false, depositPercent: 30, tolerancePercent: 10, stripped: text };

  const inside = m[1];
  const isOff = /\bOFF\b|\b1HD\b|\bFALSE\b/i.test(inside);
  const cocM = inside.match(/Coc:\s*(\d+(?:\.\d+)?)\s*%?/i);
  const lechM = inside.match(/Lech:\s*(\d+(?:\.\d+)?)\s*%?/i);
  const depositPercent = cocM ? Number(cocM[1]) : 30;
  const tolerancePercent = lechM ? Number(lechM[1]) : 10;

  return {
    found: true,
    dualInvoice: !isOff,
    depositPercent: Number.isFinite(depositPercent) && depositPercent > 0 && depositPercent < 100 ? depositPercent : 30,
    tolerancePercent: Number.isFinite(tolerancePercent) && tolerancePercent >= 0 ? tolerancePercent : 10,
    stripped: text.replace(m[0], '').trim()
  };
}

export function buildDualInvoiceTag({ dualInvoice, depositPercent = 30, tolerancePercent = 10 }) {
  if (!dualInvoice) return '';
  const dep = Math.max(1, Math.min(99, Number(depositPercent) || 30));
  const tol = Math.max(0, Math.min(100, Number(tolerancePercent) || 10));
  return `[2HD: PI+CI | Coc: ${dep}% | Lech: ${tol}%]`;
}

export function resolvePartnerInvoicePolicy(partner) {
  if (!partner) {
    return { dualInvoice: false, depositPercent: 30, tolerancePercent: 10, source: 'default' };
  }
  const tag = parseDualInvoiceTag(partner.notes);
  if (tag.found) {
    return {
      dualInvoice: tag.dualInvoice,
      depositPercent: tag.depositPercent,
      tolerancePercent: tag.tolerancePercent,
      source: 'explicit'
    };
  }
  const inferred = inferDualInvoiceFromPaymentTerms(partner.paymentTerms);
  if (inferred.suggested) {
    return {
      dualInvoice: true,
      depositPercent: inferred.depositPercent,
      tolerancePercent: inferred.tolerancePercent,
      source: 'paymentTerms'
    };
  }
  return { dualInvoice: false, depositPercent: 30, tolerancePercent: 10, source: 'default' };
}

// ============================================================================
// INVOICE QUANTITY / VALUE METRICS & PROFORMA ↔ COMMERCIAL VARIANCE ENGINE
// ============================================================================
export function extractInvoiceMetrics(inv, fallbackQty = 0, fallbackVal = 0) {
  if (!inv) return { quantity: 0, value: 0 };

  let meta = null;
  if (inv.notes && typeof inv.notes === 'string' && inv.notes.trim().startsWith('{')) {
    try { meta = JSON.parse(inv.notes); } catch { meta = null; }
  }

  let qty = 0;
  let val = 0;

  if (Array.isArray(inv.items) && inv.items.length > 0) {
    qty = inv.items.reduce((s, it) => s + Number(it.quantity || 0), 0);
    val = inv.items.reduce((s, it) => s + (Number(it.amount) || (Number(it.quantity || 0) * Number(it.unitPrice || 0))), 0);
  }

  if (!qty && meta && Number(meta.totalQuantity) > 0) {
    qty = Number(meta.totalQuantity);
  }
  if (!qty && Number(inv.totalQuantity) > 0) {
    qty = Number(inv.totalQuantity);
  }
  if (!qty && fallbackQty > 0) {
    qty = Number(fallbackQty);
  }

  const explicitVal = Number(inv.totalValue ?? inv.totalAmount ?? meta?.totalValue ?? 0);
  if (explicitVal > 0) val = explicitVal;
  else if (!val && fallbackVal > 0) val = Number(fallbackVal);

  return { quantity: qty, value: val };
}

export function computeDualInvoiceComparison({ pi, ci, policy, fallbackQty = 0, fallbackVal = 0 }) {
  const depositPercent = Number(policy?.depositPercent || 30);
  const tolerancePercent = Number(policy?.tolerancePercent ?? 10);

  const piM = pi ? extractInvoiceMetrics(pi, fallbackQty, fallbackVal) : null;
  const ciM = ci ? extractInvoiceMetrics(ci, fallbackQty, fallbackVal) : null;

  const depositAmount = piM ? (piM.value * depositPercent) / 100 : 0;
  const balanceAmount = ciM ? Math.max(0, ciM.value - depositAmount) : (piM ? Math.max(0, piM.value - depositAmount) : 0);

  if (!piM || !ciM) {
    return {
      hasBoth: false,
      pi: piM,
      ci: ciM,
      depositPercent,
      tolerancePercent,
      depositAmount,
      balanceAmount,
      qtyDiff: 0,
      qtyDiffPct: 0,
      valDiff: 0,
      valDiffPct: 0,
      qtyExceeded: false,
      valExceeded: false,
      isWithinTolerance: true
    };
  }

  const qtyDiff = ciM.quantity - piM.quantity;
  const qtyDiffPct = piM.quantity > 0 ? (qtyDiff / piM.quantity) * 100 : 0;

  const valDiff = ciM.value - piM.value;
  const valDiffPct = piM.value > 0 ? (valDiff / piM.value) * 100 : 0;

  const qtyExceeded = Math.abs(qtyDiffPct) > tolerancePercent + 1e-6;
  const valExceeded = Math.abs(valDiffPct) > tolerancePercent + 1e-6;

  return {
    hasBoth: true,
    pi: piM,
    ci: ciM,
    depositPercent,
    tolerancePercent,
    depositAmount,
    balanceAmount,
    qtyDiff,
    qtyDiffPct,
    valDiff,
    valDiffPct,
    qtyExceeded,
    valExceeded,
    isWithinTolerance: !qtyExceeded && !valExceeded
  };
}

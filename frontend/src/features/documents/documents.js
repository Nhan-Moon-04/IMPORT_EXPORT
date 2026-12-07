/**
 * IMEX N — Kho Chứng Từ Bổ Trợ: Bảo Hiểm Hàng Hóa, Tàu Biển, Giám Định & Thuế (/documents)
 * Built on Canonical Master Data Workspace (.uwx-*) & Dedicated documents.css (.dcv-*).
 *
 * STRICT SCOPE RULE:
 * This vault ONLY stores and displays supplementary / auxiliary trade & logistics files
 * (Cargo/Marine Insurance, Vessel/Booking/Arrival Notice/D-O/VGM, SGS/COA/Lab Test,
 * GRS/TC, Oeko-Tex, Fumigation, Tax/CBPG Receipts, Bank Swift, and Correspondence).
 * Core 5 trade modules (Sales Contract, Commercial Invoice, Packing List, B/L, C/O)
 * are strictly excluded and managed in their own dedicated modules.
 */
import { api, toast, showToast, openModal, closeModal, showConfirm, API_BASE, getToken } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';

const notify = (msg, type = 'info') => {
  if (typeof toast === 'function') toast(msg, type);
  else if (typeof showToast === 'function') showToast(msg, type);
};

const MIN_VISIBLE_COLS = 4;
const COL_STORAGE_KEY = 'xnk_doc_vault_cols_v1';

// Core 5 Trade Modules strictly excluded from this vault
const EXCLUDED_CORE_CATEGORIES = new Set([
  'Contract',
  'SalesContract',
  'PurchaseOrder',
  'SalesOrder',
  'CommercialInvoice',
  'ProformaInvoice',
  'PackingList',
  'BillOfLading',
  'CertificateOfOrigin'
]);

const EXCLUDED_ENTITY_TYPES = new Set([
  'Invoice',
  'CommercialInvoice',
  'SalesContract',
  'Contract',
  'PackingList',
  'BillOfLading',
  'CertificateOfOrigin',
  'CustomsDeclaration'
]);

/**
 * Supplementary Document Catalog mapped cleanly onto Backend DocumentCategory Enum:
 * - InsuranceCertificate (15)
 * - BookingConfirmation (5)
 * - InspectionCertificate (10)
 * - TestReport (11)
 * - GRS_TC (12)
 * - OekoTex (13)
 * - FumigationCertificate (14)
 * - TaxPayment (9)
 * - CustomsDeclaration (8)
 * - Correspondence (17) -> Used instead of 'Other' on upload so backend never mis-sniffs filenames!
 */
const SUPP_SUBTYPES = [
  // 1. INSURANCE (Bảo hiểm hàng hóa / Hàng hải)
  {
    code: 'INS_POLICY',
    backendCategory: 'InsuranceCertificate',
    group: 'INSURANCE',
    pillClass: 'is-insurance',
    icon: 'shield-check',
    shortLabel: 'Đơn bảo hiểm hàng hóa',
    label: 'Đơn / Chứng thư Bảo hiểm hàng hải (Cargo Insurance Policy)'
  },
  {
    code: 'INS_ENDORS',
    backendCategory: 'InsuranceCertificate',
    group: 'INSURANCE',
    pillClass: 'is-insurance',
    icon: 'shield-alert',
    shortLabel: 'Sửa đổi / Giám định BH',
    label: 'Phụ lục sửa đổi BH / Biên bản giám định tổn thất (Survey Report)'
  },

  // 2. VESSEL & SHIPPING (Chứng từ Tàu biển & Lịch vận tải)
  {
    code: 'VES_BOOKING',
    backendCategory: 'BookingConfirmation',
    group: 'VESSEL',
    pillClass: 'is-vessel',
    icon: 'ship',
    shortLabel: 'Booking / Lịch tàu',
    label: 'Booking Confirmation / Xác nhận lịch tàu & chỗ'
  },
  {
    code: 'VES_AN_DO',
    backendCategory: 'BookingConfirmation',
    group: 'VESSEL',
    pillClass: 'is-vessel',
    icon: 'anchor',
    shortLabel: 'Arrival Notice / D-O',
    label: 'Thông báo hàng đến (A/N) & Lệnh giao hàng (D/O)'
  },
  {
    code: 'VES_CERT_VGM',
    backendCategory: 'BookingConfirmation',
    group: 'VESSEL',
    pillClass: 'is-vessel',
    icon: 'container',
    shortLabel: 'Chứng nhận tàu / VGM',
    label: 'Chứng nhận tàu biển (Vessel Cert) / Phiếu cân VGM / Điện Telex'
  },

  // 3. QUALITY, LAB & SUSTAINABILITY (Giám định, Lab sợi & Chứng chỉ)
  {
    code: 'QLT_SGS',
    backendCategory: 'InspectionCertificate',
    group: 'QUALITY',
    pillClass: 'is-quality',
    icon: 'file-check-2',
    shortLabel: 'Giám định SGS / COA',
    label: 'Chứng thư giám định số lượng & chất lượng (SGS / Vinacontrol / COA)'
  },
  {
    code: 'QLT_LAB',
    backendCategory: 'TestReport',
    group: 'QUALITY',
    pillClass: 'is-quality',
    icon: 'flask-conical',
    shortLabel: 'Test kỹ thuật sợi',
    label: 'Phiếu kết quả thử nghiệm chỉ tiêu sợi (Yarn Lab / Mill Test)'
  },
  {
    code: 'QLT_GRS',
    backendCategory: 'GRS_TC',
    group: 'QUALITY',
    pillClass: 'is-quality',
    icon: 'recycle',
    shortLabel: 'Chứng chỉ GRS / TC',
    label: 'Chứng chỉ sợi tái chế GRS / Transaction Certificate (TC)'
  },
  {
    code: 'QLT_OEKO',
    backendCategory: 'OekoTex',
    group: 'QUALITY',
    pillClass: 'is-quality',
    icon: 'Sparkles',
    shortLabel: 'Oeko-Tex 100',
    label: 'Chứng nhận sinh thái dệt may Oeko-Tex Standard 100'
  },
  {
    code: 'QLT_FUMIG',
    backendCategory: 'FumigationCertificate',
    group: 'QUALITY',
    pillClass: 'is-quality',
    icon: 'leaf',
    shortLabel: 'Khử trùng / Kiểm dịch',
    label: 'Chứng thư Khử trùng / Kiểm dịch thực vật (Fumigation / Phyto)'
  },

  // 4. TAX, BANKING & CUSTOMS SUPPORT (Thuế, Ngân hàng & HQ bổ trợ)
  {
    code: 'TAX_SWIFT',
    backendCategory: 'TaxPayment',
    group: 'TAX_CUSTOMS',
    pillClass: 'is-tax',
    icon: 'landmark',
    shortLabel: 'Nộp thuế / Điện Swift',
    label: 'Giấy nộp tiền Thuế XNK - CBPG / Điện TT Ngân hàng (Swift MT103 / L-C)'
  },
  {
    code: 'CUS_SUPPORT',
    backendCategory: 'CustomsDeclaration',
    group: 'TAX_CUSTOMS',
    pillClass: 'is-tax',
    icon: 'shield',
    shortLabel: 'Hồ sơ HQ bổ trợ / CBPG',
    label: 'Chứng nhận Nhà sản xuất (Mill Cert CBPG) & Hồ sơ Hải quan bổ trợ'
  },

  // 5. OTHER SUPPLEMENTARY (Công văn, Thư tín & Chứng từ bổ trợ khác)
  {
    code: 'OTH_SUPP',
    backendCategory: 'Correspondence',
    group: 'OTHER',
    pillClass: 'is-other',
    icon: 'folder-open',
    shortLabel: 'Chứng từ bổ trợ khác',
    label: 'Công văn giải trình, Thư tín hãng tàu / bảo hiểm & Chứng từ khác'
  }
];

const DEFAULT_COLUMNS = [
  { key: 'fileName',     label: 'Tệp chứng từ & Số hiệu',   visible: true,  sortable: true,  minWidth: '255px' },
  { key: 'category',     label: 'Phân loại nghiệp vụ',      visible: true,  sortable: true,  width: '195px' },
  { key: 'shipmentCode', label: 'Lô hàng liên kết',         visible: true,  sortable: true,  width: '148px' },
  { key: 'issuer',       label: 'Đơn vị phát hành / Đối tác', visible: true, sortable: true, minWidth: '175px' },
  { key: 'issueDate',    label: 'Ngày chứng từ',            visible: true,  sortable: true,  width: '112px' },
  { key: 'fileSize',     label: 'Dung lượng',               visible: true,  sortable: true,  width: '100px' },
  { key: 'uploadDate',   label: 'Ngày tải lên',             visible: true,  sortable: true,  width: '110px' },
  { key: 'note',         label: 'Ghi chú chi tiết',         visible: true,  sortable: false, minWidth: '180px' }
];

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

function loadSavedCols() {
  try {
    const raw = localStorage.getItem(COL_STORAGE_KEY);
    if (!raw) return DEFAULT_COLUMNS.map(c => ({ ...c }));
    const saved = JSON.parse(raw);
    const loaded = DEFAULT_COLUMNS.map(c => ({
      ...c,
      visible: typeof saved[c.key] === 'boolean' ? saved[c.key] : c.visible
    }));
    if (loaded.filter(c => c.visible).length < MIN_VISIBLE_COLS) {
      return DEFAULT_COLUMNS.map(c => ({ ...c }));
    }
    return loaded;
  } catch {
    return DEFAULT_COLUMNS.map(c => ({ ...c }));
  }
}

function saveCols(cols) {
  try {
    const map = {};
    cols.forEach(c => { map[c.key] = c.visible; });
    localStorage.setItem(COL_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

function formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (!b) return '—';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function toLocalYmd(val) {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return val.trim();
  if (typeof val === 'string' && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(val.trim())) {
    const [dd, mm, yyyy] = val.trim().split('/');
    return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function fmtDate(val) {
  if (!val) return '—';
  if (typeof val === 'string' && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(val.trim())) return val.trim();
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function getSortSVG(activeCol, activeDir, colKey) {
  if (activeCol !== colKey) {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`;
  }
  return activeDir === 'asc'
    ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m18 15-6-6-6 6"/></svg>`
    : `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m6 9 6 6 6-6"/></svg>`;
}

/**
 * Checks if a filename strongly looks like one of the 5 excluded core modules
 * (Sales Contract, Commercial Invoice, Packing List, B/L, C/O) and NOT supplementary.
 */
function detectCoreModuleFromFilename(fileName = '') {
  const fn = String(fileName || '').toLowerCase();
  // First check if filename explicitly mentions supplementary keywords (e.g. "Insurance_Invoice.pdf" IS supplementary!)
  const hasSuppHint = /(insurance|bao[\s_-]?hiem|cargo[\s_-]?policy|survey|booking|arrival|a[\/_-]?n|d[\/_-]?o|delivery[\s_-]?order|vgm|vessel|telex|sgs|coa|vinacontrol|inspection|kiem[\s_-]?dinh|test[\s_-]?report|mill[\s_-]?test|grs|oeko|fumig|khu[\s_-]?trung|phyto|swift|mt103|nop[\s_-]?thue|tax[\s_-]?receipt)/.test(fn);
  if (hasSuppHint) return null;

  if (fn.includes('sales contract') || fn.includes('hop dong') || /(^|[^a-z])sc[\/_-]?\d/.test(fn) || fn.includes('contract')) {
    return { tab: 'sales-contracts', name: 'Hợp đồng ngoại thương (Sales Contract)' };
  }
  if (fn.includes('commercial invoice') || fn.includes('invoice') || /(^|[^a-z])inv[\/_-]?\d/.test(fn)) {
    return { tab: 'invoices', name: 'Hóa đơn thương mại (Commercial Invoice)' };
  }
  if (fn.includes('packing list') || fn.includes('packing') || /(^|[^a-z])pkl[\/_-]?\d/.test(fn)) {
    return { tab: 'packing-lists', name: 'Phiếu đóng gói (Packing List)' };
  }
  if (fn.includes('bill of lading') || /(^|[^a-z])b[\/_-]?l([^a-z]|$)/.test(fn)) {
    return { tab: 'bill-of-lading', name: 'Vận đơn đường biển (Bill of Lading - B/L)' };
  }
  if (fn.includes('certificate of origin') || /(^|[^a-z])c[\/_-]?o([^a-z]|$)/.test(fn) || /form[\s_-]?(e|d|ak|vk|aj|vj|rcep|cptpp|eur)/.test(fn)) {
    return { tab: 'certificate-of-origin', name: 'Chứng nhận xuất xứ (C/O)' };
  }
  return null;
}

/**
 * Strict filter: returns TRUE if the document belongs to the 5 excluded core modules
 * and MUST NOT appear in /documents.
 */
function isExcludedCoreDocument(doc) {
  if (!doc) return true;
  const cat = String(doc.category || '').trim();
  const ent = String(doc.entityType || '').trim();

  if (EXCLUDED_CORE_CATEGORIES.has(cat)) return true;
  if (EXCLUDED_ENTITY_TYPES.has(ent)) return true;

  // Legacy 'Other' without structured supplementary prefix: check filename
  if ((cat === 'Other' || !cat) && !String(doc.description || '').trim().startsWith('[')) {
    const fName = doc.originalFileName || doc.fileName || '';
    if (detectCoreModuleFromFilename(fName)) return true;
  }

  return false;
}

/**
 * Resolves category metadata & parses structured description:
 * Format encoded on upload: "[SubLabel] | Số CT: ... | Đơn vị: ... | Ngày: dd/mm/yyyy | Ghi chú"
 */
function resolveDocumentMeta(doc) {
  const cat = String(doc?.category || 'Correspondence');
  const fName = String(doc?.originalFileName || doc?.fileName || '');
  const rawDesc = String(doc?.description || '').trim();

  let subLabel = '';
  let refNo = '';
  let issuer = '';
  let issueDate = '';
  let noteParts = [];

  if (rawDesc) {
    const parts = rawDesc.split('|').map(s => s.trim()).filter(Boolean);
    parts.forEach((p, idx) => {
      const mBracket = idx === 0 && p.match(/^\[(.+)\]$/);
      if (mBracket) {
        subLabel = mBracket[1].trim();
        return;
      }
      if (/^(số\s*ct|số\s*hiệu|no\.?|policy|booking)\s*:/i.test(p)) {
        refNo = p.replace(/^[^:]+:\s*/i, '').trim();
        return;
      }
      if (/^(đơn\s*vị|hãng|tổ\s*chức|issuer)\s*:/i.test(p)) {
        issuer = p.replace(/^[^:]+:\s*/i, '').trim();
        return;
      }
      if (/^(ngày(\s*cấp|\s*ct)?|date)\s*:/i.test(p)) {
        issueDate = p.replace(/^[^:]+:\s*/i, '').trim();
        return;
      }
      noteParts.push(p);
    });
  }

  // Match subtype definition
  let matchedDef = null;
  if (subLabel) {
    matchedDef = SUPP_SUBTYPES.find(s => s.shortLabel.toLowerCase() === subLabel.toLowerCase());
  }
  if (!matchedDef) {
    const fn = fName.toLowerCase();
    if (cat === 'InsuranceCertificate' || cat === 'Insurance') {
      matchedDef = (fn.includes('survey') || fn.includes('ton that') || fn.includes('endorse'))
        ? SUPP_SUBTYPES.find(s => s.code === 'INS_ENDORS')
        : SUPP_SUBTYPES.find(s => s.code === 'INS_POLICY');
    } else if (cat === 'BookingConfirmation') {
      if (fn.includes('arrival') || fn.includes('a_n') || fn.includes('d_o') || fn.includes('delivery')) {
        matchedDef = SUPP_SUBTYPES.find(s => s.code === 'VES_AN_DO');
      } else if (fn.includes('vgm') || fn.includes('vessel') || fn.includes('telex')) {
        matchedDef = SUPP_SUBTYPES.find(s => s.code === 'VES_CERT_VGM');
      } else {
        matchedDef = SUPP_SUBTYPES.find(s => s.code === 'VES_BOOKING');
      }
    } else if (cat === 'InspectionCertificate') {
      matchedDef = SUPP_SUBTYPES.find(s => s.code === 'QLT_SGS');
    } else if (cat === 'TestReport') {
      matchedDef = SUPP_SUBTYPES.find(s => s.code === 'QLT_LAB');
    } else if (cat === 'GRS_TC') {
      matchedDef = SUPP_SUBTYPES.find(s => s.code === 'QLT_GRS');
    } else if (cat === 'OekoTex') {
      matchedDef = SUPP_SUBTYPES.find(s => s.code === 'QLT_OEKO');
    } else if (cat === 'FumigationCertificate') {
      matchedDef = SUPP_SUBTYPES.find(s => s.code === 'QLT_FUMIG');
    } else if (cat === 'TaxPayment') {
      matchedDef = SUPP_SUBTYPES.find(s => s.code === 'TAX_SWIFT');
    } else if (cat === 'CustomsDeclaration') {
      matchedDef = SUPP_SUBTYPES.find(s => s.code === 'CUS_SUPPORT');
    } else {
      // Check filename hints for legacy 'Other' / 'Correspondence' / 'Email'
      if (/(insurance|bao[\s_-]?hiem|policy|pvi|baoviet|pti)/.test(fn)) {
        matchedDef = SUPP_SUBTYPES.find(s => s.code === 'INS_POLICY');
      } else if (/(arrival|a[\/_-]?n|d[\/_-]?o|delivery[\s_-]?order)/.test(fn)) {
        matchedDef = SUPP_SUBTYPES.find(s => s.code === 'VES_AN_DO');
      } else if (/(booking|vessel|vgm|telex|sitc|maersk|cosco|evergreen|wanhai)/.test(fn)) {
        matchedDef = SUPP_SUBTYPES.find(s => s.code === 'VES_BOOKING');
      } else if (/(sgs|coa|vinacontrol|inspection|kiem[\s_-]?dinh)/.test(fn)) {
        matchedDef = SUPP_SUBTYPES.find(s => s.code === 'QLT_SGS');
      } else if (/(grs|transaction[\s_-]?cert)/.test(fn)) {
        matchedDef = SUPP_SUBTYPES.find(s => s.code === 'QLT_GRS');
      } else if (/(oeko)/.test(fn)) {
        matchedDef = SUPP_SUBTYPES.find(s => s.code === 'QLT_OEKO');
      } else if (/(fumig|khu[\s_-]?trung|phyto)/.test(fn)) {
        matchedDef = SUPP_SUBTYPES.find(s => s.code === 'QLT_FUMIG');
      } else if (/(swift|mt103|nop[\s_-]?thue|tax)/.test(fn)) {
        matchedDef = SUPP_SUBTYPES.find(s => s.code === 'TAX_SWIFT');
      } else {
        matchedDef = SUPP_SUBTYPES.find(s => s.code === 'OTH_SUPP');
      }
    }
  }

  const def = matchedDef || SUPP_SUBTYPES[SUPP_SUBTYPES.length - 1];
  const lucideIcon = def.icon === 'Sparkles' ? 'sparkles' : def.icon;

  return {
    code: def.code,
    group: def.group,
    pillClass: def.pillClass,
    icon: lucideIcon,
    displayLabel: subLabel || def.shortLabel,
    fullLabel: def.label,
    refNo,
    issuer,
    issueDate,
    issueYmd: toLocalYmd(issueDate),
    note: noteParts.join(' · ')
  };
}

function suggestSubTypeByFilename(fileName = '') {
  const fn = String(fileName || '').toLowerCase();
  if (/(survey|ton[\s_-]?that|endorse)/.test(fn)) return 'INS_ENDORS';
  if (/(insurance|bao[\s_-]?hiem|cargo[\s_-]?policy|policy|baoviet|pvi|pti|chubb|mitsui)/.test(fn)) return 'INS_POLICY';
  if (/(arrival|a[\/_-]?n|d[\/_-]?o|delivery[\s_-]?order|lenh[\s_-]?giao)/.test(fn)) return 'VES_AN_DO';
  if (/(vgm|vessel[\s_-]?cert|telex|surrender|seal)/.test(fn)) return 'VES_CERT_VGM';
  if (/(booking|bkg|lich[\s_-]?tau|sitc|maersk|cosco|evergreen|wan[\s_-]?hai|yang[\s_-]?ming|one[\s_-]?line|cma)/.test(fn)) return 'VES_BOOKING';
  if (/(grs|transaction[\s_-]?cert)/.test(fn)) return 'QLT_GRS';
  if (/(oeko)/.test(fn)) return 'QLT_OEKO';
  if (/(fumig|khu[\s_-]?trung|phyto|kiem[\s_-]?dich)/.test(fn)) return 'QLT_FUMIG';
  if (/(uster|lab|tenacity|test[\s_-]?report|mill[\s_-]?test)/.test(fn)) return 'QLT_LAB';
  if (/(sgs|coa|vinacontrol|inspection|giam[\s_-]?dinh|kiem[\s_-]?dinh)/.test(fn)) return 'QLT_SGS';
  if (/(swift|mt103|nop[\s_-]?thue|tax|bien[\s_-]?lai|l[\/_-]?c)/.test(fn)) return 'TAX_SWIFT';
  if (/(cbpg|mill[\s_-]?cert|hai[\s_-]?quan|customs)/.test(fn)) return 'CUS_SUPPORT';
  return 'INS_POLICY';
}

function getFileFormatInfo(doc) {
  const fName = doc?.originalFileName || doc?.fileName || '';
  const rawExt = String(doc?.fileType || (fName.includes('.') ? fName.split('.').pop() : '') || '')
    .replace(/^\./, '')
    .toLowerCase();

  if (rawExt === 'pdf') {
    return { ext: 'PDF', badgeClass: 'is-pdf', formatGroup: 'pdf', previewable: 'pdf' };
  }
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'].includes(rawExt)) {
    return { ext: rawExt.toUpperCase(), badgeClass: 'is-img', formatGroup: 'image', previewable: 'image' };
  }
  if (['xls', 'xlsx', 'csv'].includes(rawExt)) {
    return { ext: rawExt.toUpperCase(), badgeClass: 'is-xls', formatGroup: 'excel', previewable: null };
  }
  if (['doc', 'docx'].includes(rawExt)) {
    return { ext: rawExt.toUpperCase(), badgeClass: 'is-doc', formatGroup: 'word', previewable: null };
  }
  return { ext: (rawExt || 'FILE').slice(0, 5).toUpperCase(), badgeClass: '', formatGroup: 'other', previewable: null };
}

// ── Module State ─────────────────────────────────────────────────────────────
let rawSupplementaryDocs = [];
let allShipments = [];
let selectedDocIds = new Set();
let docCleanupFn = null;
let activePreviewBlobUrl = null;

const state = {
  keyword: '',
  groupFilter: 'ALL',      // ALL | INSURANCE | VESSEL | QUALITY | TAX_CUSTOMS | OTHER
  subTypeFilter: 'ALL',    // ALL or SUPP_SUBTYPES[i].code
  shipmentFilter: '',      // '' | '__LINKED__' | '__UNLINKED__' | shipment.id
  formatFilter: 'ALL',     // ALL | pdf | image | excel | word
  dateFrom: '',
  dateTo: '',
  preset: '',
  sortCol: 'uploadDate',
  sortDir: 'desc',
  page: 1,
  pageSize: getMisaPageSize('xnk_documents_page_size', 20),
  cols: loadSavedCols()
};

function revokePreviewBlob() {
  if (activePreviewBlobUrl) {
    try { URL.revokeObjectURL(activePreviewBlobUrl); } catch {}
    activePreviewBlobUrl = null;
  }
}

// ── Entry Point: Render Supplementary Document Vault ─────────────────────────
export async function renderDocuments(container) {
  if (typeof docCleanupFn === 'function') {
    docCleanupFn();
    docCleanupFn = null;
  }
  revokePreviewBlob();

  selectedDocIds.clear();
  Object.assign(state, {
    keyword: '',
    groupFilter: 'ALL',
    subTypeFilter: 'ALL',
    shipmentFilter: '',
    formatFilter: 'ALL',
    dateFrom: '',
    dateTo: '',
    preset: '',
    sortCol: 'uploadDate',
    sortDir: 'desc',
    page: 1,
    cols: loadSavedCols()
  });

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- 1. PRIMARY COMMAND & SUPPLEMENTARY GROUP TOOLBAR -->
      <div class="uwx-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="dcvBtnUpload" class="uwx-btn uwx-btn-primary" title="Tải lên chứng từ Bảo hiểm, Tàu biển, Giám định, GRS, Thuế...">
            <i data-lucide="upload"></i>
            <span>Tải chứng từ lên</span>
          </button>

          <span id="dcvSelChip" class="uwx-sel-chip" style="display:none;">
            <span id="dcvSelText">1 đã chọn</span>
            <button type="button" id="dcvBtnClearSel" title="Bỏ chọn">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </span>

          <button type="button" id="dcvBtnZip" class="uwx-btn" disabled title="Nén và tải xuống các tệp chứng từ đã chọn (.zip)">
            <i data-lucide="folder-archive"></i>
            <span id="dcvZipText">Tải nén (.zip)</span>
          </button>

          <button type="button" id="dcvBtnDelete" class="uwx-btn uwx-btn-danger" disabled title="Xóa các tệp chứng từ bổ trợ đang chọn">
            <i data-lucide="trash-2"></i>
            <span>Xóa</span>
          </button>

          <span class="dcv-tb-sep" aria-hidden="true"></span>

          <div class="uwx-seg" id="dcvGroupSeg" role="group" aria-label="Nhóm chứng từ bổ trợ">
            <button type="button" class="uwx-seg-item active" data-group="ALL">Tất cả</button>
            <button type="button" class="uwx-seg-item" data-group="INSURANCE">Bảo hiểm</button>
            <button type="button" class="uwx-seg-item" data-group="VESSEL">Tàu &amp; Vận tải</button>
            <button type="button" class="uwx-seg-item" data-group="QUALITY">Giám định &amp; GRS</button>
            <button type="button" class="uwx-seg-item" data-group="TAX_CUSTOMS">Thuế &amp; NH</button>
            <button type="button" class="uwx-seg-item" data-group="OTHER">Khác</button>
          </div>
        </div>

        <div class="uwx-tb-right">
          <select id="dcvQuickSort" class="uwx-select" title="Sắp xếp danh sách chứng từ bổ trợ">
            <option value="uploadDate:desc">Mới tải lên nhất</option>
            <option value="uploadDate:asc">Cũ nhất trước</option>
            <option value="issueDate:desc">Ngày chứng từ mới nhất</option>
            <option value="fileSize:desc">Dung lượng lớn → nhỏ</option>
            <option value="fileName:asc">Tên tệp A → Z</option>
            <option value="shipmentCode:asc">Mã lô hàng A → Z</option>
          </select>

          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="dcvSearchInput" placeholder="Tìm tên tệp, số đơn BH, hãng tàu, mã lô..." autocomplete="off">
            <button type="button" id="dcvBtnClearSearch" class="uwx-search-clear" title="Xóa từ khóa">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <button type="button" id="dcvBtnExportExcel" class="uwx-btn" title="Xuất danh mục kho chứng từ bổ trợ ra Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span id="dcvExportText">Xuất Excel</span>
          </button>

          <button type="button" id="dcvBtnRefresh" class="uwx-btn uwx-btn-icon" title="Nạp lại kho chứng từ">
            <i data-lucide="refresh-cw"></i>
          </button>

          <div class="uwx-col-wrap" id="dcvColWrap">
            <button type="button" id="dcvBtnCols" class="uwx-btn uwx-btn-icon" title="Tùy chỉnh cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS} cột)">
              <i data-lucide="sliders-horizontal"></i>
            </button>
            <div class="uwx-col-popover" id="dcvColPopover">
              <div class="uwx-col-head">Cột hiển thị (tối thiểu ${MIN_VISIBLE_COLS})</div>
              <div class="uwx-col-list" id="dcvColList"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="dcvBtnResetCols">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="dcvBtnApplyCols">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. SECONDARY SUBTYPE, SHIPMENT, FORMAT & DATE RANGE SUBBAR -->
      <div class="uwx-subbar">
        <div class="uwx-subbar-left">
          <select id="dcvSubTypeSelect" class="uwx-select dcv-sub-select" title="Lọc chi tiết loại chứng từ bổ trợ">
            <option value="ALL">Mọi loại chứng từ bổ trợ</option>
            <optgroup label="Bảo hiểm hàng hóa">
              ${SUPP_SUBTYPES.filter(s => s.group === 'INSURANCE').map(s => `<option value="${s.code}">${esc(s.shortLabel)}</option>`).join('')}
            </optgroup>
            <optgroup label="Tàu biển &amp; Lịch vận tải">
              ${SUPP_SUBTYPES.filter(s => s.group === 'VESSEL').map(s => `<option value="${s.code}">${esc(s.shortLabel)}</option>`).join('')}
            </optgroup>
            <optgroup label="Giám định, Lab sợi &amp; Chứng chỉ">
              ${SUPP_SUBTYPES.filter(s => s.group === 'QUALITY').map(s => `<option value="${s.code}">${esc(s.shortLabel)}</option>`).join('')}
            </optgroup>
            <optgroup label="Thuế, Ngân hàng &amp; HQ bổ trợ">
              ${SUPP_SUBTYPES.filter(s => s.group === 'TAX_CUSTOMS').map(s => `<option value="${s.code}">${esc(s.shortLabel)}</option>`).join('')}
            </optgroup>
            <optgroup label="Khác">
              ${SUPP_SUBTYPES.filter(s => s.group === 'OTHER').map(s => `<option value="${s.code}">${esc(s.shortLabel)}</option>`).join('')}
            </optgroup>
          </select>

          <select id="dcvShipmentSelect" class="uwx-select dcv-sub-select" title="Lọc theo Lô hàng liên kết">
            <option value="">Tất cả lô hàng &amp; chứng từ chung</option>
          </select>

          <select id="dcvFormatSelect" class="uwx-select dcv-sub-select" title="Lọc theo định dạng tệp">
            <option value="ALL">Mọi định dạng</option>
            <option value="pdf">Tệp PDF (.pdf)</option>
            <option value="image">Ảnh Scan (.jpg, .png, .webp)</option>
            <option value="excel">Bảng tính Excel (.xlsx, .xls)</option>
            <option value="word">Tài liệu Word (.docx, .doc)</option>
          </select>

          <div class="uwx-date-range dcv-date-range" id="dcvDateRangeBox" title="Khoảng ngày tải lên / ngày chứng từ">
            <i data-lucide="calendar"></i>
            <input type="date" id="dcvDateFrom" class="uwx-date-input" aria-label="Từ ngày">
            <span class="uwx-date-sep">→</span>
            <input type="date" id="dcvDateTo" class="uwx-date-input" aria-label="Đến ngày">
          </div>

          <button type="button" class="uwx-preset-chip" data-preset="month">Tháng này</button>
          <button type="button" class="uwx-preset-chip" data-preset="quarter">Quý này</button>
          <button type="button" class="uwx-preset-chip" data-preset="year">Năm nay</button>
        </div>

        <div class="uwx-subbar-right">
          <span id="dcvDateMeta" class="dcv-date-meta" title="Kho này chuyên lưu chứng từ Bảo hiểm, Tàu biển, Giám định, GRS, Thuế... (Không bao gồm C/O, Invoice, Hợp đồng, Packing List, B/L)">
            Kho chứng từ bổ trợ (trừ C/O, Inv, SC, PL, B/L)
          </span>

          <button type="button" id="dcvBtnResetFilters" class="uwx-btn uwx-btn-xs" style="display:none;">
            <i data-lucide="rotate-ccw"></i>
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      <!-- 3. FULL-HEIGHT SCROLLABLE DATA GRID -->
      <div class="uwx-table-scroll" id="dcvTableScroll">
        <table class="uwx-table dcv-table" id="dcvTable">
          <thead id="dcvThead"></thead>
          <tbody id="dcvTbody">
            <tr>
              <td colspan="10" class="uwx-empty-cell">
                <div class="uwx-empty-box">
                  <div class="spinner"></div>
                  <span class="uwx-empty-sub">Đang nạp kho chứng từ bổ trợ (Bảo hiểm, Tàu biển, Giám định...)...</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 4. QUIET SINGLE-LINE LEDGER SUMMARY BAR -->
      <div class="uwx-ledger-foot" id="dcvLedgerFoot"></div>

      <!-- 5. PAGINATION BAR -->
      <div id="dcvPaginationBar"></div>
    </div>
  `;

  refreshIcons();
  bindEvents();
  await loadVaultData();
}

// ── Data Loading & Row Hydration ─────────────────────────────────────────────
async function loadVaultData() {
  const tbody = document.getElementById('dcvTbody');
  try {
    const [docRes, shpRes] = await Promise.all([
      api.get('/api/documents?pageSize=500'),
      api.get('/api/shipments?pageSize=500')
    ]);

    const rawAllDocs = docRes?.data?.items || docRes?.data || [];
    allShipments = shpRes?.data?.items || shpRes?.data || [];

    // Strictly exclude core 5 modules (Sales Contract, Invoice, Packing List, B/L, C/O)
    rawSupplementaryDocs = rawAllDocs.filter(d => !isExcludedCoreDocument(d));

    const validIds = new Set(rawSupplementaryDocs.map(d => String(d.id)));
    for (const id of Array.from(selectedDocIds)) {
      if (!validIds.has(String(id))) selectedDocIds.delete(id);
    }

    populateShipmentFilterOptions();
    renderAll();
  } catch {
    if (tbody) {
      tbody.innerHTML = `
        <tr>
          <td colspan="10" class="uwx-empty-cell" style="color:var(--amis-red);">
            Không thể tải dữ liệu kho chứng từ bổ trợ. Vui lòng thử lại.
          </td>
        </tr>
      `;
    }
  }
}

function buildEnrichedRows() {
  const shpMap = new Map(allShipments.map(s => [String(s.id).toLowerCase(), s]));

  return rawSupplementaryDocs.map(doc => {
    const sid = doc.shipmentId ? String(doc.shipmentId).toLowerCase() : '';
    const shp = sid ? (shpMap.get(sid) || null) : null;
    const meta = resolveDocumentMeta(doc);
    const fmt = getFileFormatInfo(doc);
    const fileName = doc.originalFileName || doc.fileName || 'Document';
    const uploadYmd = toLocalYmd(doc.createdAt);
    const partnerFallback = shp?.supplierName || shp?.customerName || '';

    return {
      id: String(doc.id),
      doc,
      shipment: shp,
      meta,
      fmt,
      fileName,
      shipmentCode: shp?.shipmentCode || doc.shipmentCode || '',
      shipmentType: shp?.type || '',
      issuerDisplay: meta.issuer || partnerFallback || '',
      uploadYmd,
      effectiveYmd: meta.issueYmd || uploadYmd,
      fileSize: Number(doc.fileSize || 0),
      uploadTs: new Date(doc.createdAt || 0).getTime(),
      issueTs: meta.issueYmd ? new Date(meta.issueYmd).getTime() : new Date(doc.createdAt || 0).getTime()
    };
  });
}

function populateShipmentFilterOptions() {
  const sel = document.getElementById('dcvShipmentSelect');
  if (!sel) return;
  const prev = state.shipmentFilter;

  const shpMap = new Map(allShipments.map(s => [String(s.id).toLowerCase(), s]));
  const usedShipmentIds = Array.from(
    new Set(rawSupplementaryDocs.map(d => d.shipmentId && String(d.shipmentId).toLowerCase()).filter(Boolean))
  );

  const shpOptions = usedShipmentIds
    .map(sid => shpMap.get(sid))
    .filter(Boolean)
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .map(s => `<option value="${esc(s.id)}">${esc(s.shipmentCode)} (${s.type === 'Export' ? 'Xuất' : 'Nhập'})</option>`)
    .join('');

  sel.innerHTML = `
    <option value="">Tất cả lô hàng &amp; chứng từ chung</option>
    <option value="__LINKED__">Đã gắn với lô hàng</option>
    <option value="__UNLINKED__">Chứng từ chung (chưa gắn lô)</option>
    ${shpOptions ? `<optgroup label="Theo mã lô hàng">${shpOptions}</optgroup>` : ''}
  `;
  sel.value = prev;
  if (sel.value !== prev) {
    state.shipmentFilter = '';
    sel.value = '';
  }
}

function getFilteredSortedRows() {
  const rows = buildEnrichedRows();
  const kw = state.keyword.trim().toLowerCase();
  const hasInvalidDateRange = Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo);

  const filtered = rows.filter(r => {
    if (state.groupFilter !== 'ALL' && r.meta.group !== state.groupFilter) return false;
    if (state.subTypeFilter !== 'ALL' && r.meta.code !== state.subTypeFilter) return false;

    if (state.shipmentFilter === '__LINKED__' && !r.doc.shipmentId) return false;
    if (state.shipmentFilter === '__UNLINKED__' && r.doc.shipmentId) return false;
    if (state.shipmentFilter && state.shipmentFilter !== '__LINKED__' && state.shipmentFilter !== '__UNLINKED__') {
      if (String(r.doc.shipmentId || '').toLowerCase() !== state.shipmentFilter.toLowerCase()) return false;
    }

    if (state.formatFilter !== 'ALL' && r.fmt.formatGroup !== state.formatFilter) return false;

    if (!hasInvalidDateRange) {
      if (state.dateFrom && (!r.effectiveYmd || r.effectiveYmd < state.dateFrom)) return false;
      if (state.dateTo && (!r.effectiveYmd || r.effectiveYmd > state.dateTo)) return false;
    }

    if (kw) {
      const hay = [
        r.fileName,
        r.meta.displayLabel,
        r.meta.refNo,
        r.meta.issuer,
        r.meta.note,
        r.doc.description,
        r.shipmentCode,
        r.issuerDisplay,
        r.doc.uploadedByName
      ].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(kw)) return false;
    }

    return true;
  });

  const dir = state.sortDir === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    switch (state.sortCol) {
      case 'fileName':
        return a.fileName.localeCompare(b.fileName, 'vi') * dir;
      case 'category':
        return a.meta.displayLabel.localeCompare(b.meta.displayLabel, 'vi') * dir;
      case 'shipmentCode':
        return (a.shipmentCode || 'zzz').localeCompare(b.shipmentCode || 'zzz', 'vi') * dir;
      case 'issuer':
        return (a.issuerDisplay || 'zzz').localeCompare(b.issuerDisplay || 'zzz', 'vi') * dir;
      case 'issueDate':
        return (a.issueTs - b.issueTs) * dir;
      case 'fileSize':
        return (a.fileSize - b.fileSize) * dir;
      case 'uploadDate':
      default:
        return (a.uploadTs - b.uploadTs) * dir;
    }
  });

  return filtered;
}

// ── Rendering Pipeline ───────────────────────────────────────────────────────
function renderAll() {
  const rows = getFilteredSortedRows();
  syncFilterMetaUI();
  renderHeader();
  renderTable(rows);
  renderLedgerSummary(rows);
  syncToolbarSelection(rows);
}

function syncFilterMetaUI() {
  const metaEl = document.getElementById('dcvDateMeta');
  const resetBtn = document.getElementById('dcvBtnResetFilters');
  const clearSearchBtn = document.getElementById('dcvBtnClearSearch');
  const rangeBox = document.getElementById('dcvDateRangeBox');

  if (clearSearchBtn) {
    clearSearchBtn.style.display = state.keyword ? 'inline-flex' : 'none';
  }

  const invalidRange = Boolean(state.dateFrom && state.dateTo && state.dateFrom > state.dateTo);
  if (rangeBox) {
    rangeBox.style.borderColor = invalidRange ? 'var(--amis-red)' : '';
  }

  if (metaEl) {
    if (invalidRange) {
      metaEl.textContent = 'Từ ngày phải nhỏ hơn hoặc bằng Đến ngày';
      metaEl.classList.add('is-filtered');
      metaEl.style.color = 'var(--amis-red)';
    } else if (state.dateFrom || state.dateTo) {
      const f = state.dateFrom ? fmtDate(state.dateFrom) : '...';
      const t = state.dateTo ? fmtDate(state.dateTo) : '...';
      metaEl.textContent = `Kỳ lọc: ${f} → ${t}`;
      metaEl.classList.add('is-filtered');
      metaEl.style.color = '';
    } else {
      metaEl.textContent = 'Kho chứng từ bổ trợ (trừ C/O, Inv, SC, PL, B/L)';
      metaEl.classList.remove('is-filtered');
      metaEl.style.color = '';
    }
  }

  const isFiltered = Boolean(
    state.keyword ||
    state.groupFilter !== 'ALL' ||
    state.subTypeFilter !== 'ALL' ||
    state.shipmentFilter ||
    state.formatFilter !== 'ALL' ||
    state.dateFrom ||
    state.dateTo
  );
  if (resetBtn) {
    resetBtn.style.display = isFiltered ? 'inline-flex' : 'none';
  }

  document.querySelectorAll('.uwx-preset-chip').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-preset') === state.preset && Boolean(state.preset));
  });
}

function renderHeader() {
  const thead = document.getElementById('dcvThead');
  if (!thead) return;
  const visCols = state.cols.filter(c => c.visible);

  thead.innerHTML = `
    <tr>
      <th class="uwx-col-check">
        <input type="checkbox" id="dcvCheckAll" title="Chọn tất cả tệp trên trang này">
      </th>
      ${visCols.map(col => {
        const st = [
          col.width ? `width:${col.width};` : '',
          col.minWidth ? `min-width:${col.minWidth};` : '',
          col.key === 'fileSize' ? 'text-align:right;' : ''
        ].filter(Boolean).join(' ');
        return `
          <th class="${col.sortable ? 'is-sortable' : ''}" data-sort="${col.key}" style="${st}">
            <span class="uwx-th-content" style="${col.key === 'fileSize' ? 'justify-content:flex-end;' : ''}">
              <span>${esc(col.label)}</span>
              ${col.sortable ? `<span class="uwx-sort-ind ${state.sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(state.sortCol, state.sortDir, col.key)}</span>` : ''}
            </span>
          </th>
        `;
      }).join('')}
      <th class="uwx-col-actions dcv-col-actions">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll('th.is-sortable').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.getAttribute('data-sort');
      if (state.sortCol === col) {
        state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        state.sortCol = col;
        state.sortDir = (col === 'uploadDate' || col === 'issueDate' || col === 'fileSize') ? 'desc' : 'asc';
      }
      syncQuickSortDropdown();
      renderAll();
    });
  });
}

function syncQuickSortDropdown() {
  const qs = document.getElementById('dcvQuickSort');
  if (!qs) return;
  const pair = `${state.sortCol}:${state.sortDir}`;
  if (Array.from(qs.options).some(o => o.value === pair)) {
    qs.value = pair;
  }
}

function renderTable(rows) {
  const tbody = document.getElementById('dcvTbody');
  if (!tbody) return;

  const visCols = state.cols.filter(c => c.visible);
  const sliced = sliceMisaPage(rows, state.page, state.pageSize);
  state.page = sliced.page;

  if (sliced.total === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${visCols.length + 2}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="shield-check" style="width:28px;height:28px;opacity:0.45;"></i>
            <span class="uwx-empty-title">Chưa có chứng từ bổ trợ nào phù hợp</span>
            <span class="uwx-empty-sub">
              Nhấn <strong>"Tải chứng từ lên"</strong> để lưu Đơn bảo hiểm hàng hóa, Booking/Lệnh D-O hãng tàu, Giám định SGS, GRS, Khử trùng hoặc Biên lai thuế.
            </span>
          </div>
        </td>
      </tr>
    `;
    refreshIcons();
    renderMisaPagination('dcvPaginationBar', {
      total: 0,
      page: 1,
      pageSize: state.pageSize,
      storageKey: 'xnk_documents_page_size',
      label: 'chứng từ bổ trợ',
      scrollTarget: '#dcvTableScroll',
      onPageChange: (p) => { state.page = p; renderAll(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderAll(); }
    });
    return;
  }

  const pageItems = sliced.pageItems;

  tbody.innerHTML = pageItems.map(r => {
    const idSafe = esc(r.id);
    const isSel = selectedDocIds.has(r.id);
    const shp = r.shipment;
    const isLocked = shp?.status === 'Completed';

    const cellsHtml = visCols.map(col => {
      switch (col.key) {
        case 'fileName':
          return `
            <td>
              <div class="dcv-file-cell">
                <span class="dcv-ext-badge ${r.fmt.badgeClass}">${esc(r.fmt.ext)}</span>
                <div class="dcv-file-stack">
                  <button type="button" class="dcv-file-btn" data-preview-id="${idSafe}" title="Xem trước / Chi tiết ${esc(r.fileName)}">
                    ${esc(r.fileName)}
                  </button>
                  ${(r.meta.refNo || r.doc.uploadedByName) ? `
                    <div class="dcv-file-sub">
                      ${r.meta.refNo ? `<span class="dcv-ref-code" title="Số hiệu chứng từ / Số đơn BH / Số Booking">#${esc(r.meta.refNo)}</span>` : ''}
                      ${r.doc.uploadedByName ? `<span>· ${esc(r.doc.uploadedByName)}</span>` : ''}
                    </div>
                  ` : ''}
                </div>
              </div>
            </td>
          `;

        case 'category':
          return `
            <td>
              <span class="dcv-cat-pill ${r.meta.pillClass}" title="${esc(r.meta.fullLabel)}">
                <i data-lucide="${esc(r.meta.icon)}"></i>
                <span>${esc(r.meta.displayLabel)}</span>
              </span>
            </td>
          `;

        case 'shipmentCode':
          return `
            <td>
              ${shp
                ? `<button type="button" class="dcv-ship-pill" data-goto-ship="${esc(shp.id)}" title="Mở hồ sơ lô hàng ${esc(shp.shipmentCode)} (${shp.type === 'Export' ? 'Xuất khẩu' : 'Nhập khẩu'})">
                     <span>${esc(shp.shipmentCode)}</span>
                     <i data-lucide="arrow-up-right"></i>
                   </button>`
                : (r.shipmentCode
                    ? `<span class="dcv-ref-code">${esc(r.shipmentCode)}</span>`
                    : `<span style="font-size:11.5px; color:var(--text-muted);">Chứng từ chung</span>`)}
            </td>
          `;

        case 'issuer':
          return `
            <td>
              ${r.issuerDisplay
                ? `<div class="dcv-issuer-txt" title="${esc(r.issuerDisplay)}">${esc(r.issuerDisplay)}</div>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;

        case 'issueDate':
          return `<td><span class="dcv-date-txt">${esc(r.meta.issueDate ? fmtDate(r.meta.issueYmd || r.meta.issueDate) : '—')}</span></td>`;

        case 'fileSize':
          return `<td style="text-align:right;"><span class="dcv-size-txt">${formatBytes(r.fileSize)}</span></td>`;

        case 'uploadDate':
          return `<td><span class="dcv-date-txt">${r.doc.createdAt ? fmtDate(r.doc.createdAt) : '—'}</span></td>`;

        case 'note':
          return `
            <td>
              ${r.meta.note
                ? `<div class="dcv-note-cell" title="${esc(r.meta.note)}">${esc(r.meta.note)}</div>`
                : '<span class="uwx-muted-dash">—</span>'}
            </td>
          `;

        default:
          return `<td></td>`;
      }
    }).join('');

    const actionsHtml = `
      <div class="uwx-action-group">
        <button type="button" class="uwx-icon-btn" data-preview-id="${idSafe}" title="Xem trước &amp; Chi tiết chứng từ">
          <i data-lucide="eye"></i>
        </button>
        <button type="button" class="uwx-icon-btn" data-dl-id="${idSafe}" data-dl-name="${esc(r.fileName)}" title="Tải xuống tệp gốc">
          <i data-lucide="download"></i>
        </button>
        ${shp ? `
          <button type="button" class="uwx-icon-btn" data-goto-ship="${esc(shp.id)}" title="Mở hồ sơ lô hàng ${esc(shp.shipmentCode)}">
            <i data-lucide="external-link"></i>
          </button>
        ` : ''}
        ${!isLocked ? `
          <button type="button" class="uwx-icon-btn is-danger" data-del-id="${idSafe}" data-del-name="${esc(r.fileName)}" title="Xóa chứng từ">
            <i data-lucide="trash-2"></i>
          </button>
        ` : ''}
      </div>
    `;

    return `
      <tr data-doc-id="${idSafe}" class="dcv-main-row ${isSel ? 'is-selected' : ''}">
        <td class="uwx-col-check">
          <input type="checkbox" class="dcv-row-chk" value="${idSafe}" ${isSel ? 'checked' : ''}>
        </td>
        ${cellsHtml}
        <td class="uwx-col-actions dcv-col-actions">${actionsHtml}</td>
      </tr>
    `;
  }).join('');

  refreshIcons();

  // Bind CheckAll & Row Selection
  const chkAll = document.getElementById('dcvCheckAll');
  const syncChkAll = () => {
    if (!chkAll) return;
    chkAll.checked = pageItems.length > 0 && pageItems.every(r => selectedDocIds.has(r.id));
    chkAll.indeterminate = !chkAll.checked && pageItems.some(r => selectedDocIds.has(r.id));
  };
  syncChkAll();

  chkAll?.addEventListener('change', (e) => {
    const on = e.target.checked;
    pageItems.forEach(r => {
      if (on) selectedDocIds.add(r.id);
      else selectedDocIds.delete(r.id);
    });
    tbody.querySelectorAll('tr.dcv-main-row').forEach(tr => {
      const id = tr.getAttribute('data-doc-id');
      const sel = selectedDocIds.has(id);
      tr.classList.toggle('is-selected', sel);
      const cb = tr.querySelector('.dcv-row-chk');
      if (cb) cb.checked = sel;
    });
    syncChkAll();
    syncToolbarSelection(rows);
  });

  tbody.querySelectorAll('.dcv-row-chk').forEach(cb => {
    cb.addEventListener('click', e => e.stopPropagation());
    cb.addEventListener('change', () => {
      if (cb.checked) selectedDocIds.add(cb.value);
      else selectedDocIds.delete(cb.value);
      cb.closest('tr.dcv-main-row')?.classList.toggle('is-selected', cb.checked);
      syncChkAll();
      syncToolbarSelection(rows);
    });
  });

  // Row double-click opens inline preview drawer
  tbody.querySelectorAll('tr.dcv-main-row').forEach(tr => {
    tr.addEventListener('dblclick', (e) => {
      if (e.target.closest('button, a, input')) return;
      const id = tr.getAttribute('data-doc-id');
      const found = rows.find(x => x.id === id);
      if (found) openVaultPreviewDrawer(found);
    });
  });

  tbody.querySelectorAll('[data-preview-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-preview-id');
      const found = rows.find(x => x.id === id);
      if (found) openVaultPreviewDrawer(found);
    });
  });

  tbody.querySelectorAll('[data-dl-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      downloadVaultFile(btn.getAttribute('data-dl-id'), btn.getAttribute('data-dl-name'));
    });
  });

  tbody.querySelectorAll('[data-del-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteVaultFile(btn.getAttribute('data-del-id'), btn.getAttribute('data-del-name'));
    });
  });

  tbody.querySelectorAll('[data-goto-ship]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-goto-ship'));
    });
  });

  renderMisaPagination('dcvPaginationBar', {
    total: sliced.total,
    page: state.page,
    pageSize: state.pageSize,
    storageKey: 'xnk_documents_page_size',
    label: 'chứng từ bổ trợ',
    scrollTarget: '#dcvTableScroll',
    onPageChange: (p) => { state.page = p; renderAll(); },
    onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderAll(); }
  });
}

function renderLedgerSummary(rows) {
  const foot = document.getElementById('dcvLedgerFoot');
  if (!foot) return;

  const totalBytes = rows.reduce((sum, r) => sum + (r.fileSize || 0), 0);
  const insCnt = rows.filter(r => r.meta.group === 'INSURANCE').length;
  const vesCnt = rows.filter(r => r.meta.group === 'VESSEL').length;
  const qltCnt = rows.filter(r => r.meta.group === 'QUALITY').length;
  const taxOthCnt = rows.filter(r => r.meta.group === 'TAX_CUSTOMS' || r.meta.group === 'OTHER').length;

  foot.innerHTML = `
    <div class="uwx-ledger-metrics">
      <span class="uwx-ledger-metric">Tổng chứng từ bổ trợ: <strong>${rows.length}</strong> <span>(${formatBytes(totalBytes)})</span></span>
      <span class="uwx-ledger-metric is-out">Bảo hiểm: <strong>${insCnt}</strong></span>
      <span class="uwx-ledger-metric">Tàu &amp; Vận tải: <strong>${vesCnt}</strong></span>
      <span class="uwx-ledger-metric">Giám định &amp; GRS: <strong>${qltCnt}</strong></span>
      <span class="uwx-ledger-metric">Thuế &amp; Khác: <strong>${taxOthCnt}</strong></span>
    </div>
    <div style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp vào dòng để xem trước trực tiếp PDF / Ảnh scan</div>
  `;
}

function syncToolbarSelection(rows = []) {
  const count = selectedDocIds.size;
  const selectedRows = rows.filter(r => selectedDocIds.has(r.id));
  const deletableRows = selectedRows.filter(r => r.shipment?.status !== 'Completed');

  const selChip = document.getElementById('dcvSelChip');
  const selTxt = document.getElementById('dcvSelText');
  const zipBtn = document.getElementById('dcvBtnZip');
  const zipTxt = document.getElementById('dcvZipText');
  const delBtn = document.getElementById('dcvBtnDelete');
  const expTxt = document.getElementById('dcvExportText');

  if (selChip) selChip.style.display = count > 0 ? 'inline-flex' : 'none';
  if (selTxt) selTxt.textContent = `${count} đã chọn`;

  if (zipBtn) zipBtn.disabled = count === 0;
  if (zipTxt) zipTxt.textContent = count > 0 ? `Tải nén (${count})` : 'Tải nén (.zip)';

  if (delBtn) delBtn.disabled = deletableRows.length === 0;
  if (expTxt) expTxt.textContent = count > 0 ? `Xuất Excel (${count})` : 'Xuất Excel';
}

// ── Event Binding ────────────────────────────────────────────────────────────
function bindEvents() {
  // Primary Upload Button
  document.getElementById('dcvBtnUpload')?.addEventListener('click', () => {
    openUploadDocumentModal(null, () => loadVaultData());
  });

  // Clear Selection
  document.getElementById('dcvBtnClearSel')?.addEventListener('click', () => {
    selectedDocIds.clear();
    renderAll();
  });

  // Batch Download (.zip)
  document.getElementById('dcvBtnZip')?.addEventListener('click', () => {
    downloadSelectedAsZip();
  });

  // Batch Delete
  document.getElementById('dcvBtnDelete')?.addEventListener('click', async () => {
    const rows = getFilteredSortedRows();
    const targets = rows.filter(r => selectedDocIds.has(r.id) && r.shipment?.status !== 'Completed');
    if (targets.length === 0) return;

    const ok = await showConfirm({
      title: 'Xóa Chứng Từ Bổ Trợ Đã Chọn',
      message: `Bạn có chắc chắn muốn xóa ${targets.length} tệp chứng từ bổ trợ đang chọn khỏi kho không?`,
      type: 'danger',
      confirmText: `Xóa (${targets.length})`
    });
    if (!ok) return;

    let deleted = 0;
    for (const item of targets) {
      try {
        await api.delete(`/api/documents/${item.id}`);
        selectedDocIds.delete(item.id);
        deleted++;
      } catch {}
    }
    notify(`Đã xóa ${deleted}/${targets.length} tệp chứng từ bổ trợ`, 'success');
    await loadVaultData();
  });

  // Segmented Group Filter
  document.querySelectorAll('#dcvGroupSeg .uwx-seg-item').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#dcvGroupSeg .uwx-seg-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.groupFilter = btn.getAttribute('data-group') || 'ALL';
      state.page = 1;
      renderAll();
    });
  });

  // Quick Sort
  document.getElementById('dcvQuickSort')?.addEventListener('change', (e) => {
    const [col, dir] = String(e.target.value || 'uploadDate:desc').split(':');
    state.sortCol = col || 'uploadDate';
    state.sortDir = dir || 'desc';
    state.page = 1;
    renderAll();
  });

  // Search Input
  const searchIn = document.getElementById('dcvSearchInput');
  let docSearchTimer = null;
  searchIn?.addEventListener('input', () => {
    clearTimeout(docSearchTimer);
    docSearchTimer = setTimeout(() => {
      state.keyword = searchIn.value || '';
      state.page = 1;
      renderAll();
    }, 160);
  });

  document.getElementById('dcvBtnClearSearch')?.addEventListener('click', () => {
    if (searchIn) searchIn.value = '';
    state.keyword = '';
    state.page = 1;
    renderAll();
  });

  // Subbar Filters
  document.getElementById('dcvSubTypeSelect')?.addEventListener('change', (e) => {
    state.subTypeFilter = e.target.value || 'ALL';
    state.page = 1;
    renderAll();
  });

  document.getElementById('dcvShipmentSelect')?.addEventListener('change', (e) => {
    state.shipmentFilter = e.target.value || '';
    state.page = 1;
    renderAll();
  });

  document.getElementById('dcvFormatSelect')?.addEventListener('change', (e) => {
    state.formatFilter = e.target.value || 'ALL';
    state.page = 1;
    renderAll();
  });

  // Date Range & Presets
  const fromEl = document.getElementById('dcvDateFrom');
  const toEl = document.getElementById('dcvDateTo');

  fromEl?.addEventListener('change', () => {
    state.dateFrom = fromEl.value || '';
    state.preset = '';
    state.page = 1;
    renderAll();
  });

  toEl?.addEventListener('change', () => {
    state.dateTo = toEl.value || '';
    state.preset = '';
    state.page = 1;
    renderAll();
  });

  document.querySelectorAll('.uwx-preset-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.getAttribute('data-preset');
      if (state.preset === p) {
        state.preset = '';
        state.dateFrom = '';
        state.dateTo = '';
      } else {
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = now.getMonth();
        let start;
        let end;
        if (p === 'month') {
          start = new Date(yyyy, mm, 1);
          end = new Date(yyyy, mm + 1, 0);
        } else if (p === 'quarter') {
          const qStart = Math.floor(mm / 3) * 3;
          start = new Date(yyyy, qStart, 1);
          end = new Date(yyyy, qStart + 3, 0);
        } else {
          start = new Date(yyyy, 0, 1);
          end = new Date(yyyy, 11, 31);
        }
        state.preset = p;
        state.dateFrom = toLocalYmd(start);
        state.dateTo = toLocalYmd(end);
      }
      if (fromEl) fromEl.value = state.dateFrom;
      if (toEl) toEl.value = state.dateTo;
      state.page = 1;
      renderAll();
    });
  });

  // Reset Filters
  document.getElementById('dcvBtnResetFilters')?.addEventListener('click', () => {
    state.keyword = '';
    state.groupFilter = 'ALL';
    state.subTypeFilter = 'ALL';
    state.shipmentFilter = '';
    state.formatFilter = 'ALL';
    state.dateFrom = '';
    state.dateTo = '';
    state.preset = '';
    state.page = 1;

    if (searchIn) searchIn.value = '';
    const subSel = document.getElementById('dcvSubTypeSelect');
    const shpSel = document.getElementById('dcvShipmentSelect');
    const fmtSel = document.getElementById('dcvFormatSelect');
    if (subSel) subSel.value = 'ALL';
    if (shpSel) shpSel.value = '';
    if (fmtSel) fmtSel.value = 'ALL';
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';

    document.querySelectorAll('#dcvGroupSeg .uwx-seg-item').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-group') === 'ALL');
    });

    renderAll();
  });

  // Export Excel (.xlsx)
  document.getElementById('dcvBtnExportExcel')?.addEventListener('click', () => {
    exportVaultToExcel();
  });

  // Refresh
  document.getElementById('dcvBtnRefresh')?.addEventListener('click', async () => {
    await loadVaultData();
    notify('Đã làm mới kho chứng từ bổ trợ', 'info');
  });

  // Column Visibility Picker
  const colWrap = document.getElementById('dcvColWrap');
  const colBtn = document.getElementById('dcvBtnCols');
  const colPop = document.getElementById('dcvColPopover');
  const colList = document.getElementById('dcvColList');
  let draftCols = state.cols.map(c => ({ ...c }));

  const renderColDraft = () => {
    if (!colList) return;
    const visCount = draftCols.filter(c => c.visible).length;
    colList.innerHTML = draftCols.map(c => {
      const lock = c.visible && visCount <= MIN_VISIBLE_COLS;
      return `
        <label class="uwx-col-item ${lock ? 'is-disabled' : ''}">
          <input type="checkbox" value="${c.key}" ${c.visible ? 'checked' : ''} ${lock ? 'disabled' : ''}>
          <span>${esc(c.label)}</span>
        </label>
      `;
    }).join('');

    colList.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      cb.addEventListener('change', () => {
        const target = draftCols.find(x => x.key === cb.value);
        if (target) target.visible = cb.checked;
        renderColDraft();
      });
    });
  };

  colBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    draftCols = state.cols.map(c => ({ ...c }));
    renderColDraft();
    colPop?.classList.toggle('open');
  });

  colPop?.addEventListener('click', e => e.stopPropagation());

  document.getElementById('dcvBtnResetCols')?.addEventListener('click', () => {
    draftCols = DEFAULT_COLUMNS.map(c => ({ ...c }));
    renderColDraft();
  });

  document.getElementById('dcvBtnApplyCols')?.addEventListener('click', () => {
    state.cols = draftCols.map(c => ({ ...c }));
    saveCols(state.cols);
    colPop?.classList.remove('open');
    renderAll();
  });

  const onDocClick = (e) => {
    if (colWrap && !colWrap.contains(e.target)) {
      colPop?.classList.remove('open');
    }
  };
  document.addEventListener('click', onDocClick);
  docCleanupFn = () => document.removeEventListener('click', onDocClick);

  // Backward-compatible global hooks
  window.xnkDownloadDoc = downloadVaultFile;
  window.xnkDeleteDoc = deleteVaultFile;
}

// ── File Download, Batch ZIP, Delete & Excel Export ──────────────────────────
async function downloadVaultFile(id, fileName) {
  if (!id) return;
  try {
    const res = await fetch(`${API_BASE}/api/documents/${id}/download`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    if (!res.ok) {
      throw new Error(res.status === 404 || res.status === 500
        ? 'Tệp vật lý không tồn tại trên máy chủ — vui lòng tải lên lại bản gốc'
        : 'Không thể tải tệp chứng từ từ máy chủ');
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'ChungTuBoTro';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    notify(`Đã tải xuống: ${fileName || 'chứng từ'}`, 'success');
  } catch (err) {
    notify(err.message || 'Lỗi khi tải xuống tệp', 'error');
  }
}

async function downloadSelectedAsZip() {
  const ids = Array.from(selectedDocIds);
  if (ids.length === 0) return;

  if (ids.length === 1) {
    const single = rawSupplementaryDocs.find(d => String(d.id) === String(ids[0]));
    if (single) {
      await downloadVaultFile(single.id, single.originalFileName || single.fileName);
      return;
    }
  }

  const zipBtn = document.getElementById('dcvBtnZip');
  if (zipBtn) zipBtn.disabled = true;

  try {
    const stamp = toLocalYmd(new Date()).replace(/-/g, '');
    const zipName = `KhoChungTuBoTro_${ids.length}Tep_${stamp}`;
    const res = await fetch(`${API_BASE}/api/documents/download-zip`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${getToken()}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        documentIds: ids,
        zipFileName: zipName
      })
    });
    if (!res.ok) throw new Error('Không thể nén danh sách tệp chứng từ');
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${zipName}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    notify(`Đã tải gói nén ${ids.length} chứng từ (.zip)`, 'success');
  } catch (err) {
    notify(err.message || 'Lỗi khi nén chứng từ (.zip)', 'error');
  } finally {
    syncToolbarSelection(getFilteredSortedRows());
  }
}

async function deleteVaultFile(id, fileName) {
  if (!id) return;
  const ok = await showConfirm({
    title: 'Xóa Chứng Từ Bổ Trợ',
    message: 'Bạn có chắc chắn muốn xóa tệp chứng từ bổ trợ này khỏi kho lưu trữ?',
    highlight: fileName || '',
    type: 'danger',
    confirmText: 'Xóa chứng từ'
  });
  if (!ok) return;

  try {
    await api.delete(`/api/documents/${id}`);
    selectedDocIds.delete(String(id));
    notify('Đã xóa tệp chứng từ thành công', 'success');
    await loadVaultData();
  } catch (err) {
    notify(err.message || 'Không thể xóa chứng từ (kiểm tra trạng thái khóa lô hàng)', 'error');
  }
}

function exportVaultToExcel() {
  const allRows = getFilteredSortedRows();
  const exportRows = selectedDocIds.size > 0
    ? allRows.filter(r => selectedDocIds.has(r.id))
    : allRows;

  if (exportRows.length === 0) {
    notify('Không có chứng từ bổ trợ nào để xuất Excel', 'warning');
    return;
  }

  const XLSX = window.XLSX;
  if (!XLSX) {
    notify('Thư viện SheetJS chưa sẵn sàng', 'error');
    return;
  }

  const groupNameMap = {
    INSURANCE: 'Bảo hiểm hàng hóa',
    VESSEL: 'Tàu biển & Vận tải',
    QUALITY: 'Giám định, Lab & GRS',
    TAX_CUSTOMS: 'Thuế, NH & HQ bổ trợ',
    OTHER: 'Chứng từ bổ trợ khác'
  };

  const sheetData = exportRows.map((r, idx) => ({
    'STT': idx + 1,
    'Tên tệp chứng từ': r.fileName,
    'Định dạng': r.fmt.ext,
    'Nhóm nghiệp vụ': groupNameMap[r.meta.group] || 'Khác',
    'Loại chứng từ chi tiết': r.meta.displayLabel,
    'Số hiệu / Số đơn BH / Booking': r.meta.refNo || '',
    'Mã lô hàng': r.shipmentCode || 'Chứng từ chung',
    'Loại hình XNK': r.shipmentType === 'Import' ? 'Nhập khẩu' : (r.shipmentType === 'Export' ? 'Xuất khẩu' : ''),
    'Đơn vị phát hành / Đối tác': r.issuerDisplay || '',
    'Ngày chứng từ': r.meta.issueDate ? fmtDate(r.meta.issueYmd || r.meta.issueDate) : '',
    'Dung lượng (KB)': r.fileSize ? Math.round(r.fileSize / 1024) : 0,
    'Ngày tải lên': r.doc.createdAt ? fmtDate(r.doc.createdAt) : '',
    'Người tải lên': r.doc.uploadedByName || '',
    'Ghi chú chi tiết': r.meta.note || ''
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sheetData);
  ws['!cols'] = [
    { wch: 6 },  { wch: 34 }, { wch: 9 },  { wch: 22 },
    { wch: 26 }, { wch: 20 }, { wch: 16 }, { wch: 13 },
    { wch: 26 }, { wch: 14 }, { wch: 14 }, { wch: 14 },
    { wch: 18 }, { wch: 34 }
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Kho_Chung_Tu_Bo_Tro');

  const stamp = toLocalYmd(new Date()).replace(/-/g, '');
  XLSX.writeFile(wb, `IMEX_KhoChungTuBoTro_${stamp}.xlsx`);
  notify(`Đã xuất ${exportRows.length} dòng ra tệp Excel (.xlsx)`, 'success');
}

// ── Slide-Over Preview Drawer (740px) ────────────────────────────────────────
async function openVaultPreviewDrawer(row) {
  revokePreviewBlob();
  const doc = row.doc;
  const shp = row.shipment;
  const isLocked = shp?.status === 'Completed';

  const titleHtml = `
    <span class="dcv-drw-head">
      <span class="dcv-drw-badge">${esc(row.fmt.ext)}</span>
      <span class="dcv-drw-title">Chi tiết chứng từ bổ trợ</span>
    </span>
  `;

  const bodyHtml = `
    <div class="dcv-drw-root">
      <div class="dcv-hero-card">
        <div class="dcv-hero-top">
          <div style="min-width:0; flex:1;">
            <div class="dcv-hero-name">${esc(row.fileName)}</div>
            <div style="margin-top:6px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="dcv-cat-pill ${row.meta.pillClass}">
                <i data-lucide="${esc(row.meta.icon)}"></i>
                <span>${esc(row.meta.displayLabel)}</span>
              </span>
              ${row.meta.refNo ? `<span class="dcv-drw-badge">#${esc(row.meta.refNo)}</span>` : ''}
            </div>
          </div>
          ${shp ? `
            <button type="button" class="dcv-ship-pill" id="dcvDrwGotoShip">
              <span>${esc(shp.shipmentCode)}</span>
              <i data-lucide="arrow-up-right"></i>
            </button>
          ` : ''}
        </div>

        <div class="dcv-kv-grid">
          <div class="dcv-kv">
            <span class="dcv-kv-lbl">Đơn vị phát hành / Đối tác</span>
            <span class="dcv-kv-val" title="${esc(row.issuerDisplay || '—')}">${esc(row.issuerDisplay || '—')}</span>
          </div>
          <div class="dcv-kv">
            <span class="dcv-kv-lbl">Ngày chứng từ</span>
            <span class="dcv-kv-val">${esc(row.meta.issueDate ? fmtDate(row.meta.issueYmd || row.meta.issueDate) : '—')}</span>
          </div>
          <div class="dcv-kv">
            <span class="dcv-kv-lbl">Dung lượng tệp</span>
            <span class="dcv-kv-val">${formatBytes(row.fileSize)}</span>
          </div>
          <div class="dcv-kv">
            <span class="dcv-kv-lbl">Ngày tải lên</span>
            <span class="dcv-kv-val">${doc.createdAt ? fmtDate(doc.createdAt) : '—'}</span>
          </div>
          <div class="dcv-kv">
            <span class="dcv-kv-lbl">Người tải lên</span>
            <span class="dcv-kv-val">${esc(doc.uploadedByName || 'Hệ thống')}</span>
          </div>
          <div class="dcv-kv">
            <span class="dcv-kv-lbl">Ghi chú nghiệp vụ</span>
            <span class="dcv-kv-val" title="${esc(row.meta.note || '—')}">${esc(row.meta.note || '—')}</span>
          </div>
        </div>
      </div>

      <div class="dcv-preview-box">
        <div class="dcv-preview-head">
          <span>Xem trước trực tiếp (${esc(row.fmt.ext)})</span>
          <span style="font-family:var(--font-mono); font-size:11px;">${formatBytes(row.fileSize)}</span>
        </div>
        <div class="dcv-preview-stage" id="dcvPreviewStage">
          ${row.fmt.previewable
            ? `<div class="uwx-empty-box"><div class="spinner"></div><span class="uwx-empty-sub">Đang nạp bản xem trước bảo mật...</span></div>`
            : `
              <div class="uwx-empty-box">
                <i data-lucide="file-spreadsheet" style="width:30px;height:30px;opacity:0.5;"></i>
                <span class="uwx-empty-title">Định dạng ${esc(row.fmt.ext)} không hiển thị trực tiếp trên trình duyệt</span>
                <span class="uwx-empty-sub">Nhấn "Tải xuống tệp gốc" bên dưới để mở bằng phần mềm chuyên dụng</span>
              </div>
            `}
        </div>
      </div>
    </div>
  `;

  const footerHtml = `
    <div class="dcv-drw-footer">
      <div>
        ${!isLocked ? `
          <button type="button" class="uwx-btn uwx-btn-danger" id="dcvDrwBtnDelete">
            <i data-lucide="trash-2"></i>
            <span>Xóa tệp</span>
          </button>
        ` : `<span style="font-size:11.5px; color:var(--text-muted);">Lô hàng đã chốt sổ (chỉ xem)</span>`}
      </div>
      <div style="display:flex; align-items:center; gap:8px;">
        <button type="button" class="uwx-btn" id="dcvDrwBtnClose">Đóng</button>
        <button type="button" class="uwx-btn uwx-btn-primary" id="dcvDrwBtnDownload">
          <i data-lucide="download"></i>
          <span>Tải xuống tệp gốc</span>
        </button>
      </div>
    </div>
  `;

  openModal(titleHtml, bodyHtml, footerHtml, { variant: 'drawer', width: '740px' });
  refreshIcons();

  document.getElementById('dcvDrwBtnClose')?.addEventListener('click', () => {
    revokePreviewBlob();
    closeModal();
  });

  document.getElementById('dcvDrwBtnDownload')?.addEventListener('click', () => {
    downloadVaultFile(doc.id, row.fileName);
  });

  document.getElementById('dcvDrwGotoShip')?.addEventListener('click', () => {
    revokePreviewBlob();
    closeModal();
    window.appNavigateTo?.('shipment-detail', shp.id);
  });

  document.getElementById('dcvDrwBtnDelete')?.addEventListener('click', async () => {
    revokePreviewBlob();
    closeModal();
    await deleteVaultFile(doc.id, row.fileName);
  });

  if (row.fmt.previewable) {
    const stage = document.getElementById('dcvPreviewStage');
    try {
      const res = await fetch(`${API_BASE}/api/documents/${doc.id}/download`, {
        headers: { Authorization: `Bearer ${getToken()}` }
      });
      if (!res.ok) {
        const missingMsg = res.status === 404 || res.status === 500
          ? 'Tệp vật lý không còn tồn tại trên máy chủ (hoặc đã bị di chuyển). Vui lòng tải lên lại bản gốc.'
          : 'Không thể hiển thị bản xem trước. Vui lòng thử nhấn "Tải xuống tệp gốc".';
        throw new Error(missingMsg);
      }
      const rawBlob = await res.blob();
      const mime = row.fmt.previewable === 'pdf'
        ? 'application/pdf'
        : (rawBlob.type && rawBlob.type.startsWith('image/') ? rawBlob.type : 'image/png');
      const typedBlob = new Blob([rawBlob], { type: mime });
      activePreviewBlobUrl = URL.createObjectURL(typedBlob);

      if (stage) {
        if (row.fmt.previewable === 'pdf') {
          stage.innerHTML = `<iframe src="${activePreviewBlobUrl}" title="${esc(row.fileName)}"></iframe>`;
        } else {
          stage.innerHTML = `<img src="${activePreviewBlobUrl}" alt="${esc(row.fileName)}">`;
        }
      }
    } catch (err) {
      if (stage) {
        stage.innerHTML = `
          <div class="uwx-empty-box">
            <i data-lucide="file-warning" style="width:24px;height:24px;color:var(--amis-orange);"></i>
            <span class="uwx-empty-sub" style="color:var(--text-secondary);max-width:440px;">${esc(err?.message || 'Không thể hiển thị bản xem trước.')}</span>
          </div>
        `;
        refreshIcons();
      }
    }
  }
}

// ── Slide-Over Upload Supplementary Document Drawer (640px) ──────────────────
export async function openUploadDocumentModal(defaultShipmentId = null, onUploaded = null) {
  if (!allShipments || allShipments.length === 0) {
    try {
      const res = await api.get('/api/shipments?pageSize=300');
      allShipments = res?.data?.items || res?.data || [];
    } catch {}
  }

  const lockedShipment = defaultShipmentId
    ? allShipments.find(s => String(s.id).toLowerCase() === String(defaultShipmentId).toLowerCase())
    : null;

  if (lockedShipment && lockedShipment.status === 'Completed') {
    notify('Lô hàng đã hoàn thành (đã chốt sổ), không thể tải thêm chứng từ!', 'warning');
    return;
  }

  const shipmentOptionsHtml = (allShipments || [])
    .filter(s => (defaultShipmentId && String(s.id).toLowerCase() === String(defaultShipmentId).toLowerCase()) || (s.status !== 'Completed' && s.status !== 'Cancelled'))
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .map(s => {
      const isSelected = defaultShipmentId && String(s.id).toLowerCase() === String(defaultShipmentId).toLowerCase();
      const partner = s.supplierName || s.customerName || '';
      return `<option value="${esc(s.id)}" ${isSelected ? 'selected' : ''}>${esc(s.shipmentCode)} (${s.type === 'Export' ? 'Xuất' : 'Nhập'})${partner ? ` — ${esc(partner)}` : ''}</option>`;
    })
    .join('');

  const titleHtml = `
    <span class="dcv-drw-head">
      <span class="dcv-drw-badge">UPLOAD</span>
      <span class="dcv-drw-title">Tải lên chứng từ bổ trợ (Bảo hiểm, Tàu biển, Giám định...)</span>
    </span>
  `;

  const bodyHtml = `
    <form class="dcv-form" id="dcvUploadForm" onsubmit="return false;">
      <div class="dcv-scope-note">
        <i data-lucide="info"></i>
        <div>
          <strong>Phạm vi lưu trữ:</strong> Kho này chuyên lưu <strong>Bảo hiểm hàng hóa, Tàu biển (Booking / A-N / D-O / VGM), Giám định SGS / Lab sợi, GRS, Oeko-Tex, Khử trùng, Biên lai thuế &amp; Công văn</strong>.
          Các chứng từ chính (<em>Hợp đồng, Invoice, Packing List, B/L, C/O</em>) được quản lý tại phân hệ riêng.
        </div>
      </div>

      <div id="dcvR2QuotaHost" style="display:none; padding:10px 12px; border-radius:8px; background:var(--bg-subtle); border:1px solid var(--border-color); margin-bottom:12px;"></div>

      <!-- 1. DRAG & DROP MULTI-FILE ZONE -->
      <div class="dcv-section">
        <div class="dcv-section-head">
          <span class="dcv-section-title">
            <i data-lucide="file-up"></i>
            <span>1. Chọn tệp đính kèm (hỗ trợ chọn nhiều tệp)</span>
          </span>
          <span style="font-size:11px; color:var(--text-muted);">Tối đa 15MB / tệp</span>
        </div>

        <div class="dcv-dropzone" id="dcvModalDropzone">
          <i data-lucide="cloud-upload"></i>
          <div class="dcv-dropzone-title">Kéo thả tệp vào đây hoặc nhấp để chọn từ máy tính</div>
          <div class="dcv-dropzone-sub">Hỗ trợ PDF, Ảnh Scan (JPG/PNG/WEBP), Excel, Word</div>
          <input type="file" id="dcvModalFileInput" multiple accept=".pdf,.xlsx,.xlsm,.xls,.docx,.doc,.csv,.txt,.xml,.png,.jpg,.jpeg,.webp" style="display:none;">
        </div>

        <div id="dcvCoreWarnHost"></div>
        <div class="dcv-picked-list" id="dcvPickedList"></div>
      </div>

      <!-- 2. CLASSIFICATION & LINKED SHIPMENT -->
      <div class="dcv-section">
        <div class="dcv-section-head">
          <span class="dcv-section-title">
            <i data-lucide="layers"></i>
            <span>2. Phân loại nghiệp vụ &amp; Liên kết lô hàng</span>
          </span>
        </div>

        <div class="dcv-grid-2">
          <div class="dcv-field">
            <label class="dcv-label is-req" for="dcvModalSubType">Loại chứng từ bổ trợ</label>
            <select id="dcvModalSubType" class="dcv-select" required>
              <optgroup label="Bảo hiểm hàng hóa / Hàng hải">
                ${SUPP_SUBTYPES.filter(s => s.group === 'INSURANCE').map(s => `<option value="${s.code}">${esc(s.label)}</option>`).join('')}
              </optgroup>
              <optgroup label="Tàu biển &amp; Lịch vận tải">
                ${SUPP_SUBTYPES.filter(s => s.group === 'VESSEL').map(s => `<option value="${s.code}">${esc(s.label)}</option>`).join('')}
              </optgroup>
              <optgroup label="Giám định, Lab sợi &amp; Chứng chỉ">
                ${SUPP_SUBTYPES.filter(s => s.group === 'QUALITY').map(s => `<option value="${s.code}">${esc(s.label)}</option>`).join('')}
              </optgroup>
              <optgroup label="Thuế, Ngân hàng &amp; HQ bổ trợ">
                ${SUPP_SUBTYPES.filter(s => s.group === 'TAX_CUSTOMS').map(s => `<option value="${s.code}">${esc(s.label)}</option>`).join('')}
              </optgroup>
              <optgroup label="Khác">
                ${SUPP_SUBTYPES.filter(s => s.group === 'OTHER').map(s => `<option value="${s.code}">${esc(s.label)}</option>`).join('')}
              </optgroup>
            </select>
          </div>

          <div class="dcv-field">
            <label class="dcv-label" for="dcvModalShipment">Lô hàng liên kết</label>
            <select id="dcvModalShipment" class="dcv-select" ${defaultShipmentId ? 'disabled' : ''}>
              <option value="">-- Chứng từ chung (không gắn lô cố định) --</option>
              ${shipmentOptionsHtml}
            </select>
          </div>
        </div>

        <div class="dcv-grid-2">
          <div class="dcv-field">
            <label class="dcv-label" for="dcvModalRefNo">Số hiệu chứng từ / Đơn BH / Booking</label>
            <input type="text" id="dcvModalRefNo" class="dcv-input dcv-input-code" placeholder="VD: POL-2026-8891, BKG-SITC092...">
          </div>

          <div class="dcv-field">
            <label class="dcv-label" for="dcvModalIssueDate">Ngày phát hành chứng từ</label>
            <input type="date" id="dcvModalIssueDate" class="dcv-input">
          </div>
        </div>

        <div class="dcv-grid-2">
          <div class="dcv-field">
            <label class="dcv-label" for="dcvModalIssuer">Đơn vị phát hành (Bảo hiểm / Hãng tàu / SGS)</label>
            <input type="text" id="dcvModalIssuer" class="dcv-input" placeholder="VD: Bảo Việt, PVI, SITC, Maersk, SGS, Control Union...">
          </div>

          <div class="dcv-field">
            <label class="dcv-label" for="dcvModalNote">Ghi chú chi tiết</label>
            <input type="text" id="dcvModalNote" class="dcv-input" placeholder="VD: Bản gốc ký số, điều kiện ICC (A) 110% CIF...">
          </div>
        </div>
      </div>
    </form>
  `;

  const footerHtml = `
    <div class="dcv-drw-footer is-end">
      <button type="button" class="uwx-btn" id="dcvModalBtnCancel">Hủy bỏ</button>
      <button type="button" class="uwx-btn uwx-btn-primary" id="dcvModalBtnSubmit">
        <i data-lucide="upload"></i>
        <span id="dcvModalSubmitTxt">Tải chứng từ lên kho</span>
      </button>
    </div>
  `;

  openModal(titleHtml, bodyHtml, footerHtml, {
    variant: 'drawer',
    width: '640px',
    staticBackdrop: true
  });
  refreshIcons();

  const dropzone = document.getElementById('dcvModalDropzone');
  const fileInput = document.getElementById('dcvModalFileInput');
  const pickedList = document.getElementById('dcvPickedList');
  const warnHost = document.getElementById('dcvCoreWarnHost');
  const subTypeSelect = document.getElementById('dcvModalSubType');
  const submitTxt = document.getElementById('dcvModalSubmitTxt');
  const submitBtn = document.getElementById('dcvModalBtnSubmit');

  let queuedFiles = [];
  let hasAutoSuggested = false;
  let r2Quota = null;

  const renderR2QuotaBanner = () => {
    const host = document.getElementById('dcvR2QuotaHost');
    if (!host || !r2Quota?.isConfigured) return;
    const queuedBytes = queuedFiles.reduce((s, f) => s + Number(f.size || 0), 0);
    const used = Number(r2Quota.usedBytes || 0);
    const cap = Number(r2Quota.quotaBytes || 9_000_000_000);
    const rem = Math.max(0, cap - used);
    const willExceed = queuedBytes > rem;
    const projectedPct = Math.min(100, ((used + queuedBytes) / cap) * 100);
    const barColor = willExceed || projectedPct >= 90
      ? 'var(--amis-red, #dc2626)'
      : (projectedPct >= 75 ? '#d97706' : 'var(--brand-primary, #2563eb)');

    host.style.display = 'block';
    host.style.borderColor = willExceed ? 'rgba(220,38,38,0.45)' : 'var(--border-color)';
    host.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:12px;">
        <span style="font-weight:600; color:var(--text-main);">Cloudflare R2 · Giới hạn an toàn ${esc(r2Quota.quotaFormatted)}</span>
        <span style="font-family:var(--font-mono); font-weight:700; color:${barColor};">${esc(r2Quota.usedFormatted)} / ${esc(r2Quota.quotaFormatted)}</span>
      </div>
      <div style="height:5px; border-radius:999px; background:var(--border-color); overflow:hidden; margin:6px 0 4px;">
        <div style="height:100%; width:${Math.max(projectedPct, used + queuedBytes > 0 ? 2 : 0)}%; background:${barColor}; transition:width .2s ease;"></div>
      </div>
      <div style="font-size:11.5px; color:${willExceed ? 'var(--amis-red, #dc2626)' : 'var(--text-muted)'};">
        ${willExceed
          ? `Vượt hạn mức 9 GB! Còn trống <strong>${esc(r2Quota.remainingFormatted)}</strong>, các tệp đang chọn chiếm <strong>${formatBytes(queuedBytes)}</strong>.`
          : `Còn trống <strong>${esc(r2Quota.remainingFormatted)}</strong>${queuedBytes > 0 ? ` · Đang chọn <strong>${formatBytes(queuedBytes)}</strong> (sau tải còn <strong>${formatBytes(Math.max(0, rem - queuedBytes))}</strong>)` : ''}.`}
      </div>
    `;
  };

  api.get('/api/documents/storage-status').then(res => {
    r2Quota = res?.data || null;
    renderR2QuotaBanner();
  }).catch(() => {});

  const renderPickedQueue = () => {
    renderR2QuotaBanner();
    if (!pickedList) return;
    if (queuedFiles.length === 0) {
      pickedList.innerHTML = '';
      if (warnHost) warnHost.innerHTML = '';
      if (submitTxt) submitTxt.textContent = 'Tải chứng từ lên kho';
      return;
    }

    if (submitTxt) {
      submitTxt.textContent = queuedFiles.length > 1
        ? `Tải lên ${queuedFiles.length} tệp chứng từ`
        : 'Tải chứng từ lên kho';
    }

    // Check if any queued file looks like one of the 5 excluded core modules
    const coreMatches = queuedFiles
      .map(f => ({ file: f, core: detectCoreModuleFromFilename(f.name) }))
      .filter(x => Boolean(x.core));

    if (warnHost) {
      if (coreMatches.length > 0) {
        const firstCore = coreMatches[0].core;
        warnHost.innerHTML = `
          <div class="dcv-warn-banner">
            <i data-lucide="alert-triangle"></i>
            <div style="flex:1;">
              <div>
                Tệp <strong>${esc(coreMatches[0].file.name)}</strong> có tên giống <strong>${esc(firstCore.name)}</strong>.
                Kho này chỉ lưu chứng từ bổ trợ (Bảo hiểm, Tàu, Giám định, Thuế...).
              </div>
              <div style="margin-top:6px;">
                <button type="button" class="uwx-btn uwx-btn-xs" id="dcvJumpCoreModule">
                  <span>Chuyển sang phân hệ ${esc(firstCore.name)}</span>
                </button>
              </div>
            </div>
          </div>
        `;
        document.getElementById('dcvJumpCoreModule')?.addEventListener('click', () => {
          closeModal();
          window.appNavigateTo?.(firstCore.tab);
        });
      } else {
        warnHost.innerHTML = '';
      }
    }

    pickedList.innerHTML = queuedFiles.map((f, idx) => `
      <div class="dcv-picked-item">
        <div class="dcv-picked-left">
          <i data-lucide="file-text" style="width:15px;height:15px;color:var(--brand-primary);flex-shrink:0;"></i>
          <span class="dcv-picked-name" title="${esc(f.name)}">${esc(f.name)}</span>
          <span class="dcv-picked-size">${formatBytes(f.size)}</span>
        </div>
        <button type="button" class="uwx-icon-btn is-danger" data-rm-idx="${idx}" title="Gỡ tệp này">
          <i data-lucide="x"></i>
        </button>
      </div>
    `).join('');

    pickedList.querySelectorAll('[data-rm-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-rm-idx'));
        queuedFiles.splice(i, 1);
        renderPickedQueue();
      });
    });

    refreshIcons();
  };

  const addFilesToQueue = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const allowedExts = ['.pdf', '.xlsx', '.xlsm', '.xls', '.docx', '.doc', '.csv', '.txt', '.xml', '.png', '.jpg', '.jpeg', '.webp'];
    for (const f of incoming) {
      if (f.size > 15 * 1024 * 1024) {
        notify(`Tệp "${f.name}" vượt quá giới hạn 15MB`, 'error');
        continue;
      }
      const ext = f.name.includes('.') ? f.name.slice(f.name.lastIndexOf('.')).toLowerCase() : '';
      if (!allowedExts.includes(ext)) {
        notify(`Định dạng tệp "${ext || f.name}" không được phép tải lên`, 'error');
        continue;
      }
      const dup = queuedFiles.some(x => x.name === f.name && x.size === f.size);
      if (!dup) queuedFiles.push(f);
    }

    if (!hasAutoSuggested && queuedFiles.length > 0 && subTypeSelect) {
      subTypeSelect.value = suggestSubTypeByFilename(queuedFiles[0].name);
      hasAutoSuggested = true;
    }

    renderPickedQueue();
  };

  dropzone?.addEventListener('click', () => fileInput?.click());
  dropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  });
  dropzone?.addEventListener('dragleave', () => {
    dropzone.classList.remove('is-dragover');
  });
  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    addFilesToQueue(e.dataTransfer?.files);
  });

  fileInput?.addEventListener('change', (e) => {
    addFilesToQueue(e.target.files);
    fileInput.value = '';
  });

  document.getElementById('dcvModalBtnCancel')?.addEventListener('click', () => {
    closeModal();
  });

  submitBtn?.addEventListener('click', async () => {
    if (queuedFiles.length === 0) {
      notify('Vui lòng chọn ít nhất 1 tệp chứng từ bổ trợ để tải lên', 'warning');
      return;
    }

    if (r2Quota?.isConfigured) {
      const queuedBytes = queuedFiles.reduce((s, f) => s + Number(f.size || 0), 0);
      if (queuedBytes > Number(r2Quota.remainingBytes || 0)) {
        notify(`Tổng dung lượng tải lên (${formatBytes(queuedBytes)}) vượt dung lượng trống còn lại trên Cloudflare R2 (${r2Quota.remainingFormatted} / 9.00 GB).`, 'error');
        return;
      }
    }

    const subCode = subTypeSelect?.value || 'INS_POLICY';
    const subDef = SUPP_SUBTYPES.find(s => s.code === subCode) || SUPP_SUBTYPES[0];
    const shipmentId = defaultShipmentId || document.getElementById('dcvModalShipment')?.value || '';
    const refNo = (document.getElementById('dcvModalRefNo')?.value || '').trim();
    const issueYmd = (document.getElementById('dcvModalIssueDate')?.value || '').trim();
    const issuer = (document.getElementById('dcvModalIssuer')?.value || '').trim();
    const note = (document.getElementById('dcvModalNote')?.value || '').trim();

    const descSegments = [`[${subDef.shortLabel}]`];
    if (refNo) descSegments.push(`Số CT: ${refNo}`);
    if (issuer) descSegments.push(`Đơn vị: ${issuer}`);
    if (issueYmd) descSegments.push(`Ngày: ${fmtDate(issueYmd)}`);
    if (note) descSegments.push(note);
    const encodedDescription = descSegments.join(' | ');

    submitBtn.disabled = true;
    let uploadedCount = 0;

    try {
      for (let i = 0; i < queuedFiles.length; i++) {
        const file = queuedFiles[i];
        if (submitTxt) {
          submitTxt.textContent = queuedFiles.length > 1
            ? `Đang tải lên (${i + 1}/${queuedFiles.length})...`
            : 'Đang tải lên...';
        }
        const fd = new FormData();
        fd.append('file', file);
        fd.append('category', subDef.backendCategory);
        if (shipmentId) fd.append('shipmentId', shipmentId);
        if (encodedDescription) fd.append('description', encodedDescription);

        await api.upload('/api/documents/upload', fd);
        uploadedCount++;
      }

      notify(
        uploadedCount > 1
          ? `Đã tải lên thành công ${uploadedCount} chứng từ bổ trợ!`
          : 'Đã tải chứng từ bổ trợ lên kho thành công!',
        'success'
      );
      closeModal();
      if (typeof onUploaded === 'function') {
        onUploaded();
      } else {
        await loadVaultData();
      }
    } catch (err) {
      notify(err.message || 'Lỗi khi tải tệp chứng từ lên máy chủ', 'error');
      submitBtn.disabled = false;
      if (submitTxt) {
        submitTxt.textContent = queuedFiles.length > 1
          ? `Tải lên ${queuedFiles.length} tệp chứng từ`
          : 'Tải chứng từ lên kho';
      }
    }
  });
}

window.xnkUploadDocumentModal = openUploadDocumentModal;

/**
 * IMEX N — Danh Mục Mã HS Code, Biểu Thuế FTA Theo Quốc Gia & Thuế CBPG (/hs-codes)
 * Built on Canonical Master Data Workspace (.uwx-*) + Dedicated hs-codes.css.
 * Legal reference: Nghị định 26/2023/NĐ-CP (MFN/FTA), Luật Thuế XNK 107/2016/QH13 &
 * Quyết định 2302/QĐ-BCT -> 2866/QĐ-BCT -> 2652/QĐ-BCT (Gia hạn thuế CBPG sợi PFY đến 2031).
 */
import { showToast, showConfirm, openModal, openDrawer, closeModal } from "../../core/api.js";
import { getMisaPageSize, renderMisaPagination } from "../../core/pagination.js";

const STORAGE_KEY_CUSTOM = 'xnk_hs_codes_catalog_v2';
const STORAGE_KEY_COLS   = 'xnk_hs_codes_cols_v2';
const MIN_VISIBLE_COLS   = 3;

// ─── Canonical Vietnam Customs HS Code Catalog (Chương 54 — Xơ sợi nhân tạo) ─
export const HS_CODE_DATA = [
  {
    id: 'hs1',
    code: '5402.33.10',
    yarnGroup: 'DTY',
    description: 'Sợi filament tổng hợp từ polyeste, sợi dún (DTY) — Loại có màu trừ màu trắng',
    importTax: 3,     // MFN (Nghị định 26/2023/NĐ-CP)
    ordinaryTax: 4.5, // Thông thường = 150% MFN
    prefTax: 0,       // Ưu đãi đặc biệt có C/O FTA
    vat: 8,
    exciseTax: 0,
    cbpgSubject: true,
    co: 'Form E, Form D, Form VK, Form AI, RCEP',
    notes: 'Sợi DTY màu. Thuộc phạm vi áp thuế CBPG (QĐ 2652/QĐ-BCT) khi nhập từ TQ, Ấn Độ, Indonesia, Malaysia.'
  },
  {
    id: 'hs2',
    code: '5402.33.90',
    yarnGroup: 'DTY',
    description: 'Sợi filament tổng hợp từ polyeste, sợi dún (DTY) — Loại khác (trắng thô / Raw White)',
    importTax: 3,
    ordinaryTax: 4.5,
    prefTax: 0,
    vat: 8,
    exciseTax: 0,
    cbpgSubject: true,
    co: 'Form E, Form D, Form VK, Form AI, RCEP',
    notes: 'Sợi DTY Raw White thông dụng nhất. Bắt buộc kiểm tra Manufacturer Certificate khi áp mức CBPG riêng từ TQ.'
  },
  {
    id: 'hs3',
    code: '5402.46.10',
    yarnGroup: 'POY',
    description: 'Sợi polyeste đơn (xoắn ≤ 50 vòng/m), định hướng một phần (POY) — Loại có màu trừ màu trắng',
    importTax: 3,
    ordinaryTax: 4.5,
    prefTax: 0,
    vat: 8,
    exciseTax: 0,
    cbpgSubject: true,
    co: 'Form E, Form D, Form VK, Form AI, RCEP',
    notes: 'Sợi nguyên liệu POY màu. Thuộc diện chịu thuế CBPG theo QĐ 2652/QĐ-BCT với 4 nước bị điều tra.'
  },
  {
    id: 'hs4',
    code: '5402.46.90',
    yarnGroup: 'POY',
    description: 'Sợi polyeste đơn (xoắn ≤ 50 vòng/m), định hướng một phần (POY) — Loại khác (Raw White)',
    importTax: 3,
    ordinaryTax: 4.5,
    prefTax: 0,
    vat: 8,
    exciseTax: 0,
    cbpgSubject: true,
    co: 'Form E, Form D, Form VK, Form AI, RCEP',
    notes: 'Sợi nguyên liệu POY trắng thô dùng kéo sợi DTY. Thuộc diện chịu thuế CBPG (QĐ 2652/QĐ-BCT).'
  },
  {
    id: 'hs5',
    code: '5402.47.10',
    yarnGroup: 'FDY',
    description: 'Sợi filament khác từ polyeste, sợi đơn, không xoắn hoặc xoắn ≤ 50 vòng/m (FDY) — Loại có màu trừ màu trắng',
    importTax: 3,
    ordinaryTax: 4.5,
    prefTax: 0,
    vat: 8,
    exciseTax: 0,
    cbpgSubject: true,
    co: 'Form E, Form D, Form VK, Form AI, RCEP',
    notes: 'Sợi FDY màu. Thuộc diện chịu thuế CBPG (QĐ 2652/QĐ-BCT) nếu xuất xứ TQ, Ấn Độ, Indonesia, Malaysia.'
  },
  {
    id: 'hs6',
    code: '5402.47.90',
    yarnGroup: 'FDY',
    description: 'Sợi filament khác từ polyeste, sợi đơn, không xoắn hoặc xoắn ≤ 50 vòng/m (FDY) — Loại khác (Raw White)',
    importTax: 3,
    ordinaryTax: 4.5,
    prefTax: 0,
    vat: 8,
    exciseTax: 0,
    cbpgSubject: true,
    co: 'Form E, Form D, Form VK, Form AI, RCEP',
    notes: 'Sợi FDY Raw White dùng dệt thoi/dệt kim. Thuộc diện chịu thuế CBPG (QĐ 2652/QĐ-BCT).'
  },
  {
    id: 'hs7',
    code: '5402.52.00',
    yarnGroup: 'OTHER',
    description: 'Sợi filament khác từ polyeste, sợi đơn, có độ xoắn trên 50 vòng/m (High Twist Polyester Yarn)',
    importTax: 3,
    ordinaryTax: 4.5,
    prefTax: 0,
    vat: 8,
    exciseTax: 0,
    cbpgSubject: false,
    co: 'Form E, Form D, Form VK, RCEP',
    notes: 'Sợi polyeste xoắn cao (> 50 TPM). Không nằm trong danh mục 6 mã HS bị áp thuế CBPG.'
  },
  {
    id: 'hs8',
    code: '5402.62.90',
    yarnGroup: 'OTHER',
    description: 'Sợi filament tổng hợp từ polyeste, sợi xe hoặc sợi cáp (nhiều sợi chập) — Loại khác',
    importTax: 3,
    ordinaryTax: 4.5,
    prefTax: 0,
    vat: 8,
    exciseTax: 0,
    cbpgSubject: false,
    co: 'Form E, Form D, Form VK, RCEP',
    notes: 'Sợi xe/chập nhiều tao từ polyeste. Không thuộc phạm vi áp thuế CBPG AD10.'
  },
  {
    id: 'hs9',
    code: '5402.31.00',
    yarnGroup: 'OTHER',
    description: 'Sợi dún (Textured Yarn) từ ni lông hoặc các polyamit khác (PA6 / PA66), độ mảnh từng sợi đơn ≤ 50 tex',
    importTax: 0,
    ordinaryTax: 5,
    prefTax: 0,
    vat: 8,
    exciseTax: 0,
    cbpgSubject: false,
    co: 'Form E, Form D, Form VK, RCEP',
    notes: 'Sợi Nylon dún (DTY Nylon). Thuế MFN 0% theo Nghị định 26/2023/NĐ-CP, không chịu thuế CBPG.'
  },
  {
    id: 'hs10',
    code: '5402.44.90',
    yarnGroup: 'OTHER',
    description: 'Sợi đàn hồi (Spandex / Elastomeric), sợi đơn, không xoắn hoặc xoắn ≤ 50 vòng/m — Loại khác',
    importTax: 0,
    ordinaryTax: 5,
    prefTax: 0,
    vat: 8,
    exciseTax: 0,
    cbpgSubject: false,
    co: 'Form E, Form D, Form VK, RCEP',
    notes: 'Sợi chun Spandex pha dệt co giãn. Thuế MFN 0%, không thuộc diện áp thuế CBPG.'
  }
];

// ─── Country-Specific Tariff & CBPG Profiles (8 Major Origins) ────────────────
const COUNTRY_PROFILES = [
  {
    code: 'CN',
    name: 'Trung Quốc (China)',
    ftaName: 'ACFTA / RCEP',
    coForm: 'Form E, RCEP',
    hasFta: true,
    cbpgLabel: '3.36% – 17.45%',
    cbpgDefaultRate: 3.36,
    note: 'Có C/O Form E hưởng 0% thuế NK; nếu thuộc 6 mã PFY cần nộp thêm CBPG theo nhà sản xuất (3.36%–17.45%).'
  },
  {
    code: 'TW',
    name: 'Đài Loan (Taiwan)',
    ftaName: 'WTO / MFN (Không có FTA)',
    coForm: 'C/O Non-Preferential',
    hasFta: false, // Hưởng MFN (3% hoặc 0% tùy mã HS)
    cbpgLabel: '0% (Miễn CBPG)',
    cbpgDefaultRate: 0,
    note: 'Không có FTA ưu đãi đặc biệt nên áp thuế MFN; đổi lại được miễn 100% thuế CBPG (cần C/O chứng minh xuất xứ TW).'
  },
  {
    code: 'TH',
    name: 'Thái Lan (Thailand)',
    ftaName: 'ATIGA / RCEP',
    coForm: 'Form D, RCEP',
    hasFta: true,
    cbpgLabel: '0% (Miễn CBPG)',
    cbpgDefaultRate: 0,
    note: 'Tối ưu thuế nhất khu vực ASEAN: 0% thuế NK với C/O Form D và không thuộc diện chịu thuế CBPG.'
  },
  {
    code: 'KR',
    name: 'Hàn Quốc (South Korea)',
    ftaName: 'VKFTA / AKFTA / RCEP',
    coForm: 'Form VK, Form AK',
    hasFta: true,
    cbpgLabel: '0% (Miễn CBPG)',
    cbpgDefaultRate: 0,
    note: 'Hưởng 0% thuế NK khi có C/O Form VK hoặc Form AK hợp lệ; không bị áp thuế CBPG.'
  },
  {
    code: 'JP',
    name: 'Nhật Bản (Japan)',
    ftaName: 'VJEPA / AJCEP / CPTPP',
    coForm: 'Form VJ, Form AJ, CPTPP',
    hasFta: true,
    cbpgLabel: '0% (Miễn CBPG)',
    cbpgDefaultRate: 0,
    note: 'Hưởng 0% thuế NK với chứng từ xuất xứ hợp lệ; không bị áp thuế CBPG.'
  },
  {
    code: 'MY',
    name: 'Malaysia',
    ftaName: 'ATIGA / CPTPP / RCEP',
    coForm: 'Form D, CPTPP',
    hasFta: true,
    cbpgLabel: '21.23%',
    cbpgDefaultRate: 21.23,
    note: 'Miễn thuế NK (0%) khi có C/O Form D nhưng chịu mức thuế CBPG 21.23% đối với 6 mã sợi PFY.'
  },
  {
    code: 'ID',
    name: 'Indonesia',
    ftaName: 'ATIGA / RCEP',
    coForm: 'Form D, RCEP',
    hasFta: true,
    cbpgLabel: '21.94%',
    cbpgDefaultRate: 21.94,
    note: 'Miễn thuế NK (0%) khi có C/O Form D nhưng chịu mức thuế CBPG chung 21.94% đối với 6 mã sợi PFY.'
  },
  {
    code: 'IN',
    name: 'Ấn Độ (India)',
    ftaName: 'AIFTA',
    coForm: 'Form AI',
    hasFta: true,
    cbpgLabel: '54.90%',
    cbpgDefaultRate: 54.90,
    note: 'Có C/O Form AI hưởng 0% thuế NK nhưng chịu mức thuế CBPG rất cao (54.90%) đối với 6 mã sợi PFY.'
  }
];

// Detailed Manufacturer CBPG Schedule (ER01.AD10 / QĐ 2652/QĐ-BCT)
const CBPG_PRODUCER_SCHEDULE = [
  { iso: 'CN', country: 'Trung Quốc', producer: 'Nhóm Tongkun Group (Zhejiang Tongkun / Jiaxing Petrochemical...)', rate: 3.36, tier: 'Mức riêng theo NSX', docReq: 'C/O + Manufacturer Certificate chính hãng' },
  { iso: 'CN', country: 'Trung Quốc', producer: 'Nhóm Xinfengming Group (Zhejiang Dushan Energy / Zhongwei...)', rate: 4.92, tier: 'Mức riêng theo NSX', docReq: 'C/O + Manufacturer Certificate chính hãng' },
  { iso: 'CN', country: 'Trung Quốc', producer: 'Jiangsu Hengli Chemical Fibre / Hengke Advanced Materials', rate: 6.85, tier: 'Mức riêng theo NSX', docReq: 'C/O + Manufacturer Certificate chính hãng' },
  { iso: 'CN', country: 'Trung Quốc', producer: 'Fujian Billion Polymerization Fiber Technology Industrial', rate: 9.72, tier: 'Mức riêng theo NSX', docReq: 'C/O + Manufacturer Certificate chính hãng' },
  { iso: 'CN', country: 'Trung Quốc', producer: 'Các nhà sản xuất / thương mại khác tại Trung Quốc (hoặc thiếu giấy NSX)', rate: 17.45, tier: 'Mức thuế chung TQ', docReq: 'Áp dụng mặc định khi không xuất trình đủ chứng nhận NSX' },
  { iso: 'MY', country: 'Malaysia', producer: 'Tất cả các nhà sản xuất / xuất khẩu từ Malaysia', rate: 21.23, tier: 'Mức toàn quốc', docReq: 'Khai báo mã thuế bổ sung CBPG trên VNACCS' },
  { iso: 'ID', country: 'Indonesia', producer: 'Tất cả các nhà sản xuất / xuất khẩu từ Indonesia', rate: 21.94, tier: 'Mức toàn quốc', docReq: 'Khai báo mã thuế bổ sung CBPG trên VNACCS' },
  { iso: 'IN', country: 'Ấn Độ', producer: 'Reliance Industries / Wellknown Polyester & các NSX Ấn Độ khác', rate: 54.90, tier: 'Mức toàn quốc', docReq: 'Khai báo mã thuế bổ sung CBPG trên VNACCS' },
  { iso: 'TW', country: 'Đài Loan', producer: 'Far Eastern New Century / Shinkong / Nan Ya / Long Cheng...', rate: 0, tier: 'Không thuộc diện CBPG', docReq: 'Bắt buộc có C/O Đài Loan để chứng minh không có xuất xứ từ 4 nước trên' },
  { iso: 'TH', country: 'Thái Lan', producer: 'Indorama Ventures / Toray / các nhà máy tại Thái Lan', rate: 0, tier: 'Không thuộc diện CBPG', docReq: 'Nộp C/O Form D để đồng thời hưởng 0% NK & miễn CBPG' },
  { iso: 'KR', country: 'Hàn Quốc', producer: 'Hyosung / TK Chemical / Huvis / Taekwang...', rate: 0, tier: 'Không thuộc diện CBPG', docReq: 'Nộp C/O Form VK / AK để hưởng 0% NK & miễn CBPG' }
];

function computeCountryRates(hsItem, countryCode) {
  const mfn = Number(hsItem.importTax ?? 3);
  const ord = Number(hsItem.ordinaryTax ?? +(mfn > 0 ? mfn * 1.5 : 5).toFixed(2));
  const vat = Number(hsItem.vat ?? 8);
  const profile = COUNTRY_PROFILES.find(c => c.code === countryCode);
  if (!profile) {
    return {
      mfnRate: mfn,
      ordinaryRate: ord,
      ftaRate: Number(hsItem.prefTax ?? 0),
      coForm: hsItem.co || 'Form E, Form D',
      cbpgText: hsItem.cbpgSubject ? '3.36% – 54.9%' : '0%',
      isCbpgActive: Boolean(hsItem.cbpgSubject),
      vatRate: vat
    };
  }
  const ftaRate = profile.hasFta ? Number(hsItem.prefTax ?? 0) : mfn;
  const isCbpg = Boolean(hsItem.cbpgSubject) && profile.cbpgDefaultRate > 0;
  return {
    mfnRate: mfn,
    ordinaryRate: ord,
    ftaRate,
    hasFta: profile.hasFta,
    ftaName: profile.ftaName,
    coForm: profile.coForm,
    cbpgText: hsItem.cbpgSubject ? profile.cbpgLabel : '0% (Miễn)',
    cbpgDefaultRate: hsItem.cbpgSubject ? profile.cbpgDefaultRate : 0,
    isCbpgActive: isCbpg,
    vatRate: vat,
    note: profile.note
  };
}

// ─── Column Definitions ───────────────────────────────────────────────────────
const DEFAULT_COLS = [
  { key: 'code',        label: 'Mã HS Code',         visible: true,  sortable: true  },
  { key: 'description', label: 'Mô tả biểu thuế',    visible: true,  sortable: true  },
  { key: 'importTax',   label: 'MFN (Không C/O)',    visible: true,  sortable: true, right: true },
  { key: 'prefTax',     label: 'Thuế có C/O',        visible: true,  sortable: true, right: true },
  { key: 'cbpg',        label: 'Thuế CBPG',          visible: true,  sortable: false, right: true },
  { key: 'vat',         label: 'VAT',                visible: true,  sortable: true, right: true },
  { key: 'co',          label: 'Chứng từ C/O',       visible: true,  sortable: false },
  { key: 'ordinaryTax', label: 'Thông thường',       visible: false, sortable: true, right: true },
  { key: 'notes',       label: 'Lưu ý khai báo',     visible: false, sortable: false },
];

function loadSavedCols() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_COLS);
    if (!raw) return DEFAULT_COLS.map(c => ({ ...c }));
    const saved = JSON.parse(raw);
    const cols = DEFAULT_COLS.map(c => ({
      ...c,
      visible: typeof saved[c.key] === 'boolean' ? saved[c.key] : c.visible
    }));
    return cols.filter(c => c.visible).length >= MIN_VISIBLE_COLS
      ? cols
      : DEFAULT_COLS.map(c => ({ ...c }));
  } catch {
    return DEFAULT_COLS.map(c => ({ ...c }));
  }
}

function saveCols(cols) {
  try {
    const map = {};
    cols.forEach(c => { map[c.key] = c.visible; });
    localStorage.setItem(STORAGE_KEY_COLS, JSON.stringify(map));
  } catch {}
}

function loadHsCatalog() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CUSTOM);
    if (!raw) return HS_CODE_DATA.map(x => ({ ...x }));
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      // Sync back into HS_CODE_DATA so products.js HS dropdown sees any custom additions too
      HS_CODE_DATA.length = 0;
      parsed.forEach(item => HS_CODE_DATA.push({ ...item }));
      return parsed.map(x => ({ ...x }));
    }
  } catch {}
  return HS_CODE_DATA.map(x => ({ ...x }));
}

function persistHsCatalog(list) {
  try {
    localStorage.setItem(STORAGE_KEY_CUSTOM, JSON.stringify(list));
    HS_CODE_DATA.length = 0;
    list.forEach(item => HS_CODE_DATA.push({ ...item }));
  } catch {}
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

function refreshIcons() {
  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
}

// ─── Module State ─────────────────────────────────────────────────────────────
let hsList         = [];
let filtered       = [];
let selectedIds    = new Set();
let sortCol        = 'code';
let sortDir        = 'asc';
let groupFilter    = 'ALL'; // 'ALL' | 'DTY' | 'POY' | 'FDY' | 'OTHER'
let countryLens    = '';    // '' (All) | 'CN' | 'TW' | 'TH' | 'KR' | 'JP' | 'MY' | 'ID' | 'IN'
let columns        = loadSavedCols();
let pageSize       = getMisaPageSize('xnk_hscodes_page_size', 20);
let pageCurrent    = 1;
let docClickClean  = null;

// ─── Entry Point ──────────────────────────────────────────────────────────────
export async function renderHsCodes(container) {
  if (typeof docClickClean === 'function') {
    docClickClean();
    docClickClean = null;
  }

  selectedIds.clear();
  sortCol = 'code';
  sortDir = 'asc';
  groupFilter = 'ALL';
  countryLens = '';
  pageCurrent = 1;

  container.innerHTML = `
    <div class="uwx-workspace">
      <!-- PRIMARY COMMAND & FILTER BAR -->
      <div class="uwx-toolbar">
        <div class="uwx-tb-left">
          <button type="button" id="btnHsAdd" class="uwx-btn uwx-btn-primary">
            <i data-lucide="plus"></i>
            <span>Thêm mã HS</span>
          </button>

          <span id="hsSelectionChip" class="uwx-sel-chip" style="display:none;">
            <span id="hsSelectionText">1 đã chọn</span>
            <button type="button" id="btnClearHsSelection" title="Bỏ chọn" aria-label="Bỏ chọn">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </span>

          <button type="button" id="btnHsLookup" class="uwx-btn" disabled title="Tra cứu biểu thuế theo quốc gia & tính thuế CBPG">
            <i data-lucide="scale"></i>
            <span>Tra cứu thuế &amp; CBPG</span>
          </button>

          <button type="button" id="btnHsEdit" class="uwx-btn" disabled title="Chỉnh sửa mã HS đang chọn">
            <i data-lucide="pencil"></i>
            <span>Sửa</span>
          </button>

          <button type="button" id="btnHsDelete" class="uwx-btn uwx-btn-danger" disabled title="Xóa mã HS đang chọn">
            <i data-lucide="trash-2"></i>
            <span>Xóa</span>
          </button>
        </div>

        <div class="uwx-tb-right">
          <!-- Segmented Subheading Filter -->
          <div class="uwx-seg" role="group" aria-label="Lọc phân nhóm sợi">
            <button type="button" class="uwx-seg-item active" data-hs-group="ALL">Tất cả</button>
            <button type="button" class="uwx-seg-item" data-hs-group="DTY">DTY</button>
            <button type="button" class="uwx-seg-item" data-hs-group="POY">POY</button>
            <button type="button" class="uwx-seg-item" data-hs-group="FDY">FDY</button>
            <button type="button" class="uwx-seg-item" data-hs-group="OTHER">Khác</button>
          </div>

          <!-- Country Origin Tariff Lens -->
          <select id="hsCountrySelect" class="uwx-select" aria-label="Chọn quốc gia xuất xứ áp biểu thuế" title="Chọn quốc gia xuất xứ để xem mức thuế nhập khẩu & CBPG tương ứng">
            <option value="">Xuất xứ: Tổng hợp MFN / FTA</option>
            ${COUNTRY_PROFILES.map(c => `<option value="${c.code}">Nhập từ: ${esc(c.name)}</option>`).join('')}
          </select>

          <!-- Search Box -->
          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="hsSearchInput" placeholder="Tìm mã HS, mô tả, Form E/D…" aria-label="Tìm mã HS Code hoặc mô tả biểu thuế" autocomplete="off">
            <button type="button" id="btnClearHsSearch" class="uwx-search-clear" title="Xóa từ khóa" aria-label="Xóa từ khóa tìm kiếm">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <!-- Export Excel -->
          <button type="button" id="btnHsExportExcel" class="uwx-btn" title="Xuất danh mục Biểu thuế & CBPG ra Excel (.xlsx)">
            <i data-lucide="file-spreadsheet"></i>
            <span>Xuất Excel</span>
          </button>

          <!-- Reset / Refresh Default Customs Schedule -->
          <button type="button" id="btnHsRefresh" class="uwx-btn uwx-btn-icon" title="Làm mới dữ liệu biểu thuế" aria-label="Làm mới danh mục biểu thuế">
            <i data-lucide="refresh-cw"></i>
          </button>

          <!-- Column Picker -->
          <div class="uwx-col-wrap" id="colPickerWrapHs">
            <button type="button" id="btnColPickerHs" class="uwx-btn uwx-btn-icon" title="Tùy chỉnh cột hiển thị (tối thiểu 3 cột)" aria-label="Tùy chỉnh cột hiển thị">
              <i data-lucide="sliders-horizontal"></i>
            </button>
            <div class="uwx-col-popover" id="colDropdownHs">
              <div class="uwx-col-head">Cột hiển thị (tối thiểu 3)</div>
              <div class="uwx-col-list" id="colCheckListHs"></div>
              <div class="uwx-col-foot">
                <button type="button" class="uwx-btn uwx-btn-xs" id="btnResetColsHs">Mặc định</button>
                <button type="button" class="uwx-btn uwx-btn-primary uwx-btn-xs" id="btnApplyColsHs">Áp dụng</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- DYNAMIC COUNTRY TARIFF CONTEXT BAR (Visible when a specific origin country is chosen) -->
      <div class="uwx-subbar" id="hsCountryBanner" style="display:none;">
        <div class="uwx-subbar-left" id="hsCountryBannerLeft"></div>
        <div class="uwx-subbar-right">
          <button type="button" class="uwx-btn uwx-btn-xs" id="btnClearCountryLens">Xem tất cả xuất xứ</button>
        </div>
      </div>

      <!-- FULL-HEIGHT DATA TABLE -->
      <div class="uwx-table-scroll">
        <table class="uwx-table" id="hsTable">
          <thead id="hsThead"></thead>
          <tbody id="hsTbody"></tbody>
        </table>
      </div>

      <!-- QUIET 1-LINE TARIFF LEDGER FOOTER -->
      <div class="uwx-ledger-foot" id="hsLedgerFoot"></div>

      <!-- PAGINATION BAR -->
      <div id="hsPaginationBar"></div>
    </div>
  `;

  refreshIcons();
  setupEvents();
  hsList = loadHsCatalog();
  renderHeader();
  applyFilterSort(false);
}

// ─── Filtering, Sorting & Country Banner ──────────────────────────────────────
function syncCountryBanner() {
  const banner = document.getElementById("hsCountryBanner");
  const left = document.getElementById("hsCountryBannerLeft");
  if (!banner || !left) return;

  const prof = COUNTRY_PROFILES.find(c => c.code === countryLens);
  if (!prof) {
    banner.style.display = 'none';
    return;
  }

  banner.style.display = 'flex';
  left.innerHTML = `
    <span class="hs-lens-indicator">
      <span>Đang áp biểu thuế nhập từ: ${esc(prof.name)}</span>
    </span>
    <span style="color:var(--text-secondary);">Hiệp định: <strong>${esc(prof.ftaName)}</strong> · Mẫu C/O: <strong>${esc(prof.coForm)}</strong></span>
    <span style="color:var(--text-muted);">— ${esc(prof.note)}</span>
  `;
}

function applyFilterSort(resetPage = true) {
  const q = (document.getElementById("hsSearchInput")?.value || '').toLowerCase().trim();

  filtered = hsList.filter(h => {
    const grp = h.yarnGroup || (h.code.startsWith('5402.33') ? 'DTY' : h.code.startsWith('5402.46') ? 'POY' : h.code.startsWith('5402.47') ? 'FDY' : 'OTHER');
    if (groupFilter !== 'ALL' && grp !== groupFilter) return false;
    if (!q) return true;
    return (
      h.code.toLowerCase().includes(q) ||
      (h.description || '').toLowerCase().includes(q) ||
      (h.co || '').toLowerCase().includes(q) ||
      (h.notes || '').toLowerCase().includes(q)
    );
  });

  if (sortCol) {
    filtered.sort((a, b) => {
      let va = a[sortCol];
      let vb = b[sortCol];
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      const cmp = String(va || '').localeCompare(String(vb || ''), 'vi', { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }

  if (resetPage) pageCurrent = 1;
  const maxPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  if (pageCurrent > maxPage) pageCurrent = maxPage;

  syncCountryBanner();
  renderHeader();
  renderTable();
  updateToolbar();
}

// ─── Header & Table Rendering ─────────────────────────────────────────────────
function getSortSVG(col) {
  if (sortCol !== col) {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`;
  }
  return sortDir === 'asc'
    ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>`
    : `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
}

function renderHeader() {
  const thead = document.getElementById("hsThead");
  if (!thead) return;
  const visCols = columns.filter(c => c.visible);
  const prof = COUNTRY_PROFILES.find(c => c.code === countryLens);

  thead.innerHTML = `
    <tr>
      <th class="uwx-col-check">
        <input type="checkbox" id="checkAllHs" title="Chọn tất cả trang này">
      </th>
      ${visCols.map(col => {
        let lbl = col.label;
        if (prof && col.key === 'prefTax') lbl = `Thuế có C/O (${prof.code})`;
        if (prof && col.key === 'cbpg') lbl = `Thuế CBPG (${prof.code})`;
        return `
          <th class="${col.sortable ? 'is-sortable' : ''} ${col.right ? 'uwx-th-right' : ''}" data-col="${col.key}">
            <span class="uwx-th-content">
              <span>${esc(lbl)}</span>
              ${col.sortable ? `<span class="uwx-sort-ind ${sortCol === col.key ? 'is-sorted' : ''}">${getSortSVG(col.key)}</span>` : ''}
            </span>
          </th>
        `;
      }).join('')}
      <th class="uwx-col-actions" style="width:108px; min-width:108px;">Thao tác</th>
    </tr>
  `;

  thead.querySelectorAll("th.is-sortable").forEach(th => {
    th.addEventListener("click", () => {
      const col = th.dataset.col;
      if (sortCol === col) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      else { sortCol = col; sortDir = 'asc'; }
      applyFilterSort(false);
    });
  });

  document.getElementById("checkAllHs")?.addEventListener("change", (e) => {
    const pageItems = getPageItems();
    pageItems.forEach(h => {
      if (e.target.checked) selectedIds.add(h.id);
      else selectedIds.delete(h.id);
    });
    renderTable();
    updateToolbar();
  });
}

function getPageItems() {
  const start = (pageCurrent - 1) * pageSize;
  return filtered.slice(start, start + pageSize);
}

function renderCoPills(coStr, highlightForm = '') {
  const list = String(coStr || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!list.length) return '<span class="uwx-muted-dash">—</span>';
  return `<div class="hs-co-list">${list.map(f => {
    const isHi = highlightForm && highlightForm.toLowerCase().includes(f.toLowerCase());
    return `<span class="hs-co-pill ${isHi ? 'is-highlight' : ''}">${esc(f)}</span>`;
  }).join('')}</div>`;
}

function renderTable() {
  const tbody = document.getElementById("hsTbody");
  if (!tbody) return;
  const visCols = columns.filter(c => c.visible);
  const items = getPageItems();

  if (items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${visCols.length + 2}" class="uwx-empty-cell">
          <div class="uwx-empty-box">
            <i data-lucide="inbox" style="width:28px;height:28px;opacity:0.45;"></i>
            <span class="uwx-empty-title">Không tìm thấy mã HS phù hợp</span>
            <span class="uwx-empty-sub">Thử thay đổi phân nhóm sợi hoặc từ khóa tra cứu</span>
          </div>
        </td>
      </tr>
    `;
    refreshIcons();
    renderHsLedgerFoot();
    renderPagination();
    return;
  }

  tbody.innerHTML = items.map(h => {
    const isSelected = selectedIds.has(h.id);
    const rates = computeCountryRates(h, countryLens);

    const cells = visCols.map(col => {
      switch (col.key) {
        case 'code':
          return `
            <td>
              <button type="button" class="hs-code-btn" data-detail-id="${esc(h.id)}" title="Mở tra cứu chi tiết Biểu thuế quốc gia & CBPG">
                <span>${esc(h.code)}</span>
              </button>
            </td>
          `;

        case 'description':
          return `
            <td class="hs-desc-cell" data-detail-id="${esc(h.id)}" title="Nhấn để tra cứu chi tiết biểu thuế & mô phỏng thuế Hải quan">
              <div class="hs-desc-main">${esc(h.description)}</div>
              ${h.notes ? `<div class="hs-desc-sub">${esc(h.notes)}</div>` : ''}
            </td>
          `;

        case 'importTax':
          return `<td class="uwx-num-cell"><span class="hs-rate ${rates.mfnRate === 0 ? 'hs-rate-zero' : 'hs-rate-mfn'}">${rates.mfnRate}%</span></td>`;

        case 'prefTax':
          if (countryLens && rates.hasFta === false) {
            return `<td class="uwx-num-cell" title="Đài Loan chưa có FTA ưu đãi đặc biệt với VN nên áp dụng mức MFN"><span class="hs-rate hs-rate-mfn">${rates.ftaRate}% (MFN)</span></td>`;
          }
          return `<td class="uwx-num-cell"><span class="hs-rate ${rates.ftaRate === 0 ? 'hs-rate-zero' : 'hs-rate-mfn'}">${rates.ftaRate}%</span></td>`;

        case 'cbpg':
          return `<td class="uwx-num-cell">${rates.isCbpgActive
            ? `<span class="hs-rate hs-rate-cbpg" title="Thuộc diện áp thuế Chống bán phá giá (QĐ 2652/QĐ-BCT)">${esc(rates.cbpgText)}</span>`
            : `<span class="hs-rate hs-rate-exempt">${esc(rates.cbpgText)}</span>`}</td>`;

        case 'vat':
          return `<td class="uwx-num-cell"><span class="hs-rate hs-rate-vat">${rates.vatRate}%</span></td>`;

        case 'ordinaryTax':
          return `<td class="uwx-num-cell"><span class="uwx-mono-text">${rates.ordinaryRate}%</span></td>`;

        case 'co':
          return `<td>${renderCoPills(countryLens ? rates.coForm : h.co, countryLens ? rates.coForm : '')}</td>`;

        case 'notes':
          return `<td class="hs-notes-cell" title="${esc(h.notes || '')}">${h.notes ? esc(h.notes) : '<span class="uwx-muted-dash">—</span>'}</td>`;

        default:
          return `<td></td>`;
      }
    }).join('');

    return `
      <tr data-id="${esc(h.id)}" class="${isSelected ? 'is-selected' : ''}">
        <td class="uwx-col-check">
          <input type="checkbox" class="row-checkbox" value="${esc(h.id)}" ${isSelected ? 'checked' : ''}>
        </td>
        ${cells}
        <td class="uwx-col-actions" style="width:108px; min-width:108px;">
          <div class="uwx-action-group">
            <button type="button" class="uwx-icon-btn" data-detail-id="${esc(h.id)}" title="Tra cứu Biểu thuế quốc gia & Tính thuế CBPG" aria-label="Tra cứu thuế và CBPG mã ${esc(h.code)}">
              <i data-lucide="scale"></i>
            </button>
            <button type="button" class="uwx-icon-btn" data-edit-id="${esc(h.id)}" title="Chỉnh sửa mã HS" aria-label="Chỉnh sửa mã HS ${esc(h.code)}">
              <i data-lucide="pencil"></i>
            </button>
            <button type="button" class="uwx-icon-btn is-danger" data-del-id="${esc(h.id)}" title="Xóa mã HS" aria-label="Xóa mã HS ${esc(h.code)}">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  refreshIcons();
  syncCheckAll();
  renderHsLedgerFoot();
  renderPagination();

  // Row Click & Double-Click
  tbody.querySelectorAll("tr[data-id]").forEach(tr => {
    tr.addEventListener("click", (e) => {
      if (e.target.closest("button") || e.target.closest("[data-detail-id]") || e.target.type === 'checkbox') return;
      const id = tr.dataset.id;
      if (selectedIds.has(id) && selectedIds.size === 1) selectedIds.clear();
      else { selectedIds.clear(); selectedIds.add(id); }
      renderTable();
      updateToolbar();
    });
    tr.addEventListener("dblclick", (e) => {
      if (e.target.closest("button") || e.target.type === 'checkbox') return;
      openHsDetailModal(tr.dataset.id, countryLens || 'CN');
    });
  });

  tbody.querySelectorAll(".row-checkbox").forEach(cb => {
    cb.addEventListener("change", (e) => {
      e.stopPropagation();
      if (cb.checked) selectedIds.add(cb.value);
      else selectedIds.delete(cb.value);
      cb.closest("tr")?.classList.toggle("is-selected", cb.checked);
      syncCheckAll();
      updateToolbar();
    });
  });

  tbody.querySelectorAll("[data-detail-id]").forEach(el => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      openHsDetailModal(el.getAttribute("data-detail-id"), countryLens || 'CN');
    });
  });

  tbody.querySelectorAll("[data-edit-id]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openHsForm(btn.getAttribute("data-edit-id"));
    });
  });

  tbody.querySelectorAll("[data-del-id]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteHs(btn.getAttribute("data-del-id"));
    });
  });
}

function renderHsLedgerFoot() {
  const foot = document.getElementById("hsLedgerFoot");
  if (!foot) return;
  const cbpgCount = filtered.filter(h => Boolean(h.cbpgSubject)).length;
  const zeroMfnCount = filtered.filter(h => Number(h.importTax ?? 0) === 0).length;
  const prof = COUNTRY_PROFILES.find(c => c.code === countryLens);

  foot.innerHTML = `
    <div class="uwx-ledger-metrics">
      <span class="uwx-ledger-metric is-in">Biểu thuế: <strong>${filtered.length}</strong> mã HS</span>
      <span class="uwx-ledger-metric">Diện CBPG (AD10): <strong style="color:${cbpgCount > 0 ? 'var(--amis-red)' : 'var(--text-main)'};">${cbpgCount}</strong></span>
      <span class="uwx-ledger-metric is-out">MFN 0%: <strong>${zeroMfnCount}</strong></span>
      ${prof ? `<span class="uwx-ledger-metric">Đang áp xuất xứ: <strong>${esc(prof.name)}</strong></span>` : ''}
    </div>
    <span style="font-size:11.5px; color:var(--text-muted);">Căn cứ NĐ 26/2023/NĐ-CP &amp; QĐ 2652/QĐ-BCT • Nhấn mã HS để mô phỏng thuế VNACCS</span>
  `;
}

function syncCheckAll() {
  const chk = document.getElementById("checkAllHs");
  if (!chk) return;
  const pageItems = getPageItems();
  chk.checked = pageItems.length > 0 && pageItems.every(h => selectedIds.has(h.id));
  chk.indeterminate = !chk.checked && pageItems.some(h => selectedIds.has(h.id));
}

function updateToolbar() {
  const count = selectedIds.size;
  const hasOne = count >= 1;
  document.getElementById("btnHsLookup")?.toggleAttribute("disabled", !hasOne);
  document.getElementById("btnHsEdit")?.toggleAttribute("disabled", !hasOne);
  document.getElementById("btnHsDelete")?.toggleAttribute("disabled", !hasOne);

  const chip = document.getElementById("hsSelectionChip");
  const chipTxt = document.getElementById("hsSelectionText");
  if (chip && chipTxt) {
    chip.style.display = hasOne ? 'inline-flex' : 'none';
    chipTxt.textContent = `${count} đã chọn`;
  }
}

function renderPagination() {
  renderMisaPagination('hsPaginationBar', {
    total: filtered.length,
    page: pageCurrent,
    pageSize,
    storageKey: 'xnk_hscodes_page_size',
    label: 'mã HS',
    scrollTarget: '.uwx-table-scroll',
    onPageChange: (p) => { pageCurrent = p; renderTable(); },
    onPageSizeChange: (sz) => { pageSize = sz; pageCurrent = 1; renderTable(); }
  });
}

// ─── Tra Cứu Chi Tiết Biểu Thuế & CBPG Modal (Redesigned Studio UI) ───────────
function openHsDetailModal(id, defaultCountryIso = 'CN') {
  const item = hsList.find(x => x.id === id) || hsList[0];
  if (!item) return;

  const mfn = Number(item.importTax ?? 3);
  const ord = Number(item.ordinaryTax ?? +(mfn > 0 ? mfn * 1.5 : 5).toFixed(2));
  const vat = Number(item.vat ?? 8);
  const hasCBPG = Boolean(item.cbpgSubject);

  const simOriginOptions = [
    { key: 'CN_TK',  iso: 'CN', label: 'Trung Quốc — Nhóm Tongkun Group (CBPG 3.36%)', hasFta: true, coName: 'C/O Form E / RCEP', cbpg: hasCBPG ? 3.36 : 0 },
    { key: 'CN_XFM', iso: 'CN', label: 'Trung Quốc — Nhóm Xinfengming (CBPG 4.92%)',   hasFta: true, coName: 'C/O Form E / RCEP', cbpg: hasCBPG ? 4.92 : 0 },
    { key: 'CN_HL',  iso: 'CN', label: 'Trung Quốc — Hengli Chemical Fibre (CBPG 6.85%)', hasFta: true, coName: 'C/O Form E / RCEP', cbpg: hasCBPG ? 6.85 : 0 },
    { key: 'CN_BIL', iso: 'CN', label: 'Trung Quốc — Billion Industrial (CBPG 9.72%)', hasFta: true, coName: 'C/O Form E / RCEP', cbpg: hasCBPG ? 9.72 : 0 },
    { key: 'CN_OTH', iso: 'CN', label: `Trung Quốc — NSX khác / Thiếu giấy NSX (${hasCBPG ? 'CBPG 17.45%' : '0% CBPG'})`, hasFta: true, coName: 'C/O Form E / RCEP', cbpg: hasCBPG ? 17.45 : 0 },
    { key: 'TW_ALL', iso: 'TW', label: 'Đài Loan — Shinkong / Far Eastern / Long Cheng (0% CBPG, không có FTA)', hasFta: false, coName: 'C/O Đài Loan (MFN)', cbpg: 0 },
    { key: 'TH_ALL', iso: 'TH', label: 'Thái Lan — Nội khối ASEAN (0% CBPG, Form D)',  hasFta: true, coName: 'C/O Form D / RCEP', cbpg: 0 },
    { key: 'KR_ALL', iso: 'KR', label: 'Hàn Quốc — Hyosung / Huvis (0% CBPG, Form VK/AK)', hasFta: true, coName: 'C/O Form VK / AK', cbpg: 0 },
    { key: 'JP_ALL', iso: 'JP', label: 'Nhật Bản — VJEPA / CPTPP (0% CBPG)',           hasFta: true, coName: 'C/O Form VJ / CPTPP', cbpg: 0 },
    { key: 'MY_ALL', iso: 'MY', label: `Malaysia — Nội khối ASEAN (${hasCBPG ? 'CBPG 21.23%' : '0% CBPG'})`, hasFta: true, coName: 'C/O Form D / CPTPP', cbpg: hasCBPG ? 21.23 : 0 },
    { key: 'ID_ALL', iso: 'ID', label: `Indonesia — Nội khối ASEAN (${hasCBPG ? 'CBPG 21.94%' : '0% CBPG'})`, hasFta: true, coName: 'C/O Form D / RCEP', cbpg: hasCBPG ? 21.94 : 0 },
    { key: 'IN_ALL', iso: 'IN', label: `Ấn Độ — Reliance / AIFTA (${hasCBPG ? 'CBPG 54.90%' : '0% CBPG'})`, hasFta: true, coName: 'C/O Form AI', cbpg: hasCBPG ? 54.90 : 0 }
  ];

  const defaultOptKey = simOriginOptions.find(o => o.iso === defaultCountryIso)?.key || 'CN_TK';

  const contentHtml = `
    <div class="hsd-shell">
      <!-- HERO CLASSIFICATION HEADER -->
      <div class="hsd-hero">
        <div class="hsd-hero-left">
          <div class="hsd-chapter-meta">
            <span>Chương 54 · Sợi filament nhân tạo</span>
            <span>•</span>
            <span class="status-chip ${hasCBPG ? 'chip-cancelled' : 'chip-delivered'}">
              ${hasCBPG ? 'Thuộc diện áp thuế CBPG (QĐ 2652/QĐ-BCT)' : 'Không thuộc diện áp thuế CBPG'}
            </span>
          </div>
          <div class="hsd-code-row">
            <span class="hsd-code-num">${esc(item.code)}</span>
            <button type="button" class="hsd-copy-btn" id="btnCopyHsCode">
              <i data-lucide="copy" style="width:12.5px;height:12.5px;"></i>
              <span>Sao chép mã</span>
            </button>
          </div>
          <div class="hsd-desc">${esc(item.description)}</div>
        </div>

        <div class="hsd-hero-metrics">
          <div class="hsd-stat-box">
            <span class="hsd-stat-lbl">Thuế MFN</span>
            <span class="hsd-stat-val">${mfn}%</span>
          </div>
          <div class="hsd-stat-box">
            <span class="hsd-stat-lbl">Ưu đãi FTA</span>
            <span class="hsd-stat-val" style="color:var(--amis-green);">${Number(item.prefTax ?? 0)}%</span>
          </div>
          <div class="hsd-stat-box">
            <span class="hsd-stat-lbl">Thông thường</span>
            <span class="hsd-stat-val">${ord}%</span>
          </div>
          <div class="hsd-stat-box">
            <span class="hsd-stat-lbl">Thuế GTGT</span>
            <span class="hsd-stat-val" style="color:var(--brand-primary);">${vat}%</span>
          </div>
        </div>
      </div>

      <!-- MODAL NAVIGATION TABS -->
      <div class="hsd-tabs" role="tablist">
        <button type="button" class="hsd-tab-btn active" data-hsd-tab="countries">
          <i data-lucide="globe"></i>
          <span>Thuế nhập khẩu theo Quốc gia &amp; FTA</span>
        </button>
        <button type="button" class="hsd-tab-btn" data-hsd-tab="cbpg">
          <i data-lucide="shield-alert"></i>
          <span>Biểu thuế CBPG theo Nhà sản xuất</span>
        </button>
        <button type="button" class="hsd-tab-btn" data-hsd-tab="simulator">
          <i data-lucide="calculator"></i>
          <span>Mô phỏng &amp; Tính thuế VNACCS</span>
        </button>
      </div>

      <!-- TAB 1: COUNTRY & FTA TARIFF MATRIX -->
      <div class="hsd-pane active" data-hsd-pane="countries">
        <div class="hsd-callout">
          <i data-lucide="book-open"></i>
          <div>
            <strong>Căn cứ pháp lý:</strong> Biểu thuế NK ưu đãi MFN &amp; các Hiệp định FTA theo <strong>Nghị định 26/2023/NĐ-CP</strong>; Thuế NK thông thường áp dụng <strong>${mfn > 0 ? `150% MFN (${ord}%)` : `mức sàn ${ord}% (khi MFN = 0%)`}</strong> theo Điều 5 Luật Thuế XNK số 107/2016/QH13 (áp dụng khi hàng hóa không có xuất xứ từ nước/vùng lãnh thổ có thỏa thuận MFN với Việt Nam).
          </div>
        </div>

        <div class="hsd-table-wrap">
          <table class="hsd-table">
            <thead>
              <tr>
                <th>Quốc gia xuất xứ</th>
                <th>Khung Hiệp định</th>
                <th>Chứng từ C/O</th>
                <th style="text-align:right;">Không C/O (MFN)</th>
                <th style="text-align:right;">Có C/O hợp lệ</th>
                <th style="text-align:right;">Thuế CBPG</th>
                <th>Ghi chú áp dụng thực tế</th>
                <th style="text-align:center;">Tính thử</th>
              </tr>
            </thead>
            <tbody>
              ${COUNTRY_PROFILES.map(c => {
                const r = computeCountryRates(item, c.code);
                return `
                  <tr>
                    <td>
                      <span class="hsd-country-cell">
                        <span class="hsd-iso-badge">${c.code}</span>
                        <span>${esc(c.name)}</span>
                      </span>
                    </td>
                    <td style="color:var(--text-secondary); font-weight:500;">${esc(c.ftaName)}</td>
                    <td>${renderCoPills(c.coForm)}</td>
                    <td style="text-align:right;"><span class="hs-rate ${r.mfnRate === 0 ? 'hs-rate-zero' : 'hs-rate-mfn'}">${r.mfnRate}%</span></td>
                    <td style="text-align:right;">
                      ${c.hasFta
                        ? `<span class="hs-rate hs-rate-zero">${r.ftaRate}%</span>`
                        : `<span class="hs-rate hs-rate-mfn" title="Chưa có FTA song phương nên vẫn áp mức MFN">${r.ftaRate}% (MFN)</span>`}
                    </td>
                    <td style="text-align:right;">
                      ${r.isCbpgActive
                        ? `<span class="hs-rate hs-rate-cbpg">${esc(r.cbpgText)}</span>`
                        : `<span class="hs-rate hs-rate-exempt">0%</span>`}
                    </td>
                    <td class="hsd-note-col">${esc(c.note)}</td>
                    <td style="text-align:center; white-space:nowrap;">
                      <button type="button" class="uwx-btn uwx-btn-xs" data-jump-sim="${c.code}" title="Mô phỏng tính thuế cho lô hàng nhập từ ${esc(c.name)}">
                        Tính thuế
                      </button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- TAB 2: ANTI-DUMPING (CBPG) SCHEDULE BY PRODUCER -->
      <div class="hsd-pane" data-hsd-pane="cbpg">
        ${hasCBPG ? `
          <div class="hsd-callout is-warning">
            <i data-lucide="alert-triangle"></i>
            <div>
              <strong>Vụ việc AD10 / Gia hạn ER01.AD10 (Quyết định 2652/QĐ-BCT ngày 13/10/2026 — hiệu lực đến 15/10/2031):</strong>
              Dù được hưởng thuế NK <strong>0%</strong> theo C/O Form E, Form D hoặc Form AI, mặt hàng mã <strong>${esc(item.code)}</strong> nhập khẩu từ <strong>Trung Quốc, Ấn Độ, Indonesia và Malaysia</strong> vẫn bắt buộc kê khai và nộp bổ sung thuế Chống bán phá giá. Để hưởng mức thuế riêng thấp (3.36%–9.72%), bộ chứng từ phải có đầy đủ <strong>C/O hợp lệ + Giấy chứng nhận nhà sản xuất (Manufacturer Certificate)</strong> khớp tên trên Invoice.
            </div>
          </div>

          <div class="hsd-table-wrap">
            <table class="hsd-table">
              <thead>
                <tr>
                  <th>Xuất xứ</th>
                  <th>Tập đoàn / Nhà sản xuất sợi</th>
                  <th>Phân nhóm áp thuế</th>
                  <th style="text-align:right;">Thuế suất CBPG</th>
                  <th>Điều kiện hồ sơ Hải quan</th>
                </tr>
              </thead>
              <tbody>
                ${CBPG_PRODUCER_SCHEDULE.map(row => `
                  <tr>
                    <td>
                      <span class="hsd-country-cell">
                        <span class="hsd-iso-badge">${row.iso}</span>
                        <span>${esc(row.country)}</span>
                      </span>
                    </td>
                    <td style="font-weight:500;">${esc(row.producer)}</td>
                    <td><span class="status-chip ${row.rate > 0 ? 'chip-customs' : 'chip-delivered'}">${esc(row.tier)}</span></td>
                    <td style="text-align:right;">
                      ${row.rate > 0
                        ? `<span class="hs-rate hs-rate-cbpg">${row.rate.toFixed(2)}%</span>`
                        : `<span class="hs-rate hs-rate-zero">0%</span>`}
                    </td>
                    <td style="color:var(--text-muted); font-size:12px;">${esc(row.docReq)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div class="hsd-callout">
            <i data-lucide="shield-check"></i>
            <div>
              <strong>Không thuộc diện chịu thuế Chống bán phá giá (CBPG):</strong>
              Mã HS <strong>${esc(item.code)}</strong> nằm ngoài danh mục 6 mã sợi dài làm từ polyester (5402.33.10, 5402.33.90, 5402.46.10, 5402.46.90, 5402.47.10, 5402.47.90) bị áp thuế CBPG theo Quyết định 2652/QĐ-BCT. Doanh nghiệp chỉ cần nộp thuế NK (MFN hoặc 0% theo C/O FTA) và thuế GTGT (${vat}%).
            </div>
          </div>
        `}
      </div>

      <!-- TAB 3: VNACCS CUSTOMS TAX SIMULATOR -->
      <div class="hsd-pane" data-hsd-pane="simulator">
        <div class="hsd-sim-grid">
          <div class="hsd-sim-inputs">
            <div class="sdw-field">
              <label class="sdw-label" for="simOriginSelect">Xuất xứ &amp; Nhà sản xuất</label>
              <select id="simOriginSelect" class="sdw-select">
                ${simOriginOptions.map(o => `<option value="${o.key}" ${o.key === defaultOptKey ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
              </select>
            </div>

            <div class="sdw-field">
              <label class="sdw-label" for="simCoStatus">Trạng thái Chứng nhận xuất xứ (C/O)</label>
              <select id="simCoStatus" class="sdw-select">
                <option value="fta" selected>Có C/O hợp lệ theo Hiệp định (hoặc C/O Đài Loan)</option>
                <option value="mfn">Không có C/O ưu đãi — Áp thuế MFN (${mfn}%)</option>
                <option value="ordinary">Không rõ xuất xứ — Áp thuế Thông thường (${ord}%)</option>
              </select>
            </div>

            <div class="sdw-grid-3">
              <div class="sdw-field">
                <label class="sdw-label" for="simCifUsd">Trị giá CIF (USD)</label>
                <input type="number" id="simCifUsd" class="sdw-input" min="0" step="100" value="30000" style="font-family:var(--font-mono); font-weight:600;">
              </div>
              <div class="sdw-field">
                <label class="sdw-label" for="simQtyKg">Khối lượng (kg)</label>
                <input type="number" id="simQtyKg" class="sdw-input" min="1" step="100" value="12000" style="font-family:var(--font-mono);">
              </div>
              <div class="sdw-field">
                <label class="sdw-label" for="simExRate">Tỷ giá HQ (VNĐ/USD)</label>
                <input type="number" id="simExRate" class="sdw-input" min="1000" step="10" value="25450" style="font-family:var(--font-mono);">
              </div>
            </div>

            <div class="sdw-hint" id="simRuleHint"></div>
          </div>

          <div class="hsd-sim-ledger">
            <div>
              <div class="hsd-ledger-title">Bảng kê tính thuế VNACCS dự kiến</div>
              <div class="hsd-ledger-rows" style="margin-top:12px;">
                <div class="hsd-ledger-row">
                  <span class="hsd-ledger-row-lbl">Trị giá tính thuế (CIF quy đổi)</span>
                  <span class="hsd-ledger-row-val" id="simOutCifVnd">0 ₫</span>
                </div>
                <div class="hsd-ledger-row">
                  <span class="hsd-ledger-row-lbl">1. Thuế Nhập khẩu <small id="simOutNkPct">(0%)</small></span>
                  <span class="hsd-ledger-row-val" id="simOutNkVal" style="color:var(--brand-primary);">0 ₫</span>
                </div>
                <div class="hsd-ledger-row">
                  <span class="hsd-ledger-row-lbl">2. Thuế Chống bán phá giá <small id="simOutCbpgPct">(0%)</small></span>
                  <span class="hsd-ledger-row-val" id="simOutCbpgVal" style="color:var(--amis-red);">0 ₫</span>
                </div>
                <div class="hsd-ledger-row">
                  <span class="hsd-ledger-row-lbl">3. Thuế GTGT <small>(CIF + NK + CBPG) × ${vat}%</small></span>
                  <span class="hsd-ledger-row-val" id="simOutVatVal">0 ₫</span>
                </div>
              </div>
            </div>

            <div>
              <div class="hsd-ledger-total">
                <span class="hsd-ledger-total-lbl">Tổng thuế nộp Hải quan</span>
                <span class="hsd-ledger-total-val" id="simOutTotalVal">0 ₫</span>
              </div>
              <div class="hsd-sim-foot-note" style="margin-top:8px;">
                <span id="simOutPerKg">Thuế bình quân: 0 ₫/kg</span>
                <span id="simOutTotalUsd">Quy đổi: $0.00</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-default" id="btnHsDetailEdit">
      <i data-lucide="pencil" style="width:14px;height:14px;"></i>
      <span>Sửa mã HS này</span>
    </button>
    <button type="button" class="btn btn-primary" onclick="window.closeModal()">Đóng tra cứu</button>
  `;

  openModal(
    `Tra Cứu Chi Tiết Biểu Thuế & CBPG: HS <span style="font-family:var(--font-mono);color:var(--brand-primary);">${esc(item.code)}</span>`,
    contentHtml,
    footerHtml,
    { width: '1120px' }
  );
  refreshIcons();

  const modalRoot = document.getElementById("modalContainer") || document;

  // Copy HS Code
  modalRoot.querySelector("#btnCopyHsCode")?.addEventListener("click", () => {
    navigator.clipboard?.writeText(item.code);
    showToast(`Đã sao chép mã HS ${item.code}`, "success");
  });

  // Switch to Edit Drawer
  modalRoot.querySelector("#btnHsDetailEdit")?.addEventListener("click", () => {
    closeModal();
    openHsForm(item.id);
  });

  // Tab switching
  const switchTab = (tabName) => {
    modalRoot.querySelectorAll("[data-hsd-tab]").forEach(b => b.classList.toggle("active", b.getAttribute("data-hsd-tab") === tabName));
    modalRoot.querySelectorAll("[data-hsd-pane]").forEach(p => p.classList.toggle("active", p.getAttribute("data-hsd-pane") === tabName));
  };

  modalRoot.querySelectorAll("[data-hsd-tab]").forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.getAttribute("data-hsd-tab")));
  });

  // Jump from Country Matrix row straight into Simulator pre-configured for that country
  modalRoot.querySelectorAll("[data-jump-sim]").forEach(btn => {
    btn.addEventListener("click", () => {
      const iso = btn.getAttribute("data-jump-sim");
      const sel = modalRoot.querySelector("#simOriginSelect");
      const match = simOriginOptions.find(o => o.iso === iso);
      if (sel && match) sel.value = match.key;
      switchTab('simulator');
      recalcSim();
    });
  });

  // Live VNACCS Tax Simulator Engine with Input Constraints
  const recalcSim = () => {
    const optKey = modalRoot.querySelector("#simOriginSelect")?.value || defaultOptKey;
    const coMode = modalRoot.querySelector("#simCoStatus")?.value || 'fta';
    const cifRaw = Math.max(0, parseFloat(modalRoot.querySelector("#simCifUsd")?.value) || 0);
    const qtyKg  = Math.max(1, parseFloat(modalRoot.querySelector("#simQtyKg")?.value) || 1);
    const exRate = Math.max(1, parseFloat(modalRoot.querySelector("#simExRate")?.value) || 25450);

    const opt = simOriginOptions.find(o => o.key === optKey) || simOriginOptions[0];

    let nkPct = mfn;
    if (coMode === 'fta') {
      nkPct = opt.hasFta ? Number(item.prefTax ?? 0) : mfn;
    } else if (coMode === 'ordinary') {
      nkPct = ord;
    }

    // Note: If no C/O at all for a CBPG-subject HS code, customs may apply the highest country-wide CBPG rate if origin cannot prove exemption
    const cbpgPct = coMode === 'ordinary' && hasCBPG ? Math.max(opt.cbpg, 17.45) : opt.cbpg;

    const cifVnd  = cifRaw * exRate;
    const nkVnd   = cifVnd * (nkPct / 100);
    const cbpgVnd = cifVnd * (cbpgPct / 100);
    const vatVnd  = (cifVnd + nkVnd + cbpgVnd) * (vat / 100);
    const totVnd  = nkVnd + cbpgVnd + vatVnd;
    const totUsd  = exRate > 0 ? totVnd / exRate : 0;
    const perKgVnd = totVnd / qtyKg;

    const setTxt = (sel, txt) => {
      const el = modalRoot.querySelector(sel);
      if (el) el.textContent = txt;
    };

    setTxt("#simOutCifVnd", `${Math.round(cifVnd).toLocaleString('vi-VN')} ₫`);
    setTxt("#simOutNkPct", `(${nkPct}%)`);
    setTxt("#simOutNkVal", `${Math.round(nkVnd).toLocaleString('vi-VN')} ₫`);
    setTxt("#simOutCbpgPct", `(${cbpgPct.toFixed(2)}%)`);
    setTxt("#simOutCbpgVal", `${Math.round(cbpgVnd).toLocaleString('vi-VN')} ₫`);
    setTxt("#simOutVatVal", `${Math.round(vatVnd).toLocaleString('vi-VN')} ₫`);
    setTxt("#simOutTotalVal", `${Math.round(totVnd).toLocaleString('vi-VN')} ₫`);
    setTxt("#simOutPerKg", `Chi phí thuế / kg: ${Math.round(perKgVnd).toLocaleString('vi-VN')} ₫/kg`);
    setTxt("#simOutTotalUsd", `Tương đương: $${totUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

    const hintEl = modalRoot.querySelector("#simRuleHint");
    if (hintEl) {
      if (!opt.hasFta && coMode === 'fta') {
        hintEl.textContent = `Lưu ý: Đài Loan chưa có FTA song phương với Việt Nam nên dù có C/O Đài Loan vẫn tính thuế MFN (${mfn}%), nhưng được miễn hoàn toàn thuế CBPG (0%).`;
      } else if (cbpgPct > 0) {
        hintEl.textContent = `Lưu ý VNACCS: Thuế GTGT (${vat}%) được tính gộp trên tổng (Trị giá CIF + Thuế NK ${nkPct}% + Thuế CBPG ${cbpgPct.toFixed(2)}%). Yêu cầu đính kèm ${opt.coName}.`;
      } else {
        hintEl.textContent = `Áp dụng ${opt.coName}: Hưởng thuế NK ${nkPct}% và không chịu thuế Chống bán phá giá.`;
      }
    }
  };

  modalRoot.querySelector("#simOriginSelect")?.addEventListener("change", recalcSim);
  modalRoot.querySelector("#simCoStatus")?.addEventListener("change", recalcSim);
  modalRoot.querySelector("#simCifUsd")?.addEventListener("input", recalcSim);
  modalRoot.querySelector("#simQtyKg")?.addEventListener("input", recalcSim);
  modalRoot.querySelector("#simExRate")?.addEventListener("input", recalcSim);
  recalcSim();
}

// ─── CRUD Slide-Over Form Drawer (with Strict Validations & Auto-Format) ──────
function formatHsCodeInput(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}.${digits.slice(4)}`;
  return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 8)}`;
}

function openHsForm(id) {
  const item   = id ? hsList.find(x => x.id === id) : null;
  const isEdit = !!item;

  const titleHtml = `<span class="sdw-badge">Biểu thuế HS</span><span>${isEdit ? `Chỉnh sửa mã HS: <strong style="font-family:var(--font-mono);">${esc(item.code)}</strong>` : 'Thêm mới mã HS &amp; Biểu thuế'}</span>`;

  const curGroup = item?.yarnGroup || 'DTY';

  const bodyHtml = `
    <form id="hsDrawerForm" class="sdw-form" autocomplete="off">
      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">Phân loại mã hàng Hải quan</span>
          <span class="sdw-section-sub">Chuẩn 8 chữ số theo Danh mục hàng hóa XNK Việt Nam</span>
        </div>

        <div class="sdw-grid-3" style="margin-bottom:12px;">
          <div class="sdw-field">
            <label class="sdw-label required">Mã HS Code (8 số)</label>
            <input type="text" id="fhCode" class="sdw-input" required value="${esc(item?.code || '')}" placeholder="VD: 5402.33.90" style="font-family:var(--font-mono); font-weight:700;">
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Phân nhóm sợi</label>
            <select id="fhGroup" class="sdw-select">
              <option value="DTY" ${curGroup === 'DTY' ? 'selected' : ''}>DTY — Sợi dún (5402.33)</option>
              <option value="POY" ${curGroup === 'POY' ? 'selected' : ''}>POY — Định hướng 1 phần (5402.46)</option>
              <option value="FDY" ${curGroup === 'FDY' ? 'selected' : ''}>FDY — Sợi kéo hoàn toàn (5402.47)</option>
              <option value="OTHER" ${curGroup === 'OTHER' ? 'selected' : ''}>Nhóm sợi khác</option>
            </select>
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Mẫu C/O ưu đãi áp dụng</label>
            <input type="text" id="fhCo" class="sdw-input" value="${esc(item?.co || 'Form E, Form D, Form VK, RCEP')}" placeholder="Form E, Form D, RCEP...">
          </div>
        </div>

        <div class="sdw-field">
          <label class="sdw-label required">Mô tả hàng hóa theo Biểu thuế</label>
          <textarea id="fhDesc" class="sdw-textarea" required rows="2" placeholder="Nhập mô tả chi tiết theo Biểu thuế XNK hiện hành...">${esc(item?.description || '')}</textarea>
        </div>
      </div>

      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">Thuế suất áp dụng (%) &amp; Phòng vệ thương mại</span>
          <span class="sdw-section-sub">Ràng buộc giá trị hợp lệ từ 0% đến 150%</span>
        </div>

        <div class="hs-form-rates" style="margin-bottom:14px;">
          <div class="sdw-field">
            <label class="sdw-label required">Thuế MFN</label>
            <div class="hs-rate-input-wrap">
              <input type="number" step="0.1" min="0" max="150" id="fhImport" class="sdw-input" required value="${item?.importTax ?? 3}">
              <span class="hs-rate-suffix">%</span>
            </div>
          </div>
          <div class="sdw-field">
            <label class="sdw-label required">Ưu đãi có C/O</label>
            <div class="hs-rate-input-wrap">
              <input type="number" step="0.1" min="0" max="150" id="fhPref" class="sdw-input" required value="${item?.prefTax ?? 0}">
              <span class="hs-rate-suffix">%</span>
            </div>
          </div>
          <div class="sdw-field">
            <label class="sdw-label">Thông thường</label>
            <div class="hs-rate-input-wrap">
              <input type="number" step="0.1" min="0" max="150" id="fhOrdinary" class="sdw-input" value="${item?.ordinaryTax ?? 4.5}">
              <span class="hs-rate-suffix">%</span>
            </div>
          </div>
          <div class="sdw-field">
            <label class="sdw-label required">Thuế GTGT (VAT)</label>
            <div class="hs-rate-input-wrap">
              <input type="number" step="0.1" min="0" max="30" id="fhVat" class="sdw-input" required value="${item?.vat ?? 8}">
              <span class="hs-rate-suffix">%</span>
            </div>
          </div>
        </div>

        <div class="sdw-field" style="margin-bottom:12px;">
          <label class="uwx-check-toggle">
            <input type="checkbox" id="fhCbpgSubject" ${item ? (item.cbpgSubject ? 'checked' : '') : 'checked'}>
            <span>Mã HS này thuộc diện áp thuế Chống bán phá giá sợi Polyester (QĐ 2652/QĐ-BCT: TQ, Ấn Độ, Indonesia, Malaysia)</span>
          </label>
        </div>

        <div class="sdw-field">
          <label class="sdw-label">Ghi chú nghiệp vụ khai báo</label>
          <input type="text" id="fhNotes" class="sdw-input" value="${esc(item?.notes || '')}" placeholder="Lưu ý chứng từ Manufacturer Certificate, kiểm tra hợp quy...">
        </div>
      </div>
    </form>
  `;

  const footerHtml = `
    <div class="sdw-footer-left">Tự động định dạng chuẩn XXXX.XX.XX</div>
    <div class="sdw-footer-right">
      <button type="button" class="btn btn-default" onclick="window.closeModal()">Hủy bỏ</button>
      <button type="submit" form="hsDrawerForm" class="btn btn-primary">
        <i data-lucide="check" style="width:14px;height:14px;"></i>
        <span>${isEdit ? 'Lưu cập nhật' : 'Thêm mã HS'}</span>
      </button>
    </div>
  `;

  openDrawer(titleHtml, bodyHtml, footerHtml, '720px');
  refreshIcons();

  const codeInp = document.getElementById("fhCode");
  const mfnInp  = document.getElementById("fhImport");
  const ordInp  = document.getElementById("fhOrdinary");

  codeInp?.addEventListener("blur", () => {
    if (codeInp.value.trim()) codeInp.value = formatHsCodeInput(codeInp.value);
  });

  // Auto-calculate Ordinary rate = 150% MFN (or 5% when MFN=0) per Law 107/2016/QH13
  mfnInp?.addEventListener("input", () => {
    const m = parseFloat(mfnInp.value) || 0;
    if (ordInp) ordInp.value = m > 0 ? +(m * 1.5).toFixed(2) : 5;
  });

  document.getElementById("hsDrawerForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const formattedCode = formatHsCodeInput(codeInp?.value || '');
    const desc = document.getElementById("fhDesc")?.value.trim() || '';

    if (!/^\d{4}\.\d{2}\.\d{2}$/.test(formattedCode)) {
      showToast("Mã HS phải gồm đủ 8 chữ số theo chuẩn Hải quan Việt Nam (VD: 5402.33.90)", "error");
      codeInp?.focus();
      return;
    }
    if (!desc) {
      showToast("Vui lòng nhập mô tả hàng hóa cho mã HS", "error");
      return;
    }

    const dup = hsList.find(x => x.code === formattedCode && (!isEdit || x.id !== item.id));
    if (dup) {
      showToast(`Mã HS ${formattedCode} đã tồn tại trong biểu thuế`, "error");
      return;
    }

    const importTax   = Math.min(150, Math.max(0, parseFloat(mfnInp?.value) || 0));
    const prefTax     = Math.min(150, Math.max(0, parseFloat(document.getElementById("fhPref")?.value) || 0));
    const ordinaryTax = Math.min(150, Math.max(0, parseFloat(ordInp?.value) || 0));
    const vat         = Math.min(30,  Math.max(0, parseFloat(document.getElementById("fhVat")?.value) || 0));

    const entry = {
      code: formattedCode,
      yarnGroup: document.getElementById("fhGroup")?.value || 'OTHER',
      description: desc,
      importTax,
      ordinaryTax,
      prefTax,
      vat,
      exciseTax: 0,
      cbpgSubject: Boolean(document.getElementById("fhCbpgSubject")?.checked),
      co: document.getElementById("fhCo")?.value.trim() || 'Form E, Form D',
      notes: document.getElementById("fhNotes")?.value.trim() || ''
    };

    if (isEdit) {
      Object.assign(item, entry);
      showToast(`Đã cập nhật biểu thuế mã HS ${formattedCode}`, "success");
    } else {
      hsList.unshift({ id: 'hs_' + Date.now(), ...entry });
      showToast(`Đã thêm mã HS ${formattedCode} vào biểu thuế`, "success");
    }

    persistHsCatalog(hsList);
    closeModal();
    applyFilterSort(false);
  });
}

// ─── Delete & Export ──────────────────────────────────────────────────────────
async function deleteHs(id) {
  const h = hsList.find(x => x.id === id);
  const ok = await showConfirm({
    title: 'Xóa mã HS khỏi biểu thuế',
    message: 'Bạn có chắc chắn muốn xóa mã HS này khỏi danh mục tham chiếu?',
    highlight: h?.code || id,
    type: 'danger',
    confirmText: 'Xóa mã HS'
  });
  if (!ok) return;

  hsList = hsList.filter(x => x.id !== id);
  selectedIds.delete(id);
  persistHsCatalog(hsList);
  showToast("Đã xóa mã HS khỏi biểu thuế", "success");
  applyFilterSort(false);
}

function exportHsExcel() {
  if (!filtered.length) {
    showToast("Không có dữ liệu mã HS để xuất", "warning");
    return;
  }

  const rows = filtered.map((h, idx) => ({
    "STT": idx + 1,
    "Mã HS": h.code,
    "Nhóm sợi": h.yarnGroup || '',
    "Mô tả hàng hóa": h.description,
    "Thuế MFN (%)": h.importTax,
    "Thuế Thông thường (%)": h.ordinaryTax ?? +(h.importTax > 0 ? h.importTax * 1.5 : 5).toFixed(2),
    "Thuế FTA có C/O (%)": h.prefTax,
    "Đài Loan - MFN (%)": h.importTax,
    "Trung Quốc - CBPG (%)": h.cbpgSubject ? "3.36% - 17.45%" : "0%",
    "Malaysia - CBPG (%)": h.cbpgSubject ? "21.23%" : "0%",
    "Indonesia - CBPG (%)": h.cbpgSubject ? "21.94%" : "0%",
    "Ấn Độ - CBPG (%)": h.cbpgSubject ? "54.90%" : "0%",
    "Thái Lan / Hàn Quốc - CBPG (%)": "0%",
    "VAT (%)": h.vat,
    "Mẫu C/O áp dụng": h.co || '',
    "Ghi chú": h.notes || ''
  }));

  if (typeof XLSX !== 'undefined') {
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "BieuThue_HSCode_CBPG");
    XLSX.writeFile(wb, `Bieu_Thue_HS_Code_XNK_Soi_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast(`Đã xuất ${rows.length} mã HS & ma trận thuế quốc gia ra Excel`, "success");
  }
}

// ─── Column Picker & Page Events ──────────────────────────────────────────────
function openColPicker() {
  const list = document.getElementById("colCheckListHs");
  if (!list) return;
  list.innerHTML = columns.map((col, i) => `
    <label class="uwx-col-option">
      <input type="checkbox" data-idx="${i}" ${col.visible ? 'checked' : ''}>
      <span>${esc(col.label)}</span>
    </label>
  `).join('');

  list.querySelectorAll("input[type=checkbox]").forEach(cb => {
    cb.addEventListener("change", () => {
      if (list.querySelectorAll("input[type=checkbox]:checked").length < MIN_VISIBLE_COLS) {
        cb.checked = true;
        showToast(`Ràng buộc hiển thị: Cần giữ lại ít nhất ${MIN_VISIBLE_COLS} cột`, "warning");
      }
    });
  });
}

function setupEvents() {
  document.getElementById("btnHsAdd")?.addEventListener("click", () => openHsForm(null));

  document.getElementById("btnHsLookup")?.addEventListener("click", () => {
    const id = [...selectedIds][0];
    if (id) openHsDetailModal(id, countryLens || 'CN');
  });

  document.getElementById("btnHsEdit")?.addEventListener("click", () => {
    const id = [...selectedIds][0];
    if (id) openHsForm(id);
  });

  document.getElementById("btnHsDelete")?.addEventListener("click", () => {
    const id = [...selectedIds][0];
    if (id) deleteHs(id);
  });

  document.getElementById("btnClearHsSelection")?.addEventListener("click", () => {
    selectedIds.clear();
    renderTable();
    updateToolbar();
  });

  // Segmented Group Filter
  document.querySelectorAll("[data-hs-group]").forEach(btn => {
    btn.addEventListener("click", () => {
      groupFilter = btn.getAttribute("data-hs-group") || 'ALL';
      document.querySelectorAll("[data-hs-group]").forEach(b => b.classList.toggle("active", b === btn));
      applyFilterSort(true);
    });
  });

  // Country Origin Lens
  const countrySel = document.getElementById("hsCountrySelect");
  countrySel?.addEventListener("change", (e) => {
    countryLens = e.target.value || '';
    applyFilterSort(false);
  });

  document.getElementById("btnClearCountryLens")?.addEventListener("click", () => {
    countryLens = '';
    if (countrySel) countrySel.value = '';
    applyFilterSort(false);
  });

  // Search Input + Clear
  const searchInp = document.getElementById("hsSearchInput");
  const clearBtn = document.getElementById("btnClearHsSearch");
  const syncClear = () => clearBtn?.classList.toggle("visible", Boolean(searchInp?.value.trim()));

  searchInp?.addEventListener("input", () => {
    syncClear();
    applyFilterSort(true);
  });

  clearBtn?.addEventListener("click", () => {
    if (searchInp) searchInp.value = '';
    syncClear();
    applyFilterSort(true);
    searchInp?.focus();
  });

  document.getElementById("btnHsExportExcel")?.addEventListener("click", exportHsExcel);

  document.getElementById("btnHsRefresh")?.addEventListener("click", () => {
    hsList = loadHsCatalog();
    applyFilterSort(false);
    showToast("Đã làm mới dữ liệu Biểu thuế & HS Code", "info");
  });

  // Column Picker Popover
  const btnCol  = document.getElementById("btnColPickerHs");
  const colDrop = document.getElementById("colDropdownHs");
  btnCol?.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = !colDrop?.classList.contains("open");
    colDrop?.classList.toggle("open", willOpen);
    if (willOpen) openColPicker();
  });

  const onOutside = (e) => {
    if (!document.getElementById("colPickerWrapHs")?.contains(e.target)) {
      colDrop?.classList.remove("open");
    }
  };
  document.addEventListener("click", onOutside);
  docClickClean = () => document.removeEventListener("click", onOutside);

  document.getElementById("btnApplyColsHs")?.addEventListener("click", () => {
    document.querySelectorAll("#colCheckListHs input[type=checkbox]").forEach(cb => {
      columns[+cb.dataset.idx].visible = cb.checked;
    });
    saveCols(columns);
    colDrop?.classList.remove("open");
    applyFilterSort(false);
  });

  document.getElementById("btnResetColsHs")?.addEventListener("click", () => {
    columns = DEFAULT_COLS.map(c => ({ ...c }));
    saveCols(columns);
    openColPicker();
  });

  // Legacy global callbacks safety
  window.xnkDetailHs = (id) => openHsDetailModal(id, countryLens || 'CN');
  window.xnkEditHs   = (id) => openHsForm(id);
  window.xnkDeleteHs = (id) => deleteHs(id);
}

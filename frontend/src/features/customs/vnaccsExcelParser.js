/**
 * IMEX N — Bộ giải mã Tờ Khai Hải Quan Điện Tử VNACCS/VCIS (ECUS5 7N / 7X Excel)
 * Hỗ trợ chuẩn xác mẫu ToKhaiHQ7N_QDTQ_*.xlsx, ToKhaiHQ7X_*.xlsx (Sheet TKN / TKX / HANG)
 * và chuẩn hóa lưu trữ JSON metadata an toàn (<= 3900 ký tự cho cột Notes 4000 ký tự).
 */

export const VNACCS_OFFICE_MAP = {
  HQTDMOT: 'HQTDMOT - Chi cục Hải quan Thủ Dầu Một',
  HQSGKV1: '02CI - Chi cục HQ CK Cảng Sài Gòn KV1',
  '02CI': '02CI - Chi cục HQ CK Cảng Sài Gòn KV1',
  '02IK': '02IK - Chi cục HQ CK Cảng Cát Lái',
  '02B1': '02B1 - Chi cục HQ CK Sân bay QT Tân Sơn Nhất',
  '01NV': '01NV - Chi cục HQ CK Sân bay QT Nội Bài',
  '03EE': '03EE - Chi cục HQ CK Cảng Hải Phòng KV1',
  '03TG': '03TG - Chi cục HQ CK Cảng Đình Vũ',
  '18A1': '18A1 - Chi cục HQ CK Cảng Cái Mép',
  '43IH': '43IH - Chi cục HQ Quản lý hàng ĐT-GC Bình Dương',
  '43K1': '43K1 - Chi cục HQ KCN Việt Nam - Singapore (VSIP)',
  '43PB': '43PB - Chi cục HQ Sóng Thần',
  '47CD': '47CD - Chi cục HQ Biên Hòa',
  '47D1': '47D1 - Chi cục HQ Nhơn Trạch'
};

export const DECLARATION_TYPES = [
  { code: 'A11', flow: 'Import', label: 'A11 — Nhập kinh doanh tiêu dùng' },
  { code: 'A12', flow: 'Import', label: 'A12 — Nhập kinh doanh sản xuất' },
  { code: 'A41', flow: 'Import', label: 'A41 — Nhập kinh doanh của DN FDI' },
  { code: 'E21', flow: 'Import', label: 'E21 — Nhập nguyên liệu gia công cho thương nhân nước ngoài' },
  { code: 'E31', flow: 'Import', label: 'E31 — Nhập nguyên liệu sản xuất xuất khẩu (SXXK)' },
  { code: 'G11', flow: 'Import', label: 'G11 — Tạm nhập hàng kinh doanh tạm nhập tái xuất' },
  { code: 'H11', flow: 'Import', label: 'H11 — Hàng nhập khẩu khác (Phi mậu dịch / Mẫu)' },
  { code: 'B11', flow: 'Export', label: 'B11 — Xuất kinh doanh' },
  { code: 'B13', flow: 'Export', label: 'B13 — Xuất trả hàng đã nhập khẩu' },
  { code: 'E52', flow: 'Export', label: 'E52 — Xuất sản phẩm gia công cho thương nhân nước ngoài' },
  { code: 'E62', flow: 'Export', label: 'E62 — Xuất sản phẩm sản xuất xuất khẩu (SXXK)' },
  { code: 'H21', flow: 'Export', label: 'H21 — Hàng xuất khẩu khác' }
];

/**
 * Chuẩn hóa số từ ô Excel VNACCS (hỗ trợ cả định dạng Việt Nam "1.336.030.056,1", "25.490", "11.638", "2,15"
 * lẫn định dạng quốc tế "52,413.89" hoặc số thực trực tiếp).
 */
export function parseVnaccsNumber(rawVal, preferVnLocale = true) {
  if (rawVal === null || rawVal === undefined || rawVal === '') return 0;
  if (typeof rawVal === 'number') return Number.isFinite(rawVal) ? rawVal : 0;

  let s = String(rawVal).trim();
  if (!s || s === '-' || s === '/  /') return 0;

  // Giữ lại chữ số, dấu chấm, dấu phẩy và dấu âm đầu chuỗi
  s = s.replace(/[^\d.,-]/g, '');
  if (!s || s === '-' || s === '.' || s === ',') return 0;

  const hasDot = s.includes('.');
  const hasComma = s.includes(',');

  if (hasDot && hasComma) {
    // Dấu nào nằm sau cùng là dấu thập phân
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      // Kiểu VN: 1.336.030.056,1 hoặc 52.413,89
      s = s.replace(/\./g, '').replace(/,/g, '.');
    } else {
      // Kiểu US: 52,413.89
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    // Nếu có nhiều dấu phẩy dạng 1,234,567 -> US thousands
    if (/^-?\d{1,3}(,\d{3}){2,}$/.test(s)) {
      s = s.replace(/,/g, '');
    } else if (!preferVnLocale && /^-?\d{1,3}(,\d{3})$/.test(s)) {
      s = s.replace(/,/g, '');
    } else {
      // Trong VNACCS: "2,15", "2,3", "11928,6" -> dấu phẩy là thập phân
      s = s.replace(/,/g, '.');
    }
  } else if (hasDot) {
    // Nhiều dấu chấm dạng 40.080.902 -> chắc chắn là phân cách hàng nghìn VN
    if (/^-?\d{1,3}(\.\d{3}){2,}$/.test(s)) {
      s = s.replace(/\./g, '');
    } else if (preferVnLocale && /^-?\d{1,3}\.\d{3}$/.test(s)) {
      // Trong VNACCS: "25.490", "11.638" là 25490 và 11638!
      s = s.replace(/\./g, '');
    }
  }

  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Trích xuất ngày từ chuỗi VNACCS "18/11/2026 11:56:59" hoặc "06/11/2026" -> YYYY-MM-DD
 */
export function parseVnaccsDateToYmd(rawStr) {
  if (!rawStr) return '';
  const s = String(rawStr).trim();
  const mDmy = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (mDmy) {
    const dd = String(mDmy[1]).padStart(2, '0');
    const mm = String(mDmy[2]).padStart(2, '0');
    const yyyy = mDmy[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  const mYmd = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (mYmd) return `${mYmd[1]}-${mYmd[2]}-${mYmd[3]}`;
  return '';
}

function formatHsCode(rawHs) {
  const digits = String(rawHs || '').replace(/\D/g, '');
  if (digits.length === 8) {
    return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 8)}`;
  }
  if (digits.length === 10) {
    return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 10)}`;
  }
  return digits;
}

/**
 * Phát hiện tờ khai VNACCS dùng dấu chấm phân cách nghìn & dấu phẩy thập phân hay không
 */
function detectVnNumberLocale(rows) {
  let vnHits = 0;
  let usHits = 0;
  const maxR = Math.min(rows.length, 220);
  for (let r = 0; r < maxR; r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const v = row[c];
      if (typeof v !== 'string') continue;
      const t = v.trim();
      if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) || /^\d+,\d{1,4}$/.test(t)) vnHits++;
      else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(t)) usHits++;
    }
  }
  return vnHits >= usHits;
}

/**
 * Giải mã toàn diện file Excel Tờ khai Hải quan VNACCS/ECUS (7N / 7X)
 * Tham chiếu chuẩn xác theo ToKhaiHQ7N_QDTQ_*.xlsx (Sheet TKN / TKX & HANG)
 */
export function parseCustomsDeclarationExcel(workbook, XLSXLib = null) {
  const XLSX = XLSXLib || (typeof window !== 'undefined' ? window.XLSX : null);
  if (!XLSX || !workbook || !Array.isArray(workbook.SheetNames) || workbook.SheetNames.length === 0) {
    throw new Error('Không đọc được cấu trúc Workbook Excel');
  }

  // Ưu tiên sheet TKN (Tờ khai nhập) hoặc TKX (Tờ khai xuất)
  let targetSheetName = workbook.SheetNames.find(n => /^(TKN|TKX)$/i.test(n.trim())) || '';
  if (!targetSheetName) {
    for (const sName of workbook.SheetNames) {
      const ws = workbook.Sheets[sName];
      const preview = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' }).slice(0, 20);
      const flat = JSON.stringify(preview);
      if (flat.includes('Số tờ khai') || flat.includes('<IMP>') || flat.includes('<EXP>') || flat.includes('Mã phân loại kiểm tra')) {
        targetSheetName = sName;
        break;
      }
    }
  }
  if (!targetSheetName) targetSheetName = workbook.SheetNames[0];

  const targetSheet = workbook.Sheets[targetSheetName];
  // Đọc raw:false để bảo toàn toàn bộ chuỗi định dạng VNACCS ("25.490", "52.413,89", "18/11/2026 11:56:59")
  const rows = XLSX.utils.sheet_to_json(targetSheet, { header: 1, raw: false, defval: '' });
  const isVnLocale = detectVnNumberLocale(rows);
  const numOf = (v) => parseVnaccsNumber(v, isVnLocale);

  // Tiện ích quét giá trị nằm bên phải nhãn trên cùng 1 hàng (trước nhãn kế tiếp)
  const findRightValues = (row, startCol, maxOffset = 14) => {
    const out = [];
    const end = Math.min(row.length, startCol + maxOffset + 1);
    for (let k = startCol + 1; k < end; k++) {
      const s = String(row[k] ?? '').trim();
      if (s !== '') out.push({ col: k, val: s });
    }
    return out;
  };

  const result = {
    sheetName: targetSheetName,
    flowType: 'Import',             // 'Import' | 'Export'
    clearanceTitle: '',             // VD: "Tờ khai hàng hóa nhập khẩu (thông quan)"
    clearanceStatus: '',            // VD: "Thông quan" | "Phân luồng" | "Giải phóng hàng"
    declarationNumber: '',          // 12 chữ số: 108832325560
    declarationType: '',            // Mã loại hình: A12, A11, E21, B11...
    transportModeCode: '',          // Mã PT vận chuyển: 2 (Đường biển container)
    channel: '',                    // '1' (Xanh) | '2' (Vàng) | '3' (Đỏ) | '0' (Chưa phân luồng)
    representativeHs: '',           // Mã HS đại diện: 5402
    customsOfficeCode: '',          // Mã HQ: HQTDMOT
    customsSubDeptCode: '',         // Mã bộ phận xử lý: 00
    customsChiefTitle: '',          // Tên trưởng đơn vị HQ: Trưởng HQ Thủ Dầu Một
    customsBranch: '',              // Chuẩn hóa: HQTDMOT - Chi cục Hải quan Thủ Dầu Một
    registeredAt: '',               // YYYY-MM-DD
    registeredAtFull: '',           // 18/11/2026 11:56:59
    clearedAt: '',                  // YYYY-MM-DD (Ngày cấp phép / thông quan)
    clearedAtFull: '',              // 18/11/2026 15:36:45
    importerTaxCode: '',            // MST người NK: 3701609885
    importerName: '',               // Công Ty TNHH Hiệp Lợi
    importerAddress: '',
    importerPhone: '',
    exporterName: '',               // HANGZHOU TITA INDUSTRY CO.,LTD
    exporterAddress: '',
    exporterCountry: '',            // CN
    billOfLading: '',               // 091126EGLV143669245136
    warehouseCode: '',              // 02CIS01
    warehouseName: '',              // TONG CTY TAN CANG SG
    dischargePortCode: '',          // VNCLI
    dischargePortName: '',          // CANG CAT LAI (HCM)
    loadingPortCode: '',            // CNNGB
    loadingPortName: '',            // NINGBO
    vesselName: '',                 // EVER OPUS 0137-074S
    arrivalDate: '',                // YYYY-MM-DD
    packageCount: 0,                // 853
    packageUnit: '',                // CT
    grossWeight: 0,                 // 25272.6
    weightUnit: 'KGM',              // KGM
    containerCount: 0,              // 1
    invoiceNumber: '',              // T26-9512
    invoiceDate: '',                // YYYY-MM-DD
    paymentMethod: '',              // KC / T/T
    incoterms: '',                  // CIF / FOB / CNF...
    currency: 'USD',                // USD / CNY / EUR / JPY / VND
    valueForeign: null,             // 52413.89
    valueUsd: null,                 // Alias tương thích ngược (= valueForeign khi ngoại tệ)
    valuationDetail: '',            // Chi tiết khai trị giá (Discount, trị giá thanh toán...)
    exchangeRate: null,             // 25490
    taxableValueVnd: null,          // 1336030056
    importTaxAmount: null,          // 40080902
    otherTaxAmount: null,           // Thuế CBPG / Tự vệ / BVMT (nếu có)
    vatAmount: null,                // 110088877
    totalTaxAmount: null,           // 150169779
    importTaxRate: 0,               // %
    vatRate: 8,                     // %
    coFormNote: '',                 // Trích riêng số C/O nếu ghi trong Phần ghi chú
    notes: '',                      // Phần ghi chú gốc trên tờ khai
    items: []
  };

  // Tìm dòng bắt đầu dòng hàng <01> để giới hạn vùng quét Header chính xác (không bị lặp/nhiễu bởi dòng hàng)
  let firstItemRowIdx = rows.length;
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const r = rows[rIdx] || [];
    for (let c = 0; c < Math.min(6, r.length); c++) {
      if (/^<0*1>$/.test(String(r[c] ?? '').trim())) {
        firstItemRowIdx = rIdx;
        break;
      }
    }
    if (firstItemRowIdx < rows.length) break;
  }

  // ── PASS 1: QUÉT TOÀN BỘ HEADER TRANG 1 & TRANG 2 (TRƯỚC <01>) ──────────────
  for (let rIdx = 0; rIdx < firstItemRowIdx; rIdx++) {
    const row = rows[rIdx] || [];
    for (let cIdx = 0; cIdx < row.length; cIdx++) {
      const val = String(row[cIdx] ?? '').trim();
      if (!val) continue;

      // 1. Luồng Xuất / Nhập (<IMP> / <EXP> & Tiêu đề tờ khai)
      if (val === '<EXP>' || targetSheetName.toUpperCase() === 'TKX') {
        result.flowType = 'Export';
      } else if (val === '<IMP>') {
        result.flowType = 'Import';
      }

      if (!result.clearanceTitle && /^Tờ khai hàng hóa (nhập|xuất) khẩu/i.test(val)) {
        result.clearanceTitle = val;
        if (/xuất khẩu/i.test(val)) result.flowType = 'Export';
        const mParen = val.match(/\(([^)]+)\)/);
        if (mParen) {
          const st = mParen[1].trim();
          result.clearanceStatus = st.charAt(0).toUpperCase() + st.slice(1);
        }
      }

      // 2. Số tờ khai (12 chữ số chuẩn VNACCS: 10xxxxxxxxxx hoặc 30xxxxxxxxxx)
      if (val === 'Số tờ khai' && !result.declarationNumber) {
        const rights = findRightValues(row, cIdx, 8);
        for (const item of rights) {
          if (item.val.includes('Số tờ khai đầu tiên')) break;
          const cleanDigits = item.val.replace(/\D/g, '');
          if (cleanDigits.length >= 11 && cleanDigits.length <= 12) {
            result.declarationNumber = cleanDigits;
            break;
          }
        }
      }

      // Dự phòng barcode *108832325560* ở dòng 3
      if (!result.declarationNumber && /^\*\d{11,12}\*$/.test(val)) {
        result.declarationNumber = val.replace(/\*/g, '');
      }

      // 3. Mã phân loại kiểm tra -> PHÂN LUỒNG XANH (1) / VÀNG (2) / ĐỎ (3)
      if (val.includes('Mã phân loại kiểm tra') && !result.channel) {
        const rights = findRightValues(row, cIdx, 8);
        for (const item of rights) {
          if (item.val.includes('Mã loại hình')) break;
          // Hỗ trợ "1", "2", "3", "2 [Vàng]", "1 - Xanh", "Luồng vàng"
          const mNum = item.val.match(/^([123])(\b|[^0-9])/);
          if (mNum) {
            result.channel = mNum[1];
            break;
          }
          if (/xanh/i.test(item.val)) { result.channel = '1'; break; }
          if (/vàng|vang/i.test(item.val)) { result.channel = '2'; break; }
          if (/đỏ|do/i.test(item.val)) { result.channel = '3'; break; }
        }
      }

      // 4. Mã loại hình (VD: "A12  2 [ 4 ]", "E21", "B11"...)
      if (val.includes('Mã loại hình') && !result.declarationType) {
        const rights = findRightValues(row, cIdx, 8);
        for (const item of rights) {
          if (item.val.includes('Mã số hàng hóa')) break;
          const mType = item.val.match(/\b([A-Z]\d{2})\b/);
          if (mType) {
            result.declarationType = mType[1];
            const mTrans = item.val.slice(item.val.indexOf(mType[1]) + 3).match(/\b(\d)\b/);
            if (mTrans) result.transportModeCode = mTrans[1];
            if (mType[1].startsWith('B') || mType[1] === 'E52' || mType[1] === 'E62' || mType[1] === 'H21') {
              result.flowType = 'Export';
            }
            break;
          }
        }
      }

      // 5. Mã HS đại diện
      if (val.includes('Mã số hàng hóa đại diện') && !result.representativeHs) {
        const rights = findRightValues(row, cIdx, 12);
        if (rights.length > 0 && /^\d{4,8}$/.test(rights[0].val)) {
          result.representativeHs = rights[0].val;
        }
      }

      // 6. Cơ quan Hải quan tiếp nhận tờ khai
      if (val.includes('Tên cơ quan Hải quan tiếp nhận') && !result.customsOfficeCode) {
        const rights = findRightValues(row, cIdx, 14);
        for (const item of rights) {
          if (item.val.includes('Mã bộ phận')) break;
          if (item.val.length >= 2) {
            result.customsOfficeCode = item.val;
            break;
          }
        }
      }
      if (val.includes('Mã bộ phận xử lý tờ khai') && !result.customsSubDeptCode) {
        const rights = findRightValues(row, cIdx, 12);
        if (rights.length > 0) result.customsSubDeptCode = rights[0].val;
      }

      // 7. Ngày đăng ký
      if (val === 'Ngày đăng ký' && !result.registeredAt) {
        const rights = findRightValues(row, cIdx, 8);
        for (const item of rights) {
          if (item.val.includes('Ngày thay đổi')) break;
          const ymd = parseVnaccsDateToYmd(item.val);
          if (ymd) {
            result.registeredAt = ymd;
            result.registeredAtFull = item.val;
            break;
          }
        }
      }

      // 8. Người nhập khẩu (MST, Tên, Địa chỉ, SĐT)
      if ((val === 'Người nhập khẩu' || val === 'Người xuất khẩu (chủ hàng)') && !result.importerName) {
        for (let nr = rIdx + 1; nr < Math.min(rIdx + 9, firstItemRowIdx); nr++) {
          const nRow = rows[nr] || [];
          const label = String(nRow[3] || nRow[2] || '').trim();
          if (label.includes('Người ủy thác') || label.includes('Người xuất khẩu')) break;
          if (label === 'Mã' && !result.importerTaxCode) {
            const rv = findRightValues(nRow, 3, 8);
            if (rv[0]) result.importerTaxCode = rv[0].val;
          } else if (label === 'Tên' && !result.importerName) {
            const rv = findRightValues(nRow, 3, 10);
            if (rv[0]) result.importerName = rv[0].val;
          } else if (label === 'Địa chỉ' && !result.importerAddress) {
            const rv = findRightValues(nRow, 3, 24);
            if (rv.length) result.importerAddress = rv.map(x => x.val).join(' ');
          } else if (label.includes('Số điện thoại') && !result.importerPhone) {
            const rv = findRightValues(nRow, 3, 8);
            if (rv[0]) result.importerPhone = rv[0].val;
          }
        }
      }

      // 9. Người xuất khẩu / Đối tác nước ngoài
      if (val === 'Người xuất khẩu' && !result.exporterName) {
        const addrParts = [];
        for (let nr = rIdx + 1; nr < Math.min(rIdx + 8, firstItemRowIdx); nr++) {
          const nRow = rows[nr] || [];
          const colC = String(nRow[2] || '').trim();
          const label = String(nRow[3] || '').trim();
          if (colC.includes('Người ủy thác') || colC.includes('Đại lý Hải quan') || colC.includes('Số vận đơn')) break;
          if (label === 'Tên' && !result.exporterName) {
            const rv = findRightValues(nRow, 3, 12);
            if (rv[0]) result.exporterName = rv[0].val;
          } else if (label === 'Địa chỉ') {
            const rv = findRightValues(nRow, 3, 25);
            rv.forEach(x => addrParts.push(x.val));
          } else if (!label && addrParts.length > 0) {
            const rv = findRightValues(nRow, 3, 25);
            rv.forEach(x => addrParts.push(x.val));
          } else if (label === 'Mã nước' && !result.exporterCountry) {
            const rv = findRightValues(nRow, 3, 8);
            if (rv[0]) result.exporterCountry = rv[0].val;
          }
        }
        if (addrParts.length > 0) result.exporterAddress = addrParts.join(' ');
      }

      // 10. Số vận đơn (B/L) — Nằm ở dòng ngay dưới "Số vận đơn" (C31="1" | D31="091126EGLV...")
      if (val === 'Số vận đơn' && !result.billOfLading) {
        // Kiểm tra ngay bên phải trước cột R (cIdx < 16)
        const sameRowRight = findRightValues(row, cIdx, 12).filter(x => x.col < 17 && !x.val.includes('Địa điểm'));
        if (sameRowRight.length > 0 && sameRowRight[0].val.length >= 5) {
          result.billOfLading = sameRowRight[0].val;
        } else {
          for (let nr = rIdx + 1; nr < Math.min(rIdx + 6, firstItemRowIdx); nr++) {
            const bRow = rows[nr] || [];
            // Cột D..Q (index 3..16) chứa số vận đơn 1..5
            for (let bc = 3; bc < Math.min(17, bRow.length); bc++) {
              const cand = String(bRow[bc] ?? '').trim();
              if (cand && cand !== '-' && cand.length >= 5 && !/^[1-5]$/.test(cand)) {
                // Nếu có tiền tố ngày "091126EGLV..." vẫn giữ nguyên hoặc lưu chuẩn theo TKHQ
                result.billOfLading = cand;
                break;
              }
            }
            if (result.billOfLading) break;
          }
        }
      }

      // 11. Địa điểm lưu kho, Cảng dỡ hàng, Cảng xếp hàng, Phương tiện vận chuyển, Ngày hàng đến
      if (val === 'Địa điểm lưu kho' && !result.warehouseCode) {
        const rv = findRightValues(row, cIdx, 15);
        if (rv[0]) result.warehouseCode = rv[0].val;
        if (rv[1]) result.warehouseName = rv[1].val;
      }
      if (val === 'Địa điểm dỡ hàng' && !result.dischargePortCode) {
        const rv = findRightValues(row, cIdx, 15);
        if (rv[0]) result.dischargePortCode = rv[0].val;
        if (rv[1]) result.dischargePortName = rv[1].val;
      }
      if (val === 'Địa điểm xếp hàng' && !result.loadingPortCode) {
        const rv = findRightValues(row, cIdx, 15);
        if (rv[0]) result.loadingPortCode = rv[0].val;
        if (rv[1]) result.loadingPortName = rv[1].val;
      }
      if (val === 'Phương tiện vận chuyển' && !result.vesselName) {
        const sameRv = findRightValues(row, cIdx, 15);
        const vesselOnSame = sameRv.find(x => x.val.length > 4 && !/^\d+$/.test(x.val));
        if (vesselOnSame) {
          result.vesselName = vesselOnSame.val;
        } else if (rIdx + 1 < firstItemRowIdx) {
          const nextRv = findRightValues(rows[rIdx + 1] || [], cIdx, 15);
          const vesselNext = nextRv.find(x => x.val.length > 4 && !/^\d+$/.test(x.val));
          if (vesselNext) result.vesselName = vesselNext.val;
        }
      }
      if (val === 'Ngày hàng đến' && !result.arrivalDate) {
        const rv = findRightValues(row, cIdx, 12);
        if (rv[0]) result.arrivalDate = parseVnaccsDateToYmd(rv[0].val);
      }

      // 12. Số lượng kiện, Trọng lượng Gross & Số container
      if (val === 'Số lượng' && !result.packageCount && cIdx <= 4) {
        const rv = findRightValues(row, cIdx, 15).filter(x => x.col < 17);
        if (rv[0]) result.packageCount = numOf(rv[0].val);
        if (rv[1] && /^[A-Z]{2,5}$/.test(rv[1].val)) result.packageUnit = rv[1].val;
      }
      if (val.includes('Tổng trọng lượng hàng (Gross)') && !result.grossWeight) {
        const rv = findRightValues(row, cIdx, 16);
        if (rv[0]) result.grossWeight = numOf(rv[0].val);
        if (rv[1] && /^[A-Z]{2,5}$/.test(rv[1].val)) result.weightUnit = rv[1].val;
      }
      if (val.includes('Số lượng container') && !result.containerCount) {
        const rv = findRightValues(row, cIdx, 14);
        if (rv[0]) result.containerCount = numOf(rv[0].val);
      }

      // 13. Hóa đơn thương mại, PTTT, Incoterms, Ngoại tệ & Trị giá
      if (val === 'Số hóa đơn' && !result.invoiceNumber) {
        const rv = findRightValues(row, cIdx, 12);
        if (rv[0] && rv[0].val !== '-') {
          result.invoiceNumber = rv[0].val.replace(/^[A-Z]\s*-\s*/i, '').trim();
        }
      }
      if (val === 'Ngày phát hành' && !result.invoiceDate) {
        const rv = findRightValues(row, cIdx, 12);
        if (rv[0]) result.invoiceDate = parseVnaccsDateToYmd(rv[0].val);
      }
      if (val === 'Phương thức thanh toán' && !result.paymentMethod) {
        const rv = findRightValues(row, cIdx, 12);
        if (rv[0] && rv[0].val !== '-') result.paymentMethod = rv[0].val;
      }

      // Dòng 45: C45="Tổng trị giá hóa đơn" | J45="A - CIF - USD - " | P45="52.413,89"
      if (val.includes('Tổng trị giá hóa đơn') && result.valueForeign === null) {
        const rv = findRightValues(row, cIdx, 18);
        for (const item of rv) {
          // Bóc tách "A - CIF - USD -"
          const mTermCur = item.val.match(/\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP|CNF|C&F)\b\s*-\s*\b([A-Z]{3})\b/i);
          if (mTermCur) {
            result.incoterms = mTermCur[1].toUpperCase();
            result.currency = mTermCur[2].toUpperCase();
            continue;
          }
          const mCurOnly = item.val.match(/\b(USD|VND|CNY|EUR|JPY|KRW|TWD|SGD|THB|GBP|AUD)\b/);
          if (mCurOnly && isNaN(Number(item.val))) {
            result.currency = mCurOnly[1];
          }
          const n = numOf(item.val);
          if (n > 0) {
            result.valueForeign = n;
            break;
          }
        }
      }

      // Dòng 46: Tổng trị giá tính thuế
      if (val.includes('Tổng trị giá tính thuế') && result.taxableValueVnd === null) {
        const rv = findRightValues(row, cIdx, 16);
        for (const item of rv) {
          const n = numOf(item.val);
          if (n > 0) {
            result.taxableValueVnd = Math.round(n);
            break;
          }
        }
      }

      // Chi tiết khai trị giá (D63/D64)
      if (val === 'Chi tiết khai trị giá' && !result.valuationDetail && rIdx + 1 < firstItemRowIdx) {
        const nextRow = rows[rIdx + 1] || [];
        const txt = nextRow.map(x => String(x ?? '').trim()).filter(Boolean).join(' ');
        if (txt && !txt.includes('Tên sắc thuế')) result.valuationDetail = txt;
      }

      // 14. Sắc thuế (N Thuế NK, V Thuế GTGT, G/C Thuế CBPG/Tự vệ/Khác) & Tổng tiền thuế phải nộp
      if (/^N\s+Thuế\s*NK/i.test(val) || val === 'Thuế NK') {
        const rv = findRightValues(row, cIdx, 10);
        for (const item of rv) {
          if (item.val === 'VND' || item.val.includes('Tổng tiền thuế')) break;
          const n = numOf(item.val);
          if (n > 0) { result.importTaxAmount = Math.round(n); break; }
        }
      }
      if (/^V\s+Thuế\s*GTGT/i.test(val) || val === 'Thuế GTGT') {
        const rv = findRightValues(row, cIdx, 10);
        for (const item of rv) {
          if (item.val === 'VND' || item.val.includes('Số tiền')) break;
          const n = numOf(item.val);
          if (n > 0) { result.vatAmount = Math.round(n); break; }
        }
      }
      if (/^[A-Z]\s+Thuế\s*(tự vệ|chống bán phá giá|CBPG|tiêu thụ|bảo vệ môi trường|BVMT|bổ sung)/i.test(val)) {
        const rv = findRightValues(row, cIdx, 10);
        for (const item of rv) {
          if (item.val === 'VND') break;
          const n = numOf(item.val);
          if (n > 0) {
            result.otherTaxAmount = (result.otherTaxAmount || 0) + Math.round(n);
            break;
          }
        }
      }
      if (val.includes('Tổng tiền thuế phải nộp') && result.totalTaxAmount === null) {
        const rv = findRightValues(row, cIdx, 14);
        for (const item of rv) {
          if (item.val === 'VND') continue;
          const n = numOf(item.val);
          if (n >= 0 && /\d/.test(item.val)) {
            result.totalTaxAmount = Math.round(n);
            break;
          }
        }
      }

      // 15. Tỷ giá tính thuế (R70="Tỷ giá tính thuế" | X70="USD" | AA70="-" | AB70="25.490")
      if (val.includes('Tỷ giá tính thuế') && result.exchangeRate === null) {
        const rv = findRightValues(row, cIdx, 16);
        for (const item of rv) {
          if (/^[A-Z]{3}$/.test(item.val)) {
            if (item.val !== 'VND') result.currency = item.val;
            continue;
          }
          if (item.val === '-') continue;
          const n = numOf(item.val);
          if (n > 0) {
            result.exchangeRate = n;
            break;
          }
        }
      }

      // 16. Phần ghi chú (R85: C85="Phần ghi chú" | G85="PTTT: T/T. SỐ HĐ: ... CO FORM E: ...")
      if (val === 'Phần ghi chú' && !result.notes) {
        const rv = findRightValues(row, cIdx, 24);
        if (rv.length > 0) {
          result.notes = rv.map(x => x.val).join(' ').trim();
          const mCo = result.notes.match(/C\/?O\s*(FORM\s*[A-Z0-9.]+)?\s*[:#-]?\s*([A-Z0-9/-]{5,})/i);
          if (mCo) {
            result.coFormNote = `${(mCo[1] || 'C/O').toUpperCase()} ${mCo[2]}`.trim();
          }
        }
      }

      // 17. Tên trưởng đơn vị Hải quan & Ngày cấp phép (thông quan) ở Trang 2
      if (val.includes('Tên trưởng đơn vị Hải quan') && !result.customsChiefTitle) {
        const rv = findRightValues(row, cIdx, 16);
        if (rv[0]) result.customsChiefTitle = rv[0].val;
      }
      if (val === 'Ngày cấp phép' && !result.clearedAt) {
        const rv = findRightValues(row, cIdx, 16);
        if (rv[0] && /\d/.test(rv[0].val)) {
          result.clearedAtFull = rv[0].val;
          result.clearedAt = parseVnaccsDateToYmd(rv[0].val);
          if (!result.clearanceStatus) result.clearanceStatus = 'Thông quan';
        }
      }
    }
  }

  // Chuẩn hóa tên Chi cục Hải quan dễ đọc
  const officeUpper = (result.customsOfficeCode || '').toUpperCase();
  if (VNACCS_OFFICE_MAP[officeUpper]) {
    result.customsBranch = VNACCS_OFFICE_MAP[officeUpper];
  } else if (result.customsOfficeCode && result.customsChiefTitle) {
    const cleanArea = result.customsChiefTitle.replace(/^Trưởng\s*(Chi\s*cục\s*)?(HQ|Hải\s*quan)\s*/i, '').trim();
    result.customsBranch = cleanArea
      ? `${result.customsOfficeCode} - Chi cục Hải quan ${cleanArea}`
      : result.customsOfficeCode;
  } else {
    result.customsBranch = result.customsOfficeCode || '';
  }

  // Fallback phân luồng và mã loại hình nếu file bị trống
  if (!result.channel) result.channel = '0';
  if (!result.declarationType) result.declarationType = result.flowType === 'Export' ? 'B11' : 'A12';

  // ── PASS 2: TRÍCH XUẤT CHI TIẾT TỪNG DÒNG HÀNG (<01>, <02>, ...) ───────────
  const itemBlocks = [];
  for (let rIdx = firstItemRowIdx; rIdx < rows.length; rIdx++) {
    const r = rows[rIdx] || [];
    for (let c = 0; c < Math.min(6, r.length); c++) {
      const m = String(r[c] ?? '').trim().match(/^<0*(\d+)>$/);
      if (m) {
        itemBlocks.push({ index: parseInt(m[1], 10), startRow: rIdx });
        break;
      }
    }
  }

  for (let bIdx = 0; bIdx < itemBlocks.length; bIdx++) {
    const { index, startRow } = itemBlocks[bIdx];
    const nextStart = bIdx + 1 < itemBlocks.length ? itemBlocks[bIdx + 1].startRow : rows.length;

    const item = {
      index,
      hsCode: '',
      customsName: '',
      originCode: '',
      originName: '',
      tariffSchedule: '',
      quantity: 0,
      unit: 'kg',
      unitPrice: 0,
      priceCurrency: result.currency || 'USD',
      totalPrice: 0,
      taxableValueVnd: 0,
      importTaxRate: null,
      importTaxAmount: 0,
      vatRate: null,
      vatAmount: 0
    };

    // Theo dõi vùng đang quét trong dòng hàng: 'HEADER' | 'IMPORT_TAX' | 'OTHER_TAX'
    let currentSubSection = 'HEADER';
    let currentOtherTaxType = '';

    for (let rIdx = startRow; rIdx < nextStart; rIdx++) {
      const r = rows[rIdx] || [];
      // Bỏ qua khối lặp lại header đầu trang mới (<IMP> / Số tờ khai)
      const colC = String(r[2] ?? '').trim();
      if (colC === '<IMP>' || colC === '<EXP>') {
        // Nhảy qua 7 dòng tiêu đề trang lặp lại của VNACCS
        rIdx += 6;
        continue;
      }

      if (colC === 'Thuế nhập khẩu' || colC === 'Thuế xuất khẩu') {
        currentSubSection = 'IMPORT_TAX';
      } else if (colC === 'Thuế và thu khác') {
        currentSubSection = 'OTHER_TAX';
        currentOtherTaxType = '';
      }

      for (let c = 0; c < r.length; c++) {
        const cell = String(r[c] ?? '').trim();
        if (!cell) continue;

        // Mã số hàng hóa (HS Code)
        if (cell === 'Mã số hàng hóa' && !item.hsCode) {
          const rv = findRightValues(r, c, 8);
          for (const x of rv) {
            if (x.val.includes('Mã quản lý')) break;
            const hs = formatHsCode(x.val);
            if (hs.length >= 6) { item.hsCode = hs; break; }
          }
        }

        // Mô tả hàng hóa (có thể nối nhiều ô hoặc 2 dòng liên tiếp)
        if (cell === 'Mô tả hàng hóa' && !item.customsName) {
          const descParts = [];
          const rv = findRightValues(r, c, 28);
          rv.forEach(x => descParts.push(x.val));
          for (let dr = rIdx + 1; dr <= Math.min(rIdx + 2, nextStart - 1); dr++) {
            const dRow = rows[dr] || [];
            const dFirst = String(dRow[2] || dRow[18] || '').trim();
            if (dFirst.includes('Số lượng') || dFirst.includes('Số của mục')) break;
            for (let dc = 3; dc < dRow.length; dc++) {
              const ds = String(dRow[dc] ?? '').trim();
              if (ds && !ds.includes('Số lượng')) descParts.push(ds);
            }
          }
          item.customsName = descParts.join(' ').replace(/\s{2,}/g, ' ').trim();
        }

        // Số lượng (1) & ĐVT (S153="Số lượng (1)" | V153="11.928,6" | AE153="KGM")
        if (cell === 'Số lượng (1)' && item.quantity === 0) {
          const rv = findRightValues(r, c, 16);
          if (rv[0]) item.quantity = numOf(rv[0].val);
          const uItem = rv.find((x, idx) => idx > 0 && /^[A-Z]{2,6}$/.test(x.val));
          if (uItem) {
            item.unit = uItem.val.toUpperCase() === 'KGM' ? 'kg' : uItem.val.toLowerCase();
          }
        }

        // Trị giá hóa đơn & Đơn giá hóa đơn (C155="Trị giá hóa đơn" | I155="25.646,49" | S155="Đơn giá hóa đơn" | V155="2,15" | AC155="USD")
        if (cell === 'Trị giá hóa đơn' && item.totalPrice === 0) {
          const rv = findRightValues(r, c, 14).filter(x => x.col < 18);
          for (const x of rv) {
            const n = numOf(x.val);
            if (n > 0) { item.totalPrice = n; break; }
          }
        }
        if (cell === 'Đơn giá hóa đơn' && item.unitPrice === 0) {
          const rv = findRightValues(r, c, 15);
          for (const x of rv) {
            if (/^[A-Z]{3}$/.test(x.val) && x.val !== 'KGM' && x.val !== 'PCS') {
              item.priceCurrency = x.val;
              continue;
            }
            if (item.unitPrice === 0) {
              const n = numOf(x.val);
              if (n > 0) item.unitPrice = n;
            }
          }
        }

        // Vùng Thuế Nhập Khẩu của dòng hàng
        if (currentSubSection === 'IMPORT_TAX') {
          if (cell.startsWith('Trị giá tính thuế') && !item.taxableValueVnd) {
            const rv = findRightValues(r, c, 12).filter(x => x.col < 17);
            for (const x of rv) {
              if (x.val === 'VND') break;
              const n = numOf(x.val);
              if (n > 0) { item.taxableValueVnd = Math.round(n); break; }
            }
          }
          if (cell === 'Thuế suất' && item.importTaxRate === null) {
            const rv = findRightValues(r, c, 10).filter(x => x.col < 17);
            for (const x of rv) {
              const mp = x.val.match(/(\d+(?:[.,]\d+)?)\s*%/);
              if (mp) {
                item.importTaxRate = parseFloat(mp[1].replace(',', '.'));
                break;
              }
            }
            if (item.importTaxRate === null) item.importTaxRate = 0;
          }
          if (cell === 'Số tiền thuế' && !item.importTaxAmount) {
            const rv = findRightValues(r, c, 11).filter(x => x.col < 17);
            for (const x of rv) {
              if (x.val === 'VND') break;
              const n = numOf(x.val);
              if (n >= 0 && /\d/.test(x.val)) { item.importTaxAmount = Math.round(n); break; }
            }
          }
          if (cell === 'Nước xuất xứ' && !item.originCode) {
            const rv = findRightValues(r, c, 14);
            for (const x of rv) {
              if (x.val === '-') continue;
              if (!item.originCode && /^[A-Z]{2}$/.test(x.val)) item.originCode = x.val;
              else if (!item.originName && /^[A-Z\s]{3,}$/.test(x.val) && !/^B\d{2}$/.test(x.val)) item.originName = x.val;
              else if (!item.tariffSchedule && /^[BV]\d{2}$/.test(x.val)) item.tariffSchedule = x.val;
            }
          }
        }

        // Vùng Thuế và thu khác (Thuế GTGT / CBPG / Tự vệ) — KHÔNG ghi đè lên importTaxRate!
        if (currentSubSection === 'OTHER_TAX') {
          if (cell === 'Tên') {
            const rv = findRightValues(r, c, 10).filter(x => x.col < 17);
            currentOtherTaxType = rv[0]?.val || '';
          }
          if (/GTGT|VAT/i.test(currentOtherTaxType)) {
            if (cell === 'Thuế suất' && item.vatRate === null) {
              const rv = findRightValues(r, c, 10).filter(x => x.col < 17);
              for (const x of rv) {
                const mp = x.val.match(/(\d+(?:[.,]\d+)?)\s*%/);
                if (mp) {
                  item.vatRate = parseFloat(mp[1].replace(',', '.'));
                  break;
                }
              }
            }
            if (cell === 'Số tiền thuế' && !item.vatAmount) {
              const rv = findRightValues(r, c, 11).filter(x => x.col < 17);
              for (const x of rv) {
                if (x.val === 'VND') break;
                const n = numOf(x.val);
                if (n >= 0 && /\d/.test(x.val)) { item.vatAmount = Math.round(n); break; }
              }
            }
          }
        }
      }
    }

    if (item.importTaxRate === null) item.importTaxRate = 0;
    if (item.vatRate === null) item.vatRate = 8;
    result.items.push(item);
  }

  // Fallback bảng phẳng thông thường nếu người dùng tải file Excel kê khai đơn giản (không phải chuẩn VNACCS <01>)
  if (result.items.length === 0 && rows.length > 1) {
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const hs = formatHsCode(row[0]);
      const desc = String(row[1] || row[2] || '').trim();
      const q = numOf(row[3]);
      if (desc.length > 4 && q > 0) {
        result.items.push({
          index: result.items.length + 1,
          hsCode: hs || '5402.47.00',
          customsName: desc,
          originCode: '',
          originName: '',
          tariffSchedule: '',
          quantity: q,
          unit: 'kg',
          unitPrice: numOf(row[4]),
          priceCurrency: result.currency || 'USD',
          totalPrice: numOf(row[5]) || Math.round(q * numOf(row[4]) * 100) / 100,
          taxableValueVnd: 0,
          importTaxRate: 0,
          importTaxAmount: 0,
          vatRate: 8,
          vatAmount: 0
        });
      }
    }
  }

  // Suy luận tỷ lệ % thuế bình quân / đại diện của tờ khai từ dòng hàng hoặc tổng thuế
  if (result.items.length > 0) {
    const firstImpRate = result.items.find(i => i.importTaxRate !== null)?.importTaxRate;
    const firstVatRate = result.items.find(i => i.vatRate !== null)?.vatRate;
    if (firstImpRate !== undefined) result.importTaxRate = firstImpRate;
    if (firstVatRate !== undefined) result.vatRate = firstVatRate;
  } else {
    if (result.importTaxAmount && result.taxableValueVnd) {
      result.importTaxRate = Math.round((result.importTaxAmount / result.taxableValueVnd) * 10000) / 100;
    }
    if (result.vatAmount && result.taxableValueVnd) {
      const vatBase = result.taxableValueVnd + (result.importTaxAmount || 0) + (result.otherTaxAmount || 0);
      if (vatBase > 0) result.vatRate = Math.round((result.vatAmount / vatBase) * 100);
    }
  }

  // Bổ sung tổng trị giá nếu header thiếu mà dòng hàng có
  if ((result.valueForeign === null || result.valueForeign === 0) && result.items.length > 0) {
    const sumItems = result.items.reduce((s, it) => s + Number(it.totalPrice || 0), 0);
    if (sumItems > 0) result.valueForeign = Math.round(sumItems * 100) / 100;
  }
  if (result.currency !== 'VND') {
    result.valueUsd = result.valueForeign;
  }
  if (result.totalTaxAmount === null && (result.importTaxAmount || result.vatAmount || result.otherTaxAmount)) {
    result.totalTaxAmount = Math.round((result.importTaxAmount || 0) + (result.otherTaxAmount || 0) + (result.vatAmount || 0));
  }

  return result;
}

/**
 * Đọc metadata từ trường Notes của CustomsDeclaration (tương thích ngược 100% với bản ghi cũ)
 */
export function parseCustomsMeta(notes) {
  const def = {
    userNotes: '',
    scope: 'foreign',
    isDomestic: false,
    currency: 'USD',
    incoterms: '',
    paymentMethod: '',
    valueUsd: null,
    exchangeRate: null,
    taxableValueVnd: null,
    importTaxRate: 0,
    importTaxAmount: 0,
    otherTaxAmount: 0,
    vatRate: 8,
    vatAmount: 0,
    totalTaxAmount: 0,
    invoiceNumber: '',
    invoiceDate: '',
    billOfLading: '',
    vesselName: '',
    loadingPort: '',
    dischargePort: '',
    warehouse: '',
    packageCount: 0,
    packageUnit: '',
    grossWeight: 0,
    containerCount: 0,
    importerName: '',
    importerTaxCode: '',
    exporterName: '',
    exporterCountry: '',
    clearedAt: '',
    clearanceStatus: '',
    coFormNote: '',
    valuationDetail: '',
    items: []
  };

  if (!notes) return def;
  if (typeof notes === 'object') return { ...def, ...notes };

  try {
    const trimmed = String(notes).trim();
    if (trimmed.startsWith('{')) {
      const p = JSON.parse(trimmed);
      const isDom = p.scope === 'domestic' || p.isDomestic === true || p.currency === 'VND';
      return {
        ...def,
        ...p,
        userNotes: p.userNotes ?? p.notes ?? '',
        scope: isDom ? 'domestic' : 'foreign',
        isDomestic: isDom,
        currency: p.currency || (isDom ? 'VND' : 'USD'),
        valueUsd: p.valueUsd !== undefined && p.valueUsd !== null
          ? Number(p.valueUsd)
          : (p.valueForeign !== undefined && p.valueForeign !== null ? Number(p.valueForeign) : (p.totalValue ? Number(p.totalValue) : null)),
        exchangeRate: p.exchangeRate ? Number(p.exchangeRate) : (p.rate ? Number(p.rate) : null),
        taxableValueVnd: p.taxableValueVnd !== undefined && p.taxableValueVnd !== null
          ? Number(p.taxableValueVnd)
          : (p.valVnd ? Number(p.valVnd) : null),
        importTaxRate: Number(p.importTaxRate || 0),
        importTaxAmount: Number(p.importTaxAmount || 0),
        otherTaxAmount: Number(p.otherTaxAmount || 0),
        vatRate: Number(p.vatRate !== undefined ? p.vatRate : 8),
        vatAmount: Number(p.vatAmount || 0),
        totalTaxAmount: Number(p.totalTaxAmount || p.taxAmount || 0),
        items: Array.isArray(p.items) ? p.items : []
      };
    }
  } catch {}

  return { ...def, userNotes: String(notes) };
}

/**
 * Tuần tự hóa metadata sang JSON đảm bảo <= 3900 ký tự để không bao giờ bị Backend cắt cụt ở 4000 ký tự.
 */
export function serializeCustomsMeta(meta, maxLen = 3900) {
  const clean = { ...meta };
  // Loại bỏ các trường rỗng / null không cần thiết để tiết kiệm dung lượng
  Object.keys(clean).forEach(k => {
    if (clean[k] === '' || clean[k] === null || clean[k] === undefined || clean[k] === 0) {
      if (!['importTaxRate', 'vatRate', 'totalTaxAmount', 'taxableValueVnd', 'isDomestic'].includes(k)) {
        delete clean[k];
      }
    }
  });

  let json = JSON.stringify(clean);
  if (json.length <= maxLen) return json;

  // Bước 1: Rút gọn mô tả dòng hàng nếu quá dài
  if (Array.isArray(clean.items)) {
    clean.items = clean.items.map(it => ({
      index: it.index,
      hsCode: it.hsCode,
      customsName: String(it.customsName || '').slice(0, 95),
      originCode: it.originCode || undefined,
      quantity: it.quantity,
      unit: it.unit,
      unitPrice: it.unitPrice,
      totalPrice: it.totalPrice,
      importTaxRate: it.importTaxRate,
      vatRate: it.vatRate,
      productId: it.productId || undefined,
      productSku: it.productSku || undefined
    }));
    json = JSON.stringify(clean);
  }
  if (json.length <= maxLen) return json;

  // Bước 2: Giữ tối đa số dòng hàng vừa khít 3900 ký tự
  while (Array.isArray(clean.items) && clean.items.length > 0 && json.length > maxLen) {
    clean.items.pop();
    json = JSON.stringify(clean);
  }
  if (json.length > maxLen && clean.userNotes) {
    clean.userNotes = String(clean.userNotes).slice(0, 250);
    json = JSON.stringify(clean);
  }
  return json;
}

/**
 * Khớp tự động dòng hàng tờ khai với Danh mục Sản phẩm Sợi trong hệ thống
 */
export function findBestMatchingProduct(item, products) {
  if (!products || !products.length || !item) return null;
  const rawText = `${item.customsName || ''} ${item.hsCode || ''}`.toUpperCase();

  let bestProd = null;
  let maxScore = 0;

  for (const p of products) {
    let score = 0;
    const sku = (p.sku || '').toUpperCase();
    const spec = p.specification || {};
    const yarnType = (spec.yarnType || '').toUpperCase();
    const denier = String(spec.denierCount || '').toUpperCase().replace('D', '').trim();
    const filament = spec.filamentCount ? String(spec.filamentCount).trim() : '';

    if (sku && rawText.includes(sku)) score += 6;
    if (yarnType && rawText.includes(yarnType)) score += 3;
    if (denier && (rawText.includes(`${denier}D`) || rawText.includes(`${denier}/`) || rawText.includes(` ${denier} `))) {
      score += 4;
    }
    if (filament && (rawText.includes(`${filament}F`) || rawText.includes(`/${filament}`) || rawText.includes(`${filament} F`))) {
      score += 3;
    }
    if (p.hsCode && item.hsCode) {
      const cleanP = String(p.hsCode).replace(/\D/g, '');
      const cleanI = String(item.hsCode).replace(/\D/g, '');
      if (cleanP.slice(0, 6) && cleanP.slice(0, 6) === cleanI.slice(0, 6)) score += 4;
      else if (cleanP.slice(0, 4) && cleanP.slice(0, 4) === cleanI.slice(0, 4)) score += 2;
    }

    if (score > maxScore && score >= 5) {
      maxScore = score;
      bestProd = p;
    }
  }

  return bestProd;
}

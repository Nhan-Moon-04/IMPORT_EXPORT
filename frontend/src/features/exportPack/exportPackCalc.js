/**
 * IMEX N — Reactive Formula Engine for Export Document Studio
 * Mirrors Module5.bas & ExportPackExcelService.cs 100%:
 * - Carton range formatter (e.g. [1..263, 429..438] -> "1-263, 429-438")
 * - Live SUM / COUNTA / NW * Price recomputation across all lots & cartons
 * - English dollar spelling ("SAY : TWENTY SEVEN THOUSAND ... ONLY")
 */

export function formatCartonRanges(cartons = []) {
  const nums = Array.from(
    new Set(
      (cartons || [])
        .map(c => Number(typeof c === 'object' ? c.cartonNo : c))
        .filter(n => Number.isFinite(n) && n > 0)
        .map(n => Math.round(n))
    )
  ).sort((a, b) => a - b);

  if (!nums.length) return '';
  const ranges = [];
  let start = nums[0];
  let prev = nums[0];
  for (let i = 1; i < nums.length; i++) {
    if (nums[i] === prev + 1) {
      prev = nums[i];
    } else {
      ranges.push(start === prev ? String(start) : `${start}-${prev}`);
      start = nums[i];
      prev = nums[i];
    }
  }
  ranges.push(start === prev ? String(start) : `${start}-${prev}`);
  return ranges.join(', ');
}

function spellNumber(n) {
  n = Math.floor(Math.abs(Number(n || 0)));
  if (n === 0) return 'ZERO';
  const ones = [
    '', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE',
    'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN',
    'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'
  ];
  const tens = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];
  let s = '';
  if (n >= 1_000_000_000) {
    s += `${spellNumber(Math.floor(n / 1_000_000_000))} BILLION `;
    n %= 1_000_000_000;
  }
  if (n >= 1_000_000) {
    s += `${spellNumber(Math.floor(n / 1_000_000))} MILLION `;
    n %= 1_000_000;
  }
  if (n >= 1_000) {
    s += `${spellNumber(Math.floor(n / 1_000))} THOUSAND `;
    n %= 1_000;
  }
  if (n >= 100) {
    s += `${ones[Math.floor(n / 100)]} HUNDRED `;
    n %= 100;
  }
  if (n >= 20) {
    s += `${tens[Math.floor(n / 10)]} `;
    n %= 10;
  }
  if (n >= 1) {
    s += `${ones[n]} `;
  }
  return s.trim();
}

export function spellDollars(amount) {
  const abs = Math.abs(Number(amount || 0));
  let dollars = Math.floor(abs);
  let cents = Math.round((abs - dollars) * 100);
  if (cents >= 100) {
    dollars += 1;
    cents -= 100;
  }
  let res = `${spellNumber(dollars)} DOLLARS`;
  if (cents > 0) res += ` AND ${spellNumber(cents)} CENTS`;
  return `SAY : ${res} ONLY`;
}

export function recomputePack(pack) {
  if (!pack) return pack;
  const lots = Array.isArray(pack.lots) ? pack.lots : [];
  let totalCartons = 0;
  let maxCartonNo = 0;
  let totalNetWeight = 0;
  let totalGrossWeight = 0;
  let totalAmount = 0;

  lots.forEach((lot, idx) => {
    lot.lotOrder = idx + 1;
    const cartons = Array.isArray(lot.cartons) ? lot.cartons : [];
    let lotNw = 0;
    let lotGw = 0;
    cartons.forEach((c, cIdx) => {
      c.sortOrder = cIdx + 1;
      const cn = Number(c.cartonNo || 0);
      if (cn > maxCartonNo) maxCartonNo = cn;
      lotNw += Number(c.netWeight || 0);
      lotGw += Number(c.grossWeight || 0);
    });
    const price = Number(lot.unitPrice || 0);
    lot.cartonCount = cartons.length;
    lot.cartonRangeText = formatCartonRanges(cartons);
    lot.totalNetWeight = Number(lotNw.toFixed(4));
    lot.totalGrossWeight = Number(lotGw.toFixed(4));
    lot.totalAmount = Number((lotNw * price).toFixed(4));

    totalCartons += lot.cartonCount;
    totalNetWeight += lot.totalNetWeight;
    totalGrossWeight += lot.totalGrossWeight;
    totalAmount += lot.totalAmount;
  });

  pack.totalCartons = totalCartons;
  pack.maxCartonNo = maxCartonNo;
  pack.totalNetWeight = Number(totalNetWeight.toFixed(4));
  pack.totalGrossWeight = Number(totalGrossWeight.toFixed(4));
  pack.totalAmount = Number(totalAmount.toFixed(4));
  pack.sayAmountText = spellDollars(pack.totalAmount);
  return pack;
}

export function computeMarks(pack, seller) {
  const nm = String(pack?.nmPkgNo || '').trim();
  if (nm) {
    return { line1: 'N/M', line2: `Pkg/No:${nm}` };
  }
  const prefix = String(pack?.marksPrefix || seller?.defaultMarksPrefix || 'H.L').trim();
  const maxC = Number(pack?.maxCartonNo || 0);
  return {
    line1: prefix,
    line2: pack?.hideCno || maxC <= 0 ? '' : `C/NO:1-${maxC}`
  };
}

export function fmtDateEnLong(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr);
  return d.toLocaleDateString('en-US', { month: 'long', day: '2-digit', year: 'numeric' });
}

export function fmtDateVi(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

export function fmtDateIsoInput(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function fmtDateTwMain(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

export function fmtDateTwSpaced(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}年 ${mm} 月 ${dd} 日`;
}

export function fmtNum(val, decimals = 2) {
  const n = Number(val || 0);
  return n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export const DEFAULT_ARTICLES = {
  art2Title: 'Payment term',
  art2Body: '   By Telegraphic Transfers Remittance (TTR) or by Cash Transfers  100% value of contract.\nfrom the day Party A deliver cargoes. Pay through the bank for {SellerName}.',
  art3Title: 'Shipment',
  art3Body: '   Shipment : Within 30 days with the following details\n   - Port  of loading : {PortOfLoading}\n   - Port of Destination: {PortOfDestination}\n   Following shipment documents are required :Bill of lading, Commercial invoice , packing list ,all in triplicate',
  art4Title: 'Other conditions',
  art4Body: '   This contract comes into effect from the day of signing. In cases of any amendment of this contract, the parties\nconcerned shall agree to confirm in writing. Other term not mentioned in this contract should be referred to Incoterms 2010.\n   This contract is made in four (02) in English with the same value. Each party keeps two ( 01) with equal value.'
};

export function resolveArticleText(raw, fallback, pack, seller) {
  const txt = (raw && String(raw).trim()) ? String(raw) : fallback;
  return txt
    .replace(/\{PortOfLoading\}/gi, pack?.portOfLoading || seller?.defaultPortOfLoading || 'HO CHI MINH CITY, VIETNAM')
    .replace(/\{PortOfDestination\}/gi, pack?.portOfDestination || '')
    .replace(/\{SellerName\}/gi, seller?.companyName || 'HIEP LOI CO., LTD');
}

/**
 * IMEX N — In-App Document Previewer (PDF / Excel / Word .docx / Images)
 * Zero external CDN dependencies:
 *   - PDF   : Native browser Acrobat-like viewer via Blob URL iframe (CSP frame-src blob:)
 *   - Excel : Local SheetJS (xlsx.full.min.js) -> multi-sheet Excel grid with merges & search
 *   - Word  : Pure-JS ZIP (DecompressionStream deflate-raw) + OOXML parser -> A4 page with tables & images
 *   - Image : Interactive zoom (wheel + buttons), drag-to-pan, rotate 90°, fit-to-screen
 */
import { API_BASE, getToken, toast } from './api.js';
import { ensureXlsx, ensureStyles } from './vendorLoader.js';

const MAX_CACHE_ITEMS = 12;
const _fileCache = new Map(); // docId -> { buffer: ArrayBuffer, mime: string, fileName: string }

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getExt(name = '') {
  const clean = String(name).split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1).toLowerCase() : '';
}

export function detectPreviewKind(fileName = '', mime = '') {
  const ext = getExt(fileName);
  const m = String(mime || '').toLowerCase();
  if (ext === 'pdf' || m.includes('application/pdf')) return 'pdf';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'].includes(ext) || m.startsWith('image/')) return 'image';
  if (['xlsx', 'xls', 'xlsm', 'xlsb', 'csv'].includes(ext) || m.includes('spreadsheet') || m.includes('excel') || m.includes('text/csv')) return 'excel';
  if (ext === 'docx' || m.includes('wordprocessingml')) return 'docx';
  if (ext === 'doc' || m.includes('msword')) return 'doc-legacy';
  return 'unsupported';
}

function formatBytes(bytes) {
  if (!bytes || isNaN(bytes)) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

async function fetchDocumentBuffer(docId, fallbackName) {
  const key = String(docId);
  if (_fileCache.has(key)) {
    const hit = _fileCache.get(key);
    _fileCache.delete(key);
    _fileCache.set(key, hit);
    return hit;
  }
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/documents/${encodeURIComponent(key)}/download`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
  if (!res.ok) {
    throw new Error(`Không thể tải tệp từ máy chủ (HTTP ${res.status})`);
  }
  const mime = res.headers.get('content-type') || '';
  const buffer = await res.arrayBuffer();
  const entry = { buffer, mime, fileName: fallbackName || 'document' };
  if (_fileCache.size >= MAX_CACHE_ITEMS) {
    const oldest = _fileCache.keys().next().value;
    if (oldest !== undefined) _fileCache.delete(oldest);
  }
  _fileCache.set(key, entry);
  return entry;
}

function triggerDownloadFromBuffer(buffer, mime, fileName) {
  const blob = new Blob([buffer], { type: mime || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || 'Chung_tu';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// ═══════════════════════════════════════════════════════════════════════════
// Pure-JS ZIP Reader (for .docx) using native DecompressionStream('deflate-raw')
// ═══════════════════════════════════════════════════════════════════════════
async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Trình duyệt không hỗ trợ giải nén .docx trực tiếp.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const out = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(out);
}

async function readZipEntries(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  const len = bytes.length;

  // Locate End of Central Directory (signature 0x06054b50)
  let eocdOffset = -1;
  const minOff = Math.max(0, len - 65557);
  for (let i = len - 22; i >= minOff; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('Tệp .docx không đúng định dạng ZIP chuẩn.');

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map();

  let ptr = cdOffset;
  for (let i = 0; i < totalEntries && ptr + 46 <= len; i++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOff = view.getUint32(ptr + 42, true);
    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;
    entries.set(name, { method, compSize, localHeaderOff });
  }

  async function getEntryBytes(name) {
    const info = entries.get(name);
    if (!info) return null;
    const lh = info.localHeaderOff;
    if (lh + 30 > len || view.getUint32(lh, true) !== 0x04034b50) return null;
    const fNameLen = view.getUint16(lh + 26, true);
    const fExtraLen = view.getUint16(lh + 28, true);
    const dataStart = lh + 30 + fNameLen + fExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + info.compSize);
    if (info.method === 0) return slice;
    if (info.method === 8) return await inflateRaw(slice);
    return null;
  }

  return { entries, getEntryBytes };
}

async function renderDocxToHtml(arrayBuffer, activeBlobUrls) {
  const zip = await readZipEntries(arrayBuffer);
  const docBytes = await zip.getEntryBytes('word/document.xml');
  if (!docBytes) throw new Error('Không tìm thấy nội dung word/document.xml trong tệp Word.');

  const decoder = new TextDecoder('utf-8');
  const parser = new DOMParser();

  // Parse relationships (images & hyperlinks)
  const relMap = new Map();
  const relBytes = await zip.getEntryBytes('word/_rels/document.xml.rels');
  if (relBytes) {
    const relXml = parser.parseFromString(decoder.decode(relBytes), 'application/xml');
    Array.from(relXml.getElementsByTagName('Relationship')).forEach((r) => {
      const id = r.getAttribute('Id');
      const target = r.getAttribute('Target') || '';
      const type = r.getAttribute('Type') || '';
      if (id) relMap.set(id, { target, type });
    });
  }

  // Preload embedded media images as Blob URLs
  const mediaUrls = new Map();
  for (const [rId, rel] of relMap.entries()) {
    if (!rel.type.includes('/image')) continue;
    const cleanTarget = rel.target.replace(/^\/+/, '');
    const zipPath = cleanTarget.startsWith('word/') ? cleanTarget : `word/${cleanTarget}`;
    const imgBytes = await zip.getEntryBytes(zipPath);
    if (!imgBytes) continue;
    const ext = getExt(zipPath);
    const mime = ext === 'png' ? 'image/png'
      : (ext === 'jpg' || ext === 'jpeg') ? 'image/jpeg'
      : ext === 'gif' ? 'image/gif'
      : ext === 'webp' ? 'image/webp'
      : ext === 'svg' ? 'image/svg+xml'
      : 'image/png';
    const url = URL.createObjectURL(new Blob([imgBytes], { type: mime }));
    activeBlobUrls.push(url);
    mediaUrls.set(rId, url);
  }

  const xmlDoc = parser.parseFromString(decoder.decode(docBytes), 'application/xml');
  const body = xmlDoc.getElementsByTagNameNS('*', 'body')[0];
  if (!body) throw new Error('Tệp Word không có nội dung hiển thị.');

  const localName = (el) => (el?.localName || el?.nodeName?.split(':').pop() || '');
  const getDirectChild = (parent, name) => {
    for (let n = parent.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 1 && localName(n) === name) return n;
    }
    return null;
  };
  const getAttr = (el, name) => {
    if (!el) return '';
    return el.getAttribute(`w:${name}`) || el.getAttribute(name) || '';
  };

  function renderRun(rEl) {
    const rPr = getDirectChild(rEl, 'rPr');
    const styles = [];
    let isBold = false, isItalic = false, isUnderline = false, isStrike = false;

    if (rPr) {
      const b = getDirectChild(rPr, 'b');
      if (b && getAttr(b, 'val') !== '0' && getAttr(b, 'val') !== 'false') isBold = true;
      const it = getDirectChild(rPr, 'i');
      if (it && getAttr(it, 'val') !== '0' && getAttr(it, 'val') !== 'false') isItalic = true;
      const u = getDirectChild(rPr, 'u');
      if (u && getAttr(u, 'val') !== 'none') isUnderline = true;
      const st = getDirectChild(rPr, 'strike');
      if (st && getAttr(st, 'val') !== '0') isStrike = true;
      const sz = getDirectChild(rPr, 'sz');
      if (sz) {
        const halfPts = parseInt(getAttr(sz, 'val'), 10);
        if (halfPts > 0) styles.push(`font-size:${(halfPts / 2).toFixed(1)}pt`);
      }
      const color = getDirectChild(rPr, 'color');
      const colVal = getAttr(color, 'val');
      if (colVal && colVal !== 'auto' && /^[0-9a-fA-F]{6}$/.test(colVal)) {
        styles.push(`color:#${colVal}`);
      }
      const hl = getDirectChild(rPr, 'highlight');
      const hlVal = getAttr(hl, 'val');
      if (hlVal && hlVal !== 'none') styles.push(`background:${esc(hlVal)}`);
    }

    let html = '';
    for (let n = rEl.firstChild; n; n = n.nextSibling) {
      if (n.nodeType !== 1) continue;
      const ln = localName(n);
      if (ln === 't') {
        html += esc(n.textContent || '');
      } else if (ln === 'tab') {
        html += '<span class="dpv-doc-tab">&emsp;</span>';
      } else if (ln === 'br') {
        html += '<br>';
      } else if (ln === 'drawing' || ln === 'pict') {
        const blips = n.getElementsByTagNameNS('*', 'blip');
        for (const blip of blips) {
          const rId = blip.getAttribute('r:embed') || blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
          if (rId && mediaUrls.has(rId)) {
            html += `<img class="dpv-doc-img" src="${mediaUrls.get(rId)}" alt="">`;
          }
        }
      }
    }
    if (!html) return '';
    if (isBold) html = `<strong>${html}</strong>`;
    if (isItalic) html = `<em>${html}</em>`;
    if (isUnderline) html = `<u>${html}</u>`;
    if (isStrike) html = `<s>${html}</s>`;
    return styles.length ? `<span style="${styles.join(';')}">${html}</span>` : html;
  }

  function renderParagraph(pEl) {
    const pPr = getDirectChild(pEl, 'pPr');
    let tag = 'p';
    const styles = [];
    let isList = false;

    if (pPr) {
      const pStyle = getDirectChild(pPr, 'pStyle');
      const stVal = getAttr(pStyle, 'val');
      if (/^Heading1$/i.test(stVal) || /^Title$/i.test(stVal)) tag = 'h1';
      else if (/^Heading2$/i.test(stVal)) tag = 'h2';
      else if (/^Heading3$/i.test(stVal)) tag = 'h3';
      else if (/^Heading4$/i.test(stVal)) tag = 'h4';

      const jc = getDirectChild(pPr, 'jc');
      const jcVal = getAttr(jc, 'val');
      if (jcVal === 'center') styles.push('text-align:center');
      else if (jcVal === 'right') styles.push('text-align:right');
      else if (jcVal === 'both' || jcVal === 'distribute') styles.push('text-align:justify');

      if (getDirectChild(pPr, 'numPr')) isList = true;
    }

    let inner = '';
    for (let n = pEl.firstChild; n; n = n.nextSibling) {
      if (n.nodeType !== 1) continue;
      const ln = localName(n);
      if (ln === 'r') {
        inner += renderRun(n);
      } else if (ln === 'hyperlink') {
        let linkTxt = '';
        for (let c = n.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 1 && localName(c) === 'r') linkTxt += renderRun(c);
        }
        inner += `<span class="dpv-doc-link">${linkTxt}</span>`;
      }
    }

    if (!inner.trim()) return `<${tag} class="dpv-doc-empty">&nbsp;</${tag}>`;
    const cls = isList ? ' class="dpv-doc-li"' : '';
    const stAttr = styles.length ? ` style="${styles.join(';')}"` : '';
    return `<${tag}${cls}${stAttr}>${isList ? '• ' : ''}${inner}</${tag}>`;
  }

  function renderTable(tblEl) {
    const rows = [];
    for (let n = tblEl.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 1 && localName(n) === 'tr') rows.push(n);
    }
    if (!rows.length) return '';

    const rowsHtml = rows.map((trEl) => {
      let cellsHtml = '';
      for (let c = trEl.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1 || localName(c) !== 'tc') continue;
        const tcPr = getDirectChild(c, 'tcPr');
        let colspan = 1;
        let bgStyle = '';
        if (tcPr) {
          const gs = getDirectChild(tcPr, 'gridSpan');
          const gsVal = parseInt(getAttr(gs, 'val'), 10);
          if (gsVal > 1) colspan = gsVal;
          const shd = getDirectChild(tcPr, 'shd');
          const fill = getAttr(shd, 'fill');
          if (fill && fill !== 'auto' && /^[0-9a-fA-F]{6}$/.test(fill)) {
            bgStyle = ` style="background:#${fill};"`;
          }
        }
        let cellInner = '';
        for (let ch = c.firstChild; ch; ch = ch.nextSibling) {
          if (ch.nodeType !== 1) continue;
          const ln = localName(ch);
          if (ln === 'p') cellInner += renderParagraph(ch);
          else if (ln === 'tbl') cellInner += renderTable(ch);
        }
        cellsHtml += `<td${colspan > 1 ? ` colspan="${colspan}"` : ''}${bgStyle}>${cellInner || '&nbsp;'}</td>`;
      }
      return `<tr>${cellsHtml}</tr>`;
    }).join('');

    return `<div class="dpv-doc-tbl-wrap"><table class="dpv-doc-tbl"><tbody>${rowsHtml}</tbody></table></div>`;
  }

  let outHtml = '';
  for (let n = body.firstChild; n; n = n.nextSibling) {
    if (n.nodeType !== 1) continue;
    const ln = localName(n);
    if (ln === 'p') outHtml += renderParagraph(n);
    else if (ln === 'tbl') outHtml += renderTable(n);
  }
  return outHtml || '<p class="dpv-doc-empty">(Tài liệu trống)</p>';
}

// ═══════════════════════════════════════════════════════════════════════════
// Excel Renderer using Local SheetJS (with sticky A/B/C & 1/2/3, merges, tabs)
// ═══════════════════════════════════════════════════════════════════════════
function colIndexToLetter(idx) {
  let s = '';
  let n = idx + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function buildExcelSheetHtml(ws, XLSX) {
  const ref = ws['!ref'];
  if (!ref) {
    return { html: '<div class="dpv-empty-sheet">Sheet này không có dữ liệu.</div>', truncated: false, totalRows: 0 };
  }
  const range = XLSX.utils.decode_range(ref);
  const MAX_ROWS = 1500;
  const MAX_COLS = 60;
  const startR = range.s.r;
  const startC = range.s.c;
  const endR = Math.min(range.e.r, startR + MAX_ROWS - 1);
  const endC = Math.min(range.e.c, startC + MAX_COLS - 1);
  const truncated = (range.e.r > endR) || (range.e.c > endC);

  // Build merge lookup maps
  const mergeStart = new Map(); // "r,c" -> { rs, cs }
  const mergeSkip = new Set();  // "r,c"
  (ws['!merges'] || []).forEach((m) => {
    const rs = Math.min(m.e.r, endR) - m.s.r + 1;
    const cs = Math.min(m.e.c, endC) - m.s.c + 1;
    if (m.s.r > endR || m.s.c > endC || rs <= 0 || cs <= 0) return;
    mergeStart.set(`${m.s.r},${m.s.c}`, { rs, cs });
    for (let r = m.s.r; r <= Math.min(m.e.r, endR); r++) {
      for (let c = m.s.c; c <= Math.min(m.e.c, endC); c++) {
        if (r !== m.s.r || c !== m.s.c) mergeSkip.add(`${r},${c}`);
      }
    }
  });

  const colsMeta = ws['!cols'] || [];
  let colgroup = '<colgroup><col style="width:46px;">';
  let theadCells = '<th class="dpv-xl-corner"></th>';
  for (let c = startC; c <= endC; c++) {
    const cm = colsMeta[c];
    const px = cm?.wpx ? Math.min(420, Math.max(64, cm.wpx))
      : cm?.wch ? Math.min(420, Math.max(64, Math.round(cm.wch * 8.2 + 16)))
      : 110;
    colgroup += `<col style="min-width:${px}px;">`;
    theadCells += `<th class="dpv-xl-colhdr">${colIndexToLetter(c)}</th>`;
  }
  colgroup += '</colgroup>';

  const rowsParts = [];
  for (let r = startR; r <= endR; r++) {
    let tds = `<th class="dpv-xl-rowhdr">${r + 1}</th>`;
    for (let c = startC; c <= endC; c++) {
      const key = `${r},${c}`;
      if (mergeSkip.has(key)) continue;
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      const mg = mergeStart.get(key);
      const spanAttrs = mg
        ? `${mg.rs > 1 ? ` rowspan="${mg.rs}"` : ''}${mg.cs > 1 ? ` colspan="${mg.cs}"` : ''}`
        : '';
      let text = '';
      let cls = 'dpv-xl-cell';
      if (cell) {
        text = XLSX.utils.format_cell(cell);
        if (cell.t === 'n') cls += ' is-num';
        else if (cell.t === 'b') cls += ' is-center';
      }
      if (r === startR && text) cls += ' is-first-row';
      tds += `<td class="${cls}"${spanAttrs} title="${esc(text)}">${esc(text)}</td>`;
    }
    rowsParts.push(`<tr>${tds}</tr>`);
  }

  return {
    html: `<table class="dpv-xl-table">${colgroup}<thead><tr>${theadCells}</tr></thead><tbody>${rowsParts.join('')}</tbody></table>`,
    truncated,
    totalRows: range.e.r - startR + 1
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Main Fullscreen Preview Controller
// ═══════════════════════════════════════════════════════════════════════════
let _activeOverlay = null;
let _activeCleanup = null;

export function closeDocumentPreview() {
  if (typeof _activeCleanup === 'function') {
    _activeCleanup();
    _activeCleanup = null;
  }
  if (_activeOverlay) {
    _activeOverlay.remove();
    _activeOverlay = null;
  }
}

/**
 * Open full-screen document preview modal.
 * @param {object} opts
 * @param {string} opts.docId - Document GUID
 * @param {string} opts.fileName - Original file name
 * @param {Array<{id:string, name:string, size?:number, category?:string}>} [opts.list] - Optional sibling docs for Prev/Next navigation
 */
export async function previewDocument({ docId, fileName = '', list = null } = {}) {
  if (!docId) {
    toast('Không tìm thấy mã tài liệu để xem trước.', 'warning');
    return;
  }

  await ensureStyles(['doc-preview.css']);
  closeDocumentPreview();

  const items = Array.isArray(list) && list.length > 0
    ? list.map(d => ({
        id: String(d.id || d.docId),
        name: d.name || d.originalFileName || d.fileName || 'Chung_tu',
        size: d.size || d.fileSize || 0,
        category: d.category || ''
      }))
    : [{ id: String(docId), name: fileName || 'Chung_tu', size: 0, category: '' }];

  let currentIdx = items.findIndex(x => x.id.toLowerCase() === String(docId).toLowerCase());
  if (currentIdx < 0) {
    items.unshift({ id: String(docId), name: fileName || 'Chung_tu', size: 0, category: '' });
    currentIdx = 0;
  }

  const activeBlobUrls = [];
  const revokeAllBlobs = () => {
    while (activeBlobUrls.length) {
      try { URL.revokeObjectURL(activeBlobUrls.pop()); } catch {}
    }
  };

  const overlay = document.createElement('div');
  overlay.className = 'dpv-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="dpv-shell">
      <div class="dpv-topbar">
        <div class="dpv-title-group">
          <span class="dpv-kind-badge" id="dpvKindBadge">FILE</span>
          <span class="dpv-filename" id="dpvFileName">Đang tải...</span>
          <span class="dpv-filemeta" id="dpvFileMeta"></span>
        </div>
        <div class="dpv-controls" id="dpvContextControls"></div>
        <div class="dpv-actions">
          <div class="dpv-nav-group" id="dpvNavGroup" style="display:none;">
            <button type="button" class="dpv-btn" id="dpvPrevBtn" title="Tệp trước (←)">◀</button>
            <span class="dpv-nav-count" id="dpvNavCount">1/1</span>
            <button type="button" class="dpv-btn" id="dpvNextBtn" title="Tệp kế tiếp (→)">▶</button>
          </div>
          <button type="button" class="dpv-btn dpv-btn-primary" id="dpvDownloadBtn" title="Tải tệp xuống máy">
            ⬇ Tải xuống
          </button>
          <button type="button" class="dpv-btn dpv-btn-close" id="dpvCloseBtn" title="Đóng (Esc)">✕</button>
        </div>
      </div>
      <div class="dpv-stage" id="dpvStage">
        <div class="dpv-loading">
          <div class="dpv-spinner"></div>
          <span>Đang tải và dựng bản xem trước...</span>
        </div>
      </div>
      <div class="dpv-sheetbar" id="dpvSheetBar" style="display:none;"></div>
    </div>
  `;

  document.body.appendChild(overlay);
  _activeOverlay = overlay;

  const badgeEl = overlay.querySelector('#dpvKindBadge');
  const nameEl = overlay.querySelector('#dpvFileName');
  const metaEl = overlay.querySelector('#dpvFileMeta');
  const ctrlEl = overlay.querySelector('#dpvContextControls');
  const stageEl = overlay.querySelector('#dpvStage');
  const sheetBarEl = overlay.querySelector('#dpvSheetBar');
  const navGroupEl = overlay.querySelector('#dpvNavGroup');
  const navCountEl = overlay.querySelector('#dpvNavCount');
  const prevBtn = overlay.querySelector('#dpvPrevBtn');
  const nextBtn = overlay.querySelector('#dpvNextBtn');
  const dlBtn = overlay.querySelector('#dpvDownloadBtn');
  const closeBtn = overlay.querySelector('#dpvCloseBtn');

  let currentBufferEntry = null;
  let loadSeq = 0;

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeDocumentPreview();
    } else if (e.key === 'ArrowLeft' && items.length > 1 && document.activeElement?.tagName !== 'INPUT') {
      e.preventDefault();
      navigateTo(currentIdx - 1);
    } else if (e.key === 'ArrowRight' && items.length > 1 && document.activeElement?.tagName !== 'INPUT') {
      e.preventDefault();
      navigateTo(currentIdx + 1);
    }
  };
  document.addEventListener('keydown', onKeyDown);

  _activeCleanup = () => {
    document.removeEventListener('keydown', onKeyDown);
    revokeAllBlobs();
  };

  closeBtn.addEventListener('click', closeDocumentPreview);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeDocumentPreview();
  });
  dlBtn.addEventListener('click', () => {
    const item = items[currentIdx];
    if (currentBufferEntry) {
      triggerDownloadFromBuffer(currentBufferEntry.buffer, currentBufferEntry.mime, item.name);
      toast('Đã tải tệp xuống!', 'success');
    } else {
      window.downloadGeneralDoc?.(item.id, item.name);
    }
  });
  prevBtn.addEventListener('click', () => navigateTo(currentIdx - 1));
  nextBtn.addEventListener('click', () => navigateTo(currentIdx + 1));

  function updateNavUi() {
    if (items.length > 1) {
      navGroupEl.style.display = 'inline-flex';
      navCountEl.textContent = `${currentIdx + 1} / ${items.length}`;
      prevBtn.disabled = currentIdx <= 0;
      nextBtn.disabled = currentIdx >= items.length - 1;
    } else {
      navGroupEl.style.display = 'none';
    }
  }

  function navigateTo(idx) {
    if (idx < 0 || idx >= items.length || idx === currentIdx) return;
    currentIdx = idx;
    loadCurrent();
  }

  async function loadCurrent() {
    const seq = ++loadSeq;
    const item = items[currentIdx];
    revokeAllBlobs();
    currentBufferEntry = null;
    updateNavUi();

    nameEl.textContent = item.name;
    nameEl.title = item.name;
    metaEl.textContent = item.size ? formatBytes(item.size) : '';
    ctrlEl.innerHTML = '';
    sheetBarEl.style.display = 'none';
    sheetBarEl.innerHTML = '';

    const initialKind = detectPreviewKind(item.name, '');
    const kindMeta = {
      pdf: { label: 'PDF', cls: 'is-pdf' },
      image: { label: 'ẢNH', cls: 'is-img' },
      excel: { label: 'EXCEL', cls: 'is-xls' },
      docx: { label: 'WORD', cls: 'is-doc' },
      'doc-legacy': { label: 'WORD', cls: 'is-doc' },
      unsupported: { label: 'FILE', cls: '' }
    }[initialKind];
    badgeEl.textContent = kindMeta.label;
    badgeEl.className = `dpv-kind-badge ${kindMeta.cls}`;

    stageEl.innerHTML = `
      <div class="dpv-loading">
        <div class="dpv-spinner"></div>
        <span>Đang tải <strong>${esc(item.name)}</strong>...</span>
      </div>
    `;

    try {
      const entry = await fetchDocumentBuffer(item.id, item.name);
      if (seq !== loadSeq) return;
      currentBufferEntry = entry;
      if (!item.size && entry.buffer?.byteLength) {
        metaEl.textContent = formatBytes(entry.buffer.byteLength);
      }

      const kind = detectPreviewKind(item.name, entry.mime);
      if (kind === 'pdf') {
        renderPdfView(entry);
      } else if (kind === 'image') {
        renderImageView(entry);
      } else if (kind === 'excel') {
        await renderExcelView(entry, seq);
      } else if (kind === 'docx') {
        await renderWordView(entry, seq);
      } else if (kind === 'doc-legacy') {
        stageEl.innerHTML = `
          <div class="dpv-fallback">
            <div class="dpv-fallback-ico">📄</div>
            <div class="dpv-fallback-title">Định dạng Word cũ (.doc) không hỗ trợ xem trực tiếp trên trình duyệt</div>
            <div class="dpv-fallback-sub">Trình duyệt hỗ trợ xem trực tiếp định dạng <strong>.docx</strong>, PDF, Excel và Ảnh. Nhấn nút bên dưới để tải tệp về mở bằng Microsoft Word.</div>
            <button type="button" class="dpv-btn dpv-btn-primary" id="dpvFallbackDl">⬇ Tải xuống ${esc(item.name)}</button>
          </div>
        `;
        stageEl.querySelector('#dpvFallbackDl')?.addEventListener('click', () => dlBtn.click());
      } else {
        stageEl.innerHTML = `
          <div class="dpv-fallback">
            <div class="dpv-fallback-ico">📎</div>
            <div class="dpv-fallback-title">Không hỗ trợ xem trước định dạng tệp này</div>
            <div class="dpv-fallback-sub">Hỗ trợ xem trực tiếp: <strong>PDF, Ảnh (PNG/JPG/WEBP), Excel (.xlsx/.xls/.csv) và Word (.docx)</strong>.</div>
            <button type="button" class="dpv-btn dpv-btn-primary" id="dpvFallbackDl">⬇ Tải xuống ${esc(item.name)}</button>
          </div>
        `;
        stageEl.querySelector('#dpvFallbackDl')?.addEventListener('click', () => dlBtn.click());
      }
    } catch (err) {
      if (seq !== loadSeq) return;
      stageEl.innerHTML = `
        <div class="dpv-fallback">
          <div class="dpv-fallback-ico">⚠️</div>
          <div class="dpv-fallback-title">Không thể hiển thị bản xem trước</div>
          <div class="dpv-fallback-sub">${esc(err?.message || 'Đã có lỗi xảy ra khi đọc tệp.')}</div>
          <button type="button" class="dpv-btn dpv-btn-primary" id="dpvFallbackDl">⬇ Tải xuống tệp gốc</button>
        </div>
      `;
      stageEl.querySelector('#dpvFallbackDl')?.addEventListener('click', () => dlBtn.click());
    }
  }

  // ── 1. PDF (Native Acrobat-like Viewer) ──────────────────────────────────
  function renderPdfView(entry) {
    badgeEl.textContent = 'PDF';
    badgeEl.className = 'dpv-kind-badge is-pdf';
    const blob = new Blob([entry.buffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    activeBlobUrls.push(url);

    ctrlEl.innerHTML = `
      <button type="button" class="dpv-btn" id="dpvOpenTabBtn" title="Mở PDF trong tab mới toàn màn hình">↗ Mở tab mới</button>
    `;
    ctrlEl.querySelector('#dpvOpenTabBtn')?.addEventListener('click', () => {
      window.open(url, '_blank', 'noopener');
    });

    stageEl.innerHTML = `<iframe class="dpv-pdf-frame" src="${url}#toolbar=1&navpanes=1&view=FitH" title="${esc(entry.fileName)}"></iframe>`;
  }

  // ── 2. IMAGE (Interactive Zoom / Rotate / Drag-Pan) ──────────────────────
  function renderImageView(entry) {
    badgeEl.textContent = 'ẢNH';
    badgeEl.className = 'dpv-kind-badge is-img';
    const blob = new Blob([entry.buffer], { type: entry.mime || 'image/png' });
    const url = URL.createObjectURL(blob);
    activeBlobUrls.push(url);

    let zoom = 1;
    let rot = 0;
    let tx = 0, ty = 0;

    ctrlEl.innerHTML = `
      <button type="button" class="dpv-btn" id="dpvImgOut" title="Thu nhỏ">−</button>
      <span class="dpv-zoom-lbl" id="dpvImgZoom">100%</span>
      <button type="button" class="dpv-btn" id="dpvImgIn" title="Phóng to">+</button>
      <button type="button" class="dpv-btn" id="dpvImgFit" title="Vừa khung">Vừa khung</button>
      <button type="button" class="dpv-btn" id="dpvImgRot" title="Xoay 90°">↻ Xoay</button>
    `;

    stageEl.innerHTML = `
      <div class="dpv-img-stage" id="dpvImgStage">
        <img class="dpv-img-el" id="dpvImgEl" src="${url}" alt="${esc(entry.fileName)}" draggable="false">
      </div>
    `;

    const imgStage = stageEl.querySelector('#dpvImgStage');
    const imgEl = stageEl.querySelector('#dpvImgEl');
    const zoomLbl = ctrlEl.querySelector('#dpvImgZoom');

    const applyTransform = () => {
      imgEl.style.transform = `translate(${tx}px, ${ty}px) scale(${zoom}) rotate(${rot}deg)`;
      zoomLbl.textContent = `${Math.round(zoom * 100)}%`;
      imgStage.classList.toggle('is-zoomed', zoom > 1.02);
    };

    ctrlEl.querySelector('#dpvImgIn').addEventListener('click', () => { zoom = Math.min(4, +(zoom + 0.25).toFixed(2)); applyTransform(); });
    ctrlEl.querySelector('#dpvImgOut').addEventListener('click', () => { zoom = Math.max(0.25, +(zoom - 0.25).toFixed(2)); if (zoom <= 1) { tx = 0; ty = 0; } applyTransform(); });
    ctrlEl.querySelector('#dpvImgFit').addEventListener('click', () => { zoom = 1; rot = 0; tx = 0; ty = 0; applyTransform(); });
    ctrlEl.querySelector('#dpvImgRot').addEventListener('click', () => { rot = (rot + 90) % 360; applyTransform(); });

    imgStage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.15 : -0.15;
      zoom = Math.min(4, Math.max(0.25, +(zoom + delta).toFixed(2)));
      if (zoom <= 1) { tx = 0; ty = 0; }
      applyTransform();
    }, { passive: false });

    let dragging = false, sx = 0, sy = 0, stx = 0, sty = 0;
    imgStage.addEventListener('mousedown', (e) => {
      if (zoom <= 1.02) return;
      dragging = true; sx = e.clientX; sy = e.clientY; stx = tx; sty = ty;
      imgStage.classList.add('is-dragging');
    });
    const onMove = (e) => {
      if (!dragging) return;
      tx = stx + (e.clientX - sx);
      ty = sty + (e.clientY - sy);
      applyTransform();
    };
    const onUp = () => {
      dragging = false;
      imgStage.classList.remove('is-dragging');
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    const prevCleanup = _activeCleanup;
    _activeCleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      prevCleanup?.();
    };
  }

  // ── 3. EXCEL (Spreadsheet Grid + Sheet Tabs + Search + Zoom) ─────────────
  async function renderExcelView(entry, seq) {
    badgeEl.textContent = 'EXCEL';
    badgeEl.className = 'dpv-kind-badge is-xls';
    await ensureXlsx();
    if (seq !== loadSeq) return;

    const XLSX = window.XLSX;
    if (!XLSX) throw new Error('Không thể nạp thư viện đọc Excel (SheetJS).');
    const wb = XLSX.read(new Uint8Array(entry.buffer), { type: 'array', cellDates: true });
    if (!wb.SheetNames?.length) throw new Error('Tệp Excel không có sheet nào.');

    let activeSheetIdx = 0;
    let fontZoom = 100;

    ctrlEl.innerHTML = `
      <input type="text" class="dpv-search-input" id="dpvXlSearch" placeholder="Tìm trong sheet..." autocomplete="off">
      <button type="button" class="dpv-btn" id="dpvXlOut" title="Thu nhỏ chữ">−</button>
      <span class="dpv-zoom-lbl" id="dpvXlZoom">100%</span>
      <button type="button" class="dpv-btn" id="dpvXlIn" title="Phóng to chữ">+</button>
    `;

    const searchInput = ctrlEl.querySelector('#dpvXlSearch');
    const zoomLbl = ctrlEl.querySelector('#dpvXlZoom');

    const renderSheet = (idx) => {
      activeSheetIdx = idx;
      const sheetName = wb.SheetNames[idx];
      const ws = wb.Sheets[sheetName];
      const built = buildExcelSheetHtml(ws, XLSX);

      stageEl.innerHTML = `
        <div class="dpv-xl-wrap" id="dpvXlWrap" style="font-size:${(12.5 * fontZoom / 100).toFixed(1)}px;">
          ${built.truncated ? `<div class="dpv-xl-notice">Đang hiển thị 1.500 dòng đầu / tổng ${built.totalRows.toLocaleString('vi-VN')} dòng. Tải xuống để xem đầy đủ.</div>` : ''}
          ${built.html}
        </div>
      `;

      sheetBarEl.style.display = 'flex';
      sheetBarEl.innerHTML = wb.SheetNames.map((sn, i) => `
        <button type="button" class="dpv-sheet-tab ${i === activeSheetIdx ? 'active' : ''}" data-sheet-idx="${i}">
          ${esc(sn)}
        </button>
      `).join('');

      sheetBarEl.querySelectorAll('.dpv-sheet-tab').forEach((btn) => {
        btn.addEventListener('click', () => renderSheet(Number(btn.dataset.sheetIdx)));
      });

      if (searchInput.value.trim()) applySearch(searchInput.value);
    };

    const applySearch = (q) => {
      const norm = String(q || '').trim().toLowerCase();
      const cells = stageEl.querySelectorAll('.dpv-xl-cell');
      let firstHit = null;
      cells.forEach((td) => {
        const hit = norm && td.textContent.toLowerCase().includes(norm);
        td.classList.toggle('is-hit', Boolean(hit));
        if (hit && !firstHit) firstHit = td;
      });
      if (firstHit) firstHit.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    };

    let searchTimer = null;
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => applySearch(searchInput.value), 160);
    });

    ctrlEl.querySelector('#dpvXlIn').addEventListener('click', () => {
      fontZoom = Math.min(160, fontZoom + 10);
      zoomLbl.textContent = `${fontZoom}%`;
      const w = stageEl.querySelector('#dpvXlWrap');
      if (w) w.style.fontSize = `${(12.5 * fontZoom / 100).toFixed(1)}px`;
    });
    ctrlEl.querySelector('#dpvXlOut').addEventListener('click', () => {
      fontZoom = Math.max(70, fontZoom - 10);
      zoomLbl.textContent = `${fontZoom}%`;
      const w = stageEl.querySelector('#dpvXlWrap');
      if (w) w.style.fontSize = `${(12.5 * fontZoom / 100).toFixed(1)}px`;
    });

    renderSheet(0);
  }

  // ── 4. WORD .docx (A4 Page View with Tables & Embedded Images) ───────────
  async function renderWordView(entry, seq) {
    badgeEl.textContent = 'WORD';
    badgeEl.className = 'dpv-kind-badge is-doc';
    const docHtml = await renderDocxToHtml(entry.buffer, activeBlobUrls);
    if (seq !== loadSeq) return;

    let zoom = 100;
    ctrlEl.innerHTML = `
      <button type="button" class="dpv-btn" id="dpvDocOut" title="Thu nhỏ">−</button>
      <span class="dpv-zoom-lbl" id="dpvDocZoom">100%</span>
      <button type="button" class="dpv-btn" id="dpvDocIn" title="Phóng to">+</button>
    `;

    stageEl.innerHTML = `
      <div class="dpv-doc-stage">
        <article class="dpv-doc-page" id="dpvDocPage">${docHtml}</article>
      </div>
    `;

    const pageEl = stageEl.querySelector('#dpvDocPage');
    const zoomLbl = ctrlEl.querySelector('#dpvDocZoom');
    const applyZoom = () => {
      zoomLbl.textContent = `${zoom}%`;
      pageEl.style.transform = `scale(${zoom / 100})`;
      pageEl.style.transformOrigin = 'top center';
    };
    ctrlEl.querySelector('#dpvDocIn').addEventListener('click', () => { zoom = Math.min(150, zoom + 10); applyZoom(); });
    ctrlEl.querySelector('#dpvDocOut').addEventListener('click', () => { zoom = Math.max(70, zoom - 10); applyZoom(); });
  }

  await loadCurrent();
}

// Expose globally so inline onclick handlers across shipmentDetail / documents can invoke directly
if (typeof window !== 'undefined') {
  window.previewDocumentFile = (docId, fileName, list) => previewDocument({ docId, fileName, list });
  window.closeDocumentPreview = closeDocumentPreview;
}

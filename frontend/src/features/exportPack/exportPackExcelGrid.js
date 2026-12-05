/**
 * IMEX N — Excel-Grade Interactive Spreadsheet Engine for Detail Packing List
 * Supports:
 * - Full multi-row / multi-column Excel Paste (Ctrl+V) across ALL 6 columns (auto-expands carton rows if > current rows!)
 * - Single-value Paste into multi-cell selection (just like Excel)
 * - Mouse drag selection, Shift+Click, Shift+Arrows, Ctrl+Shift+Down/Up/Right/Left, Ctrl+A
 * - Ctrl+D (Fill Down) & Delete/Backspace bulk clear
 * - Real Excel Drag Fill-Handle (■ bottom-right corner) + Double-click Fill-Handle to auto-fill to bottom
 * - Ctrl+C (Copy selected range as Excel TSV) & Ctrl+Z (Undo stack up to 25 steps)
 * - Fast in-place DOM patching without full page re-render flicker (smooth even for 500+ rows)
 */

export const EXCEL_COLS = [
  { key: 'cartonNo',      type: 'int',   label: 'CARTON NO.' },
  { key: 'netWeight',     type: 'float', label: 'NET WEIGHT' },
  { key: 'grossWeight',   type: 'float', label: 'GROSS WEIGHT' },
  { key: 'colorBelt',     type: 'text',  label: 'COLOR BELT' },
  { key: 'colorCone',     type: 'text',  label: 'COLOR CONE' },
  { key: 'weightPerCone', type: 'float', label: 'WEIGHT/CONE' }
];

export const COL_INDEX_BY_FIELD = Object.fromEntries(EXCEL_COLS.map((c, idx) => [c.key, idx]));

/** Flexible Excel number parser handling 21,5 / 1,234.50 / 1.234,50 / units */
export function parseExcelNumber(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return 0;
  // Strip currency symbols / whitespace / trailing units
  s = s.replace(/[^\d.,\-]/g, '');
  if (!s) return 0;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      // European format: 1.234,56
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      // US format: 1,234.56
      s = s.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    // Only comma present: treat as decimal separator (e.g. 4,8 or 21,55) unless clearly thousands like 1,000
    const after = s.slice(lastComma + 1);
    if (after.length === 3 && s.indexOf(',') === lastComma && s.slice(0, lastComma).length <= 3 && Number(s.replace(',', '')) >= 1000) {
      // Ambiguous; in carton weights (5–40 kg), comma is almost always decimal, only > 1000 with 3 digits could be thousands
      s = s.replace(',', '.');
    } else {
      s = s.replace(',', '.');
    }
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Attach full Excel-like spreadsheet behavior to all Detail Packing List tables inside `container`.
 * Returns a cleanup function so global mousemove/mouseup listeners never leak across re-renders.
 */
export function attachExcelGridEngine(container, {
  pack,
  isReadOnly,
  pushUndo,
  performUndo,
  performRedo,
  recomputePack,
  markDirty,
  updateLiveTotalsDom,
  onFullRerender,
  showToast
}) {
  if (!container) return () => {};

  // Active selection rectangle within a single lot
  let sel = null; // { lotIdx, r1, c1, r2, c2 }
  let isDraggingSelect = false;
  let dragStartCell = null;

  // Drag fill-handle state
  let isDraggingFill = false;
  let fillSource = null; // { lotIdx, minR, maxR, minC, maxC }
  let fillTargetRow = null;

  // Excel Ready/Navigation mode vs Explicit Edit mode (F2 or double-click)
  let editModeKey = null; // e.g. "0:2:1" when user explicitly double-clicked or pressed F2
  let undoCapturedCellKey = null; // Ensures typing in a single cell captures an Undo snapshot for Ctrl+Z / Ctrl+Y

  const makeCellKey = (l, r, c) => `${l}:${r}:${c}`;

  const moveFocusToCell = (lIdx, r, c, { selectText = true } = {}) => {
    editModeKey = null;
    sel = { lotIdx: lIdx, r1: r, c1: c, r2: r, c2: c };
    const nextEl = getCellInput(lIdx, r, c);
    if (nextEl) {
      nextEl.focus();
      if (selectText) nextEl.select?.();
      nextEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    renderSelectionVisuals();
  };

  const normSel = (s = sel) => {
    if (!s) return null;
    return {
      lotIdx: s.lotIdx,
      minR: Math.min(s.r1, s.r2),
      maxR: Math.max(s.r1, s.r2),
      minC: Math.min(s.c1, s.c2),
      maxC: Math.max(s.c1, s.c2)
    };
  };

  const getLot = (lIdx) => pack.lots?.[lIdx] || null;

  const getCellTd = (lIdx, r, c) =>
    container.querySelector(`td.expk-cell-td[data-lot-idx="${lIdx}"][data-row="${r}"][data-col="${c}"]`);

  const getCellInput = (lIdx, r, c) =>
    container.querySelector(`.js-ctn-in[data-lot-idx="${lIdx}"][data-ctn-idx="${r}"][data-col="${c}"]`);

  const getCellValue = (lot, r, c) => {
    const ct = lot?.cartons?.[r];
    if (!ct) return '';
    const colDef = EXCEL_COLS[c];
    if (!colDef) return '';
    return ct[colDef.key] ?? '';
  };

  const setCellValue = (lot, r, c, rawVal) => {
    const ct = lot?.cartons?.[r];
    const colDef = EXCEL_COLS[c];
    if (!ct || !colDef) return;
    if (colDef.type === 'int') {
      const n = Math.max(1, Math.round(parseExcelNumber(rawVal)));
      ct[colDef.key] = n || 1;
    } else if (colDef.type === 'float') {
      const n = parseExcelNumber(rawVal);
      ct[colDef.key] = n > 0 ? Math.round(n * 10000) / 10000 : 0;
    } else {
      ct[colDef.key] = String(rawVal ?? '').trim();
    }
  };

  /** Sync a single cell's input DOM value without triggering full re-render */
  const syncCellDom = (lIdx, r, c) => {
    const lot = getLot(lIdx);
    const inp = getCellInput(lIdx, r, c);
    if (!lot || !inp) return;
    const colDef = EXCEL_COLS[c];
    const val = getCellValue(lot, r, c);
    if (colDef.key === 'netWeight' || colDef.key === 'grossWeight') {
      inp.value = Number(val) ? String(val) : '';
      inp.classList.toggle('is-empty-weight', !Number(val));
    } else if (colDef.key === 'weightPerCone') {
      inp.value = val !== '' && val !== null && val !== undefined ? String(val) : '0';
    } else {
      inp.value = String(val ?? '');
    }
    if (colDef.key === 'cartonNo') {
      const tr = inp.closest('tr');
      if (tr) tr.setAttribute('data-carton-no', String(val));
    }
  };

  const clearVisualSelection = () => {
    container.querySelectorAll('td.expk-cell-td.is-cell-selected, td.expk-cell-td.is-cell-active, td.expk-cell-td.is-sel-top, td.expk-cell-td.is-sel-bottom, td.expk-cell-td.is-sel-left, td.expk-cell-td.is-sel-right, td.expk-cell-td.is-fill-preview')
      .forEach(td => {
        td.classList.remove('is-cell-selected', 'is-cell-active', 'is-sel-top', 'is-sel-bottom', 'is-sel-left', 'is-sel-right', 'is-fill-preview');
      });
    container.querySelectorAll('.expk-fill-handle').forEach(h => h.remove());
  };

  const updateSelectionStatusBar = () => {
    container.querySelectorAll('[data-lot-sel-status]').forEach(el => {
      const lIdx = Number(el.getAttribute('data-lot-sel-status'));
      const ns = normSel();
      if (!ns || ns.lotIdx !== lIdx) {
        el.style.display = 'none';
        el.innerHTML = '';
        return;
      }
      const rowCount = ns.maxR - ns.minR + 1;
      const colCount = ns.maxC - ns.minC + 1;
      if (rowCount <= 1 && colCount <= 1) {
        el.style.display = 'none';
        el.innerHTML = '';
        return;
      }
      const lot = getLot(lIdx);
      const cellCount = rowCount * colCount;

      let numSum = 0;
      let numCount = 0;
      if (lot) {
        for (let r = ns.minR; r <= ns.maxR; r++) {
          for (let c = ns.minC; c <= ns.maxC; c++) {
            if (EXCEL_COLS[c].type === 'float') {
              const v = Number(getCellValue(lot, r, c) || 0);
              if (v > 0) { numSum += v; numCount++; }
            }
          }
        }
      }

      const parts = [
        `Đang chọn: <strong>${rowCount} dòng × ${colCount} cột</strong> (${cellCount} ô)`
      ];
      if (numCount > 0) {
        parts.push(`SUM: <strong>${numSum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>`);
      }
      el.style.display = 'flex';
      el.innerHTML = `<span class="expk-excel-sel-badge">${parts.join(' &nbsp;·&nbsp; ')}</span>`;
    });
  };

  const renderSelectionVisuals = () => {
    clearVisualSelection();
    const ns = normSel();
    if (!ns) {
      updateSelectionStatusBar();
      return;
    }

    for (let r = ns.minR; r <= ns.maxR; r++) {
      for (let c = ns.minC; c <= ns.maxC; c++) {
        const td = getCellTd(ns.lotIdx, r, c);
        if (!td) continue;
        td.classList.add('is-cell-selected');
        if (r === ns.minR) td.classList.add('is-sel-top');
        if (r === ns.maxR) td.classList.add('is-sel-bottom');
        if (c === ns.minC) td.classList.add('is-sel-left');
        if (c === ns.maxC) td.classList.add('is-sel-right');
      }
    }

    const activeTd = getCellTd(ns.lotIdx, sel.r1, sel.c1);
    if (activeTd) activeTd.classList.add('is-cell-active');

    // Attach Excel Fill-Handle (■) on bottom-right corner of the selection rectangle
    if (!isReadOnly) {
      const cornerTd = getCellTd(ns.lotIdx, ns.maxR, ns.maxC);
      if (cornerTd) {
        const handle = document.createElement('span');
        handle.className = 'expk-fill-handle';
        handle.title = 'Kéo xuống/lên để điền hàng loạt, hoặc nháy đúp để điền hết xuống cuối bảng';
        handle.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          isDraggingFill = true;
          fillSource = { ...ns };
          fillTargetRow = ns.maxR;
          document.body.style.cursor = 'crosshair';
        });
        handle.addEventListener('dblclick', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const lot = getLot(ns.lotIdx);
          if (!lot || lot.cartons.length <= ns.maxR + 1) return;
          applyFillRange(ns.lotIdx, ns.minR, ns.maxR, ns.minC, ns.maxC, lot.cartons.length - 1);
        });
        cornerTd.appendChild(handle);
      }
    }

    updateSelectionStatusBar();
  };

  /** Apply Excel Fill Down / Fill Up from source block [srcMinR..srcMaxR, minC..maxC] through targetRow */
  const applyFillRange = (lotIdx, srcMinR, srcMaxR, minC, maxC, targetRow) => {
    if (isReadOnly) return;
    const lot = getLot(lotIdx);
    if (!lot) return;
    const totalRows = lot.cartons.length;
    const clampedTarget = Math.max(0, Math.min(totalRows - 1, targetRow));
    if (clampedTarget >= srcMinR && clampedTarget <= srcMaxR) return;

    pushUndo();

    const srcHeight = srcMaxR - srcMinR + 1;
    let filledRows = 0;

    if (clampedTarget > srcMaxR) {
      // Fill DOWN
      for (let r = srcMaxR + 1; r <= clampedTarget; r++) {
        const offset = r - srcMinR;
        const srcRow = srcMinR + (offset % srcHeight);
        for (let c = minC; c <= maxC; c++) {
          const colDef = EXCEL_COLS[c];
          if (colDef.key === 'cartonNo') {
            const baseVal = Number(getCellValue(lot, srcMinR, c) || 1);
            const step = srcHeight >= 2
              ? Number(getCellValue(lot, srcMinR + 1, c) || baseVal + 1) - baseVal
              : 1;
            setCellValue(lot, r, c, baseVal + offset * (step || 1));
          } else {
            setCellValue(lot, r, c, getCellValue(lot, srcRow, c));
          }
          syncCellDom(lotIdx, r, c);
        }
        filledRows++;
      }
      sel = { lotIdx, r1: srcMinR, c1: minC, r2: clampedTarget, c2: maxC };
    } else {
      // Fill UP
      for (let r = srcMinR - 1; r >= clampedTarget; r--) {
        const dist = srcMinR - r;
        const srcRow = srcMaxR - ((dist - 1) % srcHeight);
        for (let c = minC; c <= maxC; c++) {
          const colDef = EXCEL_COLS[c];
          if (colDef.key === 'cartonNo') {
            const baseVal = Number(getCellValue(lot, srcMinR, c) || 1);
            setCellValue(lot, r, c, Math.max(1, baseVal - dist));
          } else {
            setCellValue(lot, r, c, getCellValue(lot, srcRow, c));
          }
          syncCellDom(lotIdx, r, c);
        }
        filledRows++;
      }
      sel = { lotIdx, r1: clampedTarget, c1: minC, r2: srcMaxR, c2: maxC };
    }

    if (filledRows > 0) {
      recomputePack(pack);
      markDirty();
      updateLiveTotalsDom(lotIdx);
      renderSelectionVisuals();
      showToast(`Đã điền tự động ${filledRows} dòng (Ctrl+Z để hoàn tác)`, 'success');
    }
  };

  /** Ctrl + D — Classic Excel Fill Down */
  const performFillDown = () => {
    if (isReadOnly) return;
    const ns = normSel();
    if (!ns) return;
    const lot = getLot(ns.lotIdx);
    if (!lot || lot.cartons.length === 0) return;

    if (ns.minR === ns.maxR) {
      // Single row selected: copy from row above (just like Excel Ctrl+D!)
      if (ns.minR <= 0) return;
      pushUndo();
      for (let c = ns.minC; c <= ns.maxC; c++) {
        const colDef = EXCEL_COLS[c];
        if (colDef.key === 'cartonNo') {
          setCellValue(lot, ns.minR, c, Number(getCellValue(lot, ns.minR - 1, c) || 0) + 1);
        } else {
          setCellValue(lot, ns.minR, c, getCellValue(lot, ns.minR - 1, c));
        }
        syncCellDom(ns.lotIdx, ns.minR, c);
      }
      recomputePack(pack);
      markDirty();
      updateLiveTotalsDom(ns.lotIdx);
      showToast('Ctrl+D: Đã sao chép từ dòng trên xuống', 'info');
      return;
    }

    // Multi-row selection: copy top row down to all selected rows below
    pushUndo();
    let count = 0;
    for (let r = ns.minR + 1; r <= ns.maxR; r++) {
      const offset = r - ns.minR;
      for (let c = ns.minC; c <= ns.maxC; c++) {
        const colDef = EXCEL_COLS[c];
        if (colDef.key === 'cartonNo') {
          const base = Number(getCellValue(lot, ns.minR, c) || 1);
          setCellValue(lot, r, c, base + offset);
        } else {
          setCellValue(lot, r, c, getCellValue(lot, ns.minR, c));
        }
        syncCellDom(ns.lotIdx, r, c);
      }
      count++;
    }
    recomputePack(pack);
    markDirty();
    updateLiveTotalsDom(ns.lotIdx);
    renderSelectionVisuals();
    showToast(`Ctrl+D: Đã điền xuống ${count} dòng (${ns.maxC - ns.minC + 1} cột) · Ctrl+Z hoàn tác`, 'success');
  };

  /** Delete / Backspace on multi-cell selection clears values cleanly */
  const performBulkClear = () => {
    if (isReadOnly) return;
    const ns = normSel();
    if (!ns) return;
    if (ns.minR === ns.maxR && ns.minC === ns.maxC) return; // let single input handle normal Backspace/Delete
    const lot = getLot(ns.lotIdx);
    if (!lot) return;

    pushUndo();
    let cleared = 0;
    for (let r = ns.minR; r <= ns.maxR; r++) {
      for (let c = ns.minC; c <= ns.maxC; c++) {
        if (EXCEL_COLS[c].key === 'cartonNo') continue; // protect Carton No. from accidental blanking
        setCellValue(lot, r, c, EXCEL_COLS[c].type === 'text' ? '' : 0);
        syncCellDom(ns.lotIdx, r, c);
        cleared++;
      }
    }
    if (cleared > 0) {
      recomputePack(pack);
      markDirty();
      updateLiveTotalsDom(ns.lotIdx);
      showToast(`Đã xóa nội dung ${cleared} ô (Ctrl+Z hoàn tác)`, 'info');
    }
  };

  /** Full Excel Paste (Ctrl+V) — ANY column, ANY number of columns, 100+ rows with auto-expand! */
  const handleExcelPaste = (e, input) => {
    if (isReadOnly) return;
    const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
    if (!text) return;

    const rawLines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    // Drop only trailing empty newline from Excel copy
    while (rawLines.length > 1 && rawLines[rawLines.length - 1] === '') rawLines.pop();
    const matrix = rawLines.map(line => line.split('\t'));

    const ns = normSel();
    const lIdx = Number(input.getAttribute('data-lot-idx'));
    const startR = Number(input.getAttribute('data-ctn-idx'));
    const startC = Number(input.getAttribute('data-col'));
    const isMultiSelection = ns && ns.lotIdx === lIdx && (ns.maxR > ns.minR || ns.maxC > ns.minC);
    const isSingleCellClip = matrix.length === 1 && matrix[0].length === 1;

    // Normal single-cell paste into single focused input -> let browser handle natively
    if (isSingleCellClip && !isMultiSelection) return;

    e.preventDefault();
    const lot = getLot(lIdx);
    if (!lot) return;

    pushUndo();

    // Case 1: Single copied value pasted across a multi-cell selection -> fill entire selection!
    if (isSingleCellClip && isMultiSelection) {
      const val = matrix[0][0];
      let filled = 0;
      for (let r = ns.minR; r <= ns.maxR; r++) {
        for (let c = ns.minC; c <= ns.maxC; c++) {
          if (EXCEL_COLS[c].key === 'cartonNo') continue;
          setCellValue(lot, r, c, val);
          syncCellDom(lIdx, r, c);
          filled++;
        }
      }
      recomputePack(pack);
      markDirty();
      updateLiveTotalsDom(lIdx);
      renderSelectionVisuals();
      showToast(`Đã dán giá trị vào ${filled} ô đang chọn!`, 'success');
      return;
    }

    // Case 2: Multi-row / multi-column paste from Excel -> auto-expand carton rows if needed!
    const neededRows = startR + matrix.length;
    let addedRows = 0;
    if (neededRows > lot.cartons.length) {
      recomputePack(pack);
      let nextNo = pack.maxCartonNo || 0;
      const toCreate = Math.min(2000, neededRows - lot.cartons.length);
      for (let i = 0; i < toCreate; i++) {
        nextNo++;
        lot.cartons.push({
          cartonNo: nextNo,
          sortOrder: lot.cartons.length + 1,
          netWeight: 0,
          grossWeight: 0,
          colorBelt: lot.colorBelt || '',
          colorCone: lot.colorCone || '',
          weightPerCone: Number(lot.weightPerCone || 0)
        });
        addedRows++;
      }
    }

    let maxColWritten = startC;
    let pastedRows = 0;
    for (let rOff = 0; rOff < matrix.length; rOff++) {
      const targetR = startR + rOff;
      if (targetR >= lot.cartons.length) break;
      const rowCols = matrix[rOff];
      for (let cOff = 0; cOff < rowCols.length; cOff++) {
        const targetC = startC + cOff;
        if (targetC >= EXCEL_COLS.length) break;
        const rawCell = rowCols[cOff];
        // Skip blank cartonNo cell to keep auto-assigned cartonNo intact
        if (EXCEL_COLS[targetC].key === 'cartonNo' && !String(rawCell || '').trim()) continue;
        setCellValue(lot, targetR, targetC, rawCell);
        if (targetC > maxColWritten) maxColWritten = targetC;
      }
      pastedRows++;
    }

    recomputePack(pack);
    markDirty();

    if (addedRows > 0) {
      // New rows added -> full re-render so new DOM rows appear cleanly
      onFullRerender();
      showToast(`Đã dán ${pastedRows} dòng × ${maxColWritten - startC + 1} cột từ Excel (tự động bổ sung +${addedRows} thùng mới)!`, 'success');
    } else {
      for (let r = startR; r < startR + pastedRows; r++) {
        for (let c = startC; c <= maxColWritten; c++) {
          syncCellDom(lIdx, r, c);
        }
      }
      sel = { lotIdx: lIdx, r1: startR, c1: startC, r2: startR + pastedRows - 1, c2: maxColWritten };
      updateLiveTotalsDom(lIdx);
      renderSelectionVisuals();
      showToast(`Đã dán ${pastedRows} dòng × ${maxColWritten - startC + 1} cột từ Excel (Ctrl+Z hoàn tác)!`, 'success');
    }
  };

  /** Copy selected multi-cell range as Excel-ready TSV (Ctrl+C) */
  const onCopy = (e) => {
    const ns = normSel();
    if (!ns) return;
    if (ns.minR === ns.maxR && ns.minC === ns.maxC) return; // normal single input copy
    const active = document.activeElement;
    if (!active || !container.contains(active) || !active.classList.contains('js-ctn-in')) return;

    const lot = getLot(ns.lotIdx);
    if (!lot) return;
    const rows = [];
    for (let r = ns.minR; r <= ns.maxR; r++) {
      const cols = [];
      for (let c = ns.minC; c <= ns.maxC; c++) {
        cols.push(String(getCellValue(lot, r, c) ?? ''));
      }
      rows.push(cols.join('\t'));
    }
    e.preventDefault();
    e.clipboardData?.setData('text/plain', rows.join('\n'));
    showToast(`Đã sao chép ${ns.maxR - ns.minR + 1} dòng × ${ns.maxC - ns.minC + 1} cột (dán được sang Excel)`, 'info');
  };

  // ── Bind cell inputs & table events ───────────────────────────────────────
  container.querySelectorAll('.js-ctn-in').forEach(input => {
    // Bind dynamically using live attributes so in-place row deletion/re-indexing works seamlessly!
    const getPos = () => ({
      lIdx: Number(input.getAttribute('data-lot-idx')),
      cIdx: Number(input.getAttribute('data-ctn-idx')),
      colIdx: Number(input.getAttribute('data-col')),
      field: input.getAttribute('data-field')
    });

    input.addEventListener('dblclick', () => {
      const { lIdx, cIdx, colIdx } = getPos();
      editModeKey = makeCellKey(lIdx, cIdx, colIdx);
    });

    input.addEventListener('blur', () => {
      const { lIdx, cIdx, colIdx, field } = getPos();
      const k = makeCellKey(lIdx, cIdx, colIdx);
      if (editModeKey === k) editModeKey = null;
      if (undoCapturedCellKey === k) undoCapturedCellKey = null;
      // Normalize displayed numeric format gently on blur (e.g. "21,5" -> "21.5")
      const lot = getLot(lIdx);
      const ct = lot?.cartons?.[cIdx];
      if (!ct) return;
      if (field === 'netWeight' || field === 'grossWeight') {
        input.value = Number(ct[field]) ? String(ct[field]) : '';
      } else if (field === 'cartonNo') {
        input.value = String(ct.cartonNo || 1);
      } else if (field === 'weightPerCone') {
        input.value = String(ct.weightPerCone ?? 0);
      }
    });

    input.addEventListener('focus', () => {
      const { lIdx, cIdx, colIdx } = getPos();
      if (!isDraggingSelect && !isDraggingFill) {
        const ns = normSel();
        const insideCurrent = ns && ns.lotIdx === lIdx &&
          cIdx >= ns.minR && cIdx <= ns.maxR && colIdx >= ns.minC && colIdx <= ns.maxC;
        if (!insideCurrent) {
          sel = { lotIdx: lIdx, r1: cIdx, c1: colIdx, r2: cIdx, c2: colIdx };
          renderSelectionVisuals();
        }
      }
    });

    input.addEventListener('input', (e) => {
      const { lIdx, cIdx, colIdx, field } = getPos();
      const lot = getLot(lIdx);
      const ct = lot?.cartons?.[cIdx];
      if (!ct) return;

      // Capture Undo snapshot once before first character edit in this cell so Ctrl+Z / Ctrl+Y reverts single-cell edits too!
      const cellKey = makeCellKey(lIdx, cIdx, colIdx);
      if (undoCapturedCellKey !== cellKey) {
        pushUndo();
        undoCapturedCellKey = cellKey;
      }

      if (field === 'cartonNo') {
        const parsed = Math.max(1, Math.round(parseExcelNumber(e.target.value)));
        ct.cartonNo = parsed || 1;
        input.closest('tr')?.setAttribute('data-carton-no', String(ct.cartonNo));
      } else if (field === 'netWeight' || field === 'grossWeight' || field === 'weightPerCone') {
        const val = parseExcelNumber(e.target.value);
        ct[field] = val > 0 ? Math.round(val * 10000) / 10000 : 0;
        if (field === 'netWeight' || field === 'grossWeight') {
          input.classList.toggle('is-empty-weight', !ct[field]);
        }
      } else {
        ct[field] = e.target.value;
      }
      markDirty();
      updateLiveTotalsDom(lIdx);
      updateSelectionStatusBar();
    });

    input.addEventListener('paste', (e) => handleExcelPaste(e, input));

    input.addEventListener('keydown', (e) => {
      const { lIdx, cIdx, colIdx } = getPos();
      const lot = getLot(lIdx);
      if (!lot) return;
      const totalRows = lot.cartons.length;
      const ctrl = e.ctrlKey || e.metaKey;
      const inEditMode = editModeKey === makeCellKey(lIdx, cIdx, colIdx);

      // F2 -> Enter explicit Edit Mode (just like Excel F2!)
      if (e.key === 'F2') {
        e.preventDefault();
        editModeKey = makeCellKey(lIdx, cIdx, colIdx);
        const len = input.value.length;
        input.setSelectionRange?.(len, len);
        return;
      }

      // Escape -> Exit Edit Mode & collapse multi-selection to current cell
      if (e.key === 'Escape') {
        editModeKey = null;
        sel = { lotIdx: lIdx, r1: cIdx, c1: colIdx, r2: cIdx, c2: colIdx };
        input.select?.();
        renderSelectionVisuals();
        return;
      }

      // Ctrl + D -> Fill Down!
      if (ctrl && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        if (!sel || sel.lotIdx !== lIdx) {
          sel = { lotIdx: lIdx, r1: cIdx, c1: colIdx, r2: cIdx, c2: colIdx };
        }
        performFillDown();
        return;
      }

      // Ctrl + Z -> Undo!
      if (ctrl && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
        if (performUndo()) {
          e.preventDefault();
          return;
        }
      }

      // Ctrl + Y or Ctrl + Shift + Z -> Redo!
      if ((ctrl && (e.key === 'y' || e.key === 'Y')) || (ctrl && e.shiftKey && (e.key === 'z' || e.key === 'Z'))) {
        if (typeof performRedo === 'function' && performRedo()) {
          e.preventDefault();
          return;
        }
      }

      // Ctrl + A -> Select entire lot grid!
      if (ctrl && (e.key === 'a' || e.key === 'A')) {
        if (!inEditMode) {
          e.preventDefault();
          sel = { lotIdx: lIdx, r1: 0, c1: 1, r2: Math.max(0, totalRows - 1), c2: EXCEL_COLS.length - 1 };
          renderSelectionVisuals();
          return;
        }
      }

      // Delete / Backspace on multi-cell selection
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const ns = normSel();
        if (ns && ns.lotIdx === lIdx && (ns.maxR > ns.minR || ns.maxC > ns.minC)) {
          e.preventDefault();
          performBulkClear();
          return;
        }
      }

      // Ctrl + Shift + Arrow -> Jump-select straight to edge (e.g. Ctrl+Shift+↓ selects to very last carton!)
      if (ctrl && e.shiftKey && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        if (!sel || sel.lotIdx !== lIdx) sel = { lotIdx: lIdx, r1: cIdx, c1: colIdx, r2: cIdx, c2: colIdx };
        if (e.key === 'ArrowDown') sel.r2 = Math.max(0, totalRows - 1);
        else if (e.key === 'ArrowUp') sel.r2 = 0;
        else if (e.key === 'ArrowRight') sel.c2 = EXCEL_COLS.length - 1;
        else if (e.key === 'ArrowLeft') sel.c2 = 0;
        renderSelectionVisuals();
        const edgeEl = getCellInput(lIdx, sel.r2, sel.c2);
        edgeEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        return;
      }

      // Ctrl + Arrow (no Shift) -> Jump straight to first/last row or first/last column (just like Excel Ctrl+Arrow!)
      if (ctrl && !e.shiftKey && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        if (e.key === 'ArrowDown') moveFocusToCell(lIdx, Math.max(0, totalRows - 1), colIdx);
        else if (e.key === 'ArrowUp') moveFocusToCell(lIdx, 0, colIdx);
        else if (e.key === 'ArrowRight') moveFocusToCell(lIdx, cIdx, EXCEL_COLS.length - 1);
        else if (e.key === 'ArrowLeft') moveFocusToCell(lIdx, cIdx, 0);
        return;
      }

      // Shift + Arrow -> Extend selection by 1 cell
      if (!ctrl && e.shiftKey && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        if (inEditMode && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
        e.preventDefault();
        if (!sel || sel.lotIdx !== lIdx) sel = { lotIdx: lIdx, r1: cIdx, c1: colIdx, r2: cIdx, c2: colIdx };
        if (e.key === 'ArrowDown') sel.r2 = Math.min(totalRows - 1, sel.r2 + 1);
        else if (e.key === 'ArrowUp') sel.r2 = Math.max(0, sel.r2 - 1);
        else if (e.key === 'ArrowRight') sel.c2 = Math.min(EXCEL_COLS.length - 1, sel.c2 + 1);
        else if (e.key === 'ArrowLeft') sel.c2 = Math.max(0, sel.c2 - 1);
        renderSelectionVisuals();
        getCellInput(lIdx, sel.r2, sel.c2)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        return;
      }

      // Plain ArrowLeft / ArrowRight -> Move left/right between columns JUST LIKE EXCEL!
      if (!ctrl && !e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        // In explicit Edit Mode (F2 / double-click), let user move caret inside text until hitting boundary
        if (inEditMode) {
          const valLen = input.value.length;
          const sStart = input.selectionStart ?? 0;
          const sEnd = input.selectionEnd ?? valLen;
          if (e.key === 'ArrowRight' && sEnd < valLen) return;
          if (e.key === 'ArrowLeft' && sStart > 0) return;
        }
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextC = colIdx + delta;
        if (nextC >= 0 && nextC < EXCEL_COLS.length) {
          e.preventDefault();
          moveFocusToCell(lIdx, cIdx, nextC);
        }
        return;
      }

      // Enter / Shift+Enter / ArrowUp / ArrowDown -> Move row up/down
      if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const delta = (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey)) ? -1 : 1;
        const nextR = cIdx + delta;
        if (nextR >= 0 && nextR < totalRows) {
          e.preventDefault();
          moveFocusToCell(lIdx, nextR, colIdx);
        }
        return;
      }

      // Tab / Shift+Tab -> Move column cleanly across row (wrapping smoothly)
      if (e.key === 'Tab') {
        const delta = e.shiftKey ? -1 : 1;
        let nextC = colIdx + delta;
        let nextR = cIdx;
        if (nextC >= EXCEL_COLS.length) { nextC = 0; nextR++; }
        if (nextC < 0) { nextC = EXCEL_COLS.length - 1; nextR--; }
        if (nextR >= 0 && nextR < totalRows) {
          e.preventDefault();
          moveFocusToCell(lIdx, nextR, nextC);
        }
      }
    });
  });

  // ── Mouse drag-selection & Shift+Click on table cells (reads live data-row/col for in-place deletion!) ──
  container.querySelectorAll('td.expk-cell-td').forEach(td => {
    const getTdPos = () => ({
      lIdx: Number(td.getAttribute('data-lot-idx')),
      r: Number(td.getAttribute('data-row')),
      c: Number(td.getAttribute('data-col'))
    });

    td.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target.classList.contains('expk-fill-handle')) return;
      const { lIdx, r, c } = getTdPos();

      if (e.shiftKey && sel && sel.lotIdx === lIdx) {
        e.preventDefault();
        editModeKey = null;
        sel.r2 = r;
        sel.c2 = c;
        renderSelectionVisuals();
        return;
      }

      if (editModeKey !== makeCellKey(lIdx, r, c)) editModeKey = null;
      isDraggingSelect = true;
      dragStartCell = { lotIdx: lIdx, r, c };
      sel = { lotIdx: lIdx, r1: r, c1: c, r2: r, c2: c };
      renderSelectionVisuals();
    });

    td.addEventListener('mouseenter', () => {
      const { lIdx, r, c } = getTdPos();
      if (isDraggingSelect && dragStartCell && dragStartCell.lotIdx === lIdx) {
        if (r !== sel.r2 || c !== sel.c2) {
          window.getSelection?.()?.removeAllRanges?.();
          editModeKey = null;
          sel.r2 = r;
          sel.c2 = c;
          renderSelectionVisuals();
        }
      } else if (isDraggingFill && fillSource && fillSource.lotIdx === lIdx) {
        fillTargetRow = r;
        container.querySelectorAll('td.expk-cell-td.is-fill-preview').forEach(el => el.classList.remove('is-fill-preview'));
        if (r > fillSource.maxR) {
          for (let pr = fillSource.maxR + 1; pr <= r; pr++) {
            for (let pc = fillSource.minC; pc <= fillSource.maxC; pc++) {
              getCellTd(lIdx, pr, pc)?.classList.add('is-fill-preview');
            }
          }
        } else if (r < fillSource.minR) {
          for (let pr = r; pr < fillSource.minR; pr++) {
            for (let pc = fillSource.minC; pc <= fillSource.maxC; pc++) {
              getCellTd(lIdx, pr, pc)?.classList.add('is-fill-preview');
            }
          }
        }
      }
    });
  });

  // Auto-scroll container gently while dragging Fill-Handle near top/bottom edge
  const onDocMouseMove = (e) => {
    if (!isDraggingFill || !fillSource) return;
    const lotSection = container.querySelector(`.expk-lot-block[data-lot-idx="${fillSource.lotIdx}"] .expk-grid-scroll, .expk-lot-card[data-lot-idx="${fillSource.lotIdx}"] .expk-grid-scroll`);
    if (!lotSection) return;
    const rect = lotSection.getBoundingClientRect();
    if (e.clientY > rect.bottom - 28) lotSection.scrollTop += 16;
    else if (e.clientY < rect.top + 38) lotSection.scrollTop -= 16;
  };

  const onDocMouseUp = () => {
    if (isDraggingSelect) {
      isDraggingSelect = false;
      dragStartCell = null;
    }
    if (isDraggingFill && fillSource) {
      const src = fillSource;
      const target = fillTargetRow;
      isDraggingFill = false;
      fillSource = null;
      fillTargetRow = null;
      document.body.style.cursor = '';
      container.querySelectorAll('td.expk-cell-td.is-fill-preview').forEach(el => el.classList.remove('is-fill-preview'));
      if (target !== null && target !== undefined) {
        applyFillRange(src.lotIdx, src.minR, src.maxR, src.minC, src.maxC, target);
      }
    }
  };

  // Global keyboard fallback when a range was dragged with mouse (even if focus left input)
  const onDocKeyDown = (e) => {
    if (!sel) return;
    // If an input inside the grid already handled it, don't double-fire
    const active = document.activeElement;
    if (active && active.classList?.contains('js-ctn-in')) return;
    // Ignore if user is typing in another input/textarea/modal
    if (active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) return;

    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && (e.key === 'd' || e.key === 'D')) {
      e.preventDefault();
      performFillDown();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      const ns = normSel();
      if (ns && (ns.maxR > ns.minR || ns.maxC > ns.minC)) {
        e.preventDefault();
        performBulkClear();
      }
    }
  };

  document.addEventListener('mousemove', onDocMouseMove);
  document.addEventListener('mouseup', onDocMouseUp);
  document.addEventListener('keydown', onDocKeyDown);
  document.addEventListener('copy', onCopy);

  updateSelectionStatusBar();

  return () => {
    document.removeEventListener('mousemove', onDocMouseMove);
    document.removeEventListener('mouseup', onDocMouseUp);
    document.removeEventListener('keydown', onDocKeyDown);
    document.removeEventListener('copy', onCopy);
    document.body.style.cursor = '';
  };
}

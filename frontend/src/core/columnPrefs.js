/**
 * Shared Column Visibility & Drag-and-Drop Reorder Preferences.
 * Backward-compatible with legacy `{ [key]: boolean }` localStorage maps,
 * and persists `{ visible: { [key]: boolean }, order: string[] }` going forward.
 */

function escAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const GRIP_SVG = `<svg class="uwx-col-grip" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/></svg>`;

export function loadColumnPrefs(storageKey, defaults, minVisibleCols = 4) {
  const cloneDefaults = () => defaults.map(c => ({ ...c }));
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return cloneDefaults();
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return cloneDefaults();

    const visMap = (saved.visible && typeof saved.visible === 'object') ? saved.visible : saved;
    const savedOrder = Array.isArray(saved.order) ? saved.order : null;

    const byKey = new Map(defaults.map(c => [c.key, {
      ...c,
      visible: typeof visMap[c.key] === 'boolean' ? visMap[c.key] : c.visible
    }]));

    const ordered = [];
    if (savedOrder) {
      for (const key of savedOrder) {
        if (byKey.has(key)) {
          ordered.push(byKey.get(key));
          byKey.delete(key);
        }
      }
    }
    for (const col of byKey.values()) {
      ordered.push(col);
    }

    if (ordered.filter(c => c.visible).length < minVisibleCols) {
      return cloneDefaults();
    }
    return ordered;
  } catch {
    return cloneDefaults();
  }
}

export function saveColumnPrefs(storageKey, cols) {
  try {
    const visible = {};
    const order = [];
    cols.forEach(c => {
      visible[c.key] = Boolean(c.visible);
      order.push(c.key);
    });
    localStorage.setItem(storageKey, JSON.stringify({ visible, order }));
  } catch {}
}

/**
 * Renders draggable column options inside `colListEl` and binds HTML5 drag-and-drop
 * reordering once per container element.
 *
 * @param {HTMLElement} colListEl
 * @param {Array<{key:string, label:string, visible:boolean}>} cols
 * @param {(fromKey:string, toKey:string, insertAfter:boolean) => void} onReorder
 */
export function renderDraggableColumnList(colListEl, cols, onReorder) {
  if (!colListEl) return;

  colListEl.innerHTML = cols.map(c => `
    <label class="uwx-col-option uwx-col-draggable" draggable="true" data-col-key="${escAttr(c.key)}" title="Giữ chuột và kéo thả để đổi vị trí cột">
      ${GRIP_SVG}
      <input type="checkbox" value="${escAttr(c.key)}" ${c.visible ? 'checked' : ''}>
      <span class="uwx-col-label">${escAttr(c.label)}</span>
    </label>
  `).join('');

  colListEl._xnkOnReorder = onReorder;

  if (colListEl.dataset.xnkDragBound === '1') return;
  colListEl.dataset.xnkDragBound = '1';

  let draggedKey = null;
  let lastTarget = null;
  let lastInsertAfter = false;

  const clearIndicators = () => {
    colListEl.querySelectorAll('.is-drop-before, .is-drop-after, .is-dragging').forEach(el => {
      el.classList.remove('is-drop-before', 'is-drop-after', 'is-dragging');
    });
  };

  colListEl.addEventListener('dragstart', (e) => {
    const row = e.target.closest('.uwx-col-draggable');
    if (!row) return;
    // Do not hijack drag if user is clicking directly on checkbox
    if (e.target.tagName === 'INPUT') {
      e.preventDefault();
      return;
    }
    draggedKey = row.getAttribute('data-col-key');
    if (!draggedKey) return;
    row.classList.add('is-dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggedKey);
    }
  });

  colListEl.addEventListener('dragover', (e) => {
    if (!draggedKey) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';

    const row = e.target.closest('.uwx-col-draggable');
    if (!row || row.getAttribute('data-col-key') === draggedKey) return;

    const rect = row.getBoundingClientRect();
    const insertAfter = (e.clientY - rect.top) > rect.height / 2;

    if (lastTarget && lastTarget !== row) {
      lastTarget.classList.remove('is-drop-before', 'is-drop-after');
    }
    row.classList.toggle('is-drop-before', !insertAfter);
    row.classList.toggle('is-drop-after', insertAfter);
    lastTarget = row;
    lastInsertAfter = insertAfter;
  });

  colListEl.addEventListener('dragleave', (e) => {
    const row = e.target.closest('.uwx-col-draggable');
    if (row && !row.contains(e.relatedTarget)) {
      row.classList.remove('is-drop-before', 'is-drop-after');
    }
  });

  colListEl.addEventListener('drop', (e) => {
    if (!draggedKey) return;
    e.preventDefault();
    const row = e.target.closest('.uwx-col-draggable') || lastTarget;
    const toKey = row?.getAttribute('data-col-key');
    const fromKey = draggedKey;
    const insertAfter = row === lastTarget ? lastInsertAfter : false;

    draggedKey = null;
    lastTarget = null;
    clearIndicators();

    if (fromKey && toKey && fromKey !== toKey && typeof colListEl._xnkOnReorder === 'function') {
      colListEl._xnkOnReorder(fromKey, toKey, insertAfter);
    }
  });

  colListEl.addEventListener('dragend', () => {
    draggedKey = null;
    lastTarget = null;
    clearIndicators();
  });
}

/**
 * Reorders `cols` in place by moving `fromKey` before or after `toKey`.
 * Returns true if the order changed.
 */
export function reorderColumnsInPlace(cols, fromKey, toKey, insertAfter) {
  const fromIdx = cols.findIndex(c => c.key === fromKey);
  if (fromIdx < 0) return false;
  const [moved] = cols.splice(fromIdx, 1);
  let toIdx = cols.findIndex(c => c.key === toKey);
  if (toIdx < 0) {
    cols.splice(fromIdx, 0, moved);
    return false;
  }
  if (insertAfter) toIdx += 1;
  cols.splice(toIdx, 0, moved);
  return true;
}

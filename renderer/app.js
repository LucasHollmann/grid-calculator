(function () {
  'use strict';

  const grid = new GC.Grid();

  // Cell geometry must match the CSS (styles.css: .cell, .grid-header-cell,
  // .grid-row-header, .grid-wrap gap, .grid-scroll padding).
  const CELL_W = 84;
  const CELL_H = 56;
  const GAP = 4;
  const HEADER_W = 26;
  const HEADER_H = 26;
  const SCROLL_PADDING = 20; // 10px each side

  let visibleRows = 3;
  let visibleCols = 3;
  let selectedId = null;

  const el = {
    gridPanel: document.querySelector('.grid-panel'),
    gridScroll: document.getElementById('gridScroll'),
    gridWrap: document.getElementById('gridWrap'),
    calcPanel: document.querySelector('.calc-panel'),
    selectedId: document.getElementById('selectedId'),
    selectedType: document.getElementById('selectedType'),
    resolvedDisplay: document.getElementById('resolvedDisplay'),
    errorDisplay: document.getElementById('errorDisplay'),
    formulaInput: document.getElementById('formulaInput'),
    presetSelect: document.getElementById('presetSelect'),
    presetInsertBtn: document.getElementById('presetInsertBtn'),
    advancedToggle: document.getElementById('advancedToggle'),
    advancedPanel: document.getElementById('advancedPanel'),
  };

  const TYPE_LABEL = {
    empty: 'vazia',
    number: 'número',
    date: 'data',
    error: 'erro',
  };

  // -----------------------------------------------------------------
  // Grid rendering
  // -----------------------------------------------------------------
  function renderGrid() {
    const wrap = el.gridWrap;
    wrap.innerHTML = '';
    wrap.style.gridTemplateColumns = `${HEADER_W}px repeat(${visibleCols}, ${CELL_W}px)`;
    wrap.style.gridTemplateRows = `${HEADER_H}px repeat(${visibleRows}, ${CELL_H}px)`;

    const corner = document.createElement('div');
    wrap.appendChild(corner);

    for (let c = 0; c < visibleCols; c++) {
      const h = document.createElement('div');
      h.className = 'grid-header-cell';
      h.textContent = GC.colIndexToLetter(c);
      wrap.appendChild(h);
    }

    for (let r = 0; r < visibleRows; r++) {
      const rh = document.createElement('div');
      rh.className = 'grid-row-header';
      rh.textContent = String(r + 1);
      wrap.appendChild(rh);

      for (let c = 0; c < visibleCols; c++) {
        const id = GC.cellId(c, r);
        wrap.appendChild(renderCell(id));
      }
    }
  }

  function renderCell(id) {
    const cell = grid.get(id);
    const div = document.createElement('div');
    div.className = `cell type-${cell.type}${id === selectedId ? ' selected' : ''}`;
    div.dataset.id = id;
    if (cell.formula) div.title = cell.formula;

    const idSpan = document.createElement('span');
    idSpan.className = 'cell-id';
    idSpan.textContent = id;

    const valueSpan = document.createElement('span');
    valueSpan.className = 'cell-value';
    valueSpan.textContent = grid.displayValue(id);

    div.appendChild(idSpan);
    div.appendChild(valueSpan);

    div.addEventListener('click', (e) => onCellClick(id, e));
    return div;
  }

  function refreshCellDom(id) {
    const existing = el.gridWrap.querySelector(`.cell[data-id="${id}"]`);
    if (!existing) return;
    const fresh = renderCell(id);
    existing.replaceWith(fresh);
  }

  function refreshAllVisibleCells() {
    for (let r = 0; r < visibleRows; r++) {
      for (let c = 0; c < visibleCols; c++) {
        refreshCellDom(GC.cellId(c, r));
      }
    }
  }

  // -----------------------------------------------------------------
  // Selection / editing
  // -----------------------------------------------------------------
  function onCellClick(id, event) {
    const ctrl = event.ctrlKey || event.metaKey;
    if (ctrl) {
      if (!selectedId) {
        selectCell(id);
        return;
      }
      if (id === selectedId) {
        flashError('Uma célula não pode referenciar a si mesma');
        return;
      }
      insertAtCursor(id, 0);
      return;
    }
    selectCell(id);
  }

  function selectCell(id) {
    if (selectedId === id) return;
    commitSelected();
    selectedId = id;
    el.formulaInput.disabled = false;
    el.formulaInput.value = grid.get(id).formula;
    updatePanel();
    renderGrid();
    el.formulaInput.focus();
  }

  function commitSelected() {
    if (!selectedId) return true;
    const text = el.formulaInput.value;
    const cell = grid.get(selectedId);
    if (text === cell.formula) return true;
    const res = grid.setFormula(selectedId, text);
    if (!res.ok) {
      flashError(res.message);
      el.formulaInput.value = cell.formula;
      return false;
    }
    refreshAllVisibleCells();
    updatePanel();
    return true;
  }

  function flashError(message) {
    el.errorDisplay.textContent = message;
    window.clearTimeout(flashError._t);
    flashError._t = window.setTimeout(() => {
      if (el.errorDisplay.textContent === message) el.errorDisplay.textContent = '';
    }, 3500);
  }

  function updatePanel() {
    if (!selectedId) {
      el.selectedId.textContent = '—';
      el.selectedType.textContent = '';
      el.resolvedDisplay.textContent = 'Selecione uma célula';
      el.errorDisplay.textContent = '';
      el.formulaInput.value = '';
      el.formulaInput.disabled = true;
      return;
    }
    const cell = grid.get(selectedId);
    el.selectedId.textContent = selectedId;
    el.selectedType.textContent = TYPE_LABEL[cell.type] || '';

    if (cell.formula === '') {
      el.resolvedDisplay.textContent = '(vazia)';
      el.errorDisplay.textContent = '';
      return;
    }

    if (cell.type === 'error') {
      el.resolvedDisplay.textContent = grid.rawDisplay(selectedId);
      el.errorDisplay.textContent = cell.error || 'Erro na fórmula';
      return;
    }

    const resolved = grid.resolvedDisplay(selectedId);
    const result = grid.displayValue(selectedId);
    el.resolvedDisplay.textContent = `${resolved} = ${result}`;
    el.errorDisplay.textContent = '';
  }

  // -----------------------------------------------------------------
  // Formula input helpers
  // -----------------------------------------------------------------
  function insertAtCursor(text, cursorOffsetFromEnd) {
    const input = el.formulaInput;
    if (input.disabled) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const before = input.value.slice(0, start);
    const after = input.value.slice(end);
    input.value = before + text + after;
    const pos = start + text.length + (cursorOffsetFromEnd || 0);
    input.focus();
    input.setSelectionRange(pos, pos);
  }

  function backspaceAtCursor() {
    const input = el.formulaInput;
    if (input.disabled) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    if (start === end) {
      if (start === 0) return;
      input.value = input.value.slice(0, start - 1) + input.value.slice(end);
      input.focus();
      input.setSelectionRange(start - 1, start - 1);
    } else {
      input.value = input.value.slice(0, start) + input.value.slice(end);
      input.focus();
      input.setSelectionRange(start, start);
    }
  }

  function clearFormula() {
    if (el.formulaInput.disabled) return;
    el.formulaInput.value = '';
    el.formulaInput.focus();
  }

  // -----------------------------------------------------------------
  // Grid auto-fit: show as many cells as fit the available space
  // (bounded by the 20x20 grid), recomputed whenever the grid panel's
  // size changes (window resize, advanced panel opening/closing, ...).
  // -----------------------------------------------------------------
  function setGridSize(rows, cols) {
    const newRows = Math.max(1, Math.min(GC.ROWS, rows));
    const newCols = Math.max(1, Math.min(GC.COLS, cols));
    if (newRows === visibleRows && newCols === visibleCols) return;
    visibleRows = newRows;
    visibleCols = newCols;
    renderGrid();
  }

  function fitGridToContainer() {
    const availWidth = el.gridScroll.clientWidth - SCROLL_PADDING;
    const availHeight = el.gridScroll.clientHeight - SCROLL_PADDING;
    const cols = Math.floor((availWidth - HEADER_W) / (CELL_W + GAP));
    const rows = Math.floor((availHeight - HEADER_H) / (CELL_H + GAP));
    setGridSize(rows, cols);
  }

  const resizeObserver = new ResizeObserver(() => fitGridToContainer());
  resizeObserver.observe(el.gridScroll);

  // -----------------------------------------------------------------
  // Startup sizing: measure the smallest size that still fits a 1x1 grid
  // plus the calculator panel (at its natural, unclipped content height),
  // and ask the main process to size the window to exactly that. Measured
  // live from the DOM (not hardcoded) so it stays correct if the CSS changes.
  // -----------------------------------------------------------------

  // The grid-panel's minimum size (for a forced 1x1 grid), measured from the
  // live DOM rather than hardcoded. Shared by the startup sizing below and
  // by growWindowForContent, which needs it to know how much width the grid
  // needs at minimum alongside the calculator/advanced panels.
  function measureGridPanelMinSize() {
    const savedRows = visibleRows;
    const savedCols = visibleCols;
    visibleRows = 1;
    visibleCols = 1;
    renderGrid();

    const wrapRect = el.gridWrap.getBoundingClientRect();
    const scrollStyle = getComputedStyle(el.gridScroll);
    const panelStyle = getComputedStyle(el.gridPanel);

    const width = wrapRect.width
      + parseFloat(scrollStyle.paddingLeft) + parseFloat(scrollStyle.paddingRight)
      + parseFloat(scrollStyle.borderLeftWidth) + parseFloat(scrollStyle.borderRightWidth)
      + parseFloat(panelStyle.paddingLeft) + parseFloat(panelStyle.paddingRight);
    const height = wrapRect.height
      + parseFloat(scrollStyle.paddingTop) + parseFloat(scrollStyle.paddingBottom)
      + parseFloat(scrollStyle.borderTopWidth) + parseFloat(scrollStyle.borderBottomWidth)
      + parseFloat(panelStyle.paddingTop) + parseFloat(panelStyle.paddingBottom);

    visibleRows = savedRows;
    visibleCols = savedCols;
    // Restore the DOM to match: renderGrid() while rows/cols were forced to
    // 1x1 left the grid showing a single cell, and setGridSize()'s no-op
    // check (skips re-rendering when rows/cols equal what's already set)
    // would otherwise leave it stuck that way, since these vars are back to
    // their pre-measurement values but the DOM isn't.
    renderGrid();

    return { width, height };
  }

  function measureMinWindowSize() {
    const gridMin = measureGridPanelMinSize();
    const calcWidth = el.calcPanel.getBoundingClientRect().width;
    const calcHeight = el.calcPanel.scrollHeight;

    return {
      width: Math.ceil(gridMin.width + calcWidth),
      height: Math.ceil(Math.max(gridMin.height, calcHeight)),
    };
  }

  if (window.electronAPI) {
    const minSize = measureMinWindowSize();
    window.electronAPI.setMinSize(minSize.width, minSize.height);
  }

  // -----------------------------------------------------------------
  // Advanced panel (presets, date functions, trig/log functions)
  // -----------------------------------------------------------------

  // If opening the advanced panel means its content (or the calculator
  // panel's) no longer fits without scrolling, grow the window just enough
  // to show it fully instead of leaving it to scroll. scrollHeight reports
  // the full content height even while clipped, so this works whether or
  // not a scrollbar is currently showing.
  function growWindowForContent() {
    if (!window.electronAPI || !window.electronAPI.growIfNeeded) return;
    const isOpen = el.advancedPanel.classList.contains('open');

    // Height: whichever of the calc/advanced panels needs the most.
    const calcNeededHeight = el.calcPanel.scrollHeight;
    const advNeededHeight = isOpen ? el.advancedPanel.scrollHeight : 0;
    const neededHeight = Math.ceil(Math.max(calcNeededHeight, advNeededHeight));

    // Width: calc-panel and advanced-panel both have flex-shrink: 0, so if
    // their combined width (plus the grid's own minimum) exceeds the
    // window, the whole page overflows horizontally instead of the grid
    // simply shrinking — that's the "scrolling" this guards against.
    const gridMinWidth = measureGridPanelMinSize().width;
    // Re-fit in case the window has room for more rows/cols than before.
    fitGridToContainer();

    const calcNeededWidth = el.calcPanel.getBoundingClientRect().width;
    const advNeededWidth = isOpen ? el.advancedPanel.getBoundingClientRect().width : 0;
    const neededWidth = Math.ceil(gridMinWidth + calcNeededWidth + advNeededWidth);

    window.electronAPI.growIfNeeded(neededWidth, neededHeight);
  }

  el.advancedToggle.addEventListener('click', () => {
    const opening = !el.advancedPanel.classList.contains('open');
    el.advancedPanel.classList.toggle('open');
    if (opening) {
      // Wait for the width transition to finish: mid-transition the panel
      // is narrower than its final 260px, which can reflow its contents
      // (e.g. the function grid) taller than they'll end up being.
      const onTransitionEnd = (e) => {
        if (e.target !== el.advancedPanel || e.propertyName !== 'width') return;
        el.advancedPanel.removeEventListener('transitionend', onTransitionEnd);
        growWindowForContent();
      };
      el.advancedPanel.addEventListener('transitionend', onTransitionEnd);
    }
  });

  document.querySelectorAll('[data-action]').forEach((btnEl) => {
    const action = btnEl.dataset.action;
    switch (action) {
      case 'backspace': btnEl.addEventListener('click', backspaceAtCursor); break;
      case 'clear': btnEl.addEventListener('click', clearFormula); break;
      case 'commit': btnEl.addEventListener('click', commitSelected); break;
      default: break;
    }
  });

  document.querySelectorAll('.key[data-insert]').forEach((btnEl) => {
    btnEl.addEventListener('click', () => {
      const base = btnEl.dataset.insert;
      if (btnEl.hasAttribute('data-paren')) {
        insertAtCursor(`${base})`, -1);
      } else if (btnEl.dataset.cursorOffset !== undefined) {
        insertAtCursor(base, parseInt(btnEl.dataset.cursorOffset, 10));
      } else {
        insertAtCursor(base, 0);
      }
    });
  });

  el.formulaInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      commitSelected();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (selectedId) el.formulaInput.value = grid.get(selectedId).formula;
    }
  });

  // Presets only apply the formula when the user explicitly confirms with
  // the "Inserir preset" button — reacting directly to the <select>'s
  // `change` event would also fire while navigating options with arrow
  // keys (no popup open), inserting formulas the user never settled on.
  el.presetInsertBtn.addEventListener('click', () => {
    const value = el.presetSelect.value;
    if (!value) return;
    if (!selectedId) {
      flashError('Selecione uma célula antes de inserir um preset');
      return;
    }
    el.formulaInput.value = value;
    el.formulaInput.focus();
    el.formulaInput.setSelectionRange(value.length, value.length);
    el.presetSelect.value = '';
  });

  // -----------------------------------------------------------------
  // Init
  // -----------------------------------------------------------------
  el.formulaInput.disabled = true;
  renderGrid();
  fitGridToContainer();
  selectCell('A1');
})();

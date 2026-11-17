const editor = document.querySelector('#panelLayoutEditor');
const editorToggle = document.querySelector('#panelLayoutToggle');
const editorClose = document.querySelector('#panelLayoutClose');
const formatButtons = Array.from(document.querySelectorAll('[data-panel-format]'));
const widthInput = document.querySelector('#panelWidthInput');
const widthValue = document.querySelector('#panelWidthValue');
const componentList = document.querySelector('#panelComponentList');
const boardViewport = document.querySelector('#panelBoardViewport');
const boardZoomWrap = document.querySelector('#panelBoardZoom');
const board = document.querySelector('#panelBoard');
const formatLabel = document.querySelector('#panelCanvasFormat');
const sizeLabel = document.querySelector('#panelCanvasSize');
const canvasHint = document.querySelector('#panelCanvasHint');
const inspectorEmpty = document.querySelector('#panelInspectorEmpty');
const inspectorContent = document.querySelector('#panelInspectorContent');
const inspectorPreview = document.querySelector('#panelInspectorPreview');
const inspectorName = document.querySelector('#panelInspectorName');
const inspectorDimensions = document.querySelector('#panelInspectorDimensions');
const inspectorX = document.querySelector('#panelInspectorX');
const inspectorY = document.querySelector('#panelInspectorY');
const selectionIndex = document.querySelector('#panelSelectionIndex');
const deletePartButton = document.querySelector('#panelDeletePartButton');
const clearButton = document.querySelector('#panelClearButton');
const undoButton = document.querySelector('#panelUndoButton');
const exportButton = document.querySelector('#panelExportButton');
const boundsToggle = document.querySelector('#panelBoundsToggle');
const themeSelect = document.querySelector('#panelThemeSelect');
const zoomInput = document.querySelector('#panelZoomInput');
const zoomValue = document.querySelector('#panelZoomValue');
const zoomOutButton = document.querySelector('#panelZoomOut');
const zoomInButton = document.querySelector('#panelZoomIn');
const customSizeFields = document.querySelector('#panelCustomSize');
const partWidthInput = document.querySelector('#panelPartWidthInput');
const partHeightInput = document.querySelector('#panelPartHeightInput');
const partThemeSelect = document.querySelector('#panelPartThemeSelect');

const HP_MM = 5.08;
let mmPx = 4;
let hpPx = HP_MM * mmPx;
const PANEL_MARGIN_MM = 4;
const STORAGE_KEY = 'goho.panelLayout.prototype.v1';
const UI_STORAGE_KEY = 'goho.panelLayout.ui.v1';
const formats = {
  '3u': { name: '3U FACEPLATE', heightMm: 128.5 },
  '1u': { name: '1U FACEPLATE', heightMm: 39.65 },
};
const components = [
  { id: 'input', label: 'INPUT JACK', widthHp: 2, heightMm: 18, kind: 'jack' },
  { id: 'output', label: 'OUTPUT JACK', widthHp: 2, heightMm: 18, kind: 'jack' },
  { id: 'small-knob', label: 'SMALL KNOB', widthHp: 5, heightMm: 17, kind: 'knob-small' },
  { id: 'large-knob', label: 'LARGE KNOB', widthHp: 8, heightMm: 27, kind: 'knob-large' },
  { id: 'slider', label: 'FADER', widthHp: 5, heightMm: 34, kind: 'slider' },
  { id: 'button', label: 'PUSH BUTTON', widthHp: 4, heightMm: 17, kind: 'button' },
  { id: 'switch', label: 'TOGGLE', widthHp: 3, heightMm: 18, kind: 'switch' },
  { id: 'led', label: 'LED', widthHp: 2, heightMm: 9, kind: 'led' },
  { id: 'display', label: 'DISPLAY', widthHp: 10, heightMm: 23, kind: 'display' },
];

let currentFormat = '3u';
let panelWidthHp = 42;
let parts = [];
let selectedPartId = '';
let nextPartId = 1;
let undoStack = [];
let isOpen = false;
let suppressPaletteClick = false;
let currentTheme = 'black-gold';
let boundsVisible = false;
let zoom = 1;
let suppressToggleClick = false;

function svgShapes(kind, label = '') {
  if (kind === 'jack') return '<circle data-shape="metal" cx="50" cy="48" r="41"/><circle data-shape="dark" cx="50" cy="48" r="31"/><circle data-shape="hole" cx="50" cy="48" r="22"/><circle data-shape="dark" cx="50" cy="48" r="11"/><path data-shape="mark" d="M50 8v8"/>';
  if (kind === 'knob-small') return '<circle data-shape="dark" cx="50" cy="52" r="39"/><circle data-shape="metal" cx="50" cy="52" r="31"/><circle data-shape="dark" cx="50" cy="52" r="22"/><path data-shape="mark" d="M50 15v17" stroke-width="5"/>';
  if (kind === 'knob-large') return '<circle data-shape="dark" cx="50" cy="53" r="47"/><circle data-shape="metal" cx="50" cy="53" r="40"/><circle data-shape="dark" cx="50" cy="53" r="31"/><circle data-shape="metal" cx="50" cy="53" r="22"/><path data-shape="mark" d="M50 14v19" stroke-width="5"/><circle data-shape="accent" cx="50" cy="53" r="3"/>';
  if (kind === 'slider') return '<rect data-shape="dark" x="39" y="5" width="22" height="90" rx="11"/><path data-shape="mark" d="M50 13v74" stroke-width="3"/><rect data-shape="metal" x="27" y="48" width="46" height="19" rx="5"/><path data-shape="mark" d="M35 56h30" stroke-width="2"/>';
  if (kind === 'button') return '<circle data-shape="dark" cx="50" cy="52" r="42"/><circle data-shape="metal" cx="50" cy="50" r="30"/><circle data-shape="accent" cx="50" cy="48" r="20"/><path data-shape="mark" d="M50 32v14" stroke-width="3"/>';
  if (kind === 'switch') return '<circle data-shape="dark" cx="50" cy="78" r="15"/><circle data-shape="dark" cx="50" cy="22" r="15"/><path data-shape="metal" d="M42 76 54 30l8 3-12 46z"/><circle data-shape="accent" cx="50" cy="26" r="5"/>';
  if (kind === 'led') return '<circle data-shape="dark" cx="50" cy="55" r="35"/><circle data-shape="accent" cx="50" cy="55" r="23"/><circle cx="43" cy="47" r="7" fill="rgba(231,255,247,.68)" stroke="none"/><path data-shape="mark" d="M25 17 16 8m43 9 9-9"/>';
  if (kind === 'display') return `<rect data-shape="dark" x="3" y="15" width="94" height="70" rx="8"/><rect data-shape="metal" x="9" y="21" width="82" height="58" rx="4"/><path data-shape="accent" d="M16 62c10-27 17 13 27-10s16-9 25-1 10-5 16-18" fill="none" stroke-width="3"/><text x="50" y="36" text-anchor="middle" fill="#d7fff4" font-size="10" font-family="monospace">${label || 'GOHO'}</text>`;
  return '';
}

function makeSvg(kind, className = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  svg.innerHTML = svgShapes(kind);
  return svg;
}

function componentFor(id) {
  return components.find((part) => part.id === id);
}

function currentHeightMm() {
  return formats[currentFormat].heightMm;
}

function usableHeightMm(part) {
  return Math.min(part.heightMm, currentHeightMm() - PANEL_MARGIN_MM * 2);
}

function makePalette() {
  componentList.replaceChildren();
  for (const component of components) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'panel-component';
    button.draggable = true;
    button.dataset.partType = component.id;
    button.setAttribute('aria-label', `${component.label}, ${component.widthHp} HP`);
    const glyph = document.createElement('span');
    glyph.className = 'panel-component-glyph';
    glyph.append(makeSvg(component.kind));
    const label = document.createElement('span');
    label.textContent = component.label;
    button.append(glyph, label);
    button.addEventListener('click', () => {
      if (suppressPaletteClick) {
        suppressPaletteClick = false;
        return;
      }
      addPartAtFirstOpen(component.id);
    });
    button.addEventListener('dragstart', (event) => {
      event.dataTransfer.setData('text/plain', component.id);
      event.dataTransfer.effectAllowed = 'copy';
      editor.classList.add('is-dragging-part');
    });
    button.addEventListener('dragend', () => editor.classList.remove('is-dragging-part'));
    componentList.append(button);
  }
}

function setCanvasHint(message) {
  canvasHint.textContent = message;
}

function saveUiPreferences() {
  try {
    localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({ theme: currentTheme, boundsVisible, zoom }));
  } catch { /* UI preferences are optional */ }
}

function loadUiPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(UI_STORAGE_KEY) || '{}');
    if (['black-gold', 'mutable', 'maximal', 'neon', 'cartoon', 'pastel'].includes(saved.theme)) currentTheme = saved.theme;
    boundsVisible = Boolean(saved.boundsVisible);
    if (Number.isFinite(saved.zoom)) zoom = Math.max(.5, Math.min(2, saved.zoom));
  } catch { /* use defaults */ }
  themeSelect.value = currentTheme;
  boundsToggle.setAttribute('aria-pressed', String(boundsVisible));
  zoomInput.value = String(Math.round(zoom * 100));
  zoomValue.textContent = `${Math.round(zoom * 100)}%`;
}

function saveTogglePosition(left, top) {
  try { localStorage.setItem('goho.panelLayout.togglePosition.v1', JSON.stringify({ left, top })); } catch { /* optional */ }
}

function restoreTogglePosition() {
  try {
    const position = JSON.parse(localStorage.getItem('goho.panelLayout.togglePosition.v1') || 'null');
    if (!Number.isFinite(position?.left) || !Number.isFinite(position?.top)) return;
    const left = Math.max(6, Math.min(position.left, window.innerWidth - editorToggle.offsetWidth - 6));
    const top = Math.max(6, Math.min(position.top, window.innerHeight - editorToggle.offsetHeight - 6));
    editorToggle.style.left = `${left}px`;
    editorToggle.style.top = `${top}px`;
    editorToggle.style.right = 'auto';
  } catch { /* use the upper-left default */ }
}

function bindMovableToggle() {
  editorToggle.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const rect = editorToggle.getBoundingClientRect();
    const start = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
    let moved = false;
    editorToggle.setPointerCapture(event.pointerId);
    const move = (moveEvent) => {
      if (!moved && Math.hypot(moveEvent.clientX - start.x, moveEvent.clientY - start.y) < 7) return;
      moved = true;
      const left = Math.max(6, Math.min(start.left + moveEvent.clientX - start.x, window.innerWidth - rect.width - 6));
      const top = Math.max(6, Math.min(start.top + moveEvent.clientY - start.y, window.innerHeight - rect.height - 6));
      editorToggle.style.left = `${left}px`;
      editorToggle.style.top = `${top}px`;
      editorToggle.style.right = 'auto';
      editorToggle.classList.add('is-moving');
    };
    const finish = (finishEvent) => {
      editorToggle.removeEventListener('pointermove', move);
      editorToggle.removeEventListener('pointerup', finish);
      editorToggle.removeEventListener('pointercancel', finish);
      if (editorToggle.hasPointerCapture(finishEvent.pointerId)) editorToggle.releasePointerCapture(finishEvent.pointerId);
      editorToggle.classList.remove('is-moving');
      if (moved) {
        suppressToggleClick = true;
        const finalRect = editorToggle.getBoundingClientRect();
        saveTogglePosition(Math.round(finalRect.left), Math.round(finalRect.top));
        window.setTimeout(() => { suppressToggleClick = false; }, 180);
      }
    };
    editorToggle.addEventListener('pointermove', move);
    editorToggle.addEventListener('pointerup', finish);
    editorToggle.addEventListener('pointercancel', finish);
  });
}

function saveLayout() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    saved[currentFormat] = { widthHp: panelWidthHp, parts };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch { /* layout remains available for this page session */ }
}

function loadLayout(format) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { /* use defaults */ }
  const layout = saved[format];
  panelWidthHp = Number.isFinite(layout?.widthHp) ? Math.max(4, Math.min(84, layout.widthHp)) : 42;
  parts = Array.isArray(layout?.parts) ? layout.parts.filter((part) => componentFor(part.type)).map((part) => ({ ...part, theme: part.theme || currentTheme })) : [];
  selectedPartId = '';
  nextPartId = Math.max(0, ...parts.map((part) => Number(part.id) || 0)) + 1;
  widthInput.value = String(panelWidthHp);
  widthValue.textContent = `${panelWidthHp} HP`;
}

function pushUndo(state = { parts, selectedPartId }) {
  undoStack.push(JSON.stringify(state));
  if (undoStack.length > 30) undoStack.shift();
  undoButton.disabled = false;
}

function overlap(a, b) {
  const aH = usableHeightMm(a);
  const bH = usableHeightMm(b);
  return a.xHp < b.xHp + b.widthHp && a.xHp + a.widthHp > b.xHp
    && a.yMm < b.yMm + bH && a.yMm + aH > b.yMm;
}

function isSpaceFree(candidate, ignoreId = '') {
  return parts.every((part) => part.id === ignoreId || !overlap(candidate, part));
}

function firstOpenPosition(component) {
  const maxY = Math.max(0, currentHeightMm() - PANEL_MARGIN_MM * 2 - usableHeightMm(component));
  for (let y = 0; y <= maxY; y += 2) {
    for (let x = 0.5; x <= panelWidthHp - component.widthHp; x += 0.5) {
      const candidate = { xHp: x, yMm: y, widthHp: component.widthHp, heightMm: component.heightMm };
      if (isSpaceFree(candidate)) return { xHp: x, yMm: y };
    }
  }
  return null;
}

function addPartAt(type, xHp, yMm) {
  const component = componentFor(type);
  if (!component) return;
  const maxX = Math.max(0, panelWidthHp - component.widthHp);
  const maxY = Math.max(0, currentHeightMm() - PANEL_MARGIN_MM * 2 - usableHeightMm(component));
  const candidate = {
    id: nextPartId,
    type,
    xHp: Math.max(0, Math.min(maxX, Math.round(xHp * 2) / 2)),
    yMm: Math.max(0, Math.min(maxY, Math.round(yMm / 2) * 2)),
    widthHp: component.widthHp,
    heightMm: component.heightMm,
    theme: currentTheme,
  };
  if (!isSpaceFree(candidate)) {
    setCanvasHint('这个位置已被占用 · 换一个位置试试');
    return;
  }
  pushUndo();
  nextPartId += 1;
  parts.push(candidate);
  selectedPartId = candidate.id;
  saveLayout();
  renderBoard();
}

function addPartAtFirstOpen(type) {
  const position = firstOpenPosition(componentFor(type));
  if (!position) {
    setCanvasHint('画板空间不足 · 增加 HP 宽度');
    return;
  }
  addPartAt(type, position.xHp, position.yMm);
  setCanvasHint('元件已放置 · 拖动可调整位置');
}

function boardCoordinates(clientX, clientY, component) {
  const rect = board.getBoundingClientRect();
  const maxX = Math.max(0, panelWidthHp - component.widthHp);
  const maxY = Math.max(0, currentHeightMm() - PANEL_MARGIN_MM * 2 - usableHeightMm(component));
  const xHp = (clientX - rect.left) / zoom / hpPx - component.widthHp / 2;
  const yMm = (clientY - rect.top) / zoom / mmPx - PANEL_MARGIN_MM - usableHeightMm(component) / 2;
  return {
    xHp: Math.max(0, Math.min(maxX, Math.round(xHp * 2) / 2)),
    yMm: Math.max(0, Math.min(maxY, Math.round(yMm / 2) * 2)),
  };
}

function createBoardMarks() {
  const marks = Array.from({ length: 4 }, () => {
    const mark = document.createElement('i');
    mark.className = 'panel-board-mark';
    mark.setAttribute('aria-hidden', 'true');
    return mark;
  });
  const empty = document.createElement('div');
  empty.className = 'panel-board-empty';
  empty.innerHTML = '<strong>GOHO / MODULAR</strong><span>DROP COMPONENTS TO BEGIN</span>';
  board.append(...marks, empty);
}

function renderInspector() {
  const part = parts.find((item) => item.id === selectedPartId);
  inspectorEmpty.hidden = Boolean(part);
  inspectorContent.hidden = !part;
  const component = part ? componentFor(part.type) : null;
  const resizable = Boolean(component && ['led', 'slider', 'display'].includes(component.kind));
  customSizeFields.hidden = !resizable;
  selectionIndex.textContent = part ? `#${String(part.id).padStart(2, '0')}` : '—';
  if (!part) return;
  inspectorPreview.replaceChildren(makeSvg(component.kind));
  inspectorName.textContent = component.label;
  inspectorDimensions.textContent = `${part.widthHp} HP  ·  ${Math.round(usableHeightMm(part))} mm`;
  inspectorX.textContent = (part.xHp + 1).toFixed(part.xHp % 1 ? 1 : 0);
  inspectorY.textContent = String(Math.round(part.yMm));
  partWidthInput.value = String(part.widthHp);
  partHeightInput.value = String(Math.round(part.heightMm));
  partThemeSelect.value = part.theme || currentTheme;
}

function renderBoard() {
  board.replaceChildren();
  board.dataset.format = currentFormat;
  board.dataset.theme = currentTheme;
  mmPx = Math.max(3.4, Math.min(5.5, (boardViewport.clientHeight - 54) / currentHeightMm()));
  hpPx = HP_MM * mmPx;
  board.style.width = `${panelWidthHp * hpPx}px`;
  board.style.height = `${currentHeightMm() * mmPx}px`;
  board.style.transform = `scale(${zoom})`;
  boardZoomWrap.style.width = `${panelWidthHp * hpPx * zoom}px`;
  boardZoomWrap.style.height = `${currentHeightMm() * mmPx * zoom}px`;
  board.style.setProperty('--hp-unit', `${hpPx}px`);
  board.style.setProperty('--mm-unit', `${mmPx}px`);
  board.classList.toggle('has-parts', parts.length > 0);
  board.classList.toggle('show-bounds', boundsVisible);
  createBoardMarks();
  for (const part of parts) {
    const component = componentFor(part.type);
    const item = document.createElement('div');
    item.className = `panel-part${part.id === selectedPartId ? ' is-selected' : ''}`;
    item.dataset.partId = String(part.id);
    item.dataset.theme = part.theme || currentTheme;
    item.tabIndex = 0;
    item.setAttribute('aria-label', `${component.label}, ${component.widthHp} HP`);
    const height = usableHeightMm(part);
    item.style.left = `${part.xHp * hpPx}px`;
    item.style.top = `${(PANEL_MARGIN_MM + part.yMm) * mmPx}px`;
    item.style.width = `${part.widthHp * hpPx}px`;
    item.style.height = `${height * mmPx}px`;
    const glyph = document.createElement('span');
    glyph.className = 'panel-part-glyph';
    glyph.append(makeSvg(component.kind));
    const name = document.createElement('span');
    name.className = 'panel-part-name';
    name.textContent = component.label.replace(' JACK', '');
    item.append(glyph, name);
    item.addEventListener('click', (event) => {
      event.stopPropagation();
      selectedPartId = part.id;
      renderBoard();
    });
    item.addEventListener('pointerdown', (event) => startPartDrag(event, part, item));
    board.append(item);
  }
  formatLabel.textContent = formats[currentFormat].name;
  sizeLabel.textContent = `${panelWidthHp} HP`;
  widthValue.textContent = `${panelWidthHp} HP`;
  widthInput.value = String(panelWidthHp);
  zoomInput.value = String(Math.round(zoom * 100));
  zoomValue.textContent = `${Math.round(zoom * 100)}%`;
  renderInspector();
}

function startPartDrag(event, part, item) {
  if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
  event.preventDefault();
  selectedPartId = part.id;
  const rect = item.getBoundingClientRect();
  const offsetX = event.clientX - rect.left;
  const offsetY = event.clientY - rect.top;
  item.classList.add('is-dragging');
  item.setPointerCapture(event.pointerId);
  const initial = { xHp: part.xHp, yMm: part.yMm };
  const initialState = { parts: parts.map((entry) => ({ ...entry })), selectedPartId: part.id };
  const move = (moveEvent) => {
    const boardRect = board.getBoundingClientRect();
    const maxX = Math.max(0, panelWidthHp - part.widthHp);
    const maxY = Math.max(0, currentHeightMm() - PANEL_MARGIN_MM * 2 - usableHeightMm(part));
    const x = Math.round((((moveEvent.clientX - boardRect.left) / zoom - offsetX / zoom) / hpPx) * 2) / 2;
    const y = Math.round(((((moveEvent.clientY - boardRect.top) / zoom - offsetY / zoom) / mmPx) - PANEL_MARGIN_MM) / 2) * 2;
    const candidate = { ...part, xHp: Math.max(0, Math.min(maxX, x)), yMm: Math.max(0, Math.min(maxY, y)) };
    if (isSpaceFree(candidate, part.id)) {
      part.xHp = candidate.xHp;
      part.yMm = candidate.yMm;
      item.style.left = `${part.xHp * hpPx}px`;
      item.style.top = `${(PANEL_MARGIN_MM + part.yMm) * mmPx}px`;
      renderInspector();
    }
  };
  const finish = (finishEvent) => {
    item.classList.remove('is-dragging');
    item.removeEventListener('pointermove', move);
    item.removeEventListener('pointerup', finish);
    item.removeEventListener('pointercancel', finish);
    if (item.hasPointerCapture(finishEvent.pointerId)) item.releasePointerCapture(finishEvent.pointerId);
    if (part.xHp !== initial.xHp || part.yMm !== initial.yMm) {
      pushUndo(initialState);
      saveLayout();
      setCanvasHint('位置已更新 · 已吸附到网格');
    }
    renderBoard();
  };
  item.addEventListener('pointermove', move);
  item.addEventListener('pointerup', finish);
  item.addEventListener('pointercancel', finish);
}

function setFormat(format) {
  if (!formats[format] || format === currentFormat) return;
  currentFormat = format;
  undoStack = [];
  undoButton.disabled = true;
  loadLayout(format);
  formatButtons.forEach((button) => {
    const active = button.dataset.panelFormat === format;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  renderBoard();
  setCanvasHint('拖入元件开始布局');
}

function deleteSelectedPart() {
  if (!selectedPartId) return;
  pushUndo();
  parts = parts.filter((part) => part.id !== selectedPartId);
  selectedPartId = '';
  saveLayout();
  renderBoard();
  setCanvasHint('元件已移除');
}

function undo() {
  const previous = undoStack.pop();
  if (!previous) return;
  const state = JSON.parse(previous);
  parts = state.parts;
  selectedPartId = state.selectedPartId;
  undoButton.disabled = undoStack.length === 0;
  saveLayout();
  renderBoard();
}

function escapeXml(value) {
  return String(value).replace(/[<>&"']/g, (character) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[character]);
}

function exportSvg() {
  const heightMm = currentHeightMm();
  const widthMm = panelWidthHp * HP_MM;
  const gridLines = Array.from({ length: panelWidthHp + 1 }, (_, index) => {
    const x = index * HP_MM;
    return `<path d="M${x} 4v${heightMm - 8}" stroke="#889392" stroke-opacity=".16" stroke-width=".14"/>`;
  }).join('');
  const partMarkup = parts.map((part) => {
    const component = componentFor(part.type);
    const widthMmPart = part.widthHp * HP_MM;
    const partHeight = usableHeightMm(part);
    const xMm = part.xHp * HP_MM;
    const yMm = PANEL_MARGIN_MM + part.yMm;
    const shapes = svgShapes(component.kind, 'GOHO');
    return `<g transform="translate(${xMm} ${yMm})"><g transform="scale(${widthMmPart / 100} ${partHeight / 100})">${shapes}</g><text x="${widthMmPart / 2}" y="${partHeight - 1}" text-anchor="middle" fill="#dce9e1" font-size="1.25" font-family="monospace">${escapeXml(component.label.replace(' JACK', ''))}</text></g>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" viewBox="0 0 ${widthMm} ${heightMm}"><defs><linearGradient id="face" x2="0" y2="1"><stop stop-color="#566263"/><stop offset=".5" stop-color="#353d3e"/><stop offset="1" stop-color="#202728"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#face)"/>${gridLines}<text x="4" y="3" fill="#d0e4dd" font-size="1.6" font-family="monospace">GOHO / MODULAR</text>${partMarkup}</svg>`;
  const blob = new Blob([svg], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `goho-panel-${currentFormat}-${panelWidthHp}hp.svg`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

editorToggle.addEventListener('click', () => {
  if (suppressToggleClick) {
    suppressToggleClick = false;
    return;
  }
  isOpen = !isOpen;
  editor.hidden = !isOpen;
  editorToggle.setAttribute('aria-expanded', String(isOpen));
  document.body.classList.toggle('panel-layout-open', isOpen);
  if (isOpen) {
    requestAnimationFrame(() => {
      renderBoard();
      editorClose.focus();
    });
  }
});
editorClose.addEventListener('click', () => {
  isOpen = false;
  editor.hidden = true;
  editorToggle.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('panel-layout-open');
  editorToggle.focus();
});
bindMovableToggle();
formatButtons.forEach((button) => button.addEventListener('click', () => setFormat(button.dataset.panelFormat)));
widthInput.addEventListener('input', () => {
  const nextWidth = Number(widthInput.value);
  if (nextWidth < panelWidthHp) {
    const adjusted = parts.map((part) => ({ ...part, xHp: Math.min(part.xHp, Math.max(0, nextWidth - part.widthHp)) }));
    pushUndo();
    parts = adjusted;
  }
  panelWidthHp = nextWidth;
  saveLayout();
  renderBoard();
  setCanvasHint('面板宽度已调整');
});
boardViewport.addEventListener('dragover', (event) => {
  event.preventDefault();
  editor.classList.add('is-dragging-part');
});
boardViewport.addEventListener('dragleave', (event) => {
  if (!boardViewport.contains(event.relatedTarget)) editor.classList.remove('is-dragging-part');
});
boardViewport.addEventListener('drop', (event) => {
  event.preventDefault();
  editor.classList.remove('is-dragging-part');
  const type = event.dataTransfer.getData('text/plain');
  const component = componentFor(type);
  if (!component) return;
  const position = boardCoordinates(event.clientX, event.clientY, component);
  addPartAt(type, position.xHp, position.yMm);
  setCanvasHint('元件已放置 · 已吸附到网格');
});
board.addEventListener('click', () => {
  selectedPartId = '';
  renderBoard();
});
deletePartButton.addEventListener('click', deleteSelectedPart);
clearButton.addEventListener('click', () => {
  if (!parts.length) return;
  pushUndo();
  parts = [];
  selectedPartId = '';
  saveLayout();
  renderBoard();
  setCanvasHint('当前画板已清空');
});
undoButton.addEventListener('click', undo);
exportButton.addEventListener('click', exportSvg);
boundsToggle.addEventListener('click', () => {
  boundsVisible = !boundsVisible;
  boundsToggle.setAttribute('aria-pressed', String(boundsVisible));
  saveUiPreferences();
  renderBoard();
});
themeSelect.addEventListener('change', () => {
  pushUndo();
  currentTheme = themeSelect.value;
  parts = parts.map((part) => ({ ...part, theme: currentTheme }));
  saveLayout();
  saveUiPreferences();
  renderBoard();
});
partThemeSelect.addEventListener('change', () => {
  const part = parts.find((item) => item.id === selectedPartId);
  if (!part) return;
  pushUndo();
  part.theme = partThemeSelect.value;
  saveLayout();
  renderBoard();
});
function updateSelectedPartSize() {
  const part = parts.find((item) => item.id === selectedPartId);
  if (!part) return;
  const widthHp = Number(partWidthInput.value);
  const heightMm = Number(partHeightInput.value);
  const maxHeight = currentHeightMm() - PANEL_MARGIN_MM * 2;
  if (!Number.isFinite(widthHp) || !Number.isFinite(heightMm)
      || widthHp < 1 || widthHp > panelWidthHp || heightMm < 5 || heightMm > maxHeight) {
    setCanvasHint(`尺寸需在 1–${panelWidthHp} HP / 5–${Math.round(maxHeight)} mm 内`);
    renderInspector();
    return;
  }
  const candidate = {
    ...part,
    widthHp,
    heightMm,
    xHp: Math.min(part.xHp, Math.max(0, panelWidthHp - widthHp)),
    yMm: Math.min(part.yMm, Math.max(0, maxHeight - heightMm)),
  };
  if (!isSpaceFree(candidate, part.id)) {
    setCanvasHint('尺寸与其他元件重叠 · 请缩小尺寸或移动元件');
    renderInspector();
    return;
  }
  pushUndo();
  Object.assign(part, candidate);
  saveLayout();
  renderBoard();
  setCanvasHint('元件尺寸已更新');
}
partWidthInput.addEventListener('change', updateSelectedPartSize);
partHeightInput.addEventListener('change', updateSelectedPartSize);
function updateZoom(value) {
  zoom = Math.max(.5, Math.min(2, value));
  saveUiPreferences();
  renderBoard();
}
zoomInput.addEventListener('input', () => updateZoom(Number(zoomInput.value) / 100));
zoomOutButton.addEventListener('click', () => updateZoom(zoom - .1));
zoomInButton.addEventListener('click', () => updateZoom(zoom + .1));
window.addEventListener('resize', () => {
  if (isOpen) renderBoard();
  restoreTogglePosition();
}, { passive: true });
document.addEventListener('keydown', (event) => {
  if (!isOpen) return;
  if (event.key === 'Escape') {
    editorClose.click();
    return;
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    const target = event.target;
    if (target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
    event.preventDefault();
    deleteSelectedPart();
  }
});

makePalette();
loadUiPreferences();
restoreTogglePosition();
loadLayout(currentFormat);
renderBoard();

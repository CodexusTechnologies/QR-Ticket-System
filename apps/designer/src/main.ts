/**
 * Ticket Designer: a visual editor for ticket designs.
 * Built into one self-contained HTML file by tools/build-designer.ts.
 */

import {
  bestOrientation,
  buildPrintDocument,
  FONT_CHOICES,
  luminance,
  PAPER_SIZES,
  parseDesign,
  PLACEHOLDERS,
  preflight,
  renderTicketSvg,
  resizeDesign,
  SAMPLE_DETAILS,
  sampleFields,
  sheetGrid,
  SIZE_PRESETS,
  TEMPLATES,
  templateById,
  DESIGN_FORMAT,
  type DesignElement,
  type ElementType,
  type EventDetails,
  type FontStyle,
  type PrintLayout,
  type TextElement,
  type TicketDesign,
  type TicketFields,
} from '../../../packages/ticket-design/src/index.ts';
import { formatTicketId } from '../../../packages/ticket-core/src/ticket-id.ts';

// ── State ───────────────────────────────────────────────────────────────────

const STORAGE_KEY = 'qt-designer/v1';
const MM_PX = 96 / 25.4;

let design: TicketDesign;
let selectedId: string | null = null;
let pxPerMm = 4;
let showGuides = true;
const history: string[] = [];
let historyIndex = -1;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const round = (v: number, step = 0.1) => Math.round(v / step) * step;
const fmt = (v: number) => String(Math.round(v * 100) / 100);

function details(): EventDetails {
  if (!design.details) design.details = clone(SAMPLE_DETAILS);
  return design.details;
}

function previewFields(): TicketFields {
  return sampleFields(details(), 21, formatTicketId({ eventId: 2027, tier: 1, serial: 21 }));
}

function selected(): DesignElement | undefined {
  return design.elements.find((e) => e.id === selectedId);
}

function toast(message: string) {
  const t = $('toast');
  t.textContent = message;
  t.classList.add('show');
  clearTimeout((t as any)._timer);
  (t as any)._timer = setTimeout(() => t.classList.remove('show'), 2200);
}

// ── History and saving ──────────────────────────────────────────────────────

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(design));
  } catch {
    /* storage full or unavailable: the design still lives in memory */
  }
}

function commit() {
  const json = JSON.stringify(design);
  if (history[historyIndex] === json) return;
  history.splice(historyIndex + 1);
  history.push(json);
  if (history.length > 100) history.shift();
  historyIndex = history.length - 1;
  save();
  updateUndoButtons();
}

let commitTimer: ReturnType<typeof setTimeout> | undefined;
function commitSoon() {
  clearTimeout(commitTimer);
  commitTimer = setTimeout(commit, 400);
}

function restore(index: number) {
  historyIndex = index;
  design = JSON.parse(history[index]);
  if (selectedId && !selected()) selectedId = null;
  save();
  renderAll();
  updateUndoButtons();
}

function undo() {
  if (historyIndex > 0) restore(historyIndex - 1);
}
function redo() {
  if (historyIndex < history.length - 1) restore(historyIndex + 1);
}
function updateUndoButtons() {
  $<HTMLButtonElement>('undo').disabled = historyIndex <= 0;
  $<HTMLButtonElement>('redo').disabled = historyIndex >= history.length - 1;
}

function loadDesign(next: TicketDesign, message?: string) {
  design = next;
  selectedId = null;
  commit();
  renderAll();
  zoomToFit();
  if (message) toast(message);
}

// ── Canvas ──────────────────────────────────────────────────────────────────

function renderCanvas() {
  const host = $('svg-host');
  host.innerHTML = renderTicketSvg(design, previewFields(), { guides: showGuides, interactive: true, idPrefix: 'pv' });
  const svg = host.querySelector('svg')!;
  const { width, height, bleed } = design.size;
  svg.setAttribute('width', String((width + 2 * bleed) * pxPerMm));
  svg.setAttribute('height', String((height + 2 * bleed) * pxPerMm));
  $('zoom-label').textContent = `${Math.round((pxPerMm / MM_PX) * 100)}%`;
  positionSelection();
}

function positionSelection() {
  const box = $('selection');
  const el = selected();
  if (!el || el.hidden) {
    box.style.display = 'none';
    return;
  }
  const b = design.size.bleed;
  const w = Math.max(el.width, 0.6);
  const h = Math.max(el.height, 0.6);
  const x = el.type === 'line' ? Math.min(el.x, el.x + el.width) : el.x;
  Object.assign(box.style, {
    display: 'block',
    left: `${(x + b) * pxPerMm}px`,
    top: `${(el.y + b) * pxPerMm}px`,
    width: `${Math.abs(w) * pxPerMm}px`,
    height: `${h * pxPerMm}px`,
  });
  box.querySelector<HTMLElement>('.tag')!.textContent = `${el.name ?? el.type}${el.locked ? ' 🔒' : ''}`;
  box.querySelector<HTMLElement>('.handle')!.style.display = el.locked ? 'none' : 'block';
}

function zoomToFit() {
  const wrap = $('canvas-wrap');
  const { width, height, bleed } = design.size;
  const fit = Math.min((wrap.clientWidth - 90) / (width + 2 * bleed), (wrap.clientHeight - 110) / (height + 2 * bleed));
  pxPerMm = Math.max(1, Math.min(14, fit || 4));
  renderCanvas();
}

function zoomBy(factor: number) {
  pxPerMm = Math.max(1, Math.min(20, pxPerMm * factor));
  renderCanvas();
}

type Drag = { mode: 'move' | 'resize'; startX: number; startY: number; orig: DesignElement; moved: boolean };
let drag: Drag | null = null;

function setupCanvasEvents() {
  const stage = $('stage');
  stage.addEventListener('pointerdown', (e) => {
    const target = e.target as Element;
    const handle = target.closest('.handle');
    const el = selected();
    if (handle && el && !el.locked) {
      drag = { mode: 'resize', startX: e.clientX, startY: e.clientY, orig: clone(el), moved: false };
    } else {
      const hit = target.closest('[data-element-id]');
      const id = hit?.getAttribute('data-element-id') ?? null;
      if (id !== selectedId) select(id);
      const now = selected();
      if (!now || now.locked) return;
      drag = { mode: 'move', startX: e.clientX, startY: e.clientY, orig: clone(now), moved: false };
    }
    stage.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  stage.addEventListener('pointermove', (e) => {
    const el = selected();
    if (!drag || !el) return;
    const dx = (e.clientX - drag.startX) / pxPerMm;
    const dy = (e.clientY - drag.startY) / pxPerMm;
    if (!drag.moved && Math.hypot(dx, dy) * pxPerMm < 3) return;
    drag.moved = true;
    const snap = e.altKey ? 0.01 : 0.5;
    if (drag.mode === 'move') {
      el.x = round(drag.orig.x + dx, snap);
      el.y = round(drag.orig.y + dy, snap);
    } else {
      let w = Math.max(el.type === 'line' ? 0 : 1, round(drag.orig.width + dx, snap));
      let h = Math.max(el.type === 'line' ? 0 : 1, round(drag.orig.height + dy, snap));
      if (el.type === 'qr' || (e.shiftKey && el.type !== 'line')) {
        const side = Math.max(w, h);
        w = h = side;
      }
      el.width = w;
      el.height = h;
    }
    renderCanvas();
    syncPositionInputs();
  });
  const end = () => {
    if (drag?.moved) {
      commit();
      renderIssues();
    }
    drag = null;
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('dblclick', () => {
    const area = document.querySelector<HTMLTextAreaElement>('#inspector textarea');
    area?.focus();
    area?.select();
  });
}

// ── Selection, layers, issues ───────────────────────────────────────────────

function select(id: string | null) {
  selectedId = id;
  positionSelection();
  renderLayers();
  renderInspector();
}

const ICONS: Record<ElementType, string> = {
  text: 'T', image: '🖼', qr: '▦', rect: '■', ellipse: '●', line: '—', microtext: '≈', guilloche: '❋', foil: '✦',
};

function renderLayers() {
  const list = $('layers');
  list.innerHTML = '';
  $('layer-count').textContent = String(design.elements.length);
  [...design.elements].reverse().forEach((el) => {
    const row = document.createElement('div');
    row.className = `layer${el.id === selectedId ? ' active' : ''}${el.hidden ? ' hidden' : ''}`;
    row.innerHTML = `<span class="ico"></span><span class="nm"></span>`;
    row.querySelector('.ico')!.textContent = ICONS[el.type];
    row.querySelector('.nm')!.textContent = el.name ?? (el.type === 'text' ? el.text.slice(0, 30) : el.type);
    const eye = button(el.hidden ? '◌' : '👁', el.hidden ? 'Show' : 'Hide', () => {
      el.hidden = !el.hidden;
      afterChange(true);
    });
    const lock = button(el.locked ? '🔒' : '🔓', el.locked ? 'Unlock' : 'Lock', () => {
      el.locked = !el.locked;
      afterChange(true);
    });
    row.append(eye, lock);
    row.addEventListener('click', (e) => {
      if ((e.target as Element).closest('button')) return;
      select(el.id);
    });
    list.append(row);
  });
}

function renderIssues() {
  const issues = preflight(design);
  const list = $('issues');
  const badge = $('check-badge');
  list.innerHTML = '';
  const errors = issues.filter((i) => i.level === 'error').length;
  const warnings = issues.filter((i) => i.level === 'warning').length;
  badge.className = `badge ${errors ? 'error' : warnings ? 'warning' : 'ok'}`;
  badge.textContent = errors ? `${errors} to fix` : warnings ? `${warnings} tips` : 'Ready';
  if (!issues.length) {
    list.innerHTML = '<div class="issue ok">✓ Ready to print. QR size, contrast and layout all look good.</div>';
    return;
  }
  for (const issue of issues) {
    const div = document.createElement('div');
    div.className = `issue ${issue.level}`;
    div.textContent = `${issue.level === 'error' ? '✕' : '!'} ${issue.message}`;
    if (issue.elementId) div.addEventListener('click', () => select(issue.elementId!));
    list.append(div);
  }
}

function renderAll() {
  renderCanvas();
  renderLayers();
  renderInspector();
  renderIssues();
  syncTicketPanel();
  renderDetailsForm();
  renderFontList();
}

/** Called after any edit. `structural` also refreshes layers and inspector. */
function afterChange(structural = false, immediate = false) {
  renderCanvas();
  renderIssues();
  if (structural) {
    renderLayers();
    renderInspector();
  }
  if (immediate) commit();
  else commitSoon();
}

// ── Small UI builders ───────────────────────────────────────────────────────

function button(text: string, title: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  b.title = title;
  if (cls) b.className = cls;
  b.addEventListener('click', onClick);
  return b;
}

function wrap(label: string, input: HTMLElement): HTMLElement {
  const div = document.createElement('div');
  const l = document.createElement('label');
  l.textContent = label;
  div.append(l, input);
  return div;
}

function row(...cells: HTMLElement[]): HTMLElement {
  const div = document.createElement('div');
  div.className = cells.length === 3 ? 'row3' : 'row';
  div.append(...cells);
  return div;
}

function numberInput(label: string, value: number, onInput: (v: number) => void, opts: { step?: number; min?: number; max?: number } = {}) {
  const input = document.createElement('input');
  input.type = 'number';
  input.step = String(opts.step ?? 0.5);
  if (opts.min !== undefined) input.min = String(opts.min);
  if (opts.max !== undefined) input.max = String(opts.max);
  input.value = fmt(value);
  input.addEventListener('input', () => {
    const v = parseFloat(input.value);
    if (Number.isFinite(v)) onInput(opts.min !== undefined ? Math.max(opts.min, opts.max !== undefined ? Math.min(opts.max, v) : v) : v);
  });
  return { el: wrap(label, input), input };
}

function colorInput(label: string, value: string, onInput: (v: string) => void): HTMLElement {
  const box = document.createElement('div');
  box.className = 'color';
  const picker = document.createElement('input');
  picker.type = 'color';
  const hex = document.createElement('input');
  hex.type = 'text';
  const set = (v: string) => {
    if (/^#[0-9a-f]{6}$/i.test(v)) picker.value = v;
    else if (/^#[0-9a-f]{3}$/i.test(v)) picker.value = '#' + v.slice(1).split('').map((c) => c + c).join('');
    hex.value = v;
  };
  set(value === 'none' ? '#ffffff' : value);
  if (value === 'none') hex.value = 'none';
  picker.addEventListener('input', () => {
    hex.value = picker.value;
    onInput(picker.value);
  });
  hex.addEventListener('change', () => {
    const v = hex.value.trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) || v === 'none') {
      set(v);
      onInput(v);
    } else toast('Use a colour like #ff2bd6');
  });
  box.append(picker, hex);
  return wrap(label, box);
}

function selectInput(label: string, value: string, options: [string, string][], onChange: (v: string) => void): HTMLElement {
  const sel = document.createElement('select');
  for (const [v, l] of options) sel.add(new Option(l, v, false, v === value));
  if (!options.some(([v]) => v === value)) sel.add(new Option(value, value, true, true));
  sel.addEventListener('change', () => onChange(sel.value));
  return wrap(label, sel);
}

function checkInput(label: string, value: boolean, onChange: (v: boolean) => void): HTMLElement {
  const l = document.createElement('label');
  l.className = 'check';
  const c = document.createElement('input');
  c.type = 'checkbox';
  c.checked = value;
  c.addEventListener('change', () => onChange(c.checked));
  l.append(c, document.createTextNode(label));
  return l;
}

function textInput(label: string, value: string, onInput: (v: string) => void, multiline = false) {
  const input = document.createElement(multiline ? 'textarea' : 'input') as HTMLInputElement | HTMLTextAreaElement;
  if (!multiline) (input as HTMLInputElement).type = 'text';
  input.value = value;
  input.addEventListener('input', () => onInput(input.value));
  return { el: wrap(label, input), input };
}

// ── Inspector ───────────────────────────────────────────────────────────────

let positionInputs: Partial<Record<'x' | 'y' | 'width' | 'height', HTMLInputElement>> = {};

function syncPositionInputs() {
  const el = selected();
  if (!el) return;
  for (const k of ['x', 'y', 'width', 'height'] as const) {
    const input = positionInputs[k];
    if (input && document.activeElement !== input) input.value = fmt(el[k]);
  }
}

function fontOptions(): [string, string][] {
  return [
    ...FONT_CHOICES.map((f): [string, string] => [f.family, f.label]),
    ...(design.fonts ?? []).map((f): [string, string] => [f.family, `${f.family} (uploaded)`]),
  ];
}

function renderInspector() {
  const root = $('inspector');
  root.innerHTML = '';
  positionInputs = {};
  const el = selected();
  if (!el) {
    root.innerHTML = '<p class="hint">Click anything on the ticket to edit it, or add a new item above. Double-click text to edit the words.</p>';
    return;
  }
  const live = () => afterChange(false);

  const name = textInput('Name', el.name ?? '', (v) => {
    el.name = v || undefined;
    renderLayers();
    positionSelection();
    commitSoon();
  });
  root.append(name.el);

  // Type-specific controls first: they are what people change most.
  if (el.type === 'text') renderTextControls(root, el);
  if (el.type === 'image') {
    root.append(button('Replace image…', 'Choose a new image', () => pickImage(el.id)));
    root.append(row(
      selectInput('Fit', el.fit, [['contain', 'Fit inside'], ['cover', 'Fill (crop)'], ['fill', 'Stretch']], (v) => { el.fit = v as any; afterChange(false, true); }),
      numberInput('Corner radius (mm)', el.radius ?? 0, (v) => { el.radius = v; live(); }, { min: 0 }).el,
    ));
    if (el.pixelWidth) {
      const dpi = Math.round(Math.min(el.pixelWidth / (el.width / 25.4), (el.pixelHeight ?? 0) / (el.height / 25.4)));
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent = `${el.pixelWidth} × ${el.pixelHeight} px → about ${dpi} DPI at this size (300 is ideal).`;
      root.append(p);
    }
  }
  if (el.type === 'qr') {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = 'This preview shows a sample code. Each printed ticket gets its own signed code. Keep it dark on light, at least 25 mm.';
    root.append(p);
    root.append(row(
      colorInput('Code colour', el.color, (v) => { el.color = v; live(); }),
      colorInput('Background', el.background, (v) => { el.background = v; live(); }),
    ));
    root.append(row(
      selectInput('Error correction', el.errorCorrection, [['L', 'L · 7%'], ['M', 'M · 15% (recommended)'], ['Q', 'Q · 25% (rough handling)'], ['H', 'H · 30%']], (v) => { el.errorCorrection = v as any; afterChange(false, true); }),
      numberInput('White border (modules)', el.quietZone, (v) => { el.quietZone = v; live(); }, { min: 0, max: 8, step: 1 }).el,
    ));
    root.append(numberInput('Corner radius (mm)', el.radius ?? 0, (v) => { el.radius = v; live(); }, { min: 0 }).el);
  }
  if (el.type === 'rect' || el.type === 'ellipse') {
    root.append(row(
      colorInput('Fill', el.fill, (v) => { el.fill = v; live(); }),
      colorInput('Border', el.stroke ?? '#000000', (v) => { el.stroke = v; el.strokeWidth ||= 0.3; live(); }),
    ));
    root.append(row(
      numberInput('Border width (mm)', el.strokeWidth ?? 0, (v) => { el.strokeWidth = v; live(); }, { min: 0, step: 0.1 }).el,
      el.type === 'rect' ? numberInput('Corner radius (mm)', el.radius ?? 0, (v) => { el.radius = v; live(); }, { min: 0 }).el : document.createElement('div'),
    ));
    root.append(checkInput('No fill (outline only)', el.fill === 'none', (v) => { el.fill = v ? 'none' : '#cccccc'; afterChange(true, true); }));
  }
  if (el.type === 'line') {
    root.append(row(
      colorInput('Colour', el.color, (v) => { el.color = v; live(); }),
      numberInput('Thickness (mm)', el.strokeWidth, (v) => { el.strokeWidth = v; live(); }, { min: 0.05, step: 0.05 }).el,
    ));
    root.append(checkInput('Dashed (tear-off line)', !!el.dashed, (v) => { el.dashed = v; afterChange(false, true); }));
  }
  if (el.type === 'microtext') {
    root.append(textInput('Repeated text', el.text, (v) => { el.text = v; live(); }).el);
    root.append(chips((key) => { el.text += ` {{${key}}}`; afterChange(true); }));
    root.append(row(
      colorInput('Colour', el.color, (v) => { el.color = v; live(); }),
      numberInput('Size (pt)', el.size, (v) => { el.size = v; live(); }, { min: 1, max: 5, step: 0.1 }).el,
    ));
    root.append(hint('Tiny repeated text. It looks like a line to the eye and blurs when photocopied.'));
  }
  if (el.type === 'guilloche') {
    root.append(row(
      colorInput('Colour', el.color, (v) => { el.color = v; live(); }),
      numberInput('Line width (mm)', el.strokeWidth, (v) => { el.strokeWidth = v; live(); }, { min: 0.05, step: 0.02 }).el,
    ));
    root.append(checkInput('Different pattern on every ticket', el.uniquePerTicket, (v) => { el.uniquePerTicket = v; afterChange(false, true); }));
    root.append(hint('Fine banknote-style curves. Very hard to reproduce cleanly.'));
  }
  if (el.type === 'foil') {
    root.append(row(
      selectInput('Finish', el.finish, [['gold', 'Gold'], ['silver', 'Silver'], ['holographic', 'Holographic']], (v) => { el.finish = v as any; afterChange(false, true); }),
      numberInput('Corner radius (mm)', el.radius ?? 0, (v) => { el.radius = v; live(); }, { min: 0 }).el,
    ));
    root.append(textInput('Label', el.label ?? '', (v) => { el.label = v; live(); }).el);
    root.append(hint('Marks the area for hot foil or a hologram sticker. Tell your print shop the finish.'));
  }

  const pos = (k: 'x' | 'y' | 'width' | 'height', label: string) => {
    const n = numberInput(label, el[k], (v) => {
      el[k] = v;
      if (el.type === 'qr' && (k === 'width' || k === 'height')) el.width = el.height = v;
      live();
      syncPositionInputs();
    }, { step: 0.5 });
    positionInputs[k] = n.input;
    return n.el;
  };
  const heading = document.createElement('label');
  heading.textContent = 'Position and size (mm)';
  heading.style.marginTop = '4px';
  root.append(heading, row(pos('x', 'X'), pos('y', 'Y')), row(pos('width', 'Width'), pos('height', 'Height')));
  root.append(row(
    numberInput('Rotate (°)', el.rotate ?? 0, (v) => { el.rotate = v; live(); }, { step: 1 }).el,
    numberInput('Opacity', el.opacity ?? 1, (v) => { el.opacity = v; live(); }, { min: 0, max: 1, step: 0.05 }).el,
  ));

  const actions = document.createElement('div');
  actions.className = 'row';
  actions.append(
    button('⧉ Duplicate', 'Ctrl+D', duplicateSelected),
    button('🗑 Delete', 'Delete', deleteSelected, 'danger'),
    button('↑ Forward', 'Bring forward', () => moveLayer(1)),
    button('↓ Backward', 'Send backward', () => moveLayer(-1)),
  );
  root.append(actions);
}

function hint(text: string): HTMLElement {
  const p = document.createElement('p');
  p.className = 'hint';
  p.textContent = text;
  return p;
}

function chips(onPick: (key: string) => void): HTMLElement {
  const box = document.createElement('div');
  const label = document.createElement('label');
  label.textContent = 'Insert a detail';
  const list = document.createElement('div');
  list.className = 'chips';
  const keys = [
    ...PLACEHOLDERS.map((p) => [p.key, p.label] as const),
    ...Object.keys(details().custom ?? {}).map((k) => [`custom.${k}`, k] as const),
  ];
  for (const [key, title] of keys) {
    const b = button(title.replace(/\s*\(.*\)$/, ''), `{{${key}}}`, () => onPick(key));
    list.append(b);
  }
  box.append(label, list);
  return box;
}

function renderTextControls(root: HTMLElement, el: TextElement) {
  const live = () => afterChange(false);
  const area = textInput('Text', el.text, (v) => { el.text = v; live(); renderLayers(); }, true);
  root.append(area.el);
  root.append(chips((key) => {
    const input = area.input as HTMLTextAreaElement;
    const at = input.selectionStart ?? input.value.length;
    const token = `{{${key}}}`;
    el.text = input.value.slice(0, at) + token + input.value.slice(input.selectionEnd ?? at);
    input.value = el.text;
    input.focus();
    input.selectionStart = input.selectionEnd = at + token.length;
    afterChange(false, true);
  }));
  const f = el.font;
  const setFont = (patch: Partial<FontStyle>, immediate = false) => {
    Object.assign(f, patch);
    afterChange(false, immediate);
  };
  root.append(selectInput('Font', f.family, fontOptions(), (v) => setFont({ family: v }, true)));
  root.append(row(
    numberInput('Size (pt)', f.size, (v) => setFont({ size: v }), { min: 1, max: 200, step: 0.5 }).el,
    selectInput('Weight', String(f.weight), [['300', 'Light'], ['400', 'Regular'], ['500', 'Medium'], ['600', 'Semibold'], ['700', 'Bold'], ['800', 'Extra bold'], ['900', 'Black']], (v) => setFont({ weight: Number(v) }, true)),
  ));
  root.append(row(
    colorInput('Colour', f.color, (v) => setFont({ color: v })),
    selectInput('Align', f.align, [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], (v) => setFont({ align: v as any }, true)),
  ));
  root.append(row(
    numberInput('Letter spacing (em)', f.letterSpacing, (v) => setFont({ letterSpacing: v }), { step: 0.01 }).el,
    numberInput('Line height', f.lineHeight, (v) => setFont({ lineHeight: v }), { min: 0.6, max: 3, step: 0.05 }).el,
  ));
  const checks = document.createElement('div');
  checks.className = 'row3';
  checks.append(
    checkInput('Italic', f.italic, (v) => setFont({ italic: v }, true)),
    checkInput('UPPERCASE', f.uppercase, (v) => setFont({ uppercase: v }, true)),
    checkInput('Wrap', !!el.wrap, (v) => { el.wrap = v; afterChange(false, true); }),
  );
  root.append(checks);
}

// ── Element actions ─────────────────────────────────────────────────────────

function newId(type: string) {
  let id: string;
  do id = `${type}-${Math.random().toString(36).slice(2, 6)}`;
  while (design.elements.some((e) => e.id === id));
  return id;
}

function contrastColor() {
  return luminance(design.background.gradient?.from ?? design.background.color) > 0.45 ? '#111111' : '#ffffff';
}

function addElement(el: DesignElement) {
  design.elements.push(el);
  selectedId = el.id;
  afterChange(true, true);
}

function baseFont(partial: Partial<FontStyle> = {}): FontStyle {
  return { family: FONT_CHOICES[0].family, size: 10, weight: 400, italic: false, color: contrastColor(), align: 'left', letterSpacing: 0, lineHeight: 1.2, uppercase: false, ...partial };
}

function centerBox(w: number, h: number) {
  return { x: round((design.size.width - w) / 2, 0.5), y: round((design.size.height - h) / 2, 0.5), width: w, height: h };
}

const ADDERS: { label: string; icon: string; add: () => void }[] = [
  { label: 'Text', icon: 'T', add: () => addElement({ id: newId('text'), name: 'Text', type: 'text', ...centerBox(50, 6), text: 'Your text', font: baseFont({ size: 14, weight: 700 }) }) },
  { label: 'Detail', icon: '{ }', add: () => addElement({ id: newId('text'), name: 'Venue', type: 'text', ...centerBox(50, 4), text: '{{event.venue}}', font: baseFont({ size: 9 }) }) },
  { label: 'Image / logo', icon: '🖼', add: () => pickImage(null) },
  { label: 'Shape', icon: '■', add: () => addElement({ id: newId('rect'), name: 'Rectangle', type: 'rect', ...centerBox(30, 12), fill: '#5b3df5', radius: 2 }) },
  { label: 'Circle', icon: '●', add: () => addElement({ id: newId('ellipse'), name: 'Circle', type: 'ellipse', ...centerBox(20, 20), fill: '#ff2bd6' }) },
  { label: 'Line', icon: '—', add: () => addElement({ id: newId('line'), name: 'Line', type: 'line', ...centerBox(40, 0), color: contrastColor(), strokeWidth: 0.3 }) },
  { label: 'Ticket ID', icon: '#', add: () => addElement({ id: newId('text'), name: 'Ticket ID', type: 'text', ...centerBox(38, 3.5), text: '{{ticket.id}}', font: baseFont({ family: FONT_CHOICES[8].family, size: 7.5, weight: 700, align: 'center' }) }) },
  { label: 'QR code', icon: '▦', add: () => addElement({ id: newId('qr'), name: 'QR code', type: 'qr', ...centerBox(30, 30), color: '#000000', background: '#ffffff', quietZone: 2, errorCorrection: 'M', radius: 1 }) },
  { label: 'Microtext', icon: '≈', add: () => addElement({ id: newId('microtext'), name: 'Microtext', type: 'microtext', ...centerBox(60, 1.2), text: '{{ticket.id}} {{event.name}}', color: contrastColor(), size: 2.2 }) },
  { label: 'Pattern', icon: '❋', add: () => addElement({ id: newId('guilloche'), name: 'Security pattern', type: 'guilloche', ...centerBox(30, 30), color: '#5b3df5', strokeWidth: 0.12, uniquePerTicket: true, opacity: 0.6 }) },
  { label: 'Foil area', icon: '✦', add: () => addElement({ id: newId('foil'), name: 'Foil / hologram', type: 'foil', ...centerBox(30, 6), finish: 'gold', radius: 1, label: 'AUTHENTIC' }) },
];

function duplicateSelected() {
  const el = selected();
  if (!el) return;
  const copy = { ...clone(el), id: newId(el.type), x: el.x + 2, y: el.y + 2, locked: false };
  if (copy.name) copy.name += ' copy';
  design.elements.splice(design.elements.indexOf(el) + 1, 0, copy);
  selectedId = copy.id;
  afterChange(true, true);
}

function deleteSelected() {
  const el = selected();
  if (!el) return;
  design.elements = design.elements.filter((e) => e !== el);
  selectedId = null;
  afterChange(true, true);
}

function moveLayer(direction: 1 | -1) {
  const el = selected();
  if (!el) return;
  const i = design.elements.indexOf(el);
  const j = i + direction;
  if (j < 0 || j >= design.elements.length) return;
  [design.elements[i], design.elements[j]] = [design.elements[j], design.elements[i]];
  afterChange(true, true);
}

// ── Files: images, fonts, designs ───────────────────────────────────────────

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function imageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = src;
  });
}

let imageTarget: string | null = null;
function pickImage(replaceId: string | null) {
  imageTarget = replaceId;
  $<HTMLInputElement>('file-image').click();
}

async function onImageFile(file: File) {
  if (file.size > 8 * 1024 * 1024) return toast('Image is larger than 8 MB. Please use a smaller file.');
  const src = await readFile(file);
  const { w, h } = await imageSize(src);
  const existing = design.elements.find((e) => e.id === imageTarget);
  if (existing && existing.type === 'image') {
    Object.assign(existing, { src, pixelWidth: w || undefined, pixelHeight: h || undefined });
    afterChange(true, true);
    return;
  }
  const width = 30;
  const height = w && h ? Math.min(design.size.height - 8, (width * h) / w) : 20;
  addElement({
    id: newId('image'), name: file.name.replace(/\.[^.]+$/, '').slice(0, 30) || 'Image', type: 'image',
    ...centerBox(width, round(height, 0.1)), src, fit: 'contain', pixelWidth: w || undefined, pixelHeight: h || undefined,
  });
}

async function onFontFile(file: File) {
  if (file.size > 4 * 1024 * 1024) return toast('Font file is larger than 4 MB.');
  const raw = await readFile(file);
  const ext = file.name.split('.').pop()!.toLowerCase();
  const mime = ext === 'woff2' ? 'font/woff2' : ext === 'woff' ? 'font/woff' : ext === 'otf' ? 'font/otf' : 'font/ttf';
  const src = raw.replace(/^data:[^;]*;/, `data:${mime};`);
  const family = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'Custom font';
  design.fonts = (design.fonts ?? []).filter((f) => f.family !== family).concat({ family, src });
  const el = selected();
  if (el?.type === 'text') el.font.family = family;
  afterChange(true, true);
  renderFontList();
  toast(`Font "${family}" added`);
}

function renderFontList() {
  const list = $('font-list');
  list.innerHTML = '';
  for (const f of design.fonts ?? []) {
    const div = document.createElement('div');
    div.style.cssText = 'display:flex;align-items:center;gap:6px;margin-top:4px';
    const span = document.createElement('span');
    span.textContent = f.family;
    span.style.flex = '1';
    div.append(span, button('Remove', 'Remove font', () => {
      design.fonts = design.fonts!.filter((x) => x !== f);
      afterChange(true, true);
      renderFontList();
    }, 'danger'));
    list.append(div);
  }
}

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const slug = () => (design.name || 'ticket').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ticket';

async function exportPng() {
  const svg = renderTicketSvg(design, previewFields(), { bleed: false, idPrefix: 'ex' });
  const dpi = 300;
  const w = Math.round((design.size.width / 25.4) * dpi);
  const h = Math.round((design.size.height / 25.4) * dpi);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('render failed'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
    const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('no blob');
    download(`${slug()}-preview.png`, blob, 'image/png');
    toast('Saved a 300 DPI preview image');
  } catch {
    download(`${slug()}.svg`, svg, 'image/svg+xml');
    toast('Saved as SVG');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ── Left panel: size, background, details ──────────────────────────────────

function syncTicketPanel() {
  const s = design.size;
  $<HTMLInputElement>('design-name').value = design.name;
  $<HTMLSelectElement>('size-preset').value = SIZE_PRESETS.some((p) => p.id === s.preset) ? s.preset! : 'custom';
  $<HTMLInputElement>('size-w').value = fmt(s.width);
  $<HTMLInputElement>('size-h').value = fmt(s.height);
  $<HTMLInputElement>('size-bleed').value = fmt(s.bleed);
  $<HTMLInputElement>('size-safe').value = fmt(s.safe);
  $('size-note').textContent = SIZE_PRESETS.find((p) => p.id === s.preset)?.note ?? `Custom size ${fmt(s.width)} × ${fmt(s.height)} mm`;
  const bg = design.background;
  $<HTMLInputElement>('bg-color').value = bg.color;
  $<HTMLInputElement>('bg-color-hex').value = bg.color;
  $<HTMLInputElement>('bg-grad-on').checked = !!bg.gradient;
  $('bg-grad').style.display = bg.gradient ? '' : 'none';
  $<HTMLInputElement>('bg-grad-from').value = bg.gradient?.from ?? bg.color;
  $<HTMLInputElement>('bg-grad-to').value = bg.gradient?.to ?? '#ffffff';
  $<HTMLInputElement>('bg-grad-angle').value = String(bg.gradient?.angle ?? 90);
  $<HTMLSelectElement>('bg-img-fit').value = bg.image?.fit ?? 'cover';
  $<HTMLInputElement>('bg-img-opacity').value = String(bg.image?.opacity ?? 1);
  $<HTMLButtonElement>('bg-img-remove').disabled = !bg.image;
  $<HTMLSelectElement>('bg-pattern').value = bg.pattern?.kind ?? 'none';
  $<HTMLInputElement>('bg-pattern-opacity').value = String(bg.pattern?.opacity ?? 0.15);
  $<HTMLInputElement>('bg-pattern-color').value = bg.pattern?.color ?? '#5b3df5';
}

function resizeTo(width: number, height: number, preset?: string) {
  if (!(width >= 30 && height >= 20 && width <= 450 && height <= 450)) return toast('Size must be between 30 × 20 and 450 × 450 mm');
  const next = resizeDesign(design, width, height, preset);
  next.details = design.details;
  next.fonts = design.fonts;
  design = next;
  afterChange(true, true);
  syncTicketPanel();
  zoomToFit();
}

function setupTicketPanel() {
  const preset = $<HTMLSelectElement>('size-preset');
  for (const p of SIZE_PRESETS) preset.add(new Option(p.label, p.id));
  preset.add(new Option('Custom size', 'custom'));
  preset.addEventListener('change', () => {
    const p = SIZE_PRESETS.find((x) => x.id === preset.value);
    if (p) resizeTo(p.width, p.height, p.id);
    else {
      design.size.preset = undefined;
      syncTicketPanel();
    }
  });
  const sizeChange = () => resizeTo(parseFloat($<HTMLInputElement>('size-w').value), parseFloat($<HTMLInputElement>('size-h').value));
  $('size-w').addEventListener('change', sizeChange);
  $('size-h').addEventListener('change', sizeChange);
  $('size-rotate').addEventListener('click', () => resizeTo(design.size.height, design.size.width));
  for (const k of ['bleed', 'safe'] as const) {
    $(`size-${k}`).addEventListener('change', () => {
      const v = parseFloat($<HTMLInputElement>(`size-${k}`).value);
      if (v >= 0 && v <= 15) {
        design.size[k] = v;
        afterChange(false, true);
      }
    });
  }

  const bg = () => design.background;
  const setBgColor = (v: string) => {
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) return;
    bg().color = v;
    syncTicketPanel();
    afterChange();
  };
  $('bg-color').addEventListener('input', () => setBgColor($<HTMLInputElement>('bg-color').value));
  $('bg-color-hex').addEventListener('change', () => setBgColor($<HTMLInputElement>('bg-color-hex').value.trim()));
  $('bg-grad-on').addEventListener('change', () => {
    bg().gradient = $<HTMLInputElement>('bg-grad-on').checked ? { from: bg().color, to: '#ffffff', angle: 90 } : undefined;
    syncTicketPanel();
    afterChange(false, true);
  });
  for (const id of ['bg-grad-from', 'bg-grad-to', 'bg-grad-angle']) {
    $(id).addEventListener('input', () => {
      const g = bg().gradient;
      if (!g) return;
      g.from = $<HTMLInputElement>('bg-grad-from').value;
      g.to = $<HTMLInputElement>('bg-grad-to').value;
      g.angle = parseFloat($<HTMLInputElement>('bg-grad-angle').value) || 0;
      afterChange();
    });
  }
  $('bg-img-upload').addEventListener('click', () => $<HTMLInputElement>('file-bg').click());
  $('bg-img-remove').addEventListener('click', () => {
    bg().image = undefined;
    syncTicketPanel();
    afterChange(false, true);
  });
  $('file-bg').addEventListener('change', async () => {
    const file = $<HTMLInputElement>('file-bg').files?.[0];
    $<HTMLInputElement>('file-bg').value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) return toast('Image is larger than 8 MB.');
    bg().image = { src: await readFile(file), fit: 'cover', opacity: 1 };
    syncTicketPanel();
    afterChange(false, true);
  });
  $('bg-img-fit').addEventListener('change', () => {
    if (bg().image) bg().image!.fit = $<HTMLSelectElement>('bg-img-fit').value as any;
    afterChange(false, true);
  });
  $('bg-img-opacity').addEventListener('input', () => {
    if (bg().image) bg().image!.opacity = parseFloat($<HTMLInputElement>('bg-img-opacity').value) || 0;
    afterChange();
  });
  const patternChange = () => {
    const kind = $<HTMLSelectElement>('bg-pattern').value as any;
    bg().pattern = kind === 'none' ? undefined : {
      kind,
      color: $<HTMLInputElement>('bg-pattern-color').value,
      opacity: parseFloat($<HTMLInputElement>('bg-pattern-opacity').value) || 0.15,
    };
    afterChange();
  };
  $('bg-pattern').addEventListener('change', patternChange);
  $('bg-pattern-color').addEventListener('input', patternChange);
  $('bg-pattern-opacity').addEventListener('input', patternChange);
}

const DETAIL_FIELDS: { path: string; label: string; multiline?: boolean }[] = [
  { path: 'event.name', label: 'Event name' },
  { path: 'event.artist', label: 'Artist / performer' },
  { path: 'event.subtitle', label: 'Subtitle / tour' },
  { path: 'event.date', label: 'Date' },
  { path: 'event.doors', label: 'Doors open' },
  { path: 'event.starts', label: 'Show starts' },
  { path: 'event.venue', label: 'Venue' },
  { path: 'event.address', label: 'Address' },
  { path: 'event.organizer', label: 'Organizer' },
  { path: 'event.website', label: 'Website' },
  { path: 'tier.name', label: 'Ticket type (tier)' },
  { path: 'tier.price', label: 'Price' },
  { path: 'seat.section', label: 'Section' },
  { path: 'seat.row', label: 'Row' },
  { path: 'seat.seat', label: 'Seat' },
  { path: 'seat.gate', label: 'Gate' },
  { path: 'event.terms', label: 'Terms and conditions', multiline: true },
];

function getPath(obj: any, path: string): string {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj) ?? '';
}
function setPath(obj: any, path: string, value: string) {
  const parts = path.split('.');
  let o = obj;
  for (const p of parts.slice(0, -1)) o = o[p] ??= {};
  o[parts[parts.length - 1]] = value;
}

function renderDetailsForm() {
  const root = $('details-form');
  root.innerHTML = '';
  const d = details();
  root.append(hint('These fill the {{placeholders}} on the ticket. The ticket ID and QR code are added for each ticket when printing.'));
  const pairs: HTMLElement[] = [];
  for (const f of DETAIL_FIELDS) {
    const input = textInput(f.label, String(getPath(d, f.path)), (v) => { setPath(d, f.path, v); afterChange(); }, f.multiline);
    if (['event.date', 'event.doors', 'event.starts', 'tier.name', 'tier.price', 'seat.section', 'seat.row', 'seat.seat', 'seat.gate'].includes(f.path)) {
      pairs.push(input.el);
      if (pairs.length === 2) root.append(row(...pairs.splice(0)));
    } else {
      if (pairs.length) root.append(row(...pairs.splice(0), document.createElement('div')));
      root.append(input.el);
    }
  }
  if (pairs.length) root.append(row(...pairs.splice(0), document.createElement('div')));
  root.append(selectInput('Re-entry', d.tier.reentry === undefined ? '' : String(d.tier.reentry), [['', 'Not shown'], ['true', 'Allowed'], ['false', 'Not allowed']], (v) => {
    d.tier.reentry = v === '' ? undefined : v === 'true';
    afterChange(false, true);
  }));

  const customLabel = document.createElement('label');
  customLabel.textContent = 'Extra details (use as {{custom.name}})';
  root.append(customLabel);
  for (const key of Object.keys(d.custom ?? {})) {
    const line = document.createElement('div');
    line.style.cssText = 'display:grid;grid-template-columns:90px 1fr auto;gap:6px;align-items:center';
    const k = document.createElement('code');
    k.textContent = key;
    k.style.fontSize = '11px';
    const v = document.createElement('input');
    v.type = 'text';
    v.value = d.custom![key];
    v.addEventListener('input', () => { d.custom![key] = v.value; afterChange(); });
    line.append(k, v, button('✕', 'Remove', () => { delete d.custom![key]; renderDetailsForm(); afterChange(true, true); }, 'danger'));
    root.append(line);
  }
  const add = document.createElement('div');
  add.style.cssText = 'display:grid;grid-template-columns:1fr auto;gap:6px';
  const name = document.createElement('input');
  name.type = 'text';
  name.placeholder = 'e.g. dressCode';
  add.append(name, button('+ Add detail', 'Add a custom detail', () => {
    const key = name.value.trim().replace(/[^a-zA-Z0-9_]/g, '');
    if (!key) return toast('Type a short name using letters and numbers');
    d.custom = { ...(d.custom ?? {}), [key]: d.custom?.[key] ?? '' };
    renderDetailsForm();
    renderInspector();
    commit();
  }));
  root.append(add);
}

// ── Templates modal ─────────────────────────────────────────────────────────

function blankDesign(): TicketDesign {
  return {
    format: DESIGN_FORMAT,
    name: 'Blank ticket',
    size: { width: 139.7, height: 50.8, bleed: 3, safe: 3, preset: 'standard' },
    background: { color: '#ffffff' },
    elements: [
      { id: 'qr', name: 'QR code', type: 'qr', x: 104.85, y: 4.5, width: 30, height: 30, color: '#000000', background: '#ffffff', quietZone: 2, errorCorrection: 'M' },
      { id: 'ticket-id', name: 'Ticket ID', type: 'text', x: 103, y: 36, width: 33.7, height: 3.5, text: '{{ticket.id}}', font: baseFont({ family: FONT_CHOICES[8].family, size: 7.5, weight: 700, color: '#111111', align: 'center' }) },
      { id: 'event-name', name: 'Event name', type: 'text', x: 8, y: 8, width: 85, height: 8, text: '{{event.name}}', font: baseFont({ size: 18, weight: 800, color: '#111111' }) },
    ],
  };
}

function openTemplates() {
  const grid = $('tpl-grid');
  grid.innerHTML = '';
  const options = [...TEMPLATES.map((t) => ({ label: t.label, create: t.create })), { label: 'Blank: start from scratch', create: blankDesign }];
  for (const opt of options) {
    let d = opt.create();
    const same = Math.abs(d.size.width - design.size.width) < 0.01 && Math.abs(d.size.height - design.size.height) < 0.01;
    if (!same) d = resizeDesign(d, design.size.width, design.size.height, design.size.preset);
    const card = document.createElement('button');
    card.className = 'tpl';
    card.innerHTML = renderTicketSvg(d, previewFields(), { bleed: false, idPrefix: `tp${Math.random().toString(36).slice(2, 6)}` });
    const title = document.createElement('b');
    title.textContent = opt.label;
    card.append(title);
    card.addEventListener('click', () => {
      d.details = design.details;
      d.fonts = design.fonts;
      d.name = opt.label.split(':')[0];
      $('tpl-modal').classList.remove('open');
      loadDesign(d, `Template "${d.name}" applied. Ctrl+Z to undo.`);
    });
    grid.append(card);
  }
  $('tpl-modal').classList.add('open');
}

// ── Print modal ─────────────────────────────────────────────────────────────

let lastPrintHtml = '';

function printLayout(): PrintLayout {
  const mode = $<HTMLSelectElement>('pr-mode').value;
  if (mode === 'single') return { mode: 'single', includeBleed: $<HTMLInputElement>('pr-bleed').checked };
  const paper = $<HTMLSelectElement>('pr-paper').value;
  return { mode: 'sheet', paper, landscape: bestOrientation(design, paper), cropMarks: $<HTMLInputElement>('pr-crop').checked };
}

function renderPrintPreview() {
  const layout = printLayout();
  $('pr-sheet-opts').style.display = layout.mode === 'sheet' ? '' : 'none';
  $('pr-bleed-wrap').style.display = layout.mode === 'single' ? '' : 'none';
  const count = Math.max(1, Math.min(100, parseInt($<HTMLInputElement>('pr-count').value) || 8));
  const tiers = design.details?.tier;
  const tickets = Array.from({ length: count }, (_, i) =>
    sampleFields({ ...details(), tier: { ...tiers!, name: tiers?.name ?? 'General' } }, i + 1, formatTicketId({ eventId: 2027, tier: 0, serial: i + 1 })),
  );
  try {
    const doc = buildPrintDocument(design, tickets, layout, `${design.name} · print proof`);
    lastPrintHtml = doc.html;
    const frame = $<HTMLIFrameElement>('pr-frame');
    const pageMm = layout.mode === 'sheet'
      ? sheetGrid(design, layout).paperWidth
      : design.size.width + (layout.includeBleed ? 2 * design.size.bleed : 0);
    const zoom = Math.min(1, (frame.clientWidth - 24) / (pageMm * MM_PX));
    frame.srcdoc = doc.html.replace('</head>', `<style>@media screen{body{zoom:${zoom.toFixed(3)};padding-top:8px}}</style></head>`);
    const issues = preflight(design).filter((i) => i.level === 'error').length;
    $('pr-summary').textContent =
      (layout.mode === 'sheet'
        ? `${doc.perPage} tickets per sheet${layout.landscape ? ' (landscape)' : ''} · ${doc.pages} sheet${doc.pages > 1 ? 's' : ''}.`
        : `${doc.pages} pages at ${fmt(design.size.width)} × ${fmt(design.size.height)} mm.`) +
      (issues ? ` ⚠ The print check found ${issues} problem${issues > 1 ? 's' : ''}; fix them before the real print run.` : ' ✓ Print check passed.');
  } catch (err) {
    lastPrintHtml = '';
    $<HTMLIFrameElement>('pr-frame').srcdoc = '';
    $('pr-summary').textContent = (err as Error).message;
  }
}

function setupPrintModal() {
  const paper = $<HTMLSelectElement>('pr-paper');
  for (const p of PAPER_SIZES) paper.add(new Option(p.label, p.id));
  for (const id of ['pr-mode', 'pr-paper', 'pr-crop', 'pr-bleed', 'pr-count']) $(id).addEventListener('change', renderPrintPreview);
  $('open-print').addEventListener('click', () => {
    $('print-modal').classList.add('open');
    renderPrintPreview();
  });
  $('print-close').addEventListener('click', () => $('print-modal').classList.remove('open'));
  $('pr-print').addEventListener('click', () => {
    const win = $<HTMLIFrameElement>('pr-frame').contentWindow;
    if (lastPrintHtml && win) win.print();
  });
  $('pr-download').addEventListener('click', () => {
    if (lastPrintHtml) download(`${slug()}-print.html`, lastPrintHtml, 'text/html');
  });
}

// ── Start ───────────────────────────────────────────────────────────────────

function initialDesign(): TicketDesign {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return parseDesign(saved);
  } catch {
    /* ignore a broken or unavailable saved design */
  }
  const d = templateById('neon-night');
  d.details = clone(SAMPLE_DETAILS);
  return d;
}

function setup() {
  design = initialDesign();
  commit();

  const grid = $('add-grid');
  for (const a of ADDERS) {
    const b = button('', a.label, a.add);
    b.innerHTML = '<b></b><span></span>';
    b.querySelector('b')!.textContent = a.icon;
    b.querySelector('span')!.textContent = a.label;
    grid.append(b);
  }

  $('design-name').addEventListener('input', () => {
    design.name = $<HTMLInputElement>('design-name').value;
    commitSoon();
  });
  $('undo').addEventListener('click', undo);
  $('redo').addEventListener('click', redo);
  $('zoom-in').addEventListener('click', () => zoomBy(1.2));
  $('zoom-out').addEventListener('click', () => zoomBy(1 / 1.2));
  $('zoom-fit').addEventListener('click', zoomToFit);
  $('guides').addEventListener('change', () => {
    showGuides = $<HTMLInputElement>('guides').checked;
    renderCanvas();
  });
  $('open-templates').addEventListener('click', openTemplates);
  $('tpl-close').addEventListener('click', () => $('tpl-modal').classList.remove('open'));
  $('save-file').addEventListener('click', () => {
    download(`${slug()}.ticket-design.json`, JSON.stringify(design, null, 2), 'application/json');
    toast('Design saved. Use it to print real tickets.');
  });
  $('open-file').addEventListener('click', () => $<HTMLInputElement>('file-design').click());
  $('file-design').addEventListener('change', async () => {
    const input = $<HTMLInputElement>('file-design');
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      loadDesign(parseDesign(await file.text()), `Opened "${file.name}"`);
    } catch (err) {
      toast((err as Error).message);
    }
  });
  $('file-image').addEventListener('change', () => {
    const input = $<HTMLInputElement>('file-image');
    const file = input.files?.[0];
    input.value = '';
    if (file) onImageFile(file);
  });
  $('font-upload').addEventListener('click', () => $<HTMLInputElement>('file-font').click());
  $('file-font').addEventListener('change', () => {
    const input = $<HTMLInputElement>('file-font');
    const file = input.files?.[0];
    input.value = '';
    if (file) onFontFile(file);
  });
  $('export-svg').addEventListener('click', exportPng);

  document.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement).tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !typing) {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y' && !typing) {
      e.preventDefault();
      redo();
      return;
    }
    if (typing) return;
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal.open').forEach((m) => m.classList.remove('open'));
      select(null);
      return;
    }
    const el = selected();
    if (!el) return;
    if (mod && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      duplicateSelected();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteSelected();
    } else if (e.key.startsWith('Arrow') && !el.locked) {
      e.preventDefault();
      const step = e.shiftKey ? 5 : 0.5;
      if (e.key === 'ArrowLeft') el.x -= step;
      if (e.key === 'ArrowRight') el.x += step;
      if (e.key === 'ArrowUp') el.y -= step;
      if (e.key === 'ArrowDown') el.y += step;
      el.x = round(el.x, 0.01);
      el.y = round(el.y, 0.01);
      renderCanvas();
      syncPositionInputs();
      renderIssues();
      commitSoon();
    }
  });
  document.querySelectorAll('.modal').forEach((m) =>
    m.addEventListener('click', (e) => {
      if (e.target === m) m.classList.remove('open');
    }),
  );
  window.addEventListener('resize', () => positionSelection());

  setupTicketPanel();
  setupCanvasEvents();
  setupPrintModal();
  renderAll();
  updateUndoButtons();
  requestAnimationFrame(zoomToFit);

  // Hook for automated checks.
  (window as any).__designer = { get design() { return design; }, select, undo, redo, openTemplates, renderPrintPreview };
}

setup();

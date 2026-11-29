/** Validation, resizing and print-readiness checks for designs. */

import { contrastRatio, isHexColor, luminance } from './color.ts';
import { fillPlaceholders, SAMPLE_FIELDS } from './fields.ts';
import { isSafeImageSource, layoutLines, PT_TO_MM } from './render.ts';
import { DESIGN_FORMAT, type DesignElement, type TicketDesign } from './types.ts';

const ELEMENT_TYPES = ['text', 'image', 'qr', 'rect', 'ellipse', 'line', 'microtext', 'guilloche', 'foil'];

export class DesignError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DesignError';
  }
}

/** Parses and checks a design loaded from a file. Throws DesignError with a clear message. */
export function parseDesign(input: string | unknown): TicketDesign {
  let d: any;
  try {
    d = typeof input === 'string' ? JSON.parse(input) : input;
  } catch {
    throw new DesignError('This file is not valid JSON');
  }
  if (!d || typeof d !== 'object') throw new DesignError('Design must be an object');
  if (d.format !== DESIGN_FORMAT) throw new DesignError(`Not a ticket design (expected format "${DESIGN_FORMAT}")`);
  const num = (v: unknown, what: string) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new DesignError(`${what} must be a number`);
    return v;
  };
  const s = d.size ?? {};
  for (const k of ['width', 'height', 'bleed', 'safe']) num(s[k], `size.${k}`);
  if (s.width < 30 || s.height < 20 || s.width > 450 || s.height > 450) {
    throw new DesignError('Ticket size must be between 30 × 20 mm and 450 × 450 mm');
  }
  if (!d.background || typeof d.background !== 'object') throw new DesignError('background is missing');
  if (!Array.isArray(d.elements)) throw new DesignError('elements must be a list');
  const ids = new Set<string>();
  for (const [i, el] of d.elements.entries()) {
    if (!el || !ELEMENT_TYPES.includes(el.type)) throw new DesignError(`Element ${i + 1} has an unknown type`);
    if (typeof el.id !== 'string' || !el.id) throw new DesignError(`Element ${i + 1} needs an id`);
    if (ids.has(el.id)) throw new DesignError(`Two elements share the id "${el.id}"`);
    ids.add(el.id);
    for (const k of ['x', 'y', 'width', 'height']) num(el[k], `${el.id}.${k}`);
    if (el.type === 'text' && (typeof el.text !== 'string' || !el.font)) throw new DesignError(`Text element "${el.id}" is incomplete`);
  }
  return d as TicketDesign;
}

/** Scales a design to a new ticket size, keeping the layout and keeping QR codes square. */
export function resizeDesign(design: TicketDesign, width: number, height: number, preset?: string): TicketDesign {
  const sx = width / design.size.width;
  const sy = height / design.size.height;
  const s = Math.min(sx, sy);
  const copy: TicketDesign = structuredClone(design);
  copy.size = { ...copy.size, width, height, preset };
  copy.elements = copy.elements.map((el) => {
    const out = { ...el, x: el.x * sx, y: el.y * sy, width: el.width * sx, height: el.height * sy } as DesignElement;
    if (out.type === 'qr') {
      const side = Math.min(el.width, el.height) * s;
      const cx = (el.x + el.width / 2) * sx;
      const cy = (el.y + el.height / 2) * sy;
      Object.assign(out, { x: cx - side / 2, y: cy - side / 2, width: side, height: side });
    }
    if (out.type === 'text' && el.type === 'text') out.font = { ...el.font, size: Math.round(el.font.size * s * 10) / 10 };
    return out;
  });
  return copy;
}

export type IssueLevel = 'error' | 'warning' | 'info';

export interface PreflightIssue {
  level: IssueLevel;
  message: string;
  elementId?: string;
}

/**
 * Print-readiness checks. Errors mean tickets may not scan or print correctly
 * and should block printing. Warnings are worth fixing.
 */
export function preflight(design: TicketDesign, imageDpiTarget = 250): PreflightIssue[] {
  const issues: PreflightIssue[] = [];
  const { width: W, height: H, bleed, safe } = design.size;
  const add = (level: IssueLevel, message: string, el?: DesignElement) =>
    issues.push({ level, message, elementId: el?.id });
  const label = (el: DesignElement) => `"${el.name ?? el.id}"`;
  const visible = design.elements.filter((e) => !e.hidden);

  if (bleed < 2) add('warning', `Bleed is ${bleed} mm. Print shops usually need 3 mm. (0 is fine for thermal ticket printers.)`);
  if (safe < 2.5) add('warning', `Safe zone is ${safe} mm. Keep at least 3 mm so the cutter never touches text.`);

  const qrs = visible.filter((e) => e.type === 'qr');
  if (qrs.length === 0) add('error', 'The design has no QR code. Tickets cannot be checked at the gate.');
  if (qrs.length > 1) add('warning', 'The design has more than one QR code. Gate staff may scan the wrong one.');
  for (const el of qrs) {
    if (el.type !== 'qr') continue;
    const side = Math.min(el.width, el.height);
    if (side < 22) add('error', `QR code is ${side.toFixed(1)} mm. Make it at least 25 mm so every scanner reads it.`, el);
    else if (side < 25) add('warning', `QR code is ${side.toFixed(1)} mm. 25–35 mm scans best from paper.`, el);
    if (!isHexColor(el.color) || !isHexColor(el.background)) add('error', 'QR colours must be solid colours.', el);
    else {
      const ratio = contrastRatio(el.color, el.background);
      if (luminance(el.color) > luminance(el.background)) add('error', 'QR code is inverted (light on dark). Many scanners cannot read it.', el);
      else if (ratio < 7) add('error', `QR contrast is ${ratio.toFixed(1)}:1. Use at least 7:1 (dark on light), ideally black on white.`, el);
    }
    if (el.quietZone < 2) add('error', 'QR quiet zone (white border) must be at least 2 modules.', el);
    if (el.rotate && el.rotate % 90 !== 0) add('warning', 'Rotated QR codes scan more slowly. Keep it straight.', el);
    if (el.opacity !== undefined && el.opacity < 1) add('error', 'QR code must be fully opaque.', el);
    if (el.x < safe || el.y < safe || el.x + side > W - safe || el.y + side > H - safe) {
      add('error', 'QR code must sit fully inside the safe zone so it is never cut.', el);
    }
    const covering = visible.slice(visible.indexOf(el) + 1).filter((o) => o.type !== 'line' && overlaps(o, el));
    for (const o of covering) add('error', `${label(o)} covers the QR code.`, o);
  }

  const hasId = visible.some((e) => e.type === 'text' && /\{\{\s*ticket\.id\s*\}\}/.test(e.text));
  if (!hasId) add('warning', 'Print the ticket ID ({{ticket.id}}) so staff can type it if the QR is damaged.');

  for (const el of visible) {
    if (el.type === 'text') {
      if (el.font.size < 5) add('warning', `${label(el)} is ${el.font.size} pt. Below 5 pt is hard to read (use Microtext for security text).`, el);
      if (!isHexColor(el.font.color)) add('error', `${label(el)} has an invalid colour.`, el);
      if (outsideSafe(el, W, H, safe)) add('warning', `${label(el)} is outside the safe zone and may be cut.`, el);
      const text = fillPlaceholders(el.text, SAMPLE_FIELDS);
      const lines = layoutLines(el, el.font.uppercase ? text.toUpperCase() : text);
      const lineHeight = el.font.size * PT_TO_MM * (el.font.lineHeight || 1.2);
      if (lines.length * lineHeight > el.height + lineHeight * 0.6) add('warning', `${label(el)} may be taller than its box with long text.`, el);
      const longest = Math.max(...lines.map((l) => l.length));
      const estWidth = longest * el.font.size * PT_TO_MM * (0.5 + el.font.letterSpacing);
      if (!el.wrap && estWidth > el.width * 1.08) add('warning', `${label(el)} may be wider than its box with the sample text. Turn on wrapping or make it smaller.`, el);
    }
    if (el.type === 'image') {
      if (!isSafeImageSource(el.src)) add('error', `${label(el)} has no image or an unsupported image source.`, el);
      if (el.pixelWidth && el.pixelHeight) {
        const dpi = Math.min(el.pixelWidth / (el.width / 25.4), el.pixelHeight / (el.height / 25.4));
        if (dpi < 150) add('error', `${label(el)} is only ${Math.round(dpi)} DPI at this size and will print blurry. Use a larger image.`, el);
        else if (dpi < imageDpiTarget) add('warning', `${label(el)} is ${Math.round(dpi)} DPI. 300 DPI is ideal for print.`, el);
      }
    }
  }

  if (design.background.image && !isSafeImageSource(design.background.image.src)) {
    add('error', 'Background image is missing or unsupported.');
  }
  return issues;
}

function overlaps(a: DesignElement, b: DesignElement): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function outsideSafe(el: DesignElement, W: number, H: number, safe: number): boolean {
  return el.x < safe - 0.01 || el.y < safe - 0.01 || el.x + el.width > W - safe + 0.01 || el.y + el.height > H - safe + 0.01;
}

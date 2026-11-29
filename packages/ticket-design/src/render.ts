/**
 * Renders a ticket design to SVG: vector, sharp at any printer resolution,
 * and identical in the browser designer and in the print tool.
 */

import QRCode from 'qrcode';
import { safeColor } from './color.ts';
import { fillPlaceholders } from './fields.ts';
import type {
  Background,
  DesignElement,
  FoilElement,
  GuillocheElement,
  ImageElement,
  LineElement,
  MicrotextElement,
  QrElement,
  ShapeElement,
  TextElement,
  TicketDesign,
  TicketFields,
} from './types.ts';

export const PT_TO_MM = 25.4 / 72;

export interface RenderOptions {
  /** Include the bleed area around the ticket (for professional printing). Default true. */
  bleed?: boolean;
  /** Draw the cut line (red) and safe zone (blue). For the designer only. */
  guides?: boolean;
  /** Prefix for internal IDs; must be unique when several tickets share one page. */
  idPrefix?: string;
  /** Adds data-element-id attributes so the designer can select and drag elements. */
  interactive?: boolean;
}

const n = (v: number) => (Math.round(v * 1000) / 1000).toString();

export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
}

const SAFE_IMAGE = /^(data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,[a-z0-9+/=\s]+|https:\/\/[^\s"'<>]+)$/i;
const SAFE_FONT = /^data:(font\/[a-z0-9+.-]+|application\/(font-[a-z0-9+.-]+|x-font-[a-z0-9+.-]+|octet-stream));base64,[a-z0-9+/=\s]+$/i;

export function isSafeImageSource(src: string): boolean {
  return SAFE_IMAGE.test(src);
}

function safeFontFamily(family: string): string {
  const clean = family.replace(/["'<>;{}\\]/g, '').trim() || 'sans-serif';
  const generic = ['serif', 'sans-serif', 'monospace', 'cursive', 'system-ui'];
  return clean
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean)
    .map((f) => (generic.includes(f) ? f : `'${f}'`))
    .join(', ');
}

/** Small deterministic random generator, so per-ticket patterns are repeatable. */
function seeded(seed: number): () => number {
  let a = seed >>> 0 || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Background ──────────────────────────────────────────────────────────────

function renderBackground(bg: Background, design: TicketDesign, p: string, defs: string[]): string {
  const { width: W, height: H, bleed: b } = design.size;
  const box = `x="${n(-b)}" y="${n(-b)}" width="${n(W + 2 * b)}" height="${n(H + 2 * b)}"`;
  let out = `<rect ${box} fill="${safeColor(bg.color, '#ffffff')}"/>`;

  if (bg.gradient) {
    const a = ((bg.gradient.angle ?? 0) * Math.PI) / 180;
    const [dx, dy] = [Math.cos(a) / 2, Math.sin(a) / 2];
    defs.push(
      `<linearGradient id="${p}-bg" x1="${n(0.5 - dx)}" y1="${n(0.5 - dy)}" x2="${n(0.5 + dx)}" y2="${n(0.5 + dy)}">` +
        `<stop offset="0" stop-color="${safeColor(bg.gradient.from)}"/><stop offset="1" stop-color="${safeColor(bg.gradient.to)}"/></linearGradient>`,
    );
    out += `<rect ${box} fill="url(#${p}-bg)"/>`;
  }

  if (bg.image && isSafeImageSource(bg.image.src)) {
    out += `<image ${box} href="${escapeXml(bg.image.src)}" preserveAspectRatio="${fitToAspect(bg.image.fit)}" opacity="${n(clamp01(bg.image.opacity))}"/>`;
  }

  if (bg.pattern && bg.pattern.kind !== 'none') {
    out += `<g opacity="${n(clamp01(bg.pattern.opacity))}" fill="none" stroke="${safeColor(bg.pattern.color)}" stroke-width="0.15">`;
    out += patternPaths(bg.pattern.kind, -b, -b, W + 2 * b, H + 2 * b, safeColor(bg.pattern.color));
    out += '</g>';
  }
  return out;
}

function patternPaths(kind: string, x: number, y: number, w: number, h: number, color: string): string {
  let d = '';
  if (kind === 'diagonal') {
    for (let i = -h; i < w; i += 2.2) d += `M${n(x + i)} ${n(y + h)}L${n(x + i + h)} ${n(y)}`;
    return `<path d="${d}"/>`;
  }
  if (kind === 'dots') {
    let dots = '';
    for (let yy = y + 1.5; yy < y + h; yy += 3) {
      for (let xx = x + 1.5; xx < x + w; xx += 3) dots += `<circle cx="${n(xx)}" cy="${n(yy)}" r="0.35" fill="${color}" stroke="none"/>`;
    }
    return dots;
  }
  if (kind === 'waves') {
    for (let yy = y; yy < y + h + 3; yy += 2.5) {
      d += `M${n(x)} ${n(yy)}`;
      for (let xx = x; xx <= x + w; xx += 1) d += `L${n(xx)} ${n(yy + Math.sin((xx - x) / 3) * 0.8)}`;
    }
    return `<path d="${d}"/>`;
  }
  // guilloche fill: concentric rosettes across the whole background
  return guillochePath(x, y, w, h, 7, 0.15);
}

/** Overlapping hypotrochoid curves scaled into the box. */
function guillochePath(x: number, y: number, w: number, h: number, seed: number, _stroke: number): string {
  const rand = seeded(seed);
  let d = '';
  const curves = 3;
  for (let c = 0; c < curves; c++) {
    const R = 5 + Math.floor(rand() * 4);
    const r = 1 + Math.floor(rand() * 3) + rand() * 0.5;
    const dd = 1 + rand() * 3;
    const pts: [number, number][] = [];
    const steps = 900;
    const turns = 2 * Math.PI * 12;
    for (let i = 0; i <= steps; i++) {
      const t = (turns * i) / steps;
      pts.push([(R - r) * Math.cos(t) + dd * Math.cos(((R - r) / r) * t), (R - r) * Math.sin(t) - dd * Math.sin(((R - r) / r) * t)]);
    }
    const max = R - r + dd;
    const sx = w / (2 * max);
    const sy = h / (2 * max);
    d += pts.map(([px, py], i) => `${i ? 'L' : 'M'}${n(x + w / 2 + px * sx)} ${n(y + h / 2 + py * sy)}`).join('');
  }
  return `<path d="${d}"/>`;
}

// ── Elements ────────────────────────────────────────────────────────────────

function clamp01(v: number | undefined): number {
  return v === undefined || Number.isNaN(v) ? 1 : Math.min(1, Math.max(0, v));
}

function fitToAspect(fit: string): string {
  return fit === 'cover' ? 'xMidYMid slice' : fit === 'fill' ? 'none' : 'xMidYMid meet';
}

/** Splits text into lines that fit the width, using an average character width estimate. */
export function layoutLines(el: TextElement, text: string): string[] {
  const sizeMm = el.font.size * PT_TO_MM;
  const raw = text.split('\n');
  if (!el.wrap) return raw;
  const charW = sizeMm * (0.5 + (el.font.weight >= 600 ? 0.04 : 0)) + el.font.letterSpacing * sizeMm;
  const maxChars = Math.max(1, Math.floor(el.width / charW));
  const out: string[] = [];
  for (const para of raw) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (next.length > maxChars && line) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

function renderText(el: TextElement, fields: TicketFields, defsFonts: Set<string>): string {
  let text = fillPlaceholders(el.text, fields);
  if (el.font.uppercase) text = text.toUpperCase();
  const lines = layoutLines(el, text);
  const size = el.font.size * PT_TO_MM;
  const lh = size * (el.font.lineHeight || 1.2);
  const anchor = el.font.align === 'center' ? 'middle' : el.font.align === 'right' ? 'end' : 'start';
  const x = el.font.align === 'center' ? el.x + el.width / 2 : el.font.align === 'right' ? el.x + el.width : el.x;
  defsFonts.add(el.font.family);
  const attrs = [
    `font-family="${escapeXml(safeFontFamily(el.font.family))}"`,
    `font-size="${n(size)}"`,
    `font-weight="${Math.round(Math.min(900, Math.max(100, el.font.weight)) / 100) * 100}"`,
    el.font.italic ? 'font-style="italic"' : '',
    `fill="${safeColor(el.font.color)}"`,
    `text-anchor="${anchor}"`,
    el.font.letterSpacing ? `letter-spacing="${n(el.font.letterSpacing * size)}"` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const tspans = lines
    .map((line, i) => `<tspan x="${n(x)}" y="${n(el.y + size * 0.82 + i * lh)}">${escapeXml(line)}</tspan>`)
    .join('');
  return `<text ${attrs} xml:space="preserve">${tspans}</text>`;
}

function roundedClip(p: string, id: string, x: number, y: number, w: number, h: number, r: number, defs: string[]): string {
  const cid = `${p}-clip-${id}`;
  defs.push(`<clipPath id="${cid}"><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}"/></clipPath>`);
  return cid;
}

function renderImage(el: ImageElement, p: string, defs: string[]): string {
  if (!isSafeImageSource(el.src)) return '';
  const clip = el.radius ? ` clip-path="url(#${roundedClip(p, el.id, el.x, el.y, el.width, el.height, el.radius, defs)})"` : '';
  return `<image x="${n(el.x)}" y="${n(el.y)}" width="${n(el.width)}" height="${n(el.height)}" href="${escapeXml(el.src)}" preserveAspectRatio="${fitToAspect(el.fit)}"${clip}/>`;
}

export function qrModules(token: string, errorCorrection: QrElement['errorCorrection']): { size: number; get: (r: number, c: number) => boolean } {
  const qr = QRCode.create(token, { errorCorrectionLevel: errorCorrection });
  const size = qr.modules.size;
  const data = qr.modules.data;
  return { size, get: (r, c) => data[r * size + c] === 1 };
}

function renderQr(el: QrElement, fields: TicketFields): string {
  const m = qrModules(fields.ticket.token, el.errorCorrection);
  const side = Math.min(el.width, el.height);
  const qz = Math.max(0, el.quietZone);
  const unit = side / (m.size + 2 * qz);
  const ox = el.x + qz * unit;
  const oy = el.y + qz * unit;
  let d = '';
  for (let r = 0; r < m.size; r++) {
    let c = 0;
    while (c < m.size) {
      if (!m.get(r, c)) {
        c++;
        continue;
      }
      const start = c;
      while (c < m.size && m.get(r, c)) c++;
      // tiny overlap avoids hairline gaps between modules in some PDF viewers
      d += `M${n(ox + start * unit)} ${n(oy + r * unit)}h${n((c - start) * unit)}v${n(unit + 0.01)}h${n(-(c - start) * unit)}z`;
    }
  }
  return (
    `<rect x="${n(el.x)}" y="${n(el.y)}" width="${n(side)}" height="${n(side)}" rx="${n(el.radius ?? 0)}" fill="${safeColor(el.background, '#ffffff')}"/>` +
    `<path d="${d}" fill="${safeColor(el.color)}" shape-rendering="crispEdges"/>`
  );
}

function renderShape(el: ShapeElement): string {
  const stroke = el.stroke && el.strokeWidth ? ` stroke="${safeColor(el.stroke)}" stroke-width="${n(el.strokeWidth)}"` : '';
  if (el.type === 'ellipse') {
    return `<ellipse cx="${n(el.x + el.width / 2)}" cy="${n(el.y + el.height / 2)}" rx="${n(el.width / 2)}" ry="${n(el.height / 2)}" fill="${safeColor(el.fill)}"${stroke}/>`;
  }
  return `<rect x="${n(el.x)}" y="${n(el.y)}" width="${n(el.width)}" height="${n(el.height)}" rx="${n(el.radius ?? 0)}" fill="${safeColor(el.fill)}"${stroke}/>`;
}

function renderLine(el: LineElement): string {
  const dash = el.dashed ? ` stroke-dasharray="${n(el.strokeWidth * 4)} ${n(el.strokeWidth * 3)}"` : '';
  return `<line x1="${n(el.x)}" y1="${n(el.y)}" x2="${n(el.x + el.width)}" y2="${n(el.y + el.height)}" stroke="${safeColor(el.color)}" stroke-width="${n(el.strokeWidth)}" stroke-linecap="round"${dash}/>`;
}

function renderMicrotext(el: MicrotextElement, fields: TicketFields, p: string, defs: string[]): string {
  const text = fillPlaceholders(el.text, fields);
  if (!text.trim()) return '';
  const size = el.size * PT_TO_MM;
  const repeats = Math.ceil(el.width / Math.max(0.1, text.length * size * 0.5)) + 1;
  const line = escapeXml(`${text} · `.repeat(repeats));
  const clip = roundedClip(p, el.id, el.x, el.y, el.width, el.height, 0, defs);
  let rows = '';
  for (let yy = el.y + size; yy <= el.y + el.height + 0.01; yy += size * 1.25) {
    rows += `<tspan x="${n(el.x)}" y="${n(yy)}">${line}</tspan>`;
  }
  return `<text clip-path="url(#${clip})" font-family="Arial, sans-serif" font-size="${n(size)}" fill="${safeColor(el.color)}">${rows}</text>`;
}

function renderGuilloche(el: GuillocheElement, fields: TicketFields): string {
  const seed = el.uniquePerTicket ? fields.ticket.serial * 2654435761 : 7;
  return `<g fill="none" stroke="${safeColor(el.color)}" stroke-width="${n(el.strokeWidth)}">${guillochePath(el.x, el.y, el.width, el.height, seed, el.strokeWidth)}</g>`;
}

const FOIL_STOPS: Record<FoilElement['finish'], string[]> = {
  silver: ['#8e9399', '#f4f5f7', '#b9bdc2', '#ffffff', '#9aa0a6'],
  gold: ['#a8792a', '#f6e27a', '#c99a3b', '#fff4c2', '#b8862f'],
  holographic: ['#ff9ad5', '#9ad8ff', '#c4ff9a', '#fff59a', '#c89aff'],
};

function renderFoil(el: FoilElement, p: string, defs: string[]): string {
  const gid = `${p}-foil-${el.id}`;
  const stops = FOIL_STOPS[el.finish] ?? FOIL_STOPS.silver;
  defs.push(
    `<linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">${stops
      .map((c, i) => `<stop offset="${n(i / (stops.length - 1))}" stop-color="${c}"/>`)
      .join('')}</linearGradient>`,
  );
  const label = el.label
    ? `<text x="${n(el.x + el.width / 2)}" y="${n(el.y + el.height / 2 + 0.8)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="2.2" letter-spacing="0.6" fill="#00000066">${escapeXml(el.label)}</text>`
    : '';
  return `<rect x="${n(el.x)}" y="${n(el.y)}" width="${n(el.width)}" height="${n(el.height)}" rx="${n(el.radius ?? 0)}" fill="url(#${gid})"/>${label}`;
}

function renderElement(el: DesignElement, fields: TicketFields, p: string, defs: string[], fonts: Set<string>): string {
  switch (el.type) {
    case 'text':
      return renderText(el, fields, fonts);
    case 'image':
      return renderImage(el, p, defs);
    case 'qr':
      return renderQr(el, fields);
    case 'rect':
    case 'ellipse':
      return renderShape(el);
    case 'line':
      return renderLine(el);
    case 'microtext':
      return renderMicrotext(el, fields, p, defs);
    case 'guilloche':
      return renderGuilloche(el, fields);
    case 'foil':
      return renderFoil(el, p, defs);
    default:
      return '';
  }
}

// ── Ticket ──────────────────────────────────────────────────────────────────

export function renderTicketSvg(design: TicketDesign, fields: TicketFields, options: RenderOptions = {}): string {
  const { width: W, height: H, bleed, safe } = design.size;
  const withBleed = options.bleed ?? true;
  const b = withBleed ? bleed : 0;
  const p = (options.idPrefix ?? `t${fields.ticket.serial}`).replace(/[^a-zA-Z0-9_-]/g, '');
  const defs: string[] = [];
  const fonts = new Set<string>();

  const body: string[] = [renderBackground(design.background, design, p, defs)];
  for (const el of design.elements) {
    if (el.hidden) continue;
    const inner = renderElement(el, fields, p, defs, fonts);
    if (!inner) continue;
    const attrs: string[] = [];
    if (el.rotate) {
      const cx = el.x + el.width / 2;
      const cy = el.y + el.height / 2;
      attrs.push(`transform="rotate(${n(el.rotate)} ${n(cx)} ${n(cy)})"`);
    }
    if (el.opacity !== undefined && el.opacity < 1) attrs.push(`opacity="${n(clamp01(el.opacity))}"`);
    if (options.interactive) attrs.push(`data-element-id="${escapeXml(el.id)}"`);
    body.push(`<g${attrs.length ? ' ' + attrs.join(' ') : ''}>${inner}</g>`);
  }

  if (options.guides) {
    body.push(
      `<rect x="0" y="0" width="${n(W)}" height="${n(H)}" fill="none" stroke="#ff2d55" stroke-width="0.25" stroke-dasharray="1.2 0.8" pointer-events="none"/>`,
      `<rect x="${n(safe)}" y="${n(safe)}" width="${n(W - 2 * safe)}" height="${n(H - 2 * safe)}" fill="none" stroke="#0a84ff" stroke-width="0.2" stroke-dasharray="0.6 0.6" pointer-events="none"/>`,
    );
  }

  const fontFaces = (design.fonts ?? [])
    .filter((f) => SAFE_FONT.test(f.src) && fonts.has(f.family))
    .map((f) => `@font-face{font-family:'${f.family.replace(/["'<>;{}\\]/g, '')}';src:url(${f.src});}`)
    .join('');
  const style = fontFaces ? `<style>${fontFaces}</style>` : '';
  const clip = withBleed ? '' : ` clip-path="url(#${p}-trim)"`;
  if (!withBleed) defs.push(`<clipPath id="${p}-trim"><rect x="0" y="0" width="${n(W)}" height="${n(H)}"/></clipPath>`);

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(W + 2 * b)}mm" height="${n(H + 2 * b)}mm" ` +
    `viewBox="${n(-b)} ${n(-b)} ${n(W + 2 * b)} ${n(H + 2 * b)}">` +
    `${style}<defs>${defs.join('')}</defs><g${clip}>${body.join('')}</g></svg>`
  );
}

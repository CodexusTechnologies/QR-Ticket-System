/**
 * Ready-made designs. Every template is laid out for the standard
 * 5.5 × 2 in ticket and can be resized to any other size with resizeDesign().
 */

import { DEFAULT_SIZE, FONT_CHOICES } from './presets.ts';
import { DESIGN_FORMAT, type FontStyle, type TicketDesign } from './types.ts';

const SANS = FONT_CHOICES[0].family;
const SERIF = FONT_CHOICES[1].family;
const ELEGANT = FONT_CHOICES[2].family;
const POSTER = FONT_CHOICES[3].family;
const HEAVY = FONT_CHOICES[4].family;
const MONO = FONT_CHOICES[8].family;

function font(partial: Partial<FontStyle>): FontStyle {
  return {
    family: SANS,
    size: 9,
    weight: 400,
    italic: false,
    color: '#111111',
    align: 'left',
    letterSpacing: 0,
    lineHeight: 1.2,
    uppercase: false,
    ...partial,
  };
}

/** A small label with its value underneath, e.g. DATE / Sat 14 March. */
function detail(id: string, x: number, y: number, width: number, label: string, value: string, labelColor: string, valueColor: string) {
  return [
    { id: `${id}-label`, name: `${label} label`, type: 'text' as const, x, y, width, height: 2.5, text: label, font: font({ size: 5.5, color: labelColor, letterSpacing: 0.15, uppercase: true }) },
    { id, name: label, type: 'text' as const, x, y: y + 2.8, width, height: 3.5, text: value, font: font({ size: 8, weight: 700, color: valueColor }) },
  ];
}

/** Elements shared by all templates: the stub with QR, ID, foil and perforation. */
function stub(opts: { qrColor: string; qrBg: string; idColor: string; perf: string; foil: 'silver' | 'gold' | 'holographic' }) {
  return [
    { id: 'perforation', name: 'Tear line', type: 'line' as const, x: 99, y: 0, width: 0, height: 50.8, color: opts.perf, strokeWidth: 0.35, dashed: true },
    { id: 'qr', name: 'QR code', type: 'qr' as const, x: 104.85, y: 4.5, width: 30, height: 30, color: opts.qrColor, background: opts.qrBg, quietZone: 2, errorCorrection: 'M' as const, radius: 1.2 },
    { id: 'ticket-id', name: 'Ticket ID', type: 'text' as const, x: 103, y: 36, width: 33.7, height: 3.5, text: '{{ticket.id}}', font: font({ family: MONO, size: 7.5, weight: 700, color: opts.idColor, align: 'center' as const, letterSpacing: 0.04 }) },
    { id: 'foil', name: 'Foil / hologram', type: 'foil' as const, x: 104.85, y: 41, width: 30, height: 6, finish: opts.foil, radius: 1, label: 'AUTHENTIC' },
  ];
}

export function classicGold(): TicketDesign {
  const gold = '#d4af37';
  return {
    format: DESIGN_FORMAT,
    name: 'Classic Gold',
    size: { ...DEFAULT_SIZE },
    background: { color: '#0f1b33', gradient: { from: '#0f1b33', to: '#1d2f57', angle: 20 }, pattern: { kind: 'guilloche', color: gold, opacity: 0.12 } },
    elements: [
      { id: 'frame', name: 'Gold frame', type: 'rect', x: 3, y: 3, width: 93, height: 44.8, fill: 'none', stroke: gold, strokeWidth: 0.35, radius: 1.5 },
      { id: 'organizer', name: 'Presenter', type: 'text', x: 7, y: 6, width: 86, height: 3, text: '{{event.organizer}} presents', font: font({ family: ELEGANT, size: 6.5, color: gold, letterSpacing: 0.25, uppercase: true }) },
      { id: 'event-name', name: 'Event name', type: 'text', x: 7, y: 10, width: 86, height: 8, text: '{{event.name}}', font: font({ family: SERIF, size: 19, weight: 700, color: '#ffffff' }) },
      { id: 'artist', name: 'Artist', type: 'text', x: 7, y: 18.5, width: 86, height: 4, text: '{{event.artist}} · {{event.subtitle}}', font: font({ family: SERIF, size: 9, italic: true, color: '#e8dcb5' }) },
      ...detail('date', 7, 25, 32, 'Date', '{{event.date}}', gold, '#ffffff'),
      ...detail('doors', 40, 25, 16, 'Doors', '{{event.doors}}', gold, '#ffffff'),
      ...detail('venue', 57, 25, 38, 'Venue', '{{event.venue}}', gold, '#ffffff'),
      { id: 'seat', name: 'Seat', type: 'text', x: 7, y: 33, width: 86, height: 3.5, text: 'SECTION {{seat.section}}   ·   ROW {{seat.row}}   ·   SEAT {{seat.seat}}', font: font({ size: 7.5, weight: 700, color: gold, letterSpacing: 0.08 }) },
      { id: 'tier-badge', name: 'Tier badge', type: 'rect', x: 7, y: 38, width: 28, height: 6.5, fill: gold, radius: 3.25 },
      { id: 'tier', name: 'Tier', type: 'text', x: 7, y: 39.2, width: 28, height: 4, text: '{{tier.name}}', font: font({ size: 8.5, weight: 800, color: '#0f1b33', align: 'center', letterSpacing: 0.12, uppercase: true }) },
      { id: 'price', name: 'Price', type: 'text', x: 38, y: 39.4, width: 30, height: 4, text: '{{tier.price}}', font: font({ size: 8.5, weight: 700, color: '#ffffff' }) },
      { id: 'micro', name: 'Microtext', type: 'microtext', x: 7, y: 45.2, width: 86, height: 1.2, text: '{{ticket.id}} {{event.name}}', color: gold, size: 2.2 },
      ...stub({ qrColor: '#0f1b33', qrBg: '#ffffff', idColor: '#ffffff', perf: gold, foil: 'gold' }),
    ],
  };
}

export function neonNight(): TicketDesign {
  const pink = '#ff2bd6';
  const cyan = '#22e4ff';
  return {
    format: DESIGN_FORMAT,
    name: 'Neon Night',
    size: { ...DEFAULT_SIZE },
    background: { color: '#07010f', gradient: { from: '#140024', to: '#020b1f', angle: 0 }, pattern: { kind: 'waves', color: cyan, opacity: 0.12 } },
    elements: [
      { id: 'glow', name: 'Glow circle', type: 'ellipse', x: 52, y: -22, width: 70, height: 70, fill: '#6a00ff', opacity: 0.35 },
      { id: 'guilloche', name: 'Security pattern', type: 'guilloche', x: 60, y: 4, width: 36, height: 36, color: pink, strokeWidth: 0.12, uniquePerTicket: true, opacity: 0.6 },
      { id: 'date-top', name: 'Date', type: 'text', x: 6, y: 5.5, width: 60, height: 3, text: '{{event.date}} · {{event.venue}}', font: font({ size: 6.5, weight: 600, color: cyan, letterSpacing: 0.12, uppercase: true }) },
      { id: 'artist', name: 'Artist', type: 'text', x: 6, y: 9.5, width: 90, height: 11, text: '{{event.artist}}', font: font({ family: POSTER, size: 22, color: '#ffffff', letterSpacing: 0.02, uppercase: true }) },
      { id: 'event-name', name: 'Event name', type: 'text', x: 6, y: 20.5, width: 90, height: 5, text: '{{event.name}}', font: font({ size: 11, weight: 800, color: pink, letterSpacing: 0.05, uppercase: true }) },
      { id: 'doors', name: 'Doors', type: 'text', x: 6, y: 28.5, width: 70, height: 3, text: 'DOORS {{event.doors}}   ·   SHOW {{event.starts}}   ·   {{custom.ageLimit}}', font: font({ size: 6.5, weight: 600, color: '#d9d0ff', letterSpacing: 0.08 }) },
      { id: 'tier-badge', name: 'Tier badge', type: 'rect', x: 6, y: 35, width: 30, height: 8, fill: 'none', stroke: cyan, strokeWidth: 0.5, radius: 4 },
      { id: 'tier', name: 'Tier', type: 'text', x: 6, y: 36.6, width: 30, height: 4, text: '{{tier.name}}', font: font({ size: 9.5, weight: 900, color: cyan, align: 'center', letterSpacing: 0.15, uppercase: true }) },
      { id: 'price', name: 'Price', type: 'text', x: 40, y: 37, width: 40, height: 4, text: '{{tier.price}}', font: font({ size: 9, weight: 700, color: '#ffffff' }) },
      { id: 'terms', name: 'Terms', type: 'text', x: 6, y: 43.3, width: 90, height: 4.4, text: '{{event.terms}}', wrap: true, font: font({ size: 5, color: '#a99bd6', lineHeight: 1.15 }) },
      ...stub({ qrColor: '#000000', qrBg: '#ffffff', idColor: '#ffffff', perf: pink, foil: 'holographic' }),
    ],
  };
}

export function festivalSun(): TicketDesign {
  return {
    format: DESIGN_FORMAT,
    name: 'Festival Sun',
    size: { ...DEFAULT_SIZE },
    background: { color: '#ff7a18', gradient: { from: '#ff5f6d', to: '#ffc371', angle: 135 }, pattern: { kind: 'dots', color: '#ffffff', opacity: 0.25 } },
    elements: [
      { id: 'sun', name: 'Sun', type: 'ellipse', x: 66, y: 22, width: 46, height: 46, fill: '#fff3b0', opacity: 0.55 },
      { id: 'sun-inner', name: 'Sun core', type: 'ellipse', x: 76, y: 32, width: 26, height: 26, fill: '#ffe066', opacity: 0.8 },
      { id: 'days', name: 'Dates', type: 'text', x: 6, y: 5.5, width: 80, height: 3, text: '{{event.date}}', font: font({ family: HEAVY, size: 7, color: '#4a1c00', letterSpacing: 0.1, uppercase: true }) },
      { id: 'event-name', name: 'Event name', type: 'text', x: 6, y: 9.5, width: 90, height: 16, text: '{{event.name}}', wrap: true, font: font({ family: HEAVY, size: 21, color: '#ffffff', lineHeight: 1.02, uppercase: true }) },
      { id: 'venue', name: 'Venue', type: 'text', x: 6, y: 27.5, width: 70, height: 4, text: '{{event.venue}}, {{event.address}}', font: font({ family: FONT_CHOICES[5].family, size: 7.5, weight: 700, color: '#4a1c00' }) },
      { id: 'tier-badge', name: 'Tier badge', type: 'rect', x: 6, y: 35, width: 36, height: 9, fill: '#4a1c00', radius: 4.5 },
      { id: 'tier', name: 'Tier', type: 'text', x: 6, y: 36.9, width: 36, height: 4, text: '{{tier.name}} PASS', font: font({ family: HEAVY, size: 8.5, color: '#ffc371', align: 'center', letterSpacing: 0.06, uppercase: true }) },
      { id: 'reentry', name: 'Re-entry', type: 'text', x: 45, y: 37.6, width: 45, height: 4, text: 'Re-entry: {{tier.reentry}}', font: font({ size: 7, weight: 700, color: '#4a1c00' }) },
      { id: 'micro', name: 'Microtext', type: 'microtext', x: 6, y: 46, width: 88, height: 1.2, text: '{{ticket.id}} SUNSHINE', color: '#4a1c00', size: 2.2 },
      ...stub({ qrColor: '#2b1000', qrBg: '#ffffff', idColor: '#4a1c00', perf: '#ffffff', foil: 'holographic' }),
    ],
  };
}

export function minimalMono(): TicketDesign {
  return {
    format: DESIGN_FORMAT,
    name: 'Minimal Mono',
    size: { ...DEFAULT_SIZE },
    background: { color: '#ffffff' },
    elements: [
      { id: 'bar', name: 'Side bar', type: 'rect', x: -3, y: -3, width: 7, height: 56.8, fill: '#111111' },
      { id: 'event-name', name: 'Event name', type: 'text', x: 9, y: 6, width: 86, height: 8, text: '{{event.name}}', font: font({ size: 18, weight: 800, letterSpacing: -0.01 }) },
      { id: 'artist', name: 'Artist', type: 'text', x: 9, y: 14.5, width: 86, height: 4, text: '{{event.artist}}', font: font({ size: 9, color: '#555555' }) },
      { id: 'rule', name: 'Rule', type: 'line', x: 9, y: 21.5, width: 84, height: 0, color: '#111111', strokeWidth: 0.25 },
      ...detail('date', 9, 24, 32, 'Date', '{{event.date}}', '#888888', '#111111'),
      ...detail('doors', 42, 24, 15, 'Doors', '{{event.doors}}', '#888888', '#111111'),
      ...detail('venue', 58, 24, 37, 'Venue', '{{event.venue}}', '#888888', '#111111'),
      { id: 'tier', name: 'Tier', type: 'text', x: 9, y: 35, width: 50, height: 6, text: '{{tier.name}}', font: font({ size: 14, weight: 800, uppercase: true, letterSpacing: 0.04 }) },
      { id: 'price', name: 'Price', type: 'text', x: 60, y: 37, width: 33, height: 4, text: '{{tier.price}}', font: font({ size: 9, weight: 600, align: 'right' }) },
      { id: 'terms', name: 'Terms', type: 'text', x: 9, y: 43.3, width: 86, height: 4.4, text: '{{event.terms}}', wrap: true, font: font({ size: 5, color: '#777777', lineHeight: 1.15 }) },
      ...stub({ qrColor: '#000000', qrBg: '#ffffff', idColor: '#111111', perf: '#999999', foil: 'silver' }),
    ],
  };
}

export const TEMPLATES: { id: string; label: string; create: () => TicketDesign }[] = [
  { id: 'classic-gold', label: 'Classic Gold: theatre and galas', create: classicGold },
  { id: 'neon-night', label: 'Neon Night: concerts and clubs', create: neonNight },
  { id: 'festival-sun', label: 'Festival Sun: festivals and outdoor', create: festivalSun },
  { id: 'minimal-mono', label: 'Minimal Mono: clean and modern', create: minimalMono },
];

export function templateById(id: string): TicketDesign {
  const t = TEMPLATES.find((x) => x.id === id);
  if (!t) throw new Error(`Unknown template "${id}". Available: ${TEMPLATES.map((x) => x.id).join(', ')}`);
  return t.create();
}

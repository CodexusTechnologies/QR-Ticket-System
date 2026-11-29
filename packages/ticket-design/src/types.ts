/**
 * Ticket design format, version 1 ("qt-design/1").
 *
 * A design is plain JSON, so it can be saved, shared, versioned in Git and
 * reused for every event. All positions and sizes are in millimetres on the
 * final trimmed ticket, measured from its top-left corner. Text sizes are
 * in points, like in any word processor.
 */

export const DESIGN_FORMAT = 'qt-design/1';

export interface TicketDesign {
  format: typeof DESIGN_FORMAT;
  name: string;
  size: TicketSize;
  background: Background;
  /** Drawn in order: first element at the back, last at the front. */
  elements: DesignElement[];
  /** Custom fonts embedded in the design (uploaded .woff2/.ttf as data URLs). */
  fonts?: CustomFont[];
  /** Event details typed in the designer; used for the preview and when printing. */
  details?: EventDetails;
}

export interface TicketSize {
  /** Trimmed width in mm. */
  width: number;
  /** Trimmed height in mm. */
  height: number;
  /** Extra artwork around the edge that is cut off, in mm (usually 3). */
  bleed: number;
  /** Keep important content this far inside the cut line, in mm (usually 3–4). */
  safe: number;
  /** Preset ID this size came from, for display only. */
  preset?: string;
}

export interface Gradient {
  from: string;
  to: string;
  /** Degrees, 0 = left to right, 90 = top to bottom. */
  angle: number;
}

export type PatternKind = 'none' | 'guilloche' | 'diagonal' | 'dots' | 'waves';

export interface Background {
  color: string;
  gradient?: Gradient;
  image?: { src: string; fit: ImageFit; opacity: number };
  pattern?: { kind: PatternKind; color: string; opacity: number };
}

export interface CustomFont {
  family: string;
  /** data: URL of a .woff2, .woff, .ttf or .otf file. */
  src: string;
}

export type ImageFit = 'cover' | 'contain' | 'fill';
export type TextAlign = 'left' | 'center' | 'right';

export interface FontStyle {
  family: string;
  /** Points. */
  size: number;
  /** 100–900. */
  weight: number;
  italic: boolean;
  color: string;
  align: TextAlign;
  /** In em, e.g. 0.1 for airy uppercase labels. */
  letterSpacing: number;
  /** Multiple of font size. */
  lineHeight: number;
  uppercase: boolean;
}

interface ElementBase {
  id: string;
  /** Friendly name shown in the layer list. */
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrees, clockwise. */
  rotate?: number;
  /** 0–1. */
  opacity?: number;
  hidden?: boolean;
  locked?: boolean;
}

export interface TextElement extends ElementBase {
  type: 'text';
  /** Text with placeholders such as {{event.name}}. Use a new line for a line break. */
  text: string;
  font: FontStyle;
  /** Wrap long lines to the element width. */
  wrap?: boolean;
}

export interface ImageElement extends ElementBase {
  type: 'image';
  src: string;
  fit: ImageFit;
  /** Corner radius in mm. */
  radius?: number;
  /** Original pixel size, used to check print resolution. */
  pixelWidth?: number;
  pixelHeight?: number;
}

export interface QrElement extends ElementBase {
  type: 'qr';
  /** Dark modules. Must be much darker than `background`. */
  color: string;
  background: string;
  /** White border, in QR modules. At least 2 for paper. */
  quietZone: number;
  errorCorrection: 'L' | 'M' | 'Q' | 'H';
  radius?: number;
}

export interface ShapeElement extends ElementBase {
  type: 'rect' | 'ellipse';
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  radius?: number;
}

export interface LineElement extends ElementBase {
  type: 'line';
  color: string;
  strokeWidth: number;
  /** Dashed line, e.g. for a tear-off stub. */
  dashed?: boolean;
}

/** Repeating tiny text: a photocopy blurs it into a grey line. */
export interface MicrotextElement extends ElementBase {
  type: 'microtext';
  text: string;
  color: string;
  /** Points; 2–3 is typical. */
  size: number;
}

/** Fine interlaced curves like on banknotes. Can change per ticket. */
export interface GuillocheElement extends ElementBase {
  type: 'guilloche';
  color: string;
  strokeWidth: number;
  /** If true the pattern is different on every ticket (seeded by serial). */
  uniquePerTicket: boolean;
}

/** Area reserved for hot foil or a hologram sticker. Previewed as metallic. */
export interface FoilElement extends ElementBase {
  type: 'foil';
  finish: 'silver' | 'gold' | 'holographic';
  radius?: number;
  label?: string;
}

export type DesignElement =
  | TextElement
  | ImageElement
  | QrElement
  | ShapeElement
  | LineElement
  | MicrotextElement
  | GuillocheElement
  | FoilElement;

export type ElementType = DesignElement['type'];

/** The details printed on each ticket; referenced from text with {{placeholders}}. */
export interface TicketFields {
  event: {
    name: string;
    subtitle?: string;
    artist?: string;
    venue?: string;
    address?: string;
    date?: string;
    doors?: string;
    starts?: string;
    organizer?: string;
    website?: string;
    terms?: string;
  };
  tier: { name: string; price?: string; reentry?: boolean };
  seat?: { section?: string; row?: string; seat?: string; gate?: string };
  ticket: { id: string; serial: number; token: string };
  /** Any extra details: {{custom.dressCode}}, {{custom.ageLimit}}, ... */
  custom?: Record<string, string>;
}

/** Everything printed on a ticket except the per-ticket ID and QR code. */
export type EventDetails = Omit<TicketFields, 'ticket'>;

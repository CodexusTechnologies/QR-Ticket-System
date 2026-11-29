import type { TicketSize } from './types.ts';

export interface SizePreset {
  id: string;
  label: string;
  width: number;
  height: number;
  note: string;
}

/** Common physical ticket sizes, in mm. */
export const SIZE_PRESETS: SizePreset[] = [
  { id: 'standard', label: 'Standard ticket · 5.5 × 2 in', width: 139.7, height: 50.8, note: 'The most common event ticket; fits BOCA and other thermal ticket printers' },
  { id: 'large', label: 'Large ticket · 8 × 3.25 in', width: 203.2, height: 82.55, note: 'Big premium ticket with room for artwork' },
  { id: 'dl', label: 'DL · 210 × 99 mm', width: 210, height: 99, note: 'Fits a DL envelope; good for invitations and galas' },
  { id: 'a6', label: 'A6 · 148 × 105 mm', width: 148, height: 105, note: 'Postcard size; souvenir tickets' },
  { id: 'slim', label: 'Slim · 180 × 60 mm', width: 180, height: 60, note: 'Long, elegant format for theatre and concerts' },
  { id: 'card', label: 'Card · 85.6 × 54 mm', width: 85.6, height: 53.98, note: 'Credit-card size; season passes and lanyards' },
];

export const DEFAULT_SIZE: TicketSize = { width: 139.7, height: 50.8, bleed: 3, safe: 3, preset: 'standard' };

export interface FontChoice {
  label: string;
  family: string;
}

/** Fonts available on almost every computer and print shop. Upload a font file for exact brand fonts. */
export const FONT_CHOICES: FontChoice[] = [
  { label: 'Modern Sans', family: 'Helvetica Neue, Helvetica, Arial, sans-serif' },
  { label: 'Classic Serif', family: 'Georgia, Times New Roman, serif' },
  { label: 'Elegant Serif', family: 'Palatino Linotype, Book Antiqua, Palatino, serif' },
  { label: 'Poster Bold', family: 'Impact, Haettenschweiler, Arial Narrow Bold, sans-serif' },
  { label: 'Heavy Sans', family: 'Arial Black, Arial, sans-serif' },
  { label: 'Friendly', family: 'Trebuchet MS, Verdana, sans-serif' },
  { label: 'Condensed', family: 'Arial Narrow, Roboto Condensed, sans-serif-condensed, sans-serif' },
  { label: 'Typewriter', family: 'Courier New, Courier, monospace' },
  { label: 'Code Mono', family: 'Consolas, Menlo, monospace' },
  { label: 'Script', family: 'Brush Script MT, Segoe Script, cursive' },
];

export interface PaperSize {
  id: string;
  label: string;
  width: number;
  height: number;
}

export const PAPER_SIZES: PaperSize[] = [
  { id: 'A4', label: 'A4 (210 × 297 mm)', width: 210, height: 297 },
  { id: 'A3', label: 'A3 (297 × 420 mm)', width: 297, height: 420 },
  { id: 'SRA3', label: 'SRA3 print-shop sheet (320 × 450 mm)', width: 320, height: 450 },
  { id: 'Letter', label: 'US Letter (8.5 × 11 in)', width: 215.9, height: 279.4 },
  { id: 'Tabloid', label: 'US Tabloid (11 × 17 in)', width: 279.4, height: 431.8 },
];

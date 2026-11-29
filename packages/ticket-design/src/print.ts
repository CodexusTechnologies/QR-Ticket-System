/**
 * Print-ready documents.
 *
 * - "sheet" places as many tickets as fit on a paper size, each with bleed
 *   and crop marks, for print shops and office printers.
 * - "single" makes one page per ticket at the exact ticket size, for
 *   thermal ticket printers (BOCA etc.) and print-shop "one-up" PDFs.
 *
 * The output is an HTML document with exact @page sizes. Open it in a
 * browser and choose Print, or "Save as PDF", with scale 100% and no margins.
 */

import { PAPER_SIZES } from './presets.ts';
import { escapeXml, renderTicketSvg } from './render.ts';
import type { TicketDesign, TicketFields } from './types.ts';

export type PrintLayout =
  | { mode: 'single'; includeBleed?: boolean }
  | { mode: 'sheet'; paper: string; landscape?: boolean; margin?: number; gap?: number; cropMarks?: boolean };

export interface SheetGrid {
  paperWidth: number;
  paperHeight: number;
  cols: number;
  rows: number;
  perPage: number;
  cellWidth: number;
  cellHeight: number;
  originX: number;
  originY: number;
  gap: number;
}

export function sheetGrid(design: TicketDesign, layout: Extract<PrintLayout, { mode: 'sheet' }>): SheetGrid {
  const paper = PAPER_SIZES.find((p) => p.id === layout.paper);
  if (!paper) throw new Error(`Unknown paper size "${layout.paper}"`);
  const [pw, ph] = layout.landscape ? [paper.height, paper.width] : [paper.width, paper.height];
  const margin = layout.margin ?? 8;
  const gap = layout.gap ?? 8;
  const cw = design.size.width + 2 * design.size.bleed;
  const ch = design.size.height + 2 * design.size.bleed;
  const cols = Math.floor((pw - 2 * margin + gap) / (cw + gap));
  const rows = Math.floor((ph - 2 * margin + gap) / (ch + gap));
  if (cols < 1 || rows < 1) throw new Error('The ticket is larger than the paper. Choose a bigger paper or landscape.');
  const usedW = cols * cw + (cols - 1) * gap;
  const usedH = rows * ch + (rows - 1) * gap;
  return {
    paperWidth: pw,
    paperHeight: ph,
    cols,
    rows,
    perPage: cols * rows,
    cellWidth: cw,
    cellHeight: ch,
    originX: (pw - usedW) / 2,
    originY: (ph - usedH) / 2,
    gap,
  };
}

/** Best orientation for a paper size: the one that fits more tickets. */
export function bestOrientation(design: TicketDesign, paper: string): boolean {
  const fit = (landscape: boolean) => {
    try {
      return sheetGrid(design, { mode: 'sheet', paper, landscape }).perPage;
    } catch {
      return 0;
    }
  };
  return fit(true) > fit(false);
}

function cropMarks(x: number, y: number, w: number, h: number, bleed: number): string {
  const off = bleed + 0.8;
  const len = 3;
  const lines: string[] = [];
  for (const [cx, cy, sx, sy] of [
    [x, y, -1, -1],
    [x + w, y, 1, -1],
    [x, y + h, -1, 1],
    [x + w, y + h, 1, 1],
  ] as const) {
    lines.push(`M${cx + sx * off} ${cy}h${sx * len}`, `M${cx} ${cy + sy * off}v${sy * len}`);
  }
  return `<path d="${lines.join('')}" stroke="#000" stroke-width="0.15" fill="none"/>`;
}

export interface PrintDocument {
  html: string;
  pages: number;
  perPage: number;
}

export function buildPrintDocument(
  design: TicketDesign,
  tickets: TicketFields[],
  layout: PrintLayout,
  title = design.name,
): PrintDocument {
  const { width: W, height: H, bleed } = design.size;
  const pages: string[] = [];
  let pageCss: string;
  let perPage = 1;

  if (layout.mode === 'single') {
    const withBleed = layout.includeBleed ?? false;
    const pw = W + (withBleed ? 2 * bleed : 0);
    const ph = H + (withBleed ? 2 * bleed : 0);
    pageCss = `@page{size:${pw}mm ${ph}mm;margin:0}.page{width:${pw}mm;height:${ph}mm}`;
    tickets.forEach((t, i) => pages.push(`<section class="page">${renderTicketSvg(design, t, { bleed: withBleed, idPrefix: `p${i}` })}</section>`));
  } else {
    const g = sheetGrid(design, layout);
    perPage = g.perPage;
    pageCss = `@page{size:${g.paperWidth}mm ${g.paperHeight}mm;margin:0}.page{width:${g.paperWidth}mm;height:${g.paperHeight}mm}`;
    for (let start = 0; start < tickets.length; start += g.perPage) {
      const cells: string[] = [];
      let marks = '';
      tickets.slice(start, start + g.perPage).forEach((t, i) => {
        const col = i % g.cols;
        const row = Math.floor(i / g.cols);
        const x = g.originX + col * (g.cellWidth + g.gap);
        const y = g.originY + row * (g.cellHeight + g.gap);
        cells.push(`<div class="cell" style="left:${x}mm;top:${y}mm">${renderTicketSvg(design, t, { bleed: true, idPrefix: `p${start + i}` })}</div>`);
        if (layout.cropMarks !== false) marks += cropMarks(x + bleed, y + bleed, W, H, bleed);
      });
      const overlay = `<svg class="marks" width="${g.paperWidth}mm" height="${g.paperHeight}mm" viewBox="0 0 ${g.paperWidth} ${g.paperHeight}">${marks}</svg>`;
      pages.push(`<section class="page">${cells.join('')}${overlay}</section>`);
    }
  }

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeXml(title)}</title>
<style>
${pageCss}
*{box-sizing:border-box}html,body{margin:0;padding:0;background:#e5e5e5}
.page{position:relative;overflow:hidden;background:#fff;margin:0 auto 6mm;break-after:page;page-break-after:always}
.page:last-child{break-after:auto;page-break-after:auto}
.page>svg{display:block}.cell{position:absolute}.cell svg{display:block}
.marks{position:absolute;left:0;top:0;pointer-events:none}
@media print{html,body{background:none}.page{margin:0}}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
</style></head><body>
${pages.join('\n')}
</body></html>`;
  return { html, pages: pages.length, perPage };
}

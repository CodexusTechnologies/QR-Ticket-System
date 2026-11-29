/**
 * Builds a print-ready HTML sheet of sample tickets (A4, 2 × 4 per page).
 *
 *   npm run print:sample            → out/sample-tickets.html
 *   npm run print:sample -- 24      → 24 tickets
 *
 * Open the file in a browser and print, or "Save as PDF" for a print shop.
 * Uses throwaway demo keys: these tickets are for layout only.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import QRCode from 'qrcode';
import { EventInventory, generateSigningKey, type InventoryTicket } from '../packages/ticket-core/src/index.ts';

const count = Number(process.argv[2] ?? 8);

const inv = new EventInventory(
  {
    eventId: 2027,
    name: 'Colombo Live 2027',
    doorsOpen: '2027-03-14T17:00:00+05:30',
    tiers: [
      { tier: 0, name: 'General Admission', reentry: false },
      { tier: 1, name: 'VIP', reentry: true },
    ],
  },
  generateSigningKey(1),
);
const tickets = [...inv.issueBatch(0, Math.ceil(count / 2)), ...inv.issueBatch(1, Math.floor(count / 2))];

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

async function ticketHtml(t: InventoryTicket): Promise<string> {
  const svg = await QRCode.toString(t.token, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 });
  const tier = inv.config.tiers.find((x) => x.tier === t.ref.tier)!;
  // The microtext line repeats the ticket ID; a photocopier blurs it into a grey line.
  const micro = escape(`${t.id} · ${inv.config.name} · `.repeat(12));
  return `
  <article class="ticket tier-${t.ref.tier}">
    <div class="main">
      <p class="brand">${escape(inv.config.name)}</p>
      <h2>${escape(tier.name)}</h2>
      <dl>
        <dt>Doors</dt><dd>14 March 2027 · 5:00 PM</dd>
        <dt>Re-entry</dt><dd>${tier.reentry ? 'Allowed' : 'Not allowed'}</dd>
      </dl>
      <p class="micro">${micro}</p>
      <p class="warn">Activated only when sold by an authorized shop. Check it at /verify before buying second-hand. Do not post photos of this ticket.</p>
    </div>
    <div class="stub">
      <div class="qr">${svg}</div>
      <p class="id">${escape(t.id)}</p>
      <div class="foil" title="Hologram / foil area">FOIL</div>
    </div>
  </article>`;
}

const css = `
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, sans-serif; margin: 0; color: #111; }
  .sheet { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6mm; }
  .ticket { display: grid; grid-template-columns: minmax(0, 1fr) 42mm; height: 62mm; border: 0.3mm solid #222;
            border-radius: 3mm; overflow: hidden; break-inside: avoid; }
  .main { padding: 4mm 5mm; position: relative; overflow: hidden; min-width: 0; background:
          repeating-linear-gradient(135deg, #fff 0 2mm, #f3f0ff 2mm 2.3mm); }
  .tier-1 .main { background: repeating-linear-gradient(135deg, #fff 0 2mm, #fff4d6 2mm 2.3mm); }
  .brand { margin: 0; font-size: 8pt; letter-spacing: .15em; text-transform: uppercase; color: #555; }
  h2 { margin: 1mm 0 2mm; font-size: 15pt; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: .5mm 3mm; margin: 0; font-size: 8.5pt; }
  dt { color: #666; } dd { margin: 0; font-weight: 600; }
  .micro { font-size: 2.2pt; line-height: 1; white-space: nowrap; overflow: hidden; color: #4b3fa8; margin: 3mm 0 2mm; }
  .warn { font-size: 6.5pt; color: #444; margin: 0; position: absolute; bottom: 3mm; left: 5mm; right: 5mm; }
  .stub { border-left: 0.4mm dashed #888; padding: 3mm; display: flex; flex-direction: column; align-items: center; }
  .qr svg { width: 34mm; height: 34mm; display: block; }
  .id { font: 600 8pt ui-monospace, monospace; margin: 1.5mm 0; letter-spacing: .05em; }
  .foil { margin-top: auto; width: 100%; height: 9mm; border-radius: 1.5mm; display: grid; place-items: center;
          font-size: 6pt; letter-spacing: .3em; color: #777;
          background: linear-gradient(110deg, #ddd, #f7f7f7 40%, #cfcfcf 60%, #eee); }
  header { margin-bottom: 6mm; font-size: 9pt; color: #555; }
  @media print { header { display: none; } }`;

const body = (await Promise.all(tickets.map(ticketHtml))).join('\n');
const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Sample tickets · ${escape(inv.config.name)}</title>
<style>${css}</style></head>
<body><header>Sample print sheet. Demo keys only: these tickets will not work at a real gate.</header>
<main class="sheet">${body}</main></body></html>`;

mkdirSync('out', { recursive: true });
writeFileSync('out/sample-tickets.html', html);
console.log(`Wrote out/sample-tickets.html with ${tickets.length} tickets`);

/**
 * Prints REAL tickets from a design: every ticket gets its own signed QR code.
 *
 *   npm run print -- --design my-design.ticket-design.json --count 200
 *   npm run print -- --design neon-night --count 12 --layout single
 *
 * Options
 *   --design   design file saved from the Ticket Designer, or a template ID
 *              (classic-gold, neon-night, festival-sun, minimal-mono). Default: neon-night
 *   --count    number of tickets. Default: 8
 *   --tier     tier index printed in the ticket ID (0 = A, 1 = B, ...). Default: 0
 *   --start    first serial number. Default: 1
 *   --event-id event number. Default: 2027
 *   --layout   "sheet" (several per page with crop marks) or "single" (one per page). Default: sheet
 *   --paper    A4, A3, SRA3, Letter, Tabloid. Default: A4
 *   --bleed    include bleed in single-page layout
 *   --key      ticket signing key (PEM). Created if missing. Default: keys/ticket-key.pem
 *   --out      output folder. Default: out
 *
 * Output
 *   <out>/tickets.html  print-ready file (open in a browser → Print / Save as PDF)
 *   <out>/tickets.csv   list of printed tickets (ID, serial, tier, QR token) for your records
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { exportPrivateKeyPem, formatTicketId, generateSigningKey, importSigningKey, signTicket } from '../packages/ticket-core/src/index.ts';
import {
  bestOrientation,
  buildPrintDocument,
  parseDesign,
  preflight,
  SAMPLE_DETAILS,
  templateById,
  TEMPLATES,
  type PrintLayout,
  type TicketFields,
} from '../packages/ticket-design/src/index.ts';

const { values: o } = parseArgs({
  options: {
    design: { type: 'string', default: 'neon-night' },
    count: { type: 'string', default: '8' },
    tier: { type: 'string', default: '0' },
    start: { type: 'string', default: '1' },
    'event-id': { type: 'string', default: '2027' },
    layout: { type: 'string', default: 'sheet' },
    paper: { type: 'string', default: 'A4' },
    bleed: { type: 'boolean', default: false },
    key: { type: 'string', default: 'keys/ticket-key.pem' },
    out: { type: 'string', default: 'out' },
  },
});

const fail = (msg: string): never => {
  console.error(`✕ ${msg}`);
  process.exit(1);
};

const design = TEMPLATES.some((t) => t.id === o.design)
  ? templateById(o.design!)
  : existsSync(o.design!)
    ? (() => {
        try {
          return parseDesign(readFileSync(o.design!, 'utf8'));
        } catch (e) {
          return fail(`${o.design}: ${(e as Error).message}`);
        }
      })()
    : fail(`No design file or template called "${o.design}"`);

const errors = preflight(design).filter((i) => i.level === 'error');
if (errors.length) {
  for (const e of errors) console.error(`✕ ${e.message}`);
  fail('Fix these problems in the designer before printing.');
}

const count = Number(o.count);
const tier = Number(o.tier);
const start = Number(o.start);
const eventId = Number(o['event-id']);
if (!(count >= 1 && count <= 100_000)) fail('--count must be 1–100000');

let key;
if (existsSync(o.key!)) {
  key = importSigningKey(1, readFileSync(o.key!, 'utf8'));
} else {
  key = generateSigningKey(1);
  mkdirSync(dirname(o.key!), { recursive: true });
  writeFileSync(o.key!, exportPrivateKeyPem(key), { mode: 0o600 });
  console.log(`🔑 Created a new signing key at ${o.key} (keep it secret and back it up; never commit it)`);
}

const details = design.details ?? SAMPLE_DETAILS;
const tickets: TicketFields[] = [];
const csv = ['ticket_id,serial,tier,qr_token'];
for (let i = 0; i < count; i++) {
  const ref = { eventId, tier, serial: start + i };
  const id = formatTicketId(ref);
  const token = signTicket(ref, key);
  tickets.push({ ...details, ticket: { id, serial: ref.serial, token } });
  csv.push(`${id},${ref.serial},${tier},${token}`);
}

const layout: PrintLayout =
  o.layout === 'single'
    ? { mode: 'single', includeBleed: o.bleed }
    : { mode: 'sheet', paper: o.paper!, landscape: bestOrientation(design, o.paper!) };

let doc;
try {
  doc = buildPrintDocument(design, tickets, layout, `${design.name} · ${details.event.name}`);
} catch (e) {
  fail((e as Error).message);
}

mkdirSync(o.out!, { recursive: true });
writeFileSync(join(o.out!, 'tickets.html'), doc!.html);
writeFileSync(join(o.out!, 'tickets.csv'), csv.join('\n') + '\n');

const warnings = preflight(design).filter((i) => i.level === 'warning');
console.log(`✓ ${count} signed tickets · design "${design.name}" · ${design.size.width} × ${design.size.height} mm`);
console.log(
  layout.mode === 'sheet'
    ? `  ${doc!.perPage} per ${o.paper} sheet${layout.landscape ? ' (landscape)' : ''} · ${doc!.pages} sheets`
    : `  one ticket per page · ${doc!.pages} pages`,
);
console.log(`  ${join(o.out!, 'tickets.html')}  ← open in a browser, Print → Save as PDF (scale 100%, no margins, background graphics on)`);
console.log(`  ${join(o.out!, 'tickets.csv')}`);
for (const w of warnings) console.log(`  ! ${w.message}`);

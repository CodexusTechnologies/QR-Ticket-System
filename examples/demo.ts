/**
 * End-to-end walkthrough: run with `npm run demo`.
 *
 * Creates an event, prints tickets, hands them to two shops, sells some,
 * then plays out a gate night including fakes, photocopies, stolen stock
 * and two gates that lose their network connection.
 */

import {
  buildKeyring,
  EventInventory,
  exportPublicKey,
  generateSigningKey,
  GateValidator,
  signManifest,
  signTicket,
  type ScanResult,
} from '../packages/ticket-core/src/index.ts';

const line = (s = '') => console.log(s);
const show = (label: string, r: ScanResult) =>
  line(`  ${r.verdict === 'ADMIT' ? '✅' : '❌'} ${label.padEnd(34)} ${r.reason.padEnd(14)} ${r.message}`);

// 1. Organizer sets up the event and keys.
const ticketKey = generateSigningKey(1); // signs tickets; stays on the server
const controlKey = generateSigningKey(100); // signs gate manifests; stays on the server
const trust = buildKeyring([exportPublicKey(controlKey)]); // installed on every scanner

const doorsOpen = new Date(Date.now() - 60 * 60_000);
const inv = new EventInventory(
  {
    eventId: 2027,
    name: 'Colombo Live 2027',
    doorsOpen: doorsOpen.toISOString(),
    doorsClose: new Date(Date.now() + 5 * 60 * 60_000).toISOString(),
    tiers: [
      { tier: 0, name: 'General', reentry: false },
      { tier: 1, name: 'VIP', reentry: true, gates: ['VIP'] },
    ],
  },
  ticketKey,
);

line('1) Print tickets');
const general = inv.issueBatch(0, 200); // serials 1–200
const vip = inv.issueBatch(1, 20); // serials 201–220
line(`   ${general.length} General + ${vip.length} VIP tickets signed and ready to print`);
line(`   Example ticket ID: ${general[0].id}`);
line(`   Example QR code:   ${general[0].token}`);
line();

line('2) Hand stock to shops');
inv.registerShop('SH01', 'City Music Store');
inv.registerShop('SH02', 'Campus Bookshop');
inv.allocate('SH01', 1, 120);
inv.allocate('SH02', 121, 220);
line('   SH01 gets 1–120, SH02 gets 121–220');
line();

line('3) Shops sell (each sale activates the ticket)');
for (const t of general.slice(0, 80)) inv.recordSale('SH01', t.token);
for (const t of [...general.slice(120, 150), ...vip.slice(0, 10)]) inv.recordSale('SH02', t.token);
line('   SH02 reports a box (serials 180–200) stolen from the counter → frozen');
inv.freeze(180, 200);
console.table(inv.stockReport());

line('4) Gate night: scanners download the signed manifest');
const north = new GateValidator(signManifest(inv.buildManifest(), controlKey), trust, 'north-01');
const south = new GateValidator(signManifest(inv.buildManifest(), controlKey), trust, 'south-01');
line(`   Manifest v${north.manifestVersion} loaded on north-01 and south-01`);
line();

line('   North gate:');
show('Genuine sold ticket', north.scan(general[0].token, { gateId: 'NORTH' }));
show('Photocopy of the same ticket', north.scan(general[0].token, { gateId: 'NORTH' }));
show('Forged ticket (wrong key)', north.scan(signTicket(general[1].ref, generateSigningKey(1)), { gateId: 'NORTH' }));
show('Unsold ticket from shop shelf', north.scan(general[100].token, { gateId: 'NORTH' }));
show('Ticket from the stolen box', north.scan(general[185].token, { gateId: 'NORTH' }));
show('VIP ticket at the general gate', north.scan(vip[0].token, { gateId: 'NORTH' }));
show('Random QR code from a poster', north.scan('HTTPS://EXAMPLE.COM', { gateId: 'NORTH' }));
line();

line('5) Wi-Fi goes down. Both gates keep working offline.');
show(`north-01: ${general[1].id}`, north.scan(general[1].token, { gateId: 'NORTH' }));
show('south-01: PHOTOCOPY of same ticket', south.scan(general[1].token, { gateId: 'SOUTH' }));
show('south-01: another genuine ticket', south.scan(general[2].token, { gateId: 'SOUTH' }));
line();

line('6) Wi-Fi is back. Gates exchange logs.');
north.merge(south.exportLog());
const { conflicts } = south.merge(north.exportLog());
for (const c of conflicts) {
  line(`   ⚠️  ${c.ticketId} entered at ${c.first.gateId} (${c.first.deviceId}) and again at ` +
    `${c.duplicate.gateId} (${c.duplicate.deviceId}). Security alerted.`);
}
show('south-01: that ticket a third time', south.scan(general[1].token, { gateId: 'SOUTH' }));
line();

line('7) Night summary (north-01)');
console.log(north.stats());

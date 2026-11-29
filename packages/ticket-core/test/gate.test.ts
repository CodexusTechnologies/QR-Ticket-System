import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildKeyring,
  EventInventory,
  exportPublicKey,
  generateSigningKey,
  GateValidator,
  InventoryError,
  ManifestError,
  signManifest,
  signTicket,
  verifyLogChain,
} from '../src/index.ts';
import { CONFIG, DOORS_OPEN, setup } from './helpers.ts';

const T = DOORS_OPEN + 60_000;

test('a sold ticket gets in once; the copy is refused with the first entry details', () => {
  const { inv, general, gate } = setup();
  inv.recordSale('SH01', general[0].token);
  const g = gate('north-1');
  const first = g.scan(general[0].token, { gateId: 'N', at: T });
  assert.equal(first.verdict, 'ADMIT');
  assert.equal(first.reason, 'OK');
  assert.equal(first.ticketId, general[0].id);

  const copy = g.scan(general[0].token, { gateId: 'N', at: T + 5000 });
  assert.equal(copy.reason, 'ALREADY_USED');
  assert.deepEqual(copy.previous, { at: T, gateId: 'N', deviceId: 'north-1' });
});

test('unsold (stolen) stock, frozen ranges and cancelled tickets are refused', () => {
  const { inv, general, publish, trust } = setup();
  inv.recordSale('SH01', general[0].id);
  inv.recordSale('SH01', general[1].id);
  inv.recordSale('SH01', general[2].id);
  inv.freeze(2, 2);
  inv.void(general[2].id);
  const g = new GateValidator(publish(), trust, 'g1');
  assert.equal(g.scan(general[1].token, { gateId: 'N', at: T }).reason, 'FROZEN');
  assert.equal(g.scan(general[2].token, { gateId: 'N', at: T }).reason, 'VOIDED');
  assert.equal(g.scan(general[3].token, { gateId: 'N', at: T }).reason, 'NOT_ACTIVATED');
  assert.equal(g.scan(general[0].token, { gateId: 'N', at: T }).reason, 'OK');
});

test('forged tickets and tickets for other events are refused', () => {
  const { inv, general, gate, ticketKey } = setup();
  inv.recordSale('SH01', general[0].id);
  const g = gate('g1');
  const forged = signTicket(general[0].ref, generateSigningKey(1));
  assert.equal(g.scan(forged, { gateId: 'N', at: T }).reason, 'BAD_SIGNATURE');
  assert.equal(g.scan('HELLO WORLD', { gateId: 'N', at: T }).reason, 'MALFORMED');

  // Even if the same key were reused for another event, the event ID stops it.
  const wrongEvent = signTicket({ ...general[0].ref, eventId: 2002 }, ticketKey);
  assert.equal(g.scan(wrongEvent, { gateId: 'N', at: T }).reason, 'WRONG_EVENT');
});

test('door times and gate restrictions are enforced', () => {
  const { inv, general, vip, gate } = setup();
  inv.recordSale('SH01', general[0].id);
  inv.recordSale('SH02', vip[0].id);
  const g = gate('g1');
  assert.equal(g.scan(general[0].token, { gateId: 'N', at: DOORS_OPEN - 1 }).reason, 'TOO_EARLY');
  assert.equal(g.scan(general[0].token, { gateId: 'N', at: Date.parse(CONFIG.doorsClose!) + 1 }).reason, 'TOO_LATE');
  assert.equal(g.scan(vip[0].token, { gateId: 'N', at: T }).reason, 'WRONG_GATE');
  assert.equal(g.scan(vip[0].token, { gateId: 'VIP', at: T }).reason, 'OK');
});

test('re-entry tiers can go out and back in; general tickets cannot', () => {
  const { inv, general, pass, gate } = setup();
  inv.recordSale('SH01', general[0].id);
  inv.recordSale('SH02', pass[0].id);
  const g = gate('g1');
  assert.equal(g.scan(pass[0].token, { gateId: 'N', at: T }).reason, 'OK');
  assert.equal(g.scan(pass[0].token, { gateId: 'N', at: T + 1 }).reason, 'ALREADY_INSIDE');
  assert.equal(g.scan(pass[0].token, { gateId: 'N', at: T + 2, direction: 'OUT' }).reason, 'EXIT_OK');
  assert.equal(g.scan(pass[0].token, { gateId: 'N', at: T + 3, direction: 'OUT' }).reason, 'NOT_INSIDE');
  assert.equal(g.scan(pass[0].token, { gateId: 'S', at: T + 4 }).reason, 'REENTRY_OK');

  assert.equal(g.scan(general[0].token, { gateId: 'N', at: T }).reason, 'OK');
  assert.equal(g.scan(general[0].token, { gateId: 'N', at: T + 1, direction: 'OUT' }).reason, 'NO_REENTRY');
});

test('inspect checks without recording', () => {
  const { inv, general, gate } = setup();
  inv.recordSale('SH01', general[0].id);
  const g = gate('g1');
  assert.equal(g.inspect(general[0].token, { gateId: 'N', at: T }).reason, 'OK');
  assert.equal(g.inspect(general[0].token, { gateId: 'N', at: T }).reason, 'OK');
  assert.equal(g.exportLog().length, 0);
});

test('offline gates: a photocopy used at two gates is caught when they sync', () => {
  const { inv, general, gate } = setup();
  for (const t of general.slice(0, 3)) inv.recordSale('SH01', t.id);
  const north = gate('north-1');
  const south = gate('south-1');

  // Network down: both gates admit the same ticket (original + photocopy).
  north.scan(general[0].token, { gateId: 'N', at: T });
  south.scan(general[0].token, { gateId: 'S', at: T + 30_000 });
  north.scan(general[1].token, { gateId: 'N', at: T + 1000 });
  south.scan(general[2].token, { gateId: 'S', at: T + 2000 });

  const a = north.merge(south.exportLog());
  const b = south.merge(north.exportLog());
  assert.equal(a.added, 2);
  assert.equal(a.conflicts.length, 1);
  assert.deepEqual(a.conflicts, b.conflicts, 'both gates must agree');
  assert.equal(a.conflicts[0].ticketId, general[0].id);
  assert.equal(a.conflicts[0].first.deviceId, 'north-1');
  assert.equal(a.conflicts[0].duplicate.deviceId, 'south-1');

  // Merging again changes nothing, and both gates now refuse the ticket.
  assert.equal(north.merge(south.exportLog()).added, 0);
  assert.equal(south.scan(general[1].token, { gateId: 'S', at: T + 60_000 }).reason, 'ALREADY_USED');
  assert.equal(north.stats().admitted, 3);
});

test('scan logs are hash-chained; edits are detected', () => {
  const { inv, general, gate } = setup();
  inv.recordSale('SH01', general[0].id);
  const g = gate('g1');
  g.scan(general[0].token, { gateId: 'N', at: T });
  g.scan(general[0].token, { gateId: 'N', at: T + 1 });
  g.scan(general[4].token, { gateId: 'N', at: T + 2 });
  const log = g.exportLog();
  assert.ok(verifyLogChain(log));

  const edited = log.map((r) => ({ ...r }));
  edited[1].verdict = 'ADMIT';
  assert.ok(!verifyLogChain(edited));
  assert.ok(!verifyLogChain([log[0], log[2]]), 'a deleted record is detected');
  assert.throws(() => gate('g2').merge(edited), /tampered/);
});

test('manifests must be signed by the organizer and can only move forward', () => {
  const { inv, general, publish, trust, controlKey } = setup();
  const g = new GateValidator(publish(), trust, 'g1');
  assert.equal(g.scan(general[0].token, { gateId: 'N', at: T }).reason, 'NOT_ACTIVATED');

  inv.recordSale('SH01', general[0].id);
  const update = publish();
  g.updateManifest(update);
  assert.equal(g.scan(general[0].token, { gateId: 'N', at: T }).reason, 'OK');
  assert.throws(() => g.updateManifest(update), ManifestError, 'replayed update refused');

  const tampered = publish();
  tampered.manifest.active.push([1, 18]);
  assert.throws(() => g.updateManifest(tampered), ManifestError);

  const rogue = signManifest(inv.buildManifest(), generateSigningKey(controlKey.kid));
  assert.throws(() => g.updateManifest(rogue), ManifestError);
});

test('shop rules: sell only your own stock, once; move unsold stock', () => {
  const { inv, general } = setup();
  assert.throws(() => inv.recordSale('SH02', general[0].id), InventoryError);
  inv.recordSale('SH01', general[0].id);
  assert.throws(() => inv.recordSale('SH01', general[0].id), /already sold/);
  assert.throws(() => inv.allocate('SH02', 1, 5), /cannot be reallocated/);
  inv.allocate('SH02', 2, 5);
  inv.recordSale('SH02', general[1].id);

  const report = Object.fromEntries(inv.stockReport().map((r) => [r.shop, r]));
  assert.equal(report.SH01.allocated, 1);
  assert.equal(report.SH01.sold, 1);
  assert.equal(report.SH02.allocated, 17);
  assert.equal(report.SH02.sold, 1);
  assert.equal(report.SH02.remaining, 16);
});

test('public status lets a buyer check a ticket before buying it second-hand', () => {
  const { inv, general } = setup();
  assert.equal(inv.publicStatus(general[0].id).status, 'NOT_SOLD_YET');
  inv.recordSale('SH01', general[0].id);
  assert.equal(inv.publicStatus(general[0].id).status, 'VALID');
  inv.freeze(1, 1);
  assert.equal(inv.publicStatus(general[0].id).status, 'FROZEN');
  inv.unfreeze(1, 1);
  inv.void(general[0].id);
  assert.equal(inv.publicStatus(general[0].id).status, 'CANCELLED');
  assert.equal(inv.publicStatus('00RT-A-999999-0').exists, false);
});

test('unfreeze splits ranges correctly', () => {
  const key = generateSigningKey(1);
  const inv = new EventInventory(CONFIG, key);
  inv.issueBatch(0, 20);
  inv.freeze(1, 20);
  inv.unfreeze(5, 10);
  const m = inv.buildManifest();
  assert.deepEqual(m.frozen, [[1, 4], [11, 20]]);
  void buildKeyring([exportPublicKey(key)]);
});

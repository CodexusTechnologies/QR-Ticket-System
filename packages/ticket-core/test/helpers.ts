import {
  buildKeyring,
  EventInventory,
  exportPublicKey,
  generateSigningKey,
  GateValidator,
  signManifest,
  type EventConfig,
} from '../src/index.ts';

export const DOORS_OPEN = Date.parse('2027-03-14T17:00:00Z');

export const CONFIG: EventConfig = {
  eventId: 1001,
  name: 'Test Concert',
  doorsOpen: '2027-03-14T17:00:00Z',
  doorsClose: '2027-03-14T23:00:00Z',
  tiers: [
    { tier: 0, name: 'General', reentry: false },
    { tier: 1, name: 'VIP', reentry: true, gates: ['VIP'] },
    { tier: 2, name: 'Festival Pass', reentry: true },
  ],
};

/** An event with 2 shops, 10 General + 4 VIP + 4 Festival tickets. */
export function setup() {
  const ticketKey = generateSigningKey(1);
  const controlKey = generateSigningKey(200);
  const trust = buildKeyring([exportPublicKey(controlKey)]);
  const inv = new EventInventory(CONFIG, ticketKey);
  inv.registerShop('SH01', 'City Music Store');
  inv.registerShop('SH02', 'Campus Bookshop');
  const general = inv.issueBatch(0, 10); // serials 1–10
  const vip = inv.issueBatch(1, 4); // 11–14
  const pass = inv.issueBatch(2, 4); // 15–18
  inv.allocate('SH01', 1, 5);
  inv.allocate('SH02', 6, 18);
  const publish = () => signManifest(inv.buildManifest(new Date(DOORS_OPEN - 3600_000)), controlKey);
  const gate = (deviceId: string) => new GateValidator(publish(), trust, deviceId);
  return { ticketKey, controlKey, trust, inv, general, vip, pass, publish, gate };
}

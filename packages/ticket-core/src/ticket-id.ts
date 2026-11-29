/**
 * Human-readable ticket ID, printed next to the QR code.
 *
 *   0RT5-B-004821-7
 *    │   │    │    └── check character (Luhn mod 36): catches typos at manual entry
 *    │   │    └─────── serial number, unique within the event
 *    │   └──────────── tier letter (A = first tier, B = second, ...)
 *    └──────────────── event code (event number in base 36)
 *
 * The shop is deliberately NOT part of the ID. Stock can be moved between
 * shops after printing without reprinting anything.
 *
 * The ID alone never admits anyone: the gate requires the signed QR token.
 * Manual entry of the ID is only a lookup for staff when a QR is damaged.
 */

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export interface TicketRef {
  /** Event number, 0 to 4,294,967,295. */
  eventId: number;
  /** Tier index, 0 to 25 (printed as A to Z). */
  tier: number;
  /** Serial number, unique within the event, 0 to 4,294,967,295. */
  serial: number;
}

export function assertTicketRef(ref: TicketRef): void {
  const u32 = (n: number) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
  if (!u32(ref.eventId)) throw new RangeError('eventId must be a 32-bit unsigned integer');
  if (!Number.isInteger(ref.tier) || ref.tier < 0 || ref.tier > 25) {
    throw new RangeError('tier must be an integer from 0 to 25');
  }
  if (!u32(ref.serial)) throw new RangeError('serial must be a 32-bit unsigned integer');
}

/** Luhn mod N check character over the alphanumeric alphabet. */
export function checkCharacter(body: string): string {
  const n = ALPHABET.length;
  let factor = 2;
  let sum = 0;
  for (let i = body.length - 1; i >= 0; i--) {
    const codePoint = ALPHABET.indexOf(body[i]);
    if (codePoint < 0) throw new RangeError(`Invalid character "${body[i]}" in ticket ID`);
    let addend = factor * codePoint;
    factor = factor === 2 ? 1 : 2;
    addend = Math.floor(addend / n) + (addend % n);
    sum += addend;
  }
  return ALPHABET[(n - (sum % n)) % n];
}

export function tierLetter(tier: number): string {
  return String.fromCharCode(65 + tier);
}

export function eventCode(eventId: number): string {
  return eventId.toString(36).toUpperCase().padStart(4, '0');
}

export function formatTicketId(ref: TicketRef): string {
  assertTicketRef(ref);
  const event = eventCode(ref.eventId);
  const tier = tierLetter(ref.tier);
  const serial = String(ref.serial).padStart(6, '0');
  return `${event}-${tier}-${serial}-${checkCharacter(event + tier + serial)}`;
}

export function parseTicketId(text: string): TicketRef {
  const match = /^([0-9A-Z]{4,7})-([A-Z])-(\d{6,10})-([0-9A-Z])$/.exec(text.trim().toUpperCase());
  if (!match) throw new RangeError('Ticket ID has the wrong format');
  const [, event, tier, serial, check] = match;
  if (checkCharacter(event + tier + serial) !== check) {
    throw new RangeError('Ticket ID check character does not match (typo?)');
  }
  const ref: TicketRef = {
    eventId: parseInt(event, 36),
    tier: tier.charCodeAt(0) - 65,
    serial: Number(serial),
  };
  assertTicketRef(ref);
  return ref;
}

import type { EventDetails, TicketFields } from './types.ts';

/** Every placeholder the designer offers, with a description. */
export const PLACEHOLDERS: { key: string; label: string }[] = [
  { key: 'event.name', label: 'Event name' },
  { key: 'event.subtitle', label: 'Subtitle / tour name' },
  { key: 'event.artist', label: 'Artist / performer' },
  { key: 'event.venue', label: 'Venue' },
  { key: 'event.address', label: 'Venue address' },
  { key: 'event.date', label: 'Date' },
  { key: 'event.doors', label: 'Doors open' },
  { key: 'event.starts', label: 'Show starts' },
  { key: 'event.organizer', label: 'Organizer' },
  { key: 'event.website', label: 'Website' },
  { key: 'event.terms', label: 'Terms and conditions' },
  { key: 'tier.name', label: 'Ticket type' },
  { key: 'tier.price', label: 'Price' },
  { key: 'tier.reentry', label: 'Re-entry (Allowed / Not allowed)' },
  { key: 'seat.section', label: 'Section' },
  { key: 'seat.row', label: 'Row' },
  { key: 'seat.seat', label: 'Seat' },
  { key: 'seat.gate', label: 'Gate' },
  { key: 'ticket.id', label: 'Ticket ID (required for staff)' },
  { key: 'ticket.serial', label: 'Serial number' },
];

export function fieldValue(fields: TicketFields, path: string): string {
  if (path === 'tier.reentry') {
    if (fields.tier.reentry === undefined) return '';
    return fields.tier.reentry ? 'Allowed' : 'Not allowed';
  }
  let node: unknown = fields;
  for (const part of path.split('.')) {
    if (node === null || typeof node !== 'object') return '';
    node = (node as Record<string, unknown>)[part];
  }
  return node === undefined || node === null ? '' : String(node);
}

/** Replaces {{path}} placeholders. Unknown or empty placeholders become empty text. */
export function fillPlaceholders(text: string, fields: TicketFields): string {
  return text.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_, path: string) => fieldValue(fields, path));
}

/** Sample details used in the designer preview. */
export const SAMPLE_DETAILS: EventDetails = {
  event: {
    name: 'Colombo Live 2027',
    subtitle: 'The Island Tour',
    artist: 'The Coastal Lights',
    venue: 'Nelum Pokuna Theatre',
    address: 'Colombo 07, Sri Lanka',
    date: 'Sat 14 March 2027',
    doors: '5:00 PM',
    starts: '7:00 PM',
    organizer: 'Codexus Events',
    website: 'codexus.lk/verify',
    terms: 'Valid for one entry. Activated only when sold by an authorized shop. Do not post photos of this ticket.',
  },
  tier: { name: 'VIP', price: 'LKR 15,000', reentry: true },
  seat: { section: 'B', row: '7', seat: '21', gate: 'North' },
  custom: { ageLimit: '18+', dressCode: 'Smart casual' },
};

/** Same length as a real QT1 token, so the preview QR has the real density. Not a valid ticket. */
export const SAMPLE_TOKEN = ('QT1:SAMPLEPREVIEWONLYNOTAVALIDTICKET' + 'A'.repeat(126)).slice(0, 126);

export function sampleFields(details: EventDetails = SAMPLE_DETAILS, serial = 21, id = '01KB-B-000021-4'): TicketFields {
  return { ...details, ticket: { id, serial, token: SAMPLE_TOKEN } };
}

export const SAMPLE_FIELDS: TicketFields = sampleFields();

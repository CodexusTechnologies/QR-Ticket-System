/**
 * Back-office inventory for one event: issue, allocate to shops, activate
 * on sale, freeze, void, and publish gate manifests.
 *
 * The central idea: a printed ticket is worthless until a shop activates it
 * at the moment of sale. Stolen or lost boxes of unsold stock cannot get
 * anyone through the gate.
 *
 * This in-memory model holds the business rules. The API service stores the
 * same state in a database and calls these rules.
 */

import type { SigningKey } from './keys.ts';
import { exportPublicKey } from './keys.ts';
import { MANIFEST_FORMAT, type GateManifest, type TierRule } from './manifest.ts';
import { inRanges, normalizeRanges, rangesFromSerials, type Range } from './ranges.ts';
import { formatTicketId, parseTicketId, type TicketRef } from './ticket-id.ts';
import { signTicket, verifyTicket } from './token.ts';
import { buildKeyring } from './keys.ts';

export type TicketState = 'ISSUED' | 'ALLOCATED' | 'SOLD' | 'VOIDED';

export interface InventoryTicket {
  ref: TicketRef;
  /** Human-readable ID printed on the ticket. */
  id: string;
  /** Signed QR token printed on the ticket. */
  token: string;
  state: TicketState;
  shop?: string;
  soldAt?: string;
}

export interface EventConfig {
  eventId: number;
  name: string;
  tiers: TierRule[];
  doorsOpen?: string;
  doorsClose?: string;
}

export interface Shop {
  code: string;
  name: string;
}

export interface ShopStock {
  shop: string;
  name: string;
  allocated: number;
  sold: number;
  remaining: number;
  frozen: number;
}

/** What anyone may see about a ticket ID, e.g. a buyer checking before a resale. */
export interface PublicStatus {
  id: string;
  exists: boolean;
  tierName?: string;
  status?: 'NOT_SOLD_YET' | 'VALID' | 'FROZEN' | 'CANCELLED';
}

export class InventoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InventoryError';
  }
}

export class EventInventory {
  readonly config: EventConfig;
  private readonly key: SigningKey;
  private readonly tickets = new Map<number, InventoryTicket>();
  private readonly shops = new Map<string, Shop>();
  private frozen: Range[] = [];
  private nextSerial = 1;
  private manifestVersion = 0;

  constructor(config: EventConfig, ticketKey: SigningKey) {
    if (config.tiers.length === 0) throw new InventoryError('An event needs at least one tier');
    this.config = config;
    this.key = ticketKey;
  }

  registerShop(code: string, name: string): Shop {
    if (!/^[A-Z0-9]{2,8}$/.test(code)) throw new InventoryError('Shop code must be 2–8 letters/digits');
    if (this.shops.has(code)) throw new InventoryError(`Shop ${code} already exists`);
    const shop = { code, name };
    this.shops.set(code, shop);
    return shop;
  }

  /** Creates and signs `count` tickets for a tier. Serials continue from the last batch. */
  issueBatch(tier: number, count: number): InventoryTicket[] {
    if (!this.config.tiers.some((t) => t.tier === tier)) throw new InventoryError(`Unknown tier ${tier}`);
    if (!Number.isInteger(count) || count < 1) throw new InventoryError('count must be a positive integer');
    const batch: InventoryTicket[] = [];
    for (let i = 0; i < count; i++) {
      const ref: TicketRef = { eventId: this.config.eventId, tier, serial: this.nextSerial++ };
      const ticket: InventoryTicket = {
        ref,
        id: formatTicketId(ref),
        token: signTicket(ref, this.key),
        state: 'ISSUED',
      };
      this.tickets.set(ref.serial, ticket);
      batch.push(ticket);
    }
    return batch;
  }

  /** Hands a serial range to a shop. Unsold stock can be moved to another shop. */
  allocate(shopCode: string, start: number, end: number): number {
    if (!this.shops.has(shopCode)) throw new InventoryError(`Unknown shop ${shopCode}`);
    const serials = this.serialsIn(start, end);
    for (const serial of serials) {
      const t = this.tickets.get(serial)!;
      if (t.state === 'SOLD' || t.state === 'VOIDED') {
        throw new InventoryError(`Ticket ${t.id} is ${t.state.toLowerCase()} and cannot be reallocated`);
      }
    }
    for (const serial of serials) {
      const t = this.tickets.get(serial)!;
      t.state = 'ALLOCATED';
      t.shop = shopCode;
    }
    return serials.length;
  }

  /**
   * Activates a ticket at the point of sale. The shop scans the QR code
   * (or types the ID); only tickets allocated to that shop can be sold there.
   */
  recordSale(shopCode: string, codeOrId: string, at: Date = new Date()): InventoryTicket {
    const t = this.find(codeOrId);
    if (t.state === 'SOLD') throw new InventoryError(`Ticket ${t.id} was already sold`);
    if (t.state === 'VOIDED') throw new InventoryError(`Ticket ${t.id} is cancelled`);
    if (t.state !== 'ALLOCATED' || t.shop !== shopCode) {
      throw new InventoryError(`Ticket ${t.id} is not allocated to shop ${shopCode}`);
    }
    if (inRanges(this.frozen, t.ref.serial)) throw new InventoryError(`Ticket ${t.id} is frozen`);
    t.state = 'SOLD';
    t.soldAt = at.toISOString();
    return t;
  }

  /** Blocks a range at every gate, e.g. a shop reports a stolen box. */
  freeze(start: number, end: number): void {
    this.serialsIn(start, end);
    this.frozen = normalizeRanges([...this.frozen, [start, end]]);
  }

  unfreeze(start: number, end: number): void {
    const keep: Range[] = [];
    for (const [a, b] of this.frozen) {
      if (b < start || a > end) keep.push([a, b]);
      else {
        if (a < start) keep.push([a, start - 1]);
        if (b > end) keep.push([end + 1, b]);
      }
    }
    this.frozen = normalizeRanges(keep);
  }

  /** Cancels one ticket for good (refund, misprint, reported stolen after sale). */
  void(codeOrId: string): InventoryTicket {
    const t = this.find(codeOrId);
    t.state = 'VOIDED';
    return t;
  }

  get(serial: number): InventoryTicket | undefined {
    return this.tickets.get(serial);
  }

  /** Public status by printed ID. Reveals nothing that helps a forger. */
  publicStatus(id: string): PublicStatus {
    let ref: TicketRef;
    try {
      ref = parseTicketId(id);
    } catch {
      return { id, exists: false };
    }
    const t = this.tickets.get(ref.serial);
    if (!t || t.id !== formatTicketId(ref)) return { id, exists: false };
    const tierName = this.config.tiers.find((x) => x.tier === t.ref.tier)?.name;
    let status: PublicStatus['status'];
    if (t.state === 'VOIDED') status = 'CANCELLED';
    else if (inRanges(this.frozen, t.ref.serial)) status = 'FROZEN';
    else if (t.state === 'SOLD') status = 'VALID';
    else status = 'NOT_SOLD_YET';
    return { id: t.id, exists: true, tierName, status };
  }

  stockReport(): ShopStock[] {
    const report = new Map<string, ShopStock>();
    for (const shop of this.shops.values()) {
      report.set(shop.code, { shop: shop.code, name: shop.name, allocated: 0, sold: 0, remaining: 0, frozen: 0 });
    }
    for (const t of this.tickets.values()) {
      if (!t.shop) continue;
      const row = report.get(t.shop)!;
      row.allocated++;
      if (t.state === 'SOLD') row.sold++;
      else if (t.state === 'ALLOCATED') row.remaining++;
      if (inRanges(this.frozen, t.ref.serial)) row.frozen++;
    }
    return [...report.values()];
  }

  /** Builds the next gate manifest. Sign it with the control key before sending it to scanners. */
  buildManifest(now: Date = new Date()): GateManifest {
    const sold: number[] = [];
    const voided: number[] = [];
    for (const t of this.tickets.values()) {
      if (t.state === 'SOLD') sold.push(t.ref.serial);
      if (t.state === 'VOIDED') voided.push(t.ref.serial);
    }
    return {
      format: MANIFEST_FORMAT,
      eventId: this.config.eventId,
      eventName: this.config.name,
      version: ++this.manifestVersion,
      issuedAt: now.toISOString(),
      doorsOpen: this.config.doorsOpen,
      doorsClose: this.config.doorsClose,
      ticketKeys: [exportPublicKey(this.key)],
      tiers: this.config.tiers,
      active: rangesFromSerials(sold),
      frozen: this.frozen.map(([a, b]): Range => [a, b]),
      voided: voided.sort((a, b) => a - b),
    };
  }

  private serialsIn(start: number, end: number): number[] {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start > end) {
      throw new InventoryError('Invalid serial range');
    }
    const out: number[] = [];
    for (let s = start; s <= end; s++) {
      if (!this.tickets.has(s)) throw new InventoryError(`Serial ${s} was never issued`);
      out.push(s);
    }
    return out;
  }

  /** Accepts either a scanned QR token (signature checked) or a typed ticket ID. */
  private find(codeOrId: string): InventoryTicket {
    const ref: TicketRef = codeOrId.trim().toUpperCase().startsWith('QT1:')
      ? verifyTicket(codeOrId, buildKeyring([exportPublicKey(this.key)]))
      : parseTicketId(codeOrId);
    const t = this.tickets.get(ref.serial);
    if (!t || t.id !== formatTicketId(ref)) throw new InventoryError('Ticket not found for this event');
    return t;
  }
}

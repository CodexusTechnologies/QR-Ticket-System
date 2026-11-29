/**
 * Gate validator: the decision engine that runs on every scanner.
 *
 * It works fully offline from a signed manifest. Every scan is written to an
 * append-only, hash-chained log. When scanners reconnect (to the server or
 * to each other over local Wi-Fi) they exchange logs with `merge()`. Merging
 * is order-independent: every device ends with the same state and the same
 * list of duplicate-entry conflicts, which tell staff exactly which ticket
 * was used twice, where and when.
 */

import { createHash } from 'node:crypto';
import { canonicalJson } from './encoding.ts';
import { buildKeyring, type Keyring } from './keys.ts';
import { verifyManifest, ManifestError, type GateManifest, type SignedManifest, type TierRule } from './manifest.ts';
import { inRanges, normalizeRanges, type Range } from './ranges.ts';
import { formatTicketId } from './ticket-id.ts';
import { TokenError, verifyTicket } from './token.ts';

export type Direction = 'IN' | 'OUT';
export type Verdict = 'ADMIT' | 'REJECT';

export type Reason =
  | 'OK'
  | 'REENTRY_OK'
  | 'EXIT_OK'
  | 'MALFORMED'
  | 'UNKNOWN_KEY'
  | 'BAD_SIGNATURE'
  | 'WRONG_EVENT'
  | 'UNKNOWN_TIER'
  | 'VOIDED'
  | 'FROZEN'
  | 'NOT_ACTIVATED'
  | 'TOO_EARLY'
  | 'TOO_LATE'
  | 'WRONG_GATE'
  | 'ALREADY_USED'
  | 'ALREADY_INSIDE'
  | 'NOT_INSIDE'
  | 'NO_REENTRY';

/** Plain-language messages shown to gate staff. */
export const STAFF_MESSAGES: Record<Reason, string> = {
  OK: 'Valid. Let them in.',
  REENTRY_OK: 'Valid re-entry. Let them in.',
  EXIT_OK: 'Exit recorded. They can come back in with this ticket.',
  MALFORMED: 'Not a ticket for this system. Do not admit.',
  UNKNOWN_KEY: 'Ticket signed with an unknown key. Do not admit; call a supervisor.',
  BAD_SIGNATURE: 'FAKE or altered ticket. Do not admit; call a supervisor.',
  WRONG_EVENT: 'Ticket is for a different event.',
  UNKNOWN_TIER: 'Ticket tier is not valid for this event. Call a supervisor.',
  VOIDED: 'Ticket was cancelled. Do not admit.',
  FROZEN: 'Ticket is from blocked stock (lost or stolen). Do not admit; call a supervisor.',
  NOT_ACTIVATED: 'Genuine ticket but it was never sold. Likely stolen stock. Call a supervisor.',
  TOO_EARLY: 'Doors are not open yet.',
  TOO_LATE: 'Entry for this event has closed.',
  WRONG_GATE: 'Ticket is valid but not for this gate. Direct them to the right entrance.',
  ALREADY_USED: 'Already used. This ticket entered before. Do not admit.',
  ALREADY_INSIDE: 'Holder is already inside. Possible copy. Do not admit.',
  NOT_INSIDE: 'Cannot record exit: this ticket is not inside.',
  NO_REENTRY: 'This ticket does not allow re-entry. Warn the holder before they leave.',
};

export interface ScanContext {
  gateId: string;
  /** Milliseconds since epoch. Defaults to now. */
  at?: number;
  direction?: Direction;
}

export interface EntryInfo {
  at: number;
  gateId: string;
  deviceId: string;
}

export interface ScanResult {
  verdict: Verdict;
  reason: Reason;
  message: string;
  ticketId?: string;
  serial?: number;
  tierName?: string;
  /** For ALREADY_USED / ALREADY_INSIDE: when and where the ticket was first admitted. */
  previous?: EntryInfo;
}

export interface ScanRecord {
  deviceId: string;
  seq: number;
  at: number;
  gateId: string;
  direction: Direction;
  verdict: Verdict;
  reason: Reason;
  serial?: number;
  tier?: number;
  prevHash: string;
  hash: string;
}

export interface Conflict {
  serial: number;
  ticketId: string;
  /** The admission that counts. */
  first: EntryInfo;
  /** The admission that should not have happened (made while offline). */
  duplicate: EntryInfo;
}

interface Presence {
  inside: boolean;
  firstIn: EntryInfo;
  lastIn: EntryInfo;
}

function recordHash(record: Omit<ScanRecord, 'hash'>): string {
  return createHash('sha256').update(canonicalJson(record)).digest('hex');
}

function genesis(deviceId: string): string {
  return createHash('sha256').update(`genesis:${deviceId}`).digest('hex');
}

/** Checks one device's log is complete and untampered (no edits, gaps or reordering). */
export function verifyLogChain(records: ScanRecord[]): boolean {
  if (records.length === 0) return true;
  const deviceId = records[0].deviceId;
  let prev = genesis(deviceId);
  for (let i = 0; i < records.length; i++) {
    const { hash, ...rest } = records[i];
    if (rest.deviceId !== deviceId || rest.seq !== i + 1 || rest.prevHash !== prev) return false;
    if (recordHash(rest) !== hash) return false;
    prev = hash;
  }
  return true;
}

export class GateValidator {
  readonly deviceId: string;
  private readonly trust: Keyring;
  private manifest!: GateManifest;
  private ticketKeys!: Keyring;
  private tiers!: Map<number, TierRule>;
  private frozen!: Range[];
  private active!: Range[];
  private voided!: Set<number>;

  private readonly own: ScanRecord[] = [];
  private readonly remote = new Map<string, ScanRecord>();
  private presence = new Map<number, Presence>();
  private conflictList: Conflict[] = [];

  /**
   * @param signed  manifest from the organizer
   * @param trustedControlKeys  public keys allowed to sign manifests (installed when the scanner is enrolled)
   * @param deviceId  unique name of this scanner, e.g. "gate-north-03"
   */
  constructor(signed: SignedManifest, trustedControlKeys: Keyring, deviceId: string) {
    if (!deviceId) throw new Error('deviceId is required');
    this.deviceId = deviceId;
    this.trust = trustedControlKeys;
    this.load(verifyManifest(signed, trustedControlKeys));
  }

  get manifestVersion(): number {
    return this.manifest.version;
  }

  /** Applies a newer manifest (new sales, freezes, cancellations). Older versions are refused. */
  updateManifest(signed: SignedManifest): void {
    const next = verifyManifest(signed, this.trust);
    if (next.eventId !== this.manifest.eventId) throw new ManifestError('Manifest is for a different event');
    if (next.version <= this.manifest.version) {
      throw new ManifestError(`Manifest version ${next.version} is not newer than ${this.manifest.version}`);
    }
    this.load(next);
  }

  /** Checks a ticket without recording anything (supervisor "check" mode). */
  inspect(token: string, ctx: ScanContext): ScanResult {
    return this.evaluate(token, ctx).result;
  }

  /** Scans a ticket at the gate, records the result and returns the decision. */
  scan(token: string, ctx: ScanContext): ScanResult {
    const at = ctx.at ?? Date.now();
    const direction = ctx.direction ?? 'IN';
    const { result, tier } = this.evaluate(token, { ...ctx, at, direction });
    const prevHash = this.own.length ? this.own[this.own.length - 1].hash : genesis(this.deviceId);
    const base: Omit<ScanRecord, 'hash'> = {
      deviceId: this.deviceId,
      seq: this.own.length + 1,
      at,
      gateId: ctx.gateId,
      direction,
      verdict: result.verdict,
      reason: result.reason,
      serial: result.serial,
      tier,
      prevHash,
    };
    const record: ScanRecord = { ...base, hash: recordHash(base) };
    this.own.push(record);
    if (record.verdict === 'ADMIT' && record.serial !== undefined) {
      this.apply(record, this.presence, null);
    }
    return result;
  }

  /** This scanner's full log, to send to the server or to other scanners. */
  exportLog(): ScanRecord[] {
    return this.own.map((r) => ({ ...r }));
  }

  /**
   * Merges logs from other scanners. Safe to call repeatedly with the same
   * records. Returns how many new records were added and all known conflicts.
   */
  merge(records: ScanRecord[]): { added: number; conflicts: Conflict[] } {
    let added = 0;
    for (const r of records) {
      if (r.deviceId === this.deviceId) continue;
      const { hash, ...rest } = r;
      if (recordHash(rest) !== hash) throw new Error(`Record ${r.deviceId}#${r.seq} was tampered with`);
      const key = `${r.deviceId}#${r.seq}`;
      if (!this.remote.has(key)) {
        this.remote.set(key, { ...r });
        added++;
      }
    }
    if (added > 0) this.rebuild();
    return { added, conflicts: this.conflicts() };
  }

  conflicts(): Conflict[] {
    return this.conflictList.map((c) => ({ ...c }));
  }

  stats(): { admitted: number; inside: number; rejected: number; byReason: Partial<Record<Reason, number>> } {
    const byReason: Partial<Record<Reason, number>> = {};
    let rejected = 0;
    for (const r of this.own) {
      byReason[r.reason] = (byReason[r.reason] ?? 0) + 1;
      if (r.verdict === 'REJECT') rejected++;
    }
    let inside = 0;
    for (const p of this.presence.values()) if (p.inside) inside++;
    return { admitted: this.presence.size, inside, rejected, byReason };
  }

  private load(m: GateManifest): void {
    this.manifest = m;
    this.ticketKeys = buildKeyring(m.ticketKeys);
    this.tiers = new Map(m.tiers.map((t) => [t.tier, t]));
    this.frozen = normalizeRanges(m.frozen);
    this.active = normalizeRanges(m.active);
    this.voided = new Set(m.voided);
  }

  private result(verdict: Verdict, reason: Reason, extra: Partial<ScanResult> = {}): ScanResult {
    return { verdict, reason, message: STAFF_MESSAGES[reason], ...extra };
  }

  private evaluate(token: string, ctx: ScanContext): { result: ScanResult; tier?: number } {
    const at = ctx.at ?? Date.now();
    const direction = ctx.direction ?? 'IN';

    let decoded;
    try {
      decoded = verifyTicket(token, this.ticketKeys);
    } catch (err) {
      const reason: Reason = err instanceof TokenError ? err.code : 'MALFORMED';
      return { result: this.result('REJECT', reason) };
    }

    const ticketId = formatTicketId(decoded);
    const serial = decoded.serial;
    const tierRule = this.tiers.get(decoded.tier);
    const info = { ticketId, serial, tierName: tierRule?.name };
    const reject = (reason: Reason, extra: Partial<ScanResult> = {}) => ({
      result: this.result('REJECT', reason, { ...info, ...extra }),
      tier: decoded.tier,
    });

    if (decoded.eventId !== this.manifest.eventId) return reject('WRONG_EVENT');
    if (!tierRule) return reject('UNKNOWN_TIER');
    if (this.voided.has(serial)) return reject('VOIDED');
    if (inRanges(this.frozen, serial)) return reject('FROZEN');
    if (!inRanges(this.active, serial)) return reject('NOT_ACTIVATED');

    const presence = this.presence.get(serial);

    if (direction === 'OUT') {
      if (!tierRule.reentry) return reject('NO_REENTRY');
      if (!presence?.inside) return reject('NOT_INSIDE');
      return { result: this.result('ADMIT', 'EXIT_OK', info), tier: decoded.tier };
    }

    if (this.manifest.doorsOpen && at < Date.parse(this.manifest.doorsOpen)) return reject('TOO_EARLY');
    if (this.manifest.doorsClose && at > Date.parse(this.manifest.doorsClose)) return reject('TOO_LATE');
    if (tierRule.gates && !tierRule.gates.includes(ctx.gateId)) return reject('WRONG_GATE');

    if (presence) {
      if (!tierRule.reentry) return reject('ALREADY_USED', { previous: presence.firstIn });
      if (presence.inside) return reject('ALREADY_INSIDE', { previous: presence.lastIn });
      return { result: this.result('ADMIT', 'REENTRY_OK', info), tier: decoded.tier };
    }
    return { result: this.result('ADMIT', 'OK', info), tier: decoded.tier };
  }

  /** Applies one admitted record to a presence map; reports a conflict if it should not have been admitted. */
  private apply(r: ScanRecord, presence: Map<number, Presence>, conflicts: Conflict[] | null): void {
    const serial = r.serial!;
    const entry: EntryInfo = { at: r.at, gateId: r.gateId, deviceId: r.deviceId };
    const reentry = r.tier !== undefined && this.tiers.get(r.tier)?.reentry === true;
    const p = presence.get(serial);

    if (r.direction === 'OUT') {
      if (p) p.inside = false;
      return;
    }
    if (!p) {
      presence.set(serial, { inside: true, firstIn: entry, lastIn: entry });
      return;
    }
    if (reentry && !p.inside) {
      p.inside = true;
      p.lastIn = entry;
      return;
    }
    conflicts?.push({
      serial,
      ticketId: formatTicketId({ eventId: this.manifest.eventId, tier: r.tier ?? 0, serial }),
      first: reentry ? p.lastIn : p.firstIn,
      duplicate: entry,
    });
  }

  /** Replays every admitted scan from all devices in a fixed order to get one shared truth. */
  private rebuild(): void {
    const all = [...this.own, ...this.remote.values()]
      .filter((r) => r.verdict === 'ADMIT' && r.serial !== undefined)
      .sort((a, b) => a.at - b.at || (a.deviceId < b.deviceId ? -1 : a.deviceId > b.deviceId ? 1 : 0) || a.seq - b.seq);
    const presence = new Map<number, Presence>();
    const conflicts: Conflict[] = [];
    for (const r of all) this.apply(r, presence, conflicts);
    this.presence = presence;
    this.conflictList = conflicts;
  }
}

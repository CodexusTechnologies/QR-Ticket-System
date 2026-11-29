/**
 * Gate manifest: everything a scanner needs to decide on its own, offline.
 *
 * It lists the ticket-signing public keys, the tier rules, which serials are
 * activated (sold), which are frozen or voided, and the door times. The
 * organizer signs it with a separate control key, so a scanner can trust an
 * update received over any channel (Wi-Fi, USB stick, a nearby scanner).
 */

import { sign, verify } from 'node:crypto';
import { canonicalJson } from './encoding.ts';
import type { Keyring, PublicKeyEntry, SigningKey } from './keys.ts';
import type { Range } from './ranges.ts';

export const MANIFEST_FORMAT = 'qt-manifest/1';
const MANIFEST_CONTEXT = Buffer.from('qr-ticket-system/manifest/v1\0');

export interface TierRule {
  /** Tier index, matches the letter on the ticket (0 = A). */
  tier: number;
  name: string;
  /** True if the holder may leave and come back in. */
  reentry: boolean;
  /** Gates this tier may use. Omitted means every gate. */
  gates?: string[];
}

export interface GateManifest {
  format: typeof MANIFEST_FORMAT;
  eventId: number;
  eventName: string;
  /** Goes up by one with every update. Scanners refuse older versions. */
  version: number;
  issuedAt: string;
  /** ISO time; scans before this are refused. */
  doorsOpen?: string;
  /** ISO time; scans after this are refused. */
  doorsClose?: string;
  ticketKeys: PublicKeyEntry[];
  tiers: TierRule[];
  /** Serials that were sold and activated by a shop. */
  active: Range[];
  /** Serials blocked because stock was lost, stolen or recalled. */
  frozen: Range[];
  /** Individually cancelled serials (refunds, misprints, reported stolen). */
  voided: number[];
}

export interface SignedManifest {
  manifest: GateManifest;
  kid: number;
  /** Ed25519 signature, base64. */
  signature: string;
}

export class ManifestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ManifestError';
  }
}

export function signManifest(manifest: GateManifest, controlKey: SigningKey): SignedManifest {
  const bytes = Buffer.concat([MANIFEST_CONTEXT, Buffer.from(canonicalJson(manifest))]);
  return {
    manifest,
    kid: controlKey.kid,
    signature: sign(null, bytes, controlKey.privateKey).toString('base64'),
  };
}

/** Throws ManifestError unless the manifest was signed by a trusted control key. */
export function verifyManifest(signed: SignedManifest, trustedControlKeys: Keyring): GateManifest {
  const publicKey = trustedControlKeys.get(signed.kid);
  if (!publicKey) throw new ManifestError(`Manifest signed by unknown control key ${signed.kid}`);
  const bytes = Buffer.concat([MANIFEST_CONTEXT, Buffer.from(canonicalJson(signed.manifest))]);
  if (!verify(null, bytes, publicKey, Buffer.from(signed.signature, 'base64'))) {
    throw new ManifestError('Manifest signature is invalid: it was altered or forged');
  }
  if (signed.manifest.format !== MANIFEST_FORMAT) {
    throw new ManifestError(`Unsupported manifest format ${String(signed.manifest.format)}`);
  }
  return signed.manifest;
}

/**
 * Ed25519 key handling.
 *
 * Tickets are signed with a private key that never leaves the issuing
 * server (or vault). Gate scanners only hold public keys, so a stolen
 * scanner cannot be used to mint new tickets.
 */

import { createPrivateKey, createPublicKey, generateKeyPairSync, type KeyObject } from 'node:crypto';

/** DER prefix of an Ed25519 SubjectPublicKeyInfo; the raw 32-byte key follows it. */
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

export interface SigningKey {
  /** Key ID, 0–255. Printed inside every token so scanners know which public key to use. */
  kid: number;
  privateKey: KeyObject;
  publicKey: KeyObject;
}

export interface PublicKeyEntry {
  kid: number;
  /** Raw 32-byte Ed25519 public key, base64. */
  publicKey: string;
}

export function generateSigningKey(kid: number): SigningKey {
  if (!Number.isInteger(kid) || kid < 0 || kid > 255) throw new RangeError('kid must be 0–255');
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { kid, privateKey, publicKey };
}

export function exportPublicKey(key: SigningKey): PublicKeyEntry {
  const der = key.publicKey.export({ format: 'der', type: 'spki' });
  return { kid: key.kid, publicKey: der.subarray(ED25519_SPKI_PREFIX.length).toString('base64') };
}

export function importPublicKey(rawBase64: string): KeyObject {
  const raw = Buffer.from(rawBase64, 'base64');
  if (raw.length !== 32) throw new RangeError('Ed25519 public key must be 32 bytes');
  return createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, raw]), format: 'der', type: 'spki' });
}

/** PKCS#8 PEM, for storing the private key in a vault or secrets manager. */
export function exportPrivateKeyPem(key: SigningKey): string {
  return key.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
}

export function importSigningKey(kid: number, pem: string): SigningKey {
  const privateKey = createPrivateKey(pem);
  return { kid, privateKey, publicKey: createPublicKey(privateKey) };
}

export type Keyring = Map<number, KeyObject>;

export function buildKeyring(entries: PublicKeyEntry[]): Keyring {
  return new Map(entries.map((e) => [e.kid, importPublicKey(e.publicKey)]));
}

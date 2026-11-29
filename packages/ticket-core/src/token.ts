/**
 * Signed QR token (format version 1).
 *
 *   QT1:<Base32 of 12-byte body + 64-byte Ed25519 signature>
 *
 * Body layout (big-endian):
 *   [0]     version (1)
 *   [1]     key ID
 *   [2..5]  event ID   (uint32)
 *   [6]     tier       (uint8)
 *   [7..10] serial     (uint32)
 *   [11]    flags      (reserved, 0)
 *
 * The signature covers a domain-separation label plus the body, so a
 * signature made for any other purpose (e.g. a gate manifest) can never be
 * replayed as a ticket.
 *
 * Total: 4 + 122 = 126 characters, all in the QR alphanumeric set
 * (QR version 6 at error-correction level M, easy to print and scan).
 */

import { sign, verify } from 'node:crypto';
import { base32Decode, base32Encode } from './encoding.ts';
import type { Keyring, SigningKey } from './keys.ts';
import { assertTicketRef, type TicketRef } from './ticket-id.ts';

export const TOKEN_PREFIX = 'QT1:';
const VERSION = 1;
const BODY_LENGTH = 12;
const SIGNATURE_LENGTH = 64;
const SIGNING_CONTEXT = Buffer.from('qr-ticket-system/ticket/v1\0');

export type TokenErrorCode = 'MALFORMED' | 'UNKNOWN_KEY' | 'BAD_SIGNATURE';

export class TokenError extends Error {
  readonly code: TokenErrorCode;
  constructor(code: TokenErrorCode, message: string) {
    super(message);
    this.name = 'TokenError';
    this.code = code;
  }
}

export interface DecodedToken extends TicketRef {
  kid: number;
}

function encodeBody(ref: TicketRef, kid: number): Buffer {
  const body = Buffer.alloc(BODY_LENGTH);
  body.writeUInt8(VERSION, 0);
  body.writeUInt8(kid, 1);
  body.writeUInt32BE(ref.eventId, 2);
  body.writeUInt8(ref.tier, 6);
  body.writeUInt32BE(ref.serial, 7);
  body.writeUInt8(0, 11);
  return body;
}

export function signTicket(ref: TicketRef, key: SigningKey): string {
  assertTicketRef(ref);
  const body = encodeBody(ref, key.kid);
  const signature = sign(null, Buffer.concat([SIGNING_CONTEXT, body]), key.privateKey);
  return TOKEN_PREFIX + base32Encode(Buffer.concat([body, signature]));
}

/** Reads the token's fields WITHOUT checking the signature. Use verifyTicket for decisions. */
export function decodeTicket(token: string): { decoded: DecodedToken; body: Buffer; signature: Buffer } {
  const text = token.trim().toUpperCase();
  if (!text.startsWith(TOKEN_PREFIX)) throw new TokenError('MALFORMED', 'Not a QT1 ticket code');
  let raw: Uint8Array;
  try {
    raw = base32Decode(text.slice(TOKEN_PREFIX.length));
  } catch {
    throw new TokenError('MALFORMED', 'Ticket code contains invalid characters');
  }
  if (raw.length !== BODY_LENGTH + SIGNATURE_LENGTH) {
    throw new TokenError('MALFORMED', 'Ticket code has the wrong length');
  }
  const body = Buffer.from(raw.subarray(0, BODY_LENGTH));
  const signature = Buffer.from(raw.subarray(BODY_LENGTH));
  if (body.readUInt8(0) !== VERSION) throw new TokenError('MALFORMED', 'Unsupported ticket code version');
  if (body.readUInt8(11) !== 0) throw new TokenError('MALFORMED', 'Unknown flags set');
  return {
    decoded: {
      kid: body.readUInt8(1),
      eventId: body.readUInt32BE(2),
      tier: body.readUInt8(6),
      serial: body.readUInt32BE(7),
    },
    body,
    signature,
  };
}

/** Verifies the signature and returns the ticket fields. Throws TokenError on any problem. */
export function verifyTicket(token: string, keyring: Keyring): DecodedToken {
  const { decoded, body, signature } = decodeTicket(token);
  const publicKey = keyring.get(decoded.kid);
  if (!publicKey) throw new TokenError('UNKNOWN_KEY', `No public key for key ID ${decoded.kid}`);
  if (!verify(null, Buffer.concat([SIGNING_CONTEXT, body]), publicKey, signature)) {
    throw new TokenError('BAD_SIGNATURE', 'Signature check failed: forged or altered code');
  }
  if (decoded.tier > 25) throw new TokenError('MALFORMED', 'Tier out of range');
  return decoded;
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  base32Decode,
  base32Encode,
  buildKeyring,
  checkCharacter,
  decodeTicket,
  exportPrivateKeyPem,
  exportPublicKey,
  formatTicketId,
  generateSigningKey,
  importSigningKey,
  inRanges,
  normalizeRanges,
  parseTicketId,
  signTicket,
  TokenError,
  TOKEN_PREFIX,
  verifyTicket,
} from '../src/index.ts';

test('Base32 round-trips any bytes and rejects bad input', () => {
  for (let len = 0; len < 40; len++) {
    const bytes = Uint8Array.from({ length: len }, (_, i) => (i * 37 + len) & 255);
    assert.deepEqual(base32Decode(base32Encode(bytes)), bytes);
  }
  assert.throws(() => base32Decode('AB1C'));
  assert.throws(() => base32Decode('AB')); // non-zero padding bits
});

test('ticket ID formats, parses and catches typos', () => {
  const ref = { eventId: 1001, tier: 1, serial: 4821 };
  const id = formatTicketId(ref);
  assert.match(id, /^00RT-B-004821-[0-9A-Z]$/);
  assert.deepEqual(parseTicketId(id), ref);
  assert.deepEqual(parseTicketId(id.toLowerCase()), ref);

  // Every single-character typo in the body is detected.
  const body = id.replace(/-/g, '').slice(0, -1);
  const check = id.slice(-1);
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let i = 0; i < body.length; i++) {
    for (const c of alphabet) {
      if (c === body[i]) continue;
      const typo = body.slice(0, i) + c + body.slice(i + 1);
      assert.notEqual(checkCharacter(typo), check, `missed typo ${typo}`);
    }
  }
  assert.throws(() => parseTicketId('00RT-B-004821-' + (check === 'A' ? 'B' : 'A')));
  assert.throws(() => parseTicketId('not a ticket'));
});

test('signed token verifies and fits a small QR code', () => {
  const key = generateSigningKey(7);
  const keyring = buildKeyring([exportPublicKey(key)]);
  const ref = { eventId: 99, tier: 3, serial: 123456 };
  const token = signTicket(ref, key);
  assert.ok(token.startsWith(TOKEN_PREFIX));
  assert.equal(token.length, 126);
  assert.match(token, /^[0-9A-Z $%*+\-./:]+$/, 'must use only QR alphanumeric characters');
  assert.deepEqual(verifyTicket(token, keyring), { ...ref, kid: 7 });
});

test('any change to a token is detected', () => {
  const key = generateSigningKey(1);
  const keyring = buildKeyring([exportPublicKey(key)]);
  const token = signTicket({ eventId: 5, tier: 0, serial: 42 }, key);
  let detected = 0;
  for (let i = TOKEN_PREFIX.length; i < token.length; i++) {
    const swapped = token[i] === 'A' ? 'B' : 'A';
    const altered = token.slice(0, i) + swapped + token.slice(i + 1);
    assert.throws(() => verifyTicket(altered, keyring), TokenError);
    detected++;
  }
  assert.equal(detected, token.length - TOKEN_PREFIX.length);
});

test('tickets signed by another key are rejected', () => {
  const real = generateSigningKey(1);
  const forger = generateSigningKey(1); // same key ID, different key
  const keyring = buildKeyring([exportPublicKey(real)]);
  const fake = signTicket({ eventId: 5, tier: 0, serial: 1 }, forger);
  assert.throws(() => verifyTicket(fake, keyring), (e: TokenError) => e.code === 'BAD_SIGNATURE');
  const otherKid = signTicket({ eventId: 5, tier: 0, serial: 1 }, generateSigningKey(9));
  assert.throws(() => verifyTicket(otherKid, keyring), (e: TokenError) => e.code === 'UNKNOWN_KEY');
  assert.throws(() => decodeTicket('https://evil.example/ticket'), (e: TokenError) => e.code === 'MALFORMED');
});

test('private keys survive export to PEM and back', () => {
  const key = generateSigningKey(4);
  const restored = importSigningKey(4, exportPrivateKeyPem(key));
  const token = signTicket({ eventId: 1, tier: 0, serial: 1 }, restored);
  assert.equal(verifyTicket(token, buildKeyring([exportPublicKey(key)])).serial, 1);
});

test('serial ranges merge and search correctly', () => {
  const r = normalizeRanges([[10, 20], [21, 25], [1, 3], [5, 5], [2, 4]]);
  assert.deepEqual(r, [[1, 5], [10, 25]]);
  for (const s of [1, 3, 5, 10, 25]) assert.ok(inRanges(r, s));
  for (const s of [0, 6, 9, 26]) assert.ok(!inRanges(r, s));
});

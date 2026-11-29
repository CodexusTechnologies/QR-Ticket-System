# Ticket format

Every ticket carries two codes:

1. **The QR code**: a signed token. This is what admits someone.
2. **The printed ID**: a short human-readable ID for staff, lookups and manual entry. It never admits anyone on its own.

## 1. QR token (format version 1)

```
QT1:<Base32 of 76 bytes>
```

| Bytes | Field | Type | Notes |
|---|---|---|---|
| 0 | version | uint8 | Always `1` for this format |
| 1 | key ID | uint8 | Which ticket-signing key was used (0–255), so keys can rotate |
| 2–5 | event ID | uint32, big-endian | |
| 6 | tier | uint8 | 0–25, printed as A–Z |
| 7–10 | serial | uint32, big-endian | Unique within the event |
| 11 | flags | uint8 | Reserved, must be `0` |
| 12–75 | signature | 64 bytes | Ed25519 over `"qr-ticket-system/ticket/v1\0"` + bytes 0–11 |

**Why these choices**

- **Ed25519:** small (64-byte) signatures, fast to verify on cheap phones, no tricky parameters.
- **Domain-separation label:** a signature made for anything else (for example a manifest) can never pass as a ticket.
- **Base32 (A–Z, 2–7):** all characters fit the QR *alphanumeric* mode, so the code is denser and prints at a comfortable size. Total length is 126 characters, which fits QR version 6 at error-correction level M.
- **No personal data in the code:** a stolen photo of a ticket reveals nothing about the buyer.

Reference implementation: [`packages/ticket-core/src/token.ts`](../packages/ticket-core/src/token.ts).

### Printing guidance

| Setting | Value |
|---|---|
| Error correction | **M** (15%). Use **Q** if tickets will be handled roughly (wristband-style stubs) |
| Minimum size | 25 × 25 mm; 30–35 mm recommended |
| Quiet zone | At least 2 modules of white around the code |
| Colour | Dark on light only; no gradients or images inside the code |

## 2. Printed ID

```
01KB-A-000001-X
 │   │    │    └── check character (Luhn mod 36)
 │   │    └─────── serial (at least 6 digits)
 │   └──────────── tier letter
 └──────────────── event code (event ID in base 36, at least 4 characters)
```

- The **check character** catches every single-character typo when staff type an ID by hand.
- The **shop is not part of the ID.** Unsold stock can move between shops without reprinting. The shop is recorded in the inventory and printed on the packing slip.

Reference implementation: [`packages/ticket-core/src/ticket-id.ts`](../packages/ticket-core/src/ticket-id.ts).

## 3. Gate manifest

A JSON document that the organizer signs with a separate **control key**. Scanners trust only manifests signed by the control keys installed when they were enrolled.

```jsonc
{
  "format": "qt-manifest/1",
  "eventId": 2027,
  "eventName": "Colombo Live 2027",
  "version": 7,                       // must increase; older versions are refused
  "issuedAt": "2027-03-14T11:00:00.000Z",
  "doorsOpen": "2027-03-14T11:30:00.000Z",
  "doorsClose": "2027-03-14T17:30:00.000Z",
  "ticketKeys": [{ "kid": 1, "publicKey": "<32 bytes, base64>" }],
  "tiers": [
    { "tier": 0, "name": "General", "reentry": false },
    { "tier": 1, "name": "VIP", "reentry": true, "gates": ["VIP"] }
  ],
  "active": [[1, 80], [121, 150], [201, 210]],   // sold serials, as ranges
  "frozen": [[180, 200]],                        // blocked stock
  "voided": [57]                                 // individually cancelled
}
```

Ranges keep the manifest small: 100,000 tickets sold in a few batches take only a few kilobytes.

The signature covers `"qr-ticket-system/manifest/v1\0"` + the canonical JSON (keys sorted). Reference implementation: [`packages/ticket-core/src/manifest.ts`](../packages/ticket-core/src/manifest.ts).

## 4. Scan record

Each scanner writes an append-only log. Every record includes the SHA-256 hash of the previous record, so removing, editing or reordering records is detectable with `verifyLogChain()`.

```jsonc
{
  "deviceId": "north-01", "seq": 42, "at": 1805031720000,
  "gateId": "NORTH", "direction": "IN",
  "verdict": "ADMIT", "reason": "OK",
  "serial": 17, "tier": 0,
  "prevHash": "…", "hash": "…"
}
```

## Gate decisions

Checks run in this order. The first failure decides the result.

| # | Check | Refusal reason |
|---|---|---|
| 1 | Is it a valid QT1 code with a known key and a correct signature? | `MALFORMED`, `UNKNOWN_KEY`, `BAD_SIGNATURE` |
| 2 | Is it for this event, with a known tier? | `WRONG_EVENT`, `UNKNOWN_TIER` |
| 3 | Is it cancelled or frozen? | `VOIDED`, `FROZEN` |
| 4 | Was it sold (activated)? | `NOT_ACTIVATED` |
| 5 | Are doors open? | `TOO_EARLY`, `TOO_LATE` |
| 6 | Is this tier allowed at this gate? | `WRONG_GATE` |
| 7 | Has it already entered, or is the holder already inside? | `ALREADY_USED`, `ALREADY_INSIDE` |

Success reasons are `OK`, `REENTRY_OK` and `EXIT_OK`. Each reason has a plain-language staff message in `STAFF_MESSAGES`.

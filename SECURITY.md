# Security

## Reporting a vulnerability

**Please do not open a public issue.** Use GitHub's private reporting instead: go to the repository's **Security** tab and choose **Report a vulnerability**. We aim to reply within 3 working days.

## Threat model

| Threat | Defence | Where |
|---|---|---|
| Forged tickets (designed from scratch) | Ed25519 signature on every QR code; private key never leaves the server | `token.ts` |
| Altered tickets (changing tier or serial) | Signature covers every field; any change is detected | `token.ts`, tests |
| Photocopies, screenshots, resold copies | One entry per ticket; staff see first entry time and gate; offline duplicates reported after sync | `validator.ts` |
| Stolen unsold stock | Tickets are inactive until a shop sells them | `inventory.ts`, `validator.ts` |
| Stock lost after allocation | Freeze ranges; blocked at every gate on the next manifest | `inventory.ts` |
| Shop selling another shop's stock | Sales only allowed for stock allocated to that shop | `inventory.ts` |
| Fake manifest pushed to scanners | Manifests signed with a separate control key; scanners trust only enrolled keys | `manifest.ts` |
| Replaying an old manifest (to undo a freeze) | Scanners refuse any manifest version that is not newer | `validator.ts` |
| Stolen scanner | Holds only public keys, so it cannot create tickets or manifests | design |
| Editing scan logs to hide entries | SHA-256 hash chain per device; edits, gaps and reordering are detected | `validator.ts` |
| Signature reused across purposes | Domain-separation labels for tickets and manifests | `token.ts`, `manifest.ts` |
| Malicious QR codes (phishing links) | The scanner only accepts `QT1:` codes and never opens links | `token.ts` |
| Personal data leak from a ticket photo | QR contains no personal data | `TICKET_FORMAT.md` |

## Known limit

A photocopy of a **sold** ticket can enter **once**: whichever copy arrives first. See the mitigations in [docs/VISION.md](docs/VISION.md#the-one-honest-limit).

## Key handling rules

- Never commit private keys. `.gitignore` blocks `*.pem` and `keys/`.
- Production keys live in a key vault (cloud KMS or an HSM) and are only used by the API.
- Use a new ticket key per major event. Keep the control key separate from ticket keys.
- If a private key may have leaked: stop sales, issue a new key, publish a manifest without the old key, and reprint unsold stock.

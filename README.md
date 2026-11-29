<div align="center">

# 🎫 QR Ticket System

### Beautiful printed tickets that can't be faked, are worthless if stolen, and work at the gate with no internet.

[![CI](https://github.com/CodexusTechnologies/QR-Ticket-System/actions/workflows/ci.yml/badge.svg)](https://github.com/CodexusTechnologies/QR-Ticket-System/actions/workflows/ci.yml)
[![Status](https://img.shields.io/badge/status-engine%20%2B%20designer%20built-blue)](docs/ROADMAP.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

<img src="docs/images/ticket-templates.png" alt="Four ticket designs made with the Ticket Designer: Classic Gold, Neon Night, Festival Sun and Minimal Mono, each with a signed QR code" width="900">

<sub>Real tickets from the four built-in templates. Every QR code is digitally signed.</sub>

</div>

---

## The idea in one minute

Many people still want a **real paper ticket**. They buy it at a shop, hold it, give it as a gift and keep it afterwards. Paper tickets have three old problems:

| Problem | How this system solves it |
|---|---|
| **Fakes.** Anyone with a printer can copy a design. | Every QR code carries a **digital signature** (Ed25519). Without the organizer's private key, a valid code cannot be created or altered. |
| **Stolen stock.** A box of unsold tickets disappears from a shop. | Tickets are **dead until sold**. The shop scans each ticket at the counter to **activate** it. Unsold or frozen tickets are refused at the gate. |
| **Photocopies.** One real ticket is copied and sold many times. | Every ticket enters **exactly once**. The gate shows staff **when and where** the original entered. Gates that went offline sync and **report every duplicate**. |

The buyer needs no app, no account and no phone. They hold a ticket.

## What makes it different

Big platforms such as Ticketmaster's SafeTix fight copying with barcodes that **refresh every few seconds on a phone screen**. That cannot work on paper. This system is built **for paper first**, and it borrows ideas from the railway industry, which has secured printed tickets for decades. See [docs/VISION.md](docs/VISION.md) for the research.

1. **Sale activation.** A ticket becomes valid only when an authorized shop sells it.
2. **Signed QR codes.** Scanners hold only *public* keys, so a stolen scanner cannot make tickets.
3. **Offline-first gates.** Each scanner decides on its own from a **signed manifest**. It never waits for Wi-Fi.
4. **Tamper-proof scan log.** Every scan is hash-chained. Edits or deletions are detected.
5. **Merge-and-alert sync.** Scanners exchange logs and all agree on the same list of duplicate entries.
6. **One-click freeze.** If a shop loses a box, block the whole range at every gate in seconds.
7. **Public check.** A second-hand buyer can check a ticket ID before paying: *valid*, *not sold yet*, *frozen* or *cancelled*.
8. **Layered paper security.** Microtext, foil and UV ink make a fake obvious at a glance; the signature makes it certain.
9. **Your own design.** A visual Ticket Designer: fonts, colours, images, any size, any details, with print-ready output and an automatic print check.

## 🎨 Ticket Designer

Design tickets that look like *your* event, not a generic template.

<img src="docs/images/ticket-designer.png" alt="The Ticket Designer: ticket size and background on the left, live ticket preview in the middle, text styling and print check on the right" width="900">

- **Templates:** Classic Gold, Neon Night, Festival Sun, Minimal Mono, or blank
- **Any size:** standard 5.5 × 2 in, large, DL, A6, card, or custom, with bleed and safe zones
- **Full styling:** 10 fonts or upload your own; colours, gradients, background images, logos, shapes
- **Any detail:** event, artist, venue, date, price, seat, terms, plus your own extra fields
- **Security artwork:** microtext, banknote-style patterns (unique per ticket), foil and hologram areas
- **Print check:** warns before printing if the QR is too small, low-contrast or covered, or if text may be cut or images are blurry
- **Print-ready:** sheets with crop marks (A4, A3, SRA3, Letter) or one-per-page for thermal ticket printers

Open [`apps/designer/dist/ticket-designer.html`](apps/designer/dist/ticket-designer.html) in any browser (it works offline), then print real signed tickets from your design:

```bash
npm run print -- --design my-event.ticket-design.json --count 500
```

Full guide: [docs/TICKET_DESIGNER.md](docs/TICKET_DESIGNER.md)

## How it works

```mermaid
flowchart LR
    A[Organizer creates event<br/>and tiers] --> B[Sign and print tickets]
    B --> C[Allocate serial ranges<br/>to shops]
    C --> D[Shop sells and scans<br/>→ ticket ACTIVATED]
    D --> E[Signed manifest<br/>sent to scanners]
    E --> F{Gate scan<br/>offline-capable}
    F -->|signature ✔ activated ✔<br/>not used ✔ right gate ✔| G[✅ Admit and log]
    F -->|fake, unsold, frozen,<br/>cancelled, used| H[❌ Refuse and tell staff why]
    G --> I[Scanners sync logs<br/>→ duplicate alerts]
```

## Try it now

Requires **Node.js 22.18 or newer**.

```bash
git clone https://github.com/CodexusTechnologies/QR-Ticket-System.git
cd QR-Ticket-System
npm install
npm test               # 30 tests: signatures, tampering, gates, offline sync, designs, printing
npm run demo           # a full gate night: fakes, copies, stolen stock, Wi-Fi loss
npm run print          # out/tickets.html: print-ready sheet of signed tickets (Neon Night template)
npm run build:designer # apps/designer/dist/ticket-designer.html
```

Sample demo output:

```
  ✅ Genuine sold ticket               OK             Valid. Let them in.
  ❌ Photocopy of the same ticket      ALREADY_USED   Already used. This ticket entered before. Do not admit.
  ❌ Forged ticket (wrong key)         BAD_SIGNATURE  FAKE or altered ticket. Do not admit; call a supervisor.
  ❌ Unsold ticket from shop shelf     NOT_ACTIVATED  Genuine ticket but it was never sold. Likely stolen stock.
  ❌ Ticket from the stolen box        FROZEN         Ticket is from blocked stock (lost or stolen).
  ❌ VIP ticket at the general gate    WRONG_GATE     Ticket is valid but not for this gate.
  ⚠️  01KB-A-000002-V entered at NORTH (north-01) and again at SOUTH (south-01). Security alerted.
```

## What's on the ticket

```
┌─────────────────────────────────────────┬──────────────┐
│ COLOMBO LIVE 2027                       │  ▓▓▓▓▓▓▓▓▓▓  │
│ General Admission                       │  ▓▓ QR ▓▓▓▓  │  ← signed code (126 chars)
│ Doors   14 March 2027 · 5:00 PM         │  ▓▓▓▓▓▓▓▓▓▓  │
│ Re-entry Not allowed                    │ 01KB-A-000001-X  ← ID with typo check
│ ·····microtext·····                     │  [  FOIL  ]  │
└─────────────────────────────────────────┴──────────────┘
```

The ID `01KB-A-000001-X` means event `01KB`, tier `A`, serial `000001`, check character `X`. The shop is deliberately not part of the ID, so unsold stock can move between shops without reprinting. Full specification: [docs/TICKET_FORMAT.md](docs/TICKET_FORMAT.md).

## Repository

```
QR-Ticket-System/
├── packages/ticket-core/     ✅ Security engine (signing, inventory, gate validator, sync), 19 tests
├── packages/ticket-design/   ✅ Design engine (format, renderer, print check, print sheets), 11 tests
├── apps/designer/            ✅ Visual Ticket Designer (dist/ = ready-to-open single file)
├── examples/demo.ts          ✅ End-to-end gate-night walkthrough
├── tools/print-tickets.ts    ✅ Prints signed tickets from any design
└── docs/
    ├── VISION.md             Why this design, with the research behind it
    ├── ARCHITECTURE.md       Components, data flow, keys, sync
    ├── TICKET_FORMAT.md      Exact QR and ID formats
    ├── TICKET_DESIGNER.md    How to design and print your own tickets
    ├── GATE_OPERATIONS.md    Gate-day runbook for staff and supervisors
    └── ROADMAP.md            What's built and what's next
```

`ticket-core` contains all the security rules and `ticket-design` all the design and printing rules. The API, shop portal, admin dashboard and scanner app (see the [roadmap](docs/ROADMAP.md)) are thin layers on top of it.

## Supports every kind of event

| Event type | How |
|---|---|
| Concerts, general admission | One-time entry per ticket |
| VIP areas, separate entrances | Tier rule limits which gates accept a tier |
| Festivals, stadiums with re-entry | Re-entry tiers: scan out, scan back in; still one person inside at a time |
| Several entrances, poor network | Offline scanners plus sync with conflict alerts |
| Door-time limits | Entry refused before doors open or after entry closes |
| Seated, multi-day, named tickets | Planned. See the [roadmap](docs/ROADMAP.md) |

## Security

Read [SECURITY.md](SECURITY.md) for the threat model and how to report a vulnerability privately. Short version: QR codes are signed, never plain numbers. Private keys never go on scanners. Every scan is logged in a tamper-evident chain.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © 2026 Codexus Technologies

<div align="center">

**Reliability at the gate. Accountability for every ticket.**

</div>

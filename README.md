<div align="center">

# 🎫 QR Ticket System

### Physical Concert Tickets with Secure QR Validation

**Printed tickets people love to hold. Digital security organizers can trust.**

[![Status](https://img.shields.io/badge/status-pilot%20phase-orange)](#-roadmap)
[![License](https://img.shields.io/badge/license-proprietary-blue)](LICENSE)
[![Maintained by Codexus](https://img.shields.io/badge/maintained%20by-Codexus%20Technologies-black)](https://github.com/codexus-technologies)

</div>

---

## 📖 Overview

**QR Ticket System** is an end-to-end platform for producing, distributing and validating **physical concert tickets** that carry a **cryptographically signed QR code**.

Many concert-goers still prefer a printed pass. This system keeps that experience while adding the reliability of a digital platform: every paper ticket is unique, traceable to the authorized shop that sold it, and can be used **exactly once** at the gate. No buyer is forced to install an app.

It covers the full ticket lifecycle:

```
 Generate ──► Print ──► Allocate to shop ──► Sell ──► Scan at gate ──► Audit
```

## ✨ Key Features

### 🎟️ Ticket Generation & Management
- Collision-free unique ticket IDs
- Batch creation by event, price tier and quantity
- Print-ready PDF / high-resolution image export for professional printers
- General admission **and** assigned seating support

### 🔐 Security & Anti-Fraud
- **Signed QR payloads**: codes cannot be forged or altered
- **One-time use**: a ticket is marked used the moment it is scanned
- **Offline validation fallback** using a short-lived signed cache for venues with weak connectivity
- Optional print security marks (microtext, hologram area, UV-reactive ink)
- Full audit log of every scan attempt (timestamp, device, result)

### 🏪 Sales Channels & Shop Support
- Shop accounts with locked, allocated ticket ranges
- Real-time stock visibility per outlet
- Sales recording via web form or point-of-sale QR scan
- **Freeze or recall** an entire shop batch in seconds if stock is lost or stolen

### 🚪 Entry Validation
- Fast camera-based QR scanner for phones or dedicated devices
- Clear ✅ / ❌ feedback showing tier and seat
- Manual code entry when print quality is poor
- Live dashboard: entries by gate, time and remaining capacity

## 🏷️ Ticket Identification Format

Every ticket gets a structured, human-readable ID **before printing**:

```
EVT25 · SH03 · A · 00482
  │      │     │    └── Sequential number within the batch
  │      │     └─────── Price tier / zone
  │      └───────────── Shop code (authorized outlet)
  └──────────────────── Event code
```

The human-readable code is printed on the ticket as a backup for scanning failures and to help staff resolve disputes. The **QR code never contains only this ID**. It always carries a signed token. See [`docs/TICKET_FORMAT.md`](docs/TICKET_FORMAT.md).

## 🧩 System Components

| Component | Path | Purpose |
|---|---|---|
| **Ticket Service (API)** | [`apps/api`](apps/api) | Ticket generation, signing, inventory, shop allocation, validation endpoints |
| **Shop Portal** | [`apps/shop-portal`](apps/shop-portal) | Outlets confirm handovers, record sales and view their stock |
| **Admin Dashboard** | [`apps/admin-dashboard`](apps/admin-dashboard) | Organizers manage events, batches, shops and watch live entry stats |
| **Gate Scanner** | [`apps/scanner`](apps/scanner) | Mobile / web PWA for gate staff, with offline mode |
| **Ticket Core** | [`packages/ticket-core`](packages/ticket-core) | Shared library: ID format, QR payload encoding, signature verification |
| **Print Templates** | [`templates/print`](templates/print) | Print-ready ticket layouts |

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full design.

## 🔄 How It Works

```mermaid
flowchart LR
    A[Admin creates event<br/>& price tiers] --> B[Generate batch<br/>with signed QR]
    B --> C[Allocate range<br/>to shop SH03]
    C --> D[Print & package<br/>with packing slip]
    D --> E[Shop confirms<br/>handover]
    E --> F[Shop records sale]
    F --> G{Gate scan}
    G -->|Valid signature,<br/>unused, active range| H[✅ Entry granted<br/>ticket marked USED]
    G -->|Forged / used /<br/>frozen range| I[❌ Rejected<br/>& logged]
```

### Shop Distribution Workflow
1. **Create shop profiles**: register each outlet with a short shop code and contact details.
2. **Allocate a numbered range**: e.g. `00100`–`00250`, locked to that shop.
3. **Print & package by range**: with a packing slip listing the first and last codes.
4. **Handover with confirmation**: the shop confirms count and range; the system records timestamp and receiving user.
5. **Track sales & stock**: organizers see live remaining inventory per outlet.

## 🛠️ Proposed Tech Stack

> The stack below is the initial proposal and may change during the pilot.

| Layer | Technology |
|---|---|
| Backend API | Node.js · TypeScript · NestJS |
| Database | PostgreSQL |
| Cache / real-time | Redis · WebSockets |
| Web apps | React · TypeScript · Vite |
| Scanner | Progressive Web App (camera API, IndexedDB for offline cache) |
| QR signing | Ed25519 signatures (public-key verification on scanners) |
| PDF export | Server-side PDF rendering for print-ready batches |
| Infra | Docker · GitHub Actions CI |

## 🚀 Getting Started

> ⚠️ The project is in its **pilot phase**. Setup instructions will be completed as each component lands.

### Prerequisites
- Node.js 20+
- pnpm 9+
- Docker & Docker Compose
- PostgreSQL 16 and Redis 7 (or use Docker Compose)

### Installation
```bash
git clone https://github.com/codexus-technologies/qr-ticket-system.git
cd qr-ticket-system
cp .env.example .env          # fill in your local values
pnpm install
docker compose up -d          # Postgres + Redis
pnpm dev
```

### Generating signing keys (local development only)
```bash
pnpm --filter api keys:generate
```
> 🔑 Never commit private keys. Production keys live in a secure vault and are rotated between major events. See [`SECURITY.md`](SECURITY.md).

## 📁 Repository Structure

```
qr-ticket-system/
├── apps/
│   ├── api/                 # Ticket generation, inventory & validation service
│   ├── shop-portal/         # Web portal for authorized outlets
│   ├── admin-dashboard/     # Organizer dashboard & live entry stats
│   └── scanner/             # Gate validation PWA (online + offline)
├── packages/
│   └── ticket-core/         # Shared ID format, QR encoding & verification
├── templates/
│   └── print/               # Print-ready ticket templates
├── docs/                    # Architecture, ticket format, roadmap
├── .github/                 # Issue/PR templates & CI workflows
├── .env.example
└── README.md
```

## 🗺️ Roadmap

- [ ] **Phase 1: Foundation**: data model, ID format, signed QR payload spec
- [ ] **Phase 2: Generation & Print**: batch generation, PDF export, print template
- [ ] **Phase 3: Shop Distribution**: shop profiles, range allocation, handover & sales tracking
- [ ] **Phase 4: Gate Validation**: scanner PWA, one-time-use enforcement, offline mode
- [ ] **Phase 5: Pilot**: single-event pilot with a small batch, full sales → entry cycle
- [ ] **Phase 6: Scale**: larger inventories, more outlets, live dashboard hardening

Full details in [`docs/ROADMAP.md`](docs/ROADMAP.md).

## 🔒 Security

Security is central to this project. Key principles:
- QR codes always carry a **signature**, never just a sequential number
- Signing keys are **rotated between major events** and kept offline or in a vault
- **Every scan attempt is logged** for audit
- Tickets are printed on stock that is hard to photocopy cleanly

Found a vulnerability? **Please do not open a public issue.** Follow [`SECURITY.md`](SECURITY.md).

## 🤝 Contributing

Internal contributors, please read [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening a pull request.

## 📄 License

Copyright © 2026 **Codexus Technologies**. All rights reserved. See [`LICENSE`](LICENSE).

---

<div align="center">

Built by **[Codexus Technologies](https://github.com/codexus-technologies)**

*Reliability at the gate. Accountability for every ticket.*

</div>

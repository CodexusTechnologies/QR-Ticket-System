# Architecture

## Overview

```mermaid
flowchart TB
    subgraph Server["Organizer server (online)"]
        API[Ticket API<br/>planned]
        DB[(Database)]
        Vault[(Key vault<br/>ticket key + control key)]
        API --- DB
        API --- Vault
    end

    Admin[Admin dashboard<br/>planned] --> API
    Shop[Shop portal / POS scan<br/>planned] -->|activate on sale| API
    Print[Print shop] -.->|PDF batches| API

    API -->|signed manifest| S1[Scanner north-01]
    API -->|signed manifest| S2[Scanner south-01]
    S1 <-->|log exchange on local Wi-Fi| S2
    S1 -->|scan logs| API
    S2 -->|scan logs| API

    Public[Public verify page<br/>planned] -->|status by ID| API
```

All business and security rules live in **`packages/ticket-core`**. Every other component is a thin layer that stores data, shows screens and calls the core.

## Components

| Component | Status | Role |
|---|---|---|
| `packages/ticket-core` | ✅ Built and tested | Ticket IDs, Ed25519 tokens, keys, inventory rules, manifests, gate validator, log sync |
| `examples/demo.ts` | ✅ Built | Runs a complete event through the core |
| `packages/ticket-design` | ✅ Built and tested | Design format, SVG renderer, print check, print sheets with crop marks |
| `apps/designer` | ✅ Built | Visual Ticket Designer (single offline HTML file) |
| `tools/print-tickets.ts` | ✅ Built | Signed tickets from any design, print-ready |
| Ticket API | Planned | HTTP service and database around `EventInventory` |
| Admin dashboard | Planned | Events, tiers, batches, shops, live entry stats, conflict alerts |
| Shop portal | Planned | Shop staff scan a ticket at the counter to sell and activate it |
| Gate scanner app | Planned | Offline PWA running `GateValidator`; big green or red result screen |
| Public verify page | Planned | Buyers type a ticket ID to check its status |

## Keys

| Key | Held by | Used for |
|---|---|---|
| **Ticket key** (private) | Server vault only | Signing ticket QR codes |
| **Ticket key** (public) | Inside every manifest | Scanners verify QR codes |
| **Control key** (private) | Server vault only | Signing gate manifests |
| **Control key** (public) | Installed on each scanner at enrolment | Scanners trust only genuine manifests |

Each key has a 1-byte key ID, so a new key can be introduced while old tickets stay valid. Use a fresh ticket key for each major event. If a key may have leaked, stop selling, issue a new key and reprint unsold stock.

## Ticket lifecycle

```mermaid
stateDiagram-v2
    [*] --> ISSUED: issueBatch (signed and printed)
    ISSUED --> ALLOCATED: allocate to shop
    ALLOCATED --> ALLOCATED: move to another shop
    ALLOCATED --> SOLD: recordSale (activation)
    ISSUED --> VOIDED
    ALLOCATED --> VOIDED
    SOLD --> VOIDED: refund or reported stolen
    SOLD --> [*]: admitted at gate
```

Any range can also be **frozen** and unfrozen. Frozen tickets cannot be sold and are refused at every gate.

## Gate sync

1. Before doors open, each scanner downloads the latest signed manifest.
2. During the event the server pushes newer manifests (new sales, freezes, cancellations). A scanner accepts a manifest only if the signature is valid **and** the version number is higher.
3. Each scan is decided locally and appended to the scanner's hash-chained log.
4. Scanners send their logs to the server and to nearby scanners whenever they can. `merge()` is idempotent and order-independent. Every device replays all admitted scans in the same order (time, device, sequence), so all devices reach the **same** state and the **same** conflict list.
5. The dashboard shows conflicts as security alerts: the ticket ID, the first entry and the duplicate.

## Scale targets

| Measure | Target |
|---|---|
| Decision time on a mid-range phone | under 50 ms (one signature check and map lookups) |
| Gate throughput | limited only by people; about 600–900 per lane per hour |
| Manifest size for 100,000 tickets | a few KB when sold in batches; worst case about 1 MB |
| Tickets per event | up to 4.29 billion serials (uint32) |

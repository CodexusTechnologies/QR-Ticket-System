# Roadmap

## ✅ Phase 1: Core engine (done)

- [x] Ticket ID format with typo-catching check character
- [x] Ed25519-signed QR token, 126 characters in QR alphanumeric mode
- [x] Key generation, export and import; key IDs for rotation
- [x] Inventory: issue batches, allocate ranges to shops, move unsold stock
- [x] **Sale activation:** only sold tickets admit
- [x] Freeze and unfreeze ranges; cancel single tickets
- [x] Public status lookup for second-hand buyers
- [x] Signed gate manifest with version protection
- [x] Offline gate validator: door times, gate rules, re-entry, plain-language staff messages
- [x] Hash-chained scan logs with tamper detection
- [x] Order-independent log merge with duplicate-entry conflict reports
- [x] 19 automated tests and CI

## ✅ Phase 1b: Ticket Designer (done)

- [x] Design file format (`qt-design/1`) with text, images, shapes, lines, QR, microtext, guilloche and foil
- [x] Size presets and custom sizes, bleed and safe zone, layout rescaling
- [x] Fonts: 10 built-in plus uploaded brand fonts embedded in the design
- [x] Backgrounds: colour, gradient, image, security patterns
- [x] Event details and custom fields with `{{placeholders}}`
- [x] Four templates
- [x] Automatic print check (QR size, contrast and placement, safe zone, text size, image DPI)
- [x] Print-ready sheets with crop marks, plus one-per-page thermal output
- [x] Visual designer app: drag, resize, layers, undo/redo, templates, export
- [x] `npm run print` produces signed tickets from any design
- [x] 11 design tests

## Designer: next

- [ ] Several designs per event (one per tier)
- [ ] Direct PDF export with CMYK and spot-colour (foil) layers for print shops
- [ ] Back-side design (terms, sponsor ads, map)
- [ ] Google Fonts picker
- [ ] Snap guides and alignment tools

## Phase 2: Ticket API and database

- [ ] HTTP API around `EventInventory` (PostgreSQL)
- [ ] Roles: organizer, shop staff, gate staff, supervisor
- [ ] Private keys in a key vault (cloud KMS or hardware)
- [ ] Manifest publishing endpoint and push updates
- [ ] Scan log upload, chain verification and conflict alerts
- [ ] PDF export for print shops, with packing slips per shop range

## Phase 3: Shop portal

- [ ] Phone-based "scan to sell" screen for shop staff
- [ ] Stock received confirmation (count and range)
- [ ] Daily sales and stock report per shop; settlement export
- [ ] Report lost or stolen stock, which immediately triggers a freeze

## Phase 4: Gate scanner app

- [ ] Offline-first PWA with camera scanning and a large result screen with sound and vibration
- [ ] Manual ID entry for damaged codes
- [ ] Peer-to-peer log exchange on local Wi-Fi
- [ ] Supervisor "check" mode (inspect without recording)
- [ ] Support for dedicated hardware scanners

## Phase 5: Admin dashboard and public verify page

- [ ] Events, tiers, batches, shops and keys
- [ ] Live entries by gate and time, remaining capacity
- [ ] Security alerts: duplicates, fakes and stolen-stock attempts by shop and range
- [ ] Public verify page: type an ID, see *valid*, *not sold yet*, *frozen* or *cancelled*

## Phase 6: Every event type

- [ ] **Assigned seating:** seat map, seat printed on the ticket and shown at the gate
- [ ] **Multi-day passes:** separate entry per day
- [ ] **Zones inside the venue:** backstage, lounges, pit
- [ ] **Named tickets:** holder name with optional ID check
- [ ] **Group tickets:** one code admits *n* people
- [ ] **Scratch-off QR panels** for maximum-security events
- [ ] Staff and crew accreditation passes
- [ ] Multi-language staff messages (Sinhala, Tamil, English, and more)

## Phase 7: Pilot

- [ ] Single event, small batch, full cycle from print to sale to entry
- [ ] Measure gate speed, refusal reasons and staff feedback
- [ ] Independent security review of `ticket-core`

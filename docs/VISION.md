# Vision: the best system for printed event tickets

## The goal

Become the most trusted way to sell and check **physical** tickets for any live event: concerts, festivals, sports, theatre, conferences and community events. That means:

- **Zero successful forgeries.** A fake is refused every time.
- **Zero value in stolen stock.** A stolen box of tickets cannot get anyone in.
- **Every duplicate entry is known.** A copied ticket enters at most once, and staff are told right away, even when the network was down.
- **Gates that never stop.** Entry continues with no internet at all.
- **Nothing for the buyer to install.** A paper ticket is enough.

## What the research says

### 1. Most ticket fraud is copying and reselling, not clever forgery

Fraud agencies and consumer groups describe the same pattern again and again: scammers copy the barcode from a real ticket (often from a photo posted online) and sell the copy to many people. Only the first person gets in. UK Action Fraud, McAfee, ESET (WeLiveSecurity) and the BBB all report this pattern.

**What we do:** each ticket admits once, and staff see when and where the original entered. Second-hand buyers can check a ticket's status before paying. The ticket itself warns: *"Do not post photos of this ticket."*

### 2. Rotating barcodes stop copies on phones, but cannot work on paper

Ticketmaster's SafeTix ties each ticket to a fan account and shows a barcode that refreshes every few seconds on the phone, so screenshots and printouts are refused. It works well, but it **requires a smartphone app**, and it is the reason platforms push people away from paper.

**What we do:** we keep paper and use other layers instead. The signature stops forgery, sale activation stops stolen stock, and one-time entry with sync stops reuse.

### 3. Railways solved signed paper tickets years ago

International rail ticketing (UIC IRS 90918-9 and the EU's TAP technical documents) classifies ticket security in three layers:

- **Security in Paper (SiP):** special stock, UV, microtext, holograms
- **Security in Data (SiD):** a barcode with a digital signature ("seal"), checked with a public key
- **Security in System (SiS):** status kept on a server

Their barcodes carry a header (format, issuer, version), the ticket data and an asymmetric signature, so nobody without the private key can make a valid one. Railways publish their public keys so any inspector's device can verify tickets offline.

**What we do:** all three layers. Our QR code follows the same header, data, signature design, using modern Ed25519 signatures. Scanners hold public keys and verify offline.

### 4. Offline gates are where duplicates sneak in

Ticketing vendors (Ticket Fairy, FooEvents, TryBooking and others) agree on the main risk: two offline gates can each admit the same ticket before they sync. Their advice is to sync before doors open, split attendees across gates, and keep devices in contact.

**What we do:** design for it instead of hoping it won't happen.
- Scanners download a **signed manifest** before doors open, and can receive updates from any source because the signature proves the update is genuine.
- Every scan goes into a **hash-chained log**.
- When scanners reconnect, to the server or **directly to each other on local Wi-Fi**, they merge logs. Every device ends with the same state and the **same list of conflicts**, naming the ticket, both gates and both times.
- Tier rules can lock a tier to specific gates, which removes the cross-gate risk for that tier.

### 5. Physical security still matters

Thermal and offset ticket printers offer UV ink, microtext, foil and thermochromic marks. These do not replace a signature, but they let staff spot an obvious fake in a queue before scanning, and they make photocopies look wrong.

**What we do:** the print template includes microtext and a foil area. Organizers choose a security level per event (see [GATE_OPERATIONS.md](GATE_OPERATIONS.md)).

## Design principles

1. **The QR code alone proves the ticket is genuine.** A signature, never a plain serial number.
2. **Activation, not just issuance.** Printing a ticket does not make it valid; selling it does.
3. **Private keys never leave the server.** Scanners can check but never create.
4. **Offline is the normal case, not the exception.**
5. **Every decision is explained to staff in plain words.** "Already used at North gate at 18:42" is better than "Error 409".
6. **Every action is logged and tamper-evident.**
7. **Small, auditable core.** All security rules live in `ticket-core`, with no third-party runtime dependencies, and are covered by tests.

## The one honest limit

If a genuine, **sold** ticket is photocopied, the first person to reach the gate gets in, and that might be the copy. No paper system can tell which piece of paper is the original. We reduce this risk by:

- refusing every later copy and alerting staff,
- telling buyers never to photograph their ticket,
- letting second-hand buyers check status before paying,
- optional **scratch-off panels** over the QR code for high-value events (an untouched panel means the code has never been seen),
- optional **named tickets** with ID checks for premium tiers.

## Sources

- Action Fraud: [Ticket fraudsters operating using social media](https://www.actionfraud.police.uk/news/ticket-fraudsters-operating-using-social-media)
- WeLiveSecurity (ESET): [5 common Ticketmaster scams](https://www.welivesecurity.com/en/scams/5-common-ticketmaster-scams-fraudsters-steal-show/)
- McAfee: [Protect yourself from concert and festival ticket scams](https://www.mcafee.com/blogs/internet-security/how-to-protect-yourself-from-concert-and-festival-ticket-scams/)
- Ticketmaster: [SafeTix](https://business.ticketmaster.com/safetix/)
- UIC: [Flexible Content Barcode (FCB)](https://css1.uic.org/passenger/passenger-services-group/article/fcb-flexible-content-barcode) and [IRS 90918-9 Digital Security Elements](https://shop.uic.org/en/14274-digital-security-elements-for-rail-passenger-ticketing-9793.html)
- UIC Ticketing Group: [SiP / SiD / SiS classification](https://uic.org/events/IMG/pdf/david_sarfatti-uic_ticketing_group.pdf)
- FooEvents: [Check-in for multi-gate events with unreliable connectivity](https://help.fooevents.com/docs/topics/use-cases/check-in-setup-for-multi-gate-events-with-unreliable-connectivity/)
- Ticket Fairy: [Offline ticket scanning for remote festivals](https://www.ticketfairy.com/blog/offline-ticket-scanning-pos-for-remote-festivals-keeping-gates-and-bars-running-without-internet)
- ThunderTix: [Thermal ticket stock security options](https://www.thundertix.com/white-papers/options-in-thermal-ticket-stock/)

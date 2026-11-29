# Gate operations runbook

A practical guide for event day.

## Choose a security level

| Level | For | Paper | Extra measures |
|---|---|---|---|
| **Standard** | Community events, small concerts | Normal card stock, microtext, printed foil area | Signed QR, sale activation |
| **High** | Large concerts, sold-out shows | Real foil or hologram sticker, UV ink | All gates online or syncing every few minutes |
| **Maximum** | Stadiums, festivals, high resale value | Hologram, UV ink, numbered security paper | Scratch-off panel over the QR, named tickets for premium tiers, ID check |

## The week before

- [ ] Freeze any stock that has not been handed to a shop.
- [ ] Ask every shop to confirm its stock count. Investigate any mismatch, then freeze missing ranges.
- [ ] Enrol each scanner. Give it a unique device ID (for example `north-01`) and install the control public key.
- [ ] Run a test scan with one sold and one unsold ticket on every device.

## Before doors open

- [ ] Every scanner downloads the latest manifest. Check that all show the **same version number**.
- [ ] Put scanners at the same gate on the same local Wi-Fi so they share logs even if the internet fails.
- [ ] If gates may go fully offline, **assign tiers to gates** (for example VIP only at the VIP gate). This removes the risk of a copy entering at another gate.
- [ ] Brief staff on what each screen means (table below).

## What staff see

| Screen | What to do |
|---|---|
| ✅ **Valid. Let them in.** | Admit. |
| ✅ **Valid re-entry.** | Admit. |
| ❌ **Already used** (shows gate and time) | Do not admit. Send the holder to the supervisor desk; they may have bought a copy. |
| ❌ **FAKE or altered ticket** | Do not admit. Keep the ticket if possible and call a supervisor. |
| ❌ **Never sold / blocked stock** | Do not admit. Likely stolen. Call a supervisor and keep the ticket. |
| ❌ **Wrong gate** | Point them to the correct entrance. |
| ❌ **Doors not open / entry closed** | Ask them to wait, or explain entry has closed. |
| ❌ **Not a ticket** | They scanned something else (a poster QR, a receipt). |

If a QR code is damaged, staff can type the printed ID. The check character catches typing mistakes. A supervisor then checks the ticket's status.

## During the event

- Watch the dashboard for **duplicate alerts**. Each alert names the ticket, both gates and both times. Send security to the second gate.
- If a shop reports lost stock, **freeze the range**. The next manifest update blocks it at every gate.
- If the network drops, keep scanning; nothing needs to change. When it returns, confirm every scanner has synced.

## After the event

- Collect all scanner logs and run `verifyLogChain()` on each one.
- Export the conflict list and the refusal summary to review fraud by shop and by range.
- Retire the event's ticket key.

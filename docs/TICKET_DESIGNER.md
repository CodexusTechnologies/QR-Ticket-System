# Ticket Designer

Design your own tickets visually: fonts, colours, images, logos, size and every detail. Then print them ready for a print shop, with a real signed QR code on every ticket.

## Open it

The designer is one HTML file that works offline. No install and no account.

- **Download** [`apps/designer/dist/ticket-designer.html`](../apps/designer/dist/ticket-designer.html) and double-click it, or
- build it yourself: `npm run build:designer`

Your work is saved automatically in the browser. Use **Save design** to keep a copy as a file.

## What you can customise

| Area | Options |
|---|---|
| **Size** | Standard 5.5 × 2 in, Large 8 × 3.25 in, DL, A6, Slim, Card, or any custom size (30–450 mm); bleed and safe zone; swap portrait or landscape |
| **Background** | Colour, two-colour gradient at any angle, your own image (fill, fit or stretch, with opacity), security pattern (guilloche, waves, lines, dots) |
| **Text** | Any wording plus live details such as `{{event.name}}`; 10 built-in fonts or **upload your own** (.ttf, .otf, .woff, .woff2); size, weight, italic, UPPERCASE, colour, alignment, letter spacing, line height, wrapping, rotation |
| **Images and logos** | PNG, JPEG, WebP or SVG; fit or crop; rounded corners; the designer warns if an image will print blurry |
| **Shapes** | Rectangles, circles and lines (solid or dashed tear-off lines), with fill, border and rounded corners |
| **Security features** | Microtext (blurs when photocopied), banknote-style guilloche patterns that can be **different on every ticket**, foil or hologram areas (gold, silver, holographic) |
| **QR code** | Size, colours, white border, error-correction level, rounded corners |
| **Event details** | Event, artist, subtitle, date, doors, show time, venue, address, organizer, website, tier, price, re-entry, section, row, seat, gate, terms, plus **any extra details you add** (`{{custom.dressCode}}`) |
| **Layers** | Reorder, hide, lock, duplicate, delete; drag to move, corner to resize, arrow keys to nudge; undo and redo |

## Templates

| Template | Best for |
|---|---|
| **Classic Gold** | Theatre, galas, seated events |
| **Neon Night** | Concerts and clubs |
| **Festival Sun** | Festivals and outdoor events |
| **Minimal Mono** | Conferences and clean, modern brands |
| **Blank** | Starting from scratch |

Every template works at any size. Choosing a new size rescales the layout and keeps the QR code square.

## Print check

The designer checks your design as you work, so problems are caught before printing:

- **Errors** (must fix): no QR code, QR smaller than 22 mm, low contrast, inverted (light-on-dark) QR, white border too thin, something covering the QR, QR outside the safe zone, images below 150 DPI.
- **Warnings** (should fix): QR under 25 mm, text outside the safe zone, text under 5 pt, text that may overflow, images under 250 DPI, missing ticket ID, bleed under 2 mm.

Click any message to jump to the item.

## Printing

**From the designer** (proofs): click **Print-ready file**, choose *several per sheet with crop marks* (A4, A3, SRA3, Letter, Tabloid) or *one ticket per page* for thermal ticket printers, then **Print / Save as PDF**. Proofs use sample QR codes.

**Real tickets** (signed QR codes):

```bash
npm run print -- --design my-event.ticket-design.json --count 500
npm run print -- --design my-event.ticket-design.json --count 500 --layout single   # thermal printers
```

This writes `out/tickets.html` (print-ready) and `out/tickets.csv` (every ticket ID and code, for your records). The first run creates a signing key in `keys/`. Keep that folder secret and backed up.

In the print dialog choose **Scale 100%**, **Margins: None** and turn on **Background graphics**.

## Tips for a professional result

- Extend backgrounds into the **bleed** (outside the red line). Keep text and the QR code inside the **blue** safe zone.
- Keep the QR code **black on white**, at least **25 mm**.
- Use logos at **300 DPI** or as SVG.
- **Upload brand fonts** so every printer uses exactly the same font.
- Add **microtext** and a **foil area** for high-value events, and tell your print shop which foil to use.

## Design file format

Designs are plain JSON (`"format": "qt-design/1"`). They are easy to keep in Git, share and reuse for every event. The schema is in [`packages/ticket-design/src/types.ts`](../packages/ticket-design/src/types.ts).

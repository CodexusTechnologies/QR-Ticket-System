import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bestOrientation,
  buildPrintDocument,
  contrastRatio,
  DesignError,
  fillPlaceholders,
  parseDesign,
  preflight,
  qrModules,
  renderTicketSvg,
  resizeDesign,
  SAMPLE_FIELDS,
  sheetGrid,
  TEMPLATES,
  templateById,
  type QrElement,
  type TicketDesign,
  type TicketFields,
} from '../src/index.ts';

const fields = (serial: number): TicketFields => ({
  ...SAMPLE_FIELDS,
  ticket: { ...SAMPLE_FIELDS.ticket, serial, id: `ID-${serial}` },
});
const qrOf = (d: TicketDesign) => d.elements.find((e) => e.type === 'qr') as QrElement;
const errors = (d: TicketDesign) => preflight(d).filter((i) => i.level === 'error');

test('every template renders and passes the print check with no errors', () => {
  for (const t of TEMPLATES) {
    const d = t.create();
    assert.deepEqual(errors(d), [], t.id);
    const svg = renderTicketSvg(d, SAMPLE_FIELDS);
    assert.ok(svg.startsWith('<svg'), t.id);
    assert.ok(svg.includes('01KB-B-000021-4'), `${t.id} prints the ticket ID`);
    assert.ok(!svg.includes('{{'), `${t.id} has no unfilled placeholders`);
  }
});

test('placeholders fill from ticket details; unknown ones become empty', () => {
  assert.equal(fillPlaceholders('{{event.name}} / {{tier.price}}', SAMPLE_FIELDS), 'Colombo Live 2027 / LKR 15,000');
  assert.equal(fillPlaceholders('Re-entry: {{tier.reentry}}', SAMPLE_FIELDS), 'Re-entry: Allowed');
  assert.equal(fillPlaceholders('Age {{custom.ageLimit}}', SAMPLE_FIELDS), 'Age 18+');
  assert.equal(fillPlaceholders('[{{nope.missing}}]', SAMPLE_FIELDS), '[]');
});

test('user content cannot inject markup or scripts into the SVG', () => {
  const d = templateById('minimal-mono');
  const evil: TicketFields = { ...SAMPLE_FIELDS, event: { ...SAMPLE_FIELDS.event, name: '<script>alert(1)</script>"&' } };
  d.elements.push({ id: 'img', type: 'image', x: 5, y: 5, width: 10, height: 10, fit: 'contain', src: 'javascript:alert(1)' });
  d.elements.push({ id: 'shape', type: 'rect', x: 0, y: 0, width: 1, height: 1, fill: 'red" onload="alert(1)' });
  const text = d.elements.find((e) => e.id === 'event-name')!;
  if (text.type === 'text') text.font.family = "x'); } * { background: url(evil) ";
  const svg = renderTicketSvg(d, evil);
  assert.ok(!svg.includes('<script'));
  assert.ok(svg.includes('&lt;script&gt;'));
  assert.ok(!svg.includes('javascript:'));
  assert.ok(!svg.includes('onload'));
  assert.ok(!svg.includes('url(evil)'.replace('(', '(\'')));
});

test('QR is drawn from the real token', () => {
  const d = templateById('classic-gold');
  const a = renderTicketSvg(d, { ...SAMPLE_FIELDS, ticket: { ...SAMPLE_FIELDS.ticket, token: 'QT1:AAAA' } });
  const b = renderTicketSvg(d, { ...SAMPLE_FIELDS, ticket: { ...SAMPLE_FIELDS.ticket, token: 'QT1:BBBB' } });
  assert.notEqual(a, b);
  const m = qrModules('QT1:' + 'A'.repeat(122), 'M');
  assert.equal(m.size, 41, '126-character token fits QR version 6');
});

test('per-ticket security pattern differs between tickets when enabled', () => {
  const d = templateById('neon-night');
  const one = renderTicketSvg(d, fields(1));
  const two = renderTicketSvg(d, fields(2));
  const pattern = (svg: string) => svg.match(/<g fill="none" stroke="#ff2bd6"[^>]*><path d="([^"]{40})/)?.[1];
  assert.ok(pattern(one));
  assert.notEqual(pattern(one), pattern(two));
});

test('print check catches QR codes that would fail at the gate', () => {
  const small = templateById('minimal-mono');
  Object.assign(qrOf(small), { width: 15, height: 15 });
  assert.match(errors(small)[0].message, /at least 25 mm/);

  const inverted = templateById('minimal-mono');
  Object.assign(qrOf(inverted), { color: '#ffffff', background: '#000000' });
  assert.ok(errors(inverted).some((i) => /inverted/.test(i.message)));

  const faint = templateById('minimal-mono');
  Object.assign(qrOf(faint), { color: '#999999', background: '#ffffff' });
  assert.ok(errors(faint).some((i) => /contrast/.test(i.message)));

  const covered = templateById('minimal-mono');
  covered.elements.push({ id: 'sticker', name: 'Sticker', type: 'ellipse', x: 110, y: 10, width: 10, height: 10, fill: '#ff0000' });
  assert.ok(errors(covered).some((i) => /covers the QR/.test(i.message)));

  const none = templateById('minimal-mono');
  none.elements = none.elements.filter((e) => e.type !== 'qr');
  assert.ok(errors(none).some((i) => /no QR code/.test(i.message)));

  const edge = templateById('minimal-mono');
  Object.assign(qrOf(edge), { x: 120 });
  assert.ok(errors(edge).some((i) => /safe zone/.test(i.message)));
});

test('print check warns about blurry images and tiny text', () => {
  const d = templateById('minimal-mono');
  d.elements.push({ id: 'logo', name: 'Logo', type: 'image', x: 10, y: 10, width: 40, height: 20, fit: 'contain', src: 'data:image/png;base64,AAAA', pixelWidth: 120, pixelHeight: 60 });
  const issues = preflight(d);
  assert.ok(issues.some((i) => i.elementId === 'logo' && i.level === 'error' && /DPI/.test(i.message)));
  const tiny = templateById('minimal-mono');
  const terms = tiny.elements.find((e) => e.id === 'terms')!;
  if (terms.type === 'text') terms.font.size = 4;
  assert.ok(preflight(tiny).some((i) => i.elementId === 'terms' && /pt/.test(i.message)));
});

test('contrast ratio matches WCAG values', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff')), 21);
  assert.equal(contrastRatio('#777', '#777'), 1);
});

test('resizing keeps the layout and keeps the QR square and scannable', () => {
  const d = templateById('classic-gold');
  const big = resizeDesign(d, 203.2, 82.55, 'large');
  const qr = qrOf(big);
  assert.equal(qr.width, qr.height);
  assert.ok(qr.width > qrOf(d).width);
  assert.equal(big.size.width, 203.2);
  assert.deepEqual(errors(big), []);
  assert.equal(d.size.width, 139.7, 'original design unchanged');
});

test('loading a design file validates it', () => {
  const good = JSON.stringify(templateById('festival-sun'));
  assert.equal(parseDesign(good).name, 'Festival Sun');
  assert.throws(() => parseDesign('not json'), DesignError);
  assert.throws(() => parseDesign('{"format":"other"}'), /Not a ticket design/);
  const bad = JSON.parse(good);
  bad.elements[0].x = 'left';
  assert.throws(() => parseDesign(bad), /must be a number/);
  const dup = JSON.parse(good);
  dup.elements[1].id = dup.elements[0].id;
  assert.throws(() => parseDesign(dup), /share the id/);
});

test('print sheets fit tickets on paper with crop marks', () => {
  const d = templateById('minimal-mono');
  const g = sheetGrid(d, { mode: 'sheet', paper: 'A4' });
  assert.equal(g.cols, 1);
  assert.equal(g.rows, 4);
  assert.equal(bestOrientation(d, 'A4'), false);
  const tickets = Array.from({ length: 9 }, (_, i) => fields(i + 1));
  const doc = buildPrintDocument(d, tickets, { mode: 'sheet', paper: 'A4' });
  assert.equal(doc.pages, 3);
  assert.equal(doc.perPage, 4);
  assert.ok(doc.html.includes('@page{size:210mm 297mm'));
  assert.equal((doc.html.match(/class="cell"/g) ?? []).length, 9);

  const single = buildPrintDocument(d, tickets.slice(0, 2), { mode: 'single' });
  assert.equal(single.pages, 2);
  assert.ok(single.html.includes('@page{size:139.7mm 50.8mm'));
  assert.throws(() => sheetGrid(resizeDesign(d, 400, 300), { mode: 'sheet', paper: 'A4' }), /larger than the paper/);
});

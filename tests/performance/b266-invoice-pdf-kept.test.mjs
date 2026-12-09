// B266 and B267 (cycle 26; NEXT.md 9 Dec 11:22, answers 5 and the accepted B266): every sent invoice's PDF is kept when
// it's sent, and Download gives that kept file, as Stripe does; a one-off's copy carries its "What is it for?" words;
// a settled invoice reads "Amount paid … Paid …", a part refund adds "Refunded … · …", a part payment "Paid … · Still to
// pay …". The server's own keeper (api/_invoicePdf.js) runs here against a stand-in database and file store, so the
// storing, the giving back and the making again are its own code. Nothing hosted, nothing sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { amountPanel, invoicePdf, docDay } from '../../src/lib/pdf/docs/invoice.js';
import { invoicePdfStamp, invoicePdfPath, paidDayOf } from '../../src/lib/billing/invoicePdfFile.js';
import { keptInvoicePdf, invoicePdfInput } from '../../api/_invoicePdf.js';
import { askedFor } from '../../api/_routes/coach-billing.js';

const ROOT = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

test('B267: a settled invoice reads Amount paid and the day it was paid, never Amount due', () => {
  const p = amountPanel({ due: 145666, currency: 'GBP', dueOn: '2026-11-29', settled: { status: 'paid', paidMinor: 145666, paidOn: '2026-11-23', refunds: [] } });
  assert.equal(p.label, 'Amount paid');
  assert.equal(p.value, '£1,456.66');
  assert.deepEqual(p.note, ['Paid Mon 23 Nov 2026']);
  assert.equal(p.grand, 'Total (GBP)');
  assert.ok(!p.note.join(' ').includes('Due'));
});

test('B267: a part refund adds its own line, with its day', () => {
  const p = amountPanel({ due: 145666, settled: { status: 'paid', paidMinor: 145666, paidOn: '2026-11-23', refunds: [{ amountMinor: 40000, on: '2026-12-01' }] } });
  assert.deepEqual(p.note, ['Paid Mon 23 Nov 2026', 'Refunded £400.00 · Tue 1 Dec 2026']);
});

test('B267: a part payment reads Paid and Still to pay, with what is still owed as the figure', () => {
  const p = amountPanel({ due: 145666, dueOn: '2026-11-29', settled: { status: 'sent', paidMinor: 60000, paidOn: null, refunds: [] } });
  assert.equal(p.label, 'Amount due');
  assert.equal(p.value, '£856.66');
  assert.deepEqual(p.note, ['Paid £600.00 · Still to pay £856.66', 'Due 29 November 2026']);
});

test('B267: an invoice nobody has settled reads as before', () => {
  const p = amountPanel({ due: 85000, dueOn: '2026-12-09', po: 'PO-7781', settled: { status: 'sent', paidMinor: 0 } });
  assert.equal(p.label, 'Amount due');
  assert.deepEqual(p.note, ['Due 9 December 2026 · Quote PO-7781']);
  assert.equal(p.grand, 'Total due (GBP)');
});

test('B267: the document carries the panel, in a currency of its own', () => {
  const spec = invoicePdf({ number: 'CLARITY-0031', issuedOn: '2026-11-15', dueOn: '2026-11-29', orgName: 'Daniel Okafor', currency: 'EUR',
    lines: [{ description: 'Coaching', amount: 120000 }], settled: { status: 'paid', paidMinor: 120000, paidOn: '2026-11-23' } });
  const due = spec.sections.find((s) => s.blocks.some((b) => b.type === 'due'));
  assert.equal(due.title, 'Amount paid');
  assert.equal(due.blocks[0].value, '€1,200.00');
  const totals = spec.sections.flatMap((s) => s.blocks).find((b) => b.type === 'totals');
  assert.equal(totals.grand[0], 'Total (EUR)');
  assert.equal(docDay('2027-01-06'), 'Wed 6 Jan 2027');
});

test('B266: the stamp moves only when what the PDF says about money moves', () => {
  const sent = { status: 'sent', paid_minor: 0, lowered_minor: 0 };
  assert.equal(invoicePdfStamp(sent), invoicePdfStamp({ ...sent, hosted_url: 'x' }));
  assert.notEqual(invoicePdfStamp(sent), invoicePdfStamp({ ...sent, status: 'paid', paid_minor: 100 }));
  assert.notEqual(invoicePdfStamp({ ...sent, status: 'paid', paid_minor: 100 }), invoicePdfStamp({ ...sent, status: 'paid', paid_minor: 100 }, 40));
  assert.equal(invoicePdfPath('u1', 'i1', 'sent-p0-l0-r0'), 'u1/invoices/i1/sent-p0-l0-r0.pdf');
  // A payment late in the evening in Chicago is that day there, not the next day in London.
  assert.equal(paidDayOf({ paid_at: '2026-11-24 03:30:00' }, 'America/Chicago'), '2026-11-23');
  assert.equal(paidDayOf({ paid_at: null }), null);
});

/** A stand-in for the server's database and file store: just what keptInvoicePdf reads and writes. */
function fakeServer(inv, { notes = [], refuseUpload = false } = {}) {
  const files = new Map();
  const log = [];
  const rows = { invoices: [inv], client_profiles: [{ id: 'p1', name: 'Nina Price', email: 'nina@example.invalid', time_zone: 'Europe/Lisbon' }],
    coaches: [{ id: 'c1', user_id: 'u-c1', full_name: 'Rowan Hale' }], credit_notes: notes };
  const query = (table) => {
    const where = [];
    const q = {
      select: () => q, eq: (k, v) => { where.push([k, v]); return q; }, order: () => q,
      maybeSingle: async () => ({ data: rows[table].find((r) => where.every(([k, v]) => r[k] === v)) || null }),
      then: (ok, bad) => Promise.resolve({ data: rows[table].filter((r) => where.every(([k, v]) => r[k] === v)) }).then(ok, bad),
      update: (patch) => ({ eq: async (k, v) => { log.push(['update', table, patch]); rows[table].filter((r) => r[k] === v).forEach((r) => Object.assign(r, patch)); return { error: null }; } }),
    };
    return q;
  };
  return {
    files, log, rows,
    from: query,
    storage: { from: (bucket) => ({
      upload: async (path, bytes) => { log.push(['upload', bucket, path]); if (refuseUpload) return { error: { message: 'no' } }; files.set(path, Buffer.from(bytes)); return { data: { path } }; },
      download: async (path) => { log.push(['download', bucket, path]); const b = files.get(path); return b ? { data: new Blob([b]) } : { data: null, error: { message: 'Object not found' } }; },
      remove: async (paths) => { log.push(['remove', bucket, paths]); paths.forEach((p) => files.delete(p)); return { data: [] }; },
    }) },
  };
}

const pdfText = (bytes) => Buffer.from(bytes).toString('latin1');

test('B266: kept at the first ask, given back from the store after, made again once it is settled', async () => {
  const inv = { id: 'i1', coach_id: 'c1', profile_id: 'p1', kind: 'one_off', status: 'sent', stripe_number: 'CLARITY-16331', issued_on: '2026-12-09', due_on: '2026-12-09',
    terms_days: 0, currency: 'GBP', total_minor: 170000, paid_minor: 0, lowered_minor: 0, settles_to: 'client', payer_email: 'nina@example.invalid',
    lines: [{ description: 'Workshop day', quantity: 2, unit_amount: 85000, amount: 170000, what_for: 'Board offsite prep, Lisbon' }] };
  const server = fakeServer(inv);
  // What it says: the one-off's own words under the title (the emailed copy's), its lines, the coach under From.
  const { input } = await invoicePdfInput(server, inv);
  const spec = invoicePdf(input);
  assert.deepEqual(spec.details, ['Board offsite prep, Lisbon']);
  assert.equal(input.coachName, 'Rowan Hale');
  assert.deepEqual(input.lines[0], { description: 'Workshop day', quantity: 2, unitMinor: 85000, amount: 170000 });
  const first = await keptInvoicePdf(server, inv);
  assert.equal(first.made, true);
  assert.match(first.fileName, /^Invoice CLARITY-16331, Nina Price/);
  assert.equal(server.rows.invoices[0].pdf_path, 'u-c1/invoices/i1/sent-p0-l0-r0-v2.pdf');
  assert.ok(server.files.has('u-c1/invoices/i1/sent-p0-l0-r0-v2.pdf'));
  // The same file again, from the store, not made again.
  const again = await keptInvoicePdf(server, server.rows.invoices[0]);
  assert.equal(again.made, false);
  assert.deepEqual(Buffer.from(again.bytes), Buffer.from(first.bytes));
  // Settled: made again, kept, and the older file removed (one file per invoice, so 082's clean-up takes it).
  Object.assign(server.rows.invoices[0], { status: 'paid', paid_minor: 170000, paid_at: '2026-12-10 12:00:00' });
  const paid = await keptInvoicePdf(server, server.rows.invoices[0]);
  assert.equal(paid.made, true);
  assert.equal(server.rows.invoices[0].pdf_path, 'u-c1/invoices/i1/paid-p170000-l0-r0-v2.pdf');
  assert.ok(!server.files.has('u-c1/invoices/i1/sent-p0-l0-r0-v2.pdf'));
  assert.ok(server.log.some(([what, , paths]) => what === 'remove' && paths[0] === 'u-c1/invoices/i1/sent-p0-l0-r0-v2.pdf'));
  assert.ok(pdfText(paid.bytes).startsWith('%PDF'));
});

test('B266: a store that refuses never stops the PDF, and a draft has none', async () => {
  const inv = { id: 'i2', coach_id: 'c1', profile_id: 'p1', kind: 'one_off', status: 'sent', stripe_number: 'CLARITY-16332', issued_on: '2026-12-09', due_on: '2026-12-23',
    terms_days: 14, currency: 'GBP', total_minor: 5000, paid_minor: 0, lines: [{ description: 'Call', quantity: 1, unit_amount: 5000, amount: 5000 }] };
  const server = fakeServer(inv, { refuseUpload: true });
  const made = await keptInvoicePdf(server, inv);
  assert.equal(made.made, true);
  assert.equal(server.rows.invoices[0].pdf_path, undefined);
  await assert.rejects(keptInvoicePdf(server, { ...inv, stripe_number: null, number: null, status: 'draft' }), /isn’t sent yet/);
});

test('B266: the one-off\'s words reach every copy: the server keeper sets `about`, the page asks the server', () => {
  const keeper = read('api/_invoicePdf.js');
  assert.match(keeper, /about: inv\.kind === 'one_off' \? invoiceWhatFor\(inv\) : ''/);
  const page = read('src/pages/coach/orgBilling/InvoiceSent.jsx');
  assert.ok(!/invoicePdf\(\{/.test(page), 'the invoice page never makes its own copy');
  assert.match(page, /downloadKeptInvoice/);
  const panel = read('src/pages/coach/financeParts.jsx');
  assert.match(panel, /Download the PDF/);
  assert.match(panel, /Open the invoice/);
  // The send keeps it before the email, and the email carries that file.
  const billing = read('api/_routes/coach-billing.js');
  assert.match(billing, /const pdf = await keptInvoicePdf\(server, asSent\)/);
  assert.match(billing, /this\._invoiceEmail\(asSent, pdf\)/);
  // The client's own Download (My Account › Invoices) is the same kept file.
  assert.match(read('api/_routes/agreement-settle.js'), /keptInvoicePdf\(server, i\)/);
  assert.deepEqual(askedFor({ kind: 'invoice_pdf', invoiceId: '0b1e3c55-0d7c-4b55-9e1a-3c3b1f6e2a10' }), { kind: 'invoice_pdf', id: '0b1e3c55-0d7c-4b55-9e1a-3c3b1f6e2a10' });
});

test('B267 (b), cycle 28 lead: an organisation\'s hours invoice put back to owed never hands out its paid copy', async () => {
  const inv = { id: 'i3', coach_id: 'c1', profile_id: 'p1', kind: 'org_hours', status: 'sent', stripe_number: 'PRACTICE-0098', issued_on: '2026-11-14', due_on: '2026-12-14',
    terms_days: 30, currency: 'GBP', total_minor: 90000, paid_minor: 0, lowered_minor: 0, lines: [{ description: 'Coaching hours', quantity: 6, unit_amount: 15000, amount: 90000 }],
    pdf_path: 'u-c1/invoices/i3/paid-p90000-l0-r0-v2.pdf' };
  const server = fakeServer(inv);
  server.files.set('u-c1/invoices/i3/paid-p90000-l0-r0-v2.pdf', Buffer.from('%PDF paid copy'));
  const out = await keptInvoicePdf(server, server.rows.invoices[0]);
  assert.equal(out.made, true, 'made again for its owed state, not the stored paid copy');
  assert.notEqual(Buffer.from(out.bytes).toString('latin1'), '%PDF paid copy');
  assert.equal(server.rows.invoices[0].pdf_path, 'u-c1/invoices/i3/sent-p0-l0-r0-v2.pdf');
});

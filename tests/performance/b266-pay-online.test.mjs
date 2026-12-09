// B266/B267, the two bugs of NEXT.md 9 Dec 17:22 answer 7. (a) An invoice still owed says how to pay, as Stripe's
// invoice PDF does: a "Pay online" link to its own Stripe page and the accepted ways to pay; the paid copy drops them. One
// shared file (invoicePdf), switched by state. (b) An organisation's hours invoice is the same file with the same paid
// wording: settled, it is made again from the facts it was sent with, its timesheet and evidence pages kept. The server's
// own keeper runs against a stand-in store; nothing hosted, nothing sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { invoicePdf, PAY_WAYS, stillToPay } from '../../src/lib/pdf/docs/invoice.js';
import { asSentStamp, invoicePdfStamp, orgFactsPath } from '../../src/lib/billing/invoicePdfFile.js';
import { keptInvoicePdf } from '../../api/_invoicePdf.js';

const URL_ = 'https://invoice.stripe.com/i/acct_test/test_invoice_123';
const base = { number: 'CLARITY-0201', issuedOn: '2026-12-09', dueOn: '2026-12-23', termsDays: 14, orgName: 'Sam Carter', currency: 'GBP',
  lines: [{ description: 'Coaching session', amount: 25000 }] };
const dueBlock = (spec) => spec.sections.flatMap((s) => s.blocks).find((b) => b.type === 'due');
const texts = (spec) => spec.sections.flatMap((s) => s.blocks).filter((b) => b.type === 'text').map((b) => b.text);
const pairs = (spec) => spec.sections.flatMap((s) => s.blocks).filter((b) => b.type === 'pairs');
const bank = { accountName: 'The Clarity Project LTD', sortCode: '04-00-04', accountNumber: '12345678' };

test('(a) an invoice still owed carries Pay online and the accepted ways', () => {
  const spec = invoicePdf({ ...base, payUrl: URL_, settled: { status: 'sent', paidMinor: 0 } });
  assert.deepEqual(dueBlock(spec).pay, { words: 'Pay online', url: URL_ });
  assert.ok(texts(spec).includes(PAY_WAYS));
  // NEXT.md 9 Dec 20:22, answer 8: Tim's words.
  assert.equal(PAY_WAYS, 'Pay online by card or bank transfer.');
  // A part payment still owes: the link stays.
  assert.ok(dueBlock(invoicePdf({ ...base, payUrl: URL_, settled: { status: 'sent', paidMinor: 10000 } })).pay);
});

test('(a) the paid copy drops Pay online, the ways and the bank; void and a draft never have them', () => {
  const paid = invoicePdf({ ...base, payUrl: URL_, bank, settled: { status: 'paid', paidMinor: 25000, paidOn: '2026-12-10' } });
  assert.equal(dueBlock(paid).pay, null);
  assert.ok(!texts(paid).includes(PAY_WAYS));
  assert.equal(pairs(paid).length, 0, 'no Payment details on a settled invoice');
  assert.equal(dueBlock(paid).label, 'Amount paid');
  assert.equal(stillToPay({ settled: { status: 'void' }, due: 25000, payUrl: URL_ }), false);
  assert.equal(stillToPay({ settled: { status: 'draft' }, due: 25000, payUrl: URL_ }), false);
  assert.equal(stillToPay({ settled: { status: 'sent' }, due: 25000, payUrl: null }), false, 'no page to pay on, no link');
  assert.equal(stillToPay({ settled: { status: 'sent', paidMinor: 25000 }, due: 25000, payUrl: URL_ }), false);
  // Owed with a bank: the bank stays, the ways come first.
  const owed = invoicePdf({ ...base, payUrl: URL_, bank, settled: { status: 'sent' } });
  assert.equal(pairs(owed).length, 1);
});

function fakeServer(inv, files = new Map()) {
  const log = [];
  const rows = { invoices: [inv], client_profiles: [], coaches: [{ id: 'c1', user_id: 'u-c1', full_name: 'Rowan Hale' }], credit_notes: [], invoice_evidence: [] };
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
  return { files, log, rows, from: query,
    storage: { from: () => ({
      upload: async (path, bytes) => { files.set(path, Buffer.from(bytes)); log.push(['upload', path]); return { data: { path } }; },
      download: async (path) => { const b = files.get(path); return b ? { data: new Blob([b]) } : { data: null }; },
      remove: async (paths) => { log.push(['remove', paths]); paths.forEach((p) => files.delete(p)); return { data: [] }; },
    }) } };
}

test('(b) an organisation\'s hours invoice: the kept file while sent, the same invoice PDF made again once settled', async () => {
  const facts = { ...base, number: 'CLARITY-0202', orgName: 'Harbour Rowing', legalName: 'Harbour Rowing Club Ltd', email: 'finance-harbour-rowing@example.com',
    lines: [{ description: 'Coaching, 3 hours at £150.00', minutes: 180, rateMinor: 15000, amount: 45000 }], payUrl: URL_,
    timesheet: [{ day: '2026-12-01', what: 'Coaching session with Elena Vasquez', who: 'Elena Vasquez', minutes: 180 }] };
  const inv = { id: 'o1', coach_id: 'c1', organisation_id: 'org1', kind: 'org_hours', status: 'sent', stripe_number: 'CLARITY-0202', issued_on: '2026-12-09', due_on: '2026-12-23',
    currency: 'GBP', total_minor: 45000, paid_minor: 0, lowered_minor: 0, settles_to: 'organisation', payer_name: 'Harbour Rowing Club Ltd', hosted_url: URL_,
    pdf_path: 'u-c1/finances/invoices/o1.pdf', lines: facts.lines };
  const files = new Map([['u-c1/finances/invoices/o1.pdf', Buffer.from('%PDF-as-sent')], [orgFactsPath('u-c1', 'o1'), Buffer.from(JSON.stringify(facts))]]);
  const server = fakeServer(inv, files);
  assert.ok(asSentStamp(invoicePdfStamp(inv)));
  const sent = await keptInvoicePdf(server, inv);
  assert.equal(sent.made, false);
  assert.equal(Buffer.from(sent.bytes).toString(), '%PDF-as-sent');
  // Settled: made again (not the as-sent file), kept at the shared path, the send's copy removed.
  Object.assign(server.rows.invoices[0], { status: 'paid', paid_minor: 45000, paid_at: '2026-12-12 10:00:00' });
  const paid = await keptInvoicePdf(server, server.rows.invoices[0]);
  assert.equal(paid.made, true);
  assert.ok(Buffer.from(paid.bytes).toString('latin1').startsWith('%PDF-1'));
  assert.equal(server.rows.invoices[0].pdf_path, 'u-c1/invoices/o1/paid-p45000-l0-r0-v2.pdf');
  assert.ok(!files.has('u-c1/finances/invoices/o1.pdf'));
  // Two pages: the invoice and its timesheet, so the facts as sent were used.
  const pagesOf = (b) => (Buffer.from(b).toString('latin1').match(/\/Type \/Page\b/g) || []).length;
  assert.equal(pagesOf(paid.bytes), 2);
  assert.match(paid.fileName, /^Invoice CLARITY-0202, Harbour Rowing/);
});

test('(b) the org send keeps its facts and passes its page to pay on; the keeper uses invoiceFile for both', () => {
  const route = readFileSync(new URL('../../api/_routes/coach-billing.js', import.meta.url), 'utf8');
  assert.match(route, /payUrl: fin\?\.hosted_invoice_url \|\| null,\s*keepFacts: coach\.user_id \? orgFactsPath\(coach\.user_id, row\.id\) : null/);
  const keeper = readFileSync(new URL('../../api/_invoicePdf.js', import.meta.url), 'utf8');
  assert.match(keeper, /payUrl: inv\.hosted_url \|\| null/);
  assert.match(keeper, /invoiceFile\(\{ \.\.\.org\.facts, \.\.\.orgState\(input\)/);
});

test('(a) the drawn PDF has a working Pay online link while owed, and none once paid', async () => {
  const { pdfFrom } = await import('../../api/_agreementPdf.js');
  const owed = await pdfFrom(invoicePdf({ ...base, payUrl: URL_, settled: { status: 'sent' } }), 'Europe/London');
  const paid = await pdfFrom(invoicePdf({ ...base, payUrl: URL_, settled: { status: 'paid', paidMinor: 25000, paidOn: '2026-12-10' } }), 'Europe/London');
  const raw = (b) => Buffer.from(b).toString('latin1');
  assert.ok(raw(owed.bytes).includes(URL_), 'the link is in the owed copy');
  assert.ok(!raw(paid.bytes).includes(URL_), 'and not in the paid copy');
});

test('(b) an organisation\'s hours invoice with no kept facts and no send PDF is made like any other, Paid once settled', async () => {
  const inv = { id: 'o2', coach_id: 'c1', organisation_id: 'org1', kind: 'org_hours', status: 'sent', stripe_number: 'CLARITY-0203', issued_on: '2026-12-09', due_on: '2026-12-23',
    currency: 'GBP', total_minor: 30000, paid_minor: 0, lowered_minor: 0, settles_to: 'organisation', payer_name: 'Tessaline Partners', hosted_url: URL_,
    lines: [{ description: 'Coaching, 2 hours', amount: 30000 }] };
  const server = fakeServer(inv);
  const first = await keptInvoicePdf(server, inv);
  assert.equal(first.made, true);
  assert.equal(server.rows.invoices[0].pdf_path, 'u-c1/invoices/o2/sent-p0-l0-r0-v2.pdf');
  Object.assign(server.rows.invoices[0], { status: 'paid', paid_minor: 30000, paid_at: '2026-12-12 10:00:00' });
  const paid = await keptInvoicePdf(server, server.rows.invoices[0]);
  assert.equal(paid.made, true, 'made again once settled, never the owed copy');
  assert.equal(server.rows.invoices[0].pdf_path, 'u-c1/invoices/o2/paid-p30000-l0-r0-v2.pdf');
  assert.ok(!Buffer.from(paid.bytes).toString('latin1').includes(URL_), 'no Pay online on the settled copy');
});

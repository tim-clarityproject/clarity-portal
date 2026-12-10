// Cycle 36, helper "inv" (NEXT.md 10 Dec 17:22 answers 5 and 6; BUILD-LIST B360, B489, B493):
//   B360  an organisation's invoice with no billing email asks who it goes to on the invoice itself (Stripe Invoicing):
//         the Sent to row opens a picker of their contacts with an email, "Add an email" at its foot; what's picked is
//         kept on their billing details, "Saved to their billing details."; the refusal is "Choose who this goes to."
//   B489  the guest link's resend is "Send it again", the one label (S35-9); the organisation invoice preview says
//         "It goes from Alex Morgan, and replies come to you." (B344).
//   B493  a draft row says "for" once: "Instalment 2 of 3 for workshop on …, £1,500, to send Sat 9 Jan 2027"; the
//         Update all prices panel has one help line, never two in a row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHOOSE_SENT_TO, SENT_TO_SAVED, previewSayWords, sentToChoices } from '../../src/lib/agreements/orgInvoice.js';
import { profileForm, profileRow } from '../../src/lib/agreements/duringAgreement.js';
import { GUEST_WORDS } from '../../src/lib/coach/guestLinkWords.js';
import { draftWords } from '../../src/lib/coach/engagementInvoice.js';
import { ROUNDING_RULE, SWEEP_NOTE, updateAllPrices } from '../../src/lib/finance/pricing.js';
import { HELP_KEYS } from '../../src/lib/hiddenHelp.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const ORG = { id: 'o1', name: 'Harbour Rowing', billing_email: null, billing_contact: null };
const CONTACTS = [
  { id: 'c1', organisation_id: 'o1', name: 'Bryony Kestrel', email: 'bryony@harbour-rowing.example', job_title: 'Head coach', roles: ['sponsor'] },
  { id: 'c2', organisation_id: 'o1', name: 'Tobias Wren', email: 'accounts@harbour-rowing.example', job_title: 'Finance manager', roles: [] },
  { id: 'c3', organisation_id: 'o1', name: 'Ines Morrow', email: null, roles: ['invoices'] },
  { id: 'c4', organisation_id: 'o2', name: 'Someone Else', email: 'else@other.example', roles: ['invoices'] },
  { id: 'c5', organisation_id: 'o1', name: 'Tobias again', email: 'ACCOUNTS@harbour-rowing.example', roles: [] },
];

test('B360: the picker lists their contacts with an email, the finance one first, each address once, no one else’s', () => {
  const c = sentToChoices({ organisation: ORG, contacts: CONTACTS });
  assert.deepEqual(c.map((x) => x.email), ['accounts@harbour-rowing.example', 'bryony@harbour-rowing.example']);
  assert.equal(c[0].name, 'Tobias Wren');
  assert.equal(c[0].sub, 'Finance manager');
});

test('B360: the organisation’s own billing email (098) comes first, named by its contact when there is one', () => {
  const c = sentToChoices({ organisation: { ...ORG, billing_email: 'ledger@harbour-rowing.example', billing_contact: 'Pat Ledger' }, contacts: CONTACTS });
  assert.equal(c[0].email, 'ledger@harbour-rowing.example');
  assert.equal(c[0].name, 'Pat Ledger');
  assert.equal(c[0].sub, 'Billing email');
  const bare = sentToChoices({ organisation: { ...ORG, billing_email: 'ledger@harbour-rowing.example' }, contacts: [] });
  assert.equal(bare[0].name, 'ledger@harbour-rowing.example');
});

test('B360: no contact with an email gives an empty list (the panel then opens on "What’s their email?")', () => {
  assert.deepEqual(sentToChoices({ organisation: ORG, contacts: [CONTACTS[2]] }), []);
});

test('B360: what’s picked is kept on their billing details, a new profile starting from the organisation’s record', () => {
  const made = profileRow({ ...profileForm(null, { ...ORG, address: '1 Quay Lane\nCardiff' }), email: 'accounts@harbour-rowing.example' }, { coachId: 'k1', organisationId: 'o1' });
  assert.equal(made.row.invoices_email, 'accounts@harbour-rowing.example');
  assert.equal(made.row.billing_address, '1 Quay Lane\nCardiff');
  assert.equal(made.row.terms_days, 30);
  const before = { id: 'b1', coach_id: 'k1', organisation_id: 'o1', legal_name: 'Harbour Rowing Club Ltd', hourly_rate_minor: 30000, needs_po: true, terms_days: 14, invoices_email: null };
  const kept = profileRow({ ...profileForm(before, ORG), email: 'bryony@harbour-rowing.example' }, { coachId: 'k1', organisationId: 'o1', before });
  assert.equal(kept.row.invoices_email, 'bryony@harbour-rowing.example');
  assert.equal(kept.row.legal_name, 'Harbour Rowing Club Ltd');
  assert.equal(kept.row.hourly_rate_minor, 30000);
  assert.equal(kept.row.needs_po, true);
  assert.equal(kept.row.terms_days, 14);
  assert.equal(kept.row.id, 'b1');
});

test('B360: the words, and the page uses them (no refusal with no way on)', () => {
  assert.equal(CHOOSE_SENT_TO, 'Choose who this goes to.');
  assert.equal(SENT_TO_SAVED, 'Saved to their billing details.');
  const page = read('src/pages/coach/orgBilling/NewInvoice.jsx');
  assert.doesNotMatch(page, /Add where their invoices go first/);
  assert.doesNotMatch(page, /Add their billing details first, so the invoice knows where to go/);
  assert.ok(page.includes('onClick={() => setSentToOpen(true)} aria-haspopup="dialog" data-row="sent-to"'), 'the Sent to row opens the picker');
  assert.match(page, /'Add their billing details'/, 'the Addressed to row keeps "Add their billing details"');
  const panel = read('src/pages/coach/orgBilling/SentToPanel.jsx');
  assert.match(panel, /'Add an email'/);
  assert.match(panel, /'Who does this go to\?'/);
});

test('B489 (S35-9): the guest link’s resend is "Send it again", whoever it is for', () => {
  assert.equal(GUEST_WORDS.emailAgain('Zoë'), 'Send it again');
  assert.equal(GUEST_WORDS.emailAgain(''), 'Send it again');
  assert.equal(GUEST_WORDS.emailIt('Zoë'), 'Email it to Zoë');
  for (const f of ['src/lib/coach/guestLinkWords.js', 'src/pages/coach/SendTool.jsx']) assert.doesNotMatch(read(f), /Email it to \$\{[^}]+\} again/);
});

test('B489 (B344): the organisation invoice preview says who it goes from and where replies come', () => {
  assert.equal(previewSayWords({ pages: 1, coachName: 'Alex Morgan' }), 'One file, the invoice. It goes from Alex Morgan, and replies come to you.');
  assert.equal(previewSayWords({ pages: 3, coachName: 'Alex Morgan' }), 'One file: the invoice, then the pages that go with it. It goes from Alex Morgan, and replies come to you.');
  assert.doesNotMatch(previewSayWords({ pages: 1 }), /your own email/);
  assert.doesNotMatch(read('src/pages/coach/orgBilling/InvoicePreview.jsx'), /your own email/);
});

test('B493: a draft for a day still to come says "for" once', () => {
  const inst = { part: 'instalment:2', whatFor: 'instalment 2 of 3 for your workshop on Wed 10 Mar 2027', totalMinor: 150000, currency: 'GBP', sessionIds: [], lines: [], later: true, day: '2027-01-09' };
  const line = draftWords(inst, 'Ulric Underhill', { today: '2026-12-09' }).line;
  assert.equal(line, 'Instalment 2 of 3 for workshop on Wed 10 Mar 2027, £1,500, to send Sat 9 Jan 2027');
  assert.equal((line.match(/\bfor\b/g) || []).length, 1);
  const rest = { part: 'rest', whatFor: 'the rest for your 10 coaching sessions', totalMinor: 105000, currency: 'GBP', sessionIds: [], lines: [], later: true, day: '2027-01-12' };
  assert.equal((draftWords(rest, 'Ines Varga', { today: '2026-12-09' }).line.match(/\bfor\b/g) || []).length, 1);
  // A draft for today has no day at all.
  assert.equal(draftWords({ ...inst, later: false }, 'Ulric Underhill').line, 'Instalment 2 of 3 for workshop on Wed 10 Mar 2027, £1,500');
});

test('B493: Update all prices has one help line, never two in a row', () => {
  const plan = updateAllPrices({ packages: [{ name: 'Six sessions', hours: 6, organisations_minor: 300000, personally_minor: 180000 }], percent: 3 });
  assert.ok(plan.footnote);
  const src = read('src/pages/coach/FinancesMore.jsx');
  const sweep = src.slice(src.indexOf('function SweepPanel'), src.indexOf('function PackagePanel'));
  assert.equal((sweep.match(/className="cc-note"/g) || []).length, 1);
  assert.doesNotMatch(sweep, /plan\.footnote/, 'the two-sentence footnote is no longer the line');
  // One short sentence (fits one line of the 460px panel), the rounding rule behind its ⓘ.
  assert.ok(SWEEP_NOTE.line.length <= 50);
  assert.equal(SWEEP_NOTE.explain.lines[0], ROUNDING_RULE);
  assert.ok('finance-price-rounding' in HELP_KEYS);
});

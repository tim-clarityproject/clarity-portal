// Cycle 40, helper "money" (NEXT.md 11 Dec 04:22; BUILD-LIST B551, B552, B554, B555). Invented people only: Calder Wolfe
// Racing (settles in 14 days), Tessaline Partners (here settling in 60), Harbour Rowing (30), Priya Raman (a running
// agreement extended). Browser: tests/c40/money.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agreementsApi, sendAs } from '../../api/_routes/coach-agreements.js';
import { dueStart, editDueStart, engagementDueStart } from '../../src/lib/billing/dueDate.js';
import { bankSectorOf, draftForm } from '../../src/lib/coach/financeData.js';
import { mailedWords } from '../../src/lib/agreements/duringAgreement.js';
import { blankTerms } from '../../src/lib/agreements/terms.js';
import { forStorage } from '../../src/lib/agreements/clauses.js';
import { dayKeyWords } from '../../src/lib/time/index.js';
import { fakeDb065 } from './_fakeDb065.mjs';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COACH = { id: U(1), role: 'owner', active: true, user_id: U(2) };
const CALDER = U(61);
const TESSALINE = U(62);
const HARBOUR = U(63);
const profiles = [
  { organisation_id: CALDER, coach_id: COACH.id, terms_days: 14 },
  { organisation_id: TESSALINE, coach_id: COACH.id, terms_days: 60 },
  { organisation_id: HARBOUR, coach_id: COACH.id, terms_days: 30 },
  { organisation_id: CALDER, coach_id: U(99), terms_days: 60 }, // another coach's terms for Calder: never read
];
const labels = (o) => o.options.map((x) => x.label);

// ---------------------------------------------------------------- B551
test('B551: an engagement draft billed to an organisation starts from its own terms, through B529\'s one rule', () => {
  const org = (id) => ({ payer: 'organisation', organisationId: id });
  assert.deepEqual(engagementDueStart(org(CALDER), profiles, COACH.id), dueStart(14));
  assert.equal(engagementDueStart(org(CALDER), profiles, COACH.id).due, 'in_14', 'Calder settles in 14: "In 14 days"');
  const tess = engagementDueStart(org(TESSALINE), profiles, COACH.id);
  assert.equal(tess.due, 'in_60');
  assert.deepEqual(labels(tess), ['In 60 days', 'In 14 days', 'In 30 days', 'On receipt'], '"In 60 days" added first');
  assert.equal(engagementDueStart(org(HARBOUR), profiles, COACH.id).due, 'in_30');
  assert.equal(engagementDueStart(org(U(64)), profiles, COACH.id).due, 'in_30', 'no billing profile: "In 30 days", as before');
  assert.equal(engagementDueStart(org(CALDER), profiles, U(99)).due, 'in_60', 'each coach reads only their own terms');
  const client = engagementDueStart({ payer: 'client', profileId: U(10) }, profiles, COACH.id);
  assert.deepEqual([client.due, labels(client)], ['in_14', ['In 14 days', 'In 30 days', 'On receipt']], 'a client still starts "In 14 days"');
  const page = read('src/pages/coach/engagementInvoices.jsx');
  assert.match(page, /engagementDueStart\(draft, rowsOf\(p\.state, 'org_billing_profiles'\), p\.coach\?\.id\)/, 'the review reads the terms');
  assert.match(page, /options=\{start\.options\}/, 'and offers their choices');
  assert.doesNotMatch(page, /'organisation' \? 'in_30' : 'in_14'/, 'never a fixed "In 30 days" for an organisation again');
});

// ---------------------------------------------------------------- B552
test('B552: Edit the draft opens a 60-day draft on "In 60 days", never "keep"; other terms are kept as they are', () => {
  const one = (terms_days) => ({ id: U(70), kind: 'one_off', status: 'draft', currency: 'GBP', terms_days, lines: [{ description: 'Race weekend debrief', quantity: 1, unit_amount: 60000 }] });
  const sixty = draftForm(one(60));
  assert.equal(sixty.due, 'in_60');
  assert.deepEqual(sixty.dueOptions.map((o) => [o.value, o.label]), [['in_60', 'In 60 days'], ['in_14', 'In 14 days'], ['in_30', 'In 30 days'], ['on_receipt', 'On receipt']]);
  assert.ok(!sixty.dueOptions.some((o) => o.value === 'keep'), 'no second "In 60 days"');
  assert.deepEqual([draftForm(one(14)).due, draftForm(one(30)).due, draftForm(one(0)).due], ['in_14', 'in_30', 'on_receipt']);
  assert.equal(draftForm(one(14)).dueOptions.length, 3);
  const odd = draftForm(one(45));
  assert.equal(odd.due, 'keep', '45 days stay 45');
  assert.deepEqual(odd.dueOptions.at(-1), { value: 'keep', label: 'In 45 days' });
  assert.deepEqual(editDueStart(1).options.at(-1).label, 'In 1 day');
  const panel = read('src/pages/coach/financeParts.jsx');
  assert.match(panel, /label="When is it due\?" options=\{form\.dueOptions \|\| DUE_OPTIONS\} value=\{form\.due\} onChange=\{\(v\) => setForm\(\(f\) => \(\{ \.\.\.f, due: v \}\)\)\}/, 'Edit offers the draft\'s own choices');
  assert.doesNotMatch(panel, /!\[0, 14, 30\]\.includes\(form\.keepDays\)/, 'the old list that read 60 as "keep" is gone');
});

// ---------------------------------------------------------------- B554
test('B554: Add bank payment saves the sector it shows', () => {
  const sectors = ['Business', 'Sport', 'Medicine', 'Personal'];
  assert.equal(bankSectorOf({ sector: '', who: { kind: 'name', name: 'Jo Bloggs' } }, sectors), 'Business', 'nothing picked, no sector of their own: the first, as shown');
  assert.equal(bankSectorOf({ sector: '', who: null }, sectors), 'Business');
  assert.equal(bankSectorOf({ sector: '', who: { kind: 'org', sector: 'Sport' } }, sectors), 'Sport', 'the payer\'s own');
  assert.equal(bankSectorOf({ sector: 'Medicine', who: { kind: 'org', sector: 'Sport' } }, sectors), 'Medicine', 'picked by hand wins');
  assert.equal(bankSectorOf({ sector: '' }, []), null, 'no sectors at all: none');
  const page = read('src/pages/coach/Finances.jsx');
  assert.match(page, /sector: bankSectorOf\(form, sectors\) \|\| undefined, whatFor/, 'saved: the one answer');
  assert.match(page, /label="Which sector\?" options=\{sectors\.map\(\(s\) => \(\{ value: s, label: s \}\)\)\} value=\{bankSectorOf\(form, sectors\)\}/, 'shown: the same answer');
  assert.doesNotMatch(page, /sector: form\.sector \|\| form\.who\.sector \|\| undefined/, 'never the old null');
});

// ---------------------------------------------------------------- B555
function priya(sendResult) {
  const t = { ...blankTerms('sessions'), coaching: '6-month coaching', clientName: 'Priya Raman', clientFirst: 'Priya', coachName: 'Alex Morgan', coachFirst: 'Alex',
    totalMinor: 900000, settle: 'equal', startsOn: '2026-10-05', endsOn: '2027-04-02' };
  const db = fakeDb065({
    coaches: [{ id: COACH.id, user_id: COACH.user_id, role: 'owner', display_first_name: 'Alex', full_name: 'Alex Morgan', email: 'alex@example.invalid', active: true }],
    client_profiles: [{ id: U(10), coach_id: COACH.id, name: 'Priya Raman', email: 'priya@example.invalid', time_zone: 'Europe/London', user_id: U(11) }],
    agreements: [{ id: U(30), coach_id: COACH.id, kind: 'coaching', profile_id: U(10), status: 'signed', current_version: 1, agreement_kind: 'sessions' }],
    agreement_versions: [{ id: U(31), agreement_id: U(30), coach_id: COACH.id, version: 1, status: 'signed', client_signed_at: '2026-10-01T10:00:00Z', terms: t, clauses: forStorage(t), currency: 'GBP', funded_by: null }],
  }, { unique: {}, rpc: {} });
  const posted = [];
  const LIVE = { VERCEL_ENV: 'production', RESEND_API_KEY: 're_stub_only', COACH_EMAIL_FROM: 'The Clarity Portal <portal@example.invalid>' };
  const send = (e, msg) => sendAs(e, msg, { fetcher: async (url, init) => { posted.push({ url, body: JSON.parse(init.body) }); return { ok: sendResult === 'sent', status: sendResult === 'sent' ? 200 : 503 }; }, timeoutMs: 0 });
  return { db, posted, api: agreementsApi({ db, server: db, coach: COACH, env: LIVE, send, now: () => new Date('2026-12-11T10:00:00Z') }) };
}

test('B555: Extend sends Priya the new end date on the live site (the server\'s own send path), and says so', async () => {
  const w = priya('sent');
  const out = await w.api.extend({ agreementId: U(30), endsOn: '2027-05-28' });
  assert.deepEqual([out.endsOn, out.emailed], ['2027-05-28', true]);
  assert.equal(w.posted.length, 1, 'one email');
  const m = w.posted[0].body;
  assert.equal(w.posted[0].url, 'https://api.resend.com/emails');
  assert.deepEqual(m.to, ['priya@example.invalid'], 'to Priya');
  assert.equal(m.from, 'Alex Morgan <portal@example.invalid>', 'from the coach by name');
  assert.equal(m.reply_to, 'alex@example.invalid');
  const end = dayKeyWords('2027-05-28', { year: true });
  assert.equal(m.subject, `Your coaching now runs to ${end}`);
  assert.match(m.text, new RegExp(`As we agreed, your coaching now runs to ${end}\\.`));
  assert.match(m.text, /Nothing else in your agreement changes\./);
  assert.equal(w.db.tables.agreements[0].ends_on, '2027-05-28');
  assert.equal(mailedWords(out, 'Priya'), 'Priya has an email.');
});

test('B555: the toast tells the coach to let Priya know only when the portal truly couldn\'t', async () => {
  const w = priya('down');
  const out = await w.api.extend({ agreementId: U(30), endsOn: '2027-05-28' });
  assert.equal(out.emailed, false);
  assert.equal(mailedWords(out, 'Priya'), 'No email went, so let Priya know.', 'the live site, the email service down: said');
  assert.equal(mailedWords({ ok: true, standIn: true, emailed: false }, 'Priya'), '', 'off the live site nothing is sent, so the coach is never told to do it');
  assert.equal(mailedWords({ ok: true, standIn: true, emailed: true }, 'Priya'), 'Priya has an email.', 'a stand-in that kept the email says it went');
  const panels = read('src/pages/coach/agreements/agreementPanels.jsx');
  assert.match(panels, /return `Extended to \$\{label\}\. \$\{mailedWords\(ans, first\)\}`;/);
  assert.match(panels, /message: typeof said === 'string' \? said\.trim\(\) : said/, 'no trailing space when nothing is said about the email');
  assert.match(panels, /say: `This only gives \$\{first\} more time, so it applies straight away and \$\{first\} gets an email\./, 'Extend\'s check still says Priya gets an email');
  const stack = read('tests/scale/stack.mjs');
  assert.match(stack, /const extendMail = path === '\/extend' \? body\.endsOn/, 'the stand-in keeps Extend\'s email (STANDIN_SENT)');
});

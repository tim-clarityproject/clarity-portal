// The final legal text (4 Dec 2026) and what it relies on: the legal pages' words, the two signing choices, the
// complaints form's server part and emails, DM Sans from the portal's own address in every email, and the paid plans'
// cancellation words for Stripe Checkout and the confirmation email.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legalDocuments, legalDocumentOrder } from '../../src/content/legal.js';
import { CONTACT_EMAIL, COMPLAINT_ADDRESS, LEGAL_EFFECTIVE } from '../../src/content/legalContact.js';
import { PLANS } from '../../src/lib/levels.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { complaintReceivedEmail, complaintToUsEmail, COMPLAINT_MAX } from '../../src/lib/email/complaintEmails.js';
import {
  checkoutLegalFields, checkoutTermsText, checkoutText, planConfirmationEmail, priceLine, STRIPE_CUSTOM_TEXT_MAX,
} from '../../src/lib/legal/planCancellation.js';
import {
  choiceRows, coachFlagWords, coachFlags, DONT_RECORD, healthConsentTick, NO_HEALTH_CONSENT, NO_RECORDING_TICK, sessionDontRecord,
} from '../../src/lib/agreements/signingChoices.js';
import complaintHandler, { complaintAsked, COMPLAINT_WORDS, placeOf, sendComplaint } from '../../api/_routes/complaint.js';
import { signRequest } from '../../api/_routes/agreement-sign.js';
import { askedFor } from '../../api/_routes/one-click.js';
import { EMAIL_EXAMPLES } from '../../src/pages/emailPreview/examples.js';

const textOf = (doc) => doc.blocks.flatMap((b) => (b.type === 'list' ? b.items : [b.text])).join('\n');
const all = legalDocumentOrder.map((k) => textOf(legalDocuments[k])).join('\n');

// ---------------------------------------------------------------- the legal text
test('each document takes effect on 4 December 2026, shown at its top', () => {
  assert.equal(LEGAL_EFFECTIVE, 'Effective from 4 December 2026');
  for (const k of legalDocumentOrder) assert.equal(legalDocuments[k].lastUpdated, LEGAL_EFFECTIVE);
});

test('no draft marks, questions or overtaken promises are left', () => {
  for (const gone of ['[QUESTION', '[NEW', '[CHANGED', '~~', 'ipapi', 'Google Fonts', 'mission statement', 'personal operating plan',
    "can't be turned back", 'never the words', 'nothing is kept', 'everything personal goes', 'only if you choose to share your answers',
    'the pages or features you use', 'We may offer paid plans', 'the Portal is free to use', 'Where your data is processed outside the UK',
    'only of people who choose to share', 'under its own terms. ', 'Last updated']) {
    assert.ok(!all.includes(gone), `still says "${gone}"`);
  }
});

test('the contact, the complaints form and the ICO are named, from the one place', () => {
  assert.ok(all.includes(CONTACT_EMAIL));
  assert.ok(all.includes(COMPLAINT_ADDRESS));
  assert.ok(textOf(legalDocuments.privacy).includes('ico.org.uk/make-a-complaint'));
  assert.ok(textOf(legalDocuments.privacy).includes('0303 123 1113'));
  assert.ok(textOf(legalDocuments.privacy).includes('within 30 days'));
});

test('the plan prices are the plan list\'s own', () => {
  const terms = textOf(legalDocuments.terms);
  for (const p of PLANS.filter((x) => x.level !== 'free')) {
    assert.ok(terms.includes(`${p.name}, ${p.price} or ${p.yearly}`), `${p.name}'s price`);
  }
  assert.ok(terms.includes('within 14 days of the first payment for a plan you start'));
  assert.ok(terms.includes('for the Portal (not for coaching)'));
});

test('the must-haves of a privacy notice are all there', () => {
  const privacy = textOf(legalDocuments.privacy);
  for (const must of ['12817337', 'access', 'correct', 'erase', 'restrict', 'data portability', 'object', 'withdraw consent',
    'using only automated means', 'for adults', 'East US', 'Data Privacy Framework', 'International Data Transfer Addendum',
    'Article 9(2)(a)', '5 April', '2 years after our last contact', 'Download my data', 'up to 12 months', 'AI-written summary']) {
    assert.ok(privacy.includes(must), `the Privacy Policy says "${must}"`);
  }
});

// ---------------------------------------------------------------- emails: DM Sans from our own address
test('every email loads its fonts from the portal only, never from Google', () => {
  for (const ex of EMAIL_EXAMPLES) {
    const { html } = renderEmail(ex.doc());
    assert.ok(!/googleapis|gstatic/.test(html), `${ex.key} loads nothing from Google`);
    assert.ok(html.includes('https://portal.theclarityproject.co.uk/fonts/DMSans-Regular.woff2'), `${ex.key} has DM Sans from the portal`);
    assert.ok(html.includes('https://portal.theclarityproject.co.uk/fonts/DMSans-Medium.woff2'));
  }
});

// ---------------------------------------------------------------- the complaints form
test('the complaint emails render, each through the template', () => {
  const toUs = renderEmail(complaintToUsEmail({ name: 'Sam Reid', email: 'sam@example.invalid', words: 'One.\n\nTwo <b>x</b>', when: 'Tue 10 Nov at 15:00 UK time' }));
  assert.equal(toUs.subject, 'A complaint from Sam Reid');
  assert.ok(toUs.text.includes('One.') && toUs.text.includes('Two <b>x</b>'));
  assert.ok(!toUs.html.includes('<b>x</b>'), 'what was typed is shown as text');
  const ack = renderEmail(complaintReceivedEmail({ name: 'Sam Reid' }));
  assert.equal(ack.subject, 'We’ve received your complaint');
  assert.ok(ack.text.startsWith('Hi Sam,') || ack.text.includes('Hi Sam,'));
  assert.ok(ack.text.includes(CONTACT_EMAIL) && ack.text.includes('ico.org.uk/make-a-complaint'));
});

test('the complaint is checked: a name, one real address and words, at most 5,000 characters', () => {
  assert.deepEqual(complaintAsked({ name: '  Sam  Reid ', email: 'sam@example.invalid', words: ' Hello ' }), { name: 'Sam Reid', email: 'sam@example.invalid', words: 'Hello', robot: false });
  assert.equal(complaintAsked({ name: '', email: 'sam@example.invalid', words: 'x' }), null);
  assert.equal(complaintAsked({ name: 'Sam', email: 'a@b.c, d@e.f', words: 'x' }), null);
  assert.equal(complaintAsked({ name: 'Sam', email: 'sam@example.invalid', words: 'x'.repeat(COMPLAINT_MAX + 1) }), null);
  assert.equal(complaintAsked({ name: 'Sam', email: 'sam@example.invalid', words: 'x', website: 'spam' }).robot, true);
  assert.equal(complaintAsked(null), null);
  assert.equal(placeOf({ 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }).length, 64);
  assert.equal(placeOf({}), null);
});

const fakeServer = (answer) => ({ calls: [], rpc(name, args) { this.calls.push([name, args]); return Promise.resolve(answer); } });
const asked = { name: 'Sam Reid', email: 'Sam@Example.invalid', words: 'It went wrong.', robot: false };

test('a complaint goes to us, replying to the sender, then the acknowledgement to the sender', async () => {
  const server = fakeServer({ data: 'ok', error: null });
  const sent = [];
  const out = await sendComplaint({ server, env: {}, asked, place: 'a'.repeat(64), send: async (env, m) => { sent.push(m); return 'sent'; } });
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { ok: true, sent: true, acknowledged: true });
  assert.equal(server.calls[0][0], 'complaint_claim');
  assert.match(server.calls[0][1].p_who, /^[0-9a-f]{64}$/, 'only a scrambled form of the address');
  assert.ok(!JSON.stringify(server.calls).includes('example.invalid'));
  assert.equal(sent[0].to, CONTACT_EMAIL);
  assert.equal(sent[0].replyTo, asked.email);
  assert.equal(sent[1].to, asked.email);
  assert.equal(sent[1].replyTo, CONTACT_EMAIL);
});

test('over the limit, or when it didn\'t send, it says so calmly and sends no acknowledgement', async () => {
  let sent = 0;
  const send = async () => { sent += 1; return 'sent'; };
  assert.equal((await sendComplaint({ server: fakeServer({ data: 'wait' }), env: {}, asked, place: null, send })).status, 429);
  assert.equal((await sendComplaint({ server: fakeServer({ data: 'busy' }), env: {}, asked, place: null, send })).body.message, COMPLAINT_WORDS.busy);
  assert.equal((await sendComplaint({ server: fakeServer({ error: { code: '42501' } }), env: {}, asked, place: null, send })).status, 502);
  assert.equal(sent, 0);
  const tries = [];
  const failing = await sendComplaint({ server: fakeServer({ data: 'ok' }), env: {}, asked, place: null, send: async (e, m) => { tries.push(m.to); return 'unsure'; } });
  assert.equal(failing.status, 502);
  assert.deepEqual(tries, [CONTACT_EMAIL], 'no acknowledgement for a complaint that didn\'t reach us');
});

const res = () => ({ code: 0, body: null, status(c) { this.code = c; return this; }, setHeader() { return this; }, json(b) { this.body = b; } });
test('only the live site sends; a robot is told it went; the wrong shape is refused', async () => {
  const r1 = res();
  await complaintHandler({ method: 'POST', body: { name: 'Sam', email: 'sam@example.invalid', words: 'x' }, headers: {} }, r1, { VERCEL_ENV: 'preview', RESEND_API_KEY: 'k' });
  assert.deepEqual(r1.body, { ok: true, sent: false, reason: 'preview' });
  const r2 = res();
  await complaintHandler({ method: 'POST', body: { name: 'Sam', email: 'sam@example.invalid', words: 'x', website: 'x' }, headers: {} }, r2, { VERCEL_ENV: 'production' });
  assert.equal(r2.body.sent, true);
  const r3 = res();
  await complaintHandler({ method: 'POST', body: { name: 'Sam' }, headers: {} }, r3, {});
  assert.equal(r3.code, 400);
  const r4 = res();
  await complaintHandler({ method: 'GET', headers: {} }, r4, {});
  assert.equal(r4.code, 405);
});

// ---------------------------------------------------------------- the two signing choices
test('the ticks\' words', () => {
  assert.equal(healthConsentTick('Tim'), 'I agree that Tim can note health and wellbeing details I share, in coaching notes and in my session summaries.');
  assert.equal(NO_RECORDING_TICK, 'Please don’t record my sessions.');
});

test('the coach sees no consent unless the newest signing gave it, and don\'t record when it asked', () => {
  const agreements = [{ id: 'a1', profile_id: 'p1', kind: 'coaching' }, { id: 'a2', profile_id: 'p1', kind: 'coaching' }, { id: 'a3', profile_id: 'p2' }];
  const versions = [
    { agreement_id: 'a1', client_signed_at: '2026-01-01T10:00:00Z', health_consent: true, no_recording: false },
    { agreement_id: 'a2', client_signed_at: '2026-06-01T10:00:00Z', health_consent: false, no_recording: true },
    { agreement_id: 'a2', client_signed_at: null, health_consent: null, no_recording: null },
    { agreement_id: 'a3', client_signed_at: '2026-02-01T10:00:00Z', health_consent: true, no_recording: false },
  ];
  assert.deepEqual(coachFlags('p1', agreements, versions), { noHealthConsent: true, dontRecord: true, healthAsked: true });
  assert.deepEqual(coachFlagWords(coachFlags('p1', agreements, versions)), [DONT_RECORD, NO_HEALTH_CONSENT]);
  assert.deepEqual(coachFlags('p2', agreements, versions), { noHealthConsent: false, dontRecord: false, healthAsked: true });
  assert.deepEqual(coachFlags('p3', agreements, versions), { noHealthConsent: true, dontRecord: false, healthAsked: false }, 'nothing signed is no consent');
  // B197 (NEXT.md 9 Dec 07:22): nothing shows until an agreement records the choice.
  assert.deepEqual(coachFlagWords(coachFlags('p3', agreements, versions)), [], 'a brand-new client shows nothing about consent');
  const before086 = [{ agreement_id: 'a1', client_signed_at: '2025-11-01T10:00:00Z', health_consent: null, no_recording: null }];
  assert.deepEqual(coachFlagWords(coachFlags('p1', agreements, before086)), [], 'signed before the choice existed: nothing shown');
  assert.equal(sessionDontRecord({ profile_id: 'p1' }, { agreements, versions }), true);
  assert.equal(sessionDontRecord({ group_id: 'g' }, { agreements, versions, peopleOf: () => ['p2', 'p1'] }), true);
  assert.equal(sessionDontRecord({ group_id: 'g' }, { agreements, versions, peopleOf: () => ['p2'] }), false);
});

test('the signed PDF states the choices once they exist', () => {
  assert.deepEqual(choiceRows({ health_consent: true, no_recording: true }), [['Health details', 'Consent given'], ['Recording', 'Don’t record my sessions']]);
  assert.deepEqual(choiceRows({ health_consent: null, no_recording: null }), []);
});

test('both ways of signing take the two choices, as booleans only', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const base = { versionId: id, signatureId: id, name: 'Sam Reid', fingerprint: 'a'.repeat(64) };
  assert.equal(signRequest({ ...base, healthConsent: true, noRecording: false }).healthConsent, true);
  assert.equal(signRequest({ ...base }).noRecording, false);
  assert.equal(signRequest({ ...base, healthConsent: 'yes' }), null);
  const link = { kind: 'sign', token: 'a'.repeat(64), name: 'Sam Reid', typed: 'Sam Reid', fingerprint: 'a'.repeat(64) };
  assert.equal(askedFor({ ...link, noRecording: true }).noRecording, true);
  assert.equal(askedFor({ ...link }).healthConsent, false);
  assert.equal(askedFor({ ...link, noRecording: 1 }), null);
});

// ---------------------------------------------------------------- paid plans: the cancellation information
test('Checkout\'s words fit Stripe, for every plan and period', () => {
  for (const level of ['individual', 'executive']) {
    for (const interval of ['month', 'year']) {
      const t = checkoutText(level, interval);
      assert.ok(t.length <= STRIPE_CUSTOM_TEXT_MAX);
      assert.ok(t.includes(priceLine(level, interval)));
      // Follow-up 11 (Tim, 4 Dec): one short line, word for word.
      assert.equal(t, `${priceLine(level, interval)}, renewing every ${interval} until you cancel. Cancel any time in My Account. Cancel within 14 days of your first payment for a full refund.`);
    }
  }
  assert.equal(checkoutText('executive', 'month'), '£49/month, renewing every month until you cancel. Cancel any time in My Account. Cancel within 14 days of your first payment for a full refund.');
  assert.equal(checkoutTermsText('https://portal.example.invalid'), 'I agree to the [Terms](https://portal.example.invalid/legal/terms) and want my plan to start now.');
  assert.equal(priceLine('executive', 'year'), '£490/year');
  assert.throws(() => checkoutText('free', 'month'));
  const f = checkoutLegalFields('individual', 'year', 'https://portal.example.invalid');
  assert.equal(f.consent_collection.terms_of_service, 'required');
  assert.ok(f.custom_text.terms_of_service_acceptance.message.includes('(https://portal.example.invalid/legal/terms)'));
  assert.throws(() => checkoutTermsText('http://x'));
});

test('the confirmation email holds the cancellation information, through the template', () => {
  const r = renderEmail(planConfirmationEmail({ firstName: 'Sam', level: 'individual', interval: 'month', paidDayWords: 'Tue 10 Nov', lastDayWords: 'Tue 24 Nov',
    manageLink: 'https://portal.example.invalid/my-account/plan', termsLink: 'https://portal.example.invalid/legal/terms' }));
  assert.equal(r.subject, 'Your Pro plan has started');
  for (const must of ['£19/month', 'renews automatically', 'If you cancel by Tue 24 Nov', 'Moving to Basic never deletes your data', '12817337', CONTACT_EMAIL]) {
    assert.ok(r.text.includes(must), `says "${must}"`);
  }
  assert.throws(() => planConfirmationEmail({ firstName: 'Sam', level: 'individual', interval: 'month', manageLink: 'http://x', termsLink: 'https://x' }));
});

// ---------------------------------------------------------------- item 3, wired (after Part 1's merge)
test('the real Checkout call sends the words above the button and the Terms tick to Stripe', async () => {
  const { stripeApi } = await import('../../src/lib/billing/stripe.js');
  let sent = null;
  const fetcher = async (url, init) => { sent = { url, body: new URLSearchParams(init.body) }; return { ok: true, status: 200, json: async () => ({ id: 'cs_test', url: 'https://checkout.stripe.com/c/x' }) }; };
  const api = stripeApi('sk_test_' + 'x'.repeat(24), fetcher, {}); // an invented test-mode key's shape
  await api.checkout({ priceId: 'price_x', customer: 'cus_x', userId: 'u', level: 'individual', interval: 'month', successUrl: 'https://p.example/a', cancelUrl: 'https://p.example/b',
    legal: checkoutLegalFields('individual', 'month', 'https://portal.theclarityproject.co.uk') });
  assert.match(sent.url, /\/checkout\/sessions$/);
  assert.equal(sent.body.get('custom_text[submit][message]'), checkoutText('individual', 'month'));
  assert.equal(sent.body.get('consent_collection[terms_of_service]'), 'required');
  assert.match(sent.body.get('custom_text[terms_of_service_acceptance][message]'), /legal\/terms/);
  // Follow-up 11, item 1: a plan is paid by card only (Apple Pay and Google Pay come with cards).
  assert.deepEqual(sent.body.getAll('payment_method_types[]').length ? sent.body.getAll('payment_method_types[]') : [sent.body.get('payment_method_types[0]')], ['card']);
});

test('the started email after the first payment is the one confirmation, with the cancellation information', async () => {
  const { planEmailFor } = await import('../../api/_planEmails.js');
  const r = renderEmail(planEmailFor('started', { firstName: 'Sam', facts: { level: 'executive', interval: 'month', number: 'CLARITY-0120', paidAt: '2026-12-04T09:00:00Z' } }));
  for (const must of ['£49/month', 'If you cancel by Fri 18 Dec', 'Manage my plan', 'Read the Terms of Service', CONTACT_EMAIL]) assert.ok(r.text.includes(must), `says "${must}"`);
});

// One-click links (073, M29; Tim approved 30 Nov 2026): the page words, the emails, the quote's shape, the agreement's
// first-month break point, and the server's part (api/_routes/one-click.js) with a stand-in database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LINK, atWords, cancelNotice, cancelWhen, coolingLine, hoursLeftParts, hoursWords, lateMoveLine, recapParagraphs, sessionOf, sessionWhen, usedLine, workWords,
} from '../../src/lib/oneClick/words.js';
import { coachingMonth, invoiceEmail, invoiceWhatsApp, LINK_KINDS, newLinkEmail } from '../../src/lib/email/linkEmails.js';
import {
  endAfterMonths, hasBreakPoint, includedList, optionLine, optionName, optionsOf, outcomesList, quoteFor, QUOTE_WORDS, withOption,
} from '../../src/lib/agreements/quoteOptions.js';
import { breakPoint, clauseKeys } from '../../src/lib/agreements/standardWording.js';
import { forStorage } from '../../src/lib/agreements/clauses.js';
import { blankTerms } from '../../src/lib/agreements/terms.js';
import { homeNeeds } from '../../src/lib/performance/homeCards.js';
import { askedFor, oneClickApi } from '../../api/_routes/one-click.js';
import { askedFor as linkAskedFor } from '../../api/_routes/agreement-link.js';

const TOKEN = 'a'.repeat(64);
const PNG = `data:image/png;base64,${'iVBORw0KGgo'.repeat(30)}==`;

// ---------------------------------------------------------------- the page words

test('the link pages\' words, as M29 draws them', () => {
  assert.equal(LINK.pick, 'Choose a day and a time first.');
  assert.equal(LINK.tickNeeded, 'Tick the box to say you agree.');
  assert.equal(LINK.signatureNeeded, 'Draw your signature, or type it instead.');
  assert.equal(LINK.runOutButton, 'Send my new link');
  assert.equal(LINK.runOutLine, 'Links work for 90 days, to keep your details safe.');
  assert.equal(LINK.runOutNote('Tim'), 'It goes to the email address Tim has for you.');
  assert.equal(LINK.sentLine('Tim'), 'We’ve sent a new link to the email address Tim has for you.');
  assert.equal(LINK.settleFirstLine, 'You can book your first session as soon as your first invoice is settled.');
  assert.equal(LINK.cancelledLine('Tim'), 'Your session is cancelled, and Tim knows.');
  assert.equal(LINK.removeYourself, 'You can remove it from your own calendar.');
  assert.equal(LINK.onlyYou('Tim'), 'Only you and Tim can see these.');
  assert.equal(LINK.signedLine('Tim', true), 'Tim has a copy, and yours is on its way to your email.');
  assert.equal(LINK.portalAsk(''), 'Have an account with your coach?', 'no coach name: still a sentence');
});

test('hours only, never money: the figure, the line and each entry', () => {
  assert.deepEqual(hoursLeftParts(600, 372), { figure: '3.8', unit: 'hours left' });
  assert.deepEqual(hoursLeftParts(600, 540), { figure: '1', unit: 'hour left' });
  assert.deepEqual(hoursLeftParts(300, 400), { figure: '0', unit: 'hours left' }, 'never below nothing');
  assert.equal(usedLine(570), '9.5 hours used so far.');
  assert.equal(hoursWords(150), '2.5 hours');
  assert.equal(hoursWords(60), '1 hour');
  assert.equal(hoursWords(30), '30 minutes');
  assert.equal(workWords('Coaching and sounding board time.'), 'coaching and sounding board time');
  assert.equal(workWords('Harbour Rowing leadership programme design'), 'Harbour Rowing leadership programme design', 'a name keeps its capitals');
});

test('a session\'s days and times come from the one time library, in the reader\'s zone', () => {
  const at = '2026-12-03T15:00:00Z';
  assert.equal(sessionWhen(at, 60, 'Europe/London'), 'Thu 3 Dec, 15:00 to 16:00 UK time.');
  assert.equal(atWords('2026-12-10T10:30:00Z', 'Europe/London'), 'Thu 10 Dec at 10:30');
  assert.equal(cancelWhen(at, 'Europe/London', new Date('2026-11-30T09:00:00Z')), 'Your coaching session on Thu 3 Dec at 15:00.');
  assert.equal(cancelWhen(at, 'Europe/London', new Date('2026-12-03T09:00:00Z')), 'Your coaching session today at 15:00.');
  assert.equal(sessionOf(4, 12), '4 of 12');
  assert.equal(sessionOf(23, null), '23');
  assert.equal(sessionOf(0, 12), null);
  assert.equal(coolingLine('2026-12-16T00:00:00Z', 'Europe/London'), 'You can book from Wed 16 Dec, after your 14 days to change your mind.');
});

test('cancelling inside the agreement\'s notice counts as used, and says so', () => {
  assert.deepEqual(cancelNotice({ late: false, noticeHours: 24, total: 12 }), { line: 'It’s more than 24 hours away, so it won’t count as one of your 12 sessions.', note: null });
  assert.deepEqual(cancelNotice({ late: true, noticeHours: 48, total: 12 }),
    { line: 'It’s less than 48 hours away, so it counts as one of your 12 sessions.', note: 'Your agreement asks for 48 hours’ notice.' });
  assert.equal(lateMoveLine(24, null), 'It’s less than 24 hours away, so moving it counts as one of your sessions.');
  assert.deepEqual(recapParagraphs('First.\n\nSecond.\nThird.'), ['First.', 'Second.', 'Third.']);
});

// ---------------------------------------------------------------- the emails

test('the invoice email, word for word (30 Nov 13:55), its button straight to Stripe\'s page', () => {
  const doc = invoiceEmail({ firstName: 'Sam Carter', forWords: coachingMonth('2026-12-01'), number: 'CLARITY-1243', amountWords: '£1,600', dueDayWords: 'Mon 14 Dec',
    coachFirst: 'Tim Dutton', settleLink: 'https://invoice.stripe.com/i/acct/test' });
  assert.equal(doc.subject, 'Your invoice from Tim');
  assert.deepEqual(doc.blocks.map((b) => b.text || b.label), ['Hi Sam,', 'Here’s your invoice for December’s coaching.', 'Invoice CLARITY-1243 for £1,600 is due on Mon 14 Dec.',
    'You can settle it by card, Apple Pay or bank transfer on Stripe’s secure page.', 'Settle my invoice', 'The PDF is attached for your records.', 'Tim']);
  assert.equal(doc.blocks.find((b) => b.type === 'button').href, 'https://invoice.stripe.com/i/acct/test');
  const org = invoiceEmail({ firstName: 'Ana', forWords: 'December’s coaching', number: 'CLARITY-1244', amountWords: '£7,200', dueDayWords: 'Sat 26 Dec', coachFirst: 'Tim',
    settleLink: 'https://invoice.stripe.com/i/x', coachee: 'Ellis Grant', poNumber: 'PO-44817' });
  assert.ok(org.blocks.some((b) => b.text === 'It’s for Ellis Grant’s coaching, purchase order PO-44817.'), 'an organisation: whose coaching and the PO');
  const noPo = invoiceEmail({ firstName: 'Ana', forWords: 'x', number: 'CLARITY-1245', amountWords: '£1', dueDayWords: 'Mon 4 Jan', coachFirst: 'Tim', settleLink: 'https://invoice.stripe.com/i/y', coachee: 'Ellis Grant' });
  assert.ok(noPo.blocks.some((b) => b.text === 'It’s for Ellis Grant’s coaching.'), 'no PO: left out');
  assert.throws(() => invoiceEmail({ firstName: 'Sam', forWords: 'x', number: 'CLARITY-1', amountWords: '£1', dueDayWords: 'x', coachFirst: 'Tim', settleLink: 'http://evil.example' }), /https/);
});

test('the WhatsApp words Copy link gives, word for word', () => {
  assert.equal(invoiceWhatsApp({ firstName: 'Sam', forWords: 'December’s coaching', link: 'https://invoice.stripe.com/i/z', dueDayWords: 'Mon 14 Dec', coachFirst: 'Tim' }),
    'Hi Sam, here’s your invoice for December’s coaching: https://invoice.stripe.com/i/z. It’s due Mon 14 Dec. Thanks, Tim');
  assert.equal(coachingMonth('bad'), 'your coaching');
});

test('Send my new link: one email per kind, its own button, https only', () => {
  for (const kind of Object.keys(LINK_KINDS)) {
    const doc = newLinkEmail({ firstName: 'Sam', coachFirst: 'Tim', kind, link: `https://portal.theclarityproject.co.uk/l/${TOKEN}` });
    assert.equal(doc.subject, 'Your new link from Tim');
    assert.equal(doc.blocks.find((b) => b.type === 'button').label, LINK_KINDS[kind].button);
  }
  assert.match(newLinkEmail({ firstName: 'Sam', coachFirst: 'Tim', kind: 'summary', link: 'https://x.example/l/1' }).blocks.map((b) => b.text).join(' '), /for as long as we’re working together/);
  assert.throws(() => newLinkEmail({ firstName: 'Sam', coachFirst: 'Tim', kind: 'invoice', link: 'https://x.example' }), /kind of link/, 'invoices have no link page');
  assert.throws(() => newLinkEmail({ firstName: 'Sam', coachFirst: 'Tim', kind: 'book', link: 'javascript:alert(1)' }), /https/);
});

// ---------------------------------------------------------------- the quote

const T = {
  ...blankTerms('sessions'), coaching: '6-month coaching', blocks: [{ n: 12, minutes: 60 }], rhythm: 'Every 2 weeks', place: 'zoom', priceMode: 'total', totalMinor: 960000,
  settle: 'equal', months: 6, startsOn: '2027-01-04', endsOn: '2027-06-18', currency: 'GBP', discounts: [], offerUpfront: false,
  goals: 'Your leadership team agreed on one Q1 plan, and moving on it\nHalf a day a week kept for strategy\nA clear story for the board’s March review',
};

test('the quote\'s options: only when the coach lets them choose, the agreement\'s own first and recommended, three at most', () => {
  assert.equal(optionsOf(T).length, 1, 'one option unless the coach lets them choose');
  const chooses = { ...T, quote: { choose: true, options: [{ key: 'b', months: 3, sessions: 6, totalMinor: 510000 }, { key: 'c', months: 12, sessions: 24, totalMinor: 1700000 },
    { key: 'd', months: 1, sessions: 1, totalMinor: 1 }, { key: 'b', months: 0, sessions: 6, totalMinor: 100 }] } };
  const o = optionsOf(chooses);
  assert.deepEqual(o.map((x) => x.key), ['main', 'b', 'c'], 'three at most, only the keys a coach can make, never an empty one');
  assert.deepEqual(o.map(optionName), ['6 months, recommended', '3 months', '12 months']);
  assert.equal(optionLine(o[0], T), '12 sessions. £9,600 in full, or £1,600 a month for 6 months');
  assert.equal(optionLine(o[1], T), '6 sessions. £5,100 in full, or £1,700 a month for 3 months');
  assert.equal(optionLine({ sessions: 18, months: 12, totalMinor: 1748000 }, T), '18 sessions. £17,480 in full, or 12 monthly payments of £1,456.66, with £1,456.74 for the first',
    'uneven months say so exactly');
  assert.equal(optionLine(o[0], { ...T, settle: 'full' }), '12 sessions. £9,600 in full');
  assert.equal(optionsOf({ ...chooses, kind: 'retainer' }).length, 1, 'options are for set sessions');
});

test('an option other than the agreement\'s own makes the agreement from that option, and its wording follows', () => {
  const chooses = { ...T, quote: { choose: true, options: [{ key: 'b', months: 3, sessions: 6, totalMinor: 510000 }] } };
  const t = withOption(chooses, 'b');
  assert.deepEqual([t.coaching, t.blocks, t.months, t.priceMode, t.totalMinor, t.endsOn, t.optionChosen], ['3-month coaching', [{ n: 6, minutes: 60 }], 3, 'total', 510000, '2027-04-03', 'b']);
  assert.equal(withOption(chooses, 'main'), chooses, 'its own: as it is');
  assert.equal(withOption(chooses, 'z'), chooses, 'an unknown key: as it is');
  const words = JSON.stringify(forStorage(t, { standards: {} }));
  assert.match(words, /6 coaching sessions|6 of 60 minutes/);
  assert.equal(endAfterMonths('2027-01-04', 1), '2027-02-03', 'a month on, less a day');
  assert.equal(endAfterMonths('2027-01-04', 6), '2027-07-03');
  assert.equal(endAfterMonths('nope', 6), null);
});

test('What\'s included is the value as a list; the Health Check only when ticked; the outcomes are the client\'s own', () => {
  const list = includedList(T);
  assert.deepEqual(list, ['A Mission and Outcome Objectives you’re working to', 'Performance Sprints, with a Performance score you can see week by week',
    'Coaching sessions every 2 weeks, 60 minutes on Zoom', 'A written summary after each session', 'Messages between sessions, with a reply within 2 working days',
    'Your own account in The Clarity Portal, with every tool', 'A check-in at the start, and reviews halfway and at the end']);
  assert.ok(includedList({ ...T, healthCheck: true }).includes('A Health Check at the start and the end'));
  assert.ok(!includedList({ ...T, adhoc: false, portal: false }).some((x) => /Messages|Clarity Portal/.test(x)));
  assert.equal(includedList({ ...T, blocks: [{ n: 1, minutes: 90 }, { n: 11, minutes: 60 }], place: 'either' })[2], 'Coaching sessions every 2 weeks, the first 90 minutes, then 60 minutes, on Zoom or in person');
  assert.deepEqual(outcomesList(T), ['Your leadership team agreed on one Q1 plan, and moving on it', 'Half a day a week kept for strategy', 'A clear story for the board’s March review']);
  assert.equal(quoteFor('Priya Mehta', '2026-12-27'), 'For Priya Mehta, open until Sun 27 Dec');
  assert.equal(QUOTE_WORDS.note('Tim Dutton'), 'A note from Tim');
  assert.equal(QUOTE_WORDS.breakPoint, 'If coaching isn’t right for you after the first month, either of us can stop there, and you only invest in that month.');
  assert.ok(hasBreakPoint(T) && hasBreakPoint({ kind: 'retainer' }) && !hasBreakPoint({ kind: 'hours' }) && !hasBreakPoint({ kind: 'oneoff' }));
});

test('the first-month break point is in the agreement\'s clause on ending (coaching sessions and a retainer), without money for a funded client', () => {
  const ending = (t) => forStorage(t, { standards: {} }).find((c) => c.key === 'ending');
  const said = (t) => (ending(t)?.paragraphs || []).map((p) => p.text);
  assert.ok(said(T).includes('If coaching isn’t right for you after the first month, either of you can stop there, and you only invest in that first month.'));
  assert.ok(said({ ...blankTerms('retainer'), retainer: { sessions: 'Up to 2 a month', feeMinor: 150000, invoice: 'monthly' } }).some((x) => /after the first month/.test(x)));
  assert.ok(!said({ ...blankTerms('hours'), hours: { work: 'x', rateMinor: 10000, blockMinor: 100000 } }).some((x) => /first month/.test(x)), 'never a block of hours');
  assert.equal(breakPoint({ kind: 'sessions', fundedBy: 'Harbour Rowing' }).text, 'If coaching isn’t right for you after the first month, either of you can stop there.');
  assert.ok(clauseKeys(T).includes('ending'));
});

// ---------------------------------------------------------------- the client's Home

test('an invoice to settle on Home opens Stripe\'s own page straight away', () => {
  const [n] = homeNeeds({ invoice: { number: 'CLARITY-1243', dueOn: '2026-12-14', hostedUrl: 'https://invoice.stripe.com/i/abc' }, today: '2026-12-01', zone: 'Europe/London' });
  assert.deepEqual([n.name, n.value, n.href], ['Settle invoice CLARITY-1243', 'Due Mon 14 Dec', 'https://invoice.stripe.com/i/abc']);
  const [m] = homeNeeds({ invoice: { number: 'CLARITY-1244', dueOn: null, hostedUrl: null }, today: '2026-12-01', zone: 'Europe/London' });
  assert.equal(m.href, undefined, 'no Stripe page yet: My Account, Invoices');
});

// ---------------------------------------------------------------- the server's part

test('the server takes only a well-formed ask: a 64-character token, a PNG or a typed name (never both), a known kind', () => {
  assert.equal(askedFor({ kind: 'renew', token: 'A'.repeat(64) }), null, 'capitals');
  assert.equal(askedFor({ kind: 'renew', token: TOKEN.slice(1) }), null);
  assert.equal(askedFor({ kind: 'invoice', token: TOKEN }), null);
  assert.deepEqual(askedFor({ kind: 'renew', token: TOKEN }), { kind: 'renew', token: TOKEN });
  assert.equal(askedFor({ kind: 'sign', token: TOKEN, name: 'Sam', image: PNG, typed: 'Sam', fingerprint: 'f' }), null, 'both');
  assert.equal(askedFor({ kind: 'sign', token: TOKEN, name: 'Sam', fingerprint: 'f' }), null, 'neither');
  assert.equal(askedFor({ kind: 'sign', token: TOKEN, name: 'Sam', image: 'data:image/svg+xml;base64,AAAA', fingerprint: 'f' }), null, 'not a PNG');
  assert.equal(askedFor({ kind: 'sign', token: TOKEN, name: 'Sam', image: PNG, fingerprint: 'f', startNow: 'yes' }), null);
  assert.equal(askedFor({ kind: 'sign', token: TOKEN, name: 'Sam', image: PNG, fingerprint: 'f', choice: 'free' }).choice, null);
  assert.equal(askedFor({ kind: 'session_email', token: TOKEN, sessionId: 'x', what: 'booked' }), null);
  assert.equal(askedFor({ kind: 'session_email', token: TOKEN, sessionId: '00000000-0000-4000-8000-000000000001', what: 'deleted' }), null);
  assert.equal(linkAskedFor({ kind: 'quote_accept', token: TOKEN, option: 'z' }), null, 'only the option keys a coach can make');
  assert.equal(linkAskedFor({ kind: 'quote_accept', token: TOKEN }).option, 'main');
  assert.equal(linkAskedFor({ kind: 'quote_accept', token: TOKEN, option: 'c' }).option, 'c');
});

/** A stand-in for the server's database: rpc answers by name; from() reads the given rows. */
function fakeServer({ rpc = {}, rows = {} } = {}) {
  const calls = [];
  const q = (table) => {
    let list = [...(rows[table] || [])];
    const api = {
      select: () => api,
      update: (patch) => { calls.push(['update', table, patch]); return api; },
      eq: (k, v) => { list = list.filter((r) => r[k] === v); return api; },
      in: (k, vs) => { list = list.filter((r) => vs.includes(r[k])); return api; },
      maybeSingle: async () => ({ data: list[0] || null, error: null }),
      then: (res) => res({ data: list, error: null }),
    };
    return api;
  };
  return {
    calls,
    rpc: async (name, args) => { calls.push([name, args]); const f = rpc[name]; return f ? f(args) : { data: null, error: { code: 'PGRST202' } }; },
    from: q,
  };
}
const LIVE = { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' };

test('Send my new link: only for a link that has run out, only to the address on file, and once in 10 minutes', async () => {
  const sent = [];
  const send = async (_env, m) => { sent.push(m); return 'sent'; };
  const made = { status: 'made', token: 'b'.repeat(64), email: 'sam.now@example.invalid', kind: 'session', first_name: 'Sam', coach_first: 'Tim', coach_email: 'tim@example.invalid' };
  const api = oneClickApi({ server: fakeServer({ rpc: { link_renew: () => ({ data: made, error: null }) } }), env: LIVE, send, origin: 'https://portal.theclarityproject.co.uk' });
  assert.deepEqual(await api.renew({ token: TOKEN }), { status: 'sent' });
  assert.equal(sent[0].to, 'sam.now@example.invalid', 'the database\'s address, never one from the page');
  assert.equal(sent[0].doc.blocks.find((b) => b.type === 'button').href, `https://portal.theclarityproject.co.uk/l/${'b'.repeat(64)}`);
  const wait = oneClickApi({ server: fakeServer({ rpc: { link_renew: () => ({ data: { status: 'wait' }, error: null }) } }), env: LIVE, send });
  assert.deepEqual(await wait.renew({ token: TOKEN }), { status: 'recent' }, 'asked again within 10 minutes: nothing sent, and said so');
  assert.equal(sent.length, 1);
  const open = oneClickApi({ server: fakeServer({ rpc: { link_renew: () => ({ data: { status: 'open' }, error: null }) } }), env: LIVE, send });
  assert.deepEqual(await open.renew({ token: TOKEN }), { status: 'open' });
  const ended = oneClickApi({ server: fakeServer({ rpc: { link_renew: () => ({ data: { status: 'ended' }, error: null }) } }), env: LIVE, send });
  await assert.rejects(ended.renew({ token: TOKEN }), /can’t be renewed/);
  const pv = fakeServer({ rpc: { link_renew: () => ({ data: { ...made, link_id: 'l1' }, error: null }) } });
  const preview = oneClickApi({ server: pv, env: {}, send });
  assert.deepEqual(await preview.renew({ token: TOKEN }), { status: 'preview' }, 'off the live site nothing is emailed, and it says so');
  assert.ok(pv.calls.some(([n, t, patch]) => n === 'update' && t === 'one_click_links' && patch.renewed_at === null), 'the 10 minutes are let go');
  const failing = fakeServer({ rpc: { link_renew: () => ({ data: { ...made, link_id: 'l1' }, error: null }) } });
  await assert.rejects(oneClickApi({ server: failing, env: LIVE, send: async () => 'refused' }).renew({ token: TOKEN }), /didn’t send/, 'an email that didn\'t go is never "sent"');
  assert.ok(failing.calls.some(([n]) => n === 'update'));
  assert.equal(sent.length, 1);
});

test('fix round: an option keeps a longer first session; a settled or overdue invoice is never worded as due', async () => {
  const { invoiceShareText } = await import('../../src/lib/oneClick/share.js');
  const mixed = { ...T, blocks: [{ n: 1, minutes: 90 }, { n: 11, minutes: 60 }], quote: { choose: true, options: [{ key: 'b', months: 3, sessions: 6, totalMinor: 510000 }] } };
  assert.deepEqual(withOption(mixed, 'b').blocks, [{ n: 1, minutes: 90 }, { n: 5, minutes: 60 }]);
  const inv = { hosted_url: 'https://invoice.stripe.com/i/q', due_on: '2026-11-24', issued_on: '2026-11-10', status: 'sent' };
  assert.match(invoiceShareText(inv, { firstName: 'Dana', coachFirst: 'Alex', today: '2026-12-01' }), /It was due Tue 24 Nov\. Thanks, Alex$/);
  assert.match(invoiceShareText({ ...inv, due_on: '2026-12-14' }, { firstName: 'Dana', coachFirst: 'Alex', today: '2026-12-01' }), /It’s due Mon 14 Dec\./);
  assert.equal(invoiceShareText({ ...inv, status: 'paid' }, { firstName: 'Dana', coachFirst: 'Alex' }), 'https://invoice.stripe.com/i/q');
});

test('signing by link: the database signs; the refusal is its own words; the signed copy is emailed to the link\'s address', async () => {
  const sent = [];
  const server = fakeServer({
    rpc: {
      link_sign: () => ({ data: { signed_at: '2026-12-01T10:00:00Z', version_id: 'v1', self_funded: true }, error: null }),
      link_server_view: () => ({ data: { kind: 'agreement', state: 'open', email: 'sam@example.invalid', first_name: 'Sam', coach_id: 'c1', target_id: 'v1' }, error: null }),
      agreement_pdf_source: () => ({ data: { ok: false }, error: null }),
    },
    rows: { coaches: [{ id: 'c1', display_first_name: 'Tim', email: 'tim@example.invalid' }] },
  });
  const api = oneClickApi({ server, env: LIVE, send: async (_e, m) => { sent.push(m); return 'sent'; } });
  const out = await api.sign({ token: TOKEN, name: 'Sam Carter', image: PNG, typed: null, fingerprint: 'f'.repeat(64), startNow: false, choice: null });
  assert.deepEqual(out, { signedAt: '2026-12-01T10:00:00Z', versionId: 'v1', selfFunded: true, emailed: true });
  assert.equal(server.calls[0][0], 'link_sign');
  assert.equal(sent[0].to, 'sam@example.invalid');
  assert.equal(sent[0].doc.subject, 'Your signed coaching agreement');
  const refused = oneClickApi({ server: fakeServer({ rpc: { link_sign: () => ({ data: null, error: { code: 'CC409', message: 'This agreement is already signed.' } }) } }), env: LIVE });
  await assert.rejects(refused.sign({ token: TOKEN, name: 'Sam', image: PNG, fingerprint: 'f' }), /already signed/);
  const odd = oneClickApi({ server: fakeServer({ rpc: { link_sign: () => ({ data: null, error: { code: 'XX000', message: 'internal detail' } }) } }), env: LIVE });
  await assert.rejects(odd.sign({ token: TOKEN, name: 'Sam', image: PNG, fingerprint: 'f' }), (e) => !e.calm && !/internal/.test(e.message), 'nothing technical goes back');
});

test('Settle my first invoice: only once signed, only for a client who settles it themselves', async () => {
  const view = (target) => ({ link_server_view: () => ({ data: { kind: 'agreement', state: 'open', target_id: target }, error: null }) });
  const rows = { agreement_versions: [{ id: 'v-sent', status: 'sent', funded_by: null, terms: {} }, { id: 'v-org', status: 'signed', funded_by: 'Harbour', terms: {} }] };
  const unsigned = oneClickApi({ server: fakeServer({ rpc: view('v-sent'), rows }), env: LIVE, stripeFor: () => ({}) });
  await assert.rejects(unsigned.settle({ token: TOKEN }), /Sign your agreement first/);
  const funded = oneClickApi({ server: fakeServer({ rpc: view('v-org'), rows }), env: LIVE, stripeFor: () => ({}) });
  await assert.rejects(funded.settle({ token: TOKEN }), /nothing for you to settle/);
  const wrongKind = oneClickApi({ server: fakeServer({ rpc: { link_server_view: () => ({ data: { kind: 'book', state: 'open' }, error: null }) } }), env: LIVE });
  await assert.rejects(wrongKind.settle({ token: TOKEN }), /isn’t working/);
});

test('a session\'s calendar invite goes only from the live site, for the link\'s own client, once', async () => {
  const api = oneClickApi({ server: fakeServer({ rpc: { link_server_view: () => ({ data: { kind: 'book', state: 'open', profile_id: 'p1', email: 'sam@example.invalid' }, error: null }) } }), env: {} });
  assert.deepEqual(await api.sessionEmail({ token: TOKEN, sessionId: 's1', what: 'booked' }), { emailed: false }, 'off the live site');
  const other = oneClickApi({
    server: fakeServer({
      rpc: { link_server_view: () => ({ data: { kind: 'book', state: 'open', profile_id: 'p1', email: 'sam@example.invalid' }, error: null }) },
      rows: { coach_bookings: [{ id: 'b1', session_id: 's1', status: 'booked', profile_id: 'p-someone-else', item_id: 'i1', starts_at: '2099-01-01T10:00:00Z', ends_at: '2099-01-01T11:00:00Z', created_at: '2026-12-01T10:00:00Z' }] },
    }),
    env: LIVE,
  });
  assert.deepEqual(await other.sessionEmail({ token: TOKEN, sessionId: 's1', what: 'booked' }), { emailed: false }, 'another client\'s session: nothing');
});

test('the session\'s calendar invite and its cancellation: one event per session, a cancel removes it', async () => {
  const { sessionIcs, sequenceAt } = await import('../../src/lib/oneClick/ics.js');
  const base = { uid: '5eed0600-0005-4000-8000-000000000072', startsAt: '2026-12-10T16:00:00Z', endsAt: '2026-12-10T17:00:00Z', title: 'Coaching session with Tim',
    organizer: { name: 'Tim Dutton', email: 'tim@example.invalid' }, attendee: { name: 'Sam', email: 'sam@example.invalid' } };
  const invite = sessionIcs({ ...base, method: 'REQUEST', now: new Date('2026-12-01T10:00:00Z') });
  const cancel = sessionIcs({ ...base, method: 'CANCEL', now: new Date('2026-12-02T10:00:00Z') });
  assert.match(invite, /METHOD:REQUEST/);
  assert.match(cancel, /METHOD:CANCEL\r\n[\s\S]*STATUS:CANCELLED/);
  const uid = (x) => /UID:(.+)/.exec(x)[1];
  assert.equal(uid(invite), uid(cancel), 'the same event');
  assert.ok(Number(/SEQUENCE:(\d+)/.exec(cancel)[1]) > Number(/SEQUENCE:(\d+)/.exec(invite)[1]), 'a later change, a higher sequence');
  assert.match(invite, /ORGANIZER;CN=Tim Dutton:mailto:tim@example\.invalid/);
  assert.equal(sequenceAt(new Date('2026-01-01T00:00:00Z')), 0);
  assert.throws(() => sessionIcs({ ...base, method: 'PUBLISH' }));
  assert.throws(() => sessionIcs({ ...base, method: 'REQUEST', attendee: { email: 'not an email' } }));
});

test('every invoice\'s Stripe page offers bank transfer where Stripe gives bank details, and card always', async () => {
  const { BANK_TRANSFER } = await import('../../src/lib/billing/stripe.js');
  assert.deepEqual({ ...BANK_TRANSFER }, { GBP: 'gb_bank_transfer', USD: 'us_bank_transfer' });
});

test('074: an invoice shows Stripe\'s own number; an older one its CLARITY- number; a draft none', async () => {
  const { shownInvoiceNumber, INVOICE_NUMBER } = await import('../../src/lib/billing/money.js');
  assert.equal(shownInvoiceNumber({ stripe_number: 'CLARITY-0103', number: null }), 'CLARITY-0103');
  assert.equal(shownInvoiceNumber({ stripe_number: 'FZ9CD6XV-0102' }), 'FZ9CD6XV-0102');
  assert.equal(shownInvoiceNumber({ number: 1243 }), 'CLARITY-1243');
  assert.equal(shownInvoiceNumber({ number: null }), '');
  assert.equal(shownInvoiceNumber({ stripe_number: '<b>x</b>' }), '', 'never anything but Stripe\'s shape');
  assert.ok(!INVOICE_NUMBER.test('FZ9CD6XV-DRAFT'), 'a draft\'s placeholder is never a number');
  const { invoiceChange } = await import('../../src/lib/billing/stripeWebhook.js');
  const row = { id: 'i1', status: 'draft', stripe_updated_at: null, number: null, stripe_number: null, total_minor: 1000, currency: 'GBP' };
  const ch = invoiceChange({ type: 'invoice.finalized', created: 1764590000, data: { object: { object: 'invoice', id: 'in_1', status: 'open', number: 'CLARITY-0103', hosted_invoice_url: 'https://invoice.stripe.com/i/1' } } }, row);
  assert.equal(ch.invoice.stripe_number, 'CLARITY-0103', 'the webhook keeps Stripe\'s number if the Send didn\'t');
  const kept = invoiceChange({ type: 'invoice.paid', created: 1764590100, data: { object: { object: 'invoice', id: 'in_1', status: 'paid', number: 'CLARITY-0103', amount_paid: 1000, currency: 'gbp' } } }, { ...row, stripe_number: 'CLARITY-0103' });
  assert.equal(kept.invoice?.stripe_number, undefined, 'never written twice');
});

// B183 (NEXT.md 9 Dec 05:22 item 6 and 08:22; sweep slice 3, cycle 8, M58): the quote asks how the client settles,
// "In full, £16,606 (5% off)" or "12 monthly payments of …", picked, never typed, and the figure the client picks is the
// figure they sign and the first invoice: the quote, the Main points and the first invoice show one figure.
// Nathan Cole's quote as the sweep walked it: 18 sessions, £17,480, 12 equal monthly instalments, up front offered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { optionLine, optionsOf, payChoices, withOption } from '../../src/lib/agreements/quoteOptions.js';
import { agreementTotal, firstPayment, investmentWords } from '../../src/lib/agreements/settling.js';
import { linkApi } from '../../api/_routes/agreement-link.js';

const NATHAN = Object.freeze({
  kind: 'sessions', funder: 'self', fundedBy: null, place: 'either', rhythm: 'Every 2 weeks', startsOn: '2026-11-23', endsOn: '2027-07-23',
  currency: 'GBP', discounts: [], offerUpfront: true, choice: null, extrasOffered: [], extrasChosen: [], fullTerm: true,
  blocks: [{ n: 1, minutes: 90 }, { n: 17, minutes: 60 }], priceMode: 'total', totalMinor: 1748000, months: 12, settle: 'equal',
  clientName: 'Nathan Cole', clientFirst: 'Nathan', coachName: 'Alex Morgan', coachFirst: 'Alex', expiryDays: 30, dueDays: 14,
});
const pounds = (minor) => `£${(minor / 100).toLocaleString('en-GB', { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

test('the quote asks in full or monthly, in the decided words, and states no other figure', () => {
  const ways = payChoices(NATHAN);
  assert.deepEqual(ways.map((w) => w.label), ['In full, £16,606 (5% off)', '12 monthly payments of £1,456.66, with £1,456.74 for the first']);
  // The investment line is the count alone: the old "£17,480 in full" (which the agreement never signed) is gone.
  assert.equal(optionLine(optionsOf(NATHAN)[0], NATHAN), '18 sessions.');
});

test('each choice: the quoted figure equals the Main points figure equals the first invoice', () => {
  for (const w of payChoices(NATHAN)) {
    assert.equal(w.totalMinor, agreementTotal(NATHAN, w.value));
    assert.equal(w.firstMinor, firstPayment(NATHAN, w.value));
    // The Main points say the same total, and the figure on the quote is the one settled first.
    assert.ok(investmentWords(NATHAN, w.value).startsWith(pounds(w.totalMinor)), investmentWords(NATHAN, w.value));
    assert.ok(w.label.includes(pounds(w.firstMinor)), `${w.label} names ${pounds(w.firstMinor)}`);
  }
});

test('nothing to choose: funded by an organisation, up front switched off, or settled in full', () => {
  assert.deepEqual(payChoices({ ...NATHAN, funder: 'org' }), []);
  assert.deepEqual(payChoices({ ...NATHAN, offerUpfront: false }), []);
  assert.deepEqual(payChoices({ ...NATHAN, settle: 'full' }), []);
  // With nothing to choose the line keeps its figure, which is what's signed.
  assert.match(optionLine(optionsOf({ ...NATHAN, offerUpfront: false })[0], { ...NATHAN, offerUpfront: false }), /£17,480 in full/);
});

test('a retainer asks 6 months in full or the monthly fee', () => {
  const t = { ...NATHAN, kind: 'retainer', retainer: { feeMinor: 300000, sessions: 'Two a month' } };
  assert.deepEqual(payChoices(t).map((w) => w.label), ['6 months in full, £17,100 (5% off)', '£3,000/month']);
});

test('another option the coach offers is asked about with its own figures', () => {
  const t = { ...NATHAN, quote: { choose: true, options: [{ key: 'b', months: 6, sessions: 10, totalMinor: 960000 }] } };
  const ways = payChoices(withOption(t, 'b'));
  assert.equal(ways[0].label, 'In full, £9,120 (5% off)');
  assert.equal(ways[0].totalMinor, agreementTotal(withOption(t, 'b'), 'upfront'));
});

// The server's own accept (agreement-link.js linkApi.quoteAccept) with a stand-in database: whatever the client picks is
// what quote_accept is given, as the total and as the investment clause's words.
function fakeServer(terms) {
  const calls = [];
  const rows = {
    agreement_quotes: [{ id: 'q1', coach_id: 'c1', version_id: 'v1', agreement_id: 'a1', sent_at: '2026-11-20T08:00:00Z' }],
    agreement_versions: [{ id: 'v1', agreement_id: 'a1', coach_id: 'c1', overrides: {}, terms, funded_by: null }],
    agreements: [{ id: 'a1', profile_id: null }],
    coaches: [], agreement_clause_standards: [], client_profiles: [],
  };
  const chain = (table) => {
    const b = {};
    for (const m of ['select', 'eq', 'in', 'lte', 'or', 'order', 'limit', 'update']) b[m] = () => b;
    b.maybeSingle = async () => ({ data: (rows[table] || [])[0] || null, error: null });
    b.then = (ok, bad) => Promise.resolve({ data: rows[table] || [], error: null }).then(ok, bad);
    return b;
  };
  return {
    calls,
    from: chain,
    rpc: async (name, args) => {
      calls.push([name, args]);
      if (name === 'quote_open') return { data: { state: 'open', terms }, error: null };
      if (name === 'quote_accept') return { data: 'v1', error: null };
      return { data: null, error: null };
    },
  };
}

test('accepting signs exactly the figure picked on the quote, either way', async () => {
  for (const w of payChoices(NATHAN)) {
    const server = fakeServer(NATHAN);
    await linkApi({ server, env: {} }).quoteAccept({ token: 'a'.repeat(64), extras: [], choice: w.value, option: 'main' });
    const [, args] = server.calls.find(([n]) => n === 'quote_accept');
    assert.equal(args.p_choice, w.value);
    assert.equal(args.p_total_minor, w.totalMinor);
    const invest = args.p_clauses.find((c) => c.key === 'investment');
    const said = JSON.stringify(invest.paragraphs);
    assert.ok(said.includes(pounds(w.totalMinor)), `the investment clause names ${pounds(w.totalMinor)}`);
    if (w.value === 'plan') assert.ok(!said.includes('5% off'), 'monthly never says 5% off');
  }
});

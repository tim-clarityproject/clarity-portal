// Cycle 33, helper r2close (NEXT.md 10 Dec 09:22): the close page after Keep (B438), "Let … know" with Keep (B439),
// End today's check (answer 4e), the coach's zone question as one line at the top (B440), the currency line's reason
// (B441), a per-session agreement's missing price on the check (c27-agree, answer 4a) and the two help lines (answer 3).
// Invented people only: Dana Whitfield, Priya Shah in Toronto, Hannah Brooks, Harbour Rowing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const { closeChoices, endTodayCheck } = await import('../../src/lib/coach/closeEnd.js');
const { currencyChoice, currencyFullName, currencyLineWords, placeWords } = await import('../../src/lib/billing/invoiceCurrency.js');
const { checkLines, answer, SESSION_PRICE_MISSING } = await import('../../src/lib/agreements/questions.js');
const { checkTerms } = await import('../../src/lib/agreements/terms.js');
const { BOOKING_HELP } = await import('../../src/lib/coach/calendar.js');
const { EXPORT_HELP } = await import('../../src/lib/finance/exportYear.js');
const { HELP_KEYS } = await import('../../src/lib/hiddenHelp.js');
const { zoneQuestionWords } = await import('../../src/lib/time/travelZone.js');

const TODAY = '2026-12-10';
const booked = [{ id: 's1', profile_id: 'p', starts_at: '2026-12-15T10:00:00Z', minutes: 60 }, { id: 's2', profile_id: 'p', starts_at: '2026-12-29T10:00:00Z', minutes: 60 }];
const running = { agreement: { id: 'a1' }, end: '2027-03-01' };

// ---------------------------------------------------------------- B438, B439
test('B438: after Keep, the close page goes back to the client’s page, never to "When does it end?" again', () => {
  const src = read('src/pages/coach/ClosePage.jsx');
  const keep = src.slice(src.indexOf('const keepClient = async'), src.indexOf('return (', src.indexOf('const keepClient = async')));
  assert.match(keep, /navigate\(`\/coach\/clients\/\$\{profile\.id\}`\)/);
  // A refused save stays on the page with its line; only a kept one moves on.
  assert.match(keep, /if \(!\(await saveClose\(\{ ends_on: null \}, stays\)\)\) return;/);
});

test('B439, B484, B543: what the client hears sits right under Keep\'s two buttons, in the same card', () => {
  const src = read('src/pages/coach/ClosePage.jsx');
  const card = src.slice(src.indexOf('{planned && ('), src.indexOf('{!past && !planned && (facts.booked'));
  assert.match(card, /<Part title="Planned">/);
  const tick = card.indexOf('data-part="keep-tell"');
  const keep = card.indexOf('data-part="keep"');
  // B543 (NEXT.md 11 Dec 01:22 answer 4): the note moved under the two buttons, as Calendly shows the invitee's email.
  assert.ok(tick > 0 && keep > 0 && tick > keep, 'the words come after Keep');
  assert.ok(!/TextLink onClick=\{keepClient\}/.test(src), 'Keep is no longer a link inside the line above');
  assert.match(card, /<Button variant="outline" onClick=\{\(\) => keepClient\(false\)\}>\{`Keep \$\{first\} as a client`\}<\/Button>/);
  assert.match(card, /<Button variant="primary" onClick=\{\(\) => keepClient\(true\)\}>\{`Keep and tell \$\{first\}`\}<\/Button>/);
});

// ---------------------------------------------------------------- 09:22 answer 4e
test('End today has its check first when it cancels sessions or ends the agreement, in Stripe’s cancel-now form', () => {
  const facts = closeChoices({ first: 'Dana', booked, running, todayKey: TODAY });
  assert.deepEqual(endTodayCheck({ first: 'Dana', picked: 'today', facts }), { title: 'End Dana’s coaching today?', line: 'This ends Dana’s coaching today and lets Dana know.' });
  assert.equal(endTodayCheck({ first: 'Dana', picked: 'last', facts }), null, 'after the last session: no check, nothing goes today');
  const nothing = closeChoices({ first: 'Rhys', booked: [], running: null, todayKey: TODAY });
  assert.equal(endTodayCheck({ first: 'Rhys', picked: 'today', facts: nothing }), null, 'nothing booked or running: one press, with Undo');
  const onlyAgreement = closeChoices({ first: 'Rhys', booked: [], running, todayKey: TODAY });
  assert.equal(endTodayCheck({ first: 'Rhys', picked: 'today', facts: onlyAgreement }).line, 'This ends Rhys’ coaching today and lets Rhys know.');
  const src = read('src/pages/coach/ClosePage.jsx');
  assert.match(src, /if \(check && !checked\) \{ setChecking\(true\); return; \}/);
  assert.match(src, /<TextLink onClick=\{\(\) => setChecking\(false\)\}>Keep as a client<\/TextLink><Button variant="primary" onClick=\{\(\) => moveToPast\(\{ checked: true \}\)\}>End today<\/Button>/);
});

// ---------------------------------------------------------------- B440
test('B440: the coach’s zone question is one line at the top of the page, not a sheet in front of it', () => {
  const zq = read('src/components/ZoneQuestion.jsx');
  const coachAsk = zq.slice(zq.indexOf('export function CoachZoneAsk'));
  assert.match(coachAsk, /return <ZoneLine question=\{question\} onAnswer=\{answer\} \/>;/); // B464: the tick after Use it, no ×
  assert.ok(!/<ZoneQuestion /.test(coachAsk), 'the coach is never shown the sheet');
  const line = zq.slice(zq.indexOf('export function ZoneLine'), zq.indexOf('export function CoachZoneAsk'));
  assert.ok(!/Sheet|Modal|role="dialog"/.test(line), 'nothing over the page');
  const app = read('src/pages/coach/CoachApp.jsx');
  const main = app.slice(app.indexOf('<main ref={mainRef}'), app.indexOf('</main>', app.indexOf('<main ref={mainRef}')));
  assert.ok(main.indexOf('<CoachZoneQuestion />') > 0 && main.indexOf('<CoachZoneQuestion />') < main.indexOf('{pages}'), 'the line sits above the page, inside it');
  assert.equal(zoneQuestionWords({ zone: 'America/Chicago', inUse: 'Europe/London' }).line, 'You\'re on Chicago time.'); // B464
  const css = read('src/components/design/frame.css');
  assert.match(css, /\.ds-frame-root--focus \.ds-zone-line \{ display: none; \}/);
});

// ---------------------------------------------------------------- B441
test('B441: the currency line names the currency in full, with why ("as Priya is in Toronto")', () => {
  const priya = { id: 'p3', name: 'Priya Shah', time_zone: 'America/Toronto', city: 'Toronto', country: 'CA' };
  const c = currencyChoice({ kind: 'person', id: 'p3' }, { clients: [priya] });
  assert.equal(c.currency, 'CAD');
  assert.equal(currencyLineWords(c.currency, c.why), 'Currency: Canadian dollars (CAD), as Priya is in Toronto');
  // After a pick by hand: the currency alone.
  assert.equal(currencyLineWords('CAD'), 'Currency: Canadian dollars (CAD)');
  assert.equal(currencyLineWords('GBP'), 'Currency: British pounds (GBP)');
  assert.equal(currencyFullName('USD'), 'US dollars');
  // Where they are, in a few words: the city, the picked place, the country, the zone's city.
  assert.equal(placeWords({ time_zone_place: 'Dubuque, Iowa, US' }), 'Dubuque');
  assert.equal(placeWords({ country: 'US' }), 'the US');
  assert.equal(placeWords({ time_zone: 'America/Toronto' }), 'Toronto');
  // A billing currency says where it came from.
  const eng = { id: 'e1', profile_id: 'p3', currency: 'CAD', status: 'active', created_at: '2026-12-01' };
  assert.equal(currencyChoice({ kind: 'person', id: 'p3' }, { clients: [{ ...priya, city: null }], engagements: [eng] }).why, 'as on Priya’s engagement');
  assert.equal(currencyChoice({ kind: 'person', id: 'p3' }, { clients: [{ ...priya, currency: 'CAD' }] }).why, 'as on Priya’s earlier invoices');
  const funded = { ...eng, currency: null, organisation_id: 'o1' };
  const org = { id: 'o1', name: 'Harbour Rowing', currency: 'USD' };
  const k = { clients: [{ id: 'p3', name: 'Priya Shah' }], engagements: [funded], organisations: [org], orgBillingProfiles: [{ organisation_id: 'o1', currency: 'USD' }] };
  assert.equal(currencyChoice({ kind: 'person', id: 'p3' }, k).why, 'as Harbour Rowing funds Priya’s coaching');
  const src = read('src/pages/coach/financeParts.jsx');
  assert.match(src, /why=\{form\.currencyPicked \? null : form\.currencyWhy\}/);
  assert.match(src, /currencyPicked: true, currencyWhy: null/);
});

// ---------------------------------------------------------------- c27-agree
const perSession = (fee = null) => ({ kind: 'retainer', currency: 'GBP', coaching: 'Coaching, session by session', startsOn: '2026-12-14', noticeHours: 24, expiryDays: 30, retainer: { perSession: true, invoice: 'delivered', feeMinor: fee, sessions: 'Sessions of 60 minutes' } });

test('c27-agree: a per-session agreement with no price says "Add the price of a session." on its fee row, with the box', () => {
  const row = checkLines(perSession(), { first: 'Hannah' }).find((l) => l.key === 'fee');
  assert.equal(row.text, 'Add the price of a session.');
  assert.equal(row.missing, 'session-price');
  assert.equal(SESSION_PRICE_MISSING, 'Add the price of a session.');
  // The send is refused with the same words, so the press goes to the box.
  assert.equal(checkTerms(perSession())[0], SESSION_PRICE_MISSING);
  // Typed in place: the row says the price, and the send has nothing missing.
  const priced = answer(perSession(), 'fee', 15000, { first: 'Hannah' });
  assert.equal(Number(priced.retainer.feeMinor), 15000);
  const after = checkLines(priced, { first: 'Hannah' }).find((l) => l.key === 'fee');
  assert.ok(!after.missing && /£150/.test(after.text), after.text);
  assert.ok(!checkTerms(priced).includes(SESSION_PRICE_MISSING));
  const b = read('src/pages/coach/agreements/Builder.jsx');
  assert.match(b, /data-part="check-fee"/);
  assert.match(b, /if \(lines\[0\] === SESSION_PRICE_MISSING && isPerSession\(t\)\) \{/);
});

// ---------------------------------------------------------------- two help lines
const oneSentence = (s) => /^[^.?!]+[.?!]$/.test(s.trim()) && !/;/.test(s);

test('Two help lines: Settings › Booking, Add client and the exports say one sentence, the rest behind an ⓘ', () => {
  for (const [part, h] of Object.entries(BOOKING_HELP)) {
    assert.ok(oneSentence(h.line), `${part}: ${h.line}`);
    assert.ok(h.explain.title && (h.explain.lines || h.explain.terms), part);
    assert.ok(HELP_KEYS[h.helpKey], `${h.helpKey} is in HELP_KEYS`);
  }
  for (const key of ['finance-export', 'finance-year-export', 'coach-add-client']) assert.ok(HELP_KEYS[key], key);
  for (const h of Object.values(EXPORT_HELP)) assert.ok(h.title && h.terms.length >= 2);
  const booking = read('src/pages/coach/BookingSettings.jsx');
  assert.ok(!/bookingNote\.map/.test(booking), 'never two help lines in a row');
  assert.equal((booking.match(/<Help part="/g) || []).length, 3);
  assert.match(read('src/pages/coach/ClientPanels.jsx'), /<SentenceInfo explain=\{ADD_CLIENT_HELP\} helpKey="coach-add-client">Nothing is sent to them\.<\/SentenceInfo>/);
  assert.match(read('src/pages/coach/Finances.jsx'), /helpKey="finance-export">Every payment and refund in the period\.<\/SentenceInfo>/);
  assert.match(read('src/pages/coach/FinancesMore.jsx'), /helpKey="finance-year-export">Every invoice and payment in the year\.<\/SentenceInfo>/);
});

// Cycle 32, helper "items" (NEXT.md 10 Dec 02:22 and 00:22): B405, B400, B401, B391 and Book a call's refusal. The
// browser side is tests/coach/c32-items.mjs and c31-booking's `tabs` part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MOVED_ELSEWHERE, MOVED_ELSEWHERE_OTHER, RELOAD } from '../../src/lib/coach/movedElsewhere.js';
import { keepUndoes } from '../../src/lib/coach/closeEnd.js';
import { earlyEndCancelledEmail, keepWords } from '../../src/lib/email/agreementEmails.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { savedLine } from '../../src/lib/guest/straightIn.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('B405: a stale move is said on the sheet, "somewhere else", with Reload, never a toast tick', () => {
  assert.equal(MOVED_ELSEWHERE, 'This session was changed somewhere else.');
  assert.equal(MOVED_ELSEWHERE_OTHER, 'This event was changed somewhere else.');
  assert.equal(RELOAD, 'Reload');
  assert.doesNotMatch(MOVED_ELSEWHERE, /another tab/);
  const panels = src('src/pages/coach/calendarPanels.jsx');
  assert.match(panels, /cal\.run\(made\.plan, \{ onMoved: \(\) => setStale\(true\) \}\)/, 'the panel hears the refusal itself');
  assert.match(panels, /onClick=\{save\} disabled=\{stale\}>Save</, 'Save is off until reloaded');
  assert.match(panels, /<div ref=\{staleRef\} className="cc-stale" role="alert">/, 'the line sits at the sheet’s top');
  assert.match(panels, /onClick=\{reload\}>\{RELOAD\}/);
  assert.match(src('src/pages/coach/calendarParts.jsx'), /if \(onMoved\) onMoved\(\); else toast\.say\(/);
});

test('B400: the saved work is one line with its count, drawn open only', () => {
  assert.equal(savedLine(3), 'Saved from your links (3)');
  const tools = src('src/pages/coach/Tools.jsx');
  assert.match(tools, /aria-expanded=\{savedOpen\}/);
  assert.match(tools, /\{savedOpen && <Card label="Saved from your links"/, 'the rows are never drawn while it is closed');
  assert.doesNotMatch(tools, /useState\(true\);?\s*\/\/.*saved/i);
});

test('B401: the away line replaces "Times are in …", never beside it', () => {
  const wh = src('src/pages/coach/WeekHours.jsx');
  assert.match(wh, /\{away \? <p className="cc-note cc-wh-zone" data-hours-away>\{away\}<\/p>\s*: away === '' \? null : <p className="cc-note cc-wh-zone">\{WEEK_WORDS\.zone\(zoneLabel\)\}<\/p>\}/);
  const settings = src('src/pages/coach/Settings.jsx');
  assert.match(settings, /HOURS_NAMES\.workingLine, away\)/, 'the first block takes the away line');
  assert.match(settings, /HOURS_NAMES\.bookingLine, away \? '' : null\)/, 'the second says nothing of the zone while away');
  assert.doesNotMatch(settings, /\{away && <p className="cc-note" data-hours-away>/, 'no line above the label any more');
});

test('B391: Keep cancels only the early end the close set, and offers the tick only when the client was told', () => {
  const running = (ending_on, ending_by = 'coach') => ({ agreement: { id: 'a1', ending_on, ending_by }, end: ending_on });
  assert.deepEqual(keepUndoes({ running: running('2026-12-18'), close: { early_end_on: '2026-12-18', early_end_told: true }, planned: '2026-12-18' }), { agreementId: 'a1', endingOn: '2026-12-18', told: true });
  assert.deepEqual(keepUndoes({ running: running('2026-12-18'), close: { early_end_on: '2026-12-18', early_end_told: false }, planned: '2026-12-18' }), { agreementId: 'a1', endingOn: '2026-12-18', told: false });
  assert.deepEqual(keepUndoes({ running: running('2026-12-18'), close: {}, planned: '2026-12-18' }), { agreementId: 'a1', endingOn: '2026-12-18', told: false }, 'a close planned before 32: its own day');
  assert.equal(keepUndoes({ running: running('2026-12-11'), close: { early_end_on: '2026-12-18' }, planned: '2026-12-18' }), null, 'an early end set some other way is left alone');
  assert.equal(keepUndoes({ running: running(null, null), close: {}, planned: '2026-12-18' }), null, 'no early end');
  assert.equal(keepUndoes({ running: null, close: {}, planned: '2026-12-18' }), null);
  assert.equal(keepUndoes({ running: running('2026-12-18'), close: {}, planned: null }), null, 'nothing planned, nothing to keep');
});

test('B391: Tim’s words, on the page and in the email', () => {
  assert.equal(keepWords('Fri 18 Dec'), 'Your coaching carries on as before. The early end on Fri 18 Dec is cancelled.');
  const doc = earlyEndCancelledEmail({ firstName: 'Ellis', coachFirst: 'Rowan', endWords: 'Fri 18 Dec 2026' });
  const { subject, text } = renderEmail(doc);
  assert.equal(subject, 'Your coaching carries on');
  assert.match(text, /Your coaching carries on as before\. The early end on Fri 18 Dec 2026 is cancelled\./);
  assert.throws(() => earlyEndCancelledEmail({ firstName: 'Ellis', coachFirst: 'Rowan', endWords: '' }));
  const route = src('api/_routes/coach-agreements.js');
  assert.match(route, /k === 'cancel_early_end' && b\.keep === true \? \{ keep: true, tell: b\.tell === true \}/, 'the server takes keep and tell');
  assert.match(route, /const told = asked\.tell && profile\?\.email \? await mail\(profile\.email, earlyEndCancelledEmail\(/, 'sent only when told');
  assert.match(src('src/lib/agreements/askClient.js'), /'cancel-early-end', \{ agreementId: b\.agreementId, \.\.\.\(b\.keep === true \? \{ keep: true, tell: b\.tell === true \} : \{\}\) \}/);
  const page = src('src/pages/coach/ClosePage.jsx');
  assert.match(page, /tell: undoes\.told && tellKeep/);
  // B484 (cycle 37): told of the early end, two buttons replace the tick; not told, the one Keep.
  assert.match(page, /\{undoes\?\.told \? \(/, 'the two buttons only when they were told');
});

test('Book a call: "Choose who it’s with" under its own box, brought into view with the box focused', () => {
  const s = src('src/pages/coach/BookCall.jsx');
  assert.match(s, /export const WHO_MISSING = 'Choose who it’s with to carry on\.';/);
  // Inside the Who field: straight after its box, before the field closes (B503, cycle 37, adds the pause line after it).
  assert.match(s, /<Dropdown label="Who is it with\?"[^\n]*\/>\n\s*\{whoMissing > 0 && !d\.who && <p className="cc-problem" role="alert">\{WHO_MISSING\}<\/p>\}\n/, 'inside the Who field');
  assert.match(s, /useRefusalInView\(whoMissing \|\| null\);/);
});

test('00:22 answer 5: a copied link reads "Link copied …"; an emailed one keeps "Sent …"', async () => {
  const { partnerStatusLine } = await import('../../src/pages/coach/partnerLines.js');
  const now = new Date('2026-12-10T12:00:00Z');
  // The day in the list's own words ("today", "yesterday", "Wed 9 Dec"), as "Sent today" (132).
  const day = /(today|yesterday|\w{3} \d{1,2} \w{3}( \d{4})?)/.source;
  assert.match(partnerStatusLine({ status: 'invited', created_at: '2026-12-09 10:00:00', emailed_at: null }, now), new RegExp(`^Link copied ${day}, not started yet\\. Works until Fri 8 Jan( 2027)?\\.$`));
  assert.match(partnerStatusLine({ status: 'invited', created_at: '2026-12-09 10:00:00', emailed_at: '2026-12-09 10:05:00' }, now), new RegExp(`^Sent ${day}, not started yet\\. Works until Fri 8 Jan( 2027)?\\.$`));
});

test('00:22 answer 10: one night time on several days names the days; different times keep 22:22’s form', async () => {
  const { nightAsk, nightDays } = await import('../../src/lib/coach/calendar.js');
  const UK = 'Europe/London'; const CHI = 'America/Chicago';
  const marcus = [{ name: 'Marcus Webb', zone: CHI }];
  const both = nightAsk([new Date('2026-12-11T10:00:00Z'), new Date('2026-12-10T10:00:00Z')], { coachZone: UK, people: marcus });
  assert.equal(both.words, '4:00 am on Thu 10 and Fri 11 Dec is night for Marcus in Chicago. Send them anyway?');
  const differ = nightAsk([new Date('2026-12-11T09:00:00Z'), new Date('2026-12-12T10:30:00Z')], { coachZone: UK, people: marcus });
  assert.equal(differ.words, '3:00 am and 4:30 am are night for Marcus in Chicago. Send them anyway?');
  assert.equal(nightAsk([new Date('2026-12-11T09:00:00Z')], { coachZone: UK, people: marcus }).words, '3:00 am is night for Marcus in Chicago. Send it anyway?');
  // The reader's own 24-hour clock in the UK.
  assert.equal(nightAsk([new Date('2026-12-10T23:00:00Z'), new Date('2026-12-11T23:00:00Z')], { coachZone: CHI, people: [{ name: 'Sam Carter', zone: UK }] }).words, '23:00 on Thu 10 and Fri 11 Dec is night for Sam in UK. Send them anyway?');
  assert.equal(nightDays(['2026-12-31', '2027-01-01'], '2026-12-10'), 'Thu 31 Dec and Fri 1 Jan 2027');
  assert.equal(nightDays(['2026-12-10', '2026-12-11', '2026-12-12'], '2026-12-10'), 'Thu 10, Fri 11 and Sat 12 Dec');
});

test('00:22 answer 11: "Password set Tue 8 Dec. Authenticator not on yet."', async () => {
  const { inviteStateWords } = await import('../../src/lib/coach/model.js');
  assert.equal(inviteStateWords({ invited_at: 'x', agreed_at: 'y' }, () => '2026-12-08', '2026-12-10'), 'Password set Tue 8 Dec. Authenticator not on yet.');
});

// Cycle 27, client (NEXT.md 9 Dec 16:22): B154 Plan my day again, B284 a note opened from the history search lands on
// it, B285 the empty search's hint and the funder's invoices, B283 the pinned notes, B289 Leads' duplicate hint.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clientHistory, emptyHistoryHint, historyInvoices, searchHistory } from '../../src/lib/coach/clientSearch.js';
import { centreBy, markSpan, settled } from '../../src/lib/coach/landOnNote.js';
import { noteTitle, notesPinnedFirst, PIN_REFUSED } from '../../src/lib/coach/pinnedNotes.js';
import { alreadyALead, alreadyALeadWords } from '../../src/lib/coach/crm.js';
import { planChanges, replanOffered, todaysPicks } from '../../src/lib/coach/day.js';
import { COACH_TODAY } from '../../src/content/pageLines/coach.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const TODAY = '2026-12-09';

// ---------------------------------------------------------------- B154
test('B154: "Plan my day again" once the day has started, until it is closed, never beside Plan my day', () => {
  assert.equal(COACH_TODAY.replan, 'Plan my day again');
  assert.equal(replanOffered({ day: null, offer: 'plan' }), false);
  assert.equal(replanOffered({ day: { planned_at: null }, offer: null }), false);
  assert.equal(replanOffered({ day: { planned_at: '2026-12-09T07:50:00Z' }, offer: null }), true);
  assert.equal(replanOffered({ day: { planned_at: '2026-12-09T07:50:00Z' }, offer: 'close' }), true, 'beside Close my day in the evening too');
  assert.equal(replanOffered({ day: { planned_at: '2026-12-09T07:50:00Z', closed_at: '2026-12-09T18:00:00Z' }, offer: null }), false);
});

test('B154: today\'s picks are kept for planning again, and unticking one moves it to tomorrow', () => {
  const todos = [
    { id: 'a', title: 'Book trains', planned_on: TODAY, first_planned_on: TODAY, planned_time: '11:45' },
    // On today from an earlier day: once the day is planned (todaysPicks is read only then) it was kept for today, so it's
    // one of today's picks and never carried over again (B519, cycle 38; S37-2). One still on its earlier day is step 1's.
    { id: 'b', title: 'Chase the invoice', planned_on: TODAY, first_planned_on: '2026-12-08' },
    { id: 'e', title: 'Call the venue', planned_on: '2026-12-08', first_planned_on: '2026-12-08' },
    { id: 'c', title: 'Order books', planned_on: '2026-12-11' }, // still ahead: step 2's own list
    { id: 'd', title: 'Done already', planned_on: TODAY, done_at: '2026-12-09T09:00:00Z' },
  ];
  assert.deepEqual(todaysPicks(todos, TODAY).map((t) => t.id).sort(), ['a', 'b']);
  const kept = planChanges({ todos, keep: {}, picked: {}, times: {}, todayKey: TODAY });
  assert.ok(kept.work.some((t) => t.id === 'a' && t.planned_time === '11:45'), 'kept as it was, its time too');
  const off = planChanges({ todos, keep: { a: false }, picked: {}, times: {}, todayKey: TODAY });
  assert.equal(off.todos.find((t) => t.id === 'a').planned_on, '2026-12-10');
});

test('B154: Today offers it, and Plan my day lists today\'s picks first when planning again', () => {
  const today = read('src/pages/coach/Today.jsx');
  assert.match(today, /replanOffered\(\{ day, offer \}\)/);
  assert.match(today, /COACH_TODAY\.replan/);
  const parts = read('src/pages/coach/todayParts.jsx');
  assert.match(parts, /aria-label="Already on today"/);
  assert.match(parts, /todaysPicks\(todos, todayKey\)/);
});

// ---------------------------------------------------------------- B284
test('B284: the note is scrolled to only once its place has held still, into the middle, its words marked', () => {
  assert.equal(settled([10, 20, 30, 40, 50, 60]), false);
  assert.equal(settled([917, 917, 917, 917, 917]), false, 'five frames are not yet six');
  assert.equal(settled([600, 917, 917.2, 917, 917.1, 917, 917]), true);
  assert.equal(centreBy(917, 60, 844), 917 + 30 - 422);
  assert.deepEqual(markSpan('Mentioned Siobhán wants the regatta board pack early', 'regatta'), { start: 28, end: 35 });
  assert.deepEqual(markSpan('A short note', 'nothing here'), { start: 0, end: 12 });
  const page = read('src/pages/coach/ClientPage.jsx');
  assert.match(page, /landOnNote\(`cc-note-\$\{open\.id\}`, words\)/);
  assert.doesNotMatch(page, /el\.scrollIntoView\(\{ block: 'center' \}\)/, 'never scrolled before the page settles');
});

// ---------------------------------------------------------------- B285
test('B285: the empty search never suggests the kind just searched', () => {
  assert.equal(emptyHistoryHint('invoice'), 'Try a word you wrote, or a kind of thing such as summary or note.');
  assert.equal(emptyHistoryHint('invoices'), 'Try a word you wrote, or a kind of thing such as summary or note.');
  assert.equal(emptyHistoryHint('regata'), 'Try a word you wrote, or a kind of thing such as invoice or summary.');
  assert.equal(emptyHistoryHint('summary'), 'Try a word you wrote, or a kind of thing such as invoice or note.');
  assert.doesNotMatch(read('src/pages/coach/ClientPage.jsx'), /such as invoice or summary\.<\/p>/);
});

test('B285: the funding organisation\'s invoices for this client are searched, never another client\'s', () => {
  const org = { id: 'org-t', name: 'Tessaline Partners' };
  const engagements = [
    { id: 'e-ellis', profile_id: 'ellis', funded_by: 'Tessaline Partners' }, // an older engagement: funded by its name
    { id: 'e-priya', profile_id: 'priya', organisation_id: 'org-t' },
  ];
  const agreements = [{ id: 'ag-priya', profile_id: 'priya' }, { id: 'ag-org', organisation_id: 'org-t', profile_id: null }];
  const invoices = [
    { id: 'own', profile_id: 'ellis', status: 'paid', total_minor: 1000, issued_on: '2026-09-01' },
    { id: 'org-wide', organisation_id: 'org-t', settles_to: 'organisation', status: 'sent', total_minor: 1290000, issued_on: '2026-10-31', lines: [{ description: 'Leadership coaching for Tessaline Partners, October' }] },
    { id: 'org-ellis', organisation_id: 'org-t', settles_to: 'organisation', engagement_id: 'e-ellis', status: 'paid' },
    { id: 'org-priya-eng', organisation_id: 'org-t', settles_to: 'organisation', engagement_id: 'e-priya', status: 'paid' },
    { id: 'org-priya-ag', organisation_id: 'org-t', settles_to: 'organisation', agreement_id: 'ag-priya', status: 'paid' },
    { id: 'org-under-ag', organisation_id: 'org-t', settles_to: 'organisation', agreement_id: 'ag-org', status: 'paid' },
    { id: 'other-org', organisation_id: 'org-x', settles_to: 'organisation', status: 'paid' },
    { id: 'priya-own', profile_id: 'priya', organisation_id: 'org-t', settles_to: 'client' },
    // NEXT.md 9 Dec 18:22 answer 4: an organisation's invoice whose line names Ellis is in his history; one naming nobody isn't.
    { id: 'org-names-ellis', organisation_id: 'org-t', settles_to: 'organisation', agreement_id: 'ag-org', status: 'sent', total_minor: 15000, issued_on: '2026-11-30', lines: [{ description: 'Ellis Grant: Coaching session, Tue 24 Nov 2026' }] },
  ];
  const got = historyInvoices({ profileId: 'ellis', invoices, agreements, engagements, organisations: [org], clientName: 'Ellis Grant' });
  assert.deepEqual(got.map((i) => i.id).sort(), ['org-ellis', 'org-names-ellis', 'own'], 'org-wide and org-under-ag name nobody: the organisation’s page only');
  assert.equal(got.find((i) => i.id === 'org-names-ellis').funderName, 'Tessaline Partners');
  assert.equal(got.find((i) => i.id === 'own').funderName, undefined);
  // A client nobody funds gets their own only.
  assert.deepEqual(historyInvoices({ profileId: 'sam', invoices: [...invoices, { id: 'sam', profile_id: 'sam' }], agreements, engagements, organisations: [org] }).map((i) => i.id), ['sam']);

  const items = clientHistory({ profileId: 'ellis', invoices: got, zone: 'Europe/London', todayKey: TODAY });
  const org1 = items.find((i) => i.open.id === 'org-names-ellis');
  assert.match(org1.body, /^To Tessaline Partners, Sent, /);
  const found = searchHistory(items, 'invoice', { todayKey: TODAY });
  assert.ok(found.some((r) => r.open.id === 'org-names-ellis' && /^Invoice to Tessaline Partners, /.test(r.kindLine)), '"invoice" finds the organisation\'s invoice, named for who it went to');
  assert.ok(found.some((r) => r.open.id === 'own' && /^Invoice, /.test(r.kindLine)));
  assert.ok(searchHistory(items, 'tessaline', { todayKey: TODAY }).some((r) => r.open.id === 'org-names-ellis'));
});

// ---------------------------------------------------------------- B283
test('B283: pinned notes head the list with their day; a fourth pin is a calm line with no tick', () => {
  const notes = [
    { id: 1, noted_on: '2026-12-09', pinned: false },
    { id: 2, noted_on: '2026-12-08', pinned: true },
    { id: 3, noted_on: '2026-12-07', pinned: false },
    { id: 4, noted_on: '2026-12-01', pinned: true },
  ];
  assert.deepEqual(notesPinnedFirst(notes).map((n) => n.id), [2, 4, 1, 3]);
  assert.equal(noteTitle(notes[1], 'Tue 8 Dec'), 'Pinned · Tue 8 Dec');
  assert.equal(noteTitle(notes[0], 'Wed 9 Dec'), 'Wed 9 Dec');
  assert.equal(PIN_REFUSED, 'Up to 3 notes can be pinned. Unpin one first.');
  const page = read('src/pages/coach/ClientPage.jsx');
  assert.match(page, /toast\.say\(PIN_REFUSED\)/);
  assert.match(page, /notesPinnedFirst\(notes\)\.map/);
  const toast = read('src/components/design/Toast.jsx');
  assert.match(toast, /say: \(message\) => (open|submit)\(\{ kind: 'note', message \}/); // submit since B545 (toastQueue.js)
  assert.match(toast, /toast\.kind !== 'error' && toast\.kind !== 'note' && <Tick \/>/);
});

// ---------------------------------------------------------------- B289
test('B289: Quick add names a lead already there, accents and case forgiven, and still allows the add', () => {
  const leads = [
    { id: 'amelia', name: 'Amelia Hart', email: 'amelia@wexley.example', first_name: 'Amelia', last_name: 'Hart' },
    { id: 'chris', name: 'Chris Doyle' },
    { id: 'gone', name: 'Nadia Cole', merged_into: 'x' },
    { id: 'won', name: 'Robin Ash', won_at: '2026-11-01' },
    { id: 'org', name: 'Wexley Ashby LLP' },
  ];
  assert.equal(alreadyALead('Amélia Hart, Wexley Ashby', leads)?.id, 'amelia');
  assert.equal(alreadyALead('  amelia   HART ', leads)?.id, 'amelia');
  assert.equal(alreadyALead('Christopher Doyle', leads)?.id, 'chris');
  assert.equal(alreadyALead('Someone amelia@wexley.example', leads)?.id, 'amelia');
  assert.equal(alreadyALead('Amy Hart', leads), null);
  assert.equal(alreadyALead('Nadia Cole', leads), null, 'a merged lead is gone');
  assert.equal(alreadyALead('Robin Ash', leads), null, 'a won lead is a client now');
  assert.equal(alreadyALead('A', leads), null);
  assert.deepEqual(alreadyALeadWords(leads[0]), { line: 'Amelia Hart is already a lead.', open: 'Open Amelia' });
  const page = read('src/pages/coach/Leads.jsx');
  assert.match(page, /alreadyALead\(name, all\)/);
  assert.match(page, /onAdd=\{async \(name\) => \{ await actions\.add/, 'the add itself is unchanged');
});

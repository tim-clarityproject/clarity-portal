// Cycle 36, helper "book": B490 (a client can't move a session into a pause; migration 198) and B491 (a workshop's
// words: its typed place carried into the agreement, never "By phone", "A workshop" for one person, and a self-funded
// client never "funded by" themselves). The browser check is tests/c36/book.mjs (run-suites: c36-book).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as form from '../../src/lib/coach/engagementForm.js';
import { carryInto, WORKSHOP_NAME } from '../../src/lib/agreements/fromEngagement.js';
import * as q from '../../src/lib/agreements/questions.js';
import { mainPoints, buildClauses } from '../../src/lib/agreements/clauses.js';
import { blankTerms, forClient, FUNDED_PARTS, oneoffWhere } from '../../src/lib/agreements/terms.js';
import { pausedBookingLine, pauseOf } from '../../src/lib/coaching/pausedBooking.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const TODAY = '2026-12-10';
const workshop = (over = {}) => ({ id: 'e1', kind: 'workshop', status: 'active', starts_on: '2027-02-04', default_minutes: 180, place_kind: 'in_person', place: 'Lakeshore Rowing Club, Chicago', name: '', currency: 'GBP', price_minor: 480000, invoicing: 'up_front', ...over });
const carried = (engagement, funder = 'self') => carryInto(blankTerms('oneoff'), { engagement, profile: { time_zone: 'Europe/London' }, funder, today: TODAY });

// ---------------------------------------------------------------- B490

test('B490: 198 refuses a client move into a pause in both move functions, before a late move is asked, and records itself', () => {
  const sql = read('supabase/migrations/198_no_client_move_into_a_pause.sql');
  for (const fn of ['my_session_move', 'link_move']) {
    const body = sql.slice(sql.indexOf(`create or replace function public.${fn}(`));
    const end = body.indexOf('\n$$;');
    const own = body.slice(0, end);
    assert.match(own, /_client_pause_at\(m\.profile_id, m\.coach_id, p_start\) is not null then\s+return jsonb_build_object\('status', 'paused'/, `${fn} refuses with paused`);
    assert.ok(own.indexOf("'paused'") < own.indexOf("'late', true"), `${fn}: the pause is said before a late move is asked about`);
  }
  assert.match(sql, /create or replace function public\.link_pause\(p_token text\)/);
  assert.match(sql, /grant execute on function public\.link_pause\(text\) to anon, authenticated;/);
  assert.match(sql.trim(), /select public\.record_migration\(198, '198_no_client_move_into_a_pause'\);$/);
  assert.doesNotMatch(sql, /booking_move\b.*_client_pause/, 'the coach\'s own moves are untouched');
});

test('B490: My coaching and the session link say the paused line on Move, and answer a refused move with it', () => {
  const mine = read('src/pages/coaching/CoachingSessions.jsx');
  assert.match(mine, /next\.kind === 'move'[\s\S]{0,300}loadMyBookingInfo\(\)/, 'Move asks whether coaching is paused');
  assert.match(mine, /if \(status === 'paused'\) \{\s+const p = pauseOf\(answer\.data\);/, 'a refused move names the pause');
  assert.match(mine, /mode\.kind === 'move' && !closed && <Button/, 'an open-ended pause leaves no Move button');
  const link = read('src/pages/oneClick/OneClickPage.jsx');
  assert.match(link, /pauseByLink\(token\)/);
  assert.match(link, /if \(st === 'paused'\) \{/);
  assert.match(read('src/lib/oneClick/asks.js'), /export const pauseByLink = \(token\) => supabase\.rpc\('link_pause'/);
  // The words are B467's own.
  assert.deepEqual(pauseOf({ paused: { from: '2026-12-09', to: '2026-12-17' } }), { from: '2026-12-09', to: '2026-12-17' });
  assert.equal(pauseOf({ paused: null }), null);
  assert.equal(pauseOf({ status: 'paused', paused_from: '2026-12-09', paused_to: null }).to, null);
  assert.equal(pausedBookingLine({ to: '2026-12-17', coach: 'Alex Morgan', today: TODAY }), 'Coaching is paused until Thu 17 Dec. Ask Alex if you’d like a session before then.');
  assert.equal(pausedBookingLine({ to: null, coach: 'Alex Morgan', today: TODAY }), 'Coaching is paused. Ask Alex if you’d like a session.');
});

test('B490: 198 has its go-live note and its unticked line', () => {
  assert.match(read('docs/rules/go-live.md'), /198_no_client_move_into_a_pause\.sql/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 198 \| `198_no_client_move_into_a_pause` \|[^\n]*\| ☐ \| ☐ \|/);
});

// ---------------------------------------------------------------- B491

test('B491: a workshop is offered Zoom or In person, never By phone; a phone pick goes back to Zoom when the kind becomes a workshop', () => {
  assert.deepEqual(form.placeAsks('workshop').map((p) => p.value), ['zoom', 'in_person']);
  assert.deepEqual(form.placeAsks('sessions').map((p) => p.value), ['zoom', 'phone', 'in_person']);
  const d = { kind: 'sessions', placeKind: 'phone', place: '+44 7700 900123', whoCalls: 'client' };
  assert.deepEqual(form.keepPriceUnit(d, { kind: 'workshop' }).placeKind, 'zoom');
  assert.equal(form.keepPriceUnit(d, { kind: 'workshop' }).place, '');
  assert.equal(form.keepPriceUnit({ ...d, placeKind: 'in_person', place: 'The boathouse' }, { kind: 'workshop' }).placeKind, undefined, 'in person stays');
  assert.match(read('src/pages/coach/engagementParts.jsx'), /options=\{placeAsks\(draft\.kind\)\}/);
});

test('B491: a workshop’s typed place is carried into the agreement: the check, Main points and The work', () => {
  const t = carried(workshop());
  assert.equal(t.oneoff.place, 'inperson');
  assert.equal(t.oneoff.where, 'Lakeshore Rowing Club, Chicago');
  assert.equal(oneoffWhere(t), 'In person at Lakeshore Rowing Club, Chicago');
  const when = q.checkLines(t, { first: 'Marisol', coachFirst: 'Alex', today: TODAY }).find((l) => l.key === 'when');
  assert.match(when.text, /^On Thu 4 Feb 2027, in person at Lakeshore Rowing Club, Chicago/);
  assert.equal(mainPoints(t, { seesMoney: false }).find((r) => r.label === 'Where').value, 'In person at Lakeshore Rowing Club, Chicago');
  assert.match(buildClauses(t)[0].paragraphs[0].text, /, on Thu 4 Feb 2027, in person at Lakeshore Rowing Club, Chicago\.$/);
  // On Zoom there's no place; in person with nothing typed is "In person".
  const zoom = carried(workshop({ place_kind: 'zoom', place: null }));
  assert.equal(zoom.oneoff.where, null);
  assert.equal(oneoffWhere(zoom), 'On Zoom');
  assert.equal(oneoffWhere(carried(workshop({ place: '  ' }))), 'In person');
  // A funded reader keeps it (the day, the place and where; never the money), as 198's _funded_oneoff does.
  assert.deepEqual(FUNDED_PARTS.oneoff, ['on', 'place', 'where']);
  const funded = forClient({ ...t, fundedBy: 'Lakeshore Rowing' }, { funded: true });
  assert.deepEqual(funded.oneoff, { on: '2027-02-04', place: 'inperson', where: 'Lakeshore Rowing Club, Chicago' });
});

test('B491: a workshop with no name for one client is "A workshop", never "A team workshop"', () => {
  assert.equal(WORKSHOP_NAME, 'A workshop');
  assert.equal(carried(workshop()).work, 'A workshop');
  assert.equal(carried(workshop({ name: 'Leading under pressure' })).work, 'Leading under pressure');
  assert.doesNotMatch(read('src/lib/agreements/fromEngagement.js'), /'A team workshop'/);
});

test('B491: a self-funded client is "self-funded", never "funded by" themselves; an organisation still funds', () => {
  const self = { ...blankTerms('sessions'), funder: 'self' };
  const who = q.checkLines(self, { first: 'Dana', coachFirst: 'Alex', today: TODAY }).find((l) => l.key === 'who');
  assert.equal(who.text, 'Coached by Alex, self-funded');
  const org = { ...blankTerms('sessions'), funder: 'org', fundedBy: 'Lakeshore Rowing', orgName: 'Lakeshore Rowing' };
  assert.match(q.checkLines(org, { first: 'Marisol', coachFirst: 'Alex', today: TODAY }).find((l) => l.key === 'who').text, /^Coached by Alex, funded by Lakeshore Rowing/);
});

// ---------------------------------------------------------------- B495

test('B495: the chevron measurer reads a chevron only once it stands still, and again if it moved while read', () => {
  const m = read('tests/phase5/chevrons.mjs');
  // Brought into view only when it isn't wholly on the screen (centring one already in view scrolled a panel holding an
  // open list, which scrolled back a frame later).
  assert.match(m, /if \(pre\.top < 0 \|\| pre\.left < 0 \|\| pre\.bottom > window\.innerHeight \|\| pre\.right > window\.innerWidth\) chev\.scrollIntoView/);
  // Transitions round it finished, then its box the same for 2 frames, before it's read.
  assert.match(m, /async function standStill\(n\)/);
  assert.match(m, /document\.getAnimations\(\)\.filter/);
  assert.match(m, /const still = await page\.evaluate\(standStill, i\);/);
  // Its box looked at again after its pixels: moved means read again, up to 3 times.
  assert.match(m, /if \(await page\.evaluate\(boxNow, i\) !== still\) return 'moved';/);
  assert.match(m, /for \(let tries = 0; tries < 3 && got === 'moved'; tries \+= 1\) got = await measureOne\(i, tries === 2\);/);
});

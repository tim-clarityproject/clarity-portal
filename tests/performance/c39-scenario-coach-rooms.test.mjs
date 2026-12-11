// B530 (cycle 39; NEXT.md 11 Dec 01:22 and 03:22 answer 8): each scenario worker has a coach of its own, so no two
// workers share a calendar or a day's call limit (booking-0163, 0171 and 0184 found Thu 10 Dec filled by other workers'
// sessions in cycle 38's full set). And B535: c35-book's C15 starts Chloe's pause on the coach's day, not London's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roomSql, roomEmail } from '../scenarios/lib/coach-rooms.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('a room is its own coach: its own sign-in, coach row and copies of Alex Morgan\'s set-up, never his practice', () => {
  const a = roomSql(1);
  const b = roomSql(2);
  assert.notEqual(a, b);
  assert.equal(roomEmail(3), 'scen-coach-3@example.com');
  assert.match(a, /scen-coach-1@example\.com/);
  assert.match(a, /md5\('scen-coachrow-room-1'\)::uuid/);
  for (const t of ['auth.users', 'public.profiles', 'public.person_settings', 'public.coaches', 'public.coach_authenticators',
    'public.coach_recovery_codes', 'public.signatures', 'public.coach_settings', 'public.coach_call_types', 'public.coach_away',
    'public.finance_settings', 'public.coach_lead_stages', 'public.coach_todo_lists', 'public.coach_leads']) {
    assert.match(a, new RegExp(`insert into ${t.replace('.', '\\.')}\\b`), t);
  }
  // Nothing of his practice: no clients, sessions, calendar items, invoices or agreements are copied, and the practice's
  // packages are read by every owner, so they aren't copied either.
  for (const t of ['client_profiles', 'coach_sessions', 'coach_cal_items', 'invoices', 'agreements', 'pricing_packages']) {
    assert.doesNotMatch(a, new RegExp(`insert into public\\.${t}\\b`), t);
  }
  // Safe to run twice; made after Alex's, so "the owner" picked by age stays him.
  assert.equal((a.match(/insert into/g) || []).length, (a.match(/on conflict/g) || []).length);
  assert.match(a, /'created_at', t\.created_at \+ interval '1 minutes'/);
  assert.match(a, /'role'|jsonb_populate_record\(null::public\.coaches/);
  assert.throws(() => roomSql(0));
});

test('the runner signs each worker in as its own room unless told --one-coach, and stand-in.mjs passes that on', () => {
  const run = read('../scenarios/run.mjs');
  assert.match(run, /makeRoom\(api, w \+ 1\)/);
  assert.match(run, /session\(api, email\)/);
  assert.doesNotMatch(run, /ses = await session\(api\);/);
  assert.match(run, /flag\('one-coach'\)/);
  assert.match(read('../scenarios/stand-in.mjs'), /'--one-coach'/);
});

test('the drivers keep what they make once per stand-in per coach too (leads, the Family calendar, the notices set-up)', () => {
  assert.match(read('../scenarios/drivers/next/todo.mjs'), /const k = `\$\{api\}\|\$\{coach\}`/);
  assert.match(read('../scenarios/drivers/next/todo.mjs'), /aLead\(rest, api, state\.coach\?\.id\)/);
  assert.match(read('../scenarios/drivers/next/booking.mjs'), /const k = `\$\{api\}\|\$\{coachId\}`/);
  assert.match(read('../scenarios/drivers/next/notices.mjs'), /readyFor\.get\(coachId\)/);
});

test('B535: c35-book moves Chloe\'s pause to start on the coach\'s day (195: a pause runs by the coach\'s clock)', () => {
  const src = read('../c35/book.mjs');
  assert.match(src, /const coachToday = wallClock\(new Date\(\), CAST\.home\)\.date;/);
  assert.match(src, /if \(from > coachToday\)/);
  assert.doesNotMatch(src, /if \(from > today\) await exec/);
});

test('an invoicing scenario\'s organisation and sponsor are never Add client\'s of the same number (another room\'s coach made it)', async () => {
  const { buildSet } = await import('../scenarios/sets.mjs');
  const names = (job) => new Set(buildSet(job).full.flatMap((r) => [r.facts.organisation, r.facts.sponsor]).filter(Boolean));
  const inv = names('invoicing');
  const add = names('addClient');
  assert.ok(inv.size > 0 && add.size > 0);
  for (const n of inv) assert.ok(!add.has(n), n);
  assert.ok([...inv].every((n) => / \(i\d+\)$/.test(n)));
  assert.ok([...add].every((n) => / \(s\d+\)$/.test(n)));
});

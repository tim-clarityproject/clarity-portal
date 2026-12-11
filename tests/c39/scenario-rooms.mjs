// Cycle 39, helper "tests": B530 (NEXT.md 11 Dec 01:22 and 03:22 answer 8), each scenario worker its own coach, on the
// LOCAL STAND-IN only, in the set week (Wed 9 Dec 2026, 09:30 London). The scenario runner drives the coach portal at
// 1280 only (its drivers are the laptop's), so this has one size.
//
//   rooms   Alex Morgan's Thu 10 Dec is filled from 06:00 to 22:00 with calls, as other workers' sessions filled
//           it in cycle 38's full run. booking-0163, 0171 and 0184 (each a 120-minute session wanted on Thu 10 Dec, the
//           only day its notice allows) then run through tests/scenarios/run.mjs on three workers: each passes, none
//           unverified, each on a coach of its own (lib/coach-rooms.mjs), none of them Alex, each session on its own
//           coach's calendar, and Alex's full day untouched.
//   shared  The control: booking-0163 with --one-coach (every worker on Alex, as before cycle 39) can't pick Thu 10 Dec
//           and is unverified with day-not-pickable, so the check above bites.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> [PARTS=rooms,shared] [RUN=1]
//     node --import ./tests/scores/register.mjs tests/c39/scenario-rooms.mjs   (run-suites: c39-scenario-rooms)
// It writes to the stand-in. Prints counts and keys only, never a token. Browsers are muted (register.mjs).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { instantAt, wallClock, addDays } from '../../src/lib/time/index.js';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54480').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4367').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const PARTS = (process.env.PARTS || 'rooms,shared').split(',');
const RUN = process.env.RUN || '1';

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => {
  const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json().catch(() => null);
  if (r && r.error) throw new Error(`exec: ${String(r.error).slice(0, 300)}`);
  return r;
};
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>').slice(0, 400)}` : ''}`); } };

const today = wallClock(new Date(), 'Europe/London').date;
const THU = addDays(today, 1);
check(`run ${RUN}: the set week's next day is Thu 10 Dec`, THU === '2026-12-10', `${today} then ${THU}`);
const ALEX = (await sql("select c.id from public.coaches c where c.user_id = md5('standing-coach-owner')::uuid"))?.[0]?.id;
if (!ALEX) { console.error('No owner coach on the stand-in.'); process.exit(2); }

// Alex's Thu 10 Dec, full from 06:00 to 22:00 London with calls, as cycle 38's other workers' sessions filled it (the coach's
// own Book a call keeps any free hour of the day, so the whole day is taken, not only the working hours).
const fills = Array.from({ length: 8 }, (_, i) => i);
const fillId = (i) => `md5('c39-rooms-fill-${RUN}-${i}')::uuid`;
for (const i of fills) {
  const from = instantAt(THU, `${String(6 + 2 * i).padStart(2, '0')}:00`, 'Europe/London');
  await exec(`insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, busy)
    values (${fillId(i)}, '${ALEX}', 'client_call', 'work', 'Another worker''s call (c39 rooms)', '${from.toISOString()}',
            '${new Date(from.getTime() + 2 * 3600000).toISOString()}', 'Europe/London', 'zoom', true)
    on conflict (id) do nothing`);
}
const alexOnThu = async () => (await sql(`select count(*)::int as n from public.coach_cal_items where coach_id = '${ALEX}' and starts_at >= '${instantAt(THU, '00:00', 'Europe/London').toISOString()}' and starts_at < '${instantAt(addDays(THU, 1), '00:00', 'Europe/London').toISOString()}' and not removed`))?.[0]?.n;
const alexBefore = await alexOnThu();

/** Runs scenarios through run.mjs on this stand-in and app; answers its result lines. */
function scenarios(ids, extra = []) {
  const dir = mkdtempSync(join(tmpdir(), 'c39-rooms-'));
  const out = join(dir, 'results.jsonl');
  const r = spawnSync('node', ['--import', './tests/scores/register.mjs', 'tests/scenarios/run.mjs', '--set', 'full', '--job', 'booking', '--drivers', 'next',
    '--only', ids.join(','), '--workers', String(ids.length), '--app', APP, '--api', API, '--out', out, '--tag', `c39r${RUN}${extra.length ? 's' : ''}`, ...extra],
  { cwd: ROOT, env: { ...process.env, SCEN_SENT_DIR: dir }, encoding: 'utf8', timeout: 8 * 60000 });
  const lines = (() => { try { return readFileSync(out, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } })();
  rmSync(dir, { recursive: true, force: true });
  return { status: r.status, lines, said: String(r.stdout || '').split('\n').filter((l) => /^(scenarios|finished)/.test(l)).join(' / ') };
}

try {
  if (PARTS.includes('rooms')) {
    const ids = ['booking-0163', 'booking-0171', 'booking-0184'];
    const r = scenarios(ids);
    check(`run ${RUN}: run.mjs finished (a coach each)`, r.status === 0 && /a coach each/.test(r.said), `${r.status} ${r.said}`);
    for (const id of ids) {
      const line = r.lines.find((l) => l.id === id);
      check(`run ${RUN}: ${id} passes (120 minutes on Thu 10 Dec, with Alex's day full)`, line?.status === 'pass', line ? `${line.status}: ${line.causes.map((c) => `${c.key} ${c.detail || ''}`).join(' | ')}` : 'no result');
      check(`run ${RUN}: ${id} booked on Thu 10 Dec`, /^2026-12-10 /.test(line?.parts?.book?.notes?.chosen || ''), line?.parts?.book?.notes?.chosen);
    }
    check(`run ${RUN}: no scenario is unverified`, r.lines.length === 3 && r.lines.every((l) => l.status !== 'unverified'));
    check(`run ${RUN}: three workers`, new Set(r.lines.map((l) => l.worker)).size === 3, r.lines.map((l) => l.worker).join(','));
    const rooms = await sql(`select c.id, u.email, c.role, c.full_name from public.coaches c join auth.users u on u.id = c.user_id where u.email like 'scen-coach-%@example.com' order by u.email`);
    check(`run ${RUN}: three rooms, each an owner named Alex Morgan`, rooms.length >= 3 && rooms.every((x) => x.role === 'owner' && x.full_name === 'Alex Morgan'), JSON.stringify(rooms.map((x) => [x.email, x.role])));
    // Each scenario's client (tagged with this run) and its session are on a room's coach, a different one each, never Alex.
    const owners = await sql(`select p.email, p.coach_id from public.client_profiles p where p.email like '%.c39r${RUN}@%'`);
    const coachIds = new Set(owners.map((o) => o.coach_id));
    check(`run ${RUN}: the three clients are on three coaches`, owners.length === 3 && coachIds.size === 3, JSON.stringify(owners.length));
    check(`run ${RUN}: none of them Alex`, !coachIds.has(ALEX));
    check(`run ${RUN}: every one a room`, [...coachIds].every((id) => rooms.some((x) => x.id === id)));
    check(`run ${RUN}: Alex's full day is untouched`, (await alexOnThu()) === alexBefore, `${alexBefore} then ${await alexOnThu()}`);
    // Made twice, a room adds nothing (run.mjs makes them again on every run).
    const { roomSql } = await import('../scenarios/lib/coach-rooms.mjs');
    const count = async () => (await sql("select (select count(*) from public.coaches c join auth.users u on u.id = c.user_id where u.email like 'scen-coach-%') + (select count(*) from public.coach_leads l join public.coaches c on c.id = l.coach_id join auth.users u on u.id = c.user_id where u.email like 'scen-coach-%') as n"))?.[0]?.n;
    const before = await count();
    await exec(roomSql(1));
    check(`run ${RUN}: making a room again adds nothing`, (await count()) === before, `${before} then ${await count()}`);
  }

  if (PARTS.includes('shared')) {
    const r = scenarios(['booking-0163'], ['--one-coach']);
    const line = r.lines[0];
    check(`run ${RUN}: the control, on the one shared coach, says so`, /one coach shared/.test(r.said), r.said);
    check(`run ${RUN}: ... and booking-0163 can't pick Alex's full Thu 10 Dec (unverified, day-not-pickable)`,
      line?.status === 'unverified' && line.causes.some((c) => c.key === 'book:day-not-pickable' && /^2026-12-10/.test(c.detail || '')), line ? `${line.status}: ${line.causes.map((c) => c.key).join(',')} ${line.parts?.book?.notes?.chosen || ''}` : 'no result');
  }
} finally {
  await exec(`delete from public.coach_cal_items where id in (${fills.map(fillId).join(', ')})`).catch(() => {});
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

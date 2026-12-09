// NEXT.md 9 Dec 20:22, answer 7 (B244's change): Health Check links already sent when 169 runs get 30 days from that
// day, never ending at once. 169 adds alignment_sessions.link_works_from, set once on every unstarted sent link, and
// the 30 days run from the later of the sending and that day, on the server and in the sender's list alike.
// The database's side: supabase/169_health_check_link_30_days_test.sql (f and g).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { worksUntil, worksUntilLine, linkOver } from '../../src/pages/coach/partnerLines.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('a link sent 40 days before 169 ran works for 30 days from the run', () => {
  const link = { status: 'invited', created_at: '2026-11-01 09:00:00', emailed_at: '2026-11-01 09:01:00', works_from: '2026-12-10 08:00:00' };
  assert.equal(worksUntil(link).toISOString(), '2027-01-09T08:00:00.000Z');
  assert.equal(linkOver(link, new Date('2026-12-10T09:00:00Z')), false);
  assert.equal(linkOver(link, new Date('2027-01-09T08:00:00Z')), true);
  assert.match(worksUntilLine(link, new Date('2026-12-10T09:00:00Z')), /^Works until Sat 9 Jan( 2027)?\.$/);
});

test('a link sent after the run, or sent again (179), counts from its own sending', () => {
  const later = { status: 'invited', created_at: '2026-12-20 09:00:00', emailed_at: '2026-12-20 09:00:00', works_from: '2026-12-10 08:00:00' };
  assert.equal(worksUntil(later).toISOString(), '2027-01-19T09:00:00.000Z');
  const plain = { status: 'invited', created_at: '2026-12-20 09:00:00', emailed_at: null, works_from: null };
  assert.equal(worksUntil(plain).toISOString(), '2027-01-19T09:00:00.000Z');
  assert.equal(worksUntil({ ...later, status: 'in_progress' }), null);
});

test('169 sets the day once, only when its column is new, and both lists answer it', () => {
  const m = src('supabase/migrations/169_health_check_link_30_days.sql');
  assert.match(m, /if not exists \(select 1 from information_schema\.columns where table_schema = 'public' and table_name = 'alignment_sessions' and column_name = 'link_works_from'\) then\s*alter table public\.alignment_sessions add column link_works_from timestamptz;\s*-- [^\n]*\n\s*update public\.alignment_sessions\s*set link_works_from = now\(\)\s*where status = 'invited' and coach_user_id is not null;/);
  assert.equal((m.match(/'works_from', s\.link_works_from/g) || []).length, 2);
  assert.match(m, /create or replace function public\.partner_hc_list\(\)/);
  assert.match(m, /create or replace function public\.coach_hc_list\(\)/);
});

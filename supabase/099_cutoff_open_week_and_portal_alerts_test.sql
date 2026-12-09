-- =============================================================================
-- 099_cutoff_open_week_and_portal_alerts_test.sql
-- Checks supabase/migrations/099_cutoff_open_week_and_portal_alerts.sql. RUN ORDER: after 099 (twice is fine). Dry
-- run only, on a local stand-in or the test project. Needs a client with an account and an active coach (the
-- standing accounts, seed part 5). Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  the cut-off is 24 hours when the coach set none, and the coach's own when set (clamped 0 to 168)
--   b  with a 48-hour cut-off, a session 30 hours away can't be moved or cancelled by the client
--      (status too_late, cutoff_hours 48), even with late_ok, and nothing changes
--   c  with the cut-off back at 24, the same session moves and then cancels as 051 had it
--   d  my_change_cutoff tells the client the hours; a stranger gets nothing
--   e  Open for calls every week: with no block painted, the booking pages ('open') offer the weekly pattern only
--      inside it (a Tuesday 10:00 to 12:00 pattern offers 10:00, never 13:00); none without it
--   f  an invoice that becomes paid tells its coach once ('payment', "… settled invoice …")
--   g  coach_event_note: the server's key only; with no coach it tells every active owner; 2,000 characters fit
--   h  099 is recorded
-- It ends with 099 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.p99_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.p99_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.p99_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  m record;
  v_user uuid;
  v_sess uuid := gen_random_uuid();
  v_item uuid := gen_random_uuid();
  v_at timestamptz;
  v_new timestamptz;
  r jsonb;
  v_zone text;
  v_tue date;
  v_inv uuid := gen_random_uuid();
  n int;
begin
  select p.id as profile_id, p.coach_id, p.user_id, p.name into m
    from public.client_profiles p join public.coaches c on c.id = p.coach_id and c.active
   where p.user_id is not null and p.merged_into is null and p.status <> 'past'
   -- A client with one profile first, so the client's own functions (_my_coaching) find this same profile.
   order by exists (select 1 from public.client_profiles q where q.user_id = p.user_id and q.id <> p.id and q.merged_into is null), p.created_at
   limit 1;
  if m.profile_id is null then raise exception '099 FAILED: no client with an account and an active coach to test with.'; end if;
  v_user := m.user_id;
  v_zone := public._cal_coach_zone(m.coach_id);
  begin
    -- The coach's settings row, made here when the coach has none (rolled back). Every update below changes that row, so
    -- without one they changed nothing and the cut-off stayed 24 (cycle 26: the test project's coaches, copied from
    -- live, had never saved a setting; 11 checks failed there, "expected 48, got 24", while the stand-in's coaches had
    -- rows from seed part 5). A coach with no row has the defaults, which is right: a, the first check, says so.
    insert into public.coach_settings (coach_id) values (m.coach_id) on conflict (coach_id) do nothing;
    -- A real calendar's own booking settings (notice, how far ahead, the gap, a day's limit) are set aside too, so the
    -- checks below read only what they set.
    update public.coach_settings set booking = '{}'::jsonb, booking_hours = '{}'::jsonb, working_hours = '{}'::jsonb where coach_id = m.coach_id;
    delete from public.coach_away where coach_id = m.coach_id;
    delete from public.coach_busy_times where coach_id = m.coach_id;
    -- a
    update public.coach_settings set booking = coalesce(booking, '{}'::jsonb) - 'cutoff_hours' where coach_id = m.coach_id;
    f := f || pg_temp.p99_eq('a no cut-off set is 24 hours', public._cal_cutoff_hours(m.coach_id)::text, '24');
    update public.coach_settings set booking = coalesce(booking, '{}'::jsonb) || '{"cutoff_hours": 500}' where coach_id = m.coach_id;
    f := f || pg_temp.p99_eq('a a cut-off over a week is held at 168', public._cal_cutoff_hours(m.coach_id)::text, '168');
    update public.coach_settings set booking = coalesce(booking, '{}'::jsonb) || '{"cutoff_hours": 48}' where coach_id = m.coach_id;
    f := f || pg_temp.p99_eq('a the coach''s own cut-off', public._cal_cutoff_hours(m.coach_id)::text, '48');

    -- b: a session 30 hours away, on a quarter hour
    v_at := date_bin(interval '15 minutes', now() + interval '30 hours', timestamptz '2000-01-01');
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values (v_sess, m.coach_id, m.profile_id, 'coaching', v_at, 60);
    insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id)
    values (v_item, m.coach_id, 'client_call', 'work', m.name, v_at, v_at + interval '60 minutes', v_zone, 'zoom', m.profile_id, v_sess);
    perform pg_temp.p99_as(v_user);
    f := f || pg_temp.p99_eq('d the client is told the cut-off', public.my_change_cutoff()::text, '48');
    r := public.my_session_move(v_sess, v_at + interval '3 days', true);
    f := f || pg_temp.p99_eq('b a move past the cut-off is too late', r ->> 'status', 'too_late');
    f := f || pg_temp.p99_eq('b it says the cut-off', r ->> 'cutoff_hours', '48');
    r := public.my_session_cancel(v_sess, true);
    f := f || pg_temp.p99_eq('b a cancel past the cut-off is too late', r ->> 'status', 'too_late');
    perform pg_temp.p99_admin();
    f := f || pg_temp.p99_eq('b nothing changed', (select starts_at = v_at and outcome is null from public.coach_sessions where id = v_sess)::text, 'true');

    -- c
    update public.coach_settings set booking = booking || '{"cutoff_hours": 24}' where coach_id = m.coach_id;
    select f2 into v_new from public._cal_free_times(m.coach_id, 'hours', 60, 15, 15, public._cal_setting(m.coach_id, 'notice', 24, 0, 720),
      public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 5, now() + interval '2 days', now() + interval '20 days', v_item) f2 limit 1;
    perform pg_temp.p99_as(v_user);
    if v_new is not null then
      r := public.my_session_move(v_sess, v_new, false);
      f := f || pg_temp.p99_eq('c before the cut-off it moves', r ->> 'status', 'moved');
    end if;
    r := public.my_session_cancel(v_sess, false);
    f := f || pg_temp.p99_eq('c before the cut-off it cancels', r ->> 'status', 'cancelled');
    perform pg_temp.p99_admin();

    -- d
    perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    f := f || pg_temp.p99_eq('d a stranger is told nothing', public.my_change_cutoff()::text, null);
    perform pg_temp.p99_admin();

    -- e: Tuesday 10:00 to 12:00 every week, nothing painted
    delete from public.coach_open_blocks where coach_id = m.coach_id;
    update public.coach_settings set booking = booking - 'open_hours' where coach_id = m.coach_id;
    select count(*) into n from public._cal_free_times(m.coach_id, 'open', 30, 15, 15, 24, 4, 5, now(), now() + interval '20 days');
    f := f || pg_temp.p99_eq('e with no pattern and no block nothing is open', n::text, '0');
    update public.coach_settings set booking = booking || '{"open_hours": {"tue": {"from": "10:00", "to": "12:00"}}}' where coach_id = m.coach_id;
    v_tue := (now() at time zone v_zone)::date + 8;
    v_tue := v_tue + ((2 - extract(dow from v_tue)::int + 7) % 7);
    -- That Tuesday cleared of the coach's own items (rolled back with the test): a real calendar may already hold its
    -- day's limit of 5 there (cycle 7, h8: Alex Morgan's seeded practice had 6 on Tue 22 Dec, so nothing was offered).
    -- Every item of the coach's but this test's own, repeating series included (an earlier weekly series still fills
    -- that Tuesday; cycle 26).
    delete from public.coach_cal_items where coach_id = m.coach_id and id <> v_item;
    select count(*) into n from public._cal_free_times(m.coach_id, 'open', 30, 15, 15, 24, 4, 5, (v_tue + time '00:00') at time zone v_zone, (v_tue + time '23:59') at time zone v_zone) x
     where (x at time zone v_zone)::time not between time '10:00' and time '11:30';
    f := f || pg_temp.p99_eq('e nothing outside the pattern', n::text, '0');
    select count(*) into n from public._cal_free_times(m.coach_id, 'open', 30, 15, 15, 24, 4, 5, (v_tue + time '00:00') at time zone v_zone, (v_tue + time '23:59') at time zone v_zone) x
     where (x at time zone v_zone)::time = time '10:00';
    f := f || pg_temp.p99_eq('e Tuesday 10:00 is offered', n::text, '1');
    -- A split day (06:00 to 07:00, then 21:00 to 22:00, hours nothing else is in): its further span is offered too.
    update public.coach_settings set booking = booking || '{"open_hours": {"tue": {"from": "06:00", "to": "07:00", "more": [{"from": "21:00", "to": "22:00"}]}}}' where coach_id = m.coach_id;
    select count(*) into n from public._cal_free_times(m.coach_id, 'open', 30, 15, 15, 24, 4, 5, (v_tue + time '00:00') at time zone v_zone, (v_tue + time '23:59') at time zone v_zone) x
     where (x at time zone v_zone)::time = time '21:00';
    f := f || pg_temp.p99_eq('e a split day''s further span is offered', n::text, '1');

    -- f
    insert into public.invoices (id, coach_id, profile_id, status, currency, total_minor, payer_name)
    values (v_inv, m.coach_id, m.profile_id, 'sent', 'GBP', 16000, m.name);
    update public.invoices set status = 'paid', paid_minor = 16000, paid_at = now() where id = v_inv;
    update public.invoices set paid_at = now() where id = v_inv;
    f := f || pg_temp.p99_eq('f paid tells the coach once', (select count(*)::text from public.coach_notifications where item_id = v_inv and kind = 'payment'), '1');
    f := f || pg_temp.p99_eq('f it says who settled', (select (title like '% settled %')::text from public.coach_notifications where item_id = v_inv), 'true');

    -- g
    perform pg_temp.p99_as(v_user);
    begin
      perform public.coach_event_note('other', 'x', null, null, null, null);
      f := f || array['g a client could write a coach''s alert'];
    exception when insufficient_privilege then null;
    end;
    perform pg_temp.p99_admin();
    n := public.coach_event_note('other', 'A Health Check has finished', repeat('w', 2000), 'health_check', null, null);
    f := f || pg_temp.p99_eq('g every active owner is told', n::text, (select count(*)::text from public.coaches where active and role = 'owner'));
    f := f || pg_temp.p99_eq('g 2,000 characters fit', (select max(char_length(detail))::text from public.coach_notifications where title = 'A Health Check has finished'), '2000');

    raise exception 'undo' using errcode = 'P0099';
  exception when sqlstate 'P0099' then
    perform pg_temp.p99_admin();
  end;
  f := f || pg_temp.p99_eq('h 099 is recorded', (select count(*)::text from public.migration_log where number = 99), '1');
  f := f || pg_temp.p99_eq('z everything made is undone', (select count(*)::text from public.invoices where id = v_inv), '0');
  if cardinality(f) > 0 then
    raise exception E'099 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '099 CHECKS PASSED';
end
$t$;

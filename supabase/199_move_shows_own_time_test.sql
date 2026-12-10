-- =============================================================================
-- 199_move_shows_own_time_test.sql
-- Checks supabase/migrations/199_move_shows_own_time.sql. RUN ORDER: after 199 (twice is fine). Dry run only, on a local
-- stand-in (seed parts 5 and 6) or the test project; everything it writes is rolled back. Never on live.
--
-- WHAT IT CHECKS (an invented client who books when he likes, one session 10 days on at 12:00; another of the coach's
-- clients with a session at 14:30 the same day; the coach's hours that day 09:00 to 17:00)
--   a  without a session id, my_booking_times() leaves out the session's own 12:00 (it is busy), as before
--   b  with the client's own session id, 12:00 is offered, and so are 11:00 and 13:00 (the gap round the call goes too)
--   c  the other client's session still blocks: 14:30 and 13:30 are never offered, with or without the id
--   d  another client's session id leaves nothing out (12:00 stays busy), and a made-up id the same
--   e  the 3-argument form is gone and the 4-argument one is there, signed-in only; 199 is recorded
-- It ends with 199 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
begin;
do $t$
declare
  f text[] := '{}';
  cl record;
  other uuid;
  e uuid := gen_random_uuid();
  sess uuid := gen_random_uuid();
  item uuid := gen_random_uuid();
  osess uuid := gen_random_uuid();
  oitem uuid := gen_random_uuid();
  hz text;
  day date;
  at_ timestamptz;
  t_from timestamptz;
  t_to timestamptz;
  plain timestamptz[];
  own timestamptz[];
  theirs timestamptz[];
  madeup timestamptz[];
  hm text;
begin
  select p.id, p.user_id, p.coach_id, p.name into cl
    from public.client_profiles p
    join public.coaches x on x.id = p.coach_id and x.active
   where p.user_id is not null and p.merged_into is null and p.status <> 'past'
   order by p.created_at limit 1;
  if cl.id is null then raise exception '199 FAILED: the database has no signed-in client to check with.'; end if;
  select p.id into other from public.client_profiles p where p.coach_id = cl.coach_id and p.id <> cl.id and p.merged_into is null order by p.created_at limit 1;
  if other is null then raise exception '199 FAILED: the coach has no second client to check with.'; end if;
  hz := public._cal_hours_zone(cl.coach_id);
  -- 10 days on, on a weekday, well inside the notice and the weeks ahead.
  day := (now() at time zone hz)::date + 10;
  while extract(isodow from day) > 5 loop day := day + 1; end loop;
  at_ := (day::text || ' 12:00')::timestamp at time zone hz;
  t_from := (day::text || ' 00:00')::timestamp at time zone hz;
  t_to := (day::text || ' 23:59')::timestamp at time zone hz;

  -- The day as the check needs it: open 09:00 to 17:00, nothing else on it, no time away, no pause.
  insert into public.coach_settings (coach_id) values (cl.coach_id) on conflict (coach_id) do nothing;
  update public.coach_settings
     set booking_hours = jsonb_build_object('dates', jsonb_build_object(day::text, jsonb_build_array(jsonb_build_object('from', '09:00', 'to', '17:00')))),
         booking = coalesce(case when jsonb_typeof(booking) = 'object' then booking end, '{}'::jsonb) - 'todos_busy'
   where coach_id = cl.coach_id;
  delete from public.coach_cal_items where coach_id = cl.coach_id and starts_at < t_to + interval '1 day' and ends_at > t_from - interval '1 day';
  delete from public.coach_away where coach_id = cl.coach_id;
  delete from public.coach_busy_times where coach_id = cl.coach_id;
  update public.workshops set cancelled_at = now() where coach_id = cl.coach_id and cancelled_at is null;
  update public.agreements set paused_from = null, paused_to = null where profile_id = cl.id;

  update public.engagements set status = 'ended' where profile_id = cl.id and status = 'active';
  insert into public.engagements (id, coach_id, profile_id, kind, status, default_minutes, session_lengths)
  values (e, cl.coach_id, cl.id, 'pay_as_you_go', 'active', 60, array[60]);
  insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes)
  values (sess, cl.coach_id, cl.id, e, 'coaching', at_, 60);
  insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id)
  values (item, cl.coach_id, 'client_call', 'work', cl.name, at_, at_ + interval '1 hour', hz, 'zoom', cl.id, sess);
  -- The other client's session at 14:30.
  insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes)
  values (osess, cl.coach_id, other, 'coaching', at_ + interval '150 minutes', 60);
  insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id)
  values (oitem, cl.coach_id, 'client_call', 'work', 'Another client', at_ + interval '150 minutes', at_ + interval '210 minutes', hz, 'zoom', other, osess);

  perform set_config('request.jwt.claims', json_build_object('sub', cl.user_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select coalesce(array_agg(x.starts_at order by x.starts_at), '{}') into plain from public.my_booking_times(t_from, t_to, null) x;
  select coalesce(array_agg(x.starts_at order by x.starts_at), '{}') into own from public.my_booking_times(t_from, t_to, null, sess) x;
  select coalesce(array_agg(x.starts_at order by x.starts_at), '{}') into theirs from public.my_booking_times(t_from, t_to, null, osess) x;
  select coalesce(array_agg(x.starts_at order by x.starts_at), '{}') into madeup from public.my_booking_times(t_from, t_to, null, gen_random_uuid()) x;
  perform set_config('role', 'none', true);

  -- a
  if cardinality(plain) = 0 then f := f || 'a: no times at all that day (the day isn''t open as the check set it)'::text; end if;
  if at_ = any (plain) then f := f || 'a: 12:00 was offered with no session id, though the session is there'::text; end if;
  -- b
  if not (at_ = any (own)) then f := f || 'b: 12:00, the session''s own time, was not offered to its Move'::text; end if;
  if not ((at_ - interval '1 hour') = any (own)) then f := f || 'b: 11:00 (the gap before the call) was not offered to its Move'::text; end if;
  if not ((at_ + interval '1 hour') = any (own)) then f := f || 'b: 13:00 (the gap after the call) was not offered to its Move'::text; end if;
  -- c
  if (at_ + interval '150 minutes') = any (own) or (at_ + interval '150 minutes') = any (plain) then f := f || 'c: 14:30, the other client''s session, was offered'::text; end if;
  if (at_ + interval '90 minutes') = any (own) then f := f || 'c: 13:30 (overlapping the other client''s gap) was offered'::text; end if;
  -- d
  if at_ = any (theirs) then f := f || 'd: another client''s session id freed this client''s 12:00'::text; end if;
  if (at_ + interval '150 minutes') = any (theirs) then f := f || 'd: another client''s session id freed that client''s own time'::text; end if;
  if at_ = any (madeup) then f := f || 'd: a made-up session id freed 12:00'::text; end if;
  -- e
  if to_regprocedure('public.my_booking_times(timestamptz, timestamptz, integer)') is not null then f := f || 'e: the 3-argument my_booking_times is still there'::text; end if;
  if to_regprocedure('public.my_booking_times(timestamptz, timestamptz, integer, uuid)') is null then f := f || 'e: the 4-argument my_booking_times is missing'::text; end if;
  if has_function_privilege('anon', 'public.my_booking_times(timestamptz, timestamptz, integer, uuid)', 'execute') then f := f || 'e: anon may call my_booking_times'::text; end if;
  if not has_function_privilege('authenticated', 'public.my_booking_times(timestamptz, timestamptz, integer, uuid)', 'execute') then f := f || 'e: a signed-in client may not call my_booking_times'::text; end if;
  if not exists (select 1 from public.migration_log l where l.number = 199) then f := f || 'e: 199 is not recorded'::text; end if;

  if cardinality(f) > 0 then raise exception '199 FAILED: %', array_to_string(f, ' | '); end if;
  raise notice '199 CHECKS PASSED (12:00 offered to its Move, % times that day; the other client''s 14:30 still blocks)', cardinality(own);
end
$t$;
rollback;

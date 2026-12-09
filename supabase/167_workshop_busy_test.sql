-- =============================================================================
-- 167_workshop_busy_test.sql
-- Checks supabase/migrations/167_workshop_busy.sql. RUN ORDER: after 167 (twice is fine). Dry run only, on a local
-- stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (B287: a workshop the coach runs counts as busy for booking)
--   a  a Thursday 3 to 4 weeks ahead with clients' booking hours 09:00 to 17:00 and nothing else in the way offers
--      starts from 10:00 to 12:00 before any workshop
--   b  a workshop 10:00 to 12:00 that day leaves no one-hour start that overlaps it (09:15 to 11:45), while 12:00 is
--      still offered (never a call: no gap after it)
--   c  cancelling the workshop frees its time again
--   d  another coach's workshop at that time never makes this coach busy; 167 is recorded
-- It ends with 167 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  c record;
  other uuid;
  v_zone text;
  v_day date;
  v_w uuid := gen_random_uuid();
  v_o uuid := gen_random_uuid();
  n_before int;
  n_inside int;
  n_noon int;
  n_after int;
  n_other int;
  v_lo timestamptz;
  v_hi timestamptz;
  -- one-hour slots that start inside [$2, $3), asked of the whole day round it, on clients' booking hours, with no
  -- notice or gap of their own.
  q text := 'select count(*) from public._cal_free_times($1, ''hours'', 60, 0, 0, 0, 8, 20, $2 - interval ''1 day'', $3 + interval ''1 day'') as s(s) where s.s >= $2 and s.s < $3';
begin
  select x.id into c from public.coaches x where x.active order by (x.role = 'owner') desc limit 1;
  if c.id is null then raise exception '167 FAILED: the database has no coach to check with.'; end if;
  select x.id into other from public.coaches x where x.id <> c.id limit 1;
  v_zone := public._cal_coach_zone(c.id);
  select g.d::date into v_day from generate_series((now() at time zone v_zone)::date + 21, (now() at time zone v_zone)::date + 27, interval '1 day') as g(d)
    where extract(isodow from g.d) = 4 limit 1;
  insert into public.coach_settings (coach_id) values (c.id) on conflict (coach_id) do nothing;
  update public.coach_settings set booking_hours = jsonb_build_object('thu', jsonb_build_object('from', '09:00', 'to', '17:00')),
    booking = coalesce(booking, '{}'::jsonb) - 'todos_busy' where coach_id = c.id;
  -- Nothing else in the way that day: no time away, no calendar items, no sessions, no Google busy times, no workshops.
  delete from public.coach_away where coach_id = c.id and v_day between starts_on and ends_on;
  v_lo := (v_day::timestamp - interval '1 day') at time zone v_zone;
  v_hi := (v_day::timestamp + interval '2 days') at time zone v_zone;
  delete from public.coach_cal_items where coach_id = c.id and starts_at < v_hi and ends_at > v_lo;
  delete from public.coach_sessions where coach_id = c.id and starts_at between v_lo - interval '1 day' and v_hi;
  delete from public.coach_busy_times where coach_id = c.id and starts_at < v_hi and ends_at > v_lo;
  delete from public.workshops where coach_id = c.id and starts_at < v_hi and coalesce(ends_at, starts_at) > v_lo;

  -- a
  execute q into n_before using c.id, (v_day + time '10:00') at time zone v_zone, (v_day + time '12:00') at time zone v_zone;
  if n_before = 0 then f := f || 'a with nothing in the way, 10:00 to 12:00 offers one-hour starts'::text; end if;

  -- b
  insert into public.workshops (id, coach_id, title, starts_at, ends_at, time_zone, place, capacity)
  values (v_w, c.id, 'Season-start leadership morning', (v_day + time '10:00') at time zone v_zone, (v_day + time '12:00') at time zone v_zone, v_zone, 'In person, Dubuque, Iowa', 12);
  execute q into n_inside using c.id, (v_day + time '09:15') at time zone v_zone, (v_day + time '11:59') at time zone v_zone;
  execute q into n_noon using c.id, (v_day + time '12:00') at time zone v_zone, (v_day + time '12:01') at time zone v_zone;
  if n_inside <> 0 then f := f || format('b nothing that overlaps the workshop is offered, got %s', n_inside); end if;
  if n_noon <> 1 then f := f || format('b 12:00, as the workshop ends, is still offered (no gap after it), got %s', n_noon); end if;

  -- c
  update public.workshops set cancelled_at = now() where id = v_w;
  execute q into n_after using c.id, (v_day + time '10:00') at time zone v_zone, (v_day + time '12:00') at time zone v_zone;
  if n_after <> n_before then f := f || format('c a cancelled workshop frees its time (%s before, %s after)', n_before, n_after); end if;

  -- d
  if other is not null then
    insert into public.workshops (id, coach_id, title, starts_at, ends_at, time_zone, capacity)
    values (v_o, other, 'Someone else''s workshop', (v_day + time '10:00') at time zone v_zone, (v_day + time '12:00') at time zone v_zone, v_zone, 10);
    execute q into n_other using c.id, (v_day + time '10:00') at time zone v_zone, (v_day + time '12:00') at time zone v_zone;
    if n_other <> n_before then f := f || format('d another coach''s workshop never makes this coach busy (%s before, %s with it)', n_before, n_other); end if;
  end if;
  if (select count(*) from public.migration_log where number = 167) <> 1 then f := f || 'd 167 is recorded'::text; end if;

  if cardinality(f) > 0 then
    raise exception E'167 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '167 CHECKS PASSED';
end
$t$;

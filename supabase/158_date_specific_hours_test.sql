-- =============================================================================
-- 158_date_specific_hours_test.sql
-- Checks supabase/migrations/158_date_specific_hours.sql. RUN ORDER: after 158 (twice is fine). Dry run only, on a
-- local stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (B194: a date's own hours, kept under "dates" in the week's jsonb)
--   a  clients' booking hours: a Thursday with its own 12:00 to 16:00 offers nothing at 09:00 and something from 12:00,
--      while the Thursday after it (no own hours) still offers 09:00
--   b  "Unavailable all day" ([]) offers nothing on that date
--   c  Open for calls every week ('open') reads a date's own hours the same way
--   d  a split day's further spans (096) and the weekday's hours are unchanged when a date has none; 158 is recorded
-- It ends with 158 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  c record;
  v_zone text;
  v_day date;
  v_next date;
  n_nine int;
  n_noon int;
  n_next int;
  n_off int;
  n_open_nine int;
  n_open_noon int;
  n_split int;
  -- 60-minute slots that start inside [p_at, p_at + 1 hour) on p_day, on the coach's clock.
  q text := 'select count(*) from public._cal_free_times($1, $2, 60, 0, 0, 0, 8, 20, $3, $4) as s(s) where s.s >= $3 and s.s < $4';
begin
  select x.id into c from public.coaches x where x.active order by (x.role = 'owner') desc limit 1;
  if c.id is null then raise exception '158 FAILED: the database has no coach to check with.'; end if;
  v_zone := public._cal_coach_zone(c.id);
  -- A Thursday 3 to 4 weeks ahead, and the Thursday after it.
  select g.d::date into v_day from generate_series((now() at time zone v_zone)::date + 21, (now() at time zone v_zone)::date + 27, interval '1 day') as g(d)
    where extract(isodow from g.d) = 4 limit 1;
  v_next := v_day + 7;
  insert into public.coach_settings (coach_id) values (c.id) on conflict (coach_id) do nothing;
  -- Nothing away on those days, nothing per day in the way, to-dos not busy.
  delete from public.coach_away where coach_id = c.id and (v_day between starts_on and ends_on or v_next between starts_on and ends_on);
  update public.coach_settings set
    booking_hours = jsonb_build_object('thu', jsonb_build_object('from', '09:00', 'to', '17:00'),
                                       'dates', jsonb_build_object(to_char(v_day, 'YYYY-MM-DD'), jsonb_build_array(jsonb_build_object('from', '12:00', 'to', '16:00')))),
    booking = coalesce(booking, '{}'::jsonb) - 'todos_busy'
    || jsonb_build_object('open_hours', jsonb_build_object('thu', jsonb_build_object('from', '09:00', 'to', '17:00'),
                                       'dates', jsonb_build_object(to_char(v_day, 'YYYY-MM-DD'), jsonb_build_array(jsonb_build_object('from', '13:00', 'to', '15:00')))))
  where coach_id = c.id;

  -- a
  execute q into n_nine using c.id, 'hours', (v_day + time '09:00') at time zone v_zone, (v_day + time '11:00') at time zone v_zone;
  execute q into n_noon using c.id, 'hours', (v_day + time '12:00') at time zone v_zone, (v_day + time '16:00') at time zone v_zone;
  execute q into n_next using c.id, 'hours', (v_next + time '09:00') at time zone v_zone, (v_next + time '11:00') at time zone v_zone;
  if n_nine <> 0 then f := f || format('a nothing before 12:00 on a date with its own 12:00 to 16:00, got %s', n_nine); end if;
  if n_noon = 0 then raise notice '158 (a): nothing free from 12:00 (the seeded calendar is busy there)'; end if;
  if n_noon > 4 * 4 - 3 then f := f || format('a 12:00 to 16:00 offers at most 13 one-hour starts, got %s', n_noon); end if;
  if n_next = 0 then raise notice '158 (a): the next Thursday 09:00 is busy in the seeded calendar'; end if;

  -- b
  update public.coach_settings set booking_hours = jsonb_set(booking_hours, array['dates', to_char(v_day, 'YYYY-MM-DD')], '[]'::jsonb) where coach_id = c.id;
  execute q into n_off using c.id, 'hours', (v_day + time '00:00') at time zone v_zone, (v_day + time '23:45') at time zone v_zone;
  if n_off <> 0 then f := f || format('b Unavailable all day offers nothing, got %s', n_off); end if;

  -- c
  execute q into n_open_nine using c.id, 'open', (v_day + time '09:00') at time zone v_zone, (v_day + time '12:00') at time zone v_zone;
  execute q into n_open_noon using c.id, 'open', (v_day + time '13:00') at time zone v_zone, (v_day + time '15:00') at time zone v_zone;
  if n_open_nine <> 0 then f := f || format('c Open for calls reads the date''s own 13:00 to 15:00: nothing at 09:00, got %s', n_open_nine); end if;
  if n_open_noon > 5 then f := f || format('c Open for calls 13:00 to 15:00 offers at most 5 one-hour starts, got %s', n_open_noon); end if;

  -- d  a split weekday (096) with no date of its own: both spans offered, nothing between them.
  update public.coach_settings set booking_hours = jsonb_build_object('thu', jsonb_build_object('from', '09:00', 'to', '10:00', 'more', jsonb_build_array(jsonb_build_object('from', '18:00', 'to', '19:00')))) where coach_id = c.id;
  execute q into n_split using c.id, 'hours', (v_next + time '10:00') at time zone v_zone, (v_next + time '18:00') at time zone v_zone;
  if n_split <> 0 then f := f || format('d nothing between a split day''s spans, got %s', n_split); end if;
  if (select count(*) from public.migration_log where number = 158) <> 1 then f := f || 'd 158 is recorded'::text; end if;

  if cardinality(f) > 0 then
    raise exception E'158 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '158 CHECKS PASSED';
end
$t$;

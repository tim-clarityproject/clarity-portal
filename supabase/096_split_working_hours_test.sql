-- =============================================================================
-- 096_split_working_hours_test.sql
-- Checks supabase/migrations/096_split_working_hours.sql. RUN ORDER: after 096 (twice is fine). Dry run only, on a
-- local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  a split day offers both spans: 09:00 to 10:00 and 18:00 to 19:00 give quarter-hour starts in both
--   b  a day with one span is as before
--   c  a further span that ends before it starts, or isn't a time, is left out
--   d  096 is recorded
-- It ends with 096 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  u uuid := gen_random_uuid();
  c uuid;
  mon date := (date_trunc('week', now() at time zone 'Europe/London') + interval '14 days')::date;
  got text;
  want text;
begin
  begin
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (u, 'split-096@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (u, 'coach', 'Sol') returning id into c;
    insert into public.coach_settings (coach_id, time_zone, booking_hours, booking)
    values (c, 'Europe/London', jsonb_build_object(
      'mon', jsonb_build_object('from', '09:00', 'to', '10:00', 'more', jsonb_build_array(jsonb_build_object('from', '18:00', 'to', '19:00'), jsonb_build_object('from', '21:00', 'to', '20:00'), jsonb_build_object('from', 'late', 'to', '23:00'))),
      'tue', jsonb_build_object('from', '09:00', 'to', '10:00')), '{"gap": 0, "notice": 0}'::jsonb);

    select string_agg(to_char(x at time zone 'Europe/London', 'HH24:MI'), ',' order by x) into got
    from public._cal_free_times(c, 'hours', 30, 0, 0, 0, 4, 20, (mon::timestamp at time zone 'Europe/London'), ((mon + 1)::timestamp at time zone 'Europe/London')) x;
    f := f || case when got is distinct from '09:00,09:15,09:30,18:00,18:15,18:30' then array['a a split day offers both spans: got ' || coalesce(got, 'nothing')] else '{}'::text[] end;

    select string_agg(to_char(x at time zone 'Europe/London', 'HH24:MI'), ',' order by x) into got
    from public._cal_free_times(c, 'hours', 30, 0, 0, 0, 4, 20, ((mon + 1)::timestamp at time zone 'Europe/London'), ((mon + 2)::timestamp at time zone 'Europe/London')) x;
    f := f || case when got is distinct from '09:00,09:15,09:30' then array['b one span as before: got ' || coalesce(got, 'nothing')] else '{}'::text[] end;
    raise exception 'undo' using errcode = 'P0096';
  exception when sqlstate 'P0096' then
    null;
  end;
  f := f || case when (select count(*) from public.migration_log where number = 96) <> 1 then array['d 096 is recorded'] else '{}'::text[] end;
  if cardinality(f) > 0 then
    raise exception E'096 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '096 CHECKS PASSED';
end
$t$;

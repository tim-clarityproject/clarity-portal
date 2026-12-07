-- =============================================================================
-- 096: a split working day (follow-up 15, item 9; Tim, 7 Dec 2026, 13:07).
--
-- Settings' new weekly editor ("Your working day", "Clients' booking hours") lets a day have more than one span, with
-- "Add another time" (09:00 to 12:00, then 18:00 to 21:00 for clients in the US). A day is still saved as
-- { "from": "09:00", "to": "12:00" }, with its further spans in "more": [{ "from": "18:00", "to": "21:00" }], so
-- everything that reads only from and to keeps working. This makes the database's free times (_cal_free_times, as 059
-- left it) offer the further spans too, so a client books inside every span the coach set. Nothing else changes.
--
-- Safe to run twice. Needs 059.
-- Test: supabase/096_split_working_hours_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public._cal_free_times(uuid,text,integer,integer,integer,integer,integer,integer,timestamptz,timestamptz,uuid,uuid,timestamptz)') is null
     or to_regclass('public.coach_busy_times') is null then
    raise exception '096 needs 059 first.';
  end if;
end
$$;

create or replace function public._cal_free_times(
  p_coach uuid, p_source text, p_minutes integer, p_gap_before integer, p_gap_after integer, p_notice_hours integer,
  p_ahead_weeks integer, p_day_limit integer, p_from timestamptz, p_to timestamptz,
  p_skip_item uuid default null, p_type uuid default null, p_now timestamptz default now())
returns setof timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_zone text := public._cal_coach_zone(p_coach);
  v_gap integer := public._cal_setting(p_coach, 'gap', 15, 0, 120);
  v_before integer := greatest(coalesce(p_gap_before, 0), v_gap);
  v_after integer := greatest(coalesce(p_gap_after, 0), v_gap);
  v_limit integer := least(coalesce(p_day_limit, 5), public._cal_setting(p_coach, 'per_day', 5, 1, 20));
  v_len interval := make_interval(mins => p_minutes);
  v_lo timestamptz;
  v_hi timestamptz;
  v_hours jsonb;
begin
  if p_minutes is null or p_minutes < 15 or p_from is null or p_to is null then return; end if;
  -- Nothing is ever free years away, and a date at the edge of what can be held is never added to.
  if not (p_from between p_now - interval '2 years' and p_now + interval '2 years') then return; end if;
  v_lo := greatest(p_from, p_now + make_interval(hours => coalesce(p_notice_hours, 24)));
  v_lo := date_bin(interval '15 minutes', v_lo + interval '14 minutes 59.999999 seconds', timestamptz '2000-01-01 00:00:00+00');
  -- Never more than 45 days in one question, however far ahead is allowed.
  v_hi := least(p_to, p_now + make_interval(weeks => coalesce(p_ahead_weeks, 4)), v_lo + interval '45 days');
  if v_hi < v_lo + v_len then return; end if;

  select case when s.booking_hours is not null and s.booking_hours <> '{}'::jsonb then s.booking_hours
              when s.working_hours is not null and s.working_hours <> '{}'::jsonb then s.working_hours end
  into v_hours from public.coach_settings s where s.coach_id = p_coach;
  v_hours := coalesce(v_hours, '{"mon":{"from":"09:00","to":"17:00"},"tue":{"from":"09:00","to":"17:00"},"wed":{"from":"09:00","to":"17:00"},"thu":{"from":"09:00","to":"17:00"},"fri":{"from":"09:00","to":"17:00"}}'::jsonb);

  return query
  with win as (
    select b.starts_at as a, b.ends_at as z
    from public.coach_open_blocks b
    where p_source = 'open' and b.coach_id = p_coach and b.starts_at < v_hi and b.ends_at > v_lo
      and (b.call_type_id is null or b.call_type_id = p_type)
    union all
    select ((d.d::date + (h.h ->> 'from')::time) at time zone v_zone), ((d.d::date + (h.h ->> 'to')::time) at time zone v_zone)
    from generate_series((v_lo at time zone v_zone)::date::timestamp, (v_hi at time zone v_zone)::date::timestamp, interval '1 day') as d(d)
    cross join lateral (select v_hours -> (array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])[extract(dow from d.d)::integer + 1] as h) h
    where p_source = 'hours' and jsonb_typeof(h.h) = 'object'
      and (h.h ->> 'from') ~ '^([01]\d|2[0-3]):[0-5]\d$' and (h.h ->> 'to') ~ '^([01]\d|2[0-3]):[0-5]\d$'
    union all
    -- 096: a split day's further spans ("Add another time": 09:00 to 12:00, then 18:00 to 21:00).
    select ((d.d::date + (m.m ->> 'from')::time) at time zone v_zone), ((d.d::date + (m.m ->> 'to')::time) at time zone v_zone)
    from generate_series((v_lo at time zone v_zone)::date::timestamp, (v_hi at time zone v_zone)::date::timestamp, interval '1 day') as d(d)
    cross join lateral (select v_hours -> (array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])[extract(dow from d.d)::integer + 1] as h) h
    cross join lateral jsonb_array_elements(case when jsonb_typeof(h.h -> 'more') = 'array' then h.h -> 'more' else '[]'::jsonb end) as m(m)
    where p_source = 'hours' and jsonb_typeof(h.h) = 'object' and jsonb_typeof(m.m) = 'object'
      and (m.m ->> 'from') ~ '^([01]\d|2[0-3]):[0-5]\d$' and (m.m ->> 'to') ~ '^([01]\d|2[0-3]):[0-5]\d$' and (m.m ->> 'to') > (m.m ->> 'from')
  ),
  busy as materialized (
    select o.starts_at as a, o.ends_at as z, o.is_call
    from public._cal_occurrences(p_coach, v_lo - interval '1 day', v_hi + interval '1 day') o
    where o.busy and o.item_id is distinct from p_skip_item
    union all
    -- 059: the busy times of the coach's Google calendars that are switched on (never a call).
    select g.starts_at, g.ends_at, false
    from public.coach_busy_times g
    join public.coach_google_calendars c on c.id = g.calendar_id and c.coach_id = p_coach
    where g.coach_id = p_coach and c.busy_on and not c.is_main
      and g.starts_at < v_hi + interval '1 day' and g.ends_at > v_lo - interval '1 day'
  ),
  calls as materialized (
    select (b.a at time zone v_zone)::date as d, count(*) as n from busy b where b.is_call group by 1
  )
  select s.s
  from generate_series(v_lo, v_hi - v_len, interval '15 minutes') as s(s)
  where exists (select 1 from win w where s.s >= w.a and s.s + v_len <= w.z)
    and not exists (select 1 from busy b
                    where case when b.is_call
                               then b.a < s.s + v_len + make_interval(mins => v_after) and b.z > s.s - make_interval(mins => v_before)
                               else b.a < s.s + v_len and b.z > s.s end)
    and coalesce((select c.n from calls c where c.d = (s.s at time zone v_zone)::date), 0) < v_limit
    and not exists (select 1 from public.coach_away a
                    where a.coach_id = p_coach and (s.s at time zone v_zone)::date between a.starts_on and a.ends_on)
  order by 1;
end;
$$;
revoke all on function public._cal_free_times(uuid, text, integer, integer, integer, integer, integer, integer, timestamptz, timestamptz, uuid, uuid, timestamptz) from public, anon, authenticated;

do $log$
begin
  if to_regprocedure('public.record_migration(integer,text)') is not null then
    perform public.record_migration(96, '096_split_working_hours');
  end if;
end
$log$;

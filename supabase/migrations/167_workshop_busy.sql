-- =============================================================================
-- 167: a workshop the coach runs counts as busy for booking (B287, cycle 27; NEXT.md 9 Dec 16:22: "B286 and B287 (Need,
-- Eventbrite and Google Calendar): as recommended, with the export carrying the answers and the workshop counting as
-- busy"). Google Calendar: an event you host is on your calendar and makes you busy.
--
-- The coach's Calendar already draws each workshop at the coach's own time and the coach's own Book a call, Offer
-- times, polls and Open for calls skip it on the device (calendar.js: workshopEntries, busySpans). This makes the
-- database's free times (_cal_free_times, as 158 left it) skip it too, so a client's booking, a single-use link and the
-- public booking page never offer a time inside a workshop, and booking_make (125's, unchanged) refuses one.
-- A workshop that is cancelled (106's cancelled_at) frees its time again. It is never a call: no gap around it, and it
-- doesn't count towards the calls a day. Everything else is 158's function unchanged. No new column, no new table.
--
-- Safe to run twice. Needs 106 (workshops.cancelled_at) and 158.
-- Test: supabase/167_workshop_busy_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public._cal_free_times(uuid,text,integer,integer,integer,integer,integer,integer,timestamptz,timestamptz,uuid,uuid,timestamptz)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'workshops' and column_name = 'cancelled_at')
     or not exists (select 1 from public.migration_log where number = 158) then
    raise exception '167 needs 106 and 158 first.';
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
  v_open jsonb;
  v_todos boolean := false;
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
  -- 099: the weekly Open for calls pattern (Settings, Booking), the weekly editor's shape.
  select case when jsonb_typeof(s.booking -> 'open_hours') = 'object' then s.booking -> 'open_hours' end
  into v_open from public.coach_settings s where s.coach_id = p_coach;
  v_open := coalesce(v_open, '{}'::jsonb);
  -- 102: "To-dos with a time count as busy" (Settings, Booking), off unless the coach chose it.
  select coalesce((s.booking ->> 'todos_busy')::boolean, false) into v_todos from public.coach_settings s where s.coach_id = p_coach;
  v_todos := coalesce(v_todos, false);

  return query
  with win as (
    select b.starts_at as a, b.ends_at as z
    from public.coach_open_blocks b
    where p_source = 'open' and b.coach_id = p_coach and b.starts_at < v_hi and b.ends_at > v_lo
      and (b.call_type_id is null or b.call_type_id = p_type)
    union all
    -- 158 (B194): clients' booking hours ('hours') and Open for calls every week ('open', 099) read a date's own hours
    -- first ("dates": { "2026-12-17": [{ "from": "12:00", "to": "16:00" }] }, [] for Unavailable all day), else the
    -- weekday's first span and any further ones (096).
    select ((d.d::date + (x.x ->> 'from')::time) at time zone v_zone), ((d.d::date + (x.x ->> 'to')::time) at time zone v_zone)
    from generate_series((v_lo at time zone v_zone)::date::timestamp, (v_hi at time zone v_zone)::date::timestamp, interval '1 day') as d(d)
    cross join lateral (select case when p_source = 'hours' then v_hours else v_open end as w) w
    cross join lateral (select w.w -> (array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])[extract(dow from d.d)::integer + 1] as h,
                               w.w -> 'dates' -> to_char(d.d, 'YYYY-MM-DD') as dd) h
    cross join lateral (
      select e.x from jsonb_array_elements(case when jsonb_typeof(h.dd) = 'array' then h.dd else '[]'::jsonb end) as e(x)
      union all
      select h.h where jsonb_typeof(h.dd) is distinct from 'array' and jsonb_typeof(h.h) = 'object'
      union all
      select m.x from jsonb_array_elements(case when jsonb_typeof(h.dd) is distinct from 'array' and jsonb_typeof(h.h) = 'object' and jsonb_typeof(h.h -> 'more') = 'array'
                                                then h.h -> 'more' else '[]'::jsonb end) as m(x)
    ) as x(x)
    where p_source in ('hours', 'open') and jsonb_typeof(x.x) = 'object'
      and (x.x ->> 'from') ~ '^([01]\d|2[0-3]):[0-5]\d$' and (x.x ->> 'to') ~ '^([01]\d|2[0-3]):[0-5]\d$' and (x.x ->> 'to') > (x.x ->> 'from')
    union all
    -- 158 (B202): a link made by Offer times by email offers only its own picked times ('link:<id>', _booking_target),
    -- each still checked against everything busy below, so one booked releases the others (the link books once).
    select o.o, o.o + v_len
    from public.coach_booking_links bl
    cross join lateral unnest(coalesce(bl.offered, '{}'::timestamptz[])) as o(o)
    where p_source = 'link:' || bl.id::text and bl.coach_id = p_coach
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
    union all
    -- 167 (B287): the workshops the coach runs that aren't cancelled, from start to end (an hour with no end); never a
    -- call, so no gap around them and they don't count towards the calls a day (Google Calendar: an event you host
    -- makes you busy).
    select w.starts_at, coalesce(w.ends_at, w.starts_at + interval '1 hour'), false
    from public.workshops w
    where w.coach_id = p_coach and w.cancelled_at is null and w.starts_at is not null
      and w.starts_at < v_hi + interval '1 day' and coalesce(w.ends_at, w.starts_at + interval '1 hour') > v_lo - interval '1 day'
      and coalesce(w.ends_at, w.starts_at + interval '1 hour') > w.starts_at
    union all
    -- 102: the coach's own to-dos with a time, for their estimate or 15 minutes, when they count as busy (never a call).
    select ((t.planned_on + t.planned_time) at time zone v_zone),
           ((t.planned_on + t.planned_time) at time zone v_zone) + make_interval(mins => coalesce(nullif(t.minutes, 0), 15)), false
    from public.coach_todos t
    where v_todos and t.coach_id = p_coach and t.done_at is null and t.planned_time is not null
      and t.planned_on between (v_lo at time zone v_zone)::date - 1 and (v_hi at time zone v_zone)::date + 1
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

select public.record_migration(167, '167_workshop_busy');

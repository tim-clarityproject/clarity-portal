-- =============================================================================
-- 158: date-specific hours (B194, cycle 24; NEXT.md 9 Dec 07:22: "Add date-specific hours" under the week, as
-- Calendly: a date from the month picker, then the same From and To pickers, or "Unavailable all day").
--
-- Settings' weekly editors ("Your working day", "Clients' booking hours" and Open for calls every week) keep one day's
-- own hours in the same jsonb as the week, under "dates": { "2026-12-17": [{ "from": "12:00", "to": "16:00" }] }, with
-- [] for Unavailable all day (src/lib/coach/weekHours.js, day.js's datedSpans). No new column. This makes the database's
-- free times (_cal_free_times, as 102 left it) read a date's own hours before its weekday's, for booking ('hours') and
-- Open for calls every week ('open'). Everything else is 102's function unchanged.
--
-- Part 2 (B202, NEXT.md 9 Dec 07:22: "Offer times by email" on the Calendar, each time a one-tap booking link that
-- books it and releases the others, Calendly's "Share availability"): a single-use link (051's coach_booking_links)
-- may hold the times the coach picked (`offered`, up to 8) and the reader's zone (`offer_zone`, for the email). Such a
-- link offers only those times: _booking_target gives it the source 'link:<id>', which _cal_free_times reads, so
-- booking_free_times and booking_make (125's, unchanged) offer and check exactly those, still against everything busy.
-- The link books once, so booking one time closes the others.
--
-- Safe to run twice. Needs 102.
-- Test: supabase/158_date_hours_and_offered_times_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public._cal_free_times(uuid,text,integer,integer,integer,integer,integer,integer,timestamptz,timestamptz,uuid,uuid,timestamptz)') is null
     or to_regclass('public.coach_todos') is null then
    raise exception '158 needs 102 first.';
  end if;
end
$$;

-- B202: the times a single-use link offers, and the zone they were written in for its email.
alter table public.coach_booking_links add column if not exists offered timestamptz[];
alter table public.coach_booking_links add column if not exists offer_zone text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'coach_booking_links_offered_ok') then
    alter table public.coach_booking_links add constraint coach_booking_links_offered_ok
      check (offered is null or (cardinality(offered) between 1 and 8 and array_position(offered, null) is null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'coach_booking_links_offer_zone_ok') then
    alter table public.coach_booking_links add constraint coach_booking_links_offer_zone_ok
      check (offer_zone is null or public.zone_name_ok(offer_zone));
  end if;
end
$$;
comment on column public.coach_booking_links.offered is '158 (B202): the times Offer times by email picked; the link offers only these, each still checked against everything busy.';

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

-- B202: 051's _booking_target, with a link's own offered times as its source.
create or replace function public._booking_target(p_key uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t public.coach_call_types%rowtype;
  l public.coach_booking_links%rowtype;
  v_active boolean;
begin
  if p_key is null then return null; end if;
  select * into t from public.coach_call_types ct where ct.page_key = p_key;
  if found then
    select c.active into v_active from public.coaches c where c.id = t.coach_id;
    return jsonb_build_object('target', 'page', 'coach_id', t.coach_id, 'type_id', t.id, 'type_key', t.key, 'name', t.name,
      'description', t.description, 'minutes', t.minutes, 'gap_before', t.gap_before, 'gap_after', t.gap_after,
      'notice_hours', t.notice_hours, 'ahead_weeks', t.ahead_weeks, 'day_limit', t.day_limit, 'questions', t.questions,
      'place_kind', t.place_kind, 'source', 'open', 'makes_lead', t.makes_lead,
      'state', case when t.active and coalesce(v_active, false) then 'open' else 'closed' end);
  end if;
  select * into l from public.coach_booking_links bl where bl.key = p_key;
  if found then
    select c.active into v_active from public.coaches c where c.id = l.coach_id;
    return jsonb_build_object('target', 'link', 'coach_id', l.coach_id, 'link_id', l.id, 'profile_id', l.profile_id,
      'name', coalesce(nullif(btrim(l.call_name), ''), l.purpose), 'for_name', l.for_name, 'for_email', l.for_email,
      'minutes', l.minutes, 'gap_before', 15, 'gap_after', 15,
      'notice_hours', l.notice_hours, 'ahead_weeks', l.ahead_weeks, 'day_limit', 5, 'questions', '[]'::jsonb,
      -- 158 (B202): a link with its own offered times offers only those ('link:<id>', read by _cal_free_times).
      'place_kind', l.place_kind, 'source', case when coalesce(cardinality(l.offered), 0) > 0 then 'link:' || l.id::text
                                                 when l.profile_id is null then 'open' else 'hours' end, 'makes_lead', l.profile_id is null,
      'state', case when l.revoked_at is not null or not coalesce(v_active, false) then 'closed'
                    when l.used_at is not null then 'used'
                    when l.expires_on is not null and l.expires_on < (now() at time zone public._cal_coach_zone(l.coach_id))::date then 'expired'
                    else 'open' end);
  end if;
  return null;
end;
$$;
revoke all on function public._booking_target(uuid) from public, anon, authenticated;

select public.record_migration(158, '158_date_hours_and_offered_times');

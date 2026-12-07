-- =============================================================================
-- 099: the client's cut-off, Open for calls every week, and alerts in the portal only
-- (follow-up 17, items 1 and 6; Tim, 7 Dec 2026, 13:51 to 13:58).
--
--   1. The cut-off. A client moves or cancels a session themselves only up to the cut-off the coach sets in
--      Settings, Booking ("Clients can move or cancel until", coach_settings.booking ->> 'cutoff_hours', 0 to 168,
--      24 when not set). Past it, my_session_move, my_session_cancel, link_move and link_cancel change nothing and
--      answer { status: 'too_late', cutoff_hours }, and the page says to contact the coach. Before it, everything
--      is as 051 and 073 had it (the 24 hours' or the agreement's own notice still decides whether a change counts
--      as a late cancellation). my_change_cutoff() and link_change_cutoff(token) tell a page the hours beforehand,
--      so the button already says to contact the coach.
--   2. Open for calls every week (the Calendly pattern). The booking pages for people outside (source 'open') offer
--      the coach's weekly pattern (coach_settings.booking -> 'open_hours', the weekly editor's shape, split days
--      included) as well as any one-off blocks painted on the week. Everything else in _cal_free_times is 096's.
--   3. Alerts in the portal only. An invoice that becomes paid tells the coach in the portal ('payment',
--      "Sam Carter settled invoice CLARITY-0123"). The server's own events that used to email the coach (a quote's
--      question, the owner's notice that someone's Health Check finished, a partner signing their agreement) are
--      written to the coach's notifications instead, through coach_event_note (the server's key only). A
--      notification's detail may now hold up to 2,000 characters, so a question arrives whole.
--
-- No new table. Safe to run twice. Needs 051, 059, 073 and 096.
-- Test: supabase/099_cutoff_open_week_and_portal_alerts_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public._cal_free_times(uuid,text,integer,integer,integer,integer,integer,integer,timestamptz,timestamptz,uuid,uuid,timestamptz)') is null
     or to_regprocedure('public.link_move(text,timestamptz,boolean)') is null then
    raise exception '099 needs 059, 073 and 096 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the cut-off
create or replace function public._cal_cutoff_hours(p_coach uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select public._cal_setting(p_coach, 'cutoff_hours', 24, 0, 168);
$$;
revoke all on function public._cal_cutoff_hours(uuid) from public, anon, authenticated;

create or replace function public._cal_too_late(p_coach uuid, p_starts timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_starts - now() < make_interval(hours => public._cal_cutoff_hours(p_coach));
$$;
revoke all on function public._cal_too_late(uuid, timestamptz) from public, anon, authenticated;

-- The signed-in client's coach's cut-off, in hours (null with no coach).
create or replace function public.my_change_cutoff()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m record;
begin
  select * into m from public._my_coaching();
  if not found then return null; end if;
  return public._cal_cutoff_hours(m.coach_id);
end;
$$;
revoke all on function public.my_change_cutoff() from public, anon;
grant execute on function public.my_change_cutoff() to authenticated;

-- A session link's cut-off, in hours (null for a link that isn't an open session link).
create or replace function public.link_change_cutoff(p_token text)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l record;
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) <> 'open' or l.kind <> 'session' then return null; end if;
  return public._cal_cutoff_hours(l.coach_id);
end;
$$;
revoke all on function public.link_change_cutoff(text) from public;
grant execute on function public.link_change_cutoff(text) to anon, authenticated;

-- my_session_move and my_session_cancel (051's, word for word, with the cut-off first)
create or replace function public.my_session_move(p_session uuid, p_start timestamptz, p_late_ok boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
  s public.coach_sessions%rowtype;
  v_item uuid;
  v_late boolean;
  v_end timestamptz;
  v_new uuid := gen_random_uuid();
  v_new_item uuid := gen_random_uuid();
begin
  select * into m from public._my_coaching();
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  perform public._cal_lock(m.coach_id);
  select * into s from public.coach_sessions x
  where x.id = p_session and x.profile_id = m.profile_id and x.coach_id = m.coach_id and x.outcome is null and x.starts_at > now() for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  -- 099: past the coach's cut-off the client changes nothing themselves; the page says to contact the coach.
  if public._cal_too_late(m.coach_id, s.starts_at) then
    return jsonb_build_object('status', 'too_late', 'cutoff_hours', public._cal_cutoff_hours(m.coach_id));
  end if;
  v_late := s.starts_at - now() < interval '24 hours';
  if v_late and not coalesce(p_late_ok, false) then return jsonb_build_object('status', 'late', 'late', true); end if;
  if p_start is null or extract(minute from (p_start at time zone m.time_zone))::integer % 15 <> 0 or extract(second from p_start) <> 0 then
    return jsonb_build_object('status', 'quarter');
  end if;
  v_end := p_start + make_interval(mins => s.minutes);
  select i.id into v_item from public.coach_cal_items i where i.session_id = s.id;
  if not exists (select 1 from public._cal_free_times(m.coach_id, 'hours', s.minutes, 15, 15,
      public._cal_setting(m.coach_id, 'notice', 24, 0, 720), public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 5, p_start, v_end, v_item) f
      where f = p_start) then
    return jsonb_build_object('status', 'taken');
  end if;
  perform set_config('clarity.booking', 'on', true);
  if v_late then
    update public.coach_sessions set outcome = 'late_cancel', written_up_at = now() where id = s.id;
    update public.coach_bookings set status = 'cancelled', cancelled_at = now(), late_cancel = true where session_id = s.id and status = 'booked';
    delete from public.coach_cal_items where id = v_item;
    insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes)
    values (v_new, s.coach_id, s.profile_id, s.engagement_id, s.kind, p_start, s.minutes);
    insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id)
    values (v_new_item, s.coach_id, 'client_call', 'work', m.name, p_start, v_end, m.time_zone, 'zoom', s.profile_id, v_new);
    insert into public.coach_bookings (coach_id, item_id, session_id, profile_id, name, time_zone, starts_at, ends_at, source, moved_from, moved_at)
    values (s.coach_id, v_new_item, v_new, s.profile_id, m.name, m.time_zone, p_start, v_end, 'client', s.starts_at, now());
  else
    v_new := s.id;
    update public.coach_sessions set starts_at = p_start where id = s.id;
    update public.coach_cal_items set starts_at = p_start, ends_at = v_end where id = v_item;
    update public.coach_bookings set moved_from = starts_at, moved_at = now(), starts_at = p_start, ends_at = v_end where session_id = s.id and status = 'booked';
  end if;
  perform set_config('clarity.booking', '', true);
  perform public._coach_notify(m.coach_id, 'booking', m.name || ' moved a session', case when v_late then 'With under 24 hours’ notice.' end, 'session', v_new);
  return jsonb_build_object('status', 'moved', 'late', v_late, 'session_id', v_new, 'starts_at', p_start, 'ends_at', v_end);
exception when unique_violation then
  perform set_config('clarity.booking', '', true);
  return jsonb_build_object('status', 'taken');
end;
$$;
revoke all on function public.my_session_move(uuid, timestamptz, boolean) from public, anon;
grant execute on function public.my_session_move(uuid, timestamptz, boolean) to authenticated;

-- The client cancels one of their own sessions still to come. The same
-- late rule: under 24 hours it answers 'late' first, and going on keeps the
-- session as a late cancellation. With more notice it is simply taken off.
-- status: cancelled | late | not_found.
create or replace function public.my_session_cancel(p_session uuid, p_late_ok boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
  s public.coach_sessions%rowtype;
  v_late boolean;
begin
  select * into m from public._my_coaching();
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  select * into s from public.coach_sessions x
  where x.id = p_session and x.profile_id = m.profile_id and x.coach_id = m.coach_id and x.outcome is null and x.starts_at > now() for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  -- 099: past the coach's cut-off the client changes nothing themselves; the page says to contact the coach.
  if public._cal_too_late(m.coach_id, s.starts_at) then
    return jsonb_build_object('status', 'too_late', 'cutoff_hours', public._cal_cutoff_hours(m.coach_id));
  end if;
  v_late := s.starts_at - now() < interval '24 hours';
  if v_late and not coalesce(p_late_ok, false) then return jsonb_build_object('status', 'late', 'late', true); end if;
  perform set_config('clarity.booking', 'on', true);
  update public.coach_bookings set status = 'cancelled', cancelled_at = now(), late_cancel = v_late where session_id = s.id and status = 'booked';
  delete from public.coach_cal_items where session_id = s.id;
  if v_late then
    update public.coach_sessions set outcome = 'late_cancel', written_up_at = now() where id = s.id;
  else
    delete from public.coach_sessions where id = s.id;
  end if;
  perform set_config('clarity.booking', '', true);
  perform public._coach_notify(m.coach_id, 'booking', m.name || ' cancelled a session', case when v_late then 'With under 24 hours’ notice.' end, 'session', s.id);
  return jsonb_build_object('status', 'cancelled', 'late', v_late);
end;
$$;
revoke all on function public.my_session_cancel(uuid, boolean) from public, anon;
grant execute on function public.my_session_cancel(uuid, boolean) to authenticated;

-- link_move and link_cancel (073's, word for word, with the cut-off first)
create or replace function public.link_move(p_token text, p_start timestamptz, p_late_ok boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  m record;
  s public.coach_sessions%rowtype;
  v_item uuid;
  v_late boolean;
  v_end timestamptz;
  v_new uuid := gen_random_uuid();
  v_new_item uuid := gen_random_uuid();
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) <> 'open' or l.kind <> 'session' then return jsonb_build_object('status', 'not_found'); end if;
  select * into m from public._link_coaching(l.profile_id);
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  perform public._cal_lock(m.coach_id);
  select * into s from public.coach_sessions x
   where x.id = l.target_id and x.profile_id = m.profile_id and x.coach_id = m.coach_id and x.outcome is null and x.starts_at > now() for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  -- 099: past the coach's cut-off the client changes nothing themselves; the page says to contact the coach.
  if public._cal_too_late(m.coach_id, s.starts_at) then
    return jsonb_build_object('status', 'too_late', 'cutoff_hours', public._cal_cutoff_hours(m.coach_id));
  end if;
  v_late := s.starts_at - now() < make_interval(hours => m.notice_hours);
  if v_late and not coalesce(p_late_ok, false) then return jsonb_build_object('status', 'late', 'late', true); end if;
  if p_start is null or extract(minute from (p_start at time zone m.time_zone))::integer % 15 <> 0 or extract(second from p_start) <> 0 then
    return jsonb_build_object('status', 'quarter');
  end if;
  v_end := p_start + make_interval(mins => s.minutes);
  select i.id into v_item from public.coach_cal_items i where i.session_id = s.id;
  if not exists (select 1 from public._cal_free_times(m.coach_id, 'hours', s.minutes, 15, 15,
      public._cal_setting(m.coach_id, 'notice', 24, 0, 720), public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 5, p_start, v_end, v_item) f
      where f = p_start) then
    return jsonb_build_object('status', 'taken');
  end if;
  -- Inside the notice the old session counts as used and a new one is booked: only while the package has one left.
  if v_late and s.engagement_id is not null and m.sessions_total is not null
     and coalesce(m.sessions_held, 0) + (select count(*) from public.coach_sessions y where y.engagement_id = s.engagement_id and y.outcome is null) >= m.sessions_total then
    return jsonb_build_object('status', 'none_left');
  end if;
  perform set_config('clarity.booking', 'on', true);
  if v_late then
    update public.coach_sessions set outcome = 'late_cancel', written_up_at = now() where id = s.id;
    update public.coach_bookings set status = 'cancelled', cancelled_at = now(), late_cancel = true where session_id = s.id and status = 'booked';
    delete from public.coach_cal_items where id = v_item;
    insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes)
    values (v_new, s.coach_id, s.profile_id, s.engagement_id, s.kind, p_start, s.minutes);
    insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id)
    values (v_new_item, s.coach_id, 'client_call', 'work', m.name, p_start, v_end, m.time_zone, 'zoom', s.profile_id, v_new);
    insert into public.coach_bookings (coach_id, item_id, session_id, profile_id, name, email, time_zone, starts_at, ends_at, source, moved_from, moved_at)
    values (s.coach_id, v_new_item, v_new, s.profile_id, m.name, l.email, m.time_zone, p_start, v_end, 'client', s.starts_at, now());
    update public.one_click_links set target_id = v_new,
      cancelled = jsonb_build_object('session_id', s.id, 'starts_at', s.starts_at, 'minutes', s.minutes, 'late', true,
                                     'invite_sent', s.invite_sent_at is not null, 'emailed_at', null)
     where id = l.id;
  else
    v_new := s.id;
    update public.coach_sessions set starts_at = p_start where id = s.id;
    update public.coach_cal_items set starts_at = p_start, ends_at = v_end where id = v_item;
    update public.coach_bookings set moved_from = starts_at, moved_at = now(), starts_at = p_start, ends_at = v_end where session_id = s.id and status = 'booked';
  end if;
  perform set_config('clarity.booking', '', true);
  update public.one_click_links set done_at = now(), done = 'moved' where id = l.id;
  perform public._coach_notify(m.coach_id, 'booking', m.name || ' moved a session',
    case when v_late then 'With under ' || m.notice_hours || ' hours’ notice.' end, 'session', v_new);
  return jsonb_build_object('status', 'moved', 'late', v_late, 'session_id', v_new, 'starts_at', p_start, 'ends_at', v_end, 'time_zone', m.time_zone);
exception
  when unique_violation then
    perform set_config('clarity.booking', '', true);
    return jsonb_build_object('status', 'taken');
  when check_violation then
    perform set_config('clarity.booking', '', true);
    return jsonb_build_object('status', 'cooling', 'bookable_from', public._link_bookable_from(l.profile_id));
end;
$$;
revoke all on function public.link_move(text, timestamptz, boolean) from public;
grant execute on function public.link_move(text, timestamptz, boolean) to anon, authenticated;

-- Cancels the link's session (as 051's my_session_cancel, with the agreement's own notice). Cancelled, it hands back the
-- client's own booking link (book_token) while their package has a session to book.
-- status: cancelled | late | not_found.
create or replace function public.link_cancel(p_token text, p_late_ok boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  m record;
  s public.coach_sessions%rowtype;
  v_late boolean;
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) <> 'open' or l.kind <> 'session' then return jsonb_build_object('status', 'not_found'); end if;
  select * into m from public._link_coaching(l.profile_id);
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  select * into s from public.coach_sessions x
   where x.id = l.target_id and x.profile_id = m.profile_id and x.coach_id = m.coach_id and x.outcome is null and x.starts_at > now() for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  -- 099: past the coach's cut-off the client changes nothing themselves; the page says to contact the coach.
  if public._cal_too_late(m.coach_id, s.starts_at) then
    return jsonb_build_object('status', 'too_late', 'cutoff_hours', public._cal_cutoff_hours(m.coach_id));
  end if;
  v_late := s.starts_at - now() < make_interval(hours => m.notice_hours);
  if v_late and not coalesce(p_late_ok, false) then return jsonb_build_object('status', 'late', 'late', true); end if;
  perform set_config('clarity.booking', 'on', true);
  update public.coach_bookings set status = 'cancelled', cancelled_at = now(), late_cancel = v_late where session_id = s.id and status = 'booked';
  delete from public.coach_cal_items where session_id = s.id;
  if v_late then
    update public.coach_sessions set outcome = 'late_cancel', written_up_at = now() where id = s.id;
  else
    delete from public.coach_sessions where id = s.id;
  end if;
  perform set_config('clarity.booking', '', true);
  update public.one_click_links set done_at = now(), done = 'cancelled',
    cancelled = jsonb_build_object('session_id', s.id, 'starts_at', s.starts_at, 'minutes', s.minutes, 'late', v_late,
                                   'invite_sent', s.invite_sent_at is not null, 'emailed_at', null)
   where id = l.id;
  perform public._coach_notify(m.coach_id, 'booking', m.name || ' cancelled a session',
    case when v_late then 'With under ' || m.notice_hours || ' hours’ notice.' end, 'session', s.id);
  -- "Book another time": the client's own booking link, while their package has a session to book.
  return jsonb_build_object('status', 'cancelled', 'late', v_late, 'invite_sent', s.invite_sent_at is not null,
    'book_token', case when m.engagement_id is not null and l.profile_email is not null
                        and (m.sessions_total is null or coalesce(m.sessions_held, 0)
                             + (select count(*) from public.coach_sessions y where y.engagement_id = m.engagement_id and y.outcome is null) < m.sessions_total)
                       then public._link_make(l.coach_id, l.profile_id, 'book', null) ->> 'token' end);
end;
$$;
revoke all on function public.link_cancel(text, boolean) from public;
grant execute on function public.link_cancel(text, boolean) to anon, authenticated;

-- ---------------------------------------------------------------- 2. Open for calls every week (096's free times, with the weekly pattern)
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
    union all
    -- 099: Open for calls every week, each day's first span and any further ones.
    select ((d.d::date + (o.o ->> 'from')::time) at time zone v_zone), ((d.d::date + (o.o ->> 'to')::time) at time zone v_zone)
    from generate_series((v_lo at time zone v_zone)::date::timestamp, (v_hi at time zone v_zone)::date::timestamp, interval '1 day') as d(d)
    cross join lateral (select v_open -> (array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])[extract(dow from d.d)::integer + 1] as h) h
    cross join lateral (select h.h as o where jsonb_typeof(h.h) = 'object'
                        union all
                        select x.x from jsonb_array_elements(case when jsonb_typeof(h.h -> 'more') = 'array' then h.h -> 'more' else '[]'::jsonb end) as x(x)) as o(o)
    where p_source = 'open' and jsonb_typeof(o.o) = 'object'
      and (o.o ->> 'from') ~ '^([01]\d|2[0-3]):[0-5]\d$' and (o.o ->> 'to') ~ '^([01]\d|2[0-3]):[0-5]\d$' and (o.o ->> 'to') > (o.o ->> 'from')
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

-- ---------------------------------------------------------------- 3. alerts in the portal only
-- A question arrives whole: the detail may hold 2,000 characters (049 had 240).
do $$
declare c text;
begin
  for c in select con.conname from pg_constraint con
            where con.conrelid = 'public.coach_notifications'::regclass and con.contype = 'c'
              and pg_get_constraintdef(con.oid) ilike '%detail%' loop
    execute format('alter table public.coach_notifications drop constraint %I', c);
  end loop;
end
$$;
alter table public.coach_notifications add constraint coach_notifications_detail_099 check (char_length(detail) <= 2000);

-- The server's events, told in the portal: to the coach given, or to every active owner when none is.
create or replace function public.coach_event_note(p_kind text, p_title text, p_detail text, p_item_kind text, p_item uuid, p_coach uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c uuid;
  n integer := 0;
begin
  for c in select x.id from public.coaches x
            where x.active and ((p_coach is not null and x.id = p_coach) or (p_coach is null and x.role = 'owner')) loop
    insert into public.coach_notifications (coach_id, kind, title, detail, item_kind, item_id)
    values (c, p_kind, left(btrim(p_title), 160), left(p_detail, 2000), p_item_kind, p_item);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.coach_event_note(text, text, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.coach_event_note(text, text, text, text, uuid, uuid) to service_role;

-- Paid: told once, when an invoice first becomes paid (Stripe's webhook, a mark as settled, any way).
create or replace function public._invoice_paid_note_099()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_who text;
  v_number text;
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    v_who := coalesce(nullif(btrim(coalesce((select p.name from public.client_profiles p where p.id = new.profile_id), '')), ''),
                      nullif(btrim(coalesce(new.payer_name, '')), ''), 'A client');
    v_number := coalesce(nullif(btrim(coalesce(to_jsonb(new) ->> 'stripe_number', '')), ''),
                         case when new.number is not null then 'CLARITY-' || lpad(new.number::text, 4, '0') end);
    perform public._coach_notify(new.coach_id, 'payment',
      left(v_who || ' settled ' || coalesce('invoice ' || v_number, 'an invoice'), 160), null, 'invoice', new.id);
  end if;
  return new;
end;
$$;
revoke all on function public._invoice_paid_note_099() from public, anon, authenticated;
drop trigger if exists invoice_paid_note_099 on public.invoices;
create trigger invoice_paid_note_099 after insert or update of status on public.invoices
  for each row execute function public._invoice_paid_note_099();

do $log$
begin
  if to_regprocedure('public.record_migration(integer,text)') is not null then
    perform public.record_migration(99, '099_cutoff_open_week_and_portal_alerts');
  end if;
end
$log$;

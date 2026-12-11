-- =============================================================================
-- 204: a client's move to the session's own time is no change, on the server too (cycle 41, B575; NEXT.md 11 Dec
-- 05:22 answer 6; Google Calendar records nothing when an event is dropped back on its own slot).
--
-- B544 (cycle 39) stopped every screen from sending a move to the session's own time. But my_session_move() (My
-- coaching's Move) and link_move() (a one-click session link's Move) still took one sent straight to the database (an
-- old tab, a hand-made request): they wrote moved_from and moved_at on the booking, touched the calendar row (which
-- queued a "moved" notice through 095's triggers), alerted the coach "… moved a session" and, for the link, closed it as
-- done. A move inside the notice even cancelled the session as a late cancel and booked it again at the same time.
--
--   my_session_move() and link_move(): 198's copies, word for word but for the lines marked 204: once the caller's
--   session is found, a new time equal to its own start answers { status: 'unchanged', session_id, starts_at } and
--   writes nothing at all (no booking, calendar or session change, no notice, no alert, the link still open). Asked
--   before the cut-off, the pause and the notice, since none of them matter when nothing changes.
-- No table changes. Nothing changes who reads what. Safe to run twice. Needs 198.
-- Test: supabase/204_move_to_own_time_unchanged_test.sql (ends 204 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if to_regprocedure('public._client_pause_at(uuid, uuid, timestamptz)') is null or to_regprocedure('public._link_row(text)') is null
     or to_regprocedure('public.my_session_move(uuid, timestamptz, boolean)') is null or to_regprocedure('public.link_move(text, timestamptz, boolean)') is null then
    raise exception '204 needs 198 first.';
  end if;
end
$$;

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
  v_place_kind text;
  v_location text;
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
  -- 204 (B575): a move to the session's own time is no change. Nothing is updated, so no moved record, no notice (095's
  -- triggers), no alert to the coach, and the link stays open, as Google Calendar does nothing when an event is dropped
  -- back where it was. Asked before the cut-off and the pause, which only matter for a real change.
  if p_start is not null and p_start = s.starts_at then
    return jsonb_build_object('status', 'unchanged', 'session_id', s.id, 'starts_at', s.starts_at);
  end if;
  -- 099: past the coach's cut-off the client changes nothing themselves; the page says to contact the coach.
  if public._cal_too_late(m.coach_id, s.starts_at) then
    return jsonb_build_object('status', 'too_late', 'cutoff_hours', public._cal_cutoff_hours(m.coach_id));
  end if;
  -- 198 (B490): a new time inside a pause of the client's agreement is refused, as 195 refuses a booking there, before
  -- a late move is asked about. The coach can still move it (booking_move and the calendar, unchanged).
  if public._client_pause_at(m.profile_id, m.coach_id, p_start) is not null then
    return jsonb_build_object('status', 'paused', 'paused_from', public._client_pause_at(m.profile_id, m.coach_id, p_start) ->> 'from',
                              'paused_to', public._client_pause_at(m.profile_id, m.coach_id, p_start) ->> 'to');
  end if;
  v_late := s.starts_at - now() < interval '24 hours';
  if v_late and not coalesce(p_late_ok, false) then return jsonb_build_object('status', 'late', 'late', true); end if;
  if p_start is null or extract(minute from (p_start at time zone m.time_zone))::integer % 15 <> 0 or extract(second from p_start) <> 0 then
    return jsonb_build_object('status', 'quarter');
  end if;
  v_end := p_start + make_interval(mins => s.minutes);
  select i.id, i.place_kind, i.location into v_item, v_place_kind, v_location from public.coach_cal_items i where i.session_id = s.id;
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
    insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, location, profile_id, session_id)
    values (v_new_item, s.coach_id, 'client_call', 'work', m.name, p_start, v_end, m.time_zone, coalesce(v_place_kind, 'zoom'), v_location, s.profile_id, v_new);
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
  v_place_kind text;
  v_location text;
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
  -- 204 (B575): a move to the session's own time is no change. Nothing is updated, so no moved record, no notice (095's
  -- triggers), no alert to the coach, and the link stays open, as Google Calendar does nothing when an event is dropped
  -- back where it was. Asked before the cut-off and the pause, which only matter for a real change.
  if p_start is not null and p_start = s.starts_at then
    return jsonb_build_object('status', 'unchanged', 'session_id', s.id, 'starts_at', s.starts_at);
  end if;
  -- 099: past the coach's cut-off the client changes nothing themselves; the page says to contact the coach.
  if public._cal_too_late(m.coach_id, s.starts_at) then
    return jsonb_build_object('status', 'too_late', 'cutoff_hours', public._cal_cutoff_hours(m.coach_id));
  end if;
  -- 198 (B490): a new time inside a pause of the client's agreement is refused, as 195 refuses a booking there, before
  -- a late move is asked about. The coach can still move it (booking_move and the calendar, unchanged).
  if public._client_pause_at(m.profile_id, m.coach_id, p_start) is not null then
    return jsonb_build_object('status', 'paused', 'paused_from', public._client_pause_at(m.profile_id, m.coach_id, p_start) ->> 'from',
                              'paused_to', public._client_pause_at(m.profile_id, m.coach_id, p_start) ->> 'to');
  end if;
  v_late := s.starts_at - now() < make_interval(hours => m.notice_hours);
  if v_late and not coalesce(p_late_ok, false) then return jsonb_build_object('status', 'late', 'late', true); end if;
  if p_start is null or extract(minute from (p_start at time zone m.time_zone))::integer % 15 <> 0 or extract(second from p_start) <> 0 then
    return jsonb_build_object('status', 'quarter');
  end if;
  v_end := p_start + make_interval(mins => s.minutes);
  select i.id, i.place_kind, i.location into v_item, v_place_kind, v_location from public.coach_cal_items i where i.session_id = s.id;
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
    insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, location, profile_id, session_id)
    values (v_new_item, s.coach_id, 'client_call', 'work', m.name, p_start, v_end, m.time_zone, coalesce(v_place_kind, 'zoom'), v_location, s.profile_id, v_new);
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

select public.record_migration(204, '204_move_to_own_time_unchanged');

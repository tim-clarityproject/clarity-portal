-- =============================================================================
-- 198: a client can't move a session into a pause (cycle 36, B490; NEXT.md 10 Dec 18:22 answer 4a: (a), J1), and a
-- funded client reads their workshop's typed place (B491, wrong words).
--
-- 195 (B467) closed booking inside a pause of the client's own signed coaching agreement, and left every time inside a
-- pause out of my_booking_times() and link_times(), so neither a booking nor a move offers one. But the two move
-- functions (118's my_session_move, My coaching's Move, and link_move, a one-click session link's Move) had no pause
-- test, so a move sent straight to the database (an old tab, a time chosen before the coach paused, a hand-made request)
-- still put a session inside the pause. A paused agreement means no sessions the client books or moves into it, as
-- Calendly refuses a reschedule into time the host has blocked. The coach can still move a session anywhere
-- (booking_move and the calendar's own edit, unchanged), as the coach can still book one in (195).
--
--   1. my_session_move() and link_move(): 118's copies, refusing a new time inside a pause with { status: 'paused',
--      paused_from, paused_to } (195's _client_pause_at: the day on the coach's clock, both days included, paused_to
--      null for an open-ended pause), before a late move is asked about, as my_session_book() and link_book() refuse.
--      The session stays where it was.
--   2. link_pause(token): for an open booking or session link, the pause today is inside ({ from, to }) or null, so a
--      one-click session link's Move says "Coaching is paused until Fri 15 Jan. Ask Alex if you'd like a session before
--      then." over the times after the pause (or, open-ended, with no times), as My coaching's Move does from
--      my_booking_state(). Nothing else about the link or the client is answered.
--   3. _funded_oneoff(terms) (B491; 196's, with `where`): a workshop's typed place ("Lakeshore Rowing Club, Chicago",
--      oneoff.where, carried from its engagement since cycle 36) is a non-money part, so a client an organisation funds
--      reads it on the Read and the PDF beside the day and "In person", as the self-funded client does. Still never its
--      price, deposit, settling or instalments. _agreement_client_view() and quote_open() call it, unchanged.
--   4. coach_bookings_fill_lead_email (B485): a booking into a lead with no email fills the lead's email; a lead's own
--      email is kept.
-- Each copy is word for word but for the lines marked 198. Nothing changes who reads what. Safe to run twice.
-- Needs 118, 195 and 196. Test: supabase/198_no_client_move_into_a_pause_test.sql (ends 198 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if to_regprocedure('public._client_pause_at(uuid, uuid, timestamptz)') is null or to_regprocedure('public._link_row(text)') is null
     or to_regprocedure('public.my_session_move(uuid, timestamptz, boolean)') is null or to_regprocedure('public._funded_oneoff(jsonb)') is null then
    raise exception '198 needs 118, 195 and 196 first.';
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

create or replace function public.link_pause(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l record;
  m record;
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) <> 'open' or l.kind not in ('book', 'session') then return null; end if;
  select * into m from public._link_coaching(l.profile_id);
  if not found then return null; end if;
  return public._client_pause_at(l.profile_id, m.coach_id, now());
end;
$$;
revoke all on function public.link_pause(text) from public;
grant execute on function public.link_pause(text) to anon, authenticated;

-- B491: a workshop's non-money parts as a funded reader sees them: its day, its place and (198) the place typed for it.
create or replace function public._funded_oneoff(p_terms jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p_terms -> 'oneoff') = 'object'
              then jsonb_build_object('oneoff', jsonb_strip_nulls(jsonb_build_object('on', p_terms -> 'oneoff' -> 'on', 'place', p_terms -> 'oneoff' -> 'place',
                                                                                     'where', p_terms -> 'oneoff' -> 'where')))
              else '{}'::jsonb end;
$$;
revoke all on function public._funded_oneoff(jsonb) from public, anon, authenticated, service_role;

-- 4. B485 (S35-1, B340 reopened; NEXT.md 10 Dec 17:22 answer 1): a booking into a lead that has no email fills the
--    lead's email from the booking, as Calendly and HubSpot fill the contact from the booking form. A lead that already
--    has an email keeps it, and only the booking's own lead (same coach) is touched. A trigger, so 184's booking_make
--    stays as it is.
create or replace function public.coach_bookings_fill_lead_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.lead_id is not null and nullif(btrim(coalesce(new.email, '')), '') is not null then
    update public.coach_leads l
       set email = lower(btrim(new.email))
     where l.id = new.lead_id
       and l.coach_id = new.coach_id
       and nullif(btrim(coalesce(l.email, '')), '') is null;
  end if;
  return new;
end;
$$;
revoke all on function public.coach_bookings_fill_lead_email() from public, anon, authenticated;
drop trigger if exists coach_bookings_fill_lead_email on public.coach_bookings;
create trigger coach_bookings_fill_lead_email after insert on public.coach_bookings
  for each row execute function public.coach_bookings_fill_lead_email();
comment on function public.coach_bookings_fill_lead_email() is
  'B485 (198): a booking into a lead with no email fills the lead''s email from the booking; a lead''s own email is kept.';


select public.record_migration(198, '198_no_client_move_into_a_pause');

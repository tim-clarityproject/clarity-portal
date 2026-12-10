-- =============================================================================
-- 195: a client can't book inside a pause (cycle 35, B467; NEXT.md 10 Dec 15:22 answer 1: (a), J1).
--
-- A paused agreement means no new bookings from the client, as Calendly hides its slots while the host is away. Until
-- now my_booking_state() (My coaching's Book a session) and link_open()'s 'book' answer (a one-click booking link) had
-- no pause test, so a client whose agreement was paused was offered times inside the pause (cycle 34's sweep: Ava's
-- link offered Fri 11 Dec while paused). "Pauses leave sessions booked inside them for now" is about sessions already
-- booked; it doesn't cover new ones. The coach can still book a client in from the calendar (booking_make, unchanged).
--
--   1. public._client_pause_on(profile, day): the pause of the client's own signed coaching agreement covering that
--      calendar day ({ from, to }; `to` null for an open-ended pause), else null. A pause runs from paused_from to
--      paused_to, both days included (endDate.js's pauseStage: the pause's last day is paused_to). The server's own.
--   2. public._client_pause_at(profile, coach, instant): the same for the day the instant falls on in the coach's zone
--      (_cal_coach_zone: an agreement's days are on the coach's clock, time-zones.md rule 12). The server's own.
--   3. my_booking_state(): 140's copy, with status 'paused' and 'paused_from', 'paused_to' while today is inside a
--      pause, before any times are asked for ("Coaching is paused until Fri 15 Jan. Ask Alex if you'd like a session
--      before then.", src/lib/coaching/pausedBooking.js).
--   4. my_booking_times() and link_times(): 118's copies, leaving out every time whose day is inside a pause (a pause
--      still to come included), so neither a booking nor a move offers one.
--   5. my_session_book() and link_book(): 118's copies, refusing a start inside a pause with { status: 'paused',
--      paused_from, paused_to }, as a late change is refused with 'too_late'.
--   6. link_open(): 156's copy, its 'book' answer carrying 'paused' ({ from, to } while today is inside one, else null).
-- Each copy is word for word but for the lines marked 195. Nothing changes who reads what. Safe to run twice.
-- Needs 118, 140, 156. Test: supabase/195_no_client_booking_in_a_pause_test.sql (ends 195 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if to_regprocedure('public._engagement_session_price(uuid, uuid)') is null or to_regprocedure('public._link_state(record)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'agreements' and column_name = 'paused_from') then
    raise exception '195 needs 065, 118, 140 and 156 first.';
  end if;
end
$$;

create or replace function public._client_pause_on(p_profile uuid, p_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('from', a.paused_from, 'to', a.paused_to)
    from public.agreements a
   where a.profile_id = p_profile and a.kind = 'coaching' and a.status = 'signed'
     and a.paused_from is not null and p_day is not null
     and a.paused_from <= p_day and (a.paused_to is null or a.paused_to >= p_day)
   order by a.paused_from
   limit 1;
$$;
revoke all on function public._client_pause_on(uuid, date) from public, anon, authenticated, service_role;

create or replace function public._client_pause_at(p_profile uuid, p_coach uuid, p_at timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public._client_pause_on(p_profile, (p_at at time zone public._cal_coach_zone(p_coach))::date);
$$;
revoke all on function public._client_pause_at(uuid, uuid, timestamptz) from public, anon, authenticated, service_role;

create or replace function public.my_booking_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m record;
  w record;
  v_used integer;
  v_offer jsonb;
  v_pause jsonb;
begin
  select * into m from public._my_coaching();
  if not found then return jsonb_build_object('status', 'no_coach'); end if;
  -- 195 (B467): while today is inside a pause of the client's agreement, booking is closed, said before any times.
  v_pause := public._client_pause_at(m.profile_id, m.coach_id, now());
  if v_pause is not null then
    return jsonb_build_object('status', 'paused', 'paused_from', v_pause ->> 'from', 'paused_to', v_pause ->> 'to', 'engaged', m.engagement_id is not null);
  end if;
  select * into w from public._engagement_place(m.engagement_id);
  -- 118: the lengths the client may book (the usual one first) and where the sessions are.
  v_offer := jsonb_build_object('lengths', to_jsonb(public._engagement_lengths(m.engagement_id, m.minutes)), 'place_kind', w.place_kind, 'place', w.place,
                                -- 140 (B124): the price a session is invoiced at, only for a client who's charged per booking.
                                'price', public._engagement_session_price(m.engagement_id, m.profile_id));
  if m.engagement_id is null or m.sessions_total is null then
    return jsonb_build_object('status', 'open', 'engaged', m.engagement_id is not null, 'total', null, 'booked_or_held', null) || v_offer;
  end if;
  v_used := coalesce(m.sessions_held, 0) + (select count(*) from public.coach_sessions s where s.engagement_id = m.engagement_id and s.outcome is null)::integer;
  return jsonb_build_object('status', case when v_used >= m.sessions_total then 'none_left' else 'open' end,
                            'engaged', true, 'total', m.sessions_total, 'booked_or_held', v_used) || v_offer;
end;
$$;

create or replace function public.my_booking_times(p_from timestamptz, p_to timestamptz, p_minutes integer default null)
returns table (starts_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m record;
begin
  select * into m from public._my_coaching();
  if not found then return; end if;
  -- 118: only a length the engagement offers (051 took 30, 60 or 90).
  if p_minutes is not null and not (p_minutes = any (public._engagement_lengths(m.engagement_id, m.minutes))) then return; end if;
  return query
  select f from public._cal_free_times(m.coach_id, 'hours', coalesce(p_minutes, m.minutes), 15, 15,
    public._cal_setting(m.coach_id, 'notice', 24, 0, 720), public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 5, p_from, p_to) f
   -- 195 (B467): never a time inside a pause of the client's agreement.
   where public._client_pause_at(m.profile_id, m.coach_id, f) is null;
end;
$$;

create or replace function public.my_session_book(p_start timestamptz, p_minutes integer default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
  w record;
  v_minutes integer;
  v_end timestamptz;
  v_session uuid := gen_random_uuid();
  v_item uuid := gen_random_uuid();
  v_booking uuid := gen_random_uuid();
begin
  select * into m from public._my_coaching();
  if not found then return jsonb_build_object('status', 'no_coach'); end if;
  v_minutes := coalesce(p_minutes, m.minutes);
  -- 118: only a length the engagement offers, at the engagement's place.
  if not (v_minutes = any (public._engagement_lengths(m.engagement_id, m.minutes))) then return jsonb_build_object('status', 'taken'); end if;
  select * into w from public._engagement_place(m.engagement_id);
  if p_start is null or extract(minute from (p_start at time zone m.time_zone))::integer % 15 <> 0 or extract(second from p_start) <> 0 then
    return jsonb_build_object('status', 'quarter');
  end if;
  -- 195 (B467): a start inside a pause of the client's agreement is refused, as a late change is ('too_late'),
  -- before anything else is asked of it.
  if public._client_pause_at(m.profile_id, m.coach_id, p_start) is not null then
    return jsonb_build_object('status', 'paused', 'paused_from', public._client_pause_at(m.profile_id, m.coach_id, p_start) ->> 'from',
                              'paused_to', public._client_pause_at(m.profile_id, m.coach_id, p_start) ->> 'to');
  end if;
  v_end := p_start + make_interval(mins => v_minutes);
  perform public._cal_lock(m.coach_id);
  if m.engagement_id is not null and m.sessions_total is not null
     and m.sessions_held + (select count(*) from public.coach_sessions s where s.engagement_id = m.engagement_id and s.outcome is null) >= m.sessions_total then
    return jsonb_build_object('status', 'none_left');
  end if;
  if not exists (select 1 from public.my_booking_times(p_start, v_end, v_minutes) f where f.starts_at = p_start) then
    return jsonb_build_object('status', 'taken');
  end if;
  perform set_config('clarity.booking', 'on', true);
  insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes, place)
  values (v_session, m.coach_id, m.profile_id, m.engagement_id, 'coaching', p_start, v_minutes, case when w.place_kind = 'in_person' then left(w.place, 120) end);
  insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, location, profile_id, session_id)
  values (v_item, m.coach_id, 'client_call', 'work', m.name, p_start, v_end, m.time_zone, w.place_kind, w.place, m.profile_id, v_session);
  insert into public.coach_bookings (id, coach_id, item_id, session_id, profile_id, name, time_zone, starts_at, ends_at, source)
  values (v_booking, m.coach_id, v_item, v_session, m.profile_id, m.name, m.time_zone, p_start, v_end, 'client');
  perform set_config('clarity.booking', '', true);
  perform public._coach_notify(m.coach_id, 'booking', m.name || ' booked a session', null, 'session', v_session);
  return jsonb_build_object('status', 'booked', 'session_id', v_session, 'starts_at', p_start, 'ends_at', v_end, 'time_zone', m.time_zone,
                            'minutes', v_minutes, 'place_kind', w.place_kind);
exception when unique_violation then
  perform set_config('clarity.booking', '', true);
  return jsonb_build_object('status', 'taken');
end;
$$;

create or replace function public.link_times(p_token text, p_from timestamptz, p_to timestamptz, p_minutes integer)
returns table (starts_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l record;
  m record;
  v_minutes integer;
  v_item uuid;
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) <> 'open' or l.kind not in ('book', 'session') then return; end if;
  select * into m from public._link_coaching(l.profile_id);
  if not found then return; end if;
  if l.kind = 'book' and coalesce((select f.blocked from public._link_settle_first(l.profile_id) f), false) then return; end if;
  if l.kind = 'book' and exists (select 1 from public.coach_sessions y where y.profile_id = l.profile_id and y.coach_id = l.coach_id
                                   and y.outcome is null and y.starts_at > now()) then return; end if;
  v_minutes := coalesce(p_minutes, m.minutes);
  if l.kind = 'book' and not (v_minutes = any (public._engagement_lengths(m.engagement_id, m.minutes))) then return; end if;
  if l.kind = 'session' then
    select x.minutes, i.id into v_minutes, v_item from public.coach_sessions x left join public.coach_cal_items i on i.session_id = x.id
     where x.id = l.target_id and x.profile_id = l.profile_id and x.outcome is null and x.starts_at > now();
    if not found then return; end if;
  end if;
  return query
  select f from public._cal_free_times(m.coach_id, 'hours', v_minutes, 15, 15,
    public._cal_setting(m.coach_id, 'notice', 24, 0, 720), public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 5,
    greatest(p_from, now(), coalesce(public._link_bookable_from(l.profile_id), now())), least(p_to, now() + interval '100 days'), v_item) f
   -- 195 (B467): never a time inside a pause of the client's agreement, booking or moving.
   where public._client_pause_at(m.profile_id, m.coach_id, f) is null;
end;
$$;
revoke all on function public.link_times(text, timestamptz, timestamptz, integer) from public;
grant execute on function public.link_times(text, timestamptz, timestamptz, integer) to anon, authenticated;

create or replace function public.link_book(p_token text, p_start timestamptz, p_minutes integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  m record;
  w record;
  v_minutes integer;
  v_end timestamptz;
  v_session uuid := gen_random_uuid();
  v_item uuid := gen_random_uuid();
  v_first record;
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) <> 'open' or l.kind <> 'book' then return jsonb_build_object('status', 'ended'); end if;
  select * into m from public._link_coaching(l.profile_id);
  if not found then return jsonb_build_object('status', 'ended'); end if;
  v_minutes := coalesce(p_minutes, m.minutes);
  if not (v_minutes = any (public._engagement_lengths(m.engagement_id, m.minutes))) then return jsonb_build_object('status', 'taken'); end if;
  select * into w from public._engagement_place(m.engagement_id);
  if p_start is null or extract(minute from (p_start at time zone m.time_zone))::integer % 15 <> 0 or extract(second from p_start) <> 0 then
    return jsonb_build_object('status', 'quarter');
  end if;
  -- 195 (B467): a start inside a pause of the client's agreement is refused, as a late change is ('too_late'),
  -- before anything else is asked of it.
  if public._client_pause_at(m.profile_id, m.coach_id, p_start) is not null then
    return jsonb_build_object('status', 'paused', 'paused_from', public._client_pause_at(m.profile_id, m.coach_id, p_start) ->> 'from',
                              'paused_to', public._client_pause_at(m.profile_id, m.coach_id, p_start) ->> 'to');
  end if;
  v_end := p_start + make_interval(mins => v_minutes);
  perform public._cal_lock(m.coach_id);
  if exists (select 1 from public.coach_sessions y where y.profile_id = m.profile_id and y.coach_id = m.coach_id and y.outcome is null and y.starts_at > now()) then
    return jsonb_build_object('status', 'booked_already', 'starts_at',
      (select min(y.starts_at) from public.coach_sessions y where y.profile_id = m.profile_id and y.coach_id = m.coach_id and y.outcome is null and y.starts_at > now()));
  end if;
  select * into v_first from public._link_settle_first(l.profile_id);
  if v_first.blocked then return jsonb_build_object('status', 'settle_first', 'settle_url', v_first.hosted_url); end if;
  if m.engagement_id is not null and m.sessions_total is not null
     and m.sessions_held + (select count(*) from public.coach_sessions s where s.engagement_id = m.engagement_id and s.outcome is null) >= m.sessions_total then
    return jsonb_build_object('status', 'none_left');
  end if;
  if not exists (select 1 from public._cal_free_times(m.coach_id, 'hours', v_minutes, 15, 15,
      public._cal_setting(m.coach_id, 'notice', 24, 0, 720), public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 5, p_start, v_end) f
      where f = p_start) then
    return jsonb_build_object('status', 'taken');
  end if;
  perform set_config('clarity.booking', 'on', true);
  insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes, place)
  values (v_session, m.coach_id, m.profile_id, m.engagement_id, 'coaching', p_start, v_minutes, case when w.place_kind = 'in_person' then left(w.place, 120) end);
  insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, location, profile_id, session_id)
  values (v_item, m.coach_id, 'client_call', 'work', m.name, p_start, v_end, m.time_zone, w.place_kind, w.place, m.profile_id, v_session);
  insert into public.coach_bookings (coach_id, item_id, session_id, profile_id, name, email, time_zone, starts_at, ends_at, source)
  values (m.coach_id, v_item, v_session, m.profile_id, m.name, l.email, m.time_zone, p_start, v_end, 'client');
  perform set_config('clarity.booking', '', true);
  update public.one_click_links set done_at = now(), done = 'booked' where id = l.id;
  perform public._coach_notify(m.coach_id, 'booking', m.name || ' booked a session', 'From their booking link.', 'session', v_session);
  return jsonb_build_object('status', 'booked', 'session_id', v_session, 'starts_at', p_start, 'ends_at', v_end, 'time_zone', m.time_zone,
                            'minutes', v_minutes, 'place_kind', w.place_kind);
exception
  when unique_violation then
    perform set_config('clarity.booking', '', true);
    return jsonb_build_object('status', 'taken');
  when check_violation then
    perform set_config('clarity.booking', '', true);
    return jsonb_build_object('status', 'cooling', 'bookable_from', public._link_bookable_from(l.profile_id));
end;
$$;
revoke all on function public.link_book(text, timestamptz, integer) from public;
grant execute on function public.link_book(text, timestamptz, integer) to anon, authenticated;

create or replace function public.link_open(p_token text, p_item uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  m record;
  v_state text;
  v_base jsonb;
  v_out jsonb;
  s record;
  v_zone text;
  v_first record;
  v_sid uuid;
  v_sat timestamptz;
  v_recap text;
begin
  select * into l from public._link_row(p_token);
  if not found then return null; end if;
  v_state := public._link_state(l);
  v_base := jsonb_build_object('kind', l.kind, 'coach_first', l.coach_first, 'coach_full', l.coach_full, 'coach_email', l.coach_email,
    'first_name', split_part(l.profile_name, ' ', 1), 'has_account', l.profile_user is not null, 'time_zone', l.profile_zone,
    'ended_by', case when l.ended_at is not null then l.ended_by end);
  if v_state <> 'open' then
    return v_base || jsonb_build_object('state', v_state);
  end if;
  if (select auth.uid()) is null or (select auth.uid()) is distinct from l.coach_user then
    update public.one_click_links set opened_at = coalesce(opened_at, now()), last_opened_at = now(), opens = least(opens + 1, 1000000)
     where id = l.id;
  end if;

  if l.kind = 'agreement' then
    if not public._link_target_ok(l.profile_id, 'agreement', l.target_id) then
      return v_base || jsonb_build_object('state', 'ended');
    end if;
    if (select auth.uid()) is null or (select auth.uid()) is distinct from l.coach_user then
      insert into public.agreement_link_opens (coach_id, version_id, who) values (l.coach_id, l.target_id, 'client') on conflict do nothing;
    end if;
    select * into v_first from public._link_settle_first(l.profile_id);
    return v_base || jsonb_build_object('state', 'open', 'agreement', public._agreement_client_view(l.target_id),
      'fingerprint', public._link_print(l.target_id),
      'signed_here', exists (select 1 from public.link_signatures g where g.version_id = l.target_id),
      -- The business's name and number (068, Settings, Business), for "This agreement is between …".
      'business', (select jsonb_strip_nulls(jsonb_build_object('company_name', fs.company_name, 'company_number', fs.company_number))
                     from public.finance_settings fs join public.coaches c on c.id = fs.coach_id
                    where c.role = 'owner' order by c.created_at limit 1),
      -- The first invoice to settle after signing (its Stripe page), for a client who settles it themselves.
      'first_invoice', (select jsonb_build_object('hosted_url', i.hosted_url, 'status', i.status, 'total_minor', i.total_minor, 'currency', i.currency)
                          from public.invoices i join public.agreement_versions v on v.id = l.target_id
                         where i.agreement_id = v.agreement_id and i.instalment_n = 1 and i.status in ('sent', 'paid') and v.funded_by is null
                         order by i.created_at limit 1));
  end if;

  if l.kind = 'session' then
    select * into m from public._link_coaching(l.profile_id);
    select x.*, i.meeting_link, i.place_kind, i.location, i.time_zone as item_zone into s
      from public.coach_sessions x left join public.coach_cal_items i on i.session_id = x.id
     where x.id = l.target_id and x.profile_id = l.profile_id;
    if not found then
      return v_base || jsonb_build_object('state', case when l.done = 'cancelled' then 'cancelled' else 'ended' end);
    end if;
    v_zone := coalesce(nullif(s.item_zone, ''), l.profile_zone);
    return v_base || jsonb_build_object('state', 'open', 'session', jsonb_build_object(
      'id', s.id, 'starts_at', s.starts_at, 'minutes', s.minutes, 'outcome', s.outcome, 'time_zone', v_zone,
      'place_kind', coalesce(s.place_kind, 'zoom'), 'location', s.location,
      -- The Zoom link only while it can be joined soon (from a day before), never long ahead.
      'meeting_link', case when s.starts_at - now() < interval '1 day' and s.meeting_link ~ '^https://' then s.meeting_link end,
      'has_meeting_link', s.meeting_link ~ '^https://',
      'past', s.starts_at <= now(), 'late', s.starts_at - now() < make_interval(hours => coalesce(m.notice_hours, 24)),
      'notice_hours', coalesce(m.notice_hours, 24),
      'number', case when s.engagement_id is not null then coalesce(m.sessions_held, 0)
                     + (select count(*) from public.coach_sessions y where y.engagement_id = s.engagement_id and y.outcome is null and y.starts_at <= s.starts_at)::integer end,
      'total', m.sessions_total));
  end if;

  if l.kind = 'book' then
    select * into m from public._link_coaching(l.profile_id);
    if not found then return v_base || jsonb_build_object('state', 'ended'); end if;
    select * into v_first from public._link_settle_first(l.profile_id);
    return v_base || jsonb_build_object('state', 'open', 'book', jsonb_build_object(
      'minutes', m.minutes, 'lengths', to_jsonb(public._engagement_lengths(m.engagement_id, m.minutes)),
      'place_kind', (select b.place_kind from public._engagement_place(m.engagement_id) b), 'place', (select b.place from public._engagement_place(m.engagement_id) b),
      -- 140 (B124): the price a session is invoiced at, only for a client who's charged per booking.
      'price', public._engagement_session_price(m.engagement_id, m.profile_id),
      'total', m.sessions_total,
      'next', case when m.engagement_id is not null then coalesce(m.sessions_held, 0)
                   + (select count(*) from public.coach_sessions y where y.engagement_id = m.engagement_id and y.outcome is null)::integer + 1 end,
      'none_left', m.engagement_id is not null and m.sessions_total is not null
                   and coalesce(m.sessions_held, 0) + (select count(*) from public.coach_sessions y where y.engagement_id = m.engagement_id and y.outcome is null) >= m.sessions_total,
      'settle_first', coalesce(v_first.blocked, false), 'settle_url', case when v_first.blocked then v_first.hosted_url end,
      'upcoming', (select min(y.starts_at) from public.coach_sessions y where y.profile_id = l.profile_id and y.coach_id = l.coach_id
                    and y.outcome is null and y.starts_at > now()),
      'bookable_from', public._link_bookable_from(l.profile_id),
      'ahead_weeks', public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 'notice_hours', public._cal_setting(m.coach_id, 'notice', 24, 0, 720),
      'coach_time_zone', public._cal_coach_zone(m.coach_id),
      -- 195 (B467): the pause today is inside, if any ({ from, to }), so the page says so with no times.
      'paused', public._client_pause_at(l.profile_id, m.coach_id, now())));
  end if;

  if l.kind = 'summary' then
    select x.id, x.starts_at, x.recap into v_sid, v_sat, v_recap from public.coach_sessions x
     where (x.profile_id = l.profile_id or x.group_id in (select gm.group_id from public.coach_group_members gm where gm.profile_id = l.profile_id)) and x.coach_id = l.coach_id and x.recap_sent_at is not null and nullif(btrim(coalesce(x.recap, '')), '') is not null
       and (p_item is null or x.id = p_item)
     order by x.starts_at desc limit 1;
    if v_sid is null and p_item is not null then
      return v_base || jsonb_build_object('state', 'open', 'summary', null, 'missing', true);
    end if;
    return v_base || jsonb_build_object('state', 'open',
      'summary', case when v_sid is not null then jsonb_build_object('id', v_sid, 'starts_at', v_sat, 'recap', v_recap,
        'actions', coalesce((select jsonb_agg(jsonb_build_object('title', a.title,
                                 'done', case when exists (select 1 from public.coach_sessions gs where gs.id = v_sid and gs.group_id is not null) then x.done_at is not null else a.done_at is not null end,
                                 'happened', case when exists (select 1 from public.coach_sessions gs where gs.id = v_sid and gs.group_id is not null) then x.happened else a.happened end)
                               order by a.position, a.created_at)
                               from public.coach_session_actions a
                               left join public.coach_session_action_people x on x.action_id = a.id and x.profile_id = l.profile_id
                              where a.session_id = v_sid and a.send), '[]'::jsonb)) end,
      'earlier', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'starts_at', e.starts_at) order by e.starts_at desc)
                            from (select x.id, x.starts_at from public.coach_sessions x
                                   where (x.profile_id = l.profile_id or x.group_id in (select gm.group_id from public.coach_group_members gm where gm.profile_id = l.profile_id)) and x.coach_id = l.coach_id and x.recap_sent_at is not null
                                     and nullif(btrim(coalesce(x.recap, '')), '') is not null and x.id is distinct from v_sid
                                   order by x.starts_at desc limit 60) e), '[]'::jsonb));
  end if;

  if l.kind = 'hours' then
    -- Hours only: no block price or hourly rate (30 Nov 13:57). The block in minutes is worked out here from the
    -- agreement's own figures, each top-up invoiced (not voided) counted, as 065's my_hours() does.
    select v_base || jsonb_build_object('state', 'open', 'hours', jsonb_build_object(
      'work', coalesce(v.terms #>> '{hours,work}', v.terms ->> 'work'),
      'block_minutes', case when coalesce((v.terms #>> '{hours,rateMinor}')::numeric, 0) > 0
                            then floor((v.terms #>> '{hours,blockMinor}')::numeric
                                       * (1 + (select count(*) from public.invoices ti where ti.agreement_id = a.id and ti.kind = 'top_up' and ti.status <> 'void'))
                                       * 60 / (v.terms #>> '{hours,rateMinor}')::numeric)::integer end,
      'used_minutes', coalesce((select sum(greatest(0, round(extract(epoch from (t.ended_at - t.started_at)) / 60)))::integer
                                  from public.time_entries t where t.engagement_id = a.engagement_id and t.ended_at is not null), 0),
      'entries', coalesce((select jsonb_agg(jsonb_build_object(
                    'day', (t.started_at at time zone l.profile_zone)::date,
                    'minutes', greatest(0, round(extract(epoch from (t.ended_at - t.started_at)) / 60))::integer,
                    'note', t.note) order by t.started_at desc)
                  from public.time_entries t where t.engagement_id = a.engagement_id and t.ended_at is not null), '[]'::jsonb)))
      into v_out
      from public.agreements a
      join public.agreement_versions v on v.agreement_id = a.id and v.version = a.current_version and v.status = 'signed'
     where a.id = l.target_id and a.profile_id = l.profile_id and a.agreement_kind = 'hours';
    return coalesce(v_out, v_base || jsonb_build_object('state', 'open', 'hours', null));
  end if;
  return null;
end;
$$;

revoke all on function public.link_open(text, uuid) from public;
grant execute on function public.link_open(text, uuid) to anon, authenticated, service_role;

select public.record_migration(195, '195_no_client_booking_in_a_pause');

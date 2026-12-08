-- =============================================================================
-- 118: clients book the length and place of their own engagement (item 61, S15/FM2; cycle 5, 8 Dec 2026).
--
-- Before this a session could only be 30, 60 or 90 minutes (050's check) and every call a client booked themselves
-- (My coaching, a one-click link) was on Zoom, whatever their engagement said. Now:
--   1. public.session_length_ok(minutes): a session is 15 minutes to 4 hours, in steps of 15 (the lengths the
--      engagement form picks from). coach_sessions.minutes takes any of them (050's check replaced).
--   2. engagements.session_lengths (the lengths the client may book, the usual one first; null keeps default_minutes
--      alone), engagements.place_kind ('zoom' | 'phone' | 'in_person'; null is Zoom, as before) and engagements.place
--      (the address for in person, the number for a phone call).
--   3. public._engagement_lengths(engagement, usual) and public._engagement_place(engagement): what the booking
--      functions offer. With no engagement, the usual lengths (30, 45, 60, 90, 120), the usual one first, on Zoom.
--   4. my_booking_times and my_session_book (051), link_times and link_book (073) take only the engagement's own
--      lengths (link_times and link_book gain an overload with p_minutes; the old ones book the usual length) and make
--      the call at the engagement's place (a phone call carries the number as its location; no Zoom is made for it,
--      api/_sessionNotices.js). my_booking_state (103) and link_open (080) tell the page the lengths and the place.
--   5. _my_coaching and _link_coaching (103), coach_cal_items_follow and booking_make (051) take any session length;
--      my_session_move and link_move (099) keep the call's own place when a late move books it again.
-- Every function keeps its signature, its grants and who reads what; the copies are word for word but for the lines
-- named above. Safe to run twice. Needs 050, 051, 073, 080, 099 and 103.
-- Tests: supabase/118_engagement_lengths_and_place_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.my_booking_state()') is null or to_regprocedure('public._cal_too_late(uuid, timestamptz)') is null
     or to_regprocedure('public.link_open(text, uuid)') is null then
    raise exception '118 needs 080, 099 and 103 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. any session length
create or replace function public.session_length_ok(p_minutes integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_minutes is not null and p_minutes between 15 and 240 and p_minutes % 15 = 0;
$$;
grant execute on function public.session_length_ok(integer) to anon, authenticated, service_role;

do $c$
declare
  v_name text;
begin
  -- 050's inline check (minutes in (30, 60, 90)) is named by Postgres; find it by what it says, then replace it.
  for v_name in
    select c.conname from pg_constraint c
     where c.conrelid = 'public.coach_sessions'::regclass and c.contype = 'c'
       and pg_get_constraintdef(c.oid) ilike '%minutes%' and c.conname <> 'coach_sessions_minutes_118'
  loop
    execute format('alter table public.coach_sessions drop constraint %I', v_name);
  end loop;
  if not exists (select 1 from pg_constraint where conname = 'coach_sessions_minutes_118') then
    alter table public.coach_sessions add constraint coach_sessions_minutes_118 check (public.session_length_ok(minutes));
  end if;
end
$c$;

-- ---------------------------------------------------------------- 2. the engagement's lengths and place
alter table public.engagements add column if not exists session_lengths integer[];
alter table public.engagements add column if not exists place_kind text;
alter table public.engagements add column if not exists place text;

create or replace function public.session_lengths_ok(p_lengths integer[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_lengths is null or (cardinality(p_lengths) between 1 and 6
    and not exists (select 1 from unnest(p_lengths) x where not public.session_length_ok(x)));
$$;

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'engagements_session_lengths_118') then
    alter table public.engagements add constraint engagements_session_lengths_118 check (public.session_lengths_ok(session_lengths));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'engagements_place_kind_118') then
    alter table public.engagements add constraint engagements_place_kind_118 check (place_kind is null or place_kind in ('zoom', 'phone', 'in_person'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'engagements_place_118') then
    alter table public.engagements add constraint engagements_place_118 check (place is null or char_length(place) <= 200);
  end if;
end
$c$;

comment on column public.engagements.session_lengths is 'The session lengths the client may book, the usual one first (118); null: default_minutes alone.';
comment on column public.engagements.place_kind is 'Where sessions are (118): zoom, phone or in_person; null is Zoom.';
comment on column public.engagements.place is 'The address for in person, or the number for a phone call (118).';

-- ---------------------------------------------------------------- 3. what a booking offers
create or replace function public._engagement_lengths(p_engagement uuid, p_usual integer)
returns integer[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select case when e.session_lengths is not null and cardinality(e.session_lengths) > 0 then e.session_lengths
                 else array[case when public.session_length_ok(e.default_minutes) then e.default_minutes else 60 end] end
       from public.engagements e where e.id = p_engagement),
    -- No engagement: the usual lengths, the usual one first.
    array[coalesce(case when public.session_length_ok(p_usual) then p_usual end, 60)]
      || array(select x from unnest(array[30, 45, 60, 90, 120]) x where x <> coalesce(case when public.session_length_ok(p_usual) then p_usual end, 60)));
$$;
revoke all on function public._engagement_lengths(uuid, integer) from public, anon, authenticated, service_role;

create or replace function public._engagement_place(p_engagement uuid)
returns table (place_kind text, place text)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select e.place_kind from public.engagements e where e.id = p_engagement), 'zoom'),
         (select nullif(btrim(e.place), '') from public.engagements e where e.id = p_engagement and e.place_kind in ('phone', 'in_person'));
$$;
revoke all on function public._engagement_place(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 4. the client's own booking, at the engagement's length and place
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
    public._cal_setting(m.coach_id, 'notice', 24, 0, 720), public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 5, p_from, p_to) f;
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
begin
  select * into m from public._my_coaching();
  if not found then return jsonb_build_object('status', 'no_coach'); end if;
  select * into w from public._engagement_place(m.engagement_id);
  -- 118: the lengths the client may book (the usual one first) and where the sessions are.
  v_offer := jsonb_build_object('lengths', to_jsonb(public._engagement_lengths(m.engagement_id, m.minutes)), 'place_kind', w.place_kind, 'place', w.place);
  if m.engagement_id is null or m.sessions_total is null then
    return jsonb_build_object('status', 'open', 'engaged', m.engagement_id is not null, 'total', null, 'booked_or_held', null) || v_offer;
  end if;
  v_used := coalesce(m.sessions_held, 0) + (select count(*) from public.coach_sessions s where s.engagement_id = m.engagement_id and s.outcome is null)::integer;
  return jsonb_build_object('status', case when v_used >= m.sessions_total then 'none_left' else 'open' end,
                            'engaged', true, 'total', m.sessions_total, 'booked_or_held', v_used) || v_offer;
end;
$$;

-- One-click booking links: the same, with the length chosen on the link's page (p_minutes); the older two-argument
-- forms book the usual length, as before.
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
    greatest(p_from, now(), coalesce(public._link_bookable_from(l.profile_id), now())), least(p_to, now() + interval '100 days'), v_item) f;
end;
$$;
revoke all on function public.link_times(text, timestamptz, timestamptz, integer) from public;
grant execute on function public.link_times(text, timestamptz, timestamptz, integer) to anon, authenticated;

create or replace function public.link_times(p_token text, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select f.starts_at from public.link_times(p_token, p_from, p_to, null::integer) f;
$$;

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

create or replace function public.link_book(p_token text, p_start timestamptz)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select public.link_book(p_token, p_start, null::integer);
$$;

-- ---------------------------------------------------------------- 5. the copies (word for word but for the lines in the header)
create or replace function public._my_coaching()
returns table (profile_id uuid, coach_id uuid, name text, time_zone text, engagement_id uuid, minutes integer, sessions_total integer, sessions_held integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.coach_id, p.name, case when public.zone_is_real(p.time_zone) then p.time_zone else public._cal_coach_zone(p.coach_id) end,
         e.id, case when public.session_length_ok(e.default_minutes) then e.default_minutes else 60 end,
         -- Only a set number of sessions has a count (FM1): with each pack bought, none set being no count.
         case when coalesce(e.kind, 'sessions') = 'sessions' then
           nullif(coalesce(e.sessions_total, 0) + coalesce((select sum(k.sessions) from public.engagement_packs k where k.engagement_id = e.id), 0), 0)::integer
         end,
         coalesce(e.sessions_held, 0)
  from public.client_profiles p
  join public.coaches c on c.id = p.coach_id and c.active
  left join lateral (select x.* from public.engagements x where x.profile_id = p.id and x.coach_id = p.coach_id and x.status = 'active'
                     order by x.created_at desc limit 1) e on true
  where p.user_id = (select auth.uid()) and p.merged_into is null and p.status <> 'past'
  limit 1;
$$;

create or replace function public._link_coaching(p_profile uuid)
returns table (profile_id uuid, coach_id uuid, name text, time_zone text, engagement_id uuid, minutes integer,
               sessions_total integer, sessions_held integer, notice_hours integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.coach_id, p.name, case when public.zone_is_real(p.time_zone) then p.time_zone else public._cal_coach_zone(p.coach_id) end,
         e.id, case when public.session_length_ok(e.default_minutes) then e.default_minutes else 60 end,
         -- Only a set number of sessions has a count (FM1), with each pack bought; none set is no count.
         case when coalesce(e.kind, 'sessions') = 'sessions' then
           nullif(coalesce(e.sessions_total, 0) + coalesce((select sum(k.sessions) from public.engagement_packs k where k.engagement_id = e.id), 0), 0)::integer
         end,
         e.sessions_held,
         coalesce((select case when (v.terms ->> 'noticeHours') ~ '^[0-9]{1,3}$' and (v.terms ->> 'noticeHours')::integer between 0 and 720
                               then (v.terms ->> 'noticeHours')::integer end
                     from public.agreements a
                     join public.agreement_versions v on v.agreement_id = a.id and v.version = a.current_version and v.status = 'signed'
                    where a.profile_id = p.id and a.kind = 'coaching' and a.status = 'signed'
                    order by v.client_signed_at desc nulls last limit 1), 24)
  from public.client_profiles p
  join public.coaches c on c.id = p.coach_id and c.active
  left join lateral (select x.* from public.engagements x where x.profile_id = p.id and x.coach_id = p.coach_id and x.status = 'active'
                     order by x.created_at desc limit 1) e on true
  where p.id = p_profile and p.merged_into is null and p.status <> 'past';
$$;

create or replace function public.coach_cal_items_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_minutes integer;
begin
  if coalesce(current_setting('clarity.booking', true), '') = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return null;
  end if;
  if tg_op = 'DELETE' then
    update public.coach_bookings b set status = 'cancelled', cancelled_at = now()
    where b.item_id = old.id and b.status = 'booked';
    return old;
  end if;
  if new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at then
    v_minutes := (extract(epoch from (new.ends_at - new.starts_at)) / 60)::integer;
    if new.session_id is not null then
      update public.coach_sessions s
      set starts_at = new.starts_at, minutes = case when public.session_length_ok(v_minutes) then v_minutes else s.minutes end
      where s.id = new.session_id and (s.starts_at is distinct from new.starts_at or (public.session_length_ok(v_minutes) and s.minutes <> v_minutes));
    end if;
    update public.coach_bookings b
    set moved_from = case when b.starts_at is distinct from new.starts_at then b.starts_at else b.moved_from end,
        moved_at = case when b.starts_at is distinct from new.starts_at then now() else b.moved_at end,
        starts_at = new.starts_at, ends_at = new.ends_at,
        moved_in_google_at = coalesce(new.moved_in_google_at, b.moved_in_google_at)
    where b.item_id = new.id and b.status = 'booked';
  end if;
  return null;
end;
$$;

create or replace function public.booking_make(
  p_key uuid, p_start timestamptz, p_name text, p_email text, p_zone text,
  p_answers jsonb default '{}'::jsonb, p_early_late boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t jsonb := public._booking_target(p_key);
  -- A name is what can be seen of it: spaces of every kind, unseen characters and control characters are no name.
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '[\s\u00A0\u200B-\u200F\u2028-\u202E\u2060\uFEFF[:cntrl:]]+', ' ', 'g'));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_coach uuid;
  v_minutes integer;
  v_end timestamptz;
  v_item uuid := gen_random_uuid();
  v_booking uuid := gen_random_uuid();
  v_key uuid := gen_random_uuid();
  v_lead uuid;
  v_profile uuid;
  v_session uuid;
  v_kind text;
begin
  if t is null then return jsonb_build_object('status', 'not_found'); end if;
  if t ->> 'state' <> 'open' then return jsonb_build_object('status', t ->> 'state'); end if;
  if char_length(v_name) not between 1 and 120 then return jsonb_build_object('status', 'name'); end if;
  if v_email = '' or not public.one_email_ok(v_email) then return jsonb_build_object('status', 'email'); end if;
  if not public.zone_is_real(p_zone) then return jsonb_build_object('status', 'zone'); end if;
  if jsonb_typeof(coalesce(p_answers, '{}'::jsonb)) <> 'object' or pg_column_size(coalesce(p_answers, '{}'::jsonb)) > 20000 then
    return jsonb_build_object('status', 'too_long');
  end if;
  v_coach := (t ->> 'coach_id')::uuid;
  v_minutes := (t ->> 'minutes')::integer;
  -- A start nobody could be offered (years away, or at the edge of what a date can hold) is simply not free: never a raw error.
  if p_start is not null and not (p_start between now() - interval '1 day' and now() + interval '2 years') then
    return jsonb_build_object('status', 'taken');
  end if;
  -- A quarter hour in the booker's own time.
  if p_start is null or extract(minute from (p_start at time zone p_zone))::integer % 15 <> 0 or extract(second from p_start) <> 0 then
    return jsonb_build_object('status', 'quarter');
  end if;
  if not coalesce(p_early_late, false) and not public._cal_sociable(p_start, v_minutes, p_zone) then
    return jsonb_build_object('status', 'hours');
  end if;
  v_end := p_start + make_interval(mins => v_minutes);

  perform public._cal_lock(v_coach);
  -- Read again now the lock is held (the break-it tester, 20 Nov): two people with one single-use link, choosing
  -- different starts in the same moment, both read it as open before either held the lock, and both were booked.
  t := public._booking_target(p_key);
  if t is null then return jsonb_build_object('status', 'not_found'); end if;
  if t ->> 'state' <> 'open' then return jsonb_build_object('status', t ->> 'state'); end if;
  if (select count(*) from public.coach_bookings b where b.coach_id = v_coach and b.status = 'booked'
        and lower(b.email) = v_email and b.starts_at > now()) >= 3 then
    return jsonb_build_object('status', 'too_many');
  end if;
  if (select count(*) from public.coach_bookings b where b.coach_id = v_coach and b.source in ('page', 'link')
        and b.created_at > now() - interval '24 hours') >= 30 then
    return jsonb_build_object('status', 'full');
  end if;
  if not exists (select 1 from public._cal_free_times(v_coach, t ->> 'source', v_minutes, (t ->> 'gap_before')::integer,
      (t ->> 'gap_after')::integer, (t ->> 'notice_hours')::integer, (t ->> 'ahead_weeks')::integer, (t ->> 'day_limit')::integer,
      p_start, v_end, null, (t ->> 'type_id')::uuid) f where f = p_start) then
    return jsonb_build_object('status', 'taken');
  end if;

  v_profile := (t ->> 'profile_id')::uuid;
  v_kind := case when v_profile is not null then 'client_call'
                 when t ->> 'type_key' = 'chemistry' then 'chemistry'
                 when t ->> 'type_key' = 'connection' then 'connection'
                 else 'other' end;
  perform set_config('clarity.booking', 'on', true);
  -- A link made for a client books one of their sessions.
  if v_profile is not null and public.session_length_ok(v_minutes) then
    v_session := gen_random_uuid();
    insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes)
    values (v_session, v_coach, v_profile,
            (select e.id from public.engagements e where e.profile_id = v_profile and e.coach_id = v_coach and e.status = 'active' order by e.created_at desc limit 1),
            'coaching', p_start, v_minutes);
  end if;
  insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id)
  values (v_item, v_coach, v_kind, 'work', v_name, p_start, v_end, p_zone, t ->> 'place_kind', v_profile, v_session);
  if coalesce((t ->> 'makes_lead')::boolean, false) then
    select l.id into v_lead from public.coach_leads l where l.coach_id = v_coach and lower(l.email) = v_email order by l.created_at limit 1;
    if v_lead is null then
      v_lead := gen_random_uuid();
      insert into public.coach_leads (id, coach_id, name, email, source, call_type_key, booking_id, time_zone, answers)
      values (v_lead, v_coach, v_name, v_email,
              case when t ->> 'target' = 'link' then 'single_use_link' when t ->> 'type_key' = 'chemistry' then 'chemistry_page'
                   when t ->> 'type_key' = 'connection' then 'connection_page' else 'booking_page' end,
              t ->> 'type_key', v_booking, p_zone, coalesce(p_answers, '{}'::jsonb));
    else
      update public.coach_leads set booking_id = v_booking where id = v_lead;
    end if;
  end if;
  insert into public.coach_bookings (id, coach_id, call_type_id, link_id, item_id, session_id, profile_id, lead_id, name, email,
                                     time_zone, starts_at, ends_at, answers, source, guest_key)
  values (v_booking, v_coach, (t ->> 'type_id')::uuid, (t ->> 'link_id')::uuid, v_item, v_session, v_profile, v_lead, v_name, v_email,
          p_zone, p_start, v_end, coalesce(p_answers, '{}'::jsonb), case when t ->> 'target' = 'link' then 'link' else 'page' end, v_key);
  if t ->> 'target' = 'link' then
    update public.coach_booking_links set used_at = now(), booking_id = v_booking where id = (t ->> 'link_id')::uuid;
  end if;
  perform set_config('clarity.booking', '', true);
  perform public._coach_notify(v_coach, 'booking', v_name || ' booked ' || (t ->> 'name'), null, 'booking', v_booking);
  return jsonb_build_object('status', 'booked', 'guest_key', v_key, 'starts_at', p_start, 'ends_at', v_end, 'time_zone', p_zone);
exception when unique_violation then
  perform set_config('clarity.booking', '', true);
  return jsonb_build_object('status', 'taken');
end;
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
    'first_name', split_part(l.profile_name, ' ', 1), 'has_account', l.profile_user is not null, 'time_zone', l.profile_zone);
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
      'coach_time_zone', public._cal_coach_zone(m.coach_id)));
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

select public.record_migration(118, '118_engagement_lengths_and_place');

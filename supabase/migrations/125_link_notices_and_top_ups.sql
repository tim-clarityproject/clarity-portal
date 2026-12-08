-- =============================================================================
-- 125: every booking is told, a Discovery call by link, and a block's top-up counted once it's settled
-- (cycle 5, round 2: the sweep's M44 and K50; B84, B86, B106).
--
--   1. B86: a call booked through a single-use link or a booking page is told by the server (follow-up 15: the
--      Google event, the Zoom meeting and one email), whatever its kind. Before it, a link for someone outside (a
--      sponsor call, a three-way, networking, "Other") made a call of kind 'other', which 095's _cal_notice_owned
--      doesn't own, so no coach_session_notices row was queued and nobody was told. 106's _cal_notice_poll (the second
--      test 095's trigger and guard ask) now also owns a call that a booking made through a link or a page points at,
--      and, while booking_make is writing it, the call it is making (clarity.booking_item), since the booking is
--      written after its call.
--   2. B84: a single-use link made for a Discovery call books a Discovery call (kind 'chemistry'), and its lead keeps
--      call_type_key 'chemistry'; booking_page gives a link's own email (for_email) so the visitor finds their name
--      and email filled in, as Calendly does.
--   3. B106: my_hours() counts a top-up's hours in the block only once its invoice is settled (status 'paid'); one
--      sent and still to settle is given apart (waiting_minutes, waiting_number), so the client reads "Another 13
--      hours 20 minutes are added once invoice CLARITY-10762 is settled." The coach's pages count the same
--      (duringAgreement.hoursState).
-- Signatures and grants unchanged. Safe to run twice. Needs 051, 065, 095, 106 and 118.
-- Tests: supabase/125_link_notices_and_top_ups_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public._cal_notice_poll(uuid,text,boolean,jsonb,uuid,uuid)') is null or to_regprocedure('public.my_hours()') is null
     or to_regprocedure('public.session_length_ok(integer)') is null then
    raise exception '125 needs 051, 065, 095, 106 and 118 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. a booked call is told, whatever its kind
-- A call a confirmed poll points to (106), or one a booking through a link or a page points to (125), or the one
-- booking_make is making now: one time with a time. A held time ('hold') never is.
create or replace function public._cal_notice_poll(p_id uuid, p_kind text, p_all_day boolean, p_repeat jsonb, p_series uuid, p_travel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_kind <> 'hold' and not coalesce(p_all_day, false) and p_repeat is null and p_series is null and p_travel is null
    and (exists (select 1 from public.coach_polls p where p.confirmed_item_id = p_id and p.status = 'confirmed')
         or exists (select 1 from public.coach_bookings b where b.item_id = p_id and b.source in ('link', 'page'))
         or (p_id is not null and coalesce(current_setting('clarity.booking_item', true), '') = p_id::text));
$$;
revoke all on function public._cal_notice_poll(uuid, text, boolean, jsonb, uuid, uuid) from public;
grant execute on function public._cal_notice_poll(uuid, text, boolean, jsonb, uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------- 1 and 2. booking_make (118's, with the two changes)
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
  v_discovery boolean := false;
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
  -- 125 (B84): a single-use link made for a Discovery call books a Discovery call.
  if t ->> 'target' = 'link' then
    select lower(btrim(l.purpose)) = 'discovery call' into v_discovery from public.coach_booking_links l where l.id = (t ->> 'link_id')::uuid;
  end if;
  v_kind := case when v_profile is not null then 'client_call'
                 when t ->> 'type_key' = 'chemistry' or coalesce(v_discovery, false) then 'chemistry'
                 when t ->> 'type_key' = 'connection' then 'connection'
                 else 'other' end;
  perform set_config('clarity.booking', 'on', true);
  -- 125 (B86): the call made here is told by the server whatever its kind (_cal_notice_poll reads this while the
  -- booking that points at it is still to be written).
  perform set_config('clarity.booking_item', v_item::text, true);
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
              coalesce(t ->> 'type_key', case when coalesce(v_discovery, false) then 'chemistry' end), v_booking, p_zone, coalesce(p_answers, '{}'::jsonb));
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
  perform set_config('clarity.booking_item', '', true);
  perform public._coach_notify(v_coach, 'booking', v_name || ' booked ' || (t ->> 'name'), null, 'booking', v_booking);
  return jsonb_build_object('status', 'booked', 'guest_key', v_key, 'starts_at', p_start, 'ends_at', v_end, 'time_zone', p_zone);
exception when unique_violation then
  perform set_config('clarity.booking', '', true);
  perform set_config('clarity.booking_item', '', true);
  return jsonb_build_object('status', 'taken');
end;
$$;


-- ---------------------------------------------------------------- 2. a link's own email, filled in
create or replace function public.booking_page(p_key uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'state', t.t ->> 'state', 'kind', t.t ->> 'target', 'name', t.t ->> 'name', 'description', t.t ->> 'description',
    'coach_first_name', (select c.display_first_name from public.coaches c where c.id = (t.t ->> 'coach_id')::uuid),
    'coach_full_name', (select nullif(btrim(c.full_name), '') from public.coaches c where c.id = (t.t ->> 'coach_id')::uuid),
    'coach_time_zone', public._cal_coach_zone((t.t ->> 'coach_id')::uuid),
    'minutes', (t.t ->> 'minutes')::integer, 'place_kind', t.t ->> 'place_kind', 'questions', t.t -> 'questions',
    'notice_hours', (t.t ->> 'notice_hours')::integer, 'ahead_weeks', (t.t ->> 'ahead_weeks')::integer,
    'for_name', t.t ->> 'for_name',
    -- 125: only while the link is still open, so a used or closed link never shows whose it was.
    'for_email', case when t.t ->> 'target' = 'link' and t.t ->> 'state' = 'open' then t.t ->> 'for_email' end)
  from (select public._booking_target(p_key) as t) t
  where t.t is not null;
$$;
revoke all on function public.booking_page(uuid) from public;
grant execute on function public.booking_page(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- 3. a top-up counts once it's settled
create or replace function public.my_hours()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Sign in to carry on.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'agreement_id', a.id, 'version_id', v.id, 'work', coalesce(v.terms #>> '{hours,work}', v.terms ->> 'work'),
      -- 125 (B106): the block with each top-up SETTLED, as the coach's page counts it (duringAgreement.hoursState).
      'block_minutes', case when coalesce((v.terms #>> '{hours,rateMinor}')::numeric, 0) > 0
                            then floor((v.terms #>> '{hours,blockMinor}')::numeric
                                       * (1 + (select count(*) from public.invoices ti where ti.agreement_id = a.id and ti.kind = 'top_up' and ti.status = 'paid'))
                                       * 60 / (v.terms #>> '{hours,rateMinor}')::numeric)::integer end,
      'top_ups', (select count(*)::integer from public.invoices ti where ti.agreement_id = a.id and ti.kind = 'top_up' and ti.status = 'paid'),
      -- A top-up sent and still to settle: its hours, said apart ("added once it's settled"), and its number.
      'waiting_minutes', case when coalesce((v.terms #>> '{hours,rateMinor}')::numeric, 0) > 0
                              then floor((v.terms #>> '{hours,blockMinor}')::numeric
                                         * (select count(*) from public.invoices ti where ti.agreement_id = a.id and ti.kind = 'top_up' and ti.status = 'sent')
                                         * 60 / (v.terms #>> '{hours,rateMinor}')::numeric)::integer else 0 end,
      'waiting_number', (select coalesce(nullif(btrim(ti.stripe_number), ''), case when ti.number is not null then 'CLARITY-' || ti.number::text end) from public.invoices ti
                          where ti.agreement_id = a.id and ti.kind = 'top_up' and ti.status = 'sent' order by ti.created_at desc limit 1),
      'rate_minor', case when v.funded_by is null then (v.terms #>> '{hours,rateMinor}')::bigint end,
      'block_minor', case when v.funded_by is null then (v.terms #>> '{hours,blockMinor}')::bigint end,
      'currency', case when v.funded_by is null then v.currency end,
      'used_minutes', coalesce((select sum(greatest(0, round(extract(epoch from (t.ended_at - t.started_at)) / 60)))::integer
                                  from public.time_entries t where t.engagement_id = a.engagement_id and t.ended_at is not null), 0),
      'entries', coalesce((select jsonb_agg(jsonb_build_object(
                    'day', (t.started_at at time zone coalesce(nullif(p.time_zone, ''), 'Europe/London'))::date,
                    'minutes', greatest(0, round(extract(epoch from (t.ended_at - t.started_at)) / 60))::integer,
                    'note', t.note) order by t.started_at desc)
                  from public.time_entries t where t.engagement_id = a.engagement_id and t.ended_at is not null), '[]'::jsonb))
      order by a.created_at desc)
    from public.agreements a
    join public.client_profiles p on p.id = a.profile_id
    join public.agreement_versions v on v.agreement_id = a.id and v.version = a.current_version and v.status = 'signed'
    where p.user_id = v_user and a.kind = 'coaching' and a.agreement_kind = 'hours'
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.my_hours() from public, anon;
grant execute on function public.my_hours() to authenticated;

select public.record_migration(125, '125_link_notices_and_top_ups');

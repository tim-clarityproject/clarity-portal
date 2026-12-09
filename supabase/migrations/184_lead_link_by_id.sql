-- =============================================================================
-- 184: a single-use link made from a lead books into that lead (cycle 30, alerts; sweep slice 0, B340, against B227).
--
-- The sweep (c6-link-leads-390): a single-use link made from Mateo Quispe-Huamán's lead page, booked by Mateo, made a
-- second Mateo lead ("may be in here twice") and left the first, with its organisation, value and next step, in New:
-- booking_make matched a lead by the email typed on the booking page only. A link now carries the lead it was made for
-- (coach_booking_links.lead_id, the coach's own lead only), and booking_make books into that lead by its id, never by
-- name; a link with no lead matches by email as before.
--
--   1. coach_booking_links.lead_id (references coach_leads, set null when the lead is deleted), and a trigger that
--      refuses a lead that isn't the link's coach's own (42501)
--   2. _booking_target (158's) carries 'lead_id'
--   3. booking_make (125's) books into the link's lead by its id
--   4. B345 (the same helper, cycle 30): coach_invite_states() (151's) also gives agreed_at, so Settings stops offering
--      Send the invite again to a coach who has set a password (the server refuses it then)
--
-- Safe to run twice. Needs 051, 125, 151 and 158. Nothing is sent; no data changes.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.booking_make(uuid,timestamptz,text,text,text,jsonb,boolean)') is null
     or to_regclass('public.coach_booking_links') is null or to_regclass('public.coach_leads') is null
     or to_regprocedure('public.coach_invite_states()') is null then
    raise exception '184 needs 051, 125, 151 and 158 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the link's lead
alter table public.coach_booking_links add column if not exists lead_id uuid references public.coach_leads (id) on delete set null;
create index if not exists coach_booking_links_lead_idx on public.coach_booking_links (lead_id);
comment on column public.coach_booking_links.lead_id is
  'The lead a single-use link was made for (184, B340): booking_make books into this lead by its id. Only the link''s coach''s own lead.';

create or replace function public._booking_link_lead_ok()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.lead_id is not null and not exists (select 1 from public.coach_leads l where l.id = new.lead_id and l.coach_id = new.coach_id) then
    raise exception 'A link''s lead must be the coach''s own.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public._booking_link_lead_ok() from public, anon, authenticated;
drop trigger if exists coach_booking_links_lead_ok on public.coach_booking_links;
create trigger coach_booking_links_lead_ok before insert or update of lead_id, coach_id on public.coach_booking_links
  for each row execute function public._booking_link_lead_ok();

-- ---------------------------------------------------------------- 2. 158's _booking_target, with the link's lead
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
      -- 184 (B340): the lead the link was made for, if any.
      'lead_id', l.lead_id,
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

-- ---------------------------------------------------------------- 3. 125's booking_make, into the link's lead by id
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
    -- 184 (B340): a single-use link made from a lead's page books into that lead, by its id, never another lead that
    -- shares its name or email; a link with no lead (or whose lead has gone) matches by email as before.
    if t ->> 'lead_id' is not null then
      select l.id into v_lead from public.coach_leads l where l.id = (t ->> 'lead_id')::uuid and l.coach_id = v_coach;
    end if;
    if v_lead is null then
      select l.id into v_lead from public.coach_leads l where l.coach_id = v_coach and lower(l.email) = v_email order by l.created_at limit 1;
    end if;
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
revoke all on function public.booking_make(uuid, timestamptz, text, text, text, jsonb, boolean) from public;
grant execute on function public.booking_make(uuid, timestamptz, text, text, text, jsonb, boolean) to anon, authenticated;

-- ---------------------------------------------------------------- 4. B345: an invited coach who has set a password
-- 151's coach_invite_states() said "not set up yet" (and Settings offered Send the invite again, which the server then
-- refuses) for a coach who had set a password and agreed but not yet turned the authenticator on. It now also gives
-- agreed_at: when the account carries the agreement (the same test the invite route uses, hasAgreed: the user's
-- terms_accepted), its terms_accepted_at where that reads as a time. Dates only, the owner only, at aal2, as 151.
-- The answer gains a column, so the function is made again (nothing depends on it).
create or replace function public._ts_or_null(p text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  return nullif(btrim(coalesce(p, '')), '')::timestamptz;
exception when others then
  return null;
end;
$$;
revoke all on function public._ts_or_null(text) from public, anon, authenticated;

drop function if exists public.coach_invite_states();
create function public.coach_invite_states()
returns table (coach_id uuid, invited_at timestamptz, set_up_at timestamptz, agreed_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() or not public.coach_code_ok() then
    raise exception 'Only the owner can do this.' using errcode = '42501';
  end if;
  return query
  select c.id, u.invited_at,
         case when a.user_id is null then null else coalesce(a.turned_on_at, a.codes_saved_at, a.updated_at) end,
         case when coalesce(u.raw_user_meta_data ->> 'terms_accepted', '') = 'true'
              then coalesce(public._ts_or_null(u.raw_user_meta_data ->> 'terms_accepted_at'), u.updated_at, u.created_at)
         end
    from public.coaches c
    join auth.users u on u.id = c.user_id
    left join public.coach_authenticators a on a.user_id = c.user_id
   where c.role <> 'owner';
end;
$$;
revoke all on function public.coach_invite_states() from public, anon;
grant execute on function public.coach_invite_states() to authenticated;

select public.record_migration(184, '184_lead_link_by_id');

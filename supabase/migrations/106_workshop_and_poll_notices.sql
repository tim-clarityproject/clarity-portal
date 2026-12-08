-- =============================================================================
-- 106: a workshop's registrants and a poll's people are told by the server (S12; FM14, FC11; cycle 4, 7 Dec 2026).
--
-- Found in the full sweep (C45, M42): someone who registered on a workshop's public page got nothing (no confirmation,
-- no calendar invite, no way to cancel their place), a poll emailed nobody, and confirming a poll's time sent no invite
-- when nobody asked was a client. Luma and Doodle do all three. This is 095's pattern (an outbox the triggers write and
-- the server tells, from the live site only), for workshops and polls:
--
--   1. workshops gain cancelled_at (the coach's Cancel the workshop) and notice_starts_at, notice_ends_at (the times
--      registrants were last told; the server's alone). workshop_attendees gain time_zone (the registrant's own, from
--      their device, so the email reads their clock) and told_at (the server's alone). coach_poll_people gain asked_at
--      (when the server emailed their link; the server's alone).
--   2. coach_invite_notices: one row each time someone registers or joins the waiting list (or is given a place), a
--      workshop moves or is cancelled, or someone is asked in a poll. The coach reads their own; only the triggers and
--      the server write.
--   3. Triggers write those rows. A registration made on the public page is due at once and wakes the live site through
--      095's pg_net wake; a change the coach makes waits 15 seconds (the page's Undo), as 095's do.
--   4. A poll's confirmed call is told as a call: 095's trigger and guard now also own a call that a confirmed poll
--      points to (coach_polls.confirmed_item_id), whatever its kind, so the server makes ONE Google event with everyone
--      asked as guests (or an .ics) and one email each, and tells them again when it moves or is cancelled.
--   5. Guards keep the server's columns when a device writes an older copy of a row back.
--   6. The public functions: workshop_page also says whether the workshop is cancelled and whether it is online (a place
--      that is a link is never shown on the open page: Luma shows the join link only to people registered);
--      workshop_register takes the registrant's time zone (a 5-argument form; the 4-argument one stays);
--      workshop_place and workshop_leave, by the attendee's own key, for "Cancel my place" in the confirmation email
--      (the coach is told in the portal only, follow-up 17).
--   7. invite_notices_claim, invite_notices_finish (the server's alone) and invite_notices_ready (signed in: the coach's
--      pages ask once whether the server now tells people, so they say so and offer Cancel the workshop).
--
-- The server: api/_inviteNotices.js, run by /api/session-notice (the same address and wake as 095) and every 15 minutes
-- with the reminders. Only the live site sends.
--
-- Additive and safe to run twice. Needs 049, 051 and 095.
-- Test: supabase/106_workshop_and_poll_notices_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.workshops') is null or to_regclass('public.workshop_attendees') is null
     or to_regclass('public.coach_poll_people') is null or to_regclass('public.coach_session_notices') is null
     or to_regprocedure('public._session_notice_wake()') is null or to_regprocedure('public._cal_notice_owned(text,boolean,jsonb,uuid,uuid)') is null then
    raise exception '106 needs 049, 051 and 095 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the columns
alter table public.workshops add column if not exists cancelled_at timestamptz;
alter table public.workshops add column if not exists notice_starts_at timestamptz;
alter table public.workshops add column if not exists notice_ends_at timestamptz;
comment on column public.workshops.cancelled_at is 'When the coach cancelled the workshop (106). Everyone registered or waiting is told.';
comment on column public.workshops.notice_starts_at is 'The start registrants were last told about (106). Written by the server only.';

alter table public.workshop_attendees add column if not exists time_zone text;
alter table public.workshop_attendees add column if not exists told_at timestamptz;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'workshop_attendees_time_zone_ok') then
    alter table public.workshop_attendees add constraint workshop_attendees_time_zone_ok check (time_zone is null or public.zone_name_ok(time_zone));
  end if;
end
$$;
comment on column public.workshop_attendees.time_zone is 'The registrant''s own zone, from their device on the public page (106), so their email reads their clock.';
comment on column public.workshop_attendees.told_at is 'When the server last emailed this person about the workshop (106). Written by the server only.';

alter table public.coach_poll_people add column if not exists asked_at timestamptz;
comment on column public.coach_poll_people.asked_at is 'When the server emailed this person their link (106). Written by the server only.';

-- ---------------------------------------------------------------- 2. the notices
create table if not exists public.coach_invite_notices (
  id             uuid primary key default gen_random_uuid(),
  coach_id       uuid not null references public.coaches (id) on delete cascade,
  what           text not null check (what in ('registered', 'waiting', 'moved', 'cancelled', 'asked')),
  workshop_id    uuid,
  attendee_id    uuid,
  poll_id        uuid,
  person_id      uuid,
  was_starts_at  timestamptz,
  was_ends_at    timestamptz,
  due_at         timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  claimed_at     timestamptz,
  tries          integer not null default 0,
  done_at        timestamptz,
  result         jsonb check (result is null or (jsonb_typeof(result) = 'object' and pg_column_size(result) <= 4096)),
  check (workshop_id is not null or poll_id is not null)
);
comment on table public.coach_invite_notices is
  'A workshop registration, move or cancel, or a poll''s ask, waiting for the server to email the people concerned (106). No foreign keys: the server reads the rows as they are when it runs, and skips what has gone. Written by the triggers and the server; its coach reads their own.';
create index if not exists coach_invite_notices_due_idx on public.coach_invite_notices (due_at, created_at) where done_at is null;
create index if not exists coach_invite_notices_coach_idx on public.coach_invite_notices (coach_id, created_at desc);

alter table public.coach_invite_notices enable row level security;
revoke all on table public.coach_invite_notices from anon, authenticated;
grant select on table public.coach_invite_notices to authenticated;
drop policy if exists "Coach reads own invite notices" on public.coach_invite_notices;
create policy "Coach reads own invite notices" on public.coach_invite_notices
  for select to authenticated using (coach_id = public.my_coach_id());

-- ---------------------------------------------------------------- 3. the triggers
-- Someone registered, joined the waiting list or was given a place, for a workshop still to come that isn't cancelled.
-- A registration on the public page (workshop_register: source 'page', registered now) is due at once and wakes the
-- live site; one the coach made (pasted, Give a place) waits for the page's Undo.
create or replace function public.workshop_attendees_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  w record;
  v_now boolean;
begin
  if new.status not in ('registered', 'waiting') then return null; end if;
  if tg_op = 'UPDATE' and old.status = new.status then return null; end if;
  select x.id, x.coach_id, x.starts_at, x.cancelled_at into w from public.workshops x where x.id = new.workshop_id;
  if w.id is null or w.starts_at is null or w.starts_at <= now() or w.cancelled_at is not null then return null; end if;
  -- At once only for the person's own registration (a new row, or a place they had cancelled taken again); a place the
  -- coach gives from the waiting list waits for the page's Undo.
  v_now := new.source = 'page' and (tg_op = 'INSERT' or old.status = 'cancelled') and new.registered_at >= now() - interval '1 second';
  insert into public.coach_invite_notices (coach_id, what, workshop_id, attendee_id, due_at)
  values (w.coach_id, case when new.status = 'registered' then 'registered' else 'waiting' end, w.id, new.id,
          case when v_now then now() else now() + interval '15 seconds' end);
  if v_now then perform public._session_notice_wake(); end if;
  return null;
end;
$$;
revoke all on function public.workshop_attendees_notice() from public, anon, authenticated;
drop trigger if exists workshop_attendees_notice on public.workshop_attendees;
create trigger workshop_attendees_notice after insert or update of status on public.workshop_attendees
  for each row execute function public.workshop_attendees_notice();

-- A workshop moved (its day or times) or cancelled, still to come: everyone registered or waiting is told.
create or replace function public.workshops_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.cancelled_at is not null and old.cancelled_at is null then
    if old.starts_at is not null and old.starts_at > now() then
      insert into public.coach_invite_notices (coach_id, what, workshop_id, was_starts_at, was_ends_at, due_at)
      values (new.coach_id, 'cancelled', new.id, old.starts_at, old.ends_at, now() + interval '15 seconds');
    end if;
    return null;
  end if;
  if new.cancelled_at is not null then return null; end if;
  if (new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at)
     and new.starts_at is not null and new.starts_at > now() and old.starts_at is not null then
    insert into public.coach_invite_notices (coach_id, what, workshop_id, was_starts_at, was_ends_at, due_at)
    values (new.coach_id, 'moved', new.id, old.starts_at, old.ends_at, now() + interval '15 seconds');
  end if;
  return null;
end;
$$;
revoke all on function public.workshops_notice() from public, anon, authenticated;
drop trigger if exists workshops_notice on public.workshops;
create trigger workshops_notice after update of starts_at, ends_at, cancelled_at on public.workshops
  for each row execute function public.workshops_notice();

-- Someone asked in an open poll, with an email: their link is emailed once the poll's Undo has passed.
create or replace function public.coach_poll_people_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if new.email is null or new.asked_at is not null then return null; end if;
  if tg_op = 'UPDATE' and old.email is not distinct from new.email then return null; end if;
  select p.status into v_status from public.coach_polls p where p.id = new.poll_id;
  if coalesce(v_status, '') <> 'open' then return null; end if;
  insert into public.coach_invite_notices (coach_id, what, poll_id, person_id, due_at)
  values (new.coach_id, 'asked', new.poll_id, new.id, now() + interval '15 seconds');
  return null;
end;
$$;
revoke all on function public.coach_poll_people_notice() from public, anon, authenticated;
drop trigger if exists coach_poll_people_notice on public.coach_poll_people;
create trigger coach_poll_people_notice after insert or update of email on public.coach_poll_people
  for each row execute function public.coach_poll_people_notice();

-- ---------------------------------------------------------------- 4. a poll's confirmed call is a call (095)
-- A call that a confirmed poll points to, one time with a time, whatever its kind (a poll with no client among the
-- people asked confirms as 'other'). A held time ('hold') never is.
create or replace function public._cal_notice_poll(p_id uuid, p_kind text, p_all_day boolean, p_repeat jsonb, p_series uuid, p_travel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_kind <> 'hold' and not coalesce(p_all_day, false) and p_repeat is null and p_series is null and p_travel is null
    and exists (select 1 from public.coach_polls p where p.confirmed_item_id = p_id and p.status = 'confirmed');
$$;
revoke all on function public._cal_notice_poll(uuid, text, boolean, jsonb, uuid, uuid) from public;
grant execute on function public._cal_notice_poll(uuid, text, boolean, jsonb, uuid, uuid) to authenticated, service_role;

-- 095's trigger, word for word but for the call it owns: a client call, Discovery call or Connection call, or a poll's
-- confirmed call.
create or replace function public.coach_cal_items_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now_due boolean := coalesce(current_setting('clarity.booking', true), '') = 'on';
  v_due timestamptz := case when coalesce(current_setting('clarity.booking', true), '') = 'on' then now() else now() + interval '15 seconds' end;
  v_booking record;
  v_profile record;
  v_snap jsonb;
begin
  if tg_op = 'DELETE' then
    if not (public._cal_notice_owned(old.kind, old.all_day, old.repeat_rule, old.series_id, old.travel_for)
            or public._cal_notice_poll(old.id, old.kind, old.all_day, old.repeat_rule, old.series_id, old.travel_for)) or old.starts_at <= now() then return old; end if;
    select b.name, b.email, b.time_zone, b.guest_key, b.source, b.call_type_id, b.late_cancel into v_booking
    from public.coach_bookings b where b.item_id = old.id order by b.created_at desc limit 1;
    select p.name, p.email, p.time_zone, coalesce(p.frequent_traveller, false) as frequent_traveller into v_profile
    from public.client_profiles p where p.id = old.profile_id;
    v_snap := jsonb_build_object(
      'title', old.title, 'kind', old.kind, 'starts_at', old.starts_at, 'ends_at', old.ends_at, 'time_zone', old.time_zone,
      'place_kind', old.place_kind, 'location', old.location, 'meeting_id', old.meeting_id, 'meeting_link', old.meeting_link,
      'google_event_id', old.google_event_id, 'google_calendar_id', old.google_calendar_id, 'profile_id', old.profile_id,
      'session_id', old.session_id, 'group_id', old.group_id, 'notice_starts_at', old.notice_starts_at,
      'client', case when v_profile.email is not null then jsonb_build_object('name', v_profile.name, 'email', v_profile.email, 'time_zone', v_profile.time_zone, 'frequent_traveller', v_profile.frequent_traveller) end,
      'booking', case when v_booking.email is not null or v_booking.name is not null then jsonb_build_object('name', v_booking.name, 'email', v_booking.email, 'time_zone', v_booking.time_zone, 'guest_key', v_booking.guest_key, 'source', v_booking.source, 'call_type_id', v_booking.call_type_id, 'late', coalesce(v_booking.late_cancel, false)) end,
      'guests', coalesce((select jsonb_agg(jsonb_build_object('name', g.name, 'email', g.email) order by g.position) from public.coach_cal_guests g where g.item_id = old.id and g.email is not null), '[]'::jsonb),
      -- 106: a poll's call keeps who was asked, each in their own zone.
      'poll', (select jsonb_build_object('id', p.id, 'title', p.title, 'people', coalesce((select jsonb_agg(jsonb_build_object('name', pp.name, 'email', pp.email, 'time_zone', pp.time_zone) order by pp.position)
                 from public.coach_poll_people pp where pp.poll_id = p.id and pp.email is not null), '[]'::jsonb))
               from public.coach_polls p where p.confirmed_item_id = old.id limit 1));
    insert into public.coach_session_notices (coach_id, item_id, what, tell, was_starts_at, snapshot, due_at)
    values (old.coach_id, old.id, 'cancelled', coalesce(old.tell_client, true), old.starts_at, jsonb_strip_nulls(v_snap), v_due);
    if v_now_due then perform public._session_notice_wake(); end if;
    return old;
  end if;

  if not (public._cal_notice_owned(new.kind, new.all_day, new.repeat_rule, new.series_id, new.travel_for)
          or public._cal_notice_poll(new.id, new.kind, new.all_day, new.repeat_rule, new.series_id, new.travel_for)) then return null; end if;
  if tg_op = 'INSERT' then
    if new.starts_at <= now() then return null; end if;
    insert into public.coach_session_notices (coach_id, item_id, what, tell, due_at)
    values (new.coach_id, new.id, 'booked', coalesce(new.tell_client, true), v_due);
  elsif new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at then
    if new.starts_at <= now() and old.starts_at <= now() then return null; end if;
    insert into public.coach_session_notices (coach_id, item_id, what, tell, was_starts_at, due_at)
    values (new.coach_id, new.id, 'moved', coalesce(new.tell_client, true), old.starts_at, v_due);
  elsif not (public._cal_notice_owned(old.kind, old.all_day, old.repeat_rule, old.series_id, old.travel_for)
             or public._cal_notice_poll(old.id, old.kind, old.all_day, old.repeat_rule, old.series_id, old.travel_for)) and new.starts_at > now() then
    -- Made a call afterwards (its kind changed to a call, or a poll's held time confirmed): told as booked.
    insert into public.coach_session_notices (coach_id, item_id, what, tell, due_at)
    values (new.coach_id, new.id, 'booked', coalesce(new.tell_client, true), v_due);
  else
    return null;
  end if;
  if v_now_due then perform public._session_notice_wake(); end if;
  return null;
end;
$$;
revoke all on function public.coach_cal_items_notice() from public, anon, authenticated;

-- 095's guard, the same but for the calls it owns.
create or replace function public.coach_cal_items_keep_notice()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  new.notice_starts_at := old.notice_starts_at;
  new.notice_sent_at := old.notice_sent_at;
  if public._cal_notice_owned(new.kind, new.all_day, new.repeat_rule, new.series_id, new.travel_for)
     or public._cal_notice_poll(new.id, new.kind, new.all_day, new.repeat_rule, new.series_id, new.travel_for) then
    if new.google_event_id is null and old.google_event_id is not null then
      new.google_event_id := old.google_event_id;
      new.google_calendar_id := coalesce(new.google_calendar_id, old.google_calendar_id);
      new.google_etag := coalesce(new.google_etag, old.google_etag);
      new.google_synced_at := coalesce(new.google_synced_at, old.google_synced_at);
    end if;
    if coalesce(new.place_kind, 'zoom') = 'zoom' then
      if new.meeting_id is null and old.meeting_id is not null then new.meeting_id := old.meeting_id; end if;
      if new.meeting_link is null and old.meeting_link is not null then new.meeting_link := old.meeting_link; end if;
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- 5. the guards
-- A device writes a row back whole from its own copy: what the server wrote stays.
create or replace function public.workshops_keep_notice()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  new.notice_starts_at := old.notice_starts_at;
  new.notice_ends_at := old.notice_ends_at;
  return new;
end;
$$;
drop trigger if exists workshops_keep_notice on public.workshops;
create trigger workshops_keep_notice before update on public.workshops
  for each row execute function public.workshops_keep_notice();

create or replace function public.workshop_attendees_keep_notice()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  new.told_at := old.told_at;
  new.time_zone := coalesce(new.time_zone, old.time_zone);
  return new;
end;
$$;
drop trigger if exists workshop_attendees_keep_notice on public.workshop_attendees;
create trigger workshop_attendees_keep_notice before update on public.workshop_attendees
  for each row execute function public.workshop_attendees_keep_notice();

create or replace function public.coach_poll_people_keep_notice()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  new.asked_at := old.asked_at;
  return new;
end;
$$;
drop trigger if exists coach_poll_people_keep_notice on public.coach_poll_people;
create trigger coach_poll_people_keep_notice before update on public.coach_poll_people
  for each row execute function public.coach_poll_people_keep_notice();

-- ---------------------------------------------------------------- 6. the public functions
-- 049's workshop_page, with whether it is cancelled and whether it is online. A place that is a link (a Zoom or Teams
-- link) is never shown on the open page: it goes only to the people registered, in their email.
create or replace function public.workshop_page(p_key uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'title', w.title, 'starts_at', w.starts_at, 'ends_at', w.ends_at, 'time_zone', w.time_zone,
    'place', case when btrim(coalesce(w.place, '')) ~* '^https?://' then null else w.place end,
    'online', btrim(coalesce(w.place, '')) ~* '^https?://',
    'organisation', (select o.name from public.organisations o where o.id = w.organisation_id),
    'capacity', w.capacity,
    'taken', (select count(*) from public.workshop_attendees a where a.workshop_id = w.id and a.status = 'registered'),
    'open', w.cancelled_at is null and w.registration_open and (w.registration_closes_on is null or w.registration_closes_on >= (now() at time zone coalesce(w.time_zone, 'Europe/London'))::date),
    'cancelled', w.cancelled_at is not null,
    'emails', true,
    'questions', w.questions)
  from public.workshops w where w.page_key = p_key;
$$;
revoke all on function public.workshop_page(uuid) from public;
grant execute on function public.workshop_page(uuid) to anon, authenticated;

-- Register with the registrant's own time zone (from their device). The 4-argument form still answers older pages.
create or replace function public.workshop_register(p_key uuid, p_name text, p_email text, p_answers jsonb, p_time_zone text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_cancelled timestamptz;
begin
  select w.cancelled_at into v_cancelled from public.workshops w where w.page_key = p_key;
  if v_cancelled is not null then return 'closed'; end if;
  v_status := public.workshop_register(p_key, p_name, p_email, coalesce(p_answers, '{}'::jsonb));
  if v_status in ('registered', 'waiting') and p_time_zone is not null and public.zone_name_ok(p_time_zone) then
    update public.workshop_attendees a set time_zone = p_time_zone
    from public.workshops w
    where w.page_key = p_key and a.workshop_id = w.id and a.email = lower(btrim(coalesce(p_email, '')));
  end if;
  return v_status;
end;
$$;
revoke all on function public.workshop_register(uuid, text, text, jsonb, text) from public;
grant execute on function public.workshop_register(uuid, text, text, jsonb, text) to anon, authenticated;

-- A registrant's own place, by their own key (the link in their email): the workshop and whether they still have it.
create or replace function public.workshop_place(p_key uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('title', w.title, 'starts_at', w.starts_at, 'ends_at', w.ends_at, 'time_zone', w.time_zone,
    'status', a.status, 'cancelled', w.cancelled_at is not null, 'past', w.starts_at is not null and w.starts_at <= now())
  from public.workshop_attendees a join public.workshops w on w.id = a.workshop_id
  where a.survey_key = p_key;
$$;
revoke all on function public.workshop_place(uuid) from public;
grant execute on function public.workshop_place(uuid) to anon, authenticated;

-- Cancel my place: left | already | past | not_found. The coach is told in the portal only.
create or replace function public.workshop_leave(p_key uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  a record;
begin
  select at.id, at.name, at.email, at.status, w.id as workshop_id, w.coach_id, w.title, w.starts_at into a
  from public.workshop_attendees at join public.workshops w on w.id = at.workshop_id
  where at.survey_key = p_key for update of at;
  if not found then return 'not_found'; end if;
  if a.status = 'cancelled' then return 'already'; end if;
  if a.starts_at is not null and a.starts_at <= now() then return 'past'; end if;
  update public.workshop_attendees set status = 'cancelled' where id = a.id;
  perform public._coach_notify(a.coach_id, 'workshop', coalesce(nullif(btrim(a.name), ''), a.email) || ' can no longer come to ' || a.title, null, 'workshop', a.workshop_id);
  return 'left';
end;
$$;
revoke all on function public.workshop_leave(uuid) from public;
grant execute on function public.workshop_leave(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- 7. the server's functions
-- Claims what is due: every waiting notice of up to p_limit workshops or polls (all of one's notices together, so a
-- workshop moved twice is told once), when the newest of them is due. A claim older than 10 minutes was never
-- finished, so it is claimed again; after 5 tries it is left.
create or replace function public.invite_notices_claim(p_limit integer default 10)
returns setof public.coach_invite_notices
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_keys uuid[];
begin
  select coalesce(array_agg(x.k), '{}') into v_keys from (
    select coalesce(n.workshop_id, n.poll_id) as k, min(n.created_at) as first_at
    from public.coach_invite_notices n
    where n.done_at is null and n.tries < 5 and (n.claimed_at is null or n.claimed_at < now() - interval '10 minutes')
    group by 1
    having max(n.due_at) <= now()
    order by 2
    limit greatest(1, least(50, coalesce(p_limit, 10)))
  ) x;
  if cardinality(v_keys) = 0 then return; end if;
  return query
  update public.coach_invite_notices n set claimed_at = now(), tries = n.tries + 1
  where n.id in (
    select y.id from public.coach_invite_notices y
    where y.done_at is null and (y.claimed_at is null or y.claimed_at < now() - interval '10 minutes')
      and coalesce(y.workshop_id, y.poll_id) = any(v_keys)
    for update skip locked)
  returning n.*;
end;
$$;
revoke all on function public.invite_notices_claim(integer) from public, anon, authenticated;
grant execute on function public.invite_notices_claim(integer) to service_role;

create or replace function public.invite_notices_finish(p_ids uuid[], p_retry boolean default false, p_result jsonb default null)
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with u as (
    update public.coach_invite_notices n
    set done_at = case when p_retry and n.tries < 5 then null else now() end,
        claimed_at = case when p_retry and n.tries < 5 then null else n.claimed_at end,
        result = case when p_result is null or jsonb_typeof(p_result) <> 'object' then n.result else p_result end
    where n.id = any(coalesce(p_ids, '{}'))
    returning 1)
  select count(*)::integer from u;
$$;
revoke all on function public.invite_notices_finish(uuid[], boolean, jsonb) from public, anon, authenticated;
grant execute on function public.invite_notices_finish(uuid[], boolean, jsonb) to service_role;

create or replace function public.invite_notices_ready()
returns boolean
language sql
stable
set search_path = ''
as $$ select true; $$;
revoke all on function public.invite_notices_ready() from public, anon;
grant execute on function public.invite_notices_ready() to authenticated, service_role;

-- ---------------------------------------------------------------- record it
do $log$
begin
  if to_regprocedure('public.record_migration(integer,text)') is not null then
    perform public.record_migration(106, '106_workshop_and_poll_notices');
  end if;
end
$log$;

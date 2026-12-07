-- =============================================================================
-- 095: a booked, moved or cancelled session tells the client by itself (follow-up 15, Tim, 7 Dec 2026).
--
-- Found on live: a session booked for a client made its Zoom meeting, but the client got nothing (no email, no
-- calendar invitation), moving it sent nothing either, and the note to the client waited as a draft. Every way a
-- session is booked, moved or cancelled (the coach's Add a session and Book a call, a session added from a client's
-- page, the client's own booking page, the public Discovery call page, a one-click link) writes the call's row in
-- coach_cal_items, so the one place that sees them all is that table.
--
--   1. coach_cal_items gains three columns:
--        tell_client       whether the client is told (true unless the coach unticks "Tell Sam" when cancelling)
--        notice_starts_at  the time the client was last told about (the server's alone)
--        notice_sent_at    when they were last told (the server's alone)
--   2. coach_session_notices: one row each time a call with someone to tell is booked, moved or cancelled (an
--      outbox). A cancelled call's row keeps what the server needs once the call's row is gone: its Google event, its
--      Zoom meeting, its times and who to tell. The coach reads their own; nobody writes but the triggers below and
--      the server.
--   3. Triggers on coach_cal_items write those rows for a call (client_call, chemistry or connection; a single time,
--      not all day, not travel) still to come. A change the coach makes waits 15 seconds before it is due (the
--      calendar's Undo); a booking made by a client or a visitor (the booking functions) is due at once, and wakes the
--      live site through pg_net when Vault has clarity_live_url (058's), so the client hears within seconds.
--   4. A guard keeps what the server wrote on a call (its Google event and Zoom meeting, and when the client was told)
--      when a device writes the row back from an older copy.
--   5. session_notices_claim, session_notices_finish (the server's alone) and session_notices_ready (signed in: the
--      calendar asks once whether the server now tells clients, so it stops drafting notes and making the events
--      itself).
--
-- The server (api/_sessionNotices.js, /api/session-notice, and every 15 minutes with the reminders) makes the one
-- Google Calendar event with the client as a guest (Google emails the invitation), or attaches an .ics invite when the
-- coach has no Google Calendar connected, makes or moves or deletes the Zoom meeting, and sends the client one email of
-- the portal's own. Only the live site sends.
--
-- Additive and safe to run twice. Needs 051 and 054.
-- Test: supabase/095_session_notices_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.coach_cal_items') is null or to_regclass('public.coach_bookings') is null
     or to_regprocedure('public.my_coach_id()') is null or to_regprocedure('public.coach_cal_items_follow()') is null then
    raise exception '095 needs 051 and 054 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the call's own columns
alter table public.coach_cal_items add column if not exists tell_client boolean not null default true;
alter table public.coach_cal_items add column if not exists notice_starts_at timestamptz;
alter table public.coach_cal_items add column if not exists notice_sent_at timestamptz;
comment on column public.coach_cal_items.tell_client is 'Whether the client is told when this call is cancelled (095): false when the coach unticked "Tell Sam".';
comment on column public.coach_cal_items.notice_starts_at is 'The time the client was last told about by the server (095). Written by the server only.';

-- ---------------------------------------------------------------- 2. the notices
create table if not exists public.coach_session_notices (
  id             uuid primary key default gen_random_uuid(),
  coach_id       uuid not null references public.coaches (id) on delete cascade,
  item_id        uuid not null,
  what           text not null check (what in ('booked', 'moved', 'cancelled')),
  tell           boolean not null default true,
  was_starts_at  timestamptz,
  snapshot       jsonb not null default '{}'::jsonb check (jsonb_typeof(snapshot) = 'object' and pg_column_size(snapshot) <= 16384),
  due_at         timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  claimed_at     timestamptz,
  tries          integer not null default 0,
  done_at        timestamptz,
  result         jsonb check (result is null or (jsonb_typeof(result) = 'object' and pg_column_size(result) <= 4096))
);
comment on table public.coach_session_notices is
  'A call booked, moved or cancelled, waiting for the server to tell its client (095): the Google event, the Zoom meeting and one email. item_id has no foreign key: a cancelled call''s row is gone, and snapshot keeps what the server needs. Written by the triggers on coach_cal_items and by the server; its coach reads their own.';
create index if not exists coach_session_notices_due_idx on public.coach_session_notices (due_at, created_at) where done_at is null;
create index if not exists coach_session_notices_item_idx on public.coach_session_notices (item_id) where done_at is null;
create index if not exists coach_session_notices_coach_idx on public.coach_session_notices (coach_id, created_at desc);

alter table public.coach_session_notices enable row level security;
revoke all on table public.coach_session_notices from anon, authenticated;
grant select on table public.coach_session_notices to authenticated;
drop policy if exists "Coach reads own notices" on public.coach_session_notices;
create policy "Coach reads own notices" on public.coach_session_notices
  for select to authenticated using (coach_id = public.my_coach_id());

-- ---------------------------------------------------------------- 3. the triggers
-- A call the server tells its client about: one time (no repeat, not one of a repeat's own rows), with a time, not travel.
create or replace function public._cal_notice_owned(p_kind text, p_all_day boolean, p_repeat jsonb, p_series uuid, p_travel uuid)
returns boolean
language sql
immutable
set search_path = ''
as $$ select p_kind in ('client_call', 'chemistry', 'connection') and not coalesce(p_all_day, false) and p_repeat is null and p_series is null and p_travel is null; $$;
revoke all on function public._cal_notice_owned(text, boolean, jsonb, uuid, uuid) from public;
grant execute on function public._cal_notice_owned(text, boolean, jsonb, uuid, uuid) to authenticated, service_role;

-- Wakes the live site's /api/session-notice through pg_net, once a transaction, when Vault has the live address (058's
-- clarity_live_url). Nothing at all without pg_net or Vault (a local stand-in, the test project), and never an error:
-- the 15-minute reminder run sends what is waiting anyway.
create or replace function public._session_notice_wake()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base text;
begin
  if coalesce(current_setting('clarity.notice_woken', true), '') = 'on' then return; end if;
  perform set_config('clarity.notice_woken', 'on', true);
  if to_regnamespace('net') is null or to_regclass('vault.decrypted_secrets') is null then return; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 order by created_at desc limit 1' into v_base using 'clarity_live_url';
  v_base := lower(regexp_replace(btrim(coalesce(v_base, '')), '/+$', ''));
  if v_base !~ '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' then return; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := $4)'
    using v_base || '/api/session-notice', '{}'::jsonb, '{"Content-Type": "application/json"}'::jsonb, 30000;
exception when others then
  return;
end;
$$;
revoke all on function public._session_notice_wake() from public, anon, authenticated, service_role;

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
    if not public._cal_notice_owned(old.kind, old.all_day, old.repeat_rule, old.series_id, old.travel_for) or old.starts_at <= now() then return old; end if;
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
      'guests', coalesce((select jsonb_agg(jsonb_build_object('name', g.name, 'email', g.email) order by g.position) from public.coach_cal_guests g where g.item_id = old.id and g.email is not null), '[]'::jsonb));
    insert into public.coach_session_notices (coach_id, item_id, what, tell, was_starts_at, snapshot, due_at)
    values (old.coach_id, old.id, 'cancelled', coalesce(old.tell_client, true), old.starts_at, jsonb_strip_nulls(v_snap), v_due);
    if v_now_due then perform public._session_notice_wake(); end if;
    return old;
  end if;

  if not public._cal_notice_owned(new.kind, new.all_day, new.repeat_rule, new.series_id, new.travel_for) then return null; end if;
  if tg_op = 'INSERT' then
    if new.starts_at <= now() then return null; end if;
    insert into public.coach_session_notices (coach_id, item_id, what, tell, due_at)
    values (new.coach_id, new.id, 'booked', coalesce(new.tell_client, true), v_due);
  elsif new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at then
    if new.starts_at <= now() and old.starts_at <= now() then return null; end if;
    insert into public.coach_session_notices (coach_id, item_id, what, tell, was_starts_at, due_at)
    values (new.coach_id, new.id, 'moved', coalesce(new.tell_client, true), old.starts_at, v_due);
  elsif not public._cal_notice_owned(old.kind, old.all_day, old.repeat_rule, old.series_id, old.travel_for) and new.starts_at > now() then
    -- Made a call afterwards (its kind changed to a call): told as booked.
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
drop trigger if exists coach_cal_items_notice on public.coach_cal_items;
create trigger coach_cal_items_notice after insert or update of starts_at, ends_at, kind on public.coach_cal_items
  for each row execute function public.coach_cal_items_notice();
-- Before the delete, while the booking and the guests still point at the call ("coach_cal_items_gone" runs first, by
-- name, and cancels a booking the coach deleted; this one reads it either way).
drop trigger if exists coach_cal_items_notice_gone on public.coach_cal_items;
create trigger coach_cal_items_notice_gone before delete on public.coach_cal_items
  for each row execute function public.coach_cal_items_notice();

-- ---------------------------------------------------------------- 4. the guard
-- A device writes a call's whole row back from its own copy, which may be older than what the server wrote since: the
-- Google event, the Zoom meeting and when the client was told stay. Only a signed-in device's write is held to this
-- (SECURITY INVOKER, so current_user is the caller's own role); the server and the booking functions write freely.
create or replace function public.coach_cal_items_keep_notice()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  new.notice_starts_at := old.notice_starts_at;
  new.notice_sent_at := old.notice_sent_at;
  if public._cal_notice_owned(new.kind, new.all_day, new.repeat_rule, new.series_id, new.travel_for) then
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
drop trigger if exists coach_cal_items_keep_notice on public.coach_cal_items;
create trigger coach_cal_items_keep_notice before update on public.coach_cal_items
  for each row execute function public.coach_cal_items_keep_notice();

-- ---------------------------------------------------------------- 5. the server's functions
-- Claims what is due: every waiting notice of up to p_limit calls (all of one call's notices together, so a booking
-- moved twice is told once), and a late move's other half (a call cancelled and another booked by the same booking
-- function in one go: same coach, same client, same moment). A call with a change not yet due waits for it. A claim
-- older than 10 minutes was never finished (the server stopped), so it is claimed again; after 5 tries it is left.
create or replace function public.session_notices_claim(p_limit integer default 10)
returns setof public.coach_session_notices
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_items uuid[];
begin
  select coalesce(array_agg(x.item_id), '{}') into v_items from (
    select n.item_id, min(n.created_at) as first_at
    from public.coach_session_notices n
    where n.done_at is null and n.tries < 5 and (n.claimed_at is null or n.claimed_at < now() - interval '10 minutes')
    group by n.item_id
    having max(n.due_at) <= now()
    order by 2
    limit greatest(1, least(50, coalesce(p_limit, 10)))
  ) x;
  if cardinality(v_items) = 0 then return; end if;
  return query
  update public.coach_session_notices n set claimed_at = now(), tries = n.tries + 1
  where n.id in (
    select y.id from public.coach_session_notices y
    where y.done_at is null and (y.claimed_at is null or y.claimed_at < now() - interval '10 minutes')
      and (y.item_id = any(v_items)
           or exists (select 1 from public.coach_session_notices z
                      where z.item_id = any(v_items) and z.done_at is null and z.coach_id = y.coach_id and z.created_at = y.created_at
                        and z.item_id <> y.item_id and y.due_at <= now()))
    for update skip locked)
  returning n.*;
end;
$$;
revoke all on function public.session_notices_claim(integer) from public, anon, authenticated;
grant execute on function public.session_notices_claim(integer) to service_role;

-- Finishes claimed notices: done, or (p_retry) given back for the next run unless they have had their 5 tries.
create or replace function public.session_notices_finish(p_ids uuid[], p_retry boolean default false, p_result jsonb default null)
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with u as (
    update public.coach_session_notices n
    set done_at = case when p_retry and n.tries < 5 then null else now() end,
        claimed_at = case when p_retry and n.tries < 5 then null else n.claimed_at end,
        result = case when p_result is null or jsonb_typeof(p_result) <> 'object' then n.result else p_result end
    where n.id = any(coalesce(p_ids, '{}'))
    returning 1)
  select count(*)::integer from u;
$$;
revoke all on function public.session_notices_finish(uuid[], boolean, jsonb) from public, anon, authenticated;
grant execute on function public.session_notices_finish(uuid[], boolean, jsonb) to service_role;

-- The calendar asks once whether the server tells clients now (it then drafts no note and makes no event itself).
create or replace function public.session_notices_ready()
returns boolean
language sql
stable
set search_path = ''
as $$ select true; $$;
revoke all on function public.session_notices_ready() from public, anon;
grant execute on function public.session_notices_ready() to authenticated, service_role;

-- ---------------------------------------------------------------- record it
do $log$
begin
  if to_regprocedure('public.record_migration(integer,text)') is not null then
    perform public.record_migration(95, '095_session_notices');
  end if;
end
$log$;

-- =============================================================================
-- 147: a Fathom summary with no booked session is never a dead end (hotfix 3; Tim, 8 Dec 16:40; NEXT.md 8 Dec 16:40).
--
-- On live Tim's calls are booked outside the portal, so 080's fathom_take found no session near the recording and the
-- panel's only answer was "It wasn't a client call". Now:
--
--   1. fathom_take() matches better before asking, in order (stopping at the first that names exactly one):
--        a. a portal session within 2 hours (080 said 45 minutes) whose client or group member was invited;
--        b. a calendar item starting within 15 minutes (then an hour) of the recording whose client (profile_id) or guests' emails are
--           one client's, or else one lead's (the guests read back from Google Calendar too: calendar.js);
--        c. an invitee's email Fathom sent that is one client's, or else one lead's;
--        d. what Tim matched before (fathom_match_rules): the same invitee email, or the same title before its " - "
--           ("dan & tim" from "Dan & Tim - High-Performance Call 6").
--      A name in the title is never matched by itself: the app only suggests it (fathomMatch.js).
--      A client found by b, c or d joins their unsent session within 12 hours, or (when no session of theirs within 2
--      hours is already sent or Fathom's: never a second counted session for one call) a held session is made at the
--      recording's time and length (the client's running engagement, kind 'coaching'), so it counts as their sessions
--      count; Today shows "Matched to Dan Mayes · Change". A lead found keeps the summary as a call on the lead's
--      timeline. Nothing is ever sent: the summary waits for Send on the session page (080, the 3 Dec rule).
--   2. fathom_choose() (the coach, with the code): "Which client was it?" for a waiting recording, or Change for a
--      matched one. A session (join it), a client (a held session made, its kind and engagement chosen), or a lead.
--      Change first takes the summary back off what it was on (a held session it made is deleted; a session it joined
--      loses Fathom's draft and actions), never once that session's summary is sent. Each choice is remembered.
--   3. fathom_recordings gains profile_id, lead_id, matched_by and made_session (read under 080's rule: the coach's own).
--   4. fathom_match_rules: the remembered matches, the coach's own, reached only through these functions.
--   5. The coach's own invitees are never the client (rule 9 point 3, NEXT.md 9 Dec 17:22; cycle 28): an invitee is the
--      coach's own when the email is any of the coach's addresses (coaches.email, "Email clients see"; the sign-in email;
--      any Google calendar of theirs named by an address), or when the name is the coach's own (first name, full name,
--      display name, a title such as "Dr" left off, or the title alone, as Fathom's "Dr") and the email isn't one of the
--      coach's clients' or leads'. fathom_take() leaves them out of every step and _fathom_remember() never remembers
--      one, so a call with the coach's other address on it can never be matched to the last client chosen. A rerun
--      deletes any remembered email that is the coach's own. Test: supabase/147_fathom_coach_own_test.sql.
--
-- Additive and safe to run twice. Needs 080 (and 050, 051, 052, 065). It replaces fathom_take() whole: 080's body,
-- with the steps above added after its session match. Nothing else of 080 changes.
-- Test: supabase/147_fathom_choose_client_test.sql (ends 147 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if to_regprocedure('public.fathom_take(text, jsonb)') is null or to_regclass('public.coach_lead_events') is null
     or to_regclass('public.coach_cal_guests') is null then
    raise exception '147 needs 080, 051 and 052 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 3. the recording's match
alter table public.fathom_recordings add column if not exists profile_id uuid references public.client_profiles (id) on delete set null;
alter table public.fathom_recordings add column if not exists lead_id uuid references public.coach_leads (id) on delete set null;
alter table public.fathom_recordings add column if not exists matched_by text;
alter table public.fathom_recordings add column if not exists made_session boolean not null default false;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fathom_recordings_matched_by_ok') then
    alter table public.fathom_recordings add constraint fathom_recordings_matched_by_ok
      check (matched_by is null or matched_by in ('session', 'calendar', 'email', 'remembered', 'coach'));
  end if;
end
$$;
create index if not exists fathom_recordings_profile_idx on public.fathom_recordings (profile_id);
create index if not exists fathom_recordings_lead_idx on public.fathom_recordings (lead_id);
comment on column public.fathom_recordings.matched_by is
  '147: how the recording found its client: a session near it (session), a calendar item with them on it (calendar), their email from Fathom (email), a match Tim made before (remembered), or Tim choosing (coach).';
comment on column public.fathom_recordings.made_session is
  '147: true when matching made the held session it sits on, so Change deletes that session again (never once its summary is sent).';

-- ---------------------------------------------------------------- 4. the remembered matches
create table if not exists public.fathom_match_rules (
  id          uuid primary key default gen_random_uuid(),
  coach_id    uuid not null references public.coaches (id) on delete cascade,
  kind        text not null check (kind in ('email', 'title')),
  key         text not null check (char_length(key) between 2 and 320),
  profile_id  uuid references public.client_profiles (id) on delete cascade,
  lead_id     uuid references public.coach_leads (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (coach_id, kind, key),
  check ((profile_id is not null) <> (lead_id is not null))
);
comment on table public.fathom_match_rules is
  'A match Tim made for a Fathom recording (147), so the next with the same invitee email or the same title before its " - " finds the same client or lead. The coach''s own; read and written only by fathom_take and fathom_choose.';
alter table public.fathom_match_rules enable row level security;
revoke all on public.fathom_match_rules from public, anon, authenticated;

-- A title's pattern: the words before its first " - " (or "–", "—", "|", ":"), lower case, spaces made one.
-- "Dan & Tim - High-Performance Call 6" is "dan & tim". A title with none of these has no pattern.
create or replace function public.fathom_title_key(p_title text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when k is not null and char_length(k) between 2 and 120 then k end
    from (select nullif(btrim(regexp_replace(lower((regexp_match(coalesce(p_title, ''), '^(.*?)(\s+[-–—|]\s+|:\s+)'))[1]), '\s+', ' ', 'g')), '') k) x;
$$;
revoke all on function public.fathom_title_key(text) from public, anon;
grant execute on function public.fathom_title_key(text) to authenticated, service_role;

-- A recording's length as a session's: 30, 60 or 90 minutes, the nearest (050's check), 60 when it isn't known.
create or replace function public._fathom_minutes(p_start timestamptz, p_end timestamptz)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when p_start is null or p_end is null or p_end <= p_start then 60
              when extract(epoch from p_end - p_start) / 60 < 45 then 30
              when extract(epoch from p_end - p_start) / 60 < 75 then 60
              else 90 end;
$$;
revoke all on function public._fathom_minutes(timestamptz, timestamptz) from public, anon, authenticated;

-- The client's session for a recording: their own (not a group's) unsent session, not cancelled or moved, within 12
-- hours of it, the nearest; or, when they have none, a held session made at the recording's time and length.
-- Returns the session and whether it was made.
create or replace function public._fathom_session_for(p_recording uuid, p_profile uuid, p_kind text default 'coaching', p_engagement uuid default null, p_join boolean default true)
returns table (session_id uuid, made boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.fathom_recordings;
  v_at timestamptz;
  v_sid uuid;
  v_eng uuid;
begin
  select * into r from public.fathom_recordings where id = p_recording;
  v_at := coalesce(r.starts_at, r.received_at);
  if p_join then
    select s.id into v_sid from public.coach_sessions s
     where s.coach_id = r.coach_id and s.profile_id = p_profile and s.recap_sent_at is null
       and coalesce(s.summary_source, '') <> 'fathom' and (s.outcome is null or s.outcome = 'held')
       and s.starts_at between v_at - interval '12 hours' and v_at + interval '12 hours'
     order by abs(extract(epoch from s.starts_at - v_at)) limit 1;
    if v_sid is not null then session_id := v_sid; made := false; return next; return; end if;
    -- A session of theirs within 2 hours whose summary is already sent or already Fathom's: a second recording of the
    -- same call (or one Tim wrote up by hand) never makes a second, counted session by itself. It waits for Tim.
    if exists (select 1 from public.coach_sessions s
                where s.coach_id = r.coach_id and s.profile_id = p_profile and (s.outcome is null or s.outcome = 'held')
                  and s.starts_at between v_at - interval '2 hours' and v_at + interval '2 hours') then
      session_id := null; made := false; return next; return;
    end if;
  end if;
  -- The engagement it counts towards: the one chosen (when it is this client's), else their running one, newest first.
  select e.id into v_eng from public.engagements e
   where e.profile_id = p_profile and e.coach_id = r.coach_id
     and ((p_engagement is not null and e.id = p_engagement) or (p_engagement is null and e.status = 'active'))
   order by e.starts_on desc nulls last, e.created_at desc limit 1;
  insert into public.coach_sessions (coach_id, profile_id, engagement_id, kind, starts_at, minutes)
  values (r.coach_id, p_profile, v_eng,
          case when p_kind in ('coaching', 'three_way', 'review', 'chemistry', 'other') then p_kind else 'coaching' end,
          v_at, public._fathom_minutes(r.starts_at, r.ends_at))
  returning id into v_sid;
  session_id := v_sid; made := true; return next;
end;
$$;
revoke all on function public._fathom_session_for(uuid, uuid, text, uuid, boolean) from public, anon, authenticated, service_role;

-- A recording kept as a call on a lead's timeline (a lead has no portal, so nothing goes to them).
create or replace function public._fathom_to_lead(p_recording uuid, p_lead uuid, p_by text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.fathom_recordings;
begin
  select * into r from public.fathom_recordings where id = p_recording for update;
  if r.id is null or r.status <> 'waiting' then return 'taken'; end if;
  if not exists (select 1 from public.coach_leads l where l.id = p_lead and l.coach_id = r.coach_id) then return 'not_found'; end if;
  insert into public.coach_lead_events (coach_id, lead_id, kind, happened_at, title, detail, data)
  values (r.coach_id, p_lead, 'call', coalesce(r.starts_at, r.received_at), left(coalesce(nullif(btrim(r.title), ''), 'A call Fathom recorded'), 300),
          nullif(left(r.summary, 4000), ''), jsonb_build_object('fathom', r.id::text));
  update public.fathom_recordings set status = 'attached', lead_id = p_lead, profile_id = null, session_id = null,
         matched_by = p_by, made_session = false, decided_at = now() where id = r.id;
  return 'attached';
end;
$$;
revoke all on function public._fathom_to_lead(uuid, uuid, text) from public, anon, authenticated, service_role;

-- A recording matched to a client: their session joined or made, then 080's attach.
create or replace function public._fathom_to_client(p_recording uuid, p_profile uuid, p_by text, p_kind text default 'coaching', p_engagement uuid default null, p_session uuid default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.fathom_recordings;
  v_sid uuid;
  v_made boolean := false;
  v_out text;
begin
  select * into r from public.fathom_recordings where id = p_recording for update;
  if r.id is null or r.status <> 'waiting' then return 'taken'; end if;
  if p_session is not null then
    v_sid := p_session;
  else
    if not exists (select 1 from public.client_profiles p where p.id = p_profile and p.coach_id = r.coach_id and p.merged_into is null) then
      return 'not_found';
    end if;
    select f.session_id, f.made into v_sid, v_made from public._fathom_session_for(r.id, p_profile, p_kind, p_engagement, p_kind is null) f;
    if v_sid is null then return 'not_found'; end if;
  end if;
  v_out := public._fathom_attach(r.id, v_sid);
  if v_out <> 'attached' then return v_out; end if;
  update public.fathom_recordings
     set profile_id = coalesce(p_profile, (select s.profile_id from public.coach_sessions s where s.id = v_sid)),
         matched_by = p_by, made_session = v_made
   where id = r.id;
  return 'attached';
end;
$$;
revoke all on function public._fathom_to_client(uuid, uuid, text, text, uuid, uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 5. the coach's own invitees (cycle 28)
create or replace function public._fathom_name_key(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  -- Lower case, punctuation made spaces, titles left off. "Dr Tim Dutton" is "tim dutton", "Dr." alone is nothing (null).
  select nullif(btrim(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(p_name, '')) || ' ', '[^[:alnum:][:space:]''-]+', ' ', 'g'),
                                     '^\s*((dr|mr|mrs|ms|miss|mx|prof|sir|dame)\s+)+', ''), '\s+', ' ', 'g')), '');
$$;
revoke all on function public._fathom_name_key(text) from public, anon;

create or replace function public._fathom_coach_own(p_coach uuid, p_email text, p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := lower(btrim(regexp_replace(coalesce(p_name, ''), '[[:space:]]+', ' ', 'g')));
  v_key text := public._fathom_name_key(p_name);
  c public.coaches;
  v_full text;
begin
  select * into c from public.coaches where id = p_coach;
  if c.id is null then return false; end if;
  if v_email <> '' and (
       v_email = lower(coalesce(c.email, ''))
    or v_email = (select lower(coalesce(u.email, '')) from auth.users u where u.id = c.user_id)
    or exists (select 1 from public.coach_google_calendars g where g.coach_id = c.id and lower(g.google_id) = v_email)) then
    return true;
  end if;
  if v_name = '' then return false; end if;
  -- A client's or a lead's email is theirs, whatever name Fathom gives it (a client also called Tim).
  if v_email <> '' and (
       exists (select 1 from public.client_profiles p left join auth.users u on u.id = p.user_id
                where p.coach_id = c.id and p.merged_into is null and (lower(p.email) = v_email or lower(u.email) = v_email))
    or exists (select 1 from public.coach_leads l where l.coach_id = c.id and lower(l.email) = v_email)) then
    return false;
  end if;
  v_full := public._fathom_name_key(c.full_name);
  return coalesce(v_key is null                           -- the title alone: "Dr"
      or v_key = public._fathom_name_key(c.display_first_name)
      or v_key = v_full
      or (v_full is not null and v_key = split_part(v_full, ' ', 1)), false);
end;
$$;
revoke all on function public._fathom_coach_own(uuid, text, text) from public, anon, authenticated, service_role;

-- A rerun takes out any remembered email that is the coach's own (made before this check).
delete from public.fathom_match_rules m
 where m.kind = 'email' and public._fathom_coach_own(m.coach_id, m.key, null);

-- Remembers a match: each invitee's email but the coach's own (any of the coach's addresses or names), and the title's pattern.
create or replace function public._fathom_remember(p_recording uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.fathom_recordings;
  v_coach_emails text[];
  v_target_profile uuid;
  v_key text;
begin
  select * into r from public.fathom_recordings where id = p_recording;
  if r.id is null or r.status <> 'attached' then return; end if;
  v_target_profile := case when r.lead_id is null then coalesce(r.profile_id, (select s.profile_id from public.coach_sessions s where s.id = r.session_id)) end;
  if v_target_profile is null and r.lead_id is null then return; end if; -- a group's session: nothing to remember
  select array_agg(lower(e)) into v_coach_emails from (
    select c.email e from public.coaches c where c.id = r.coach_id
    union select u.email from public.coaches c join auth.users u on u.id = c.user_id where c.id = r.coach_id) q where e is not null;
  insert into public.fathom_match_rules (coach_id, kind, key, profile_id, lead_id)
  select r.coach_id, 'email', lower(x ->> 'email'), v_target_profile, r.lead_id
    from jsonb_array_elements(r.invitees) x
   where (x ->> 'email') ~ '^[^@\s]+@[^@\s]+$' and not (lower(x ->> 'email') = any (coalesce(v_coach_emails, '{}')))
     and not public._fathom_coach_own(r.coach_id, x ->> 'email', x ->> 'name')
  on conflict (coach_id, kind, key) do update set profile_id = excluded.profile_id, lead_id = excluded.lead_id, updated_at = now();
  v_key := public.fathom_title_key(r.title);
  if v_key is not null then
    insert into public.fathom_match_rules (coach_id, kind, key, profile_id, lead_id)
    values (r.coach_id, 'title', v_key, v_target_profile, r.lead_id)
    on conflict (coach_id, kind, key) do update set profile_id = excluded.profile_id, lead_id = excluded.lead_id, updated_at = now();
  end if;
end;
$$;
revoke all on function public._fathom_remember(uuid) from public, anon, authenticated, service_role;

-- Takes a matched recording back off what it was on, so it waits again (Change). Never once that session is sent.
create or replace function public._fathom_unmatch(p_recording uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.fathom_recordings;
  s public.coach_sessions;
begin
  select * into r from public.fathom_recordings where id = p_recording for update;
  if r.id is null then return 'not_found'; end if;
  if r.status = 'waiting' then return 'waiting'; end if;
  if r.status <> 'attached' then return 'taken'; end if;
  if r.session_id is not null then
    select * into s from public.coach_sessions where id = r.session_id for update;
    if s.recap_sent_at is not null then return 'sent'; end if;
    delete from public.coach_session_actions a where a.session_id = s.id and a.from_fathom;
    if r.made_session then
      delete from public.coach_sessions where id = s.id;
    else
      update public.coach_sessions
         set recap = case when recap = left(r.summary, 12000) then null else recap end,
             summary_ready_at = null, summary_source = null,
             outcome = case when outcome_source = 'fathom' then null else outcome end
       where id = s.id;
    end if;
  end if;
  if r.lead_id is not null then
    delete from public.coach_lead_events e where e.lead_id = r.lead_id and e.data ->> 'fathom' = r.id::text;
  end if;
  update public.fathom_recordings set status = 'waiting', session_id = null, profile_id = null, lead_id = null,
         matched_by = null, made_session = false, decided_at = null where id = r.id;
  return 'waiting';
end;
$$;
revoke all on function public._fathom_unmatch(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 1. taking a recording (080's, with 147's matching)
create or replace function public.fathom_take(p_webhook_id text, p_meeting jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_role   text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
  v_coach  uuid;
  v_coach_user uuid;
  v_rec    uuid;
  v_start  timestamptz;
  v_emails text[];
  v_found  uuid[];
  v_id     bigint;
  v_people uuid[];
  v_leads  uuid[];
  v_by     text;
  v_key    text;
  v_win    interval;
begin
  if not (v_role = 'service_role' or (v_role = '' and (select auth.uid()) is null)) then
    raise exception 'Only the server can do this.' using errcode = '42501';
  end if;
  if p_webhook_id is null or char_length(p_webhook_id) not between 1 and 200 or p_meeting is null or jsonb_typeof(p_meeting) <> 'object' then
    return jsonb_build_object('status', 'refused');
  end if;
  if exists (select 1 from public.fathom_recordings where webhook_id = p_webhook_id) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  begin
    v_id := (p_meeting ->> 'recordingId')::bigint;
  exception when others then
    return jsonb_build_object('status', 'refused');
  end;
  if v_id is null or v_id <= 0 then return jsonb_build_object('status', 'refused'); end if;

  select c.id, c.user_id into v_coach, v_coach_user from public.coaches c
   left join auth.users u on u.id = c.user_id
   where c.active and c.role in ('owner', 'coach')
     -- An empty recorder email matches nobody, never a coach whose email is empty (the break-it tester, 2 Dec).
     and nullif(lower(btrim(coalesce(p_meeting ->> 'recorderEmail', ''))), '') in (lower(c.email), lower(u.email))
   order by c.created_at limit 1;
  if v_coach is null then return jsonb_build_object('status', 'no_coach'); end if;
  if exists (select 1 from public.fathom_recordings where coach_id = v_coach and recording_id = v_id) then
    return jsonb_build_object('status', 'duplicate');
  end if;

  begin
    v_start := nullif(p_meeting ->> 'startsAt', '')::timestamptz;
  exception when others then
    v_start := null;
  end;
  insert into public.fathom_recordings (coach_id, webhook_id, recording_id, title, starts_at, ends_at, invitees, summary, actions, share_url)
  values (v_coach, p_webhook_id, v_id, left(coalesce(p_meeting ->> 'title', ''), 200), v_start,
          case when (p_meeting ->> 'endsAt') ~ '^\d{4}-\d{2}-\d{2}' then (p_meeting ->> 'endsAt')::timestamptz end,
          coalesce((select jsonb_agg(jsonb_build_object('email', lower(left(x ->> 'email', 320)), 'name', left(coalesce(x ->> 'name', ''), 120)))
                      from (select value x from jsonb_array_elements(case when jsonb_typeof(p_meeting -> 'invitees') = 'array' then p_meeting -> 'invitees' else '[]'::jsonb end) limit 50) i
                     where (x ->> 'email') ~ '^[^@\s]+@[^@\s]+$'), '[]'::jsonb),
          left(coalesce(p_meeting ->> 'summary', ''), 20000),
          coalesce((select jsonb_agg(jsonb_build_object('text', left(btrim(x ->> 'text'), 300),
                                                        'assignee', case when lower(x ->> 'assigneeEmail') ~ '^[^@\s]+@[^@\s]+$' then left(lower(x ->> 'assigneeEmail'), 200) end))
                      from (select value x from jsonb_array_elements(case when jsonb_typeof(p_meeting -> 'actions') = 'array' then p_meeting -> 'actions' else '[]'::jsonb end) limit 40) a
                     where char_length(btrim(coalesce(x ->> 'text', ''))) >= 1), '[]'::jsonb),
          case when (p_meeting ->> 'shareUrl') ~ '^https://fathom\.video/' then left(p_meeting ->> 'shareUrl', 300) end)
  returning id into v_rec;

  -- Who was there, by email, the coach's own left out (any of the coach's addresses, or the coach's own name unless that
  -- email is a client's or a lead's: "Dr" and "Tim" on Tim's calls are Tim).
  select array_agg(distinct lower(x ->> 'email')) into v_emails
    from jsonb_array_elements(coalesce((select invitees from public.fathom_recordings where id = v_rec), '[]'::jsonb)) x
   where not public._fathom_coach_own(v_coach, x ->> 'email', x ->> 'name');
  -- a. A portal session within 2 hours (147; 080 said 45 minutes) with that client or a group member.
  if v_start is not null and coalesce(array_length(v_emails, 1), 0) > 0 then
    select array_agg(s.id) into v_found
      from public.coach_sessions s
     where s.coach_id = v_coach and s.recap_sent_at is null
       and s.starts_at between v_start - interval '2 hours' and v_start + interval '2 hours'
       and (s.outcome is null or s.outcome = 'held')
       and (exists (select 1 from public.client_profiles p left join auth.users u on u.id = p.user_id
                     where p.id = s.profile_id and (lower(p.email) = any (v_emails) or lower(u.email) = any (v_emails)))
         or exists (select 1 from public.coach_group_members m left join public.client_profiles p on p.id = m.profile_id
                     left join auth.users u on u.id = p.user_id
                     where m.group_id = s.group_id and (lower(m.email) = any (v_emails) or lower(p.email) = any (v_emails) or lower(u.email) = any (v_emails))));
  end if;
  if coalesce(array_length(v_found, 1), 0) = 1 then
    if public._fathom_attach(v_rec, v_found[1]) = 'attached' then
      update public.fathom_recordings set matched_by = 'session', profile_id = (select s.profile_id from public.coach_sessions s where s.id = v_found[1]) where id = v_rec;
      perform public._fathom_remember(v_rec);
      return jsonb_build_object('status', 'attached', 'recording', v_rec, 'session', v_found[1]);
    end if;
  end if;
  if coalesce(array_length(v_found, 1), 0) > 1 then
    return jsonb_build_object('status', 'waiting', 'recording', v_rec, 'matches', array_length(v_found, 1));
  end if;

  -- b. A calendar item at that time with one client on it (its client, or a guest's email), else one lead: first the
  --    items starting within 15 minutes of the recording, then within an hour (a busy day's neighbouring call never
  --    makes the one that was recorded ambiguous).
  if v_start is not null then
    foreach v_win in array array[interval '15 minutes', interval '1 hour'] loop
      exit when v_by is not null;
      v_people := null; v_leads := null;
      select array_agg(distinct p.id) into v_people
        from public.coach_cal_items i
        join public.client_profiles p on p.coach_id = v_coach and p.merged_into is null
        left join auth.users u on u.id = p.user_id
       where i.coach_id = v_coach and not i.removed and not i.all_day
         and i.starts_at between v_start - v_win and v_start + v_win
         and (i.profile_id = p.id
              or exists (select 1 from public.coach_cal_guests g where g.item_id = i.id
                          and (g.profile_id = p.id or lower(g.email) in (lower(p.email), lower(u.email)))));
      if coalesce(array_length(v_people, 1), 0) = 1 then v_by := 'calendar'; end if;
      if v_by is null and coalesce(array_length(v_people, 1), 0) = 0 then
        select array_agg(distinct l.id) into v_leads
          from public.coach_cal_items i
          join public.coach_cal_guests g on g.item_id = i.id
          join public.coach_leads l on l.coach_id = v_coach and lower(l.email) = lower(g.email)
         where i.coach_id = v_coach and not i.removed and not i.all_day
           and i.starts_at between v_start - v_win and v_start + v_win;
        if coalesce(array_length(v_leads, 1), 0) = 1 then v_by := 'calendar'; end if;
      end if;
    end loop;
  end if;
  -- c. An invitee's email from Fathom that is one client's, else one lead's.
  if v_by is null and coalesce(array_length(v_emails, 1), 0) > 0 then
    v_people := null; v_leads := null;
    select array_agg(distinct p.id) into v_people
      from public.client_profiles p left join auth.users u on u.id = p.user_id
     where p.coach_id = v_coach and p.merged_into is null and (lower(p.email) = any (v_emails) or lower(u.email) = any (v_emails));
    if coalesce(array_length(v_people, 1), 0) = 1 then v_by := 'email'; end if;
    if v_by is null and coalesce(array_length(v_people, 1), 0) = 0 then
      select array_agg(distinct l.id) into v_leads from public.coach_leads l where l.coach_id = v_coach and lower(l.email) = any (v_emails);
      if coalesce(array_length(v_leads, 1), 0) = 1 then v_by := 'email'; end if;
    end if;
  end if;
  -- d. What Tim matched before: the same invitee email, else the same title pattern.
  if v_by is null then
    v_people := null; v_leads := null;
    select array_agg(distinct m.profile_id) filter (where m.profile_id is not null), array_agg(distinct m.lead_id) filter (where m.lead_id is not null)
      into v_people, v_leads
      from public.fathom_match_rules m where m.coach_id = v_coach and m.kind = 'email' and m.key = any (coalesce(v_emails, '{}'));
    if coalesce(array_length(v_people, 1), 0) + coalesce(array_length(v_leads, 1), 0) <> 1 then
      v_key := public.fathom_title_key(p_meeting ->> 'title');
      select array_agg(m.profile_id) filter (where m.profile_id is not null), array_agg(m.lead_id) filter (where m.lead_id is not null)
        into v_people, v_leads
        from public.fathom_match_rules m where m.coach_id = v_coach and m.kind = 'title' and m.key = v_key;
    end if;
    if coalesce(array_length(v_people, 1), 0) + coalesce(array_length(v_leads, 1), 0) = 1 then v_by := 'remembered'; end if;
  end if;

  if v_by is not null then
    begin
      if coalesce(array_length(v_people, 1), 0) = 1 then
        if public._fathom_to_client(v_rec, v_people[1], v_by, null) = 'attached' then
          return jsonb_build_object('status', 'attached', 'recording', v_rec, 'matched_by', v_by);
        end if;
      elsif coalesce(array_length(v_leads, 1), 0) = 1 then
        if public._fathom_to_lead(v_rec, v_leads[1], v_by) = 'attached' then
          return jsonb_build_object('status', 'attached', 'recording', v_rec, 'matched_by', v_by, 'lead', v_leads[1]);
        end if;
      end if;
    exception when others then
      -- A session that can't be made (inside a client's 14 days, say) leaves the recording waiting for Tim.
      null;
    end;
  end if;
  return jsonb_build_object('status', 'waiting', 'recording', v_rec, 'matches', 0);
end;
$$;
revoke all on function public.fathom_take(text, jsonb) from public, anon, authenticated;
grant execute on function public.fathom_take(text, jsonb) to service_role;

-- ---------------------------------------------------------------- 2. "Which client was it?"
-- The coach's answer for a waiting recording, or Change for a matched one. Exactly one of p_session (join that
-- session), p_profile (their session within 12 hours when p_join, else a held session of p_kind counted towards
-- p_engagement) or p_lead. Returns { status: 'attached' | 'taken' | 'sent' | 'not_found', session }.
create or replace function public.fathom_choose(p_recording uuid, p_session uuid default null, p_profile uuid default null,
                                                p_lead uuid default null, p_kind text default 'coaching', p_engagement uuid default null,
                                                p_join boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid;
  r public.fathom_recordings;
  v_out text;
begin
  perform public._coach_code_needed();
  v_me := public.my_coach_id();
  if v_me is null then raise exception 'Only a coach can do this.' using errcode = '42501'; end if;
  if (p_session is not null)::int + (p_profile is not null)::int + (p_lead is not null)::int <> 1 then
    raise exception 'Choose one session, client or lead.' using errcode = '22023';
  end if;
  select * into r from public.fathom_recordings where id = p_recording and coach_id = v_me for update;
  if r.id is null then return jsonb_build_object('status', 'not_found'); end if;
  if r.status = 'dismissed' then return jsonb_build_object('status', 'taken'); end if;
  if p_session is not null and not exists (select 1 from public.coach_sessions s where s.id = p_session and s.coach_id = v_me) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_profile is not null and not exists (select 1 from public.client_profiles p where p.id = p_profile and p.coach_id = v_me and p.merged_into is null) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_lead is not null and not exists (select 1 from public.coach_leads l where l.id = p_lead and l.coach_id = v_me) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if r.status = 'attached' then
    v_out := public._fathom_unmatch(r.id);
    if v_out <> 'waiting' then return jsonb_build_object('status', v_out); end if;
  end if;
  if p_lead is not null then
    v_out := public._fathom_to_lead(r.id, p_lead, 'coach');
  elsif p_session is not null then
    v_out := public._fathom_to_client(r.id, null, 'coach', 'coaching', null, p_session);
  else
    v_out := public._fathom_to_client(r.id, p_profile, 'coach', case when p_join then null else coalesce(p_kind, 'coaching') end, p_engagement);
  end if;
  if v_out = 'attached' then perform public._fathom_remember(r.id); end if;
  return jsonb_build_object('status', v_out, 'session', (select f.session_id from public.fathom_recordings f where f.id = r.id));
end;
$$;
revoke all on function public.fathom_choose(uuid, uuid, uuid, uuid, text, uuid, boolean) from public, anon;
grant execute on function public.fathom_choose(uuid, uuid, uuid, uuid, text, uuid, boolean) to authenticated;

-- Takes a matched recording back off its client or lead (the first half of "It wasn't a client call" after Change);
-- the app then dismisses it with 080's fathom_dismiss once its 10 seconds of Undo have passed.
create or replace function public.fathom_release(p_recording uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid;
begin
  perform public._coach_code_needed();
  v_me := public.my_coach_id();
  if v_me is null then raise exception 'Only a coach can do this.' using errcode = '42501'; end if;
  if not exists (select 1 from public.fathom_recordings r where r.id = p_recording and r.coach_id = v_me) then return 'not_found'; end if;
  return public._fathom_unmatch(p_recording);
end;
$$;
revoke all on function public.fathom_release(uuid) from public, anon;
grant execute on function public.fathom_release(uuid) to authenticated;

select public.record_migration(147, '147_fathom_choose_client');

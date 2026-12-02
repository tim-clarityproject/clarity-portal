-- =============================================================================
-- 080: session summaries from Fathom (Phase 6c; Tim, 26 Oct and 30 Nov 14:09; phase-6c.md).
--
-- Tim records his coaching calls with Fathom. When Fathom has processed one, its webhook ("New meeting content ready")
-- reaches the fathom-webhook Edge Function, which checks Fathom's signature and hands the meeting to fathom_take()
-- here. The portal matches it to one of Tim's sessions by the invitees' emails and the time; if exactly one session
-- matches it is attached: the session shows "Summary ready", its draft holds Fathom's summary (What you talked about)
-- and its action items (What you committed to), and nothing reaches the client until Tim presses Send (050's
-- session_send_recap, unchanged). If not, it waits on Tim's Today ("A summary needs a client") until he picks the
-- session, or dismisses it (an internal call).
--
--   1. fathom_recordings: each recording Fathom sent, once (by its webhook id and its recording id), the coach's alone;
--      a dismissed one keeps no words.
--   2. coach_sessions: summary_ready_at and summary_source ('fathom' or 'coach'); coach_session_actions: from_fathom,
--      and "Did it happen?" (happened: yes, partly or no; who answered; when).
--   3. fathom_take(): the server's (the Edge Function, with the service key): stores and matches, idempotent.
--      fathom_attach() and fathom_dismiss(): the coach's, with the 6-digit code.
--   4. session_action_happened() (the coach) and my_session_action_happened() (the client): Yes, Partly or No.
--   5. my_session_recaps() and link_open() made again: each action's answer, and a group's summaries for every member
--      on the summary link (073 found only a client's own sessions).
--
-- Additive and safe to run twice. Needs 050, 065 and 073.
-- Tests: supabase/080_fathom_summaries_test.sql and supabase/080_fathom_summaries_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.coach_session_actions') is null or to_regprocedure('public.session_mark_from_fathom(uuid)') is null
     or to_regprocedure('public.link_open(text, uuid)') is null then
    raise exception '080 needs 050, 065 and 073 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the recordings
create table if not exists public.fathom_recordings (
  id            uuid primary key default gen_random_uuid(),
  coach_id      uuid not null references public.coaches(id) on delete cascade,
  webhook_id    text not null unique check (char_length(webhook_id) between 1 and 200),
  recording_id  bigint not null check (recording_id > 0),
  title         text not null default '' check (char_length(title) <= 200),
  starts_at     timestamptz,
  ends_at       timestamptz,
  invitees      jsonb not null default '[]'::jsonb check (jsonb_typeof(invitees) = 'array' and jsonb_array_length(invitees) <= 50),
  summary       text not null default '' check (char_length(summary) <= 20000),
  actions       jsonb not null default '[]'::jsonb check (jsonb_typeof(actions) = 'array' and jsonb_array_length(actions) <= 40),
  share_url     text check (share_url is null or share_url ~ '^https://fathom\.video/'),
  status        text not null default 'waiting' check (status in ('waiting', 'attached', 'dismissed')),
  session_id    uuid references public.coach_sessions(id) on delete set null,
  received_at   timestamptz not null default now(),
  decided_at    timestamptz,
  unique (coach_id, recording_id)
);
create index if not exists fathom_recordings_waiting on public.fathom_recordings (coach_id, received_at desc) where status = 'waiting';
comment on table public.fathom_recordings is
  'Each recording Fathom sent (080), once: the coach''s alone, read with the 6-digit code, changed only through fathom_take, fathom_attach and fathom_dismiss. A dismissed recording keeps no words.';

alter table public.fathom_recordings enable row level security;
revoke all on public.fathom_recordings from public, anon, authenticated;
grant select on public.fathom_recordings to authenticated;
drop policy if exists "Fathom recordings: the coach's own" on public.fathom_recordings;
create policy "Fathom recordings: the coach's own" on public.fathom_recordings
  for select to authenticated using (coach_id = (select public.my_coach_id()));

-- ---------------------------------------------------------------- 2. the session's summary and the actions' answers
alter table public.coach_sessions add column if not exists summary_ready_at timestamptz;
alter table public.coach_sessions add column if not exists summary_source text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'coach_sessions_summary_source_ok') then
    alter table public.coach_sessions add constraint coach_sessions_summary_source_ok check (summary_source is null or summary_source in ('fathom', 'coach'));
  end if;
end
$$;
alter table public.coach_session_actions add column if not exists from_fathom boolean not null default false;
alter table public.coach_session_actions add column if not exists happened text;
alter table public.coach_session_actions add column if not exists happened_at timestamptz;
alter table public.coach_session_actions add column if not exists happened_by text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'coach_session_actions_happened_ok') then
    alter table public.coach_session_actions add constraint coach_session_actions_happened_ok
      check ((happened is null or happened in ('yes', 'partly', 'no')) and (happened_by is null or happened_by in ('coach', 'client')));
  end if;
end
$$;

-- ---------------------------------------------------------------- 3. taking a recording
-- Attaching a recording to a session (inside): the draft takes Fathom's summary where the coach hasn't written one, and
-- its action items once (each to send, landing This week); the session reads "Summary ready" and, where nobody said
-- otherwise, as having happened (065's session_mark_from_fathom). A sent session is never changed.
create or replace function public._fathom_attach(p_recording uuid, p_session uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.fathom_recordings;
  s public.coach_sessions;
  v_next integer;
begin
  select * into r from public.fathom_recordings where id = p_recording for update;
  select * into s from public.coach_sessions where id = p_session for update;
  if r.id is null or s.id is null or s.coach_id <> r.coach_id then return 'not_found'; end if;
  -- Checked again under the lock: another tab or device may have attached or dismissed it a moment ago (the
  -- break-it tester, 2 Dec). It is never attached twice, and a dismissed one's emptied words never land anywhere.
  if r.status <> 'waiting' then return 'taken'; end if;
  if s.recap_sent_at is not null then return 'sent'; end if;
  update public.coach_sessions
     set recap = case when nullif(btrim(coalesce(recap, '')), '') is null then left(r.summary, 12000) else recap end,
         summary_ready_at = now(), summary_source = 'fathom', written_up_at = coalesce(written_up_at, now())
   where id = s.id;
  if not exists (select 1 from public.coach_session_actions a where a.session_id = s.id and a.from_fathom) then
    select coalesce(max(a.position), 0) into v_next from public.coach_session_actions a where a.session_id = s.id;
    -- An action Fathom gave the coach ("Tim to send the article") comes unticked: it isn't the client's to do
    -- (the functionality tester, 2 Dec). The coach can still tick it.
    insert into public.coach_session_actions (session_id, coach_id, title, send, goes_to, position, from_fathom)
    select s.id, s.coach_id, left(btrim(x.value ->> 'text'), 300),
           coalesce(x.value ->> 'assignee', '') not in (
             select lower(e) from (select c.email e from public.coaches c where c.id = s.coach_id
                                   union select u.email from public.coaches c join auth.users u on u.id = c.user_id where c.id = s.coach_id) q where e is not null),
           'week', v_next + x.n::integer, true
      from jsonb_array_elements(r.actions) with ordinality as x(value, n)
     where char_length(btrim(coalesce(x.value ->> 'text', ''))) between 1 and 300;
  end if;
  perform public.session_mark_from_fathom(s.id);
  update public.fathom_recordings set status = 'attached', session_id = s.id, decided_at = now() where id = r.id;
  return 'attached';
end;
$$;
revoke all on function public._fathom_attach(uuid, uuid) from public, anon, authenticated, service_role;

-- The server's (the fathom-webhook Edge Function, with the service key): a meeting Fathom sent, as the Edge Function
-- read it ({ recordingId, title, startsAt, endsAt, recorderEmail, invitees: [{ email, name }], summary, actions: [{ text }],
-- shareUrl }). The same delivery twice (its webhook id), or the same recording again, changes nothing. A recording whose
-- recorder is no active coach is kept nowhere. Matching: the coach's sessions starting within 45 minutes of the
-- recording, not cancelled or moved, whose client (or a group's member) is among the invitees, by email.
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

  -- Who was there, by email, the coach's own left out.
  select array_agg(distinct lower(x ->> 'email')) into v_emails
    from jsonb_array_elements(coalesce((select invitees from public.fathom_recordings where id = v_rec), '[]'::jsonb)) x
   where lower(x ->> 'email') not in (select lower(coalesce(c.email, '')) from public.coaches c where c.id = v_coach
                                      union select lower(coalesce(u.email, '')) from auth.users u where u.id = v_coach_user);
  if v_start is not null and coalesce(array_length(v_emails, 1), 0) > 0 then
    select array_agg(s.id) into v_found
      from public.coach_sessions s
     where s.coach_id = v_coach and s.recap_sent_at is null
       and s.starts_at between v_start - interval '45 minutes' and v_start + interval '45 minutes'
       and (s.outcome is null or s.outcome = 'held')
       and (exists (select 1 from public.client_profiles p left join auth.users u on u.id = p.user_id
                     where p.id = s.profile_id and (lower(p.email) = any (v_emails) or lower(u.email) = any (v_emails)))
         or exists (select 1 from public.coach_group_members m left join public.client_profiles p on p.id = m.profile_id
                     left join auth.users u on u.id = p.user_id
                     where m.group_id = s.group_id and (lower(m.email) = any (v_emails) or lower(p.email) = any (v_emails) or lower(u.email) = any (v_emails))));
  end if;
  if coalesce(array_length(v_found, 1), 0) = 1 then
    if public._fathom_attach(v_rec, v_found[1]) = 'attached' then
      return jsonb_build_object('status', 'attached', 'recording', v_rec, 'session', v_found[1]);
    end if;
  end if;
  return jsonb_build_object('status', 'waiting', 'recording', v_rec, 'matches', coalesce(array_length(v_found, 1), 0));
end;
$$;
revoke all on function public.fathom_take(text, jsonb) from public, anon, authenticated;
grant execute on function public.fathom_take(text, jsonb) to service_role;

-- The coach picks the session for a waiting recording ("A summary needs a client").
create or replace function public.fathom_attach(p_recording uuid, p_session uuid)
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
  if not exists (select 1 from public.fathom_recordings r where r.id = p_recording and r.coach_id = v_me) then
    return 'not_found';
  end if;
  if not exists (select 1 from public.fathom_recordings r where r.id = p_recording and r.status = 'waiting') then
    return 'taken';
  end if;
  if not exists (select 1 from public.coach_sessions s where s.id = p_session and s.coach_id = v_me) then
    return 'not_found';
  end if;
  return public._fathom_attach(p_recording, p_session);
end;
$$;
revoke all on function public.fathom_attach(uuid, uuid) from public, anon;
grant execute on function public.fathom_attach(uuid, uuid) to authenticated;

-- The coach dismisses a waiting recording (an internal call): it keeps no words, only that it came (so it never comes
-- again).
create or replace function public.fathom_dismiss(p_recording uuid)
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
  update public.fathom_recordings
     set status = 'dismissed', title = '', summary = '', actions = '[]'::jsonb, invitees = '[]'::jsonb, share_url = null, decided_at = now()
   where id = p_recording and coach_id = v_me and status = 'waiting';
  return case when found then 'dismissed' else 'not_found' end;
end;
$$;
revoke all on function public.fathom_dismiss(uuid) from public, anon;
grant execute on function public.fathom_dismiss(uuid) to authenticated;

-- ---------------------------------------------------------------- 4. "Did it happen?"
-- The coach answers for an action that went with a sent summary (next session, on its page).
create or replace function public.session_action_happened(p_action uuid, p_answer text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public._coach_code_needed();
  if p_answer is not null and p_answer not in ('yes', 'partly', 'no') then
    raise exception 'Choose Yes, Partly or No.' using errcode = '22023';
  end if;
  update public.coach_session_actions a
     set happened = p_answer, happened_at = case when p_answer is null then null else now() end,
         happened_by = case when p_answer is null then null else 'coach' end
   where a.id = p_action and a.send and a.coach_id = (select public.my_coach_id())
     and exists (select 1 from public.coach_sessions s where s.id = a.session_id and s.recap_sent_at is not null);
  if not found then raise exception 'That action isn''t yours.' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.session_action_happened(uuid, text) from public, anon;
grant execute on function public.session_action_happened(uuid, text) to authenticated;

-- The client's own answer (my_session_action_happened) and what the client reads (my_session_recaps) are in part 8,
-- where a group's members each keep their own.

-- link_open (073), made again below: the summary link also finds the summaries of the groups the client is in.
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
      'minutes', m.minutes, 'total', m.sessions_total,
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
revoke all on function public.link_open(text, uuid) from public;
grant execute on function public.link_open(text, uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------- 8. a group's members each keep their own
-- (the functionality tester, 2 Dec): in a group's session each member ticks, places and answers Did it happen? for
-- their own copy of a commitment, never the whole group's. One row per member who has touched one; a one-to-one
-- session keeps these on the action itself, as 050 did.
create table if not exists public.coach_session_action_people (
  action_id uuid not null references public.coach_session_actions(id) on delete cascade,
  profile_id uuid not null references public.client_profiles(id) on delete cascade,
  coach_id uuid not null references public.coaches(id) on delete cascade,
  done_at timestamptz,
  placed_at timestamptz,
  happened text check (happened is null or happened in ('yes', 'partly', 'no')),
  happened_at timestamptz,
  happened_by text check (happened_by is null or happened_by in ('coach', 'client')),
  primary key (action_id, profile_id)
);
alter table public.coach_session_action_people enable row level security;
revoke all on public.coach_session_action_people from public, anon, authenticated;
grant select on public.coach_session_action_people to authenticated;
drop policy if exists coach_session_action_people_coach on public.coach_session_action_people;
create policy coach_session_action_people_coach on public.coach_session_action_people for select to authenticated
  using (coach_id = (select public.my_coach_id()) and public.coach_code_ok());

-- The signed-in client's own profile in a sent session's group, or null (not a group, or not theirs).
create or replace function public._my_group_profile(p_session uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.profile_id from public.coach_sessions s
    join public.coach_group_members m on m.group_id = s.group_id
    join public.client_profiles p on p.id = m.profile_id and p.user_id = (select auth.uid()) and p.merged_into is null
   where s.id = p_session and s.group_id is not null
   limit 1;
$$;
revoke all on function public._my_group_profile(uuid) from public, anon, authenticated;

create or replace function public._action_person_write(p_action uuid, p_profile uuid, p_done boolean, p_placed boolean, p_happened text, p_set_happened boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.coach_session_action_people (action_id, profile_id, coach_id)
  select a.id, p_profile, a.coach_id from public.coach_session_actions a where a.id = p_action
  on conflict (action_id, profile_id) do nothing;
  update public.coach_session_action_people x
     set done_at = case when p_done is null then x.done_at when p_done then coalesce(x.done_at, now()) else null end,
         placed_at = case when p_placed is null then x.placed_at when p_placed then coalesce(x.placed_at, now()) else null end,
         happened = case when p_set_happened then p_happened else x.happened end,
         happened_at = case when p_set_happened then (case when p_happened is null then null else now() end) else x.happened_at end,
         happened_by = case when p_set_happened then (case when p_happened is null then null else 'client' end) else x.happened_by end
   where x.action_id = p_action and x.profile_id = p_profile;
end;
$$;
revoke all on function public._action_person_write(uuid, uuid, boolean, boolean, text, boolean) from public, anon, authenticated;

create or replace function public.my_session_action(p_action uuid, p_done boolean default null, p_placed boolean default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session uuid;
  v_member uuid;
begin
  select a.session_id into v_session from public.coach_session_actions a
   where a.id = p_action and a.send and exists (select 1 from public.my_session_recaps() r where r.session_id = a.session_id);
  if v_session is null then raise exception 'That action isn''t yours.' using errcode = '42501'; end if;
  v_member := public._my_group_profile(v_session);
  if v_member is not null then
    perform public._action_person_write(p_action, v_member, p_done, p_placed, null, false);
    return;
  end if;
  update public.coach_session_actions a
  set done_at = case when p_done is null then a.done_at when p_done then coalesce(a.done_at, now()) else null end,
      placed_at = case when p_placed is null then a.placed_at when p_placed then coalesce(a.placed_at, now()) else null end
  where a.id = p_action;
end;
$$;
revoke all on function public.my_session_action(uuid, boolean, boolean) from public, anon;
grant execute on function public.my_session_action(uuid, boolean, boolean) to authenticated;

create or replace function public.my_session_action_happened(p_action uuid, p_answer text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_session uuid;
  v_member uuid;
begin
  if p_answer is not null and p_answer not in ('yes', 'partly', 'no') then
    raise exception 'Choose Yes, Partly or No.' using errcode = '22023';
  end if;
  select a.session_id into v_session from public.coach_session_actions a
   where a.id = p_action and a.send and exists (select 1 from public.my_session_recaps() r where r.session_id = a.session_id);
  if v_session is null then raise exception 'That action isn''t yours.' using errcode = '42501'; end if;
  v_member := public._my_group_profile(v_session);
  if v_member is not null then
    perform public._action_person_write(p_action, v_member, null, null, p_answer, true);
    return;
  end if;
  update public.coach_session_actions a
     set happened = p_answer, happened_at = case when p_answer is null then null else now() end,
         happened_by = case when p_answer is null then null else 'client' end
   where a.id = p_action;
end;
$$;
revoke all on function public.my_session_action_happened(uuid, text) from public, anon;
grant execute on function public.my_session_action_happened(uuid, text) to authenticated;

-- What the client reads, again: in a group's session, each action's done, placed and answer are the member's own.
create or replace function public.my_session_recaps()
returns table (session_id uuid, starts_at timestamptz, minutes integer, kind text, coach_first_name text, group_name text,
               recap text, sent_at timestamptz, actions jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select s.*, (select m.profile_id from public.coach_group_members m join public.client_profiles p on p.id = m.profile_id
                  where m.group_id = s.group_id and p.user_id = (select auth.uid()) and p.merged_into is null limit 1) member
      from public.coach_sessions s
     where s.recap_sent_at is not null
       and (exists (select 1 from public.client_profiles p
                    where p.id = s.profile_id and p.user_id = (select auth.uid()) and p.merged_into is null)
         or exists (select 1 from public.coach_group_members m join public.client_profiles p on p.id = m.profile_id
                    where m.group_id = s.group_id and p.user_id = (select auth.uid()) and p.merged_into is null))
  )
  select s.id, s.starts_at, s.minutes, s.kind, c.display_first_name, g.name, s.recap, s.recap_sent_at,
         coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'goes_to', a.goes_to,
                                                         'done', case when s.group_id is not null then x.done_at is not null else a.done_at is not null end,
                                                         'placed', case when s.group_id is not null then x.placed_at is not null else a.placed_at is not null end,
                                                         'happened', case when s.group_id is not null then x.happened else a.happened end)
                                    order by a.position, a.created_at)
                   from public.coach_session_actions a
                   left join public.coach_session_action_people x on x.action_id = a.id and x.profile_id = s.member
                  where a.session_id = s.id and a.send), '[]'::jsonb)
  from mine s
  join public.coaches c on c.id = s.coach_id
  left join public.coach_groups g on g.id = s.group_id
  order by s.starts_at desc
  limit 200;
$$;
revoke all on function public.my_session_recaps() from public, anon;
grant execute on function public.my_session_recaps() to authenticated;

-- The answer to Did it happen? is written only through session_action_happened and my_session_action_happened, so a
-- coach can never write "Sam answered" straight into the table (the break-it tester, 2 Dec). Those functions run as
-- their owner, so the guard stops only a signed-in caller's own write.
create or replace function public.coach_session_actions_happened_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.happened, new.happened_at, new.happened_by) is distinct from (old.happened, old.happened_at, old.happened_by) then
    raise exception 'Did it happen? is answered on the session page.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists coach_session_actions_happened_guard on public.coach_session_actions;
create trigger coach_session_actions_happened_guard before update on public.coach_session_actions
  for each row execute function public.coach_session_actions_happened_guard();

select public.record_migration(80, '080_fathom_summaries');

-- =============================================================================
-- 164: Fathom's matching never takes the coach for the client, and "Remember <email> for Dan?" (cycle 26; NEXT.md
-- 9 Dec 10:35 items 1, 3 and 4, and 10:40 item 3). Also B261's "This group is Alex's." for an associate.
--
--   1. _fathom_coach_own(coach, email, name): an invitee is the coach's own when the email is any of the coach's
--      addresses (coaches.email, the sign-in email, any Google calendar of theirs named by an address), or when the
--      name is the coach's own (their first name, full name or display name, a title such as "Dr" left off, or the
--      title alone, as Fathom's "Dr" for "Dr Tim Dutton") and the email isn't one of the coach's clients' or leads'.
--      fathom_take() leaves the coach's own out of every step, and _fathom_remember() never remembers one, so a call
--      with Tim's other address on it can never be remembered as a client's and match the next client's call.
--   2. client_profiles.fathom_emails: extra emails the coach said to remember for a client after choosing them for a
--      recording (HubSpot's extra email on a contact). Used ONLY to match Fathom recordings (fathom_take's steps a and
--      c), never to send anything. Written only by client_fathom_email_add() (the coach of that client, with the code):
--      a valid address, never the coach's own, never another client's of theirs, at most 10.
--   3. coach_group_owner_name(group): an associate opening a group of the practice that isn't theirs reads whose it is
--      (B261): the group's coach's first name, for a coach of The Clarity Project only; null for no such group.
--   147's rule stands: a name is only ever a suggestion; nothing here matches by name.
--
-- Additive and safe to run twice. Needs 147. It replaces fathom_take() and _fathom_remember() whole: 147's bodies with
-- the changes above. Test: supabase/164_fathom_extra_emails_test.sql (ends 164 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if to_regclass('public.fathom_match_rules') is null or to_regprocedure('public._fathom_remember(uuid)') is null then
    raise exception '164 needs 147 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 2. extra emails for Fathom matching only
alter table public.client_profiles add column if not exists fathom_emails text[] not null default '{}';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'client_profiles_fathom_emails_ok') then
    alter table public.client_profiles add constraint client_profiles_fathom_emails_ok
      check (coalesce(array_length(fathom_emails, 1), 0) <= 10);
  end if;
end
$$;
comment on column public.client_profiles.fathom_emails is
  '164: extra emails the coach said to remember for this client after choosing them for a Fathom recording ("Remember dan@example.com for Dan?"). Used only to match Fathom recordings, never to send anything. Written only by client_fathom_email_add().';
-- Written only through client_fathom_email_add(): a coach's own update can't change it.
create or replace function public.client_fathom_emails_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('clarity.fathom_emails', true), '') = 'on' then return new; end if;
  if tg_op = 'INSERT' then new.fathom_emails := '{}'; return new; end if;
  new.fathom_emails := old.fathom_emails;
  return new;
end;
$$;
drop trigger if exists client_profiles_fathom_emails_guard on public.client_profiles;
create trigger client_profiles_fathom_emails_guard before insert or update of fathom_emails on public.client_profiles
  for each row execute function public.client_fathom_emails_guard();

-- ---------------------------------------------------------------- 1. the coach's own invitees
create or replace function public._fathom_name_key(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  -- Lower case, punctuation made spaces, titles left off.
  -- "Dr Tim Dutton" is "tim dutton", "Dr." alone is nothing (null).
  select nullif(btrim(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(p_name, '')) || ' ', '[^[:alnum:][:space:]''-]+', ' ', 'g'),
                                     '^\s*((dr|mr|mrs|ms|miss|mx|prof|sir|dame)\s+)+', ''), '\s+', ' ', 'g')), '');
$$;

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
                where p.coach_id = c.id and p.merged_into is null
                  and (lower(p.email) = v_email or lower(u.email) = v_email or v_email = any (p.fathom_emails)))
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
revoke all on function public._fathom_name_key(text) from public, anon;

-- ---------------------------------------------------------------- 1. remembering, never the coach's own
-- Remembers a match: each invitee's email but the coach's own (164: any of the coach's addresses or names), and the title's pattern.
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

-- ---------------------------------------------------------------- 1. taking a recording (147's, the coach's own left out, extra emails)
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

  -- Who was there, by email, the coach's own left out (164: by any of the coach's addresses, or by the coach's own name
  -- unless that email is a client's or a lead's: "Dr" and "Tim" on Tim's calls are Tim).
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
                     where p.id = s.profile_id and (lower(p.email) = any (v_emails) or lower(u.email) = any (v_emails) or p.fathom_emails && v_emails))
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
  -- c. An invitee's email from Fathom that is one client's (164: or one the coach said to remember for them), else one lead's.
  if v_by is null and coalesce(array_length(v_emails, 1), 0) > 0 then
    v_people := null; v_leads := null;
    select array_agg(distinct p.id) into v_people
      from public.client_profiles p left join auth.users u on u.id = p.user_id
     where p.coach_id = v_coach and p.merged_into is null and (lower(p.email) = any (v_emails) or lower(u.email) = any (v_emails) or p.fathom_emails && v_emails);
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

-- ---------------------------------------------------------------- 2. "Remember <email> for Dan?"
-- Returns 'saved', 'already' (theirs already), 'refused' (not an address, the coach's own, another client's, or 10
-- already), or 'not_found' (not this coach's client).
create or replace function public.client_fathom_email_add(p_profile uuid, p_email text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid;
  v_email text := lower(btrim(coalesce(p_email, '')));
  p public.client_profiles;
begin
  perform public._coach_code_needed();
  v_me := public.my_coach_id();
  if v_me is null then raise exception 'Only a coach can do this.' using errcode = '42501'; end if;
  select * into p from public.client_profiles where id = p_profile and coach_id = v_me and merged_into is null for update;
  if p.id is null then return 'not_found'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+$' or char_length(v_email) > 254 then return 'refused'; end if;
  if v_email = lower(coalesce(p.email, '')) or v_email = any (p.fathom_emails)
     or v_email = (select lower(coalesce(u.email, '')) from auth.users u where u.id = p.user_id) then
    return 'already';
  end if;
  if public._fathom_coach_own(v_me, v_email, null) then return 'refused'; end if;
  if exists (select 1 from public.client_profiles o left join auth.users u on u.id = o.user_id
              where o.coach_id = v_me and o.id <> p.id and o.merged_into is null
                and (lower(o.email) = v_email or lower(u.email) = v_email or v_email = any (o.fathom_emails))) then
    return 'refused';
  end if;
  if coalesce(array_length(p.fathom_emails, 1), 0) >= 10 then return 'refused'; end if;
  perform set_config('clarity.fathom_emails', 'on', true);
  update public.client_profiles set fathom_emails = array_append(fathom_emails, v_email) where id = p.id;
  perform set_config('clarity.fathom_emails', '', true);
  return 'saved';
end;
$$;
revoke all on function public.client_fathom_email_add(uuid, text) from public, anon;
grant execute on function public.client_fathom_email_add(uuid, text) to authenticated;

-- ---------------------------------------------------------------- 3. whose group it is (B261)
create or replace function public.coach_group_owner_name(p_group uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(btrim(c.display_first_name), ''), split_part(c.full_name, ' ', 1))
    from public.coach_groups g join public.coaches c on c.id = g.coach_id
   where g.id = p_group and public.my_coach_id() is not null;
$$;
revoke all on function public.coach_group_owner_name(uuid) from public, anon;
grant execute on function public.coach_group_owner_name(uuid) to authenticated;

select public.record_migration(164, '164_fathom_extra_emails');

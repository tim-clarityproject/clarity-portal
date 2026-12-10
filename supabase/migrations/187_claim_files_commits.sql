-- =============================================================================
-- 187_claim_files_commits.sql
-- Cycle 31 (clients).
--
-- 1  B385: work saved from a coach's standing tool link (175, 186) and claimed into an account on sign-in
--    (tool_link_claim) filed no to-dos: a guest who picked "Tomorrow, 10:00" for their next step found nothing on Home
--    or the sprint once they signed up. tool_link_claim is made again exactly as 186 left it, except that it now hands
--    the decisions it made (Get unstuck, Give difficult feedback, Prepare for a difficult conversation; never a Health
--    Check, which has no commit) to 183's _guest_claim_steps, so the commits are filed exactly as guest_claim files a
--    guest's: on the day picked with its time, today with no time once the day has passed, and only once (each step
--    keeps its todo id). Work claimed before 187 is left as it is (nothing is filed after the fact).
--
-- 2  B380: an organisation's agreement the coach withdrew before the sponsor signed (B174) answered the sponsor's link
--    as 'ended', so the page said "This link has ended. Ask Alex to send a new one." sponsor_link_open is made again
--    exactly as 065 left it, except that a withdrawn agreement (its status 'cancelled' while its version is still out
--    to sign) answers { state: 'withdrawn', coach_first }, and the page says Alex withdrew it (SponsorSign.jsx). It
--    answers nothing more than 'ended' does. (Part 2 shares 187 with B385 because each is one function made again;
--    it can be split into its own number if the lead prefers.)
--
-- 3  B385 too: guest_claim_steps_filed (150) also counts steps filed from claimed tool-link work, so the page's line
--    says where the next step went ("Your next step is on today's list."), as it does for a guest.
--
-- SAFE TO RUN TWICE: create or replace only; no table changes.
-- Needs 183 (_guest_claim_steps with the picked time) and 186 (tool_link_claim's Health Check branch).
-- Test: supabase/187_claim_files_commits_test.sql (local stand-in only; never anything hosted).
-- =============================================================================

do $needs$
begin
  if to_regprocedure('public._guest_claim_steps(uuid,uuid[])') is null
     or to_regprocedure('public.tool_link_claim()') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tool_link_saves' and column_name = 'shared_with_coach') then
    raise exception '187 needs 183 and 186 first.';
  end if;
end
$needs$;

-- 1 ------------------------------------------------------------------ the claim files the commit to-dos (B385)
create or replace function public.tool_link_claim()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_email text;
  s record;
  v_id uuid;
  v_team text;
  v_name text := 'My team';
  v_data jsonb;
  v_ids uuid[] := '{}';
  n int := 0;
begin
  if v_user is null then
    return 0;
  end if;
  select lower(btrim(u.email)) into v_email from auth.users u where u.id = v_user and u.email_confirmed_at is not null;
  if v_email is null then
    return 0;
  end if;
  for s in select * from public.tool_link_saves where email = v_email and claimed_by is null loop
    if s.tool = 'health-check' then
      -- As 044's alignment_claim: a version of the account's own team named "My team", or a new one.
      v_team := null;
      select d.form_data -> 'team' ->> 'id' into v_team from public.decisions d
       where d.user_id = v_user and d.tool_type = 'strategic-alignment' and d.form_data ->> 'shape' = '2'
         and lower(btrim(d.form_data -> 'team' ->> 'name')) = lower(v_name) and coalesce(d.form_data -> 'team' ->> 'id', '') <> ''
       order by d.updated_at desc nulls last limit 1;
      v_team := coalesce(v_team, gen_random_uuid()::text);
      v_data := case when jsonb_typeof(s.form_data) = 'object' then s.form_data else '{}'::jsonb end;
      if not (v_data ? 'completedAt') then
        v_data := v_data || jsonb_build_object('completedAt', to_char(s.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
      end if;
      insert into public.decisions (user_id, tool_type, title, form_data, status, draft)
      values (v_user, 'strategic-alignment', v_name, jsonb_build_object(
          'shape', 2, 'team', jsonb_build_object('id', v_team, 'name', v_name),
          'date', to_char(s.updated_at at time zone 'UTC', 'YYYY-MM-DD'), 'made', 'team', 'from', null,
          'data', v_data, 'step', null, 'shared_with_coach', s.shared_with_coach,
          'from_outside', jsonb_build_object('at', to_char(s.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))),
        'completed', false)
      returning id into v_id;
    else
      insert into public.decisions (user_id, tool_type, title, form_data, status, draft)
      values (v_user, case s.tool when 'grow' then 'grow' when 'give-feedback' then 'tough-conversation' else 'difficult-conversation' end,
        coalesce(s.title, public._tool_link_label(s.tool)), s.form_data, 'completed', false)
      returning id into v_id;
      v_ids := v_ids || v_id;  -- 187: its commit is filed below, as a guest's is
    end if;
    update public.tool_link_saves set claimed_by = v_user, claimed_decision = v_id, view_hash = null, return_hash = null
     where id = s.id;
    n := n + 1;
  end loop;
  -- 187 (B385): the commit to-dos, exactly as guest_claim files a guest's (183's _guest_claim_steps: Get unstuck's next
  -- steps on their day with their time, a conversation on its day and time, today once the day has passed). Each one
  -- is marked with its todo id, so nothing is ever filed twice.
  if array_length(v_ids, 1) > 0 then
    perform public._guest_claim_steps(v_user, v_ids);
  end if;
  return n;
end;
$$;
revoke all on function public.tool_link_claim() from public, anon, authenticated, service_role;
grant execute on function public.tool_link_claim() to authenticated;

-- 2 ------------------------------------------------------------------ a withdrawn agreement's sponsor link says so (B380)
create or replace function public.sponsor_link_open(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select sl.*, v.terms, v.clauses, v.currency, v.fx_rate, v.total_minor, v.status as v_status, v.version, v.sponsor_signed_at,
         v.personal_note, o.name as org_name, c.display_first_name as coach_first, a.status as a_status
    into l
    from public.sponsor_sign_links sl
    join public.agreement_versions v on v.id = sl.version_id
    join public.agreements a on a.id = sl.agreement_id and a.kind = 'sponsor'
    left join public.organisations o on o.id = a.organisation_id
    join public.coaches c on c.id = sl.coach_id
   where sl.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if not found then
    return null;
  end if;
  if l.sponsor_signed_at is not null then
    return jsonb_build_object('state', 'signed', 'signed_at', l.sponsor_signed_at, 'coach_first', left(coalesce(l.coach_first, ''), 60),
                              'org_name', l.org_name, 'version_id', l.version_id);
  end if;
  -- 187 (B380): withdrawn by the coach before the sponsor signed (B174: the agreement cancelled while its version was
  -- out to sign) says so, so the page never suggests a new link would help. Nothing more than 'ended' answers.
  if l.a_status = 'cancelled' and l.v_status = 'sent' then
    return jsonb_build_object('state', 'withdrawn', 'coach_first', left(coalesce(l.coach_first, ''), 60));
  end if;
  if l.ended_at is not null or l.expires_at <= now() or l.v_status <> 'sent' then
    return jsonb_build_object('state', 'ended', 'coach_first', left(coalesce(l.coach_first, ''), 60));
  end if;
  insert into public.agreement_link_opens (coach_id, version_id, who) values (l.coach_id, l.version_id, 'sponsor') on conflict do nothing;
  return jsonb_build_object('state', 'open', 'version_id', l.version_id, 'version', l.version, 'sponsor_name', l.sponsor_name,
    'sponsor_role', l.sponsor_role, 'org_name', l.org_name, 'coach_first', left(coalesce(l.coach_first, ''), 60),
    'personal_note', l.personal_note, 'terms', l.terms, 'clauses', l.clauses, 'currency', l.currency, 'fx_rate', l.fx_rate,
    'total_minor', l.total_minor, 'needs_po', coalesce((l.terms ->> 'needsPO')::boolean, false),
    -- 061's fingerprint, worked out the same way here (agreement_fingerprint answers nobody signed out).
    'fingerprint', encode(sha256(convert_to(l.terms::text || '|' || l.clauses::text || '|' || l.currency || '|' || coalesce(l.fx_rate::text, ''), 'UTF8')), 'hex'));
end;
$$;
revoke all on function public.sponsor_link_open(text) from public;
grant execute on function public.sponsor_link_open(text) to anon, authenticated, service_role;

-- 3 ------------------------------------------------------------------ where the claim's first step went (B385, as B166)
-- 150's guest_claim_steps_filed made again exactly, except that work claimed from a standing tool link counts as a
-- guest's does, so the page's one line says where the next step went ("Your next step is on today's list.").
create or replace function public.guest_claim_steps_filed()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when count(*) = 0 then null else jsonb_build_object('count', count(*), 'first_day', min(t.planned_on)) end
    from public.todos t
    join public.decisions d on d.id = t.source_id and d.user_id = t.user_id
   where t.user_id = (select auth.uid()) and t.deleted_at is null and t.strategy_id is null
     and t.source in ('get_unstuck', 'other_tool') and t.created_at > now() - interval '10 minutes'
     and d.tool_type in ('grow', 'tough-conversation', 'difficult-conversation')
     and (exists (select 1 from public.guests g where g.claimed_by = t.user_id)
          or exists (select 1 from public.tool_link_saves s where s.claimed_by = t.user_id and s.claimed_decision = d.id));
$$;
revoke all on function public.guest_claim_steps_filed() from public, anon;
grant execute on function public.guest_claim_steps_filed() to authenticated;

select public.record_migration(187, '187_claim_files_commits');

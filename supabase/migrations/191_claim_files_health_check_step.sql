-- =============================================================================
-- 191_claim_files_health_check_step.sql
-- Cycle 32 (tools).
--
-- The straight-in Strategic Alignment Health Check ends with one optional box, "One small next step", with the one day
-- control and an optional time (NEXT.md 10 Dec 00:22 answer 6; Action first rule 2). It is kept with the saved results
-- (tool_link_saves.form_data -> 'nextStep': { text, on, time }) and filed as a to-do only once the save is claimed into
-- an account. tool_link_claim is made again exactly as 187 left it, except that its Health Check branch now files that
-- step: a to-do with no Strategy and no sprint (134), on the day picked with its time, today with no time once the day
-- has passed (166's rule, through _guest_claim_day_ok), with the claimed decision as its source, and its todo id kept
-- in the decision's data (data -> nextStep -> todo_id). Nothing is filed for an empty box. Saves claimed before 191 are
-- left as they are.
--
-- SAFE TO RUN TWICE: create or replace only; no table changes.
-- Needs 166 (_guest_claim_day_ok), 163 (person_zone), 137 (app_day) and 187 (tool_link_claim as it stands).
-- Test: supabase/191_claim_files_health_check_step_test.sql (local stand-in only; never anything hosted).
-- =============================================================================

do $needs$
begin
  if to_regprocedure('public._guest_claim_steps(uuid,uuid[])') is null
     or to_regprocedure('public._guest_claim_day_ok(text)') is null
     or to_regprocedure('public.person_zone(uuid)') is null
     or to_regprocedure('public.tool_link_claim()') is null then
    raise exception '191 needs 166, 183 and 187 first.';
  end if;
end
$needs$;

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
  v_step jsonb;   -- 191
  v_text text;
  v_on text;
  v_day date;
  v_time time;
  v_today date;
  v_todo uuid;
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
      -- 191: the Health Check's one small next step (NEXT.md 10 Dec 00:22 answer 6), filed now it is in an account: a
      -- to-do with no Strategy and no sprint on the day picked with its time, today with no time once that day has
      -- passed (as 166's next steps). Nothing when the box was left empty. Claimed once (claimed_by), so filed once.
      v_step := case when jsonb_typeof(v_data -> 'nextStep') = 'object' then v_data -> 'nextStep' else null end;
      v_text := left(btrim(coalesce(v_step ->> 'text', '')), 300);
      if v_text <> '' then
        v_today := public.app_day(now(), public.person_zone(v_user));
        v_on := coalesce(v_step ->> 'on', '');
        v_day := v_today;
        v_time := null;
        if public._guest_claim_day_ok(v_on) then
          if v_on::date >= v_today then
            v_day := v_on::date;
            if coalesce(v_step ->> 'time', '') ~ '^([01]\d|2[0-3]):[0-5]\d' then
              v_time := left(v_step ->> 'time', 5)::time;
            end if;
          end if;
        end if;
        insert into public.todos (user_id, strategy_id, text, source, source_id, planned_on, planned_time, created_on)
        values (v_user, null, v_text, 'other_tool', v_id, v_day, v_time, v_today)
        returning id into v_todo;
        update public.decisions
           set form_data = jsonb_set(form_data, '{data,nextStep}', v_step || jsonb_build_object('todo_id', v_todo))
         where id = v_id;
      end if;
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

select public.record_migration(191, '191_claim_files_health_check_step');

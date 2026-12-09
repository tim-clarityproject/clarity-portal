-- =============================================================================
-- 183_guest_prepare_when_time.sql
-- B364 (cycle 30): a guest's Prepare for a difficult conversation is filed on claim at the time they picked, not on
-- its day alone. 166 read the picked time ('whenTime') for Give difficult feedback only; Prepare keeps its time as
-- 'when_time' (src/lib/prepareConversation/model.js prepForm), so a guest who picked "Thursday, 14:30" got a to-do on
-- Thursday with no time once they signed up.
--
-- WHAT IT DOES
--   1  public._guest_claim_steps (150, 163, 166) made again exactly as 166 left it, except that the conversation
--      branch reads the time from 'whenTime' or 'when_time', for both tools: a real HH:MM on a day not yet passed is
--      kept as planned_time; anything else files the day alone (as before). Get unstuck's branch is unchanged.
--
-- SAFE TO RUN TWICE: create or replace only.
-- Test: supabase/183_guest_prepare_when_time_test.sql (local stand-in only; never anything hosted). Needs 166.
-- =============================================================================

do $needs$
begin
  if to_regprocedure('public._guest_claim_steps(uuid,uuid[])') is null
     or to_regprocedure('public._guest_claim_day_ok(text)') is null then
    raise exception '183 needs 166 first.';
  end if;
end
$needs$;

-- 1 ------------------------------------------------------------------ next steps filed on claim, on their day and time
create or replace function public._guest_claim_steps(p_user uuid, p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  v_today date := public.app_day(now(), public.person_zone(p_user));  -- the person's own today (163)
  v_steps jsonb;
  v_step jsonb;
  v_out jsonb;
  v_text text;
  v_day date;
  v_on text;
  v_tm text;
  v_time time;
  v_id uuid;
  n integer := 0;
  i integer;
begin
  if p_user is null or p_ids is null then
    return 0;
  end if;
  for d in select x.id, x.tool_type, x.form_data from public.decisions x
            where x.id = any (p_ids) and x.user_id = p_user and x.guest_id is null loop
    if d.tool_type = 'grow' and jsonb_typeof(d.form_data -> 'next_steps') = 'array' then
      v_out := '[]'::jsonb;
      for i in 0 .. jsonb_array_length(d.form_data -> 'next_steps') - 1 loop
        v_step := d.form_data -> 'next_steps' -> i;
        v_text := left(btrim(coalesce(v_step ->> 'text', '')), 300);
        if jsonb_typeof(v_step) = 'object' and v_text <> '' and coalesce(v_step ->> 'todo_id', '') = '' then
          -- On the day the guest picked, with its time (B296; B234's commit shape), as the conversation branch below;
          -- today, with no time, when the day has passed or none was picked (a plan from before B234).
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
          values (p_user, null, v_text, 'get_unstuck', d.id, v_day, v_time, v_today)
          returning id into v_id;
          v_step := v_step || jsonb_build_object('todo_id', v_id);
          n := n + 1;
        end if;
        v_out := v_out || jsonb_build_array(v_step);
      end loop;
      update public.decisions set form_data = form_data || jsonb_build_object('next_steps', v_out) where id = d.id;
    elsif d.tool_type in ('tough-conversation', 'difficult-conversation')
          and coalesce(d.form_data -> 'todo' ->> 'id', '') = '' then
      v_on := coalesce(d.form_data ->> 'whenOn', d.form_data ->> 'when_on', '');
      -- only a conversation they gave a day (the commit, 17:22): on that day, or today once it has passed
      continue when not public._guest_claim_day_ok(v_on);
      v_day := v_today;
      v_time := null;
      if v_on::date >= v_today then
        v_day := v_on::date;
        -- B364 (183): Prepare's picked time too ('when_time', prepForm), as Give difficult feedback's ('whenTime').
        v_tm := coalesce(nullif(d.form_data ->> 'whenTime', ''), nullif(d.form_data ->> 'when_time', ''), '');
        if v_tm ~ '^([01]\d|2[0-3]):[0-5]\d$' then
          v_time := v_tm::time;
        end if;
      end if;
      v_text := left(concat_ws(', ',
        case when d.tool_type = 'tough-conversation' then 'Give the feedback' else 'Have the conversation' end,
        nullif(btrim(coalesce(d.form_data ->> 'whenWhere', d.form_data ->> 'when_where', '')), '')), 300);
      insert into public.todos (user_id, strategy_id, text, source, source_id, planned_on, planned_time, created_on)
      values (p_user, null, v_text, 'other_tool', d.id, v_day, v_time, v_today)
      returning id into v_id;
      update public.decisions set form_data = form_data || jsonb_build_object('todo', jsonb_build_object('id', v_id, 'where', 'day'))
       where id = d.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public._guest_claim_steps(uuid, uuid[]) from public, anon, authenticated;

select public.record_migration(183, '183_guest_prepare_when_time');

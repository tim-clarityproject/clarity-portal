-- =============================================================================
-- 166_guest_steps_on_their_day.sql
-- B296 (NEXT.md 9 Dec 16:22; a bug against B234): a guest's Get unstuck next steps are filed on claim on the day the
-- guest picked, with its time, not on the sign-up day. 150 (and 163, which only changed whose "today") filed every
-- Get unstuck step on today with no time, so "Your next step is on today's list." was said of a step put on Friday.
--
-- WHAT IT DOES
--   1  public._guest_claim_day_ok(text): true when a 'YYYY-MM-DD' is a real day (never 30 Feb), so a damaged answer
--      files today instead of stopping the claim. Inside the database only.
--   2  public._guest_claim_steps (150, 163): a 'grow' next step goes on its `on` day with its `time` (HH:MM) as
--      planned_on and planned_time; today with no time when the day has passed, isn't a real day, or none was
--      picked (a plan from before B234). Still no Strategy and no sprint (where a dated to-do lands is held for the
--      performance system's redesign, B300). The conversation branch is 163's, with the same real-day guard.
--      Only steps with no todo_id, so a second claim adds nothing (as 150).
-- guest_claim_steps_filed (150) is unchanged: its first_day is now the picked day, and the page says "Friday's list".
--
-- SAFE TO RUN TWICE: create or replace only.
-- Test: supabase/166_guest_steps_on_their_day_test.sql (local stand-in only; never anything hosted). Needs 150, 163.
-- =============================================================================

do $needs$
begin
  if to_regprocedure('public._guest_claim_steps(uuid,uuid[])') is null
     or to_regprocedure('public.person_zone(uuid)') is null then
    raise exception '166 needs 150 and 163 first.';
  end if;
end
$needs$;

-- 1 ------------------------------------------------------------------ a real day
create or replace function public._guest_claim_day_ok(p_day text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_day is null or p_day !~ '^\d{4}-\d{2}-\d{2}$' then
    return false;
  end if;
  return to_char(p_day::date, 'YYYY-MM-DD') = p_day;
exception when others then
  return false;
end;
$$;
revoke all on function public._guest_claim_day_ok(text) from public, anon, authenticated;

-- 2 ------------------------------------------------------------------ next steps filed on claim, on their day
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
        if d.tool_type = 'tough-conversation' and coalesce(d.form_data ->> 'whenTime', '') ~ '^([01]\d|2[0-3]):[0-5]\d$' then
          v_time := (d.form_data ->> 'whenTime')::time;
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

select public.record_migration(166, '166_guest_steps_on_their_day');

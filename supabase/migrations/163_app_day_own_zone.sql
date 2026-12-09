-- =============================================================================
-- 163_app_day_own_zone.sql
-- Every client's day follows their own time zone (NEXT.md 9 Dec 10:33 and 10:40 item 2; time-zone-safeguards.md item
-- 12: anything the client sees runs on the client's own day). A bug against that decision: 137 made the app's day
-- 04:00 to 03:59 London time for everyone. From here each person's day rolls over at 04:00 on the clock of the zone
-- saved on their account (person_settings.time_zone, which the portal keeps in step with the device they use), London
-- only when none is saved. A London client's day is exactly as before. The coach portal stays on the coach's zone.
--
-- WHAT IT DOES
--   1  public.person_zone(person): the person's saved zone, or 'Europe/London' when none is saved (an unknown name
--      reads as London inside app_day, as getAppDay does). Inside the database only (security definer callers).
--   2  public.my_app_day(): the signed-in person's own app day, app_day(now(), person_zone(auth.uid())); London's for
--      the service role (no person). Anyone signed in may ask, and it tells nobody anyone else's zone.
--   3  public.person_today(person) (032, 137): the app's day on that person's own zone, so the database's own today
--      (freeze_week, make_sprint_summary, the week scores, the coach's alignment reads of a client's sprint) is the
--      client's own day, as their pages show it.
--   4  todos_record_move (028, 137) records a move on the owner's own app day, and todos.created_on's default is
--      my_app_day() (137's was London's).
--   5  _guest_claim_steps (150): next steps filed on claim go on the person's own today.
-- Nothing is moved: 137's one-off clean-up of London small-hours reviews stays as it ran.
--
-- SAFE TO RUN TWICE: create or replace and a column default only.
-- Test: supabase/163_app_day_own_zone_test.sql (local stand-in only; never anything hosted). Needs 028, 032, 137, 150.
-- =============================================================================

do $needs$
begin
  if to_regprocedure('public.app_day(timestamp with time zone,text)') is null
     or to_regprocedure('public.person_today(uuid)') is null
     or to_regprocedure('public._guest_claim_steps(uuid,uuid[])') is null
     or to_regclass('public.person_settings') is null then
    raise exception '163 needs 028, 032, 137 and 150 first.';
  end if;
end
$needs$;

-- 1 ------------------------------------------------------------------ the person's own zone
create or replace function public.person_zone(p_person uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select nullif(btrim(s.time_zone), '') from public.person_settings s where s.user_id = p_person),
    'Europe/London');
$$;
revoke all on function public.person_zone(uuid) from public, anon, authenticated;

-- 2 ------------------------------------------------------------------ the signed-in person's own day
create or replace function public.my_app_day()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select public.app_day(now(), public.person_zone((select auth.uid())));
$$;
revoke all on function public.my_app_day() from public, anon;
grant execute on function public.my_app_day() to authenticated;

-- 3 ------------------------------------------------------------------ the database's own today
create or replace function public.person_today(p_person uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  -- The app's day on the person's own saved zone (163; 137 read London's for everyone).
  select public.app_day(now(), public.person_zone(p_person));
$$;
revoke all on function public.person_today(uuid) from public, anon, authenticated;

-- 4 ------------------------------------------------------------------ a to-do's days
create or replace function public.todos_record_move()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  day date;
begin
  if (new.sprint_id, new.planned_week) is not distinct from (old.sprint_id, old.planned_week) then
    return new;
  end if;
  day := new.move_on;
  if day is null or day is not distinct from old.move_on then
    day := public.app_day(now(), public.person_zone(new.user_id));  -- the owner's own app day (163)
  end if;
  insert into public.todo_moves (todo_id, user_id, moved_on, from_sprint_id, from_week, to_sprint_id, to_week)
  values (new.id, new.user_id, day, old.sprint_id, old.planned_week, new.sprint_id, new.planned_week);
  return new;
end;
$$;
revoke all on function public.todos_record_move() from public, anon, authenticated;

alter table public.todos alter column created_on set default public.my_app_day();

-- 5 ------------------------------------------------------------------ next steps filed on claim (150)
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
          insert into public.todos (user_id, strategy_id, text, source, source_id, planned_on, created_on)
          values (p_user, null, v_text, 'get_unstuck', d.id, v_today, v_today)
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
      continue when v_on !~ '^\d{4}-\d{2}-\d{2}$';
      v_day := v_today;
      v_time := null;
      if v_on::date >= v_today then
        v_day := v_on::date;
        if d.tool_type = 'tough-conversation' and coalesce(d.form_data ->> 'whenTime', '') ~ '^\d{2}:\d{2}$' then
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

select public.record_migration(163, '163_app_day_own_zone');

-- =============================================================================
-- 105_todo_day_and_time_test.sql
-- Checks supabase/migrations/105_todo_day_and_time.sql. RUN ORDER: after 105 (twice is fine). Dry run only, on a
-- local stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (an invented client's Meeting planner commit: "Send the board pack", Thursday at 09:30)
--   a  a person writes their own to-do's day and time, and reads them back ('09:30:00')
--   b  a time with no day is refused; a day with no time is kept
--   c  someone else can't read or change that to-do's day or time
--   d  105 is recorded
-- It ends with 105 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  me uuid;
  other uuid;
  st uuid;
  td uuid := gen_random_uuid();
  got record;
  n int;
  pl uuid;
begin
  select s.id, s.user_id into st, me from public.plan_strategies s limit 1;
  if me is null then
    -- No plan yet (a fresh stand-in): one for the first person, rolled back with the rest.
    select id into me from auth.users order by created_at limit 1;
    if me is null then raise exception '105 FAILED: the database has nobody to check with.'; end if;
    insert into public.performance_plans (user_id, mission) values (me, 'Lead the team calmly') returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, me, 'Protect time for deep work', 0) returning id into st;
  end if;
  select id into other from auth.users where id <> me order by created_at limit 1;

  perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- a
  insert into public.todos (id, user_id, strategy_id, text, source, planned_on, planned_time)
  values (td, me, st, 'Send the board pack', 'meeting_plan', date '2026-12-17', time '09:30');
  select planned_on, planned_time into got from public.todos where id = td;
  if got.planned_on is distinct from date '2026-12-17' or got.planned_time is distinct from time '09:30' then
    f := f || format('a the day and time read back, got %s %s', got.planned_on, got.planned_time);
  end if;
  update public.todos set planned_time = time '14:15' where id = td;
  select planned_time into got from public.todos where id = td;
  if got.planned_time is distinct from time '14:15' then f := f || format('a a new time is kept, got %s', got.planned_time); end if;

  -- b
  begin
    update public.todos set planned_on = null where id = td;
    f := f || 'b a time with no day is refused';
  exception when check_violation then null;
  end;
  update public.todos set planned_time = null where id = td;
  select planned_on, planned_time into got from public.todos where id = td;
  if got.planned_on is null or got.planned_time is not null then f := f || 'b a day with no time is kept'; end if;

  -- c
  if other is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
    select count(*) into n from public.todos where id = td;
    if n <> 0 then f := f || 'c someone else reads the to-do'; end if;
    update public.todos set planned_time = time '08:00' where id = td;
    perform set_config('role', 'none', true);
    select planned_time into got from public.todos where id = td;
    if got.planned_time is not null then f := f || 'c someone else changes its time'; end if;
  end if;
  perform set_config('role', 'none', true);

  -- d
  if not exists (select 1 from public.migration_log where number = 105) then f := f || 'd 105 is recorded'; end if;

  if cardinality(f) > 0 then raise exception '105 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '105 CHECKS PASSED';
end
$t$;

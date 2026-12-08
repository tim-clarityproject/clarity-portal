-- =============================================================================
-- 134_todos_without_strategy_test.sql
-- Checks supabase/migrations/134_todos_without_strategy.sql. RUN ORDER: after 134 (twice is fine). Dry run only, on a
-- local stand-in, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (an invented person with no plan, listing today in the Daily plan: "Call the venue", 14:00)
--   a  a person writes their own to-do with no Strategy, kept on today with a time, and reads it back
--   b  ticking it done works, and a Strategy can still be given to it later
--   c  someone else can't read it, change it or give it their own Strategy
--   d  a to-do with a Strategy that belongs to someone else is still refused (p1_same_owner)
--   e  134 is recorded
-- It ends with 134 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  me uuid;
  other uuid;
  st uuid;
  other_st uuid;
  td uuid := gen_random_uuid();
  got record;
  n int;
  pl uuid;
begin
  select id into me from auth.users order by created_at limit 1;
  select id into other from auth.users where id <> me order by created_at limit 1;
  if me is null or other is null then raise exception '134 FAILED: the database needs two people to check with.'; end if;
  -- A Strategy of each person's own (rolled back with the rest).
  insert into public.performance_plans (user_id, mission) values (me, 'Lead the team calmly') returning id into pl;
  insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, me, 'Protect time for deep work', 0) returning id into st;
  insert into public.performance_plans (user_id, mission) values (other, 'Grow the club') returning id into pl;
  insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, other, 'Recruit volunteers', 0) returning id into other_st;

  perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- a
  insert into public.todos (id, user_id, strategy_id, text, source, created_on, planned_on, planned_time)
  values (td, me, null, 'Call the venue', 'plan_my_day', date '2026-12-08', date '2026-12-08', time '14:00');
  select strategy_id, sprint_id, planned_week, planned_on, planned_time into got from public.todos where id = td;
  if got.strategy_id is not null or got.sprint_id is not null or got.planned_week is not null
     or got.planned_on is distinct from date '2026-12-08' or got.planned_time is distinct from time '14:00' then
    f := f || format('a read back: %s', row_to_json(got));
  end if;

  -- b
  update public.todos set done_on = date '2026-12-08' where id = td;
  select done_on into got from public.todos where id = td;
  if got.done_on is distinct from date '2026-12-08' then f := f || 'b ticked done'; end if;
  update public.todos set strategy_id = st where id = td;
  select strategy_id into got from public.todos where id = td;
  if got.strategy_id is distinct from st then f := f || 'b a Strategy given later'; end if;
  update public.todos set strategy_id = null where id = td;

  -- c
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  select count(*) into n from public.todos where id = td;
  if n <> 0 then f := f || 'c someone else reads it'; end if;
  update public.todos set text = 'Changed' where id = td;
  perform set_config('role', 'none', true);
  select text, strategy_id into got from public.todos where id = td;
  if got.text <> 'Call the venue' or got.strategy_id is not null then f := f || 'c someone else changes it'; end if;

  -- d
  perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    update public.todos set strategy_id = other_st where id = td;
    f := f || 'd another person''s Strategy is refused';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', 'none', true);

  -- e
  if not exists (select 1 from public.migration_log where number = 134) then f := f || 'e 134 is recorded'; end if;

  if cardinality(f) > 0 then raise exception '134 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '134 CHECKS PASSED';
end
$t$;

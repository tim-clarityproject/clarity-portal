-- =============================================================================
-- 197_week_of_todos_and_return_account_test.sql
-- Checks supabase/migrations/197_week_of_todos_and_return_account.sql. RUN ORDER: after 197 (twice is fine). Dry run
-- only, on a local stand-in or the test project. Everything it makes is deleted at the end. Nothing is sent. Invented
-- people.
--
-- WHAT IT CHECKS
--   a  (B460) Sam Carter Quick adds "Book the physio" for the week of Mon 14 Dec with no Strategy: kept with no sprint,
--      no week and no day, its week's first day in planned_week_of, and read back by him
--   b  a day picked later (planned_on) is kept beside it; a time still needs a day (107)
--   c  someone else can't read or change his to-do's week
--   d  (B446) the server's return outbox answers has_account: false for a guest's email with no account (Daniela, a
--      guest in Dubuque), true for one that has an account, on the used-link outbox too; both stay closed to anon and
--      signed-in people
--   e  197 is recorded
-- It ends with 197 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  me uuid;
  other uuid;
  td uuid := gen_random_uuid();
  got record;
  n int;
  v_coach uuid;
  v_token text;
  v_view text;
  v_save uuid;
  v_used text;
  v_known text;
  r jsonb;
  form jsonb := '{"goal":"Get the regatta crew back on one plan","steps":[]}'::jsonb;
begin
  select id into me from auth.users order by created_at limit 1;
  if me is null then raise exception '197 FAILED: the database has nobody to check with.'; end if;
  select id into other from auth.users where id <> me order by created_at limit 1;

  -- a
  perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into public.todos (id, user_id, strategy_id, text, source, sprint_id, planned_week, planned_on, planned_week_of)
  values (td, me, null, 'Book the physio', 'manual', null, null, null, date '2026-12-14');
  select sprint_id, planned_week, planned_on, planned_week_of into got from public.todos where id = td;
  if got.planned_week_of is distinct from date '2026-12-14' or got.planned_on is not null or got.sprint_id is not null or got.planned_week is not null then
    f := f || format('a the week with no day read back, got %s %s %s %s', got.sprint_id, got.planned_week, got.planned_on, got.planned_week_of);
  end if;

  -- b
  update public.todos set planned_on = date '2026-12-16', planned_time = time '07:30' where id = td;
  select planned_on, planned_time, planned_week_of into got from public.todos where id = td;
  if got.planned_on is distinct from date '2026-12-16' or got.planned_time is distinct from time '07:30' or got.planned_week_of is distinct from date '2026-12-14' then
    f := f || format('b a day and time picked later are kept, got %s %s %s', got.planned_on, got.planned_time, got.planned_week_of);
  end if;
  begin
    update public.todos set planned_on = null where id = td;
    f := f || 'b a time with no day is refused (107)';
  exception when check_violation then null;
  end;

  -- c
  if other is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
    select count(*) into n from public.todos where id = td;
    if n <> 0 then f := f || 'c someone else reads the to-do'; end if;
    update public.todos set planned_week_of = date '2026-12-21' where id = td;
    perform set_config('role', 'none', true);
    select planned_week_of into got from public.todos where id = td;
    if got.planned_week_of is distinct from date '2026-12-14' then f := f || 'c someone else changes its week'; end if;
  end if;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  delete from public.todos where id = td;

  -- d
  select x.user_id into v_coach from public.coaches x where x.active and x.role = 'owner' limit 1;
  if v_coach is null then raise exception '197 FAILED: the database has no owner coach to check with.'; end if;
  select lower(btrim(u.email)) into v_known from auth.users u where u.email is not null order by u.created_at limit 1;
  delete from public.tool_link_saves where email in ('daniela.197@example.invalid', v_known) and title like '%(197)';
  perform set_config('request.jwt.claims', json_build_object('sub', v_coach, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.coach_tool_links();
  select substr(x ->> 'link_path', 4) into v_token from jsonb_array_elements(r) x where x ->> 'tool' = 'grow';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  -- A guest with no account.
  r := public.tool_link_save(v_token, 'Daniela.197@example.invalid', 'Crew plan (197)', form);
  if not coalesce((r ->> 'ok')::boolean, false) then f := f || ('d the guest saved ' || r::text); end if;
  v_view := r ->> 'view';
  v_save := (r ->> 'save_id')::uuid;
  perform set_config('request.jwt.claims', '', true);
  r := public.tool_link_outbox_take(v_view);
  if not coalesce((r ->> 'ok')::boolean, false) or (r -> 'has_account') is distinct from 'false'::jsonb then f := f || ('d no account: has_account false ' || r::text); end if;
  -- The one-time link used, a new one asked: the used outbox says the same.
  v_used := md5(random()::text) || md5(random()::text);
  update public.tool_link_saves set used_hash = public._tool_link_hash(v_used) where id = v_save;
  insert into public.tool_link_emails (save_id, email, link_path) values (v_save, 'daniela.197@example.invalid', '/t/back/' || repeat('a', 64));
  r := public.tool_link_outbox_take_used(v_used);
  if not coalesce((r ->> 'ok')::boolean, false) or (r -> 'has_account') is distinct from 'false'::jsonb then f := f || ('d used link, no account ' || r::text); end if;
  -- An email that has an account.
  if v_known is not null then
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    r := public.tool_link_save(v_token, upper(v_known), 'Crew plan (197)', form);
    perform set_config('request.jwt.claims', '', true);
    if coalesce((r ->> 'ok')::boolean, false) then
      r := public.tool_link_outbox_take(r ->> 'view');
      if (r -> 'has_account') is distinct from 'true'::jsonb then f := f || ('d an account: has_account true ' || r::text); end if;
    end if;
  end if;
  if has_function_privilege('anon', 'public.tool_link_outbox_take(text)', 'execute')
    or has_function_privilege('authenticated', 'public.tool_link_outbox_take(text)', 'execute')
    or has_function_privilege('anon', 'public.tool_link_outbox_take_used(text)', 'execute')
    or has_function_privilege('authenticated', 'public.tool_link_outbox_take_used(text)', 'execute') then
    f := f || 'd the outboxes are open beyond the server'::text;
  end if;
  delete from public.tool_link_saves where title = 'Crew plan (197)';

  -- e
  if not exists (select 1 from public.migration_log where number = 197) then f := f || 'e 197 is recorded'::text; end if;

  if cardinality(f) > 0 then raise exception '197 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '197 CHECKS PASSED';
end
$t$;

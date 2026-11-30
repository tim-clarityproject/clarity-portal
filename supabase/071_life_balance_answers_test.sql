-- =============================================================================
-- 071_life_balance_answers_test.sql
-- Checks supabase/migrations/071_life_balance_answers.sql. RUN ORDER: 043
-- onwards, then 071 (twice is fine), then this, then
-- 071_life_balance_answers_breakit_test.sql. Dry run only, on a local stand-in
-- or the test project. Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   - tool_answers takes 'life_balance', and still takes 'team_check' and
--     'emotional_wash' (043's), with one tool check only;
--   - the person saves, reads, changes and deletes a Life balance review's
--     answers as the app sends them (a draft, then completed);
--   - the Emotional wash is still never shared;
--   - wheel_of_life_checkins still takes 2, 4, 6, 8 and 10 beside an older 7;
--   - 071 is recorded.
--   It ends with the notice 071 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.t71_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.t71_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.t71_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.t71_user(p_label text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at)
  values (u, 'stage-e-071-' || p_label || '-' || u || '@example.invalid', 'authenticated', 'authenticated', now());
  return u;
end $f$;
create or replace function pg_temp.t71_n(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.t71_rows(p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return 'error ' || sqlstate;
end $f$;
-- Refused or no rows: either way nothing.
create or replace function pg_temp.t71_none(p text) returns text language sql as $f$
  select case when p in ('0', 'error 42501') then 'nothing' else p end;
$f$;
create or replace function pg_temp.t71_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want
              then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))]
              else '{}'::text[] end;
$f$;
do $t$
declare
  f text[] := '{}';
  u uuid; a uuid := gen_random_uuid(); w uuid := gen_random_uuid();
begin
  f := f || pg_temp.t71_eq('a one tool check, taking all three',
    (select count(*)::text || ':' || bool_and(pg_get_constraintdef(oid) like '%life_balance%' and pg_get_constraintdef(oid) like '%team_check%' and pg_get_constraintdef(oid) like '%emotional_wash%')::text
       from pg_constraint where conrelid = 'public.tool_answers'::regclass and conname = 'tool_answers_tool'), '1:true');
  begin
    perform pg_temp.t71_admin();
    u := pg_temp.t71_user('sam');
    perform pg_temp.t71_as(u);
    insert into public.tool_answers (id, user_id, tool, title, status, answers)
    values (a, u, 'life_balance', 'Life balance review', 'draft', jsonb_build_object('checkinId', w, 'best', 'health', 'whyNotLower', 'I walk every day.'));
    f := f || pg_temp.t71_eq('b the person saves a Life balance review''s answers',
      pg_temp.t71_n(format('select tool || '':'' || (answers ->> ''best'') from public.tool_answers where id = %L', a)), 'life_balance:health');
    update public.tool_answers set status = 'completed', finished_at = now(),
      answers = answers || jsonb_build_object('first', 'Book the gym', 'firstOn', to_char(current_date + 1, 'YYYY-MM-DD')) where id = a;
    f := f || pg_temp.t71_eq('c and finishes it',
      pg_temp.t71_n(format('select status || '':'' || (answers ->> ''first'') from public.tool_answers where id = %L', a)), 'completed:Book the gym');
    insert into public.tool_answers (user_id, tool, title, status, answers) values (u, 'team_check', 'Team check', 'draft', '{}');
    insert into public.tool_answers (user_id, tool, title, status, answers) values (u, 'emotional_wash', 'Emotional wash', 'draft', '{}');
    f := f || pg_temp.t71_eq('d team_check and emotional_wash are still taken',
      pg_temp.t71_n('select count(*)::text from public.tool_answers where tool in (''team_check'', ''emotional_wash'')'), '2');
    f := f || pg_temp.t71_eq('e the Emotional wash is still never shared',
      pg_temp.t71_rows('update public.tool_answers set shared_with_coach = true where tool = ''emotional_wash'''), 'error 23514');
    f := f || pg_temp.t71_eq('f the person deletes it',
      pg_temp.t71_rows(format('delete from public.tool_answers where id = %L', a)), '1');
    perform pg_temp.t71_admin();
    insert into public.wheel_of_life_checkins (id, user_id, checkin_date, scores, areas)
    values (w, u, current_date, '{"health": 2, "career": 4, "money": 6, "fun": 8, "home": 10, "old": 7}', '[{"key": "health", "label": "Health"}, {"key": "career", "label": "Career"}, {"key": "money", "label": "Money"}, {"key": "fun", "label": "Fun"}, {"key": "home", "label": "Home"}, {"key": "old", "label": "Old"}]');
    f := f || pg_temp.t71_eq('g the wheel keeps 2 to 10 beside an older 7',
      (select string_agg(key || '=' || value, ',' order by key) from jsonb_each_text((select scores from public.wheel_of_life_checkins where id = w))),
      'career=4,fun=8,health=2,home=10,money=6,old=7');
    raise exception 'undo' using errcode = 'P0071';
  exception when sqlstate 'P0071' then
    perform pg_temp.t71_admin();
  end;
  f := f || pg_temp.t71_eq('h 071 is recorded', (select count(*)::text from public.migration_log where number = 71), '1');
  f := f || pg_temp.t71_eq('z everything the checks made is undone',
    (select count(*)::text from auth.users where email like 'stage-e-071-%@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'071 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '071 CHECKS PASSED';
end
$t$;

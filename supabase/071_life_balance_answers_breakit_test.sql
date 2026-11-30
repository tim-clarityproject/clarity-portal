-- =============================================================================
-- 071_life_balance_answers_breakit_test.sql
-- Tries to break supabase/migrations/071_life_balance_answers.sql. RUN ORDER:
-- 043 onwards, then 071, then 071_life_balance_answers_test.sql, then this.
-- Safe to run again: everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   b1  wrong values: tools next to 'life_balance' ('Life_balance', a
--       trailing space, 'life-balance', an empty name, none), answers that
--       aren't an object (a list, a string), answers over 200 kB, a title
--       over 200 characters and a status of its own; each refused;
--   b2  another person: Ola reads nothing of Sam's review, her update and
--       delete change nothing, and she can't save one as Sam;
--   b3  someone signed out: no read, no write;
--   b4  the migration run again changes nothing: still one tool check.
--   It ends with the notice 071 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b71_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b71_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.b71_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b71_user(p_label text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at)
  values (u, 'stage-e-break71-' || p_label || '-' || u || '@example.invalid', 'authenticated', 'authenticated', now());
  return u;
end $f$;
create or replace function pg_temp.b71_n(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.b71_rows(p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return 'error ' || sqlstate;
end $f$;
-- Refused or no rows: either way nothing.
create or replace function pg_temp.b71_none(p text) returns text language sql as $f$
  select case when p in ('0', 'error 42501') then 'nothing' else p end;
$f$;
create or replace function pg_temp.b71_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want
              then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))]
              else '{}'::text[] end;
$f$;
do $b$
declare
  f text[] := '{}';
  sam uuid; ola uuid; a uuid := gen_random_uuid();
  what text;
begin
  begin
    perform pg_temp.b71_admin();
    sam := pg_temp.b71_user('sam'); ola := pg_temp.b71_user('ola');
    insert into public.tool_answers (id, user_id, tool, title, status, answers)
    values (a, sam, 'life_balance', 'Life balance review', 'completed', '{"best": "health"}');

    perform pg_temp.b71_as(sam);
    foreach what in array array[quote_literal('Life_balance'), quote_literal('life_balance '), quote_literal('life-balance'), quote_literal(''), 'null'] loop
      f := f || pg_temp.b71_eq('b1 the tool ' || what || ' is refused',
        left(pg_temp.b71_rows(format('insert into public.tool_answers (user_id, tool, answers) values (%L, %s, ''{}'')', sam, what)), 5), 'error');
    end loop;
    foreach what in array array[quote_literal('[1, 2]'), quote_literal('"words"'), 'jsonb_build_object(''x'', repeat(md5(random()::text), 7000))'] loop
      f := f || pg_temp.b71_eq('b1 answers ' || left(what, 30) || ' are refused',
        left(pg_temp.b71_rows(format('update public.tool_answers set answers = %s where id = %L', what, a)), 5), 'error');
    end loop;
    f := f || pg_temp.b71_eq('b1 a title over 200 characters is refused',
      left(pg_temp.b71_rows(format('update public.tool_answers set title = repeat(''t'', 201) where id = %L', a)), 5), 'error');
    f := f || pg_temp.b71_eq('b1 a status of its own is refused',
      left(pg_temp.b71_rows(format('update public.tool_answers set status = ''done'' where id = %L', a)), 5), 'error');
    f := f || pg_temp.b71_eq('b1 the review is unchanged',
      pg_temp.b71_n(format('select status || '':'' || (answers ->> ''best'') from public.tool_answers where id = %L', a)), 'completed:health');

    perform pg_temp.b71_as(ola);
    f := f || pg_temp.b71_eq('b2 Ola reads nothing of Sam''s',
      pg_temp.b71_n(format('select count(*)::text from public.tool_answers where id = %L', a)), '0');
    f := f || pg_temp.b71_eq('b2 Ola''s update changes nothing',
      pg_temp.b71_rows(format('update public.tool_answers set answers = ''{"best": "fun"}'' where id = %L', a)), '0');
    f := f || pg_temp.b71_eq('b2 Ola''s delete changes nothing',
      pg_temp.b71_rows(format('delete from public.tool_answers where id = %L', a)), '0');
    f := f || pg_temp.b71_eq('b2 Ola can''t save one as Sam',
      left(pg_temp.b71_rows(format('insert into public.tool_answers (user_id, tool, answers) values (%L, ''life_balance'', ''{}'')', sam)), 5), 'error');

    perform pg_temp.b71_anon();
    f := f || pg_temp.b71_eq('b3 signed out reads nothing',
      pg_temp.b71_none(pg_temp.b71_n(format('select count(*)::text from public.tool_answers where id = %L', a))), 'nothing');
    f := f || pg_temp.b71_eq('b3 signed out writes nothing',
      pg_temp.b71_none(pg_temp.b71_rows(format('insert into public.tool_answers (user_id, tool, answers) values (%L, ''life_balance'', ''{}'')', sam))), 'nothing');

    perform pg_temp.b71_admin();
    f := f || pg_temp.b71_eq('b5 after it all, Sam''s review is as she left it',
      (select status || ':' || (answers ->> 'best') from public.tool_answers where id = a), 'completed:health');
    raise exception 'undo' using errcode = 'P0071';
  exception when sqlstate 'P0071' then
    perform pg_temp.b71_admin();
  end;
  f := f || pg_temp.b71_eq('b4 still one tool check',
    (select count(*)::text from pg_constraint where conrelid = 'public.tool_answers'::regclass and pg_get_constraintdef(oid) like '%life_balance%'), '1');
  f := f || pg_temp.b71_eq('z everything the checks made is undone',
    (select count(*)::text from auth.users where email like 'stage-e-break71-%@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'071 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '071 BREAK-IT CHECKS PASSED';
end
$b$;

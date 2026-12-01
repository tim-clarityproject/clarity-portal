-- =============================================================================
-- 077_search_meaning_breakit_test.sql
-- Tries to break supabase/migrations/077_search_meaning.sql. RUN ORDER: after 077 and its own test. Dry run only, on a
-- local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   a  reading, changing or removing someone else's
--   b  keeping one under someone else's name
--   c  anyone signed out, reading or writing
--   d  the wrong shape: 383 or 385 numbers, a list of lists, NaN, infinity, a number past 1
--   e  a key or fingerprint that isn't one (spaces, markup, too long)
--   f  more than 6,000 for one person (a kept key can still be changed at the cap, an upsert included)
--   g  a coach without the 6-digit code (the password alone): reads and writes nothing
-- It ends with 077 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b77_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b77_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.b77_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b77_rows(p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.b77_none(p text) returns text language sql as $f$
  select case when p = '0' or p like 'error %' then 'nothing' else p end;
$f$;
create or replace function pg_temp.b77_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.b77_vec(n integer) returns text language sql as $f$
  select 'array[' || string_agg('0.01', ',') || ']::real[]' from generate_series(1, n);
$f$;

do $t$
declare
  f text[] := '{}';
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  v text := pg_temp.b77_vec(384);
begin
  begin
    perform pg_temp.b77_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (a, 'search-077b-a@example.invalid', 'authenticated', 'authenticated', now()),
      (b, 'search-077b-b@example.invalid', 'authenticated', 'authenticated', now());
    perform pg_temp.b77_as(a);
    execute format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, %s)', 'journal:mine', 'aaaaaaaaaaaaaaaa', v);

    -- a
    perform pg_temp.b77_as(b);
    f := f || pg_temp.b77_eq('a another can''t read them', (select count(*)::text from public.search_vectors), '0');
    f := f || pg_temp.b77_eq('a nor change them', pg_temp.b77_none(pg_temp.b77_rows('update public.search_vectors set words_hash = ''bbbbbbbbbbbbbbbb''')), 'nothing');
    f := f || pg_temp.b77_eq('a nor remove them', pg_temp.b77_none(pg_temp.b77_rows('delete from public.search_vectors')), 'nothing');
    -- b
    f := f || pg_temp.b77_eq('b nor keep one in their name', pg_temp.b77_none(pg_temp.b77_rows(format('insert into public.search_vectors (owner, item_key, words_hash, embedding) values (%L, %L, %L, %s)', a, 'journal:x', 'aaaaaaaaaaaaaaaa', v))), 'nothing');
    f := f || pg_temp.b77_eq('b nor move theirs to themselves', pg_temp.b77_none(pg_temp.b77_rows(format('update public.search_vectors set owner = %L', b))), 'nothing');
    -- c
    perform pg_temp.b77_anon();
    f := f || pg_temp.b77_eq('c signed out reads nothing', pg_temp.b77_none(pg_temp.b77_rows('select * from public.search_vectors')), 'nothing');
    f := f || pg_temp.b77_eq('c nor writes', pg_temp.b77_none(pg_temp.b77_rows(format('insert into public.search_vectors (owner, item_key, words_hash, embedding) values (%L, %L, %L, %s)', a, 'journal:y', 'aaaaaaaaaaaaaaaa', v))), 'nothing');
    -- d
    perform pg_temp.b77_as(a);
    f := f || pg_temp.b77_eq('d 383 numbers', pg_temp.b77_rows(format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, %s)', 'journal:d1', 'aaaaaaaaaaaaaaaa', pg_temp.b77_vec(383))), 'error 23514');
    f := f || pg_temp.b77_eq('d 385 numbers', pg_temp.b77_rows(format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, %s)', 'journal:d2', 'aaaaaaaaaaaaaaaa', pg_temp.b77_vec(385))), 'error 23514');
    f := f || pg_temp.b77_eq('d a list of lists', pg_temp.b77_rows('insert into public.search_vectors (item_key, words_hash, embedding) values (''journal:d3'', ''aaaaaaaaaaaaaaaa'', array[[0.1,0.2],[0.3,0.4]]::real[])'), 'error 23514');
    f := f || pg_temp.b77_eq('d NaN', pg_temp.b77_rows(format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, array_prepend(''NaN''::real, (%s)[1:383]))', 'journal:d4', 'aaaaaaaaaaaaaaaa', v)), 'error 23514');
    f := f || pg_temp.b77_eq('d infinity', pg_temp.b77_rows(format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, array_prepend(''Infinity''::real, (%s)[1:383]))', 'journal:d5', 'aaaaaaaaaaaaaaaa', v)), 'error 23514');
    f := f || pg_temp.b77_eq('d a number past 1', pg_temp.b77_rows(format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, array_prepend(2::real, (%s)[1:383]))', 'journal:d6', 'aaaaaaaaaaaaaaaa', v)), 'error 23514');
    -- e
    f := f || pg_temp.b77_eq('e a key with spaces', pg_temp.b77_rows(format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, %s)', 'journal: x y', 'aaaaaaaaaaaaaaaa', v)), 'error 23514');
    f := f || pg_temp.b77_eq('e a key with markup', pg_temp.b77_rows(format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, %s)', 'journal:<b>', 'aaaaaaaaaaaaaaaa', v)), 'error 23514');
    f := f || pg_temp.b77_eq('e a key too long', pg_temp.b77_rows(format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, %s)', 'journal:' || repeat('a', 300), 'aaaaaaaaaaaaaaaa', v)), 'error 23514');
    f := f || pg_temp.b77_eq('e no fingerprint', pg_temp.b77_rows(format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, %s)', 'journal:e4', 'not a hash', v)), 'error 23514');
    -- f
    perform pg_temp.b77_admin();
    alter table public.search_vectors disable trigger search_vectors_ok_077;
    execute format('insert into public.search_vectors (owner, item_key, words_hash, embedding) select %L, ''journal:n'' || g, ''aaaaaaaaaaaaaaaa'', %s from generate_series(1, 5999) g', a, v);
    alter table public.search_vectors enable trigger search_vectors_ok_077;
    perform pg_temp.b77_as(a);
    f := f || pg_temp.b77_eq('f 6,000 at most', pg_temp.b77_rows(format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, %s)', 'journal:over', 'aaaaaaaaaaaaaaaa', v)), 'error 23514');
    f := f || pg_temp.b77_eq('f but one kept can still be made again', pg_temp.b77_rows(format('update public.search_vectors set words_hash = %L where item_key = %L', 'cccccccccccccccc', 'journal:mine')), '1');

    f := f || pg_temp.b77_eq('f an upsert of a kept key at the cap is a change', pg_temp.b77_rows(format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, %s) on conflict (owner, item_key) do update set words_hash = excluded.words_hash', 'journal:mine', 'dddddddddddddddd', v)), '1');

    -- g: a coach with the password alone
    perform pg_temp.b77_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (c, 'search-077b-coach@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (c, 'coach', 'Cory');
    perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    perform set_config('role', 'authenticated', true);
    f := f || pg_temp.b77_eq('g with the code a coach keeps theirs', pg_temp.b77_rows(format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, %s)', 'coach_note:n1', 'aaaaaaaaaaaaaaaa', v)), '1');
    perform pg_temp.b77_as(c);
    f := f || pg_temp.b77_eq('g without it, reads nothing', (select count(*)::text from public.search_vectors), '0');
    f := f || pg_temp.b77_eq('g nor writes', pg_temp.b77_none(pg_temp.b77_rows(format('insert into public.search_vectors (item_key, words_hash, embedding) values (%L, %L, %s)', 'coach_note:n2', 'aaaaaaaaaaaaaaaa', v))), 'nothing');
    f := f || pg_temp.b77_eq('g nor removes', pg_temp.b77_none(pg_temp.b77_rows('delete from public.search_vectors')), 'nothing');

    raise exception 'undo' using errcode = 'P0077';
  exception when sqlstate 'P0077' then
    perform pg_temp.b77_admin();
  end;
  f := f || pg_temp.b77_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'search-077b-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'077 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '077 BREAK-IT CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 077_search_meaning_test.sql
-- Checks supabase/migrations/077_search_meaning.sql. RUN ORDER: after 077 (twice is fine), then
-- 077_search_meaning_breakit_test.sql. Dry run only, on a local stand-in or the test project. Everything it makes is
-- undone at the end.
--
-- WHAT IT CHECKS
--   a  a person keeps the numbers for one of their own things, and reads them back
--   b  a changed thing's numbers are made again (the same key, a new fingerprint)
--   c  they remove their own
--   d  077 is recorded
-- It ends with 077 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.s77_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.s77_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.s77_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- 384 numbers, each small.
create or replace function pg_temp.s77_vec(p_seed real) returns real[] language sql as $f$
  select array_agg(((g % 7) - 3) * 0.01 + p_seed) from generate_series(1, 384) g;
$f$;

do $t$
declare
  f text[] := '{}';
  u uuid := gen_random_uuid();
begin
  begin
    perform pg_temp.s77_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (u, 'search-077-a@example.invalid', 'authenticated', 'authenticated', now());

    perform pg_temp.s77_as(u);
    insert into public.search_vectors (item_key, words_hash, embedding) values ('journal:j1', 'aaaaaaaaaaaaaaaa', pg_temp.s77_vec(0.1));
    f := f || pg_temp.s77_eq('a kept and read back as their own', (select concat_ws(':', count(*), bool_and(owner = u), max(array_length(embedding, 1))) from public.search_vectors), '1:t:384');

    insert into public.search_vectors (item_key, words_hash, embedding) values ('journal:j1', 'bbbbbbbbbbbbbbbb', pg_temp.s77_vec(0.2))
      on conflict (owner, item_key) do update set words_hash = excluded.words_hash, embedding = excluded.embedding;
    f := f || pg_temp.s77_eq('b made again for changed words', (select concat_ws(':', count(*), max(words_hash)) from public.search_vectors), '1:bbbbbbbbbbbbbbbb');

    delete from public.search_vectors where item_key = 'journal:j1';
    f := f || pg_temp.s77_eq('c removed', (select count(*)::text from public.search_vectors), '0');

    raise exception 'undo' using errcode = 'P0077';
  exception when sqlstate 'P0077' then
    perform pg_temp.s77_admin();
  end;
  f := f || pg_temp.s77_eq('d 077 is recorded', (select count(*)::text from public.migration_log where number = 77), '1');
  f := f || pg_temp.s77_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'search-077-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'077 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '077 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 136_lead_quote_test.sql
-- Checks supabase/migrations/136_lead_quote.sql. RUN ORDER: after 136 (twice is fine). Dry run only, on a local
-- stand-in. Everything it makes is undone at the end. Nothing is sent.
--
-- WHAT IT CHECKS (invented people)
--   a  a coach saves their lead's quote_profile_id pointing at their own client record
--   b  another coach's client record is refused (23514)
--   c  the lead stays a lead: won_at and won_profile_id stay empty
--   d  136 is recorded
-- It ends with 136 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.n_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
declare sid uuid := gen_random_uuid();
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  if to_regclass('auth.sessions') is not null and p is not null then
    begin
      execute 'insert into auth.sessions (id, user_id, created_at, updated_at) values ($1, $2, $3, $3)' using sid, p, now();
    exception when others then
      null;
    end;
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal,
    'amr', json_build_array(json_build_object('method', 'password', 'timestamp', floor(extract(epoch from now()))::bigint)),
    'iat', floor(extract(epoch from now()))::bigint, 'session_id', sid)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.n_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.n_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.n_try(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ran';
exception when others then
  return 'error ' || sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid();
  c1 uuid; c2 uuid;
  p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); l1 uuid := gen_random_uuid();
begin
  begin
    perform pg_temp.n_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (u1, 'quote-136-one@example.invalid', 'authenticated', 'authenticated', now()),
      (u2, 'quote-136-two@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name) values (u1, 'coach', 'Nia', 'Nia Invented') returning id into c1;
    insert into public.coaches (user_id, role, display_first_name, full_name) values (u2, 'coach', 'Oli', 'Oli Invented') returning id into c2;
    insert into public.client_profiles (id, coach_id, name, email) values (p1, c1, 'Amara Invented', 'amara-136@example.invalid');
    insert into public.client_profiles (id, coach_id, name, email) values (p2, c2, 'Bram Invented', 'bram-136@example.invalid');
    insert into public.coach_leads (id, coach_id, name, email) values (l1, c1, 'Amara Invented', 'amara-136@example.invalid');

    perform pg_temp.n_as(u1);
    f := f || pg_temp.n_eq('a own record', pg_temp.n_try(format('update public.coach_leads set quote_profile_id = %L where id = %L', p1, l1)), 'ran');
    f := f || pg_temp.n_eq('a saved', (select quote_profile_id::text from public.coach_leads where id = l1), p1::text);
    f := f || pg_temp.n_eq('b another coach''s record', pg_temp.n_try(format('update public.coach_leads set quote_profile_id = %L where id = %L', p2, l1)), 'error 23514');
    f := f || pg_temp.n_eq('c still a lead', (select concat_ws(':', won_at is null, won_profile_id is null) from public.coach_leads where id = l1), 't:t');

    raise exception 'undo' using errcode = 'P0136';
  exception when sqlstate 'P0136' then
    perform pg_temp.n_admin();
  end;
  f := f || pg_temp.n_eq('d 136 is recorded', (select count(*)::text from public.migration_log where number = 136), '1');
  f := f || pg_temp.n_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'quote-136-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'136 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '136 CHECKS PASSED';
end
$t$;

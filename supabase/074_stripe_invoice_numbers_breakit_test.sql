-- =============================================================================
-- 074_stripe_invoice_numbers_breakit_test.sql
-- Tries to break supabase/migrations/074_stripe_invoice_numbers.sql. RUN ORDER: after 074 and its own test. Dry run
-- only, on a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   a  the same Stripe number on two invoices (two Sends at once, a retry that writes again)
--   b  changing or clearing a number once kept
--   c  a portal-made integer number on a new invoice, or set later, by anyone, the server included
--   d  a number in a shape Stripe never gives (lower case, spaces, markup, too long, no figures)
--   e  the client, another client or anyone signed out writing a number
-- It ends with 074 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.k74_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.k74_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.k74_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.k74_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.k74_rows(p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.k74_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- Refused, or no rows: either way nothing.
create or replace function pg_temp.k74_none(p text) returns text language sql as $f$
  select case when p = '0' or p like 'error %' then 'nothing' else p end;
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); sam_u uuid := gen_random_uuid(); c uuid;
  p uuid := gen_random_uuid();
  i1 uuid; i2 uuid;
begin
  begin
    perform pg_temp.k74_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'numbers-074b-coach@example.invalid', 'authenticated', 'authenticated', now()),
      (sam_u, 'numbers-074b-sam@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Cory') returning id into c;
    insert into public.client_profiles (id, coach_id, name, email) values (p, c, 'Sam K074', 'sam.k074@example.invalid');
    perform set_config('clarity.linking', 'on', true);
    update public.client_profiles set user_id = sam_u where id = p;
    perform set_config('clarity.linking', '', true);
    insert into public.invoices (coach_id, profile_id, status, total_minor) values (c, p, 'draft', 1000) returning id into i1;
    insert into public.invoices (coach_id, profile_id, status, total_minor) values (c, p, 'draft', 2000) returning id into i2;

    perform pg_temp.k74_server();
    f := f || pg_temp.k74_eq('a Stripe''s number kept on the first', pg_temp.k74_rows(format('update public.invoices set stripe_number = %L, status = %L where id = %L', 'CLARITY-0103', 'sent', i1)), '1');
    f := f || pg_temp.k74_eq('a the same number on a second (two Sends at once) is refused',
      pg_temp.k74_rows(format('update public.invoices set stripe_number = %L where id = %L', 'CLARITY-0103', i2)), 'error 23505');
    f := f || pg_temp.k74_eq('a a retry writing the same number again changes nothing and is allowed',
      pg_temp.k74_rows(format('update public.invoices set stripe_number = %L where id = %L', 'CLARITY-0103', i1)), '1');
    f := f || pg_temp.k74_eq('b a kept number can''t change', pg_temp.k74_rows(format('update public.invoices set stripe_number = %L where id = %L', 'CLARITY-0104', i1)), 'error 23514');
    f := f || pg_temp.k74_eq('b nor be cleared', pg_temp.k74_rows(format('update public.invoices set stripe_number = null where id = %L', i1)), 'error 23514');
    f := f || pg_temp.k74_eq('c no portal-made number on a new invoice',
      pg_temp.k74_rows(format('insert into public.invoices (coach_id, profile_id, status, total_minor, number) values (%L, %L, %L, 1, 5000)', c, p, 'draft')), 'error 23514');
    f := f || pg_temp.k74_eq('c nor set later', pg_temp.k74_rows(format('update public.invoices set number = 5001 where id = %L', i2)), 'error 23514');
    perform pg_temp.k74_admin();
    f := f || pg_temp.k74_eq('c nor by the database''s owner', pg_temp.k74_rows(format('update public.invoices set number = 5002 where id = %L', i2)), 'error 23514');
    perform pg_temp.k74_server();
    f := f || pg_temp.k74_eq('d lower case', pg_temp.k74_rows(format('update public.invoices set stripe_number = %L where id = %L', 'clarity-0105', i2)), 'error 23514');
    f := f || pg_temp.k74_eq('d markup', pg_temp.k74_rows(format('update public.invoices set stripe_number = %L where id = %L', '<b>CLARITY-0105</b>', i2)), 'error 23514');
    f := f || pg_temp.k74_eq('d a space', pg_temp.k74_rows(format('update public.invoices set stripe_number = %L where id = %L', 'CLARITY 0105', i2)), 'error 23514');
    f := f || pg_temp.k74_eq('d no figures at its end', pg_temp.k74_rows(format('update public.invoices set stripe_number = %L where id = %L', 'CLARITY-DRAFT', i2)), 'error 23514');
    f := f || pg_temp.k74_eq('d too long', pg_temp.k74_rows(format('update public.invoices set stripe_number = %L where id = %L', 'A' || repeat('B', 60) || '-1', i2)), 'error 23514');

    perform pg_temp.k74_as(sam_u);
    f := f || pg_temp.k74_eq('e the client can''t write a number', pg_temp.k74_none(pg_temp.k74_rows(format('update public.invoices set stripe_number = %L where id = %L', 'CLARITY-0999', i2))), 'nothing');
    perform pg_temp.k74_anon();
    f := f || pg_temp.k74_eq('e nor anyone signed out', pg_temp.k74_none(pg_temp.k74_rows(format('update public.invoices set stripe_number = %L where id = %L', 'CLARITY-0999', i2))), 'nothing');
    perform pg_temp.k74_admin();
    f := f || pg_temp.k74_eq('e the second invoice still has no number', (select coalesce(stripe_number, '-') from public.invoices where id = i2), '-');

    raise exception 'undo' using errcode = 'P0074';
  exception when sqlstate 'P0074' then
    perform pg_temp.k74_admin();
  end;
  f := f || pg_temp.k74_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'numbers-074b-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'074 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '074 BREAK-IT CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 074_stripe_invoice_numbers_test.sql
-- Checks supabase/migrations/074_stripe_invoice_numbers.sql. RUN ORDER: after 074 (twice is fine), then
-- 074_stripe_invoice_numbers_breakit_test.sql, then 061's and 064's tests (they know about 074). Dry run only, on a
-- local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  the server keeps Stripe's number on an invoice; the client reads it in my_invoices(), as Stripe wrote it
--   b  an invoice numbered before 074 still reads as its CLARITY- number
--   c  a draft has no number; my_invoices() never shows it
--   d  the portal's own counter gives nothing (both functions refuse)
--   e  074 is recorded
-- It ends with 074 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.n74_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.n74_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.n74_try(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.n74_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); sam_u uuid := gen_random_uuid(); c uuid;
  p uuid := gen_random_uuid();
  i_new uuid; i_draft uuid;
  r jsonb;
begin
  begin
    perform pg_temp.n74_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'numbers-074-coach@example.invalid', 'authenticated', 'authenticated', now()),
      (sam_u, 'numbers-074-sam@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Cory') returning id into c;
    insert into public.client_profiles (id, coach_id, name, email) values (p, c, 'Sam N074', 'sam.n074@example.invalid');
    perform set_config('clarity.linking', 'on', true);
    update public.client_profiles set user_id = sam_u where id = p;
    perform set_config('clarity.linking', '', true);
    -- As the server keeps it: finalised by Stripe, its number from Stripe's answer.
    insert into public.invoices (coach_id, profile_id, status, total_minor, sent_at, hosted_url, stripe_number)
      values (c, p, 'sent', 160000, now(), 'https://invoice.stripe.example/n74', 'CLARITY-0103') returning id into i_new;
    insert into public.invoices (coach_id, profile_id, status, total_minor) values (c, p, 'draft', 50000) returning id into i_draft;

    perform pg_temp.n74_as(sam_u);
    r := public.my_invoices();
    f := f || pg_temp.n74_eq('a the client reads Stripe''s number, as Stripe wrote it', concat_ws(':', jsonb_array_length(r), r -> 0 ->> 'number'), '1:CLARITY-0103');
    f := f || pg_temp.n74_eq('c never the draft', (select count(*)::text from jsonb_array_elements(r) x where x ->> 'id' = i_draft::text), '0');
    perform pg_temp.n74_admin();
    f := f || pg_temp.n74_eq('c a draft has no number', (select concat_ws(':', coalesce(number::text, '-'), coalesce(stripe_number, '-')) from public.invoices where id = i_draft), '-:-');

    -- b: one numbered before 074 (its integer kept), read as its CLARITY- number.
    alter table public.invoices disable trigger invoices_numbers_074;
    update public.invoices set number = 999999 where id = i_draft;
    update public.invoices set status = 'sent', sent_at = now() - interval '1 day' where id = i_draft;
    alter table public.invoices enable trigger invoices_numbers_074;
    perform pg_temp.n74_as(sam_u);
    r := public.my_invoices();
    f := f || pg_temp.n74_eq('b an older invoice keeps its CLARITY- number', (select x ->> 'number' from jsonb_array_elements(r) x where x ->> 'id' = i_draft::text), 'CLARITY-999999');
    f := f || pg_temp.n74_eq('b newest first', r -> 0 ->> 'number', 'CLARITY-0103');

    -- d: the retired counter
    perform pg_temp.n74_admin();
    f := f || pg_temp.n74_eq('d invoice_take_number gives nothing', pg_temp.n74_try(format('select public.invoice_take_number(%L)::text', i_new)), 'error CC409');
    f := f || pg_temp.n74_eq('d next_invoice_number gives nothing', pg_temp.n74_try('select public.next_invoice_number()::text'), 'error CC409');

    raise exception 'undo' using errcode = 'P0074';
  exception when sqlstate 'P0074' then
    perform pg_temp.n74_admin();
  end;
  f := f || pg_temp.n74_eq('e 074 is recorded', (select count(*)::text from public.migration_log where number = 74), '1');
  f := f || pg_temp.n74_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'numbers-074-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'074 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '074 CHECKS PASSED';
end
$t$;

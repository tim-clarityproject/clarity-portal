-- =============================================================================
-- 072_agreement_client_view_dates_breakit_test.sql
-- Tries to break supabase/migrations/072_agreement_client_view_dates.sql. RUN
-- ORDER: 049 to 068, then 072, then 072_agreement_client_view_dates_test.sql,
-- then this. Safe to run again: everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   b1  calling the view directly: signed out, as a client, as a coach and as
--       the server, each refused (42501);
--   b2  another person: Ola reads none of Sam's dates through my_agreements(),
--       and a coach's client reads only their own agreement's pause;
--   b3  someone signed out: my_agreements() refuses;
--   b4  wrong values on the row the view reads: a pause that ends before it
--       starts, and an early end by someone else ('sponsor'), each refused,
--       so the view never hands them on; a coach can't move ends_on (065's
--       guard keeps it);
--   b5  a draft version is never read by its client, dates or not.
--   It ends with the notice 072 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b72_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b72_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.b72_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b72_user(p_label text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at)
  values (u, 'stage-e-break72-' || p_label || '-' || u || '@example.invalid', 'authenticated', 'authenticated', now());
  return u;
end $f$;
create or replace function pg_temp.b72_n(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.b72_rows(p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return 'error ' || sqlstate;
end $f$;
-- Refused or no rows: either way nothing.
create or replace function pg_temp.b72_none(p text) returns text language sql as $f$
  select case when p in ('0', 'error 42501') then 'nothing' else p end;
$f$;
create or replace function pg_temp.b72_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want
              then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))]
              else '{}'::text[] end;
$f$;
do $b$
declare
  f text[] := '{}';
  coach_u uuid; sam_u uuid; ola_u uuid; c uuid;
  p_sam uuid := gen_random_uuid(); p_ola uuid := gen_random_uuid();
  a_sam uuid; a_ola uuid; v_sam uuid; v_ola uuid; v_draft uuid;
  terms jsonb := '{"kind":"sessions","startsOn":"2026-09-01","endsOn":"2027-02-28","sessions":6}';
  clauses jsonb := '[{"key":"coaching","number":1,"title":"The coaching","paragraphs":[{"text":"You have 6 coaching sessions.","why":null}]}]';
begin
  begin
    perform pg_temp.b72_admin();
    coach_u := pg_temp.b72_user('cory'); sam_u := pg_temp.b72_user('sam'); ola_u := pg_temp.b72_user('ola');
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Cory') returning id into c;
    insert into public.client_profiles (id, coach_id, name, email, time_zone) values
      (p_sam, c, 'Sam B072', 'sam.b072@example.invalid', 'Europe/London'),
      (p_ola, c, 'Ola B072', 'ola.b072@example.invalid', 'Europe/London');
    perform set_config('clarity.linking', 'on', true);
    update public.client_profiles set user_id = sam_u where id = p_sam;
    update public.client_profiles set user_id = ola_u where id = p_ola;
    perform set_config('clarity.linking', '', true);
    insert into public.agreements (coach_id, profile_id) values (c, p_sam) returning id into a_sam;
    insert into public.agreements (coach_id, profile_id) values (c, p_ola) returning id into a_ola;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at)
      values (a_sam, c, 1, 'sent', terms, clauses, 180000, now()) returning id into v_sam;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at)
      values (a_ola, c, 1, 'sent', terms, clauses, 180000, now()) returning id into v_ola;
    update public.agreements set paused_from = date '2026-11-02', paused_to = date '2026-11-30', ends_on = date '2027-03-28' where id = a_sam;

    -- b1 the view itself, as everyone
    perform pg_temp.b72_anon();
    f := f || pg_temp.b72_eq('b1 signed out can''t call the view', pg_temp.b72_n(format('select public._agreement_client_view(%L)::text', v_sam)), 'error 42501');
    perform pg_temp.b72_as(sam_u);
    f := f || pg_temp.b72_eq('b1 the client can''t call the view', pg_temp.b72_n(format('select public._agreement_client_view(%L)::text', v_sam)), 'error 42501');
    perform pg_temp.b72_as(coach_u);
    f := f || pg_temp.b72_eq('b1 the coach can''t call the view', pg_temp.b72_n(format('select public._agreement_client_view(%L)::text', v_sam)), 'error 42501');
    perform pg_temp.b72_admin();
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    perform set_config('role', 'service_role', true);
    f := f || pg_temp.b72_eq('b1 the server can''t call the view', pg_temp.b72_n(format('select public._agreement_client_view(%L)::text', v_sam)), 'error 42501');

    -- b2 another person
    perform pg_temp.b72_as(ola_u);
    f := f || pg_temp.b72_eq('b2 Ola reads none of Sam''s',
      pg_temp.b72_n(format($q$select count(*)::text from jsonb_array_elements(public.my_agreements()) x where x ->> 'agreement_id' = %L$q$, a_sam)), '0');
    f := f || pg_temp.b72_eq('b2 Ola''s own agreement has no pause',
      pg_temp.b72_n($q$select coalesce(string_agg(coalesce(x ->> 'paused_from', '-'), ','), 'none') from jsonb_array_elements(public.my_agreements()) x$q$), '-');
    perform pg_temp.b72_as(sam_u);
    f := f || pg_temp.b72_eq('b2 Sam reads her own pause',
      pg_temp.b72_n($q$select string_agg(x ->> 'paused_from', ',') from jsonb_array_elements(public.my_agreements()) x$q$), '2026-11-02');

    -- b3 signed out
    perform pg_temp.b72_anon();
    f := f || pg_temp.b72_eq('b3 signed out: my_agreements refuses', pg_temp.b72_n('select public.my_agreements()::text'), 'error 42501');

    -- b4 wrong values on the row
    perform pg_temp.b72_admin();
    f := f || pg_temp.b72_eq('b4 a pause ending before it starts is refused',
      left(pg_temp.b72_rows(format('update public.agreements set paused_from = date ''2026-12-01'', paused_to = date ''2026-11-01'' where id = %L', a_ola)), 5), 'error');
    f := f || pg_temp.b72_eq('b4 an early end by a sponsor is refused',
      left(pg_temp.b72_rows(format('update public.agreements set ending_on = date ''2026-12-31'', ending_by = ''sponsor'' where id = %L', a_ola)), 5), 'error');
    perform pg_temp.b72_as(coach_u);
    perform pg_temp.b72_rows(format('update public.agreements set ends_on = date ''2030-01-01'' where id = %L', a_sam));
    perform pg_temp.b72_as(sam_u);
    f := f || pg_temp.b72_eq('b4 a coach can''t move the end the client reads',
      pg_temp.b72_n($q$select string_agg(x ->> 'ends_on', ',') from jsonb_array_elements(public.my_agreements()) x$q$), '2027-03-28');

    -- b5 a draft
    perform pg_temp.b72_admin();
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor)
      values (a_sam, c, 2, 'draft', terms, clauses, 180000) returning id into v_draft;
    perform pg_temp.b72_as(sam_u);
    f := f || pg_temp.b72_eq('b5 a draft is never read by its client',
      pg_temp.b72_n(format($q$select count(*)::text from jsonb_array_elements(public.my_agreements()) x where x ->> 'id' = %L$q$, v_draft)), '0');

    perform pg_temp.b72_admin();
    raise exception 'undo' using errcode = 'P0072';
  exception when sqlstate 'P0072' then
    perform pg_temp.b72_admin();
  end;
  f := f || pg_temp.b72_eq('z everything the checks made is undone',
    (select count(*)::text from auth.users where email like 'stage-e-break72-%@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'072 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '072 BREAK-IT CHECKS PASSED';
end
$b$;

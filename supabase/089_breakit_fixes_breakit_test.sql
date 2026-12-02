-- =============================================================================
-- 089_breakit_fixes_breakit_test.sql
-- Tries to break supabase/migrations/089_breakit_fixes.sql. RUN ORDER: after 089 and its test. Dry run only, on a local
-- stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   a  with the foreign key gone, a coach still can't change who signed, nor write a signer into a new version
--   b  a client can't keep Executive by an agreement that was cancelled or ran out, however many there are
--   c  a newer waiting ZIP replaces only that person's own (and, for a coach's Export, only that client's)
-- It ends with 089 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.k89_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.k89_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.k89_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.k89_try(p_sql text) returns text language plpgsql as $f$
declare n integer;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return case when n = 0 and p_sql ~* '^\s*(update|delete)' then 'nothing' else 'ran' end;
exception when others then
  return 'refused';
end $f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); c uuid; client_u uuid := gen_random_uuid(); stranger_u uuid := gen_random_uuid();
  p uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); a uuid; a2 uuid; v uuid;
  terms constant jsonb := '{"kind":"sessions","coaching":"6-month coaching","sessions":12,"minutes":60,"noticeHours":24,"startsOn":"2027-01-04","endsOn":"2027-06-18","settle":"full","offerUpfront":false}';
  clauses constant jsonb := '[{"key":"coaching","number":1,"title":"The coaching","paragraphs":[{"text":"You have 12 coaching sessions.","why":null}]}]';
  zip bytea := '\x504b0304'::bytea || convert_to(repeat('x', 40), 'UTF8') || '\x504b0506'::bytea || '\x000000000000000000000000000000000000'::bytea;
begin
  begin
    perform pg_temp.k89_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'coach.k089@example.invalid', 'authenticated', 'authenticated', now()),
      (client_u, 'client.k089@example.invalid', 'authenticated', 'authenticated', now()),
      (stranger_u, 'stranger.k089@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Kay') returning id into c;
    insert into public.coach_authenticators (user_id, factor_id) values (coach_u, gen_random_uuid()) on conflict do nothing;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (id, coach_id, name, email, user_id) values (p, c, 'Client K089', 'client.k089@example.invalid', client_u);
    insert into public.client_profiles (id, coach_id, name, email) values (p2, c, 'Second K089', 'second.k089@example.invalid');
    perform set_config('clarity.linking', '', true);
    insert into public.coach_clients (coach_id, client_id) values (c, client_u);
    insert into public.agreements (coach_id, profile_id, status, current_version) values (c, p, 'cancelled', 1) returning id into a;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at,
                                           client_signed_at, signed_name, signed_email, signed_user_id, fingerprint)
      values (a, c, 1, 'signed', terms, clauses, 960000, now() - interval '30 days', now() - interval '30 days', now() - interval '29 days',
              'Client K089', 'client.k089@example.invalid', client_u, repeat('d', 64)) returning id into v;
    insert into public.agreements (coach_id, profile_id, status, current_version) values (c, p, 'expired', 1) returning id into a2;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at)
      values (a2, c, 1, 'sent', terms, clauses, 960000, now() - interval '60 days', now() - interval '60 days');

    -- a
    perform pg_temp.k89_as(coach_u);
    f := f || pg_temp.k89_eq('a the coach can''t change who signed', pg_temp.k89_try(format('update public.agreement_versions set signed_user_id = %L where id = %L', stranger_u, v)), 'refused');
    f := f || pg_temp.k89_eq('a nor write a signer into a new version',
      pg_temp.k89_try(format('insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, signed_user_id) values (%L, %L, 2, ''draft'', %L, %L, 1, %L)', a, c, terms, clauses, stranger_u)), 'refused');
    perform pg_temp.k89_admin();
    f := f || pg_temp.k89_eq('a the signer is unchanged', (select (signed_user_id = client_u)::text from public.agreement_versions where id = v), 'true');

    -- b
    perform pg_temp.k89_as(client_u);
    f := f || pg_temp.k89_eq('b cancelled and expired give no level', public.my_portal_level() ->> 'level', 'free');

    -- c
    perform pg_temp.k89_as(stranger_u);
    perform public.data_export_keep(zip, 'stranger.zip', null);
    perform pg_temp.k89_as(client_u);
    perform public.data_export_keep(zip, 'mine.zip', null);
    perform pg_temp.k89_as(coach_u);
    perform public.data_export_keep(zip, 'client-one.zip', p);
    perform public.data_export_keep(zip, 'client-two.zip', p2);
    perform public.data_export_keep(zip, 'client-one-again.zip', p);
    perform pg_temp.k89_admin();
    f := f || pg_temp.k89_eq('c a person''s new ZIP never touches another person''s', (select string_agg(file_name, ',' order by file_name) from public.data_exports where owner in (stranger_u, client_u) and taken_at is null), 'mine.zip,stranger.zip');
    f := f || pg_temp.k89_eq('c a coach''s Export replaces only that client''s', (select string_agg(file_name, ',' order by file_name) from public.data_exports where owner = coach_u and taken_at is null), 'client-one-again.zip,client-two.zip');

    raise exception 'undo' using errcode = 'P0089';
  exception when sqlstate 'P0089' then
    perform pg_temp.k89_admin();
  end;
  f := f || pg_temp.k89_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.k089@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'089 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '089 BREAK-IT CHECKS PASSED';
end
$t$;

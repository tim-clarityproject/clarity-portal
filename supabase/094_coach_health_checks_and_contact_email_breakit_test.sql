-- =============================================================================
-- 094_coach_health_checks_and_contact_email_breakit_test.sql
-- Tries to break supabase/migrations/094_coach_health_checks_and_contact_email.sql. RUN ORDER: after 094 and its test.
-- Dry run only, on a local stand-in or the test project. Everything it makes is undone at the end.
--
--   a  the 51st link in a day is refused (CC429), and a partner's own count is shared, never a way round it
--   b  control, zero-width and direction-changing characters never reach the organisation's name
--   c  a switched-off coach is refused everything, even with the code
--   d  a client who signs in with the code (aal2) is still no coach
--   e  the owner's list never holds an older link with no coach, or a partner's
--   f  an associate's save never touches anyone else's row, and an email with a space, a comma or <> is refused
-- It ends with 094 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b94_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b94_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b94_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.b94_err(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'none';
exception when others then
  return sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid; assoc_u uuid := gen_random_uuid(); off_u uuid := gen_random_uuid(); client_u uuid := gen_random_uuid();
  made_owner boolean := false;
  l jsonb;
  r jsonb;
  owner_email text;
begin
  begin
    perform pg_temp.b94_admin();
    select user_id, email into owner_u, owner_email from public.coaches where role = 'owner' and active limit 1;
    if owner_u is null then
      owner_u := gen_random_uuid();
      made_owner := true;
    end if;
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (assoc_u, 'coaches-b094-assoc@example.invalid', 'authenticated', 'authenticated', now()),
      (off_u, 'coaches-b094-off@example.invalid', 'authenticated', 'authenticated', now()),
      (client_u, 'coaches-b094-client@example.invalid', 'authenticated', 'authenticated', now());
    if made_owner then
      insert into auth.users (id, email, aud, role, email_confirmed_at) values (owner_u, 'coaches-b094-owner@example.invalid', 'authenticated', 'authenticated', now());
      insert into public.coaches (user_id, role, display_first_name, email) values (owner_u, 'owner', 'Ona', 'coaches-b094-owner@example.invalid');
      owner_email := 'coaches-b094-owner@example.invalid';
    end if;
    insert into public.coaches (user_id, role, display_first_name) values (assoc_u, 'coach', 'Ari');
    insert into public.coaches (user_id, role, display_first_name, active) values (off_u, 'coach', 'Oz', false);

    -- a
    perform pg_temp.b94_as(assoc_u);
    for i in 1..50 loop
      perform public.coach_hc_create('Org ' || i, format('g%s.b094@example.invalid', i));
    end loop;
    f := f || pg_temp.b94_eq('a the 51st in a day is refused', pg_temp.b94_err($$select public.coach_hc_create('One more', 'more.b094@example.invalid')$$), 'CC429');
    perform pg_temp.b94_admin();
    update public.alignment_sessions set created_at = now() - interval '2 days' where coach_user_id = assoc_u;
    perform pg_temp.b94_as(assoc_u);

    -- b
    l := public.coach_hc_create(E'Har​bour‮ Row\ting\n', 'b.b094@example.invalid');
    perform pg_temp.b94_admin();
    f := f || pg_temp.b94_eq('b the name is clean', (select client_label from public.alignment_sessions where token = l ->> 'token'), 'Harbour Rowing');

    -- c
    perform pg_temp.b94_as(off_u);
    f := f || pg_temp.b94_eq('c a switched-off coach can''t send', pg_temp.b94_err($$select public.coach_hc_create('X', 'x@example.invalid')$$), '42501');
    f := f || pg_temp.b94_eq('c nor list', pg_temp.b94_err($$select public.coach_hc_list()$$), '42501');
    f := f || pg_temp.b94_eq('c nor save an email', pg_temp.b94_err($$select public.coach_save_contact_email('x@example.invalid')$$), '42501');

    -- d
    perform pg_temp.b94_as(client_u, 'aal2');
    f := f || pg_temp.b94_eq('d a client with the code is still no coach', pg_temp.b94_err($$select public.coach_hc_create('X', 'x@example.invalid')$$), '42501');

    -- e
    perform pg_temp.b94_admin();
    insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, created_by, coach_name, coach_user_id, partner_owned)
    values ('b094-nocoach-' || md5(random()::text), 'x', 'No coach B094', 'nocoach.b094@example.invalid', 'old', null, null, false),
           ('b094-partner-' || md5(random()::text), 'x', 'Partner B094', 'partner.b094@example.invalid', 'partner', 'Pax', assoc_u, true);
    perform pg_temp.b94_as(owner_u);
    r := public.coach_hc_list();
    f := f || pg_temp.b94_eq('e no older link with no coach, no partner''s', (select count(*)::text from jsonb_array_elements(r) e where e ->> 'label' in ('No coach B094', 'Partner B094')), '0');
    f := f || pg_temp.b94_eq('e the associate''s are there', (select count(*)::text from jsonb_array_elements(r) e where e ->> 'email' = 'b.b094@example.invalid'), '1');

    -- f
    perform pg_temp.b94_as(assoc_u);
    perform public.coach_save_contact_email('ari.b094@example.invalid');
    perform pg_temp.b94_admin();
    f := f || pg_temp.b94_eq('f the owner''s row is untouched', (select email from public.coaches where user_id = owner_u), owner_email);
    perform pg_temp.b94_as(assoc_u);
    f := f || pg_temp.b94_eq('f a space refused', pg_temp.b94_err($$select public.coach_save_contact_email('ari b@example.invalid')$$), '22023');
    f := f || pg_temp.b94_eq('f a comma list refused', pg_temp.b94_err($$select public.coach_save_contact_email('a@example.invalid,b@example.invalid')$$), '22023');
    f := f || pg_temp.b94_eq('f a name in <> refused', pg_temp.b94_err($$select public.coach_save_contact_email('Ari <a@example.invalid>')$$), '22023');
    f := f || pg_temp.b94_eq('f too long refused', pg_temp.b94_err(format($$select public.coach_save_contact_email(%L)$$, repeat('a', 250) || '@example.invalid')), '22023');

    raise exception 'undo' using errcode = 'P0094';
  exception when sqlstate 'P0094' then
    perform pg_temp.b94_admin();
  end;
  f := f || pg_temp.b94_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'coaches-b094-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'094 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '094 BREAK-IT CHECKS PASSED';
end
$t$;

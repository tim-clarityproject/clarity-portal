-- =============================================================================
-- 135_workshop_paste_confirm_test.sql
-- Checks supabase/migrations/135_workshop_paste_confirm.sql. RUN ORDER: after 135 (twice is fine). Dry run only, on a
-- local stand-in. Everything it makes is undone at the end. Nothing is sent.
--
-- WHAT IT CHECKS (invented people)
--   a  a pasted person with confirm left true gets 106's 'registered' notice (waiting 15 seconds for the Undo)
--   b  a pasted person with confirm false gets no notice; one pasted onto the waiting list with confirm false gets none
--   c  that waiting person given the place ("Give it to …") gets a 'registered' notice all the same
--   d  a registration on the public page still gets its notice at once (confirm's default)
--   e  workshop_paste_confirm_ready() answers true signed in and is refused to anon; 135 is recorded
-- It ends with 135 CHECKS PASSED, or stops with FAILED.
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
create or replace function pg_temp.n_anon() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.n_server() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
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
  coach_u uuid := gen_random_uuid();
  coach_c uuid;
  w uuid := gen_random_uuid(); pk uuid := gen_random_uuid();
  t0 timestamptz := date_trunc('hour', now()) + interval '10 days';
  told uuid := gen_random_uuid(); quiet uuid := gen_random_uuid(); quiet_wait uuid := gen_random_uuid();
  got text;
begin
  begin
    perform pg_temp.n_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'paste-135-coach@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name) values (coach_u, 'coach', 'Nia', 'Nia Invented') returning id into coach_c;
    insert into public.workshops (id, coach_id, title, starts_at, ends_at, time_zone, place, capacity, page_key, registration_open)
    values (w, coach_c, 'Leading under pressure', t0, t0 + interval '3 hours', 'Europe/London', 'Leeds', 5, pk, true);

    perform pg_temp.n_as(coach_u);
    -- a
    insert into public.workshop_attendees (id, workshop_id, name, email, status, source) values (told, w, 'Pat Invented', 'pat-135@example.invalid', 'registered', 'pasted');
    f := f || pg_temp.n_eq('a ticked: registered, waits for the Undo', (select concat_ws(':', string_agg(what, ','), bool_and(due_at > now() + interval '10 seconds')) from public.coach_invite_notices where attendee_id = told), 'registered:t');
    -- b
    insert into public.workshop_attendees (id, workshop_id, name, email, status, source, confirm) values (quiet, w, 'Quin Invented', 'quin-135@example.invalid', 'registered', 'pasted', false);
    insert into public.workshop_attendees (id, workshop_id, name, email, status, source, confirm) values (quiet_wait, w, 'Wren Invented', 'wren-135@example.invalid', 'waiting', 'pasted', false);
    f := f || pg_temp.n_eq('b unticked: no notice', (select count(*)::text from public.coach_invite_notices where attendee_id in (quiet, quiet_wait)), '0');
    -- c
    update public.workshop_attendees set status = 'registered' where id = quiet_wait;
    f := f || pg_temp.n_eq('c given the place: told', (select string_agg(what, ',') from public.coach_invite_notices where attendee_id = quiet_wait), 'registered');
    -- d
    perform pg_temp.n_anon();
    got := public.workshop_register(pk, 'Dana Reyes', 'dana-135@example.invalid', '{}'::jsonb, 'America/New_York');
    perform pg_temp.n_admin();
    f := f || pg_temp.n_eq('d the page: told at once', (select concat_ws(':', string_agg(n.what, ','), bool_and(n.due_at <= now())) from public.coach_invite_notices n join public.workshop_attendees a on a.id = n.attendee_id where a.email = 'dana-135@example.invalid'), 'registered:t');
    -- e
    perform pg_temp.n_as(coach_u);
    f := f || pg_temp.n_eq('e ready', public.workshop_paste_confirm_ready()::text, 'true');
    perform pg_temp.n_anon();
    f := f || pg_temp.n_eq('e refused to anon', pg_temp.n_try('select public.workshop_paste_confirm_ready()'), 'error 42501');

    raise exception 'undo' using errcode = 'P0135';
  exception when sqlstate 'P0135' then
    perform pg_temp.n_admin();
  end;
  f := f || pg_temp.n_eq('e 135 is recorded', (select count(*)::text from public.migration_log where number = 135), '1');
  f := f || pg_temp.n_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'paste-135-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'135 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '135 CHECKS PASSED';
end
$t$;

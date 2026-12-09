-- =============================================================================
-- 173_workshop_place_cancel_test.sql
-- Checks supabase/migrations/173_workshop_place_cancel.sql. RUN ORDER: after 173 (twice is fine). Dry run only, on a
-- local stand-in. Everything it makes is undone at the end. Nothing is sent.
--
-- WHAT IT CHECKS (invented people)
--   a  the coach cancels a place with the tick on: one 'place_cancelled' notice for that person, waiting 15 seconds for
--      the Undo; nobody else is told
--   b  with the tick off: no notice
--   c  an Undo (the row put back as it was) while the notice waits: the notice goes and nothing else is queued, so the
--      person hears nothing; an Undo of an unticked cancel queues no confirmation either
--   d  a person cancelling their own place (status only) queues nothing; a place given again after that is told as
--      before (106 and 135 unchanged)
--   e  a cancelled workshop's people are never told of a place cancel; workshop_place_cancel_ready() answers true signed
--      in and is refused to anon; 173 is recorded
-- It ends with 173 CHECKS PASSED, or stops with FAILED.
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
  w2 uuid := gen_random_uuid(); pk2 uuid := gen_random_uuid();
  t0 timestamptz := date_trunc('hour', now()) + interval '10 days';
  kwame uuid := gen_random_uuid(); lena uuid := gen_random_uuid(); ola uuid := gen_random_uuid(); sam uuid := gen_random_uuid(); ida uuid := gen_random_uuid();
  r record;
begin
  begin
    perform pg_temp.n_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'place-173-coach@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name) values (coach_u, 'coach', 'Nia', 'Nia Invented') returning id into coach_c;
    insert into public.workshops (id, coach_id, title, starts_at, ends_at, time_zone, place, capacity, page_key, registration_open) values
      (w, coach_c, 'Leading under pressure', t0, t0 + interval '3 hours', 'Europe/London', 'Leeds', 5, pk, true),
      (w2, coach_c, 'Leading in the season', t0, t0 + interval '3 hours', 'Europe/London', 'Leeds', 5, pk2, true);
    insert into public.workshop_attendees (id, workshop_id, name, email, status, source, confirm) values
      (kwame, w, 'Kwame Invented', 'kwame-173@example.invalid', 'registered', 'pasted', false),
      (lena, w, 'Lena Invented', 'lena-173@example.invalid', 'registered', 'pasted', false),
      (ola, w, 'Ola Invented', 'ola-173@example.invalid', 'waiting', 'pasted', false),
      (sam, w, 'Sam Invented', 'sam-173@example.invalid', 'registered', 'pasted', false),
      (ida, w2, 'Ida Invented', 'ida-173@example.invalid', 'registered', 'pasted', false);

    perform pg_temp.n_as(coach_u);
    -- a
    update public.workshop_attendees set status = 'cancelled', coach_cancelled_at = now(), tell_cancelled = true where id = kwame;
    f := f || pg_temp.n_eq('a ticked: one place_cancelled notice, after the Undo', (select concat_ws(':', string_agg(what, ','), bool_and(due_at > now() + interval '10 seconds')) from public.coach_invite_notices where attendee_id = kwame), 'place_cancelled:t');
    f := f || pg_temp.n_eq('a nobody else told', (select count(*)::text from public.coach_invite_notices where workshop_id = w and attendee_id <> kwame), '0');
    -- b
    update public.workshop_attendees set status = 'cancelled', coach_cancelled_at = now(), tell_cancelled = false where id = lena;
    f := f || pg_temp.n_eq('b unticked: no notice', (select count(*)::text from public.coach_invite_notices where attendee_id = lena), '0');
    -- c: the Undo puts each row back as it was (coach_cancelled_at null again)
    update public.workshop_attendees set status = 'registered', coach_cancelled_at = null, tell_cancelled = false where id = kwame;
    f := f || pg_temp.n_eq('c Undo: the waiting notice goes, nothing queued', (select count(*)::text from public.coach_invite_notices where attendee_id = kwame), '0');
    update public.workshop_attendees set status = 'registered', coach_cancelled_at = null where id = lena;
    f := f || pg_temp.n_eq('c Undo of an unticked cancel: no confirmation', (select count(*)::text from public.coach_invite_notices where attendee_id = lena), '0');
    -- a waiting person's place cancelled with the tick: told too
    update public.workshop_attendees set status = 'cancelled', coach_cancelled_at = now(), tell_cancelled = true where id = ola;
    f := f || pg_temp.n_eq('a the waiting list too', (select string_agg(what, ',') from public.coach_invite_notices where attendee_id = ola), 'place_cancelled');
    -- d
    update public.workshop_attendees set status = 'cancelled' where id = sam;
    f := f || pg_temp.n_eq('d their own cancel: nothing', (select count(*)::text from public.coach_invite_notices where attendee_id = sam), '0');
    update public.workshop_attendees set status = 'registered' where id = sam;
    f := f || pg_temp.n_eq('d given a place again: told as before', (select string_agg(what, ',') from public.coach_invite_notices where attendee_id = sam), 'registered');
    -- e
    perform pg_temp.n_admin();
    update public.workshops set cancelled_at = now() where id = w2;
    perform pg_temp.n_as(coach_u);
    update public.workshop_attendees set status = 'cancelled', coach_cancelled_at = now(), tell_cancelled = true where id = ida;
    f := f || pg_temp.n_eq('e a cancelled workshop: no place notice', (select count(*)::text from public.coach_invite_notices where attendee_id = ida), '0');
    f := f || pg_temp.n_eq('e ready', public.workshop_place_cancel_ready()::text, 'true');
    perform pg_temp.n_anon();
    f := f || pg_temp.n_eq('e refused to anon', pg_temp.n_try('select public.workshop_place_cancel_ready()'), 'error 42501');

    raise exception 'undo' using errcode = 'P0173';
  exception when sqlstate 'P0173' then
    perform pg_temp.n_admin();
  end;
  f := f || pg_temp.n_eq('e 173 is recorded', (select count(*)::text from public.migration_log where number = 173), '1');
  f := f || pg_temp.n_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'place-173-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'173 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '173 CHECKS PASSED';
end
$t$;

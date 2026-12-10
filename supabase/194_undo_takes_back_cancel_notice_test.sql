-- =============================================================================
-- 194_undo_takes_back_cancel_notice_test.sql
-- Checks supabase/migrations/194_undo_takes_back_cancel_notice.sql. RUN ORDER: after 194 (twice is fine). Dry run only,
-- on a local stand-in or the test project. Everything it makes is undone at the end. Nothing is sent. Invented people.
--
-- WHAT IT CHECKS (cycle 33, B443; Joaquín Ferrer-Ruiz, a coach in Chicago, c04, cancels Jordan Lee's session and
-- presses Undo)
--   a  the coach cancels the call (a 'cancelled' notice waits) and Undo puts it back (a 'booked' notice waits): the
--      function takes both back, answers 2, and nothing of that call waits to be told
--   b  a notice queued before the cancel (the call booked a moment before) stays; only the cancel and after go
--   c  not before the call is back: with the call still gone it answers 0 and the cancellation still waits
--   d  a cancellation the server has already claimed is never taken back (0)
--   e  another coach can't take back this coach's notices (0, and they still wait); signed out it can't be asked
--   f  194 is recorded
-- It ends with 194 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.w194_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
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
create or replace function pg_temp.w194_server() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.w194_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.w194_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.w194_try(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ran';
exception when others then
  return 'error ' || sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid();
  coach_c uuid; other_c uuid;
  p_j uuid := gen_random_uuid();
  it uuid := gen_random_uuid();
  t0 timestamptz := date_trunc('hour', now()) + interval '4 days';
  got text;
begin
  begin
    perform pg_temp.w194_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'undo-194-coach@example.invalid', 'authenticated', 'authenticated', now()),
      (other_u, 'undo-194-other@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name) values (coach_u, 'coach', 'Joaquín', 'Joaquín Ferrer-Ruiz') returning id into coach_c;
    insert into public.coaches (user_id, role, display_first_name, full_name) values (other_u, 'coach', 'Rowan', 'Rowan Invented') returning id into other_c;
    insert into public.client_profiles (id, coach_id, name, email, time_zone) values (p_j, coach_c, 'Jordan Lee', 'jordan-194@example.invalid', 'America/Chicago');

    -- a: booked long ago (told), then cancelled, then put back by Undo
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone, place_kind, profile_id, meeting_link)
    values (it, coach_c, 'client_call', 'Jordan Lee', t0, t0 + interval '60 minutes', 'America/Chicago', 'zoom', p_j, 'https://zoom.us/j/1940000001');
    update public.coach_session_notices set done_at = now(), created_at = now() - interval '3 minutes' where item_id = it;
    delete from public.coach_cal_items where id = it;
    update public.coach_session_notices set created_at = now() - interval '2 minutes' where item_id = it and what = 'cancelled';
    f := f || pg_temp.w194_eq('a the cancellation waits', (select count(*)::text from public.coach_session_notices where item_id = it and what = 'cancelled' and done_at is null), '1');
    -- c: still gone, nothing taken back
    perform pg_temp.w194_as(coach_u);
    f := f || pg_temp.w194_eq('c not before the call is back', public.coach_withdraw_call_notices(it)::text, '0');
    perform pg_temp.w194_admin();
    f := f || pg_temp.w194_eq('c ... the cancellation still waits', (select count(*)::text from public.coach_session_notices where item_id = it and done_at is null), '1');
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone, place_kind, profile_id, meeting_link)
    values (it, coach_c, 'client_call', 'Jordan Lee', t0, t0 + interval '60 minutes', 'America/Chicago', 'zoom', p_j, 'https://zoom.us/j/1940000001');
    update public.coach_session_notices set created_at = now() - interval '1 minute' where item_id = it and what = 'booked' and done_at is null;
    f := f || pg_temp.w194_eq('a Undo queued its booked notice', (select count(*)::text from public.coach_session_notices where item_id = it and done_at is null), '2');
    -- e: another coach, then signed out
    perform pg_temp.w194_as(other_u);
    f := f || pg_temp.w194_eq('e another coach takes back nothing', public.coach_withdraw_call_notices(it)::text, '0');
    perform pg_temp.w194_admin();
    perform set_config('role', 'anon', true);
    f := f || pg_temp.w194_eq('e signed out it can''t be asked', pg_temp.w194_try(format('select public.coach_withdraw_call_notices(%L)', it)), 'error 42501');
    perform pg_temp.w194_admin();
    f := f || pg_temp.w194_eq('e ... both still wait', (select count(*)::text from public.coach_session_notices where item_id = it and done_at is null), '2');
    -- d: the server has claimed the cancellation already
    update public.coach_session_notices set claimed_at = now() where item_id = it and what = 'cancelled' and done_at is null;
    perform pg_temp.w194_as(coach_u);
    f := f || pg_temp.w194_eq('d a claimed cancellation is never taken back', public.coach_withdraw_call_notices(it)::text, '0');
    perform pg_temp.w194_admin();
    update public.coach_session_notices set claimed_at = null where item_id = it;
    -- b: a booking queued before the cancel stays
    insert into public.coach_session_notices (coach_id, item_id, what, tell, created_at, due_at) values (coach_c, it, 'moved', true, now() - interval '150 seconds', now());
    -- a: the coach's Undo takes back the cancel and its own booked notice
    perform pg_temp.w194_as(coach_u);
    f := f || pg_temp.w194_eq('a the cancel and the Undo''s booked are taken back', public.coach_withdraw_call_notices(it)::text, '2');
    perform pg_temp.w194_admin();
    f := f || pg_temp.w194_eq('b the change queued before the cancel stays', (select string_agg(what, ',') from public.coach_session_notices where item_id = it and done_at is null), 'moved');
    f := f || pg_temp.w194_eq('a the call is back with its Zoom link', (select meeting_link from public.coach_cal_items where id = it), 'https://zoom.us/j/1940000001');
    perform pg_temp.w194_as(coach_u);
    f := f || pg_temp.w194_eq('a a second Undo finds nothing', public.coach_withdraw_call_notices(it)::text, '0');

    raise exception 'undo' using errcode = 'P0194';
  exception when sqlstate 'P0194' then
    perform pg_temp.w194_admin();
  end;
  f := f || pg_temp.w194_eq('f 194 is recorded', (select count(*)::text from public.migration_log where number = 194), '1');
  f := f || pg_temp.w194_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'undo-194-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'194 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '194 CHECKS PASSED';
end
$t$;

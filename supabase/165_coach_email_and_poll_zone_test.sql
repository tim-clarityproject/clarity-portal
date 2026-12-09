-- =============================================================================
-- 165_coach_email_and_poll_zone_test.sql
-- Checks supabase/migrations/165_coach_email_and_poll_zone.sql. RUN ORDER: after 165 (twice is fine). Dry run only, on a
-- local stand-in (seed parts 5 and 6), never on anything hosted.
--
-- WHAT IT CHECKS (invented people only)
--   a  a client with a coach is told the coach's "Email clients see" first
--   b  with no address set, the coach's sign-in email (B257: never a dead end)
--   c  a stranger with no coach is told nothing
--   d  a past client is told nothing
--   e  granted to signed-in people only, and 165 records itself
--   f  poll_zone saves a visitor's real zone on their own row, so poll_page answers it as person_zone; a made-up zone or
--      an unknown key changes nothing; anyone with the key may ask
-- It ends with 165 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  p record;
  v_was text;
  v_login text;
  v text;
begin
  select cp.id, cp.user_id, cp.coach_id, cp.status into p
    from public.client_profiles cp join public.coaches c on c.id = cp.coach_id and c.active and c.user_id is not null
   where cp.user_id is not null and cp.merged_into is null and cp.status <> 'past' order by cp.created_at limit 1;
  if p.id is null then raise exception '165 FAILED: no client with an account to check with.'; end if;
  select c.email, u.email::text into v_was, v_login from public.coaches c join auth.users u on u.id = c.user_id where c.id = p.coach_id;

  -- a
  update public.coaches set email = 'rowan.ashby-kerr@example.com' where id = p.coach_id;
  perform set_config('request.jwt.claims', json_build_object('sub', p.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v := public.my_coach_email();
  if v is distinct from 'rowan.ashby-kerr@example.com' then f := f || format('a the client is told Email clients see first, got %s', v); end if;

  -- b
  perform set_config('request.jwt.claims', '', true);
  update public.coaches set email = '  ' where id = p.coach_id;
  perform set_config('request.jwt.claims', json_build_object('sub', p.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v := public.my_coach_email();
  if v is distinct from v_login then f := f || format('b with no address set, the coach''s sign-in email (%s), got %s', v_login, v); end if;

  -- c
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  if public.my_coach_email() is not null then f := f || 'c a stranger is told nothing'::text; end if;

  -- d
  perform set_config('request.jwt.claims', '', true);
  update public.client_profiles set status = 'past' where id = p.id;
  perform set_config('request.jwt.claims', json_build_object('sub', p.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  if public.my_coach_email() is not null then f := f || 'd a past client is told nothing'::text; end if;
  perform set_config('request.jwt.claims', '', true);
  update public.client_profiles set status = p.status where id = p.id;

  -- e
  if not has_function_privilege('authenticated', 'public.my_coach_email()', 'execute') then f := f || 'e my_coach_email is granted to signed-in people'::text; end if;
  if has_function_privilege('anon', 'public.my_coach_email()', 'execute') then f := f || 'e my_coach_email is not for the signed-out'::text; end if;
  if not exists (select 1 from public.migration_log where number = 165) then f := f || 'e 165 records itself'::text; end if;

  update public.coaches set email = v_was where id = p.coach_id;

  -- f
  insert into public.coach_polls (id, coach_id, title, time_zone, status) values ('16500000-0000-4000-8000-000000000001', p.coach_id, 'Three-way with Ottilie Fenn', 'Europe/London', 'open');
  insert into public.coach_poll_people (poll_id, coach_id, name, time_zone, vote_key) values ('16500000-0000-4000-8000-000000000001', p.coach_id, 'Ottilie Fenn', null, '16500000-0000-4000-8000-000000000002');
  if public.poll_zone('16500000-0000-4000-8000-000000000002', 'America/Chicago') is distinct from 'saved' then f := f || 'f a real zone is saved'::text; end if;
  if (public.poll_page('16500000-0000-4000-8000-000000000002')->>'person_zone') is distinct from 'America/Chicago' then f := f || 'f poll_page answers the saved zone as person_zone'::text; end if;
  if public.poll_zone('16500000-0000-4000-8000-000000000002', 'Mars/Olympus') is distinct from 'bad_zone' then f := f || 'f a made-up zone is refused'::text; end if;
  if (select time_zone from public.coach_poll_people where vote_key = '16500000-0000-4000-8000-000000000002') is distinct from 'America/Chicago' then f := f || 'f a refused zone changes nothing'::text; end if;
  if public.poll_zone(gen_random_uuid(), 'Asia/Tokyo') is distinct from 'not_found' then f := f || 'f an unknown key is not_found'::text; end if;
  if not has_function_privilege('anon', 'public.poll_zone(uuid, text)', 'execute') then f := f || 'f anyone with the key may ask'::text; end if;
  delete from public.coach_polls where id = '16500000-0000-4000-8000-000000000001';

  if cardinality(f) > 0 then raise exception '165 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '165 CHECKS PASSED';
end
$t$;

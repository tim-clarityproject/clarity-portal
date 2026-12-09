-- =============================================================================
-- 155_admin_clients_agreement_waits_test.sql
-- Checks supabase/migrations/155_admin_clients_agreement_waits.sql. RUN ORDER: after 155 (twice is fine). Dry run only,
-- on a local stand-in (seed parts 5 and 6), never on anything hosted. Everything it makes is rolled back by its own
-- raise at the end, so it leaves nothing behind.
--
-- WHAT IT CHECKS (invented people only)
--   a  B220: an associate's client whose agreement waits on an organisation is answered with that engagement's id
--   b  a client with nothing waiting, or a getting_started that isn't an id, is answered with null
--   c  the owner still gets every client with 049's columns; an associate is still refused; 155 records itself
-- It ends with 155 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  o record;
  a record;
  v_wait uuid := gen_random_uuid();
  v_eng uuid := gen_random_uuid();
  v_none uuid := gen_random_uuid();
  v_odd uuid := gen_random_uuid();
  r record;
  n integer;
  refused boolean := false;
begin
  -- Everything made below is undone by the 'undo' at its end, so a pass is a notice and a bundle carries on (cycle 26:
  -- a pass raised as an error stopped TEST-MIGRATIONS at 155's test in the SQL Editor). A FAILED still stops it.
  begin
    select co.id, co.user_id into o from public.coaches co where co.active and co.role = 'owner' and co.user_id is not null order by co.created_at limit 1;
    select co.id, co.user_id into a from public.coaches co where co.active and co.role = 'coach' and co.user_id is not null order by co.created_at limit 1;
    if o.id is null or a.id is null then raise exception '155 FAILED: needs an owner and an associate coach (seed parts 5 and 6).'; end if;

    insert into public.client_profiles (id, coach_id, name, status, getting_started) values
      (v_wait, a.id, 'Fenella Ward-Okoro', 'active', '{}'::jsonb),
      (v_none, a.id, 'Ottilie Brannagh', 'active', '{}'::jsonb),
      (v_odd, a.id, 'Caspian Threlfall', 'active', jsonb_build_object('agreement_waits', 'not-an-id'));
    insert into public.engagements (id, profile_id, coach_id, kind, status, funded_by) values (v_eng, v_wait, a.id, 'ongoing', 'active', 'Lakeside Fencing Club');
    update public.client_profiles set getting_started = jsonb_build_object('agreement_waits', v_eng::text, 'invited', true) where id = v_wait;

    perform set_config('request.jwt.claims', json_build_object('sub', o.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    perform set_config('role', 'authenticated', true);
    -- a
    select * into r from public.coach_admin_clients() x where x.profile_id = v_wait;
    if r.agreement_waits is distinct from v_eng then f := f || format('a the waiting engagement, got %s', r.agreement_waits); end if;
    if r.coach_id is distinct from a.id or r.name is distinct from 'Fenella Ward-Okoro' then f := f || 'a 049''s columns kept'::text; end if;
    -- b
    select * into r from public.coach_admin_clients() x where x.profile_id = v_none;
    if r.profile_id is null or r.agreement_waits is not null then f := f || 'b nothing waiting is null'::text; end if;
    select * into r from public.coach_admin_clients() x where x.profile_id = v_odd;
    if r.profile_id is null or r.agreement_waits is not null then f := f || 'b not an id is null'::text; end if;
    -- c
    select count(*) into n from public.coach_admin_clients();
    if n < 3 then f := f || format('c the owner reads every client, got %s', n); end if;
    perform set_config('request.jwt.claims', json_build_object('sub', a.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    begin
      perform * from public.coach_admin_clients();
    exception when insufficient_privilege then refused := true;
    end;
    if not refused then f := f || 'c an associate is refused'::text; end if;
    perform set_config('role', 'none', true);
    if not has_function_privilege('authenticated', 'public.coach_admin_clients()', 'execute') then f := f || 'c granted to authenticated'::text; end if;
    if has_function_privilege('anon', 'public.coach_admin_clients()', 'execute') then f := f || 'c never to anon'::text; end if;
    if not exists (select 1 from public.migration_log where number = 155) then f := f || 'c 155 recorded'::text; end if;

    raise exception 'undo' using errcode = 'P0155';
  exception when sqlstate 'P0155' then null;
  end;

  if array_length(f, 1) > 0 then raise exception '155 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '155 CHECKS PASSED (everything it made was undone)';
end
$t$;

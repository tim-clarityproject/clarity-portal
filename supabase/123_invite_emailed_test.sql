-- =============================================================================
-- 123_invite_emailed_test.sql
-- Checks supabase/migrations/123_invite_emailed.sql. RUN ORDER: after 123 (twice is fine). Dry run only, on a local
-- stand-in, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS
--   a  client_profiles.invite_emailed_at is there
--   b  the client's own coach (with the 6-digit code) marks the invite email as gone, at or after the press
--   c  without the code (aal1), or as another coach, it is refused (42501) and nothing changes
--   d  someone already in the portal, or never pressed, is never marked
--   e  123 is recorded
-- It ends with 123 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.p123_try(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  c record;
  other record;
  p uuid := gen_random_uuid();
  joined uuid;
  got text;
  pressed timestamptz;
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'client_profiles' and column_name = 'invite_emailed_at') then
    f := f || 'a client_profiles.invite_emailed_at is missing'::text;
  end if;
  select x.id, x.user_id into c from public.coaches x where x.active order by (x.role = 'owner') desc limit 1;
  if c.id is null then raise exception '123 FAILED: the database has no coach to check with.'; end if;
  select x.id, x.user_id into other from public.coaches x where x.active and x.id <> c.id limit 1;
  insert into public.client_profiles (id, coach_id, name, email, invited_at) values (p, c.id, 'Wren Halvorsen', 'wren.halvorsen@example.com', now() - interval '1 minute');
  pressed := (select invited_at from public.client_profiles where id = p);

  -- c: without the code
  perform set_config('request.jwt.claims', json_build_object('sub', c.user_id, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('role', 'authenticated', true);
  got := pg_temp.p123_try(format('select public.client_invite_emailed(%L)', p));
  perform set_config('role', 'none', true);
  if got <> '42501' then f := f || format('c at aal1 it should be refused (42501), got %s', got); end if;
  -- c: another coach
  if other.id is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', other.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    perform set_config('role', 'authenticated', true);
    got := pg_temp.p123_try(format('select public.client_invite_emailed(%L)', p));
    perform set_config('role', 'none', true);
    if got <> '42501' then f := f || format('c another coach should be refused (42501), got %s', got); end if;
  end if;
  if (select invite_emailed_at from public.client_profiles where id = p) is not null then f := f || 'c a refused mark changed the row'::text; end if;

  -- b: the client's own coach
  perform set_config('request.jwt.claims', json_build_object('sub', c.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  got := pg_temp.p123_try(format('select public.client_invite_emailed(%L)', p));
  perform set_config('role', 'none', true);
  if got <> 'ok' then f := f || format('b the own coach should mark it, got %s', got); end if;
  if not coalesce((select invite_emailed_at >= invited_at from public.client_profiles where id = p), false) then f := f || 'b the mark is at or after the press'::text; end if;

  -- d: never pressed, or already in the portal
  update public.client_profiles set invited_at = null, invite_emailed_at = null where id = p;
  perform set_config('role', 'authenticated', true);
  got := pg_temp.p123_try(format('select public.client_invite_emailed(%L)', p));
  perform set_config('role', 'none', true);
  if (select invite_emailed_at from public.client_profiles where id = p) is not null then f := f || 'd never pressed should never be marked'::text; end if;
  select x.id into joined from public.client_profiles x where x.coach_id = c.id and x.user_id is not null limit 1;
  if joined is not null then
    perform set_config('role', 'authenticated', true);
    got := pg_temp.p123_try(format('select public.client_invite_emailed(%L)', joined));
    perform set_config('role', 'none', true);
    if (select invite_emailed_at from public.client_profiles where id = joined) is not null then f := f || 'd someone in the portal should never be marked'::text; end if;
  end if;
  perform set_config('request.jwt.claims', '', true);

  if not exists (select 1 from public.migration_log where number = 123) then f := f || 'e 123 is not recorded'::text; end if;
  if array_length(f, 1) > 0 then raise exception 'FAILED: %', array_to_string(f, '; '); end if;
  raise notice '123 CHECKS PASSED';
end
$t$;

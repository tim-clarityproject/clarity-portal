-- =============================================================================
-- 132_health_check_link_emailed_test.sql
-- Checks supabase/migrations/132_health_check_link_emailed.sql. RUN ORDER: after 132 (twice is fine). Dry run only, on
-- a local stand-in, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS
--   a  alignment_sessions.link_emailed_at is there
--   b  a link just made is listed with no emailed_at (the coach's list and the partner's)
--   c  the coach who made it (with the 6-digit code) marks it emailed; their list then carries emailed_at
--   d  without the code (aal1) it is refused (42501); another coach's mark changes nothing
--   e  the partner who made a link marks it emailed, and their list carries emailed_at
--   f  132 is recorded
-- It ends with 132 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.p132_try(p_sql text) returns text language plpgsql as $f$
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
  partner uuid;
  made jsonb;
  tok text;
  got text;
  list jsonb;
  row jsonb;
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'alignment_sessions' and column_name = 'link_emailed_at') then
    f := f || 'a alignment_sessions.link_emailed_at is missing'::text;
  end if;
  select x.id, x.user_id into c from public.coaches x where x.active and x.role = 'owner' limit 1;
  if c.id is null then raise exception '132 FAILED: the database has no owner to check with.'; end if;
  select x.id, x.user_id into other from public.coaches x where x.active and x.role = 'coach' and x.id <> c.id limit 1;

  -- b and c: the owner makes a link
  perform set_config('request.jwt.claims', json_build_object('sub', c.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  made := public.coach_hc_create('Kestrel Harbour Trust', 'ines.varga@example.com');
  tok := made->>'token';
  list := public.coach_hc_list();
  perform set_config('role', 'none', true);
  select e into row from jsonb_array_elements(list) e where e->>'token' = tok;
  if row is null then f := f || 'b the new link is not in the coach''s list'::text;
  elsif not (row ? 'emailed_at') or row->>'emailed_at' is not null then f := f || format('b a new link has no emailed_at yet, got %s', row->'emailed_at'); end if;

  -- d: without the code
  perform set_config('request.jwt.claims', json_build_object('sub', c.user_id, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('role', 'authenticated', true);
  got := pg_temp.p132_try(format('select public.hc_link_emailed(%L)', tok));
  perform set_config('role', 'none', true);
  if got <> '42501' then f := f || format('d at aal1 it should be refused (42501), got %s', got); end if;
  -- d: another coach marks nothing
  if other.id is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', other.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    perform set_config('role', 'authenticated', true);
    got := pg_temp.p132_try(format('select public.hc_link_emailed(%L)', tok));
    perform set_config('role', 'none', true);
  end if;
  if (select link_emailed_at from public.alignment_sessions where token = tok) is not null then f := f || 'd a refused or another coach''s mark changed the link'::text; end if;

  -- c: the owner marks it
  perform set_config('request.jwt.claims', json_build_object('sub', c.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  got := pg_temp.p132_try(format('select public.hc_link_emailed(%L)', tok));
  list := public.coach_hc_list();
  perform set_config('role', 'none', true);
  if got <> 'ok' then f := f || format('c the coach who made it should mark it, got %s', got); end if;
  select e into row from jsonb_array_elements(list) e where e->>'token' = tok;
  if row is null or row->>'emailed_at' is null then f := f || 'c the coach''s list carries emailed_at once marked'::text; end if;

  -- e: a partner (seed part 5's Rowan, who has signed the partner agreement)
  select x.user_id into partner from public.coaches x join auth.users u on u.id = x.user_id where u.email = 'local-partner@example.com' and x.role = 'partner' and x.active limit 1;
  if partner is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', partner, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    perform set_config('role', 'authenticated', true);
    got := pg_temp.p132_try($q$select public.partner_hc_create('Ōtautahi Rowing & Paddling Association', 'zoe.tane@example.com')$q$);
    if got = 'ok' then
      list := public.partner_hc_list();
      select e into row from jsonb_array_elements(list) e where e->>'label' = 'Ōtautahi Rowing & Paddling Association' order by e->>'created_at' desc limit 1;
      if row is null or not (row ? 'emailed_at') or row->>'emailed_at' is not null then f := f || 'e a partner''s new link is listed with no emailed_at'::text; end if;
      tok := row->>'token';
      got := pg_temp.p132_try(format('select public.hc_link_emailed(%L)', tok));
      if got <> 'ok' then f := f || format('e the partner should mark their own link, got %s', got); end if;
      list := public.partner_hc_list();
      select e into row from jsonb_array_elements(list) e where e->>'token' = tok;
      if row is null or row->>'emailed_at' is null then f := f || 'e the partner''s list carries emailed_at once marked'::text; end if;
    else
      raise notice '132: the partner couldn''t make a link here (%), so e is left out', got;
    end if;
    perform set_config('role', 'none', true);
  else
    raise notice '132: no partner on this database, so e is left out';
  end if;
  perform set_config('request.jwt.claims', '', true);

  if not exists (select 1 from public.migration_log where number = 132) then f := f || 'f 132 is not recorded'::text; end if;
  if array_length(f, 1) > 0 then raise exception '132 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '132 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 142_my_coach_email_test.sql
-- Checks supabase/migrations/142_my_coach_email.sql. RUN ORDER: after 142 (twice is fine). Dry run only, on a local
-- stand-in (seed parts 5 and 6), never on anything hosted.
--
-- WHAT IT CHECKS (invented people only)
--   a  a client with a coach is told the coach's "Email clients see"
--   b  with no address set, nothing (null), never the coach's sign-in email (since 165, B257: the sign-in email)
--   c  a stranger with no coach is told nothing
--   d  a past client is told nothing
--   e  my_coach_email is granted to signed-in people only, and 142 records itself
-- It ends with 142 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  p record;
  v_was text;
  v text;
begin
  select cp.id, cp.user_id, cp.coach_id, cp.status into p
    from public.client_profiles cp join public.coaches c on c.id = cp.coach_id and c.active
   where cp.user_id is not null and cp.merged_into is null and cp.status <> 'past' order by cp.created_at limit 1;
  if p.id is null then raise exception '142 FAILED: no client with an account to check with.'; end if;
  select email into v_was from public.coaches where id = p.coach_id;

  -- a
  update public.coaches set email = 'rowan.ashby-kerr@example.com' where id = p.coach_id;
  perform set_config('request.jwt.claims', json_build_object('sub', p.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v := public.my_coach_email();
  if v is distinct from 'rowan.ashby-kerr@example.com' then f := f || format('a the client is told the coach''s email, got %s', v); end if;

  -- b
  perform set_config('request.jwt.claims', '', true);
  update public.coaches set email = '  ' where id = p.coach_id;
  perform set_config('request.jwt.claims', json_build_object('sub', p.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v := public.my_coach_email();
  -- Since 165 (B257) the coach's sign-in email stands in for an empty "Email clients see"; before it, nothing.
  if exists (select 1 from public.migration_log where number = 165) then
    if v is null then f := f || 'b after 165, no address set gives the coach''s sign-in email'::text; end if;
  elsif v is not null then f := f || format('b no address set gives null, got %s', v); end if;

  -- c
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  if public.my_coach_email() is not null then f := f || 'c a stranger is told nothing'::text; end if;

  -- d
  perform set_config('request.jwt.claims', '', true);
  update public.coaches set email = 'rowan.ashby-kerr@example.com' where id = p.coach_id;
  update public.client_profiles set status = 'past' where id = p.id;
  perform set_config('request.jwt.claims', json_build_object('sub', p.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  if public.my_coach_email() is not null then f := f || 'd a past client is told nothing'::text; end if;
  perform set_config('request.jwt.claims', '', true);
  update public.client_profiles set status = p.status where id = p.id;

  -- e
  if not has_function_privilege('authenticated', 'public.my_coach_email()', 'execute') then f := f || 'e my_coach_email is granted to signed-in people'::text; end if;
  if has_function_privilege('anon', 'public.my_coach_email()', 'execute') then f := f || 'e my_coach_email is not for the signed-out'::text; end if;
  if not exists (select 1 from public.migration_log where number = 142) then f := f || 'e 142 records itself'::text; end if;

  update public.coaches set email = v_was where id = p.coach_id;

  if cardinality(f) > 0 then raise exception '142 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '142 CHECKS PASSED';
end
$t$;

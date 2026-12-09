-- =============================================================================
-- 172_withdrawn_agreement_link_test.sql
-- Checks supabase/migrations/172_withdrawn_agreement_link.sql. RUN ORDER: after 172 (twice is fine). Dry run only, on a
-- local stand-in (seed parts 5 and 6), never on anything hosted. Everything it touches is undone by its own raise at
-- the end, so it leaves nothing behind.
--
-- WHAT IT CHECKS (the seed's invented practice only)
--   a  a link to an agreement out to sign reads not withdrawn
--   b  once the agreement is withdrawn (cancelled, unsigned), its link reads withdrawn, to anon
--   c  a signed agreement that was cancelled later is never "withdrawn"; a made-up token answers false
--   d  link_withdrawn is granted to anon and authenticated; 172 records itself
-- It ends with 172 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  w record;
  s record;
  tok_w text;
  tok_s text;
begin
  begin
    -- An agreement out to sign (sent, unsigned) and a signed one, from the seed's practice.
    select a.id as agreement_id, a.coach_id, a.profile_id, v.id as version_id into w
      from public.agreements a join public.agreement_versions v on v.agreement_id = a.id and v.version = a.current_version
     where a.kind = 'coaching' and a.profile_id is not null and v.status = 'sent' and v.client_signed_at is null and a.status = 'sent' limit 1;
    if w.agreement_id is null then
      -- None out to sign in this seed: make one from a signed agreement's version, undone at the end.
      select a.id as agreement_id, a.coach_id, a.profile_id, v.id as version_id into w
        from public.agreements a join public.agreement_versions v on v.agreement_id = a.id and v.version = a.current_version
       where a.kind = 'coaching' and a.profile_id is not null and v.status = 'sent' limit 1;
    end if;
    if w.agreement_id is null then raise exception '172 FAILED: needs an agreement out to sign (seed parts 5 and 6).'; end if;
    select a.id as agreement_id, a.coach_id, a.profile_id, v.id as version_id into s
      from public.agreements a join public.agreement_versions v on v.agreement_id = a.id and v.version = a.current_version
     where a.kind = 'coaching' and a.profile_id is not null and v.status = 'signed' and v.client_signed_at is not null limit 1;

    tok_w := public._link_make(w.coach_id, w.profile_id, 'agreement', w.version_id) ->> 'token';
    if tok_w is null then f := f || 'setup: a link is made for the agreement out to sign'::text; end if;
    -- a
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    perform set_config('role', 'anon', true);
    if public.link_withdrawn(tok_w) then f := f || 'a an agreement out to sign is not withdrawn'::text; end if;
    perform set_config('role', 'none', true);
    -- b
    update public.agreements set status = 'cancelled' where id = w.agreement_id;
    perform set_config('role', 'anon', true);
    if not public.link_withdrawn(tok_w) then f := f || 'b a withdrawn agreement''s link reads withdrawn'::text; end if;
    if (public.link_open(tok_w) ->> 'state') is distinct from 'ended' then f := f || 'b link_open still reads it ended (nothing to sign)'::text; end if;
    perform set_config('role', 'none', true);
    -- c
    if s.agreement_id is not null then
      tok_s := public._link_make(s.coach_id, s.profile_id, 'agreement', s.version_id) ->> 'token';
      update public.agreements set status = 'cancelled' where id = s.agreement_id;
      perform set_config('role', 'anon', true);
      if tok_s is not null and public.link_withdrawn(tok_s) then f := f || 'c a signed agreement cancelled later is not withdrawn'::text; end if;
      perform set_config('role', 'none', true);
    end if;
    perform set_config('role', 'anon', true);
    if public.link_withdrawn(repeat('a', 64)) then f := f || 'c a made-up token answers false'::text; end if;
    if public.link_withdrawn(null) then f := f || 'c no token answers false'::text; end if;
    perform set_config('role', 'none', true);
    -- d
    if not has_function_privilege('anon', 'public.link_withdrawn(text)', 'execute') then f := f || 'd granted to anon'::text; end if;
    if not has_function_privilege('authenticated', 'public.link_withdrawn(text)', 'execute') then f := f || 'd granted to authenticated'::text; end if;
    if not exists (select 1 from public.migration_log where number = 172) then f := f || 'd 172 recorded'::text; end if;

    raise exception 'undo' using errcode = 'P0172';
  exception when sqlstate 'P0172' then null;
  end;

  if array_length(f, 1) > 0 then raise exception '172 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '172 CHECKS PASSED (everything it touched was undone)';
end
$t$;

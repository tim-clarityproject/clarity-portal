-- =============================================================================
-- 200_engagement_follows_signed_test.sql
-- Checks supabase/migrations/200_engagement_follows_signed.sql. RUN ORDER: after 200 (twice is fine). Dry run only, on a
-- local stand-in or the test project. Everything it makes is undone at the end. Invented people only.
--
-- WHAT IT CHECKS (cycle 37, B492; Rowan Pryce, a coach in London; Dana Whitlock, per session at £150, signs the
-- Leadership Sprint, 7 sessions for £5,840)
--   a  the two columns are there, empty on an engagement that follows nothing
--   b  an engagement can follow a signed version, with when it was signed, as the server writes it
--   c  a version followed always says when it was signed (the check refuses one without)
--   d  deleting the version lets the engagement go (on delete set null), never the engagement
--   e  200 is recorded, and everything made is undone
-- It ends with 200 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f200_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  u uuid := gen_random_uuid();
  c uuid;
  p uuid := gen_random_uuid();
  a uuid; v uuid; e uuid;
  refused boolean := false;
begin
  begin
    perform set_config('role', 'none', true);
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (u, 'rowan-200@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name, email)
      values (u, 'coach', 'Rowan', 'Rowan Pryce', 'hello.rowan-200@example.invalid') returning id into c;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (id, coach_id, name) values (p, c, 'Dana Whitlock K200');
    perform set_config('clarity.linking', '', true);
    insert into public.engagements (coach_id, profile_id, kind, default_minutes, price_minor, currency, invoicing, status)
      values (c, p, 'pay_as_you_go', 60, 15000, 'GBP', 'per_session', 'active') returning id into e;
    insert into public.agreements (coach_id, profile_id, engagement_id) values (c, p, e) returning id into a;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, currency, total_minor)
      values (a, c, 1, 'draft', '{"kind": "sessions", "totalMinor": 584000}'::jsonb, 'GBP', 584000) returning id into v;

    -- a
    f := f || pg_temp.f200_eq('a follows nothing to start with', (select coalesce(follows_version_id::text, 'none') || '/' || coalesce(follows_signed_at::text, 'none') from public.engagements where id = e), 'none/none');

    -- b: what the server writes after the signing.
    update public.engagements set kind = 'sessions', sessions_total = 7, price_minor = 584000, price_per = 'package', invoicing = 'instalments', instalments = 3,
      follows_version_id = v, follows_signed_at = '2026-12-10 15:20:00+00' where id = e;
    f := f || pg_temp.f200_eq('b it follows the version', (select follows_version_id::text from public.engagements where id = e), v::text);
    f := f || pg_temp.f200_eq('b the package', (select kind || ' ' || sessions_total || ' ' || price_minor || ' ' || price_per || ' ' || invoicing from public.engagements where id = e), 'sessions 7 584000 package instalments');

    -- c
    begin
      update public.engagements set follows_signed_at = null where id = e;
    exception when check_violation then refused := true;
    end;
    f := f || pg_temp.f200_eq('c a version followed needs its signing time', refused::text, 'true');

    -- d
    delete from public.agreement_versions where id = v;
    f := f || pg_temp.f200_eq('d the engagement stays, following nothing', (select coalesce(follows_version_id::text, 'none') from public.engagements where id = e), 'none');

    raise exception 'undo' using errcode = 'P0200';
  exception
    when sqlstate 'P0200' then perform set_config('role', 'none', true);
  end;
  f := f || pg_temp.f200_eq('e 200 is recorded', (select count(*)::text from public.migration_log where number = 200), '1');
  f := f || pg_temp.f200_eq('e everything made is undone', (select count(*)::text from auth.users where email like '%-200@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'200 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '200 CHECKS PASSED';
end
$t$;

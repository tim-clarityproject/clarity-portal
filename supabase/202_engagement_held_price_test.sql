-- =============================================================================
-- 202_engagement_held_price_test.sql
-- Checks supabase/migrations/202_engagement_held_price.sql. RUN ORDER: after 202 (twice is fine). Dry run only, on a
-- local stand-in or the test project. Everything it makes is undone at the end. Invented people only.
--
-- WHAT IT CHECKS (cycle 38, money; Rowan Pryce, a coach in London; Dana Whitlock, per session at £150, signs the
-- Leadership Sprint, 7 sessions for £5,840)
--   a  the column is there, empty on an engagement that never followed an agreement
--   b  the server's step keeps the price held at (£150 a session, per session) as it updates the engagement
--   c  only an object is kept (a bare number or a list is refused)
--   d  202 is recorded, and everything made is undone
-- It ends with 202 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f202_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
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
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (u, 'rowan-202@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name, email)
      values (u, 'coach', 'Rowan', 'Rowan Pryce', 'hello.rowan-202@example.invalid') returning id into c;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (id, coach_id, name) values (p, c, 'Dana Whitlock K202');
    perform set_config('clarity.linking', '', true);
    insert into public.engagements (coach_id, profile_id, kind, default_minutes, price_minor, currency, invoicing, status)
      values (c, p, 'pay_as_you_go', 60, 15000, 'GBP', 'per_session', 'active') returning id into e;
    insert into public.agreements (coach_id, profile_id, engagement_id) values (c, p, e) returning id into a;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, currency, total_minor)
      values (a, c, 1, 'draft', '{"kind": "sessions", "totalMinor": 584000}'::jsonb, 'GBP', 584000) returning id into v;

    -- a
    f := f || pg_temp.f202_eq('a nothing kept to start with', (select coalesce(held_before::text, 'none') from public.engagements where id = e), 'none');

    -- b: what the server writes after the signing.
    update public.engagements set kind = 'sessions', sessions_total = 7, price_minor = 584000, price_per = 'package', invoicing = 'instalments', instalments = 3,
      follows_version_id = v, follows_signed_at = '2026-12-10 15:20:00+00',
      held_before = '{"price_minor": 15000, "price_per": null, "invoicing": "per_session", "kind": "pay_as_you_go", "currency": "GBP", "default_minutes": 60}'::jsonb
      where id = e;
    f := f || pg_temp.f202_eq('b the price held at', (select (held_before->>'price_minor') || ' ' || (held_before->>'invoicing') from public.engagements where id = e), '15000 per_session');
    f := f || pg_temp.f202_eq('b the package signed', (select price_minor || ' ' || invoicing from public.engagements where id = e), '584000 instalments');

    -- c
    begin
      update public.engagements set held_before = '15000'::jsonb where id = e;
    exception when check_violation then refused := true;
    end;
    f := f || pg_temp.f202_eq('c a bare number is refused', refused::text, 'true');
    refused := false;
    begin
      update public.engagements set held_before = '[1]'::jsonb where id = e;
    exception when check_violation then refused := true;
    end;
    f := f || pg_temp.f202_eq('c a list is refused', refused::text, 'true');

    raise exception 'undo' using errcode = 'P0202';
  exception
    when sqlstate 'P0202' then perform set_config('role', 'none', true);
  end;
  f := f || pg_temp.f202_eq('d 202 is recorded', (select count(*)::text from public.migration_log where number = 202), '1');
  f := f || pg_temp.f202_eq('d everything made is undone', (select count(*)::text from auth.users where email like '%-202@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'202 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '202 CHECKS PASSED';
end
$t$;

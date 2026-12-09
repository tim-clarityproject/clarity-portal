-- =============================================================================
-- 170_organisation_currency_from_billing_test.sql
-- Checks supabase/migrations/170_organisation_currency_from_billing.sql. RUN ORDER: after 170 (twice is fine). Dry run
-- only, on a local stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (sweep slice 3 answer 10: the organisation's currency comes from its billing profile)
--   a  a club made with 026's GBP default and then its billing profile in USD (Add client's order) reads USD
--   b  the profile's currency changed to EUR moves the organisation to EUR
--   c  a save of the organisation's whole row with its older currency (a device's copy) keeps EUR
--   d  an organisation with no billing profile keeps what it was given; 170 is recorded
-- It ends with 170 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
begin;
do $t$
declare
  f text[] := '{}';
  v_coach uuid;
  v_org uuid := gen_random_uuid();
  v_bare uuid := gen_random_uuid();
  v_cur text;
begin
  select id into v_coach from public.coaches limit 1;
  if v_coach is null then raise exception '170 test needs a coach on this database.'; end if;

  insert into public.organisations (id, name) values (v_org, 'Invented Fighting Saints 170');
  insert into public.org_billing_profiles (coach_id, organisation_id, currency) values (v_coach, v_org, 'USD');
  select currency into v_cur from public.organisations where id = v_org;
  if v_cur is distinct from 'USD' then f := f || format('a: expected USD, got %s', v_cur); end if;

  update public.org_billing_profiles set currency = 'EUR', updated_at = now() where organisation_id = v_org;
  select currency into v_cur from public.organisations where id = v_org;
  if v_cur is distinct from 'EUR' then f := f || format('b: expected EUR, got %s', v_cur); end if;

  update public.organisations set currency = 'GBP', name = 'Invented Fighting Saints 170' where id = v_org;
  select currency into v_cur from public.organisations where id = v_org;
  if v_cur is distinct from 'EUR' then f := f || format('c: expected EUR kept, got %s', v_cur); end if;

  insert into public.organisations (id, name, currency) values (v_bare, 'Invented Rowing 170', 'CAD');
  select currency into v_cur from public.organisations where id = v_bare;
  if v_cur is distinct from 'CAD' then f := f || format('d: expected CAD, got %s', v_cur); end if;
  if not exists (select 1 from public.migration_log where number = 170) then f := f || 'd: 170 not recorded'::text; end if;

  if array_length(f, 1) > 0 then raise exception '170 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '170 CHECKS PASSED';
end
$t$;
rollback;

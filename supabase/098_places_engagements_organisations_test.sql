-- =============================================================================
-- 098_places_engagements_organisations_test.sql
-- Checks supabase/migrations/098_places_engagements_organisations.sql. RUN ORDER: after 098 (twice is fine). Dry run
-- only, on a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  the owner keeps an organisation's record (billing contact and email, address, time zone and place, notes);
--      a bad email, an offset for a zone and a place of 121 letters are refused
--   b  an associate can't change an organisation (026's rule, unchanged)
--   c  a client's and a coach's place picked is kept beside the zone
--   d  an engagement funded by an organisation: the organisation and its sponsor agreement are kept, with a price for
--      a session in one of 065's currencies; a currency that isn't one, and an agreement with no organisation, refused
--   e  the guard: another organisation's agreement, a coaching (not sponsor) agreement, and an organisation the
--      associate can't read are each refused
--   f  098 is recorded
-- It ends with 098 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.p98_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.p98_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.p98_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- 'ok', or the error's code, for one statement run as whoever is set.
create or replace function pg_temp.p98_try(p_sql text) returns text language plpgsql as $f$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return case when n = 0 then 'none' else 'ok' end;
exception when others then
  return sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); assoc_u uuid := gen_random_uuid();
  owner_c uuid; assoc_c uuid;
  org uuid := gen_random_uuid(); org2 uuid := gen_random_uuid(); org3 uuid := gen_random_uuid();
  prof uuid := gen_random_uuid(); aprof uuid := gen_random_uuid();
  sp uuid := gen_random_uuid(); sp2 uuid := gen_random_uuid(); ag uuid := gen_random_uuid();
  existing_owner uuid;
begin
  begin
    perform pg_temp.p98_admin();
    -- One owner only: a stand-in that already has one keeps it, standing aside for this test.
    select id into existing_owner from public.coaches where role = 'owner' limit 1;
    if existing_owner is not null then update public.coaches set role = 'coach' where id = existing_owner; end if;
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (owner_u, 'p098-owner@example.invalid', 'authenticated', 'authenticated', now()),
      (assoc_u, 'p098-assoc@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Ola') returning id into owner_c;
    insert into public.coaches (user_id, role, display_first_name) values (assoc_u, 'coach', 'Ari') returning id into assoc_c;
    insert into public.organisations (id, name) values (org, 'Dubuque Fighting Saints 098'), (org2, 'Another Club 098'), (org3, 'Hidden 098');
    insert into public.client_profiles (id, coach_id, name, organisation_id) values (prof, owner_c, 'Jacob 098', org), (aprof, assoc_c, 'Sky 098', org2);
    insert into public.agreements (id, coach_id, kind, organisation_id) values (sp, owner_c, 'sponsor', org), (sp2, owner_c, 'sponsor', org2);
    insert into public.agreements (id, coach_id, kind, profile_id) values (ag, owner_c, 'coaching', prof);

    -- a
    perform pg_temp.p98_as(owner_u);
    f := f || pg_temp.p98_eq('a the owner keeps the record', pg_temp.p98_try(format($s$update public.organisations set billing_contact = 'Pat Finance', billing_email = 'accounts@example.invalid',
      address = '1 Ice Way, Dubuque, IA', time_zone = 'America/Chicago', time_zone_place = 'Dubuque, Iowa, US', notes = 'Season runs Sep to Apr.' where id = %L$s$, org)), 'ok');
    f := f || pg_temp.p98_eq('a a bad email is refused', pg_temp.p98_try(format($s$update public.organisations set billing_email = 'not an email' where id = %L$s$, org)), '23514');
    f := f || pg_temp.p98_eq('a an offset is never a zone', pg_temp.p98_try(format($s$update public.organisations set time_zone = '-06:00' where id = %L$s$, org)), '23514');
    f := f || pg_temp.p98_eq('a a place of 121 letters is refused', pg_temp.p98_try(format($s$update public.organisations set time_zone_place = repeat('x', 121) where id = %L$s$, org)), '23514');

    -- b
    perform pg_temp.p98_as(assoc_u);
    f := f || pg_temp.p98_eq('b an associate changes no organisation', pg_temp.p98_try(format($s$update public.organisations set notes = 'x' where id = %L$s$, org2)), 'none');

    -- c
    perform pg_temp.p98_as(owner_u);
    f := f || pg_temp.p98_eq('c a client''s place is kept', pg_temp.p98_try(format($s$update public.client_profiles set time_zone = 'America/Chicago', time_zone_place = 'Dubuque, Iowa, US' where id = %L$s$, prof)), 'ok');
    f := f || pg_temp.p98_eq('c a coach''s place is kept', pg_temp.p98_try(format($s$insert into public.coach_settings (coach_id, time_zone, time_zone_place) values (%L, 'Europe/London', 'Bath, England, UK')
      on conflict (coach_id) do update set time_zone_place = excluded.time_zone_place$s$, owner_c)), 'ok');

    -- d
    f := f || pg_temp.p98_eq('d funded by an organisation, under its agreement', pg_temp.p98_try(format($s$insert into public.engagements (coach_id, profile_id, kind, default_minutes, price_minor, currency, organisation_id, funding_agreement_id, funded_by)
      values (%L, %L, 'pay_as_you_go', 60, 15000, 'USD', %L, %L, 'Dubuque Fighting Saints 098')$s$, owner_c, prof, org, sp)), 'ok');
    f := f || pg_temp.p98_eq('d a currency that isn''t one is refused', pg_temp.p98_try(format($s$insert into public.engagements (coach_id, profile_id, kind, price_minor, currency) values (%L, %L, 'pay_as_you_go', 100, 'XYZ')$s$, owner_c, prof)), '23514');
    f := f || pg_temp.p98_eq('d an agreement with no organisation is refused', pg_temp.p98_try(format($s$insert into public.engagements (coach_id, profile_id, kind, funding_agreement_id) values (%L, %L, 'ongoing', %L)$s$, owner_c, prof, sp)), '23514');

    -- e
    f := f || pg_temp.p98_eq('e another organisation''s agreement is refused', pg_temp.p98_try(format($s$insert into public.engagements (coach_id, profile_id, kind, organisation_id, funding_agreement_id) values (%L, %L, 'ongoing', %L, %L)$s$, owner_c, prof, org, sp2)), '23514');
    f := f || pg_temp.p98_eq('e a coaching agreement is no sponsor''s', pg_temp.p98_try(format($s$insert into public.engagements (coach_id, profile_id, kind, organisation_id, funding_agreement_id) values (%L, %L, 'ongoing', %L, %L)$s$, owner_c, prof, org, ag)), '23514');
    perform pg_temp.p98_as(assoc_u);
    f := f || pg_temp.p98_eq('e an associate''s own client with their organisation', pg_temp.p98_try(format($s$insert into public.engagements (coach_id, profile_id, kind, organisation_id) values (%L, %L, 'ongoing', %L)$s$, assoc_c, aprof, org2)), 'ok');
    f := f || pg_temp.p98_eq('e an organisation the associate can''t read is refused', pg_temp.p98_try(format($s$insert into public.engagements (coach_id, profile_id, kind, organisation_id) values (%L, %L, 'ongoing', %L)$s$, assoc_c, aprof, org3)), '42501');

    raise exception 'undo' using errcode = 'P0098';
  exception when sqlstate 'P0098' then
    perform pg_temp.p98_admin();
  end;
  f := f || pg_temp.p98_eq('f 098 is recorded', (select count(*)::text from public.migration_log where number = 98), '1');
  f := f || pg_temp.p98_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'p098-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'098 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '098 CHECKS PASSED';
end
$t$;

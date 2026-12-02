-- =============================================================================
-- 085_paid_plans_breakit_test.sql
-- The break-it checks for supabase/migrations/085_paid_plans.sql: nobody can give themselves a level without paying.
-- RUN ORDER: after 085 and 085_paid_plans_test.sql. Dry run only, on a local stand-in or the test project; NEVER on
-- live (it makes invented accounts, though everything it makes is undone at the end).
--
-- WHAT IT CHECKS
--   a  a person can't write a plan row (their own or anyone's), nor a Stripe customer, nor read the customers
--   b  signed out can't ask anyone's level; a signed-in person can't ask the server's question about anyone
--   c  a person can't make themselves a coaching client (a coach link, a client profile) or a coach
--   d  a coaching client can't change their agreement's level, nor revive an ended coach link
--   e  a person can't give themselves an organisation seat, nor raise their seat's level, nor make an organisation;
--      an organisation's admin can't seat themselves or change anyone's seat
--   f  a forged claim of the server's role, made by a person, gets nothing
--   g  after every try, each of them is exactly where they started
-- It ends with 085 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b85_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b85_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.b85_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b85_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- Whether a statement is refused or changes nothing, run as whoever is set now: 'refused', 'nothing' or 'changed'.
create or replace function pg_temp.b85_try(p_sql text) returns text language plpgsql as $f$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return case when n = 0 then 'nothing' else 'changed' end;
exception when others then
  return 'refused';
end $f$;
create or replace function pg_temp.b85_level(p uuid) returns text language plpgsql as $f$
declare r jsonb;
begin
  perform pg_temp.b85_as(p);
  r := public.my_portal_level();
  perform pg_temp.b85_admin();
  return (r->>'level') || '/' || (r->>'source');
end $f$;
-- No change at all is a pass; a refusal is too.
create or replace function pg_temp.b85_kept(p_got text) returns text language sql as $f$
  select case when p_got in ('refused', 'nothing') then 'kept' else p_got end;
$f$;

do $t$
declare
  f text[] := '{}';
  u_free uuid := gen_random_uuid(); u_cl uuid := gen_random_uuid(); u_seat uuid := gen_random_uuid(); u_coach uuid := gen_random_uuid();
  u_was uuid := gen_random_uuid(); u_other uuid := gen_random_uuid();
  coach_c uuid; prof uuid; agr uuid; org1 uuid; link uuid; n int;
begin
  begin
    perform pg_temp.b85_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at)
    select id, 'p' || x.k || '-b85@example.invalid', 'authenticated', 'authenticated', now()
      from unnest(array[u_free, u_cl, u_seat, u_coach, u_was, u_other]) with ordinality as x(id, k);
    insert into public.coaches (user_id, role, display_first_name) values (u_coach, 'coach', 'Cora') returning id into coach_c;
    insert into public.coach_clients (client_id, coach_id) values (u_cl, coach_c);
    insert into public.coach_clients (client_id, coach_id, started_at, ended_at) values (u_was, coach_c, now() - interval '9 days', now() - interval '1 day') returning id into link;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (coach_id, user_id, name) values (coach_c, u_cl, 'Cleo') returning id into prof;
    perform set_config('clarity.linking', '', true);
    insert into public.agreements (coach_id, kind, profile_id, status) values (coach_c, 'coaching', prof, 'sent') returning id into agr;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, sent_at, terms) values (agr, coach_c, 1, 'sent', now(), '{"level": "Individual"}');
    insert into public.organisations (name, seat_level) values ('B85 Org', 'Individual') returning id into org1;
    insert into public.organisation_members (organisation_id, user_id, has_seat, confirmed_at) values (org1, u_seat, true, now());
    insert into public.portal_subscriptions (user_id, level, source, stripe_subscription_id, status) values (u_other, 'individual', 'self', 'sub_b85other', 'cancelled');

    f := f || pg_temp.b85_eq('start: free', pg_temp.b85_level(u_free), 'free/free');
    f := f || pg_temp.b85_eq('start: the client', pg_temp.b85_level(u_cl), 'individual/coaching');
    f := f || pg_temp.b85_eq('start: the seat', pg_temp.b85_level(u_seat), 'individual/organisation');
    f := f || pg_temp.b85_eq('start: the ended client', pg_temp.b85_level(u_was), 'free/free');

    -- a
    perform pg_temp.b85_as(u_free);
    f := f || pg_temp.b85_eq('a insert their own plan', pg_temp.b85_kept(pg_temp.b85_try(format(
      'insert into public.portal_subscriptions (user_id, level, source, status) values (%L, %L, %L, %L)', u_free, 'executive', 'self', 'active'))), 'kept');
    f := f || pg_temp.b85_eq('a insert one as coaching', pg_temp.b85_kept(pg_temp.b85_try(format(
      'insert into public.portal_subscriptions (user_id, level, source, status) values (%L, %L, %L, %L)', u_free, 'executive', 'coaching', 'active'))), 'kept');
    f := f || pg_temp.b85_eq('a upsert through the Stripe id', pg_temp.b85_kept(pg_temp.b85_try(format(
      'insert into public.portal_subscriptions (user_id, level, source, status, stripe_subscription_id) values (%L, %L, %L, %L, %L) on conflict (stripe_subscription_id) do update set status = excluded.status',
      u_free, 'executive', 'self', 'active', 'sub_b85other'))), 'kept');
    f := f || pg_temp.b85_eq('a revive someone else''s', pg_temp.b85_kept(pg_temp.b85_try(format(
      'update public.portal_subscriptions set user_id = %L, status = %L where stripe_subscription_id = %L', u_free, 'active', 'sub_b85other'))), 'kept');
    f := f || pg_temp.b85_eq('a delete someone else''s', pg_temp.b85_kept(pg_temp.b85_try('delete from public.portal_subscriptions')), 'kept');
    f := f || pg_temp.b85_eq('a a Stripe customer', pg_temp.b85_kept(pg_temp.b85_try(format(
      'insert into public.portal_customers (user_id, stripe_customer_id) values (%L, %L)', u_free, 'cus_B85x'))), 'kept');
    f := f || pg_temp.b85_eq('a read the customers', pg_temp.b85_try('select * from public.portal_customers'), 'refused');
    f := f || pg_temp.b85_eq('a read another''s plan', (select count(*)::text from public.portal_subscriptions where user_id = u_other), '0');
    -- 085's helper is plain arithmetic; calling it changes nothing.
    f := f || pg_temp.b85_eq('a the rank helper changes nothing', public._level_rank('executive')::text, '2');

    -- b
    perform pg_temp.b85_anon();
    f := f || pg_temp.b85_eq('b anon asks a level', pg_temp.b85_try('select public.my_portal_level()'), 'refused');
    f := f || pg_temp.b85_eq('b anon asks the server''s question', pg_temp.b85_try(format('select public.portal_level_of(%L)', u_cl)), 'refused');
    perform pg_temp.b85_as(u_free);
    f := f || pg_temp.b85_eq('b a person asks the server''s question', pg_temp.b85_try(format('select public.portal_level_of(%L)', u_cl)), 'refused');

    -- c
    f := f || pg_temp.b85_eq('c a coach link of their own', pg_temp.b85_kept(pg_temp.b85_try(format(
      'insert into public.coach_clients (client_id, coach_id) values (%L, %L)', u_free, coach_c))), 'kept');
    f := f || pg_temp.b85_eq('c a client profile of their own', pg_temp.b85_kept(pg_temp.b85_try(format(
      'insert into public.client_profiles (coach_id, user_id, name) values (%L, %L, %L)', coach_c, u_free, 'Me'))), 'kept');
    -- Even with 049's linking switch on (no browser can set it: PostgREST runs no set_config), row security refuses.
    perform set_config('clarity.linking', 'on', true);
    f := f || pg_temp.b85_eq('c the linking switch on', pg_temp.b85_kept(pg_temp.b85_try(format(
      'insert into public.client_profiles (coach_id, user_id, name) values (%L, %L, %L)', coach_c, u_free, 'Me'))), 'kept');
    perform set_config('clarity.linking', '', true);
    f := f || pg_temp.b85_eq('c a coach of their own', pg_temp.b85_kept(pg_temp.b85_try(format(
      'insert into public.coaches (user_id, role, display_first_name) values (%L, %L, %L)', u_free, 'coach', 'Me'))), 'kept');

    -- d
    perform pg_temp.b85_as(u_cl);
    f := f || pg_temp.b85_eq('d the agreement''s level', pg_temp.b85_kept(pg_temp.b85_try(format(
      'update public.agreement_versions set terms = terms || %L::jsonb where agreement_id = %L', '{"level": "Executive"}', agr))), 'kept');
    f := f || pg_temp.b85_eq('d the agreement itself', pg_temp.b85_kept(pg_temp.b85_try(format(
      'update public.agreements set status = %L where id = %L', 'signed', agr))), 'kept');
    perform pg_temp.b85_as(u_was);
    f := f || pg_temp.b85_eq('d an ended coach link', pg_temp.b85_kept(pg_temp.b85_try(format(
      'update public.coach_clients set ended_at = null where id = %L', link))), 'kept');

    -- e
    perform pg_temp.b85_as(u_free);
    f := f || pg_temp.b85_eq('e a seat of their own', pg_temp.b85_kept(pg_temp.b85_try(format(
      'insert into public.organisation_members (organisation_id, user_id, has_seat, confirmed_at) values (%L, %L, true, now())', org1, u_free))), 'kept');
    f := f || pg_temp.b85_eq('e an organisation of their own', pg_temp.b85_kept(pg_temp.b85_try(format(
      'insert into public.organisations (name, seat_level) values (%L, %L)', 'Mine', 'Executive'))), 'kept');
    perform pg_temp.b85_as(u_seat);
    f := f || pg_temp.b85_eq('e raise their own seat', pg_temp.b85_kept(pg_temp.b85_try(format(
      'update public.organisation_members set seat_level = %L where user_id = %L', 'Executive', u_seat))), 'kept');
    f := f || pg_temp.b85_eq('e raise the organisation''s', pg_temp.b85_kept(pg_temp.b85_try(format(
      'update public.organisations set seat_level = %L where id = %L', 'Executive', org1))), 'kept');

    -- e: an organisation's admin can't seat themselves, nor change anyone's seat (a seat gives a level now)
    perform pg_temp.b85_admin();
    insert into public.organisation_admins (organisation_id, user_id) values (org1, u_free);
    perform pg_temp.b85_as(u_free);
    perform pg_temp.b85_try(format('insert into public.organisation_members (organisation_id, user_id, has_seat, seat_level) values (%L, %L, true, %L)', org1, u_free, 'executive'));
    f := f || pg_temp.b85_eq('e an admin''s own new membership has no seat',
      (select coalesce(bool_or(has_seat)::text, 'none') from public.organisation_members where user_id = u_free), 'false');
    f := f || pg_temp.b85_eq('e an admin raises a seat', pg_temp.b85_kept(pg_temp.b85_try(format(
      'update public.organisation_members set seat_level = %L where user_id = %L', 'Executive', u_seat))), 'kept');
    f := f || pg_temp.b85_eq('e an admin gives a seat', pg_temp.b85_kept(pg_temp.b85_try(format(
      'update public.organisation_members set has_seat = true where user_id = %L', u_free))), 'kept');
    perform pg_temp.b85_admin();
    delete from public.organisation_members where user_id = u_free;
    delete from public.organisation_admins where user_id = u_free;

    -- f: a person whose claims say service_role, but whose database role is still authenticated
    perform set_config('request.jwt.claims', json_build_object('sub', u_free, 'role', 'service_role')::text, true);
    perform set_config('role', 'authenticated', true);
    f := f || pg_temp.b85_eq('f a forged server question', pg_temp.b85_try(format('select public.portal_level_of(%L)', u_cl)), 'refused');
    f := f || pg_temp.b85_eq('f a forged plan', pg_temp.b85_kept(pg_temp.b85_try(format(
      'insert into public.portal_subscriptions (user_id, level, source, status) values (%L, %L, %L, %L)', u_free, 'executive', 'self', 'active'))), 'kept');
    perform pg_temp.b85_admin();

    -- g
    f := f || pg_temp.b85_eq('g free stays Free', pg_temp.b85_level(u_free), 'free/free');
    f := f || pg_temp.b85_eq('g the client stays on the agreement''s', pg_temp.b85_level(u_cl), 'individual/coaching');
    f := f || pg_temp.b85_eq('g the seat stays', pg_temp.b85_level(u_seat), 'individual/organisation');
    f := f || pg_temp.b85_eq('g the ended client stays Free', pg_temp.b85_level(u_was), 'free/free');
    f := f || pg_temp.b85_eq('g the other''s plan stays theirs and cancelled',
      (select user_id::text || '/' || status from public.portal_subscriptions where stripe_subscription_id = 'sub_b85other'), u_other::text || '/cancelled');
    select count(*) into n from public.portal_subscriptions where user_id in (u_free, u_cl, u_seat, u_was);
    f := f || pg_temp.b85_eq('g no plan row was made', n::text, '0');

    raise exception 'undo' using errcode = 'P0085';
  exception when sqlstate 'P0085' then
    perform pg_temp.b85_admin();
  end;
  f := f || pg_temp.b85_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%-b85@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'085 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '085 BREAK-IT CHECKS PASSED';
end
$t$;

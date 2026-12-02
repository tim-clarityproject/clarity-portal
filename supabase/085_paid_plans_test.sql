-- =============================================================================
-- 085_paid_plans_test.sql
-- The checks for supabase/migrations/085_paid_plans.sql: who is on which level, and why. RUN ORDER: after 085. Dry run
-- only, on a local stand-in or the test project; NEVER on live (it makes invented accounts, though everything it makes
-- is undone at the end).
--
-- WHAT IT CHECKS
--   a  someone with nothing is Free
--   b  their own plan: active, cancelling before its end, past due inside 7 days give its level; past due after 7 days,
--      cancelled, incomplete, unpaid and a cancelling plan whose period ended give Free
--   c  a coaching client: Executive with no agreement, nothing once their agreement has ended, the agreement's level when it names one, nothing from coaching
--      when the agreement leaves the portal out; an ended coach link gives nothing
--   d  an organisation seat: the seat's level, else the organisation's, else Executive; an unconfirmed or ended
--      membership, or one without a seat, gives nothing
--   e  a coach is Executive; a Health Check partner isn't
--   f  the highest level wins, and its source says where it comes from
--   g  the new statuses and columns take only what Stripe gives
--   h  portal_level_of answers the server about one person
-- It ends with 085 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.t85_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.t85_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.t85_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.t85_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- One person's level and source, as they see it.
create or replace function pg_temp.t85_level(p uuid) returns text language plpgsql as $f$
declare r jsonb;
begin
  perform pg_temp.t85_as(p);
  r := public.my_portal_level();
  perform pg_temp.t85_admin();
  return (r->>'level') || '/' || (r->>'source');
end $f$;
create or replace function pg_temp.t85_refused(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'allowed';
exception when others then
  return 'refused';
end $f$;

do $t$
declare
  f text[] := '{}';
  u_free uuid := gen_random_uuid(); u_ind uuid := gen_random_uuid(); u_due uuid := gen_random_uuid(); u_late uuid := gen_random_uuid();
  u_canc uuid := gen_random_uuid(); u_gone uuid := gen_random_uuid(); u_inc uuid := gen_random_uuid(); u_unp uuid := gen_random_uuid();
  u_ended uuid := gen_random_uuid(); u_cl uuid := gen_random_uuid(); u_cli uuid := gen_random_uuid(); u_clno uuid := gen_random_uuid();
  u_clend uuid := gen_random_uuid(); u_seat uuid := gen_random_uuid(); u_seati uuid := gen_random_uuid(); u_seatx uuid := gen_random_uuid();
  u_coach uuid := gen_random_uuid(); u_part uuid := gen_random_uuid(); u_both uuid := gen_random_uuid();
  coach_c uuid; part_c uuid; prof uuid; agr uuid; org1 uuid; org2 uuid;
  r jsonb;
begin
  begin
    perform pg_temp.t85_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at)
    select id, 'p' || n || '-t85@example.invalid', 'authenticated', 'authenticated', now()
      from unnest(array[u_free, u_ind, u_due, u_late, u_canc, u_gone, u_inc, u_unp, u_ended, u_cl, u_cli, u_clno, u_clend, u_seat,
                        u_seati, u_seatx, u_coach, u_part, u_both]) with ordinality as x(id, n);
    insert into public.coaches (user_id, role, display_first_name) values (u_coach, 'coach', 'Cora') returning id into coach_c;
    insert into public.coaches (user_id, role, display_first_name) values (u_part, 'partner', 'Pat') returning id into part_c;

    -- a
    f := f || pg_temp.t85_eq('a nothing is Free', pg_temp.t85_level(u_free), 'free/free');

    -- b
    insert into public.portal_subscriptions (user_id, level, source, stripe_subscription_id, status, billing_interval, current_period_end, payment_failed_at, created_at) values
      (u_ind, 'individual', 'self', 'sub_t85ind', 'active', 'month', now() + interval '20 days', null, now()),
      (u_due, 'executive', 'self', 'sub_t85due', 'past_due', 'year', now() + interval '2 days', now() - interval '3 days', now()),
      (u_late, 'executive', 'self', 'sub_t85late', 'past_due', 'month', now() - interval '6 days', now() - interval '8 days', now()),
      (u_canc, 'individual', 'self', 'sub_t85canc', 'cancelling', 'month', now() + interval '9 days', null, now()),
      (u_gone, 'executive', 'self', 'sub_t85gone', 'cancelled', 'month', now() - interval '1 day', null, now()),
      (u_inc, 'executive', 'self', 'sub_t85inc', 'incomplete', 'month', null, null, now()),
      (u_unp, 'individual', 'self', 'sub_t85unp', 'unpaid', 'month', now() - interval '3 days', now() - interval '20 days', now()),
      (u_ended, 'executive', 'self', 'sub_t85ended', 'cancelling', 'month', now() - interval '3 days', null, now());
    f := f || pg_temp.t85_eq('b active', pg_temp.t85_level(u_ind), 'individual/self');
    f := f || pg_temp.t85_eq('b past due inside 7 days', pg_temp.t85_level(u_due), 'executive/self');
    f := f || pg_temp.t85_eq('b past due after 7 days', pg_temp.t85_level(u_late), 'free/free');
    f := f || pg_temp.t85_eq('b cancelling before its end', pg_temp.t85_level(u_canc), 'individual/self');
    f := f || pg_temp.t85_eq('b cancelled', pg_temp.t85_level(u_gone), 'free/free');
    f := f || pg_temp.t85_eq('b incomplete', pg_temp.t85_level(u_inc), 'free/free');
    f := f || pg_temp.t85_eq('b unpaid', pg_temp.t85_level(u_unp), 'free/free');
    f := f || pg_temp.t85_eq('b cancelling, its period over', pg_temp.t85_level(u_ended), 'free/free');
    perform pg_temp.t85_as(u_due);
    r := public.my_portal_level();
    perform pg_temp.t85_admin();
    f := f || pg_temp.t85_eq('b the grace day is said', ((r->'own'->>'graceUntil')::timestamptz > now() + interval '3 days')::text, 'true');
    f := f || pg_temp.t85_eq('b the interval is said', r->'own'->>'interval', 'year');
    perform pg_temp.t85_as(u_late);
    r := public.my_portal_level();
    perform pg_temp.t85_admin();
    f := f || pg_temp.t85_eq('b a lapsed plan still says what it was', r->'own'->>'status', 'past_due');
    f := f || pg_temp.t85_eq('b and that it gives nothing', r->'own'->>'gives', 'false');

    -- c
    insert into public.coach_clients (client_id, coach_id) values (u_cl, coach_c), (u_cli, coach_c), (u_clno, coach_c), (u_both, coach_c);
    insert into public.coach_clients (client_id, coach_id, started_at, ended_at) values (u_clend, coach_c, now() - interval '30 days', now() - interval '1 day');
    f := f || pg_temp.t85_eq('c a client with no agreement is Executive', pg_temp.t85_level(u_cl), 'executive/coaching');
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (coach_id, user_id, name) values (coach_c, u_cli, 'Ivy') returning id into prof;
    insert into public.agreements (coach_id, kind, profile_id, status) values (coach_c, 'coaching', prof, 'sent') returning id into agr;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, sent_at, terms) values (agr, coach_c, 1, 'sent', now(), '{"level": "Individual"}');
    f := f || pg_temp.t85_eq('c the agreement''s level', pg_temp.t85_level(u_cli), 'individual/coaching');
    insert into public.client_profiles (coach_id, user_id, name) values (coach_c, u_clno, 'Noel') returning id into prof;
    insert into public.agreements (coach_id, kind, profile_id, status) values (coach_c, 'coaching', prof, 'sent') returning id into agr;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, sent_at, terms) values (agr, coach_c, 1, 'sent', now(), '{"level": "Executive", "portal": false}');
    perform set_config('clarity.linking', '', true);
    f := f || pg_temp.t85_eq('c the portal left out', pg_temp.t85_level(u_clno), 'free/free');
    perform pg_temp.t85_as(u_clno);
    f := f || pg_temp.t85_eq('c and not counted as coached', (public.my_portal_level()->>'coached'), 'false');
    perform pg_temp.t85_admin();
    f := f || pg_temp.t85_eq('c an ended coach link', pg_temp.t85_level(u_clend), 'free/free');
    -- An agreement that has ended, with none signed or sent since, gives nothing from coaching (the break-it tester).
    update public.agreements set status = 'ended' where profile_id in (select id from public.client_profiles where user_id = u_cli);
    f := f || pg_temp.t85_eq('c an ended agreement gives nothing', pg_temp.t85_level(u_cli), 'free/free');
    update public.agreements set status = 'sent' where profile_id in (select id from public.client_profiles where user_id = u_cli);

    -- d
    insert into public.organisations (name, seat_level) values ('T85 One', null) returning id into org1;
    insert into public.organisations (name, seat_level) values ('T85 Two', 'Individual') returning id into org2;
    insert into public.organisation_members (organisation_id, user_id, has_seat, confirmed_at) values (org1, u_seat, true, now());
    insert into public.organisation_members (organisation_id, user_id, has_seat, confirmed_at) values (org2, u_seati, true, now());
    insert into public.organisation_members (organisation_id, user_id, has_seat, confirmed_at) values (org1, u_seatx, true, null);
    f := f || pg_temp.t85_eq('d a seat is Executive', pg_temp.t85_level(u_seat), 'executive/organisation');
    f := f || pg_temp.t85_eq('d the organisation''s level', pg_temp.t85_level(u_seati), 'individual/organisation');
    f := f || pg_temp.t85_eq('d unconfirmed gives nothing', pg_temp.t85_level(u_seatx), 'free/free');
    update public.organisation_members set seat_level = 'Executive' where user_id = u_seati;
    f := f || pg_temp.t85_eq('d the seat''s own level first', pg_temp.t85_level(u_seati), 'executive/organisation');
    update public.organisation_members set has_seat = false where user_id = u_seat;
    f := f || pg_temp.t85_eq('d no seat gives nothing', pg_temp.t85_level(u_seat), 'free/free');

    -- e
    f := f || pg_temp.t85_eq('e a coach', pg_temp.t85_level(u_coach), 'executive/coach');
    f := f || pg_temp.t85_eq('e a partner', pg_temp.t85_level(u_part), 'free/free');

    -- f: a coaching client who also has an older plan of their own is on coaching's level
    insert into public.portal_subscriptions (user_id, level, source, stripe_subscription_id, status) values (u_both, 'individual', 'self', 'sub_t85both', 'active');
    f := f || pg_temp.t85_eq('f the highest wins', pg_temp.t85_level(u_both), 'executive/coaching');
    update public.portal_subscriptions set level = 'individual' where user_id = u_cli;
    insert into public.portal_subscriptions (user_id, level, source, stripe_subscription_id, status) values (u_cli, 'executive', 'self', 'sub_t85cli', 'active');
    f := f || pg_temp.t85_eq('f own Executive over coaching''s Individual', pg_temp.t85_level(u_cli), 'executive/self');

    -- g
    f := f || pg_temp.t85_eq('g a made-up status', pg_temp.t85_refused(format('update public.portal_subscriptions set status = %L where user_id = %L', 'free_forever', u_ind)), 'refused');
    f := f || pg_temp.t85_eq('g a made-up interval', pg_temp.t85_refused(format('update public.portal_subscriptions set billing_interval = %L where user_id = %L', 'week', u_ind)), 'refused');
    f := f || pg_temp.t85_eq('g a customer id', pg_temp.t85_refused(format('insert into public.portal_customers (user_id, stripe_customer_id) values (%L, %L)', u_ind, 'not-a-customer')), 'refused');
    f := f || pg_temp.t85_eq('g a real-shaped one', pg_temp.t85_refused(format('insert into public.portal_customers (user_id, stripe_customer_id) values (%L, %L)', u_ind, 'cus_T85abc')), 'allowed');
    f := f || pg_temp.t85_eq('g one each', pg_temp.t85_refused(format('insert into public.portal_customers (user_id, stripe_customer_id) values (%L, %L)', u_ind, 'cus_T85def')), 'refused');

    -- h
    perform pg_temp.t85_server();
    r := public.portal_level_of(u_ind);
    perform pg_temp.t85_admin();
    f := f || pg_temp.t85_eq('h the server asks about one person', r->>'level', 'individual');

    raise exception 'undo' using errcode = 'P0085';
  exception when sqlstate 'P0085' then
    perform pg_temp.t85_admin();
  end;
  f := f || pg_temp.t85_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%-t85@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'085 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '085 CHECKS PASSED';
end
$t$;

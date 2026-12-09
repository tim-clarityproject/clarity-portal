-- =============================================================================
-- 148_opening_round_and_lead_signs_test.sql
-- Checks supabase/migrations/148_opening_round_and_lead_signs.sql. RUN ORDER: after 148 (twice is fine). Dry run only,
-- on a local stand-in. Everything it makes is undone at the end. Nothing is sent.
--
-- WHAT IT CHECKS (invented people)
--   a  coach_opening: an active coach gets their own row and a first screen in one answer
--   b  a Health Check partner gets their row and no screen, never a refusal
--   c  someone who isn't a coach gets nothing, never a refusal
--   d  a lead's quote record signed: the lead is won (Won stage, won_at, won_profile_id), its next step gone, a Won line
--   e  a cold lead whose record is signed is warmed and won
--   f  a lead already won, another coach's lead, and a draft or sent agreement are left alone
--   g  coach_lead_relink sets a booking's lead back for the coach's own lead only, and never another coach's booking
--   h  148 is recorded
-- It ends with 148 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.n_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
declare sid uuid := gen_random_uuid();
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  if to_regclass('auth.sessions') is not null and p is not null then
    begin
      execute 'insert into auth.sessions (id, user_id, created_at, updated_at) values ($1, $2, $3, $3)' using sid, p, now();
    exception when others then
      null;
    end;
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal,
    'amr', json_build_array(json_build_object('method', 'password', 'timestamp', floor(extract(epoch from now()))::bigint)),
    'iat', floor(extract(epoch from now()))::bigint, 'session_id', sid)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.n_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.n_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.n_try(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ran';
exception when others then
  return 'error ' || sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid(); u3 uuid := gen_random_uuid(); u4 uuid := gen_random_uuid();
  c1 uuid; c2 uuid; c3 uuid;
  won1 uuid; first1 uuid;
  p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); p3 uuid := gen_random_uuid(); p4 uuid := gen_random_uuid(); p9 uuid := gen_random_uuid();
  l1 uuid := gen_random_uuid(); l2 uuid := gen_random_uuid(); l3 uuid := gen_random_uuid(); l4 uuid := gen_random_uuid(); l9 uuid := gen_random_uuid();
  a1 uuid; a2 uuid; a3 uuid; a4 uuid; a9 uuid;
  b1 uuid := gen_random_uuid(); b9 uuid := gen_random_uuid();
  j jsonb;
begin
  begin
    perform pg_temp.n_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (u1, 'open-148-one@example.invalid', 'authenticated', 'authenticated', now()),
      (u2, 'open-148-two@example.invalid', 'authenticated', 'authenticated', now()),
      (u3, 'open-148-partner@example.invalid', 'authenticated', 'authenticated', now()),
      (u4, 'open-148-nobody@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name) values (u1, 'coach', 'Nia', 'Nia Invented') returning id into c1;
    insert into public.coaches (user_id, role, display_first_name, full_name) values (u2, 'coach', 'Oli', 'Oli Invented') returning id into c2;
    begin
      insert into public.coaches (user_id, role, display_first_name, full_name) values (u3, 'partner', 'Pia', 'Pia Invented') returning id into c3;
    exception when others then
      c3 := null;
    end;
    -- 052's first insert of a coach's lead makes their stages; make sure Nia has a Won stage and a first one.
    insert into public.client_profiles (id, coach_id, name, email) values
      (p1, c1, 'Amara Invented', 'amara-148@example.invalid'), (p2, c1, 'Bram Invented', 'bram-148@example.invalid'),
      (p3, c1, 'Cleo Invented', 'cleo-148@example.invalid'), (p4, c1, 'Dov Invented', 'dov-148@example.invalid'),
      (p9, c2, 'Ezra Invented', 'ezra-148@example.invalid');
    if not exists (select 1 from public.coach_lead_stages where coach_id = c1 and is_won) then
      insert into public.coach_lead_stages (coach_id, name, likelihood, position, is_won) values (c1, 'Won 148', 100, 1000000, true);
    end if;
    if not exists (select 1 from public.coach_lead_stages where coach_id = c1 and not is_won) then
      insert into public.coach_lead_stages (coach_id, name, likelihood, position) values (c1, 'New 148', 10, 0);
    end if;
    if not exists (select 1 from public.coach_lead_stages where coach_id = c2 and not is_won) then
      insert into public.coach_lead_stages (coach_id, name, likelihood, position) values (c2, 'New 148', 10, 0);
    end if;
    select id into won1 from public.coach_lead_stages where coach_id = c1 and is_won;
    select id into first1 from public.coach_lead_stages where coach_id = c1 and not is_won order by position limit 1;
    insert into public.coach_leads (id, coach_id, name, email, stage_id, quote_profile_id, next_step, next_step_on) values
      (l1, c1, 'Amara Invented', 'amara-148@example.invalid', first1, p1, 'Send the agreement', current_date + 2);
    insert into public.coach_leads (id, coach_id, name, email, stage_id, quote_profile_id, cold_at, cold_reason) values
      (l2, c1, 'Bram Invented', 'bram-148@example.invalid', first1, p2, now(), 'quiet');
    insert into public.coach_leads (id, coach_id, name, email, stage_id, quote_profile_id) values
      (l3, c1, 'Cleo Invented', 'cleo-148@example.invalid', first1, p3), (l4, c1, 'Dov Invented', 'dov-148@example.invalid', first1, p4);
    insert into public.coach_leads (id, coach_id, name, email, quote_profile_id) values (l9, c2, 'Ezra Invented', 'ezra-148@example.invalid', p9);
    update public.coach_leads set won_at = now() - interval '2 days', won_profile_id = p3, stage_id = won1 where id = l3;
    insert into public.agreements (coach_id, profile_id) values (c1, p1) returning id into a1;
    insert into public.agreements (coach_id, profile_id) values (c1, p2) returning id into a2;
    insert into public.agreements (coach_id, profile_id) values (c1, p3) returning id into a3;
    insert into public.agreements (coach_id, profile_id) values (c1, p4) returning id into a4;
    insert into public.agreements (coach_id, profile_id) values (c2, p9) returning id into a9;

    -- a, b, c: the opening
    perform pg_temp.n_as(u1);
    j := public.coach_opening('clients', now() - interval '7 days', now() + interval '30 days', current_date, now() - interval '42 days', '{}');
    f := f || pg_temp.n_eq('a the coach row', j -> 'coach' ->> 'id', c1::text);
    f := f || pg_temp.n_eq('a a screen', (jsonb_typeof(j -> 'screen') = 'object' or j ->> 'screen_error' is not null)::text, 'true');
    f := f || pg_temp.n_eq('a the screen is 063''s, when it can be made', coalesce((j ->> 'screen_error'), (j -> 'screen' ? 'start')::text), 'true');
    if c3 is not null then
      perform pg_temp.n_as(u3);
      f := f || pg_temp.n_eq('b a partner, no refusal', pg_temp.n_try($q$select public.coach_opening('clients', now(), now() + interval '1 day', current_date, now(), '{}')$q$), 'ran');
      j := public.coach_opening('clients', now(), now() + interval '1 day', current_date, now(), '{}');
      f := f || pg_temp.n_eq('b a partner, no screen', (j -> 'screen' = 'null'::jsonb)::text, 'true');
      f := f || pg_temp.n_eq('b a partner, their role', j -> 'coach' ->> 'role', 'partner');
    end if;
    perform pg_temp.n_as(u4);
    j := public.coach_opening('clients', now(), now() + interval '1 day', current_date, now(), '{}');
    f := f || pg_temp.n_eq('c not a coach: nothing', concat_ws(':', j -> 'coach' = 'null'::jsonb, j -> 'screen' = 'null'::jsonb), 't:t');

    -- d, e, f: signing
    perform pg_temp.n_admin();
    perform set_config('session_replication_role', 'replica', true); -- 061's signing guards need the whole signing record; the status alone is checked here
    update public.agreements set status = 'sent' where id in (a1, a2, a3, a4, a9);
    perform set_config('session_replication_role', 'origin', true);
    f := f || pg_temp.n_eq('f sent leaves the lead a lead', (select (won_at is null)::text from public.coach_leads where id = l4), 'true');
    update public.agreements set status = 'signed' where id in (a1, a2, a3, a9);
    f := f || pg_temp.n_eq('d won', (select concat_ws(':', won_at is not null, won_profile_id = p1, stage_id = won1, next_step is null, next_step_on is null) from public.coach_leads where id = l1), 't:t:t:t:t');
    f := f || pg_temp.n_eq('d a Won line', (select count(*)::text from public.coach_lead_events where lead_id = l1 and kind = 'won' and data ->> 'by' = 'signing'), '1');
    f := f || pg_temp.n_eq('e cold, then won', (select concat_ws(':', won_at is not null, cold_at is null, cold_reason is null) from public.coach_leads where id = l2), 't:t:t');
    f := f || pg_temp.n_eq('f already won: as it was', (select concat_ws(':', won_at < now() - interval '1 day', (select count(*) from public.coach_lead_events where lead_id = l3)) from public.coach_leads where id = l3), 't:0');
    f := f || pg_temp.n_eq('f a draft or sent agreement: still a lead', (select (won_at is null)::text from public.coach_leads where id = l4), 'true');
    f := f || pg_temp.n_eq('f another coach''s lead: won by their own signing only', (select (won_profile_id = p9)::text from public.coach_leads where id = l9), 'true');
    update public.agreements set status = 'signed' where id = a1;
    f := f || pg_temp.n_eq('d once', (select count(*)::text from public.coach_lead_events where lead_id = l1 and kind = 'won'), '1');

    -- g: relink
    insert into public.coach_bookings (id, coach_id, lead_id, name, email, time_zone, starts_at, ends_at)
      values (b1, c1, null, 'Dov Invented', 'dov-148@example.invalid', 'Europe/London', now() + interval '1 day', now() + interval '1 day 30 minutes');
    insert into public.coach_bookings (id, coach_id, lead_id, name, email, time_zone, starts_at, ends_at)
      values (b9, c2, null, 'Ezra Invented', 'ezra-148@example.invalid', 'Europe/London', now() + interval '1 day', now() + interval '1 day 30 minutes');
    perform pg_temp.n_as(u1);
    f := f || pg_temp.n_eq('g own booking linked back', public.coach_lead_relink(l4, array[b1, b9])::text, '1');
    perform pg_temp.n_admin();
    f := f || pg_temp.n_eq('g linked', (select lead_id::text from public.coach_bookings where id = b1), l4::text);
    f := f || pg_temp.n_eq('g never another coach''s booking', (select (lead_id is null)::text from public.coach_bookings where id = b9), 'true');
    perform pg_temp.n_as(u1);
    f := f || pg_temp.n_eq('g never to another coach''s lead', public.coach_lead_relink(l9, array[b9])::text, '0');

    raise exception 'undo' using errcode = 'P0148';
  exception when sqlstate 'P0148' then
    perform pg_temp.n_admin();
  end;
  f := f || pg_temp.n_eq('h 148 is recorded', (select count(*)::text from public.migration_log where number = 148), '1');
  f := f || pg_temp.n_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'open-148-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'148 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '148 CHECKS PASSED';
end
$t$;

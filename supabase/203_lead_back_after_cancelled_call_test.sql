-- =============================================================================
-- 203_lead_back_after_cancelled_call_test.sql
-- Checks supabase/migrations/203_lead_back_after_cancelled_call.sql. RUN ORDER: after 203 (twice is fine). Dry run only,
-- on a local stand-in. Everything it makes is undone at the end. Nothing is sent.
--
-- WHAT IT CHECKS (invented people)
--   a  S37-3: Saoirse books her Discovery call by the page (New to Call booked); the coach cancels it (the call's row
--      deleted, as "Cancel the call" does): she goes back to New, "Call cancelled <the call's day>" with "Back to New."
--      on her record, and the next step goes (138)
--   b  a lead with a second call still booked stays in Call booked when one is cancelled; the record still says so
--   c  a lead the coach moved on since (Proposal sent) stays there when the call is cancelled
--   d  a lead that started in Call booked (nothing to go back to) stays; a won lead is never touched
--   e  booking still moves a New lead to Call booked (138 unchanged)
--   f  203 is recorded
-- It ends with 203 CHECKS PASSED, or stops with FAILED.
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
  u1 uuid := gen_random_uuid();
  c1 uuid;
  s_new uuid := gen_random_uuid(); s_call uuid := gen_random_uuid(); s_prop uuid := gen_random_uuid(); s_won uuid := gen_random_uuid();
  l1 uuid := gen_random_uuid(); l2 uuid := gen_random_uuid(); l3 uuid := gen_random_uuid(); l4 uuid := gen_random_uuid(); l5 uuid := gen_random_uuid();
  i1 uuid := gen_random_uuid(); i2 uuid := gen_random_uuid(); i2b uuid := gen_random_uuid(); i3 uuid := gen_random_uuid(); i4 uuid := gen_random_uuid(); i5 uuid := gen_random_uuid();
  b1 uuid := gen_random_uuid(); b2 uuid := gen_random_uuid(); b2b uuid := gen_random_uuid(); b3 uuid := gen_random_uuid(); b4 uuid := gen_random_uuid(); b5 uuid := gen_random_uuid();
  t timestamptz := date_trunc('day', now()) + interval '3 days' + interval '10 hours';
  w text;
begin
  w := 'Call cancelled ' || to_char((t at time zone 'Europe/London')::date, 'Dy FMDD Mon')
       || case when extract(year from (t at time zone 'Europe/London')::date) <> extract(year from (now() at time zone 'Europe/London')::date) then ' ' || to_char((t at time zone 'Europe/London')::date, 'YYYY') else '' end;
  begin
    perform pg_temp.n_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (u1, 'lead-203-one@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name) values (u1, 'coach', 'Nia', 'Nia Invented') returning id into c1;
    insert into public.coach_settings (coach_id, time_zone) values (c1, 'Europe/London') on conflict (coach_id) do update set time_zone = 'Europe/London';
    insert into public.coach_lead_stages (id, coach_id, name, position, is_won, likelihood) values
      (s_new, c1, 'New', 0, false, 10), (s_call, c1, 'Call booked', 1, false, 25), (s_prop, c1, 'Proposal sent', 2, false, 50), (s_won, c1, 'Won', 9, true, 100);

    -- a, e
    insert into public.coach_leads (id, coach_id, name, email, source) values (l1, c1, 'Saoirse Byrne', 'saoirse-203@example.invalid', 'chemistry_page');
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone) values (i1, c1, 'chemistry', 'Discovery call: Saoirse', t, t + interval '30 minutes', 'Europe/London');
    insert into public.coach_bookings (id, coach_id, item_id, lead_id, name, email, time_zone, starts_at, ends_at, source)
    values (b1, c1, i1, l1, 'Saoirse Byrne', 'saoirse-203@example.invalid', 'Europe/London', t, t + interval '30 minutes', 'page');
    f := f || pg_temp.n_eq('e Call booked', (select stage_id::text from public.coach_leads where id = l1), s_call::text);
    delete from public.coach_cal_items where id = i1;
    f := f || pg_temp.n_eq('a booking cancelled', (select status from public.coach_bookings where id = b1), 'cancelled');
    f := f || pg_temp.n_eq('a back to New', (select stage_id::text from public.coach_leads where id = l1), s_new::text);
    f := f || pg_temp.n_eq('a the record', (select concat_ws('|', title, detail) from public.coach_lead_events where lead_id = l1 and kind = 'stage' and data ->> 'cancelled' = 'true'), w || '|Back to New.');
    f := f || pg_temp.n_eq('a the record''s move', (select concat_ws('|', data ->> 'from', data ->> 'to', data ->> 'from_name') from public.coach_lead_events where lead_id = l1 and data ->> 'cancelled' = 'true'), concat_ws('|', s_call, s_new, 'Call booked'));
    f := f || pg_temp.n_eq('a next step gone', (select coalesce(next_step, 'none') from public.coach_leads where id = l1), 'none');
    -- the same cancel again changes nothing more
    update public.coach_bookings set status = 'cancelled' where id = b1;
    f := f || pg_temp.n_eq('a one record', (select count(*)::text from public.coach_lead_events where lead_id = l1 and data ->> 'cancelled' = 'true'), '1');

    -- b
    insert into public.coach_leads (id, coach_id, name) values (l2, c1, 'Wren Halloway');
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone) values
      (i2, c1, 'chemistry', 'Discovery call: Wren', t, t + interval '30 minutes', 'Europe/London'),
      (i2b, c1, 'chemistry', 'Discovery call: Wren', t + interval '2 days', t + interval '2 days 30 minutes', 'Europe/London');
    insert into public.coach_bookings (id, coach_id, item_id, lead_id, name, time_zone, starts_at, ends_at, source) values
      (b2, c1, i2, l2, 'Wren Halloway', 'Europe/London', t, t + interval '30 minutes', 'page'),
      (b2b, c1, i2b, l2, 'Wren Halloway', 'Europe/London', t + interval '2 days', t + interval '2 days 30 minutes', 'link');
    delete from public.coach_cal_items where id = i2;
    f := f || pg_temp.n_eq('b another call: stays', (select stage_id::text from public.coach_leads where id = l2), s_call::text);
    f := f || pg_temp.n_eq('b recorded, no move', (select concat_ws('|', title, coalesce(detail, 'none')) from public.coach_lead_events where lead_id = l2 and data ->> 'cancelled' = 'true'), w || '|none');

    -- c
    insert into public.coach_leads (id, coach_id, name) values (l3, c1, 'Imani Okafor');
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone) values (i3, c1, 'chemistry', 'Discovery call: Imani', t, t + interval '30 minutes', 'Europe/London');
    insert into public.coach_bookings (id, coach_id, item_id, lead_id, name, time_zone, starts_at, ends_at, source) values (b3, c1, i3, l3, 'Imani Okafor', 'Europe/London', t, t + interval '30 minutes', 'page');
    update public.coach_leads set stage_id = s_prop where id = l3;
    delete from public.coach_cal_items where id = i3;
    f := f || pg_temp.n_eq('c moved on: stays', (select stage_id::text from public.coach_leads where id = l3), s_prop::text);

    -- d
    insert into public.coach_leads (id, coach_id, name, stage_id) values (l4, c1, 'Tobin Ashgrove', s_call);
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone) values (i4, c1, 'chemistry', 'Discovery call: Tobin', t, t + interval '30 minutes', 'Europe/London');
    insert into public.coach_bookings (id, coach_id, item_id, lead_id, name, time_zone, starts_at, ends_at, source) values (b4, c1, i4, l4, 'Tobin Ashgrove', 'Europe/London', t, t + interval '30 minutes', 'page');
    delete from public.coach_cal_items where id = i4;
    f := f || pg_temp.n_eq('d nothing to go back to', (select stage_id::text from public.coach_leads where id = l4), s_call::text);
    insert into public.coach_leads (id, coach_id, name) values (l5, c1, 'Ottilie Marsh');
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone) values (i5, c1, 'chemistry', 'Discovery call: Ottilie', t, t + interval '30 minutes', 'Europe/London');
    insert into public.coach_bookings (id, coach_id, item_id, lead_id, name, time_zone, starts_at, ends_at, source) values (b5, c1, i5, l5, 'Ottilie Marsh', 'Europe/London', t, t + interval '30 minutes', 'page');
    update public.coach_leads set won_at = now() where id = l5;
    delete from public.coach_cal_items where id = i5;
    f := f || pg_temp.n_eq('d won untouched', (select concat_ws('|', (stage_id = s_call)::text, (select count(*) from public.coach_lead_events e where e.lead_id = l5 and e.data ->> 'cancelled' = 'true')) from public.coach_leads where id = l5), 'true|0');

    raise exception 'undo' using errcode = 'P0203';
  exception when sqlstate 'P0203' then
    perform pg_temp.n_admin();
  end;
  f := f || pg_temp.n_eq('f 203 is recorded', (select count(*)::text from public.migration_log where number = 203), '1');
  f := f || pg_temp.n_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'lead-203-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'203 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '203 CHECKS PASSED';
end
$t$;

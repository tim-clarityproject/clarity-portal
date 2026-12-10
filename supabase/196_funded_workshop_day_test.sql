-- =============================================================================
-- 196_funded_workshop_day_test.sql
-- Checks supabase/migrations/196_funded_workshop_day.sql. RUN ORDER: after 196 (twice is fine). Dry run only, on a local
-- stand-in or the test project. Everything it makes is undone at the end. Invented people only.
--
-- WHAT IT CHECKS (cycle 35, B473; Rowan Pryce, a coach in London; Marisol Vance's team-day workshop on Fri 22 Jan 2027,
-- in person, funded by Lakeshore Rowing Club, US$2,600 with a 50% deposit; Imogen Hartley's own workshop, self-funded)
--   a  _funded_oneoff: a workshop's day and place only; {} for terms with no workshop; a missing place left out
--   b  the funded person coached's view keeps the day and the place ...
--   c  ... and never the price, the deposit, the rest's day, how it's settled or the instalments, nor any money key
--   d  a self-funded client's view keeps every key of the workshop, as before
--   e  196 is recorded, and everything made is undone
-- It ends with 196 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f196_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  u uuid := gen_random_uuid();
  c uuid;
  p_club uuid := gen_random_uuid();
  p_self uuid := gen_random_uuid();
  a_club uuid; a_self uuid; v_club uuid; v_self uuid;
  w jsonb := '{"kind": "oneoff", "work": "Team day for the rowing squad", "oneoff": {"on": "2027-01-22", "place": "inperson", "settle": "after", "totalMinor": 260000, "depositMinor": 130000, "restOn": "2027-01-22", "instalments": null}, "currency": "USD", "totalMinor": 260000}'::jsonb;
  seen jsonb;
begin
  -- a: the helper on its own.
  f := f || pg_temp.f196_eq('a a workshop keeps its day and place only', public._funded_oneoff(w)::text, '{"oneoff": {"on": "2027-01-22", "place": "inperson"}}');
  f := f || pg_temp.f196_eq('a no workshop, nothing added', public._funded_oneoff('{"kind": "sessions", "totalMinor": 90000}'::jsonb)::text, '{}');
  f := f || pg_temp.f196_eq('a a workshop with no place yet', public._funded_oneoff('{"oneoff": {"on": "2027-01-22", "totalMinor": 5}}'::jsonb)::text, '{"oneoff": {"on": "2027-01-22"}}');
  f := f || pg_temp.f196_eq('a a oneoff that isn''t an object', public._funded_oneoff('{"oneoff": "x"}'::jsonb)::text, '{}');
  begin
    perform set_config('role', 'none', true);
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (u, 'rowan-196@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name, email)
      values (u, 'coach', 'Rowan', 'Rowan Pryce', 'hello.rowan-196@example.invalid') returning id into c;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (id, coach_id, name) values (p_club, c, 'Marisol Vance K196'), (p_self, c, 'Imogen Hartley K196');
    perform set_config('clarity.linking', '', true);
    insert into public.agreements (coach_id, profile_id) values (c, p_club) returning id into a_club;
    insert into public.agreements (coach_id, profile_id) values (c, p_self) returning id into a_self;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, funded_by, currency, fx_rate, fx_at, total_minor)
      values (a_club, c, 1, 'draft', w || '{"fundedBy": "Lakeshore Rowing Club"}'::jsonb, 'Lakeshore Rowing Club', 'USD', 1.27, now(), 260000) returning id into v_club;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, currency, fx_rate, fx_at, total_minor)
      values (a_self, c, 1, 'draft', w, 'USD', 1.27, now(), 260000) returning id into v_self;

    -- b and c: the person coached, funded by the club.
    seen := public._agreement_client_view(v_club);
    f := f || pg_temp.f196_eq('b the day', seen #>> '{terms,oneoff,on}', '2027-01-22');
    f := f || pg_temp.f196_eq('b the place', seen #>> '{terms,oneoff,place}', 'inperson');
    f := f || pg_temp.f196_eq('b what the work is', seen #>> '{terms,work}', 'Team day for the rowing squad');
    f := f || pg_temp.f196_eq('c the workshop holds only its day and place', (select string_agg(k, ',' order by k) from jsonb_object_keys(seen #> '{terms,oneoff}') k), 'on,place');
    f := f || pg_temp.f196_eq('c no money in the terms', ((seen -> 'terms') ? 'totalMinor' or (seen -> 'terms') ? 'currency')::text, 'false');
    f := f || pg_temp.f196_eq('c no total', seen ->> 'total_minor', null);
    f := f || pg_temp.f196_eq('c no currency', seen ->> 'currency', null);
    f := f || pg_temp.f196_eq('c no figure anywhere in the terms', ((seen -> 'terms')::text ~ '2600|1300')::text, 'false');

    -- d: a self-funded client reads it all, as before.
    seen := public._agreement_client_view(v_self);
    f := f || pg_temp.f196_eq('d self-funded keeps the whole workshop', (seen #> '{terms,oneoff}')::text, (w -> 'oneoff')::text);
    f := f || pg_temp.f196_eq('d and its total', seen ->> 'total_minor', '260000');

    raise exception 'undo' using errcode = 'P0196';
  exception
    when sqlstate 'P0196' then perform set_config('role', 'none', true);
  end;
  f := f || pg_temp.f196_eq('e 196 is recorded', (select count(*)::text from public.migration_log where number = 196), '1');
  f := f || pg_temp.f196_eq('e everything made is undone', (select count(*)::text from auth.users where email like '%-196@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'196 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '196 CHECKS PASSED';
end
$t$;

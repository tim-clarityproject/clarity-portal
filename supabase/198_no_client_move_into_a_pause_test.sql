-- =============================================================================
-- 198_no_client_move_into_a_pause_test.sql
-- Checks supabase/migrations/198_no_client_move_into_a_pause.sql. RUN ORDER: after 195 and 198 (twice is fine). Dry run
-- only, on a local stand-in (seed parts 5 and 6) or the test project, rolled back. Never on live.
--
-- WHAT IT CHECKS (an invented client with a signed coaching agreement who books when he likes, one session to come)
--   a  a pause running today (yesterday to 10 days on): my_session_move() and link_move() refuse a new time inside it with
--      'paused' and its last day, and the session stays where it was; link_pause() answers the pause
--   b  an open-ended pause: refused with 'paused', paused_to null; link_pause() answers it with no last day
--   c  a pause still to come (7 to 14 days on): a move into it is refused with 'paused'; link_pause() answers it (201, B527; today
--      isn't inside it); a move to a free time before it is made ('moved')
--   d  the coach can still move the session into the pause (the calendar's own edit of coach_sessions and its call)
--   e  link_pause() answers null for a token that isn't a link; anon may call it; the two move functions carry the pause
--      test; 198 is recorded
--   f  B491: _funded_oneoff() keeps a workshop's day, place and typed place (`where`), never its price or settling
-- It ends with 198 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  cl record;
  ag uuid;
  e uuid := gen_random_uuid();
  sess uuid := gen_random_uuid();
  item uuid := gen_random_uuid();
  coach_user uuid;
  zone text;
  today date;
  at0 timestamptz;
  inside timestamptz;
  free_before timestamptz;
  tok text;
  got jsonb;
  n integer;
begin
  select p.id, p.user_id, p.coach_id, p.name, a.id as agreement_id into cl
    from public.client_profiles p
    join public.coaches x on x.id = p.coach_id and x.active
    join public.agreements a on a.profile_id = p.id and a.kind = 'coaching' and a.status = 'signed'
   where p.user_id is not null and p.merged_into is null and p.status <> 'past' and p.email is not null
   order by p.created_at limit 1;
  if cl.id is null then raise exception '198 FAILED: the database has no client with a signed coaching agreement to check with.'; end if;
  ag := cl.agreement_id;
  select x.user_id into coach_user from public.coaches x where x.id = cl.coach_id;
  zone := public._cal_coach_zone(cl.coach_id);
  today := (now() at time zone zone)::date;
  at0 := ((today + 20)::text || ' 12:00')::timestamp at time zone zone;

  -- One engagement with no count; one session 20 days on (well past any cut-off), with its call; no pause yet.
  update public.engagements set status = 'ended' where profile_id = cl.id and status = 'active';
  insert into public.engagements (id, coach_id, profile_id, kind, status, default_minutes, session_lengths)
  values (e, cl.coach_id, cl.id, 'pay_as_you_go', 'active', 60, array[60]);
  delete from public.coach_sessions where profile_id = cl.id and starts_at > now();
  insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes)
  values (sess, cl.coach_id, cl.id, e, 'coaching', at0, 60);
  insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id)
  values (item, cl.coach_id, 'client_call', 'work', cl.name, at0, at0 + interval '1 hour', zone, 'zoom', cl.id, sess);
  update public.agreements set paused_from = null, paused_to = null, ending_on = null, ending_by = null where profile_id = cl.id and kind = 'coaching';
  tok := public.link_make_for(cl.coach_id, cl.id, 'session', sess) ->> 'token';
  if tok is null then raise exception '198 FAILED: no session link could be made.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', cl.user_id, 'role', 'authenticated')::text, true);

  -- a  a pause running today
  update public.agreements set paused_from = today - 1, paused_to = today + 10 where id = ag;
  inside := ((today + 5)::text || ' 12:00')::timestamp at time zone zone;
  perform set_config('role', 'authenticated', true); got := public.my_session_move(sess, inside, false); perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'paused' or got ->> 'paused_to' is distinct from (today + 10)::text then
    f := f || format('a my_session_move refuses a time inside the pause with paused, got %s', got);
  end if;
  perform set_config('role', 'authenticated', true); got := public.my_session_move(sess, inside, true); perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'paused' then f := f || format('a ... even when a late move is agreed, got %s', got); end if;
  perform set_config('role', 'anon', true); got := public.link_move(tok, inside, false); perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'paused' or got ->> 'paused_to' is distinct from (today + 10)::text then
    f := f || format('a link_move refuses a time inside the pause with paused, got %s', got);
  end if;
  if (select starts_at from public.coach_sessions where id = sess) is distinct from at0
     or (select starts_at from public.coach_cal_items where id = item) is distinct from at0 then
    f := f || text 'a the session and its call stay where they were';
  end if;
  if exists (select 1 from public.coach_sessions where profile_id = cl.id and starts_at = inside) then f := f || text 'a nothing is put inside the pause'; end if;
  perform set_config('role', 'anon', true); got := public.link_pause(tok); perform set_config('role', 'none', true);
  if got ->> 'from' is distinct from (today - 1)::text or got ->> 'to' is distinct from (today + 10)::text then
    f := f || format('a link_pause answers the running pause, got %s', got);
  end if;

  -- b  open-ended
  update public.agreements set paused_to = null where id = ag;
  perform set_config('role', 'authenticated', true); got := public.my_session_move(sess, inside, false); perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'paused' or jsonb_typeof(got -> 'paused_to') is distinct from 'null' then
    f := f || format('b an open-ended pause refuses with no last day, got %s', got);
  end if;
  perform set_config('role', 'anon', true); got := public.link_pause(tok); perform set_config('role', 'none', true);
  if got is null or jsonb_typeof(got -> 'to') is distinct from 'null' then f := f || format('b link_pause answers the open-ended pause, got %s', got); end if;

  -- c  a pause still to come
  update public.agreements set paused_from = today + 7, paused_to = today + 14 where id = ag;
  inside := ((today + 9)::text || ' 12:00')::timestamp at time zone zone;
  perform set_config('role', 'authenticated', true); got := public.my_session_move(sess, inside, false); perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'paused' then f := f || format('c a move into the pause to come is refused, got %s', got); end if;
  perform set_config('role', 'anon', true); got := public.link_move(tok, inside, false); perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'paused' then f := f || format('c link_move into the pause to come is refused, got %s', got); end if;
  perform set_config('role', 'anon', true); got := public.link_pause(tok); perform set_config('role', 'none', true);
  -- 201 (B527) made link_pause answer a pause still to come too (cycle 41, B594: this line expected null before 201).
  if got is null or (got ->> 'from')::date is distinct from today + 7 then f := f || format('c link_pause answers the pause to come (201), got %s', got); end if;
  perform set_config('role', 'authenticated', true);
  select min(t.starts_at) into free_before from public.my_booking_times(now(), now() + interval '28 days', 60) t
   where (t.starts_at at time zone zone)::date between today + 2 and today + 6;
  perform set_config('role', 'none', true);
  if free_before is null then
    f := f || text 'c a free time before the pause is offered to check with';
  else
    perform set_config('role', 'authenticated', true); got := public.my_session_move(sess, free_before, false); perform set_config('role', 'none', true);
    if got ->> 'status' is distinct from 'moved' then f := f || format('c a move to a free time before the pause is made, got %s', got); end if;
  end if;

  -- d  the coach moves it into the pause (the calendar's own edit, as moveSessionTo and a drag save it)
  inside := ((today + 10)::text || ' 12:00')::timestamp at time zone zone;
  perform set_config('request.jwt.claims', json_build_object('sub', coach_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  update public.coach_sessions set starts_at = inside where id = sess;
  get diagnostics n = row_count;
  update public.coach_cal_items set starts_at = inside, ends_at = inside + interval '1 hour' where session_id = sess;
  perform set_config('role', 'none', true);
  if n <> 1 or (select starts_at from public.coach_sessions where id = sess) is distinct from inside then
    f := f || format('d the coach can still move the session into the pause (%s rows)', n);
  end if;

  -- e
  perform set_config('role', 'anon', true); got := public.link_pause(repeat('0', 64)); perform set_config('role', 'none', true);
  if got is not null then f := f || format('e link_pause answers null for no link, got %s', got); end if;
  if not exists (select 1 from pg_proc where proname = 'my_session_move' and prosrc like '%_client_pause_at%') then f := f || text 'e my_session_move has the pause test'; end if;
  if not exists (select 1 from pg_proc where proname = 'link_move' and prosrc like '%_client_pause_at%') then f := f || text 'e link_move has the pause test'; end if;
  if not exists (select 1 from public.migration_log where number = 198) then f := f || text 'e 198 is recorded'; end if;

  -- f
  got := public._funded_oneoff('{"oneoff": {"on": "2027-02-04", "place": "inperson", "where": "Lakeshore Rowing Club, Chicago", "totalMinor": 480000, "settle": "before", "depositMinor": 100000}}'::jsonb);
  if got is distinct from '{"oneoff": {"on": "2027-02-04", "place": "inperson", "where": "Lakeshore Rowing Club, Chicago"}}'::jsonb then
    f := f || format('f _funded_oneoff keeps the day, place and typed place only, got %s', got);
  end if;
  got := public._funded_oneoff('{"oneoff": {"on": "2027-02-04", "place": "zoom", "totalMinor": 480000}}'::jsonb);
  if got is distinct from '{"oneoff": {"on": "2027-02-04", "place": "zoom"}}'::jsonb then f := f || format('f ... and leaves no empty where, got %s', got); end if;

  if cardinality(f) > 0 then raise exception '198 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '198 CHECKS PASSED';
end
$t$;

-- B485 (198, part 4): a booking fills an empty lead email, never one the lead has. Rolled back.
begin;
do $$
declare
  v_coach uuid := (select id from public.coaches order by created_at limit 1);
  v_empty uuid := gen_random_uuid();
  v_has uuid := gen_random_uuid();
  v_got text;
begin
  if not exists (select 1 from pg_trigger where tgname = 'coach_bookings_fill_lead_email') then
    raise exception 'B485: the trigger coach_bookings_fill_lead_email is missing';
  end if;
  insert into public.coach_leads (id, coach_id, name, email, source) values (v_empty, v_coach, 'Ilse Varga-Okafor', null, 'other');
  insert into public.coach_leads (id, coach_id, name, email, source) values (v_has, v_coach, 'Tomas Reinholt', 'tomas.typed@example.com', 'other');
  insert into public.coach_bookings (coach_id, lead_id, name, email, time_zone, starts_at, ends_at, source)
  values (v_coach, v_empty, 'Ilse Varga-Okafor', 'ilse.booked@example.com', 'America/Lima', now() + interval '20 days', now() + interval '20 days 30 minutes', 'link');
  select email into v_got from public.coach_leads where id = v_empty;
  if v_got is distinct from 'ilse.booked@example.com' then raise exception 'B485: an empty lead email was not filled (%).', v_got; end if;
  insert into public.coach_bookings (coach_id, lead_id, name, email, time_zone, starts_at, ends_at, source)
  values (v_coach, v_has, 'Tomas Reinholt', 'other@example.com', 'Europe/London', now() + interval '21 days', now() + interval '21 days 30 minutes', 'link');
  select email into v_got from public.coach_leads where id = v_has;
  if v_got is distinct from 'tomas.typed@example.com' then raise exception 'B485: a lead''s own email was replaced (%).', v_got; end if;
  raise notice '198 B485 PART CHECKS PASSED (2)';
end;
$$;
rollback;

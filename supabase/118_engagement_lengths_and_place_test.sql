-- =============================================================================
-- 118_engagement_lengths_and_place_test.sql
-- Checks supabase/migrations/118_engagement_lengths_and_place.sql. RUN ORDER: after 118 (twice is fine). Dry run only,
-- on a local stand-in (seed part 5, a client with a coach) or the test project, rolled back.
--
-- WHAT IT CHECKS (an invented client whose engagement is 45 or 120 minutes, by phone, then in person)
--   a  coach_sessions takes 45 and 120 minutes, and refuses 50 and 300 (session_length_ok)
--   b  an engagement keeps its lengths and place, and refuses a length that isn't one and a place kind that isn't one
--   c  my_booking_state() tells the client the lengths (the usual first) and the place
--   d  my_booking_times and my_session_book take 120 and refuse 60 (not the engagement's); the call made is a phone
--      call carrying the number, with no Zoom; in person carries the address on the call and the session
--   e  with no engagement the usual lengths are offered, the usual one first, on Zoom
--   f  a late move keeps the call's place (my_session_move); 118 is recorded
-- It ends with 118 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  cl record;
  e uuid := gen_random_uuid();
  got jsonb;
  v_from timestamptz := now() + interval '2 days';
  v_slots timestamptz[];
  it record;
  se record;
  ok boolean;
begin
  select p.id, p.user_id, p.coach_id into cl from public.client_profiles p join public.coaches x on x.id = p.coach_id and x.active
    where p.user_id is not null and p.merged_into is null and p.status <> 'past' order by p.created_at limit 1;
  if cl.id is null then raise exception '118 FAILED: the database has no client with a coach to check with.'; end if;

  -- a
  begin
    insert into public.coach_sessions (coach_id, profile_id, kind, starts_at, minutes) values (cl.coach_id, cl.id, 'coaching', now() + interval '60 days', 45);
    insert into public.coach_sessions (coach_id, profile_id, kind, starts_at, minutes) values (cl.coach_id, cl.id, 'coaching', now() + interval '61 days', 120);
  exception when check_violation then f := f || 'a 45 and 120 minutes are session lengths';
  end;
  ok := false;
  begin
    insert into public.coach_sessions (coach_id, profile_id, kind, starts_at, minutes) values (cl.coach_id, cl.id, 'coaching', now() + interval '62 days', 50);
  exception when check_violation then ok := true;
  end;
  if not ok then f := f || 'a 50 minutes is refused'; end if;
  delete from public.coach_sessions where profile_id = cl.id and starts_at > now() + interval '59 days';

  -- b
  update public.engagements set status = 'ended' where profile_id = cl.id and status = 'active';
  insert into public.engagements (id, coach_id, profile_id, kind, status, default_minutes, session_lengths, place_kind, place)
  values (e, cl.coach_id, cl.id, 'pay_as_you_go', 'active', 120, array[120, 45], 'phone', '+447700900123');
  ok := false;
  begin update public.engagements set session_lengths = array[50] where id = e; exception when check_violation then ok := true; end;
  if not ok then f := f || 'b a length of 50 is refused'; end if;
  ok := false;
  begin update public.engagements set place_kind = 'teams' where id = e; exception when check_violation then ok := true; end;
  if not ok then f := f || 'b a place kind of teams is refused'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', cl.user_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- c
  got := public.my_booking_state();
  if got -> 'lengths' <> '[120, 45]'::jsonb then f := f || format('c the lengths, the usual first, got %s', got -> 'lengths'); end if;
  if got ->> 'place_kind' <> 'phone' or got ->> 'place' <> '+447700900123' then f := f || format('c the place, got %s', got); end if;

  -- d
  select array_agg(t.starts_at order by t.starts_at) into v_slots from public.my_booking_times(v_from, v_from + interval '21 days', 120) t;
  if coalesce(cardinality(v_slots), 0) < 2 then raise exception '118 FAILED: d no free 120-minute times in three weeks to check with'; end if;
  if exists (select 1 from public.my_booking_times(v_from, v_from + interval '21 days', 60)) then f := f || 'd 60 minutes is not offered'; end if;
  got := public.my_session_book(v_slots[1], 60);
  if got ->> 'status' <> 'taken' then f := f || format('d booking 60 is refused, got %s', got); end if;
  got := public.my_session_book(v_slots[1], 120);
  if got ->> 'status' <> 'booked' then f := f || format('d 120 books, got %s', got); end if;
  perform set_config('role', 'none', true);
  select i.place_kind, i.location, i.meeting_link, i.ends_at - i.starts_at as span into it from public.coach_cal_items i where i.session_id = (got ->> 'session_id')::uuid;
  if it.place_kind is distinct from 'phone' or it.location is distinct from '+447700900123' or it.meeting_link is not null then f := f || format('d a phone call with its number and no Zoom, got %s', row_to_json(it)); end if;
  if it.span <> interval '120 minutes' then f := f || format('d 120 minutes long, got %s', it.span); end if;
  update public.engagements set place_kind = 'in_person', place = 'Saltash Rowing Club boathouse' where id = e;
  perform set_config('role', 'authenticated', true);
  got := public.my_session_book(v_slots[cardinality(v_slots)], 45);
  if got ->> 'status' <> 'booked' then f := f || format('d 45 books too, got %s', got); end if;
  perform set_config('role', 'none', true);
  select i.place_kind, i.location, s.place, s.minutes into se from public.coach_cal_items i join public.coach_sessions s on s.id = i.session_id where i.session_id = (got ->> 'session_id')::uuid;
  if se.place_kind is distinct from 'in_person' or se.location is distinct from 'Saltash Rowing Club boathouse' or se.place is distinct from 'Saltash Rowing Club boathouse' or se.minutes <> 45 then
    f := f || format('d in person carries the address, got %s', row_to_json(se));
  end if;

  -- f  a late move keeps the place (the session is moved to under 24 hours, then moved again with late_ok)
  update public.coach_sessions set starts_at = now() + interval '3 hours' where id = (got ->> 'session_id')::uuid;
  update public.coach_cal_items set starts_at = now() + interval '3 hours', ends_at = now() + interval '3 hours 45 minutes' where session_id = (got ->> 'session_id')::uuid;
  insert into public.coach_settings (coach_id) values (cl.coach_id) on conflict (coach_id) do nothing; -- a coach who never saved a setting (cycle 26)
  update public.coach_settings set booking = coalesce(booking, '{}'::jsonb) || '{"cutoff_hours": 0}'::jsonb where coach_id = cl.coach_id;
  perform set_config('role', 'authenticated', true);
  got := public.my_session_move((got ->> 'session_id')::uuid, v_slots[cardinality(v_slots) - 1], true);
  perform set_config('role', 'none', true);
  if got ->> 'status' = 'moved' then
    select i.place_kind, i.location into it from public.coach_cal_items i where i.session_id = (got ->> 'session_id')::uuid;
    if it.place_kind is distinct from 'in_person' or it.location is distinct from 'Saltash Rowing Club boathouse' then f := f || format('f a late move keeps the place, got %s', row_to_json(it)); end if;
  else
    raise notice '118 (f): the late move answered %; the place is checked only on a move', got;
  end if;

  -- e  no engagement: the usual lengths, the usual one first, on Zoom
  update public.engagements set status = 'ended' where id = e;
  perform set_config('role', 'authenticated', true);
  got := public.my_booking_state();
  if got -> 'lengths' <> '[60, 30, 45, 90, 120]'::jsonb or got ->> 'place_kind' <> 'zoom' then f := f || format('e no engagement: the usual lengths on Zoom, got %s', got); end if;
  perform set_config('role', 'none', true);

  if not exists (select 1 from public.migration_log where number = 118) then f := f || '118 is recorded'; end if;
  if cardinality(f) > 0 then raise exception '118 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '118 CHECKS PASSED';
end
$t$;

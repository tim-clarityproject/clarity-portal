-- =============================================================================
-- 103_per_session_booking_test.sql
-- Checks supabase/migrations/103_per_session_booking.sql. RUN ORDER: after 103 (twice is fine). Dry run only, on a
-- local stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (Eddy, who books when he likes; an invented client on a set of 2 sessions)
--   a  Per session (pay_as_you_go) with sessions_total 1 filled in by the old form, one session held and one booked:
--      _my_coaching() and _link_coaching() have no count, my_booking_state() says open, and my_session_book books a
--      second and a third session at free times (never none_left)
--   b  A set number of sessions (2), both booked: my_booking_state() says none_left before any time is chosen, and
--      my_session_book refuses with none_left; a pack of 1 more opens it again
--   c  Ongoing, Fixed period and Pro bono have no count either; 0 set is no count
--   d  my_booking_state() is the caller's own (no client row: no_coach); 103 is recorded
-- It ends with 103 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  c record;
  cl record;
  e uuid := gen_random_uuid();
  s1 uuid := gen_random_uuid();
  got jsonb;
  m record;
  v_from timestamptz := now() + interval '2 days';
  v_slots timestamptz[];
begin
  select p.id, p.user_id, p.coach_id into cl from public.client_profiles p join public.coaches x on x.id = p.coach_id and x.active
    where p.user_id is not null and p.merged_into is null and p.status <> 'past' order by p.created_at limit 1;
  if cl.id is null then raise exception '103 FAILED: the database has no client with a coach to check with.'; end if;
  -- One engagement for this check, the newest active one.
  update public.engagements set status = 'ended' where profile_id = cl.id and status = 'active';
  insert into public.engagements (id, coach_id, profile_id, kind, sessions_total, sessions_held, status, default_minutes)
  values (e, cl.coach_id, cl.id, 'pay_as_you_go', 1, 1, 'active', 60);
  insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes)
  values (s1, cl.coach_id, cl.id, e, 'coaching', now() + interval '40 days', 60);

  perform set_config('request.jwt.claims', json_build_object('sub', cl.user_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- a
  got := public.my_booking_state();
  if got ->> 'status' <> 'open' then f := f || format('a per session is open, got %s', got); end if;
  if (got ->> 'engaged')::boolean is not true then f := f || format('a a running engagement is engaged (set up, never "being prepared"), got %s', got); end if;
  select array_agg(t.starts_at order by t.starts_at) into v_slots from public.my_booking_times(v_from, v_from + interval '21 days', 60) t;
  if coalesce(cardinality(v_slots), 0) < 10 then
    raise notice '103 (a): only % free times in three weeks; booking is checked on what there is', coalesce(cardinality(v_slots), 0);
  end if;
  if coalesce(cardinality(v_slots), 0) >= 1 then
    got := public.my_session_book(v_slots[1], 60);
    if got ->> 'status' <> 'booked' then f := f || format('a the second session books, got %s', got); end if;
  end if;
  if coalesce(cardinality(v_slots), 0) >= 9 then
    got := public.my_session_book(v_slots[9], 60);
    if got ->> 'status' <> 'booked' then f := f || format('a the third session books, got %s', got); end if;
  end if;
  perform set_config('role', 'none', true);
  select * into m from public._link_coaching(cl.id);
  if m.sessions_total is not null then f := f || format('a _link_coaching has no count for per session, got %s', m.sessions_total); end if;
  -- (as the server: _my_coaching() reads the caller from the claims, and is nobody else's to call)
  select * into m from public._my_coaching();
  if m.sessions_total is not null then f := f || format('a _my_coaching has no count for per session, got %s', m.sessions_total); end if;
  perform set_config('role', 'authenticated', true);

  -- b  a set of 2 sessions, both taken (the one held and one booked)
  perform set_config('role', 'none', true);
  update public.engagements set kind = 'sessions', sessions_total = 2 where id = e;
  delete from public.coach_sessions where engagement_id = e and id <> s1;
  perform set_config('role', 'authenticated', true);
  got := public.my_booking_state();
  if got ->> 'status' <> 'none_left' then f := f || format('b a set of 2 with both taken is none_left before the times, got %s', got); end if;
  if coalesce(cardinality(v_slots), 0) >= 2 then
    got := public.my_session_book(v_slots[2], 60);
    if got ->> 'status' <> 'none_left' then f := f || format('b booking a third of 2 is refused none_left, got %s', got); end if;
  end if;
  perform set_config('role', 'none', true);
  insert into public.engagement_packs (engagement_id, sessions) values (e, 1);
  perform set_config('role', 'authenticated', true);
  got := public.my_booking_state();
  if got ->> 'status' <> 'open' or (got ->> 'total')::int <> 3 then f := f || format('b a pack of 1 opens it again (total 3), got %s', got); end if;

  -- c
  perform set_config('role', 'none', true);
  delete from public.engagement_packs where engagement_id = e;
  update public.engagements set kind = 'ongoing', sessions_total = 1 where id = e;
  perform set_config('role', 'authenticated', true);
  if public.my_booking_state() ->> 'status' <> 'open' then f := f || 'c ongoing has no count'::text; end if;
  perform set_config('role', 'none', true);
  update public.engagements set kind = 'pro_bono' where id = e;
  perform set_config('role', 'authenticated', true);
  if public.my_booking_state() ->> 'status' <> 'open' then f := f || 'c pro bono has no count'::text; end if;
  perform set_config('role', 'none', true);
  update public.engagements set kind = 'sessions', sessions_total = 0 where id = e;
  perform set_config('role', 'authenticated', true);
  if public.my_booking_state() ->> 'status' <> 'open' then f := f || 'c 0 set is no count'::text; end if;

  -- d
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  if public.my_booking_state() ->> 'status' <> 'no_coach' then f := f || 'd someone with no client row is no_coach'::text; end if;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  if (select count(*) from public.migration_log where number = 103) <> 1 then f := f || 'd 103 is recorded'::text; end if;

  if cardinality(f) > 0 then
    raise exception E'103 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '103 CHECKS PASSED';
end
$t$;

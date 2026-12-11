-- =============================================================================
-- 204_move_to_own_time_unchanged_test.sql
-- Checks supabase/migrations/204_move_to_own_time_unchanged.sql. RUN ORDER: after 198 and 204 (twice is fine). Dry run
-- only, on a local stand-in (seed parts 5 and 6) or the test project; everything it writes is rolled back. Never on live.
--
-- WHAT IT CHECKS (an invented client with a signed coaching agreement who books when he likes, one session 20 days on
-- at 12:00, and a second one 6 hours on, inside the notice)
--   a  my_session_move() to the session's own time answers 'unchanged' and writes nothing: the session, its call and its
--      booking untouched (no moved_from, no moved_at), no notice queued, no alert to the coach
--   b  link_move() to its own time answers 'unchanged' the same way, and the link stays open (no done_at)
--   c  inside the notice, with a late move agreed, its own time is still 'unchanged': no late cancel, no second session
--   d  a real move still moves ('moved', moved_from set), so only the own time is quiet
--   e  204 is recorded; both functions carry the test
-- It ends with 204 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
begin;
do $t$
declare
  f text[] := '{}';
  cl record;
  e uuid := gen_random_uuid();
  sess uuid := gen_random_uuid();
  item uuid := gen_random_uuid();
  soon uuid := gen_random_uuid();
  soon_item uuid := gen_random_uuid();
  zone text;
  today date;
  at0 timestamptz;
  at_soon timestamptz;
  tok text;
  tok_soon text;
  got jsonb;
  notices0 integer;
  alerts0 integer;
  sessions0 integer;
  other timestamptz;
begin
  select p.id, p.user_id, p.coach_id, p.name, p.email into cl
    from public.client_profiles p
    join public.coaches x on x.id = p.coach_id and x.active
    join public.agreements a on a.profile_id = p.id and a.kind = 'coaching' and a.status = 'signed'
   where p.user_id is not null and p.merged_into is null and p.status <> 'past' and p.email is not null
   order by p.created_at limit 1;
  if cl.id is null then raise exception '204 FAILED: the database has no client with a signed coaching agreement to check with.'; end if;
  zone := public._cal_coach_zone(cl.coach_id);
  today := (now() at time zone zone)::date;
  at0 := ((today + 20)::text || ' 12:00')::timestamp at time zone zone;
  at_soon := date_trunc('hour', now()) + interval '6 hours';

  update public.engagements set status = 'ended' where profile_id = cl.id and status = 'active';
  insert into public.engagements (id, coach_id, profile_id, kind, status, default_minutes, session_lengths)
  values (e, cl.coach_id, cl.id, 'pay_as_you_go', 'active', 60, array[60]);
  delete from public.coach_sessions where profile_id = cl.id and starts_at > now();
  update public.agreements set paused_from = null, paused_to = null, ending_on = null, ending_by = null where profile_id = cl.id and kind = 'coaching';
  perform set_config('clarity.booking', 'on', true);
  insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes)
  values (sess, cl.coach_id, cl.id, e, 'coaching', at0, 60), (soon, cl.coach_id, cl.id, e, 'coaching', at_soon, 60);
  insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id)
  values (item, cl.coach_id, 'client_call', 'work', cl.name, at0, at0 + interval '1 hour', zone, 'zoom', cl.id, sess),
         (soon_item, cl.coach_id, 'client_call', 'work', cl.name, at_soon, at_soon + interval '1 hour', zone, 'zoom', cl.id, soon);
  insert into public.coach_bookings (coach_id, item_id, session_id, profile_id, name, time_zone, starts_at, ends_at, source)
  values (cl.coach_id, item, sess, cl.id, cl.name, zone, at0, at0 + interval '1 hour', 'client'),
         (cl.coach_id, soon_item, soon, cl.id, cl.name, zone, at_soon, at_soon + interval '1 hour', 'client');
  perform set_config('clarity.booking', '', true);
  -- The coach's cut-off set to none, so the soon session can still be moved by the client (only the notice applies).
  insert into public.coach_settings (coach_id) values (cl.coach_id) on conflict (coach_id) do nothing;
  update public.coach_settings set booking = coalesce(case when jsonb_typeof(booking) = 'object' then booking end, '{}'::jsonb) || '{"cutoff_hours": 0}'::jsonb
   where coach_id = cl.coach_id;
  tok := public.link_make_for(cl.coach_id, cl.id, 'session', sess) ->> 'token';
  tok_soon := public.link_make_for(cl.coach_id, cl.id, 'session', soon) ->> 'token';
  if tok is null or tok_soon is null then raise exception '204 FAILED: no session link could be made.'; end if;
  select count(*) into notices0 from public.coach_session_notices where coach_id = cl.coach_id;
  select count(*) into alerts0 from public.coach_notifications where coach_id = cl.coach_id;
  select count(*) into sessions0 from public.coach_sessions where profile_id = cl.id;
  perform set_config('request.jwt.claims', json_build_object('sub', cl.user_id, 'role', 'authenticated')::text, true);

  -- a
  perform set_config('role', 'authenticated', true); got := public.my_session_move(sess, at0, false); perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'unchanged' then f := f || format('a my_session_move to its own time answers unchanged, got %s', got); end if;
  -- b
  perform set_config('role', 'anon', true); got := public.link_move(tok, at0, false); perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'unchanged' then f := f || format('b link_move to its own time answers unchanged, got %s', got); end if;
  -- c
  perform set_config('role', 'authenticated', true); got := public.my_session_move(soon, at_soon, true); perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'unchanged' then f := f || format('c inside the notice, its own time is still unchanged, got %s', got); end if;
  perform set_config('role', 'anon', true); got := public.link_move(tok_soon, at_soon, true); perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'unchanged' then f := f || format('c link_move inside the notice, own time unchanged, got %s', got); end if;

  if (select starts_at from public.coach_sessions where id = sess) is distinct from at0
     or (select starts_at from public.coach_cal_items where id = item) is distinct from at0
     or (select outcome from public.coach_sessions where id = soon) is not null
     or not exists (select 1 from public.coach_cal_items where id = soon_item) then
    f := f || text 'a-c the sessions and their calls stay exactly as they were';
  end if;
  if exists (select 1 from public.coach_bookings where session_id in (sess, soon) and (moved_from is not null or moved_at is not null or status <> 'booked')) then
    f := f || text 'a-c no booking is marked moved or cancelled';
  end if;
  if (select count(*) from public.coach_sessions where profile_id = cl.id) <> sessions0 then f := f || text 'c no second session is booked'; end if;
  if (select count(*) from public.coach_session_notices where coach_id = cl.coach_id) <> notices0 then f := f || text 'a-c no notice is queued'; end if;
  if (select count(*) from public.coach_notifications where coach_id = cl.coach_id) <> alerts0 then f := f || text 'a-c no alert goes to the coach'; end if;
  if exists (select 1 from public.one_click_links where target_id in (sess, soon) and done_at is not null) then f := f || text 'b-c the links stay open'; end if;

  -- d  a real move still moves
  select min(f2) into other from public._cal_free_times(cl.coach_id, 'hours', 60, 15, 15,
      public._cal_setting(cl.coach_id, 'notice', 24, 0, 720), public._cal_setting(cl.coach_id, 'ahead', 4, 1, 12), 5,
      ((today + 21)::text || ' 00:00')::timestamp at time zone zone, ((today + 27)::text || ' 23:00')::timestamp at time zone zone, item) f2
   where public._client_pause_at(cl.id, cl.coach_id, f2) is null;
  if other is null then
    f := f || text 'd a free time to move to is found to check with';
  else
    perform set_config('role', 'authenticated', true); got := public.my_session_move(sess, other, false); perform set_config('role', 'none', true);
    if got ->> 'status' is distinct from 'moved' then f := f || format('d a real move is still made, got %s', got);
    elsif (select moved_from from public.coach_bookings where session_id = sess) is distinct from at0 then f := f || text 'd ... with moved_from';
    end if;
  end if;

  -- e
  if not exists (select 1 from pg_proc where proname = 'my_session_move' and prosrc like '%''unchanged''%') then f := f || text 'e my_session_move has the own-time test'; end if;
  if not exists (select 1 from pg_proc where proname = 'link_move' and prosrc like '%''unchanged''%') then f := f || text 'e link_move has the own-time test'; end if;
  if not exists (select 1 from pg_proc where proname = 'link_move' and prosrc like '%_client_pause_at%') then f := f || text 'e link_move keeps 198''s pause test'; end if;
  if not exists (select 1 from public.migration_log where number = 204) then f := f || text 'e 204 is recorded'; end if;

  if cardinality(f) > 0 then raise exception '204 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '204 CHECKS PASSED';
end
$t$;
rollback;

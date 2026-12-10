-- =============================================================================
-- 195_no_client_booking_in_a_pause_test.sql
-- Checks supabase/migrations/195_no_client_booking_in_a_pause.sql. RUN ORDER: after 195 (twice is fine). Dry run only,
-- on a local stand-in (seed parts 5 and 6) or the test project, rolled back. Never on live.
--
-- WHAT IT CHECKS (an invented client with a signed coaching agreement who books when he likes)
--   a  no pause: my_booking_state() isn't 'paused'
--   b  a pause running today (yesterday to 30 days on): my_booking_state() is 'paused' with paused_to; my_booking_times()
--      and link_times() offer nothing inside it; my_session_book() and link_book() refuse a start inside it with 'paused';
--      link_open()'s 'book' answer carries the pause
--   c  an open-ended pause (no paused_to): 'paused' with paused_to null
--   d  a pause still to come (7 to 14 days on): booking stays open, no time inside it is offered, a start inside it is
--      refused with 'paused', a start before it isn't
--   e  the coach's own booking (booking_make) has no pause test (the coach can still book a client in)
--   f  the two helpers are the server's own; 195 is recorded
-- It ends with 195 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  cl record;
  ag uuid;
  e uuid := gen_random_uuid();
  zone text;
  today date;
  tok text;
  got jsonb;
  n integer;
  inside timestamptz;
  before_it timestamptz;
  ok boolean;
begin
  select p.id, p.user_id, p.coach_id, a.id as agreement_id into cl
    from public.client_profiles p
    join public.coaches x on x.id = p.coach_id and x.active
    join public.agreements a on a.profile_id = p.id and a.kind = 'coaching' and a.status = 'signed'
   where p.user_id is not null and p.merged_into is null and p.status <> 'past' and p.email is not null
   order by p.created_at limit 1;
  if cl.id is null then raise exception '195 FAILED: the database has no client with a signed coaching agreement to check with.'; end if;
  ag := cl.agreement_id;
  zone := public._cal_coach_zone(cl.coach_id);
  today := (now() at time zone zone)::date;

  -- One engagement with no count, so nothing but the pause closes booking; no session to come, no pause yet.
  update public.engagements set status = 'ended' where profile_id = cl.id and status = 'active';
  insert into public.engagements (id, coach_id, profile_id, kind, status, default_minutes, session_lengths)
  values (e, cl.coach_id, cl.id, 'pay_as_you_go', 'active', 60, array[60]);
  delete from public.coach_sessions where profile_id = cl.id and starts_at > now();
  update public.agreements set paused_from = null, paused_to = null, ending_on = null, ending_by = null where profile_id = cl.id and kind = 'coaching';
  tok := public.link_make_for(cl.coach_id, cl.id, 'book', null) ->> 'token';
  if tok is null then raise exception '195 FAILED: no booking link could be made.'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', cl.user_id, 'role', 'authenticated')::text, true);

  -- a
  perform set_config('role', 'authenticated', true); got := public.my_booking_state(); perform set_config('role', 'none', true);
  if got ->> 'status' = 'paused' then f := f || format('a no pause is not paused, got %s', got); end if;
  -- With no pause there are times to offer in the weeks the later checks look at (so their "none" means something).
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.my_booking_times(now(), now() + interval '28 days', null::integer) t
   where (t.starts_at at time zone zone)::date between today + 1 and today + 14;
  perform set_config('role', 'none', true);
  if n = 0 then f := f || 'a with no pause, times are offered in the next two weeks'; end if;
  perform set_config('role', 'anon', true);
  select count(*) into n from public.link_times(tok, now(), now() + interval '28 days', null::integer) t
   where (t.starts_at at time zone zone)::date between today + 1 and today + 14;
  perform set_config('role', 'none', true);
  if n = 0 then f := f || 'a with no pause, the booking link offers times in the next two weeks'; end if;

  -- b  a pause running today
  update public.agreements set paused_from = today - 1, paused_to = today + 30 where id = ag;
  inside := ((today + 3)::text || ' 12:00')::timestamp at time zone zone;
  perform set_config('role', 'authenticated', true);
  got := public.my_booking_state();
  select count(*) into n from public.my_booking_times(now(), now() + interval '28 days', null::integer) t
   where (t.starts_at at time zone zone)::date <= today + 30;
  perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'paused' or got ->> 'paused_to' is distinct from (today + 30)::text then
    f := f || format('b a running pause is paused until its last day, got %s', got);
  end if;
  if n > 0 then f := f || format('b my_booking_times offers %s times inside the pause', n); end if;
  perform set_config('role', 'authenticated', true); got := public.my_session_book(inside, null); perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'paused' or got ->> 'paused_to' is distinct from (today + 30)::text then
    f := f || format('b my_session_book refuses a start inside the pause with paused, got %s', got);
  end if;
  perform set_config('role', 'anon', true);
  select count(*) into n from public.link_times(tok, now(), now() + interval '28 days', null::integer) t where (t.starts_at at time zone zone)::date <= today + 30;
  got := public.link_book(tok, inside, null::integer);
  perform set_config('role', 'none', true);
  if n > 0 then f := f || format('b link_times offers %s times inside the pause', n); end if;
  if got ->> 'status' is distinct from 'paused' then f := f || format('b link_book refuses a start inside the pause with paused, got %s', got); end if;
  if exists (select 1 from public.coach_sessions where profile_id = cl.id and starts_at = inside) then f := f || 'b nothing is booked inside the pause'; end if;
  perform set_config('role', 'anon', true); got := public.link_open(tok, null); perform set_config('role', 'none', true);
  if got -> 'book' -> 'paused' ->> 'to' is distinct from (today + 30)::text then f := f || format('b link_open carries the pause, got %s', got -> 'book' -> 'paused'); end if;

  -- c  open-ended
  update public.agreements set paused_to = null where id = ag;
  perform set_config('role', 'authenticated', true); got := public.my_booking_state(); perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'paused' or jsonb_typeof(got -> 'paused_to') is distinct from 'null' then
    f := f || format('c an open-ended pause is paused with no last day, got %s', got);
  end if;

  -- d  a pause still to come
  update public.agreements set paused_from = today + 7, paused_to = today + 14 where id = ag;
  inside := ((today + 9)::text || ' 12:00')::timestamp at time zone zone;
  before_it := ((today + 3)::text || ' 12:00')::timestamp at time zone zone;
  perform set_config('role', 'authenticated', true);
  got := public.my_booking_state();
  select count(*) into n from public.my_booking_times(now(), now() + interval '28 days', null::integer) t
   where (t.starts_at at time zone zone)::date between today + 7 and today + 14;
  perform set_config('role', 'none', true);
  if got ->> 'status' = 'paused' then f := f || format('d a pause still to come leaves booking open, got %s', got); end if;
  if n > 0 then f := f || format('d my_booking_times offers %s times inside the pause to come', n); end if;
  perform set_config('role', 'authenticated', true); got := public.my_session_book(inside, null); perform set_config('role', 'none', true);
  if got ->> 'status' is distinct from 'paused' then f := f || format('d a start inside the pause to come is refused, got %s', got); end if;
  perform set_config('role', 'authenticated', true); got := public.my_session_book(before_it, null); perform set_config('role', 'none', true);
  if got ->> 'status' = 'paused' then f := f || format('d a start before the pause is never refused as paused, got %s', got); end if;

  -- e
  if exists (select 1 from pg_proc where proname = 'booking_make' and prosrc like '%_client_pause%') then f := f || 'e the coach''s booking has no pause test'; end if;

  -- f
  ok := false;
  perform set_config('role', 'authenticated', true);
  begin perform public._client_pause_at(cl.id, cl.coach_id, now()); exception when insufficient_privilege then ok := true; end;
  perform set_config('role', 'none', true);
  if not ok then f := f || 'f the client can''t call _client_pause_at'; end if;
  if not exists (select 1 from public.migration_log where number = 195) then f := f || 'f 195 is recorded'; end if;

  if cardinality(f) > 0 then raise exception '195 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '195 CHECKS PASSED';
end
$t$;

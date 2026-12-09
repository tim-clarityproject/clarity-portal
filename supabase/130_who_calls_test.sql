-- =============================================================================
-- 130_who_calls_test.sql
-- Checks supabase/migrations/130_who_calls.sql. RUN ORDER: after 130 (twice is fine). Dry run only, on a local stand-in
-- (seed parts 5 and 6: Alex Morgan's practice), never on anything hosted.
--
-- WHAT IT CHECKS (invented people only)
--   a  a phone engagement where the client calls gives the coach's own mobile as its place (_engagement_place)
--   b  a phone call booked for one of its sessions with no who_calls takes the engagement's ('client'), as the client's
--      own booking and a link's do
--   c  the coach calling (null) keeps the client's number as the place, and the call's who_calls stays null
--   d  a call that isn't by phone never has a caller
--   e  only 'coach' or 'client' is taken
--   f  link_who_calls says 'coach' for a link that doesn't exist; my_who_calls and link_who_calls are granted; 130 is recorded
-- It ends with 130 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  v_coach uuid;
  e record;
  v_p uuid;
  v_session uuid := gen_random_uuid();
  v_item uuid := gen_random_uuid();
  v_item2 uuid := gen_random_uuid();
  w record;
  v text;
  v_at timestamptz := date_trunc('hour', now()) + interval '9 days';
begin
  select c.id into v_coach from public.coaches c where c.active and c.role = 'owner' order by c.created_at limit 1;
  if v_coach is null then raise exception '130 FAILED: no owner coach to check with.'; end if;
  update public.coaches set mobile = '+447700900999' where id = v_coach;
  select x.* into e from public.engagements x where x.coach_id = v_coach and x.status = 'active' and x.profile_id is not null order by x.created_at limit 1;
  if e.id is null then
    -- None to borrow (a project without seed part 6): an ongoing one of its own for one of the owner's clients, or a
    -- client of its own, rolled back (cycle 26).
    select p.id into v_p from public.client_profiles p where p.coach_id = v_coach and p.merged_into is null order by p.created_at limit 1;
    if v_p is null then
      insert into public.client_profiles (coach_id, name, status) values (v_coach, 'Isolde Penhaligon', 'active') returning id into v_p;
    end if;
    insert into public.engagements (profile_id, coach_id, kind, status) values (v_p, v_coach, 'ongoing', 'active') returning id into v_p;
    select x.* into e from public.engagements x where x.id = v_p;
  end if;
  if e.id is null then raise exception '130 FAILED: no active engagement to check with.'; end if;

  -- a
  update public.engagements set place_kind = 'phone', place = '+447700900111', who_calls = 'client' where id = e.id;
  select * into w from public._engagement_place(e.id);
  if w.place_kind is distinct from 'phone' or w.place is distinct from '+447700900999' then f := f || format('a they call: the place is the coach''s mobile, got %s %s', w.place_kind, w.place); end if;

  -- b
  insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes)
  values (v_session, v_coach, e.profile_id, e.id, 'coaching', v_at, 60);
  insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, location, profile_id, session_id)
  values (v_item, v_coach, 'client_call', 'work', 'Who calls check', v_at, v_at + interval '1 hour', 'Europe/London', w.place_kind, w.place, e.profile_id, v_session);
  select who_calls into v from public.coach_cal_items where id = v_item;
  if v is distinct from 'client' then f := f || format('b the call takes the engagement''s caller, got %s', v); end if;

  -- c
  update public.engagements set who_calls = null where id = e.id;
  select * into w from public._engagement_place(e.id);
  if w.place is distinct from '+447700900111' then f := f || format('c the coach calls: the client''s number, got %s', w.place); end if;
  insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, location, profile_id, session_id)
  values (v_item2, v_coach, 'client_call', 'work', 'Who calls check 2', v_at + interval '2 hours', v_at + interval '3 hours', 'Europe/London', 'phone', w.place, e.profile_id, null);
  select who_calls into v from public.coach_cal_items where id = v_item2;
  if v is not null then f := f || format('c the coach calling stays null, got %s', v); end if;

  -- d
  update public.coach_cal_items set place_kind = 'zoom' where id = v_item;
  select who_calls into v from public.coach_cal_items where id = v_item;
  if v is not null then f := f || format('d a Zoom call has no caller, got %s', v); end if;

  -- e
  begin
    update public.engagements set who_calls = 'someone' where id = e.id;
    f := f || 'e who_calls took a value outside coach and client'::text;
  exception when check_violation then null;
  end;

  -- f
  if public.link_who_calls('no-such-link') is distinct from 'coach' then f := f || 'f a link that doesn''t exist says coach'::text; end if;
  if not has_function_privilege('authenticated', 'public.my_who_calls()', 'execute') then f := f || 'f my_who_calls is granted to signed-in people'::text; end if;
  if not has_function_privilege('anon', 'public.link_who_calls(text)', 'execute') then f := f || 'f link_who_calls is granted to a link''s visitor'::text; end if;
  if has_function_privilege('anon', 'public.my_who_calls()', 'execute') then f := f || 'f my_who_calls is not for the signed-out'::text; end if;
  if not exists (select 1 from public.migration_log where number = 130) then f := f || 'f 130 records itself'::text; end if;

  delete from public.coach_cal_items where id in (v_item, v_item2);
  delete from public.coach_sessions where id = v_session;
  update public.engagements set place_kind = e.place_kind, place = e.place, who_calls = null where id = e.id;

  if cardinality(f) > 0 then raise exception '130 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '130 CHECKS PASSED';
end
$t$;

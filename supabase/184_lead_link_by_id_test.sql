-- =============================================================================
-- 184_lead_link_by_id_test.sql
-- Checks supabase/migrations/184_lead_link_by_id.sql. RUN ORDER: after 184 (twice is fine). Dry run only, on a local
-- stand-in (seed parts 5 and 6: Alex Morgan's practice, Ellis Varley the coach with no authenticator), never on
-- anything hosted. It puts back what it changes.
--
-- WHAT IT CHECKS (invented people only)
--   a  B340: two leads share one name ("Wilhelmina Quarrie-Test"); a single-use link made from the second lead's page
--      (lead_id) books into that lead by its id, even with another email typed, and no third lead is made; the first
--      lead is untouched
--   b  a link with no lead still matches a lead by email, as before (125)
--   c  a link may not carry another coach's lead (42501)
--   d  _booking_target gives the link's lead_id
--   e  B345: coach_invite_states() gives agreed_at for an invited coach who has agreed (set a password) with no
--      authenticator, and none for one who hasn't; still the owner only at aal2; 184 is recorded
-- It ends with 184 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.k184_as(p uuid, p_aal text) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal,
    'amr', json_build_array(json_build_object('method', 'password', 'timestamp', floor(extract(epoch from now() - interval '1 hour'))::bigint)),
    'iat', floor(extract(epoch from now()))::bigint, 'session_id', gen_random_uuid())::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.k184_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;

do $t$
declare
  f text[] := '{}';
  v_coach uuid;
  v_owner_u uuid;
  v_other uuid;
  v_zone text;
  v_day date;
  lead_a uuid := gen_random_uuid();
  lead_b uuid := gen_random_uuid();
  v_link uuid := gen_random_uuid();
  v_key uuid := gen_random_uuid();
  v_link2 uuid := gen_random_uuid();
  v_key2 uuid := gen_random_uuid();
  v_slot timestamptz;
  got jsonb;
  n integer;
  r record;
  ellis_u uuid;
  ellis_c uuid;
  meta_before jsonb;
  inv_before timestamptz;
  code text;
begin
  select c.id, c.user_id into v_coach, v_owner_u from public.coaches c join auth.users u on u.id = c.user_id
   where u.email = 'local-coach-owner@example.com' and c.role = 'owner' limit 1;
  if v_coach is null then raise exception '184 FAILED: no owner coach to check with.'; end if;
  select c.id into v_other from public.coaches c where c.id <> v_coach and c.role <> 'partner' limit 1;
  v_zone := public._cal_coach_zone(v_coach);
  v_day := (now() at time zone v_zone)::date + 9;
  while extract(isodow from v_day) > 5 loop v_day := v_day + 1; end loop;
  insert into public.coach_open_blocks (coach_id, starts_at, ends_at, time_zone)
  values (v_coach, (v_day + time '09:00') at time zone v_zone, (v_day + time '17:00') at time zone v_zone, v_zone);

  -- a
  insert into public.coach_leads (id, coach_id, name, email, source, created_at)
  values (lead_a, v_coach, 'Wilhelmina Quarrie-Test', 'w.quarrie.one@example.invalid', 'other', now() - interval '3 days'),
         (lead_b, v_coach, 'Wilhelmina Quarrie-Test', null, 'other', now() - interval '1 day');
  insert into public.coach_booking_links (id, coach_id, key, purpose, for_name, for_email, call_name, minutes, notice_hours, ahead_weeks, lead_id)
  values (v_link, v_coach, v_key, 'Discovery call', 'Wilhelmina Quarrie-Test', null, 'Discovery call', 30, 0, 4, lead_b);
  -- d
  if (public._booking_target(v_key) ->> 'lead_id') is distinct from lead_b::text then f := f || 'd _booking_target gives the lead'; end if;
  select x into v_slot from public.booking_free_times(v_key, (v_day + time '00:00') at time zone v_zone, (v_day + time '23:59') at time zone v_zone) x order by x limit 1;
  if v_slot is null then raise exception '184 FAILED: a no free time on the open day to check with'; end if;
  -- The email typed is the first lead's: by email alone it would book into the first lead.
  got := public.booking_make(v_key, v_slot, 'Wilhelmina Quarrie-Test', 'w.quarrie.one@example.invalid', 'Europe/Dublin', '{}'::jsonb, true);
  if got ->> 'status' <> 'booked' then raise exception '184 FAILED: a the link books, got %', got; end if;
  select b.lead_id into r from public.coach_bookings b where b.guest_key = (got ->> 'guest_key')::uuid;
  if r.lead_id is distinct from lead_b then f := f || format('a the booking is the second lead''s (its id), got %s', r.lead_id); end if;
  select count(*) into n from public.coach_leads l where l.coach_id = v_coach and l.name = 'Wilhelmina Quarrie-Test';
  if n <> 2 then f := f || format('a no third lead is made, got %s', n); end if;
  if (select booking_id from public.coach_leads where id = lead_b) is null then f := f || 'a the second lead holds the booking'; end if;
  if (select booking_id from public.coach_leads where id = lead_a) is not null then f := f || 'a the first lead is untouched'; end if;

  -- b
  insert into public.coach_booking_links (id, coach_id, key, purpose, for_name, for_email, call_name, minutes, notice_hours, ahead_weeks)
  values (v_link2, v_coach, v_key2, 'Discovery call', 'Wilhelmina Quarrie-Test', null, 'Discovery call', 30, 0, 4);
  select x into v_slot from public.booking_free_times(v_key2, (v_day + time '00:00') at time zone v_zone, (v_day + time '23:59') at time zone v_zone) x order by x desc limit 1;
  got := public.booking_make(v_key2, v_slot, 'Wilhelmina Quarrie-Test', 'w.quarrie.one@example.invalid', 'Europe/Dublin', '{}'::jsonb, true);
  if got ->> 'status' <> 'booked' then raise exception '184 FAILED: b the link books, got %', got; end if;
  if (select b.lead_id from public.coach_bookings b where b.guest_key = (got ->> 'guest_key')::uuid) is distinct from lead_a then f := f || 'b a link with no lead matches by email'; end if;

  -- c
  if v_other is not null then
    begin
      insert into public.coach_booking_links (coach_id, purpose, minutes, lead_id) values (v_other, 'Discovery call', 30, lead_a);
      f := f || 'c another coach''s lead is refused';
    exception when sqlstate '42501' then null;
    end;
  end if;

  -- e
  select c.user_id, c.id into ellis_u, ellis_c from public.coaches c join auth.users u on u.id = c.user_id where u.email = 'local-coach-new@example.com' limit 1;
  if ellis_u is null then raise exception '184 FAILED: e no Ellis Varley (seed part 5) to check with'; end if;
  select raw_user_meta_data, invited_at into meta_before, inv_before from auth.users where id = ellis_u;
  update auth.users set invited_at = now() - interval '2 days', raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) - 'terms_accepted' - 'terms_accepted_at' where id = ellis_u;
  perform pg_temp.k184_as(v_owner_u, 'aal2');
  select * into r from public.coach_invite_states() s where s.coach_id = ellis_c;
  if r.invited_at is null or r.agreed_at is not null or r.set_up_at is not null then f := f || format('e invited, not agreed: %s', row_to_json(r)); end if;
  perform pg_temp.k184_admin();
  update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('terms_accepted', true, 'terms_accepted_at', '2026-12-08T10:15:00.000Z') where id = ellis_u;
  perform pg_temp.k184_as(v_owner_u, 'aal2');
  select * into r from public.coach_invite_states() s where s.coach_id = ellis_c;
  if r.agreed_at is distinct from '2026-12-08T10:15:00Z'::timestamptz or r.set_up_at is not null then f := f || format('e a password set: agreed_at, no set_up_at: %s', row_to_json(r)); end if;
  perform pg_temp.k184_admin();
  update auth.users set raw_user_meta_data = raw_user_meta_data || '{"terms_accepted_at": "not a time"}'::jsonb where id = ellis_u;
  perform pg_temp.k184_as(v_owner_u, 'aal2');
  select * into r from public.coach_invite_states() s where s.coach_id = ellis_c;
  if r.agreed_at is null then f := f || 'e a time that doesn''t read still says agreed'; end if;
  perform pg_temp.k184_as(v_owner_u, 'aal1');
  begin
    perform count(*) from public.coach_invite_states();
    f := f || 'e the owner before the code is refused';
  exception when sqlstate '42501' then null;
  end;
  perform pg_temp.k184_admin();
  update auth.users set raw_user_meta_data = meta_before, invited_at = inv_before where id = ellis_u;

  -- put back
  delete from public.coach_bookings where lead_id in (lead_a, lead_b) or link_id in (v_link, v_link2);
  delete from public.coach_cal_items where title = 'Wilhelmina Quarrie-Test' and coach_id = v_coach;
  delete from public.coach_booking_links where id in (v_link, v_link2);
  delete from public.coach_leads where id in (lead_a, lead_b);
  delete from public.coach_open_blocks where coach_id = v_coach and starts_at = (v_day + time '09:00') at time zone v_zone;

  if not exists (select 1 from public.migration_log where number = 184) then f := f || 'e 184 is recorded'; end if;
  if cardinality(f) > 0 then raise exception '184 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '184 CHECKS PASSED';
end;
$t$;

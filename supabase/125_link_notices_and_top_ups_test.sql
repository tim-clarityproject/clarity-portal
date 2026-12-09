-- =============================================================================
-- 125_link_notices_and_top_ups_test.sql
-- Checks supabase/migrations/125_link_notices_and_top_ups.sql. RUN ORDER: after 125 (twice is fine). Dry run only, on a
-- local stand-in (seed parts 5 and 6: Alex Morgan's practice, Rhys Evans's block of hours), never on anything hosted.
--
-- WHAT IT CHECKS (invented people only)
--   a  a single-use link for someone outside (a sponsor call) books a call of kind 'other' that is told: one 'booked'
--      coach_session_notices row, due now (B86)
--   b  a link made for a Discovery call books a Discovery call (kind 'chemistry'), told, its lead's call type 'chemistry'
--   c  booking_page gives an open link's own email, and none once the link is used (B84)
--   d  the guest cancelling a link's call queues its 'cancelled' notice
--   e  a coach's own call of kind 'other' with nobody booked is still not told (nothing widened by accident)
--   f  my_hours(): a sent top-up adds nothing to the block, said apart as waiting with its number; settled, it counts
--      (B106); 125 is recorded
-- It ends with 125 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  v_coach uuid;
  v_zone text;
  v_day date;
  v_link uuid := gen_random_uuid();
  v_key uuid := gen_random_uuid();
  v_link2 uuid := gen_random_uuid();
  v_key2 uuid := gen_random_uuid();
  v_slot timestamptz;
  got jsonb;
  it record;
  n integer;
  v_guest uuid;
  v_own uuid := gen_random_uuid();
  r record;
  v_inv uuid := gen_random_uuid();
  h jsonb;
  v_block integer;
  v_hours uuid := gen_random_uuid();
begin
  select c.id into v_coach from public.coaches c where c.active and c.role = 'owner' order by c.created_at limit 1;
  if v_coach is null then raise exception '125 FAILED: no owner coach to check with.'; end if;
  v_zone := public._cal_coach_zone(v_coach);
  -- Open for calls on a weekday a week or so ahead, 09:00 to 17:00 on the coach's clock.
  v_day := (now() at time zone v_zone)::date + 8;
  while extract(isodow from v_day) > 5 loop v_day := v_day + 1; end loop;
  insert into public.coach_open_blocks (coach_id, starts_at, ends_at, time_zone)
  values (v_coach, (v_day + time '09:00') at time zone v_zone, (v_day + time '17:00') at time zone v_zone, v_zone);
  insert into public.coach_booking_links (id, coach_id, key, purpose, for_name, for_email, call_name, minutes, notice_hours, ahead_weeks)
  values (v_link, v_coach, v_key, 'Sponsor call', 'Imogen Testwell', 'imogen.testwell@example.invalid', 'Sponsor call', 30, 0, 4),
         (v_link2, v_coach, v_key2, 'Discovery call', 'Ravi Noakes-Lund', 'ravi.nl@example.invalid', 'Discovery call', 30, 0, 4);

  -- c (before it's used)
  got := public.booking_page(v_key);
  if got ->> 'for_email' is distinct from 'imogen.testwell@example.invalid' then f := f || format('c an open link gives its email, got %s', got ->> 'for_email'); end if;

  -- a
  select x into v_slot from public.booking_free_times(v_key, (v_day + time '00:00') at time zone v_zone, (v_day + time '23:59') at time zone v_zone) x order by x limit 1;
  if v_slot is null then raise exception '125 FAILED: a no free time on the open day to check with'; end if;
  got := public.booking_make(v_key, v_slot, 'Imogen Testwell', 'imogen.testwell@example.invalid', 'America/Chicago', '{}'::jsonb, true);
  if got ->> 'status' <> 'booked' then raise exception '125 FAILED: a the link books, got %', got; end if;
  v_guest := (got ->> 'guest_key')::uuid;
  select i.id, i.kind into it from public.coach_cal_items i join public.coach_bookings b on b.item_id = i.id where b.guest_key = v_guest;
  if it.kind <> 'other' then f := f || format('a a sponsor call is kind other, got %s', it.kind); end if;
  select count(*) into n from public.coach_session_notices s where s.item_id = it.id and s.what = 'booked' and s.due_at <= now() + interval '1 second';
  if n <> 1 then f := f || format('a one booked notice, due now, got %s', n); end if;
  if coalesce(current_setting('clarity.booking_item', true), '') <> '' then f := f || 'a booking_make leaves no booking_item behind'; end if;

  -- c (once it's used)
  got := public.booking_page(v_key);
  if got ? 'for_email' and got ->> 'for_email' is not null then f := f || 'c a used link gives no email'; end if;

  -- b
  select x into v_slot from public.booking_free_times(v_key2, (v_day + time '00:00') at time zone v_zone, (v_day + time '23:59') at time zone v_zone) x order by x desc limit 1;
  got := public.booking_make(v_key2, v_slot, 'Ravi Noakes-Lund', 'ravi.nl@example.invalid', 'Asia/Kolkata', '{}'::jsonb, true);
  if got ->> 'status' <> 'booked' then raise exception '125 FAILED: b the Discovery link books, got %', got; end if;
  select i.id, i.kind, b.lead_id into r from public.coach_cal_items i join public.coach_bookings b on b.item_id = i.id where b.guest_key = (got ->> 'guest_key')::uuid;
  if r.kind <> 'chemistry' then f := f || format('b a Discovery link books a Discovery call, got %s', r.kind); end if;
  if not exists (select 1 from public.coach_session_notices s where s.item_id = r.id and s.what = 'booked') then f := f || 'b the Discovery call is told'; end if;
  if (select l.call_type_key from public.coach_leads l where l.id = r.lead_id) is distinct from 'chemistry' then f := f || 'b its lead is a Discovery call lead'; end if;

  -- d
  got := public.booking_cancel(v_guest);
  if got ->> 'status' <> 'cancelled' then f := f || format('d the guest cancels, got %s', got); end if;
  if not exists (select 1 from public.coach_session_notices s where s.item_id = it.id and s.what = 'cancelled') then f := f || 'd the cancel is told'; end if;

  -- e
  insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone)
  values (v_own, v_coach, 'other', 'work', 'Dentist', (v_day + 3 + time '08:00') at time zone v_zone, (v_day + 3 + time '08:30') at time zone v_zone, v_zone);
  if exists (select 1 from public.coach_session_notices s where s.item_id = v_own) then f := f || 'e a coach''s own other call is not told'; end if;

  -- f
  select a.id, p.user_id, a.coach_id into r from public.agreements a join public.client_profiles p on p.id = a.profile_id
   where a.agreement_kind = 'hours' and p.user_id is not null order by a.created_at limit 1;
  if r.id is null then
    -- None to borrow (a project without seed part 6's Rhys Evans): a signed block of hours of its own for a client in the
    -- portal, £2,000 at £150 an hour, rolled back (cycle 26).
    select p.id as profile_id, p.coach_id into r from public.client_profiles p join public.coaches c on c.id = p.coach_id and c.active
     where p.user_id is not null and p.merged_into is null order by p.created_at limit 1;
    if r.profile_id is not null then
      insert into public.agreements (id, coach_id, profile_id, kind, agreement_kind, current_version)
      values (v_hours, r.coach_id, r.profile_id, 'coaching', 'hours', 1);
      insert into public.agreement_versions (agreement_id, coach_id, version, status, coach_signed_at, sent_at, client_signed_at, signed_name,
                                             signed_email, fingerprint, currency, terms)
      values (v_hours, r.coach_id, 1, 'signed', now(), now(), now(), 'Quillon Teague', 'quillon.teague@example.com', repeat(md5('125-test-block'), 2),
              'GBP', '{"hours": {"rateMinor": 15000, "blockMinor": 200000}}'::jsonb);
    end if;
    select a.id, p.user_id, a.coach_id into r from public.agreements a join public.client_profiles p on p.id = a.profile_id where a.id = v_hours;
  end if;
  if r.id is null then raise exception '125 FAILED: f no block of hours with a client in the portal to check with'; end if;
  update public.invoices set status = 'void' where agreement_id = r.id and kind = 'top_up';
  perform set_config('request.jwt.claims', json_build_object('sub', r.user_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  h := (select x from jsonb_array_elements(public.my_hours()) x where x ->> 'agreement_id' = r.id::text);
  v_block := (h ->> 'block_minutes')::integer;
  perform set_config('role', 'none', true);
  insert into public.invoices (id, coach_id, agreement_id, profile_id, kind, status, currency, total_minor, stripe_number, lines)
  select v_inv, r.coach_id, r.id, a.profile_id, 'top_up', 'sent', 'GBP', 200000, 'CLARITY-10762', '[]'::jsonb from public.agreements a where a.id = r.id;
  perform set_config('role', 'authenticated', true);
  h := (select x from jsonb_array_elements(public.my_hours()) x where x ->> 'agreement_id' = r.id::text);
  if (h ->> 'block_minutes')::integer <> v_block then f := f || format('f a sent top-up adds nothing yet: %s then %s', v_block, h ->> 'block_minutes'); end if;
  if (h ->> 'waiting_minutes')::integer <> v_block or h ->> 'waiting_number' <> 'CLARITY-10762' then f := f || format('f the waiting hours and number, got %s %s', h ->> 'waiting_minutes', h ->> 'waiting_number'); end if;
  perform set_config('role', 'none', true);
  update public.invoices set status = 'paid' where id = v_inv;
  perform set_config('role', 'authenticated', true);
  h := (select x from jsonb_array_elements(public.my_hours()) x where x ->> 'agreement_id' = r.id::text);
  if (h ->> 'block_minutes')::integer <> v_block * 2 then f := f || format('f settled, it counts: %s, got %s', v_block * 2, h ->> 'block_minutes'); end if;
  if (h ->> 'waiting_minutes')::integer <> 0 or h ->> 'waiting_number' is not null then f := f || 'f nothing waits once settled'; end if;
  perform set_config('role', 'none', true);

  if not exists (select 1 from public.migration_log where number = 125) then f := f || 'f 125 is recorded'; end if;

  if cardinality(f) > 0 then raise exception '125 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '125 CHECKS PASSED';
end;
$t$;

-- =============================================================================
-- 140_booking_price_test.sql
-- Checks supabase/migrations/140_booking_price.sql. RUN ORDER: after 140 (twice is fine). Dry run only, on a local
-- stand-in (seed parts 5 and 6) or the test project, rolled back.
--
-- WHAT IT CHECKS (an invented client who books when he likes, at £175 a session)
--   a  per session, invoiced per session to himself: my_booking_state() carries price { minor 17500, currency GBP }
--   b  the same with Monthly, a package price (price_per 'package'), no price, or no way of invoicing: no price
--   c  funded by an organisation (organisation_id, funded_by or a split): no price
--   d  a client with a signed coaching agreement of their own is billed by it: no price
--   e  _engagement_session_price is the server's own (the client can't call it); 140 is recorded
-- It ends with 140 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  cl record;
  other record;
  e uuid := gen_random_uuid();
  got jsonb;
  ok boolean;
begin
  select p.id, p.user_id, p.coach_id into cl from public.client_profiles p join public.coaches x on x.id = p.coach_id and x.active
    where p.user_id is not null and p.merged_into is null and p.status <> 'past'
      and not exists (select 1 from public.agreements a where a.profile_id = p.id and a.status = 'signed' and a.kind <> 'sponsor')
    order by p.created_at limit 1;
  if cl.id is null then raise exception '140 FAILED: the database has no client with a coach and no signed agreement to check with.'; end if;

  update public.engagements set status = 'ended' where profile_id = cl.id and status = 'active';
  insert into public.engagements (id, coach_id, profile_id, kind, status, default_minutes, session_lengths, invoicing, price_minor, currency)
  values (e, cl.coach_id, cl.id, 'pay_as_you_go', 'active', 60, array[60, 90], 'per_session', 17500, 'GBP');

  perform set_config('request.jwt.claims', json_build_object('sub', cl.user_id, 'role', 'authenticated')::text, true);

  -- a
  perform set_config('role', 'authenticated', true);
  got := public.my_booking_state();
  perform set_config('role', 'none', true);
  -- (149 adds the usual length and any length prices beside these two.)
  if (got -> 'price') - 'minutes' - 'lengths' is distinct from '{"minor": 17500, "currency": "GBP"}'::jsonb then f := f || format('a per session carries the price, got %s', got -> 'price'); end if;
  if got -> 'lengths' <> '[60, 90]'::jsonb then f := f || format('a the lengths are kept, got %s', got -> 'lengths'); end if;

  -- b
  update public.engagements set invoicing = 'monthly' where id = e;
  perform set_config('role', 'authenticated', true); got := public.my_booking_state(); perform set_config('role', 'none', true);
  if jsonb_typeof(got -> 'price') is distinct from 'null' then f := f || format('b monthly has no price, got %s', got -> 'price'); end if;
  update public.engagements set invoicing = null where id = e;
  perform set_config('role', 'authenticated', true); got := public.my_booking_state(); perform set_config('role', 'none', true);
  if jsonb_typeof(got -> 'price') is distinct from 'null' then f := f || format('b no way of invoicing has no price, got %s', got -> 'price'); end if;
  update public.engagements set invoicing = 'per_session', price_minor = null where id = e;
  perform set_config('role', 'authenticated', true); got := public.my_booking_state(); perform set_config('role', 'none', true);
  if jsonb_typeof(got -> 'price') is distinct from 'null' then f := f || format('b no price, none shown, got %s', got -> 'price'); end if;
  update public.engagements set kind = 'fixed_period', invoicing = 'per_session', price_minor = 90000, price_per = 'package', ends_on = current_date + 90, starts_on = current_date where id = e;
  perform set_config('role', 'authenticated', true); got := public.my_booking_state(); perform set_config('role', 'none', true);
  if jsonb_typeof(got -> 'price') is distinct from 'null' then f := f || format('b a package price is never a session''s, got %s', got -> 'price'); end if;
  update public.engagements set kind = 'pay_as_you_go', price_per = null, ends_on = null, price_minor = 17500 where id = e;

  -- c
  update public.engagements set funded_by = 'Harbour Example Club' where id = e;
  perform set_config('role', 'authenticated', true); got := public.my_booking_state(); perform set_config('role', 'none', true);
  if jsonb_typeof(got -> 'price') is distinct from 'null' then f := f || format('c funded by an organisation has no price, got %s', got -> 'price'); end if;
  update public.engagements set funded_by = null where id = e;
  perform set_config('role', 'authenticated', true); got := public.my_booking_state(); perform set_config('role', 'none', true);
  if got -> 'price' ->> 'minor' is distinct from '17500' then f := f || format('c self-funded again carries the price, got %s', got -> 'price'); end if;

  -- d  another client, with a signed coaching agreement of their own: the helper says no price for them
  select p.id, p.coach_id into other from public.client_profiles p
    where exists (select 1 from public.agreements a where a.profile_id = p.id and a.status = 'signed' and a.kind <> 'sponsor') limit 1;
  if other.id is not null then
    if public._engagement_session_price(e, other.id) is not null then f := f || 'd a client billed by a signed agreement has no price'; end if;
  else
    raise notice '140 (d): no client with a signed agreement on this database; skipped';
  end if;

  -- e
  ok := false;
  perform set_config('role', 'authenticated', true);
  begin perform public._engagement_session_price(e, cl.id); exception when insufficient_privilege then ok := true; end;
  perform set_config('role', 'none', true);
  if not ok then f := f || 'e the client can''t call _engagement_session_price'; end if;
  if not exists (select 1 from public.migration_log where number = 140) then f := f || '140 is recorded'; end if;

  if cardinality(f) > 0 then raise exception '140 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '140 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 149_session_length_prices_and_rates_test.sql
-- Checks supabase/migrations/149_session_length_prices_and_rates.sql. RUN ORDER: after 149 (twice is fine). Dry run
-- only, on a local stand-in, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (an invented client who books when he likes, £175 for 60 minutes, with 90 minutes offered)
--   a  engagements.length_prices takes an object and refuses anything else
--   b  my_booking_state()'s price carries the usual length and the length prices
--   c  coach_fx_rates() gives each currency's newest kept rate however old, with its day; the newest day as before
--   d  _engagement_session_price is still the server's alone; 149 is recorded
-- It ends with 149 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  cl record;
  owner_user uuid;
  e uuid := gen_random_uuid();
  got jsonb;
  ok boolean;
begin
  select p.id, p.user_id, p.coach_id into cl from public.client_profiles p join public.coaches x on x.id = p.coach_id and x.active
    where p.user_id is not null and p.merged_into is null and p.status <> 'past'
      and not exists (select 1 from public.agreements a where a.profile_id = p.id and a.status = 'signed' and a.kind <> 'sponsor')
    order by p.created_at limit 1;
  if cl.id is null then raise exception '149 FAILED: the database has no client with a coach and no signed agreement to check with.'; end if;
  select user_id into owner_user from public.coaches where role = 'owner' order by created_at limit 1;

  update public.engagements set status = 'ended' where profile_id = cl.id and status = 'active';
  insert into public.engagements (id, coach_id, profile_id, kind, status, default_minutes, session_lengths, invoicing, price_minor, currency)
  values (e, cl.coach_id, cl.id, 'pay_as_you_go', 'active', 60, array[60, 90], 'per_session', 17500, 'GBP');

  -- a
  update public.engagements set length_prices = '{"90": 25000}'::jsonb where id = e;
  ok := false;
  begin update public.engagements set length_prices = '[1, 2]'::jsonb where id = e; exception when check_violation then ok := true; end;
  if not ok then f := f || 'a length_prices refuses a list'; end if;

  -- b
  perform set_config('request.jwt.claims', json_build_object('sub', cl.user_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  got := public.my_booking_state();
  perform set_config('role', 'none', true);
  if got -> 'price' ->> 'minor' is distinct from '17500' or got -> 'price' ->> 'minutes' is distinct from '60'
     or got -> 'price' -> 'lengths' is distinct from '{"90": 25000}'::jsonb then
    f := f || format('b the price carries the usual length and the length prices, got %s', got -> 'price');
  end if;

  -- c  an old euro rate and a newer dollar one: each comes with its own day
  delete from public.fx_reference_rates;
  insert into public.fx_reference_rates (day, currency, units_per_gbp, source) values
    (current_date - 9, 'EUR', 1.17, 'ECB'), (current_date - 2, 'USD', 1.27, 'ECB'), (current_date - 9, 'USD', 1.25, 'ECB');
  perform set_config('request.jwt.claims', json_build_object('sub', owner_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  got := public.coach_fx_rates();
  perform set_config('role', 'none', true);
  if (got ->> 'day')::date is distinct from current_date - 2 then f := f || format('c the newest day, got %s', got ->> 'day'); end if;
  if (got -> 'rates' ->> 'USD')::numeric is distinct from 1.27 then f := f || format('c the newest dollar rate, got %s', got -> 'rates'); end if;
  if (got -> 'rates' ->> 'EUR')::numeric is distinct from 1.17 then f := f || format('c an older euro rate is still given, got %s', got -> 'rates'); end if;
  if (got -> 'days' ->> 'EUR')::date is distinct from current_date - 9 then f := f || format('c the euro rate''s own day, got %s', got -> 'days'); end if;
  delete from public.fx_reference_rates;
  perform set_config('role', 'authenticated', true);
  got := public.coach_fx_rates();
  perform set_config('role', 'none', true);
  if got -> 'rates' is distinct from '{}'::jsonb or jsonb_typeof(got -> 'day') is distinct from 'null' then f := f || format('c no rates at all, got %s', got); end if;

  -- d
  ok := false;
  perform set_config('request.jwt.claims', json_build_object('sub', cl.user_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin perform public._engagement_session_price(e, cl.id); exception when insufficient_privilege then ok := true; end;
  perform set_config('role', 'none', true);
  if not ok then f := f || 'd the client can''t call _engagement_session_price'; end if;
  if not exists (select 1 from public.migration_log where number = 149) then f := f || 'd 149 is recorded'; end if;

  if cardinality(f) > 0 then raise exception '149 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '149 CHECKS PASSED';
end
$t$;

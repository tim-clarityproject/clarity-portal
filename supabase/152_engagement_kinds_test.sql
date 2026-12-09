-- 152's checks (cycle 23, the engagement kinds): run on the local stand-in after 152
-- (node tests/scale/db.mjs --from <snapshot> supabase/migrations/152_engagement_kinds.sql this file).
do $t$
declare
  f text[] := '{}';
  c uuid;
  p uuid;
  e uuid := gen_random_uuid();
  old uuid := gen_random_uuid();
begin
  select coach_id, id into c, p from public.client_profiles limit 1;
  if c is null then raise exception '152 test needs a client on the stand-in'; end if;
  -- a  a retainer at a monthly fee, sessions a month kept
  insert into public.engagements (id, coach_id, profile_id, kind, sessions_a_month, default_minutes, starts_on, price_minor, currency, invoicing, price_per, status)
    values (e, c, p, 'retainer', 2, 60, '2027-01-04', 120000, 'GBP', 'monthly_advance', 'month', 'active');
  if not exists (select 1 from public.engagements where id = e and kind = 'retainer' and sessions_a_month = 2) then f := f || 'a a retainer is kept'; end if;
  -- b  a block of hours at an hourly rate
  update public.engagements set kind = 'hours', time_credit_minutes = 600, price_per = 'hour', price_minor = 20000, invoicing = 'up_front', sessions_a_month = null where id = e;
  if not exists (select 1 from public.engagements where id = e and kind = 'hours' and price_per = 'hour') then f := f || 'b a block of hours at a rate is kept'; end if;
  -- c  a workshop at its price
  update public.engagements set kind = 'workshop', time_credit_minutes = null, price_per = 'package', default_minutes = 180 where id = e;
  if not exists (select 1 from public.engagements where id = e and kind = 'workshop') then f := f || 'c a workshop is kept'; end if;
  -- d  any kind pro bono; package plus extras
  update public.engagements set kind = 'sessions', sessions_total = 6, pro_bono = true, invoicing = null, price_minor = null, price_per = null where id = e;
  if not exists (select 1 from public.engagements where id = e and pro_bono) then f := f || 'd a set of sessions can be pro bono'; end if;
  update public.engagements set pro_bono = false, price_minor = 15000, invoicing = 'up_front', extra_price_minor = 17500 where id = e;
  if not exists (select 1 from public.engagements where id = e and extra_price_minor = 17500) then f := f || 'd the price of an extra session is kept'; end if;
  -- e  refused: a kind not sold, an extra of nothing, a price for a year
  begin update public.engagements set kind = 'lifetime' where id = e; f := f || 'e an unknown kind is refused'; exception when check_violation then null; end;
  begin update public.engagements set extra_price_minor = 0 where id = e; f := f || 'e an extra of nothing is refused'; exception when check_violation then null; end;
  begin update public.engagements set price_per = 'year' where id = e; f := f || 'e a year is refused'; exception when check_violation then null; end;
  -- f  an older pro bono row reads pro bono
  insert into public.engagements (id, coach_id, profile_id, kind, status) values (old, c, p, 'pro_bono', 'active');
  if not exists (select 1 from public.engagements where id = old and kind = 'pro_bono') then f := f || 'f the older kind is still allowed'; end if;
  delete from public.engagements where id in (e, old);
  if not exists (select 1 from public.migration_log where number = 152) then f := f || '152 is recorded'; end if;
  if cardinality(f) > 0 then raise exception '152 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '152 CHECKS PASSED';
end
$t$;

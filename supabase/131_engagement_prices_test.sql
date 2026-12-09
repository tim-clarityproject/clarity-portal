-- 131's checks (cycle 6, h5): run on the local stand-in after 131 (node tests/scale/db.mjs --from <snapshot> this file).
do $t$
declare
  f text[] := '{}';
  c uuid;
  p uuid;
  e uuid := gen_random_uuid();
begin
  select coach_id, id into c, p from public.client_profiles limit 1;
  if c is null then raise exception '131 test needs a client on the stand-in'; end if;
  -- a  a fixed period priced as a package, a deposit of an amount
  insert into public.engagements (id, coach_id, profile_id, kind, starts_on, ends_on, price_minor, currency, invoicing, price_per, deposit_minor, rest_due_on, status)
    values (e, c, p, 'fixed_period', '2027-01-04', '2027-07-02', 300000, 'GBP', 'deposit', 'package', 50000, '2027-02-01', 'active');
  if not exists (select 1 from public.engagements where id = e and price_per = 'package' and deposit_minor = 50000) then f := f || 'a the package and its deposit are kept'; end if;
  -- b  ongoing at a month's price
  update public.engagements set kind = 'ongoing', ends_on = null, invoicing = 'monthly_advance', price_per = 'month', deposit_minor = null, rest_due_on = null where id = e;
  if not exists (select 1 from public.engagements where id = e and price_per = 'month') then f := f || 'b a month''s price is kept'; end if;
  -- c  refused: another unit, a deposit of nothing, a percentage and an amount together
  begin update public.engagements set price_per = 'year' where id = e; f := f || 'c a year is refused (152 allows an hour)'; exception when check_violation then null; end;
  begin update public.engagements set deposit_minor = 0 where id = e; f := f || 'c a deposit of nothing is refused'; exception when check_violation then null; end;
  begin update public.engagements set deposit_percent = 30, deposit_minor = 1000 where id = e; f := f || 'c a percentage and an amount together are refused'; exception when check_violation then null; end;
  -- d  an engagement from before 131 reads as a session's price
  update public.engagements set price_per = null where id = e;
  if not exists (select 1 from public.engagements where id = e and price_per is null) then f := f || 'd null stays allowed'; end if;
  delete from public.engagements where id = e;
  if not exists (select 1 from public.migration_log where number = 131) then f := f || '131 is recorded'; end if;
  if cardinality(f) > 0 then raise exception '131 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '131 CHECKS PASSED';
end
$t$;

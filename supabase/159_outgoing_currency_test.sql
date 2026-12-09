-- =============================================================================
-- 159_outgoing_currency_test.sql
-- Checks supabase/migrations/159_outgoing_currency.sql. RUN ORDER: after 159 (twice is fine). Dry run only, on a local
-- stand-in, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (an invented owner's one-off cost: a Zoom add-on paid in US dollars, US$45 at 1.27 to £1, £35.43)
--   a  the four columns exist and are set together or not at all; GBP and an unknown currency are refused
--   b  the owner saves the cost with what was paid and reads it back; amount_minor stays the pounds
--   c  someone who isn't the owner can't read it (062's rules unchanged)
--   d  159 is recorded
-- It ends with 159 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  c record;
  owner_user uuid;
  other_user uuid;
  zoom uuid := gen_random_uuid();
  got record;
  n int;
begin
  select co.* into c from public.coaches co where co.role = 'owner' order by co.created_at limit 1;
  if c.id is null then raise exception '159 FAILED: the database needs an owner coach to check with.'; end if;
  owner_user := c.user_id;
  select id into other_user from auth.users where id <> owner_user order by created_at limit 1;

  -- a
  select count(*) into n from information_schema.columns where table_schema = 'public' and table_name = 'finance_outgoings'
    and column_name in ('paid_minor', 'paid_currency', 'fx_units_per_gbp', 'fx_day');
  if n <> 4 then f := f || format('a %s of the 4 columns', n); end if;
  begin
    insert into public.finance_outgoings (coach_id, name, group_name, amount_minor, every, starts_on, paid_minor, paid_currency)
      values (c.id, 'Half', 'Software', 3543, 'once', date '2026-12-09', 4500, 'USD');
    f := f || 'a took what was paid without its rate and day';
  exception when check_violation then null;
  end;
  begin
    insert into public.finance_outgoings (coach_id, name, group_name, amount_minor, every, starts_on, paid_minor, paid_currency, fx_units_per_gbp, fx_day)
      values (c.id, 'Pounds', 'Software', 4500, 'once', date '2026-12-09', 4500, 'GBP', 1, date '2026-12-09');
    f := f || 'a took GBP as a paid currency';
  exception when check_violation then null;
  end;
  begin
    insert into public.finance_outgoings (coach_id, name, group_name, amount_minor, every, starts_on, paid_minor, paid_currency, fx_units_per_gbp, fx_day)
      values (c.id, 'Odd', 'Software', 4500, 'once', date '2026-12-09', 4500, 'XYZ', 1.5, date '2026-12-09');
    f := f || 'a took an unknown currency';
  exception when check_violation then null;
  end;

  -- b (as the owner, through the rules)
  perform set_config('request.jwt.claims', json_build_object('sub', owner_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into public.finance_outgoings (id, coach_id, name, group_name, amount_minor, every, starts_on, paid_minor, paid_currency, fx_units_per_gbp, fx_day)
    values (zoom, c.id, 'Zoom add-on', 'Software', 3543, 'once', date '2026-12-09', 4500, 'USD', 1.27, date '2026-12-09');
  select amount_minor, paid_minor, paid_currency, fx_units_per_gbp, fx_day into got from public.finance_outgoings where id = zoom;
  if got.amount_minor <> 3543 or got.paid_minor <> 4500 or got.paid_currency <> 'USD' or got.fx_units_per_gbp <> 1.27 or got.fx_day <> date '2026-12-09' then
    f := f || format('b read back %s', row_to_json(got));
  end if;

  -- c
  if other_user is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', other_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    select count(*) into n from public.finance_outgoings where id = zoom;
    if n <> 0 then f := f || 'c someone else read the owner''s cost'; end if;
  end if;
  perform set_config('role', 'postgres', true);

  -- d
  if not exists (select 1 from public.migration_log where name = '159_outgoing_currency') then f := f || 'd 159 not recorded'; end if;

  if array_length(f, 1) > 0 then raise exception '159 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '159 CHECKS PASSED';
end
$t$;

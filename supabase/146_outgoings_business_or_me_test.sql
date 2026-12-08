-- =============================================================================
-- 146_outgoings_business_or_me_test.sql
-- Checks supabase/migrations/146_outgoings_business_or_me.sql. RUN ORDER: after 146 (twice is fine). Dry run only, on a
-- local stand-in, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (an invented owner's outgoings: "Flat rent" £1,200 a month, Tim's own; "Zoom" £12 a month, the business's)
--   a  paid_by exists, defaults to business and takes only business or me
--   b  the owner saves an outgoing as Me and reads it back; a one-off with a receipt path too
--   c  someone who isn't the owner can't read or change it (062's rules unchanged)
--   d  146 is recorded
-- It ends with 146 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  c record;
  owner_user uuid;
  other_user uuid;
  rent uuid := gen_random_uuid();
  zoom uuid := gen_random_uuid();
  got record;
  n int;
begin
  select co.* into c from public.coaches co where co.role = 'owner' order by co.created_at limit 1;
  if c.id is null then raise exception '146 FAILED: the database needs an owner coach to check with.'; end if;
  owner_user := c.user_id;
  select id into other_user from auth.users where id <> owner_user order by created_at limit 1;

  -- a
  select column_default, is_nullable into got from information_schema.columns where table_schema = 'public' and table_name = 'finance_outgoings' and column_name = 'paid_by';
  if got is null or got.is_nullable <> 'NO' or got.column_default not like '%business%' then f := f || 'a paid_by missing, nullable or not defaulting to business'; end if;
  begin
    insert into public.finance_outgoings (coach_id, name, group_name, amount_minor, every, starts_on, paid_by) values (c.id, 'Bad', 'Software', 100, 'month', date '2026-12-01', 'friend');
    f := f || 'a paid_by took a word other than business or me';
  exception when check_violation then null;
  end;

  -- b (as the owner, through the rules)
  perform set_config('request.jwt.claims', json_build_object('sub', owner_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into public.finance_outgoings (id, coach_id, name, group_name, amount_minor, every, starts_on, paid_by)
    values (rent, c.id, 'Flat rent', 'Your pay', 120000, 'month', date '2026-12-01', 'me');
  insert into public.finance_outgoings (id, coach_id, name, group_name, amount_minor, every, starts_on, receipt_path)
    values (zoom, c.id, 'Conference ticket', 'Training and supervision', 45000, 'once', date '2027-01-20', owner_user::text || '/finances/receipts/' || gen_random_uuid()::text || '-ticket.jpg');
  select paid_by into got from public.finance_outgoings where id = rent;
  if got.paid_by is distinct from 'me' then f := f || format('b rent read back as %s', got.paid_by); end if;
  select paid_by, receipt_path into got from public.finance_outgoings where id = zoom;
  if got.paid_by is distinct from 'business' or got.receipt_path not like '%-ticket.jpg' then f := f || 'b one-off default or receipt'; end if;
  update public.finance_outgoings set paid_by = 'business' where id = rent;
  select paid_by into got from public.finance_outgoings where id = rent;
  if got.paid_by is distinct from 'business' then f := f || 'b the owner could not set it back to business'; end if;

  -- c
  if other_user is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', other_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    select count(*) into n from public.finance_outgoings where id = rent;
    if n <> 0 then f := f || 'c someone else read the owner''s outgoing'; end if;
    update public.finance_outgoings set paid_by = 'me' where id = rent;
    perform set_config('request.jwt.claims', json_build_object('sub', owner_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    select paid_by into got from public.finance_outgoings where id = rent;
    if got.paid_by is distinct from 'business' then f := f || 'c someone else changed it'; end if;
  end if;
  perform set_config('role', 'postgres', true);

  -- d
  if not exists (select 1 from public.migration_log where name = '146_outgoings_business_or_me' and status = 'ran') then f := f || 'd 146 not recorded'; end if;

  if array_length(f, 1) > 0 then raise exception '146 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '146 CHECKS PASSED';
end
$t$;

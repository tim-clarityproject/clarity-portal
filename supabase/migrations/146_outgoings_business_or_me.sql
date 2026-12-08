-- =============================================================================
-- 146: every outgoing is the business's own cost or Tim's own, paid by the business (cycle 7, h7; NEXT.md 8 Dec 11:05
-- item 5, 10:45 item 2).
--
-- Finances is Tim's tool for "Will I run short?", and his real outgoings mix the business's costs with his own (rent,
-- food, council tax, his small irregular salary) that the business pays. The cash forecast counts both; profit (and so
-- the tax pot, "Set aside for tax") counts the business's alone, labelled as an estimate. This replaces the "Your pay"
-- group as the way of saying so:
--   finance_outgoings.paid_by  'business' (the default) or 'me' ("Me (paid by the business)"), one pick per outgoing,
--                              kept with a repeating cost so it's remembered.
-- Every outgoing already in the "Your pay" group becomes 'me' (only while it is still 'business', so a second run, or an
-- outgoing Tim has since set back to Business, is left alone; until 146 the app reads Your pay as Me anyway). Its group
-- name stays as it was: categories are Tim's to rename (item CT), and history keeps its group.
-- The rules on finance_outgoings are unchanged (062: the owner's alone, with the 6-digit code).
-- Safe to run twice. Needs 062.
-- Tests: supabase/146_outgoings_business_or_me_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.finance_outgoings') is null then
    raise exception '146 needs 062 first.';
  end if;
end
$$;

alter table public.finance_outgoings add column if not exists paid_by text not null default 'business';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'finance_outgoings_paid_by_check' and conrelid = 'public.finance_outgoings'::regclass) then
    alter table public.finance_outgoings add constraint finance_outgoings_paid_by_check check (paid_by in ('business', 'me'));
  end if;
end
$$;

comment on column public.finance_outgoings.paid_by is
  'Who the outgoing is for (146): business, the business''s own cost, or me, Tim''s own cost paid by the business. The cash forecast counts both; profit and the tax pot count business only.';

-- The "Your pay" group's outgoings become Me, once: a later Business pick is never undone by a second run.
do $$
begin
  if not exists (select 1 from public.migration_log where name = '146_outgoings_business_or_me' and status = 'ran') then
    update public.finance_outgoings set paid_by = 'me' where btrim(group_name) = 'Your pay' and paid_by = 'business';
  end if;
end
$$;

select public.record_migration(146, '146_outgoings_business_or_me');

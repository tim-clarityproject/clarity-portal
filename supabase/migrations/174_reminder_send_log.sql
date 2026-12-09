-- =============================================================================
-- 174: every reminder send's time is kept, as Stripe's activity log (cycle 29; NEXT.md 9 Dec 18:22 item 4: "Each
-- reminder send's time is kept (Need, small), as Stripe's activity log: 'Sent 3 times: Wed 9 Dec 15:28, …' on the
-- invoice and agreement page").
--
--   1. invoice_reminders and agreement_reminders gain `sends` (timestamptz[], oldest first): every time that reminder
--      went. Until now a resend (B282 and B302's one reminder rule resends the newest stage) wrote over `sent_at`, so
--      only the last send was known.
--   2. One trigger on each (before insert or update): whenever `sent_at` is set to a new time, that time is added to
--      `sends`; on an update `sends` is always the row's own list as it was plus that time, so nobody rewrites the log
--      (the server, the nightly round and a coach alike). Rows already sent start with their one `sent_at`.
-- The pages read it through reminderLog (src/lib/coach/financeData.js): the invoice page's Send a reminder row and the
-- agreement page's Send a reminder now row. Additive and safe to run twice. Needs 061 and 065.
-- Test: supabase/174_reminder_send_log_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.invoice_reminders') is null or to_regclass('public.agreement_reminders') is null then
    raise exception '174 needs 061 and 065 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the columns, with what is known already
alter table public.invoice_reminders add column if not exists sends timestamptz[] not null default '{}';
alter table public.agreement_reminders add column if not exists sends timestamptz[] not null default '{}';
comment on column public.invoice_reminders.sends is 'Every time this reminder went, oldest first (174). Kept by its trigger only.';
comment on column public.agreement_reminders.sends is 'Every time this reminder went, oldest first (174). Kept by its trigger only.';
update public.invoice_reminders set sends = array[sent_at] where sent_at is not null and cardinality(sends) = 0;
update public.agreement_reminders set sends = array[sent_at] where sent_at is not null and cardinality(sends) = 0;

-- ---------------------------------------------------------------- 2. the trigger
create or replace function public.reminder_sends_keep()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then new.sends := coalesce(old.sends, '{}'); else new.sends := '{}'; end if;
  if new.sent_at is not null and (tg_op = 'INSERT' or new.sent_at is distinct from old.sent_at)
     and not (new.sent_at = any (new.sends)) then
    new.sends := array_append(new.sends, new.sent_at);
  end if;
  -- At most the last 50 sends (a reminder is pressed by hand; this only keeps the row small).
  if cardinality(new.sends) > 50 then new.sends := new.sends[cardinality(new.sends) - 49 : cardinality(new.sends)]; end if;
  return new;
end;
$$;
revoke all on function public.reminder_sends_keep() from public, anon, authenticated;

drop trigger if exists invoice_reminders_sends on public.invoice_reminders;
create trigger invoice_reminders_sends before insert or update on public.invoice_reminders
  for each row execute function public.reminder_sends_keep();
drop trigger if exists agreement_reminders_sends on public.agreement_reminders;
create trigger agreement_reminders_sends before insert or update on public.agreement_reminders
  for each row execute function public.reminder_sends_keep();

select public.record_migration(174, '174_reminder_send_log');

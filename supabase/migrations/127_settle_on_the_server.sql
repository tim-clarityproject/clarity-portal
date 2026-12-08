-- =============================================================================
-- 127: Mark as settled's Undo lives on the server (cycle 6, h2; NEXT.md 8 Dec 08:35 answer 1, 22a changed).
--
--   Mark as settled saves a pending mark at once (invoices.settle_pending: the day, the way, the coach's zone and,
--   for an invoice not in pounds, what landed in pounds), with the moment it settles (settle_due_at, 12 seconds on).
--   Undo clears the mark while that moment hasn't come. The server settles it afterwards (Stripe's "paid outside of
--   Stripe", the payment and the invoice), whether or not the tab is still open, as Gmail's Undo send sends from its
--   servers: GET /api/billing-settle with the scheduler's secret, asked by pg_cron every 10 seconds (job
--   clarity-settle-pending) through pg_net, only when a mark is due, and by the nightly round as a backstop.
--
--   1. invoices.settle_pending (jsonb, small) and invoices.settle_due_at, set and cleared together, with an index on
--      the due moments still waiting. Only the server writes invoices (061), so no new rule is needed.
--   2. run_settle_pending(): asks the live site's /api/billing-settle when a mark is due; nothing at all without
--      Vault, the secret, the live address or pg_net (a local stand-in, the test project), never an error.
--   3. The job, every 10 seconds where pg_cron takes seconds, else every minute.
-- Safe to run twice. Needs 058 and 061.
-- Tests: supabase/127_settle_on_the_server_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.invoices') is null or to_regprocedure('public.my_coach_id()') is null then
    raise exception '127 needs 058 and 061 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the pending mark
alter table public.invoices add column if not exists settle_pending jsonb;
alter table public.invoices add column if not exists settle_due_at timestamptz;
comment on column public.invoices.settle_pending is
  'Mark as settled waiting for its Undo (127): { paid_on, method, zone, landed_minor?, asked_at }. The server settles it at settle_due_at unless Undo cleared it first.';
comment on column public.invoices.settle_due_at is
  'When a pending Mark as settled is settled by the server (127): 12 seconds after it was asked. Null when nothing waits.';

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'invoices_settle_pending_127') then
    alter table public.invoices add constraint invoices_settle_pending_127 check (
      (settle_pending is null and settle_due_at is null)
      or (settle_pending is not null and settle_due_at is not null and jsonb_typeof(settle_pending) = 'object' and pg_column_size(settle_pending) <= 1024));
  end if;
end
$c$;
create index if not exists invoices_settle_due_idx on public.invoices (settle_due_at) where settle_due_at is not null;

-- ---------------------------------------------------------------- 2. asking the live site when a mark is due
create or replace function public.run_settle_pending()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
  v_base text;
begin
  if not exists (select 1 from public.invoices where settle_due_at is not null and settle_due_at <= now()) then return 0; end if;
  if to_regnamespace('net') is null or to_regclass('vault.decrypted_secrets') is null then return 0; end if;
  execute 'select (select decrypted_secret from vault.decrypted_secrets where name = $1 order by created_at desc limit 1),
                  (select decrypted_secret from vault.decrypted_secrets where name = $2 order by created_at desc limit 1)'
    into v_secret, v_base using 'clarity_cron_secret', 'clarity_live_url';
  v_base := lower(regexp_replace(btrim(coalesce(v_base, '')), '/+$', ''));
  if v_base !~ '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
     or char_length(coalesce(v_secret, '')) < 16 or v_secret ~ '\s' then
    return 0;
  end if;
  execute 'select net.http_get(url := $1, headers := $2, timeout_milliseconds := $3)'
    using v_base || '/api/billing-settle', jsonb_build_object('Authorization', 'Bearer ' || v_secret), 55000;
  return 1;
exception when others then
  return 0;
end;
$$;
comment on function public.run_settle_pending() is
  'Run by pg_cron every 10 seconds (127): when a pending Mark as settled is due, asks the live site''s /api/billing-settle with the secret and the address from Vault. Nothing without them.';
revoke all on function public.run_settle_pending() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 3. the job
do $$
declare
  v_id bigint;
begin
  if to_regnamespace('cron') is null or to_regprocedure('cron.schedule(text,text,text)') is null then
    raise notice '127: pg_cron isn''t on this database, so pending marks are settled by the nightly round only here.';
    return;
  end if;
  for v_id in execute 'select jobid from cron.job where jobname = $1' using 'clarity-settle-pending' loop
    execute 'select cron.unschedule($1::bigint)' using v_id;
  end loop;
  begin
    execute 'select cron.schedule($1, $2, $3)' using 'clarity-settle-pending', '10 seconds', 'select public.run_settle_pending()';
    raise notice '127: pending marks are settled every 10 seconds (cron job clarity-settle-pending).';
  exception when others then
    execute 'select cron.schedule($1, $2, $3)' using 'clarity-settle-pending', '* * * * *', 'select public.run_settle_pending()';
    raise notice '127: this pg_cron takes no seconds, so pending marks are settled every minute (cron job clarity-settle-pending).';
  end;
end
$$;

select public.record_migration(127, '127_settle_on_the_server');

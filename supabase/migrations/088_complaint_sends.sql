-- =============================================================================
-- 088: the "Make a complaint" form's limit (legal final, 4 Dec 2026; the legal audit's M2).
--
-- The form at /make-a-complaint emails Tim and sends the sender an acknowledgement (api/_routes/complaint.js, live site
-- only). So that nobody can use it to send a stream of emails to an address, the server asks this first:
--   1. complaint_sends: one row for each complaint sent in the last day, holding only a scrambled form (SHA-256, made
--      by the server) of the sender's email address and of where the request came from. No name, no words, no address
--      that can be read. Row security on, no rules: reached only by complaint_claim.
--   2. complaint_claim(who, place): the server's alone. Clears rows over a day old, then says 'ok' (and records the
--      send), 'wait' (3 from that email address, or 10 from that place, in the last day) or 'busy' (100 from everyone
--      in the last day). One at a time, so two at the same moment can't both pass the limit.
--
--   3. complaint_sends_purge(), run nightly by run_cleanups (made again from 087's with this sixth clean-up).
--
-- Additive and safe to run twice. Needs 087.
-- Tests: supabase/088_complaint_sends_test.sql and supabase/088_complaint_sends_breakit_test.sql.
-- =============================================================================

create table if not exists public.complaint_sends (
  id       uuid primary key default gen_random_uuid(),
  who      text not null check (who ~ '^[0-9a-f]{64}$'),
  place    text check (place ~ '^[0-9a-f]{64}$'),
  sent_at  timestamptz not null default now()
);
comment on table public.complaint_sends is
  'The complaints form''s limit (088): a scrambled form of each sender''s email address and request''s origin, kept one day. Reached only by complaint_claim.';
create index if not exists complaint_sends_who on public.complaint_sends (who, sent_at);
create index if not exists complaint_sends_place on public.complaint_sends (place, sent_at);
alter table public.complaint_sends enable row level security;
revoke all on public.complaint_sends from public, anon, authenticated;

create or replace function public.complaint_claim(p_who text, p_place text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') <> 'service_role' then
    raise exception 'Only the server can do this.' using errcode = '42501';
  end if;
  if p_who is null or p_who !~ '^[0-9a-f]{64}$' or (p_place is not null and p_place !~ '^[0-9a-f]{64}$') then
    raise exception 'That isn''t a complaint to send.' using errcode = '22023';
  end if;
  -- One at a time, so two sends at the same moment can't both pass.
  perform pg_advisory_xact_lock(hashtext('clarity complaint sends'));
  delete from public.complaint_sends where sent_at < now() - interval '1 day';
  if (select count(*) from public.complaint_sends) >= 100 then
    return 'busy';
  end if;
  if (select count(*) from public.complaint_sends where who = p_who) >= 3
     or (p_place is not null and (select count(*) from public.complaint_sends where place = p_place) >= 10) then
    return 'wait';
  end if;
  insert into public.complaint_sends (who, place) values (p_who, p_place);
  return 'ok';
end;
$$;
comment on function public.complaint_claim(text, text) is
  'The server asks before sending a complaint (088): ok, wait (3 a day from one email, 10 from one place) or busy (100 a day in all).';
revoke all on function public.complaint_claim(text, text) from public, anon, authenticated;
grant execute on function public.complaint_claim(text, text) to service_role;

-- The scrambled forms go a day after they were made even when no complaint follows (the functionality tester): the
-- nightly job (081's run_cleanups, as 087 left it) clears them too.
create or replace function public.complaint_sends_purge()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  delete from public.complaint_sends where sent_at < now() - interval '1 day';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.complaint_sends_purge() from public, anon, authenticated, service_role;

do $$
begin
  if to_regprocedure('public.leads_purge_old()') is null then
    raise exception '088 needs 087 first (it adds a sixth clean-up to 087''s run_cleanups).';
  end if;
end
$$;

create or replace function public.run_cleanups()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare g integer; a integer; c integer; mo integer; le integer; co integer;
begin
  begin g := public.guest_purge_old();
  exception when others then raise warning '088: the guest clean-up stopped: %', sqlerrm; end;
  begin a := public.alignment_purge_old();
  exception when others then raise warning '088: the Health Check clean-up stopped: %', sqlerrm; end;
  begin c := public.coaching_records_purge_old();
  exception when others then raise warning '088: the coaching records clean-up stopped: %', sqlerrm; end;
  begin mo := public.money_records_purge_old();
  exception when others then raise warning '088: the invoice and payment clean-up stopped: %', sqlerrm; end;
  begin le := public.leads_purge_old();
  exception when others then raise warning '088: the leads clean-up stopped: %', sqlerrm; end;
  begin co := public.complaint_sends_purge();
  exception when others then raise warning '088: the complaints form clean-up stopped: %', sqlerrm; end;
  return jsonb_build_object('guests', g, 'health_checks', a, 'coaching_records', c, 'money_records', mo, 'leads', le, 'complaint_sends', co);
end;
$$;
comment on function public.run_cleanups() is
  'Run by pg_cron every day at 03:40 (081, cron job clarity-cleanups): guests and outside Health Checks 2 years after the last visit; a deleted account''s coaching records 6 years after the coaching ended (082), its invoices and payments 6 years after the end of the tax year of the last invoice paid (087); leads 2 years after the last contact (087); the complaints form''s scrambled forms after a day (088).';
revoke all on function public.run_cleanups() from public, anon, authenticated, service_role;

select public.record_migration(88, '088_complaint_sends');

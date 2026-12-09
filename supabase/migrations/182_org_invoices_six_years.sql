-- =============================================================================
-- 182_org_invoices_six_years.sql
-- Cycle 30 (agree), B337 (Tim, NEXT.md 9 Dec 20:22, answer 10; the client deletion rule for invoices of 2 Dec, Friday
-- pack 2, part 2, and a promise in the Data Storage Notice): organisation invoices follow the client deletion rule for
-- invoices: kept, unlinked from any sign-in, for 6 years after the coaching ended, then deleted by the scheduled job.
--
-- Until now 082's and 087's purge left an organisation's invoice behind for good (it names the organisation as the
-- payer), and with it the facts it was sent with (the server keeps them beside its PDF as
-- coach-files/<coach's account id>/finances/invoices/<invoice id>.json, orgFactsPath in src/lib/billing/invoicePdfFile.js;
-- an hours invoice's timesheet names each participant). This migration:
--   1. org_invoices_kept: an organisation's invoice whose people have gone, kept until 6 years after its coaching
--      ended, with the day it may go (row security on, no rules: only these functions reach it).
--   2. _org_invoice_people(invoice): the clients an organisation's invoice is for: its own client, its agreement's, its
--      engagement's, and each coaching session or logged time it was drawn from (065's invoice_sources).
--   3. _profile_purge (087's, redefined with one addition): when a funded client's records go (6 years after their
--      coaching ended, 082), each organisation invoice that was for them is listed in org_invoices_kept until 6 years
--      after its own last day (made, issued, due, sent, settled, voided, or their coaching's end, whichever is later).
--      Nothing of it is deleted then: it stays, unlinked from the client record (the links are set null as before) and
--      so from any sign-in. Everything else exactly as 087.
--   4. org_invoices_purge_old(): deletes each listed invoice once its day has passed AND no client it was for is still
--      on record (a team invoice waits for the last of its people), with its credit notes, payments, evidence and
--      sources; its files (the PDF, the facts JSON, evidence, credit-note PDFs and receipts) are queued for the nightly
--      server run to remove from storage (082's storage_purge_queue).
--   5. run_cleanups(): 088's six, plus this one (a seventh, on its own).
-- A funded client's account deletion removes nothing of an organisation's invoice; an organisation invoice no client
-- has gone from is never listed. Additive and safe to run twice. Needs 065, 082, 087 and 088.
-- Test: supabase/182_org_invoices_six_years_test.sql (local stand-in only, never anything hosted).
-- =============================================================================

do $$
begin
  if to_regprocedure('public._profile_purge(uuid)') is null or to_regprocedure('public.money_records_purge_old()') is null
     or to_regprocedure('public.complaint_sends_purge()') is null or to_regclass('public.invoice_sources') is null
     or to_regclass('public.storage_purge_queue') is null then
    raise exception '182 needs 065, 082, 087 and 088 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. what is kept
create table if not exists public.org_invoices_kept (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references public.invoices (id) on delete cascade,
  keep_until  date not null,
  created_at  timestamptz not null default now()
);
comment on table public.org_invoices_kept is
  'An organisation''s invoice whose client has gone (182, B337), kept unlinked until 6 years after its coaching ended, then deleted by run_cleanups once nobody it was for is still on record. Reached only by the clean-up functions.';
create unique index if not exists org_invoices_kept_invoice on public.org_invoices_kept (invoice_id);
alter table public.org_invoices_kept enable row level security;
revoke all on public.org_invoices_kept from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. whom an organisation's invoice is for
create or replace function public._org_invoice_people(p_invoice uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select i.profile_id from public.invoices i where i.id = p_invoice and i.profile_id is not null
  union select a.profile_id from public.invoices i join public.agreements a on a.id = i.agreement_id where i.id = p_invoice and a.profile_id is not null
  union select e.profile_id from public.invoices i join public.engagements e on e.id = i.engagement_id where i.id = p_invoice and e.profile_id is not null
  union select s.profile_id from public.invoice_sources x join public.coach_sessions s on s.id = x.session_id where x.invoice_id = p_invoice and s.profile_id is not null
  union select sp.profile_id from public.invoice_sources x join public.coach_session_people sp on sp.session_id = x.session_id where x.invoice_id = p_invoice and sp.profile_id is not null
  union select e.profile_id from public.invoice_sources x join public.time_entries t on t.id = x.time_entry_id join public.engagements e on e.id = t.engagement_id
         where x.invoice_id = p_invoice and e.profile_id is not null;
$$;
comment on function public._org_invoice_people(uuid) is
  'The clients an organisation''s invoice is for: its own, its agreement''s, its engagement''s, and those of each session or logged time it was drawn from (182).';
revoke all on function public._org_invoice_people(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 3. 087's purge, listing the organisation's invoices
create or replace function public._profile_purge(p_profile uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agreements uuid[];
  v_invoices uuid[];
  v_org_invoices uuid[];
  v_leads uuid[];
  v_keep date;
  v_ended timestamptz;
  v_today date := (now() at time zone 'Europe/London')::date;
  m record;
begin
  -- Records merged into this one are the same person's, and go with it (each keeping its own money as it must).
  for m in select id from public.client_profiles where merged_into = p_profile loop
    perform public._profile_purge(m.id);
  end loop;

  select coalesce(array_agg(id), '{}') into v_agreements from public.agreements where profile_id = p_profile;
  -- The person's own invoices; an organisation's invoice stays with the organisation (it names the organisation as
  -- the payer, whichever person it was for).
  select coalesce(array_agg(id), '{}') into v_invoices from public.invoices
   where organisation_id is null and (profile_id = p_profile or agreement_id = any (v_agreements));
  -- 182 (B337): the organisation's invoices that were for this person, listed below before their links go.
  select coalesce(array_agg(distinct i.id), '{}') into v_org_invoices from public.invoices i
   where i.organisation_id is not null and p_profile in (select public._org_invoice_people(i.id));
  v_ended := public._profile_coaching_ended_all(p_profile);
  -- 087: the money is kept until 5 April six years after the tax year of the last invoice paid, if that's still ahead.
  v_keep := public._profile_money_kept_until(p_profile);
  if v_keep is not null and v_keep < v_today then
    v_keep := null;
  end if;

  -- the stored files (agreement and credit-note PDFs and sponsors' copies have no file written today; queued in case);
  -- the money's own files only when the money goes now
  insert into public.storage_purge_queue (bucket, path)
    select 'client-files', storage_path from public.client_files where profile_id = p_profile
    union select 'coach-files', pdf_path from public.agreement_versions where agreement_id = any (v_agreements) and pdf_path is not null
    union select 'coach-files', storage_path from public.sponsor_signed_copies where agreement_id = any (v_agreements)
    on conflict (bucket, path) do nothing;
  if v_keep is null then
    insert into public.storage_purge_queue (bucket, path)
      select 'coach-files', pdf_path from public.invoices where id = any (v_invoices) and pdf_path is not null
      union select 'coach-files', storage_path from public.invoice_evidence where invoice_id = any (v_invoices)
      union select 'coach-files', pdf_path from public.credit_notes where invoice_id = any (v_invoices) and pdf_path is not null
      union select 'coach-files', receipt_path from public.payments
             where (invoice_id = any (v_invoices) or (profile_id = p_profile and organisation_id is null)) and receipt_path is not null
      on conflict (bucket, path) do nothing;
  end if;

  -- 182: each organisation invoice for this person is kept, unlinked, until 6 years after its coaching ended (the
  -- latest of its own days and this person's coaching), then org_invoices_purge_old deletes it once nobody it was for
  -- is still on record. Nothing of it goes now.
  insert into public.org_invoices_kept (invoice_id, keep_until)
    select i.id, (greatest(i.created_at, i.issued_on::timestamptz, i.due_on::timestamptz, i.sent_at, i.paid_at, i.voided_at, v_ended)
                  at time zone 'Europe/London')::date + interval '6 years'
      from public.invoices i where i.id = any (v_org_invoices)
    on conflict (invoice_id) do update set keep_until = greatest(public.org_invoices_kept.keep_until, excluded.keep_until);

  perform set_config('clarity.purging', 'on', true);
  if v_keep is null then
    -- money: the person's own, now (082)
    delete from public.agreement_cancellations where agreement_id = any (v_agreements) or credit_note_id in (select id from public.credit_notes where invoice_id = any (v_invoices));
    delete from public.credit_notes where invoice_id = any (v_invoices);
    delete from public.payments where invoice_id = any (v_invoices) or (profile_id = p_profile and organisation_id is null and invoice_id is null);
    delete from public.invoice_evidence where invoice_id = any (v_invoices);
    delete from public.invoices where id = any (v_invoices);
  else
    -- money: kept for the tax year, unlinked from the record as an organisation's is; the rest of it goes now
    insert into public.money_records_kept (invoice_id, keep_until)
      select id, v_keep from unnest(v_invoices) as id
      on conflict (invoice_id) where invoice_id is not null do update set keep_until = greatest(public.money_records_kept.keep_until, excluded.keep_until);
    insert into public.money_records_kept (payment_id, keep_until)
      select id, v_keep from public.payments where profile_id = p_profile and organisation_id is null and invoice_id is null
      on conflict (payment_id) where payment_id is not null do update set keep_until = greatest(public.money_records_kept.keep_until, excluded.keep_until);
    -- Kept records still say who paid once the client record has gone (a payment must name its payer).
    update public.invoices i set payer_name = left(p.name, 160)
      from public.client_profiles p where p.id = p_profile and i.id = any (v_invoices) and i.payer_name is null;
    update public.payments pm set payer_name = left(p.name, 160)
      from public.client_profiles p where p.id = p_profile and pm.profile_id = p_profile and pm.payer_name is null
       and (pm.invoice_id = any (v_invoices) or (pm.organisation_id is null and pm.invoice_id is null));
    delete from public.agreement_cancellations where agreement_id = any (v_agreements);
  end if;
  -- agreements, signatures and signed PDFs (an invoice on one keeps its money, unlinked)
  delete from public.link_signatures where version_id in (select id from public.agreement_versions where agreement_id = any (v_agreements));
  delete from public.sponsor_signatures where version_id in (select id from public.agreement_versions where agreement_id = any (v_agreements));
  delete from public.agreement_signed_pdfs where version_id in (select id from public.agreement_versions where agreement_id = any (v_agreements));
  delete from public.agreements where id = any (v_agreements);
  -- copied-in emails on this person's timeline alone
  delete from public.coach_emails e
   where exists (select 1 from public.coach_email_links l where l.email_id = e.id and l.person_kind = 'client' and l.person_id = p_profile)
     and not exists (select 1 from public.coach_email_links l where l.email_id = e.id and not (l.person_kind = 'client' and l.person_id = p_profile));
  delete from public.coach_email_links where person_kind = 'client' and person_id = p_profile;
  -- everything else naming them
  perform public._profile_traces_delete(p_profile);
  -- the lead that became this client, and the leads merged into it
  with recursive l(id) as (
    select id from public.coach_leads where won_profile_id = p_profile
    union select c.id from public.coach_leads c join l on c.merged_into = l.id)
  select coalesce(array_agg(id), '{}') into v_leads from l;
  delete from public.coach_leads where id = any (v_leads);
  -- the client record, with its notes, sessions, summaries, files, check-ins and links
  delete from public.client_profiles where id = p_profile;
  perform set_config('clarity.purging', '', true);
end;
$$;
revoke all on function public._profile_purge(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 4. the organisation's invoice, once its 6 years have passed
create or replace function public.org_invoices_purge_old()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer := 0;
  k record;
  v_today date := (now() at time zone 'Europe/London')::date;
begin
  -- the server (service role), the owner, or a job run in the database itself (no caller's claims), as 087
  if not (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
          or (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = '' and (select auth.uid()) is null)
          or public.is_owner()) then
    raise exception 'Only the owner can do this. Ask them to do it.' using errcode = '42501';
  end if;
  for k in
    select kp.id, kp.invoice_id from public.org_invoices_kept kp
     where kp.keep_until < v_today
       -- a team's invoice waits for the last of its people: nobody it was for is still on record
       and not exists (select 1 from public._org_invoice_people(kp.invoice_id) x(profile_id)
                        join public.client_profiles p on p.id = x.profile_id)
  loop
    -- Each on its own: one that can't be deleted is a warning in the job's log, and the others still go.
    begin
      insert into public.storage_purge_queue (bucket, path)
        select 'coach-files', i.pdf_path from public.invoices i where i.id = k.invoice_id and i.pdf_path is not null
        -- the facts it was sent with (orgFactsPath: <coach's account id>/finances/invoices/<invoice id>.json)
        union select 'coach-files', c.user_id::text || '/finances/invoices/' || i.id::text || '.json'
                from public.invoices i join public.coaches c on c.id = i.coach_id where i.id = k.invoice_id and c.user_id is not null
        union select 'coach-files', storage_path from public.invoice_evidence where invoice_id = k.invoice_id
        union select 'coach-files', pdf_path from public.credit_notes where invoice_id = k.invoice_id and pdf_path is not null
        union select 'coach-files', receipt_path from public.payments where invoice_id = k.invoice_id and receipt_path is not null
        on conflict (bucket, path) do nothing;
      perform set_config('clarity.purging', 'on', true);
      delete from public.agreement_cancellations where credit_note_id in (select id from public.credit_notes where invoice_id = k.invoice_id);
      delete from public.credit_notes where invoice_id = k.invoice_id;
      delete from public.payments where invoice_id = k.invoice_id;
      delete from public.invoice_evidence where invoice_id = k.invoice_id;
      delete from public.invoice_sources where invoice_id = k.invoice_id;
      delete from public.money_records_kept where invoice_id = k.invoice_id;
      delete from public.invoices where id = k.invoice_id;
      delete from public.org_invoices_kept where id = k.id;
      perform set_config('clarity.purging', '', true);
      n := n + 1;
    exception when others then
      perform set_config('clarity.purging', '', true);
      raise warning '182: a kept organisation invoice couldn''t be deleted (%): %', k.id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
comment on function public.org_invoices_purge_old() is
  'Deletes an organisation''s invoice whose clients have gone once 6 years after its coaching ended have passed, with its money rows and files (182, B337). Run daily by run_cleanups.';
revoke all on function public.org_invoices_purge_old() from public, anon, authenticated;
grant execute on function public.org_invoices_purge_old() to authenticated; -- the owner (the function checks)

-- ---------------------------------------------------------------- 5. the daily job, with a seventh clean-up
create or replace function public.run_cleanups()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare g integer; a integer; c integer; mo integer; le integer; co integer; oi integer;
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
  begin oi := public.org_invoices_purge_old();
  exception when others then raise warning '182: the organisation invoice clean-up stopped: %', sqlerrm; end;
  return jsonb_build_object('guests', g, 'health_checks', a, 'coaching_records', c, 'money_records', mo, 'leads', le, 'complaint_sends', co, 'org_invoices', oi);
end;
$$;
comment on function public.run_cleanups() is
  'Run by pg_cron every day at 03:40 (081, cron job clarity-cleanups): guests and outside Health Checks 2 years after the last visit; a deleted account''s coaching records 6 years after the coaching ended (082), its invoices and payments 6 years after the end of the tax year of the last invoice paid (087), and the organisation invoices that were for them 6 years after their coaching ended (182); leads 2 years after the last contact (087); the complaints form''s scrambled forms after a day (088).';
revoke all on function public.run_cleanups() from public, anon, authenticated, service_role;

select public.record_migration(182, '182_org_invoices_six_years');

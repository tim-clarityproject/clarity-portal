-- =============================================================================
-- 087: invoices kept to the tax year, and leads kept 2 years (legal final, 4 Dec 2026).
--
-- Two retention promises in the final legal text, kept by the nightly clean-up (081's run_cleanups, 03:40):
--
--   A. Decision 18 (Tim, 2 Dec): a deleted account's invoice and payment records are kept for 6 years from the end of
--      the UK tax year (5 April) in which the last invoice was paid, not 6 years from when the coaching ended (082).
--      The rest of the coaching records still go 6 years after the coaching ended, exactly as 082 does.
--      1. _uk_tax_year_end(at): the 5 April that ends the UK tax year holding that moment (UK time).
--      2. _profile_money_kept_until(profile): 5 April six years after the end of the tax year of the person's last
--         invoice paid (or, when none was ever paid, of the last invoice made); null when there are none. Only the
--         person's own money (an organisation's invoices stay with the organisation, as 082).
--      3. money_records_kept: the invoices and payments a purge keeps for the tax year, with the day they may go
--         (row security on, no rules: only these functions reach it).
--      4. _profile_purge (082's, redefined): when the money must still be kept, the invoices, their payments, credit
--         notes, reminders and stored PDFs stay (unlinked from the deleted record, as an organisation's do) and are
--         listed in money_records_kept; everything else goes as before. When it needn't be kept, exactly 082.
--      5. money_records_purge_old(): deletes what money_records_kept lists once its day has passed, files queued for
--         the nightly server run to remove from storage (082's storage_purge_queue).
--
--   B. Part 2 item 6: an enquiry (a lead that never became a client) is kept for 2 years after the last contact, then
--      deleted.
--      6. _lead_last_contact(lead): the latest contact: made, last contact, a timeline line, a booking, an email on its
--         timeline, a proposal, a to-do or a guest link about them, won or cold, and any planned step (never later than
--         today), with every lead merged into it.
--      7. _lead_purge(lead): the lead, the leads merged into it, its timeline, the emails on its timeline alone, its own
--         bookings and their calendar entries once over, proposals and to-dos about the lead alone.
--      8. leads_purge_old(): each lead not won, more than 2 years after its last contact, on its own.
--
--   9. run_cleanups(): 081's and 082's three, plus the money records and the leads, each on its own.
--
-- Nothing is deleted on the day it runs that 082 wouldn't already have deleted, except leads over 2 years since the last
-- contact. Additive and safe to run twice. Needs 052, 061, 062, 065 and 082.
-- Tests: supabase/087_tax_year_and_leads_test.sql and supabase/087_tax_year_and_leads_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public._profile_purge(uuid)') is null or to_regprocedure('public.coaching_records_purge_old()') is null
     or to_regclass('public.coach_lead_events') is null or to_regclass('public.storage_purge_queue') is null then
    raise exception '087 needs 052 and 082 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the UK tax year
create or replace function public._uk_tax_year_end(p_at timestamptz)
returns date
language sql
stable
set search_path = ''
as $$
  select case when d <= make_date(extract(year from d)::int, 4, 5) then make_date(extract(year from d)::int, 4, 5)
              else make_date(extract(year from d)::int + 1, 4, 5) end
  from (select (p_at at time zone 'Europe/London')::date as d) x;
$$;
comment on function public._uk_tax_year_end(timestamptz) is
  'The 5 April that ends the UK tax year holding this moment, on UK time (087).';
revoke all on function public._uk_tax_year_end(timestamptz) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 2. how long a person's money is kept
create or replace function public._profile_money_kept_until(p_profile uuid)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_agreements uuid[];
  v_invoices uuid[];
  v_last timestamptz;
  v_end date;
begin
  select coalesce(array_agg(id), '{}') into v_agreements from public.agreements where profile_id = p_profile;
  -- The person's own invoices (as 082's purge): an organisation's stay with the organisation.
  select coalesce(array_agg(id), '{}') into v_invoices from public.invoices
   where organisation_id is null and (profile_id = p_profile or agreement_id = any (v_agreements));
  v_last := greatest(
    (select max(paid_at) from public.invoices where id = any (v_invoices)),
    (select max(paid_at) from public.payments
      where invoice_id = any (v_invoices) or (profile_id = p_profile and organisation_id is null)));
  if v_last is null then
    -- Nothing was ever paid: the last invoice made counts.
    v_last := (select max(greatest(created_at, issued_on::timestamptz, sent_at, voided_at)) from public.invoices where id = any (v_invoices));
  end if;
  if v_last is null then
    return null;
  end if;
  v_end := public._uk_tax_year_end(v_last);
  return make_date(extract(year from v_end)::int + 6, 4, 5);
end;
$$;
comment on function public._profile_money_kept_until(uuid) is
  'The last day a person''s own invoice and payment records are kept: 5 April six years after the end of the UK tax year of their last invoice paid (087).';
revoke all on function public._profile_money_kept_until(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 3. what is kept for the tax year
create table if not exists public.money_records_kept (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid references public.invoices (id) on delete cascade,
  payment_id  uuid references public.payments (id) on delete cascade,
  keep_until  date not null,
  created_at  timestamptz not null default now(),
  check ((invoice_id is null) <> (payment_id is null))
);
comment on table public.money_records_kept is
  'A deleted account''s invoices and payments kept after its other coaching records went, until the tax year''s 6 years have passed (087). Reached only by the clean-up functions.';
create unique index if not exists money_records_kept_invoice on public.money_records_kept (invoice_id) where invoice_id is not null;
create unique index if not exists money_records_kept_payment on public.money_records_kept (payment_id) where payment_id is not null;
alter table public.money_records_kept enable row level security;
revoke all on public.money_records_kept from public, anon, authenticated;

-- ---------------------------------------------------------------- 4. 082's purge, keeping the money for the tax year
create or replace function public._profile_purge(p_profile uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agreements uuid[];
  v_invoices uuid[];
  v_leads uuid[];
  v_keep date;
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

comment on function public.coaching_records_purge_old() is
  'Deletes a deleted account''s coaching records 6 years after the coaching ended (082); its invoices and payments stay until 6 years after the end of the UK tax year of the last invoice paid (087). Run daily by run_cleanups.';

-- 082's clean-up, with one change (the functionality tester): when the coaching ended counts the records merged into
-- this one too (049's merge moves notes and files but not sessions, agreements or invoices), so a merged record's later
-- coaching never goes early with the record it was merged into.
create or replace function public._profile_coaching_ended_all(p_profile uuid)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- the record and every record merged into it, as a set (a loop of merges ends: the break-it tester)
  return (with recursive f(id) as (
            select p_profile
            union
            select c.id from public.client_profiles c join f on c.merged_into = f.id)
          select max(public._profile_coaching_ended(id)) from f);
end;
$$;
revoke all on function public._profile_coaching_ended_all(uuid) from public, anon, authenticated, service_role;

create or replace function public.coaching_records_purge_old()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer := 0;
  p record;
begin
  if not (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
          or (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = '' and (select auth.uid()) is null)
          or public.is_owner()) then
    raise exception 'Only the owner can do this. Ask them to do it.' using errcode = '42501';
  end if;
  for p in
    select id from public.client_profiles
     where account_deleted_at is not null and user_id is null and merged_into is null
       and coalesce(public._profile_coaching_ended_all(id), account_deleted_at) < now() - interval '6 years'
  loop
    begin
      perform public._profile_purge(p.id);
      n := n + 1;
    exception when others then
      raise warning '087: a deleted account''s coaching records couldn''t be deleted (%): %', p.id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public.coaching_records_purge_old() from public, anon, authenticated;
grant execute on function public.coaching_records_purge_old() to authenticated; -- the owner (the function checks)

-- ---------------------------------------------------------------- 5. the money, once the tax year's 6 years have passed
create or replace function public.money_records_purge_old()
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
  -- the server (service role), the owner, or a job run in the database itself (no caller's claims), as 081 and 082
  if not (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
          or (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = '' and (select auth.uid()) is null)
          or public.is_owner()) then
    raise exception 'Only the owner can do this. Ask them to do it.' using errcode = '42501';
  end if;
  for k in select id, invoice_id, payment_id from public.money_records_kept where keep_until < v_today loop
    -- Each on its own: one that can't be deleted is a warning in the job's log, and the others still go.
    begin
      if k.invoice_id is not null then
        insert into public.storage_purge_queue (bucket, path)
          select 'coach-files', pdf_path from public.invoices where id = k.invoice_id and pdf_path is not null
          union select 'coach-files', storage_path from public.invoice_evidence where invoice_id = k.invoice_id
          union select 'coach-files', pdf_path from public.credit_notes where invoice_id = k.invoice_id and pdf_path is not null
          union select 'coach-files', receipt_path from public.payments where invoice_id = k.invoice_id and receipt_path is not null
          on conflict (bucket, path) do nothing;
        delete from public.agreement_cancellations where credit_note_id in (select id from public.credit_notes where invoice_id = k.invoice_id);
        delete from public.credit_notes where invoice_id = k.invoice_id;
        delete from public.payments where invoice_id = k.invoice_id;
        delete from public.invoice_evidence where invoice_id = k.invoice_id;
        delete from public.invoices where id = k.invoice_id;
      else
        insert into public.storage_purge_queue (bucket, path)
          select 'coach-files', receipt_path from public.payments where id = k.payment_id and receipt_path is not null
          on conflict (bucket, path) do nothing;
        delete from public.payments where id = k.payment_id;
      end if;
      delete from public.money_records_kept where id = k.id;
      n := n + 1;
    exception when others then
      raise warning '087: a kept invoice or payment couldn''t be deleted (%): %', k.id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
comment on function public.money_records_purge_old() is
  'Deletes the invoices and payments a purge kept for the tax year once 6 years from the end of that tax year have passed (087). Run daily by run_cleanups.';
revoke all on function public.money_records_purge_old() from public, anon, authenticated;
grant execute on function public.money_records_purge_old() to authenticated; -- the owner (the function checks)

-- ---------------------------------------------------------------- 6. a lead's last contact
create or replace function public._lead_own_contact(p_lead uuid)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l record;
  v_now timestamptz := now();
begin
  select * into l from public.coach_leads where id = p_lead;
  if not found then
    return null;
  end if;
  -- Every time a coach can set is counted no later than today (the break-it tester: one date typed in the future must
  -- never keep an enquiry for ever), and a missing time never counts (least() skips a null, so each is capped only when
  -- it is there).
  return greatest(
    least(l.created_at, v_now),
    nullif(least(l.last_contact_on::timestamptz, v_now), case when l.last_contact_on is null then v_now end),
    nullif(least(l.won_at, v_now), case when l.won_at is null then v_now end),
    nullif(least(l.cold_at, v_now), case when l.cold_at is null then v_now end),
    nullif(least(l.next_step_on::timestamptz, v_now), case when l.next_step_on is null then v_now end),
    nullif(least(l.cold_check_on::timestamptz, v_now), case when l.cold_check_on is null then v_now end),
    (select least(max(greatest(e.happened_at, e.happened_on::timestamptz, e.created_at)), v_now) from public.coach_lead_events e where e.lead_id = p_lead having count(*) > 0),
    (select least(max(greatest(b.starts_at, b.created_at, b.moved_at, b.cancelled_at)), v_now) from public.coach_bookings b where b.lead_id = p_lead having count(*) > 0),
    (select least(max(greatest(m.sent_at, m.created_at)), v_now) from public.coach_email_links k join public.coach_emails m on m.id = k.email_id
      where k.person_kind = 'lead' and k.person_id = p_lead having count(*) > 0),
    (select least(max(greatest(p.created_at, p.sent_at, p.last_opened_at)), v_now) from public.proposals p where p.lead_id = p_lead having count(*) > 0),
    (select least(max(greatest(t.created_at, t.planned_on::timestamptz, t.due_on::timestamptz, t.done_at)), v_now) from public.coach_todos t where t.lead_id = p_lead having count(*) > 0),
    (select least(max(greatest(g.created_at, g.first_used_at, g.finished_at)), v_now) from public.guest_links g where g.lead_id = p_lead having count(*) > 0));
end;
$$;
revoke all on function public._lead_own_contact(uuid) from public, anon, authenticated, service_role;

-- A lead and every lead merged into it, however deep, as a set: a loop of merges ends (the break-it tester).
create or replace function public._lead_family(p_lead uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  with recursive f(id) as (
    select p_lead
    union
    select c.id from public.coach_leads c join f on c.merged_into = f.id)
  select id from f;
$$;
revoke all on function public._lead_family(uuid) from public, anon, authenticated, service_role;

-- Whether a lead is part of a loop of merges (only possible before 087's guard): walking up its merges comes back to it.
create or replace function public._lead_in_loop(p_lead uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive up(id) as (
    select merged_into from public.coach_leads where id = p_lead and merged_into is not null
    union
    select c.merged_into from public.coach_leads c join up on c.id = up.id where c.merged_into is not null)
  select exists (select 1 from up where id = p_lead);
$$;
revoke all on function public._lead_in_loop(uuid) from public, anon, authenticated, service_role;

create or replace function public._lead_last_contact(p_lead uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select max(public._lead_own_contact(id)) from public._lead_family(p_lead) as id;
$$;
comment on function public._lead_last_contact(uuid) is
  'A lead''s last contact (087): the latest of its own times and everything about it, with every lead merged into it; a planned step counts as today, and no time counts later than today.';
revoke all on function public._lead_last_contact(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 7. deleting a lead
create or replace function public._lead_purge(p_lead uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m uuid;
begin
  -- the leads merged into this one first (a set, so a loop of merges ends)
  for m in select id from public._lead_family(p_lead) as id where id <> p_lead loop
    perform public._lead_purge_one(m);
  end loop;
  perform public._lead_purge_one(p_lead);
end;
$$;
revoke all on function public._lead_purge(uuid) from public, anon, authenticated, service_role;

create or replace function public._lead_purge_one(p_lead uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- copied-in emails on this lead's timeline alone
  delete from public.coach_emails e
   where exists (select 1 from public.coach_email_links k where k.email_id = e.id and k.person_kind = 'lead' and k.person_id = p_lead)
     and not exists (select 1 from public.coach_email_links k where k.email_id = e.id and not (k.person_kind = 'lead' and k.person_id = p_lead));
  delete from public.coach_email_links where person_kind = 'lead' and person_id = p_lead;
  -- their own bookings (never a client's), with the calendar entries of the ones that are over
  delete from public.coach_cal_items i
   where i.profile_id is null and i.session_id is null and i.ends_at < now()
     and i.id in (select b.item_id from public.coach_bookings b where b.lead_id = p_lead and b.profile_id is null and b.item_id is not null);
  delete from public.coach_bookings where lead_id = p_lead and profile_id is null;
  -- proposals and to-dos about the lead alone
  delete from public.proposals where lead_id = p_lead and profile_id is null and agreement_id is null;
  delete from public.coach_todos where lead_id = p_lead and profile_id is null;
  -- the lead, with its timeline and merges (they follow it)
  delete from public.coach_leads where id = p_lead;
end;
$$;
revoke all on function public._lead_purge_one(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 8. 2 years after the last contact
create or replace function public.leads_purge_old()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer := 0;
  l record;
begin
  if not (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
          or (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = '' and (select auth.uid()) is null)
          or public.is_owner()) then
    raise exception 'Only the owner can do this. Ask them to do it.' using errcode = '42501';
  end if;
  -- Leads that became clients follow the client's records (082); merged leads follow the lead they were merged into.
  for l in
    select id from public.coach_leads
     where won_profile_id is null
       -- the top of each family; a loop of merges has no top, so each of its leads is taken (the break-it tester)
       and (merged_into is null or public._lead_in_loop(id))
       and coalesce(public._lead_last_contact(id), created_at) < now() - interval '2 years'
  loop
    begin
      perform public._lead_purge(l.id);
      n := n + 1;
    exception when others then
      raise warning '087: a lead couldn''t be deleted (%): %', l.id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
comment on function public.leads_purge_old() is
  'Deletes each lead that never became a client 2 years after the last contact (087). Run daily by run_cleanups.';
revoke all on function public.leads_purge_old() from public, anon, authenticated;
grant execute on function public.leads_purge_old() to authenticated; -- the owner (the function checks)

-- ---------------------------------------------------------------- 8a. no loops of merges (the break-it tester)
-- A lead or a client record can't be merged, directly or through others, into itself. (A record merged into itself is
-- already refused by 052's check.)
create or replace function public.merged_into_no_loop()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_at uuid := new.merged_into;
  v_steps integer := 0;
begin
  if new.merged_into is null or (tg_op = 'UPDATE' and new.merged_into is not distinct from old.merged_into) then
    return new;
  end if;
  while v_at is not null and v_steps < 1000 loop
    if v_at = new.id then
      raise exception 'These can''t be merged into each other.' using errcode = '23514';
    end if;
    execute format('select merged_into from public.%I where id = $1', tg_table_name) into v_at using v_at;
    v_steps := v_steps + 1;
  end loop;
  return new;
end;
$$;
revoke all on function public.merged_into_no_loop() from public, anon, authenticated, service_role;
drop trigger if exists merged_into_no_loop on public.coach_leads;
create trigger merged_into_no_loop before insert or update of merged_into on public.coach_leads
  for each row execute function public.merged_into_no_loop();
drop trigger if exists merged_into_no_loop on public.client_profiles;
create trigger merged_into_no_loop before insert or update of merged_into on public.client_profiles
  for each row execute function public.merged_into_no_loop();

-- ---------------------------------------------------------------- 9. the daily job (081's and 082's, with two more)
create or replace function public.run_cleanups()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare g integer; a integer; c integer; mo integer; le integer;
begin
  -- Each clean-up on its own, so one that fails never stops the others; a failure is a warning in the job's log.
  begin g := public.guest_purge_old();
  exception when others then raise warning '087: the guest clean-up stopped: %', sqlerrm; end;
  begin a := public.alignment_purge_old();
  exception when others then raise warning '087: the Health Check clean-up stopped: %', sqlerrm; end;
  begin c := public.coaching_records_purge_old();
  exception when others then raise warning '087: the coaching records clean-up stopped: %', sqlerrm; end;
  begin mo := public.money_records_purge_old();
  exception when others then raise warning '087: the invoice and payment clean-up stopped: %', sqlerrm; end;
  begin le := public.leads_purge_old();
  exception when others then raise warning '087: the leads clean-up stopped: %', sqlerrm; end;
  return jsonb_build_object('guests', g, 'health_checks', a, 'coaching_records', c, 'money_records', mo, 'leads', le);
end;
$$;
comment on function public.run_cleanups() is
  'Run by pg_cron every day at 03:40 (081, cron job clarity-cleanups): guests and outside Health Checks 2 years after the last visit; a deleted account''s coaching records 6 years after the coaching ended (082), its invoices and payments 6 years after the end of the tax year of the last invoice paid (087); leads 2 years after the last contact (087).';
revoke all on function public.run_cleanups() from public, anon, authenticated, service_role;

select public.record_migration(87, '087_tax_year_and_leads');

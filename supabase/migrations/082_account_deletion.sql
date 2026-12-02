-- =============================================================================
-- 082: deleting an account (Friday pack 2, part 2; Tim's choice, 2 Dec: 6 years, then delete).
--
-- Before 082, deleting a coaching client's account failed outright: the sign-in's removal clears
-- client_profiles.user_id, which 049's guard refuses ("An account is linked when the person accepts their invite."),
-- so delete-user answered with an error. Now:
--
--   1. Everything personal goes straight away, as before (every personal table follows the sign-in, 024 to 080).
--   2. The coaching records stay, unlinked from the sign-in: the client record, session notes and summaries, copied-in
--      emails, invoices and signed agreements (client_profiles.account_deleted_at marks them). The person's links end
--      at once (one-click links, portal invites).
--   3. A client record with no coaching (no session, sent agreement, invoice, payment, note, file, email or
--      commitment) is deleted with the account: nothing is kept.
--   4. coaching_records_purge_old(): 6 years after the coaching ended (the latest session, agreement end, invoice,
--      payment or note), a deleted account's coaching records are deleted, every part of them; the files they hold
--      are queued (storage_purge_queue) for the nightly server run to remove from storage (billing-nightly).
--      An organisation's own invoices stay with the organisation.
--   5. run_cleanups() (081) runs it every day at 03:40.
-- Outside Health Checks follow 081's 2 years (their link to the account was already cleared on deletion).
--
-- Additive and safe to run twice. Needs 049, 050, 061, 064, 065, 073 and 081.
-- Tests: supabase/082_account_deletion_test.sql and supabase/082_account_deletion_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.run_cleanups()') is null or to_regclass('public.agreement_signed_pdfs') is null
     or to_regclass('public.one_click_links') is null or to_regclass('public.portal_invite_links') is null then
    raise exception '082 needs 064, 065, 073 and 081 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the mark, and the files to remove
alter table public.client_profiles add column if not exists account_deleted_at timestamptz;
comment on column public.client_profiles.account_deleted_at is
  'When the client deleted their account (082). The coaching records stay, unlinked, for 6 years after the coaching ended (coaching_records_purge_old).';
create index if not exists client_profiles_account_deleted_idx on public.client_profiles (account_deleted_at) where account_deleted_at is not null;

create table if not exists public.storage_purge_queue (
  id         bigint generated always as identity primary key,
  bucket     text not null check (bucket in ('client-files', 'coach-files')),
  path       text not null check (char_length(path) between 1 and 500),
  queued_at  timestamptz not null default now(),
  unique (bucket, path)
);
comment on table public.storage_purge_queue is
  'Stored files of deleted coaching records, waiting for the nightly server run to remove them from storage (082). The server''s alone.';
alter table public.storage_purge_queue enable row level security;
revoke all on table public.storage_purge_queue from public, anon, authenticated;
grant select, delete on table public.storage_purge_queue to service_role;

-- The mark is the database's alone: only the account's deletion sets it (never a coach, a client or the server), so
-- nobody can start the 6 years early.
create or replace function public.client_profiles_deleted_mark()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- The person comes back (accepts a new invite, 049's linking): the record is theirs again, so the mark goes.
  if tg_op = 'UPDATE' and old.user_id is null and new.user_id is not null and old.account_deleted_at is not null
     and coalesce(current_setting('clarity.linking', true), '') = 'on' then
    new.account_deleted_at := null;
    return new;
  end if;
  if (tg_op = 'INSERT' and new.account_deleted_at is not null)
     or (tg_op = 'UPDATE' and new.account_deleted_at is distinct from old.account_deleted_at) then
    if coalesce(current_setting('clarity.deleting', true), '') <> 'on'
       or current_user in ('authenticated', 'anon', 'service_role') then
      raise exception 'That is set when the client deletes their account.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.client_profiles_deleted_mark() from public, anon, authenticated, service_role;
drop trigger if exists client_profiles_deleted_mark on public.client_profiles;
create trigger client_profiles_deleted_mark before insert or update on public.client_profiles
  for each row execute function public.client_profiles_deleted_mark();

-- ---------------------------------------------------------------- 2. what counts as coaching, and when it ended
create or replace function public._profile_has_coaching(p_profile uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.coach_sessions s where s.profile_id = p_profile)
      or exists (select 1 from public.coach_session_people sp where sp.profile_id = p_profile)
      or exists (select 1 from public.agreements a join public.agreement_versions v on v.agreement_id = a.id
                  where a.profile_id = p_profile and v.status <> 'draft')
      or exists (select 1 from public.invoices i where i.profile_id = p_profile)
      or exists (select 1 from public.payments pm where pm.profile_id = p_profile)
      or exists (select 1 from public.engagements e where e.profile_id = p_profile)
      or exists (select 1 from public.client_notes n where n.profile_id = p_profile)
      or exists (select 1 from public.client_files cf where cf.profile_id = p_profile)
      or exists (select 1 from public.client_check_ins ci where ci.profile_id = p_profile)
      or exists (select 1 from public.coach_session_action_people ap where ap.profile_id = p_profile)
      or exists (select 1 from public.coach_email_links el where el.person_kind = 'client' and el.person_id = p_profile);
$$;
revoke all on function public._profile_has_coaching(uuid) from public, anon, authenticated, service_role;

-- When the coaching ended: the latest time anything in the coaching records happened or was made, the server's own
-- times included (an agreement's sending and signing, its terms' end, invoices, payments), so deleting a session or
-- editing a date can never bring the end forward past them. The client record's own date never counts, and nor does
-- a later small edit (updated_at).
create or replace function public._profile_coaching_ended(p_profile uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    (select max(greatest(s.starts_at, s.created_at, s.recap_sent_at)) from public.coach_sessions s where s.profile_id = p_profile),
    (select max(greatest(s.starts_at, s.created_at, s.recap_sent_at)) from public.coach_session_people sp join public.coach_sessions s on s.id = sp.session_id where sp.profile_id = p_profile),
    (select max(greatest(ap.happened_at, ap.done_at, ap.placed_at)) from public.coach_session_action_people ap where ap.profile_id = p_profile),
    (select max(greatest(a.created_at, a.ends_on::timestamptz, a.ending_on::timestamptz, a.approved_at)) from public.agreements a where a.profile_id = p_profile),
    (select max(greatest(v.created_at, v.sent_at, v.client_signed_at, v.coach_signed_at, v.sponsor_signed_at,
                         case when v.terms ->> 'endsOn' ~ '^\d{4}-\d{2}-\d{2}$' then (v.terms ->> 'endsOn')::date::timestamptz end))
       from public.agreement_versions v join public.agreements a on a.id = v.agreement_id where a.profile_id = p_profile),
    (select max(greatest(i.created_at, i.issued_on::timestamptz, i.due_on::timestamptz, i.sent_at, i.paid_at, i.voided_at))
       from public.invoices i where i.profile_id = p_profile),
    (select max(greatest(pm.paid_at, pm.created_at)) from public.payments pm where pm.profile_id = p_profile),
    (select max(greatest(e.created_at, e.ends_on::timestamptz)) from public.engagements e where e.profile_id = p_profile),
    (select max(greatest(t.started_at, t.created_at)) from public.time_entries t join public.engagements e on e.id = t.engagement_id where e.profile_id = p_profile),
    (select max(n.created_at) from public.client_notes n where n.profile_id = p_profile),
    (select max(cf.created_at) from public.client_files cf where cf.profile_id = p_profile),
    (select max(greatest(ci.created_at, ci.done_at)) from public.client_check_ins ci where ci.profile_id = p_profile),
    (select max(greatest(e.sent_at, e.created_at)) from public.coach_email_links l join public.coach_emails e on e.id = l.email_id
      where l.person_kind = 'client' and l.person_id = p_profile));
$$;
revoke all on function public._profile_coaching_ended(uuid) from public, anon, authenticated, service_role;

-- What else names the person and goes with them: calendar entries, bookings and their links, to-dos about them, group,
-- poll and calendar-guest places, proposals, guest links the coach sent them, the Network person and Fathom's
-- recordings of their sessions. (The coach's expenses and data requests stay: the coach's own books and log.)
create or replace function public._profile_traces_delete(p_profile uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.fathom_recordings where session_id in (select id from public.coach_sessions where profile_id = p_profile);
  delete from public.coach_cal_items where profile_id = p_profile or session_id in (select id from public.coach_sessions where profile_id = p_profile);
  delete from public.coach_booking_links where profile_id = p_profile;
  delete from public.coach_bookings where profile_id = p_profile;
  delete from public.coach_todos where profile_id = p_profile;
  delete from public.coach_group_members where profile_id = p_profile;
  delete from public.coach_cal_guests where profile_id = p_profile;
  delete from public.coach_poll_people where profile_id = p_profile;
  delete from public.proposals where profile_id = p_profile;
  delete from public.guest_links where profile_id = p_profile;
  delete from public.network_people where profile_id = p_profile;
end;
$$;
revoke all on function public._profile_traces_delete(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 3. when the account is deleted
create or replace function public._account_deleting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
begin
  for p in select id from public.client_profiles where user_id = old.id loop
    if public._profile_has_coaching(p.id) then
      perform set_config('clarity.linking', 'on', true);
      perform set_config('clarity.deleting', 'on', true);
      update public.client_profiles set user_id = null, account_deleted_at = now() where id = p.id;
      perform set_config('clarity.deleting', '', true);
      perform set_config('clarity.linking', '', true);
      -- Personal, not coaching: birthday, partner and children go now.
      delete from public.client_about where profile_id = p.id;
      -- Every way in for the person ends now.
      update public.one_click_links set ended_at = now(), ended_by = 'client' where profile_id = p.id and ended_at is null;
      update public.portal_invite_links set ended_at = now() where profile_id = p.id and ended_at is null;
      update public.coach_booking_links set revoked_at = now() where profile_id = p.id and revoked_at is null;
      update public.agreement_quotes q set status = 'withdrawn'
        from public.agreements a where a.id = q.agreement_id and a.profile_id = p.id and q.status in ('draft', 'sent');
    else
      -- No coaching: nothing is kept. Draft agreements and everything naming them go too.
      insert into public.storage_purge_queue (bucket, path)
        select 'client-files', cf.storage_path from public.client_files cf where cf.profile_id = p.id
        on conflict (bucket, path) do nothing;
      perform public._profile_traces_delete(p.id);
      delete from public.agreements a where a.profile_id = p.id;
      delete from public.coach_leads where won_profile_id = p.id;
      perform set_config('clarity.linking', 'on', true);
      delete from public.client_profiles where id = p.id;
      perform set_config('clarity.linking', '', true);
    end if;
  end loop;
  return old;
end;
$$;
comment on function public._account_deleting() is
  'Before a sign-in is deleted (082): a client record with coaching is unlinked and marked, its personal details and links gone; one with none is deleted.';
revoke all on function public._account_deleting() from public, anon, authenticated, service_role;
drop trigger if exists account_deleting_082 on auth.users;
create trigger account_deleting_082 before delete on auth.users
  for each row execute function public._account_deleting();

-- ---------------------------------------------------------------- 4. six years after the coaching ended
-- 064's guard, with one way through: the purge alone (clarity.purging, set only inside _profile_purge).
create or replace function public.agreement_signed_pdfs_kept()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and coalesce(current_setting('clarity.purging', true), '') = 'on'
     and current_user not in ('authenticated', 'anon', 'service_role') then
    return old;
  end if;
  raise exception 'A signed agreement''s PDF is kept as it was made.' using errcode = '23514';
end;
$$;
revoke all on function public.agreement_signed_pdfs_kept() from public, anon, authenticated, service_role;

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
  m record;
begin
  -- Records merged into this one are the same person's, and go with it.
  for m in select id from public.client_profiles where merged_into = p_profile loop
    perform public._profile_purge(m.id);
  end loop;

  select coalesce(array_agg(id), '{}') into v_agreements from public.agreements where profile_id = p_profile;
  -- The person's own invoices; an organisation's invoice stays with the organisation (it names the organisation as
  -- the payer, whichever person it was for).
  select coalesce(array_agg(id), '{}') into v_invoices from public.invoices
   where organisation_id is null and (profile_id = p_profile or agreement_id = any (v_agreements));

  -- the stored files (agreement and credit-note PDFs and sponsors' copies have no file written today; queued in case)
  insert into public.storage_purge_queue (bucket, path)
    select 'client-files', storage_path from public.client_files where profile_id = p_profile
    union select 'coach-files', pdf_path from public.invoices where id = any (v_invoices) and pdf_path is not null
    union select 'coach-files', storage_path from public.invoice_evidence where invoice_id = any (v_invoices)
    union select 'coach-files', pdf_path from public.credit_notes where invoice_id = any (v_invoices) and pdf_path is not null
    union select 'coach-files', receipt_path from public.payments
           where (invoice_id = any (v_invoices) or (profile_id = p_profile and organisation_id is null)) and receipt_path is not null
    union select 'coach-files', pdf_path from public.agreement_versions where agreement_id = any (v_agreements) and pdf_path is not null
    union select 'coach-files', storage_path from public.sponsor_signed_copies where agreement_id = any (v_agreements)
    on conflict (bucket, path) do nothing;

  perform set_config('clarity.purging', 'on', true);
  -- money: the person's own
  delete from public.agreement_cancellations where agreement_id = any (v_agreements) or credit_note_id in (select id from public.credit_notes where invoice_id = any (v_invoices));
  delete from public.credit_notes where invoice_id = any (v_invoices);
  delete from public.payments where invoice_id = any (v_invoices) or (profile_id = p_profile and organisation_id is null and invoice_id is null);
  delete from public.invoice_evidence where invoice_id = any (v_invoices);
  delete from public.invoices where id = any (v_invoices);
  -- agreements, signatures and signed PDFs (an organisation's invoice on one keeps its money, unlinked)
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
  -- the server (service role), the owner, or a job run in the database itself (no caller's claims), as 081
  if not (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
          or (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = '' and (select auth.uid()) is null)
          or public.is_owner()) then
    raise exception 'Only the owner can do this. Ask them to do it.' using errcode = '42501';
  end if;
  for p in
    select id from public.client_profiles
     where account_deleted_at is not null and user_id is null and merged_into is null
       and coalesce(public._profile_coaching_ended(id), account_deleted_at) < now() - interval '6 years'
  loop
    -- Each record on its own: one that can't be deleted is a warning in the job's log, and the others still go.
    begin
      perform public._profile_purge(p.id);
      n := n + 1;
    exception when others then
      raise warning '082: a deleted account''s coaching records couldn''t be deleted (%): %', p.id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
comment on function public.coaching_records_purge_old() is
  'Deletes a deleted account''s coaching records 6 years after the coaching ended (082). Run daily by run_cleanups.';
revoke all on function public.coaching_records_purge_old() from public, anon, authenticated;
grant execute on function public.coaching_records_purge_old() to authenticated; -- the owner (the function checks)

-- ---------------------------------------------------------------- 5. the daily job (081's, with the third clean-up)
create or replace function public.run_cleanups()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare g integer; a integer; c integer;
begin
  -- Each clean-up on its own, so one that fails never stops the others; a failure is a warning in the job's log.
  begin g := public.guest_purge_old();
  exception when others then raise warning '082: the guest clean-up stopped: %', sqlerrm; end;
  begin a := public.alignment_purge_old();
  exception when others then raise warning '082: the Health Check clean-up stopped: %', sqlerrm; end;
  begin c := public.coaching_records_purge_old();
  exception when others then raise warning '082: the coaching records clean-up stopped: %', sqlerrm; end;
  return jsonb_build_object('guests', g, 'health_checks', a, 'coaching_records', c);
end;
$$;
comment on function public.run_cleanups() is
  'Run by pg_cron every day at 03:40 (081, cron job clarity-cleanups): guests and outside Health Checks 2 years after the last visit; a deleted account''s coaching records 6 years after the coaching ended (082).';
revoke all on function public.run_cleanups() from public, anon, authenticated, service_role;

select public.record_migration(82, '082_account_deletion');

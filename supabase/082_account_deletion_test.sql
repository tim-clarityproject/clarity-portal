-- =============================================================================
-- 082_account_deletion_test.sql
-- Checks supabase/migrations/082_account_deletion.sql. RUN ORDER: after 082 (twice is fine), then
-- 082_account_deletion_breakit_test.sql. Dry run only, on a local stand-in or the test project. Everything it makes
-- is undone at the end.
--
-- WHAT IT CHECKS
--   a  a coaching client can delete their account (before 082 it was refused), and everything personal goes at once
--   b  the coaching records stay, unlinked from the sign-in and marked; the person's links end at once
--   c  a client with no coaching has nothing kept: the client record (and a draft agreement) go with the account
--   d  6 years after the coaching ended, every part of the records goes: the client record, sessions, summaries and
--      their commitments, notes, files (queued for storage), copied-in emails on their timeline alone, invoices and
--      payments, signed agreements with their signed PDFs, and the lead that became the client; an email that is
--      also on someone else's timeline stays there, and an organisation's invoice stays with the organisation
--   e  5 years after, nothing goes; a client who still has their account is never touched, however old
--   f  coaching that carries on after the account went moves the 6 years on
--   g  run_cleanups runs it with 081's two
--   h  082 is recorded
-- It ends with 082 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.c82_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.c82_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.c82_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.c82_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); c uuid;
  old_u uuid := gen_random_uuid(); mid_u uuid := gen_random_uuid(); none_u uuid := gen_random_uuid();
  still_u uuid := gen_random_uuid(); more_u uuid := gen_random_uuid();
  p_old uuid := gen_random_uuid(); p_mid uuid := gen_random_uuid(); p_none uuid := gen_random_uuid();
  p_still uuid := gen_random_uuid(); p_more uuid := gen_random_uuid(); p_other uuid := gen_random_uuid();
  s_old uuid := gen_random_uuid(); s_mid uuid := gen_random_uuid(); s_more uuid := gen_random_uuid(); s_still uuid := gen_random_uuid();
  a_old uuid; v_old uuid; a_draft uuid; inv_old uuid; inv_org uuid; org uuid;
  e_alone uuid := gen_random_uuid(); e_shared uuid := gen_random_uuid();
  lead uuid := gen_random_uuid();
  ago7 constant timestamptz := now() - interval '7 years';
  ago5 constant timestamptz := now() - interval '5 years';
  terms constant jsonb := '{"kind":"sessions","coaching":"6-month coaching","sessions":12,"minutes":60,"noticeHours":24,"startsOn":"2019-01-04","endsOn":"2019-06-18","settle":"full","offerUpfront":false}';
  clauses constant jsonb := '[{"key":"coaching","number":1,"title":"The coaching","paragraphs":[{"text":"You have 12 coaching sessions.","why":null}]}]';
  r jsonb;
begin
  begin
    perform pg_temp.c82_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'coach.c082@example.invalid', 'authenticated', 'authenticated', now()),
      (old_u, 'old.c082@example.invalid', 'authenticated', 'authenticated', now()),
      (mid_u, 'mid.c082@example.invalid', 'authenticated', 'authenticated', now()),
      (none_u, 'none.c082@example.invalid', 'authenticated', 'authenticated', now()),
      (still_u, 'still.c082@example.invalid', 'authenticated', 'authenticated', now()),
      (more_u, 'more.c082@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Cora') returning id into c;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (id, coach_id, name, email, user_id, created_at) values
      (p_old, c, 'Old C082', 'old.c082@example.invalid', old_u, now() - interval '8 years'),
      (p_mid, c, 'Mid C082', 'mid.c082@example.invalid', mid_u, now() - interval '6 years'),
      (p_none, c, 'None C082', 'none.c082@example.invalid', none_u, now() - interval '1 year'),
      (p_still, c, 'Still C082', 'still.c082@example.invalid', still_u, now() - interval '9 years'),
      (p_more, c, 'More C082', 'more.c082@example.invalid', more_u, now() - interval '9 years');
    insert into public.client_profiles (id, coach_id, name, email, created_at) values
      (p_other, c, 'Other C082', 'other.c082@example.invalid', now() - interval '1 year');
    perform set_config('clarity.linking', '', true);

    -- Something personal for each: a saved signature.
    insert into public.signatures (user_id, kind, typed_name) values (old_u, 'typed', 'Old C082'), (none_u, 'typed', 'None C082');

    -- Old: coaching that ended 7 years ago, every kind of record.
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes, outcome, recap, created_at) values
      (s_old, c, p_old, 'coaching', ago7, 60, 'held', 'C082 summary', ago7),
      (s_mid, c, p_mid, 'coaching', ago5, 60, 'held', 'C082 mid summary', ago5),
      (s_more, c, p_more, 'coaching', ago7, 60, 'held', 'C082 more summary', ago7),
      (s_still, c, p_still, 'coaching', now() - interval '8 years', 60, 'held', 'C082 still summary', now() - interval '8 years');
    insert into public.coach_session_actions (session_id, coach_id, title, send, position) values (s_old, c, 'C082 commitment', true, 0);
    perform set_config('clarity.sending', 'on', true);
    update public.coach_sessions set recap_sent_at = starts_at + interval '1 day' where id = s_old;
    perform set_config('clarity.sending', '', true);
    insert into public.client_notes (profile_id, coach_id, body, created_at) values (p_old, c, 'C082 note', ago7);
    insert into public.client_files (profile_id, name, storage_path, added_by, added_by_user, created_at)
      values (p_old, 'Chart.pdf', p_old || '/chart-c082.pdf', 'coach', coach_u, ago7);
    insert into public.agreements (coach_id, profile_id, status, ends_on, created_at) values (c, p_old, 'signed', ago7::date, now() - interval '8 years') returning id into a_old;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at,
                                           client_signed_at, signed_name, signed_email, fingerprint, pdf_path, created_at)
      values (a_old, c, 1, 'signed', terms, clauses, 960000, now() - interval '8 years', now() - interval '8 years', now() - interval '8 years',
              'Old C082', 'old.c082@example.invalid', repeat('a', 64), c || '/agreements/c082.pdf', now() - interval '8 years') returning id into v_old;
    insert into public.agreement_signed_pdfs (version_id, pdf, sha256, file_name) values (v_old, convert_to('%PDF-' || repeat('x', 1200), 'UTF8'), repeat('0', 64), 'c082.pdf');
    insert into public.invoices (coach_id, agreement_id, profile_id, kind, status, total_minor, paid_minor, instalment_n, payer_email, issued_on, paid_at, created_at, pdf_path)
      values (c, a_old, p_old, 'instalment', 'paid', 160000, 160000, 1, 'old.c082@example.invalid', ago7::date, ago7, ago7, c || '/invoices/c082.pdf') returning id into inv_old;
    insert into public.payments (invoice_id, coach_id, amount_minor, currency, method, paid_at, profile_id, stripe_id, created_at)
      values (inv_old, c, 160000, 'GBP', 'card', ago7, p_old, 'py_c082', ago7);
    -- An organisation's invoice on the same agreement stays with the organisation.
    insert into public.organisations (name) values ('Org C082') returning id into org;
    insert into public.invoices (coach_id, agreement_id, organisation_id, kind, status, total_minor, instalment_n, payer_email, issued_on, created_at)
      values (c, a_old, org, 'instalment', 'sent', 50000, 2, 'org.c082@example.invalid', ago7::date, ago7) returning id into inv_org;
    -- Copied-in emails: one on Old's timeline alone, one on Old's and Other's.
    insert into public.coach_emails (id, coach_id, direction, subject, source, sent_at, created_at) values
      (e_alone, c, 'in', 'C082 alone', 'copy_in', ago7, ago7), (e_shared, c, 'in', 'C082 shared', 'copy_in', ago7, ago7);
    insert into public.coach_email_links (email_id, coach_id, person_kind, person_id) values
      (e_alone, c, 'client', p_old), (e_shared, c, 'client', p_old), (e_shared, c, 'client', p_other);
    insert into public.coach_leads (id, coach_id, name, email, won_profile_id, won_at, created_at)
      values (lead, c, 'Old C082', 'old.c082@example.invalid', p_old, now() - interval '8 years', now() - interval '8 years');
    -- Links that must end with the account.
    insert into public.one_click_links (coach_id, profile_id, kind, email) values (c, p_old, 'summary', 'old.c082@example.invalid');
    insert into public.portal_invite_links (profile_id, token_hash, ends_at) values (p_old, repeat('c', 64), now() + interval '7 days');
    -- None: a client record with only a draft agreement.
    insert into public.agreements (coach_id, profile_id) values (c, p_none) returning id into a_draft;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor)
      values (a_draft, c, 1, 'draft', terms, clauses, 960000);

    -- a: the accounts are deleted, as delete-user does
    delete from auth.users where id in (old_u, mid_u, none_u, more_u);
    f := f || pg_temp.c82_eq('a the accounts are gone', (select count(*)::text from auth.users where id in (old_u, mid_u, none_u, more_u)), '0');
    f := f || pg_temp.c82_eq('a everything personal went at once', (select count(*)::text from public.signatures where user_id in (old_u, none_u)), '0');
    -- b
    f := f || pg_temp.c82_eq('b the records stay, unlinked and marked', (select concat_ws(':', count(*), count(*) filter (where user_id is null and account_deleted_at > now() - interval '1 minute')) from public.client_profiles where id in (p_old, p_mid, p_more)), '3:3');
    f := f || pg_temp.c82_eq('b the one-click link ended', (select concat_ws(':', (ended_at is not null)::text, ended_by) from public.one_click_links where profile_id = p_old), 'true:client');
    f := f || pg_temp.c82_eq('b the portal invite ended', (select (ended_at is not null)::text from public.portal_invite_links where profile_id = p_old), 'true');
    f := f || pg_temp.c82_eq('b the sessions, agreement and invoice are all still there', (select concat_ws(':',
        (select count(*) from public.coach_sessions where profile_id = p_old), (select count(*) from public.agreements where id = a_old),
        (select count(*) from public.invoices where id = inv_old))), '1:1:1');
    -- c
    f := f || pg_temp.c82_eq('c no coaching, nothing kept', (select concat_ws(':', (select count(*) from public.client_profiles where id = p_none), (select count(*) from public.agreements where id = a_draft))), '0:0');

    -- f: More's coaching carries on after the account went
    insert into public.coach_sessions (coach_id, profile_id, kind, starts_at, minutes, outcome) values (c, p_more, 'coaching', now() - interval '1 month', 60, 'held');

    -- d and e
    perform pg_temp.c82_server();
    r := to_jsonb(public.coaching_records_purge_old());
    perform pg_temp.c82_admin();
    f := f || pg_temp.c82_eq('d one record went', r::text, '1');
    f := f || pg_temp.c82_eq('d the client record went', (select count(*)::text from public.client_profiles where id = p_old), '0');
    f := f || pg_temp.c82_eq('d sessions, commitments, notes and files went', (select concat_ws(':',
        (select count(*) from public.coach_sessions where id = s_old), (select count(*) from public.coach_session_actions where session_id = s_old),
        (select count(*) from public.client_notes where profile_id = p_old), (select count(*) from public.client_files where profile_id = p_old))), '0:0:0:0');
    f := f || pg_temp.c82_eq('d the agreement, its versions and its signed PDF went', (select concat_ws(':',
        (select count(*) from public.agreements where id = a_old), (select count(*) from public.agreement_versions where id = v_old),
        (select count(*) from public.agreement_signed_pdfs where version_id = v_old))), '0:0:0');
    f := f || pg_temp.c82_eq('d the invoice and payment went', (select concat_ws(':',
        (select count(*) from public.invoices where id = inv_old), (select count(*) from public.payments where invoice_id = inv_old or profile_id = p_old))), '0:0');
    f := f || pg_temp.c82_eq('d the organisation''s invoice stayed', (select count(*)::text from public.invoices where id = inv_org), '1');
    f := f || pg_temp.c82_eq('d the email on their timeline alone went, the shared one stayed on the other''s', (select concat_ws(':',
        (select count(*) from public.coach_emails where id = e_alone), (select count(*) from public.coach_emails where id = e_shared),
        (select count(*) from public.coach_email_links where email_id = e_shared), (select count(*) from public.coach_email_links where person_id = p_old))), '0:1:1:0');
    f := f || pg_temp.c82_eq('d the won lead went', (select count(*)::text from public.coach_leads where id = lead), '0');
    f := f || pg_temp.c82_eq('d the stored files are queued for storage', (select string_agg(bucket || ' ' || split_part(path, '/', -1), ',' order by bucket, split_part(path, '/', -1)) from public.storage_purge_queue where path like '%c082%'),
        'client-files chart-c082.pdf,coach-files c082.pdf,coach-files c082.pdf');
    f := f || pg_temp.c82_eq('e 5 years after, nothing went', (select count(*)::text from public.coach_sessions where id = s_mid), '1');
    f := f || pg_temp.c82_eq('e still a client with an account, untouched however old', (select count(*)::text from public.coach_sessions where id = s_still), '1');
    f := f || pg_temp.c82_eq('f coaching carried on after the account went, so it stays', (select count(*)::text from public.client_profiles where id = p_more), '1');

    -- g
    r := public.run_cleanups();
    f := f || pg_temp.c82_eq('g the daily job runs all three', (select concat_ws(':', (r ? 'guests')::text, (r ? 'health_checks')::text, (r ? 'coaching_records')::text)), 'true:true:true');

    raise exception 'undo' using errcode = 'P0082';
  exception when sqlstate 'P0082' then
    perform pg_temp.c82_admin();
  end;
  f := f || pg_temp.c82_eq('h 082 is recorded', (select count(*)::text from public.migration_log where number = 82), '1');
  f := f || pg_temp.c82_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.c082@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'082 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '082 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 182_org_invoices_six_years_test.sql
-- Checks supabase/migrations/182_org_invoices_six_years.sql (B337). RUN ORDER: after 182 (twice is fine), then 087's,
-- 082's and 088's tests again. Dry run only, on a local stand-in, never on anything hosted. Everything it makes is
-- undone at the end (invented names, .c182@example.invalid).
--
-- WHAT IT CHECKS
--   a  a funded client deletes their account 2 years after their coaching: the nightly job keeps their record, and the
--      organisation's invoice for them stays whole (not listed, not deleted, its PDF not queued)
--   b  a funded client whose coaching ended 8 years ago and who deleted their account: their record goes, and the
--      organisation's invoice for them stays, unlinked from the record (and so from any sign-in), listed until 6 years
--      after its coaching ended; the coach still reads it
--   c  the scheduled job then deletes it once that day has passed, with its payment, and queues its PDF and the facts
--      JSON it was sent with (<coach's account id>/finances/invoices/<invoice id>.json) for removal
--   d  an invoice issued later than the coaching (5 years ago) is listed until 6 years after its own day and stays
--   e  a team invoice drawn from two people's sessions: one gone, the other still a client, it stays (listed); once the
--      second has gone too, it is deleted
--   f  an organisation invoice for nobody who has gone is never listed; run_cleanups runs the seventh clean-up; nobody
--      signed in reads org_invoices_kept; 182 is recorded
-- It ends with 182 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.c182_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.c182_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.c182_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.c182_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); recent_u uuid := gen_random_uuid(); old_u uuid := gen_random_uuid(); late_u uuid := gen_random_uuid();
  gone_u uuid := gen_random_uuid(); stays_u uuid := gen_random_uuid(); c uuid; org uuid;
  p_recent uuid := gen_random_uuid(); p_old uuid := gen_random_uuid(); p_late uuid := gen_random_uuid(); p_gone uuid := gen_random_uuid(); p_stays uuid := gen_random_uuid();
  s_gone uuid := gen_random_uuid(); s_stays uuid := gen_random_uuid(); s_late uuid := gen_random_uuid();
  inv_recent uuid; inv_old uuid; inv_late uuid; inv_team uuid; inv_none uuid; pay_old uuid;
  ago2 constant timestamptz := now() - interval '2 years';
  ago5 constant timestamptz := now() - interval '5 years';
  ago8 constant timestamptz := now() - interval '8 years';
  today date := (now() at time zone 'Europe/London')::date;
  r jsonb;
  n integer;
begin
  begin
    perform pg_temp.c182_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'coach.c182@example.invalid', 'authenticated', 'authenticated', now()),
      (recent_u, 'recent.c182@example.invalid', 'authenticated', 'authenticated', now()),
      (old_u, 'old.c182@example.invalid', 'authenticated', 'authenticated', now()),
      (late_u, 'late.c182@example.invalid', 'authenticated', 'authenticated', now()),
      (gone_u, 'gone.c182@example.invalid', 'authenticated', 'authenticated', now()),
      (stays_u, 'stays.c182@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Odile') returning id into c;
    insert into public.organisations (name) values ('Brackenford Rowing C182') returning id into org;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (id, coach_id, name, email, user_id, created_at) values
      (p_recent, c, 'Recent C182', 'recent.c182@example.invalid', recent_u, now() - interval '9 years'),
      (p_old, c, 'Old C182', 'old.c182@example.invalid', old_u, now() - interval '9 years'),
      (p_late, c, 'Late C182', 'late.c182@example.invalid', late_u, now() - interval '9 years'),
      (p_gone, c, 'Gone C182', 'gone.c182@example.invalid', gone_u, now() - interval '9 years'),
      (p_stays, c, 'Stays C182', 'stays.c182@example.invalid', stays_u, now() - interval '9 years');
    perform set_config('clarity.linking', '', true);

    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes, outcome, created_at) values
      (gen_random_uuid(), c, p_recent, 'coaching', ago2, 60, 'held', ago2),
      (gen_random_uuid(), c, p_old, 'coaching', ago8, 60, 'held', ago8),
      (s_late, c, p_late, 'coaching', ago8, 60, 'held', ago8),
      (s_gone, c, p_gone, 'coaching', ago8, 60, 'held', ago8),
      (s_stays, c, p_stays, 'coaching', ago2, 60, 'held', ago2);
    -- the organisation's invoices: each for one funded client, a later-issued one, a team one and one for nobody gone
    insert into public.invoices (coach_id, profile_id, organisation_id, kind, status, total_minor, payer_name, payer_email, issued_on, created_at, pdf_path)
      values (c, p_recent, org, 'one_off', 'sent', 30000, 'Brackenford Rowing C182', 'accounts.c182@example.invalid', ago2::date, ago2, c || '/invoices/c182-recent.pdf') returning id into inv_recent;
    insert into public.invoices (coach_id, profile_id, organisation_id, kind, status, total_minor, paid_minor, payer_name, payer_email, issued_on, paid_at, created_at, pdf_path)
      values (c, p_old, org, 'one_off', 'paid', 40000, 40000, 'Brackenford Rowing C182', 'accounts.c182@example.invalid', ago8::date, ago8, ago8, c || '/invoices/c182-old.pdf') returning id into inv_old;
    insert into public.payments (invoice_id, coach_id, amount_minor, currency, method, paid_at, organisation_id, stripe_id, created_at)
      values (inv_old, c, 40000, 'GBP', 'card', ago8, org, 'py_c182_old', ago8) returning id into pay_old;
    -- issued 3 years after the session it was drawn from (an invoice with the client's own name on it would count in
    -- their coaching's end, 082, so this one names only the session)
    insert into public.invoices (coach_id, organisation_id, kind, status, total_minor, payer_name, payer_email, issued_on, created_at)
      values (c, org, 'org_hours', 'sent', 50000, 'Brackenford Rowing C182', 'accounts.c182@example.invalid', ago5::date, ago5) returning id into inv_late;
    insert into public.invoice_sources (coach_id, invoice_id, session_id, minutes) values (c, inv_late, s_late, 60);
    insert into public.invoices (coach_id, organisation_id, kind, status, total_minor, payer_name, payer_email, issued_on, created_at, timesheet)
      values (c, org, 'org_hours', 'sent', 60000, 'Brackenford Rowing C182', 'accounts.c182@example.invalid', ago8::date, ago8, true) returning id into inv_team;
    insert into public.invoice_sources (coach_id, invoice_id, session_id, minutes) values (c, inv_team, s_gone, 60), (c, inv_team, s_stays, 60);
    insert into public.invoices (coach_id, organisation_id, kind, status, total_minor, payer_name, payer_email, issued_on, created_at)
      values (c, org, 'one_off', 'sent', 70000, 'Brackenford Rowing C182', 'accounts.c182@example.invalid', ago8::date, ago8) returning id into inv_none;

    -- a: deleted 2 years after the coaching: nothing goes
    delete from auth.users where id in (recent_u, old_u, late_u, gone_u);
    perform pg_temp.c182_server();
    perform public.coaching_records_purge_old();
    perform pg_temp.c182_admin();
    f := f || pg_temp.c182_eq('a the recent client''s record is kept', (select count(*)::text from public.client_profiles where id = p_recent), '1');
    f := f || pg_temp.c182_eq('a the organisation''s invoice for them stays whole, not listed, its PDF not queued', concat_ws(':',
        (select count(*) from public.invoices where id = inv_recent and profile_id = p_recent),
        (select count(*) from public.org_invoices_kept where invoice_id = inv_recent),
        (select count(*) from public.storage_purge_queue where path like '%c182-recent%')), '1:0:0');

    -- b: 8 years on, the record went; the organisation's invoice stays, unlinked, listed
    f := f || pg_temp.c182_eq('b the old clients'' records went', (select count(*)::text from public.client_profiles where id in (p_old, p_late, p_gone)), '0');
    f := f || pg_temp.c182_eq('b the old invoice stays, unlinked from the record', (select concat_ws('/', count(*), count(*) filter (where profile_id is null)) from public.invoices where id = inv_old), '1/1');
    f := f || pg_temp.c182_eq('b listed until 6 years after its coaching ended', (select (keep_until = ((ago8 at time zone 'Europe/London')::date + interval '6 years')::date)::text from public.org_invoices_kept where invoice_id = inv_old), 'true');
    perform pg_temp.c182_as(coach_u);
    f := f || pg_temp.c182_eq('b the coach still reads it in their books', (select count(*)::text from public.invoices where id = inv_old), '1');
    perform pg_temp.c182_admin();

    -- c: the scheduled job deletes it
    perform pg_temp.c182_server();
    n := public.org_invoices_purge_old();
    perform pg_temp.c182_admin();
    f := f || pg_temp.c182_eq('c the job deleted the old invoice and its payment', concat_ws(':',
        (select count(*) from public.invoices where id = inv_old), (select count(*) from public.payments where id = pay_old),
        (select count(*) from public.org_invoices_kept where invoice_id = inv_old)), '0:0:0');
    f := f || pg_temp.c182_eq('c only what was due went', n::text, '1');
    f := f || pg_temp.c182_eq('c its PDF and the facts it was sent with are queued for removal', concat_ws(':',
        (select count(*) from public.storage_purge_queue where bucket = 'coach-files' and path = c || '/invoices/c182-old.pdf'),
        (select count(*) from public.storage_purge_queue where bucket = 'coach-files' and path = coach_u || '/finances/invoices/' || inv_old || '.json')), '1:1');

    -- d: issued 5 years ago: listed until 6 years after that, and kept
    f := f || pg_temp.c182_eq('d an invoice issued later is listed until 6 years after its own day, and stays', concat_ws(':',
        (select (keep_until > today)::text from public.org_invoices_kept where invoice_id = inv_late),
        (select count(*) from public.invoices where id = inv_late)), 'true:1');

    -- e: the team invoice waits for the last of its people
    f := f || pg_temp.c182_eq('e the team invoice is listed and stays while one of its people is still a client', concat_ws(':',
        (select count(*) from public.org_invoices_kept where invoice_id = inv_team), (select count(*) from public.invoices where id = inv_team)), '1:1');
    -- the second person deletes their account and, 6 years on, their record goes too
    delete from auth.users where id = stays_u;
    update public.coach_sessions set starts_at = ago8, created_at = ago8 where id = s_stays;
    perform pg_temp.c182_server();
    perform public.coaching_records_purge_old();
    perform pg_temp.c182_admin();
    r := public.run_cleanups(); -- as pg_cron runs it
    f := f || pg_temp.c182_eq('e once the last of them has gone, the job deletes it', concat_ws(':',
        (select count(*) from public.client_profiles where id = p_stays), (select count(*) from public.invoices where id = inv_team),
        (select count(*) from public.invoice_sources where invoice_id = inv_team)), '0:0:0');
    f := f || pg_temp.c182_eq('e its facts JSON is queued too', (select count(*)::text from public.storage_purge_queue where path = coach_u || '/finances/invoices/' || inv_team || '.json'), '1');

    -- f
    f := f || pg_temp.c182_eq('f an invoice for nobody gone is never listed, and stays', concat_ws(':',
        (select count(*) from public.org_invoices_kept where invoice_id = inv_none), (select count(*) from public.invoices where id = inv_none)), '0:1');
    f := f || pg_temp.c182_eq('f run_cleanups runs the seventh clean-up', (select concat_ws(':', r ? 'org_invoices', (select count(*) from jsonb_object_keys(r)))), 't:7');
    perform pg_temp.c182_as(coach_u);
    begin
      perform count(*) from public.org_invoices_kept;
      f := f || 'f a coach doesn''t read org_invoices_kept'::text;
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.org_invoices_purge_old();
      f := f || 'f an associate can''t run the job'::text;
    exception when insufficient_privilege then null;
    end;
    perform pg_temp.c182_admin();

    raise exception 'undo' using errcode = 'P0182';
  exception when sqlstate 'P0182' then
    perform pg_temp.c182_admin();
  end;
  f := f || pg_temp.c182_eq('f 182 is recorded', (select count(*)::text from public.migration_log where number = 182), '1');
  f := f || pg_temp.c182_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.c182@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'182 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '182 CHECKS PASSED';
end
$t$;

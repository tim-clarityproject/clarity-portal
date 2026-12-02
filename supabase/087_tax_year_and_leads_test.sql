-- =============================================================================
-- 087_tax_year_and_leads_test.sql
-- Checks supabase/migrations/087_tax_year_and_leads.sql. RUN ORDER: after 087 (twice is fine), then
-- 087_tax_year_and_leads_breakit_test.sql, then 082's and 081's tests again. Dry run only, on a local stand-in or the
-- test project. Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  the UK tax year ends on 5 April, on UK time: 23:30 on 5 April (summer time) is still that year, 00:30 on 6 April
--      the next
--   b  a deleted account whose coaching ended over 6 years ago, with its last invoice paid in a tax year whose 6 years
--      haven't passed: the client record, sessions, notes and agreement (with its signed PDF) go; the invoice, its
--      payment and a payment on its own stay, unlinked, listed until 5 April six years after that tax year, and the coach
--      still reads the invoice; the invoice's PDF isn't queued for removal yet
--   c  one paid long enough ago goes whole, as 082 (nothing listed); an organisation's invoice stays
--   d  once the listed day has passed, the invoice, its payment, the payment on its own and their files go; one listed
--      until today stays until tomorrow
--   e  a lead with no contact for over 2 years goes, with its timeline, its email (one shared with a client stays on the
--      client's), its booking and that booking's calendar entry, its proposal, its to-do and the lead merged into it
--   f  a lead kept: contact a year ago, a step planned ahead, a lead merged into it with recent contact, one won by a
--      client
--   h  a to-do planned ahead and a guest link finished lately keep a lead (the functionality tester)
--   i  a record merged into a deleted account's, with later coaching, keeps them both (the functionality tester)
--   g  run_cleanups runs all five; 087 is recorded
-- It ends with 087 CHECKS PASSED, or stops with FAILED.
-- (b's last invoice is paid a minute more than 6 years ago; in the first minute after midnight on 6 April, UK time,
--  that minute is in the tax year before, and b would then be c. Run it at any other time.)
-- =============================================================================
create or replace function pg_temp.c87_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.c87_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.c87_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.c87_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); keep_u uuid := gen_random_uuid(); full_u uuid := gen_random_uuid(); live_u uuid := gen_random_uuid(); c uuid;
  p_keep uuid := gen_random_uuid(); p_full uuid := gen_random_uuid(); p_live uuid := gen_random_uuid();
  s_keep uuid := gen_random_uuid(); s_full uuid := gen_random_uuid();
  a_keep uuid; v_keep uuid; inv_keep uuid; pay_keep uuid; pay_alone uuid; inv_full uuid; inv_org uuid; org uuid;
  paid constant timestamptz := now() - interval '6 years' - interval '1 minute';
  ago8 constant timestamptz := now() - interval '8 years';
  ago3 constant timestamptz := now() - interval '3 years';
  today date := (now() at time zone 'Europe/London')::date;
  want_keep date;
  terms constant jsonb := '{"kind":"sessions","coaching":"6-month coaching","sessions":12,"minutes":60,"noticeHours":24,"startsOn":"2019-01-04","endsOn":"2019-06-18","settle":"full","offerUpfront":false}';
  clauses constant jsonb := '[{"key":"coaching","number":1,"title":"The coaching","paragraphs":[{"text":"You have 12 coaching sessions.","why":null}]}]';
  l_old uuid := gen_random_uuid(); l_merged uuid := gen_random_uuid(); l_year uuid := gen_random_uuid(); l_step uuid := gen_random_uuid();
  l_parent uuid := gen_random_uuid(); l_child uuid := gen_random_uuid(); l_won uuid := gen_random_uuid();
  e_lead uuid := gen_random_uuid(); e_both uuid := gen_random_uuid();
  bk uuid; item uuid;
  r jsonb;
  n integer;
begin
  -- a: the tax year
  f := f || pg_temp.c87_eq('a the tax year ends on 5 April, UK time', concat_ws(' ',
      public._uk_tax_year_end('2026-04-05 22:30:00+00'), public._uk_tax_year_end('2026-04-05 23:30:00+00'),
      public._uk_tax_year_end('2027-01-10 12:00:00+00'), public._uk_tax_year_end('2026-04-06 12:00:00+00')),
    '2026-04-05 2027-04-05 2027-04-05 2027-04-05');

  begin
    perform pg_temp.c87_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'coach.c087@example.invalid', 'authenticated', 'authenticated', now()),
      (keep_u, 'keep.c087@example.invalid', 'authenticated', 'authenticated', now()),
      (full_u, 'full.c087@example.invalid', 'authenticated', 'authenticated', now()),
      (live_u, 'live.c087@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Cora') returning id into c;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (id, coach_id, name, email, user_id, created_at) values
      (p_keep, c, 'Keep C087', 'keep.c087@example.invalid', keep_u, now() - interval '9 years'),
      (p_full, c, 'Full C087', 'full.c087@example.invalid', full_u, now() - interval '9 years'),
      (p_live, c, 'Live C087', 'live.c087@example.invalid', live_u, now() - interval '9 years');
    perform set_config('clarity.linking', '', true);

    -- Keep: coaching and its last invoice paid a minute over 6 years ago.
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes, outcome, created_at) values
      (s_keep, c, p_keep, 'coaching', paid - interval '1 month', 60, 'held', paid - interval '1 month'),
      (s_full, c, p_full, 'coaching', ago8, 60, 'held', ago8);
    insert into public.client_notes (profile_id, coach_id, body, created_at) values (p_keep, c, 'C087 note', paid - interval '1 month');
    insert into public.agreements (coach_id, profile_id, status, created_at) values (c, p_keep, 'signed', paid - interval '7 months') returning id into a_keep;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at,
                                           client_signed_at, signed_name, signed_email, fingerprint, pdf_path, created_at)
      values (a_keep, c, 1, 'signed', terms, clauses, 960000, paid - interval '7 months', paid - interval '7 months', paid - interval '7 months',
              'Keep C087', 'keep.c087@example.invalid', repeat('a', 64), c || '/agreements/c087-keep.pdf', paid - interval '7 months') returning id into v_keep;
    insert into public.invoices (coach_id, agreement_id, profile_id, kind, status, total_minor, paid_minor, instalment_n, payer_name, payer_email, issued_on, paid_at, created_at, pdf_path)
      values (c, a_keep, p_keep, 'instalment', 'paid', 160000, 160000, 1, 'Keep C087', 'keep.c087@example.invalid', (paid - interval '1 month')::date, paid, paid - interval '1 month', c || '/invoices/c087-keep.pdf') returning id into inv_keep;
    insert into public.payments (invoice_id, coach_id, amount_minor, currency, method, paid_at, profile_id, stripe_id, created_at)
      values (inv_keep, c, 160000, 'GBP', 'card', paid, p_keep, 'py_c087_keep', paid) returning id into pay_keep;
    insert into public.payments (coach_id, amount_minor, currency, method, paid_at, profile_id, added_by_coach, receipt_path, created_at)
      values (c, 5000, 'GBP', 'bank', paid - interval '2 months', p_keep, true, c || '/finances/receipts/' || gen_random_uuid() || '-c087-alone.pdf', paid - interval '2 months') returning id into pay_alone;
    -- Full: everything 8 years ago, with an organisation's invoice too.
    insert into public.invoices (coach_id, profile_id, kind, status, total_minor, paid_minor, payer_email, issued_on, paid_at, created_at, pdf_path)
      values (c, p_full, 'one_off', 'paid', 50000, 50000, 'full.c087@example.invalid', ago8::date, ago8, ago8, c || '/invoices/c087-full.pdf') returning id into inv_full;
    insert into public.organisations (name) values ('Org C087') returning id into org;
    insert into public.invoices (coach_id, profile_id, organisation_id, kind, status, total_minor, payer_email, issued_on, created_at)
      values (c, p_full, org, 'one_off', 'sent', 70000, 'org.c087@example.invalid', ago8::date, ago8) returning id into inv_org;

    want_keep := make_date(extract(year from public._uk_tax_year_end(paid))::int + 6, 4, 5);
    f := f || pg_temp.c87_eq('b the day it is kept until is still ahead', (want_keep >= today)::text, 'true');
    f := f || pg_temp.c87_eq('b from the tax year of the last invoice paid', public._profile_money_kept_until(p_keep)::text, want_keep::text);

    delete from auth.users where id in (keep_u, full_u);
    perform pg_temp.c87_server();
    r := to_jsonb(public.coaching_records_purge_old());
    perform pg_temp.c87_admin();
    f := f || pg_temp.c87_eq('b and c both records went', concat_ws(':', r::text,
        (select count(*) from public.client_profiles where id in (p_keep, p_full)), (select count(*) from public.coach_sessions where id in (s_keep, s_full)),
        (select count(*) from public.client_notes where profile_id = p_keep), (select count(*) from public.agreements where id = a_keep),
        (select count(*) from public.agreement_versions where id = v_keep)), '2:0:0:0:0:0');
    f := f || pg_temp.c87_eq('b the invoice, its payment and the payment on its own stay, unlinked', (select concat_ws(':',
        (select concat_ws('/', coalesce(profile_id::text, '-'), coalesce(agreement_id::text, '-'), payer_name) from public.invoices where id = inv_keep),
        (select count(*) from public.payments where id in (pay_keep, pay_alone)),
        (select count(*) from public.payments where id in (pay_keep, pay_alone) and profile_id is null))), '-/-/Keep C087:2:2');
    f := f || pg_temp.c87_eq('b listed until 5 April six years after that tax year', (select string_agg(coalesce(invoice_id = inv_keep, false)::text || '/' || coalesce(payment_id = pay_alone, false)::text || '/' || (keep_until = want_keep)::text, ',' order by invoice_id nulls last)
        from public.money_records_kept where invoice_id = inv_keep or payment_id = pay_alone), 'true/false/true,false/true/true');
    f := f || pg_temp.c87_eq('b the agreement''s PDF is queued, the invoice''s and the receipt not yet', (select string_agg(regexp_replace(split_part(path, '/', -1), '^[0-9a-f-]{37}', ''), ',' order by regexp_replace(split_part(path, '/', -1), '^[0-9a-f-]{37}', '')) from public.storage_purge_queue where path like '%c087-%'),
        'c087-full.pdf,c087-keep.pdf');
    perform pg_temp.c87_as(coach_u);
    f := f || pg_temp.c87_eq('b the coach still reads the kept invoice in their books', (select count(*)::text from public.invoices where id = inv_keep), '1');
    perform pg_temp.c87_admin();
    f := f || pg_temp.c87_eq('c paid long enough ago: all of it went at once, nothing listed', concat_ws(':',
        (select count(*) from public.invoices where id = inv_full), (select count(*) from public.money_records_kept where invoice_id = inv_full)), '0:0');
    f := f || pg_temp.c87_eq('c the organisation''s invoice stayed', (select count(*)::text from public.invoices where id = inv_org), '1');

    -- d: the day passes
    perform pg_temp.c87_server();
    f := f || pg_temp.c87_eq('d nothing goes before its day', public.money_records_purge_old()::text, '0');
    perform pg_temp.c87_admin();
    update public.money_records_kept set keep_until = today where payment_id = pay_alone;
    update public.money_records_kept set keep_until = today - 1 where invoice_id = inv_keep;
    perform pg_temp.c87_server();
    n := public.money_records_purge_old();
    perform pg_temp.c87_admin();
    f := f || pg_temp.c87_eq('d past its day the invoice and its payment go; today''s stays till tomorrow', concat_ws(':', n,
        (select count(*) from public.invoices where id = inv_keep), (select count(*) from public.payments where id = pay_keep),
        (select count(*) from public.payments where id = pay_alone), (select count(*) from public.money_records_kept where invoice_id = inv_keep)), '1:0:0:1:0');
    update public.money_records_kept set keep_until = today - 1 where payment_id = pay_alone;
    perform pg_temp.c87_server();
    n := public.money_records_purge_old();
    perform pg_temp.c87_admin();
    f := f || pg_temp.c87_eq('d then the payment on its own goes, and their files are queued', concat_ws(':', n,
        (select count(*) from public.payments where id = pay_alone), (select count(*) from public.money_records_kept where payment_id = pay_alone),
        (select string_agg(regexp_replace(split_part(path, '/', -1), '^[0-9a-f-]{37}', ''), ',' order by regexp_replace(split_part(path, '/', -1), '^[0-9a-f-]{37}', '')) from public.storage_purge_queue where path like '%c087-%')),
        '1:0:0:c087-alone.pdf,c087-full.pdf,c087-keep.pdf,c087-keep.pdf');

    -- e and f: leads
    insert into public.coach_leads (id, coach_id, name, email, created_at, last_contact_on) values
      (l_old, c, 'Old Lead C087', 'oldlead.c087@example.invalid', ago3, ago3::date),
      (l_year, c, 'Year Lead C087', 'yearlead.c087@example.invalid', ago3, ago3::date),
      (l_step, c, 'Step Lead C087', 'steplead.c087@example.invalid', ago3, ago3::date),
      (l_parent, c, 'Parent Lead C087', 'parentlead.c087@example.invalid', ago3, ago3::date);
    insert into public.coach_leads (id, coach_id, name, email, created_at, last_contact_on, merged_into) values
      (l_merged, c, 'Merged Lead C087', 'merged.c087@example.invalid', ago3, ago3::date, l_old),
      (l_child, c, 'Child Lead C087', 'child.c087@example.invalid', ago3, (now() - interval '3 months')::date, l_parent);
    insert into public.coach_leads (id, coach_id, name, email, created_at, last_contact_on, won_profile_id, won_at) values
      (l_won, c, 'Live C087', 'live.c087@example.invalid', ago3, ago3::date, p_live, ago3);
    update public.coach_leads set next_step_on = (now() + interval '1 month')::date where id = l_step;
    insert into public.coach_lead_events (coach_id, lead_id, kind, happened_at, happened_on, created_at) values
      (c, l_old, 'call', ago3, ago3::date, ago3), (c, l_year, 'call', now() - interval '1 year', (now() - interval '1 year')::date, now() - interval '1 year');
    -- The emails: one on the old lead's timeline alone, one on the lead's and a client's.
    insert into public.coach_emails (id, coach_id, direction, subject, source, sent_at, created_at) values
      (e_lead, c, 'in', 'C087 lead alone', 'copy_in', ago3, ago3), (e_both, c, 'in', 'C087 lead and client', 'copy_in', ago3, ago3);
    insert into public.coach_email_links (email_id, coach_id, person_kind, person_id) values
      (e_lead, c, 'lead', l_old), (e_both, c, 'lead', l_old), (e_both, c, 'client', p_live);
    insert into public.coach_cal_items (coach_id, title, starts_at, ends_at, time_zone, created_at)
      values (c, 'Discovery call C087', ago3, ago3 + interval '30 minutes', 'Europe/London', ago3) returning id into item;
    insert into public.coach_bookings (coach_id, item_id, lead_id, name, email, time_zone, starts_at, ends_at, status, source, created_at)
      values (c, item, l_old, 'Old Lead C087', 'oldlead.c087@example.invalid', 'Europe/London', ago3, ago3 + interval '30 minutes', 'booked', 'page', ago3) returning id into bk;
    insert into public.proposals (coach_id, lead_id, title, created_at) values (c, l_old, 'C087 proposal', ago3);
    insert into public.coach_todos (coach_id, lead_id, title, created_at) values (c, l_old, 'C087 follow up', ago3);

    perform pg_temp.c87_server();
    n := public.leads_purge_old();
    perform pg_temp.c87_admin();
    f := f || pg_temp.c87_eq('e the old lead and the one merged into it went', concat_ws(':', n,
        (select count(*) from public.coach_leads where id in (l_old, l_merged)), (select count(*) from public.coach_lead_events where lead_id = l_old)), '1:0:0');
    f := f || pg_temp.c87_eq('e its email alone went, the shared one stays on the client''s timeline', concat_ws(':',
        (select count(*) from public.coach_emails where id = e_lead), (select count(*) from public.coach_emails where id = e_both),
        (select count(*) from public.coach_email_links where email_id = e_both and person_kind = 'client'), (select count(*) from public.coach_email_links where person_id = l_old)), '0:1:1:0');
    f := f || pg_temp.c87_eq('e its booking, the booking''s calendar entry, its proposal and its to-do went', concat_ws(':',
        (select count(*) from public.coach_bookings where id = bk), (select count(*) from public.coach_cal_items where id = item),
        (select count(*) from public.proposals where title = 'C087 proposal'), (select count(*) from public.coach_todos where title = 'C087 follow up')), '0:0:0:0');
    f := f || pg_temp.c87_eq('f kept: contact a year ago, a step planned, a merged lead''s recent contact, a client''s',
      (select count(*)::text from public.coach_leads where id in (l_year, l_step, l_parent, l_child, l_won)), '5');

    -- h: planned and used contact keeps a lead
    insert into public.coach_leads (id, coach_id, name, email, created_at, last_contact_on) values
      (l_old, c, 'Todo Lead C087', 'todolead.c087@example.invalid', ago3, ago3::date);
    insert into public.coach_todos (coach_id, lead_id, title, planned_on, created_at) values (c, l_old, 'C087 call them', (now() + interval '1 month')::date, ago3);
    perform pg_temp.c87_server();
    perform public.leads_purge_old();
    perform pg_temp.c87_admin();
    f := f || pg_temp.c87_eq('h a to-do planned ahead keeps the lead', (select count(*)::text from public.coach_leads where id = l_old), '1');

    -- i: a merged record's later coaching keeps both
    declare p_main uuid := gen_random_uuid(); p_merged uuid := gen_random_uuid(); u_main uuid := gen_random_uuid();
    begin
      insert into auth.users (id, email, aud, role, email_confirmed_at) values (u_main, 'main.c087@example.invalid', 'authenticated', 'authenticated', now());
      perform set_config('clarity.linking', 'on', true);
      insert into public.client_profiles (id, coach_id, name, email, user_id, created_at) values (p_main, c, 'Main C087', 'main.c087@example.invalid', u_main, ago8);
      insert into public.client_profiles (id, coach_id, name, email, created_at) values (p_merged, c, 'Merged C087', 'merged.c087@example.invalid', ago8);
      perform set_config('clarity.linking', '', true);
      insert into public.coach_sessions (coach_id, profile_id, kind, starts_at, minutes, outcome, created_at) values
        (c, p_main, 'coaching', ago8, 60, 'held', ago8), (c, p_merged, 'coaching', now() - interval '1 year', 60, 'held', now() - interval '1 year');
      perform set_config('clarity.linking', 'on', true);
      update public.client_profiles set merged_into = p_main where id = p_merged;
      perform set_config('clarity.linking', '', true);
      delete from auth.users where id = u_main;
      perform pg_temp.c87_server();
      perform public.coaching_records_purge_old();
      perform pg_temp.c87_admin();
      f := f || pg_temp.c87_eq('i a merged record''s later coaching keeps both', (select count(*)::text from public.client_profiles where id in (p_main, p_merged)), '2');
    end;

    -- g
    r := public.run_cleanups();
    f := f || pg_temp.c87_eq('g the daily job runs all five', (select concat_ws(':', r ? 'guests', r ? 'health_checks', r ? 'coaching_records', r ? 'money_records', r ? 'leads')), 't:t:t:t:t');

    raise exception 'undo' using errcode = 'P0087';
  exception when sqlstate 'P0087' then
    perform pg_temp.c87_admin();
  end;
  f := f || pg_temp.c87_eq('g 087 is recorded', (select count(*)::text from public.migration_log where number = 87), '1');
  f := f || pg_temp.c87_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.c087@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'087 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '087 CHECKS PASSED';
end
$t$;

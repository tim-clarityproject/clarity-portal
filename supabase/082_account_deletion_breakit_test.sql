-- =============================================================================
-- 082_account_deletion_breakit_test.sql
-- Tries to break supabase/migrations/082_account_deletion.sql. RUN ORDER: after 082 and its test. Dry run only, on a
-- local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   a  nobody signed out, no client and no coach can run the 6-year clean-up; nobody at all can call its parts
--   b  nobody can set or move the "account deleted" mark: not a coach on their own client (to start the 6 years
--      early), not the client, not the server; nor write it into a new client record
--   c  a coach can't clear the link to the sign-in to make a record look deleted
--   d  the flag the clean-up uses doesn't let anyone signed in delete a signed agreement's PDF
--   e  nobody signed in or out can read or empty the queue of files to remove; the server can
--   f  one client deleting their account never touches another client's records, the same coach's included, nor
--      another coach's record of the same person (same email, no account)
--   g  the clean-up never deletes a record whose account still exists, even with the mark set
-- It ends with 082 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.k82_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.k82_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.k82_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.k82_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.k82_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- Runs one statement as whoever is set: 'ran', 'refused' (rights or a guard), 'nothing' (no row changed) or the error.
create or replace function pg_temp.k82_try(p_sql text) returns text language plpgsql as $f$
declare n integer;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return case when n = 0 and p_sql ~* '^\s*(update|delete)' then 'nothing' else 'ran' end;
exception when insufficient_privilege then
  return 'refused';
when others then
  return 'error ' || sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); coach2_u uuid := gen_random_uuid(); client_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid();
  c uuid; c2 uuid;
  p_one uuid := gen_random_uuid(); p_two uuid := gen_random_uuid(); p_other uuid := gen_random_uuid(); p_never uuid := gen_random_uuid();
  v uuid; a uuid; who text; fn text;
  terms constant jsonb := '{"kind":"sessions","coaching":"6-month coaching","sessions":12,"minutes":60,"noticeHours":24,"startsOn":"2019-01-04","endsOn":"2019-06-18","settle":"full","offerUpfront":false}';
  clauses constant jsonb := '[{"key":"coaching","number":1,"title":"The coaching","paragraphs":[{"text":"You have 12 coaching sessions.","why":null}]}]';
begin
  begin
    perform pg_temp.k82_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'coach.k082@example.invalid', 'authenticated', 'authenticated', now()),
      (coach2_u, 'coach2.k082@example.invalid', 'authenticated', 'authenticated', now()),
      (client_u, 'client.k082@example.invalid', 'authenticated', 'authenticated', now()),
      (other_u, 'other.k082@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Kit') returning id into c;
    insert into public.coaches (user_id, role, display_first_name) values (coach2_u, 'coach', 'Kai') returning id into c2;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (id, coach_id, name, email, user_id, created_at) values
      (p_one, c, 'Client K082', 'client.k082@example.invalid', client_u, now() - interval '9 years'),
      (p_other, c, 'Other K082', 'other.k082@example.invalid', other_u, now() - interval '9 years');
    insert into public.client_profiles (id, coach_id, name, email, created_at) values
      (p_never, c, 'Never K082', 'never.k082@example.invalid', now() - interval '9 years'),
      (p_two, c2, 'Client K082', 'client.k082@example.invalid', now() - interval '9 years');
    perform set_config('clarity.linking', '', true);
    insert into public.coach_sessions (coach_id, profile_id, kind, starts_at, minutes, outcome, created_at) values
      (c, p_one, 'coaching', now() - interval '8 years', 60, 'held', now() - interval '8 years'), (c2, p_two, 'coaching', now() - interval '8 years', 60, 'held', now() - interval '8 years'),
      (c, p_other, 'coaching', now() - interval '8 years', 60, 'held', now() - interval '8 years'), (c, p_never, 'coaching', now() - interval '8 years', 60, 'held', now() - interval '8 years');
    insert into public.agreements (coach_id, profile_id, status) values (c, p_other, 'signed') returning id into a;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at,
                                           client_signed_at, signed_name, signed_email, fingerprint)
      values (a, c, 1, 'signed', terms, clauses, 960000, now() - interval '8 years', now() - interval '8 years', now() - interval '8 years',
              'Other K082', 'other.k082@example.invalid', repeat('b', 64)) returning id into v;
    insert into public.agreement_signed_pdfs (version_id, pdf, sha256, file_name) values (v, convert_to('%PDF-' || repeat('x', 1200), 'UTF8'), repeat('0', 64), 'k082.pdf');

    -- a
    foreach who in array array['anon', 'client', 'coach'] loop
      if who = 'anon' then perform pg_temp.k82_anon(); else perform pg_temp.k82_as(case who when 'client' then client_u else coach_u end); end if;
      f := f || pg_temp.k82_eq('a ' || who || ' can''t run the clean-up', pg_temp.k82_try('select public.coaching_records_purge_old()'), 'refused');
      foreach fn in array array[format('select public._profile_purge(%L)', p_never), format('select public._profile_has_coaching(%L)', p_never),
                                format('select public._profile_coaching_ended(%L)', p_never)] loop
        f := f || pg_temp.k82_eq('a ' || who || ' can''t call ' || split_part(fn, '(', 1), pg_temp.k82_try(fn), 'refused');
      end loop;
    end loop;
    perform pg_temp.k82_server();
    f := f || pg_temp.k82_eq('a the server can''t call a part directly', pg_temp.k82_try(format('select public._profile_purge(%L)', p_never)), 'refused');

    -- b and c: the coach on their own client who never had an account
    perform pg_temp.k82_as(coach_u);
    f := f || pg_temp.k82_eq('b a coach can''t mark their client deleted',
      pg_temp.k82_try(format('update public.client_profiles set account_deleted_at = now() - interval ''7 years'' where id = %L', p_never)), 'refused');
    f := f || pg_temp.k82_eq('b nor make a client record already marked',
      pg_temp.k82_try(format('insert into public.client_profiles (coach_id, name, email, account_deleted_at) values (%L, ''New K082'', ''new.k082@example.invalid'', now() - interval ''7 years'')', c)), 'refused');
    f := f || pg_temp.k82_eq('c nor clear the link to the sign-in',
      pg_temp.k82_try(format('update public.client_profiles set user_id = null where id = %L', p_other)), 'refused');
    perform pg_temp.k82_as(client_u);
    f := f || pg_temp.k82_eq('b the client can''t mark their own record',
      pg_temp.k82_try(format('update public.client_profiles set account_deleted_at = now() - interval ''7 years'' where id = %L', p_one)), 'nothing'); -- the client has no write on the record at all
    perform pg_temp.k82_server();
    f := f || pg_temp.k82_eq('b nor can the server',
      pg_temp.k82_try(format('update public.client_profiles set account_deleted_at = now() - interval ''7 years'' where id = %L', p_never)), 'refused');
    perform pg_temp.k82_admin();
    f := f || pg_temp.k82_eq('b nothing was marked', (select count(*)::text from public.client_profiles where id in (p_one, p_two, p_other, p_never) and account_deleted_at is not null), '0');

    -- d: the clean-up's flag, set by someone signed in
    perform pg_temp.k82_as(coach_u);
    perform set_config('clarity.purging', 'on', true);
    f := f || pg_temp.k82_eq('d the flag doesn''t let a coach delete a signed PDF',
      pg_temp.k82_try(format('delete from public.agreement_signed_pdfs where version_id = %L', v)), 'refused');
    perform set_config('clarity.purging', '', true);
    perform pg_temp.k82_admin();
    f := f || pg_temp.k82_eq('d the signed PDF is still there', (select count(*)::text from public.agreement_signed_pdfs where version_id = v), '1');
    perform set_config('clarity.purging', 'on', true);
    begin
      delete from public.agreement_signed_pdfs where version_id = v;
    exception when others then null;
    end;
    perform set_config('clarity.purging', '', true);
    -- (the database itself may, which is how _profile_purge removes them: that is d's other side, checked in 082's test)

    -- e
    perform pg_temp.k82_admin();
    insert into public.storage_purge_queue (bucket, path) values ('client-files', 'k082/x.pdf');
    foreach who in array array['anon', 'client', 'coach'] loop
      if who = 'anon' then perform pg_temp.k82_anon(); else perform pg_temp.k82_as(case who when 'client' then client_u else coach_u end); end if;
      f := f || pg_temp.k82_eq('e ' || who || ' can''t read the queue', pg_temp.k82_try('select count(*) from public.storage_purge_queue'), 'refused');
      f := f || pg_temp.k82_eq('e ' || who || ' can''t empty it', pg_temp.k82_try('delete from public.storage_purge_queue where path = ''k082/x.pdf'''), 'refused');
    end loop;
    perform pg_temp.k82_server();
    f := f || pg_temp.k82_eq('e the server can empty it', pg_temp.k82_try('delete from public.storage_purge_queue where path = ''k082/x.pdf'''), 'ran');

    -- f: the client deletes their account
    perform pg_temp.k82_admin();
    delete from auth.users where id = client_u;
    f := f || pg_temp.k82_eq('f their coach keeps the records, marked', (select count(*)::text from public.client_profiles where id = p_one and user_id is null and account_deleted_at is not null), '1');
    f := f || pg_temp.k82_eq('f another coach''s record of the same person is untouched', (select (account_deleted_at is null)::text from public.client_profiles where id = p_two), 'true');
    f := f || pg_temp.k82_eq('f the other client is untouched', (select concat_ws(':', (user_id = other_u)::text, (account_deleted_at is null)::text) from public.client_profiles where id = p_other), 'true:true');
    f := f || pg_temp.k82_eq('f the client who never had an account is untouched', (select (account_deleted_at is null)::text from public.client_profiles where id = p_never), 'true');

    -- g: the 6 years run; the two marked go, nothing else
    perform pg_temp.k82_server();
    f := f || pg_temp.k82_eq('g the clean-up runs', pg_temp.k82_try('select public.coaching_records_purge_old()'), 'ran');
    perform pg_temp.k82_admin();
    f := f || pg_temp.k82_eq('g the deleted account''s records went', (select count(*)::text from public.client_profiles where id = p_one), '0');
    f := f || pg_temp.k82_eq('g records with an account, or never deleted, stay', (select count(*)::text from public.client_profiles where id in (p_other, p_never, p_two)), '3');
    f := f || pg_temp.k82_eq('g the other client''s signed agreement stays', (select count(*)::text from public.agreement_versions where id = v), '1');

    raise exception 'undo' using errcode = 'P0082';
  exception when sqlstate 'P0082' then
    perform pg_temp.k82_admin();
  end;
  f := f || pg_temp.k82_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.k082@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'082 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '082 BREAK-IT CHECKS PASSED';
end
$t$;

-- =============================================================================
-- The tester's cases (2 Dec):
--   h  an old client record with only new coaching (a signed agreement this week, or a file 3 days old) is kept
--   i  a coach can't bring the 6 years forward: making the record look older or deleting its sessions changes nothing
--   j  a won lead with another lead merged into it no longer stops the clean-up, and both leads go
--   k  an organisation's invoice that names the person stays with the organisation
--   l  what else names the person goes too: Fathom's recording of their session, a booking, a to-do about them, a
--      record merged into theirs; their booking link ends at once
--   m  a person who comes back (accepts a new invite) has the mark taken off
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); c uuid; u_sign uuid := gen_random_uuid(); u_file uuid := gen_random_uuid();
  u_old uuid := gen_random_uuid(); u_back uuid := gen_random_uuid();
  p_sign uuid := gen_random_uuid(); p_file uuid := gen_random_uuid(); p_old uuid := gen_random_uuid(); p_merged uuid := gen_random_uuid();
  p_back uuid := gen_random_uuid();
  s_old uuid := gen_random_uuid(); a_sign uuid; v_sign uuid; org uuid; inv_org uuid; lead_won uuid := gen_random_uuid(); lead_in uuid := gen_random_uuid();
  rec uuid; todo uuid; blink uuid;
  old8 constant timestamptz := now() - interval '8 years';
  terms constant jsonb := '{"kind":"sessions","coaching":"6-month coaching","sessions":12,"minutes":60,"noticeHours":24,"startsOn":"2027-01-04","endsOn":"2027-06-18","settle":"full","offerUpfront":false}';
  clauses constant jsonb := '[{"key":"coaching","number":1,"title":"The coaching","paragraphs":[{"text":"You have 12 coaching sessions.","why":null}]}]';
  n integer;
begin
  begin
    perform pg_temp.k82_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'coach.h082@example.invalid', 'authenticated', 'authenticated', now()),
      (u_sign, 'sign.h082@example.invalid', 'authenticated', 'authenticated', now()),
      (u_file, 'file.h082@example.invalid', 'authenticated', 'authenticated', now()),
      (u_old, 'old.h082@example.invalid', 'authenticated', 'authenticated', now()),
      (u_back, 'back.h082@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Hal') returning id into c;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (id, coach_id, name, email, user_id, created_at) values
      (p_sign, c, 'Sign H082', 'sign.h082@example.invalid', u_sign, old8),
      (p_file, c, 'File H082', 'file.h082@example.invalid', u_file, old8),
      (p_old, c, 'Old H082', 'old.h082@example.invalid', u_old, old8),
      (p_back, c, 'Back H082', 'back.h082@example.invalid', u_back, old8);
    insert into public.client_profiles (id, coach_id, name, email, created_at) values (p_merged, c, 'Old H082 (2)', 'old2.h082@example.invalid', old8);
    perform set_config('clarity.linking', '', true);
    update public.client_profiles set merged_into = p_old where id = p_merged;

    -- h: signed this week; a file 3 days old (each with an old session too)
    insert into public.coach_sessions (coach_id, profile_id, kind, starts_at, minutes, outcome, created_at) values
      (c, p_sign, 'coaching', old8, 60, 'held', old8), (c, p_file, 'coaching', old8, 60, 'held', old8), (c, p_back, 'coaching', old8, 60, 'held', old8);
    insert into public.agreements (coach_id, profile_id, status, created_at) values (c, p_sign, 'signed', old8) returning id into a_sign;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at,
                                           client_signed_at, signed_name, signed_email, fingerprint, created_at)
      values (a_sign, c, 1, 'signed', terms, clauses, 960000, now() - interval '3 days', now() - interval '3 days', now() - interval '2 days',
              'Sign H082', 'sign.h082@example.invalid', repeat('d', 64), old8) returning id into v_sign;
    insert into public.agreement_signed_pdfs (version_id, pdf, sha256, file_name) values (v_sign, convert_to('%PDF-' || repeat('x', 1200), 'UTF8'), repeat('0', 64), 'h082.pdf');
    insert into public.client_files (profile_id, name, storage_path, added_by, added_by_user, created_at) values (p_file, 'New.pdf', p_file || '/new-h082.pdf', 'coach', coach_u, now() - interval '3 days');

    -- j, k, l: Old's records, all 8 years old
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes, outcome, created_at) values (s_old, c, p_old, 'coaching', old8, 60, 'held', old8);
    insert into public.coach_leads (id, coach_id, name, email, won_profile_id, won_at, created_at) values (lead_won, c, 'Old H082', 'old.h082@example.invalid', p_old, old8, old8);
    insert into public.coach_leads (id, coach_id, name, email, created_at) values (lead_in, c, 'Old H082', 'old.h082@example.invalid', old8);
    update public.coach_leads set merged_into = lead_won where id = lead_in;
    insert into public.organisations (name) values ('Org H082') returning id into org;
    insert into public.invoices (coach_id, profile_id, organisation_id, kind, status, total_minor, instalment_n, payer_email, issued_on, created_at)
      values (c, p_old, org, 'instalment', 'sent', 50000, 1, 'org.h082@example.invalid', old8::date, old8) returning id into inv_org;
    insert into public.fathom_recordings (coach_id, webhook_id, recording_id, title, starts_at, status, session_id, summary)
      values (c, 'h082-hook', 820082, 'Old H082 call', old8, 'attached', s_old, 'What they said') returning id into rec;
    insert into public.coach_todos (coach_id, title, profile_id, created_at) values (c, 'Send Old H082 the notes', p_old, old8) returning id into todo;
    insert into public.coach_booking_links (coach_id, key, purpose, for_name, for_email, profile_id, minutes, created_at)
      values (c, gen_random_uuid(), 'client', 'Old H082', 'old.h082@example.invalid', p_old, 60, old8) returning id into blink;

    -- the accounts go
    delete from auth.users where id in (u_sign, u_file, u_old, u_back);
    f := f || pg_temp.k82_eq('l the booking link ended at once', (select (revoked_at is not null)::text from public.coach_booking_links where id = blink), 'true');

    -- i: the coach tries to bring Sign's 6 years forward
    perform pg_temp.k82_as(coach_u);
    perform pg_temp.k82_try(format('update public.client_profiles set created_at = now() - interval ''9 years'' where id = %L', p_sign));
    perform pg_temp.k82_try(format('delete from public.coach_sessions where profile_id = %L', p_sign));

    -- m: Back comes back before the 6 years run
    perform pg_temp.k82_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (u_back, 'back.h082@example.invalid', 'authenticated', 'authenticated', now());
    perform set_config('clarity.linking', 'on', true);
    update public.client_profiles set user_id = u_back where id = p_back;
    perform set_config('clarity.linking', '', true);
    f := f || pg_temp.k82_eq('m coming back takes the mark off', (select (account_deleted_at is null)::text from public.client_profiles where id = p_back), 'true');

    perform pg_temp.k82_server();
    n := public.coaching_records_purge_old();
    perform pg_temp.k82_admin();
    f := f || pg_temp.k82_eq('h signed this week: kept, with its signed PDF', (select concat_ws(':', (select count(*) from public.client_profiles where id = p_sign), (select count(*) from public.agreement_signed_pdfs where version_id = v_sign))), '1:1');
    f := f || pg_temp.k82_eq('h a file 3 days old: kept', (select count(*)::text from public.client_profiles where id = p_file), '1');
    f := f || pg_temp.k82_eq('j the old record went, the merged lead no longer stopping it', (select concat_ws(':', (select count(*) from public.client_profiles where id = p_old), (select count(*) from public.coach_leads where id in (lead_won, lead_in)))), '0:0');
    f := f || pg_temp.k82_eq('k the organisation''s invoice stays', (select count(*)::text from public.invoices where id = inv_org), '1');
    f := f || pg_temp.k82_eq('l Fathom''s recording, the to-do and the booking link went', (select concat_ws(':', (select count(*) from public.fathom_recordings where id = rec), (select count(*) from public.coach_todos where id = todo), (select count(*) from public.coach_booking_links where id = blink))), '0:0:0');
    f := f || pg_temp.k82_eq('l the record merged into theirs went too', (select count(*)::text from public.client_profiles where id = p_merged), '0');
    f := f || pg_temp.k82_eq('m the person who came back is untouched', (select count(*)::text from public.client_profiles where id = p_back), '1');

    raise exception 'undo' using errcode = 'P0082';
  exception when sqlstate 'P0082' then
    perform pg_temp.k82_admin();
  end;
  f := f || pg_temp.k82_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.h082@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'082 BREAK-IT (tester''s cases) FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '082 BREAK-IT CHECKS PASSED (the tester''s cases too)';
end
$t$;

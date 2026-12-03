-- =============================================================================
-- 081_two_year_cleanups_test.sql
-- Checks supabase/migrations/081_two_year_cleanups.sql. RUN ORDER: after 081 (twice is fine), then
-- 081_two_year_cleanups_breakit_test.sql. Dry run only, on a local stand-in or the test project. Everything it makes
-- is undone at the end.
--
-- WHAT IT CHECKS
--   a  opening a Health Check with its details stamps the last visit (at most once an hour), and nothing else changes
--   b  the Health Check clean-up deletes only what was last visited more than 2 years ago; nothing younger is touched
--   c  a Health Check sent by a partner follows exactly the same rule
--   d  the guest clean-up deletes only guests 2 years past their last visit (or their claim); nothing younger
--   e  run_cleanups runs both and says how many went; the daily job is clarity-cleanups at 03:40 where pg_cron is on
--   f  every Health Check has a last visit
--   g  081 is recorded
-- It ends with 081 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
-- 092: a partner works only once they have signed the current partner agreement. Each partner this test makes signs it
-- here (undone with everything else at the end); before 092 there is nothing to sign.
create or replace function pg_temp.sign_092() returns void language plpgsql as $f$
begin
  if to_regclass('public.partner_agreement_signatures') is null then
    return;
  end if;
  execute $s$insert into public.partner_agreement_signatures (coach_id, user_id, version, party_name, registered_address, signer_name,
      signer_role, signed_name, signed_text, text_sha256, published_at, signed_for)
    select c.id, c.user_id, v.version, 'A test partner', 'A test address', 'A test signer', 'Director', 'A test signer', 'A test',
           repeat('0', 64), v.published_at, v.signed_for
      from public.coaches c cross join (select * from public.partner_agreement_versions order by version desc limit 1) v
     where c.role = 'partner'
    on conflict (coach_id, version) do nothing$s$;
end $f$;

create or replace function pg_temp.c81_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.c81_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.c81_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.c81_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.c81_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  partner_u uuid := gen_random_uuid(); partner_c uuid;
  l_p_old jsonb; l_p_new jsonb; l_a jsonb;
  t_old text; t_young text; t_edge text; t_saved text; t_p_old text; t_p_new text;
  ins text;
  r jsonb; v_before timestamptz; v_upd timestamptz; v_ver integer;
  g_old uuid := gen_random_uuid(); g_young uuid := gen_random_uuid(); g_claim_old uuid := gen_random_uuid(); g_claim_young uuid := gen_random_uuid();
begin
  begin
    perform pg_temp.c81_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (partner_u, 'partner.c081@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pax') returning id into partner_c;
    perform pg_temp.sign_092();

    -- Two partner links (075), made as the partner does.
    perform pg_temp.c81_as(partner_u);
    l_p_old := public.partner_hc_create('Old partner team C081', 'p-old.c081@example.invalid');
    l_p_new := public.partner_hc_create('New partner team C081', 'p-new.c081@example.invalid');
    l_a := public.partner_hc_create('Stamp team C081', 'stamp.c081@example.invalid');
    t_p_old := l_p_old ->> 'token'; t_p_new := l_p_new ->> 'token';

    -- Four ordinary ones, written straight in (no coach), at chosen ages.
    perform pg_temp.c81_admin();
    t_old := 'c081-old-' || gen_random_uuid(); t_young := 'c081-young-' || gen_random_uuid();
    t_edge := 'c081-edge-' || gen_random_uuid(); t_saved := 'c081-saved-' || gen_random_uuid();
    insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, created_at, updated_at, last_visit_at) values
      (t_old,   'x', 'Old C081',   'old.c081@example.invalid',   now() - interval '3 years', now() - interval '3 years', now() - interval '2 years 1 day'),
      (t_young, 'x', 'Young C081', 'young.c081@example.invalid', now() - interval '3 years', now() - interval '3 years', now() - interval '1 year'),
      (t_edge,  'x', 'Edge C081',  'edge.c081@example.invalid',  now() - interval '3 years', now() - interval '3 years', now() - interval '2 years' + interval '1 day'),
      -- saved long ago but visited lately: the visit counts
      (t_saved, 'x', 'Saved C081', 'saved.c081@example.invalid', now() - interval '5 years', now() - interval '5 years', now() - interval '3 days');
    update public.alignment_sessions set last_visit_at = now() - interval '2 years 1 day' where token = t_p_old;
    update public.alignment_sessions set last_visit_at = now() - interval '23 months' where token = t_p_new;

    -- a: the stamp
    update public.alignment_sessions set last_visit_at = now() - interval '3 hours' where token = l_a ->> 'token';
    select updated_at, version into v_upd, v_ver from public.alignment_sessions where token = l_a ->> 'token';
    perform pg_temp.c81_anon();
    r := public.alignment_open(l_a ->> 'token', 'stamp.c081@example.invalid', l_a ->> 'access_code');
    f := f || pg_temp.c81_eq('a it opens', r ->> 'ok', 'true');
    perform pg_temp.c81_admin();
    f := f || pg_temp.c81_eq('a the visit is stamped', (select (last_visit_at > now() - interval '1 minute')::text from public.alignment_sessions where token = l_a ->> 'token'), 'true');
    f := f || pg_temp.c81_eq('a nothing else changed', (select concat_ws(':', (updated_at = v_upd)::text, (version = v_ver)::text) from public.alignment_sessions where token = l_a ->> 'token'), 'true:true');
    update public.alignment_sessions set last_visit_at = now() - interval '10 minutes' where token = l_a ->> 'token';
    select last_visit_at into v_before from public.alignment_sessions where token = l_a ->> 'token';
    perform pg_temp.c81_anon();
    perform public.alignment_open(l_a ->> 'token', 'stamp.c081@example.invalid', l_a ->> 'access_code');
    perform pg_temp.c81_admin();
    f := f || pg_temp.c81_eq('a a second visit within the hour writes nothing', (select (last_visit_at = v_before)::text from public.alignment_sessions where token = l_a ->> 'token'), 'true');
    perform pg_temp.c81_anon();
    perform public.alignment_open(l_a ->> 'token', 'stamp.c081@example.invalid', 'WRONG1');
    perform pg_temp.c81_admin();
    f := f || pg_temp.c81_eq('a wrong details are no visit', (select (last_visit_at = v_before)::text from public.alignment_sessions where token = l_a ->> 'token'), 'true');

    -- b and c: the Health Check clean-up, as the server
    perform pg_temp.c81_server();
    perform public.alignment_purge_old();
    perform pg_temp.c81_admin();
    f := f || pg_temp.c81_eq('b over 2 years since the last visit is deleted', (select count(*)::text from public.alignment_sessions where token = t_old), '0');
    f := f || pg_temp.c81_eq('b a year since the last visit is kept', (select count(*)::text from public.alignment_sessions where token = t_young), '1');
    f := f || pg_temp.c81_eq('b a day short of 2 years is kept', (select count(*)::text from public.alignment_sessions where token = t_edge), '1');
    f := f || pg_temp.c81_eq('b saved long ago but visited lately is kept', (select count(*)::text from public.alignment_sessions where token = t_saved), '1');
    f := f || pg_temp.c81_eq('b nothing younger than 2 years anywhere is touched', (select count(*)::text from public.alignment_sessions where last_visit_at < now() - interval '2 years'), '0');
    f := f || pg_temp.c81_eq('c a partner''s over 2 years is deleted', (select count(*)::text from public.alignment_sessions where token = t_p_old), '0');
    f := f || pg_temp.c81_eq('c a partner''s under 2 years is kept', (select count(*)::text from public.alignment_sessions where token = t_p_new), '1');
    f := f || pg_temp.c81_eq('c the partner''s other link is kept', (select count(*)::text from public.alignment_sessions where token = l_a ->> 'token'), '1');

    -- d: guests
    insert into public.guests (id, email, last_visit_at, claimed_at) values
      (g_old, 'g-old.c081@example.invalid', now() - interval '2 years 1 day', null),
      (g_young, 'g-young.c081@example.invalid', now() - interval '2 years' + interval '1 day', null),
      (g_claim_old, 'g-claim-old.c081@example.invalid', now() - interval '3 years', now() - interval '2 years 1 day'),
      (g_claim_young, 'g-claim-young.c081@example.invalid', now() - interval '3 years', now() - interval '1 year');

    -- e: both together, as the job runs them (no caller)
    r := public.run_cleanups();
    f := f || pg_temp.c81_eq('e it says what went', (select concat_ws(':', (r ? 'guests')::text, (r ? 'health_checks')::text, ((r ->> 'guests')::int >= 2)::text)), 'true:true:true');
    f := f || pg_temp.c81_eq('d guests over 2 years go', (select count(*)::text from public.guests where id in (g_old, g_claim_old)), '0');
    f := f || pg_temp.c81_eq('d guests under 2 years stay', (select count(*)::text from public.guests where id in (g_young, g_claim_young)), '2');
    if to_regnamespace('cron') is not null and to_regclass('cron.job') is not null then
      execute 'select string_agg(schedule || ''|'' || command, '','') from cron.job where jobname = ''clarity-cleanups''' into ins;
      f := f || pg_temp.c81_eq('e one daily job at 03:40', ins, '40 3 * * *|select public.run_cleanups()');
    end if;

    raise exception 'undo' using errcode = 'P0081';
  exception when sqlstate 'P0081' then
    perform pg_temp.c81_admin();
  end;
  -- f
  f := f || pg_temp.c81_eq('f every Health Check has a last visit', (select count(*)::text from public.alignment_sessions where last_visit_at is null), '0');
  f := f || pg_temp.c81_eq('f the column refuses an empty last visit', (select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'alignment_sessions' and column_name = 'last_visit_at'), 'NO');
  -- g
  f := f || pg_temp.c81_eq('g 081 is recorded', (select count(*)::text from public.migration_log where number = 81), '1');
  f := f || pg_temp.c81_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.c081@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'081 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '081 CHECKS PASSED';
end
$t$;

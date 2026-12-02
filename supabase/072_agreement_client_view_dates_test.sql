-- =============================================================================
-- 072_agreement_client_view_dates_test.sql
-- Checks supabase/migrations/072_agreement_client_view_dates.sql. RUN ORDER:
-- 049 to 068, then 072 (twice is fine), then this, then
-- 072_agreement_client_view_dates_breakit_test.sql, then 065's, 064's and
-- 061's tests. Dry run only, on a local stand-in or the test project.
-- Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   - _agreement_client_view keeps 065's setting: SECURITY DEFINER, stable,
--     search_path '', and no one may call it but its two callers;
--   - every key 065 gave is still given, with the same values, plus
--     ends_on, paused_from, paused_to, ending_on and ending_by;
--   - a client whose running agreement is paused reads the pause and the
--     moved end in my_agreements(); one ending early reads the early end and
--     who asked; one with neither reads all five as empty;
--   - an organisation-funded client reads the dates, and still no money;
--   - 072 is recorded.
--   It ends with the notice 072 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.t72_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.t72_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.t72_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.t72_user(p_label text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at)
  values (u, 'stage-e-072-' || p_label || '-' || u || '@example.invalid', 'authenticated', 'authenticated', now());
  return u;
end $f$;
create or replace function pg_temp.t72_n(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.t72_rows(p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return 'error ' || sqlstate;
end $f$;
-- Refused or no rows: either way nothing.
create or replace function pg_temp.t72_none(p text) returns text language sql as $f$
  select case when p in ('0', 'error 42501') then 'nothing' else p end;
$f$;
create or replace function pg_temp.t72_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want
              then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))]
              else '{}'::text[] end;
$f$;
do $t$
declare
  f text[] := '{}';
  coach_u uuid; sam_u uuid; zoe_u uuid; ivy_u uuid; c uuid;
  p_sam uuid := gen_random_uuid(); p_zoe uuid := gen_random_uuid(); p_ivy uuid := gen_random_uuid();
  a_sam uuid; a_zoe uuid; a_ivy uuid; v_sam uuid; v_zoe uuid; v_ivy uuid;
  terms jsonb := '{"kind":"sessions","startsOn":"2026-09-01","endsOn":"2027-02-28","sessions":6}';
  clauses jsonb := '[{"key":"coaching","number":1,"title":"The coaching","paragraphs":[{"text":"You have 6 coaching sessions.","why":null}]},{"key":"investment","number":2,"title":"Your investment","money":true,"paragraphs":[{"text":"£1,800.","why":null}]}]';
  j jsonb;
  k text;
begin
  f := f || pg_temp.t72_eq('a its setting is kept',
    (select concat_ws(':', p.prosecdef, p.provolatile, array_to_string(p.proconfig, ','))
       from pg_proc p where p.oid = 'public._agreement_client_view(uuid)'::regprocedure), 't:s:search_path=""');
  f := f || pg_temp.t72_eq('b no one calls it directly',
    (select concat_ws(':', has_function_privilege('anon', 'public._agreement_client_view(uuid)', 'execute'),
                           has_function_privilege('authenticated', 'public._agreement_client_view(uuid)', 'execute'),
                           has_function_privilege('service_role', 'public._agreement_client_view(uuid)', 'execute'))), 'f:f:f');
  begin
    perform pg_temp.t72_admin();
    coach_u := pg_temp.t72_user('cory'); sam_u := pg_temp.t72_user('sam'); zoe_u := pg_temp.t72_user('zoe'); ivy_u := pg_temp.t72_user('ivy');
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Cory') returning id into c;
    insert into public.client_profiles (id, coach_id, name, email, time_zone) values
      (p_sam, c, 'Sam T072', 'sam.t072@example.invalid', 'Europe/London'),
      (p_zoe, c, 'Zoe T072', 'zoe.t072@example.invalid', 'Europe/London'),
      (p_ivy, c, 'Ivy T072', 'ivy.t072@example.invalid', 'Europe/London');
    perform set_config('clarity.linking', 'on', true);
    update public.client_profiles set user_id = sam_u where id = p_sam;
    update public.client_profiles set user_id = zoe_u where id = p_zoe;
    update public.client_profiles set user_id = ivy_u where id = p_ivy;
    perform set_config('clarity.linking', '', true);
    insert into public.agreements (coach_id, profile_id) values (c, p_sam) returning id into a_sam;
    insert into public.agreements (coach_id, profile_id) values (c, p_zoe) returning id into a_zoe;
    insert into public.agreements (coach_id, profile_id) values (c, p_ivy) returning id into a_ivy;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at)
      values (a_sam, c, 1, 'sent', terms, clauses, 180000, now()) returning id into v_sam;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, funded_by)
      values (a_zoe, c, 1, 'sent', terms, clauses, 180000, now(), 'Harbour T072') returning id into v_zoe;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at)
      values (a_ivy, c, 1, 'sent', terms, clauses, 180000, now()) returning id into v_ivy;
    -- As the server's Pause and End early leave them (065's columns; the server writes them, never a coach).
    update public.agreements set paused_from = date '2026-11-02', paused_to = date '2026-11-30', ends_on = date '2027-03-28' where id = a_sam;
    update public.agreements set ending_on = date '2026-12-31', ending_by = 'client' where id = a_zoe;

    j := public._agreement_client_view(v_ivy);
    foreach k in array array['id', 'agreement_id', 'reference', 'version', 'status', 'current', 'sent_at', 'client_signed_at', 'coach_signed_at',
                             'funded_by', 'currency', 'fx_rate', 'fx_at', 'total_minor', 'terms', 'clauses', 'changes', 'signed_name',
                             'signed_email', 'fingerprint', 'client_signature_id', 'agreement_kind', 'send_as', 'personal_note', 'expires_on',
                             'agreement_status', 'start_now', 'start_now_at', 'settle_choice', 'amends', 'change_pending',
                             'ends_on', 'paused_from', 'paused_to', 'ending_on', 'ending_by'] loop
      if not j ? k then f := f || ('c the view still gives ' || k); end if;
    end loop;
    -- 086 adds the client's two signing choices (health_consent, no_recording) to the view: 38 once it has run.
    f := f || pg_temp.t72_eq('c 065''s 31 keys and the five dates, nothing more (and 086''s two choices)', (select count(*)::text from jsonb_object_keys(j)),
      case when to_regprocedure('public.link_sign(text,text,text,text,text,boolean,text,boolean,boolean)') is null then '36' else '38' end);
    f := f || pg_temp.t72_eq('d with neither, all five are empty',
      concat_ws(',', j ->> 'ends_on', j ->> 'paused_from', j ->> 'paused_to', j ->> 'ending_on', j ->> 'ending_by'), '');
    f := f || pg_temp.t72_eq('d and 065''s keys keep their values', concat_ws(':', j ->> 'total_minor', j ->> 'status', j -> 'terms' ->> 'endsOn'), '180000:sent:2027-02-28');

    perform pg_temp.t72_as(sam_u);
    j := (select x from jsonb_array_elements(public.my_agreements()) x where x ->> 'id' = v_sam::text);
    f := f || pg_temp.t72_eq('e a paused client reads the pause and the moved end',
      concat_ws(',', j ->> 'paused_from', j ->> 'paused_to', j ->> 'ends_on', coalesce(j ->> 'ending_on', '-')), '2026-11-02,2026-11-30,2027-03-28,-');
    f := f || pg_temp.t72_eq('e and the terms as signed', j -> 'terms' ->> 'endsOn', '2027-02-28');

    perform pg_temp.t72_as(zoe_u);
    j := (select x from jsonb_array_elements(public.my_agreements()) x where x ->> 'id' = v_zoe::text);
    f := f || pg_temp.t72_eq('f an organisation-funded client reads the early end and who asked',
      concat_ws(',', j ->> 'ending_on', j ->> 'ending_by', coalesce(j ->> 'paused_from', '-')), '2026-12-31,client,-');
    f := f || pg_temp.t72_eq('f and still no money',
      concat_ws(',', coalesce(j ->> 'total_minor', '-'), coalesce(j ->> 'currency', '-'),
                (select count(*)::text from jsonb_array_elements(j -> 'clauses') x where x ->> 'money' = 'true')), '-,-,0');

    perform pg_temp.t72_as(ivy_u);
    j := public.my_agreements() -> 0;
    f := f || pg_temp.t72_eq('g a client with neither reads them empty',
      concat_ws(',', j ->> 'ends_on', j ->> 'paused_from', j ->> 'paused_to', j ->> 'ending_on', j ->> 'ending_by', 'x'), 'x');

    perform pg_temp.t72_admin();
    raise exception 'undo' using errcode = 'P0072';
  exception when sqlstate 'P0072' then
    perform pg_temp.t72_admin();
  end;
  f := f || pg_temp.t72_eq('h 072 is recorded', (select count(*)::text from public.migration_log where number = 72), '1');
  f := f || pg_temp.t72_eq('z everything the checks made is undone',
    (select count(*)::text from auth.users where email like 'stage-e-072-%@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'072 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '072 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 174_reminder_send_log_test.sql
-- Checks supabase/migrations/174_reminder_send_log.sql. RUN ORDER: after 174 (twice is fine). Dry run only, on a local
-- stand-in. Everything it makes is undone at the end. Nothing is sent.
--
-- WHAT IT CHECKS (an invented coach and invoice)
--   a  a reminder drafted (no sent_at) has an empty log; its first send adds that time
--   b  a resend of the same stage (sent_at set again, as the one reminder rule does) adds the new time, keeping the first
--   c  nothing else rewrites the log: an update that tries to set `sends`, or changes settle_by, keeps it as it was;
--      the same sent_at written twice is kept once
--   d  agreement_reminders has the same trigger; 174 is recorded
-- It ends with 174 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.n_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
declare sid uuid := gen_random_uuid();
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  if to_regclass('auth.sessions') is not null and p is not null then
    begin
      execute 'insert into auth.sessions (id, user_id, created_at, updated_at) values ($1, $2, $3, $3)' using sid, p, now();
    exception when others then
      null;
    end;
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal,
    'amr', json_build_array(json_build_object('method', 'password', 'timestamp', floor(extract(epoch from now()))::bigint)),
    'iat', floor(extract(epoch from now()))::bigint, 'session_id', sid)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.n_anon() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.n_server() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.n_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.n_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.n_try(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ran';
exception when others then
  return 'error ' || sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid();
  coach_c uuid;
  inv uuid := gen_random_uuid();
  rem uuid := gen_random_uuid();
  t1 timestamptz := '2026-12-09 15:28:00+00';
  t2 timestamptz := '2026-12-10 09:02:00+00';
begin
  begin
    perform pg_temp.n_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'log-174-coach@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name) values (coach_u, 'coach', 'Nia', 'Nia Invented') returning id into coach_c;
    insert into public.invoices (id, coach_id, kind, status, total_minor) values (inv, coach_c, 'one_off', 'sent', 30000);
    -- a
    insert into public.invoice_reminders (id, invoice_id, coach_id, stage) values (rem, inv, coach_c, 3);
    f := f || pg_temp.n_eq('a drafted: empty log', (select cardinality(sends)::text from public.invoice_reminders where id = rem), '0');
    update public.invoice_reminders set sent_at = t1 where id = rem;
    f := f || pg_temp.n_eq('a first send kept', (select sends::text from public.invoice_reminders where id = rem), format('{"%s"}', t1));
    -- b
    update public.invoice_reminders set sent_at = t2 where id = rem;
    f := f || pg_temp.n_eq('b a resend adds its time', (select cardinality(sends)::text || ':' || (sends[1] = t1)::text || ':' || (sends[2] = t2)::text from public.invoice_reminders where id = rem), '2:true:true');
    -- c
    update public.invoice_reminders set sends = '{}' where id = rem;
    f := f || pg_temp.n_eq('c the log can''t be emptied', (select cardinality(sends)::text from public.invoice_reminders where id = rem), '2');
    update public.invoice_reminders set settle_by = current_date + 7, sent_at = t2 where id = rem;
    f := f || pg_temp.n_eq('c the same time twice is kept once', (select cardinality(sends)::text from public.invoice_reminders where id = rem), '2');
    -- d
    f := f || pg_temp.n_eq('d agreement_reminders keeps its log too', (select count(*)::text from pg_trigger where tgname = 'agreement_reminders_sends' and tgrelid = 'public.agreement_reminders'::regclass), '1');
    f := f || pg_temp.n_eq('d the column', (select count(*)::text from information_schema.columns where table_schema = 'public' and table_name = 'agreement_reminders' and column_name = 'sends'), '1');

    raise exception 'undo' using errcode = 'P0174';
  exception when sqlstate 'P0174' then
    perform pg_temp.n_admin();
  end;
  f := f || pg_temp.n_eq('d 174 is recorded', (select count(*)::text from public.migration_log where number = 174), '1');
  f := f || pg_temp.n_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'log-174-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'174 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '174 CHECKS PASSED';
end
$t$;

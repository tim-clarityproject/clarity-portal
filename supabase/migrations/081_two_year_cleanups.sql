-- =============================================================================
-- 081: the two 2-year clean-ups, scheduled (Friday pack 2, part 1; Claude's call, 2 Dec: keep the promise).
--
-- Two promises were already made and nothing kept them:
--   * the outside Health Check says "Your answers are kept for 2 years after your last visit";
--   * guest_purge_old (035) deletes a guest 2 years after their last visit, but nothing ever ran it.
--
--   1. alignment_sessions.last_visit_at: when the person last opened their Health Check with their details. Filled
--      for older rows from the latest time the row already holds; stamped on every successful sign-in to the link
--      (_alignment_auth made again exactly as 076's, with that one stamp, at most once an hour).
--   2. alignment_purge_old(): deletes each outside Health Check whose last visit was more than 2 years ago,
--      a partner's (075) exactly as anyone else's. Service role, the owner, or a job in the database.
--   3. run_cleanups(): both clean-ups, run by pg_cron every day at 03:40 (cron job clarity-cleanups); 082 adds the
--      6-year coaching records clean-up to it.
--
-- Nothing younger than 2 years is touched. Additive and safe to run twice. Needs 035 and 076.
-- Tests: supabase/081_two_year_cleanups_test.sql and supabase/081_two_year_cleanups_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.guest_purge_old()') is null
     or to_regprocedure('public._alignment_partner_off(boolean, uuid)') is null then
    raise exception '081 needs 035 and 076 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the last visit
alter table public.alignment_sessions add column if not exists last_visit_at timestamptz;
update public.alignment_sessions
   set last_visit_at = greatest(created_at, updated_at, completed_at, notified_at, code_reissued_at, claimed_at)
 where last_visit_at is null;
alter table public.alignment_sessions alter column last_visit_at set default now();
alter table public.alignment_sessions alter column last_visit_at set not null;
create index if not exists alignment_sessions_last_visit_idx on public.alignment_sessions (last_visit_at);
comment on column public.alignment_sessions.last_visit_at is
  'When the person last opened this Health Check with their email and code (081). Deleted 2 years after it (alignment_purge_old).';

-- 076's _alignment_auth, word for word, with the last visit stamped on a match.
create or replace function public._alignment_auth(
  p_token text,
  p_email text,
  p_code  text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  s public.alignment_sessions;
  v_replaced boolean := false;
  v_name text;
begin
  select * into s
  from public.alignment_sessions
  where token = coalesce(p_token, '')
  for update;

  if not found or s.link_disabled then
    return jsonb_build_object(
      'ok', false, 'error', 'invalid',
      'message', 'Those details don’t match. Check the email and access code you were sent.');
  end if;

  -- 076: a switched-off partner's link nobody has started has ended. Said before the details are checked, so nothing
  -- is counted against them; the page already knows it from alignment_link_ended.
  if s.status = 'invited' and public._alignment_partner_off(s.partner_owned, s.coach_user_id) then
    v_name := public._alignment_first_word(s.coach_name);
    return jsonb_build_object(
      'ok', false, 'error', 'ended', 'name', v_name,
      'message', 'This link has ended. Ask ' || coalesce(v_name, 'the person who sent it') || ' for a new one.');
  end if;

  if s.locked_until is not null and s.locked_until > now() then
    return jsonb_build_object(
      'ok', false, 'error', 'locked',
      'message', 'Too many attempts. Please try again in a few minutes.');
  end if;

  if lower(btrim(coalesce(p_email, ''))) = s.respondent_email
     and crypt(upper(btrim(coalesce(p_code, ''))), s.access_code_hash) = s.access_code_hash then
    if s.failed_attempts <> 0 or s.locked_until is not null then
      update public.alignment_sessions
         set failed_attempts = 0, locked_until = null
       where id = s.id;
    end if;
    -- 081: the visit counts towards the 2 years (at most one write an hour; updated_at is left alone).
    if s.last_visit_at is null or s.last_visit_at < now() - interval '1 hour' then
      update public.alignment_sessions set last_visit_at = now() where id = s.id;
    end if;
    return jsonb_build_object('ok', true, 'id', s.id);
  end if;

  -- The code that was just replaced, while the new one waits for the guest.
  v_replaced := s.new_code is not null and s.replaced_code_hash is not null
    and lower(btrim(coalesce(p_email, ''))) = s.respondent_email
    and crypt(upper(btrim(coalesce(p_code, ''))), s.replaced_code_hash) = s.replaced_code_hash;

  -- Wrong details (the replaced code included): count it, and lock for 15
  -- minutes after 5 misses.
  if s.failed_attempts + 1 >= 5 then
    update public.alignment_sessions
       set failed_attempts = 0, locked_until = now() + interval '15 minutes'
     where id = s.id;
  else
    update public.alignment_sessions
       set failed_attempts = failed_attempts + 1
     where id = s.id;
  end if;

  if v_replaced then
    return jsonb_build_object(
      'ok', false, 'error', 'new_code',
      'message', 'Your access code has changed. Check your email for the new one.');
  end if;
  return jsonb_build_object(
    'ok', false, 'error', 'invalid',
    'message', 'Those details don’t match. Check the email and access code you were sent.');
end;
$$;
revoke all on function public._alignment_auth(text, text, text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 2. the Health Check clean-up
create or replace function public.alignment_purge_old()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  -- the server (service role), the owner, or a job run in the database itself (no caller's claims), as guest_purge_old
  if not (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
          or (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = '' and (select auth.uid()) is null)
          or public.is_owner()) then
    raise exception 'Only the owner can do this. Ask them to do it.' using errcode = '42501';
  end if;
  -- Every outside Health Check, a partner's included, 2 years after its last visit.
  delete from public.alignment_sessions where last_visit_at < now() - interval '2 years';
  get diagnostics n = row_count;
  return n;
end;
$$;
comment on function public.alignment_purge_old() is
  'Deletes each outside Health Check 2 years after its last visit, a partner''s alike (081). Run daily by run_cleanups.';
revoke all on function public.alignment_purge_old() from public, anon, authenticated;
grant execute on function public.alignment_purge_old() to authenticated; -- the owner, as 035's guest_purge_old (the function checks)

-- ---------------------------------------------------------------- 3. the daily job
create or replace function public.run_cleanups()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare g integer; a integer;
begin
  -- Each clean-up on its own, so one that fails never stops the other; a failure is a warning in the job's log.
  begin g := public.guest_purge_old();
  exception when others then raise warning '081: the guest clean-up stopped: %', sqlerrm; end;
  begin a := public.alignment_purge_old();
  exception when others then raise warning '081: the Health Check clean-up stopped: %', sqlerrm; end;
  return jsonb_build_object('guests', g, 'health_checks', a);
end;
$$;
comment on function public.run_cleanups() is
  'Run by pg_cron every day at 03:40 (081, cron job clarity-cleanups): guests and outside Health Checks 2 years after the last visit.';
revoke all on function public.run_cleanups() from public, anon, authenticated, service_role;

do $$
declare
  v_id bigint;
begin
  if to_regnamespace('cron') is null or to_regprocedure('cron.schedule(text,text,text)') is null then
    raise notice '081: pg_cron isn''t on this database, so the clean-ups aren''t scheduled here.';
    return;
  end if;
  for v_id in execute 'select jobid from cron.job where jobname = $1' using 'clarity-cleanups' loop
    execute 'select cron.unschedule($1::bigint)' using v_id;
  end loop;
  execute 'select cron.schedule($1, $2, $3)' using 'clarity-cleanups', '40 3 * * *', 'select public.run_cleanups()';
  raise notice '081: the clean-ups run every day at 03:40 (cron job clarity-cleanups).';
end
$$;

select public.record_migration(81, '081_two_year_cleanups');

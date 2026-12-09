-- =============================================================================
-- test-project-usage.sql: what is using the TEST project's (clarity-portal-test) free quota, and a clean-up of old
-- test data. For Tim to run in the test project's SQL Editor; Claude Code never runs it on anything hosted.
-- Written in cycle 26 (NEXT.md 9 Dec 10:45: the clarity-testing org shows "Exceeding usage limits", restricted from
-- 19 Dec if it stays over). Never on live: part B refuses any project whose owner coach isn't the invented Alex Morgan
-- (coach-owner@example.com), which live never has.
--
-- PART A reads only. Run it first, on its own, and send Claude its rows (they hold sizes and counts, no one's data).
-- PART B deletes old test data inside one transaction that ends in ROLLBACK, so the first run only reports what it
-- would delete. Read its notices; to keep the clean-up, change the last line to COMMIT and run part B again.
-- PART C (optional, its own query, after B is committed): VACUUM, so the freed space is reused at once.
--
-- What is kept, always: every coach and their data; the accounts Tim signs in with (coach-owner, coach-two, client,
-- org-client, basic-test, partner-test at example.com, the practice-small-* people, and every gmail address, which
-- are Tim's tadutton1+test addresses); anyone made in the last 3 days; anything a delete can't remove cleanly (a
-- person still linked to a coach's records is skipped, never forced).
-- =============================================================================

-- ----------------------------------------------------------------------------- PART A (reads only)
-- 1. The database's size (Free plan: 500 MB) and the 25 biggest tables in any schema (auth's logs, cron's run
--    history and pg_net's answers included, which grow by themselves).
select pg_size_pretty(pg_database_size(current_database())) as database_size;
select n.nspname as schema, c.relname as table_name,
       pg_size_pretty(pg_total_relation_size(c.oid)) as total_size, c.reltuples::bigint as rows_estimate
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where c.relkind in ('r', 'm', 'p') and n.nspname not in ('pg_catalog', 'information_schema')
 order by pg_total_relation_size(c.oid) desc
 limit 25;
-- 2. Storage (Free plan: 1 GB): bytes by bucket (PDFs, exports, uploads).
select bucket_id, count(*) as files, pg_size_pretty(coalesce(sum((metadata ->> 'size')::bigint), 0)) as size
  from storage.objects group by bucket_id order by sum((metadata ->> 'size')::bigint) desc nulls last;
-- 3. The scheduled jobs and how often each runs (127's every 10 seconds is 8,640 runs a day; each is a query, a log line
--    and a cron.job_run_details row). Errors here mean pg_cron isn't on, which is fine.
select jobname, schedule, active from cron.job order by jobname;
-- 4. People: how many accounts, and how many look like a suite's throwaway (example.invalid, or a timestamp in the name).
select count(*) as accounts,
       count(*) filter (where email like '%@example.invalid' or email ~ '[0-9]{10,}') as throwaway_looking,
       count(*) filter (where created_at < now() - interval '3 days' and (email like '%@example.invalid' or email ~ '[0-9]{10,}')) as throwaway_older_than_3_days
  from auth.users;

-- ----------------------------------------------------------------------------- PART B (clean-up; ends in ROLLBACK)
begin;
do $clean$
declare
  n bigint;
  kept bigint := 0;
  gone bigint := 0;
  u record;
begin
  -- Never live: the owner coach here must be the invented Alex Morgan.
  if not exists (select 1 from public.coaches c join auth.users a on a.id = c.user_id
                  where c.role = 'owner' and lower(a.email) = 'coach-owner@example.com')
     and coalesce(current_setting('clarity.cleanup_target', true), '') <> 'stand-in' then
    raise exception 'Stopped: this is not the test project (its owner coach is not coach-owner@example.com). Nothing was changed.';
  end if;

  -- 1. pg_cron's run history older than 7 days (it is never purged by itself).
  if to_regclass('cron.job_run_details') is not null then
    execute 'delete from cron.job_run_details where end_time < now() - interval ''7 days''';
    get diagnostics n = row_count;
    raise notice 'B1 cron run history older than 7 days: % rows', n;
  end if;
  -- 2. The sign-in audit log older than 14 days (every suite sign-in wrote to it), and sessions and refresh tokens
  --    not used for 30 days (those people are simply signed out).
  begin
    if to_regclass('auth.audit_log_entries') is not null then
      execute 'delete from auth.audit_log_entries where created_at < now() - interval ''14 days''';
      get diagnostics n = row_count;
      raise notice 'B2 sign-in audit log older than 14 days: % rows', n;
    end if;
    if to_regclass('auth.sessions') is not null then
      execute 'delete from auth.sessions where coalesce(updated_at, created_at) < now() - interval ''30 days''';
      get diagnostics n = row_count;
      raise notice 'B2 sessions unused for 30 days: % rows (their refresh tokens go with them)', n;
    end if;
  exception when insufficient_privilege then
    raise notice 'B2 skipped: this role may not change the auth logs here.';
  end;
  -- 3. Errors recorded more than 30 days ago (100's own purge keeps 90 days on live).
  if to_regclass('public.app_errors') is not null then
    execute 'delete from public.app_errors where last_at < now() - interval ''30 days''';
    get diagnostics n = row_count;
    raise notice 'B3 errors older than 30 days: % rows', n;
  end if;
  -- 4. The suites' throwaway people (from before 25 Nov, when suites still ran here), one at a time: a person still
  --    linked to anything a delete may not take with it is kept and counted, never forced.
  for u in
    select a.id from auth.users a
     where a.created_at < now() - interval '3 days'
       and (a.email like '%@example.invalid' or a.email ~ '[0-9]{10,}')
       and lower(a.email) not in ('coach-owner@example.com', 'coach-two@example.com', 'client@example.com', 'org-client@example.com')
       and a.email not ilike 'basic-test%' and a.email not ilike 'partner-test%' and a.email not ilike 'practice-small-%'
       and a.email not ilike '%@gmail.com'
       and not exists (select 1 from public.coaches c where c.user_id = a.id)
  loop
    begin
      delete from auth.users where id = u.id;
      gone := gone + 1;
    exception when others then
      kept := kept + 1;
    end;
  end loop;
  raise notice 'B4 throwaway accounts older than 3 days: % deleted with their own data, % kept (still linked)', gone, kept;
end
$clean$;
-- Change this ROLLBACK to COMMIT once the notices above look right, and run PART B again.
rollback;

-- ----------------------------------------------------------------------------- PART C (optional, run on its own)
-- vacuum (analyze);
-- Optional, test project only, if logs stay over: 127's settle job every minute instead of every 10 seconds (a mark
-- then settles within a minute on the test project; live keeps 10 seconds):
-- select cron.unschedule('clarity-settle-pending');
-- select cron.schedule('clarity-settle-pending', '* * * * *', 'select public.run_settle_pending()');

-- =============================================================================
-- 100: errors recorded for the owner (full sweep item 3; Tim, 7 Dec 2026: "i am concerned there are dozens of errors
-- sitting in the website that we dont know about yet").
--
-- Every error in the browser (a page crash, a fault in the code, a save the server refused, a request the server
-- answered with an error) and every server route error is kept here, so the owner's Needs you can show them. No outside
-- service. Nothing personal is kept: the time, the page's address with no ids, the person's role (never who they are),
-- the error's words scrubbed of anything a person typed, and the browser's family and system.
--
--   1. app_errors: one row per distinct error (kind, page, role, message, browser) in an hour, with a count of how many
--      times it happened and when first and last. Row security on, no rules: written only by app_error_report, read
--      only by app_errors_summary.
--   2. app_error_limits: how many reports each tab (a random id the browser makes, `p_session`) and everyone together
--      sent in the last 10 minutes. Row security on, no rules.
--   3. app_error_report(session, guest, reports): anyone may call it (signed in or not, and the server with its key).
--      It works out the role itself: 'server' for the service key, the coach's own role ('owner', 'coach' or
--      'partner') for an active coach, 'client' for anyone else signed in, and 'guest' or 'visitor' for someone not
--      signed in (the browser says which: a guest's link or not). At most 10 reports in a call and 8,000 characters;
--      at most 30 reports from one tab and 600 from everyone in 10 minutes, and at most 500 new rows in an hour (an
--      error already kept still counts up). It scrubs again what the browser scrubbed (_app_error_scrub,
--      _app_error_page), so nothing sent round the app is kept as it came. The same error within an hour adds to its
--      count. Returns how many reports it kept.
--   4. app_errors_summary(days): the owner alone (with the 6-digit code, is_owner()): for the last `days` days (1 to
--      90), the count of errors, how many on each page, and the newest 10.
--   5. app_errors_purge(): rows over 90 days old and limits over a day old; run every night at 04:05 by pg_cron (its
--      own job, clarity-app-errors, so it never changes 081's run_cleanups).
--
-- Additive and safe to run twice. Needs 054 (is_owner with the code) and 075 (the partner role).
-- Test: supabase/100_app_errors_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.is_owner()') is null or to_regprocedure('public.partner_code_ok()') is null then
    raise exception '100 needs 054 and 075 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the errors
create table if not exists public.app_errors (
  id           bigint generated always as identity primary key,
  kind         text not null check (kind in ('crash', 'error', 'promise', 'save', 'request', 'server')),
  page         text not null check (char_length(page) between 1 and 120 and page like '/%'),
  role         text not null check (role in ('client', 'coach', 'owner', 'partner', 'guest', 'visitor', 'server')),
  message      text not null check (char_length(message) between 1 and 300),
  browser      text not null check (char_length(browser) between 1 and 40),
  count        integer not null default 1 check (count between 1 and 100000000),
  first_at     timestamptz not null default now(),
  last_at      timestamptz not null default now(),
  fingerprint  text not null check (fingerprint ~ '^[0-9a-f]{32}$')
);
comment on table public.app_errors is
  'Errors in the browser and the server routes (100), for the owner''s Needs you: the time, the page with no ids, the role, the scrubbed words and the browser. Never who, never what anyone typed. Kept 90 days.';
create index if not exists app_errors_fingerprint on public.app_errors (fingerprint, last_at desc);
create index if not exists app_errors_last_at on public.app_errors (last_at desc);
create index if not exists app_errors_first_at on public.app_errors (first_at);
alter table public.app_errors enable row level security;
revoke all on public.app_errors from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 2. the limits
create table if not exists public.app_error_limits (
  session       text primary key check (session ~ '^[A-Za-z0-9_*-]{1,64}$'),
  window_start  timestamptz not null default now(),
  n             integer not null default 0 check (n >= 0)
);
comment on table public.app_error_limits is
  'How many error reports each tab (a random id from the browser) and everyone (*) sent in the current 10 minutes (100). Reached only by app_error_report.';
alter table public.app_error_limits enable row level security;
revoke all on public.app_error_limits from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- the scrubbing, again (src/lib/appErrors/scrub.js)
create or replace function public._app_error_scrub(p text, p_max integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(left(btrim(regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(left(coalesce(p, ''), 2000), '[[:cntrl:]]+', ' ', 'g'),
      'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', '[token]', 'g'),
      '(sb_(publishable|secret)_|sk_(live|test)_|pk_(live|test)_|rk_(live|test)_|whsec_)[A-Za-z0-9_-]+', '[key]', 'gi'),
      '[^[:space:]@"''<>()]+@[^[:space:]@"''<>()]+\.[A-Za-z]{2,}', '[email]', 'g'),
      '([/A-Za-z0-9._-])[?#][^[:space:]"'')]+', '\1', 'g'),
      '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', '[id]', 'g'),
      '[0-9]{6,}', '[number]', 'g'),
    '[[:space:]]{2,}', ' ', 'g')), p_max), '');
$$;
revoke all on function public._app_error_scrub(text, integer) from public, anon, authenticated, service_role;

-- A page's address: no query or hash, and every part that isn't a plain word, a date or a short number as :id.
create or replace function public._app_error_page(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(coalesce('/' || (
    select string_agg(
      case when s.seg ~ '^([A-Za-z][A-Za-z-]{0,39}|[0-9]{4}-[0-9]{2}(-[0-9]{2})?|[0-9]{1,3}|:id)$' then lower(s.seg) else ':id' end,
      '/' order by s.ord)
    from unnest(string_to_array(btrim(split_part(split_part(left(coalesce(p, ''), 500), '?', 1), '#', 1), '/'), '/')) with ordinality as s(seg, ord)
    where s.seg <> ''
  ), '/'), 120);
$$;
revoke all on function public._app_error_page(text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 3. recording
create or replace function public.app_error_report(p_session text, p_guest boolean, p_reports jsonb)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_coach_role text;
  v_n integer;
  v_r jsonb;
  v_kind text;
  v_page text;
  v_message text;
  v_browser text;
  v_count integer;
  v_fp text;
  v_kept integer := 0;
  v_id bigint;
  v_new_rows integer;
begin
  if p_session is null or p_session !~ '^[A-Za-z0-9_-]{8,64}$' then
    raise exception 'That isn''t a report to keep.' using errcode = '22023';
  end if;
  if p_reports is null or jsonb_typeof(p_reports) <> 'array' or jsonb_array_length(p_reports) not between 1 and 10
     or octet_length(p_reports::text) > 8000 then
    raise exception 'That isn''t a report to keep.' using errcode = '22023';
  end if;

  -- Who, as a role only.
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role' then
    v_role := 'server';
  elsif (select auth.uid()) is null then
    v_role := case when coalesce(p_guest, false) then 'guest' else 'visitor' end;
  else
    select c.role into v_coach_role from public.coaches c where c.user_id = (select auth.uid()) and c.active limit 1;
    v_role := case when v_coach_role in ('owner', 'coach', 'partner') then v_coach_role else 'client' end;
  end if;

  v_n := jsonb_array_length(p_reports);
  -- One at a time, so two calls at the same moment can't both pass a limit.
  perform pg_advisory_xact_lock(hashtext('clarity app errors'));
  -- This tab, then everyone: a new 10 minutes starts the count again.
  insert into public.app_error_limits as l (session, window_start, n) values (p_session, now(), 0), ('*', now(), 0)
    on conflict (session) do update set window_start = case when l.window_start < now() - interval '10 minutes' then now() else l.window_start end,
                                        n = case when l.window_start < now() - interval '10 minutes' then 0 else l.n end;
  if (select n from public.app_error_limits where session = p_session) + v_n > 30
     or (select n from public.app_error_limits where session = '*') + v_n > 600 then
    return 0;
  end if;
  update public.app_error_limits set n = n + v_n where session in (p_session, '*');

  v_new_rows := (select count(*) from public.app_errors where first_at > now() - interval '1 hour');

  for v_r in select value from jsonb_array_elements(p_reports) loop
    if jsonb_typeof(v_r) <> 'object' then continue; end if;
    v_kind := v_r ->> 'kind';
    if v_kind is null or v_kind not in ('crash', 'error', 'promise', 'save', 'request', 'server') then continue; end if;
    if v_kind = 'server' and v_role <> 'server' then v_kind := 'error'; end if;
    v_page := public._app_error_page(v_r ->> 'page');
    v_message := public._app_error_scrub(v_r ->> 'message', 300);
    if v_message is null then continue; end if;
    v_browser := coalesce(public._app_error_scrub(v_r ->> 'browser', 40), 'Unknown');
    if v_browser !~ '^[A-Za-z0-9 .,()-]{1,40}$' then v_browser := 'Unknown'; end if;
    v_count := least(greatest(coalesce(case when (v_r ->> 'count') ~ '^[0-9]{1,6}$' then (v_r ->> 'count')::integer end, 1), 1), 100);
    v_fp := md5(concat_ws('|', v_kind, v_page, v_role, v_message, v_browser));

    select e.id into v_id from public.app_errors e
     where e.fingerprint = v_fp and e.last_at > now() - interval '1 hour'
     order by e.last_at desc limit 1;
    if v_id is not null then
      update public.app_errors set count = least(count + v_count, 100000000), last_at = now() where id = v_id;
      v_kept := v_kept + 1;
    elsif v_new_rows < 500 then
      insert into public.app_errors (kind, page, role, message, browser, count, fingerprint)
        values (v_kind, v_page, v_role, v_message, v_browser, v_count, v_fp);
      v_new_rows := v_new_rows + 1;
      v_kept := v_kept + 1;
    end if;
  end loop;
  return v_kept;
end;
$$;
comment on function public.app_error_report(text, boolean, jsonb) is
  'Keeps up to 10 scrubbed error reports (100): the role worked out here, never who; 30 a tab and 600 in all each 10 minutes, 500 new rows an hour; the same error within an hour counts up.';
revoke all on function public.app_error_report(text, boolean, jsonb) from public;
grant execute on function public.app_error_report(text, boolean, jsonb) to anon, authenticated, service_role;

-- ---------------------------------------------------------------- 4. the owner's read
create or replace function public.app_errors_summary(p_days integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_since timestamptz;
begin
  if not public.is_owner() then
    raise exception 'Only the owner can see this.' using errcode = '42501';
  end if;
  v_since := now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 90));
  return jsonb_build_object(
    'days', least(greatest(coalesce(p_days, 7), 1), 90),
    'total', coalesce((select sum(e.count) from public.app_errors e where e.last_at >= v_since), 0),
    'newest_at', (select max(e.last_at) from public.app_errors e where e.last_at >= v_since),
    'pages', coalesce((
      select jsonb_agg(jsonb_build_object('page', x.page, 'count', x.n) order by x.n desc, x.page)
      from (select e.page, sum(e.count) as n from public.app_errors e where e.last_at >= v_since group by e.page order by 2 desc, 1 limit 10) x
    ), '[]'::jsonb),
    'newest', coalesce((
      select jsonb_agg(jsonb_build_object('at', x.last_at, 'page', x.page, 'kind', x.kind, 'role', x.role, 'message', x.message,
                                          'browser', x.browser, 'count', x.count) order by x.last_at desc, x.id desc)
      from (select e.* from public.app_errors e where e.last_at >= v_since order by e.last_at desc, e.id desc limit 10) x
    ), '[]'::jsonb)
  );
end;
$$;
comment on function public.app_errors_summary(integer) is
  'The owner''s Needs you row (100): errors in the last days (7 unless asked), how many on each page and the newest 10. The owner alone, with the 6-digit code.';
revoke all on function public.app_errors_summary(integer) from public, anon;
grant execute on function public.app_errors_summary(integer) to authenticated;

-- ---------------------------------------------------------------- 5. 90 days, nightly
create or replace function public.app_errors_purge()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  delete from public.app_errors where last_at < now() - interval '90 days';
  get diagnostics n = row_count;
  delete from public.app_error_limits where window_start < now() - interval '1 day';
  return n;
end;
$$;
comment on function public.app_errors_purge() is
  'Run by pg_cron every day at 04:05 (100, cron job clarity-app-errors): errors last seen over 90 days ago, and limits over a day old.';
revoke all on function public.app_errors_purge() from public, anon, authenticated, service_role;

do $$
declare v_id bigint;
begin
  if to_regnamespace('cron') is null or to_regprocedure('cron.schedule(text,text,text)') is null then
    raise notice '100: pg_cron isn''t on this database, so the clean-up isn''t scheduled here.';
    return;
  end if;
  for v_id in execute 'select jobid from cron.job where jobname = $1' using 'clarity-app-errors' loop
    execute 'select cron.unschedule($1::bigint)' using v_id;
  end loop;
  execute 'select cron.schedule($1, $2, $3)' using 'clarity-app-errors', '5 4 * * *', 'select public.app_errors_purge()';
  raise notice '100: errors over 90 days old are cleared every day at 04:05 (cron job clarity-app-errors).';
end
$$;

select public.record_migration(100, '100_app_errors');

-- =============================================================================
-- 090_existing_accounts_keep_everything_breakit_test.sql
-- Tries to break supabase/migrations/090_existing_accounts_keep_everything.sql. RUN ORDER: after 090 and its test.
-- Dry run only, on a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   a  someone signed in runs the statement for themselves (with any cut-off): refused, nothing kept
--   b  someone signed out runs it: refused
--   c  someone signed in reads, adds or changes a row in portal_existing_accounts directly: refused, nothing kept
--   d  a cut-off still to come, or none at all: refused, nothing kept
--   e  the server's own key may run it (service_role)
--   f  a deleted account takes its row with it
--   g  someone made after the cut-off, whose own plan has ended, stays Free
-- It ends with 090 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b90_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b90_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b90_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  me uuid := gen_random_uuid(); later uuid := gen_random_uuid(); gone uuid := gen_random_uuid();
  msg text; n integer; lvl text;
begin
  begin
    perform pg_temp.b90_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at, created_at) values
      (me, 'me.b090@example.invalid', 'authenticated', 'authenticated', now(), now() - interval '2 days'),
      (gone, 'gone.b090@example.invalid', 'authenticated', 'authenticated', now(), now() - interval '2 days'),
      (later, 'later.b090@example.invalid', 'authenticated', 'authenticated', now(), now() - interval '1 minute');

    -- a: signed in, with a cut-off that would include them
    perform pg_temp.b90_as(me);
    msg := null;
    begin
      perform public.keep_everything_for_accounts_before(now());
      msg := 'ran';
    exception when others then msg := sqlstate;
    end;
    perform pg_temp.b90_admin();
    f := f || pg_temp.b90_eq('a signed in: refused', msg, '42501');
    f := f || pg_temp.b90_eq('a nothing kept', (select count(*)::text from public.portal_existing_accounts where user_id = me), '0');

    -- b: signed out
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    perform set_config('role', 'anon', true);
    msg := null;
    begin
      perform public.keep_everything_for_accounts_before(now());
      msg := 'ran';
    exception when others then msg := sqlstate;
    end;
    perform pg_temp.b90_admin();
    f := f || pg_temp.b90_eq('b signed out: refused', msg, '42501');

    -- c: the table itself, signed in
    perform pg_temp.b90_as(me);
    msg := null;
    begin
      insert into public.portal_existing_accounts (user_id, cut_off) values (me, now());
      msg := 'added';
    exception when others then msg := sqlstate;
    end;
    f := f || pg_temp.b90_eq('c adding themselves: refused', msg, '42501');
    msg := null;
    begin
      perform 1 from public.portal_existing_accounts limit 1;
      msg := 'read';
    exception when others then msg := sqlstate;
    end;
    f := f || pg_temp.b90_eq('c reading the list: refused', msg, '42501');
    msg := null;
    begin
      update public.portal_existing_accounts set cut_off = now() where true;
      msg := 'changed';
    exception when others then msg := sqlstate;
    end;
    f := f || pg_temp.b90_eq('c changing a row: refused', msg, '42501');
    lvl := public.my_portal_level() ->> 'source';
    perform pg_temp.b90_admin();
    f := f || pg_temp.b90_eq('c still Free', lvl, 'free');
    f := f || pg_temp.b90_eq('c nothing kept', (select count(*)::text from public.portal_existing_accounts where user_id = me), '0');

    -- d: a cut-off still to come, and none
    msg := null;
    begin
      perform public.keep_everything_for_accounts_before(now() + interval '1 hour');
      msg := 'ran';
    exception when others then msg := sqlstate;
    end;
    f := f || pg_temp.b90_eq('d a cut-off still to come: refused', msg, '22023');
    msg := null;
    begin
      perform public.keep_everything_for_accounts_before(null);
      msg := 'ran';
    exception when others then msg := sqlstate;
    end;
    f := f || pg_temp.b90_eq('d no cut-off: refused', msg, '22023');
    f := f || pg_temp.b90_eq('d nothing kept', (select count(*)::text from public.portal_existing_accounts where user_id in (me, gone, later)), '0');

    -- e: the server's key, with the cut-off between "me" and "later"
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    perform set_config('role', 'service_role', true);
    n := public.keep_everything_for_accounts_before(now() - interval '1 hour');
    perform pg_temp.b90_admin();
    f := f || pg_temp.b90_eq('e the server ran it', (n >= 2)::text, 'true');
    f := f || pg_temp.b90_eq('e me and gone kept, later not', (select string_agg(u.email, ',' order by u.email) from public.portal_existing_accounts e join auth.users u on u.id = e.user_id where e.user_id in (me, gone, later)),
      'gone.b090@example.invalid,me.b090@example.invalid');

    -- f: a deleted account
    delete from auth.users where id = gone;
    f := f || pg_temp.b90_eq('f the row goes with the account', (select count(*)::text from public.portal_existing_accounts where user_id = gone), '0');

    -- g: made after the cut-off, their own plan ended: Free
    insert into public.portal_subscriptions (user_id, level, status, source, current_period_end, billing_interval, cancelled_at)
      values (later, 'executive', 'cancelled', 'self', now() - interval '1 day', 'month', now() - interval '1 day');
    perform pg_temp.b90_as(later);
    lvl := (public.my_portal_level() ->> 'level') || ':' || (public.my_portal_level() ->> 'source');
    perform pg_temp.b90_admin();
    f := f || pg_temp.b90_eq('g made after the cut-off, plan ended', lvl, 'free:free');

    raise exception 'undo' using errcode = 'P0090';
  exception when sqlstate 'P0090' then
    perform pg_temp.b90_admin();
  end;
  f := f || pg_temp.b90_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.b090@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'090 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '090 BREAK-IT CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 079_prepare_conversation_guest_breakit_test.sql
-- Tries to break supabase/migrations/079_prepare_conversation_guest.sql. RUN ORDER: after 079 and its own test. Dry run
-- only, on a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   a  the guest tool list can't be changed by anyone signed in or out
--   b  a Prepare for a difficult conversation link can't write another tool's row (its tool_type is the database's) nor
--      the plan's tables
--   c  run twice, it stays one tool, switched on
-- It ends with 079 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.d79_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.d79_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.d79_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.d79_try(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.d79_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); owner_c uuid;
  em constant text := 'jo.d079@example.invalid';
  l jsonb; v text; d uuid := gen_random_uuid();
begin
  begin
    perform pg_temp.d79_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (owner_u, 'owner.d079@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Olive') returning id into owner_c;

    -- a
    perform pg_temp.d79_as(owner_u);
    f := f || pg_temp.d79_eq('a a coach can''t switch tools', pg_temp.d79_try('update public.guest_tools set active = false where tool = ''prepare-conversation'' returning tool'), 'error 42501');
    perform pg_temp.d79_anon();
    f := f || pg_temp.d79_eq('a nor anyone signed out', pg_temp.d79_try('update public.guest_tools set active = false returning tool'), 'error 42501');

    -- b
    perform pg_temp.d79_as(owner_u);
    l := public.guest_link_make('prepare-conversation', em, 'Jo');
    perform pg_temp.d79_anon();
    v := public.guest_open(substr(l ->> 'link_path', 8), em, l ->> 'code') ->> 'visit';
    perform public.guest_save(v, 'decisions', jsonb_build_object('id', d, 'title', 'x', 'tool_type', 'grow', 'status', 'draft', 'draft', true, 'form_data', '{}'::jsonb));
    perform pg_temp.d79_admin();
    f := f || pg_temp.d79_eq('b the row is this tool''s, whatever was sent', (select tool_type from public.decisions where id = d), 'difficult-conversation');
    perform pg_temp.d79_anon();
    f := f || pg_temp.d79_eq('b ... and it can''t start a plan', pg_temp.d79_try(format('select public.guest_save(%L, %L, %L::jsonb)::text', v, 'performance_plans', jsonb_build_object('id', gen_random_uuid(), 'mission', 'x'))), 'error 42501');

    -- c
    perform pg_temp.d79_admin();
    f := f || pg_temp.d79_eq('c one tool, switched on, with its name', (select concat_ws(':', count(*), bool_and(active), min(label)) from public.guest_tools where tool = 'prepare-conversation'), '1:t:Prepare for a difficult conversation');

    raise exception 'undo' using errcode = 'P0079';
  exception when sqlstate 'P0079' then
    perform pg_temp.d79_admin();
  end;
  f := f || pg_temp.d79_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.d079@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'079 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '079 BREAK-IT CHECKS PASSED';
end
$t$;

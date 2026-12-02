-- =============================================================================
-- 079_prepare_conversation_guest_test.sql
-- Checks supabase/migrations/079_prepare_conversation_guest.sql. RUN ORDER: after 079 (twice is fine), then
-- 079_prepare_conversation_guest_breakit_test.sql. Dry run only, on a local stand-in or the test project. Everything it
-- makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  a coach sends Prepare for a difficult conversation to their client, under its name
--   b  the guest's answers save as a Prepare for a difficult conversation row, and the coach's list says finished
--   c  they move into the account with the same email, as that tool's row
--   d  079 is recorded
-- It ends with 079 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.c79_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.c79_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.c79_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.c79_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); acct_u uuid := gen_random_uuid(); owner_c uuid; p uuid := gen_random_uuid();
  em constant text := 'sam.c079@example.invalid';
  l jsonb; v text; d uuid := gen_random_uuid();
begin
  begin
    perform pg_temp.c79_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (owner_u, 'owner.c079@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Olive') returning id into owner_c;
    insert into public.client_profiles (id, coach_id, name, email) values (p, owner_c, 'Sam C079', em);

    -- a
    perform pg_temp.c79_as(owner_u);
    l := public.guest_link_make('prepare-conversation', em, 'Sam', p, null);
    f := f || pg_temp.c79_eq('a the link is made, under the tool''s name', l ->> 'tool_label', 'Prepare for a difficult conversation');

    -- b
    perform pg_temp.c79_anon();
    v := public.guest_open(substr(l ->> 'link_path', 8), em, l ->> 'code') ->> 'visit';
    perform public.guest_save(v, 'decisions', jsonb_build_object('id', d, 'title', 'Hello, Jo', 'status', 'completed', 'draft', false,
      'form_data', jsonb_build_object('theirs', 'They want more budget', 'when_on', '2026-12-03', 'when_where', 'Thursday at 10', 'shared_with_coach', true)));
    perform public.guest_finish(v);
    perform pg_temp.c79_admin();
    f := f || pg_temp.c79_eq('b saved as a Prepare for a difficult conversation row', (select concat_ws(':', tool_type, status, form_data ->> 'when_where') from public.decisions where id = d), 'difficult-conversation:completed:Thursday at 10');
    perform pg_temp.c79_as(owner_u);
    f := f || pg_temp.c79_eq('b the coach''s list says finished', (select (r ->> 'finished_at' is not null)::text from jsonb_array_elements(public.coach_guest_links(p, null)) r limit 1), 'true');

    -- c
    perform pg_temp.c79_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (acct_u, em, 'authenticated', 'authenticated', now());
    perform pg_temp.c79_as(acct_u);
    perform public.guest_claim();
    perform pg_temp.c79_admin();
    f := f || pg_temp.c79_eq('c it moved into the account as that tool''s row', (select concat_ws(':', user_id = acct_u, guest_id is null, tool_type) from public.decisions where id = d), 't:t:difficult-conversation');

    raise exception 'undo' using errcode = 'P0079';
  exception when sqlstate 'P0079' then
    perform pg_temp.c79_admin();
  end;
  f := f || pg_temp.c79_eq('d 079 is recorded', (select count(*)::text from public.migration_log where number = 79), '1');
  f := f || pg_temp.c79_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.c079@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'079 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '079 CHECKS PASSED';
end
$t$;

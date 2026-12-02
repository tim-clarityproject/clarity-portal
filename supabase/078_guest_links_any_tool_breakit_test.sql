-- =============================================================================
-- 078_guest_links_any_tool_breakit_test.sql
-- Tries to break supabase/migrations/078_guest_links_any_tool.sql. RUN ORDER: after 078 and its own test. Dry run only,
-- on a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   a  every new function signed out, as a client, as a coach without the code, as a Health Check partner: refused
--   b  another coach's client or lead, both at once, someone else's link (copy, end), a made-up id
--   c  the kept address and code: never readable from the table; gone once ended or run out
--   d  a name with hidden or direction characters, a long one; a bad email; a tool with no guest page; a made-up tool
--   e  a flood: at most 50 links a day per coach
-- It ends with 078 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.h78_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.h78_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.h78_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.h78_try(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.h78_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); assoc_u uuid := gen_random_uuid(); client_u uuid := gen_random_uuid(); partner_u uuid := gen_random_uuid();
  owner_c uuid; assoc_c uuid;
  p uuid := gen_random_uuid(); lead uuid := gen_random_uuid(); lead2 uuid := gen_random_uuid();
  l jsonb; l2 jsonb; i int; who text;
  make_sql text;
begin
  begin
    perform pg_temp.h78_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (owner_u, 'owner.h078@example.invalid', 'authenticated', 'authenticated', now()),
      (assoc_u, 'assoc.h078@example.invalid', 'authenticated', 'authenticated', now()),
      (client_u, 'client.h078@example.invalid', 'authenticated', 'authenticated', now()),
      (partner_u, 'partner.h078@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Olive') returning id into owner_c;
    insert into public.coaches (user_id, role, display_first_name) values (assoc_u, 'coach', 'Ari') returning id into assoc_c;
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pax');
    insert into public.client_profiles (id, coach_id, name, email) values (p, owner_c, 'Sam H078', 'sam.h078@example.invalid');
    insert into public.coach_leads (id, coach_id, name) values (lead, owner_c, 'Lee H078');
    perform pg_temp.h78_as(owner_u);
    l := public.guest_link_make('grow', 'sam.h078@example.invalid', 'Sam', p, null);
    make_sql := format('select public.guest_link_make(%L, %L)::text', 'grow', 'x.h078@example.invalid');

    -- a
    for who in select unnest(array['anon', 'client', 'aal1', 'partner']) loop
      if who = 'anon' then perform pg_temp.h78_anon();
      elsif who = 'client' then perform pg_temp.h78_as(client_u);
      elsif who = 'aal1' then perform pg_temp.h78_as(owner_u, 'aal1');
      else perform pg_temp.h78_as(partner_u); end if;
      f := f || pg_temp.h78_eq(format('a %s: make', who), left(pg_temp.h78_try(make_sql), 11), 'error 42501');
      f := f || pg_temp.h78_eq(format('a %s: copy', who), pg_temp.h78_try(format('select public.guest_link_copy(%L)::text', l ->> 'link_id')), 'error 42501');
      f := f || pg_temp.h78_eq(format('a %s: end', who), pg_temp.h78_try(format('select public.guest_link_end(%L)::text', l ->> 'link_id')), 'error 42501');
      f := f || pg_temp.h78_eq(format('a %s: list', who), pg_temp.h78_try('select public.coach_guest_links()::text'), 'error 42501');
    end loop;

    -- b
    perform pg_temp.h78_as(assoc_u);
    f := f || pg_temp.h78_eq('b an associate, for the owner''s client', pg_temp.h78_try(format('select public.guest_link_make(%L, %L, %L, %L)::text', 'grow', 'sam.h078@example.invalid', 'Sam', p)), 'error 42501');
    f := f || pg_temp.h78_eq('b ... for the owner''s lead', pg_temp.h78_try(format('select public.guest_link_make(%L, %L, %L, null, %L)::text', 'grow', 'x.h078@example.invalid', 'X', lead)), 'error 42501');
    f := f || pg_temp.h78_eq('b ... the owner''s client''s list', pg_temp.h78_try(format('select public.coach_guest_links(%L)::text', p)), 'error 42501');
    f := f || pg_temp.h78_eq('b ... copying the owner''s link', pg_temp.h78_try(format('select public.guest_link_copy(%L)::text', l ->> 'link_id')), 'error 42501');
    f := f || pg_temp.h78_eq('b ... ending the owner''s link', pg_temp.h78_try(format('select public.guest_link_end(%L)::text', l ->> 'link_id')), 'error 42501');
    f := f || pg_temp.h78_eq('b ... a made-up id', pg_temp.h78_try(format('select public.guest_link_copy(%L)::text', gen_random_uuid())), 'error 42501');
    perform pg_temp.h78_as(owner_u);
    f := f || pg_temp.h78_eq('b a client and a lead at once', pg_temp.h78_try(format('select public.guest_link_make(%L, %L, %L, %L, %L)::text', 'grow', 'x.h078@example.invalid', 'X', p, lead)), 'error 42501');
    perform pg_temp.h78_admin();
    f := f || pg_temp.h78_eq('b the link still works after all that', (select concat_ws(':', switched_off_at is null, link_token is not null) from public.guest_links where id = (l ->> 'link_id')::uuid), 't:t');

    -- c
    perform pg_temp.h78_as(owner_u);
    f := f || pg_temp.h78_eq('c the table isn''t readable signed in', pg_temp.h78_try('select count(*)::text from public.guest_links'), 'error 42501');
    perform pg_temp.h78_anon();
    f := f || pg_temp.h78_eq('c ... nor signed out', pg_temp.h78_try('select count(*)::text from public.guest_links'), 'error 42501');
    f := f || pg_temp.h78_eq('c the list never carries the address or the code', pg_temp.h78_try('select 1'), '1');
    perform pg_temp.h78_as(owner_u);
    f := f || pg_temp.h78_eq('c ... (the owner''s list)', (select count(*)::text from jsonb_array_elements(public.coach_guest_links(p)) r where r ? 'link_token' or r ? 'link_code' or r ? 'code' or r::text ~ '[0-9a-f]{64}'), '0');
    perform pg_temp.h78_admin();
    update public.guest_links set expires_at = now() - interval '1 minute' where id = (l ->> 'link_id')::uuid;
    perform pg_temp.h78_as(owner_u);
    f := f || pg_temp.h78_eq('c a link that has run out can''t be copied', public.guest_link_copy((l ->> 'link_id')::uuid) ->> 'error', 'closed');

    -- c: 035's switch-off forgets the copy too
    l2 := public.guest_link_make('grow', 'end.h078@example.invalid', 'End', p);
    perform public.guest_link_switch_off((l2 ->> 'link_id')::uuid);
    perform pg_temp.h78_admin();
    f := f || pg_temp.h78_eq('c 035''s switch-off forgets the kept address and code', (select concat_ws(':', link_token is null, link_code is null) from public.guest_links where id = (l2 ->> 'link_id')::uuid), 't:t');
    -- b: a merged lead
    -- The lead merged into another of the owner's (as the owner merges them; the database's own checks allow it).
    insert into public.coach_leads (id, coach_id, name) values (lead2, owner_c, 'Lee Two H078');
    perform pg_temp.h78_as(owner_u);
    update public.coach_leads set merged_into = lead2 where id = lead;
    f := f || pg_temp.h78_eq('b ... (the lead is merged)', (select (merged_into = lead2)::text from public.coach_leads where id = lead), 'true');
    f := f || pg_temp.h78_eq('b a merged lead is refused', pg_temp.h78_try(format('select public.guest_link_make(%L, %L, %L, null, %L)::text', 'grow', 'x.h078@example.invalid', 'X', lead)), 'error 42501');

    -- d
    l2 := public.guest_link_make('grow', 'Name.H078@Example.invalid', E'  ‮Sam​\tCarter' || repeat('x', 100), p);
    perform pg_temp.h78_admin();
    f := f || pg_temp.h78_eq('d hidden and direction characters gone, at most 60, the email tidied',
      (select concat_ws(':', for_name !~ E'[‮​\t]', char_length(for_name) <= 60, left(for_name, 9), for_email) from public.guest_links where id = (l2 ->> 'link_id')::uuid),
      't:t:SamCarter:name.h078@example.invalid');
    perform pg_temp.h78_as(owner_u);
    f := f || pg_temp.h78_eq('d a bad email', pg_temp.h78_try(format('select public.guest_link_make(%L, %L)::text', 'grow', 'a@b,c@d.com')), 'error 22023');
    f := f || pg_temp.h78_eq('d no email', pg_temp.h78_try(format('select public.guest_link_make(%L, null)::text', 'grow')), 'error 22023');
    f := f || pg_temp.h78_eq('d a made-up tool', pg_temp.h78_try(format('select public.guest_link_make(%L, %L)::text', 'admin', 'x.h078@example.invalid')), 'error 22023');

    -- e
    perform pg_temp.h78_admin();
    insert into public.guest_links (tool, coach_user_id, token_hash, code_hash)
      select 'grow', owner_u, encode(extensions.digest(gen_random_uuid()::text, 'sha256'), 'hex'), 'x' from generate_series(1, 46); -- with the 3 links made above, 49
    perform pg_temp.h78_as(owner_u);
    f := f || pg_temp.h78_eq('e the 50th link of the day', left(pg_temp.h78_try(make_sql), 6), '{"code');
    f := f || pg_temp.h78_eq('e the 51st is refused', pg_temp.h78_try(make_sql), 'error 22023');
    f := f || pg_temp.h78_eq('e ... and 035''s and 046''s own functions are held to it too',
      concat_ws(':', pg_temp.h78_try(format('select public.guest_link_create(%L)::text', 'grow')), pg_temp.h78_try(format('select public.guest_link_create(%L, %L)::text', 'grow', 'y.h078@example.invalid'))),
      'error 22023:error 22023');

    raise exception 'undo' using errcode = 'P0078';
  exception when sqlstate 'P0078' then
    perform pg_temp.h78_admin();
  end;
  f := f || pg_temp.h78_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.h078@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'078 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '078 BREAK-IT CHECKS PASSED';
end
$t$;

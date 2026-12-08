-- =============================================================================
-- 116_send_a_tool_to_people_test.sql
-- Checks supabase/migrations/116_send_a_tool_to_people.sql. RUN ORDER: after 116 (twice is fine). Dry run only, on a
-- local stand-in (node tests/scale/db.mjs --from <snapshot> 116 then this file). Everything it makes is undone.
--
-- WHAT IT CHECKS
--   a  a tool to a client: the email from their record, never the one given; the person and first name on the link
--   b  a lead with no email takes the one given and keeps it; one with an email keeps theirs
--   c  a contact's link, listed on the contact's page (coach_guest_links' p_person)
--   d  someone new joins Leads ("tool", the first stage that isn't Won); again with the same email, the same lead; an
--      email that is a client's sends to the client
--   e  an associate can't make a lead, nor send to the owner's client; a client with no email is refused
--   f  Copy gives the first name; Email it is recorded (guest_link_emailed) only for the coach's own open link
--   g  existing guests move to people: matched by email to a client, lead or contact, else one lead per email; a link
--      with no email stays; a second run moves nothing; the links' tokens and codes are kept
--   h  a link has at most one person; 116 is recorded
-- It ends with 116 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.t116_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.t116_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.t116_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); assoc_u uuid := gen_random_uuid();
  owner_c uuid; assoc_c uuid; stage1 uuid := gen_random_uuid(); won_stage uuid := gen_random_uuid();
  p uuid := gen_random_uuid(); p_none uuid := gen_random_uuid(); lead uuid := gen_random_uuid(); lead2 uuid := gen_random_uuid(); net uuid := gen_random_uuid();
  j jsonb; j2 jsonb; v text; old1 jsonb; old2 jsonb; old3 jsonb; old4 jsonb; n integer;
begin
  begin
    perform pg_temp.t116_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (owner_u, 'owner.t116@example.invalid', 'authenticated', 'authenticated', now()),
      (assoc_u, 'assoc.t116@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Olive') returning id into owner_c;
    insert into public.coaches (user_id, role, display_first_name) values (assoc_u, 'coach', 'Ari') returning id into assoc_c;
    insert into public.coach_lead_stages (id, coach_id, name, position, is_won) values (won_stage, owner_c, 'Won T116', 0, true), (stage1, owner_c, 'New T116', 1, false);
    insert into public.client_profiles (id, coach_id, name, email) values (p, owner_c, 'Sam Carter T116', 'sam.t116@example.invalid'), (p_none, owner_c, 'Nell T116', null);
    insert into public.coach_leads (id, coach_id, name, email) values (lead, owner_c, 'Lee Ross T116', null), (lead2, owner_c, 'Lia T116', 'lia.t116@example.invalid');
    insert into public.network_people (id, coach_id, name, email) values (net, owner_c, 'Nadia Karim T116', 'nadia.t116@example.invalid');

    -- a
    perform pg_temp.t116_as(owner_u);
    j := public.guest_link_send('grow', p, null, null, null, 'typed.t116@example.invalid');
    perform pg_temp.t116_admin();
    f := f || pg_temp.t116_eq('a a client''s link: their record''s email, their first name, the person',
      (select concat_ws(':', for_email, for_name, profile_id = p, lead_id is null, network_person_id is null) from public.guest_links where id = (j ->> 'link_id')::uuid),
      'sam.t116@example.invalid:Sam:t:t:t');

    -- b
    perform pg_temp.t116_as(owner_u);
    j := public.guest_link_send('give-feedback', null, lead, null, null, 'lee.t116@example.invalid');
    j2 := public.guest_link_send('grow', null, lead2, null, null, 'other.t116@example.invalid');
    perform pg_temp.t116_admin();
    f := f || pg_temp.t116_eq('b a lead with no email takes the one given, kept on their record',
      (select concat_ws(':', l.for_email, (select email from public.coach_leads where id = lead)) from public.guest_links l where l.id = (j ->> 'link_id')::uuid), 'lee.t116@example.invalid:lee.t116@example.invalid');
    f := f || pg_temp.t116_eq('b a lead with an email keeps theirs', (select for_email from public.guest_links where id = (j2 ->> 'link_id')::uuid), 'lia.t116@example.invalid');

    -- c
    perform pg_temp.t116_as(owner_u);
    j := public.guest_link_send('prepare-conversation', null, null, net);
    v := (select count(*)::text from jsonb_array_elements(public.coach_guest_links(null, null, 100, net)));
    perform pg_temp.t116_admin();
    f := f || pg_temp.t116_eq('c a contact''s link, and the contact''s list', concat_ws(':', (select network_person_id = net from public.guest_links where id = (j ->> 'link_id')::uuid), v), 't:1');

    -- d
    perform pg_temp.t116_as(owner_u);
    j := public.guest_link_send('grow', null, null, null, 'Gwen Hall', 'Gwen.T116@example.invalid');
    j2 := public.guest_link_send('give-feedback', null, null, null, 'Gwen', 'gwen.t116@example.invalid');
    perform pg_temp.t116_admin();
    f := f || pg_temp.t116_eq('d someone new is a lead: Sent a tool, the first stage that isn''t Won, their name and email',
      (select concat_ws(':', j ->> 'made_lead', l.source, l.stage_id = stage1, l.name, l.email) from public.coach_leads l where l.id = (j ->> 'lead_id')::uuid),
      'true:tool:t:Gwen Hall:gwen.t116@example.invalid');
    f := f || pg_temp.t116_eq('d the same email again is the same lead', concat_ws(':', j2 ->> 'made_lead', j2 ->> 'lead_id' = j ->> 'lead_id'), 'false:t');
    perform pg_temp.t116_as(owner_u);
    j := public.guest_link_send('grow', null, null, null, 'Samuel', 'SAM.t116@example.invalid');
    perform pg_temp.t116_admin();
    f := f || pg_temp.t116_eq('d a client''s email sends to the client', concat_ws(':', j ->> 'profile_id' = p::text, j ->> 'made_lead'), 't:false');

    -- e
    perform pg_temp.t116_as(assoc_u);
    v := null;
    begin perform public.guest_link_send('grow', null, null, null, 'Pat', 'pat.t116@example.invalid'); v := 'made'; exception when others then v := sqlstate; end;
    f := f || pg_temp.t116_eq('e an associate makes no lead', v, '22023');
    v := null;
    begin perform public.guest_link_send('grow', p, null, null); v := 'made'; exception when others then v := sqlstate; end;
    f := f || pg_temp.t116_eq('e an associate can''t send to the owner''s client', v, '42501');
    perform pg_temp.t116_as(owner_u);
    v := null;
    begin perform public.guest_link_send('grow', p_none, null, null, null, 'given.t116@example.invalid'); v := 'made'; exception when others then v := sqlstate; end;
    f := f || pg_temp.t116_eq('e a client with no email is refused', v, '22023');

    -- f
    perform pg_temp.t116_as(owner_u);
    j := public.guest_link_send('grow', p, null, null);
    j2 := public.guest_link_copy((j ->> 'link_id')::uuid);
    f := f || pg_temp.t116_eq('f Copy gives the first name, not yet emailed', concat_ws(':', j2 ->> 'for_name', coalesce(j2 ->> 'emailed_at', 'none'), j2 ->> 'code' = j ->> 'code'), 'Sam:none:t');
    f := f || pg_temp.t116_eq('f Email it is recorded', public.guest_link_emailed((j ->> 'link_id')::uuid)::text, 'true');
    f := f || pg_temp.t116_eq('f the list says when it was emailed',
      (select (x ->> 'emailed_at' is not null)::text from jsonb_array_elements(public.coach_guest_links(p)) x where x ->> 'link_id' = j ->> 'link_id'), 'true');
    perform pg_temp.t116_as(assoc_u);
    f := f || pg_temp.t116_eq('f another coach''s link isn''t theirs to mark', public.guest_link_emailed((j ->> 'link_id')::uuid)::text, 'false');

    -- g: links made the old way (an email, no person), then the move run again
    perform pg_temp.t116_as(owner_u);
    old1 := public.guest_link_create('grow', 'nadia.t116@example.invalid');  -- a contact's email
    old2 := public.guest_link_create('grow', 'new.t116@example.invalid');     -- nobody yet
    old3 := public.guest_link_create('give-feedback', 'NEW.t116@example.invalid');
    old4 := public.guest_link_create('grow');                                 -- no email at all
    perform pg_temp.t116_admin();
    update public.guest_links set for_name = 'Robin' where id = (old2 ->> 'link_id')::uuid;
    n := public._guest_links_to_people();
    f := f || pg_temp.t116_eq('g the move: the contact''s, then one lead for the two of one email, the one with no email left',
      concat_ws(':', n,
        (select network_person_id = net from public.guest_links where id = (old1 ->> 'link_id')::uuid),
        (select lead_id is not null and lead_id = (select lead_id from public.guest_links where id = (old3 ->> 'link_id')::uuid) from public.guest_links where id = (old2 ->> 'link_id')::uuid),
        (select num_nonnulls(profile_id, lead_id, network_person_id) from public.guest_links where id = (old4 ->> 'link_id')::uuid)),
      '3:t:t:0');
    f := f || pg_temp.t116_eq('g the new lead: Sent a tool, named by the first name given',
      (select concat_ws(':', l.source, l.name, l.email, l.coach_id = owner_c) from public.coach_leads l where l.id = (select lead_id from public.guest_links where id = (old2 ->> 'link_id')::uuid)),
      'tool:Robin:new.t116@example.invalid:t');
    f := f || pg_temp.t116_eq('g the links still open, with their own token and code',
      (select concat_ws(':', link_token = substr(old2 ->> 'link_path', 8), link_code = old2 ->> 'code', switched_off_at is null) from public.guest_links where id = (old2 ->> 'link_id')::uuid), 't:t:t');
    f := f || pg_temp.t116_eq('g a second run moves nothing', public._guest_links_to_people()::text, '0');

    -- h
    v := null;
    begin update public.guest_links set lead_id = lead where id = (old1 ->> 'link_id')::uuid; v := 'kept'; exception when others then v := sqlstate; end;
    f := f || pg_temp.t116_eq('h a link has at most one person', v, '23514');

    raise exception 'undo' using errcode = 'P0116';
  exception when sqlstate 'P0116' then
    perform pg_temp.t116_admin();
  end;
  f := f || pg_temp.t116_eq('h 116 is recorded', (select count(*)::text from public.migration_log where number = 116), '1');
  f := f || pg_temp.t116_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.t116@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'116 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '116 CHECKS PASSED';
end
$t$;

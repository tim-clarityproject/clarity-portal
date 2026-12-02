-- =============================================================================
-- 078_guest_links_any_tool_test.sql
-- Checks supabase/migrations/078_guest_links_any_tool.sql. RUN ORDER: after 078 (twice is fine), then
-- 078_guest_links_any_tool_breakit_test.sql. Dry run only, on a local stand-in or the test project. Everything it makes
-- is undone at the end.
--
-- WHAT IT CHECKS
--   a  a coach sends a tool to their own client: one link, for one email, 90 days, the person on it, copied again
--   b  the lists: the client's page, Guests; an associate sees only their own, the owner everyone's
--   c  ending a link: the guest can't open it, it can't be copied, its copy is forgotten
--   d  a lead's link; the tool list (the Individual Performance Plan, Prepare for a difficult conversation off)
--   e  the guest's Give difficult feedback and Individual Performance Plan save in the account's shapes, and move into
--      the account with the same email (guest_claim)
--   f  078 is recorded
-- It ends with 078 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.g78_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.g78_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.g78_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.g78_try(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.g78_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.g78_tok(j jsonb) returns text language sql as $f$ select substr(j ->> 'link_path', 8) $f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); assoc_u uuid := gen_random_uuid(); acct_u uuid := gen_random_uuid();
  owner_c uuid; assoc_c uuid;
  p uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); lead uuid := gen_random_uuid();
  em constant text := 'sam.g078@example.invalid';
  has79 boolean := exists (select 1 from public.migration_log where number = 79); -- read before anyone signs in
  l1 jsonb; l2 jsonb; l3 jsonb; l4 jsonb; j jsonb; v text; the_plan uuid := gen_random_uuid(); obj uuid := gen_random_uuid(); strat uuid := gen_random_uuid();
begin
  begin
    perform pg_temp.g78_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (owner_u, 'owner.g078@example.invalid', 'authenticated', 'authenticated', now()),
      (assoc_u, 'assoc.g078@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Olive') returning id into owner_c;
    insert into public.coaches (user_id, role, display_first_name) values (assoc_u, 'coach', 'Ari') returning id into assoc_c;
    insert into public.client_profiles (id, coach_id, name, email) values (p, owner_c, 'Sam G078', em), (p2, assoc_c, 'Dee G078', 'dee.g078@example.invalid');
    insert into public.coach_leads (id, coach_id, name, email) values (lead, owner_c, 'Lee G078', 'lee.g078@example.invalid');

    -- a
    perform pg_temp.g78_as(owner_u);
    l1 := public.guest_link_make('give-feedback', em, '  Sam  ', p, null);
    f := f || pg_temp.g78_eq('a a long random address and a six-character code', concat_ws(':', pg_temp.g78_tok(l1) ~ '^[0-9a-f]{64}$', char_length(l1 ->> 'code'), l1 ->> 'tool_label'), 't:6:Give difficult feedback');
    perform pg_temp.g78_admin();
    f := f || pg_temp.g78_eq('a the link: its person, its email, 90 days, its copy',
      (select concat_ws(':', profile_id = p, lead_id is null, for_name, for_email, expires_at between now() + interval '89 days' and now() + interval '91 days', link_token = pg_temp.g78_tok(l1), link_code = l1 ->> 'code')
         from public.guest_links where id = (l1 ->> 'link_id')::uuid),
      't:t:Sam:sam.g078@example.invalid:t:t:t');
    perform pg_temp.g78_as(owner_u);
    j := public.guest_link_copy((l1 ->> 'link_id')::uuid);
    f := f || pg_temp.g78_eq('a Copy link gives the same address and code again', concat_ws(':', j ->> 'ok', j ->> 'link_path' = l1 ->> 'link_path', j ->> 'code' = l1 ->> 'code', j ->> 'for_email'), 'true:t:t:sam.g078@example.invalid');

    -- b
    perform pg_temp.g78_as(assoc_u);
    l2 := public.guest_link_make('grow', 'dee.g078@example.invalid', 'Dee', p2, null);
    f := f || pg_temp.g78_eq('b an associate lists only their own', (select string_agg(r ->> 'for_name', ',') from jsonb_array_elements(public.coach_guest_links()) r where r ->> 'for_email' like '%.g078@example.invalid'), 'Dee');
    perform pg_temp.g78_as(owner_u);
    j := public.coach_guest_links(p, null);
    f := f || pg_temp.g78_eq('b the client''s page lists their link, open and copyable', concat_ws(':', jsonb_array_length(j), j -> 0 ->> 'tool', j -> 0 ->> 'open', j -> 0 ->> 'can_copy', j -> 0 ->> 'mine'), '1:give-feedback:true:true:true');
    j := public.coach_guest_links();
    f := f || pg_temp.g78_eq('b the owner sees everyone''s, the associate''s not copyable for them',
      (select string_agg(concat(r ->> 'for_name', '=', r ->> 'can_copy'), ',' order by r ->> 'for_name') from jsonb_array_elements(j) r where r ->> 'for_email' like '%.g078@example.invalid'), 'Dee=false,Sam=true');
    f := f || pg_temp.g78_eq('b the owner can''t copy an associate''s link', pg_temp.g78_try(format('select public.guest_link_copy(%L)::text', l2 ->> 'link_id')), 'error 42501');

    -- c
    perform pg_temp.g78_as(owner_u);
    perform public.guest_link_end((l1 ->> 'link_id')::uuid);
    f := f || pg_temp.g78_eq('c an ended link can''t be copied', public.guest_link_copy((l1 ->> 'link_id')::uuid) ->> 'error', 'closed');
    f := f || pg_temp.g78_eq('c ... and is listed as ended', (select concat_ws(':', r ->> 'open', r ->> 'can_copy', (r ->> 'ended_at' is not null)::text) from jsonb_array_elements(public.coach_guest_links(p, null)) r), 'false:false:true');
    perform pg_temp.g78_anon();
    f := f || pg_temp.g78_eq('c the guest can''t open it', public.guest_open(pg_temp.g78_tok(l1), em, l1 ->> 'code') ->> 'error', 'closed');
    perform pg_temp.g78_admin();
    f := f || pg_temp.g78_eq('c its copy is forgotten', (select concat_ws(':', link_token is null, link_code is null) from public.guest_links where id = (l1 ->> 'link_id')::uuid), 't:t');

    -- d
    perform pg_temp.g78_as(owner_u);
    l3 := public.guest_link_make('performance-plan', 'lee.g078@example.invalid', 'Lee', null, lead);
    f := f || pg_temp.g78_eq('d a lead''s link', concat_ws(':', l3 ->> 'tool_label', (select (r ->> 'lead_id')::uuid = lead from jsonb_array_elements(public.coach_guest_links(null, lead)) r limit 1)), 'Individual Performance Plan:t');
    -- A lead's link follows them once they're won.
    perform pg_temp.g78_admin();
    update public.coach_leads set won_profile_id = p where id = lead;
    perform pg_temp.g78_as(owner_u);
    f := f || pg_temp.g78_eq('d a won lead''s link shows on their client page', (select count(*)::text from jsonb_array_elements(public.coach_guest_links(p, null)) r where (r ->> 'lead_id')::uuid = lead), '1');
    -- Off until its guest page is built; 079 (the Friday pack, part 4) switches it on.
    f := f || pg_temp.g78_eq('d Prepare for a difficult conversation is off until 079',
      (select case when r like 'error%' then r else 'made' end from (select pg_temp.g78_try(format('select public.guest_link_make(%L, %L)::text', 'prepare-conversation', em)) r) x),
      case when has79 then 'made' else 'error 22023' end);

    -- e: the guest's answers, in the account's shapes, then claimed
    l4 := public.guest_link_make('give-feedback', em, 'Sam', p, null);
    perform pg_temp.g78_anon();
    v := public.guest_open(pg_temp.g78_tok(l4), em, l4 ->> 'code') ->> 'visit';
    perform public.guest_save(v, 'decisions', jsonb_build_object('id', gen_random_uuid(), 'title', 'Late reports', 'status', 'completed', 'draft', false,
      'form_data', jsonb_build_object('success', 'Heard', 'observation', 'Late reports', 'impact', 'No plan', 'need', 'Monday', 'selectedQuestions', jsonb_build_array(1), 'customQuestion', '', 'whenWhere', 'Thursday', 'shared_with_coach', true)));
    v := public.guest_open(pg_temp.g78_tok(l3), 'lee.g078@example.invalid', l3 ->> 'code') ->> 'visit';
    perform public.guest_save(v, 'performance_plans', jsonb_build_object('id', the_plan, 'mission', 'Lead a calm team'));
    perform public.guest_save(v, 'outcome_objectives', jsonb_build_object('id', obj, 'plan_id', the_plan, 'name', 'Repeat revenue', 'kind', 'number', 'direction', 'up', 'start_value', 12, 'target_value', 20, 'by_when', current_date + 200, 'sort_order', 0));
    perform public.guest_save(v, 'plan_strategies', jsonb_build_object('id', strat, 'plan_id', the_plan, 'name', 'Quarterly reviews', 'sort_order', 0));
    perform public.guest_save(v, 'strategy_objectives', jsonb_build_object('strategy_id', strat, 'objective_id', obj));
    perform public.guest_save(v, 'plan_versions', jsonb_build_object('id', gen_random_uuid(), 'plan_id', the_plan, 'major', 1, 'minor', 0, 'kind', 'start', 'snapshot', jsonb_build_object('firstStep', 'Book three reviews')));
    perform pg_temp.g78_admin();
    f := f || pg_temp.g78_eq('e the feedback is a Give difficult feedback row', (select d.tool_type from public.decisions d join public.guests g on g.id = d.guest_id where g.email = em), 'tough-conversation');
    f := f || pg_temp.g78_eq('e the plan is the plan''s own rows', (select concat_ws(':', (select count(*) from public.outcome_objectives where plan_id = p.id), (select count(*) from public.plan_strategies where plan_id = p.id), (select count(*) from public.plan_versions where plan_id = p.id)) from public.performance_plans p where p.id = the_plan), '1:1:1');
    -- Both emails make accounts; their work moves in.
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (acct_u, 'lee.g078@example.invalid', 'authenticated', 'authenticated', now());
    perform pg_temp.g78_as(acct_u);
    perform public.guest_claim();
    perform pg_temp.g78_admin();
    f := f || pg_temp.g78_eq('e the plan moved into the account, whole', (select concat_ws(':', p.user_id = acct_u, p.guest_id is null, p.status,
        (select count(*) from public.outcome_objectives o where o.plan_id = p.id and o.user_id = acct_u),
        (select count(*) from public.plan_strategies s where s.plan_id = p.id and s.user_id = acct_u))
      from public.performance_plans p where p.id = the_plan), 't:t:active:1:1');

    raise exception 'undo' using errcode = 'P0078';
  exception when sqlstate 'P0078' then
    perform pg_temp.g78_admin();
  end;
  f := f || pg_temp.g78_eq('f 078 is recorded', (select count(*)::text from public.migration_log where number = 78), '1');
  f := f || pg_temp.g78_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.g078@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'078 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '078 CHECKS PASSED';
end
$t$;

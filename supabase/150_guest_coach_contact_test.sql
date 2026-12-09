-- =============================================================================
-- 150_guest_coach_contact_test.sql
-- Checks supabase/migrations/150_guest_coach_contact.sql. RUN ORDER: after 150 (twice is fine). Dry run only, on a
-- local stand-in (seed parts 5 and 6), never on anything hosted. Everything it makes is rolled back by its own raise
-- at the end, so it leaves nothing behind.
--
-- WHAT IT CHECKS (invented people only)
--   a  an open link gives the coach's first name, "Email clients see" and the first active call type open to someone
--      new (makes_lead, the Discovery call)'s page key
--   b  with no address set and no active call type, both are null (never the coach's sign-in email)
--   c  a link the coach ended says it is closed, keeps the coach's address (for a new link) and gives no booking page
--   d  a link past its day the same
--   e  an unknown token is {ok: false}; the answer never carries the guest's email or the code
--   f  guest_link_info is granted to anon and signed-in people, and 150 records itself
--   g  B166: the claim files each Get unstuck next step as a to-do today (no Strategy, no sprint, todo_id kept), Give
--      difficult feedback on its picked day and time, a passed day today, nothing for a conversation with no day; a
--      second claim adds nothing; guest_claim_steps_filed names the count and first day; the helper is server-only
-- It ends with 150 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  c record;
  v_link uuid;
  v_tok text := repeat('a1', 32);
  v_key uuid;
  v_was_email text;
  j jsonb;
begin
  -- Everything made below is undone by the 'undo' at its end, so a pass is a notice and a bundle carries on (cycle 26:
  -- a pass raised as an error stopped TEST-MIGRATIONS at 150's test in the SQL Editor). A FAILED still stops it.
  begin
    select co.id, co.user_id into c from public.coaches co where co.active and co.user_id is not null order by co.created_at limit 1;
    if c.id is null then raise exception '150 FAILED: no coach to check with.'; end if;
    select email into v_was_email from public.coaches where id = c.id;

    insert into public.guest_links (tool, coach_user_id, token_hash, code_hash, for_email)
    values ('prepare-conversation', c.user_id, public._guest_hash(v_tok), public._guest_hash('ABC234'), 'wren.okafor-lind@example.com')
    returning id into v_link;

    -- a
    update public.coaches set email = 'rowan.ashby-kerr@example.com' where id = c.id;
    update public.coach_call_types set active = true where coach_id = c.id;
    select ct.page_key into v_key from public.coach_call_types ct where ct.coach_id = c.id and ct.active and ct.makes_lead order by ct.position, ct.created_at limit 1;
    j := public.guest_link_info(v_tok);
    if (j->>'ok')::boolean is not true or (j->>'open')::boolean is not true then f := f || format('a open link, got %s', j); end if;
    if j->>'coach_email' is distinct from 'rowan.ashby-kerr@example.com' then f := f || format('a coach_email, got %s', j->>'coach_email'); end if;
    if v_key is not null and j->>'book_key' is distinct from v_key::text then f := f || format('a book_key, got %s', j->>'book_key'); end if;
    if coalesce(j->>'coach_name', '') = '' then f := f || 'a the coach''s first name'::text; end if;

    -- b
    update public.coaches set email = '  ' where id = c.id;
    update public.coach_call_types set active = false where coach_id = c.id;
    j := public.guest_link_info(v_tok);
    if j->>'coach_email' is not null or j->>'book_key' is not null then f := f || format('b nothing set gives nulls, got %s', j); end if;
    update public.coaches set email = 'rowan.ashby-kerr@example.com' where id = c.id;
    update public.coach_call_types set active = true where coach_id = c.id;

    -- c
    update public.guest_links set switched_off_at = now() where id = v_link;
    j := public.guest_link_info(v_tok);
    if (j->>'open')::boolean is not false or j->>'coach_email' is distinct from 'rowan.ashby-kerr@example.com' or j->>'book_key' is not null then f := f || format('c an ended link: the address only, got %s', j); end if;

    -- d
    update public.guest_links set switched_off_at = null, expires_at = now() - interval '1 minute' where id = v_link;
    j := public.guest_link_info(v_tok);
    if (j->>'open')::boolean is not false or j->>'book_key' is not null or j->>'coach_email' is null then f := f || format('d a link past its day: the address only, got %s', j); end if;

    -- e
    j := public.guest_link_info(repeat('b2', 32));
    if (j->>'ok')::boolean is not false then f := f || format('e unknown token, got %s', j); end if;
    update public.guest_links set expires_at = now() + interval '1 day' where id = v_link;
    j := public.guest_link_info(v_tok);
    if j::text ilike '%wren.okafor%' or j::text like '%ABC234%' or j ? 'id' then f := f || format('e never the guest''s email, code or id, got %s', j); end if;

    -- f
    if not has_function_privilege('anon', 'public.guest_link_info(text)', 'execute') then f := f || 'f anon may ask'::text; end if;
    if not has_function_privilege('authenticated', 'public.guest_link_info(text)', 'execute') then f := f || 'f signed-in may ask'::text; end if;
    if not exists (select 1 from public.migration_log where number = 150) then f := f || 'f 150 recorded'::text; end if;

    -- g
    declare
      v_g uuid;
      v_u uuid := gen_random_uuid();
      v_grow uuid;
      v_fb uuid;
      v_prep uuid;
      v_old uuid;
      v_today date := public.app_day(now());
      v_n integer;
      r jsonb;
    begin
      insert into public.guests (email) values ('noor.halvorsen@example.com') returning id into v_g;
      insert into public.decisions (guest_id, tool_type, title, status, form_data) values
        (v_g, 'grow', 'Hire the analyst', 'completed', jsonb_build_object('next_steps', jsonb_build_array(
          jsonb_build_object('id', 'a1', 'text', 'Ring Priya about the job spec', 'where', 'week', 'todo_id', null),
          jsonb_build_object('id', 'a2', 'text', '   ', 'todo_id', null),
          jsonb_build_object('id', 'a3', 'text', 'Draft the advert', 'todo_id', null))))
        returning id into v_grow;
      insert into public.decisions (guest_id, tool_type, title, status, form_data) values
        (v_g, 'tough-conversation', 'Late reports', 'completed',
         jsonb_build_object('whenOn', (v_today + 2)::text, 'whenTime', '16:00', 'whenWhere', 'in the small meeting room'))
        returning id into v_fb;
      insert into public.decisions (guest_id, tool_type, title, status, form_data) values
        (v_g, 'difficult-conversation', 'Rota', 'completed', jsonb_build_object('when_on', (v_today - 3)::text, 'when_where', ''))
        returning id into v_prep;
      insert into public.decisions (guest_id, tool_type, title, status, form_data) values
        (v_g, 'difficult-conversation', 'No day yet', 'draft', jsonb_build_object('opening', 'Can we talk?'))
        returning id into v_old;
      insert into auth.users (id, email, aud, role, email_confirmed_at)
      values (v_u, 'noor.halvorsen@example.com', 'authenticated', 'authenticated', now());
      perform set_config('request.jwt.claims', json_build_object('sub', v_u, 'role', 'authenticated')::text, true);
      v_n := public.guest_claim();
      if v_n < 4 then f := f || format('g the claim moved %s rows', v_n); end if;
      if (select count(*) from public.todos where user_id = v_u) <> 4 then
        f := f || format('g four to-dos filed, got %s', (select count(*) from public.todos where user_id = v_u));
      end if;
      if exists (select 1 from public.todos where user_id = v_u and (strategy_id is not null or sprint_id is not null or planned_week is not null)) then
        f := f || 'g no Strategy and no sprint'::text;
      end if;
      if (select count(*) from public.todos where user_id = v_u and source = 'get_unstuck' and source_id = v_grow and planned_on = v_today
            and text in ('Ring Priya about the job spec', 'Draft the advert')) <> 2 then
        f := f || 'g Get unstuck''s two steps today'::text;
      end if;
      if (select count(*) from jsonb_array_elements((select form_data -> 'next_steps' from public.decisions where id = v_grow)) e
           where coalesce(e ->> 'todo_id', '') <> '') <> 2 then
        f := f || 'g each filed step keeps its todo_id'::text;
      end if;
      if not exists (select 1 from public.todos where user_id = v_u and source_id = v_fb and planned_on = v_today + 2
                       and planned_time = '16:00' and text = 'Give the feedback, in the small meeting room') then
        f := f || format('g the feedback on its day, got %s', (select jsonb_agg(to_jsonb(t)) from public.todos t where source_id = v_fb));
      end if;
      if not exists (select 1 from public.todos where user_id = v_u and source_id = v_prep and planned_on = v_today and text = 'Have the conversation') then
        f := f || 'g a passed day files today'::text;
      end if;
      if exists (select 1 from public.todos where source_id = v_old) then f := f || 'g no day, no to-do'::text; end if;
      r := public.guest_claim_steps_filed();
      if (r ->> 'count')::int <> 4 or (r ->> 'first_day')::date <> v_today then f := f || format('g steps_filed, got %s', r); end if;
      perform public.guest_claim();
      perform public._guest_claim_steps(v_u, array[v_grow, v_fb, v_prep]);
      if (select count(*) from public.todos where user_id = v_u) <> 4 then f := f || 'g a second claim adds nothing'::text; end if;
      perform set_config('request.jwt.claims', '', true);
      if has_function_privilege('authenticated', 'public._guest_claim_steps(uuid,uuid[])', 'execute') then f := f || 'g the helper is server-only'::text; end if;
      if not has_function_privilege('authenticated', 'public.guest_claim_steps_filed()', 'execute') then f := f || 'g steps_filed for signed-in people'::text; end if;
    end;

    raise exception 'undo' using errcode = 'P0150';
  exception when sqlstate 'P0150' then null;
  end;

  if array_length(f, 1) > 0 then
    raise exception '150 FAILED: %', array_to_string(f, '; ');
  end if;
  raise notice '150 CHECKS PASSED (everything it made was undone)';
end
$t$;

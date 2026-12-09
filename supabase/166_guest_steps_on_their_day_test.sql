-- =============================================================================
-- 166_guest_steps_on_their_day_test.sql
-- Checks supabase/migrations/166_guest_steps_on_their_day.sql. RUN ORDER: after 166 (twice is fine). Dry run only, on a
-- local stand-in (seed parts 5 and 6), never on anything hosted. Everything it makes is undone by its own 'undo' at
-- the end, so a pass is a notice and leaves nothing behind.
--
-- WHAT IT CHECKS (invented people only)
--   a  B296: a guest's Get unstuck steps are filed on claim on the day they picked with its time (Fri at 15:00), on
--      the day with no time when none was given, and today with no time when the day has passed, isn't a real day
--      (30 Feb) or none was picked (a plan from before B234); an empty step files nothing; each keeps its todo_id;
--      still no Strategy and no sprint
--   b  guest_claim_steps_filed names the picked day when every step is ahead (the page's "Friday's list")
--   c  Give difficult feedback still files on its day and time; a time that isn't one (25:00) files the day alone;
--      a conversation with a day that isn't one files nothing and never stops the claim
--   d  a second claim adds nothing
--   e  the helpers are server-only, and 166 records itself
-- It ends with 166 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
begin
  begin
    declare
      v_g uuid;
      v_g2 uuid;
      v_u uuid := gen_random_uuid();
      v_u2 uuid := gen_random_uuid();
      v_grow uuid;
      v_grow2 uuid;
      v_fb uuid;
      v_bad uuid;
      v_today date;
      v_n integer;
      r jsonb;
    begin
      -- a, c: Siobhán, with five steps and two conversations
      insert into public.guests (email) values ('siobhan.ni-bhriain.166@example.com') returning id into v_g;
      insert into auth.users (id, email, aud, role, email_confirmed_at)
      values (v_u, 'siobhan.ni-bhriain.166@example.com', 'authenticated', 'authenticated', now());
      v_today := public.app_day(now(), public.person_zone(v_u));
      insert into public.decisions (guest_id, tool_type, title, status, form_data) values
        (v_g, 'grow', 'Win back the Thursday squad', 'completed', jsonb_build_object('next_steps', jsonb_build_array(
          jsonb_build_object('id', 'a1', 'text', 'Ask the captains what changed', 'on', (v_today + 2)::text, 'time', '15:00', 'todo_id', null),
          jsonb_build_object('id', 'a2', 'text', 'Draft the new rota', 'on', (v_today + 5)::text, 'time', null, 'todo_id', null),
          jsonb_build_object('id', 'a3', 'text', 'Ring the club secretary', 'on', (v_today - 2)::text, 'time', '09:30', 'todo_id', null),
          jsonb_build_object('id', 'a4', 'text', 'Book the hall', 'on', '2027-02-30', 'time', '10:00', 'todo_id', null),
          jsonb_build_object('id', 'a5', 'text', 'Write to the parents', 'todo_id', null),
          jsonb_build_object('id', 'a6', 'text', '  ', 'on', (v_today + 1)::text, 'todo_id', null))))
        returning id into v_grow;
      insert into public.decisions (guest_id, tool_type, title, status, form_data) values
        (v_g, 'tough-conversation', 'Late kit', 'completed',
         jsonb_build_object('whenOn', (v_today + 3)::text, 'whenTime', '25:00', 'whenWhere', 'after training'))
        returning id into v_fb;
      insert into public.decisions (guest_id, tool_type, title, status, form_data) values
        (v_g, 'difficult-conversation', 'Fees', 'completed', jsonb_build_object('when_on', '2027-13-01'))
        returning id into v_bad;
      perform set_config('request.jwt.claims', json_build_object('sub', v_u, 'role', 'authenticated')::text, true);
      v_n := public.guest_claim();
      if v_n < 3 then f := f || format('a the claim moved %s rows', v_n); end if;

      if not exists (select 1 from public.todos where user_id = v_u and source_id = v_grow and text = 'Ask the captains what changed'
                       and planned_on = v_today + 2 and planned_time = '15:00') then
        f := f || format('a the picked day and time, got %s', (select jsonb_agg(jsonb_build_object('t', text, 'd', planned_on, 'tm', planned_time)) from public.todos where user_id = v_u));
      end if;
      if not exists (select 1 from public.todos where user_id = v_u and text = 'Draft the new rota' and planned_on = v_today + 5 and planned_time is null) then
        f := f || 'a a day with no time'::text;
      end if;
      if not exists (select 1 from public.todos where user_id = v_u and text = 'Ring the club secretary' and planned_on = v_today and planned_time is null) then
        f := f || 'a a passed day files today with no time'::text;
      end if;
      if not exists (select 1 from public.todos where user_id = v_u and text = 'Book the hall' and planned_on = v_today and planned_time is null) then
        f := f || 'a a day that isn''t one files today'::text;
      end if;
      if not exists (select 1 from public.todos where user_id = v_u and text = 'Write to the parents' and planned_on = v_today and planned_time is null) then
        f := f || 'a no day (before B234) files today'::text;
      end if;
      if (select count(*) from public.todos where user_id = v_u and source = 'get_unstuck') <> 5 then
        f := f || format('a five steps filed, the empty one not, got %s', (select count(*) from public.todos where user_id = v_u and source = 'get_unstuck'));
      end if;
      if (select count(*) from jsonb_array_elements((select form_data -> 'next_steps' from public.decisions where id = v_grow)) e
           where coalesce(e ->> 'todo_id', '') <> '') <> 5 then
        f := f || 'a each filed step keeps its todo_id'::text;
      end if;
      if exists (select 1 from public.todos where user_id = v_u and (strategy_id is not null or sprint_id is not null or planned_week is not null)) then
        f := f || 'a no Strategy and no sprint'::text;
      end if;
      if exists (select 1 from public.todos where user_id = v_u and created_on <> v_today) then
        f := f || 'a made today'::text;
      end if;

      -- c
      if not exists (select 1 from public.todos where user_id = v_u and source_id = v_fb and planned_on = v_today + 3 and planned_time is null
                       and text = 'Give the feedback, after training') then
        f := f || 'c the feedback on its day, a time that isn''t one left off'::text;
      end if;
      if exists (select 1 from public.todos where source_id = v_bad) then f := f || 'c a day that isn''t one files nothing'::text; end if;

      -- d
      perform public.guest_claim();
      perform public._guest_claim_steps(v_u, array[v_grow, v_fb, v_bad]);
      if (select count(*) from public.todos where user_id = v_u) <> 6 then
        f := f || format('d a second claim adds nothing, got %s', (select count(*) from public.todos where user_id = v_u));
      end if;

      -- b: Daniela, one step on Friday-like day ahead
      insert into public.guests (email) values ('daniela.ruiz-ostrowski.166@example.com') returning id into v_g2;
      insert into auth.users (id, email, aud, role, email_confirmed_at)
      values (v_u2, 'daniela.ruiz-ostrowski.166@example.com', 'authenticated', 'authenticated', now());
      insert into public.decisions (guest_id, tool_type, title, status, form_data) values
        (v_g2, 'grow', 'Calmer board meetings', 'completed', jsonb_build_object('next_steps', jsonb_build_array(
          jsonb_build_object('id', 'b1', 'text', 'Send the agenda two days early', 'on', (public.app_day(now(), public.person_zone(v_u2)) + 2)::text, 'time', '08:45'))))
        returning id into v_grow2;
      perform set_config('request.jwt.claims', json_build_object('sub', v_u2, 'role', 'authenticated')::text, true);
      perform public.guest_claim();
      r := public.guest_claim_steps_filed();
      if (r ->> 'count')::int <> 1 or (r ->> 'first_day')::date <> public.app_day(now(), public.person_zone(v_u2)) + 2 then
        f := f || format('b steps_filed names the picked day, got %s', r);
      end if;
      if not exists (select 1 from public.todos where user_id = v_u2 and planned_time = '08:45') then f := f || 'b its time'::text; end if;
      perform set_config('request.jwt.claims', '', true);

      -- e
      if has_function_privilege('authenticated', 'public._guest_claim_steps(uuid,uuid[])', 'execute') then f := f || 'e _guest_claim_steps is server-only'::text; end if;
      if has_function_privilege('authenticated', 'public._guest_claim_day_ok(text)', 'execute')
         or has_function_privilege('anon', 'public._guest_claim_day_ok(text)', 'execute') then f := f || 'e _guest_claim_day_ok is server-only'::text; end if;
      if public._guest_claim_day_ok('2027-02-30') or public._guest_claim_day_ok('Friday') or public._guest_claim_day_ok(null)
         or not public._guest_claim_day_ok('2028-02-29') then f := f || 'e real days only'::text; end if;
      if not exists (select 1 from public.migration_log where number = 166) then f := f || 'e 166 recorded'::text; end if;
    end;

    raise exception 'undo' using errcode = 'P0166';
  exception when sqlstate 'P0166' then null;
  end;

  if array_length(f, 1) > 0 then
    raise exception '166 FAILED: %', array_to_string(f, '; ');
  end if;
  raise notice '166 CHECKS PASSED (everything it made was undone)';
end
$t$;

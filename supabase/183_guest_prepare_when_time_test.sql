-- =============================================================================
-- 183_guest_prepare_when_time_test.sql
-- Checks supabase/migrations/183_guest_prepare_when_time.sql. RUN ORDER: after 183 (twice is fine), then 166's own
-- test still passes. Dry run only, on a local stand-in (seed parts 5 and 6), never on anything hosted. Everything it
-- makes is undone by its own 'undo' at the end, so a pass is a notice and leaves nothing behind.
--
-- WHAT IT CHECKS (invented people only)
--   a  B364: a guest's Prepare for a difficult conversation with a day and a time ('when_on', 'when_time', as prepForm
--      saves it) is filed on claim on that day at that time
--   b  Prepare with a day and no time files the day alone; a time that isn't one (24:10) files the day alone
--   c  Give difficult feedback still files its day and its time ('whenOn', 'whenTime', 166)
--   d  a passed day files today with no time, whatever time was picked
--   e  a second claim adds nothing; the helper is server-only; 183 records itself
-- It ends with 183 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
begin
  begin
    declare
      v_g uuid;
      v_u uuid := gen_random_uuid();
      v_p1 uuid;
      v_p2 uuid;
      v_p3 uuid;
      v_p4 uuid;
      v_fb uuid;
      v_today date;
      v_n integer;
    begin
      insert into public.guests (email) values ('ottilie.brennan-achebe.183@example.com') returning id into v_g;
      insert into auth.users (id, email, aud, role, email_confirmed_at)
      values (v_u, 'ottilie.brennan-achebe.183@example.com', 'authenticated', 'authenticated', now());
      v_today := public.app_day(now(), public.person_zone(v_u));
      insert into public.decisions (guest_id, tool_type, title, status, form_data) values
        (v_g, 'difficult-conversation', 'Rota fairness', 'completed',
         jsonb_build_object('when_on', (v_today + 3)::text, 'when_time', '14:30', 'when_where', 'in the small room'))
        returning id into v_p1;
      insert into public.decisions (guest_id, tool_type, title, status, form_data) values
        (v_g, 'difficult-conversation', 'Budget', 'completed', jsonb_build_object('when_on', (v_today + 4)::text, 'when_time', null))
        returning id into v_p2;
      insert into public.decisions (guest_id, tool_type, title, status, form_data) values
        (v_g, 'difficult-conversation', 'Kit room', 'completed', jsonb_build_object('when_on', (v_today + 5)::text, 'when_time', '24:10'))
        returning id into v_p3;
      insert into public.decisions (guest_id, tool_type, title, status, form_data) values
        (v_g, 'difficult-conversation', 'Last season', 'completed', jsonb_build_object('when_on', (v_today - 2)::text, 'when_time', '09:00'))
        returning id into v_p4;
      insert into public.decisions (guest_id, tool_type, title, status, form_data) values
        (v_g, 'tough-conversation', 'Late kit', 'completed',
         jsonb_build_object('whenOn', (v_today + 2)::text, 'whenTime', '08:15', 'whenWhere', 'after training'))
        returning id into v_fb;
      perform set_config('request.jwt.claims', json_build_object('sub', v_u, 'role', 'authenticated')::text, true);
      v_n := public.guest_claim();
      if v_n < 5 then f := f || format('a the claim moved %s rows', v_n); end if;

      if not exists (select 1 from public.todos where user_id = v_u and source_id = v_p1 and planned_on = v_today + 3
                       and planned_time = '14:30' and text = 'Have the conversation, in the small room') then
        f := f || format('a Prepare on its day at its time, got %s', (select jsonb_agg(jsonb_build_object('t', text, 'd', planned_on, 'tm', planned_time)) from public.todos where source_id = v_p1));
      end if;
      if not exists (select 1 from public.todos where source_id = v_p2 and planned_on = v_today + 4 and planned_time is null) then
        f := f || 'b Prepare with no time files the day alone'::text;
      end if;
      if not exists (select 1 from public.todos where source_id = v_p3 and planned_on = v_today + 5 and planned_time is null) then
        f := f || 'b a time that isn''t one files the day alone'::text;
      end if;
      if not exists (select 1 from public.todos where source_id = v_fb and planned_on = v_today + 2 and planned_time = '08:15') then
        f := f || 'c Give difficult feedback keeps its day and time'::text;
      end if;
      if not exists (select 1 from public.todos where source_id = v_p4 and planned_on = v_today and planned_time is null) then
        f := f || 'd a passed day files today with no time'::text;
      end if;

      perform public.guest_claim();
      perform public._guest_claim_steps(v_u, array[v_p1, v_p2, v_p3, v_p4, v_fb]);
      if (select count(*) from public.todos where user_id = v_u) <> 5 then
        f := f || format('e a second claim adds nothing, got %s', (select count(*) from public.todos where user_id = v_u));
      end if;
      perform set_config('request.jwt.claims', '', true);
      if has_function_privilege('authenticated', 'public._guest_claim_steps(uuid,uuid[])', 'execute')
         or has_function_privilege('anon', 'public._guest_claim_steps(uuid,uuid[])', 'execute') then
        f := f || 'e _guest_claim_steps is server-only'::text;
      end if;
      if not exists (select 1 from public.migration_log where number = 183) then f := f || 'e 183 recorded'::text; end if;
    end;

    raise exception 'undo' using errcode = 'P0183';
  exception when sqlstate 'P0183' then null;
  end;

  if array_length(f, 1) > 0 then
    raise exception '183 FAILED: %', array_to_string(f, '; ');
  end if;
  raise notice '183 CHECKS PASSED (everything it made was undone)';
end
$t$;

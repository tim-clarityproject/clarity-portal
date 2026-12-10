-- =============================================================================
-- 191_claim_files_health_check_step_test.sql
-- Checks supabase/migrations/191_claim_files_health_check_step.sql. RUN ORDER: after 191 (twice is fine); 187's test
-- still passes after it. Dry run only, on a local stand-in (seed part 5), never on anything hosted. Everything it makes
-- is undone by its own raise at the end, so a pass is a notice and leaves nothing behind.
--
-- WHAT IT CHECKS (invented people only)
--   a  a straight-in Health Check saved with "One small next step" on a day ahead at 09:30 is filed on claim as a to-do
--      with no Strategy and no sprint on that day at that time (source other_tool, the claimed decision its source),
--      and the decision's data keeps the step's todo id
--   b  a step whose day has passed is filed today with no time; an empty box files nothing
--   c  a Get unstuck saved beside them is still filed as 187 files it
--   d  a second claim adds nothing
--   e  191 records itself
-- It ends with 191 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
begin
  begin
    declare
      v_u uuid := gen_random_uuid();
      v_w uuid := gen_random_uuid();
      v_mail constant text := 'saskia.oyelaran.191@example.com';
      v_mail2 constant text := 'teodor.halvorsen.191@example.com';
      v_coach uuid;
      v_link_g uuid; v_link_h uuid;
      v_today date;
      v_n integer;
      v_dh uuid; v_dh2 uuid; v_dh3 uuid; v_dg uuid;
    begin
      select c.id into v_coach from public.coaches c where c.role = 'owner' and c.active order by c.created_at limit 1;
      if v_coach is null then raise exception '191 FAILED: needs seed part 5 (an owner coach).'; end if;
      insert into public.coach_tool_links (coach_id, tool, token) values (v_coach, 'grow', repeat('5', 64)) on conflict do nothing;
      insert into public.coach_tool_links (coach_id, tool, token) values (v_coach, 'health-check', repeat('6', 64)) on conflict do nothing;
      select id into v_link_g from public.coach_tool_links where coach_id = v_coach and tool = 'grow' and client_id is null;
      select id into v_link_h from public.coach_tool_links where coach_id = v_coach and tool = 'health-check' and client_id is null;

      insert into auth.users (id, email, aud, role, email_confirmed_at) values
        (v_u, v_mail, 'authenticated', 'authenticated', now()),
        (v_w, v_mail2, 'authenticated', 'authenticated', now());
      v_today := public.app_day(now(), public.person_zone(v_u));

      insert into public.tool_link_saves (link_id, coach_id, tool, email, title, form_data) values
        (v_link_h, v_coach, 'health-check', v_mail, 'Open three new bakery sites by June', jsonb_build_object('objective', 'Open three new bakery sites by June',
           'nextStep', jsonb_build_object('text', 'Ask Priya for the site shortlist', 'on', (v_today + 2)::text, 'time', '09:30'))),
        (v_link_g, v_coach, 'grow', v_mail, 'Hire a head baker', jsonb_build_object('goal', 'Hire a head baker',
           'next_steps', jsonb_build_array(jsonb_build_object('id', 'g1', 'text', 'Post the role on Friday', 'on', (v_today + 1)::text, 'time', '', 'where', 'day')))),
        (v_link_h, v_coach, 'health-check', v_mail2, 'Grow the club', jsonb_build_object('objective', 'Grow the club',
           'nextStep', jsonb_build_object('text', 'Call the league secretary', 'on', (v_today - 4)::text, 'time', '18:00'))),
        (v_link_h, v_coach, 'health-check', v_mail2, 'A second check', jsonb_build_object('objective', 'A second check',
           'nextStep', jsonb_build_object('text', '   ', 'on', (v_today + 1)::text, 'time', '')));

      perform set_config('request.jwt.claims', json_build_object('sub', v_u, 'role', 'authenticated')::text, true);
      v_n := public.tool_link_claim();
      if v_n <> 2 then f := f || format('a the claim moved %s saves, not 2', v_n); end if;
      select claimed_decision into v_dh from public.tool_link_saves where email = v_mail and tool = 'health-check';
      select claimed_decision into v_dg from public.tool_link_saves where email = v_mail and tool = 'grow';
      if not exists (select 1 from public.todos where user_id = v_u and source = 'other_tool' and source_id = v_dh and strategy_id is null
                       and sprint_id is null and planned_week is null
                       and text = 'Ask Priya for the site shortlist' and planned_on = v_today + 2 and planned_time = '09:30') then
        f := f || format('a the next step on its day at its time, got %s', (select jsonb_agg(jsonb_build_object('t', text, 'd', planned_on, 'tm', planned_time, 's', source)) from public.todos where user_id = v_u));
      end if;
      if coalesce((select form_data -> 'data' -> 'nextStep' ->> 'todo_id' from public.decisions where id = v_dh), '') = '' then
        f := f || 'a the step keeps its todo id'::text;
      end if;
      if not exists (select 1 from public.todos where source_id = v_dg and text = 'Post the role on Friday' and planned_on = v_today + 1) then
        f := f || 'c Get unstuck still filed as 187'::text;
      end if;
      perform public.tool_link_claim();
      if (select count(*) from public.todos where user_id = v_u) <> 2 then
        f := f || format('d a second claim adds nothing, got %s', (select count(*) from public.todos where user_id = v_u));
      end if;

      perform set_config('request.jwt.claims', json_build_object('sub', v_w, 'role', 'authenticated')::text, true);
      v_n := public.tool_link_claim();
      if v_n <> 2 then f := f || format('b the claim moved %s saves, not 2', v_n); end if;
      select claimed_decision into v_dh2 from public.tool_link_saves where email = v_mail2 and title = 'Grow the club';
      select claimed_decision into v_dh3 from public.tool_link_saves where email = v_mail2 and title = 'A second check';
      if not exists (select 1 from public.todos where source_id = v_dh2 and text = 'Call the league secretary' and planned_on = public.app_day(now(), public.person_zone(v_w)) and planned_time is null) then
        f := f || 'b a passed day files today with no time'::text;
      end if;
      if exists (select 1 from public.todos where source_id = v_dh3) then
        f := f || 'b an empty box files nothing'::text;
      end if;
      perform set_config('request.jwt.claims', '', true);

      if not exists (select 1 from public.migration_log where number = 191) then f := f || 'e 191 recorded'::text; end if;
    end;

    raise exception 'undo' using errcode = 'P0191';
  exception when sqlstate 'P0191' then null;
  end;

  if array_length(f, 1) > 0 then
    raise exception '191 FAILED: %', array_to_string(f, '; ');
  end if;
  raise notice '191 CHECKS PASSED (everything it made was undone)';
end
$t$;

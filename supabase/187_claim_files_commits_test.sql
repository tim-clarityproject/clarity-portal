-- =============================================================================
-- 187_claim_files_commits_test.sql
-- Checks supabase/migrations/187_claim_files_commits.sql. RUN ORDER: after 187 (twice is fine); 183's and 180's own
-- tests still pass. Dry run only, on a local stand-in (seed parts 5 and 6), never on anything hosted. Everything it
-- makes is undone by its own raise at the end, so a pass is a notice and leaves nothing behind.
--
-- WHAT IT CHECKS (invented people only)
--   a  B385: a straight-in Get unstuck saved with a next step on a day ahead at 10:00 is filed on claim as a to-do on
--      that day at that time (source get_unstuck), and the step keeps its todo id; guest_claim_steps_filed counts them
--   b  a straight-in Give difficult feedback with a day and a time files "Give the feedback, …" on that day and time;
--      a Prepare for a difficult conversation whose day has passed files today with no time
--   c  a straight-in Health Check is claimed (as 186) and files nothing
--   d  a second claim, and the helper run again, add nothing
--   e  B380: the seed's Harbour Rowing sponsor link answers 'open'; withdrawn (the agreement cancelled while its
--      version is out to sign) it answers 'withdrawn' with the coach's first name and nothing else; signed stays
--      'signed' (065); a link that simply ended still answers 'ended'
--   f  187 records itself
-- It ends with 187 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
begin
  begin
    declare
      v_u uuid := gen_random_uuid();
      v_mail constant text := 'oriel.vantongeren.187@example.com';
      v_coach uuid;
      v_link_g uuid; v_link_f uuid; v_link_p uuid; v_link_h uuid;
      v_today date;
      v_n integer;
      v_dg uuid; v_df uuid; v_dp uuid; v_dh uuid;
      v_open jsonb;
      ag constant uuid := '5eed0600-0027-4000-8000-000000000002';
      ver constant uuid := '5eed0600-0027-4000-8000-000000000003';
      link_id constant uuid := '5eed0600-0027-4000-8000-000000000004';
      tok constant text := repeat('c', 64);
    begin
      select c.id into v_coach from public.coaches c where c.role = 'owner' and c.active order by c.created_at limit 1;
      if v_coach is null then raise exception '187 FAILED: needs seed part 5 (an owner coach).'; end if;
      -- The coach's standing links (as coach_tool_links() makes them), one per tool.
      insert into public.coach_tool_links (coach_id, tool, token) values (v_coach, 'grow', repeat('1', 64))
        on conflict do nothing;
      insert into public.coach_tool_links (coach_id, tool, token) values (v_coach, 'give-feedback', repeat('2', 64)) on conflict do nothing;
      insert into public.coach_tool_links (coach_id, tool, token) values (v_coach, 'prepare-conversation', repeat('3', 64)) on conflict do nothing;
      insert into public.coach_tool_links (coach_id, tool, token) values (v_coach, 'health-check', repeat('4', 64)) on conflict do nothing;
      select id into v_link_g from public.coach_tool_links where coach_id = v_coach and tool = 'grow' and client_id is null;
      select id into v_link_f from public.coach_tool_links where coach_id = v_coach and tool = 'give-feedback' and client_id is null;
      select id into v_link_p from public.coach_tool_links where coach_id = v_coach and tool = 'prepare-conversation' and client_id is null;
      select id into v_link_h from public.coach_tool_links where coach_id = v_coach and tool = 'health-check' and client_id is null;

      insert into auth.users (id, email, aud, role, email_confirmed_at)
      values (v_u, v_mail, 'authenticated', 'authenticated', now());
      v_today := public.app_day(now(), public.person_zone(v_u));

      -- What a visitor saved through the standing links before they had an account (tool_link_save's shapes).
      insert into public.tool_link_saves (link_id, coach_id, tool, email, title, form_data) values
        (v_link_g, v_coach, 'grow', v_mail, 'Get the depot move signed off', jsonb_build_object('goal', 'Get the depot move signed off',
           'next_steps', jsonb_build_array(jsonb_build_object('id', 'a1', 'text', 'Email Sarah for a 30-minute slot', 'on', (v_today + 2)::text, 'time', '10:00', 'where', 'day')))),
        (v_link_f, v_coach, 'give-feedback', v_mail, 'Late kit', jsonb_build_object('observation', 'Kit was late twice',
           'whenOn', (v_today + 1)::text, 'whenTime', '08:15', 'whenWhere', 'after training')),
        (v_link_p, v_coach, 'prepare-conversation', v_mail, 'Rota fairness', jsonb_build_object('when_on', (v_today - 3)::text, 'when_time', '14:30')),
        (v_link_h, v_coach, 'health-check', v_mail, null, jsonb_build_object('objective', 'Open three new sites'));

      perform set_config('request.jwt.claims', json_build_object('sub', v_u, 'role', 'authenticated')::text, true);
      v_n := public.tool_link_claim();
      if v_n <> 4 then f := f || format('a the claim moved %s saves, not 4', v_n); end if;
      select claimed_decision into v_dg from public.tool_link_saves where email = v_mail and tool = 'grow';
      select claimed_decision into v_df from public.tool_link_saves where email = v_mail and tool = 'give-feedback';
      select claimed_decision into v_dp from public.tool_link_saves where email = v_mail and tool = 'prepare-conversation';
      select claimed_decision into v_dh from public.tool_link_saves where email = v_mail and tool = 'health-check';

      if not exists (select 1 from public.todos where user_id = v_u and source = 'get_unstuck' and source_id = v_dg
                       and text = 'Email Sarah for a 30-minute slot' and planned_on = v_today + 2 and planned_time = '10:00') then
        f := f || format('a Get unstuck''s step on its day at its time, got %s', (select jsonb_agg(jsonb_build_object('t', text, 'd', planned_on, 'tm', planned_time)) from public.todos where user_id = v_u));
      end if;
      if coalesce((select form_data -> 'next_steps' -> 0 ->> 'todo_id' from public.decisions where id = v_dg), '') = '' then
        f := f || 'a the step keeps its todo id'::text;
      end if;
      if not exists (select 1 from public.todos where source_id = v_df and text = 'Give the feedback, after training' and planned_on = v_today + 1 and planned_time = '08:15') then
        f := f || 'b Give difficult feedback on its day and time'::text;
      end if;
      if not exists (select 1 from public.todos where source_id = v_dp and planned_on = v_today and planned_time is null) then
        f := f || 'b a passed day files today with no time'::text;
      end if;
      if v_dh is null or exists (select 1 from public.todos where source_id = v_dh) then
        f := f || 'c the Health Check is claimed and files nothing'::text;
      end if;

      -- the page's one line: where the first step went (as guest_claim's, B166)
      v_open := public.guest_claim_steps_filed();
      if coalesce((v_open ->> 'count')::int, 0) <> 3 or (v_open ->> 'first_day') is distinct from v_today::text then
        f := f || format('a the page''s line counts the steps from the first day (got %s)', v_open::text);
      end if;
      perform public.tool_link_claim();
      perform public._guest_claim_steps(v_u, array[v_dg, v_df, v_dp, v_dh]);
      if (select count(*) from public.todos where user_id = v_u) <> 3 then
        f := f || format('d a second claim adds nothing, got %s', (select count(*) from public.todos where user_id = v_u));
      end if;
      perform set_config('request.jwt.claims', '', true);

      -- e: the sponsor's link (seed part 6's Harbour Rowing agreement waiting for Margaret Hale)
      if exists (select 1 from public.agreements where id = ag) then
        v_open := public.sponsor_link_open(tok);
        if (v_open ->> 'state') is distinct from 'open' then f := f || format('e the waiting link opens (got %s)', v_open ->> 'state'); end if;
        update public.agreements set status = 'cancelled' where id = ag;
        v_open := public.sponsor_link_open(tok);
        if (v_open ->> 'state') is distinct from 'withdrawn' then f := f || format('e withdrawn says withdrawn (got %s)', v_open ->> 'state'); end if;
        if coalesce(v_open ->> 'coach_first', '') = '' then f := f || 'e withdrawn names the coach'::text; end if;
        if (select count(*) from jsonb_object_keys(v_open)) <> 2 then f := f || format('e withdrawn answers nothing more (%s)', (select string_agg(k, ',') from jsonb_object_keys(v_open) k)); end if;
        update public.agreements set status = 'sent' where id = ag;
        update public.sponsor_sign_links set ended_at = now() where id = link_id;
        if (public.sponsor_link_open(tok) ->> 'state') is distinct from 'ended' then f := f || 'e a link that ended (not withdrawn) still reads ended'::text; end if;
        update public.agreement_versions set sponsor_signed_at = now() where id = ver;
        update public.agreements set status = 'cancelled' where id = ag;
        if (public.sponsor_link_open(tok) ->> 'state') is distinct from 'signed' then f := f || 'e signed stays signed'::text; end if;
      else
        f := f || 'e needs seed part 6 (Harbour Rowing''s sponsor agreement)'::text;
      end if;

      if not exists (select 1 from public.migration_log where number = 187) then f := f || 'f 187 recorded'::text; end if;
    end;

    raise exception 'undo' using errcode = 'P0187';
  exception when sqlstate 'P0187' then null;
  end;

  if array_length(f, 1) > 0 then
    raise exception '187 FAILED: %', array_to_string(f, '; ');
  end if;
  raise notice '187 CHECKS PASSED (everything it made was undone)';
end
$t$;

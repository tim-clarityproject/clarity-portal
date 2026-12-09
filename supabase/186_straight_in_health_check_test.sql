-- =============================================================================
-- 186_straight_in_health_check_test.sql
-- Checks supabase/migrations/186_straight_in_health_check.sql. RUN ORDER: after 186 (twice is fine). Dry run only, on a
-- local stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (NEXT.md 9 Dec 17:55, points 1, 2 and 5)
--   a  the coach's standing links are four, the Health Check last; tool_link_info opens it with no email or code
--   b  saving a Health Check keeps who sees it (You and Tim by default); with Only you the coach's list has no answers
--      or title; tool_link_set_sharing switches it and says when the coach's email is still to go
--   c  the server's outbox answers the tool and a Health Check's answers (for the PDF); the coach's results email is
--      taken once, only while shared (tool_link_coach_take), and closed to anon
--   d  "For a client": coach_tool_link_for makes one link per client and tool (the same when asked again), refuses
--      another coach's client and an unknown tool; a save through it lands on the client's page (coach_tool_saves'
--      p_client), as does a save with the client's email; coach_tool_save reads one
--   e  tool_link_claim moves a saved Health Check into the account as an inside version; 186 recorded
-- It ends with 186 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  v_coach uuid;      -- the owner's sign-in
  v_coach_id uuid;   -- the owner's coaches row
  v_other uuid;      -- another coach's sign-in
  v_mine uuid;       -- a client of the other coach's
  v_theirs uuid;     -- a client of the owner's
  v_user uuid;       -- someone with no coach row, for the claim
  r jsonb;
  r2 jsonb;
  v_token text;
  v_for text;
  v_view text;
  v_save uuid;
  v_was text;
  v_client_email text;
  hc jsonb := '{"objective":"Win back the Northern region by June","csfs":[{"id":"f1","text":"Keep the best account managers"}],"projects":[{"id":"p1","text":"Regional pricing review"}],"ratings":{}}'::jsonb;
begin
  delete from public.tool_link_saves where email like '%.186@example.invalid';
  select x.user_id, x.id into v_coach, v_coach_id from public.coaches x where x.active and x.role = 'owner' limit 1;
  select x.user_id into v_other from public.coaches x where x.active and x.role <> 'owner' limit 1;
  if v_coach is null then raise exception '186 FAILED: the database has no owner coach to check with.'; end if;
  select p.id into v_theirs from public.client_profiles p where p.coach_id = v_coach_id limit 1;
  select p.id into v_mine from public.client_profiles p join public.coaches c on c.id = p.coach_id where c.user_id = v_other limit 1;
  select p.id into v_user from public.profiles p where not exists (select 1 from public.coaches c where c.user_id = p.id) limit 1;

  -- a
  perform set_config('request.jwt.claims', json_build_object('sub', v_coach, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.coach_tool_links();
  if jsonb_array_length(r) <> 4 or r -> 3 ->> 'tool' <> 'health-check' or r -> 3 ->> 'tool_label' <> 'Strategic Alignment Health Check' then f := f || ('a: four links, the Health Check last ' || r::text); end if;
  if public.coach_tool_links() <> r then f := f || 'a: the same links when asked again'::text; end if;
  v_token := substr(r -> 3 ->> 'link_path', 4);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  r := public.tool_link_info(v_token);
  if not coalesce((r ->> 'ok')::boolean, false) or r ->> 'tool' <> 'health-check' then f := f || ('a: info ' || r::text); end if;

  -- b
  r := public.tool_link_save(v_token, 'Rowan.186@example.invalid', 'Win back the Northern region by June', hc);
  if not coalesce((r ->> 'ok')::boolean, false) or not coalesce((r ->> 'shared')::boolean, false) then f := f || ('b: saved, shared by default ' || r::text); end if;
  v_view := r ->> 'view';
  v_save := (r ->> 'save_id')::uuid;
  r := public.tool_link_save(v_token, 'rowan.186@example.invalid', 'Win back the Northern region by June', hc, v_view, false);
  if (r ->> 'save_id')::uuid is distinct from v_save or coalesce((r ->> 'shared')::boolean, true) then f := f || ('b: saved again as Only you ' || r::text); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_coach, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.coach_tool_saves('rowan.186@example.invalid', 10);
  if jsonb_array_length(r) <> 1 or r -> 0 -> 'form_data' <> 'null'::jsonb or r -> 0 -> 'title' <> 'null'::jsonb or (r -> 0 ->> 'shared')::boolean then f := f || ('b: Only you hides the answers ' || r::text); end if;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  -- c (Only you): no coach email
  if (public.tool_link_coach_take(v_view) ->> 'ok')::boolean then f := f || 'c: the coach was told while Only you'::text; end if;
  r := public.tool_link_set_sharing(v_view, true);
  if not coalesce((r ->> 'tell')::boolean, false) then f := f || ('b: switched back, the coach email is still to go ' || r::text); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_coach, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.coach_tool_saves('rowan.186@example.invalid', 10);
  if r -> 0 -> 'form_data' ->> 'objective' <> 'Win back the Northern region by June' then f := f || ('b: shared shows the answers ' || r::text); end if;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  if (public.tool_link_set_sharing(repeat('2', 64), true) ->> 'ok')::boolean then f := f || 'b: an unknown key switched sharing'::text; end if;

  -- c
  r := public.tool_link_outbox_take(v_view);
  if not coalesce((r ->> 'ok')::boolean, false) or r ->> 'tool' <> 'health-check' or r -> 'form_data' ->> 'objective' <> 'Win back the Northern region by June' then f := f || ('c: outbox ' || r::text); end if;
  r := public.tool_link_coach_take(v_view);
  if not coalesce((r ->> 'ok')::boolean, false) or r ->> 'coach_email' is null or r ->> 'respondent_email' <> 'rowan.186@example.invalid' then f := f || ('c: the coach email ' || r::text); end if;
  if (public.tool_link_coach_take(v_view) ->> 'ok')::boolean then f := f || 'c: the coach was told twice'::text; end if;
  if coalesce((public.tool_link_set_sharing(v_view, true) ->> 'tell')::boolean, false) then f := f || 'c: told again after switching'::text; end if;
  perform public.tool_link_coach_untold(v_save);
  if not coalesce((public.tool_link_coach_take(v_view) ->> 'ok')::boolean, false) then f := f || 'c: a coach email that did not go can go again'::text; end if;
  if has_function_privilege('anon', 'public.tool_link_coach_take(text)', 'execute') or has_function_privilege('authenticated', 'public.tool_link_coach_untold(uuid)', 'execute') then f := f || 'c: the coach email is open'::text; end if;

  -- d
  if v_theirs is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', v_coach, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    r := public.coach_tool_link_for(v_theirs, 'health-check');
    r2 := public.coach_tool_link_for(v_theirs, 'health-check');
    if not coalesce((r ->> 'ok')::boolean, false) or r <> r2 or (r ->> 'link_path') !~ '^/t/[0-9a-f]{64}$' then f := f || ('d: one link a client ' || r::text); end if;
    if r ->> 'link_path' = '/t/' || v_token then f := f || 'd: the client link is the standing one'::text; end if;
    if public.coach_tool_link_for(v_theirs, 'nope') ->> 'error' is distinct from 'tool' then f := f || 'd: an unknown tool'::text; end if;
    if jsonb_array_length(public.coach_tool_links()) <> 4 then f := f || 'd: a client link joined the standing links'::text; end if;
    v_for := substr(r ->> 'link_path', 4);
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    r := public.tool_link_save(v_for, 'sam.186@example.invalid', 'For the client', hc);
    perform set_config('request.jwt.claims', json_build_object('sub', v_coach, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    r := public.coach_tool_saves(null, 50, v_theirs);
    if not exists (select 1 from jsonb_array_elements(r) x where x ->> 'email' = 'sam.186@example.invalid' and (x ->> 'client_id')::uuid = v_theirs) then f := f || ('d: on the client page ' || r::text); end if;
    if exists (select 1 from jsonb_array_elements(r) x where x ->> 'email' = 'rowan.186@example.invalid') then f := f || 'd: someone else on the client page'::text; end if;
    -- a save with the client's own email lands there too
    select email into v_client_email from public.client_profiles where id = v_theirs;
    if v_client_email is not null then
      perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
      perform public.tool_link_save(v_token, v_client_email, 'By email', hc);
      perform set_config('request.jwt.claims', json_build_object('sub', v_coach, 'role', 'authenticated', 'aal', 'aal2')::text, true);
      if not exists (select 1 from jsonb_array_elements(public.coach_tool_saves(null, 50, v_theirs)) x where x ->> 'title' = 'By email') then f := f || 'd: a save with the client email'::text; end if;
      delete from public.tool_link_saves where title = 'By email';
    end if;
    r := public.coach_tool_save(v_save);
    if not coalesce((r ->> 'ok')::boolean, false) or r ->> 'tool' <> 'health-check' then f := f || ('d: one save ' || r::text); end if;
  end if;
  if v_other is not null and v_mine is not null and v_theirs is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    if public.coach_tool_link_for(v_theirs, 'grow') ->> 'error' is distinct from 'client' and not exists (select 1 from public.client_profiles where id = v_theirs and coach_id = public.my_coach_id()) then f := f || 'd: another coach''s client'::text; end if;
    if (public.coach_tool_save(v_save) ->> 'ok')::boolean then f := f || 'd: another coach read the save'::text; end if;
  end if;

  -- e
  if v_user is not null then
    select email into v_was from auth.users where id = v_user;
    update auth.users set email = 'rowan.186@example.invalid', email_confirmed_at = now() where id = v_user;
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    if public.tool_link_claim() < 1 then f := f || 'e: claim'::text; end if;
    if not exists (select 1 from public.decisions d where d.user_id = v_user and d.tool_type = 'strategic-alignment'
                    and d.form_data ->> 'shape' = '2' and d.form_data -> 'data' ->> 'objective' = 'Win back the Northern region by June'
                    and d.form_data -> 'from_outside' is not null and d.form_data ->> 'shared_with_coach' = 'true') then f := f || 'e: an inside version'::text; end if;
    delete from public.decisions d where d.user_id = v_user and d.tool_type = 'strategic-alignment' and d.form_data -> 'data' ->> 'objective' = 'Win back the Northern region by June';
    update auth.users set email = v_was where id = v_user;
  end if;
  perform set_config('request.jwt.claims', '', true);
  if not exists (select 1 from public.migration_log where number = 186) then f := f || 'e: 186 is not recorded'::text; end if;
  delete from public.tool_link_saves where email like '%.186@example.invalid';

  if array_length(f, 1) > 0 then raise exception '186 FAILED: %', array_to_string(f, ' | '); end if;
  raise notice '186 CHECKS PASSED';
end;
$t$;

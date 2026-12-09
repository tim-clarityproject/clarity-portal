-- =============================================================================
-- 175_straight_in_tool_links_test.sql
-- Checks supabase/migrations/175_straight_in_tool_links.sql. RUN ORDER: after 175 (twice is fine). Dry run only, on a
-- local stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (NEXT.md 9 Dec 17:55: tools open straight in from one link)
--   a  a coach's standing links: three, one per tool, the same links when asked again; someone signed out or a client
--      gets none; another coach's links are their own
--   b  tool_link_info answers the tool and the coach's first name for a real link, 'invalid' for anything else
--   c  tool_link_save: refuses a wrong email and an unknown link; saves, queues one email with a /t/back/ path, says
--      whether the email has an account; a second save with the browser's key updates the same row
--   d  the emailed link opens once (tool_link_return), hands a new key, then says 'used'; tool_link_send_new queues
--      another email to the address on file only
--   e  the coach sees the save (coach_tool_saves), the outbox is taken once (tool_link_outbox_take), delete by key
--   f  tool_link_claim moves a save into decisions for the confirmed email; the tables are closed to anon; 175 recorded
-- It ends with 175 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  v_coach uuid;
  v_coach2 uuid;
  v_client uuid;
  r jsonb;
  r2 jsonb;
  v_token text;
  v_view text;
  v_back text;
  v_save uuid;
  n int;
  v_was text;
begin
  -- Its own rows from an earlier run (a stand-in keeps them; the dry run rolls back).
  delete from public.decisions where title in ('Clear the spare room by Sunday') and tool_type = 'grow';
  delete from public.tool_link_saves where email like '%.175@example.invalid';
  select x.user_id into v_coach from public.coaches x where x.active and x.user_id is not null and x.role = 'owner' limit 1;
  select x.user_id into v_coach2 from public.coaches x where x.active and x.user_id is not null and x.user_id <> v_coach limit 1;
  select p.id into v_client from public.profiles p where not exists (select 1 from public.coaches c where c.user_id = p.id) limit 1;
  if v_coach is null then raise exception '175 FAILED: the database has no owner coach to check with.'; end if;

  -- a
  perform set_config('request.jwt.claims', json_build_object('sub', v_coach, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.coach_tool_links();
  r2 := public.coach_tool_links();
  -- Four since 186 (the Health Check joined); three before it.
  if jsonb_array_length(r) not in (3, 4) or r <> r2 then f := f || ('a: three standing links, the same each time ' || r::text); end if;
  if (r -> 0 ->> 'tool') <> 'grow' or (r -> 0 ->> 'link_path') !~ '^/t/[0-9a-f]{64}$' then f := f || ('a: the first is Get unstuck ' || r::text); end if;
  v_token := substr(r -> 0 ->> 'link_path', 4);
  if v_coach2 is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', v_coach2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    r2 := public.coach_tool_links();
    if r2 -> 0 ->> 'link_path' = r -> 0 ->> 'link_path' then f := f || 'a: two coaches share a link'::text; end if;
  end if;
  if v_client is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', v_client, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    begin
      perform public.coach_tool_links();
      f := f || 'a: a client got tool links'::text;
    exception when others then null;
    end;
  end if;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);

  -- b
  r := public.tool_link_info(v_token);
  if not coalesce((r ->> 'ok')::boolean, false) or r ->> 'tool' <> 'grow' or r ->> 'coach_name' is null then f := f || ('b: info ' || r::text); end if;
  if (public.tool_link_info(repeat('0', 64)) ->> 'ok')::boolean or (public.tool_link_info('nope') ->> 'ok')::boolean then f := f || 'b: an unknown link opened'::text; end if;

  -- c
  if public.tool_link_save(v_token, 'not an email', 'Goal', '{}'::jsonb) ->> 'error' is distinct from 'email' then f := f || 'c: a wrong email saved'::text; end if;
  if public.tool_link_save(repeat('0', 64), 'ana@example.invalid', 'Goal', '{}'::jsonb) ->> 'error' is distinct from 'invalid' then f := f || 'c: an unknown link saved'::text; end if;
  r := public.tool_link_save(v_token, ' Ana.175@Example.invalid ', 'Clear the spare room', '{"goal":"Clear the spare room"}'::jsonb);
  if not coalesce((r ->> 'ok')::boolean, false) or (r ->> 'view') !~ '^[0-9a-f]{64}$' or (r ->> 'has_account')::boolean then f := f || ('c: save ' || r::text); end if;
  v_view := r ->> 'view';
  v_save := (r ->> 'save_id')::uuid;
  select count(*), max(substr(link_path, 9)) into n, v_back from public.tool_link_emails where save_id = v_save and taken_at is null;
  if n <> 1 or v_back !~ '^[0-9a-f]{64}$' then f := f || ('c: one waiting email with its link, ' || n); end if;
  if (select email from public.tool_link_emails where save_id = v_save) <> 'ana.175@example.invalid' then f := f || 'c: the email is tidied'::text; end if;
  r := public.tool_link_save(v_token, 'ana.175@example.invalid', 'Clear the spare room by Sunday', '{"goal":"by Sunday"}'::jsonb, v_view);
  if (r ->> 'save_id')::uuid is distinct from v_save or (select count(*) from public.tool_link_saves where email = 'ana.175@example.invalid') <> 1 then f := f || ('c: a second save made a new row ' || r::text); end if;
  select substr(link_path, 9) into v_back from public.tool_link_emails where save_id = v_save and taken_at is null;

  -- d
  r := public.tool_link_return(v_back);
  if not coalesce((r ->> 'ok')::boolean, false) or r -> 'form_data' ->> 'goal' <> 'by Sunday' or r ->> 'view' = v_view then f := f || ('d: return ' || r::text); end if;
  if public.tool_link_return(v_back) ->> 'error' is distinct from 'used' then f := f || 'd: the emailed link opened twice'::text; end if;
  if (public.tool_link_mine(v_view) ->> 'ok')::boolean then f := f || 'd: the old key still opens it'::text; end if;
  v_view := r ->> 'view';
  if not coalesce((public.tool_link_mine(v_view) ->> 'ok')::boolean, false) then f := f || 'd: the new key opens it'::text; end if;
  if not coalesce((public.tool_link_send_new(v_back) ->> 'ok')::boolean, false) then f := f || 'd: a used link can ask for a new one'::text; end if;
  if (select count(*) from public.tool_link_emails where save_id = v_save and taken_at is null and email = 'ana.175@example.invalid') <> 1 then f := f || 'd: the new one waits for the email on file'::text; end if;
  if (public.tool_link_send_new(repeat('1', 64)) ->> 'ok')::boolean then f := f || 'd: an unknown link asked for a new one'::text; end if;

  -- e
  perform set_config('request.jwt.claims', json_build_object('sub', v_coach, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.coach_tool_saves('ana.175@example.invalid', 10);
  if jsonb_array_length(r) <> 1 or r -> 0 ->> 'title' <> 'Clear the spare room by Sunday' then f := f || ('e: the coach sees it ' || r::text); end if;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  r := public.tool_link_outbox_take(v_view);
  if not coalesce((r ->> 'ok')::boolean, false) or (r ->> 'link_path') !~ '^/t/back/[0-9a-f]{64}$' then f := f || ('e: outbox ' || r::text); end if;
  if (public.tool_link_outbox_take(v_view) ->> 'ok')::boolean then f := f || 'e: the email was taken twice'::text; end if;
  if has_function_privilege('anon', 'public.tool_link_outbox_take(text)', 'execute') then f := f || 'e: anon can take the outbox'::text; end if;
  if has_table_privilege('anon', 'public.tool_link_saves', 'select') or has_table_privilege('authenticated', 'public.coach_tool_links', 'select') then f := f || 'e: a table is open'::text; end if;
  r := public.tool_link_save(v_token, 'bo.175@example.invalid', 'Delete me', '{}'::jsonb);
  if not public.tool_link_delete(r ->> 'view') then f := f || 'e: delete by key said no'::text; end if;
  if exists (select 1 from public.tool_link_saves where email = 'bo.175@example.invalid') then f := f || 'e: delete by key left the row'::text; end if;

  -- f
  if v_client is not null then
    select email into v_was from auth.users where id = v_client;
    update auth.users set email = 'ana.175@example.invalid', email_confirmed_at = now() where id = v_client;
    perform set_config('request.jwt.claims', json_build_object('sub', v_client, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    n := public.tool_link_claim();
    if n <> 1 or not exists (select 1 from public.decisions d where d.user_id = v_client and d.tool_type = 'grow' and d.title = 'Clear the spare room by Sunday') then f := f || ('f: claim ' || n); end if;
    if public.tool_link_claim() <> 0 then f := f || 'f: claimed twice'::text; end if;
    update auth.users set email = v_was where id = v_client;
  end if;
  perform set_config('request.jwt.claims', '', true);
  if not exists (select 1 from public.migration_log where number = 175) then f := f || 'f: 175 is not recorded'::text; end if;

  if array_length(f, 1) > 0 then raise exception '175 FAILED: %', array_to_string(f, ' | '); end if;
  raise notice '175 CHECKS PASSED';
end;
$t$;

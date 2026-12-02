-- =============================================================================
-- 084_old_plans_to_versions_test.sql
-- Checks supabase/migrations/084_old_plans_to_versions.sql. RUN ORDER: after 084 (twice is fine), then
-- 084_old_plans_to_versions_breakit_test.sql. Dry run only, on a local stand-in or the test project; NEVER on live
-- (it makes invented accounts and runs the conversion, though everything it makes is undone at the end).
--
-- WHAT IT CHECKS
--   a  the dry run counts each person's old plans, versions, strategies, tactics and reviews, and what it would make,
--      and writes nothing
--   b  the conversion: one archived plan per old plan, one version per old version (same number, kind, note and date)
--      and one more for the plan as it stands when that differs; the person's own current plan untouched
--   c  each version keeps its Mission and the whole old plan (title, strategies, tactics with targets and progress, the
--      old snapshot) and its reviews
--   d  an old plan with no versions becomes one 'start' version dated when it was made
--   e  a second run makes nothing more, and the old tables are exactly as they were
--   f  the dry run then counts it all as made
--   h  a plan that matches its last version, with a review of no version: the review still has a version to go with
--   g  084 is recorded
-- It ends with 084 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f84_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.f84_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  asha uuid := gen_random_uuid(); ben uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid(); m1old uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); m3 uuid := gen_random_uuid();
  s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid();
  v1 uuid := gen_random_uuid(); v2 uuid := gen_random_uuid();
  live_plan uuid := gen_random_uuid();
  made jsonb; before_old text; p1 uuid; p1old uuid; p2 uuid; snap jsonb;
  t0 timestamptz := date_trunc('second', now()) - interval '400 days';
begin
  begin
    perform pg_temp.f84_admin();
    insert into auth.users (id, email, aud, role) values
      (asha, 'asha-084@example.invalid', 'authenticated', 'authenticated'), (ben, 'ben-084@example.invalid', 'authenticated', 'authenticated');
    update public.profiles set first_name = 'Asha', last_name = 'F084' where id = asha;
    update public.profiles set first_name = 'Ben', last_name = 'F084' where id = ben;
    -- Asha: a live old plan with two versions and two reviews, and an archived one with no versions; she already has a
    -- current Individual Performance Plan. Ben: one old plan with no versions.
    insert into public.missions (id, user_id, title, created_at, updated_at, archived_at) values
      (m1, asha, 'Grow the team without losing what makes it work', t0, t0 + interval '100 days', null),
      (m1old, asha, 'An older Mission 🚀', t0 - interval '200 days', t0 - interval '150 days', t0 - interval '10 days'),
      (m2, ben, 'Lead the clinic calmly', t0 + interval '5 days', t0 + interval '5 days', null);
    insert into public.strategies (id, mission_id, name, description, sort_order) values
      (s1, m1, 'Hire ahead of growth', 'Two roles a quarter', 1), (s2, m1, 'Protect thinking time', null, 2);
    insert into public.tactics (strategy_id, action, type, target_value, unit, current_value, is_done, sort_order) values
      (s1, 'Open roles filled', 'measurable', 6, 'roles', 4, null, 1),
      (s2, 'Monday thinking block', 'tickable', null, null, null, true, 1);
    insert into public.mission_versions (id, mission_id, user_id, major, minor, change_type, snapshot, change_note, created_at) values
      (v1, m1, asha, 1, 0, 'start', jsonb_build_object('schema_version', 1, 'mission', jsonb_build_object('title', 'Grow the team'),
         'strategies', jsonb_build_array(jsonb_build_object('name', 'Hire ahead of growth', 'description', '', 'sort_order', 0, 'tactics', '[]'::jsonb))), 'Started', t0 + interval '1 day'),
      (v2, m1, asha, 1, 1, 'minor', jsonb_build_object('schema_version', 1, 'mission', jsonb_build_object('title', 'Grow the team without losing what makes it work'),
         'strategies', jsonb_build_array(jsonb_build_object('name', 'Hire ahead of growth', 'description', 'Two roles a quarter', 'sort_order', 0,
           'tactics', jsonb_build_array(jsonb_build_object('action', 'Open roles filled', 'type', 'measurable', 'target_value', 6, 'unit', 'roles', 'current_value', 2, 'is_done', null, 'sort_order', 0))))), 'Added a target', t0 + interval '30 days');
    insert into public.mission_progress_reviews (mission_id, user_id, review_data, created_at, plan_version_id, status) values
      (m1, asha, jsonb_build_object('mission_title', 'Grow the team', 'strategies', jsonb_build_array(jsonb_build_object('name', 'Hire ahead of growth',
         'tactics', jsonb_build_array(jsonb_build_object('action', 'Open roles filled', 'type', 'measurable', 'target_value', 6, 'reviewed_value', 3, 'reviewed_note', 'Two offers out'))))),
       t0 + interval '40 days', v2, 'final'),
      (m1, asha, jsonb_build_object('strategies', '[]'::jsonb), t0 + interval '60 days', null, 'draft');
    insert into public.performance_plans (id, user_id, mission, status) values (live_plan, asha, 'Asha''s current plan', 'active');
    before_old := (select md5(string_agg(x, '|' order by x)) from (
      select m.id::text || m.title || coalesce(m.archived_at::text, '') x from public.missions m where m.user_id in (asha, ben)
      union all select v.id::text || v.snapshot::text from public.mission_versions v where v.user_id in (asha, ben)
      union all select r.id::text || r.review_data::text from public.mission_progress_reviews r where r.user_id in (asha, ben)
      union all select t.id::text || t.action || coalesce(t.current_value::text, '') from public.tactics t join public.strategies s on s.id = t.strategy_id where s.mission_id in (m1, m1old, m2)) q);

    -- a
    f := f || pg_temp.f84_eq('a Asha''s dry run', (select concat_ws(':', old_plans, archived, versions, strategies, tactics, reviews, would_make, already_made) from public.old_plans_preview() where person = 'Asha F084'), '2:1:2:2:2:2:4:0');
    f := f || pg_temp.f84_eq('a Ben''s dry run', (select concat_ws(':', old_plans, versions, would_make, already_made) from public.old_plans_preview() where person = 'Ben F084'), '1:0:1:0');
    f := f || pg_temp.f84_eq('a the dry run writes nothing', (select count(*)::text from public.plan_versions where user_id in (asha, ben)), '0');

    -- b
    made := public.old_plans_convert();
    p1 := md5('old-plan-' || m1::text)::uuid; p1old := md5('old-plan-' || m1old::text)::uuid; p2 := md5('old-plan-' || m2::text)::uuid;
    f := f || pg_temp.f84_eq('b plans made, all archived', (select string_agg(status, ',' order by created_at) from public.performance_plans where id in (p1, p1old, p2)), 'archived,archived,archived');
    f := f || pg_temp.f84_eq('b Asha''s current plan untouched', (select concat_ws(':', status, mission) from public.performance_plans where id = live_plan), 'active:Asha''s current plan');
    f := f || pg_temp.f84_eq('b the old versions: number, kind, note, date', (select string_agg(concat_ws('|', major || '.' || minor, kind, change_note, created_at = case minor when 0 then t0 + interval '1 day' when 1 then t0 + interval '30 days' else t0 + interval '100 days' end), ',' order by major, minor) from public.plan_versions where plan_id = p1),
      '1.0|start|Started|t,1.1|minor|Added a target|t,1.2|minor|The plan as it stood when it moved to the Individual Performance Plan|t');
    f := f || pg_temp.f84_eq('b the plan''s number follows its last version', (select major || '.' || minor from public.performance_plans where id = p1), '1.2');

    -- c
    snap := (select snapshot from public.plan_versions where plan_id = p1 and minor = 1);
    f := f || pg_temp.f84_eq('c the Mission as words', snap ->> 'mission', 'Grow the team without losing what makes it work');
    f := f || pg_temp.f84_eq('c the Strategies by name', snap #>> '{strategies,0,name}', 'Hire ahead of growth');
    f := f || pg_temp.f84_eq('c the old plan kept whole', concat_ws(':', snap #>> '{oldPlan,title}', snap #>> '{oldPlan,snapshot,strategies,0,tactics,0,current_value}', snap #>> '{oldPlan,versionId}' = v2::text), 'Grow the team without losing what makes it work:2:t');
    f := f || pg_temp.f84_eq('c its review with it', snap #>> '{oldPlan,reviews,0,review,strategies,0,tactics,0,reviewed_note}', 'Two offers out');
    snap := (select snapshot from public.plan_versions where plan_id = p1 and minor = 2);
    f := f || pg_temp.f84_eq('c as it stood: progress now, and the review of no version', concat_ws(':', snap #>> '{oldPlan,snapshot,strategies,0,tactics,0,current_value}', snap #>> '{oldPlan,snapshot,strategies,1,tactics,0,is_done}', jsonb_array_length(snap #> '{oldPlan,reviews}'), snap #>> '{oldPlan,reviews,0,status}'), '4:true:1:draft');

    -- d
    f := f || pg_temp.f84_eq('d no versions: one start version, dated when made', (select string_agg(concat_ws('|', major || '.' || minor, kind, created_at = t0 - interval '150 days'), ',') from public.plan_versions where plan_id = p1old), '1.0|start|t');
    f := f || pg_temp.f84_eq('d an archived old plan says so', (select (snapshot #>> '{oldPlan,archivedAt}') is not null from public.plan_versions where plan_id = p1old)::text, 'true');
    f := f || pg_temp.f84_eq('d Ben''s one version', (select string_agg(snapshot ->> 'mission', ',') from public.plan_versions where plan_id = p2), 'Lead the clinic calmly');

    -- e
    made := public.old_plans_convert();
    f := f || pg_temp.f84_eq('e a second run makes nothing', concat_ws(':', made ->> 'plans_made', made ->> 'versions_made'), '0:0');
    f := f || pg_temp.f84_eq('e the old tables are exactly as they were', (select md5(string_agg(x, '|' order by x)) from (
      select m.id::text || m.title || coalesce(m.archived_at::text, '') x from public.missions m where m.user_id in (asha, ben)
      union all select v.id::text || v.snapshot::text from public.mission_versions v where v.user_id in (asha, ben)
      union all select r.id::text || r.review_data::text from public.mission_progress_reviews r where r.user_id in (asha, ben)
      union all select t.id::text || t.action || coalesce(t.current_value::text, '') from public.tactics t join public.strategies s on s.id = t.strategy_id where s.mission_id in (m1, m1old, m2)) q), before_old);

    -- h
    insert into public.missions (id, user_id, title, created_at, updated_at) values (m3, ben, 'Ben''s second plan', t0, t0);
    insert into public.mission_versions (mission_id, user_id, major, minor, change_type, snapshot, change_note, created_at)
      values (m3, ben, 1, 0, 'start', public._old_plan_now(m3), 'Started', t0);
    insert into public.mission_progress_reviews (mission_id, user_id, review_data, created_at, plan_version_id, status)
      values (m3, ben, '{"strategies": [], "note": "Before versions"}', t0 - interval '1 day', null, 'final');
    f := f || pg_temp.f84_eq('h the dry run counts the version the review needs', (select (would_make - already_made)::text from public.old_plans_preview() where person = 'Ben F084'), '2');
    perform public.old_plans_convert();
    f := f || pg_temp.f84_eq('h the review has a version to go with', (select string_agg(major || '.' || minor || ':' || jsonb_array_length(snapshot #> '{oldPlan,reviews}'), ',' order by minor) from public.plan_versions where plan_id = md5('old-plan-' || m3::text)::uuid), '1.0:0,1.1:1');

    -- f
    f := f || pg_temp.f84_eq('f the dry run counts it as made', (select concat_ws(':', would_make, already_made) from public.old_plans_preview() where person = 'Asha F084'), '4:4');

    raise exception 'undo' using errcode = 'P0084';
  exception when sqlstate 'P0084' then
    perform pg_temp.f84_admin();
  end;
  f := f || pg_temp.f84_eq('g 084 is recorded', (select count(*)::text from public.migration_log where number = 84), '1');
  f := f || pg_temp.f84_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%-084@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'084 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '084 CHECKS PASSED';
end
$t$;

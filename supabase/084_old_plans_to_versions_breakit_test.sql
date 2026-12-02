-- =============================================================================
-- 084_old_plans_to_versions_breakit_test.sql
-- The break-it checks for supabase/migrations/084_old_plans_to_versions.sql. RUN ORDER: after 084 and its test. Dry
-- run only, on a local stand-in or the test project; NEVER on live (it makes invented accounts and runs the conversion,
-- though everything it makes is undone at the end).
--
-- WHAT IT CHECKS
--   a  nobody but the database's owner runs the dry run or the conversion: not anon, a signed-in person, a coach with
--      the code, or the server's key
--   b  each person reads only their own earlier versions; another person, a coach and anon read none
--   c  odd old plans: a title over 120 characters with an emoji at the cut, a plan with no strategies, a restored
--      version, a version with junk where its strategies should be, a review with no version
--   d  someone with an active plan of their own keeps it active, and no second active plan is ever made
--   e  a person deleted afterwards takes their converted plans with them
-- It ends with 084 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b84_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b84_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.b84_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.b84_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b84_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.b84_refused(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'allowed';
exception when others then
  return 'refused';
end $f$;

do $t$
declare
  f text[] := '{}';
  cara uuid := gen_random_uuid(); dev uuid := gen_random_uuid(); coach_u uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); m3 uuid := gen_random_uuid(); m4 uuid := gen_random_uuid();
  v0 uuid := gen_random_uuid(); v1 uuid := gen_random_uuid(); v2 uuid := gen_random_uuid(); r4 uuid := gen_random_uuid();
  long_title text := repeat('Lead well ', 11) || 'and 🚀 more';
  n int;
begin
  begin
    perform pg_temp.b84_admin();
    insert into auth.users (id, email, aud, role) values
      (cara, 'cara-b84@example.invalid', 'authenticated', 'authenticated'), (dev, 'dev-b84@example.invalid', 'authenticated', 'authenticated'),
      (coach_u, 'coach-b84@example.invalid', 'authenticated', 'authenticated');
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Cory');
    update public.profiles set first_name = 'Dev', last_name = 'B84' where id = dev;
    insert into public.missions (id, user_id, title) values (m1, cara, long_title), (m2, cara, 'No strategies at all'), (m3, dev, 'Dev''s plan');
    insert into public.mission_versions (mission_id, user_id, major, minor, change_type, snapshot, change_note) values
      (m1, cara, 1, 0, 'start', '{"mission": "not an object", "strategies": "junk"}', ''),
      (m1, cara, 2, 0, 'restore', '{"schema_version": 1, "mission": {"title": "Restored"}, "strategies": []}', '');
    -- A review with no version (its version deleted: the column is left empty).
    insert into public.mission_progress_reviews (mission_id, user_id, review_data, plan_version_id, status) values
      (m1, cara, '{"strategies": []}', null, 'final');
    insert into public.performance_plans (user_id, mission, status) values (dev, 'Dev''s current plan', 'active');

    -- a
    perform pg_temp.b84_anon();
    f := f || pg_temp.b84_eq('a anon: no dry run', pg_temp.b84_refused('select * from public.old_plans_preview()'), 'refused');
    f := f || pg_temp.b84_eq('a anon: no conversion', pg_temp.b84_refused('select public.old_plans_convert()'), 'refused');
    perform pg_temp.b84_as(cara, 'aal1');
    f := f || pg_temp.b84_eq('a a person: no dry run', pg_temp.b84_refused('select * from public.old_plans_preview()'), 'refused');
    f := f || pg_temp.b84_eq('a a person: no conversion', pg_temp.b84_refused('select public.old_plans_convert()'), 'refused');
    perform pg_temp.b84_as(coach_u);
    f := f || pg_temp.b84_eq('a a coach with the code: no conversion', pg_temp.b84_refused('select public.old_plans_convert()'), 'refused');
    perform pg_temp.b84_server();
    f := f || pg_temp.b84_eq('a the server''s key: no conversion', pg_temp.b84_refused('select public.old_plans_convert()'), 'refused');
    f := f || pg_temp.b84_eq('a the server''s key: no dry run', pg_temp.b84_refused('select * from public.old_plans_preview()'), 'refused');
    f := f || pg_temp.b84_eq('a nor the helpers', pg_temp.b84_refused(format('select public._old_plan_now(%L)', m1)), 'refused');
    perform pg_temp.b84_admin();
    perform public.old_plans_convert();

    -- b
    perform pg_temp.b84_as(cara, 'aal1');
    f := f || pg_temp.b84_eq('b Cara reads her own earlier versions', (select count(*)::text from public.plan_versions where snapshot ? 'oldPlan'), '4');
    perform pg_temp.b84_as(dev, 'aal1');
    f := f || pg_temp.b84_eq('b Dev reads only his', (select count(*)::text from public.plan_versions where snapshot ? 'oldPlan' and user_id = cara), '0');
    perform pg_temp.b84_as(coach_u);
    f := f || pg_temp.b84_eq('b a coach reads none of them', (select count(*)::text from public.plan_versions where snapshot ? 'oldPlan' and user_id in (cara, dev)), '0');
    perform pg_temp.b84_anon();
    f := f || pg_temp.b84_eq('b anon reads none (the table is closed to anon)', pg_temp.b84_refused('select 1 from public.plan_versions where snapshot ? ''oldPlan'' limit 1'), 'refused');

    -- c
    perform pg_temp.b84_admin();
    f := f || pg_temp.b84_eq('c the plan row holds no Mission (a coach reads that)', (select (mission is null)::text from public.performance_plans where id = md5('old-plan-' || m1::text)::uuid), 'true');
    f := f || pg_temp.b84_eq('c but the version keeps every word', (select (snapshot #>> '{oldPlan,title}') = long_title from public.plan_versions where plan_id = md5('old-plan-' || m1::text)::uuid and major = 1 and minor = 0)::text, 'true');
    f := f || pg_temp.b84_eq('c junk strategies read as none, and the junk is kept', (select concat_ws(':', jsonb_array_length(snapshot -> 'strategies'), snapshot #>> '{oldPlan,snapshot,strategies}', snapshot ->> 'mission') from public.plan_versions where plan_id = md5('old-plan-' || m1::text)::uuid and major = 1 and minor = 0), '0:junk:' || long_title);
    f := f || pg_temp.b84_eq('c a restored version is a minor one with its words', (select concat_ws('|', kind, change_note) from public.plan_versions where plan_id = md5('old-plan-' || m1::text)::uuid and major = 2 and minor = 0), 'minor|Restored an earlier version');
    f := f || pg_temp.b84_eq('c a review with no version goes with the plan as it stood', (select jsonb_array_length(snapshot #> '{oldPlan,reviews}')::text from public.plan_versions where plan_id = md5('old-plan-' || m1::text)::uuid and major = 2 and minor = 1), '1');
    f := f || pg_temp.b84_eq('c no strategies: one start version, none in it', (select concat_ws(':', count(*), max(jsonb_array_length(snapshot -> 'strategies'))) from public.plan_versions where plan_id = md5('old-plan-' || m2::text)::uuid), '1:0');

    -- c2: numbers that collide (below 1.0, or the same twice) each keep a version of their own, every review with it
    insert into public.missions (id, user_id, title) values (m4, dev, 'Clashing numbers');
    insert into public.mission_versions (id, mission_id, user_id, major, minor, change_type, snapshot, change_note) values
      (v0, m4, dev, 0, 0, 'start', '{"strategies": []}', 'zero'), (v1, m4, dev, 1, 0, 'major', '{"strategies": []}', 'one'),
      (v2, m4, dev, -3, 0, 'minor', '{"strategies": []}', 'minus');
    insert into public.mission_progress_reviews (id, mission_id, user_id, review_data, plan_version_id, status) values (r4, m4, dev, '{"strategies": []}', v0, 'final');
    perform public.old_plans_convert();
    f := f || pg_temp.b84_eq('c2 three clashing versions, three of their own', (select count(distinct snapshot #>> '{oldPlan,versionId}')::text from public.plan_versions where plan_id = md5('old-plan-' || m4::text)::uuid and snapshot #>> '{oldPlan,versionId}' is not null), '3');
    f := f || pg_temp.b84_eq('c2 the review goes with its own version', (select (snapshot #>> '{oldPlan,versionId}') = v0::text from public.plan_versions where plan_id = md5('old-plan-' || m4::text)::uuid and snapshot #> '{oldPlan,reviewIds}' ? r4::text)::text, 'true');
    f := f || pg_temp.b84_eq('c2 the dry run then counts all made', (select (would_make = already_made)::text from public.old_plans_preview() where person = 'Dev B84'), 'true');
    perform public.old_plans_convert();
    f := f || pg_temp.b84_eq('c2 and a second run adds none (its three and the plan as it stood)', (select count(*)::text from public.plan_versions where plan_id = md5('old-plan-' || m4::text)::uuid), '4');
    -- c3: a review deleted in My reviews goes from its version too; its Undo puts it back
    perform pg_temp.b84_as(dev, 'aal1');
    delete from public.mission_progress_reviews where id = r4;
    perform pg_temp.b84_admin();
    f := f || pg_temp.b84_eq('c3 a deleted review is gone from its version', (select count(*)::text from public.plan_versions where plan_id = md5('old-plan-' || m4::text)::uuid and (snapshot #> '{oldPlan,reviewIds}' ? r4::text or snapshot::text like '%' || r4::text || '%')), '0');
    perform pg_temp.b84_as(dev, 'aal1');
    insert into public.mission_progress_reviews (id, mission_id, user_id, review_data, plan_version_id, status) values (r4, m4, dev, '{"strategies": []}', v0, 'final');
    perform pg_temp.b84_admin();
    f := f || pg_temp.b84_eq('c3 its Undo puts it back with its version', (select (snapshot #>> '{oldPlan,versionId}') = v0::text from public.plan_versions where plan_id = md5('old-plan-' || m4::text)::uuid and snapshot #> '{oldPlan,reviewIds}' ? r4::text)::text, 'true');

    -- d
    f := f || pg_temp.b84_eq('d Dev''s own plan stays active, and only one is', (select string_agg(status || ':' || coalesce(mission, '-'), ',' order by status, mission) from public.performance_plans where user_id = dev), 'active:Dev''s current plan,archived:-,archived:-');
    n := (select count(*) from public.performance_plans where status = 'active' and user_id in (cara, dev));
    f := f || pg_temp.b84_eq('d no active plan is made', n::text, '1');

    -- e
    delete from auth.users where id = cara;
    f := f || pg_temp.b84_eq('e a deleted person''s converted plans go too', (select count(*)::text from public.performance_plans where id in (md5('old-plan-' || m1::text)::uuid, md5('old-plan-' || m2::text)::uuid)), '0');

    raise exception 'undo' using errcode = 'P0084';
  exception when sqlstate 'P0084' then
    perform pg_temp.b84_admin();
  end;
  f := f || pg_temp.b84_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%-b84@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'084 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '084 BREAK-IT CHECKS PASSED';
end
$t$;

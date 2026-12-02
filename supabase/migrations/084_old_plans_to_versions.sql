-- =============================================================================
-- 084_old_plans_to_versions.sql
-- Fix list 5 (ii) (Claude, 2 Dec): the old plans (missions, their strategies and tactics, their versions and reviews:
-- migrations 007 and 014) become earlier versions of the Individual Performance Plan, so the old pages can redirect
-- to /performance-plan with nothing lost. Two functions, nothing run by this file itself: Tim runs the dry run, then
-- the conversion, at go-live (GO-LIVE-RUN-SHEET.md), before the redirect goes live.
--
--   old_plans_preview()   READ ONLY. One row per account with an old plan: its name, how many old plans (live and
--                         archived), versions, strategies, tactics and reviews it has, how many earlier versions the
--                         conversion would make, and how many of those are already there. Nothing is written.
--   old_plans_convert()   For each old plan (each mission, live or archived): one Individual Performance Plan row,
--                         status 'archived', holding no Mission of its own (a coach reads a plan row's Mission; the
--                         old Missions stay the person's alone, in the versions), the person's own current plan never
--                         touched, with one version for
--                         each of its old versions (same number, kind, note and date), plus one for the plan as it
--                         stood when converted when that differs from its last version (or when it has none, or a
--                         review of it belongs to no version, so every review has a version to go with). Each
--                         version's snapshot reads as the new plan's (mission, strategies, no objectives or habits)
--                         and keeps the whole old plan as it was under `oldPlan` (its title, every strategy and tactic
--                         with targets, progress and ticks, the old snapshot itself) and its reviews under
--                         `oldPlan.reviews`, so nothing is lost. The old tables are left exactly as they are.
--                         Safe to run twice: the plan's id comes from the mission's (md5), each old version is known by
--                         its own id and never written again, and numbers that would collide (two the same, or below
--                         1.0) take the next free minor number. Returns what it made.
--   Two triggers on mission_progress_reviews keep the kept reviews true: a review the person deletes (My reviews) goes
--   from its earlier version too, and its Undo puts it back there.
--
-- Both are the database owner's alone (the SQL editor): no signed-in person, coach or server can call them.
-- The person reads their converted versions under their plan's Earlier versions (/performance-plan/history), through
-- plan_versions' own rule (their own rows).
-- Needs 007, 014, 016 (missions and their versions), 027 (performance_plans, plan_versions). RUN ORDER: after 083.
-- Tests: 084_old_plans_to_versions_test.sql, then 084_old_plans_to_versions_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.missions') is null or to_regclass('public.mission_versions') is null
     or to_regclass('public.performance_plans') is null or to_regclass('public.plan_versions') is null then
    raise exception '084 needs the old plan tables (007, 014) and the Individual Performance Plan''s (027) first.';
  end if;
end
$$;

-- The old plan as it stands now, in the old snapshot's own shape (src/lib/missionPlan.js buildSnapshot).
create or replace function public._old_plan_now(p_mission uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'schema_version', 1,
    'mission', jsonb_build_object('title', m.title),
    'strategies', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', s.name, 'description', coalesce(s.description, ''), 'sort_order', s.rn - 1,
               'tactics', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'action', t.action, 'type', t.type,
                          'target_value', case when t.type = 'measurable' then t.target_value end,
                          'unit', case when t.type = 'measurable' then coalesce(t.unit, '') end,
                          'current_value', case when t.type = 'measurable' then t.current_value end,
                          'is_done', case when t.type = 'tickable' then coalesce(t.is_done, false) end,
                          'sort_order', t.rn - 1) order by t.rn)
                   from (select t0.*, row_number() over (order by t0.sort_order nulls last, t0.created_at, t0.id) rn
                           from public.tactics t0 where t0.strategy_id = s.id) t), '[]'::jsonb)) order by s.rn)
        from (select s0.*, row_number() over (order by s0.sort_order nulls last, s0.created_at, s0.id) rn
                from public.strategies s0 where s0.mission_id = m.id) s), '[]'::jsonb))
  from public.missions m where m.id = p_mission;
$$;

-- An old snapshot as the Individual Performance Plan's version reads it: its mission as words, its strategies by
-- name, no objectives or habits; and the whole old plan, with its reviews, under oldPlan.
create or replace function public._old_plan_as_version(p_old jsonb, p_mission public.missions, p_version uuid, p_reviews jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'mission', coalesce(nullif(btrim(p_old #>> '{mission,title}'), ''), p_mission.title),
    'objectives', '[]'::jsonb,
    'habits', '[]'::jsonb,
    'strategies', coalesce((
      select jsonb_agg(jsonb_build_object('id', 'old-' || (e.n - 1), 'name', e.s ->> 'name',
                                          'description', nullif(e.s ->> 'description', ''), 'objectiveIds', '[]'::jsonb) order by e.n)
        from jsonb_array_elements(case when jsonb_typeof(p_old -> 'strategies') = 'array' then p_old -> 'strategies' else '[]'::jsonb end)
             with ordinality e(s, n)), '[]'::jsonb),
    'oldPlan', jsonb_build_object(
      'missionId', p_mission.id, 'versionId', p_version, 'title', p_mission.title,
      'archivedAt', p_mission.archived_at, 'createdAt', p_mission.created_at,
      'snapshot', p_old, 'reviews', coalesce(p_reviews, '[]'::jsonb),
      -- The reviews' ids alone, so My reviews finds a review's version without reading every snapshot.
      'reviewIds', coalesce((select jsonb_agg(x -> 'id') from jsonb_array_elements(coalesce(p_reviews, '[]'::jsonb)) x), '[]'::jsonb)));
$$;

create or replace function public.old_plans_preview()
returns table (person text, old_plans integer, archived integer, versions integer, strategies integer, tactics integer,
               reviews integer, would_make integer, already_made integer)
language sql
stable
security definer
set search_path = ''
as $$
  with people as (select distinct m.user_id from public.missions m),
  plan as (
    select m.user_id, m.id,
           (select count(*) from public.mission_versions v where v.mission_id = m.id)::int as versions,
           -- one more for the plan as it stands, when it differs from its last version (or there is none)
           case when not exists (select 1 from public.mission_versions v where v.mission_id = m.id)
                  or (select v.snapshot -> 'strategies' from public.mission_versions v where v.mission_id = m.id
                       order by v.major desc, v.minor desc limit 1) is distinct from (public._old_plan_now(m.id) -> 'strategies')
                  or (select v.snapshot #>> '{mission,title}' from public.mission_versions v where v.mission_id = m.id
                       order by v.major desc, v.minor desc limit 1) is distinct from m.title
                  or exists (select 1 from public.mission_progress_reviews r where r.mission_id = m.id
                               and (r.plan_version_id is null or not exists (select 1 from public.mission_versions mv where mv.id = r.plan_version_id)))
                then 1 else 0 end as extra,
           (select count(*) from public.plan_versions pv where pv.plan_id = md5('old-plan-' || m.id::text)::uuid)::int as made
      from public.missions m
  )
  select coalesce(nullif(btrim(coalesce(pr.first_name, '') || ' ' || coalesce(pr.last_name, '')), ''), 'Someone without a name (' || left(p.user_id::text, 8) || ')') as person,
         (select count(*) from public.missions m where m.user_id = p.user_id)::int,
         (select count(*) from public.missions m where m.user_id = p.user_id and m.archived_at is not null)::int,
         (select coalesce(sum(versions), 0) from plan where plan.user_id = p.user_id)::int,
         (select count(*) from public.strategies s join public.missions m on m.id = s.mission_id where m.user_id = p.user_id)::int,
         (select count(*) from public.tactics t join public.strategies s on s.id = t.strategy_id join public.missions m on m.id = s.mission_id where m.user_id = p.user_id)::int,
         (select count(*) from public.mission_progress_reviews r where r.user_id = p.user_id)::int,
         (select coalesce(sum(versions + extra), 0) from plan where plan.user_id = p.user_id)::int,
         (select coalesce(sum(made), 0) from plan where plan.user_id = p.user_id)::int
    from people p left join public.profiles pr on pr.id = p.user_id
   order by 1;
$$;

-- The next free version number of a converted plan from (major, minor) on: the same major, the next minor along
-- (the break-it tester: old numbers below 1.0, or two the same, made versions collide and drop out).
create or replace function public._old_plan_free_number(p_plan uuid, p_major int, p_minor int)
returns int[]
language plpgsql
stable
set search_path = ''
as $$
declare
  ma int := greatest(coalesce(p_major, 1), 1);
  mi int := greatest(coalesce(p_minor, 0), 0);
begin
  while exists (select 1 from public.plan_versions where plan_id = p_plan and major = ma and minor = mi) loop
    mi := mi + 1;
  end loop;
  return array[ma, mi];
end;
$$;

create or replace function public.old_plans_convert()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  m public.missions;
  v record;
  v_plan uuid;
  last_snap jsonb; now_snap jsonb;
  reviews jsonb; loose jsonb;
  num int[];
  made_plans int := 0; made_versions int := 0; people int := 0;
  n int;
  seen uuid[] := '{}';
  made_at timestamptz;
begin
  for m in select * from public.missions order by user_id, created_at nulls first, id loop
    if not m.user_id = any(seen) then seen := seen || m.user_id; people := people + 1; end if;
    v_plan := md5('old-plan-' || m.id::text)::uuid;
    made_at := coalesce(m.created_at, m.updated_at, (select min(created_at) from public.mission_versions where mission_id = m.id), now());
    -- The reviews of this old plan, each with the version it reviewed.
    select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'createdAt', r.created_at, 'status', r.status,
             'versionId', r.plan_version_id, 'review', r.review_data) order by r.created_at), '[]'::jsonb)
      into reviews from public.mission_progress_reviews r where r.mission_id = m.id;
    -- Reviews of no version (saved before 014 kept versions) or of a version that isn't there any more.
    select coalesce(jsonb_agg(x), '[]'::jsonb) into loose from jsonb_array_elements(reviews) x
     where x ->> 'versionId' is null or not exists (select 1 from public.mission_versions mv where mv.id::text = x ->> 'versionId');
    now_snap := public._old_plan_now(m.id);
    select snapshot into last_snap from public.mission_versions where mission_id = m.id order by major desc, minor desc, created_at desc limit 1;

    -- The plan row holds no Mission of its own (the break-it tester: a coach reads a plan row's Mission through may_see,
    -- and an old Mission was the person's alone); its versions keep it, and they are the person's alone.
    insert into public.performance_plans (id, user_id, mission, status, major, minor, created_at, updated_at)
    values (v_plan, m.user_id, null, 'archived', 1, 0, made_at, coalesce(m.updated_at, made_at))
    on conflict (id) do nothing;
    get diagnostics n = row_count;
    made_plans := made_plans + n;

    -- Each old version once (known by its own id), with its own number where it's free, kind, note and date.
    for v in select * from public.mission_versions where mission_id = m.id order by major, minor, created_at, id loop
      continue when exists (select 1 from public.plan_versions where plan_id = v_plan and snapshot #>> '{oldPlan,versionId}' = v.id::text);
      num := public._old_plan_free_number(v_plan, v.major, v.minor);
      insert into public.plan_versions (plan_id, user_id, major, minor, kind, change_note, snapshot, created_at)
      values (v_plan, m.user_id, num[1], num[2],
              case when v.change_type in ('start', 'major', 'minor') then v.change_type else 'minor' end,
              left(coalesce(nullif(btrim(v.change_note), ''), case when v.change_type = 'restore' then 'Restored an earlier version' end), 500),
              public._old_plan_as_version(v.snapshot, m, v.id,
                (select coalesce(jsonb_agg(x) filter (where x ->> 'versionId' = v.id::text), '[]'::jsonb) from jsonb_array_elements(reviews) x)),
              coalesce(v.created_at, made_at));
      made_versions := made_versions + 1;
    end loop;

    -- The plan as it stood when converted, made once: when it differs from its last version, when it had none, or when
    -- a review belongs to no version (so every review has a version to go with). The next free number after the last,
    -- dated when the plan was last changed.
    if not exists (select 1 from public.plan_versions where plan_id = v_plan and snapshot -> 'oldPlan' ? 'versionId'
                     and jsonb_typeof(snapshot #> '{oldPlan,versionId}') = 'null')
       and (last_snap is null or (last_snap -> 'strategies') is distinct from (now_snap -> 'strategies')
            or (last_snap #>> '{mission,title}') is distinct from m.title or jsonb_array_length(loose) > 0) then
      select case when count(*) = 0 then array[1, 0] else public._old_plan_free_number(v_plan, max(major), (array_agg(minor order by major desc, minor desc))[1] + 1) end
        into num from public.plan_versions where plan_id = v_plan;
      insert into public.plan_versions (plan_id, user_id, major, minor, kind, change_note, snapshot, created_at)
      values (v_plan, m.user_id, num[1], num[2],
              case when last_snap is null and not exists (select 1 from public.plan_versions where plan_id = v_plan) then 'start' else 'minor' end,
              'The plan as it stood when it moved to the Individual Performance Plan',
              public._old_plan_as_version(now_snap, m, null, loose),
              coalesce(m.updated_at, made_at));
      made_versions := made_versions + 1;
    end if;

    -- The plan's number follows its last version.
    update public.performance_plans p set major = x.major, minor = x.minor
      from (select major, minor from public.plan_versions where plan_id = v_plan order by major desc, minor desc limit 1) x
     where p.id = v_plan and (p.major, p.minor) is distinct from (x.major, x.minor);
  end loop;
  return jsonb_build_object('people', people, 'plans_made', made_plans, 'versions_made', made_versions);
end;
$$;

-- A review the person deletes (My reviews' Delete) goes from the earlier version it's kept with too, and its Undo puts
-- it back there (the break-it tester: a deleted review stayed readable in the converted version).
create or replace function public._old_plan_review_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.plan_versions pv
     set snapshot = jsonb_set(jsonb_set(pv.snapshot, '{oldPlan,reviews}',
           coalesce((select jsonb_agg(x) from jsonb_array_elements(pv.snapshot #> '{oldPlan,reviews}') x where x ->> 'id' <> old.id::text), '[]'::jsonb)),
           '{oldPlan,reviewIds}',
           coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(pv.snapshot #> '{oldPlan,reviewIds}', '[]'::jsonb)) x where x #>> '{}' <> old.id::text), '[]'::jsonb))
   where pv.user_id = old.user_id and pv.plan_id = md5('old-plan-' || old.mission_id::text)::uuid
     and jsonb_typeof(pv.snapshot #> '{oldPlan,reviews}') = 'array'
     and exists (select 1 from jsonb_array_elements(pv.snapshot #> '{oldPlan,reviews}') x where x ->> 'id' = old.id::text);
  return old;
end;
$$;
create or replace function public._old_plan_review_back()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
  item jsonb := jsonb_build_object('id', new.id, 'createdAt', new.created_at, 'status', new.status, 'versionId', new.plan_version_id, 'review', new.review_data);
begin
  -- Only for a plan already converted, and only a review not kept there already.
  select pv.id into target from public.plan_versions pv
   where pv.plan_id = md5('old-plan-' || new.mission_id::text)::uuid and pv.user_id = new.user_id
     and jsonb_typeof(pv.snapshot #> '{oldPlan,reviews}') = 'array'
   order by (pv.snapshot #>> '{oldPlan,versionId}' = new.plan_version_id::text) desc nulls last,
            (jsonb_typeof(pv.snapshot #> '{oldPlan,versionId}') = 'null') desc, pv.major desc, pv.minor desc
   limit 1;
  if target is null or exists (select 1 from public.plan_versions pv, jsonb_array_elements(pv.snapshot #> '{oldPlan,reviews}') x
                                where pv.plan_id = md5('old-plan-' || new.mission_id::text)::uuid and x ->> 'id' = new.id::text) then
    return new;
  end if;
  update public.plan_versions set snapshot = jsonb_set(jsonb_set(snapshot, '{oldPlan,reviews}', (snapshot #> '{oldPlan,reviews}') || jsonb_build_array(item)),
         '{oldPlan,reviewIds}', coalesce(snapshot #> '{oldPlan,reviewIds}', '[]'::jsonb) || jsonb_build_array(new.id))
   where id = target;
  return new;
end;
$$;
drop trigger if exists mission_progress_reviews_084_gone on public.mission_progress_reviews;
create trigger mission_progress_reviews_084_gone after delete on public.mission_progress_reviews
  for each row execute function public._old_plan_review_gone();
drop trigger if exists mission_progress_reviews_084_back on public.mission_progress_reviews;
create trigger mission_progress_reviews_084_back after insert on public.mission_progress_reviews
  for each row execute function public._old_plan_review_back();

revoke all on function public._old_plan_now(uuid) from public, anon, authenticated, service_role;
revoke all on function public._old_plan_as_version(jsonb, public.missions, uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.old_plans_preview() from public, anon, authenticated, service_role;
revoke all on function public.old_plans_convert() from public, anon, authenticated, service_role;
revoke all on function public._old_plan_free_number(uuid, int, int) from public, anon, authenticated, service_role;
revoke all on function public._old_plan_review_gone() from public, anon, authenticated, service_role;
revoke all on function public._old_plan_review_back() from public, anon, authenticated, service_role;

select public.record_migration(84, '084_old_plans_to_versions');

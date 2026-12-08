-- Hotfix, existing clients (NEXT.md 8 Dec 13:00): READ ONLY. For Tim to run on live himself, in the SQL editor.
-- Nothing is written: the whole file runs inside a read-only transaction that is rolled back.
--
-- Counts the accounts made before go-live (2026-12-07 10:40 UTC) that the portal before this hotfix would show
-- "Your portal is still being prepared." today, and which of them have plan versions (084's converted earlier plan).
-- The rule it mirrors is src/lib/preparingRule.js's isPreparing as live has it on main: the client has a coach
-- (my_coach: a coach_clients row not ended, with an active coach), no active Individual Performance Plan
-- (performance_plans status 'active'), no coaching agreement sent or signed (my_agreements: a version sent, signed or
-- superseded), and no coaching session coming (my_sessions_coming: a session with no outcome, after now).
-- First names only in its output.

begin transaction read only;

with before_go_live as (
  select u.id as user_id, u.created_at
    from auth.users u
   where u.created_at < timestamptz '2026-12-07 10:40:00+00' and u.deleted_at is null
),
facts as (
  select b.user_id,
         exists (select 1 from public.coach_clients cc join public.coaches c on c.id = cc.coach_id and c.active
                  where cc.client_id = b.user_id and cc.ended_at is null) as has_coach,
         exists (select 1 from public.performance_plans p where p.user_id = b.user_id and p.status = 'active') as has_plan,
         exists (select 1 from public.agreements a
                   join public.client_profiles cp on cp.id = a.profile_id
                   join public.agreement_versions v on v.agreement_id = a.id
                  where a.kind = 'coaching' and cp.user_id = b.user_id and v.status in ('sent', 'signed', 'superseded')) as has_agreement,
         exists (select 1 from public.coach_sessions s
                   join public.client_profiles cp on cp.id = s.profile_id
                  where cp.user_id = b.user_id and s.outcome is null and s.starts_at > now()) as has_sessions,
         (select count(*) from public.plan_versions pv where pv.user_id = b.user_id and pv.snapshot ? 'oldPlan') as earlier_versions,
         (select count(*) from public.plan_versions pv where pv.user_id = b.user_id) as all_versions
    from before_go_live b
),
hit as (
  select f.*, coalesce(nullif(btrim(pr.first_name), ''), '(no first name)') as first_name
    from facts f
    left join public.profiles pr on pr.id = f.user_id
   where f.has_coach and not f.has_plan and not f.has_agreement and not f.has_sessions
)
-- 1. The count: accounts from before go-live that would see the preparing page today, and how many have plan versions.
select count(*) as would_see_preparing_page,
       count(*) filter (where all_versions > 0) as with_plan_versions,
       count(*) filter (where earlier_versions > 0) as with_converted_earlier_versions
  from hit;

-- 2. Who they are: first names only, with their plan versions.
with facts as (
  select u.id as user_id,
         exists (select 1 from public.coach_clients cc join public.coaches c on c.id = cc.coach_id and c.active
                  where cc.client_id = u.id and cc.ended_at is null) as has_coach,
         exists (select 1 from public.performance_plans p where p.user_id = u.id and p.status = 'active') as has_plan,
         exists (select 1 from public.agreements a
                   join public.client_profiles cp on cp.id = a.profile_id
                   join public.agreement_versions v on v.agreement_id = a.id
                  where a.kind = 'coaching' and cp.user_id = u.id and v.status in ('sent', 'signed', 'superseded')) as has_agreement,
         exists (select 1 from public.coach_sessions s
                   join public.client_profiles cp on cp.id = s.profile_id
                  where cp.user_id = u.id and s.outcome is null and s.starts_at > now()) as has_sessions,
         (select count(*) from public.plan_versions pv where pv.user_id = u.id and pv.snapshot ? 'oldPlan') as earlier_versions,
         (select count(*) from public.plan_versions pv where pv.user_id = u.id) as all_versions
    from auth.users u
   where u.created_at < timestamptz '2026-12-07 10:40:00+00' and u.deleted_at is null
)
select coalesce(nullif(btrim(pr.first_name), ''), '(no first name)') as first_name,
       f.all_versions as plan_versions,
       f.earlier_versions as converted_earlier_versions
  from facts f
  left join public.profiles pr on pr.id = f.user_id
 where f.has_coach and not f.has_plan and not f.has_agreement and not f.has_sessions
 order by 1;

rollback;

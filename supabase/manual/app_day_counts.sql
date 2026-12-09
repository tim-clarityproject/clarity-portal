-- =============================================================================
-- app_day_counts.sql: READ ONLY. For Tim to run in the Supabase SQL Editor, on test and then on live, BEFORE
-- migration 137 (and again after, to see the reviews it moved). It changes nothing: every statement is a select.
-- Claude Code never runs it on anything hosted.
--
-- 1  The Daily reviews 137 would move (first saved 00:00 to 03:59 London time and still on that London date), with
--    the ones that would clash (the day before already has a review): dates, ids and first names only, no review text.
-- 2  Tim's own rows: put Tim's sign-in email in the one place marked below.
-- 3  The other records stamped 00:00 to 03:59 London time that still stand on that London date, COUNTED ONLY (137
--    never moves them; Claude decides after seeing these). Wind-down nights were already put on the night before by
--    their own rule (before 04:00), so they are counted only for completeness.
-- =============================================================================

-- 1 ---------------------------------------------------------------- the reviews 137 would move
select count(*) filter (where not clash) as would_move,
       count(*) filter (where clash) as would_clash
  from (
    select exists (select 1 from public.day_reviews e where e.user_id = r.user_id and e.local_date = r.local_date - 1) as clash
      from public.day_reviews r
     where extract(hour from (r.created_at at time zone 'Europe/London'))::integer < 4
       and r.local_date = (r.created_at at time zone 'Europe/London')::date
  ) x;

select p.first_name,
       r.id as review_id,
       r.status,
       to_char(r.created_at at time zone 'Europe/London', 'YYYY-MM-DD HH24:MI') as first_saved_london,
       r.local_date as stands_on,
       r.local_date - 1 as would_move_to,
       exists (select 1 from public.day_reviews e where e.user_id = r.user_id and e.local_date = r.local_date - 1) as clash,
       cardinality(r.tomorrow) as priorities_for_tomorrow
  from public.day_reviews r
  left join public.profiles p on p.id = r.user_id
 where extract(hour from (r.created_at at time zone 'Europe/London'))::integer < 4
   and r.local_date = (r.created_at at time zone 'Europe/London')::date
 order by r.created_at;

-- 2 ---------------------------------------------------------------- Tim's own rows (dates only)
select r.id as review_id, r.status,
       to_char(r.created_at at time zone 'Europe/London', 'YYYY-MM-DD HH24:MI') as first_saved_london,
       to_char(r.finished_at at time zone 'Europe/London', 'YYYY-MM-DD HH24:MI') as finished_london,
       r.local_date as stands_on
  from public.day_reviews r
  join auth.users u on u.id = r.user_id
 where u.email = 'TIM-SIGN-IN-EMAIL-HERE'          -- the one place to change
   and r.local_date >= date '2026-12-01'
 order by r.local_date;

-- 3 ---------------------------------------------------------------- the other records, counted only
select 'day_plans' as records, count(*) as stamped_small_hours_on_that_date from public.day_plans t
 where extract(hour from (t.created_at at time zone 'Europe/London'))::integer < 4 and t.local_date = (t.created_at at time zone 'Europe/London')::date
union all
select 'habit_logs', count(*) from public.habit_logs t
 where extract(hour from (t.created_at at time zone 'Europe/London'))::integer < 4 and t.local_date = (t.created_at at time zone 'Europe/London')::date
union all
select 'day_plan_habits', count(*) from public.day_plan_habits t
 where extract(hour from (t.created_at at time zone 'Europe/London'))::integer < 4 and t.local_date = (t.created_at at time zone 'Europe/London')::date
union all
select 'wins', count(*) from public.wins t
 where extract(hour from (t.created_at at time zone 'Europe/London'))::integer < 4 and t.local_date = (t.created_at at time zone 'Europe/London')::date
union all
select 'performance_evidence', count(*) from public.performance_evidence t
 where extract(hour from (t.created_at at time zone 'Europe/London'))::integer < 4 and t.local_date = (t.created_at at time zone 'Europe/London')::date
union all
select 'todos (created_on)', count(*) from public.todos t
 where extract(hour from (t.created_at at time zone 'Europe/London'))::integer < 4 and t.created_on = (t.created_at at time zone 'Europe/London')::date
union all
select 'todos (done_on, by updated_at)', count(*) from public.todos t
 where t.done_on is not null and extract(hour from (t.updated_at at time zone 'Europe/London'))::integer < 4 and t.done_on = (t.updated_at at time zone 'Europe/London')::date
union all
select 'recovery_recharge_answers', count(*) from public.recovery_recharge_answers t
 where extract(hour from (t.created_at at time zone 'Europe/London'))::integer < 4 and t.local_date = (t.created_at at time zone 'Europe/London')::date
union all
select 'emotional_control_checks', count(*) from public.emotional_control_checks t
 where extract(hour from (t.created_at at time zone 'Europe/London'))::integer < 4 and t.local_date = (t.created_at at time zone 'Europe/London')::date
union all
select 'wind_down_nights (already the night before)', count(*) from public.wind_down_nights t
 where extract(hour from (t.created_at at time zone 'Europe/London'))::integer < 4 and t.night = (t.created_at at time zone 'Europe/London')::date
union all
select 'wheel_of_life_checkins', count(*) from public.wheel_of_life_checkins t
 where extract(hour from (t.created_at at time zone 'Europe/London'))::integer < 4 and t.checkin_date = (t.created_at at time zone 'Europe/London')::date;

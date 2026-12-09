-- =============================================================================
-- 137_app_day.sql
-- The app's day rolls over at 04:00 London time, not midnight (Tim, 8 Dec 2026, 13:30; NEXT.md, the hotfix).
--
-- WHAT TIM SAW: his Daily review saved at about 00:30 on the night of Mon 7 Dec was stored against Tue 8 Dec, so all
-- of Tuesday Home said "Your day's done" and the Today card was empty. The rule: a day runs from 04:00 to 03:59
-- Europe/London, for everyone (a per-person zone is a later change, off until Tim says yes).
--
-- WHAT IT DOES
--   1  public.app_day(at timestamptz default now(), zone text default 'Europe/London'): the app's day an instant
--      belongs to, the zone's calendar date, or the day before when the zone's clock reads earlier than 04:00. The
--      twin of getAppDay in src/lib/time/appDay.js; the cut-off is public.app_day_rollover_hour() (4).
--   2  public.person_today(person) (032) is the app's day now: it read the person's saved zone (UTC when none) at
--      midnight, so the database's own "today" (freeze_week, make_sprint_summary, the week scores) agrees with the
--      pages. The argument is kept for the later per-person zone.
--   3  todos_record_move (028) records a move on the app's day, and todos.created_on's default is the app's day
--      (it was current_date, which is UTC on Supabase).
--   4  The one-off clean-up: every Daily review whose row was first saved (created_at) between 00:00 and 03:59 London
--      time, and which still stands on that London calendar date, moves to the day before. Its priorities for
--      tomorrow are the review's own `tomorrow` column and its Strategies hang on its id (day_review_strategies), so
--      they move with it; to-dos made from those priorities point at the review by id (todos.source_id), never by
--      date, so nothing is duplicated and the next morning's Daily plan (which reads the newest finished review before
--      its day) carries them. A review whose day before already has a review for that person is a CLASH: both rows
--      are left alone and listed by the check query at the end (dates and ids only, no review text).
--   It moves nothing else. Habit logs, day plans, wins and the other records stamped 00:00 to 03:59 are only counted,
--   by supabase/manual/app_day_counts.sql (read only), for Claude to decide.
--
-- SAFE TO RUN TWICE: a moved review no longer stands on its London calendar date, so a second run finds only the
-- clashes it left alone. Running it on live clears today's wrong "Your day's done" for Tim at once, before the code
-- merges (his review moves back to Mon 7 Dec).
--
-- Test: supabase/137_app_day_test.sql (137 CHECKS PASSED on the local stand-in; never on anything hosted).
-- Tim runs it on test, then on live himself, in the Supabase SQL Editor, after the read-only counts.
-- =============================================================================

-- 1 ------------------------------------------------------------------ the app's day
create or replace function public.app_day_rollover_hour()
returns integer
language sql
immutable
set search_path = ''
as $$ select 4 $$;

create or replace function public.app_day(p_at timestamptz default now(), p_zone text default 'Europe/London')
returns date
language plpgsql
stable
set search_path = ''
as $$
declare
  zone text := coalesce(nullif(p_zone, ''), 'Europe/London');
  wall timestamp;
begin
  if p_at is null then
    return null;
  end if;
  begin
    wall := p_at at time zone zone;
  exception when others then
    wall := p_at at time zone 'Europe/London';  -- an unknown zone falls back to London, as getAppDay does
  end;
  -- The wall clock's own date and hour, never hours taken off UTC.
  if extract(hour from wall)::integer < public.app_day_rollover_hour() then
    return wall::date - 1;
  end if;
  return wall::date;
end;
$$;
grant execute on function public.app_day_rollover_hour() to anon, authenticated;
grant execute on function public.app_day(timestamptz, text) to anon, authenticated;

-- 2 ------------------------------------------------------------------ the database's own today
create or replace function public.person_today(p_person uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  -- The app's day for everyone (137); p_person stays for a per-person zone later.
  select public.app_day(now());
$$;

-- 3 ------------------------------------------------------------------ a to-do's days
create or replace function public.todos_record_move()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  day date;
begin
  if (new.sprint_id, new.planned_week) is not distinct from (old.sprint_id, old.planned_week) then
    return new;
  end if;
  day := new.move_on;
  if day is null or day is not distinct from old.move_on then
    day := public.app_day(now());  -- the app's day (137), as the page records it
  end if;
  insert into public.todo_moves (todo_id, user_id, moved_on, from_sprint_id, from_week, to_sprint_id, to_week)
  values (new.id, new.user_id, day, old.sprint_id, old.planned_week, new.sprint_id, new.planned_week);
  return new;
end;
$$;
revoke all on function public.todos_record_move() from public, anon, authenticated;

alter table public.todos alter column created_on set default public.app_day(now());

-- 4 ------------------------------------------------------------------ the one-off clean-up
-- Reviews first saved 00:00 to 03:59 London that still stand on that London date, oldest day first (so a person with
-- two such nights in a row has both moved), each moved only when the day before has no review of theirs.
create or replace function public.app_day_fix_reviews(out moved integer, out clashes integer)
language plpgsql
security definer
set search_path = ''
as $fix$
declare
  r record;
begin
  moved := 0;
  clashes := 0;
  for r in
    select d.id, d.user_id, d.local_date
      from public.day_reviews d
     where extract(hour from (d.created_at at time zone 'Europe/London'))::integer < public.app_day_rollover_hour()
       and d.local_date = (d.created_at at time zone 'Europe/London')::date
     order by d.local_date, d.created_at
  loop
    if exists (select 1 from public.day_reviews e where e.user_id = r.user_id and e.local_date = r.local_date - 1) then
      clashes := clashes + 1;  -- left alone, listed by the check below
    else
      begin
        update public.day_reviews set local_date = r.local_date - 1 where id = r.id;
        moved := moved + 1;
      exception when check_violation or unique_violation then
        -- An older row that a later check (039's 300 characters, added not valid) refuses: left alone and said.
        raise notice '137: review % left alone (%)', r.id, sqlerrm;
      end;
    end if;
  end loop;
  raise notice '137: % Daily review(s) moved to the day before, % clash(es) left alone', moved, clashes;
end;
$fix$;
-- The database owner's alone (the SQL Editor); nobody signed in or out can run it.
revoke all on function public.app_day_fix_reviews() from public, anon, authenticated;

select * from public.app_day_fix_reviews();

select public.record_migration(137, '137_app_day');

-- THE CHECK (read only): what is still standing on its small-hours date after the move. Every row here is a CLASH
-- (the day before already had a review for that person), left alone on purpose. Dates and ids only.
select r.id as review_id,
       r.user_id,
       to_char(r.created_at at time zone 'Europe/London', 'YYYY-MM-DD HH24:MI') as first_saved_london,
       r.local_date as stands_on,
       (select e.id from public.day_reviews e where e.user_id = r.user_id and e.local_date = r.local_date - 1 and e.id <> r.id) as clashes_with,
       r.local_date - 1 as clash_day
  from public.day_reviews r
 where extract(hour from (r.created_at at time zone 'Europe/London'))::integer < public.app_day_rollover_hour()
   and r.local_date = (r.created_at at time zone 'Europe/London')::date
 order by r.created_at;

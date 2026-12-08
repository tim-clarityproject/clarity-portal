-- =============================================================================
-- 105: a client's to-do keeps the day and time it was planned for (R3, the refine loop's cycle 4; 7 Dec 2026).
--
-- The Meeting planner, Pre-mortem and Pressure plan end on "what, and when?", and their answer becomes a to-do in
-- that day's sprint week (TT, cycle 2). Tim's real case is a to-do with a date and a time (working rule 6), and until
-- now the to-do kept only its week: the day and time were lost on the way. Two columns, as the coach's own to-dos
-- have them (coach_todos.planned_on and planned_time, 052):
--   planned_on    the person's own day for it ('YYYY-MM-DD' on their own calendar), or null
--   planned_time  its time of day on their own clock, or null; never without a day
-- Both are the person's wall clock, with no zone, as a Todoist to-do's are: the client's own day and time wherever
-- they are (time-zones.md rule 7). Nothing reads them for a score: the week (planned_week) still decides where a
-- to-do counts (M2), so no score changes. The rules on todos are unchanged (a person reads and writes only their own).
-- Safe to run twice. Needs 028.
-- Tests: supabase/105_todo_day_and_time_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.todos') is null then
    raise exception '105 needs 028 first.';
  end if;
end
$$;

alter table public.todos add column if not exists planned_on date;
alter table public.todos add column if not exists planned_time time;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'todos_time_needs_day_105') then
    alter table public.todos add constraint todos_time_needs_day_105 check (planned_time is null or planned_on is not null);
  end if;
end
$$;

comment on column public.todos.planned_on is
  'The person''s own day for the to-do (their calendar), or null. Set by a tool''s commit step (105).';
comment on column public.todos.planned_time is
  'The to-do''s time of day on the person''s own clock (no zone), or null; never without planned_on (105).';

select public.record_migration(105, '105_todo_day_and_time');

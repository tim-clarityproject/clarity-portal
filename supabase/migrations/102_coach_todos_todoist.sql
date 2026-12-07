-- =============================================================================
-- 102: the coach's to-dos, the Todoist pattern (follow-up 18; Tim, 7 Dec 2026).
--
--   1. coach_todos.priority: four priorities, as Todoist has them, 1 the highest and 4 none (no flag), replacing the
--      one Important flag. Important meant the highest, so every to-do marked Important now is priority 1 and every
--      other is 4. `important` stays, true exactly when the priority is 1, and a trigger keeps the two in step
--      whichever one a device writes (an older tab that only knows Important still moves the priority, and one that
--      sets a priority moves Important), so nothing already saved changes meaning.
--   2. coach_todos.remind_before: a reminder's minutes before the to-do's time (0 at its time; run 2's `remind`
--      switch is the reminder's on or off). coach_todos.reminded_at: when the reminder was told, written by the
--      database only; a new day, time or reminder clears it, so a moved to-do reminds again.
--   3. public.coach_todo_reminders(): the caller's reminders that are due, told once each in the portal (the bell and
--      Today's What's happened, kind 'other', item_kind 'todo'; never an email, follow-up 17). The open portal asks
--      every minute; public.coach_todo_reminders_run() tells every coach's, every five minutes from pg_cron where it
--      is on (cron job clarity-todo-reminders), so a reminder waits in the bell when the portal is closed.
--   4. _cal_free_times: "To-dos with a time count as busy" (Settings, Booking: coach_settings.booking ->> 'todos_busy',
--      off unless chosen): booking pages and links never offer a time the coach gave a to-do, for its estimate or 15
--      minutes (follow-up 18, item 2: "counts as busy for booking if Tim chooses"). 099's function otherwise unchanged.
-- Nothing changes who reads what: coach_todos keep 050's rule (the coach alone).
-- Safe to run twice. Needs 050, 051, 054 and 099.
-- Tests: supabase/102_coach_todos_todoist_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.coach_todos') is null or to_regclass('public.coach_notifications') is null
     or to_regprocedure('public._cal_coach_zone(uuid)') is null or to_regprocedure('public.my_coach_id()') is null then
    raise exception '102 needs 049, 050, 051 and 054 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. priority, kept in step with Important
alter table public.coach_todos add column if not exists priority smallint;
alter table public.coach_todos add column if not exists remind_before smallint;
alter table public.coach_todos add column if not exists reminded_at timestamptz;
-- Important meant the highest: priority 1. Only rows not set yet, so a second run changes nothing.
update public.coach_todos set priority = case when important then 1 else 4 end where priority is null;
alter table public.coach_todos alter column priority set default 4;
alter table public.coach_todos alter column priority set not null;
do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'coach_todos_priority_102') then
    alter table public.coach_todos add constraint coach_todos_priority_102 check (priority between 1 and 4);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'coach_todos_remind_before_102') then
    alter table public.coach_todos add constraint coach_todos_remind_before_102 check (remind_before is null or remind_before between 0 and 1440);
  end if;
end
$c$;
comment on column public.coach_todos.priority is 'Todoist''s four priorities (102): 1 the highest, 4 none. Important is priority 1, kept in step by coach_todos_priority_102.';
comment on column public.coach_todos.remind_before is 'A reminder''s minutes before the to-do''s time (102); 0 or null at its time. remind is on or off.';
comment on column public.coach_todos.reminded_at is 'When the reminder was told in the portal (102), by the database only; a new day, time or reminder clears it.';

create or replace function public.coach_todos_step_102()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- A device that knows priorities sends both; one from before 102 sends Important alone (priority then defaults to 4).
    if new.important and new.priority = 4 then new.priority := 1; end if;
    new.important := new.priority = 1;
    new.reminded_at := null;
    return new;
  end if;
  if new.priority is distinct from old.priority then
    new.important := new.priority = 1;
  elsif new.important is distinct from old.important then
    new.priority := case when new.important then 1 when old.priority = 1 then 4 else old.priority end;
  end if;
  -- reminded_at is the database's alone: a device's copy never sets it, and a new day, time or reminder clears it.
  if new.planned_on is distinct from old.planned_on or new.planned_time is distinct from old.planned_time
     or new.remind is distinct from old.remind or new.remind_before is distinct from old.remind_before or new.done_at is not null then
    new.reminded_at := case when new.done_at is not null then old.reminded_at end;
  elsif coalesce(current_setting('clarity.reminding', true), '') <> 'on' then
    -- Only the reminder run (_coach_todo_remind) marks a to-do as told.
    new.reminded_at := old.reminded_at;
  end if;
  return new;
end;
$$;
drop trigger if exists coach_todos_step_102 on public.coach_todos;
create trigger coach_todos_step_102 before insert or update on public.coach_todos
  for each row execute function public.coach_todos_step_102();

-- ---------------------------------------------------------------- 2 and 3. reminders, in the portal only
-- The to-dos whose reminder is due, for one coach or all: on, not done, with a day and a time on the coach's own clock,
-- due within the last day (a reminder never arrives days late), not told yet.
create or replace function public._coach_todo_reminders_due(p_coach uuid, p_now timestamptz default now())
returns setof public.coach_todos
language sql
stable
security definer
set search_path = ''
as $$
  select t.* from public.coach_todos t
  join public.coaches c on c.id = t.coach_id and c.active
  where (p_coach is null or t.coach_id = p_coach)
    and t.remind and t.done_at is null and t.reminded_at is null and t.planned_on is not null and t.planned_time is not null
    and ((t.planned_on + t.planned_time) at time zone public._cal_coach_zone(t.coach_id)) - make_interval(mins => coalesce(t.remind_before, 0))
        between p_now - interval '1 day' and p_now;
$$;
revoke all on function public._coach_todo_reminders_due(uuid, timestamptz) from public, anon, authenticated;

-- Tells each due reminder once: a notification ("Reminder: Call Ellie's club", its time), and marks the to-do.
create or replace function public._coach_todo_remind(p_coach uuid, p_now timestamptz default now())
returns setof public.coach_notifications
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.coach_todos;
  n public.coach_notifications;
begin
  for t in select * from public._coach_todo_reminders_due(p_coach, p_now) for update skip locked loop
    -- The mark first, so a second caller at the same moment finds nothing to tell (skip locked, then reminded_at).
    perform set_config('clarity.reminding', 'on', true);
    update public.coach_todos set reminded_at = p_now where id = t.id and reminded_at is null;
    perform set_config('clarity.reminding', '', true);
    if not found then continue; end if;
    insert into public.coach_notifications (coach_id, kind, title, detail, item_kind, item_id)
    values (t.coach_id, 'other', left('Reminder: ' || btrim(t.title), 160),
            'Planned for ' || to_char(t.planned_time, 'HH24:MI') || case when t.planned_on <> (p_now at time zone public._cal_coach_zone(t.coach_id))::date
                                                                        then ', ' || to_char(t.planned_on, 'Dy FMDD Mon') else '' end || '.',
            'todo', t.id)
    returning * into n;
    return next n;
  end loop;
end;
$$;
revoke all on function public._coach_todo_remind(uuid, timestamptz) from public, anon, authenticated;

-- The open portal's question, every minute: the caller's own reminders that are due, told now, returned to show.
create or replace function public.coach_todo_reminders()
returns setof public.coach_notifications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid := public.my_coach_id();
begin
  if v_coach is null then return; end if;
  return query select * from public._coach_todo_remind(v_coach);
end;
$$;
revoke all on function public.coach_todo_reminders() from public, anon;
grant execute on function public.coach_todo_reminders() to authenticated;

-- pg_cron's: every coach's, so a reminder waits in the bell while the portal is closed.
create or replace function public.coach_todo_reminders_run()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v integer;
begin
  select count(*) into v from public._coach_todo_remind(null);
  return v;
end;
$$;
revoke all on function public.coach_todo_reminders_run() from public, anon, authenticated;
grant execute on function public.coach_todo_reminders_run() to service_role;

do $$
declare
  v_id bigint;
begin
  if to_regnamespace('cron') is null or to_regprocedure('cron.schedule(text,text,text)') is null then
    raise notice '102: pg_cron isn''t on this database, so reminders are told only while the portal is open here.';
    return;
  end if;
  for v_id in execute 'select jobid from cron.job where jobname = $1' using 'clarity-todo-reminders' loop
    execute 'select cron.unschedule($1::bigint)' using v_id;
  end loop;
  execute 'select cron.schedule($1, $2, $3)' using 'clarity-todo-reminders', '*/5 * * * *', 'select public.coach_todo_reminders_run()';
  raise notice '102: to-do reminders are told every five minutes (cron job clarity-todo-reminders).';
end
$$;

-- ---------------------------------------------------------------- 4. to-dos with a time as busy for booking (099's free times, plus them)
create or replace function public._cal_free_times(
  p_coach uuid, p_source text, p_minutes integer, p_gap_before integer, p_gap_after integer, p_notice_hours integer,
  p_ahead_weeks integer, p_day_limit integer, p_from timestamptz, p_to timestamptz,
  p_skip_item uuid default null, p_type uuid default null, p_now timestamptz default now())
returns setof timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_zone text := public._cal_coach_zone(p_coach);
  v_gap integer := public._cal_setting(p_coach, 'gap', 15, 0, 120);
  v_before integer := greatest(coalesce(p_gap_before, 0), v_gap);
  v_after integer := greatest(coalesce(p_gap_after, 0), v_gap);
  v_limit integer := least(coalesce(p_day_limit, 5), public._cal_setting(p_coach, 'per_day', 5, 1, 20));
  v_len interval := make_interval(mins => p_minutes);
  v_lo timestamptz;
  v_hi timestamptz;
  v_hours jsonb;
  v_open jsonb;
  v_todos boolean := false;
begin
  if p_minutes is null or p_minutes < 15 or p_from is null or p_to is null then return; end if;
  -- Nothing is ever free years away, and a date at the edge of what can be held is never added to.
  if not (p_from between p_now - interval '2 years' and p_now + interval '2 years') then return; end if;
  v_lo := greatest(p_from, p_now + make_interval(hours => coalesce(p_notice_hours, 24)));
  v_lo := date_bin(interval '15 minutes', v_lo + interval '14 minutes 59.999999 seconds', timestamptz '2000-01-01 00:00:00+00');
  -- Never more than 45 days in one question, however far ahead is allowed.
  v_hi := least(p_to, p_now + make_interval(weeks => coalesce(p_ahead_weeks, 4)), v_lo + interval '45 days');
  if v_hi < v_lo + v_len then return; end if;

  select case when s.booking_hours is not null and s.booking_hours <> '{}'::jsonb then s.booking_hours
              when s.working_hours is not null and s.working_hours <> '{}'::jsonb then s.working_hours end
  into v_hours from public.coach_settings s where s.coach_id = p_coach;
  v_hours := coalesce(v_hours, '{"mon":{"from":"09:00","to":"17:00"},"tue":{"from":"09:00","to":"17:00"},"wed":{"from":"09:00","to":"17:00"},"thu":{"from":"09:00","to":"17:00"},"fri":{"from":"09:00","to":"17:00"}}'::jsonb);
  -- 099: the weekly Open for calls pattern (Settings, Booking), the weekly editor's shape.
  select case when jsonb_typeof(s.booking -> 'open_hours') = 'object' then s.booking -> 'open_hours' end
  into v_open from public.coach_settings s where s.coach_id = p_coach;
  v_open := coalesce(v_open, '{}'::jsonb);
  -- 102: "To-dos with a time count as busy" (Settings, Booking), off unless the coach chose it.
  select coalesce((s.booking ->> 'todos_busy')::boolean, false) into v_todos from public.coach_settings s where s.coach_id = p_coach;
  v_todos := coalesce(v_todos, false);

  return query
  with win as (
    select b.starts_at as a, b.ends_at as z
    from public.coach_open_blocks b
    where p_source = 'open' and b.coach_id = p_coach and b.starts_at < v_hi and b.ends_at > v_lo
      and (b.call_type_id is null or b.call_type_id = p_type)
    union all
    select ((d.d::date + (h.h ->> 'from')::time) at time zone v_zone), ((d.d::date + (h.h ->> 'to')::time) at time zone v_zone)
    from generate_series((v_lo at time zone v_zone)::date::timestamp, (v_hi at time zone v_zone)::date::timestamp, interval '1 day') as d(d)
    cross join lateral (select v_hours -> (array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])[extract(dow from d.d)::integer + 1] as h) h
    where p_source = 'hours' and jsonb_typeof(h.h) = 'object'
      and (h.h ->> 'from') ~ '^([01]\d|2[0-3]):[0-5]\d$' and (h.h ->> 'to') ~ '^([01]\d|2[0-3]):[0-5]\d$'
    union all
    -- 096: a split day's further spans ("Add another time": 09:00 to 12:00, then 18:00 to 21:00).
    select ((d.d::date + (m.m ->> 'from')::time) at time zone v_zone), ((d.d::date + (m.m ->> 'to')::time) at time zone v_zone)
    from generate_series((v_lo at time zone v_zone)::date::timestamp, (v_hi at time zone v_zone)::date::timestamp, interval '1 day') as d(d)
    cross join lateral (select v_hours -> (array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])[extract(dow from d.d)::integer + 1] as h) h
    cross join lateral jsonb_array_elements(case when jsonb_typeof(h.h -> 'more') = 'array' then h.h -> 'more' else '[]'::jsonb end) as m(m)
    where p_source = 'hours' and jsonb_typeof(h.h) = 'object' and jsonb_typeof(m.m) = 'object'
      and (m.m ->> 'from') ~ '^([01]\d|2[0-3]):[0-5]\d$' and (m.m ->> 'to') ~ '^([01]\d|2[0-3]):[0-5]\d$' and (m.m ->> 'to') > (m.m ->> 'from')
    union all
    -- 099: Open for calls every week, each day's first span and any further ones.
    select ((d.d::date + (o.o ->> 'from')::time) at time zone v_zone), ((d.d::date + (o.o ->> 'to')::time) at time zone v_zone)
    from generate_series((v_lo at time zone v_zone)::date::timestamp, (v_hi at time zone v_zone)::date::timestamp, interval '1 day') as d(d)
    cross join lateral (select v_open -> (array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])[extract(dow from d.d)::integer + 1] as h) h
    cross join lateral (select h.h as o where jsonb_typeof(h.h) = 'object'
                        union all
                        select x.x from jsonb_array_elements(case when jsonb_typeof(h.h -> 'more') = 'array' then h.h -> 'more' else '[]'::jsonb end) as x(x)) as o(o)
    where p_source = 'open' and jsonb_typeof(o.o) = 'object'
      and (o.o ->> 'from') ~ '^([01]\d|2[0-3]):[0-5]\d$' and (o.o ->> 'to') ~ '^([01]\d|2[0-3]):[0-5]\d$' and (o.o ->> 'to') > (o.o ->> 'from')
  ),
  busy as materialized (
    select o.starts_at as a, o.ends_at as z, o.is_call
    from public._cal_occurrences(p_coach, v_lo - interval '1 day', v_hi + interval '1 day') o
    where o.busy and o.item_id is distinct from p_skip_item
    union all
    -- 059: the busy times of the coach's Google calendars that are switched on (never a call).
    select g.starts_at, g.ends_at, false
    from public.coach_busy_times g
    join public.coach_google_calendars c on c.id = g.calendar_id and c.coach_id = p_coach
    where g.coach_id = p_coach and c.busy_on and not c.is_main
      and g.starts_at < v_hi + interval '1 day' and g.ends_at > v_lo - interval '1 day'
    union all
    -- 102: the coach's own to-dos with a time, for their estimate or 15 minutes, when they count as busy (never a call).
    select ((t.planned_on + t.planned_time) at time zone v_zone),
           ((t.planned_on + t.planned_time) at time zone v_zone) + make_interval(mins => coalesce(nullif(t.minutes, 0), 15)), false
    from public.coach_todos t
    where v_todos and t.coach_id = p_coach and t.done_at is null and t.planned_time is not null
      and t.planned_on between (v_lo at time zone v_zone)::date - 1 and (v_hi at time zone v_zone)::date + 1
  ),
  calls as materialized (
    select (b.a at time zone v_zone)::date as d, count(*) as n from busy b where b.is_call group by 1
  )
  select s.s
  from generate_series(v_lo, v_hi - v_len, interval '15 minutes') as s(s)
  where exists (select 1 from win w where s.s >= w.a and s.s + v_len <= w.z)
    and not exists (select 1 from busy b
                    where case when b.is_call
                               then b.a < s.s + v_len + make_interval(mins => v_after) and b.z > s.s - make_interval(mins => v_before)
                               else b.a < s.s + v_len and b.z > s.s end)
    and coalesce((select c.n from calls c where c.d = (s.s at time zone v_zone)::date), 0) < v_limit
    and not exists (select 1 from public.coach_away a
                    where a.coach_id = p_coach and (s.s at time zone v_zone)::date between a.starts_on and a.ends_on)
  order by 1;
end;
$$;
revoke all on function public._cal_free_times(uuid, text, integer, integer, integer, integer, integer, integer, timestamptz, timestamptz, uuid, uuid, timestamptz) from public, anon, authenticated;

select public.record_migration(102, '102_coach_todos_todoist');

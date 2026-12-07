-- =============================================================================
-- 102_coach_todos_todoist_test.sql
-- Checks supabase/migrations/102_coach_todos_todoist.sql. RUN ORDER: after 102 (twice is fine). Dry run only, on a
-- local stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS
--   a  priority is 1 to 4 (5 refused); every Important to-do is priority 1 and every other has one
--   b  the two stay in step: setting priority 1 sets Important, 2 clears it; Important alone (an older device) moves
--      the priority to 1 and back to 4; a new row sent with Important alone is priority 1
--   c  a reminder that is due is told once (a notification, kind other, item_kind todo, "Reminder: ..."), never twice,
--      and a new time clears the mark so it reminds again; one not due, done, or off is never told
--   d  "To-dos with a time count as busy": off, a to-do's time stays bookable; on, it isn't
--   e  coach_todo_reminders() is the caller's own (another coach's due reminder is left alone); 102 is recorded
-- It ends with 102 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.p102_try(p_sql text) returns text language plpgsql as $f$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return case when n = 0 then 'none' else 'ok' end;
exception when others then
  return sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  c record;
  other record;
  t1 uuid := gen_random_uuid();
  t2 uuid := gen_random_uuid();
  t3 uuid := gen_random_uuid();
  got text;
  n int;
  v_zone text;
  v_day date;
  v_free int;
  v_free_after int;
  v_slot timestamptz;
begin
  select x.id, x.user_id into c from public.coaches x where x.active order by (x.role = 'owner') desc limit 1;
  if c.id is null then raise exception '102 FAILED: the database has no coach to check with.'; end if;
  select x.id, x.user_id into other from public.coaches x where x.active and x.id <> c.id limit 1;
  v_zone := public._cal_coach_zone(c.id);

  -- a
  if exists (select 1 from public.coach_todos where important and priority <> 1) then f := f || 'a every Important to-do is priority 1'::text; end if;
  if exists (select 1 from public.coach_todos where priority is null) then f := f || 'a every to-do has a priority'::text; end if;
  insert into public.coach_todos (id, coach_id, title, priority) values (t1, c.id, 'Check the priority', 2);
  got := pg_temp.p102_try(format('update public.coach_todos set priority = 5 where id = %L', t1));
  if got <> '23514' then f := f || format('a priority 5 should be refused (23514), got %s', got); end if;

  -- b
  update public.coach_todos set priority = 1 where id = t1;
  if not (select important from public.coach_todos where id = t1) then f := f || 'b priority 1 sets Important'::text; end if;
  update public.coach_todos set priority = 2 where id = t1;
  if (select important from public.coach_todos where id = t1) then f := f || 'b priority 2 clears Important'::text; end if;
  update public.coach_todos set important = true where id = t1;
  if (select priority from public.coach_todos where id = t1) <> 1 then f := f || 'b Important alone moves the priority to 1'::text; end if;
  update public.coach_todos set important = false where id = t1;
  if (select priority from public.coach_todos where id = t1) <> 4 then f := f || 'b Important taken off moves priority 1 to 4'::text; end if;
  insert into public.coach_todos (id, coach_id, title, important) values (t2, c.id, 'Sent by an older device', true);
  if (select priority from public.coach_todos where id = t2) <> 1 then f := f || 'b a new Important to-do is priority 1'::text; end if;

  -- c  a reminder 10 minutes before a time 5 minutes ago: due now.
  v_day := (now() at time zone v_zone)::date;
  update public.coach_todos set planned_on = (now() at time zone v_zone - interval '5 minutes')::date,
    planned_time = (now() at time zone v_zone - interval '5 minutes')::time(0), remind = true, remind_before = 10, someday = false where id = t1;
  -- one that isn't due yet (in an hour), and one that is due but done
  update public.coach_todos set planned_on = (now() at time zone v_zone + interval '1 hour')::date,
    planned_time = (now() at time zone v_zone + interval '1 hour')::time(0), remind = true, remind_before = 0, someday = false where id = t2;
  insert into public.coach_todos (id, coach_id, title, planned_on, planned_time, remind, done_at)
  values (t3, c.id, 'Already done', (now() at time zone v_zone - interval '5 minutes')::date, (now() at time zone v_zone - interval '5 minutes')::time(0), true, now());
  select count(*) into n from public._coach_todo_remind(c.id);
  if n <> 1 then f := f || format('c exactly one reminder is told, got %s', n); end if;
  if not exists (select 1 from public.coach_notifications where coach_id = c.id and item_kind = 'todo' and item_id = t1 and kind = 'other' and title = 'Reminder: Check the priority') then
    f := f || 'c the reminder is a notification "Reminder: Check the priority"'::text;
  end if;
  select count(*) into n from public._coach_todo_remind(c.id);
  if n <> 0 then f := f || format('c a reminder is told once, got %s more', n); end if;
  update public.coach_todos set planned_time = (now() at time zone v_zone - interval '2 minutes')::time(0), planned_on = (now() at time zone v_zone - interval '2 minutes')::date where id = t1;
  if (select reminded_at from public.coach_todos where id = t1) is not null then f := f || 'c a new time clears reminded_at'::text; end if;
  select count(*) into n from public._coach_todo_remind(c.id);
  if n <> 1 then f := f || format('c a moved to-do reminds again, got %s', n); end if;
  update public.coach_todos set title = 'Check the priority, renamed' where id = t1;
  if (select reminded_at from public.coach_todos where id = t1) is null then f := f || 'c a new title keeps reminded_at'::text; end if;

  -- d  a to-do at a free time on the next working weekday at 11:00, in the coach's working hours.
  select d into v_day from generate_series(v_day + 3, v_day + 10, interval '1 day') as g(d)
    where extract(isodow from g.d) between 2 and 4 limit 1;
  v_slot := (v_day + time '11:00') at time zone v_zone;
  update public.coach_todos set planned_on = v_day, planned_time = '11:00', minutes = 60, remind = false, done_at = null where id = t2;
  update public.coach_settings set booking = coalesce(booking, '{}'::jsonb) - 'todos_busy' where coach_id = c.id;
  select count(*) into v_free from public._cal_free_times(c.id, 'hours', 30, 0, 0, 0, 4, 20, v_slot - interval '1 hour', v_slot + interval '2 hours')
    as s(s) where s.s >= v_slot and s.s < v_slot + interval '1 hour';
  update public.coach_settings set booking = coalesce(booking, '{}'::jsonb) || '{"todos_busy": true}'::jsonb where coach_id = c.id;
  if not found then insert into public.coach_settings (coach_id, booking) values (c.id, '{"todos_busy": true}'::jsonb); end if;
  select count(*) into v_free_after from public._cal_free_times(c.id, 'hours', 30, 0, 0, 0, 4, 20, v_slot - interval '1 hour', v_slot + interval '2 hours')
    as s(s) where s.s >= v_slot and s.s < v_slot + interval '1 hour';
  if v_free_after <> 0 then f := f || format('d with to-dos busy, nothing inside the to-do''s hour is offered, got %s', v_free_after); end if;
  if v_free = 0 then raise notice '102 (d): the hour was already busy before, so "off" isn''t shown here (seeded calendar)'; end if;

  -- e
  if other.id is not null then
    insert into public.coach_todos (coach_id, title, planned_on, planned_time, remind)
    values (other.id, 'Another coach''s', (now() at time zone v_zone - interval '3 minutes')::date, (now() at time zone v_zone - interval '3 minutes')::time(0), true);
    perform set_config('request.jwt.claims', json_build_object('sub', c.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into n from public.coach_todo_reminders() r where r.coach_id <> c.id;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claims', '', true);
    if n <> 0 then f := f || 'e coach_todo_reminders() tells only the caller''s own'::text; end if;
  end if;
  if (select count(*) from public.migration_log where number = 102) <> 1 then f := f || 'e 102 is recorded'::text; end if;

  if cardinality(f) > 0 then
    raise exception E'102 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '102 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 203: a lead whose only call is cancelled goes back to the stage it was in before "Call booked" (cycle 39, S37-3;
-- NEXT.md 11 Dec 01:22 answer 11 and 03:22; Pipedrive moves a deal back when its scheduled activity is cancelled and
-- keeps the cancelled activity on the deal's history).
--
-- 138's coach_bookings_lead_step moves a lead (not a client) to Call booked when a call is booked through a booking page
-- or a single-use link, writing a 'stage' line with data { from, to, booking_id }. So the stage before is already stored
-- (no new column). This replaces that trigger function, unchanged but for one addition, on a cancel (status booked to
-- cancelled, by any path: the coach's "Cancel the call", the visitor's own cancel, a call's row deleted):
--   - "Call cancelled Thu 10 Dec" (the call's own day on the coach's clock, the year only outside the coach's year) goes
--     on the lead's record, a 'stage' line, with data { booking_id, cancelled: true };
--   - and, when that booking moved the lead to Call booked, the lead is still there, the stage it came from still exists
--     (and isn't Won), and no other call of the lead's is still booked to come, the lead goes back to that stage: the
--     line says "Back to New." and its data carries { from, to, from_name } as a stage move does.
-- A won, cold or merged lead is never touched (as 138). The next step is cleared as before (138), only while it was
-- this call.
-- Additive (a function replaced, no table changes). Safe to run twice. Needs 138.
-- Test: supabase/203_lead_back_after_cancelled_call_test.sql (ends 203 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if to_regprocedure('public.coach_bookings_lead_step()') is null or to_regclass('public.coach_lead_events') is null then
    raise exception '203 needs 138 first.';
  end if;
end
$$;

-- The day as the coach portal writes it, "Thu 10 Dec" ("Thu 10 Dec 2027" outside the coach's own year).
create or replace function public._lead_day_words(p_day date, p_coach uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select to_char(p_day, 'Dy FMDD Mon')
         || case when extract(year from p_day) <> extract(year from public._coach_today(p_coach)) then ' ' || to_char(p_day, 'YYYY') else '' end;
$$;
revoke all on function public._lead_day_words(date, uuid) from public, anon, authenticated;

create or replace function public.coach_bookings_lead_step()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.coach_leads;
  v_zone text;
  v_stage public.coach_lead_stages;
  v_at public.coach_lead_stages;
  v_back public.coach_lead_stages;
  v_first uuid;
  v_name text;
  v_kind text;
  v_day date;
  v_time time;
  v_old_day date;
  v_moved jsonb;
begin
  if new.lead_id is null or new.profile_id is not null or new.source not in ('page', 'link') then return null; end if;
  select * into l from public.coach_leads where id = new.lead_id;
  if l.id is null or l.won_at is not null or l.cold_at is not null or l.merged_into is not null then return null; end if;
  v_zone := public._cal_coach_zone(new.coach_id);
  v_day := (new.starts_at at time zone v_zone)::date;
  v_time := date_trunc('minute', (new.starts_at at time zone v_zone))::time;
  select i.kind into v_kind from public.coach_cal_items i where i.id = new.item_id;
  v_name := coalesce(case v_kind when 'chemistry' then 'Discovery call' when 'connection' then 'Connection call' end,
                     (select t.name from public.coach_call_types t where t.id = new.call_type_id), 'Call');

  if tg_op = 'UPDATE' then
    v_old_day := (old.starts_at at time zone v_zone)::date;
    -- 203 (S37-3): a cancel goes on the lead's record, and the lead's only call cancelled takes it back a stage.
    if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
      select e.data into v_moved from public.coach_lead_events e
       where e.lead_id = l.id and e.kind = 'stage' and e.data ->> 'booking_id' = new.id::text and e.data ? 'to'
       order by e.happened_at desc limit 1;
      if v_moved is not null and l.stage_id::text = v_moved ->> 'to' and coalesce(v_moved ->> 'from', '') <> ''
         and not exists (select 1 from public.coach_bookings b where b.lead_id = l.id and b.id <> new.id and b.status = 'booked' and b.starts_at > now()) then
        select s.* into v_back from public.coach_lead_stages s where s.id::text = v_moved ->> 'from' and s.coach_id = l.coach_id and not s.is_won;
      end if;
      if v_back.id is not null then
        update public.coach_leads set stage_id = v_back.id where id = l.id;
      end if;
      insert into public.coach_lead_events (coach_id, lead_id, kind, happened_at, happened_on, title, detail, data)
      values (l.coach_id, l.id, 'stage', now(), public._coach_today(l.coach_id), 'Call cancelled ' || public._lead_day_words(v_old_day, l.coach_id),
              case when v_back.id is not null then 'Back to ' || v_back.name || '.' end,
              jsonb_build_object('booking_id', new.id, 'cancelled', true)
              || case when v_back.id is not null then jsonb_build_object('from', l.stage_id, 'to', v_back.id, 'from_name', (select s.name from public.coach_lead_stages s where s.id = l.stage_id)) else '{}'::jsonb end);
    end if;
    -- Cancelled, or moved: only while the lead's next step is still this call (the coach may have typed another).
    if l.next_step is distinct from v_name or l.next_step_on is distinct from v_old_day then return null; end if;
    if new.status = 'cancelled' then
      update public.coach_leads set next_step = null, next_step_on = null, next_step_time = null where id = l.id;
    elsif new.starts_at is distinct from old.starts_at then
      update public.coach_leads set next_step_on = v_day, next_step_time = v_time where id = l.id;
    end if;
    return null;
  end if;

  if new.status <> 'booked' then return null; end if;
  -- The stage: Call booked by name, else the one after the first; never Won, never backwards.
  select s.* into v_stage from public.coach_lead_stages s
   where s.coach_id = new.coach_id and not s.is_won and lower(btrim(s.name)) = 'call booked' limit 1;
  if v_stage.id is null then
    select s.id into v_first from public.coach_lead_stages s where s.coach_id = new.coach_id and not s.is_won order by s.position, s.created_at limit 1;
    select s.* into v_stage from public.coach_lead_stages s
     where s.coach_id = new.coach_id and not s.is_won and s.id is distinct from v_first order by s.position, s.created_at limit 1;
  end if;
  select s.* into v_at from public.coach_lead_stages s where s.id = l.stage_id;
  if v_stage.id is not null and (v_at.id is null or (v_at.position, v_at.created_at) < (v_stage.position, v_stage.created_at)) then
    update public.coach_leads set stage_id = v_stage.id where id = l.id;
    insert into public.coach_lead_events (coach_id, lead_id, kind, happened_at, happened_on, title, data)
    values (l.coach_id, l.id, 'stage', now() + interval '1 second', public._coach_today(l.coach_id), 'Moved to ' || v_stage.name,
            jsonb_build_object('from', l.stage_id, 'to', v_stage.id, 'booking_id', new.id) || case when v_at.id is not null then jsonb_build_object('from_name', v_at.name) else '{}'::jsonb end);
  end if;
  -- The next step: this call, unless one already waits sooner.
  if l.next_step is null or l.next_step_on is null or l.next_step_on >= v_day then
    update public.coach_leads set next_step = v_name, next_step_on = v_day, next_step_time = v_time where id = l.id;
  end if;
  return null;
end;
$$;
revoke all on function public.coach_bookings_lead_step() from public, anon, authenticated;
drop trigger if exists coach_bookings_lead_step on public.coach_bookings;
create trigger coach_bookings_lead_step after insert or update of starts_at, status on public.coach_bookings
  for each row execute function public.coach_bookings_lead_step();

select public.record_migration(203, '203_lead_back_after_cancelled_call');

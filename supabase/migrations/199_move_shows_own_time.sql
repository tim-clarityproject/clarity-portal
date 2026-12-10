-- =============================================================================
-- 199: a client's Move offers the session's own day and time (cycle 37, B512; Google Calendar offers an event's own
-- slot when you move it, and Calendly's reschedule does the same).
--
-- My coaching's Move asked my_booking_times() (195's) for the times it could offer. That counted the session being moved
-- as busy, so its own time (and, with the coach's gap round calls and Settings' calls a day, the times round it or its
-- whole day) was greyed out in the Move month. The one-click session link's times (link_times) already leave the
-- session's own call out (_cal_free_times' p_skip_item), as my_session_move() does when it checks the new time.
--
--   my_move_times(p_session, p_from, p_to): new, signed-in only. For the caller's own session still to come, the times
--   my_session_move() would take for it: its own length, the coach's hours, notice, weeks ahead, gap and calls a day,
--   with its own call left out of what's busy, and never a time inside a pause of the client's agreement (195's test,
--   as my_booking_times). Any other session (another client's, one that's gone or past) answers no times. Another
--   client's session still blocks its time.
-- my_booking_times() is left exactly as 195 made it (no second form of it, so running 195 again after this is still
-- safe). No table changes. Nothing changes who reads what. Safe to run twice. Needs 193 and 195.
-- Test: supabase/199_move_shows_own_time_test.sql (ends 199 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if to_regprocedure('public._client_pause_at(uuid, uuid, timestamptz)') is null
     or to_regprocedure('public._cal_free_times(uuid, text, integer, integer, integer, integer, integer, integer, timestamptz, timestamptz, uuid, uuid, timestamptz)') is null then
    raise exception '199 needs 193 and 195 first.';
  end if;
end
$$;

create or replace function public.my_move_times(p_session uuid, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m record;
  s record;
  v_item uuid;
begin
  select * into m from public._my_coaching();
  if not found or p_session is null then return; end if;
  select x.id, x.minutes into s
    from public.coach_sessions x
   where x.id = p_session and x.profile_id = m.profile_id and x.coach_id = m.coach_id and x.outcome is null and x.starts_at > now();
  if not found then return; end if;
  select i.id into v_item from public.coach_cal_items i where i.session_id = s.id limit 1;
  -- my_session_move()'s own test of a new time (118's, 198's), its own call left out; 195's pause test as in
  -- my_booking_times().
  return query
  select f from public._cal_free_times(m.coach_id, 'hours', s.minutes, 15, 15,
    public._cal_setting(m.coach_id, 'notice', 24, 0, 720), public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 5, p_from, p_to, v_item) f
   where public._client_pause_at(m.profile_id, m.coach_id, f) is null;
end;
$$;
revoke all on function public.my_move_times(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.my_move_times(uuid, timestamptz, timestamptz) to authenticated;
comment on function public.my_move_times(uuid, timestamptz, timestamptz) is
  '199 (B512): the times the signed-in client can move their own session to, its own call left out of what''s busy, so a Move offers its own day and time; no times for any other session.';

select public.record_migration(199, '199_move_shows_own_time');

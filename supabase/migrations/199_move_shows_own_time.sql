-- =============================================================================
-- 199: a client's Move offers the session's own day and time (cycle 37, B512; Google Calendar offers an event's own
-- slot when you move it, and Calendly's reschedule does the same).
--
-- My coaching's Move asks my_booking_times() (195's) for the times it can offer. That counted the session being moved
-- as busy, so its own time (and, with the coach's gap round calls and Settings' calls a day, the times round it or its
-- whole day) was greyed out in the Move month. The one-click session link's times (link_times) already leave the
-- session's own call out (_cal_free_times' p_skip_item), as my_session_move() does when it checks the new time.
--
--   my_booking_times(p_from, p_to, p_minutes, p_session): 195's, word for word but for the lines marked 199: an optional
--   session id. When it is one of the caller's own sessions still to come, its call is left out of what's busy (so out of
--   the gap round calls and the calls a day too); any other id (another client's session, a session that's gone) leaves
--   nothing out, so another client's session still blocks its time. The 3-argument form is replaced (dropped, then made
--   again with the fourth argument defaulting to null), so every older caller (my_session_book, the page before this
--   runs) reads exactly as before.
-- No table changes. Nothing changes who reads what. Safe to run twice. Needs 193 and 195.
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

drop function if exists public.my_booking_times(timestamptz, timestamptz, integer);

create or replace function public.my_booking_times(p_from timestamptz, p_to timestamptz, p_minutes integer default null, p_session uuid default null)
returns table (starts_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m record;
  v_item uuid; -- 199
begin
  select * into m from public._my_coaching();
  if not found then return; end if;
  -- 118: only a length the engagement offers (051 took 30, 60 or 90).
  if p_minutes is not null and not (p_minutes = any (public._engagement_lengths(m.engagement_id, m.minutes))) then return; end if;
  -- 199 (B512): a move leaves its own session's call out of what's busy, only for the caller's own session to come.
  if p_session is not null then
    select i.id into v_item
      from public.coach_sessions x
      join public.coach_cal_items i on i.session_id = x.id
     where x.id = p_session and x.profile_id = m.profile_id and x.coach_id = m.coach_id and x.outcome is null and x.starts_at > now()
     limit 1;
  end if;
  return query
  select f from public._cal_free_times(m.coach_id, 'hours', coalesce(p_minutes, m.minutes), 15, 15,
    public._cal_setting(m.coach_id, 'notice', 24, 0, 720), public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 5, p_from, p_to, v_item) f
   -- 195 (B467): never a time inside a pause of the client's agreement.
   where public._client_pause_at(m.profile_id, m.coach_id, f) is null;
end;
$$;
revoke all on function public.my_booking_times(timestamptz, timestamptz, integer, uuid) from public, anon;
grant execute on function public.my_booking_times(timestamptz, timestamptz, integer, uuid) to authenticated;
comment on function public.my_booking_times(timestamptz, timestamptz, integer, uuid) is
  '199 (B512): the signed-in client''s free times; p_session (their own session to come) leaves that session''s call out of what''s busy, so a Move offers its own day and time.';

select public.record_migration(199, '199_move_shows_own_time');

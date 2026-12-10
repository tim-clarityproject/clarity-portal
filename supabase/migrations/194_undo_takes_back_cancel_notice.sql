-- =============================================================================
-- 194: Undo after Cancel the session tells nobody (cycle 33, B443; NEXT.md 10 Dec 10:22 answer 1; Google Calendar's
-- Undo puts the event back exactly and sends nothing).
--
-- A coach cancels a call the server tells (095): the call's row goes, and 095's trigger queues a 'cancelled' notice due
-- 15 seconds later (the calendar's Undo). Undo puts the call back (its session first, then the call, then its guests:
-- calendar.js undoOf), and 095's trigger queues a 'booked' notice for the call put back. 095's notices table is the
-- server's: a coach may read their own notices but not delete them (095 grants select only), so the portal can't take
-- back the cancellation itself. This adds one function:
--   coach_withdraw_call_notices(item): for the signed-in coach's own call, once it is back, deletes the newest
--   'cancelled' notice still waiting (not claimed, not done) and every notice of that call queued with it or after it
--   (the Undo's own 'booked'), so nothing is sent: no email, no Google cancellation, no Zoom meeting deleted. Notices
--   queued before the cancel stay (a call booked a moment before is still told it was booked). Answers how many it took
--   back: 0 when there was nothing waiting (already claimed or sent: the server then tells the call put back as booked).
-- Before 194 runs the portal asks and is answered "no such function", which it leaves quietly: 095's notices then tell
-- a cancel and the call put back inside the 15 seconds as nothing (sessionNotice.js noticeJobs, the moved-to-the-same-
-- time rule), so 194 makes sure of it rather than making it work.
-- No table changes. Safe to run twice. Needs 095.
-- Test: supabase/194_undo_takes_back_cancel_notice_test.sql (ends 194 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if to_regclass('public.coach_session_notices') is null or to_regprocedure('public.my_coach_id()') is null then
    raise exception '194 needs 095 first.';
  end if;
end
$$;

create or replace function public.coach_withdraw_call_notices(p_item uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_coach uuid := public.my_coach_id();
  v_from timestamptz;
  v_n integer := 0;
begin
  if v_coach is null or p_item is null then return 0; end if;
  -- Only once the call is back, and only the coach's own.
  if not exists (select 1 from public.coach_cal_items i where i.id = p_item and i.coach_id = v_coach) then return 0; end if;
  select max(n.created_at) into v_from
    from public.coach_session_notices n
   where n.item_id = p_item and n.coach_id = v_coach and n.what = 'cancelled' and n.done_at is null and n.claimed_at is null;
  if v_from is null then return 0; end if;
  delete from public.coach_session_notices n
   where n.item_id = p_item and n.coach_id = v_coach and n.done_at is null and n.claimed_at is null and n.created_at >= v_from;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.coach_withdraw_call_notices(uuid) from public, anon;
grant execute on function public.coach_withdraw_call_notices(uuid) to authenticated;
comment on function public.coach_withdraw_call_notices(uuid) is
  '194 (B443): Undo after a cancel tells nobody. For the signed-in coach''s own call, once it is back, deletes the newest cancelled notice still waiting and every notice of that call queued with or after it. Answers how many.';

select public.record_migration(194, '194_undo_takes_back_cancel_notice');

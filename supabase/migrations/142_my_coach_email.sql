-- =============================================================================
-- 142_my_coach_email.sql
-- Cycle 7 (h5), B112: a client past their coach's cut-off reads "It's less than 24 hours away, so contact Alex to move
-- or cancel it." with no way to reach Alex when the coach has no WhatsApp or iMessage set up. Calendly shows the
-- organiser's email on the event; the one-click pages already offer the coach's email (073's _link_row, coaches.email,
-- "Email clients see" since 094). This gives the client's own pages the same address:
--   my_coach_email()  the signed-in client's coach's "Email clients see" (coaches.email), or null with no coach, a
--                     past client, or no address. Nothing else of the coach's is read.
-- Additive (one new function); safe to run twice. Needs 049, 094, 099 and 118 (_my_coaching).
-- Test: supabase/142_my_coach_email_test.sql (local stand-in only, never anything hosted).
-- =============================================================================

create or replace function public.my_coach_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(btrim(c.email), '')
  from public._my_coaching() m
  join public.coaches c on c.id = m.coach_id and c.active
  where coalesce(c.role, 'coach') <> 'partner'
  limit 1;
$$;
revoke all on function public.my_coach_email() from public, anon;
grant execute on function public.my_coach_email() to authenticated;

select public.record_migration(142, '142_my_coach_email');

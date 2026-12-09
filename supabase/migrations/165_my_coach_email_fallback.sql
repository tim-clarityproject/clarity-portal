-- =============================================================================
-- 165_my_coach_email_fallback.sql
-- Cycle 26, close (B257; NEXT.md 9 Dec 11:22, accepted as recommended): past the coach's move-or-cancel cut-off, a
-- client reads "It's less than 48 hours away, so contact Alex to move or cancel it." and, with "Email clients see" empty
-- (a new coach's state), had nothing to press: a dead end. Calendly always shows the organiser's contact. Now:
--   my_coach_email()  the signed-in client's coach's "Email clients see" (coaches.email), else that coach's sign-in
--                     email (auth.users.email), or null with no coach, a past client, or neither. Still nothing else of
--                     the coach's is read, and only the coach's own client is told it.
-- One function replaced, its grants as 142's; safe to run twice. Needs 142.
-- Test: supabase/165_my_coach_email_fallback_test.sql (local stand-in only, never anything hosted).
-- =============================================================================

do $$
begin
  if to_regprocedure('public.my_coach_email()') is null then raise exception '165 needs 142 first.'; end if;
end
$$;

create or replace function public.my_coach_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(btrim(c.email), ''), nullif(btrim(u.email::text), ''))
  from public._my_coaching() m
  join public.coaches c on c.id = m.coach_id and c.active
  left join auth.users u on u.id = c.user_id
  where coalesce(c.role, 'coach') <> 'partner'
  limit 1;
$$;
revoke all on function public.my_coach_email() from public, anon;
grant execute on function public.my_coach_email() to authenticated;

select public.record_migration(165, '165_my_coach_email_fallback');

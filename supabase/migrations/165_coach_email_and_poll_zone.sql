-- =============================================================================
-- 165_coach_email_and_poll_zone.sql
-- Cycle 26, close. Two small answers; no table changes. Safe to run twice. Needs 051, 142 and 154.
--
-- B257 (NEXT.md 9 Dec 11:22, accepted as recommended): past the coach's move-or-cancel cut-off, a
-- client reads "It's less than 48 hours away, so contact Alex to move or cancel it." and, with "Email clients see" empty
-- (a new coach's state), had nothing to press: a dead end. Calendly always shows the organiser's contact. Now:
--   my_coach_email()  the signed-in client's coach's "Email clients see" (coaches.email), else that coach's sign-in
--                     email (auth.users.email), or null with no coach, a past client, or neither. Still nothing else of
--                     the coach's is read, and only the coach's own client is told it.
--   One function replaced, its grants as 142's.
-- C25-POLL-ZONE (NEXT.md 9 Dec 08:22 answer 5): a visitor's zone choice on a poll is saved with their answer, as
--   Calendly and Doodle keep an invitee's zone:
--   poll_zone(vote key, zone)  saves the zone on that person's own row (coach_poll_people.time_zone), the zone the coach
--                     can set for them too, so poll_page's person_zone (154) opens it next time and the coach sees it.
--                     A real IANA zone only (zone_is_real); 'saved', 'not_found' or 'bad_zone'. Anyone with the key
--                     may ask, as poll_vote; it reads and changes nothing else, open or confirmed poll alike.
-- Test: supabase/165_coach_email_and_poll_zone_test.sql (local stand-in only, never anything hosted).
-- =============================================================================

do $$
begin
  if to_regprocedure('public.my_coach_email()') is null or to_regprocedure('public.zone_is_real(text)') is null then
    raise exception '165 needs 051 and 142 first.';
  end if;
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

-- ---------------------------------------------------------------- C25-POLL-ZONE: the visitor's own zone on a poll
create or replace function public.poll_zone(p_key uuid, p_zone text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_zone is null or length(p_zone) > 64 or not public.zone_is_real(p_zone) then return 'bad_zone'; end if;
  update public.coach_poll_people set time_zone = p_zone where vote_key = p_key;
  if not found then return 'not_found'; end if;
  return 'saved';
end;
$$;
revoke all on function public.poll_zone(uuid, text) from public;
grant execute on function public.poll_zone(uuid, text) to anon, authenticated;

select public.record_migration(165, '165_coach_email_and_poll_zone');

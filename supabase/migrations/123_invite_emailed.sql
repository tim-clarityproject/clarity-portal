-- =============================================================================
-- 123: an invite says "Sent" only once its email went (cycle 5, B54; the sweep's C10).
--
-- Before it, Getting started read "Sent Tue 8 Dec" from client_profiles.invited_at, which client_invite (049) and
-- client_invite_link (064) set when the coach PRESSES Invite, before the email provider is asked. When the email
-- didn't go, the toast said so ("Amelia is invited, but the email didn't go.") and the row still said Sent.
--
--   1. client_profiles.invite_emailed_at: when the newest invite email went. Set only by the server's
--      /api/coach-send (kind 'invite') through client_invite_emailed, after the email provider said yes; never by a
--      page's save (the coach portal never sends it: SET_BY_DB in src/lib/coach/store.js).
--   2. client_invite_emailed(p_profile): the coach's own client only (054's coach_owns_profile, so it needs the
--      6-digit code), someone not yet in the portal, and only after a press (invited_at is set).
-- The row reads "Sent" only while invite_emailed_at is at or after invited_at (the newest press went); a newer press
-- whose email didn't go reads "The invite email didn't go." with Send the invite (inviteRow in
-- src/lib/coach/inviteLink.js). Nothing changes who reads what: the column is read as the rest of the row is.
-- Safe to run twice. Needs 049, 054 and 064.
-- Tests: supabase/123_invite_emailed_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.coach_owns_profile(uuid)') is null or to_regprocedure('public.client_invite_link(uuid)') is null then
    raise exception '123 needs 049, 054 and 064 first.';
  end if;
end
$$;

alter table public.client_profiles add column if not exists invite_emailed_at timestamptz;
comment on column public.client_profiles.invite_emailed_at is
  'When the newest invite email went (123): set by the server after the email provider said yes, never by a page. "Sent" shows only while it is at or after invited_at.';

create or replace function public.client_invite_emailed(p_profile uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.coach_owns_profile(p_profile) then
    raise exception 'That client isn''t yours.' using errcode = '42501';
  end if;
  update public.client_profiles
     set invite_emailed_at = greatest(now(), invited_at)
   where id = p_profile and user_id is null and invited_at is not null;
end;
$$;
revoke all on function public.client_invite_emailed(uuid) from public, anon;
grant execute on function public.client_invite_emailed(uuid) to authenticated;

select public.record_migration(123, '123_invite_emailed');

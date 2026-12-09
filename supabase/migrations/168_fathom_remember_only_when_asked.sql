-- =============================================================================
-- 168: Fathom remembers an email only when the coach says so, and never one of the coach's own (cycle 28; NEXT.md 9 Dec
-- 17:22, "Answers to cycle 26's For Claude list" item 8, HubSpot's pattern).
--
--   1. No silent remembering: _fathom_remember() keeps only the title's pattern ("dan & tim", 147's rule, which 10:40
--      relies on for Dan). It no longer remembers each invitee's email. Only the visible "Remember dan@… for Dan?"
--      (164's client_fathom_email_add) saves an email, on the client's profile, for matching only.
--   2. The emails 147 already remembered stay, except any that belong to the coach: their sign-in email, "Email clients
--      see" (coaches.email) or any Google calendar of theirs named by an address. Those are deleted now
--      (_fathom_forget_coach_own), and from the client's extra emails too.
--   3. From now on they are refused: a remembered email that is the coach's own can't be written (a trigger raises), and
--      when a coach's "Email clients see" or a Google calendar of theirs changes to an address that was remembered for
--      a client, that rule and that extra email are taken out at once.
--   147's rule stands: a name is only ever a suggestion; nothing here matches by name.
--
-- Additive and safe to run twice. Needs 147 and 164. It replaces _fathom_remember() whole (164's body without the
-- email rules). Test: supabase/168_fathom_remember_only_when_asked_test.sql (ends 168 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if to_regprocedure('public._fathom_coach_own(uuid, text, text)') is null or to_regprocedure('public.client_fathom_email_add(uuid, text)') is null then
    raise exception '168 needs 164 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. no silent remembering
-- Remembers a match by its title's pattern only (168). Emails are remembered only when the coach says so (164's
-- "Remember <email> for Dan?").
create or replace function public._fathom_remember(p_recording uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.fathom_recordings;
  v_target_profile uuid;
  v_key text;
begin
  select * into r from public.fathom_recordings where id = p_recording;
  if r.id is null or r.status <> 'attached' then return; end if;
  v_target_profile := case when r.lead_id is null then coalesce(r.profile_id, (select s.profile_id from public.coach_sessions s where s.id = r.session_id)) end;
  if v_target_profile is null and r.lead_id is null then return; end if; -- a group's session: nothing to remember
  v_key := public.fathom_title_key(r.title);
  if v_key is not null then
    insert into public.fathom_match_rules (coach_id, kind, key, profile_id, lead_id)
    values (r.coach_id, 'title', v_key, v_target_profile, r.lead_id)
    on conflict (coach_id, kind, key) do update set profile_id = excluded.profile_id, lead_id = excluded.lead_id, updated_at = now();
  end if;
end;
$$;
revoke all on function public._fathom_remember(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 2. the coach's own taken out
-- Deletes every remembered email that is the coach's own address, and strips it from their clients' extra emails.
-- p_coach null: every coach. Returns how many were taken out.
create or replace function public._fathom_forget_coach_own(p_coach uuid default null)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rules integer;
  v_extra integer;
begin
  delete from public.fathom_match_rules m
   where m.kind = 'email' and (p_coach is null or m.coach_id = p_coach)
     and public._fathom_coach_own(m.coach_id, m.key, null);
  get diagnostics v_rules = row_count;
  perform set_config('clarity.fathom_emails', 'on', true);
  update public.client_profiles p
     set fathom_emails = coalesce((select array_agg(e order by o) from unnest(p.fathom_emails) with ordinality as x(e, o)
                                    where not public._fathom_coach_own(p.coach_id, e, null)), '{}')
   where (p_coach is null or p.coach_id = p_coach)
     and coalesce(array_length(p.fathom_emails, 1), 0) > 0
     and exists (select 1 from unnest(p.fathom_emails) e where public._fathom_coach_own(p.coach_id, e, null));
  get diagnostics v_extra = row_count;
  perform set_config('clarity.fathom_emails', '', true);
  return v_rules + v_extra;
end;
$$;
revoke all on function public._fathom_forget_coach_own(uuid) from public, anon, authenticated, service_role;

select public._fathom_forget_coach_own(null);

-- ---------------------------------------------------------------- 3. refused from now on
create or replace function public.fathom_match_rules_not_coach()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'email' and public._fathom_coach_own(new.coach_id, new.key, null) then
    raise exception 'That address is the coach''s own, so it is never remembered for a client.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists fathom_match_rules_not_coach on public.fathom_match_rules;
create trigger fathom_match_rules_not_coach before insert or update on public.fathom_match_rules
  for each row execute function public.fathom_match_rules_not_coach();

-- A coach's address that changes to one remembered for a client: taken out at once.
create or replace function public.fathom_forget_on_coach_address()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'coaches' then
    perform public._fathom_forget_coach_own(new.id);
  else
    perform public._fathom_forget_coach_own(new.coach_id);
  end if;
  return null;
end;
$$;
drop trigger if exists fathom_forget_on_coach_email on public.coaches;
create trigger fathom_forget_on_coach_email after insert or update of email on public.coaches
  for each row when (new.email is not null) execute function public.fathom_forget_on_coach_address();
drop trigger if exists fathom_forget_on_coach_calendar on public.coach_google_calendars;
create trigger fathom_forget_on_coach_calendar after insert or update of google_id on public.coach_google_calendars
  for each row execute function public.fathom_forget_on_coach_address();

select public.record_migration(168, '168_fathom_remember_only_when_asked');

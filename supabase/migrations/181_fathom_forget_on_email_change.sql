-- =============================================================================
-- 181: a coach's new sign-in email that was remembered for a client is forgotten at once (cycle 30; NEXT.md 9 Dec
-- 20:22, answer 4; the last gap in 168).
--
-- 168 takes a remembered Fathom email out when the coach's "Email clients see" (coaches.email) or a Google calendar of
-- theirs changes to it, but not when their sign-in email does: that lives in auth.users, which 168 had no trigger on.
-- Now an insert of a sign-in or a change to its email runs 168's _fathom_forget_coach_own() for every coach that
-- sign-in belongs to, so the match rule (fathom_match_rules, kind 'email') and the client's extra email
-- (client_profiles.fathom_emails) holding the coach's own new address are removed, as for the other two addresses.
-- A sign-in that isn't a coach's changes nothing.
--
-- Additive and safe to run twice. Needs 168. On the local stand-in auth.users is tests/scale/db.mjs's own table; on
-- Supabase the trigger sits on auth.users as 082's account_deleting_082 does.
-- Test: supabase/181_fathom_forget_on_email_change_test.sql (ends 181 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if to_regprocedure('public._fathom_forget_coach_own(uuid)') is null then
    raise exception '181 needs 168 first.';
  end if;
end
$$;

create or replace function public.fathom_forget_on_sign_in_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid;
begin
  for v_coach in select c.id from public.coaches c where c.user_id = new.id loop
    perform public._fathom_forget_coach_own(v_coach);
  end loop;
  return null;
end;
$$;
revoke all on function public.fathom_forget_on_sign_in_email() from public, anon, authenticated, service_role;

drop trigger if exists fathom_forget_on_sign_in_email on auth.users;
create trigger fathom_forget_on_sign_in_email after update of email on auth.users
  for each row when (new.email is not null and new.email is distinct from old.email)
  execute function public.fathom_forget_on_sign_in_email();

select public.record_migration(181, '181_fathom_forget_on_email_change');

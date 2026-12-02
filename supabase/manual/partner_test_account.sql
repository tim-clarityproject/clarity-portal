-- =============================================================================
-- partner_test_account.sql   TEST PROJECT ONLY (clarity-portal-test). Never live.
--
-- WHAT THIS DOES (plain English)
--   Fix list 5: a test Health Check partner on the test project, so a partner's own view (075, 076) can be walked
--   before go-live. It makes the invented test account partner-test@example.com a Health Check partner
--   called Rowan Pell: its name on its profile, and a coach row with the role 'partner', switched on. It changes only
--   that one invented account's rows. Safe to run twice.
--
-- BEFORE RUNNING
--   1. In the TEST project: Authentication, Users, Add user, Create new user: the email partner-test@example.com, a
--      password of your own, and "Auto Confirm User" ticked. (The password is yours alone: never in a file but your
--      own ~/.clarity-test-accounts.env.)
--   2. Add the account to ~/.clarity-test-accounts.env yourself, as the others are:
--        TEST_PARTNER_EMAIL=partner-test@example.com
--        TEST_PARTNER_PASSWORD=<the password you chose>
--      and, once the partner has set up its authenticator at /coach/sign-in, TEST_PARTNER_TOTP_KEY=<the set-up key>.
--
-- HOW TO RUN
--   Tim, in the SQL editor of the TEST project, after 075 and 076. Read the notice it prints.
-- =============================================================================
do $partner$
declare
  v_user uuid;
begin
  if to_regclass('public.coaches') is null
     or not exists (select 1 from pg_constraint where conname = 'coaches_role_ok' and pg_get_constraintdef(oid) like '%partner%') then
    raise notice 'This project doesn''t have 075 yet (Health Check partners): nothing was changed.';
    return;
  end if;
  if not exists (select 1 from public.migration_log where number = 76) then
    raise notice 'This project doesn''t have 076 yet (a switched-off partner''s links): run it first. Nothing was changed.';
    return;
  end if;
  select id into v_user from auth.users where lower(email) = 'partner-test@example.com' limit 1;
  if v_user is null then
    raise notice 'There is no partner-test@example.com account: add it first (Authentication, Users, Add user). Nothing was changed.';
    return;
  end if;
  -- A partner holds no clients (075): an account that has any is left alone.
  if exists (select 1 from public.client_profiles p join public.coaches c on c.id = p.coach_id
              where c.user_id = v_user and p.merged_into is null and coalesce(p.status, '') <> 'past') then
    raise notice 'The partner-test account holds clients, so it can''t be a partner: nothing was changed.';
    return;
  end if;
  update public.profiles set first_name = 'Rowan', last_name = 'Pell' where id = v_user;
  insert into public.coaches (user_id, role, display_first_name, full_name, email, active)
  select v_user, 'partner', 'Rowan', 'Rowan Pell', lower(email), true from auth.users where id = v_user
  on conflict (user_id) do update set role = 'partner', active = true, display_first_name = 'Rowan', full_name = 'Rowan Pell', email = excluded.email;
  raise notice 'The partner-test account is a Health Check partner (Rowan Pell). Sign in at /coach/sign-in: it sets up its authenticator first, then sees Health Checks only.';
end
$partner$;

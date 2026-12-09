-- =============================================================================
-- 181_fathom_forget_on_email_change_test.sql
-- Checks supabase/migrations/181_fathom_forget_on_email_change.sql. RUN ORDER: after 181 (twice is fine). Dry run only,
-- on a local stand-in or the test project. Everything it makes is undone at the end. Invented people only.
--
-- WHAT IT CHECKS (NEXT.md 9 Dec 20:22, answer 4; Rowan Ashby-Kerr in London, c01; Joaquín Ferrer in Chicago, c04)
--   a  Rowan's sign-in email changes to an address remembered for his client Dan (a rule and Dan's extra email): the rule
--      and that extra email go at once; Dan's other remembered address and extra email stay
--   b  the new sign-in email matches in any case (Rowan.Work-181@… remembered as rowan.work-181@…)
--   c  another coach's rule for the same address stays (Joaquín's for Marisol), and a sign-in that isn't a coach's
--      changing email takes nothing out
--   d  a sign-in email changing to an address nobody remembered changes nothing; the trigger is there; 181 is recorded
-- It ends with 181 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f181_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  rowan_u uuid := gen_random_uuid(); joaquin_u uuid := gen_random_uuid(); dan_u uuid := gen_random_uuid();
  c uuid; c4 uuid;
  dan uuid := gen_random_uuid(); marisol uuid := gen_random_uuid();
begin
  begin
    perform set_config('role', 'none', true);
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (rowan_u, 'rowan-181@example.invalid', 'authenticated', 'authenticated', now()),
      (joaquin_u, 'joaquin-181@example.invalid', 'authenticated', 'authenticated', now()),
      (dan_u, 'dan-181@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name, email)
      values (rowan_u, 'coach', 'Rowan', 'Dr Rowan Ashby-Kerr', 'hello.rowan-181@example.invalid') returning id into c;
    insert into public.coaches (user_id, role, display_first_name, full_name, email)
      values (joaquin_u, 'coach', 'Joaquín', 'Joaquín Ferrer', 'hello.joaquin-181@example.invalid') returning id into c4;
    insert into public.client_profiles (id, coach_id, name, email) values
      (dan, c, 'Dan Merrow', 'dan-181@example.invalid'),
      (marisol, c4, 'Marisol Quintero', 'marisol-181@example.invalid');
    insert into public.fathom_match_rules (coach_id, kind, key, profile_id) values
      (c, 'email', 'rowan.work-181@example.invalid', dan),
      (c, 'email', 'dan.home-181@example.invalid', dan),
      (c4, 'email', 'rowan.work-181@example.invalid', marisol),
      (c, 'email', 'dan.office-181@example.invalid', dan);
    perform set_config('clarity.fathom_emails', 'on', true);
    update public.client_profiles set fathom_emails = array['dan.home-181@example.invalid', 'rowan.work-181@example.invalid'] where id = dan;
    perform set_config('clarity.fathom_emails', '', true);

    -- c (first part): a sign-in that isn't a coach's (Dan's) changing email takes nothing out
    update auth.users set email = 'dan.office-181@example.invalid' where id = dan_u;
    f := f || pg_temp.f181_eq('c a client''s sign-in change keeps Rowan''s rules', (select count(*)::text from public.fathom_match_rules where coach_id = c and kind = 'email'), '3');

    -- d: a change to an address nobody remembered
    update auth.users set email = 'rowan.elsewhere-181@example.invalid' where id = rowan_u;
    f := f || pg_temp.f181_eq('d nothing taken out', (select count(*)::text from public.fathom_match_rules where coach_id = c and kind = 'email'), '3');

    -- a and b: Rowan's sign-in becomes the address remembered for Dan (in other capitals)
    update auth.users set email = 'Rowan.Work-181@example.invalid' where id = rowan_u;
    f := f || pg_temp.f181_eq('a the rule for his new sign-in is gone', (select count(*)::text from public.fathom_match_rules where coach_id = c and key = 'rowan.work-181@example.invalid'), '0');
    f := f || pg_temp.f181_eq('a Dan''s other rules stay', (select string_agg(key, ',' order by key) from public.fathom_match_rules where coach_id = c and kind = 'email'), 'dan.home-181@example.invalid,dan.office-181@example.invalid');
    f := f || pg_temp.f181_eq('a Dan''s extra email for Rowan is gone, his own kept', (select array_to_string(fathom_emails, ',') from public.client_profiles where id = dan), 'dan.home-181@example.invalid');
    -- c: Joaquín's rule for the same address stays
    f := f || pg_temp.f181_eq('c another coach''s rule stays', (select count(*)::text from public.fathom_match_rules where coach_id = c4 and key = 'rowan.work-181@example.invalid'), '1');
    -- d: the trigger
    f := f || pg_temp.f181_eq('d the trigger is on auth.users', (select count(*)::text from pg_trigger where tgname = 'fathom_forget_on_sign_in_email' and tgrelid = 'auth.users'::regclass), '1');

    raise exception 'undo' using errcode = 'P0181';
  exception
    when sqlstate 'P0181' then perform set_config('role', 'none', true);
  end;
  f := f || pg_temp.f181_eq('z 181 is recorded', (select count(*)::text from public.migration_log where number = 181), '1');
  f := f || pg_temp.f181_eq('z everything made is undone', (select count(*)::text from auth.users where email ilike '%-181@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'181 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '181 CHECKS PASSED';
end
$t$;

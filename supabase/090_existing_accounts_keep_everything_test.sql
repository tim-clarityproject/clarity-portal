-- =============================================================================
-- 090_existing_accounts_keep_everything_test.sql
-- Checks supabase/migrations/090_existing_accounts_keep_everything.sql. RUN ORDER: after 090 (twice is fine), then
-- 090_existing_accounts_keep_everything_breakit_test.sql. Dry run only, on a local stand-in or the test project.
-- Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  an account made before the cut-off is kept on everything: Executive, source 'existing'
--   b  an account made after the cut-off stays Free, and so does one made later still
--   c  a second run adds nobody and returns 0; the count it returns is the rows it added
--   d  a coaching client on Executive keeps 'coaching' as the source; once the coaching ends, 'existing' gives Executive
--   e  a coaching client whose agreement gives Individual is Executive through 'existing'
--   f  a coach stays 'coach'; a kept account with its own Individual plan is Executive, source 'existing'
--   g  a client of an active coach with no agreement yet (or only a draft) is Executive through coaching (Tim, 3 Dec)
--   h  090 is recorded
-- It ends with 090 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.c90_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.c90_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.c90_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.c90_level(p uuid) returns text language plpgsql as $f$
declare v jsonb;
begin
  perform pg_temp.c90_as(p);
  v := public.my_portal_level();
  perform pg_temp.c90_admin();
  return (v->>'level') || ':' || (v->>'source');
end $f$;

do $t$
declare
  f text[] := '{}';
  cut constant timestamptz := now() - interval '1 hour';
  old_u uuid := gen_random_uuid(); new_u uuid := gen_random_uuid(); later_u uuid := gen_random_uuid();
  client_u uuid := gen_random_uuid(); indiv_u uuid := gen_random_uuid(); coach_u uuid := gen_random_uuid();
  self_u uuid := gen_random_uuid(); fresh_client_u uuid := gen_random_uuid();
  c uuid; p uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); p3 uuid := gen_random_uuid(); a uuid; a2 uuid; a3 uuid;
  terms constant jsonb := '{"kind":"sessions","coaching":"6-month coaching","sessions":12,"minutes":60,"noticeHours":24,"startsOn":"2027-01-04","endsOn":"2027-06-18","settle":"full","offerUpfront":false}';
  clauses constant jsonb := '[{"key":"coaching","number":1,"title":"The coaching","paragraphs":[{"text":"You have 12 coaching sessions.","why":null}]}]';
  n integer; n2 integer;
begin
  begin
    perform pg_temp.c90_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at, created_at) values
      (old_u, 'old.c090@example.invalid', 'authenticated', 'authenticated', now(), cut - interval '30 days'),
      (client_u, 'client.c090@example.invalid', 'authenticated', 'authenticated', now(), cut - interval '20 days'),
      (indiv_u, 'indiv.c090@example.invalid', 'authenticated', 'authenticated', now(), cut - interval '20 days'),
      (coach_u, 'coach.c090@example.invalid', 'authenticated', 'authenticated', now(), cut - interval '90 days'),
      (self_u, 'self.c090@example.invalid', 'authenticated', 'authenticated', now(), cut - interval '5 days'),
      (new_u, 'new.c090@example.invalid', 'authenticated', 'authenticated', now(), cut + interval '1 second'),
      (fresh_client_u, 'fresh.c090@example.invalid', 'authenticated', 'authenticated', now(), cut + interval '10 minutes');

    -- Before the statement: the account from before is Free, like everyone without a plan.
    f := f || pg_temp.c90_eq('a before the statement', pg_temp.c90_level(old_u), 'free:free');

    n := public.keep_everything_for_accounts_before(cut);
    f := f || pg_temp.c90_eq('c it counts the rows it added', (n = (select count(*) from public.portal_existing_accounts e where e.cut_off = cut and e.kept_at >= now()))::text, 'true');
    f := f || pg_temp.c90_eq('c every account before the cut-off is kept', (select count(*)::text from auth.users u where u.created_at < cut and not exists (select 1 from public.portal_existing_accounts e where e.user_id = u.id)), '0');
    f := f || pg_temp.c90_eq('c no account after the cut-off is kept', (select count(*)::text from public.portal_existing_accounts e join auth.users u on u.id = e.user_id where u.created_at >= cut), '0');
    n2 := public.keep_everything_for_accounts_before(cut);
    f := f || pg_temp.c90_eq('c a second run adds nobody', n2::text, '0');

    -- a, b
    f := f || pg_temp.c90_eq('a made before the cut-off', pg_temp.c90_level(old_u), 'executive:existing');
    f := f || pg_temp.c90_eq('b made one second after the cut-off', pg_temp.c90_level(new_u), 'free:free');
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (later_u, 'later.c090@example.invalid', 'authenticated', 'authenticated', now());
    f := f || pg_temp.c90_eq('b made after the statement ran', pg_temp.c90_level(later_u), 'free:free');

    -- d, e: coaching clients from before
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Cleo') returning id into c;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (id, coach_id, name, email, user_id) values
      (p, c, 'Client C090', 'client.c090@example.invalid', client_u),
      (p2, c, 'Indiv C090', 'indiv.c090@example.invalid', indiv_u),
      (p3, c, 'Fresh C090', 'fresh.c090@example.invalid', fresh_client_u);
    perform set_config('clarity.linking', '', true);
    insert into public.coach_clients (coach_id, client_id) values (c, client_u), (c, indiv_u), (c, fresh_client_u);
    insert into public.agreements (coach_id, profile_id, status) values (c, p, 'signed') returning id into a;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at,
                                           client_signed_at, signed_name, signed_email, signed_user_id, fingerprint)
      values (a, c, 1, 'signed', terms, clauses, 960000, now() - interval '3 days', now() - interval '3 days', now() - interval '2 days',
              'Client C090', 'client.c090@example.invalid', client_u, repeat('d', 64));
    update public.agreements set current_version = 1 where id = a;
    f := f || pg_temp.c90_eq('d a coaching client on Executive keeps coaching as the source', pg_temp.c90_level(client_u), 'executive:coaching');
    update public.agreements set status = 'ended' where id = a;
    f := f || pg_temp.c90_eq('d once the coaching ends, existing gives Executive', pg_temp.c90_level(client_u), 'executive:existing');

    insert into public.agreements (coach_id, profile_id, status) values (c, p2, 'sent') returning id into a2;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at)
      values (a2, c, 1, 'sent', terms || '{"level":"individual"}', clauses, 960000, now() - interval '1 day');
    update public.agreements set current_version = 1 where id = a2;
    f := f || pg_temp.c90_eq('e an Individual agreement still gives a kept account Executive', pg_temp.c90_level(indiv_u), 'executive:existing');

    -- f
    f := f || pg_temp.c90_eq('f a coach stays coach', pg_temp.c90_level(coach_u), 'executive:coach');
    insert into public.portal_subscriptions (user_id, level, status, source, current_period_end, billing_interval)
      values (self_u, 'individual', 'active', 'self', now() + interval '20 days', 'month');
    f := f || pg_temp.c90_eq('f a kept account with its own Individual plan', pg_temp.c90_level(self_u), 'executive:existing');

    -- g: a client of an active coach with no agreement, then only a draft (made after the cut-off, so not kept)
    f := f || pg_temp.c90_eq('g no agreement yet: Executive through coaching', pg_temp.c90_level(fresh_client_u), 'executive:coaching');
    insert into public.agreements (coach_id, profile_id, status) values (c, p3, 'draft') returning id into a3;
    f := f || pg_temp.c90_eq('g only a draft: Executive through coaching', pg_temp.c90_level(fresh_client_u), 'executive:coaching');

    raise exception 'undo' using errcode = 'P0090';
  exception when sqlstate 'P0090' then
    perform pg_temp.c90_admin();
  end;
  f := f || pg_temp.c90_eq('h 090 is recorded', (select count(*)::text from public.migration_log where number = 90), '1');
  f := f || pg_temp.c90_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.c090@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'090 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '090 CHECKS PASSED';
end
$t$;

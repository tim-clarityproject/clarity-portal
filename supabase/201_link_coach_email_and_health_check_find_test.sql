-- =============================================================================
-- 201_link_coach_email_and_health_check_find_test.sql
-- Checks supabase/migrations/201_link_coach_email_and_health_check_find.sql. RUN ORDER: after 199, 200 and 201 (twice is
-- fine). Dry run only, on a local stand-in or the test project, never live. Everything it makes is undone at the end.
-- Invented people only.
--
-- WHAT IT CHECKS (Rowan Pryce, a coach in London who never filled in "Email clients see"; Chloe Marsh, his client;
-- Grace Okafor, who did a Health Check from a link she has lost)
--   a  B523: with coaches.email empty, the link page's coach_email is Rowan's sign-in email (as my_coach_email)
--   b  ... with "Email clients see" filled in, that one wins; blank spaces count as empty
--   c  K60: Grace's email and code find her link's token (her email in any case and with spaces, the code in lower case)
--   d  ... a wrong code, an unknown email, a switched-off link and a malformed code all get the one same sentence
--   e  ... a replaced code that still waits for its new one finds the link (its own page then says the code changed)
--   f  ... 5 misses lock that email for 15 minutes, the right code included; an unknown email locks the same way; the
--         link's own page (alignment_open) is never locked by them; a right code clears the count
--   g  ... the misses table is the server's alone, alignment_find is open to anyone signed out; 201 is recorded
-- It ends with 201 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f201_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  u uuid := gen_random_uuid();
  c uuid;
  p uuid := gen_random_uuid();
  tok text;
  j jsonb;
  hc text := 'k201-' || md5(random()::text);
  hc_off text := 'k201-off-' || md5(random()::text);
  grace constant text := 'grace.okafor-201@example.invalid';
  wrong constant text := 'Those details don’t match. Check the email and access code you were sent.';
  i int;
  denied boolean;
begin
  begin
    perform set_config('role', 'none', true);
    -- ---------------------------------------------------------------- a, b
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (u, 'rowan.pryce-201@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name, email)
      values (u, 'coach', 'Rowan', 'Rowan Pryce', null) returning id into c;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (id, coach_id, name, email, status) values (p, c, 'Chloe Marsh K201', 'chloe.marsh-201@example.invalid', 'active');
    perform set_config('clarity.linking', '', true);
    tok := public._link_make(c, p, 'book', null) ->> 'token';
    if tok is null then raise exception '201 FAILED: no link made'; end if;
    f := f || pg_temp.f201_eq('a no Email clients see: the sign-in email', (select r.coach_email from public._link_row(tok) r), 'rowan.pryce-201@example.invalid');
    j := public.link_open(tok);
    f := f || pg_temp.f201_eq('a ... and the link page says it', j ->> 'coach_email', 'rowan.pryce-201@example.invalid');
    update public.coaches set email = '   ' where id = c;
    f := f || pg_temp.f201_eq('b blank Email clients see counts as empty', (select r.coach_email from public._link_row(tok) r), 'rowan.pryce-201@example.invalid');
    update public.coaches set email = 'hello@rowanpryce-201.example.invalid' where id = c;
    f := f || pg_temp.f201_eq('b Email clients see wins', (select r.coach_email from public._link_row(tok) r), 'hello@rowanpryce-201.example.invalid');

    -- ---------------------------------------------------------------- c, d, e
    insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, status, data)
      values (hc, extensions.crypt('K7MP2Q', extensions.gen_salt('bf')), 'Harbour K201', grace, 'in_progress', '{}'::jsonb);
    insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, status, data, link_disabled)
      values (hc_off, extensions.crypt('ZZ9ZZ9', extensions.gen_salt('bf')), 'Off K201', 'off-201@example.invalid', 'in_progress', '{}'::jsonb, true);
    perform set_config('role', 'anon', true);
    j := public.alignment_find('  Grace.Okafor-201@Example.invalid ', 'k7mp2q');
    f := f || pg_temp.f201_eq('c the email and code find the link', j ->> 'token', hc);
    f := f || pg_temp.f201_eq('c ... and say nothing else', (select string_agg(k, ',' order by k) from jsonb_object_keys(j) k), 'ok,token');
    j := public.alignment_find(grace, 'K7MP2R');
    f := f || pg_temp.f201_eq('d a wrong code', j ->> 'message', wrong);
    f := f || pg_temp.f201_eq('d ... no token', j ->> 'token', null);
    f := f || pg_temp.f201_eq('d an unknown email', public.alignment_find('nobody-201@example.invalid', 'K7MP2Q') ->> 'message', wrong);
    f := f || pg_temp.f201_eq('d a switched-off link', public.alignment_find('off-201@example.invalid', 'ZZ9ZZ9') ->> 'message', wrong);
    f := f || pg_temp.f201_eq('d a malformed code', public.alignment_find(grace, 'K7MP') ->> 'message', wrong);
    f := f || pg_temp.f201_eq('d no email', public.alignment_find(null, 'K7MP2Q') ->> 'message', wrong);
    perform set_config('role', 'none', true);
    update public.alignment_sessions set replaced_code_hash = access_code_hash, access_code_hash = extensions.crypt('N3WC0D', extensions.gen_salt('bf')), new_code = 'N3WC0D' where token = hc;
    perform set_config('role', 'anon', true);
    f := f || pg_temp.f201_eq('e the replaced code while the new one waits', public.alignment_find(grace, 'K7MP2Q') ->> 'token', hc);
    f := f || pg_temp.f201_eq('e the new code', public.alignment_find(grace, 'N3WC0D') ->> 'token', hc);

    -- ---------------------------------------------------------------- f
    for i in 1..5 loop perform public.alignment_find(grace, 'AAAAA' || i); end loop;
    j := public.alignment_find(grace, 'N3WC0D');
    f := f || pg_temp.f201_eq('f 5 misses lock the email, the right code too', j ->> 'error', 'locked');
    f := f || pg_temp.f201_eq('f ... with the usual words', j ->> 'message', 'Too many attempts. Please try again in a few minutes.');
    j := public.alignment_open(hc, grace, 'N3WC0D');
    f := f || pg_temp.f201_eq('f the link''s own page is never locked by them', j ->> 'ok', 'true');
    for i in 1..5 loop perform public.alignment_find('nobody-201@example.invalid', 'BBBBB' || i); end loop;
    f := f || pg_temp.f201_eq('f an unknown email locks the same way', public.alignment_find('nobody-201@example.invalid', 'K7MP2Q') ->> 'error', 'locked');
    perform set_config('role', 'none', true);
    update public.alignment_find_misses set locked_until = now() - interval '1 minute' where email = grace;
    perform set_config('role', 'anon', true);
    perform public.alignment_find(grace, 'CCCCC1');
    perform set_config('role', 'none', true);
    f := f || pg_temp.f201_eq('f after the lock, the count starts again', (select failed::text from public.alignment_find_misses where email = grace), '1');
    perform set_config('role', 'anon', true);
    f := f || pg_temp.f201_eq('f ... and the right code finds it', public.alignment_find(grace, 'N3WC0D') ->> 'token', hc);
    perform set_config('role', 'none', true);
    f := f || pg_temp.f201_eq('f a right code clears the count', (select count(*)::text from public.alignment_find_misses where email = grace), '0');

    -- ---------------------------------------------------------------- g
    perform set_config('role', 'anon', true);
    begin
      denied := false;
      perform count(*) from public.alignment_find_misses;
    exception when insufficient_privilege then denied := true;
    end;
    f := f || pg_temp.f201_eq('g signed out can''t read the misses', denied::text, 'true');
    perform set_config('role', 'authenticated', true);
    begin
      denied := false;
      perform count(*) from public.alignment_find_misses;
    exception when insufficient_privilege then denied := true;
    end;
    f := f || pg_temp.f201_eq('g signed in can''t either', denied::text, 'true');
    perform set_config('role', 'none', true);
    f := f || pg_temp.f201_eq('g anyone may ask alignment_find', has_function_privilege('anon', 'public.alignment_find(text, text)', 'execute')::text, 'true');
    f := f || pg_temp.f201_eq('g nobody may ask _link_row', has_function_privilege('anon', 'public._link_row(text)', 'execute')::text, 'false');
    f := f || pg_temp.f201_eq('g the misses table has RLS on', (select relrowsecurity::text from pg_class where oid = 'public.alignment_find_misses'::regclass), 'true');
    f := f || pg_temp.f201_eq('g 201 is recorded', (select count(*)::text from public.migration_log where number = 201), '1');

    -- ---------------------------------------------------------------- h (B527, the lead)
    f := f || pg_temp.f201_eq('h link_pause looks ahead to a pause still to come', (select (prosrc like '%paused_from > v_today%')::text from pg_proc where oid = 'public.link_pause(text)'::regprocedure), 'true');
    f := f || pg_temp.f201_eq('h ... and no pause gives nothing', public.link_pause(tok)::text, null);

    if cardinality(f) > 0 then raise exception '201 FAILED: %', array_to_string(f, '; '); end if;
    raise exception 'undo';
  exception when others then
    if sqlerrm <> 'undo' then raise; end if;
  end;
  perform set_config('role', 'none', true);
  raise notice '201 CHECKS PASSED';
end
$t$;

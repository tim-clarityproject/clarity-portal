-- =============================================================================
-- 087_tax_year_and_leads_breakit_test.sql
-- Tries to get round supabase/migrations/087_tax_year_and_leads.sql. RUN ORDER: after 087 and its test. Dry run only,
-- on a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   1  nobody signed out, no client, no associate coach and no partner runs either new clean-up; the owner and the
--      server can
--   2  nobody but the clean-ups reads or writes the kept list, or calls the parts (tax year, kept until, last contact,
--      a lead's purge)
--   3  a coach can't delete a kept invoice early, nor move its day
--   4  a coach can't bring a lead's deletion forward by backdating it: any later contact still counts
--   5  a lead that became a client is never deleted by the leads clean-up, however old; another coach's recent lead
--      stays
--   6  a kept list row whose invoice went some other way goes with it (no row left behind, nothing stops the job)
--   7  one lead that can't be deleted doesn't stop the others
--   8  two leads, or two client records, can't be merged into each other (a loop would never be cleaned up)
--   9  a date typed in the future never keeps a lead: every date a coach can set counts no later than today
-- It ends with 087 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b87_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b87_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.b87_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.b87_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b87_try(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.b87_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); assoc_u uuid := gen_random_uuid(); partner_u uuid := gen_random_uuid(); client_u uuid := gen_random_uuid();
  gone_u uuid := gen_random_uuid();
  o uuid; a uuid; pa uuid;
  p_client uuid := gen_random_uuid(); p_gone uuid := gen_random_uuid();
  inv uuid; kept uuid;
  l_back uuid := gen_random_uuid(); l_won uuid := gen_random_uuid(); l_other uuid := gen_random_uuid(); l_plain uuid := gen_random_uuid();
  ago3 constant timestamptz := now() - interval '3 years';
  paid constant timestamptz := now() - interval '6 years' - interval '1 minute';
  fns text[] := array['public.money_records_purge_old()', 'public.leads_purge_old()'];
  parts text[] := array['public._uk_tax_year_end(timestamptz)', 'public._profile_money_kept_until(uuid)', 'public._lead_last_contact(uuid)',
                        'public._lead_purge(uuid)', 'public._profile_purge(uuid)'];
  fn text;
  got text;
begin
  begin
    perform pg_temp.b87_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (owner_u, 'owner.b087@example.invalid', 'authenticated', 'authenticated', now()),
      (assoc_u, 'assoc.b087@example.invalid', 'authenticated', 'authenticated', now()),
      (partner_u, 'partner.b087@example.invalid', 'authenticated', 'authenticated', now()),
      (client_u, 'client.b087@example.invalid', 'authenticated', 'authenticated', now()),
      (gone_u, 'gone.b087@example.invalid', 'authenticated', 'authenticated', now());
    -- An owner already there keeps the role (is_owner() asks for this database's owner): make this one the owner only
    -- when there is none.
    insert into public.coaches (user_id, role, display_first_name) values
      (owner_u, case when exists (select 1 from public.coaches where role = 'owner') then 'coach' else 'owner' end, 'Orla') returning id into o;
    insert into public.coaches (user_id, role, display_first_name) values (assoc_u, 'coach', 'Ash') returning id into a;
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pat') returning id into pa;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (id, coach_id, name, email, user_id) values
      (p_client, o, 'Client B087', 'client.b087@example.invalid', client_u),
      (p_gone, o, 'Gone B087', 'gone.b087@example.invalid', gone_u);
    perform set_config('clarity.linking', '', true);
    insert into public.coach_sessions (coach_id, profile_id, kind, starts_at, minutes, outcome, created_at) values (o, p_gone, 'coaching', paid, 60, 'held', paid);
    insert into public.invoices (coach_id, profile_id, kind, status, total_minor, paid_minor, payer_email, issued_on, paid_at, created_at)
      values (o, p_gone, 'one_off', 'paid', 50000, 50000, 'gone.b087@example.invalid', paid::date, paid, paid) returning id into inv;
    delete from auth.users where id = gone_u;
    perform pg_temp.b87_server();
    perform public.coaching_records_purge_old();
    perform pg_temp.b87_admin();
    select id into kept from public.money_records_kept where invoice_id = inv;

    -- 1: who may run them
    foreach fn in array fns loop
      perform pg_temp.b87_anon();
      got := pg_temp.b87_try('select ' || fn);
      perform pg_temp.b87_as(client_u);
      got := got || ':' || pg_temp.b87_try('select ' || fn);
      perform pg_temp.b87_as(assoc_u);
      got := got || ':' || pg_temp.b87_try('select ' || fn);
      perform pg_temp.b87_as(partner_u);
      got := got || ':' || pg_temp.b87_try('select ' || fn);
      perform pg_temp.b87_server();
      got := got || ':' || pg_temp.b87_try('select ' || fn);
      perform pg_temp.b87_admin();
      f := f || pg_temp.b87_eq('1 ' || fn || ': signed out, client, associate, partner refused; the server runs it', got, 'error 42501:error 42501:error 42501:error 42501:ok');
    end loop;
    if (select role from public.coaches where id = o) = 'owner' then
      perform pg_temp.b87_as(owner_u);
      f := f || pg_temp.b87_eq('1 the owner runs both', concat_ws(':', pg_temp.b87_try('select public.money_records_purge_old()'), pg_temp.b87_try('select public.leads_purge_old()')), 'ok:ok');
      perform pg_temp.b87_admin();
    end if;

    -- 2: the kept list and the parts
    f := f || pg_temp.b87_eq('2 the kept invoice is listed', (kept is not null)::text, 'true');
    perform pg_temp.b87_as(owner_u);
    f := f || pg_temp.b87_eq('2 a coach can''t read, add to, move or empty the kept list', concat_ws(':',
        pg_temp.b87_try('select count(*) from public.money_records_kept'),
        pg_temp.b87_try(format('insert into public.money_records_kept (invoice_id, keep_until) values (%L, current_date)', inv)),
        pg_temp.b87_try('update public.money_records_kept set keep_until = current_date - 1'),
        pg_temp.b87_try('delete from public.money_records_kept')), 'error 42501:error 42501:error 42501:error 42501');
    perform pg_temp.b87_anon();
    f := f || pg_temp.b87_eq('2 nor anyone signed out', pg_temp.b87_try('select count(*) from public.money_records_kept'), 'error 42501');
    perform pg_temp.b87_admin();
    foreach fn in array parts loop
      f := f || pg_temp.b87_eq('2 nobody calls ' || fn, concat_ws(':', has_function_privilege('anon', fn, 'execute'), has_function_privilege('authenticated', fn, 'execute'),
                                                                   has_function_privilege('service_role', fn, 'execute')), 'f:f:f');
    end loop;

    -- 3: a coach and the kept invoice
    perform pg_temp.b87_as(owner_u);
    perform pg_temp.b87_try(format('delete from public.invoices where id = %L', inv));
    perform pg_temp.b87_try(format('update public.invoices set paid_at = now() - interval ''20 years'' where id = %L', inv));
    perform pg_temp.b87_admin();
    f := f || pg_temp.b87_eq('3 a coach can''t delete the kept invoice early, nor move its day', (select concat_ws(':', count(*), bool_and(paid_at = paid)) from public.invoices where id = inv), '1:t');
    f := f || pg_temp.b87_eq('3 and its listed day stands', (select (keep_until = make_date(extract(year from public._uk_tax_year_end(paid))::int + 6, 4, 5))::text from public.money_records_kept where id = kept), 'true');

    -- 4, 5: leads
    insert into public.coach_leads (id, coach_id, name, email, created_at, last_contact_on) values
      (l_back, o, 'Back B087', 'back.b087@example.invalid', ago3, ago3::date),
      (l_plain, o, 'Plain B087', 'plain.b087@example.invalid', ago3, ago3::date),
      (l_other, a, 'Other B087', 'other.b087@example.invalid', now() - interval '1 month', (now() - interval '1 month')::date);
    insert into public.coach_leads (id, coach_id, name, email, created_at, last_contact_on, won_profile_id, won_at) values
      (l_won, o, 'Client B087', 'client.b087@example.invalid', now() - interval '10 years', (now() - interval '10 years')::date, p_client, now() - interval '10 years');
    -- Back: a call last month, then the coach sets its last contact and its own date back years.
    insert into public.coach_lead_events (coach_id, lead_id, kind, happened_at, happened_on, created_at)
      values (o, l_back, 'call', now() - interval '1 month', (now() - interval '1 month')::date, now() - interval '1 month');
    update public.coach_leads set last_contact_on = (now() - interval '9 years')::date where id = l_back;
    perform pg_temp.b87_server();
    perform public.leads_purge_old();
    perform pg_temp.b87_admin();
    f := f || pg_temp.b87_eq('4 backdating a lead doesn''t bring its deletion forward', (select count(*)::text from public.coach_leads where id = l_back), '1');
    f := f || pg_temp.b87_eq('5 a lead that became a client stays; another coach''s recent lead stays; an old plain one goes',
      concat_ws(':', (select count(*) from public.coach_leads where id = l_won), (select count(*) from public.coach_leads where id = l_other),
                     (select count(*) from public.coach_leads where id = l_plain)), '1:1:0');

    -- 6: the kept invoice goes some other way (as the database's owner would): its list row goes with it
    delete from public.invoices where id = inv;
    f := f || pg_temp.b87_eq('6 no row left behind', (select count(*)::text from public.money_records_kept where id = kept), '0');
    perform pg_temp.b87_server();
    f := f || pg_temp.b87_eq('6 and the job still runs', pg_temp.b87_try('select public.money_records_purge_old()'), 'ok');
    perform pg_temp.b87_admin();

    -- 7: one lead that can't be deleted doesn't stop the others (a lead whose proposal can't go: made to refuse here)
    insert into public.coach_leads (id, coach_id, name, email, created_at, last_contact_on) values
      (gen_random_uuid(), o, 'Stuck B087', 'stuck.b087@example.invalid', ago3, ago3::date),
      (l_plain, o, 'Plain B087', 'plain.b087@example.invalid', ago3, ago3::date);
    execute $q$create or replace function pg_temp.b87_refuse() returns trigger language plpgsql as $r$
      begin if old.name = 'Stuck B087' then raise exception 'refused here'; end if; return old; end $r$$q$;
    execute 'create trigger b87_refuse before delete on public.coach_leads for each row execute function pg_temp.b87_refuse()';
    perform pg_temp.b87_server();
    got := pg_temp.b87_try('select public.leads_purge_old()');
    perform pg_temp.b87_admin();
    execute 'drop trigger b87_refuse on public.coach_leads';
    f := f || pg_temp.b87_eq('7 the job runs, the stuck lead stays and the other goes', concat_ws(':', got,
        (select count(*) from public.coach_leads where name = 'Stuck B087'), (select count(*) from public.coach_leads where id = l_plain)), 'ok:1:0');

    -- 8: merge loops are refused
    insert into public.coach_leads (id, coach_id, name, email, created_at) values
      ('7e57bb87-0000-4000-8000-00000000b871', o, 'Loop A B087', 'loopa.b087@example.invalid', ago3),
      ('7e57bb87-0000-4000-8000-00000000b872', o, 'Loop B B087', 'loopb.b087@example.invalid', ago3);
    update public.coach_leads set merged_into = '7e57bb87-0000-4000-8000-00000000b872' where id = '7e57bb87-0000-4000-8000-00000000b871';
    f := f || pg_temp.b87_eq('8 two leads can''t be merged into each other',
      pg_temp.b87_try('update public.coach_leads set merged_into = ''7e57bb87-0000-4000-8000-00000000b871'' where id = ''7e57bb87-0000-4000-8000-00000000b872'''), 'error 23514');
    perform set_config('clarity.linking', 'on', true);
    f := f || pg_temp.b87_eq('8 nor two client records',
      concat_ws(':', pg_temp.b87_try(format('update public.client_profiles set merged_into = %L where id = %L', p_client, p_gone)),
                     left(pg_temp.b87_try(format('update public.client_profiles set merged_into = %L where id = %L', p_gone, p_client)), 5)), 'ok:error');
    perform set_config('clarity.linking', '', true);

    -- 9: future dates never keep a lead
    insert into public.coach_leads (id, coach_id, name, email, created_at, last_contact_on, cold_at) values
      ('7e57bb87-0000-4000-8000-00000000b873', o, 'Future B087', 'future.b087@example.invalid', ago3, '2099-01-01', '2099-01-01');
    insert into public.proposals (coach_id, lead_id, title, created_at) values (o, '7e57bb87-0000-4000-8000-00000000b873', 'Future proposal B087', '2099-01-01');
    f := f || pg_temp.b87_eq('9 a future date counts as today, no later', (public._lead_last_contact('7e57bb87-0000-4000-8000-00000000b873') <= now())::text, 'true');

    raise exception 'undo' using errcode = 'P0087';
  exception when sqlstate 'P0087' then
    perform pg_temp.b87_admin();
  end;
  f := f || pg_temp.b87_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.b087@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'087 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '087 BREAK-IT CHECKS PASSED';
end
$t$;

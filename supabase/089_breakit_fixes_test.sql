-- =============================================================================
-- 089_breakit_fixes_test.sql
-- Checks supabase/migrations/089_breakit_fixes.sql. RUN ORDER: after 089 (twice is fine), then
-- 089_breakit_fixes_breakit_test.sql. Dry run only, on a local stand-in or the test project. Everything it makes is
-- undone at the end.
--
-- WHAT IT CHECKS
--   a  a client who signed an agreement can delete their account; the signing record stays exactly as signed
--   b  a cancelled, an expired and an ended coaching agreement each give no portal level; a signed one gives Executive
--   c  no new one-click link for someone who deleted their account; their coach still makes links for other clients
--   d  a second waiting ZIP replaces the first, so one person keeps one file at a time
--   e  089 is recorded
-- It ends with 089 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.c89_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.c89_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.c89_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); c uuid; client_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid();
  p uuid := gen_random_uuid(); p_other uuid := gen_random_uuid(); a uuid; v uuid;
  terms constant jsonb := '{"kind":"sessions","coaching":"6-month coaching","sessions":12,"minutes":60,"noticeHours":24,"startsOn":"2027-01-04","endsOn":"2027-06-18","settle":"full","offerUpfront":false}';
  clauses constant jsonb := '[{"key":"coaching","number":1,"title":"The coaching","paragraphs":[{"text":"You have 12 coaching sessions.","why":null}]}]';
  zip bytea := '\x504b0304'::bytea || convert_to(repeat('x', 40), 'UTF8') || '\x504b0506'::bytea || '\x000000000000000000000000000000000000'::bytea;
  st text; lvl text; msg text; id1 uuid; id2 uuid;
begin
  begin
    perform pg_temp.c89_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'coach.c089@example.invalid', 'authenticated', 'authenticated', now()),
      (client_u, 'client.c089@example.invalid', 'authenticated', 'authenticated', now()),
      (other_u, 'other.c089@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Cleo') returning id into c;
    insert into public.coach_authenticators (user_id, factor_id) values (coach_u, gen_random_uuid()) on conflict do nothing;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (id, coach_id, name, email, user_id) values
      (p, c, 'Client C089', 'client.c089@example.invalid', client_u),
      (p_other, c, 'Other C089', 'other.c089@example.invalid', other_u);
    perform set_config('clarity.linking', '', true);
    insert into public.coach_clients (coach_id, client_id) values (c, client_u);
    insert into public.coach_sessions (coach_id, profile_id, kind, starts_at, minutes, outcome, created_at)
      values (c, p, 'coaching', now() - interval '20 days', 60, 'held', now() - interval '20 days');
    insert into public.agreements (coach_id, profile_id, status) values (c, p, 'signed') returning id into a;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at,
                                           client_signed_at, signed_name, signed_email, signed_user_id, fingerprint)
      values (a, c, 1, 'signed', terms, clauses, 960000, now() - interval '30 days', now() - interval '30 days', now() - interval '29 days',
              'Client C089', 'client.c089@example.invalid', client_u, repeat('c', 64)) returning id into v;
    update public.agreements set current_version = 1 where id = a;

    -- b: the portal level by the agreement's status
    foreach st in array array['signed', 'cancelled', 'expired', 'ended'] loop
      perform pg_temp.c89_admin();
      update public.agreements set status = st where id = a;
      perform pg_temp.c89_as(client_u);
      lvl := public.my_portal_level() ->> 'level';
      f := f || pg_temp.c89_eq('b level with the agreement ' || st, lvl, case st when 'signed' then 'executive' else 'free' end);
    end loop;
    perform pg_temp.c89_admin();
    update public.agreements set status = 'signed' where id = a;

    -- d: one waiting ZIP each
    perform pg_temp.c89_as(client_u);
    id1 := public.data_export_keep(zip, 'first.zip', null);
    id2 := public.data_export_keep(zip, 'second.zip', null);
    perform pg_temp.c89_admin();
    f := f || pg_temp.c89_eq('d the second replaced the first', (select string_agg(file_name, ',') from public.data_exports where owner = client_u and taken_at is null), 'second.zip');
    f := f || pg_temp.c89_eq('d the first is emptied, still counted', (select concat_ws(':', octet_length(e.zip)::text, (e.taken_at is not null)::text) from public.data_exports e where e.id = id1), '0:true');

    -- a: the account is deleted, the signing record unchanged
    delete from auth.users where id = client_u;
    f := f || pg_temp.c89_eq('a the account is gone', (select count(*)::text from auth.users where id = client_u), '0');
    f := f || pg_temp.c89_eq('a the signing record is as signed', (select concat_ws(':', status, (signed_user_id = client_u)::text, signed_name, (fingerprint = repeat('c', 64))::text) from public.agreement_versions where id = v),
      'signed:true:Client C089:true');
    f := f || pg_temp.c89_eq('a the coaching record stays, marked', (select (account_deleted_at is not null)::text from public.client_profiles where id = p), 'true');

    -- c: links
    perform pg_temp.c89_as(coach_u);
    begin
      perform public.link_make(p, 'summary', null);
      f := f || array['c a link was made for a deleted account'];
    exception when others then msg := sqlerrm;
    end;
    f := f || pg_temp.c89_eq('c refused in plain words', (msg like '%deleted their portal account%')::text, 'true');
    f := f || pg_temp.c89_eq('c no link made', (select count(*)::text from public.one_click_links where profile_id = p and ended_at is null), '0');
    begin
      perform public.link_make(p_other, 'summary', null);
      msg := 'made';
    exception when others then msg := sqlerrm;
    end;
    f := f || pg_temp.c89_eq('c links for other clients still made', msg, 'made');

    raise exception 'undo' using errcode = 'P0089';
  exception when sqlstate 'P0089' then
    perform pg_temp.c89_admin();
  end;
  f := f || pg_temp.c89_eq('e 089 is recorded', (select count(*)::text from public.migration_log where number = 89), '1');
  f := f || pg_temp.c89_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.c089@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'089 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '089 CHECKS PASSED';
end
$t$;

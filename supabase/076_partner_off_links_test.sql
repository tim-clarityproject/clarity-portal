-- =============================================================================
-- 076_partner_off_links_test.sql
-- Checks supabase/migrations/076_partner_off_links.sql. RUN ORDER: after 076 (twice is fine), then
-- 076_partner_off_links_breakit_test.sql. Dry run only, on a local stand-in or the test project. Everything it makes
-- is undone at the end.
--
-- WHAT IT CHECKS
--   a  while the partner is on, their links open, say who sent them and haven't ended
--   b  switched off: a link nobody has started has ended (with the partner's first name), opens nothing, saves
--      nothing, names nobody on the welcome, and counts no wrong attempt
--   c  switched off: a guest who has started carries on, finishes, and the answers still go to the partner; the email
--      server is told the partner is off, so the owner gets nothing
--   d  switched back on: the unstarted link works again
--   e  an ordinary coach switched off: their links are unchanged
--   f  the partner's account gone: an unstarted link has ended, with the name it was sent under
--   g  076 is recorded
--   (c also: the email server learns the partner's own time zone, and the owner's, for the days in their emails)
-- It ends with 076 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
-- 092: a partner works only once they have signed the current partner agreement. Each partner this test makes signs it
-- here (undone with everything else at the end); before 092 there is nothing to sign.
create or replace function pg_temp.sign_092() returns void language plpgsql as $f$
begin
  if to_regclass('public.partner_agreement_signatures') is null then
    return;
  end if;
  execute $s$insert into public.partner_agreement_signatures (coach_id, user_id, version, party_name, registered_address, signer_name,
      signer_role, signed_name, signed_text, text_sha256, published_at, signed_for)
    select c.id, c.user_id, v.version, 'A test partner', 'A test address', 'A test signer', 'Director', 'A test signer', 'A test',
           repeat('0', 64), v.published_at, v.signed_for
      from public.coaches c cross join (select * from public.partner_agreement_versions order by version desc limit 1) v
     where c.role = 'partner'
    on conflict (coach_id, version) do nothing$s$;
end $f$;

create or replace function pg_temp.p76_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.p76_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.p76_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.p76_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.p76_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  partner_u uuid := gen_random_uuid(); assoc_u uuid := gen_random_uuid();
  partner_c uuid; assoc_c uuid;
  em_new constant text := 'new.p076@example.invalid';
  em_go  constant text := 'going.p076@example.invalid';
  em_co  constant text := 'coach.p076@example.invalid';
  l_new jsonb; l_go jsonb; l_co jsonb;
  t_new text; t_go text; t_co text;
  answers constant jsonb := '{"objective": "076 test objective", "csfs": [{"id": "f1", "text": "076 test CSF"}], "projects": [{"id": "p1", "text": "076 test project"}]}';
  r jsonb;
begin
  begin
    perform pg_temp.p76_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (partner_u, 'partners-076-partner@example.invalid', 'authenticated', 'authenticated', now()),
      (assoc_u, 'partners-076-assoc@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pax') returning id into partner_c;
    perform pg_temp.sign_092();
    insert into public.coaches (user_id, role, display_first_name) values (assoc_u, 'coach', 'Ari') returning id into assoc_c;
    insert into public.coach_settings (coach_id, time_zone) values (partner_c, 'America/New_York')
      on conflict (coach_id) do update set time_zone = excluded.time_zone;

    perform pg_temp.p76_as(partner_u);
    l_new := public.partner_hc_create('Harbour Rowing', em_new);
    l_go := public.partner_hc_create('Calder Wolfe', em_go);
    l_co := public.partner_hc_create('Tessaline', em_co);
    t_new := l_new ->> 'token'; t_go := l_go ->> 'token'; t_co := l_co ->> 'token';
    -- The third stands for an ordinary coach's link (e).
    perform pg_temp.p76_admin();
    update public.alignment_sessions set coach_user_id = assoc_u, coach_name = 'Ari', partner_owned = false where token = t_co;

    -- a
    perform pg_temp.p76_anon();
    f := f || pg_temp.p76_eq('a not ended', public.alignment_link_ended(t_new)::text, '{"ended": false}');
    f := f || pg_temp.p76_eq('a who sent it', public.alignment_sender(t_new), 'Pax');
    f := f || pg_temp.p76_eq('a it opens', (public.alignment_open(t_new, em_new, l_new ->> 'access_code') ->> 'ok'), 'true');
    -- The second guest starts (their first answer saves).
    f := f || pg_temp.p76_eq('a the second guest starts',
      public.alignment_save(t_go, em_go, l_go ->> 'access_code', answers, null, 0, false) ->> 'status', 'in_progress');

    -- b
    perform pg_temp.p76_admin();
    update public.coaches set active = false where id = partner_c;
    update public.coaches set active = false where id = assoc_c;
    perform pg_temp.p76_anon();
    r := public.alignment_link_ended(t_new);
    f := f || pg_temp.p76_eq('b an unstarted link has ended, with the name', concat_ws(':', r ->> 'ended', r ->> 'name'), 'true:Pax');
    f := f || pg_temp.p76_eq('b no name on the welcome', coalesce(public.alignment_sender(t_new), '-'), '-');
    r := public.alignment_open(t_new, em_new, l_new ->> 'access_code');
    f := f || pg_temp.p76_eq('b it opens nothing', concat_ws(':', r ->> 'ok', r ->> 'error', r ->> 'name', r ? 'data'), 'false:ended:Pax:f');
    f := f || pg_temp.p76_eq('b its words', r ->> 'message', 'This link has ended. Ask Pax for a new one.');
    r := public.alignment_save(t_new, em_new, l_new ->> 'access_code', answers, null, 0, true);
    f := f || pg_temp.p76_eq('b it saves nothing', r ->> 'error', 'ended');
    f := f || pg_temp.p76_eq('b sharing and emails refused too', concat_ws(':',
      public.alignment_set_sharing(t_new, em_new, l_new ->> 'access_code', false) ->> 'error',
      public.alignment_email_check(t_new, em_new, l_new ->> 'access_code', 'link') ->> 'error'), 'ended:ended');
    perform pg_temp.p76_admin();
    f := f || pg_temp.p76_eq('b nothing changed on the link', (select concat_ws(':', status, version, failed_attempts, shared_with_coach, coalesce(jsonb_array_length(link_emails), 0)) from public.alignment_sessions where token = t_new), 'invited:0:0:t:0');

    -- c
    perform pg_temp.p76_anon();
    f := f || pg_temp.p76_eq('c the started guest still opens', public.alignment_link_ended(t_go) ->> 'ended', 'false');
    f := f || pg_temp.p76_eq('c ... and the welcome still names the partner', public.alignment_sender(t_go), 'Pax');
    r := public.alignment_open(t_go, em_go, l_go ->> 'access_code');
    f := f || pg_temp.p76_eq('c ... with their answers', concat_ws(':', r ->> 'ok', r -> 'data' ->> 'objective'), 'true:076 test objective');
    f := f || pg_temp.p76_eq('c ... and finishes', public.alignment_save(t_go, em_go, l_go ->> 'access_code', answers, null, 1, true) ->> 'status', 'complete');
    f := f || pg_temp.p76_eq('c ... the finished email may go', public.alignment_email_check(t_go, em_go, l_go ->> 'access_code', 'complete') ->> 'has_coach', 'true');
    perform pg_temp.p76_server();
    r := public.alignment_recipients(t_go);
    f := f || pg_temp.p76_eq('c the answers go to the partner, and the owner is told nothing', concat_ws(':', r ->> 'ok', r ->> 'coach_email', r ->> 'partner_owned', r ->> 'partner_off'),
      'true:partners-076-partner@example.invalid:true:true');
    f := f || pg_temp.p76_eq('c the readers'' own zones for the email''s days and times', concat_ws(':', r ->> 'coach_zone', r ? 'owner_zone'), 'America/New_York:t');

    -- d
    perform pg_temp.p76_admin();
    update public.coaches set active = true where id = partner_c;
    perform pg_temp.p76_anon();
    f := f || pg_temp.p76_eq('d switched back on, it works again', concat_ws(':', public.alignment_link_ended(t_new) ->> 'ended', public.alignment_sender(t_new),
      public.alignment_open(t_new, em_new, l_new ->> 'access_code') ->> 'ok'), 'false:Pax:true');
    perform pg_temp.p76_server();
    f := f || pg_temp.p76_eq('d the partner is on again for the email server', public.alignment_recipients(t_go) ->> 'partner_off', 'false');

    -- e (the associate is still switched off)
    perform pg_temp.p76_anon();
    f := f || pg_temp.p76_eq('e an ordinary coach''s link is unchanged', concat_ws(':', public.alignment_link_ended(t_co) ->> 'ended', public.alignment_sender(t_co),
      public.alignment_open(t_co, em_co, l_co ->> 'access_code') ->> 'ok'), 'false:Ari:true');
    perform pg_temp.p76_server();
    f := f || pg_temp.p76_eq('e ... and never partner_off', public.alignment_recipients(t_co) ->> 'partner_off', 'false');

    -- f
    perform pg_temp.p76_admin();
    delete from public.coaches where id = partner_c;
    update public.alignment_sessions set coach_user_id = null where coach_user_id = partner_u;
    perform pg_temp.p76_anon();
    r := public.alignment_link_ended(t_new);
    f := f || pg_temp.p76_eq('f the account gone: ended, under the name it was sent with', concat_ws(':', r ->> 'ended', r ->> 'name'), 'true:Pax');
    f := f || pg_temp.p76_eq('f ... and it opens nothing', public.alignment_open(t_new, em_new, l_new ->> 'access_code') ->> 'error', 'ended');

    raise exception 'undo' using errcode = 'P0076';
  exception when sqlstate 'P0076' then
    perform pg_temp.p76_admin();
  end;
  f := f || pg_temp.p76_eq('g 076 is recorded', (select count(*)::text from public.migration_log where number = 76), '1');
  f := f || pg_temp.p76_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'partners-076-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'076 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '076 CHECKS PASSED';
end
$t$;

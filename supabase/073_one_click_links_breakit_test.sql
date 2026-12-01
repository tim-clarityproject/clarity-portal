-- =============================================================================
-- 073_one_click_links_breakit_test.sql
-- Tries to break supabase/migrations/073_one_click_links.sql. RUN ORDER: after 073 and its own test. Dry run only, on
-- a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   a  addresses that aren't a link: too short, capitals, other letters, a quote mark, a guess one character off
--   b  reading or writing the links table without the functions: signed out, as the client, as another coach, as the
--      coach before their 6-digit code
--   c  a client making a link; a coach making one for another coach's client, for another client's thing, for a client
--      with no email, or a summary link that's switched off
--   d  using a link for another kind's work (booking from a summary link, moving from a booking link, signing from a
--      session link, times from an agreement link)
--   e  a client merged away, moved to another coach, or a coach no longer active: the link opens nothing
--   f  signing: a changed fingerprint, no signature, both a drawing and a typed name, a picture that isn't a PNG, a name
--      that's too short or has angle brackets, a change still waiting, a run-out link, a newer version, a version past
--      its day; and a summary item from another client
--   g  asking for changes: empty words, the same clause twice, an eleventh, after signing
--   h  Send my new link: signed out or as a client (refused), for a link still open (nothing made), for an ended link
--   i  moving or cancelling a session that has been held, or one cancelled already; booking off the quarter hour; a
--      booking inside the 14 days to change their mind
-- It ends with the notice 073 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b73_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b73_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.b73_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.b73_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b73_user(p_label text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at)
  values (u, 'links-073b-' || p_label || '-' || u || '@example.invalid', 'authenticated', 'authenticated', now());
  return u;
end $f$;
create or replace function pg_temp.b73_n(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.b73_rows(p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return 'error ' || sqlstate;
end $f$;
-- Refused, or no rows: either way nothing.
create or replace function pg_temp.b73_none(p text) returns text language sql as $f$
  select case when p in ('0', 'null', 'error 42501') or p like 'error %' then 'nothing' else p end;
$f$;
create or replace function pg_temp.b73_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want
              then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))]
              else '{}'::text[] end;
$f$;
create or replace function pg_temp.b73_png() returns text language sql as $f$
  select 'data:image/png;base64,' || repeat('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg', 3) || '==';
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid; other_u uuid; sam_u uuid; c uuid; c2 uuid;
  p_sam uuid := gen_random_uuid(); p_zed uuid := gen_random_uuid(); p_other uuid := gen_random_uuid(); p_nomail uuid := gen_random_uuid();
  eng uuid := gen_random_uuid();
  a_sam uuid; v1 uuid; v2 uuid; a_zed uuid; v_zed uuid;
  s_held uuid := gen_random_uuid(); s_zed uuid := gen_random_uuid(); s_up uuid := gen_random_uuid();
  terms jsonb := '{"kind":"sessions","coaching":"6-month coaching","sessions":12,"minutes":60,"settle":"full","offerUpfront":false}';
  clauses jsonb := '[{"key":"coaching","number":1,"title":"The coaching","paragraphs":[{"text":"You have 12 coaching sessions.","why":null}]}]';
  tok text; tok_sum text; tok_sess text; tok_book text; tok_zed text; tok_up text;
  fp text;
  j jsonb;
  i integer;
  lid uuid;
begin
  begin
    perform pg_temp.b73_admin();
    coach_u := pg_temp.b73_user('cory'); other_u := pg_temp.b73_user('olly'); sam_u := pg_temp.b73_user('sam');
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Cory') returning id into c;
    insert into public.coaches (user_id, role, display_first_name) values (other_u, 'coach', 'Olly') returning id into c2;
    insert into public.coach_settings (coach_id, time_zone, working_hours) values (c, 'Europe/London',
      '{"mon":{"from":"08:00","to":"18:00"},"tue":{"from":"08:00","to":"18:00"},"wed":{"from":"08:00","to":"18:00"},"thu":{"from":"08:00","to":"18:00"},"fri":{"from":"08:00","to":"18:00"},"sat":{"from":"08:00","to":"18:00"},"sun":{"from":"08:00","to":"18:00"}}');
    insert into public.client_profiles (id, coach_id, name, email, time_zone) values
      (p_sam, c, 'Sam Breakit', 'sam.b073@example.invalid', 'Europe/London'),
      (p_zed, c, 'Zed Breakit', 'zed.b073@example.invalid', 'Europe/London'),
      (p_other, c2, 'Ola Elsewhere', 'ola.b073@example.invalid', 'Europe/London'),
      (p_nomail, c, 'Noa Nomail', null, 'Europe/London');
    perform set_config('clarity.linking', 'on', true);
    update public.client_profiles set user_id = sam_u where id = p_sam;
    perform set_config('clarity.linking', '', true);
    insert into public.engagements (id, coach_id, profile_id, kind, sessions_total, default_minutes) values (eng, c, p_sam, 'sessions', 12, 60);
    insert into public.agreements (coach_id, profile_id, status) values (c, p_sam, 'sent') returning id into a_sam;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at)
      values (a_sam, c, 1, 'sent', terms, clauses, 960000, now(), now()) returning id into v1;
    insert into public.agreements (coach_id, profile_id, status) values (c, p_zed, 'sent') returning id into a_zed;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at)
      values (a_zed, c, 1, 'sent', terms, clauses, 960000, now(), now()) returning id into v_zed;
    insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes, outcome) values
      (s_held, c, p_sam, eng, 'coaching', now() - interval '3 days', 60, 'held');
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes, outcome, recap) values
      (s_zed, c, p_zed, 'coaching', now() - interval '5 days', 60, 'held', 'Zed''s own summary.');
    insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes) values
      (s_up, c, p_sam, eng, 'coaching', date_trunc('hour', now()) + interval '6 days' + interval '2 hours', 60);
    perform set_config('clarity.sending', 'on', true);
    update public.coach_sessions set recap_sent_at = now() - interval '4 days' where id = s_zed;
    perform set_config('clarity.sending', '', true);

    perform pg_temp.b73_as(coach_u);
    tok := public.link_make(p_sam, 'agreement', v1) ->> 'token';
    tok_sum := public.link_make(p_sam, 'summary') ->> 'token';
    tok_sess := public.link_make(p_sam, 'session', s_held) ->> 'token';
    tok_up := public.link_make(p_sam, 'session', s_up) ->> 'token';
    tok_book := public.link_make(p_sam, 'book') ->> 'token';
    tok_zed := public.link_make(p_zed, 'agreement', v_zed) ->> 'token';

    -- a: addresses that aren't a link
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('a too short', coalesce(public.link_open(left(tok, 63))::text, 'nothing'), 'nothing');
    f := f || pg_temp.b73_eq('a in capitals', coalesce(public.link_open(upper(tok))::text, 'nothing'), 'nothing');
    f := f || pg_temp.b73_eq('a one character off', coalesce(public.link_open(left(tok, 63) || case when right(tok, 1) = 'a' then 'b' else 'a' end)::text, 'nothing'), 'nothing');
    f := f || pg_temp.b73_eq('a a quote mark', coalesce(public.link_open(left(tok, 62) || '''''')::text, 'nothing'), 'nothing');
    f := f || pg_temp.b73_eq('a nothing at all', coalesce(public.link_open(null)::text, 'nothing'), 'nothing');
    f := f || pg_temp.b73_eq('a a guess books nothing', public.link_book(repeat('a', 64), now() + interval '3 days') ->> 'status', 'ended');

    -- b: the table without the functions
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('b signed out reads no links', pg_temp.b73_none(pg_temp.b73_n('select count(*)::text from public.one_click_links')), 'nothing');
    perform pg_temp.b73_as(sam_u);
    f := f || pg_temp.b73_eq('b the client reads no links', pg_temp.b73_none(pg_temp.b73_n('select count(*)::text from public.one_click_links')), 'nothing');
    f := f || pg_temp.b73_eq('b the client reads no signatures', pg_temp.b73_none(pg_temp.b73_n('select count(*)::text from public.link_signatures')), 'nothing');
    perform pg_temp.b73_as(other_u);
    f := f || pg_temp.b73_eq('b another coach reads none of them', pg_temp.b73_none(pg_temp.b73_n(format('select count(*)::text from public.one_click_links where coach_id = %L', c))), 'nothing');
    perform pg_temp.b73_as(coach_u);
    f := f || pg_temp.b73_eq('b the coach can''t write one by hand', pg_temp.b73_none(pg_temp.b73_rows(format(
      'insert into public.one_click_links (coach_id, profile_id, kind, email, expires_at) values (%L, %L, ''book'', ''x@example.invalid'', now() + interval ''1 day'')', c, p_sam))), 'nothing');
    f := f || pg_temp.b73_eq('b nor stretch one past its 90 days', pg_temp.b73_none(pg_temp.b73_rows(format(
      'update public.one_click_links set expires_at = now() + interval ''10 years'' where token = %L', tok))), 'nothing');
    f := f || pg_temp.b73_eq('b nor delete one', pg_temp.b73_none(pg_temp.b73_rows(format('delete from public.one_click_links where token = %L', tok))), 'nothing');
    perform pg_temp.b73_as(coach_u, 'aal1');
    f := f || pg_temp.b73_eq('b before the 6-digit code the coach reads none', pg_temp.b73_none(pg_temp.b73_n('select count(*)::text from public.one_click_links')), 'nothing');

    -- c: ending links: only their own coach, with the code
    perform pg_temp.b73_admin();
    lid := (select id from public.one_click_links where token = tok_up);
    perform pg_temp.b73_as(other_u);
    f := f || pg_temp.b73_eq('c another coach can''t end a link', pg_temp.b73_n(format('select public.link_end(%L)::text', lid)), 'false');
    perform pg_temp.b73_admin();
    f := f || pg_temp.b73_eq('c and it stays open', (select coalesce(ended_at::text, 'open') from public.one_click_links where id = lid), 'open');
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('c nor anyone signed out', pg_temp.b73_none(pg_temp.b73_n(format('select public.link_end(%L)::text', gen_random_uuid()))), 'nothing');

    -- c: making links
    perform pg_temp.b73_as(sam_u);
    f := f || pg_temp.b73_eq('c a client can''t make a link', pg_temp.b73_none(pg_temp.b73_n(format('select public.link_make(%L, ''book'')::text', p_sam))), 'nothing');
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('c nor anyone signed out', pg_temp.b73_none(pg_temp.b73_n(format('select public.link_make(%L, ''book'')::text', p_sam))), 'nothing');
    perform pg_temp.b73_as(other_u);
    f := f || pg_temp.b73_eq('c another coach can''t make one for this coach''s client', pg_temp.b73_none(pg_temp.b73_n(format('select public.link_make(%L, ''book'')::text', p_sam))), 'nothing');
    perform pg_temp.b73_as(coach_u);
    f := f || pg_temp.b73_eq('c nor for another client''s agreement', pg_temp.b73_n(format('select public.link_make(%L, ''agreement'', %L)::text', p_sam, v_zed)), 'error 22023');
    f := f || pg_temp.b73_eq('c nor another client''s session', pg_temp.b73_n(format('select public.link_make(%L, ''session'', %L)::text', p_sam, s_zed)), 'error 22023');
    f := f || pg_temp.b73_eq('c nor a client with no email', pg_temp.b73_n(format('select public.link_make(%L, ''book'')::text', p_nomail)), 'error 22023');
    f := f || pg_temp.b73_eq('c nor a kind that isn''t one', pg_temp.b73_n(format('select public.link_make(%L, ''invoice'')::text', p_sam)), 'error 22023');
    f := f || pg_temp.b73_eq('c nor a booking link with a thing named', pg_temp.b73_n(format('select public.link_make(%L, ''book'', %L)::text', p_sam, v1)), 'error 22023');
    update public.client_profiles set summary_links_off = true where id = p_zed;
    f := f || pg_temp.b73_eq('c nor a summary link switched off', pg_temp.b73_n(format('select public.link_make(%L, ''summary'')::text', p_zed)), 'error CC409');
    update public.client_profiles set summary_links_off = false where id = p_zed;

    -- d: one link, one thing
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('d booking from a summary link', public.link_book(tok_sum, now() + interval '3 days') ->> 'status', 'ended');
    f := f || pg_temp.b73_eq('d moving from a booking link', public.link_move(tok_book, now() + interval '3 days') ->> 'status', 'not_found');
    f := f || pg_temp.b73_eq('d cancelling from an agreement link', public.link_cancel(tok, true) ->> 'status', 'not_found');
    f := f || pg_temp.b73_eq('d signing from a session link', pg_temp.b73_n(format('select public.link_sign(%L, ''Sam Breakit'', %L, null, %L)::text', tok_up, pg_temp.b73_png(), repeat('a', 64))), 'error P0002');
    f := f || pg_temp.b73_eq('d times from an agreement link', (select count(*)::text from public.link_times(tok, now(), now() + interval '20 days')), '0');
    f := f || pg_temp.b73_eq('d asking a change from a summary link', pg_temp.b73_n(format('select public.link_ask_change(%L, ''coaching'', ''x'')::text', tok_sum)), 'error P0002');
    f := f || pg_temp.b73_eq('d another client''s summary through this link', coalesce(public.link_open(tok_sum, s_zed) -> 'summary' ->> 'recap', 'nothing'), 'nothing');

    -- f: signing
    perform pg_temp.b73_anon();
    fp := public.link_open(tok) ->> 'fingerprint';
    f := f || pg_temp.b73_eq('f a changed fingerprint', pg_temp.b73_n(format('select public.link_sign(%L, ''Sam Breakit'', %L, null, %L)::text', tok, pg_temp.b73_png(), repeat('0', 64))), 'error CC409');
    f := f || pg_temp.b73_eq('f no signature', pg_temp.b73_n(format('select public.link_sign(%L, ''Sam Breakit'', null, null, %L)::text', tok, fp)), 'error 22023');
    f := f || pg_temp.b73_eq('f both a drawing and a typed name', pg_temp.b73_n(format('select public.link_sign(%L, ''Sam Breakit'', %L, ''Sam Breakit'', %L)::text', tok, pg_temp.b73_png(), fp)), 'error 22023');
    f := f || pg_temp.b73_eq('f a picture that isn''t a PNG', pg_temp.b73_n(format('select public.link_sign(%L, ''Sam Breakit'', %L, null, %L)::text', tok, 'data:image/svg+xml;base64,' || repeat('PHN2Zz48L3N2Zz4', 20), fp)), 'error 22023');
    f := f || pg_temp.b73_eq('f a name too short', pg_temp.b73_n(format('select public.link_sign(%L, ''S'', %L, null, %L)::text', tok, pg_temp.b73_png(), fp)), 'error 22023');
    f := f || pg_temp.b73_eq('f a name with angle brackets', pg_temp.b73_n(format('select public.link_sign(%L, ''<b>Sam</b>'', %L, null, %L)::text', tok, pg_temp.b73_png(), fp)), 'error 22023');
    f := f || pg_temp.b73_eq('f a typed signature of invisible marks only',
      pg_temp.b73_n(format('select public.link_sign(%L, ''Sam Breakit'', null, %L, %L)::text', tok, U&'\200B\200B\200B\200B', fp)), 'error 22023');
    f := f || pg_temp.b73_eq('f a typed signature with angle brackets', pg_temp.b73_n(format('select public.link_sign(%L, ''Sam Breakit'', null, ''<script>'', %L)::text', tok, fp)), 'error 22023');
    perform public.link_ask_change(tok, 'coaching', 'Every 3 weeks, please.');
    f := f || pg_temp.b73_eq('f a change still waiting', pg_temp.b73_n(format('select public.link_sign(%L, ''Sam Breakit'', %L, null, %L)::text', tok, pg_temp.b73_png(), fp)), 'error CC409');
    perform pg_temp.b73_admin();
    update public.agreement_change_requests set answered_at = now() where version_id = v1;
    update public.one_click_links set created_at = now() - interval '91 days', expires_at = now() - interval '1 day' where token = tok;
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('f a run-out link', pg_temp.b73_n(format('select public.link_sign(%L, ''Sam Breakit'', %L, null, %L)::text', tok, pg_temp.b73_png(), fp)), 'error CC409');
    perform pg_temp.b73_admin();
    update public.one_click_links set created_at = now(), expires_at = now() + interval '90 days' where token = tok;
    update public.agreement_versions set expires_on = (now() at time zone 'Europe/London')::date - 1 where id = v1;
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('f a version past its day', pg_temp.b73_n(format('select public.link_sign(%L, ''Sam Breakit'', %L, null, %L)::text', tok, pg_temp.b73_png(), fp)), 'error CC409');
    perform pg_temp.b73_admin();
    update public.agreement_versions set expires_on = null where id = v1;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at)
      values (a_sam, c, 2, 'sent', terms, clauses, 900000, now(), now()) returning id into v2;
    update public.agreements set current_version = 2 where id = a_sam;
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('f a newer version is out', pg_temp.b73_n(format('select public.link_sign(%L, ''Sam Breakit'', %L, null, %L)::text', tok, pg_temp.b73_png(), fp)), 'error CC409');
    perform pg_temp.b73_admin();
    f := f || pg_temp.b73_eq('f nothing was signed by any of it', concat_ws(':', (select count(*) from public.link_signatures where version_id in (v1, v2)),
      (select count(*) from public.agreement_versions where agreement_id = a_sam and client_signed_at is not null)), '0:0');

    -- g: asking for changes (Zed's agreement)
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('g empty words', pg_temp.b73_n(format('select public.link_ask_change(%L, ''coaching'', ''   '')::text', tok_zed)), 'error 22023');
    perform public.link_ask_change(tok_zed, 'coaching', 'A first change.');
    f := f || pg_temp.b73_eq('g the same clause twice', pg_temp.b73_n(format('select public.link_ask_change(%L, ''coaching'', ''Again.'')::text', tok_zed)), 'error CC409');
    perform public.link_ask_change(tok_zed, 'clause_long', repeat('x', 3000));
    perform pg_temp.b73_admin();
    f := f || pg_temp.b73_eq('g words past 2,000 characters are cut to 2,000', (select max(char_length(words))::text from public.agreement_change_requests r where r.version_id = v_zed), '2000');
    perform pg_temp.b73_anon();
    for i in 1..8 loop perform public.link_ask_change(tok_zed, 'clause_' || i, 'Change ' || i); end loop;
    f := f || pg_temp.b73_eq('g an eleventh', pg_temp.b73_n(format('select public.link_ask_change(%L, ''clause_x'', ''One more.'')::text', tok_zed)), 'error CC409');

    -- h: Send my new link
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('h signed out can''t ask for one directly', pg_temp.b73_none(pg_temp.b73_n(format('select public.link_renew(%L)::text', tok_up))), 'nothing');
    perform pg_temp.b73_as(sam_u);
    f := f || pg_temp.b73_eq('h nor the client', pg_temp.b73_none(pg_temp.b73_n(format('select public.link_renew(%L)::text', tok_up))), 'nothing');
    perform pg_temp.b73_server();
    f := f || pg_temp.b73_eq('h a link still open makes nothing new', public.link_renew(tok_up) ->> 'status', 'open');
    perform pg_temp.b73_admin();
    update public.one_click_links set ended_at = now(), created_at = now() - interval '91 days', expires_at = now() - interval '1 day' where token = tok_book;
    perform pg_temp.b73_server();
    f := f || pg_temp.b73_eq('h an ended link makes nothing new', public.link_renew(tok_book) ->> 'status', 'ended');
    f := f || pg_temp.b73_eq('h and the server''s view never hands back the token', (public.link_server_view(tok_up)::text like '%' || tok_up || '%')::text, 'false');

    -- i: sessions and booking
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('i a session already held can''t move', public.link_move(tok_sess, now() + interval '3 days') ->> 'status', 'not_found');
    f := f || pg_temp.b73_eq('i nor be cancelled', public.link_cancel(tok_sess, true) ->> 'status', 'not_found');
    f := f || pg_temp.b73_eq('i a move off the quarter hour', public.link_move(tok_up, date_trunc('hour', now()) + interval '4 days 7 minutes') ->> 'status', 'quarter');
    f := f || pg_temp.b73_eq('i a move into the past', public.link_move(tok_up, date_trunc('hour', now()) - interval '1 day') ->> 'status', 'taken');
    f := f || pg_temp.b73_eq('i cancelled once', public.link_cancel(tok_up) ->> 'status', 'cancelled');
    f := f || pg_temp.b73_eq('i then not again', public.link_cancel(tok_up) ->> 'status', 'not_found');
    f := f || pg_temp.b73_eq('i and the page says it was cancelled', public.link_open(tok_up) ->> 'state', 'cancelled');
    -- Zed signs (in the portal) with no start-now tick: inside the 14 days nothing is offered or booked.
    perform pg_temp.b73_admin();
    update public.agreement_change_requests set answered_at = now() where version_id = v_zed;
    update public.agreement_versions set status = 'signed', client_signed_at = now(), signed_name = 'Zed Breakit', signed_email = 'zed.b073@example.invalid',
      fingerprint = repeat('c', 64), start_now = false where id = v_zed;
    update public.agreements set status = 'signed' where id = a_zed;
    insert into public.engagements (coach_id, profile_id, kind, sessions_total, default_minutes) values (c, p_zed, 'sessions', 6, 60);
    perform pg_temp.b73_as(coach_u);
    tok_book := public.link_make(p_zed, 'book') ->> 'token';
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('i no free time is offered inside the 14 days',
      (select count(*)::text from public.link_times(tok_book, now(), now() + interval '14 days')), '0');
    f := f || pg_temp.b73_eq('i and a booking there is refused calmly',
      public.link_book(tok_book, date_trunc('day', now()) + interval '3 days 10 hours') ->> 'status', 'cooling');

    -- i: a past client's links: none made for what would open nothing
    perform pg_temp.b73_admin();
    update public.client_profiles set status = 'past' where id = p_nomail;
    update public.client_profiles set email = 'noa.b073@example.invalid' where id = p_nomail;
    perform pg_temp.b73_as(coach_u);
    f := f || pg_temp.b73_eq('i no summary link for a past client', pg_temp.b73_n(format('select public.link_make(%L, ''summary'')::text', p_nomail)), 'error CC409');
    f := f || pg_temp.b73_eq('i nor a booking link', pg_temp.b73_n(format('select public.link_make(%L, ''book'')::text', p_nomail)), 'error CC409');

    -- e: a cancelled agreement's link opens nothing; summary links switched off end, and stay ended when switched on
    perform pg_temp.b73_admin();
    update public.agreements set status = 'cancelled' where id = a_sam;
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('e a cancelled agreement: the link opens nothing to sign', public.link_open(tok) ->> 'state', 'ended');
    perform pg_temp.b73_as(coach_u);
    update public.client_profiles set summary_links_off = true where id = p_sam;
    update public.client_profiles set summary_links_off = false where id = p_sam;
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('e a summary link once switched off stays ended', public.link_open(tok_sum) ->> 'state', 'ended');

    -- e: the client merged away, moved, or the coach no longer active
    perform pg_temp.b73_admin();
    update public.client_profiles set merged_into = p_sam where id = p_zed;
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('e a client merged away: the link opens nothing', coalesce(public.link_open(tok_zed)::text, 'nothing'), 'nothing');
    perform pg_temp.b73_admin();
    update public.client_profiles set merged_into = null where id = p_zed;
    perform set_config('clarity.moving', 'on', true);
    update public.client_profiles set coach_id = c2 where id = p_zed;
    perform set_config('clarity.moving', '', true);
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('e a client moved to another coach: nothing', coalesce(public.link_open(tok_zed)::text, 'nothing'), 'nothing');
    perform pg_temp.b73_admin();
    update public.coaches set active = false where id = c;
    perform pg_temp.b73_anon();
    f := f || pg_temp.b73_eq('e a coach no longer active: nothing', coalesce(public.link_open(tok_sum)::text, 'nothing'), 'nothing');

    perform pg_temp.b73_admin();
    raise exception 'undo' using errcode = 'P0073';
  exception when sqlstate 'P0073' then
    perform pg_temp.b73_admin();
  end;
  f := f || pg_temp.b73_eq('z everything the checks made is undone',
    (select count(*)::text from auth.users where email like 'links-073b-%@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'073 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '073 BREAK-IT CHECKS PASSED';
end
$t$;

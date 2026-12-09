-- =============================================================================
-- 073_one_click_links_test.sql
-- Checks supabase/migrations/073_one_click_links.sql. RUN ORDER: 049 to 072, then 073 (twice is fine), then this,
-- then 073_one_click_links_breakit_test.sql, then 065's and 051's tests. Dry run only, on a local stand-in or the test
-- project. Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  every function's setting (SECURITY DEFINER, search_path '') and who may call it
--   b  the coach's Copy link: a link for each kind, the same link again while it has 30 days, 90 days (a summary's
--      none), the client's email on file
--   c  the agreement link: the client's own view (no money for an organisation-funded client), the fingerprint, the
--      opens counted (never the coach's own), Opened recorded for the coach
--   d  Ask for a change from a clause; signing by link records the link's email as the verified email, the date and
--      time and the fingerprint, with the drawn signature kept; once only
--   e  a link past its 90 days says it has run out; Send my new link makes a new one, only to the email on file now
--   f  the session link: open, move (the link follows), cancel inside the notice (late first, then counted as used)
--   g  the booking link: the free times, the first session waits for the first invoice, then books; none left
--   h  the summary link: the newest summary, its commitments, the earlier ones, each opening; ended when switched
--      off or when the coaching ends
--   i  the hours link: hours only, no money
--   j  073 is recorded, and coach_code_tables() lists its tables
-- It ends with the notice 073 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.t73_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.t73_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.t73_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.t73_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.t73_user(p_label text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at)
  values (u, 'links-073-' || p_label || '-' || u || '@example.invalid', 'authenticated', 'authenticated', now());
  return u;
end $f$;
create or replace function pg_temp.t73_n(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.t73_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want
              then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))]
              else '{}'::text[] end;
$f$;
-- A drawn signature as the pad makes it: a PNG data address of at least 200 characters.
create or replace function pg_temp.t73_png() returns text language sql as $f$
  select 'data:image/png;base64,' || repeat('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg', 3) || '==';
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid; sam_u uuid; c uuid;
  p_sam uuid := gen_random_uuid(); p_org uuid := gen_random_uuid(); p_new uuid := gen_random_uuid();
  eng uuid := gen_random_uuid(); eng_new uuid := gen_random_uuid(); eng_h uuid := gen_random_uuid();
  a_sam uuid; a_org uuid; a_new uuid; a_h uuid;
  v_sam uuid; v_org uuid; v_new uuid; v_h uuid;
  s_next uuid := gen_random_uuid(); s_soon uuid := gen_random_uuid(); s_old1 uuid := gen_random_uuid(); s_old2 uuid := gen_random_uuid();
  terms jsonb := '{"kind":"sessions","coaching":"6-month coaching","sessions":12,"minutes":60,"noticeHours":24,"startsOn":"2027-01-04","endsOn":"2027-06-18","settle":"full","offerUpfront":false}';
  clauses jsonb := '[{"key":"coaching","number":1,"title":"The coaching","paragraphs":[{"text":"You have 12 coaching sessions.","why":null}]},{"key":"investment","number":2,"title":"Your investment","money":true,"paragraphs":[{"text":"£9,600.","why":null}]}]';
  hours_terms jsonb := '{"kind":"hours","hours":{"work":"The programme design","rateMinor":20000,"blockMinor":200000}}';
  j jsonb;
  tok text; tok2 text; tok_org text; tok_sess text; tok_soon text; tok_book text; tok_sum text; tok_h text;
  t timestamptz;
  inv uuid;
  fp text;
  t0 timestamptz;
begin
  -- a: the settings and who may call each one
  f := f || pg_temp.t73_eq('a every function is SECURITY DEFINER with an empty search_path',
    (select count(*)::text from pg_proc p where p.pronamespace = 'public'::regnamespace
       and p.proname in ('_link_row', '_link_state', '_link_coaching', '_link_settle_first', '_link_print', '_link_target_ok', '_link_make',
                         'link_make', 'link_make_for', 'link_server_view', 'link_renew', 'link_open', 'link_times', 'link_book', 'link_move',
                         'link_cancel', 'link_ask_change', 'link_sign')
       and p.prosecdef and array_to_string(p.proconfig, ',') = 'search_path=""'), '18');
  f := f || pg_temp.t73_eq('a anyone with the link may open, book, move, cancel, ask and sign',
    concat_ws(':', has_function_privilege('anon', 'public.link_open(text,uuid)', 'execute'),
                   has_function_privilege('anon', 'public.link_times(text,timestamptz,timestamptz)', 'execute'),
                   has_function_privilege('anon', 'public.link_book(text,timestamptz)', 'execute'),
                   has_function_privilege('anon', 'public.link_move(text,timestamptz,boolean)', 'execute'),
                   has_function_privilege('anon', 'public.link_cancel(text,boolean)', 'execute'),
                   has_function_privilege('anon', 'public.link_ask_change(text,text,text)', 'execute'),
                   -- 086 adds the two signing choices as two last arguments; either list is 073's link_sign.
                   has_function_privilege('anon', coalesce(to_regprocedure('public.link_sign(text,text,text,text,text,boolean,text,boolean,boolean)'),
                                                           to_regprocedure('public.link_sign(text,text,text,text,text,boolean,text)'))::oid, 'execute')), 't:t:t:t:t:t:t');
  f := f || pg_temp.t73_eq('a only the server renews, makes for a coach and reads a link''s facts; only a coach copies',
    concat_ws(':', has_function_privilege('anon', 'public.link_renew(text)', 'execute'), has_function_privilege('authenticated', 'public.link_renew(text)', 'execute'),
                   has_function_privilege('service_role', 'public.link_renew(text)', 'execute'),
                   has_function_privilege('authenticated', 'public.link_make_for(uuid,uuid,text,uuid)', 'execute'),
                   has_function_privilege('authenticated', 'public.link_server_view(text)', 'execute'),
                   has_function_privilege('anon', 'public.link_make(uuid,text,uuid)', 'execute'),
                   has_function_privilege('authenticated', 'public.link_make(uuid,text,uuid)', 'execute'),
                   has_function_privilege('anon', 'public._link_row(text)', 'execute'),
                   has_function_privilege('authenticated', 'public._link_make(uuid,uuid,text,uuid)', 'execute')), 'f:f:t:f:f:f:t:f:f');

  begin
    perform pg_temp.t73_admin();
    coach_u := pg_temp.t73_user('cory'); sam_u := pg_temp.t73_user('sam');
    insert into public.coaches (user_id, role, display_first_name, full_name) values (coach_u, 'coach', 'Cory', 'Dr Cory Invented') returning id into c;
    insert into public.coach_settings (coach_id, time_zone, working_hours) values (c, 'Europe/London',
      '{"mon":{"from":"08:00","to":"18:00"},"tue":{"from":"08:00","to":"18:00"},"wed":{"from":"08:00","to":"18:00"},"thu":{"from":"08:00","to":"18:00"},"fri":{"from":"08:00","to":"18:00"},"sat":{"from":"08:00","to":"18:00"},"sun":{"from":"08:00","to":"18:00"}}');
    insert into public.client_profiles (id, coach_id, name, email, time_zone) values
      (p_sam, c, 'Sam Links', 'sam.l073@example.invalid', 'Europe/London'),
      (p_org, c, 'Ola Links', 'ola.l073@example.invalid', 'Europe/London'),
      (p_new, c, 'Nia Links', 'nia.l073@example.invalid', 'Europe/London');
    perform set_config('clarity.linking', 'on', true);
    update public.client_profiles set user_id = sam_u where id = p_sam;
    perform set_config('clarity.linking', '', true);
    insert into public.engagements (id, coach_id, profile_id, kind, sessions_total, sessions_held, default_minutes) values
      (eng, c, p_sam, 'sessions', 12, 3, 60), (eng_new, c, p_new, 'sessions', 2, 0, 60), (eng_h, c, p_org, 'sessions', null, 0, 60);
    -- Sam: an agreement sent to sign; Ola: one an organisation funds; Nia: one signed, its first invoice not settled.
    insert into public.agreements (coach_id, profile_id, status) values (c, p_sam, 'sent') returning id into a_sam;
    insert into public.agreements (coach_id, profile_id, status) values (c, p_org, 'sent') returning id into a_org;
    insert into public.agreements (coach_id, profile_id, status) values (c, p_new, 'signed') returning id into a_new;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at)
      values (a_sam, c, 1, 'sent', terms, clauses, 960000, now(), now()) returning id into v_sam;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at, funded_by)
      values (a_org, c, 1, 'sent', terms, clauses, 960000, now(), now(), 'Harbour L073') returning id into v_org;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at,
                                           client_signed_at, signed_name, signed_email, fingerprint, start_now, start_now_at)
      values (a_new, c, 1, 'signed', terms, clauses, 960000, now() - interval '1 hour', now() - interval '1 hour', now() - interval '1 hour', 'Nia Links',
              'nia.l073@example.invalid', repeat('a', 64), true, now() - interval '1 hour') returning id into v_new;
    insert into public.invoices (coach_id, agreement_id, profile_id, kind, status, total_minor, instalment_n, hosted_url, payer_email)
      values (c, a_new, p_new, 'instalment', 'sent', 160000, 1, 'https://invoice.stripe.com/i/l073', 'nia.l073@example.invalid') returning id into inv;
    -- Ola's block of hours (the organisation funds it), with two pieces of time logged.
    insert into public.agreements (coach_id, profile_id, status, agreement_kind, engagement_id) values (c, p_org, 'signed', 'hours', eng_h) returning id into a_h;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at, client_signed_at, funded_by,
                                           signed_name, signed_email, fingerprint)
      values (a_h, c, 1, 'signed', hours_terms, clauses, 200000, now(), now(), now(), 'Harbour L073', 'Ola Links', 'ola.l073@example.invalid', repeat('b', 64)) returning id into v_h;
    insert into public.time_entries (engagement_id, coach_id, started_at, ended_at, note) values
      (eng_h, c, now() - interval '3 days', now() - interval '3 days' + interval '150 minutes', 'Workshop plan'),
      (eng_h, c, now() - interval '9 days', now() - interval '9 days' + interval '30 minutes', 'Kick-off call');
    -- Sam's sessions: one in 5 days, one in 3 hours, two held with their summaries sent.
    insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes) values
      (s_next, c, p_sam, eng, 'coaching', date_trunc('hour', now()) + interval '5 days' + interval '1 hour', 60),
      (s_soon, c, p_sam, eng, 'coaching', date_trunc('hour', now()) + interval '3 hours', 60);
    insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes, outcome, recap) values
      (s_old1, c, p_sam, eng, 'coaching', now() - interval '14 days', 60, 'held', 'Getting the team to own the plan.'),
      (s_old2, c, p_sam, eng, 'coaching', now() - interval '28 days', 60, 'held', 'The board pack, done early.');
    insert into public.coach_session_actions (session_id, coach_id, title, send, position) values
      (s_old1, c, 'Ask each director for their top three risks', true, 0),
      (s_old1, c, 'A private thought for the coach', false, 1);
    -- Sent, as session_send_recap() sends a summary (050's guard keeps recap_sent_at to it).
    perform set_config('clarity.sending', 'on', true);
    update public.coach_sessions set recap_sent_at = starts_at + interval '1 day' where id in (s_old1, s_old2);
    perform set_config('clarity.sending', '', true);
    insert into public.coach_cal_items (coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id, meeting_link)
      values (c, 'client_call', 'work', 'Sam Links', date_trunc('hour', now()) + interval '3 hours', date_trunc('hour', now()) + interval '4 hours',
              'Europe/London', 'zoom', p_sam, s_soon, 'https://zoom.us/j/073');

    -- b: the coach's Copy link
    perform pg_temp.t73_as(coach_u);
    j := public.link_make(p_sam, 'agreement', v_sam);
    tok := j ->> 'token';
    f := f || pg_temp.t73_eq('b a long random address', (tok ~ '^[0-9a-f]{64}$')::text, 'true');
    f := f || pg_temp.t73_eq('b it lasts 90 days', ((j ->> 'expires_at')::timestamptz between now() + interval '89 days' and now() + interval '91 days')::text, 'true');
    f := f || pg_temp.t73_eq('b Copy link again gives the same link', public.link_make(p_sam, 'agreement', v_sam) ->> 'token', tok);
    f := f || pg_temp.t73_eq('b it goes to the email on file', (select email from public.one_click_links where token = tok), 'sam.l073@example.invalid');
    tok_org := public.link_make(p_org, 'agreement', v_org) ->> 'token';
    tok_sess := public.link_make(p_sam, 'session', s_next) ->> 'token';
    tok_soon := public.link_make(p_sam, 'session', s_soon) ->> 'token';
    tok_book := public.link_make(p_new, 'book') ->> 'token';
    j := public.link_make(p_sam, 'summary');
    tok_sum := j ->> 'token';
    f := f || pg_temp.t73_eq('b a summary link has no end date', coalesce(j ->> 'expires_at', 'none'), 'none');
    tok_h := public.link_make(p_org, 'hours', a_h) ->> 'token';
    f := f || pg_temp.t73_eq('b the coach reads their links', (select count(*)::text from public.one_click_links where coach_id = c), '7');

    -- c: the agreement link, opened by anyone holding it
    perform pg_temp.t73_as(coach_u);
    j := public.link_open(tok);
    perform pg_temp.t73_admin();
    f := f || pg_temp.t73_eq('c the coach opening their own link isn''t counted', (select opens::text from public.one_click_links where token = tok), '0');
    perform pg_temp.t73_anon();
    j := public.link_open(tok);
    fp := j ->> 'fingerprint';
    f := f || pg_temp.t73_eq('c open, the agreement and who it''s for',
      concat_ws(':', j ->> 'state', j ->> 'kind', j ->> 'first_name', j ->> 'coach_first', j ->> 'coach_full', j -> 'agreement' ->> 'id', j ->> 'has_account'),
      concat_ws(':', 'open', 'agreement', 'Sam', 'Cory', 'Dr Cory Invented', v_sam, 'true'));
    f := f || pg_temp.t73_eq('c with its fingerprint and its money (self-funded)',
      concat_ws(':', length(j ->> 'fingerprint'), j -> 'agreement' ->> 'total_minor'), '64:960000');
    perform pg_temp.t73_admin();
    f := f || pg_temp.t73_eq('c the open is counted, and Opened recorded for the coach',
      concat_ws(':', (select opens from public.one_click_links where token = tok), (select count(*) from public.agreement_link_opens where version_id = v_sam and who = 'client')), '1:1');
    perform pg_temp.t73_anon();
    j := public.link_open(tok_org);
    f := f || pg_temp.t73_eq('c an organisation-funded client sees no money',
      concat_ws(':', coalesce(j -> 'agreement' ->> 'total_minor', '-'), coalesce(j -> 'agreement' ->> 'currency', '-'),
                (select count(*) from jsonb_array_elements(j -> 'agreement' -> 'clauses') x where x ->> 'money' = 'true')), '-:-:0');

    -- d: Ask for a change, then signing by link
    perform pg_temp.t73_anon();
    f := f || pg_temp.t73_eq('d Ask for a change from a clause', (pg_temp.t73_n(format('select public.link_ask_change(%L, %L, %L)', tok, 'coaching', 'Every 3 weeks, please.')) ~ '^[0-9a-f-]{36}$')::text, 'true');
    perform pg_temp.t73_admin();
    f := f || pg_temp.t73_eq('d the coach is told', (select count(*)::text from public.coach_notifications where coach_id = c and title = 'Sam Links asked for a change'), '1');
    update public.agreement_change_requests set answered_at = now() where version_id = v_sam;
    perform pg_temp.t73_anon();
    j := public.link_sign(tok, 'Sam Links', pg_temp.t73_png(), null, fp, true, null);
    perform pg_temp.t73_admin();
    f := f || pg_temp.t73_eq('d signed by link: the link''s email as the verified email, the time and the fingerprint',
      (select concat_ws(':', status, signed_name, signed_email, coalesce(signed_user_id::text, 'no account'), client_signed_at is not null, fingerprint = public._link_print(v_sam), start_now)
         from public.agreement_versions where id = v_sam), 'signed:Sam Links:sam.l073@example.invalid:no account:t:t:t');
    f := f || pg_temp.t73_eq('d the drawn signature is kept, and the agreement is signed',
      concat_ws(':', (select count(*) from public.link_signatures where version_id = v_sam and image is not null), (select status from public.agreements where id = a_sam),
                (select done from public.one_click_links where token = tok)), '1:signed:signed');
    perform pg_temp.t73_anon();
    f := f || pg_temp.t73_eq('d once only', pg_temp.t73_n(format('select public.link_sign(%L, %L, %L, null, %L)', tok, 'Sam Links', pg_temp.t73_png(), fp)), 'error CC409');
    f := f || pg_temp.t73_eq('d the page then says signed', public.link_open(tok) -> 'agreement' ->> 'status', 'signed');

    -- e: run out, and Send my new link
    perform pg_temp.t73_admin();
    update public.one_click_links set created_at = now() - interval '100 days', expires_at = now() - interval '10 days' where token = tok_sess;
    perform pg_temp.t73_anon();
    f := f || pg_temp.t73_eq('e past 90 days it has run out, and shows nothing of the session',
      concat_ws(':', public.link_open(tok_sess) ->> 'state', coalesce(public.link_open(tok_sess) ->> 'session', '-')), 'run_out:-');
    perform pg_temp.t73_server();
    j := public.link_renew(tok_sess);
    tok2 := j ->> 'token';
    f := f || pg_temp.t73_eq('e Send my new link: a new link, to the email on file',
      concat_ws(':', j ->> 'status', (tok2 <> tok_sess)::text, j ->> 'email', j ->> 'kind'), 'made:true:sam.l073@example.invalid:session');
    f := f || pg_temp.t73_eq('e asked again straight away, nothing more is sent', public.link_renew(tok_sess) ->> 'status', 'wait');
    perform pg_temp.t73_anon();
    f := f || pg_temp.t73_eq('e the new link opens the same session', public.link_open(tok2) -> 'session' ->> 'id', s_next::text);

    -- f: the session link (the new one): move, then the late cancel
    perform pg_temp.t73_admin();
    t0 := (select starts_at from public.coach_sessions where id = s_next);
    perform pg_temp.t73_anon();
    j := public.link_open(tok2);
    f := f || pg_temp.t73_eq('f the session: its number of the 12 (3 held before, 2 held since, then the one in 3 hours), Zoom not handed out days ahead',
      concat_ws(':', j -> 'session' ->> 'total', j -> 'session' ->> 'number', coalesce(j -> 'session' ->> 'meeting_link', '-'), j -> 'session' ->> 'late'), '12:7:-:false');
    t := (select min(x.starts_at) from public.link_times(tok2, now() + interval '2 days', now() + interval '12 days') x where x.starts_at <> t0);
    f := f || pg_temp.t73_eq('f free times to move to', (t is not null)::text, 'true');
    j := public.link_move(tok2, t);
    f := f || pg_temp.t73_eq('f moved, the same session', concat_ws(':', j ->> 'status', j ->> 'late', j ->> 'session_id'), 'moved:false:' || s_next);
    perform pg_temp.t73_admin();
    f := f || pg_temp.t73_eq('f the calendar follows', ((select starts_at from public.coach_cal_items where session_id = s_next) is not distinct from t
                                                       or not exists (select 1 from public.coach_cal_items where session_id = s_next))::text, 'true');
    perform pg_temp.t73_anon();
    j := public.link_open(tok_soon);
    f := f || pg_temp.t73_eq('f a session in 3 hours: late, and Join on Zoom is there', concat_ws(':', j -> 'session' ->> 'late', j -> 'session' ->> 'meeting_link'), 'true:https://zoom.us/j/073');
    f := f || pg_temp.t73_eq('f cancelling inside the notice asks first', public.link_cancel(tok_soon) ->> 'status', 'late');
    f := f || pg_temp.t73_eq('f then cancels it, counted as used', public.link_cancel(tok_soon, true) ->> 'status', 'cancelled');
    perform pg_temp.t73_admin();
    f := f || pg_temp.t73_eq('f kept as a late cancellation', (select outcome from public.coach_sessions where id = s_soon), 'late_cancel');
    f := f || pg_temp.t73_eq('f what was cancelled is kept for the calendar''s own cancellation',
      (select concat_ws(':', cancelled ->> 'session_id', cancelled ->> 'late', cancelled ->> 'invite_sent') from public.one_click_links where token = tok_soon),
      concat_ws(':', s_soon, 'true', 'false'));
    -- End this link: the coach's. Since 156 (FK14, 9 Dec) the page says the coach ended it, and it can't be renewed
    -- from the link (before 156 it read as run out and Send my new link sent a fresh one).
    perform pg_temp.t73_as(coach_u);
    f := f || pg_temp.t73_eq('f the coach ends a link', public.link_end((select id from public.one_click_links where token = tok_soon))::text, 'true');
    perform pg_temp.t73_anon();
    f := f || pg_temp.t73_eq('f an ended link reads as ended by the coach', concat_ws(':', public.link_open(tok_soon) ->> 'state', public.link_open(tok_soon) ->> 'ended_by'), 'ended:coach');
    perform pg_temp.t73_server();
    f := f || pg_temp.t73_eq('f and Send my new link sends nothing', public.link_renew(tok_soon) ->> 'status', 'ended');

    -- g: the booking link: nothing before the first invoice is settled
    perform pg_temp.t73_anon();
    j := public.link_open(tok_book);
    f := f || pg_temp.t73_eq('g the booking page: session 1 of 2, waiting for the first invoice, with Stripe''s page',
      concat_ws(':', j -> 'book' ->> 'next', j -> 'book' ->> 'total', j -> 'book' ->> 'settle_first', j -> 'book' ->> 'settle_url'),
      '1:2:true:https://invoice.stripe.com/i/l073');
    f := f || pg_temp.t73_eq('g no times offered while the first invoice waits',
      (select count(*)::text from public.link_times(tok_book, now() + interval '2 days', now() + interval '12 days')), '0');
    f := f || pg_temp.t73_eq('g booking before it''s settled is refused',
      public.link_book(tok_book, date_trunc('hour', now()) + interval '4 days 10 hours') ->> 'status', 'settle_first');
    perform pg_temp.t73_admin();
    update public.invoices set status = 'paid', paid_at = now(), paid_minor = total_minor where id = inv;
    perform pg_temp.t73_anon();
    t := (select min(x.starts_at) from public.link_times(tok_book, now() + interval '2 days', now() + interval '12 days') x);
    j := public.link_book(tok_book, t);
    f := f || pg_temp.t73_eq('g once settled, it books', j ->> 'status', 'booked');
    perform pg_temp.t73_admin();
    f := f || pg_temp.t73_eq('g a session, its calendar item and the booking', concat_ws(':',
      (select count(*) from public.coach_sessions where profile_id = p_new and outcome is null),
      (select count(*) from public.coach_cal_items where profile_id = p_new),
      (select count(*) from public.coach_bookings where profile_id = p_new and source = 'client' and email = 'nia.l073@example.invalid')), '1:1:1');
    perform pg_temp.t73_anon();
    -- The next session: one waiting at a time (the break-it tester, 1 Dec).
    f := f || pg_temp.t73_eq('g while one waits, no times and nothing more booked', concat_ws(':',
      (select count(*) from public.link_times(tok_book, now() + interval '2 days', now() + interval '20 days')),
      public.link_book(tok_book, t + interval '1 day') ->> 'status', ((public.link_open(tok_book) -> 'book' ->> 'upcoming') is not null)::text), '0:booked_already:true');
    perform pg_temp.t73_admin();
    update public.coach_sessions set outcome = 'held' where profile_id = p_new and outcome is null;
    perform pg_temp.t73_anon();
    t := (select min(x.starts_at) from public.link_times(tok_book, now() + interval '2 days', now() + interval '20 days') x);
    j := public.link_book(tok_book, t);
    f := f || pg_temp.t73_eq('g once it''s held, the second of 2 books', j ->> 'status', 'booked');
    perform pg_temp.t73_admin();
    update public.coach_sessions set outcome = 'held' where profile_id = p_new and outcome is null;
    perform pg_temp.t73_anon();
    f := f || pg_temp.t73_eq('g then none are left', concat_ws(':', public.link_open(tok_book) -> 'book' ->> 'none_left',
      public.link_book(tok_book, date_trunc('hour', now()) + interval '6 days 10 hours') ->> 'status'), 'true:none_left');

    -- h: the summary link
    perform pg_temp.t73_anon();
    j := public.link_open(tok_sum);
    f := f || pg_temp.t73_eq('h the newest summary, its commitments (never a private one) and the earlier one',
      concat_ws(':', j -> 'summary' ->> 'id', j -> 'summary' ->> 'recap', jsonb_array_length(j -> 'summary' -> 'actions'), j -> 'summary' -> 'actions' -> 0 ->> 'title',
                jsonb_array_length(j -> 'earlier'), j -> 'earlier' -> 0 ->> 'id'),
      concat_ws(':', s_old1, 'Getting the team to own the plan.', 1, 'Ask each director for their top three risks', 1, s_old2));
    f := f || pg_temp.t73_eq('h an earlier date opens its own summary', public.link_open(tok_sum, s_old2) -> 'summary' ->> 'recap', 'The board pack, done early.');
    perform pg_temp.t73_as(coach_u);
    update public.client_profiles set summary_links_off = true where id = p_sam;
    perform pg_temp.t73_anon();
    f := f || pg_temp.t73_eq('h switched off by the coach, it shows nothing', concat_ws(':', public.link_open(tok_sum) ->> 'state', coalesce(public.link_open(tok_sum) ->> 'summary', '-')), 'ended:-');
    perform pg_temp.t73_admin();
    update public.client_profiles set summary_links_off = false where id = p_sam;
    update public.client_profiles set status = 'past' where id = p_sam;
    perform pg_temp.t73_anon();
    f := f || pg_temp.t73_eq('h when the coaching ends it stops', public.link_open(tok_sum) ->> 'state', 'ended');
    perform pg_temp.t73_admin();
    update public.client_profiles set status = 'active' where id = p_sam;

    -- i: the hours link
    perform pg_temp.t73_anon();
    j := public.link_open(tok_h);
    f := f || pg_temp.t73_eq('i hours only: the block, the minutes used and each entry, newest first',
      concat_ws(':', j -> 'hours' ->> 'block_minutes', j -> 'hours' ->> 'used_minutes', jsonb_array_length(j -> 'hours' -> 'entries'), j -> 'hours' -> 'entries' -> 0 ->> 'note'),
      '600:180:2:Workshop plan');
    f := f || pg_temp.t73_eq('i no money anywhere on it', (j::text ~ '(rate|block)_minor|rateMinor|blockMinor|currency|"total_minor"')::text, 'false');

    -- k: the client's email changes: every link sent to the old address ends; the coach makes new ones.
    perform pg_temp.t73_admin();
    update public.client_profiles set email = 'sam.new.l073@example.invalid' where id = p_sam;
    perform pg_temp.t73_anon();
    f := f || pg_temp.t73_eq('k a changed email ends the links sent to the old one', concat_ws(':', public.link_open(tok_sum) ->> 'state', public.link_open(tok2) ->> 'state'), 'ended:ended');
    perform pg_temp.t73_as(coach_u);
    j := public.link_make(p_sam, 'summary');
    f := f || pg_temp.t73_eq('k a new link goes to the new address', (select email from public.one_click_links where token = j ->> 'token'), 'sam.new.l073@example.invalid');
    perform pg_temp.t73_admin();
    raise exception 'undo' using errcode = 'P0073';
  exception when sqlstate 'P0073' then
    perform pg_temp.t73_admin();
  end;
  f := f || pg_temp.t73_eq('j 073 is recorded, and its tables are on the coach''s list',
    concat_ws(':', (select count(*) from public.migration_log where number = 73),
              (select count(*) from public.coach_code_tables() where table_name in ('one_click_links', 'link_signatures'))), '1:2');
  f := f || pg_temp.t73_eq('z everything the checks made is undone',
    (select count(*)::text from auth.users where email like 'links-073-%@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'073 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '073 CHECKS PASSED';
end
$t$;

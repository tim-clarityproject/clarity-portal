-- =============================================================================
-- 169_health_check_link_30_days_test.sql
-- Checks supabase/migrations/169_health_check_link_30_days.sql. RUN ORDER: after 169 (twice is fine). Dry run only, on a
-- local stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (B244: a Health Check link works for 30 days from sending)
--   a  a link emailed 31 days ago that nobody started has ended: alignment_link_ended says so with the sender's first
--      name, _alignment_auth answers 'ended' with "This link has ended. Ask Rowan for a new one.", alignment_sender
--      names nobody
--   b  a link made 31 days ago and never emailed has ended too (from when it was made)
--   c  a link emailed 29 days ago still works; one made 40 days ago but emailed 5 days ago still works (from sending)
--   d  a guest who started 40 days ago carries on, and a finished one still opens
--   e  a link with no sender (someone's own) never ends; 169 is recorded
--   f  (NEXT.md 9 Dec 20:22, answer 7) a link sent 40 days ago that 169 found unstarted (link_works_from today) still
--      works, and alignment_sender names its sender; one whose link_works_from is 31 days ago has ended
--   g  partner_hc_list() and coach_hc_list() answer 'works_from'; the column is there
-- It ends with 169 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  v_coach uuid;
  r jsonb;
  t_old text := repeat('a', 40) || 'b169old';
  t_made text := repeat('a', 40) || 'b169made';
  t_fresh text := repeat('a', 40) || 'b169fresh';
  t_resent text := repeat('a', 40) || 'b169resent';
  t_started text := repeat('a', 40) || 'b169started';
  t_done text := repeat('a', 40) || 'b169done';
  t_own text := repeat('a', 40) || 'b169own';
  t_grace text := repeat('a', 40) || 'b169grace';
  t_graceold text := repeat('a', 40) || 'b169graceold';
  h text := extensions.crypt('K7MPQ2', extensions.gen_salt('bf'));
begin
  select x.user_id into v_coach from public.coaches x where x.active and x.user_id is not null order by (x.role = 'owner') desc limit 1;
  if v_coach is null then raise exception '169 FAILED: the database has no coach to check with.'; end if;
  insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, created_by, coach_name, coach_user_id, status, created_at, link_emailed_at, completed_at) values
    (t_old, h, 'Harbour Rowing', 'kai@example.com', 'coach', 'Rowan Pell', v_coach, 'invited', now() - interval '40 days', now() - interval '31 days', null),
    (t_made, h, 'Harbour Rowing', 'kai@example.com', 'coach', 'Rowan Pell', v_coach, 'invited', now() - interval '31 days', null, null),
    (t_fresh, h, 'Harbour Rowing', 'kai@example.com', 'coach', 'Rowan Pell', v_coach, 'invited', now() - interval '29 days', now() - interval '29 days', null),
    (t_resent, h, 'Harbour Rowing', 'kai@example.com', 'coach', 'Rowan Pell', v_coach, 'invited', now() - interval '40 days', now() - interval '5 days', null),
    (t_started, h, 'Harbour Rowing', 'kai@example.com', 'coach', 'Rowan Pell', v_coach, 'in_progress', now() - interval '40 days', now() - interval '40 days', null),
    (t_done, h, 'Harbour Rowing', 'kai@example.com', 'coach', 'Rowan Pell', v_coach, 'complete', now() - interval '40 days', now() - interval '40 days', now() - interval '35 days'),
    (t_own, h, 'Harbour Rowing', 'kai@example.com', 'self', null, null, 'invited', now() - interval '40 days', null, null),
    (t_grace, h, 'Harbour Rowing', 'kai@example.com', 'coach', 'Rowan Pell', v_coach, 'invited', now() - interval '40 days', now() - interval '40 days', null),
    (t_graceold, h, 'Harbour Rowing', 'kai@example.com', 'coach', 'Rowan Pell', v_coach, 'invited', now() - interval '80 days', now() - interval '80 days', null);
  update public.alignment_sessions set link_works_from = now() where token = t_grace;
  update public.alignment_sessions set link_works_from = now() - interval '31 days' where token = t_graceold;

  -- a
  r := public.alignment_link_ended(t_old);
  if not coalesce((r ->> 'ended')::boolean, false) or r ->> 'name' is distinct from 'Rowan' then f := f || ('a: link_ended ' || r::text); end if;
  r := public._alignment_auth(t_old, 'kai@example.com', 'K7MPQ2');
  if r ->> 'error' is distinct from 'ended' or r ->> 'message' is distinct from 'This link has ended. Ask Rowan for a new one.' then f := f || ('a: auth ' || r::text); end if;
  if public.alignment_sender(t_old) is not null then f := f || 'a: the sender is still named'::text; end if;
  -- b
  if not coalesce((public.alignment_link_ended(t_made) ->> 'ended')::boolean, false) then f := f || 'b: a link made 31 days ago and never emailed still works'::text; end if;
  -- c
  if coalesce((public.alignment_link_ended(t_fresh) ->> 'ended')::boolean, false) then f := f || 'c: a link sent 29 days ago has ended'::text; end if;
  if coalesce((public.alignment_link_ended(t_resent) ->> 'ended')::boolean, false) then f := f || 'c: a link emailed 5 days ago has ended'::text; end if;
  r := public._alignment_auth(t_fresh, 'kai@example.com', 'K7MPQ2');
  if r ->> 'error' = 'ended' then f := f || ('c: auth ' || r::text); end if;
  if public.alignment_sender(t_fresh) is distinct from 'Rowan Pell' then f := f || 'c: the sender is not named on a working link'::text; end if;
  -- d
  if coalesce((public.alignment_link_ended(t_started) ->> 'ended')::boolean, false) then f := f || 'd: a started link has ended'::text; end if;
  r := public._alignment_auth(t_done, 'kai@example.com', 'K7MPQ2');
  if r ->> 'error' = 'ended' then f := f || ('d: a finished one ' || r::text); end if;
  -- e
  if coalesce((public.alignment_link_ended(t_own) ->> 'ended')::boolean, false) then f := f || 'e: a link with no sender has ended'::text; end if;
  if not exists (select 1 from public.migration_log where number = 169) then f := f || 'e: 169 is not recorded'::text; end if;

  -- f
  if coalesce((public.alignment_link_ended(t_grace) ->> 'ended')::boolean, false) then f := f || 'f: a link 169 found unstarted ended at once'::text; end if;
  r := public._alignment_auth(t_grace, 'kai@example.com', 'K7MPQ2');
  if r ->> 'error' = 'ended' then f := f || ('f: auth ' || r::text); end if;
  if public.alignment_sender(t_grace) is distinct from 'Rowan Pell' then f := f || 'f: the sender is not named on a link in its 30 days from 169'::text; end if;
  if not coalesce((public.alignment_link_ended(t_graceold) ->> 'ended')::boolean, false) then f := f || 'f: 30 days after 169 the link still works'::text; end if;
  -- g
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'alignment_sessions' and column_name = 'link_works_from') then
    f := f || 'g: alignment_sessions.link_works_from is missing'::text;
  end if;
  if position('''works_from''' in pg_get_functiondef('public.partner_hc_list()'::regprocedure)) = 0
     or position('''works_from''' in pg_get_functiondef('public.coach_hc_list()'::regprocedure)) = 0 then
    f := f || 'g: a sender''s list does not answer works_from'::text;
  end if;

  delete from public.alignment_sessions where token in (t_old, t_made, t_fresh, t_resent, t_started, t_done, t_own, t_grace, t_graceold);
  if array_length(f, 1) > 0 then raise exception '169 FAILED: %', array_to_string(f, ' | '); end if;
  raise notice '169 CHECKS PASSED';
end
$t$;

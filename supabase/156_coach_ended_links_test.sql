-- =============================================================================
-- 156_coach_ended_links_test.sql
-- Checks supabase/migrations/156_coach_ended_links.sql. RUN ORDER: after 156 (twice is fine). Dry run only, on a local
-- stand-in (seed parts 5 and 6), never on anything hosted. Everything it makes is rolled back by its own raise at the
-- end, so it leaves nothing behind.
--
-- WHAT IT CHECKS (invented people only)
--   a  FK14: a link the coach ended reads 'ended' with ended_by 'coach' to whoever holds it, and link_renew answers
--      'ended' (nothing made, nothing to email), while link_book refuses it
--   b  a link past its 90 days still reads 'run_out', and link_renew still makes a fresh one
--   c  a link ended by an email change reads 'ended' with ended_by 'email'; an open link carries no ended_by
--   d  link_open keeps its grants; 156 records itself
-- It ends with 156 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  o record;
  v_p uuid := gen_random_uuid();
  v_q uuid := gen_random_uuid();
  tok_end text;
  tok_old text;
  tok_open text;
  tok_mail text;
  j jsonb;
begin
  -- Everything made below is undone by the 'undo' at its end, so a pass is a notice and a bundle carries on (cycle 26:
  -- a pass raised as an error stopped TEST-MIGRATIONS at 156's test in the SQL Editor). A FAILED still stops it.
  begin
    select co.id, co.user_id into o from public.coaches co where co.active and co.role = 'owner' and co.user_id is not null order by co.created_at limit 1;
    if o.id is null then raise exception '156 FAILED: needs an owner coach (seed parts 5 and 6).'; end if;
    insert into public.client_profiles (id, coach_id, name, email, status) values
      (v_p, o.id, 'Ava Lindqvist-Toure', 'ava.lt@example.com', 'active'),
      (v_q, o.id, 'Berit Ollerenshaw', 'berit.o@example.com', 'active');
    tok_end := public._link_make(o.id, v_p, 'book', null) ->> 'token';
    update public.one_click_links set ended_at = now(), ended_by = 'coach' where token = tok_end;
    insert into public.one_click_links (coach_id, profile_id, kind, target_id, email, expires_at, created_at)
      values (o.id, v_q, 'book', null, 'berit.o@example.com', now() - interval '1 day', now() - interval '91 days') returning token into tok_old;
    tok_mail := public._link_make(o.id, v_q, 'book', null) ->> 'token';
    if tok_mail = tok_old then
      -- _link_make may hand back a working link it already made; the expired one isn't working, so this is a new one.
      f := f || 'setup: a working link is made beside the expired one'::text;
    end if;

    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    perform set_config('role', 'anon', true);
    -- a
    j := public.link_open(tok_end);
    if j ->> 'state' is distinct from 'ended' or j ->> 'ended_by' is distinct from 'coach' then f := f || format('a coach-ended reads ended by the coach, got %s', j::text); end if;
    if j ->> 'coach_first' is null then f := f || 'a the coach''s first name is answered for the words'::text; end if;
    perform set_config('role', 'none', true);
    j := public.link_renew(tok_end);
    if j ->> 'status' is distinct from 'ended' then f := f || format('a link_renew refuses a coach-ended link, got %s', j::text); end if;
    if (select count(*) from public.one_click_links where profile_id = v_p) <> 1 then f := f || 'a no fresh link is made'::text; end if;
    -- b
    perform set_config('role', 'anon', true);
    j := public.link_open(tok_old);
    if j ->> 'state' is distinct from 'run_out' or j ->> 'ended_by' is not null then f := f || format('b past 90 days still run out, got %s', j::text); end if;
    perform set_config('role', 'none', true);
    -- the working link for Berit made above would be ended by renew's own rules only if it's the same thing; end it first
    -- so renew's fresh link is the only working one.
    update public.one_click_links set ended_at = now(), ended_by = 'email' where token = tok_mail;
    j := public.link_renew(tok_old);
    if j ->> 'status' is distinct from 'made' then f := f || format('b a run-out link renews, got %s', j::text); end if;
    -- c
    select token into tok_open from public.one_click_links where profile_id = v_q and ended_at is null and expires_at > now() order by created_at desc limit 1;
    perform set_config('role', 'anon', true);
    j := public.link_open(tok_mail);
    if j ->> 'state' is distinct from 'ended' or j ->> 'ended_by' is distinct from 'email' then f := f || format('c ended by an email change, got %s', j::text); end if;
    j := public.link_open(tok_open);
    if j ->> 'state' is distinct from 'open' or j ? 'ended_by' and j ->> 'ended_by' is not null then f := f || format('c an open link has no ended_by, got %s', left(j::text, 200)); end if;
    perform set_config('role', 'none', true);
    -- d
    if not has_function_privilege('anon', 'public.link_open(text, uuid)', 'execute') then f := f || 'd link_open granted to anon'::text; end if;
    if has_function_privilege('anon', 'public.link_renew(text)', 'execute') then f := f || 'd link_renew never to anon'::text; end if;
    if not exists (select 1 from public.migration_log where number = 156) then f := f || 'd 156 recorded'::text; end if;

    raise exception 'undo' using errcode = 'P0156';
  exception when sqlstate 'P0156' then null;
  end;

  if array_length(f, 1) > 0 then raise exception '156 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '156 CHECKS PASSED (everything it made was undone)';
end
$t$;

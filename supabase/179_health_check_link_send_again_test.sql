-- =============================================================================
-- 179_health_check_link_send_again_test.sql
-- Checks supabase/migrations/179_health_check_link_send_again.sql. RUN ORDER: after 179 (twice is fine). Dry run only,
-- on a local stand-in, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (FP1: a Health Check link nobody has started can be sent again)
--   a  the partner who made a link sends it again: the same token, organisation and email, a new 6-letter code; the old
--      code no longer opens it and the new one does
--   b  its 30 days start again: an ended link (emailed 31 days ago) works again, and link_emailed_at is cleared
--   c  a started link, a switched-off link and another sender's link are refused ('started', 'switched_off', 'invalid')
--   d  without the 6-digit code (aal1) it is refused (42501)
--   e  the coach who made a link sends it again too; 179 is recorded
-- It ends with 179 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.p179_try(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  c record;
  partner uuid;
  made jsonb;
  r jsonb;
  tok text;
  old_code text;
  got text;
  t_started text := repeat('a', 40) || 'p179started';
  t_off text := repeat('a', 40) || 'p179off';
  h text := extensions.crypt('K7MPQ2', extensions.gen_salt('bf'));
begin
  select x.id, x.user_id into c from public.coaches x where x.active and x.role = 'owner' limit 1;
  if c.id is null then raise exception '179 FAILED: the database has no owner to check with.'; end if;
  select x.user_id into partner from public.coaches x join auth.users u on u.id = x.user_id where u.email = 'local-partner@example.com' and x.role = 'partner' and x.active limit 1;

  if partner is not null then
    -- a: the partner makes a link, then sends it again
    perform set_config('request.jwt.claims', json_build_object('sub', partner, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    perform set_config('role', 'authenticated', true);
    got := pg_temp.p179_try($q$select public.partner_hc_create('Ōtautahi Rowing & Paddling Association', 'zoe.tane@example.com')$q$);
    if got = 'ok' then
      made := public.partner_hc_create('Kererū Valley Orchards', 'mere.hollis@example.com');
      tok := made->>'token';
      old_code := made->>'access_code';
      perform set_config('role', 'none', true);
      -- b's ended link: emailed 31 days ago
      update public.alignment_sessions set created_at = now() - interval '40 days', link_emailed_at = now() - interval '31 days' where token = tok;
      if not coalesce((public.alignment_link_ended(tok) ->> 'ended')::boolean, false) then f := f || 'b the link should have ended before it is sent again'::text; end if;
      perform set_config('role', 'authenticated', true);
      r := public.hc_link_send_again(tok);
      perform set_config('role', 'none', true);
      if not coalesce((r->>'ok')::boolean, false) or r->>'token' is distinct from tok or r->>'label' is distinct from 'Kererū Valley Orchards'
         or r->>'email' is distinct from 'mere.hollis@example.com' or r->>'link_path' is distinct from '/health-check/' || tok then
        f := f || ('a the same link comes back: ' || r::text);
      end if;
      if coalesce(r->>'access_code', '') !~ '^[A-HJKMNP-Z2-9]{6}$' or r->>'access_code' = old_code then f := f || ('a a new 6-letter code: ' || coalesce(r->>'access_code', 'none')); end if;
      r := public._alignment_auth(tok, 'mere.hollis@example.com', old_code);
      if coalesce((r->>'ok')::boolean, false) then f := f || 'a the old code still opens it'::text; end if;
      perform set_config('role', 'authenticated', true);
      perform set_config('role', 'none', true);
      -- b: it works again, from now
      if coalesce((public.alignment_link_ended(tok) ->> 'ended')::boolean, false) then f := f || 'b the link sent again has still ended'::text; end if;
      if (select link_emailed_at from public.alignment_sessions where token = tok) is not null then f := f || 'b link_emailed_at is cleared until the new email goes'::text; end if;
      if (select created_at from public.alignment_sessions where token = tok) < now() - interval '1 minute' then f := f || 'b its 30 days start again from now'::text; end if;

      -- c: a started link, a switched-off link, another sender's link
      insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, created_by, coach_name, coach_user_id, partner_owned, status, link_disabled) values
        (t_started, h, 'Kererū Valley Orchards', 'mere.hollis@example.com', 'partner', 'Rowan', partner, true, 'in_progress', false),
        (t_off, h, 'Kererū Valley Orchards', 'mere.hollis@example.com', 'partner', 'Rowan', partner, true, 'invited', true);
      perform set_config('role', 'authenticated', true);
      if public.hc_link_send_again(t_started)->>'error' is distinct from 'started' then f := f || 'c a started link is refused'::text; end if;
      if public.hc_link_send_again(t_off)->>'error' is distinct from 'switched_off' then f := f || 'c a switched-off link is refused'::text; end if;
      perform set_config('role', 'none', true);
      perform set_config('request.jwt.claims', json_build_object('sub', c.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
      perform set_config('role', 'authenticated', true);
      if public.hc_link_send_again(tok)->>'error' is distinct from 'invalid' then f := f || 'c another sender''s link is refused'::text; end if;
      perform set_config('role', 'none', true);
      -- d: without the code
      perform set_config('request.jwt.claims', json_build_object('sub', partner, 'role', 'authenticated', 'aal', 'aal1')::text, true);
      perform set_config('role', 'authenticated', true);
      got := pg_temp.p179_try(format('select public.hc_link_send_again(%L)', tok));
      perform set_config('role', 'none', true);
      if got <> '42501' then f := f || format('d at aal1 it should be refused (42501), got %s', got); end if;
      delete from public.alignment_sessions where token in (t_started, t_off);
    else
      perform set_config('role', 'none', true);
      raise notice '179: the partner couldn''t make a link here (%), so a to d are left out', got;
    end if;
  else
    raise notice '179: no partner on this database, so a to d are left out';
  end if;

  -- e: the coach who made a link
  perform set_config('request.jwt.claims', json_build_object('sub', c.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  made := public.coach_hc_create('Kestrel Harbour Trust', 'ines.varga@example.com');
  r := public.hc_link_send_again(made->>'token');
  perform set_config('role', 'none', true);
  if not coalesce((r->>'ok')::boolean, false) or r->>'access_code' = made->>'access_code' then f := f || ('e the coach sends their own link again: ' || r::text); end if;
  perform set_config('request.jwt.claims', '', true);

  if not exists (select 1 from public.migration_log where number = 179) then f := f || 'e 179 is not recorded'::text; end if;
  if array_length(f, 1) > 0 then raise exception '179 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '179 CHECKS PASSED';
end
$t$;

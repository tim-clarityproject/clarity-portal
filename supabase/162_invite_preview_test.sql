-- =============================================================================
-- 162_invite_preview_test.sql
-- Checks supabase/migrations/162_invite_preview.sql. RUN ORDER: after 162 (twice is fine). Dry run only, on a local
-- stand-in, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (an invented coach, Saoirse, invited by the owner and not set up yet)
--   a  her link's token gives her first name, email, the role 'coach' and the owner's first name, and spends nothing
--   b  once confirmed (the link used), the same token gives nothing; a made-up token and a short one give nothing
--   c  someone signed out may ask (anon has execute); 162 is recorded
-- It ends with 162 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
begin;
do $t$
declare
  f text[] := '{}';
  owner_first text;
  uid uuid := gen_random_uuid();
  tok text := 'c25agree' || replace(gen_random_uuid()::text, '-', '');
  got jsonb;
begin
  select display_first_name into owner_first from public.coaches where role = 'owner' and active order by created_at limit 1;
  insert into auth.users (id, aud, role, email, raw_user_meta_data, invited_at, confirmation_token, created_at, updated_at)
    values (uid, 'authenticated', 'authenticated', 'c25-saoirse@example.com', '{"first_name":"Saoirse"}'::jsonb, now(), tok, now(), now());
  insert into public.coaches (user_id, role, display_first_name, email, active) values (uid, 'coach', 'Saoirse', 'c25-saoirse@example.com', true);

  -- a
  got := public.invite_preview(tok);
  if got is null or got ->> 'first_name' <> 'Saoirse' or got ->> 'email' <> 'c25-saoirse@example.com' or got ->> 'role' <> 'coach'
     or (owner_first is not null and got ->> 'owner_first' is distinct from owner_first) then
    f := f || ('a: the preview reads ' || coalesce(got::text, 'nothing'));
  end if;
  if (select email_confirmed_at from auth.users where id = uid) is not null then f := f || 'a: the preview confirmed the account'::text; end if;

  -- b
  update auth.users set email_confirmed_at = now() where id = uid;
  if public.invite_preview(tok) is not null then f := f || 'b: a used link still previews'::text; end if;
  if public.invite_preview('c25agree-not-a-real-token-0000000000') is not null then f := f || 'b: a made-up token previews'::text; end if;
  if public.invite_preview('short') is not null or public.invite_preview(null) is not null then f := f || 'b: a short or empty token previews'::text; end if;

  -- c
  if not has_function_privilege('anon', 'public.invite_preview(text)', 'execute') then f := f || 'c: anon cannot ask'::text; end if;
  if not exists (select 1 from public.migration_log where number = 162) then f := f || 'c: 162 is not recorded'::text; end if;

  if cardinality(f) > 0 then raise exception '162 FAILED: %', array_to_string(f, ' | '); end if;
  raise notice '162 CHECKS PASSED';
end;
$t$;
rollback;

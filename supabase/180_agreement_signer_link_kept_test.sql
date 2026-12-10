-- =============================================================================
-- 180_agreement_signer_link_kept_test.sql
-- Checks supabase/migrations/180_agreement_signer_link_kept.sql. RUN ORDER: after 180 (twice is fine). Dry run only,
-- on a local stand-in (seed parts 5 and 6: Alex's Harbour Rowing agreement waiting for Margaret Hale), never on
-- anything hosted. Everything it touches is undone by its own raise at the end, so it leaves nothing behind.
--
-- WHAT IT CHECKS (the seed's invented practice only)
--   a  a link sent before 180 keeps no copy: Copy link has nothing to hand out (null), and the link still opens
--   b  a kept link: the agreement's own coach (signed in with the code) gets the same token and its last day; asking
--      again hands out the same one (Copy never makes a link, so never ends the emailed one)
--   c  nobody else: an associate, the owner for an associate's agreement, a coach without the code, a client and anyone
--      signed out are refused; nobody signed in or out reads sponsor_sign_links itself
--   d  only the link its fingerprint names can be kept (a made-up token is refused)
--   e  withdrawn (cancelled): the link ends and its copy goes; Copy has nothing; the sponsor's page reads ended
--   f  a newer link ending an older one clears the older one's copy, and Copy hands out the newer
--   g  signed by the sponsor (065's sponsor_sign): the link ends and its copy goes; 180 is recorded
-- It ends with 180 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.c180_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.c180_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.c180_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
-- What a call answers, or its error code (run as whoever is set).
create or replace function pg_temp.c180_try(q text) returns text language plpgsql as $f$
declare r text;
begin
  execute q into r;
  return coalesce(r, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  ag constant uuid := '5eed0600-0027-4000-8000-000000000002';
  ver constant uuid := '5eed0600-0027-4000-8000-000000000003';
  link_id constant uuid := '5eed0600-0027-4000-8000-000000000004';
  alex uuid; alex_coach uuid; maya uuid; maya_coach uuid; client_u uuid;
  tok constant text := repeat('c', 64);
  tok2 constant text := repeat('d', 64);
  got text;
begin
  begin
    select c.user_id, c.id into alex, alex_coach from public.coaches c join public.agreements a on a.coach_id = c.id where a.id = ag;
    if alex is null then raise exception '180 FAILED: needs seed part 6 (Harbour Rowing''s agreement waiting for its sponsor).'; end if;
    select c.user_id, c.id into maya, maya_coach from public.coaches c where c.id <> alex_coach and c.role = 'coach' and c.active order by c.created_at limit 1;
    select p.user_id into client_u from public.client_profiles p where p.user_id is not null and not exists (select 1 from public.coaches c where c.user_id = p.user_id) limit 1;

    -- a: the seed's link was made before 180 (its fingerprint only)
    if (select token from public.sponsor_sign_links where id = link_id) is not null then f := f || 'a a link from before 180 keeps no copy'::text; end if;
    perform pg_temp.c180_as(alex);
    got := pg_temp.c180_try(format('select public.sponsor_link_copy(%L)::text', ag));
    if got <> 'null' then f := f || format('a Copy link has nothing to hand out for a link from before 180 (got %s)', left(got, 40)); end if;
    perform pg_temp.c180_anon();
    if (public.sponsor_link_open(tok) ->> 'state') is distinct from 'open' then f := f || 'a the link from before 180 still opens'::text; end if;
    perform pg_temp.c180_admin();

    -- b: the link kept
    update public.sponsor_sign_links set token = tok where id = link_id;
    perform pg_temp.c180_as(alex);
    got := pg_temp.c180_try(format('select public.sponsor_link_copy(%L) ->> %L', ag, 'token'));
    if got <> tok then f := f || format('b the agreement''s coach gets the same link (got %s)', left(got, 20)); end if;
    got := pg_temp.c180_try(format('select ((public.sponsor_link_copy(%L) ->> %L)::timestamptz > now())::text', ag, 'expires_at'));
    if got <> 'true' then f := f || 'b with its last day ahead'::text; end if;
    got := pg_temp.c180_try(format('select public.sponsor_link_copy(%L) ->> %L', ag, 'token'));
    if got <> tok then f := f || 'b asked again, the same link'::text; end if;
    perform pg_temp.c180_admin();
    if (select count(*) from public.sponsor_sign_links where agreement_id = ag and ended_at is null) <> 1 then f := f || 'b Copy made no new link and ended none'::text; end if;

    -- c: nobody else
    if maya is not null then
      perform pg_temp.c180_as(maya);
      got := pg_temp.c180_try(format('select public.sponsor_link_copy(%L)::text', ag));
      if got <> 'error 42501' then f := f || format('c an associate is refused (got %s)', left(got, 30)); end if;
      perform pg_temp.c180_admin();
      -- the owner, for an associate's agreement
      update public.agreements set coach_id = maya_coach where id = ag;
      update public.agreement_versions set coach_id = maya_coach where id = ver;
      update public.sponsor_sign_links set coach_id = maya_coach where id = link_id;
      perform pg_temp.c180_as(alex);
      got := pg_temp.c180_try(format('select public.sponsor_link_copy(%L)::text', ag));
      if got <> 'error 42501' then f := f || format('c the owner is refused an associate''s link (got %s)', left(got, 30)); end if;
      perform pg_temp.c180_admin();
      update public.agreements set coach_id = alex_coach where id = ag;
      update public.agreement_versions set coach_id = alex_coach where id = ver;
      update public.sponsor_sign_links set coach_id = alex_coach where id = link_id;
    else
      f := f || 'c setup: an associate coach (seed part 5)'::text;
    end if;
    perform pg_temp.c180_as(alex, 'aal1');
    got := pg_temp.c180_try(format('select public.sponsor_link_copy(%L)::text', ag));
    if got <> 'error 42501' then f := f || format('c a coach without the code is refused (got %s)', left(got, 30)); end if;
    if client_u is not null then
      perform pg_temp.c180_as(client_u);
      got := pg_temp.c180_try(format('select public.sponsor_link_copy(%L)::text', ag));
      if got <> 'error 42501' then f := f || format('c a client is refused (got %s)', left(got, 30)); end if;
    end if;
    perform pg_temp.c180_anon();
    got := pg_temp.c180_try(format('select public.sponsor_link_copy(%L)::text', ag));
    if got not like 'error %' then f := f || 'c anyone signed out is refused'::text; end if;
    got := pg_temp.c180_try('select count(*)::text from public.sponsor_sign_links');
    if got not like 'error %' then f := f || 'c signed out reads no links'::text; end if;
    perform pg_temp.c180_as(alex);
    got := pg_temp.c180_try('select token from public.sponsor_sign_links limit 1');
    if got not like 'error %' then f := f || 'c the coach never reads the table itself'::text; end if;
    perform pg_temp.c180_admin();

    -- d: only the link its fingerprint names
    got := pg_temp.c180_try(format('update public.sponsor_sign_links set token = %L where id = %L returning token', tok2, link_id));
    if got <> 'error 23514' then f := f || format('d a made-up token is refused (got %s)', left(got, 30)); end if;

    -- e: withdrawn
    update public.agreements set status = 'cancelled' where id = ag;
    if (select concat_ws(':', ended_at is not null, token is null) from public.sponsor_sign_links where id = link_id) <> 't:t' then f := f || 'e withdrawn, the link ends and its copy goes'::text; end if;
    perform pg_temp.c180_as(alex);
    got := pg_temp.c180_try(format('select public.sponsor_link_copy(%L)::text', ag));
    if got <> 'null' then f := f || 'e Copy has nothing once withdrawn'::text; end if;
    perform pg_temp.c180_anon();
    -- 'withdrawn' once 187 has run (B380: the page says the coach withdrew it), 'ended' before.
    if coalesce(public.sponsor_link_open(tok) ->> 'state', '') not in ('ended', 'withdrawn') then f := f || 'e the sponsor''s page reads ended (withdrawn after 187)'::text; end if;
    perform pg_temp.c180_admin();

    -- f: a newer link ends an older one, and its copy goes
    update public.agreements set status = 'sent' where id = ag;
    update public.sponsor_sign_links set ended_at = null, token = tok where id = link_id;
    update public.sponsor_sign_links set ended_at = now() where agreement_id = ag and ended_at is null;
    insert into public.sponsor_sign_links (coach_id, agreement_id, version_id, token_hash, token, sponsor_name, sponsor_email, expires_at)
      values (alex_coach, ag, ver, encode(sha256(convert_to(tok2, 'UTF8')), 'hex'), tok2, 'Margaret Hale', 'polish-contact-3@example.com', now() + interval '30 days');
    if (select token from public.sponsor_sign_links where id = link_id) is not null then f := f || 'f the older link''s copy goes'::text; end if;
    perform pg_temp.c180_as(alex);
    got := pg_temp.c180_try(format('select public.sponsor_link_copy(%L) ->> %L', ag, 'token'));
    if got <> tok2 then f := f || 'f Copy hands out the newer link'::text; end if;
    perform pg_temp.c180_admin();
    -- g: signed by the sponsor (065's sponsor_sign, as the server calls it)
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    perform set_config('role', 'service_role', true);
    got := pg_temp.c180_try(format('select public.sponsor_sign(%L, %L, %L, %L, null, %L, public.agreement_fingerprint(%L))::text', tok2, 'Margaret Hale', 'Performance director', 'PO-180-TEST', 'Margaret Hale', ver));
    perform pg_temp.c180_admin();
    if got like 'error %' then
      f := f || format('g setup: the sponsor signs (%s)', got);
    elsif (select concat_ws(':', ended_at is not null, token is null) from public.sponsor_sign_links where token_hash = encode(sha256(convert_to(tok2, 'UTF8')), 'hex')) <> 't:t' then
      f := f || 'g signed, the link ends and its copy goes'::text;
    end if;

    if not exists (select 1 from public.migration_log where number = 180) then f := f || 'g 180 recorded'::text; end if;
    if has_function_privilege('anon', 'public.sponsor_link_copy(uuid)', 'execute') then f := f || 'g never granted to anon'::text; end if;

    raise exception 'undo' using errcode = 'P0180';
  exception when sqlstate 'P0180' then
    perform pg_temp.c180_admin();
  end;

  if array_length(f, 1) > 0 then raise exception '180 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '180 CHECKS PASSED (everything it touched was undone)';
end
$t$;

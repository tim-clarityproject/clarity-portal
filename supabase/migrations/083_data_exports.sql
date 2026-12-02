-- =============================================================================
-- 083_data_exports.sql
-- "Download my data" (the Friday pack 2, part 3; Claude's call, 2 Dec: "You can download or delete your data at any
-- time" made true). The ZIP is made on the person's own device with their own sign-in, so the database's rules decide
-- what goes in it. It is saved straight away when it is ready within a minute. When it takes longer, the device keeps
-- it here and the person is emailed a one-click link, which ends after 7 days and works once.
--
-- New:
--   data_exports            one kept ZIP: whose it is (the account that made it), whose data it holds (themselves, or
--                           one client of a coach), the bytes (at most 50 MB), its file name, the link's SHA-256 (the
--                           link itself is never kept), when the link ends, when it was emailed and when it was taken.
--                           Row security on with no rules at all: only the functions below reach it.
--   data_export_keep(zip, file_name, profile)
--                           the signed-in person keeps their own ZIP (profile null), or a coach with the 6-digit code
--                           keeps one of their own client's (coach_owns_profile, 054: never another coach's client,
--                           never an associate's client for the owner, never a partner, whose code check is false).
--                           Only a whole ZIP (its first and closing records), at most 10 and 100 MB a day per person,
--                           and 250 MB kept and not yet taken across everyone. Returns the new id.
--   data_export_may_link(id)  asked by the server AS THE PERSON: the ZIP is theirs, has no link yet, and, for a client's,
--                           they hold that client now with the 6-digit code (coach_owns_profile).
--   data_export_link(id, user)  the server's alone (service role): makes the link (64 random hex characters, 7 days)
--                           once, for that person's own row (a client's only while they're still its active coach,
--                           never a partner), with their own account's email; the link is never handed to a browser.
--   data_export_mark_emailed(id, user)  the server records that the email went.
--   data_export_take(link)  anyone holding the link (no sign-in, as every one-click link): the ZIP once, while the link
--                           lasts; then its bytes are emptied. An ended, used or unknown link answers only
--                           { ok: false, reason } and never says whose it was.
--   data_export_purge()     deletes every kept ZIP 8 days after it was made, taken or not; pg_cron's job
--                           'clarity-data-exports' runs it daily at 03:40 UTC where pg_cron is on.
-- Safe to run twice. Needs 054 (coach_code_ok, coach_owns_profile). RUN ORDER: after 080 (081 and 082 are the Friday
-- pack 2's other parts and don't depend on it); then 083_data_exports_test.sql and 083_data_exports_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.coach_owns_profile(uuid)') is null or to_regprocedure('public.coach_code_ok()') is null then
    raise exception '083 needs 054 (coach_code_ok, coach_owns_profile) first.';
  end if;
end
$$;

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.data_exports (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null references auth.users (id) on delete cascade,
  profile_id  uuid references public.client_profiles (id) on delete cascade,
  zip         bytea not null check (octet_length(zip) <= 52428800),
  file_name   text not null check (char_length(file_name) between 1 and 200),
  link_hash   text unique check (link_hash is null or link_hash ~ '^[0-9a-f]{64}$'),
  link_ends_at timestamptz,
  emailed_at  timestamptz,
  taken_at    timestamptz,
  created_at  timestamptz not null default now(),
  check ((link_hash is null) = (link_ends_at is null)),
  -- A ZIP is never empty until it has been taken.
  check (taken_at is not null or octet_length(zip) > 0)
);
create index if not exists data_exports_owner_made on public.data_exports (owner, created_at);

alter table public.data_exports enable row level security;
revoke all on public.data_exports from public, anon, authenticated;
comment on table public.data_exports is
  'Download my data (083): a ZIP made on the person''s device and kept for its one-click link (7 days, once). No rules: only the 083 functions reach it.';

create or replace function public.data_export_keep(p_zip bytea, p_file_name text, p_profile uuid default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
  v_name text := btrim(regexp_replace(coalesce(p_file_name, ''), '[\x00-\x1f/\\]', ' ', 'g'));
begin
  if v_user is null then
    raise exception 'Sign in to carry on.' using errcode = '42501';
  end if;
  if p_profile is not null and not public.coach_owns_profile(p_profile) then
    raise exception 'That client isn’t yours.' using errcode = '42501';
  end if;
  if p_zip is null or octet_length(p_zip) = 0 or octet_length(p_zip) > 52428800 then
    raise exception 'That file is too large to keep.' using errcode = '22023';
  end if;
  -- A ZIP starts "PK\x03\x04": nothing else is kept.
  if substring(p_zip from 1 for 4) <> '\x504b0304'::bytea then
    raise exception 'That isn’t a ZIP file.' using errcode = '22023';
  end if;
  -- ...and ends with the ZIP's own closing record (the ZIPs the portal makes have no comment).
  if octet_length(p_zip) < 22 or substring(p_zip from octet_length(p_zip) - 21 for 4) <> '\x504b0506'::bytea then
    raise exception 'That isn’t a ZIP file.' using errcode = '22023';
  end if;
  -- Room: at most 100 MB a person a day, and at most 250 MB kept and not yet taken across everyone (the break-it
  -- tester: 10 × 50 MB a day per account would fill a small database).
  if coalesce((select sum(octet_length(zip)) from public.data_exports where owner = v_user and created_at > now() - interval '1 day'), 0)
     + octet_length(p_zip) > 104857600 then
    raise exception 'You’ve downloaded a lot today, so save this one straight away instead.' using errcode = '54000';
  end if;
  if coalesce((select sum(octet_length(zip)) from public.data_exports where taken_at is null), 0) + octet_length(p_zip) > 262144000 then
    raise exception 'There’s no room to keep it just now, so save it straight away instead.' using errcode = '54000';
  end if;
  if char_length(v_name) = 0 or char_length(v_name) > 200 or v_name !~* '\.zip$' then
    v_name := 'The Clarity Portal data.zip';
  end if;
  if (select count(*) from public.data_exports where owner = v_user and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You’ve made 10 downloads today, so try again tomorrow.' using errcode = '54000';
  end if;
  insert into public.data_exports (owner, profile_id, zip, file_name) values (v_user, p_profile, p_zip, v_name)
  returning id into v_id;
  return v_id;
end;
$$;

-- Whether the signed-in person may have this ZIP's link emailed to them: it is theirs, has no link yet, and, for a
-- coach's export of a client, they hold that client now, with the 6-digit code (the break-it tester: a coach with only
-- a password got a client's ZIP). The server asks this as the person before it makes the link.
create or replace function public.data_export_may_link(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.data_exports e
     where e.id = p_id and e.owner = (select auth.uid()) and e.link_hash is null and e.taken_at is null
       and (e.profile_id is null or public.coach_owns_profile(e.profile_id))
  );
$$;

-- The link itself is made only by the server (service role), for the person it has just checked, and is never handed to
-- a browser: it goes only into the email to that person's own address (the break-it tester: a link handed back to the
-- browser made the table a public file host).
drop function if exists public.data_export_link(uuid);
create or replace function public.data_export_link(p_id uuid, p_user uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.data_exports;
  v_link text := encode(extensions.gen_random_bytes(32), 'hex');
  v_email text;
begin
  select * into r from public.data_exports where id = p_id and owner = p_user for update;
  if not found then
    raise exception 'That download isn’t theirs.' using errcode = '42501';
  end if;
  if r.link_hash is not null or r.taken_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'made');
  end if;
  -- A client's export: the person must still be that client's own active coach (never a partner).
  if r.profile_id is not null and not exists (
       select 1 from public.client_profiles p join public.coaches c on c.id = p.coach_id
        where p.id = r.profile_id and c.user_id = p_user and c.active and c.role <> 'partner') then
    raise exception 'That client isn’t theirs.' using errcode = '42501';
  end if;
  update public.data_exports
     set link_hash = encode(sha256(convert_to(v_link, 'UTF8')), 'hex'), link_ends_at = now() + interval '7 days'
   where id = r.id;
  select email into v_email from auth.users where id = p_user;
  return jsonb_build_object('ok', true, 'link', v_link, 'email', v_email, 'file_name', r.file_name,
                            'ends_at', now() + interval '7 days', 'client', r.profile_id is not null,
                            'first_name', (select first_name from public.profiles where id = p_user),
                            'client_name', (select name from public.client_profiles where id = r.profile_id));
end;
$$;

drop function if exists public.data_export_mark_emailed(uuid);
create or replace function public.data_export_mark_emailed(p_id uuid, p_user uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.data_exports set emailed_at = coalesce(emailed_at, now())
   where id = p_id and owner = p_user and link_hash is not null;
$$;

create or replace function public.data_export_take(p_link text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.data_exports;
  v_hash text;
  v_zip bytea;
begin
  if p_link is null or p_link !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  v_hash := encode(sha256(convert_to(p_link, 'UTF8')), 'hex');
  select * into r from public.data_exports where link_hash = v_hash for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  if r.taken_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'used');
  end if;
  if r.link_ends_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'ended');
  end if;
  v_zip := r.zip;
  update public.data_exports set taken_at = now(), zip = ''::bytea where id = r.id;
  return jsonb_build_object('ok', true, 'zip', encode(v_zip, 'base64'), 'file_name', r.file_name);
end;
$$;

create or replace function public.data_export_purge()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare n integer;
begin
  delete from public.data_exports where created_at < now() - interval '8 days';
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.data_export_keep(bytea, text, uuid) from public, anon;
revoke all on function public.data_export_may_link(uuid) from public, anon;
revoke all on function public.data_export_link(uuid, uuid) from public, anon, authenticated;
revoke all on function public.data_export_mark_emailed(uuid, uuid) from public, anon, authenticated;
revoke all on function public.data_export_take(text) from public;
revoke all on function public.data_export_purge() from public, anon, authenticated;
grant execute on function public.data_export_keep(bytea, text, uuid) to authenticated;
grant execute on function public.data_export_may_link(uuid) to authenticated;
grant execute on function public.data_export_link(uuid, uuid) to service_role;
grant execute on function public.data_export_mark_emailed(uuid, uuid) to service_role;
grant execute on function public.data_export_take(text) to anon, authenticated;
grant execute on function public.data_export_purge() to service_role;

-- The daily clean-up, where pg_cron is on (as 058 and 061 schedule theirs).
do $$
begin
  if to_regnamespace('cron') is null or to_regprocedure('cron.schedule(text,text,text)') is null then
    raise notice '083: pg_cron isn''t on this database, so the clean-up of kept downloads isn''t scheduled here.';
    return;
  end if;
  execute 'select cron.schedule($1, $2, $3)' using 'clarity-data-exports', '40 3 * * *', 'select public.data_export_purge()';
  raise notice '083: kept downloads are deleted 8 days after they were made (cron job clarity-data-exports, 03:40 UTC).';
end
$$;

select public.record_migration(83, '083_data_exports');

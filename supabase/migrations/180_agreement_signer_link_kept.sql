-- =============================================================================
-- 180_agreement_signer_link_kept.sql
-- Cycle 30 (agree), B304 (Tim, NEXT.md 9 Dec 20:22, answer 3): an organisation's sent agreement gets Send a reminder
-- now and Copy link, as DocuSign allows for any signer. "Store the link, as one-click links already do, with the same
-- protections: it ends when the agreement is signed or withdrawn, it's never logged, and only the agreement's coach can
-- copy it. Copy link never ends the emailed link."
--
-- 065 kept a sponsor's signing link as its fingerprint only (sponsor_sign_links.token_hash), so neither a reminder nor
-- Copy link could hand the same link out again. This migration:
--   1. sponsor_sign_links.token: the link itself, kept as 073's one_click_links.token is: 64 hex letters, and only ever
--      the one its fingerprint names (a check), on a table nobody but the server reads (065: row security on, no rules,
--      no grants to anon or authenticated). A link sent before 180 has none, and stays as it is.
--   2. The link ends, and its kept copy goes, when it is signed or withdrawn: a trigger on sponsor_sign_links clears
--      `token` whenever `ended_at` is set (065's sponsor_sign sets it on signing; sponsor_send sets it when a newer link
--      replaces it), and a trigger on agreements ends the agreement's open links the moment it is signed, withdrawn
--      (cancelled), expired or ended, whichever path changed it.
--   3. sponsor_link_copy(agreement): the agreement's own coach only (my_coach_id(): signed in with the 6-digit code;
--      never the owner for an associate's agreement, never a partner), while it waits for the sponsor's signature: the
--      open link's token and its last day, or null when there is none to copy (signed, withdrawn, run out, or sent
--      before 180). It hands back the link that was emailed; it never makes a new one, so it never ends the emailed one.
--      Nothing here raises, notices or logs a token.
-- Safe to run twice. Needs 065 (sponsor_sign_links) and 054 (my_coach_id).
-- Test: supabase/180_agreement_signer_link_kept_test.sql (local stand-in only, never anything hosted).
-- =============================================================================

do $$
begin
  if to_regclass('public.sponsor_sign_links') is null or to_regprocedure('public.my_coach_id()') is null then
    raise exception '180 needs 054 and 065 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the link itself
alter table public.sponsor_sign_links add column if not exists token text;
alter table public.sponsor_sign_links drop constraint if exists sponsor_sign_links_token_ok;
alter table public.sponsor_sign_links add constraint sponsor_sign_links_token_ok
  check (token is null or (token ~ '^[0-9a-f]{64}$' and encode(sha256(convert_to(token, 'UTF8')), 'hex') = token_hash));
comment on column public.sponsor_sign_links.token is
  'The signing link itself (180, B304), kept as 073''s one-click links keep theirs, so a reminder and Copy link hand out the same link. Cleared when the link ends. The server''s and sponsor_link_copy''s alone.';
-- Never readable by anyone signed in or signed out (065 granted nothing; said again here in case).
revoke all on table public.sponsor_sign_links from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. it ends when signed or withdrawn
create or replace function public.sponsor_sign_links_token_ends()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.ended_at is not null then
    new.token := null;
  end if;
  return new;
end;
$$;
drop trigger if exists sponsor_sign_links_token_ends on public.sponsor_sign_links;
create trigger sponsor_sign_links_token_ends before insert or update on public.sponsor_sign_links
  for each row execute function public.sponsor_sign_links_token_ends();

create or replace function public.agreements_end_signer_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('signed', 'cancelled', 'expired', 'ended', 'ended_not_renewed') and new.status is distinct from old.status then
    update public.sponsor_sign_links set ended_at = now()
     where agreement_id = new.id and ended_at is null;
  end if;
  return new;
end;
$$;
revoke all on function public.agreements_end_signer_links() from public, anon, authenticated;
drop trigger if exists agreements_end_signer_links on public.agreements;
create trigger agreements_end_signer_links after update of status on public.agreements
  for each row execute function public.agreements_end_signer_links();

-- Links already ended keep no copy (none has one before 180; said for a rerun).
update public.sponsor_sign_links set token = null where token is not null and ended_at is not null;

-- ---------------------------------------------------------------- 3. Copy link, for the agreement's own coach
create or replace function public.sponsor_link_copy(p_agreement uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_coach uuid := public.my_coach_id();
  l record;
begin
  if v_coach is null then
    raise exception 'Sign in with your code to carry on.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.agreements a where a.id = p_agreement and a.coach_id = v_coach and a.kind = 'sponsor') then
    raise exception 'That agreement isn’t yours.' using errcode = '42501';
  end if;
  select sl.token, sl.expires_at into l
    from public.sponsor_sign_links sl
    join public.agreements a on a.id = sl.agreement_id
    join public.agreement_versions v on v.id = sl.version_id
   where sl.agreement_id = p_agreement and sl.coach_id = v_coach and sl.ended_at is null and sl.expires_at > now()
     and sl.token is not null and a.status = 'sent' and v.status = 'sent' and v.sponsor_signed_at is null
   order by sl.created_at desc
   limit 1;
  if not found then
    return null;
  end if;
  return jsonb_build_object('token', l.token, 'expires_at', l.expires_at);
end;
$$;
revoke all on function public.sponsor_link_copy(uuid) from public, anon;
grant execute on function public.sponsor_link_copy(uuid) to authenticated;
comment on function public.sponsor_link_copy(uuid) is
  'B304 (180): the open signing link of an organisation''s agreement waiting for its sponsor, for its own coach''s Copy link; null when there is none. Never makes a link, so never ends the emailed one.';

select public.record_migration(180, '180_agreement_signer_link_kept');

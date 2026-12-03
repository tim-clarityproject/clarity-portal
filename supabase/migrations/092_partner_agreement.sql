-- =============================================================================
-- 092: the Health Check partner agreement, signed in the Portal (Tim, 3 Dec 2026, 13:59; partner-agreement-signing.md).
--
-- A partner signs their partner agreement the first time they sign in, and again whenever Tim publishes a new version.
-- Until they have signed the current version, nothing in the partner area works and no Health Check link can be made.
--
--   1. partner_details: what Tim enters for a partner (the legal party's name, company number (optional), registered
--      address, and the signer's name and role). Section 1's Partner bullet and section 10 are filled from it.
--   2. partner_agreement_versions: each published version's text, word for word, with the partner's details as
--      placeholders (src/content/partnerAgreement.js holds the same). Tim signs a version by publishing it ("Signed for
--      The Clarity Project LTD by Dr Tim Dutton, Director", on the date it was published). Published versions never
--      change. A new one is published with partner_agreement_publish(), from the SQL editor only.
--   3. partner_agreement_signatures: one row per partner per version, insert only: the exact text signed and its
--      SHA-256, the name typed, the time, and the IP address and browser as the database's own gateway saw them (the
--      request's headers, never a value the caller sends). Two tabs signing at once make one row. Its PDF is kept on the
--      row once made (by the server's key), and it is emailed once. The rows outlive the partner's account (no foreign
--      key to it) and are deleted 6 years after the agreement ends (the partner switched off or their account deleted),
--      nightly, by partner_agreements_cleanup().
--   4. partner_code_ok() (075), which every partner function asks (partner_hc_create, partner_hc_list,
--      partner_hc_answers), now also asks that the current version is signed. The old check, without that, is
--      _partner_session_ok(), asked by the agreement's own functions. Links already sent keep working: a guest's link
--      never asks either.
--
-- Additive and safe to run twice. Needs 054 (the owner check) and 075.
-- Tests: supabase/092_partner_agreement_test.sql and supabase/092_partner_agreement_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.partner_code_ok()') is null or to_regprocedure('public._coach_owner_signed_in()') is null
     or to_regprocedure('public.coach_code_ok()') is null or to_regprocedure('public._coach_auth_session_ok(timestamptz)') is null then
    raise exception '092 needs 054, 055 and 075 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the partner's details
create table if not exists public.partner_details (
  coach_id           uuid primary key references public.coaches(id) on delete cascade,
  party_name         text not null check (char_length(party_name) between 1 and 200),
  company_number     text check (company_number is null or char_length(company_number) between 1 and 40),
  registered_address text not null check (char_length(registered_address) between 1 and 400),
  signer_name        text not null check (char_length(signer_name) between 1 and 160),
  signer_role        text not null check (char_length(signer_role) between 1 and 80),
  updated_at         timestamptz not null default now()
);
comment on table public.partner_details is
  'A Health Check partner''s details for their partner agreement (092): entered by the owner, read through the agreement''s functions only.';
alter table public.partner_details enable row level security;
revoke all on table public.partner_details from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 2. the published versions
create table if not exists public.partner_agreement_versions (
  version      integer primary key check (version >= 1),
  body         text not null check (char_length(body) between 100 and 100000 and body like '%{{party_name}}%'),
  published_at timestamptz not null default now(),
  signed_for   text not null default 'Signed for The Clarity Project LTD by Dr Tim Dutton, Director'
);
comment on table public.partner_agreement_versions is
  'Each published version of the Health Check partner agreement (092), word for word with the partner''s details as placeholders. Publishing is The Clarity Project''s signature. Never changed or removed.';
alter table public.partner_agreement_versions enable row level security;
revoke all on table public.partner_agreement_versions from public, anon, authenticated, service_role;

create or replace function public.partner_agreement_versions_kept()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'A published partner agreement is kept as it was published.' using errcode = '23514';
end;
$$;
revoke all on function public.partner_agreement_versions_kept() from public, anon, authenticated, service_role;
drop trigger if exists partner_agreement_versions_kept on public.partner_agreement_versions;
create trigger partner_agreement_versions_kept before update or delete on public.partner_agreement_versions
  for each row execute function public.partner_agreement_versions_kept();
drop trigger if exists partner_agreement_versions_kept_all on public.partner_agreement_versions;
create trigger partner_agreement_versions_kept_all before truncate on public.partner_agreement_versions
  for each statement execute function public.partner_agreement_versions_kept();

-- Version 1, published by Tim on 3 Dec 2026 (src/content/partnerAgreement.js, the same words).
insert into public.partner_agreement_versions (version, body, published_at)
values (1, $agreement$# Health Check partner agreement

Version 1, 3 December 2026

## 1. Who this agreement is between

This agreement is between:

- **The Clarity Project LTD**, company number 12817337, 30 Francis Green Lane, Penkridge, Stafford, ST19 5HF ("we" or "The Clarity Project").
- **{{party_name}}**{{company_number}}, {{registered_address}} ("the Partner"). The Partner acts through its {{signer_role}}, {{signer_name}}, who is the only person who uses the partner login. In this agreement, "they" and "their" mean the Partner acting through {{signer_first_name}}.

It starts on 4 December 2026, or the day both people sign it if that is later. It carries on until either side ends it under section 8.

In this agreement:

- **The Portal** means The Clarity Portal at portal.theclarityproject.co.uk.
- **A Health Check** means the outside Strategic Alignment Health Check in the Portal.
- **A guest** means anyone who opens a Health Check link the Partner sent.
- **Guest answers** means everything a guest enters, and the results and PDF the Portal makes from them.

## 2. What the Partner does

The Partner uses a partner login to the Portal to send Health Checks to their own contacts and to give them their results.

2.1 We give the Partner a partner login. With it they can create and send Health Check links, and see the list and results of the links they sent. They cannot see anything else in the Portal.

2.2 Guests see the Partner's first name on their Health Check, under The Clarity Project's name.

2.3 When a guest finishes, their answers go to the Partner only. We see that the Health Check is finished, but not the answers.

2.4 The Partner keeps their login details private, uses the login themselves and nobody else, and tells us straight away if they think someone else has used it.

2.5 The Partner sends Health Check links only to people they have a real working reason to contact, such as a client, a prospective client or someone who asked for one.

## 3. Who is responsible for the data

The Clarity Project is responsible for guest answers held in the Portal. The Partner is responsible for any copy they take out of it.

3.1 Inside the Portal, The Clarity Project is the controller under the UK GDPR and the Data Protection Act 2018. The Partner uses the Portal on our behalf and follows this agreement and our Privacy Policy.

3.2 Outside the Portal, the Partner is the controller of any guest answers they download, copy, note down or use in their own work with a guest. They are responsible for meeting data protection law for that use, and for paying any data protection fee they owe to the ICO.

3.3 Each side helps the other meet the law. That includes passing on, within 5 working days, any request from a guest to see, correct or delete their data, or any complaint about it.

## 4. What the Partner may do with guest answers

The Partner uses guest answers only to give that guest their Health Check results and to talk them through.

4.1 The Partner may:

- discuss a guest's results with that guest, and with the people in the guest's organisation who took part or who the guest agrees can see them;
- use the results in work the guest has asked them to do for them;
- use figures that are fully anonymous and can't identify a person or an organisation.

4.2 The Partner must not:

- sell, rent or give guest answers to anyone else;
- add guests to a mailing list, or send them marketing, unless the guest has agreed to it separately;
- put guest answers into an AI tool that may use them to train its models;
- use guest answers to judge or rate an individual for their employer, such as in a performance review, hiring or redundancy decision;
- publish anything that could identify a guest or their organisation, unless the guest agrees in writing.

4.3 The Partner keeps guest answers confidential. This carries on after the agreement ends.

## 5. Keeping data safe and deleting it

The Partner keeps copies safe, deletes them within 2 years of their last contact with the guest, and tells us of any data breach within 24 hours.

5.1 The Partner keeps any copy of guest answers on devices and accounts that are protected by a password or passcode, kept up to date, and used only by them.

5.2 The Portal deletes Health Check data 2 years after the guest's last visit. The Partner deletes their own copies within 2 years of their last contact with that guest, or sooner if the guest asks.

5.3 If a guest asks the Partner to delete their answers, they delete their copies within 1 month and tell us, so we can delete them from the Portal too.

5.4 If the Partner loses guest answers, or thinks someone has seen them who shouldn't have, they tell us within 24 hours at tim@theclarityproject.co.uk. Each side then helps the other decide whether the ICO or the guest must be told, which the law requires within 72 hours.

## 6. Brand and what the Partner says about the Health Check

The Health Check stays The Clarity Project's tool, and the Partner describes it only as the evidence allows.

6.1 The Health Check, its questions, scoring, reports and name belong to The Clarity Project. The Partner may use them only through the Portal, while this agreement lasts.

6.2 The Partner does not copy the Health Check, or make their own version of it, during this agreement or for 12 months after it ends.

6.3 The Partner may say they are a partner of The Clarity Project. They don't say they work for us, or speak for us, unless we agree in writing.

6.4 The Partner doesn't claim more than the evidence shows. They never say the Health Check or The Clarity Project caused an organisation's results.

## 7. Money

Neither side pays the other anything under this agreement. Any change to this must be agreed in writing, under section 9.4.

## 8. Ending the agreement

Either side can end this agreement with 30 days' notice by email, or straight away if the other side seriously breaks it.

8.1 A serious break includes using guest answers in a way section 4 forbids, or not reporting a data breach under section 5.4.

8.2 When the agreement ends, we switch off the partner login. Links nobody has started stop working and show that the link has ended. A guest who has already started can finish, and their answers still go to the Partner.

8.3 After it ends, the Partner may keep their copies of guest answers only to finish work they are doing for those guests, and deletes them as section 5.2 says.

8.4 Sections 3, 4, 5, 6.2 and 9 carry on after the agreement ends.

## 9. General terms

Each side is responsible for its own breaches, and the law of England and Wales applies.

9.1 Each side is responsible for loss it causes the other by breaking this agreement or data protection law. Neither side is responsible for indirect loss, such as lost profit. Nothing in this agreement limits liability that the law doesn't allow to be limited.

9.2 The Portal is provided as it is. We aim to keep it running, but we don't promise it will never be unavailable.

9.3 The Partner is independent. Nothing here makes them an employee, agent or business partner of The Clarity Project in a legal sense.

9.4 Changes to this agreement count only if both sides agree them by email or in writing.

9.5 This agreement is the whole agreement about Health Check partnering. It is governed by the law of England and Wales, and only the courts of England and Wales can decide disputes about it.

## 10. Signing

The Clarity Project LTD signs this agreement through its director, Dr Tim Dutton, by publishing this version in the Portal. The Partner signs through its {{signer_role}}, {{signer_name}}, by signing it in the Portal. Each side gets a PDF copy by email with both signatures and the signing record.
$agreement$, '2026-12-03 12:00:00+00')
on conflict (version) do nothing;

-- ---------------------------------------------------------------- 3. the signatures
create table if not exists public.partner_agreement_signatures (
  id                 uuid primary key default gen_random_uuid(),
  coach_id           uuid not null,  -- the partner's coaches row; no foreign key, so the record outlives the account
  user_id            uuid,
  version            integer not null references public.partner_agreement_versions(version),
  party_name         text not null,
  company_number     text,
  registered_address text not null,
  signer_name        text not null,
  signer_role        text not null,
  partner_email      text,
  signed_name        text not null check (char_length(signed_name) between 2 and 160),
  signed_text        text not null,
  text_sha256        text not null check (text_sha256 ~ '^[0-9a-f]{64}$'),
  signed_at          timestamptz not null default now(),
  ip_address         text check (ip_address is null or char_length(ip_address) <= 64),
  user_agent         text check (user_agent is null or char_length(user_agent) <= 400),
  published_at       timestamptz not null,
  signed_for         text not null,
  pdf                bytea,
  pdf_file_name      text check (pdf_file_name is null or (char_length(pdf_file_name) between 5 and 200 and pdf_file_name ~ '\.pdf$')),
  pdf_made_at        timestamptz,
  emailed_at         timestamptz,
  agreement_ended_at timestamptz,
  unique (coach_id, version)
);
comment on table public.partner_agreement_signatures is
  'Each partner''s signature of each version of their partner agreement (092): the exact text and its SHA-256, the name typed, the time, the IP address and browser. Insert only; its PDF and email are added once. Deleted 6 years after the agreement ends.';
alter table public.partner_agreement_signatures enable row level security;
revoke all on table public.partner_agreement_signatures from public, anon, authenticated, service_role;

-- What was signed never changes. Only the PDF (once), the email time, and when the agreement ended may be added.
create or replace function public.partner_agreement_signatures_kept()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if coalesce(current_setting('clarity.partner_agreement_cleanup', true), '') = 'on' then
      return old;
    end if;
    raise exception 'A signed partner agreement is kept for 6 years after it ends.' using errcode = '23514';
  end if;
  if (new.id, new.coach_id, new.user_id, new.version, new.party_name, new.company_number, new.registered_address, new.signer_name,
      new.signer_role, new.partner_email, new.signed_name, new.signed_text, new.text_sha256, new.signed_at, new.ip_address,
      new.user_agent, new.published_at, new.signed_for)
     is distinct from
     (old.id, old.coach_id, old.user_id, old.version, old.party_name, old.company_number, old.registered_address, old.signer_name,
      old.signer_role, old.partner_email, old.signed_name, old.signed_text, old.text_sha256, old.signed_at, old.ip_address,
      old.user_agent, old.published_at, old.signed_for) then
    raise exception 'A signed partner agreement is kept as it was signed.' using errcode = '23514';
  end if;
  if old.pdf is not null and (new.pdf is distinct from old.pdf or new.pdf_file_name is distinct from old.pdf_file_name
                              or new.pdf_made_at is distinct from old.pdf_made_at) then
    raise exception 'A signed partner agreement''s PDF is kept as it was made.' using errcode = '23514';
  end if;
  if new.pdf is not null and substring(new.pdf from 1 for 5) <> convert_to('%PDF-', 'UTF8') then
    raise exception 'Only a PDF is kept here.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.partner_agreement_signatures_kept() from public, anon, authenticated, service_role;
drop trigger if exists partner_agreement_signatures_kept on public.partner_agreement_signatures;
create trigger partner_agreement_signatures_kept before update or delete on public.partner_agreement_signatures
  for each row execute function public.partner_agreement_signatures_kept();

create or replace function public.partner_agreement_signatures_kept_all()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'A signed partner agreement is kept for 6 years after it ends.' using errcode = '23514';
end;
$$;
revoke all on function public.partner_agreement_signatures_kept_all() from public, anon, authenticated, service_role;
drop trigger if exists partner_agreement_signatures_kept_all on public.partner_agreement_signatures;
create trigger partner_agreement_signatures_kept_all before truncate on public.partner_agreement_signatures
  for each statement execute function public.partner_agreement_signatures_kept_all();

-- When the agreement ends (the partner switched off, section 8.2, or their account deleted), its records count 6 years
-- from then; switched on again, the agreement carries on.
create or replace function public.partner_agreement_ends_092()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.role = 'partner' then
      update public.partner_agreement_signatures set agreement_ended_at = now() where coach_id = old.id and agreement_ended_at is null;
    end if;
    return old;
  end if;
  if new.role = 'partner' or old.role = 'partner' then
    if new.active and new.role = 'partner' then
      update public.partner_agreement_signatures set agreement_ended_at = null where coach_id = new.id and agreement_ended_at is not null;
    else
      update public.partner_agreement_signatures set agreement_ended_at = now() where coach_id = new.id and agreement_ended_at is null;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.partner_agreement_ends_092() from public, anon, authenticated, service_role;
drop trigger if exists partner_agreement_ends_092 on public.coaches;
create trigger partner_agreement_ends_092 after update of active, role or delete on public.coaches
  for each row execute function public.partner_agreement_ends_092();

-- ---------------------------------------------------------------- 4. the checks
-- 075's partner_code_ok(), as it was: an active partner, signed in with the 6-digit code.
create or replace function public._partner_session_ok()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_reset timestamptz;
  v_ended timestamptz;
begin
  if coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    return false;
  end if;
  if not exists (select 1 from public.coaches c where c.user_id = (select auth.uid()) and c.role = 'partner' and c.active) then
    return false;
  end if;
  select a.last_reset_at, a.others_ended_at into v_reset, v_ended
    from public.coach_authenticators a where a.user_id = (select auth.uid());
  if v_reset is null and v_ended is null then
    return true;
  end if;
  return public._coach_auth_session_ok(v_reset);
end;
$$;
revoke all on function public._partner_session_ok() from public, anon, authenticated, service_role;

-- The version partners sign now: the newest published.
create or replace function public._partner_agreement_current()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select max(v.version) from public.partner_agreement_versions v where v.published_at <= now();
$$;
revoke all on function public._partner_agreement_current() from public, anon, authenticated, service_role;

-- 075's check, now also: the current version is signed (Tim, 3 Dec, item 2). Every partner function asks it.
create or replace function public.partner_code_ok()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public._partner_session_ok() then
    return false;
  end if;
  return exists (
    select 1 from public.partner_agreement_signatures s
      join public.coaches c on c.id = s.coach_id
     where c.user_id = (select auth.uid()) and c.role = 'partner'
       and s.version = public._partner_agreement_current());
end;
$$;
revoke all on function public.partner_code_ok() from public, anon;
grant execute on function public.partner_code_ok() to authenticated;

-- ---------------------------------------------------------------- 5. the text
-- One line: no control characters, one space for any run of spaces, and none of the marks the text uses for itself.
create or replace function public._partner_detail(p_value text, p_max integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(left(btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(p_value, ''), '[\t\n\r]', ' ', 'g'),
    '[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF*{}]', '', 'g'), '\s+', ' ', 'g')), p_max), '');
$$;
revoke all on function public._partner_detail(text, integer) from public, anon, authenticated, service_role;

-- A version filled with a partner's details, as src/content/partnerAgreement.js fillPartnerAgreement does.
create or replace function public._partner_agreement_fill(p_body text, d public.partner_details)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(replace(replace(replace(replace(p_body,
    '{{party_name}}', d.party_name),
    '{{company_number}}', case when coalesce(d.company_number, '') <> '' then ', company number ' || d.company_number else '' end),
    '{{registered_address}}', d.registered_address),
    '{{signer_role}}', lower(d.signer_role)),
    '{{signer_name}}', d.signer_name),
    '{{signer_first_name}}', split_part(d.signer_name, ' ', 1));
$$;
revoke all on function public._partner_agreement_fill(text, public.partner_details) from public, anon, authenticated, service_role;

create or replace function public._partner_sha256(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(p_text, 'UTF8')), 'hex');
$$;
revoke all on function public._partner_sha256(text) from public, anon, authenticated, service_role;

-- A signature row as the page, the PDF and Tim's partner page read it (the PDF itself only when asked).
create or replace function public._partner_signature_json(s public.partner_agreement_signatures, p_with_pdf boolean)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'version', s.version, 'party_name', s.party_name, 'company_number', s.company_number,
    'registered_address', s.registered_address, 'signer_name', s.signer_name, 'signer_role', s.signer_role,
    'signed_name', s.signed_name, 'signed_at', s.signed_at, 'ip_address', s.ip_address, 'user_agent', s.user_agent,
    'text', s.signed_text, 'sha256', s.text_sha256, 'published_at', s.published_at, 'signed_for', s.signed_for,
    'pdf_made', s.pdf is not null, 'pdf_file_name', s.pdf_file_name, 'ended_at', s.agreement_ended_at)
    || case when p_with_pdf and s.pdf is not null then jsonb_build_object('pdf', encode(s.pdf, 'base64')) else '{}'::jsonb end;
$$;
revoke all on function public._partner_signature_json(public.partner_agreement_signatures, boolean) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 6. the partner's own
-- The agreement to read now (or that it isn't ready yet), whether it is signed, and every version they have signed.
create or replace function public.partner_agreement_mine()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me    uuid := (select auth.uid());
  v_coach public.coaches;
  v_cur   public.partner_agreement_versions;
  d       public.partner_details;
  v_text  text;
  v_owner text;
begin
  if v_me is null or not public._partner_session_ok() then
    raise exception 'Only a Health Check partner can do this.' using errcode = '42501';
  end if;
  select * into v_coach from public.coaches c where c.user_id = v_me and c.role = 'partner' and c.active;
  select * into v_cur from public.partner_agreement_versions v where v.version = public._partner_agreement_current();
  select * into d from public.partner_details pd where pd.coach_id = v_coach.id;
  if found then
    v_text := public._partner_agreement_fill(v_cur.body, d);
  end if;
  select c.display_first_name into v_owner from public.coaches c where c.role = 'owner' and c.active order by c.created_at limit 1;
  return jsonb_build_object(
    'ok', true,
    'version', v_cur.version,
    'published_at', v_cur.published_at,
    'signed_for', v_cur.signed_for,
    'ready', v_text is not null,
    'text', v_text,
    'sha256', case when v_text is null then null else public._partner_sha256(v_text) end,
    'party_name', d.party_name,
    'signer_name', d.signer_name,
    'owner_first', coalesce(v_owner, ''),
    'signed', exists (select 1 from public.partner_agreement_signatures s where s.coach_id = v_coach.id and s.version = v_cur.version),
    'signatures', coalesce((select jsonb_agg(public._partner_signature_json(s, false) - 'text' order by s.version desc)
                              from public.partner_agreement_signatures s where s.coach_id = v_coach.id), '[]'::jsonb));
end;
$$;
revoke all on function public.partner_agreement_mine() from public, anon, service_role;
grant execute on function public.partner_agreement_mine() to authenticated;

-- Signing: the tick, the full name, and the text exactly as read (its SHA-256). Two tabs at once make one record.
create or replace function public.partner_agreement_sign(p_version integer, p_sha256 text, p_name text, p_agreed boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me      uuid := (select auth.uid());
  v_coach   public.coaches;
  v_cur     public.partner_agreement_versions;
  d         public.partner_details;
  v_text    text;
  v_name    text := public._partner_detail(p_name, 160);
  v_headers jsonb;
  v_ip      text;
  v_agent   text;
  v_email   text;
  s         public.partner_agreement_signatures;
begin
  if v_me is null or not public._partner_session_ok() then
    raise exception 'Only a Health Check partner can do this.' using errcode = '42501';
  end if;
  if coalesce(p_agreed, false) is not true then
    raise exception 'Tick the box to carry on.' using errcode = '22023';
  end if;
  if v_name is null or char_length(v_name) < 2 then
    raise exception 'Type your full name to carry on.' using errcode = '22023';
  end if;
  select * into v_coach from public.coaches c where c.user_id = v_me and c.role = 'partner' and c.active;
  -- One signing at a time for each partner, so two tabs at once can't both pass the check below.
  perform pg_advisory_xact_lock(hashtext('partner_agreement_sign:' || v_coach.id::text));
  select * into s from public.partner_agreement_signatures x where x.coach_id = v_coach.id and x.version = p_version;
  if found then
    return jsonb_build_object('ok', true, 'already', true, 'version', s.version, 'signed_at', s.signed_at, 'id', s.id);
  end if;
  select * into v_cur from public.partner_agreement_versions v where v.version = public._partner_agreement_current();
  if v_cur.version is distinct from p_version then
    raise exception 'There’s a newer version of this agreement. Read it again, then sign.' using errcode = 'CC409';
  end if;
  select * into d from public.partner_details pd where pd.coach_id = v_coach.id;
  if not found then
    raise exception 'Your agreement isn’t ready yet.' using errcode = 'CC409';
  end if;
  v_text := public._partner_agreement_fill(v_cur.body, d);
  if public._partner_sha256(v_text) is distinct from lower(coalesce(p_sha256, '')) then
    raise exception 'This agreement changed while you were reading it. Read it again, then sign.' using errcode = 'CC409';
  end if;
  -- Where the request came from, as the database's own gateway saw it: never a value the caller sends.
  v_headers := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_ip := left(btrim(coalesce(nullif(split_part(v_headers ->> 'x-forwarded-for', ',', 1), ''), v_headers ->> 'cf-connecting-ip',
                              v_headers ->> 'x-real-ip', '')), 64);
  v_agent := left(coalesce(v_headers ->> 'user-agent', ''), 400);
  select u.email into v_email from auth.users u where u.id = v_me;
  insert into public.partner_agreement_signatures (coach_id, user_id, version, party_name, company_number, registered_address,
    signer_name, signer_role, partner_email, signed_name, signed_text, text_sha256, ip_address, user_agent, published_at, signed_for)
  values (v_coach.id, v_me, v_cur.version, d.party_name, d.company_number, d.registered_address, d.signer_name, d.signer_role,
    v_email, v_name, v_text, public._partner_sha256(v_text), nullif(v_ip, ''), nullif(v_agent, ''), v_cur.published_at, v_cur.signed_for)
  on conflict (coach_id, version) do nothing
  returning * into s;
  if s.id is null then
    select * into s from public.partner_agreement_signatures x where x.coach_id = v_coach.id and x.version = p_version;
    return jsonb_build_object('ok', true, 'already', true, 'version', s.version, 'signed_at', s.signed_at, 'id', s.id);
  end if;
  return jsonb_build_object('ok', true, 'already', false, 'version', s.version, 'signed_at', s.signed_at, 'id', s.id);
end;
$$;
revoke all on function public.partner_agreement_sign(integer, text, text, boolean) from public, anon, service_role;
grant execute on function public.partner_agreement_sign(integer, text, text, boolean) to authenticated;

-- One signed version in full (its text, evidence and kept PDF): the partner's own, or any partner's for the owner.
create or replace function public.partner_agreement_record(p_version integer, p_coach uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me    uuid := (select auth.uid());
  v_coach uuid;
  s       public.partner_agreement_signatures;
begin
  if v_me is null then
    raise exception 'Sign in to carry on.' using errcode = '42501';
  end if;
  if p_coach is null then
    if not public._partner_session_ok() then
      raise exception 'Only a Health Check partner can do this.' using errcode = '42501';
    end if;
    select c.id into v_coach from public.coaches c where c.user_id = v_me and c.role = 'partner' and c.active;
  else
    if not (public.coach_code_ok() and public._coach_owner_signed_in()) then
      raise exception 'Only the owner can do this.' using errcode = '42501';
    end if;
    v_coach := p_coach;
  end if;
  select * into s from public.partner_agreement_signatures x where x.coach_id = v_coach and x.version = p_version;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_signed');
  end if;
  return jsonb_build_object('ok', true) || public._partner_signature_json(s, true);
end;
$$;
revoke all on function public.partner_agreement_record(integer, uuid) from public, anon, service_role;
grant execute on function public.partner_agreement_record(integer, uuid) to authenticated;

-- ---------------------------------------------------------------- 7. the owner's
-- Every partner: their details, whether the current version is signed, and each version they signed.
create or replace function public.partner_agreements_for_owner()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cur integer := public._partner_agreement_current();
begin
  if (select auth.uid()) is null or not (public.coach_code_ok() and public._coach_owner_signed_in()) then
    raise exception 'Only the owner can do this.' using errcode = '42501';
  end if;
  return jsonb_build_object('version', v_cur, 'partners', coalesce((
    select jsonb_object_agg(c.id, jsonb_build_object(
      'details', (select to_jsonb(d) - 'coach_id' from public.partner_details d where d.coach_id = c.id),
      'signed_current', exists (select 1 from public.partner_agreement_signatures s where s.coach_id = c.id and s.version = v_cur),
      'signatures', coalesce((select jsonb_agg(jsonb_build_object('version', s.version, 'signed_at', s.signed_at, 'signed_name', s.signed_name,
                                                                  'pdf_made', s.pdf is not null) order by s.version desc)
                                from public.partner_agreement_signatures s where s.coach_id = c.id), '[]'::jsonb)))
      from public.coaches c where c.role = 'partner'), '{}'::jsonb));
end;
$$;
revoke all on function public.partner_agreements_for_owner() from public, anon, service_role;
grant execute on function public.partner_agreements_for_owner() to authenticated;

-- The owner enters or edits a partner's details. A version already signed keeps the details it was signed with.
create or replace function public.partner_details_save(p_coach uuid, p_party text, p_company_number text, p_address text,
                                                       p_signer_name text, p_signer_role text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_party   text := public._partner_detail(p_party, 200);
  v_number  text := public._partner_detail(p_company_number, 40);
  v_address text := public._partner_detail(p_address, 400);
  v_signer  text := public._partner_detail(p_signer_name, 160);
  v_role    text := public._partner_detail(p_signer_role, 80);
begin
  if (select auth.uid()) is null or not (public.coach_code_ok() and public._coach_owner_signed_in()) then
    raise exception 'Only the owner can do this.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.coaches c where c.id = p_coach and c.role = 'partner') then
    raise exception 'That isn’t a Health Check partner.' using errcode = '22023';
  end if;
  if v_party is null then raise exception 'Type the partner’s legal name to carry on.' using errcode = '22023'; end if;
  if v_address is null then raise exception 'Type their registered address to carry on.' using errcode = '22023'; end if;
  if v_signer is null then raise exception 'Type who signs for them to carry on.' using errcode = '22023'; end if;
  if v_role is null then raise exception 'Type the signer’s role to carry on.' using errcode = '22023'; end if;
  insert into public.partner_details (coach_id, party_name, company_number, registered_address, signer_name, signer_role, updated_at)
  values (p_coach, v_party, v_number, v_address, v_signer, v_role, now())
  on conflict (coach_id) do update set party_name = excluded.party_name, company_number = excluded.company_number,
    registered_address = excluded.registered_address, signer_name = excluded.signer_name, signer_role = excluded.signer_role,
    updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.partner_details_save(uuid, text, text, text, text, text) from public, anon, service_role;
grant execute on function public.partner_details_save(uuid, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------- 8. the server's (its own key only)
create or replace function public._partner_server_only()
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
begin
  if not (v_role = 'service_role' or (v_role = '' and (select auth.uid()) is null)) then
    raise exception 'Only the server can do this.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public._partner_server_only() from public, anon, authenticated;

-- What the PDF and the two emails are made from: the record, the partner's email and the owner's.
create or replace function public.partner_agreement_pdf_source(p_signature uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.partner_agreement_signatures;
  v_owner_email text;
  v_owner_first text;
  v_first text;
begin
  perform public._partner_server_only();
  select * into s from public.partner_agreement_signatures x where x.id = p_signature;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  select coalesce(nullif(c.email, ''), u.email), c.display_first_name into v_owner_email, v_owner_first
    from public.coaches c join auth.users u on u.id = c.user_id
   where c.role = 'owner' and c.active order by c.created_at limit 1;
  select c.display_first_name into v_first from public.coaches c where c.id = s.coach_id;
  return jsonb_build_object('ok', true, 'partner_email', s.partner_email, 'partner_first', coalesce(v_first, split_part(s.signed_name, ' ', 1)),
                            'owner_email', v_owner_email, 'owner_first', v_owner_first, 'emailed', s.emailed_at is not null)
         || public._partner_signature_json(s, false);
end;
$$;
revoke all on function public.partner_agreement_pdf_source(uuid) from public, anon, authenticated;
grant execute on function public.partner_agreement_pdf_source(uuid) to service_role;

-- The first PDF made is kept, exactly as made; a second is never stored.
create or replace function public.partner_agreement_pdf_keep(p_signature uuid, p_pdf text, p_file_name text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_kept boolean;
begin
  perform public._partner_server_only();
  update public.partner_agreement_signatures
     set pdf = decode(p_pdf, 'base64'), pdf_file_name = p_file_name, pdf_made_at = now()
   where id = p_signature and pdf is null
  returning true into v_kept;
  return jsonb_build_object('ok', true, 'kept', coalesce(v_kept, false));
end;
$$;
revoke all on function public.partner_agreement_pdf_keep(uuid, text, text) from public, anon, authenticated;
grant execute on function public.partner_agreement_pdf_keep(uuid, text, text) to service_role;

-- The emails go once: the first to ask claims them (true); a send that didn't go gives the claim back (p_sent false).
create or replace function public.partner_agreement_emailed(p_signature uuid, p_sent boolean default true)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_claimed boolean;
begin
  perform public._partner_server_only();
  if not coalesce(p_sent, true) then
    update public.partner_agreement_signatures set emailed_at = null where id = p_signature;
    return false;
  end if;
  update public.partner_agreement_signatures set emailed_at = now() where id = p_signature and emailed_at is null
  returning true into v_claimed;
  return coalesce(v_claimed, false);
end;
$$;
revoke all on function public.partner_agreement_emailed(uuid, boolean) from public, anon, authenticated;
grant execute on function public.partner_agreement_emailed(uuid, boolean) to service_role;

-- ---------------------------------------------------------------- 9. a new version (the SQL editor only)
-- Tim publishes version 2 (its text added to src/content/partnerAgreement.js first, word for word):
--   select public.partner_agreement_publish(2, $agreement$…$agreement$);
-- Every partner signs it at their next sign-in before sending new links; links already sent keep working.
create or replace function public.partner_agreement_publish(p_version integer, p_body text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_cur integer := public._partner_agreement_current();
begin
  if p_version is distinct from coalesce(v_cur, 0) + 1 then
    raise exception 'The next version is %.', coalesce(v_cur, 0) + 1 using errcode = '22023';
  end if;
  insert into public.partner_agreement_versions (version, body) values (p_version, p_body);
  return jsonb_build_object('ok', true, 'version', p_version);
end;
$$;
revoke all on function public.partner_agreement_publish(integer, text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 10. 6 years after the agreement ends
create or replace function public.partner_agreements_cleanup()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  perform set_config('clarity.partner_agreement_cleanup', 'on', true);
  delete from public.partner_agreement_signatures where agreement_ended_at < now() - interval '6 years';
  get diagnostics v_n = row_count;
  perform set_config('clarity.partner_agreement_cleanup', '', true);
  return v_n;
end;
$$;
revoke all on function public.partner_agreements_cleanup() from public, anon, authenticated, service_role;

do $$
declare
  v_id bigint;
begin
  if to_regnamespace('cron') is null or to_regprocedure('cron.schedule(text,text,text)') is null then
    raise notice '092: pg_cron isn''t on this database, so the partner agreements'' clean-up isn''t scheduled here.';
    return;
  end if;
  for v_id in execute 'select jobid from cron.job where jobname = $1' using 'clarity-partner-agreements' loop
    execute 'select cron.unschedule($1::bigint)' using v_id;
  end loop;
  execute 'select cron.schedule($1, $2, $3)' using 'clarity-partner-agreements', '50 3 * * *', 'select public.partner_agreements_cleanup()';
end
$$;

select public.record_migration(92, '092_partner_agreement');

-- Local stand-in seed, part 5: the seven standing test accounts the browser
-- suites sign in as (tests/target.mjs), so the suites run on the local
-- stand-in by default (Tim, 25 Nov 2026) instead of the hosted test project.
-- Invented people, example.com addresses; the password is the stand-in's one
-- password (tests/scale/local-keys.mjs). Safe on any base snapshot on its own
-- (node tests/scale/seed.mjs --from base.tar --to base-suites.tar --only 5)
-- or after parts 1 to 4. Local only: never run on a hosted database.
set session_replication_role = replica;

insert into auth.users (id, email, aud, role, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  (md5('standing-coach-owner')::uuid, 'local-coach-owner@example.com', 'authenticated', 'authenticated', now() - interval '60 days', now() - interval '60 days', now(), '{"provider":"email"}', '{}'),
  (md5('standing-coach-two')::uuid,   'local-coach-two@example.com',   'authenticated', 'authenticated', now() - interval '60 days', now() - interval '60 days', now(), '{"provider":"email"}', '{}'),
  (md5('standing-client')::uuid,      'local-client@example.com',      'authenticated', 'authenticated', now() - interval '60 days', now() - interval '60 days', now(), '{"provider":"email"}', '{}'),
  (md5('standing-org-client')::uuid,  'local-org-client@example.com',  'authenticated', 'authenticated', now() - interval '60 days', now() - interval '60 days', now(), '{"provider":"email"}', '{}'),
  -- A Health Check partner (075; fix list 5), so a partner's own view can be walked: invented, as the others.
  (md5('standing-partner')::uuid,     'local-partner@example.com',     'authenticated', 'authenticated', now() - interval '60 days', now() - interval '60 days', now(), '{"provider":"email"}', '{}'),
  -- A new associate coach with no authenticator yet (Tim, 3 Dec, Part 4), so the sign-in suite's set-up walk runs.
  (md5('standing-coach-new')::uuid,   'local-coach-new@example.com',   'authenticated', 'authenticated', now() - interval '2 days', now() - interval '2 days', now(), '{"provider":"email"}', '{}'),
  -- A second Health Check partner who hasn't signed the partner agreement yet (092; Tim, 3 Dec), for its signing suite.
  (md5('standing-partner-new')::uuid, 'local-partner-new@example.com', 'authenticated', 'authenticated', now() - interval '1 day', now() - interval '1 day', now(), '{"provider":"email"}', '{}')
on conflict (id) do nothing;

insert into public.profiles (id, first_name, last_name, email, terms_accepted, created_at, updated_at)
values
  (md5('standing-coach-owner')::uuid, 'Alex',   'Morgan',  'local-coach-owner@example.com', true, now() - interval '60 days', now()),
  (md5('standing-coach-two')::uuid,   'Maya',   'Collins', 'local-coach-two@example.com',   true, now() - interval '60 days', now()),
  (md5('standing-client')::uuid,      'Sam',    'Carter',  'local-client@example.com',      true, now() - interval '60 days', now()),
  (md5('standing-org-client')::uuid,  'Jordan', 'Lee',     'local-org-client@example.com',  true, now() - interval '60 days', now()),
  (md5('standing-partner')::uuid,     'Rowan',  'Pell',    'local-partner@example.com',     true, now() - interval '60 days', now()),
  (md5('standing-coach-new')::uuid,   'Ellis',  'Varley',  'local-coach-new@example.com',   true, now() - interval '2 days', now()),
  (md5('standing-partner-new')::uuid, 'Sasha',  'Quill',   'local-partner-new@example.com', true, now() - interval '1 day', now())
on conflict (id) do nothing;

insert into public.person_settings (user_id, time_zone, country, units, terms_version, terms_accepted_at)
select id, 'Europe/London', 'GB', 'metric', '2026-10', now() - interval '60 days'
  from (values (md5('standing-coach-owner')::uuid), (md5('standing-coach-two')::uuid), (md5('standing-client')::uuid), (md5('standing-org-client')::uuid), (md5('standing-partner')::uuid), (md5('standing-coach-new')::uuid), (md5('standing-partner-new')::uuid)) v(id)
on conflict do nothing;

-- Alex is the owner unless the scale seed's owner is already there (one owner only); Maya is an associate.
insert into public.coaches (id, user_id, role, display_first_name, full_name, active, created_at)
values
  (md5('standing-coachrow-owner')::uuid, md5('standing-coach-owner')::uuid,
   case when exists (select 1 from public.coaches where role = 'owner') then 'coach' else 'owner' end, 'Alex', 'Alex Morgan', true, now() - interval '60 days'),
  (md5('standing-coachrow-two')::uuid, md5('standing-coach-two')::uuid, 'coach', 'Maya', 'Maya Collins', true, now() - interval '60 days'),
  -- Ellis has no row in coach_authenticators (below): the coach sign-in leads to set-up.
  (md5('standing-coachrow-new')::uuid, md5('standing-coach-new')::uuid, 'coach', 'Ellis', 'Ellis Varley', true, now() - interval '2 days')
on conflict (id) do nothing;

-- Rowan is a Health Check partner (075): a coach row with the role 'partner', where 075 is there.
do $partner$
begin
  if exists (select 1 from pg_constraint where conname = 'coaches_role_ok' and pg_get_constraintdef(oid) like '%partner%') then
    insert into public.coaches (id, user_id, role, display_first_name, full_name, active, created_at)
    values (md5('standing-coachrow-partner')::uuid, md5('standing-partner')::uuid, 'partner', 'Rowan', 'Rowan Pell', true, now() - interval '60 days'),
           (md5('standing-coachrow-partner-new')::uuid, md5('standing-partner-new')::uuid, 'partner', 'Sasha', 'Sasha Quill', true, now() - interval '1 day')
    on conflict (id) do nothing;
  end if;
end
$partner$;

-- Alex, Maya and Rowan have an authenticator (Ellis, the new coach, has none) with its code given (053, 054), so the stand-in signs them in at aal2.
insert into public.coach_authenticators (user_id, turned_on_at, factor_id, codes_made_at, codes_saved_at)
values
  (md5('standing-coach-owner')::uuid, now() - interval '30 days', md5('standing-factor-owner')::uuid, now() - interval '30 days', now() - interval '30 days'),
  (md5('standing-coach-two')::uuid,   now() - interval '30 days', md5('standing-factor-two')::uuid,   now() - interval '30 days', now() - interval '30 days'),
  (md5('standing-partner')::uuid,     now() - interval '30 days', md5('standing-factor-partner')::uuid, now() - interval '30 days', now() - interval '30 days'),
  (md5('standing-partner-new')::uuid, now() - interval '1 day', md5('standing-factor-partner-new')::uuid, now() - interval '1 day', now() - interval '1 day')
on conflict do nothing;

-- And their saved recovery codes (053), so the sign-in goes straight to the portal.
insert into public.coach_recovery_codes (user_id, set_id, position, code_hash, made_at)
select u, md5('standing-codeset' || u::text)::uuid, p, '$2a$10$' || rpad(md5('standing-code' || u::text || p) || md5('standing-more' || u::text || p), 53, 'x'), now() - interval '30 days'
  from (values (md5('standing-coach-owner')::uuid), (md5('standing-coach-two')::uuid), (md5('standing-partner')::uuid), (md5('standing-partner-new')::uuid)) v(u), generate_series(1, 10) p
on conflict do nothing;

insert into public.coach_settings (coach_id, time_zone, working_hours)
values (md5('standing-coachrow-owner')::uuid, 'Europe/London', '{}'), (md5('standing-coachrow-two')::uuid, 'Europe/London', '{}'), (md5('standing-coachrow-new')::uuid, 'Europe/London', '{}')
on conflict do nothing;

-- Sam is Alex's client.
insert into public.coach_clients (client_id, coach_id, started_at)
values (md5('standing-client')::uuid, md5('standing-coachrow-owner')::uuid, now() - interval '50 days')
on conflict do nothing;

-- The partner agreement (092), where it is there: both partners' details (invented: an example company, an example
-- address, no company number), and Rowan's signature of the current version, so the partner suites start signed in to
-- a working partner area. Sasha hasn't signed: the signing suite signs for her (tests/partner/partner-signing.mjs).
do $agreement$
begin
  if to_regclass('public.partner_agreement_signatures') is null then
    return;
  end if;
  insert into public.partner_details (coach_id, party_name, company_number, registered_address, signer_name, signer_role)
  values (md5('standing-coachrow-partner')::uuid, 'Pell Example Consulting Ltd', null, '1 Example Street, Exampletown, EX1 1AA', 'Rowan Pell', 'Director'),
         (md5('standing-coachrow-partner-new')::uuid, 'Quill Example Partners Ltd', null, '2 Example Road, Exampletown, EX2 2BB', 'Sasha Quill', 'Director')
  on conflict (coach_id) do nothing;
  insert into public.partner_agreement_signatures (coach_id, user_id, version, party_name, company_number, registered_address, signer_name,
    signer_role, partner_email, signed_name, signed_text, text_sha256, signed_at, ip_address, user_agent, published_at, signed_for)
  select d.coach_id, md5('standing-partner')::uuid, v.version, d.party_name, d.company_number, d.registered_address, d.signer_name,
         d.signer_role, 'local-partner@example.com', 'Rowan Pell', public._partner_agreement_fill(v.body, d),
         public._partner_sha256(public._partner_agreement_fill(v.body, d)), now() - interval '20 days', '127.0.0.1', 'The local stand-in',
         v.published_at, v.signed_for
    from public.partner_details d
    cross join (select * from public.partner_agreement_versions order by version desc limit 1) v
   where d.coach_id = md5('standing-coachrow-partner')::uuid
  on conflict (coach_id, version) do nothing;
end
$agreement$;

set session_replication_role = origin;
do $$ begin raise notice 'SEED standing accounts: 7 people, 3 coaches (one with no authenticator yet) and two Health Check partners (one yet to sign their agreement)'; end $$;

-- =============================================================================
-- 086: the two signing choices (legal final, 4 Dec 2026; the legal audit's M4 and M5, Tim's decisions of 2 Dec).
--
-- When a client signs a coaching agreement, in the portal or by link, they now make two choices of their own, each a
-- tick that starts unticked and sits apart from the agreement's terms:
--   * health_consent: "I agree that [coach] can note health and wellbeing details I share" (explicit consent, UK GDPR
--     Article 9(2)(a), for coaching notes and session summaries). Signing never needs it.
--   * no_recording: "Please don't record my sessions" (recording stays opt-out, as decided).
-- Both are kept with the other signing choices on the version signed (agreement_versions, beside 065's start_now and
-- settle_choice), recorded at every signing (a later version signed records its own), and never changed afterwards.
-- The coach reads them with the version (no new rule): their client page shows "No consent to note health details"
-- and "Don't record", and each of the client's sessions "Don't record".
--
--   1. agreement_versions.health_consent, agreement_versions.no_recording (null for anything signed before 086).
--   2. agreement_versions_choices_guard: nobody but the signing itself sets them. A coach's or client's own write keeps
--      what is there (a stale device copy can never clear or set them), and once signed they never change.
--   3. sign_agreement_v2 (065) and link_sign (073), made again word for word with the two choices as two new last
--      arguments (default: not ticked), stored and handed back. The old argument lists are dropped first, so a caller
--      that sends neither still signs (both not ticked).
--   4. _agreement_client_view (072), made again word for word with the two choices: the signed PDF's signing record
--      shows them, as it shows the start-now tick.
--
-- Additive and safe to run twice. Needs 065, 072 and 073.
-- Tests: supabase/086_signing_choices_test.sql and supabase/086_signing_choices_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.sign_agreement_v2(uuid,text,uuid,text,boolean,text)') is null
     and to_regprocedure('public.sign_agreement_v2(uuid,text,uuid,text,boolean,text,boolean,boolean)') is null then
    raise exception '086 needs 065 first.';
  end if;
  if to_regprocedure('public.link_sign(text,text,text,text,text,boolean,text)') is null
     and to_regprocedure('public.link_sign(text,text,text,text,text,boolean,text,boolean,boolean)') is null then
    raise exception '086 needs 073 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the two choices
alter table public.agreement_versions add column if not exists health_consent boolean;
alter table public.agreement_versions add column if not exists no_recording boolean;
comment on column public.agreement_versions.health_consent is
  'The client''s own tick when signing (086): true when they agreed that their coach can note health and wellbeing details they share. Not ticked to start with, apart from the terms, never needed to sign. Null before 086.';
comment on column public.agreement_versions.no_recording is
  'The client''s own tick when signing (086): true for "Please don''t record my sessions". Not ticked to start with. Null before 086.';

-- ---------------------------------------------------------------- 2. only the signing sets them
create or replace function public.agreement_versions_choices_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    -- A person's own write (the coach's builder, a device's copy) never sets or clears them: what is there stays.
    if tg_op = 'INSERT' then
      new.health_consent := null;
      new.no_recording := null;
    else
      new.health_consent := old.health_consent;
      new.no_recording := old.no_recording;
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and old.client_signed_at is not null
     and (new.health_consent is distinct from old.health_consent or new.no_recording is distinct from old.no_recording) then
    raise exception 'A signing record never changes.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.agreement_versions_choices_guard() from public, anon, authenticated, service_role;
drop trigger if exists agreement_versions_choices_guard on public.agreement_versions;
create trigger agreement_versions_choices_guard before insert or update on public.agreement_versions
  for each row execute function public.agreement_versions_choices_guard();

-- ---------------------------------------------------------------- 3. signing records them
drop function if exists public.sign_agreement_v2(uuid, text, uuid, text, boolean, text);
drop function if exists public.link_sign(text, text, text, text, text, boolean, text);

-- 065's sign_agreement_v2, word for word, with the two choices.
create or replace function public.sign_agreement_v2(p_version uuid, p_name text, p_signature uuid, p_fingerprint text,
                                                    p_start_now boolean default false, p_choice text default null,
                                                    p_health_consent boolean default null, p_no_recording boolean default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_confirmed timestamptz;
  v record;
  v_sig record;
  v_now timestamptz := now();
  v_print text;
  v_name text;
  v_self boolean;
  v_offered boolean;
  v_choice text;
  v_zone text;
  v_first record;
  v_amends boolean := false;
begin
  if v_user is null then raise exception 'Sign in to carry on.' using errcode = '42501'; end if;
  select u.email, u.email_confirmed_at into v_email, v_confirmed from auth.users u where u.id = v_user;
  if v_confirmed is null then raise exception 'Confirm your email address to sign.' using errcode = '42501'; end if;
  select ver.*, a.current_version, a.profile_id as a_profile, a.kind as a_kind, a.agreement_kind as a_agreement_kind, a.status as a_status,
         p.user_id as client_user, a.coach_id as a_coach, p.coach_id as p_coach, p.time_zone as p_zone
    into v
    from public.agreement_versions ver
    join public.agreements a on a.id = ver.agreement_id
    join public.client_profiles p on p.id = a.profile_id
    where ver.id = p_version
    for update of ver;
  if not found or v.client_user is distinct from v_user or v.a_kind <> 'coaching' or v.a_coach is distinct from v.p_coach then
    raise exception 'That agreement isn’t yours to sign.' using errcode = '42501';
  end if;
  if v.status = 'signed' then
    raise exception 'This agreement is already signed.' using errcode = 'CC409';
  end if;
  if v.status <> 'sent' or v.coach_signed_at is null or v.version <> v.current_version or v.a_status in ('cancelled', 'expired') then
    raise exception 'This version can’t be signed. Open the newest one.' using errcode = 'CC409';
  end if;
  v_zone := coalesce(nullif(v.p_zone, ''), 'Europe/London');
  if v.expires_on is not null and v.expires_on < (v_now at time zone v_zone)::date then
    raise exception 'This agreement has run out. Ask your coach to open it again.' using errcode = 'CC409';
  end if;
  if exists (select 1 from public.agreement_change_requests r where r.version_id = p_version and r.answered_at is null) then
    raise exception 'You asked for a change to this agreement. Your coach will send you a new version to sign.' using errcode = 'CC409';
  end if;
  v_print := public.agreement_fingerprint(p_version);
  if p_fingerprint is distinct from v_print then
    raise exception 'This agreement changed since you opened it. Open it again to read the newest version.' using errcode = 'CC409';
  end if;
  v_name := btrim(regexp_replace(coalesce(p_name, ''), '[' || U&'\200B-\200F\202A-\202E\2060-\2069\FEFF\00AD' || ']', '', 'g'));
  if char_length(v_name) < 3 or char_length(v_name) > 160 or v_name !~ '[[:alpha:]]' or v_name ~ '[<>{}]' then
    raise exception 'Type your full name to sign.' using errcode = '22023';
  end if;
  select * into v_sig from public.signatures s where s.id = p_signature and s.user_id = v_user;
  if not found then raise exception 'Use your signature to sign.' using errcode = '22023'; end if;

  v_self := v.funded_by is null;
  -- A choice between up front (5% off) and the plan is offered to a self-funded client when the coach left the offer
  -- on: a retainer, or set sessions settled any way but in full.
  v_offered := v_self and coalesce((v.terms ->> 'offerUpfront')::boolean, true)
    and (coalesce(v.terms ->> 'kind', v.a_agreement_kind) = 'retainer'
         or (coalesce(v.terms ->> 'kind', v.a_agreement_kind) = 'sessions' and coalesce(v.terms ->> 'settle', 'equal') <> 'full'));
  -- The choice made here, else the one accepted on the quote (terms.choice), else up front (the break-it tester, run 3,
  -- finding 7: a quote accepted with the plan is signed with the plan unless the client chooses otherwise).
  v_choice := case when v_offered then coalesce(case when p_choice in ('upfront', 'plan') then p_choice end,
                                                case when v.terms ->> 'choice' in ('upfront', 'plan') then v.terms ->> 'choice' end, 'upfront') end;
  -- A later version of an agreement signed before (a price review, an extension, a change) is an amendment (agreements
  -- rule 12): the 14 days and the start-now tick stay the first signing's, so nothing is asked or recorded again, and
  -- the way of settling stays the one chosen first.
  select f.start_now, f.settle_choice into v_first
    from public.agreement_versions f
    where f.agreement_id = v.agreement_id and f.id <> p_version and f.client_signed_at is not null
    order by f.client_signed_at asc limit 1;
  if found then
    v_amends := true;
    v_choice := case when v_offered then v_first.settle_choice end;
  end if;

  update public.agreement_versions set status = 'signed', client_signed_at = v_now, client_signature_id = v_sig.id,
    signed_name = v_name, signed_email = v_email, signed_user_id = v_user, fingerprint = v_print,
    start_now = case when v_self and not v_amends then coalesce(p_start_now, false) end,
    start_now_at = case when v_self and not v_amends and coalesce(p_start_now, false) then v_now end,
    settle_choice = v_choice,
    health_consent = coalesce(p_health_consent, false), no_recording = coalesce(p_no_recording, false)
  where id = p_version;
  update public.agreement_versions set status = 'superseded' where agreement_id = v.agreement_id and id <> p_version and status in ('sent', 'signed');
  update public.agreements set status = 'signed', updated_at = v_now where id = v.agreement_id;
  insert into public.coach_notifications (coach_id, kind, title, detail, item_kind, item_id)
  select v.coach_id, 'agreement', p.name || ' signed their agreement', left(coalesce(v.terms->>'coaching', ''), 240), 'client', p.id
  from public.client_profiles p where p.id = v.a_profile;
  return jsonb_build_object('signed_at', v_now, 'fingerprint', v_print, 'version', v.version,
                            'start_now', case when v_self and not v_amends then coalesce(p_start_now, false) end,
                            'settle_choice', v_choice, 'self_funded', v_self, 'amends', v_amends,
                            'health_consent', coalesce(p_health_consent, false), 'no_recording', coalesce(p_no_recording, false));
end;
$$;
revoke all on function public.sign_agreement_v2(uuid, text, uuid, text, boolean, text, boolean, boolean) from public, anon;
grant execute on function public.sign_agreement_v2(uuid, text, uuid, text, boolean, text, boolean, boolean) to authenticated;

-- 073's link_sign, word for word, with the two choices.
create or replace function public.link_sign(p_token text, p_name text, p_image text, p_typed text, p_fingerprint text,
                                            p_start_now boolean default false, p_choice text default null,
                                            p_health_consent boolean default null, p_no_recording boolean default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  v record;
  v_now timestamptz := now();
  v_print text;
  v_name text;
  v_self boolean;
  v_offered boolean;
  v_choice text;
  v_zone text;
  v_first record;
  v_amends boolean := false;
  -- The typed signature without invisible or direction marks (as the name), and it must hold a letter (the break-it
  -- tester, 1 Dec: three zero-width spaces signed).
  v_typed text := nullif(btrim(regexp_replace(coalesce(p_typed, ''), '[' || U&'\200B-\200F\202A-\202E\2060-\2069\FEFF\00AD\00A0' || ']', '', 'g')), '');
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) = 'ended' or l.kind <> 'agreement' then
    raise exception 'That link isn’t working. Ask your coach for a new one.' using errcode = 'P0002';
  end if;
  if public._link_state(l) = 'run_out' then
    raise exception 'This link has run out. Send yourself a new one to sign.' using errcode = 'CC409';
  end if;
  select ver.*, a.current_version, a.profile_id as a_profile, a.kind as a_kind, a.agreement_kind as a_agreement_kind, a.status as a_status,
         a.coach_id as a_coach, p.coach_id as p_coach
    into v
    from public.agreement_versions ver
    join public.agreements a on a.id = ver.agreement_id
    join public.client_profiles p on p.id = a.profile_id
   where ver.id = l.target_id and a.profile_id = l.profile_id
   for update of ver;
  if not found or v.a_kind <> 'coaching' or v.a_coach is distinct from v.p_coach then
    raise exception 'That agreement isn’t yours to sign.' using errcode = '42501';
  end if;
  if v.status = 'signed' then
    raise exception 'This agreement is already signed.' using errcode = 'CC409';
  end if;
  if v.status <> 'sent' or v.coach_signed_at is null or v.version <> v.current_version or v.a_status in ('cancelled', 'expired') then
    raise exception 'This version can’t be signed. Ask your coach for the newest one.' using errcode = 'CC409';
  end if;
  v_zone := l.profile_zone;
  if v.expires_on is not null and v.expires_on < (v_now at time zone v_zone)::date then
    raise exception 'This agreement has run out. Ask your coach to open it again.' using errcode = 'CC409';
  end if;
  if exists (select 1 from public.agreement_change_requests r where r.version_id = v.id and r.answered_at is null) then
    raise exception 'You asked for a change to this agreement. Your coach will send you a new version to sign.' using errcode = 'CC409';
  end if;
  v_print := public._link_print(v.id);
  if p_fingerprint is distinct from v_print then
    raise exception 'This agreement changed since you opened it. Open it again to read the newest version.' using errcode = 'CC409';
  end if;
  v_name := btrim(regexp_replace(coalesce(p_name, ''), '[' || U&'\200B-\200F\202A-\202E\2060-\2069\FEFF\00AD' || ']', '', 'g'));
  if char_length(v_name) < 3 or char_length(v_name) > 160 or v_name !~ '[[:alpha:]]' or v_name ~ '[<>{}]' then
    raise exception 'Type your full name to sign.' using errcode = '22023';
  end if;
  if (p_image is null or p_image = '') = (v_typed is null) then
    raise exception 'Draw your signature, or type it instead.' using errcode = '22023';
  end if;
  if p_image is not null and p_image <> '' and (p_image !~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' or char_length(p_image) not between 200 and 300000) then
    raise exception 'Draw your signature, or type it instead.' using errcode = '22023';
  end if;
  if v_typed is not null and (char_length(v_typed) not between 3 and 160 or v_typed ~ '[<>{}]' or v_typed !~ '[[:alpha:]]') then
    raise exception 'Draw your signature, or type it instead.' using errcode = '22023';
  end if;

  v_self := v.funded_by is null;
  v_offered := v_self and coalesce((v.terms ->> 'offerUpfront')::boolean, true)
    and (coalesce(v.terms ->> 'kind', v.a_agreement_kind) = 'retainer'
         or (coalesce(v.terms ->> 'kind', v.a_agreement_kind) = 'sessions' and coalesce(v.terms ->> 'settle', 'equal') <> 'full'));
  v_choice := case when v_offered then coalesce(case when p_choice in ('upfront', 'plan') then p_choice end,
                                                case when v.terms ->> 'choice' in ('upfront', 'plan') then v.terms ->> 'choice' end, 'upfront') end;
  select f.start_now, f.settle_choice into v_first
    from public.agreement_versions f
   where f.agreement_id = v.agreement_id and f.id <> v.id and f.client_signed_at is not null
   order by f.client_signed_at asc limit 1;
  if found then
    v_amends := true;
    v_choice := case when v_offered then v_first.settle_choice end;
  end if;

  insert into public.link_signatures (coach_id, version_id, link_id, image, typed_name)
  values (v.coach_id, v.id, l.id, case when v_typed is null then p_image end, v_typed);
  update public.agreement_versions set status = 'signed', client_signed_at = v_now, client_signature_id = null,
    signed_name = v_name, signed_email = l.email, signed_user_id = null, fingerprint = v_print,
    start_now = case when v_self and not v_amends then coalesce(p_start_now, false) end,
    start_now_at = case when v_self and not v_amends and coalesce(p_start_now, false) then v_now end,
    settle_choice = v_choice,
    health_consent = coalesce(p_health_consent, false), no_recording = coalesce(p_no_recording, false)
  where id = v.id;
  update public.agreement_versions set status = 'superseded' where agreement_id = v.agreement_id and id <> v.id and status in ('sent', 'signed');
  update public.agreements set status = 'signed', updated_at = v_now where id = v.agreement_id;
  update public.one_click_links set done_at = v_now, done = 'signed' where id = l.id;
  insert into public.coach_notifications (coach_id, kind, title, detail, item_kind, item_id)
  values (v.coach_id, 'agreement', left(l.profile_name || ' signed their agreement', 160), left(coalesce(v.terms->>'coaching', ''), 240), 'client', l.profile_id);
  return jsonb_build_object('signed_at', v_now, 'fingerprint', v_print, 'version', v.version, 'version_id', v.id,
                            'start_now', case when v_self and not v_amends then coalesce(p_start_now, false) end,
                            'settle_choice', v_choice, 'self_funded', v_self, 'amends', v_amends,
                            'health_consent', coalesce(p_health_consent, false), 'no_recording', coalesce(p_no_recording, false));
end;
$$;
revoke all on function public.link_sign(text, text, text, text, text, boolean, text, boolean, boolean) from public;
grant execute on function public.link_sign(text, text, text, text, text, boolean, text, boolean, boolean) to anon, authenticated, service_role;

-- ---------------------------------------------------------------- 4. the client's own view (072's), with the two choices
-- 072's _agreement_client_view, word for word, with the two choices, so the signed PDF and the client's own read show them.
create or replace function public._agreement_client_view(p_version uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
      'id', v.id, 'agreement_id', a.id, 'reference', a.reference, 'version', v.version, 'status', v.status,
      'current', v.version = a.current_version, 'sent_at', v.sent_at, 'client_signed_at', v.client_signed_at,
      'coach_signed_at', v.coach_signed_at, 'funded_by', v.funded_by,
      'currency', case when v.funded_by is null then v.currency end,
      'fx_rate', case when v.funded_by is null then v.fx_rate end, 'fx_at', case when v.funded_by is null then v.fx_at end,
      'total_minor', case when v.funded_by is null then v.total_minor end,
      'terms', case when v.funded_by is null then v.terms
               else (select coalesce(jsonb_object_agg(k, val), '{}'::jsonb) from jsonb_each(v.terms) as e(k, val)
                     where k = any (array['coaching', 'sessions', 'minutes', 'place', 'rhythm', 'startsOn', 'endsOn', 'ongoing', 'goals',
                                          'contactWays', 'clientName', 'clientEmail', 'coachName', 'coachFirst', 'coachEmail', 'fundedBy',
                                          'expensesAllowed', 'sponsor',
                                          -- 065: the non-money parts of the new terms
                                          'kind', 'blocks', 'place', 'level', 'noticeHours', 'pausing', 'work'])) end,
      'clauses', case when v.funded_by is null then v.clauses
                 else (select coalesce(jsonb_agg(c), '[]'::jsonb) from jsonb_array_elements(v.clauses) c where coalesce(c->>'money', 'false') <> 'true') end,
      'changes', v.changes, 'signed_name', v.signed_name, 'signed_email', v.signed_email, 'fingerprint', v.fingerprint,
      'client_signature_id', v.client_signature_id,
      -- 065
      'agreement_kind', a.agreement_kind, 'send_as', v.send_as, 'personal_note', v.personal_note, 'expires_on', v.expires_on,
      -- Whether the agreement still runs (cancelled within 14 days, run out, ended): Settle and Welcome say so calmly.
      'agreement_status', a.status,
      -- 072: where the running agreement stands now (agreements rule 25), in the agreements row's own names: the end
      -- Extend or Pause moved it to (the server's), the pause, and an early end with who asked for it. Dates only,
      -- never money, so an organisation-funded client reads them too.
      'ends_on', a.ends_on, 'paused_from', a.paused_from, 'paused_to', a.paused_to,
      'ending_on', a.ending_on, 'ending_by', a.ending_by,
      'start_now', v.start_now, 'start_now_at', v.start_now_at, 'settle_choice', case when v.funded_by is null then v.settle_choice end,
      -- 086: the client's own two signing choices, so their signed copy states them.
      'health_consent', v.health_consent, 'no_recording', v.no_recording,
      -- An amendment: an earlier version of this agreement was signed, so nothing is settled at signing and the
      -- start-now tick isn't asked again (agreements rule 12).
      'amends', exists (select 1 from public.agreement_versions e where e.agreement_id = v.agreement_id and e.version < v.version and e.client_signed_at is not null),
      'change_pending', (select jsonb_build_object('clause_key', r.clause_key,
                                 'title', coalesce((select nullif(concat_ws('. ', c->>'number', c->>'title'), '')
                                                     from jsonb_array_elements(v.clauses) c where c->>'key' = r.clause_key limit 1), ''),
                                 'asked_at', r.created_at)
                         from public.agreement_change_requests r
                         where r.version_id = v.id and r.answered_at is null and v.status = 'sent' and v.version = a.current_version
                         order by r.created_at desc limit 1))
  from public.agreement_versions v
  join public.agreements a on a.id = v.agreement_id
  where v.id = p_version;
$$;
revoke all on function public._agreement_client_view(uuid) from public, anon, authenticated, service_role;

select public.record_migration(86, '086_signing_choices');

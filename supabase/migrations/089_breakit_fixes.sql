-- =============================================================================
-- 089: the Part 5 break-it tester's fixes (Friday pack 2, 2 Dec 2026).
--
--   1. Deleting the account of a client who signed in the portal failed: the foreign key on
--      agreement_versions.signed_user_id set it to null, and 065's guard rightly refuses any change to a signing record
--      ("A signing record never changes."). The key goes; the id stays as part of the signing record (who signed),
--      whether or not the account still exists. (The signing record also keeps the name, email, time and fingerprint.)
--   2. my_portal_level(): a cancelled or expired coaching agreement no longer gives the portal level (as ended ones).
--   3. _link_make(): no new one-click links for someone who deleted their account (082).
--   4. data_export_keep(): one waiting ZIP per person (per client for a coach), a newer one replacing it.
--
-- Safe to run twice. Needs 073, 082, 083 and 085.
-- Tests: supabase/089_breakit_fixes_test.sql and supabase/089_breakit_fixes_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.my_portal_level()') is null or to_regprocedure('public.data_export_keep(bytea, text, uuid)') is null
     or to_regprocedure('public._account_deleting()') is null then
    raise exception '089 needs 082, 083 and 085 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the signing record keeps who signed
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.agreement_versions'::regclass and contype = 'f'
              and pg_get_constraintdef(oid) like '%(signed_user_id)%' loop
    execute format('alter table public.agreement_versions drop constraint %I', c);
  end loop;
end
$$;
comment on column public.agreement_versions.signed_user_id is
  'Who signed, as part of the signing record (061). Kept as it was signed, the account deleted or not (089).';

-- ---------------------------------------------------------------- 2. the portal level: 085's, with cancelled and expired as ended
create or replace function public.my_portal_level()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_level text := 'free';
  v_source text := 'free';
  v_coached boolean := false;
  v_seat boolean := false;
  v_terms jsonb;
  v_ended boolean := false;
  v_got text;
  s record;
  v_own jsonb := null;
  v_grace timestamptz;
begin
  if v_user is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;

  -- A coach of the practice (owner or coach; a Health Check partner sees only Health Checks): every tool.
  if exists (select 1 from public.coaches c where c.user_id = v_user and c.active and c.role in ('owner', 'coach')) then
    v_level := 'executive'; v_source := 'coach';
  end if;

  -- A coaching client: their agreement's level, Executive when it names none.
  if exists (select 1 from public.coach_clients cc join public.coaches c on c.id = cc.coach_id and c.active
              where cc.client_id = v_user and cc.ended_at is null) then
    -- An agreement that has ended (and none signed or sent since) means the coaching that included the portal has ended:
    -- nothing from coaching. A client with no agreement yet (or only drafts) is Executive while the coach link runs.
    v_ended := exists (select 1 from public.agreements a join public.client_profiles p on p.id = a.profile_id
                        where a.kind = 'coaching' and p.user_id = v_user and a.status in ('ended', 'ended_not_renewed', 'cancelled', 'expired'))
               and not exists (select 1 from public.agreements a join public.client_profiles p on p.id = a.profile_id
                        where a.kind = 'coaching' and p.user_id = v_user and a.status in ('signed', 'sent'));
    select v.terms into v_terms
      from public.agreements a
      join public.client_profiles p on p.id = a.profile_id
      join public.agreement_versions v on v.agreement_id = a.id and v.version = a.current_version
     where a.kind = 'coaching' and p.user_id = v_user and a.status in ('signed', 'sent')
     order by (a.status = 'signed') desc, v.created_at desc
     limit 1;
    if not v_ended and coalesce(v_terms->>'portal', 'true') <> 'false' then
      v_coached := true;
      v_got := case lower(coalesce(v_terms->>'level', '')) when 'individual' then 'individual' else 'executive' end;
      if public._level_rank(v_got) > public._level_rank(v_level) then v_level := v_got; v_source := 'coaching'; end if;
    end if;
  end if;

  -- An organisation seat: the seat's own level, else the organisation's, else Executive.
  v_got := null;
  select case lower(coalesce(m.seat_level, o.seat_level, 'executive')) when 'individual' then 'individual'
              when 'free' then 'free' else 'executive' end
    into v_got
    from public.organisation_members m
    join public.organisations o on o.id = m.organisation_id
   where m.user_id = v_user and m.ended_on is null and m.has_seat and m.confirmed_at is not null
   order by public._level_rank(lower(coalesce(m.seat_level, o.seat_level, 'executive'))) desc
   limit 1;
  if v_got is not null then
    v_seat := true;
    if public._level_rank(v_got) > public._level_rank(v_level) then v_level := v_got; v_source := 'organisation'; end if;
  end if;

  -- Their own plan: the newest that still gives a level, with 7 days after a failed payment.
  for s in
    select * from public.portal_subscriptions ps
     where ps.user_id = v_user and ps.source = 'self'
     order by ps.created_at desc
  loop
    v_grace := case when s.payment_failed_at is null then null else s.payment_failed_at + interval '7 days' end;
    if v_own is null then
      v_own := jsonb_build_object('level', s.level, 'status', s.status, 'interval', s.billing_interval,
        'periodEnd', s.current_period_end, 'paymentFailedAt', s.payment_failed_at, 'graceUntil', v_grace,
        'refundedAt', s.refunded_at, 'gives', false);
    end if;
    if s.level in ('individual', 'executive')
       and s.status in ('active', 'cancelling', 'past_due')
       and (v_grace is null or v_grace > now())
       and (s.status <> 'cancelling' or s.current_period_end is null or s.current_period_end > now() - interval '1 day') then
      v_own := jsonb_build_object('level', s.level, 'status', s.status, 'interval', s.billing_interval,
        'periodEnd', s.current_period_end, 'paymentFailedAt', s.payment_failed_at, 'graceUntil', v_grace,
        'refundedAt', s.refunded_at, 'gives', true);
      if public._level_rank(s.level) > public._level_rank(v_level) then v_level := s.level; v_source := 'self'; end if;
      exit;
    end if;
  end loop;

  return jsonb_build_object('level', v_level, 'source', v_source, 'coached', v_coached, 'seat', v_seat, 'own', v_own);
end;
$$;

-- ---------------------------------------------------------------- 3. links: 073's _link_make, with deleted accounts refused
create or replace function public._link_make(p_coach uuid, p_profile uuid, p_kind text, p_target uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  p record;
  l record;
begin
  select cp.* into p from public.client_profiles cp where cp.id = p_profile and cp.coach_id = p_coach;
  if not found then raise exception 'That client isn’t yours.' using errcode = '42501'; end if;
  -- 089: someone who deleted their account gets no new links (082 ended theirs at the deletion; the Part 5 break-it tester).
  if p.account_deleted_at is not null and p.user_id is null then
    raise exception '% deleted their portal account, so no new links are made for them.', split_part(p.name, ' ', 1) using errcode = 'CC409';
  end if;
  if p.merged_into is not null then raise exception '% was merged into another client, so make the link from that client.', split_part(p.name, ' ', 1) using errcode = 'CC409'; end if;
  if p_kind is null or p_kind not in ('agreement', 'session', 'book', 'summary', 'hours') then
    raise exception 'That isn’t something a link can open.' using errcode = '22023';
  end if;
  if p.email is null then
    raise exception 'Add %’s email address first, so the link has somewhere to go.', split_part(p.name, ' ', 1) using errcode = '22023';
  end if;
  -- A past client's links would open nothing (summaries end with the coaching; nothing is left to book).
  if p.status = 'past' and p_kind in ('summary', 'book', 'session') then
    raise exception '% is a past client, so that link would open nothing.', split_part(p.name, ' ', 1) using errcode = 'CC409';
  end if;
  if not public._link_target_ok(p_profile, p_kind, p_target) then
    raise exception 'That isn’t %’s to open.', split_part(p.name, ' ', 1) using errcode = '22023';
  end if;
  if p_kind = 'summary' and p.summary_links_off then
    raise exception 'Summary links are switched off for %.', split_part(p.name, ' ', 1) using errcode = 'CC409';
  end if;
  perform pg_advisory_xact_lock(hashtext('one_click_links:' || p_profile::text || ':' || p_kind || ':' || coalesce(p_target::text, '')));
  select x.* into l from public.one_click_links x
   where x.profile_id = p_profile and x.kind = p_kind and x.target_id is not distinct from p_target and x.email = p.email
     and x.ended_at is null and (x.expires_at is null or x.expires_at > now() + interval '30 days')
   order by x.created_at desc limit 1;
  if not found then
    insert into public.one_click_links (coach_id, profile_id, kind, target_id, email, expires_at)
    values (p_coach, p_profile, p_kind, p_target, p.email, case when p_kind = 'summary' then null else now() + interval '90 days' end)
    returning * into l;
  end if;
  return jsonb_build_object('id', l.id, 'token', l.token, 'expires_at', l.expires_at, 'kind', l.kind);
end;
$$;

-- ---------------------------------------------------------------- 4. Download my data: 083's data_export_keep, one waiting ZIP each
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
  -- 089: one ZIP waiting per person (or per client, for a coach's Export): a newer one replaces it, so no account can hold
  -- more than one file's worth of the shared room (the Part 5 break-it tester: three accounts filled 250 MB). The older
  -- row is emptied and closed, never deleted, so it still counts towards the 10 a day.
  update public.data_exports set zip = ''::bytea, taken_at = now()
   where owner = v_user and taken_at is null and profile_id is not distinct from p_profile;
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

select public.record_migration(89, '089_breakit_fixes');

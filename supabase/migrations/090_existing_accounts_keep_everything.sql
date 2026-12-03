-- =============================================================================
-- 090_existing_accounts_keep_everything.sql
-- Existing accounts keep everything (Tim, 3 Dec 2026, 10:45). Every account that exists before go-live keeps every tool
-- for good, Executive included, whether or not it is a coaching client; only accounts made after go-live choose a plan.
--
-- New:
--   portal_existing_accounts   one row per account kept on everything (user_id, when the account was made, the cut-off
--                              it was kept under, when it was kept). Row security on with no rules, and no grants but the
--                              server's: nobody can add themselves, and a person learns it only through my_portal_level.
--   keep_everything_for_accounts_before(cut_off)
--                              Tim runs it once on live on go-live day, straight after the migrations, with the go-live
--                              time: every auth.users row made before the cut-off is kept on everything. Returns how
--                              many it added (0 on a second run). Refuses a cut-off still to come or none at all.
--                              Only the database's own owner (the SQL editor) or the server can run it.
-- Changed:
--   my_portal_level()          089's, plus the source 'existing': Executive for a kept account unless something at least
--                              as high applies first (a coach; Executive from coaching or a seat), so plan.js answers
--                              'included', the plan page shows no prices and nothing is ever locked for them.
--
-- No email is sent about it. Safe to run twice. Needs 085 and 089.
-- Tests: supabase/090_existing_accounts_keep_everything_test.sql and
--        supabase/090_existing_accounts_keep_everything_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.my_portal_level()') is null or to_regprocedure('public._level_rank(text)') is null
     or not exists (select 1 from public.migration_log where number = 89) then
    raise exception '090 needs 085 and 089 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the accounts kept on everything
create table if not exists public.portal_existing_accounts (
  user_id             uuid primary key references auth.users (id) on delete cascade,
  account_created_at  timestamptz,
  cut_off             timestamptz not null,
  kept_at             timestamptz not null default now()
);
comment on table public.portal_existing_accounts is
  'Accounts that existed before go-live keep every tool for good (090; Tim, 3 Dec 2026). Written only by keep_everything_for_accounts_before; read through my_portal_level.';
alter table public.portal_existing_accounts enable row level security;
revoke all on public.portal_existing_accounts from public, anon, authenticated;
grant select, insert, update, delete on public.portal_existing_accounts to service_role;

-- ---------------------------------------------------------------- 2. the one statement for go-live day
create or replace function public.keep_everything_for_accounts_before(p_cut_off timestamptz)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '');
  v_added integer;
begin
  -- A browser's call never gets here (no grant); this stops one through any other route as well.
  if v_role in ('anon', 'authenticated') then
    raise exception 'Only the server or the SQL editor runs this.' using errcode = '42501';
  end if;
  if p_cut_off is null then
    raise exception 'Give the go-live time as the cut-off, for example ''2026-12-04 09:00+00''.' using errcode = '22023';
  end if;
  if p_cut_off > now() then
    raise exception 'The cut-off % is still to come, so run this once go-live has happened.', p_cut_off using errcode = '22023';
  end if;
  insert into public.portal_existing_accounts (user_id, account_created_at, cut_off)
  select u.id, u.created_at, p_cut_off
    from auth.users u
   where u.created_at < p_cut_off
  on conflict (user_id) do nothing;
  get diagnostics v_added = row_count;
  return v_added;
end;
$$;
revoke all on function public.keep_everything_for_accounts_before(timestamptz) from public, anon, authenticated;
grant execute on function public.keep_everything_for_accounts_before(timestamptz) to service_role;

-- ---------------------------------------------------------------- 3. the portal level: 089's, with 'existing'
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

  -- 090: an account that existed before go-live keeps every tool for good (Tim, 3 Dec), whether or not it is coached.
  -- Only something at least as high keeps its own source: a coach stays 'coach', and a coaching client on Executive (or
  -- an Executive seat) keeps 'coaching' (or 'organisation'), so their pages still name the coaching; once that coaching
  -- ends, or where it gives less than Executive, the account's own 'existing' gives Executive.
  if exists (select 1 from public.portal_existing_accounts e where e.user_id = v_user)
     and public._level_rank('executive') > public._level_rank(v_level) then
    v_level := 'executive'; v_source := 'existing';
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

revoke all on function public.my_portal_level() from public, anon;
grant execute on function public.my_portal_level() to authenticated;

select public.record_migration(90, '090_existing_accounts_keep_everything');

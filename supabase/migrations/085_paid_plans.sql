-- =============================================================================
-- 085_paid_plans.sql
-- Paid portal plans, switched on (paid-plans-and-legal.md, Part 1; Tim's prices of 2 Dec: Individual £19 a month or
-- £190 a year, Executive £49 a month or £490 a year). People pay through Stripe Checkout and manage their plan in
-- Stripe's own customer portal; the level follows the subscription through Stripe's signed messages (the webhook,
-- with the server's key). Nobody can give themselves a level: only the server writes a plan, and a coaching client's
-- or an organisation seat's level comes from what their coach or organisation already set.
--
-- Changed:
--   portal_subscriptions    + stripe_customer_id, stripe_price_id, billing_interval ('month' or 'year'),
--                           payment_failed_at (the first failed payment not yet made good: access stays 7 days),
--                           refunded_at and refunded_minor (the 14-day full refund, made once), last_invoice_number
--                           (Stripe's own CLARITY number for the newest plan invoice). Two more statuses from Stripe:
--                           'incomplete' (Checkout's payment not finished, such as 3-D Secure waiting) and 'unpaid'
--                           (Stripe gave up collecting), neither of which gives a level.
-- New:
--   portal_customers        one Stripe customer per person (so a second Checkout, the customer portal and every plan
--                           invoice are one customer). Row security on with no rules: only the server reads or writes.
--   my_portal_level()       the signed-in person's level and where it comes from, highest first:
--                             a coach of the practice (not a Health Check partner): Executive;
--                             a coaching client (an active coach link): their agreement's level (the signed one first,
--                               then one sent), Executive when it names none; nothing from coaching when the
--                               agreement leaves the portal out ("portal": false);
--                             an organisation seat (a confirmed, current membership with a seat): the seat's level,
--                               else the organisation's, else Executive;
--                             their own plan: active, cancelling (until its period ends) or past due, and with a
--                               failed payment only for 7 days after it failed;
--                             otherwise Free. Free never loses anything: nothing here deletes or hides data.
--                           Returns { level, source, coached, seat, own: { level, status, interval, periodEnd,
--                           paymentFailedAt, graceUntil, refundedAt } | null }.
--   organisation_seats_guard  only the owner (or the server) gives a seat, takes one away or sets its level: an
--                           organisation's admin can no longer seat themselves (a seat gives a level now).
-- A coaching agreement that has ended, with none signed or sent since, gives nothing from coaching.
-- Additive and safe to run twice. Needs 026 and 061.
-- =============================================================================

do $$
begin
  if to_regclass('public.portal_subscriptions') is null or to_regprocedure('public.my_coach()') is null then
    raise exception '085 needs 026 and 061 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the plan rows
alter table public.portal_subscriptions add column if not exists stripe_customer_id text;
alter table public.portal_subscriptions add column if not exists stripe_price_id text;
alter table public.portal_subscriptions add column if not exists billing_interval text;
alter table public.portal_subscriptions add column if not exists payment_failed_at timestamptz;
alter table public.portal_subscriptions add column if not exists refunded_at timestamptz;
alter table public.portal_subscriptions add column if not exists refunded_minor bigint;
alter table public.portal_subscriptions add column if not exists last_invoice_number text;

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'portal_subscriptions_085_ok') then
    alter table public.portal_subscriptions add constraint portal_subscriptions_085_ok check (
      (stripe_customer_id is null or stripe_customer_id ~ '^cus_[A-Za-z0-9]{1,200}$')
      and (stripe_price_id is null or stripe_price_id ~ '^price_[A-Za-z0-9]{1,200}$')
      and (billing_interval is null or billing_interval in ('month', 'year'))
      and (refunded_minor is null or refunded_minor between 0 and 10000000)
      and (last_invoice_number is null or char_length(last_invoice_number) <= 40));
  end if;
  -- 061's own status check (named by Postgres) gives way to one with Stripe's two more states.
  if exists (select 1 from pg_constraint where conname = 'portal_subscriptions_status_check') then
    alter table public.portal_subscriptions drop constraint portal_subscriptions_status_check;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'portal_subscriptions_status_ok') then
    alter table public.portal_subscriptions add constraint portal_subscriptions_status_ok
      check (status in ('active', 'cancelling', 'cancelled', 'past_due', 'incomplete', 'unpaid'));
  end if;
end
$c$;

comment on column public.portal_subscriptions.payment_failed_at is
  'The first failed payment not yet made good (085): the level holds for 7 days from it, then Free until a payment goes through.';

-- Still the person's own rows to read (061's "Own level"), and nobody's to write but the server's.
revoke insert, update, delete on public.portal_subscriptions from authenticated;

-- ---------------------------------------------------------------- 2. one Stripe customer per person
create table if not exists public.portal_customers (
  user_id             uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id  text not null unique check (stripe_customer_id ~ '^cus_[A-Za-z0-9]{1,200}$'),
  created_at          timestamptz not null default now()
);
comment on table public.portal_customers is
  'The Stripe customer that holds a person''s portal plan (085). Only the server reads or writes it.';
alter table public.portal_customers enable row level security;
revoke all on public.portal_customers from public, anon, authenticated;
grant select, insert, update, delete on public.portal_customers to service_role;

-- ---------------------------------------------------------------- 3. the level someone is on
create or replace function public._level_rank(p text) returns int
language sql immutable set search_path = '' as $$
  select case p when 'executive' then 2 when 'individual' then 1 else 0 end;
$$;
revoke all on function public._level_rank(text) from public, anon;
grant execute on function public._level_rank(text) to authenticated, service_role;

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
                        where a.kind = 'coaching' and p.user_id = v_user and a.status in ('ended', 'ended_not_renewed'))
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
revoke all on function public.my_portal_level() from public, anon;
grant execute on function public.my_portal_level() to authenticated;

-- The same answer for the server about one person (the plan route's checks, the webhook's emails): never a browser's.
create or replace function public.portal_level_of(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_was text := current_setting('request.jwt.claims', true);
  v_answer jsonb;
begin
  -- Inside a security definer function current_user is its owner, so the caller is read from their verified claims.
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '') <> 'service_role' then
    raise exception 'Only the server asks this.' using errcode = '42501';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'service_role')::text, true);
  v_answer := public.my_portal_level();
  perform set_config('request.jwt.claims', coalesce(v_was, ''), true);
  return v_answer;
end;
$$;
revoke all on function public.portal_level_of(uuid) from public, anon, authenticated;
grant execute on function public.portal_level_of(uuid) to service_role;

-- ---------------------------------------------------------------- 4. seats are worth money now
-- 026 lets an organisation's admin add and change its members. With 085 a seat gives a level, so only the owner (or the
-- server) gives a seat, takes one away or sets its level; an admin's own changes to anything else are untouched, and a
-- member an admin adds starts without a seat. (The break-it tester, 2 Dec.)
create or replace function public.organisation_seats_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '');
begin
  if (select auth.uid()) is null or v_role = 'service_role' or public.is_owner() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.has_seat := false;
    new.seat_level := null;
    return new;
  end if;
  if new.has_seat is distinct from old.has_seat or new.seat_level is distinct from old.seat_level then
    raise exception 'Only the owner gives or changes a seat.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.organisation_seats_guard() from public, anon, authenticated;
drop trigger if exists organisation_seats_guard on public.organisation_members;
create trigger organisation_seats_guard before insert or update on public.organisation_members
  for each row execute function public.organisation_seats_guard();

select public.record_migration(85, '085_paid_plans');

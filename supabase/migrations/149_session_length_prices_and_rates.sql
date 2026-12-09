-- =============================================================================
-- 149: a session's price by its length, and the newest kept rate for each currency (cycle 8, money; NEXT.md 8 Dec
-- 19:24 §4 h4 and §5 B148).
--
--   1. engagements.length_prices  a price set for a length other than the usual one, { "90": 25000 } (minutes to minor
--      units, in the engagement's currency); null when none is set. Without one, a session of another length is pro
--      rata to the usual length ("£262.50 for 90 minutes" from £175 for 60), as 11:25's season contracts are; one set
--      for that length wins (sessionPriceFor in src/lib/coach/engagementInvoice.js).
--   2. _engagement_session_price (140) also carries 'minutes' (the usual length) and 'lengths' (length_prices), so the
--      booking's confirm step reads the same sum the invoice drafts. Same signature; still the server's alone.
--   3. coach_fx_rates() (065) gives each currency's newest kept rate, however old, with its day in 'days'
--      ({ EUR: '2026-12-07' }), as well as 'day' (the newest day) and 'rates': a missed nightly round never leaves a
--      currency without a rate ("Today's rate isn't available. Using the rate of Mon 7 Dec."). Same signature and grants.
-- Rules unchanged (engagements: the coach's own, 049). Additive; safe to run twice. Needs 065 and 140.
-- Tests: supabase/149_session_length_prices_and_rates_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public._engagement_session_price(uuid, uuid)') is null or to_regclass('public.fx_reference_rates') is null then
    raise exception '149 needs 065 and 140 first.';
  end if;
end
$$;

alter table public.engagements add column if not exists length_prices jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'engagements_length_prices_149') then
    alter table public.engagements add constraint engagements_length_prices_149
      check (length_prices is null or (jsonb_typeof(length_prices) = 'object' and pg_column_size(length_prices) < 2000));
  end if;
end
$$;
comment on column public.engagements.length_prices is
  'A price set for a length other than the usual one, { "90": 25000 } (minutes to minor units); without one a session is pro rata to default_minutes (149).';

create or replace function public._engagement_session_price(p_engagement uuid, p_profile uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('minor', e.price_minor, 'currency', e.currency, 'minutes', coalesce(e.default_minutes, 60), 'lengths', e.length_prices)
    from public.engagements e
   where e.id = p_engagement
     and e.invoicing = 'per_session'
     and coalesce(e.price_per, 'session') = 'session'
     and e.price_minor > 0
     and e.currency is not null
     and e.organisation_id is null and e.funded_by is null and e.split_percent is null
     and e.kind <> 'pro_bono'
     and not exists (select 1 from public.agreements a where a.profile_id = coalesce(p_profile, e.profile_id) and a.status = 'signed' and a.kind <> 'sponsor');
$$;
revoke all on function public._engagement_session_price(uuid, uuid) from public, anon, authenticated;

create or replace function public.coach_fx_rates()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day date;
begin
  if not public.coach_code_ok() or public.my_coach_id() is null then
    raise exception 'Only a coach can do this.' using errcode = '42501';
  end if;
  select max(day) into v_day from public.fx_reference_rates;
  if v_day is null then
    return jsonb_build_object('day', null, 'rates', '{}'::jsonb, 'days', '{}'::jsonb);
  end if;
  -- 149 (B148): each currency's newest kept rate, with its own day.
  return (
    select jsonb_build_object('day', v_day, 'rates', jsonb_object_agg(n.currency, n.units_per_gbp), 'days', jsonb_object_agg(n.currency, n.day))
      from (select distinct on (r.currency) r.currency, r.units_per_gbp, r.day
              from public.fx_reference_rates r
             order by r.currency, r.day desc) n
  );
end;
$$;
revoke all on function public.coach_fx_rates() from public, anon;
grant execute on function public.coach_fx_rates() to authenticated;

select public.record_migration(149, '149_session_length_prices_and_rates');

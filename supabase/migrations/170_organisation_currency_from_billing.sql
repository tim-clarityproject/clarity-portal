-- =============================================================================
-- 170: an organisation's currency has one source of truth, its billing profile (cycle 28, money; NEXT.md 9 Dec 17:22,
-- sweep slice 3 answer 10: "The organisation's currency comes from its billing profile, set when it's made in Add
-- client, so nothing can read GBP for a USD club later").
--
-- 026 gave organisations a currency with a GBP default; 065 gave each coach's billing profile for it its own. Add client
-- makes the profile in the engagement's currency (B181), but the organisation kept 026's GBP. From 170 the organisation's
-- currency is only ever a copy of its billing profile's (the newest one's, should two coaches each have one):
--   * a profile made, or its currency changed, sets the organisation's (org_billing_profiles_currency_170);
--   * a save of the organisation itself (a device sending its whole row back, with an older currency) can't set
--     another while a profile says otherwise (organisations_currency_170);
--   * every organisation whose currency differs from its profile's now takes the profile's, once.
-- An organisation with no billing profile keeps what it has. Nothing else changes.
--
-- Safe to run twice. Needs 026 and 065.
-- Test: supabase/170_organisation_currency_from_billing_test.sql.
-- =============================================================================

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'organisations' and column_name = 'currency')
     or to_regclass('public.org_billing_profiles') is null then
    raise exception '170 needs 026 and 065 first.';
  end if;
end
$$;

-- The organisation's currency as its billing profiles say: the newest profile's, or null with none.
create or replace function public._org_billing_currency(p_org uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.currency from public.org_billing_profiles p
   where p.organisation_id = p_org
   order by p.updated_at desc nulls last, p.created_at desc, p.id
   limit 1;
$$;
revoke all on function public._org_billing_currency(uuid) from public, anon, authenticated;

-- A profile made, or its currency changed: the organisation follows it.
create or replace function public._org_billing_currency_follow()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cur text := public._org_billing_currency(new.organisation_id);
begin
  if v_cur is not null then
    update public.organisations set currency = v_cur where id = new.organisation_id and currency is distinct from v_cur;
  end if;
  return null;
end;
$$;
revoke all on function public._org_billing_currency_follow() from public, anon, authenticated;

drop trigger if exists org_billing_profiles_currency_170 on public.org_billing_profiles;
create trigger org_billing_profiles_currency_170
  after insert or update of currency, updated_at on public.org_billing_profiles
  for each row execute function public._org_billing_currency_follow();

-- The organisation's own row: while a billing profile exists, its currency is the profile's, whatever was sent.
create or replace function public._org_currency_keep()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cur text := public._org_billing_currency(new.id);
begin
  if v_cur is not null then new.currency := v_cur; end if;
  return new;
end;
$$;
revoke all on function public._org_currency_keep() from public, anon, authenticated;

drop trigger if exists organisations_currency_170 on public.organisations;
create trigger organisations_currency_170
  before insert or update of currency on public.organisations
  for each row execute function public._org_currency_keep();

-- Once: every organisation with a billing profile takes the profile's currency.
update public.organisations o
   set currency = public._org_billing_currency(o.id)
 where public._org_billing_currency(o.id) is not null
   and o.currency is distinct from public._org_billing_currency(o.id);

comment on column public.organisations.currency is
  'A copy of its billing profile''s currency (170: org_billing_profiles is the one source; the newest profile''s); 026''s GBP only while it has none.';

select public.record_migration(170, '170_organisation_currency_from_billing');

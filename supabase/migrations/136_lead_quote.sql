-- =============================================================================
-- 136: a lead stays a lead when sent a quote (cycle 6, h9 item 7, B44; NEXT.md 8 Dec 04:25 answer 11; HubSpot, where a
-- quote is sent from the deal and the contact becomes a customer only when the deal is won).
--
--   1. coach_leads gains `quote_profile_id`: the client record made to carry a lead's quote (an agreement needs one, 061's
--      check). While the lead isn't won, that record is not yet a client: the Clients list, its board and table leave it
--      out, and its page opens the lead. Make [name] a client (Mark as won) joins the lead to that same record, so
--      nothing is made twice and the signed agreement stays with them.
--   2. A guard: the record pointed at is the lead's own coach's, as 052's guard checks won_profile_id.
-- Additive. Safe to run twice. Needs 049 and 052.
-- Test: supabase/136_lead_quote_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.coach_leads') is null or to_regclass('public.client_profiles') is null then
    raise exception '136 needs 049 and 052 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the column
alter table public.coach_leads add column if not exists quote_profile_id uuid references public.client_profiles (id) on delete set null;
comment on column public.coach_leads.quote_profile_id is
  'The client record made to carry this lead''s quote (136, B44). Until the lead is won it is not yet a client: the coach''s Clients list leaves it out. Mark as won (Make [name] a client) joins the lead to it.';
create index if not exists coach_leads_quote_profile_idx on public.coach_leads (quote_profile_id);

-- ---------------------------------------------------------------- 2. the guard
create or replace function public.coach_leads_quote_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.quote_profile_id is not null and (tg_op = 'INSERT' or new.quote_profile_id is distinct from old.quote_profile_id)
     and not exists (select 1 from public.client_profiles p where p.id = new.quote_profile_id and p.coach_id = new.coach_id) then
    raise exception 'That client isn''t yours.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.coach_leads_quote_guard() from public, anon, authenticated;
drop trigger if exists coach_leads_quote_guard on public.coach_leads;
create trigger coach_leads_quote_guard before insert or update on public.coach_leads
  for each row execute function public.coach_leads_quote_guard();

select public.record_migration(136, '136_lead_quote');

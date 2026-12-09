-- =============================================================================
-- 155_admin_clients_agreement_waits.sql
-- Cycle 23 (wrong), B220. The owner's Needs you row for an organisation an associate asked for ("Maya asked you to add
-- ‘Lakeside Fencing Club’") says when a client's agreement is waiting on it ("…, and their agreement is waiting on
-- it."). The wait is kept on the client's record (client_profiles.getting_started.agreement_waits, the engagement's id;
-- cycle 8), which the owner can't read for an associate's client, so the row never said it.
-- coach_admin_clients() (049's, unchanged otherwise) also answers `agreement_waits`: the engagement id a client's
-- agreement waits on, or null. Only that one key of getting_started, never the rest. A function's answer can't gain a
-- column in place, so it is dropped and made again with the same grants. Safe to run twice. Needs 049.
-- Test: supabase/155_admin_clients_agreement_waits_test.sql (local stand-in only, never anything hosted).
-- =============================================================================

drop function if exists public.coach_admin_clients();
create function public.coach_admin_clients()
returns table (profile_id uuid, name text, coach_id uuid, coach_first_name text, organisation_id uuid,
               organisation_name text, status text, engagement_kind text, sessions_total integer,
               sessions_held integer, time_credit_minutes integer, ends_on date, agreement_waits uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() then
    raise exception 'Only the owner can do this.' using errcode = '42501';
  end if;
  return query
  select p.id, p.name, p.coach_id, c.display_first_name, p.organisation_id, o.name, p.status,
         e.kind,
         (e.sessions_total + coalesce((select sum(k.sessions) from public.engagement_packs k where k.engagement_id = e.id), 0))::integer,
         e.sessions_held, e.time_credit_minutes, e.ends_on,
         case when jsonb_typeof(p.getting_started) = 'object'
                   and (p.getting_started ->> 'agreement_waits') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then (p.getting_started ->> 'agreement_waits')::uuid end
  from public.client_profiles p
  join public.coaches c on c.id = p.coach_id
  left join public.organisations o on o.id = p.organisation_id
  left join lateral (
    select * from public.engagements e2
    where e2.profile_id = p.id and e2.status = 'active' order by e2.created_at desc limit 1
  ) e on true
  where p.merged_into is null
  order by p.name;
end;
$$;
revoke all on function public.coach_admin_clients() from public, anon;
grant execute on function public.coach_admin_clients() to authenticated;

select public.record_migration(155, '155_admin_clients_agreement_waits');

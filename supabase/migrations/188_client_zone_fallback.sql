-- =============================================================================
-- 188: a client with no zone of their own is never anchored to the coach's travel zone (cycle 32, zone; NEXT.md 10 Dec
-- 00:22, answer 5, "The 073, 103 and 118 fallbacks"; (a), J1: a wrong booking time).
--
-- 185 made _cal_coach_zone(coach) read the coach's travel zone first ("Use Chicago time"), so the coach's own day follows
-- them. But three inside parts also used it as the zone of a client who has none saved: 073's _link_row (the one-click
-- link pages' 'time_zone', and the zone a call booked or moved from a link is written in) and 118's _my_coaching and
-- _link_coaching (the zone My coaching's and the link page's bookings are written in, and the quarter-hour check). While
-- a London coach was in Chicago, a zoneless UK client's booked call was written in Chicago time and the link page read
-- Chicago. Now the fallback is _cal_hours_zone(coach) (185): Settings' own zone, which stays home while the coach
-- travels, the same zone the booking hours are offered on. A client's own saved zone still wins, and with no travel zone
-- the two are the same, so nothing changes for a coach at home.
--
-- Each function is made again exactly as it stands (_link_row 073's; _my_coaching and _link_coaching 118's, 103's copies
-- before them), but for that one fallback. Signatures, return columns and grants unchanged; no table changes.
-- Safe to run twice. Needs 073, 118 and 185.
-- Test: supabase/188_client_zone_fallback_test.sql (ends 188 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if to_regprocedure('public._cal_hours_zone(uuid)') is null or to_regprocedure('public._link_row(text)') is null
     or not exists (select 1 from public.migration_log where number = 118) then
    raise exception '188 needs 073, 118 and 185 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the link's row (073's), the client's zone else the hours' zone
create or replace function public._link_row(p_token text)
returns table (id uuid, coach_id uuid, profile_id uuid, kind text, target_id uuid, email text, expires_at timestamptz,
               ended_at timestamptz, ended_by text, cancelled jsonb, renewed_at timestamptz, done text, profile_name text, profile_email text, profile_user uuid,
               profile_status text, profile_ended_on date, summary_off boolean, profile_zone text, coach_first text, coach_full text,
               coach_user uuid, coach_email text)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.coach_id, l.profile_id, l.kind, l.target_id, l.email, l.expires_at, l.ended_at, l.ended_by, l.cancelled, l.renewed_at, l.done,
         p.name, p.email, p.user_id, p.status, p.ended_on, p.summary_links_off,
         case when public.zone_is_real(p.time_zone) then p.time_zone else public._cal_hours_zone(p.coach_id) end,
         left(coalesce(c.display_first_name, ''), 60), nullif(btrim(coalesce(c.full_name, '')), ''), c.user_id, c.email
  from public.one_click_links l
  join public.client_profiles p on p.id = l.profile_id and p.coach_id = l.coach_id and p.merged_into is null
  join public.coaches c on c.id = l.coach_id and c.active
  where p_token is not null and p_token ~ '^[0-9a-f]{64}$' and l.token = p_token;
$$;
revoke all on function public._link_row(text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 2. the signed-in client's coaching (118's)
create or replace function public._my_coaching()
returns table (profile_id uuid, coach_id uuid, name text, time_zone text, engagement_id uuid, minutes integer, sessions_total integer, sessions_held integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.coach_id, p.name, case when public.zone_is_real(p.time_zone) then p.time_zone else public._cal_hours_zone(p.coach_id) end,
         e.id, case when public.session_length_ok(e.default_minutes) then e.default_minutes else 60 end,
         -- Only a set number of sessions has a count (FM1): with each pack bought, none set being no count.
         case when coalesce(e.kind, 'sessions') = 'sessions' then
           nullif(coalesce(e.sessions_total, 0) + coalesce((select sum(k.sessions) from public.engagement_packs k where k.engagement_id = e.id), 0), 0)::integer
         end,
         coalesce(e.sessions_held, 0)
  from public.client_profiles p
  join public.coaches c on c.id = p.coach_id and c.active
  left join lateral (select x.* from public.engagements x where x.profile_id = p.id and x.coach_id = p.coach_id and x.status = 'active'
                     order by x.created_at desc limit 1) e on true
  where p.user_id = (select auth.uid()) and p.merged_into is null and p.status <> 'past'
  limit 1;
$$;
revoke all on function public._my_coaching() from public, anon, authenticated;

-- ---------------------------------------------------------------- 3. the link's client's coaching (118's)
create or replace function public._link_coaching(p_profile uuid)
returns table (profile_id uuid, coach_id uuid, name text, time_zone text, engagement_id uuid, minutes integer,
               sessions_total integer, sessions_held integer, notice_hours integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.coach_id, p.name, case when public.zone_is_real(p.time_zone) then p.time_zone else public._cal_hours_zone(p.coach_id) end,
         e.id, case when public.session_length_ok(e.default_minutes) then e.default_minutes else 60 end,
         -- Only a set number of sessions has a count (FM1), with each pack bought; none set is no count.
         case when coalesce(e.kind, 'sessions') = 'sessions' then
           nullif(coalesce(e.sessions_total, 0) + coalesce((select sum(k.sessions) from public.engagement_packs k where k.engagement_id = e.id), 0), 0)::integer
         end,
         e.sessions_held,
         coalesce((select case when (v.terms ->> 'noticeHours') ~ '^[0-9]{1,3}$' and (v.terms ->> 'noticeHours')::integer between 0 and 720
                               then (v.terms ->> 'noticeHours')::integer end
                     from public.agreements a
                     join public.agreement_versions v on v.agreement_id = a.id and v.version = a.current_version and v.status = 'signed'
                    where a.profile_id = p.id and a.kind = 'coaching' and a.status = 'signed'
                    order by v.client_signed_at desc nulls last limit 1), 24)
  from public.client_profiles p
  join public.coaches c on c.id = p.coach_id and c.active
  left join lateral (select x.* from public.engagements x where x.profile_id = p.id and x.coach_id = p.coach_id and x.status = 'active'
                     order by x.created_at desc limit 1) e on true
  where p.id = p_profile and p.merged_into is null and p.status <> 'past';
$$;
revoke all on function public._link_coaching(uuid) from public, anon, authenticated, service_role;

select public.record_migration(188, '188_client_zone_fallback');

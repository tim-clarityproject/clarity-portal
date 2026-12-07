-- =============================================================================
-- 103: a client who books when he likes is never refused for a session count (FM1; lane 1, 7 Dec 2026).
--
--   1. _my_coaching() (051) and _link_coaching(uuid) (073): what a session counts against. A count is kept only for an
--      engagement of a set number of sessions (kind 'sessions', the one kind the form asks the count for), with each
--      pack bought added, and none (0 or empty) is no count. Every other kind (Per session: books when they like,
--      Ongoing, A fixed period, Pro bono) has no count, so 051's my_session_book, 073's link_book and link_open, and
--      099's link_move and link_cancel never say "Your sessions are all booked or used." to it. Before this, 051 read
--      sessions_total raw, and the engagement form had filled it with 1 for Per session (FU16), so Eddy, who books when
--      he likes, was refused at his second session. Both keep their columns and their callers are unchanged.
--   2. public.my_booking_state(): whether the signed-in client can book at all, asked before any times are shown, so
--      a client whose sessions are all booked or used is told so first, never after choosing a day and a time:
--      { status: 'open' | 'none_left' | 'no_coach', engaged, total, booked_or_held }. `engaged` (a running engagement)
--      also tells the client's portal they've been set up: Samir, Per session with no agreement and nothing booked
--      after his session was held, was told "Your portal is still being prepared." and couldn't book at all.
-- Nothing changes who reads what: both functions stay the server's own (no grant), and my_booking_state reads only
-- the caller's own coaching through _my_coaching(), as 051's my_booking_times does.
-- Safe to run twice. Needs 049, 051 and 073.
-- Tests: supabase/103_per_session_booking_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public._my_coaching()') is null or to_regprocedure('public._link_coaching(uuid)') is null
     or to_regclass('public.engagement_packs') is null then
    raise exception '103 needs 049, 051 and 073 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the count only for a set number of sessions
create or replace function public._my_coaching()
returns table (profile_id uuid, coach_id uuid, name text, time_zone text, engagement_id uuid, minutes integer, sessions_total integer, sessions_held integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.coach_id, p.name, case when public.zone_is_real(p.time_zone) then p.time_zone else public._cal_coach_zone(p.coach_id) end,
         e.id, case when e.default_minutes in (30, 60, 90) then e.default_minutes else 60 end,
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

create or replace function public._link_coaching(p_profile uuid)
returns table (profile_id uuid, coach_id uuid, name text, time_zone text, engagement_id uuid, minutes integer,
               sessions_total integer, sessions_held integer, notice_hours integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.coach_id, p.name, case when public.zone_is_real(p.time_zone) then p.time_zone else public._cal_coach_zone(p.coach_id) end,
         e.id, case when e.default_minutes in (30, 60, 90) then e.default_minutes else 60 end,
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

-- ---------------------------------------------------------------- 2. told before the times
create or replace function public.my_booking_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m record;
  v_used integer;
begin
  select * into m from public._my_coaching();
  if not found then return jsonb_build_object('status', 'no_coach'); end if;
  if m.engagement_id is null or m.sessions_total is null then
    return jsonb_build_object('status', 'open', 'engaged', m.engagement_id is not null, 'total', null, 'booked_or_held', null);
  end if;
  v_used := coalesce(m.sessions_held, 0) + (select count(*) from public.coach_sessions s where s.engagement_id = m.engagement_id and s.outcome is null)::integer;
  return jsonb_build_object('status', case when v_used >= m.sessions_total then 'none_left' else 'open' end,
                            'engaged', true, 'total', m.sessions_total, 'booked_or_held', v_used);
end;
$$;
revoke all on function public.my_booking_state() from public, anon;
grant execute on function public.my_booking_state() to authenticated;

select public.record_migration(103, '103_per_session_booking');

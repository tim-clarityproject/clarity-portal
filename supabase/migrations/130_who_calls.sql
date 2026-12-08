-- =============================================================================
-- 130: "Who calls?" for phone sessions (cycle 6; NEXT.md 8 Dec 08:35 answer 2, "Phone sessions: yes, Need (small)").
--
-- An engagement whose sessions are "By phone" says who calls, as Calendly's phone call location does: "You call them"
-- (the coach rings the client's number; the starting choice, and what every phone engagement before 130 was) or "They
-- call you" (the client rings the coach's own mobile, Settings › Your details, coaches.mobile).
--
--   1. engagements.who_calls and coach_cal_items.who_calls: 'coach' or 'client'; null is 'coach', as before.
--   2. _engagement_place(engagement): unchanged in shape. When the client calls, its place is the coach's own mobile,
--      so every path that books from it (my_session_book, link_book, my_booking_state, link_state) carries the number
--      the client rings, with no other function changed.
--   3. A trigger on coach_cal_items: a phone call booked for a session takes its engagement's who_calls when it comes
--      with none (the client's own booking and a link's), so the server's notice (api/_sessionNotices.js) says the
--      right one in the invite and the email: "Tim will call you on …" or "Call Tim on …".
--   4. my_who_calls() and link_who_calls(token): what the client's own pages need to word the line (My coaching, the
--      one-click booking link), additive, so no booking function is redefined.
-- Safe to run twice. Needs 051, 073 and 118.
-- Tests: supabase/130_who_calls_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public._engagement_place(uuid)') is null or to_regprocedure('public._link_row(text)') is null then
    raise exception '130 needs 051, 073 and 118 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the columns
alter table public.engagements add column if not exists who_calls text;
alter table public.coach_cal_items add column if not exists who_calls text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'engagements_who_calls_130') then
    alter table public.engagements add constraint engagements_who_calls_130 check (who_calls is null or who_calls in ('coach', 'client'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'coach_cal_items_who_calls_130') then
    alter table public.coach_cal_items add constraint coach_cal_items_who_calls_130 check (who_calls is null or who_calls in ('coach', 'client'));
  end if;
end
$$;
comment on column public.engagements.who_calls is 'Who calls on a phone engagement (130): coach (the coach rings the client; null is the same) or client (the client rings the coach''s mobile).';
comment on column public.coach_cal_items.who_calls is 'Who calls on a phone call (130): coach or client; null is coach.';

-- ---------------------------------------------------------------- 2. the place a booking carries
create or replace function public._engagement_place(p_engagement uuid)
returns table (place_kind text, place text)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select e.place_kind from public.engagements e where e.id = p_engagement), 'zoom'),
         coalesce(
           -- They call you: the number they ring is the coach's own.
           (select nullif(btrim(c.mobile), '') from public.engagements e join public.coaches c on c.id = e.coach_id
             where e.id = p_engagement and e.place_kind = 'phone' and e.who_calls = 'client'),
           (select nullif(btrim(e.place), '') from public.engagements e
             where e.id = p_engagement and e.place_kind in ('phone', 'in_person') and not (e.place_kind = 'phone' and coalesce(e.who_calls, 'coach') = 'client')));
$$;
revoke all on function public._engagement_place(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 3. a call's who_calls from its engagement
create or replace function public.coach_cal_items_who_calls()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.place_kind is distinct from 'phone' then
    new.who_calls := null;
  elsif new.who_calls is null and new.session_id is not null then
    select e.who_calls into new.who_calls
      from public.coach_sessions s join public.engagements e on e.id = s.engagement_id
     where s.id = new.session_id and e.place_kind = 'phone';
  end if;
  return new;
end;
$$;
revoke all on function public.coach_cal_items_who_calls() from public, anon, authenticated;
drop trigger if exists coach_cal_items_who_calls_130 on public.coach_cal_items;
create trigger coach_cal_items_who_calls_130 before insert or update of place_kind, session_id, who_calls on public.coach_cal_items
  for each row execute function public.coach_cal_items_who_calls();

-- ---------------------------------------------------------------- 4. what the client's pages read
-- The signed-in client: who calls on their engagement's phone sessions, and on each phone session still to come.
create or replace function public.my_who_calls()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'offer', coalesce((select e.who_calls from public.engagements e where e.id = m.engagement_id and e.place_kind = 'phone'), 'coach'),
    'sessions', coalesce((select jsonb_object_agg(i.session_id, coalesce(i.who_calls, 'coach'))
                            from public.coach_cal_items i join public.coach_sessions s on s.id = i.session_id
                           where s.profile_id = m.profile_id and s.coach_id = m.coach_id and i.place_kind = 'phone' and s.starts_at > now() - interval '1 day'), '{}'::jsonb))
  from public._my_coaching() m;
$$;
revoke all on function public.my_who_calls() from public, anon;
grant execute on function public.my_who_calls() to authenticated;

-- A one-click link's client: who calls on their engagement's phone sessions ('coach' when the link isn't open).
create or replace function public.link_who_calls(p_token text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l record;
  v text;
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) <> 'open' then return 'coach'; end if;
  select e.who_calls into v from public.engagements e
   where e.profile_id = l.profile_id and e.coach_id = l.coach_id and e.status = 'active' and e.place_kind = 'phone'
   order by e.created_at desc limit 1;
  return coalesce(v, 'coach');
end;
$$;
revoke all on function public.link_who_calls(text) from public;
grant execute on function public.link_who_calls(text) to anon, authenticated;

select public.record_migration(130, '130_who_calls');

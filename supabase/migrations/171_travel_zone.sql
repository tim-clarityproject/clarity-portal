-- 171: the travel zone, asked once (NEXT.md 9 Dec 17:22, item 12; time-zone-safeguards.md item 10; SC5).
--
-- A device in another zone never moves a person's day silently any more: the app asks once per new zone ("You're on
-- Chicago time. Use Chicago time while you're there?"), and a zone the person chose to use is their travel zone, kept
-- in person_settings.page_preferences.travel_zone (the device's own page settings, sent through the offline queue).
--
--   1  public.person_zone(person) reads the travel zone first, then the saved zone, then London (163's), so the
--      database's own today (person_today, my_app_day, the to-do triggers) is the same day the person's device shows.
--   2  client_profiles.travel_zone and travel_zone_place: the coach's record of a client away (the coach picks it
--      on the client page's Details, or the client's own answer fills it). Read by the coach as any column there.
--   3  public.set_my_travel_zone(zone): the client's answer copied onto every client_profiles row that is theirs
--      (user_id = auth.uid()); a zone that isn't a place name is refused; null clears it.
--   4  todos.created_on: a to-do made with no day given is on its owner's own app day, whoever (or nothing) is signed
--      in: a before-insert trigger fills an empty created_on from app_day(now(), person_zone(user_id)), and the
--      column's default (163's my_app_day(), London's day when nobody is signed in) goes, so it can be told apart.
--
-- Safe to run twice. Needs 028, 137 and 163.

do $needs$
begin
  if to_regprocedure('public.person_zone(uuid)') is null
     or to_regprocedure('public.app_day(timestamptz,text)') is null
     or to_regclass('public.todos') is null
     or to_regclass('public.client_profiles') is null then
    raise exception '171 needs 028, 137 and 163 first.';
  end if;
end
$needs$;

-- 1 ------------------------------------------------------------------ the travel zone first
create or replace function public.person_zone(p_person uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select z.name from pg_catalog.pg_timezone_names z
      where z.name = (select nullif(btrim(s.page_preferences ->> 'travel_zone'), '') from public.person_settings s where s.user_id = p_person)
      limit 1),
    (select nullif(btrim(s.time_zone), '') from public.person_settings s where s.user_id = p_person),
    'Europe/London');
$$;
revoke all on function public.person_zone(uuid) from public, anon, authenticated;

-- 2 ------------------------------------------------------------------ the coach's record of a client away
alter table public.client_profiles add column if not exists travel_zone text;
alter table public.client_profiles add column if not exists travel_zone_place text;

-- 3 ------------------------------------------------------------------ the client's own answer, onto the coach's record
create or replace function public.set_my_travel_zone(p_zone text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_zone text := nullif(btrim(coalesce(p_zone, '')), '');
  v_count integer;
begin
  if v_me is null then raise exception 'not_signed_in'; end if;
  if v_zone is not null and (v_zone !~ '^[A-Za-z]+(/[A-Za-z0-9_+-]+)+$'
      or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = v_zone)) then
    raise exception 'not_a_zone';
  end if;
  update public.client_profiles p
     set travel_zone = v_zone, travel_zone_place = null
   where p.user_id = v_me and p.travel_zone is distinct from v_zone;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.set_my_travel_zone(text) from public, anon;
grant execute on function public.set_my_travel_zone(text) to authenticated;

-- 4 ------------------------------------------------------------------ a to-do with no day: its owner's own day
create or replace function public.todos_created_on_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_on is null then
    new.created_on := public.app_day(now(), public.person_zone(new.user_id));
  end if;
  return new;
end;
$$;
revoke all on function public.todos_created_on_owner() from public, anon, authenticated;

drop trigger if exists todos_created_on_owner on public.todos;
create trigger todos_created_on_owner before insert on public.todos
  for each row execute function public.todos_created_on_owner();

alter table public.todos alter column created_on drop default;

select public.record_migration(171, '171_travel_zone');

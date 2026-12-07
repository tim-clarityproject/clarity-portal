-- Checks after link_existing_clients.sql's first run (see link_existing_clients_test_seed.sql), then runs it again.
do $$
declare
  owner_c constant uuid := '00000000-0000-4000-8000-00000000c0a1';
  r record;
begin
  -- Linked: Ada, Bram, Cleo (her own profile reused), Dov. Not: the coaches, the partner, Esme, the late and the deleted one.
  if (select count(*) from public.coach_clients where coach_id = owner_c and ended_at is null) <> 4 then raise exception 'expected 4 current coach_clients'; end if;
  if (select count(*) from public.client_profiles where coach_id = owner_c) <> 4 then raise exception 'expected 4 profiles in the owner list (Cleo not doubled)'; end if;
  select * into r from public.client_profiles where user_id = '00000000-0000-4000-8000-0000000000b1';
  if r.name <> 'Ada Quill' or r.email <> 'ada.quill@example.com' or r.status <> 'active' or r.time_zone <> 'Europe/London'
     or r.created_by <> '00000000-0000-4000-8000-0000000000a1' or r.invited_at is not null or r.getting_started <> '{}'::jsonb then
    raise exception 'Ada''s profile is wrong: %', to_jsonb(r);
  end if;
  if (select name from public.client_profiles where user_id = '00000000-0000-4000-8000-0000000000b2') <> 'Bram Ostler' then raise exception 'Bram''s name from his sign-up'; end if;
  if (select name from public.client_profiles where user_id = '00000000-0000-4000-8000-0000000000b3') <> 'Cleo Vance' then raise exception 'Cleo keeps the profile the owner made'; end if;
  select * into r from public.client_profiles where user_id = '00000000-0000-4000-8000-0000000000b4';
  if r.name <> 'Dov' or r.time_zone is not null then raise exception 'Dov: % (a bad zone is left empty)', to_jsonb(r); end if;
  if exists (select 1 from public.client_profiles p where p.coach_id = owner_c and not exists (
       select 1 from public.client_profile_coaches h where h.profile_id = p.id and h.coach_id = owner_c and h.ended_at is null)) then
    raise exception 'every profile has its coach history row';
  end if;
  if exists (select 1 from public.client_profile_coaches h join public.client_profiles p on p.id = h.profile_id
              where p.coach_id = owner_c and p.user_id in ('00000000-0000-4000-8000-0000000000b1','00000000-0000-4000-8000-0000000000b2','00000000-0000-4000-8000-0000000000b4')
                and h.changed_by is distinct from '00000000-0000-4000-8000-0000000000a1') then
    raise exception 'the history rows are changed by the owner';
  end if;
  if exists (select 1 from public.coach_clients where coach_id = owner_c and changed_by <> client_id) then raise exception 'coach_clients changed_by is the client'; end if;
  if (select coach_id from public.coach_clients where client_id = '00000000-0000-4000-8000-0000000000b5' and ended_at is null) <> '00000000-0000-4000-8000-00000000c0a2' then
    raise exception 'Esme keeps her coach';
  end if;
  if exists (select 1 from public.coach_clients where client_id in ('00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000a2',
              '00000000-0000-4000-8000-0000000000a3','00000000-0000-4000-8000-0000000000c1','00000000-0000-4000-8000-0000000000c2')) then
    raise exception 'coaches, the partner, the late and the deleted account are left out';
  end if;
  if to_regclass('public.coach_notifications') is not null and exists (select 1 from public.coach_notifications) then raise exception 'no notification'; end if;
  if exists (select 1 from public.client_profiles where invited_at is not null) then raise exception 'no invite'; end if;
  raise notice 'first run: all checks passed';
end $$;

-- The second run links 0.
do $$
declare r record;
begin
  select * into r from pg_temp.link_existing_clients();
  if r.linked <> 0 or r.already_linked <> 4 or r.left_alone <> 1 then raise exception 'second run: %', to_jsonb(r); end if;
  if (select count(*) from public.client_profiles) <> 5 or (select count(*) from public.coach_clients) <> 5 then raise exception 'second run made rows'; end if;
  raise notice 'second run: linked 0, already linked 4, left alone 1';
end $$;

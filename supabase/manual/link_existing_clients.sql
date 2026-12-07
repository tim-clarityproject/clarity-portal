-- link_existing_clients.sql (7 Dec 2026, after go-live; Tim runs it in live's SQL Editor)
--
-- Live's accounts from before go-live are Tim's real clients, but nothing linked them to him, so the coach portal's
-- Clients list was empty. This links each one to the owner coach exactly as if he had added them in the coach portal and
-- they had accepted his invite (049's client_accept_invite):
--   client_profiles          one row in the owner coach's list: coach_id, user_id, the name from their profile, their
--                            email (lower case, as an invite keeps it), status 'active', created_by the owner, the rest at
--                            the defaults Add a client uses (stage worked out by the board, getting_started empty);
--   client_profile_coaches   the coach history row, made by 049's trigger, marked as changed by the owner (who added them);
--   coach_clients            "who coaches whom": one current row, changed_by the client (who accepted).
-- An unlinked profile already in the owner's list with the same email is linked rather than doubled.
--
-- Left out: the owner's own account; any account that is a coach or a Health Check partner (any coaches row); any account
-- made at or after the go-live cut-off, 2026-12-07 10:40 UTC; deleted accounts; anyone already coached by another coach.
-- Nothing is sent: no email, no invite (invited_at stays empty, so Getting started reads "Done", never "Sent"), no
-- notification. Plans don't change: these accounts are already in portal_existing_accounts (090), and my_portal_level
-- gives a coaching client with no agreement Executive, as they have now.
--
-- Safe to run twice: a second run links 0.
-- Tested on a scratch copy built from the migrations (supabase/manual/link_existing_clients_test.sql) and, rolled back,
-- on the test project's own data.


-- ================================================================ PART 1: THE PREVIEW (reads only)
-- Paste and run this alone first. One row per account it would look at; "what happens" says which it links.
with owner_coach as (
  select c.id as coach_id, c.user_id from public.coaches c where c.role = 'owner' and c.active
),
accounts as (
  select u.id, lower(btrim(u.email)) as email, u.created_at,
         coalesce(nullif(btrim(concat_ws(' ', btrim(p.first_name), btrim(p.last_name))), ''),
                  nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
                  nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
                  split_part(lower(btrim(u.email)), '@', 1)) as name
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.created_at < timestamptz '2026-12-07 10:40:00+00'
    and u.deleted_at is null
    and not exists (select 1 from public.coaches c where c.user_id = u.id)
)
select a.name,
       a.email,
       a.created_at,
       exists (select 1 from public.client_profiles cp
                where cp.merged_into is null and (cp.user_id = a.id or (cp.user_id is null and cp.email = a.email))) as has_profile,
       case
         when exists (select 1 from public.coach_clients cc where cc.client_id = a.id and cc.ended_at is null
                        and cc.coach_id <> (select coach_id from owner_coach))
           or exists (select 1 from public.client_profiles cp where cp.user_id = a.id and cp.merged_into is null
                        and cp.coach_id <> (select coach_id from owner_coach))
           then 'left alone: another coach'
         when exists (select 1 from public.client_profiles cp where cp.user_id = a.id and cp.merged_into is null)
          and exists (select 1 from public.coach_clients cc where cc.client_id = a.id and cc.ended_at is null)
           then 'already linked'
         else 'will link'
       end as what_happens
from accounts a
order by a.created_at;


-- ================================================================ PART 2: THE LINK
-- Paste and run this alone, after the preview. It returns one row: linked (this run), already_linked, left_alone.
create or replace function pg_temp.link_existing_clients()
returns table (linked integer, already_linked integer, left_alone integer)
language plpgsql
as $$
declare
  v_owner uuid;
  v_owner_user uuid;
  v_cut_off constant timestamptz := timestamptz '2026-12-07 10:40:00+00';
  v_profile uuid;
  a record;
begin
  select c.id, c.user_id into v_owner, v_owner_user from public.coaches c where c.role = 'owner' and c.active;
  if v_owner is null then
    raise exception 'There is no active owner coach.';
  end if;
  if (select count(*) from public.coaches c where c.role = 'owner' and c.active) > 1 then
    raise exception 'There is more than one active owner coach.';
  end if;
  linked := 0; already_linked := 0; left_alone := 0;

  -- 049's guard lets an account be linked only while this is on (as client_accept_invite does); it lasts to the end of
  -- this run's transaction.
  perform set_config('clarity.linking', 'on', true);

  for a in
    select u.id, lower(btrim(u.email)) as email,
           coalesce(nullif(btrim(concat_ws(' ', btrim(p.first_name), btrim(p.last_name))), ''),
                    nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
                    nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
                    split_part(lower(btrim(u.email)), '@', 1)) as name,
           ps.time_zone
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join public.person_settings ps on ps.user_id = u.id
    where u.created_at < v_cut_off
      and u.deleted_at is null
      and not exists (select 1 from public.coaches c where c.user_id = u.id)
    order by u.created_at
  loop
    -- Never replaces a coach they already have (as client_accept_invite).
    if exists (select 1 from public.coach_clients cc where cc.client_id = a.id and cc.ended_at is null and cc.coach_id <> v_owner)
       or exists (select 1 from public.client_profiles cp where cp.user_id = a.id and cp.merged_into is null and cp.coach_id <> v_owner) then
      left_alone := left_alone + 1;
      continue;
    end if;

    select cp.id into v_profile from public.client_profiles cp where cp.user_id = a.id and cp.merged_into is null;
    if v_profile is not null and exists (select 1 from public.coach_clients cc where cc.client_id = a.id and cc.ended_at is null) then
      already_linked := already_linked + 1;
      continue;
    end if;

    if v_profile is null then
      -- An unlinked profile in the owner's list with their email: link it, as accepting its invite would.
      select cp.id into v_profile from public.client_profiles cp
       where cp.coach_id = v_owner and cp.user_id is null and cp.merged_into is null and cp.email = a.email
       order by cp.created_at limit 1;
      if v_profile is not null then
        update public.client_profiles set user_id = a.id where id = v_profile;
      else
        -- As Add a client makes it, then accepting the invite links it.
        insert into public.client_profiles (coach_id, user_id, name, email, time_zone, status, getting_started, created_by)
        values (v_owner, a.id, left(a.name, 120),
                case when public.one_email_ok(a.email) then a.email end,
                case when public.zone_name_ok(a.time_zone) then a.time_zone end,
                'active', '{}'::jsonb, v_owner_user)
        returning id into v_profile;
        -- 049's history trigger wrote the coach row with no one signed in; the owner added them.
        update public.client_profile_coaches set changed_by = v_owner_user
         where profile_id = v_profile and changed_by is null;
      end if;
    end if;

    if not exists (select 1 from public.coach_clients cc where cc.client_id = a.id and cc.ended_at is null) then
      insert into public.coach_clients (client_id, coach_id, changed_by) values (a.id, v_owner, a.id);
    end if;
    linked := linked + 1;
  end loop;

  perform set_config('clarity.linking', '', true);
  return next;
end;
$$;

select * from pg_temp.link_existing_clients();

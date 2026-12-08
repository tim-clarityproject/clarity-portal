-- =============================================================================
-- 116: Send a tool to a person (build list CM; NEXT.md 7 Dec 20:30 item 9 and 8 Dec 00:35 answer 7).
--
-- Guests leaves the coach's menu: a tool is sent to a PERSON the coach picks (a client, a lead or a contact), never
-- to an email typed into a box, and someone new becomes a lead ("Sent a tool"). Each person's page lists the tools
-- sent to them, with Copy link and code and "Email it", which the server now sends.
--
--   1. guest_links gains network_person_id (a contact's link) and emailed_at (when the server last emailed it); a link
--      belongs to at most one person (a client, a lead or a contact). coach_leads.source takes 'tool' (Sent a tool).
--   2. tool_person_for(name, email): the person an email already belongs to (the coach's own client, lead or contact),
--      else a new lead for the owner (an associate picks one of their own clients: leads are the owner's).
--   3. guest_link_send(tool, profile, lead, person, name, email): makes the link for the person picked, with the email
--      taken from their record; a lead or contact with no email yet takes the one given and keeps it on their record.
--      078's guest_link_make stays for older pages.
--   4. guest_link_copy gives the first name and when it was emailed; guest_link_emailed(link) records an email sent;
--      coach_guest_links takes p_person (a contact's links) and gives person_id and emailed_at.
--   5. Existing guests move to people: each link with an email and no person is matched by email to the coach's own
--      client, lead or contact, else one new lead per email ("Sent a tool"). Their links, tokens and codes are kept,
--      so every link sent still works.
--
-- Safe to run twice (step 5 touches only links with no person). Needs 035, 046, 049, 051, 052, 054 and 078.
-- Tests: supabase/116_send_a_tool_to_people_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.guest_link_make(text,text,text,uuid,uuid)') is null or to_regclass('public.network_people') is null
     or to_regprocedure('public.my_coach_id()') is null or to_regclass('public.coach_lead_stages') is null then
    raise exception '116 needs 035, 046, 049, 051, 052, 054 and 078 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. a contact's links, emailed, and the new source
alter table public.guest_links add column if not exists network_person_id uuid references public.network_people (id) on delete set null;
alter table public.guest_links add column if not exists emailed_at timestamptz;
do $c$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.guest_links'::regclass and conname = 'guest_links_116_one_person') then
    alter table public.guest_links add constraint guest_links_116_one_person check (num_nonnulls(profile_id, lead_id, network_person_id) <= 1);
  end if;
  alter table public.coach_leads drop constraint if exists coach_leads_source_ok;
  alter table public.coach_leads add constraint coach_leads_source_ok check (source in (
    'chemistry_page', 'connection_page', 'booking_page', 'single_use_link', 'other', 'manual', 'import', 'email', 'network', 'referral', 'tool'));
end
$c$;
create index if not exists guest_links_person_idx on public.guest_links (network_person_id) where network_person_id is not null;
comment on column public.guest_links.network_person_id is '116: the contact (network_people) the tool was sent to, when it was sent to a contact.';
comment on column public.guest_links.emailed_at is '116: when the portal last emailed the link and code to the person (Email it, from the live site).';

-- ---------------------------------------------------------------- 2. the person an email belongs to, or a new lead
-- A new lead for "Sent a tool": in the coach's first stage that isn't Won, named by what was given (else the email's
-- first part). Used by tool_person_for and by step 5.
create or replace function public._tool_lead_make(p_coach uuid, p_name text, p_email text, p_at timestamptz default now())
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := nullif(left(btrim(regexp_replace(coalesce(p_name, ''), E'[[:cntrl:]\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]', '', 'g')), 120), '');
begin
  insert into public.coach_leads (coach_id, name, email, source, status, stage_id, created_at)
  values (p_coach, coalesce(v_name, left(split_part(p_email, '@', 1), 120)), p_email, 'tool', 'new',
          (select s.id from public.coach_lead_stages s where s.coach_id = p_coach and not s.is_won order by s.position, s.created_at limit 1),
          coalesce(p_at, now()))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public._tool_lead_make(uuid, text, text, timestamptz) from public, anon, authenticated, service_role;

-- The coach's own person with this email, as { profile_id | lead_id | person_id }, else null.
create or replace function public._tool_person_of(p_coach uuid, p_email text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object('profile_id', p.id) from public.client_profiles p
      where p.coach_id = p_coach and p.merged_into is null and lower(p.email) = lower(p_email) order by p.status = 'past', p.created_at limit 1),
    (select jsonb_build_object('lead_id', l.id) from public.coach_leads l
      where l.coach_id = p_coach and l.merged_into is null and l.won_profile_id is null and lower(l.email) = lower(p_email)
      order by l.cold_at is not null, l.created_at desc limit 1),
    (select jsonb_build_object('person_id', n.id) from public.network_people n
      where n.coach_id = p_coach and n.merged_into is null and lower(n.email) = lower(p_email) order by n.archived_at is not null, n.created_at limit 1));
$$;
revoke all on function public._tool_person_of(uuid, text) from public, anon, authenticated, service_role;

-- Someone typed as new: the coach's own client, lead or contact with that email, or a new lead (the owner's only).
-- Answers { profile_id | lead_id | person_id, made_lead }.
create or replace function public.tool_person_for(p_name text, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid := public.my_coach_id();
  v_email text := public._guest_email(p_email);
  v jsonb;
begin
  if v_coach is null or not public.is_coach() then
    raise exception 'Only a coach can send a tool.' using errcode = '42501';
  end if;
  if v_email is null then
    raise exception 'That email doesn''t look right. Check it and try again.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_name, '')), '') is null then
    raise exception 'Type their name to carry on.' using errcode = '22023';
  end if;
  v := public._tool_person_of(v_coach, v_email);
  if v is not null then
    return v || jsonb_build_object('made_lead', false);
  end if;
  if not public.is_owner() then
    raise exception 'Choose one of your clients. New people join the practice''s leads, which the owner keeps.' using errcode = '22023';
  end if;
  return jsonb_build_object('lead_id', public._tool_lead_make(v_coach, p_name, v_email), 'made_lead', true);
end;
$$;
revoke all on function public.tool_person_for(text, text) from public, anon, authenticated, service_role;
grant execute on function public.tool_person_for(text, text) to authenticated;

-- Whether the signed-in coach may send to this client, lead or contact: their own (the owner: anyone's). Exactly one.
create or replace function public._tool_person_ok(p_profile uuid, p_lead uuid, p_person uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when num_nonnulls(p_profile, p_lead, p_person) <> 1 then false
    when p_person is not null then exists (select 1 from public.network_people n where n.id = p_person and n.merged_into is null
                                            and (n.coach_id = public.my_coach_id() or public.is_owner()))
    else public._guest_link_person_ok(p_profile, p_lead) end;
$$;
revoke all on function public._tool_person_ok(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 3. a link for the person picked
create or replace function public.guest_link_send(p_tool text, p_profile uuid default null, p_lead uuid default null, p_person uuid default null,
                                                  p_name text default null, p_email text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_who jsonb := null;
  v_made boolean := false;
  v_profile uuid := p_profile;
  v_lead uuid := p_lead;
  v_person uuid := p_person;
  v_email text;
  v_name text;
  v_given text := public._guest_email(p_email);
  v jsonb;
begin
  if not public.is_coach() then
    raise exception 'Only a coach can send a tool.' using errcode = '42501';
  end if;
  -- Someone new: their own record first (or the one their email already has).
  if num_nonnulls(p_profile, p_lead, p_person) = 0 then
    v_who := public.tool_person_for(p_name, p_email);
    v_profile := (v_who ->> 'profile_id')::uuid;
    v_lead := (v_who ->> 'lead_id')::uuid;
    v_person := (v_who ->> 'person_id')::uuid;
    v_made := coalesce((v_who ->> 'made_lead')::boolean, false);
  end if;
  if not public._tool_person_ok(v_profile, v_lead, v_person) then
    raise exception 'That person isn''t one of yours.' using errcode = '42501';
  end if;
  -- The email is the person's own, from their record: never typed over it.
  if v_profile is not null then
    select p.email, p.name into v_email, v_name from public.client_profiles p where p.id = v_profile;
    if public._guest_email(v_email) is null then
      raise exception 'Add their email to their details first, then send the tool.' using errcode = '22023';
    end if;
  elsif v_lead is not null then
    select l.email, l.name into v_email, v_name from public.coach_leads l where l.id = v_lead;
    if public._guest_email(v_email) is null then
      if v_given is null then raise exception 'Type their email to carry on.' using errcode = '22023'; end if;
      update public.coach_leads set email = v_given, updated_at = now() where id = v_lead;
      v_email := v_given;
    end if;
  else
    select n.email, n.name into v_email, v_name from public.network_people n where n.id = v_person;
    if public._guest_email(v_email) is null then
      if v_given is null then raise exception 'Type their email to carry on.' using errcode = '22023'; end if;
      update public.network_people set email = v_given, updated_at = now() where id = v_person;
      v_email := v_given;
    end if;
  end if;
  -- 90 days, at most 50 a day, the kept copy and the email the link opens with (046's and 078's guest_link_create).
  v := public.guest_link_create(p_tool, v_email);
  update public.guest_links set profile_id = v_profile, lead_id = v_lead, network_person_id = v_person,
         for_name = nullif(left(split_part(btrim(coalesce(v_name, '')), ' ', 1), 60), '')
   where id = (v ->> 'link_id')::uuid;
  return v || jsonb_build_object('expires_at', (select expires_at from public.guest_links where id = (v ->> 'link_id')::uuid),
    'profile_id', v_profile, 'lead_id', v_lead, 'person_id', v_person, 'made_lead', v_made,
    'for_name', nullif(split_part(btrim(coalesce(v_name, '')), ' ', 1), ''));
end;
$$;
revoke all on function public.guest_link_send(text, uuid, uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.guest_link_send(text, uuid, uuid, uuid, text, text) to authenticated;

-- ---------------------------------------------------------------- 4. copy, emailed, and the coach's links
create or replace function public.guest_link_copy(p_link uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l public.guest_links;
begin
  if not public.is_coach() then
    raise exception 'Only a coach can copy a link.' using errcode = '42501';
  end if;
  select * into l from public.guest_links where id = p_link and coach_user_id = (select auth.uid());
  if l.id is null then
    raise exception 'That link isn''t yours.' using errcode = '42501';
  end if;
  if l.switched_off_at is not null or l.expires_at <= now() or l.link_token is null or l.link_code is null then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;
  return jsonb_build_object('ok', true, 'link_path', '/guest/' || l.link_token, 'code', l.link_code, 'for_email', l.for_email,
    'for_name', l.for_name, 'emailed_at', l.emailed_at,
    'tool', l.tool, 'tool_label', (select t.label from public.guest_tools t where t.tool = l.tool), 'expires_at', l.expires_at);
end;
$$;
revoke all on function public.guest_link_copy(uuid) from public, anon, authenticated, service_role;
grant execute on function public.guest_link_copy(uuid) to authenticated;

-- The server emailed the link (Email it): the coach's own open link only.
create or replace function public.guest_link_emailed(p_link uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_coach() then
    raise exception 'Only a coach can send a tool.' using errcode = '42501';
  end if;
  update public.guest_links set emailed_at = now()
   where id = p_link and coach_user_id = (select auth.uid()) and switched_off_at is null and expires_at > now();
  return found;
end;
$$;
revoke all on function public.guest_link_emailed(uuid) from public, anon, authenticated, service_role;
grant execute on function public.guest_link_emailed(uuid) to authenticated;

-- 078's three-argument version gives way to this one (p_person added), so a call is never ambiguous.
drop function if exists public.coach_guest_links(uuid, uuid, integer);
create or replace function public.coach_guest_links(p_profile uuid default null, p_lead uuid default null, p_limit integer default 100, p_person uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_owner boolean;
begin
  if not public.is_coach() then
    raise exception 'Only a coach has tools sent.' using errcode = '42501';
  end if;
  if (p_profile is not null or p_lead is not null or p_person is not null) and not public._tool_person_ok(p_profile, p_lead, p_person) then
    raise exception 'That person isn''t one of yours.' using errcode = '42501';
  end if;
  v_owner := public.is_owner();
  return coalesce((
    select jsonb_agg(r order by r ->> 'created_at' desc, r ->> 'link_id' desc)
      from (
        select jsonb_build_object(
          'link_id', l.id, 'tool', l.tool, 'tool_label', t.label,
          'for_email', l.for_email, 'for_name', l.for_name, 'profile_id', l.profile_id, 'lead_id', l.lead_id, 'person_id', l.network_person_id,
          'created_at', l.created_at, 'expires_at', l.expires_at, 'ended_at', l.switched_off_at, 'emailed_at', l.emailed_at,
          'first_used_at', l.first_used_at, 'finished_at', l.finished_at, 'shared', l.shared_with_coach,
          'open', l.switched_off_at is null and l.expires_at > now(),
          'can_copy', l.switched_off_at is null and l.expires_at > now() and l.link_token is not null and l.coach_user_id = (select auth.uid()),
          'mine', l.coach_user_id = (select auth.uid()),
          'coach_first_name', public._coach_first_name(l.coach_user_id)) as r
          from public.guest_links l
          join public.guest_tools t on t.tool = l.tool
         where (l.coach_user_id = (select auth.uid()) or v_owner)
           -- A client's own links, and those sent while they were a lead (won_profile_id), so they follow them.
           and (p_profile is null or l.profile_id = p_profile
                or exists (select 1 from public.coach_leads cl where cl.id = l.lead_id and cl.won_profile_id = p_profile))
           and (p_lead is null or l.lead_id = p_lead)
           -- A contact's own links, and those sent to a lead made from them.
           and (p_person is null or l.network_person_id = p_person
                or exists (select 1 from public.coach_leads cl where cl.id = l.lead_id and cl.network_person_id = p_person))
         order by l.created_at desc, l.id desc
         limit least(greatest(coalesce(p_limit, 100), 1), 300)
      ) x
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.coach_guest_links(uuid, uuid, integer, uuid) from public, anon, authenticated, service_role;
grant execute on function public.coach_guest_links(uuid, uuid, integer, uuid) to authenticated;

-- ---------------------------------------------------------------- 5. existing guests become people
-- Every link with an email and no person, one person per coach and email: the coach's own client, lead or contact
-- with that email, else one new lead ("Sent a tool"), dated by the first link sent. A link with no email (035's
-- "anyone with the link") stays as it is. Nothing else about a link changes.
create or replace function public._guest_links_to_people()
returns integer
language plpgsql
security definer
set search_path = ''
as $m$
declare
  g record;
  v_who jsonb;
  v_moved integer := 0;
  v_n integer;
begin
  for g in
    select c.id as coach_id, lower(l.for_email) as email, min(l.created_at) as first_at,
           (array_agg(l.for_name order by l.created_at) filter (where l.for_name is not null))[1] as name
      from public.guest_links l
      join public.coaches c on c.user_id = l.coach_user_id
     where l.for_email is not null and l.profile_id is null and l.lead_id is null and l.network_person_id is null
       and public._guest_email(l.for_email) is not null
     group by c.id, lower(l.for_email)
  loop
    v_who := public._tool_person_of(g.coach_id, g.email);
    if v_who is null then
      v_who := jsonb_build_object('lead_id', public._tool_lead_make(g.coach_id, g.name, g.email, g.first_at));
    end if;
    update public.guest_links l
       set profile_id = (v_who ->> 'profile_id')::uuid, lead_id = (v_who ->> 'lead_id')::uuid, network_person_id = (v_who ->> 'person_id')::uuid
     where lower(l.for_email) = g.email and l.profile_id is null and l.lead_id is null and l.network_person_id is null
       and l.coach_user_id = (select c.user_id from public.coaches c where c.id = g.coach_id);
    get diagnostics v_n = row_count;
    v_moved := v_moved + v_n;
  end loop;
  return v_moved;
end;
$m$;
revoke all on function public._guest_links_to_people() from public, anon, authenticated, service_role;
select public._guest_links_to_people();

select public.record_migration(116, '116_send_a_tool_to_people');

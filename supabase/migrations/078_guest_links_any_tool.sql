-- =============================================================================
-- 078: guest links for any tool, from the coach portal (the Friday pack, part 3; Tim, 1 Dec 2026).
--
-- A coach sends a tool to one person: on a client's or a lead's page ("Send a tool"), or from Guests. A link follows the
-- one-click links' rules (coach-portal.md rule 52): one link, one person (their email), one tool, a long random address
-- (64 hex characters), 90 days, Copy link on every row while it's open, and End this link.
--
--   1. guest_links gains profile_id or lead_id (whose page sent it), for_name (their first name, for the coach's
--      lists), and link_token and link_code: the link's own address and access code, kept so the coach can copy them
--      again while the link is open (as 073 keeps a one-click link's token), readable only through guest_link_copy by
--      the coach who made it, and cleared when the link ends. New links last 90 days.
--   2. guest_link_make(tool, email, name, profile, lead): 046's guest_link_create(tool, email) for a client or lead of
--      the coach's own (the owner: any; never a merged one). guest_link_copy(link) and guest_link_end(link). 035's
--      guest_link_create(tool) and guest_link_switch_off are made again, so every way of making or ending a link has
--      the 90 days, the limit of 50 a day per coach, and the kept copy (cleared at the end; a link that runs out is
--      never copied).
--   3. coach_guest_links(profile, lead): the coach's links (the owner: everyone's), newest first, with where each stands.
--   4. The tool list: the Performance Plan is named the Individual Performance Plan; Prepare for a difficult
--      conversation is switched off until its guest page is built (Part 4).
--
-- Additive and safe to run twice. Needs 035, 044, 046, 049 (coaches), 051 (coach_leads), 054 (is_coach with the code).
-- Tests: supabase/078_guest_links_any_tool_test.sql and supabase/078_guest_links_any_tool_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.guest_link_create(text,text)') is null or to_regclass('public.coach_leads') is null
     or to_regprocedure('public.my_coach_id()') is null or to_regprocedure('public.guest_link_switch_off(uuid)') is null then
    raise exception '078 needs 035, 044, 046, 049, 051 and 054 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the link's person and its copy
alter table public.guest_links add column if not exists profile_id uuid references public.client_profiles (id) on delete set null;
alter table public.guest_links add column if not exists lead_id uuid references public.coach_leads (id) on delete set null;
alter table public.guest_links add column if not exists for_name text;
alter table public.guest_links add column if not exists link_token text;
alter table public.guest_links add column if not exists link_code text;
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.guest_links'::regclass and conname = 'guest_links_078_shapes') then
    alter table public.guest_links add constraint guest_links_078_shapes check (
      (for_name is null or char_length(for_name) between 1 and 60)
      and (link_token is null or link_token ~ '^[0-9a-f]{64}$')
      and (link_code is null or link_code ~ '^[A-Z2-9]{6}$')
      and (profile_id is null or lead_id is null));
  end if;
end
$$;
alter table public.guest_links alter column expires_at set default now() + interval '90 days';
create index if not exists guest_links_profile_idx on public.guest_links (profile_id) where profile_id is not null;
create index if not exists guest_links_lead_idx on public.guest_links (lead_id) where lead_id is not null;
comment on column public.guest_links.link_token is
  '078: the link''s own address, kept (as 073 keeps a one-click link''s) so its coach can copy it again while it is open; read only through guest_link_copy, cleared when the link ends.';
comment on column public.guest_links.link_code is
  '078: the access code, kept beside link_token for the coach''s Copy link (the coach was given it anyway); cleared when the link ends.';

-- ---------------------------------------------------------------- 4. the tools
update public.guest_tools set label = 'Individual Performance Plan' where tool = 'performance-plan';
update public.guest_tools set active = false where tool = 'prepare-conversation';

-- ---------------------------------------------------------------- 2. making, copying and ending a link
-- 035's guest_link_create(tool), made again with what every link now has, whichever way it is made (the break-it
-- tester: 035's and 046's functions were still open, so the limit and the copy are kept here, where every path meets
-- them): 90 days, at most 50 a day per coach (one make at a time), and the link's own address and code kept for Copy link.
create or replace function public.guest_link_create(p_tool text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- no 0 O 1 I L
  v_tool   public.guest_tools;
  v_token  text := public._guest_random_key();
  v_code   text := '';
  v_byte   integer;
  v_link   public.guest_links;
begin
  if not public.is_coach() then
    raise exception 'Only a coach can make a guest link.' using errcode = '42501';
  end if;
  select * into v_tool from public.guest_tools where tool = p_tool and active;
  if v_tool.tool is null then
    raise exception 'That tool can''t be used with a guest link yet.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('guest_link_make:' || (select auth.uid())::text, 78));
  if (select count(*) from public.guest_links where coach_user_id = (select auth.uid()) and created_at > now() - interval '1 day') >= 50 then
    raise exception 'That''s as many links as can be made today. Try again tomorrow.' using errcode = '22023';
  end if;
  while char_length(v_code) < 6 loop
    v_byte := get_byte(extensions.gen_random_bytes(1), 0);
    if v_byte < 248 then -- 31 * 8: unbiased
      v_code := v_code || substr(v_alphabet, (v_byte % 31) + 1, 1);
    end if;
  end loop;
  insert into public.guest_links (tool, coach_user_id, token_hash, code_hash, expires_at, link_token, link_code)
  values (v_tool.tool, (select auth.uid()), public._guest_hash(v_token), extensions.crypt(v_code, extensions.gen_salt('bf')),
          now() + interval '90 days', v_token, v_code)
  returning * into v_link;
  return jsonb_build_object(
    'link_id', v_link.id,
    'tool', v_tool.tool,
    'tool_label', v_tool.label,
    'link_path', '/guest/' || v_token,
    'code', v_code,
    'expires_at', v_link.expires_at
  );
end;
$$;

-- 035's switch-off, made again so the kept address and code go with it, whichever way a link is ended.
create or replace function public.guest_link_switch_off(p_link uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.guest_links set switched_off_at = coalesce(switched_off_at, now()), link_token = null, link_code = null
   where id = p_link and (coach_user_id = (select auth.uid()) or public.is_owner());
  if not found then
    raise exception 'That link isn''t yours.' using errcode = '42501';
  end if;
  return true;
end;
$$;

-- Whether the signed-in coach may send to this client or lead: their own (the owner: anyone's).
create or replace function public._guest_link_person_ok(p_profile uuid, p_lead uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_profile is not null and p_lead is not null then false
    when p_profile is not null then exists (select 1 from public.client_profiles p where p.id = p_profile and p.merged_into is null
                                             and (p.coach_id = public.my_coach_id() or public.is_owner()))
    when p_lead is not null then exists (select 1 from public.coach_leads l where l.id = p_lead and l.merged_into is null
                                          and (l.coach_id = public.my_coach_id() or public.is_owner()))
    else true end;
$$;
revoke all on function public._guest_link_person_ok(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.guest_link_make(p_tool text, p_email text, p_name text default null,
                                                  p_profile uuid default null, p_lead uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v jsonb;
  v_name text := nullif(left(btrim(regexp_replace(coalesce(p_name, ''), E'[[:cntrl:]\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]', '', 'g')), 60), '');
begin
  if not public.is_coach() then
    raise exception 'Only a coach can send a tool.' using errcode = '42501';
  end if;
  if not public._guest_link_person_ok(p_profile, p_lead) then
    raise exception 'That person isn''t one of yours.' using errcode = '42501';
  end if;
  -- 90 days, at most 50 a day and the kept copy come with every link (guest_link_create above).
  v := public.guest_link_create(p_tool, p_email);
  update public.guest_links set profile_id = p_profile, lead_id = p_lead, for_name = v_name where id = (v ->> 'link_id')::uuid;
  return v || jsonb_build_object('expires_at', (select expires_at from public.guest_links where id = (v ->> 'link_id')::uuid));
end;
$$;
revoke all on function public.guest_link_make(text, text, text, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.guest_link_make(text, text, text, uuid, uuid) to authenticated;

-- Copy link: the address and the code again, for the coach who made the link, while it is open. The email it was made
-- for comes back too, so the copied words can carry it (?email=), as the link page fills it in.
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
    'tool', l.tool, 'tool_label', (select t.label from public.guest_tools t where t.tool = l.tool), 'expires_at', l.expires_at);
end;
$$;
revoke all on function public.guest_link_copy(uuid) from public, anon, authenticated, service_role;
grant execute on function public.guest_link_copy(uuid) to authenticated;

-- End this link: 035's switch-off (the coach's own, or the owner), and its copy is forgotten.
create or replace function public.guest_link_end(p_link uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_coach() then
    raise exception 'Only a coach can end a link.' using errcode = '42501';
  end if;
  return public.guest_link_switch_off(p_link); -- which forgets the kept address and code too
end;
$$;
revoke all on function public.guest_link_end(uuid) from public, anon, authenticated, service_role;
grant execute on function public.guest_link_end(uuid) to authenticated;

-- ---------------------------------------------------------------- 3. the coach's links, with where each stands
create or replace function public.coach_guest_links(p_profile uuid default null, p_lead uuid default null, p_limit integer default 100)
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
    raise exception 'Only a coach has guest links.' using errcode = '42501';
  end if;
  if (p_profile is not null or p_lead is not null) and not public._guest_link_person_ok(p_profile, p_lead) then
    raise exception 'That person isn''t one of yours.' using errcode = '42501';
  end if;
  v_owner := public.is_owner();
  return coalesce((
    select jsonb_agg(r order by r ->> 'created_at' desc, r ->> 'link_id' desc)
      from (
        select jsonb_build_object(
          'link_id', l.id, 'tool', l.tool, 'tool_label', t.label,
          'for_email', l.for_email, 'for_name', l.for_name, 'profile_id', l.profile_id, 'lead_id', l.lead_id,
          'created_at', l.created_at, 'expires_at', l.expires_at, 'ended_at', l.switched_off_at,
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
         order by l.created_at desc, l.id desc
         limit least(greatest(coalesce(p_limit, 100), 1), 300)
      ) x
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.coach_guest_links(uuid, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.coach_guest_links(uuid, uuid, integer) to authenticated;

select public.record_migration(78, '078_guest_links_any_tool');

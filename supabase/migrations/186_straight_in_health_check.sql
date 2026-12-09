-- 186: the outside Health Check straight in from the coach's standing link, links for a client, and saved results
-- on the person's page (NEXT.md 9 Dec 17:55, points 1, 2 and 5; cycle 30, straight).
--
-- 175 gave each coach one standing link per guest tool. This adds:
--   * the Strategic Alignment Health Check ('health-check') as a fourth standing link: /t/<token> opens its first
--     question with no email and no code; nothing reaches the database until Save at the end, as 175's tools;
--   * who sees it (health-check.md rule 12): the guest chooses at the end, You and Tim by default
--     (tool_link_saves.shared_with_coach); with Only you the coach's lists say only that it was saved, never the
--     answers, and the coach gets no results email. tool_link_save takes the choice, tool_link_set_sharing changes it;
--   * the coach's results email, once, while it's shared (tool_link_coach_take, service role only, live site only:
--     api/_routes/guest-copy.js), and the guest's return email carries the results PDF (the server reads the answers
--     from tool_link_outbox_take, which now also answers the tool and, for a Health Check, its answers);
--   * "For a client" (17:55 point 2): a standing link of the coach's for one of their clients and one tool
--     (coach_tool_link_for), so what's saved through it lands on that client's page (tool_link_saves.client_id);
--   * the coach reads saved work by client (coach_tool_saves' p_client: saved through their link, or with their email)
--     and one at a time (coach_tool_save), the answers only when shared;
--   * tool_link_claim moves a saved Health Check into the account as an inside version (044's alignment_claim's shape).
--
-- Safe to run twice. Needs 175.

-- ---- the tables ----
alter table public.coach_tool_links drop constraint if exists coach_tool_links_tool_check;
alter table public.coach_tool_links add constraint coach_tool_links_tool_check
  check (tool in ('grow', 'give-feedback', 'prepare-conversation', 'health-check'));
alter table public.coach_tool_links add column if not exists client_id uuid references public.client_profiles(id) on delete cascade;
-- One standing link per coach per tool, and one per coach per tool per client.
alter table public.coach_tool_links drop constraint if exists coach_tool_links_coach_id_tool_key;
create unique index if not exists coach_tool_links_one on public.coach_tool_links (coach_id, tool) where client_id is null;
create unique index if not exists coach_tool_links_one_client on public.coach_tool_links (coach_id, tool, client_id) where client_id is not null;

alter table public.tool_link_saves add column if not exists shared_with_coach boolean not null default true;
alter table public.tool_link_saves add column if not exists client_id uuid references public.client_profiles(id) on delete set null;
alter table public.tool_link_saves add column if not exists coach_told_at timestamptz;
create index if not exists tool_link_saves_client on public.tool_link_saves (client_id, created_at desc) where client_id is not null;

create or replace function public._tool_link_label(p_tool text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_tool when 'grow' then 'Get unstuck' when 'give-feedback' then 'Give difficult feedback'
    when 'prepare-conversation' then 'Prepare for a difficult conversation'
    when 'health-check' then 'Strategic Alignment Health Check' else null end;
$$;
revoke all on function public._tool_link_label(text) from public, anon, authenticated;

-- ---- the coach's standing links: four now, the same order as the Tools page ----
create or replace function public.coach_tool_links()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid := public.my_coach_id();
  v_tools text[] := array['grow', 'give-feedback', 'prepare-conversation', 'health-check'];
  t text;
begin
  if v_coach is null then
    raise exception 'Only a coach has tool links.' using errcode = '42501';
  end if;
  foreach t in array v_tools loop
    if not exists (select 1 from public.coach_tool_links l where l.coach_id = v_coach and l.tool = t and l.client_id is null) then
      insert into public.coach_tool_links (coach_id, tool, token)
      values (v_coach, t, encode(extensions.gen_random_bytes(32), 'hex'))
      on conflict do nothing;
    end if;
  end loop;
  return coalesce((select jsonb_agg(jsonb_build_object('tool', l.tool, 'tool_label', public._tool_link_label(l.tool),
      'link_path', '/t/' || l.token) order by array_position(v_tools, l.tool))
    from public.coach_tool_links l where l.coach_id = v_coach and l.client_id is null), '[]'::jsonb);
end;
$$;
revoke all on function public.coach_tool_links() from public, anon, authenticated, service_role;
grant execute on function public.coach_tool_links() to authenticated;

-- "For a client": the coach's standing link for one tool and one client of theirs (the owner: any client), made the
-- first time it's asked for and the same after. What's saved through it lands on that client's page.
create or replace function public.coach_tool_link_for(p_client uuid, p_tool text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid := public.my_coach_id();
  v_token text;
begin
  if v_coach is null then
    raise exception 'Only a coach has tool links.' using errcode = '42501';
  end if;
  if public._tool_link_label(p_tool) is null then
    return jsonb_build_object('ok', false, 'error', 'tool');
  end if;
  if not exists (select 1 from public.client_profiles p where p.id = p_client
                  and (p.coach_id = v_coach or public.my_owner_coach_id() is not null)) then
    return jsonb_build_object('ok', false, 'error', 'client');
  end if;
  select l.token into v_token from public.coach_tool_links l where l.coach_id = v_coach and l.tool = p_tool and l.client_id = p_client;
  if v_token is null then
    v_token := encode(extensions.gen_random_bytes(32), 'hex');
    insert into public.coach_tool_links (coach_id, tool, token, client_id) values (v_coach, p_tool, v_token, p_client)
    on conflict do nothing;
    select l.token into v_token from public.coach_tool_links l where l.coach_id = v_coach and l.tool = p_tool and l.client_id = p_client;
  end if;
  return jsonb_build_object('ok', true, 'tool', p_tool, 'tool_label', public._tool_link_label(p_tool), 'link_path', '/t/' || v_token);
end;
$$;
revoke all on function public.coach_tool_link_for(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.coach_tool_link_for(uuid, text) to authenticated;

-- ---- saving at the end: who sees it, and the client the link was for ----
drop function if exists public.tool_link_save(text, text, text, jsonb, text);
create or replace function public.tool_link_save(p_token text, p_email text, p_title text, p_form jsonb, p_view text default null, p_shared boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.coach_tool_links;
  v_email text := public._guest_email(p_email);
  v_view text;
  v_id uuid;
  v_form jsonb := coalesce(p_form, '{}'::jsonb);
  v_shared boolean := coalesce(p_shared, true);
begin
  select l2.* into l from public.coach_tool_links l2 join public.coaches c on c.id = l2.coach_id
   where coalesce(p_token, '') ~ '^[0-9a-f]{64}$' and l2.token = p_token and c.active;
  if l.id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if v_email is null then
    return jsonb_build_object('ok', false, 'error', 'email');
  end if;
  if jsonb_typeof(v_form) <> 'object' or octet_length(v_form::text) > 200000 then
    return jsonb_build_object('ok', false, 'error', 'too_long');
  end if;
  if p_view is not null then
    update public.tool_link_saves s set email = v_email, title = left(nullif(btrim(coalesce(p_title, '')), ''), 300),
           form_data = v_form, shared_with_coach = v_shared, updated_at = now()
     where s.view_hash = public._tool_link_hash(p_view) and s.link_id = l.id and s.claimed_by is null
     returning s.id into v_id;
    if v_id is not null then
      perform public._tool_link_queue_return(v_id);
      return jsonb_build_object('ok', true, 'save_id', v_id, 'view', p_view, 'shared', v_shared,
        'has_account', exists (select 1 from auth.users u where lower(btrim(u.email)) = v_email));
    end if;
  end if;
  -- At most 20 saves an email in a day, so the outbox can't be used to send a stranger mail.
  if (select count(*) from public.tool_link_saves s where s.email = v_email and s.created_at > now() - interval '1 day') >= 20 then
    return jsonb_build_object('ok', false, 'error', 'limit');
  end if;
  v_view := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.tool_link_saves (link_id, coach_id, tool, email, title, form_data, view_hash, shared_with_coach, client_id)
  values (l.id, l.coach_id, l.tool, v_email, left(nullif(btrim(coalesce(p_title, '')), ''), 300), v_form,
          public._tool_link_hash(v_view), v_shared, l.client_id)
  returning id into v_id;
  perform public._tool_link_queue_return(v_id);
  return jsonb_build_object('ok', true, 'save_id', v_id, 'view', v_view, 'shared', v_shared,
    'has_account', exists (select 1 from auth.users u where lower(btrim(u.email)) = v_email));
end;
$$;
revoke all on function public.tool_link_save(text, text, text, jsonb, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_save(text, text, text, jsonb, text, boolean) to anon, authenticated;

-- The eye after saving (rule 12): the browser holding the key switches who sees it, at once. Answers whether the
-- coach's results email is still to go (switched back to You and Tim, never sent before), so the page asks for it.
create or replace function public.tool_link_set_sharing(p_view text, p_shared boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.tool_link_saves;
begin
  update public.tool_link_saves set shared_with_coach = coalesce(p_shared, true), updated_at = now()
   where view_hash = public._tool_link_hash(p_view) and claimed_by is null
   returning * into s;
  if s.id is null then
    return jsonb_build_object('ok', false, 'error', 'gone');
  end if;
  return jsonb_build_object('ok', true, 'shared', s.shared_with_coach,
    'tell', s.shared_with_coach and s.coach_told_at is null and s.tool = 'health-check');
end;
$$;
revoke all on function public.tool_link_set_sharing(text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_set_sharing(text, boolean) to anon, authenticated;

create or replace function public._tool_link_view(s public.tool_link_saves, p_view text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('ok', true, 'save_id', s.id, 'view', p_view, 'tool', s.tool, 'tool_label', public._tool_link_label(s.tool),
    'title', s.title, 'form_data', s.form_data, 'email', s.email, 'shared', s.shared_with_coach,
    'coach_name', (select nullif(btrim(c.display_first_name), '') from public.coaches c where c.id = s.coach_id),
    'token', (select l.token from public.coach_tool_links l where l.id = s.link_id),
    'has_account', exists (select 1 from auth.users u where lower(btrim(u.email)) = s.email));
$$;
revoke all on function public._tool_link_view(public.tool_link_saves, text) from public, anon, authenticated, service_role;

-- The server takes the waiting return email: now with the tool, the save's id, and a Health Check's answers and the
-- day it was saved, so the email carries the results PDF (rule 22).
create or replace function public.tool_link_outbox_take(p_view text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.tool_link_emails;
  s public.tool_link_saves;
begin
  select * into s from public.tool_link_saves where view_hash = public._tool_link_hash(p_view);
  if s.id is null then
    return jsonb_build_object('ok', false);
  end if;
  select * into e from public.tool_link_emails where save_id = s.id and taken_at is null order by created_at desc limit 1;
  if e.id is null then
    return jsonb_build_object('ok', false);
  end if;
  update public.tool_link_emails set taken_at = now(), link_path = null where id = e.id;
  return jsonb_build_object('ok', true, 'email', e.email, 'link_path', e.link_path, 'tool', s.tool,
    'tool_label', public._tool_link_label(s.tool),
    'coach_name', (select nullif(btrim(c.display_first_name), '') from public.coaches c where c.id = s.coach_id),
    'form_data', case when s.tool = 'health-check' then s.form_data else null end,
    'saved_at', s.updated_at);
end;
$$;
revoke all on function public.tool_link_outbox_take(text) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_outbox_take(text) to service_role;

-- The coach's results email for a saved Health Check, once, only while it's shared (rule 12): the coach's sign-in
-- email, the person's email and the answers. Taken by the server for a browser holding the save's key.
create or replace function public.tool_link_coach_take(p_view text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.tool_link_saves;
begin
  select * into s from public.tool_link_saves where view_hash = public._tool_link_hash(p_view);
  if s.id is null or s.tool <> 'health-check' or not s.shared_with_coach or s.coach_told_at is not null then
    return jsonb_build_object('ok', false);
  end if;
  update public.tool_link_saves set coach_told_at = now() where id = s.id;
  return jsonb_build_object('ok', true, 'save_id', s.id, 'respondent_email', s.email, 'form_data', s.form_data,
    'saved_at', s.updated_at,
    'coach_email', (select u.email from public.coaches c join auth.users u on u.id = c.user_id where c.id = s.coach_id and c.active),
    'client_name', (select nullif(btrim(p.name), '') from public.client_profiles p where p.id = s.client_id));
end;
$$;
revoke all on function public.tool_link_coach_take(text) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_coach_take(text) to service_role;

-- A coach email that didn't go is tried again on the next ask.
create or replace function public.tool_link_coach_untold(p_save uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.tool_link_saves set coach_told_at = null where id = p_save;
$$;
revoke all on function public.tool_link_coach_untold(uuid) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_coach_untold(uuid) to service_role;

-- ---- what the coach sees ----
create or replace function public._tool_save_row(s public.tool_link_saves)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', s.id, 'tool', s.tool, 'tool_label', public._tool_link_label(s.tool), 'email', s.email,
    'title', case when s.shared_with_coach then s.title else null end,
    'form_data', case when s.shared_with_coach then s.form_data else null end,
    'shared', s.shared_with_coach, 'client_id', s.client_id,
    'client_name', (select nullif(btrim(p.name), '') from public.client_profiles p where p.id = s.client_id),
    'created_at', s.created_at, 'updated_at', s.updated_at, 'claimed', s.claimed_by is not null);
$$;
revoke all on function public._tool_save_row(public.tool_link_saves) from public, anon, authenticated, service_role;

drop function if exists public.coach_tool_saves(text, int);
create or replace function public.coach_tool_saves(p_email text default null, p_limit int default 50, p_client uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_coach uuid := public.my_coach_id();
  v_owner boolean := public.my_owner_coach_id() is not null;
  v_client_email text;
begin
  if v_coach is null then
    raise exception 'Only a coach can see saved tools.' using errcode = '42501';
  end if;
  if p_client is not null then
    select public._guest_email(p.email) into v_client_email from public.client_profiles p where p.id = p_client;
  end if;
  return coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
    select public._tool_save_row(s) as x
    from public.tool_link_saves s
    where (s.coach_id = v_coach or v_owner)
      and (p_email is null or s.email = public._guest_email(p_email))
      and (p_client is null or s.client_id = p_client or (v_client_email is not null and s.email = v_client_email))
    order by s.created_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 200))
  ) q), '[]'::jsonb);
end;
$$;
revoke all on function public.coach_tool_saves(text, int, uuid) from public, anon, authenticated, service_role;
grant execute on function public.coach_tool_saves(text, int, uuid) to authenticated;

create or replace function public.coach_tool_save(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_coach uuid := public.my_coach_id();
  v_owner boolean := public.my_owner_coach_id() is not null;
  s public.tool_link_saves;
begin
  if v_coach is null then
    raise exception 'Only a coach can see saved tools.' using errcode = '42501';
  end if;
  select * into s from public.tool_link_saves where id = p_id and (coach_id = v_coach or v_owner);
  if s.id is null then
    return jsonb_build_object('ok', false, 'error', 'gone');
  end if;
  return public._tool_save_row(s) || jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.coach_tool_save(uuid) from public, anon, authenticated, service_role;
grant execute on function public.coach_tool_save(uuid) to authenticated;

-- ---- signed in with the same confirmed email: the work moves into the account ----
create or replace function public.tool_link_claim()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_email text;
  s record;
  v_id uuid;
  v_team text;
  v_name text := 'My team';
  v_data jsonb;
  n int := 0;
begin
  if v_user is null then
    return 0;
  end if;
  select lower(btrim(u.email)) into v_email from auth.users u where u.id = v_user and u.email_confirmed_at is not null;
  if v_email is null then
    return 0;
  end if;
  for s in select * from public.tool_link_saves where email = v_email and claimed_by is null loop
    if s.tool = 'health-check' then
      -- As 044's alignment_claim: a version of the account's own team named "My team", or a new one.
      v_team := null;
      select d.form_data -> 'team' ->> 'id' into v_team from public.decisions d
       where d.user_id = v_user and d.tool_type = 'strategic-alignment' and d.form_data ->> 'shape' = '2'
         and lower(btrim(d.form_data -> 'team' ->> 'name')) = lower(v_name) and coalesce(d.form_data -> 'team' ->> 'id', '') <> ''
       order by d.updated_at desc nulls last limit 1;
      v_team := coalesce(v_team, gen_random_uuid()::text);
      v_data := case when jsonb_typeof(s.form_data) = 'object' then s.form_data else '{}'::jsonb end;
      if not (v_data ? 'completedAt') then
        v_data := v_data || jsonb_build_object('completedAt', to_char(s.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
      end if;
      insert into public.decisions (user_id, tool_type, title, form_data, status, draft)
      values (v_user, 'strategic-alignment', v_name, jsonb_build_object(
          'shape', 2, 'team', jsonb_build_object('id', v_team, 'name', v_name),
          'date', to_char(s.updated_at at time zone 'UTC', 'YYYY-MM-DD'), 'made', 'team', 'from', null,
          'data', v_data, 'step', null, 'shared_with_coach', s.shared_with_coach,
          'from_outside', jsonb_build_object('at', to_char(s.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))),
        'completed', false)
      returning id into v_id;
    else
      insert into public.decisions (user_id, tool_type, title, form_data, status, draft)
      values (v_user, case s.tool when 'grow' then 'grow' when 'give-feedback' then 'tough-conversation' else 'difficult-conversation' end,
        coalesce(s.title, public._tool_link_label(s.tool)), s.form_data, 'completed', false)
      returning id into v_id;
    end if;
    update public.tool_link_saves set claimed_by = v_user, claimed_decision = v_id, view_hash = null, return_hash = null
     where id = s.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.tool_link_claim() from public, anon, authenticated, service_role;
grant execute on function public.tool_link_claim() to authenticated;

select public.record_migration(186, '186_straight_in_health_check');

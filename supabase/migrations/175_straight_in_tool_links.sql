-- 175: tools open straight in from one link (NEXT.md 9 Dec 17:55, Tim's Need; cycle 29, guest).
--
-- Each coach has ONE standing link per guest tool (Calendly's own-link model), made the first time their Tools page
-- asks for it, so nothing has to be made before a call. The link (/t/<64 hex>) opens the tool's first question with no
-- sign-in, no code and no email. Each opening is a fresh private copy kept only in that browser (7 days, then deleted
-- by the page); nothing reaches the database until the person saves at the end with their email.
--
-- Saving (tool_link_save) keeps the work in tool_link_saves, theirs and their coach's (as 27 Oct), and queues an email
-- with a one-time link back to it (tool_link_emails, the outbox). The server sends it from the live site only
-- (api/_routes/guest-copy.js kind 'return', which takes the row with tool_link_outbox_take); a stand-in or preview
-- only records it. The one-time link (/t/back/<64 hex>) opens once (tool_link_return), hands that browser a key of its
-- own to keep editing or delete, and a used link can ask for a new one, which goes only to the email on file.
-- An email that already has an account can sign in and keep it with their other work (tool_link_claim moves it into
-- decisions, as the tool's own row).
--
-- Safe to run twice. Tables are closed to everyone; every reach is through the checked functions below.

create table if not exists public.coach_tool_links (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches(id) on delete cascade,
  tool text not null check (tool in ('grow', 'give-feedback', 'prepare-conversation')),
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  unique (coach_id, tool)
);
alter table public.coach_tool_links enable row level security;
revoke all on table public.coach_tool_links from public, anon, authenticated;

create table if not exists public.tool_link_saves (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.coach_tool_links(id) on delete cascade,
  coach_id uuid not null references public.coaches(id) on delete cascade,
  tool text not null,
  email text not null,
  title text check (title is null or char_length(title) <= 300),
  form_data jsonb not null default '{}'::jsonb check (octet_length(form_data::text) <= 200000),
  view_hash text,
  return_hash text,
  used_hash text,
  return_expires_at timestamptz,
  claimed_by uuid,
  claimed_decision uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tool_link_saves_coach on public.tool_link_saves (coach_id, created_at desc);
create index if not exists tool_link_saves_email on public.tool_link_saves (email);
create index if not exists tool_link_saves_view on public.tool_link_saves (view_hash);
create index if not exists tool_link_saves_return on public.tool_link_saves (return_hash);
create index if not exists tool_link_saves_used on public.tool_link_saves (used_hash);
alter table public.tool_link_saves enable row level security;
revoke all on table public.tool_link_saves from public, anon, authenticated;

-- The outbox: one row per return link to email. link_path is cleared once the server has taken it.
create table if not exists public.tool_link_emails (
  id uuid primary key default gen_random_uuid(),
  save_id uuid not null references public.tool_link_saves(id) on delete cascade,
  email text not null,
  link_path text,
  created_at timestamptz not null default now(),
  taken_at timestamptz
);
create index if not exists tool_link_emails_save on public.tool_link_emails (save_id, created_at desc);
alter table public.tool_link_emails enable row level security;
revoke all on table public.tool_link_emails from public, anon, authenticated;

create or replace function public._tool_link_hash(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when coalesce(p, '') ~ '^[0-9a-f]{64}$' then encode(extensions.digest(p, 'sha256'), 'hex') else null end;
$$;
revoke all on function public._tool_link_hash(text) from public, anon, authenticated;

create or replace function public._tool_link_label(p_tool text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_tool when 'grow' then 'Get unstuck' when 'give-feedback' then 'Give difficult feedback'
    when 'prepare-conversation' then 'Prepare for a difficult conversation' else null end;
$$;
revoke all on function public._tool_link_label(text) from public, anon, authenticated;

-- The coach's standing links, one per tool, made the first time they're asked for.
create or replace function public.coach_tool_links()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid := public.my_coach_id();
  t text;
begin
  if v_coach is null then
    raise exception 'Only a coach has tool links.' using errcode = '42501';
  end if;
  foreach t in array array['grow', 'give-feedback', 'prepare-conversation'] loop
    insert into public.coach_tool_links (coach_id, tool, token)
    values (v_coach, t, encode(extensions.gen_random_bytes(32), 'hex'))
    on conflict (coach_id, tool) do nothing;
  end loop;
  return coalesce((select jsonb_agg(jsonb_build_object('tool', l.tool, 'tool_label', public._tool_link_label(l.tool),
      'link_path', '/t/' || l.token) order by array_position(array['grow', 'give-feedback', 'prepare-conversation'], l.tool))
    from public.coach_tool_links l where l.coach_id = v_coach), '[]'::jsonb);
end;
$$;
revoke all on function public.coach_tool_links() from public, anon, authenticated, service_role;
grant execute on function public.coach_tool_links() to authenticated;

-- What the page needs to open the tool: which tool, and the coach's first name. Nothing else.
create or replace function public.tool_link_info(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object('ok', true, 'tool', l.tool, 'tool_label', public._tool_link_label(l.tool),
      'coach_name', nullif(btrim(c.display_first_name), ''))
    from public.coach_tool_links l join public.coaches c on c.id = l.coach_id
    where coalesce(p_token, '') ~ '^[0-9a-f]{64}$' and l.token = p_token and c.active
  ), jsonb_build_object('ok', false, 'error', 'invalid'));
$$;
revoke all on function public.tool_link_info(text) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_info(text) to anon, authenticated;

-- A new return link for a save: a 64-hex token, its hash kept, the plain path queued for the server to email.
create or replace function public._tool_link_queue_return(p_save uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_email text;
begin
  update public.tool_link_saves set return_hash = public._tool_link_hash(v_token), return_expires_at = now() + interval '90 days'
   where id = p_save returning email into v_email;
  -- One waiting email per save: an older one not yet taken is replaced.
  delete from public.tool_link_emails where save_id = p_save and taken_at is null;
  insert into public.tool_link_emails (save_id, email, link_path) values (p_save, v_email, '/t/back/' || v_token);
end;
$$;
revoke all on function public._tool_link_queue_return(uuid) from public, anon, authenticated, service_role;

-- Save at the end: the email, the tool's answers, and (when this browser saved before) its own key, so a second
-- Save updates the same work. Returns the browser's key and whether the email already has an account.
create or replace function public.tool_link_save(p_token text, p_email text, p_title text, p_form jsonb, p_view text default null)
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
           form_data = v_form, updated_at = now()
     where s.view_hash = public._tool_link_hash(p_view) and s.link_id = l.id and s.claimed_by is null
     returning s.id into v_id;
    if v_id is not null then
      perform public._tool_link_queue_return(v_id);
      return jsonb_build_object('ok', true, 'save_id', v_id, 'view', p_view,
        'has_account', exists (select 1 from auth.users u where lower(btrim(u.email)) = v_email));
    end if;
  end if;
  -- At most 20 saves an email in a day, so the outbox can't be used to send a stranger mail.
  if (select count(*) from public.tool_link_saves s where s.email = v_email and s.created_at > now() - interval '1 day') >= 20 then
    return jsonb_build_object('ok', false, 'error', 'limit');
  end if;
  v_view := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.tool_link_saves (link_id, coach_id, tool, email, title, form_data, view_hash)
  values (l.id, l.coach_id, l.tool, v_email, left(nullif(btrim(coalesce(p_title, '')), ''), 300), v_form, public._tool_link_hash(v_view))
  returning id into v_id;
  perform public._tool_link_queue_return(v_id);
  return jsonb_build_object('ok', true, 'save_id', v_id, 'view', v_view,
    'has_account', exists (select 1 from auth.users u where lower(btrim(u.email)) = v_email));
end;
$$;
revoke all on function public.tool_link_save(text, text, text, jsonb, text) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_save(text, text, text, jsonb, text) to anon, authenticated;

-- The saved work as a browser holding its key sees it.
create or replace function public._tool_link_view(s public.tool_link_saves, p_view text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('ok', true, 'save_id', s.id, 'view', p_view, 'tool', s.tool, 'tool_label', public._tool_link_label(s.tool),
    'title', s.title, 'form_data', s.form_data, 'email', s.email,
    'coach_name', (select nullif(btrim(c.display_first_name), '') from public.coaches c where c.id = s.coach_id),
    'token', (select l.token from public.coach_tool_links l where l.id = s.link_id),
    'has_account', exists (select 1 from auth.users u where lower(btrim(u.email)) = s.email));
$$;
revoke all on function public._tool_link_view(public.tool_link_saves, text) from public, anon, authenticated, service_role;

-- The emailed link, once: it hands this browser a key of its own, and can't be opened again.
create or replace function public.tool_link_return(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.tool_link_saves;
  v_view text := encode(extensions.gen_random_bytes(32), 'hex');
  v_hash text := public._tool_link_hash(p_token);
begin
  if v_hash is null then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  select * into s from public.tool_link_saves where return_hash = v_hash;
  if s.id is null then
    return jsonb_build_object('ok', false, 'error',
      case when exists (select 1 from public.tool_link_saves where used_hash = v_hash) then 'used' else 'invalid' end);
  end if;
  if s.return_expires_at <= now() then
    update public.tool_link_saves set used_hash = return_hash, return_hash = null where id = s.id;
    return jsonb_build_object('ok', false, 'error', 'used');
  end if;
  update public.tool_link_saves set used_hash = return_hash, return_hash = null, view_hash = public._tool_link_hash(v_view)
   where id = s.id returning * into s;
  return public._tool_link_view(s, v_view);
end;
$$;
revoke all on function public.tool_link_return(text) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_return(text) to anon, authenticated;

-- A used or run-out link asks for a new one: it goes only to the email on file, at most 5 a day.
create or replace function public.tool_link_send_new(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.tool_link_saves;
begin
  select * into s from public.tool_link_saves where used_hash = public._tool_link_hash(p_token) and claimed_by is null;
  if s.id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if (select count(*) from public.tool_link_emails e where e.save_id = s.id and e.created_at > now() - interval '1 day') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'limit');
  end if;
  perform public._tool_link_queue_return(s.id);
  return jsonb_build_object('ok', true, 'save_id', s.id);
end;
$$;
revoke all on function public.tool_link_send_new(text) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_send_new(text) to anon, authenticated;

-- The browser that saved (or opened the emailed link) reads, deletes or asks for another email with its key.
create or replace function public.tool_link_mine(p_view text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.tool_link_saves;
begin
  select * into s from public.tool_link_saves where view_hash = public._tool_link_hash(p_view);
  if s.id is null then
    return jsonb_build_object('ok', false, 'error', 'gone');
  end if;
  return public._tool_link_view(s, p_view);
end;
$$;
revoke all on function public.tool_link_mine(text) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_mine(text) to anon, authenticated;

create or replace function public.tool_link_delete(p_view text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  delete from public.tool_link_saves where view_hash = public._tool_link_hash(p_view) and claimed_by is null;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke all on function public.tool_link_delete(text) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_delete(text) to anon, authenticated;

-- The server (live site only) takes the waiting email for a save a browser holds the key to: the address, the path,
-- the tool and the coach. The path is cleared as it's taken, so it's sent once.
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
  return jsonb_build_object('ok', true, 'email', e.email, 'link_path', e.link_path, 'tool_label', public._tool_link_label(s.tool),
    'coach_name', (select nullif(btrim(c.display_first_name), '') from public.coaches c where c.id = s.coach_id));
end;
$$;
revoke all on function public.tool_link_outbox_take(text) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_outbox_take(text) to service_role;

-- The same for a used one-time link that has just asked for a new one (tool_link_send_new): the newest waiting email
-- for that save, to the address on file.
create or replace function public.tool_link_outbox_take_used(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.tool_link_emails;
  s public.tool_link_saves;
begin
  select * into s from public.tool_link_saves where used_hash = public._tool_link_hash(p_token);
  if s.id is null then
    return jsonb_build_object('ok', false);
  end if;
  select * into e from public.tool_link_emails where save_id = s.id and taken_at is null order by created_at desc limit 1;
  if e.id is null then
    return jsonb_build_object('ok', false);
  end if;
  update public.tool_link_emails set taken_at = now(), link_path = null where id = e.id;
  return jsonb_build_object('ok', true, 'email', e.email, 'link_path', e.link_path, 'tool_label', public._tool_link_label(s.tool),
    'coach_name', (select nullif(btrim(c.display_first_name), '') from public.coaches c where c.id = s.coach_id));
end;
$$;
revoke all on function public.tool_link_outbox_take_used(text) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_outbox_take_used(text) to service_role;

-- What the coach sees: the work saved through their links (the owner sees every coach's), newest first, optionally
-- for one email (a person's page).
create or replace function public.coach_tool_saves(p_email text default null, p_limit int default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_coach uuid := public.my_coach_id();
  v_owner boolean := public.my_owner_coach_id() is not null;
begin
  if v_coach is null then
    raise exception 'Only a coach can see saved tools.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
    select jsonb_build_object('id', s.id, 'tool', s.tool, 'tool_label', public._tool_link_label(s.tool), 'email', s.email,
      'title', s.title, 'form_data', s.form_data, 'created_at', s.created_at, 'updated_at', s.updated_at,
      'claimed', s.claimed_by is not null) as x
    from public.tool_link_saves s
    where (s.coach_id = v_coach or v_owner)
      and (p_email is null or s.email = public._guest_email(p_email))
    order by s.created_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 200))
  ) q), '[]'::jsonb);
end;
$$;
revoke all on function public.coach_tool_saves(text, int) from public, anon, authenticated, service_role;
grant execute on function public.coach_tool_saves(text, int) to authenticated;

-- Signed in with a confirmed email: their saved work moves into their account as the tool's own row.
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
    insert into public.decisions (user_id, tool_type, title, form_data, status, draft)
    values (v_user, case s.tool when 'grow' then 'grow' when 'give-feedback' then 'tough-conversation' else 'difficult-conversation' end,
      coalesce(s.title, public._tool_link_label(s.tool)), s.form_data, 'completed', false)
    returning id into v_id;
    update public.tool_link_saves set claimed_by = v_user, claimed_decision = v_id, view_hash = null, return_hash = null
     where id = s.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.tool_link_claim() from public, anon, authenticated, service_role;
grant execute on function public.tool_link_claim() to authenticated;

select public.record_migration(175, '175_straight_in_tool_links');

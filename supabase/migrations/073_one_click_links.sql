-- =============================================================================
-- 073: one-click links for business things (M29, Tim approved 30 Nov 2026; decisions part 13, 27 Nov 15:05 and
-- 30 Nov 13:55 to 14:14).
--
-- A client opens one thing from an email or a WhatsApp message with no sign-in: their agreement to read and sign,
-- a coaching session to join, move or cancel, the booking page for their next session, their session summaries,
-- or their block of hours. One link opens one thing for one person, at a long random address nobody can guess, and
-- nothing else in the portal opens from it.
--
--   1. one_click_links: each link, its coach, its client, its kind and its one thing, the email address it went to,
--      when it runs out (90 days; a summary link lasts while the person is a client), and when it was first and last
--      opened and acted on (signed, booked, moved, cancelled), for the coach's "Links to send".
--   2. client_profiles.summary_links_off: the coach switches summary links off for a client.
--   3. link_signatures: a signature drawn or typed on an agreement link (no account, so not 061's signatures).
--   4. Functions, each checking the link first (alive, its client still the coach's, its thing still theirs):
--        link_make(profile, kind, target)                the coach's Copy link (the same link while it has 30 days)
--        link_make_for(coach, profile, kind, target)     the same for the server (the agreement email)
--        link_end(link)                                  the coach's End this link (it then reads as run out)
--        link_open(token, item)                          what the page shows, by kind; the opens are counted
--        link_times(token, from, to)                     the coach's free times, for booking or moving
--        link_book(token, start)                         the next session in their package
--        link_move(token, start, late_ok), link_cancel(token, late_ok)   within the agreement's notice
--        link_ask_change(token, clause, words)           Ask for a change, from a clause
--        link_sign(token, name, image, typed, fingerprint, start_now, choice)   signing by link: the email the link
--                                                        went to is the signer's verified email, with the date, the
--                                                        time and the document's fingerprint, as signing does now
--        link_renew(token)                               the server's alone: a new link for one that has run out,
--                                                        only ever to the email address on file
--        link_server_view(token)                         the server's alone: the link's own facts (no token back)
--        quote_accept_option(token, …, option, terms, …)  the server's alone: a quote accepted with another option
--
-- Invoices, receipts and credit notes have no link here: their emails and Copy link open Stripe's own page (30 Nov
-- 13:55). Quotes keep 065's own link (agreement_quotes.share_token), and sponsors 065's sponsor_sign_links.
--
-- Additive and safe to run twice. Needs 065 and 072 (stops without them).
-- Tests: supabase/073_one_click_links_test.sql and supabase/073_one_click_links_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.quote_open(text)') is null or to_regprocedure('public._agreement_client_view(uuid)') is null
     or to_regclass('public.coach_sessions') is null or to_regprocedure('public._cal_free_times(uuid,text,integer,integer,integer,integer,integer,integer,timestamptz,timestamptz,uuid,uuid,timestamptz)') is null
     or not exists (select 1 from public.migration_log where name = '072_agreement_client_view_dates') then
    raise exception '073 needs 065 and 072 first.';
  end if;
end
$$;

-- =============================================================================
-- 1. The links
-- =============================================================================
create table if not exists public.one_click_links (
  id           uuid primary key default gen_random_uuid(),
  coach_id     uuid not null references public.coaches (id) on delete cascade,
  profile_id   uuid not null references public.client_profiles (id) on delete cascade,
  kind         text not null check (kind in ('agreement', 'session', 'book', 'summary', 'hours')),
  -- The one thing: an agreement version (agreement), a coaching session (session), an agreement (hours); none for
  -- book (their next session) and summary (every summary while they're a client).
  target_id    uuid,
  email        text not null check (email is not null and public.one_email_ok(email)),
  -- 244 random bits, as 065's quote links. Read only by the link's coach (the row rules) and the checked functions.
  token        text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
               check (token ~ '^[0-9a-f]{64}$'),
  expires_at   timestamptz,
  opened_at    timestamptz,
  last_opened_at timestamptz,
  opens        integer not null default 0 check (opens >= 0),
  done_at      timestamptz,
  done         text check (done in ('signed', 'booked', 'moved', 'cancelled')),
  renewed_at   timestamptz,
  ended_at     timestamptz,
  -- Who ended it: the coach by hand (End this link: the page then says it has run out and Send my new link still
  -- works), the email changing, the client past or merged, or summary links switched off.
  ended_by     text check (ended_by in ('coach', 'email', 'client', 'summary')),
  -- A session cancelled from this link, kept for the calendar's own cancellation email (the server's, once).
  cancelled    jsonb check (cancelled is null or (jsonb_typeof(cancelled) = 'object' and pg_column_size(cancelled) <= 2000)),
  created_at   timestamptz not null default now(),
  check ((kind in ('book', 'summary')) = (target_id is null)),
  check ((kind = 'summary') = (expires_at is null)),
  check (expires_at is null or expires_at > created_at)
);
comment on table public.one_click_links is 'One-click links (073, M29): one link opens one thing for one client with no sign-in. Written only by link_make and the link functions; read by its coach.';
alter table public.one_click_links add column if not exists ended_by text check (ended_by in ('coach', 'email', 'client', 'summary'));
alter table public.one_click_links add column if not exists cancelled jsonb check (cancelled is null or (jsonb_typeof(cancelled) = 'object' and pg_column_size(cancelled) <= 2000));
-- When the portal emailed the client this session's calendar invite (the server's): a cancel then sends the calendar's
-- own cancellation, so the event goes from their calendar.
alter table public.coach_sessions add column if not exists invite_sent_at timestamptz;
create index if not exists one_click_links_profile_idx on public.one_click_links (profile_id, kind, target_id);
create index if not exists one_click_links_coach_idx on public.one_click_links (coach_id, created_at desc);

alter table public.client_profiles add column if not exists summary_links_off boolean not null default false;
comment on column public.client_profiles.summary_links_off is 'The coach switched session summary links off for this client (073).';

create table if not exists public.link_signatures (
  id          uuid primary key default gen_random_uuid(),
  coach_id    uuid not null references public.coaches (id) on delete cascade,
  version_id  uuid not null unique references public.agreement_versions (id) on delete restrict,
  link_id     uuid references public.one_click_links (id) on delete set null,
  image       text check (image is null or (image ~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' and char_length(image) between 200 and 300000)),
  typed_name  text check (typed_name is null or char_length(btrim(typed_name)) between 3 and 160),
  created_at  timestamptz not null default now(),
  check ((image is not null) <> (typed_name is not null))
);
comment on table public.link_signatures is 'A client''s signature drawn or typed on their agreement link (073). The server reads it for the signed PDF.';

-- ---------------------------------------------------------------- rights and rules
do $rules$
declare
  t text;
  v_name constant text := 'Coach data: needs the 6-digit code';
begin
  foreach t in array array['one_click_links', 'link_signatures'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
  -- The coach reads their own links (Links to send); every write goes through the functions below.
  grant select on public.one_click_links to authenticated;
  drop policy if exists "Coach reads" on public.one_click_links;
  create policy "Coach reads" on public.one_click_links for select to authenticated using (coach_id = (select public.my_coach_id()));
  execute format('drop policy if exists %I on public.one_click_links', v_name);
  execute format('create policy %I on public.one_click_links as restrictive for all to authenticated using ((select public.coach_code_ok())) with check ((select public.coach_code_ok()))', v_name);
end
$rules$;

-- =============================================================================
-- 2. Inside parts (nobody calls these directly)
-- =============================================================================
-- The link by its token, with its client and coach, or nothing. Never a link whose client has merged away or moved to
-- another coach, or whose coach is no longer active.
drop function if exists public._link_row(text);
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
         case when public.zone_is_real(p.time_zone) then p.time_zone else public._cal_coach_zone(p.coach_id) end,
         left(coalesce(c.display_first_name, ''), 60), nullif(btrim(coalesce(c.full_name, '')), ''), c.user_id, c.email
  from public.one_click_links l
  join public.client_profiles p on p.id = l.profile_id and p.coach_id = l.coach_id and p.merged_into is null
  join public.coaches c on c.id = l.coach_id and c.active
  where p_token is not null and p_token ~ '^[0-9a-f]{64}$' and l.token = p_token;
$$;
revoke all on function public._link_row(text) from public, anon, authenticated, service_role;

-- Whether the link may be used now: 'open', 'run_out' (past its 90 days), 'ended' (ended, the client no longer the
-- coach's client for a summary, or summary links switched off).
create or replace function public._link_state(l record)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- Ended by the coach (End this link): it reads as run out, so Send my new link still sends a fresh one to the email
  -- on file (Claude's call, 1 Dec). Ended any other way it opens nothing.
  if l.ended_at is not null then return case when l.ended_by = 'coach' then 'run_out' else 'ended' end; end if;
  if l.kind = 'summary' then
    if l.summary_off or l.profile_status = 'past'
       or (l.profile_ended_on is not null and l.profile_ended_on < (now() at time zone 'Europe/London')::date) then
      return 'ended';
    end if;
    return 'open';
  end if;
  if l.expires_at is not null and l.expires_at <= now() then return 'run_out'; end if;
  return 'open';
end;
$$;
revoke all on function public._link_state(record) from public, anon, authenticated, service_role;

-- The client's coaching: what a session counts against and how much notice the agreement asks (its noticeHours,
-- else 24), with the client's zone. As 051's _my_coaching(), for the link's client.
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
         -- The package's count with each pack bought (as 049's coach_admin_clients counts it); none set (0 or empty, an
         -- ongoing or pay-as-you-go client) is no fixed count (the functionality tester, 1 Dec).
         nullif(coalesce(e.sessions_total, 0) + coalesce((select sum(k.sessions) from public.engagement_packs k where k.engagement_id = e.id), 0), 0)::integer,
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

-- A new client can't book their first coaching session until the first invoice is settled (Phase 6b, kept by Tim on
-- 30 Nov 14:09). Blocked while the client's newest signed agreement is self-funded, has something to settle, has no
-- settled invoice, and no session has been booked or held since it was first signed. Answers whether it blocks, and
-- Stripe's page for the first invoice when there is one to open.
create or replace function public._link_settle_first(p_profile uuid)
returns table (blocked boolean, hosted_url text)
language sql
stable
security definer
set search_path = ''
as $$
  with a as (
    select ag.id, v.funded_by, v.total_minor, v.terms,
           (select min(f.client_signed_at) from public.agreement_versions f where f.agreement_id = ag.id and f.client_signed_at is not null) as first_signed
    from public.agreements ag
    join public.agreement_versions v on v.agreement_id = ag.id and v.version = ag.current_version and v.status = 'signed'
    where ag.profile_id = p_profile and ag.kind = 'coaching' and ag.status = 'signed'
    order by v.client_signed_at desc nulls last limit 1
  )
  select coalesce((select a.funded_by is null and coalesce(a.total_minor, 0) > 0 and a.terms ? 'kind'
                      and not exists (select 1 from public.invoices i where i.agreement_id = a.id and i.status = 'paid')
                      and not exists (select 1 from public.coach_sessions s where s.profile_id = p_profile
                                       and (s.outcome is null or s.outcome = 'held') and s.created_at >= a.first_signed)
                   from a), false),
         (select i.hosted_url from a join public.invoices i on i.agreement_id = a.id
           where i.instalment_n = 1 and i.status = 'sent' and i.hosted_url is not null order by i.created_at limit 1);
$$;
revoke all on function public._link_settle_first(uuid) from public, anon, authenticated, service_role;

-- The first moment a session may start inside the 14 days to change their mind (065's coach_sessions_065 says it the
-- same way and refuses anything earlier), or nothing when the 14 days don't apply.
create or replace function public._link_bookable_from(p_profile uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select ((v.client_signed_at at time zone coalesce(nullif(p.time_zone, ''), 'Europe/London'))::date + 15)::timestamp
         at time zone coalesce(nullif(p.time_zone, ''), 'Europe/London')
  from public.agreements a
  join public.client_profiles p on p.id = a.profile_id
  join lateral (select f.* from public.agreement_versions f
                 where f.agreement_id = a.id and f.client_signed_at is not null
                 order by f.client_signed_at asc limit 1) v on true
  where a.profile_id = p_profile and a.kind = 'coaching' and a.status = 'signed'
    and v.funded_by is null and (v.start_now is false or (v.start_now is null and v.terms ? 'kind'))
    and v.client_signed_at > now() - interval '16 days'
  order by v.client_signed_at desc
  limit 1;
$$;
revoke all on function public._link_bookable_from(uuid) from public, anon, authenticated, service_role;

-- 061's fingerprint, worked out the same way (agreement_fingerprint answers nobody signed out).
create or replace function public._link_print(p_version uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(sha256(convert_to(v.terms::text || '|' || v.clauses::text || '|' || v.currency || '|' || coalesce(v.fx_rate::text, ''), 'UTF8')), 'hex')
  from public.agreement_versions v where v.id = p_version;
$$;
revoke all on function public._link_print(uuid) from public, anon, authenticated, service_role;

-- Whether a thing is this client's, for its kind.
create or replace function public._link_target_ok(p_profile uuid, p_kind text, p_target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_kind
    when 'agreement' then exists (select 1 from public.agreement_versions v join public.agreements a on a.id = v.agreement_id
                                   where v.id = p_target and a.profile_id = p_profile and a.kind = 'coaching' and v.status in ('sent', 'signed')
                                     and a.status not in ('cancelled', 'expired'))
    when 'session' then exists (select 1 from public.coach_sessions s where s.id = p_target and s.profile_id = p_profile)
    when 'hours' then exists (select 1 from public.agreements a where a.id = p_target and a.profile_id = p_profile and a.kind = 'coaching'
                               and a.agreement_kind = 'hours')
    when 'book' then p_target is null
    when 'summary' then p_target is null
    else false end;
$$;
revoke all on function public._link_target_ok(uuid, text, uuid) from public, anon, authenticated, service_role;

-- Makes the link, or hands back the one already working for the same thing and address while it has 30 days left
-- (so Copy link gives the same link, and its opens stay in one place). Refusals in the coach's words.
create or replace function public._link_make(p_coach uuid, p_profile uuid, p_kind text, p_target uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  p record;
  l record;
begin
  select cp.* into p from public.client_profiles cp where cp.id = p_profile and cp.coach_id = p_coach;
  if not found then raise exception 'That client isn’t yours.' using errcode = '42501'; end if;
  if p.merged_into is not null then raise exception '% was merged into another client, so make the link from that client.', split_part(p.name, ' ', 1) using errcode = 'CC409'; end if;
  if p_kind is null or p_kind not in ('agreement', 'session', 'book', 'summary', 'hours') then
    raise exception 'That isn’t something a link can open.' using errcode = '22023';
  end if;
  if p.email is null then
    raise exception 'Add %’s email address first, so the link has somewhere to go.', split_part(p.name, ' ', 1) using errcode = '22023';
  end if;
  -- A past client's links would open nothing (summaries end with the coaching; nothing is left to book).
  if p.status = 'past' and p_kind in ('summary', 'book', 'session') then
    raise exception '% is a past client, so that link would open nothing.', split_part(p.name, ' ', 1) using errcode = 'CC409';
  end if;
  if not public._link_target_ok(p_profile, p_kind, p_target) then
    raise exception 'That isn’t %’s to open.', split_part(p.name, ' ', 1) using errcode = '22023';
  end if;
  if p_kind = 'summary' and p.summary_links_off then
    raise exception 'Summary links are switched off for %.', split_part(p.name, ' ', 1) using errcode = 'CC409';
  end if;
  perform pg_advisory_xact_lock(hashtext('one_click_links:' || p_profile::text || ':' || p_kind || ':' || coalesce(p_target::text, '')));
  select x.* into l from public.one_click_links x
   where x.profile_id = p_profile and x.kind = p_kind and x.target_id is not distinct from p_target and x.email = p.email
     and x.ended_at is null and (x.expires_at is null or x.expires_at > now() + interval '30 days')
   order by x.created_at desc limit 1;
  if not found then
    insert into public.one_click_links (coach_id, profile_id, kind, target_id, email, expires_at)
    values (p_coach, p_profile, p_kind, p_target, p.email, case when p_kind = 'summary' then null else now() + interval '90 days' end)
    returning * into l;
  end if;
  return jsonb_build_object('id', l.id, 'token', l.token, 'expires_at', l.expires_at, 'kind', l.kind);
end;
$$;
revoke all on function public._link_make(uuid, uuid, text, uuid) from public, anon, authenticated, service_role;

-- A link ends when what it was sent on changes (the break-it tester, 1 Dec): the client's email changed or removed (the
-- link went to the old address), the client past or merged, or the coach switching summary links off (switched on again,
-- a new link is made).
create or replace function public.one_click_links_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.one_click_links set ended_at = now(), ended_by = 'email' where profile_id = new.id and ended_at is null and email is distinct from new.email;
  end if;
  if (new.status = 'past' and old.status is distinct from 'past') or (new.merged_into is not null and old.merged_into is null) then
    update public.one_click_links set ended_at = now(), ended_by = 'client' where profile_id = new.id and ended_at is null;
  end if;
  if new.summary_links_off and not old.summary_links_off then
    update public.one_click_links set ended_at = now(), ended_by = 'summary' where profile_id = new.id and kind = 'summary' and ended_at is null;
  end if;
  return new;
end;
$$;
revoke all on function public.one_click_links_follow() from public, anon, authenticated;
drop trigger if exists one_click_links_follow on public.client_profiles;
create trigger one_click_links_follow after update of email, status, merged_into, summary_links_off on public.client_profiles
  for each row execute function public.one_click_links_follow();

-- =============================================================================
-- 3. The coach's and the server's
-- =============================================================================
create or replace function public.link_make(p_profile uuid, p_kind text, p_target uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_coach uuid := public.my_coach_id();
begin
  if not public.coach_code_ok() or v_coach is null then
    raise exception 'Sign in with your code to carry on.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.client_profiles p where p.id = p_profile and p.coach_id = v_coach) then
    raise exception 'That client isn’t yours.' using errcode = '42501';
  end if;
  return public._link_make(v_coach, p_profile, p_kind, p_target);
end;
$$;
revoke all on function public.link_make(uuid, text, uuid) from public, anon;
grant execute on function public.link_make(uuid, text, uuid) to authenticated;

create or replace function public.link_make_for(p_coach uuid, p_profile uuid, p_kind text, p_target uuid default null)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$ select public._link_make(p_coach, p_profile, p_kind, p_target); $$;
revoke all on function public.link_make_for(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.link_make_for(uuid, uuid, text, uuid) to service_role;

-- End this link (Claude's call, 1 Dec): the coach's own, with the 6-digit code. The page then says the link has run out,
-- and Send my new link still sends a fresh one to the email on file. Ending one already ended changes nothing.
create or replace function public.link_end(p_link uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_coach uuid := public.my_coach_id();
begin
  if not public.coach_code_ok() or v_coach is null then
    raise exception 'Sign in with your code to carry on.' using errcode = '42501';
  end if;
  update public.one_click_links set ended_at = now(), ended_by = 'coach' where id = p_link and coach_id = v_coach and ended_at is null;
  return found;
end;
$$;
revoke all on function public.link_end(uuid) from public, anon;
grant execute on function public.link_end(uuid) to authenticated;

-- The server's view of a link (for its emails and its PDF): never the token.
create or replace function public.link_server_view(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l record;
begin
  select * into l from public._link_row(p_token);
  if not found then return null; end if;
  return jsonb_build_object('id', l.id, 'coach_id', l.coach_id, 'profile_id', l.profile_id, 'kind', l.kind, 'target_id', l.target_id,
    'email', l.email, 'state', public._link_state(l), 'first_name', split_part(l.profile_name, ' ', 1), 'name', l.profile_name,
    'profile_email', l.profile_email, 'coach_first', l.coach_first, 'coach_email', l.coach_email, 'renewed_at', l.renewed_at,
    'cancelled', l.cancelled, 'time_zone', l.profile_zone);
end;
$$;
revoke all on function public.link_server_view(text) from public, anon, authenticated;
grant execute on function public.link_server_view(text) to service_role;

-- "Send my new link": a new link for the same thing, only ever to the email address on file now (never one typed in),
-- and only for a link that has run out. Once in 10 minutes a link at most; the second ask in that time sends nothing
-- (status 'wait'). The server emails it and never shows the token anywhere.
create or replace function public.link_renew(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  v_made jsonb;
  v_state text;
begin
  select * into l from public._link_row(p_token);
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  v_state := public._link_state(l);
  if v_state = 'open' then return jsonb_build_object('status', 'open'); end if;
  if v_state = 'ended' or l.profile_email is null or l.profile_status = 'past' then return jsonb_build_object('status', 'ended'); end if;
  if l.kind <> 'book' and not public._link_target_ok(l.profile_id, l.kind, l.target_id) then
    return jsonb_build_object('status', 'ended');
  end if;
  update public.one_click_links set renewed_at = now()
   where id = l.id and (renewed_at is null or renewed_at < now() - interval '10 minutes');
  if not found then return jsonb_build_object('status', 'wait'); end if;
  v_made := public._link_make(l.coach_id, l.profile_id, l.kind, l.target_id);
  return jsonb_build_object('status', 'made', 'link_id', l.id, 'token', v_made ->> 'token', 'email', l.profile_email, 'kind', l.kind,
    'first_name', split_part(l.profile_name, ' ', 1), 'coach_first', l.coach_first, 'coach_email', l.coach_email);
end;
$$;
revoke all on function public.link_renew(text) from public, anon, authenticated;
grant execute on function public.link_renew(text) to service_role;

-- =============================================================================
-- 4. The link pages' own (anyone holding the link)
-- =============================================================================
-- What the page shows, by kind. state: open | run_out | ended (and the kind's own facts while open). p_item: a summary
-- link's earlier session. The first and last opens are counted, never the link's own coach opening it signed in.
create or replace function public.link_open(p_token text, p_item uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  m record;
  v_state text;
  v_base jsonb;
  v_out jsonb;
  s record;
  v_zone text;
  v_first record;
  v_sid uuid;
  v_sat timestamptz;
  v_recap text;
begin
  select * into l from public._link_row(p_token);
  if not found then return null; end if;
  v_state := public._link_state(l);
  v_base := jsonb_build_object('kind', l.kind, 'coach_first', l.coach_first, 'coach_full', l.coach_full, 'coach_email', l.coach_email,
    'first_name', split_part(l.profile_name, ' ', 1), 'has_account', l.profile_user is not null, 'time_zone', l.profile_zone);
  if v_state <> 'open' then
    return v_base || jsonb_build_object('state', v_state);
  end if;
  if (select auth.uid()) is null or (select auth.uid()) is distinct from l.coach_user then
    update public.one_click_links set opened_at = coalesce(opened_at, now()), last_opened_at = now(), opens = least(opens + 1, 1000000)
     where id = l.id;
  end if;

  if l.kind = 'agreement' then
    if not public._link_target_ok(l.profile_id, 'agreement', l.target_id) then
      return v_base || jsonb_build_object('state', 'ended');
    end if;
    if (select auth.uid()) is null or (select auth.uid()) is distinct from l.coach_user then
      insert into public.agreement_link_opens (coach_id, version_id, who) values (l.coach_id, l.target_id, 'client') on conflict do nothing;
    end if;
    select * into v_first from public._link_settle_first(l.profile_id);
    return v_base || jsonb_build_object('state', 'open', 'agreement', public._agreement_client_view(l.target_id),
      'fingerprint', public._link_print(l.target_id),
      'signed_here', exists (select 1 from public.link_signatures g where g.version_id = l.target_id),
      -- The business's name and number (068, Settings, Business), for "This agreement is between …".
      'business', (select jsonb_strip_nulls(jsonb_build_object('company_name', fs.company_name, 'company_number', fs.company_number))
                     from public.finance_settings fs join public.coaches c on c.id = fs.coach_id
                    where c.role = 'owner' order by c.created_at limit 1),
      -- The first invoice to settle after signing (its Stripe page), for a client who settles it themselves.
      'first_invoice', (select jsonb_build_object('hosted_url', i.hosted_url, 'status', i.status, 'total_minor', i.total_minor, 'currency', i.currency)
                          from public.invoices i join public.agreement_versions v on v.id = l.target_id
                         where i.agreement_id = v.agreement_id and i.instalment_n = 1 and i.status in ('sent', 'paid') and v.funded_by is null
                         order by i.created_at limit 1));
  end if;

  if l.kind = 'session' then
    select * into m from public._link_coaching(l.profile_id);
    select x.*, i.meeting_link, i.place_kind, i.location, i.time_zone as item_zone into s
      from public.coach_sessions x left join public.coach_cal_items i on i.session_id = x.id
     where x.id = l.target_id and x.profile_id = l.profile_id;
    if not found then
      return v_base || jsonb_build_object('state', case when l.done = 'cancelled' then 'cancelled' else 'ended' end);
    end if;
    v_zone := coalesce(nullif(s.item_zone, ''), l.profile_zone);
    return v_base || jsonb_build_object('state', 'open', 'session', jsonb_build_object(
      'id', s.id, 'starts_at', s.starts_at, 'minutes', s.minutes, 'outcome', s.outcome, 'time_zone', v_zone,
      'place_kind', coalesce(s.place_kind, 'zoom'), 'location', s.location,
      -- The Zoom link only while it can be joined soon (from a day before), never long ahead.
      'meeting_link', case when s.starts_at - now() < interval '1 day' and s.meeting_link ~ '^https://' then s.meeting_link end,
      'has_meeting_link', s.meeting_link ~ '^https://',
      'past', s.starts_at <= now(), 'late', s.starts_at - now() < make_interval(hours => coalesce(m.notice_hours, 24)),
      'notice_hours', coalesce(m.notice_hours, 24),
      'number', case when s.engagement_id is not null then coalesce(m.sessions_held, 0)
                     + (select count(*) from public.coach_sessions y where y.engagement_id = s.engagement_id and y.outcome is null and y.starts_at <= s.starts_at)::integer end,
      'total', m.sessions_total));
  end if;

  if l.kind = 'book' then
    select * into m from public._link_coaching(l.profile_id);
    if not found then return v_base || jsonb_build_object('state', 'ended'); end if;
    select * into v_first from public._link_settle_first(l.profile_id);
    return v_base || jsonb_build_object('state', 'open', 'book', jsonb_build_object(
      'minutes', m.minutes, 'total', m.sessions_total,
      'next', case when m.engagement_id is not null then coalesce(m.sessions_held, 0)
                   + (select count(*) from public.coach_sessions y where y.engagement_id = m.engagement_id and y.outcome is null)::integer + 1 end,
      'none_left', m.engagement_id is not null and m.sessions_total is not null
                   and coalesce(m.sessions_held, 0) + (select count(*) from public.coach_sessions y where y.engagement_id = m.engagement_id and y.outcome is null) >= m.sessions_total,
      'settle_first', coalesce(v_first.blocked, false), 'settle_url', case when v_first.blocked then v_first.hosted_url end,
      'upcoming', (select min(y.starts_at) from public.coach_sessions y where y.profile_id = l.profile_id and y.coach_id = l.coach_id
                    and y.outcome is null and y.starts_at > now()),
      'bookable_from', public._link_bookable_from(l.profile_id),
      'ahead_weeks', public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 'notice_hours', public._cal_setting(m.coach_id, 'notice', 24, 0, 720),
      'coach_time_zone', public._cal_coach_zone(m.coach_id)));
  end if;

  if l.kind = 'summary' then
    select x.id, x.starts_at, x.recap into v_sid, v_sat, v_recap from public.coach_sessions x
     where x.profile_id = l.profile_id and x.coach_id = l.coach_id and x.recap_sent_at is not null and nullif(btrim(coalesce(x.recap, '')), '') is not null
       and (p_item is null or x.id = p_item)
     order by x.starts_at desc limit 1;
    if v_sid is null and p_item is not null then
      return v_base || jsonb_build_object('state', 'open', 'summary', null, 'missing', true);
    end if;
    return v_base || jsonb_build_object('state', 'open',
      'summary', case when v_sid is not null then jsonb_build_object('id', v_sid, 'starts_at', v_sat, 'recap', v_recap,
        'actions', coalesce((select jsonb_agg(jsonb_build_object('title', a.title, 'done', a.done_at is not null) order by a.position, a.created_at)
                               from public.coach_session_actions a where a.session_id = v_sid and a.send), '[]'::jsonb)) end,
      'earlier', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'starts_at', e.starts_at) order by e.starts_at desc)
                            from (select x.id, x.starts_at from public.coach_sessions x
                                   where x.profile_id = l.profile_id and x.coach_id = l.coach_id and x.recap_sent_at is not null
                                     and nullif(btrim(coalesce(x.recap, '')), '') is not null and x.id is distinct from v_sid
                                   order by x.starts_at desc limit 60) e), '[]'::jsonb));
  end if;

  if l.kind = 'hours' then
    -- Hours only: no block price or hourly rate (30 Nov 13:57). The block in minutes is worked out here from the
    -- agreement's own figures, each top-up invoiced (not voided) counted, as 065's my_hours() does.
    select v_base || jsonb_build_object('state', 'open', 'hours', jsonb_build_object(
      'work', coalesce(v.terms #>> '{hours,work}', v.terms ->> 'work'),
      'block_minutes', case when coalesce((v.terms #>> '{hours,rateMinor}')::numeric, 0) > 0
                            then floor((v.terms #>> '{hours,blockMinor}')::numeric
                                       * (1 + (select count(*) from public.invoices ti where ti.agreement_id = a.id and ti.kind = 'top_up' and ti.status <> 'void'))
                                       * 60 / (v.terms #>> '{hours,rateMinor}')::numeric)::integer end,
      'used_minutes', coalesce((select sum(greatest(0, round(extract(epoch from (t.ended_at - t.started_at)) / 60)))::integer
                                  from public.time_entries t where t.engagement_id = a.engagement_id and t.ended_at is not null), 0),
      'entries', coalesce((select jsonb_agg(jsonb_build_object(
                    'day', (t.started_at at time zone l.profile_zone)::date,
                    'minutes', greatest(0, round(extract(epoch from (t.ended_at - t.started_at)) / 60))::integer,
                    'note', t.note) order by t.started_at desc)
                  from public.time_entries t where t.engagement_id = a.engagement_id and t.ended_at is not null), '[]'::jsonb)))
      into v_out
      from public.agreements a
      join public.agreement_versions v on v.agreement_id = a.id and v.version = a.current_version and v.status = 'signed'
     where a.id = l.target_id and a.profile_id = l.profile_id and a.agreement_kind = 'hours';
    return coalesce(v_out, v_base || jsonb_build_object('state', 'open', 'hours', null));
  end if;
  return null;
end;
$$;
revoke all on function public.link_open(text, uuid) from public;
grant execute on function public.link_open(text, uuid) to anon, authenticated, service_role;

-- The coach's free times for this link: the next session's (book) or the session's own length (session, its own time
-- left out so it can move a little). Never what the coach is busy with.
create or replace function public.link_times(p_token text, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l record;
  m record;
  v_minutes integer;
  v_item uuid;
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) <> 'open' or l.kind not in ('book', 'session') then return; end if;
  select * into m from public._link_coaching(l.profile_id);
  if not found then return; end if;
  -- Nothing to choose from while the first invoice waits to be settled (the page says so instead).
  if l.kind = 'book' and coalesce((select f.blocked from public._link_settle_first(l.profile_id) f), false) then return; end if;
  if l.kind = 'book' and exists (select 1 from public.coach_sessions y where y.profile_id = l.profile_id and y.coach_id = l.coach_id
                                   and y.outcome is null and y.starts_at > now()) then return; end if;
  v_minutes := m.minutes;
  if l.kind = 'session' then
    select x.minutes, i.id into v_minutes, v_item from public.coach_sessions x left join public.coach_cal_items i on i.session_id = x.id
     where x.id = l.target_id and x.profile_id = l.profile_id and x.outcome is null and x.starts_at > now();
    if not found then return; end if;
  end if;
  return query
  select f from public._cal_free_times(m.coach_id, 'hours', v_minutes, 15, 15,
    public._cal_setting(m.coach_id, 'notice', 24, 0, 720), public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 5,
    greatest(p_from, now(), coalesce(public._link_bookable_from(l.profile_id), now())), least(p_to, now() + interval '100 days'), v_item) f;
end;
$$;
revoke all on function public.link_times(text, timestamptz, timestamptz) from public;
grant execute on function public.link_times(text, timestamptz, timestamptz) to anon, authenticated;

-- Books the next session in their package (as 051's my_session_book, for the link's client). The booking is the
-- client's own (source 'client'), so the guest pages' key never reaches it: moving and cancelling stay on this link,
-- inside the agreement's notice.
-- status: booked (session_id, starts_at, ends_at, time_zone) | booked_already (starts_at) | taken | quarter | none_left |
-- settle_first | cooling | ended.
create or replace function public.link_book(p_token text, p_start timestamptz)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  m record;
  v_end timestamptz;
  v_session uuid := gen_random_uuid();
  v_item uuid := gen_random_uuid();
  v_first record;
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) <> 'open' or l.kind <> 'book' then return jsonb_build_object('status', 'ended'); end if;
  select * into m from public._link_coaching(l.profile_id);
  if not found then return jsonb_build_object('status', 'ended'); end if;
  if p_start is null or extract(minute from (p_start at time zone m.time_zone))::integer % 15 <> 0 or extract(second from p_start) <> 0 then
    return jsonb_build_object('status', 'quarter');
  end if;
  v_end := p_start + make_interval(mins => m.minutes);
  perform public._cal_lock(m.coach_id);
  -- The NEXT session: one waiting at a time. While one is booked and still to come, the link books nothing more (the
  -- break-it tester, 1 Dec: one link could otherwise fill the coach's calendar).
  if exists (select 1 from public.coach_sessions y where y.profile_id = m.profile_id and y.coach_id = m.coach_id and y.outcome is null and y.starts_at > now()) then
    return jsonb_build_object('status', 'booked_already', 'starts_at',
      (select min(y.starts_at) from public.coach_sessions y where y.profile_id = m.profile_id and y.coach_id = m.coach_id and y.outcome is null and y.starts_at > now()));
  end if;
  select * into v_first from public._link_settle_first(l.profile_id);
  if v_first.blocked then return jsonb_build_object('status', 'settle_first', 'settle_url', v_first.hosted_url); end if;
  if m.engagement_id is not null and m.sessions_total is not null
     and m.sessions_held + (select count(*) from public.coach_sessions s where s.engagement_id = m.engagement_id and s.outcome is null) >= m.sessions_total then
    return jsonb_build_object('status', 'none_left');
  end if;
  if not exists (select 1 from public._cal_free_times(m.coach_id, 'hours', m.minutes, 15, 15,
      public._cal_setting(m.coach_id, 'notice', 24, 0, 720), public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 5, p_start, v_end) f
      where f = p_start) then
    return jsonb_build_object('status', 'taken');
  end if;
  perform set_config('clarity.booking', 'on', true);
  insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes)
  values (v_session, m.coach_id, m.profile_id, m.engagement_id, 'coaching', p_start, m.minutes);
  insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id)
  values (v_item, m.coach_id, 'client_call', 'work', m.name, p_start, v_end, m.time_zone, 'zoom', m.profile_id, v_session);
  insert into public.coach_bookings (coach_id, item_id, session_id, profile_id, name, email, time_zone, starts_at, ends_at, source)
  values (m.coach_id, v_item, v_session, m.profile_id, m.name, l.email, m.time_zone, p_start, v_end, 'client');
  perform set_config('clarity.booking', '', true);
  update public.one_click_links set done_at = now(), done = 'booked' where id = l.id;
  perform public._coach_notify(m.coach_id, 'booking', m.name || ' booked a session', 'From their booking link.', 'session', v_session);
  return jsonb_build_object('status', 'booked', 'session_id', v_session, 'starts_at', p_start, 'ends_at', v_end, 'time_zone', m.time_zone);
exception
  when unique_violation then
    perform set_config('clarity.booking', '', true);
    return jsonb_build_object('status', 'taken');
  when check_violation then
    -- Inside the 14 days to change their mind (065): its own words, nothing booked.
    perform set_config('clarity.booking', '', true);
    return jsonb_build_object('status', 'cooling', 'bookable_from', public._link_bookable_from(l.profile_id));
end;
$$;
revoke all on function public.link_book(text, timestamptz) from public;
grant execute on function public.link_book(text, timestamptz) to anon, authenticated;

-- Moves the link's session (as 051's my_session_move, with the agreement's own notice). Inside the notice the first
-- answer is { status: 'late' } and nothing changes; asked again with p_late_ok, the old session is kept as a late
-- cancellation and a new one booked, and the link follows the new one.
-- status: moved | late | taken | quarter | cooling | none_left | not_found.
create or replace function public.link_move(p_token text, p_start timestamptz, p_late_ok boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  m record;
  s public.coach_sessions%rowtype;
  v_item uuid;
  v_late boolean;
  v_end timestamptz;
  v_new uuid := gen_random_uuid();
  v_new_item uuid := gen_random_uuid();
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) <> 'open' or l.kind <> 'session' then return jsonb_build_object('status', 'not_found'); end if;
  select * into m from public._link_coaching(l.profile_id);
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  perform public._cal_lock(m.coach_id);
  select * into s from public.coach_sessions x
   where x.id = l.target_id and x.profile_id = m.profile_id and x.coach_id = m.coach_id and x.outcome is null and x.starts_at > now() for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  v_late := s.starts_at - now() < make_interval(hours => m.notice_hours);
  if v_late and not coalesce(p_late_ok, false) then return jsonb_build_object('status', 'late', 'late', true); end if;
  if p_start is null or extract(minute from (p_start at time zone m.time_zone))::integer % 15 <> 0 or extract(second from p_start) <> 0 then
    return jsonb_build_object('status', 'quarter');
  end if;
  v_end := p_start + make_interval(mins => s.minutes);
  select i.id into v_item from public.coach_cal_items i where i.session_id = s.id;
  if not exists (select 1 from public._cal_free_times(m.coach_id, 'hours', s.minutes, 15, 15,
      public._cal_setting(m.coach_id, 'notice', 24, 0, 720), public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 5, p_start, v_end, v_item) f
      where f = p_start) then
    return jsonb_build_object('status', 'taken');
  end if;
  -- Inside the notice the old session counts as used and a new one is booked: only while the package has one left.
  if v_late and s.engagement_id is not null and m.sessions_total is not null
     and coalesce(m.sessions_held, 0) + (select count(*) from public.coach_sessions y where y.engagement_id = s.engagement_id and y.outcome is null) >= m.sessions_total then
    return jsonb_build_object('status', 'none_left');
  end if;
  perform set_config('clarity.booking', 'on', true);
  if v_late then
    update public.coach_sessions set outcome = 'late_cancel', written_up_at = now() where id = s.id;
    update public.coach_bookings set status = 'cancelled', cancelled_at = now(), late_cancel = true where session_id = s.id and status = 'booked';
    delete from public.coach_cal_items where id = v_item;
    insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes)
    values (v_new, s.coach_id, s.profile_id, s.engagement_id, s.kind, p_start, s.minutes);
    insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id)
    values (v_new_item, s.coach_id, 'client_call', 'work', m.name, p_start, v_end, m.time_zone, 'zoom', s.profile_id, v_new);
    insert into public.coach_bookings (coach_id, item_id, session_id, profile_id, name, email, time_zone, starts_at, ends_at, source, moved_from, moved_at)
    values (s.coach_id, v_new_item, v_new, s.profile_id, m.name, l.email, m.time_zone, p_start, v_end, 'client', s.starts_at, now());
    update public.one_click_links set target_id = v_new,
      cancelled = jsonb_build_object('session_id', s.id, 'starts_at', s.starts_at, 'minutes', s.minutes, 'late', true,
                                     'invite_sent', s.invite_sent_at is not null, 'emailed_at', null)
     where id = l.id;
  else
    v_new := s.id;
    update public.coach_sessions set starts_at = p_start where id = s.id;
    update public.coach_cal_items set starts_at = p_start, ends_at = v_end where id = v_item;
    update public.coach_bookings set moved_from = starts_at, moved_at = now(), starts_at = p_start, ends_at = v_end where session_id = s.id and status = 'booked';
  end if;
  perform set_config('clarity.booking', '', true);
  update public.one_click_links set done_at = now(), done = 'moved' where id = l.id;
  perform public._coach_notify(m.coach_id, 'booking', m.name || ' moved a session',
    case when v_late then 'With under ' || m.notice_hours || ' hours’ notice.' end, 'session', v_new);
  return jsonb_build_object('status', 'moved', 'late', v_late, 'session_id', v_new, 'starts_at', p_start, 'ends_at', v_end, 'time_zone', m.time_zone);
exception
  when unique_violation then
    perform set_config('clarity.booking', '', true);
    return jsonb_build_object('status', 'taken');
  when check_violation then
    perform set_config('clarity.booking', '', true);
    return jsonb_build_object('status', 'cooling', 'bookable_from', public._link_bookable_from(l.profile_id));
end;
$$;
revoke all on function public.link_move(text, timestamptz, boolean) from public;
grant execute on function public.link_move(text, timestamptz, boolean) to anon, authenticated;

-- Cancels the link's session (as 051's my_session_cancel, with the agreement's own notice). Cancelled, it hands back the
-- client's own booking link (book_token) while their package has a session to book.
-- status: cancelled | late | not_found.
create or replace function public.link_cancel(p_token text, p_late_ok boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  m record;
  s public.coach_sessions%rowtype;
  v_late boolean;
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) <> 'open' or l.kind <> 'session' then return jsonb_build_object('status', 'not_found'); end if;
  select * into m from public._link_coaching(l.profile_id);
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  select * into s from public.coach_sessions x
   where x.id = l.target_id and x.profile_id = m.profile_id and x.coach_id = m.coach_id and x.outcome is null and x.starts_at > now() for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  v_late := s.starts_at - now() < make_interval(hours => m.notice_hours);
  if v_late and not coalesce(p_late_ok, false) then return jsonb_build_object('status', 'late', 'late', true); end if;
  perform set_config('clarity.booking', 'on', true);
  update public.coach_bookings set status = 'cancelled', cancelled_at = now(), late_cancel = v_late where session_id = s.id and status = 'booked';
  delete from public.coach_cal_items where session_id = s.id;
  if v_late then
    update public.coach_sessions set outcome = 'late_cancel', written_up_at = now() where id = s.id;
  else
    delete from public.coach_sessions where id = s.id;
  end if;
  perform set_config('clarity.booking', '', true);
  update public.one_click_links set done_at = now(), done = 'cancelled',
    cancelled = jsonb_build_object('session_id', s.id, 'starts_at', s.starts_at, 'minutes', s.minutes, 'late', v_late,
                                   'invite_sent', s.invite_sent_at is not null, 'emailed_at', null)
   where id = l.id;
  perform public._coach_notify(m.coach_id, 'booking', m.name || ' cancelled a session',
    case when v_late then 'With under ' || m.notice_hours || ' hours’ notice.' end, 'session', s.id);
  -- "Book another time": the client's own booking link, while their package has a session to book.
  return jsonb_build_object('status', 'cancelled', 'late', v_late, 'invite_sent', s.invite_sent_at is not null,
    'book_token', case when m.engagement_id is not null and l.profile_email is not null
                        and (m.sessions_total is null or coalesce(m.sessions_held, 0)
                             + (select count(*) from public.coach_sessions y where y.engagement_id = m.engagement_id and y.outcome is null) < m.sessions_total)
                       then public._link_make(l.coach_id, l.profile_id, 'book', null) ->> 'token' end);
end;
$$;
revoke all on function public.link_cancel(text, boolean) from public;
grant execute on function public.link_cancel(text, boolean) to anon, authenticated;

-- Ask for a change, from a clause of the agreement the link opens (as 061's ask_agreement_change, with no account):
-- only while that version is sent and the newest, the words kept to 2,000 characters, at most one waiting ask a
-- clause and ten a version. The coach is told in the portal.
create or replace function public.link_ask_change(p_token text, p_clause text, p_words text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  v record;
  v_id uuid;
  v_clause text := left(coalesce(nullif(btrim(coalesce(p_clause, '')), ''), 'general'), 60);
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) <> 'open' or l.kind <> 'agreement' then
    raise exception 'That link isn’t working. Ask your coach for a new one.' using errcode = 'P0002';
  end if;
  select ver.id, ver.coach_id, ver.status, ver.version, a.current_version into v
    from public.agreement_versions ver join public.agreements a on a.id = ver.agreement_id
   where ver.id = l.target_id and a.profile_id = l.profile_id;
  if not found or v.status <> 'sent' or v.version <> v.current_version then
    raise exception 'This version can’t be changed now.' using errcode = 'CC409';
  end if;
  if char_length(btrim(coalesce(p_words, ''))) = 0 then
    raise exception 'Write what you’d like changed to carry on.' using errcode = '22023';
  end if;
  if exists (select 1 from public.agreement_change_requests r where r.version_id = v.id and r.clause_key = v_clause and r.answered_at is null) then
    raise exception 'You’ve asked for a change here already. % will send you a new version to sign.', coalesce(nullif(l.coach_first, ''), 'Your coach') using errcode = 'CC409';
  end if;
  if (select count(*) from public.agreement_change_requests r where r.version_id = v.id and r.answered_at is null) >= 10 then
    raise exception 'You’ve asked for ten changes already. % will send you a new version to sign.', coalesce(nullif(l.coach_first, ''), 'Your coach') using errcode = 'CC409';
  end if;
  insert into public.agreement_change_requests (version_id, coach_id, clause_key, words, asked_by)
  values (v.id, v.coach_id, v_clause, left(btrim(p_words), 2000), l.profile_user)
  returning id into v_id;
  perform public._coach_notify(l.coach_id, 'agreement', l.profile_name || ' asked for a change', left(btrim(p_words), 240), 'client', l.profile_id);
  return v_id;
end;
$$;
revoke all on function public.link_ask_change(text, text, text) from public;
grant execute on function public.link_ask_change(text, text, text) to anon, authenticated;

-- Signing by link (as 065's sign_agreement_v2, with no account): the version the link opens, sent and signed by the
-- coach, the newest, not run out, no change waiting, unchanged since it was read (the fingerprint), a real full name,
-- and a drawn or typed signature. The email address the link went to is kept as the signer's verified email, with the
-- date and time and the fingerprint. Once only.
create or replace function public.link_sign(p_token text, p_name text, p_image text, p_typed text, p_fingerprint text,
                                            p_start_now boolean default false, p_choice text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  v record;
  v_now timestamptz := now();
  v_print text;
  v_name text;
  v_self boolean;
  v_offered boolean;
  v_choice text;
  v_zone text;
  v_first record;
  v_amends boolean := false;
  -- The typed signature without invisible or direction marks (as the name), and it must hold a letter (the break-it
  -- tester, 1 Dec: three zero-width spaces signed).
  v_typed text := nullif(btrim(regexp_replace(coalesce(p_typed, ''), '[' || U&'\200B-\200F\202A-\202E\2060-\2069\FEFF\00AD\00A0' || ']', '', 'g')), '');
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) = 'ended' or l.kind <> 'agreement' then
    raise exception 'That link isn’t working. Ask your coach for a new one.' using errcode = 'P0002';
  end if;
  if public._link_state(l) = 'run_out' then
    raise exception 'This link has run out. Send yourself a new one to sign.' using errcode = 'CC409';
  end if;
  select ver.*, a.current_version, a.profile_id as a_profile, a.kind as a_kind, a.agreement_kind as a_agreement_kind, a.status as a_status,
         a.coach_id as a_coach, p.coach_id as p_coach
    into v
    from public.agreement_versions ver
    join public.agreements a on a.id = ver.agreement_id
    join public.client_profiles p on p.id = a.profile_id
   where ver.id = l.target_id and a.profile_id = l.profile_id
   for update of ver;
  if not found or v.a_kind <> 'coaching' or v.a_coach is distinct from v.p_coach then
    raise exception 'That agreement isn’t yours to sign.' using errcode = '42501';
  end if;
  if v.status = 'signed' then
    raise exception 'This agreement is already signed.' using errcode = 'CC409';
  end if;
  if v.status <> 'sent' or v.coach_signed_at is null or v.version <> v.current_version or v.a_status in ('cancelled', 'expired') then
    raise exception 'This version can’t be signed. Ask your coach for the newest one.' using errcode = 'CC409';
  end if;
  v_zone := l.profile_zone;
  if v.expires_on is not null and v.expires_on < (v_now at time zone v_zone)::date then
    raise exception 'This agreement has run out. Ask your coach to open it again.' using errcode = 'CC409';
  end if;
  if exists (select 1 from public.agreement_change_requests r where r.version_id = v.id and r.answered_at is null) then
    raise exception 'You asked for a change to this agreement. Your coach will send you a new version to sign.' using errcode = 'CC409';
  end if;
  v_print := public._link_print(v.id);
  if p_fingerprint is distinct from v_print then
    raise exception 'This agreement changed since you opened it. Open it again to read the newest version.' using errcode = 'CC409';
  end if;
  v_name := btrim(regexp_replace(coalesce(p_name, ''), '[' || U&'\200B-\200F\202A-\202E\2060-\2069\FEFF\00AD' || ']', '', 'g'));
  if char_length(v_name) < 3 or char_length(v_name) > 160 or v_name !~ '[[:alpha:]]' or v_name ~ '[<>{}]' then
    raise exception 'Type your full name to sign.' using errcode = '22023';
  end if;
  if (p_image is null or p_image = '') = (v_typed is null) then
    raise exception 'Draw your signature, or type it instead.' using errcode = '22023';
  end if;
  if p_image is not null and p_image <> '' and (p_image !~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' or char_length(p_image) not between 200 and 300000) then
    raise exception 'Draw your signature, or type it instead.' using errcode = '22023';
  end if;
  if v_typed is not null and (char_length(v_typed) not between 3 and 160 or v_typed ~ '[<>{}]' or v_typed !~ '[[:alpha:]]') then
    raise exception 'Draw your signature, or type it instead.' using errcode = '22023';
  end if;

  v_self := v.funded_by is null;
  v_offered := v_self and coalesce((v.terms ->> 'offerUpfront')::boolean, true)
    and (coalesce(v.terms ->> 'kind', v.a_agreement_kind) = 'retainer'
         or (coalesce(v.terms ->> 'kind', v.a_agreement_kind) = 'sessions' and coalesce(v.terms ->> 'settle', 'equal') <> 'full'));
  v_choice := case when v_offered then coalesce(case when p_choice in ('upfront', 'plan') then p_choice end,
                                                case when v.terms ->> 'choice' in ('upfront', 'plan') then v.terms ->> 'choice' end, 'upfront') end;
  select f.start_now, f.settle_choice into v_first
    from public.agreement_versions f
   where f.agreement_id = v.agreement_id and f.id <> v.id and f.client_signed_at is not null
   order by f.client_signed_at asc limit 1;
  if found then
    v_amends := true;
    v_choice := case when v_offered then v_first.settle_choice end;
  end if;

  insert into public.link_signatures (coach_id, version_id, link_id, image, typed_name)
  values (v.coach_id, v.id, l.id, case when v_typed is null then p_image end, v_typed);
  update public.agreement_versions set status = 'signed', client_signed_at = v_now, client_signature_id = null,
    signed_name = v_name, signed_email = l.email, signed_user_id = null, fingerprint = v_print,
    start_now = case when v_self and not v_amends then coalesce(p_start_now, false) end,
    start_now_at = case when v_self and not v_amends and coalesce(p_start_now, false) then v_now end,
    settle_choice = v_choice
  where id = v.id;
  update public.agreement_versions set status = 'superseded' where agreement_id = v.agreement_id and id <> v.id and status in ('sent', 'signed');
  update public.agreements set status = 'signed', updated_at = v_now where id = v.agreement_id;
  update public.one_click_links set done_at = v_now, done = 'signed' where id = l.id;
  insert into public.coach_notifications (coach_id, kind, title, detail, item_kind, item_id)
  values (v.coach_id, 'agreement', left(l.profile_name || ' signed their agreement', 160), left(coalesce(v.terms->>'coaching', ''), 240), 'client', l.profile_id);
  return jsonb_build_object('signed_at', v_now, 'fingerprint', v_print, 'version', v.version, 'version_id', v.id,
                            'start_now', case when v_self and not v_amends then coalesce(p_start_now, false) end,
                            'settle_choice', v_choice, 'self_funded', v_self, 'amends', v_amends);
end;
$$;
revoke all on function public.link_sign(text, text, text, text, text, boolean, text) from public;
grant execute on function public.link_sign(text, text, text, text, text, boolean, text) to anon, authenticated, service_role;

-- =============================================================================
-- 5. A quote's options (M29: "Choose your option", only when the coach lets them choose)
-- =============================================================================
-- Accepting a quote with an option other than the agreement's own (the server's, from the quote page): as 065's
-- quote_accept, with the version's terms first made from that option. The option must be one the coach offered
-- (terms.quote.choose, terms.quote.options), and only the option's own keys may differ from the terms as sent: its
-- months, coaching sessions, total and end, and its name. The terms' total, months and sessions must be the option's;
-- the wording and the amount to settle (with any extras and the way of settling) are the server's, worked out from those
-- terms as quote_accept's are. The owner's approval is checked against the version as sent. Hands back the version's id.
create or replace function public.quote_accept_option(p_token text, p_extras text[], p_choice text, p_option text, p_terms jsonb,
                                                      p_clauses jsonb, p_total_minor bigint)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  q record;
  v_now timestamptz := now();
  v_today date := (now() at time zone 'Europe/London')::date;
  v_offered text[];
  v_extras text[] := coalesce(p_extras, '{}');
  v_choice text;
  v_opt jsonb;
  v_allowed text[] := array['coaching', 'blocks', 'months', 'priceMode', 'totalMinor', 'discounts', 'endsOn', 'endsPicked', 'optionChosen',
                            'termTotal', 'gbpMinor', 'extrasChosen', 'choice'];
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'That quote isn''t there.' using errcode = 'P0002';
  end if;
  select qq.*, v.terms, v.status as v_status, v.funded_by, v.version as v_version, v.clauses as v_clauses, v.total_minor as v_total,
         v.overrides as v_overrides, v.currency as v_currency
    into q
    from public.agreement_quotes qq
    join public.agreement_versions v on v.id = qq.version_id
   where qq.share_token = p_token
   for update of qq;
  if not found then
    raise exception 'That quote isn''t there.' using errcode = 'P0002';
  end if;
  if q.status = 'accepted' then
    raise exception 'This quote is already accepted.' using errcode = 'CC409';
  end if;
  if q.status <> 'sent' or (q.valid_until is not null and q.valid_until < v_today) or q.v_status <> 'draft' then
    raise exception 'This quote has run out. Ask your coach to open it again.' using errcode = 'CC409';
  end if;
  if coalesce((q.terms #>> '{quote,choose}')::boolean, false) is not true then
    raise exception 'This quote has one option.' using errcode = '22023';
  end if;
  select o into v_opt from jsonb_array_elements(coalesce(q.terms #> '{quote,options}', '[]'::jsonb)) o where o ->> 'key' = p_option limit 1;
  if v_opt is null or p_option not in ('b', 'c') or coalesce((v_opt ->> 'totalMinor')::numeric, 0) < 100
     or coalesce((v_opt ->> 'sessions')::numeric, 0) not between 1 and 200 or coalesce((v_opt ->> 'months')::numeric, 0) not between 1 and 24 then
    raise exception 'Choose one of the options offered.' using errcode = '22023';
  end if;
  -- The amount settled: the option's total, less at most up front's 5%, plus at most every extra offered and visit days.
  if p_total_minor < floor((v_opt ->> 'totalMinor')::numeric * 0.95)
     or p_total_minor > (v_opt ->> 'totalMinor')::numeric
        + coalesce((select sum(coalesce((e ->> 'priceMinor')::numeric, 0)) from jsonb_array_elements(coalesce(q.terms -> 'extrasOffered', '[]'::jsonb)) e), 0)
        + coalesce((q.terms #>> '{visitDays,n}')::numeric * (q.terms #>> '{visitDays,rateMinor}')::numeric, 0)
     or (p_terms ->> 'priceMode') is distinct from 'total' or jsonb_typeof(p_terms -> 'discounts') is distinct from 'array'
     or jsonb_array_length(p_terms -> 'discounts') > 0 then
    raise exception 'That option doesn''t match the quote.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_terms) is distinct from 'object' or pg_column_size(p_terms) > 60000
     or (p_terms - v_allowed) is distinct from (q.terms - v_allowed)
     or (p_terms ->> 'totalMinor') is distinct from (v_opt ->> 'totalMinor')
     or (p_terms ->> 'months') is distinct from (v_opt ->> 'months')
     or (select coalesce(sum((b ->> 'n')::integer), 0) from jsonb_array_elements(coalesce(p_terms -> 'blocks', '[]'::jsonb)) b)::text is distinct from (v_opt ->> 'sessions') then
    raise exception 'That option doesn''t match the quote.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_clauses) is distinct from 'array' or jsonb_array_length(p_clauses) = 0 or pg_column_size(p_clauses) > 60000
     or p_total_minor is null or p_total_minor not between 0 and 100000000 then
    raise exception 'The quote couldn''t be turned into the agreement.' using errcode = '22023';
  end if;
  select coalesce(array_agg(e ->> 'key'), '{}') into v_offered from jsonb_array_elements(coalesce(q.terms -> 'extrasOffered', '[]'::jsonb)) e;
  if cardinality(v_extras) > 20 or exists (select 1 from unnest(v_extras) x where not x = any (v_offered)) then
    raise exception 'Only the extras offered can be chosen.' using errcode = '22023';
  end if;
  if not public._agreement_send_ok(q.agreement_id, q.v_version, coalesce(q.terms ? 'kind', false),
                                   public._version_print(q.terms, q.v_clauses, q.v_total, q.v_overrides, q.v_currency, q.funded_by)) then
    raise exception 'This quote isn''t ready to accept yet. Ask your coach to send it again.' using errcode = 'CC409';
  end if;
  v_choice := case when q.funded_by is null and coalesce((q.terms ->> 'offerUpfront')::boolean, true) and p_choice in ('upfront', 'plan')
                   then p_choice end;
  update public.agreement_versions
     set terms = p_terms || jsonb_build_object('extrasChosen', to_jsonb(v_extras), 'choice', v_choice, 'optionChosen', p_option),
         clauses = p_clauses, total_minor = p_total_minor, send_as = 'agreement', status = 'sent',
         coach_signed_at = v_now, coach_signature_id = coalesce(q.coach_signature_id, coach_signature_id), sent_at = v_now,
         expires_on = v_today + coalesce(nullif(q.terms ->> 'expiryDays', '')::integer, 30)
   where id = q.version_id;
  update public.agreements set status = 'sent', current_version = (select v.version from public.agreement_versions v where v.id = q.version_id),
    updated_at = v_now where id = q.agreement_id and status in ('draft', 'sent', 'expired');
  update public.agreement_quotes set status = 'accepted', accepted_at = v_now, accepted_extras = v_extras, accepted_choice = v_choice
   where id = q.id;
  return q.version_id;
end;
$$;
revoke all on function public.quote_accept_option(text, text[], text, text, jsonb, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.quote_accept_option(text, text[], text, text, jsonb, jsonb, bigint) to service_role;

-- =============================================================================
-- 6. 065's list of the coach's tables, with 073's
-- =============================================================================
do $list$
declare
  v_src text;
begin
  select pg_get_functiondef('public.coach_code_tables()'::regprocedure) into v_src;
  if position('one_click_links' in v_src) = 0 then
    v_src := replace(v_src, '(''fx_reference_rates'', ''closed'')',
                     '(''fx_reference_rates'', ''closed''),' || chr(10) || '    -- 073 (one-click links)' || chr(10)
                     || '    (''one_click_links'', ''coach''), (''link_signatures'', ''closed'')');
    if position('one_click_links' in v_src) = 0 then
      raise exception '073 couldn''t add its tables to coach_code_tables().';
    end if;
    execute v_src;
  end if;
end
$list$;
revoke all on function public.coach_code_tables() from public, anon;
grant execute on function public.coach_code_tables() to authenticated, service_role;

select public.record_migration(73, '073_one_click_links');

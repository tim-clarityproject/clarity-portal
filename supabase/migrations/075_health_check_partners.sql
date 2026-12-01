-- =============================================================================
-- 075: Health Check partners (Tim, 1 Dec 2026; fix-list-2.md, part B).
--
-- A partner signs in to Clarity Coach, with the same 6-digit code as every coach, but can do one thing: make and send
-- outside Strategic Alignment Health Check links to their own contacts, and see the list and the results of the links
-- they made. Nothing else: no clients, money, calendar, leads, business, other coaches or anyone else's links. A
-- partner's guest's answers go to the partner alone; the owner sees only that a Health Check is finished.
--
--   1. coaches.role takes 'partner' (beside 'owner' and 'coach'). A partner never holds a client, and a coach with
--      current clients can't be made a partner.
--   2. coach_code_ok() is false for a partner. Every coach rule, the restrictive "needs the 6-digit code" layer on every
--      coach table, is_coach(), my_coach_id(), the coach's functions and the coach file store ask it (054, 055), so a
--      partner reads and writes no coach row anywhere, whatever they call. Signing in (053's and 055's functions) does
--      not ask it, so a partner signs in as a coach does.
--   3. partner_code_ok(): the same check of the 6-digit code, for an active partner only, asked by the partner's own
--      functions: partner_hc_create, partner_hc_list and partner_hc_answers, each for the partner's own links only.
--   4. alignment_sender(token): the first name of the coach or partner who sent a link, for the guest's welcome
--      ("Adie sent you this."), and nothing else.
--   5. partner_hc_counts(): for the owner, each partner's links sent and finished, as counts. Never an answer, a name or
--      an email.
--
-- Additive and safe to run twice. Needs 036 and 044 (the outside Health Check's coach links), 053 and 055 (the code).
-- Tests: supabase/075_health_check_partners_test.sql and supabase/075_health_check_partners_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.coach_code_ok()') is null or to_regprocedure('public._coach_auth_session_ok(timestamptz)') is null
     or to_regprocedure('public.alignment_coach_answers(text)') is null or to_regprocedure('public._alignment_first_name(uuid)') is null then
    raise exception '075 needs 044, 053 and 055 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 0. a partner's links stay the partner's
-- Set on every link a partner makes or held when they became one, and never cleared: a link whose partner's account is
-- deleted (coach_user_id set null) is never treated as an older link the owner reads (the break-it tester).
alter table public.alignment_sessions add column if not exists partner_owned boolean not null default false;

-- ---------------------------------------------------------------- 1. the role
do $$
declare
  n text;
begin
  for n in
    select conname from pg_constraint
     where conrelid = 'public.coaches'::regclass and contype = 'c' and conname <> 'coaches_role_ok'
       and pg_get_constraintdef(oid) ~ 'role'
  loop
    execute format('alter table public.coaches drop constraint %I', n);
  end loop;
  if not exists (select 1 from pg_constraint where conrelid = 'public.coaches'::regclass and conname = 'coaches_role_ok') then
    alter table public.coaches add constraint coaches_role_ok check (role in ('owner', 'coach', 'partner'));
  end if;
end
$$;
comment on column public.coaches.role is
  'owner, coach (an associate) or partner (075: makes and sends outside Health Check links and reads their own results; nothing else).';

-- A coach with current clients can't become a partner (they'd lose sight of them); a partner never holds a client.
create or replace function public.coaches_partner_075()
returns trigger
language plpgsql
security definer -- sees every coach's clients, whoever makes the change (the break-it tester: the owner's rights hid them)
set search_path = ''
as $$
begin
  if new.role = 'partner' and (tg_op = 'INSERT' or old.role is distinct from 'partner') then
    if exists (select 1 from public.client_profiles p where p.coach_id = new.id and p.merged_into is null and coalesce(p.status, '') <> 'past') then
      raise exception 'This coach still has clients, so they can''t be a partner. Move their clients first.' using errcode = '23514';
    end if;
    -- Their links are a partner's from now on: never handed to the owner, even if their account goes (section 6).
    if to_regclass('public.alignment_sessions') is not null and new.user_id is not null then
      update public.alignment_sessions set partner_owned = true where coach_user_id = new.user_id and not partner_owned;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.coaches_partner_075() from public, anon, authenticated, service_role;
drop trigger if exists coaches_partner_075 on public.coaches;
create trigger coaches_partner_075 before insert or update of role on public.coaches
  for each row execute function public.coaches_partner_075();

create or replace function public.client_profiles_no_partner_075()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.coach_id is not null and exists (select 1 from public.coaches c where c.id = new.coach_id and c.role = 'partner') then
    raise exception 'A Health Check partner doesn''t hold clients.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.client_profiles_no_partner_075() from public, anon, authenticated, service_role;
drop trigger if exists client_profiles_no_partner_075 on public.client_profiles;
create trigger client_profiles_no_partner_075 before insert or update of coach_id on public.client_profiles
  for each row execute function public.client_profiles_no_partner_075();

-- Nor covers a client, nor is anyone's coach in coach_clients (the break-it tester).
create or replace function public.no_partner_coach_075()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid := case when tg_table_name = 'coach_cover' then (to_jsonb(new) ->> 'cover_coach_id')::uuid else (to_jsonb(new) ->> 'coach_id')::uuid end;
begin
  if v_coach is not null and exists (select 1 from public.coaches c where c.id = v_coach and c.role = 'partner') then
    raise exception 'A Health Check partner doesn''t hold clients.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.no_partner_coach_075() from public, anon, authenticated, service_role;
do $$
begin
  if to_regclass('public.coach_cover') is not null then
    drop trigger if exists coach_cover_no_partner_075 on public.coach_cover;
    create trigger coach_cover_no_partner_075 before insert or update on public.coach_cover
      for each row execute function public.no_partner_coach_075();
  end if;
  if to_regclass('public.coach_clients') is not null then
    drop trigger if exists coach_clients_no_partner_075 on public.coach_clients;
    create trigger coach_clients_no_partner_075 before insert or update on public.coach_clients
      for each row execute function public.no_partner_coach_075();
  end if;
end
$$;

-- ---------------------------------------------------------------- 2. no coach row for a partner
-- 055's coach_code_ok, unchanged but for its first check: a partner is never "a coach with the code".
create or replace function public.coach_code_ok()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_reset timestamptz;
  v_ended timestamptz;
begin
  if coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    return false;
  end if;
  -- 075: a Health Check partner reads and writes no coach row (their own functions ask partner_code_ok).
  if exists (select 1 from public.coaches c where c.user_id = (select auth.uid()) and c.role = 'partner') then
    return false;
  end if;
  select a.last_reset_at, a.others_ended_at into v_reset, v_ended
    from public.coach_authenticators a where a.user_id = (select auth.uid());
  if v_reset is null and v_ended is null then
    return true;
  end if;
  return public._coach_auth_session_ok(v_reset);
end;
$$;

-- ---------------------------------------------------------------- 3. the partner's own check and functions
create or replace function public.partner_code_ok()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_reset timestamptz;
  v_ended timestamptz;
begin
  if coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    return false;
  end if;
  if not exists (select 1 from public.coaches c where c.user_id = (select auth.uid()) and c.role = 'partner' and c.active) then
    return false;
  end if;
  select a.last_reset_at, a.others_ended_at into v_reset, v_ended
    from public.coach_authenticators a where a.user_id = (select auth.uid());
  if v_reset is null and v_ended is null then
    return true;
  end if;
  return public._coach_auth_session_ok(v_reset);
end;
$$;
revoke all on function public.partner_code_ok() from public, anon;
grant execute on function public.partner_code_ok() to authenticated;

-- A new link, the partner's own (the same link and code as 036's create_alignment_session makes, for the partner).
create or replace function public.partner_hc_create(p_label text, p_email text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me       uuid := (select auth.uid());
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- no 0 O 1 I L
  v_token    text;
  v_code     text := '';
  v_byte     integer;
  -- No control, zero-width or direction-changing characters (the break-it tester), then one space for any run.
  v_label    text := btrim(regexp_replace(regexp_replace(coalesce(p_label, ''), '[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]', '', 'g'), '\s+', ' ', 'g'));
  v_email    text := lower(btrim(coalesce(p_email, '')));
  v_coach    text;
begin
  if v_me is null or not public.partner_code_ok() then
    raise exception 'Only a Health Check partner can do this.' using errcode = '42501';
  end if;
  if v_label = '' or char_length(v_label) > 120 then
    raise exception 'Type the organisation’s name to carry on.' using errcode = '22023';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'Type their email to carry on.' using errcode = '22023';
  end if;
  -- At most 50 a day, so a lost sign-in can't fill the table; one at a time for each partner, so two at once can't pass it.
  perform pg_advisory_xact_lock(hashtext('partner_hc_create:' || v_me::text));
  if (select count(*) from public.alignment_sessions s where s.coach_user_id = v_me and s.created_at > now() - interval '1 day') >= 50 then
    raise exception 'That''s 50 links today, so try again tomorrow.' using errcode = 'CC429';
  end if;
  v_coach := public._alignment_first_name(v_me);
  v_token := regexp_replace(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_'), '\s', '', 'g');
  while char_length(v_code) < 6 loop
    v_byte := get_byte(extensions.gen_random_bytes(1), 0);
    if v_byte < 248 then
      v_code := v_code || substr(v_alphabet, (v_byte % 31) + 1, 1);
    end if;
  end loop;
  insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, created_by, coach_name, coach_user_id, partner_owned)
  values (v_token, extensions.crypt(v_code, extensions.gen_salt('bf')), v_label, v_email, 'partner', v_coach, v_me, true);
  return jsonb_build_object('token', v_token, 'access_code', v_code, 'link_path', '/health-check/' || v_token, 'coach_name', v_coach);
end;
$$;
revoke all on function public.partner_hc_create(text, text) from public, anon;
grant execute on function public.partner_hc_create(text, text) to authenticated;

-- The partner's own links, newest first: who and where, and how far each has got. Never another's.
create or replace function public.partner_hc_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not public.partner_code_ok() then
    raise exception 'Only a Health Check partner can do this.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'token', s.token, 'label', s.client_label, 'email', s.respondent_email, 'status', s.status,
      'created_at', s.created_at, 'completed_at', s.completed_at, 'shared', s.shared_with_coach,
      'disabled', coalesce(s.link_disabled, false)
    ) order by s.created_at desc)
    from public.alignment_sessions s
    where s.coach_user_id = v_me
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.partner_hc_list() from public, anon;
grant execute on function public.partner_hc_list() to authenticated;

-- One of the partner's own links, with its answers when the guest shared them (044's own rule: the link's coach alone).
create or replace function public.partner_hc_answers(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not public.partner_code_ok() then
    raise exception 'Only a Health Check partner can do this.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.alignment_sessions s where s.token = coalesce(p_token, '') and s.coach_user_id = v_me) then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  return public.alignment_coach_answers(p_token);
end;
$$;
revoke all on function public.partner_hc_answers(text) from public, anon;
grant execute on function public.partner_hc_answers(text) to authenticated;

-- ---------------------------------------------------------------- 3b. 044's coach answers, closed to a partner without the code
-- (the break-it tester: called straight, it gave a partner their guests' answers signed in without the code, switched off
-- or after an authenticator reset), and to the owner for a partner's link whose partner has gone.
create or replace function public.alignment_coach_answers(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me    uuid := (select auth.uid());
  v_owner boolean := false;
  s       public.alignment_sessions;
begin
  select * into s from public.alignment_sessions where token = coalesce(p_token, '');
  if v_me is null or not found then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  -- 075: a partner reads only with the code, switched on and not reset (partner_code_ok).
  if exists (select 1 from public.coaches c where c.user_id = v_me and c.role = 'partner') and not public.partner_code_ok() then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if s.coach_user_id is null and not s.partner_owned and to_regprocedure('public.is_owner()') is not null then
    execute 'select public.is_owner()' into v_owner;
  end if;

  if s.coach_user_id is distinct from v_me and not (s.coach_user_id is null and v_owner) then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if not s.shared_with_coach then
    return jsonb_build_object(
      'ok', true, 'shared', false, 'client_label', s.client_label, 'respondent_email', s.respondent_email,
      'status', s.status, 'updated_at', s.updated_at, 'completed_at', s.completed_at
    );
  end if;

  return jsonb_build_object(
    'ok', true, 'shared', true, 'client_label', s.client_label, 'respondent_email', s.respondent_email,
    'status', s.status, 'updated_at', s.updated_at, 'completed_at', s.completed_at, 'data', s.data
  );
end;
$$;
revoke all on function public.alignment_coach_answers(text) from public, anon, authenticated, service_role;
grant execute on function public.alignment_coach_answers(text) to authenticated;

-- 044's recipients for the finished email, saying too whether the link is a partner's: a partner's link with no coach
-- (their account gone) sends its answers to nobody, never to the owner list (api/_routes/alignment-email.js).
create or replace function public.alignment_recipients(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role  text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
  s       public.alignment_sessions;
begin
  if not (v_role = 'service_role' or (v_role = '' and (select auth.uid()) is null)) then
    raise exception 'Only the email server can do this.' using errcode = '42501';
  end if;
  select * into s from public.alignment_sessions where token = coalesce(p_token, '');
  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if not s.shared_with_coach then
    return jsonb_build_object('ok', false, 'error', 'private', 'partner_owned', s.partner_owned);
  end if;
  return jsonb_build_object(
    'ok', true,
    'coach_email', (select u.email from auth.users u where u.id = s.coach_user_id),
    'partner_owned', s.partner_owned
  );
end;
$$;
revoke all on function public.alignment_recipients(text) from public, anon, authenticated;
grant execute on function public.alignment_recipients(text) to service_role;

-- The links partners already hold (Adie's, once he is made a partner at go-live, are marked by the trigger above).
update public.alignment_sessions s set partner_owned = true
  from public.coaches c where c.user_id = s.coach_user_id and c.role = 'partner' and not s.partner_owned;

-- ---------------------------------------------------------------- 4. who sent the link, for the guest's welcome
create or replace function public.alignment_sender(p_token text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(btrim(s.coach_name), '')
    from public.alignment_sessions s
   where s.token = coalesce(p_token, '') and char_length(coalesce(p_token, '')) >= 32
     and s.coach_user_id is not null and not coalesce(s.link_disabled, false)
   limit 1;
$$;
revoke all on function public.alignment_sender(text) from public;
grant execute on function public.alignment_sender(text) to anon, authenticated;

-- ---------------------------------------------------------------- 5. the owner's view of partners: counts only
create or replace function public.partner_hc_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() then
    raise exception 'Only the owner can do this.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_object_agg(c.id::text, jsonb_build_object(
      'sent', (select count(*) from public.alignment_sessions s where s.coach_user_id = c.user_id),
      'finished', (select count(*) from public.alignment_sessions s where s.coach_user_id = c.user_id and s.status = 'complete')))
    from public.coaches c where c.role = 'partner'
  ), '{}'::jsonb);
end;
$$;
revoke all on function public.partner_hc_counts() from public, anon;
grant execute on function public.partner_hc_counts() to authenticated;

select public.record_migration(75, '075_health_check_partners');

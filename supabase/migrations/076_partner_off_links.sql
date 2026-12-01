-- =============================================================================
-- 076: a switched-off partner's links (the Friday pack, part 1; Tim's answer to fix list 2, 1 Dec 2026).
--
-- When the owner switches a Health Check partner off (coaches.active false, 049's coach_switch), or the partner's
-- account is deleted:
--   1. a link nobody has started yet (status 'invited') stops working. Every guest call that checks the link
--      (_alignment_auth: open, save, sharing, the email checks) answers 'ended' with the partner's first name, and the
--      page shows the run-out page: "This link has ended. Ask Adie for a new one.";
--   2. a guest who has already started (in_progress or complete) carries on and finishes, as before, and their answers
--      still go to the partner (044's rule: the link's coach);
--   3. nothing ever goes to the owner: alignment_recipients says 'partner_off', and the email server then sends the
--      owner no notice either (api/_routes/alignment-email.js).
-- Switching the partner back on opens their unstarted links again: nothing is stored, it's read each time.
--
--   alignment_link_ended(token): for the page before anything is typed, { ended, name } and nothing else.
--   alignment_sender(token): no name for an ended link (the welcome never says "Adie sent you this." over a dead link).
--   alignment_new_code_to_send: nothing for an ended link.
--   alignment_recipients also gives the coach's and the owner's Settings time zones (coach_zone, owner_zone), so the
--   finished emails they read write their days and times on their own clocks (the Friday pack, part 1: time zones).
--
-- An ordinary coach's links, and a link a coach turned off one by one (link_disabled), are unchanged.
-- Safe to run twice. Needs 044, 045, 049 (coach_settings) and 075.
-- Tests: supabase/076_partner_off_links_test.sql and supabase/076_partner_off_links_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.alignment_sender(text)') is null or to_regprocedure('public._alignment_auth(text,text,text)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'alignment_sessions' and column_name = 'partner_owned') then
    raise exception '076 needs 044, 045 and 075 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. is a link's partner gone?
-- True for a partner's link whose partner is switched off or whose account has gone: no active coach row holds it.
create or replace function public._alignment_partner_off(p_partner_owned boolean, p_coach_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_partner_owned, false)
     and not exists (select 1 from public.coaches c where p_coach_user is not null and c.user_id = p_coach_user and c.active);
$$;
revoke all on function public._alignment_partner_off(boolean, uuid) from public, anon, authenticated, service_role;

-- The first word of the name saved on the link, or null.
create or replace function public._alignment_first_word(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(left(split_part(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), ' ', 1), 60), '');
$$;
revoke all on function public._alignment_first_word(text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 2. every guest call: as 045, plus 'ended'
create or replace function public._alignment_auth(
  p_token text,
  p_email text,
  p_code  text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  s public.alignment_sessions;
  v_replaced boolean := false;
  v_name text;
begin
  select * into s
  from public.alignment_sessions
  where token = coalesce(p_token, '')
  for update;

  if not found or s.link_disabled then
    return jsonb_build_object(
      'ok', false, 'error', 'invalid',
      'message', 'Those details don’t match. Check the email and access code you were sent.');
  end if;

  -- 076: a switched-off partner's link nobody has started has ended. Said before the details are checked, so nothing
  -- is counted against them; the page already knows it from alignment_link_ended.
  if s.status = 'invited' and public._alignment_partner_off(s.partner_owned, s.coach_user_id) then
    v_name := public._alignment_first_word(s.coach_name);
    return jsonb_build_object(
      'ok', false, 'error', 'ended', 'name', v_name,
      'message', 'This link has ended. Ask ' || coalesce(v_name, 'the person who sent it') || ' for a new one.');
  end if;

  if s.locked_until is not null and s.locked_until > now() then
    return jsonb_build_object(
      'ok', false, 'error', 'locked',
      'message', 'Too many attempts. Please try again in a few minutes.');
  end if;

  if lower(btrim(coalesce(p_email, ''))) = s.respondent_email
     and crypt(upper(btrim(coalesce(p_code, ''))), s.access_code_hash) = s.access_code_hash then
    if s.failed_attempts <> 0 or s.locked_until is not null then
      update public.alignment_sessions
         set failed_attempts = 0, locked_until = null
       where id = s.id;
    end if;
    return jsonb_build_object('ok', true, 'id', s.id);
  end if;

  -- The code that was just replaced, while the new one waits for the guest.
  v_replaced := s.new_code is not null and s.replaced_code_hash is not null
    and lower(btrim(coalesce(p_email, ''))) = s.respondent_email
    and crypt(upper(btrim(coalesce(p_code, ''))), s.replaced_code_hash) = s.replaced_code_hash;

  -- Wrong details (the replaced code included): count it, and lock for 15
  -- minutes after 5 misses.
  if s.failed_attempts + 1 >= 5 then
    update public.alignment_sessions
       set failed_attempts = 0, locked_until = now() + interval '15 minutes'
     where id = s.id;
  else
    update public.alignment_sessions
       set failed_attempts = failed_attempts + 1
     where id = s.id;
  end if;

  if v_replaced then
    return jsonb_build_object(
      'ok', false, 'error', 'new_code',
      'message', 'Your access code has changed. Check your email for the new one.');
  end if;
  return jsonb_build_object(
    'ok', false, 'error', 'invalid',
    'message', 'Those details don’t match. Check the email and access code you were sent.');
end;
$$;
revoke all on function public._alignment_auth(text, text, text) from public, anon, authenticated, service_role;

-- 045's new code to send checks the link itself, not through _alignment_auth: as 045, plus the same 'ended'.
create or replace function public.alignment_new_code_to_send(
  p_token text,
  p_email text,
  p_code  text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role  text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
  s       public.alignment_sessions;
  v_code  text := upper(btrim(coalesce(p_code, '')));
  recent  jsonb;
begin
  -- the server (service role), or Tim in the SQL editor (no caller's claims)
  if not (v_role = 'service_role' or (v_role = '' and (select auth.uid()) is null)) then
    raise exception 'Only the email server can do this.' using errcode = '42501';
  end if;

  select * into s from public.alignment_sessions where token = coalesce(p_token, '') for update;
  if not found or s.link_disabled then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  -- 076: an ended partner's link sends nothing (a guest can choose Only you before their first answer saves).
  if s.status = 'invited' and public._alignment_partner_off(s.partner_owned, s.coach_user_id) then
    return jsonb_build_object('ok', false, 'error', 'ended');
  end if;
  -- The same lockout as every other call (018), so this can't be used to
  -- guess a code: 5 misses lock the link for 15 minutes.
  if s.locked_until is not null and s.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;
  if lower(btrim(coalesce(p_email, ''))) <> s.respondent_email
     or not (extensions.crypt(v_code, s.access_code_hash) = s.access_code_hash
             or (s.replaced_code_hash is not null and extensions.crypt(v_code, s.replaced_code_hash) = s.replaced_code_hash)) then
    if s.failed_attempts + 1 >= 5 then
      update public.alignment_sessions set failed_attempts = 0, locked_until = now() + interval '15 minutes' where id = s.id;
    else
      update public.alignment_sessions set failed_attempts = failed_attempts + 1 where id = s.id;
    end if;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if s.new_code is null then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  select coalesce(jsonb_agg(e), '[]'::jsonb) into recent
    from jsonb_array_elements_text(s.new_code_emails) as t(e)
   where e::timestamptz > now() - interval '1 hour';
  if jsonb_array_length(recent) >= 3 then
    return jsonb_build_object('ok', false, 'error', 'limit');
  end if;
  update public.alignment_sessions set new_code_emails = recent || to_jsonb(now()::text) where id = s.id;

  return jsonb_build_object(
    'ok', true,
    'respondent_email', s.respondent_email,
    'client_label', s.client_label,
    'code', s.new_code
  );
end;
$$;

revoke all on function public.alignment_new_code_to_send(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.alignment_new_code_to_send(text, text, text) to service_role;

-- ---------------------------------------------------------------- 3. the page, before anything is typed
create or replace function public.alignment_link_ended(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object('ended', true, 'name', public._alignment_first_word(s.coach_name))
      from public.alignment_sessions s
     where s.token = coalesce(p_token, '') and char_length(coalesce(p_token, '')) >= 32
       and not coalesce(s.link_disabled, false)
       and s.status = 'invited' and public._alignment_partner_off(s.partner_owned, s.coach_user_id)
     limit 1
  ), jsonb_build_object('ended', false));
$$;
revoke all on function public.alignment_link_ended(text) from public;
grant execute on function public.alignment_link_ended(text) to anon, authenticated;

-- 075's sender, with no name for an ended link.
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
     and not (s.status = 'invited' and public._alignment_partner_off(s.partner_owned, s.coach_user_id))
   limit 1;
$$;
revoke all on function public.alignment_sender(text) from public;
grant execute on function public.alignment_sender(text) to anon, authenticated;

-- ---------------------------------------------------------------- 4. the finished email: never the owner
-- As 075, plus 'partner_off': the link is a partner's and the partner is switched off or gone. The email server then
-- sends the answers to the partner alone (when they still have an address) and the owner nothing, not even the notice.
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
  v_off   boolean;
begin
  if not (v_role = 'service_role' or (v_role = '' and (select auth.uid()) is null)) then
    raise exception 'Only the email server can do this.' using errcode = '42501';
  end if;
  select * into s from public.alignment_sessions where token = coalesce(p_token, '');
  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  v_off := public._alignment_partner_off(s.partner_owned, s.coach_user_id);
  if not s.shared_with_coach then
    return jsonb_build_object('ok', false, 'error', 'private', 'partner_owned', s.partner_owned, 'partner_off', v_off);
  end if;
  return jsonb_build_object(
    'ok', true,
    'coach_email', (select u.email from auth.users u where u.id = s.coach_user_id),
    'partner_owned', s.partner_owned,
    'partner_off', v_off,
    -- The readers' own time zones, for the days and times in their emails (the Friday pack, part 1): the link's coach's
    -- Settings zone, and the owner's for the finished notice; null where none is set (the email then says UK time).
    'coach_zone', (select cs.time_zone from public.coaches c join public.coach_settings cs on cs.coach_id = c.id
                    where c.user_id = s.coach_user_id limit 1),
    'owner_zone', (select cs.time_zone from public.coaches c join public.coach_settings cs on cs.coach_id = c.id
                    where c.role = 'owner' and c.active order by c.id limit 1)
  );
end;
$$;
revoke all on function public.alignment_recipients(text) from public, anon, authenticated;
grant execute on function public.alignment_recipients(text) to service_role;

select public.record_migration(76, '076_partner_off_links');

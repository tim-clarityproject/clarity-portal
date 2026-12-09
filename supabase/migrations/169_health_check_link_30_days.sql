-- =============================================================================
-- 169: a Health Check link works for 30 days from sending (B244, cycle 28; NEXT.md 9 Dec 17:22, item 14).
--
-- The coach's and partner's Health Check email says "The link works for 30 days", but nothing ended a link. Now:
--   1. a link someone sent (a coach's or a partner's: coach_user_id is set) that nobody has started (status 'invited')
--      ends 30 days after it was sent: from when its email went (132's link_emailed_at), else from when it was made;
--   2. every guest call that checks the link answers 'ended' with the sender's first name, exactly as 076 does for a
--      switched-off partner, so the page shows "This link has ended. Ask Rowan for a new one.": _alignment_auth
--      (081's, the open, save, sharing and email checks), alignment_new_code_to_send, alignment_link_ended and
--      alignment_sender (076's), each with one condition widened and nothing else changed;
--   3. a guest who has started carries on and finishes, and a finished Health Check's results open with the link and
--      code at any time, as the finished email promises; a link someone made for themselves (no coach) never ends.
-- The sender's list reads "Works until Fri 8 Jan." from the same two times (src/pages/coach/partnerLines.js), with
-- "Send a new link". Nothing is stored: it is read each time, so no row changes.
-- Safe to run twice. Needs 076, 081 and 132.
-- Test: supabase/169_health_check_link_30_days_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public._alignment_partner_off(boolean, uuid)') is null or to_regprocedure('public._alignment_auth(text,text,text)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'alignment_sessions' and column_name = 'link_emailed_at') then
    raise exception '169 needs 076, 081 and 132 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. has an unstarted link ended?
-- 076's switched-off partner, or 30 days since it was sent (a link with a sender only).
create or replace function public._alignment_link_over(p_status text, p_partner_owned boolean, p_coach_user uuid, p_sent_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_status = 'invited'
     and (public._alignment_partner_off(p_partner_owned, p_coach_user)
          or (p_coach_user is not null and p_sent_at is not null and p_sent_at + interval '30 days' <= now()));
$$;
revoke all on function public._alignment_link_over(text, boolean, uuid, timestamptz) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 2. the guest calls, as 081 and 076, with the 30 days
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
  if public._alignment_link_over(s.status, s.partner_owned, s.coach_user_id, coalesce(s.link_emailed_at, s.created_at)) then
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
    -- 081: the visit counts towards the 2 years (at most one write an hour; updated_at is left alone).
    if s.last_visit_at is null or s.last_visit_at < now() - interval '1 hour' then
      update public.alignment_sessions set last_visit_at = now() where id = s.id;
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
  if public._alignment_link_over(s.status, s.partner_owned, s.coach_user_id, coalesce(s.link_emailed_at, s.created_at)) then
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
       and public._alignment_link_over(s.status, s.partner_owned, s.coach_user_id, coalesce(s.link_emailed_at, s.created_at))
     limit 1
  ), jsonb_build_object('ended', false));
$$;
revoke all on function public.alignment_link_ended(text) from public;
grant execute on function public.alignment_link_ended(text) to anon, authenticated;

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
     and not (public._alignment_link_over(s.status, s.partner_owned, s.coach_user_id, coalesce(s.link_emailed_at, s.created_at)))
   limit 1;
$$;
revoke all on function public.alignment_sender(text) from public;
grant execute on function public.alignment_sender(text) to anon, authenticated;

select public.record_migration(169, '169_health_check_link_30_days');

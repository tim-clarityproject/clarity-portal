-- =============================================================================
-- 094_coach_health_checks_and_contact_email.sql
-- Follow-up 14 (Tim, 7 Dec 2026, go-live day), items 5 and 6.
--
--   1. coach_hc_create(label, email): the owner or an associate coach sends the Strategic Alignment Health Check from
--      Guests' Send a tool, as a Health Check partner's Send a Health Check does (075's partner_hc_create): the
--      outside link with its access code, recorded with the coach as its coach (coach_user_id), so the guest's answers
--      go to whoever sent it (044's rule: the link's coach), never to a partner. Signed in with the 6-digit code
--      (is_coach()); a partner keeps their own function. At most 50 a day per coach, shared with partner_hc_create's
--      count (one table).
--   2. coach_hc_list(): the coach's own Health Check links, newest first (the owner: every coach's, never a partner's),
--      for Guests: who, where it has got, never an answer.
--   3. coach_save_contact_email(email): "Email clients see" in Settings, Your details. It is coaches.email, which every
--      email from the coach already sends as its Reply-To and the one-click pages offer; until now it was only the
--      email the coach was invited with, and nobody could change it.
--
-- No new column. Additive and safe to run twice. Needs 054 (is_coach) and 075 (partner_owned).
-- Tests: supabase/094_coach_health_checks_and_contact_email_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.is_coach()') is null or to_regprocedure('public._alignment_first_name(uuid)') is null
     or not exists (select 1 from pg_attribute where attrelid = 'public.alignment_sessions'::regclass and attname = 'partner_owned' and not attisdropped) then
    raise exception '094 needs 054 and 075 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. a coach sends a Health Check
create or replace function public.coach_hc_create(p_label text, p_email text)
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
  v_label    text := btrim(regexp_replace(regexp_replace(coalesce(p_label, ''), '[\u0000-\u001F\u007F​-‏‪-‮⁠-⁤﻿]', '', 'g'), '\s+', ' ', 'g'));
  v_email    text := lower(btrim(coalesce(p_email, '')));
  v_coach    text;
begin
  -- is_coach(): an active coach row and the 6-digit code given; a partner never passes it (075's coach_code_ok).
  if v_me is null or not public.is_coach() then
    raise exception 'Only a coach can do this.' using errcode = '42501';
  end if;
  if v_label = '' or char_length(v_label) > 120 then
    raise exception 'Type the organisation’s name to carry on.' using errcode = '22023';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'Type their email to carry on.' using errcode = '22023';
  end if;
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
  values (v_token, extensions.crypt(v_code, extensions.gen_salt('bf')), v_label, v_email, 'coach', v_coach, v_me, false);
  -- The coach's contact email (3 below), for the email's Reply-To: a guest's reply reaches the coach who sent it.
  return jsonb_build_object('token', v_token, 'access_code', v_code, 'link_path', '/health-check/' || v_token, 'coach_name', v_coach,
    'reply_to', (select nullif(btrim(c.email), '') from public.coaches c where c.user_id = v_me and c.active limit 1));
end;
$$;
revoke all on function public.coach_hc_create(text, text) from public, anon;
grant execute on function public.coach_hc_create(text, text) to authenticated;

-- ---------------------------------------------------------------- 2. the coach's Health Check links
create or replace function public.coach_hc_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me    uuid := (select auth.uid());
  v_owner boolean;
begin
  if v_me is null or not public.is_coach() then
    raise exception 'Only a coach can do this.' using errcode = '42501';
  end if;
  v_owner := public.is_owner();
  return coalesce((
    select jsonb_agg(x.j order by x.created_at desc)
    from (
      select s.created_at, jsonb_build_object(
        'token', s.token, 'label', s.client_label, 'email', s.respondent_email, 'status', s.status,
        'created_at', s.created_at, 'completed_at', s.completed_at, 'shared', s.shared_with_coach,
        'disabled', coalesce(s.link_disabled, false), 'mine', s.coach_user_id = v_me,
        'coach_first_name', public._alignment_first_name(s.coach_user_id)) as j
      from public.alignment_sessions s
      where s.coach_user_id is not null and not s.partner_owned
        and (s.coach_user_id = v_me or v_owner)
      order by s.created_at desc
      limit 200
    ) x
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.coach_hc_list() from public, anon;
grant execute on function public.coach_hc_list() to authenticated;

-- ---------------------------------------------------------------- 3. the email clients see
create or replace function public.coach_save_contact_email(p_email text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if (select auth.uid()) is null or not public.is_coach() then
    raise exception 'Only a coach can do this.' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$' or char_length(v_email) > 254 then
    raise exception 'That email doesn’t look right. Check it and try again.' using errcode = '22023';
  end if;
  update public.coaches set email = v_email, updated_at = now()
   where user_id = (select auth.uid()) and active;
end;
$$;
revoke all on function public.coach_save_contact_email(text) from public, anon;
grant execute on function public.coach_save_contact_email(text) to authenticated;

select public.record_migration(94, '094_coach_health_checks_and_contact_email');

-- =============================================================================
-- 179: a Health Check link nobody has started can be sent again (FP1, NEXT.md 9 Dec 18:22: "Need, as DocuSign: the
-- partner can resend a link"; cycle 29).
--
-- A link's access code is kept only as a hash (075, 094), so the one shown when it was made can never be read back,
-- and once its 30 days have run (169) the link has ended. DocuSign's Resend sends the same envelope again; here:
--   1. hc_link_send_again(p_token): the caller's own link only (coach_user_id), asked by a partner with the 6-digit
--      code (partner_code_ok) or a coach with it (is_coach), as 132's hc_link_emailed. Only while nobody has started it
--      (status 'invited') and it isn't switched off. The same link (its token, organisation and email) gets a new
--      access code, which is returned once, for the server's email or the page's Copy link and code; the old code stops
--      working at once (a lockout and any 045 reissue are cleared with it).
--   2. Its 30 days start again: created_at becomes now and link_emailed_at is cleared until the server says the new
--      email went (132), so the list reads "Link made today" or "Sent today" and "Works until" 30 days on, whether it
--      had ended or not (169 reads the same two times).
--   3. It counts towards the 50 links a day that 075 and 094 allow, so it can't be used to send without end.
-- No new column. Safe to run twice. Needs 045, 075, 094, 132 and 169.
-- Test: supabase/179_health_check_link_send_again_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.partner_code_ok()') is null or to_regprocedure('public.is_coach()') is null
     or to_regprocedure('public._alignment_first_name(uuid)') is null or to_regprocedure('public._alignment_new_code()') is null
     or to_regprocedure('public._alignment_link_over(text,boolean,uuid,timestamptz)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'alignment_sessions' and column_name = 'link_emailed_at') then
    raise exception '179 needs 045, 075, 094, 132 and 169 first.';
  end if;
end
$$;

create or replace function public.hc_link_send_again(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me   uuid := (select auth.uid());
  v_code text;
  s      public.alignment_sessions;
begin
  if v_me is null or not (public.partner_code_ok() or public.is_coach()) then
    raise exception 'Only the coach or partner who made the link can do this.' using errcode = '42501';
  end if;
  select * into s from public.alignment_sessions where token = coalesce(p_token, '') and coach_user_id = v_me for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if s.status is distinct from 'invited' then
    return jsonb_build_object('ok', false, 'error', 'started');
  end if;
  if coalesce(s.link_disabled, false) then
    return jsonb_build_object('ok', false, 'error', 'switched_off');
  end if;
  -- The 50 a day shared with partner_hc_create and coach_hc_create, one at a time for each sender.
  perform pg_advisory_xact_lock(hashtext('partner_hc_create:' || v_me::text));
  if (select count(*) from public.alignment_sessions x where x.coach_user_id = v_me and x.created_at > now() - interval '1 day') >= 50 then
    raise exception 'That''s 50 links today, so try again tomorrow.' using errcode = 'CC429';
  end if;
  v_code := public._alignment_new_code();
  update public.alignment_sessions
     set access_code_hash = extensions.crypt(v_code, extensions.gen_salt('bf')),
         replaced_code_hash = null,
         new_code = null,
         failed_attempts = 0,
         locked_until = null,
         created_at = now(),
         link_emailed_at = null
   where id = s.id;
  return jsonb_build_object('ok', true, 'token', s.token, 'access_code', v_code, 'link_path', '/health-check/' || s.token,
    'label', s.client_label, 'email', s.respondent_email, 'coach_name', public._alignment_first_name(v_me));
end;
$$;
revoke all on function public.hc_link_send_again(text) from public, anon;
grant execute on function public.hc_link_send_again(text) to authenticated;

select public.record_migration(179, '179_health_check_link_send_again');

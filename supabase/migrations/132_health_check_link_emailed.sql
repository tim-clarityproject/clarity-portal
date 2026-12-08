-- =============================================================================
-- 132: a Health Check link says "Sent" only once its email went (cycle 6, C5-10; as 123 did for invites).
--
-- Before it, a partner's list read "Sent today, not started yet." for every link they made, from the link's
-- created_at, though nothing is emailed from a preview or a developer's machine, and the email can fail on the live
-- site too (api/_routes/partner-health-check.js says emailed: false then, and the page offers the link and code to send
-- by hand). The list kept no record of which went.
--
--   1. alignment_sessions.link_emailed_at: when the link's email went. Set only by the server's
--      /api/partner-health-check, through hc_link_emailed, after the email provider said yes; never by a page.
--   2. hc_link_emailed(p_token): the caller's own link only (the partner or coach who made it: coach_user_id), asked
--      by a partner with the 6-digit code (partner_code_ok) or a coach with it (is_coach). Nothing else changes.
--   3. partner_hc_list() and coach_hc_list() carry 'emailed_at'. The partner's list reads "Sent today, not started
--      yet." only while it is there, and "Link made today, not started yet." otherwise (partnerStatusLine); the coach's
--      Tools sent row adds "Emailed …" as a tool link's does (healthCheckState).
-- Both lists are 075's and 094's exactly, with the one key added. Safe to run twice. Needs 075 and 094.
-- Tests: supabase/132_health_check_link_emailed_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.partner_code_ok()') is null or to_regprocedure('public.coach_hc_list()') is null
     or to_regprocedure('public._alignment_first_name(uuid)') is null then
    raise exception '132 needs 075 and 094 first.';
  end if;
end
$$;

alter table public.alignment_sessions add column if not exists link_emailed_at timestamptz;
comment on column public.alignment_sessions.link_emailed_at is
  'When the link''s email went (132): set by the server after the email provider said yes, never by a page. "Sent" shows only while it is set.';

-- ---------------------------------------------------------------- 1. the server marks a link emailed
create or replace function public.hc_link_emailed(p_token text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null or not (public.partner_code_ok() or public.is_coach()) then
    raise exception 'Only the coach or partner who made the link can do this.' using errcode = '42501';
  end if;
  update public.alignment_sessions
     set link_emailed_at = now()
   where token = p_token and coach_user_id = v_me;
end;
$$;
revoke all on function public.hc_link_emailed(text) from public, anon;
grant execute on function public.hc_link_emailed(text) to authenticated;

-- ---------------------------------------------------------------- 2. the partner's list (075's, with emailed_at)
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
      'disabled', coalesce(s.link_disabled, false), 'emailed_at', s.link_emailed_at
    ) order by s.created_at desc)
    from public.alignment_sessions s
    where s.coach_user_id = v_me
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.partner_hc_list() from public, anon;
grant execute on function public.partner_hc_list() to authenticated;

-- ---------------------------------------------------------------- 3. the coach's list (094's, with emailed_at)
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
        'coach_first_name', public._alignment_first_name(s.coach_user_id), 'emailed_at', s.link_emailed_at) as j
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

select public.record_migration(132, '132_health_check_link_emailed');

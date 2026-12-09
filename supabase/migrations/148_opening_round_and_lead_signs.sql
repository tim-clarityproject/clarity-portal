-- =============================================================================
-- 148: the coach portal's opening in one round (B53), a lead becomes a client when they sign (HubSpot's deal stages),
-- and a deleted lead's bookings linked back on Undo (cycle 8, coachb; NEXT.md 8 Dec 14:22 §2, h9's calls; 08:35's
-- "B53: yes, write the migration for one round"; 19:24 §4, h3).
--
--   1. coach_opening(p_page, p_from, p_to, p_today, p_since, p_profiles): the coach's own row (their role) and the
--      page's first screen (063's coach_first_screen_lean) in one answer. On a brand-new device the portal had to ask
--      the role first and the first screen only once it answered (a Health Check partner is refused the first screen,
--      075, and the refusal had filled 100's error log), so Clients drew after two rounds. With 148 it is one: the role
--      and the screen come back together, a partner, an associate stopped or someone who isn't a coach getting
--      { coach, screen: null } and never a refusal. Every row rule is the caller's own (security invoker); the screen is
--      063's, unchanged. A screen that can't be made for this caller (054's 6-digit code not given yet) is null with
--      its code in `screen_error`, so the portal falls back to asking as before.
--   2. A lead whose quote record is signed is won by the signing (agreements_lead_won): "New agreement" from a lead
--      keeps them a lead (136's quote record, now for an agreement too), and the client's signature, by link or in the
--      portal, makes them a client, as HubSpot moves a deal to Closed won. The lead takes its coach's Won stage, won_at
--      and won_profile_id (the record that carries the agreement), loses its next step, and a cold lead is warmed (054's
--      guard let through on purpose); its timeline gains a Won line saying it was signed. A lead already won, or merged
--      away, is left alone.
--   3. coach_lead_relink(p_lead, p_bookings): Undo of a lead's deletion puts its bookings' link back. A booking is the
--      server's to write (the coach can't save one), and its lead_id was set null when the lead went (051); this sets
--      it back for the coach's own bookings still unlinked, only to their own lead. The to-dos, timeline, automation
--      runs and the rest are put back by the portal itself (crm.js's leadDeletePlan).
-- Additive and safe to run twice. Needs 052, 061, 063 and 136.
-- Test: supabase/148_opening_round_and_lead_signs_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.coach_leads') is null or to_regclass('public.agreements') is null then
    raise exception '148 needs 052 and 061 first.';
  end if;
  if to_regprocedure('public.coach_first_screen_lean(text,timestamptz,timestamptz,date,timestamptz,uuid[])') is null then
    raise exception '148 needs 063 first.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'coach_leads' and column_name = 'quote_profile_id') then
    raise exception '148 needs 136 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the opening in one round (B53)
create or replace function public.coach_opening(
  p_page text,
  p_from timestamptz,
  p_to timestamptz,
  p_today date,
  p_since timestamptz,
  p_profiles uuid[] default '{}'
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_coach jsonb;
  v_screen jsonb := null;
  v_error text := null;
begin
  select to_jsonb(c) into v_coach from public.coaches c where c.user_id = (select auth.uid()) limit 1;
  if v_coach is not null and coalesce((v_coach ->> 'active')::boolean, false) and coalesce(v_coach ->> 'role', '') <> 'partner' and p_page is not null then
    begin
      v_screen := public.coach_first_screen_lean(p_page, p_from, p_to, p_today, p_since, coalesce(p_profiles, '{}'));
    exception when others then
      v_screen := null;
      v_error := sqlstate;
    end;
  end if;
  return jsonb_build_object('coach', v_coach, 'screen', v_screen, 'screen_error', v_error);
end;
$$;
revoke all on function public.coach_opening(text, timestamptz, timestamptz, date, timestamptz, uuid[]) from public, anon;
grant execute on function public.coach_opening(text, timestamptz, timestamptz, date, timestamptz, uuid[]) to authenticated;
comment on function public.coach_opening(text, timestamptz, timestamptz, date, timestamptz, uuid[]) is
  'The coach portal''s opening in one round (148, B53): the caller''s own coaches row and, for an active coach who is not a partner, 063''s first screen; never a refusal (screen null, with screen_error when it could not be made).';

-- ---------------------------------------------------------------- 2. signing makes a lead a client
create or replace function public.agreements_lead_won()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  l record;
  v_won uuid;
  v_was text;
begin
  if new.status <> 'signed' or new.profile_id is null or (tg_op = 'UPDATE' and old.status = 'signed') then
    return null;
  end if;
  for l in
    select * from public.coach_leads
     where quote_profile_id = new.profile_id and coach_id = new.coach_id and won_at is null and won_profile_id is null and merged_into is null
  loop
    select s.id into v_won from public.coach_lead_stages s where s.coach_id = l.coach_id and s.is_won limit 1;
    v_was := coalesce(current_setting('clarity.unsettle', true), '');
    perform set_config('clarity.unsettle', 'on', true);
    update public.coach_leads
       set won_at = now(), won_profile_id = new.profile_id, stage_id = coalesce(v_won, stage_id),
           next_step = null, next_step_on = null, next_step_time = null, cold_at = null, cold_reason = null, cold_check_on = null
     where id = l.id;
    perform set_config('clarity.unsettle', v_was, true);
    insert into public.coach_lead_events (coach_id, lead_id, kind, happened_at, happened_on, title, detail, data)
    values (l.coach_id, l.id, 'won', now(), public._coach_today(l.coach_id), 'Won', 'Signed their agreement.',
            jsonb_build_object('profile_id', new.profile_id, 'from', l.stage_id, 'agreement_id', new.id, 'by', 'signing'));
  end loop;
  return null;
end;
$$;
revoke all on function public.agreements_lead_won() from public, anon, authenticated;
drop trigger if exists agreements_lead_won on public.agreements;
create trigger agreements_lead_won after insert or update of status on public.agreements
  for each row execute function public.agreements_lead_won();

-- ---------------------------------------------------------------- 3. Undo of a lead's deletion: its bookings' link
create or replace function public.coach_lead_relink(p_lead uuid, p_bookings uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid := public.my_coach_id();
  n integer := 0;
begin
  if v_coach is null or not exists (select 1 from public.coach_leads l where l.id = p_lead and l.coach_id = v_coach) then
    return 0;
  end if;
  update public.coach_bookings b set lead_id = p_lead
   where b.id = any (coalesce(p_bookings, '{}')) and b.coach_id = v_coach and b.lead_id is null;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.coach_lead_relink(uuid, uuid[]) from public, anon;
grant execute on function public.coach_lead_relink(uuid, uuid[]) to authenticated;

select public.record_migration(148, '148_opening_round_and_lead_signs');

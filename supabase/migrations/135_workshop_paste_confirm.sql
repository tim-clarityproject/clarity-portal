-- =============================================================================
-- 135: a pasted attendee is emailed the confirmation only when the coach leaves "Email them the confirmation" ticked
-- (cycle 6, h9 item 9; NEXT.md 8 Dec 04:25 answer 6; Luma's import, which asks whether to email the guests).
--
--   1. workshop_attendees gains `confirm` (default true): whether the person, added by the coach's paste, gets 106's
--      confirmation and calendar invite. A registration on the public page always does (its default).
--   2. 106's workshop_attendees_notice queues no 'registered' or 'waiting' notice for a new row with confirm false.
--      A later change of status (the coach giving a waiting person a place, "Give it to …") is told as before, so a
--      person given a free place always gets the confirmation.
--   3. workshop_paste_confirm_ready() (signed in): the coach's workshop page asks once whether the tick can be honoured,
--      and shows it only then.
-- Safe to run twice. Needs 049 and 106.
-- Test: supabase/135_workshop_paste_confirm_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.workshop_attendees') is null or to_regclass('public.coach_invite_notices') is null
     or to_regprocedure('public._session_notice_wake()') is null then
    raise exception '135 needs 049 and 106 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the column
alter table public.workshop_attendees add column if not exists confirm boolean not null default true;
comment on column public.workshop_attendees.confirm is
  'Whether the person gets the confirmation and calendar invite when added (135): false when the coach pasted them with "Email them the confirmation" unticked. A later place given is told regardless.';

-- ---------------------------------------------------------------- 2. 106's trigger, with the tick
create or replace function public.workshop_attendees_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  w record;
  v_now boolean;
begin
  if new.status not in ('registered', 'waiting') then return null; end if;
  if tg_op = 'UPDATE' and old.status = new.status then return null; end if;
  -- 135: a pasted person the coach chose not to email.
  if tg_op = 'INSERT' and new.confirm is false then return null; end if;
  select x.id, x.coach_id, x.starts_at, x.cancelled_at into w from public.workshops x where x.id = new.workshop_id;
  if w.id is null or w.starts_at is null or w.starts_at <= now() or w.cancelled_at is not null then return null; end if;
  -- At once only for the person's own registration (a new row, or a place they had cancelled taken again); a place the
  -- coach gives from the waiting list waits for the page's Undo.
  v_now := new.source = 'page' and (tg_op = 'INSERT' or old.status = 'cancelled') and new.registered_at >= now() - interval '1 second';
  insert into public.coach_invite_notices (coach_id, what, workshop_id, attendee_id, due_at)
  values (w.coach_id, case when new.status = 'registered' then 'registered' else 'waiting' end, w.id, new.id,
          case when v_now then now() else now() + interval '15 seconds' end);
  if v_now then perform public._session_notice_wake(); end if;
  return null;
end;
$$;
revoke all on function public.workshop_attendees_notice() from public, anon, authenticated;

-- ---------------------------------------------------------------- 3. the page's ask
create or replace function public.workshop_paste_confirm_ready()
returns boolean
language sql
stable
set search_path = ''
as $$ select true; $$;
revoke all on function public.workshop_paste_confirm_ready() from public, anon;
grant execute on function public.workshop_paste_confirm_ready() to authenticated, service_role;

select public.record_migration(135, '135_workshop_paste_confirm');

-- =============================================================================
-- 173: the coach cancels one person's place at a workshop, and the person is told (cycle 29, B286; NEXT.md 9 Dec 18:22
-- item 4: "Eventbrite lets an organiser cancel an attendee and tells them. A tick 'Email [name] to say their place is
-- cancelled', ticked by default, as Void's 'Tell [client]…'").
--
--   1. workshop_attendees gains `coach_cancelled_at` (when the coach cancelled this place) and `tell_cancelled` (whether
--      the coach left the tick on). A person who cancels their own place from their link never touches either.
--   2. coach_invite_notices takes a new `what`, 'place_cancelled': one person's place, told to that person only.
--   3. 135's workshop_attendees_notice, word for word, and also: a place the coach has just cancelled with the tick on
--      queues 'place_cancelled', due after the page's Undo (15 seconds); an Undo (the place given back while that notice
--      still waits, coach_cancelled_at put back with it) removes the waiting notice and queues nothing else, so the person
--      hears nothing at all.
--   4. workshop_place_cancel_ready() (signed in): the page asks once whether the tick can be honoured, and shows Cancel
--      their place's tick only then (before 173 the columns aren't there, so the page writes nothing new).
-- The server (api/_inviteNotices.js, live site only) sends the email through src/lib/email/template.js. Safe to run
-- twice. Needs 049, 106 and 135.
-- Test: supabase/173_workshop_place_cancel_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.workshop_attendees') is null or to_regclass('public.coach_invite_notices') is null
     or to_regprocedure('public._session_notice_wake()') is null or to_regprocedure('public.workshop_paste_confirm_ready()') is null then
    raise exception '173 needs 049, 106 and 135 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the columns
alter table public.workshop_attendees add column if not exists coach_cancelled_at timestamptz;
alter table public.workshop_attendees add column if not exists tell_cancelled boolean not null default false;
comment on column public.workshop_attendees.coach_cancelled_at is
  'When the coach cancelled this person''s place (173). A person cancelling their own place never sets it.';
comment on column public.workshop_attendees.tell_cancelled is
  'Whether the coach left "Email [name] to say their place is cancelled" ticked when cancelling the place (173).';

-- ---------------------------------------------------------------- 2. the notice's kind
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.coach_invite_notices'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%what%' and conname <> 'coach_invite_notices_what_173'
  loop
    execute format('alter table public.coach_invite_notices drop constraint %I', c);
  end loop;
  if not exists (select 1 from pg_constraint where conname = 'coach_invite_notices_what_173') then
    alter table public.coach_invite_notices add constraint coach_invite_notices_what_173
      check (what in ('registered', 'waiting', 'moved', 'cancelled', 'asked', 'place_cancelled'));
  end if;
end
$$;

-- ---------------------------------------------------------------- 3. 135's trigger, with a place cancelled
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
  -- 173: the coach cancelled this place with the tick on: told after the page's Undo, to this person only.
  if tg_op = 'UPDATE' and new.status = 'cancelled' and old.status in ('registered', 'waiting') then
    if new.tell_cancelled is true and new.coach_cancelled_at is not null
       and new.coach_cancelled_at is distinct from old.coach_cancelled_at then
      select x.id, x.coach_id, x.starts_at, x.cancelled_at into w from public.workshops x where x.id = new.workshop_id;
      if w.id is not null and w.starts_at is not null and w.starts_at > now() and w.cancelled_at is null then
        insert into public.coach_invite_notices (coach_id, what, workshop_id, attendee_id, due_at)
        values (w.coach_id, 'place_cancelled', w.id, new.id, now() + interval '15 seconds');
      end if;
    end if;
    return null;
  end if;
  if new.status not in ('registered', 'waiting') then return null; end if;
  if tg_op = 'UPDATE' and old.status = new.status then return null; end if;
  -- 173: an Undo of the coach's cancel (the row put back as it was, coach_cancelled_at with it): a notice still waiting
  -- goes, and nothing else is said, so the person hears nothing at all, ticked or not.
  if tg_op = 'UPDATE' and old.status = 'cancelled' and old.coach_cancelled_at is not null
     and new.coach_cancelled_at is distinct from old.coach_cancelled_at then
    delete from public.coach_invite_notices n
     where n.attendee_id = new.id and n.what = 'place_cancelled' and n.done_at is null and n.claimed_at is null;
    return null;
  end if;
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
drop trigger if exists workshop_attendees_notice on public.workshop_attendees;
create trigger workshop_attendees_notice after insert or update of status on public.workshop_attendees
  for each row execute function public.workshop_attendees_notice();

-- ---------------------------------------------------------------- 4. the page's ask
create or replace function public.workshop_place_cancel_ready()
returns boolean
language sql
stable
set search_path = ''
as $$ select true; $$;
revoke all on function public.workshop_place_cancel_ready() from public, anon;
grant execute on function public.workshop_place_cancel_ready() to authenticated, service_role;

select public.record_migration(173, '173_workshop_place_cancel');

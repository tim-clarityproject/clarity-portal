-- =============================================================================
-- 138: a lead's person, and a lead who books a call sits in Call booked (cycle 7, h3; NEXT.md 8 Dec 12:40 items 1
-- and 3, Pipedrive's person and organisation on a deal; the sweep's B108).
--
--   1. coach_leads gains `first_name` and `last_name`: the lead's person, when there is one. `name` stays the lead's
--      title (the board's and the page's heading). A lead can be a person, an organisation (organisation_id or the
--      words in organisation), or both, and a role with no name yet (job_title, no person). The portal's sentences
--      name a lead by its person's first name, else the organisation's whole name, else the whole title: never the
--      first word of something that isn't a person's name ("Send Mount a quote", 12:40's bug 1).
--   2. public._lead_name_is_person(name, organisation, role): whether a title reads as a person's name (one to four
--      words, no figure or mark, no organisation's or role's word, no short all-capital word, not the organisation's
--      name or the role). The app's looksLikePerson (src/lib/coach/leadWho.js) is the same test.
--   3. The leads from before 138 take their person from their title by that test (a booking page's visitor, a contact,
--      most leads typed by hand); "Mount Sinai Rehab Dept Physician" stays a title with no person.
--   4. A lead inserted with no person (a booking page, an import, an older tab) is given one the same way.
--   5. B108: a call booked through a booking page or a single-use link moves its lead (not a client's) to the stage
--      named Call booked (else the stage after the first), never backwards, never a won or cold lead, and makes the
--      call its next step: the call's name, on its day and at its time on the coach's own clock (Pipedrive's
--      scheduler). A stage line goes on the lead's timeline. A move of the call moves the next step with it; a
--      cancelled call takes the next step away when it was that call.
-- Additive. Safe to run twice. Needs 051 and 052.
-- Test: supabase/138_lead_person_and_call_booked_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.coach_leads') is null or to_regclass('public.coach_bookings') is null or to_regclass('public.coach_lead_stages') is null then
    raise exception '138 needs 051 and 052 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the person
alter table public.coach_leads add column if not exists first_name text check (char_length(first_name) <= 120);
alter table public.coach_leads add column if not exists last_name text check (char_length(last_name) <= 120);
comment on column public.coach_leads.first_name is
  'The lead''s person''s first name (138), or null when the lead isn''t (yet) a named person: an organisation, or a role at one. name is the lead''s title. The portal names the lead by this, else the organisation''s name, else the whole title.';
comment on column public.coach_leads.last_name is 'The lead''s person''s last name (138), or null.';

-- ---------------------------------------------------------------- 2. the test
create or replace function public._lead_name_is_person(p_name text, p_organisation text, p_role text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  o text := lower(btrim(regexp_replace(coalesce(p_organisation, ''), '\s+', ' ', 'g')));
  r text := lower(btrim(regexp_replace(coalesce(p_role, ''), '\s+', ' ', 'g')));
  w text;
  words text[];
begin
  if n = '' then return false; end if;
  if o <> '' and left(lower(n), length(o)) = o then return false; end if;
  if r <> '' and position(r in lower(n)) > 0 then return false; end if;
  words := string_to_array(n, ' ');
  if array_length(words, 1) > 4 then return false; end if;
  if n ~ '[0-9,&/()@+:;!?#%*_=<>"{}|\\]' or position('[' in n) > 0 or position(']' in n) > 0 then return false; end if;
  foreach w in array words loop
    if w ~ '^[A-Z]{2,5}$' then return false; end if;
    if lower(translate(w, '.''’', '')) = any (array[
      'academy', 'agency', 'association', 'athletic', 'athletics', 'bank', 'board', 'capital', 'centre', 'center', 'clinic', 'club', 'co', 'college',
      'committee', 'company', 'consulting', 'council', 'department', 'dept', 'foundation', 'fc', 'group', 'health', 'holdings', 'hospital', 'inc',
      'institute', 'llc', 'llp', 'ltd', 'limited', 'medical', 'ministry', 'office', 'partners', 'plc', 'racing', 'rehab', 'rowing', 'school', 'services',
      'society', 'solutions', 'studio', 'team', 'trust', 'university', 'ventures',
      'ceo', 'cfo', 'coo', 'cto', 'chair', 'coach', 'director', 'doctor', 'founder', 'head', 'manager', 'nurse', 'physician', 'physio', 'surgeon', 'therapist'])
    then return false; end if;
  end loop;
  return true;
end;
$$;
revoke all on function public._lead_name_is_person(text, text, text) from public, anon;
grant execute on function public._lead_name_is_person(text, text, text) to authenticated;

-- ---------------------------------------------------------------- 3. the leads from before
update public.coach_leads l
   set first_name = split_part(btrim(regexp_replace(l.name, '\s+', ' ', 'g')), ' ', 1),
       last_name = nullif(btrim(substr(btrim(regexp_replace(l.name, '\s+', ' ', 'g')), length(split_part(btrim(regexp_replace(l.name, '\s+', ' ', 'g')), ' ', 1)) + 1)), '')
 where l.first_name is null and l.last_name is null
   and public._lead_name_is_person(l.name, coalesce(l.organisation, (select o.name from public.organisations o where o.id = l.organisation_id)), l.job_title);

-- ---------------------------------------------------------------- 4. a lead inserted with no person
create or replace function public.coach_leads_person()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n text;
begin
  if new.first_name is null and new.last_name is null
     and public._lead_name_is_person(new.name, coalesce(new.organisation, (select o.name from public.organisations o where o.id = new.organisation_id)), new.job_title) then
    n := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
    new.first_name := split_part(n, ' ', 1);
    new.last_name := nullif(btrim(substr(n, length(split_part(n, ' ', 1)) + 1)), '');
  end if;
  return new;
end;
$$;
revoke all on function public.coach_leads_person() from public, anon, authenticated;
drop trigger if exists coach_leads_person on public.coach_leads;
create trigger coach_leads_person before insert on public.coach_leads
  for each row execute function public.coach_leads_person();

-- ---------------------------------------------------------------- 5. B108: a booked call is the lead's next step
create or replace function public.coach_bookings_lead_step()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.coach_leads;
  v_zone text;
  v_stage public.coach_lead_stages;
  v_at public.coach_lead_stages;
  v_first uuid;
  v_name text;
  v_kind text;
  v_day date;
  v_time time;
  v_old_day date;
begin
  if new.lead_id is null or new.profile_id is not null or new.source not in ('page', 'link') then return null; end if;
  select * into l from public.coach_leads where id = new.lead_id;
  if l.id is null or l.won_at is not null or l.cold_at is not null or l.merged_into is not null then return null; end if;
  v_zone := public._cal_coach_zone(new.coach_id);
  v_day := (new.starts_at at time zone v_zone)::date;
  v_time := date_trunc('minute', (new.starts_at at time zone v_zone))::time;
  select i.kind into v_kind from public.coach_cal_items i where i.id = new.item_id;
  v_name := coalesce(case v_kind when 'chemistry' then 'Discovery call' when 'connection' then 'Connection call' end,
                     (select t.name from public.coach_call_types t where t.id = new.call_type_id), 'Call');

  if tg_op = 'UPDATE' then
    v_old_day := (old.starts_at at time zone v_zone)::date;
    -- Cancelled, or moved: only while the lead's next step is still this call (the coach may have typed another).
    if l.next_step is distinct from v_name or l.next_step_on is distinct from v_old_day then return null; end if;
    if new.status = 'cancelled' then
      update public.coach_leads set next_step = null, next_step_on = null, next_step_time = null where id = l.id;
    elsif new.starts_at is distinct from old.starts_at then
      update public.coach_leads set next_step_on = v_day, next_step_time = v_time where id = l.id;
    end if;
    return null;
  end if;

  if new.status <> 'booked' then return null; end if;
  -- The stage: Call booked by name, else the one after the first; never Won, never backwards.
  select s.* into v_stage from public.coach_lead_stages s
   where s.coach_id = new.coach_id and not s.is_won and lower(btrim(s.name)) = 'call booked' limit 1;
  if v_stage.id is null then
    select s.id into v_first from public.coach_lead_stages s where s.coach_id = new.coach_id and not s.is_won order by s.position, s.created_at limit 1;
    select s.* into v_stage from public.coach_lead_stages s
     where s.coach_id = new.coach_id and not s.is_won and s.id is distinct from v_first order by s.position, s.created_at limit 1;
  end if;
  select s.* into v_at from public.coach_lead_stages s where s.id = l.stage_id;
  if v_stage.id is not null and (v_at.id is null or (v_at.position, v_at.created_at) < (v_stage.position, v_stage.created_at)) then
    update public.coach_leads set stage_id = v_stage.id where id = l.id;
    insert into public.coach_lead_events (coach_id, lead_id, kind, happened_at, happened_on, title, data)
    values (l.coach_id, l.id, 'stage', now() + interval '1 second', public._coach_today(l.coach_id), 'Moved to ' || v_stage.name,
            jsonb_build_object('from', l.stage_id, 'to', v_stage.id, 'booking_id', new.id) || case when v_at.id is not null then jsonb_build_object('from_name', v_at.name) else '{}'::jsonb end);
  end if;
  -- The next step: this call, unless one already waits sooner.
  if l.next_step is null or l.next_step_on is null or l.next_step_on >= v_day then
    update public.coach_leads set next_step = v_name, next_step_on = v_day, next_step_time = v_time where id = l.id;
  end if;
  return null;
end;
$$;
revoke all on function public.coach_bookings_lead_step() from public, anon, authenticated;
drop trigger if exists coach_bookings_lead_step on public.coach_bookings;
create trigger coach_bookings_lead_step after insert or update of starts_at, status on public.coach_bookings
  for each row execute function public.coach_bookings_lead_step();

select public.record_migration(138, '138_lead_person_and_call_booked');

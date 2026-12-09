-- =============================================================================
-- 150_guest_coach_contact.sql
-- Cycle 8 (guest), C7-T11 (NEXT.md 8 Dec 17:22 §3.7): when a coach sent the link, a guest's Prepare for a difficult
-- conversation ends with "Want to talk this through with Alex?", a Reply by email to the coach's address and the
-- coach's booking page when they have one. The guest's page knows only what guest_link_info (042) gives it, so this
-- adds two things to it, for an open link only:
--   coach_email  the coach's "Email clients see" (coaches.email, 094), the address every email from the coach already
--                carries as its Reply-To and the one-click pages already offer; null without one.
--   book_key     the page key of the coach's first active call type open to someone new (makes_lead: the Discovery
--                call; coach_call_types, 051, in the coach's own order), the public booking page /book/<key> anyone
--                may open (booking_page, anon); null without one.
-- Nothing of the guest's is given (no email, code or id), as before. A link that has closed still gives coach_email, so
-- its page offers "Email Alex for a new link" rather than a dead end (rule 13), never book_key; an unknown token, nothing.
-- Replaces guest_link_info with the same answer plus these two keys; safe to run twice. Needs 042, 051 and 094.
--
-- B166 (NEXT.md 8 Dec 15:22 §3.6): on claim (a guest's work moving into the new account, 035's guest_claim), each
-- next step is filed as a to-do of the person's own day (134: no Strategy, no sprint, kept on its day by planned_on,
-- 107), on the day picked or else today (the app's day, 137):
--   Get unstuck            each written next step (form_data.next_steps[].text), today; its todo_id is kept on the step
--   Give difficult feedback  "Give the feedback", with where, on the day picked (whenOn, whenTime; today once passed)
--   Prepare for a difficult conversation  "Have the conversation", with where, on its day (when_on; today once passed)
--   (these two only when a day was picked: the commit. The Individual Performance Plan moves as 044 moves it.)
-- Only steps not yet filed (no todo_id), only the decisions that moved in this claim, so a second claim adds nothing.
-- guest_claim keeps its answer (how many rows moved); guest_claim_steps_filed() tells the page where the first went.
-- Needs 107, 134 and 137 too.
-- Test: supabase/150_guest_coach_contact_test.sql (local stand-in only, never anything hosted).
-- =============================================================================

do $needs$
begin
  if to_regprocedure('public.guest_link_info(text)') is null or to_regclass('public.coach_call_types') is null
     or to_regclass('public.coaches') is null or to_regprocedure('public._guest_claim(uuid,uuid)') is null
     or to_regprocedure('public.app_day(timestamp with time zone,text)') is null then
    raise exception '150 needs 042, 044, 051, 094, 107, 134 and 137 first.';
  end if;
end
$needs$;

create or replace function public.guest_link_info(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l public.guest_links;
  v_open boolean;
  v_coach public.coaches;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false);
  end if;
  select * into l from public.guest_links where token_hash = public._guest_hash(p_token);
  if l.id is null then
    return jsonb_build_object('ok', false);
  end if;
  v_open := (l.switched_off_at is null and l.expires_at > now());
  select * into v_coach from public.coaches c where c.user_id = l.coach_user_id and c.active limit 1;
  return jsonb_build_object(
    'ok', true,
    'tool', l.tool,
    'tool_label', (select t.label from public.guest_tools t where t.tool = l.tool),
    'coach_name', left(public._coach_first_name(l.coach_user_id), 60),
    'open', v_open,
    'coach_email', case when v_coach.id is not null then nullif(btrim(v_coach.email), '') end,
    'book_key', case when v_open and v_coach.id is not null then
      (select ct.page_key from public.coach_call_types ct
        where ct.coach_id = v_coach.id and ct.active and ct.makes_lead
        order by ct.position, ct.created_at limit 1) end);
end;
$$;

revoke all on function public.guest_link_info(text) from public, anon, authenticated;
grant execute on function public.guest_link_info(text) to anon, authenticated;

-- ---------------------------------------------------------------- B166: the next steps filed on claim
create or replace function public._guest_claim_steps(p_user uuid, p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  v_today date := public.app_day(now());
  v_steps jsonb;
  v_step jsonb;
  v_out jsonb;
  v_text text;
  v_day date;
  v_on text;
  v_time time;
  v_id uuid;
  n integer := 0;
  i integer;
begin
  if p_user is null or p_ids is null then
    return 0;
  end if;
  for d in select x.id, x.tool_type, x.form_data from public.decisions x
            where x.id = any (p_ids) and x.user_id = p_user and x.guest_id is null loop
    if d.tool_type = 'grow' and jsonb_typeof(d.form_data -> 'next_steps') = 'array' then
      v_out := '[]'::jsonb;
      for i in 0 .. jsonb_array_length(d.form_data -> 'next_steps') - 1 loop
        v_step := d.form_data -> 'next_steps' -> i;
        v_text := left(btrim(coalesce(v_step ->> 'text', '')), 300);
        if jsonb_typeof(v_step) = 'object' and v_text <> '' and coalesce(v_step ->> 'todo_id', '') = '' then
          insert into public.todos (user_id, strategy_id, text, source, source_id, planned_on)
          values (p_user, null, v_text, 'get_unstuck', d.id, v_today)
          returning id into v_id;
          v_step := v_step || jsonb_build_object('todo_id', v_id);
          n := n + 1;
        end if;
        v_out := v_out || jsonb_build_array(v_step);
      end loop;
      update public.decisions set form_data = form_data || jsonb_build_object('next_steps', v_out) where id = d.id;
    elsif d.tool_type in ('tough-conversation', 'difficult-conversation')
          and coalesce(d.form_data -> 'todo' ->> 'id', '') = '' then
      v_on := coalesce(d.form_data ->> 'whenOn', d.form_data ->> 'when_on', '');
      -- only a conversation they gave a day (the commit, 17:22): on that day, or today once it has passed
      continue when v_on !~ '^\d{4}-\d{2}-\d{2}$';
      v_day := v_today;
      v_time := null;
      if v_on::date >= v_today then
        v_day := v_on::date;
        if d.tool_type = 'tough-conversation' and coalesce(d.form_data ->> 'whenTime', '') ~ '^\d{2}:\d{2}$' then
          v_time := (d.form_data ->> 'whenTime')::time;
        end if;
      end if;
      v_text := left(concat_ws(', ',
        case when d.tool_type = 'tough-conversation' then 'Give the feedback' else 'Have the conversation' end,
        nullif(btrim(coalesce(d.form_data ->> 'whenWhere', d.form_data ->> 'when_where', '')), '')), 300);
      insert into public.todos (user_id, strategy_id, text, source, source_id, planned_on, planned_time)
      values (p_user, null, v_text, 'other_tool', d.id, v_day, v_time)
      returning id into v_id;
      update public.decisions set form_data = form_data || jsonb_build_object('todo', jsonb_build_object('id', v_id, 'where', 'day'))
       where id = d.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public._guest_claim_steps(uuid, uuid[]) from public, anon, authenticated;

create or replace function public.guest_claim()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_guest uuid;
  v_ids uuid[];
  v_moved integer;
begin
  select lower(btrim(u.email)) into v_email from auth.users u
   where u.id = (select auth.uid()) and u.email_confirmed_at is not null;
  if v_email is null then
    return 0;
  end if;
  select id into v_guest from public.guests where email = v_email and claimed_at is null;
  if v_guest is null then
    return 0;
  end if;
  -- the guest's tool answers, named before they move (B166)
  select array_agg(d.id) into v_ids from public.decisions d where d.guest_id = v_guest;
  v_moved := public._guest_claim(v_guest, (select auth.uid()));
  perform public._guest_claim_steps((select auth.uid()), v_ids);
  return v_moved;
end;
$$;
revoke all on function public.guest_claim() from public, anon;
grant execute on function public.guest_claim() to authenticated;

-- Where the claim's first filed step went, for the page's one line (B166): its day, or null when none was filed
-- in the last ten minutes. Only the person's own to-dos.
create or replace function public.guest_claim_steps_filed()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when count(*) = 0 then null else jsonb_build_object('count', count(*), 'first_day', min(t.planned_on)) end
    from public.todos t
    join public.decisions d on d.id = t.source_id and d.user_id = t.user_id
   where t.user_id = (select auth.uid()) and t.deleted_at is null and t.strategy_id is null
     and t.source in ('get_unstuck', 'other_tool') and t.created_at > now() - interval '10 minutes'
     and d.tool_type in ('grow', 'tough-conversation', 'difficult-conversation')
     and exists (select 1 from public.guests g where g.claimed_by = t.user_id);
$$;
revoke all on function public.guest_claim_steps_filed() from public, anon;
grant execute on function public.guest_claim_steps_filed() to authenticated;

select public.record_migration(150, '150_guest_coach_contact');

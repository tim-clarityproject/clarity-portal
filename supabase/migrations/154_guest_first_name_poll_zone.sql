-- =============================================================================
-- 154_guest_first_name_poll_zone.sql
-- Cycle 23 (fixl). Two small answers, each replacing one function's body with the same answer plus one key; nothing
-- else changes, no table changes. Safe to run twice. Needs 046, 051 and 078.
--
-- C22-FG1: guest_open (046's, unchanged otherwise) also answers 'first_name', the first name the coach typed when
--   sending the link (guest_links.for_name, 078), so a guest's "Create my free account" starts with their first name
--   filled in as well as their email. Only after the right email and code, as everything else guest_open answers;
--   null when the coach typed no name.
-- B188: poll_page (051's) also answers 'person_zone', the zone saved for this person alone (coach_poll_people.time_zone)
--   or null when nobody has set one. 'time_zone' keeps 051's meaning (theirs, else the poll's, which is the coach's),
--   so a page from before 154 reads as before; the page after 154 shows the visitor's own device zone when
--   person_zone is null (Calendly and Doodle do), never the coach's, with the zone choice on the confirmed page too.
-- Test: supabase/154_guest_first_name_poll_zone_test.sql (local stand-in only, never anything hosted).
-- =============================================================================

-- ---------------------------------------------------------------- C22-FG1: guest_open gives the first name
create or replace function public.guest_open(p_token text, p_email text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  bad constant jsonb := jsonb_build_object('ok', false, 'error', 'invalid',
    'message', 'That link, email or code isn''t right. Check them and try again.');
  l public.guest_links;
  g public.guests;
  v_email text := public._guest_email(p_email);
  v_key text := public._guest_random_key();
  v_coach text;
  v_hidden boolean;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return bad;
  end if;
  select * into l from public.guest_links where token_hash = public._guest_hash(p_token) for update;
  if l.id is null then
    return bad;
  end if;
  if l.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked',
      'message', 'Too many tries. Wait 15 minutes, then try again.');
  end if;
  if v_email is null or p_code is null
     or l.code_hash <> extensions.crypt(upper(btrim(p_code)), l.code_hash)
     or (l.for_email is not null and v_email <> l.for_email)
     or (l.guest_id is not null and not exists (select 1 from public.guests where id = l.guest_id and email = v_email)) then
    perform public._guest_link_wrong(l.id);
    return bad;
  end if;
  if l.switched_off_at is not null or l.expires_at <= now() then
    insert into public.guest_link_attempts (link_id, ok) values (l.id, true);
    return jsonb_build_object('ok', false, 'error', 'closed',
      'message', 'This link has closed. To see your work, use your email to come back.');
  end if;
  if exists (select 1 from public.guests where email = v_email and claimed_at is not null) then
    -- counted as a wrong try, so a link can't be used to ask about many emails
    perform public._guest_link_wrong(l.id);
    return jsonb_build_object('ok', false, 'error', 'has_account',
      'message', 'This email has an account with The Clarity Portal. Sign in to use the tool there.');
  end if;
  insert into public.guest_link_attempts (link_id, ok) values (l.id, true);
  insert into public.guests (email) values (v_email) on conflict (email) do update set last_visit_at = now() returning * into g;
  update public.guest_links set guest_id = g.id, first_used_at = coalesce(first_used_at, now()) where id = l.id;
  insert into public.guest_visits (key_hash, guest_id, link_id) values (public._guest_hash(v_key), g.id, l.id);
  v_coach := public._coach_first_name(l.coach_user_id);
  v_hidden := not l.shared_with_coach
              and exists (select 1 from public.guest_items i where i.link_id = l.id and i.guest_id = g.id);
  return jsonb_build_object('ok', true, 'visit', v_key, 'tool', l.tool,
    'tool_label', (select label from public.guest_tools where tool = l.tool),
    'coach_name', left(v_coach, 60), 'link_expires_at', l.expires_at, 'confirmed', false,
    'earlier_hidden', v_hidden,
    -- 154 (C22-FG1): the first name the coach typed for this person (078's for_name), so Create my free account
    -- starts with it filled in; null when the coach typed none. Given only after the right email and code.
    'first_name', nullif(left(btrim(split_part(btrim(coalesce(l.for_name, '')), ' ', 1)), 60), ''));
end;
$$;

-- ---------------------------------------------------------------- B188: poll_page says whether the person has a zone
create or replace function public.poll_page(p_key uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'title', p.title, 'status', p.status, 'minutes', p.minutes, 'place_kind', p.place_kind,
    'coach_first_name', c.display_first_name, 'name', pp.name, 'time_zone', coalesce(pp.time_zone, p.time_zone),
    'person_zone', pp.time_zone,
    'voted', pp.voted_at is not null,
    'confirmed', (select jsonb_build_object('starts_at', o.starts_at, 'ends_at', o.ends_at) from public.coach_poll_options o where o.id = p.confirmed_option_id),
    'options', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'starts_at', o.starts_at, 'ends_at', o.ends_at,
                                            'can', (select v.can from public.coach_poll_votes v where v.option_id = o.id and v.person_id = pp.id))
                                          order by o.starts_at)
                         from public.coach_poll_options o where o.poll_id = p.id), '[]'::jsonb))
  from public.coach_poll_people pp
  join public.coach_polls p on p.id = pp.poll_id
  join public.coaches c on c.id = p.coach_id
  where pp.vote_key = p_key;
$$;
revoke all on function public.poll_page(uuid) from public;
grant execute on function public.poll_page(uuid) to anon, authenticated;

select public.record_migration(154, '154_guest_first_name_poll_zone');

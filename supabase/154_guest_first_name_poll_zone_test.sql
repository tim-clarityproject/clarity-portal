-- =============================================================================
-- 154_guest_first_name_poll_zone_test.sql
-- Checks supabase/migrations/154_guest_first_name_poll_zone.sql. RUN ORDER: after 154 (twice is fine). Dry run only, on
-- a local stand-in (seed parts 5 and 6), never on anything hosted. Everything it makes is rolled back by its own raise
-- at the end, so it leaves nothing behind.
--
-- WHAT IT CHECKS (invented people only)
--   a  C22-FG1: a link the coach made for "Wren" opens with first_name 'Wren'; a full name typed gives its first word
--   b  a link with no name opens with first_name null; a wrong code gives no name, only the one 'invalid' answer
--   c  B188: poll_page's person_zone is the person's own zone when set, null when not, while time_zone keeps 051's
--      meaning (theirs, else the poll's)
--   d  both stay granted to signed-out visitors, and 154 records itself
-- It ends with 154 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  c record;
  v_tok1 text := repeat('b2', 32);
  v_tok2 text := repeat('c3', 32);
  v_tok3 text := repeat('d4', 32);
  v_poll uuid;
  v_set uuid := gen_random_uuid();
  v_none uuid := gen_random_uuid();
  j jsonb;
begin
  -- Everything made below is undone by the 'undo' at its end, so a pass is a notice and a bundle carries on (cycle 26:
  -- a pass raised as an error stopped TEST-MIGRATIONS at 154's test in the SQL Editor). A FAILED still stops it.
  begin
    select co.id, co.user_id into c from public.coaches co where co.active and co.user_id is not null order by co.created_at limit 1;
    if c.id is null then raise exception '154 FAILED: no coach to check with.'; end if;

    insert into public.guest_links (tool, coach_user_id, token_hash, code_hash, for_email, for_name) values
      ('prepare-conversation', c.user_id, public._guest_hash(v_tok1), extensions.crypt('ABC234', extensions.gen_salt('bf')), 'wren.okafor-lind@example.com', 'Wren'),
      ('prepare-conversation', c.user_id, public._guest_hash(v_tok2), extensions.crypt('ABC234', extensions.gen_salt('bf')), 'tamsin.quade-holt@example.com', null),
      ('prepare-conversation', c.user_id, public._guest_hash(v_tok3), extensions.crypt('ABC234', extensions.gen_salt('bf')), 'orrin.vale-baptiste@example.com', 'Orrin Vale-Baptiste');

    -- a
    j := public.guest_open(v_tok1, 'wren.okafor-lind@example.com', 'ABC234');
    if (j->>'ok')::boolean is not true or j->>'first_name' is distinct from 'Wren' then f := f || format('a first_name Wren, got %s', j - 'visit'); end if;
    j := public.guest_open(v_tok3, 'orrin.vale-baptiste@example.com', 'ABC234');
    if j->>'first_name' is distinct from 'Orrin' then f := f || format('a a full name gives its first word, got %s', j->>'first_name'); end if;

    -- b
    j := public.guest_open(v_tok2, 'tamsin.quade-holt@example.com', 'ABC234');
    if (j->>'ok')::boolean is not true or j->>'first_name' is not null then f := f || format('b no name gives null, got %s', j - 'visit'); end if;
    j := public.guest_open(v_tok1, 'wren.okafor-lind@example.com', 'ZZZ999');
    if j->>'error' is distinct from 'invalid' or j ? 'first_name' then f := f || format('b a wrong code names nobody, got %s', j); end if;

    -- c
    insert into public.coach_polls (coach_id, title, time_zone) values (c.id, 'Three-way with Fenwick', 'Europe/London') returning id into v_poll;
    insert into public.coach_poll_people (poll_id, coach_id, name, time_zone, vote_key) values
      (v_poll, c.id, 'Wendell Ashgrove', 'America/Chicago', v_set),
      (v_poll, c.id, 'Dorrit Lanyon', null, v_none);
    j := public.poll_page(v_set);
    if j->>'person_zone' is distinct from 'America/Chicago' or j->>'time_zone' is distinct from 'America/Chicago' then f := f || format('c a set zone, got %s', j); end if;
    j := public.poll_page(v_none);
    if not (j ? 'person_zone') or j->>'person_zone' is not null then f := f || format('c no zone of their own gives person_zone null, got %s', j); end if;
    if j->>'time_zone' is distinct from 'Europe/London' then f := f || format('c time_zone keeps the poll''s, got %s', j->>'time_zone'); end if;

    -- d
    if not has_function_privilege('anon', 'public.guest_open(text,text,text)', 'execute') then f := f || 'd guest_open for anon'::text; end if;
    if not has_function_privilege('anon', 'public.poll_page(uuid)', 'execute') then f := f || 'd poll_page for anon'::text; end if;
    if not exists (select 1 from public.migration_log where number = 154) then f := f || 'd 154 records itself'::text; end if;

    raise exception 'undo' using errcode = 'P0154';
  exception when sqlstate 'P0154' then null;
  end;

  if array_length(f, 1) > 0 then
    raise exception '154 FAILED (% problems): %', array_length(f, 1), array_to_string(f, ' | ');
  end if;
  raise notice '154 CHECKS PASSED (everything it made was undone)';
end
$t$;

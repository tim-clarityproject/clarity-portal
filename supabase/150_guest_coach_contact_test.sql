-- =============================================================================
-- 150_guest_coach_contact_test.sql
-- Checks supabase/migrations/150_guest_coach_contact.sql. RUN ORDER: after 150 (twice is fine). Dry run only, on a
-- local stand-in (seed parts 5 and 6), never on anything hosted. Everything it makes is rolled back by its own raise
-- at the end, so it leaves nothing behind.
--
-- WHAT IT CHECKS (invented people only)
--   a  an open link gives the coach's first name, "Email clients see" and the first active call type's page key
--   b  with no address set and no active call type, both are null (never the coach's sign-in email)
--   c  a link the coach ended gives neither, and says it is closed
--   d  a link past its day gives neither
--   e  an unknown token is {ok: false}; the answer never carries the guest's email or the code
--   f  guest_link_info is granted to anon and signed-in people, and 150 records itself
-- It ends with 150 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  c record;
  v_link uuid;
  v_tok text := repeat('a1', 32);
  v_key uuid;
  v_was_email text;
  j jsonb;
begin
  select co.id, co.user_id into c from public.coaches co where co.active and co.user_id is not null order by co.created_at limit 1;
  if c.id is null then raise exception '150 FAILED: no coach to check with.'; end if;
  select email into v_was_email from public.coaches where id = c.id;

  insert into public.guest_links (tool, coach_user_id, token_hash, code_hash, for_email)
  values ('prepare-conversation', c.user_id, public._guest_hash(v_tok), public._guest_hash('ABC234'), 'wren.okafor-lind@example.com')
  returning id into v_link;

  -- a
  update public.coaches set email = 'rowan.ashby-kerr@example.com' where id = c.id;
  update public.coach_call_types set active = true where coach_id = c.id;
  select ct.page_key into v_key from public.coach_call_types ct where ct.coach_id = c.id and ct.active order by ct.position, ct.created_at limit 1;
  j := public.guest_link_info(v_tok);
  if (j->>'ok')::boolean is not true or (j->>'open')::boolean is not true then f := f || format('a open link, got %s', j); end if;
  if j->>'coach_email' is distinct from 'rowan.ashby-kerr@example.com' then f := f || format('a coach_email, got %s', j->>'coach_email'); end if;
  if v_key is not null and j->>'book_key' is distinct from v_key::text then f := f || format('a book_key, got %s', j->>'book_key'); end if;
  if coalesce(j->>'coach_name', '') = '' then f := f || 'a the coach''s first name'::text; end if;

  -- b
  update public.coaches set email = '  ' where id = c.id;
  update public.coach_call_types set active = false where coach_id = c.id;
  j := public.guest_link_info(v_tok);
  if j->>'coach_email' is not null or j->>'book_key' is not null then f := f || format('b nothing set gives nulls, got %s', j); end if;
  update public.coaches set email = 'rowan.ashby-kerr@example.com' where id = c.id;
  update public.coach_call_types set active = true where coach_id = c.id;

  -- c
  update public.guest_links set switched_off_at = now() where id = v_link;
  j := public.guest_link_info(v_tok);
  if (j->>'open')::boolean is not false or j->>'coach_email' is not null or j->>'book_key' is not null then f := f || format('c an ended link gives nothing, got %s', j); end if;

  -- d
  update public.guest_links set switched_off_at = null, expires_at = now() - interval '1 minute' where id = v_link;
  j := public.guest_link_info(v_tok);
  if (j->>'open')::boolean is not false or j->>'coach_email' is not null then f := f || format('d a link past its day gives nothing, got %s', j); end if;

  -- e
  j := public.guest_link_info(repeat('b2', 32));
  if (j->>'ok')::boolean is not false then f := f || format('e unknown token, got %s', j); end if;
  update public.guest_links set expires_at = now() + interval '1 day' where id = v_link;
  j := public.guest_link_info(v_tok);
  if j::text ilike '%wren.okafor%' or j::text like '%ABC234%' or j ? 'id' then f := f || format('e never the guest''s email, code or id, got %s', j); end if;

  -- f
  if not has_function_privilege('anon', 'public.guest_link_info(text)', 'execute') then f := f || 'f anon may ask'::text; end if;
  if not has_function_privilege('authenticated', 'public.guest_link_info(text)', 'execute') then f := f || 'f signed-in may ask'::text; end if;
  if not exists (select 1 from public.migration_log where number = 150) then f := f || 'f 150 recorded'::text; end if;

  if array_length(f, 1) > 0 then
    raise exception '150 FAILED: %', array_to_string(f, '; ');
  end if;
  raise exception '150 CHECKS PASSED (rolled back)';
end
$t$;

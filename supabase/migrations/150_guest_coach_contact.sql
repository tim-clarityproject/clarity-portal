-- =============================================================================
-- 150_guest_coach_contact.sql
-- Cycle 8 (guest), C7-T11 (NEXT.md 8 Dec 17:22 §3.7): when a coach sent the link, a guest's Prepare for a difficult
-- conversation ends with "Want to talk this through with Alex?", a Reply by email to the coach's address and the
-- coach's booking page when they have one. The guest's page knows only what guest_link_info (042) gives it, so this
-- adds two things to it, for an open link only:
--   coach_email  the coach's "Email clients see" (coaches.email, 094), the address every email from the coach already
--                carries as its Reply-To and the one-click pages already offer; null without one.
--   book_key     the page key of the coach's first active call type (coach_call_types, 051, in the coach's own order),
--                the public booking page /book/<key> anyone may open (booking_page, anon); null without one.
-- Nothing of the guest's is given (no email, code or id), as before; a closed or unknown link gives neither.
-- Replaces guest_link_info with the same answer plus these two keys; safe to run twice. Needs 042, 051 and 094.
-- Test: supabase/150_guest_coach_contact_test.sql (local stand-in only, never anything hosted).
-- =============================================================================

do $needs$
begin
  if to_regprocedure('public.guest_link_info(text)') is null or to_regclass('public.coach_call_types') is null
     or to_regclass('public.coaches') is null then
    raise exception '150 needs 042, 051 and 094 first.';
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
  if v_open then
    select * into v_coach from public.coaches c where c.user_id = l.coach_user_id and c.active limit 1;
  end if;
  return jsonb_build_object(
    'ok', true,
    'tool', l.tool,
    'tool_label', (select t.label from public.guest_tools t where t.tool = l.tool),
    'coach_name', left(public._coach_first_name(l.coach_user_id), 60),
    'open', v_open,
    'coach_email', case when v_coach.id is not null then nullif(btrim(v_coach.email), '') end,
    'book_key', case when v_coach.id is not null then
      (select ct.page_key from public.coach_call_types ct
        where ct.coach_id = v_coach.id and ct.active
        order by ct.position, ct.created_at limit 1) end);
end;
$$;

revoke all on function public.guest_link_info(text) from public, anon, authenticated;
grant execute on function public.guest_link_info(text) to anon, authenticated;

select public.record_migration(150, '150_guest_coach_contact');

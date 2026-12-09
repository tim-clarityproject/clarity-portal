-- =============================================================================
-- 172_withdrawn_agreement_link.sql
-- Cycle 28 (agree), B303 (NEXT.md 9 Dec 17:22, item 2; a bug against B174): a client opening the link to an agreement
-- the coach withdrew (B174, DocuSign's Void: the agreement cancelled before anyone signed) read only "This link isn't
-- working. Ask Alex for a new one.", as if a new link would help. `link_withdrawn(token)` answers true for exactly that
-- case (an agreement link whose version was sent and never signed, its agreement cancelled), so the page says "Alex
-- withdrew this agreement, so it can't be signed. Ask Alex if you have any questions." It answers nothing else: no
-- name, no terms, nothing about any other link. Granted to anon and authenticated, as link_open is.
-- Adds one function; changes nothing else. Safe to run twice. Needs 073 (_link_row).
-- Test: supabase/172_withdrawn_agreement_link_test.sql (local stand-in only, never anything hosted).
-- =============================================================================

create or replace function public.link_withdrawn(p_token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public._link_row(p_token) l
      join public.agreement_versions v on v.id = l.target_id
      join public.agreements a on a.id = v.agreement_id
     where l.kind = 'agreement'
       and a.profile_id = l.profile_id
       and a.status = 'cancelled'
       and v.status = 'sent'
       and v.client_signed_at is null);
$$;
revoke all on function public.link_withdrawn(text) from public;
grant execute on function public.link_withdrawn(text) to anon, authenticated;
comment on function public.link_withdrawn(text) is 'B303 (172): true when this one-click link is to an agreement the coach withdrew before it was signed, so the link page says so.';

select public.record_migration(172, '172_withdrawn_agreement_link');

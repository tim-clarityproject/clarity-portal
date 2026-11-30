-- =============================================================================
-- 072_agreement_client_view_dates.sql
-- Polish 1, Stage E (Tim's Stage E brief, migration 4; the Stage D break-it
-- tester's finding): the client's view of a moved end or a pause.
--
-- WHAT IT DOES (safe to run twice; no table, column or rule changes)
--   public._agreement_client_view(version) (065: the one shape my_agreements()
--   and agreement_pdf_source() hand a client's version in) is made again
--   exactly as 065 left it, with five more keys from the agreement's own row:
--     ends_on      the end Extend or Pause moved it to (065, the server's)
--     paused_from  a pause's first day
--     paused_to    the day it runs again
--     ending_on    an early end (with ending_by), or an end the server kept
--                  there before ends_on existed (without it)
--     ending_by    'client' or 'coach', who ended it early
--   Dates only, never money, so an organisation-funded client reads them as
--   well. Its setting is kept: SECURITY DEFINER, search_path '', stable, and
--   no one may call it directly (revoked from public, anon, authenticated and
--   service_role); my_agreements() and agreement_pdf_source() are unchanged
--   and give the new keys with the rest.
--
-- The client's pages already read these names (src/lib/coaching/agreementRules.js
-- tidyVersion's `now`, src/lib/agreements/duringAgreement.js agreementNow):
-- until 072 runs they are missing and the end shows as signed.
--
-- Test: supabase/072_agreement_client_view_dates_test.sql, then
-- supabase/072_agreement_client_view_dates_breakit_test.sql, then 065's,
-- 064's and 061's tests (the shape they check is unchanged but for the five
-- keys). Needs 065 (it stops with a clear message without it).
-- =============================================================================

do $n$
begin
  if to_regprocedure('public._agreement_client_view(uuid)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'agreements' and column_name = 'ends_on') then
    raise exception '072 needs 065 first (public._agreement_client_view or agreements.ends_on is missing).';
  end if;
end
$n$;

-- 065's comment, as it stands:
-- The version as its client sees it (061's shape, with 065's own keys). An organisation-funded client's terms keep
-- only the keys on this list, so no money key, named or not, ever reaches them; their clauses lose the money ones.
-- Never any opens (Opened is the coach's alone). Asked only by my_agreements() and agreement_pdf_source().
create or replace function public._agreement_client_view(p_version uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
      'id', v.id, 'agreement_id', a.id, 'reference', a.reference, 'version', v.version, 'status', v.status,
      'current', v.version = a.current_version, 'sent_at', v.sent_at, 'client_signed_at', v.client_signed_at,
      'coach_signed_at', v.coach_signed_at, 'funded_by', v.funded_by,
      'currency', case when v.funded_by is null then v.currency end,
      'fx_rate', case when v.funded_by is null then v.fx_rate end, 'fx_at', case when v.funded_by is null then v.fx_at end,
      'total_minor', case when v.funded_by is null then v.total_minor end,
      'terms', case when v.funded_by is null then v.terms
               else (select coalesce(jsonb_object_agg(k, val), '{}'::jsonb) from jsonb_each(v.terms) as e(k, val)
                     where k = any (array['coaching', 'sessions', 'minutes', 'place', 'rhythm', 'startsOn', 'endsOn', 'ongoing', 'goals',
                                          'contactWays', 'clientName', 'clientEmail', 'coachName', 'coachFirst', 'coachEmail', 'fundedBy',
                                          'expensesAllowed', 'sponsor',
                                          -- 065: the non-money parts of the new terms
                                          'kind', 'blocks', 'place', 'level', 'noticeHours', 'pausing', 'work'])) end,
      'clauses', case when v.funded_by is null then v.clauses
                 else (select coalesce(jsonb_agg(c), '[]'::jsonb) from jsonb_array_elements(v.clauses) c where coalesce(c->>'money', 'false') <> 'true') end,
      'changes', v.changes, 'signed_name', v.signed_name, 'signed_email', v.signed_email, 'fingerprint', v.fingerprint,
      'client_signature_id', v.client_signature_id,
      -- 065
      'agreement_kind', a.agreement_kind, 'send_as', v.send_as, 'personal_note', v.personal_note, 'expires_on', v.expires_on,
      -- Whether the agreement still runs (cancelled within 14 days, run out, ended): Settle and Welcome say so calmly.
      'agreement_status', a.status,
      -- 072: where the running agreement stands now (agreements rule 25), in the agreements row's own names: the end
      -- Extend or Pause moved it to (the server's), the pause, and an early end with who asked for it. Dates only,
      -- never money, so an organisation-funded client reads them too.
      'ends_on', a.ends_on, 'paused_from', a.paused_from, 'paused_to', a.paused_to,
      'ending_on', a.ending_on, 'ending_by', a.ending_by,
      'start_now', v.start_now, 'start_now_at', v.start_now_at, 'settle_choice', case when v.funded_by is null then v.settle_choice end,
      -- An amendment: an earlier version of this agreement was signed, so nothing is settled at signing and the
      -- start-now tick isn't asked again (agreements rule 12).
      'amends', exists (select 1 from public.agreement_versions e where e.agreement_id = v.agreement_id and e.version < v.version and e.client_signed_at is not null),
      'change_pending', (select jsonb_build_object('clause_key', r.clause_key,
                                 'title', coalesce((select nullif(concat_ws('. ', c->>'number', c->>'title'), '')
                                                     from jsonb_array_elements(v.clauses) c where c->>'key' = r.clause_key limit 1), ''),
                                 'asked_at', r.created_at)
                         from public.agreement_change_requests r
                         where r.version_id = v.id and r.answered_at is null and v.status = 'sent' and v.version = a.current_version
                         order by r.created_at desc limit 1))
  from public.agreement_versions v
  join public.agreements a on a.id = v.agreement_id
  where v.id = p_version;
$$;
revoke all on function public._agreement_client_view(uuid) from public, anon, authenticated, service_role;

select public.record_migration(72, '072_agreement_client_view_dates');

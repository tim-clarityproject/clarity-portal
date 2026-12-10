-- =============================================================================
-- 196: a funded workshop keeps its day and place for the person coached (cycle 35, B473; agreements rule 12).
--
-- An organisation-funded client reads their agreement through _agreement_client_view() (the Read by link, My Account's
-- agreement, the PDF made from it) and a quote through quote_open(): both keep a fixed list of non-money terms keys,
-- and neither list had `oneoff`, so a funded workshop lost its day and place (Main points' When and Where were empty,
-- and Where fell back to "On Zoom" for an in-person day). `oneoff` itself holds the money too (totalMinor, settle,
-- depositMinor, restOn, instalments), so it isn't added whole: _funded_oneoff() keeps only its `on` and `place`, and
-- both functions add that to their cut. A self-funded client's terms are unchanged (every key, as before).
--   _funded_oneoff(terms): {} unless terms.oneoff is an object; else { oneoff: { on, place } } with any null left out.
--   _agreement_client_view(version): 086's, word for word, with that one addition.
--   quote_open(token): 065's, word for word, with that one addition.
-- No table changes. Safe to run twice. Needs 086.
-- Test: supabase/196_funded_workshop_day_test.sql (ends 196 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if not exists (select 1 from public.migration_log where name = '086_signing_choices') then
    raise exception '196 needs 086 first.';
  end if;
end
$$;

-- A workshop's non-money parts as a funded reader sees them: its day and its place, nothing else of `oneoff`.
create or replace function public._funded_oneoff(p_terms jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p_terms -> 'oneoff') = 'object'
              then jsonb_build_object('oneoff', jsonb_strip_nulls(jsonb_build_object('on', p_terms -> 'oneoff' -> 'on', 'place', p_terms -> 'oneoff' -> 'place')))
              else '{}'::jsonb end;
$$;
revoke all on function public._funded_oneoff(jsonb) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- the client's own view (086's, with the workshop's day)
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
                                          'kind', 'blocks', 'place', 'level', 'noticeHours', 'pausing', 'work']))
                    -- 196 (B473): a workshop's day and place, never its price, settling, deposit or instalments.
                    || public._funded_oneoff(v.terms) end,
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
      -- 086: the client's own two signing choices, so their signed copy states them.
      'health_consent', v.health_consent, 'no_recording', v.no_recording,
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

-- ---------------------------------------------------------------- a quote's link (065's, with the workshop's day)
create or replace function public.quote_open(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  q record;
  v_today date := (now() at time zone 'Europe/London')::date;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select qq.*, v.terms, v.clauses, v.currency, v.fx_rate, v.total_minor, v.personal_note, v.version, v.funded_by, c.display_first_name as coach_first,
         c.user_id as coach_user
    into q
    from public.agreement_quotes qq
    join public.agreement_versions v on v.id = qq.version_id
    join public.coaches c on c.id = qq.coach_id
   where qq.share_token = p_token and qq.status in ('sent', 'accepted', 'expired');
  if not found then
    return null;
  end if;
  if q.status = 'expired' or (q.status = 'sent' and q.valid_until is not null and q.valid_until < v_today) then
    return jsonb_build_object('state', 'expired', 'coach_first', left(coalesce(q.coach_first, ''), 60), 'number', q.number);
  end if;
  if q.status = 'accepted' then
    return jsonb_build_object('state', 'accepted', 'coach_first', left(coalesce(q.coach_first, ''), 60), 'number', q.number,
                              'version_id', q.version_id);
  end if;
  -- Opened is the reader's: the quote's own coach opening their link (signed in) is never counted (the break-it tester,
  -- run 3, finding 9).
  if (select auth.uid()) is null or (select auth.uid()) is distinct from q.coach_user then
    insert into public.agreement_link_opens (coach_id, quote_id, version_id, who) values (q.coach_id, q.id, q.version_id, 'quote')
    on conflict do nothing;
  end if;
  -- A quote for someone their organisation funds shows no money, exactly as _agreement_client_view() keeps it from them
  -- (finding 8): the non-money terms and the clauses without the money ones.
  return jsonb_build_object('state', 'open', 'number', q.number, 'valid_until', q.valid_until, 'sent_at', q.sent_at,
    'coach_first', left(coalesce(q.coach_first, ''), 60), 'personal_note', q.personal_note, 'version', q.version,
    'terms', case when q.funded_by is null then q.terms
             else (select coalesce(jsonb_object_agg(k, val), '{}'::jsonb) from jsonb_each(q.terms) as e(k, val)
                   where k = any (array['coaching', 'sessions', 'minutes', 'place', 'rhythm', 'startsOn', 'endsOn', 'ongoing', 'goals',
                                        'contactWays', 'clientName', 'coachName', 'coachFirst', 'fundedBy', 'expensesAllowed',
                                        'kind', 'blocks', 'level', 'noticeHours', 'pausing', 'work']))
                  -- 196 (B473): a workshop's day and place, never its price.
                  || public._funded_oneoff(q.terms) end,
    'clauses', case when q.funded_by is null then q.clauses
               else (select coalesce(jsonb_agg(c), '[]'::jsonb) from jsonb_array_elements(q.clauses) c where coalesce(c->>'money', 'false') <> 'true') end,
    'currency', case when q.funded_by is null then q.currency end, 'fx_rate', case when q.funded_by is null then q.fx_rate end,
    'total_minor', case when q.funded_by is null then q.total_minor end);
end;
$$;
revoke all on function public.quote_open(text) from public;
grant execute on function public.quote_open(text) to anon, authenticated, service_role;

select public.record_migration(196, '196_funded_workshop_day');

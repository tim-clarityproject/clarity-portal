-- =============================================================================
-- 176_engagement_left_agreement_test.sql
-- Checks supabase/migrations/176_engagement_left_agreement.sql. RUN ORDER: after 176 (twice is fine). Dry run only, on
-- a local stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (C27-ELENA: a client leaves an organisation's signed agreement when their billing changes)
--   a  an engagement records leaving a team agreement that names its client, with the day
--   b  the agreement's signed terms are untouched
--   c  an agreement that doesn't name the client is refused
--   d  an agreement with no day is refused
--   e  clearing the agreement clears the day (back in the agreement)
--   f  the agreement deleted takes the record with it; 176 is recorded
-- It ends with 176 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
begin;
do $t$
declare
  f text[] := '{}';
  v_coach uuid;
  v_client uuid;
  v_other uuid := gen_random_uuid();
  v_org uuid := gen_random_uuid();
  v_ag uuid := gen_random_uuid();
  v_eng uuid := gen_random_uuid();
  v_terms jsonb;
  v_on date;
  v_id uuid;
  v_ok boolean;
begin
  select c.coach_id, c.id into v_coach, v_client from public.client_profiles c where c.coach_id is not null limit 1;
  if v_client is null then raise exception '176 test needs a coach''s client on this database.'; end if;

  insert into public.organisations (id, name) values (v_org, 'Invented Harbour Rowing 176');
  insert into public.agreements (id, coach_id, kind, organisation_id, status) values (v_ag, v_coach, 'sponsor', v_org, 'draft');
  insert into public.agreement_versions (agreement_id, coach_id, version, status, terms)
    values (v_ag, v_coach, 1, 'draft', jsonb_build_object('kind', 'team', 'team', jsonb_build_object('people', jsonb_build_array(jsonb_build_object('name', 'Invented Elena', 'profileId', v_client::text)))));
  select terms into v_terms from public.agreement_versions where agreement_id = v_ag;
  insert into public.engagements (id, coach_id, profile_id, kind, status) values (v_eng, v_coach, v_client, 'pay_as_you_go', 'active');

  -- a
  update public.engagements set left_agreement_id = v_ag, left_agreement_on = date '2026-12-09' where id = v_eng;
  select left_agreement_id, left_agreement_on into v_id, v_on from public.engagements where id = v_eng;
  if v_id is distinct from v_ag or v_on is distinct from date '2026-12-09' then f := f || format('a: expected the agreement and 9 Dec, got %s %s', v_id, v_on); end if;
  -- b
  if (select terms from public.agreement_versions where agreement_id = v_ag) is distinct from v_terms then f := f || 'b: the agreement''s terms changed'::text; end if;
  -- c: a sponsor agreement made for someone else
  insert into public.organisations (id, name) values (v_other, 'Invented Lakeside 176');
  insert into public.agreements (id, coach_id, kind, organisation_id, status) values (gen_random_uuid(), v_coach, 'sponsor', v_other, 'draft');
  begin
    update public.engagements set left_agreement_id = (select id from public.agreements where organisation_id = v_other limit 1), left_agreement_on = date '2026-12-09' where id = v_eng;
    v_ok := true;
  exception when others then v_ok := false;
  end;
  if v_ok then f := f || 'c: an agreement that doesn''t name the client was taken'::text; end if;
  -- d
  begin
    update public.engagements set left_agreement_id = v_ag, left_agreement_on = null where id = v_eng;
    v_ok := true;
  exception when others then v_ok := false;
  end;
  if v_ok then f := f || 'd: an agreement with no day was taken'::text; end if;
  -- e
  update public.engagements set left_agreement_id = v_ag, left_agreement_on = date '2026-12-09' where id = v_eng;
  update public.engagements set left_agreement_id = null where id = v_eng;
  select left_agreement_on into v_on from public.engagements where id = v_eng;
  if v_on is not null then f := f || format('e: expected the day cleared, got %s', v_on); end if;
  -- f
  update public.engagements set left_agreement_id = v_ag, left_agreement_on = date '2026-12-09' where id = v_eng;
  delete from public.agreements where id = v_ag;
  select left_agreement_id, left_agreement_on into v_id, v_on from public.engagements where id = v_eng;
  if v_id is not null or v_on is not null then f := f || format('f: expected both cleared, got %s %s', v_id, v_on); end if;
  if not exists (select 1 from public.migration_log where number = 176) then f := f || 'f: 176 not recorded'::text; end if;

  if array_length(f, 1) > 0 then raise exception '176 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '176 CHECKS PASSED';
end
$t$;
rollback;

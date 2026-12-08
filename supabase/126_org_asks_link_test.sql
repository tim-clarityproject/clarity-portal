-- =============================================================================
-- 126_org_asks_link_test.sql
-- Checks supabase/migrations/126_org_asks_link.sql. RUN ORDER: after 126 (twice is fine). Dry run only, on a local
-- stand-in (seed parts 5 and 6: Alex Morgan's practice), never on anything hosted.
--
-- WHAT IT CHECKS (invented names only)
--   a  an associate's engagement funded by "Kestrel  sailing trust " with no organisation, and its client naming none,
--      take the organisation "Kestrel Sailing Trust" the moment it is added: organisation_id, funded_by in its words,
--      and the client's profile
--   b  an engagement already funded by another organisation, with the same words in funded_by, is left alone
--   c  an engagement funded by another name is left alone, and a client already naming an organisation keeps it
--   d  126 is recorded
-- It ends with 126 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  v_coach uuid;
  v_p1 uuid := gen_random_uuid();
  v_p2 uuid := gen_random_uuid();
  v_e1 uuid := gen_random_uuid();
  v_e2 uuid := gen_random_uuid();
  v_e3 uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_org uuid := gen_random_uuid();
  r record;
begin
  select c.id into v_coach from public.coaches c where c.active and c.role <> 'owner' order by c.created_at limit 1;
  if v_coach is null then select c.id into v_coach from public.coaches c where c.active order by c.created_at limit 1; end if;
  if v_coach is null then raise exception '126 FAILED: no coach to check with.'; end if;

  insert into public.organisations (id, name) values (v_other, 'Brackwater Rowing Test 126');
  insert into public.client_profiles (id, coach_id, name, status) values (v_p1, v_coach, 'Oriel Stanbury', 'active');
  insert into public.client_profiles (id, coach_id, name, status, organisation_id) values (v_p2, v_coach, 'Pell Ashgrove', 'active', v_other);
  insert into public.engagements (id, coach_id, profile_id, kind, funded_by) values (v_e1, v_coach, v_p1, 'ongoing', 'Kestrel  sailing trust ');
  insert into public.engagements (id, coach_id, profile_id, kind, funded_by, organisation_id) values (v_e2, v_coach, v_p2, 'ongoing', 'Kestrel Sailing Trust', v_other);
  insert into public.engagements (id, coach_id, profile_id, kind, funded_by) values (v_e3, v_coach, v_p2, 'ongoing', 'Kestrel Sailing Club');

  insert into public.organisations (id, name) values (v_org, 'Kestrel Sailing Trust');

  -- a
  select * into r from public.engagements where id = v_e1;
  if r.organisation_id is distinct from v_org then f := f || 'a: the asked engagement did not take the new organisation'; end if;
  if r.funded_by is distinct from 'Kestrel Sailing Trust' then f := f || ('a: funded_by reads ' || coalesce(r.funded_by, 'nothing')); end if;
  if (select organisation_id from public.client_profiles where id = v_p1) is distinct from v_org then f := f || 'a: the client''s profile does not name it'; end if;
  -- b
  if (select organisation_id from public.engagements where id = v_e2) is distinct from v_other then f := f || 'b: an engagement with an organisation was moved'; end if;
  -- c
  if (select organisation_id from public.engagements where id = v_e3) is not null then f := f || 'c: another name was linked'; end if;
  if (select organisation_id from public.client_profiles where id = v_p2) is distinct from v_other then f := f || 'c: a client naming an organisation lost it'; end if;
  -- d
  if not exists (select 1 from public.migration_log where number = 126) then f := f || 'd: 126 is not recorded'; end if;

  delete from public.engagements where id in (v_e1, v_e2, v_e3);
  delete from public.client_profiles where id in (v_p1, v_p2);
  delete from public.organisations where id in (v_org, v_other);

  if array_length(f, 1) > 0 then raise exception '126 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '126 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 176: a client who leaves an organisation's signed agreement when their billing changes (cycle 29, money; C27-ELENA,
-- NEXT.md 9 Dec 18:22 answer 1 (b)).
--
-- Elena was in Harbour Rowing's signed team agreement (CLARITY-AG-0022) when her engagement was switched to "Billed to
-- the organisation": the engagement drafted Harbour for sessions the team fee already settles. A signed agreement is
-- never rewritten (DocuSign makes an amendment, not a new copy), so the leaving is its own record on the engagement
-- that now bills her: the agreement left and the day (engagements.left_agreement_id, left_agreement_on). From that day
-- the agreement settles none of her sessions, and before it the engagement bills none of them
-- (src/lib/agreements/leftAgreement.js; scheduledProfiles, packageDrafts and orgClients read it, as the server's
-- organisation invoice does).
--   * both columns or neither: a day needs its agreement, and an agreement gone takes its day (the guard);
--   * the agreement is one of the coach's own, made for an organisation (a sponsor's), and it names this client: a team
--     agreement's people or a sponsor agreement made for them (engagements_left_agreement_guard_176);
--   * an agreement deleted takes the record with it (on delete set null clears both through the guard's check).
-- Nothing else changes; nobody has left anything until a coach saves the switch.
--
-- Safe to run twice. Needs 026 (engagements), 061 and 065 (agreements and their versions).
-- Test: supabase/176_engagement_left_agreement_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.engagements') is null or to_regclass('public.agreements') is null or to_regclass('public.agreement_versions') is null then
    raise exception '176 needs 026, 061 and 065 first.';
  end if;
end
$$;

alter table public.engagements add column if not exists left_agreement_id uuid;
alter table public.engagements add column if not exists left_agreement_on date;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'engagements_left_agreement_fk_176') then
    alter table public.engagements add constraint engagements_left_agreement_fk_176
      foreign key (left_agreement_id) references public.agreements (id) on delete set null;
  end if;
end
$$;

comment on column public.engagements.left_agreement_id is
  '176 (C27-ELENA): the organisation''s signed agreement this client left when their billing changed. It settles none of their sessions from left_agreement_on; the agreement itself is never rewritten.';
comment on column public.engagements.left_agreement_on is
  '176: the day the client left left_agreement_id (the coach''s day the switch was saved).';

create or replace function public._engagements_left_agreement_176()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Both or neither: a day with no agreement (the agreement deleted) goes too.
  if new.left_agreement_id is null then
    new.left_agreement_on := null;
    return new;
  end if;
  if new.left_agreement_on is null then
    raise exception 'Say the day they left the agreement.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and new.left_agreement_id is not distinct from old.left_agreement_id and new.left_agreement_on is not distinct from old.left_agreement_on then
    return new;
  end if;
  if not exists (
    select 1 from public.agreements a
     where a.id = new.left_agreement_id and a.coach_id = new.coach_id and a.kind = 'sponsor'
       and (a.profile_id = new.profile_id
            or exists (select 1 from public.agreement_versions v, jsonb_array_elements(coalesce(v.terms -> 'team' -> 'people', '[]'::jsonb)) p
                        where v.agreement_id = a.id and p ->> 'profileId' = new.profile_id::text))
  ) then
    raise exception 'That agreement doesn’t name this client.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public._engagements_left_agreement_176() from public, anon, authenticated;

drop trigger if exists engagements_left_agreement_guard_176 on public.engagements;
create trigger engagements_left_agreement_guard_176 before insert or update of left_agreement_id, left_agreement_on, coach_id, profile_id on public.engagements
  for each row execute function public._engagements_left_agreement_176();

create index if not exists engagements_left_agreement_176_idx on public.engagements (left_agreement_id) where left_agreement_id is not null;

select public.record_migration(176, '176_engagement_left_agreement');

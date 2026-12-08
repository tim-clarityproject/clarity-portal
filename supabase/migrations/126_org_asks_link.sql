-- =============================================================================
-- 126: an organisation the owner adds links the coaching waiting for it (cycle 6, C5-4; NEXT.md 8 Dec 08:35, answer 2
-- "Associates").
--
-- Organisations stay the owner's to make (026: they're who gets invoiced). An associate setting up a client picks
-- "Funded by" from the existing organisations; when none matches, the list offers "Ask Tim to add “[name]”", and the
-- associate finishes the set-up with the engagement funded by that name and no organisation yet (049's funded_by, 098's
-- organisation_id left empty; nothing is invoiced to an organisation that isn't there). The owner sees it in Needs you
-- (worked out from the engagements the owner already reads: src/lib/coach/orgAsks.js) and adds it there.
--
-- This migration links the waiting coaching as soon as the organisation is added, whoever's it is, so nobody picks it
-- a second time: every engagement with no organisation whose funded_by is that name (the same words, any case, spaces
-- run together) takes the new organisation, and its client's profile names it too when it names none yet (as Add
-- client's own save does, engagementParts.engagementSave). An engagement that already has an organisation is never
-- touched, and nothing changes for an organisation renamed later.
--
-- Safe to run twice. Needs 049 and 098. Test: supabase/126_org_asks_link_test.sql (stand-in only).
-- =============================================================================

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'engagements' and column_name = 'organisation_id')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'engagements' and column_name = 'funded_by') then
    raise exception '126 needs 049 and 098 first.';
  end if;
end
$$;

-- The same words, any case, spaces run together: "Harbour  rowing " is "harbour rowing".
create or replace function public._org_name_key(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')));
$$;
revoke all on function public._org_name_key(text) from public, anon;
grant execute on function public._org_name_key(text) to authenticated, service_role;

-- After an organisation is added: the coaching asked for under its name takes it. Security definer, because the owner
-- adding it may not change an associate's engagement directly (049's rules: each coach changes their own); it touches
-- only engagements with no organisation that name this one exactly.
create or replace function public.organisations_link_asked_126()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := public._org_name_key(new.name);
begin
  if v_key = '' then
    return new;
  end if;
  with linked as (
    update public.engagements e
       set organisation_id = new.id,
           funded_by = left(new.name, 120)
     where e.organisation_id is null
       and e.funded_by is not null
       and public._org_name_key(e.funded_by) = v_key
    returning e.profile_id
  )
  update public.client_profiles p
     set organisation_id = new.id
    from linked l
   where p.id = l.profile_id
     and p.organisation_id is null;
  return new;
end
$$;
revoke all on function public.organisations_link_asked_126() from public, anon, authenticated;

drop trigger if exists organisations_link_asked_126 on public.organisations;
create trigger organisations_link_asked_126 after insert on public.organisations
  for each row execute function public.organisations_link_asked_126();

select public.record_migration(126, '126_org_asks_link');

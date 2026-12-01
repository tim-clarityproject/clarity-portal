-- =============================================================================
-- 077: the search's meaning, kept private (Tim, 30 Nov 14:19 to 14:30; client-search.md).
--
-- "Search everything" finds a person's own things on their own device, from the reads the app already makes (the
-- database's rules already give each person only their own). For meaning ("stressed" also finds entries about
-- pressure), each thing's words are turned into a list of 384 numbers by Supabase's own built-in model (gte-small),
-- run inside Supabase's Edge Functions (supabase/functions/search-embed): no outside AI company is ever sent anything.
-- Those numbers are kept here, one row per thing per person, so they aren't made again on every search, and are
-- compared on the device.
--
--   search_vectors: the searcher's own (owner = the person signed in), never anyone else's: read, added, changed and
--   removed only by their owner, and by nobody signed out; a coach's only with the 6-digit code. Each holds only the thing's key (the table and row it came
--   from), a fingerprint of the words it was made from (so a changed entry is made again) and the 384 numbers; never
--   the words themselves. At most 6,000 for each person.
--
-- Additive and safe to run twice. Tests: supabase/077_search_meaning_test.sql and
-- supabase/077_search_meaning_breakit_test.sql.
-- =============================================================================

create table if not exists public.search_vectors (
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_key    text not null,
  words_hash  text not null,
  embedding   real[] not null,
  updated_at  timestamptz not null default now(),
  primary key (owner, item_key)
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'search_vectors_key_ok') then
    alter table public.search_vectors add constraint search_vectors_key_ok
      check (char_length(item_key) between 3 and 200 and item_key ~ '^[a-z_]+:[A-Za-z0-9:_.-]+$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'search_vectors_hash_ok') then
    alter table public.search_vectors add constraint search_vectors_hash_ok check (words_hash ~ '^[0-9a-f]{16,64}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'search_vectors_shape_ok') then
    -- 384 numbers from the model (normalised: each between -1 and 1), in one flat list.
    alter table public.search_vectors add constraint search_vectors_shape_ok
      check (array_ndims(embedding) = 1 and array_length(embedding, 1) = 384);
  end if;
end
$$;

comment on table public.search_vectors is
  'The search''s meaning (077): for each person, the 384 numbers Supabase''s built-in model (gte-small, in its Edge Functions) made from one of their own things, never the words. The owner''s alone.';

-- Every number a real one between -1 and 1 (no NaN, no infinity), and at most 6,000 for each person.
create or replace function public.search_vectors_ok_077()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from unnest(new.embedding) v where v is null or v <> v or v < -1.0001 or v > 1.0001) then
    raise exception 'Each number is between -1 and 1.' using errcode = '23514';
  end if;
  -- At most 6,000 for each person, counted one save at a time, and only for a key they don't hold yet: an upsert of a
  -- kept key (PostgREST's on conflict) is a change, never refused at the cap (the break-it tester).
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('search_vectors:' || new.owner::text));
    if not exists (select 1 from public.search_vectors s where s.owner = new.owner and s.item_key = new.item_key)
       and (select count(*) from public.search_vectors s where s.owner = new.owner) >= 6000 then
      raise exception 'That''s as many as the search keeps.' using errcode = '23514';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.search_vectors_ok_077() from public, anon, authenticated, service_role;
drop trigger if exists search_vectors_ok_077 on public.search_vectors;
create trigger search_vectors_ok_077 before insert or update on public.search_vectors
  for each row execute function public.search_vectors_ok_077();

alter table public.search_vectors enable row level security;
revoke all on public.search_vectors from public, anon;
grant select, insert, update, delete on public.search_vectors to authenticated;

drop policy if exists "Search vectors: the owner's own" on public.search_vectors;
create policy "Search vectors: the owner's own" on public.search_vectors
  for all to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()));

-- A coach's numbers are made from their clients' notes, summaries and emails: like every coach table, they're read and
-- written only with the 6-digit code (054's coach_code_ok), never with the password alone (the break-it tester). A
-- client's own are their own, as every client table.
drop policy if exists "Search vectors: a coach needs the 6-digit code" on public.search_vectors;
create policy "Search vectors: a coach needs the 6-digit code" on public.search_vectors
  as restrictive for all to authenticated
  using (not exists (select 1 from public.coaches c where c.user_id = (select auth.uid()) and c.active) or public.coach_code_ok())
  with check (not exists (select 1 from public.coaches c where c.user_id = (select auth.uid()) and c.active) or public.coach_code_ok());

select public.record_migration(77, '077_search_meaning');

-- =============================================================================
-- 134: a to-do can be filed to no Strategy (cycle 6, the refine loop; NEXT.md 8 Dec 04:25 answer 9 and 08:35 answer 4).
--
-- The Daily plan and Daily review are Basic tools for everyone, a person with no plan included. With no plan there is no
-- Strategy, and 028 made todos.strategy_id required, so someone with no plan couldn't list today's to-dos at all (the
-- persona walks of 8 Dec: every no-plan day "had to type the address" and then had nothing to list). Now:
--   todos.strategy_id  may be null: a to-do of a person's own day, filed to no Strategy. It is never in a sprint week
--                      (the app writes it with no sprint and no week, kept on its day by planned_on, 107), so no score
--                      reads it (M2, M4 and M5 count a sprint week's to-dos only).
-- The same-owner check (028's todos_owner_strategy_id, p1_same_owner) already lets a null through; the rules on todos are
-- unchanged (a person reads and writes only their own). A Strategy deleted still deletes its to-dos (on delete cascade).
-- Safe to run twice. Needs 028 and 107.
-- Tests: supabase/134_todos_without_strategy_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.todos') is null then
    raise exception '134 needs 028 first.';
  end if;
end
$$;

alter table public.todos alter column strategy_id drop not null;

comment on column public.todos.strategy_id is
  'The Strategy the to-do serves, or null for a to-do of the person''s own day with no plan behind it (134): never in a sprint week, kept on its day by planned_on.';

select public.record_migration(134, '134_todos_without_strategy');

-- =============================================================================
-- 071_life_balance_answers.sql
-- Polish 1, Stage E (Tim's Stage E brief, migration 3): somewhere to keep the
-- Life balance review's Draft 6 answers that wheel_of_life_checkins has no
-- column for (the best area, what makes the chosen area its rating and not one
-- lower, what gives and drains energy, the first step and its day), as one
-- tool_answers row per review: 'life_balance' joins the tool list, rather
-- than a new column (Tim's choice of DQ2b's two options).
--
-- WHAT IT DOES (additive, safe to run twice)
--   tool_answers (043, own rows only) takes tool = 'life_balance'. The check
--   tool_answers_tool is made again with every tool it already takes plus
--   'life_balance' (read from the check as it stands, in either of the two
--   forms Postgres writes it back, so a tool added there since 043 is kept;
--   once 'life_balance' is there a rerun returns at once and drops nothing). Nothing else changes: the row's rules, grants, the
--   other checks (the Emotional wash stays private) and its trigger are 043's.
--   The wheel's own rows (scores, areas, the area chosen, "What would lift
--   it?") stay in wheel_of_life_checkins, unchanged: an answer of Very poor to
--   Very good is saved there as 2, 4, 6, 8 or 10, so older 0 to 10 reviews
--   still compare (no data changes).
--
-- Until it runs, the Life balance review keeps those extra answers on the
-- device with the check-in's id (src/lib/lifeBalance/answers.js), quietly,
-- and sends them once 'life_balance' is taken.
--
-- Test: supabase/071_life_balance_answers_test.sql, then
-- supabase/071_life_balance_answers_breakit_test.sql. Needs 043 (it stops with
-- a clear message without it) and the migration log (025).
-- =============================================================================

do $n$
begin
  if to_regclass('public.tool_answers') is null then
    raise exception '071 needs 043 first (public.tool_answers is missing).';
  end if;
end
$n$;

do $c$
declare
  v_def text;
  v_tools text[];
begin
  select pg_get_constraintdef(oid) into v_def
    from pg_constraint where conrelid = 'public.tool_answers'::regclass and conname = 'tool_answers_tool';
  -- Every tool the check takes today, read in either form Postgres writes it back: 043's list as
  -- ARRAY['team_check'::text, 'emotional_wash'::text], or this migration's own as '{emotional_wash,…}'::text[]
  -- (the break-it tester, Stage E, F4: a rerun read only the first form and rebuilt the check from three tools).
  select coalesce(array_agg(distinct x order by x), '{}') into v_tools
    from (
      select m[1] as x from regexp_matches(coalesce(v_def, ''), '''([a-z_]+)''', 'g') as m
      union
      select trim(both '"' from e) from regexp_matches(coalesce(v_def, ''), '''\{([^}]*)\}''', 'g') as b,
        unnest(string_to_array(b[1], ',')) as e
    ) s
    where x ~ '^[a-z_]+$';
  if v_def is not null and 'life_balance' = any (v_tools) then
    return; -- already taken: nothing to do, nothing dropped, the table not locked again
  end if;
  -- Plus 'team_check' and 'emotional_wash' (043's) and 'life_balance'.
  v_tools := array(select distinct t from unnest(v_tools || array['team_check', 'emotional_wash', 'life_balance']) t order by t);
  if v_def is not null then
    alter table public.tool_answers drop constraint tool_answers_tool;
  end if;
  execute format('alter table public.tool_answers add constraint tool_answers_tool check (tool = any (%L::text[]))', v_tools);
end
$c$;

comment on table public.tool_answers is
  'One saved item of a tool that keeps its own answers: the Team performance check (team_check), the Emotional wash (emotional_wash) and, from 071, the Life balance review''s Draft 6 answers (life_balance, one row per wheel check-in). Own rows only.';

select public.record_migration(71, '071_life_balance_answers');

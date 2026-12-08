-- =============================================================================
-- 133: an Outcome Objective's progress counts from its starting figure, and lower is better when the target is below
-- the start (B69; NEXT.md 8 Dec 04:25 answer 2; docs/scoring-methods.md M9.1).
--
--   public.score_m9_objective, the database's copy of m9Objective (src/lib/scores/m9.js, 032), is replaced:
--   - direction comes from the figures: a target below the start is lower-is-better, with no extra question; only
--     when the two are equal (or one is missing) does the saved direction decide (older rows);
--   - progress is (latest - start) / (target - start), or (start - latest) / (start - target) when lower is better,
--     held between 0 and 100, so an objective is at 0% on the day it is set (before: latest / target, so a start of
--     52 with a target of 75 showed 69% on day one). Below-zero figures work both ways.
--   Nothing else changes: the signature, the grants, pace, reached and not moving read as before. The sprint
--   summaries made from now on (make_sprint_summary) use the new progress; frozen ones keep theirs.
-- Safe to run twice (create or replace). Needs 032.
-- Tests: supabase/032_scores_in_database_test.sql (made from tests/scores/cases.mjs, the B69 cases included).
-- =============================================================================

do $$
begin
  if to_regprocedure('public.score_m9_objective(jsonb,date,date)') is null then
    raise exception '133 needs 032 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- M9, as m9Objective
create or replace function public.score_m9_objective(p_obj jsonb, p_as_of date, p_sprint_start date)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  kind text := p_obj ->> 'kind';
  start_on date := (p_obj ->> 'startOn')::date;
  weeks_since integer := floor((p_as_of - start_on) / 7.0);
  too_early boolean := weeks_since < 3;
  reached boolean; on_track boolean; due date;
  down boolean; sgn integer; cur numeric; st numeric; tg numeric; prog numeric;
  m_since numeric; m_left numeric; r_so_far numeric; r_needed numeric; on_pace boolean;
  at_sprint numeric; improving boolean; last_change date; val numeric; f record; not_moving boolean;
begin
  if kind = 'milestone' then
    due := (p_obj ->> 'dueOn')::date;
    reached := p_obj ->> 'reachedOn' is not null and (p_obj ->> 'reachedOn')::date <= p_as_of;
    on_track := reached or p_as_of <= due;
    return jsonb_build_object('kind', 'milestone', 'reached', reached, 'onTrack', on_track, 'tooEarly', too_early,
      'status', case when reached then 'reached' when too_early then 'too_early' when on_track then 'on_track' else 'off_track' end);
  end if;
  st := (p_obj ->> 'start')::numeric;
  tg := (p_obj ->> 'target')::numeric;
  -- B69: lower is better when the target is below the start; only when they're equal (or one is missing) does the
  -- saved direction decide.
  down := case when st is not null and tg is not null and st <> tg then tg < st
               else kind = 'number' and p_obj ->> 'direction' = 'down' end;
  sgn := case when down then -1 else 1 end;
  -- the figure in force: the last entered on or before the day, else the start
  cur := coalesce((select (x ->> 'value')::numeric from jsonb_array_elements(coalesce(p_obj -> 'figures', '[]')) with ordinality y(x, i)
                   where (x ->> 'on')::date <= p_as_of order by (x ->> 'on')::date desc, i desc limit 1), st);
  reached := case when down then cur <= tg else cur >= tg end;
  -- B69: progress from the starting figure (0 on the day it's set), held between 0 and 100; a missing start counts
  -- from zero, as before.
  if cur is null or tg is null then
    prog := 0;
  elsif coalesce(st, 0) = tg then
    prog := case when reached then 100 else 0 end;
  elsif down then
    prog := (coalesce(st, 0) - cur) / (coalesce(st, 0) - tg) * 100;
  else
    prog := (cur - coalesce(st, 0)) / (tg - coalesce(st, 0)) * 100;
  end if;
  prog := least(100, greatest(0, prog));
  m_since := (p_as_of - start_on) / 30.44;
  m_left := ((p_obj ->> 'byWhen')::date - p_as_of) / 30.44;
  r_so_far := case when m_since > 0 then sgn * (cur - st) / m_since end;
  r_needed := case when m_left > 0 then sgn * (tg - cur) / m_left end;
  on_pace := case when reached then true when r_needed is null then false else r_so_far is not null and r_so_far >= r_needed end;
  if p_sprint_start is not null then
    at_sprint := coalesce((select (x ->> 'value')::numeric from jsonb_array_elements(coalesce(p_obj -> 'figures', '[]')) with ordinality y(x, i)
                           where (x ->> 'on')::date <= p_sprint_start - 1 order by (x ->> 'on')::date desc, i desc limit 1), st);
    improving := case when down then cur < at_sprint else cur > at_sprint end;
  else
    improving := false;
  end if;
  val := st; last_change := start_on;
  for f in select (x ->> 'on')::date as d, (x ->> 'value')::numeric as v
           from jsonb_array_elements(coalesce(p_obj -> 'figures', '[]')) with ordinality y(x, i)
           where (x ->> 'on')::date <= p_as_of order by (x ->> 'on')::date, i loop
    if f.v is distinct from val then last_change := f.d; val := f.v; end if;
  end loop;
  not_moving := not reached and floor((p_as_of - last_change) / 7.0) >= 3;
  return jsonb_build_object(
    'kind', kind, 'direction', case when down then 'down' else 'up' end, 'current', cur, 'progress', prog,
    'reached', reached, 'rateSoFar', r_so_far, 'rateNeeded', r_needed, 'onPace', on_pace, 'paceShown', not too_early,
    'improving', improving, 'notMoving', not_moving, 'tooEarly', too_early,
    'status', case when reached then 'reached' when too_early then 'too_early' when on_pace then 'on_track' else 'off_track' end);
end;
$$;

select public.record_migration(133, '133_objective_progress_from_start');

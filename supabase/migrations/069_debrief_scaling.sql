-- =============================================================================
-- 069_debrief_scaling.sql
-- Polish 1, Stage E (Tim's Stage E brief, migration 1; Stage D, Draft 11, Tim's
-- answer 1): the Weekly performance debrief's scaling, the solution-focused way
-- (question rule 21), in the debrief only.
--
-- WHAT IT DOES (additive, safe to run twice)
--   weekly_debriefs (028, own rows, shared with a coach only through 028's
--   checked read) gains two columns, each empty until answered:
--     week_rating   "Out of 10, how did week [3] go?": a whole number 1 to 10
--     not_lower     "Why not a [your number less one]?": the person's own
--                   words, at most 4000 characters, as the debrief's other
--                   answers (went_well, got_in_way, adjust)
--   with one check on each. The row's rules, grants and the coach's read are
--   028's and 032's, unchanged: the new columns come under them as the row's
--   other answers do. No other table, column or rule changes.
--
-- Until it runs, the debrief keeps both answers on the device, quietly
-- (src/lib/performance/debriefScaling.js), and sends them with the row once
-- the columns are there.
--
-- Test: supabase/069_debrief_scaling_test.sql, then
-- supabase/069_debrief_scaling_breakit_test.sql. Needs 028 (it stops with a
-- clear message without it) and the migration log (025).
-- =============================================================================

do $n$
begin
  if to_regclass('public.weekly_debriefs') is null then
    raise exception '069 needs 028 first (public.weekly_debriefs is missing).';
  end if;
end
$n$;

alter table public.weekly_debriefs add column if not exists week_rating integer;
alter table public.weekly_debriefs add column if not exists not_lower text;

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'weekly_debriefs_week_rating_ok') then
    alter table public.weekly_debriefs add constraint weekly_debriefs_week_rating_ok
      check (week_rating is null or week_rating between 1 and 10);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'weekly_debriefs_not_lower_ok') then
    alter table public.weekly_debriefs add constraint weekly_debriefs_not_lower_ok
      check (not_lower is null or char_length(not_lower) <= 4000);
  end if;
end
$c$;

comment on column public.weekly_debriefs.week_rating is
  '"Out of 10, how did week [n] go?" (069; Stage D, Draft 11): 1 to 10, empty until answered.';
comment on column public.weekly_debriefs.not_lower is
  '"Why not a [rating less one]?" (069; Stage D, Draft 11): the person''s own words, at most 4000 characters.';

select public.record_migration(69, '069_debrief_scaling');

-- =============================================================================
-- 070_peak_next_chance.sql
-- Polish 1, Stage E (Tim's Stage E brief, migration 2; Stage D, Draft 11):
-- Peak moments' review ends on one commit question, "When's your next chance
-- to use that?" (question rules 14 and 32), kept with the review.
--
-- WHAT IT DOES (additive, safe to run twice)
--   peak_reviews (048, own rows; a coach reads the reviews of shared work
--   moments only) gains one column, empty until answered:
--     next_chance   the person's own words, at most 600 characters, as the
--                   review's other answers (kept, lesson)
--   with one check. The row's rules, grants, the same-person trigger and the
--   coach's read are 048's, unchanged: the new column comes under them as the
--   review's other answers do. No other table, column or rule changes.
--
-- Until it runs, the answer stays on the device with the review
-- (src/lib/peakMoments/store.js, clarity-peak-moments-local), quietly, and is
-- sent with the review once the column is there.
--
-- Test: supabase/070_peak_next_chance_test.sql, then
-- supabase/070_peak_next_chance_breakit_test.sql. Needs 048 (it stops with a
-- clear message without it) and the migration log (025).
-- =============================================================================

do $n$
begin
  if to_regclass('public.peak_reviews') is null then
    raise exception '070 needs 048 first (public.peak_reviews is missing).';
  end if;
end
$n$;

alter table public.peak_reviews add column if not exists next_chance text;

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'peak_reviews_next_chance') then
    alter table public.peak_reviews add constraint peak_reviews_next_chance
      check (next_chance is null or char_length(next_chance) <= 600);
  end if;
end
$c$;

comment on column public.peak_reviews.next_chance is
  '"When''s your next chance to use that?" (070; Stage D, Draft 11): the review''s commit answer, at most 600 characters.';

select public.record_migration(70, '070_peak_next_chance');

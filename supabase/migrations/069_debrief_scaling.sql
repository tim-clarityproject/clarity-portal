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
--     week_rating_at  when that answer was given (Tim, 30 Nov): the device's
--                   own time of answering, so when two devices both answered
--                   the later answer wins, whichever sends first
--   with one check on each, and one trigger (weekly_debriefs_rating_newest)
--   that keeps the later answer: a write carrying an older week_rating_at
--   than the row's leaves the pair as it is; a write that changes the pair
--   with no time of its own (or the row's own time) is stamped now(); a time
--   in the future is taken as now(). The row's rules, grants and the coach's
--   read are 028's and 032's, unchanged: the new columns come under them as
--   the row's other answers do. No other table, column or rule changes.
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
alter table public.weekly_debriefs add column if not exists week_rating_at timestamptz;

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

-- The later answer wins (Tim, 30 Nov). The pair is the rating and its words
-- together; their time is week_rating_at. It reads and writes only these
-- three columns, so its order among 028's own triggers doesn't matter.
create or replace function public.weekly_debriefs_rating_newest() returns trigger
language plpgsql set search_path = public as $t$
begin
  if new.week_rating_at is not null and new.week_rating_at > now() then
    new.week_rating_at := now(); -- a device clock ahead never wins for ever
  end if;
  if tg_op = 'INSERT' then
    if new.week_rating is null and new.not_lower is null then
      new.week_rating_at := null;
    elsif new.week_rating_at is null then
      new.week_rating_at := now();
    end if;
    return new;
  end if;
  if (new.week_rating, new.not_lower) is not distinct from (old.week_rating, old.not_lower) then
    new.week_rating_at := old.week_rating_at; -- the answer didn't change, so neither does its time
  elsif new.week_rating_at is null or new.week_rating_at is not distinct from old.week_rating_at then
    new.week_rating_at := now(); -- changed with no time of its own: it is answered now
  elsif old.week_rating_at is not null and new.week_rating_at < old.week_rating_at then
    -- An older answer than the row's (a device that answered earlier, sending late): the row's stays.
    new.week_rating := old.week_rating;
    new.not_lower := old.not_lower;
    new.week_rating_at := old.week_rating_at;
  end if;
  return new;
end
$t$;
revoke all on function public.weekly_debriefs_rating_newest() from public, anon, authenticated;

drop trigger if exists weekly_debriefs_rating_newest on public.weekly_debriefs;
create trigger weekly_debriefs_rating_newest
  before insert or update on public.weekly_debriefs
  for each row execute function public.weekly_debriefs_rating_newest();

comment on column public.weekly_debriefs.week_rating is
  '"Out of 10, how did week [n] go?" (069; Stage D, Draft 11): 1 to 10, empty until answered.';
comment on column public.weekly_debriefs.not_lower is
  '"Why not a [rating less one]?" (069; Stage D, Draft 11): the person''s own words, at most 4000 characters.';

comment on column public.weekly_debriefs.week_rating_at is
  'When week_rating and not_lower were answered (069; Tim, 30 Nov): the later answer wins (weekly_debriefs_rating_newest).';

select public.record_migration(69, '069_debrief_scaling');

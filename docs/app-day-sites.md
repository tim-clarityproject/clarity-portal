# The app's day: every place that works out "today"

Tim, 8 Dec 2026, 13:30 (NEXT.md): a day in The Clarity Portal runs from **04:00 to 03:59 Europe/London**, for everyone. One helper works it out: `getAppDay(instant, timeZone = APP_DAY_TIME_ZONE)` and `addAppDays(day, n)` in `src/lib/time/appDay.js` (exported from `src/lib/time`), with `APP_DAY_ROLLOVER_HOUR = 4` and `APP_DAY_TIME_ZONE = 'Europe/London'` beside them. Its SQL twin is `public.app_day(timestamptz, text)` (migration 137). `scripts/check-app-day.mjs` stops the build on new raw "today" maths outside it (its `ALLOWED` list carries each calendar place with its reason); `tests/performance/app-day-guard.test.mjs` keeps it honest.

**Since 163 (cycle 26; NEXT.md 9 Dec 10:33 and 10:40 item 2) the day is each person's own:** `getAppDay`, `appDayHour` and `localToday` read `appDayZone()` when no zone is given (the person's saved zone, set by `readSettings` in `src/lib/performance/api.js` through `setAppDayZone`, cleared at Sign out in `AuthContext`; else the device's zone; else London), and the database's `person_today`, `my_app_day()` (the to-dos' `created_on` default), `todos_record_move` and `_guest_claim_steps` read `app_day(now(), person_zone(person))`. Every site below therefore follows the person's own clock; the London words below are history.

Line numbers are as of branch `hotfix-app-day` (from main a0456ef4).

## Now the app's day

The person's day, through `localToday()` (`src/lib/performance/rows.js:23`), which is `getAppDay(now)`:

| What | Where |
| --- | --- |
| Saving the Daily review (its `local_date`) and the day it opens on | `src/pages/performance/ReviewMyDay.jsx:158` (the old "before 04:00, only if yesterday was planned" choice, `reviewDayFor` and `loadReviewWhich`, removed) |
| Home's "Your day's done" check, the Today card, the suggestion and the done card | `src/pages/Home.jsx:176`; `dayState` and `homeSuggestion` in `src/lib/performance/home.js` (no more "yesterday's review counts before 04:00": today is already that evening's day) |
| The Daily plan, its habits, sleep and the priorities carried from the review | `src/pages/performance/PlanMyDay.jsx:140`, `:382`; `loadDayPlan` (`src/lib/performance/api.js`) reads the newest finished review before the plan's day, so a review saved under `reviewDay` fills `addAppDays(reviewDay, 1)` |
| Priorities for tomorrow | the review's own `tomorrow` column (`day_reviews.tomorrow`); its to-dos point at the review by id (`todos.source_id`) |
| Habit logging and counts (Log today, the sprint's week, the debrief) | `src/lib/performance/view.js:35`, `src/pages/performance/PerformanceSprint.jsx:94`, `src/pages/performance/WeeklyDebrief.jsx:176`, `src/components/design/useToolTodo.js:51` |
| Sprint start, end and Week 1 | `src/pages/performance/SprintStart.jsx:174`, `SprintReview.jsx:154`, `SprintYear.jsx:56`, `PlanBuilder.jsx:162`, `PlanPartPanel.jsx:90`; Start a sprint's "Today" option `src/components/design/SprintSettings.jsx:66` |
| Streaks and "this week" counts | `src/pages/performance/Dashboard.jsx:87`; breathing days `src/lib/performance/dashboard.js:634` |
| Recovery, Sleep wind down's night, the monthly check-in | `Recovery.jsx:96`, `:525`; `SleepWindDown.jsx:62` (`windDownNight` is the app's day, no hour shift); `CheckIn.jsx:167`; Home's wind-down evening (`windDownEvening`, no hour shift) |
| Peak moments, travel plans, your own questions | `src/pages/peakMoments/PeakMoments.jsx:126`, `:211`, `:539`; `src/pages/travelPlan/TravelPlan.jsx:133`; `src/lib/ownQuestions/store.js:547` |
| What the device warms for offline | `src/lib/warmDevice.js:56` (the extra "yesterday's review before 04:00" read removed) |

Directly through `getAppDay()`:

| What | Where |
| --- | --- |
| Saved lists' "Today's plan", "Yesterday's review" and dates | `src/lib/savedItems.js:12` (`appDayOfSaved`, `savedDay`), `:268`, `:465`, `:646`; `src/pages/MyPlans.jsx:41`, `src/pages/MyReviews.jsx:43`, `src/pages/hubs/HubPage.jsx:42`, `src/lib/search/read.js:184` |
| Home's "Carry on where you left off" dates | `src/lib/carryOn.js:107` |
| The opening reads Home and the Dashboard start before the page | `src/lib/performance/pageReads.js:50`, `:127` |
| A short date's year | `src/lib/performance/words.js:15` |
| Journals | `src/pages/DailyJournal.jsx:90`, `src/pages/DailyJournals.jsx:46`, `src/pages/MyJournal.jsx:38`, `:53`, `:243` |
| The Life balance review's check-in date | `src/lib/wheelOfLifeApi.js:273`, `src/lib/wheelOfLife.js:289`, `src/pages/wheelOfLife/WheelCheckIn.jsx:155`, `:257`, `src/pages/wheelOfLife/WheelResults.jsx:113` |
| The older saved Daily plan found for a review | `src/lib/planReview.js:79` |

In the database (migration 137):

| What | Where |
| --- | --- |
| The database's own today (freeze the week, the sprint summary, the week scores, the coach's alignment reads) | `public.person_today()` (032:601, read at 032:701, :741, :811, :853 and 036:454, :506): now `public.app_day(now())` (was the person's saved zone, else UTC, at midnight) |
| A to-do's move day | `public.todos_record_move()` (028:417): `app_day(now())` |
| A to-do's `created_on` default | `todos.created_on` (028:186, was `current_date`, which is UTC on Supabase) |

## The calendar, kept (listed in `ALLOWED` with its reason)

These mean a real calendar date, not a person's day: invoices' due and overdue days (`src/lib/coaching/agreementRules.js`, `src/pages/account/Invoices.jsx`, `src/pages/coaching/Billing.jsx`, `src/lib/billing/money.js`, `api/_routes/billing-nightly.js:83`, `:114`, `api/_routes/coach-billing.js`, `api/_routes/agreement-settle.js`), agreements and sessions (`src/pages/coaching/*`, `src/pages/account/AccountCoaching.jsx`, `Hours.jsx`, `api/_routes/coach-agreements.js:247`, `src/lib/performance/homeCards.js:15`), one-click links (`src/lib/oneClick/share.js`, `src/pages/oneClick/OneClickPage.jsx`), the public booking page (`src/pages/coach/BookingPublic.jsx`), the coach portal on the coach's own zone (`src/lib/coach/*`, `src/pages/coach/*`; time-zones.md rule 12), date pickers' earliest day and today ring (`src/components/design/dates.js:21`), Health Check versions (`src/lib/healthCheck/inside.js`, `src/health-check/HealthCheckPage.jsx`), file names of downloads (`src/lib/plans/toolEntries.js`, `src/lib/dataExport/collect.js`), a saved-at label shown with its time (`src/pages/performance/planDates.js:9`, `PlanVersion.jsx:165`), `formatSavedDate`'s default (`src/lib/dateFormatter.js:226`, a timestamp label for sessions, agreements and partners), the search's date range (`src/components/search/ClientSearch.jsx:168`), and the older Daily plan page's draft name (`src/pages/PlanMyDayStep1.jsx:69`). Older SQL (before 137) keeps its `current_date` for coaching, money and CRM dates (026, 027, 029, 049 to 052); the guard checks SQL from 138 on.

Pure date sums (`addDay`, `dayBefore`, `addDayKey`: "a pure date sum, never today") are not "today" and are left alone.

## No server job picks "today's" daily rows

`api/` and `supabase/functions/` work out only money and coaching days (above). The pg_cron jobs (058's reminders, 061's billing at 03:15 UTC, 081's and 083's clean-ups, 092's partner clean-up) pick no person's daily rows.

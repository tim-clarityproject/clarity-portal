# The Daily plan and the Daily review: 26 test people, a whole day each, 63 runs

8 Dec 2026, cycle 5, helper h2-days. The run-through strand (NEXT.md 7 Dec 23:58, 8 Dec 00:02 and 00:08; working
rule 13). Branch `next` at c3f2824c plus this helper's fixes.

**How it was done.** Each test person walked a whole day in the browser: the Daily plan from Home's "Start my daily
plan", then the Daily review the same day from Home's "Daily review", with their own answers (people/*.json
`dailyPlan`, `dailyReview`, added this cycle), on a fresh account on the local stand-in, at their own sizes. People with
a plan had it written in from their Build your plan answers with Sprint 1 running since last week (this is week 2) and
their week's own to-dos (tests/personas/lib/seedPlan.mjs). The walker (tests/personas/walk-day.mjs) recorded every
screen with its screenshot, what each Finish landed on, Home after, and the saved rows. **What this is:** written
people, a walker that never hesitates, minutes estimated from reading and typing speeds; Tim's trusted clients are the
last check. The walker's sleep counter first missed the half hour for 4 people (p07 and p13 kept 0.5 hours more than they meant;
p02 and p04 were re-walked with the walker fixed); its own reading, not the portal's.

Screenshots: `~/Downloads/clarity-phase-6a/cycle5-shots/personas-daily/<person>-<size>-r<run>-plan-NN.png`,
`-review-NN.png`, `-50-home-midday`, `-plan-99-end`, `-review-99-end`, `-99-home`; the walks before the fixes in
`personas-daily/before-fix/`. Records: tests/personas/runs/day/. Facts: `node tests/personas/summarise-days.mjs --tool day`.

## Coverage (exact)

- **People:** all 26, two runs each, each run both tools: **52 days walked** on the fixed code (104 tool walks), all
  finished, none stuck. Before the fixes: 5 days (p01 both runs, p02 both runs, p03 run 1) and p18's first run, kept in
  /before-fix. After the last two fixes, 6 more days re-walked (p02, p04, p22, both runs). 63 runs in all.
- **With a plan and a running sprint:** 47 days. **With no plan:** 5 days: p18 (no clear goals) both runs, and run 2 of
  p09, p12 and p25.
- **Run 1:** straight through with their own answers. **Run 2:** See an example where offered, a to-do added with Quick
  add, Edit gratitude from the plan's summary; the time-poor, ADHD and low people (p13, p16, p17) left the review's
  rating unpicked and only typed where it showed (B50).
- **Sizes:** the 10 people with both devices walked once on each; 26 phone days, 26 laptop days.
- **Screens in every day:** Home; the plan's sleep, gratitude, how you want to be, what you'll do today (with Quick
  add), Strategies, the risk, the summary and Finish; Home at midday; the review's to-dos, the way of being, Log today
  (where there's something to log), what went well, differently, Strategies, tomorrow, the summary, Ready to close the
  day and Close my day; Home after; the saved rows.

## The rechecks

- **B48 (steps that ask nothing): was still there, now fixed.** Before: the review's **Log today** asked nothing for
  anyone whose sprint has only weekly habits ("None of this sprint's habits are logged a day at a time.", p01 and p02,
  2 of the 5 days walked before) and for anyone with no plan ("No sprint is running, so there are no numbers to log
  today.", p18); and with no plan both summaries listed questions that weren't asked ("To-dos: Skipped, Add", "Strategies
  of the day: Skipped, Add", "What you got done: Skipped, Add", "How today aligned with your Strategies: Skipped, Add",
  each Add opening nothing). The plan's own to-dos and Strategies steps were already gone (IPP3). **After:** Log today
  shows only when something is logged a day at a time (17 days, 9 people, and it always asks something there); no
  screen asks nothing in any of the 52 days; the no-plan summaries list only what was asked (5 of 5).
  (`dayStepsAsked`, `askedRows` in src/lib/performance/dayReview.js.)
- **B45 (the progress line): not present in these tools.** Every plan: 8, 23, 39, 54, 69, 85, 100 (no plan: 8, 31, 54,
  77, 100); every review: 8 up to 100 in even steps. It only moves forward and is full on the last screen in all 104
  walks. Start a sprint likewise (PERSONAS-sprint.md).
- **B50 (words under the way of being with no rating shown as "Skipped"): was there, now fixed.** p13, p16 and p17
  typed where it showed and picked no word: the summary now reads "How you showed up: Present / Left at 6 for once"
  (Marcus), and the words are saved (`where_it_showed`). (`howYouShowedUp`.)
- **B52 (the Daily plan's Finish with no sprint lands on "No sprint is running right now"): fixed.** With no plan the
  Finish and × go Home (5 of 5).
- **B76 noted, not reworded:** "How <your words> were you today?" read oddly for 4 of 26: "How kind to myself were you
  today?" (Hannah), "How kind but firm were you today?" (Grace), "How relaxed and sharp were you today?" (Leilani),
  "How straight were you today?" (Brian). For Claude.

## Screens ranked by confusion

**The Daily plan**

1. **What will you do today?** (47 visits; 40 seconds on average, up to 60; 7 taps). The week's to-dos and the sprint's
   habits are one list ("Calls with accountancy partners" and "Investor update sent" sit among Kofi's to-dos); Margaret
   and Kofi: "Is a habit something I do today, or a to-do?" Quick add worked for all 42 who used it: the new to-do
   shows, chosen, numbered in pick order, with its Strategy (42 of 42). Proposal (For Claude): habits under their own
   small label in the list.
2. **What's most likely to knock today off course?** (52; 36 seconds, up to 54). The answer box's question quotes the
   risk ("If “Slack pulls me into product all morning” happens, what will you do?") and reads well. **The summary
   lower-cased the start of the answer:** LaToya's "APs on lunch duty" became "aPs on lunch duty" (fixed: an acronym
   or "I" stays as typed, `ownWordsInSentence`), and Kofi's "Slack off until 11" became "slack off until 11" (a product
   name can't be told from a verb; For Claude: quote the answer as typed). Brian and Marcus left it empty: Skip worked.
3. **How did you sleep last night?** (53; 6.8 taps on average, the most taps of any one-answer screen). The counter
   starts at 8 hours (the target's middle); Grace, Hannah and Rhiannon (5 hours) tapped "Half an hour less" 6 times.
   Proposal (For Claude): start at last night's answer.
4. **Which of your Strategies does today move forward?** (47). Clear; wraps to 2 lines on a phone.
5. **How do you want to be today?** (52). Clear; the examples behind See an example helped Yusuf and Tomasz.
6. **Gratitude** (52) and **the summary** (78 with the Edit round trips): clear. Edit gratitude and Save my edit came
   straight back (26 of 26).

**The Daily review**

1. **How <way> were you today?** (52; 26 seconds). B76 above; the second question on the screen, "Where did being …
   show today?", repeats the way of being ("Where did being kind to myself show today?"). With no word picked the
   words were hidden as "Skipped" (B50, fixed).
2. **Log today** (17 visits, 9 people, after the fix). With only weekly habits it no longer shows; **what's lost:** the
   line "So far this week you've still got … to do. You can log weekly habits in the sprint whenever they happen."
   Proposal (For Claude): that one line on the review's summary or Home's This week, never a screen of its own.
3. **Which of today's to-dos did you do?** (47). Clear.
4. **What went well today?** (52). A second ask sits under the box ("Unplanned wins … What else helped you perform
   today?" with an add): Ewan and Brian: "Two questions for the same thing." Proposal (For Claude): fold the win into
   the one box.
5. **Which of your Strategies moved today?** (47). Picking one opens "How much did … move? Low, Medium, High": clear,
   and it reminds them of the morning's choice.
6. **What will you do first tomorrow?**, **This was your day**, **Ready to close the day?** (52 each): clear;
   "Work's done for today. Tomorrow starts with “…”" is the best screen of the day for most.

## Found on the way (not these tools' screens)

- **No plan, no way in:** with no plan Home shows only "Build my plan" (and "Add my Mission"), never the Daily plan or
  the Daily review; all 5 no-plan days had to type the address. The Daily plan and review are on the free plan.
  For Claude: offer them on Home before a plan exists, or decide they wait for the plan.
- **"Your monthly review" on day one:** every brand-new account (1 day old) gets "Your monthly review ~3 minutes" in
  What needs you (47 of the 47 with a plan), and at midday Home's main button became "Start my monthly review" in 26 of
  the 47 midday Homes (the rest: the wind-down in the person's evening, or Home's Today list). Not fixed here (Home's suggestion; not this helper's area).
- **Home's "What needs you" label reads "· , 1"** in the page's text (the screen reader's comma follows the visible
  dot); seen on every Home, not checked further.

## Usefulness (1 to 5)

| Person | Plan | Review | Why |
|---|---|---|---|
| p01 Margaret | 4 | 4 | Fast; habits mixed into her to-dos |
| p02 Kofi | 4 | 4 | "slack off" lower-cased his app |
| p03 Daniela | 4 | 5 | Close the day and "Tomorrow starts with" is what she needs after a loss |
| p04 Ewan | 3 | 3 | Two questions for one thing on "went well" |
| p05 Grace | 3 | 4 | Six taps to say 5 hours; "kind but firm" read oddly |
| p06 Priyanka | 5 | 5 | Calm, reflective, fits her |
| p07 Hugo | 3 | 4 | Wanted it shorter; risk box useful |
| p08 Tamsin | 4 | 4 | Quick add is good |
| p09 Callum | 4 | 4 | With no plan the day still made sense (after the fix) |
| p10 Leilani | 5 | 5 | Sleep and splits, exactly her day |
| p11 Rafael | 4 | 4 | The risk answer is his rule |
| p12 Brian | 2 | 3 | "Grateful? I run a factory." Skipped the risk |
| p13 Marcus | 3 | 4 | His words now show on the summary |
| p14 Yusuf | 4 | 4 | Examples helped |
| p15 Tomasz | 4 | 4 | Clear |
| p16 Ollie | 4 | 4 | Quick add while it's in his head |
| p17 Hannah | 3 | 3 | "How kind to myself were you" felt odd; Close the day helped |
| p18 Imogen | 3 | 4 | With no plan, short and kind now; had to type the address |
| p19 Bryce | 4 | 4 | Clear |
| p20 Carla | 4 | 4 | Clear |
| p21 Faisal | 4 | 4 | The risk question fits family lunches |
| p22 LaToya | 4 | 5 | "aPs" fixed |
| p23 Siobhan | 4 | 4 | Clear on a phone |
| p24 Adaeze | 4 | 4 | Clear |
| p25 Rhiannon | 3 | 4 | Sleep counter far from her 5 hours |
| p26 Theo | 4 | 4 | Clear |

## Motivation (NEXT.md 00:08), biggest risks first

1. **Effort against value: screens that ask nothing or repeat** (before the fix, 2 of 5 days with a plan and every
   no-plan day had Log today asking nothing; after, none). The review still asks for wins twice on one screen (all 52
   saw it). *Change:* Log today hidden when empty (done); one box for went well (For Claude).
2. **Feeling judged or lectured:** "How kind to myself were you today?" (Hannah, low that week) and the five-word
   rating of herself; Brian's "Grateful? I run a factory." 4 of 26 had a way-of-being question that read oddly (B76).
   *Change (For Claude):* quote their words ("How did “kind to myself” go today?").
3. **Autonomy: my words changed:** the risk answer lower-cased (2 of 26 hurt: LaToya fixed, Kofi For Claude); the
   way of being turned into "How … were you" (4). Everything else they typed was saved and shown as typed.
4. **Coming back:** the review ends on "Work's done for today. Tomorrow starts with “…”", and tomorrow's Daily plan
   carries the open to-dos; read as each person, this is the strongest reason to come back. The midday Home showing
   "Start my monthly review" to a day-old account (26 of 47 midday Homes) pulls the other way.
5. **Competence:** the plan's summary numbers the to-dos with "Most important" first, and the review shows "2 of 4
   done" and the week's Performance score (from 0 to 75% for Kofi after ticking two): a visible win the same day.
6. **Relatedness:** "Only you" on every screen; none of the 26 has a coach in these runs; nobody felt watched.

## What changed in this cycle (re-walked by the same people)

- B48: `dayStepsAsked` (the review's Log today only with something to log a day at a time) and `askedRows` (summaries list
  only the questions asked); B50: `howYouShowedUp`; B52: no sprint, Finish goes Home; the risk's answer keeps an acronym
  or "I" (`ownWordsInSentence`).
- Lasting tests: tests/performance/day-steps-asked.test.mjs (unit) and tests/personas/day-checks.mjs (browser, the suite
  runner's `persona-day`: p18 both runs, p09 and p13 run 2, p01, and p14's sprint; 48 checks).

## For Claude

- B76: ask the way of being with their words quoted, not built into "How … were you today?".
- The weekly-habits line that Log today carried: put it on the review's summary or Home's This week.
- Went well and Unplanned wins on one screen: one box.
- Habits and to-dos in one "What will you do today?" list: a small label for the habits.
- The sleep counter: start at last night's answer.
- The risk's answer: quote it as typed rather than lower-casing its first letter ("Slack").
- With no plan, Home offers neither the Daily plan nor the Daily review.

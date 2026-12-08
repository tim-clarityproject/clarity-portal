# Build your sprint (Start a sprint): 26 test people, 82 runs

8 Dec 2026, cycle 5, helper h2-days. The run-through strand (NEXT.md 7 Dec 23:58, 8 Dec 00:02, 00:07 and 00:08; working
rule 13). Branch `next` at c3f2824c plus this helper's fixes.

**How it was done.** Each test person (tests/personas/people/, their own `sprint` answers added this cycle) started a
sprint in the browser from Home (or wherever they could find the way in), on a fresh account with their own plan
written in from their Build your plan answers (tests/personas/lib/seedPlan.mjs), on the local stand-in, at their own
sizes. The walker (tests/personas/walk-sprint.mjs) recorded every screen and took its screenshot; I read the records
and screenshots as each person. **Be clear about what this is:** the people are written, not real; the walker types
fast and never hesitates, and it never touches "Which Strategy are they for?" before typing a habit (it models someone
who doesn't notice it). Minutes are estimates from reading and typing speeds. Tim's trusted clients are the last check.

Screenshots: `~/Downloads/clarity-phase-6a/cycle5-shots/personas-sprint/<person>-<size>-r<run>-<screen>-before.png`
(`-after`, `-change`, `-habit-sheet`, `-strategy-sheet`, `-99-end`, `-99-home`). Records: tests/personas/runs/sprint/.
Facts: `node tests/personas/summarise-days.mjs --tool sprint`.

## Coverage (exact)

- **People:** all 26. **Runs:** 82, all finished (none stuck): 52 walks (two per person) on the code as it was, then
  the 15 people below walked again, both runs, after the habit fix (30 more runs). The records kept are the latest run
  of each person, run and size: 52.
- **Run 1** (all 26): their whole plan, no sprint yet (a first sprint), straight through with their own answers.
  p18 (no clear goals): a plan with her Objective and no Strategies, adding one in place from the habits step.
- **Run 2** (all 26): a finished Sprint 1 ("Bring across from your last sprint") for 20 people; **Tim's kind of converted
  plan** (an archived earlier plan with its own sprint; the current plan's habits are the old actions, weekly yes or
  no) for p01, p07, p11, p20 and p21; p18 with no plan at all. In run 2 each person chose "Change it" on the first habit
  brought across, removed the last one, opened their new habit's sheet, and pressed Edit on the summary; the
  time-poor and ADHD people (p13, p16) closed part-way after the standard and came back from Home.
- **Sizes:** both runs at each person's own devices; the 10 people with a phone and a laptop walked once on each.
  26 phone runs, 26 laptop runs (of the 52 kept).
- **Re-walked after the fix:** p01, p05, p06, p07, p08, p09, p10, p11, p12, p13, p14, p16, p19, p21, p23 (runs 1 and 2).
- **Screens in every run:** Home, the way in, How long, When does it start, the standard, the habits (with the change
  editor, the habit sheet and, for p18, the Strategy sheet), peak moments, day one, the summary (and back through Edit),
  then the sprint page it lands on, Home after, and the saved rows read back.

## Results at a glance

- 51 of 52 runs started the sprint and landed on the sprint page; the 52nd is p18 with no plan, who is told "Build your
  plan first" (right). ~3.1 minutes and ~18 taps a run.
- **Saved as typed:** every label, every habit (kept, changed, removed, added) and every day-one to-do (in week 1) was
  in the database afterwards in all 51 runs.
- **The progress line (B45):** 8, 25, 50, 75, 88, 94, 100 in every run; it only moves forward and is full on the summary.
  B45 is not present in Start a sprint.
- **Dead ends:** none. p18 with no Strategy got "A habit belongs to a Strategy, and your plan has none yet." with Add a
  Strategy, saved one in place and came straight back to the box (NEXT.md 00:07 holds).

## Screens ranked by confusion

1. **What habits will you work on this sprint?** (51 visits, 26 people; 41 seconds on average, up to 61; the longest
   screen, 1.3 screens of scroll, up to 2 with "Change it" open).
   - **A typed habit was filed as "yes or no each day, 5 days a week" whatever it said (fixed).** Before the fix, all 23
     people who typed a habit got that: "One retainer pitch a week" showed on Ollie's sprint page as "0 of 5 days this
     week", "Call one board member each week" (Faisal) and "Night shift visit once a week" (Siobhan) the same. Ollie:
     "It says I've to pitch five days a week. I said one." **Now** a habit is measured as its words say (`quickMeasure`
     in src/lib/performance/sprintStart.js): "3 training sessions a week" counts 3, "twice a week" counts 2, "once a
     week", "each week", "weekly", "fortnight", "every Friday" or "on Fridays" is yes or no once a week; anything else
     stays yes or no on 5 days. Re-walked: 10 people's habits now read as they meant (p01, p05, p07, p08, p11, p14, p16,
     p19, p21, p23). **Still not right for 8 people**, whose words carry no week: "Demo to one accountancy firm" (Kofi),
     "Lineout session with the forwards coach" (Ewan), "Drop-in to one phonics lesson" (Priyanka), "Incident review
     within 48 hours" (Tomasz), "Clinic build check with the owner" (Carla), "Call two families a day" (LaToya),
     "Training shift with Jess" (Rhiannon), "Sleep 8 hours on travel days" (Theo). The chip "5 days a week" is there but
     small. **Proposal (For Claude):** after Enter, the measure chip is the picker (Todoist's highlighted date), so the
     person sees and taps it in place.
   - **"Which Strategy are they for?" sits above the box and starts on Strategy 1, so a habit lands under the first
     Strategy unless it's changed first.** 10 of the 25 people who typed a habit got it under the wrong Strategy:
     Grace's "Leave on time twice a week" under "Fill rota gaps from our own bank", Tamsin's "Pipeline review every
     Friday" under "Coach the reps on discovery calls", Bryce's "Leadership group check-in Mondays" under "Make every
     session count", Theo's "Sleep 8 hours on travel days" under "Routine on every putt" (also p06, p09, p14, p15, p20,
     p22). Callum: "I didn't see I had to pick the Strategy first, it was above the box." **Proposal (For Claude):** with
     more than one Strategy, each row carries its Strategy as a chip that opens the picker, and the list's drop-down
     goes; or the box asks for the Strategy straight after Enter.
   - **"1 times a week" (fixed).** Yusuf's "Board member meetings" read "1 times a week" (both runs). Now "1 time a
     week" (`habitMeasureLine`).
   - **Converted plans flatten counts.** For p01, p07, p11, p20 and p21 every old action arrived under "From your plan"
     as "Once a week" ("Days I stay out of daily ops: Once a week" for Faisal, who meant 2 a week). They had to choose
     "Change it" on each. That's 084's conversion (each old action a weekly yes-or-no habit), working as decided; noted
     for Claude.
   - **Three labels for where habits come from** ("From your plan", "Bring across from your last sprint", "Also in your
     plan"). Two runs (p14, p20) read them as the same thing. Minor; no change proposed.
   - "Change it" opens the whole editor inline (name, measure, target, impact): clear, and Hugo said "good, I can see
     everything", but on a phone it doubles the screen.
2. **When do you need to be at your best?** (51 visits; nothing there in all 51). An empty "Peak moments in this
   sprint" card with only the square add. Hannah (low): "I don't have any of those. Am I meant to?" Brian: "Blank page,
   Next." Nobody added one. **Proposal (For Claude, a screen change):** ask it only when a peak moment falls in the
   sprint, and otherwise offer "Add a peak moment" as a quiet line on the summary.
3. **What's your performance standard this time?** (51). "This time" on a first sprint (26 runs) reads as if they'd
   done one before (Yusuf, an ESL reader: "This time? It is my first time."). The explanation under it is the
   Performance score's, which the person hasn't met yet. It wraps to 2 lines on a phone. **Proposal (wording, For
   Claude):** "What's your performance standard?" on a first sprint.
4. **How long is this sprint?** (51). "Just started a new role? Here's a first 90 days template" fits 1 of 26 (Callum,
   the new manager); 25 read past it. The optional name box was used by 19 of 26 ("Q1 margin push", "Audit"). Fine.
5. **What will you do on day one?** (51). Clear for all; 53 characters typed on average. Its "Which Strategy does it
   serve?" also starts on Strategy 1; the walker picked each person's own Strategy there, so the same risk as the
   habits step is untested on this screen.
6. **The summary** (76 visits with the Edit round trips). Clear; Edit opens one question and "Save my edit" comes
   straight back (24 of 24 who tried). No problems.
7. **When does it start?** (51). Clear. 22 of 26 took the suggested next Monday (see Motivation: the wait).

## The way in (findability)

- 41 of 52 runs found "Start a sprint" as Home's one button. In 11 runs Home's button was something else at that hour
  (another suggestion for that hour in their own zone, such as the wind-down after 21:00): **the
  plan page has no Start a sprint at all**, 4 runs found it on Plan › Performance Sprint, and 7 had to type the address
  (p18 both runs: her Home says Build my plan with "Strategies: Next").
- **Proposal (For Claude):** a quiet "Start a sprint" on the Individual Performance Plan page while no sprint is
  running.

## Usefulness (1 to 5, the person's own view of what they got)

| Person | Run 1 | Run 2 | Why |
|---|---|---|---|
| p01 Margaret | 4 | 3 | Quick; converted plan's habits all "Once a week" to fix |
| p02 Kofi | 4 | 4 | Started today; "Demo to one accountancy firm" filed daily |
| p03 Daniela | 4 | 4 | Day one with Coach Reyes is the useful bit |
| p04 Ewan | 4 | 4 | Six weeks, short and fine |
| p05 Grace | 3 | 4 | Before the fix "twice a week" was 5 days; habit under the wrong Strategy |
| p06 Priyanka | 4 | 4 | Clean; phonics drop-in under the wrong Strategy |
| p07 Hugo | 4 | 3 | Converted plan: everything weekly |
| p08 Tamsin | 4 | 4 | Wrong Strategy for the pipeline review |
| p09 Callum | 4 | 4 | The only one the 90-day template fitted; he didn't need it |
| p10 Leilani | 5 | 5 | Started today, six weeks, exactly her block |
| p11 Rafael | 4 | 3 | Converted plan; "Review one losing trade each Friday" right after the fix |
| p12 Brian | 3 | 3 | "Fine. Five screens to say twelve weeks and go." |
| p13 Marcus | 4 | 3 | Fast; came back from Home to the habits step (good) |
| p14 Yusuf | 3 | 3 | "1 times a week" (fixed); "this time" puzzled him |
| p15 Tomasz | 4 | 4 | Incident review filed daily |
| p16 Ollie | 3 | 4 | Before the fix "one pitch a week" was 5 days; fixed |
| p17 Hannah | 3 | 3 | Empty peak moments made her feel behind |
| p18 Imogen | 4 | 2 | Adding a Strategy in place worked; with no plan, only "Build your plan first" |
| p19 Bryce | 4 | 4 | Leadership check-in under the wrong Strategy |
| p20 Carla | 4 | 3 | Had to type the address; converted plan |
| p21 Faisal | 4 | 3 | Converted plan flattened "2 a week" |
| p22 LaToya | 4 | 4 | Had to type the address once |
| p23 Siobhan | 4 | 4 | "once a week" right after the fix |
| p24 Adaeze | 4 | 4 | Clear |
| p25 Rhiannon | 4 | 4 | Training shift filed as 5 days |
| p26 Theo | 4 | 4 | Travel-day sleep filed as 5 days, wrong Strategy |

## Motivation (NEXT.md 00:08), biggest risks first

1. **Effort against value, and feeling behind: a habit measured wrongly** (18 of 23 people who typed one, before the
   fix; 8 after). A weekly habit filed as "5 days a week" turns into "0 of 5 days this week" on the sprint page from
   day one: the person is behind before they've started. Ollie: "That's the thing that'd make me stop opening it."
   *Change:* fixed for words that say how often; the measure chip as a picker after Enter (For Claude).
2. **Autonomy: my habit under someone else's Strategy** (10 of 25). The person's own words are kept, but filed where
   they didn't put them; the Dashboard and the debrief then credit the wrong Strategy. *Change:* the Strategy per row
   (For Claude).
3. **Coming back: the six-day wait** (22 of 26 started next Monday). The sprint page then says "You can log your habits
   and tick off to-dos from that day." Margaret: "I've just done this and now I wait a week?" Day one is a to-do in week
   1, so nothing shows this week. *Change (For Claude):* when today is Monday to Wednesday, suggest today; or put the
   day-one to-do in this week's list.
4. **Feeling: an empty screen asking about peak moments** (51 of 51 had none; the low and the sceptical felt it most:
   p17, p12, p18). *Change:* show it only when there is one (For Claude).
5. **Competence: an early win** is there for everyone: a clear summary, a dial, "Saved. Your Performance Sprint starts
   Mon 14 Dec." and the day-one to-do already in week 1. Read as each person, the summary was the clearest screen.
6. **Relatedness:** the eye says "Only you" on the habits and day one. None of the 26 has a coach in these runs, so
   nothing says what a coach would see; nobody felt watched.

## What changed in this cycle (all re-walked by the same people)

- `quickHabit` reads how often from the words (`quickMeasure`); lasting test tests/performance/sprint-habits-step.test.mjs.
- "1 time a week" (`habitMeasureLine`); lasting tests tests/performance/day-steps-asked.test.mjs and
  tests/personas/day-checks.mjs (p14 at 1280 and 390, suite runner `persona-day`).

## For Claude

- The habit's measure as a tappable chip after Enter; the Strategy per habit row instead of the list's drop-down (and
  the day-one Strategy likewise).
- Ask peak moments only when one falls in the sprint.
- "What's your performance standard?" on a first sprint (wording).
- A Start a sprint way in on the plan page while no sprint runs.
- Suggest today early in the week, or put day one in this week.
- Converted plans: old actions with a number might keep it as a count (084's rule is weekly yes or no).

## After cycle 6 (8 Dec 2026, helper h8-sprint-daily)

NEXT.md 8 Dec 08:35 answer 4 and 04:25 answer 8, built on `next` (7e31e8ef) and re-walked by the same 26 people with the
same walker (tests/personas/walk-sprint.mjs; one change to it: after Enter it picks the Strategy each person meant for
their habit, written into people/*.json as `sprint.newHabitStrategies`, because the step now asks). Local stand-in only,
muted, fresh account per run, Tuesday 8 Dec, 09:30 to 10:20 GMT (each person in their own zone).
Screenshots: `~/Downloads/clarity-phase-6a/cycle6-shots/h8-sprint-daily/sprint/`. Records: /tmp only (not kept);
the lasting browser checks are tests/personas/cycle6-checks.mjs (`persona-cycle6`, 109 checks) and
tests/performance-sprint/habits-step.mjs (41 + 41).

**Coverage (exact):** all 26 people, runs 1 and 2, 52 records kept (26 phone, 26 laptop); 55 walks in all (p21 run 1
again after a screen caught "Loading your plan" on the loaded machine; p01 and p07 run 2 again after the converted
plan's seed learnt to keep a count). 51 of 52 started the sprint; the 52nd is p18's run 2 with no plan ("Build your
plan first", right).

**Before and after (cycle 5's 52 kept records against these 52):**

| | Cycle 5 | Cycle 6 |
|---|---|---|
| Screens, run 1 / run 2 | 7.0 / 8.0 | 6.0 / 7.0 (no empty peak moments screen) |
| Taps, run 1 / run 2 | 15.6 / 20.7 | 15.5 / 20.6 (one more on the habits step to pick the Strategy, one fewer for peak moments) |
| Minutes, run 1 / run 2 | ~2.9 / ~3.5 | ~2.8 / ~3.3 |
| Habits typed filed under the Strategy meant | 15 of 25 | 47 of 47 (asked on the row for all 46 with more than one Strategy) |
| Peak moments screen with nothing in it | 51 of 51 | 0 (none fell in a sprint) |
| Started today | 6 of 51 (22 of 26 waited for next Monday) | 50 of 50 (Today first and suggested, Tuesday) |
| Found Start a sprint without typing the address | 45 of 52 | 51 of 52 (Home 50, the plan page 1: p18, whose Home says Build my plan); the 52nd has no plan |
| Converted plans' counted habits | "Once a week" for every one | "2 times a week" (Faisal, Carla, Hugo), "5 times a week" (Margaret); yes or no once a week where the old plan had no count |
| The summary's line for an added habit | "X is for this sprint only." (and the next sprint offered it anyway) | "“X” isn’t added to your plan. Your next sprint offers to bring it across." |
| Habits example | "For example, phone off by 21:00, or 3 training sessions a week." | "e.g. Phone off by 21:00" |

**Screens, in order of confusion now:**
1. **What habits will you work on this sprint?** (42 seconds on average, 5.4 taps). The Strategy is now asked at the
   moment it matters: Enter, and the new row opens its Strategies under it; one tap and the box is ready again. Grace:
   "Oh, it wants to know which one. Good, it's the return-to-work one, not the rota one." Nobody was filed wrongly.
   **Still there:** 14 people's habits whose words carry no week stay "5 days a week" (Kofi's "Demo to one
   accountancy firm", Ewan's "Lineout session with the forwards coach", Tomasz's "Incident review within 48 hours",
   Rhiannon's "Training shift with Jess", Theo's "Sleep 8 hours on travel days" and 9 more). The measure is now a chip
   on the row that opens how it's measured in place, so it is one tap to fix, but the walker, like a hurried person,
   doesn't tap it. For Claude: open the measure chip straight after the Strategy is picked when the words say nothing
   about how often, or leave it.
2. **What will you do on day one?** Clear. Because the sprint now starts today, the day-one to-do is in week 1, which
   is this week: Grace's "Ask the bank office on Thursday" and Ewan's "Ring the owner Wednesday" are on this week's list,
   not a week away.
3. **When does it start?** Clear: "Today, Tue 8 Dec" first with "suggested", next Monday under it.
4. **How long is this sprint?** and **What's your performance standard this time?** as cycle 5 ("this time" on a first
   sprint still puzzles Yusuf; wording for Claude, not in this cycle's list).
5. **The summary**: clear; the added habit's line now says what will happen.

**Usefulness (1 to 5, run 1 / run 2):** p01 Margaret 4/4 (her one-to-ones kept at 5 a week), p02 Kofi 4/4, p03 Daniela
4/4, p04 Ewan 4/4, p05 Grace 4/4 (right Strategy now), p06 Priyanka 4/4, p07 Hugo 4/4 (client lunches 2 a week kept),
p08 Tamsin 4/4 (pipeline review under deal reviews), p09 Callum 4/4, p10 Leilani 5/5, p11 Rafael 4/3 (converted: his
"5 days a week" thesis habit comes over as once a week; only counts are kept), p12 Brian 4/4 ("Four screens and go.
Fine."), p13 Marcus 4/4, p14 Yusuf 4/4, p15 Tomasz 4/4, p16 Ollie 4/4, p17 Hannah 4/4 (no empty peak screen), p18 Imogen
4/2 (no plan in run 2, as before), p19 Bryce 4/4, p20 Carla 4/4, p21 Faisal 4/4 ("2 a week, yes, that's what I said"),
p22 LaToya 4/4, p23 Siobhan 4/4, p24 Adaeze 4/4, p25 Rhiannon 4/4, p26 Theo 4/4 (his habit under travel, not putting).

**Motivation, after:**
1. **Coming back (was the biggest risk):** the six-day wait has gone for anyone starting Monday to Wednesday. Margaret:
   "I've done it and it's started. I can log tonight." The day-one to-do is in this week, so Home has something today.
   From Thursday the suggestion is still next Monday (a part week is a poor first week), so a Thursday-to-Sunday starter
   still waits; Today is there to pick.
2. **Autonomy:** every habit sits where its person put it, because they chose it. Callum: "I see which one it's under,
   and I picked it." The cost is one tap per habit.
3. **Feeling:** nobody met an empty peak moments screen; Hannah (low that week) no longer "feels behind" before she starts.
4. **Effort against value:** one screen fewer and the same taps; the remaining risk is the 5-days-a-week default on
   habits whose words don't say (see 1 above), which turns into "0 of 5 days this week" on the sprint page.
5. **Competence and relatedness:** as cycle 5 (the summary and the dial; "Only you" on every screen, no coach in these runs).

**For Claude (from this walk):** open the measure chip after the Strategy when the words don't say how often; a
converted "5 days a week" habit (Rafael) is carried as once a week because 084's old actions only kept counts.

# PERSONAS, cycle 8 (tools): the client tools after C7-T3 to T16

Helper `tools`, branch `c8-tools`, restarted in cycle 22 (9 Dec, 00:30 to 01:10 London, so the app's day was Tue 8 Dec). Local stand-in only (api 54840, app 4840), every browser muted. The records are `tests/personas/runs/reviews-c8/<tool>/`; the screenshots are `cycle8-shots/tools/<tool>/` and `cycle8-shots/tools/checks/`. The script drives and records. The judgements below are the reviewer's, made from those records and screenshots.

## Coverage

| Tool | People (each at 390 and 1280) | Runs | Finished | Median time (walked) | Label now |
|---|---|---|---|---|---|
| Monthly review | p01 Margaret (CEO), p05 Grace (ward leader), p13 Marcus (time-poor, US) | 6 | 6 | 6.5 min | ~7 minutes (was ~3 on Home, ~5 on the tile) |
| First check-in | p03 Daniela (head coach, Dubuque), p09 Callum (new manager), p16 Ollie (ADHD founder) | 6 | 6 | 9.5 min | ~10 minutes (was ~6) |
| Weekly debrief, late (week 1, opened on the new week's Tuesday) | p07 Hugo (law partner), p12 Brian (sceptic), p17 Hannah (stressed, low) | 6 | 6 | 4.2 min | ~5 minutes (unchanged) |
| Health Check by a coach's link | p01 Margaret, p13 Marcus, p14 Yusuf (ESL, Dubai) | 6 | 6 | 14.1 min | ~15 minutes (unchanged) |

Run 1 is each person's own first device and run 2 the other size. Run 2 opens See an example where it's offered. In run 2 the time-poor, ADHD, low and sceptical people skip whatever can be skipped. The medians are in `tests/personas/tool-medians.json`, and `tool-time-labels.test.mjs` fails if a label is ever under its median.

The lasting browser check (`persona-reviews`, 64 of 64 at 390 and 1280) also walks Grace through:
- the Monthly review's commit (written with no day, refused; Tomorrow picked; skipped whole);
- a late debrief to its Finish and back;
- the Daily plan's way-of-being box filled to its limit;
- a Health Check link opened, stopped after its objective, and opened again in a fresh browser.

## Per tool

**Monthly review.**
- **Seen:**
  - The first screen now reads "Alex reads this before your next session." (shot `p05-…-390-r1-01`).
  - "These questions are about the past month." appears once, on the first Hardware question and on the first Software question. No question repeats it.
  - The commit offers Today, Tomorrow, Next Monday and Another day as answers. Written with no day, it says "Choose a day to carry on." Skipped, it makes no to-do.
  - The summary's "Your next step" shows the step and "It's in your to-dos for tomorrow."; there is no second "One next step".
  - The toast is "Saved. Alex will see this before your next session."
  - The progress line moves on every screen from the first. The one stall left is the travel question that asks a follow-up (p13).
- **Still rough:** three questions wrap to 3 lines on a phone (anxiety, exercise, sitting). The commit screen shows Next and Skip this step together until something is typed. That's GuidedTool's rule ("Skip only where Next is blocked"), and it reads as two ways out.
- **Motivation:**
  - **Relatedness** is up: Alex is named before the first question and again in the toast, so the answers clearly go to a person.
  - **Effort against value:** the honest ~7 minutes is more than the ~3 it said before. Marcus (time-poor) would rather know: at 7 minutes he finished both runs, where in cycle 7 he felt misled.
  - **Autonomy:** the day is picked, never typed, and skipping still works.

**First check-in.**
- **Seen:** Alex is named on the first screen above "Let's start with 5 questions about that." The past month is said once. All 6 runs finished at 8.6 to 10.6 minutes, under the new ~10.
- **Rough:** at 27 screens it is the longest client tool. Ollie (ADHD) at 390 took longest (10.6 minutes), and his typing tailed off over the goals.
- **Motivation:**
  - **Competence:** the line moving from the first screen helped, because there's no early "stuck at 8%".
  - **Coming back:** the label now matches what he experienced.

**Weekly debrief (late).**
- **Seen:**
  - Opened on Tuesday for week 1, it asks "What will you change this week?" and "What's planned for this week?" under "This week's to-dos".
  - The commit is "What will you do first?" with Today, Tomorrow, then Thu 10 Dec to Sun 13 Dec. Monday is gone, so no Monday is offered (shot `p17-…-390-r1-09`).
  - "Tap a day to fill it in." sits over the numbers, and the empty boxes are drawn as Log today's.
  - The summary heading is "Great week, Margaret. You beat your standard." or "Here's your week, Hannah.".
  - A finished debrief reopened offers "Save my edit", never Finish my debrief (B171).
  - The to-do keeps the day picked (`planned_on`).
- **Changed after the walks:** "What went well this week?" reads "What went well in week 1?" when late (checked by build and suite, not re-walked).
- **Rough:** the streak line "This week starts your streak." reads oddly on a late debrief.
- **Motivation:**
  - **Feeling:** Hannah (low) wasn't told off for being late, and the words fit her Tuesday.
  - **Brian (sceptic):** without the "!" there's nothing cheesy to dismiss.

**Health Check by link.**
- **Seen:**
  - The first screen says "~15 minutes" beside Begin, and "You can stop and come back to this link." under it.
  - Reopening the same link on another browser, with the same email and code, lands on the next question ("How will you achieve your objective?"). Answers save as they're typed, so the line is true. Checked at both sizes in `persona-reviews`.
- **Rough:** Yusuf (ESL) took 18 to 19 minutes, over the label. The median holds. The question wraps to 4 lines on his phone.
- **Motivation:**
  - **Autonomy:** "stop and come back" lowers the cost of starting.
  - **Effort against value:** the results page made the 15 minutes feel worth it for Margaret.

## Things the walker counted that aren't problems

- "Coach named on 0" for the check-ins: the walker reads only the screen's body, and the line is in the nudge under the question (visible in the shots).
- "In by: typed the address" for the debrief: the walker looks for "Start my debrief", and Home now offers "Your weekly debrief" (C7-T2's form).

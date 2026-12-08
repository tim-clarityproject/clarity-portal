# Test people, cycle 7 (h9): the weekly debrief, the First check-in, the Monthly review and the guest tools

Walked on 8 Dec 2026 on the local stand-in only, on branch c7-h9. The walker is `tests/personas/walk-reviews.mjs`. The people's answers are in `tests/personas/lib/reviewAnswers.mjs`. The records are in `tests/personas/runs/reviews-c7/<tool>/`. The facts come from `node tests/personas/summarise-reviews.mjs --tool <tool> --screens`. Screenshots are in `~/Downloads/clarity-phase-6a/cycle7-shots/h9/<tool>/`.

The script drives the screens. The judgements below are the reviewer's, written from the records and screenshots. Every person had a coach: Alex Morgan, the stand-in's owner, set up as their coach exactly as accepting his invite would. Guests arrived by a link Alex sent (guest_link_send, and coach_hc_create for the Health Check). Times are estimates of each person's own pace (walkCommon's humanSeconds), not measured times.

## Coverage

| Tool | People | Runs per person | Sizes | Runs | Screens per run | Est. time |
|---|---|---|---|---|---|---|
| Weekly performance debrief | 10 | 2 | run 1 on own device, run 2 on the other (390 and 1280 each) | 20 | 10 | 3 to 6 min (avg 4.3) |
| First check-in | 10 | 2 | 390 and 1280 each | 20 | 27 (29 once) | 8 to 12 min (avg 9.7) |
| Monthly review (first check-in done last month) | 10 | 2 | 390 and 1280 each | 20 | 23 | 7 to 9 min (avg 7.4) |
| Guest link for a tool (Get unstuck ×4 people, Give difficult feedback ×3, Prepare for a difficult conversation ×3) | 10 | 2 (+17 re-walks after a walker fix) | 390 and 1280 each | 20 + 17 | 6 to 12 | 2 to 6 min |
| Outside Strategic Alignment Health Check, sent by Alex | 10 | 2 | 390 and 1280 each | 20 | 23 to 29 | 10 to 19 min (avg 12.8) |

**People:**
- p01 CEO, Leeds
- p03 head coach, Dubuque
- p05 ward leader, Manchester
- p07 law partner, London
- p09 new manager, Glasgow
- p12 sceptic, Sheffield
- p13 time-poor VP, Chicago
- p14 ESL strategy lead, Dubai
- p16 ADHD founder, Melbourne
- p17 low and stressed, Cardiff

**Run 2:** "See an example" was opened where offered. The time-poor, ADHD, low and sceptical people skipped whatever could be skipped.

**Every run finished.** Three guest runs stuck at first because of the walker, not the portal: the phone's long-writing view needs Done between boxes. They were walked again and finished.

**Not covered:**
- The Health Check's "Email my link".
- Any guest's "Create my free account".
- What a guest sees once the link has expired.

## Bugs (C7-T…)

**Fixed, with lasting tests**

- **C7-T1: questions ran off the edge of a phone.** The First check-in and Monthly review questions with a term's ⓘ were cut off at 390px: "On average, what do you drink in a week?", "…strength training?" and "…heavy drinking session?". The whole question had been held on one line by the eye's `ds-title-end` wrapper, and the term's words were held together too (scrollWidth 442 in a 350px column).
  - Fix: `titleWithAside` and `endWithIcon` (keepWords.jsx) now hold only the icon to the words before it, with a word joiner. TermInfo holds only the term's last word with its ⓘ.
  - Evidence: `cycle7-shots/h9/checkin/p05-ward-leader-checkin-390-r1-14.png` (before) and `checks/t1-*.png` (after).
  - Test: `tests/personas/review-checks.mjs` C7-T1, at 390 and 1280.
- **C7-T2: no way to the debrief from Home in the morning.** While the week's debrief is open, Home offered it only after 12:00, as the one suggestion. In the morning, or in another time zone (Dubuque, Chicago, Melbourne at 02:50), nothing on Home led to it. 6 of 20 runs had to type the address.
  - Fix: What needs you now lists "Your weekly debrief · Open until Wed 9 Dec" whenever the debrief is open and isn't already the suggestion. This is B91's pattern for peak reviews.
  - Tests: `tests/performance/home-cards.test.mjs`, and `review-checks.mjs` C7-T2 (including a morning time zone, checked with America/Chicago at 09:40).
- **C7-T10: "…and when?" with no way to answer when.** The Monthly review's "What will you do first, and when?" had only a words box. Working rule 2 says never make people type what they could pick.
  - Fix: it now has "Which day?" and "Time" pickers, as Build your plan's first step does. The to-do goes into that day's sprint week (`firstTodoPlace`), or into the Backlog with its day.
  - The day is optional; see "For Claude".
  - Test: `review-checks.mjs` C7-T10. The saved to-do keeps the day picked.

**Not fixed (for Claude or Tim)**

- **C7-T3: a late debrief asks about a Monday that has gone.** On Tuesday the debrief of week 1 asked "What will you do first on Monday?" (Monday was yesterday). It also showed "What's planned for next week?" over Mon 7 to Sun 13 Dec, the week already running. All 20 runs saw this.
  - The words are Draft 11's, approved by Tim, so they weren't changed.
  - Recommendation: once the new week has started, ask "What will you do first?" with a day picker, and title the week "This week".
- **C7-T4: the time labels are too low.** The First check-in says "~6 minutes" (spec) but took 8 to 12 minutes in the estimates: 27 screens and about 250 characters typed. The Monthly review says "~3 minutes" (Home's What needs you) but took 7 to 9 minutes over 23 screens. Effort against value: a busy person who budgets 3 minutes and is still going at 7 learns not to trust the labels.
  - Recommendation: "~10 minutes" and "~8 minutes". This needs Tim, because the times come from the spec.
- **C7-T5: the coach is invisible inside the check-ins.** Alex is named on 0 of 27 First check-in screens and 0 of 23 Monthly review screens (only behind "Who sees my answers?"). He appears only in the closing toast.
  - The two toasts also disagree: the First check-in says "Saved. Alex will see this before your first session." The Monthly review says "Saved. Your coach can see it before your next session.", not naming him.
  - Recommendation: the Monthly review toast should name the coach as the first one does (a word change, so Tim's call).
- **C7-T8: two "next step" asks in a row in the Monthly review.** It asks "What will you do first, and when?", then the summary offers "ONE NEXT STEP" with three more suggestions (Add it as a habit / to-do).
  - Recommendation: one place for the commitment. Either fold the suggestions in as "See an example" on the commit question, or drop the commit when a suggestion is taken.
- **C7-T6: the guest's script isn't on the page they end on.** A Give difficult feedback guest's final page shows only "Here's when you'll have the conversation." and the date. The script and the questions, the thing they came for, are only in the PDF, and there's no Copy script (the signed-in summary has one).
- **C7-T11: the coach disappears after the guest's first screen.** On guest links the coach is named only on the opening screen ("Only you and Alex will see your answers.").
  - Prepare for a difficult conversation's "Want to talk this through with Alex?" (tool-questions.md) doesn't appear for a guest, even though Alex sent the link.
  - The Health Check results have no line saying Alex has them or what happens next.
- **C7-T12: the guest types an email Alex already gave.** The guest types their email and a 6-character code, even though Alex made the link for that email and the email carries both. That's about 30 characters before anything starts; DocuSign and Calendly links open straight into the job. Pre-filling the email is a security call for Tim.
- **C7-T13: questions too long for a phone.** The phone questions wrap to 3 or 4 lines: "In the past month, on average, how often did you feel tense, restless, nervous or anxious, or find it hard to switch off?". This breaks question rule 1 ("one short sentence"), and "In the past month, on average," is repeated on 18 screens.
  - Recommendation: say "In the past month" once on the section's first screen.
- **C7-T14: the progress line stalls at the start.** The First check-in's progress line stays at 8% for its first three screens (the 8% floor over 27 steps), and the Monthly review's for two. It never goes back, but a person sees no movement while typing the longest answers.
- **C7-T15: the debrief's numbers step doesn't say the days can be filled in.** "Here's week 1 in numbers." shows dashed empty day boxes for yes/no and count habits and doesn't say they can be filled in now. Every walker who tapped a box left it empty.
- **C7-T16: the debrief celebrates with an exclamation mark.** "Great week, Margaret! You smashed your standard." is the one exclamation in the walk, and loud next to the calm voice elsewhere. Tone is Tim's call.

**Not a bug (the walk's own artefacts):**
- The space before "?" in the record is the ⓘ button between the words.
- "Everything held steady" on the Monthly review comes from the seeded First check-in having no answers.

## Motivation

The 8 Dec 00:08 lens: autonomy, competence, relatedness, effort against value, coming back, feeling.

### Weekly performance debrief

- **Autonomy:** good. Every question but the commit can be skipped; p12 and p13 skipped freely and still finished in about 3.3 minutes.
- **Competence:** "Out of 10, how did week 1 go?" then "Why not a 4?" works well, and the summary's "Week 1: 5 out of 10" and score are clear.
  - The numbers step is the weak point (C7-T15). People don't know they can fill in last week.
- **Relatedness:** this is the one tool that names the coach: "Share with Alex, Only you can see this debrief." That's a real choice, and the right default.
- **Effort against value:** about 4 minutes for 10 screens is worth it.
- **Coming back:** the streak ("1 week. This week starts your streak.") is a gentle pull back.
  - The late-debrief wording (C7-T3) makes Tuesday users feel they did it wrong.
  - The fixed C7-T2 means a morning or overseas user can now find it from Home.
- **Feeling:**
  - p17 (low): "Great week" never shows for a low week; "Here's your week, Hannah." is kind.
  - p01 and p07 got "Great week… You smashed your standard!", which the sceptic p12 would find cheesy.

### First check-in

- **Autonomy:** good. "Do this later" is on the first screen, and every question can be skipped.
- **Competence:** the five goal questions ("Imagine it's a year on…") are the strongest writing in the walk.
  - The 16 Hardware and Software questions are clear one-taps.
  - The repeated "In the past month, on average," makes them read like a form (C7-T13).
- **Relatedness:** this is the weak point (C7-T5). It's the tool most clearly *for* the coaching relationship, yet Alex is absent from every screen until "Alex will see this before your first session."
  - p09 (new manager) and p17 (low) would answer more honestly knowing who reads it, and why, before starting.
- **Effort against value:** at 8 to 12 minutes against a "~6 minutes" label, it was the most likely to be dropped part-way by p13 and p16 (C7-T4).
  - The starting point (Hardware 58/100, Software 50/100) and the one next step feel worth it at the end.
- **Coming back:** "Next month's review will show what's changed." is a good hook.
- **Feeling:** the scores in /100 can sting for a low person. p17's 25/100 in five Software areas, with no words, would feel like a verdict.

### Monthly review

- **Autonomy:** good.
- **Competence:** the same questions as the First check-in, so they're familiar the second time.
  - The commit now has a day picker (C7-T10).
  - The summary then asks for a next step again (C7-T8).
- **Relatedness:** the coach is named nowhere, and the toast says "Your coach" (C7-T5).
- **Effort against value:** 7 to 9 minutes against "~3 minutes" (C7-T4).
  - The over-time graph and "What improved" are the reasons to come back, and they only pay off from the second review.
- **Feeling:** calm and neutral.

### Guest links (Get unstuck, Give difficult feedback, Prepare for a difficult conversation)

- **Autonomy:** high. Short tools, with "Delete my answers" at the end.
- **Competence:**
  - Get unstuck's GROW questions take the person's own goal into each question ("What's in the way of 'A staff that runs practice…'?"). This is the best "my words came back to me" moment of the walk.
  - Prepare's eleven questions are demanding but purposeful (about 4 to 5 minutes).
- **Relatedness:** this is where it's weakest (C7-T11). Alex sent the link, and after "Only you and Alex will see your answers." he is never mentioned again: no "Talk it through with Alex", nothing saying Alex has it.
- **Effort against value:**
  - Typing an email and a code first is friction (C7-T12).
  - The feedback guest ends on a page without their script (C7-T6).
  - The value lands in the PDF, and the sign-up offer ("It's free, and this plan moves into it.") is clear and not pushy.
- **Coming back:** the sign-up card is the only way back, which is right for a guest.

### Outside Strategic Alignment Health Check (sent by Alex)

- **Autonomy:** fine.
- **Competence:**
  - The objective, then Success Factors, then weights, then projects runs logically.
  - Rating every project against every factor is 3 screens a project. With 4 projects and 3 factors it's 29 screens and about 13 to 19 minutes (p14, ESL, 18 to 19).
  - The results page is rich and well ordered (chart, projects, objective, factors, questions last).
- **Relatedness:** Alex is named on the code screen and behind the eye only. The results don't say what Alex will do with them (C7-T11).
- **Effort against value:** the highest effort in the walk, and the results justify it for the CEO, COO and law-partner types (p01, p05, p07). p13 and p16 would stop around project 2.
  - Recommendation for Tim: show "~15 minutes" where the link opens, and allow "Finish the projects later".
- **Feeling:**
  - For p17's low answers the headline "None of your projects is above your line of importance yet." is honest but flat.
  - A line on what to do next with Alex would turn it into an action (Action first, rule 2).

## T6: the toasts walked by their real actions

Toasts were walked as the real actions, not the test event, at 390 and 1280, light and dark. The scroll position was wherever the action left the page, plus Home from its top and its end.

- **Coach toasts:**
  - Add client ("Tobias Renwick is in your clients") and its set-up's Done ("Tobias is set up")
  - a client page's Getting started tick, Copy link, and About edit
  - Book the call from the calendar ("Booked. Ava gets an email…")
  - Finances' Edit targets saved over the chart
  - a £120 part refund of an organisation's invoice
  - an organisation's invoice sent ("Sent to accounts-…@… with Invoice CLARITY-… attached.")
- **Client toasts:**
  - Home's Quick add from the top and from the end
  - the Daily plan's Quick add
  - Give difficult feedback's summary and Copy script (it says "Copied" on its button; no toast)
  - the Pressure plan's rehearsal to-do on its summary
  - the Emotional wash's to-do on its summary

**Found and fixed in `Toast.jsx`:**
- "Booked." sat over the calendar's days (390) and over Ava's new event (1280). It had been placed while Book a call was still fading out over the page.
- On a phone, Home's Quick add left "Daily plan" under the room kept for "Added to today and this week.". It had been measured while the sheet was closing and the page was being handed back its scroll.

A toast that arrives as a panel or Quick add sheet closes is now placed again once that has settled. A fading dialog leaving the page now counts as a change.

**Lasting check:** `tests/design/toast-clear.mjs` has the new parts `actions-coach` and `actions-client` (suite runner: `toast-clear:actions-coach-1280` / `-390`, `actions-client-1280` / `-390`).

Screenshots: `cycle7-shots/h9/toasts/real-*.png`.

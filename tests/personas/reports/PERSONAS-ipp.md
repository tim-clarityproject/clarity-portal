# Build your plan (the Individual Performance Plan): 26 test people, 75 runs

8 Dec 2026. The run-through strand (NEXT.md 7 Dec 23:58, 8 Dec 00:02 and 00:08; working rule 13). This is the
**before** state: `next` at c7b0808c, walked while another helper changes Build your plan in another worktree, so these
runs are the baseline the fixes will be re-walked against.

**How it was done.** Each test person (tests/personas/people/, written in full) built their plan in the browser from
Home's "Build my plan" to "Start my first sprint", with their own answers, on a fresh account (so an empty plan), on the
local stand-in, at their own sizes (390 for a phone, 1280 for a laptop). The walker (tests/personas/walk-ipp.mjs)
recorded every screen and took its screenshot. I then read the records and screenshots as each person, in their own
voice. **Be clear about what this is:** the people are written, not real, and the walker types fast and never
hesitates. They find confusion, repetition, dead ends and effort well. They don't stand in for real motivation, and
the minutes below are an estimate from reading and typing speeds, not a stopwatch on a person thinking about their
year. Tim's few trusted clients are still the last check.

Screenshots: `~/Downloads/clarity-phase-6a/cycle4-shots/personas-ipp/<person>-<size>-r<run>-<screen>-before.png`
(and `-after`, `-whole` for the full column, `-99-end`, `-99-plan`, `-99-home`). Records: tests/personas/runs/ipp/.

## Coverage (exact)

- **People:** all 26 (every kind 23:58 names; UK 11, US 4 with two in Dubuque, Dubai 3, Australia 8).
- **Runs:** 75, all finished (none stuck). Run 1 (own answers, straight through) and run 2 (See an example, Need ideas?,
  Edit from the summary; the time-poor and ADHD people closed part-way and came back from Home) for every person on
  each of their devices; run 3 (skipping whatever can be skipped) for the sceptic, the time-poor and the low person.
  - 4 runs (2 at 390, 2 at 1280): p02, p04, p08, p09, p14, p16, p18, p20, p24, p26.
  - 2 runs at 390: p03, p05, p10, p21, p23, p25. 3 runs at 390: p13, p17.
  - 2 runs at 1280: p01, p06, p07, p11, p15, p19, p22. 3 runs at 1280: p12.
  - Sizes: 18 people at 390, 18 at 1280 (10 at both); 38 phone runs, 37 laptop runs.
- **Screens walked in every run:** Home before, Mission, Outcome Objectives, one Strategies screen per objective (1 to
  4), habits, working days, sprint length, start, performance standard, first step, the summary, and after Start: the
  sprint page, the plan page and Home. 1, 2, 3 and 4 objectives were each added (00:05): 1 by p18; 2 by 9 people; 3 by
  14; 4 by p02 and p19.
- **Not walked:** a converted plan with earlier versions ("Start from my last plan", Tim's own case in 00:00 item 2),
  Edit my plan after the first build, a guest's Build your plan, a coaching client's view (every person here is a
  self-signup on Pro or Executive with no coach, so "what my coach sees" couldn't be judged), dark mode, and text at
  twice the size. Build your sprint and the Daily plan were not started (see the end).

## Screens ranked by confusion

Counts are people (of 26) unless said otherwise.

| # | Screen | What it asks | Hit by | Why it ranks here |
|---|---|---|---|---|
| 1 | Strategies, once per objective ("How will you achieve “…”?") | A Strategy for each objective | 26 | No box to type in until you find the + at the far right; ideas that don't fit most people; "See an example" is a second list of ideas; the same screen repeats 1 to 4 times and the step total grows each time; the question carries the objective's full name |
| 2 | Outcome Objectives ("What 2 to 4 results would show your Mission is moving?") | Each result's name, kind, now, target and date | 26 | The longest and heaviest screen (24 taps on average, up to 57; 2.7 screen-heights, up to 3.8); every date is reached with Next month one month at a time; "e.g. Coaching clients"; "Where are you now?"; a minus sign is silently refused, so the objective is silently not saved |
| 3 | Habits ("What will you do each week to deliver “…”?") | Habits per Strategy | 26 | A dead end when there's no Strategy; the question names one Strategy and the drop-down under it chooses it again; "each week" over daily measures; "How much impact?" isn't explained |
| 4 | My Mission | One sentence | 26 | "Not sure? Answer 3 questions" makes a broken sentence; the example shows a coach's, a CEO's and a leader's Mission to everyone; coaches get a sport box example |
| 5 | Performance standard | A percentage | 26 | Explained by "the weekly Performance score", which nobody has seen yet; already answered (85%) before you touch it |
| 6 | Working days | Days | 26 (7 don't fit) | Assumes a fixed week; doesn't fit shifts, rosters, FIFO, a touring golfer or a cyclist |
| 7 | Sprint length; When does it start? | Weeks; a day | 26 | Each already answered; two more screens that ask nothing new for most people |
| 8 | First step ("What will you do first, and when?") | A to-do and a Strategy | 23 (3 never saw it) | "When" is typed, not picked; for a sprint that starts next Monday, "on Thursday" lands in next week; disappears entirely if Strategies were skipped |
| 9 | Your plan and first sprint (summary) | Check it | 26 | Mostly clear; "One objective isn't finished, so it isn't saved yet." doesn't say what's missing |
| After | Sprint page, plan page, Home | Nothing | 26 | Nothing to do until Monday for 19 people; Home asks for a monthly review on day one (all 75 runs); "7 of 4"; habits and the first step aren't on the plan page |

## Each redundant, unclear or broken part

Each with how many people hit it, their words (written by me as them, from what the screen showed), the screenshot, and
a proposed change. **Bug** marks something that loses or garbles what a person typed, or leaves them stuck.

### Outcome Objectives

1. **Bug: a starting figure below zero is refused without a word, and the objective is then quietly not saved.**
   2 people, 6 runs (p11 Rafael's "Excess return vs benchmark (bps)", now −40; p26 Theo's "Strokes gained putting",
   now −0.4). The box stays empty, no mistake line, Next works, the summary says "One objective isn't finished, so it
   isn't saved yet." without saying which or why, and Start drops it: the plan page has 2 objectives, and Rafael's
   Strategy "Write the thesis before every trade" "Serves no objective yet". Rafael: "I typed minus forty. It just
   didn't take it, and then my main objective vanished." (p11-portfolio-manager-dubai-1280-r1-02-after.png,
   p26-golfer-uk-390-r1-02-after-whole.png.) **Change:** accept a minus sign in the now and target boxes (NumberField's
   allowed pattern); and an objective that can't be saved says so under its own box at Next, naming what's missing.
2. **Dates take one tap per month.** 26 people. "By when?" opens a month grid with Next month only, so "by December
   2027" is 12 taps and then the day; across their objectives that's 12 to 32 month taps per person (p19 Bryce: 32 of
   his 57 taps). Margaret: "Twelve clicks to get to next December. I nearly gave up and put March." **Change:** a
   month-and-year picker for an objective's date (Google Calendar's month view lets you jump by month name; Todoist's
   date field offers "in 6 months", "end of year" chips). Objectives are by a month, rarely a day: "By when?" could be
   month chips (3, 6, 9, 12 months, Other).
3. **The screen is a long form per objective.** 26 people; 2.7 screen-heights on average after filling, 3.8 at most
   (4 objectives on a phone). Each objective repeats "What result will you track?", three track-it answers, two hint
   lines, "Where are you now?", "What's your target?" and "By when?". Ollie (ADHD): "By the third one I'd lost which
   box was which." Marcus (phone): "I'm scrolling a form in an Uber." **Change:** 00:05's list pattern: one row per
   objective (type, Enter, next row ready), the target and date as chips on the row, tapping the row opens it in a sheet.
4. **"e.g. Coaching clients" in the name box.** 26 people (every run). Grace: "Coaching clients? I run a ward." This
   is 23:45's rule (no sector or role words in a box). **Change:** "e.g. A result you can count, with a target and a
   date" (Tim's own words, 23:45).
5. **"Where are you now?"** The 3 people with English as a second language (p14, p15, p21) read it as a place before they read the boxes
   (Yusuf: "Where am I now? Dubai?"). **Change:** "What's the figure now?" (and "Where did you start?" stays for edits).
6. **"2 to 4 results" when one is allowed.** p18 Imogen added one (a rating) and was let through without a word, which
   was right for her, but the question told her she'd done it wrong. **Change:** "What results would show your Mission
   is moving?" with one line under the list once 4 is reached (00:05: "2 to 4 works best").
7. **"…your Mission is moving?" with no Mission.** p12 Brian skipped the Mission (run 3) and was then asked about it.
   Also "moving" is an idiom 2 of the 3 second-language speakers paused on. **Change:** when there's no Mission, "What
   results matter most to you this year?"; otherwise "…show your Mission is working?" (wording to approve).

### Strategies (one screen per objective)

8. **No box until you find the +.** 26 people. The screen opens with "STRATEGIES FOR THIS OBJECTIVE", a square + at the
   far right, and the ideas; nothing to type into. Callum: "Where do I type mine? Oh, the plus." (p05-ward-leader-390-
   r1-03-before.png.) Tim saw the same (00:00 item 5). **Change:** an empty row ready to type in, and "Add a Strategy"
   in words under the list (rule 29e), as 00:00 asks.
9. **Ideas that don't fit.** The three ideas are fixed by role: every "CEO or executive" sees "Build a leadership team
   I can trust", "Protect time for strategic work", "Keep the board close"; every head coach "Develop players through
   daily habits", "Build trust with the owner", "Make every session count"; everyone else "Protect time for deep work",
   "Grow my people", "Lead calmly through change", whatever the objective. My judgement of fit: clearly fitting at least
   one of the person's objectives for 6 of 26 (p01, p03, p04, p19, p20, p21); loosely for 9; not at all for 11 (p05,
   p07, p10, p11, p12, p16, p18, p23, p24, p25, p26). "Keep the board close" was offered to 5 people with no board to
   keep close (a law partner, an operations director, an agency founder, a mine site GM, a bakery owner); "Build trust
   with the owner" to a college coach (p03 Daniela: "We don't have an owner. We have an athletic director."). p18
   Imogen, with no clear goals and the most need of ideas, was offered "Lead calmly through change" for "Clarity on my
   next move", picked it, and her plan now has a leadership Strategy she doesn't hold. Grace: "Agency shifts a month,
   and it suggests deep work?" **Change:** behind "See an example" only (00:00 item 5's option), or ideas by the
   objective's kind; never role-fixed lists in front of everyone. For Claude: whether ideas stay at all.
10. **"See an example" repeats "Need ideas?"** All 26, who opened it in run 2. It shows "Build a leadership team I can
    trust", "Develop players through daily habits", "Protect time for deep work": a second list of the same kind on
    the same screen, one of them identical to an idea below it for the leader role. Tomasz: "Two lists of
    suggestions. Which one do I use?" **Change:** one or the other (cut the example here, or cut the ideas).
11. **The same screen once per objective, and the step total keeps growing.** 25 of 26 saw the total change (9, then
    10, 11, 12; the one who didn't had one objective). Ollie: "Step 3 of 9, now 4 of 12. It keeps getting longer." 00:00
    item 3 already says the counter goes. **Change:** the % bar only; and consider one Strategies screen listing every
    objective with its Strategies beneath (For Claude, it removes screens).
12. **The question quotes the objective in full.** 26 people; on a phone it took 2 lines for most and the name wraps
    mid-quote ("“CQC / visit passed with Good”?"). 00:00 item 4. **Change:** "How will you achieve this?" with the
    objective in the soft panel under it.
13. **"Which of your other Strategies help this too?"** 25 people with 2 or more objectives. The chips look like the
    ideas under them; nothing says a tap links that Strategy to this objective too, and nothing shows it did (the chip
    stays). Priyanka: "Does tapping it copy it, or move it?" **Change:** tick boxes ("Also helps this objective") on
    each existing Strategy, ticked state visible.

### Habits

14. **Bug: a dead end with no Strategy.** 2 of 2 who skipped Strategies (p13 Marcus and p17 Hannah, run 3): "What will
    you do each week to deliver your Strategies?" with only "Add a Strategy first. Its habits go here.", Next, Back and
    Skip this step. (p13-time-poor-vp-us-390-r3-05-before.png.) Marcus: "Then why show it to me?" 00:00 item 1. Both
    then started a sprint with no habits, no to-dos and no first step ("This sprint has no habits to log."): a sprint
    that can only score nothing. **Change:** skip the screen when there's no Strategy, and at the summary say in one
    line that a sprint needs a Strategy to have anything in it, with the way back.
15. **The Strategy is chosen twice.** 26 people. The question names one Strategy ("…to deliver “Daily safety huddle”?")
    and the drop-down under it ("Which Strategy?") chooses it again; to give a second Strategy a habit you change the
    drop-down and the question changes under you; you never see all your habits together. Grace: "I added one, changed
    the box and it vanished. Did it save?" (It did.) **Change:** list every Strategy with its habits under it on one
    screen (the list pattern, 00:05 item 3), the question "What will you do each week?"
16. **"Each week" over daily measures.** 10 people chose a daily measure ("I'll say yes or no each day", "…under a
    limit") under a question that says "each week". Leilani: "Sleep 8 hours: is that each day or each week?" The
    target then says "days a week", which settles it, but only after the choice. **Change:** "What will you keep doing?"
17. **"How much impact?"** 26 people, Low, Medium or High with no word on what it changes (it weights the habit in the
    score). Hugo: "Impact on what?" **Change:** an ⓘ ("High counts for more in your weekly Performance score."), or
    leave it out of the first build (For Claude: it's part of the scoring method).
18. **The question wraps to 3 lines on a phone** for 4 people with ordinary Strategy names (p02, p08, p13, p14; "…to deliver “Ride along with my weakest reps”?"). Same change
    as 12.

### My Mission

19. **Bug: "Not sure? Answer 3 questions" drafts a broken sentence.** p18 Imogen, 4 of 4 runs. Her three ordinary
    answers drafted "To be known for Being the person who makes complicated things clear, serving Clients in health and
    the people on my." Her third answer was cut entirely, the second cut mid-phrase ("on my."), and her capitals kept
    mid-sentence. Imogen: "That's not a sentence. And it dropped the part about where I want to be in 3 years, which was
    the point." (p18-no-clear-goals-brisbane-390-r1-01-after.png.) The cause: `draftMission` in
    src/lib/performance/builder.js joins the three answers and then cuts at the Mission's 120 characters. **Change:**
    lower-case each answer's first letter, and never cut: if the joined sentence is too long, put the three answers
    into the box as they are and ask them to shorten it (or draft from the first and third only). Also the counter
    under the box ("116 of 120") is drawn in an outlined box that looks like a button.
20. **The example shows three roles' Missions to everyone.** All 26, who opened it in run 2. A nurse, a head teacher and a golfer
    are shown "Be the coach every player wants to play for, and win the right way." and "Lead with clarity so the
    business grows…". Theo: "Only one of these is anything like me, and it isn't." **Change:** neutral examples of the
    shape (23:45's "e.g. The difference you want your work to make" in the box; the three examples written to fit any
    role), or examples chosen by sector once there's a sector.
21. **Head coaches get "e.g. Build a club that develops players and wins with integrity" in the box.** 3 people (p03,
    p04, p19). Fine for them, but 23:45's rule says no role words in a box. **Change:** 23:45's neutral box example.
22. **"Save my Mission" with "Skip this step" under it.** 26. The sceptic, Brian: "Mission? We make brackets." He
    skipped it (run 3) and was asked about his Mission on the next screen anyway (item 7). 00:00 item 3 (Next and Skip
    never together where Next can move on empty). No change to the Mission screen beyond that.

### Working days, length, start, standard: four screens that are already answered

23. **Already answered before you touch them.** 26 people. Monday to Friday, 12 weeks, next Monday and 85% are chosen
    when each screen opens; for 13 of 26 at least three of the four defaults were already their answer, and 3 of the
    4 were for most of the rest, so these screens ask nothing new for many. Kofi: "Four screens to confirm four defaults." This is the kind of
    redundant page Tim found (00:00 item 2). **Change (For Claude, it merges screens):** one screen, "Your first
    sprint", showing the four as rows with their values ("12 weeks, from Mon 14 Dec, Monday to Friday, 85% is a good
    week"), each tappable to change, and Start.
24. **Working days assumes a fixed week.** 7 people it doesn't fit: Grace (rota, nights some weeks), Siobhan (FIFO, 7
    days on), Leilani and Theo (training and travel every day), Rhiannon (Tuesday to Sunday bakery), Faisal and Yusuf
    (a Sunday to Thursday habit in Dubai; they picked their own days, but the default was the UK week). Grace: "My days
    change every week. Do I pick all of them?" **Change:** one line under it, "Pick the days you usually work. You can
    change them any week." (wording to approve); the default from the time zone's usual week.
25. **"Your performance standard is the weekly Performance score that counts as a good week."** 26 people; nobody has
    seen a Performance score yet. ESL: Yusuf read it three times. Hannah (low): "So 85% is a pass and I'll be failing
    from week one." **Change:** "A good week is one where you do about 85% of what you planned." with the % options
    after it; the term "Performance score" in an ⓘ only.
26. **"Just started a new role? Here's a first 90 days template to get you started."** on the length screen: right for
    Callum (6 weeks into his first manager's job), who didn't see it as for him because it sits under the lengths. Keep;
    make it its own answer ("I've just started a new role").

### First step

27. **"When" is typed, never picked.** 23 people who reached it (the 3 run-3 people who skipped Strategies never saw
    it, so their sprint has no first step at all: Action first rule 2). Everyone typed a day into the sentence ("on
    Thursday", "before Monday's open"). Rule 2 of 7 Dec: never type what could be picked. **Change:** the words, then a
    day picker (Today, Tomorrow, a day this week), as the Daily plan's to-dos.
28. **"Thursday" lands in next week.** 19 people started their sprint next Monday; the first step becomes a to-do in
    sprint week 1, so Grace's "Ask the bank office on Thursday" is filed for the week after this Thursday. **Change:**
    with a picked day, a first step before the sprint starts goes in this week (or the Backlog), not week 1.

### The summary, and what they land on

29. **"One objective isn't finished, so it isn't saved yet."** (item 1's people) doesn't name it or say what's missing,
    and Start goes ahead. **Change:** name it and what's missing; Edit opens it.
30. **The sprint page after Start says wait.** 19 of 26 started next Monday: the page they land on says "Your
    Performance Sprint starts on Mon 14 Dec. You can log your habits and tick off to-dos from that day." and offers only
    "Open my plan"; their first step isn't shown anywhere. (p05-ward-leader-390-r1-99-end.png.) Grace: "So... I come
    back Monday?" **Change:** show the first step on that page with its day, and their habits for Monday.
31. **Home asks for a monthly review on day one.** All 75 runs: "What needs you · 1: Your monthly review ~3 minutes",
    and for 9 runs Home's one main button was "Start my monthly review"
    minutes after building a plan. (p04-director-of-rugby-390-r1-99-home.png.) Hannah: "I've just made the plan and I'm
    already behind on a review." **Change (bug):** no monthly review until the person has a month of plan behind them.
32. **"7 of 4"** on the plan page for an objective where lower is better (p04 league position 7 to 4; 14 people had
    at least one such objective: agency shifts, rule breaks, incidents, injuries, ER wait, days in operations, churn,
    the backlog, a pursuit time, an order of merit). Ewan: "Seven of four? We're seventh, aiming for
    fourth." And the bar counts from zero, so Margaret's margin of 3.1 against 4.5 shows 69% done on day one
    (p01-ceo-logistics-1280-r1-99-plan.png). **Change:** "7th now, aiming for 4th" or "7, target 4", and progress from
    the starting figure to the target (For Claude: the progress measure is a scoring method).
33. **The plan page doesn't show habits or the first step.** 26. Tamsin: "Where did my habits go?" They're on the sprint
    page. **Change:** a line per Strategy, "2 habits this sprint", linking to the sprint.

### Across the tool (00:00 item 3; every screen)

34. "Step n of m" shown on every screen (26); Next and "Skip this step" together on every optional screen (26); Back as
    a link at the foot, not the top (26). 00:00 item 3's changes, already being made by the other helper.
35. "Everything saves as you go." tip on the objectives screen, and "Saved" beside the counter: no one was confused,
    and it reassured the time-poor people who closed part-way (they came back to the right screen).
36. **Closing part-way and coming back (p13, p16; 3 runs):** the × said "Saved. Pick up where you left off from Home.",
    but Home's main button still read "Build my plan", not "Carry on with my plan"; it did reopen at the right screen.
    Ollie: "Build my plan again? Did it lose it?" **Change:** "Carry on with my plan" while a build is part-done.

## Usefulness per person (before)

Out of 5, my judgement as each person: is the finished plan something they'd use, what they'd do next, what was missing.

| Person | Score | Would do next | Missing |
|---|---|---|---|
| p01 Margaret, CEO, Leeds | 4 | Show the FD the margin objective on Monday | Month-and-year dates; a way to see the plan as one page to print for the board |
| p02 Kofi, founder, London | 3 | Close the tab; open it again when the investor update is due | Speed: 4 objectives cost him 52 taps; he'd want Todoist-style quick add |
| p03 Daniela, head coach, Dubuque | 3 | Show her assistant the film-review habit | "Owner" ideas; sport words for college (season, athletic director); weekly practice schedule, not Mon to Fri |
| p04 Ewan, director of rugby, Bristol | 3 | Coffee with the owner | "7 of 4"; anything for match days; it took 8 minutes he didn't have |
| p05 Grace, ward manager, Manchester | 2 | Probably nothing until Monday | Rota days; ideas that fit a ward; a first step this week |
| p06 Priyanka, head teacher, Birmingham | 4 | Tell SLT reading is the priority | Term dates for the sprint (half terms are 6 to 7 weeks: she chose 6) |
| p07 Hugo, law partner, London | 3 | Delegate the disclosure | "Keep the board close"; "How much impact?"; the wording of several screens |
| p08 Tamsin, sales director, Sydney | 4 | Book the Singapore recruiter call | Habits visible on the plan |
| p09 Callum, new manager, Glasgow | 4 | Put the one-to-ones in | The 90-day template found earlier; reassurance he's doing it right |
| p10 Leilani, cyclist, Adelaide | 2 | Nothing: TrainingPeaks already holds this | Ideas for an athlete; a training week; seconds as a time (4:22), not 262 |
| p11 Rafael, portfolio manager, Dubai | 1 | Distrust it: it lost his main objective | Negative numbers |
| p12 Brian, sceptic, Sheffield | 2 | Ring the supplier, as he would have anyway | A reason to come back; less "Mission" |
| p13 Marcus, VP sales, Chicago | 2 | Forget it until reminded | A 2-minute version; the run where he skipped Strategies gave him an empty sprint |
| p14 Yusuf, head of strategy, Dubai | 3 | Send the board dates | Plainer wording ("moving", "Where are you now?", "performance standard") |
| p15 Tomasz, engineering manager, London | 4 | Agree the release train | One list of ideas, not two |
| p16 Ollie, ADHD founder, Melbourne | 2 | Chase the overdue invoices (the first step is good) | Fewer, shorter screens; a counter that doesn't grow; "Keep the board close" |
| p17 Hannah, stressed and low, Cardiff | 2 | Maybe tell the CEO about the temp | Kindness at the end: the monthly review on day one made her feel behind |
| p18 Imogen, no clear goals, Brisbane | 1 | Nothing: the Mission draft was broken and the idea wasn't hers | Help to find goals at all; the plan assumes she has them |
| p19 Bryce, head coach, Brisbane | 4 | Meet the leadership group | Shorter objectives form (57 taps) |
| p20 Carla, COO, Dubuque | 4 | Ask for the ER flow data | Month-and-year dates; her successor objective as a rating felt vague |
| p21 Faisal, group CEO, Dubai | 2 | Call the headhunter | Less typing on a phone (270 characters, ~10 minutes); voice |
| p22 LaToya, principal, Atlanta | 4 | Share the check-in list Monday | School-year sprints |
| p23 Siobhan, mine GM, Kalgoorlie | 3 | Join the pre-start | FIFO roster days; "Keep the board close" |
| p24 Adaeze, senior associate, Sydney | 3 | Ask Margot for 20 minutes | Ideas for someone building a practice |
| p25 Rhiannon, bakery founder, Hobart | 3 | Ask Jess about head baker | Less form; ideas for a small owner, not a board |
| p26 Theo, golfer, UK | 1 | Nothing: it lost his putting objective | Negative numbers; a week that isn't Mon to Fri |

Average 2.8 of 5. The three 1s are the two lost objectives and the broken Mission draft: fix those first.

## Motivation (00:08), biggest risks first

Grounded in self-determination theory (autonomy, competence, relatedness), goal-setting and implementation intentions,
the progress principle and habit formation. These are judgements by written people, not evidence about real ones.

1. **No early win, and nothing to do after the effort (competence, coming back).** 19 of 26 (everyone who started next
   Monday). After 6 to 12 estimated minutes of work the reward screen says wait until Monday, and the one concrete
   thing they committed to isn't shown. The progress principle says small visible progress matters most early on; here
   the first visible progress is a week away. Grace: "I did all that and there's nothing to tick." **Change:** items 28
   and 30: the first step shown with its day, doable this week, and a "Your plan is built" moment that names what
   they've made (3 objectives, 4 Strategies, 2 habits).
2. **Made to feel behind on day one (feeling).** 26 of 26: a monthly review in What needs you minutes after building,
   the main button for 9 runs. Hannah: "Already behind." Item 31. For a stressed, low person this is the screen most
   likely to stop them coming back.
3. **Effort spikes for little return (effort against value).** 26 of 26 on the objectives screen (24 taps on average,
   up to 57; dates a month at a time), worst for the 12 phone-only and the time-poor and ADHD people. Marcus: "That's
   the screen I'd quit on." Items 2 and 3 (00:05's list pattern).
4. **"This wasn't made for me" (autonomy, relatedness).** 26 of 26 met at least one example or idea from someone else's
   world: "Coaching clients", "Keep the board close", "Build trust with the owner", a coach's Mission, "Lead calmly
   through change" for a career question. Implementation-intention research says plans work when they're in the
   person's own words for their own situation; ideas that don't fit invite people to pick something not theirs (Imogen
   did). Items 4, 9, 10, 20, 21.
5. **Own words lost or changed (autonomy, trust).** 3 of 26 (Rafael, Theo, Imogen), with the worst usefulness scores.
   Losing an objective or rewriting a Mission into a broken sentence breaks trust in everything after. Items 1 and 19.
6. **A counter that keeps growing (competence, feeling).** 25 of 26 saw "of 9" become "of 11" or "of 12". Ollie and
   Marcus: "It keeps getting longer." Item 11.
7. **Judged by a standard they don't understand yet (feeling).** 26 of 26 meet "performance standard" defined by a
   score they haven't seen; Hannah and Yusuf read it as a pass mark. Item 25.
8. **Relatedness can't be judged here.** None of these people has a coach on the stand-in, so the eye always says "Only
   you can see this" and nothing says what a coach will see or do next. That needs the same walk as coaching clients
   (the next rotation). Not one person felt watched.
9. **What worked (keep it):** the first step question (it asks for what and when, the shape implementation-intention
   research supports, and every person who reached it could answer it concretely); "Everything saves as you go" and coming back to the right
   screen; the summary with Edit on each part; their own Mission shown at the top of every page afterwards (Daniela:
   "I like seeing it there.").

## For Claude (changes to what the tool asks or makes, or to a method)

- Merge working days, length, start and standard into one "Your first sprint" screen (item 23).
- One Strategies screen for all objectives, and one habits screen for all Strategies (items 11, 15).
- Whether Strategy ideas stay, and if so on what they're based (item 9).
- Progress on an objective measured from its starting figure, and lower-is-better objectives (item 32): a scoring
  method.
- "How much impact?" in the first build (item 17): part of the score.
- A sprint can be started with no Strategy, no habit and no to-do (item 14): allow it, or say what it means.

## Fixes that are bugs (no decision needed)

Items 1 (negative numbers; an unsaveable objective said under its box), 14 (the habits dead end), 19 (the Mission
draft), 31 (the monthly review on day one), plus 00:00's step-frame items (34) and the box examples (4, 21).

# The test people (personas)

Tim, 7 Dec 23:58 and working rule 13: every tool is walked end to end in the browser, more than once, by many kinds of
people, with their own realistic answers, on a phone (390) and a laptop (1280). These are those people. They find
confusion, redundancy, dead ends and effort that isn't worth it. **They are not real people's motivation**: Tim's few
trusted clients are still the last check.

## Who they are

`people/*.json`, one file each, 26 people. Each has: `role`, `sector`, `seniority`, `country`, `city`, `timeZone`,
`describesYou` (the portal's "Which best describes you?", which chooses its examples), `plan` (the paid level their
account is given on the stand-in), `goalsThisYear`, `howTheyTalk`, `time` (how much they have and when), `techComfort`,
`mood` (that day), `devices` (390 for a phone, 1280 for a laptop), any of the flags `sceptic`, `timePoor`, `esl`
(their first language), `adhd`, `low` and `noGoals`, and their own answers for each tool walked so far (`ipp`: Build
your plan). Every name and organisation is invented and was checked against well-known public figures from general
knowledge (no web search was used); all addresses are `persona-…@example.com`.

| Kind asked for (23:58) | Who |
|---|---|
| CEO | p01 Margaret Thornbury (Leeds, logistics), p21 Faisal Haddadin (Dubai, hospitality), p23 Siobhan Keraleigh (Kalgoorlie, mining site GM) |
| Founder | p02 Kofi Adjei-Larsen (London, fintech), p16 Ollie Brannigan (Melbourne, agency), p25 Rhiannon Talgarth (Hobart, bakeries) |
| Head coach | p03 Daniela Ruswick (Dubuque, college basketball), p19 Bryce Tannahill (Brisbane, women's football) |
| Director of rugby | p04 Ewan Calloway-Pryce (Bristol) |
| Hospital ward leader | p05 Grace Okonkwo-Hale (Manchester, NHS) |
| Head teacher | p06 Priyanka Selvadurai (Birmingham), p22 LaToya Brennerman (Atlanta, high school principal) |
| Law firm partner | p07 Hugo Ashendon (City of London), p24 Adaeze Fairholme (Sydney, senior associate going for partner) |
| Sales director | p08 Tamsin Rourke (Sydney), p13 Marcus Deverell (Chicago, VP sales) |
| New manager | p09 Callum Ferrie (Glasgow, bank operations) |
| Athlete | p10 Leilani Ostrowski (Adelaide, track cycling), p26 Theo Marchetti-Lowe (UK, touring golfer) |
| Portfolio manager | p11 Rafael Montague-Oyelaran (Dubai, DIFC) |
| Sceptical of coaching | p12 Brian Holcroft (Sheffield, operations director sent by his MD) |
| Time-poor, on a phone between meetings | p13 Marcus Deverell |
| First language isn't English | p14 Yusuf Al-Marzouqi (Dubai, Arabic), p15 Tomasz Wierzbicki (London, Polish), p21 Faisal Haddadin (Arabic) |
| ADHD | p16 Ollie Brannigan |
| Stressed and low that week | p17 Hannah Feltwell (Cardiff, charity finance) |
| No clear goals yet | p18 Imogen Starling (Brisbane, consultant) |
| Others | p20 Carla Weissmann-Diaz (Dubuque, healthcare COO) |
| UK / US (Dubuque) / Dubai / Australia | UK 11, US 4 (two in Dubuque), Dubai 3, Australia 8 |

## The coaches (cycle 6)

`coaches/*.json`, four invented coaches for the coach portal's walks: c01 Dr Rowan Ashby-Kerr (an owner like Tim, Guildford,
a practice with associates and funded clients), c02 Maribel Ocampo-Thwaite (an associate, Bristol, phone first, no money),
c03 Ellis Varley (a new coach with no clients and no authenticator yet) and c04 Joaquín Hallorann (an owner working from
Chicago for UK and US clients, in US dollars). Each names the standing stand-in account it is walked as (`standIn`), its
best tools and its jobs. `tests/performance/coach-personas.test.mjs` keeps their shape.

## How they're used

Each tool gets a walker script that drives the real screens on the **local stand-in only** (tests/scale/stack.mjs,
never a hosted database), muted, with a fresh account per run so every run starts as a new person would. The walker
records every screen (what it asks, every visible line, the boxes' examples, the buttons, taps, typing, pickers, how
far it scrolls, an estimate of the person's own time, and known trouble signs) and a screenshot of it. The reviewer
then writes, from those records and screenshots, each person's judgements in their own voice (what confused them,
what repeated, what didn't fit, where they'd give up, how useful the result is, and the motivation lens of NEXT.md
8 Dec 00:08) into `PERSONAS-<tool>.md`. The script drives; it does not judge.

```bash
# The stand-in and a local build (see tests/scale/README.md, "The browser suites' stand-in"), on your own ports:
POSTGREST_BIN=~/.clarity-bin/postgrest node tests/scale/stack.mjs --snapshot <seeded.tar> --port 54760 &
VITE_SUPABASE_URL=http://127.0.0.1:54760 VITE_SUPABASE_ANON_KEY=<ANON_KEY from tests/scale/local-keys.mjs> \
  npx vite build --outDir <scratch>/dist && node tests/phase4/serve-build.mjs <scratch>/dist 4767 &

# Build your plan, one group at a time (each command under 10 minutes):
API_URL=http://127.0.0.1:54760 APP_URL=http://127.0.0.1:4767 node --import ./tests/scores/register.mjs \
  tests/personas/walk-ipp.mjs --people p01,p02,p03,p04,p05 --runs 1,2
node --import ./tests/scores/register.mjs tests/personas/walk-ipp.mjs --people p12,p13,p17 --runs 3
node tests/personas/summarise-ipp.mjs          # the facts the report is written from
```

- Run 1: the person's straight path with their own answers.
- Run 2: how they'd behave a second time: "See an example" where offered, "Need ideas?", Edit from the summary, and for
  the time-poor and ADHD people, closing part-way and coming back from Home.
- Run 3 (the sceptic, time-poor and low people): skipping whatever can be skipped.
- `--sizes` picks 390 and/or 1280 (default: the person's own devices). Screenshots go to
  `~/Downloads/clarity-phase-6a/cycle4-shots/personas-ipp/` (`--shots` to change).

`runs/ipp/*.json` are the records of the walks the report is written from (no tokens or secrets). `reports/` keeps a
copy of each tool's report. Re-run a rotating set every cycle (23:58 item 6) so a fixed screen stays fixed: compare the
new records' flags and counts with the old ones.

## What's walked so far

- Build your plan, cycle 6 re-walk (8 Dec, h7-ipp): 12 people (p01, p02, p03, p05, p07, p09, p12, p13, p14, p16, p17, p18) at 390 and 1280, 24 runs before and 24 after the cycle-6 screens (Your first sprint on one screen, one Strategies screen, the kind and date chips with the month jump, the first step always asked), records in `runs/ipp-c6/` (`before/`, `after/`), "After cycle 6" in `reports/PERSONAS-ipp.md`.
- Build your plan, cycle 5 re-walk (8 Dec, h1-ipp): the same 26 people and 75 runs on the fixes B65 to B68, records in `runs/ipp-c5/`, "After cycle 5" in `reports/PERSONAS-ipp.md`.
- Build your plan (the Individual Performance Plan): all 26 people, 75 runs, `reports/PERSONAS-ipp.md` (8 Dec, the
  state of `next` at c7b0808c, before the cycle 4 IPP fixes).
- Build your sprint (Start a sprint): all 26 people, two runs each (a first sprint; a second sprint with "Bring across",
  or Tim's kind of converted plan for p01, p07, p11, p20 and p21; p18 with no Strategies, then no plan), 82 runs,
  `reports/PERSONAS-sprint.md` (8 Dec, cycle 5). `walk-sprint.mjs`; each person's `sprint` answers.
- The Daily plan and the Daily review, walked as one day (the plan, then the review the same day): all 26 people, two
  days each (47 with a plan and a running sprint, 5 with no plan: p18 both runs, p09, p12 and p25 in run 2), 63 runs,
  `reports/PERSONAS-daily.md` (8 Dec, cycle 5). `walk-day.mjs`; each person's `dailyPlan` and `dailyReview` answers.
- The plans these walks start from are written straight onto the stand-in from each person's Build your plan answers
  (`lib/seedPlan.mjs`: none, noStrategies, plan, after, converted, running). `summarise-days.mjs --tool sprint|day`
  prints the facts; `day-checks.mjs` is the lasting browser check from these walks (suite runner `persona-day`).
- The weekly debrief, the First check-in, the Monthly review, a coach's guest links (Get unstuck, Give difficult feedback,
  Prepare for a difficult conversation) and the outside Health Check sent by a coach (cycle 7, h9): ten people (p01, p03,
  p05, p07, p09, p12, p13, p14, p16, p17), each with Alex as their coach, run 1 on their own device and run 2 on the
  other size, 100 runs, `walk-reviews.mjs --tool debrief|checkin|monthly|guest|hc`, their answers in
  `lib/reviewAnswers.mjs`, records in `runs/reviews-c7/`, `summarise-reviews.mjs`, `reports/PERSONAS-cycle7.md`; the
  lasting check is `review-checks.mjs` (suite runner `persona-reviews`).
- Not yet: every other tool, and the coach jobs walked as the coach personas.

# Scenario testing

Working rule 11 (Tim, 7 Dec 2026): every job that's built or changed is tested against a generated scenario set kept
in the repo. A scenario **fails** if it needs a workaround (a wrong field, something true left unrecorded, a note to
remember it), if anything sent or kept is wrong for that client (an email, an invite, an invoice, a time), or if it
takes more steps than the best tool (`benchmarks.md`). Everything runs on this machine: the local stand-in
(tests/scale), a local build and the portal's own Google, Zoom and Stripe stand-ins. Nothing is sent anywhere, and
every name, address and number is invented.

## The sets

| Set (`--job`) | Full | Fast | What each scenario does |
|---|---|---|---|
| `addClient` | 1,000 client profiles | 116 | Add client, the engagement, the agreement and how it's invoiced, book, move and cancel a session, send an invoice the way they're billed, a to-do for them |
| `booking` | 240 | 35 | Book, move and cancel a session (who books, where they are, kind, length, place, notice, clashes, holidays, the clocks changing) |
| `invoicing` | 240 | 55 | Send an invoice for each billing pattern, then a part payment, refund, void or credit note, in six currencies |
| `todos` | 220 | 27 | Add a to-do (dates, times, repeats, priorities, a client or lead, overdue, from To-dos, a client's page or the calendar) |
| `timeZones` | 220 | 41 | Choose or read a zone (every place, typed as a city, region, abbreviation or zone name; the coach abroad; the client travelling; days between the clocks changing) |

The dimensions are the brief's (scenario-testing.md, sections 1 and 3), in `sets.mjs`. **Fast** is the pairwise core:
the smallest seeded selection the generator finds in which every value appears and every pair of values from two
dimensions appears together at least once. **Full** is the core plus seeded random mixes. Both are rebuilt from their
seed every time (the same rows on every machine and branch), so only `summary.json` is kept in git.
`coverage.test.mjs` proves the coverage of both, and fails if `summary.json` is out of date
(`node tests/scenarios/generate.mjs` rewrites it). A pair that can't be true (pro bono and an invoice up front) is
listed with its reason in the set's `rules`.

## When they run (Tim, 7 Dec)

- **The fast subset runs in every run that changes code, before its preview commit**: `npm run test:scenarios:fast`.
  About 7 minutes for all five sets on this Mac (274 scenarios; the full 1,920 take about an hour).
- **The full set runs at the start of each session while a branch is waiting, and always before any merge to main**:
  `npm run test:scenarios:full`, or `tests/scenarios/full.sh`, which also writes a dated results file and a one-line
  summary. Nothing is scheduled: there is no GitHub Action, no cron job and no overnight run.

Both take `--job addClient` (or `booking`, `invoicing`, `todos`, `timeZones`, or several with commas) to run one set.
Both start their own stand-ins and build, and stop them when they finish. The full run carries on where it stopped:
run the same command again with `--resume` and the results file it named.

```bash
npm run test:scenarios:fast                       # every set's fast subset
npm run test:scenarios:fast -- --job booking      # one set
npm run test:scenarios:full -- --job addClient    # the 1,000 profiles
tests/scenarios/full.sh                           # every full set, dated results in ~/Downloads/clarity-phase-6a/scenario-runs/
node tests/scenarios/report.mjs <results.jsonl> --md <report.md>   # pass rates and failure groups by cause
node tests/scenarios/show.mjs <results.jsonl> addClient-0001        # one scenario, step by step
```

`stand-in.mjs` (what the npm scripts call) needs the stand-in's snapshot and PostgREST: give `SCEN_POSTGREST_BIN`
(tests/scale/README.md, "The browser suites' stand-in"). It makes the snapshot once per day (`tests/scale/db.mjs
--base`, then `seed.mjs --only 5,6`, then `seed-scenarios.sql` for today's reference rates), builds the app once
against the first stand-in (a local build, never the live one, so the portal's Google and Zoom stand-ins can be
switched on), serves it on 5040, starts `--stand-ins` stand-ins (three by default, on 55040, 55043 and 55046: each
takes three ports) and runs `run.mjs` with three browser workers per stand-in. `run.mjs` alone takes `--app`, `--api` (one or more stand-ins),
`--workers`, `--set fast|full`, `--only <ids>`, `--limit <n>`, `--shard i/n`, `--resume`, `--drivers <folder>` and
`--shots <dir>`. Results are one JSON line per scenario; every browser is muted and refuses anything that isn't
localhost.

## The screen drivers, and changing one

Each part of a job is driven through the real screens by one module in `drivers/<folder>/`: `add.mjs` (Add client),
`setup.mjs` (the engagement panel, New agreement's questions, signing and sending), `booking.mjs` (book, move,
cancel), `invoice.mjs` (New invoice, and putting an invoice right), `todo.mjs`, `zone.mjs`, and `client.mjs` (which
puts the client in through the stand-in's REST for the sets that aren't about adding one). `drivers/main/` drives main
as it was on 7 Dec 2026 (a0456ef4).

When a branch changes a screen (follow-ups 16, 17 and 18 change Add client, the engagement form, booking, invoicing and
to-dos):

1. Copy `drivers/main/` to `drivers/<branch>/` and change only the modules whose screens changed. Keep each driver's
   checks (what it reads back from the stand-in, what it expects sent) and its step counting (`rec.step` for every
   click, box or Enter); change how it reaches the screen.
2. Where the new screen can now say something true that main couldn't, delete the `rec.workaround(...)` that recorded
   it, so a scenario that still needs it shows up as failing.
3. Run the fast subset with `--drivers <branch>`, then the full set, and give the pass rate before (main's drivers on
   main) and after (the branch's drivers on the branch) in the follow-up's report.

### What main's drivers don't drive yet (7 Dec)

Each of these values is in the sets and counted in the coverage, but the drivers don't yet act on it, so no failure
can come from it (say so in any report until it's driven):

- Add client's **organisation shape** (one client, 2 to 5, a whole team, several coaches, an agreement covering clients
  added later) and most of the **life cycle** (paused, extended, ending early, changing kind, returning, moved to
  another coach). Starting mid-month (the 15th) and renewed (the agreement's "What happens after") are driven.
- Add client's **dates across the clocks changing**: the session is the first suggested time. The booking and time
  zone sets drive the clock-change days.
- Booking's **who books**: every booking is the coach's own Book a call; the client's or an assistant's booking link
  isn't driven.
- To-dos **added from the calendar**: recorded as unverified.
- Invoices an agreement makes when the client signs (the server, on the live site only): the invoice part uses New
  invoice. Corrections check that the invoice offers a refund, void or credit note; they don't make one.

Every scenario shares the stand-in's one coach, Alex Morgan, so a suggested time another worker has just taken, or a
time another scenario booked, is retried at the next suggestion or hour and noted, never counted as a finding.

A driver records with `rec.workaround(cause, detail)`, `rec.wrong(cause, detail)` and `rec.blocked(cause, detail)`
(couldn't be driven here: never a pass, reported as unverified). Causes are short fixed keys, so `report.mjs` groups
a thousand failures into a few lines; it also names the follow-up meant to fix each cause (`FIX`), so add a line there
when a new cause appears.

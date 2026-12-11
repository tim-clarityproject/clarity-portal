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
| `booking` | 240 | 40 | Book, move and cancel a session (who books, where they are, kind, length, place, notice, clashes, holidays, the clocks changing), the cancel told or not, then Undo or not |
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
  About 7 minutes for all five sets on this Mac (280 scenarios; the full 1,920 take about an hour).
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
(tests/scale/README.md, "The browser suites' stand-in"). **Since cycle 35 (B483; NEXT.md 10 Dec 12:22 points p and t)
every run is in the coach suites' set week** (C33-SEED, `tests/clock-shift.mjs`): the snapshot is seeded, and every
stand-in, `run.mjs`, its drivers and every page start, at Wednesday 9 Dec 2026, 09:30 London and run on from there, so
"under 24 hours", "next week" and "next month" fall on the same days whatever day the set runs, and the snapshot is
made once (`scen-set-2026-12-09-0930-<key>.tar`), not once a day. `--real-date` runs on the real date as before. The
pass rates broke once, in cycle 35's full run, the fresh baseline for both this and the booking set's new dimension. It
makes the snapshot once (per set moment, or per day with `--real-date`) (`tests/scale/db.mjs
--base`, then `seed.mjs --only 5,6`, then `seed-scenarios.sql` for today's reference rates), builds the app once
against the first stand-in (a local build, never the live one, so the portal's Google and Zoom stand-ins can be
switched on), serves it on 5040, starts `--stand-ins` stand-ins (three by default, on 55040, 55043 and 55046: each
takes three ports) and runs `run.mjs` with three browser workers per stand-in. A helper running beside the lead passes its own ports: `--api-port <first stand-in's port>` and `--app-port <port>` (and its own `SCEN_DIR`). `run.mjs` alone takes `--app`, `--api` (one or more stand-ins),
`--workers`, `--set fast|full`, `--only <ids>`, `--limit <n>`, `--shard i/n`, `--resume`, `--drivers <folder>` and
`--shots <dir>`. Results are one JSON line per scenario; every browser is muted and refuses anything that isn't
localhost.

The snapshot (and the base it's made from) is named by the repo's migrations, 024 onwards in number order, and the seed
files (`base-<key>.tar`, `scen-<day>-<key>.tar`), so a branch with more migrations (next's 094 to 102) builds its own
and never reuses another branch's. Each stand-in also gets its own file of what the server's own code would email
(`sent-<port>.json`, the stand-in's `STANDIN_SENT`), which the drivers read through `SCEN_SENT_DIR`.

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

### `drivers/next/` (8b38a746: main with follow-ups 14 to 18)

`npm run test:scenarios:fast -- --drivers next`, `tests/scenarios/full.sh --drivers next`. What changed from main's:

- **Add client** (`add.mjs`) is follow-up 17's guided set-up: name, email and mobile, Add client; the time zone search
  (follow-up 16) by the client's own place, picked as a person reading the list would; Frequent traveller; who pays (an
  organisation picked or made in place, with its billing email). Steps 4 and 5 (the kind and its own fields, how
  they're invoiced, the price of a session and its currency) are `setup.mjs`'s, then New agreement as on main, its place
  question now the same search. A mobile is no longer a workaround; the second email, a split, a sponsor who isn't the
  employer, a retainer, hours credit, a package plus extras, instalments, monthly in advance and a deposit then the rest
  still are (the form has no way to say them).
- **What the client is told** (`notices.mjs`): follow-up 15 moved the Google invite, the Zoom meeting and the email to
  the server, so the device's Google stand-in is off for these drivers (`standIns` in `index.mjs`, read by run.mjs).
  After each book, move and cancel the driver runs the server's own `api/_sessionNotices.js` against the stand-in with
  Google, Zoom and the email stood in (as tests/coach/session-notices-e2e.mjs does), the Undo's 15 seconds passed by
  making that call's notices due now, and checks one email reached the client with the time in their zone, and a
  Google event with them as a guest at the session's time with the join link (cancelled: the cancellation email).
- **Cancelling** is follow-up 15's "Cancel the session" in the session panel, with "Tell [client]" ticked: 3 steps.
- **A Google busy time** in the coach's way is now set up and stays: with the device's Google stand-in off, nothing
  wipes the busy time the scenario writes as the server's sync would (on main the device's own sync removed it, which
  is what left 70 bookings unverified and let 3 go through "over" a busy time already gone).
- **Invoices** (`invoice.mjs`): a way the engagement can say is drafted from it (follow-up 17) and reviewed on the
  client page, then sent through the server's own code on the stand-in (stack.mjs's `/standin/v1/billing`): the
  invoice row and the email it would send are read back. Monthly, per session and the organisation's monthly invoice
  bill a session held, so the scene holds one (two for "several lines"). The invoicing set's `client.mjs` keeps the
  engagement as Add client's set-up would. The other ways are New invoice by hand, now with several lines.
- **Putting an invoice right** (`invoice.mjs`, cycle 3, B22): Refund (all of it; part of it, half), Void and a credit note
  (a part refund with its reason picked) are made on the invoice's own page, opened from the client's Money card or the
  organisation's Invoices card, with "Email … the credit note" and "Tell … they don't need to settle this" left ticked.
  The server's own code makes each on the stand-in; the credit note, the invoice's status and the email (to whoever the
  invoice went to, the credit note's PDF attached) are read back. A refund picks no reason, as Stripe's refund counts
  none. Since cycle 4 the amount is one box filled with all that
  can go back (a part refund types half), and the email is found by the invoice's number in its subject, so another
  worker's refund on the same stand-in is never taken for it. What Finances › Invoices' own panel offers is noted (`invoicesListOffers`), not counted.
- **To-dos** (`todo.mjs`): follow-up 18's words, `p1` to `p4` and `#a lead` included; each row is read back by
  `data-todo-row`, `data-overdue` and `data-fact`.
- **Time zones** (`zone.mjs`): the client's Time zone is the one search on the client page (the same box as Add
  client's step 2), with the client starting with none; the agreement's place is the same search.

Still not driven on next: those listed for main above (organisation shape, the life cycle beyond mid-month and renewed,
who books, to-dos from the calendar, an agreement's own invoices).

- **Cycle 32 (NEXT.md 10 Dec 02:22 and 01:22):** each invoicing scenario has an organisation and a sponsor of its own,
  named with its number ("Quillon Analytics (s5)", `sets.mjs`), with a billing email of its own, so no scenario sees
  another's billing profile or currency (B396); an invoicing client lives where their currency is (a client paying in
  euros in Lyon), so New invoice can open in it from their place; New invoice's currency is one line, "Currency: CAD ·
  Edit", Edit opening the list; the driver picks the client or organisation itself, never "Add “…” as a new
  organisation" (B402), and reads a drafted invoice again until it has left draft and its email has gone (B403). Booking
  moves past a day the shared coach has already filled (its 5 calls, invoicing's held sessions included), noted as
  `dayFull`, never a finding; a drag first scrolls the grid so the session and where it goes are both in the window, and
  the move's question is noted (`moveQuestion`; B404).

- **Cycle 33 (NEXT.md 10 Dec 07:22 and 09:22):** a workshop can be invoiced in instalments (B438), so Add client's
  workshops in instalments pick "A package in instalments" and 3, and review the first instalment drafted from the
  engagement. Each Add client scenario has an organisation and a sponsor of its own too, named with its number (B433):
  shared by name, whether one was already made by another scenario on the same stand-in (its billing email, its currency)
  moved a scenario's setup by a step or two between runs of the same code. Sign and send waits up to 25 seconds for Sent
  under load, never pressing it twice. The time zone set's days across the clocks changing are held to Google Calendar's
  own count, 5 and its month presses (B439, benchmarks.md), and a day the shared coach has already filled is passed for
  the next open one in the same gap, noted as `dayFull` (B440); the session panel's planted session is taken away again.

- **Cycle 35 (B483; NEXT.md 10 Dec 12:22 points p and t; B443):** the booking set has two more dimensions, `tell`
  (told or not told: "Tell [client]" left ticked, or unticked before Cancel the session) and `undo` (none, or Undo in
  the toast straight after the cancel). Not told: nothing reaches the client. Undo: the session and its call are back at
  their time, nothing waits to be told (194), nobody is emailed and the client's invitation is still there. Google
  Calendar's count is 3 either way (its Send and Don't send are two buttons) and 4 with its Undo (benchmarks.md).

**Each worker has a coach of its own (B530, cycle 39; NEXT.md 11 Dec 01:22 and 03:22 answer 8).** Until cycle 39 every
worker signed in as the stand-in's one coach, Alex Morgan, so workers raced: a 120-minute "next day" booking found Thu
10 Dec filled by other workers' sessions (booking-0163, 0171 and 0184 unverified in cycle 38's full set, each passing
alone), and a drag or a credit note's email could meet another worker's (addClient-0069, invoicing-0025). Now run.mjs
makes worker w's room on its stand-in before it starts (`lib/coach-rooms.mjs`: `scen-coach-<w+1>@example.com`, an owner
coach named Alex Morgan with a copy of his set-up, his settings, call types, time away, adopted signature, finance
settings, lead stages, to-do lists and open leads, and none of his practice; safe to make twice) and signs in as it, so
no two workers share a calendar, a day's call limit, Needs you or leads. What a driver keeps once per stand-in (the
Family calendar, the notices' set-up, the to-do set's lead) is kept per stand-in and coach. `--one-coach` (run.mjs and
stand-in.mjs) signs every worker in as Alex again, to replay a run from before. A suggested time still taken between
the panel opening and Book is retried at the next suggestion or hour and noted, never counted as a finding.

A driver records with `rec.workaround(cause, detail)`, `rec.wrong(cause, detail)` and `rec.blocked(cause, detail)`
(couldn't be driven here: never a pass, reported as unverified). Causes are short fixed keys, so `report.mjs` groups
a thousand failures into a few lines; it also names the follow-up meant to fix each cause (`FIX`), so add a line there
when a new cause appears.

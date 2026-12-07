# Build list (the single source of what to build; Tim's yes, 7 Dec, 15:18)

Every run takes the next items from here and updates their status. Follow-up files after 18 stop: new work arrives as items here. Working rules (CLAUDE.md, top) apply to every item: an item is **passed** only when its pass test (a lasting browser test in the repo) and its scenario set pass in full, or Tim has said yes to each exception; **merged** only once it's on `main`.

**Statuses:** to do · building · built (code and its tests in; scenario set not yet run in full) · passed · merged · waiting for Tim (not started until a NEXT.md entry says he has marked it).
**Lanes:** Lane 1 builds the items below in order (follow-ups 17 and 18 first). Lane 2 tests: the scenario baseline, the full sweep, and each built item against its pass test and scenario set. Both merge daily into `next` (from `main`); the full scenario set runs on `next` before Tim is asked to merge it.
**Scenario sets** (`tests/scenarios/`, being built): AC = Add client (1,000 profiles), BK = booking (200+), IN = invoicing (200+), TD = to-dos (200+), TZ = time zones (200+). A fast subset runs in every code-changing run before its preview commit; the full set at the start of each session while a branch waits, and before any merge to main.

## Built, on branches (to merge via `next`)

| Id | What | Best tool | Pass test | Scenario set | Status |
|---|---|---|---|---|---|
| F14.1 | Pro to Executive: Switch to Executive, Stripe's update confirmation | Stripe customer portal | `tests/plans/plan-offer.mjs` part 10; `tests/performance/plans.test.mjs` | — | built (branch follow-up-14) |
| F14.2 | One-off invoices: lines, one due date everywhere, what it's for, full name, no empty bank line | Stripe Invoicing | `tests/performance/invoice-lines-due.test.mjs`; coach UI tester fin-invoice | IN | built |
| F14.3 | Switching sides: My own portal / Coach portal, no new code | Google account switcher | `tests/signin/coach-auth-flows.mjs` PARTS=switch | — | built |
| F14.4 | Converted plans: Start from my last plan, Mission kept, versions by date | — | `tests/performance/earlier-plan.test.mjs` | — | built |
| F14.5 | Health Check from Guests for the owner and coaches (094) | — | `tests/coach/guest-links.mjs` | — | built |
| F14.6 | Small: focus ring, one Sign out, version dates, "Dr" (all four templates, then everywhere: Claude's call), Email clients see (094) | Apple and Google settings | design check `one-sign-out`; `tests/performance/switch-sides.test.mjs` | — | built |
| F15.1–6 | A session tells the client by itself, from the server: one Google invite, one email, every path (095) | Google Calendar, Calendly | `tests/coach/session-notices-e2e.mjs` parts 1–3 | BK | built (branch follow-up-15) |
| F15.7 | Cancel the session: one step, Tell ticked | Google Calendar | `session-notices-e2e.mjs` part 4; cal-flows | BK | built |
| F15.8 | Panel titles: the kind as label, the person's name as title | — | `tests/performance/panel-names.test.mjs` | — | built |
| F15.9 | Working hours picked, split days (096) | Google Calendar working hours | `tests/performance/week-hours.test.mjs`; book-flows | BK | built |
| F15.c1 | With Google sending the invite, no Add to calendar links (Claude's call) | Google Calendar | `session-notices.test.mjs` | BK | built |
| F15.c2 | An agreement cancelled with sessions to come: one email listing them all (Claude's call) | Google Calendar | `session-notices-e2e.mjs` part 3b | BK | built |
| F16.1 | Time zone search, any place (098) | Google Calendar time zone picker | `tests/coach/fu16.mjs`; `place-search.test.mjs` | TZ | built (branch follow-up-16) |
| F16.2 | Engagement form: only the kind's fields, all picked | HubSpot deal form | `fu16.mjs`; `engagement-form.test.mjs` | AC | built |
| F16.3 | Organisations that fund clients: record, page, Funded by pick, billing contact | HubSpot or Pipedrive | `fu16.mjs`; `org-account.test.mjs` | AC, IN | built |
| SH | Stripe history import (097), read only, dry run first | — | `tests/performance/stripe-history.test.mjs`; `tests/stripe-history/run-standin.mjs` | — | built (branch stripe-history-import) |
| AE | Errors recorded for the owner (100), Needs you row | — | `tests/app-errors/browser.mjs`; `app-errors.test.mjs` | — | built (branch app-errors) |
| LC | Link live's existing clients to the owner (SQL Tim runs) | — | `supabase/manual/link_existing_clients_test.sql` | — | built (branch link-existing-clients) |

## Lane 1: building now, in order

| Id | What | Best tool | Pass test | Scenario set | Status |
|---|---|---|---|---|---|
| F17.1 | Booking both ways from hours and free time (weekly Open for calls); Google invite and email every time; no pre-session reminder emails; client move/cancel up to a cut-off Tim sets (default 24 hours) | Calendly, Google Calendar | lasting browser test of each (follow-up 17) | BK, TZ | built (on `next`; its browser test passes there) |
| F17.2 | Add a client: a short guided set-up (name and email, time zone, who pays, engagement, invoicing, Done), steps after the first skippable, nothing sent | Stripe and HubSpot new customer | lasting browser test | AC | built (on `next`; its browser test passes there) |
| F17.3 | Invoicing from the engagement: up front, monthly, per session (a draft line after each held session), organisation-billed | Stripe Invoicing | lasting browser test | IN | built (on `next`; its browser test passes there) |
| F17.4 | Today: today's sessions first (Join on Zoom), then Needs you, then To-dos | Sunsama | lasting browser test | — | built (on `next`; its browser test passes there) |
| F17.5 | The coach side on a phone: bottom bar, big taps, sheets, no sideways scroll | Google Calendar and Todoist apps | lasting browser test at 390 | all | built (on `next`; its browser test passes there) |
| F17.6 | Alerts in the portal only: no event emails to Tim; events in Needs you or Today | Gmail and Todoist notifications | lasting browser test | — | built (on `next`; its browser test passes there) |
| F18.1 | To-do row: tick box centred on the first line, no stray circle, no false links (coach and client); lasting alignment check | Todoist | design check (box within 1px of the first line) | TD | built (follow-up 18 branch; passes: design check `tick-line` (tests/design/design-rules.mjs, 3 fixtures) and tests/coach/fu18-todos.mjs) |
| F18.2 | Quick add from what exists: date, priority (four flags), list, client, reminder chips; plain words fill them; rows show date, flag, client; Overdue in words; Today sorts by priority then time | Todoist | lasting browser test | TD | built (follow-up 18 branch; passes: tests/coach/fu18-todos.mjs; tests/performance/fu18-todos.test.mjs) |
| F18.3 | Put it in my schedule: a to-do with a time on the Calendar, linked both ways, busy if Tim chooses (much exists: verify, then fill gaps) | Todoist with Google Calendar | lasting browser test | TD | built (follow-up 18 branch; passes: tests/coach/fu18-todos.mjs; supabase/102_coach_todos_todoist_test.sql) |
| F18.4 | Repeating to-dos (exist: bring into quick add and the row) | Todoist | lasting browser test | TD | built (follow-up 18 branch; passes: tests/coach/fu18-todos.mjs) |
| F18.5 | A to-do with no estimate counts as 15 minutes | Sunsama | unit test | TD | built (follow-up 18 branch; passes: tests/performance/fu18-todos.test.mjs (and the 15-minute block in tests/coach/fu18-todos.mjs)) |
| F18.6 | A visible "New list" button | Todoist | lasting browser test | TD | built (follow-up 18 branch; passes: tests/coach/fu18-todos.mjs) |
| F18.7 | Setting a list's client | Todoist | lasting browser test | TD | built (follow-up 18 branch; passes: tests/coach/fu18-todos.mjs) |

## Lane 2: testing now

| Id | What | Status |
|---|---|---|
| ST | Scenario generator, runner and the baseline on main (SCENARIOS-baseline.md) | building |
| SW | The full sweep: 156 jobs scored (AUDIT-full-sweep.md) | done; its findings are S1 to S18 below |

## Waiting for Tim (not started until NEXT.md says he has marked them)

| Id | What | Best tool |
|---|---|---|
| K1 | The keyboard keys: C, E, D, L, X, J, Cmd+K showing each key, ?, Cmd+Z (not meant to be dropped; on Tim's triage list) | Todoist, Linear |
| W1 | One time picker everywhere | Google Calendar |
| W2 | Discovery bookings go into "Call booked" | Pipedrive |
| W3 | The booking confirmation said once | Calendly |
| W4 | The client's own time zone and email choices | Google account settings |
| W5 | The agreement builder starts from a package | DocuSign templates |
| W6 | Reusing the coach's signature | DocuSign |
| W7 | Signing reminders that send themselves | DocuSign |
| W8 | Mark as paid and Void on an invoice | Stripe Invoicing |
| W9 | Due "On a date" | Stripe Invoicing |
| W10 | Settings grouped, with search | Apple and Google settings |
| W11 | Quiet hours with pickers | Apple Focus |
| W12 | Neutral examples in Business settings (not Tim's real company number and website) | Stripe settings |
| W13 | The First check-in split (27 steps, "~6 minutes") | Headspace onboarding |
| W14 | Download my data offered before Delete my account | Google Takeout |
| W15 | The plan tag's inset | — |
| W16 | The service worker's cache bumped each release | — |

## From the full sweep (AUDIT-full-sweep.md), waiting for Tim

Claude Code checked FM9 in the code (rule 9): `settledInvoices` in `src/lib/agreements/duringAgreement.js` takes only invoices with the portal's own `number`, and every invoice since migration 074 (1 Dec) has Stripe's number instead, so none can be refunded or credited in the portal (Stripe's dashboard still can). **Recommended first: FM9, FM11, FM10 and FM1 (they stop jobs on live).**

| Id | What (finding) | Severity | Best tool |
|---|---|---|---|
| S1 | FM9: invoices numbered by Stripe (all since 1 Dec) can't be refunded or credited | stops the job (live) | Stripe Invoicing |
| S2 | FM11: an overdue Stripe-numbered invoice never reaches Who needs attention or Needs you, and its page doesn't say overdue | stops the job (live) | Stripe Invoicing |
| S3 | FM10: a one-off invoice can't be refunded or voided | stops the job | Stripe Invoicing |
| S4 | FM1: a per-session client is refused ("all booked or used"): 051 counts sessions for per-session engagements (FU16 removes only the pre-filled 1) | stops the job | Calendly |
| S5 | FK1: a client's to-do can't hold a date or a time, only a week | slows it | Todoist |
| S6 | FK2: six client tools drop the date picked for a next step and file the to-do in the wrong week | stops the job | Todoist |
| S7 | FM17, FK6: booking pages and single-use links run dry silently (no warning, no times) | stops the job | Calendly |
| S8 | FC10, FK4: a workshop's time shows with no zone and is stored on London time | stops the job | Luma |
| S9 | FC16: Settings, Email offers Gmail logging, copy-in and forward-to-to-do, none of which works on live | slows it | Gmail |
| S10 | FC15: recovery codes remade silently in each new browser until confirmed, so copied codes stop working | stops the job | Google account security |
| S11 | FK7, FK8: browser Back leaves a guided tool; a reopened tool starts at Step 1 despite "Pick up where you left off" | slows it | Headspace |
| S12 | FM14, FC11: polls email nobody and confirming sends no invite; workshop registration sends no confirmation or invite | stops the job | Doodle, Luma |
| S13 | FC12, FC13: Add a lead is name only, and winning a lead drops its organisation, value and zone | slows it | Pipedrive |
| S14 | FP1, FP2: a Health Check partner can't resend, remind, copy again, end a link or recover the code, and gets no PDF or name | slows it | Typeform, DocuSign |
| S15 | FM2: only 30, 60 or 90 minutes can be booked | slows it | Calendly |
| S16 | FK3: a double click on Add to-do saves it twice | polish | Todoist |
| S17 | FC1: clients can't be filtered by custom fields or tags (the 50-answer check had marked it built) | slows it | HubSpot |
| S18 | FP3, FK18: false errors for the errors log (every partner page's 403; Download my data's six failed requests) | polish | — |

The rest of the sweep's findings (156 jobs scored: 83 Right, 58 Clunky, 15 Broken) are in AUDIT-full-sweep.md with their follow-up coverage table.

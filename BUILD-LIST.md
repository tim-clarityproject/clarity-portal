# Build list (the single source of what to build; Tim's yes, 7 Dec, 15:18)

Every run takes the next items from here and updates their status. Follow-up files after 18 stop: new work arrives as items here. Working rules (CLAUDE.md, top) apply to every item: an item is **passed** only when its pass test (a lasting browser test in the repo) and its scenario set pass in full, or Tim has said yes to each exception; **merged** only once it's on `main`.

**Statuses:** to do · building · built (code and its tests in; scenario set not yet run in full) · passed · merged · waiting for Tim (not started until a NEXT.md entry says he has marked it).
**Lanes:** Lane 1 builds the items below in order (follow-ups 17 and 18 first). Lane 2 tests: the scenario baseline, the full sweep, and each built item against its pass test and scenario set. Both merge daily into `next` (from `main`); the full scenario set runs on `next` before Tim is asked to merge it.
**Scenario sets** (`tests/scenarios/`, being built): AC = Add client (1,000 profiles), BK = booking (200+), IN = invoicing (200+), TD = to-dos (200+), TZ = time zones (200+). A fast subset runs in every code-changing run before its preview commit; the full set at the start of each session while a branch waits, and before any merge to main.

## Tim's 10 main jobs (his own test before release; NEXT.md 8 Dec 10:20 item 4, confirmed 11:25)

Tim walks these himself before anything is released to clients (working rule 10). Each must feel as good as the tool he'd otherwise use.

| Job | What Tim does | Best tool | Where it stands (cycle 7) |
|---|---|---|---|
| J1 | Book, move and cancel a session | Google Calendar, Calendly | booking fast 32 of 35 (cycle 22); Sydney's own-zone times, Other times, arrow keys built |
| J2 | Add a client, including one an organisation funds, and one under an organisation's existing contract (11:25) | HubSpot, Stripe new customer | Add client fast 28 of 116 (cycle 23; 18 in cycle 22); the waiting agreement, Ongoing and the organisation pick built; cycle 23: retainer, block of hours, pro bono as who pays, package plus extras (set sessions), workshop (152); organisation season contracts (C7-1125) to do |
| J3 | Send and chase an invoice | Stripe Invoicing | invoicing fast 50 of 55 (cycle 22); Send a reminder (B144) and SP-17 built; SP-20, SP-21, SP-14 to do |
| J4 | Record an outgoing | Float | built in cycle 7 (h7: one-off panel, Business or Me); a quick + on Today to do |
| J5 | See what came in and went out this month | Float, Stripe | built in cycle 7 (h7: money in and refunds apart, B126) |
| J6 | Add and tick to-dos with dates | Todoist | to-dos fast 27 of 27 |
| J7 | Check Today | Sunsama | F17.4 built |
| J8 | Send a tool | — | built; Send a tool from Leads after the first (B170) to do |
| J9 | Write up a session | Fathom | built (080); cycle 22: hotfix 3, Fathom summaries matched or chosen (147), and B150's Write it up; cycle 23: "Matched to Dan by you" with Undo and Change |
| J10 | Set his hours | Google Calendar working hours | F15.9 built; B110, B111 built in cycle 7 |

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
| F17.2 | Add a client: a short guided set-up (name and email, time zone, who pays, engagement, invoicing, Done), steps after the first skippable, nothing sent | Stripe and HubSpot new customer | lasting browser test | AC | built (cycle 5, r1: two-step set-up, add steps over the best tool 116 → 0, set-up 93 → 69; `r1-add-client` 27/27). Cycle 6 (h1): the see-through sessions list fixed (picker lists never fade), Skip for now gone (Done and Make their agreement on every path), answer boxes never cut their words, both coaches re-walked (Alex and Maya: abroad, club, per session, pro bono, 1280 and 390, twice each, no STOPPED walk; `c6-addclient` 117+117+15+13). Add client fast set still 0 of 116: every one on `move:more-steps-than-best-tool` (Lane 1, 08:35 answer 3), then set-up steps 65 and the engagement kinds |
| F17.3 | Invoicing from the engagement: up front, monthly, per session (a draft line after each held session), organisation-billed | Stripe Invoicing | lasting browser test | IN | built (cycle 5, h7, migration 114: also instalments, monthly in advance, deposit then the rest, split invoices; `f173-invoicing-ways` 33/33; invoicing fast 24 → 50 of 55) |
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

## Lane 1: next after the bugs (NEXT.md, 17:50)

| Id | What | Best tool | Pass test | Scenario set | Status |
|---|---|---|---|---|---|
| APP2 | Two home screen apps, one sign-in: "The Clarity Portal" (start and scope /welcome) and "Clarity Coach" (/coach), each its own manifest, name, icon (the coach's with a small mark) and Apple title; sign-in lands by the app it started in (Google's redirect too), never by role; the client app never asks for the authenticator code; My own portal and Coach portal open the other app's address | Google's and Apple's separate apps on one account | a coach-and-client account signs in from each app's start page (password and Google, on the stand-in) and lands right; the manifests and scopes checked; iOS Safari and Android Chrome behaviour reported | — | built (cycle 1: `tests/signin/coach-auth-flows.mjs` PARTS=apps 69 of 69 with switch and client; `tests/performance/two-apps.test.mjs` 7 of 7; iOS and Android on a real phone not checked: Tim's walk) |
| SC1 | New invoice offers all 15 currencies and opens in the payer's own (engagement, agreement, funding organisation's billing profile, else pounds) | Stripe Invoicing | `tests/performance/invoice-currency.test.mjs` 9 of 9; `tests/coach/fu17-setup-invoicing.mjs` part G | IN | built (cycle 1; fast set: currency causes 15 → 0) |
| SC3 | A moved call keeps its length: Ends follows Starts in Edit the call | Google Calendar | `tests/performance/end-follows-start.test.mjs` 3 of 3; booking scenarios' move part | BK | built (cycle 1; fast set: end-time cause 15 → 0, and the "moved back on the calendar" race 7 → 0, to confirm in the full set) |
| TW | Today's This week: "Coaching hours booked this week" and "Calls booked this week", "1.5 held, 3.5 to come", tapping lists the sessions (NEXT.md 18:25) | Sunsama | `tests/performance/this-week-booked.test.mjs` 7 of 7; `tests/coach/fu17-today-phone.mjs` 59 of 59 | — | built (cycle 1) |

## Lane 2: testing now

| Id | What | Status |
|---|---|---|
| ST | Scenario generator, runner and the baseline on main (SCENARIOS-baseline.md); drivers for `next` merged (7 Dec evening) | the full set ran on `next` at the start of cycle 5 (c3f2824c: 331 of 1,920; `scenario-runs/full-2026-12-08-0411-next-c3f2824c.md`); fast subset after cycle 5: 87 of 274; the full set again before any merge to main |
| SR | One runner for the browser suites, each on a fresh stand-in with the seed it needs: in cycle 1 four suites failed on the shared snapshot for want of their own data (bugs7dec/lane1's Samir, plan-offer's accounts, session-notices-e2e, and fu17-setup-invoicing's emails D and E, which pass on the helper's own stand-in). Built: `npm run test:suites` (tests/suites/run-suites.mjs; the stand-in's `/__sql` and `/__exec`, which those suites ask for and stack.mjs never served); pass test `tests/performance/suite-runner.test.mjs`; on next (59e5eb76) all 12 suites, 20 runs, 1,029 checks pass; with cycle 2's three browser tests added, on next after cycle 2's merges: 24 runs, 1,151 checks pass | built (cycle 2) |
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
| S12 | FM14, FC11: polls email nobody and confirming sends no invite; workshop registration sends no confirmation or invite | stops the job; **built in cycle 4** (migration 106; `workshop-invites.mjs` 41 + 40, `invite-notices.test.mjs` 14/14; see R4 below) | Doodle, Luma |
| S13 | FC12, FC13: Add a lead is name only, and winning a lead drops its organisation, value and zone | slows it | Pipedrive |
| S14 | FP1, FP2: a Health Check partner can't resend, remind, copy again, end a link or recover the code, and gets no PDF or name | slows it | Typeform, DocuSign |
| S15 | FM2: only 30, 60 or 90 minutes can be booked | slows it; **built in cycle 5** with item 61 (15 minutes to 4 hours, migration 118) | Calendly |
| S16 | FK3: a double click on Add to-do saves it twice | polish | Todoist |
| S17 | FC1: clients can't be filtered by custom fields or tags (the 50-answer check had marked it built) | slows it | HubSpot |
| S18 | FP3, FK18: false errors for the errors log (every partner page's 403; Download my data's six failed requests) | polish | — |

The rest of the sweep's findings (156 jobs scored: 83 Right, 58 Clunky, 15 Broken) are in AUDIT-full-sweep.md with their follow-up coverage table.

## Claude's marks (the Build list doc, items 1 to 74; approved to build by NEXT.md, 7 Dec 16:40)

Tim handed today's decisions to Claude (16:26). Every **Need** item below is approved; **Later** and **Skip** aren't started. Order: follow-up 18 (built), then the bugs 54 to 60, then the other Need items, those that stop a job first. Each ships with a lasting browser test and passes on `next` before it's called built.

| Doc # | Claude's mark | Status in the doc | Item |
|---|---|---|---|
| 1 | Need | Built (FU15) | Every booking path sends the Google invite with the Zoom link, plus the portal's email, made by the server, not your open tab |
| 2 | Need | Built (FU15) | Cancel the session from its panel, with "Tell [client]" ticked |
| 3 | Need | Built (FU15) | Working hours picked, not typed |
| 4 | Need | To build | One time picker everywhere a time is chosen (Edit the call, own time in Book a call, Add open time), with the end following the start |
| 5 | Need | Building (FU17) | Open for calls set once as a weekly pattern, with one-off changes |
| 6 | Need | Building (FU17) | Clients move or cancel up to a cut-off you set (24 hours unless changed) |
| 7 | Need | Building (FU17) | No reminder emails before sessions |
| 8 | Need | To build | A booked Discovery call puts the lead in "Call booked", with the call as its next step |
| 9 | Need | To build | The public booking confirmation says it once, with no "Bookmark this page" |
| 10 | Later | To build | Copied free times carry a link to book each one |
| 11 | Later | Off on live | "Show my calendar" for visitors on booking pages (needs Google's approval first) |
| 12 | Need | Built (FU16) | Time zone search for any place (Dubuque finds Central Time) |
| 13 | Need | Built (FU16) | The engagement form shows only each kind's fields, all picked |
| 14 | Need | Built (FU16) | Organisations that fund clients, with their agreement, and invoices to their billing contact |
| 15 | Need | Building (FU17) | A guided Add client: name and email, time zone, who pays, engagement, invoicing |
| 16 | Need | To build | Clients set their own time zone and email choices in My Account |
| 17 | Need | To build | The agreement builder opens straight on its review when made from a package, with currency picked and the place taken from the client's details |
| 18 | Need | To build | Your signature kept and reused when signing agreements |
| 19 | Need | To build | Signing reminders send by themselves (as DocuSign does), not wait as drafts |
| 20 | Later | To build | Add a lead asks for value, stage and expected close, as Pipedrive does |
| 21 | Need | Built (FU14) | One-off invoices with several lines, and due dates that agree everywhere |
| 22 | Need | To build | Mark as paid (paid outside Stripe) and Void, with Undo |
| 23 | Need | To build | A due date "On a date", picked from a calendar |
| 24 | Need | Building (FU17) | Invoices made from the engagement for a package, monthly, per session, or billed to the organisation |
| 25 | Need | Built (branch) | Import your past Stripe invoices and payments, run once your clients are in |
| 26 | Need | Next (FU18) | Quick add with date, priority, list and client chips; "3pm" understood; the tick box in line |
| 27 | Need | Next (FU18) | A visible "New list" button, and setting a list's client |
| 28 | Need | To build | A to-do with no estimate counts as 15 minutes, not 0 |
| 29 | Need | Next (FU18) | Reminders inside the portal, never by email |
| 30 | Later | To build | Files attached to a to-do |
| 31 | Need | Building (FU17) | Today shows today's sessions first |
| 32 | Need | Building (FU17) | The coach side made for your phone first, with a bottom bar |
| 33 | Need | Building (FU17) | Alerts in the portal only, with no emails to you |
| 34 | Need | Built (FU14) | "My own portal" and "Coach portal" links between your two sides |
| 35 | Need | To build | Settings grouped (You, Your diary, Client work, Your business) with a search box |
| 36 | Need | To build | Quiet hours picked, not typed |
| 37 | Need | To build | Every coach sees neutral example text in Business settings, not your company number and website |
| 38 | Later | Not built | Keyboard keys (C, E, D, L, X, J, Cmd+K, ?) and Cmd+Z everywhere. Claude's view: you'll mostly use your phone, where keys do nothing, so these can wait |
| 39 | Need | To build | The First check-in: 27 steps labelled "~6 minutes". Claude's call: the goals first, then the Hardware and Software review as its own next step, each with its real time |
| 40 | Need | To build | Delete my account offers "Download my data first" |
| 41 | Need | To draft | "How the system fits together" made far simpler. Claude drafts it for you to see first |
| 42 | Need | To build | Plan tags lined up with the tile's padding |
| 43 | Later | Waiting on you | The plan pop-up refined (you said after go-live; tell Claude what to change) |
| 44 | Need | Building (sweep) | Errors on live recorded and shown in your Needs you |
| 45 | Need | To build | Each release clears old saved files on phones that installed the portal |
| 46 | Need | Built (FU14) | Owner can send a Health Check from Send a tool |
| 48 | Later | Not built | Leading Ideas, the newsletter |
| 49 | Later | Not built | The Library: share resources, see when they're opened, drag in files |
| 50 | Later | Part built | Gmail emails logged on timelines, and forwarding an email to make a to-do (needs Google's review and an email service) |
| 51 | Later | Built, off | Your own boards (switched off by your call, 27 Nov) |
| 52 | Skip | Stored, unused | The four note layouts after a call. Claude's view: Fathom's summaries do this job now |
| 53 | Later | Not built | Your own plan on your coach side, for you only |
| 54 | Need | built (lane 1) | A per-session client (like Eddy) is refused when he books his second session |
| 55 | Need | built (lane 1) | Invoices made since 1 Dec can't be refunded, and an overdue one never reaches Today or Needs you (an old numbering check). Must be fixed before the Stripe import |
| 56 | Need | built (lane 1) | Refund (full or part) and Void a one-off invoice. "Mark as settled" already exists, so row 22 is really this |
| 57 | Need | built (lane 1) | A date picked in six client tools (Emotional wash, Pre-mortem and others) is dropped, and the to-do lands in the wrong week |
| 58 | Need | built (lane 1) | A double click on a client's Add to-do saves it twice |
| 59 | Need | built (lane 1) | Settings › Email offers Gmail logging and forwarding that can't work on live: hide it until it's built |
| 60 | Need | built (lane 1) | Partner pages log a false error on every visit, which would fill the new error log |
| 61 | Need | Built (cycle 5, h10: migration 118; `item61-booking` 34/34; booking length/phone/group/discovery causes 0) | Clients book the length and place of their own engagement (45, 60, 90 or 120 minutes, Zoom, phone or in person), not only 30, 60 or 90 on Zoom |
| 62 | Need | To build | Past the cut-off, My coaching shows "Email Tim" (your "Email clients see" address), plus WhatsApp or iMessage if you've set them |
| 63 | Need | To build | Engagements cover every way you sell: split between client and organisation, instalments, a deposit then the rest, a retainer, pause, extend and renew, and an assistant copied on emails |
| 64 | Need | To build | A client's own to-do takes a day and a time, shown on Home and in the Daily plan |
| 65 | Need | To build | Browser Back steps back inside a guided tool, and a reopened tool returns to where they left off |
| 66 | Need | To build | Workshops show the time in the place's own time zone, and registering sends a confirmation with a calendar invite and a cancel link |
| 67 | Need | To build | Winning a lead keeps its organisation, value and time zone on the new client |
| 68 | Need | To build | Partners can copy the link again, resend, remind and end a link, see who each Health Check went to, and download the PDF |
| 69 | Need | To build | New recovery codes don't silently stop the old ones working until you confirm |
| 70 | Need | To build | Coach search lists each session once, with what kind of thing each row is |
| 71 | Later | To build | Polls email the voters, and confirming a time sends the invite in each person's own time zone |
| 72 | Later | To build | Filter Clients by tags and your own fields, and bulk actions (tag, assign coach, export, archive) |
| 73 | Later | To build | A group's members added from a search, several at once |
| 74 | Need | To build | A batch of small fixes found by the sweep: wording, the "0 calls held" mismatch, a sent invoice's PDF that won't open, Back in New invoice, "Add a bank payment" tied to its invoice, and similar |

## From the scenario baseline on main (to confirm on `next` by lane 2, then marked)

| Id | Finding (baseline on main) | Already on | Kind |
|---|---|---|---|
| SC1 | New invoice offers only GBP, USD and EUR, so CAD, AUD and AED clients are invoiced in pounds (578 scenarios) | was still true on `next` | bug: built (cycle 1) |
| SC2 | Sessions of 45 or 120 minutes, and phone sessions, can't be booked (335 / 305) | doc item 61 | Need |
| SC3 | When a session is moved, its end time doesn't move with it (79) | — | bug: built (cycle 1) |
| SC4 | An invoice can't be refunded, voided or credited (176) | doc items 55 and 56 (lane 1, building) | bug |
| SC5 | A travelling client can't be given their other zone (113) | — | to mark |
| SC6 | Discovery and group sessions can't be booked from Book a call | — | built (cycle 5, h10: Discovery call and Group session in Book a call) |
| SC7 | A public holiday where the client lives isn't mentioned when booking on it | — | to mark |
| SC8 | 3 bookings went through over a Google busy time; 1 cancel left the session booked | — | cycle 2: the moved-session part (B8) was the shared stand-in's leftovers; the busy-time part still to confirm in the full set (cycle 5) |

## Handover, 7 Dec evening (the interactive session closed; the loop takes over)

- **Lane 1's last batch was stopped before it changed any file, so all four are still to do, in order:** APP2 (two home screen apps), SC1 and SC3 (bugs), and Today's "This week" (NEXT.md 18:25).
- **Lane 2:** the scenario drivers for `next` are merged. The fast subset and the full set on `next` haven't run yet, so the first cycle runs them and reports pass rates main → next per job. A driver edit was in progress and isn't saved: redo it if a driver fails.
- **Also on the list:** SC5 and SC6 (Need), SC8 (a bug if lane 2 confirms it), and the doc's Need items still to build (4, 8, 9, 16–19, 23, 35–37, 39–42, 45, 61–70, 74).

## Bugs found in cycle 1 (sweep slice 1 and lane 2), to fix first in cycle 2

| Id | Bug | Where | Status |
|---|---|---|---|
| B1 | A part-refunded agreement invoice says "Refunded in full" (shown whenever any credit note exists) | `src/pages/coach/orgBilling/InvoiceSent.jsx` ~162 | built (cycle 2: `invoiceTitle`, `refundState`; refund-void-tell 11 + 28 of 28) |
| B2 | A due date next year loses its year in Finances ("Due Wed 6 Jan"; the invoice page says 2027) | Finances list and panel | built (cycle 2: `dayWordsFrom`; cycle2-bugs 11 + 23 of 23) |
| B3 | The Close page shows the stored engagement name "Pay as you go", not "Per session" (`shownEngagementName`) | `/coach/clients/<id>/close` | built (cycle 2) |
| B4 | Two possessive forms in one flow: "Open Ellis’ page" and "Ellis’s time" (one helper, `possessive.js`) | session panel, Edit the call | built (cycle 2: 37 hand-made possessives in the coach portal moved to `possessive()`) |
| B5 | A draft invoice's own page says "Invoice sent" and offers Send it again and Mark as settled | `/coach/invoices/<id>` for a draft | built (cycle 2: `InvoicePage.jsx`, Draft invoice with Send, Edit, Delete draft) |
| B6 | Small: time audit summary "0h/week" (a bare zero and a unit letter); journal toast "It is in My reviews too." (contraction); Join on Zoom still at the top of a session page after the session | client tools, coach session page | built (cycle 2) |
| B7 | coach-auth-breakit: "Back online on a codes page opened offline" stops at "/" with 0 codes (tests/signin/aal2.mjs:126); check whether APP2 or older. Not APP2 and not the portal: the INFO line's "/" is the browser's own offline page (the app never loaded, which the check allows), and the stop was the test's route handler rethrowing `route.fetch`'s ECONNREFUSED when the shared stand-in didn't answer; it now fails that request in the page instead (aal2.mjs). All 210 checks pass on a fresh stand-in | sign-in | fixed (test) |
| B8 | fu17-booking part 5 on a fresh shared-snapshot stand-in: a moved session made a second Google event and Zoom meeting (POST, not a change); check under SR's own seed before calling it a bug. Not a bug: on a fresh stand-in (SR) and on a first run on cycle 1's scenario snapshot part 5 passes (the same event and meeting are PATCHed, one moved email); it was the shared stand-in's leftovers | session notices | closed (not a bug) |
| B9 | M45: two tabs moving the same session, the second silently wins (the client gets one email); no item covers it | calendar | for Claude |


## Built in cycle 2 (NEXT.md 19:25, 18:50, 18:55)

| Id | What | Best tool | Pass test | Scenario set | Status |
|---|---|---|---|---|---|
| RV | Refund and Void tell the client: "Email [client] the credit note" ticked (the credit note PDF attached, to the billing contact when an organisation funds), "Tell [client] they don't need to settle this" ticked, the reason picked (Session not held, Duplicate, Requested by the client, Other) and kept on the credit note and Stripe's reason; the invoice page's "Refunded £150, Mon 7 Dec" row with its credit note and Download, titled part refunded or refunded; My Account › Invoices shows each credit note under its invoice. Also: a refund "from the bank" is out of band, never a balance kept for the client as well (one-offs and Cancel within 14 days) | Stripe Invoicing | `tests/performance/refund-void-tell.test.mjs` 12 of 12; `tests/coach/refund-void-tell.mjs` 28 of 28 | IN | built (cycle 2; real Stripe and real email not observed: NEXT.md 19:05) |
| TT | The Meeting planner, Pre-mortem and Pressure plan make a to-do from their last step ("Add to my to-dos", ticked when a day is picked), filed in that day's sprint week, linked, made once; a new day moves the same to-do (the person's own move wins); deleting the plan asks "Keep the to-do it made?" | Todoist | `tests/performance/draft6-commit-todo.test.mjs` 8; item 57's test for all six tools; `tests/bugs7dec/lane1.mjs` 57–59 30 of 30 | TD | built (cycle 2) |
| AP | Airports in the one place search (FK13, NEXT.md 18:50 and 18:58): 4,591 airports by IATA, ICAO, name and city in any case, accents ignored, other names (Bombay, NYC), a typo fallback, nearest airports with distances, at most 8 rows; the travel plan's From and To and a peak moment's Where use it | Google Flights' airport box | `tests/performance/place-airports.test.mjs` 200 of 200; `tests/travel/place-picker.mjs` 24 of 24; fu16 34 of 34 | TZ | built (cycle 2; browse by country and recent places still to do: AP2) |
| CT | Every category and tag list can be added to and edited (NEXT.md 19:22): "Add 'Coaching books'" in each picker; Rename, Colour, Hide from each row; Settings › "Categories and tags" with reorder, Rename, Merge, Hide; renames everywhere, hidden kept on past items, a delete in use asks where to move; defaults stay, each coach's lists their own. The 34 fixed lists are in FIELDS.md (only 5 can be added to today) | Notion select, Todoist labels | to write: add, rename, merge, hide and delete with items attached, at 390 and 1280, plus scenarios | — | Later (pause, 9 Dec) (to do) |
| AP2 | The place picker with nothing typed offers recent and saved places and Browse by country; sound-alike matches; busiest airports first (NEXT.md 18:58) | Google Flights | to write | TZ | Later (pause, 9 Dec) (to do) |
| FL | FIELDS.md: 961 fields read from the code, the fixed lists, and `scripts/check-fields.mjs` in the build (no new raw date or time box, or typed place, zone, currency or person) | — | `tests/performance/fields-guard.test.mjs` | — | built (cycle 2); its 31 bugs are F1–F31 below |
| RT | The 19:25 rules: coach to-dos' grey "Overdue since …" and four grey and black flags are confirmed (coach-portal.md rules 16 and 60, CLAUDE.md); the calendar tile's coral mark for a timed p1 to-do is gone | Todoist | `tests/design/coach-todo-flags.test.mjs` | — | built (cycle 2) |

## From FIELDS.md (cycle 2) (severity: 1 stops a job, 15 slow it, 15 polish)

Statuses given in cycle 32 (NEXT.md 10 Dec 02:22 answer 13): a field on the 10 jobs' screens is "to do" unless the code already has the fix; the rest are Later (pause, 9 Dec), listed in LATER-LIST-cycle31.md's cycle 32 addendum for Tim.

| Id | Field | Page | Rule broken | Fix | Severity | Status |
|---|---|---|---|---|---|---|
| F1 | Starts, Ends | Coach calendar event panel (calendarPanels.jsx) | time typed | TimePick (doc item 4) | slows it | built (TimePick in calendarPanels.jsx; seen cycle 32) |
| F2 | The new time; What time? | Coach session Move (SessionPage.jsx, sessionParts.jsx) | time typed | TimePick, the client's zone beside it | slows it | built (TimePick in SessionPage/sessionParts; seen cycle 32) |
| F3 | Starts (another time) | Coach Book a call (BookCall.jsx) | time typed | TimePick | slows it | built (TimePick in BookCall.jsx; seen cycle 32) |
| F4 | Day, Starts, Ends | Coach Add workshop (ClientPanels.jsx) | date and times typed | DatePicker and TimePick | slows it | Later (pause, 9 Dec) |
| F5 | Time, if it has one | Coach to-do panel (todoParts.jsx) | time typed | TimePick | slows it | built (TimePick in todoParts.jsx; seen cycle 32) |
| F6 | Commit time | Client Draft 6 tools (Draft6Parts.jsx) | time typed | TimePick | slows it | built for the After-action review (B395, cycle 32); the rest Later (pause, 9 Dec) |
| F7 | Workshop date | Coach workshop page (WorkshopPage.jsx) | date typed | CalendarPopover | slows it | Later (pause, 9 Dec) |
| F8 | First day, Last day | Coach Settings › Away and Add cover | dates typed | DatePicker range | slows it | to do (J10; check first) |
| F9 | Renews on; Expires | Coach organisation page | dates typed | DatePicker | polish | Later (pause, 9 Dec) |
| F10 | Its day; The day | Coach Leads next step / to-do (LeadPanels.jsx) | dates typed | DatePicker or day chips | slows it | Later (pause, 9 Dec) |
| F11 | Leaves, Lands | Client travel plan (TravelPlan.jsx) | date and time typed together, in the device's zone | DatePicker and TimePick in the airport's zone | slows it | Later (pause, 9 Dec) |
| F12 | Date in a table cell; board card date | Coach Clients, Leads, Network tables; Boards | date typed | CalendarPopover | polish | Later (pause, 9 Dec) |
| F13 | Where is it?; Location; Place | Coach Book a call, calendar event, workshop | venue typed with nothing to pick | Recent places, the client's city, the office, then free text | polish | built (one Where? box, B381, cycle 31) |
| F14 | Who is it for? | Coach single-use link (BookCall.jsx) | person typed | Search and pick from clients and leads, plus "Someone new" | slows it | to do (J1; check first) |
| F15 | Which organisation? | Coach Add lead / Edit details | organisation typed | OrganisationPick | slows it | Later (pause, 9 Dec) |
| F16 | Who referred them? | Coach Leads | referrer typed, matched by exact name | Search and pick from the Network and clients | slows it | Later (pause, 9 Dec) |
| F17 | Which organisation? | Coach Send a tool › Health Check | organisation typed | OrganisationPick | polish | to do (J8; check first) |
| F18 | Invited | Coach Book a call, calendar event | guests pasted as text | Google-style Add guests | slows it | to do (J1; check first) |
| F19 | Birthday, day | Coach client page | day typed beside a month list | one day-and-month pick | polish | Later (pause, 9 Dec) |
| F20 | Amounts and rates (10 fields) | Coach Finances, invoices, org billing, engagements | money typed in 5 different components, some with no currency | one money field with its currency | slows it | to do (J3, J4; check first) |
| F21 | One-line TextField with a limit | all sides | cuts typing silently | the same count as TextBox | polish | Later (pause, 9 Dec) |
| F22 | 74 boxes with no length limit | all sides | a general error past the database's limit | limits said | polish | Later (pause, 9 Dec) |
| F23 | City or airport | Client travel plan and Peak moments | its own short list | the one place picker | — | built (cycle 2, AP) |
| F24 | When and where | Give difficult feedback's commit step (client and guest) | "when" typed in a sentence | DatePicker and TimePick | slows it | Later (pause, 9 Dec) |
| F25 | Engagement kind labels | Coach client page, organisation page, admin client | two label lists disagree | one label list | polish | Later (pause, 9 Dec) |
| F26 | Choices, one on each line | Coach Settings › Tags and fields | options typed in a textarea | rows with add, rename, remove (NEXT.md 19:22) | polish | Later (pause, 9 Dec) |
| F27 | Unit | PersonalOperatingPlanEdit/Review.jsx (not routed) | dead pages | delete both files | polish | Later (pause, 9 Dec) |
| F28 | Organisations tab | Coach Clients › Organisations | no search or paging | sort, search, Show more | polish | Later (pause, 9 Dec) |
| F29 | Past clients | Coach Clients › Past | no search or paging | sort, search, Show more | polish | Later (pause, 9 Dec) |
| F30 | Guests | Coach Guests | no search or paging | search, Show more | polish | Later (pause, 9 Dec) |
| F31 | Billing address | Coach org billing and record | one box, country not picked | Stripe's address shape | polish | Later (pause, 9 Dec) |

## Bugs found in cycle 2 (sweep slice 2 and lane 2), to fix first in cycle 3

| Id | Bug | Where | Status |
|---|---|---|---|
| B10 | Today's "View the invoice" opens the client's history search for "invoice", not the overdue invoice | `overdueRows`, `src/lib/coach/agreements.js` | built (cycle 3: opens `/coach/invoices/<id>`; `cycle3-bugs.test.mjs`, `tests/cycle3-bugs/screens.mjs` 53 of 53) |
| B11 | The overdue line shows any currency but US dollars as pounds (CA$1,200 read "£1,200") | `agreements.js` | built (cycle 2: `invoiceCurrency`; `cycle2-sweep-bugs.test.mjs`) |
| B12 | Switching on per-session or organisation invoicing drafts every held session since the engagement began; invoices with no session link (all Stripe-imported ones) never count as billed. Samir got 9 drafts back to February; Harbour Rowing 3 months though it paid £9,000. Must be settled before the Stripe import runs on live | `sessionsToBill`, `src/lib/coach/engagementInvoice.js` | built (cycle 4, migration 105: Invoiced from, the one-time offer none ticked, Stripe imports count to their period; `b12-invoiced-from` 7/7 unit, 32/32 browser; wording "has paid" to confirm) |
| B13 | An invoice billed to an organisation is drafted under the client's name ("Invoice ready for Elena Vasquez", to Harbour Rowing Ltd) | engagement invoicing, Needs you | built (cycle 3: `draftPayerName`, "Invoice ready for Harbour Rowing", lines "Elena Vasquez: Coaching session, …"; cycle3-bugs) |
| B14 | After a £200 part refund a reload of the one-off invoice showed no refund; the step said "returns it to their card" for a bank-transfer invoice; a voided invoice still says its bank transfer is matched (walked before RV merged: recheck) | `InvoiceSent.jsx` | built (cycle 3: the reload shows "Refunded £200" and its credit note (seen); `refundRouteWords` never says card; `sentInvoiceNote` only while sent; cycle3-bugs) |
| B15 | Finances › Money › By client labels a refund with the client's newest paid invoice | `forWhat`, `Finances.jsx` | built (cycle 3: `clientRowFacts`, "Refund · <its invoice>"; unit test) |
| B16 | The coach's client history search didn't ignore accents ("siobhan" found nothing) | `fold`, `clientSearch.js` | built (cycle 2; `cycle2-sweep-bugs.test.mjs`) |
| B17 | Book a call ignores the day it was opened from (from Fri 25 Dec it suggests 8 Dec) | `BookCall.jsx` | built (cycle 3: `bookFromDay`; cycle3-bugs) |
| B18 | The life balance review's step total jumps ("Step 12 of 14" to "Step 13 of 16") | life balance review | built (cycle 3: `lifeBalanceStep`, one total; a step that doesn't apply is skipped in the numbering; cycle3-bugs) |
| B19 | Recovery said "coaching session reminders carry on" (there are none) | `Recovery.jsx` | built (cycle 2) |
| B20 | Polish: the bell shows the coach's own Mark as settled as the client settling; the refund amount box has no label; the Mission panel's "Save" (should be "Save my Mission"); Finances' "1 invoice is waiting to send" while Needs you lists 14; the workshop's public page shows times with no zone | several | built (cycle 3: the bell says "You marked invoice X as settled" (server side; older notes keep their words), the refund amount's question shown, "Save my Mission", Overview's waiting count adds Needs you's drafted invoices, the workshop page's times carry their zone; unit tests) |
| B21 | The fast set's "moved back on the calendar" with the client not told came back in 4 scenarios (booking-0005 and others; SC3's race, 0 in cycle 1's after-run) | move, session notices | built (cycle 3: a tab's stale Google and Zoom round wrote an older copy of the call back over the move; `saveRowsBased` in store.js, used by calSync.jsx; `tests/coach/stale-round.mjs` 9 of 9, 3 of 9 before the fix) |
| B22 | The scenario drivers for `next` still drive invoice corrections as before refunds existed ("the invoice offers Copy link, Open Stripe's page"), so 45 invoicing failures don't see Refund and Void: update `drivers/next/invoice.mjs` | tests/scenarios/drivers/next | done (cycle 3: Refund, part refund, Void and the credit note driven on the invoice's own page, told, read back; invoicing fast 4 → 12 of 55 on the driver alone) |

- **Cycle 1 (7 Dec evening):** APP2, SC1, SC3 and This week built; fast set run before and after; report in ~/Downloads/clarity-phase-6a/REPORT-cycle-1.md.
## Found or carried in cycle 3 (NEXT.md 20:35, 20:30, 20:18; sweep slice 3; the helpers' reports)

| Id | What | Best tool | Pass test | Scenario set | Status |
|---|---|---|---|---|---|
| SU | The set-up carries (NEXT.md 20:35's rule 9 catch): the client's zone, currency and payer carry into the engagement, the agreement and the first invoice; New agreement made from the engagement and linked to it (104: `agreements.engagement_id`, `client_profiles.cc_email`); "Works at" apart from "Funded by"; "Copy emails to" for an assistant. Owns F16.3's and F17.2's causes `setup:zone-typed-again`, `setup:price-set-in-pounds-first`, `setup:agreement-not-linked-to-the-engagement`, `add:`/`setup:sponsor-is-not-the-employer`, `add:no-second-email` | Stripe and HubSpot new customer | `tests/performance/setup-carry.test.mjs` 8 of 8; browser test `tests/coach/setup-carry.mjs` to write | AC | built (cycle 4, on `next`: cause was 061's check refusing an AED/AUD draft made before the rates loaded, `draftMoney`; then 00:35 answer 1: "Make their agreement" beside Done, opens at the check, price carried in its own unit, the record row with Edit (a sheet), agreements.md rule 39; B29, B30, B31; `setup-carry.mjs` 60/60 with and without rates, `setup-carry.test.mjs` 19/19; run-through 3 coaches × 3 runs at 390 and 1280; Add client fast set still 0 of 116: add steps (F17.2) and move steps (for Tim) remain, set-up steps over 106 → 72) |
| B23 | Finances › Invoices' panel offers only Copy link and Open Stripe's page, never Refund or Void | `FinancesMore.jsx`, `financeParts.jsx` | built (cycle 4: one shared `useMoneyBack` flow on the invoice page and Finances' panels; `cycle4-refunds` 34 + 33 of 33) |
| B24 | A part-settled invoice can't be refunded (only fully paid), though Void says "refund that part instead" | `oneOffActions`, `refundOrCredit` | built (cycle 4: refund up to `paid_minor` on a part-settled invoice; `cycle4-refunds`) |
| B25 | No credit note for an invoice not yet settled (Stripe's credit note lowers what's owed) | refund and credit | built (cycle 4, migration 111: "Lower what's owed", a Stripe credit note on an open invoice, `lowered_minor`, one `owedMinor` everywhere; `b25-lower-owed` 13/13, `cycle4-refunds` 67/67; run-through 3 coaches; wording to approve) |
| B25a | A part refund takes 5 steps where Stripe takes 4 ("Part of it" picked before the amount) | refund step | built (cycle 4: one amount box prefilled; part refund 4 steps, as Stripe) |
| B26 | Harbour Rowing's page says "No engagement names Harbour Rowing as its funder yet" though its agreement funds three clients; the agreement and "Invoices go to" are each listed twice | `OrganisationPage.jsx` | built (cycle 4: the agreement's people and the older "Funded by" words count; listed once; `b26-org-page` 3/3 and part H of b12) |
| B27 | `api/_sessionNotices.js` ignores the error of its last `coach_cal_items` write (Google event, Zoom link, when told): a refused write still marks the notice done, and a later move can make a second Google event | session notices | built (cycle 4: the last write's error checked, recorded in app_errors, the notice retried with the event it made; `session-notices-b27` 4/4; session-notices-e2e 14/14, stale-round 9/9) |
| B28 | On the stand-in the device's Zoom stand-in still makes its own meeting for calls the server owns (`owns` is only kept for a real connection), unlike live | calSync, stand-ins | built (cycle 5, h6: the device stand-ins leave server-told calls alone; stale-round 9/9) |
| CW | One Copy that copies everything (NEXT.md 20:18): guests' "Copy link and code" with the tool and coach named, "Email it to [name]" (a mailto for now), partner links and single-use booking links the same; invoice links, recovery codes and agreement links were already one Copy | Calendly, DocuSign | `tests/performance/copy-whole.test.mjs`; browser test `tests/coach/copy-whole.mjs` (clipboard, 390 and 1280) still to write; `tests/coach/guest-links.mjs` updated but not in the suite runner and not run | — | built (cycle 5, h8-cm: "Email it to [name]" is a real server send through the one template; the stand-in writes it to STANDIN_SENT; `cm-send-tool` 34+34) |
| TW2 | "Calls with leads this week" (20:35 item 5): Discovery and Connection calls, held or to come, tap to list, each opening the lead; "None booked" | Sunsama | `this-week-booked.test.mjs` 9 of 9; `fu17-today-phone.mjs` 55 of 55 | — | built (cycle 3) |
| OH | Open for calls shows the weekly hours ("Mon to Thu, 09:00 to 17:00, UK time") with Change opening WeekHours in a panel (20:35 item 7) | Calendly | `open-for-calls-week.test.mjs` 5 of 5; browser test to write | BK | built (cycle 4: `open-for-calls-week.mjs` 14+14, Friday on → the public page offers Friday; the link now reads Edit) |
| NL | Note layouts gone from Settings and its search, the stored data kept (20:35 item 8); Settings has no groups yet, so the Client work regrouping waits for item 35 | — | `note-layouts-gone.test.mjs` 3 of 3 | — | built (cycle 3) |
| IC | The coach icon: the white crosshair on black, no word, the same crosshair box as the client's (20:35 item 3) | — | `tests/design/icons.test.mjs` | — | built (cycle 3; shots `cycle3-shots/D-small/icons-client-and-coach-60.png`, `-180.png`) |
| APP2t | APP2's lasting tests extended (20:35 items 1 and 2): the client app never lands on /coach; at aal1 a coach reads only their own coaches row (054) and Coach portal asks for the code first | — | `two-apps.test.mjs` 8 of 8; coach-auth-flows switch+apps 67 of 67 | — | passed (cycle 3) |
| CM | The coach menu by who people are (NEXT.md 20:30): Today, Calendar, To-dos, Needs you / Clients, Leads, Contacts / Finances; Guests goes (redirect to Leads "Sent a tool"); Send a tool an action on every person and in search and quick add; a new person sent a tool becomes a lead (a migration moves existing guests); "Tools sent" on each person's page; Network becomes Contacts; no "guest" in the coach's words | HubSpot, Pipedrive | `tests/performance/cm-send-tool.test.mjs`; `supabase/116_send_a_tool_to_people_test.sql`; browser `tests/coach/cm-send-tool.mjs` (runner, 1280 and 390, the email read from STANDIN_SENT); `guest-links`, `copy-whole`, `flows` updated | 116 | built (cycle 5, h8-cm, migration 116: menu by who people are, Guests → Leads "Sent a tool", Network → Contacts, Send a tool from every person, search and quick add, Tools sent, the real Email it, old guests moved to leads; `cm-send-tool` 34+34. cycle 6, h6: Contacts as one list, organisations as rows with the Kind filter Everyone, People, Organisations; `h6-todos-contacts` 25+25, `h6-contacts.test` 10/10) |
| T4 | Doc item 4, the one time picker (F1 to F5), with drag to move on the Calendar (20:35 item 4) | Google Calendar | `tests/coach/time-pick.mjs`; `tests/coach/t4-calendar.mjs` (drag+phone, pickers); `tests/performance/t4-m41.test.mjs`, `fields-guard.test.mjs` | BK, TD | built (cycle 5, r4-t4-m41: F1 Edit the call's Starts and Ends, F2 a session's new time and Add session's What time? with the client's own clock beside it, F3 Book a call's own time, Add open time (the end following the start), the weekly hours and the workshop's times all `TimePick`, no time box left (check-fields' time allowlist empty); drag to move a told call asks "Move … with Sam to …?" with Tell ticked (unticked: 095 moves Google and Zoom quietly, no email) and goes through moveEntry as Edit the call does; a resize asks too; press and hold then drag on a phone; older checks rewritten to drive TimePick; `t4-calendar.mjs` 51/51 in the runner (drag+phone 19, pickers 17, zone+holiday 15), `time-pick.mjs` 47/47, `t4-m41.test.mjs` 11/11) |

- **Cycle 2 (7 Dec evening):** B1 to B8, RV, TT, AP, FL, RT, SR built or closed; B11, B16, B19 fixed; sweep slice 2; report in ~/Downloads/clarity-phase-6a/REPORT-cycle-2.md.
- **Cycle 3 (7 Dec, late evening):** B10, B13 to B15, B17, B18, B20, B21, B22, CW, TW2, OH, NL, IC, APP2t built; SU built on its branch but not merged (New agreement stops for organisation-funded clients); sweep slice 3 4 of 28 walked; report in ~/Downloads/clarity-phase-6a/REPORT-cycle-3.md.

## Cycle 4 (8 Dec): NEXT.md 21:25 (restored), 23:45, 00:00, 00:05, 00:07 and 00:35, and what the cycle found

Every decision in those entries is an item here (rule 3). "built" now also needs a recorded run-through (rule 13, 00:02); where a helper's run-through was scripted rather than walked as test people, the row says so.

| Id | What | Best tool | Pass test | Scenario set | Status |
|---|---|---|---|---|---|
| R1 | The refund line follows how it was paid ("Stripe sends it back the way it was paid", "to their bank" for a bank transfer) | Stripe Invoicing | `cycle4-refunds.test.mjs` 13/13; `cycle4-refunds.mjs` | IN | built (cycle 4) |
| R2 | The client's Invoices row after a part refund: "AED 900, settled Mon 7 Dec · AED 150 refunded", the credit note under it | Stripe Invoicing | `cycle4-refunds.mjs` | IN | built (cycle 4) |
| R3 | The planners' last step: the one date picker and `TimePick`, time optional; the to-do keeps its day and time (migration 107: `todos.planned_on`, `planned_time`); check-fields treats a select of dates as a raw date box | Todoist | `time-pick.mjs` 47/47; `fields-guard.test.mjs` | TD | built (cycle 4; 107 must run before this reaches live) |
| R4 | = S12: workshop registration and polls tell people, with the invite | Luma, Doodle | `workshop-invites.mjs` | — | built (cycle 4, 106) |
| RS | The refund email's subject "Your refund for invoice CLARITY-0153" (21:25 wording 4) | — | `cycle4-refunds.test.mjs` | IN | built (cycle 4) |
| CN | Every refund keeps a Stripe credit note: `refund_amount` on the invoice's own charge, `out_of_band_amount` otherwise, never `credit_amount`; Stripe's number on the portal's PDF and email (21:25 item 3) | Stripe Invoicing | `cycle4-refunds.test.mjs` (card part/full, bank transfer, separate PaymentIntent) | IN | built (cycle 4; stand-in only; a part payment on an open invoice is refunded with no credit note: for Claude) |
| DE | Edit on every draft invoice; engagement and agreement drafts keep agreed prices locked ("Set by the agreement") but lines, description, due date and note change; Delete draft frees its sessions; a signed schedule's draft offers "Skip this invoice" (21:25 item 5) | Stripe Invoicing | to write | IN | built (cycle 5, h4: Edit on every draft, agreed lines locked, Delete draft frees sessions, Skip this invoice; migration 112; `cycle5-money-needs` 45/0, unit 15/15; run-through 2 coaches × 1280/390) |
| M41 | The second time zone through ZoneSearch; public holidays as all-day marks on the coach Calendar from the connected holiday calendars (21:25 item 6) | Google Calendar | `tests/coach/t4-calendar.mjs` (zone+holiday); `tests/performance/t4-m41.test.mjs` | TZ | built (cycle 5, r4-t4-m41: the second column's menu has "Search for a place", the one ZoneSearch, the place's name heading the column (`calendars.second_zone_place`); Google's holiday calendars (`…#holiday@group.v.calendar.google.com`) listed in My calendars, off until switched on, their days all-day marks read only, never busy, kept on the device (`clarity-cache:<account>:coach-holidays`); real Google reads them through the same read-only `busy` route (not walked with real keys); the stand-in's "Holidays in United Kingdom" reads date-holidays) |
| 22a | Mark as settled with a check, the date picked (today by default), the way picked (Bank transfer, Cash, Cheque, Other) and Undo (21:25 item 6; also the sweep's B35) | Stripe Invoicing | to write | IN | built (cycle 5, h4: Mark as settled with the date and way picked, Undo by waiting 12 s before asking Stripe; with B35; `cycle5-money-needs`) |
| 22b | Void on agreement invoices, asking what happens to their sessions (invoice again later, or let them go) | Stripe Invoicing | to write | IN | built (cycle 5, h4: Void on agreement and session-drawn invoices asks "Invoice them again later" or "Let them go"; `cycle5-money-needs`) |
| C8 | Google Calendar and Zoom connecting goes on Tim's go-live checklist as a job done end to end, not a switch checked (21:25 item 6) | — | go-live checklist | — | to do (docs only) |
| LBN | Life balance "How it works": numbers only if the three lines are steps done in order, else no numbers (21:25 item 6, Claude Code's call against that test) | — | — | — | Later (pause, 9 Dec) (to do) |
| HB | Build your sprint's habits step: add habits there (list rows, Enter), Strategy, measure and target picked; "Bring across" only with a last sprint; no Strategy → "Add a Strategy" in a sheet; every carry-over step checked (00:07) | Todoist | `habits-step.mjs` 33 + 33; `sprint-habits-step.test.mjs` 11/11 | — | built (cycle 4; run-through 3 test people × 4 runs; also "Start a blank plan" beside Start from my last plan, the coach's Plan my day "Add a to-do for today") |
| IPP1 | No dead-end habits step in Build your plan with no Strategies (00:00 item 1) | — | `tests/ipp/build-plan.mjs` 54 + 54 | — | built (cycle 4) |
| IPP2 | The redundant screen: every screen listed from an empty and a converted plan; the habits-with-no-Strategy screen cut (9 → 8, Tim's 11 → 10) (00:00 item 2) | — | same | — | built (cycle 4); the persona walk names the four sprint screens with defaults as the likelier "redundant page": for Claude |
| IPP3 | The step frame on every guided tool: no "Step n of m", the % line only forward and full on the last step, Back at the top left, Skip only where Next is blocked, one action per name; dead-end steps for a person with no plan gone (00:00 items 3 and 6; 00:35 answer 6) | — | design check `tool-frame` (4 fixtures); `tool-frame.test.mjs`; `tests/tools/step-frame.mjs` 8 runs | — | built (cycle 4; run-through 3 test people × 5 tools × 2 sizes, no motivation judgements yet; Add client's set-up still draws "Step n of 5": B64) |
| IPP4 | Step 3's question "How will you achieve this?" with the Objective in the statement panel (00:00 item 4) | — | `build-plan.mjs` | — | built (cycle 4) |
| IPP5 | Strategies: ideas only behind See an example in role words; "Add a Strategy" under the list (00:00 item 5) | — | `build-plan.mjs` | — | built (cycle 4) |
| OL | Objectives (and Strategies) as list rows: Enter adds, chips set by pickers, a sheet with Delete and Undo, drag to reorder, numbered, at most 4 with "2 to 4 works best." (00:05); shared `ListRows` | Todoist, Notion | `build-plan.mjs`; 3 Objectives 53 → 22 taps | — | built (cycle 4; run-through 4 test people × 2 plans × 2 sizes; habits in the plan not yet on ListRows) |
| NP | Neutral placeholders everywhere, role examples only behind See an example; lasting guard (23:45). Tim's "Coaching clients" was hard-coded for everyone in `ObjectiveEditor` | — | `neutral-placeholders.test.mjs` 4/4 (no exceptions left) | — | built (cycle 4; the sprint label box `SPRINT_LABEL_PLACEHOLDER` to recheck) |
| SM1 | Cancel the session: × only, no Back (00:35) | Google Calendar | `cycle4-small.mjs` | BK | built (cycle 4; whether × goes back to the session panel: for Claude) |
| SM2 | The invoice page's label is the invoice number only (00:35) | Stripe | `cycle4-small.mjs` | IN | built (cycle 4) |
| SM3 | The phone bottom bar never covers a page's foot: no real overlap found (the shot was a full-page capture); lasting check `bar-room` (00:35) | — | design check `bar-room` | — | built (cycle 4) |
| EC | "Edit", never "Change", for anything that opens an editor; check-words fails a new "Change" opener (00:35 answer 7) | — | `scripts/check-words.mjs` | — | built (cycle 4) |
| PC | A partner's copied text names the sender (00:35 answer 7) | — | `copy-whole.mjs` | — | built (cycle 4) |
| B29 | A client funded by an organisation starts on "Billed to the organisation" | Stripe | `setup-carry.mjs` | AC | built (cycle 4) |
| B30 | The currency starts at the payer's own (a club in Iowa: US dollars) | Stripe | `setup-carry.mjs` | AC | built (cycle 4) |
| B31 | An organisation made in place takes the client's zone | HubSpot | `setup-carry.mjs`, fu16 | AC | built (cycle 4) |
| B32 | A lead's next step: the date picker and TimePick, the value with its currency | Pipedrive | `cycle4-small.mjs` | — | built (cycle 4) |
| B33 | The refund email never says "card" for a payment that wasn't one | Stripe | `cycle4-small` unit | IN | built (cycle 4) |
| B34 | An organisation's invoice emails greet the billing contact, else "Hello," | Gmail | `cycle4-small` unit | IN | built (cycle 4) |
| B36 | A cold deep link to an owner page waited for a role kept on the device: owner pages now wait for this visit's read | — | `cycle4-small.mjs` (cold loads) | — | built (cycle 4) |
| B38 | The agreement's own page shows where it is (Sent, Opened, Signed, Settled, the reminder, the run-out day) and opens the Sent page | DocuSign | `cycle4-small.mjs` | — | built (cycle 4) |
| PR | The test people: 26 personas in `tests/personas/`, `walk-ipp.mjs`, PERSONAS-ipp.md (75 runs of Build your plan, the baseline before this cycle's IPP fixes) (23:58, 00:02, 00:08) | — | `tests/personas/` | — | built (cycle 4 baseline; cycle 5: IPP re-walked by all 26 people, 75 runs; Start a sprint 82 runs and Daily plan + review 63 days by all 26: PERSONAS-sprint.md, PERSONAS-daily.md; next: the Weekly debrief, check-ins, guest tools, coach jobs) |
| B28 | (carried) the stand-in's device Zoom makes its own meeting for server-owned calls | — | — | — | built (cycle 5, h6: the device stand-ins leave server-told calls alone; stale-round 9/9) |
| CM | (carried) the coach menu by who people are, with the real "Email it" send | HubSpot | to write | — | built (cycle 5, h8-cm, migration 116: menu by who people are, Guests → Leads "Sent a tool", Network → Contacts, Send a tool from every person, search and quick add, Tools sent, the real Email it, old guests moved to leads; `cm-send-tool` 34+34. cycle 6, h6: Contacts as one list, organisations as rows with the Kind filter Everyone, People, Organisations; `h6-todos-contacts` 25+25, `h6-contacts.test` 10/10) |

**Bugs found in cycle 4, to fix first in cycle 5** (the sweep's second walk, the test people and the helpers' reports; (b) items are on REPORT-latest's For Claude list instead):

| Id | Bug | Where | Status |
|---|---|---|---|
| B40 | The VAT card: £115,831 against the £90,000 threshold, bar full and mint, "Not registered", no warning that registration is due | `FinancesMore.jsx:262` | built |
| B41 | Finances › Money's This month / quarter / year are three stacked boxes on a laptop where a joined switch fits | Finances | Later (pause, 9 Dec) (to do (cycle 5, h3: not reproduced; the browser suite `cycle5-money` now asserts the joined switch after loads, tabs and resizes)) |
| B42 | Per-session and ongoing clients read "0 of 0 to go", skewing "Fewest sessions to go first" | `sessionsLeft`, `model.js` | built |
| B45 | The progress line stalls on some steps and stops at 92 or 96 (walked before IPP3 merged: recheck) | guided tools | checked (cycle 5, h2: not present in Start a sprint, Daily plan or Daily review across 82 + 52 walks; `persona-day` day-checks) |
| B47 | The Team check's Add to-do is a dead end without Strategies; the commit is lost | team check | built (cycle 5, h5: "Add a Strategy" in place in every tool's to-do panel and the Emotional wash, the next step kept; h5-tool-bugs b47, 3 people × 2 sizes) |
| B48 | No plan: the Daily plan has 2 and the Daily review 3 steps that ask nothing (walked before IPP3 merged, which removes them: recheck) | Daily plan, Daily review | built (cycle 5, h2: `dayStepsAsked`, `askedRows`; no step asks nothing across 52 days; day-steps-asked.test 7/7) |
| B50 | Words typed under the way-of-being question with no rating showed as "Skipped" (seen once) | Daily review | built (cycle 5, h2: words with no rating are kept and shown; `persona-day`) |
| B54 | An invite says "Sent" when the email didn't go | coach invites | built (cycle 5, h6: migration 123, invite_emailed_at; `cycle5-small` 28/0) |
| B55 | An overdue invoice with its reminder ready isn't on Needs you | Needs you | built |
| B56 | Small slips on Settings › Notifications | Settings | built (cycle 5, h6: own page line, quiet hours as two TimePicks, no empty first row; `cycle5-small`) |
| B57 | Download my data makes 30 refused requests | export | built (cycle 5, h6: 12 key-less tables read by their own key, 0 refused; `data-export` 32/0) |
| B59 | "Lucerne" lists Lucena (Philippines) first | `placeSearch.js` | built (cycle 5, h6: region-name rank and other names; place-search tests, 20 queries) |
| B61 | Guests says a tool was "Sent" when only a link was made | Guests | built (cycle 5, h6: "Link made …"; guest-links) |
| B62 | The Friday weekly review asks about energy twice | weekly debrief | built (cycle 5, h5: it was the coach's Friday weekly review; energy asked only while unrated, `reviewAsksEnergy`; coach flows day-week, today.mjs, breakit odd) |
| B63 | A 4-week pause moves the end by 32 days, to a Friday (to check) | `endDate.js` | checked (cycle 5, h5: as the rule says, a Friday end moves exactly 28 days; the 32 came from a seeded Monday end; pinned in agreements-end-date.test.mjs; the choice is For Claude) |
| B64 | Add client's set-up still draws "Step n of 5", a bottom Back and "Skip for now" beside Next (fails the new `tool-frame` check once open) | `ClientPanels.jsx` | built (cycle 5, h5: the step frame, `setupBlocked`; h5-tool-bugs b64; addClient fast 0 of 116 before and after) |
| B65 | A starting figure below zero is refused silently and the Objective dropped at Start (personas p11, p26) | plan builder | built (h1-ipp, cycle 5: tests/performance/ipp-cycle5.test.mjs, tests/ipp/build-plan.mjs cycle5) |
| B66 | "Not sure? Answer 3 questions" cuts the Mission at 120 characters mid-phrase | `draftMission` | built (h1-ipp, cycle 5: the same tests) |
| B67 | Home offers the Monthly review on day one, straight after building the plan (75 of 75 runs) | `homeSuggestion` | built (h1-ipp, cycle 5: `monthlyReviewOpen`; the same tests) |
| B68 | After building, 19 of 26 whose sprint starts next Monday have nothing to do; "Thursday" is filed to next week | sprint start | built (h1-ipp, cycle 5: the day picked, `firstTodoPlace`, Home and Week 1; the same tests) |
| B69 | The plan page reads "7 of 4" for a lower-is-better objective, progress counted from zero | plan page | built (cycle 6, h7, migration 133: direction from start and target, progress from the start, "7, aiming for 4 (started at 12)"; `npm run test:scores` 119/119, `ipp-cycle6.test`; re-walk 12 people × 2 sizes) |
| B70 | Every invoice page says "Settled …, by bank transfer" whatever the method | `sentRows`, `duringAgreement.js` | built |
| B71 | A part-settled invoice's page says "Settled: Not yet" | invoice page | built |
| B72 | At 390 the toast covers the new Amount due rows; the organisation panel shows "$2,000" where the page shows "US$1,000"; the lead page "$13,500" against the box's "US$13,500" | invoices, leads | built |
| B73 | The agreement page says "not signed" three times; the reminder line still says "in 3 days" after 3 days; the run-out line promises "reopen it in one step" with no such step | agreement page (B38's part) | built (cycle 5, h5: said once, the reminder on its real day, no reopen promise; cycle4-small b38) |
| B74 | The value box opens with the cursor after "10480", so typing appends | money box | built |
| B75 | Long tool names cut on a phone ("WEEKLY PERFORMANCE DE…") in the new top row | `ToolFrame` | built (cycle 5, h5: the short name where the whole won't fit, else wrapped; the design check's tool-frame; h5-tool-bugs b75) |
| B76 | The Daily review builds "How <your typed answer> were you today?" from the client's own words (sweep B49) | Daily review | built (cycle 6, h8: 04:25 answer 11, "How well did you live this today?" with their words in the soft panel under it, "Where did it show today?"; `cycle6-sprint-daily.test.mjs` 14, `persona-cycle6`) |
| B77 | Date boxes left in `ClientPanels.jsx:643`, `OrganisationPage.jsx`, the block of hours' "When?", the travel plan's two Day boxes (F32) and Leaves/Lands (F11) | FIELDS.md | built (cycle 5, h5: DatePicker and TimePick; check-fields lists none of these; h5-tool-bugs b77) |
| B81 | Away and cover's First day and Last day are the browser's own date boxes (sweep C26) | coach Settings | built (cycle 5 r3: DatePicker, F8's check-fields lines gone; r3-sweep-client.test.mjs, tests/cycle5/r3-sweep-client.mjs b81) |
| B87 | Quiet hours is one typed box (sweep C25) | coach Settings | built (round 1's B56: two TimePicks; nothing typed left) |
| B91 | A peak moment's review can't be reached once something else holds Home's one suggestion; the Past row opens nothing (sweep K34) | Home, Peak moments | built (cycle 5 r3: `reviewNeeds` in What needs you, the suggestion's own left out; a Past row opens its review; the same tests, b91) |
| B92 | The peak review's "When's your next chance to use that?" is typed (sweep K34) | Peak moments | built (cycle 5 r3: a day picked and a time if it has one, kept in next_chance as "YYYY-MM-DD HH:MM"; the same tests, b91). Its to-do: For Claude |
| B100 | Give difficult feedback's "When and where" is typed (sweep K39) | Give difficult feedback | built (cycle 5 r3: Which day?, Time, if it has one, Where, if you know; whenOn and whenTime saved, guest page too; the same tests, b100) |
| B101 | Give difficult feedback writes "Not answered" into its script; the summary's day has this year's year (sweep K39) | Give difficult feedback | built (cycle 5 r3: `scriptText`, only what was typed; dayKeyWords; the same tests, b100) |
| B102 | The plan builder drops Outcome Objectives without a date and a target, silently (sweep K30) | plan builder | built (cycle 5 r3: `unfinishedObjectivesProblem` stops Next on Objectives and Start on Ready with what's missing; the same tests, b102) |
| B104 | Travel plan's flight times are the browser's own date-time boxes (sweep K35) | travel plan | built (round 1's B77) |
| B105 | Travel plan's flight-home step slips: zones for places, "Pick all that apply." over an empty list, "Travel plan" twice (sweep K35) | travel plan | passed (cycle 5 r3: "Pick all that apply." only over a list; the places show their airport since B77; "Travel plan" twice not found on the walk; cycle 6 h10: it is the screen-reader h1 under the drawn name, drawn once (shot b105-flightout-390), so nothing is left) |
| B107 | No way to add a to-do between building the plan and the sprint's first day (sweep K67) | sprint page, Home | built (cycle 5 r3: Week 1's Add on the sprint page and Home's Add a to-do, week 1 first, any week or the Backlog; the same tests, b107) |
| T1 | Test-side: compare-m11 run 2 left out of the runner (64 listed differences to add); cal-breakit, day-breakit, sessions.mjs click `.cc-today-calls .ds-li`, gone; `tests/phase2/recovery.mjs` times out at sign-in; the old `tests/phase2/build-plan.mjs` is stale. (Fixed in cycle 4: cycle2-bugs' hard-coded date and its past session after midnight, fu17-booking's 09:00 on a Tuesday, day-flows' Weekly review step counter, compare-m11 run 4's B26 lines; the `next` zone and invoice drivers for SU's record row and B25) | tests | Later (pause, 9 Dec) (to do (the rest)) |

## Cycle 5 (8 Dec): the sweep's slice 0 (B80 to B107) and what the helpers found

| Id | What | Where | Status |
|---|---|---|---|
| ZP | Picking "Phoenix" kept Pacific/Kanton (the list re-sorted under the pointer; a full city name now leads) | ZoneSearch, placeSearch | built (cycle 5, r1: `zone-no-dst.test` 3/3, `r1-add-client`; five zone causes 0) |
| B80 | A greeting cuts a two-word first name ("Ana Lúcia") | emails | partly (cycle 5, r1: `greetFirstName`; Send a tool still cuts a first name taken from a full name) |
| B82 | Add cover says "The client is asked first", but nothing asks | cover | built (cycle 6, h1; NEXT.md 8 Dec 08:35 answer 2): "Ask Sam first, then tick when they've said yes" and the tick "Sam said yes"; unticked the cover waits (049 gives the cover coach nothing), ticked its yes is recorded; `c6-addclient` cover 1280 and 390; the portal asking the client is Later |
| B83 | A one-off invoice's page and email disagree on how it's paid | invoices | to do (b) |
| B84 | A lead's single-use link has no Discovery call | booking links | built (cycle 5, r2, migration 125; `r2-sweep-coach` 33+33) |
| B85 | The booked page says the time twice | booking page | built (cycle 5, r2) |
| B86 | A call booked through a single-use link tells nobody | 125, `_sessionNotices` | built (cycle 5, r2, migration 125; must run before this code is live) |
| B88 | An organisation's billing email is asked twice | OrgBilling | built (cycle 5, r1) |
| B89 | An organisation invoice ignores the engagement's price and currency | org invoices | built (cycle 6, h2: the engagement's price wins, `pricedLines`, page and server; `cycle6-money` ×3) |
| B90 | A clocked hours entry has no "what for" | hours | Later (pause, 9 Dec) (to do (b)) |
| B92b | The organisation invoice email names bank details the PDF hasn't got | emails | built (cycle 5, r2: `hasPaymentDetails`) |
| B93 | After Extend the opening line keeps the old end until a reload | agreement page | built (cycle 5, r2: not reproduced; the device copy is written at once) |
| B94 | The top-up email calls it "December's coaching" | emails | built (cycle 5, r2) |
| B95 | The overdue reminder's subject says "is now due" | emails | built (cycle 5, r2; wording for Claude) |
| B96 | An overdue invoice's page has no Send a reminder | invoice page | to do (b) |
| B97 | The signing page after Accept my quote offers terms the quote didn't | quotes | to do (b) |
| B98 | A reopened quote draft loses two lines | quotes | checked (cycle 5, r2: not seen on `next`; the sweep's full flow not replayed) |
| B99 | The Daily plan can't give a chosen to-do a time | Daily plan | built (cycle 6, h8: 08:35 answer 4, an optional "Time" chip under a chosen to-do opening the one TimePick; saved as the day's `planned_on` and `planned_time` (107), shown on the summary and Home's Today; `cycle6-sprint-daily.test.mjs` 16, `persona-cycle6`) |
| B103 | The plan builder's draft lives on one device until rows are complete | plan builder | Later (after the pause) (to do (b)) |
| B106 | An unpaid top-up's hours count at once | hours, 125 | built (cycle 5, r2: counted once settled; changes agreements.md's My hours line, for Claude) |
| C5-1 | The builder's "Saved" mark and "Everything saves as you go." show over an unsaved Objective | plan builder | built (cycle 6, h7) |
| C5-2 | Every account a day old gets "Your monthly review" in What needs you (h2's walks; B67 fixed the suggestion: recheck What needs you) | Home | checked (cycle 6, h7: not reproduced in 24 fresh-account runs) |
| C5-3 | Home's label reads "What needs you · , 1" in the page text | Home | built (cycle 6, h7: the dot drawn by CSS) |
| C5-4 | Associate: "Funded by" dead end (can't make an organisation, nothing says so) | Add client | built (cycle 6, h1; 08:35 answer 2): "Ask Alex to add “…”", the set-up finishes with Funded by waiting (`funded_by`, no organisation), the owner's Needs you row with Add (`orgAsks.js`), 126 links it; Send a tool hides Someone new for associates with "You can send to your clients and leads."; `c6-addclient` paths and ask, `c6-addclient.test.mjs`, 126's SQL test |
| C5-5 | An agreement from a "When they book" engagement still asks "How often will you meet?" | agreement builder | partly (cycle 6, h1): a set number of sessions booked When they book carries "As we agree" and never asks how often (`c6-addclient` c55, unit test); left for h5: a per-session (pay as you go) client's agreement is still a retainer asking "How many coaching sessions a month?" with 6-month terms (04:25 answer 3; `setup:per-session-needs-a-term` 10) |
| C5-6 | Crowded calendar tiles cut to "Sa… Pat…" in a busy week at 1280 | coach Calendar | built (cycle 6, h3: a narrow tile cuts at the edge, full title on hover; `c6-calendar-move`) |
| C5-7 | Google busy times load late, so a fast Book can miss a clash (2 booking scenarios) | Book a call | built (cycle 6, h4: nothing offered until this visit's first load and the month on show are in, "Checking your calendar."; a clash found at Book offers the next free times in place; `booking-hunt` A, `booking-without-hunting.test`) |
| C5-8 | The client's public holiday isn't said for some zones (5 booking scenarios) | booking | built (cycle 6, h4: a three-way or group session anchored to the booker now says the client's own holiday too (`holidayZonesFor`); 4 of the 5 were the scenarios' own mistake, Toronto on Martin Luther King Jr. Day, which isn't a Canadian holiday: the driver uses Good Friday for Canada and reads "That's … in …."; booking causes 5 to 0) |
| C5-9 | My coaching's day strip cuts its last tab ("V…") at 390 | My coaching | built (cycle 6, h4: the strip of day pills is gone; My coaching uses the booking pages' month picker, `TimePicker`; `booking-hunt` C checks nothing is cut at 390 and 1280) |
| C5-10 | The partner list says "Sent today" when nothing was emailed; Guests' "Tools sent" label vs "Link made" (now Leads, recheck) | partner, CM | built (cycle 6, h6, migration 132: \"Sent\" only once emailed; Leads' \"Sent a tool\" kept) |
| C5-11 | "It's at home" looks chosen while a place is typed; the nearby-airport line repeats the city ("FLR Firenze") | peak moments, place search | passed (cycle 6 h10: `sameCityName` gives "FLR 5 km"; "It's at home" isn't chosen while a place is typed; `peak-where-words.test` 4/4; walked at 390 and 1280) |
| C5-12 | `tests/coach/today.mjs` reads the top-left Back as a Back with words (84 test-side failures) | tests | passed (cycle 6 h10: backGaps and the chevron measure leave the step frame's top Back alone; today.mjs 2,547 passed, 0 failed at 1440, 768 and 400; `back-and-important.test` 14/14) |
| C5-13 | Withdraw the quote says "That didn't save" though it withdrew (stand-in?) | quotes | passed (cycle 6 h10: a real bug, not the stand-in: the upsert met 065's insert guard and nothing was withdrawn; now an update based on the row's version, with no Undo; `withdraw-quote.test` 3/3; walked at 1280 and 390) |
| C5-14 | 051's SQL test fails on 099's cut-off; 095's on seed part 6 | supabase tests | passed (cycle 6 h10: 051 sets the coach's cut-off to 0 for its late rule and checks the default's too_late; 095 sets seeded notices aside; both pass on the base and the seeded snapshot) |
| C5-15 | `tests/cycle3-bugs/screens.mjs` B10 looks for Today's "An invoice for £1,746.66 is N days overdue." and its View the invoice; since B55 drafts the owed reminder, Today shows "Reminder ready for Chloe Martin · PRACTICE-0036, £1,746.66, 4 days overdue" instead. Teach the test the reminder row and check where it opens (the invoice, as B10 asked) | tests, Today | built (cycle 6, h2: the reminder row read and opened through \"View the invoice\"; cycle3-bugs 60/60) |
| C6-S1 | Start a sprint: each new habit's Strategy picked on its row (a chip opening the Strategies under it straight after Enter; Next waits while one has none; the list drop-down gone), the measure and impact as chips (yes or no on 5 days a week and Medium to start, or what the words say) (08:35 answer 4; 04:25 answer 8) | Todoist | `cycle6-sprint-daily.test.mjs` 1, 2; `habits-step.mjs`; `persona-cycle6` | built (cycle 6, h8) |
| C6-S2 | Start a sprint: peak moments asked only when one falls in the sprint; Start a sprint on the plan page while none is running or waiting; the start suggested Today (first) Monday to Wednesday, next Monday from Thursday, in Build your plan's first sprint too; the summary's carry-over line agrees with the next sprint ("“X” isn’t added to your plan. Your next sprint offers to bring it across."); the habits example "e.g. Phone off by 21:00" | Calendly, Todoist | `cycle6-sprint-daily.test.mjs` 3, 4, 5, 7, 8; `persona-cycle6` | built (cycle 6, h8) |
| C6-S3 | Converted plans: an old action keeps its count when its words or its measured target with a week say one (`convertedMeasure`); an old total ("Read 12 books") stays a weekly yes or no | — | `cycle6-sprint-daily.test.mjs` 6 | built (cycle 6, h8) |
| C6-D1 | Daily plan and review: the weekly habits' sentence on Home's This week fold; "What went well today?" one box (Unplanned wins gone from the review); a "Habit" label on habits in the day's list; the sleep counter starts at the last answer this past week; the risk's answer quoted exactly as typed | Todoist | `cycle6-sprint-daily.test.mjs` 9 to 13; `persona-cycle6` | built (cycle 6, h8) |
| C6-D2 | No plan: Home's Today card with Daily plan and Daily review rows (Basic tools for everyone), and the Daily plan's to-dos as list rows filed to no Strategy, on today (134), listed on Home and asked in the review | Todoist | `cycle6-sprint-daily.test.mjs` 15; `supabase/134_todos_without_strategy_test.sql`; `persona-cycle6` | built (cycle 6, h8; 134 written, not run) |

## Cycle 6, h4 (NEXT.md 8 Dec 08:35 answers 2 and 3)

| Item | Decision | Area | Status |
|---|---|---|---|
| BK1 | Booking never makes people hunt or retry: the day picker greys days with no free time, the month's name jumps to any month (the name, then the month: 2 presses), only free times are offered so a clash can't be picked (Calendly), suggested times stay first. Book a call's month sits under the suggestions ("Or pick a day"; "Choose my own time" is gone), My coaching, the one-click link and the booking pages share `TimePicker` with `FreeMonth` | Book a call, My coaching, one-click, booking pages | built (cycle 6, h4: `booking-hunt` A and C, `booking-without-hunting.test`; booking fast job 0 to 12 of 35, book steps over the best tool 29 to 8, the 8 left: 5 one step over, the kind's drop-down (h3's answer boxes take a step), 3 groups or in person a month or more ahead) |
| BK2 | "Who calls?" on phone sessions: "You call them" (starting choice) or "They call you" (the coach's mobile from Settings, Your details), as Calendly; the invite and the email say the right one | engagement form, Book a call, My coaching, one-click, server notices, 130 | built (cycle 6, h4: `booking-hunt` B and D, `session-notices.test`, `booking-without-hunting.test`, `supabase/130_who_calls_test.sql`; 130 waits for Tim) |


## Cycle 6, helper h9-small-jobs (NEXT.md 08:35 answers 4 and 6; 04:25 answers 6, 7 and 11)
| # | Decision | Where | Status |
|---|---|---|---|
| B92c6 | The peak review's next chance becomes a to-do, "Add to my to-dos" ticked once a day is picked (the 19:25 rule) | Peak moments (`useCommitTodo` tool 'peak', `peakTodoText`) | built (h9: `h9-client` b92, `h9-c6-client.test`) |
| B100c6 | Give difficult feedback: only the day is required; "Time"; "No script this time." | Give difficult feedback | built (h9: `h9-client` b100) |
| B46 | The Team check's commit gets its own day, the one date picker, never typed | Team check (`setCommitWhen`) | built (h9: `h9-client` b46; to-do from the commit not made: For Claude) |
| B37 | Own questions: Enter adds, leaving the row keeps it, "Saved"; never on a pause | My Account › Questions | built (h9: `h9-client` b37) |
| B51 | Your plan: "Renews on [day], £19/month" and, inside the 14 days, "Full refund until [day]" | Your plan (`renewLine`, `refundUntilLine`) | built (h9: `b51-b58`, `b51-b58-plans.test`) |
| B58 | A paying member keeps their paid plan whatever their client set-up state | `isPreparing`, `paysOwnPlan` | built (h9: `b51-b58`) |
| B44 | A lead stays a lead when sent a quote; accepting offers "Make [name] a client" | leads, quotes (136) | built (h9: `b44-lead-quote`, `b44-lead-quote.test`; 136 not run) |
| B12org | The Stripe import pairs customers with organisations; the map can name one | `scripts/import-stripe-history.mjs` | built (h9: `stripe-history.test`, `tests/stripe-history/run-standin.mjs` organisations phase) |
| S12b | Workshops: pasted attendees with "Email them the confirmation" ticked; a free place in Needs you with "Give it to [name]"; Cancel before Delete | workshops (135) | built (h9: `workshops-c6`, `workshops-c6.test`; 135 not run) |
| B53 | Clients on a new device: first screen from one round of requests | coach start-up (`startProbes`, `readShare`) | partly (cycle 22 coachb, migration 148: `coach_opening` returns the coach's row and the first screen in one answer; `clients-first-paint` 20/20 still takes 2 rounds; one round needs store.js to draw from the opening's answer) |


## Cycle 6 (8 Dec): NEXT.md 04:25 and 08:35, and what the cycle found

Every decision in those two entries is a row here (rule 3). Each "built" row had a recorded run-through (rule 13) as its helper's report says; REPORT-cycle-6.md has them.

| Id | What | Best tool | Pass test | Scenario set | Status |
|---|---|---|---|---|---|
| C6-AC1 | Picker lists solid at once, above the form, fitting the screen (the see-through sessions list) | Google Calendar | `c6-addclient` (opacity in the opening frame), `c6-addclient.test` | AC | built (h1) |
| C6-AC2 | One way out of the set-up: "Skip for now" gone; Done and Make their agreement on every path | Stripe, HubSpot | `c6-addclient` | AC | built (h1) |
| C6-EC | Edit, never Change, on every check screen; check-words fails "Change:" too; CLAUDE.md 29am updated | — | `words.test`, `check-words` | — | built (h1, lead) |
| C6-AS | Associates: Funded by "Ask Alex to add “…”" with the owner's Needs you row (126); Send a tool without "Someone new" for associates, "You can send to your clients and leads." | HubSpot | `c6-addclient`, `c6-addclient.test` | AC | built (h1; both coaches re-walked, 32 walks, none stopped) |
| C6-M1 | Settled invoice page: Settled once with day and way, Refund and Download, bank line only while due by transfer | Stripe Invoicing | `cycle6-money` ×3, `cycle6-money.test` | IN | built (h2) |
| C6-M2 | 22a: Mark as settled saved as pending, settled by the server after 12 seconds unless undone; a closed tab still settles (127) | Gmail Undo send | `cycle6-money` (closes the tab), `cycle5-money-needs.test` | IN | built (h2; 127 must run before live) |
| C6-M3 | B55 changed: nothing drafted on opening a page; the scheduled reminders job drafts owed reminders | Stripe | `cycle3-bugs` B10, flows | IN | built (h2) |
| C6-M4 | Money checks: their own action the one black button; amount box shows its currency; the whole amount offers Void in place; a part refund on an open invoice says "They'll owe … again" with "Also take it off what's owed"; refund and credit note ids kept apart (128); "is now due" on the due day, "was due on" after; "the way it was paid" | Stripe Invoicing | `cycle6-money`, `cycle4-refunds`, `b25-runthrough` | IN | built (h2) |
| C6-CAL1 | The dragged tile at its new time with a dashed outline while the ask is open, never coral; arrow keys ask as drag does | Google Calendar | `c6-calendar-move` ×2, `c6-calendar-move.test` | BK | built (h3) |
| C6-CAL2 | Move in ≤5 steps from the panel (tap the time opens the picker); the move drivers drag (2 steps) | Google Calendar | same; booking and AC fast | BK, AC | built (h3: move cause 20 → 0 booking, 113 → 0 Add client) |
| C6-CAL3 | Book a call's kind as answer boxes; × on Cancel returns to the session panel; the coach's own country's holidays start on; "Second time zone" | Google Calendar | `c6-calendar-move`, `cycle4-small` | BK | built (h3) |
| BK1/BK2 | (h4's rows above) booking without hunting; Who calls? (130) | Calendly | `booking-hunt` ×2 | BK | built (h4) |
| C6-EP1 | Package prices: fixed period package (up front, instalments, deposit); ongoing monthly in advance or arrears; pro bono none (131) | Stripe, HubSpot | `h5-engagement-pricing`, `.test` 9/9 | AC | built (h5: not-drafted cause 32 → 0) |
| C6-EP2 | Deposits 20, 25, 30, 50% or Other (an amount); 5% up front as Tim's standard; the 10% preset removed | Stripe | same | AC | built (h5) |
| C6-EP3 | Per session is not a retainer: settled as delivered, no count, no term, 30 days' notice | — | same | AC | built (h5: `per-session-needs-a-term` 10 → 0) |
| C6-EP4 | Retainer session lengths with the item 61 picker | Google Calendar | unit only | AC | built (c7 h6: walked as Alex at 1280 and 390, Sam books 90 minutes; tests/c7/h6-tools.mjs ep4) |
| B63c6 | A pause moves the end by exactly its length, no Friday snap | — | `agreements-end-date` | — | built (h5) |
| C6-TD | The calendar to-do driver written; the calendar's quick add Event / To-do; "#Lead" waits for leads; "#First" only when unique | Google Calendar tasks, Todoist | `calendar-todo-slot.test`, `h6-todos-contacts` | TD | built (h6: fast 27/27, full 217/220 on h6's run) |
| C6-IPP1 | Build your plan: "Your first sprint" one screen; one Strategies screen by Objective; impact a chip; first step always asked | Apple Settings, Todoist | `build-plan` cycle6 108 + 106 | — | built (h7; 12 people × 2 sizes) |
| C6-IPP2 | Quick date chips and the month-and-year jump; a kind chip; "Below zero" chip | Google Calendar | same | — | built (h7) |
| C6-SM | B92 next chance to-do, B100 "No script this time.", B46, B37, B51, B58, B44 (136), B12 organisations, workshops (135), B53 | — | h9's rows above | — | built, B53 partly (h9) |
| C6-SW | Sweep slice 1 and cycle 5's leftovers | — | `sweep-slice1-cycle6.md` | — | done (32 scored: 18 Right, 13 Clunky, 1 Missing; C54 not scored) |
| C6-CP | Coach personas c01 to c04 | — | `coach-personas.test` | — | built (h10) |
| B130 | A saved tool's name and quoted answer cut mid-word | — | `title-cut-at-word.test` | — | built (h10) |
| C6-X | Cross-merge fixes (h12): monthly-price drafting starts at "Invoiced from" and skips Stripe-imported months (`monthsToBill`); the toast never covers held content and is placed again when a panel opens; 11 tests brought up to decided changes | Stripe Invoicing, Material snackbar | `b12-invoiced-from.test`, cm-send-tool, flows day-plan, the 14 runs | AC, IN | built (cycle 6, h12) |

**Bugs found in cycle 6, to fix first in cycle 7** (sweep slice 1 and the helpers):

| Id | Bug | Where | Status |
|---|---|---|---|
| T6 | Toasts cover content or buttons (Add client step toast, client page About fold, phone calendar row, feedback summary's Copy script, Daily plan Quick add, Finances chart, Pressure plan, Emotional wash, Home at 390, org invoice Sent, refund toast): the 04:25 rule "a toast never covers content" needs the shared toast placement and a lasting check (B118, B131) | shared toast | built (cycle 7, h9: every toast walked by its real action at 390 and 1280, light and dark, the tools' summaries included; two fixed in Toast.jsx (placed again once a closing panel or sheet settles); toast-clear actions-coach 54+54, actions-client 36+36, coach 180, client 180) |
| B108 | A lead who books from the Discovery call page sits in New with no next step | leads | built (cycle 7, h3: 138's `coach_bookings_lead_step`, Call booked with the call as the next step; `138_…_test.sql`, c7-lead-edit B) |
| B109 | A lead's stage takes 4 presses on a phone; not one tap on the lead page | leads | built (cycle 7, h3: the stage bar, one tap with Undo; c7-lead-edit S) |
| B110 | Notice needed is a ±1 counter: 24 to 48 hours is 24 presses | Settings › Booking | built (cycle 7, h5: every booking number a picked list saved at once with Undo, a booking page's own numbers too; `tests/performance/cycle7-h5-booking-settings.test.mjs` (10), `tests/coach/c7-h5.mjs` (56: PARTS limits, 1280 and 390, twice)) |
| B111 | Two notice settings for sessions, unexplained | Settings › Booking | built (cycle 7, h5: "Notice for a coaching session", "Coaching sessions open this far ahead" and one line saying the booking pages keep their own; `tests/performance/cycle7-h5-booking-settings.test.mjs` (10), `tests/coach/c7-h5.mjs` (56: PARTS limits, 1280 and 390, twice)) |
| B112 | Past the cut-off the client is told "contact Alex" with no way to contact | client booking | built (cycle 7, h5: "Email Alex" under the line when the coach has no chat app, migration 142 `my_coach_email`; `tests/performance/cycle7-h5-booking-settings.test.mjs` (10), `tests/coach/c7-h5.mjs` (56: PARTS cutoff, 1280 and 390, twice), `supabase/142_my_coach_email_test.sql`) |
| B113 | The guided close's "No session is booked." has no Book link | client close | built (cycle 7, h5: "Book it" opens Book a call with the client chosen; the name only in Back; `tests/performance/cycle7-h5-booking-settings.test.mjs` (10), `tests/coach/c7-h5.mjs` (56: PARTS close, 1280 and 390, twice)) |
| B114 | Long people drop-downs don't narrow as you type (Book a call, Add member) | coach | built (cycle 7, h5: the shared Dropdown's `search`, on Book a call, a to-do's client, a list's client, cover; `tests/performance/cycle7-h5-booking-settings.test.mjs` (10), `tests/coach/c7-h5.mjs` (56: PARTS search, 1280 and 390, twice)) |
| B115 | Add member opens on "Someone who isn't a client", one person a panel | groups | built (cycle 7, h5: Add members opens on the clients, searched, several ticked, Someone new last, one press; `tests/performance/cycle7-h5-booking-settings.test.mjs` (10), `tests/coach/c7-h5.mjs` (56: PARTS members, 1280 and 390, twice)) |
| B116 | The booking alert reads "booked Discovery call" with no time | alerts | built (cycle 7, h5: "… booked a Discovery call for Fri 11 Dec, 09:30" on Today and the bell, read at display from the booking or session; `tests/performance/cycle7-h5-booking-settings.test.mjs` (10), `tests/coach/c7-h5.mjs` (56: PARTS alert, 1280 and 390, twice)) |
| B117 | An associate's empty Clients page tells her to add clients she can't add | Clients | built (cycle 7, h5: "Your clients will appear here once Alex passes one to you, or you add one."; associates can add (049), so the add stays; `tests/performance/cycle7-h5-booking-settings.test.mjs` (10), `tests/coach/c7-h5.mjs` (56: PARTS assoc, 1280 and 390, twice)) |
| B119 | A Choice custom field's options typed one per line in one box | Settings › Fields | built (cycle 7, h5: one box per choice, Add another choice, the ×, older fields open as rows; `tests/performance/cycle7-h5-booking-settings.test.mjs` (10), `tests/coach/c7-h5.mjs` (56: PARTS fields, 1280 and 390, twice)) |
| B120 | The agreement and refund check screens mix Edit and Change | check screens | built (already "Edit" on every check since cycle 6, CLAUDE.md 29am's note says so and `scripts/check-words.mjs` fails a Change opener; cycle 7, h4 checks it on the screen: suite R, every row's button is Edit) |
| B121 | A paid agreement invoice's own page has no Refund | invoice page | built (cycle 7, h4: Give money back on the settled agreement invoice's page and Finances' panel opens the agreement's flow with it chosen; `c7-h4-booking-money` R 1280 and 390) |
| B122 | The refund check doesn't say what's already refunded | refunds | built (cycle 7, h4: "From PRACTICE-0031, £1,456.66, settled, £400 already given back." leads the check; `c7-h4-booking-money.test`, suite R) |
| B123 | Associate Today's This week says "0 of 15" twice and shows leads | Today | built (cycle 7, h5: no leads row for an associate, the hours row's spoken figure no longer repeats its name; `tests/performance/cycle7-h5-booking-settings.test.mjs` (10), `tests/coach/c7-h5.mjs` (56: PARTS assoc, 1280 and 390, twice), `this-week-booked.test.mjs`) |
| B124 | A per-session engagement saves with no invoicing; the client never sees the price | engagement form | built (cycle 7, h4; the second half confirmed in cycle 26 close: "£175 for 60 minutes, invoiced after the session." on the confirm step, none when an organisation funds; `c7-h4-booking-money`, `c26-booking` part M; walked by Samir; at 390 the line can sit below a long grid, For Claude) |
| B125 | The client menu has no My coaching | client menu | built (cycle 7, h4: My coaching after Home for a coached client; Upcoming's link reads My coaching; suite C) |
| C7-T1 | A question with a term's ⓘ ran off a 390px phone (First check-in and Monthly review: strength training, drink in a week, heavy drinking) | client tools | built (cycle 7, h9): keepWords titleWithAside/endWithIcon and TermInfo hold only the icon to its word; persona-reviews C7-T1 |
| C7-T2 | The open weekly debrief unreachable from Home before 12:00 or in another time zone | Home | built (cycle 7, h9): What needs you "Your weekly debrief · Open until …"; home-cards test, persona-reviews C7-T2 |
| C7-T10 | Monthly review's "What will you do first, and when?" had no way to pick when | Monthly review | built (cycle 22 tools: the day is required once a step is written, Today, Tomorrow, Next Monday or Another day; skipping the whole question makes no to-do; `cycle8-tools.test`, `persona-reviews` 64/0; walked p01, p05, p13 at both sizes) |
| C7-T3 to T16 | Persona findings in PERSONAS-cycle7.md not fixed (late debrief's Monday, time labels, coach unnamed in check-ins and guest tools, two next-step asks, guest end pages, email retyped, long questions, progress floor, numbers step, exclamation) | debrief, check-ins, guest tools | built (cycle 22 tools and guest: T3 late debrief, T4 labels from walked medians, T5 coach named, T6 guest script and Copy script, T8 one next-step ask, T11 coach for guests, T12 masked email and pasted code, T13 the past month said once, T14 no progress floor, T15 tap a day, T16 no "!"; §3.12 the Health Check link says ~15 minutes and that you can stop and come back; `cycle8-tools.test` 9/9, `tool-time-labels.test` 3/3, `no-exclamation.test` 2/2, `guest-cycle8.test` 9/9, `persona-reviews` 64/0, `cycle8-guest` 59/0 and 37/0; PERSONAS-cycle8-tools.md, 24 walks) |
| B132 | Every saved Emotional wash is "Your wash" | Emotional wash | built (c7 h6: by day, time when two share a day; emotional-wash.test, h6-tools wash) |
| B133 | The Time audit has no commit step | Time audit | built (c7 h6: how, day picked, Add to my to-dos; c7-h6-tools.test, h6-tools audit) |
| B134 | Feedback and the Time audit open a "Name this…" panel, "My decisions" vs My plans | tools | built (c7 h6: named from answers, no panel; c7-h6-tools.test, h6-tools, r3/h9 suites) |
| B136 | The partner agreement promises the owner the PDF by email; the owner is told in the portal only | legal | built (cycle 7, h4: the owner is emailed the signed PDF too, the portal note stays; `partner-agreement.test`, suite P through the stand-in's /__partner-agreement) |
| B137 | `rpc/business_facts` answers 401 for a signed-out guest making a PDF | guest PDF | built (cycle 7, h4: never asked while signed out; the footer's public facts; `c7-h4-booking-money.test`; no browser check of the guest PDF) |
| C6-1 | "Time, if it has one" still on coach to-dos and other places; StrategyInPlace's "Add my Strategy" (04:25: "Time", "Add a Strategy") | words | built (cycle 6, lead: "Add a Strategy" and "Time"; check-words fails the old forms; `words.test`, `cycle4-small.test`) |
| C6-2 | Invoice title says "Invoice refunded" while money is still owed | invoice page | built (cycle 7, h4: "Invoice part refunded" while owed; suite O) |
| C6-3 | cycle4-small b32: a lead's value "13,500" saved as 0, 500 or 3,500 (twice under load) | leads | built (c7 h6: typing before the late select-all wins; cycle5-money.test C6-3) |
| C6-4 | Answer boxes' 96px minimum cuts long labels ("120 minutes" in Book a call) | answer boxes | passed (already fixed by cycle 6's --choice-chars; c7 h6 adds the lasting check in c6-calendar-move book) |
| C6-5 | On a phone the Starts list opened from the panel's time runs under the panel's Save foot | calendar | built (c7 h6: TimePick showClear; c6-calendar-move time) |
| C6-6 | The floating Breathe button covers the month's last day (My coaching) and the Daily review row (no-plan Home) at 390 | Breathe | built (cycle 22 hf1b: the round button sits on its own band under 1024px, nothing scrolls under it; `tests/breathe/clear-of-content.mjs` 115/115 at 390 and 1280, twice; design check `breathe`) |
| C6-7 | 089's `my_portal_level` tells a client whose coach has sent nothing "includes the Executive plan" | plans | built (c7 h6: wording by agreement state, no migration; c7-h6-tools.test) |
| C6-8 | With no script the feedback summary has an empty band and Copy script stays the main button | feedback | built (c7 h6: no band, Edit main; h9-client b100) |
| C6-9 | Fixed periods offer "Add session pack" on the client page | client page | built (c7 h6: offersPack; c7-h6-tools.test) |
| C6-10 | The Strategies screen's sections show both an empty box and "Add a Strategy" | plan builder | built (c7 h6: ListRows addOpens; ipp/build-plan) |
| C6-11 | `cm-send-tool`'s clean-up check leaves 5 rows (on `next` before this cycle too) | tests | built (cycle 6, h12: cm-send-tool 35/35 at both sizes on the final code, its clean-up check included) |
| C6-12 | book-flows, week-flows, cal-breakit, coach screens.mjs, journeys, calm-rules not in the runner (edited, not run) | tests | partly (cycle 22: leads-flows and crm-breakit in the runner and clean; journeys, journeys-week and coach-screens still to split, C7-L9) |

## Cycle 7, h3 (NEXT.md 8 Dec 12:40 and 12:45)

| Id | Decision | Best tool | Pass test | Status |
|---|---|---|---|---|
| C7-1240-1 | Never the first word of something that isn't a person's name: a lead is named by its person's first name, else the organisation's whole name, else the whole title (leads, and the client record a lead becomes) | Pipedrive | `lead-who.test` (every sentence for the four kinds; the sweep: nothing in src takes a lead name's first word), c7-lead-edit K | built (h3; 138) |
| C7-1240-2 | The lead's title edited in place: tap, type, Enter or away saves, Escape puts it back, Saved with Undo | HubSpot | c7-lead-edit T | built (h3) |
| C7-1240-3 | A lead can be a person, an organisation or both; Add lead's Who? searches contacts and organisations, Add "…" as an organisation, Add a person (first, last, role); a role with no name says "name not known yet"; the title starts as the organisation with the role; a name added later switches the words to the first name | Pipedrive | `lead-who.test`, `138_…_test.sql`, c7-lead-edit W and E | built (h3; 138) |
| C7-1240-4 | One action shape on the lead page: Log a call; one row (Add note, Book a call, Send a tool, Send a quote, New agreement); More (Mark as won, Mark as cold, Booking link, Delete) | Pipedrive | c7-lead-edit A | built (h3) |
| C7-1240-5 | Tests for a person, an organisation, a role at an organisation and a one-word name at 390 and 1280 | — | `lead-who.test`, c7-lead-edit K at both sizes | built (h3) |
| C7-1245 | Click the thing to edit the thing on every record page | HubSpot, Notion, Todoist | `scripts/check-edit-in-place.mjs` (the build), `edit-in-place.test`, c7-lead-edit E and C | partly (h3: the lead's and the client's pages. Missing: session, invoice draft, to-do, organisation, contact, engagement, agreement draft, Settings rows and the client side) |

## Cycle 7 (8 Dec): NEXT.md 09:25 to 13:30, and what the cycle found

**Hotfixes (NEXT.md 13:00 and 13:30), from `main`, merged into `next`, not into main:**

| Id | Decision | Best tool | Pass test | Status |
|---|---|---|---|---|
| HF1 | An account made before go-live (2026-12-07 10:40 UTC) never sees "still being prepared"; a converted plan's newest version shows as the plan, with Start from my last plan; a brand-new client still sees the preparing page (13:00) | — | `tests/performance/existing-clients-hotfix.test.mjs` 10/10; `tests/hotfix/existing-clients.mjs` 61/61 at 1280 and 390 (suite `existing-clients`) | built (cycle 7 hf1; cycle 22 hf1b adds: the Breathe band, the preparing page's crosshair only, no "first" check-in for an account from before go-live, the old plan's status only where saved; `hotfix-existing-clients` 254a6db3, pushed, merged into next; `existing-clients` 79/79, `tests/breathe/clear-of-content.mjs` 115/115 twice; walked Mira, Callum, Juno, Odile, Grace, Rafael at 390 and 1280). Preview waits for a [preview] commit (HOTFIX-READY.md) |
| HF2 | The app's day runs 04:00 to 03:59 London (`getAppDay`, `addAppDays`, `app_day()`), every "today" site moved (docs/app-day-sites.md), a build guard, priorities to the next app day; 137 re-dates reviews saved 00:00 to 03:59 (13:30) | — | `tests/performance/app-day.test.mjs` 12/12 (TZ UTC and Chicago), `app-day-guard.test` 3/3, `tests/app-day/home.mjs` 31/31, `supabase/137_app_day_test.sql` | built (cycle 7 hf2; cycle 22 hf1b adds the Breathe band; `hotfix-app-day` 20b5715f, pushed, merged into next; `test:app-day` 31/31; walked Sam at 390 and 1280). Preview waits for a [preview] commit (HOTFIX-READY.md) |
| HF3 | Clients abroad: each person's own zone for the app day (Claude's challenge, 13:30) | — | — | waiting for Tim |

**Finances (10:20 item 2, 10:45, 11:05; FINANCES-CHECK.md):**

| Id | Decision | Best tool | Pass test | Status |
|---|---|---|---|---|
| F1045-1 | An empty forecast never alarms; says what's missing; expected income only from invoices and signed agreements | Float | `finance-will-i-run-short.test`; `tests/coach/h7-finances.mjs` 35+35 | built (h7) |
| F1045-4 | Cash flow chart labels never overlap (1280, 390) | Float | h7-finances | built (h7) |
| F1045-5 | "Below £X" once, on the first dipping month | Float | h7-finances | built (h7) |
| B126 | Money in and refunds apart ("£413 in · £800 refunded"), never a negative "so far" (also the sweep's row: Finances' "This month so far" went below zero after refunds; one row since cycle 32, NEXT.md 10 Dec 02:22 answer 13) | Stripe dashboard | h7-finances; unit | built (h7; h7-finances clean twice in cycle 32) |
| F1105-1 | Cash now: one starting figure with its date | Float | h7-finances | built (h7) |
| F1105-2 | Money expected: drafts, scheduled invoices, signed agreements' invoices to come ("secured") | Float | unit, hand-calculated | partly (h7: organisation season contracts not built, so not counted) |
| F1105-3 | Secured ahead on Overview and Cash flow | Float | h7-finances | built (h7) |
| F1105-4 | The calm warning and Close the gap's four ways | Float | h7-finances | built (h7) |
| F1105-5 | Business or Me per outgoing; profit counts Business only (146) | — | `146_…_test.sql`; unit | built (h7; migration 146) |
| F1105-6 | A one-off cost in a few taps, optional receipt | Float | h7-finances | partly (cycle 22 money: the quick add on Today and Overview is built, c8-money A 20/0 and 14/0; the persona walk by c01 or c04 is still to do); cycle 23 persona walk passed (c01 and c04, 390 and 1280, sweep-slice4-cycle23.md) |
| F1105-7 | Accountant export, Monzo CSV, bank connection, VAT on outgoings | — | — | Later (11:05 item 7) |
| FC | FINANCES-CHECK.md's other Partly and No rows | FreeAgent, Float | — | Later (pause, 9 Dec) (to do (each in FINANCES-CHECK.md, Need or Later proposed)) |

**Organisation contracts and currencies (11:25, 11:30, 11:35):**

| Id | Decision | Best tool | Pass test | Status |
|---|---|---|---|---|
| C7-1125-1 | New organisation contract: season dates, hourly rate (pro rata), currency and fixed rate, instalments, planned sessions by kind; paste or upload the spreadsheet, weekday mismatches flagged | Harvest, Stripe | 11:25 item 7's tests | to do |
| C7-1125-2 | Add client › "Part of an organisation's contract": that person's planned sessions draw down; booking link books against it, in their zone | Harvest | 11:25 item 7 | to do |
| C7-1125-3 | Group sessions counted once against the contract | Harvest | 11:25 item 7 | to do |
| C7-1125-4 | The contract's page: used, booked, left; instalments; Book the rest | Harvest | 11:25 item 7 | to do |
| C7-1125-5 | Calm nudges on Today and Needs you; going over asks first | Harvest | 11:25 item 7 | to do |
| C7-1125-6 | Unsent instalments of a signed contract count as secured in Finances | Float | 11:25 item 7 | to do |
| C7-1125-7 | 30 organisation-contract scenarios in Add client's set, 20 in invoicing's | — | `npm run test:scenarios` | to do |
| C7-1130 | 1 to 3 instalments a year in any proportions, "The rest", raise early in one tap; any currency (11:35 corrects 11:30) | Stripe Invoicing | 11:30's tests | to do |
| C7-1135-1 | Currency picker on every invoice, instalment and draft: last used first, the usual six, Search all currencies | Stripe Invoicing | 11:35 item 6 | partly (SC1: 15 currencies; SP-3: all of Stripe's) |
| C7-1135-2 | Amount from another currency: the contract's fixed rate, today's rate with source and time, or typed; rate saved | Stripe | 11:35 item 6 | to do |
| C7-1135-3 | Each contract keeps its price currency; invoices show both ("US$3,246.25 (£2,450 at 1.325)") | Harvest | 11:35 item 6 | to do |
| C7-1135-4 | Finances counts every invoice at its pound value (settled amount, else the rate used, "expected") | Float | 11:35 item 6 | to do |
| C7-1135-5 | One Stripe customer can take several currencies (STRIPE-PARITY.md: yes, quoted; credit balance per currency) | Stripe | proof in the real-world run | answered (h8); proof waits for the real-world run |

**Every Stripe invoicing option (11:45; STRIPE-PARITY.md, from the spec at 2024-06-20 and 17 docs pages):**

| Id | What | Best tool | Pass test | Status |
|---|---|---|---|---|
| SP-1 | Send the payer's billing address (organisation record, client's address) to the Stripe customer, so Stripe's PDF and page show Bill to as the portal's does | Stripe Invoicing | Stripe test mode: the customer's `address` equals the organisation's. Stripe's PDF shows it. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-2 | Several To and CC addresses for invoice emails, the organisation's included (Stripe's "Emails to CC") | Stripe Invoicing | Invoice email to an organisation with two To and one CC, each received. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-3 | Every currency Stripe invoices in, searchable after the usual six (with SC1 and 11:35 item 1); `currency_ok()` widened | Stripe Invoicing | A ZAR and a MXN invoice drafted and sent in test mode. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-4 | A line's supply date or period (invoiceitems `period`), picked | Stripe Invoicing | The period shows on Stripe's PDF line. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Later (for Claude to accept)") |
| SP-5 | Saved products and prices: lines picked from the coach's packages and prices (Stripe `price`), never retyped | Stripe Invoicing | A line picked from a saved price; Stripe's item names that price. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-6 | Discounts: per line and per invoice, by % or amount, as Stripe coupons; the 5% up front shown as a discount line on Stripe's invoice | Stripe Invoicing | Stripe's invoice shows the discount line and the right total. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-7 | Tax: tax rates or Stripe Tax, the account's tax ID, tax display, switched on with Settings' VAT registered | Stripe Invoicing | A 20% VAT invoice in test mode. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Later (Need on VAT registration) (for Claude to accept)") |
| SP-8 | The client's or organisation's tax ID (VAT number) on the invoice header | Stripe Invoicing | `tax_ids` on the customer, shown on Stripe's PDF. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need for organisations (for Claude to accept)") |
| SP-9 | Memo on every invoice kind (instalments and organisations too), editable after Send (Stripe's Edit memo) | Stripe Invoicing | An instalment's memo on Stripe's page; edited after finalising. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-10 | Footer on New invoice too, and an account default footer (company number, VAT number) from Settings › Business | Stripe Invoicing | Stripe's PDF footer carries the company number. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-11 | The supplier number and their reference as Stripe custom fields (up to 4 with the PO), so Stripe's PDF matches the portal's | Stripe Invoicing | All three in `custom_fields` on Stripe's invoice. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-12 | An invoice date other than today (`effective_at`), picked | Stripe Invoicing | Stripe's PDF shows the picked date. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Later (for Claude to accept)") |
| SP-13 | Payment terms: any number of days or an exact due date, picked (the usual three first) | Stripe Invoicing | A net 45 and an exact date invoice in test mode. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-14 | Delivery: charge a saved card or Direct Debit now (`/pay` with `payment_method`), and the Bacs switch | Stripe Invoicing | A card on file charged in test mode. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (with Tim's Direct Debit decision) (for Claude to accept)") |
| SP-15 | Payment methods per invoice under More options (card, bank transfer in each currency Stripe allows, € with the payer's country, Bacs, SEPA and ACH Debit, PayPal where on) | Stripe Invoicing | A €, bank-transfer-only invoice shows SEPA transfer details. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-16 | Reminders before and on the due date as well as after, as Stripe's one-off reminders | Stripe Invoicing | A reminder drafted 3 days before due. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-17 | Organisation bank transfer details in the invoice's own currency (funding instructions for USD and EUR, not only GBP) | Stripe Invoicing | A US$ organisation invoice's email shows US bank details. | partly (cycle 22 money: an organisation's bank details in the invoice's own currency on the stand-in, US routing number and SWIFT, IBAN and BIC; `sp17-org-bank-currency.test` 6/6 against Stripe's documented shapes; a check in Stripe test mode is on Tim's list) |
| SP-18 | Preview before Send for every invoice kind: the PDF and the email (and Stripe's page after finalising, before emailing) | Stripe Invoicing | A one-off's preview equals the sent PDF and email byte for byte. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-19 | The payer's language (`preferred_locales`) | Stripe Invoicing | Stripe's PDF in French for a Canadian organisation. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Later (for Claude to accept)") |
| SP-20 | One PDF: the portal's PDF and Stripe's PDF say the same things, or the portal sends Stripe's PDF (decide; 11:45 point 2) | Stripe Invoicing | The 20 side-by-side invoices of 11:45 step 3 match. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-21 | The payment link never expires on the client: refresh `hosted_invoice_url` before Copy link, before each reminder and from one-click links | Stripe Invoicing | An invoice 40 days past due: Copy link and the reminder open a live page. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-22 | Duplicate an invoice (all but credit notes) | Stripe Invoicing | Duplicate gives a draft with the same lines, currency, terms and fields. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-23 | Edit a sent invoice: a revision (`from_invoice`) where Stripe allows, the old one voided, with the client told | Stripe Invoicing | A sent one-off revised; Stripe shows the old version voided. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-24 | Mark uncollectible (write off), and its undo by settling | Stripe Invoicing | `mark_uncollectible` in test mode; Finances counts it as written off. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-25 | Credit notes as Stripe: by line quantity or amount, to the customer's credit balance (`credit_amount`), dated, and void a credit note | Stripe Invoicing | A credit to balance used on the next invoice in the same currency. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-26 | Send on a chosen day by itself (scheduled finalisation): needs a move to an API version with `automatically_finalizes_at` (basil or later), or the portal's own scheduled send | Stripe Invoicing | A draft scheduled for tomorrow is sent by itself. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (version decision for Claude) (for Claude to accept)") |
| SP-27 | PDF page size A4 for Stripe's own PDF (`rendering[pdf][page_size]` or the account default) | Stripe Invoicing | Stripe's PDF for a UK client is A4. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (for Claude to accept)") |
| SP-28 | The Dashboard walk in test mode: screenshots of every option and setting, checked against this file | Stripe Dashboard | This file updated with each screenshot. | Later (pause, 9 Dec; NEXT.md 10 Dec 02:22 answer 13: neither 20:22 nor 23:22 ordered it; was "proposed Need (interactive session) (for Claude to accept)") |

**Real-world proof (09:50) and the test project's migrations:**

| Id | What | Status |
|---|---|---|
| RW1 | `TEST-MIGRATIONS-2026-12-08.sql`: 098 to 146 with their tests (h8's generator; 098 to 136 proven as one bundle on the stand-in by h8; 137, 138, 140, 142 and 146 added by the lead after the merge, each proven alone on the stand-in) | built, waiting for Tim to run it |
| RW2 | The real-world run on the hosted test project (09:50) | waiting: the loop's own prompt forbids anything hosted, so it needs an interactive session or a changed loop prompt (For Claude) |

**Sweep slice 2 (sweep-slice2-cycle7.md: 20 Right, 6 Clunky, 1 Wrong, C8 live only; C54 Clunky) and the test people (PERSONAS-cycle7.md):**

| Id | Bug | Where | Status |
|---|---|---|---|
| C56 | A saved recovery code from the first set shown is refused on a new device: a proved lockout (item 69; scored Wrong) | sign-in | built (cycle 22 c56, migration 151: one waiting set, the same in every tab and after a reload, Keep my old codes; `c56-codes` 20/20 at 1280 and 390, twice; 151's SQL test; walked c01 and an invited associate at both sizes). Live risk read from main's code: HOTFIX-READY.md |
| B138 | The invite page talks to an invited coach as a client. | see sweep-slice2-cycle7.md | built (cycle 22 c56: "<owner> has added you as a coach."; c54-invite-coach 17/17 at each size, c56-codes) |
| B139 | After Set my password, an invited coach lands on the client portal's Home. | see sweep-slice2-cycle7.md | built (cycle 22 c56: Set my password and Google go straight to the authenticator set-up; c54-invite-coach I3) |
| B140 | The owner can't see whether an invited coach has set up, and can't resend the invite. | see sweep-slice2-cycle7.md | built (cycle 22 c56: "invited Tue 8 Dec, not set up yet" or "set up …", Send the invite again; c56-codes N1, N5) |
| B141 | The agreement builder fills a session's price with a monthly package's price, in the wrong currency. | see sweep-slice2-cycle7.md | partly (cycle 30 agree: a per-session price never takes a monthly package's fee; pre-filling from the last invoice is For Claude; not walked) |
| B142 | The Sent page shows a per-session agreement as "/month", and the check shows a 1:1 rate. | see sweep-slice2-cycle7.md | partly (cycle 30 agree: Sent shows "/session"; the check's 1:1 "(your £780)" before the rate loads still there, `questions.js:607`) |
| B143 | A package chosen after a per-session start keeps "invoiced after each session". | see sweep-slice2-cycle7.md | built and walked (cycle 33 r2walk: c04 Chicago twice and c01, 390 and 1280, 12/12; rule 13 met) |
| B144 | "Send it again" on an agreement invoice is offered, then refused, and there's no other way to chase. | see sweep-slice2-cycle7.md | partly (cycle 23 persona walk: Send a reminder now works (B212 test-side fix); B216 and B217 fixed later in cycle 23 by wrong and the lead, the walk to repeat) |
| B145 | (polish) The client page's line drops the article. | see sweep-slice2-cycle7.md | Later (pause, 9 Dec) (to do) |
| B146 | A workshop's confirmation promises a calendar invite that isn't there. | see sweep-slice2-cycle7.md | built (cycle 23: persona walk passed as c01 and c04 at 390 and 1280, sweep-slice4-cycle23.md: one email per registrant in their own zone, the .ics with the no-reply organiser, Google and Outlook links) |
| B147 | Leads can't be merged on a phone. | see sweep-slice2-cycle7.md | built (cycle 22 coacha: Merge with… in the touch More menu; c8-coacha merge) |
| B148 | (polish, b) Missing exchange rates stop Sign and send with "Check your connection". | see sweep-slice2-cycle7.md | partly (cycle 22 money, 149: never blocks, the last saved rate with its day or a typed one, source kept; `coach-builder.test` 17/17; no browser test of the rate box yet) |
| B149 | "Held before invoicing started … with no invoice" is untrue when the paid invoices aren't linked to sessions. (b, wording) | see sweep-slice2-cycle7.md | partly (cycle 22 money: "with no invoice linked to them" beside the same months' settled invoices; b12-invoiced-from 37/0; persona walk to do); cycle 23 persona walk passed (c01 and c04, 390 and 1280, sweep-slice4-cycle23.md) |
| B150 | Today's session panel offers Join on Zoom for a session that ended hours ago, and no Write it up. | see sweep-slice2-cycle7.md | built (cycle 22 coacha: after the end, Write it up replaces Join on Zoom; c8-coacha write) |
| B151 | Void and refund words (polish). | see sweep-slice2-cycle7.md | Later (pause, 9 Dec) (to do) |
| B152 | The second time zone reads differently in Settings and on the calendar (polish). | see sweep-slice2-cycle7.md | built (cycle 22 coacha: Settings shows the second zone the calendar uses; c8-coacha zones) |
| B153 | Plan my day's Your day shows an organisation twice ("Harbour Rowing · Harbour Rowing") for Elena's session (polish). | see sweep-slice2-cycle7.md | built (cycle 22 coacha: `onceEach`; flows day-plan 268/0) |
| B154 | No way back into Plan my day after Start my day (polish, for Claude). | see sweep-slice2-cycle7.md | built (cycle 27 client: "Plan my day again" on coach Today, today's picks kept; `c27-client`, c01 and c04) |
| B155 | A client whose sessions a running organisation agreement already funds can be billed per session to the same organisation, with no warning. (b) | see sweep-slice2-cycle7.md | partly (cycle 22 money: "Covered by CLARITY-AG-…", the warning before billing anyway; c8-money D; persona walk to do); cycle 23 persona walk passed (c01 and c04, 390 and 1280, sweep-slice4-cycle23.md) |
| B156 | B20 came back: the coach's own Mark as settled is shown as the client settling. | see sweep-slice2-cycle7.md | to do |
| B157 | The coach code page asks for `coach_first_screen_lean` before the code, and fills the error log. | see sweep-slice2-cycle7.md | built (cycle 22 c56: nothing asked before aal2; `b157-early-screen.test` 2/2) |
| B158 | Client Details shows Tags with "Add", then a second unlabelled "+ Add" under it (polish). | see sweep-slice2-cycle7.md | built (cycle 22 coacha: "Add a field"; c8-coacha.test) |
| B159 | The recovery codes page has different buttons by how you reached it (polish, part of item 69). | see sweep-slice2-cycle7.md | built (cycle 22 c56: one shape however reached; c56-codes N3, N5) |
| B160 | On a phone, the offline notice covers a tool's top row. | see sweep-slice2-cycle7.md | built (cycle 22 guest: the offline notice sits above a tool's top row; cycle8-guest) |
| B161 | The Life balance review drops the first step for someone with no plan. | see sweep-slice2-cycle7.md | built (cycle 22 guest: the first step files on its day with no plan; cycle8-guest client) |
| B162 | The first step's Strategy is filled in with one that doesn't apply. | see sweep-slice2-cycle7.md | built (cycle 22 guest: nothing pre-filled, None of these, Add a Strategy in place; cycle8-guest, step-frame) |
| B163 | The Life balance results show the date twice. | see sweep-slice2-cycle7.md | built (cycle 22 guest: one score column for one check-in; guest-cycle8.test) |
| B164 | (b) The Life balance questions read wrong for some areas. | see sweep-slice2-cycle7.md | partly (cycle 22 guest: the ten drafted questions are in the code behind `AREA_QUESTIONS_APPROVED = false`, waiting for Claude's approval; REPORT For Claude) |
| B165 | (b) Switching from Pro to Executive promises a full refund within 14 days. | see sweep-slice2-cycle7.md | partly (cycle 22 money: "You'll pay the difference for the rest of this month today."; plan-offer 217/0; persona walk to do); cycle 23 persona walk passed (c01 and c04, 390 and 1280, sweep-slice4-cycle23.md) |
| B166 | A guest's next step doesn't reach the new account's week. | see sweep-slice2-cycle7.md | built (cycle 22 guest, 150: each next step filed on claim, "Your next step is on today's list."; 150's SQL test, cycle8-guest) |
| B167 | (polish) The Mission is saved two ways. | see sweep-slice2-cycle7.md | Later (after the pause) (to do) |
| B168 | (polish) "How do you want to be today?" cuts a long answer with no notice. | see sweep-slice2-cycle7.md | built (cycle 22 tools: "That's as much as this box holds, so a few words is enough."; persona-reviews) |
| B169 | (polish) The wind down's first screen has stray parts. | see sweep-slice2-cycle7.md | built (cycle 23 fixl: the eye beside the question, "Why write it down" behind the ⓘ, one unnumbered box; `winddown-first` 14/0; walked by the standing client at both sizes, twice) |
| B170 | (coach side, outside this run) Send a tool disappears from Leads once one tool is sent. | see sweep-slice2-cycle7.md | built (cycle 22 coacha: Send a tool stays after the first send; c8-coacha sent) |
| B171 | (polish) A finished debrief still offers Finish my debrief. | see sweep-slice2-cycle7.md | built (cycle 22 tools: a finished debrief offers Save my edit; persona-reviews) |
| C7-SW | Sweep slice 2 re-walked, C54's invite route in the stand-in (`standin-auth`, `c54-invite-coach`) | lane 2 | done (h10) |
| M30 | Per-session engagement end to end (B124, B125 fixed) | lane 2 | re-walked: Right (h4, six walks, c01, c04, p08, p13, p15) |

**Lane 2's findings in cycle 7 (the suites C6-12 put in the runner, and the fast subset):**

| Id | Bug | Where | Status |
|---|---|---|---|
| C7-L1 | Home's four starting steps and the menu say "Performance Sprint 1" (M2's label); calm-rules fails a numbered Performance Sprint | Home, menu | built (cycle 22 tools: "Your first Performance Sprint" on Home's first steps; calm-rules menu and tools clean) |
| C7-L2 | calm-rules: sprint-review pages and the Emotional wash summary don't open within 20 seconds at 1280 | calm-rules daily, tools | passed (cycle 22 lane2: a stale fixture; calm-rules daily+reviews+account 1848/0) |
| C7-L3 | calm-rules build-working-days opens on "What will you do first, and when?" not "Which days do you work?" (Your first sprint on one screen, cycle 6) | calm-rules | passed (cycle 22 lane2: the test follows Your first sprint; calm-rules clean) |
| C7-L4 | calm-rules health-check and chevrons: serve-build doesn't serve /health-check/*; a guided tool's Back not found | tests | passed (cycle 22 lane2: hc-shared let the runner's 127.0.0.1 through; topBackOff; calm-rules health-check 1396/0, chevrons 109/0) |
| C7-L5 | calm-rules peak-add 390 dark: a toast covers the eye's "Only you can see this." | Peak moments | passed (cycle 22 lane2: the check now raises the app's own toast, which sits clear of the eye; shots in cycle8-shots/lane2) |
| C7-L6 | cal-breakit: the guest form's "Your email", the Starts box in some panels, offline calendar rows, the Los Angeles and Chicago columns, right-to-left titles | calendar | partly (cycle 22 lane2 and fixc: the stale parts fixed, one real bug fixed (a ticked second zone is saved as the coach's choice, `zoneMenuSaves`, t4-m41.test); 4 older layout failures left at twice the text size, rows C22-L1 to C22-L4) |
| C7-L7 | week-flows poll+open+link: Open for calls' 15-minute gap gives no time; the public booked page shows the brand only | booking | passed (cycle 22 fixl: a seeded day already at its 5-call limit, and a case-sensitive title read; week-flows poll+open+link 101/0) |
| C7-L8 | invoicing-0053 (part refund, CAD, several lines) once sent its credit note email to another scenario's organisation under load; passes alone | scenarios | watch (likely the driver's sent-file read across workers) |
| C7-L9 | journeys, journeys-week and coach-screens (ui.mjs) need rewriting or splitting before they can run (h6) | tests | Later (pause, 9 Dec) (to do (test-side; not reached in cycle 23 either)) |

## Cycle 22 (9 Dec; cycle 8's helpers finished after the weekly limit): NEXT.md 9 Dec 00:22, 8 Dec 19:24, 17:22, 16:40, 15:22 and 14:22

All built rows below are on `next`, with their lasting tests passing on the merged code. "Persona walk to do" means the job was walked by its suite as the owner at 390 and 1280, but not yet by the test people (rule 13), so the row stays "partly".

| Id | What | Best tool | Pass test | Status |
|---|---|---|---|---|
| HF-FATHOM | Hotfix 3 (16:40): a Fathom summary with no session is never a dead end. It matches by session, calendar guests, attendee email or a remembered match. "Which client was it?" offers suggestions with why, every client and lead, Someone new, a held session, and "It wasn't a client call" with Undo. Today reads "Fathom sent 2 summaries that aren't matched to a client yet." (147) | Fathom, HubSpot | `fathom-match.test` 11/11; `tests/fathom/choose.mjs` 28/28 at 1280 and 390; `flow.mjs` 25/25; 147's SQL test | built (`hotfix-fathom-match` 01a893cf, pushed; merged into next; walked by c01 at both sizes, twice). Preview waits for a [preview] commit (HOTFIX-READY.md) |
| C22-TOAST | 14:22: no band across a card; the phone toast's room is the page's foot; `clarity-test-toast` only in `VITE_TEST_HOOKS=1` builds, with a build guard | — | `test-hooks.test` 4/4; `scripts/check-test-hooks.mjs` in the build; `toast-clear` all runs clean | built (needs Claude's look at the foot bar: For Claude) |
| C22-HF1-FIRST | An existing client is never asked for a "first" check-in (19:24 §4 hf1) | — | `existing-clients-hotfix.test`; `existing-clients` 79/79 | built |
| C22-HF1-STATUS | The read-only old plan shows a status only where one was saved (19:24 §4 hf1) | — | `earlier-plan.test`; `existing-clients` | built |
| C22-KEYS | Calendar arrow keys: moves add up and are asked once, after about a second or on Enter (14:22 §2) | Google Calendar | `c6-calendar-move.test`; `c6-calendar-move` keys | built (coacha; walked c01, c04) |
| C22-HOLIDAYS | Country for holidays in Settings › Time zones (14:22 §2) | Google Calendar | `c8-coacha.test`; c8-coacha zones | built |
| C22-OTHER-TIMES | Working hours first; the rest under "Other times", greyed (14:22 §2) | Google Calendar | c8-coacha hours | built (grouped below rather than in time order: For Claude) |
| C22-HASH | An unmatched "#name" offers "Add list ‘name’" (14:22 §2) | Todoist | c8-coacha hash | built |
| C22-TIME-CHIP | The Time chip, Todoist's way (14:22 §2) | Todoist | `c8-coacha.test`; persona-cycle6 | built (on touch every chosen row keeps "Time": For Claude) |
| C22-WORDS-1422 | "Call Tim on …." has one full stop and a check fails ".."; the per-session hint (14:22 §6) | — | `check-words.mjs`; `c8-coacha.test` | built |
| C22-SYDNEY | A client books in their own zone and every free time shows (19:24 §4 h4) | Calendly | c8-coacha sydney | built (public pages keep "Show early and late times": For Claude) |
| C22-WAITS | Make their agreement while Funded by waits: "Waiting for Alex to add ‘…’", opens by itself, Needs you row (14:22 §2 h1) | HubSpot | `c8-agreement-waits-ongoing.test` 10/10; c6-addclient 119/0 | partly (cycle 23 persona walk: the owner's Needs you never says an agreement waits on the organisation, B220, `NeedsYou.jsx:101`) |
| C22-ONGOING | Ongoing is rolling with 30 days' notice and a minimum term pick (14:22 §2 h5) | — | `c8-agreement-waits-ongoing.test` | partly (the clause wording waits for Claude's approval: For Claude) |
| C22-LEAD-SIGNS | New agreement from a lead keeps them a lead until they sign (148's trigger) | HubSpot deal stages | `c8-leads.test`; 148's SQL test; c8-coachb N | built (walked by suite as Alex at both sizes; persona walk to do); cycle 23 persona walk passed (c01 and c04, 390 and 1280, sweep-slice4-cycle23.md) |
| C22-B44-PICKERS | The hidden quote record never shows in pickers | — | `c8-b44-pickers.test` 6/6; b44-lead-quote 32/0 | built |
| C22-WORKSHOP-ARCHIVE | A past workshop with attendees is archived, not deleted | — | `c8-workshop-archive.test` 7/7; workshops-c6 X6 | built |
| C22-ORG-PICK | Typed "Organisation" names become a pick with "Add ‘…’" | HubSpot, Pipedrive | `c8-leads.test`; c8-coachb G; crm-breakit 100/0 | built |
| C22-STRATEGIES-ADD | The long Strategies screen: an "Add a Strategy for …" row per section, the Objective's name 16px | Todoist | `c8-strategies-add.test` 3/3; ipp-build-plan 106/0 and 108/0 | built |
| C22-WHO-CONTACT | A person added in a lead's Who? becomes a contact (19:24 §4 h3) | Pipedrive | `c8-leads.test`; c8-coachb P; leads-flows 99/0 | built |
| C22-UNDO-LEAD | Undo of a lead's deletion puts everything back, to-dos' link and bookings included (148) | — | `c8-leads.test`; c8-coachb U | built |
| C22-SECURED-CAP | Secured ahead over 12 months reads "12 months or more" (19:24 §3) | Float | `finance-will-i-run-short.test` 10/10; c8-money B | partly (persona walk to do); cycle 23 persona walk passed (c01 and c04, 390 and 1280, sweep-slice4-cycle23.md) |
| C22-ONE-OFF-GROUP | A new one-off cost starts in the last group used, the first unpicked (19:24 §4 h7) | Float | `finance-cashflow.test`; c8-money A | partly (persona walk to do); cycle 23 persona walk passed (c01 and c04, 390 and 1280, sweep-slice4-cycle23.md) |
| C22-PRO-RATA | A 90-minute session is pro rata by default; a set price wins (149) | — | `c8-money-prices.test` 12/12; c8-money C; c7-h4 42/0 and 28/0 | partly (persona walk to do); cycle 23 persona walk passed (c01 and c04, 390 and 1280, sweep-slice4-cycle23.md) |
| C22-M30 | The currency beside the price as "US$ · Edit", repeated in the summary; Edit opens the list itself (cycle 22 lead) | Stripe | c8-money C (one-press check) | partly (persona walk to do; Add client steps, see the report); cycle 23 persona walk passed (c01 and c04, 390 and 1280, sweep-slice4-cycle23.md) |
| C22-FORECAST | With a balance and nothing signed coming in, the forecast warns: "Nothing signed is expected in yet" (15:22 §2) | Float | `finance-will-i-run-short.test`; h7-finances 35/0 at each size | partly (cycle 23 persona walk: the warning can't be reached on Alex's practice, which has signed money coming in; needs a seed with nothing signed) |
| C22-L1 | cal-breakit at twice the text size: the poll page's "As Mia sees it" switch runs off the side, never becoming rows (`PollPage.jsx:74`) | — | cal-breakit midnight+repeat+odd | built (cycle 23 fixl: the switch measures its fit and becomes rows; cal-breakit [midnight+repeat+odd] 349/4 → 353/0; walked by the owner at 2× text, 400px) |
| C22-L2 | cal-breakit at twice the text size: Book a call's panel has 2 controls cut off | — | cal-breakit | built (cycle 23 fixl: Book a call's Where? fits or becomes rows; cal-breakit 353/0) |
| C22-L3 | cal-breakit at twice the text size: the public booking page has 1 control cut off | — | cal-breakit | built (cycle 23 fixl: the free-times month bar wraps; cal-breakit 353/0) |
| C22-L4 | cal-breakit at twice the text size: a single-use link page has 1 control cut off | — | cal-breakit | built (cycle 23 fixl: as L3; cal-breakit 353/0) |
| C22-FG1 | A guest's Create my free account doesn't fill the first name the coach typed (`guest_open` would return it) | — | — | built (cycle 23 fixl, migration 154: `guest_open` returns the first name; the sign-up is filled from router state; cycle8-guest account 8/0 at each size, guest 61/0; `fixl-c23.test`; walked by Priyanka at 390 and 1280, twice) |
| C22-HC-EMAIL | The Health Check's "Email my link" says nothing on a preview (the server sends nothing there) | — | — | built (cycle 23 fixl: "Nothing is sent from a preview."; `hc-keep` 84/0; wording waits for approval) |
| C22-PREVIEWS | NEXT.md 19:24 §1: the cycle prompt allows hotfix previews, the proof run on test and read-only counts on test | — | — | waiting for Tim (the edit was refused by Claude Code's permission check; Tim edits clarity-cycle-prompt.md) |
| C22-LIMIT | NEXT.md 9 Dec 00:22 items 2 and 3: in-progress lines after each hand-back; the loop waits for the limit's reset (LIMIT-HIT.md) | — | `bash -n`; the reset parser checked on "resets 12am (Europe/London)" | built (clarity-loop.sh, swapped in between runs) |

### Sweep slice 3 (cycle 22; sweep-slice3-cycle8.md): new bugs
| Id | What | Area | Status |
|---|---|---|---|
| B172 | Add client's Done with the price empty puts its mistake line below the fold, so Done seems to do nothing | Add client | built (cycle 23 kinds: the mistake line scrolled into view and its box focused, `bringProblemIntoView`; `kinds-152` part F 53/53; walked by c01 at 390 and 1280) |
| B173 | (b) Instalments ask "Price of a session" and never show the total or each instalment | agreements | to do (b) |
| B174 | (b) A sent agreement has no Withdraw and no "Send a reminder now" | agreements | partly (cycle 25 agree: Send a reminder now and Withdraw this agreement, each with one check; `b174-withdraw-remind.test` 4/4, `c25-sent-agreement` 15 at each size; walked by the seed's people in scripted checks, persona walk to do; withdraw sends no email: For Claude) |
| B175 | Add to your contacts takes a name only, and the person just added stays hidden until due | Contacts | built (cycle 23 bugs: Email, Phone, Organisation picked or made; the record opens after Add; `coach-network.test` 36/36, `b175-contacts` 5/5 at each size; walked by c01 twice at each size) |
| B176 | The organisation page has duplicate agreement cards, says billing contact "Not added yet" despite a Buyer, and doesn't set the time zone from the city | organisations | built (cycle 23 bugs: one "Agreements and proposals" card, Use the Buyer as billing contact, the city's time zone; `org-facts-b176.test` 4/4, `b176-org` 8/8 at each size; walked by c01 twice at each size) |
| B177 | (b) A lead's next step with a day and time isn't on Calendar, To-dos or Today | leads | partly (cycle 25 agree: a lead's dated next step is a linked coach to-do on To-dos, Today and the Calendar; `c25-lead-todos` 13 at each size; seed people only, persona walk to do; Month view's day list doesn't show it) |
| B178 | The leads export has no currency column, and its dates are display text with no year | leads | Later (pause, 9 Dec) (to do) |
| B179 | "How long was it?" is a one-part switch drawn as a black block, so 45 or 75 minutes can't be recorded (`SessionPage.jsx:396`) | sessions | built (cycle 25 kinds: one Length drop-down at every size, the engagement's lengths, 30 to 120 and Other… in 15-minute steps; `session-length-b179.test` 7/7, `c25-kinds` F; walked by c04 and c01; Book a call keeps its older control) |
| B180 | Clients shows no saved copy first; about 30 whole-table reads come first (`CoachApp.jsx:800`) | Clients | built (cycle 23 bugs: each coach page's own first screen while the visit is partial; new device on a slow line 21 s → 1.3 s; `b180-clients-timing` 3/3; walked by c01) |
| B181 | An organisation made during Add client reads as having no agreement, is saved in GBP for a USD engagement, and has no city | Add client | built (cycle 23 kinds: an organisation made in place takes the client's city and country and a billing profile in the engagement's currency; its card names coaching without an agreement; `kinds-152` E; walked by c01 and c04) |
| B182 | Close the day's "Tomorrow at a glance" says nothing is booked straight after 9 to-dos moved there; nothing shows the day is closed | Today | built (cycle 23 bugs: untimed to-dos counted with their estimate, "Day closed at 18:04." with Reopen; `close-day-glance-b182.test` 4/4, flows:day-week 151/151; walked by c01) |
| B183 | (b) The quote's figure isn't the signed figure (£17,480 quoted, £16,606 up front signed with no question): M58 Wrong | agreements | partly (cycle 25 agree: "How you'd like to settle", in full or monthly, picked, the same figure on quote, Main points and first invoice; `quote-pay-choice.test` 6/6, `c25-quote-pay` 19 at each size; seed people only; nothing pre-picked and the quote PDF shows up front only: For Claude) |
| B184 | Home reads "6 one-to-ones helds" (`countNoun`, `dayReview.js:137`) | Home | partly (cycle 23 bugs: "6 one-to-ones held", `count-noun-b184.test` 4/4 over every persona's count habits; a client persona walk is still to do) |
| B185 | The Team check saves the commitment's day and time but makes no to-do, then offers a blank Add to-do (`TeamCheckTool.jsx:323-345`) | Team check | partly (cycle 23 bugs: the commit is one to-do through useCommitTodo, Edit edits it, Done; `team-check-commit-b185.test` 37/37, `team-check` 146/146 at 1440 and 400; a client persona walk is still to do) |
| B186 | The unseen-characters filter strips the zero-width joiner (🏃‍♂️ splits), in JS and the database (needs a migration) | everywhere | Later (pause, 9 Dec) (to do) |
| B187 | (test) `journal-two-tabs.mjs` uses the calendar date, not the app's day | tests | built (cycle 23 fixl: getAppDay; `journal-two-tabs` 12/0 in the runner) |
| B188 | `poll_page` falls back to the coach's zone, so a Chicago visitor sees UK times; the confirmed page has no zone choice (needs a migration) | booking | built (cycle 23 fixl, migration 154: a poll opens in the person's zone, else the device's, never the coach's; the confirmed page has the zone choice; `poll-zone` 20/0; walked by Dorrit (Chicago) and Wendell (Tokyo device) at both sizes, twice) |

### Cycle 23: built
| Id | What | Best tool | Pass test | Scenario set | Status |
|---|---|---|---|---|---|
| C23-RETAINER | "A monthly retainer" as an engagement kind: sessions a month, length, a monthly price; Make their agreement opens the builder's retainer at its check (152) | HubSpot deal, Stripe subscription | `kinds-152.test` 9/9; `kinds-152` A 53/53 (5 runs) | AC | built (cycle 25 kinds: "Each month in advance" ticked, "At the end of each month" the other; each month drafted with no hand step; no retainer among Add client's "not drafted" failures; walked by c04 twice, c01 once) |
| C23-HOURS | "A block of hours": hours and an hourly rate, any way of invoicing, carried into the builder's block of hours (152) | Harvest | `kinds-152` B | AC | built (cycle 25 kinds: draw-down at the booked length when held, late cancels by the term, "12 of 20 hours left" on the client page and Clients, Needs you at 2 hours; Hourly rate or Price for the block; block invoiced up front, instalments or deposit only; `c25-kinds.test` 10/10, `c25-kinds` 53/53; walked by c04 twice and c01 once at both sizes) |
| C23-PROBONO | Pro bono is who pays, not a kind: any kind can be pro bono; never invoiced; an agreement with no money in it (152, terms funder 'none') | — | `kinds-152` C; `engagement-form.test`, `setup-carry.test` | AC | built (wording waits for approval) |
| C23-EXTRAS | Package plus extras: "They can buy extra sessions" on a set number of sessions, each extra invoiced after it's held, carried into the agreement | Stripe Invoicing | `kinds-152` D | AC, IN | built (cycle 25 kinds: the engagement's own currency in the note; on a fixed period only with a number of sessions a month; `c25-kinds` D; walked by c04 twice, c01 once) |
| C23-WORKSHOP | "A workshop" as an engagement: day, length up to 8 hours, place, package price; the builder's one-off piece of work | Luma, Stripe | `kinds-152` E | AC | built |
| C23-HF3-UNDO | 9 Dec 02:22 §3: "Matched to Dan by you" with Undo for 10 seconds; Today's list shows every match with its reason and Change; the session page's "From Fathom. Matched to X by you. Change" | Fathom, HubSpot | `fathom-choose` 33/33 at each size; `fathom-match.test` 11/11 | — | built (walked by c01) |
| C23-C56-TEST | 02:22 §3: the waiting set kept across a dropped tab and the app's update reload, as well as a reload and a second tab | Google, Apple | `c56-codes` 22/22 at each size | — | built |
| C23-B212 | (test side) the billing stand-in passes `anyTime`, as the route does | — | `invoice-chase.test` 5/5 | — | built |
| C23-RUNNER | fathom-choose, breathe-clear, poll-zone, winddown-first, journal-two-tabs, hc-keep, team-check, b175/b176/b180, walk-c01-c23 and kinds-152 in the runner | — | the runner | — | built |

### Sweep slice 4 (cycle 23; sweep-slice4-cycle23.md): new bugs
| Id | What | Area | Status |
|---|---|---|---|
| B189 | (b) Settings › Notifications and Quiet hours are saved and read by nothing (C25 Broken) | settings | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: the notification switches and quiet hours read (bell badge, toasts, the call reminder), On my phone hidden; `b189-alerts`; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B190 | Send a tool's "Email it to …" shows nothing when the server doesn't send (`SendTool.jsx:158`, the else-branch is commented out) | guests | built (cycle 23 lead: the line is code again, and the server's own words show when it gives them; `c23-lead-fixes.test` 4/4; no browser walk yet: partly) |
| B191 | The client reads "Paused from …" before the pause starts | agreements | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 23 lead: "Coaching pauses from … until …" before it starts, `pauseRowName`, `c23-lead-fixes.test`; persona walk to do) |
| B192 | (b) An organisation's email and address are asked twice and kept apart; the billing contact is typed | organisations | to do (b) |
| B193 | At 390 opening a time list drops the other box in its row below it | calendar | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: a time list never drops its neighbour in a row; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B194 | (b) No date-specific working or booking hours | hours | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: Add date-specific hours under each week in Working hours and Open for calls, read by booking (158); `c24-date-hours`; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B195 | The Engagement fold's rows open the edit form but show no Edit and no chevron | clients | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: the Engagement fold's rows show Edit and the chevron; `c24-setup`; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B196 | (b) Logging a give or an ask doesn't count as being in touch | network | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: a give or ask logged today counts as being in touch; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B197 | (b) A brand-new client shows "No consent to note health details" before signing anything | clients | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: nothing shows until an agreement records the choice; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B198 | **Add bank payment never suggests a client or organisation, so a payment never settles its invoice (M54 Wrong)** | money | built (cycle 25 money: part payments as Xero, "Part paid: £6,000 of £12,900, £6,900 still to pay", reminders ask what's left, more than owed asks where the rest goes or keeps credit; `c25-money.test`, `c25-money` 31/31 at each size, swapped 61/61; walked by c01 and c04 twice each) |
| B199 | **Plan my day: a carried-over to-do given a time is saved on yesterday (M61 Wrong)** | Daily plan | partly (cycle 25 small: a kept carried-over to-do keeps its old time unless cleared; `coach-day.test`, `c23-wrong` 47/47; scripted walk only) |
| B200 | (b) The coach's weekly review: "What would you change?" goes nowhere | coach review | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: the weekly review opens with last week's change and makes this week's a to-do for Monday; `c24-weekly-review`; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B201 | The weekly review's bare zeros ("Summaries sent 0") | coach review | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: no bare zeros in What got done; `c24-weekly-review`; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B202 | (b) Offer times by email is hidden in a fold and its email can't be booked from | booking | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: Offer times by email on the Calendar, one-tap booking links in the person's zone (158); `c24-offer-times`; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B203 | A refused pick when offering times says nothing | booking | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: a refused pick says why in one mistake line; `c24-offer-times`; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B204 | (b) A to-do reads "Overdue since Wed 9 Dec · Due today" | to-dos | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: "Planned … · Due today"; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B205 | A peak moment never shows in Home's Upcoming | Home | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: peak moments and flights in Home's Upcoming; `c24-upcoming`; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B206 | (b) Prepare for a difficult conversation and the After-action review keep the commit only from a summary link | client tools | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: Prepare for a difficult conversation and the After-action review make their to-do at the commit step; `c24-commits`; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B207 | Give difficult feedback's commit never becomes a to-do | client tools | built (cycle 23 wrong: the commit is one to-do through useCommitTodo, Edit moves the same one; `draft6-commit-todo.test` 9/9, `c23-wrong` feedback; walked by p07 at 1280 and p12 at 390, twice) |
| B208 | The feedback script keeps the first slot's capital ("I've noticed Two filings…") | client tools | partly (cycle 24 built it: the feedback script lower-cases an ordinary first word; `c24-feedback`; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B209 | The browser's Back in Give difficult feedback skips a screen | client tools | built: cycle 28 sweep slice 4 walked it end to end with two test people at 390 and 1280 (sweep-slice4-cycle28.md). Before: partly (cycle 24 built it: each screen of Give difficult feedback is a history entry; `c24-feedback`; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B210 | (b) A one-off cost has no currency (US$45 saved as £45) | money | partly (cycle 24 built it: a currency beside each one-off cost (159); checked in code in cycle 25; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B211 | Re-picking the same currency turns "US$ · Edit" into a full drop-down | Add client | partly (cycle 24 built it: re-picking the same currency keeps "US$ · Edit"; `c24-setup`; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B213 | (b) Cash flow's "Lowest point £99,334" beside "Cash now £23,947" | money | partly (cycle 24 built it: today counts in Lowest point; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B214 | (b) The earlier-sessions offer doesn't pair sessions with settled invoices near them | money | Later (pause, 9 Dec) (to do (b)) |
| B215 | A funder typed before organisations were records must be searched for and picked again | clients | partly (cycle 24 built it: one-tap "Link Harbour Rowing"; `c24-setup`; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B216 | Finances › Invoices offers no Send a reminder on a sent, not-yet-overdue invoice | invoices | built (cycle 23 wrong: a sent row in Finances › Invoices opens the reminder panel, with "Open Stripe’s page"; `c23-wrong` remind; walked by c01) |
| B217 | "None sent yetThe last one goes on …": two sentences run together, and "last" is wrong | invoices | partly (cycle 25 small: "None sent yet. The first goes on …" as 08:22 item 6 decided; unit test; `alerts-lane-screens` updated; persona walk to do) |
| B218 | (b) The workshop email says "for 150 minutes", not an end time; no Reply-To without "Email clients see" | workshops | partly (cycle 24 built it: the workshop email's end time in the reader's zone; Reply-To falls back to the sign-in email; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B219 | (b) "the rest of this year" for a yearly Pro member reads as the calendar year | plans | partly (cycle 24 built it: "for the rest of your plan's year"; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| B220 | The owner's Needs you never says an associate's agreement waits on the organisation (`NeedsYou.jsx:101`) | Needs you | built (cycle 23 wrong, migration 155: `coach_admin_clients()` answers `agreement_waits`; `155_..._test.sql`, `c23-wrong` waits; walked by c01) |
| B221 | (b) The waiting set-up's black button is worded as a status ("Waiting for Alex to add …") | Add client | partly (cycle 24 built it: the button reads Done with the waiting line above; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |

### Cycle 23: lane 2 findings
| Id | What | Area | Status |
|---|---|---|---|
| C23-L1 | invoicing-0048 (fast set): a sponsor's one-off New invoice now asks the currency (opened Currency, picked Pounds), 9 steps where the best tool takes 8; it passed in cycle 22. Find which of cycle 23's merges stopped the organisation's currency starting picked | invoices | partly (cycle 24 built it: a sponsor's one-off invoice starts in the organisation's currency; cycle 24 ended on a network error before its report, so its run-through record is lost; its suites rerun in cycle 25 lane 2; a persona walk is still to do) |
| C23-L2 | fathom-choose depended on the hour (a seed call within 2 hours of the "two Sams" delivery matched it by session): the test now clears the seed's calls in its window | tests | built (33/33 at each size on the final code) |
| C23-L3 | coach-screens still runs past 10 minutes a part, and its "Add rows drop a and an" check is older than 27 Nov's "Add a to-do" (C7-L9) | tests | Later (pause, 9 Dec) (to do (test-side)) |


### Cycle 24 (9 Dec, 08:13 to 09:56; ended on a network error before its report): other work merged into `next`
Cycle 24 had no report, so none of its rows has a recorded run-through: each is "partly" until a persona walk. Its suites rerun in cycle 25's lane 2 (REPORT-cycle-25.md).
| Id | What | Area | Status |
|---|---|---|---|
| C24-SETUP | Add client's set-up steps: a typed signature adopted signs from the check, one session asks no rhythm, counts picked in one tap (`c24-setup`) | Add client | partly (no run-through record) |
| C24-C15 | C15: Extend, Pause and End early keep the quick picks and add Another date (MonthPicker); End early while a pause waits says so and cancels it in one step (`c24-agreement-dates`) | agreements | partly (no run-through record) |
| C24-HCNEXT | 07:22 §5 note C7: the inside Health Check ends with Your next step, a picked day, Add it to my week ticked, one to-do linked to the version (`c24-hc-next`) | Health Check | partly (no run-through record) |
| C24-FK14 | 07:22 §5: a coach-ended one-click link says "Alex has ended this link. Ask Alex for a new one." with no resend (156; `fk14-ended-link`) | one-click links | partly (no run-through record) |
| C24-C6 | 07:22 §5 note C6: Home's greeting on the app day's clock, so greeting and date agree | Home | partly (no run-through record) |
| C24-F1 | The cash warning names the first month under the keep-above line: "Cash falls below your £5,700 in January (£3,650). It goes below £0 in March." | money | built (cycle 25 money: `cashWarning`, one form with its stop on Overview, Close the gap, Cash flow and Today (B253); `c25-money.test`, `c25-money` warn; walked by c01 and c04 at both sizes, twice) |
| C24-F2 | With nothing added, Cash flow shows only the line and Add your bank balance | money | built (cycle 25 money; `c25-money` empty; walked by c01 and c04) |
| C22-FORECAST-2 | C22-FORECAST passes once C24-F1 and B238 are walked again on a practice with nothing signed coming in | money | partly (cycle 26 sweep re-walk: C24-F1, C24-F2, B253, B254 pass for both people at both sizes; B238's New agreement lands on a dead end (B290); passes once B290 is fixed) |

### Sweep slice 0 (cycle 24; sweep-slice0-cycle24.md): new bugs, with 09:22's calls
| Id | What | Area | Status |
|---|---|---|---|
| B222 | An organisation invoice of per-session lines can't be sent without an hourly rate | invoices | built (cycle 25 money: rate null unless an hourly line needs one; `c25-money` org; walked by c01 and c04) |
| B223 | A double tap on Next answers the next one-tap screen (GuidedTool) | client tools | built (cycle 29 sweep: Samir, Hannah and Ruth; cycle 30 walks checked the shots) |
| B224 | A coach invite link is spent the moment it opens; resend refused | sign-in | partly (cycle 25 agree, migration 162 `invite_preview`: handed in only at Set my password or Google; resend until a password is set; `b224-invite-link.test` 4/4, `c25-invite-link` 16 at each size; seed people only; 162 waits for Tim on test) |
| B225 | A second quote question within a minute is lost and said in coral | agreements | partly (cycle 25 agree: joined to the first notice on the server, "Sent. Alex gets both questions together."; `b225-quote-questions.test` 3/3; seed people only) |
| B226 | An invoice or reminder email's due day next year has no year | invoices | built (cycle 25 money: `dueDayEmailWords` on the payer's clock; unit tests either side of 1 Jan, Chicago and Auckland) |
| B227 | Book a call from a lead doesn't carry the lead's email | leads | partly (cycle 25 agree; `c25-agree-small`; seed people only) |
| B228 | A single-use link can be made with no Open for calls times | booking | partly (cycle 25 agree: "You’ve no Open for calls times in the next 4 weeks." with Set Open for calls; seed people only) |
| B229 | A Health Check sent to someone new makes a lead without the organisation | guests | built (cycle 29 sweep: c01 at 1280, c04 at 390; cycle 30 walks checked) |
| B230 | The won toast promises an agreement that isn't there | leads | partly (cycle 25 agree: "Aoife is a client now." with "Make their agreement" (they/them: For Claude); seed people only) |
| B231 | Finances › New invoice for an organisation ignores sessions waiting | invoices | built (cycle 25 money: "Invoice the 1 session since the last invoice"; `c25-money` org; walked by c01 and c04) |
| B232 | Time away says nothing about sessions booked inside it | hours | built (cycle 29 sweep: c01 and c04; cycle 30 walks checked) |
| B233 | A cold lead's check-in never reaches Today or To-dos | leads | built (cycle 29 sweep: c04 at 390, c01 at 1280; cycle 30 walks checked) |
| B234 | Get unstuck's commit is one typed box with no day | client tools | built (cycle 29 sweep: Zoë at 390, Siobhán at 1280; cycle 30 walks checked) |
| B235 | The flight-home picker opens on this month | travel | partly (cycle 25 small: opens on the outbound's month; `c25-small`; scripted walk) |
| B236 | A flight day's steps ignore the landing time and the dark | travel | partly (cycle 25 small: light steps clipped to local sunset; the after-landing sleep line is M21's words, For Claude; unit tests only) |
| B237 | Quick add asks for the Strategy when there's only one | performance | Later (after the pause) (held for the redesign (09:30)) |
| B238 | Close the gap with nothing signed is a dead end | money | built (cycle 25 money: "New agreement" and "Open Leads" under the line; walked by c01 and c04) |
| B239 | "Galena, Illinois" saves America/Anchorage | time zones | partly (cycle 25 small: the state's zone; Enter never saves a far same-named airport; `place-search-small-towns.test`; scripted walk) |
| B240 | Home's habit line wording | performance | Later (after the pause) (held for the redesign (09:30)) |
| B241 | "Add the figure now" for a rating objective | performance | Later (after the pause) (held for the redesign (09:30)) |
| B242 | Add cover's dates start from the first time away | hours | built (cycle 29 sweep: c01 and c04; `c26-cover-1280` opened in cycle 30) |
| B243 | Away and cover: page line, full stop, foot | hours | built (cycle 29 sweep: c01 and c04; cycle 30 walks checked) |
| B244 | The Health Check link has no "Works until" | guests | built (cycle 28 client, 169: an unstarted link ends 30 days after it was sent; the partner's list "Works until Fri 8 Jan 2027." and Send a new link; the guest "This link has ended. Ask Rowan for a new one."; `169_…_test.sql`, `c28-client` b244, walked by Rowan Pell and a guest at both sizes). Partly: the coach's own Tools sent rows don't show Works until yet |
| B245 | A visitor's Discovery call titled by the name alone | calendar | built (cycle 29 sweep: Søren at 390, Bríd at 1280; sweep slice 1 cycle 30 confirms on screen) |
| B246 | The public booking month draws other months' days as bookable | booking | built (cycle 29 sweep: Amelia at 390, Nathan at 1280) |
| B247 | A single-use link booking logged "From your Discovery call page." | leads | built (cycle 29 sweep: Amelia's and Mateo's leads) |
| B248 | The quote's question box is one line | agreements | partly (cycle 25 agree: TextBox; seed people only) |
| B249 | Plan builder's Ready: Edit sends progress back; length said twice | performance | Later (after the pause) (held for the redesign (09:30)) |
| B250 | The Dashboard's period boxes wrap at 1280 | performance | Later (after the pause) (held for the redesign (09:30)) |
| B251 | An older debrief's streak counts from today | performance | Later (after the pause) (held for the redesign (09:30)) |
| B252 | My Account › Coaching: an unpaid invoice has no Settle on its row | client | built (cycle 25 money: Settle my invoice on each unpaid row; walked by an invented client at both sizes) |
| B253 | The cash warning's full stop differs by screen | money | built (with C24-F1) |
| B254 | A recurring outgoing's pre-picked group is its title | money | built (cycle 25 money: name first, no group by default; walked by c01 and c04) |

### Cycle 25: built
| Id | What | Best tool | Pass test | Scenario set | Status |
|---|---|---|---|---|---|
| C25-HOTFIX-FULL | 05:22 and 08:22: the full scenario set on the three hotfix branches together, against main's baseline | — | `scenario-runs/full-2026-12-09-hotfixes.*` | all | passed (no job drops against main; HOTFIX-READY.md) |
| C25-AUDIT | 09:30 item 2: PERFORMANCE-SYSTEM-AUDIT.md, read-only, with 102 shots at 390 | — | — | — | built (in ~/Downloads/clarity-phase-6a) |
| C25-EDIT | 05:22 item 3: Fathom's match row reads "Matched to X by you · Edit"; the Fathom exception is gone from check-words | Fathom | `fathom-match.test`; `fathom-choose` 66/66 | — | partly (scripted walk only) |
| C25-WORKSHOP-SPLIT | Row 63: a workshop takes the client and organisation split and deposit then the rest | Stripe Invoicing | `c25-kinds` E | AC, IN | built (walked by c04 twice, c01 once) |
| C25-POLL-ZONE | 08:22 answer 5: a visitor's zone choice on a poll is saved and remembered; the zone box isn't full width | Calendly, Doodle | — | TZ | partly (cycle 26 close, 165 `poll_zone`: the zone saved on the poll person and remembered in the browser; `poll-zone-saved`, `poll-zone`; walked by one visitor (Margit) at both sizes: a second to do) Cycle 29 walks: second people walked it at both sizes (`walk-c29`), so it counts as walked by two. |
| C25-USE-BUYER | "Use Owen Pryce as the buyer" when it stands alone | HubSpot | `b176-org` updated | — | partly (built; browser check not rerun by the helper; For Claude: "billing contact" may be more accurate) |
| C25-SCEN-IMPOSSIBLE | Mark Add client's workshop-per-session, workshop-monthly and block-monthly pairs impossible in `tests/scenarios/sets.mjs` (08:22 rules them out) | tests | — | AC | built (cycle 26 small: the three pairs and block of hours with per session marked impossible (For Claude); `npm run test:scenarios` 19/19) |

### Sweep slice 1 (cycle 25; sweep-slice1-cycle25.md): new bugs
| Id | What | Area | Status |
|---|---|---|---|
| B255 | Book a call's day picker draws today filled and the chosen day as a ring (`FreeMonth.jsx:51`) | booking | built (cycle 26 close: FreeMonth on MonthGrid picker, chosen filled, today a ring, on every booking page; `c26-booking`; walked by c01, c04) |
| B256 | (b) A time very early or late for the client is offered with no word | booking | built (cycle 26 close: ", early for Hannah" outside 07:00 to 20:00 her time; `c26-booking`; walked by c01 and c04 with Hannah, Toronto) |
| B257 | Past the cut-off, "contact Alex" has no link without Email clients see (`CoachingSessions.jsx:171`) | client | partly (cycle 26 close, 165: `my_coach_email()` falls back to the sign-in email, "Email Alex" always there past the cut-off; `c26-booking`; walked by Samir only: a second client to do) Cycle 29 walks: second people walked it at both sizes (`walk-c29`), so it counts as walked by two. |
| B258 | Choosing mode's ticks straddle the card's edge at 1280 | clients | partly (cycle 26 small: the tick inside the card at 1280; `c26-small-coach`; walked by c01 only) Cycle 29 walks: second people walked it at both sizes (`walk-c29`), so it counts as walked by two. |
| B259 | (b) The guided close leaves a running agreement and booked sessions in place, silently (C39 down) | clients | built (cycle 26 close: "Still running" names the agreement and each booked session; "End after their last session (…)" default, or "End today: cancel N sessions and end the agreement" through 095's notices; `c26-close.test` 14/14, `b259-close` 21/21 at each size; walked by c01 and c04 with Oliver and Rory; words For Claude) |
| B260 | A non-client member "counts against the group's engagement" when there's none (`GroupPage.jsx:88`) | groups | built (cycle 26 small: no "counts against" line without an engagement; walked by c01, c02) |
| B261 | An associate opening the owner's group reads "This group isn't here any more" | groups | built (cycle 26 small, 164 `coach_group_owner_name`: "This group is Alex's."; walked by c01, c02) |
| B262 | (b) On a phone the lead stage bar shows no stage names | leads | partly (cycle 26 small: under 600px one button opens "Stage" with the current one ticked, one tap moves, Undo; `c26-small-coach` part stage; walked by c01 only: a second coach to do) Cycle 29 walks: second people walked it at both sizes (`walk-c29`), so it counts as walked by two. |
| B263 | Coach search shows a calendar item next year with no year (`calendar.js:602`) | search | built (cycle 26 money: next year's items keep their year in coach search; `b263-search-year.test`; walked by c01, c04) |
| B264 | "Carry on the draft agreement" reopens at the first question; "You can change any of them" | agreements | built (cycle 26 close: reopens at "Does this read right?" on every device, "You can edit any of them."; `b264-carry-on` 6/6 at each size; walked by c01 with Hannah) |
| B265 | (b) The visitor's booking details label wraps at 390 | booking | partly (cycle 26 close: the visitor sees only their own time, one line at 390; `c26-booking`, `book-flows` updated; walked by one visitor, LA, at both sizes: a second test person to do) Cycle 29 walks: second people walked it at both sizes (`walk-c29`), so it counts as walked by two. |
| B266 | A one-off invoice's coach PDF lacks "What is it for?" (`InvoiceSent.jsx:159`) | invoices | built (cycle 26 money: every invoice PDF made and stored on the server at Send, the email attaches it, every Download gives the stored file, remade once if the money changes; "What is it for?" on every copy; `b266-invoice-pdf-kept.test` 9/9, `c26-money` 3 runs, `c26-money-walk`; walked by c01, c04, p02, p05) |
| B267 | (b) A settled invoice's PDF still says "Amount due … Due" | invoices | built (cycle 26 money: "Amount paid … · Paid …", refunds and part payments as decided, with the year (pdf.md rule 19, For Claude); PDF pack A4 and Letter; walked as B266) |
| B268 | At 1280, Back with a panel open changes the tab underneath (M40 down; `Dialogs.jsx:131`) | panels | built (cycle 26 money: a side panel adds a history step at every width, Back closes it, the tab stays; walked by c01, c04) |
| B269 | The Finances › Invoices row panel has no PDF or way to the invoice's page | invoices | built (cycle 26 money: "Open the invoice" and "Download the PDF" in the row panel; walked by c01, c04) |
| B270 | Reopening New invoice at 390 leaves its suggestion list open | invoices | built (cycle 26 money: a restored pick comes back picked, list closed; also fixed the draft overwriting the pick; `b268-b270-panels.test`; walked by c01, c04) |
| B271 | Quick add on Home: "Saved" shows on Log today, the toast covers rows | performance | Later (after the pause) (held for the redesign) |
| B272 | The Time audit's commit pre-picks the first Strategy (`StopDoingAudit.jsx:375`) | client tools | built (cycle 26 small: the Time audit starts on "Choose a Strategy" with several, Time picked in 15-minute steps (`TimePick pickOnly`); also a shared commit-tick bug fixed; `time-audit-commit-b272.test` 6/6, `c26-small`; walked by p07, p24, p11, p17. Other commit tools still pre-pick: For Claude) |
| B273 | (b) Someone with no plan must pick a day for the Time audit's action, and it goes nowhere | client tools | to do (b) |
| B274 | (test) The stand-in ignored an email change | tests | built (c25-sweep f42c64fa) |
| B275 | (b) The plan pop-up's Start is always monthly | plans | built (cycle 26 money: Monthly / Yearly switch in PlanOffer, Monthly first, "Yearly gives you two months free" (For Claude); `b275-plan-interval.test` 4/4, `plan-offer` part 11, 234/234; walked by p01, p03) |
| B276 | On a phone the Journal needs two Dones | client tools | built (cycle 26 small: one Done on a phone finishes a one-box Journal entry; `c26-small`; walked by p07, p24, p11, p17) |

### Cycle 26: built
| Id | What | Best tool | Pass test | Scenario set | Status |
|---|---|---|---|---|---|
| C26-MIG | NEXT.md 10:45: 099's test failed on the test project because its coaches have no coach_settings row; the tests now make it, passes are notices (150, 154, 155, 156 raised them as errors), tests needing seeded rows make their own; TEST-MIGRATIONS-2026-12-09-099-to-155.sql and -156-to-162.sql | — | `prove-bundle.mjs` from 092 via 094-097 as one file, three starting states, 84 passes 0 failures each; `test-migrations-bundle.test` 8/8 | — | built (no screens; live unaffected: 099's migration unchanged) |
| C26-ZONE | NEXT.md 10:33 and 10:40 item 2: every client's day rolls over at 04:00 in their own saved zone (163: `person_zone`, `my_app_day`, `person_today`, `todos_record_move`, `_guest_claim_steps`); the coach side stays on the coach's zone | time-zone-safeguards item 12 | `app-day-own-zone.test` 16 (2,304-case grid), `163_…_test.sql`, `app-day-own-zone` chicago and sydney 30/30 each | TZ (grid in unit tests) | built (walked by p13 Chicago and p08 Sydney at 390 and 1280, twice) |
| C26-FATHOM-OWN | NEXT.md 10:40 item 3(a): the coach's own invitees (emails, names, a title alone) never count as the client; Eddy's shape matches by email, Dan's waits | Fathom | `fathom-coach-own-c26.test`, `c26-small-coach` part fathom | — | partly (walked by c01 only) |
| C26-FATHOM-REMEMBER | NEXT.md 10:40 item 3(b): "Remember <email> for Dan?" after Choose client; `client_profiles.fathom_emails` for matching only (164) | HubSpot | `164_…_test.sql`, `c26-small-coach` | — | partly (walked by c01 only; wording For Claude) Cycle 29 walks: second people walked it at both sizes (`walk-c29`), so it counts as walked by two. |
| C26-L1 | Pre-existing suite failures seen this cycle, failing the same on `next` before cycle 26: `cycle4-refunds` part G at 390 (row click), `book-flows` coach "a busy time can't be offered" | tests | — | — | built (cycle 27 tests: both were stale tests; cycle4-refunds 67 of 67, book-flows coach 184 of 184, each twice) |
| C26-L2 | Fast set steps over the best tool, already failing before cycle 26: booking 0002, 0014, 0022, 0029 (one step over); invoicing 0005, 0014, 0021, 0035, 0037, 0048 (0021 and 0048: an unknown paying organisation) | scenarios | — | BK, IN | partly (cycle 27 tests: invoicing 0005, 0037 fixed (first line reads what it's for; a driver miscount), 0048 order-dependent; 0014, 0021, 0035 and booking 0002, 0014, 0022, 0029 wait on For Claude: the benchmark or a one-box Where, an organisation made in place) |

### Sweep slice 2 (cycle 26; sweep-slice2-cycle26.md): new bugs
| Id | What | Area | Status |
|---|---|---|---|
| B277 | Coach Settings sections fall back to "Your my calendars settings are here." | coach settings | built (cycle 27 work: Tim's four lines word for word, the rest For Claude; unit test fails the old template; `c27-workshops` at 390) |
| B278 | **Sending a new agreement leaves a stray draft Version 2: "VERSION 2, NOT SIGNED YET", Send a reminder now and Withdraw hidden** (`Builder.jsx:79-83`) | agreements | built (cycle 27 agree: a send never drafts Version 2; the page reads the newest signed, else sent, version; Withdraw and Send a reminder now shown; `c27-agree`, c01 and c04 at 390 and 1280) |
| B279 | With no kept exchange rate, the check sends the coach to a skipped currency question, so the send is blocked | agreements | built (cycle 27 agree: inline "Type today's rate", "Typed by you, Wed 9 Dec" saved; `c27-agree`) |
| B280 | "None sent yetThe last one goes on…" still on one screen (against B217) | invoices | built (cycle 27 remind: "None sent yet. The 3-day reminder is ready to send." and whole sentences in every state; `c27-remind`) |
| B281 | **A reminder sent early states false days overdue ("14 days" at 4)** (`billingEmails.js:87`) | invoices, emails | built (cycle 27 remind: the true days overdue in every email; a 7- or 14-day stage refused before its day; `c27-remind` 4 of 4 clean, c01 and c04 at 390 and 1280) |
| B282 | Send a reminder now can be pressed again at once, each press a harsher stage | invoices | built (cycle 27 remind: a press resends the current stage; within 24 hours "You sent Chloe a reminder at 15:28. Send another?"; one email per double press; `c27-remind`) |
| B283 | A refused 4th pin shows a tick; pinned notes aren't at the top | client page | built (cycle 27 client: pinned notes first, a refused pin without a tick; `c27-client`) |
| B284 | A private note opened from history search sits below the screen, unhighlighted | client page | built (cycle 27 client: the note lands in view, highlighted; `c27-client`) |
| B285 | The empty history search suggests the word just searched; the funder's invoices aren't searchable | client search | built (cycle 27 client: the funder's invoices searchable; the hint never repeats the kind; `c27-client`) |
| B286 | Workshop registration answers are saved but shown nowhere | workshops | built (cycle 29 agree, migration 173: "Cancel their place" with "Email Callum to say their place is cancelled" ticked; Undo stops the notice; `173_…_test.sql`, `c29-agree` place 4 runs; walked two pairs at both sizes) |
| B287 | A workshop isn't on the coach's Calendar and isn't busy | workshops, calendar | built (cycle 27 work, migration 167 for Tim: on the Calendar at the coach's time and busy everywhere; `c27-workshops`) |
| B288 | "See who has registered at In person, Dubuque, Iowa…" | workshops | built (cycle 27 work: the approved words; `c27-workshops`) |
| B289 | No duplicate hint on Leads' Quick add | leads | built (cycle 27 client: "Amelia Hart is already a lead." with Open Amelia; `c27-client`) |
| B290 | Close the gap's New agreement opens a page with nothing to press (`closeGap.jsx:69`, `AgreementStart.jsx:165-171`) | money, agreements | partly (cycle 29 agree: not walked; Alex's practice always has something to chase, so Close the gap's link never shows. Needs a second invented practice (For Claude)) |
| B291 | "Your pay" is still an outgoing group (against 8 Dec's Business / Me) | money | built (cycle 27 remind: Your pay never offered; old rows read as Me; `c27-remind`) |
| B292 | No outgoing group for rent or premises, and no Other | money | built (cycle 27 remind: "Premises and office" and "Other"; `c27-remind`) |
| B293 | Edit engagement's Name shows "Pay as you go" | clients | built (cycle 27 agree: Name reads "Per session"; `c27-agree`) |
| B294 | At 390, Pricing has two unlabelled prices per package (M52 down) | money | built (cycle 27 agree: each price labelled on a phone; `c27-agree`) |
| B295 | "12 of 60 minutes, every 2 weeks" | clients | built (cycle 27 agree: "12 sessions of 60 minutes, every 2 weeks"; `c27-agree`) |
| B296 | A guest's Get unstuck step is filed on the sign-up day, no time, "today's list" (`guest_claim`, 150; against B234; needs a migration) | guests | built (cycle 27 guest, migration 166 for Tim: the step on its picked day and time; "Your next step is on Friday's list."; `c27-guest`, p03 and p15 at 390 and 1280, twice) |
| B297 | The picked day isn't shown in the step's summary (guest end page; Life balance) | guests, client tools | built (cycle 27 guest: the grey day line on the end page and Life balance's Your review; `c27-guest`) |
| B298 | Life balance's "and when?" takes no time | client tools | built (cycle 27 guest: Life balance's optional Time; Get unstuck already had it; `c27-guest`, p11 and p05) |
| B299 | The weekly debrief's first thing has a day but no time | performance | Later (after the pause) (held for the redesign) |
| B300 | A dated to-do with no Strategy sits in the Backlog, never on its day | performance | built (cycle 32, tools: a dated to-do off the sprint shows on its day on Home, the sprint page and the Daily plan; c32-dated-todos 6/6, c32-tools suite clean twice; NEXT.md 10 Dec 02:22 answer 6f) |
| B301 | A person with no plan is never offered the wind down on Home at night | performance | Later (after the pause) (held for the redesign) |


## Cycle 27 (9 Dec): NEXT.md 16:22 and 15:22, sweep slice 3 (sweep-slice3-cycle27.md) and what the helpers found

| Id | What | Area | Status |
|---|---|---|---|
| C27-WS-TIME | The coach's workshop page shows the place's time and the coach's own (16:22 item 10) | workshops | built (cycle 27 work; `c27-workshops`) |
| C27-TESTSIDE | 16:22 item 11: COACH_EMAIL_FROM in notices-standin, fx rates seeded (CAD left out), Wren Callaway billed to Calder Wolfe outside an agreement, the month-end double-billing scenario | tests | built (cycle 27 tests) |
| C27-ELENA | **Elena is billed twice**: switched to "Billed to the organisation" while still in CLARITY-AG-0022's team, her engagement drafts Harbour £450 for sessions the team fee covers (`packageDrafts` ignores the team agreement). Blocks the next merge of invoicing work. Test `c27-elena-double-billing.test.mjs` (the fix held as todo) | money | built (cycle 29 money, migration 176: `engagements.left_agreement_id`/`left_agreement_on`, one exclusion read by scheduledProfiles, packageDrafts, orgClients and the server; "Left CLARITY-AG-0022 on Wed 9 Dec, billed per session." on the organisation and agreement pages; the £450 draft gone; reverse join case; `c27-elena-double-billing.test` 6/6 (no todo), `c29-money` 3 runs clean; walked c01, c04 at both sizes. Unblocks invoicing merges) |
| C27-FATHOM-3 | 15:22 item 2: case 3 matched by the calendar (Chloe's client call within the hour), never the name; the case kept in choose.mjs on both branches | fathom | done (hotfix-fathom-match f2f66cad; preview b46a6dc8) |
| B302 | Agreement Send a reminder now twice sends two emails in 12 s and uses up the day-7 reminder (`coach-agreements.js` sendReminder) | agreements | built (cycle 28 agree: one reminder rule for invoices and agreements, `src/lib/reminders/again.js`; a press resends the stage already sent, inside 24 hours "You sent Callum a reminder at 21:10. Send another?", the server refuses without confirmed; `c28-one-reminder-rule.test` 6/6, `c28-agree` 4 runs clean; walked c01 with p09, c04 with p13 at 390 and 1280) |
| B303 | A withdrawn agreement still offers Copy link; the client's link never says it was withdrawn | agreements | built (cycle 28 agree, 172: no Copy link on a withdrawn agreement; its link reads "Rowan withdrew this agreement, so it can't be signed. Ask Rowan if you have any questions."; `172_…_test.sql`, `c28-agree`; walked by two pairs at both sizes) |
| B304 | An organisation's sent agreement has no Send a reminder now and no Copy link | agreements | built (cycle 30 agree, 180: the sponsor's link kept, Copy link for the agreement's own coach, Send a reminder now; nightly drafts for organisations; `c30-agree` 6 runs ×3 clean; walked c01, c04 at both sizes on Harbour Rowing) |
| B305 | No New invoice on the organisation page | organisations | built (cycle 28 money: the organisation's Invoices card has "New invoice for Harbour Rowing", the organisation and currency filled; `c28-money` 3 runs clean; walked c01, c04 at both sizes) |
| B306 | TimePick: "14:3" then Enter saves 14:00 (`TimePick.jsx` ~155) | shared | built (cycle 28 zone: "14:3" reads 14:30, anything unreadable gets "Type a time like 14:30." and takes no time; `time-pick` 27/27 and 26/26; walked by c01 and c04) |
| B307 | At 390 Lead reports' By stage card touches "67%" (`LeadReports.jsx:42`) | leads | built (cycle 28 small: 32px under the figures; `c28-small` reports; walked c01, c04) |
| B308 | A poll made in the portal opens in the coach's zone for every visitor (`newPollPlan`, calendar.js:2289) | polls | built (cycle 28 zone: a poll made in the portal keeps each person's own zone, else the visitor's device; `c28-polls-zone.test`, `poll-zone` 20/20; polls from before keep the coach's zone on their rows (For Claude)) |
| B309 | Close the day's Tomorrow at a glance leaves out calendar items (`dayLine`, day.js:1441) | coach Today | built (cycle 28 small: `glanceEvents`, Tomorrow at a glance lists every calendar item in time order, all-day first; `close-day-glance-b182.test` 6/6, `c28-small` glance; walked c01, c04 at both sizes). B320 is the same root in Plan my day |
| B310 | The seeded quote says 12 months with 12 payments but its dates run 8 months and start before signing (`questions.js:305`) | agreements | partly (cycle 29 agree: the length set decides the end and instalments, a package's count never recounted, `termFit` asks "18 sessions every 2 weeks end in August, 4 months before the 12 months are up. Change the spacing or the length?"; `b310-term-length.test` 9/9, `c29-agree` builder 4 runs; walked two pairs. Missing: the sent/signed side still shows a start before signing (`startFor` not applied there; needs the signing record, For Claude), and no offered length fits 18 sessions (TERM_CHOICES 3/6/12, For Claude)) |
| B311 | The payments export doesn't say how an outside-Stripe payment was settled | money | built (cycle 28 money: "Paid by" column, Card, Bank transfer, Cheque, Cash, Other, "Through Stripe"; `exportYear.js` `paidByWords`; walked c01, c04 at both sizes) |
| B312 | Monthly review's progress line holds at 64% when the travel follow-ups appear (`CheckIn.jsx`) | client tools | built (cycle 28 client: `lineForward` in `stepFrame.js`; the line never holds or moves back, full at the end; `c28-client` monthly; walked p01, p05, p09, p13) |
| B313 | `journal-two-tabs.mjs` runs only at 1280; at 390 fill() misses the phone editor | tests | built (cycle 28 small: journal-two-tabs at 1280 and 390, 12/12 each) |
| B314 | The Health Check start page: empty Email box, code box cut to 6, a pasted message refused (`HealthCheckPage.jsx:727-737`) | Health Check | built (cycle 28 small: `guest-copy` hc-email, the masked email with Not you?, no 6-character cut, a pasted line read, opens once the code is whole; walked by Daniela and Yusuf at both sizes) |
| B315 | On a phone a toast shown while Leads' Quick add sheet is open stretches to the full screen height (`placeToast`) | design | built (cycle 28 small: coach.css's phone-bar rule leaves the sheet alone, the toast as tall as its words, at the top over the sheet; `c28-small` toast; walked c01, c04) |

## Cycle 28 (9 Dec, NEXT.md 17:22; lead and seven helpers)

| Id | What | Area | Status |
|---|---|---|---|
| B131 | The practice's burst of "settled" notices toasted over the page at 1280 | coach alerts | built (cycle 28 money: only notices arriving during the visit toast (`newsSince`), a toast moves off content drawn under it; `b131-alert-news.test` 4/4, `c28-money`; walked c01, c04) |
| C28-PDF-PAY | B266/B267 bug a: an owed invoice's PDF says "Pay online" and the ways accepted; the paid copy drops them | invoices | built (cycle 28 money; `b266-pay-online.test` 6/6, PDF pack; walked c01, c04) |
| C28-PDF-ORG | B266/B267 bug b: organisation-hours invoices are the same PDF with the same paid wording | invoices | built (cycle 28 money; the lead fixed a paid copy being handed out after the invoice was put back to owed, `b266-invoice-pdf-kept.test` 10/10) |
| C28-ORG-CURRENCY | `organisations.currency` from its billing profile, one source of truth (170) | organisations | built (cycle 28 money; `170_…_test.sql`; no screen) |
| C28-B275 | The yearly saving worked out from the two prices; "two months free" only at exactly ten months; CLAUDE.md's Plans line | plans | built (cycle 29 walks: p09 at 1280, p26 at 390) |
| C28-FATHOM-HF | Rule 9 point 3: the hotfix remembered the coach's own addresses for a client | Fathom (hotfix) | built (hotfix-fathom-match d9cde0da, preview cd82e3ca; `147_fathom_coach_own_test.sql` failed 5 before; Tim reruns 147 on test) |
| C28-FATHOM-NOLINK | Point 2: no calendar link, a client called Sam: waits as Choose client with Sam a suggestion | Fathom | built (cycle 29 walks: c04 at both sizes) |
| C28-FATHOM-SILENT | Only the visible "Remember … for Dan?" saves an email; the coach's own remembered emails removed and refused (168) | Fathom | built (cycle 29 walks: c04 at both sizes) |
| C28-FATHOM-NAMES | The panel's line never lists the coach's own names | Fathom | built (cycle 29 walks: c04 at both sizes) |
| C28-ZONE-ASK | A device in another zone asks once: "You're on Chicago time. Use Chicago time while you're there?"; the answer is the travel zone (SC5), coach and client (171) | time zones | built (cycle 28 zone; `travel-zone.test` 10/10, `171_…_test.sql`, `zone-ask` 31/31 at both sizes; walked p15, p17, p11, p03, c01, c04; fast time-zone scenarios 16 to 32 of 41) |
| C28-HOME-ZONE | Home's suggestion times on the person's saved zone | Home | built (`appDayClock`; unit tests) |
| C28-SERVER-TODO-ZONE | A server to-do with no day uses its owner's zone (171 trigger) | to-dos | built (`171_…_test.sql`) |
| C28-POLL-WORDS | A poll visitor reads "3:00 am Chicago time, early for you"; confirming a time someone can't make asks once; the toast says what happened | polls | built (cycle 28 zone; `c28-polls` 17/17 at both sizes; walked Kwame, Lena, c01, c04) |
| C28-B272-ALL | No tool pre-picks a Strategy: one shared picker (`CommitStrategyPick`) in every commit | client tools | built (cycle 29 walks: the peak review, team check and inside Health Check walked by p04 at 1280, p05 at 390) |
| C28-MONTHLY-SKIP | The Monthly review's commit: Skip alone while empty, Next alone once typed | client tools | built (`step.empty`; `c28-client` monthly; walked p01, p05, p09, p13) |
| C28-COMMIT-DAY | One commit-day control (Today, Tomorrow, Next Monday, Another day, optional Time) | client tools | built (cycle 29 client: Give difficult feedback, the Time audit, Get unstuck, the peak review and the inside Health Check on `CommitDay`; `c29-commits` 114/112 clean; walked p01, p05, p03, p17. Left on the old picker: the Life balance commit and the guest Give difficult feedback (For Claude)) |
| C28-B124-PHONE | The price line in the foot beside Book at 390 | booking | built (cycle 29 walks: Hannah at 390, Elena at 1280) |
| C28-B257-LINE | Settings › Your details "Clients see: <email>" | settings | built (cycle 29 walks: c04) |
| B333 | Give difficult feedback's Finish said only "Saved.", covering "Added to this week" | client tools | to do again (Claude 15:22 point 7: widen to Meeting planner, Pressure plan and Prepare for a difficult conversation: "Added to today." / "Added to Fri 11 Dec."; (b), a decided row half built) |
| C28-DOCS | Usage SQL A and C, TEST-MIGRATIONS 163 to 165, clarity-loop-v2.sh (10 of 10 fake-claude cases), STRATEGY-MENTIONS.md | docs | done (in ~/Downloads/clarity-phase-6a) |
| C28-PARTLY-WALKS | Second test people for B265, B257, C25-POLL-ZONE, B262, B258, Fathom's Remember | tests | done (cycle 29 walks: `walk-c29` 4 runs, 116/116 on its branch, 116/116 after the merge with the lead's clock fix) |
| B320 | Plan my day ignores calendar items that aren't sessions; "Train to Leeds" offered as free (`todayParts.jsx:464`, `:485`) | coach Today | built (cycle 29 zone, with B309: `busySpans` in Plan my day and Tomorrow at a glance; "10:00 Train to Leeds" in Your day; `c29-zone.test`, `c29-zone` 2 runs clean; walked c01, c04 at both sizes) |
| B321 | A bank payment settling the rest of an invoice kept `profile_id` null on the stand-in path; check `coach-billing.js` | money | built (cycle 29 money: an (a) bug on the real route, `paidByHand` never set `profile_id`/`organisation_id`; `paymentPayer`; `c29-money.test`) |
| B322 | The feedback script keeps the need slot's capital ("is Tell me by Tuesday", `feedback/model.js:96`) | client tools | built (cycle 29 client: request verbs lower-cased, names never; `c29-client.test`, `c29-commits`) |
| B323 | Prepare and After-action take a day but no time (`PrepareConversationTool.jsx:86`, `AfterActionTool.jsx:168`) | client tools | built (cycle 29 client: optional Time in Prepare and After-action, to the to-do's planned_time, summary and PDF; `c29-commits` both sizes; walked p01, p05, p03, p17) |
| B324 | Offered times at night for the reader carry no warning ("Fri 11 Dec, 3:00 am" Chicago) | offers | built (cycle 30 walks: the poll side walked, c01 to Marcus in Chicago, c04 to Tamsin in Sydney, at both sizes; asks once, never refused) |
| B325 | Edit engagement's "Monthly" and "Each month in advance" read the same (`engagementInvoice.js:31-32`) | engagements | built (cycle 29 money: "Monthly, for the sessions held"; a monthly price "At the end of each month") |
| B326 | Offer times' second-zone column shows the coach's listed zone, not the picked person's (`calendar.js:3092`) | offers | built (cycle 29 zone: while offering, the first column is the person's zone, the coach's second (`pickColumnZone`); `c29-zone` 2 runs clean; walked c01→Marcus (Chicago), c04→Tamsin (Sydney) at both sizes) |
| B327 | "Zara is Managing partner." drops her organisation (`pageLines/coach.js:214-224`) | clients | built (cycle 30 walks: c01 and c04 at both sizes) |
| B328 | "The bell in the header" isn't true on a phone (`Settings.jsx:354`) | settings | built (cycle 29 small, cycle 30 walks: c02 and c04 at both sizes) |
| B329 | Weekly review's empty What got done says "Nothing sent yet." (`weeklyReview.js:16`) | coach | built (cycle 30 walks: c02 and c04 at both sizes) |
| B330 | The associate's Today shows a bare "0 of 15" | coach | built (cycle 29 small: "Nothing booked this week yet." on the associate's Today; walked as c02; repeats its row name, For Claude) |
| B331 | Straight apostrophes in the feedback script (`ToughConversationStep1Feedback.jsx:199`) | client tools | built (cycle 29 client) |
| B332 | Give difficult feedback's saved page has an empty ~50px band at 390 (`ToughConversationSummary.jsx:116`) | client tools | built (cycle 29 client: no band under the saved script at 390; measured in `c29-commits`) |
| B334 | Add payment closes with no toast | money | built (cycle 29 money: "Payment added" with Undo (`bank_payment_undo`, `settle_undo`); a part payment has no Undo (For Claude)) |
| B335 | Polls made before B308 still show the coach's zone to people with no zone (their rows) | polls | to do (b) |
| B336 | `OrganisationPage.jsx:258` calls `useBuyerWords` conditionally (rules of hooks) | organisations | built (cycle 29 money: `buyerOfferWords`, not a hook) |
| B337 | An organisation invoice's facts JSON (names) isn't in 087's file clean-up lists | privacy | built (cycle 30 agree, 182: organisation invoices kept unlinked for 6 years, then `org_invoices_purge_old()`; migration test both ways; nothing on screen) |
| B338 | With the Time list open, the first tap on "Another day" only closes the list (`CommitDay.jsx:34`) | client tools | built (cycle 29 client `afterPress`; the lead fixed a regression it made (a picked row's blur waited for the next click, so the list shut as it reopened: time-pick and c26-booking failed after the merge); `time-pick` 27/26, `c26-booking` 15/15, `c29-commits` 114/112) |

## Cycle 29 (9 Dec, NEXT.md 18:22 and 17:55; lead and eight helpers)

| Id | What | Area | Status |
|---|---|---|---|
| C29-INVOICE-NEED | Invoicing 0021/0048 "Add “…” as a new organisation" in Who is it for?; 0035 one empty line always ready ("Add a line" gone); 0014 the billing currency, else one suggested from their place and said | invoices | built (cycle 29 money; `c29-money` 3 runs clean; fast invoicing 51 → 52 of 55; walked c01, c04 at both sizes) |
| C29-PART-ROW | The part-settled invoice row on a phone keeps its number; the amount wraps (`greyLine.js` `data-keep`) | invoices | built (cycle 29 money; unit test; walked c01, c04) |
| C29-YOUR-PAY | An old "Your pay" outgoing opens with no group and "Your pay isn’t a group any more. Choose where this goes." | money | built (cycle 29 money; walked c01, c04) |
| C29-ORG-INVOICE-HISTORY | An organisation's invoice that names no person shows on the organisation's page only | organisations | built (cycle 29 money; `historyInvoices`, `c27-client.test`) |
| C29-REMINDER-LOG | Each reminder send's time kept and shown: "Sent 3 times: Wed 9 Dec 15:28, …" on the invoice and agreement pages (174) | money, agreements | built (cycle 29 agree; `174_…_test.sql`, `c29-agree` log 4 runs; walked two pairs) |
| C29-WEEKEND | Calendar week view: a week with something on Saturday or Sunday shows all 7 days with Show weekends off (18:22's words) | calendar | built (cycle 29 zone; the brief said the opposite, so For Claude confirms; walked c01, c04) |
| C29-WHERE | The one-box Where? (Google's Location): Zoom, phone both ways, places used before, typed kept; Book a call and the calendar's Add and Edit; Google's month presses counted in the benchmark | booking | built (cycle 30 walks: c02 and c04 at both sizes, Edit the call too; phone list opening out of view is B381) |
| FP1, FP2 | A Health Check partner sends a link again (a new code, 30 days again) and downloads a finished one's PDF (179) | Health Check partner | built (cycle 30 walks: second partner Sasha Quill and her guest at both sizes) |
| C29-TOOLS-SENT-UNTIL | The coach's Tools sent rows say "Works until …" with Send a new link (B244's leftover) | guests | built (cycle 29 small; `c29-small` tools; walked as Alex) |
| FK7 | Back in a form tool steps back one question with every answer kept; from the first it leaves (Meeting planner, Pre-mortem, Pressure plan, Prepare, After-action, Team check; the Daily plan held) | client tools | built (cycle 29 client; `guideBack.js`; `c29-commits` both sizes; walked p01, p05, p03, p17) |
| FK12 | A peak moment takes an optional time | client tools | Later (pause, 9 Dec) (to do (needs a migration for `peak_moments`; For Claude asks for its number)); 177 stays kept for it |
| C29-STRAIGHT-IN | 17:55: Tools page with Copy link (one standing link per coach, 175), straight in to the first question, "Only you see this until you save it.", save at the end with a one-time return link, screen-share rules | guests | partly (cycle 30 straight, 186: the outside Health Check straight in, "For a client", saved results on the person's page and Tools' saved list built and walked (c01, c02, two visitors, 1280, 640, 390; `c30-straight` clean); left: the Plan (held for the redesign), a straight-in claim files no to-dos (B385)) |
| C29-GUEST-FLOW-NOW | GUEST-FLOW-NOW.md, the timed walk of today's guest start on `next` and `main` | docs | done |
| C29-TEST-MIGRATIONS | TEST-MIGRATIONS-2026-12-09-166-to-167.sql, -168-to-172.sql and -173-to-174.sql, each proved twice from the state before | docs | done |
| B340 | A single-use link from a lead books into a second lead with the same name (`125_link_notices_and_top_ups.sql:142-153`) | leads | built (cycle 30 alerts, 184: the link carries `lead_id`, `booking_make` books into that lead; `c30-alerts` 4 runs ×2 clean; walked c01, c04 at 1280 and 390) |
| B341 | The booking toast uses the device's clock (`CoachApp.jsx:338`) | coach alerts | built (cycle 30 alerts: toasts on the coach's zone, `whenWords(at, todayKey, zone)`; `c30-alerts`; walked c01, c04 at both sizes) |
| B342 | The 10-minute reminder toast uses the device's zone ("starts at 23:30" beside a 14:30 session) and scrolls the next-call bar away on a phone (`CoachApp.jsx:357`) | coach alerts | built (cycle 30 alerts: the reminder waits for the coach's zone; the next-call bar sticks under the phone header; `c30-alerts`; walked c01, c04 at both sizes) |
| B343 | Book a call from a lead picks any client with the same name (`BookCall.jsx:40`) | leads | built (cycle 30 alerts: `bookClientOf` by id only; a lead's Book a call never picks a client; walked c01, c04 at both sizes) |
| B344 | The organisation invoice preview says "It goes from your own email." (`orgBilling/InvoicePreview.jsx:84`) | invoices | to do (a; words For Claude) |
| B345 | A coach with a password but no authenticator still shows "not set up yet" with Send the invite again (from the code) | coaches | built (cycle 30 alerts, 184: `coach_invite_states()` gains `agreed_at`; "Password set …, authenticator not on yet" (words For Claude); walked c01, c04) |
| B346 | Add a one-off cost pre-picks "Training and supervision" | money | waiting for Claude (cycle 30 alerts: the pre-pick follows 8 Dec 19:24 h7, "the last group used"; not changed) |
| B347 | Home's Upcoming shows a flight at "5:30 pm" among 24-hour rows (`homeCards.js:91-96`) | Home | built (cycle 30 alerts: Upcoming in the reader's 12 or 24 hour style, `clockWords`; walked Sam on London and Chicago devices at both sizes) |
| B348 | The Emotional wash's progress line stands still across a thought's screens (`EmotionalWashTool.jsx:261`) | client tools | built (cycle 30 tools: the line moves on every wash screen, `lineForward`; `c30-tools` 2 rounds; walked p17, p05 at both sizes) |
| B349 | The Emotional wash's next step takes a day but no time (`EmotionalWashTool.jsx:401`) | client tools | built (cycle 30 tools: the wash's step on CommitDay with an optional time; walked p17, p05 at both sizes) |
| B350 to B360 | Sweep slice 0 polish: the zone label twice, one-off costs drop US$ and pence, Your salary vs Me, "Add a personFirst name", a won lead's "Log a call", B228's wrap, the quote's question gone after one send, a missing gap, a green tick on a refusal, the settle choice as two ticks, a refusal with no link (sweep-slice0-cycle29.md) | various | Later (pause, 9 Dec) (to do (polish)) for B350, B352 to B359; B351 (a wrong amount on J4 and J5: US$149.90 shown as "£118") and B360 (a dead end on J3; the "Add their billing details" link approved 22:22) stay to do |
| B361 | The straight-in end page shows the chosen option's words as the next step, not the "What will you do?" answer; "Only you see this…" sits under See an example (`StraightIn.jsx` `SaveEnd`) | guests | built (cycle 30 tools: "Only you see this…" under the question; the end page shows the typed step (the box starts with the option's words: For Claude); walked guests p03, p15 at both sizes) |
| B362 | A team agreement's page says "No coaching sessions are booked yet." though its people have sessions (`AgreementPage.jsx`) | agreements | built (cycle 30 agree: a team agreement lists its people's sessions, a leaver's stop counting; `c30-agree` team runs; walked c01 1280, c04 390) |
| B363 | A partner's resent Health Check email has no "Email clients see" Reply-To (`partner-health-check.js` `sendLinkAgain`) | Health Check partner | partly (cycle 30 agree: Reply-To the sender's Email clients see; unit-tested; nothing on screen to walk) |
| B364 | Guest Prepare's picked time isn't carried at sign-up (166 reads `whenTime` for feedback only) | guests | built (cycle 30 tools, 183: Prepare's picked time carried at sign-up; walked guests p03, p15 at both sizes) |
| B365 | A first-ever peak review doesn't save `next_chance` until 070 is seen on a row read back (`peakMoments/store.js:250`) | client tools | built (cycle 30 tools: a queued first review sends its next chance once the queue empties; walked p17, p05, the 390 run through the queue) |
| B366 | Give difficult feedback's saved page: "No coaching questions chosen." is indented ~28px at 1280 | client tools | built (cycle 30 tools: the indent only with a list; 28px to 0 at 1280 and 390) |
| B367 | Fathom says "check it, then send it" three times on arrival; "Edit" alone on a tall line at 390 | Fathom | to do (b, words) |
| B368 | The poll's zone box shows the zone, not the place picked | polls | Later (pause, 9 Dec) (to do (b; may need a migration)) |
| B369 | The eslint config has no react-hooks rules, so rules-of-hooks problems (B336) aren't caught | build | built (cycle 30 zone: oxlint exhaustive-deps warn, eslint react-hooks where installed; one real hook-after-return fixed in PeakMoments.jsx; `rules-of-hooks.test`) |
| C30-ZONE-ASK | 20:22 answer 5: "Use Chicago time" moves what's shown and the coach's own day, never booking hours unless "Move my booking hours to Chicago time too" is ticked; "Keep" holds for one trip; Settings names the hours' zone (185) | time zones | built (cycle 30 zone; `zone-ask-c30.test` 7/7, `zone-ask` 1280 and 390 ×2; walked c01, c04 and clients p15, p17, p11, p03 at both sizes) |
| C30-FATHOM-EMAIL | 20:22 answer 4: a coach's sign-in email change removes a matching remembered rule (181) | Fathom | built (cycle 30 zone; `181_…_test.sql` twice; database only, nothing on screen) |
| C30-B244-GRACE | 20:22 answer 7: links already sent when 169 runs get 30 days from that day (169 changed, `link_works_from`) | Health Check | built (cycle 30 zone; 169's test f and g; `partner` suite; walked partner Maya and guest Kai at both sizes; TEST-MIGRATIONS 168-to-172 needs remaking) |
| C30-WORDS-8 | 20:22 answer 8's four word changes | words | built (cycle 30 zone; "Shown to clients:" not needed yet) |
| C30-PARTNER-MENU | A Health Check partner had no menu on a phone (`coach.css` hid the crosshair for every `.cc-app` under 600px) | Health Check partner | built (cycle 30 lead: only `.cc-app:has(.cc-tabbar)`; `walk-c30` 390 checks the menu and Sign out; Sasha at 390, shot opened) |
| C30-LIFE-GFB-DAY | Life balance's commit and the guest Give difficult feedback on CommitDay (cycle 29 For Claude 10's recommendation) | client tools | built (cycle 30 tools; walked p17, p05 and guests p15, p03 at both sizes) |
| B370 | (a, polish) A visitor's move alerts "… moved their call" with no kind or time; the booked alert shows the moved time (`051_coach_calendar.sql:1433`, `events.js:86`) | coach alerts | built (cycle 31, booking: "… moved their Discovery call to …" while that move is the last; the booked alert names its time only if never moved; `b370-move-alerts.test.mjs`, suite c31-booking twice clean; walked c01/c04 at 390 and 1280; first booked time after a move: For Claude) |
| B371 | (a) At 390, Send with "What is it for?" empty puts the refusal out of view at the sheet's top (`financeParts.jsx:619`, `:637`) | invoices | built (cycle 31, money: `useRefusalInView` brings the first refusal into view and focuses its box on New invoice, Edit the draft, Add client, Book a call, an organisation's New invoice; Record an outgoing now refuses under each box; suite c31-money twice clean; C17 re-walked Right) |
| B372 | (polish) Home's "Alex sent the summary…" opens My coaching at the top, not Session summaries (`coachingRules.js:104`) | client | Later (pause, 9 Dec) (to do); when built, Home's line opens My coaching at Session summaries (NEXT.md 9 Dec 23:22) |
| B373 | (b) A close planned for the last session leaves nothing on the client's page; the header keeps the old end (`ClosePage.jsx:133`) | clients | built, the "now" part (cycle 31, clients: the close page's header ends on the planned day; suite c31-clients twice clean). The grey line is Later (B373-LINE) |
| B374 | (a, polish) A group with no engagement asks "A group session counts against" and offers "Use their own" (`GroupPage.jsx:104`, `:132`) | groups | built (cycle 31, clients: no "counts against" or "Use their own" without an engagement; members count against their own; suite c31-clients twice clean) |
| B375 | (a, money) With no CAD rate the check reads "C$265/session (your £265/session)" and saves `gbpMinor` 26500 (`questions.js:380`, `:385`) | agreements | built and walked (cycle 33 r2walk: c04 with the rate service off, 390 and 1280, twice; r2walk-b375 42/42 ×3; rule 13 met) |
| B376 | (polish) At 390 the restored New invoice sheet opens scrolled past "Who is it for?" | invoices | Later (pause, 9 Dec) (to do) |
| B377 | (a, money) A client-billed one-off shows as "Harbour Rowing"; Pause reminders keyed by organisation would pause every Harbour invoice (`financeParts.jsx:755`, `duringAgreement.js:650`, `InvoiceSent.jsx:104`) | invoices | built (cycle 31, money: the payer named in the row, panel, Attached file and invoice page; the pause keyed by the payer, "Pause reminders for Nina"; server round too; suite c31-money twice clean; M56 re-walked Right) |
| B378 | (a) The shared commit's Strategy blocks the Time audit's Finish (`CommitTodo.jsx`, `CommitStrategyPick`); 22:22 point 3 | client tools | built (cycle 31; cycle 32 follow-ons (a) to (d): "(optional)", "It's on your list for …", Quick add and ToolTodoPanel optional, one Strategy still a choice; c32-tools clean twice) |
| B379 | (polish) After an email change, Profile shows the old email with no word a change waits (`ProfileFields.jsx` ~233) | account | Later (pause, 9 Dec) (to do (words For Claude)); wording approved (NEXT.md 9 Dec 23:22): "Waiting for you to confirm <new email>." in grey under the email box, linking to the Email page, as Google Account shows the pending address |
| B380 | (a) A withdrawn organisation agreement's sponsor link says "This link has ended…", not that it was withdrawn (`SponsorSign.jsx:66`; 065's `sponsor_link_open`) | agreements | built (cycle 31, clients; 187 part 2: a withdrawn sponsor link says "Joaquín withdrew this agreement, so it can't be signed. Ask Joaquín if you have any questions." (B303's approved words)) |
| B381 | (b) On a phone the Where? list opens under the sheet's foot, out of view, and the box empties on tap (`WhereBox.jsx:46`, `:60`) | booking | built (cycle 31, booking: the list is scrolled into view inside the sheet; tapping selects the words, as Google does, pending For Claude 8; suite c31-booking) |
| B382 | (polish) A session at a place reads "In person" on its calendar tile, not the place | calendar | Later (pause, 9 Dec) (to do) |
| B383 | (a) Agreement emails come from the coach's first name only (`coach-agreements.js` `me()` ~268; follow-up 14) | emails | built (cycle 32, setup: `agreementSender` full name; c32-agree-words 4/4) |
| B384 | (polish) Needs you's panels and ClientCards read `settings.time_zone`, not `coachZoneOf` (`needsYou/panels.jsx:178`, `money/ClientCards.jsx:34`) | time zones | to do |
| B385 | (a) A straight-in save claimed into an account files no to-dos (`175_straight_in_tool_links.sql:404` never calls `_guest_claim_steps`) | guests | built (cycle 31, clients: migration 187, the claim files the commit to-dos via `_guest_claim_steps`; unticked for Tim) |
| B386 | (a) step-frame extra: the Monthly review sticks on "How often was this true?" with no Next at 390; the team check's line shows 5 on its last screen (already on `next` before cycle 30) | client tools | built (cycle 31, tools: the Monthly review "stick" was the walker; the team check's line now moves on every screen; step-frame extras 960 checks clean twice) |
| B387 | (polish) `.plan-none` draws read text in `--placeholder` (`components.css:1821`) | design | Later (pause, 9 Dec) (to do) |
| B388 | (a, plausible) A fresh open shows a booking toast with no time (`AlertToasts` `newsSince`, `CoachApp.jsx` ~330) | coach alerts | to do (check first) |
| B389 | (a, check) Invoicing scenario 0029: a split invoice's credit note email went to accounts.s17@example.com, wanted accounts.s59@example.com (same-named organisations across scenarios suspected, cycle 29 money) | invoices | built (cycle 31, money: a driver fault, not the server; `creditMailIsFor` matches the credit note's own number; 0029 passes alone) |


## Later, added in cycle 31's merge prep (NEXT.md 9 Dec 22:41 and 23:22; nothing deleted, Tim can pull any back)

22:41 fixed the scope before the pause: the 10 jobs' paths, every (a) bug and wrong words (a time, zone, amount or promise). These had no row of their own, so they are added here as Later. Rows elsewhere moved to Later keep their old status in brackets after the new one.

| Id | What | Area | Status |
|---|---|---|---|
| FC2 | Bulk actions on Clients are only Move and Merge (AUDIT-full-sweep.md; C33 Clunky) | clients | Later (pause, 9 Dec) |
| FC9 | A group page names one action three ways and shows "0 PEOPLE" (AUDIT-full-sweep.md; C44) | groups | Later (pause, 9 Dec) |
| FC17 | Coach search lists each session twice, with no kind on the rows (AUDIT-full-sweep.md; C60 Clunky) | search | Later (pause, 9 Dec) |
| B373-LINE | B373's second part: the client page's line for a planned close | clients | Later (pause, 9 Dec); wording approved (NEXT.md 9 Dec 23:22): one grey line under "Client since …": "Moves to Past clients on Wed 6 Jan 2027, after their last session." with "Keep as a client" beside it, as Stripe shows "Cancels Jan 6"; the toast keeps its Undo. (B373's first part, the header's planned end, is being built now.) |
| RD-1742 | The performance system redesign: setting intentions is the one daily habit; Mission becomes Big Goal; every part stays; solve the Strategy step (NEXT.md 9 Dec 17:42) | performance | Later (after the pause) |
| RD-1745 | About 3 minutes a day in all; the same system with or without coaching (17:45) | performance | Later (after the pause) |
| RD-1747 | The Strategy step starts from what people will do; the app groups their actions into Strategies (17:47) | performance | Later (after the pause) |
| RD-1749 | The plan's three questions (Big Goal, how it's measured, what you'll do and how often) flowing into Today, This week and Upcoming lists (17:49) | performance | Later (after the pause) |
| RD-1750 | Existing plans carry over in full, nothing lost (Trevor's shape), with a migration test and a read-only count on live first (17:50) | performance | Later (after the pause) |
| RD-1751 | Sprints optional: sprint mode a switch in Settings, off by default; the weekly debrief for everyone (17:51) | performance | Later (after the pause) |
| RD-1753 | Everywhere that asks for a Strategy asks "Which Objective does this help?" instead (17:53). The Strategy-optional fix (B378, 22:22 point 3) still goes in now | performance | Later (after the pause) |


## Cycle 31 (10 Dec, NEXT.md 23:22, 22:41 and 22:39; lead and five helpers)

| Id | What | Area | Status |
|---|---|---|---|
| FM18 | (a, J1) Two tabs move one session: the stale tab is refused, "This session was changed in another tab. Reload to see it." | booking | built (cycle 31, booking: `saveRowsIfUnmoved`, one moved notice only; suite c31-booking; M45 re-walked Right) |
| FC22 | (wrong words) An automation's to-do keeps "[first name]" | leads | built (cycle 31, clients: `fillTodoNames`; C50 re-walked Right) |
| B390 | (a, J1) At 390 the Breathe button covers the client's Book button (NEXT.md 23:22 called it B380; that id was taken) | booking | built (cycle 31, booking: the step's buttons are kept above the band; corners and centre pressable at 390; suite c31-booking) |
| B391 | (a) "Keep as a client" after "End after their last session" leaves the agreement ending early (`ClosePage.jsx` `keepClient` clears only `close.ends_on`) | clients | built (cycle 32, items: Keep cancels the close's early end, "Let {first} know" when they were told; c32-items clean twice) |
| B392 | (a, money, J3) A Chicago coach after London midnight can't mark an invoice settled today ("Pick a day from when the invoice was sent.") and a refund is refused: `settleDayProblem` (`settleByHand.js`) compares the coach's today with a London/UTC `issued_on` | invoices | built (cycle 32, money: `settleFloorDay` on the coach's clock; c32-money 8/8, suite c32-money and c26-money clean twice) |
| B393 | (a, rule 10) `scroll-behavior: smooth` ignored Reduce motion (`src/index.css`) | design | built (cycle 31, lead; `c31-reduce-motion-scroll.test.mjs`) |
| B394 | (polish) `overflow-x: hidden` on html and body stops `position: sticky` on client pages (`src/index.css:77`) | design | Later (pause, 9 Dec) |
| B395 | (a, never type what could be picked) The After-action review's commit Time box takes typing ("Type a time like 14:30." in coral); the Time audit's is pick-only | client tools | built (cycle 32, tools: `BoxAndWhen pickOnly`; c28-commits clean twice) |
| B396 | (test, J3) Invoicing scenarios: organisation and sponsor cases count an extra currency pick when another scenario has changed or just made the shared organisation's billing profile (17 to 26 in the full set); give each scenario its own organisation, or load the profile before New invoice opens | scenarios | built (cycle 32, scen: each scenario its own organisation and sponsor; full invoicing 237/240, 0 over the best tool's steps, against the bar of 217 and 17) |
| B397 | (polish) A coach's ItemPanel opened in the first second after a reload can hold stale times; a save is now refused, but the panel doesn't refresh | booking | Later (pause, 9 Dec) |
| B398 | (polish) On a phone the client's Book and Move to buttons are outlined, not the black main button | booking | Later (pause, 9 Dec) |
| B399 | (polish) A straight-in or guest "Today" picked between 00:00 and 03:59 is the calendar day, not the app's day (time-zones rule 13) | guests | Later (pause, 9 Dec) |
| C31-SUITES | The full suite on `next` 3f51dc28 (327 runs): failures to triage by cause (stale expectations after the 04:00 app day and later decisions, or bugs); see REPORT-cycle-31 | testing | partly (cycle 32: every failing run from cycle 31 and the cycle 32 full suite outside coach-screens, compare-m11, journeys and journeys-week now clean twice alone (money 8, setup 8, cal 17, screens 9, triage 19); left: B415, B413) |
| B400 | (a, J8, privacy on a shared screen) The Tools page listed other people's saved objectives and emails under the search (NEXT.md 10 Dec 00:22 point 2, called B391 there) | guests | built (cycle 32, items: "Saved from your links (3)" behind one line; c32-items clean twice) |
| B401 | (J10, rule 13) Working hours while away said the zone twice (00:22 point 3, called B392 there) | time zones | built (cycle 32, items) |
| B402 | (a, J3) "Invoice to the wrong person" in the scenarios, `undefined` payer (01:22 point 2, called B393 there) | invoices | built (cycle 32, scen: a driver fix; the driver picked "Add … as a new organisation"; no wrong-person case left in the full invoicing set) |
| B403 | (a, J3) "Invoice email not sent", 0020 and others (01:22 point 2, called B394 there) | invoices | built (cycle 32, scen: a driver fix, it read the row between draft and send; 0020, 0029, 0113 pass) |
| B404 | (a, J1) booking-0236's move not kept; "day not pickable" on today (01:22 point 3, called B395 there) | booking | built (cycle 32, scen: driver fixes; today stays pickable, unit `b404-move-across-clocks` 3/3; full booking 240/240) |
| B405 | (a, J1, wrong signal) FM18's refusal showed as a success toast over a sheet with Save live (02:22 rule 9 point 4) | booking | built (cycle 32, items: "This session was changed somewhere else." with Reload at the sheet's top, Save off; c31-booking tabs clean twice) |
| B406 | (a, J1) A time typed in a time box and left by pressing Save was lost (`handOnPress`, clockTimes.js) | booking | built (cycle 32, cal; cal-breakit odd-times "9") |
| B407 | (a, wrong words) A Discovery call's lines said "Discovery's time" and its cancel note began "Hi Discovery," (`entryPerson`, calendar.js) | booking | built (cycle 32, cal; c32-cal-suites unit) |
| B408 | (a, J6) The commit day control used the device's date, not the app's day (04:00), so "Today" after midnight filed tomorrow (`CommitDay.jsx`) | client tools | built (cycle 32, tools) |
| B409 | (a, wrong signal) Hovering a disabled main button made it look live on a laptop (`buttons.css`) | design | built (cycle 32, items; c31-booking's "faded" check) |
| B410 | (a, J3) On a phone, Mark as settled's check opens in "What you can do" below the fold; the press seems to do nothing (`InvoiceSent.jsx` ~216 and ~232) | invoices | built (cycle 33: a SlidePanel over the invoice, a sheet on a phone, as Stripe's Mark invoice as paid; 10:22 answer 4; c33-r2money, every part in view at 390×844 and 1280×900) |
| B411 | (a, J1) The calls-a-day setting can't go above 5 (`calendar.js:1923` `Math.min(... MAX_CALLS_A_DAY ...)`, 185's `_cal_free_times` `least(coalesce(p_day_limit, 5), …)`); needs a migration | booking | built (cycle 33 agree: 1 to 12 calls and No limit; migration 193; c33-calls-a-day 15/15 ×4 runs ×2) |
| B412 | (a, steps, J2) In the agreement builder, Edit from the check on "How will … settle it?" shows Next and walks the later Money questions instead of returning to the check (`Builder.jsx` ~407 `nextLabel`) | agreements | built (cycle 33 agree: `afterCheckEdit`; Save my edit returns to the check; c33-check-edit 16/16 ×4 runs ×3) |
| B413 | (check first) journeys-week: the Daily review no longer finds the to-do "Draft the trustees' mandate proposal" to tick, then stops | client tools | built (cycle 33 day: a stale driver (B223's 400ms guard, B378, cycle 6) and one portal bug: the review's tick missed loose to-dos; journeys-week 164/164 ×3) |
| B414 | (polish) c04's calendar at 1280: the weekend columns' "Set hours" links sit over the Sat and Sun names in the sticky header | booking | Later (pause, 9 Dec) |
| B415 | (testing) coach-screens' remaining groups after the cycle 32 split (run1: 6 failures; associate and phone groups not rerun), compare-m11 (decision citations for 7-day week, new aria names, workshop lines), journeys (phase 2's old Build your plan walk); the design breaks coach-screens found: two help lines on Settings › Booking, Add client and Finances' export, the calendar arrows "cut off" and 1.5px low, the "60 minutes" switch edge at 1.32 to 1, Finances' "Search invoices" box 40px, "£0/month" read without "per month" | testing | partly (cycle 34 tests: compare-m11 clean ×2; coach-screens 21 of 24 runs clean, 6 real failures left as B467 and For Claude; journeys 12/5 unchanged, B471) |
| B416 | (b) A guest link makes a lead in New with no next step (sweep slice 1's "B229's family", cycles 25 and 30) | leads | Later (pause, 9 Dec) |
| B417 | (words) The Discovery panel says "Discovery call" in its label and again in its title | booking | built (cycle 33 r2cal: the title is the person; the label keeps Discovery call; 09:22 answer 3) |
| B418 | (polish) The day view at 1280 shows "Week" chosen in the Month/Week switch | booking | built (cycle 33 r2cal: Day, Week, Month; 09:22 answer 4f; c33-undo-cancel) |
| B419 | (polish) GuidedTool's 400ms answer guard also holds presses inside a calendar pop-up opened from the step (`GuidedTool.jsx` `guardAnswer` ~735) | client tools | Later (pause, 9 Dec) |
| B420 | (a, J3) The credit-note email not sent in 3 full-set cases (0036 and others, cycle 32 final full set); earlier invoicing-0115 once; after a refund the page still said "Invoice settled" 12 seconds later (0009, 0151) | invoices | built (cycle 33 moneyb: the missing emails were a driver race on the credit note's number (the server sent every one); the 12-second 'Invoice settled' was the portal's, now immediate; invoicing full set rerun 239 of 240, 1 a page.goto flake) |
| B421 | (a, J1) Book a call's refusal sat under "How long?"; now "Choose who it's with to carry on." under its own box, with focus (02:22 answer 11) | booking | built (cycle 32, items; c32-items) |
| B422 | Words of 00:22 answers 5, 10 and 11: "Link copied …", the night ask naming both days, "Password set … Authenticator not on yet.", the Agree words and the sponsor reminder's subject | words | built (cycle 32, items and setup; unit tests) |
| B423 | (a, J1 and J10) A client with no zone fell back to the coach's travel zone (073, 103, 118; migration 188), and working hours dragged while travelling saved the wrong time | time zones | built (cycle 32, zone: 188, hours-drag-away 6/6, c32-zone 46/46 twice) |
| B424 | (J8) Straight in: the saved page titled by the tool, "For Ava Lindqvist." with ×, the Health Check's "One small next step" (migration 191); Get unstuck's empty step and "On … at …" / "By …" (00:22 answers 6 and 7) | guests, client tools | built and walked (cycle 33 r2walk: c30-straight 640+390 149/149 twice, straight-in 87/87 twice; visitors Rowan and Imani; rule 13 met) |
| B425 | Currency for a new invoice to a self-paying client: saved, engagement's, last invoice's, then the place; "Currency: CAD · Edit"; saved on first send (migration 189; 02:22 answer 3) | invoices | built (cycle 32, scen; client-currency 5/5, c32-client-currency clean twice; 0014, 0057, 0072 pass) |
| B426 | Go-live: `go-live-migrate.sh` part 4 (094 to 191) and `check` to 191; one 147 (the hotfix's); TEST-MIGRATIONS-147-hotfix.sql and the 188-to-191 file | go-live | built (cycle 32, zone and lead; proved on PGlite: 25 passes, 0 failures) |
| B427 | (a, money, J3; sweep slice 2 S32-1, M57 Wrong) An organisation's invoice for a client on "A set number of sessions" billed to the organisation reads "Total 1 hour, £0" and Send asks for an hourly rate: `pricedLines` takes the engagement's price only for `pay_as_you_go` (`src/lib/agreements/orgInvoice.js:74-75`, `orgBilling/NewInvoice.jsx:92`, `api/_routes/coach-billing.js:1468`) | invoices | built (cycle 33 moneya: `engagementSessionPrice`, any kind billed to the organisation; never £0; a missing price on its own row with its box; c33-moneya 33/33 ×4) |
| B428 | (a, wrong words, J5; sweep S32-2, M52) Money › By client lists PRACTICE-0009 under Calder Wolfe Racing though it's billed to Freya Lund (`Finances.jsx:465`; B377's family) | Finances | built (cycle 33 moneya and r2money: one payer rule, `payerOf`/`payerRecord`, for By client and the export's Who and Where they live; 10:22 answer 2) |
| B429 | (a, wrong day, client; sweep K64) The Daily plan works out "today" from the device's zone before the saved zone is read; a Chicago device on a London account at 23:41 filed Thursday's plan on Wed 9 Dec (`PlanMyDay.jsx:151`, `appDay.js:11-15`); check the Daily review and Home too | client tools | built (cycle 33 day and r2day: `dayZone.js`, `AppTodayGate`; Daily plan, review, debrief, wind down, Home, Monthly review, Dashboard, Peak moments, Travel plan; c33-day 17/17 ×6, c33-r2day 86/86 ×2) |
| B430 | (likely a, J7; sweep S32-4) 099's paid-alert trigger fires on every paid invoice inserted, so the Stripe history import would flood the bell and What's happened (`099_…:493`); skip `source = 'stripe_history'` and old paid dates (a migration) | coach alerts | built (cycle 33 alerts: migration 192; 96 imported paid invoices raise nothing, a real payment one; c33-alerts 67/67 ×3; on the import's before-live list) |
| B431 | (polish, J3 path; sweep S32-3) At 390 Finances › Invoices drops the "Due …" dates | Finances | built (cycle 33 moneyb: every row keeps Due or overdue at 390, `INVOICE_ROW_DROPS`) |
| B432 | (a, J8) A guest's claim into a brand-new account ran before the account's zone was saved, so a Dubuque guest's "Today" step was filed on London's day (`claimRules.js` `first`, `zoneInStep`) | guests | built and walked (cycle 33 r2walk: Dubuque and Sydney guests, real time and shifted clock, 390 and 1280, 8 runs 10/10; rule 13 met) |
| B433 | (check first) Add client's fast subset moves by one setup step between runs of the same code (0041, 0048, 0073, 0087, 0105, 0115 one over the best tool at 07:xx, passing at 05:xx); likely a date-dependent step | testing | built (cycle 33 scen: shared organisation names across Add client scenarios (run order), and a double press of Sign and send under load; each scenario has its own organisation; identical results across runs) |

## Cycle 33 (10 Dec, NEXT.md 10:22, 09:22, 07:22 and 06:22; lead and thirteen helpers in two rounds)

Numbers B434 to B445 are Claude's (09:22 and 10:22). The helpers' commit messages and some test titles used the lead's provisional numbers: lead B435/B436/B437 (void, settled, bare zero) are B435; lead B438 is B436; lead B439/B440 are B437.

| Id | What | Area | Status |
|---|---|---|---|
| B434 | (a) The weekly debrief's commit pre-picked the first Strategy (06:22 point 6) | client tools | built (cycle 33 day: "Which Strategy does it serve? (optional)", None of these; left empty it files on Monday with no Strategy; c33-day) |
| B435 | (wrong words) A voided invoice said "Due …"; a Settled row said "4 days overdue"; the debrief and its PDF showed 0% with nothing logged | invoices, client tools | built (cycle 33 moneyb and day; c33-moneyb 126/126 ×2, c33-day) |
| B436 | (a, J2) Instalments in a package: a workshop couldn't be invoiced in instalments (`KIND_WAYS.workshop`); the agreement said "in full, up front" | Add client | built (cycle 33 scen: the pick, 2/3/4/6/12, the first drafted from the engagement, the agreement in instalments; all 10 lost both instalment causes; 2 of 10 pass outright, 8 fail on other rows' causes: setup steps, one usual length) |
| B437 | (rule 11, J10) Time zones one step over Google Calendar (48), and 7 driver stops | time zones | built (cycle 33 scen: the benchmark was wrong (it left out opening Book a call and Google's month presses; benchmarks.md lists Google's steps); the stops were full days from other scenarios' planted sessions; 48/48 and fast timeZones 41/41) |
| B438 | (dead end) After Keep, the close page asked "When does it end?" again | clients | built (cycle 33 r2close: Keep goes to the client's page with the toast) |
| B439 | The "Let Dana know" tick sat apart from Keep | clients | built (cycle 33 r2close: one "Planned" card, the tick straight above Keep) |
| B440 | c04's "Use Chicago time while you're there?" came before everything | time zones | built for the coach (cycle 33 r2close: `ZoneLine`, a calm line at the top); the client's question is still a sheet (For Claude) |
| B441 | "CAD" with no reason | invoices | built (cycle 33 r2close: "Currency: Canadian dollars (CAD), as Priya is in Toronto · Edit"; the other reasons' words wait for Claude) |
| B442 | (J6) At 390 Home's to-dos sat below the fold | client Home | built (cycle 33 r2day: Today first, then What needs you, Upcoming, …; first to-do above 844) |
| B443 | (a, J1) Undo after Cancel the session: the call's row refused, the refusal swallowed, the cancellation still sent | booking | built (cycle 33 r2cal: restore by table order; a refused Undo says so and re-applies the cancel; migration 194 withdraws the unsent notice; c33-undo-cancel 5/5 ×2, 158 checks; booking scenario dimension not added, see the report) |
| B444 | (wrong words, dead end; FC18) Needs you said "It hasn't been sent yet." for an unwritten summary; a change row said "3. Your investment" | Needs you | built (cycle 33 r2money: "Write Dana's summary", opening the box focused; "Your investment") |
| B445 | (words) "Use Owen Pryce as the buyer" | organisations | built (cycle 33 r2money: "Make Owen Pryce the billing contact") |
| C33-AGREE | (09:22 answer 4a) A per-session agreement with no price was refused only at Sign and send | agreements | built (cycle 33 r2close: "Add the price of a session." on the fee row with its box; Sign and send sends nothing until then) |
| C33-HELP | (09:22 answer 3) Two help lines on Settings › Booking, Add client and Finances' exports | words | built (cycle 33 r2close: one sentence and an ⓘ panel each, six help keys) |
| C33-END | (09:22 answer 4e) End today had no check | clients | built (cycle 33 r2close: "End Dana's coaching today?" with Keep as a client and End today, when it cancels or ends anything) |
| C33-SEED | (09:22 answer 4k) A lasting seed on a set Monday for the coach suites | testing | built (cycle 33 r2seed: 84 coach suites at Wed 9 Dec 09:30 London; 9 own-clock suites keep the real date; c33-set-week 9/9 ×3) |
| C33-STORM | (a) A failed settings read was retried about 450 times in 6 seconds | sync | built (cycle 33 r2day: `onlineRefreshWait` on the sync back-off; 10 to 14 requests in 10 s) |
| B446 | (dead end, J8) The straight-in saved page offers no way to make an account, so the claim (B432) only works if the guest finds sign-up alone (`StraightIn.jsx` SaveEnd, the return email) | guests | to do (12:22 q: yes, now: "Create my free account" with the email carried over, under "Saved." and in the return email, as GuestLink's end does) |
| B447 | (a, wrong words: a time) The cancel check says "10:00 am" for a coach on 24 hours (`sessionNotice.js:150` `cancelQuestion` ignores the 12/24 setting) | booking | built (cycle 34 fixa: `cancelQuestion` uses `wallClock` in the coach's zone, 24-hour as rule 12; both cancel routes; c34-fixa-cancel 4/4 ×3 incl. merged) |
| B448 | (a, wrong day) The Monthly review's date is the device's calendar date, so Grace's December review reads "Monday 30 November" (`CheckIn.jsx:1211`) | client tools | built (cycle 34 fixa: `checkinDoneDay` on the saved zone, the date and month agree; Grace in Chicago at 23:45 on 30 Nov; c34-fixa 3/3 ×3) |
| B449 | (wrong words) The Dashboard's "Average of finished weeks" shows a bare 0% with no finished week; the debrief's numbers screen shows "0 of 6 0%" per habit (`debrief.js` `habitTotal`) | client tools | built (cycle 34 fixa: "Not logged", "Your score starts with your first log." in place of 0%; Week 1 gives way to This week; `bare-zero` clean) |
| B450 | (rule) StraightIn's save mistake is a boxed `ds-error` with "!" (`StraightIn.jsx:333-336`); should be MistakeLine | guests | built (cycle 34 rules: every boxed "!" mistake now `ErrorMessage`; design check `mistake-mark`) |
| B451 | (rule) The guest Get unstuck frame shows "Step 6 of 7" and a small left Next (Guided tool frame, 8 Dec 04:25 answer 13) | guests | built (cycle 34 rules: Next full width at every width, signed in and guest; straight-in keeps its visible "Step n of m" per 9 Dec 17:55 point 4: For Claude) |
| B452 | (a, wrong words: money) A workshop paid "a deposit, then the rest" makes an agreement that says "in full, up front" (`fromEngagement.js` ~270) | agreements | built (cycle 34 agree: the agreement, Read and PDF say "a deposit of £1,200 at signing, then the rest, £2,800, on Fri 22 Jan 2027", `oneoffSettleWords`; c34-agree 214/214 ×2) |
| B453 | (a, J2) A workshop's "When is it?" defaults to today and can be sent unchosen (`engagementParts.jsx:245`) | Add client | built (cycle 34 agree: a workshop's day starts empty; "Choose the day of the workshop to carry on." under the picker; driver picks the day, setup benchmark +2: For Claude) |
| B454 | (tap) New invoice's "Edit the currency" is 29×44 (`CurrencyEdit`) | invoices | built (cycle 34 rules: invisible 44 by 44 ::after on Edit) |
| B455 | (bug) Coach ⓘ panels save hidden help to person settings, not `coach_settings.hidden_help` (`Explain.jsx`) | coach | built (cycle 34 rules: `HiddenHelpContext` puts a coach's hidden help in `coach_settings.hidden_help`; earlier hidden help shows once more) |
| B456 | (check first) The coach phone header at 390 shows the glass but no crosshair | coach | checked, not a bug (cycle 34 rules: under 600px the bottom bar's More is the menu, follow-up 17; crosshair from 600 to 1023px; c34-rules checks both) |
| B457 | (check first) The Leadership Sprint (6 sessions) reads "7 sessions (every 2 weeks)" on the check, recounted from the start date | agreements | checked, not a bug (cycle 34 agree: the Leadership Sprint package is 7 sessions; a set number keeps its count; fixed period on a package: For Claude) |
| B458 | (testing) `page.goto … ERR_ABORTED` flakes in the invoicing driver (0099, 0128, 0139) and t4-calendar; cycle5-money-needs' Undo check at a fixed 14 s | testing | built (cycle 34 tests: `tests/steady-goto.mjs`; cycle5-money-needs waits for the server's state; invoicing fast 55/55 ×2, 0099/0128/0139 3/3 ×2) |
| B459 | (polish) The agreement check says the up-front choice twice; B143's two "monthly" lines; the Dashboard's "Week 1This week" at 390; the Engagement fold's workshop "Starts" and no instalment count; Needs you's "Write …" said twice in its detail | polish | Later (pause, 9 Dec) |
| B460 | Quick add for a later week with no Strategy can't be undated in a week: `todos` needs a sprint for a week (028) and no-Strategy to-dos never join a sprint week (134) | client tools | to do (12:22 a: option (a), `todos.planned_week_of` (the Monday), "Week of Mon 14 Dec" until a day is picked; in the 195-on test file, stop for Tim to run it on test) |
| B467 | (a by the sweep's reading, J1; S34-2) A client whose agreement is paused can still book: Ava's booking link offers times inside an open pause (`api/_routes/one-click.js:162`; `my_booking_state()` in 140 has no pause test) | booking | to do (Claude 15:22 point 1: (a, J1); "Coaching is paused until Fri 15 Jan. Ask Alex if you'd like a session before then." (open-ended: "Coaching is paused. Ask Alex if you'd like a session.") with no times on the one-click link and My coaching; the database refuses a client booking inside a pause (`paused`) in the 195-on test file; the coach can still book; pass test: unit test on the state function's pause case, 390 and 1280, RPC refused; walk C15) |
| B468 | (wrong words, J3; S34-3) A settled invoice still shows its Due row and a void's page line says "…when it's due…" (cycle 33 For Claude 3) | invoices | to do (Claude 15:22 point 2 and 12:22 h: (b, J3); settled: the Due row becomes "Settled 10 Dec · Bank transfer", the page line drops "when it's due"; a void reads "Here's where it went and that nothing is owed."; pass test: PRACTICE-0036 settled has no Due row at 390 and 1280) |
| B469 | (words, client; S34-C1) Home's peak moment button reads "Review it" with nothing naming the moment (`peakMoments/model.js:559`, `:573`; `Home.jsx:514`, `:575-579`) | client Home | to do (Claude 15:22 point 3: (b); "Review “World Rowing Cup regatta final”", the lead-up "Plan for “…”", one line with an ellipsis at 390) |
| B473 | (wrong words) A funded client's Read and PDF lose a workshop's day: the funded version keeps a fixed list of terms keys with no `oneoff` or `work` (064:508, repeated in 072 and 086; `OneClickPage.jsx:130`) | agreements | to do (cycle 34 For Claude 1, not yet answered; wrong words: build the safe form, keep the day and place, never the money, migration in the 195-on test file) |
| B474 | (words) A workshop is asked "Where are the sessions?" (`engagementParts.jsx`, the place field) | Add client | to do |
| B475 | (polish) New invoice's currency line has a tall gap on a phone (`engagement.css:23`, `.ds-link` min-height `design.css:472`); straight-in's "Email me a link…" isn't full width on a phone | polish | Later (pause, 9 Dec) |
| B476 | (bug) The call-reminder toast covers Settings' side list at 1440 (`CoachApp.jsx:382`) and "Saved" covers Contacts' sticky headings at 400 (`toastPlace.js`) | coach | to do |
| B477 | (rule 2, J1/J6) A custom repeat's Every is typed, not picked (`calendarPanels.jsx:410`) | coach calendar | to do |
| B478 | (rule, squeeze) The Dashboard's Outcome Objective row squeezes its name to a word a line at 390 beside its value (`Dashboard.jsx`) | client tools | to do |
| B479 | (check first) A saved Monthly review offers "One next step" after its commit made one, and has lines like "Small, regular pleasures lift mood fastest." (no research for clients?) (`CheckIn.jsx` Results) | client tools | to do (check first) |
| B480 | (testing) journeys' journey 1 drives the old Build your plan; rewrite it onto today's builder and Start a sprint (journeys 12 of 17) | testing | to do |
| B481 | (polish) S34-1 a typed "17:" is refused (`clockTimes.js:36`); S34-C2 the conversation's to-do "Have the conversation, In the small meeting room" (`commitTodo.js:117`); S34-C3 three tools close with "Saved." only; no toast after the weekly review's Finish; "Chloe Martin 4 days overdue" with no separator; an empty What needs you keeps View all | polish | Later (pause, 9 Dec); S34-1 moved to B470 and S34-C3 to B333 (Claude 15:22 points 6 and 7) |

## Cycle 35 (10 Dec, NEXT.md 15:22 and 12:22)

Cycle 34 started at 12:23 and never read 12:22, so it numbered its new rows B461 to B472, which Claude's 12:22 and 15:22 had already used. Claude's numbers win (as cycle 33's note above): cycle 34's B461 to B472 are now B467, B468, B469, B473, B474, B475, B476, B477, B478, B479, B480 and B481 (cycle 34's commits and REPORT-cycle-34.md use the old ones).

| Id | What | Area | Status |
|---|---|---|---|
| B461 | (a, money; 12:22 e) A workshop in instalments: the rest must be drafted monthly from the first payment (signing), not from a month after the workshop day, and the agreement lists the same dates | invoices | to do (pass test: a workshop three months out in 3 instalments drafts on signing day, +1 month, +2 months, and the agreement lists the same dates) |
| B462 | (a, money; 12:22 f) Split funding: the organisation is charged only its share, shown as "(60% of £150)", as `splitDraft` does | invoices | to do |
| B463 | (12:22 k) B440 for the client: the same calm zone line at the top of the client frame, not a sheet in front; one line on a phone as B464 | time zones | to do |
| B464 | (12:22) The zone line on a phone is one line, "You're on New York time. Use it · Keep UK time"; the "move my booking hours too" tick asked only after Use it, as Google Calendar's banner | time zones | to do |
| B465 | (Need, 12:22) The debrief's commit gets Quick add's day and time pickers (Dana typed "Monday 07:00"); only this field changes | client tools | to do |
| B466 | (wrong words, J1; 12:22) Every second time names its place ("16:00 UK · 10:00 Chicago"), on the day list, the month list and the item | coach calendar | to do |
| B470 | (b, J10; 15:22 point 6) A highlighted time that Enter refuses: `parseTyped` reads "17:" and "9:" as the hour; both in the `time-pick` test | time pickers | to do |
| B482 | (12:22's decided words, moved out of B459 or answered on built rows) g: the settle sheet reads "This marks the £300 still owed as settled."; m: End today's check uses the name ("This ends Dana's coaching today and lets Dana know."); m: Sign and send with no price stays live and opens the price box with "Add the price of a session first."; n: No limit first in the calls-a-day picker (B411); r: B143's change line "Invoicing changes from after each session", the package's price wins with the fee row "Package of 6 sessions, £900", the agreement check says the up-front choice once; s: Finances' one-off cost "Type today's rate" (B375); 4: Needs you's "Write …" said once in its detail, "Open the write-up" | words | to do |
| B483 | (testing; 12:22 p and t) The booking set's "cancel then Undo, told and not told" dimension (B443), and `stand-in.mjs` on the set week, with one fresh baseline in the full-set cycle 35 (before and after on the same seed) | testing | to do |

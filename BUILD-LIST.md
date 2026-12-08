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
| ST | Scenario generator, runner and the baseline on main (SCENARIOS-baseline.md); drivers for `next` merged (7 Dec evening) | fast set run on `next` in cycle 1 (before and after); the full set on `next` still to run (cycle 5, or before any merge) |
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
| S12 | FM14, FC11: polls email nobody and confirming sends no invite; workshop registration sends no confirmation or invite | stops the job | Doodle, Luma |
| S13 | FC12, FC13: Add a lead is name only, and winning a lead drops its organisation, value and zone | slows it | Pipedrive |
| S14 | FP1, FP2: a Health Check partner can't resend, remind, copy again, end a link or recover the code, and gets no PDF or name | slows it | Typeform, DocuSign |
| S15 | FM2: only 30, 60 or 90 minutes can be booked | slows it | Calendly |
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
| 61 | Need | To build | Clients book the length and place of their own engagement (45, 60, 90 or 120 minutes, Zoom, phone or in person), not only 30, 60 or 90 on Zoom |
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
| SC6 | Discovery and group sessions can't be booked from Book a call | — | to mark |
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
| CT | Every category and tag list can be added to and edited (NEXT.md 19:22): "Add 'Coaching books'" in each picker; Rename, Colour, Hide from each row; Settings › "Categories and tags" with reorder, Rename, Merge, Hide; renames everywhere, hidden kept on past items, a delete in use asks where to move; defaults stay, each coach's lists their own. The 34 fixed lists are in FIELDS.md (only 5 can be added to today) | Notion select, Todoist labels | to write: add, rename, merge, hide and delete with items attached, at 390 and 1280, plus scenarios | — | to do |
| AP2 | The place picker with nothing typed offers recent and saved places and Browse by country; sound-alike matches; busiest airports first (NEXT.md 18:58) | Google Flights | to write | TZ | to do |
| FL | FIELDS.md: 961 fields read from the code, the fixed lists, and `scripts/check-fields.mjs` in the build (no new raw date or time box, or typed place, zone, currency or person) | — | `tests/performance/fields-guard.test.mjs` | — | built (cycle 2); its 31 bugs are F1–F31 below |
| RT | The 19:25 rules: coach to-dos' grey "Overdue since …" and four grey and black flags are confirmed (coach-portal.md rules 16 and 60, CLAUDE.md); the calendar tile's coral mark for a timed p1 to-do is gone | Todoist | `tests/design/coach-todo-flags.test.mjs` | — | built (cycle 2) |

## From FIELDS.md (cycle 2), to do (severity: 1 stops a job, 15 slow it, 15 polish)

| Id | Field | Page | Rule broken | Fix | Severity |
|---|---|---|---|---|---|
| F1 | Starts, Ends | Coach calendar event panel (calendarPanels.jsx) | time typed | TimePick (doc item 4) | slows it |
| F2 | The new time; What time? | Coach session Move (SessionPage.jsx, sessionParts.jsx) | time typed | TimePick, the client's zone beside it | slows it |
| F3 | Starts (another time) | Coach Book a call (BookCall.jsx) | time typed | TimePick | slows it |
| F4 | Day, Starts, Ends | Coach Add workshop (ClientPanels.jsx) | date and times typed | DatePicker and TimePick | slows it |
| F5 | Time, if it has one | Coach to-do panel (todoParts.jsx) | time typed | TimePick | slows it |
| F6 | Commit time | Client Draft 6 tools (Draft6Parts.jsx) | time typed | TimePick | slows it |
| F7 | Workshop date | Coach workshop page (WorkshopPage.jsx) | date typed | CalendarPopover | slows it |
| F8 | First day, Last day | Coach Settings › Away and Add cover | dates typed | DatePicker range | slows it |
| F9 | Renews on; Expires | Coach organisation page | dates typed | DatePicker | polish |
| F10 | Its day; The day | Coach Leads next step / to-do (LeadPanels.jsx) | dates typed | DatePicker or day chips | slows it |
| F11 | Leaves, Lands | Client travel plan (TravelPlan.jsx) | date and time typed together, in the device's zone | DatePicker and TimePick in the airport's zone | slows it |
| F12 | Date in a table cell; board card date | Coach Clients, Leads, Network tables; Boards | date typed | CalendarPopover | polish |
| F13 | Where is it?; Location; Place | Coach Book a call, calendar event, workshop | venue typed with nothing to pick | Recent places, the client's city, the office, then free text | polish |
| F14 | Who is it for? | Coach single-use link (BookCall.jsx) | person typed | Search and pick from clients and leads, plus "Someone new" | slows it |
| F15 | Which organisation? | Coach Add lead / Edit details | organisation typed | OrganisationPick | slows it |
| F16 | Who referred them? | Coach Leads | referrer typed, matched by exact name | Search and pick from the Network and clients | slows it |
| F17 | Which organisation? | Coach Send a tool › Health Check | organisation typed | OrganisationPick | polish |
| F18 | Invited | Coach Book a call, calendar event | guests pasted as text | Google-style Add guests | slows it |
| F19 | Birthday, day | Coach client page | day typed beside a month list | one day-and-month pick | polish |
| F20 | Amounts and rates (10 fields) | Coach Finances, invoices, org billing, engagements | money typed in 5 different components, some with no currency | one money field with its currency | slows it |
| F21 | One-line TextField with a limit | all sides | cuts typing silently | the same count as TextBox | polish |
| F22 | 74 boxes with no length limit | all sides | a general error past the database's limit | limits said | polish |
| F23 | City or airport | Client travel plan and Peak moments | its own short list | the one place picker | built (cycle 2, AP) |
| F24 | When and where | Give difficult feedback's commit step (client and guest) | "when" typed in a sentence | DatePicker and TimePick | slows it |
| F25 | Engagement kind labels | Coach client page, organisation page, admin client | two label lists disagree | one label list | polish |
| F26 | Choices, one on each line | Coach Settings › Tags and fields | options typed in a textarea | rows with add, rename, remove (NEXT.md 19:22) | polish |
| F27 | Unit | PersonalOperatingPlanEdit/Review.jsx (not routed) | dead pages | delete both files | polish |
| F28 | Organisations tab | Coach Clients › Organisations | no search or paging | sort, search, Show more | polish |
| F29 | Past clients | Coach Clients › Past | no search or paging | sort, search, Show more | polish |
| F30 | Guests | Coach Guests | no search or paging | search, Show more | polish |
| F31 | Billing address | Coach org billing and record | one box, country not picked | Stripe's address shape | polish |

## Bugs found in cycle 2 (sweep slice 2 and lane 2), to fix first in cycle 3

| Id | Bug | Where | Status |
|---|---|---|---|
| B10 | Today's "View the invoice" opens the client's history search for "invoice", not the overdue invoice | `overdueRows`, `src/lib/coach/agreements.js` | built (cycle 3: opens `/coach/invoices/<id>`; `cycle3-bugs.test.mjs`, `tests/cycle3-bugs/screens.mjs` 53 of 53) |
| B11 | The overdue line shows any currency but US dollars as pounds (CA$1,200 read "£1,200") | `agreements.js` | built (cycle 2: `invoiceCurrency`; `cycle2-sweep-bugs.test.mjs`) |
| B12 | Switching on per-session or organisation invoicing drafts every held session since the engagement began; invoices with no session link (all Stripe-imported ones) never count as billed. Samir got 9 drafts back to February; Harbour Rowing 3 months though it paid £9,000. Must be settled before the Stripe import runs on live | `sessionsToBill`, `src/lib/coach/engagementInvoice.js` | for Claude (how far back), then bug |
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
| SU | The set-up carries (NEXT.md 20:35's rule 9 catch): the client's zone, currency and payer carry into the engagement, the agreement and the first invoice; New agreement made from the engagement and linked to it (104: `agreements.engagement_id`, `client_profiles.cc_email`); "Works at" apart from "Funded by"; "Copy emails to" for an assistant. Owns F16.3's and F17.2's causes `setup:zone-typed-again`, `setup:price-set-in-pounds-first`, `setup:agreement-not-linked-to-the-engagement`, `add:`/`setup:sponsor-is-not-the-employer`, `add:no-second-email` | Stripe and HubSpot new customer | `tests/performance/setup-carry.test.mjs` 8 of 8; browser test `tests/coach/setup-carry.mjs` to write | AC | **building, NOT merged** (branch `worktree-agent-a71464a20eb35fd46`, b0be47cf): in its rerun New agreement never opens for a client funded by an organisation (5 of 7 runs stopped), so it stays off `next` until that's found; first thing in cycle 4 |
| B23 | Finances › Invoices' panel offers only Copy link and Open Stripe's page, never Refund or Void | `FinancesMore.jsx`, `financeParts.jsx` | built (cycle 4: one flow, `useMoneyBack` in `MoneyBack.jsx`, in the sent, settled and overdue panels; cycle4-refunds B, C) |
| B24 | A part-settled invoice can't be refunded (only fully paid), though Void says "refund that part instead" | `oneOffActions`, `refundOrCredit` | built (cycle 4: refundable up to what was settled; cycle4-refunds A; unit test) |
| B25 | No credit note for an invoice not yet settled (Stripe's credit note lowers what's owed) | refund and credit | for Claude (Void and resend may be enough) |
| B25a | A part refund takes 5 steps where Stripe takes 4 ("Part of it" picked before the amount) | refund step | built (cycle 4: one amount box filled with all of it; part refund 4 steps, full 3) |
| B26 | Harbour Rowing's page says "No engagement names Harbour Rowing as its funder yet" though its agreement funds three clients; the agreement and "Invoices go to" are each listed twice | `OrganisationPage.jsx` | to do |
| B27 | `api/_sessionNotices.js` ignores the error of its last `coach_cal_items` write (Google event, Zoom link, when told): a refused write still marks the notice done, and a later move can make a second Google event | session notices | to do (record it in `app_errors` and retry) |
| B28 | On the stand-in the device's Zoom stand-in still makes its own meeting for calls the server owns (`owns` is only kept for a real connection), unlike live | calSync, stand-ins | to do (test realism) |
| CW | One Copy that copies everything (NEXT.md 20:18): guests' "Copy link and code" with the tool and coach named, "Email it to [name]" (a mailto for now), partner links and single-use booking links the same; invoice links, recovery codes and agreement links were already one Copy | Calendly, DocuSign | `tests/performance/copy-whole.test.mjs`; browser test `tests/coach/copy-whole.mjs` (clipboard, 390 and 1280) still to write; `tests/coach/guest-links.mjs` updated but not in the suite runner and not run | — | built (cycle 3; browser proof to do) |
| TW2 | "Calls with leads this week" (20:35 item 5): Discovery and Connection calls, held or to come, tap to list, each opening the lead; "None booked" | Sunsama | `this-week-booked.test.mjs` 9 of 9; `fu17-today-phone.mjs` 55 of 55 | — | built (cycle 3) |
| OH | Open for calls shows the weekly hours ("Mon to Thu, 09:00 to 17:00, UK time") with Change opening WeekHours in a panel (20:35 item 7) | Calendly | `open-for-calls-week.test.mjs` 5 of 5; browser test to write | BK | built (cycle 3; browser proof to do) |
| NL | Note layouts gone from Settings and its search, the stored data kept (20:35 item 8); Settings has no groups yet, so the Client work regrouping waits for item 35 | — | `note-layouts-gone.test.mjs` 3 of 3 | — | built (cycle 3) |
| IC | The coach icon: the white crosshair on black, no word, the same crosshair box as the client's (20:35 item 3) | — | `tests/design/icons.test.mjs` | — | built (cycle 3; shots `cycle3-shots/D-small/icons-client-and-coach-60.png`, `-180.png`) |
| APP2t | APP2's lasting tests extended (20:35 items 1 and 2): the client app never lands on /coach; at aal1 a coach reads only their own coaches row (054) and Coach portal asks for the code first | — | `two-apps.test.mjs` 8 of 8; coach-auth-flows switch+apps 67 of 67 | — | passed (cycle 3) |
| CM | The coach menu by who people are (NEXT.md 20:30): Today, Calendar, To-dos, Needs you / Clients, Leads, Contacts / Finances; Guests goes (redirect to Leads "Sent a tool"); Send a tool an action on every person and in search and quick add; a new person sent a tool becomes a lead (a migration moves existing guests); "Tools sent" on each person's page; Network becomes Contacts; no "guest" in the coach's words | HubSpot, Pipedrive | to write (NEXT.md 20:30 item 9) | — | to do |
| T4 | Doc item 4, the one time picker (F1 to F5), with drag to move on the Calendar (20:35 item 4) | Google Calendar | `tests/coach/time-pick.mjs` to write | BK, TD | to do (not started in cycle 3) |

- **Cycle 2 (7 Dec evening):** B1 to B8, RV, TT, AP, FL, RT, SR built or closed; B11, B16, B19 fixed; sweep slice 2; report in ~/Downloads/clarity-phase-6a/REPORT-cycle-2.md.
- **Cycle 3 (7 Dec, late evening):** B10, B13 to B15, B17, B18, B20, B21, B22, CW, TW2, OH, NL, IC, APP2t built; SU built on its branch but not merged (New agreement stops for organisation-funded clients); sweep slice 3 4 of 28 walked; report in ~/Downloads/clarity-phase-6a/REPORT-cycle-3.md.

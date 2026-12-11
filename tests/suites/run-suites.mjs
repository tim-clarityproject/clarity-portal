// One runner for the browser suites (build list SR, cycle 2): each suite on a FRESH local stand-in with the seed it
// needs, never a snapshot another suite has written to. For every run in the table below it starts tests/scale/stack.mjs
// from the suite's snapshot, runs the suite (one part at a time, each under 10 minutes), stops the stand-in and keeps
// the suite's output in a log of its own (never printed: a suite's log may hold a token). Then it writes a pass or fail
// summary, JSON and markdown.
//
//   POSTGREST_BIN=<path>/postgrest node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs \
//     [--only fu16,plan-offer] [--runs fu18-todos:390] [--keep-build] [--list] [--api-port 54440] [--app-port 4357]
//   npm run test:suites
//
// Ports (Tim's lane 2 brief, 8 Dec): the stand-in on 54440 (it takes 54440 to 54442: tests/scale/stack.mjs), the app on
// 4357, nothing else. A helper with its own ports gives them with --api-port and --app-port (or SUITES_API_PORT and
// SUITES_APP_PORT), so two runners never share a stand-in; the defaults stay the lead's. Local only: nothing hosted, nothing live, no real email (the build has VERCEL_ENV unset, so the
// portal's Google, Zoom and email stand-ins are on; tests/scale/README.md). Everything it writes goes under
// SUITES_DIR (default <tmp>/clarity-suites): snapshots, the build, logs, screenshots, and summary-<stamp>.json and .md.
//
// The snapshot is the migrations (024 on), then tests/scale/seed parts 5 (the standing accounts) and 6 (Alex Morgan's
// practice, dated to the day it is made), then any SQL a suite adds of its own (`sql` below). Each is cached by a key of
// the migrations, the seed files and the suite's own SQL, and the day, as tests/scenarios/stand-in.mjs keys its own.
//
// The set week (NEXT.md 10 Dec 09:22, answer 4k; cycle 33): the coach suites (tests/coach/*, or `setWeek: true`) run with
// every clock at Wednesday 9 Dec 2026, 09:30 London, in the week of Monday 7 Dec (tests/clock-shift.mjs): the stand-in's
// database and sign-in, the suite's Node and its pages. Their snapshot is seeded at that moment too (seed part 6's BASE
// moved by exactly two weeks), so every run sees the same week, whatever day it runs. A suite that sets its own clock
// (clock.install, setSystemTime, setFixedTime) or says `setWeek: false` keeps the real date, on a snapshot of the day.
// `--real-date` runs everything but `setWeek: true` (c33-set-week, the set week's own check) on the real date, as before; SUITES_SET_AT=2026-12-12T23:30 sets another moment (London),
// to replay the day and time a flake was seen on.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANON_KEY } from '../scale/local-keys.mjs';
import { SET_DAY, SET_TIME, offsetToSetWeek } from '../clock-shift.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const args = process.argv.slice(2);
const opt = (name, fallback = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const flag = (name) => args.includes(`--${name}`);

const portOf = (name, envName, fallback) => {
  const n = Number(opt(name, process.env[envName] || fallback));
  if (!Number.isInteger(n) || n < 1024 || n > 65533) { console.log(`--${name} must be a port number.`); process.exit(2); }
  return n;
};
const DEFAULT_API_PORT = 54440;
const DEFAULT_APP_PORT = 4357;
const API_PORT = portOf('api-port', 'SUITES_API_PORT', DEFAULT_API_PORT);
const APP_PORT = portOf('app-port', 'SUITES_APP_PORT', DEFAULT_APP_PORT);
const API = `http://127.0.0.1:${API_PORT}`;
const APP = `http://127.0.0.1:${APP_PORT}`;
const RUN_LIMIT_MS = 10 * 60 * 1000;
// The set week (tests/clock-shift.mjs): the coach suites, unless they set their own clock or say `setWeek: false`.
const OWN_CLOCK = /\bclock\.install\b|\bsetSystemTime\b|\bsetFixedTime\b/;
const inSetWeek = (suite) => suite.setWeek === true || (!flag('real-date') && (suite.setWeek ?? (suite.file.startsWith('tests/coach/') && !OWN_CLOCK.test(readFileSync(join(ROOT, suite.file), 'utf8')))));

// The suites. `app`: 'build' (a production build served as Vercel serves it) or 'dev' (Vite's dev server, for a suite
// that plants a dev-server module). `runs`: each one command on its own fresh stand-in, with its own env (PARTS, SIZES,
// ONLY), named after the colon in --runs. `sent`: the stand-in and the suite share a STANDIN_SENT file (what the
// server's own code would have emailed). `sql`: files run on the snapshot after the seed, for this suite only.
// coach-screens' groups (tests/coach/screens.mjs GROUPS), in runs that each stay well under 10 minutes.
const COACH_SCREEN_GROUPS = [
  ['run1', 'run1'], ['days', 'tue,eve,fri,cap'], ['money', 'fin,finances'], ['todos', 'todos,sessions,left'],
  ['calendar', 'cal,book,sync,bar5,barnow,barin,clock'], ['leads', 'leads,own-questions,leads-many,leads-associate,crm,keep,crm-associate'],
  ['network', 'network,network-many,network-associate,help,client'],
];
const SUITES = [
  { name: 'fu18-todos', file: 'tests/coach/fu18-todos.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  { name: 'fu16', file: 'tests/coach/fu16.mjs' },
  { name: 'fu17-today-phone', file: 'tests/coach/fu17-today-phone.mjs' },
  { name: 'fu17-booking', file: 'tests/coach/fu17-booking.mjs', sent: true },
  { name: 'fu17-setup-invoicing', file: 'tests/coach/fu17-setup-invoicing.mjs', sent: true },
  { name: 'bugs7dec-lane1', file: 'tests/bugs7dec/lane1.mjs', runs: [{ tag: '54-56', env: { ONLY: '54,55,56' } }, { tag: '57-59', env: { ONLY: '57,58,59' } }] },
  { name: 'plan-offer', file: 'tests/plans/plan-offer.mjs' },
  { name: 'session-notices-e2e', file: 'tests/coach/session-notices-e2e.mjs', sent: true },
  // B21 (cycle 3): a tab's older copy of a call never writes it back over a move made elsewhere.
  { name: 'stale-round', file: 'tests/coach/stale-round.mjs', sent: true },
  // The coach authenticator's suites stand in Supabase's sign-in themselves (tests/signin/coachWorld.mjs), for any
  // request to the database's host; the stand-in is still started, so the app's own reads reach a real database.
  // coach-auth-flows' `reset` is left out: it signs in as the owner on the hosted test project.
  { name: 'coach-auth-flows', file: 'tests/signin/coach-auth-flows.mjs', runs: [
    { tag: 'first+second', env: { PARTS: 'first,second' } },
    { tag: 'switch+apps', env: { PARTS: 'switch,apps' } },
    { tag: 'lost+others', env: { PARTS: 'lost,others' } },
    { tag: 'newcodes+hosted+low+client', env: { PARTS: 'newcodes,hosted,low,client' } },
  ] },
  { name: 'code-required', file: 'tests/signin/code-required.mjs' },
  { name: 'coach-auth-breakit', file: 'tests/signin/coach-auth-breakit.mjs', runs: [
    { tag: 'reuse..recwait', env: { PARTS: 'reuse,twotabs,sixtabs,wait,recwait' } },
    { tag: 'skip..server', env: { PARTS: 'skip,back,backnew,server' } },
    { tag: 'offline..stale', env: { PARTS: 'offline,resetoffline,stale' } },
    { tag: 'typed..text', env: { PARTS: 'typed,sixletters,file,newcodes,secrets,sw,text' } },
  ] },
  // Cycle 26 (163; NEXT.md 9 Dec 10:33): every client's day follows their own zone. Marcus in Chicago and Tamsin in Sydney
  // at 02:00 and 05:00 their time (a mocked clock): Home's date, the Daily review saved under the evening, the Daily plan.
  { name: 'app-day-own-zone', file: 'tests/app-day/own-zone.mjs', runs: [{ tag: 'chicago', env: { PEOPLE: 'p13' } }, { tag: 'sydney', env: { PEOPLE: 'p08' } }] },
  { name: 'app-errors', file: 'tests/app-errors/browser.mjs', app: 'dev' },
  // Cycle 2's own browser tests: Refund and Void told, the bugs B2 to B6, airports in the place search.
  { name: 'refund-void-tell', file: 'tests/coach/refund-void-tell.mjs', sent: true },
  { name: 'cycle2-bugs', file: 'tests/cycle2-bugs/screens.mjs', sent: true },
  // Cycle 6 (h11; NEXT.md 8 Dec 04:25): a toast never covers content or buttons, on the pages this cycle found it did,
  // at 1280 and 390, light and dark, the page at its top, half way and its end.
  // Cycle 7 (h9, T6): the toasts raised by their real actions, one size a run.
  { name: 'toast-clear', file: 'tests/design/toast-clear.mjs', runs: [{ tag: 'coach', env: { PARTS: 'coach' } }, { tag: 'client', env: { PARTS: 'client' } },
    { tag: 'actions-coach-1280', env: { PARTS: 'actions-coach', SIZES: '1280' } }, { tag: 'actions-coach-390', env: { PARTS: 'actions-coach', SIZES: '390' } },
    { tag: 'actions-client-1280', env: { PARTS: 'actions-client', SIZES: '1280' } }, { tag: 'actions-client-390', env: { PARTS: 'actions-client', SIZES: '390' } }] },
  { name: 'place-picker', file: 'tests/travel/place-picker.mjs' },
  // Cycle 3's bugs B10, B13, B14, B17 and B18 at 1280 and 390.
  { name: 'cycle3-bugs', file: 'tests/cycle3-bugs/screens.mjs', sent: true },
  // SU (cycle 4): the set-up carries into the engagement, the agreement made from it and the first invoice, at 1280 and 390.
  // With today's rates (as live has every day), and once without them: the draft in AED then keeps pounds in its columns
  // until a rate is read, and still opens (the cycle 3 cause: a version in AED with no rate was refused).
  { name: 'setup-carry', file: 'tests/coach/setup-carry.mjs', sent: true, sql: ['tests/scenarios/seed-scenarios.sql'] },
  // Cycle 23 (152): the engagement kinds Tim sells, B172 and B181, at 1280 and 390; 152's SQL test runs on its snapshot.
  { name: 'kinds-152', file: 'tests/coach/kinds-152.mjs', sql: ['tests/scenarios/seed-scenarios.sql', 'supabase/152_engagement_kinds_test.sql'] },
  // Cycle 23 (wrong): B198 a bank payment settles its invoice, B199 Plan my day's carried to-do on today, B207 the feedback
  // commit's to-do, B216 Send a reminder now on every sent invoice, B220 the owner's waiting row (155), at 1280 and 390.
  { name: 'c23-wrong', file: 'tests/coach/c23-wrong.mjs', sent: true },
  // C15 (cycle 24): Extend, Pause and End early take Another date (the month picker); End early while a pause waits cancels it in one step.
  { name: 'c24-agreement-dates', file: 'tests/coach/c24-agreement-dates.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // B194 and B193 (cycle 24): date-specific hours in Working hours, read by My coaching's booking for a client abroad; a time list never drops its neighbour.
  { name: 'c24-date-hours', file: 'tests/coach/c24-date-hours.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // B202 and B203 (cycle 24): Offer times by email on the Calendar, to a lead in New York, each time a link that books it and releases the others.
  { name: 'c24-offer-times', file: 'tests/coach/c24-offer-times.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 24 (setup): one session's one-tap count and no rhythm, B211 the currency's re-pick, B195 Edit engagement, B215
  // Link the club, B210 a one-off cost in US dollars (159, run a second time and its SQL test), B196 a give is being in
  // touch, B213 the lowest point, C23-HOURS a held session off a block of hours; at 1280 and 390.
  // Cycle 25 (money): B222, B231, B198 part payments, B252, C24-F1, B253, C24-F2, B254 and B238 (tests/coach/c25-money.mjs).
  { name: 'c25-money', file: 'tests/coach/c25-money.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 26 (money): B266 the kept invoice PDF, B267 its paid words, B269 the row panel's PDF and page, B268 Back closes a
  // panel at every width, B270 a restored pick, B263 search's year; c01 and c04 at 1280 and 390 (B275 is plan-offer's part 11).
  { name: 'c26-money', file: 'tests/coach/c26-money.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }, { tag: 'swap', env: { SWAP: '1', PARTS: 'pdf,back,restore' } }] },
  // Cycle 26 (money): the client side's run-through (rule 13): the plan pop-up's Monthly or Yearly, and the client's own invoice PDF.
  { name: 'c26-money-walk', file: 'tests/coach/c26-money-walk.mjs', sent: true },
  // Cycle 28 (money): B131's toast on Harbour Rowing's page, B305 New invoice from the record, the invoice PDF's Pay online
  // switched by state (B266/B267 bug a and b), and B311's Paid by in the export; c01 and c04, both sizes, each on a fresh stand-in.
  { name: 'c28-money', file: 'tests/coach/c28-money.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }, { tag: 'swap', env: { SWAP: '1' } }] },
  // Cycle 29 (money; NEXT.md 9 Dec 18:22): C27-ELENA's exclusion (176), New invoice's new organisation, ready line and
  // suggested currency, the part-settled row on a phone, an old Your pay outgoing, and Payment added with Undo (B334).
  { name: 'c29-money', file: 'tests/coach/c29-money.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }, { tag: 'swap', env: { SWAP: '1', RUN: '2' } }] },
  // Cycle 31 money (NEXT.md 9 Dec 23:22): B371's refusal brought into view and focused (New invoice, a one-off cost, Add client, Book a call), B377's payer named and paused by Nina.
  // Cycle 32 (money): B392, a coach in Chicago marks an invoice settled today after London midnight, and a refund after.
  { name: 'c32-money', file: 'tests/coach/c32-money.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 33, helper moneyb: B420 (the credit note's email and the title after a refund), B431, B410, B435 and B436.
  { name: 'c33-moneyb', file: 'tests/coach/c33-moneyb.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 33, helper r2money (NEXT.md 10 Dec 10:22 answers 2, 4, 6, 7): B410 as a panel, B428's export, B444 and B445.
  { name: 'c33-r2money', file: 'tests/coach/c33-r2money.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 32 (scen; NEXT.md 10 Dec 02:22 answer 3): a self-paying client's currency on New invoice, on one line, saved on
  // the first send (189, run again with its test on the snapshot), a pick by hand winning; c01 and c04 at 1280 and 390.
  { name: 'c32-client-currency', file: 'tests/coach/c32-client-currency.mjs', sql: ['supabase/migrations/189_client_currency.sql', 'supabase/189_client_currency_test.sql'], runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }, { tag: 'swap', env: { SWAP: '1', RUN: '2' } }] },
  // Cycle 33 alerts (B430; NEXT.md 10 Dec 06:22 answer 2): the Stripe history import of 96 paid invoices adds nothing to
  // the bell or What's happened (192); a real payment afterwards (the webhook's handleEvent) raises exactly one.
  { name: 'c33-alerts', file: 'tests/coach/c33-alerts.mjs', sql: ['supabase/migrations/192_paid_alert_new_money_only.sql', 'supabase/192_paid_alert_new_money_only_test.sql'], runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }, { tag: 'run2', env: { SIZES: '390,1280', RUN: '2' } }] },
  // Cycle 33 (moneya; NEXT.md 10 Dec 06:22 answers 1 and 7): B427 Elena on a set number of sessions at £150 billed to
  // Harbour Rowing reads "1 session, £150" and sends, and a missing price is said on its row with its box there; B428
  // Money › By client names Freya Lund's own instalments by her; c04 and c01 at 1280 and 390.
  { name: 'c33-moneya', file: 'tests/coach/c33-moneya.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 34, helper fixa: B447, the coach's cancel check on the coach portal's own 24-hour clock ("Cancel Tuesday 15
  // December, 10:00 with Jordan?", never "10:00 am"), from a call's panel and from Edit the call; c01 Rowan (London) and
  // c04 Joaquín (Chicago), at 1280 and 390.
  { name: 'c34-fixa-cancel', file: 'tests/coach/c34-fixa-cancel.mjs', sent: true, runs: [{ tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } }, { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04' } }] },
  { name: 'c31-money', file: 'tests/coach/c31-money.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }, { tag: 'swap', env: { SWAP: '1', RUN: '2' } }] },
  { name: 'c24-setup', file: 'tests/coach/c24-setup.mjs', sql: ['tests/scenarios/seed-scenarios.sql', 'supabase/migrations/159_outgoing_currency.sql', 'supabase/159_outgoing_currency_test.sql'] },
  // Cycle 25 kinds (NEXT.md 9 Dec 08:22 answers 2 and 4): the block's draw-down and price, the retainer's one way, extras, a workshop's split, the Length menu.
  { name: 'c25-kinds', file: 'tests/coach/c25-kinds.mjs', sql: ['tests/scenarios/seed-scenarios.sql'] },
  // Cycle 25's run-through of every kind by two coach personas (rule 13): Joaquín in Chicago (US$) and the London practice.
  { name: 'c25-kinds-walk', file: 'tests/coach/c25-kinds-walk.mjs', sql: ['tests/scenarios/seed-scenarios.sql'], runs: [{ tag: 'c04', env: { PERSONA: 'c04' } }, { tag: 'c01', env: { PERSONA: 'c01' } }] },
  { name: 'setup-carry-no-rates', file: 'tests/coach/setup-carry.mjs', sent: true, runs: [{ tag: 'all', env: { NO_RATES: '1' } }] },
  // Cycle 4: B23, B24, B25a, R1, R2 and the refund email, at 1280 and 390.
  { name: 'cycle4-refunds', file: 'tests/coach/cycle4-refunds.mjs', sent: true },
  // Cycle 4, B25's run-through (working rule 13): three coaches lower what's owed or refund, at 390 and 1280.
  { name: 'b25-runthrough', file: 'tests/coach/b25-runthrough.mjs', sent: true },
  // Cycle 5's coach money bugs (B40, B41, B42, B55, B70, B71, B72, B74), two coaches at 1280 and 390.
  { name: 'cycle5-money', file: 'tests/coach/cycle5-money.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 5 (h4): 22a Mark as settled with its check and Undo, 22b Void on an agreement's invoice asking about its
  // sessions, DE Edit on every draft, Skip this invoice and Delete draft freeing its sessions; 1280 and 390.
  { name: 'cycle5-money-needs', file: 'tests/coach/cycle5-money-needs.mjs', sent: true },
  // Cycle 6 (h2-money): the settled page, Mark as settled settled on the server (127), the money checks, B89 and B55.
  // Cycle 7, h7: "Will I run short?" (NEXT.md 8 Dec 10:45, 11:05, B126).
  { name: 'h7-finances', file: 'tests/coach/h7-finances.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  { name: 'cycle6-money', file: 'tests/coach/cycle6-money.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }, { tag: 'jordan', env: { SIZES: '1280', PERSONA: '2' } }] },
  // Cycle 4: B12 (Invoiced from, the one-time offer, Stripe's imports counted) and B26 (the organisation page).
  { name: 'b12-invoiced-from', file: 'tests/coach/b12-invoiced-from.mjs' },
  { name: 'f173-invoicing-ways', file: 'tests/coach/f173-invoicing-ways.mjs', sent: true },
  // Cycle 6 (h5): package prices, a deposit of any amount, ongoing's monthly price and the per-session agreement; 1280 and 390, twice.
  { name: 'h5-engagement-pricing', file: 'tests/coach/h5-engagement-pricing.mjs', sent: true },
  // F17.2 (cycle 5, r1): Add a client in two steps at the best tool's presses; Phoenix and Honolulu keep their own zones
  // (addClient-0011); B88's billing email once.
  { name: 'r1-add-client', file: 'tests/coach/r1-add-client.mjs' },
  // Cycle 6 (h1-addclient; NEXT.md 8 Dec 08:35): a picker list solid from its first frame, Add client's foot without Skip
  // for now on every path (owner and associate, twice), Edit on the check, an associate's "Ask Alex to add …" reaching
  // Alex's Needs you and linked by 126, cover's tick (B82) and "When they book" never asking how often (C5-5).
  { name: 'c6-addclient', file: 'tests/coach/c6-addclient.mjs', runs: [
    { tag: '1280-paths', env: { SIZES: '1280', PARTS: 'paths,ask' } }, { tag: '1280-rest', env: { SIZES: '1280', PARTS: 'picker,cover,c55' } },
    { tag: '390-paths', env: { SIZES: '390', PARTS: 'paths,ask' } }, { tag: '390-rest', env: { SIZES: '390', PARTS: 'picker,cover,c55' } },
  ] },
  // S12 (cycle 4, 106): a workshop's registrant gets the confirmation, the move and the cancel; a poll emails each person
  // their link and confirming sends the invite. Read back from STANDIN_SENT through the stand-in's POST /__notices.
  { name: 'workshop-invites', file: 'tests/coach/workshop-invites.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 4: the one time picker (T4, F5, F6) and R3, a planner's commit to-do with its day and time.
  { name: 'time-pick', file: 'tests/coach/time-pick.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 4 (NEXT.md 8 Dec 00:07): Start a sprint's habits step, for a person with no Strategy and no sprint, one with
  // a sprint before and one with a converted plan, at 1280 and 390. It seeds its own plans on seed part 6's clients.
  { name: 'habits-step', file: 'tests/performance-sprint/habits-step.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 4: the older coach suites the runner hadn't held, and the browser proof of cycle 3's CW and OH.
  // guest-links needs seed part 6's owner's lead and the associate (Maya); its Health Check part needs 094.
  { name: 'guest-links', file: 'tests/coach/guest-links.mjs' },
  // Cycle 5 (h6-small): B54 an invite says Sent only once its email went (123), B56 Settings › Notifications, B61 a made
  // link is never "Sent", and S18 no refused request on those pages; then Download my data's reads (B57, FK18) and a
  // Health Check partner's pages (FP3), each making no request the database refuses.
  { name: 'cycle5-small', file: 'tests/coach/cycle5-small.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  { name: 'data-export', file: 'tests/dataExport/data-export.mjs' },
  { name: 'partner', file: 'tests/partner/partner.mjs' },
  // CM (NEXT.md 7 Dec 20:30 item 9, 8 Dec 00:35 answer 7; 116): the menu by who people are, Guests' and Network's old
  // addresses, Send a tool from a person, search and Leads' quick add, the real "Email it" (read from the sent file),
  // a contact's link, a migrated guest as a lead, and the associate's, at 1280 and 390.
  // Cycle 6, h6: a to-do from the calendar's To-do side and a client's To-dos head; Contacts as one list with its Kind filter.
  { name: 'h6-todos-contacts', file: 'tests/coach/h6-todos-contacts.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  { name: 'cm-send-tool', file: 'tests/coach/cm-send-tool.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // CW: every one Copy copies the whole message, and the copied link and code open the tool signed out.
  { name: 'copy-whole', file: 'tests/coach/copy-whole.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // OH: Open for calls' weekly hours line, Change, Friday on, and the public page offering a Friday.
  { name: 'open-for-calls-week', file: 'tests/coach/open-for-calls-week.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 4's small things and bugs B32 to B38 (NEXT.md 8 Dec 00:35), at 1280 and 390: the cancel step's one way out,
  // the invoice label, room for the phone bar, Edit not Change, the refund and void emails, cold deep links, where a
  // sent agreement is, and a lead's next step with its time and value with its currency.
  // Cycle 7, h5: the coach's booking, settings and Today bugs (B110 to B117, B119, B123), each job at 1280 and 390.
  { name: 'c7-h5', file: 'tests/coach/c7-h5.mjs', runs: [
    { tag: 'limits+search+members+close', env: { PARTS: 'limits,search,members,close' } },
    { tag: 'alert+assoc+fields+cutoff', env: { PARTS: 'alert,assoc,fields,cutoff' } },
  ] },
  { name: 'cycle4-small', file: 'tests/coach/cycle4-small.mjs', sent: true, runs: [
    { tag: 'cancel+label+bar+edit', env: { PARTS: 'cancel,label,bar,edit' } },
    { tag: 'b33+b34+b38+b32', env: { PARTS: 'b33,b34,b38,b32' } },
    { tag: 'cold', env: { PARTS: 'cold' } },
  ] },
  // The functionality tester (run 1) and the coaching day (run 2): its pages answered by its own in-page stand-in
  // (shared.mjs), the stand-in started for the sign-in and the reads that reach it.
  { name: 'flows', file: 'tests/coach/flows.mjs', runs: [
    { tag: 'shell+clients+table', env: { PARTS: 'shell,clients,table' } },
    { tag: 'client+workshop+settings', env: { PARTS: 'client,workshop,settings' } },
    { tag: 'associate', env: { PARTS: 'associate' } },
    { tag: 'day-plan', env: { PARTS: 'day-plan' } },
    { tag: 'day-calls', env: { PARTS: 'day-calls' } },
    { tag: 'day-week', env: { PARTS: 'day-week' } },
    { tag: 'day-left+finances', env: { PARTS: 'day-left,day-finances' } },
    { tag: 'day-client+move', env: { PARTS: 'day-client,day-move' } },
  ] },
  // Cycle 4: Tim's IPP run (NEXT.md 8 Dec 00:00 items 1, 2, 4 and 5, 00:05 and 7 Dec 23:45): Objectives and Strategies
  // as list rows, no dead-end habits step, the short Strategies question, neutral boxes, the converted plan's path.
  { name: 'ipp-build-plan', file: 'tests/ipp/build-plan.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Every M11 screen against the built page (M11 v3.6 and seq 77 from ~/Downloads, as the file finds them). Run 2 (the
  // coaching day: Today, To-dos, the write-up) is left out until its lists in compare-m11-run2-screens.mjs are brought up
  // to follow-ups 14 to 18 (cycle 4 found 64 unlisted differences at owner 1440 alone, and screens.mjs' chooseTwo and
  // today-attention-all no longer open their screens); add its four runs back then:
  //   { tag: 'run2-owner-1440', env: { RUN: '2', ROLES: 'owner', SIZES: '1440' } }, and owner 400, associate 1440 and 400.
  // The step frame on every guided tool (NEXT.md 8 Dec 00:00, items 3 and 6): three test people through the Daily plan,
  // Daily review, weekly debrief, Get unstuck and the Health Check at both sizes, and every other guided tool as Sam.
  { name: 'step-frame', file: 'tests/tools/step-frame.mjs', runs: [
    ...['1280', '390'].flatMap((size) => ['sam', 'jordan', 'elena'].map((who) => ({ tag: `${size}-${who}`, env: { SIZES: size, PEOPLE: who } }))),
    { tag: 'extra-1280', env: { SIZES: '1280', PEOPLE: 'sam', TOOLS: 'none', EXTRA: '1' } },
    { tag: 'extra-390', env: { SIZES: '390', PEOPLE: 'sam', TOOLS: 'none', EXTRA: '1' } },
  ] },
  // Cycle 5, helper h5: B47 (the Team check's Add to-do with no Strategy: Add a Strategy in place, the next step kept),
  // B75 (a long tool name never cut on a phone), B64 (Add client's set-up in the step frame) and B77 (dates and times
  // picked: Add workshop, an organisation's renewal, the travel plan's Leaves and Lands), at 1280 and 390, three test
  // people from tests/personas and Alex Morgan.
  { name: 'h5-tool-bugs', file: 'tests/cycle5/h5-tool-bugs.mjs', runs: [
    { tag: 'b47+b75-1280', env: { SIZES: '1280', PARTS: 'b47,b75' } },
    { tag: 'b47+b75-390', env: { SIZES: '390', PARTS: 'b47,b75' } },
    { tag: 'b64+b77', env: { PARTS: 'b64,b77' } },
  ] },
  // Cycle 5: the test people's walks of Start a sprint, the Daily plan and the Daily review (B45, B48, B50, B52, "1 time
  // a week"): the walkers drive p18, p09, p13, p01 and p14 at their own sizes and the checks read their records.
  { name: 'persona-day', file: 'tests/personas/day-checks.mjs' },
  // Cycle 7 (h9): the bugs the test people found in the debrief, the check-ins and the guest links, held to their fixes.
  { name: 'persona-reviews', file: 'tests/personas/review-checks.mjs' },
  // Cycle 8 (guest): C7-T6, C7-T11, C7-T12, B166, B161 to B163, B160, an expired link and a guest's Create my free account.
  { name: 'cycle8-guest', file: 'tests/guest/cycle8-guest.mjs', runs: [
    { tag: 'guest', env: { PARTS: 'link,feedback,prepare,claim,expired,account' } },
    { tag: 'client', env: { PARTS: 'life,offline' } },
  ] },
  // Cycle 6 (h8): Start a sprint's Strategy, measure and impact chips, the start day, peak moments only when one falls in
  // the sprint, the plan page's Start a sprint; the Daily plan's no-plan to-dos (134), Habit label, Time chip (B99),
  // sleep from last night, the risk quoted, and the review's fixed way-of-being question and one went-well box.
  { name: 'persona-cycle6', file: 'tests/personas/cycle6-checks.mjs' },
  { name: 'compare-m11', file: 'tests/coach/compare-m11.mjs', runs: [
    { tag: 'run1', env: { RUN: '1' } },
    { tag: 'run3', env: { RUN: '3' } },
    { tag: 'run4', env: { RUN: '4' } },
  ] },
  // Cycle 5, item 61 and SC6 (118): the engagement's lengths and place booked by the coach, the client and a link;
  // a Discovery call and a group session from Book a call.
  { name: 'item61-booking', file: 'tests/coach/item61-booking.mjs' },
  // Cycle 6, h4: booking without hunting (days with no free time greyed, any month one tap from its name, only free times
  // offered; C5-7, C5-8, C5-9) and "Who calls?" (130), coach and clients, 1280 and 390.
  { name: 'booking-hunt', file: 'tests/coach/booking-hunt.mjs', runs: [{ tag: 'coach', env: { PARTS: 'A,B,D' } }, { tag: 'clients', env: { PARTS: 'C' } }] },
  // Cycle 5, round 2 (the sweep's B84 to B86, B92b, B93 to B95, B106; 125): a lead's Discovery call link with nothing
  // retyped, every link booking told (the emails read from STANDIN_SENT), the booked time said once, Extend's line at
  // once, the top-up's and reminder's and organisation invoice's emails, and a top-up's hours only once settled (Rhys).
  { name: 'r2-sweep-coach', file: 'tests/coach/r2-sweep-coach.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 5, round 3 (r3-sweep-client): the sweep's client bugs. B102 (an unfinished Outcome Objective stops the step,
  // never dropped), B91 and B92 (a peak review from What needs you and its Past row; its next chance picked), B100 and
  // B101 (Give difficult feedback's day and time picked; no filler in its script), B81 (Away and cover's days picked),
  // B107 (a to-do before the sprint's first day), two test people at 1280 and 390.
  { name: 'r3-sweep-client', file: 'tests/cycle5/r3-sweep-client.mjs', runs: [
    { tag: 'plan+peak-1280', env: { SIZES: '1280', PARTS: 'b102,b91' } },
    { tag: 'plan+peak-390', env: { SIZES: '390', PARTS: 'b102,b91' } },
    { tag: 'feedback+away+sprint-1280', env: { SIZES: '1280', PARTS: 'b100,b81,b107' } },
    { tag: 'feedback+away+sprint-390', env: { SIZES: '390', PARTS: 'b100,b81,b107' } },
  ] },
  // Cycle 6, h9-small-jobs: B92 (the peak review's next chance a to-do, ticked once a day is picked), B100 (the day
  // alone finishes Give difficult feedback; "No script this time."), B46 (the Team check commit's day picked), B37 (own
  // questions: Enter adds, leaving keeps, never on a pause), two test people at 1280 and 390.
  { name: 'h9-client', file: 'tests/cycle6/h9-client.mjs', runs: [
    { tag: '1280', env: { SIZES: '1280' } },
    { tag: '390', env: { SIZES: '390' } },
  ] },
  // Cycle 6, h9-small-jobs: workshops (04:25 answer 6; 135): pasted attendees with Email them the confirmation ticked,
  // a free place in Needs you with Give it to [name], Cancel before Delete.
  { name: 'workshops-c6', file: 'tests/coach/workshops-c6.mjs', sent: true },
  // B53: coach Clients on a brand-new device with every request held 1.2 s draws its first names after two rounds.
  { name: 'clients-first-paint', file: 'tests/coach/clients-first-paint.mjs' },
  // B51 and B58: Your plan's "Renews on …" and "Full refund until …"; a paying member is never "still being prepared".
  { name: 'b51-b58', file: 'tests/plans/b51-b58.mjs' },
  // The hotfix of 8 Dec (NEXT.md 13:00): an account from before go-live is never "still being prepared"; a converted plan's
  // newest version shows as the plan with Start from my last plan; a brand-new client still sees the preparing page.
  { name: 'existing-clients', file: 'tests/hotfix/existing-clients.mjs' },
  // B44 (136): a lead stays a lead when sent a quote; once accepted, "Make [name] a client" in one press.
  { name: 'b44-lead-quote', file: 'tests/coach/b44-lead-quote.mjs' },
  // Cycle 7, h3 (NEXT.md 8 Dec 12:40 and 12:45, B108, B109, 138): a lead as a person, an organisation or a role, its
  // words, its title and every value edited in place, one action shape, the stage in one tap, Add lead's Who?, a booked
  // call's next step, and the client's page edited in place, at 1280 and 390.
  { name: 'c7-lead-edit', file: 'tests/coach/c7-lead-edit.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 8 (coachb; 148): Who?'s new person is a contact, Undo of a lead's deletion keeps its to-dos' link, Organisation
  // picked in Contacts with typed names offered once, New agreement keeps a lead a lead until the signing.
  { name: 'c8-coachb', file: 'tests/coach/c8-coachb.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 7, h4: B124 (140's price on booking), B125, B121, B122, B120, C6-2 and B136 (the owner's signed copy, STANDIN_SENT).
  { name: 'c7-h4-booking-money', file: 'tests/coach/c7-h4-booking-money.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390', PARTS: 'E,C,R' } }] },
  // Cycle 8, money (NEXT.md 8 Dec 19:24): the one-off cost's group, Secured ahead's cap, M30's currency and a 90-minute
  // session's price, and B155's "Covered by".
  { name: 'c8-money', file: 'tests/coach/c8-money.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 5, T4 and M41 (r4-t4-m41): drag to move a session with the Tell ask (1280, and press-and-hold at 390), every
  // time picked with TimePick (Edit the call, Add session, Book a call's own time, the weekly hours, Add open time), the
  // second time zone through ZoneSearch and public holidays from Google's holiday calendars, at 1280 and 390.
  { name: 't4-calendar', file: 'tests/coach/t4-calendar.mjs', runs: [
    { tag: 'drag+phone', env: { PARTS: 'drag,phone' } },
    { tag: 'pickers', env: { PARTS: 'pickers' } },
    { tag: 'zone+holiday', env: { PARTS: 'zone,holiday' } },
  ] },
  // Cycle 6, h3 (NEXT.md 8 Dec 08:35 answers 2, 3 and 6; 04:25 answer 10; C5-6): the dragged tile while the ask is open
  // (dashed, at its new time, never coral), arrow keys asking as a drag does, the session's time opening the picker, Book a
  // call's kinds as answer boxes, × on Cancel the session returning to the panel, "Second time zone", the coach's own
  // holidays on from the start, and crowded tiles cut to one line.
  { name: 'c6-calendar-move', file: 'tests/coach/c6-calendar-move.mjs', runs: [
    { tag: 'drag+keys+zone+holiday+crowd', env: { SIZES: '1280', PARTS: 'drag,keys,zone,holiday,crowd' } },
    { tag: 'time+book+cancel', env: { PARTS: 'time,book,cancel' } },
  ] },
  // Cycle 8, coacha: Sydney's times on the client's booking (19:24 §4), Write it up (B150), Merge with… on a phone (B147),
  // Send a tool on Leads (B170), working hours first in Book a call, Country for holidays (14:22 §2), "#name" lists.
  { name: 'c8-coacha', file: 'tests/coach/c8-coacha.mjs', runs: [
    { tag: 'client', env: { PARTS: 'sydney' } },
    { tag: 'coach', env: { PARTS: 'write,merge,sent,hours,zones,hash' } },
  ] },
  // Cycle 7, h6: the Time audit's commit to-do and no naming panels (B133, B134), washes told apart (B132), at 1280 and 390.
  { name: 'c7-h6-tools', file: 'tests/c7/h6-tools.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // C6-12 (cycle 7, h6): the older suites cycle 6 edited but the runner didn't hold, each split to run under 10 minutes.
  // Booking walked (Phase 6a run 3, step 4): the coach as owner and associate, a signed-out guest, the client.
  { name: 'book-flows', file: 'tests/coach/book-flows.mjs', runs: [
    { tag: 'coach-owner', env: { PARTS: 'coach', ROLES: 'owner' } },
    { tag: 'coach-associate', env: { PARTS: 'coach', ROLES: 'associate' } },
    { tag: 'guest', env: { PARTS: 'guest' } },
    { tag: 'client', env: { PARTS: 'client' } },
  ] },
  // A week as Tim (Phase 6a run 3, step 7): the time zone rules read off the screen, as the owner.
  { name: 'week-flows', file: 'tests/coach/week-flows.mjs', runs: [
    { tag: 'ny+sydney+three', env: { ROLES: 'owner', PARTS: 'week-ny,week-sydney,week-three' } },
    { tag: 'poll+open+link', env: { ROLES: 'owner', PARTS: 'week-poll,week-open,week-link' } },
    { tag: 'cal+google+bar+phone', env: { ROLES: 'owner', PARTS: 'week-cal,week-google,week-bar,week-phone' } },
  ] },
  // The calendar's break-it tester (Phase 6a run 3).
  { name: 'cal-breakit', file: 'tests/coach/cal-breakit.mjs', runs: [
    { tag: 'double+forced+reach', env: { PARTS: 'b-double,b-forced,b-reach' } },
    { tag: 'tabs+offline', env: { PARTS: 'b-tabs,b-offline' } },
    { tag: 'midnight+repeat+odd', env: { PARTS: 'b-midnight,b-repeat,b-odd' } },
    { tag: 'google', env: { PARTS: 'b-google' } },
  ] },
  // Every coach screen by name (tests/coach/screens.mjs), walked by the coach UI tester (ui.mjs).
  // C31-SUITES (cycle 32): the three coach runs hit the 10-minute stop in cycle 31's full suite (one role, size and mode
  // walks every group: about 13 minutes for the owner at 1440 alone). Each is split by tests/coach/screens.mjs' GROUPS,
  // measured on the stand-in at 2 to 6.5 minutes each (run1 2, fin 4.6, leads 5.2, calendar 6.3).
  { name: 'coach-screens', file: 'tests/coach/ui.mjs', runs: [
    ...[['owner', '1440', 'light'], ['owner', '400', 'dark'], ['associate', '1440', 'dark']].flatMap(([role, size, mode]) => COACH_SCREEN_GROUPS.map(([part, groups]) => (
      { tag: `${role}-${size}-${mode}-${part}`, env: { ROLES: role, SIZES: size, MODES: mode, GROUPS: groups } }))),
    { tag: 'client+signed-out-400', env: { ROLES: 'client,signed-out', SIZES: '400', MODES: 'light' } },
  ] },
  // The client's journeys end to end (Phase 2 step 8; Phase 3 step 5), on the stand-in's test client.
  { name: 'journeys', file: 'tests/phase2/journeys.mjs' },
  { name: 'journeys-week', file: 'tests/phase3/journeys.mjs' },
  // Cycle 33, helper day: B429 (the saved zone wins over the device's for the daily tools' today), B434 (the debrief's
  // commit Strategy optional, nothing pre-picked) and B437 (no bare 0% on the debrief), at 1280 and 390.
  { name: 'c33-day', file: 'tests/c33/day.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // r2day (cycle 33): B429 widened (the Monthly review, Dashboard, Peak moments, Travel plan on the saved zone), B442 (Home's
  // Today first on a phone) and the settings-read storm (a "back online" refresh on the sync back-off).
  { name: 'c33-r2day', file: 'tests/c33/r2day.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }, { tag: 'run2', env: { SIZES: '390,1280', RUN: '2' } }] },
  // Cycle 34, helper fixa: B448 (a finished Monthly review dated and filed by the app's day on the saved zone: Grace, a
  // London account on a Chicago device at 23:45 on 30 Nov, and on 1 Dec) and B449 (no bare 0% on the Dashboard's average
  // or the debrief's habits with nothing logged; the chart's labels never overlap), at 1280 and 390, twice.
  { name: 'c34-fixa', file: 'tests/c34/fixa.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }, { tag: 'run2', env: { SIZES: '390,1280', RUN: '2' } }] },
  // Cycle 35, helper client (NEXT.md 10 Dec 15:22 and 12:22): B446 (a straight-in save offers Create my free account,
  // the email carried over, on the page and in the return email), B469 (Home's peak moment button names it), B333
  // widened (three tools close with where the to-do went), B465 (the debrief's commit time picked), B478 (an Outcome
  // Objective's value under its name at 390), B479 (a saved Monthly review shows its commit's step) and B460 (a later
  // week with no Strategy keeps the week, no day; 197 run again with its test on the snapshot), at 390 and 1280.
  { name: 'c35-client', file: 'tests/c35/client.mjs', sent: true, sql: ['supabase/migrations/197_week_of_todos_and_return_account.sql', 'supabase/197_week_of_todos_and_return_account_test.sql'], runs: [
    { tag: 'guest', env: { PARTS: 'guest', SIZES: '390,1280' } },
    { tag: 'home', env: { PARTS: 'peak,dash,weekof', SIZES: '390,1280' } },
    { tag: 'tools-390', env: { PARTS: 'tools', SIZES: '390' } },
    { tag: 'tools-1280', env: { PARTS: 'tools', SIZES: '1280' } },
    { tag: 'reviews', env: { PARTS: 'debrief,review', SIZES: '390,1280' } },
    { tag: 'run2', env: { PARTS: 'guest,peak,dash,weekof,debrief', SIZES: '1280,390', RUN: '2' } }] },
  // Cycle 36, helper tools (NEXT.md 10 Dec 18:22 and 17:22, answers 3, 4 and 8): B487 (a no-plan client's tool step is
  // a to-do on its day and time: the Emotional wash, the Time audit, the Pressure plan and Pre-mortem, shown on Home),
  // B488 (no habits, no "Log today" on Home after 12:00), B499 (the Dashboard's empty "What's behind your performance"
  // left out) and B494 (Home's cards 20px apart, B442's order kept), at 390 and 1280. The real date (an afternoon zone).
  { name: 'c36-tools', file: 'tests/c36/tools.mjs', setWeek: false, runs: [
    { tag: 'wash-audit', env: { PARTS: 'wash,audit', SIZES: '390,1280' } },
    { tag: 'commit', env: { PARTS: 'commit', SIZES: '390,1280' } },
    { tag: 'home', env: { PARTS: 'home,dash,gaps', SIZES: '390,1280' } },
    { tag: 'run2', env: { PARTS: 'wash,audit,commit,home,dash,gaps', SIZES: '1280,390', RUN: '2' } }] },
  // Cycle 37, helper client (NEXT.md 10 Dec 19:22 and 18:22): B460 (197 learnt with one read at sign-in, so a person with
  // no to-dos keeps a later week's Quick add as "Week of …"; before 197 the old safe day, nothing refused), B502 (no "Every
  // to-do serves…" beside an optional Strategy), B504 (a guest's Get unstuck PDF dated by the app's day in Tokyo), B509 (the
  // Time audit closes with where its to-do went), B508 (Home's page order is its drawn order), and a second person's walk
  // of B488 and B499 (Grace), at 390 and 1280. The real date (an afternoon zone for B488).
  { name: 'c37-client', file: 'tests/c37/client.mjs', setWeek: false, runs: [
    { tag: 'weekof', env: { PARTS: 'weekof,nodb', SIZES: '390,1280' } },
    { tag: 'words', env: { PARTS: 'strat,audit', SIZES: '390,1280' } },
    { tag: 'guest', env: { PARTS: 'guest', SIZES: '390,1280' } },
    { tag: 'home', env: { PARTS: 'order,home2,dash2', SIZES: '390,1280' } },
    { tag: 'run2', env: { PARTS: 'weekof,nodb,strat,guest,audit,order,home2,dash2', SIZES: '1280,390', RUN: '2' } }] },
  // Cycle 38, helper client (NEXT.md 10 Dec 22:22 answers 2 to 4): B507 (no "Log today" card on Home until the sprint has
  // a habit; the wash's Add a Strategy "(optional)"), B518 (the month picker's today is the app's day on the saved zone:
  // 02:30 London, a Hobart device on a London account, a Chicago account), B517 (no bare 0% in the debrief's Finish toast
  // or Sprint details), B522 (the Dashboard's span switch never wraps a word) and B521 (a guest's feedback PDF dated by
  // the app's day in Tokyo), at 390 and 1280. The real date (each part sets its own clock where it needs one).
  { name: 'c38-client', file: 'tests/c38/client.mjs', setWeek: false, runs: [
    { tag: 'home', env: { PARTS: 'home,wash', SIZES: '390,1280' } },
    { tag: 'pick', env: { PARTS: 'pick', SIZES: '390,1280' } },
    { tag: 'zero', env: { PARTS: 'zero,dash', SIZES: '390,1280' } },
    { tag: 'pdf', env: { PARTS: 'pdf', SIZES: '390,1280' } },
    { tag: 'run2', env: { PARTS: 'home,wash,pick,zero,dash,pdf', SIZES: '1280,390', RUN: '2' } }] },
  // Cycle 39, helper client (NEXT.md 11 Dec 01:22 answers 8 and 9): B545 (a toast with Undo is never lost to a newer one:
  // two ticks at once, Undo on the first, then the second's own Undo), B546 (the Time audit's summary keeps its to-do's
  // toast with Undo), B532 (the sprint's Log by switch stays the equal joined switch at 1280), B534 (dayLabel's year from
  // the app's day at 02:00 on 1 Jan), and second people for B517 (Grace) and B521 (a guest in Auckland at 02:30, with
  // B533's "?" need), at 390 and 1280. The real date (each part sets its own clock where it needs one).
  { name: 'c39-client', file: 'tests/c39/client.mjs', setWeek: false, runs: [
    { tag: 'undo', env: { PARTS: 'undo,audit', SIZES: '390,1280' } },
    { tag: 'log', env: { PARTS: 'log,year', SIZES: '390,1280' } },
    { tag: 'zero', env: { PARTS: 'zero', SIZES: '390,1280' } },
    { tag: 'pdf', env: { PARTS: 'pdf', SIZES: '390,1280' } },
    { tag: 'run2', env: { PARTS: 'undo,audit,log,year,zero,pdf', SIZES: '1280,390', RUN: '2' } }] },
  // Cycle 40, helper client (NEXT.md 11 Dec 04:22; B556 and B521's second person): at 390 (touch), every client page's
  // last content scrolled clear of the round Breathe button's band, nothing under the button at any scroll position, no
  // button or band in a tool, and nothing floating at 1280; a second guest's plan PDF and a second person's wash, team
  // check and meeting plan PDFs dated by the app's day at 02:30. The real date (the pdf part sets its own clock).
  { name: 'c40-client', file: 'tests/c40/client.mjs', setWeek: false, runs: [
    { tag: 'band', env: { PARTS: 'band', SIZES: '390,1280' } },
    { tag: 'pdf', env: { PARTS: 'pdf', SIZES: '390,1280' } },
    { tag: 'run2', env: { PARTS: 'band,pdf', SIZES: '1280,390', RUN: '2' } }] },
  // Cycle 41, helper client (NEXT.md 11 Dec 05:22; B582, B579, B558, B564): a toast never over a control on Needs you
  // (c01 Rowan; run 2 c04 Joaquín, Chicago) or the sprint page; the need's could or would read lower case; a sprint with
  // no habits leads with Start my daily plan; a Friday (Wednesday) sprint's to-dos line names its own last day.
  { name: 'c41-client', file: 'tests/c41/client.mjs', setWeek: false, runs: [
    { tag: 'toast', env: { PARTS: 'toast', SIZES: '390,1280' } },
    { tag: 'words+sprint', env: { PARTS: 'words,sprint', SIZES: '390,1280' } },
    { tag: 'run2', env: { PARTS: 'toast,words,sprint', SIZES: '1280,390', RUN: '2' } }] },
  // B569 (cycle 41): the guest tools, fixed to the plan's objective row as it is now (Number, the target, the date).
  { name: 'guest-tools', file: 'tests/guest/guest-tools.mjs', setWeek: false },
  // The calm rules on every client page, at 1280 and 390, light and dark.
  { name: 'calm-rules', file: 'tests/phase5/calm-rules.mjs', runs: [
    { tag: 'menu+hubs+plan', env: { ONLY: '^(menu|hub-|performance-sprint|view-your-year|plan|edit-my-plan|dashboard)' } },
    // Home itself (cycle 37, B508's page order): no other run named it.
    { tag: 'home', env: { ONLY: '^home$' } },
    { tag: 'daily+reviews+account', env: { ONLY: '^(daily-|weekly-|monthly-|recovery|my-|sprint-review|build-first)' } },
    { tag: 'tools', env: { ONLY: '^(get-unstuck|guest-|team-check|wash-|peak-|travel-|home-travel)' } },
    { tag: 'hc+agreements', env: { ONLY: '^(hc-inside|client-agreement|quote|sponsor-sign)' } },
    { tag: 'health-check', env: { ONLY: '^health-check' } },
    { tag: 'chevrons', env: { ONLY: '^chevrons' } },
  ] },
  // Leads walked (Phase 6a run 4) and the CRM's break-it tester, brought up to 12:40 and 12:45's lead page (cycle 7, h3:
  // Who? in Add lead, the one row of actions and More, values edited where they show) and Contacts as one list, put in
  // the runner in cycle 8 (lane 2; NEXT.md 8 Dec 19:24 part 4). Their pages are answered by the in-page stand-in.
  { name: 'leads-flows', file: 'tests/coach/leads-flows.mjs', runs: [
    { tag: 'pipeline..cold', env: { PARTS: 'lead-pipeline,lead-page,lead-won,lead-cold' } },
    { tag: 'merge..export', env: { PARTS: 'lead-merge,lead-waiting,lead-import,lead-export' } },
    { tag: 'stages..arrives', env: { PARTS: 'lead-stages,lead-many,lead-associate,lead-arrives' } },
  ] },
  { name: 'crm-breakit', file: 'tests/coach/crm-breakit.mjs', runs: [
    { tag: 'reach+many+tabs+offline', env: { PARTS: 'r-reach,r-many,r-tabs,r-offline' } },
    { tag: 'merge+sheet+loop+odd', env: { PARTS: 'r-merge,r-sheet,r-loop,r-odd' } },
  ] },
  // C54 (cycle 7, h10): the stand-in's sign-in service invites, confirms sign-ups and sets up authenticators, and its
  // own statements never run inside PostgREST's transaction; then the owner invites an associate who gets all the way in.
  { name: 'standin-auth', file: 'tests/scale/standin-auth-check.mjs' },
  // Cycle 25, agree: B183 (the quote asks in full or monthly; one figure from quote to first invoice) and B224 (an
  // invite link checked only at Set my password; Send the invite again until a password is set).
  { name: 'c25-quote-pay', file: 'tests/agree/c25-quote-pay.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  { name: 'c25-invite-link', file: 'tests/agree/c25-invite-link.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // B174: a sent agreement's Send a reminder now and Withdraw (DocuSign's Resend and Void), the server's own code.
  { name: 'c25-sent-agreement', file: 'tests/agree/c25-sent-agreement.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // B177 and B233: a lead's timed next step and a cold lead's check-in are to-dos linked to the lead (Pipedrive's activities).
  { name: 'c25-lead-todos', file: 'tests/agree/c25-lead-todos.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // B227, B228, B230, B232, B243, B245: the smaller items, on the real screens.
  { name: 'c25-agree-small', file: 'tests/agree/c25-agree-small.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 27 (agree; NEXT.md 9 Dec 16:22): B290 New agreement asks who, B279 today's rate typed on the check, B278 no stray
  // Version 2 after a send (Withdraw and Send a reminder now offered), B293, B295 and B294 (each price labelled on a phone).
  { name: 'c27-agree', file: 'tests/agree/c27-agree.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 32 (setup; NEXT.md 10 Dec 00:22 answer 2): B143, a package picked after a per-session start is invoiced its own way, said on one line, and Edit takes it back.
  { name: 'c32-setup', file: 'tests/agree/c32-setup.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 33 (r2walk; B375's run-through): c04 Joaquín in Chicago with the rate service off (coach_fx_rates answered
  // with a 500): the check's one grey line, Type today's rate, the rate back; and Finances' one-off cost in dollars.
  { name: 'r2walk-b375', file: 'tests/c33/r2walk-b375.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }, { tag: 'cad-390', env: { SIZES: '390', RUN: '2', CURRENCY: 'CAD', CLIENT: 'Noemi Castonguay', PRICE: '265', RATE: '1.74' } }] },
  // Cycle 33 (agree): B412, a question opened by Edit on the agreement's check saves with "Save my edit" and returns to the
  // check (rule 29am), as c01 Rowan (London) and c04 Joaquín (Chicago).
  { name: 'c33-check-edit', file: 'tests/agree/c33-check-edit.mjs', runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', WALKER: 'c01' } }, { tag: 'c04-390', env: { SIZES: '390', WALKER: 'c04' } },
    { tag: 'c01-390', env: { SIZES: '390', WALKER: 'c01' } }, { tag: 'c04-1280', env: { SIZES: '1280', WALKER: 'c04' } },
  ] },
  // Cycle 33 (agree): B411, the calls a day goes to 12 or No limit (193); a client books the 8th call on a day.
  // Cycle 33, r2cal: B443 Undo after Cancel the session puts the call back and tells nobody (told, quiet, a refused Undo
  // said and the screen kept true; 194), B418 Day, Week, Month, B417 the Discovery panel's title; c01 and c04, 390 and 1280.
  { name: 'c33-undo-cancel', file: 'tests/coach/c33-undo-cancel.mjs', sent: true, sql: ['supabase/migrations/194_undo_takes_back_cancel_notice.sql', 'supabase/194_undo_takes_back_cancel_notice_test.sql'], runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04' } },
    { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } }, { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04' } },
    { tag: 'no194-390', env: { SIZES: '390', PERSONA: 'c04', NO194: '1', RUN: '2' } },
  ] },
  { name: 'c33-calls-a-day', file: 'tests/coach/c33-calls-a-day.mjs', sql: ['supabase/migrations/193_calls_a_day.sql', 'supabase/193_calls_a_day_test.sql'], runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', WALKER: 'c01' } }, { tag: 'c04-390', env: { SIZES: '390', WALKER: 'c04' } },
    { tag: 'c01-390', env: { SIZES: '390', WALKER: 'c01' } }, { tag: 'c04-1280', env: { SIZES: '1280', WALKER: 'c04' } },
  ] },
  // Cycle 27, work: B286 (a workshop's answers, the list downloaded), B287 (on the Calendar, busy: 167), the coach's own
  // time on a workshop, B288's line and B277's Settings lines, as c01 (London) and c04 (Chicago).
  { name: 'c27-workshops', file: 'tests/coach/c27-workshops.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  { name: 'c54-invite-coach', file: 'tests/coach/c54-invite-coach.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // C56 (cycle 8, 151): the recovery codes made once and read back (two tabs, a reload, another page, then a new device
  // with the first set shown), Keep my old codes, and C54's bugs (B138, B139, B140, FC14, FC20).
  { name: 'c56-codes', file: 'tests/coach/c56-codes.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // B185 (cycle 23): the Team performance check walked end to end, its commit filed as one to-do (Done, never a blank
  // Add to-do), Edit from the results editing the same to-do.
  // Cycle 23's bugs (sweep slice 3): B175 Add to your contacts with email, phone and organisation, the record opening.
  { name: 'b175-contacts', file: 'tests/bugs-c23/b175-contacts.mjs', runs: [{ tag: '1280', env: { WIDTH: '1280' } }, { tag: '390', env: { WIDTH: '390' } }] },
  // B176: the organisation page's one agreements card, Use the Buyer as billing contact, City and its time zone.
  { name: 'b176-org', file: 'tests/bugs-c23/b176-org.mjs', runs: [{ tag: '1280', env: { WIDTH: '1280' } }, { tag: '390', env: { WIDTH: '390' } }] },
  // B180: Clients on a slow line (1.2 s a request): a return visit and Today to Clients, each timed to a drawn name.
  { name: 'b180-clients-timing', file: 'tests/bugs-c23/b180-clients-timing.mjs', runs: [{ tag: '1280', env: { WIDTH: '1280' } }] },
  // Cycle 23's run-through as c01 (rule 13): Add to your contacts, an organisation's page, a session's length, Clients.
  { name: 'walk-c01-c23', file: 'tests/bugs-c23/walk-c01.mjs', runs: [{ tag: '1280-1', env: { WIDTH: '1280', RUN: '1' } }, { tag: '1280-2', env: { WIDTH: '1280', RUN: '2' } }, { tag: '390-1', env: { WIDTH: '390', RUN: '1' } }, { tag: '390-2', env: { WIDTH: '390', RUN: '2' } }] },
  { name: 'team-check', file: 'tests/phase8/team-check.mjs', runs: [{ tag: '1440', env: { SIZES: '1440' } }, { tag: '400', env: { SIZES: '400' } }] },
  // Hotfix 3 (147) and its 9 Dec 02:22 §3 addition (cycle 23): Which client was it?, "Matched to Dan by you" with Undo,
  // and Change from the session page.
  // Cycle 27 (client; NEXT.md 9 Dec 16:22): B154 Plan my day again, B283 pinned notes, B284 a note found lands in view,
  // B285 the funder's invoices and the hint, B289 Leads' duplicate hint; two test coaches, each at 1280 and 390.
  // Cycle 28 (small): B309 (calendar items on Tomorrow at a glance), B315 (the toast over Quick add's sheet), B307 (Lead
  // reports' By stage card) and B314 (the Health Check's start page: the masked email and a pasted code).
  { name: 'c28-small', file: 'tests/coach/c28-small.mjs', runs: [{ tag: 'c01', env: { PERSONA: 'c01', SIZES: '1280,390' } }, { tag: 'c04', env: { PERSONA: 'c04', SIZES: '1280,390' } }] },
  // Cycle 29, zone: B326 (their zone first while offering), B324 (the night ask), B320 (Plan my day around a train), the week's weekend.
  { name: 'c29-zone', file: 'tests/coach/c29-zone.mjs', sent: true, runs: [{ tag: 'c01', env: { PERSONA: 'c01', SIZES: '1280,390' } }, { tag: 'c04', env: { PERSONA: 'c04', SIZES: '1280,390' } }] },
  { name: 'c27-client', file: 'tests/coach/c27-client.mjs', runs: [{ tag: 'c01', env: { PERSONA: 'c01', SIZES: '1280,390' } }, { tag: 'c04', env: { PERSONA: 'c04', SIZES: '1280,390' } }] },
  { name: 'fathom-choose', file: 'tests/fathom/choose.mjs', runs: [{ tag: '1280', env: { WIDTH: '1280' } }, { tag: '390', env: { WIDTH: '390' } }] },
  // B188 (cycle 23, fixl; 154): a poll's own page in the visitor's own zone, the confirmed page with the zone choice.
  { name: 'poll-zone', file: 'tests/coach/poll-zone.mjs', runs: [{ tag: '390+1280', env: { SIZES: '390,1280' } }] },
  { name: 'c28-polls', file: 'tests/coach/c28-polls.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 28, zone (NEXT.md 9 Dec 17:22, item 12; 171): a device in another zone asks once, client and coach alike.
  { name: 'zone-ask', file: 'tests/zone-ask/walk.mjs', runs: [{ tag: '1280', env: { SIZES: '1280', ZONE_ASK: '1' } }, { tag: '390', env: { SIZES: '390', ZONE_ASK: '1' } }] },
  // B169 (cycle 23, fixl): the wind down's first screen, the eye beside the question and one unnumbered box.
  { name: 'winddown-first', file: 'tests/winddown/first-screen.mjs', runs: [{ tag: '390+1280', env: { SIZES: '390,1280' } }] },
  // B187 (cycle 23, fixl): the Journal in two tabs, on the app's day.
  // B313 (cycle 28): at 390 too, typed through the phone's full-screen editor.
  { name: 'journal-two-tabs', file: 'tests/polish/journal-two-tabs.mjs', runs: [{ tag: '1280', env: { WIDTH: '1280' } }, { tag: '390', env: { WIDTH: '390' } }] },
  // The outside Health Check's Keep your results, with C22-HC-EMAIL's preview answer (cycle 23, fixl): the page on the dev
  // server, its database and /api answered in the page (tests/healthcheck/hc-shared.mjs). The report goes to the run's shots.
  { name: 'hc-keep', file: 'tests/healthcheck/flow.mjs', app: 'dev', runs: [{ tag: 'keep', env: { ONLY: '^keep', SIZES: '1440,400', MODES: 'light,dark' } }] },
  // C6-6 (cycle 8, hotfix 1b): the round Breathe button never covers content on a phone, and isn't drawn at 1280; put in
  // the runner in cycle 23 (fixl).
  { name: 'breathe-clear', file: 'tests/breathe/clear-of-content.mjs', runs: [{ tag: '390+1280', env: { WIDTHS: '390,1280' } }] },
  // Cycle 24, alerts (NEXT.md 9 Dec 07:22): B189 the notification switches badge the bell and toast, quiet hours hold the
  // toasts; FK14 (156) a coach-ended link says so with no resend, the server refusing it too; C6 Home's greeting on the
  // app day's clock, B204, B197 and B217 on their screens.
  { name: 'b189-alerts', file: 'tests/bugs-c24/b189-alerts.mjs', runs: [{ tag: '1280', env: { WIDTH: '1280' } }, { tag: '390', env: { WIDTH: '390' } }] },
  { name: 'fk14-ended-link', file: 'tests/bugs-c24/fk14-ended-link.mjs', runs: [{ tag: '1280', env: { WIDTH: '1280' } }, { tag: '390', env: { WIDTH: '390' } }] },
  // Cycle 24's run-through (rule 13) of the alerts lane: c01 and c04 (the coach), p13 and p09 (yearly and monthly Pro).
  { name: 'walk-alerts-c24', file: 'tests/bugs-c24/walk-alerts.mjs', runs: [
    { tag: 'c01-1280', env: { WIDTH: '1280', PERSONA: 'c01', RUN: '1' } }, { tag: 'c04-390', env: { WIDTH: '390', PERSONA: 'c04', RUN: '1' } },
    { tag: 'p13-390', env: { WIDTH: '390', PERSONA: 'p13', RUN: '1' } }, { tag: 'p09-1280', env: { WIDTH: '1280', PERSONA: 'p09', RUN: '1' } },
  ] },
  // Cycle 27, remind (NEXT.md 9 Dec 16:22; C18): Send a reminder now the Stripe way (B282: the current stage again, the
  // 24-hour question, one per double press), the true days overdue (B281), whole sentences (B280), and the outgoing
  // groups (B291 no Your pay, B292 Premises and office and Other). Walked by c01 and c04 with p09 and p13, at both sizes.
  { name: 'c27-remind', file: 'tests/coach/c27-remind.mjs', sent: true, runs: [
    { tag: 'c01-1280', env: { WIDTH: '1280', PERSONA: 'c01', RUN: '1' } }, { tag: 'c01-390', env: { WIDTH: '390', PERSONA: 'c01', RUN: '1' } },
    { tag: 'c04-390', env: { WIDTH: '390', PERSONA: 'c04', RUN: '1' } }, { tag: 'c04-1280', env: { WIDTH: '1280', PERSONA: 'c04', RUN: '1' } },
  ] },
  // Cycle 28 (agree): B302 (one reminder rule for agreements: Send another within 24 hours, the 7-day one kept) and B303
  // (a withdrawn agreement has no Copy link; its link says who withdrew it, 172), by c01 with p09 and c04 with p13.
  // Cycle 29, agree: B310 (the builder keeps a package's count; the length decides the end), B286 (Cancel their place,
  // told), 174 (the reminder log), two coach personas at 1280 and 390.
  // Cycle 30, agree: B304 (an organisation's agreement waiting for its sponsor: Copy link and Send a reminder now, the
  // same link, 180; withdrawn, it ends) and B362 (a team agreement lists its people's sessions), c01 and c04, 1280 and 390.
  { name: 'c30-agree', file: 'tests/agree/c30-agree.mjs', runs: [
    { tag: 'org-c01-1280', env: { PART: 'org', WIDTH: '1280', PERSONA: 'c01' } },
    { tag: 'org-c01-390', env: { PART: 'org', WIDTH: '390', PERSONA: 'c01' } },
    { tag: 'org-c04-390', env: { PART: 'org', WIDTH: '390', PERSONA: 'c04' } },
    { tag: 'org-c04-1280', env: { PART: 'org', WIDTH: '1280', PERSONA: 'c04' } },
    { tag: 'team-c01-1280', env: { PART: 'team', WIDTH: '1280', PERSONA: 'c01' } },
    { tag: 'team-c04-390', env: { PART: 'team', WIDTH: '390', PERSONA: 'c04' } },
  ] },
  { name: 'c29-agree', file: 'tests/agree/c29-agree.mjs', runs: [
    { tag: 'builder-c01-1280', env: { PART: 'builder', WIDTH: '1280', PERSONA: 'c01' } },
    { tag: 'builder-c01-390', env: { PART: 'builder', WIDTH: '390', PERSONA: 'c01' } },
    { tag: 'builder-c04-390', env: { PART: 'builder', WIDTH: '390', PERSONA: 'c04' } },
    { tag: 'builder-c04-1280', env: { PART: 'builder', WIDTH: '1280', PERSONA: 'c04' } },
    { tag: 'place-c01-1280', env: { PART: 'place', WIDTH: '1280', PERSONA: 'c01' } },
    { tag: 'place-c01-390', env: { PART: 'place', WIDTH: '390', PERSONA: 'c01' } },
    { tag: 'place-c04-390', env: { PART: 'place', WIDTH: '390', PERSONA: 'c04' } },
    { tag: 'place-c04-1280', env: { PART: 'place', WIDTH: '1280', PERSONA: 'c04' } },
    { tag: 'log-c01-1280', env: { PART: 'log', WIDTH: '1280', PERSONA: 'c01' } },
    { tag: 'log-c01-390', env: { PART: 'log', WIDTH: '390', PERSONA: 'c01' } },
    { tag: 'log-c04-390', env: { PART: 'log', WIDTH: '390', PERSONA: 'c04' } },
    { tag: 'log-c04-1280', env: { PART: 'log', WIDTH: '1280', PERSONA: 'c04' } },
  ] },
  { name: 'c28-agree', file: 'tests/agree/c28-agree.mjs', runs: [
    { tag: 'c01-1280', env: { WIDTH: '1280', PERSONA: 'c01' } }, { tag: 'c01-390', env: { WIDTH: '390', PERSONA: 'c01' } },
    { tag: 'c04-390', env: { WIDTH: '390', PERSONA: 'c04' } }, { tag: 'c04-1280', env: { WIDTH: '1280', PERSONA: 'c04' } },
  ] },
  { name: 'alerts-lane-screens', file: 'tests/bugs-c24/lane-screens.mjs', runs: [{ tag: '1280', env: { WIDTH: '1280' } }, { tag: '390', env: { WIDTH: '390' } }] },
  // Cycle 24 (tools): B206 and the six-tool rule (NEXT.md 9 Dec 07:22 answer 3): each form tool walked to its commit, one
  // to-do in todos from the commit step on the day picked, "Added to this week", linked to the saved item, at 1280 and 390.
  { name: 'c24-commits', file: 'tests/tools/c24-commits.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 24 (tools): the inside Health Check's next step that lands (NEXT.md 9 Dec 07:22 §5 note C7), at 1280 and 390.
  { name: 'c24-hc-next', file: 'tests/healthcheck/c24-next-step.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 24 (tools): B208 the feedback script's first slot lower-cased (never a name), B209 the browser's Back one screen
  // at a time in Give difficult feedback, at 1280 and 390.
  { name: 'c24-feedback', file: 'tests/tools/c24-feedback.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 25 (small): B223 answer taps guarded after a move, B234 Get unstuck's Which day? and Time (client and guest),
  // B239 a small town's state zone and Enter, B235 the flight home's month, B246 the booking month's other days.
  { name: 'c25-small', file: 'tests/tools/c25-small.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 27 (guest): B296 a guest's Get unstuck step filed on claim on the day and time they picked (166) and "Your next
  // step is on Friday's list."; B297 the grey day-and-time line on the guest's end page and Life balance's Your review;
  // B298 Life balance's optional Time beside When?. Daniela (p03) and Tomasz (p15) as guests, Rafael (p11) and Grace (p05).
  // Cycle 29 (guest; NEXT.md 9 Dec 17:55, 175): tools open straight in from a coach's standing link. From Today the link
  // is in the clipboard within 30 seconds (timed), a fresh browser opens the first question in one step, Save records a
  // one-time return link that reopens the work once. Owner and associate (c01, c02), guests p01 and p15.
  { name: 'straight-in', file: 'tests/guests/straight-in.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '640+390', env: { SIZES: '640,390' } }] },
  // Cycle 30 (straight; NEXT.md 9 Dec 17:55 points 1, 2, 4 and 5; 186): the outside Health Check straight in from the
  // coach's standing link, timed from Today, saved at the end with its return link and PDF (the stand-in's sent file),
  // the coach's results email and the saved results, and For a client landing on the client's page.
  { name: 'c30-straight', file: 'tests/guests/straight-in-hc.mjs', sent: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '640+390', env: { SIZES: '640,390' } }] },
  { name: 'c27-guest', file: 'tests/guest/c27-guest.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 24 (tools): B205, peak moments and travel plans' flights in Home's Upcoming, "Today: …" on the day, 1280 and 390.
  { name: 'c24-upcoming', file: 'tests/home/c24-upcoming.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 24 (tools): B200 the coach's weekly review opens with last week's change and makes it a to-do for Monday; B201
  // no bare zeros in What got done; the page's clock on this week's Friday, the owner at 1280 and the second coach at 390.
  { name: 'c24-weekly-review', file: 'tests/coach/c24-weekly-review.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 26, close: B259 the guided close names what still runs and offers Tim's two choices (after the last session, or
  // today with the sessions cancelled through 095's notices and the agreement ended), and a planned close on its day.
  { name: 'b259-close', file: 'tests/coach/b259-close.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // B264: Carry on the draft agreement reopens at the check; the offer's line says Edit.
  // B255 Book a call's picker, B256 early or late for the client, B265 the visitor's own time alone, B257 Email Alex past
  // the cut-off (165), B124 the per-session price on the confirm step and none when an organisation funds it.
  { name: 'c26-booking', file: 'tests/coach/c26-booking.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // C25-POLL-ZONE (165): a poll visitor's zone is saved with their answer and remembered in the browser.
  { name: 'poll-zone-saved', file: 'tests/coach/poll-zone-saved.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  { name: 'b264-carry-on', file: 'tests/agree/b264-carry-on.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 26 (small): B272 the Time audit's Strategy never picked for the person and its Time picked in 15-minute steps;
  // B276 one Done finishes a phone Journal entry. Two people from tests/personas at each size.
  { name: 'c26-small', file: 'tests/tools/c26-small.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 26 (small, the coach): B262 the phone stage list with Undo, B258 the ticks inside the card, B260 and B261 a
  // group's lines, Fathom's two real shapes and "Remember <email> for Dan?" (164).
  { name: 'c26-small-coach', file: 'tests/coach/c26-small-coach.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 28 (client): B272 everywhere, each form tool's commit walked with two Strategies and nothing picked: "Choose a
  // Strategy", refused with "Choose a Strategy to carry on." and no to-do, then filed under the one picked. Margaret (p01)
  // at 1280, Grace (p05) at 390. Migration 169 run twice with its test on the snapshot (B244).
  { name: 'c28-commits', file: 'tests/tools/c28-commits.mjs', sql: ['supabase/migrations/169_health_check_link_30_days.sql', 'supabase/169_health_check_link_30_days_test.sql'], runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 29 (client): every tool's commit on the one commit-day control (C28-COMMIT-DAY), its Time (B323), one press on
  // Another day with the Time list open (B338), the browser's Back inside the form tools (FK7), and the feedback script
  // (B322, B331) and saved page (B332).
  { name: 'c29-commits', file: 'tests/tools/c29-commits.mjs', sql: ['supabase/migrations/169_health_check_link_30_days.sql', 'supabase/169_health_check_link_30_days_test.sql'], runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 30 (tools): B348 the wash's line moves on every screen, B349 its step's day and time, B365 a first peak review's
  // next chance (once through the queue), B366, B361 straight in, B364 a guest's Prepare time at sign-up (183), item 7.
  // Cycle 31, clients: B373 (the close page's header on a planned close), B374 (a group with no engagement), FC22 and C50
  // (an automation's to-do names the lead), B385 (a straight-in save's next step filed on sign-up, 187), each at 1280 and
  // 390 by two coaches; 187 run again with its test on the snapshot. B380 is c30-agree's O6.
  { name: 'c31-clients', file: 'tests/coach/c31-clients.mjs', sql: ['supabase/migrations/187_claim_files_commits.sql', 'supabase/187_claim_files_commits_test.sql'], runs: [
    { tag: 'close-c01-1280', env: { PART: 'close', WIDTH: '1280', PERSONA: 'c01' } },
    { tag: 'close-c04-390', env: { PART: 'close', WIDTH: '390', PERSONA: 'c04' } },
    { tag: 'group-c01-1280', env: { PART: 'group', WIDTH: '1280', PERSONA: 'c01' } },
    { tag: 'group-c04-390', env: { PART: 'group', WIDTH: '390', PERSONA: 'c04' } },
    { tag: 'auto-c04-390', env: { PART: 'auto', WIDTH: '390', PERSONA: 'c04' } },
    { tag: 'auto-c01-1280', env: { PART: 'auto', WIDTH: '1280', PERSONA: 'c01' } },
    { tag: 'claim-c01-1280', env: { PART: 'claim', WIDTH: '1280', PERSONA: 'c01' } },
    { tag: 'claim-c04-390', env: { PART: 'claim', WIDTH: '390', PERSONA: 'c04' } },
  ] },
  { name: 'c30-tools', file: 'tests/tools/c30-tools.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 32 (tools; NEXT.md 10 Dec 02:22 answer 6 and 00:22 answer 7): B300 a dated to-do with no Strategy on its day
  // (Home, the sprint's week, the Daily plan), B378 (c) Home's Quick add with the Strategy optional, Get unstuck's step
  // starting empty under the option's words and "On <day> at 09:30.", at 1280 and 390. 191 is run a second time over
  // the base (safe to run twice) with its test, and 187's test still passes after it.
  { name: 'c32-tools', file: 'tests/tools/c32-tools.mjs', sql: ['supabase/migrations/191_claim_files_health_check_step.sql', 'supabase/191_claim_files_health_check_step_test.sql', 'supabase/187_claim_files_commits_test.sql'], runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 28 (client): B244 the Health Check link's 30 days (Rowan Pell's list, Send a new link, the guest's ended page),
  // B257 "Clients see:" on Your details, the Monthly review's skippable commit and its line (B312), at 1280 and 390.
  { name: 'c28-client', file: 'tests/tools/c28-client.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 29 (small): the one-box Where? (Alex books with a new place, then picks it), FP1 and FP2 (Rowan Pell sends a
  // link again and downloads a finished one's PDF; 179), B244's Works until on Tools sent, B328 and B330.
  { name: 'c29-small', file: 'tests/coach/c29-small.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 29 (walks; working rule 13): the second people's run-throughs of B265, B257 and its line, B124 at 390, the
  // poll's zone, B262, B258, Fathom's Remember and its three follow-ups, the plan pop-up's Monthly / Yearly (B275) and the
  // peak review's, team check's and inside Health Check's commits with nothing pre-picked; each screen recorded.
  { name: 'walk-c29', file: 'tests/personas/walk-c29.mjs', runs: [
    { tag: '1280-guests', env: { SIZES: '1280', PARTS: 'visitor,cutoff,price,line,poll' } }, { tag: '1280-coach', env: { SIZES: '1280', PARTS: 'stage,choosing,fathom,plan' } },
    { tag: '390-guests', env: { SIZES: '390', PARTS: 'visitor,cutoff,price,line,poll' } }, { tag: '390-coach', env: { SIZES: '390', PARTS: 'stage,choosing,fathom,plan' } },
    // Cycle 31 (B378): the peak review, team check and Health Check commits with no Strategy, a run of their own.
    { tag: '1280-commits', env: { SIZES: '1280', PARTS: 'commits' } }, { tag: '390-commits', env: { SIZES: '390', PARTS: 'commits' } }] },
  // Cycle 30 (alerts): sweep slice 0's coach-side bugs. B340 (184: a lead's single-use link books into that lead by id),
  // B341 and B342 (the booked and 10-minute toasts on the coach's own clock, the next-call bar kept in view on a phone),
  // B343 (a lead's Book a call never picks a client by name), B345 (184: a password set isn't "not set up yet") and B347
  // (Home's Upcoming in one clock setting), as c01 (London device) and c04 (Chicago device).
  { name: 'c30-alerts', file: 'tests/coach/c30-alerts.mjs', runs: [
    { tag: 'c01-1280', env: { PERSONA: 'c01', SIZES: '1280' } }, { tag: 'c01-390', env: { PERSONA: 'c01', SIZES: '390' } },
    { tag: 'c04-1280', env: { PERSONA: 'c04', SIZES: '1280' } }, { tag: 'c04-390', env: { PERSONA: 'c04', SIZES: '390' } }] },
  // Cycle 30 (walks; working rule 13): the second people's run-throughs of cycle 29's "partly" items: the one-box Where?
  // as c02 (the associate) and c04 (Chicago), with Edit the call; FP1 and FP2 as Sasha Quill, the second partner; B328 as
  // c02 and c04; B327 (a lead won, the client's line) as c01 and c04; B329 (Friday's review, nothing done) as c02 and c04;
  // and B324's poll side (c01 to p13 Marcus in Chicago, c04 to p08 Tamsin in Sydney). Each screen recorded.
  { name: 'walk-c30', file: 'tests/personas/walk-c30.mjs', runs: [
    { tag: '1280-a', env: { SIZES: '1280', PARTS: 'where,partner' } }, { tag: '1280-b', env: { SIZES: '1280', PARTS: 'words,poll' } },
    { tag: '390-a', env: { SIZES: '390', PARTS: 'where,partner' } }, { tag: '390-b', env: { SIZES: '390', PARTS: 'words,poll' } }] },
  // Cycle 31 (booking, Tim's job J1; NEXT.md 9 Dec 23:22): B370 (a visitor's move alerts "… moved their Discovery call to
  // …", the booked line never names the moved time), FM18 (a stale tab's move is refused, one notice; two tabs, then two
  // devices), B390 (a client's Book, Move and Cancel fully pressable above the Breathe band) and B381 (the Where? list in
  // view on a sheet, the box's words kept and selected).
  { name: 'c31-booking', file: 'tests/coach/c31-booking.mjs', sent: true, runs: [
    { tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } },
    { tag: 'devices', env: { SIZES: '1280,390', PARTS: 'tabs', TWO: 'devices', DEVICE: 'America/Chicago' } }] },
  // Cycle 32, zone (NEXT.md 10 Dec 00:22, answer 5, J10): dragging working hours while travelling with the hours left at
  // home saves what's dragged (c01 London in Chicago, c04 Chicago in London), at 1280 and 390; 188 run again with its
  // test on the snapshot (a zoneless client is never put on the coach's travel zone).
  { name: 'c32-zone', file: 'tests/coach/c32-zone.mjs', sql: ['supabase/migrations/188_client_zone_fallback.sql', 'supabase/188_client_zone_fallback_test.sql'], runs: [
    { tag: 'c01', env: { PERSONA: 'c01', SIZES: '1280,390' } }, { tag: 'c04', env: { PERSONA: 'c04', SIZES: '1280,390' } }] },
  // Cycle 32, items (NEXT.md 10 Dec 02:22 and 00:22): B400 (Tools' saved work behind one line, nothing private in view
  // after Copy link), B401 (Working hours away: one away line, no "Times are in" beside it), B391 (Keep as a client
  // cancels the close's early end, "Let … know" told only when they were told), and Book a call's "Choose who it's
  // with" under its own box. c01 (London) and c04 (Chicago), each at 1280 and 390. B405 is c31-booking's tabs.
  { name: 'c32-items', file: 'tests/coach/c32-items.mjs', sent: true, runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04', RUN: '2' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04', RUN: '2' } }] },
  // Cycle 33, r2close (NEXT.md 10 Dec 09:22): B438 (Keep goes back to the client's page), B439 ("Let … know" right above
  // Keep), End today's check (answer 4e), B440 (the coach's zone question as one line at the top), B441 (the currency
  // line's reason), c27-agree (a per-session price missing, said on the check's fee row with its box) and the two help
  // lines (answer 3). c01 Rowan and c04 Joaquín (working from Chicago), each at 1280 and 390.
  { name: 'c33-r2close', file: 'tests/c33/r2close.mjs', sent: true, runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04', RUN: '2' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04', RUN: '2' } }] },
  // Cycle 33, scen helper (NEXT.md 10 Dec 07:22 points 2 and 3): B438 a workshop in instalments, from Add client to its
  // agreement's check and its first instalment drafted; B439 Book a call on a day across the clocks changing in 5 steps.
  // c01 Rowan (London) and c04 Joaquín (working from Chicago, keeping UK time), each at 1280 and 390.
  { name: 'c33-scen', file: 'tests/coach/c33-scen.mjs', sql: ['tests/scenarios/seed-scenarios.sql'], runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } },
    { tag: 'c01', env: { SIZES: '1280,390', WALKER: 'c01' } }, { tag: 'c04', env: { SIZES: '1280,390', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }] },
  // Cycle 33 (answer 4k): the coach suites' set week itself (tests/clock-shift.mjs): the database, Node and the page on
  // Wednesday 9 Dec 2026, 09:30 London, the seed's three sessions on Today and the week of Monday 7 Dec.
  { name: 'c33-set-week', file: 'tests/coach/c33-set-week.mjs', setWeek: true, runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }] },
  // Cycle 34, agree (NEXT.md 10 Dec 12:22, answer 1): B452, a workshop paid a deposit then the rest says so on the check,
  // the Read and the PDF (a club funding one: no money for the person coached); B453, its day starts empty and is asked.
  { name: 'c34-agree', file: 'tests/coach/c34-agree.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } },
    { tag: 'c01', env: { SIZES: '1280,390', WALKER: 'c01' } }, { tag: 'c04', env: { SIZES: '1280,390', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }] },
  // Cycle 34, helper "rules": B450 (a straight-in mistake is one coral line, no "!"), B451 (the Guided tool frame's
  // full-width Next, guest and signed in), B454 (New invoice's Edit the currency tapped 44 by 44), B455 (a coach's hidden
  // help in coach_settings) and B456 (checked: the phone's bottom bar is the coach's menu). Run 2 swaps the coaches and
  // walks another guest.
  // Cycle 35, zone: B464 (the coach's zone line one line on a phone, the hours tick only after Use it), B463 (the client's
  // zone question the same calm line at the top of the client frame, not a sheet), B482 point 4 (Needs you's summary
  // detail says "Write …" once, "Open the write-up") and point n (No limit first in the calls-a-day picker).
  { name: 'c35-zone', file: 'tests/c35/zone.mjs', runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04', RUN: '2' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04', RUN: '2' } },
  ] },
  { name: 'c34-rules', file: 'tests/c34/rules.mjs', runs: [{ tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } }, { tag: 'run2', env: { SIZES: '390,1280', RUN: '2' } }] },
  // Cycle 35, helper book: B467 (no client booking inside a pause; migration 195 run again with its test on the
  // snapshot), C15 walked (the coach pauses, the client is told), B466 (both times name their place), B477 (Every is
  // picked) and B476 (a toast clear of a stuck side list and a table's headings), c01 and c04 at 1280 and 390, twice.
  { name: 'c35-book', file: 'tests/c35/book.mjs', setWeek: false, sql: ['supabase/migrations/195_no_client_booking_in_a_pause.sql', 'supabase/195_no_client_booking_in_a_pause_test.sql'], runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04' } },
    { tag: 'run2', env: { SIZES: '390', PERSONA: 'c04', RUN: '2' } }, { tag: 'run2-1280', env: { SIZES: '1280', PERSONA: 'c01', RUN: '2' } }] },
  // Cycle 36, helper book: B490 (a client can't move a session into a pause, My coaching and the session link, the
  // paused line over the times after it; migration 198 run again with its test on the snapshot; the coach still moves
  // it) and B491 (a workshop's words), c01 and c04 at 1280 and 390, twice.
  { name: 'c36-book', file: 'tests/c36/book.mjs', setWeek: false, sql: ['supabase/migrations/198_no_client_move_into_a_pause.sql', 'supabase/198_no_client_move_into_a_pause_test.sql'], runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04' } },
    { tag: 'run2', env: { SIZES: '390', PERSONA: 'c04', RUN: '2' } }, { tag: 'run2-1280', env: { SIZES: '1280', PERSONA: 'c01', RUN: '2' } }] },
  // Cycle 37, helper book: B484 (the cancel and the drag's move answer "tell them?" with two buttons, no tick), booking-0025
  // (an Undo after the server dealt with a quiet cancel tells the client nothing), B512 (a client's Move offers the
  // session's own day and time; migration 199 run again with its test on the snapshot) and B505 (Book is the main
  // button), c01 and c04 at 1280 and 390, twice.
  { name: 'c37-book', file: 'tests/c37/book.mjs', setWeek: false, sent: true, sql: ['supabase/migrations/199_move_shows_own_time.sql', 'supabase/199_move_shows_own_time_test.sql'], runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04' } },
    { tag: 'run2', env: { SIZES: '390', PERSONA: 'c04', RUN: '2' } }, { tag: 'run2-1280', env: { SIZES: '1280', PERSONA: 'c01', RUN: '2' } }] },
  // Cycle 37, helper "pause": B490's remainder (the paused card's "Email Alex" on My coaching, the booking link and the
  // session link; the Pause check's "Chloe can’t book sessions during the pause; you still can."), B501 (paused reminders
  // say "Reminders are paused." with no day or bare "0 of 3", the panel and the invoice page) and B503 (Book a call and
  // Edit the call say a client's pause, nothing refused), c01 and c04 at 1280 and 390, twice. Migration 198 run on the
  // snapshot, as c36-book does.
  { name: 'c37-pause', file: 'tests/c37/pause.mjs', setWeek: false, sql: ['supabase/migrations/198_no_client_move_into_a_pause.sql'], runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04' } },
    { tag: 'run2', env: { SIZES: '390', PERSONA: 'c04', RUN: '2' } }, { tag: 'run2-1280', env: { SIZES: '1280', PERSONA: 'c01', RUN: '2' } }] },
  // Cycle 38, helper book: booking-0187 (the coach's Book a call never greys a day for the calls a day or the notice; grey
  // lines say what's over, nothing refused; the client keeps the limits), B513 (a Discovery call's panel says "Cancel the
  // call" with B484's two buttons), B527 (a pause still to come said above Move's times) and B490's open-ended pause on
  // the session link ("Coaching is paused", Email Alex the main button), c01 and c04 at 1280 and 390, twice. 198 run on
  // the snapshot, as c37-pause does.
  { name: 'c38-book', file: 'tests/c38/book.mjs', setWeek: false, sql: ['supabase/migrations/198_no_client_move_into_a_pause.sql', 'supabase/migrations/201_link_coach_email_and_health_check_find.sql'], runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04' } },
    { tag: 'run2', env: { SIZES: '390', PERSONA: 'c04', RUN: '2' } }, { tag: 'run2-1280', env: { SIZES: '1280', PERSONA: 'c01', RUN: '2' } }] },
  // Cycle 39, helper book: B544 (a move to a call's own time is no change: the coach's Edit the call and drag, the
  // client's My coaching, the session link), S37-3 (203: a lead's only call cancelled goes back a stage, "Call cancelled
  // …" on its record), B536 (an open-ended pause on My Account › Coaching), B537 and B538 (a travelling coach's shown
  // zone and a new workshop's zone) and B541's safe half ("On Zoom or in person"), c01 and c04 at 1280 and 390, twice.
  { name: 'c39-book', file: 'tests/c39/book.mjs', setWeek: false, sql: ['supabase/migrations/198_no_client_move_into_a_pause.sql', 'supabase/migrations/201_link_coach_email_and_health_check_find.sql', 'supabase/migrations/203_lead_back_after_cancelled_call.sql', 'supabase/203_lead_back_after_cancelled_call_test.sql'], runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04' } },
    { tag: 'run2', env: { SIZES: '390', PERSONA: 'c04', RUN: '2' } }, { tag: 'run2-1280', env: { SIZES: '1280', PERSONA: 'c01', RUN: '2' } }] },
  // Cycle 40, helper book: B547 with B548 and B549 (one paused path: Ava's My coaching shows the paused line and Email
  // Alex, no Book a session, no "yet"; Priya's pause still to come keeps Book; Links to send says "Coaching is paused"),
  // B536's second person (Ava), B553 and B538's second coach (Use it saves the place; a new workshop starts there) and
  // B557 (Quick add's "fri" at Thu 21:38 in Chicago is Fri 11 Dec), c01 and c04 at 1280 and 390, twice.
  { name: 'c40-book', file: 'tests/c40/book.mjs', setWeek: false, runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04' } },
    { tag: 'run2', env: { SIZES: '390', PERSONA: 'c04', RUN: '2' } }, { tag: 'run2-1280', env: { SIZES: '1280', PERSONA: 'c01', RUN: '2' } }] },
  // Cycle 41, helper book: B575 (204: a client's move to the session's own time answers unchanged on the server, nothing
  // written; run here with its test on the snapshot), B578 (Move marks the session's own time "Current time": My
  // coaching, the session link, the coach's Edit the call), B580 (Book a call's next free time stays inside working hours,
  // "Outside your hours." only when none is free there) and B577 (an open-ended pause running: no old end date on My
  // Account › Coaching). Rowan with Chloe and Joaquín (Chicago) with Priya, at 1280 and 390, twice.
  { name: 'c41-book', file: 'tests/c41/book.mjs', setWeek: false, sql: ['supabase/198_no_client_move_into_a_pause_test.sql', 'supabase/migrations/204_move_to_own_time_unchanged.sql', 'supabase/204_move_to_own_time_unchanged_test.sql'], runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01', CLIENT: 'chloe' } }, { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01', CLIENT: 'chloe' } },
    { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04', CLIENT: 'priya' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04', CLIENT: 'priya' } },
    { tag: 'run2', env: { SIZES: '390', PERSONA: 'c04', CLIENT: 'chloe', RUN: '2' } }, { tag: 'run2-1280', env: { SIZES: '1280', PERSONA: 'c01', CLIENT: 'priya', RUN: '2' } }] },
  // Cycle 41, helper coach: B559 (coach Today's phone opening: one row of quiet links, no "Not now" beside a session's
  // button, "Not this week" on Friday's prompts, holding in a new tab), B562 (no engagement kind chosen until the coach
  // picks one; an edit keeps the saved kind) and B576 (Undo after Cancel the call puts the lead's stage, next step and
  // record back), c01 and c04 at 1280 and 390, twice. The real date (the today part sets its page's clock itself).
  { name: 'c41-coach', file: 'tests/c41/coach.mjs', setWeek: false, runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04' } }, { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04' } },
    { tag: 'run2', env: { SIZES: '390', PERSONA: 'c04', RUN: '2' } }, { tag: 'run2-1280', env: { SIZES: '1280', PERSONA: 'c01', RUN: '2' } }] },
  // Cycle 35, helper "inv" (NEXT.md 10 Dec 12:22 e, f, g, h, s): B461 (a workshop's instalments a month apart from the
  // first payment, the agreement naming the same days), B462 (a split charges the club its share, "(60% of £150)"),
  // B468 (a settled invoice has no Due row, "Wed 9 Dec · Bank transfer"; a void's line), B482 g and s. Run 2: Joaquín.
  // Cycle 36, helper "inv" (NEXT.md 10 Dec 17:22 answers 5 and 6): B360 an organisation invoice with no billing email
  // asks who it goes to on the invoice (the Sent to picker, "Add an email", kept on their billing details) and is sent
  // from the New invoice page; B489 "Send it again" and B344's "It goes from Alex Morgan, and replies come to you.";
  // B493 a draft row says "for" once and Update all prices has one help line. Run 2: Joaquín, adding an email.
  { name: 'c36-inv', file: 'tests/c36/inv.mjs', sent: true, setWeek: true, runs: [{ tag: 'c01-1280', env: { SIZES: '1280', WALKER: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', WALKER: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }, { tag: 'c04-390', env: { SIZES: '390', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }] },
  { name: 'c35-inv', file: 'tests/c35/inv.mjs', setWeek: true, runs: [{ tag: 'c01-1280', env: { SIZES: '1280', WALKER: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', WALKER: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }, { tag: 'c04-390', env: { SIZES: '390', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }] },
  // Cycle 35, helper "agree" (NEXT.md 10 Dec 12:22): B474 a workshop asks "Where is the workshop?"; B473 a club-funded
  // workshop's Read and PDF keep its day and place, never the money (196, run twice here with its test); B482 m Sign and
  // send with no price opens the box with "Add the price of a session first.", End today names the client; B482 r a
  // package picked after a per-session start keeps its own price, "Package of 7 sessions, …", up front said once.
  { name: 'c35-agree', file: 'tests/c35/agree.mjs', sql: ['supabase/migrations/196_funded_workshop_day.sql', 'supabase/196_funded_workshop_day_test.sql'], runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', WALKER: 'c01' } }, { tag: 'c04-390', env: { SIZES: '390', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago' } },
    { tag: 'c01-390', env: { SIZES: '390', WALKER: 'c01', RUN: '2' } }, { tag: 'c04-1280', env: { SIZES: '1280', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } },
  ] },
  // Cycle 36, helper "leads" (NEXT.md 10 Dec 17:22 answers 1, 2 and 7): B485 a single-use link made from a lead's Book a
  // call carries the lead and a booking fills an empty lead email (198's part, run here with its test); B486 time away
  // names the Discovery calls inside it as well as sessions; B498 coach Today opens at the top with the next-call bar,
  // with and without the reminder toast. Rowan (London) and Joaquín (Chicago), at 390 and 1280, twice.
  { name: 'c36-leads', file: 'tests/c36/leads.mjs', setWeek: false, sql: ['supabase/migrations/198_no_client_move_into_a_pause.sql', 'supabase/198_no_client_move_into_a_pause_test.sql'], runs: [
    { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } }, { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } },
    { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04' } }, { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04' } },
    { tag: 'run2', env: { SIZES: '1280,390', PERSONA: 'c04', RUN: '2' } }, { tag: 'run2-c01', env: { SIZES: '390,1280', PERSONA: 'c01', RUN: '2' } }] },
  // Cycle 37, helper "cal" (NEXT.md 10 Dec 18:22, 19:22 and 16:22): B500 every second time on a coach screen 24-hour
  // (the month and day lists, the session's panel, Edit the call, Book a call's suggestions and Starts line; Hannah and
  // Jordan keep their own 12-hour clock), B497 no reminder toast over the next-call bar, B476 a toast in a phone sheet
  // sits in its header line, B514 the toast's room scroll given back, B477 How many times pressed or typed, B464 the
  // zone line one row at 390 with a long place. Rowan (London) and Joaquín (Chicago), at 390 and 1280, twice.
  { name: 'c37-cal', file: 'tests/c37/cal.mjs', setWeek: false, runs: [
    { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } }, { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } },
    { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04' } }, { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04' } },
    { tag: 'run2', env: { SIZES: '1280,390', PERSONA: 'c04', RUN: '2' } }, { tag: 'run2-c01', env: { SIZES: '390,1280', PERSONA: 'c01', RUN: '2' } }] },
  // Cycle 37, helper "money" (NEXT.md 10 Dec 18:22 answer 5, 16:22 answer 3e): B492 Dana (per session at £150) signs the
  // Leadership Sprint by link and Ulric signs in the portal, and each engagement becomes what was signed, drafts made
  // before redrafted (200, run here with its test); B510 New invoice's Sent to and Addressed to chevrons; B415 Finances'
  // Search and Filter 44px; B511 a workshop's check says the town once. Rowan (London) and Joaquín (Chicago), 1280 and 390.
  // Cycle 38, helper "today" (B526): coach Today and the calendar's walk, written in Phase 6a and never registered, so they
  // never ran. Both pin their own page clock (17 Nov 2026), so they keep the real date's snapshot.
  { name: 'coach-today', file: 'tests/coach/today.mjs', runs: [
    { tag: 'tue', env: { STATES: 'tue' } }, { tag: 'eve-fri', env: { STATES: 'eve,fri' } },
    { tag: 'cap-associate', env: { STATES: 'cap,associate' } }, { tag: 'flow', env: { STATES: 'flow' } }] },
  { name: 'cal-flows', file: 'tests/coach/cal-flows.mjs', runs: [
    { tag: 'owner-none', env: { ROLES: 'owner', DB: 'none' } }, { tag: 'owner-there', env: { ROLES: 'owner', DB: 'there' } },
    { tag: 'associate-none', env: { ROLES: 'associate', DB: 'none' } }, { tag: 'associate-there', env: { ROLES: 'associate', DB: 'there' } }] },
  // Cycle 38, helper "today": B519 a to-do kept for today isn't carried over when planning again; B384 a client's last
  // session on the coach's shown zone (Joaquín with no zone saved, his laptop in Chicago); B388 a booking's toast with its
  // time on a fresh open (checked, not reproduced). Rowan (London) and Joaquín (Chicago), at 390 and 1280, twice.
  // Cycle 39, helper tests: B530 (each scenario worker a coach of its own, tests/scenarios/lib/coach-rooms.mjs):
  // booking-0163, 0171 and 0184 pass on three rooms with Alex's Thu 10 Dec full, and the one-coach control can't pick
  // it. In the set week; the scenario runner's drivers are the laptop's, so 1280 only, twice.
  { name: 'c39-scenario-rooms', file: 'tests/c39/scenario-rooms.mjs', setWeek: true, runs: [{ tag: '1280', env: { RUN: '1' } }, { tag: 'run2', env: { RUN: '2' } }] },
  { name: 'c38-today', file: 'tests/c38/today.mjs', setWeek: false, runs: [
    { tag: 'c01-390', env: { SIZES: '390', PERSONA: 'c01' } }, { tag: 'c01-1280', env: { SIZES: '1280', PERSONA: 'c01' } },
    { tag: 'c04-390', env: { SIZES: '390', PERSONA: 'c04' } }, { tag: 'c04-1280', env: { SIZES: '1280', PERSONA: 'c04' } },
    { tag: 'run2-c01-390', env: { SIZES: '390', PERSONA: 'c01', RUN: '2' } }, { tag: 'run2-c01-1280', env: { SIZES: '1280', PERSONA: 'c01', RUN: '2' } },
    { tag: 'run2-c04-390', env: { SIZES: '390', PERSONA: 'c04', RUN: '2' } }, { tag: 'run2-c04-1280', env: { SIZES: '1280', PERSONA: 'c04', RUN: '2' } }] },
  { name: 'c37-money', file: 'tests/c37/money.mjs', sent: true, setWeek: false, sql: ['supabase/migrations/200_engagement_follows_signed.sql', 'supabase/200_engagement_follows_signed_test.sql'], runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', WALKER: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', WALKER: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }, { tag: 'c04-390', env: { SIZES: '390', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }] },
  // Cycle 38, helper "links" (NEXT.md 10 Dec 22:50 and 22:22): K60 a bare /health-check (and /health-check/) opens the
  // outside Health Check's email and code screen, signed out and signed in as a client, a wrong code refused, the right
  // one opening her own Health Check (201's alignment_find); B523 a coach with no "Email clients see" keeps "Email Alex"
  // on Chloe's paused links (201's _link_row); B515 "You get this because you booked a Discovery call." 1280 and 390, twice.
  { name: 'c38-links', file: 'tests/c38/links.mjs', setWeek: false, sql: ['supabase/migrations/201_link_coach_email_and_health_check_find.sql', 'supabase/201_link_coach_email_and_health_check_find_test.sql'], runs: [
    { tag: '1280', env: { SIZES: '1280' } }, { tag: '390', env: { SIZES: '390' } },
    { tag: 'run2-390', env: { SIZES: '390', RUN: '2' } }, { tag: 'run2-1280', env: { SIZES: '1280', RUN: '2' } }] },
  // Cycle 38, money: B516 (a void with "Invoice them again later" back in Needs you), 1b (a session held before signing
  // drafted at its own price; 202), B520, B524 and B525.
  { name: 'c38-money', file: 'tests/c38/money.mjs', sent: true, setWeek: false, sql: ['supabase/migrations/202_engagement_held_price.sql', 'supabase/202_engagement_held_price_test.sql'], runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', WALKER: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', WALKER: 'c01' } },
    { tag: 'c04-1280', env: { SIZES: '1280', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }, { tag: 'c04-390', env: { SIZES: '390', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }] },
  // Cycle 39, money: B528 (a tapped Needs you row lands below the header at 390), B531 (a let-go void never invoiced
  // again), B529 (New invoice from an organisation starts from its terms), B520 (every invoice row names its payer at
  // 390), B539 and B540 (Ulric's package price and lengths), B542 (the approximated shape said).
  { name: 'c39-money', file: 'tests/c39/money.mjs', sent: true, setWeek: false, sql: ['supabase/migrations/202_engagement_held_price.sql', 'supabase/202_engagement_held_price_test.sql'], runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', WALKER: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', WALKER: 'c01' } },
    { tag: 'c04-390', env: { SIZES: '390', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }, { tag: 'c04-1280', env: { SIZES: '1280', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }] },
  // Cycle 40, money: B551 (an engagement draft to an organisation starts from its terms), B552 (Edit opens a 60-day draft
  // on "In 60 days"), B554 (a bank payment saves the sector shown), B555 (Extend's email to the client, kept and said).
  { name: 'c40-money', file: 'tests/c40/money.mjs', sent: true, setWeek: false, runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', WALKER: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', WALKER: 'c01' } },
    { tag: 'c04-390', env: { SIZES: '390', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }, { tag: 'c04-1280', env: { SIZES: '1280', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }] },
  // Cycle 41, money: B571 with B540 (a package's own blocks win; Ulric books [60, 90]), B574 (the package's price wins
  // over an ongoing month's), B573 (Invoiced "As the agreement says"), B581 ("at times you agree"), B560 (an extra held
  // before signing is drafted at its own price).
  { name: 'c41-money', file: 'tests/c41/money.mjs', sent: true, setWeek: false, runs: [
    { tag: 'c01-1280', env: { SIZES: '1280', WALKER: 'c01' } }, { tag: 'c01-390', env: { SIZES: '390', WALKER: 'c01' } },
    { tag: 'c04-390', env: { SIZES: '390', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }, { tag: 'c04-1280', env: { SIZES: '1280', WALKER: 'c04', DEVICE_ZONE: 'America/Chicago', RUN: '2' } }] },
];

if (flag('list')) {
  for (const s of SUITES) console.log(`${s.name}  ${s.file}  ${(s.runs || [{ tag: 'all' }]).map((r) => r.tag).join(' | ')}${s.app === 'dev' ? '  (dev server)' : ''}${inSetWeek(s) ? '  (set week)' : ''}`);
  process.exit(0);
}

const BIN = process.env.POSTGREST_BIN || process.env.SCEN_POSTGREST_BIN;
if (!BIN || !existsSync(BIN)) { console.log('Give POSTGREST_BIN: the PostgREST binary (tests/scale/README.md).'); process.exit(2); }
const WORK = process.env.SUITES_DIR || join(process.env.TMPDIR || tmpdir(), 'clarity-suites');
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const LOGS = join(WORK, `logs-${stamp}`);
mkdirSync(LOGS, { recursive: true });

const only = opt('only') ? new Set(opt('only').split(',')) : null;
// --runs fu18-todos:390,coach-auth-breakit:offline..stale picks single runs.
const pickRuns = opt('runs') ? opt('runs').split(',').map((x) => x.split(':')) : null;
const chosen = SUITES.filter((s) => (!only || only.has(s.name)) && (!pickRuns || pickRuns.some(([n]) => n === s.name)));
if (!chosen.length) { console.log('No suite matches. --list names them.'); process.exit(2); }

const children = new Set();
const stopAll = () => { for (const c of children) { try { c.kill('SIGTERM'); } catch { /* gone */ } } };
process.on('SIGINT', () => { stopAll(); process.exit(130); });
process.on('exit', stopAll);
const run = (cmd, a, o = {}) => {
  const r = spawnSync(cmd, a, { stdio: ['ignore', 'pipe', 'pipe'], ...o });
  if (r.status !== 0) { stopAll(); throw new Error(`${cmd} ${a.join(' ')} stopped (${r.status}): ${String(r.stdout).slice(-600)} ${String(r.stderr).slice(-600)}`); }
  return r;
};

// 1. The snapshots: one base per set of migrations, one seeded per day, one more per suite that adds SQL of its own.
const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
const migDir = join(ROOT, 'supabase/migrations');
const migs = readdirSync(migDir).filter((f) => /^\d{3}_.*\.sql$/.test(f) && Number(f.slice(0, 3)) >= 24).sort();
const hashOf = (files) => { const h = createHash('sha1'); for (const f of files) h.update(f).update(readFileSync(join(ROOT, f))); return h.digest('hex').slice(0, 10); };
const migKey = hashOf(migs.map((f) => `supabase/migrations/${f}`));
const CLOCK_SHIFT = join(ROOT, 'tests/clock-shift.mjs');
// The env that moves a process's clock to the set week (worked out when it starts).
const clockEnv = (set) => (set ? { CLARITY_CLOCK_OFFSET_MS: String(offsetToSetWeek()) } : {});
const scaleRun = (set, a) => run('node', [...(set ? ['--import', CLOCK_SHIFT] : []), ...a], { ...scale, env: { ...process.env, ...clockEnv(set) } });
const seedFiles = readdirSync(join(ROOT, 'tests/scale/seed')).filter((f) => /\.(sql|mjs)$/.test(f)).sort().map((f) => `tests/scale/seed/${f}`);
const seedKey = hashOf(['tests/scale/seed.mjs', ...seedFiles]);
const scale = { cwd: join(ROOT, 'tests/scale') };
// The day a snapshot is made for: the set week's Wednesday, or the real day.
const dayFor = (set) => (set ? `set-${SET_DAY}-${SET_TIME.replace(':', '')}` : localDay);
console.log(`suites: migrations ${migs[0]} to ${migs[migs.length - 1]} (${migs.length}); work in ${WORK}`);
const madeSeeds = new Map();
function seededFor(set) {
  if (madeSeeds.has(set)) return madeSeeds.get(set);
  // The set week's base is made in the set week too, so nothing the migrations write is dated after its "now".
  const base = join(WORK, `base-${migKey}${set ? `-${dayFor(set)}` : ''}.tar`);
  const seeded = join(WORK, `seeded-${dayFor(set)}-${migKey}-${seedKey}.tar`);
  if (!existsSync(base)) { console.log(`  making the base (migrations)${set ? ' in the set week' : ''}…`); scaleRun(set, ['db.mjs', '--base', base]); }
  if (!existsSync(seeded)) {
    console.log(`  seeding parts 5 and 6${set ? ` as of ${SET_DAY} ${SET_TIME}` : ''}…`);
    const counts = join(ROOT, 'tests/scale/seed-counts.json');
    const keep = readFileSync(counts, 'utf8'); // seed.mjs rewrites it; the scale run's copy is put back
    try { scaleRun(set, ['seed.mjs', '--from', base, '--to', seeded, '--only', '5,6']); } finally { writeFileSync(counts, keep); }
  }
  madeSeeds.set(set, seeded);
  return seeded;
}
function snapshotFor(suite) {
  const set = inSetWeek(suite);
  const seeded = seededFor(set);
  if (!suite.sql?.length) return seeded;
  const snap = join(WORK, `suite-${suite.name}-${dayFor(set)}-${migKey}-${seedKey}-${hashOf(suite.sql)}.tar`);
  if (!existsSync(snap)) scaleRun(set, ['db.mjs', '--from', seeded, '--dump', snap, ...suite.sql.map((f) => join(ROOT, f))]);
  return snap;
}
for (const s of chosen) snapshotFor(s); // made before the app and the first run, as before

// 2. The app: one production build against the stand-in's address (reused with --keep-build), or Vite's dev server.
const dist = join(WORK, `dist-${API_PORT}`);
// VITE_TEST_HOOKS: the stand-in's builds keep their test hooks (Toast.jsx's toast event for toast-clear); no other build does.
const appEnv = () => { const e = { ...process.env, VITE_SUPABASE_URL: API, VITE_SUPABASE_ANON_KEY: ANON_KEY, VITE_TEST_HOOKS: '1' }; delete e.VERCEL_ENV; return e; };
if (chosen.some((s) => s.app !== 'dev') && (!flag('keep-build') || !existsSync(join(dist, 'index.html')))) {
  console.log('  building the app…');
  run('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], { cwd: ROOT, env: appEnv() });
}

function start(cmd, a, ready, o = {}, log = null) {
  return new Promise((ok, fail) => {
    const c = spawn(cmd, a, { stdio: ['ignore', 'pipe', 'pipe'], detached: true, ...o });
    children.add(c);
    c.on('exit', () => children.delete(c));
    let seen = '';
    const t = setTimeout(() => fail(new Error(`${cmd} ${a.join(' ')} didn't start`)), 120000);
    const read = (d) => { if (log) log.write(d); if (seen.length < 20000) seen += d; if (ready.test(seen)) { clearTimeout(t); ok(c); } };
    c.stdout.on('data', read); c.stderr.on('data', read);
    c.on('exit', (code) => { clearTimeout(t); if (!ready.test(seen)) fail(new Error(`${cmd} ${a.join(' ')} exited ${code}`)); });
  });
}
// Stops a process and everything it started (Vite's dev server, PostgREST under stack.mjs), and waits for it.
async function stop(c) {
  if (!c || c.exitCode !== null) return;
  const gone = new Promise((r) => c.once('exit', r));
  try { process.kill(-c.pid, 'SIGTERM'); } catch { try { c.kill('SIGTERM'); } catch { /* gone */ } }
  await Promise.race([gone, new Promise((r) => setTimeout(r, 8000))]);
  if (c.exitCode === null) { try { process.kill(-c.pid, 'SIGKILL'); } catch { /* gone */ } }
}

let app = null; let appKind = null;
async function appFor(kind) {
  if (appKind === kind && app) return;
  await stop(app); app = null;
  if (kind === 'dev') app = await start('npx', ['vite', '--port', String(APP_PORT), '--strictPort', '--host', '127.0.0.1'], /ready in|Local:/, { cwd: ROOT, env: appEnv() });
  else app = await start('node', [join(ROOT, 'tests/phase4/serve-build.mjs'), dist, String(APP_PORT)], /./, { cwd: ROOT });
  appKind = kind;
}

// What a suite says at its end ("12 passed, 0 failed", "ok"/"PASS" lines, "SESSION NOTICES …: 40 checks passed").
const scrub = (s) => String(s)
  .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>')
  .replace(/\b[A-Za-z0-9_-]{40,}\b/g, '<long>')
  .slice(0, 400);
function readOutcome(text, code, timedOut) {
  const counts = [...text.matchAll(/(\d+) (?:checks )?passed(?:, (\d+) failed)?/g)].pop();
  let passed = counts ? Number(counts[1]) : null;
  let failed = counts && counts[2] != null ? Number(counts[2]) : null;
  const failLines = text.split('\n').filter((l) => /^\s*(FAIL|NOT\b|FAILED:)/.test(l)).map(scrub);
  if (passed == null) passed = (text.match(/^\s*(ok|PASS)\b/gm) || []).length;
  if (failed == null) failed = failLines.length;
  const ok = !timedOut && code === 0 && failed === 0;
  return { ok, passed, failed, code, timedOut, failLines: failLines.slice(0, 30) };
}

// 3. Each run: a fresh stand-in, the suite, the stand-in stopped.
const results = [];
const ordered = [...chosen.filter((s) => s.app !== 'dev'), ...chosen.filter((s) => s.app === 'dev')];
for (const suite of ordered) {
  const runs = (suite.runs || [{ tag: 'all', env: {} }]).filter((r) => !pickRuns || pickRuns.some(([n, t]) => n === suite.name && (!t || t === r.tag)));
  for (const r of runs) {
    const label = `${suite.name}${r.tag === 'all' ? '' : ` [${r.tag}]`}`;
    const safe = `${suite.name}-${r.tag}`.replace(/[^\w.-]+/g, '_');
    const log = createWriteStream(join(LOGS, `${safe}.log`));
    const stackLog = createWriteStream(join(LOGS, `${safe}.stand-in.log`));
    const sentFile = join(WORK, `sent-${safe}.json`);
    writeFileSync(sentFile, '[]');
    const shots = join(WORK, `shots-${stamp}`, safe);
    mkdirSync(shots, { recursive: true });
    const t0 = Date.now();
    let outcome;
    let stack = null;
    try {
      await appFor(suite.app || 'build');
      // One offset for the stand-in and the suite, the same to the millisecond, so the database's now() and the suite's
      // Date never disagree (a suite comparing created_at with its own "since"); the run starts at the set moment.
      const clock = clockEnv(inSetWeek(suite));
      const stackEnv = { ...process.env, ...clock, POSTGREST_BIN: BIN, STANDIN_SENT: sentFile, STANDIN_SITE_URL: APP };
      stack = await start('node', ['stack.mjs', '--snapshot', snapshotFor(suite), '--port', String(API_PORT)], /stand-in API ready/, { cwd: join(ROOT, 'tests/scale'), env: stackEnv }, stackLog);
      const env = { ...process.env, ...r.env, ...clock, LOCAL_SUPABASE_URL: API, APP_URL: APP, SHOTS: shots, STANDIN_SENT: sentFile };
      delete env.HOSTED;
      const child = spawn('node', ['--import', './tests/scores/register.mjs', suite.file], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
      children.add(child);
      let text = '';
      const take = (d) => { log.write(d); if (text.length < 2_000_000) text += d; };
      child.stdout.on('data', take); child.stderr.on('data', take);
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } }, RUN_LIMIT_MS);
      const code = await new Promise((ok) => child.on('exit', (c) => ok(c)));
      clearTimeout(timer);
      children.delete(child);
      outcome = readOutcome(text, code, timedOut);
    } catch (e) {
      outcome = { ok: false, passed: 0, failed: 1, code: null, timedOut: false, failLines: [scrub(`the runner: ${e.message}`)] };
    } finally {
      await stop(stack);
      log.end(); stackLog.end();
    }
    const minutes = Math.round((Date.now() - t0) / 600) / 100;
    results.push({ suite: suite.name, run: r.tag, file: suite.file, setWeek: inSetWeek(suite), minutes, ...outcome, log: join(LOGS, `${safe}.log`), shots });
    console.log(`${outcome.ok ? 'PASS' : 'FAIL'}  ${label}: ${outcome.passed} passed, ${outcome.failed} failed${outcome.timedOut ? ' (stopped at 10 minutes)' : ''} (${minutes} min)`);
    for (const l of outcome.failLines.slice(0, 8)) console.log(`        ${l.trim()}`);
  }
}
await stop(app);
stopAll();

// 4. The summary.
const head = (() => { try { return spawnSync('git', ['log', '-1', '--format=%h %s'], { cwd: ROOT }).stdout.toString().trim().slice(0, 100); } catch { return ''; } })();
const total = { runs: results.length, clean: results.filter((x) => x.ok).length, passed: results.reduce((n, x) => n + x.passed, 0), failed: results.reduce((n, x) => n + x.failed, 0) };
const summary = { at: new Date().toISOString(), commit: head, api: API, app: APP, total, results };
const jsonFile = join(WORK, `summary-${stamp}.json`);
writeFileSync(jsonFile, JSON.stringify(summary, null, 2));
const md = [
  `# Browser suites, ${summary.at.slice(0, 16).replace('T', ' ')} UTC`,
  '',
  `Commit ${head}. Each run on a fresh local stand-in (${API}), the app on ${APP}.`,
  '',
  `${total.clean} of ${total.runs} runs clean; ${total.passed} checks passed, ${total.failed} failed.`,
  '',
  '| Suite | Run | Passed | Failed | Minutes | Result |',
  '|---|---|---|---|---|---|',
  ...results.map((x) => `| ${x.suite} | ${x.run} | ${x.passed} | ${x.failed} | ${x.minutes} | ${x.ok ? 'pass' : x.timedOut ? 'stopped at 10 minutes' : 'fail'} |`),
  '',
  ...results.filter((x) => !x.ok).flatMap((x) => [`## ${x.suite} [${x.run}]`, '', ...x.failLines.map((l) => `- ${l.trim().replace(/\|/g, '\\|')}`), '']),
].join('\n');
const mdFile = join(WORK, `summary-${stamp}.md`);
writeFileSync(mdFile, md);
console.log(`\n${total.clean} of ${total.runs} runs clean; ${total.passed} passed, ${total.failed} failed. Summary: ${mdFile}`);
process.exit(total.clean === total.runs ? 0 : 1);

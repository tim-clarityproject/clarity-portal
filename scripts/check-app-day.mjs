// The app's day guard (Tim, 8 Dec 2026, 13:30; NEXT.md). A day in The Clarity Portal runs from 04:00 to 03:59
// London time, worked out only by getAppDay and addAppDays in src/lib/time/appDay.js (and public.app_day in SQL,
// migration 137). This stops the build, and tests/performance/app-day-guard.test.mjs fails, on new raw "today" maths
// anywhere else:
//
//   JS (src/, api/, supabase/functions/): getLocalDateKey() or getLocalDateKey(new Date()) (the device's calendar
//   today), new Date().toISOString() cut to a date, todayIn() with no zone, and dayIn(zone, new Date() or now()).
//   SQL (migrations numbered after 137): current_date, now()::date and (now() at time zone …)::date.
//
// Each person's own zone (163; NEXT.md 9 Dec 10:33 and 10:40 item 2): a person's day is read on their own saved zone,
// so getAppDay or appDayHour handed London by name (APP_DAY_TIME_ZONE or 'Europe/London') fails in JS, and app_day()
// or app_day(now()) with no zone fails in SQL from 163 on (pass public.person_zone(<person>), or use my_app_day()).
//
// A place that means the calendar, not a person's day (an invoice's due date, a booking, a date picker's earliest
// day, a coach's own zone) stays, listed in ALLOWED with its reason and how many times it may appear. A new use in a
// listed file fails too, once its count is passed. docs/app-day-sites.md is the list of every site and what it does.
//
// Run: node scripts/check-app-day.mjs (the build runs it first).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const JS_PATTERNS = [
  { name: 'getLocalDateKey()', re: /getLocalDateKey\(\s*(?:new Date\(\s*\))?\s*\)/g },
  { name: 'new Date().toISOString() as a date', re: /new Date\(\s*\)\.toISOString\(\)\s*\.(?:slice|substring|substr|split)\(/g },
  { name: 'todayIn() with no zone', re: /\btodayIn\(\s*\)/g },
  { name: 'dayIn(zone, now)', re: /\bdayIn\([^()]*(?:\([^()]*\))?[^()]*,\s*(?:new Date\(\s*\)|now\(\s*\))\s*\)/g },
  { name: "the app's day handed London by name", re: /\blocalToday\(\s*(?:APP_DAY_TIME_ZONE|['"]Europe\/London['"])/g },
  { name: "the app's day handed London by name", re: /\b(?:getAppDay|appDayHour)\([^()]*(?:\([^()]*\))?[^()]*,\s*(?:APP_DAY_TIME_ZONE|['"]Europe\/London['"])\s*\)/g },
];
export const SQL_PATTERNS = [
  { name: 'current_date', re: /\bcurrent_date\b/gi },
  { name: 'now()::date', re: /now\(\)\s*::\s*date/gi },
  { name: '(now() at time zone …)::date', re: /\(\s*now\(\)\s+at\s+time\s+zone\s+[^)]*\)\s*::\s*date/gi },
];
// SQL from this migration on is checked (the older ones are history; 137 made the database's own today the app's day).
export const SQL_FROM = 138;
// From 163 on a person's day is read on their own zone: app_day with no zone is London's, so it fails.
export const SQL_ZONE_PATTERNS = [
  { name: 'app_day() with no zone', re: /\bapp_day\(\s*(?:now\(\s*\))?\s*\)/gi },
];
export const SQL_ZONE_FROM = 163;

const CAL = 'the calendar, not a person\'s day';
// file: { n: how many matches at most, why }
export const ALLOWED = {
  'src/lib/time/appDay.js': { n: 0, why: 'the helper itself' },
  'supabase/migrations/196_funded_workshop_day.sql': { n: 1, why: 'B473: quote_open is 065\'s word for word (a quote\'s valid-until day is the London day, as 065 has it); 196 only adds a funded workshop\'s day and place' },
  'supabase/migrations/182_org_invoices_six_years.sql': { n: 2, why: 'B337: the 6-year clean-up\'s day is a legal retention date on UK time, as 087\'s (the redefined _profile_purge keeps 087\'s own line), never a person\'s day' },
  'src/lib/dateFormatter.js': { n: 1, why: `formatSavedDate's default today: a timestamp label ("Today", "Yesterday") read on the device's calendar, as its callers (sessions, agreements, partners) pass` },
  'src/components/design/dates.js': { n: 1, why: 'todayKey() is todayIn() with no argument by name: the date pickers\' calendar today (their earliest day and the today ring)' },
  'src/components/search/ClientSearch.jsx': { n: 1, why: `${CAL}: the search's date range over things with real dates` },
  'src/health-check/HealthCheckPage.jsx': { n: 2, why: `${CAL}: a Health Check's "as of" date when it isn't finished yet` },
  'src/pages/guest/StraightHealthCheck.jsx': { n: 2, why: `${CAL}: the straight-in Health Check's "as of" date, as the outside page's (186)` },
  'src/lib/healthCheck/inside.js': { n: 7, why: `${CAL}: Health Check versions are named by the day they were made` },
  'src/lib/plans/toolEntries.js': { n: 1, why: `${CAL}: the date on a download's file name` },
  'src/lib/dataExport/collect.js': { n: 3, why: `${CAL}: Download my data's file and read-me dates` },
  'src/lib/coaching/agreementRules.js': { n: 8, why: `${CAL}: agreements and invoices, sent, signed and due dates` },
  'src/lib/oneClick/share.js': { n: 1, why: `${CAL}: a one-click link's dates` },
  'src/lib/coach/actions.js': { n: 1, why: `${CAL}: the coach's data request date (UTC, as the server's)` },
  'src/pages/account/Invoices.jsx': { n: 1, why: `${CAL}: invoices' due dates` },
  'src/pages/account/AccountCoaching.jsx': { n: 1, why: `${CAL}: coaching agreements and sessions` },
  'src/pages/account/Hours.jsx': { n: 1, why: `${CAL}: a block of hours` },
  'src/pages/coaching/Billing.jsx': { n: 1, why: `${CAL}: invoices' due dates` },
  'src/pages/coaching/Coaching.jsx': { n: 1, why: `${CAL}: coaching sessions and agreements` },
  'src/pages/coaching/SignAgreement.jsx': { n: 2, why: `${CAL}: an agreement's dates` },
  'src/pages/coaching/Welcome.jsx': { n: 1, why: `${CAL}: an agreement's first days` },
  'src/pages/oneClick/OneClickPage.jsx': { n: 2, why: `${CAL}: a one-click link's sessions and year` },
  'src/pages/performance/PlanVersion.jsx': { n: 1, why: `${CAL}: "Reviewed …" label from a timestamp` },
  'src/pages/performance/planDates.js': { n: 1, why: `${CAL}: a plan's saved-at label from a timestamp` },
  'src/pages/PlanMyDayStep1.jsx': { n: 1, why: 'the older Daily plan page (redirected unless a saved one is opened): its draft name only' },
  'src/pages/prepareConversation/PrepareConversationTool.jsx': { n: 1, why: `${CAL}: the conversation's date picker` },
  'src/pages/guest/GuestLink.jsx': { n: 1, why: `${CAL}: a guest's conversation date words` },
  'src/pages/afterAction/AfterActionTool.jsx': { n: 1, why: `${CAL}: the event's date picker` },
  'src/pages/afterAction/AfterActionReview.jsx': { n: 2, why: `${CAL}: the event's date picker and its date` },
  // The coach portal reads days on the coach's own saved zone (time-zones.md rule 12; todayIn() with no zone is the
  // shown zone there): sessions, bookings, the Network's keep-in-touch dates, agreements and guest links.
  'src/lib/coach/earlyScreen.js': { n: 2, why: `${CAL}: the coach's first screen, on the coach's own zone` },
  'src/lib/coach/networkData.js': { n: 7, why: `${CAL}: the Network's keep-in-touch dates, on the coach's own zone` },
  'src/lib/coach/screenPlan.js': { n: 1, why: `${CAL}: the coach's calendar screen, on the coach's own zone` },
  'src/lib/coach/store.js': { n: 1, why: `${CAL}: the coach's own records, on the coach's own zone` },
  'src/pages/coach/agreements/Preview.jsx': { n: 1, why: `${CAL}: an agreement's preview dates` },
  'src/pages/coach/useGuestLinks.jsx': { n: 1, why: `${CAL}: a guest link's end date` },
  'src/lib/feedback/model.js': { n: 1, why: `${CAL}: a planned conversation's date words` },
  'src/pages/ToughConversationSummary.jsx': { n: 1, why: `${CAL}: a planned conversation's date words` },
  'src/pages/account/Plan.jsx': { n: 1, why: `${CAL}: a paid plan's renewal and refund days` },
  'src/pages/coach/TimePicker.jsx': { n: 2, why: `${CAL}: the booking time picker's month and today` },
  'api/_routes/billing-nightly.js': { n: 2, why: `${CAL}: invoices' due days and reminders` },
  'api/_routes/agreement-settle.js': { n: 1, why: `${CAL}: an invoice's issue date` },
  'api/_routes/coach-agreements.js': { n: 2, why: `${CAL}: an agreement's dates, and the 3 and 7 days of its sign reminders on the coach's own calendar (B302, as billing-nightly counts them)` },
  'api/_routes/coach-billing.js': { n: 3, why: `${CAL}: invoices' and arrivals' dates` },
};

const SKIP_DIRS = new Set(['node_modules', 'dist', '.git']);
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(m?js|jsx|ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

// Comments are left out (a comment may name what it must never do).
function code(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
}
function sqlCode(text) {
  return text.replace(/--[^\n]*/g, '');
}

/** Every raw "today" in the repository: [{ file, line, pattern }]. */
export function findSites(root = ROOT) {
  const found = [];
  const files = ['src', 'api', 'supabase/functions'].flatMap((d) => walk(path.join(root, d)));
  for (const f of files) {
    const rel = path.relative(root, f).split(path.sep).join('/');
    const text = code(fs.readFileSync(f, 'utf8'));
    for (const { name, re } of JS_PATTERNS) {
      for (const m of text.matchAll(re)) found.push({ file: rel, line: text.slice(0, m.index).split('\n').length, pattern: name });
    }
  }
  const migDir = path.join(root, 'supabase/migrations');
  for (const name of fs.existsSync(migDir) ? fs.readdirSync(migDir) : []) {
    const n = Number((name.match(/^(\d+)_/) || [])[1]);
    if (!Number.isFinite(n) || n < SQL_FROM || !name.endsWith('.sql')) continue;
    const text = sqlCode(fs.readFileSync(path.join(migDir, name), 'utf8'));
    for (const { name: pname, re } of [...SQL_PATTERNS, ...(n >= SQL_ZONE_FROM ? SQL_ZONE_PATTERNS : [])]) {
      for (const m of text.matchAll(re)) found.push({ file: `supabase/migrations/${name}`, line: text.slice(0, m.index).split('\n').length, pattern: pname });
    }
  }
  return found;
}

/** The sites the allow list doesn't cover: each file over its count, with its matches. */
export function appDayProblems(root = ROOT, allowed = ALLOWED) {
  const byFile = new Map();
  for (const s of findSites(root)) byFile.set(s.file, [...(byFile.get(s.file) || []), s]);
  const problems = [];
  for (const [file, sites] of byFile) {
    const n = allowed[file]?.n ?? 0;
    if (sites.length > n) problems.push({ file, allowed: n, found: sites.length, sites });
  }
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const problems = appDayProblems();
  if (problems.length) {
    console.error('check-app-day: raw "today" maths outside src/lib/time/appDay.js (use getAppDay or addAppDays, or list the place in ALLOWED with its reason):');
    for (const p of problems) {
      console.error(`  ${p.file}: ${p.found} found, ${p.allowed} allowed`);
      for (const s of p.sites) console.error(`    line ${s.line}: ${s.pattern}`);
    }
    process.exit(1);
  }
  console.log('check-app-day: every "today" goes through the app\'s day or is listed with its reason');
}

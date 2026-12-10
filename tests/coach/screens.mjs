// The coach portal's screens, each opened by name, and one walk over them:
// as the owner and as an associate (and, for the client's own Coaching
// page, as the test client), at 1440, 768 and 400, dark and light. Used by
// the screenshots (shots.mjs) and by the UI tester (ui.mjs).
//
// Run 1's screens (SCREENS, the group "run1"): the owner's walk has 049's
// tables answered by the stand-in (so "Maya's client" rows show); the
// associate's keeps everything on the device.
//
// Run 2's screens (the coaching day; the groups after it): each group pins
// the page's clock to a day at or before the real one (never ahead: sign-in
// rule 46), counts the seed's days from that day, and keeps everything on
// the device for both roles: the stand-in tells the page 049 and 050 aren't
// there, stops any write and lists it, and the walk reports any it finds.
// What a client shares, the access codes' table and every /api/ call are
// answered by stand-ins. The client's page is opened as the test client
// with every function it calls stood in (client.mjs).
import { chromium } from 'playwright';
import { accountId, APP, clearDevice, coachContext, frameMenu, ME, openSearch, OTHER, seedDevice, seedNetworkDevice, settle, SIZES, standIn } from './shared.mjs';
import { ADMIN_ROWS, CAL, CRM, DAY, ID, manyLeads, manyNetwork, networkDeviceSeed, networkSeed, PRESSURE, seedClock, seedRows, seedWithCal, seedWithCrm, seedWithDay, SES, SHARED } from './seed.mjs';
import { bookStore, guestStandIn } from './book-standin.mjs';
import { clearCoaching, clientContext, clientStandIn, fromCoach } from './client.mjs';
import { chooseZone } from './cal-rules.mjs';
import { addDays, instantAt } from '../../src/lib/time/index.js';
import { BOARDS_ON, INBOUND_EMAIL_ON } from '../../src/lib/coach/navigation.js';

/**
 * Marks three calls on the device as a round of the sync marks one moved in Google Calendar (Sam's, with its session; Ruth's
 * Discovery call; Priya's), the way another tab's change arrives. Resolves Sam's session id.
 */
const movedInGoogle = async (page) => {
  const session = await page.evaluate((ids) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('clarity-coach-local:'));
    const s = JSON.parse(localStorage.getItem(key));
    for (const id of ids) if (s.rows.coach_cal_items?.[id]) s.rows.coach_cal_items[id] = { ...s.rows.coach_cal_items[id], moved_in_google_at: new Date().toISOString() };
    const next = JSON.stringify(s);
    localStorage.setItem(key, next);
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: next }));
    return s.rows.coach_cal_items?.[ids[0]]?.session_id || null;
  }, [CAL.samTue, CAL.ruth, CAL.priyaTue]);
  await settle(page, 600);
  return session;
};

/**
 * Run 8, item 2: the Google stand-in switched on with Family's School play and Personal's Physio "in Google" on the
 * Wednesday, and Family switched on in Settings, My calendars, so its busy time is read. Ends on Settings, My calendars.
 */
const withBusyCalendars = async (page) => {
  if (!page.url().includes('/coach/settings/calendars')) { await page.goto(`${APP}/coach/settings/calendars`); await page.waitForSelector('.cc-app', { timeout: 20000 }); await settle(page, 900); }
  const standin = page.getByRole('switch', { name: 'Use a stand-in Google Calendar' });
  if ((await standin.getAttribute('aria-checked')) !== 'true') { await standin.click(); await settle(page, 900); }
  await page.evaluate(() => {
    const g = window.__clarityCalSync.google();
    const fam = 'family.standin@group.calendar.example';
    // Added once: only Family's own busy reads count (B415, cycle 34: since cycle 6 the UK coach's holiday calendar is on
    // from the start and is read for busy first, which had kept these two events from ever being added).
    if (!g.asked().some((a) => a.what === 'busy' && a.calendarId === fam)) {
      g.inGoogle.addTo(fam, { summary: 'School play', start: { dateTime: '2026-11-18T10:30:00Z' }, end: { dateTime: '2026-11-18T11:30:00Z' } });
      g.inGoogle.addTo('personal.standin@group.calendar.example', { summary: 'Physio', start: { dateTime: '2026-11-18T14:00:00Z' }, end: { dateTime: '2026-11-18T15:00:00Z' } });
    }
  });
  await page.evaluate(() => window.__clarityCalSync.round()); await settle(page, 1200);
  const family = page.getByRole('group', { name: 'From Google Calendar' }).getByRole('switch', { name: 'Family' });
  if ((await family.getAttribute('aria-checked')) !== 'true') { await family.click(); await settle(page, 800); }
  // Two rounds: the first reads the list and the switch; the second settles anything still in flight.
  await page.evaluate(() => window.__clarityCalSync.round()); await settle(page, 1500);
  await page.evaluate(() => window.__clarityCalSync.round()); await settle(page, 1200);
};

/** Two rounds on the page being shown, so it shows what "Google" holds now. */
const busyRoundsHere = async (page) => {
  for (let i = 0; i < 2; i += 1) { await page.evaluate(() => window.__clarityCalSync.round()); await settle(page, 1200); }
};

/** Keep in touch (run 8's 3) switched on in Automations, once; it then adds its catch-up to-dos while the page is open. */
const keepInTouchOn = async (page) => {
  if (!page.url().includes('/coach/leads/automations')) { await page.goto(`${APP}/coach/leads/automations`); await page.waitForSelector('.cc-app', { timeout: 20000 }); await settle(page, 900); }
  const sw = page.getByRole('switch', { name: /^On: When someone is due a catch-up/ });
  if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click();
  await settle(page, 3500);
};
const click = (name, role = 'button') => async (page) => { await page.getByRole(role, { name, exact: true }).first().click(); await settle(page, 500); };
export const SCREENS = [
  ['today', '/coach'],
  ['today-note', '/coach', async (page) => { await page.locator('.cc-main .cc-inline-link').first().click(); await settle(page, 600); }],
  // Polish 1's frame menu (CLAUDE.md, Polish 1 "Frame and menu"): in view on a laptop, behind the header's crosshair on a phone.
  ['menu', '/coach', async (page) => { await frameMenu(page); await settle(page, 600); }],
  ['search', '/coach', async (page) => { await openSearch(page); await settle(page, 400); }],
  ['search-typed', '/coach', async (page) => { await openSearch(page); await page.keyboard.type('sam'); await settle(page, 400); }],
  // On a phone Search and Notifications are the menu's top row (menu.phoneTop; coach-portal.md rule 3's note), B415 (cycle 34).
  ['bell', '/coach', async (page, size) => { if (size === 400) await frameMenu(page); await page.getByRole('button', { name: /^Notifications/ }).last().click(); await settle(page, 600); }],
  ['clients', '/coach/clients', null, { expects: ['tabs'] }],
  ['clients-board', '/coach/clients', async (page, size) => { if (size === 400) { await click('View')(page); await page.getByRole('menuitemcheckbox', { name: 'Board' }).click(); } else await page.getByRole('button', { name: 'Board', exact: true }).click(); await settle(page, 600); }],
  ['clients-table', '/coach/clients', async (page, size) => { if (size < 1100) return 'skip'; await page.getByRole('button', { name: 'Table', exact: true }).click(); await settle(page, 600); return null; }],
  ['clients-table-menu', '/coach/clients', async (page, size) => { if (size < 1100) return 'skip'; await page.getByRole('button', { name: 'Table', exact: true }).click(); await settle(page, 400); await page.getByRole('button', { name: 'Sector', exact: true }).click(); await settle(page, 500); return null; }],
  ['clients-filter', '/coach/clients', click('Filter')],
  ['clients-picked', '/coach/clients', async (page, size) => { if (size === 400) return 'skip'; await page.getByRole('button', { name: 'List', exact: true }).click(); await settle(page, 400); await page.getByRole('checkbox', { name: 'Select Sam Okafor' }).click({ force: true }); await page.getByRole('checkbox', { name: 'Select Leo Grant' }).click({ force: true }); await settle(page, 400); return null; }],
  // Stage C walk (27 Nov): the list's add is the card head's square, named by what it adds ("Add a client").
  ['clients-add', '/coach/clients', click('Add a client')],
  ['clients-team', '/coach/clients', async (page) => { await click('Add a team from a spreadsheet')(page); await page.locator('#cc-team-paste').fill('Name,Email,Role\nDana Whitfield,dana@example.invalid,Chief of staff\nSam Again,sam@example.invalid,\nGrace Liu,grace.liu@example.invalid,Partner\nGrace Twice,grace.liu@example.invalid,'); await settle(page, 400); }],
  ['clients-export', '/coach/clients', async (page, size) => { if (size === 400) return 'skip'; await click('Export')(page); return null; }],
  ['clients-groups', '/coach/clients?tab=groups', null, { expects: ['tabs'] }],
  ['clients-workshops', '/coach/clients?tab=workshops', null, { expects: ['tabs'] }],
  ['clients-past', '/coach/clients/past'],
  ['client-sam', `/coach/clients/${ID.sam}`],
  ['client-sam-open', `/coach/clients/${ID.sam}`, async (page) => { for (const f of ['Private notes', 'Engagement', 'About Sam', 'Details', 'More']) { await page.locator('.cc-fold-btn').filter({ hasText: new RegExp(`^${f}$`) }).first().click(); await settle(page, 150); } }], // the folds, never the phone's bottom bar's More (follow-up 17; B415)
  ['client-sam-search', `/coach/clients/${ID.sam}`, async (page) => { await page.locator('.cc-hist input').fill('session'); await settle(page, 500); }],
  ['client-leo', `/coach/clients/${ID.leo}`],
  ['client-marcus', `/coach/clients/${ID.marcus}`],
  ['client-priya', `/coach/clients/${ID.priya}`],
  ['client-jordan', `/coach/clients/${ID.jordan}`],
  ['group', `/coach/groups/${ID.group}`],
  ['workshop-next', `/coach/workshops/${ID.wsNext}`],
  ['workshop-past', `/coach/workshops/${ID.wsPast}`],
  ['organisation', `/coach/organisations/${ID.kestrel}`, null, 'owner'],
  ['settings', '/coach/settings'],
  ...['you', 'away', 'notifications', 'booking', 'hours', 'zones', 'calendars', 'tags', 'appearance'].map((s) => [`settings-${s}`, `/coach/settings/${s}`]),
  ...['email', 'layouts', 'coaches', 'log'].map((s) => [`settings-${s}`, `/coach/settings/${s}`, null, 'owner']),
  ['settings-edit', '/coach/settings/you', async (page) => { await page.getByRole('button', { name: 'Edit Name clients see' }).click(); await settle(page, 300); }],
  ['coming', '/coach/library'],
];

// ---------------------------------------------------------------- run 2: the coaching day
export const TUE = new Date(2026, 10, 17, 9, 0);
/** The same Tuesday at 12:22, 8 minutes before Sam's call: the next-call bar is showing. */
export const BAR_AT = new Date(2026, 10, 17, 12, 22);
export const EVE = new Date(2026, 10, 17, 18, 45);
export const FRI = new Date(2026, 10, 13, 13, 30);

const press = async (page, name) => { await page.getByRole('button', { name, exact: true }).first().click(); await settle(page, 450); };
// Polish 1 (Stage A, coach Today): the offer for now is the opening's main button, or a quiet link beside it when a
// session leads; an offer row (.ds-offer-take) where a page still has one.
// B415 (cycle 34): "Plan my day again" (B154) and Tools (NEXT.md 9 Dec 17:55) share the offer link's class, so they are
// never taken for the offer itself.
const take = async (page) => {
  for (const sel of ['.ds-offer-take', '.cc-today-offerlink:not(.cc-today-replan):not(.cc-tools-link)', '.ds-open-act .ds-btn--primary']) {
    const el = page.locator(sel).first();
    if (await el.count()) { await el.click(); break; }
  }
  await settle(page, 500);
};
const openFold = async (page, name) => { const b = page.locator('.cc-fold-btn', { hasText: name }).first(); if ((await b.getAttribute('aria-expanded')) !== 'true') { await b.click(); await settle(page, 300); } };
// Polish 1 (Stage B, Tim's walk item 26): Working hours, open times and the rest sit behind "Calendar settings" under the calendar
// (Add to calendar and My calendars too: B415, cycle 34).
const calSettings = async (page) => { const b = page.locator('.cc-cal-settings-link[aria-expanded="false"]'); if (await b.count()) { await b.first().scrollIntoViewIfNeeded(); await b.first().click(); await settle(page, 300); } };
const pick = async (page, label, option) => {
  const scope = page;
  const box = scope.getByRole('combobox', { name: new RegExp(`^${label}`) }).first();
  // Follow-up 16: a time zone is chosen from the one search box (ZoneSearch): typed, then its first matching place.
  if (await box.evaluate((e) => e.tagName === 'INPUT')) {
    await box.click(); await box.fill(option);
    await page.locator('[role=listbox]:visible [role=option]').filter({ hasText: new RegExp(`^${option}`) }).first().click(); await settle(page, 400);
    return;
  }
  await box.click(); await settle(page, 300);
  await page.getByRole('option', { name: option, exact: true }).click(); await settle(page, 400);
};
const next = async (page, times = 1) => { for (let i = 0; i < times; i += 1) await press(page, 'Next'); };
/** Next until the weekly review shows the step with this title (at most six presses). */
const reviewTo = async (page, title) => {
  const there = () => page.locator('.ds-dialog').getByText(title, { exact: true }).count();
  for (let i = 0; i < 6 && !(await there()); i += 1) await next(page);
};
const openOver = async (page) => { await page.locator('.cc-today-over .cc-inline-link').click(); await settle(page, 500); };
/** The Weekly review, from Friday's offer: the week's energy is rated first when it hasn't been. */
const openReview = async (page) => {
  await take(page);
  if (await page.locator('[role=dialog]').filter({ hasText: 'How was your energy this week?' }).count() && !(await page.locator('[role=dialog]').filter({ hasText: 'How was your energy this week?' }).locator('[role=progressbar][aria-valuenow="8"]').count())) {
    await page.getByRole('radio', { name: 'Good', exact: true }).click(); await settle(page, 1000);
    await take(page);
  }
};
const chooseBoard = async (page, size) => {
  if (size === 400) { await press(page, 'View'); await page.getByRole('menuitemcheckbox', { name: 'Board' }).click(); } else await page.getByRole('button', { name: 'Board', exact: true }).click();
  await settle(page, 600);
};
/** Chooses two to-dos: the round tick on a laptop and a tablet, press and hold then a tap on a phone. */
const chooseTwo = async (page, size) => {
  const rows = page.locator('.cc-todo-row');
  if (size === 400) {
    await rows.nth(1).dispatchEvent('pointerdown', { bubbles: true, pointerType: 'touch' });
    await settle(page, 650);
    await rows.nth(1).dispatchEvent('pointerup', { bubbles: true, pointerType: 'touch' });
    await settle(page, 200);
    await rows.nth(2).locator('.cc-todo-open').click();
  } else {
    // B415 (cycle 34): follow-up 18 leads each row with its tick box (Todoist), so on a laptop several are chosen as in
    // Todoist and Finder, with Shift held on each row (todoParts.jsx: Cmd, Ctrl or Shift and a press).
    await rows.nth(1).locator('.cc-todo-open').click({ modifiers: ['Shift'] });
    await rows.nth(2).locator('.cc-todo-open').click({ modifiers: ['Shift'] });
  }
  await settle(page, 400);
};
// Polish 1 "Adding" and the Stage C walk (27 Nov): the card head's square, named "Add a to-do", opens Quick add.
const openAdd = async (page) => { await page.getByRole('button', { name: 'Add a to-do', exact: true }).first().click(); await settle(page, 600); };
const QUICK_WORDS = 'Call Dana about the review tomorrow 10:00 30m #Kestrel renewal @Phone !';
const emails = (page) => page.locator('section, .cc-part').filter({ has: page.getByRole('heading', { name: 'Emails' }) }).last();

/** The workshop to come has both reminders on; the past one's day-before reminder went, and its follow-up hasn't. */
const workshopSeed = (rows) => {
  const sentAt = new Date(TUE); sentAt.setDate(sentAt.getDate() - 17); sentAt.setHours(7, 0, 4, 0);
  return {
    ...rows,
    workshops: rows.workshops.map((w) => (w.id === ID.wsNext ? { ...w, remind_hour_before: true } : w)),
    workshop_sends: [{ id: '00000000-0000-4000-8000-00000000a001', workshop_id: ID.wsPast, kind: 'day_before', sent_at: sentAt.toISOString(), people: 22, sent_by: null }],
  };
};

/** B415 (cycle 34): a payment settled in each month from June to November 2026, as Stripe records them, and the bank balance, for Finances. */
const finSeed = (rows) => {
  const pay = (n, month, minor) => ({
    id: `00000000-0000-4000-8000-0000000fa${String(n).padStart(3, '0')}`, coach_id: ME,
    invoice_id: null, profile_id: ID.sam, organisation_id: null, amount_minor: minor, currency: 'GBP', fee_minor: 0,
    paid_at: `2026-${month}-12T10:00:00Z`, method: 'card', added_by_coach: true, payer_name: 'Sam Okafor', what_for: 'Coaching',
  });
  // The bank balance, checked the day before, so the cash flow has its forecast (and its 3, 6 or 12 months).
  const settings = { id: '00000000-0000-4000-8000-0000000fa100', coach_id: ME, year_start_month: 5, tax_share_percent: 25, cash_months: 6, bank_balance_minor: 1250000, bank_checked_at: '2026-11-16T09:00:00Z' };
  return { ...rows, finance_settings: [settings], payments: [pay(1, '06', 150000), pay(2, '07', 180000), pay(3, '08', 120000), pay(4, '09', 210000), pay(5, '10', 165000), pay(6, '11', 90000)] };
};
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Tue 27 Oct 2026: US clocks go back that Sunday, 1 Nov (the UK's went back the Sunday before). */
export const CLOCK_WEEK = new Date(2026, 9, 27, 9, 0);
/** The calendar seed with Jordan's Tuesday call (09:45 Chicago time) the week after too, across the US clock change. */
const clockSeed = (rows) => {
  const jordan = rows.coach_cal_items.find((i) => i.id === CAL.jordanTue);
  const next = addDays(dayKey(CLOCK_WEEK), 7);
  const after = { ...jordan, id: '00000000-0000-4000-8000-00000000c001', session_id: null, google_event_id: null, starts_at: instantAt(next, '09:45', 'America/Chicago').toISOString(), ends_at: instantAt(next, '10:45', 'America/Chicago').toISOString() };
  return { ...rows, coach_cal_items: [...rows.coach_cal_items, after] };
};

/**
 * Run 2's screens, in groups. A group: `at` (the pinned clock), `seed`
 * (options for seedWithDay, or a function that changes its rows), `shares`
 * ('sessions' answers what a client shares as sessions.mjs does), `init`
 * (runs in the page before anything loads), `roles`, and its screens.
 * A screen: [name, path, what to do first, options]. Options: `roles`,
 * `expects` (the design rules that must be found on it, by name: see
 * rules.mjs), `full` (a full-page picture), `viewport`, `sizes`.
 */
// ---------------------------------------------------------------- run 4: Leads (the owner's alone)
/** Leads shown as a list or a table: the gliding switch on a laptop and a tablet, the View menu on a phone. */
const leadsAs = async (page, size, layout) => {
  if (size === 400) { await press(page, 'View'); await page.getByRole('menuitemcheckbox', { name: layout }).click(); } else await page.getByRole('button', { name: layout, exact: true }).click();
  await settle(page, 600);
};
const LEADS_SHEET = 'Name,Email,Company,Deal size,Lead source\nDana Whitfield,dana@example.invalid,Kestrel Group,"£12,000",Referral\nAmy Cole,amy.cole@example.invalid,Northfield Logistics,,\nElena Ruiz,,,,\nGrace Liu,grace.liu@example.invalid,Quillmark,4.5k,Discovery call\nGrace Again,grace.liu@example.invalid,,,\n,nobody@example.invalid,,,';
/** Opens More on a client's page, then Suggest a question (run 7). */
async function suggestPanel(page) {
  // The fold remembers it was open on the screen before.
  // The fold's More, never the phone's bottom bar's (follow-up 17: Today, Calendar, Clients, To-dos, More under 600px).
  const more = page.locator('.cc-fold-btn').filter({ hasText: /^More$/ });
  if ((await more.getAttribute('aria-expanded')) !== 'true') { await more.click(); await settle(page, 300); }
  await page.getByRole('button', { name: 'Suggest a question', exact: true }).click();
  await settle(page, 700);
}

const LEAD_SCREENS = [
  ['leads-board', '/coach/leads', null, { full: true, expects: ['lead-board', 'lead-waiting'] }],
  ['leads-list', '/coach/leads', (page, size) => leadsAs(page, size, 'List'), { full: true, expects: ['lead-waiting'] }],
  ['leads-table', '/coach/leads', async (page, size) => { if (size < 1100) return 'skip'; await leadsAs(page, size, 'Table'); return null; }],
  ['leads-table-stage', '/coach/leads', async (page, size) => { if (size < 1100) return 'skip'; await leadsAs(page, size, 'Table'); await page.getByRole('button', { name: 'Stage, Proposal sent. Edit' }).first().click(); await settle(page, 500); return null; }],
  ['leads-table-column', '/coach/leads', async (page, size) => { if (size < 1100) return 'skip'; await leadsAs(page, size, 'Table'); await page.getByRole('button', { name: 'Stage', exact: true }).click(); await settle(page, 500); return null; }],
  ['leads-table-typing', '/coach/leads', async (page, size) => { if (size < 1100) return 'skip'; await leadsAs(page, size, 'Table'); await page.getByRole('button', { name: 'Next step, Follow up on the proposal. Edit' }).click(); await settle(page, 400); return null; }],
  ['leads-row-menu', '/coach/leads', async (page, size) => { await leadsAs(page, size, 'List'); await page.getByRole('button', { name: 'More for Amy Cole' }).click({ force: true }); await settle(page, 500); }],
  ['leads-picked', '/coach/leads', async (page, size) => { if (size === 400) return 'skip'; await leadsAs(page, size, 'List'); await page.getByRole('checkbox', { name: 'Select Chris Doyle' }).click({ force: true }); await page.getByRole('checkbox', { name: 'Select Christopher Doyle' }).click({ force: true }); await settle(page, 400); return null; }],
  ['leads-add', '/coach/leads', async (page) => { await page.getByRole('button', { name: 'Add a lead' }).first().click(); await settle(page, 600); }], // Stage C's square add opens Quick add, not a panel
  ['leads-filter', '/coach/leads', click('Filter'), { expects: ['panel'] }],
  ['leads-stages', '/coach/leads', click('Edit stages'), { expects: ['panel'] }],
  ['leads-stages-remove', '/coach/leads', async (page) => { await click('Edit stages')(page); await page.getByRole('button', { name: 'Remove Proposal sent' }).click(); await settle(page, 400); }, { expects: ['panel'] }],
  ['leads-import', '/coach/leads', async (page) => { await click('Import from a spreadsheet')(page); await page.locator('#cc-lead-paste').fill(LEADS_SHEET); await settle(page, 500); }, { expects: ['panel'] }],
  ['leads-export', '/coach/leads', click('Export'), { expects: ['panel'] }],
  ['leads-merge', '/coach/leads', click('Review'), { expects: ['panel'] }],
  ['leads-search', '/coach/leads', async (page) => { await openSearch(page); await page.keyboard.type('lead'); await settle(page, 400); }],
  ['leads-cold', '/coach/leads/cold'],
  ['lead-amy', `/coach/leads/${CRM.amy}`, null, { full: true, expects: ['lead-page'] }],
  ['lead-ruth', `/coach/leads/${CAL.leadRuth}`, null, { full: true }],
  ['lead-email', `/coach/leads/${CAL.leadRuth}`, async (page) => { await page.getByRole('button', { name: /Ruth replied/ }).click(); await settle(page, 600); }, { expects: ['panel'] }],
  ['lead-call', `/coach/leads/${CAL.leadRuth}`, click('Log a call'), { expects: ['panel'] }],
  ['lead-note', `/coach/leads/${CRM.amy}`, click('Add note'), { expects: ['panel'] }],
  ['lead-where', `/coach/leads/${CRM.amy}`, async (page) => { await page.getByRole('button', { name: 'Edit where Amy is' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
  // B415 (cycle 34): a lead's values are edited in place (cycle 7, h3: NEXT.md 8 Dec 12:40 and 12:45, B108, B109), so
  // there is no Edit details panel: the screen is one value open; Mark as cold and Mark as won are in its More menu
  // (one action shape with More).
  ['lead-edit', `/coach/leads/${CRM.amy}`, async (page) => { await page.getByRole('button', { name: /^Role, .+\. Edit$/ }).first().click(); await settle(page, 400); }],
  ['lead-mark-cold', `/coach/leads/${CRM.amy}`, async (page) => { await press(page, 'More for Amy Cole'); await page.locator('.cc-pop-item', { hasText: 'Mark as cold' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
  ['lead-tom', `/coach/leads/${CRM.tom}`, null, { full: true }],
  ['lead-won', `/coach/leads/${CRM.leoWon}`],
  // The UI tester's: Mark as won pressed on Amy (on the device only): the page turns won, and says so with Undo.
  ['lead-marked-won', `/coach/leads/${CRM.amy}`, async (page) => { await press(page, 'More for Amy Cole'); await page.locator('.cc-pop-item', { hasText: 'Mark as won' }).click(); await settle(page, 900); }, { expects: ['toast-undo'] }],
  ['lead-is-cold', `/coach/leads/${CRM.coldLead}`],
  ['lead-carried', `/coach/clients/${ID.leo}`, async (page) => { await page.locator('.cc-hist input').fill('lead history'); await settle(page, 500); }],
];
// Run 4, step 3 (the owner's): Automations, Boards, emails logged, past clients' check-ins and the account map.
const boardAs = async (page, size, layout) => {
  if (size === 400) { await click('View')(page); await page.getByRole('menuitemcheckbox', { name: layout }).click(); } else await page.getByRole('button', { name: layout, exact: true }).click();
  await settle(page, 600);
};
// Boards is switched off until after go-live (walk of Stage C, item 1): its screens are left out until BOARDS_ON.
const boardsShown = ([name, route]) => BOARDS_ON || !(String(route).startsWith('/coach/boards') || /^boards?-/.test(name));
const CRM_SCREENS = [
  ['automations', '/coach/leads/automations', null, { full: true, expects: ['automations'] }],
  // The card head's square is named by what it adds (Stage C walk, 27 Nov).
  ['automations-add', '/coach/leads/automations', click('Add an automation'), { expects: ['panel'] }],
  ['automations-edit', '/coach/leads/automations', async (page) => { await page.getByRole('button', { name: /^Edit: When a lead moves to Proposal sent/ }).click(); await settle(page, 600); }, { expects: ['panel'] }],
  ['automations-stage', '/coach/leads/automations', async (page) => { await click('Add an automation')(page); await pick(page, 'Then', 'Move the lead to a stage'); await settle(page, 300); }, { expects: ['panel'] }],
  ['boards', '/coach/boards', null, { expects: ['boards'] }],
  ['boards-new', '/coach/boards', async (page) => { await click('New board')(page); await page.getByRole('button', { name: 'Speaking', exact: true }).last().click(); await settle(page, 300); }, { expects: ['panel'] }],
  ['boards-menu', '/coach/boards', async (page) => { await frameMenu(page); await settle(page, 600); }],
  ['board', `/coach/boards/${CRM.speaking}`, null, { full: true, expects: ['board'] }],
  ['board-list', `/coach/boards/${CRM.speaking}`, (page, size) => boardAs(page, size, 'List'), { full: true }],
  ['board-table', `/coach/boards/${CRM.speaking}`, async (page, size) => { if (size < 1100) return 'skip'; await boardAs(page, size, 'Table'); return null; }],
  ['board-table-stage', `/coach/boards/${CRM.speaking}`, async (page, size) => { if (size < 1100) return 'skip'; await boardAs(page, size, 'Table'); await page.getByRole('button', { name: 'Stage, Pitched. Edit' }).first().click(); await settle(page, 500); return null; }],
  ['board-table-typing', `/coach/boards/${CRM.speaking}`, async (page, size) => { if (size < 1100) return 'skip'; await boardAs(page, size, 'Table'); await page.getByRole('button', { name: 'Fee, £4,500. Edit' }).click(); await settle(page, 400); return null; }],
  ['board-card', `/coach/boards/${CRM.speaking}`, async (page, size) => { await boardAs(page, size, 'Board'); await page.getByRole('button', { name: /CIPD Festival of Work/ }).first().click(); await settle(page, 600); }, { expects: ['panel'] }],
  ['board-add-card', `/coach/boards/${CRM.speaking}`, async (page, size) => { await boardAs(page, size, 'Board'); await page.getByRole('button', { name: 'Add card to Ideas' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
  ['board-edit', `/coach/boards/${CRM.speaking}`, click('Edit this board'), { expects: ['panel'] }],
  ['board-partners', `/coach/boards/${CRM.partners}`, (page, size) => boardAs(page, size, 'Board'), { full: true }],
  // Settings › Email is hidden until INBOUND_EMAIL_ON (the bugs of 7 Dec; CLAUDE.md): its screens wait for it (B415, cycle 34).
  ['settings-email', '/coach/settings/email', async () => (INBOUND_EMAIL_ON ? null : 'skip'), { expects: ['email-settings'] }],
  ['settings-email-standin', '/coach/settings/email', async (page) => { if (!INBOUND_EMAIL_ON) return 'skip'; await page.getByRole('switch', { name: 'Use stand-in addresses on this device' }).click(); await settle(page, 700); }, { expects: ['email-addresses'] }],
  ['past', '/coach/clients/past', null, { full: true, expects: ['past-due'] }],
  ['past-note', '/coach/clients/past', async (page) => { await page.getByRole('button', { name: /^Grace Liu, 6-month check-in/ }).click(); await settle(page, 600); }, { expects: ['panel'] }],
  ['past-note-ask', '/coach/clients/past', async (page) => { await page.getByRole('button', { name: /^Grace Liu, 6-month check-in/ }).click(); await settle(page, 500); await click('Add referral ask')(page); }, { expects: ['panel'] }],
  ['today-keep', '/coach', null, { full: true, expects: ['keep-in-touch'] }],
  ['today-keep-note', '/coach', async (page) => { await page.getByRole('button', { name: /^Ben Ortiz: 3-month check-in/ }).click(); await settle(page, 600); }, { expects: ['panel'] }],
  ['org-map', `/coach/organisations/${ID.kestrel}`, null, { full: true, expects: ['account-map'] }],
  ['org-deal', `/coach/organisations/${ID.kestrel}`, async (page) => { await page.getByRole('button', { name: 'Edit Portal seats' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
  ['org-deal-add', `/coach/organisations/${ID.kestrel}`, click('Add an agreement or proposal'), { expects: ['panel'] }], // the square, named by what it adds (Stage C walk, 27 Nov)
  ['org-contact', `/coach/organisations/${ID.kestrel}`, async (page) => { await page.getByRole('button', { name: 'Edit Jo Mensah' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
  ['leads-automations-link', '/coach/leads', null, { expects: ['automations-link'] }],
];
/**
 * The seed as an associate's device holds it: the boards are the owner's (the other coach's), Speaking shared with associates.
 * Partners, not shared, would never be handed to an associate by the database; it is left here so the page's own rule is read too.
 */
export const withSharedBoard = () => {
  const rows = seedWithCrm({ accounts: true, network: false });
  rows.coach_boards = rows.coach_boards.map((b) => ({ ...b, coach_id: OTHER, shared: b.id === CRM.speaking }));
  rows.coach_board_stages = rows.coach_board_stages.map((r) => ({ ...r, coach_id: OTHER }));
  rows.coach_board_items = rows.coach_board_items.map((r) => ({ ...r, coach_id: OTHER }));
  return rows;
};
const withManyLeads = () => { const rows = seedWithCrm({ accounts: true, network: false }); rows.coach_leads = [...rows.coach_leads, ...manyLeads(300)]; return rows; };


// Run 4, step 4: Network (M11 seq 77: kit, ntable, nedit, ncolm, nimport, narcp, narchv, kitp, netrate, netfocus, netmap,
// nhowp, nbunp, nbig, nsmall), Today's Keep in touch with people due, the menu's count and search.
const netTab = (name) => async (page) => { await page.locator('.cc-net-views').getByRole('button', { name, exact: true }).click(); await settle(page, 700); };
const netOpen = (label) => async (page) => { await page.locator('.cc-main').getByRole('button', { name: label, exact: true }).first().click(); await settle(page, 700); };
const netPanel = (id, label) => async (page) => { await page.locator('.ds-modal--shown .ds-dialog').last().getByRole('button', { name: label, exact: true }).click(); await settle(page, 600); };
const netDot = (pick) => async (page) => { await page.locator(`.cc-net-dot${pick}`).first().focus(); await page.keyboard.press('Enter'); await settle(page, 700); };
const NETWORK_SCREENS = [
  // B415 (cycle 34): Contacts' Actions, Table and Map are one joined switch of views (Polish 1: a choice between views),
  // so these screens no longer expect underlined tabs.
  ['net-actions', '/coach/network', null, { full: true, expects: ['net-actions', 'net-fold'] }],
  ['net-actions-all', '/coach/network', netOpen(/^Show all \d+$/), { full: true, expects: ['net-fold-all'] }],
  ['net-add', '/coach/network', netOpen('Add someone'), { expects: ['panel'] }],
  ['net-ready', '/coach/network', netOpen('Review them'), { expects: ['panel', 'net-ready'] }],
  ['net-person', `/coach/network?person=${CRM.david}`, null, { expects: ['panel', 'net-person'] }],
  ['net-person-contact', `/coach/network?person=${CRM.david}`, netPanel(CRM.david, 'Edit contact details'), { expects: ['panel'] }],
  ['net-person-ratings', `/coach/network?person=${CRM.dana}`, netPanel(CRM.dana, 'Edit ratings'), { expects: ['panel', 'net-ratings'] }],
  ['net-person-gave', `/coach/network?person=${CRM.david}`, netPanel(CRM.david, 'Log what you gave'), { expects: ['panel'] }],
  ['net-person-asked', `/coach/network?person=${CRM.david}`, netPanel(CRM.david, 'Log an ask'), { expects: ['panel'] }],
  ['net-person-archived', `/coach/network?tab=table&archived=1&person=${CRM.adamF}`, null, { expects: ['panel'] }],
  ['net-table', '/coach/network?tab=table', null, { full: true, expects: ['net-table'] }],
  ['net-table-colmenu', '/coach/network?tab=table', netOpen('Where to focus'), { expects: ['net-colmenu'] }],
  ['net-table-rating', '/coach/network?tab=table', netOpen(/^Trust in you for Dana Whitfield/), { expects: ['net-rating'] }],
  ['net-table-rhythm', '/coach/network?tab=table', netOpen(/^Rhythm for Dana Whitfield/)],
  ['net-table-typing', '/coach/network?tab=table', netOpen(/^Organisation for Dana Whitfield/)],
  // The UI tester's (TEST4-UI.md): search with its count and Clear; a rating changed, saying "Saved." with Undo.
  ['net-table-search', '/coach/network?tab=table', async (page) => { await page.getByRole('searchbox', { name: 'Search your contacts' }).fill('kestrel'); await settle(page, 900); }, { expects: ['net-searched'] }],
  ['net-table-saved', '/coach/network?tab=table', async (page) => { await netOpen(/^Trust in you for Dana Whitfield/)(page); await page.locator('[role=menuitemradio][aria-checked=false]').nth(2).click(); await settle(page, 700); }, { expects: ['toast-undo', 'net-saved'] }],
  ['net-table-focus', '/coach/network?tab=table', async (page) => { await netOpen('Where to focus')(page); await page.getByRole('menuitemcheckbox', { name: 'Keep close', exact: true }).click(); await settle(page, 500); await page.keyboard.press('Escape'); await settle(page, 500); }, { expects: ['net-focus'] }],
  ['net-table-columns', '/coach/network?tab=table', netOpen('Show or hide columns'), { expects: ['panel', 'net-columns'] }],
  ['net-table-addcolumn', '/coach/network?tab=table', netOpen('Add column'), { expects: ['panel'] }],
  ['net-import', '/coach/network?tab=table', async (page) => { await netOpen('Import a spreadsheet')(page); await page.locator('#cc-net-paste').fill('Name\tCompany\tEmail\tInfluence\tTrust\tSector\nDana Whitfield\tKestrel Group\tdana.whitfield@example.invalid\t9\t8\tLogistics\nNell Okoye\tHarbour Lane\tnell.okoye@example.invalid\t6\t\tProperty\n\tNo name here\t\t\t\t'); await settle(page, 900); }, { expects: ['panel', 'net-import'] }],
  ['net-import-empty', '/coach/network?tab=table', netOpen('Import a spreadsheet'), { expects: ['panel'] }],
  ['net-export', '/coach/network?tab=table', netOpen('Export'), { expects: ['panel'] }],
  ['net-archive', '/coach/network?tab=table&archived=1', null, { expects: ['net-archive'] }],
  ['net-map', '/coach/network?tab=map', null, { full: true, expects: ['net-map', 'net-styles', 'net-nearest'] }],
  ['net-map-help', '/coach/network?tab=map', netOpen('How to read the map'), { expects: ['panel', 'net-map-help'] }],
  ['net-map-show', '/coach/network?tab=map', async (page) => { await page.locator('.cc-net-show').getByRole('combobox').first().click(); await settle(page, 300); await page.getByRole('option', { name: 'Keep close', exact: true }).click(); await settle(page, 700); }, { full: true }],
  // Each of the other lists, one at a time (the UI tester's: Show narrows the map to one list).
  ...[['maintain', 'Maintain'], ['invest', 'Invest'], ['rebalance', 'Rebalance?'], ['none', 'No list']].map(([key, label]) => [`net-map-show-${key}`, '/coach/network?tab=map', async (page) => { await page.locator('.cc-net-show').getByRole('combobox').first().click(); await settle(page, 300); await page.getByRole('option', { name: label, exact: true }).click(); await settle(page, 700); }, { expects: ['net-only'] }]),
  ['net-map-found', '/coach/network?tab=map', async (page) => { await page.getByRole('searchbox', { name: 'Find someone' }).fill('David'); await settle(page, 900); await page.getByRole('option', { name: /David Stark/ }).click(); await settle(page, 700); }, { full: true, expects: ['net-found'] }],
  ['today-keep-network', '/coach', null, { full: true, expects: ['net-today'] }],
  ['net-menu', '/coach/network', async (page) => { await frameMenu(page); await settle(page, 800); }, { expects: ['net-menu'] }],
  ['net-search', '/coach', async (page) => { await openSearch(page); await page.keyboard.type('sofia'); await settle(page, 900); }, { expects: ['net-search'] }],
];
const withNetworkColumns = () => { const rows = seedWithCrm({ accounts: true, network: false }); rows.network_columns = networkSeed().network_columns || []; return rows; };

export const GROUPS = [
  { name: 'run1', screens: SCREENS },
  {
    name: 'tue', at: TUE,
    screens: [
      // B415 (cycle 34): Today is sessions, Needs you and To-dos (follow-up 17, item 4), its This week a card of rows (NEXT.md
      // 7 Dec 20:35 item 5), so there is no figure grid on it; the highest priority is follow-up 18's flag.
      ['today-tue', '/coach', null, { full: true, expects: ['over', 'important'] }],
      ['today-over', '/coach', openOver, { expects: ['panel'] }],
      ['today-move', '/coach', async (page) => { await openOver(page); await press(page, 'Choose what to move'); }, { expects: ['panel'] }],
      ['today-plan-1', '/coach', take, { expects: ['panel'] }],
      ['today-plan-2', '/coach', async (page) => { await take(page); await next(page); }, { expects: ['panel'] }],
      ['today-plan-3', '/coach', async (page) => { await take(page); await next(page, 2); await page.locator('.ds-dialog .cc-today-still .ds-link').first().click(); await settle(page, 300); }, { expects: ['panel'] }],
      // Quick add from the To-dos card's square (Polish 1 "Adding"): a panel from the bottom on a phone, the box under the label on a laptop.
      ['today-add', '/coach', async (page) => { await openAdd(page); await page.getByLabel('What needs doing?').first().fill(QUICK_WORDS); await settle(page, 300); }, { expects: ['help'] }],
      // Who needs attention folds after its first rows; the seed's day (with the set week's own rows) may hold no more than
      // fit, and then there is nothing to show all of: the screen is skipped, never failed (B415, cycle 34).
      ['today-attention-all', '/coach', async (page) => { const all = page.getByRole('button', { name: /^Show all \d+$/ }); if (!(await all.count())) return 'skip'; await all.click(); await settle(page, 300); await page.getByRole('button', { name: 'Show fewer' }).scrollIntoViewIfNeeded(); return null; }],
    ],
  },
  {
    name: 'eve', at: EVE,
    screens: [
      ['today-eve', '/coach', null, { full: true }],
      ['today-close-1', '/coach', take, { expects: ['panel'] }],
      ['today-close-2', '/coach', async (page) => { await take(page); await next(page); }, { expects: ['panel'] }],
      ['today-close-3', '/coach', async (page) => { await take(page); await next(page, 2); }, { expects: ['panel'] }],
    ],
  },
  {
    name: 'fri', at: FRI,
    screens: [
      ['today-fri', '/coach', null, { full: true }],
      ['today-energy', '/coach', take, { expects: ['panel'] }],
      ['today-review-1', '/coach', openReview, { expects: ['panel'] }],
      // B415 (cycle 34): the review's steps are reached by their titles, since B62 (cycle 5) asks the energy once and B200
      // (cycle 24) can open with last week's change, so their count from the start isn't fixed.
      ['today-review-2', '/coach', async (page) => { await openReview(page); await reviewTo(page, 'Your hours'); }, { expects: ['panel'] }],
      ['today-review-3', '/coach', async (page) => { await openReview(page); await reviewTo(page, 'What got done'); }, { expects: ['panel'] }],
      ['today-review-4', '/coach', async (page) => { await openReview(page); await reviewTo(page, 'Next week’s shape'); }, { expects: ['panel', 'chart'] }],
      ['today-review-5', '/coach', async (page) => { await openReview(page); await reviewTo(page, 'What would you change?'); await page.locator('.ds-dialog textarea').fill('Leave Thursday afternoon clear for writing.'); await settle(page, 200); }, { expects: ['panel'] }],
    ],
  },
  // A week over capacity on Today is This week's row, "17 of 15, 2 over" (NEXT.md 7 Dec 20:35 item 5); the soft coral bar
  // (CapacityFigures) is the weekly review's (B415, cycle 34).
  { name: 'cap', at: TUE, seed: { over: true }, screens: [['today-cap', '/coach', async (page) => { await page.locator('.cc-today-week, .cc-today-figures').first().scrollIntoViewIfNeeded(); await settle(page, 200); }, { full: true, expects: ['week-over'] }]] },
  {
    // B415 (cycle 34): Today's This month figure needs money in this month; the old test switch is gone from the portal, so
    // the device holds the same payments as Finances' screens.
    name: 'fin', at: TUE, roles: ['owner'], seed: finSeed,
    screens: [['today-finances', '/coach', null, { expects: ['finances'] }]],
  },
  // Finances (Phase 6b run 2; M11 C3 to C9): the owner's alone, every tab and its main panels, on the device's own data.
  // B415 (cycle 34): each add is the card head's square named by what it adds, "Add a bank payment" (Stage C walk, 27 Nov).
  {
    // B415 (cycle 34): Finances' chart, its help, Running total and the cash flow's own controls only draw once money has
    // come in; the device's seed had none (no payment before M11's Tuesday), so each month from June to November gets one.
    name: 'finances', at: TUE, roles: ['owner'], seed: finSeed,
    screens: [
      ['fin-overview', '/coach/finances', null, { full: true, expects: ['tabs'] }],
      ['fin-overview-help', '/coach/finances', async (page) => { await page.getByRole('button', { name: 'How to read the chart' }).click(); await settle(page, 600); }, { expects: ['panel', 'explain'] }],
      ['fin-overview-total', '/coach/finances', async (page) => { await page.getByRole('button', { name: 'Running total' }).click(); await settle(page, 400); }, { full: true }],
      ['fin-targets', '/coach/finances', async (page) => { await page.getByRole('button', { name: 'Edit targets' }).first().click(); await settle(page, 600); }, { expects: ['panel'] }],
      ['fin-money', '/coach/finances/money', null, { full: true, expects: ['tabs'] }],
      ['fin-money-year', '/coach/finances/money', async (page) => { await page.getByRole('button', { name: /^(This year|Year)$/ }).first().click(); await settle(page, 400); }, { full: true }], // a phone's Month, Quarter, Year switch (Stage E; B415)
      ['fin-bank-payment', '/coach/finances/money', async (page) => { await page.getByRole('button', { name: 'Add a bank payment' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
      ['fin-export', '/coach/finances/money', async (page) => { await page.getByRole('button', { name: 'Export to a spreadsheet' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
      ['fin-cash', '/coach/finances/cash-flow', null, { full: true, expects: ['tabs'] }],
      ['fin-cash-12', '/coach/finances/cash-flow', async (page) => { await page.getByRole('button', { name: '12 months' }).click(); await page.getByRole('button', { name: 'Include likely deals' }).click(); await settle(page, 400); }, { full: true }],
      ['fin-outgoing', '/coach/finances/cash-flow', async (page) => { await page.getByRole('button', { name: 'Add a recurring outgoing' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
      ['fin-one-off', '/coach/finances/cash-flow', async (page) => { await page.getByRole('button', { name: 'Add a one-off cost' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
      ['fin-cash-settings', '/coach/finances/cash-flow', async (page) => { await page.locator('.fin-row', { hasText: 'Keep cash above' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
      ['fin-invoices', '/coach/finances/invoices', null, { full: true, expects: ['tabs'] }],
      ['fin-invoice-new', '/coach/finances/invoices', async (page) => { await page.getByRole('button', { name: 'New invoice' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
      ['fin-pricing', '/coach/finances/pricing', null, { full: true, expects: ['tabs'] }],
      ['fin-sweep', '/coach/finances/pricing', async (page) => { await page.getByRole('button', { name: 'Update all prices' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
      ['fin-discount', '/coach/finances/pricing', async (page) => { await page.getByRole('button', { name: 'Add a discount' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
      ['fin-other', '/coach/finances/other', null, { full: true, expects: ['tabs'] }],
      ['fin-deadline', '/coach/finances/other', async (page) => { await page.getByRole('button', { name: 'Add a deadline' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
      ['fin-year-export', '/coach/finances/other', async (page) => { await page.locator('.fin-row', { hasText: 'Export the financial year' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
    ],
  },
  {
    name: 'todos', at: TUE,
    screens: [
      ['todos-today', '/coach/todos', null, { full: true, expects: ['tabs', 'important'] }],
      ['todos-upcoming', '/coach/todos?tab=upcoming', null, { full: true, expects: ['tabs', 'important'] }],
      ['todos-someday', '/coach/todos?tab=someday', null, { full: true, expects: ['tabs'] }],
      ['todos-done', '/coach/todos', async (page) => { await openFold(page, 'Done'); await page.locator('.cc-fold-body').scrollIntoViewIfNeeded(); }, { expects: ['tabs'] }],
      ['todos-quick-add', '/coach/todos', async (page) => {
        // B415 (cycle 34): Quick add opens from the card head's square at every size (Polish 1 "Adding": a small box under
        // the label on a laptop, a panel from the bottom on a phone).
        await openAdd(page);
        await page.getByLabel('What needs doing?').first().fill(QUICK_WORDS); await settle(page, 300);
      }, { expects: ['help'] }],
      // B415 (cycle 34): Quick add is a panel from the bottom only on a phone (Polish 1 "Adding"); on a laptop it is the
      // small box under the card's label, so its panel screen is the phone's alone, and "More it understands" (follow-up 18's
      // plain words) opens the side panel at every size.
      ['todos-quick-add-panel', '/coach/todos', async (page) => { await openAdd(page); await page.locator('.ds-qa--sheet').getByLabel('What needs doing?').fill(QUICK_WORDS); await settle(page, 300); }, { expects: ['panel', 'help'], sizes: [400] }],
      // The screen before leaves its words as the panel's draft (tidy pass item 3: closing keeps them), so the box is emptied first.
      ['todos-quick-add-empty', '/coach/todos', async (page) => { await openAdd(page); await page.getByLabel('What needs doing?').first().fill(''); await settle(page, 200); await page.getByRole('button', { name: 'Add to-do', exact: true }).click(); await settle(page, 300); }],
      ['todos-help', '/coach/todos', async (page) => { await openAdd(page); await page.getByLabel('What needs doing?').first().fill(QUICK_WORDS); await settle(page, 300); await page.getByRole('button', { name: 'More it understands' }).click(); await settle(page, 600); }, { expects: ['panel', 'explain'] }],
      ['todos-todo', '/coach/todos', async (page) => { await page.locator(`[data-todo="${DAY.t3}"]`).click(); await settle(page, 600); }, { expects: ['panel', 'level'] }],
      ['todos-todo-foot', '/coach/todos', async (page) => { await page.locator(`[data-todo="${DAY.t3}"]`).click(); await settle(page, 600); await page.locator('.ds-dialog-body').evaluate((b) => { b.scrollTop = b.scrollHeight; }); await settle(page, 300); }, { expects: ['panel'] }],
      ['todos-todo-important', '/coach/todos', async (page) => { await page.locator(`[data-todo="${DAY.t1}"]`).click(); await settle(page, 600); }, { expects: ['panel', 'level'] }],
      ['todos-todo-day', '/coach/todos', async (page) => { await page.locator(`[data-todo="${DAY.t9}"]`).click(); await settle(page, 600); await pick(page, 'Deadline', 'Another day'); }, { expects: ['panel', 'level'] }],
      // Run 6 (item 12): the Repeats menu open, with M11's last choice "2 weeks after I finish it".
      ['todos-todo-repeat', '/coach/todos', async (page) => { await page.locator(`[data-todo="${DAY.t3}"]`).click(); await settle(page, 600); const box = page.locator('.ds-dialog').getByRole('combobox', { name: /^Repeats/ }).first(); await box.scrollIntoViewIfNeeded(); await box.click(); await settle(page, 1500); }, { expects: ['panel'] }],
      ['todos-todo-email', '/coach/todos', async (page) => { await page.locator(`[data-todo="${DAY.t11}"]`).click(); await settle(page, 600); await page.locator('.cc-todo-linked').last().scrollIntoViewIfNeeded(); await settle(page, 200); }, { expects: ['panel'] }],
      ['todos-picked', '/coach/todos', chooseTwo, { expects: ['bulk'] }],
      ['todos-picked-menu', '/coach/todos', async (page, size) => { await chooseTwo(page, size); await page.locator('.cc-todo-bulk').getByRole('button', { name: 'Move', exact: true }).click(); await settle(page, 400); }],
      ['todos-more', '/coach/todos', async (page, size) => { if (size === 400) return 'skip'; await page.locator('.cc-todo-row').nth(1).hover(); await page.locator('.cc-todo-row').nth(1).locator('.cc-todo-more').click(); await settle(page, 400); return null; }],
      ['todo-list', `/coach/todos/lists/${DAY.listKestrel}`, null, { full: true, expects: ['important'] }],
      ['todo-list-heading', `/coach/todos/lists/${DAY.listKestrel}`, async (page) => { await page.getByRole('button', { name: 'Add heading', exact: true }).click(); await settle(page, 400); }],
      ['todo-list-heading-menu', `/coach/todos/lists/${DAY.listKestrel}`, async (page) => { await page.getByRole('button', { name: 'More for Before the review' }).click(); await settle(page, 400); }],
    ],
  },
  {
    name: 'sessions', at: TUE, seed: { sessions: true }, shares: 'sessions',
    screens: [
      ['brief', '/coach', async (page) => { await page.locator('.cc-today-sessions .ds-li--go, .cc-today-call--open').first().click(); await settle(page, 900); }, { expects: ['panel'] }],
      ['brief-foot', '/coach', async (page) => { await page.locator('.cc-today-call--open').first().click(); await settle(page, 900); await page.locator('.ds-dialog-body').evaluate((b) => { b.scrollTop = b.scrollHeight; }); await settle(page, 300); }, { expects: ['panel'] }],
      ['session', `/coach/sessions/${SES.write}`, null, { full: true, expects: ['level'] }],
      ['session-unwritten', `/coach/sessions/${SES.blank}`, null, { full: true, expects: ['level'] }],
      ['session-late', `/coach/sessions/${SES.late}`, null, { full: true }],
      ['session-no-show', `/coach/sessions/${SES.blank}`, async (page) => { await pick(page, 'What happened', 'No-show'); }, { full: true }],
      ['session-moved', `/coach/sessions/${SES.blank}`, async (page) => { await pick(page, 'What happened', 'Moved'); }, { full: true, expects: ['level'] }],
      ['session-sent', `/coach/sessions/${SES.sent}`, null, { full: true }],
      ['session-future', `/coach/sessions/${SES.future}`, null, { full: true }],
      ['session-group', `/coach/sessions/${SES.group1}`, null, { full: true }],
      // Run 6 (item 3): the recap changed in another tab (the device's copy changed under the page, as another tab's save
      // lands), then typed here: nothing is written over it, and the page says so with "Reload to see it".
      ['session-changed', `/coach/sessions/${SES.write}`, async (page) => {
        await page.evaluate((id) => {
          const key = Object.keys(localStorage).find((k) => k.startsWith('clarity-coach-local:'));
          const s = JSON.parse(localStorage.getItem(key));
          s.rows.coach_sessions[id] = { ...s.rows.coach_sessions[id], recap: 'Written in the other tab.' };
          const next = JSON.stringify(s);
          localStorage.setItem(key, next);
          window.dispatchEvent(new StorageEvent('storage', { key, newValue: next }));
        }, SES.write);
        await settle(page, 400);
        const box = page.getByLabel(/^Summary for /).first();
        await box.click(); await box.press('End'); await page.keyboard.type(' And one more line.');
        await settle(page, 2600);
      }, { full: true, expects: ['changed'] }],
      ['close', `/coach/clients/${ID.priya}/close`, null, { full: true }],
      ['client-sessions', `/coach/clients/${SES.hannah}`, async (page) => { await openFold(page, 'Sessions and summaries'); await openFold(page, 'To-dos'); }, { full: true }],
      ['client-add-session', `/coach/clients/${SES.hannah}`, async (page) => { await openFold(page, 'Sessions and summaries'); await page.getByRole('button', { name: 'Add a session' }).first().click(); await settle(page, 500); }, { expects: ['panel', 'level'] }],
      ['group-sessions', `/coach/groups/${ID.group}`, null, { full: true }],
    ],
  },
  {
    name: 'left', at: TUE, seed: workshopSeed,
    screens: [
      ['settings-hours-capacity', '/coach/settings/hours', async (page) => { await page.getByText('Coaching hours each week').scrollIntoViewIfNeeded(); await settle(page, 200); }, { expects: ['capacity-row'] }],
      ['settings-capacity-edit', '/coach/settings/hours', async (page) => { await page.getByRole('button', { name: 'Edit Coaching hours each week' }).click(); await settle(page, 300); }],
      ['settings-look-help', '/coach/settings/appearance', async (page) => { await page.getByText('Hidden help').scrollIntoViewIfNeeded(); await settle(page, 200); }, { expects: ['hidden-help'] }],
      ['workshop-emails', `/coach/workshops/${ID.wsNext}`, async (page) => { await emails(page).scrollIntoViewIfNeeded(); await settle(page, 200); }, { full: true }],
      ['workshop-emails-after', `/coach/workshops/${ID.wsPast}`, async (page) => { await emails(page).scrollIntoViewIfNeeded(); await settle(page, 200); }, { full: true }],
      ['workshop-follow-up', `/coach/workshops/${ID.wsPast}`, async (page) => { await emails(page).getByRole('button', { name: 'Send the follow-up' }).click(); await settle(page, 600); }, { expects: ['panel'] }],
      ['organisation-code', `/coach/organisations/${ID.kestrel}`, async (page) => { await page.locator('.cc-line', { hasText: 'Access code' }).scrollIntoViewIfNeeded(); await settle(page, 200); }, { roles: ['owner'] }],
      ['organisation-code-shown', `/coach/organisations/${ID.kestrel}`, async (page) => { await page.locator('.cc-line', { hasText: 'Access code' }).getByRole('button', { name: /^(Make an access code|Reset the code)$/ }).click(); await settle(page, 700); const again = page.locator('[role=dialog]').last().getByRole('button', { name: 'Reset the code', exact: true }); if (await again.count()) { await again.click(); await settle(page, 800); } }, { roles: ['owner'], expects: ['panel'] }],
      ['organisation-code-reset', `/coach/organisations/${ID.kestrel}`, async (page) => { await page.locator('.cc-line', { hasText: 'Access code' }).getByRole('button', { name: 'Reset the code' }).click(); await settle(page, 600); }, { roles: ['owner'], expects: ['panel'] }],
      ['board', '/coach/clients', async (page, size) => { await chooseBoard(page, size); }, { full: true }],
      ['board-more', '/coach/clients', async (page, size) => { if (size !== 400) return 'skip'; await chooseBoard(page, size); await page.getByRole('button', { name: 'More for Sam Okafor' }).click(); await settle(page, 500); return null; }],
      ['clients-table-scrolled', '/coach/clients', async (page) => { await page.getByRole('button', { name: 'Table', exact: true }).click(); await settle(page, 600); await page.evaluate(() => window.scrollTo(0, 450)); await settle(page, 300); }, { sizes: [1440], viewport: { width: 1440, height: 520 }, expects: ['table'] }],
    ],
  },
  // The calendar (run 3): M11's own week on the device (seedWithCal), for both roles.
  {
    name: 'cal', at: TUE, cal: true,
    screens: [
      ['cal-week', '/coach/calendar?view=week', null, { full: true, expects: ['tiles', 'kinds', 'hatch', 'client-time', 'zones'] }],
      ['cal-day', '/coach/calendar?view=day', null, { full: true, expects: ['tiles', 'hatch', 'zones', 'phone-cal'] }],
      ['cal-month', '/coach/calendar?view=month', null, { full: true, expects: ['month'] }],
      ['cal-schedule', '/coach/calendar?view=schedule', null, { expects: ['squares', 'client-time', 'phone-cal'] }],
      // B415 (cycle 34): with the to-dos panel open the week's seven days (B418, NEXT.md 10 Dec 09:22 answer 4f) are narrow
      // enough that Friday's 09:00 to-do folds into "+3 more" (Thursday 3 Dec, part 4: only as many side by side as fit), so
      // the one-line to-do is read on cal-todo-tile, where it is drawn; here the panel itself is the screen.
      ['cal-todos', '/coach/calendar?view=week', async (page, size) => { if (size === 400) return 'skip'; await press(page, 'Show to-dos'); await page.evaluate(() => window.scrollTo(0, 0)); return null; }, { full: true }],
      ['cal-hours', '/coach/calendar?view=week', async (page, size) => { await calSettings(page); if (size === 400) await page.getByRole('button', { name: 'Working hours' }).scrollIntoViewIfNeeded(); await press(page, 'Working hours'); await page.evaluate(() => window.scrollTo(0, 0)); }, { full: true, expects: ['hours-edit'] }],
      ['cal-quick', '/coach/calendar?view=week', async (page) => { await calSettings(page); await press(page, 'Add to calendar'); await page.locator('.ds-dialog').getByLabel('Title').fill('Coffee with Dan Thu 10:00'); await settle(page, 300); }, { expects: ['panel'] }],
      ['cal-quick-beside', '/coach/calendar?view=week', async (page, size) => { if (size === 400) return 'skip'; const b = await page.locator('[data-cal-day="2026-11-19"]').boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + 44 * 2.3); await settle(page, 600); return null; }],
      // cal-quick types a title and closes without saving, so it comes back as the panel's draft (tidy follow-up 3: Add to
      // calendar keeps a draft, as every panel with boxes does): the box is emptied first.
      ['cal-quick-empty', '/coach/calendar?view=week', async (page) => { await calSettings(page); await press(page, 'Add to calendar'); await page.locator('.ds-dialog').getByLabel('Title').fill(''); await settle(page, 200); await page.locator('.ds-dialog .ds-btn--primary').click(); await settle(page, 300); }, { expects: ['panel'] }],
      ['cal-item', '/coach/calendar?view=schedule', async (page) => { await page.locator('.cc-sched-row', { hasText: 'Writing' }).first().click(); await settle(page, 700); }, { expects: ['panel', 'level'] }],
      ['cal-item-more', '/coach/calendar?view=schedule', async (page) => { await page.locator('.cc-sched-row', { hasText: 'Leaders’ dinner' }).first().click(); await settle(page, 700); await press(page, 'More options'); }, { expects: ['panel'] }],
      ['cal-item-more-foot', '/coach/calendar?view=schedule', async (page) => { await page.locator('.cc-sched-row', { hasText: 'Leaders’ dinner' }).first().click(); await settle(page, 700); await press(page, 'More options'); await page.locator('.ds-dialog-body').evaluate((b) => { b.scrollTop = b.scrollHeight; }); await settle(page, 300); }, { expects: ['panel'] }],
      ['cal-repeat', '/coach/calendar?view=schedule', async (page) => { await page.locator('.cc-sched-row', { hasText: 'Training' }).first().click(); await settle(page, 700); await press(page, 'More options'); await pick(page, 'Repeats', 'Custom'); }, { expects: ['panel'] }],
      ['cal-todo-item', '/coach/calendar?view=schedule', async (page) => { await page.locator('.cc-sched-row', { hasText: 'Send the Kestrel proposal' }).first().click(); await settle(page, 700); }, { expects: ['panel'] }],
      ['cal-calendars', '/coach/calendar?view=schedule', async (page) => { await calSettings(page); await press(page, 'My calendars'); }, { expects: ['panel'] }],
      ['cal-zone-menu', '/coach/calendar?view=day', async (page) => { await page.locator('.cc-cal-zone-btn').click(); await settle(page, 400); }],
      // cal-view-menu (a phone's View menu) is gone: Day, Week and Month are the joined switch at every size (B418) (B415).
      // cal-jump (M11's jump from the range's title) is gone with Polish 1's calendar bar: the title, previous and next,
      // Today, Day, Week and Month, and Show (CalendarBar, rule 17; P1_BAR in compare-m11-run3-screens.mjs) (B415, cycle 34).
      ['cal-note', '/coach/calendar?view=day', async (page) => { await page.locator('[data-cal-key]', { hasText: 'Priya Nair' }).first().focus(); await page.keyboard.press('ArrowDown'); await settle(page, 900); await press(page, 'Open the note'); }, { expects: ['panel'] }],
      ['todos-calendar', '/coach/todos', async (page) => { await page.locator('.cc-todo-bar .cc-seg').getByRole('button', { name: 'Calendar', exact: true }).click(); await settle(page, 700); }, { full: true, expects: ['tabs'] }],
      // Run 3's UI tester: a repeat's "Which ones?", a placed to-do under 45 minutes on its own (Friday's day on a phone, where the
      // week is a list), Settings' Working hours and Time zones on this week's seed.
      ['cal-which', '/coach/calendar?view=schedule', async (page) => { await page.locator('.cc-sched-row', { hasText: 'Training' }).first().click(); await settle(page, 700); }, { expects: ['panel', 'which'] }],
      ['cal-todo-tile', '/coach/calendar?view=week', async (page, size) => { if (size === 400) { await page.goto(`${APP}/coach/calendar?view=day&day=${addDays(dayKey(TUE), 3)}`); await page.waitForSelector('.cc-cal', { timeout: 20000 }); await settle(page, 900); } }, { expects: ['todo-tile'] }],
      ['cal-set-hours', '/coach/settings/hours', null, { full: true }],
      ['cal-set-zones', '/coach/settings/zones', null, { full: true }],
      // Nearly last: the switch is kept in Settings, so every screen after it shows seven days.
      ['cal-weekends', '/coach/calendar?view=week', async (page, size) => { if (size === 400) return 'skip'; await page.getByRole('button', { name: 'Show weekends' }).click(); await settle(page, 700); return null; }, { full: true, expects: ['tiles', 'weekends'] }],
      // The two time columns with another place chosen (kept in Settings, so these come last), on an ordinary week and on the two
      // days the clocks went back in autumn 2026: Sun 25 Oct in the UK and Sun 1 Nov in the US, each with the whole day showing.
      ['cal-zone-other', '/coach/calendar?view=week', async (page, size) => { if (size === 400) { await page.goto(`${APP}/coach/calendar?view=day`); await page.waitForSelector('.cc-cal', { timeout: 20000 }); await settle(page, 900); } await chooseZone(page, 'New York', settle); await page.evaluate(() => window.scrollTo(0, 0)); }, { full: true, expects: ['zones', 'client-time', 'tiles'] }],
      ['cal-clock-us', '/coach/calendar?view=day&day=2026-11-01', async (page) => { await chooseZone(page, 'New York', settle); await press(page, 'Show the whole day'); await page.evaluate(() => window.scrollTo(0, 0)); }, { full: true, expects: ['zones'], day: '2026-11-01' }],
      ['cal-clock-uk', '/coach/calendar?view=day&day=2026-10-25', async (page) => { await chooseZone(page, 'New York', settle); await press(page, 'Show the whole day'); await page.evaluate(() => window.scrollTo(0, 0)); }, { full: true, expects: ['zones'], day: '2026-10-25' }],
    ],
  },
  // Booking (run 3, step 4): Book a call, the single-use link, Offer times, a poll, Open for calls and Settings' Booking, on M11's week.
  {
    name: 'book', at: TUE, cal: true,
    screens: [
      ['book-call', '/coach/calendar/book', async (page) => { await pick(page, 'Who is it with', 'Jordan Reyes'); await page.locator('.ds-dialog .ds-answer:not(.ds-answer--box)').first().click(); await settle(page, 300); await pick(page, 'How often', 'Every 2 weeks'); await settle(page, 500); }, { expects: ['panel'] }],
      ['book-call-single', '/coach/calendar/book', async (page) => { await pick(page, 'Who is it with', 'Sam Okafor'); await page.locator('.ds-dialog .ds-answer:not(.ds-answer--box)').first().click(); await settle(page, 400); }, { expects: ['panel'] }],
      ['book-call-three', '/coach/calendar/book', async (page) => { await pick(page, 'Who is it with', 'Sam Okafor'); await page.locator('.ds-dialog').getByRole('radio', { name: 'Three-way meeting', exact: true }).click(); await page.locator('.ds-dialog').getByLabel('Who’s invited?').fill('Dana Whitfield <dana@example.invalid>'); await settle(page, 400); await page.locator('.ds-dialog .ds-answer:not(.ds-answer--box)').first().click(); await settle(page, 400); }, { expects: ['panel'] }],
      ['book-call-empty', '/coach/calendar/book', async (page) => { await page.locator('.ds-dialog .ds-btn--primary').click(); await settle(page, 300); }, { expects: ['panel'] }],
      ['book-call-person', '/coach/calendar/book', async (page) => { await pick(page, 'Who is it with', 'Leo Grant'); const w = page.locator('.ds-dialog').getByRole('combobox', { name: 'Where?' }); await w.fill('Northfield Logistics, Leeds'); await w.blur(); await settle(page, 400); }, { expects: ['panel'] }],
      ['book-call-group', '/coach/calendar/book', async (page) => { await pick(page, 'Who is it with', 'Kestrel leadership team'); await page.locator('.ds-dialog').getByLabel('Who’s invited?').fill('Dana Whitfield <dana@example.invalid>, Paul Garner'); await settle(page, 400); }, { expects: ['panel'] }],
      ['book-link', '/coach/settings/booking', async (page) => { await press(page, 'Make a single-use link'); await settle(page, 400); }, { expects: ['panel'] }],
      ['book-offer', '/coach/calendar/offer', async (page, size) => { for (const [day, row] of size === 400 ? [['2026-11-17', 8.2]] : [['2026-11-18', 8.2], ['2026-11-20', 2.2]]) { const b = await page.locator(`[data-cal-day="${day}"]`).boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + 44 * row); await settle(page, 300); } await page.evaluate(() => window.scrollTo(0, 0)); }, { full: true }],
      ['book-poll-start', '/coach/calendar/polls/new', async (page) => { await page.locator('.ds-dialog').getByLabel('What’s it for?').fill('Three-way meeting'); await page.locator('.ds-dialog').getByLabel('Who’s invited?').fill('Mia Torres <mia@example.invalid>, Paul Garner <paul@example.invalid>'); await settle(page, 300); }, { expects: ['panel'] }],
      ['book-poll-pick', '/coach/calendar/polls/new', async (page, size) => { await page.locator('.ds-dialog').getByLabel('What’s it for?').fill('Three-way meeting'); await page.locator('.ds-dialog').getByLabel('Who’s invited?').fill('Mia Torres <mia@example.invalid>, Paul Garner <paul@example.invalid>'); await press(page, 'Pick the times'); await settle(page, 600); if (size !== 400) { const b = await page.locator('[data-cal-day="2026-11-18"]').boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + 44 * 8.2); await settle(page, 300); } await page.evaluate(() => window.scrollTo(0, 0)); }, { full: true }],
      ['book-poll', `/coach/calendar/polls/${CAL.poll}`, null, { full: true }],
      ['book-poll-mia', `/coach/calendar/polls/${CAL.poll}`, async (page) => { await press(page, 'As Mia sees it'); }, { full: true }],
      ['book-open', '/coach/calendar/open', null, { full: true, expects: ['open-times', 'hatch'] }],
      ['book-open-edit', '/coach/calendar/open', async (page) => { await page.locator('.cc-cal-tile--open').first().click(); await settle(page, 600); }, { expects: ['panel'] }],
      ['book-open-add', '/coach/calendar/open', async (page) => { await press(page, 'Add open time'); await settle(page, 300); }, { expects: ['panel'] }],
      ['book-settings', '/coach/settings/booking', null, { full: true }],
      // B415 (cycle 34): each limit is picked from its own drop-down in place (B111, cycle 7; never typed), so the screen is
      // a limit's menu open: the last one's, so its list lies over no other limit's half-covered chevron.
      ['book-settings-limit', '/coach/settings/booking', async (page) => { await page.getByRole('combobox', { name: /^Coaching sessions open this far ahead/ }).first().click(); await settle(page, 400); }],
      ['book-settings-type', '/coach/settings/booking', async (page) => { await press(page, 'Edit Discovery call page'); await settle(page, 400); }, { expects: ['panel'] }],
      // Last: the link it makes stays on the device, so Settings' Booking would count three open links on every screen after it.
      ['book-link-made', '/coach/settings/booking', async (page) => { await press(page, 'Make a single-use link'); await page.locator('.ds-dialog').getByLabel('Who is it for?').fill('Dana Whitfield'); await press(page, 'Create the link'); await settle(page, 600); }, { expects: ['panel'] }],
    ],
  },
  // Google Calendar, Zoom and the next-call bar (run 3, steps 3 and 6), on M11's week at 12:22: Sam's call is 8 minutes away, so
  // the bar shows. The device keeps what a screen changed, so the plain screens come first, then a call "moved in Google"
  // (marked on the device as a round would mark it), and the stand-in switches last.
  {
    name: 'sync', at: BAR_AT, cal: true,
    screens: [
      ['sync-bar', '/coach', null, { full: true, expects: ['bar-8'] }],
      ['sync-bar-brief', '/coach', async (page) => { await page.locator('.cc-callbar .cc-inline-link').click(); await settle(page, 900); }, { expects: ['panel'] }],
      ['sync-settings', '/coach/settings/calendars', null, { full: true }],
      ['sync-settings-google', '/coach/settings/calendars', async (page) => { await press(page, 'Connect Google Calendar'); }],
      ['sync-settings-zoom', '/coach/settings/calendars', async (page) => { await press(page, 'Connect Zoom'); }],
      ['sync-moved-week', '/coach/calendar?view=week', async (page) => { await movedInGoogle(page); }, { full: true, expects: ['moved-tile'] }],
      ['sync-moved-schedule', '/coach/calendar?view=schedule', async (page) => { await movedInGoogle(page); }],
      ['sync-moved-item', '/coach/calendar?view=schedule', async (page) => { await movedInGoogle(page); await page.locator('.cc-sched-row', { hasText: 'Ruth Adeyemi' }).first().click(); await settle(page, 700); }, { expects: ['panel'] }],
      ['sync-moved-brief', '/coach', async (page) => { await movedInGoogle(page); await page.locator('.cc-callbar .cc-inline-link').click(); await settle(page, 900); }, { expects: ['panel'] }],
      ['sync-moved-session', '/coach', async (page) => {
        const id = await movedInGoogle(page);
        await page.evaluate((to) => { window.history.pushState({}, '', to); window.dispatchEvent(new PopStateEvent('popstate')); }, `/coach/sessions/${id}`);
        await page.waitForSelector('.cc-ses', { timeout: 10000 }); await settle(page, 600);
      }, { full: true }],
      ['sync-settings-standins', '/coach/settings/calendars', async (page) => { await page.getByRole('switch', { name: 'Use a stand-in Google Calendar' }).click(); await page.getByRole('switch', { name: 'Use a stand-in Zoom' }).click(); await settle(page, 2500); }, { full: true }],
      // Run 8, item 2: every calendar on the Google account with its switch, and a calendar switched on as busy tiles.
      ['busy-settings', '/coach/settings/calendars', async (page) => { await withBusyCalendars(page); }, { full: true }],
      ['busy-week', '/coach/calendar?view=week&day=2026-11-18', async (page, size) => {
        await withBusyCalendars(page);
        await page.goto(`${APP}/coach/calendar?view=${size === 400 ? 'day' : 'week'}&day=2026-11-18`); await page.waitForSelector('.cc-cal', { timeout: 20000 }); await settle(page, 900);
        await busyRoundsHere(page);
      }, { full: true, expects: ['tiles'] }],
      ['busy-open', '/coach/calendar?view=schedule&day=2026-11-18', async (page) => {
        await withBusyCalendars(page);
        await page.goto(`${APP}/coach/calendar?view=schedule&day=2026-11-18`); await page.waitForSelector('.cc-app', { timeout: 20000 }); await settle(page, 900);
        await busyRoundsHere(page);
        await page.locator('.cc-sched-row', { hasText: 'School play' }).first().click(); await settle(page, 700);
      }, { expects: ['panel'] }],
      // The UI tester, run 8: the same busy time in the Month view, and Book a call with it switched on.
      ['busy-month', '/coach/calendar?view=month&day=2026-11-18', async (page) => {
        await withBusyCalendars(page);
        await page.goto(`${APP}/coach/calendar?view=month&day=2026-11-18`); await page.waitForSelector('.cc-app', { timeout: 20000 }); await settle(page, 900);
        await busyRoundsHere(page);
      }, { full: true }],
      ['busy-book', '/coach/calendar/book', async (page) => {
        await withBusyCalendars(page);
        await page.goto(`${APP}/coach/calendar/book`); await page.waitForSelector('.cc-app', { timeout: 20000 }); await settle(page, 900);
        await busyRoundsHere(page);
        await pick(page, 'Who is it with', 'Sam Okafor'); await settle(page, 400);
      }, { expects: ['panel'] }],
    ],
  },
  // The next-call bar at its other states (run 3, step 6): coral from 5 minutes before, "starting now", and until 10 minutes in.
  { name: 'bar5', at: new Date(2026, 10, 17, 12, 25, 10), cal: true, screens: [['bar-5', '/coach', null, { expects: ['bar-5'] }]] },
  { name: 'barnow', at: new Date(2026, 10, 17, 12, 30, 20), cal: true, screens: [['bar-now', '/coach', null, { expects: ['bar-now'] }]] },
  { name: 'barin', at: new Date(2026, 10, 17, 12, 36), cal: true, screens: [['bar-in', '/coach', null, { expects: ['bar-in'] }], ['bar-in-calendar', '/coach/calendar?view=day', null, { expects: ['bar-in'] }]] },
  // A clock-change week (time zone rule 9): Tue 27 Oct 2026, the week US clocks went back (Sun 1 Nov), with Jordan's call the
  // Tuesday after, so Today carries its one quiet line and the calendar shows that week.
  {
    name: 'clock', at: CLOCK_WEEK, cal: true, seed: clockSeed,
    screens: [
      ['today-clock', '/coach', null, { full: true, expects: ['clock-line'] }],
      ['cal-clock-week', '/coach/calendar?view=week&day=2026-11-03', null, { full: true, expects: ['tiles', 'client-time'] }],
    ],
  },
  // Help that can be hidden, walked once for each role, size and mode (rules.mjs's hiddenHelp does the walking).
  // Run 4, Leads: the owner's alone, device first (052 isn't on the test project). M11's seed, then the same with 300 more
  // leads; an associate who opens Leads lands on their own Today and finds no lead in the menu or in search.
  { name: 'leads', at: TUE, roles: ['owner'], seed: () => seedWithCrm({ accounts: true, network: false }), screens: LEAD_SCREENS },
  // Run 7, your own questions: Suggest a question on a client's page (More), for a client with an account; device first
  // (055 isn't on the test project, so the panel is as it is before 055). Empty, then with a rating chosen.
  {
    name: 'own-questions', at: TUE, seed: () => seedWithCrm({ accounts: true, network: false }),
    screens: [
      ['client-sam-suggest', `/coach/clients/${ID.sam}`, suggestPanel, { expects: ['panel'] }],
      ['client-sam-suggest-rating', `/coach/clients/${ID.sam}`, async (page) => { await suggestPanel(page); await page.locator('.ds-dialog').getByRole('textbox').first().fill('How often did I listen before I spoke today?'); await page.locator('.ds-dialog').getByRole('radio', { name: 'A rating' }).or(page.locator('.ds-dialog').getByRole('button', { name: 'A rating' })).first().click(); await settle(page, 500); }, { expects: ['panel'] }],
    ],
  },
  {
    name: 'leads-many', at: TUE, roles: ['owner'], seed: withManyLeads,
    screens: [
      ['leads-many-board', '/coach/leads', null, { full: true }],
      ['leads-many-list', '/coach/leads', (page, size) => leadsAs(page, size, 'List')],
      ['leads-many-table', '/coach/leads', async (page, size) => { if (size < 1100) return 'skip'; await leadsAs(page, size, 'Table'); return null; }],
      ['leads-many-table-scrolled', '/coach/leads', async (page) => { await leadsAs(page, 1440, 'Table'); await page.evaluate(() => window.scrollTo(0, 450)); await settle(page, 300); }, { sizes: [1440], viewport: { width: 1440, height: 520 }, expects: ['table'] }],
    ],
  },
  {
    name: 'leads-associate', at: TUE, roles: ['associate'], seed: () => seedWithCrm({ accounts: true, network: false }),
    screens: [
      ['leads-closed', '/coach/leads', null, { expects: ['not-leads'] }],
      ['leads-closed-lead', `/coach/leads/${CRM.amy}`, null, { expects: ['not-leads'] }],
      ['leads-closed-menu', '/coach/leads/cold', async (page) => { await frameMenu(page); await settle(page, 600); }, { expects: ['not-leads'] }],
      ['leads-closed-search', '/coach', async (page) => { await openSearch(page); await page.keyboard.type('amy'); await settle(page, 400); }, { expects: ['not-leads'] }],
    ],
  },
  // Run 4, step 3: Automations, Boards, Settings' Email, Past clients' check-ins, Today's Keep in touch and an organisation's
  // account map, the owner's, device first (052 isn't on the test project). Then an associate, who sees only the board the
  // owner has shared, can't change it, and has no Automations.
  { name: 'crm', at: TUE, roles: ['owner'], seed: () => seedWithCrm({ accounts: true, network: false }), screens: CRM_SCREENS.filter(boardsShown) },
  // Run 8's 3 (the UI tester): keep in touch switched on, with Ben's 3-month check-in due today (as crm-flows' crm-keep), and
  // the "Catch up with Ben" to-do it adds on Today. The switch stays on, so the to-do screen comes second.
  {
    name: 'keep', at: TUE, roles: ['owner'],
    seed: () => { const rows = seedWithCrm({ accounts: true, network: false }); rows.client_check_ins = rows.client_check_ins.map((c) => (c.id === CRM.ciBen ? { ...c, due_on: '2026-11-17' } : c)); return rows; },
    screens: [
      ['automations-keep-on', '/coach/leads/automations', keepInTouchOn, { full: true }],
      ['today-catch-up', '/coach', async (page) => { await keepInTouchOn(page); await page.goto(`${APP}/coach`); await page.waitForSelector('.cc-app', { timeout: 20000 }); await settle(page, 1500); }, { full: true }],
    ],
  },
  {
    name: 'crm-associate', at: TUE, roles: ['associate'], seed: withSharedBoard,
    screens: [
      ['boards-shared', '/coach/boards', null, { expects: ['shared-board'] }],
      ['board-shared', `/coach/boards/${CRM.speaking}`, null, { full: true, expects: ['read-only'] }],
      ['board-shared-card', `/coach/boards/${CRM.speaking}`, async (page) => { await page.getByRole('button', { name: /CIPD Festival of Work/ }).first().click(); await settle(page, 600); }, { expects: ['panel'] }],
      ['board-not-shared', `/coach/boards/${CRM.partners}`, null, { expects: ['board-gone'] }],
      ['boards-shared-menu', '/coach', async (page) => { await frameMenu(page); await settle(page, 600); }, { expects: ['shared-board'] }],
      ['automations-closed', '/coach/leads/automations', null, { expects: ['not-leads'] }],
    ].filter(boardsShown),
  },
  // Run 4, step 4: Network, the owner's alone, device first (052 isn't on the test project): M11's twenty people, then 1,200
  // (the table's pages of 50 in its own box, the map's 150 with numbered spots); an associate who opens it lands on their own
  // Today and finds no Network in the menu or in search.
  { name: 'network', at: TUE, roles: ['owner'], network: 'seed', seed: withNetworkColumns, screens: NETWORK_SCREENS },
  {
    name: 'network-many', at: TUE, roles: ['owner'], network: 'many', seed: withNetworkColumns,
    screens: [
      ['net-many-actions', '/coach/network', null, { full: true, expects: ['net-many-actions', 'net-fold'] }],
      ['net-many-table', '/coach/network?tab=table', null, { expects: ['net-many-table', 'net-50'] }],
      ['net-many-table-more', '/coach/network?tab=table', async (page) => { await netOpen('Show 50 more')(page); await page.locator('.cc-net-box').evaluate((b) => { b.scrollTop = 900; b.scrollLeft = 300; }); await settle(page, 400); }, { expects: ['net-frozen', 'net-100'] }],
      ['net-many-map', '/coach/network?tab=map', null, { full: true, expects: ['net-many-map', 'net-styles-mixed', 'net-nearest'] }],
      ['net-many-spot', '/coach/network?tab=map', netDot(':has(.cc-net-num)'), { expects: ['panel', 'net-spot'] }],
      ['net-many-rebalance', '/coach/network?tab=map', async (page) => { await page.locator('.cc-net-show').getByRole('combobox').first().click(); await settle(page, 300); await page.getByRole('option', { name: 'Rebalance?', exact: true }).click(); await settle(page, 700); }, { full: true }],
      ['net-many-ready', '/coach/network', netOpen('Review them'), { expects: ['panel'] }],
    ],
  },
  {
    name: 'network-associate', at: TUE, roles: ['associate'], network: 'seed', seed: withNetworkColumns,
    screens: [
      ['net-closed', '/coach/network', null, { expects: ['not-network'] }],
      ['net-closed-person', `/coach/network?tab=table&person=${CRM.david}`, null, { expects: ['not-network'] }],
      ['net-closed-menu', '/coach/network?tab=map', async (page) => { await frameMenu(page); await settle(page, 600); }, { expects: ['not-network'] }],
      ['net-closed-search', '/coach', async (page) => { await openSearch(page); await page.keyboard.type('sofia'); await settle(page, 900); }, { expects: ['not-network'] }],
    ],
  },
  { name: 'help', at: TUE, screens: [['help-hidden', '/coach/todos', null, { expects: ['help-flow'] }]] },
  {
    name: 'client', roles: ['client'], root: '.ui-root',
    screens: [
      ['coaching', '/coaching', null, { full: true }],
      ['coaching-add', '/coaching', async (page) => { await page.getByRole('button', { name: /^Add to my backlog: Book a 15-minute/ }).click(); await settle(page, 900); }, { expects: ['panel'] }],
      ['coaching-home', '/welcome', async (page) => { const line = page.locator('.ds-quiet-row').filter({ hasText: 'has sent something for you' }).first(); if (await line.count()) await line.scrollIntoViewIfNeeded(); }],
      // Run 3: the client's own sessions (with 051: book, move inside 24 hours, cancel; before it: one calm line).
      // B415 (cycle 34): Book a session opens the month and the day's times as answer boxes (Polish 1, the booking page's
      // .times); Move and Cancel show on a session only before the coach's cut-off (follow-up 17; coach-portal.md rule 59),
      // so where this stand-in's sessions offer neither those screens are skipped (fu17-booking.mjs holds the jobs).
      ['coaching-book', '/coaching', async (page) => { await page.getByRole('button', { name: 'Book a session', exact: true }).click(); await settle(page, 700); await page.locator('.ds-answer--box:visible').filter({ hasText: /^\d{1,2}:\d\d/ }).first().click(); await settle(page, 300); }, { full: true }],
      ['coaching-move-late', '/coaching', async (page) => { const b = page.getByRole('button', { name: /^Move the session/ }); if (!(await b.count())) return 'skip'; await b.first().click(); await settle(page, 700); return null; }, { full: true }],
      ['coaching-cancel', '/coaching', async (page) => { const b = page.getByRole('button', { name: /^Cancel the session/ }); if (!(await b.count())) return 'skip'; await b.last().click(); await settle(page, 400); return null; }, { full: true }],
      // Nearly last (B415, cycle 34): with nothing set up, what the client may book is remembered on the device, so Book a
      // session would be missing from every screen after it.
      ['coaching-nothing', '/coaching', null, { data: () => fromCoach({ nothing: true }) }],
      // Last: "not yet" is remembered on the device for an hour, so every screen after it would show the calm line.
      ['coaching-not-yet', '/coaching', null, { full: true, data: () => ({ ...fromCoach(), sessions: undefined }) }],
    ],
  },
];

// The booking pages outside the portal (run 3, step 4), signed out: 051's functions are answered by book-standin.mjs from M11's
// seeded week, on M11's own Tuesday. Nothing reaches the test project, and no email is asked for that would send.
// Polish 1 (Stage A): the time zone is one line with "Edit the time zone", which opens the drop-down.
const zoneOpen = async (page) => { const l = page.getByRole('button', { name: 'Edit the time zone' }); if (await l.count()) { await l.first().click(); await settle(page, 300); } };
// B415 (cycle 34): the booking page asks the time, then Continue (Polish 1, Stage A: the example's one main button, the
// month and the day's times above it), then who they are, as Calendly does.
const continueToForm = async (page) => { await page.locator('.cc-book-go').first().click(); await settle(page, 500); };
const bookAt = async (page) => { await zoneOpen(page); await pick(page, 'Your time zone', 'New York'); await settle(page, 300); };
GROUPS.push({
  name: 'public', roles: ['signed-out'], root: '.ui-root', at: TUE,
  screens: [
    ['bpage', `/book/${CAL.chemKey}`, bookAt],
    ['bpage-time', `/book/${CAL.chemKey}`, async (page) => { await bookAt(page); await page.locator('.cc-book-time').nth(1).click(); await settle(page, 500); }, { full: true }],
    ['bpage-needs', `/book/${CAL.chemKey}`, async (page) => { await bookAt(page); await page.locator('.cc-book-time').first().click(); await settle(page, 300); await continueToForm(page); await page.locator('.cc-book-go').last().click(); await settle(page, 300); }, { full: true }],
    ['bpage2', `/book/${CAL.chemKey}`, async (page) => { await bookAt(page); await press(page, 'Show my calendar'); await settle(page, 500); }, { full: true }],
    ['bpage-booked', `/book/${CAL.chemKey}`, async (page) => { await bookAt(page); await page.locator('.cc-book-time').first().click(); await settle(page, 300); await continueToForm(page); await page.getByLabel('Your name').fill('Grace Liu'); await page.getByLabel('Your email').fill('grace@example.invalid'); await page.getByLabel('What would you like from the call?').fill('To think through a new role.'); await page.locator('.cc-book-go').last().click(); await settle(page, 900); }, { full: true }],
    // Somewhere the coach's open times are early: only 07:00 to 20:00 the visitor's time shows until they ask for the rest.
    ['bpage-early', `/book/${CAL.chemKey}`, async (page) => { await zoneOpen(page); await pick(page, 'Your time zone', 'Los Angeles'); await settle(page, 400); }, { expects: ['early'] }],
    ['bpage-connection', `/book/${CAL.connKey}`, null],
    ['bpage-link', `/book/link/${CAL.linkDanaKey}`, null],
    ['bpage-nobody', '/book/00000000-0000-4000-8000-00000000dead', null],
    // A link that has been used, one that ran out, one its coach closed, and a page switched off.
    ['bpage-link-used', `/book/link/${CAL.linkPaulKey}`, null, { tweak: (store) => { Object.assign(store.rows.coach_booking_links.find((l) => l.id === CAL.linkPaul), { used_at: new Date(TUE.getTime() - 3600000).toISOString() }); } }],
    ['bpage-link-expired', `/book/link/${CAL.linkPaulKey}`, null, { tweak: (store) => { Object.assign(store.rows.coach_booking_links.find((l) => l.id === CAL.linkPaul), { expires_on: '2026-11-10' }); } }],
    ['bpage-link-closed', `/book/link/${CAL.linkPaulKey}`, null, { tweak: (store) => { Object.assign(store.rows.coach_booking_links.find((l) => l.id === CAL.linkPaul), { revoked_at: new Date(TUE.getTime() - 3600000).toISOString() }); } }],
    ['bpage-closed', `/book/${CAL.connKey}`, null, { tweak: (store) => { Object.assign(store.rows.coach_call_types.find((t) => t.id === CAL.conn), { active: false }); } }],
    ['bpage-not-yet', `/book/${CAL.chemKey}`, null, { there: false }],
    ['bmine', `/book/mine/${CAL.bookNadiaKey}`, null],
    ['bmine-move', `/book/mine/${CAL.bookNadiaKey}`, async (page) => { await press(page, 'Move it'); await settle(page, 700); }, { full: true }],
    ['bmine-cancel', `/book/mine/${CAL.bookNadiaKey}`, async (page) => { await press(page, 'Cancel it'); await settle(page, 300); }],
    ['bmine-not-yet', `/book/mine/${CAL.bookNadiaKey}`, null, { there: false }],
    ['poll-vote', `/poll/${CAL.pollMiaKey}`, null],
    ['poll-closed', `/poll/${CAL.pollMiaKey}`, null, { tweak: (store) => { Object.assign(store.rows.coach_polls.find((p) => p.id === CAL.poll), { status: 'cancelled' }); } }],
    ['poll-not-yet', `/poll/${CAL.pollMiaKey}`, null, { there: false }],
  ],
});

// The sign-in pages, signed out: the coach header's rule for the body must change nothing on them.
GROUPS.push({ name: 'signin', roles: ['signed-out'], root: '.ui-root', screens: [['sign-in', '/auth/login'], ['coach-sign-in', '/coach/sign-in'],
  // Run 6 (item 13): Coach sign in after the server ended the sign-in (the owner's reset), with M26's reason, as ProtectedLayout
  // sends it (the router's state, kept by the browser's history across the reload).
  ['coach-sign-in-reset', '/coach/sign-in', async (page) => { await page.evaluate(() => { window.history.replaceState({ usr: { fromDirect: true, message: ['You’ve been signed out, because your authenticator was reset.', 'Sign in again to set it up.'] }, key: 'reset', idx: 0 }, ''); }); await page.reload(); await page.waitForSelector('.ui-root'); await settle(page, 900); }]] });

const optionsOf = (opt) => (typeof opt === 'string' ? { roles: [opt] } : opt || {});
const fulfil = (body) => (route) => (route.request().method() === 'GET' ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }) : route.fallback());

/** Opens a group's page for one role, size and mode: signed in, standing in, its clock pinned and its seed on the device. */
async function openGroup(browser, group, { role, size, theme, reducedMotion }) {
  const errors = [];
  if (group.name === 'client') {
    const ctx = await clientContext(browser, { size, theme, reducedMotion });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 240)));
    const held = { data: fromCoach() };
    // The stand-in reads whatever the screen asked for (held.data is swapped by a screen's `data`).
    const proxy = new Proxy({}, { get: (_, k) => held.data[k], set: (_, k, v) => { held.data[k] = v; return true; } });
    const stood = await clientStandIn(page, proxy);
    await page.goto(`${APP}/coaching`);
    await page.waitForSelector('.ui-root', { timeout: 20000 });
    await page.evaluate((t) => localStorage.setItem('clarity-colour-mode', t), theme);
    await clearCoaching(page);
    return {
      page, errors, held, wait: '.ui-root',
      close: async () => {
        const stray = stood.blocked.filter((b) => !/person_settings/.test(b));
        const problems = [...new Set(errors)].map((e) => `client ${size} ${theme}: ${e}`);
        if (stray.length) problems.push(`client ${size} ${theme}: a write left the page (stopped): ${[...new Set(stray)].slice(0, 4).join('; ')}`);
        await clearCoaching(page, { after: true });
        await ctx.close();
        return problems;
      },
    };
  }
  if (group.name === 'public') {
    // Nobody is signed in: 051's functions are answered from a database made here, and anything else is stopped and listed.
    seedClock(group.at || null);
    const ctx = await browser.newContext({ viewport: SIZES[size], colorScheme: theme, serviceWorkers: 'block', reducedMotion, hasTouch: size === 400 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 240)));
    if (group.at) await page.clock.setFixedTime(group.at);
    const held = { store: null };
    const stopped = [];
    const fresh = (there = true) => { held.store = Object.assign(held.store || {}, bookStore(seedWithCal({ accounts: true }), { now: () => group.at || new Date() }), { there, blocked: stopped }); return held.store; };
    await guestStandIn(page, fresh());
    return {
      page, errors, wait: '.ui-root', fresh,
      close: async () => { const stray = held.store.blocked || []; await ctx.close(); return [...new Set(errors)].map((e) => `signed out ${size} ${theme}: ${e}`).concat(stray.length ? [`signed out ${size} ${theme}: a write left the page (stopped): ${[...new Set(stray)].slice(0, 4).join('; ')}`] : []); },
    };
  }
  if (group.name === 'signin') {
    // Nobody is signed in, nothing is typed, and no request but a read leaves the page.
    const ctx = await browser.newContext({ viewport: SIZES[size], colorScheme: theme, serviceWorkers: 'block', reducedMotion, hasTouch: size === 400 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 240)));
    await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"sent":false}' }));
    await page.route('**/rest/v1/**', (route) => (['GET', 'HEAD'].includes(route.request().method()) ? route.fallback() : route.fulfill({ status: 200, contentType: 'application/json', body: 'null' })));
    return { page, errors, wait: '.ui-root', close: async () => { await ctx.close(); return [...new Set(errors)].map((e) => `signed out ${size} ${theme}: ${e}`); } };
  }
  const ctx = await coachContext(browser, { size, theme, reducedMotion });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 240)));
  const device = group.name !== 'run1';
  const there = !device && role === 'owner';
  seedClock(group.at || null);
  if (group.at) await page.clock.setFixedTime(group.at);
  const store = await standIn(page, { role, db: there ? 'there' : 'none', rows: there ? seedRows() : {}, admin: there ? ADMIN_ROWS() : [] });
  if (device) {
    const user = (route) => (new URL(route.request().url()).searchParams.get('user_id') || '').replace(/^(eq\.|in\.\(|\))/g, '').replace(/\)$/, '');
    // The portal's own questions on sign-in are answered with nothing, so none is stopped mid-way and none reaches the database.
    await page.route('**/rest/v1/rpc/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }));
    if (group.shares === 'sessions') {
      await page.route('**/rest/v1/peak_moments*', (route) => fulfil(user(route).includes(SES.samUser) ? SHARED.moments(SES.samUser) : [])(route));
      await page.route('**/rest/v1/session_prep*', (route) => fulfil(user(route) === SES.samUser ? SHARED.prep() : null)(route));
      await page.route('**/rest/v1/week_scores*', (route) => fulfil(user(route) === SES.samUser ? SHARED.weekScores() : [])(route));
      await page.route('**/rest/v1/peak_reviews*', (route) => fulfil(user(route) === SES.samUser ? SHARED.reviews() : [])(route));
      await page.route('**/rest/v1/checkins*', (route) => fulfil(user(route) === SES.priyaUser ? SHARED.checkins() : [])(route));
    } else await page.route('**/rest/v1/peak_moments*', fulfil(PRESSURE.moments()));
    // The access codes' table (026): a stand-in that keeps what it is given, so nothing reaches the test project.
    const codes = [];
    await page.route('**/rest/v1/organisation_access_codes*', (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const org = (url.searchParams.get('organisation_id') || '').replace('eq.', '');
      const answer = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (req.method() === 'GET') return answer(codes.filter((r) => r.organisation_id === org && !r.switched_off_at).map((r) => ({ id: r.id })));
      if (req.method() === 'POST') { codes.push({ switched_off_at: null, ...req.postDataJSON() }); return answer([], 201); }
      if (req.method() === 'PATCH') { const not = (url.searchParams.get('id') || '').replace('neq.', ''); for (const r of codes) if (r.organisation_id === org && !r.switched_off_at && r.id !== not) Object.assign(r, req.postDataJSON()); return answer([]); }
      return route.abort();
    });
    if (group.init) await page.addInitScript(group.init);
  }
  await page.goto(`${APP}/coach`);
  await page.waitForSelector('.cc-app', { timeout: 20000 });
  const me = await accountId(page);
  await page.evaluate((t) => localStorage.setItem('clarity-colour-mode', t), theme);
  await clearDevice(page, me);
  if (device) {
    const rows = (group.cal ? seedWithCal : seedWithDay)({ accounts: true, ...(typeof group.seed === 'object' && group.seed ? group.seed : {}) });
    await seedDevice(page, me, typeof group.seed === 'function' ? group.seed(rows) : rows);
    // Network's people are never among the store's rows: they are kept apart on the device (M11's twenty, or 1,200).
    if (group.network) await seedNetworkDevice(page, me, networkDeviceSeed(group.network === 'many' ? manyNetwork(1200) : null));
  } else if (!there) await seedDevice(page, me, seedRows());
  return {
    page, errors, store, me, wait: '.cc-app',
    close: async () => {
      const problems = [...new Set(errors)].map((e) => `${role} ${size} ${theme}: ${e}`);
      const blocked = device ? store.calls.filter((c) => c.startsWith('blocked')) : [];
      if (blocked.length) problems.push(`${role} ${size} ${theme}, ${group.name}: a write left the page (stopped): ${[...new Set(blocked)].slice(0, 4).join('; ')}`);
      await clearDevice(page, me);
      await ctx.close();
      return problems;
    },
  };
}

/**
 * Opens every screen and hands it to `visit(page, { name, role, size, theme, group, run, root, expects, full })`.
 * ONLY (a pattern on the screen's name), GROUPS (names), SIZES, MODES and ROLES narrow it.
 * `twice`: every screen is opened at twice the standard text size.
 * Resolves the problems met on the way (a screen that didn't open, a page error, a write that was stopped).
 */
export async function walk(visit, { reducedMotion = 'reduce', twice = false, groups = null } = {}) {
  const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
  const wanted = process.env.GROUPS ? process.env.GROUPS.split(',') : groups;
  const sizes = (process.env.SIZES || '1440,768,400').split(',').map(Number);
  const modes = (process.env.MODES || 'dark,light').split(',');
  const roles = (process.env.ROLES || 'owner,associate,client,signed-out').split(',');
  const browser = await chromium.launch();
  const problems = [];
  try {
    for (const role of roles) {
      for (const size of sizes) {
        for (const theme of modes) {
          for (const group of GROUPS) {
            if (wanted && !wanted.includes(group.name)) continue;
            if (!(group.roles || ['owner', 'associate']).includes(role)) continue;
            const screens = group.screens.filter(([name, , , opt]) => {
              const o = optionsOf(opt);
              return (!only || only.test(name)) && (!o.roles || o.roles.includes(role)) && (!o.sizes || o.sizes.includes(size));
            });
            if (!screens.length) continue;
            const t = await openGroup(browser, group, { role, size, theme, reducedMotion });
            for (const [name, path, act, opt] of screens) {
              const o = optionsOf(opt);
              if (o.data && t.held) t.held.data = o.data(); else if (t.held) t.held.data = fromCoach();
              if (t.fresh) { const s = t.fresh(o.there !== false); if (o.tweak) o.tweak(s); } // each public screen starts from the seed again (a booking made on one never shows on the next)
              await t.page.setViewportSize(o.viewport || SIZES[size]);
              try {
                await t.page.goto(`${APP}${path}`);
                await t.page.waitForSelector(t.wait, { timeout: 20000 });
                if (twice) await t.page.addStyleTag({ content: 'html{font-size:32px !important}' });
                await settle(t.page, group.name === 'run1' ? 900 : 1200);
              } catch (e) { t.errors.push(`${name}: ${String(e).split('\n')[0].slice(0, 200)}`); continue; }
              let skipped = null;
              try { if (act) skipped = await act(t.page, size); } catch (e) { t.errors.push(`${name}: ${String(e).split('\n')[0].slice(0, 200)}`); }
              if (skipped === 'skip') continue;
              // A screen that opened another address on its way has lost the larger text: it is set again.
              if (twice && !(await t.page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize) >= 31))) { await t.page.addStyleTag({ content: 'html{font-size:32px !important}' }); await settle(t.page, 500); }
              await visit(t.page, { name, role, size, theme, group: group.name, run: group.name === 'run1' ? 1 : 2, root: group.root || '.cc-app', expects: o.expects || [], full: Boolean(o.full), day: o.day || null });
            }
            problems.push(...await t.close());
          }
        }
      }
    }
  } finally {
    await browser.close();
    seedClock(null);
  }
  return problems;
}

/**
 * A picture of the screen as it stands. A panel is pictured as the screen
 * shows it. A long page (`full`) is pictured whole by making the window as
 * tall as the page for a moment, so the header stays at the top and a
 * bottom bar at the foot, where they are on a real screen.
 */
export async function picture(page, path, full = false) {
  const panel = await page.evaluate(() => [...document.querySelectorAll('[role=dialog], [aria-modal=true]')].some((d) => d.getBoundingClientRect().width > 0));
  if (!full || panel) { await page.screenshot({ path }); return; }
  const was = page.viewportSize();
  const at = await page.evaluate(() => { const y = window.scrollY; window.scrollTo({ top: 0, behavior: 'instant' }); return y; });
  const high = await page.evaluate(() => document.documentElement.scrollHeight);
  if (high > was.height) { await page.setViewportSize({ width: was.width, height: Math.min(high, 9000) }); await settle(page, 250); }
  await page.screenshot({ path });
  if (high > was.height) { await page.setViewportSize(was); await settle(page, 250); }
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), at);
  await steady(page);
}

/**
 * Waits until the screen stands still: its fonts loaded, and the scroll, the page's height and every chevron's place the
 * same for 4 frames running (at most 180 frames). A check that reads pixels (the chevrons' centring) reads the screen as
 * it stands; read while a window just made smaller was still laying out, a client page's "Clients" chevron was read 1.5px
 * off on one run in several (run 8's functionality tester).
 */
export async function steady(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const frame = () => new Promise((r) => { requestAnimationFrame(() => r()); });
    const look = () => JSON.stringify([window.scrollY, document.documentElement.scrollHeight,
      ...[...document.querySelectorAll('.ds-chevron, .ui-back-link')].slice(0, 40).map((e) => { const b = e.getBoundingClientRect(); return [b.top, b.left, b.height]; })]);
    // Counted in frames, not by the clock: the page's clock is pinned.
    let last = look();
    let same = 0;
    for (let n = 0; same < 4 && n < 180; n += 1) {
      await frame();
      const now = look();
      same = now === last ? same + 1 : 0;
      last = now;
    }
  });
}

/** Opens one screen by its name on a page already signed in and standing in (for the M11 comparison). */
export async function openScreen(page, name, size = 1440) {
  const screen = GROUPS.flatMap((g) => g.screens).find(([n]) => n === name);
  if (!screen) throw new Error(`No screen called ${name}`);
  const [, path, act] = screen;
  await page.goto(`${APP}${path}`);
  await page.waitForSelector('.cc-app', { timeout: 20000 });
  await settle(page, 900);
  if (act) await act(page, size);
}

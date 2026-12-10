// Screen driver: book, move and cancel a coaching session, as `next` draws it (8b38a746): the client page's "Book a
// coaching session" opens Book a call (unchanged from main: who, kind, where, how long, when); moving is a drag on the
// Calendar's week then "Move and tell …" (cycle 6; B484), or where the week can't show it the session's time in its panel
// (the day and Starts, Save); cancelling is follow-up 15's "Cancel the
// session" in the session panel's foot, then "Cancel and tell …" or "Cancel without telling" (B484, cycle 37). What the client is told is follow-up 15's
// server work (095's outbox, api/_sessionNotices.js), run here against the stand-in by notices.mjs.
import { esc, instantIn, wallIn, until, addDaysKey } from '../../lib/util.mjs';
import { pickFrom } from './add.mjs';
import { tellNow } from './notices.mjs';
import { BEST, bestSteps, googleMonthPresses } from '../../benchmarks.mjs';
import { randomUUID } from 'node:crypto';
import { ANON_KEY, signJwt } from '../../../scale/local-keys.mjs';

/** T4: the one time picker (TimePick) takes a typed time on Enter, as Google Calendar's time box. */
const typeTime = async (box, value) => { await box.fill(value); await box.press('Enter'); };

// SC6 (cycle 5): a Discovery call and a group session are Book a call's own kinds too, as Calendly's event types.
const KIND = { coaching: 'Coaching session', review: 'Review', three_way: 'Three-way meeting', discovery: 'Discovery call', group: 'Group session' };
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayLabel = (key) => { const d = new Date(`${key}T12:00:00Z`); return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };

/** The Google stand-in's calendar on this device: { events, sent }. */
async function googleOf(page, coachId) {
  return page.evaluate((k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }, `clarity-cache:${coachId}:coach-standin-google`);
}

/** Picks a day in an open month grid, stepping on by month: one step a month, one for the day. */
export async function pickDay(page, scope, key, rec) {
  // The date picker's own grid (CalendarPopover: days named "9 December 2026"), never the calendar page behind it.
  const d = new Date(`${key}T12:00:00Z`);
  const name = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  await page.locator('.ds-cal-grid').last().waitFor({ timeout: 4000 }).catch(() => {});
  for (let i = 0; i < 14; i += 1) {
    const day = page.locator(`.ds-cal-grid button[aria-label^="${name}"]`).last();
    if (await day.count()) { await day.click(); rec.step('picked the day'); return true; }
    const nextMonth = page.locator('button.ds-cal-nav[aria-label="Next month"]').last();
    if (!(await nextMonth.count())) return false;
    await nextMonth.click(); rec.step('next month');
  }
  void scope; void dayLabel;
  return false;
}

/**
 * Picks a day in Book a call's own month (cycle 6, FreeMonth): the month by its arrows (one press a month) or, two months
 * or more away, by its name and then the month (2 presses, as a person would), then the day, which is pickable only when
 * it has a free time. False when the day is greyed.
 */
export async function pickFreeDay(page, scope, key, rec) {
  const box = scope.locator('.ds-freemonth').last();
  await box.waitFor({ timeout: 15000 });
  // C5-7: its days are pickable only once the calendar's busy times are in.
  await scope.locator('[data-known="true"]').last().waitFor({ timeout: 20000 }).catch(() => {});
  const want = `${key.slice(0, 7)}-01`;
  const shown = async () => {
    const words = (await box.locator('.ds-freemonth-title').getAttribute('aria-label')) || '';
    const [name, year] = words.split('.')[0].split(' ');
    return `${year}-${String(MONTHS.indexOf(name) + 1).padStart(2, '0')}-01`;
  };
  const gap = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
  const n = gap(await shown(), want);
  if (Math.abs(n) === 1) { await box.getByRole('button', { name: n > 0 ? 'Next month' : 'Previous month' }).click(); rec.step(n > 0 ? 'next month' : 'previous month'); }
  else if (n !== 0) {
    await box.locator('.ds-freemonth-title').click(); rec.step('opened the months');
    const [y, m] = want.split('-').map(Number);
    await box.getByRole('button', { name: new RegExp(`^${MONTHS[m - 1]} ${y}`) }).click(); rec.step('picked the month');
  }
  await scope.locator('[data-known="true"]').last().waitFor({ timeout: 20000 }).catch(() => {});
  const d = new Date(`${key}T12:00:00Z`);
  const label = `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  const day = box.locator(`.ds-cal button.ds-cal-day[aria-label^="${label}"]`).first();
  if (!(await day.count()) || (await day.isDisabled())) {
    // What the month showed, so a greyed day can be told from a missing one (B404).
    const title = await box.locator('.ds-freemonth-title').getAttribute('aria-label').catch(() => '');
    const days = await box.locator('.ds-cal button.ds-cal-day').evaluateAll((els) => els.slice(0, 20).map((e) => `${e.getAttribute('aria-label')}${e.disabled ? ' (off)' : ''}`)).catch(() => []);
    rec.note('dayNotPickable', { want: label, title, days: days.join('; ').slice(0, 600) });
    return false;
  }
  await day.click(); rec.step('picked the day');
  return true;
}

/** How many calls the coach already has on a day of their own (London): what the day's call limit counts. */
async function callsOnDay(rest, coachUserOrId, day) {
  const from = instantIn(day, '00:00', 'Europe/London').toISOString();
  const to = instantIn(addDaysKey(day, 1), '00:00', 'Europe/London').toISOString();
  // As the portal counts them (calendar.js's busySpans): call items, and sessions with no item that are held or still to
  // come. The invoicing set's held sessions sit early today on the same coach, so they count too.
  const range = `starts_at=gte.${encodeURIComponent(from)}&starts_at=lt.${encodeURIComponent(to)}`;
  const items = await rest.get(`coach_cal_items?${range}&kind=in.(client_call,chemistry,connection)&select=id,session_id,busy`).catch(() => []);
  const sessions = await rest.get(`coach_sessions?${range}&select=id,outcome`).catch(() => []);
  const linked = new Set((items || []).map((i) => i.session_id).filter(Boolean));
  void coachUserOrId;
  return (items || []).filter((i) => i.busy !== false).length + (sessions || []).filter((x) => !linked.has(x.id) && (!x.outcome || x.outcome === 'held')).length;
}

/** The day and time the scenario wants, in the client's zone, and the same instant on the coach's clock (London). */
export function wantedTime(s, today) {
  const v = s.values;
  const zone = s.facts.place.zone;
  const ahead = { under_24h: 1, next_day: 1, next_week: 7, next_month: 30 }[v.notice] ?? 6;
  let day = addDaysKey(today, ahead);
  // Across the clocks changing: the next UK change (28 Mar 2027) or the client's own (the US 14 Mar, the southern 4 Apr).
  if (v.clocks === 'crosses_uk_change' || v.dates === 'across_clock_change') day = '2027-03-30';
  if (v.clocks === 'crosses_client_change') day = zone.startsWith('America/') ? '2027-03-16' : zone.startsWith('Australia/') || zone.startsWith('Pacific/') ? '2027-04-06' : '2027-03-30';
  // A Canadian client's holiday is Canada's (Good Friday), never the US's Martin Luther King Jr. Day (C5-8: four of the
  // five "holiday not said" scenarios were Toronto on 18 January, which isn't a holiday in Canada).
  const canada = /^America\/(Toronto|Vancouver|Montreal|Edmonton|Winnipeg|Halifax|St_Johns|Regina)$/.test(zone);
  const holidays = { 'America/': canada ? '2027-03-26' : '2027-01-18', 'Australia/': '2027-01-26', 'Pacific/': '2027-02-08', 'Asia/Kolkata': '2027-01-26', 'Asia/Dubai': '2027-12-02', 'Europe/': '2026-12-28' };
  if (v.holiday === 'client_holiday') day = Object.entries(holidays).find(([k]) => zone.startsWith(k))?.[1] || '2026-12-28';
  // A weekday, and an hour inside both days: the coach's 09:00 to 17:00 and the client's 08:00 to 20:00, where they meet.
  for (let i = 0; i < 7 && [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay()); i += 1) day = addDaysKey(day, 1);
  for (const hour of [10, 11, 9, 12, 13, 14, 15, 16, 8, 17, 18, 19]) {
    const at = instantIn(day, `${String(hour).padStart(2, '0')}:00`, zone);
    const coachHour = wallIn(at, 'Europe/London').hour;
    if (coachHour >= 9 && coachHour <= 16) return { day: wallIn(at, 'Europe/London').date, at, clientTime: wallIn(at, zone).time, coachTime: wallIn(at, 'Europe/London').time };
  }
  // No hour in common (Wellington, Perth): the client's 08:00, outside the coach's day.
  const at = instantIn(day, '08:00', zone);
  return { day: wallIn(at, 'Europe/London').date, at, clientTime: '08:00', coachTime: wallIn(at, 'Europe/London').time, outside: true };
}

export async function book({ page, s, rec, app, rest, state, coachId, api }) {
  const v = s.values;
  const f = s.facts;
  if (!state.clientId) throw new Error("no client");
  state.rest = rest;
  state.api = api;
  state.partStarted = Date.now();
  state.itemId = null;
  const length = v.length === 'varying' ? '60' : v.length || '60';
  const mode = v.mode || 'zoom';
  const kind = v.kind || 'coaching';
  // A clash the scenario asks for is in place before the page loads (the calendar reads busy times as it opens).
  const today0 = wallIn(new Date(), 'Europe/London').date;
  // B404: a day the shared coach has already filled (its 5 calls, from other scenarios) is moved past before anything is
  // set up, so the scenario's own clash sits on the day it books.
  let planned = null;
  if (s.job !== 'addClient') {
    planned = wantedTime(s, today0);
    const full = await callsOnDay(rest, null, planned.day);
    if (full >= 5) {
      const was = planned.day;
      let next = addDaysKey(was, 1);
      while ([0, 6].includes(new Date(`${next}T12:00:00Z`).getUTCDay()) || (await callsOnDay(rest, null, next)) >= 5) next = addDaysKey(next, 1);
      const at = instantIn(next, planned.coachTime, 'Europe/London');
      planned = { ...planned, day: next, at, clientTime: wallIn(at, f.place.zone).time };
      rec.note('dayFull', `${was} already held ${full} calls from other scenarios on the shared coach, so ${next}`);
    }
  }
  if (s.job !== 'addClient' && v.clash && v.clash !== 'none') await clashAt(s, state, planned, api);
  await page.goto(`${app}/coach/clients/${state.clientId}`);
  await page.getByText('Book a coaching session').first().click(); rec.step('Book a coaching session');
  const dlg = page.getByRole('dialog', { name: 'Book a call' });
  await dlg.waitFor();
  if (kind !== 'coaching') {
    // Cycle 6: the six kinds are answer boxes (one tap, as Calendly's event types), no longer a drop-down.
    const box = KIND[kind] ? dlg.getByRole('radiogroup', { name: /What kind of session/ }).getByRole('radio', { name: KIND[kind], exact: true }) : null;
    if (box && await box.count()) { await box.click(); rec.step(`picked ${KIND[kind]}`); } else if (KIND[kind]) await pickFrom(page, dlg, 'What kind of session?', KIND[kind], rec);
    else rec.workaround(`no-${kind.replace('_', '-')}-kind`, `${kind}: Book a call offers ${Object.values(KIND).join(', ')} and Session`);
  }
  if (kind === 'three_way' || kind === 'group') {
    const box = dlg.locator('textarea').first();
    if (await box.count()) { await box.fill(`Pat Thistlewood pat.s${f.n}@example.com`); rec.step('typed who else is invited'); }
  }
  // Where: the one-box "Where?" (NEXT.md 9 Dec 18:22; Google Calendar's Location). The engagement's place is in it
  // already (item 61); otherwise the place or the number is typed once into the box (one step, as Google's Location),
  // and a place used before or Zoom is picked from what it offers.
  const whereBox = dlg.getByRole('combobox', { name: 'Where?' });
  const shownWhere = async () => (await whereBox.inputValue().catch(() => '')) || '';
  if (!(await whereBox.count())) rec.workaround('no-one-box-where', 'Where? is not the one box');
  else if (mode === 'in_person') {
    if (!/Saltash Rowing Club boathouse/.test(await shownWhere())) { await whereBox.fill('Saltash Rowing Club boathouse'); await whereBox.blur(); rec.step('typed where'); }
  } else if (mode === 'phone') {
    if (!/^By phone/.test(await shownWhere())) { await whereBox.fill(f.person.mobile || '+447700900123'); await whereBox.blur(); rec.step('typed their number'); }
  } else if ((await shownWhere()) !== 'Zoom') {
    await whereBox.click(); rec.step('opened where');
    await dlg.getByRole('option', { name: /^Zoom/ }).click(); rec.step('Zoom');
  }
  const lengthRadio = dlg.getByRole('radio', { name: `${length} minutes` });
  if (await lengthRadio.count()) {
    if ((await lengthRadio.getAttribute('aria-checked')) !== 'true') { await lengthRadio.click(); rec.step('how long'); }
  } else if (new RegExp(`^${length} minutes`).test(((await dlg.locator('[data-line="book-length"]').innerText().catch(() => '')) || '').trim())) {
    // B415 (cycle 34): with one length on the engagement, How long? says it (no one-part switch), so nothing is picked.
  } else rec.workaround('session-length-not-offered', `${length} minutes: How long? offers ${(await dlg.getByRole('radiogroup', { name: /How long/ }).getByRole('radio').allInnerTexts().catch(() => [])).join(', ') || '30, 60 and 90 minutes'}`);
  // One session, booked, moved and cancelled (a series is the calendar's own job, not this one).

  // When: the first suggested time (the Add client set), or the scenario's own day and time.
  let chosen = null;
  const today = wallIn(new Date(), 'Europe/London').date;
  if (s.job === 'addClient') {
    await dlg.getByRole('radio').filter({ hasText: /\d\d:\d\d/ }).first().waitFor({ timeout: 8000 });
    const first = dlg.getByRole('radio').filter({ hasText: /\d\d:\d\d/ }).first();
    chosen = { words: (await first.innerText()).replace(/\n+/g, ' · ') };
    await first.click(); rec.step('picked a suggested time');
  } else {
    const want = planned || wantedTime(s, today);
    chosen = { words: `${want.day} ${want.coachTime}`, want };
    // Google Calendar presses on by month to reach a later month's day too (NEXT.md 9 Dec 18:22): its own presses count.
    const months = googleMonthPresses(today, want.day);
    if (months) { rec.setBest(bestSteps('book', s) + BEST.book.month * months); rec.note('googleMonths', months); }
    // Cycle 6: the month sits under the suggestions (Calendly; no "Choose my own time" step), any month one tap from its
    // name, a day with no free time greyed.
    if (!(await pickFreeDay(page, dlg, want.day, rec))) {
      // B404 (cycle 32): every scenario books with the one coach, so on today and tomorrow, which most booking scenarios
      // ask for, the other workers' calls can fill the day's call limit (5, Settings › Booking limits) and the day is
      // rightly greyed (Calendly's daily limit; the five "day not pickable" of 10 Dec, 0046 and others). That is the
      // shared stand-in, never a finding: as with a time another worker took, the next weekday is taken and noted.
      const full = await callsOnDay(rest, state.coach?.id || coachId, want.day);
      if (full < 5) { rec.blocked('day-not-pickable', `${want.day} (${full} calls on it)`); await page.keyboard.press('Escape'); return; }
      // A clash the scenario set up sits on its own day, so a scenario with one is left unverified rather than moved.
      if (v.clash && v.clash !== 'none') { rec.blocked('day-full-shared-coach', `${want.day} already held ${full} calls from other scenarios`); await page.keyboard.press('Escape'); return; }
      let next = addDaysKey(want.day, 1);
      while ([0, 6].includes(new Date(`${next}T12:00:00Z`).getUTCDay())) next = addDaysKey(next, 1);
      rec.note('dayFull', `${want.day} already held ${full} calls from other scenarios on the shared coach, so ${next}`);
      const at = instantIn(next, want.coachTime, 'Europe/London');
      Object.assign(want, { day: next, at, clientTime: wallIn(at, f.place.zone).time });
      chosen.words = `${want.day} ${want.coachTime}`;
      if (!(await pickFreeDay(page, dlg, want.day, rec))) { rec.blocked('day-not-pickable', want.day); await page.keyboard.press('Escape'); return; }
    }
    // Only the day's free times are offered: a clash set up first (the coach's own session or a busy time from another
    // Google calendar) can't be picked, so the time typed is taken as the next free one.
    const starts = dlg.getByLabel('Starts', { exact: true });
    await typeTime(starts, want.coachTime); rec.step('typed the time');
    const took = await starts.getAttribute('data-time');
    if (took && took !== want.coachTime) {
      rec.note('clashAvoided', `${want.coachTime} isn't free, so the picker took ${took}`);
      const at = instantIn(want.day, took, 'Europe/London');
      chosen.words = `${want.day} ${took}`;
      state.want = { ...want, at, coachTime: took, clientTime: wallIn(at, f.place.zone).time, wantedAt: want.at };
    } else state.want = want;
  }
  // What is chosen as Book is pressed, read from the panel itself.
  await page.waitForTimeout(300);
  if (s.job === 'addClient') {
    const on = dlg.locator('[role="radio"][aria-checked="true"]').filter({ hasText: /\d\d:\d\d/ }).first();
    if (await on.count()) chosen.words = (await on.innerText()).replace(/\n+/g, ' · ');
  }
  rec.note('chosen', chosen.words);
  // The holiday line reads "That’s … in …." (Good Friday has neither "holiday" nor "Day" in it).
  const holidayLine = await dlg.innerText().then((t) => t.match(/[^\n]*(holiday|Day|That’s [^\n]+ in [^\n]+\.)[^\n]*/)?.[0] || null).catch(() => null);
  await page.waitForTimeout(300);
  await dlg.getByRole('button', { name: /^Book the call|^Book \d/ }).click(); rec.step('Book the call');
  let closed = await until(async () => !(await dlg.isVisible()), 5000);
  // A suggested time the panel then refuses (a day already full): said, and the next suggestion taken.
  // Every scenario shares one coach's calendar, so another worker may take a suggested time between the panel opening
  // and Book: never a finding, just the next suggestion.
  for (let i = 1; !closed && s.job === 'addClient' && i < 4; i += 1) {
    const problem = await dlg.locator('.cc-problem, [role="alert"]').first().innerText().catch(() => '');
    rec.note(`taken${i}`, `${chosen.words}: ${problem}`);
    const nextOne = dlg.getByRole('radio').filter({ hasText: /\d\d:\d\d/ }).nth(i);
    if (!(await nextOne.count())) break;
    chosen = { words: (await nextOne.innerText()).replace(/\n+/g, ' · ') };
    await nextOne.click(); rec.step('picked another suggested time');
    await page.waitForTimeout(300);
    await dlg.getByRole('button', { name: /^Book the call|^Book \d/ }).click(); rec.step('Book the call');
    closed = await until(async () => !(await dlg.isVisible()), 5000);
  }
  if (state.want && v.clash && v.clash !== 'none') {
    if (closed && !state.want.wantedAt) rec.wrong('clash-not-caught', `${state.want.coachTime} on ${state.want.day} clashes with ${v.clash === 'own_session' ? 'a session already there' : 'a busy time from Google'}, and was booked`);
    else rec.note('clashRefused', await dlg.locator('.cc-problem, [role="alert"]').first().innerText().catch(() => ''));
  }
  // The scenario's own time taken (a clash it set up, or another scenario's session on the shared calendar): the next
  // hours that day, as a coach would choose.
  for (let h = 1; !closed && state.want && h <= 4; h += 1) {
    const at = new Date(state.want.at.getTime() + 3600000);
    state.want = { ...state.want, at, coachTime: wallIn(at, 'Europe/London').time, clientTime: wallIn(at, f.place.zone).time };
    await typeTime(dlg.getByLabel('Starts', { exact: true }), state.want.coachTime); rec.step('typed another time');
    await page.waitForTimeout(450);
    await dlg.getByRole('button', { name: /^Book the call|^Book \d/ }).click(); rec.step('Book the call');
    closed = await until(async () => !(await dlg.isVisible()), 5000);
  }
  if (!closed) {
    const problem = await dlg.locator('.cc-problem, [role="alert"]').first().innerText().catch(() => '');
    state.bookRefused = problem;
    rec.blocked('no-free-time-found', problem || 'Book a call stayed open');
    await page.keyboard.press('Escape');
    return;
  }
  if (v.holiday === 'client_holiday' && !holidayLine) rec.workaround('client-holiday-not-said', `${chosen.words} is a public holiday where ${f.place.label} is`);

  // The session as kept, and what "Google" sent the client.
  let session = null;
  await until(async () => { [session] = await rest.get(`coach_sessions?profile_id=eq.${state.clientId}&order=created_at.desc&limit=1&select=*`); return Boolean(session); }, 6000);
  if (!session) { rec.wrong('session-not-saved', chosen.words); return; }
  state.session = session;
  const at = new Date(session.starts_at);
  if (Number(session.minutes) !== Number(length) && lengthRadio && (await lengthRadio.count())) rec.wrong('session-length-kept-wrong', `${length} minutes kept as ${session.minutes}`);
  if (state.want && Math.abs(at - state.want.at) > 60000) rec.wrong('session-at-the-wrong-time', `wanted ${state.want.clientTime} in ${f.place.zone} (${state.want.at.toISOString()}), kept ${session.starts_at}`);
  // The client's own time as the coach was shown it.
  const theirs = wallIn(at, f.place.zone).time;
  const [hh, mm] = theirs.split(':').map(Number);
  const twelve = `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}`;
  if (s.job === 'addClient' && f.place.zone !== 'Europe/London' && !/ for /.test(chosen.words)) rec.wrong('client-time-not-shown', `${chosen.words}: their time, ${theirs} in ${f.place.zone}, isn't shown`);
  else if (s.job === 'addClient' && f.place.zone !== 'Europe/London' && !chosen.words.includes(theirs) && !chosen.words.includes(twelve)) rec.wrong('client-time-shown-wrong', `${chosen.words}: their time is ${theirs} in ${f.place.zone}`);
  void coachId;
  await sentToClient({ s, rec, state, session, what: 'booked' });
}

const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
async function asService(api, table, row, { method = 'POST', query = '' } = {}) {
  const r = await fetch(`${api}/rest/v1/${table}${query}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: method === 'GET' ? undefined : JSON.stringify(row) });
  if (!r.ok) throw new Error(`stand-in ${table}: ${r.status} ${(await r.text()).slice(0, 120)}`);
  return (await r.json())[0];
}
// The coach's "Family" Google calendar, switched on for busy times: found or made once per stand-in, and shared by its
// workers (main's driver made it per worker, so a second worker's copy clashed with the first and the busy time it
// then wrote named no calendar, which 059's guard refuses: the baseline's 70 unverified bookings).
const busyCalendars = new Map();
function familyCalendar(api, coachId) {
  if (!busyCalendars.has(api)) {
    busyCalendars.set(api, (async () => {
      const q = `?coach_id=eq.${coachId}&google_id=eq.family.scenarios@group.calendar.example&select=*`;
      return (await asService(api, 'coach_google_calendars', null, { method: 'GET', query: q }))
        || asService(api, 'coach_google_calendars', { coach_id: coachId, google_id: 'family.scenarios@group.calendar.example', name: 'Family', busy_on: true });
    })().catch((e) => { busyCalendars.delete(api); throw e; }));
  }
  return busyCalendars.get(api);
}
/** Puts something in the coach's way at the wanted time, as the scenario asks: their own session, or Google busy. */
async function clashAt(s, state, want, api) {
  const coachId = state.coach?.id;
  const end = new Date(want.at.getTime() + 3600000).toISOString();
  if (s.values.clash === 'own_session') {
    await state.rest.post('coach_cal_items', { id: randomUUID(), coach_id: coachId, kind: 'own_time', calendar: 'work', title: 'Board prep', starts_at: want.at.toISOString(), ends_at: end, time_zone: 'Europe/London', busy: true });
    return;
  }
  // The server's sync writes another Google calendar's busy times (059); the stand-in's service key does the same here.
  const cal = await familyCalendar(api, coachId);
  await asService(api, 'coach_busy_times', { coach_id: coachId, calendar_id: cal.id, event_id: randomUUID(), title: 'School run', starts_at: want.at.toISOString(), ends_at: end });
}

/** "09:00" and "9:00 am": how a time may be written for the reader. */
const bothClocks = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return [hhmm, `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`, `${h % 12 || 12}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`]; };

/**
 * What reached the client (follow-up 15): the server's own run, told about this call's change, with Google, Zoom and
 * the email stood in (notices.mjs). Booked or moved: a Google invitation with the client as a guest at the session's
 * time with the join link, and one email of the portal's own with the time in the client's zone. Cancelled: the
 * cancellation email (and Google's cancellation).
 */
async function sentToClient({ s, rec, state, session, what }) {
  const f = s.facts;
  const email = String(f.person.email).toLowerCase();
  if (!state.itemId) { const [item] = await state.rest.get(`coach_cal_items?session_id=eq.${session.id}&select=id`); state.itemId = item?.id || null; }
  if (!state.itemId) { rec.wrong(`client-not-told-${what}`, `${what}: the session has no calendar item, so nothing can tell the client`); return; }
  const told = await tellNow({ api: state.api, coachId: state.coach.id, itemId: state.itemId, email, since: state.partStarted || 0 });
  const notice = [...told.notices].reverse().find((n) => n.what === what);
  const mail = told.emails.filter((m) => (what === 'cancelled' ? /cancelled/i.test(m.doc?.subject || '') : !/cancelled/i.test(m.doc?.subject || '')));
  rec.note(`${what}Told`, { notices: told.notices.map((n) => `${n.what}${n.tell ? '' : ' (quietly)'}${n.done_at ? '' : ' (waiting)'}: ${JSON.stringify(n.result || {})}`), emails: mail.map((m) => m.doc?.subject), invites: told.invites.length });
  if (!notice) { rec.wrong(`client-not-told-${what}`, `${what}: no notice was written for ${email} (095's outbox has ${told.notices.map((n) => n.what).join(', ') || 'nothing'})`); return; }
  if (!notice.tell) { rec.wrong(`client-not-told-${what}`, `${what}: the notice says not to tell the client`); return; }
  if (!mail.length) rec.note(`${what}Diagnosis`, { item: told.item, notices: told.notices });
  if (!mail.length) { rec.wrong(`client-not-told-${what}`, `${what}: no email reached ${email} (the server's run: ${JSON.stringify(notice.result || {}).slice(0, 160)})`); return; }
  if (mail.length > 1) rec.wrong(`client-told-${what}-twice`, `${mail.length} emails: ${mail.map((m) => m.doc?.subject).join(' / ')}`);
  if (what === 'cancelled') return;
  // The email says the time in the client's own zone.
  const theirs = wallIn(new Date(session.starts_at), f.place.zone).time;
  const words = JSON.stringify(mail[mail.length - 1].doc || {});
  if (!bothClocks(theirs).some((w) => words.includes(w))) rec.wrong('email-time-not-in-their-zone', `${what}: ${theirs} in ${f.place.zone} isn't in "${mail[mail.length - 1].doc?.subject}"`);
  // The Google invitation: the client a guest, at the session's time, with the join link.
  const event = told.invites.find((e) => Math.abs(eventStart(e) - new Date(session.starts_at)) < 60000);
  if (!event) { rec.wrong('no-calendar-invite', `${what}: no Google event at ${session.starts_at} has ${email} as a guest (${told.invites.map((e) => e.start?.dateTime).join(', ') || 'none'})`); return; }
  // The join link: the Zoom meeting's (the server's, or the one the calendar already had: the device's Zoom stand-in
  // writes zoom.example links), as the event's place or in its conference details.
  // A phone call (item 61) has no join link: its invite and email carry the number to call instead, and no Zoom is made.
  const mode = s.values.mode || 'zoom';
  if (mode === 'zoom' && !/^https:\/\//.test(event.location || '') && !/zoom/i.test(`${JSON.stringify(event.conferenceData || {})} ${event.description || ''}`)) rec.wrong('invite-without-a-join-link', `${what}: ${event.location || 'no location'}`);
  if (mode === 'phone' && (!/\+?\d[\d\s]{6,}/.test(event.location || '') || !/will call you on/.test(`${event.description || ''} ${words}`))) rec.wrong('phone-invite-without-the-number', `${what}: ${event.location || 'no location'}`);
  if (mode === 'phone' && (event.conferenceData || /zoom\.us/.test(event.location || ''))) rec.wrong('zoom-made-for-a-phone-call', `${what}: ${event.location}`);
  if (mode === 'in_person' && !/Saltash Rowing Club boathouse/.test(event.location || '')) rec.wrong('in-person-invite-without-the-place', `${what}: ${event.location || 'no location'}`);
}
/** An event's start as an instant: Google's dateTime is the wall clock in its own timeZone when it has no offset. */
function eventStart(e) {
  const dt = String(e?.start?.dateTime || '');
  if (/([+-]\d\d:\d\d|Z)$/.test(dt)) return new Date(dt);
  const [date, time] = dt.split('T');
  return date && time ? instantIn(date, time.slice(0, 5), e.start.timeZone || 'UTC') : new Date(0);
}

/** Where a minute of a day is on the week's grid: the column's middle, at that minute of the grid's own hours. */
const gridPoint = (page, day, minutes) => page.evaluate(([d, m]) => {
  const col = document.querySelector(`[data-cal-day="${d}"]`);
  if (!col) return null;
  const r = col.getBoundingClientRect();
  const cols = document.querySelectorAll('.cc-cal-times');
  const hours = cols[cols.length - 1].querySelectorAll('.cc-cal-hour');
  const from = Number(hours[0].textContent.trim().slice(0, 2)) * 60;
  const span = hours.length * 60;
  if (m < from || m > from + span - 15) return null;
  return { x: r.left + r.width / 2, y: r.top + ((m - from) / span) * r.height };
}, [day, minutes]);

/**
 * Moving on the Calendar is a drag, then "Move and tell …" in the ask (B484): 2 steps, as Google Calendar's drag
 * then Send (NEXT.md 8 Dec 08:35, answer 3). Returns false when the week can't show the drag (the new day or hour isn't
 * on the grid), so the panel's path is taken instead.
 */
async function dragMove({ page, app, rec, state, old, to }) {
  const coachOld = wallIn(old, 'Europe/London');
  const coachTo = wallIn(to, 'Europe/London');
  if (!state.itemId) { const [item] = await state.rest.get(`coach_cal_items?session_id=eq.${state.session.id}&select=id`); state.itemId = item?.id || null; }
  if (!state.itemId) return false;
  await page.goto(`${app}/coach/calendar?view=week&day=${coachOld.date}`);
  const tile = page.locator(`[data-cal-key="${state.itemId}"]`).first();
  if (!(await tile.waitFor({ timeout: 10000 }).then(() => true, () => false))) return false;
  await page.waitForTimeout(400);
  await tile.scrollIntoViewIfNeeded();
  const mins = (w) => w.hour * 60 + w.minute;
  // B404 (cycle 32, booking-0236: a 2-hour session at 11:00 moved to 13:00 landed at 14:45): the drop point was below the
  // window, so the calendar scrolled itself while the mouse was held and the drop landed 1¾ hours later. A person sees
  // both times before they drag: the grid is scrolled (never a step) until the session and where it goes are both well
  // inside the window, and the move's question is read before it is answered.
  const vh = page.viewportSize()?.height || 800;
  let a; let z; let from; let dest;
  for (let i = 0; i < 4; i += 1) {
    a = await gridPoint(page, coachOld.date, mins(coachOld));
    z = await gridPoint(page, coachTo.date, mins(coachTo));
    if (!a || !z) return false;
    const b = await tile.boundingBox();
    if (!b) return false;
    from = { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 10) };
    dest = { x: z.x, y: from.y + (z.y - a.y) };
    const top = Math.min(from.y, dest.y);
    const bottom = Math.max(from.y, dest.y);
    if (top >= 120 && bottom <= vh - 120) break;
    await page.mouse.move(from.x, Math.min(Math.max(from.y, 10), vh - 10));
    await page.mouse.wheel(0, (top + bottom) / 2 - vh / 2);
    await page.waitForTimeout(250);
  }
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move((from.x + dest.x) / 2, (from.y + dest.y) / 2, { steps: 6 }); await page.mouse.move(dest.x, dest.y, { steps: 6 });
  await page.mouse.up(); rec.step('dragged the session');
  // B484 (cycle 37): the ask answers with two buttons, "Move and tell …" (main) and "Move without telling".
  const ask = page.locator('.ds-modal--shown').getByRole('button', { name: /^Move and tell / });
  if (!(await ask.waitFor({ timeout: 6000 }).then(() => true, () => false))) { rec.workaround('drag-did-not-ask', 'a dragged session moved without asking whether to tell the client'); return true; }
  const question = (await page.locator('.ds-modal--shown').last().innerText().catch(() => '')).replace(/\s+/g, ' ');
  rec.note('moveQuestion', question.slice(0, 200));
  if (!(await page.locator('.ds-modal--shown').getByRole('button', { name: 'Move without telling', exact: true }).count())) rec.workaround('no-way-not-to-tell', 'the drag\'s ask has no "Move without telling"');
  if (!/ds-btn--primary/.test(await ask.getAttribute('class').catch(() => ''))) rec.wrong('tell-not-the-main-button', '"Move and tell …" isn\'t the main button');
  await ask.click(); rec.step('Move and tell');
  return true;
}

export async function move({ page, s, rec, app, rest: r, state, api }) {
  if (!state.session) throw new Error('no session to move');
  state.rest = r;
  state.api = api;
  state.partStarted = Date.now();
  const old = new Date(state.session.starts_at);
  const late = s.values.move === 'inside_notice';
  const to = new Date(old.getTime() + (late ? 2 : 24) * 3600000);
  const coachTo = wallIn(to, 'Europe/London');
  // On the Calendar a move is a drag (cycle 6); the panel's path only where the week can't show it.
  if (!(await dragMove({ page, app, rec, state, old, to }))) {
    // The session opened on the calendar (as a tap on its tile there), then its time: tapping the time in the session's
    // panel opens the call with the time picker open (cycle 6, as Google Calendar's event time), so no "Edit the call".
    await page.goto(`${app}/coach/calendar?item=${state.session.id}`); rec.step('opened the session');
    const time = page.getByRole('button', { name: /\. Edit the time$/ }).first();
    const edit = page.getByRole('button', { name: 'Edit the call' });
    await time.or(edit).first().waitFor({ timeout: 10000 });
    if (await time.count()) { await time.click(); rec.step('the session’s time'); } else { await edit.click(); rec.step('Edit the call'); }
    const panel = page.getByRole('dialog').filter({ has: page.getByLabel('Starts', { exact: true }) }).last();
    await panel.waitFor();
    if (wallIn(old, 'Europe/London').date !== coachTo.date) {
      await panel.getByRole('button', { name: /^Day/ }).first().click(); rec.step('opened the day');
      if (!(await pickDay(page, page, coachTo.date, rec))) rec.blocked('day-not-pickable', coachTo.date);
    }
    // The time only when it changes (a move of a whole day keeps it).
    const starts = panel.getByLabel('Starts', { exact: true });
    if ((await starts.getAttribute('data-time')) !== coachTo.time) { await typeTime(starts, coachTo.time); rec.step('typed the new time'); }
    // Ends follows Starts since SC3 (7 Dec, cycle 1); a screen where it doesn't would make this a workaround again.
    const ends = wallIn(new Date(to.getTime() + (Number(state.session.minutes) || 60) * 60000), 'Europe/London').time;
    if ((await panel.getByLabel('Ends', { exact: true }).inputValue()) !== ends) { await typeTime(panel.getByLabel('Ends', { exact: true }), ends); rec.step('typed the new end'); rec.workaround('end-time-does-not-follow-the-start', `moved to ${coachTo.time}: Ends stayed where it was`); }
    await panel.getByRole('button', { name: 'Save' }).click(); rec.step('Save');
  }
  let session = null;
  await until(async () => { [session] = await r.get(`coach_sessions?id=eq.${state.session.id}&select=*`); return session && Math.abs(new Date(session.starts_at) - to) <= 60000; }, 6000);
  if (!session || Math.abs(new Date(session.starts_at) - to) > 60000) rec.wrong('move-not-kept', `wanted ${to.toISOString()}, kept ${session?.starts_at}`);
  if (late) rec.note('lateMove', 'moved inside the notice period');
  state.session = session || state.session;
  // The calendar item follows the session (the item is what the server tells the client about).
  let it = null;
  await until(async () => { [it] = await r.get(`coach_cal_items?id=eq.${state.itemId}&select=starts_at`); return it && Math.abs(new Date(it.starts_at) - to) <= 60000; }, 6000);
  // Read again a moment later: the call has to stay where it was moved (two writes a moment apart once put it back).
  await new Promise((ok) => { setTimeout(ok, 1500); });
  [it] = await r.get(`coach_cal_items?id=eq.${state.itemId}&select=starts_at,updated_at`);
  if (session && it && Math.abs(new Date(it.starts_at) - to) > 60000) rec.wrong('call-moved-back-on-the-calendar', `the session is at ${session.starts_at}, but its calendar item (what the client is told about) is at ${it.starts_at} (written ${it.updated_at})`);
  await sentToClient({ s, rec, state, session: state.session, what: 'moved' });
}

export async function cancel({ page, s, rec, app, rest: r, state, api }) {
  if (!state.session) throw new Error('no session to cancel');
  state.rest = r;
  state.api = api;
  state.partStarted = Date.now();
  // B483 (cycle 35; B443): told or not told, then Undo or not.
  const told = s.values.tell !== 'not_told';
  const undo = s.values.undo === 'undo';
  // Follow-up 15, item 7: "Cancel the session" in the session panel's foot, one confirm step; B484 (cycle 37): it
  // answers "tell them?" with two buttons, as Google Calendar's Send / Don't send: "Cancel and tell …" (the main one)
  // or "Cancel without telling", one press either way.
  await page.goto(`${app}/coach/calendar?item=${state.session.id}`); rec.step('opened the session');
  const link = page.getByRole('button', { name: 'Cancel the session' }).first();
  await link.waitFor({ timeout: 10000 });
  await link.click(); rec.step('Cancel the session');
  const modal = page.locator('.ds-modal--shown');
  const tellBtn = modal.getByRole('button', { name: /^Cancel and tell / }).last();
  const quietBtn = modal.getByRole('button', { name: 'Cancel without telling', exact: true }).last();
  if (!(await tellBtn.count())) rec.wrong('no-cancel-and-tell', 'the cancel has no "Cancel and tell …"');
  else if (!/ds-btn--primary/.test(await tellBtn.getAttribute('class').catch(() => ''))) rec.wrong('tell-not-the-main-button', '"Cancel and tell …" isn\'t the main button');
  if (await modal.getByRole('checkbox').count()) rec.wrong('tell-still-a-tick', 'the cancel still has a tick');
  if (!told && !(await quietBtn.count())) rec.workaround('no-way-not-to-tell', 'the cancel has no "Cancel without telling", so the client is told whatever the coach wants');
  if (told || !(await quietBtn.count())) { await tellBtn.click(); rec.step('Cancel and tell'); } else { await quietBtn.click(); rec.step('Cancel without telling'); }
  let session = null;
  let item = null;
  await until(async () => {
    [session] = await r.get(`coach_sessions?id=eq.${state.session.id}&select=*`);
    [item] = state.itemId ? await r.get(`coach_cal_items?id=eq.${state.itemId}&select=id`) : [null];
    return (!session || session.outcome || session.status === 'cancelled') && !item;
  }, 8000);
  if (session && !session.outcome && session.status !== 'cancelled') rec.wrong('cancel-not-kept', `the session is still booked (outcome ${session.outcome}, calendar item ${item ? 'still there' : 'gone'})`);
  if (undo) { await undoCancel({ page, s, rec, state, told }); return; }
  if (told) { await sentToClient({ s, rec, state, session: state.session, what: 'cancelled' }); return; }
  await toldNobody({ s, rec, state, what: 'cancelled quietly' });
}

/** Nothing reached the client since this part started: no email (of any kind) and no Google cancellation. */
async function toldNobody({ s, rec, state, what }) {
  const email = String(s.facts.person.email).toLowerCase();
  if (!state.itemId) { rec.blocked('no-calendar-item', `${what}: the session had no calendar item to ask about`); return null; }
  const told = await tellNow({ api: state.api, coachId: state.coach.id, itemId: state.itemId, email, since: state.partStarted || 0 });
  rec.note('toldNobody', { what, notices: told.notices.map((n) => `${n.what}${n.tell ? '' : ' (quietly)'}${n.done_at ? '' : ' (waiting)'}`), emails: told.emails.map((m) => m.doc?.subject) });
  if (told.emails.length) rec.wrong('client-told-when-not-asked', `${what}: ${told.emails.length} email(s) reached ${email}: ${told.emails.map((m) => m.doc?.subject).join(' / ')}`);
  return told;
}

/**
 * B443: Undo in the toast straight after the cancel (inside its 15 seconds), as Google Calendar's "Event deleted · Undo".
 * The session and the call come back exactly (the call at the session's time, pointing at it), nothing waits to be told
 * (194 takes the cancellation back), nobody is emailed, and, where the client had been told of the call, their Google
 * invitation is still there at its time (no cancellation reached them).
 */
async function undoCancel({ page, s, rec, state, told }) {
  const undoBtn = page.locator('.ds-toast-undo', { hasText: 'Undo' }).first();
  if (!(await undoBtn.waitFor({ timeout: 10000 }).then(() => true, () => false))) { rec.wrong('no-undo-after-cancel', 'no Undo was offered after Cancel the session'); return; }
  await undoBtn.click(); rec.step('Undo');
  const sid = state.session.id;
  let session = null;
  let item = null;
  await until(async () => {
    [session] = await state.rest.get(`coach_sessions?id=eq.${sid}&select=*`);
    [item] = await state.rest.get(`coach_cal_items?session_id=eq.${sid}&select=id,starts_at,session_id`);
    return session && !session.outcome && session.status !== 'cancelled' && item;
  }, 10000);
  const said = (await page.locator('.ds-toast-text').allInnerTexts().catch(() => [])).join(' | ');
  rec.note('undoToast', said.slice(0, 200));
  if (/couldn’t be undone|couldn't be undone/.test(said)) rec.wrong('undo-refused', said.slice(0, 160));
  if (!session || session.outcome || session.status === 'cancelled') { rec.wrong('undo-did-not-bring-back-the-session', `the session after Undo: ${session ? `outcome ${session.outcome}, status ${session.status}` : 'gone'}`); return; }
  if (!item) { rec.wrong('undo-did-not-bring-back-the-call', 'the session is back but its calendar item (the call) is not'); return; }
  if (Math.abs(new Date(item.starts_at) - new Date(session.starts_at)) > 60000) rec.wrong('undo-call-at-another-time', `the session is at ${session.starts_at}, its call at ${item.starts_at}`);
  if (Math.abs(new Date(session.starts_at) - new Date(state.session.starts_at)) > 60000) rec.wrong('undo-session-at-another-time', `was ${state.session.starts_at}, back at ${session.starts_at}`);
  state.itemId = item.id;
  // The notices round, as the server would run it 15 seconds later: nobody is emailed (told or not).
  const round = await toldNobody({ s, rec, state, what: told ? 'cancelled then undone' : 'cancelled quietly then undone' });
  if (!round) return;
  const waiting = round.notices.filter((n) => !n.done_at && n.created_at && new Date(n.created_at).getTime() >= (state.partStarted || 0) - 1000);
  if (waiting.length) rec.wrong('undo-left-a-notice-waiting', waiting.map((n) => n.what).join(', '));
  // The client's invitation (from the book and move) is still on their calendar at the session's time.
  const email = String(s.facts.person.email).toLowerCase();
  const invite = round.invites.find((e) => Math.abs(eventStart(e) - new Date(session.starts_at)) < 60000);
  if (!invite) rec.wrong('undo-left-the-client-without-the-invite', `no Google event at ${session.starts_at} has ${email} as a guest after Undo (${round.invites.map((e) => e.start?.dateTime).join(', ') || 'none'})`);
  state.session = session;
}

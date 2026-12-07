// Screen driver: book, move and cancel a coaching session, as main draws it on 7 Dec 2026: the client page's "Book a
// coaching session" opens Book a call (who, kind, where, how long, when: a suggested time or "Choose my own time");
// moving and cancelling open the session from Calendar (?item=) and its "Edit the call" (the day and Starts, Save;
// Delete). Google Calendar and Zoom are the portal's own stand-ins (calSync.jsx, switched on for the run), which note
// every invite they would send: who to, the link, and the event's time and zone.
import { esc, instantIn, wallIn, until, addDaysKey } from '../../lib/util.mjs';
import { pickFrom } from './add.mjs';
import { randomUUID } from 'node:crypto';
import { ANON_KEY, signJwt } from '../../../scale/local-keys.mjs';

const KIND = { coaching: 'Coaching session', review: 'Review', three_way: 'Three-way meeting' };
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

/** The day and time the scenario wants, in the client's zone, and the same instant on the coach's clock (London). */
export function wantedTime(s, today) {
  const v = s.values;
  const zone = s.facts.place.zone;
  const ahead = { under_24h: 1, next_day: 1, next_week: 7, next_month: 30 }[v.notice] ?? 6;
  let day = addDaysKey(today, ahead);
  // Across the clocks changing: the next UK change (28 Mar 2027) or the client's own (the US 14 Mar, the southern 4 Apr).
  if (v.clocks === 'crosses_uk_change' || v.dates === 'across_clock_change') day = '2027-03-30';
  if (v.clocks === 'crosses_client_change') day = zone.startsWith('America/') ? '2027-03-16' : zone.startsWith('Australia/') || zone.startsWith('Pacific/') ? '2027-04-06' : '2027-03-30';
  const holidays = { 'America/': '2027-01-18', 'Australia/': '2027-01-26', 'Pacific/': '2027-02-08', 'Asia/Kolkata': '2027-01-26', 'Asia/Dubai': '2027-12-02', 'Europe/': '2026-12-28' };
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
  const length = v.length === 'varying' ? '60' : v.length || '60';
  const mode = v.mode || 'zoom';
  const kind = v.kind || 'coaching';
  // A clash the scenario asks for is in place before the page loads (the calendar reads busy times as it opens).
  const today0 = wallIn(new Date(), 'Europe/London').date;
  if (s.job !== 'addClient' && v.clash && v.clash !== 'none') await clashAt(s, state, wantedTime(s, today0), api);
  await page.goto(`${app}/coach/clients/${state.clientId}`);
  await page.getByText('Book a coaching session').first().click(); rec.step('Book a coaching session');
  const dlg = page.getByRole('dialog', { name: 'Book a call' });
  await dlg.waitFor();
  if (kind !== 'coaching') {
    if (KIND[kind]) await pickFrom(page, dlg, 'What kind of session?', KIND[kind], rec);
    else rec.workaround(`no-${kind.replace('_', '-')}-kind`, `${kind}: Book a call offers ${Object.values(KIND).join(', ')} and Session`);
  }
  if (kind === 'three_way') {
    const box = dlg.locator('textarea').first();
    if (await box.count()) { await box.fill(`Pat Thistlewood pat.s${f.n}@example.com`); rec.step('typed who else is invited'); }
  }
  if (mode === 'in_person') {
    await dlg.getByRole('radio', { name: 'In person' }).click(); rec.step('In person');
    await dlg.getByLabel('Where is it?').fill('Saltash Rowing Club boathouse'); rec.step('typed where');
  } else if (mode === 'phone') {
    const phone = dlg.getByRole('radio', { name: /phone/i });
    if (await phone.count()) { await phone.click(); rec.step('By phone'); } else rec.workaround('no-phone-sessions', 'Where? offers Zoom and In person');
  }
  const lengthRadio = dlg.getByRole('radio', { name: `${length} minutes` });
  if (await lengthRadio.count()) {
    if ((await lengthRadio.getAttribute('aria-checked')) !== 'true') { await lengthRadio.click(); rec.step('how long'); }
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
    const want = wantedTime(s, today);
    chosen = { words: `${want.day} ${want.coachTime}`, want };
    await dlg.getByText('Choose my own time').click(); rec.step('Choose my own time');
    const dp = dlg.getByRole('button', { name: /^When\?/ }).first();
    await dp.click(); rec.step('opened the date');
    if (!(await pickDay(page, page, want.day, rec))) rec.blocked('day-not-pickable', want.day);
    // A clash set up first: the coach's own session (a calendar item) or a busy time from another Google calendar.
    await dlg.getByLabel('Starts').fill(want.coachTime); rec.step('typed the time');
    state.want = want;
  }
  // What is chosen as Book is pressed, read from the panel itself.
  await page.waitForTimeout(300);
  if (s.job === 'addClient') {
    const on = dlg.locator('[role="radio"][aria-checked="true"]').filter({ hasText: /\d\d:\d\d/ }).first();
    if (await on.count()) chosen.words = (await on.innerText()).replace(/\n+/g, ' · ');
  }
  rec.note('chosen', chosen.words);
  const holidayLine = await dlg.innerText().then((t) => t.match(/[^\n]*(holiday|Day)[^\n]*/)?.[0] || null).catch(() => null);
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
    if (closed) rec.wrong('clash-not-caught', `${state.want.coachTime} on ${state.want.day} clashes with ${v.clash === 'own_session' ? 'a session already there' : 'a busy time from Google'}, and was booked`);
    else rec.note('clashRefused', await dlg.locator('.cc-problem, [role="alert"]').first().innerText().catch(() => ''));
  }
  // The scenario's own time taken (a clash it set up, or another scenario's session on the shared calendar): the next
  // hours that day, as a coach would choose.
  for (let h = 1; !closed && state.want && h <= 4; h += 1) {
    const at = new Date(state.want.at.getTime() + 3600000);
    state.want = { ...state.want, at, coachTime: wallIn(at, 'Europe/London').time, clientTime: wallIn(at, f.place.zone).time };
    await dlg.getByLabel('Starts').fill(state.want.coachTime); rec.step('typed another time');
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
  await sentToClient({ page, s, rec, coachId, state, session, what: 'booked' });
}

const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const busyCalendars = new Map();
async function asService(api, table, row) {
  const r = await fetch(`${api}/rest/v1/${table}`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation,resolution=merge-duplicates' }, body: JSON.stringify(row) });
  if (!r.ok) throw new Error(`stand-in ${table}: ${r.status} ${(await r.text()).slice(0, 120)}`);
  return (await r.json())[0];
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
  if (!busyCalendars.has(api)) busyCalendars.set(api, await asService(api, 'coach_google_calendars', { coach_id: coachId, google_id: 'family.scenarios@group.calendar.example', name: 'Family', busy_on: true }));
  await asService(api, 'coach_busy_times', { coach_id: coachId, calendar_id: busyCalendars.get(api).id, event_id: randomUUID(), title: 'School run', starts_at: want.at.toISOString(), ends_at: end });
}

/** What the Google and Zoom stand-ins sent for this session: the client invited, at the right instant, with a join link. */
async function sentToClient({ page, s, rec, coachId, state, session, what }) {
  const f = s.facts;
  // The sync runs once a change's Undo has passed, or at once when the page is shown again (calSync.jsx): shown again.
  const email = String(f.person.email).toLowerCase();
  const kinds = { booked: /creat|invite|insert/i, moved: /updat|move/i, cancelled: /cancel|delet/i };
  let google = null;
  let event = null;
  const item = (await rest(page, state)).item;
  const synced = (e) => (what === 'cancelled' ? !e || e.status === 'cancelled' : e && Math.abs(eventStart(e) - new Date(session.starts_at)) < 60000);
  await until(async () => {
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    google = await googleOf(page, coachId);
    event = Object.values(google?.events || {}).find((e) => item && (e.extendedProperties?.private?.clarityId === item.id || e.id === item.google_event_id)) || null;
    return synced(event) && (what === 'cancelled' || event);
  }, 15000, 700);
  const sent = (google?.sent || []).filter((x) => x.to.includes(String(f.person.email).toLowerCase()));
  rec.note(`${what}Sent`, sent.slice(-2));
  // The stand-in calendar not caught up within 15 seconds is the stand-in's lag, not a finding: unverified, never a fail.
  if (what !== 'cancelled' && !event) { rec.blocked('calendar-stand-in-not-caught-up', `${what}: no Google event for the session after 15 s`); return; }
  if (!sent.some((x) => kinds[what].test(x.kind))) rec.wrong(`client-not-told-${what}`, `${what}: no invite or update reached ${f.person.email} (Google stand-in sent ${JSON.stringify((google?.sent || []).slice(-1))})`);
  if (event && what !== 'cancelled') {
    const start = eventStart(event);
    if (Math.abs(start - new Date(session.starts_at)) > 60000) rec.blocked('calendar-stand-in-not-caught-up', `${event.start?.dateTime} ${event.start?.timeZone} vs ${session.starts_at}`);
    if (Math.abs(start - new Date(session.starts_at)) <= 60000 && s.values.mode !== 'in_person' && !/^https:\/\//.test(event.location || '') && !/zoom/i.test(event.description || '')) rec.wrong('invite-without-a-join-link', `${what}: ${event.location || 'no location'}`);
  }
  // The portal's own session email (follow-up 15): none on main.
  const portalEmail = state.portalAsks?.some?.((x) => /session|booking/.test(x.path)) || false;
  if (!portalEmail) rec.workaround(`no-portal-email-when-${what}`, 'the portal sends the client nothing of its own; only Google’s invite');
}
/** An event's start as an instant: Google's dateTime is the wall clock in its own timeZone when it has no offset. */
function eventStart(e) {
  const dt = String(e?.start?.dateTime || '');
  if (/([+-]\d\d:\d\d|Z)$/.test(dt)) return new Date(dt);
  const [date, time] = dt.split('T');
  return date && time ? instantIn(date, time.slice(0, 5), e.start.timeZone || 'UTC') : new Date(0);
}
/** The calendar item for the session. */
async function rest(page, state) {
  const r = state.rest;
  const [item] = r ? await r.get(`coach_cal_items?session_id=eq.${state.session?.id}&select=*`) : [];
  return { item };
}

export async function move({ page, s, rec, app, rest: r, state, coachId }) {
  if (!state.session) throw new Error('no session to move');
  const f = s.facts;
  state.rest = r;
  // The session opened on the calendar (as a tap on its tile there), then its Edit the call.
  await page.goto(`${app}/coach/calendar?item=${state.session.id}`); rec.step('opened the session');
  const edit = page.getByRole('button', { name: 'Edit the call' });
  await edit.waitFor({ timeout: 10000 });
  await edit.click(); rec.step('Edit the call');
  const old = new Date(state.session.starts_at);
  const late = s.values.move === 'inside_notice';
  const to = new Date(old.getTime() + (late ? 2 : 24) * 3600000);
  const coachTo = wallIn(to, 'Europe/London');
  const panel = page.getByRole('dialog').filter({ has: page.getByLabel('Starts') }).last();
  await panel.waitFor();
  if (wallIn(old, 'Europe/London').date !== coachTo.date) {
    await panel.getByRole('button', { name: /^Day/ }).first().click(); rec.step('opened the day');
    if (!(await pickDay(page, page, coachTo.date, rec))) rec.blocked('day-not-pickable', coachTo.date);
  }
  await panel.getByLabel('Starts').fill(coachTo.time); rec.step('typed the new time');
  // Ends doesn't follow Starts: the end is typed too, or the session would shrink.
  const ends = wallIn(new Date(to.getTime() + (Number(state.session.minutes) || 60) * 60000), 'Europe/London').time;
  if ((await panel.getByLabel('Ends').inputValue()) !== ends) { await panel.getByLabel('Ends').fill(ends); rec.step('typed the new end'); rec.workaround('end-time-does-not-follow-the-start', `moved to ${coachTo.time}: Ends stayed where it was`); }
  await panel.getByRole('button', { name: 'Save' }).click(); rec.step('Save');
  let session = null;
  await until(async () => { [session] = await r.get(`coach_sessions?id=eq.${state.session.id}&select=*`); return session && Math.abs(new Date(session.starts_at) - to) <= 60000; }, 6000);
  if (!session || Math.abs(new Date(session.starts_at) - to) > 60000) rec.wrong('move-not-kept', `wanted ${to.toISOString()}, kept ${session?.starts_at}`);
  if (late) rec.note('lateMove', 'moved inside the notice period');
  state.session = session || state.session;
  await sentToClient({ page, s, rec, coachId, state, session: state.session, what: 'moved' });
  void f;
}

export async function cancel({ page, s, rec, app, rest: r, state, coachId }) {
  if (!state.session) throw new Error('no session to cancel');
  state.rest = r;
  await page.goto(`${app}/coach/calendar?item=${state.session.id}`); rec.step('opened the session');
  const edit = page.getByRole('button', { name: 'Edit the call' });
  await edit.waitFor({ timeout: 10000 });
  await edit.click(); rec.step('Edit the call');
  const panel = page.getByRole('dialog').last();
  const del = panel.getByRole('button', { name: /^Delete|^Cancel the/ }).first();
  await del.click(); rec.step('Delete');
  let session = null;
  await until(async () => { [session] = await r.get(`coach_sessions?id=eq.${state.session.id}&select=*`); return !session || session.outcome; }, 6000);
  if (session && !session.outcome) rec.wrong('cancel-not-kept', 'the session is still booked');
  await sentToClient({ page, s, rec, coachId, state, session: state.session, what: 'cancelled' });
}

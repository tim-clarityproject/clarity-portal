// Screen driver: time zones, as `next` draws them (8b38a746). Four places a zone is chosen or shown, each checked for
// one client: the client's Time zone (follow-up 16's one search, the same box as Add client's set-up step 2, here on
// the client page's Details), the agreement's "Where is … based?" (the same search), Book a call's suggested times (the
// client's own time beside each), and a session's own panel on the calendar. The coach is in the UK, or abroad (the
// browser's clock in New York); the client is at home, or travelling.
import { randomUUID } from 'node:crypto';
import { instantIn, wallIn, until } from '../../lib/util.mjs';
import { openFold, placeWords } from './add.mjs';
import { zoneOwnTimeBest } from '../../benchmarks.mjs';

/** T4: the one time picker (TimePick) takes a typed time on Enter, as Google Calendar's time box. */
const typeTime = async (box, value) => { await box.fill(value); await box.press('Enter'); };

/** Types into the one zone search and picks as a person reading the list would; answers { words, all } or null. */
async function searchFor(page, box, typed, place, rec) {
  await box.click();
  await box.fill(typed); rec.step('typed the place');
  const list = page.locator(`#${await box.getAttribute('aria-controls')}`);
  await until(async () => (await list.locator('[role="option"]').count()) > 0 || /Nothing matches/.test(await list.innerText().catch(() => '')), 8000);
  const all = (await list.locator('[role="option"]').allInnerTexts().catch(() => [])).map((t) => t.replace(/\s+/g, ' ').trim());
  if (!all.length) { await box.press('Escape').catch(() => {}); return null; }
  const near = placeWords(place);
  // The most particular words first (the state, then the country), as a person scans for their own.
  let i = -1;
  for (const w of near) { i = all.findIndex((t) => t.split(' · ')[0].includes(w)); if (i >= 0) break; }
  if (i < 0) i = 0;
  await list.locator('[role="option"]').nth(i).click(); rec.step('picked the place');
  return { words: all[i], all: all.slice(0, 5) };
}

const offsets = (z) => ['2027-01-15T12:00:00Z', '2027-07-15T12:00:00Z'].map((d) => new Intl.DateTimeFormat('en-GB', { timeZone: z, timeZoneName: 'longOffset' }).formatToParts(new Date(d)).find((x) => x.type === 'timeZoneName').value).join(' ');
const typedFor = (s) => ({ city: s.facts.place.search, region: s.facts.place.region, abbreviation: s.facts.place.abbr, iana: s.facts.place.zone }[s.values.typed]);
const DAY = { ordinary: '2027-01-12', spring_gap: '2027-03-23', autumn_gap: '2027-11-02', southern_change: '2027-04-06' };
// B440 (cycle 33; NEXT.md 10 Dec 07:22 point 4): every scenario shares one coach, so a day can be full (the day's call
// limit, five) before a scenario reaches it: the Book a call month greys it, as it should. A person picks the next day
// that's open, so the driver does too, staying inside the same gap between the clocks changing (the US forward 14 Mar
// and the UK 28 Mar 2027; the UK back 31 Oct and the US 7 Nov; the southern change 4 Apr, the next 26 Sep), noted as
// `dayFull`, never a finding. Weekdays only, the scenario's own day first.
export const GAP_DAYS = Object.freeze({
  ordinary: ['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-19', '2027-01-20'],
  spring_gap: ['2027-03-23', '2027-03-24', '2027-03-25', '2027-03-22', '2027-03-19', '2027-03-18', '2027-03-17'],
  autumn_gap: ['2027-11-02', '2027-11-03', '2027-11-04', '2027-11-05', '2027-11-01'],
  southern_change: ['2027-04-06', '2027-04-07', '2027-04-08', '2027-04-09', '2027-04-12', '2027-04-13'],
});
const GAPS = { ordinary: ['2027-01-04', '2027-03-13'], spring_gap: ['2027-03-15', '2027-03-27'], autumn_gap: ['2027-11-01', '2027-11-06'], southern_change: ['2027-04-05', '2027-09-25'] };
/** Whether a day lies inside the gap its scenario is about (inclusive). */
export const clockGapOk = (when, day) => Boolean(GAPS[when]) && day >= GAPS[when][0] && day <= GAPS[when][1];
const londonToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
const both = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return [hhmm, `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`]; };

export default async function zone(ctx) {
  const { s, rec, contextFor } = ctx;
  let { page } = ctx;
  let own = null;
  if (s.values.coach === 'abroad') {
    // The coach in New York for the week: a browser on that clock.
    own = await contextFor({ timezoneId: 'America/New_York' });
    page = await own.newPage();
    page.setDefaultTimeout(12000);
    // The laptop in New York is asked once (ZoneAsk.jsx, NEXT.md 9 Dec 17:22, item 12): the coach keeps UK time for the
    // week, as the checks below read the coach's clock in London. Asked once a visit, as Google Calendar does; not a
    // step of the job being measured.
    await page.addLocatorHandler(page.locator('[data-zone-ask]').first(), async () => {
      await page.getByRole('button', { name: 'Keep UK time' }).first().click();
    });
  }
  try {
    await SURFACES[s.values.surface]({ ...ctx, page });
    if (s.values.traveller === 'yes') await travelZone({ ...ctx, page });
  } finally {
    await own?.close();
  }
}

// SC5 (171; NEXT.md 9 Dec 17:22, item 12): a client away for a fortnight has a travel zone. The coach records it on
// the client page's Details, "Travelling", with the same one search as the Time zone (Google Calendar's own: tap,
// type, pick), or the client's own "Use Singapore time" fills it (ZoneAsk.jsx, tests/zone-ask/walk.mjs). Its own
// part, so the surface's steps keep their own best.
const AWAY = { label: 'Singapore', search: 'Singapore', zone: 'Asia/Singapore' };
async function travelZone({ page, s, rec, app, state }) {
  const back = rec.current;
  rec.part('travel', 3);
  try {
    if (!page.url().includes(`/coach/clients/${state.clientId}`)) await page.goto(`${app}/coach/clients/${state.clientId}`);
    await openFold(page, /^Details/, { step() {} }, 'opened Details');
    const cell = page.getByRole('button', { name: /^Travelling, .*Edit$/ }).first();
    if (!(await cell.waitFor({ timeout: 10000 }).then(() => true, () => false))) { rec.workaround('travel-zone-unrecordable', `${s.facts.person.name} is away for a fortnight; there is no Travelling on Details`); return; }
    await cell.click(); rec.step('Travelling');
    const box = page.getByRole('combobox', { name: 'Travelling' }).first();
    await box.waitFor({ timeout: 10000 });
    const hit = await searchFor(page, box, AWAY.search, AWAY, rec);
    if (!hit) { rec.workaround('travel-zone-not-found', `"${AWAY.search}" finds nothing`); return; }
    let row = null;
    await until(async () => { [row] = await ctxRest(state).get(`client_profiles?id=eq.${state.clientId}&select=travel_zone`); return Boolean(row?.travel_zone); }, 6000);
    rec.note('travel', `${hit.words} → ${row?.travel_zone}`);
    if (!row?.travel_zone) rec.workaround('travel-zone-unrecordable', `${s.facts.person.name}'s travel zone picked but not kept`);
    else if (offsets(row.travel_zone) !== offsets(AWAY.zone)) rec.wrong('travel-zone-wrong', `${hit.words} kept ${row.travel_zone}`);
  } finally {
    if (back) rec.part(back);
  }
}

const SURFACES = {
  async add_client({ page, s, rec, app, state }) {
    // The client's Time zone, chosen by the one search (follow-up 16; Add client's set-up step 2 is the same box): the
    // client starts with none, as a client added by name alone does, and the coach finds their place.
    const typed = typedFor(s);
    const r = ctxRest(state);
    await r.patch(`client_profiles?id=eq.${state.clientId}`, { time_zone: null });
    await page.goto(`${app}/coach/clients/${state.clientId}`);
    await openFold(page, /^Details/, { step() {} }, 'opened Details');
    // Cycle 7 (NEXT.md 8 Dec 12:45, click the thing to edit the thing): the Time zone shows as its value ("Add" when
    // empty) and a tap opens the one search in place, as HubSpot's property edit does. That tap takes the place of the
    // click into the box the search used to need (searchFor's own click, never counted), so it isn't counted either:
    // a person's moves are the same three, tap, type, pick, before and after.
    const box = page.getByRole('combobox', { name: 'Time zone' }).first();
    const cell = page.getByRole('button', { name: /^Time zone, .*Edit$/ }).first();
    await Promise.race([box.waitFor({ timeout: 10000 }), cell.waitFor({ timeout: 10000 })]).catch(() => {});
    if (!(await box.isVisible().catch(() => false)) && await cell.isVisible().catch(() => false)) { await cell.click(); }
    await box.waitFor({ timeout: 10000 });
    const hit = await searchFor(page, box, typed, s.facts.place, rec);
    rec.setBest(2);
    if (!hit) { rec.workaround(`zone-not-found-by-${s.values.typed}`, `"${typed}" (${s.facts.place.label}) finds nothing`); return; }
    let row = null;
    await until(async () => { [row] = await r.get(`client_profiles?id=eq.${state.clientId}&select=time_zone,time_zone_place`); return Boolean(row?.time_zone); }, 6000);
    rec.note('found', `${hit.words} → ${row?.time_zone} (${hit.all.join(' | ')})`);
    if (!row?.time_zone) rec.wrong('place-picked-but-no-zone', hit.words);
    else if (offsets(row.time_zone) !== offsets(s.facts.place.zone)) rec.wrong('zone-found-in-another-zone', `"${typed}" chose ${hit.words.split(' · ')[0]} (${row.time_zone}), not ${s.facts.place.zone}`);
  },

  async agreement({ page, s, rec, app, state }) {
    const typed = typedFor(s);
    await page.goto(`${app}/coach/clients/${state.clientId}`);
    await page.getByRole('button', { name: 'New agreement' }).first().click();
    const q = page.locator('.ds-tool-q').first();
    await q.waitFor({ timeout: 15000 });
    // Since cycle 4 (SU, NEXT.md 8 Dec 00:35 answer 1) a client whose zone is known isn't asked "Where is … based?":
    // the agreement opens at (or reaches) its check, whose first row shows the client's record with Edit, a sheet whose
    // Time zone is the same search and is kept once, on the client's row.
    const recordEdit = page.locator('[data-action="edit-record"]').first();
    let viaRecord = false;
    for (let i = 0; i < 20 && !/based\?$/.test(await q.innerText()); i += 1) {
      if (await recordEdit.isVisible().catch(() => false)) { viaRecord = true; break; }
      await page.waitForTimeout(450);
      const before = await q.innerText();
      const next = page.getByRole('button', { name: /^Next$/ }).last();
      if (!(await next.isVisible().catch(() => false))) break;
      await next.click();
      await until(async () => (await q.innerText()) !== before || (await recordEdit.isVisible().catch(() => false)), 3000);
    }
    if (!viaRecord && await recordEdit.isVisible().catch(() => false)) viaRecord = true;
    if (viaRecord) {
      // The zone kept on the client's record is carried: nothing to type when it is already this place's zone.
      const [known] = await ctxRest(state).get(`client_profiles?id=eq.${state.clientId}&select=time_zone`);
      if (known?.time_zone && offsets(known.time_zone) === offsets(s.facts.place.zone)) { rec.setBest(0); rec.note('found', `carried from the client's record: ${known.time_zone}`); return; }
      await recordEdit.click(); rec.step('Edit (the client\'s record on the check)');
      const sbox = page.getByRole('combobox', { name: 'Time zone' }).first();
      await sbox.waitFor({ timeout: 10000 });
      const shit = await searchFor(page, sbox, typed, s.facts.place, rec);
      if (!shit) { rec.workaround(`place-not-found-by-${s.values.typed}`, `"${typed}" finds nothing`); return; }
      await page.locator('[data-action="save-record"]').first().click(); rec.step('Save my edit');
      let row = null;
      await until(async () => { [row] = await ctxRest(state).get(`client_profiles?id=eq.${state.clientId}&select=time_zone`); return Boolean(row?.time_zone) && offsets(row.time_zone) === offsets(s.facts.place.zone); }, 6000);
      const zr = row?.time_zone;
      rec.note('found', `${shit.words} → ${zr} (${shit.all.join(' | ')})`);
      if (!zr) rec.wrong('place-picked-but-no-zone', shit.words);
      else if (offsets(zr) !== offsets(s.facts.place.zone)) rec.wrong('place-found-in-another-zone', `"${typed}" chose ${shit.words.split(' · ')[0]} (${zr}), not ${s.facts.place.zone}`);
      return;
    }
    if (!/based\?$/.test(await q.innerText())) { rec.blocked('place-question-not-reached', await q.innerText()); return; }
    const box = page.getByRole('combobox', { name: 'City or country' }).first();
    const hit = await searchFor(page, box, typed, s.facts.place, rec);
    if (!hit) { rec.workaround(`place-not-found-by-${s.values.typed}`, `"${typed}" finds nothing`); return; }
    await page.waitForTimeout(500);
    // This client's own agreement (every scenario shares one coach, so never "the newest").
    const zoneOf = async () => {
      const [ag] = await ctxRest(state).get(`agreements?profile_id=eq.${state.clientId}&order=created_at.desc&limit=1&select=id`);
      return ag ? (await ctxRest(state).get(`agreement_versions?agreement_id=eq.${ag.id}&order=version.desc&limit=1&select=terms`))[0] : null;
    };
    let ver = null;
    await until(async () => { ver = await zoneOf(); return Boolean(ver?.terms?.clientZone); }, 5000);
    const z = ver?.terms?.clientZone;
    rec.note('found', `${hit.words} → ${z} (${hit.all.join(' | ')})`);
    if (!z) rec.wrong('place-picked-but-no-zone', hit.words);
    else if (offsets(z) !== offsets(s.facts.place.zone)) rec.wrong('place-found-in-another-zone', `"${typed}" chose ${hit.words.split(' · ')[0]} (${z}), not ${s.facts.place.zone}`);
  },

  async booking({ page, s, rec, app, state }) {
    const f = s.facts;
    await page.goto(`${app}/coach/clients/${state.clientId}`);
    await page.getByText('Book a coaching session').first().click(); rec.step('Book a coaching session');
    const dlg = page.getByRole('dialog', { name: 'Book a call' });
    // C5-7 (cycle 6): nothing is suggested until the calendar's busy times are in ("Checking your calendar.").
    await dlg.getByRole('radio').filter({ hasText: /\d\d:\d\d/ }).first().waitFor({ timeout: 20000 });
    const suggestions = await dlg.getByRole('radio').filter({ hasText: /\d\d:\d\d/ }).allInnerTexts();
    rec.note('suggestions', suggestions.slice(0, 3));
    // Each suggestion: the coach's day and time, then the client's. The client's must be the same instant in their zone.
    const coachZone = 'Europe/London';
    for (const sug of suggestions.slice(0, 3)) {
      const m = sug.match(/(\d{1,2}) (\w{3}), (\d\d:\d\d)/);
      if (!m) continue;
      const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(m[2]) + 1;
      const year = month >= new Date().getMonth() + 1 ? new Date().getFullYear() : new Date().getFullYear() + 1;
      const at = instantIn(`${year}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}`, m[3], coachZone);
      const theirs = wallIn(at, f.place.zone).time;
      if (f.place.zone !== coachZone && !both(theirs).some((w) => sug.includes(w))) rec.wrong('client-time-shown-wrong', `${sug.replace(/\n+/g, ' · ')}: ${theirs} in ${f.place.zone}`);
    }
    // A day across the clocks changing, by "Choose my own time": the client's time said for that day too.
    if (s.values.when !== 'ordinary') {
      // Cycle 6: Book a call's month sits under the suggestions (FreeMonth; no "Choose my own time"), any month one tap from its name.
      const { pickFreeDay } = await import('./booking.mjs');
      let day = null;
      for (const d of GAP_DAYS[s.values.when]) {
        if (await pickFreeDay(page, dlg, d, rec)) { day = d; break; }
        rec.note('dayFull', `${d}: the shared coach's day is full; the next open day in the same gap`);
      }
      if (!day) { rec.blocked('no-open-day-in-the-gap', `${GAP_DAYS[s.values.when].join(', ')} all full on the shared coach`); await page.keyboard.press('Escape'); return; }
      await typeTime(dlg.getByLabel('Starts', { exact: true }), '14:00'); rec.step('typed the time');
      await page.waitForTimeout(400);
      // Only free times are offered (cycle 6): 14:00 taken by another scenario on the shared calendar becomes the next free one.
      const took = (await dlg.getByLabel('Starts', { exact: true }).getAttribute('data-time')) || '14:00';
      const at = instantIn(day, took, coachZone);
      const theirs = wallIn(at, f.place.zone).time;
      const text = await dlg.innerText();
      if (f.place.zone !== coachZone && !both(theirs).some((w) => text.includes(w))) rec.workaround('own-time-not-shown-in-their-zone', `${day} ${took} London is ${theirs} for ${f.place.label}; the panel doesn't say`);
      // B439: held to Google Calendar's own event on that day (benchmarks.md), never the old 4.
      rec.setBest(zoneOwnTimeBest(londonToday(), day));
    } else rec.setBest(1);
    await page.keyboard.press('Escape');
  },

  async session_panel({ page, s, rec, app, state, coachId }) {
    const f = s.facts;
    const r = ctxRest(state);
    const day = DAY[s.values.when];
    const at = instantIn(day, '10:00', f.place.zone);
    const sessionId = randomUUID();
    const itemId = randomUUID();
    const coach = state.coach;
    await r.post('coach_sessions', { id: sessionId, coach_id: coach.id, profile_id: state.clientId, kind: 'coaching', starts_at: at.toISOString(), minutes: 60, place: 'Zoom' });
    await r.post('coach_cal_items', { id: itemId, coach_id: coach.id, kind: 'client_call', calendar: 'work', title: f.person.name, starts_at: at.toISOString(), ends_at: new Date(at.getTime() + 3600000).toISOString(), time_zone: f.place.zone, place_kind: 'zoom', profile_id: state.clientId, session_id: sessionId, busy: true });
    await page.goto(`${app}/coach/calendar?item=${sessionId}`); rec.step('opened the session');
    const panel = page.getByRole('dialog').last();
    await until(async () => /\d\d:\d\d|\d:\d\d [ap]m/.test(await panel.innerText().catch(() => '')), 8000);
    const text = await panel.innerText().catch(() => '');
    rec.note('panel', text.slice(0, 400));
    const theirs = wallIn(at, f.place.zone).time;
    const ours = wallIn(at, 'Europe/London').time;
    if (!both(ours).some((w) => text.includes(w))) rec.wrong('session-time-shown-wrong', `${ours} London not shown: ${text.slice(0, 120)}`);
    if (f.place.zone !== 'Europe/London' && offsets(f.place.zone) !== offsets('Europe/London') && !both(theirs).some((w) => text.includes(w))) rec.workaround('session-panel-not-in-their-time', `the session panel doesn't give ${theirs}, ${f.person.first || f.person.name}'s own time`);
    rec.setBest(1);
    // B440: the planted session is the scenario's own scenery: taken away again, so the shared coach's clock-change days
    // never fill up with them (five filled Tue 2 Nov 2027 and greyed it for the booking surface's later scenarios).
    await r.del(`coach_cal_items?id=eq.${itemId}`).catch(() => {});
    await r.del(`coach_sessions?id=eq.${sessionId}`).catch(() => {});
    void coachId;
  },
};
const ctxRest = (state) => state.rest;

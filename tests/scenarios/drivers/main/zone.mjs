// Screen driver: time zones, as main draws them on 7 Dec 2026. Four places a zone is chosen or shown, each checked for
// one client: Add client's Time zone list, the agreement's "Where is … based?" search, Book a call's suggested times
// (the client's own time beside each), and a session's own panel on the calendar. The coach is in the UK, or abroad
// (the browser's clock in New York); the client is at home, or travelling.
import { randomUUID } from 'node:crypto';
import { esc, instantIn, wallIn, until } from '../../lib/util.mjs';

const offsets = (z) => ['2027-01-15T12:00:00Z', '2027-07-15T12:00:00Z'].map((d) => new Intl.DateTimeFormat('en-GB', { timeZone: z, timeZoneName: 'longOffset' }).formatToParts(new Date(d)).find((x) => x.type === 'timeZoneName').value).join(' ');
const typedFor = (s) => ({ city: s.facts.place.search, region: s.facts.place.region, abbreviation: s.facts.place.abbr, iana: s.facts.place.zone }[s.values.typed]);
const DAY = { ordinary: '2027-01-12', spring_gap: '2027-03-23', autumn_gap: '2027-11-02', southern_change: '2027-04-06' };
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
  }
  try {
    if (s.values.traveller === 'yes') rec.workaround('travel-zone-unrecordable', `${s.facts.person.name} is away for a fortnight; a client has one zone and a "Frequent traveller" switch`);
    await SURFACES[s.values.surface]({ ...ctx, page });
  } finally {
    await own?.close();
  }
}

const SURFACES = {
  async add_client({ page, s, rec, app }) {
    const typed = typedFor(s);
    await page.goto(`${app}/coach/clients/${s.state?.clientId || ''}`.replace(/\/$/, ''));
    await page.goto(`${app}/coach/clients`);
    await page.getByRole('button', { name: 'Add a client' }).first().click();
    await page.locator('#cc-add-client input').fill('Zone check');
    await page.getByRole('button', { name: /details too/i }).click();
    const dlg = page.getByRole('dialog', { name: 'Add client' });
    await dlg.getByRole('combobox', { name: 'Time zone' }).click(); rec.step('opened Time zone');
    await page.locator('.ds-listbox').first().waitFor();
    const options = (await page.locator('.ds-listbox [role="option"]').allInnerTexts()).map((o) => o.trim());
    // A list, not a search: typing jumps to the first option starting with that letter. Found when an option says it.
    const hit = options.find((o) => new RegExp(esc(typed), 'i').test(o));
    if (hit) rec.step('picked the zone');
    else rec.workaround(`zone-not-found-by-${s.values.typed}`, `"${typed}" (${s.facts.place.label}) isn't in the list: ${options.length} cities`);
    rec.setBest(2);
    await page.keyboard.press('Escape');
  },

  async agreement({ page, s, rec, app, state }) {
    const typed = typedFor(s);
    await page.goto(`${app}/coach/clients/${state.clientId}`);
    await page.getByRole('button', { name: 'New agreement' }).first().click();
    const q = page.locator('.ds-tool-q').first();
    await q.waitFor({ timeout: 15000 });
    for (let i = 0; i < 20 && !/based\?$/.test(await q.innerText()); i += 1) {
      await page.waitForTimeout(450);
      const before = await q.innerText();
      await page.getByRole('button', { name: /^Next$/ }).last().click();
      await until(async () => (await q.innerText()) !== before, 3000);
    }
    if (!/based\?$/.test(await q.innerText())) { rec.blocked('place-question-not-reached', await q.innerText()); return; }
    await page.getByLabel('City or country').fill(typed); rec.step('typed the place');
    await page.waitForTimeout(400);
    const first = page.getByRole('option').first();
    if (!(await first.count())) { rec.workaround(`place-not-found-by-${s.values.typed}`, `"${typed}" finds nothing`); return; }
    const words = await first.innerText();
    await first.click(); rec.step('picked the place');
    await page.waitForTimeout(500);
    // This client's own agreement (every scenario shares one coach, so never "the newest").
    const zoneOf = async () => {
      const [ag] = await ctxRest(state).get(`agreements?profile_id=eq.${state.clientId}&order=created_at.desc&limit=1&select=id`);
      return ag ? (await ctxRest(state).get(`agreement_versions?agreement_id=eq.${ag.id}&order=version.desc&limit=1&select=terms`))[0] : null;
    };
    let ver = null;
    await until(async () => { ver = await zoneOf(); return Boolean(ver?.terms?.clientZone); }, 5000);
    const z = ver?.terms?.clientZone;
    rec.note('found', `${words.replace(/\n+/g, ' · ')} → ${z}`);
    if (!z) rec.wrong('place-picked-but-no-zone', words);
    else if (offsets(z) !== offsets(s.facts.place.zone)) rec.wrong('place-found-in-another-zone', `"${typed}" chose ${words.split('\n')[0]} (${z}), not ${s.facts.place.zone}`);
  },

  async booking({ page, s, rec, app, state }) {
    const f = s.facts;
    await page.goto(`${app}/coach/clients/${state.clientId}`);
    await page.getByText('Book a coaching session').first().click(); rec.step('Book a coaching session');
    const dlg = page.getByRole('dialog', { name: 'Book a call' });
    await dlg.getByRole('radio').filter({ hasText: /\d\d:\d\d/ }).first().waitFor({ timeout: 8000 });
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
      await dlg.getByText('Choose my own time').click(); rec.step('Choose my own time');
      await dlg.getByRole('button', { name: /^When\?/ }).first().click(); rec.step('opened the date');
      const { pickDay } = await import('./booking.mjs');
      await pickDay(page, page, DAY[s.values.when], rec);
      await dlg.getByLabel('Starts').fill('14:00'); rec.step('typed the time');
      await page.waitForTimeout(400);
      const at = instantIn(DAY[s.values.when], '14:00', coachZone);
      const theirs = wallIn(at, f.place.zone).time;
      const text = await dlg.innerText();
      if (f.place.zone !== coachZone && !both(theirs).some((w) => text.includes(w))) rec.workaround('own-time-not-shown-in-their-zone', `${DAY[s.values.when]} 14:00 London is ${theirs} for ${f.place.label}; the panel doesn't say`);
    }
    rec.setBest(s.values.when !== 'ordinary' ? 4 : 1);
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
    void coachId;
  },
};
const ctxRest = (state) => state.rest;

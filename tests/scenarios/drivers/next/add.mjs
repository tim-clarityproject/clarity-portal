// Screen driver: Add client, as `next` draws it (8b38a746; follow-up 17, item 2, on follow-up 16's parts): Clients ›
// Add a client › Quick add › "Add their details too" opens one guided panel, a question at a time, in the step frame (B64: the progress line, Back at the top left, Skip
// for now only where Next would be blocked; the driver presses Next and Done by their data-action, as before):
//   1 who    name, email and mobile; Add client saves them at once
//   2 where  the time zone search (ZoneSearch: any city, state, country, abbreviation or zone name) and Frequent traveller
//   3 pays   themselves, or an organisation picked from a search or made in place with its billing contact
// Steps 4 and 5 (the engagement's kind and how they're invoiced) are the setup driver's. Pipedrive's Add person holds
// the organisation too, so "who pays" is counted here, beside the name, as the best tool counts it (benchmarks.md).
// The panel's inputs carry data-step, data-field and data-action (ClientPanels.jsx), so they're reached by those.
import { esc, until } from '../../lib/util.mjs';

/** Opens a drop-down by its label and picks the option whose words match; counts two steps. Returns the words picked or null. */
export async function pickFrom(page, scope, label, wants, rec) {
  const box = scope.getByRole('combobox', { name: label }).first();
  if (!(await box.count())) return { missing: 'control' };
  const words = await openList(page, box, rec, label);
  for (const want of [].concat(wants)) {
    const i = words.findIndex((o) => (want instanceof RegExp ? want.test(o) : o === want));
    if (i >= 0) { await listOptions(page).nth(i).click(); rec.step(`picked ${words[i]}`); return { picked: words[i], options: words, which: want }; }
  }
  await box.click(); // closes the list only (Escape would close the panel too)
  return { missing: 'option', options: words };
}
const listOptions = (page) => page.locator('.ds-listbox [role="option"]');
async function openList(page, box, rec, label) {
  await box.click(); rec.step(`opened ${label}`);
  await page.locator('.ds-listbox').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(150);
  return (await listOptions(page).allInnerTexts()).map((o) => o.split('\n')[0].trim());
}

/** A zone's two offsets (January and July), so two zones that keep the same clock compare equal. */
export const offsetsOf = (z) => (z ? ['2027-01-15T12:00:00Z', '2027-07-15T12:00:00Z'].map((d) => new Intl.DateTimeFormat('en-GB', { timeZone: z, timeZoneName: 'longOffset' }).formatToParts(new Date(d)).find((x) => x.type === 'timeZoneName').value).join(' ') : null);

/**
 * The one time zone search (follow-up 16): types what the scenario types and picks the first result whose words name
 * what was typed. Two steps (type, choose), as Google Calendar's. Returns { words } or null when nothing is found.
 * `box`: the search box (role combobox inside a .ds-zs).
 */
export async function searchZone(page, box, typed, rec, what = 'the place', place = null) {
  await box.click();
  await box.fill(typed); rec.step(`typed ${what}`);
  const list = page.locator(`#${await box.getAttribute('aria-controls')}`);
  // The places load as their own chunk the first time the box is used: "Looking…" until then.
  await until(async () => (await list.locator('[role="option"]').count()) > 0 || /Nothing matches/.test(await list.innerText().catch(() => '')), 8000);
  const options = list.locator('[role="option"]');
  if (!(await options.count())) { await box.press('Escape').catch(() => {}); return null; }
  // As a person reads the list: the row that names the client's own state or country, else the first.
  const all = (await options.allInnerTexts().catch(() => [])).map((t) => t.replace(/\s+/g, ' ').trim());
  const near = place ? placeWords(place) : [];
  // The most particular words first (the state, then the country), as a person scans for their own.
  let i = -1;
  for (const w of near) { i = all.findIndex((t) => t.split(' · ')[0].includes(w)); if (i >= 0) break; }
  if (i < 0) i = 0;
  await options.nth(i).click(); rec.step(`picked ${what}`);
  return { words: all[i], all: all.slice(0, 5) };
}

/** The words a person looks for in a result row: the place's state or country ("Western Australia", "Iowa", "UK"). */
export const placeWords = (place) => {
  const rest = place.label.replace(/\s*\(.*\)$/, '').split(', ').slice(1);
  const also = { UK: ['United Kingdom', 'England'], US: ['United States'], UAE: ['United Arab Emirates'] };
  // The state or country first, then the city itself (a row of the zone named by its city: "Phoenix · Mountain Standard
  // Time"), then the country and its other names.
  return [rest[0], place.search, ...rest.slice(1), ...rest.flatMap((w) => also[w] || [])].filter(Boolean);
};

/** Opens a fold on the client page unless the device already keeps it open (folds remember, per device). */
export async function openFold(page, name, rec, what) {
  const head = page.getByRole('button', { name }).first();
  await head.waitFor();
  if ((await head.getAttribute('aria-expanded')) !== 'true') { await head.click(); rec.step(what); }
}

/** Types an organisation's name in an organisation search and picks it, or makes it in place: two steps. */
async function pickOrMake(page, box, name, rec, what) {
  await box.click();
  await box.fill(name); rec.step(`typed ${what}`);
  const list = page.locator(`#${await box.getAttribute('aria-controls')}`);
  await until(async () => (await list.locator('[role="option"]').count()) > 0, 4000);
  const same = list.locator('[role="option"]').filter({ hasText: new RegExp(`^${esc(name)}$`) }).first();
  if (await same.count()) { await same.click(); rec.step(`picked ${what}`); return; }
  const made = list.locator('[role="option"]').filter({ hasText: /as a new organisation/ }).first();
  if (!(await made.count())) throw new Error(`no way to pick or make ${name}`);
  await made.click(); rec.step(`made ${what}`);
}

export const setupPanel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
export const stepOf = async (page) => setupPanel(page).locator('[data-step]').first().getAttribute('data-step').catch(() => null);
/** Presses the panel's Next (or Add client, Done) and waits for the next step. */
export async function press(page, action, rec, what) {
  const before = await stepOf(page);
  await setupPanel(page).locator(`[data-action="${action}"]`).click(); rec.step(what || action);
  return until(async () => (await stepOf(page)) !== before || !(await setupPanel(page).isVisible().catch(() => false)), 8000);
}

export default async function add({ page, s, rec, app, rest, state }) {
  const f = s.facts;
  const v = s.values;
  const p = f.person;
  await page.goto(`${app}/coach/clients`);
  const addLink = page.locator('.ds-addlink[aria-label="Add a client"]').first();
  await addLink.waitFor({ timeout: 30000 });
  await addLink.click(); rec.step('Add a client');
  await page.locator('#cc-add-client .ds-qa-box').fill(p.name); rec.step('typed the name');
  await page.getByRole('button', { name: 'Add their details too', exact: true }).click(); rec.step('Add their details too');
  const dlg = setupPanel(page);
  await dlg.locator('[data-step="who"]').waitFor();

  // 1 Who are they?
  const name = dlg.locator('[data-field="name"] input');
  if ((await name.inputValue()) !== p.name) { await name.fill(p.name); rec.step('typed the name again'); }
  await dlg.locator('[data-field="email"] input').fill(p.email); rec.step('typed the email');
  if (p.mobile) {
    const mob = dlg.locator('[data-field="mobile"] input');
    if (await mob.count()) { await mob.fill(p.mobile); rec.step('typed the mobile'); } else rec.workaround('no-mobile-field', p.mobile);
  }
  // The assistant's address, copied on the client's emails (cycle 3: Copy emails to, 104's cc_email).
  if (p.assistantEmail) {
    const cc = dlg.locator('[data-field="cc-email"] input');
    if (await cc.count()) { await cc.fill(p.assistantEmail); rec.step('typed the assistant’s email'); }
    else rec.workaround('no-second-email', `the assistant's address (${p.assistantEmail}) has nowhere to go`);
  }
  // Where they work (cycle 3: Works at, the client's own organisation), when an organisation is part of the story.
  const withOrg = ['organisation', 'split', 'sponsor'].includes(v.payer);
  if (withOrg) {
    const box = dlg.locator('[data-field="employer"] input[role="combobox"]');
    if (await box.count()) await pickOrMake(page, box, f.organisation, rec, 'the employer');
    else if (v.payer === 'sponsor') rec.workaround('sponsor-is-not-the-employer', `${f.sponsor} pays but ${p.name} works for ${f.organisation}; the client has one organisation`);
  }
  if (!(await press(page, 'add-client', rec, 'Add client'))) {
    const problem = await dlg.locator('.cc-problem').first().innerText().catch(() => '');
    throw new Error(`Add client stayed on its first step: ${problem}`);
  }

  // 2 Where are they? The search, by the client's own place.
  const zoneBox = dlg.locator('[data-field="zone"] input[role="combobox"]');
  await zoneBox.waitFor();
  let found = await searchZone(page, zoneBox, f.place.search, rec, 'the place', f.place);
  if (!found) {
    found = await searchZone(page, zoneBox, f.place.region, rec, 'the region', f.place);
    if (found) rec.workaround('zone-found-only-by-region', `${f.place.search} not found; ${f.place.region} was`);
    else rec.workaround('zone-missing', `${f.place.label} (${f.place.zone}): neither "${f.place.search}" nor "${f.place.region}" finds a place`);
  }
  state.zoneWords = found?.words || null;
  rec.note('zoneFound', found?.all || []);
  if (f.place.away) {
    const sw = dlg.locator('[data-field="traveller"]').getByRole('switch');
    if (await sw.count()) { await sw.click(); rec.step('Frequent traveller'); } else rec.workaround('no-traveller-flag', f.place.label);
  }
  await press(page, 'next', rec, 'Next');

  // 3 Who pays? Themselves (the default), or an organisation picked from a search or made in place.
  await dlg.locator('[data-step="pays"]').waitFor();
  const funderName = v.payer === 'sponsor' ? f.sponsor : f.organisation;
  if (withOrg) {
    // A shared cost (114): Who pays? Both, the organisation's share 50% by default (half each, the scenario's split).
    if (v.payer === 'split') { await dlg.locator('[data-field="funder"]').getByRole('radio', { name: 'Both' }).click(); rec.step('Both'); }
    else { await dlg.locator('[data-field="funder"]').getByRole('radio', { name: 'An organisation' }).click(); rec.step('An organisation'); }
    const box = dlg.locator('[data-field="organisation"] input[role="combobox"]');
    await box.waitFor();
    // Who pays starts as where they work: picked again only when another organisation funds (a sponsor).
    if ((await box.inputValue()) !== funderName) await pickOrMake(page, box, funderName, rec, 'the organisation');
    // Its billing email, where its record has none: the invoices for this coaching go there (HubSpot's company record).
    const billing = dlg.locator('[data-field="billing-email"] input');
    if (await billing.count()) { await billing.fill(`accounts.s${f.n}@example.com`); rec.step('typed the billing email'); }
  }
  state.funder = ['organisation', 'split', 'sponsor'].includes(v.payer) ? funderName : null;
  await press(page, 'next', rec, 'Next');
  await dlg.locator('[data-step="kind"]').waitFor();
  state.clientId = null;

  // What was kept so far, read back as the coach.
  let row = null;
  await until(async () => { [row] = await rest.get(`client_profiles?email=eq.${encodeURIComponent(p.email)}&select=*`); return Boolean(row) && (!found || row.time_zone); }, 8000);
  if (!row) { rec.wrong('client-not-saved', p.name); state.stop = true; return; }
  state.clientId = row.id;
  if (row.name !== p.name) rec.wrong('name-changed', `${JSON.stringify(p.name)} kept as ${JSON.stringify(row.name)}`);
  if ((row.email || '') !== p.email) rec.wrong('email-not-kept', `${p.email} kept as ${row.email}`);
  if (p.mobile && (row.mobile || '').replace(/\s/g, '') !== p.mobile.replace(/\s/g, '')) rec.wrong('mobile-not-kept', `${p.mobile} kept as ${row.mobile}`);
  if (found && offsetsOf(row.time_zone) !== offsetsOf(f.place.zone)) rec.wrong('zone-kept-wrong', `${f.place.label}: picked "${found.words}", kept ${row.time_zone}`);
  if (f.place.away && !row.frequent_traveller) rec.wrong('traveller-not-kept', f.place.label);
  if (p.assistantEmail && (row.cc_email || '') !== p.assistantEmail.toLowerCase()) rec.wrong('second-email-not-kept', `${p.assistantEmail} kept as ${row.cc_email}`);
  if (withOrg && row.organisation_id) {
    const [org] = await rest.get(`organisations?id=eq.${row.organisation_id}&select=name`);
    if (org?.name !== f.organisation) rec.wrong('employer-kept-wrong', `${p.name} works for ${f.organisation}, kept ${org?.name}`);
  }
  state.profile = row;
  state.coach = { id: row.coach_id };
  state.inSetUp = true;
}

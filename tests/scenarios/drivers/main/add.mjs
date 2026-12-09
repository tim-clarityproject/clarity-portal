// Screen driver: Add client, as main draws it on 7 Dec 2026 (Clients › Add a client › Quick add › Add their details too,
// then the client page's Details fold for a mobile). A later branch that changes Add client swaps this file only.
import { esc, until } from '../../lib/util.mjs';

/**
 * Where a zone can be found in main's short list. `label` is the list's word for the zone itself; `proxy` a different
 * place with the same clock (finding the client by it is a workaround); none at all means the zone can't be recorded.
 */
const ZONE_WORDS = {
  'Europe/London': { label: 'UK' }, 'America/New_York': { label: 'New York' }, 'America/Chicago': { label: 'Chicago' },
  'America/Phoenix': { label: 'Phoenix' }, 'America/Los_Angeles': { label: 'Los Angeles' }, 'America/Toronto': { label: 'Toronto' },
  'America/Edmonton': { proxy: 'Denver' }, 'Asia/Dubai': { label: 'Dubai' }, 'Asia/Kolkata': { label: 'India' },
  'Australia/Perth': {}, 'Pacific/Auckland': { label: 'Auckland' },
};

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
/** Opens a drop-down and reads its options once they're drawn. */
async function openList(page, box, rec, label) {
  await box.click(); rec.step(`opened ${label}`);
  await page.locator('.ds-listbox').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(150);
  return (await listOptions(page).allInnerTexts()).map((o) => o.split('\n')[0].trim());
}

/** The place: findable by the client's own place, only by another place with the same clock, or not at all. */
export async function chooseZone(page, scope, label, place, rec) {
  const box = scope.getByRole('combobox', { name: label }).first();
  if (!(await box.count())) { rec.workaround('no-time-zone-field', `${place.label}: nowhere to record the zone`); return null; }
  const words = await openList(page, box, rec, label);
  // Clean only when the place the client gives (its city, or its region) is what the list offers.
  let i = words.findIndex((o) => new RegExp(`\\b(${esc(place.search)}|${esc(place.region)})\\b`, 'i').test(o));
  if (i >= 0) { await listOptions(page).nth(i).click(); rec.step('picked the zone'); return words[i]; }
  const known = ZONE_WORDS[place.zone] || {};
  const fallback = known.label || known.proxy;
  i = fallback ? words.indexOf(fallback) : -1;
  if (i >= 0) {
    await listOptions(page).nth(i).click(); rec.step('picked the zone');
    rec.workaround('zone-found-only-by-another-place', `${place.label} isn't in the list: chose "${words[i]}" for ${place.zone}`);
    return words[i];
  }
  await box.click();
  rec.workaround('zone-missing', `${place.label} (${place.zone}): no entry in the list keeps its clock, so the zone isn't recorded`);
  return null;
}

/** Opens a fold on the client page unless the device already keeps it open (folds remember, per device). */
export async function openFold(page, name, rec, what) {
  const head = page.getByRole('button', { name }).first();
  await head.waitFor();
  if ((await head.getAttribute('aria-expanded')) !== 'true') { await head.click(); rec.step(what); }
}

export default async function add({ page, s, rec, app, rest, state }) {
  const f = s.facts;
  const p = f.person;
  await page.goto(`${app}/coach/clients`);
  const addLink = page.getByRole('button', { name: 'Add a client' }).first();
  await addLink.waitFor({ timeout: 30000 });
  await addLink.click(); rec.step('Add a client');
  await page.locator('#cc-add-client input').fill(p.name); rec.step('typed the name');
  const more = page.getByRole('button', { name: /details too/i });
  await more.click(); rec.step('Add their details too');
  const dlg = page.getByRole('dialog', { name: 'Add client' });
  await dlg.waitFor();
  await dlg.getByLabel('Email', { exact: true }).fill(p.email); rec.step('typed the email');
  if (p.assistantEmail) rec.workaround('no-second-email', `the assistant's address (${p.assistantEmail}) has nowhere to go`);
  if (f.organisation) {
    const got = await pickFrom(page, dlg, 'Organisation', [f.organisation, 'A new organisation'], rec);
    if (got.picked === 'A new organisation') { await dlg.getByLabel('The organisation’s name').fill(f.organisation); rec.step('typed the organisation'); }
    else if (!got.picked) rec.workaround('organisation-not-recordable', f.organisation);
  }
  state.zoneWords = await chooseZone(page, dlg, 'Time zone', f.place, rec);
  if (f.place.away) {
    const sw = dlg.getByRole('switch', { name: /Frequent traveller/ });
    if (await sw.count()) { await sw.click(); rec.step('Frequent traveller'); } else rec.workaround('no-traveller-flag', f.place.label);
  }
  await dlg.getByRole('button', { name: 'Add client' }).click(); rec.step('Add client');
  await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/, { timeout: 15000 });
  state.clientId = page.url().match(/clients\/([0-9a-f-]{36})/)[1];

  // A mobile: not in Add client; the client page's Details fold has one.
  if (p.mobile) {
    await openFold(page, /^Details/, rec, 'opened Details');
    const row = page.locator('main').getByText('Mobile', { exact: true }).first();
    if (!(await row.count())) rec.workaround('no-mobile-field', p.mobile);
    else {
      // The Add beside Mobile: the first button after the word in the fold.
      const btn = page.locator('main').locator('xpath=//*[normalize-space(text())="Mobile"]/following::button[1]').first();
      await btn.click(); rec.step('Add mobile');
      await page.waitForTimeout(250);
      const box = page.locator('input:focus').first();
      await box.fill(p.mobile); rec.step('typed the mobile');
      await page.keyboard.press('Enter'); rec.step('Enter');
    }
  }

  // What was kept, read back as the coach.
  let row = null;
  await until(async () => { [row] = await rest.get(`client_profiles?id=eq.${state.clientId}&select=*`); return Boolean(row) && (!p.mobile || row.mobile); }, 6000);
  if (!row) { rec.wrong('client-not-saved', p.name); return; }
  if (row.name !== p.name) rec.wrong('name-changed', `${JSON.stringify(p.name)} kept as ${JSON.stringify(row.name)}`);
  if ((row.email || '') !== p.email) rec.wrong('email-not-kept', `${p.email} kept as ${row.email}`);
  if (p.mobile && (row.mobile || '').replace(/\s/g, '') !== p.mobile.replace(/\s/g, '')) rec.wrong('mobile-not-kept', `${p.mobile} kept as ${row.mobile}`);
  if (state.zoneWords) {
    const offsetOf = (z) => (z ? new Intl.DateTimeFormat('en-GB', { timeZone: z, timeZoneName: 'longOffset' }).formatToParts(new Date('2027-01-15T12:00:00Z')).find((x) => x.type === 'timeZoneName').value
      + new Intl.DateTimeFormat('en-GB', { timeZone: z, timeZoneName: 'longOffset' }).formatToParts(new Date('2027-07-15T12:00:00Z')).find((x) => x.type === 'timeZoneName').value : null);
    if (offsetOf(row.time_zone) !== offsetOf(f.place.zone)) rec.wrong('zone-kept-wrong', `${f.place.label} kept as ${row.time_zone}`);
  }
  state.profile = row;
  state.coach = { id: row.coach_id };
}

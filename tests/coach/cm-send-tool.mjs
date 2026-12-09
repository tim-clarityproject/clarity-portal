// CM, the coach menu by who people are, and Send a tool to a person (build list CM; NEXT.md 7 Dec 20:30 item 9 and
// 8 Dec 00:35 answer 7; migration 116), in the browser on the LOCAL STAND-IN only, at 1280 and 390, as Alex Morgan
// (the owner of seed part 6's practice) and Maya (an associate). Done means the job was done (working rule 1): each
// send is pressed as a coach would, and what went out is read back from the stand-in's sent file (STANDIN_SENT), the
// copied link and code from the clipboard.
//
//   menu      the owner's menu is Today, Calendar, To-dos, Needs you · Clients, Leads, Contacts · Finances (laptop menu
//             at 1280, More's menu at 390); no Guests, no Network; an associate's has no Leads or Contacts
//   moved     /coach/guests opens Leads narrowed to "Sent a tool"; /coach/network?tab=map opens Contacts' map; an
//             associate's /coach/guests opens their Clients
//   person    Sam Carter's page › Tools sent › Add a tool to send: no email box (his is on his record); Get unstuck;
//             Make the link; Copy link and code; "Email it to Sam" sends: the sent file holds one email to Sam's own
//             address, "Get unstuck, from <coach's full name>", from the coach's full name, Reply-To the coach's email,
//             with the same link and code as were copied; the row says Emailed and offers "Email it to Sam again"
//   search    Search › Send a tool › Someone new (a name and an email) › Give difficult feedback: they join Leads
//             ("Sent a tool"), and Leads' Sent a tool lists them
//   quick     Leads › Add a lead › a name › "Send them a tool": the name carried over, their email asked once
//   contact   Contacts › Harriet Moss › Tools sent › Send a tool: the link is Harriet's (a contact's), no email typed
//   migrated  a link made the old way (an email, no person; 078's guest_link_create) is moved by 116's own step
//             (_guest_links_to_people, as 116 run again does): the person is a lead, Sent a tool, listed in Leads, the
//             link still copies with its own code
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54680 APP_URL=http://127.0.0.1:4780 STANDIN_SENT=<file> [SIZES=1280,390] \
//     [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/coach/cm-send-tool.mjs
//   (or through the runner: tests/suites/run-suites.mjs --only cm-send-tool)
// Everything it makes is for an address at cm-send-tool.invalid, or a link on seed part 6's people made in this run,
// and is deleted at the end. Prints page words and counts only, never a token, a code or a whole link.
import { mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54680';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4780').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) {
  console.error('The CM suite runs on the local stand-in only.');
  process.exit(2);
}
const SENT_FILE = process.env.STANDIN_SENT;
if (!SENT_FILE) { console.error('Give STANDIN_SENT: the file the stand-in writes its emails to.'); process.exit(2); }
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const SHOTS = process.env.SHOTS || join(tmpdir(), 'clarity-cm-send-tool');
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const ASSOCIATE = 'local-coach-two@example.com';
const SAM = '5eed0600-0002-4000-8000-000000000001';
const HARRIET = '5eed0600-000f-4000-8000-000000000001';
const DOMAIN = 'cm-send-tool.invalid';
const STARTED = new Date(Date.now() - 1000).toISOString();

// The stand-in's one database connection is shared with PostgREST, so a check asked while the page's own request holds
// the signed-in role can be refused ("permission denied"): asked again a moment later, as the database's owner.
const sql = async (q) => {
  for (let i = 0; i < 8; i += 1) {
    const a = await (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
    if (Array.isArray(a)) return a;
    if (!/permission denied/i.test(String(a?.error || '')) || i === 7) { console.log(`  (sql said: ${String(a?.error || '').slice(0, 200)})`); return []; }
    await new Promise((r) => { setTimeout(r, 300); });
  }
  return [];
};
const exec = async (q) => {
  for (let i = 0; i < 8; i += 1) {
    const a = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
    if (a?.ok || !/permission denied/i.test(String(a?.error || ''))) return a;
    await new Promise((r) => { setTimeout(r, 300); });
  }
  return { ok: false };
};
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
const sentNow = () => { try { return JSON.parse(readFileSync(SENT_FILE, 'utf8')); } catch { return []; } };
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  ok ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const shape = (t) => String(t || '').replace(/[0-9a-f]{32,}/g, '<token>').replace(/\b[A-Z2-9]{6}\b/g, '<code>');
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const mineLinks = `(created_at >= '${STARTED}' or for_email like '%@${DOMAIN}')`;
const cleanUp = () => exec(`delete from public.guest_link_attempts where link_id in (select id from public.guest_links where ${mineLinks});
  delete from public.guest_items where link_id in (select id from public.guest_links where ${mineLinks});
  delete from public.guest_visits where link_id in (select id from public.guest_links where ${mineLinks});
  delete from public.guest_links where ${mineLinks};
  delete from public.coach_leads where email like '%@${DOMAIN}';`);

const owner = (await sql(`select c.id, c.full_name, c.display_first_name, c.email from public.coaches c join auth.users u on u.id = c.user_id where u.email = '${OWNER}' and c.role = 'owner'`))[0];
const sam = (await sql(`select name, email from public.client_profiles where id = '${SAM}'`))[0];
const harriet = (await sql(`select name, email from public.network_people where id = '${HARRIET}'`))[0];
if (!owner || !sam?.email || !harriet) { console.error('The stand-in needs seed parts 5 and 6 (Alex Morgan’s practice) and 116.'); process.exit(2); }
// The reply address the email carries: the coach's own (094's coaches.email), set for this run if the seed has none.
const replyTo = owner.email || `alex@${DOMAIN}`;
if (!owner.email) await exec(`update public.coaches set email = '${replyTo}' where id = '${owner.id}';`);
await cleanUp();

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function contextFor(width, email) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: 'Europe/London', locale: 'en-GB', serviceWorkers: 'block' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: APP });
  const s = await sessionOf(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(`${width}: ${String(e.message).slice(0, 160)}`));
  return { ctx, page };
}
const ready = (page) => page.locator('#cc-main[data-first-screen="ready"]').waitFor({ timeout: 30000 }).catch(() => {});
const panel = (page) => page.getByRole('dialog').last();
// A panel's close steps the browser Back over the history entry it added (panelHistory.js); a page.goto in that moment
// is aborted by it (cycle 22, 390: net::ERR_ABORTED), so the next address waits for the panel to have gone.
const panelGone = async (page) => {
  await page.waitForFunction(() => !document.querySelector('.ds-modal--shown'), null, { timeout: 10000 }).catch(() => {});
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(300);
};
/** The menu's groups, each its items' names: the laptop's column, or More's menu on a phone. */
async function menuGroups(page, phone) {
  if (phone) {
    await page.locator('[data-coach-tabbar]').getByRole('button', { name: 'More' }).click();
    await page.locator('#ds-phone-menu').waitFor();
  }
  const root = phone ? page.locator('#ds-phone-menu') : page.locator('.ds-frame-side .ds-menu').first();
  const groups = await root.locator('.ds-mgroup').evaluateAll((gs) => gs.map((g) => [...g.querySelectorAll('.ds-mi')].map((a) => a.textContent.trim())));
  if (phone) await page.keyboard.press('Escape');
  return groups;
}
async function searchSend(page) {
  await page.getByRole('button', { name: 'Search', exact: true }).first().click();
  await page.getByRole('combobox', { name: 'Search everything' }).fill('Send a tool');
  await page.getByRole('option', { name: /^Send a tool/ }).first().click();
  await panel(page).getByRole('button', { name: 'Make the link' }).waitFor();
}

try {
  for (const width of SIZES) {
    const phone = width < 600;
    const { ctx, page } = await contextFor(width, OWNER);

    // ---------------------------------------------------------------- menu
    await page.goto(`${APP}/coach`);
    await ready(page); await settle(page);
    const groups = await menuGroups(page, phone);
    const flat = groups.flat();
    check(`${width} menu: Today, Calendar, To-dos, Needs you · Clients, Leads, Contacts · Finances`,
      JSON.stringify(groups.slice(0, 3)) === JSON.stringify([['Today', 'Calendar', 'To-dos', 'Needs you'], ['Clients', 'Leads', 'Contacts'], ['Finances']]), JSON.stringify(groups));
    check(`${width} menu: no Guests and no Network`, !flat.includes('Guests') && !flat.includes('Network'), flat.join(', '));
    await page.screenshot({ path: join(SHOTS, `cm-menu-owner-${width}.png`) });

    // ---------------------------------------------------------------- moved addresses
    await page.goto(`${APP}/coach/guests`);
    await page.waitForURL(/\/coach\/leads/, { timeout: 20000 }).catch(() => {});
    await settle(page, 800);
    check(`${width} moved: Guests opens Leads, narrowed to Sent a tool`, new URL(page.url()).pathname === '/coach/leads' && (await page.locator('main').innerText()).includes('Sent a tool:'), page.url());
    await page.screenshot({ path: join(SHOTS, `cm-guests-moved-${width}.png`) });
    await page.goto(`${APP}/coach/network?tab=map`);
    await page.waitForURL(/\/coach\/contacts/, { timeout: 20000 }).catch(() => {});
    await settle(page);
    const contactsTitle = (await page.locator('main h1').first().innerText().catch(() => '')).trim();
    check(`${width} moved: Network's map opens Contacts' map`, new URL(page.url()).pathname === '/coach/contacts' && new URL(page.url()).searchParams.get('tab') === 'map' && /contacts/i.test(contactsTitle), `${page.url()} ${contactsTitle}`);

    // ---------------------------------------------------------------- person: a client's page, Email it
    await page.goto(`${APP}/coach/clients/${SAM}`);
    const card = page.locator('.cc-tools-sent');
    await card.waitFor({ timeout: 30000 });
    await settle(page);
    await card.getByRole('button', { name: 'Add a tool to send' }).click();
    const p1 = panel(page);
    await p1.getByRole('button', { name: 'Make the link' }).waitFor();
    check(`${width} person: the panel is for Sam, with no email box and no Who is it for`, /send a tool to sam/i.test(await p1.innerText()) && await p1.getByLabel('What’s their email?').count() === 0 && !/who is it for/i.test(await p1.innerText()), (await p1.innerText()).slice(0, 160));
    await p1.getByRole('radio', { name: /Get unstuck/ }).click();
    await p1.getByRole('button', { name: 'Make the link' }).click();
    await p1.locator('.ds-address').first().waitFor({ timeout: 15000 });
    const shown = (await p1.locator('.ds-address').first().innerText()).trim();
    const code = (await p1.getByText(/^[A-Z2-9]{6}$/).first().innerText().catch(() => '')).trim();
    await page.evaluate(() => navigator.clipboard.writeText(''));
    await p1.getByRole('button', { name: 'Copy link and code' }).click();
    await page.waitForTimeout(300);
    const words = await page.evaluate(() => navigator.clipboard.readText());
    check(`${width} person: Copy link and code copies the tool, the coach, the link and the code`, words === `Get unstuck, from ${owner.full_name}: ${shown} Your access code: ${code}`, shape(words));
    // A toast never covers content or buttons (h11; cycle 6, h12): Copy's toast rises above the sheet's foot on a phone,
    // so Email it is what's seen and pressed there while the toast shows.
    const emailIt = p1.getByRole('button', { name: 'Email it to Sam' });
    const seen = await emailIt.evaluate((el) => { const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return Boolean(top && (top === el || el.contains(top))); });
    check(`${width} person: Copy's toast leaves Email it in view and pressable`, seen);
    const before = sentNow().length;
    await emailIt.click();
    await p1.getByText('Emailed to Sam.').first().waitFor({ timeout: 15000 }).catch(() => {});
    const mails = sentNow().slice(before);
    const m = mails[0] || {};
    const path = (u) => { try { return new URL(u).pathname; } catch { return ''; } };
    check(`${width} person: Email it sends one email, to Sam's own address`, mails.length === 1 && m.kind === 'tool_link' && m.to === sam.email.toLowerCase(), JSON.stringify({ n: mails.length, to: m.to === sam.email.toLowerCase() }));
    check(`${width} person: from the coach's full name, replying to the coach, the tool and the coach named`, m.fromName === owner.full_name && m.replyTo === replyTo && m.subject === `Get unstuck, from ${owner.full_name}` && (m.words || []).includes(`${owner.full_name} has sent you a link to get unstuck.`), JSON.stringify({ fromName: m.fromName, subject: m.subject }));
    check(`${width} person: the email's link and code are the ones copied`, path(m.link) === path(shown) && /^\/guest\/[0-9a-f]{64}$/.test(path(m.link)) && JSON.stringify(m.details) === JSON.stringify([['Email', sam.email.toLowerCase()], ['Access code', code]]), shape(JSON.stringify({ link: m.link, details: m.details })));
    check(`${width} person: the email's text has the link and the code`, String(m.text || '').includes(path(shown)) && String(m.text || '').includes(code));
    const emailedAns = await sql(`select count(*)::int as n from public.guest_links where profile_id = '${SAM}' and created_at >= '${STARTED}' and emailed_at is not null`);
    const emailedRow = Array.isArray(emailedAns) ? emailedAns[0]?.n : JSON.stringify(emailedAns).slice(0, 200);
    check(`${width} person: the link is marked emailed`, emailedRow >= 1, String(emailedRow));
    check(`${width} person: the panel now offers Email it again`, await p1.getByRole('button', { name: 'Email it to Sam again' }).count() === 1);
    await page.screenshot({ path: join(SHOTS, `cm-person-emailed-${width}.png`) });
    await p1.getByRole('button', { name: 'Done' }).click();
    await card.getByText(/Emailed /).first().waitFor({ timeout: 10000 }).catch(() => {});
    const cardWords = await card.innerText();
    check(`${width} person: Tools sent's row says Emailed, with Copy link and code and Email it to Sam again`, /Emailed \w{3} \d{1,2} \w{3}\./.test(cardWords) && await card.getByRole('button', { name: /^Email it to Sam again, Get unstuck/ }).count() >= 1 && await card.getByRole('button', { name: 'Copy the link and code to Get unstuck' }).count() >= 1, cardWords.slice(0, 200));
    await page.screenshot({ path: join(SHOTS, `cm-person-card-${width}.png`) });

    // ---------------------------------------------------------------- search: someone new joins Leads
    const newName = `Priya Lansdowne ${width}`;
    const newEmail = `priya.${width}@${DOMAIN}`;
    await searchSend(page);
    const p2 = panel(page);
    check(`${width} search: Send a tool asks who it's for, with Someone new`, /who is it for\?/i.test(await p2.innerText()) && await p2.getByRole('radio', { name: 'Someone new' }).count() === 1);
    await p2.getByRole('button', { name: 'Make the link' }).click();
    check(`${width} search: pressed too early, it says what's missing`, (await p2.innerText()).includes('Choose who it’s for to carry on.'));
    await p2.getByRole('radio', { name: 'Someone new' }).click();
    await p2.getByLabel('What’s their name?').fill(newName);
    await p2.getByLabel('What’s their email?').fill(newEmail);
    await p2.getByRole('radio', { name: /Give difficult feedback/ }).click();
    await page.screenshot({ path: join(SHOTS, `cm-search-new-${width}.png`) });
    await p2.getByRole('button', { name: 'Make the link' }).click();
    await p2.locator('.ds-address').first().waitFor({ timeout: 15000 });
    const made = (await sql(`select l.id, l.source, l.name, (select count(*)::int from public.guest_links g where g.lead_id = l.id) as links from public.coach_leads l where l.email = '${newEmail}'`))[0];
    check(`${width} search: someone new is a lead, Sent a tool, with the link`, made?.source === 'tool' && made?.name === newName && made?.links === 1, JSON.stringify(made || {}));
    await p2.getByRole('button', { name: 'Done' }).click();
    await panelGone(page);
    // Searching for them by name offers them as a person to send to next time.
    await searchSend(page);
    await panel(page).getByRole('searchbox').fill('Lansdowne');
    await page.waitForTimeout(500);
    check(`${width} search: next time they are picked by name, a lead`, await panel(page).getByRole('radio', { name: new RegExp(newName) }).count() === 1);
    await page.keyboard.press('Escape');
    await page.goto(`${APP}/coach/guests`);
    await page.waitForURL(/\/coach\/leads/, { timeout: 20000 }).catch(() => {});
    await page.getByText(newName).first().waitFor({ timeout: 15000 }).catch(() => {});
    check(`${width} search: Leads' Sent a tool lists them`, (await page.locator('main').innerText()).includes(newName));
    await page.screenshot({ path: join(SHOTS, `cm-leads-sent-${width}.png`) });

    // ---------------------------------------------------------------- quick add: Send them a tool
    await page.getByRole('button', { name: 'Add a lead' }).first().click();
    const qName = `Tomasz Wierzbicki ${width}`;
    await page.getByRole('textbox', { name: 'Add lead: their name' }).first().fill(qName);
    await page.getByRole('button', { name: 'Send them a tool' }).click();
    const p3 = panel(page);
    await p3.getByRole('button', { name: 'Make the link' }).waitFor();
    check(`${width} quick add: Send them a tool carries the name over`, (await p3.getByLabel('What’s their name?').inputValue()) === qName);
    await p3.getByLabel('What’s their email?').fill(`tomasz.${width}@${DOMAIN}`);
    await p3.getByRole('radio', { name: /Individual Performance Plan/ }).click();
    await p3.getByRole('button', { name: 'Make the link' }).click();
    await p3.locator('.ds-address').first().waitFor({ timeout: 15000 });
    const q = (await sql(`select source, name from public.coach_leads where email = 'tomasz.${width}@${DOMAIN}'`))[0];
    check(`${width} quick add: they join Leads with their link`, q?.source === 'tool' && q?.name === qName, JSON.stringify(q || {}));
    await p3.getByRole('button', { name: 'Done' }).click();
    await panelGone(page);

    // ---------------------------------------------------------------- contact
    await page.goto(`${APP}/coach/contacts?person=${HARRIET}`);
    const cp = page.locator('.cc-net-person');
    await cp.getByRole('button', { name: 'Send a tool', exact: true }).waitFor({ timeout: 30000 });
    check(`${width} contact: Harriet's panel has Tools sent`, /tools sent/i.test(await cp.innerText()));
    await cp.getByRole('button', { name: 'Send a tool', exact: true }).click();
    const p4 = panel(page);
    await p4.getByRole('button', { name: 'Make the link' }).waitFor();
    check(`${width} contact: the panel is for Harriet, no email typed`, /send a tool to harriet/i.test(await p4.innerText()) && await p4.getByLabel('What’s their email?').count() === 0);
    await p4.getByRole('radio', { name: /Prepare for a difficult conversation/ }).click();
    await p4.getByRole('button', { name: 'Make the link' }).click();
    await p4.locator('.ds-address').first().waitFor({ timeout: 15000 });
    const hl = (await sql(`select count(*)::int as n from public.guest_links where network_person_id = '${HARRIET}' and created_at >= '${STARTED}' and for_email = '${harriet.email}'`))[0]?.n;
    check(`${width} contact: the link is Harriet's, to her own email`, hl >= 1, String(hl));
    await page.screenshot({ path: join(SHOTS, `cm-contact-made-${width}.png`) });
    await p4.getByRole('button', { name: 'Done' }).click();
    await panelGone(page);
    await ctx.close();
  }

  // ---------------------------------------------------------------- migrated: a link made the old way becomes a lead's
  {
    const ownerSession = await sessionOf(OWNER);
    const r = await fetch(`${API}/rest/v1/rpc/guest_link_create`, { method: 'POST', headers: { Authorization: `Bearer ${ownerSession.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_tool: 'grow', p_email: `old.guest@${DOMAIN}` }) });
    const old = await r.json().catch(() => ({}));
    check('migrated: an old-style link (an email, no person) is made', r.status === 200 && Boolean(old.link_id), String(r.status));
    await exec(`update public.guest_links set for_name = 'Odette' where id = '${old.link_id}';`);
    const moved = (await sql('select public._guest_links_to_people() as n'))[0]?.n;
    const lead = (await sql(`select l.id, l.source, l.name from public.coach_leads l join public.guest_links g on g.lead_id = l.id where g.id = '${old.link_id}'`))[0];
    check('migrated: 116\'s step makes them a lead, Sent a tool, named by the first name kept', moved >= 1 && lead?.source === 'tool' && lead?.name === 'Odette', JSON.stringify({ moved, lead }));
    const again = (await sql('select public._guest_links_to_people() as n'))[0]?.n;
    check('migrated: run again, nothing moves', again === 0, String(again));
    const copy = await fetch(`${API}/rest/v1/rpc/guest_link_copy`, { method: 'POST', headers: { Authorization: `Bearer ${ownerSession.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_link: old.link_id }) });
    const c = await copy.json().catch(() => ({}));
    check('migrated: the link still copies with its own code', c.ok === true && c.code === old.code && c.link_path === old.link_path);
    const { ctx, page } = await contextFor(1280, OWNER);
    await page.goto(`${APP}/coach/leads/${lead?.id}`);
    const card = page.locator('.cc-tools-sent');
    await card.getByText('Get unstuck').first().waitFor({ timeout: 30000 }).catch(() => {});
    check('migrated: their page lists the tool sent', (await card.innerText().catch(() => '')).includes('Get unstuck'));
    await page.screenshot({ path: join(SHOTS, 'cm-migrated-lead-1280.png') });
    await ctx.close();
  }

  // ---------------------------------------------------------------- the associate
  for (const width of SIZES) {
    const { ctx, page } = await contextFor(width, ASSOCIATE);
    await page.goto(`${APP}/coach`);
    await ready(page); await settle(page);
    const flat = (await menuGroups(page, width < 600)).flat();
    check(`${width} associate: no Leads, Contacts, Guests or Network in the menu`, !flat.some((x) => ['Leads', 'Contacts', 'Guests', 'Network'].includes(x)) && flat.includes('Clients'), flat.join(', '));
    await page.goto(`${APP}/coach/guests`);
    await page.waitForURL(/\/coach\/clients/, { timeout: 20000 }).catch(() => {});
    check(`${width} associate: Guests' old address opens their Clients`, new URL(page.url()).pathname === '/coach/clients', page.url());
    await searchSend(page);
    check(`${width} associate: Send a tool offers their clients, never Someone new`, await panel(page).getByRole('radio', { name: 'Someone new' }).count() === 0);
    const theirs = (await sql(`select count(*)::int as n from public.client_profiles p join public.coaches c on c.id = p.coach_id join auth.users u on u.id = c.user_id where u.email = '${ASSOCIATE}' and p.merged_into is null`))[0]?.n || 0;
    if (theirs === 0) check(`${width} associate: with no clients yet, the panel says so (no dead end of "No one matches")`, (await panel(page).innerText()).includes('You have no clients yet, so there’s no one to send a tool to.'));
    await page.screenshot({ path: join(SHOTS, `cm-associate-send-${width}.png`) });
    await ctx.close();
  }
  check('the browser: no page error', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  await cleanUp();
}
const left = (await sql(`select count(*)::int as n from public.guest_links where ${mineLinks}`))[0]?.n;
check('clean up: nothing the suite made is left', left === 0, String(left));
console.log(`CM: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);

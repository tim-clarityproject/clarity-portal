// Guest links for any tool, from the coach portal (the Friday pack, part 3; migration 078), on the local stand-in only.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54930 APP_URL=http://127.0.0.1:5930 \
//     node --import ./tests/scores/register.mjs tests/coach/guest-links.mjs
//
// 1. The API, straight: an associate can't make a link for the owner's client or lead, nor list theirs; the owner's
//    list holds an associate's link, which only its own coach can copy.
// 2. The browser, as the owner: on a client's page Send a tool makes a link (the link and code shown once), Copy link
//    puts the link and code on the clipboard in the one-click links' words, the row says where it stands, End this
//    link ends it with one confirm; on a lead's page the same. CM (116): the email is the person's own, never typed;
//    Guests' old address opens Leads narrowed to "Sent a tool"; search's Send a tool sends to someone new, who joins
//    Leads, and offers the Health Check.
// Everything it makes is for an address at guest-links-suite.invalid and is deleted at the end. Prints page words and
// counts only, never a token, a code or a real email.
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54930';
const APP = process.env.APP_URL || 'http://127.0.0.1:5930';
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) {
  console.error('The guest links suite runs on the local stand-in only.');
  process.exit(2);
}
const OWNER = 'local-coach-owner@example.com';
const ASSOCIATE = 'local-coach-two@example.com';
const CLIENT = process.env.CLIENT_ID || '5eed0600-0002-4000-8000-00000000000b';
const DOMAIN = 'guest-links-suite.invalid';

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${said}` : ''}`); } };
const STARTED = new Date(Date.now() - 1000).toISOString();
const mine = `(for_email like '%@${DOMAIN}' or created_at >= '${STARTED}')`;
const cleanUp = () => exec(`delete from public.guest_link_attempts where link_id in (select id from public.guest_links where ${mine});
  delete from public.guest_items where link_id in (select id from public.guest_links where ${mine});
  delete from public.guest_visits where link_id in (select id from public.guest_links where ${mine});
  delete from public.guest_links where ${mine};
  delete from public.coach_leads where email like '%@${DOMAIN}';
  delete from public.guest_link_attempts where link_id in (select id from public.guest_links where for_email like '%@${DOMAIN}');
  delete from public.guest_copy_sends where link_id in (select id from public.guest_links where for_email like '%@${DOMAIN}');
  delete from public.guest_items where link_id in (select id from public.guest_links where for_email like '%@${DOMAIN}');
  delete from public.guest_visits where link_id in (select id from public.guest_links where for_email like '%@${DOMAIN}');
  delete from public.guest_links where for_email like '%@${DOMAIN}';
  delete from public.alignment_sessions where respondent_email like '%@${DOMAIN}';`);

const rpc = async (session, fn, body) => {
  const r = await fetch(`${API}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}`, ...(session.anon_key ? { apikey: session.anon_key } : {}), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json().catch(() => null) };
};

const lead = (await sql(`select l.id from public.coach_leads l join public.coaches c on c.id = l.coach_id where c.role = 'owner' and l.merged_into is null order by l.created_at limit 1`))[0]?.id;
const associateFirst = (await sql(`select display_first_name from public.coaches where user_id = (select id from auth.users where email = '${ASSOCIATE}')`))[0]?.display_first_name;
if (!lead || !associateFirst) { console.error('The stand-in needs an owner’s lead and an associate coach.'); process.exit(2); }
await cleanUp();

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
try {
  const owner = await sessionOf(OWNER);
  const associate = await sessionOf(ASSOCIATE);

  // ---------------------------------------------------------------- 1. the API
  const theirs = await rpc(associate, 'guest_link_make', { p_tool: 'grow', p_email: `a@${DOMAIN}`, p_name: 'Ana', p_profile: CLIENT, p_lead: null });
  check('the API: an associate can’t make a link for the owner’s client', theirs.status >= 400 && theirs.body?.code === '42501', String(theirs.status));
  const theirLead = await rpc(associate, 'guest_link_make', { p_tool: 'grow', p_email: `a@${DOMAIN}`, p_name: 'Ana', p_profile: null, p_lead: lead });
  check('the API: an associate can’t make a link for the owner’s lead', theirLead.status >= 400, String(theirLead.status));
  const theirList = await rpc(associate, 'coach_guest_links', { p_profile: CLIENT, p_lead: null, p_limit: 10 });
  check('the API: an associate can’t list the owner’s client’s links', theirList.status >= 400, String(theirList.status));
  const own = await rpc(associate, 'guest_link_make', { p_tool: 'give-feedback', p_email: `ana@${DOMAIN}`, p_name: 'Ana', p_profile: null, p_lead: null });
  check('the API: an associate makes a link for someone with no page', own.status === 200 && /^\/guest\/[0-9a-f]{64}$/.test(own.body?.link_path || ''), String(own.status));
  const off = await rpc(associate, 'guest_link_make', { p_tool: 'pre-mortem', p_email: `ana@${DOMAIN}`, p_name: 'Ana', p_profile: null, p_lead: null });
  check('the API: a tool with no guest page can’t be sent', off.status >= 400, String(off.status));
  const ownerCopy = await rpc(owner, 'guest_link_copy', { p_link: own.body?.link_id });
  check('the API: the owner can’t copy an associate’s link', ownerCopy.status >= 400, String(ownerCopy.status));

  // ---------------------------------------------------------------- 2. the browser, as the owner
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(owner) });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)));
  // A navigation the page's own (a panel closing steps Back, a redirect) may cut short: asked again once it settles
  // (as h6-todos-contacts' go; the full suite of cycle 31 crashed here on net::ERR_ABORTED before its first check).
  const go = async (url) => {
    for (let i = 0; i < 3; i += 1) {
      try { await page.goto(url, { waitUntil: 'networkidle' }); return; } catch (e) { if (!/ERR_ABORTED|interrupted/i.test(String(e?.message)) || i === 2) throw e; await page.waitForTimeout(600); }
    }
  };
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  const panel = () => page.locator('.ds-modal--shown, [role="dialog"]').last();
  const openSearchSend = async () => {
    await page.getByRole('button', { name: 'Search', exact: true }).first().click();
    await page.getByRole('combobox', { name: 'Search everything' }).fill('Send a tool');
    await page.getByRole('option', { name: /^Send a tool/ }).first().click();
  };
  const sendFrom = async ({ tool, email, name = null, opener = 'Add a tool to send' }) => {
    if (opener === 'search') await openSearchSend(); else await page.getByRole('button', { name: opener, exact: true }).first().click();
    await panel().getByRole('button', { name: 'Make the link' }).waitFor();
    // Pressed too early, it says what's missing under the choice.
    await panel().getByRole('button', { name: 'Make the link' }).click();
    check('Send a tool: pressed too early, it says what’s missing', /Choose (a tool|who it’s for) to carry on\.|Type their name to carry on\./.test(await panel().innerText()));
    if (opener === 'search') { await panel().getByRole('radio', { name: 'Someone new' }).click(); }
    await panel().getByRole('radio', { name: new RegExp(tool) }).click();
    if (name != null) await panel().getByLabel('What’s their name?').fill(name);
    // CM: the email is the person's own, from their record; a box only for someone new (or a lead with none).
    if (email && await panel().getByLabel('What’s their email?').count()) await panel().getByLabel('What’s their email?').fill(email);
    check(`Send a tool (${tool}): no email box for a person with one on their record`, email || await panel().getByLabel('What’s their email?').count() === 0);
    await panel().getByRole('button', { name: 'Make the link' }).click();
    await panel().locator('.ds-address').first().waitFor({ timeout: 15000 });
    const shown = (await panel().locator('.ds-address').first().innerText()).trim();
    check(`Send a tool (${tool}): the link is shown once, with no email in it (fix list 4, w)`, /\/guest\/[0-9a-f]{64}$/.test(shown));
    check(`Send a tool (${tool}): one Copy, no row Copy and no explaining line (20:18)`, await panel().getByRole('button', { name: /^Copy/ }).count() === 1 && !(await panel().innerText()).includes('Copy link copies'));
    await panel().getByRole('button', { name: 'Copy link and code' }).click();
    const words = await clipboard();
    check(`Send a tool (${tool}): Copy link and code copies the tool, the link and the code`, words.startsWith(`${tool}, from `) && words.includes(shown) && /Your access code: [A-Z2-9]{6}$/.test(words));
    await panel().getByRole('button', { name: 'Done' }).click();
    // Done steps the browser Back over the history entry the panel added (panelHistory.js); a page.goto in that moment is
    // aborted by it (net::ERR_ABORTED, the full suite of cycle 31), so wait for the panel to have gone (as cm-send-tool).
    await page.waitForFunction(() => !document.querySelector('.ds-modal--shown') && !Number(window.history.state?.dsPanelDepth), null, { timeout: 10000 }).catch(() => {});
    await page.waitForLoadState('networkidle').catch(() => {});
  };

  // A client's page.
  await go(`${APP}/coach/clients/${CLIENT}`);
  const card = page.locator('.cc-tools-sent');
  await card.waitFor({ timeout: 20000 });
  check('a client’s page: Tools sent shows', /tools sent/i.test(await card.innerText()));
  const clientEmail = (await sql(`select email from public.client_profiles where id = '${CLIENT}'`))[0]?.email;
  await sendFrom({ tool: 'Give difficult feedback', email: null });
  await card.getByText('Not opened yet.').first().waitFor({ timeout: 10000 }).catch(() => {});
  const cardWords = await card.innerText();
  check('a client’s page: the row names the tool and where it stands', /Give difficult feedback/.test(cardWords) && /Link made \w{3} \d{1,2} \w{3}\. Not opened yet\./.test(cardWords));
  check('B61: a link the Portal didn’t email is never called Sent', !/\bSent \w{3} \d/.test(cardWords));
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await card.getByRole('button', { name: 'Copy the link and code to Give difficult feedback' }).first().click();
  await page.waitForTimeout(500);
  check('a client’s page: Copy link and code on the row copies it again, with no email in it', /\/guest\/[0-9a-f]{64} Your access code: [A-Z2-9]{6}$/.test(await clipboard()));
  await card.getByRole('button', { name: 'End the link to Give difficult feedback' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'End this link?' });
  await sheet.waitFor();
  check('End this link asks once, naming who', (await sheet.innerText()).includes('will need a new one to open it.'));
  await sheet.getByRole('button', { name: 'End this link' }).click();
  await card.getByText('Ended.').first().waitFor({ timeout: 10000 }).catch(() => {});
  check('End this link: the row says Ended. and can’t be copied', (await card.innerText()).includes('Ended.') && await card.getByRole('button', { name: 'Copy the link and code to Give difficult feedback' }).count() === 0);
  const ended = (await sql(`select count(*)::int as n from public.guest_links where profile_id = '${CLIENT}' and for_email = '${clientEmail}' and created_at >= '${STARTED}' and switched_off_at is not null and link_token is null`))[0]?.n;
  check('End this link: the database ended it and forgot its copy', ended === 1, String(ended));

  // A lead's page.
  await go(`${APP}/coach/leads/${lead}`);
  const leadCard = page.locator('.cc-tools-sent');
  await leadCard.waitFor({ timeout: 20000 });
  // Cycle 7, h3 (12:40 item 4): a lead's page sends a tool from its one row of actions (the card keeps no add of its own).
  await sendFrom({ tool: 'Get unstuck', email: null, opener: 'Send a tool' });
  await leadCard.getByText('Get unstuck').first().waitFor({ timeout: 10000 }).catch(() => {});
  check('a lead’s page: the link shows in Tools sent', (await leadCard.innerText()).includes('Get unstuck'));
  const leadRow = (await sql(`select count(*)::int as n from public.guest_links where lead_id = '${lead}' and created_at >= '${STARTED}'`))[0]?.n;
  check('a lead’s page: the link is the lead’s', leadRow === 1, String(leadRow));

  // Guests' old address (CM): Leads narrowed to "Sent a tool"; search's Send a tool sends to someone new, a lead now.
  await go(`${APP}/coach/guests`);
  await page.waitForURL(/\/coach\/leads/, { timeout: 15000 }).catch(() => {});
  check('Guests’ old address opens Leads', new URL(page.url()).pathname === '/coach/leads', page.url());
  const menu = (await page.locator('nav a, nav button').allInnerTexts()).map((t) => t.trim());
  check('Guests is out of the menu, Contacts in it', !menu.includes('Guests') && menu.includes('Contacts'), menu.join(', '));
  await sendFrom({ tool: 'Individual Performance Plan', email: `guest@${DOMAIN}`, name: 'Gwen Avery', opener: 'search' });
  const gwen = (await sql(`select l.id, l.source, l.name from public.coach_leads l where l.email = 'guest@${DOMAIN}'`))[0];
  check('someone new sent a tool joins Leads, Sent a tool', gwen?.source === 'tool' && gwen?.name === 'Gwen Avery', JSON.stringify(gwen || {}));
  await go(`${APP}/coach/guests`);
  await page.getByText('Gwen Avery').first().waitFor({ timeout: 15000 }).catch(() => {});
  const leadsWords = await page.locator('main').innerText();
  check('Leads, Sent a tool: lists Gwen, narrowed', leadsWords.includes('Gwen Avery') && leadsWords.includes('Sent a tool:'), leadsWords.slice(0, 200));

  // The Strategic Alignment Health Check (follow-up 14, item 5; 094): only Guests offers it; it asks the organisation,
  // makes the outside link with its access code, and the link is the owner's own, so its answers go to the owner.
  const hcReady = (await sql(`select count(*)::int as n from pg_proc where proname = 'coach_hc_create'`))[0]?.n === 1;
  if (hcReady) {
    await openSearchSend();
    await panel().getByRole('button', { name: 'Make the link' }).waitFor();
    await panel().getByRole('radio', { name: 'Someone new' }).click();
    await panel().getByRole('radio', { name: /Strategic Alignment Health Check/ }).click();
    await panel().getByLabel('What’s their name?').fill('Hana');
    await panel().getByLabel('What’s their email?').fill(`hc@${DOMAIN}`);
    await panel().getByRole('button', { name: 'Make the link' }).click();
    check('Guests, Health Check: with no organisation it says what’s missing', (await panel().innerText()).includes('Type the organisation’s name to carry on.'));
    await panel().getByLabel('Which organisation is it for?').fill('Harbour Rowing');
    await panel().getByRole('button', { name: 'Make the link' }).click();
    await panel().locator('.ds-address').first().waitFor({ timeout: 15000 });
    const hcShown = (await panel().locator('.ds-address').first().innerText()).trim();
    check('Guests, Health Check: the outside link is shown, with no email in it', /\/health-check\/[A-Za-z0-9_-]{40,}$/.test(hcShown));
    const hcWords = await panel().innerText();
    check('Guests, Health Check: its access code is shown with the link', /Access code\s+[A-Z2-9]{6}/.test(hcWords));
    check('Guests, Health Check: nothing is emailed from here, said so', hcWords.includes('Nothing was emailed from here'));
    await panel().getByRole('button', { name: 'Copy link and code' }).click();
    const hcCopy = await clipboard();
    check('Guests, Health Check: Copy link and code copies the link and the code', hcCopy.includes(hcShown) && /^Strategic Alignment Health Check, from /.test(hcCopy) && /Your access code: [A-Z2-9]{6}$/.test(hcCopy));
    await panel().getByRole('button', { name: 'Done' }).click();
    const hcRow = (await sql(`select s.client_label, s.partner_owned, s.created_by, c.role from public.alignment_sessions s join public.coaches c on c.user_id = s.coach_user_id where s.respondent_email = 'hc@${DOMAIN}'`))[0];
    check('Guests, Health Check: the link is the owner’s own, never a partner’s (its answers go to whoever sent it)', hcRow?.role === 'owner' && hcRow.partner_owned === false && hcRow.created_by === 'coach' && hcRow.client_label === 'Harbour Rowing', JSON.stringify(hcRow || {}));
    // Hana is a lead now, and her page's Tools sent lists the Health Check sent to her email.
    const hana = (await sql(`select id, source from public.coach_leads where email = 'hc@${DOMAIN}'`))[0];
    check('Health Check to someone new: they join Leads too', hana?.source === 'tool', JSON.stringify(hana || {}));
    if (hana) {
      await go(`${APP}/coach/leads/${hana.id}`);
      await page.locator('.cc-tools-sent').getByText('Harbour Rowing').first().waitFor({ timeout: 15000 }).catch(() => {});
      const hcList = await page.locator('.cc-tools-sent').innerText();
      check('Health Check: listed on their page with the organisation and where it stands', hcList.includes('For Harbour Rowing.') && hcList.includes('Not opened yet.'), hcList.slice(0, 200));
    }
    // A client's page offers the Health Check too now (Guests is gone, so it's offered wherever a tool is sent).
    await go(`${APP}/coach/clients/${CLIENT}`);
    await page.locator('.cc-tools-sent').waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'Add a tool to send', exact: true }).first().click();
    await panel().getByRole('button', { name: 'Make the link' }).waitFor();
    check('a client’s page: Send a tool offers the Health Check', (await panel().getByRole('radio', { name: /Health Check/ }).count()) === 1);
    await page.keyboard.press('Escape');
    // The associate's API: their own only; a partner can't.
    const aHc = await rpc(associate, 'coach_hc_list', {});
    check('the API: an associate’s Health Check list doesn’t hold the owner’s', Array.isArray(aHc.body) && !aHc.body.some((l) => l.email === `hc@${DOMAIN}`), String(aHc.status));
  } else {
    console.log('  (094 isn’t on this stand-in: the Health Check part is left out)');
  }

  // At a phone's width, nothing runs off the side.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check('a client’s page on a phone: no sideways scroll', !wide);

  check('the browser: no page error', errors.length === 0, errors.join(' | '));
  await ctx.close();

  // The associate's own list holds only their own.
  const aList = await rpc(associate, 'coach_guest_links', { p_profile: null, p_lead: null, p_limit: 300 });
  check('the API: an associate’s list holds only their own links', Array.isArray(aList.body) && aList.body.every((l) => l.mine === true), String(aList.status));
} finally {
  await browser.close();
  await cleanUp();
}
const left = (await sql(`select count(*)::int as n from public.guest_links where ${mine}`))[0]?.n;
check('clean up: nothing the suite made is left', left === 0, String(left));
console.log(`Guest links: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);

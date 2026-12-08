// Download my data and a coach's Export (the Friday pack 2, part 3; migration 083), on the local stand-in only (never a
// hosted project). Checks that each ZIP holds the person's own data and nobody else's:
//   1  a client's own ZIP: their writing, their coaching, the read me; another person's writing never in it
//   2  an organisation-funded client's ZIP: no money files
//   3  a coach's own Download my data: their own rows only, none of their clients'
//   4  past the minute: the ZIP is kept for its link (083); off the live site no email goes, and Save it now saves it
//   5  the emailed link's page: works once (then "already been used"), an ended link, a made-up link, signed out
//   6  the coach's Export of one client: that client's record and sessions, never another client's
// Everything it adds is removed at the end. It prints no email, token or link.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54930 APP_URL=http://127.0.0.1:5930 \
//     node --import ./tests/scores/register.mjs tests/dataExport/data-export.mjs
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://127.0.0.1:5910';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const WIDTH = Number(process.env.WIDTH || 1280);
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${said}` : ''}`); } };
const dir = mkdtempSync(join(tmpdir(), 'data-export-'));
const stamp = Date.now();
const SAM = 'local-client@example.com';
const ROBIN = 'local-new-client@example.com';
const OWNER = 'local-coach-owner@example.com';
const DANA = '5eed0600-0002-4000-8000-00000000000b';
const samMark = `Sam own words ${stamp}`;
const robinMark = `Robin private words ${stamp}`;
const ellisEmail = (await sql("select u.email from public.client_profiles p join auth.users u on u.id = p.user_id where p.name = 'Ellis Grant' limit 1"))[0]?.email;

const uid = (email) => `(select id from auth.users where email = '${email}')`;
const added = await exec(`insert into public.daily_journals (user_id, journal_date, body, status) values (${uid(SAM)}, date '2001-02-03', to_jsonb('${samMark}'::text), 'final'), (${uid(ROBIN)}, date '2001-02-03', to_jsonb('${robinMark}'::text), 'final') on conflict (user_id, journal_date) do update set body = excluded.body`);
if (!added?.ok) { console.error('The suite could not add its journal entries.'); process.exit(2); }

const listOf = (file) => execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).split('\n').filter(Boolean);
const textOf = (file, name) => execFileSync('unzip', ['-p', file, name], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const zipOk = (file) => { try { execFileSync('unzip', ['-tq', file]); return true; } catch { return false; } };

const sessionOf = async (email, aal) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${aal ? '&aal=aal2' : ''}`)).json();
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, { aal = false, before = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: 900 }, acceptDownloads: true });
  if (email) {
    const s = await sessionOf(email, aal);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  if (before) await ctx.addInitScript(before);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  // B57 / S18 (cycle 5): every database read the page makes is answered, none refused (each refusal is an errors-log row).
  page.refused = [];
  page.on('response', (r) => { if (r.url().startsWith(API) && r.status() >= 400) page.refused.push(`${r.status()} ${r.url().slice(API.length).split('?')[0]}`); });
  return { ctx, page };
}
async function myDownload(page, name) {
  await page.goto(`${APP}/my-account?tab=settings`, { waitUntil: 'networkidle' });
  const row = page.getByRole('button', { name: /Download my data/ }).first();
  await row.waitFor({ timeout: 20000 });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), row.click()]);
  const file = join(dir, name);
  await dl.saveAs(file);
  return { file, suggested: dl.suggestedFilename() };
}

try {
  // 1
  {
    const { ctx, page } = await pageAs(SAM);
    const { file, suggested } = await myDownload(page, 'sam.zip');
    check('1 the ZIP is a sound ZIP named for its person', zipOk(file) && /^Sam Carter, The Clarity Portal data, \d{4}-\d{2}-\d{2}\.zip$/.test(suggested), suggested);
    const names = listOf(file);
    check('1 it has the read me and all data', names.includes('Read me.txt') && names.includes('All data.json'), names.slice(0, 8).join(' | '));
    check('1 their journal is in it', names.includes('Writing/Journal.csv') && textOf(file, 'Writing/Journal.csv').includes(samMark));
    const all = textOf(file, 'All data.json');
    check('1 another person\'s writing is never in it', !all.includes(robinMark) && !names.some((n) => textOf(file, n).includes(robinMark)));
    check('1 their coaching: agreements, and the signed PDF where there is one', names.includes('Coaching/Agreements.json'), names.filter((n) => n.startsWith('Coaching')).join(' | '));
    check('1 no secret columns (tokens, codes, hashes)', !/"(token|link_token|code_hash|token_hash|link_code)"/.test(all));
    check('1 the page says it downloaded (and, on the stand-in, that the signed PDF couldn’t be read)', await page.getByText(/^Your data has downloaded/).count() > 0);
    check('7 Sam’s export makes no refused request (B57)', page.refused.length === 0, page.refused.slice(0, 6).join(' | '));
    await ctx.close();
  }

  // 2
  if (ellisEmail) {
    const { ctx, page } = await pageAs(ellisEmail);
    const { file } = await myDownload(page, 'ellis.zip');
    const names = listOf(file);
    check('2 a funded client gets no invoices', !names.some((n) => /Invoice/i.test(n)), names.filter((n) => n.startsWith('Coaching')).join(' | '));
    const agreements = names.includes('Coaching/Agreements.json') ? textOf(file, 'Coaching/Agreements.json') : '[]';
    check('2 and no amounts in their agreements', !/"(total_minor|totalMinor|monthlyMinor|rateMinor)"\s*:\s*[1-9]/.test(agreements));
    check('2 the read me says why', textOf(file, 'Read me.txt').includes('An organisation pays for your coaching, so no money files are included.'));
    await ctx.close();
  } else check('2 a funded client is on the stand-in', false);

  // 3
  {
    const { ctx, page } = await pageAs(OWNER, { aal: true });
    const { file } = await myDownload(page, 'coach-own.zip');
    const names = listOf(file);
    check('3 a coach\'s own ZIP has none of their clients\' writing', !names.some((n) => textOf(file, n).includes(samMark) || textOf(file, n).includes(robinMark)));
    check('7 the coach’s own export makes no refused request (B57)', page.refused.length === 0, page.refused.slice(0, 6).join(' | '));
    await ctx.close();
  }

  // 4
  {
    const { ctx, page } = await pageAs(SAM, { before: () => { try { sessionStorage.setItem('clarity-test-export-wait', '1'); } catch { /* none */ } } });
    await page.goto(`${APP}/my-account?tab=settings`, { waitUntil: 'networkidle' });
    const before = (await sql(`select count(*)::int n from public.data_exports where owner = ${uid(SAM)}`))[0]?.n ?? 0;
    await page.getByRole('button', { name: /Download my data/ }).first().click();
    await page.getByText('Your data is ready, but the email didn’t go.').waitFor({ timeout: 60000 }).catch(() => {});
    const after = (await sql(`select count(*)::int n from public.data_exports where owner = ${uid(SAM)}`))[0]?.n ?? 0;
    check('4 past the minute it is kept for its link', after === before + 1, `${before} then ${after}`);
    check('4 off the live site no email goes, and it says so', await page.getByText('Your data is ready, but the email didn’t go.').count() > 0);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.getByRole('button', { name: 'Save it now' }).click()]);
    await dl.saveAs(join(dir, 'sam-later.zip'));
    check('4 Save it now saves the same ZIP', zipOk(join(dir, 'sam-later.zip')) && listOf(join(dir, 'sam-later.zip')).includes('Writing/Journal.csv'));
    await ctx.close();
  }

  // 5: the emailed link: Sam may have it (083's data_export_may_link, as Sam), then the server makes it
  // (data_export_link, here as the stand-in's own admin, as the route does with its key), then it opens signed out.
  {
    const s = await sessionOf(SAM);
    const headers = { Authorization: `Bearer ${s.access_token}`, apikey: s.anon_key || s.apikey || '', 'Content-Type': 'application/json' };
    const id = (await sql(`select id from public.data_exports where owner = ${uid(SAM)} and link_hash is null order by created_at desc limit 1`))[0]?.id;
    const may = await (await fetch(`${API}/rest/v1/rpc/data_export_may_link`, { method: 'POST', headers, body: JSON.stringify({ p_id: id }) })).json();
    check('5 Sam may have the link to his own ZIP', may === true, String(may));
    const asSam = await fetch(`${API}/rest/v1/rpc/data_export_link`, { method: 'POST', headers, body: JSON.stringify({ p_id: id, p_user: (await sql(`select ${uid(SAM)}::text u`))[0]?.u }) });
    check('5 but no browser is ever handed the link, not even Sam\'s', asSam.status >= 400, String(asSam.status));
    const link = (await sql(`select public.data_export_link('${id}', ${uid(SAM)}) ->> 'link' l`))[0]?.l;
    check('5 the link is made for Sam', typeof link === 'string' && /^[0-9a-f]{64}$/.test(link));
    const { ctx, page } = await pageAs(null);
    await page.goto(`${APP}/download/${link}`, { waitUntil: 'networkidle' });
    check('5 opening the link takes nothing until the button is pressed', (await sql(`select (taken_at is null)::text t from public.data_exports where id = '${id}'`))[0]?.t === 'true');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.getByRole('button', { name: 'Download my data' }).click()]);
    await dl.saveAs(join(dir, 'link.zip'));
    check('5 signed out, the link downloads the ZIP once', zipOk(join(dir, 'link.zip')) && listOf(join(dir, 'link.zip')).includes('Writing/Journal.csv'));
    await page.goto(`${APP}/download/${link}`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Download my data' }).click();
    await page.getByText('This link has already been used.').waitFor({ timeout: 10000 }).catch(() => {});
    check('5 a reused link gives nothing', await page.getByText('This link has already been used.').count() > 0);
    // An ended link.
    const s2 = await (await fetch(`${API}/rest/v1/rpc/data_export_keep`, { method: 'POST', headers, body: JSON.stringify({ p_zip: `\\x504b030400${'0'.repeat(10)}504b0506${'00'.repeat(18)}`, p_file_name: 'x.zip', p_profile: null }) })).json();
    const link2 = (await sql(`select public.data_export_link('${s2}', ${uid(SAM)}) ->> 'link' l`))[0]?.l;
    await exec(`update public.data_exports set link_ends_at = now() - interval '1 minute' where id = '${s2}'`);
    await page.goto(`${APP}/download/${link2}`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Download my data' }).click();
    await page.getByText('This link has ended.').waitFor({ timeout: 10000 }).catch(() => {});
    check('5 an ended link gives nothing', await page.getByText('This link has ended.').count() > 0);
    await page.goto(`${APP}/download/${'0'.repeat(64)}`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Download my data' }).click();
    await page.getByText('This link doesn’t open anything.').waitFor({ timeout: 10000 }).catch(() => {});
    check('5 a made-up link gives nothing', await page.getByText('This link doesn’t open anything.').count() > 0);
    await page.goto(`${APP}/download/not-a-link`, { waitUntil: 'networkidle' });
    check('5 a malformed link says so at once', await page.getByText('This link doesn’t open anything.').count() > 0);
    // Another person, signed in, can't make a link to Sam's ZIP.
    const r = await sessionOf(ROBIN);
    const other = await (await fetch(`${API}/rest/v1/rpc/data_export_may_link`, { method: 'POST', headers: { ...headers, Authorization: `Bearer ${r.access_token}` }, body: JSON.stringify({ p_id: id }) })).json();
    check('5 another person may not have the link to Sam\'s ZIP', other !== true, String(other));
    const read = await fetch(`${API}/rest/v1/data_exports?select=id`, { headers: { ...headers, Authorization: `Bearer ${r.access_token}` } });
    check('5 nobody reads the table', read.status >= 400 || (await read.json()).length === 0, String(read.status));
    await ctx.close();
  }

  // 6
  {
    const { ctx, page } = await pageAs(OWNER, { aal: true });
    await page.goto(`${APP}/coach/clients/${DANA}`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /^More/ }).first().click().catch(() => {});
    const link = page.getByRole('button', { name: /Export Dana.* data/ }).first();
    await link.waitFor({ timeout: 20000 });
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), link.click()]);
    const file = join(dir, 'dana.zip');
    await dl.saveAs(file);
    const names = listOf(file);
    check('6 the coach\'s Export is a sound ZIP', zipOk(file) && names.includes('Client/Record.csv'), names.slice(0, 10).join(' | '));
    const record = textOf(file, 'Client/Record.csv');
    check('6 it is Dana\'s record', record.includes('Dana Whitfield'));
    const all = textOf(file, 'All data.json');
    check('6 and nobody else\'s', !/Ellis Grant|Sam Carter|Robin Ashcroft/.test(all) && !all.includes(samMark));
    check('6 the read me speaks of Dana', textOf(file, 'Read me.txt').includes('what we hold about Dana Whitfield'));
    await ctx.close();
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  await exec(`delete from public.daily_journals where journal_date = date '2001-02-03' and body in (to_jsonb('${samMark}'::text), to_jsonb('${robinMark}'::text))`);
  await exec(`delete from public.data_exports where owner in (${uid(SAM)}, ${uid(ROBIN)})`);
  // Each coach Export is recorded as a data request: this run's go too.
  await exec(`delete from public.data_requests where profile_id = '${DANA}' and kind = 'export' and done_at >= to_timestamp(${Math.floor(stamp / 1000)})`);
  rmSync(dir, { recursive: true, force: true });
}
console.log(`data-export: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

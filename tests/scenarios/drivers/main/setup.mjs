// Screen driver: the engagement, the agreement and how they're invoiced, as main draws them on 7 Dec 2026 (the client
// page's Engagement fold and its Add engagement panel; New agreement's questionnaire, one question a screen, to its
// check and Sign and send). Records what can't be said truthfully, and checks what the page asks the server to send.
import { pickFrom } from './add.mjs';
import { esc, until } from '../../lib/util.mjs';

const KIND = { set_sessions: 'A set of sessions', per_session: 'Per session', fixed_period: 'A fixed period', ongoing: 'Ongoing', time_credit: 'A set of sessions', one_off: 'A set of sessions' };
const GBP_PER = { GBP: 1, USD: 1.27, EUR: 1.17, CAD: 1.73, AUD: 1.93, AED: 4.66 };

async function engagement({ page, s, rec }) {
  const v = s.values;
  const f = s.facts;
  // Getting started's "Add engagement", on the client page as it opens.
  const add = page.getByRole('button', { name: /^Add engagement$|^Add an engagement$/ }).first();
  await add.click(); rec.step('Add engagement');
  const dlg = page.getByRole('dialog', { name: /Add engagement/ });
  await dlg.waitFor();
  let kind = KIND[v.engagement];
  if (v.payer === 'pro_bono') { kind = 'Pro bono'; if (v.engagement !== 'ongoing') rec.workaround('pro-bono-replaces-the-kind', `Pro bono is a kind, so "${v.engagement}" can't be said too`); }
  if (!kind) {
    const why = { retainer: 'no-retainer-kind', team_workshop: 'workshop-is-not-an-engagement', mix: 'no-package-plus-extras' }[v.engagement];
    rec.workaround(why, `${v.engagement}: chose "Ongoing"`);
    kind = 'Ongoing';
  }
  const got = await pickFrom(page, dlg, 'Kind', kind, rec);
  if (!got.picked) rec.workaround('kind-not-offered', kind);
  const field = (label) => dlg.getByLabel(label, { exact: true });
  const type = async (label, value, what) => { await field(label).fill(String(value)); rec.step(what || `typed ${label}`); };
  if (v.engagement === 'set_sessions') await type('Sessions in total', 10);
  if (v.engagement === 'one_off') await type('Sessions in total', 1);
  if (v.engagement === 'time_credit') await type('Time credit, hours', 10);
  const length = v.length === 'varying' ? '60' : v.length;
  if (v.length === 'varying') rec.workaround('one-usual-length-only', 'lengths vary within the engagement; one usual length kept');
  if (length !== '60') await type('Usual length, minutes', length);
  // How often: weeks only. A pre-filled 2 that isn't true has to be cleared.
  const everyNow = await field('Every how many weeks').inputValue();
  const every = { weekly: '1', fortnightly: '2', monthly: '4', irregular: '' }[v.frequency];
  if (v.frequency === 'monthly') rec.workaround('monthly-only-as-every-4-weeks', 'Every month typed as every 4 weeks');
  if (v.engagement === 'per_session' && everyNow) {
    rec.workaround('fields-that-dont-fit-the-kind', 'Per session still asks sessions in total, every how many weeks (pre-filled 2), time credit and an end date');
  }
  if (everyNow !== every) await type('Every how many weeks', every, every ? 'typed how often' : 'cleared the pre-filled 2');
  if (v.engagement === 'fixed_period' || v.lifecycle === 'mid_month_start') await type('Starts', v.lifecycle === 'mid_month_start' ? '2027-01-15' : '2027-01-04');
  if (v.engagement === 'fixed_period') await type('Ends', '2027-06-30');
  if (f.organisation && v.payer !== 'themselves') {
    await type('Funded by', v.payer === 'sponsor' ? f.sponsor : v.payer === 'split' ? `${f.organisation} and ${f.person.name}` : f.organisation, 'typed Funded by');
    rec.workaround(v.payer === 'split' ? 'split-funding-typed-as-words' : 'funded-by-is-free-text', `"${v.payer === 'sponsor' ? f.sponsor : f.organisation}" typed, not picked from the organisation's record`);
  }
  await dlg.getByRole('button', { name: 'Add engagement' }).click(); rec.step('Add engagement');
  const closed = await until(async () => !(await dlg.isVisible()), 6000);
  if (!closed) {
    const problem = await dlg.locator('.cc-problem').innerText().catch(() => '');
    rec.wrong('engagement-refused', problem || 'the panel stayed open');
    await page.keyboard.press('Escape');
  }
}

/** The question on screen now. */
const question = async (page) => (await page.locator('.ds-tool-q').first().innerText().catch(() => '')).trim();

async function answer(page, rec, re, what) {
  const r = page.getByRole('radio', { name: re }).first();
  if (!(await r.count())) return false;
  const before = await question(page);
  await r.click(); rec.step(what || `chose ${re}`);
  // One tap moves straight on; when it doesn't, Next.
  if (!(await until(async () => (await question(page)) !== before, 1500))) await next(page, rec);
  return true;
}
async function next(page, rec) {
  const before = await question(page);
  await page.getByRole('button', { name: /^Next$/ }).last().click(); rec.step('Next');
  await until(async () => (await question(page)) !== before, 4000);
}
const options = async (page) => (await page.getByRole('radio').allInnerTexts()).map((t) => t.split('\n')[0].trim());

async function agreement({ page, s, rec, state, sent }) {
  const v = s.values;
  const f = s.facts;
  if (v.payer === 'pro_bono') { rec.workaround('no-pro-bono-agreement', 'pro bono coaching has no agreement to sign'); return; }
  await page.goto(page.url().replace(/(\/coach\/clients\/[0-9a-f-]{36}).*$/, '$1'));
  await page.getByRole('button', { name: 'New agreement' }).first().click(); rec.step('New agreement');
  await page.locator('.ds-tool-q').first().waitFor({ timeout: 15000 });
  const seen = [];
  for (let guard = 0; guard < 40; guard += 1) {
    const q = await question(page);
    if (!q) { await page.waitForTimeout(300); continue; }
    if (seen.length && seen[seen.length - 1] === q) {
      // Stuck on a question: say so once and stop.
      const problem = await page.locator('.ds-mistake, .ds-error-line, [role="alert"]').first().innerText().catch(() => '');
      rec.blocked('builder-stuck', `${q} ${problem}`.trim());
      return;
    }
    seen.push(q);
    // A press within 400ms of a step's move is ignored by ToolFrame (TOOL_TAP_GUARD_MS), as a person's second tap is.
    await page.waitForTimeout(450);
    if (/^Who’s funding/.test(q)) {
      if (v.payer === 'themselves') await answer(page, rec, /personally/, 'self-funded');
      else {
        if (v.payer === 'split') rec.workaround('no-split-funding', `${f.organisation} and ${f.person.name} share the cost; the agreement takes one payer`);
        if (v.payer === 'sponsor') rec.workaround('sponsor-is-not-the-employer', `${f.sponsor} pays but isn't ${f.organisation}; the agreement names one organisation`);
        await answer(page, rec, /organisation|^(?!.*personally)/, 'funded by an organisation');
      }
    } else if (/^Which organisation\?/.test(q)) {
      const name = v.payer === 'sponsor' ? f.sponsor : f.organisation;
      if (!(await answer(page, rec, new RegExp(`^${esc(name)}`), 'picked the organisation'))) {
        await page.getByRole('radio', { name: /A new organisation/ }).click(); rec.step('A new organisation');
        await page.getByLabel('What’s the organisation called?').fill(name); rec.step('typed the name');
        await page.getByLabel('Where do their invoices go?').fill(`accounts.s${f.n}@example.com`); rec.step('typed the invoices email');
        await next(page, rec);
      }
    } else if (/^Who’s the sponsor at|^Who signs for/.test(q)) {
      await page.getByLabel('Their name').fill('Pat Thistlewood'); rec.step('typed the sponsor');
      await page.getByLabel('Their role').fill('Head of people'); rec.step('typed the role');
      const em = page.getByLabel('Their email');
      if (await em.count()) { await em.fill(`sponsor.s${f.n}@example.com`); rec.step('typed the email'); }
      await next(page, rec);
    } else if (/purchase order/.test(q)) {
      await answer(page, rec, /^No/, 'no purchase order');
    } else if (/^What are you offering\?/.test(q)) {
      const want = {
        set_sessions: /^Leadership Sprint/, fixed_period: /^Leadership Accelerator/, ongoing: /Sounding Board/, retainer: /Sounding Board/,
        time_credit: /^Block of hours/, one_off: /^Team Workshop/, team_workshop: /^Team Workshop/, per_session: /^Leadership Sprint/, mix: /^Leadership Sprint/,
      }[v.engagement];
      if (v.engagement === 'per_session') rec.workaround('per-session-needs-a-term', 'booked when they like, but every agreement kind has a term or a block');
      if (v.engagement === 'mix') rec.workaround('no-package-plus-extras', 'a package and ad hoc extras can’t be one agreement');
      if (v.engagement === 'one_off') rec.workaround('one-off-session-is-a-workshop', 'a single coaching session is offered as the Team Workshop package');
      await answer(page, rec, want, `offered ${want}`);
    } else if (/^When would you like to start\?|^When is it\?/.test(q)) {
      if (v.lifecycle === 'mid_month_start') {
        await page.getByRole('button', { name: /^Next month|Next/ }).first().click().catch(() => {});
        const day = page.getByRole('gridcell', { name: /15/ }).or(page.locator('[role="grid"] button', { hasText: /^15$/ })).first();
        if (await day.count()) { await day.click(); rec.step('picked the 15th'); }
      }
      await next(page, rec);
    } else if (/momentum phase\?/.test(q)) {
      await answer(page, rec, /^No/, 'no momentum phase');
    } else if (/How long is the momentum/.test(q)) {
      await next(page, rec);
    } else if (/How often will you meet\?/.test(q)) {
      await answer(page, rec, { weekly: /^Every week/, fortnightly: /^Every 2 weeks/, monthly: /^Every month/, irregular: /^As you agree/ }[v.frequency], 'how often');
    } else if (/How long will the coaching run\?/.test(q)) {
      await answer(page, rec, v.engagement === 'fixed_period' ? /^6 months/ : /^3 months/, 'the term');
    } else if (/How long are the sessions\?/.test(q)) {
      const want = v.length === 'varying' ? /^The first 90 minutes/ : new RegExp(`^All ${v.length} minutes`);
      if (!(await answer(page, rec, want, 'the length'))) {
        rec.workaround('session-length-not-offered', `${v.length} minutes isn't offered (${(await options(page)).join(', ')})`);
        await answer(page, rec, /^All 90 minutes/, 'the nearest length');
      }
    } else if (/^Where will you meet\?/.test(q)) {
      const want = { zoom: /^On Zoom/, in_person: /^In person/, phone: /phone/i }[v.mode];
      if (!(await answer(page, rec, want, 'where'))) { rec.workaround('no-phone-sessions', 'by phone isn’t offered'); if (!(await answer(page, rec, /^Either/, 'either'))) await answer(page, rec, /^On Zoom/, 'on Zoom'); }
    } else if (/based\?$/.test(q)) {
      const box = page.getByLabel('City or country');
      await box.fill(f.place.search); rec.step('typed the place');
      await page.waitForTimeout(400);
      const hit = page.getByRole('option').first();
      if (await hit.count()) {
        const words = await hit.innerText();
        await hit.click(); rec.step('picked the place');
        state.agreementPlace = words;
      } else {
        await box.fill(f.place.region); rec.step('typed the region');
        await page.waitForTimeout(400);
        const hit2 = page.getByRole('option').first();
        if (await hit2.count()) { await hit2.click(); rec.step('picked the region'); rec.workaround('place-found-only-by-region', `${f.place.search} not found; ${f.place.region} was`); }
        else rec.workaround('place-not-found', `${f.place.search} and ${f.place.region} not found`);
      }
      rec.workaround('zone-typed-again', 'the client’s zone, already on their record, is asked again');
      await next(page, rec);
    } else if (/in pounds\?$/.test(q)) {
      const gbp = Math.round((/each month/.test(q) ? f.money.monthly : /hourly/.test(q) ? 150 : f.money.total) / GBP_PER[f.money.currency]);
      if (f.money.currency !== 'GBP') rec.workaround('price-set-in-pounds-first', `${f.money.currency} client: priced in pounds, then in theirs`);
      await page.locator('main input').first().fill(String(gbp)); rec.step('typed the fee');
      await next(page, rec);
    } else if (/Which currency will/.test(q)) {
      if (f.money.currency !== 'GBP') {
        await page.getByLabel('Currency or country').fill(f.money.currency); rec.step('typed the currency');
        await page.waitForTimeout(300);
        const hit = page.getByRole('option', { name: new RegExp(f.money.currency) }).first();
        if (await hit.count()) { await hit.click(); rec.step('picked the currency'); } else rec.workaround('currency-not-offered', f.money.currency);
      }
      await next(page, rec);
    } else if (/^What should .* see, in/.test(q)) {
      await page.getByRole('radio', { name: /Your own figure/ }).click(); rec.step('Your own figure');
      const box = page.locator('main input').last();
      await box.fill(String(/fee for the work|total|block/.test(seen.join(' ')) ? f.money.total : f.money.monthly)); rec.step('typed their figure');
      await next(page, rec);
    } else if (/settle it\?$/.test(q)) {
      const opts = await options(page);
      const want = {
        upfront_full: /up front|before/i, instalments: /monthly/i, monthly_advance: /monthly/i, monthly_arrears: /arrears/i, per_session_after: /after each session/i,
        org_billed: /monthly|up front|after each/i, split_invoices: /split/i, deposit_then_rest: /deposit/i,
      }[v.invoicing];
      if (!(await answer(page, rec, want, 'how it’s settled'))) {
        rec.workaround({ monthly_arrears: 'no-monthly-in-arrears', split_invoices: 'no-split-invoices', deposit_then_rest: 'no-deposit-then-rest' }[v.invoicing] || 'settle-way-not-offered', `${v.invoicing}: offered ${opts.join(', ')}`);
        await answer(page, rec, /monthly|after/i, 'the nearest way');
      }
    } else if (/^Any discount\?/.test(q)) {
      await answer(page, rec, /^No discount/, 'no discount');
    } else if (/^What happens after/.test(q)) {
      await answer(page, rec, v.lifecycle === 'renewed' ? /^It renews/ : /^You offer/, 'after the term');
    } else if (/^How many coaching sessions a month\?/.test(q)) {
      const want = { weekly: /\b4\b/, fortnightly: /\b2\b/, monthly: /\b1\b/, irregular: /\b2\b/ }[v.frequency];
      if (!(await answer(page, rec, want, 'sessions a month'))) { rec.workaround('sessions-a-month-not-offered', `${v.frequency}: offered ${(await options(page)).join(', ')}`); await answer(page, rec, /./, 'the nearest'); }
    } else if (/^How many coaching sessions each\?/.test(q)) {
      await answer(page, rec, /./, 'sessions each');
    } else if (/^What is the work\?|^What’s being built\?/.test(q)) {
      await page.locator('main input, main textarea').first().fill(v.engagement === 'team_workshop' ? 'A team workshop' : 'A coaching session'); rec.step('typed the work');
      await next(page, rec);
    } else if (/^Does this read right\?/.test(q)) {
      const text = await page.locator('main').innerText();
      state.check = text;
      rec.note("check", text.slice(0, 1500));
      rec.note("questions", seen);
      const sym = { GBP: '£', USD: 'US$|\\$', EUR: '€', CAD: 'CA\\$|C\\$', AUD: 'A\\$|AU\\$', AED: 'AED|د.إ' }[f.money.currency];
      if (!new RegExp(sym).test(text)) rec.wrong('check-not-in-their-currency', `${f.money.currency}: ${text.match(/[^\n]*\/month[^\n]*|[^\n]*in all[^\n]*/)?.[0] || 'no price line'}`);
      // What the client will read first has to say what's true of them, or it was never asked.
      // A one-off piece of work or a block of hours has no session length or place to say.
      const coaching = ['one_off', 'team_workshop', 'time_credit'].includes(v.engagement);
      if (!coaching && v.length !== 'varying' && !new RegExp(`\\b${v.length} minutes`).test(text)) rec.workaround('agreement-says-another-length', `${v.length} minutes: ${text.match(/[^\n]*minutes[^\n]*/)?.[0] || 'no length'}`);
      if (!coaching && v.mode === 'zoom' && !/Zoom/.test(text)) rec.workaround('agreement-says-another-place', `on Zoom: ${text.match(/[^\n]*(Zoom|in person)[^\n]*/i)?.[0] || 'no place'}`);
      if (!coaching && v.mode === 'in_person' && !/in person/i.test(text)) rec.workaround('agreement-says-another-place', `in person: ${text.match(/[^\n]*(Zoom|in person)[^\n]*/i)?.[0] || 'no place'}`);
      await sign(page, rec, state);
      break;
    } else {
      await next(page, rec);
    }
  }
  // What the page asked the server to send.
  const asks = sent().filter((x) => /agreement/.test(x.path));
  state.agreementAsks = asks;
}

/** The coach's own signature, then the send. */
async function sign(page, rec, state) {
  await page.getByRole('button', { name: /^Sign and send/ }).click(); rec.step('Sign and send');
  await page.waitForURL(/\/sign/, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Type instead' }).click(); rec.step('Type instead');
  await page.waitForTimeout(300);
  const box = page.locator('main input[type="text"], main input:not([type])').first();
  if (await box.count()) { await box.fill('Alex Morgan'); rec.step('typed the signature'); }
  const use = page.getByRole('button', { name: 'Use this signature' });
  if (await use.count() && await use.isVisible()) { await use.click(); rec.step('Use this signature'); }
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: /^Sign and send to/ }).click(); rec.step('Sign and send');
  await page.waitForTimeout(2500);
  rec.note('afterSign', `${page.url().replace(/^https?:\/\/[^/]+/, '')} ${(await page.locator('main').innerText().catch(() => '')).slice(0, 600)}`);
  state.afterSend = page.url();
}

const offsets = (z) => (z ? ['2027-01-15T12:00:00Z', '2027-07-15T12:00:00Z'].map((d) => new Intl.DateTimeFormat('en-GB', { timeZone: z, timeZoneName: 'longOffset' }).formatToParts(new Date(d)).find((x) => x.type === 'timeZoneName').value).join(' ') : null);

/**
 * What the server is asked to send: the agreement's version as saved, which api/_routes/coach-agreements.js turns into
 * the email, the agreement and Stripe's invoices (only on the live site; the stand-in answers 404, as a local build does).
 */
async function checkSent({ s, rec, rest, state, sent }) {
  const v = s.values;
  const f = s.facts;
  const id = (state.afterSend || '').match(/agreements\/([0-9a-f-]{36})/)?.[1];
  if (!id) return;
  const asked = sent().filter((x) => x.path === '/api/coach-agreements' && x.body?.kind === 'send');
  if (!asked.length) rec.wrong('agreement-never-sent', 'Sign and send asked the server nothing');
  const [ag] = await rest.get(`agreements?id=eq.${id}&select=*`);
  const [ver] = await rest.get(`agreement_versions?agreement_id=eq.${id}&order=version.desc&limit=1&select=terms`);
  const t = ver?.terms || {};
  rec.note('terms', { currency: t.currency, clientZone: t.clientZone, basedIn: t.basedIn, funder: t.funder, orgName: t.orgName, invoicesEmail: t.invoicesEmail, startsOn: t.startsOn, kind: t.kind, settle: t.settle || t.retainer?.invoice });
  if ((t.currency || 'GBP') !== f.money.currency) rec.wrong('agreement-in-another-currency', `${f.money.currency} client, agreement in ${t.currency || 'GBP'}`);
  if (t.clientZone && offsets(t.clientZone) !== offsets(f.place.zone)) rec.wrong('agreement-times-in-another-zone', `${f.place.label}: the agreement's times are in ${t.clientZone}`);
  if (!t.clientZone && t.kind !== 'hours') rec.wrong('agreement-times-in-the-coach-zone', `${f.place.label}: no zone, so session times show in the coach's own`);
  if (t.funder === 'org' && !t.invoicesEmail && !(t.team?.invoicesEmail)) {
    // The organisation's own billing contact, where one is kept.
    const contacts = ag?.organisation_id ? await rest.get(`organisation_contacts?organisation_id=eq.${ag.organisation_id}&select=email`).catch(() => []) : [];
    if (!contacts.some((c) => c.email)) rec.wrong('organisation-invoices-have-no-address', `${t.orgName}: no billing email on the agreement or the organisation`);
  }
  if (ag && !ag.engagement_id) rec.workaround('agreement-not-linked-to-the-engagement', 'the engagement and the agreement are two records for one piece of coaching');
}

export default async function setup(ctx) {
  await engagement(ctx);
  await agreement(ctx);
  await checkSent(ctx);
}

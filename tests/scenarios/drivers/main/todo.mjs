// Screen driver: add a to-do, as main draws it on 7 Dec 2026: To-dos' (or the client page's To-dos fold's) square add
// opens Quick add, "What needs doing?", read in plain words (parseQuickAdd in src/lib/coach/day.js: today, tomorrow, a
// weekday, 10:00, every Monday, "every 2 weeks after done", #a client, ! important), Enter. What the words can't say is
// then set in the to-do's own panel, or recorded as a workaround.
import { randomUUID } from 'node:crypto';
import { until, wallIn, addDaysKey } from '../../lib/util.mjs';
import { openFold } from './add.mjs';

const LEADS = new Map();
async function aLead(rest, coachId, api) {
  if (!LEADS.has(api)) { const [l] = await rest.get('coach_leads?select=id,name&limit=1'); LEADS.set(api, l || null); }
  return LEADS.get(api);
}

export default async function todo({ page, s, rec, app, rest, state, coachId, api }) {
  const v = s.values;
  const f = s.facts;
  const today = wallIn(new Date(), 'Europe/London').date;
  const title = `Send ${f.person.first || f.person.name} the notes ${f.n}`;
  // Typed the way the quick add reads words, and Todoist's words where it has none.
  const words = [title];
  const date = v.date || 'none';
  if (date === 'today') words.push('today');
  if (date === 'tomorrow') words.push('tomorrow');
  // "every monday" already names the day: a date word beside it would be said twice.
  if (date === 'next_week' && v.repeat !== 'every_monday') words.push('next monday');
  const typedTime = { morning: '09:30', evening: '18:00' }[v.time || 'none'];
  if (typedTime) words.push(typedTime);
  const repeatWords = { daily: 'every day', every_monday: 'every monday', every_2_weeks_after_done: 'every 2 weeks after done', monthly: 'every month' }[v.repeat || 'none'];
  if (repeatWords) words.push(repeatWords);
  const priority = v.priority || 'p4';
  if (priority === 'p1') words.push('!');
  if (priority === 'p2' || priority === 'p3') rec.workaround('only-one-priority-level', `${priority}: a to-do is Important or not; Todoist has four levels`);
  const about = v.about || (s.job === 'addClient' ? 'client' : 'none');
  const from = v.from || (s.job === 'addClient' ? 'client_page' : 'todos_page');
  if (about === 'client' && from !== 'client_page') words.push(`#${f.person.name}`);
  let lead = null;
  if (about === 'lead') { lead = await aLead(rest, coachId, api); if (!lead) rec.blocked('no-lead-on-the-stand-in', ''); }
  if (from === 'calendar') { rec.blocked('calendar-to-do-driver-not-written', 'adding a to-do from the calendar isn’t driven yet'); return; }

  if (from === 'client_page') {
    await page.goto(`${app}/coach/clients/${state.clientId}`);
    await openFold(page, /^To-dos/, rec, 'opened To-dos');
    const add = page.locator('main').getByRole('button', { name: /^Add a to-do|^Add$/ }).last();
    await add.click(); rec.step('Add a to-do');
  } else {
    // This set's client went in through REST, behind the page's back: the page is loaded until its client list has them
    // (as it would after the coach added them in the portal), never counted as steps.
    for (let i = 0; i < 4; i += 1) {
      await page.goto(`${app}/coach/todos`);
      await page.getByRole('button', { name: /^Add a to-do/ }).first().waitFor({ timeout: 15000 });
      if (about !== 'client') break;
      const known = await until(async () => (await page.evaluate((n) => JSON.stringify(Object.entries(localStorage).filter(([k]) => k.includes('coach')).map(([, x]) => x)).includes(n), f.person.name)), 3000);
      if (known) break;
    }
    await page.getByRole('button', { name: /^Add a to-do/ }).first().click(); rec.step('Add a to-do');
  }
  const box = page.getByLabel('What needs doing?').last();
  await box.waitFor();
  await box.fill(words.join(' ')); rec.step('typed the to-do');
  const chips = await page.locator('.cc-qadd-chips li').allInnerTexts().catch(() => []);
  rec.note('typed', words.join(' '));
  rec.note('readAs', chips);
  await box.press('Enter'); rec.step('Enter');
  await page.waitForTimeout(800);

  let row = null;
  await until(async () => { [row] = await rest.get(`coach_todos?title=ilike.${encodeURIComponent(`Send ${(f.person.first || f.person.name).replace(/[’']/g, '*')}*${f.n}*`)}&order=created_at.desc&limit=1&select=*`); return Boolean(row); }, 6000);
  if (!row) { rec.wrong('to-do-not-saved', words.join(' ')); return; }
  state.todo = row;
  if (row.title !== title) rec.wrong('words-left-in-the-title', `"${row.title}" (typed "${words.join(' ')}")`);
  const wantDay = { today, tomorrow: addDaysKey(today, 1) }[date];
  if (wantDay && row.planned_on !== wantDay) rec.wrong('to-do-on-the-wrong-day', `${date}: kept ${row.planned_on}`);
  if (date === 'next_week' && v.repeat !== 'every_monday' && !(row.planned_on > today && row.planned_on <= addDaysKey(today, 7))) rec.wrong('to-do-on-the-wrong-day', `next week: kept ${row.planned_on}`);
  if (typedTime && row.planned_time?.slice(0, 5) !== typedTime) rec.wrong('to-do-time-not-kept', `${typedTime}: kept ${row.planned_time}`);
  if (repeatWords && !row.repeat_rule) rec.wrong('repeat-not-kept', repeatWords);
  if (priority === 'p1' && !row.important) rec.wrong('priority-not-kept', 'typed !');
  if (about === 'client' && row.profile_id !== state.clientId) rec.wrong('to-do-not-on-the-client', `kept on ${row.profile_id || 'nobody'}`);

  // A date of its own ("15 Jan"): the words can't say it, so the to-do's panel.
  if (date === 'a_date' || lead) {
    const open = page.locator('main').getByText(row.title, { exact: true }).first();
    if (await until(async () => (await open.count()) > 0, 4000)) { await open.click(); rec.step('opened the to-do'); }
    if (date === 'a_date') {
      rec.workaround('a-date-cannot-be-typed', '"15 Jan" isn’t read by the quick add: picked in the panel');
      await page.getByRole('button', { name: /When I’ll do it/ }).first().click().catch(() => {}); rec.step('When I’ll do it');
    }
    if (lead) rec.workaround('no-lead-on-a-to-do', `${lead.name}: a to-do takes a client, never a lead`);
  }
  // Overdue: one from three days ago, as it would be once its day had passed; the list has to say so in words.
  if (v.overdue === 'yes') {
    await rest.patch(`coach_todos?id=eq.${row.id}`, { planned_on: addDaysKey(today, -3) });
    await page.goto(`${app}/coach/todos`);
    const listed = page.locator('main').getByText(row.title).first();
    await until(async () => (await listed.count()) > 0, 6000);
    const near = await page.locator('main').innerText();
    if (!/Overdue/i.test(near)) rec.workaround('overdue-not-said', 'a to-do three days late isn’t called overdue');
  }
  void randomUUID;
}

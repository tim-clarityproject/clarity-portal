// Screen driver: add a to-do, as `next` draws it (8b38a746; follow-up 18, Todoist's quick add): To-dos' square add (or
// the client page's To-dos fold's Add a to-do) opens the quick add, one line of words ([data-todo-words]) with chips
// under it ([data-chip]: Date, Priority, Client, List, Reminder, Repeat, How long). The words are read as Todoist reads
// them (parseQuickAdd in src/lib/coach/day.js): today, tomorrow, next monday, 15 jan, 09:30, every monday, every 2 weeks
// after done, every month, p1 to p4, #a client or a lead. Enter adds. Each row then carries data-todo-row, data-priority,
// data-overdue and its facts (data-fact), read back here with the row the database kept.
import { until, wallIn, addDaysKey } from '../../lib/util.mjs';
import { openFold } from './add.mjs';

const LEADS = new Map();
async function aLead(rest, api) {
  if (!LEADS.has(api)) {
    // A lead still open (not won, lost or merged), whose name no client shares, so "#name" can only be the lead.
    const rows = await rest.get('coach_leads?select=id,name&won_at=is.null&merged_into=is.null&limit=20');
    LEADS.set(api, rows.find((l) => /\s/.test(l.name)) || rows[0] || null);
  }
  return LEADS.get(api);
}
const NO_PRIORITY = 4;

export default async function todo({ page, s, rec, app, rest, state, api }) {
  const v = s.values;
  const f = s.facts;
  const today = wallIn(new Date(), 'Europe/London').date;
  const title = `Send ${f.person.first || f.person.name} the notes ${f.n}`;
  const about = v.about || (s.job === 'addClient' ? 'client' : 'none');
  const from = v.from || (s.job === 'addClient' ? 'client_page' : 'todos_page');
  if (from === 'calendar') { rec.blocked('calendar-to-do-driver-not-written', 'adding a to-do from the calendar isn’t driven yet'); return; }
  // Typed the way Todoist reads words: the title, then the date, the time, the repeat, the priority, and #who last.
  const words = [title];
  // "every monday" names its own day, as in Todoist: a date word beside it would be said twice.
  const date = v.repeat === 'every_monday' ? 'mondays' : v.date || 'none';
  if (date === 'today') words.push('today');
  if (date === 'tomorrow') words.push('tomorrow');
  if (date === 'next_week') words.push('next monday');
  const aDate = date === 'a_date' ? (today < `${today.slice(0, 4)}-01-15` ? `${today.slice(0, 4)}-01-15` : `${Number(today.slice(0, 4)) + 1}-01-15`) : null;
  if (aDate) words.push('15 jan');
  const typedTime = { morning: '09:30', evening: '18:00' }[v.time || 'none'];
  if (typedTime) words.push(typedTime);
  const repeatWords = { daily: 'every day', every_monday: 'every monday', every_2_weeks_after_done: 'every 2 weeks after done', monthly: 'every month' }[v.repeat || 'none'];
  if (repeatWords) words.push(repeatWords);
  const priority = Number(String(v.priority || 'p4').slice(1));
  if (priority < NO_PRIORITY) words.push(`p${priority}`);
  let lead = null;
  if (about === 'lead') { lead = await aLead(rest, api); if (!lead) rec.blocked('no-lead-on-the-stand-in', ''); }
  if (about === 'client' && from !== 'client_page') words.push(`#${f.person.name}`);
  if (lead) words.push(`#${lead.name}`);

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
  const box = page.locator('[data-todo-words]').last();
  await box.waitFor();
  await box.fill(words.join(' ')); rec.step('typed the to-do');
  await page.waitForTimeout(250);
  const chips = await page.locator('[data-chip]').allInnerTexts().catch(() => []);
  rec.note('typed', words.join(' '));
  rec.note('readAs', chips.map((c) => c.trim()));
  await box.press('Enter'); rec.step('Enter');
  await page.waitForTimeout(800);

  let row = null;
  await until(async () => { [row] = await rest.get(`coach_todos?title=ilike.${encodeURIComponent(`Send ${(f.person.first || f.person.name).replace(/[’']/g, '*')}*${f.n}*`)}&order=created_at.desc&limit=1&select=*`); return Boolean(row); }, 6000);
  if (!row) { rec.wrong('to-do-not-saved', words.join(' ')); return; }
  state.todo = row;
  if (row.title !== title) rec.wrong('words-left-in-the-title', `"${row.title}" (typed "${words.join(' ')}")`);
  const wantDay = { today, tomorrow: addDaysKey(today, 1), a_date: aDate }[date];
  if (wantDay && row.planned_on !== wantDay) rec.wrong('to-do-on-the-wrong-day', `${date}: kept ${row.planned_on}`);
  if (date === 'next_week' && !(row.planned_on > today && row.planned_on <= addDaysKey(today, 7))) rec.wrong('to-do-on-the-wrong-day', `next week: kept ${row.planned_on}`);
  if (date === 'mondays' && new Date(`${row.planned_on}T12:00:00Z`).getUTCDay() !== 1) rec.wrong('to-do-on-the-wrong-day', `every monday: kept ${row.planned_on}`);
  if (typedTime && row.planned_time?.slice(0, 5) !== typedTime) rec.wrong('to-do-time-not-kept', `${typedTime}: kept ${row.planned_time}`);
  if (repeatWords && !row.repeat_rule) rec.wrong('repeat-not-kept', repeatWords);
  if (v.repeat === 'every_2_weeks_after_done' && row.repeat_rule && (row.repeat_rule.from !== 'done' || Number(row.repeat_rule.interval) !== 2)) rec.wrong('repeat-kept-wrong', `${repeatWords}: kept ${JSON.stringify(row.repeat_rule)}`);
  const kept = row.priority ?? (row.important ? 1 : NO_PRIORITY);
  if (Number(kept) !== priority) rec.wrong('priority-not-kept', `p${priority}: kept ${row.priority == null ? 'none' : `p${row.priority}`}`);
  if (about === 'client' && row.profile_id !== state.clientId) rec.wrong('to-do-not-on-the-client', `kept on ${row.profile_id || 'nobody'}`);
  if (lead && row.lead_id !== lead.id) rec.wrong('to-do-not-on-the-lead', `${lead.name}: kept on ${row.lead_id || row.profile_id || 'nobody'}`);

  // Overdue: one from three days ago, as it would be once its day had passed; the list has to say so in words.
  if (v.overdue === 'yes') {
    await rest.patch(`coach_todos?id=eq.${row.id}`, { planned_on: addDaysKey(today, -3) });
    await page.goto(`${app}/coach/todos`);
    const listed = page.locator(`[data-todo-row="${row.id}"]`).first();
    await until(async () => (await listed.count()) > 0, 8000);
    if (!(await listed.count())) rec.wrong('overdue-not-listed', 'a to-do three days late isn’t on To-dos');
    else {
      const said = await listed.locator('[data-fact="overdue"]').first().innerText().catch(() => '');
      rec.note('overdue', said);
      if (!/Overdue/i.test(said) || (await listed.getAttribute('data-overdue')) !== 'true') rec.workaround('overdue-not-said', 'a to-do three days late isn’t called overdue');
    }
  }
}

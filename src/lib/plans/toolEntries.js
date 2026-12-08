import { getLocalDateKey } from '../dateFormatter';
import { dayKeyWords } from '../time/index.js';
import { MY_TABLES, fileWord, openRow, toCsv } from '../dataExport/tables.js';
import { ownClock, ownRows } from '../dataExport/collect.js';
import { makeZip } from '../dataExport/zip.js';

// "Download my entries" on a locked tool's page (follow-up 7c, Tim, 3 Dec): moving to a lower plan locks the tools
// outside it, but nobody loses what they saved. Each tool's own rows, by the tables Download my data reads (MY_TABLES)
// and, where one table holds several tools, the column that tells them apart. Every read is made with the person's own
// sign-in AND filtered to their own rows (`user_id`), as Download my data's are, so nobody else's entry is ever in it.
// A tool with its own PDF gives that PDF (the Meeting planner, from its saved row); every other tool gives the same
// files as Download my data, for this tool only. Pure apart from the reads; tested in
// tests/performance/locked-entries.test.mjs and tests/plans/plan-offer.mjs (local stand-in).

const of = (table, where = null) => ({ table, where });
const decision = (type) => of('decisions', { col: 'tool_type', val: type });
const answers = (tool) => of('tool_answers', { col: 'tool', val: tool });

/**
 * Each tool on a paid plan (src/lib/plans/toolLevels.js), with where its entries are kept. The first is the one that
 * says whether there are any. The Dashboard keeps nothing of its own (it draws the plan and the sprint).
 */
export const TOOL_ENTRIES = Object.freeze({
  ipp: [of('performance_plans'), of('plan_versions'), of('outcome_objectives'), of('objective_figures'), of('plan_strategies'), of('strategy_objectives'), of('missions'), of('mission_versions'), of('mission_progress_reviews')],
  sprint: [of('sprints'), of('sprint_habits'), of('sprint_habit_settings'), of('habits'), of('habit_logs'), of('todos'), of('todo_moves'), of('week_scores'), of('sprint_reviews'), of('sprint_summaries'), of('recovery_periods'), of('recovery_recharge_answers')],
  dash: [],
  peak: [of('peak_moments'), of('peak_reviews')],
  travel: [of('travel_plans'), of('travel_flights'), of('travel_away'), of('travel_plan_moments'), of('travel_ticks')],
  grow: [decision('grow')],
  inv: [decision('inversion')],
  time: [decision('stop_doing_audit')],
  debrief: [of('weekly_debriefs')],
  aar: [of('journal_entries')],
  lbr: [of('wheel_of_life_checkins'), of('wheel_of_life_areas'), of('wheel_of_life_settings'), answers('life_balance')],
  check: [of('checkins')],
  meet: [decision('plan_meeting')],
  prep: [decision('difficult-conversation')],
  fb: [decision('tough-conversation')],
  team: [answers('team_check')],
  hc: [decision('strategic-alignment')],
});

/** The tools whose entries come as their own PDFs: the PDF made from one saved row. */
export const PDF_TOOLS = Object.freeze(['meet']);

/** Where a tool's entries are kept, each with Download my data's folder and file name. Unknown tools have none. */
export function sourcesOf(toolKey) {
  const list = Object.prototype.hasOwnProperty.call(TOOL_ENTRIES, toolKey) ? TOOL_ENTRIES[toolKey] : [];
  return list.map((s) => {
    const t = MY_TABLES.find((m) => m.table === s.table);
    return { ...s, key: t?.key || 'user_id', order: t?.order || ['id'], folder: t?.folder || 'Entries', file: t?.file || s.table };
  });
}

/**
 * Whether someone has saved anything with a tool: true, false, or null when it can't be read just now (the page then
 * shows nothing, never a download that can't work).
 */
export async function hasEntries(client, userId, toolKey) {
  const first = sourcesOf(toolKey)[0];
  if (!first || !userId) return false;
  let q = client.from(first.table).select('*', { count: 'exact', head: true }).eq(first.key, userId);
  if (first.where) q = q.eq(first.where.col, first.where.val);
  const { count, error } = await q;
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|Could not find the table/i.test(error.message || '')) return false;
    return null;
  }
  return Number(count) > 0;
}

/** Every one of the person's own rows for a tool: { rows: [{ source, rows }], skipped }. */
export async function toolRows(client, userId, toolKey) {
  if (!userId) throw new Error('Sign in to carry on.');
  const out = [];
  const skipped = [];
  for (const s of sourcesOf(toolKey)) {
    const rows = await ownRows(client, s.table, s.key, userId, s.where, s.order);
    if (rows == null) skipped.push(s.file);
    // Belt and braces: only rows that are the person's own, whatever came back.
    else out.push({ source: s, rows: rows.filter((r) => r && r[s.key] === userId && (!s.where || r[s.where.col] === s.where.val)) });
  }
  return { rows: out, skipped };
}

/** The download's file name: "Meeting planner entries, 2026-12-03.zip". */
export const entriesName = (toolName, day, ending = 'zip') => `${fileWord(`${toolName} entries`, 'Entries')}, ${day}.${ending}`;

/** The read me inside a tool's ZIP. */
export function entriesReadme({ toolName, dayWords, zone = '', skipped = [] }) {
  const lines = [
    `The Clarity Portal: your entries from ${toolName}, made on ${dayWords}.`,
    '',
    'Each .csv file opens in Excel, Numbers or Google Sheets. "All data.json" holds the same in one file, for another service to read.',
    zone ? `Times are on your own clock (${zone}). "All data.json" keeps them as they are stored, in UTC.` : 'Times are as they are stored, in UTC.',
  ];
  if (skipped.length) lines.push('', 'These couldn’t be read just now, so they aren’t included. Try again to add them:', ...skipped.map((s) => `- ${s}`));
  return `${lines.join('\n')}\n`;
}

/**
 * The files for a tool with no PDF of its own: the read me, a CSV for each table with rows, and "All data.json", as
 * Download my data makes them.
 */
export function entriesFiles({ toolName, rows, skipped = [], day, zone = '', clock = ownClock }) {
  const files = [];
  const all = {};
  for (const { source, rows: list } of rows) {
    if (!list.length) continue;
    files.push({ name: `${source.file}.csv`, body: toCsv(list, { clock }) });
    all[source.file] = list.map(openRow);
  }
  return [
    { name: 'Read me.txt', body: entriesReadme({ toolName, dayWords: dayKeyWords(day, { today: day }), zone, skipped }) },
    ...files,
    { name: 'All data.json', body: `${JSON.stringify(all, null, 2)}\n` },
  ];
}

const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };

/**
 * The download for one locked tool: { bytes, fileName, type, count }. `pdfOf(row)` makes a PDF tool's PDF from one of
 * its saved rows ({ bytes, fileName }); one entry is that PDF, several are a ZIP of them.
 */
export async function makeEntriesDownload({ client, userId, toolKey, toolName, pdfOf = null, day = getLocalDateKey(new Date()), zone = deviceZone() }) {
  const { rows, skipped } = await toolRows(client, userId, toolKey);
  const count = rows[0]?.rows.length || 0;
  if (PDF_TOOLS.includes(toolKey) && pdfOf && count) {
    const pdfs = [];
    for (const row of rows[0].rows) pdfs.push(await pdfOf(row));
    if (pdfs.length === 1) return { bytes: pdfs[0].bytes, fileName: pdfs[0].fileName, type: 'application/pdf', count };
    return { bytes: makeZip(pdfs.map((p) => ({ name: p.fileName, body: p.bytes }))), fileName: entriesName(toolName, day), type: 'application/zip', count };
  }
  const files = entriesFiles({ toolName, rows, skipped, day, zone });
  return { bytes: makeZip(files), fileName: entriesName(toolName, day), type: 'application/zip', count };
}

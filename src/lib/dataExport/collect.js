import { formatClockTime, getLocalDateKey, parseDbTimestamp } from '../dateFormatter';
import { shownInvoiceNumber } from '../billing/money.js';
import { shownInvoiceLine } from '../billing/invoiceLine.js';
import { dayKeyWords } from '../time/index.js';
import { MY_TABLES, fileWord, invoiceNumberOf, openRow, readableInvoice, readme, toCsv, zipName } from './tables.js';
import { makeZip } from './zip.js';

// "Download my data" (the Friday pack 2, part 3), the person's own export, made on their device with their own sign-in:
// the database's own rules decide what can be read, and each read is also filtered to their own rows, so nothing of
// anyone else's can be in it. Coaching comes through the client's own functions (my_session_recaps, my_agreements,
// my_invoices), which already leave out every amount and invoice an organisation pays for (061, 065), so an
// organisation-funded client gets no money files; the agreement PDFs are the copies kept at signing (064), a funded
// client's without money.

const PAGE = 1000;
// Far more than anyone writes; past it the read me and the page say what was left out (the break-it tester).
const MAX_ROWS = 200000;

/** A stored time on this device's own clock, for a spreadsheet: "2026-11-19 09:00". */
export const ownClock = (v) => {
  const d = parseDbTimestamp(v);
  return Number.isNaN(d.getTime()) ? String(v) : `${getLocalDateKey(d)} ${formatClockTime(v)}`;
};
const invoiceNo = invoiceNumberOf(shownInvoiceNumber);
/** A session's time in words on this device's clock: "Thu 19 Nov, 09:00". */
export const ownWhen = (v) => {
  const d = parseDbTimestamp(v);
  return Number.isNaN(d.getTime()) ? String(v || '') : `${dayKeyWords(getLocalDateKey(d), { today: getLocalDateKey(new Date()) })}, ${formatClockTime(v)}`;
};
const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };

/**
 * All of one table's rows that are the person's own, a page at a time, in a steady order (by id, so pages never skip
 * or repeat a row). Null when it can't be read now; `cut` set when it stopped at MAX_ROWS.
 */
export async function ownRows(client, table, key, id, where = null) {
  const out = [];
  let ordered = true;
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    let q = client.from(table).select('*').eq(key, id);
    if (where) q = q.eq(where.col, where.val);
    if (ordered && typeof q.order === 'function') q = q.order('id', { ascending: true });
    let { data, error } = await q.range(from, from + PAGE - 1);
    // A table with no id column is read in the database's own order.
    if (error && ordered && (error.code === '42703' || /column .*id.* does not exist/i.test(error.message || ''))) {
      ordered = false;
      let plain = client.from(table).select('*').eq(key, id);
      if (where) plain = plain.eq(where.col, where.val);
      ({ data, error } = await plain.range(from, from + PAGE - 1));
    }
    if (error) {
      // A table this database doesn't have (a migration not run yet) is simply not there: nothing to say.
      if (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|Could not find the table/i.test(error.message || '')) return [];
      return null;
    }
    out.push(...(data || []));
    if (!data || data.length < PAGE) return out;
  }
  out.cut = true;
  return out;
}

const bytesFrom64 = (b64) => {
  const raw = globalThis.atob(String(b64 || ''));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
};

/**
 * Every file of the person's own export. `pdfs` fetches the PDFs (signed agreements and invoices): given as functions,
 * so the tests and the page can hand in their own.
 * @param {{ client?: object, userId: string, onStep?: (done: number, of: number) => void,
 *           agreementPdf?: (version: object) => Promise<{ bytes: Uint8Array, fileName: string }|null>,
 *           invoicePdf?: (invoice: object) => Promise<{ bytes: Uint8Array, fileName: string }|null> }} o
 */
export async function collectMine({ client: given = null, userId, onStep = () => {}, agreementPdf = null, invoicePdf = null }) {
  if (!userId) throw new Error('Sign in to carry on.');
  // The portal's own database client, loaded only when none is handed in (the tests hand in their own).
  const client = given || (await import('../supabase')).supabase;
  const files = [];
  const all = {};
  const skipped = [];
  const steps = MY_TABLES.length + 4;
  let done = 0;
  const step = () => { done += 1; onStep(done, steps); };

  const prof = await client.from('profiles').select('*').eq('id', userId).limit(1);
  const me = prof.data?.[0] || null;
  if (prof.error) skipped.push('Your profile');
  else if (me) {
    all.Profile = openRow(me);
    files.push({ name: 'You/Profile.csv', body: toCsv([me], { clock: ownClock }) });
  }
  step();

  for (const t of MY_TABLES) {
    const rows = await ownRows(client, t.table, t.key || 'user_id', userId);
    if (rows == null) skipped.push(`${t.folder}, ${t.file}`);
    else if (rows.cut) skipped.push(`${t.folder}, ${t.file}: the rows after the first ${MAX_ROWS.toLocaleString('en-GB')}`);
    else if (rows.length) {
      files.push({ name: `${t.folder}/${t.file}.csv`, body: toCsv(rows, { clock: ownClock }) });
      (all[t.folder] ||= {})[t.file] = rows.map(openRow);
    }
    step();
  }

  // Coaching: summaries, agreements and invoices through the client's own functions.
  const recaps = await client.rpc('my_session_recaps');
  if (recaps.error && !/does not exist|Could not find/i.test(recaps.error.message || '')) skipped.push('Coaching, session summaries');
  const summaries = Array.isArray(recaps.data) ? recaps.data : [];
  if (summaries.length) {
    files.push({ name: 'Coaching/Session summaries.csv', body: toCsv(summaries.map((x) => ({ ...x, actions: (x.actions || []).map((a) => a.text || a.title || '').filter(Boolean).join('; ') })), { clock: ownClock }) });
    files.push({ name: 'Coaching/Session summaries.txt', body: summaryText(summaries) });
    (all.Coaching ||= {})['Session summaries'] = summaries;
  }
  step();

  const agr = await client.rpc('my_agreements');
  if (agr.error && !/does not exist|Could not find/i.test(agr.error.message || '')) skipped.push('Coaching, agreements');
  const versions = Array.isArray(agr.data) ? agr.data : [];
  const funded = versions.some((v) => v.funded_by || v.terms?.fundedBy || v.agreement_kind === 'team');
  if (versions.length) {
    files.push({ name: 'Coaching/Agreements.json', body: `${JSON.stringify(versions.map(openRow), null, 2)}\n` });
    (all.Coaching ||= {}).Agreements = versions.map(openRow);
    for (const v of versions.filter((x) => x.client_signed_at || x.signed_at || x.status === 'signed')) {
      try {
        const pdf = agreementPdf ? await agreementPdf(v) : null;
        if (pdf?.bytes?.length) files.push({ name: `Coaching/Agreements/${fileWord(pdf.fileName, `Agreement ${v.reference || ''} version ${v.version || ''}.pdf`)}`, body: pdf.bytes });
      } catch { skipped.push(`Coaching, the signed PDF of agreement ${v.reference || ''} version ${v.version || ''}`.replace(/\s+/g, ' ')); }
    }
  }
  step();

  // my_invoices lists only invoices the person settles themselves: none an organisation pays.
  const inv = await client.rpc('my_invoices');
  if (inv.error && !/does not exist|Could not find/i.test(inv.error.message || '')) skipped.push('Coaching, invoices');
  const invoices = Array.isArray(inv.data) ? inv.data : [];
  if (invoices.length) {
    files.push({ name: 'Coaching/Invoices.csv', body: toCsv(invoices.map((i) => readableInvoice(i, { number: invoiceNo, line: shownInvoiceLine })), { clock: ownClock }) });
    (all.Coaching ||= {}).Invoices = invoices.map(openRow);
    for (const i of invoices) {
      try {
        const pdf = invoicePdf ? await invoicePdf(i) : null;
        if (pdf?.bytes?.length) files.push({ name: `Coaching/Invoices/${fileWord(`Invoice ${invoiceNo(i) || ''}.pdf`, 'Invoice.pdf')}`, body: pdf.bytes });
      } catch { skipped.push(`Coaching, the PDF of invoice ${invoiceNo(i) || ''}`.trim()); }
    }
  }
  step();

  const who = [me?.first_name, me?.last_name].filter(Boolean).join(' ');
  // What Coaching holds, for the read me: only what is in the ZIP.
  const pdfsIn = (folder) => files.some((f) => f.name.startsWith(`Coaching/${folder}/`));
  const coaching = [summaries.length && 'session summaries', versions.length && (pdfsIn('Agreements') ? 'agreements, with their signed PDFs' : 'agreements'),
    invoices.length && (pdfsIn('Invoices') ? 'invoices, with their PDFs' : 'invoices')].filter(Boolean);
  return { files, all, skipped, funded, who, coaching };
}

/** The summaries as words to read, newest first. */
export function summaryText(summaries, when = ownWhen) {
  return [...summaries]
    .sort((a, b) => String(b.starts_at || '').localeCompare(String(a.starts_at || '')))
    .map((s) => {
      const actions = (Array.isArray(s.actions) ? s.actions : []).map((a) => `- ${a.text || a.title || ''}`.trim()).filter((l) => l !== '-');
      return [`Session on ${when(s.starts_at)}${s.coach_first_name ? `, with ${s.coach_first_name}` : ''}`, '', String(s.recap || '').trim(), ...(actions.length ? ['', 'Actions:', ...actions] : []), '', '---', ''].join('\n');
    })
    .join('\n');
}

/** The ZIP: the readme, every file, and all of it in one JSON. */
export function zipOf({ files, all, skipped, funded, who, coaching = [] }, { coach = false, day = getLocalDateKey(new Date()), zone = deviceZone() } = {}) {
  const list = [
    { name: 'Read me.txt', body: readme({ who, day, coach, skipped, funded, zone, coaching, dayWords: dayKeyWords(day, { today: getLocalDateKey(new Date()) }) }) },
    ...files,
    { name: 'All data.json', body: `${JSON.stringify(all, null, 2)}\n` },
  ];
  return { bytes: makeZip(list), fileName: zipName(who, day), skipped: skipped.length };
}

export { bytesFrom64 };

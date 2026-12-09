// A client's history, searched (fix list 1, h; Tim, 30 Nov, 14:16; decisions 14:17): a client's page is the overview
// alone, with "Search Nadia's history" under the name and its main button. One plain word search over everything the
// coach holds for that client: sessions and their summaries, private notes (the client's and each session's), to-dos,
// files, agreements, invoices and emails. Each result names its kind and its day, newest first, and opens that item.
// Typing a kind's word ("invoice", "summary") finds that kind, so the old timeline's kind filter has gone.
//
// Plain words only: every word typed must appear in the item (its name, its words, its kind or its day), or start one
// of its kind's words. The meaning search comes later with the client search prompt.
//
// Pure: it reads only the rows it is handed, which the coach's own reads already hold under the database's rules
// (a coach sees only their own clients' rows; an associate only theirs), so it can never show another coach's client.
import { dayIn } from '../time/index.js';
import { parseDbTimestamp } from '../dateFormatter.js';
import { moneyWords, shownInvoiceNumber } from '../billing/money.js';
import { dayWords, clean } from './model.js';
import { sessionRow } from './day.js';
import { shownInvoiceLine } from '../billing/invoiceLine.js';
import { emailTitle } from './crm.js';
import { funderOf } from './agreementWaits.js';

/** Each kind: its name on a result, and the words that find it. */
export const HISTORY_KINDS = {
  session: { label: 'Session', words: ['session', 'sessions', 'call', 'calls', 'coaching'] },
  summary: { label: 'Session summary', words: ['summary', 'summaries', 'recap', 'recaps'] },
  sessionNote: { label: 'Session note', words: ['note', 'notes', 'private', 'supervision'] },
  note: { label: 'Private note', words: ['note', 'notes', 'private'] },
  todo: { label: 'To-do', words: ['to-do', 'to-dos', 'todo', 'todos', 'task', 'tasks'] },
  file: { label: 'File', words: ['file', 'files', 'document', 'documents'] },
  agreement: { label: 'Agreement', words: ['agreement', 'agreements', 'contract', 'contracts'] },
  // Not "paid" or "settled": those find only invoices that say so (the break-it tester: an overdue one was found).
  invoice: { label: 'Invoice', words: ['invoice', 'invoices', 'payment', 'payments'] },
  email: { label: 'Email', words: ['email', 'emails', 'message', 'messages', 'mail'] },
  // A client who was a lead keeps the lead's history (Won carries it over without copying: crm.js's carriedTimeline),
  // as Everything did before this search replaced it.
  lead: { label: 'Lead history', words: ['lead', 'leads', 'history'] },
};

const MONTHS_LONG = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const oneLine = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
// Saved times read through parseDbTimestamp (rule 19: live's timestamps carry no zone ending), a day alone as that day.
const instantOf = (at) => {
  if (!at) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(at))) return null;
  const d = parseDbTimestamp(at);
  return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
};
const dayKeyOf = (at, zone) => {
  if (!at) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(at))) return String(at);
  const d = instantOf(at);
  return d ? dayIn(zone, d) : null;
};
// Newest first by the real moment; an item with a day only (an open to-do's planned day) sorts at that day's noon.
const momentOf = (item) => instantOf(item.at)?.getTime() ?? Date.parse(`${item.day}T12:00:00Z`);
const nameOf = (text, max = 80) => {
  const t = oneLine(text);
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};
const invoiceName = (inv) => { const n = shownInvoiceNumber(inv); return n ? `Invoice ${n}` : 'Invoice'; };

/**
 * Every item of this client's history, newest first, before any search.
 * @returns {{ key, kind, at, day, title, body, open }[]} open says what opening it does: { type, id, ... }
 */
export function clientHistory({
  profileId, sessions = [], sessionNotes = [], notes = [], todos = [], files = [], agreements = [], invoices = [], emails = [], emailLinks = [],
  person = null, zone = 'Europe/London', todayKey, leadHistory = [], leadOf = () => null,
}) {
  const items = [];
  const push = (kind, at, title, body, open, key, label = null) => {
    const day = dayKeyOf(at, zone);
    if (!day) return;
    items.push({ key: key || `${kind}:${open.id}`, kind, at: String(at), day, title: nameOf(title) || HISTORY_KINDS[kind].label, body: oneLine(body), open, ...(label ? { label } : {}) });
  };
  const mine = sessions.filter((s) => s.profile_id === profileId);
  for (const s of mine) {
    const row = sessionRow(s, todayKey);
    push('session', s.starts_at, row.title, [...row.facts, s.place].filter(Boolean).join(', '), { type: 'session', id: s.id });
    // Named as the session is: the grey line under it gives its kind and day, so the name never repeats the day (the UI tester).
    if (clean(s.recap)) push('summary', s.recap_sent_at || s.written_up_at || s.starts_at, row.title, s.recap, { type: 'session', id: s.id }, `summary:${s.id}`);
    const n = sessionNotes.find((x) => x.session_id === s.id);
    const words = n ? [n.focus, n.insight, n.next_time, n.supervision].map(oneLine).filter(Boolean) : [];
    if (words.length) push('sessionNote', s.starts_at, `Notes on the ${row.title.toLowerCase()}`, words.join(' '), { type: 'session', id: s.id }, `snote:${s.id}`);
  }
  for (const n of notes.filter((x) => x.profile_id === profileId)) push('note', n.created_at || n.noted_on, n.body, n.body, { type: 'note', id: n.id });
  for (const t of todos.filter((x) => x.profile_id === profileId)) push('todo', t.done_at || t.planned_on || t.created_at, t.title, [t.notes, t.done_at ? 'Done' : null].filter(Boolean).join(' '), { type: 'todo', id: t.id });
  for (const f of files.filter((x) => x.profile_id === profileId)) push('file', f.created_at, f.name, `Added by ${f.added_by === 'client' ? 'them' : 'you'}`, { type: 'file', id: f.id });
  for (const a of agreements) push('agreement', a.at, a.name, [a.sub, a.value].filter(Boolean).join(', '), { type: 'agreement', id: a.id });
  for (const inv of invoices) {
    const amount = Number(inv.total_minor) || 0;
    const state = inv.voided_at ? 'Voided' : inv.status === 'paid' ? 'Settled' : inv.status === 'sent' ? 'Sent' : inv.status === 'draft' ? 'Draft' : '';
    const lines = (Array.isArray(inv.lines) ? inv.lines : []).map((l) => shownInvoiceLine(l?.description || '')).filter(Boolean);
    // B285: an invoice to the organisation that funds them says who it went to ("To Tessaline Partners").
    const to = inv.funderName ? `To ${inv.funderName}` : '';
    push('invoice', inv.paid_at || inv.sent_at || inv.issued_on || inv.created_at, invoiceName(inv), [to, state, amount ? moneyWords(amount, inv.currency === 'USD' ? 'USD' : 'GBP') : '', ...lines].filter(Boolean).join(', '), { type: 'invoice', id: inv.id }, null, inv.funderName ? `Invoice to ${inv.funderName}` : null);
  }
  const linked = new Set(emailLinks.filter((l) => l.person_kind === 'client' && l.person_id === profileId).map((l) => l.email_id));
  for (const e of emails.filter((x) => linked.has(x.id) && !x.hidden)) push('email', e.sent_at, emailTitle(e, person) || clean(e.subject) || 'No subject', [e.direction === 'in' ? `From ${person?.name || 'them'}` : `To ${person?.name || 'them'}`, e.snippet].filter(Boolean).join(', '), { type: 'email', id: e.id });
  const mailed = new Set(items.filter((i) => i.kind === 'email').map((i) => i.open.id));
  for (const r of leadHistory) {
    if (r.emailId && mailed.has(r.emailId)) continue;
    push('lead', r.at, r.title, [r.tag, ...(r.lines || [])].filter(Boolean).join(' '), r.emailId ? { type: 'email', id: r.emailId } : { type: 'lead', id: leadOf(r.id) }, `lead:${r.id}`);
  }
  return items.sort((x, y) => momentOf(y) - momentOf(x));
}

/** Whether one of an invoice's lines names the client by their full name. */
const namesClient = (inv, name) => {
  const who = clean(name).toLowerCase();
  return Boolean(who) && (Array.isArray(inv?.lines) ? inv.lines : []).some((l) => clean(l?.description).toLowerCase().includes(who));
};

/**
 * The invoices a client's history searches (B285, cycle 27; NEXT.md 9 Dec 16:22, HubSpot shows a contact's company's
 * invoices on the contact): the client's own (theirs, or under one of their agreements), and the invoices addressed to
 * the organisation that funds their coaching (an engagement of theirs linked to it, or funded by its name), unless an
 * invoice is plainly another client's (it names another person, another client's engagement or another client's
 * agreement). An organisation's invoice carries `funderName`, so its result reads "To Tessaline Partners". Voided ones
 * stay, as the client's own do. Pure: only the rows handed in.
 * NEXT.md 9 Dec 18:22 answer 4 (HubSpot links an invoice to the company, not to every contact): an organisation's invoice
 * that names no person (no engagement of theirs, no agreement of theirs, no line with their name, `clientName`) is on
 * the organisation's page only, never in each funded client's history.
 * @returns {object[]}
 */
export function historyInvoices({ profileId, invoices = [], agreements = [], engagements = [], organisations = [], clientName = '' }) {
  if (!profileId) return [];
  const mineEng = new Set((engagements || []).filter((e) => e && e.profile_id === profileId).map((e) => e.id));
  const mineAg = new Set((agreements || []).filter((a) => a && a.profile_id === profileId).map((a) => a.id));
  const funders = new Map();
  for (const e of engagements || []) {
    if (!e || e.profile_id !== profileId) continue;
    const org = funderOf(e, organisations);
    if (org) funders.set(org.id, org);
  }
  const agreementOf = new Map((agreements || []).filter(Boolean).map((a) => [a.id, a]));
  const out = [];
  for (const i of invoices || []) {
    if (!i) continue;
    if (i.profile_id === profileId || (i.agreement_id && mineAg.has(i.agreement_id))) { out.push(i); continue; }
    const org = i.organisation_id ? funders.get(i.organisation_id) : null;
    if (!org || (i.settles_to && i.settles_to !== 'organisation')) continue;
    if (i.profile_id) continue; // another person's own
    if (i.engagement_id && !mineEng.has(i.engagement_id)) continue; // another client's engagement
    const ag = i.agreement_id ? agreementOf.get(i.agreement_id) : null;
    if (i.agreement_id && ag?.profile_id && ag.profile_id !== profileId) continue; // another client's agreement
    // It names this client: their engagement, or a line with their name (B13's "Elena Vasquez: Coaching session, …").
    const named = (i.engagement_id && mineEng.has(i.engagement_id)) || namesClient(i, clientName);
    if (!named) continue; // the organisation's alone: its page lists it
    out.push({ ...i, funderName: clean(org.name) });
  }
  return out;
}

/**
 * The line under "Nothing in Ellis' history matches …" (B285): two kinds of thing to try, never the kind just searched
 * ("invoice" after "invoice" found nothing suggests summary and note instead).
 */
const HINT_KINDS = ['invoice', 'summary', 'note', 'agreement'];
export function emptyHistoryHint(typed) {
  const words = searchWords(typed);
  const asked = (kind) => {
    const key = kind === 'note' ? 'note' : kind;
    const its = HISTORY_KINDS[key]?.words || [kind];
    return words.some((w) => w.length >= 3 && its.some((k) => k.startsWith(w) || w.startsWith(k)));
  };
  const two = HINT_KINDS.filter((k) => !asked(k)).slice(0, 2);
  return `Try a word you wrote, or a kind of thing such as ${two[0]} or ${two[1]}.`;
}

/**
 * Text folded for matching, one character for one (the break-it tester): lower case where that keeps the length
 * ("İ" stays one letter), curly apostrophes as straight ones and curly double quotes as straight ones, so positions
 * found in the folded text are the same in the original and "doesn’t" matches "doesn't" either way round.
 */
export const fold = (t) => Array.from(String(t ?? ''), (c) => {
  if (c === '’' || c === '‘') return '\'';
  if (c === '“' || c === '”') return '"';
  // Accents ignored, one letter for one (cycle 2, B16: "siobhan" finds "Siobhán").
  const bare = c.normalize('NFD').replace(/\p{M}/gu, '');
  const l = (bare.length === 1 ? bare : c).toLowerCase();
  return l.length === 1 || l.length === c.length ? l : l.charAt(0);
}).join('');

/** The words a search is made of: folded, double quotes left out. */
export const searchWords = (q) => fold(oneLine(q)).replace(/"/g, '').split(' ').filter(Boolean);

const dayText = (day, todayKey) => {
  const [y, m] = day.split('-').map(Number);
  return `${dayWords(day, todayKey)} ${MONTHS_LONG[m - 1]} ${y}`.toLowerCase();
};

/**
 * The items a search finds, newest first, each with the words to draw: its name, "Invoice, Mon 30 Nov" and, where the
 * match is in its words rather than its name, a short piece of them around it. Highlights are given as parts
 * ({ text, hit }), so nothing typed is ever drawn as markup.
 */
export function searchHistory(items, q, { todayKey } = {}) {
  const words = searchWords(q);
  if (!words.length) return [];
  const out = [];
  for (const item of items) {
    const kind = HISTORY_KINDS[item.kind];
    const hay = fold(`${item.title} ${item.body} ${dayText(item.day, todayKey)}`);
    // "sessions" finds what "session" does (a plain plural), and a kind's word or its start finds that kind.
    const has = (w) => hay.includes(w) || (w.length > 3 && w.endsWith('s') && hay.includes(w.slice(0, -1)));
    // The start of a kind's word counts from 4 letters ("not" never finds every note, "cal" every session).
    const ok = words.every((w) => has(w) || (w.length >= 4 && kind.words.some((k) => k.startsWith(w))) || kind.words.includes(w));
    if (!ok) continue;
    const inTitle = words.some((w) => fold(item.title).includes(w));
    const inBody = words.find((w) => fold(item.body).includes(w));
    out.push({
      ...item,
      kindLine: `${item.label || kind.label}, ${dayWords(item.day, todayKey)}`,
      titleParts: parts(item.title, words),
      // A lead's history line is its words (as the old timeline drew them), so it shows them whatever matched.
      snippet: !inTitle && inBody && item.kind !== 'note' ? parts(around(item.body, inBody), words) : item.kind === 'lead' && item.body ? parts(nameOf(item.body, 140), words) : null,
    });
  }
  return out;
}

/** A piece of the words around the first match: about 40 characters before, 50 after, cut at spaces. */
function around(text, word) {
  const i = fold(text).indexOf(word);
  if (i < 0) return '';
  let a = Math.max(0, i - 40);
  let b = Math.min(text.length, i + word.length + 50);
  if (a > 0) { const sp = text.indexOf(' ', a); a = sp >= 0 && sp < i ? sp + 1 : a; }
  if (b < text.length) { const sp = text.lastIndexOf(' ', b); b = sp > i + word.length ? sp : b; }
  return `${a > 0 ? '…' : ''}${text.slice(a, b)}${b < text.length ? '…' : ''}`;
}

/** The text in parts, each typed word found in it marked, longest first, never overlapping. */
export function parts(text, words) {
  const lower = fold(text);
  const marks = [];
  for (const w of [...words].sort((x, y) => y.length - x.length)) {
    for (let i = lower.indexOf(w); i >= 0; i = lower.indexOf(w, i + w.length)) {
      if (!marks.some(([s, e]) => i < e && i + w.length > s)) marks.push([i, i + w.length]);
    }
  }
  marks.sort((x, y) => x[0] - y[0]);
  const out = [];
  let at = 0;
  for (const [s, e] of marks) {
    if (s > at) out.push({ text: text.slice(at, s), hit: false });
    out.push({ text: text.slice(s, e), hit: true });
    at = e;
  }
  if (at < text.length) out.push({ text: text.slice(at), hit: false });
  return out;
}

/** How many results show before "Show all" (the UI tester: 46 sessions grew a phone's page to 3,800px). */
export const FIRST_RESULTS = 30;

/** "3 results", "1 result" or "No results", for the screen reader's live line. */
export const resultsWords = (n) => (n ? `${n} ${n === 1 ? 'result' : 'results'}` : 'No results');

/** The key a history item's meaning is kept under (077's search_vectors: a lower-case kind, then the item). */
export const historyMeaningKey = (item) => `coach_${String(item.kind).replace(/[^a-z]/gi, '_').toLowerCase()}:${String(item.key || item.open?.id).replace(/[^A-Za-z0-9:_.-]/g, '_').slice(0, 150)}`;

/**
 * The history items found by meaning alone (client-search.md: the per-client box "now uses the same meaning search"),
 * after every one found by its words: close in meaning to what was typed (077's model), not already found, nearest first.
 */
export function historyByMeaning(items, found, { vectors, queryVector, todayKey, closeness, min } = {}) {
  if (!vectors || !queryVector || !closeness) return [];
  const have = new Set(found.map((f) => f.key));
  return items
    .filter((i) => !have.has(i.key) && vectors.has(historyMeaningKey(i)))
    .map((i) => ({ i, c: closeness(queryVector, vectors.get(historyMeaningKey(i))) }))
    .filter((x) => x.c >= min)
    .sort((a, b) => b.c - a.c)
    .slice(0, 20)
    .map(({ i }) => ({ ...i, kindLine: `${i.label || HISTORY_KINDS[i.kind].label}, ${dayWords(i.day, todayKey)}`, titleParts: [{ text: i.title, hit: false }], snippet: null }));
}

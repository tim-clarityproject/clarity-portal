// The client search's reads (client-search.md, item 5): everything the signed-in person can search, from their own
// reads only. The database's rules already give each person their own rows and nothing else, so one client can never
// find another's, and an organisation's sponsor never reads a client's writing. Each item:
//   { key, kind, title, line, day (YYYY-MM-DD, for the date switch), words (what is searched and snipped), to }
// Titles, routes and dates come from the saved lists' own rows (planRows, reviewRows), so a result opens exactly what
// My plans and My reviews open.
import { supabase } from '../supabase';
import { loadSavedPlans, loadSavedReviews } from '../savedItemsApi';
import { planRows, reviewRows } from '../savedItems';
import { loadToolAnswers } from '../toolAnswers';
import { textOf } from '../dailyJournal';
import { loadAgreements } from '../coaching/agreements';
import { agreementSections, agreementTitle, currentAgreement, seesMoneyFor, signedVersions } from '../coaching/agreementRules';
import { loadCoaching } from '../coaching';
import { COACHING_PATH } from '../coachingRules';
import { loadMySessions } from '../coach/bookingActions';
import { formatDayMonthTime, formatSavedDate, getLocalDateKey, parseDbTimestamp } from '../dateFormatter';
import { getAppDay } from '../time/appDay.js';
import { reviewWords } from '../afterAction/model.js';

const MAX_WORDS = 4000;
const SKIP_KEY = /(^|_)(id|ids|at|status|kind|type|key|version|step|draft|order|index|rating|score|planKind|planId|dateKey|tool|area|zone|colour|color)$/i;
const NOT_WORDS = /^([0-9a-f-]{36}|\d{4}-\d{2}-\d{2}(T[\d:.+Z-]*)?|https?:\/\/\S+|true|false|null)$/i;

/** Every piece of writing in a saved record, as one plain text: strings only, never ids, dates or settings. */
export function wordsOf(value, depth = 0, out = []) {
  if (value == null || depth > 6 || out.length > 400) return out;
  if (typeof value === 'string') {
    const s = value.trim();
    if (s.startsWith('[') || s.startsWith('{')) {
      try { return wordsOf(JSON.parse(s), depth + 1, out); } catch { /* plain words */ }
    }
    if (s && !NOT_WORDS.test(s)) out.push(s);
    return out;
  }
  if (Array.isArray(value)) { for (const v of value) wordsOf(v, depth + 1, out); return out; }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) if (!SKIP_KEY.test(k)) wordsOf(v, depth + 1, out);
  }
  return out;
}
const joined = (parts) => parts.flat().filter(Boolean).join(' · ').replace(/\s+/g, ' ').slice(0, MAX_WORDS);
const dayOf = (v) => {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v);
  const d = parseDbTimestamp(v);
  return d && !Number.isNaN(d.getTime()) ? getLocalDateKey(d) : null;
};
const dayWords = (key) => (key ? formatSavedDate(new Date(`${key}T12:00:00`)) : '');
const settled = (p) => p.then((v) => v, () => null);

/** A saved row from My plans or My reviews as a search item, with its record's words. */
function savedItem(row, words) {
  const day = dayOf(row.day || row.date || row.sortAt || row.raw?.created_at);
  const kindWord = row.source === 'journal' ? 'journal' : row.source === 'debrief' ? 'debrief' : /review|hs-checkin|wheel|day$|^after-action$|^weekly$/.test(row.source) ? 'review' : 'plan';
  return {
    key: `${row.source.replace(/[^a-z]/g, '_')}:${row.dbId || row.id}`,
    kind: kindWord,
    title: row.title,
    line: [row.typeLabel, row.dateLabel || dayWords(day)].filter(Boolean).join(', '),
    day,
    words: words || '',
    to: row.to,
    draft: row.isDraft === true,
  };
}

/** The person's writing: journals, reviews, debriefs, check-ins, plans and tools' saved answers. */
async function writing(userId, today) {
  const [plans, reviews, bodies, checkinAnswers, toolAnswers] = await Promise.all([
    settled(loadSavedPlans(userId)),
    settled(loadSavedReviews(userId)),
    settled(supabase.from('daily_journals').select('id, body').eq('user_id', userId).eq('status', 'final').then(({ data, error }) => (error ? null : data))),
    settled(supabase.from('checkins').select('id, answers, goals').eq('user_id', userId).then(({ data, error }) => (error ? null : data))),
    settled(Promise.all([loadToolAnswers(userId, 'team_check'), loadToolAnswers(userId, 'emotional_wash')]).then((a) => a.flat())),
  ]);
  const body = new Map((bodies || []).map((j) => [j.id, textOf(j.body)]));
  // A check-in's chosen options are stored as their keys ("often", "sometimes"), never the words on the page: only what
  // was typed is searched (the functionality tester).
  const typedOnly = (list) => list.filter((w) => !/^[a-z0-9_-]+$/.test(w));
  const answers = new Map((checkinAnswers || []).map((c) => [c.id, typedOnly(wordsOf([c.answers, c.goals])).join(' ')]));
  // The day's plan and review and the week's debrief, by their own id (the saved rows don't carry their record).
  const byId = (list) => new Map((list || []).map((r) => [r.id, r]));
  const dayPlans = byId(plans?.dayPlans);
  const dayReviews = byId(reviews?.dayReviews);
  const debriefs = byId(reviews?.debriefs);
  const tools = new Map((toolAnswers || []).map((t) => [t.id, wordsOf([t.title, t.answers]).join(' ')]));
  const out = [];
  out.complete = Boolean(plans && reviews && bodies && checkinAnswers && toolAnswers);
  if (plans) {
    for (const r of planRows(plans, today)) {
      const raw = r.raw || {};
      const words = r.source === 'decision' ? joined([raw.title, wordsOf(raw.form_data)])
        : r.source === 'day-plan' ? joined(wordsOf((({ grateful_for: a, way_of_being: b, biggest_risk: c, risk_response: d }) => [a, b, c, d])(dayPlans.get(r.dbId) || raw)))
          : r.source === 'tool-answers' ? tools.get(r.dbId) || ''
            : r.source === 'pop' ? joined([raw.title])
              : joined([r.title]);
      out.push(savedItem(r, words));
    }
  }
  if (reviews) {
    for (const r of reviewRows(reviews, today)) {
      const raw = r.raw || {};
      const words = r.source === 'journal' ? (body.get(r.dbId) || '')
        : r.source === 'day-review' ? joined(wordsOf((({ where_it_showed: a, went_well: b, differently: c, tomorrow: d, on_my_mind: e }) => [a, b, c, d, e])(dayReviews.get(r.dbId) || raw)))
          : r.source === 'debrief' ? joined(wordsOf((({ stress: a, went_well: b, got_in_way: c, adjust: d }) => [a, b, c, d])(debriefs.get(r.dbId) || raw)))
            : r.source === 'hs-checkin' ? answers.get(r.dbId) || ''
              : r.source === 'after-action' ? reviewWords(raw.content)
                : (r.source === 'day' || r.source === 'entry') ? joined([raw.title, wordsOf(raw.content), wordsOf(raw.data)])
                : joined([r.title]);
      out.push(savedItem(r, words));
    }
  }
  const shown = out.filter((i) => !i.draft);
  shown.complete = out.complete;
  return shown;
}

/** The Individual Performance Plan: My Mission, the Outcome Objectives and the Strategies of the live plan. */
async function thePlan(userId) {
  const { data: plan } = await supabase.from('performance_plans').select('id, mission, updated_at').eq('user_id', userId).eq('status', 'active').maybeSingle();
  if (!plan) return [];
  const [objectives, strategies] = await Promise.all([
    settled(supabase.from('outcome_objectives').select('id, name, updated_at').eq('plan_id', plan.id).then(({ data }) => data || [])),
    settled(supabase.from('plan_strategies').select('id, name, description, updated_at').eq('plan_id', plan.id).then(({ data }) => data || [])),
  ]);
  const out = [];
  if (String(plan.mission || '').trim()) {
    out.push({ key: `mission:${plan.id}`, kind: 'plan', title: 'My Mission', line: 'Individual Performance Plan', day: null, words: plan.mission, to: { path: '/performance-plan', hash: '#my-mission' } });
  }
  for (const o of objectives || []) {
    if (String(o.name || '').trim()) out.push({ key: `objective:${o.id}`, kind: 'plan', title: o.name, line: 'Outcome Objective', day: null, words: o.name, to: { path: '/performance-plan' } });
  }
  for (const s of strategies || []) {
    if (String(s.name || '').trim()) out.push({ key: `strategy:${s.id}`, kind: 'plan', title: s.name, line: 'Strategy', day: null, words: joined([s.name, s.description]), to: { path: '/performance-plan' } });
  }
  return out;
}

/** Their coaching: the agreement clause by clause, session summaries and commitments, sessions, invoices. */
async function coaching(userId) {
  const [agreements, coachingData, sessions, rawInvoices] = await Promise.all([
    settled(loadAgreements(userId)), settled(loadCoaching(userId)), settled(loadMySessions()),
    // Each invoice's own lines, to search ("Leadership partnership"): the tidied invoices leave them out.
    settled(supabase.rpc('my_invoices').then(({ data, error }) => (error ? [] : data || []))),
  ]);
  const linesOf = new Map((rawInvoices || []).map((i) => [i.id, wordsOf((i.lines || []).map((l) => l?.description || l))]));
  const out = [];
  const rows = agreements?.agreements || [];
  const current = currentAgreement(rows);
  const versions = [...new Set([current, ...signedVersions(rows).slice(0, 2)].filter(Boolean))];
  for (const v of versions) {
    const day = dayOf(v.signedAt || v.sentAt);
    const where = v === current ? 'Your coaching agreement' : `${agreementTitle(v)}`;
    for (const s of agreementSections(v)) {
      const words = joined(wordsOf(s.paragraphs));
      if (!words) continue;
      out.push({ key: `agreement:${v.id}:${String(s.key || s.title || 'opening').replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 60)}`, kind: 'agreement', title: s.title || 'Your coaching agreement', line: [where, dayWords(day)].filter(Boolean).join(', '), day, words: joined([s.title, words]), to: { path: `/coaching/agreement/${v.id}` } });
    }
  }
  // An organisation-funded client never sees money (agreementRules' seesMoneyFor; my_invoices gives them none anyway).
  if (!current || seesMoneyFor(current)) {
    for (const i of agreements?.invoices || []) {
      if (!i.number) continue;
      const day = dayOf(i.paidAt || i.issuedOn || i.dueOn);
      out.push({ key: `invoice:${i.id}`, kind: 'invoice', title: `Invoice ${i.number}`, line: [i.status === 'paid' ? 'Settled' : 'Due', dayWords(dayOf(i.status === 'paid' ? i.paidAt : i.dueOn))].filter(Boolean).join(' '), day, words: joined([`Invoice ${i.number}`, linesOf.get(i.id) || []]), to: { path: '/my-account/invoices' } });
    }
  }
  for (const r of coachingData?.recaps || []) {
    const day = dayOf(r.starts_at);
    out.push({ key: `summary:${r.session_id}`, kind: 'summary', title: 'Session summary', line: ['Coaching session', dayWords(day)].filter(Boolean).join(', '), day, words: joined([r.recap, (r.actions || []).map((a) => a.title)]), to: { path: COACHING_PATH } });
  }
  const coming = Array.isArray(sessions?.data) ? sessions.data : [];
  coming.slice(0, 6).forEach((s) => {
    if (!s?.starts_at) return;
    out.push({ key: `session:${s.session_id}`, kind: 'session', title: 'Coaching session', line: formatDayMonthTime(s.starts_at), day: dayOf(s.starts_at), words: joined([`${s.minutes || ''} minutes`, s.place_kind === 'zoom' ? 'on Zoom' : s.location, s.coach_first_name]), to: { path: COACHING_PATH } });
  });
  return { items: out, hasCoach: Boolean(current || coachingData?.recaps?.length || coming.length) };
}

/** Everything the person can search, and whether they have a coach (for Book my next session). */
export async function readSearchItems(userId) {
  if (!userId) return { items: [], hasCoach: false };
  const today = getAppDay(); // the saved lists' "Today’s plan" is the app's day
  const [written, plan, coached] = await Promise.all([settled(writing(userId, today)), settled(thePlan(userId)), settled(coaching(userId))]);
  // One item to a key (two agreement clauses can share a heading): a saved batch of numbers never fails on a repeat.
  const seen = new Set();
  const items = [...(written || []), ...(plan || []), ...(coached?.items || [])].filter((i) => !seen.has(i.key) && seen.add(i.key));
  // Complete: every read answered, so what isn't here is gone (the meaning's pruning waits for that).
  return { items, hasCoach: coached?.hasCoach === true, complete: Boolean(written?.complete && plan && coached) };
}

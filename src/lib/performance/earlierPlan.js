// An earlier plan (fix list 5, ii; migration 084): each old plan, converted at go-live, is kept as earlier versions of
// the Individual Performance Plan. Each version's snapshot reads as the plan's (`mission`, `strategies`) and keeps the
// whole old plan under `oldPlan`: its title, its strategies with their actions (an action ticked or measured, with
// its target and progress) and the reviews of that version. Pure code: what the Earlier versions list and one earlier
// version's page show. Tested in tests/performance/earlier-plan.test.mjs.

import { parseDbTimestamp } from '../dateFormatter';
import { quickMeasure } from './sprintStart';

/** "Start from my last plan" (follow-up 14, item 4): in place of Build my plan for someone with earlier versions and no current plan. */
export const START_FROM_LAST = 'Start from my last plan';
export const FROM_LAST_ADDRESS = '/performance-plan/build?from=last';
/** Beside it, never the only way in (NEXT.md 8 Dec 00:07): the builder with nothing carried across. */
export const START_BLANK = 'Start a blank plan';

const text = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const figure = (n) => (n == null ? '' : Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 }));

/** Whether a version's snapshot is an earlier plan's. */
export const isEarlier = (snapshot) => Boolean(snapshot && typeof snapshot === 'object' && snapshot.oldPlan && typeof snapshot.oldPlan === 'object');

/**
 * One action of an old strategy, as words: its name, and how it stood ("Done", "3 of 8 steps"). A status shows only
 * where one was saved (NEXT.md 8 Dec 19:24 §4): the read-only old plan never judges, so an action never ticked has no
 * line (never "Not done" by default), a figure never entered has none (never "No figure yet" or "0 of 8"), and "Not
 * done" shows only where a review of the plan saved it so.
 */
export function actionLine(t, { reviewed = false } = {}) {
  const name = text(t?.action) || 'An action with no words';
  if (t?.type === 'measurable') {
    const at = num(reviewed ? t.reviewed_value : t.current_value);
    const target = num(t.target_value);
    const unit = text(t.unit);
    const line = at == null ? ''
      : target == null ? `${figure(at)}${unit ? ` ${unit}` : ''} so far`
        : `${figure(at)} of ${figure(target)}${unit ? ` ${unit}` : ''}`;
    return { name, line, note: reviewed ? text(t.reviewed_note) : '' };
  }
  const done = reviewed ? t?.reviewed_is_done : t?.is_done;
  const line = done === true ? 'Done' : (reviewed && done === false ? 'Not done' : '');
  return { name, line, note: reviewed ? text(t?.reviewed_note) : '' };
}

// A review keeps no unit: it's taken from the plan's own action of the same Strategy and name (the UI tester).
const strategiesOf = (list, reviewed = false, units = new Map()) => (Array.isArray(list) ? list : []).filter((s) => s && typeof s === 'object').map((s, i) => ({
  key: `${i}`,
  name: text(s.name) || 'A Strategy with no name',
  description: text(s.description),
  actions: (Array.isArray(s.tactics) ? s.tactics : []).filter((t) => t && typeof t === 'object')
    .map((t) => actionLine(t.unit || !reviewed ? t : { ...t, unit: units.get(`${text(s.name)}|${text(t.action)}`) || '' }, { reviewed })),
}));
const unitsOf = (list) => {
  const out = new Map();
  for (const s of Array.isArray(list) ? list : []) {
    for (const t of Array.isArray(s?.tactics) ? s.tactics : []) if (text(t?.unit)) out.set(`${text(s.name)}|${text(t.action)}`, text(t.unit));
  }
  return out;
};

/**
 * One earlier version, as its page shows it.
 * @returns {{ mission: string, title: string, archived: boolean, strategies: object[], reviews: object[] }|null}
 */
export function earlierView(snapshot) {
  if (!isEarlier(snapshot)) return null;
  const old = snapshot.oldPlan;
  const snap = old.snapshot && typeof old.snapshot === 'object' ? old.snapshot : {};
  // A version kept before an old plan's versions held their whole plan has no strategies of its own: the plan's
  // strategies as converted are shown instead.
  const fromOld = strategiesOf(snap.strategies);
  const strategies = fromOld.length ? fromOld : (Array.isArray(snapshot.strategies) ? snapshot.strategies : []).map((s, i) => ({
    key: `${i}`, name: text(s?.name) || 'A Strategy with no name', description: text(s?.description), actions: [],
  }));
  const reviews = (Array.isArray(old.reviews) ? old.reviews : []).filter((r) => r && typeof r === 'object').map((r, i) => {
    const data = r.review && typeof r.review === 'object' ? r.review : {};
    return { key: text(r.id) || `${i}`, at: r.createdAt || null, draft: r.status === 'draft', strategies: strategiesOf(data.strategies, true, unitsOf(snap.strategies)) };
  });
  return {
    mission: text(snapshot.mission) || text(old.title),
    title: text(old.title) || text(snapshot.mission),
    archived: Boolean(old.archivedAt),
    strategies,
    reviews,
  };
}

/** The Earlier versions list's rows, newest first: each version with its plan's Mission. */
// A Mission in a list row: one line's worth, ending in "…" (the break-it tester: a 25,000-letter title filled the list).
const cut = (s, max = 140) => { const c = Array.from(s); return c.length > max ? `${c.slice(0, max - 1).join('').trimEnd()}…` : s; };

export function earlierRows(versions) {
  const rows = (Array.isArray(versions) ? versions : [])
    // The list's own light rows (mission, title), or whole versions (a snapshot with oldPlan).
    .filter((v) => v && (isEarlier(v.snapshot) || 'mission' in v || 'title' in v))
    .map((v) => ({ id: v.id, major: v.major, minor: v.minor, kind: v.kind, at: v.created_at,
      mission: cut(text(v.snapshot?.mission ?? v.mission) || text(v.snapshot?.oldPlan?.title ?? v.title)) }));
  const numbers = earlierNumbers(rows);
  return rows.map((r) => ({ ...r, ...numbers.get(r.id), label: `Version ${numbers.get(r.id).major}.${numbers.get(r.id).minor}` }))
    .sort((a, b) => timeOf(b) - timeOf(a));
}

const timeOf = (v) => (v.at ? parseDbTimestamp(v.at).getTime() : 0);

/**
 * The earlier versions' numbers, in date order (follow-up 14, item 4; Tim, 7 Dec): 084 kept each old version's own
 * number, and where two collided gave the next free one, so on Tim's account Version 1.5 (24 Sep, the oldest) sat below
 * 1.0. Shown instead: the oldest is 1.0, a major change starts the next whole number, a minor one the next point, so
 * newer is always higher. Display only: the stored numbers stay as 084 kept them. Map of id to { major, minor }.
 */
export function earlierNumbers(rows) {
  const out = new Map();
  let major = 0; let minor = 0;
  [...rows].sort((a, b) => timeOf(a) - timeOf(b) || String(a.id).localeCompare(String(b.id))).forEach((v, i) => {
    if (i === 0 || v.kind === 'major') { major += 1; minor = 0; } else minor += 1;
    out.set(v.id, { major, minor });
  });
  return out;
}

/**
 * The plan builder's start from the newest earlier version (follow-up 14, item 4: "Start from my last plan"), to check
 * and confirm: its Mission, its Strategies with their descriptions, and each old action as a weekly yes-or-no habit of
 * its Strategy (an old plan had no Outcome Objectives, so none come across), keeping a count where it had one
 * (convertedMeasure). `newId` makes each new row's id.
 * @returns {{ mission: string, strategies: object[], habits: object[] }|null}
 */
export function draftFromEarlier(snapshot, newId) {
  if (!isEarlier(snapshot)) return null;
  const old = snapshot.oldPlan;
  const snap = old.snapshot && typeof old.snapshot === 'object' ? old.snapshot : {};
  const source = Array.isArray(snap.strategies) && snap.strategies.length ? snap.strategies : (Array.isArray(snapshot.strategies) ? snapshot.strategies : []);
  const strategies = [];
  const habits = [];
  for (const s of source) {
    if (!s || typeof s !== 'object' || !text(s.name)) continue;
    const id = newId();
    strategies.push({ id, name: Array.from(text(s.name)).slice(0, 80).join(''), description: text(s.description) || null, objectiveIds: [] });
    for (const t of Array.isArray(s.tactics) ? s.tactics : []) {
      if (!t || typeof t !== 'object' || !text(t.action)) continue;
      habits.push({ id: newId(), strategyId: id, name: Array.from(text(t.action)).slice(0, 80).join(''), ...convertedMeasure(t), unit: '', per: 'week', direction: 'higher', impact: 2, topNumber: null });
    }
  }
  return { mission: Array.from(text(snapshot.mission) || text(old.title)).slice(0, 120).join(''), strategies, habits };
}

/**
 * How an old action is measured as a habit (cycle 6, NEXT.md 8 Dec 08:35 answer 4: "converted plans' counted habits
 * keep their count"; 5 test people's converted plans arrived all "Once a week", Faisal's "2 a week" among them). Read
 * as a habit typed in Start a sprint is read (quickMeasure): its own words, then a measured action's target with its
 * unit ("2" and "days a week": 2 a week; "Two client calls a week": 2 a week; "every Friday": once a week). An old
 * target with no week in its words is the old plan's total ("Read 12 books"), never a count a week, so that and
 * anything else stays a weekly yes or no, 084's rule.
 * @returns {{ measure: string, target: string }}
 */
export function convertedMeasure(action) {
  const name = text(action?.action);
  const said = quickMeasure(name);
  if (said.measure === 'count' || said.measure === 'yes_no_weekly') return said;
  const target = num(action?.target_value);
  if (action?.type === 'measurable' && target != null && Number.isInteger(target)) {
    const withUnit = quickMeasure(`${target} ${text(action.unit)}`);
    if (withUnit.measure === 'count' || withUnit.measure === 'yes_no_weekly') return withUnit;
  }
  return { measure: 'yes_no_weekly', target: '' };
}

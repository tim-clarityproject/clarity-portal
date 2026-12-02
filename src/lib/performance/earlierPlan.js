// An earlier plan (fix list 5, ii; migration 084): each old plan, converted at go-live, is kept as earlier versions of
// the Individual Performance Plan. Each version's snapshot reads as the plan's (`mission`, `strategies`) and keeps the
// whole old plan under `oldPlan`: its title, its strategies with their actions (an action ticked or measured, with
// its target and progress) and the reviews of that version. Pure code: what the Earlier versions list and one earlier
// version's page show. Tested in tests/performance/earlier-plan.test.mjs.

import { parseDbTimestamp } from '../dateFormatter';

const text = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const figure = (n) => (n == null ? '' : Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 }));

/** Whether a version's snapshot is an earlier plan's. */
export const isEarlier = (snapshot) => Boolean(snapshot && typeof snapshot === 'object' && snapshot.oldPlan && typeof snapshot.oldPlan === 'object');

/** One action of an old strategy, as words: its name, and how it stood ("Done", "3 of 8 steps"). */
export function actionLine(t, { reviewed = false } = {}) {
  const name = text(t?.action) || 'An action with no words';
  if (t?.type === 'measurable') {
    const at = num(reviewed ? t.reviewed_value : t.current_value);
    const target = num(t.target_value);
    const unit = text(t.unit);
    const line = target == null
      ? (at == null ? 'No figure yet' : `${figure(at)}${unit ? ` ${unit}` : ''} so far`)
      : `${figure(at ?? 0)} of ${figure(target)}${unit ? ` ${unit}` : ''}`;
    return { name, line, note: reviewed ? text(t.reviewed_note) : '' };
  }
  const done = reviewed ? t?.reviewed_is_done : t?.is_done;
  return { name, line: done ? 'Done' : 'Not done yet', note: reviewed ? text(t?.reviewed_note) : '' };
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
  return (Array.isArray(versions) ? versions : [])
    // The list's own light rows (mission, title), or whole versions (a snapshot with oldPlan).
    .filter((v) => v && (isEarlier(v.snapshot) || 'mission' in v || 'title' in v))
    .map((v) => ({ id: v.id, major: v.major, minor: v.minor, kind: v.kind, at: v.created_at,
      mission: cut(text(v.snapshot?.mission ?? v.mission) || text(v.snapshot?.oldPlan?.title ?? v.title)) }))
    .sort((a, b) => (b.at ? parseDbTimestamp(b.at).getTime() : 0) - (a.at ? parseDbTimestamp(a.at).getTime() : 0));
}

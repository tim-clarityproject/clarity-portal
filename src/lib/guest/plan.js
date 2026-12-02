// The Individual Performance Plan for a guest, through a coach's link (the Friday pack, part 3): the same plan tables as
// an account's (035 lets a guest own rows in performance_plans, outcome_objectives, plan_strategies,
// strategy_objectives, habits and plan_versions), written through 035's checked functions with the visit key, with the
// same columns as an account's plan (objectiveValues, strategyValues, habitValues in src/lib/performance/api.js), so a
// guest's plan moves into their account as it is (035/044's guest claim).
import { guestDelete, guestRows, guestSave } from './api.js';
import { habitValues, objectiveValues, strategyValues } from '../performance/api.js';
import { newId } from '../syncQueue.js';

const live = (r) => r && !r.archived_at;
const bySort = (a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);

/**
 * What PlanBuilder reads (loadPlanEditor's shape), from this visit's rows: the active plan, if the visit may see one,
 * and its live objectives, Strategies, links, habits and latest version. Nothing about the person or a coach.
 */
export async function guestPlanData(visit) {
  const plans = (await guestRows(visit, 'performance_plans')).filter((p) => p.status !== 'archived');
  const plan = plans.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0] || null;
  const base = { personSettings: null, workingPatterns: [], switches: [], coach: null, fixedStandard: null };
  if (!plan) return { plan: null, objectives: [], strategies: [], links: [], habits: [], latestVersion: null, ...base };
  const [objectives, strategies, links, habits, versions] = await Promise.all([
    guestRows(visit, 'outcome_objectives'), guestRows(visit, 'plan_strategies'), guestRows(visit, 'strategy_objectives'),
    guestRows(visit, 'habits'), guestRows(visit, 'plan_versions'),
  ]);
  const mine = (list) => list.filter((r) => r.plan_id === plan.id && live(r)).sort(bySort);
  const strategyIds = new Set(mine(strategies).map((s) => s.id));
  const latest = versions.filter((v) => v.plan_id === plan.id)
    .sort((a, b) => (b.major - a.major) || (b.minor - a.minor))[0] || null;
  return {
    plan,
    objectives: mine(objectives),
    strategies: mine(strategies),
    links: links.filter((l) => strategyIds.has(l.strategy_id)),
    habits: mine(habits),
    latestVersion: latest,
    ...base,
  };
}

/**
 * One of PlanBuilder's saves (planSaves' ops), through the guest functions. The working days belong to an account,
 * so a guest's are never sent (their plan has no sprint).
 */
export function guestPlanSend(visit) {
  return async (op, planId) => {
    switch (op.kind) {
      case 'plan': return guestSave(visit, 'performance_plans', { id: op.row.id, mission: op.row.mission || null });
      case 'objective': return guestSave(visit, 'outcome_objectives', objectiveValues(planId, op.row, op.row.id));
      case 'strategy': return guestSave(visit, 'plan_strategies', strategyValues(planId, op.row, op.row.id));
      case 'habit': return guestSave(visit, 'habits', habitValues(planId, op.row, op.row.id));
      case 'link': return op.serves
        ? guestSave(visit, 'strategy_objectives', { strategy_id: op.link.strategyId, objective_id: op.link.objectiveId })
          .catch((e) => { if (!/isn.t yours/i.test(String(e?.message || ''))) throw e; return null; }) // already there
        : guestDelete(visit, 'strategy_objectives', { strategy_id: op.link.strategyId, objective_id: op.link.objectiveId });
      case 'archive': return guestSave(visit, op.table, { id: op.id, archived_at: new Date().toISOString() });
      case 'delete': return guestDelete(visit, op.table, { id: op.id });
      default: return null;
    }
  };
}

/**
 * The plan's versions for a guest: 1.0 when they first finish it, as an account's is. Plan history is only ever added
 * to (035), so a later finish whose plan or first step changed keeps a minor version (1.1, 1.2…) and moves the plan's
 * number on; the first step (the commit answer) rides in each snapshot, so the newest one moves into an account with
 * the plan (the functionality tester). `latest` is the version the guest's rows already hold, if any.
 */
export function guestPlanVersion(visit, { latest = null, firstStep = () => null } = {}) {
  let last = latest ? { major: Number(latest.major) || 1, minor: Number(latest.minor) || 0, snapshot: latest.snapshot || null } : null;
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  return async (plan, { after, first }) => {
    if (!first) return { kind: null, major: plan.major ?? 1, minor: plan.minor ?? 0 };
    const step = firstStep() || null;
    const snapshot = step ? { ...after, firstStep: step } : after;
    if (last && same(last.snapshot, snapshot)) return { kind: null, major: last.major, minor: last.minor };
    let v = last ? { major: last.major, minor: last.minor + 1, kind: 'minor' } : { major: 1, minor: 0, kind: 'start' };
    try {
      await guestSave(visit, 'plan_versions', { id: newId(), plan_id: plan.id, major: v.major, minor: v.minor, kind: v.kind, change_note: null, snapshot });
    } catch (e) {
      // Another tab numbered this version first (the break-it tester): read the newest and keep this one after it, once.
      const newest = (await guestRows(visit, 'plan_versions')).filter((x) => x.plan_id === plan.id)
        .sort((a, b) => (b.major - a.major) || (b.minor - a.minor))[0];
      if (!newest || (newest.major === v.major && newest.minor < v.minor)) throw e;
      last = { major: Number(newest.major) || 1, minor: Number(newest.minor) || 0, snapshot: newest.snapshot || null };
      if (same(last.snapshot, snapshot)) return { kind: null, major: last.major, minor: last.minor };
      v = { major: last.major, minor: last.minor + 1, kind: 'minor' };
      await guestSave(visit, 'plan_versions', { id: newId(), plan_id: plan.id, major: v.major, minor: v.minor, kind: v.kind, change_note: null, snapshot });
    }
    if (last) await guestSave(visit, 'performance_plans', { id: plan.id, major: v.major, minor: v.minor });
    last = { major: v.major, minor: v.minor, snapshot };
    return v;
  };
}

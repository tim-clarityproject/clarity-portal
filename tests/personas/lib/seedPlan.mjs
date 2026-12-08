// A test person's plan, written straight onto the LOCAL stand-in (tests/scale/stack.mjs) from their own Build your
// plan answers (people/*.json `ipp`), so the walks of the tools that come after it (Build your sprint, the Daily plan,
// the Daily review) start where that person would really be. Never hosted: standIn() refuses anything but 127.0.0.1.
//
// States:
//   none          no plan at all
//   noStrategies  a plan with the person's Mission and Outcome Objectives, no Strategies or habits (p18's own plan)
//   plan          the whole plan, no sprint yet (a first sprint)
//   after         the whole plan and a finished Sprint 1 with its habits (a second sprint: "Bring across")
//   converted     Tim's kind of plan: an earlier plan archived with a finished sprint on it, and the current plan made
//                 from it (versions 1.0 and 2.0), each old action a weekly yes-or-no habit (084's conversion)
//   running       the whole plan and Sprint 1 running since last week's Monday (this is week 2), the week's to-dos
//                 from `dailyPlan.weekTodos`, and the working days from `ipp.days`
import { randomUUID } from 'node:crypto';
import { convertedMeasure } from '../../../src/lib/performance/earlierPlan.js';

const q = (s) => (s == null ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
const num = (n) => (n == null || n === '' ? 'null' : Number(n));
const RATING = { Poor: 0, Fair: 2.5, Good: 5, 'Very good': 7.5, Excellent: 10 };

/** The person's own calendar day (YYYY-MM-DD) in their time zone, and that week's Monday. */
export function localDays(timeZone, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const add = (key, n) => { const [y, m, d] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  return { today, monday: add(today, -weekday), add };
}

function convertedColumns(h) {
  const old = h.measure === 'count' ? { action: h.name, type: 'measurable', target_value: h.target ?? 3, unit: 'a week' } : { action: h.name, type: 'checkbox' };
  const m = convertedMeasure(old);
  return m.measure === 'count' ? { measure: 'count', unit: null, target: Number(m.target), target_per: 'week' } : { measure: 'yes_no_weekly' };
}

function habitColumns(h) {
  switch (h.measure) {
    case 'count': return { measure: 'count', unit: null, target: h.target ?? 3, target_per: 'week' };
    case 'amount': return { measure: 'amount', unit: h.unit || null, target: h.target ?? 1, target_per: 'day' };
    case 'count_limit': return { measure: 'count_limit', limit_value: h.target ?? 2, limit_per: 'week' };
    case 'yes_no_days_limit': return { measure: 'yes_no_days_limit', limit_value: h.target ?? 1 };
    case 'yes_no_days_target': return { measure: 'yes_no_days_target', target: h.target ?? 5 };
    case 'rating': return { measure: 'rating', direction: 'higher', target: h.target ?? 4 };
    default: return { measure: 'yes_no_weekly' };
  }
}
const COLS = ['measure', 'unit', 'target', 'target_per', 'limit_value', 'limit_per', 'direction', 'top_number'];
const colValues = (c) => COLS.map((k) => (['measure', 'unit', 'target_per', 'limit_per', 'direction'].includes(k) ? q(c[k] ?? null) : num(c[k]))).join(', ');

/**
 * Writes the person's plan in the given state for the account `email` (made by standIn().makeAccount).
 * @returns {Promise<{ planId: string|null, strategies: {id:string,name:string}[], sprintId: string|null }>}
 */
export async function seedPlan(s, email, p, state) {
  const uid = `md5(${q(email)})::uuid`;
  const { today, monday, add } = localDays(p.timeZone);
  if (state === 'none') return { planId: null, strategies: [], sprintId: null };
  const ipp = p.ipp || {};
  const sql = [];
  const planId = randomUUID();
  const plan = (id, status, major, created) => `insert into public.performance_plans (id, user_id, mission, status, major, minor, created_at)
    values ('${id}', ${uid}, ${q(ipp.mission || ipp.missionHelp?.known || null)}, '${status}', ${major}, 0, ${q(created)});`;
  sql.push(plan(planId, 'active', state === 'converted' ? 2 : 1, `${add(today, -14)}T09:00:00Z`));
  // Outcome Objectives, as the person answered them.
  const objectives = (ipp.objectives || []).map((o, i) => ({ id: randomUUID(), ...o, sort: i }));
  for (const o of objectives) {
    const months = o.months || 12;
    const due = add(today, Math.round(months * 30.4));
    const [start, target] = o.kind === 'rating' ? [RATING[o.start] ?? 2.5, RATING[o.target] ?? 7.5] : [o.start, o.target];
    // Which way it should move, as the plan builder saves it (builder.js: a number whose target is under its start goes
    // down); without it a lower-is-better objective read "Target reached" on the Dashboard (cycle 6 sweep, K45).
    const direction = o.kind === 'number' && Number(target) < Number(start) ? 'down' : 'up';
    sql.push(`insert into public.outcome_objectives (id, plan_id, user_id, name, kind, start_value, target_value, by_when, due_on, sort_order, start_set_on, direction)
      values ('${o.id}', '${planId}', ${uid}, ${q(o.name)}, '${o.kind}', ${o.kind === 'milestone' ? 'null' : num(start)}, ${o.kind === 'milestone' ? 'null' : num(target)},
        ${o.kind === 'milestone' ? 'null' : q(due)}, ${o.kind === 'milestone' ? q(due) : 'null'}, ${o.sort}, ${q(add(today, -14))}, '${direction}');`);
  }
  // Strategies: one list per objective in the person's answers.
  const strategies = [];
  if (state !== 'noStrategies') {
    (ipp.strategies || []).forEach((list, oi) => (list || []).forEach((name) => {
      const id = randomUUID();
      strategies.push({ id, name });
      sql.push(`insert into public.plan_strategies (id, plan_id, user_id, name, sort_order) values ('${id}', '${planId}', ${uid}, ${q(name)}, ${strategies.length - 1});`);
      if (objectives[oi]) sql.push(`insert into public.strategy_objectives (strategy_id, objective_id, user_id) values ('${id}', '${objectives[oi].id}', ${uid});`);
    }));
  }
  // Habits: the person's own, under the Strategy they chose (a converted plan's are weekly yes-or-no, from old actions).
  const habits = [];
  if (strategies.length) {
    for (const h of ipp.habits || []) {
      const st = strategies[h.s] || strategies[0];
      // A converted plan's habits come through "Start from my last plan" (draftFromEarlier): a counted old action keeps
      // its count (cycle 6, convertedMeasure), anything else is a weekly yes or no.
      const c = state === 'converted' ? convertedColumns(h) : habitColumns(h);
      const id = randomUUID();
      habits.push({ id, strategy: st.id, name: h.name, c });
      sql.push(`insert into public.habits (id, plan_id, strategy_id, user_id, name, ${COLS.join(', ')}, impact, sort_order)
        values ('${id}', '${planId}', '${st.id}', ${uid}, ${q(h.name)}, ${colValues(c)}, 2, ${habits.length - 1});`);
    }
  }
  if (ipp.days?.length) sql.push(`insert into public.working_patterns (user_id, starts_on, days) values (${uid}, ${q(add(monday, -70))}, '{${ipp.days.join(',')}}');`);

  const snapshot = (h) => JSON.stringify({
    mission: ipp.mission || null,
    objectives: objectives.map((o) => ({ id: o.id, name: o.name, kind: o.kind })),
    strategies: strategies.map((x) => ({ id: x.id, name: x.name })),
    habits: h.map((x) => ({ id: x.id, name: x.name, strategy_id: x.strategy, measure: x.c.measure })),
  });
  if (state === 'converted') {
    // The earlier plan, archived, with Sprint 1 finished on it: its habits belong to that plan, so the new sprint
    // brings across nothing from it and offers the current plan's habits instead.
    const oldPlan = randomUUID();
    sql.push(plan(oldPlan, 'archived', 1, `${add(today, -200)}T09:00:00Z`));
    const oldStrategy = randomUUID();
    sql.push(`insert into public.plan_strategies (id, plan_id, user_id, name, sort_order, archived_at) values ('${oldStrategy}', '${oldPlan}', ${uid}, ${q(strategies[0]?.name || 'My old Strategy')}, 0, now());`);
    const oldSprint = randomUUID();
    sql.push(`insert into public.sprints (id, user_id, plan_id, number, start_on, length_weeks, standard, status, actual_end_on, finished_at)
      values ('${oldSprint}', ${uid}, '${oldPlan}', 1, ${q(add(monday, -98))}, 12, 85, 'finished', ${q(add(monday, -15))}, ${q(`${add(monday, -15)}T20:00:00Z`)});`);
    const sh = randomUUID();
    sql.push(`insert into public.sprint_habits (id, sprint_id, user_id, habit_id, strategy_id, name, sort_order) values ('${sh}', '${oldSprint}', ${uid}, null, '${oldStrategy}', 'Weekly review of the old plan', 0);`);
    sql.push(`insert into public.sprint_habit_settings (sprint_habit_id, user_id, from_week, measure, impact) values ('${sh}', ${uid}, 1, 'yes_no_weekly', 2);`);
    sql.push(`insert into public.plan_versions (plan_id, user_id, major, minor, kind, snapshot, created_at) values
      ('${planId}', ${uid}, 1, 0, 'start', '${snapshot([]).replace(/'/g, "''")}', ${q(`${add(today, -14)}T09:00:00Z`)}),
      ('${planId}', ${uid}, 2, 0, 'major', '${snapshot(habits).replace(/'/g, "''")}', ${q(`${add(today, -13)}T09:00:00Z`)});`);
  } else {
    sql.push(`insert into public.plan_versions (plan_id, user_id, major, minor, kind, snapshot, created_at)
      values ('${planId}', ${uid}, 1, 0, 'start', '${snapshot(habits).replace(/'/g, "''")}', ${q(`${add(today, -14)}T09:00:00Z`)});`);
  }

  // A sprint, finished (a second sprint to start) or running (the day tools).
  let sprintId = null;
  if (state === 'after' || state === 'running') {
    sprintId = randomUUID();
    const running = state === 'running';
    const start = running ? add(monday, -7) : add(monday, -63);
    sql.push(`insert into public.sprints (id, user_id, plan_id, number, label, start_on, length_weeks, standard, status, actual_end_on, finished_at)
      values ('${sprintId}', ${uid}, '${planId}', 1, ${q(p.sprint?.label || null)}, ${q(start)}, ${running ? 8 : 8}, 85, '${running ? 'running' : 'finished'}',
        ${running ? 'null' : q(add(start, 55))}, ${running ? 'null' : q(`${add(start, 55)}T20:00:00Z`)});`);
    habits.forEach((h, i) => {
      const id = randomUUID();
      sql.push(`insert into public.sprint_habits (id, sprint_id, user_id, habit_id, strategy_id, name, sort_order) values ('${id}', '${sprintId}', ${uid}, '${h.id}', '${h.strategy}', ${q(h.name)}, ${i});`);
      sql.push(`insert into public.sprint_habit_settings (sprint_habit_id, user_id, from_week, ${COLS.join(', ')}, impact) values ('${id}', ${uid}, 1, ${colValues(h.c)}, 2);`);
    });
    if (running && strategies.length) {
      (p.dailyPlan?.weekTodos || []).forEach((text, i) => {
        sql.push(`insert into public.todos (user_id, strategy_id, text, impact, sprint_id, planned_week, created_on, source)
          values (${uid}, '${strategies[i % strategies.length].id}', ${q(text)}, 2, '${sprintId}', 2, ${q(monday)}, 'manual');`);
      });
    }
  }
  await s.exec(sql.join('\n'));
  return { planId, strategies, sprintId };
}

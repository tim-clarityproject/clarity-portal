// The Individual Performance Dashboard (mock-up M4 v47, approved by Tim on
// 26 Oct; Phase 5 step 2), worked out in one place. Pure code: no database,
// no React, no device clock (today is passed in), tested in
// tests/performance/dashboard.test.mjs.
//
// The dashboard is the mirror: what's improving and what's holding someone
// back, with one tap to act on each, then the work behind it. Every figure
// comes from src/lib/scores (docs/scoring-methods.md): M0 for the calendar
// and rounding, M5 for each week (through the sprint page's own
// sprintWeekResult), M6 for the sprint, M7 for a week's colour, M8 for the
// usual range, M9 for each Outcome Objective, M10 for the two lists, M11 for
// streaks and logging, M12 for sleep, stress, the way of being and
// emotional control, M13 for the check-in (checkin.js) and M20.2 for the
// life balance review (wheelOfLife.js). What the methods don't define is
// left as an empty frame and listed in the step's report, never invented:
// "Best week this year" and "the same week last sprint" (M6), an
// objective's change over 3 months, a year or all time (M9.1), Breathe as
// an average a week (M11). The patterns row (M14) is worked out in
// patterns.js and passed in.
//
// Choices made here because Tim wasn't there (listed in the report):
// - What's behind your performance is always about the current sprint, as
//   What's improving is (M10), and the time switch sits inside Objectives
//   and Strategies and changes only that section (the phase prompt:
//   filters sit with what they change).
// - The spans: Current sprint is the running sprint's weeks; 3 months the
//   last 13 sprint weeks; Year the sprint weeks ending this calendar year;
//   All time every sprint week.
// - Sleep uses Recovery's chart and target range (part 4, 3 Nov): a night
//   inside or above the range is green, and the usual quality is the most
//   common word with ties going to the better one (sleepChart.js).

import { addDays, daysBetween } from '../scores/dates.js';
import { FIRST_LOG_LINE } from './words.js';
import {
  SLEEP_QUALITY,
  WEEKLY_STRESS,
  m0AtStandard,
  m0DebriefWindow,
  m0Round,
  m0RoundHours,
  m0SprintCalendar,
  m0WeekIsEligible,
  m0WeekOfDay,
  m6SprintFigures,
  m6StrategySprintAverage,
  m7WeekColour,
  m8UsualRange,
  m9EffortOnTrack,
  m9FigureOn,
  m9Objective,
  m9PaceSentence,
  m9TimeLeft,
  m10ImprovingAndHoldingBack,
  m11BreathingSessions,
  m11DebriefStreak,
  m11HabitKeptUp,
  m11LoggedWorkingDays,
  m12EmotionalControl,
  m12SleepHours,
  m12StressGreen,
  m12WayOfBeing,
  USUAL_RANGE_MIN_WEEKS,
} from '../scores/index.js';
import { parseDbTimestamp } from '../dateFormatter.js';
import { computeStats, formatCheckinDate, presetRange, inRange } from '../wheelOfLife.js';
import { checkinPoints } from './checkin';
import { STRESS_OPTIONS, debriefStreakWeeks } from './debrief';
import { heldWeeks } from './year';
import { openRecovery, sprintWeekResult, toObjective, toRecoveries } from './rows';
import { dayName } from './sprintPage';
import { hoursFigure, nightDate, nightState, qualityWords, sleepAction, usualQuality } from './sleepChart';
import { objectiveFigure, objectiveTarget, plainNumber, ratingWord, shortDate, wayRatingWord } from './words';
import { getAppDay } from '../time/appDay.js';

export const DASHBOARD_CACHE = 'performance-dashboard';
export const DASHBOARD_ROUTE = '/dashboard';
// On screen the short form (5e rule 29b: capitals for names of up to about
// 3 words); the browser tab has the full name (navigation.js tabTitle).
export const DASHBOARD_TITLE = 'Dashboard';

// ---------------------------------------------------------------- the person's choices

/** The page settings key (person_settings.page_preferences.dashboard). */
export const DASHBOARD_KEY = 'dashboard';

/** The two sections that move (M4 SECT), in their starting order. */
export const MOVABLE = Object.freeze(['chain', 'more']);
export const SECTION_NAMES = Object.freeze({
  hero: 'Performance score chart',
  sum: 'Current sprint',
  chain: 'Objectives and Strategies',
  more: 'What’s behind your performance',
});
/** What opens and closes from its heading, and is remembered (M4 st.col). */
export const FOLDS = Object.freeze(['sum', 'chain', 'obj', 'strat', 'more']);

/**
 * The person's dashboard settings, cleaned: the order of the two movable
 * sections, which parts are switched off, and which sections they left
 * closed. Anything unknown is dropped, so an old or odd value never breaks
 * the page.
 */
export function readDashboardPrefs(prefs) {
  const raw = prefs && typeof prefs === 'object' ? prefs[DASHBOARD_KEY] : null;
  const order = Array.isArray(raw?.order) ? raw.order.filter((k) => MOVABLE.includes(k)) : [];
  const full = [...new Set([...order, ...MOVABLE])];
  const hidden = {};
  for (const k of Object.keys(SECTION_NAMES)) hidden[k] = Boolean(raw?.hidden?.[k]);
  const closed = {};
  for (const k of FOLDS) closed[k] = Boolean(raw?.closed?.[k]);
  return { order: full, hidden, closed };
}

/** The settings after moving one section up (-1) or down (+1). */
export function moveSection(settings, key, by) {
  const order = [...settings.order];
  const i = order.indexOf(key);
  const j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return settings;
  [order[i], order[j]] = [order[j], order[i]];
  return { ...settings, order };
}

/** The settings after opening or closing one section (closing Objectives and Strategies opens its two groups again next time, as M4). */
export function toggleFold(settings, key) {
  const closed = { ...settings.closed, [key]: !settings.closed[key] };
  if (key === 'chain' && !closed.chain) {
    closed.obj = false;
    closed.strat = false;
  }
  return { ...settings, closed };
}

/** The settings after switching one part on or off. */
export function toggleHidden(settings, key) {
  return { ...settings, hidden: { ...settings.hidden, [key]: !settings.hidden[key] } };
}

/** What is stored: only what differs from the start, so the object stays small. */
export function storedPrefs(settings) {
  const hidden = Object.fromEntries(Object.entries(settings.hidden).filter(([, v]) => v));
  const closed = Object.fromEntries(Object.entries(settings.closed).filter(([, v]) => v));
  return { order: settings.order, hidden, closed };
}

// ---------------------------------------------------------------- the time switch

export const SPANS = Object.freeze([
  { value: 'sprint', label: 'Current sprint' },
  { value: '3m', label: '3 months' },
  { value: 'year', label: 'Year' },
  { value: 'all', label: 'All time' },
]);
const SPAN_WORDS = { sprint: 'the current sprint', '3m': 'the last 3 months', year: 'this year', all: 'all time' };
const THREE_MONTHS_WEEKS = 13;

/** "This section shows the current sprint." */
export function spanLine(span) {
  return `This section shows ${SPAN_WORDS[span] || SPAN_WORDS.sprint}.`;
}

// ---------------------------------------------------------------- small words

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "+5", "−3", "±0" (M6 glance figures, M0.1 changes). */
export function glance(d) {
  if (d == null) return null;
  if (d > 0) return `+${plainNumber(d)}`;
  if (d < 0) return `−${plainNumber(-d)}`;
  return '±0';
}

// ---------------------------------------------------------------- weeks across sprints

/**
 * Every sprint week, oldest first, each with its score: the running
 * sprint's weeks worked out from its rows (M5, "So far" for this week),
 * every other sprint's from its frozen week_scores (with each Strategy's
 * score, as freeze_week saved it).
 */
export function allSprintWeeks(d, today) {
  const out = [];
  const sprints = [...(d.sprints || [])].sort((a, b) => a.number - b.number);
  const running = d.sprint || null;
  if (running && !sprints.some((s) => s.id === running.id)) sprints.push(running);
  const frozen = new Map((d.weekScores || []).map((w) => [`${w.sprint_id}:${w.sprint_week}`, w]));
  const debriefs = new Map((d.debriefs || []).map((x) => [x.sprint_week, x]));
  for (const s of sprints) {
    if (today < s.start_on) continue;
    if (running && s.id === running.id) {
      const calendar = m0SprintCalendar({ start: s.start_on, lengthWeeks: s.length_weeks, recoveries: toRecoveries(d.recoveries || []) }, today);
      const current = openRecovery(d.recoveries || []) ? null : m0WeekOfDay(calendar.weeks, today);
      // A week the sprint hasn't reached yet (sprint time stops in
      // Recovery, so the calendar holds only the weeks begun) is to come.
      for (let n = 1; n <= s.length_weeks; n += 1) {
        const wk = calendar.weeks[n - 1];
        const base = { key: `${s.id}:${n}`, sprintId: s.id, sprintNumber: s.number, standard: s.standard, number: n, running: true };
        if (!wk) { out.push({ ...base, start: null, end: null, finished: false, now: false, future: true, raw: null, strategies: new Map(), habits: new Map() }); continue; }
        const now = wk.number === current;
        if (!wk.finished && !now) { out.push({ ...base, start: wk.start, end: wk.end, days: wk.days, finished: false, now: false, future: true, raw: null, strategies: new Map(), habits: new Map() }); continue; }
        const r = sprintWeekResult(d, calendar, wk.number, now ? today : null);
        const loggedDays = new Set((d.logs || []).filter((l) => wk.days.includes(l.local_date) && !l.to_confirm).map((l) => l.local_date)).size;
        const eligible = wk.finished && r.result.score != null && m0WeekIsEligible({
          finished: true,
          recoveryDaysInside: wk.recoveryDaysInside,
          unusual: Boolean(debriefs.get(wk.number)?.unusual),
          loggedDays,
          workingDays: r.workingDays.length,
        });
        out.push({
          ...base,
          start: wk.start,
          end: wk.end,
          days: wk.days,
          workingDays: r.workingDays,
          finished: wk.finished,
          now,
          future: false,
          raw: r.result.score,
          eligible,
          loggedDays,
          strategies: new Map(r.result.strategies.map((x) => [x.id, x.score])),
          habits: new Map(r.result.habits.map((x) => [x.id, x.score])),
        });
      }
      continue;
    }
    const { weeks } = heldWeeks(s, d.recoveries || [], today);
    for (const wk of weeks) {
      const row = frozen.get(`${s.id}:${wk.number}`);
      const raw = row && row.score != null ? Number(row.score) : null;
      const strategies = new Map((Array.isArray(row?.strategy_scores) ? row.strategy_scores : [])
        .filter((x) => x && x.id)
        .map((x) => [x.id, x.score == null ? null : Number(x.score)]));
      out.push({
        key: `${s.id}:${wk.number}`,
        sprintId: s.id,
        sprintNumber: s.number,
        standard: s.standard,
        number: wk.number,
        start: wk.start,
        end: wk.end,
        days: wk.days,
        finished: wk.finished,
        now: false,
        future: !wk.finished,
        raw: wk.finished ? raw : null,
        eligible: Boolean(row?.eligible) && raw != null,
        strategies,
        habits: new Map(),
      });
    }
  }
  return out;
}

const whenWords = (w) => `Sprint ${w.sprintNumber}, week ${w.number}`;
const weekState = (w) => {
  if (w.future) return 'next';
  if (w.now) return 'now';
  const c = m7WeekColour(w.raw, w.standard);
  return c === 'none' ? 'none' : c;
};

/** A week square's or bar's pop-up (ChartTips: the value first, then when). */
function weekTip(w, value, extra = []) {
  const when = `${whenWords(w)}${w.now ? ', so far' : ''}`;
  if (w.future) return { value: 'To come', when };
  if (value == null) return { value: w.now ? 'Nothing scored yet' : 'Nothing planned this week', when };
  return { value: `Performance score ${m0Round(value)}%`, when, extra };
}

// ---------------------------------------------------------------- the top: score this sprint

const HERO_WEEKS = 16;

function previousSprintAverage(weeks, sprint) {
  const before = weeks.filter((w) => w.sprintNumber < sprint.number);
  if (!before.length) return null;
  const last = Math.max(...before.map((w) => w.sprintNumber));
  const prev = before.filter((w) => w.sprintNumber === last);
  return m6SprintFigures(prev.map((w) => ({ number: w.number, score: w.raw, finished: w.finished })), prev[0].standard).average;
}

function heroView(d, weeks, sprint, today) {
  // What the figure is, in its own words (Tim, 5 Nov: "84%" read as unclear).
  const label = 'Average of finished weeks';
  if (!sprint) {
    return { label, value: 'Not yet', good: false, change: null, lines: ['Your dashboard fills in once your first Performance Sprint starts.'], usualLine: null, chart: null, empty: true };
  }
  if (today < sprint.start_on) {
    return { label, value: 'Not yet', good: false, change: null, lines: [`Your dashboard fills in once your sprint starts on ${dayName(sprint.start_on, today)}.`], usualLine: null, chart: null, empty: true };
  }
  const standard = sprint.standard;
  const mine = weeks.filter((w) => w.sprintId === sprint.id);
  const figures = m6SprintFigures(mine.map((w) => ({ number: w.number, score: w.raw, finished: w.finished })), standard, previousSprintAverage(weeks, sprint));
  const avg = figures.average;
  // B449 (cycle 34; the bare-zero rule): a 0 average from finished weeks with nothing logged is no score yet, so the
  // figure gives way to the debrief's and Home's own words (B437's FIRST_LOG_LINE), never a bare "0%".
  const nothingLogged = avg != null && m0Round(avg) === 0 && mine.filter((w) => w.finished).every((w) => !w.loggedDays);
  const shown = avg == null || nothingLogged ? null : m0Round(avg);
  // Under the figure, only a next step (5e rules 1 and 9; Tim, 10 Nov):
  // the chart's Standard line and the bars already say where it stands.
  const line = avg == null ? 'Your first week isn’t finished yet.' : nothingLogged ? FIRST_LOG_LINE : null;
  const d0 = figures.change;
  const change = d0 == null ? null : {
    text: glance(d0),
    up: d0 > 0,
    words: `${d0 > 0 ? `Up ${d0}` : d0 < 0 ? `Down ${-d0}` : 'No change'}${Math.abs(d0) === 1 ? ' point' : d0 ? ' points' : ''}`,
  };
  // M8 across sprints: the last 16 eligible finished weeks.
  const usual = m8UsualRange(weeks.filter((w) => w.finished && w.eligible && w.raw != null).map((w) => w.raw));
  // The chart: the last 16 weeks to the end of this sprint (M4 hero).
  const lastIdx = weeks.map((w) => w.sprintId).lastIndexOf(sprint.id);
  const nowIdx = weeks.findIndex((w) => w.sprintId === sprint.id && (w.now || w.future));
  const upTo = nowIdx >= 0 ? nowIdx : lastIdx;
  const from = Math.max(0, upTo - (HERO_WEEKS - 1));
  const shownWeeks = weeks.slice(from, lastIdx + 1);
  const best = figures.best ? `${sprint.id}:${figures.best.number}` : null;
  const firstOfSprint = new Set();
  const bars = shownWeeks.map((w, i) => {
    const state = weekState(w);
    const isBest = best === w.key && figures.finishedWeeks > 1;
    const extra = [];
    if (state === 'good') extra.push('At or above your standard');
    if (state === 'below') extra.push('Below your standard');
    if (isBest) extra.push('Best week this sprint');
    const sprintStart = i === 0 ? w.number === 1 : shownWeeks[i - 1].sprintId !== w.sprintId;
    if (sprintStart) firstOfSprint.add(w.key);
    return {
      key: w.key,
      value: w.raw == null ? null : m0Round(w.raw),
      state,
      best: isBest,
      // "Week 1" under the current sprint's first bar, an earlier sprint's
      // name under its first, and "This week" under this week (Tim, 5 Nov).
      sprintLabel: w.now ? 'This week'
        : sprintStart && w.number === 1 ? (w.sprintId === sprint.id ? 'Week 1' : `Sprint ${w.sprintNumber}`) : null,
      // B449: a finished week of this sprint with nothing logged reads "Not logged" in its pop-up and the table, as the
      // debrief's habits do, never a bare "0%" (its bar stays at 0).
      // This week, still open, reads "Nothing logged yet".
      ...((w.finished || w.now) && w.loggedDays === 0 && w.raw != null && m0Round(w.raw) === 0
        ? { unlogged: true, tip: { value: w.now ? 'Nothing logged yet' : 'Not logged', when: `${whenWords(w)}${w.now ? ', so far' : ''}` } }
        : { tip: weekTip(w, w.raw, extra) }),
    };
  });
  // B449 (cycle 34; NEXT.md 10 Dec 12:22, "Week 1This week" at 390): a label straight before "This week" would run
  // into it (each sits under one narrow bar), so it gives way; its bar's pop-up still names the week.
  bars.forEach((b, i) => { if (b.sprintLabel && b.sprintLabel !== 'This week' && bars[i + 1]?.sprintLabel === 'This week') b.sprintLabel = null; });
  const enough = bars.some((b) => b.value != null);
  return {
    label,
    value: shown == null ? 'Not yet' : `${shown}%`,
    good: avg != null && m0AtStandard(avg, standard),
    change,
    lines: line ? [line] : [],
    // Shown only before there is a range: once there is one, the band on
    // the chart and its pop-up say it (M4 hero; no repeated text).
    usualLine: usual ? null : `Your usual range appears after ${USUAL_RANGE_MIN_WEEKS} weeks.`,
    chart: {
      standard,
      band: usual ? { low: usual.low, high: usual.high, tip: { value: `${usual.low} to ${usual.high}%`, when: 'Your usual range' } /* no line repeating the value (Tim, 16 Nov, 23:31) */ } : null,
      bars,
      enough,
      empty: 'Your chart starts after your first week.',
      table: bars.filter((b) => b.state !== 'next').map((b) => ({ key: b.key, cells: { week: b.tip.when, score: b.value == null || b.unlogged ? b.tip.value : `${b.value}%` } })),
    },
  };
}

// ---------------------------------------------------------------- logging this week, and the debrief

function loggingLine(d, week, today) {
  if (!week?.now || !week.workingDays) return null;
  const soFar = week.workingDays.filter((x) => x <= today);
  if (!soFar.length) return null;
  const logged = (d.logs || []).filter((l) => week.days.includes(l.local_date)).map((l) => l.local_date);
  const r = m11LoggedWorkingDays(soFar, logged);
  if (r.logged === r.of) return 'You’ve logged every working day so far this week.';
  return `You logged on ${r.logged} of your ${plural(r.of, 'working day')} so far this week.`;
}

// ---------------------------------------------------------------- objectives

function deltaWords(objective, delta) {
  const n = Math.abs(delta);
  if (objective.kind === 'rating') return plural(n, 'point');
  return objectiveFigure(objective, n);
}

function objectiveRows(d, today, sprint, weeks) {
  const rows = (d.planObjectives || []).filter((o) => !o.archived_at);
  const numberOf = new Map(rows.map((o, i) => [o.id, i + 1]));
  const links = d.links || [];
  const finishedHere = weeks.filter((w) => sprint && w.sprintId === sprint.id && w.finished);
  const strategyAverage = (sid) => m6StrategySprintAverage(finishedHere.map((w) => ({ score: w.strategies.get(sid) ?? null, finished: true })));
  return rows.map((row) => {
    const objective = toObjective(row, d.figures || []);
    const result = m9Objective(objective, { asOf: today, sprintStart: sprint?.start_on ?? null });
    const serving = links.filter((l) => l.objective_id === row.id).map((l) => l.strategy_id);
    const effortOnTrack = finishedHere.length && sprint ? m9EffortOnTrack(serving.map(strategyAverage), sprint.standard) : null;
    const number = numberOf.get(row.id);
    const base = { id: row.id, number, name: objective.name, kind: objective.kind, objective, result, effortOnTrack };
    if (objective.kind === 'milestone') {
      const reached = result.reached;
      const set = objective.startOn || row.created_at?.slice(0, 10) || today;
      const due = objective.dueOn;
      const span = due ? Math.max(1, daysBetween(set, due)) : 1;
      const gone = due ? Math.max(0, Math.min(1, daysBetween(set, today) / span)) : 0;
      const time = due && !reached ? m9TimeLeft(today, due) : null;
      // A date that can't be read has no time to show.
      const left = time?.unit ? time : null;
      return {
        ...base,
        // No line describing what the bar and the figure show (5e rule 9).
        line: null,
        effortLine: null,
        bar: { kind: 'timeline', gone, reached, dueText: due ? shortDate(due) : null },
        value: reached ? 'Done' : left ? (left.count === 0 ? 'Today' : plural(left.count, left.unit)) : '',
        of: reached || !left ? '' : left.days < 0 ? 'overdue' : left.count === 0 ? '' : 'to go',
        // Its date shows once, at the end of its bar (29n).
        label: '',
        improving: false,
        notMoving: false,
      };
    }
    const reached = result.reached;
    const before = sprint ? m9FigureOn(objective, addDays(sprint.start_on, -1)) : null;
    const delta = before == null || result.current == null ? 0 : result.current - before;
    const better = objective.direction === 'down' ? delta < 0 : delta > 0;
    const pace = m9PaceSentence(objective, result, shortDate)?.replace(/'/g, '’') ?? null;
    let label = '';
    if (reached) label = 'Target reached';
    // The rise shows once, under What's improving ("+3"), never here too (5e rule 9).
    return {
      ...base,
      // At most one line, and only when it's an action: these described
      // the figure, so they went (Tim, 10 Nov). The pace is kept for the pop-up.
      line: null,
      pace,
      effortLine: null,
      bar: { kind: 'progress', value: (result.progress ?? 0) / 100, good: reached || Boolean(result.onPace && result.paceShown) },
      value: objectiveFigure(objective, result.current),
      of: objective.kind === 'rating' ? (ratingWord(objective.target) ? `Target ${ratingWord(objective.target)}` : '') : objectiveTarget(objective),
      label,
      reached,
      improving: Boolean(result.improving && better),
      change: better ? delta : 0,
      notMoving: Boolean(result.notMoving),
      // Each figure once (walk item 16): the figure itself shows on its row under Objectives and Strategies.
      stillWords: objective.kind === 'rating'
        ? 'Your rating hasn’t moved this sprint, while the work behind it is on track.'
        : 'The number hasn’t moved this sprint, while the work behind it is on track.',
    };
  });
}

// ---------------------------------------------------------------- the span's weeks

function spanWeeks(weeks, sprint, span, today) {
  if (span === 'sprint' || !span) return sprint ? weeks.filter((w) => w.sprintId === sprint.id) : [];
  const begun = weeks.filter((w) => !w.future);
  if (span === '3m') return begun.slice(-THREE_MONTHS_WEEKS);
  if (span === 'year') return begun.filter((w) => w.end && w.end >= `${today.slice(0, 4)}-01-01`);
  return begun;
}

function strip(weeks, scoreOf) {
  return weeks.map((w) => {
    const v = scoreOf(w);
    let state = weekState(w);
    if (!w.future && !w.now) {
      const c = m7WeekColour(v, w.standard);
      state = c === 'none' ? 'none' : c;
    }
    if (w.now && v == null) state = 'now';
    return { key: w.key, state, tip: weekTip(w, v) };
  });
}

function strategyRows(d, weeks, sprint, span, today) {
  const objectives = (d.planObjectives || []).filter((o) => !o.archived_at);
  const numberOf = new Map(objectives.map((o, i) => [o.id, { number: i + 1, name: o.name }]));
  const inSpan = spanWeeks(weeks, sprint, span, today);
  return (d.strategies || []).map((s) => {
    const serves = (d.links || []).filter((l) => l.strategy_id === s.id && numberOf.has(l.objective_id))
      .map((l) => numberOf.get(l.objective_id)).sort((a, b) => a.number - b.number);
    const begun = inSpan.filter((w) => !w.future);
    let latest = null;
    for (let i = begun.length - 1; i >= 0; i -= 1) {
      const v = begun[i].strategies.get(s.id);
      // This week counts once something in it is done: a week just begun reads its last week, or "Not yet", never a
      // bare 0% (the Part 5 UI tester).
      // B449 (cycle 34): nor a finished week with nothing logged in it.
      if (v != null && !((begun[i].now || begun[i].loggedDays === 0) && m0Round(v) === 0)) { latest = { value: m0Round(v), now: begun[i].now }; break; }
    }
    const finished = begun.filter((w) => w.finished && w.strategies.get(s.id) != null);
    const atStandard = finished.filter((w) => m0AtStandard(w.strategies.get(s.id), w.standard)).length;
    return {
      id: s.id,
      name: s.name,
      serves,
      strip: strip(inSpan, (w) => w.strategies.get(s.id) ?? null),
      latest,
      // Its latest week with something planned (M4), this week included (Tim, 5 Nov).
      latestLabel: 'Latest week',
      atStandard: finished.length ? `${atStandard} of ${finished.length}` : null,
    };
  });
}

// ---------------------------------------------------------------- M10: improving and holding back

function improvingAndHoldingBack(d, weeks, sprint, objectives, signals) {
  const finished = weeks.filter((w) => w.sprintId === sprint.id && w.finished);
  const here = weeks.filter((w) => w.sprintId === sprint.id);
  const strategies = (d.strategies || []).map((s) => ({ id: s.id, name: s.name, weeks: finished.map((w) => ({ score: w.strategies.get(s.id) ?? null })).filter((x) => x.score != null) }));
  const habitNames = new Map((d.sprintHabits || []).map((h) => [h.id, h.name]));
  const habits = (d.sprintHabits || []).map((h) => ({ id: h.id, name: h.name, weeks: finished.map((w) => ({ score: w.habits.get(h.id) ?? null })).filter((x) => x.score != null) }));
  const lists = m10ImprovingAndHoldingBack({
    standard: sprint.standard,
    objectives: objectives.filter((o) => o.kind !== 'milestone').map((o) => ({ id: o.id, name: o.name, result: { reached: o.reached, improving: o.improving, notMoving: o.notMoving }, effortOnTrack: Boolean(o.effortOnTrack) })),
    strategies,
    habits,
    sleep: signals.sleep,
    stress: signals.stress,
  });
  const byId = new Map(objectives.map((o) => [o.id, o]));
  const strategyStrip = (id) => strip(here, (w) => w.strategies.get(id) ?? null);
  const improving = lists.improving.map((x) => {
    switch (x.kind) {
      case 'objective_reached':
      case 'objective_improving': {
        const o = byId.get(x.id);
        return { key: `o:${x.id}`, kind: x.kind, title: x.name, line: x.kind === 'objective_reached' ? 'You’ve reached its target.' : null, big: { text: o.reached && !o.change ? 'Reached' : o.kind === 'rating' ? objectiveFigure(o.objective, o.result.current) : `${o.change < 0 ? '−' : '+'}${deltaWords(o.objective, o.change)}`, unit: null, good: true } };
      }
      case 'strategy_at_standard':
        return { key: `s:${x.id}`, kind: x.kind, title: x.name, line: 'It’s been at or above your standard for the last 3 weeks.', repeats: true, strip: strategyStrip(x.id) };
      case 'habit_kept_up':
        return { key: `h:${x.id}`, kind: x.kind, title: habitNames.get(x.id) || x.name, line: 'You’ve kept it up for the last 4 weeks.', repeats: true, mini: habitMini(finished, x.id) };
      case 'sleep_up': {
        const s = signals.sleep;
        const up = m0RoundHours(s.hoursNow) > m0RoundHours(s.hoursBefore);
        return up
          ? { key: 'sleep', kind: x.kind, title: 'Sleep', line: `You slept ${hoursFigure(m0RoundHours(s.hoursNow))} hours a night over the last 4 weeks, up from ${hoursFigure(m0RoundHours(s.hoursBefore))}.`, repeats: true, big: { text: glance(m0RoundHours(s.hoursNow - s.hoursBefore)), unit: 'hours', good: true } }
          : { key: 'sleep', kind: x.kind, title: 'Sleep', line: 'Your sleep quality over the last 4 weeks is up on the 4 before.' };
      }
      default:
        return null;
    }
  }).filter(Boolean);
  const holdingBack = lists.holdingBack.map((x) => {
    switch (x.kind) {
      case 'strategy_below':
        // Named once, as one full sentence with its one action (Phase 5
        // follow-up 2; 5e rules 1 and 9): no second line under it, as the
        // grey week bars already show the weeks below.
        return { key: `s:${x.id}`, kind: x.kind, title: `“${x.name}” has been below your standard for ${x.weeksBelow || 2} weeks.`, label: x.name, line: null, strip: strategyStrip(x.id), fix: { label: 'Plan it into this week', name: `Plan it into this week, for “${x.name}”`, to: '/performance-sprint', state: { addTodoFor: x.id } } };
      case 'objective_not_moving': {
        const o = byId.get(x.id);
        return { key: `o:${x.id}`, kind: x.kind, title: x.name, line: o.stillWords, big: { text: '±0' }, fix: { label: 'Review its Strategies', name: `Review its Strategies, for “${x.name}”`, to: '/performance-plan', hash: '#strategies' } };
      }
      case 'habit_low':
        return { key: `h:${x.id}`, kind: x.kind, title: habitNames.get(x.id) || x.name, line: m0Round(x.average) === 0 && !(d.logs || []).some((l) => l.sprint_habit_id === x.id && !l.to_confirm && finished.some((w) => (w.days || []).includes(l.local_date))) ? 'Nothing’s been logged for it yet this sprint.' : `It’s averaged ${m0Round(x.average)}% this sprint.`, repeats: true, mini: habitMini(finished, x.id), fix: { label: 'Make it easier this week', name: `Make it easier this week, for “${habitNames.get(x.id) || x.name}”`, to: '/performance-sprint', state: { openHabit: x.id } } };
      case 'recovery_signals': {
        const s = signals.sleep;
        if (x.sleepDown) {
          return {
            key: 'recovery',
            kind: x.kind,
            title: 'Sleep',
            line: `You slept ${hoursFigure(m0RoundHours(s.hoursNow))} hours a night over the last 4 weeks, down from ${hoursFigure(m0RoundHours(s.hoursBefore))}.`,
            repeats: true,
            big: { text: glance(m0RoundHours(s.hoursNow - s.hoursBefore)), unit: 'hours' },
            fix: { label: 'Plan my sleep', to: '/sleep-wind-down' },
          };
        }
        return { key: 'recovery', kind: x.kind, title: 'Stress', line: 'Your stress was “Quite a lot” or more in the last 2 weekly debriefs.', fix: { label: 'Plan some recovery', to: '/personal/reset' } };
      }
      default:
        return null;
    }
  }).filter(Boolean);
  return { improving, holdingBack };
}

function habitMini(finished, id) {
  return finished.slice(-8).map((w) => {
    const v = w.habits.get(id);
    return { key: w.key, value: v == null ? null : m0Round(v), good: v != null && v >= 100 - 1e-9, max: 100 };
  });
}

// ---------------------------------------------------------------- the signals: sleep and stress

function nightsIn(dayPlans, from, to) {
  return (dayPlans || []).filter((n) => n.local_date >= from && n.local_date <= to);
}

function sleepSignals(dayPlans, today) {
  // M10: the last 4 weeks against the 4 before (M12 averages).
  const usable = (rows) => rows.map((r) => ({ value: r.sleep_hours == null ? null : Number(r.sleep_hours), toConfirm: Boolean(r.sleep_to_confirm) }));
  const now = m12SleepHours(usable(nightsIn(dayPlans, addDays(today, -27), today)));
  const before = m12SleepHours(usable(nightsIn(dayPlans, addDays(today, -55), addDays(today, -28))));
  const q = (rows) => {
    const word = usualQuality(rows.map((r) => r.sleep_quality));
    return word ? SLEEP_QUALITY.indexOf(word) : null;
  };
  return {
    hoursNow: now?.average ?? null,
    hoursBefore: before?.average ?? null,
    qualityNow: q(nightsIn(dayPlans, addDays(today, -27), today)),
    qualityBefore: q(nightsIn(dayPlans, addDays(today, -55), addDays(today, -28))),
  };
}

// ---------------------------------------------------------------- what's behind your performance

function weeklyMini(weeks, valueOf, goodOf, max) {
  return weeks.filter((w) => !w.future).slice(-8).map((w) => {
    const v = valueOf(w);
    return { key: w.key, value: v, good: v != null && goodOf(v), max };
  });
}

function winsRow(d, sprint, here) {
  const strategyName = new Map((d.strategies || []).map((s) => [s.id, s.name]));
  const wins = sprint ? (d.wins || []).filter((w) => !w.deleted_at && w.local_date >= sprint.start_on).sort((a, b) => (a.local_date < b.local_date ? 1 : -1)) : [];
  const served = (id) => (d.winLinks || []).filter((l) => l.win_id === id).map((l) => strategyName.get(l.strategy_id)).filter(Boolean);
  const n = wins.length;
  return {
    key: 'wins',
    title: 'Unplanned wins',
    // The figure is the count; the line says only what it can't (5e rule 9).
    line: n ? `Your latest was “${String(wins[0].what).trim().replace(/[.!?]+$/, '')}”.` : null,
    figure: n ? { text: String(n) } : null,
    mini: weeklyMini(here, (w) => wins.filter((x) => w.days?.includes(x.local_date)).length, (v) => v >= 1, 3),
    items: wins.map((w) => ({ key: w.id, text: w.what, served: served(w.id), date: w.local_date })),
  };
}

function rhythmRow(d, sprint, here, today) {
  const streak = m11DebriefStreak(debriefStreakWeeks(d.sprints || (sprint ? [sprint] : []), d.recoveries || [], d.allDebriefs || [], today));
  const thisWeek = here.find((w) => w.now);
  const days = (d.breathingDays || []).map((t) => {
    const at = parseDbTimestamp(t);
    return at && !Number.isNaN(at.getTime()) ? getAppDay(at) : null; // a breath after midnight counts on the evening's day
  }).filter(Boolean);
  const breaths = thisWeek ? m11BreathingSessions(days, thisWeek.days) : null;
  const finished = here.filter((w) => w.finished);
  const habits = (d.sprintHabits || []).map((h) => {
    const r = m11HabitKeptUp(finished.map((w) => w.habits.get(h.id) ?? null));
    return { key: h.id, title: h.name, value: r.of ? `Kept up in ${r.keptUp} of ${plural(r.of, 'week')}` : 'No finished week yet' };
  });
  // The figure is the debrief streak; the line adds only Breathe (5e rule
  // 9). With neither, the section stays hidden (5e rule 6).
  const line = breaths ? `You’ve used Breathe ${breaths === 1 ? 'once' : `${breaths} times`} this week.` : null;
  return {
    key: 'rhythm',
    title: 'Streaks and habits',
    line,
    figure: streak ? { text: String(streak), unit: streak === 1 ? 'week' : 'weeks' } : breaths ? { text: String(breaths), unit: breaths === 1 ? 'session' : 'sessions' } : null,
    items: [
      { key: 'debriefs', title: 'Weekly debriefs in a row', value: plural(streak, 'week') },
      ...(thisWeek ? [{ key: 'breathe', title: 'Breathing sessions this week', value: String(breaths) }] : []),
      ...habits,
    ],
  };
}

function checkRow(d) {
  const points = checkinPoints(d.checkins || []);
  const last = points[points.length - 1] || null;
  const prev = points[points.length - 2] || null;
  // The scores are the figure, in words that say what each is ("Hardware 60,
  // Software 71"); the line says only how they moved, so nothing is said
  // twice (rule 29n, Tim, 5 Nov). A first check-in has no line.
  const move = (name, a, b) => {
    const x = a - b;
    return x > 0 ? `${name} is up ${x}` : x < 0 ? `${name} is down ${-x}` : `${name} is the same`;
  };
  let line;
  if (!last) line = null;
  else if (!prev) line = null;
  else line = `${move('Hardware', last.hardware, prev.hardware)} and ${move('Software', last.software, prev.software)} since your last monthly review.`;
  return {
    key: 'check',
    title: 'Monthly Hardware and Software review',
    line,
    figure: last ? { text: `Hardware ${last.hardware}, Software ${last.software}` } : null,
    points,
    started: Boolean(last),
  };
}

function lifeRow(d) {
  // As wheelOfLifeApi reads a check-in (its listCheckins shape).
  const all = (d.lifeChecks || []).filter((r) => r.checkin_date).map((r) => ({
    id: r.id,
    checkinAt: parseDbTimestamp(r.checkin_at),
    date: r.checkin_date,
    scores: r.scores || {},
    areas: Array.isArray(r.areas) ? r.areas : [],
  }));
  if (!all.length) return { key: 'lbr', title: 'Life balance review', line: 'You haven’t done a life balance review yet.', figure: null, stats: null };
  const range = presetRange('6m', all);
  const inPeriod = inRange(all, range.from, range.to);
  const latest = inPeriod[inPeriod.length - 1];
  const areas = (latest.areas || []).map((a) => ({ key: a.key, label: a.label ?? null, target: null }));
  const stats = computeStats(inPeriod, areas);
  if (!stats) return { key: 'lbr', title: 'Life balance review', line: 'You haven’t done a life balance review yet.', figure: null, stats: null };
  const avg = (Math.round(stats.average * 10) / 10).toFixed(1);
  let line;
  if (stats.one) line = null;
  else {
    const since = formatCheckinDate(inPeriod[0].date, false);
    const moved = Math.round(stats.averageMove * 10) / 10;
    // The figure is the average; the line says only how it has moved.
    line = moved === 0
      ? `It’s the same as on ${since}.`
      : `It’s ${stats.averageUp ? 'up' : 'down'} ${moved.toFixed(1)} since ${since}.`;
  }
  return { key: 'lbr', title: 'Life balance review', line, figure: { text: avg }, stats, latestDate: latest.date };
}

function wayRow(d, sprint, here) {
  const reviews = sprint ? (d.dayReviews || []).filter((r) => r.local_date >= sprint.start_on && r.way_of_being_rating != null) : [];
  const overall = m12WayOfBeing(reviews.map((r) => Number(r.way_of_being_rating)));
  const weekAvg = (w) => {
    const v = reviews.filter((r) => w.days?.includes(r.local_date)).map((r) => Number(r.way_of_being_rating));
    const x = m12WayOfBeing(v);
    return x ? x.shown : null;
  };
  const latestWay = sprint ? [...(d.dayPlans || [])].filter((p) => p.local_date >= sprint.start_on && p.way_of_being).sort((a, b) => (a.local_date < b.local_date ? 1 : -1))[0]?.way_of_being : null;
  const bars = here.map((w) => {
    const v = w.future ? null : weekAvg(w);
    return { key: w.key, value: v, state: w.future ? 'next' : v == null ? 'none' : v >= 7 ? 'good' : 'below', tip: w.future ? { value: 'To come', when: whenWords(w) } : { value: v == null ? 'Not rated' : `${wayRatingWord(v)} on average`, when: `${whenWords(w)}${w.now ? ', so far' : ''}` }, label: String(w.number) };
  });
  return {
    key: 'be',
    title: 'How you want to be',
    line: null,
    // The five words, never a figure out of 10 (Tim, 10 Nov, 23:22): the average reads as its word.
    figure: overall ? { text: wayRatingWord(overall.shown), good: overall.green } : null,
    mini: weeklyMini(here, weekAvg, (v) => v >= 7, 10),
    latestWay: latestWay ? latestWay.trim() : null,
    bars,
    enough: bars.some((b) => b.value != null),
  };
}

function controlRow(d, sprint, here) {
  const checks = sprint ? (d.controlChecks || []).filter((c) => c.local_date >= sprint.start_on) : [];
  if (!checks.length) return null; // no tool writes these yet: the row waits for the first one
  const all = m12EmotionalControl(checks.map((c) => c.line));
  const weekShare = (w) => {
    const x = m12EmotionalControl(checks.filter((c) => w.days?.includes(c.local_date)).map((c) => c.line));
    return x ? x.shown : null;
  };
  const bars = here.map((w) => {
    const v = w.future ? null : weekShare(w);
    return { key: w.key, value: v, state: w.future ? 'next' : v == null ? 'none' : v >= 70 ? 'good' : 'below', tip: w.future ? { value: 'To come', when: whenWords(w) } : { value: v == null ? 'No reviews' : `${v}% of reviews above the line`, when: whenWords(w) }, label: String(w.number) };
  });
  const above = checks.filter((c) => c.line === 'above').length;
  return {
    key: 'line',
    title: 'Emotional control',
    line: `You were above the line in ${above} of ${plural(all.checks, 'review')} this sprint.`,
    figure: { text: `${all.shown}%`, good: all.green },
    mini: weeklyMini(here, weekShare, (v) => v >= 70, 100),
    bars,
    enough: true,
  };
}

function sleepRow(d, sprint, today, target) {
  if (!sprint) return { key: 'sleep', title: 'Sleep', line: 'You haven’t logged sleep yet.', figure: null, slots: [], enough: false };
  const end = addDays(sprint.start_on, sprint.length_weeks * 7 - 1);
  const last = today > end ? today : end;
  const byDay = new Map((d.dayPlans || []).map((n) => [n.local_date, n]));
  const slots = [];
  const count = Math.max(1, daysBetween(sprint.start_on, last) + 1);
  for (let i = 0; i < count; i += 1) {
    const date = addDays(sprint.start_on, i);
    if (date > today && date > end) break;
    const row = byDay.get(date);
    const raw = row?.sleep_hours;
    const hours = raw == null || raw === '' || !Number.isFinite(Number(raw)) ? null : Number(raw);
    const quality = SLEEP_QUALITY.includes(row?.sleep_quality) ? row.sleep_quality : null;
    const future = date > today;
    const odd = Boolean(row?.sleep_to_confirm);
    let state = 'next';
    if (!future) state = hours == null || odd ? 'none' : nightState(hours, target);
    const isLast = date === today;
    slots.push({
      date,
      day: dayName(date, today),
      axis: isLast ? 'Last night' : nightDate(date),
      night: `Night of ${nightDate(addDays(date, -1))}`,
      hours: future || odd ? null : hours,
      quality: future ? null : quality,
      state,
      last: isLast,
    });
  }
  const past = slots.filter((s) => s.date <= today);
  const answered = past.filter((s) => s.hours != null);
  const avg = m12SleepHours(answered.map((s) => ({ value: s.hours })));
  const usual = qualityWords(usualQuality(past.map((s) => s.quality)));
  const latest = [...answered].reverse()[0] || null;
  const action = latest ? sleepAction(latest.hours, target, latest.last ? 'Last night' : 'Your latest night') : null;
  const weekAvg = (from) => {
    const v = answered.filter((s) => s.date >= from && s.date <= addDays(from, 6)).map((s) => ({ value: s.hours }));
    const x = m12SleepHours(v);
    return x ? x.shown : null;
  };
  const weeks = [];
  for (let w = 0; w * 7 < count; w += 1) {
    const from = addDays(sprint.start_on, w * 7);
    if (from > today) break;
    weeks.push({ key: from, value: weekAvg(from) });
  }
  let line;
  // The figure is the average; the line says only how the nights felt.
  if (avg && usual) line = `Your nights were mostly rated “${usual}”.`;
  else line = null;
  return {
    key: 'sleep',
    title: 'Sleep',
    line,
    figure: avg ? { text: hoursFigure(avg.shown), unit: 'hours', good: avg.shown >= target.from } : null,
    mini: weeks.slice(-8).map((w) => ({ key: w.key, value: w.value, good: w.value != null && w.value >= target.from, max: 10 })),
    slots,
    enough: answered.length >= 2,
    usual,
    action,
    table: answered.map((s) => ({ key: s.date, cells: { night: s.night.replace(/^Night of /, ''), hours: `${hoursFigure(s.hours)} hours`, quality: qualityWords(s.quality) || 'Not answered' } })),
  };
}

const STRESS_WORDS = Object.fromEntries(STRESS_OPTIONS.map((o) => [o.value, o.label]));

function stressRow(d, sprint, here) {
  const byWeek = new Map((sprint ? (d.allDebriefs || []).filter((x) => x.sprint_id === sprint.id && x.stress && x.status === 'finished') : []).map((x) => [x.sprint_week, x.stress]));
  const answered = here.filter((w) => byWeek.has(w.number));
  const green = answered.filter((w) => m12StressGreen(byWeek.get(w.number))).length;
  const dots = here.map((w) => {
    const a = byWeek.get(w.number) || null;
    return {
      key: w.key,
      label: String(w.number),
      answer: a,
      level: a ? WEEKLY_STRESS.indexOf(a) : null,
      good: a ? m12StressGreen(a) : false,
      tip: a ? { value: STRESS_WORDS[a], when: whenWords(w) } : null,
    };
  });
  return {
    key: 'stress',
    title: 'Stress',
    line: answered.length ? 'These are the weeks you answered “Not at all” or “A little”.' : null,
    figure: answered.length ? { text: `${green} of ${answered.length}` } : null,
    mini: answered.slice(-8).map((w) => {
      const lvl = WEEKLY_STRESS.indexOf(byWeek.get(w.number));
      return { key: w.key, value: 5 - lvl, good: m12StressGreen(byWeek.get(w.number)), max: 5 };
    }),
    dots,
    levels: WEEKLY_STRESS.map((k) => STRESS_WORDS[k]),
    enough: answered.length > 0,
    table: answered.map((w) => ({ key: w.key, cells: { week: whenWords(w), answer: STRESS_WORDS[byWeek.get(w.number)] } })),
  };
}

// ---------------------------------------------------------------- the whole page

/**
 * The dashboard's whole view.
 * @param {object} d rows from loadDashboard
 * @param {{ today: string, span?: string, target: {from, to, own}, patterns?: object|null, showResults?: boolean }} opts
 *   patterns: the patterns row from patterns.js patternsRow, or null
 */
/** B499 (NEXT.md 10 Dec 17:22 answer 8): What's behind your performance shows only once it has a row (a sprint's first
 * week has none: an empty section is a dead end). */
export const showsBehind = (view) => (view?.behind?.rows?.length || 0) > 0;

export function dashboardView(d, { today, span = 'sprint', target, patterns = null, showResults = false }) {
  if (!d) return null;
  const sprint = d.sprint || null;
  const recovery = openRecovery(d.recoveries || []);
  const weeks = allSprintWeeks(d, today);
  const here = sprint ? weeks.filter((w) => w.sprintId === sprint.id) : [];
  const thisWeek = here.find((w) => w.now) || null;
  const hidden = Boolean(recovery) && !showResults;
  const started = Boolean(sprint) && today >= sprint.start_on;

  const hero = heroView(d, weeks, sprint, today);
  const objectives = objectiveRows(d, today, sprint, weeks);
  const strategies = strategyRows(d, weeks, sprint, span, today);
  const sleepSig = sleepSignals(d.dayPlans || [], today);
  const finishedStress = sprint
    ? here.filter((w) => w.finished).map((w) => (d.allDebriefs || []).find((x) => x.sprint_id === sprint.id && x.sprint_week === w.number)?.stress).filter(Boolean)
    : [];

  // Current sprint: what's improving and what's holding you back (M10).
  let current = null;
  if (started) {
    const lists = improvingAndHoldingBack(d, weeks, sprint, objectives, { sleep: sleepSig, stress: finishedStress });
    const n = thisWeek?.number ?? here.filter((w) => !w.future).length;
    const over = !thisWeek && here.every((w) => !w.future);
    current = {
      lead: over
        ? `All ${sprint.length_weeks} weeks of Sprint ${sprint.number} are finished.`
        : `This is week ${n} of ${sprint.length_weeks} of Sprint ${sprint.number}.`,
      closedLine: `${plural(lists.improving.length, 'thing is', 'things are')} improving and ${lists.holdingBack.length} ${lists.holdingBack.length === 1 ? 'is' : 'are'} holding you back.`,
      improving: lists.improving,
      holdingBack: lists.holdingBack,
      improvingEmpty: 'Nothing has improved yet. Results often lag effort by a few weeks.',
      holdingBackEmpty: 'Nothing is holding you back this sprint.',
    };
  }

  // Objectives and Strategies.
  const numbers = objectives.filter((o) => o.kind !== 'milestone');
  const milestones = objectives.filter((o) => o.kind === 'milestone' && !o.result.reached && o.objective.dueOn);
  const improvingCount = numbers.filter((o) => o.improving || o.reached).length;
  // The first milestone whose date can be read: one that can't has no
  // sentence, never "due by NaN undefined NaN".
  const ms = milestones.find((o) => m9TimeLeft(today, o.objective.dueOn).days != null) || null;
  // "is due today", never the date and "due today" together (Tim, 12 Nov);
  // and no stray comma when the time left has no words.
  const msLeft = ms ? m9TimeLeft(today, ms.objective.dueOn) : null;
  const msDue = !ms ? '' : msLeft.days === 0 ? 'the milestone is due today' : `the milestone is due by ${shortDate(ms.objective.dueOn)}${msLeft.text ? `, ${msLeft.text}` : ''}`;
  const msWords = ms ? `, and ${msDue}` : '';
  const objSummary = numbers.length
    ? `${improvingCount} of ${numbers.length} ${numbers.length === 1 ? 'is' : 'are'} improving this sprint${msWords}.`
    : ms ? `T${msDue.slice(1)}.` : 'You haven’t set an Outcome Objective yet.';
  const lastWeek = [...here].reverse().find((w) => w.finished) || null;
  const lastWeekScores = lastWeek ? (d.strategies || []).map((s) => lastWeek.strategies.get(s.id)).filter((v) => v != null) : [];
  const atStd = lastWeekScores.filter((v) => m0AtStandard(v, sprint.standard)).length;
  const strSummary = lastWeekScores.length
    ? `${atStd} of ${lastWeekScores.length} ${lastWeekScores.length === 1 ? 'was' : 'were'} at your standard last week.`
    : 'Your first week isn’t finished yet.';
  const chain = {
    lead: ['Your Outcome Objectives are the results that show your Mission is moving.', 'Your Strategies are the work that drives them.'],
    closedLine: `${improvingCount} of ${numbers.length} Outcome ${numbers.length === 1 ? 'Objective is' : 'Objectives are'} improving this sprint.${lastWeekScores.length ? ` ${atStd} of ${lastWeekScores.length} Strategies ${lastWeekScores.length === 1 ? 'was' : 'were'} at your standard last week.` : ''}`,
    objectives: { summary: objSummary, rows: objectives },
    strategies: { summary: strSummary, rows: strategies, heading: 'Weekly Performance score' },
    spanLine: spanLine(span),
  };

  // What's behind your performance, always the current sprint.
  const rows = [
    winsRow(d, sprint, here),
    rhythmRow(d, sprint, here, today),
    // Patterns in your numbers (M14, patterns.js patternsRow): the row
    // appears once there is enough data to check, with its cards or the
    // honest "No clear link yet".
    patterns || null,
    checkRow(d),
    lifeRow(d),
    wayRow(d, sprint, here),
    controlRow(d, sprint, here),
    sleepRow(d, sprint, today, target),
    stressRow(d, sprint, here),
    // A section with nothing to show yet stays hidden (5e rule 6; Tim, 10
    // Nov): it appears with its first figure.
  ].filter((r) => r && (r.key === 'pat' || r.figure));
  const behind = {
    lead: 'This section shows the current sprint.',
    closedLine: patterns?.cards?.length
      ? `Your wins, streaks, ${plural(patterns.cards.length, 'pattern')} and more.`
      : 'Your wins, streaks, monthly review and more.',
    rows,
  };

  // The weekly debrief whose window is open, until it is done (as the sprint page).
  const done = new Set((d.allDebriefs || []).filter((x) => sprint && x.sprint_id === sprint.id && x.status === 'finished').map((x) => x.sprint_week));
  const openWeek = hidden ? null : here.find((w) => !w.future && w.days && m0DebriefWindow(w, today)?.open && !done.has(w.number));

  return {
    today,
    debrief: openWeek ? { week: openWeek.number } : null,
    state: !sprint ? 'none' : !started ? 'future' : recovery ? 'paused' : thisWeek ? 'running' : 'over',
    hidden,
    sprint: sprint ? { id: sprint.id, number: sprint.number, standard: sprint.standard, lengthWeeks: sprint.length_weeks } : null,
    hero,
    logging: hidden ? null : loggingLine(d, thisWeek, today),
    current,
    chain,
    behind,
    span,
  };
}

/** The page's one-line summary of a fold, for "Show as a table" captions and screen readers. */
export function foldCaption(row) {
  return `${row.title}, this sprint`;
}

/** The sleep chart's words for the dashboard (the same chart as Recovery's, over the sprint). */
export const SLEEP_LABEL = 'Sleep each night of this sprint';
export const SLEEP_EMPTY = 'Your chart starts after your second night.';


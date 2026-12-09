import { parseDbTimestamp, formatSavedDate, formatClockTime } from './dateFormatter';
import { addAppDays, getAppDay } from './time/appDay.js';

// A saved row's day is the app's day it belongs to (Tim, 8 Dec 2026: 04:00 to 03:59 on the person's own clock,
// src/lib/time/appDay.js): a day key as it is, a timestamp by the app's day it fell in, read against today's app day,
// so "Today" and "Yesterday" agree with the Daily plan and review rows' own days.
const isDayKeyOnly = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const appDayOfSaved = (when) => {
  if (!when) return null;
  if (isDayKeyOnly(when)) return when;
  const at = when instanceof Date ? when : parseDbTimestamp(when);
  return Number.isNaN(at.getTime()) ? null : getAppDay(at);
};
const savedDay = (when, today) => (when ? formatSavedDate(appDayOfSaved(when) || when, today) : '');
import { STANDARD_AREAS, areaName } from './wheelOfLife';
import { CHECKIN_ROUTE, checkinMonth, checkinPath, checkinTitle } from './performance/checkin';

// My plans and My reviews (Phase 4 step 4): one list each across the three
// areas, every saved item in it, old and new. This file only turns rows
// read from the database (savedItemsApi.js) into list rows, so the pages,
// the hubs' recent lists and the tests all name things the same way.
//
// Writing rule 60 (Tim, 23 Oct, 19:51): every row has a name in words
// saying what it was about, the tool under it, and the date on the right.
// Never a date as the name. Day plans read "Today’s plan", "Yesterday’s
// plan", then "Daily plan" (reviews the same, "Daily review"); debriefs "Sprint 4, week 3";
// the Life balance review the area chosen ("Focus on sleep"), otherwise
// "October review"; the Hardware and Software check-in "October check-in",
// the first one "First check-in"; a journal "Journal entry", never its first words; the
// other tools what was typed first. Tool names follow CLAUDE.md rule 26.
//
// Each row: { id (unique in the list), dbId, source, area, title,
// typeLabel (the tool), sortAt, dateLabel, isDraft, canEdit, canDelete,
// canReview, reviewed, version, team, to: { path, state }, edit }.

export const AREAS = [
  { id: 'personal', label: 'Personal' },
  { id: 'interpersonal', label: 'Interpersonal' },
  { id: 'strategic', label: 'Strategic' },
];

export const TOOL_NAME = {
  daily_plan: 'Daily plan',
  plan_meeting: 'Meeting planner',
  if_then_planning: 'Pressure plan',
  stop_doing_audit: 'Time audit',
  grow: 'Get unstuck',
  inversion: 'Pre-mortem',
  'tough-conversation': 'Give difficult feedback',
  'difficult-conversation': 'Prepare for a difficult conversation',
  'strategic-alignment': 'Strategic Alignment Health Check',
};

// Saved items kept in tool_answers, by their tool: the name, the area and
// the address that opens one (its id in the page's state).
const TOOL_ANSWERS = {
  team_check: { name: 'Team performance check', area: 'interpersonal', path: '/team-performance-check' },
  // Private, like the Journal: listed for its owner, never among a hub's recent items.
  emotional_wash: { name: 'Emotional wash', area: 'personal', path: '/emotional-wash', private: true },
};

const DECISION_AREA = {
  plan_meeting: 'interpersonal',
  'tough-conversation': 'interpersonal',
  'difficult-conversation': 'interpersonal',
  'strategic-alignment': 'strategic',
};

// The old My plans opened these with the whole saved row in its state; the
// old My decisions list opened the rest with the id only. Both kept.
const SUMMARY_WITH_ROW = {
  daily_plan: '/daily-plan-summary',
  plan_meeting: '/meeting-summary',
  if_then_planning: '/pressure-plan/summary',
  stop_doing_audit: '/time-audit/summary',
  // Get unstuck opens in its own tool, on Your plan (M9; Tim, 13 Nov).
  grow: '/get-unstuck',
  // Prepare for a difficult conversation too, on its summary (the Friday pack, part 4).
  'difficult-conversation': '/prepare-for-a-difficult-conversation',
  'tough-conversation': '/give-difficult-feedback/summary',
};
const SUMMARY_BY_ID = {
  inversion: '/pre-mortem/summary',
};
const EDIT_ROUTE = {
  daily_plan: '/plan-my-day',
  plan_meeting: '/plan-meeting',
  if_then_planning: '/pressure-plan',
  stop_doing_audit: '/time-audit',
  grow: '/get-unstuck',
  inversion: '/pre-mortem',
  'tough-conversation': '/give-difficult-feedback',
  'difficult-conversation': '/prepare-for-a-difficult-conversation',
  'strategic-alignment': '/strategic-alignment',
};

// The Health Check inside the portal (M7): a version opens at its own address.
const HEALTH_CHECK_VERSION = (id) => `/strategic-alignment/version/${id}`;

/** A Health Check row's team: its key and its name (src/lib/healthCheck/inside.js; older rows by their title). */
function healthCheckTeam(d) {
  const f = d?.form_data;
  const team = f && f.shape === 2 && f.team && typeof f.team === 'object' ? f.team : null;
  const name = (team && typeof team.name === 'string' && team.name.trim()) || (d?.title || '').trim() || 'Untitled';
  return { key: team && team.id ? `id:${team.id}` : `named:${name.toLowerCase()}`, name };
}

/** Plan types with a "Review this plan" page (prompt 8). */
export const REVIEWABLE_TYPES = new Set(['daily_plan', 'plan_meeting', 'if_then_planning', 'tough-conversation', 'inversion']);

// A plan-review's tool line, by the kind of plan it reviews.
const PLAN_REVIEW_TOOL = {
  daily_plan: 'Daily review',
  plan_meeting: 'Meeting review',
  if_then_planning: 'Pressure plan review',
  inversion: 'Pre-mortem review',
  'tough-conversation': 'Feedback review',
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const isDayKey = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Milliseconds for sorting: a plain day at its noon, a saved timestamp as saved. */
export function sortTime(value) {
  if (!value) return 0;
  if (isDayKey(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d, 12).getTime();
  }
  const t = parseDbTimestamp(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function addDays(dayKey, n) {
  return addAppDays(dayKey, n);
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Today’s plan", "Yesterday’s plan", then the day's own name, "Monday’s plan" or "Monday’s review"
 *  (kind 'plan' or 'review'), so a saved row never repeats its tool (Polish 1, Stage B; requests-b1 8).
 *  Without a day, "Daily plan" or "Daily review". */
export function dayName(dayKey, today, kind) {
  if (dayKey === today) return `Today’s ${kind}`;
  if (dayKey && dayKey === addDays(today, -1)) return `Yesterday’s ${kind}`;
  if (typeof dayKey === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dayKey)) {
    const [y, m, d] = dayKey.slice(0, 10).split('-').map(Number);
    return `${WEEKDAYS[new Date(y, m - 1, d, 12).getDay()]}’s ${kind}`;
  }
  return kind === 'plan' ? 'Daily plan' : 'Daily review';
}

function parseJson(text) {
  try {
    return JSON.parse(text) || {};
  } catch {
    return {};
  }
}

const filled = (...values) => values.some((v) => (Array.isArray(v) ? v.length > 0 : v != null && `${v}`.trim() !== ''));

/**
 * A saved name as people read it now. Old rows whose saved label says "First review" read "First check-in" (Tim,
 * 26 Nov, 15:55; rule 26a's note): display only, the saved value is never changed.
 */
export function shownTitle(title) {
  if (typeof title !== 'string') return title;
  if (/^\s*first review\s*$/i.test(title)) return 'First check-in';
  // The capitals rule (Tim, 27 Nov; Stage D, item 6): a tool's name saved in capitals by an older version ("Daily
  // Plan - Mon, Nov 2, 2026", "After-Action Review") reads in sentence case. Display only, as above.
  const old = OLD_CAPITALS.find(([re]) => re.test(title));
  return old ? title.replace(old[0], old[1]) : title;
}

/** Tool names older versions saved in capitals, at the start of a saved name, and how they read now. */
const OLD_CAPITALS = [
  [/^Daily Plan\b/, 'Daily plan'],
  [/^Daily Review\b/, 'Daily review'],
  [/^Plan My Day\b/, 'Plan my day'],
  [/^Review My Day\b/, 'Review my day'],
  [/^After-Action Review\b/, 'After-action review'],
  [/^Daily Journal\b/, 'Daily journal'],
  [/^Weekly Momentum Check\b/, 'Weekly momentum check'],
  [/^Progress Review\b/, 'Progress review'],
  [/^Confidence Bank\b/, 'Confidence bank'],
  [/^Life Balance Review\b/, 'Life balance review'],
  [/^Pressure Plan\b/, 'Pressure plan'],
  [/^Meeting Planner\b/, 'Meeting planner'],
  [/^Time Audit\b/, 'Time audit'],
  [/^Get Unstuck\b/, 'Get unstuck'],
  [/^Team Performance Check\b/, 'Team performance check'],
  [/^Emotional Wash\b/, 'Emotional wash'],
];

function base(today, { at, day, ...rest }) {
  const when = day || at;
  return {
    canEdit: false,
    canDelete: false,
    isDraft: false,
    ...rest,
    title: shownTitle(rest.title),
    typeLabel: shownTitle(rest.typeLabel),
    sortAt: sortTime(when),
    dateLabel: savedDay(when, today),
    date: when,
  };
}

// ------------------------------------------------------------- My plans

function decisionRow(d, reviews, today) {
  const tool = d.tool_type;
  const isDraft = Boolean(d.draft || d.status === 'draft');
  const dayKey = appDayOfSaved(d.created_at);
  const reviewable = REVIEWABLE_TYPES.has(tool) && !isDraft;
  const review = reviewable
    ? reviews.find((r) => r.data?.planKind === tool && r.data?.planId === d.id) || null
    : null;
  let to;
  if (tool === 'strategic-alignment') to = { path: HEALTH_CHECK_VERSION(d.id) };
  else if (SUMMARY_WITH_ROW[tool]) to = { path: SUMMARY_WITH_ROW[tool], state: { decisionId: d.id, ...d } };
  else to = { path: SUMMARY_BY_ID[tool] || '/decision-summary', state: { decisionId: d.id } };
  return base(today, {
    id: `decision:${d.id}`,
    dbId: d.id,
    source: 'decision',
    tool,
    area: DECISION_AREA[tool] || 'personal',
    title: tool === 'daily_plan' ? dayName(dayKey, today, 'plan') : ((d.title || '').trim() || 'Untitled'),
    typeLabel: TOOL_NAME[tool] || 'Saved plan',
    at: d.created_at,
    isDraft,
    canEdit: true,
    canDelete: true,
    canReview: reviewable,
    reviewed: Boolean(review && !(review.status === 'draft' || review.data?.draft === true)),
    reviewEntryId: review?.id || null,
    to,
    edit: tool === 'strategic-alignment'
      ? { path: HEALTH_CHECK_VERSION(d.id) }
      : { path: EDIT_ROUTE[tool] || '/personal/plan', state: { decisionId: d.id, ...(d.form_data || {}), problemTitle: d.title } },
    raw: d,
  });
}

/**
 * Emotional washes are named by their day, as the Daily plan is (B132, cycle 6: four rows all read "Your wash"):
 * "Today’s wash", "Yesterday’s wash", "Monday’s wash", with the time when two share a day ("Today’s wash, 14:05").
 * Never what was typed (emotional-wash.md rule 9: a wash is private); display only, the saved title is unchanged.
 */
export function nameWashes(rows, today = getAppDay(new Date())) {
  const washes = rows.filter((r) => r.tool === 'emotional_wash' && r.date);
  const dayOf = (r) => appDayOfSaved(r.date);
  const perDay = new Map();
  washes.forEach((r) => perDay.set(dayOf(r), (perDay.get(dayOf(r)) || 0) + 1));
  washes.forEach((r) => {
    const day = dayOf(r);
    const name = dayName(day, today, 'wash');
    r.title = perDay.get(day) > 1 ? `${name}, ${formatClockTime(parseDbTimestamp(r.date))}` : name;
  });
  return rows;
}

/** The Health Check's versions: "Version 3" for a team's third, oldest first. */
function numberHealthChecks(rows) {
  const byTeam = new Map();
  rows.filter((r) => r.tool === 'strategic-alignment')
    .sort((a, b) => a.sortAt - b.sortAt)
    .forEach((r) => {
      const { key, name } = healthCheckTeam(r.raw);
      const n = (byTeam.get(key) || 0) + 1;
      byTeam.set(key, n);
      r.team = name;
      r.teamKey = key;
      r.version = `Version ${n}`;
    });
}

/**
 * Every saved plan, as list rows. `data` is what loadSavedPlans returns:
 * { decisions, planReviews, plans, sprints, dayPlans, missions }.
 */
export function planRows(data, today = getAppDay()) {
  if (!data) return [];
  const reviews = data.planReviews || [];
  const out = (data.decisions || []).map((d) => decisionRow(d, reviews, today));
  numberHealthChecks(out);

  // The tools that keep their own answers (tool_answers, migration 043; on
  // the device until it has run): the Team performance check and the
  // Emotional wash.
  (data.toolAnswers || []).filter((r) => TOOL_ANSWERS[r.tool]).forEach((r) => {
    const meta = TOOL_ANSWERS[r.tool];
    const isDraft = r.status !== 'completed';
    const to = { path: meta.path, state: { checkId: r.id } };
    out.push(base(today, {
      id: `tool:${r.id}`,
      dbId: r.id,
      source: 'tool-answers',
      tool: r.tool,
      area: meta.area,
      title: (r.title || '').trim() || meta.name,
      typeLabel: meta.name,
      at: r.finishedAt || r.updatedAt || r.createdAt,
      isDraft,
      canEdit: true,
      // Deleted from inside the opened item (SavedItemActions), like every saved plan.
      canDelete: true,
      private: Boolean(meta.private),
      to,
      edit: to,
    }));
  });

  // Travel plans (M21; Phase 8b): each stays after its trip, opened from here
  // and deleted from inside it, like every saved plan.
  (data.travelPlans || []).forEach((p) => {
    out.push(base(today, {
      id: `travel:${p.id}`,
      dbId: p.id,
      source: 'travel',
      tool: 'travel_plan',
      area: 'personal',
      title: (p.title || '').trim() || 'Travel plan',
      typeLabel: 'Travel plan',
      at: p.updatedAt || p.createdAt,
      to: { path: `/travel-plan/${p.id}` },
    }));
  });

  // An old plan converted by 084 is an archived plan with no Mission of its own, made on the old plan's first day: it's
  // listed once, as the old plan's own row below, never twice.
  const oldPlanDays = new Set((data.missions || []).flatMap((m) => [m.created_at, m.updated_at]).filter(Boolean).map((t) => parseDbTimestamp(t).getTime()));
  (data.plans || []).filter((p) => !(p.status === 'archived' && !p.mission && oldPlanDays.has(parseDbTimestamp(p.created_at).getTime()))).forEach((p) => {
    out.push(base(today, {
      id: `plan:${p.id}`,
      dbId: p.id,
      source: 'plan',
      area: 'personal',
      title: `Version ${p.major}.${p.minor}`,
      typeLabel: 'Individual Performance Plan',
      at: p.updated_at || p.created_at,
      to: { path: p.status === 'active' ? '/performance-plan' : '/performance-plan/history' },
    }));
  });

  (data.sprints || []).forEach((s) => {
    out.push(base(today, {
      id: `sprint:${s.id}`,
      dbId: s.id,
      source: 'sprint',
      area: 'personal',
      title: (s.label || '').trim() || `Sprint ${s.number}`,
      typeLabel: 'Performance Sprint',
      day: s.start_on,
      to: { path: s.status === 'running' ? '/performance-sprint' : '/performance-sprint/year' },
    }));
  });

  (data.dayPlans || [])
    .filter((p) => p.status === 'finished' || filled(p.grateful_for, p.way_of_being, p.biggest_risk, p.risk_response))
    .forEach((p) => {
      const draft = p.status !== 'finished';
      const to = { path: `/daily-plan/${p.local_date}` };
      out.push(base(today, {
        id: `day-plan:${p.id}`,
        dbId: p.id,
        source: 'day-plan',
        area: 'personal',
        title: dayName(p.local_date, today, 'plan'),
        typeLabel: 'Daily plan',
        day: p.local_date,
        isDraft: draft,
        canEdit: draft,
        to,
        edit: draft ? to : null,
      }));
    });

  (data.missions || []).forEach((m) => {
    out.push(base(today, {
      id: `pop:${m.id}`,
      dbId: m.id,
      source: 'pop',
      area: 'personal',
      // The old plan's rows read as the Individual Performance Plan (Tim, 27 Nov: the old name is never shown).
      title: (m.title || '').trim() || 'Individual Performance Plan',
      typeLabel: 'Individual Performance Plan',
      at: m.updated_at || m.created_at,
      // Every old plan is an earlier version of the Individual Performance Plan (fix list 5, ii; 084).
      to: { path: '/performance-plan/history#earlier' },
    }));
  });

  nameWashes(out, today);
  return out;
}

// ----------------------------------------------------------- My reviews

const JOURNAL_ENTRY = {
  'weekly-momentum': { tool: 'Weekly check-in', fallback: 'Weekly check-in' },
  'after-action': { tool: 'After-action review', fallback: 'After-action review' },
  progress: { tool: 'Progress review', fallback: 'Progress review' },
};

// Old weekly check-ins were titled "Weekly momentum check-in, week of 29
// Sep", a date as the name: they read "Weekly check-in", the date on the right.
const GENERATED_WEEKLY = /^weekly momentum check-in, week of /i;

function journalEntryRow(e, today) {
  if (e.review_type === 'plan-review') {
    const c = parseJson(e.content);
    const kind = c.planKind || 'daily_plan';
    const isDay = kind === 'daily_plan' || !c.planId;
    const day = c.dateKey || e.entry_date || null;
    const draft = e.status === 'draft' || c.draft === true;
    return base(today, {
      id: `entry:${e.id}`,
      dbId: e.id,
      source: 'day',
      area: DECISION_AREA[kind] || 'personal',
      title: isDay ? dayName(day, today, 'review') : ((e.title || '').trim() || 'Review'),
      typeLabel: isDay ? 'Daily review' : (PLAN_REVIEW_TOOL[kind] || 'Review'),
      at: e.created_at,
      isDraft: draft,
      canEdit: true,
      canDelete: true,
      to: { path: '/review-plan-summary', state: { entryId: e.id } },
      raw: e,
    });
  }
  const meta = JOURNAL_ENTRY[e.review_type];
  if (!meta) return null;
  const typed = (e.title || '').trim();
  return base(today, {
    id: `entry:${e.id}`,
    dbId: e.id,
    source: e.review_type === 'weekly-momentum' ? 'weekly' : 'after-action',
    area: 'personal',
    title: !typed || GENERATED_WEEKLY.test(typed) ? meta.fallback : typed,
    typeLabel: meta.tool,
    at: e.created_at,
    isDraft: e.status === 'draft',
    canEdit: true,
    canDelete: true,
    // An After-action review written in the rebuilt tool (the Friday pack, part 5: its content marked v 2) opens there,
    // on its summary; an older one where it always has.
    ...(e.review_type === 'after-action' && parseJson(e.content)?.v === 2
      ? { to: { path: `/after-action-review?id=${e.id}`, state: { entryId: e.id } }, edit: { path: `/after-action-review?id=${e.id}`, state: { entryId: e.id } } }
      : { to: { path: '/review-summary', state: { entryId: e.id } }, edit: { path: '/my-journal', state: { entryId: e.id, reviewType: e.review_type } } }),
    raw: e,
  });
}

// "Focus on sleep": the area chosen to work on. A standard area by the
// first half of its name, in lower case ("Health and fitness" is "health";
// "Purpose and meaning" is "meaning", rule 8); someone's own area as typed.
function focusWords(area) {
  if (STANDARD_AREAS.some((a) => a.key === area.key)) {
    const name = areaName(area);
    if (area.key === 'meaning') return 'meaning';
    return name.split(/ and | \/ /)[0].toLowerCase();
  }
  return (area.label || '').trim();
}

function wheelName(c) {
  const area = c.focusAreaKey ? (c.areas || []).find((a) => a.key === c.focusAreaKey) : null;
  const words = area ? focusWords(area) : '';
  if (words) return `Focus on ${words}`;
  const day = c.date || appDayOfSaved(c.checkinAt);
  return `${MONTHS[Number(day.slice(5, 7)) - 1]} review`;
}

/**
 * Every saved review, as list rows. `data` is what loadSavedReviews
 * returns: { entries, missionReviews, journals, checkins, dayReviews,
 * debriefs, sprints, sprintReviews }.
 */
export function reviewRows(data, today = getAppDay()) {
  if (!data) return [];
  const out = [];
  (data.entries || []).forEach((e) => {
    const r = journalEntryRow(e, today);
    if (r) out.push(r);
  });

  (data.missionReviews || []).forEach((r) => {
    out.push(base(today, {
      id: `pop-review:${r.id}`,
      dbId: r.id,
      source: 'plan',
      area: 'personal',
      title: r.review_data?.mission_title || 'Individual Performance Plan',
      typeLabel: 'Individual Performance Plan review',
      at: r.created_at,
      version: r.version || null,
      isDraft: r.status === 'draft',
      // Retired in Phase 3, step 4: read only, so no pencil or Continue.
      canDelete: true,
      // Read with the earlier version it reviewed (fix list 5, ii; 084): that version's page, else the earlier versions.
      to: { path: r.earlierId ? `/performance-plan/history/earlier/${r.earlierId}` : '/performance-plan/history#earlier' },
    }));
  });

  (data.journals || []).forEach((j) => {
    out.push(base(today, {
      id: `journal:${j.id}`,
      dbId: j.id,
      source: 'journal',
      area: 'personal',
      title: 'Journal entry',
      typeLabel: 'Journal',
      day: j.journal_date,
      canEdit: true,
      canDelete: true,
      to: { path: `/daily-journals/${j.journal_date}` },
      edit: { path: '/daily-journal', state: { date: j.journal_date } },
    }));
  });

  (data.checkins || []).forEach((c) => {
    out.push(base(today, {
      id: `wheel:${c.id}`,
      dbId: c.id,
      source: 'wheel',
      area: 'personal',
      title: wheelName(c),
      typeLabel: 'Life balance review',
      at: c.checkinAt,
      canDelete: true,
      to: { path: `/life-balance-review/results?to=${c.date}` },
    }));
  });

  (data.dayReviews || [])
    .filter((r) => r.status === 'finished' || filled(r.way_of_being_rating, r.where_it_showed, r.went_well, r.differently, r.tomorrow, r.on_my_mind))
    .forEach((r) => {
      const draft = r.status !== 'finished';
      const to = { path: `/daily-review/${r.local_date}` };
      out.push(base(today, {
        id: `day-review:${r.id}`,
        dbId: r.id,
        source: 'day-review',
        area: 'personal',
        title: dayName(r.local_date, today, 'review'),
        typeLabel: 'Daily review',
        day: r.local_date,
        isDraft: draft,
        canEdit: draft,
        to,
        edit: draft ? to : null,
      }));
    });

  const sprints = new Map((data.sprints || []).map((s) => [s.id, s]));
  (data.debriefs || [])
    .filter((d) => d.status === 'finished' || filled(d.stress, d.went_well, d.got_in_way, d.adjust))
    .forEach((d) => {
      const s = sprints.get(d.sprint_id);
      if (!s) return;
      const draft = d.status !== 'finished';
      const to = { path: `/performance-sprint/debrief/${d.sprint_id}/${d.sprint_week}` };
      out.push(base(today, {
        id: `debrief:${d.id}`,
        dbId: d.id,
        source: 'debrief',
        area: 'personal',
        title: `Sprint ${s.number}, week ${d.sprint_week}`,
        typeLabel: 'Weekly performance debrief',
        // The week's last day (M3: "Sprint 4, week 3", Sun 18 Oct).
        day: addDays(s.start_on, d.sprint_week * 7 - 1),
        isDraft: draft,
        canEdit: draft,
        to,
        edit: draft ? to : null,
      }));
    });

  (data.sprintReviews || []).forEach((r) => {
    const s = sprints.get(r.sprint_id);
    if (!s) return;
    out.push(base(today, {
      id: `sprint-review:${r.sprint_id}`,
      dbId: r.sprint_id,
      source: 'sprint-review',
      area: 'personal',
      title: `Sprint ${s.number}`,
      typeLabel: 'End-of-sprint review',
      at: r.finished_at || s.actual_end_on || s.planned_end_on,
      to: { path: `/performance-sprint/review/${r.sprint_id}` },
    }));
  });

  // The Hardware and Software check-in (Phase 5): every finished one, and
  // this month's while it's half done (a draft from an earlier month
  // can't be finished any more, so it isn't listed).
  const month = checkinMonth(today);
  (data.hsCheckins || [])
    .filter((c) => c.status === 'finished' || c.month === month)
    .forEach((c) => {
      const draft = c.status !== 'finished';
      out.push(base(today, {
        id: `hs-checkin:${c.id}`,
        dbId: c.id,
        source: 'hs-checkin',
        area: 'personal',
        title: checkinTitle(c),
        typeLabel: 'Monthly Hardware and Software review',
        at: c.finished_at || c.updated_at,
        isDraft: draft,
        canEdit: draft,
        to: { path: draft ? CHECKIN_ROUTE : checkinPath(c.month) },
        edit: draft ? { path: CHECKIN_ROUTE } : null,
      }));
    });

  return out;
}

// -------------------------------------------------------------- filters

/** "Which area?" first, then "Which tool?" (Strategic: "Which team?"), from the rows there are. */
export function listFilters(rows) {
  const filters = AREAS.map((a) => ({ id: a.id, label: a.label, match: (r) => r.area === a.id }));
  const subFilters = {};
  const subLabels = {};
  AREAS.forEach((a) => {
    const inArea = rows.filter((r) => r.area === a.id);
    const byTeam = a.id === 'strategic';
    const seen = new Map();
    inArea.forEach((r) => {
      const label = byTeam ? r.team : r.typeLabel;
      if (label && !seen.has(label.toLowerCase())) seen.set(label.toLowerCase(), label);
    });
    if (!seen.size) return;
    subLabels[a.id] = byTeam ? 'Which team?' : 'Which tool?';
    subFilters[a.id] = [...seen.values()].sort((x, y) => x.localeCompare(y)).map((label) => ({
      id: label,
      label,
      match: (r) => (byTeam ? r.team : r.typeLabel)?.toLowerCase() === label.toLowerCase(),
    }));
  });
  return { filters, subFilters, subLabels };
}

/**
 * A hub's recent saved items (M3): the newest `n` finished ones in an area.
 * Journal entries never show (M3 note: never on a shared screen), nor does
 * an Emotional wash, which is private in the same way; the plan and the
 * sprint already have their tiles at the top of Plan.
 */
export function recentRows(rows, area, n = 3) {
  return rows
    .filter((r) => r.area === area && !r.isDraft && !r.private && !['journal', 'plan', 'sprint', 'pop'].includes(r.source))
    .sort((a, b) => b.sortAt - a.sortAt)
    .slice(0, n);
}

/**
 * A Health Check version's own day (its form's `date`, the day it is named and dated by, as the Health Check's own
 * pages show it), else the day its row was made. Follow-up 14, item 6 (Tim, 7 Dec): a version dated Sun 1 Nov read
 * "Today" on Strategic's list, from its row's time.
 */
function healthCheckDay(r) {
  const own = r.raw?.form_data?.date;
  return isDayKey(own) ? own : r.date;
}

/** Strategic's saved teams (M3): "Leadership team", "3 versions, latest Mon 12 Oct". */
export function healthCheckTeams(rows, today = getAppDay()) {
  const teams = new Map();
  // Finished versions only: one being made isn't a version yet.
  rows.filter((r) => r.tool === 'strategic-alignment' && !r.isDraft).forEach((r) => {
    const key = r.teamKey || r.team.toLowerCase();
    const t = teams.get(key) || { team: r.team, count: 0, latest: 0, latestAt: 0, latestDate: null, latestId: null };
    t.count += 1;
    const day = healthCheckDay(r);
    const at = sortTime(day);
    // The newest by its own day, then by when it was made (two versions of one day).
    if (at > t.latest || (at === t.latest && r.sortAt >= t.latestAt)) {
      t.latest = at;
      t.latestAt = r.sortAt;
      t.latestDate = day;
      t.latestId = r.dbId;
    }
    teams.set(key, t);
  });
  return [...teams.values()]
    .sort((a, b) => b.latest - a.latest)
    .map((t) => ({
      team: t.team,
      // The team's newest version opens (its results; Back goes to Your teams).
      to: t.latestId ? HEALTH_CHECK_VERSION(t.latestId) : '/strategic-alignment',
      line: t.count === 1
        ? `1 version, ${savedDay(t.latestDate, today)}`
        : `${t.count} versions, latest ${savedDay(t.latestDate, today)}`,
    }));
}

// -------------------------------------------------------------- search

/** Lower case, accents and curly quotes made plain, spaces squeezed: "Today’s Plan" and "todays plan" meet. */
function plainWords(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‘’ʼ']/g, '')
    .replace(/[“”"]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The rows whose name or tool hold every word typed (Phase 5 step 4: the
 * search in My plans and My reviews). It works on the rows already on
 * the device, so it works offline too. Nothing typed keeps every row.
 */
export function searchRows(rows, query) {
  const words = plainWords(query).split(' ').filter(Boolean);
  if (!words.length) return rows;
  return rows.filter((r) => {
    const hay = plainWords([r.title, r.typeLabel, r.team].filter(Boolean).join(' '));
    return words.every((w) => hay.includes(w));
  });
}

// The words searched for, as a line says them: one space between words, and
// quote marks typed round them left off (the search ignores them, and the
// line puts its own round them: never ““check-in””; the break-it tester,
// Phase 9 tidy 1).
function searchedWords(query) {
  return String(query || '').replace(/\s+/g, ' ').trim().replace(/^[“”"‘’']+|[“”"‘’']+$/g, '').trim();
}

/** The line when nothing matches: "Nothing matches “sales”." */
export function noMatchLine(query) {
  return `Nothing matches “${searchedWords(query)}”.`;
}

/**
 * The line under the Filter button: what is shown. While searching it says
 * so, Showing results for “check-in”. (tidy pass item 8), with the filter
 * after it when one is applied too; otherwise "Showing Decisions, GROW." or
 * "Showing everything.".
 */
export function filterLineText(applied, searchFor) {
  const words = searchedWords(searchFor);
  if (words) return `Showing results for “${words}”${applied ? ` in ${applied}` : ''}.`;
  return applied ? `Showing ${applied}.` : 'Showing everything.';
}

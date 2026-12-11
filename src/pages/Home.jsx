import { Fragment, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePlanOffer } from '../components/plans/PlanGate';
import { valueLine } from '../lib/plans/planWords';
import { SearchBox } from '../components/search/ClientSearch';
import { saveOrQueue } from '../lib/syncQueue';
import { alreadyOn } from '../components/SiteMenu';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { useDayZoneReady } from '../lib/performance/dayZone';
import { madeBeforeGoLive } from '../lib/preparingRule.js';
import DesignHeader from '../components/DesignHeader';
import EmailVerificationBanner from '../components/EmailVerificationBanner';
import useCoachingNews from './coaching/useCoachingNews';
import { useAgreementWaiting } from './coaching/agreementData';
import HomeOwnSuggestion from '../components/ownQuestions/HomeOwnSuggestion';
import { useStartChat } from '../components/coach/startChat';
import {
  AddLink,
  Button,
  Card,
  CarryOnList,
  Collapsible,
  DayFocus,
  Dropdown,
  Empty,
  ErrorMessage,
  HelpList,
  Loading,
  MoreLink,
  OfferRow,
  PageOpening,
  PerformanceSystem,
  PlanSteps,
  QuickAdd,
  QuietLines,
  Row,
  SaveStatus,
  SystemLink,
  TodoList,
  TodoRow,
  clockText,
  TravelTodayCard,
  dayTitle,
  useOffer,
  useToast,
} from '../components/design';
import { TODO_NEEDS } from '../components/design/TodoPanels';
import { COMMIT_STRATEGY_OPTIONAL, strategyChoices } from '../lib/performance/commitQuestions';
import { HOME } from '../content/pageLines/client';
import Preparing from './Preparing';
import { comingSessions, homeNeeds, homeUpcoming } from '../lib/performance/homeCards';
import { m0DebriefWindow } from '../lib/scores/index.js';
import { loadMySessions } from '../lib/coach/bookingActions';
import { useAgreements } from './coaching/agreementData';
import { nextInvoice, showsBilling } from '../lib/coaching/agreementRules';
import { useClientPreparing } from '../lib/clientPreparing';
import { useMissionLine } from '../lib/performance/useMissionLine';
import { getLocalDateKey } from '../lib/dateFormatter';
import { readCache, useCachedLoad } from '../lib/pageCache';
import { useDraft } from '../lib/drafts';
import { deviceKey, readJson, writeJson } from '../lib/deviceStore';
import { refreshPins, updatePreference, usePreferences } from '../lib/menuPins';
import { carryOnItems, carryOnWhen } from '../lib/carryOn';
import { parseDbTimestamp } from '../lib/dateFormatter';
import { loadCheckins, loadHomeDay } from '../lib/performance/api';
import { usePlanVersions, useRecoveryPage, useSprintPage } from '../lib/performance/hooks';
import { FROM_LAST_ADDRESS, START_BLANK, START_FROM_LAST, earlierRows } from '../lib/performance/earlierPlan';
import { MissionContext } from '../context/MissionContext';
import {
  addDayKey,
  checkinPrompt,
  dayPicks,
  EVENING_FROM,
  TIMES,
  dayStrategyNames,
  homeGreetingAt,
  homePerson,
  RECOVERY_NUMBERS_LINE,
  dayState,
  homeSuggestion,
  NOT_TONIGHT_PREF,
  notTonightNights,
  withNotTonight,
  isComingBack,
  lastActiveBefore,
  localToday,
  openRecovery,
  planSteps,
  quietLines,
  recoveryView,
  showsLogToday,
  splitHabits,
  sprintPageView,
  backlogForToday,
  datedOffSprint,
  todayItems,
  weeklyFoldLine,
  weeklySentence,
  backToday,
} from '../lib/performance';
import { readDayChoices, refreshDayChoices, subscribeDayChoices } from '../lib/performance/dayPlanHabits';
import { finishedNights, refreshWindDown } from '../lib/performance/windDownStore';
import { DayRow, WeekRow } from './performance/LogRows';
import { RecoveryDay } from './performance/Recovery';
import { useSprintActions } from './performance/sprintActions';
import { usePeakMoments } from '../lib/peakMoments/store';
import { homeCard as peakHomeCard, onBreak as peakOnBreak, reviewNeeds as peakReviewNeeds } from '../lib/peakMoments/model';
import { OFFER_GONE, PATH as TRAVEL_PATH, TIME as TRAVEL_TIME, tickKey, travelOffers, travelToday } from '../lib/travel/model';
import { cleanOffer, offersFrom } from '../lib/offers';
import { setTick, ticksOn, useTravelPlans } from '../lib/travel/store';
import { addDays as addDayKeys, appDayClock, deviceZone } from '../lib/time/index.js';
import { loadRecentConversations } from '../lib/prepareConversation/load';
import { howDueFrom } from '../lib/prepareConversation/model';
import { GATING_ON, graceLines } from '../lib/levels';
import { lockedAt } from '../lib/plans/toolLevels';
import { usePortalLevel } from '../lib/plans/planClient';
import './performance/performance.css';
import './home.css';

// Home as Today (mock-up M2, approved by Tim on 23 Oct; Phase 4 step 2;
// read in full with its notes and switches). Top to bottom: the greeting,
// the mini dial with the date and "Week 4 of 8" (the date alone with no
// sprint running), one Suggested for now card that changes through the
// day (src/lib/performance/home.js), at most two quiet lines, "Carry on
// where you left off", Today (how you want to be today, today's Strategy,
// the day's to-dos with the highest priority first, Log today with the
// daily habits and the weekly ones folded into one This week line), the
// week's performance score with the usual range, then "I need help with
// something".
//
// Logging and to-dos are the sprint page's own (sprintActions.js and the
// sprint's copy on the device), so a change on one shows on the other at
// once, offline too, through the same offline queue and version check.
// Log today, Daily plan, Daily review and Add a to-do are never more
// than two taps from Home (experience rule 21). In Recovery, Home shrinks
// to the basics (M15). A first visit after a gap of 7 days says "Good to
// see you." (experience rule 18); the first day back from a Recovery says
// "Welcome back." (M15). Data that doesn't exist yet (coach notes,
// coaching sessions, agreements) shows nothing; the check-in (Phase 5)
// shows its line while due.

const emptyTodo = (week) => ({ text: '', strategyId: null, impact: 2, week });
const MINUTE_MS = 60000;

// The help list (M2 HELP): situations in plain words, each naming its tool.
const HELP = [
  { situation: 'I’m under pressure', tool: 'Pressure plan', key: 'pp', to: '/pressure-plan' },
  { situation: 'I’ve got a hard conversation coming up', tool: 'Give difficult feedback', key: 'fb', to: '/give-difficult-feedback' },
  { situation: 'I’m stuck on a decision', tool: 'Get unstuck', key: 'grow', to: '/get-unstuck' },
  { situation: 'I want a meeting to go well', tool: 'Meeting planner', key: 'meet', to: '/plan-meeting' },
  { situation: 'I need a moment to reset', tool: 'Breathe', key: 'breathe', to: '/breathe' },
];

/** The clock, once a minute, so the suggestion changes through the day while Home is open. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), MINUTE_MS);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** A list of keys kept on this device (Not tonight, Not now). */
function useDeviceList(userId, name) {
  const key = userId ? deviceKey('home', userId, name) : null;
  const [list, setList] = useState(() => (key ? readJson(key) || [] : []));
  const add = (value) => {
    const next = [...list.filter((v) => v !== value), value].slice(-14);
    setList(next);
    if (key) writeJson(key, next);
  };
  return [list, add];
}

/** What needs you's label with its count: "What needs you · 2", which screen readers hear as "What needs you, 2"
 *  (follow-up 8, item 1, as the coach's needsYouLabel); plain "What needs you" when nothing waits. */
// "What needs you · 2" drawn, "What needs you, 2" heard (follow-up 8). The dot is drawn by CSS (`.home-count-dot`,
// with empty alternative text), so the page's own text reads "What needs you, 2", never "What needs you · , 2" (C5-3:
// the dot and the screen readers' comma were both in the text a copy or a reader of the page takes).
// Whether Home's columns are stacked: home.css's B442 rules (the viewport under 1024px, or the columns' container under
// 924px, blocks.css's container query). Measured, so the page's order can follow what's drawn (B508).
const STACK_VIEWPORT = 1024;
const STACK_CONTAINER = 924;
function useStackedCols() {
  const ref = useRef(null);
  const guess = () => typeof window !== 'undefined' && window.innerWidth < STACK_VIEWPORT;
  const [stacked, setStacked] = useState(guess);
  useEffect(() => {
    const box = ref.current?.parentElement;
    const measure = () => {
      // The container query reads the content box (inline-size), so the padding is taken off.
      const cs = box ? getComputedStyle(box) : null;
      const w = box ? box.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0) : Infinity;
      setStacked(window.innerWidth < STACK_VIEWPORT || (w > 0 && w < STACK_CONTAINER));
    };
    measure();
    window.addEventListener('resize', measure);
    const seen = typeof ResizeObserver !== 'undefined' && box ? new ResizeObserver(measure) : null;
    seen?.observe(box);
    return () => { window.removeEventListener('resize', measure); seen?.disconnect(); };
  }, []);
  return [ref, stacked];
}

function needsLabel(n) {
  if (!n) return HOME.needsLabel;
  return <>{HOME.needsLabel}<span className="home-count-dot" aria-hidden="true" /><span className="ds-sr">, </span>{n}</>;
}

export default function Home() {
  const { user } = useContext(AuthContext);
  const userId = user?.id;
  // B429: Home's day is worked out only once the person's saved zone is known (the saved zone wins over the device's;
  // its device copy at once, else one read of the settings row), and follows it if it changes.
  const zoneReady = useDayZoneReady(userId);
  if (!zoneReady) {
    return (
      <div className="ui-root">
        <DesignHeader />
        <div className="home-page"><Loading label="Loading your day" className="ds-loading--page" /></div>
      </div>
    );
  }
  return <HomeOn user={user} userId={userId} />;
}

function HomeOn({ user, userId }) {
  const now = useNow();
  const today = localToday(undefined, now);
  const sprint = useSprintPage(userId);
  const day = useCachedLoad({ userId, name: `home-day:${today}`, load: () => loadHomeDay(userId, today), deps: [today] });
  const view = useMemo(() => (sprint.data ? sprintPageView(sprint.data, { today }) : null), [sprint.data, today]);

  // A brand-new client whose coach hasn't set anything up yet (polish 1): the welcome alone, and
  // the menu shows Home and My Account only (src/lib/clientPreparing.js).
  const prep = useClientPreparing(userId);

  let body;
  if (prep.preparing) {
    body = <Preparing firstName={sprint.data?.firstName || prep.firstName || ''} coachName={prep.coachName} />;
  } else if ((!sprint.data && sprint.loading) || (!day.data && day.loading)) {
    body = <Loading label="Loading your day" className="ds-loading--page" />;
  } else if (!sprint.data || !day.data) {
    // Nothing on the device yet and no connection: the plain Home still helps.
    body = <TodayBody userId={userId} user={user} now={now} today={today} sprint={{ data: { recoveries: [] }, setData: () => {} }} view={null} day={{}} />;
  } else {
    body = <TodayBody userId={userId} user={user} now={now} today={today} sprint={sprint} view={view} day={day.data} setDay={day.setData} />;
  }

  return (
    <div className="ui-root">
      <DesignHeader />
      <div className="home-page">
        <EmailVerificationBanner />
        {body}
      </div>
    </div>
  );
}

function TodayBody({ userId, user, now, today, sprint, view, day, setDay = () => {} }) {
  // Tools someone can't use carry their plan's tag and open the plan pop-up; the plan we put forward (follow-up 11c).
  const { lockedTool, offer, recommended } = usePlanOffer();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const startChat = useStartChat();
  // The older plan's Mission and the earlier versions (follow-up 14, item 4), each its own cached read.
  const { mission: oldMission } = useContext(MissionContext) || {};
  const earlierLoad = usePlanVersions(userId);
  // The suggestion's times on the person's own clock (their travel zone, else their saved zone), never the device's:
  // a laptop in another zone moves nothing until they say so (NEXT.md 9 Dec 17:22, item 12; ZoneAsk.jsx).
  const clock = appDayClock(now) || { hour: now.getHours(), minute: now.getMinutes() };
  const { hour, minute } = clock;
  const d = sprint.data || {};
  const actions = useSprintActions({ userId, data: d, setData: sprint.setData, view, today });
  const [helpOpen, setHelpOpen] = useState(false);
  const [systemOpen, setSystemOpen] = useState(false);
  const [panel, setPanel] = useState(null); // 'todo'
  const [todoForm, setTodoForm] = useState(() => emptyTodo(null));
  const [notTonight, addNotTonight] = useDeviceList(userId, 'wind-down-not-tonight');
  const [notNow, addNotNow] = useDeviceList(userId, 'quiet-not-now');
  // Something new from their coach (an invite, a request, cover, a recap): one quiet line to the Coaching page.
  const coachingNew = useCoachingNews(userId, { today, now });
  // A coaching agreement waiting to be signed (Phase 6b run 1, M13 A1): one row until it's signed.
  const agreementWaiting = useAgreementWaiting(userId);
  // A peak moment's Not now (M18): "We’ll ask again tomorrow.", so it is kept with today's date.
  const [peakNotNow, addPeakNotNow] = useDeviceList(userId, 'peak-not-now');
  const peak = usePeakMoments(userId);
  // The Travel plan (M21): its offer a week before a peak moment in another
  // time zone, and today's steps during the trip, ticked privately.
  const travel = useTravelPlans(userId, peak.moments);
  const travelDay = useMemo(() => travelToday(travel.plans, peak.moments, today), [travel.plans, peak.moments, today]);
  // One trip at a time, the nearest not yet taken or stopped (each is offered once).
  const offerPrefs = offersFrom(usePreferences(userId));
  const tripOffer = useMemo(() => travelOffers(peak.moments, travel.plans, today, deviceZone())
    .find((o) => { const st = cleanOffer(offerPrefs[o.key]); return !st.never && !st.taken; }) || null, [peak.moments, travel.plans, today, offerPrefs]);
  const tripOfferState = useOffer(tripOffer?.key || 'travel-offer:none', { blocked: !tripOffer });
  const logRef = useRef(null);
  // The Hardware and Software check-in's line while it's due (Phase 5),
  // from the check-in's own copy on the device, which it updates when
  // finished, so the line goes at once, offline too.
  const checkins = useCachedLoad({ userId, name: 'checkins', load: () => loadCheckins(userId) });

  // Choices made and wind-downs finished on another device, once migration
  // 039 has run (nothing until then): read quietly, shown when they differ.
  const [fresh, setFresh] = useState(0);
  useEffect(() => {
    let live = true;
    const bump = (changed) => { if (live && changed) setFresh((n) => n + 1); };
    refreshDayChoices(userId, today).then(bump);
    refreshWindDown(userId, { since: addDayKey(today, -1) }).then(bump);
    return () => { live = false; };
  }, [userId, today]);
  // Any change to the device's copy of the day's choices redraws the list, whichever refresh read it (a mount that has
  // since gone included): another device's habits, order and most important show (Stage D, F1).
  useEffect(() => subscribeDayChoices(() => setFresh((n) => n + 1)), []);

  // "Not tonight" tapped on another device (Tim, 10 Nov): the evenings are
  // in the account's page settings, read when Home opens and each time it
  // comes back to the screen (at most every half a minute after the first).
  const awayNights = notTonightNights(usePreferences(userId)?.[NOT_TONIGHT_PREF]);
  useEffect(() => {
    if (!userId) return undefined;
    refreshPins(userId, { force: true });
    const onShow = () => { if (document.visibilityState === 'visible') refreshPins(userId); };
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', onShow);
    return () => {
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('focus', onShow);
    };
  }, [userId]);
  const notTonightHere = (night) => {
    addNotTonight(night); // gone at once on this device, offline too
    // Kept on this device either way; sent when the connection is back.
    updatePreference(userId, NOT_TONIGHT_PREF, (saved) => withNotTonight(saved, night)).catch(() => null);
  };

  const recovery = openRecovery(d.recoveries || []);
  const coach = day.coach?.firstName || null;
  // The monthly review waits for a month to review (B67, cycle 5): a month after the plan was made, or after the
  // account's first day while there's no plan.
  const sinceStamp = day.plan?.createdAt || d.plan?.created_at || user?.created_at || null;
  const since = sinceStamp ? getLocalDateKey(parseDbTimestamp(sinceStamp)) : null;
  // An account made before go-live is an existing client, never asked for a "first" check-in (NEXT.md 8 Dec 19:24 §4).
  const existing = madeBeforeGoLive(user?.created_at) === true;
  const checkin = checkins.data ? checkinPrompt({ hasCoach: Boolean(coach), coachName: coach, checkins: checkins.data, today, since, existing }) : null;
  // Someone with a Mission from before (the older plan's, or the newest earlier version's after 084) has one: Home never
  // asks for it again or shows My Mission as Next (follow-up 14, item 4).
  const earlierMission = earlierRows(earlierLoad.data?.earlier)[0]?.mission || '';
  const missionNow = day.plan?.mission || oldMission || earlierMission || '';
  const steps = planSteps({
    mission: missionNow,
    objectives: day.objectives || 0,
    strategies: (day.strategies || []).length,
    sprint: (day.lastSprintNumber || 0) > 0,
  });
  const person = homePerson({ sprintView: view, recovery, steps });
  const running = view?.state === 'running';
  // A sprint not started yet still takes a to-do from Home, for week 1 by default (B107, cycle 5).
  const canAdd = running || view?.state === 'future';
  const addWeek = running ? view.current : view?.addWeek ?? null;
  // What's been done today, from the database or, sooner, from Daily plan's
  // and Daily review's own copies on this device (finished a moment ago,
  // offline too).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const local = useMemo(() => ({
    plan: readCache(userId, `day-plan:${today}`)?.v?.dayPlan || null,
    review: readCache(userId, `day-review:${today}`)?.v?.dayReview || null,
  }), [userId, today, location.key]);
  const dayPlanned = day.dayPlan?.status === 'finished' || local.plan?.status === 'finished';
  const localReviewed = local.review?.status === 'finished';
  const reviewed = day.dayReview?.status === 'finished' || localReviewed;
  const state = dayState({ hour, dayPlanned, reviewed, yesterday: day.yesterday || {} });
  const tomorrowList = reviewed
    ? (localReviewed ? local.review.tomorrow : day.dayReview?.tomorrow)
    : day.yesterday?.tomorrow;

  const peakCard = peakHomeCard(peak.moments, peak.reviews, today, peakNotNow.filter((k) => k.startsWith(`${today}|`)).map((k) => k.slice(today.length + 1)));
  // Paid plans (paid-plans-and-legal.md, Part 1): a card that didn't go through gets one calm line while the 7 days run;
  // someone on Free is offered what Free has (the daily plan and review), never a plan they can't open yet.
  const plan = usePortalLevel(GATING_ON ? userId : null);
  const planGrace = graceLines(plan, plan.own?.graceUntil ? getLocalDateKey(parseDbTimestamp(plan.own.graceUntil)) : null);
  const onFree = GATING_ON && plan.known && plan.level === 'free';
  const suggestionInput = {
    onFree,
    peak: peakCard,
    onBreak: Boolean(peakOnBreak(peak.moments, today)),
    today,
    hour,
    minute,
    person,
    sprintView: view,
    hasCoach: Boolean(coach),
    dayPlanned,
    reviewed,
    yesterday: day.yesterday,
    // Not tonight, or used tonight (Sleep wind down's own record of the night).
    windDown: { dismissed: [...notTonight, ...awayNights, ...finishedNights(userId)] },
    recovery,
    nextSprint: (day.lastSprintNumber || 0) + 1,
    firstCheckin: checkin?.first ? checkin : null,
    existing,
    // Anything timed takes its turn on the one card (Tim, 5 Nov).
    checkin: person !== 'new' ? checkin : null,
    tomorrow: tomorrowList,
    reviewTo: reviewed ? '/daily-review' : `/daily-review/${addDayKey(today, -1)}`,
    // Earlier versions and no current plan: "Start from my last plan" in place of Build my plan (follow-up 14, item 4).
    fromLast: !day.plan && earlierRows(earlierLoad.data?.earlier).length > 0,
  };
  const suggested = homeSuggestion(suggestionInput);
  // Someone on Free with a sprint or plan from before (a lapsed plan, a coaching client whose agreement leaves the portal
  // out) is never sent to a tool their plan doesn't have: the suggestion falls back to what Free has (the
  // functionality tester).
  const card = onFree && suggested?.action?.to && lockedAt(suggested.action.to, plan)
    ? homeSuggestion({ ...suggestionInput, person: 'new', hasCoach: false })
    : suggested;
  const joined = user?.created_at ? Math.floor((now - parseDbTimestamp(user.created_at)) / 86400000) : 0;
  const quiet = quietLines({ person, hasCoach: Boolean(coach), mission: missionNow, joinedDaysAgo: joined, dismissed: notNow, coaching: coachingNew });

  // Coming back: the first day back from a Recovery (M15), or the first
  // visit after a gap of 7 days with nothing logged, planned or reviewed.
  const welcomeBack = person !== 'recovery' && Boolean(backToday(d.recoveries || [], today));
  const comingBack = !welcomeBack && person !== 'new' && isComingBack(lastActiveBefore(day.lastActive || [], today), today);
  const firstName = d.firstName || '';
  const named = (words) => (firstName ? `${words}, ${firstName}` : words);
  // The day's done (Tim, 5 Nov): "Your day's done, Sam." at any time of day.
  const dayDone = state === 'reviewed' && person !== 'recovery' && person !== 'new';
  const title = welcomeBack ? named('Welcome back') : comingBack ? named('Good to see you') : dayDone ? named('Your day’s done') : named(homeGreetingAt(now));

  // Today's to-dos: the day's picks from Daily plan, highest priority first
  // (the habits and order as kept on the device; dayPlanHabits.js).
  // Read again when another device's choices arrive (fresh).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const choices = useMemo(() => readDayChoices(userId, today), [userId, today, fresh]);
  const { picks, top } = dayPicks(day.dayTodos || [], choices);
  // Shown once the day is planned, or as soon as a to-do joins today some other way (Quick Add under Today; Q5).
  const items = running && (dayPlanned || (day.dayTodos || []).length > 0) ? todayItems({ picks, top, sprintView: view, todos: [...(d.todos || []), ...(d.backlogTodos || [])], strategies: d.strategies || [] }) : [];
  const { daily, weekly } = splitHabits(d, view);
  // A to-do filed on today with no sprint and no week (a tool's step, often with no Strategy; B300, NEXT.md 10 Dec 02:22
  // answer 6f) shows under Today's to-dos whether or not a sprint runs, once (not again when the Daily plan picked it).
  const plannedToday = backlogForToday(d, today).filter((x) => !items.some((i) => i.id === x.id) && (!running || datedOffSprint(x.row, d.todoMoves)));

  // Carry on: half-finished tools on this device, except the one suggested now.
  const carry = useMemo(
    () => carryOnItems(userId, {
      today,
      yesterday: addDayKey(today, -1),
      exclude: card?.action?.to ? [card.action.to] : [],
      finished: [
        dayPlanned ? 'plan-my-day' : null,
        reviewed ? `review-my-day:${today}` : null,
        day.yesterday?.reviewed ? `review-my-day:${addDayKey(today, -1)}` : null,
      ].filter(Boolean),
    }),
    // Read again when the moment changes or Home is opened again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, today, card?.key, location.key, dayPlanned, reviewed, day.yesterday?.reviewed],
  );

  // Add to-do: the sprint page's own panel and save (one way to save), with its draft.
  const { clear: clearTodoDraft } = useDraft({
    userId,
    name: `home-todo:${view?.sprintId || 'none'}`,
    value: panel === 'todo' ? todoForm : null,
    ready: running,
    onRestore: (x) => { if (x?.text) { setTodoForm(x); setPanel('todo'); } },
  });
  const addTodo = async (form, opts) => {
    setPanel(null);
    setTodoForm(emptyTodo(view.current));
    clearTodoDraft();
    if (!(await actions.addTodo(form, opts))) {
      setTodoForm(form);
      setPanel('todo');
    }
  };

  const jumpToLog = () => {
    logRef.current?.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    logRef.current?.querySelector('h3')?.focus({ preventScroll: true });
  };
  // The menu's Log today (/welcome#log-today) lands on Log today, once it shows.
  const logShown = showsLogToday(view, person);
  useEffect(() => {
    if (location.hash !== '#log-today' || !logShown || !logRef.current) return undefined;
    const frame = requestAnimationFrame(() => {
      jumpToLog();
      navigate(`${location.pathname}${location.search}`, { replace: true, state: location.state });
    });
    return () => cancelAnimationFrame(frame);
    // jumpToLog only reads the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.hash, location.key, logShown]);
  // Log today with no sprint running: say so, rather than land nowhere.
  useEffect(() => {
    if (location.hash !== '#log-today' || logShown || !view) return;
    toast.show(running ? 'This sprint has no habits to log.' : 'Log today opens once a Performance Sprint is running.');
    navigate(`${location.pathname}${location.search}`, { replace: true, state: location.state });
    // Once per arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.hash, location.key, logShown, view]);

  // Home's links come back to Home when the tool ends (Set my day, Close my day).
  // A second quick tap goes to the page the first already opened (break-it tester, 3 Nov).
  const go = (to) => navigate(to, { replace: alreadyOn(to), state: { from: '/welcome' } });
  const cardAction = card?.action ? { label: card.action.label, oneLine: card.action.oneLine === true, onClick: () => (card.action.jump ? jumpToLog() : go(card.action.to)) } : null;
  const cardLink = card?.notTonight
    ? { label: 'Not tonight', onClick: () => { notTonightHere(card.notTonight); toast.show('You can wind down tomorrow evening.'); } }
    : card?.notNow ? { label: 'Not now', onClick: () => { addPeakNotNow(`${today}|${card.notNow}`); toast.show('We’ll ask again tomorrow.'); } }
    : card?.link ? { label: card.link.label, onClick: () => go(card.link.to) } : null;

  const zone = deviceZone();
  const strategies = (d.strategies || []).map((s) => ({ value: s.id, label: s.name }));
  const hasPlan = person !== 'new';

  // What needs you and Upcoming (Polish 1, example-pages-25nov.html): what's waiting on the
  // person, and what's coming, from the reads the portal already makes (each from the device's
  // copy first).
  const coached = Boolean(coach);
  const sessions = useCachedLoad({ userId: coached ? userId : null, name: 'home-sessions', load: () => loadMySessions() });
  const coming = useMemo(() => comingSessions(sessions.data?.data, now), [sessions.data, now]);
  const money = useAgreements(userId);
  const invoice = showsBilling(money.data) ? nextInvoice(money.data.invoices) : null;
  // A session's prep, from the Coaching page's own copy on the device (read again when its news changes).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const prepWritten = useMemo(() => Boolean(readCache(userId, 'coaching')?.v?.prep?.body), [userId, coachingNew, location.key]);
  // Draft 6: "How did your conversation go?" from the day after a planned difficult conversation (the Friday pack, part 4).
  const conversations = useCachedLoad({ userId, name: `home-conversations:${today}`, load: () => loadRecentConversations(userId, today, addDayKeys(today, -8)), deps: [today] });
  const conversation = useMemo(() => howDueFrom(conversations.data, today, addDayKeys), [conversations.data, today]);
  const debriefWeek = running && view?.debrief ? view.calendar?.weeks?.[view.debrief.week - 1] : null;
  const debriefWindow = debriefWeek ? m0DebriefWindow(debriefWeek, today) : null;
  const debriefNeed = running && view?.debrief && card?.key !== 'debrief' && person !== 'recovery'
    ? { closesOn: debriefWindow?.closesOn || null } : null;
  const needs = homeNeeds({
    conversation,
    // A peak moment's review after is always reachable here, not only as the one suggestion (B91, cycle 5).
    peakReviews: peakReviewNeeds(peak.moments, peak.reviews, today, card?.peak ? card.key : null).filter((r) => !(onFree && lockedAt(r.to, plan))),
    agreement: agreementWaiting ? { id: agreementWaiting.id, sentDay: agreementWaiting.sentAt ? getLocalDateKey(parseDbTimestamp(agreementWaiting.sentAt)) : null } : null,
    invoice,
    checkin: person !== 'new' || checkin?.first ? checkin : null,
    // The open debrief, unless it is already the one suggestion (C7-T2).
    debrief: debriefNeed,
    sessions: coming,
    prepWritten,
    news: coachingNew,
    today,
    zone,
    now,
  });
  // Peak moments and travel plans' flights too, "Today: …" on the day (B205, cycle 24).
  const upcoming = homeUpcoming({ sessions: coming, sprint: running ? { name: view.name, endsOn: view.dates?.end } : null, peakMoments: peak.moments, travelPlans: travel.plans, today, zone, now });

  // Quick Add for Today (rule 10): the name first; the Strategy and the week once something is typed.
  const [quickNeeds, setQuickNeeds] = useState(false);
  const todayPlan = useRef(null); // today's day_plans row, once a Quick Add has joined it
  const quickBusy = useRef(false); // one to-do per press, Enter or a double click (FK3)
  const quickAdd = async () => {
    if (quickBusy.current) return;
    const form = { ...todoForm, week: todoForm.week ?? addWeek };
    // The Strategy is optional (B378 follow-on (c), NEXT.md 10 Dec 02:22 answer 6c): only the words are needed.
    if (!form.text.trim()) { setQuickNeeds(true); return; }
    setQuickNeeds(false);
    quickBusy.current = true;
    try { await quickAddNow(form); } finally { quickBusy.current = false; }
  };
  const quickAddNow = async (form) => {
    // Under Today, this week's to-do joins today as well (the functionality tester, Q5), through the Daily plan's saves.
    await addTodo(form, { onToday: {
      date: today,
      planId: day.dayPlan?.id || null,
      dayTodos: day.dayTodos || [],
      onDay: (planId, dayTodos) => { todayPlan.current = planId; setDay((x) => ({ ...(x || {}), dayPlan: x?.dayPlan?.id ? x.dayPlan : { ...(x?.dayPlan || {}), id: planId, local_date: today, status: x?.dayPlan?.status || 'draft' }, dayTodos })); },
      undo: (id) => {
        const planId = todayPlan.current;
        setDay((x) => ({ ...(x || {}), dayTodos: (x?.dayTodos || []).filter((t) => t.todo_id !== id) }));
        if (planId) saveOrQueue(userId, { table: 'day_plan_todos', kind: 'delete', match: { day_plan_id: planId, todo_id: id, user_id: userId } }).catch(() => {});
      },
    } });
  };
  const quickOpen = panel === 'todo';
  const openQuick = () => {
    if (quickOpen) { setPanel(null); return; }
    setTodoForm((f) => (f.text ? f : emptyTodo(view.current)));
    setQuickNeeds(false);
    setPanel('todo');
  };

  // The one main button is the suggestion for now (homeSuggestion); its second way out, if any, sits beside it.
  // My Mission's line under the title on a laptop (walk item 5, 27 Nov), opening the plan at My Mission.
  const missionLine = useMissionLine();
  const opening = (
    <PageOpening
      label={dayTitle(today)}
      title={title}
      mission={missionLine}
      // No line under the title (follow-up 8, item 1; Tim, 3 Dec 14:57): "Two things need you today" repeated What needs
      // you, whose label now carries the count, as the coach's Today does (follow-up 7, part 3).
      action={(cardAction || (cardLink && card?.action)) ? (
        <div className="home-act">
          {/* B469: a peak moment's button names it ("Review “World Rowing Cup regatta final”"): one line ending in "…" where
              it won't fit, the whole name kept for screen readers and on hover. */}
          {cardAction && (cardAction.oneLine
            ? <Button variant="primary" className="home-act-one" aria-label={cardAction.label} title={cardAction.label} onClick={cardAction.onClick}><span className="home-act-words">{cardAction.label}</span></Button>
            : <Button variant="primary" onClick={cardAction.onClick}>{cardAction.label}</Button>)}
          {cardAction && cardLink && <MoreLink bare onClick={cardLink.onClick}>{cardLink.label}</MoreLink>}
        </div>
      ) : null}
    />
  );

  // B508 (WCAG 2.4.3): where the columns stack (home.css B442), the cards are in the page in the order they're drawn,
  // Today first, then What needs you and Upcoming, then Log today, so focus and a screen reader follow the eye; the
  // two columns keep their own order (left, then right). The look is the CSS's, unchanged.
  const [colsRef, stacked] = useStackedCols();
  const needsCard = (
    <Card label={needsLabel(needs.length)} link={{ children: HOME.needsAll, onClick: () => go('/coaching') }} className="home-needs">
      {needs.length
        ? needs.map((n) => <Row key={n.key} name={n.name} value={n.value} onClick={() => (n.href ? window.open(n.href, '_blank', 'noopener') : go(n.to))} />)
        : <Empty>{HOME.needsNone}</Empty>}
    </Card>
  );
  const upcomingCard = (
    <Card label={HOME.upcomingLabel} link={coached ? { children: HOME.upcomingAll, onClick: () => go('/coaching') } : undefined} className="home-upcoming">
      {upcoming.length
        ? upcoming.map((u) => <Row key={u.key} name={u.name} value={u.value} />)
        : <Empty>{HOME.upcomingNone}</Empty>}
    </Card>
  );

  // With no plan too (cycle 6, NEXT.md 8 Dec 08:35 answer 4: the Daily plan and Daily review are Basic tools for
  // everyone): its Daily plan and Daily review rows, and the day's own to-dos.
  const todayCard = person !== 'recovery' ? (
    <Card
      label={HOME.todayLabel}
      className="home-today"
      add={canAdd ? <AddLink label="Add a to-do" onClick={openQuick} expanded={quickOpen} controls="home-quick-add" /> : undefined}
      quickAdd={canAdd ? (
        <QuickAdd id="home-quick-add" open={quickOpen} onClose={() => setPanel(null)} onAdd={quickAdd} label={HOME.addLabel}>
          <input
            className="ds-qa-box"
            value={todoForm.text}
            placeholder="What do you need to do?"
            aria-label="What needs doing?"
            autoComplete="off"
            enterKeyHint="done"
            autoFocus
            onChange={(e) => setTodoForm((f) => ({ ...f, text: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); quickAdd(); }
              if (e.key === 'Escape') { e.preventDefault(); setPanel(null); }
            }}
          />
          {quickNeeds && !todoForm.text.trim() && <div className="ds-panel-needs"><ErrorMessage>{TODO_NEEDS.text}</ErrorMessage></div>}
          {(todoForm.text.trim() || quickNeeds) && (
            <div className="home-qa-more">
              {/* The box and its mistake line are one item, so the line sits straight under the box (Stage E UI tester, 6). */}
              <div>
                <Dropdown label={COMMIT_STRATEGY_OPTIONAL} options={strategyChoices(strategies)} value={todoForm.strategyId} onChange={(strategyId) => setTodoForm((f) => ({ ...f, strategyId }))} placeholder="Choose a Strategy" />
              </div>
              <Dropdown label="Which week?" options={view.weekOptions} value={todoForm.week ?? addWeek} onChange={(week) => setTodoForm((f) => ({ ...f, week }))} />
            </div>
          )}
        </QuickAdd>
      ) : null}
    >
      {running && dayPlanned && <DayFocus way={day.dayPlan?.way_of_being || ''} strategies={dayStrategyNames(day.dayStrategies || [], d.strategies || [])} />}
      {/* Two taps from Home, always (experience rule 21). Planning after reviewing isn't offered for the
          same day, and the done card has "Edit my review" (Tim, 5 Nov). */}
      {!dayDone && <Row name="Daily plan" value={dayPlanned ? 'Done' : TIMES.planMyDay} onClick={() => go('/daily-plan')} />}
      {card?.key !== 'done' && <Row name="Daily review" value={reviewed ? 'Done' : hour < EVENING_FROM ? 'This evening' : TIMES.reviewMyDay} onClick={() => go('/daily-review')} />}
      {(items.length > 0 || plannedToday.length > 0) && (
        <TodoList label="Today’s to-dos" className="home-todos">
          {items.map((x) => (x.kind === 'todo' ? (
            <TodoRow
              key={x.key}
              text={x.text}
              strategyName={x.strategyName}
              important={x.top}
              tags={x.time ? [clockText(x.time)] : undefined}
              done={x.done}
              onToggle={(done) => actions.toggleTodo(x.row, done)}
            />
          ) : (
            <TodoRow
              key={x.key}
              text={x.text}
              strategyName={x.strategyName}
              important={x.top}
              tags={[x.line]}
              done={x.done}
              plain={x.habit.measure !== 'yes_no_weekly'}
              onToggle={(done) => actions.tickWeekly(x.habit, done)}
            />
          )))}
          {/* A to-do planned for today with no week (Build your plan's first step before its sprint starts, B68; a
              tool's step on its day, B300) is done from here too. */}
          {plannedToday.map((x) => (
            <TodoRow key={x.id} text={x.text} strategyName={x.strategyName} tags={x.time ? [clockText(x.time)] : undefined} done={x.done} onToggle={(done) => actions.toggleTodo(x.row, done)} />
          ))}
        </TodoList>
      )}
    </Card>
  ) : null;

  // B507 (NEXT.md 10 Dec 22:22 answer 2, as B499): no "Log today" card until the sprint has a habit to log; the
  // empty card's "This sprint has no habits to log." was a card with nothing to do (`showsLogToday`).
  const logCard = showsLogToday(view, person) ? (
    <section ref={logRef} id="log-today" className="ds-card sprint-anchor home-log" aria-labelledby="home-log-title">
      <div className="ds-card-head">
        <h2 className="ds-label" id="home-log-title" tabIndex={-1}>{HOME.logLabel}</h2>
        <span className="home-log-right">
          <SaveStatus state={actions.save} />
          <MoreLink small onClick={() => go('/performance-sprint')}>{HOME.logLink}</MoreLink>
        </span>
      </div>
      {!view.todayIsWorking && (
        <div className="sprint-dayoff">
          <p>Today is a day off, so nothing is expected.</p>
          <p>You can still log anything you did.</p>
        </div>
      )}
      {daily.map((h) => (
        <DayRow key={h.id} quiet habit={h} view={view} typed={actions.typed} onLog={actions.putLog} onType={actions.typeNumber} onLeave={actions.leaveNumber} onTick={actions.tickWeekly} />
      ))}
      {weekly.length > 0 && (
        <div className="home-fold">
          <Collapsible
            summary={(
              <span className="home-fold-head">
                <span className="home-fold-title">This week</span>
                <span className="home-fold-line">{weeklyFoldLine(weekly)}</span>
              </span>
            )}
          >
            {/* The weekly habits' sentence, once the Daily review's Log today stopped showing for weekly-only sprints
                (cycle 6, NEXT.md 8 Dec 08:35 answer 4): here, never a screen of its own. */}
            {weeklySentence(weekly) && <p className="home-fold-sentence">{weeklySentence(weekly)}</p>}
            <div className="sprint-habits">
              {weekly.map((h) => (
                <WeekRow key={h.id} habit={h} view={view} typed={actions.typed} onLog={actions.putLog} onType={actions.typeNumber} onLeave={actions.leaveNumber} onTick={actions.tickWeekly} onMore={() => go('/performance-sprint')} />
              ))}
            </div>
          </Collapsible>
        </div>
      )}
      {view.soFar && (
        // Never a bare 0% (rule 16; Tim's walk, item 9): before anything counts this week, the sentence.
        <Row name="Performance score this week" value={view.soFar.value ? `${view.soFar.value}%${view.usualLine.ready ? `, usually ${view.usualLine.figure}` : ''}` : 'Your score starts with your first log.'} onClick={() => go('/performance-sprint')} className="home-score" />
      )}
    </section>
  ) : null;

  return (
    <>
      {opening}
      {/* The search box at the top of Home (client-search.md: "A search box at the top of Home as well."). */}
      <SearchBox className="home-search" />
      {/* One quiet link, shown once, under the opening: the question the coach suggested (run 7). */}
      {person !== 'recovery' && <HomeOwnSuggestion userId={userId} />}
      <QuietLines
        items={[...(planGrace ? [{ key: 'plan-card', lines: planGrace, action: { label: 'See my plan', onClick: () => go('/my-account/plan') } }] : []), ...quiet.filter((q) => q.key !== 'coaching' && !(onFree && q.key === 'mission')).map((q) => ({
          key: q.key,
          lines: q.lines,
          action: { label: q.action.label, onClick: () => go(q.action.to) },
          time: q.time,
          onDismiss: q.dismissable ? () => { addNotNow(q.key); toast.show('We won’t ask again.'); } : undefined,
        }))]}
      />

      {tripOffer && tripOfferState.show && person !== 'recovery' && (
        <OfferRow
          className="home-offer"
          action={tripOffer.action}
          detail={TRAVEL_TIME}
          onTake={() => { tripOfferState.take(); go(`${TRAVEL_PATH}/new?moment=${encodeURIComponent(tripOffer.moment.id)}`); }}
          // Offered once (M21): Not now ends it for this trip.
          onNotNow={() => { tripOfferState.stop(); toast.show(OFFER_GONE); }}
        />
      )}
      {travelDay && travelDay.steps.length > 0 && (
        <TravelTodayCard
          line={travelDay.day.line}
          steps={travelDay.steps}
          ticks={ticksOn(travel.state, travelDay.plan.id, today)}
          keyOf={tickKey}
          onTick={(step, on) => { setTick(userId, travelDay.plan.id, today, tickKey(step), on).catch(() => null); }}
          onOpen={() => go(travelDay.view.short ? `${TRAVEL_PATH}/${travelDay.plan.id}` : `${TRAVEL_PATH}/${travelDay.plan.id}/day/${today}`)}
        />
      )}

      {/* The day's done: tomorrow's priorities, with Edit my review (Tim, 5 Nov). */}
      {card && !card.action && (card.list?.length || card.lines?.length) ? (
        <Card label={card.label || 'For now'} className="home-done">
          {(card.list || []).map((item, i) => <Row key={`${i}:${item}`} name={item} />)}
          {(card.lines || []).map((l) => <p key={l} className="home-card-line">{l}</p>)}
          {cardLink && <MoreLink onClick={cardLink.onClick}>{cardLink.label}</MoreLink>}
        </Card>
      ) : null}

      {/* Recovery leads with what's true today (Tim, 5 Nov, 11:09). */}
      {person === 'recovery' && recovery && <p className="home-line home-recovery-line">{RECOVERY_NUMBERS_LINE}</p>}
      {person === 'recovery' && recovery && <RecoveryBasics userId={userId} today={today} />}

      <div ref={colsRef} className="ds-cols ds-cols--needs-first home-cols">
        <div>
          {stacked ? [
            todayCard && <Fragment key="today">{todayCard}</Fragment>,
            <Fragment key="needs">{needsCard}</Fragment>,
            <Fragment key="upcoming">{upcomingCard}</Fragment>,
            logCard && <Fragment key="log">{logCard}</Fragment>,
          ] : [
            logCard && <Fragment key="log">{logCard}</Fragment>,
            todayCard && <Fragment key="today">{todayCard}</Fragment>,
          ]}
          {person === 'new' && onFree && (
            <Card label="Your plan" className="home-plan">
              {/* What the plan we put forward gives, in its value words (follow-up 11c, part 1; planWords.js). */}
              <p className="home-card-line">{valueLine(recommended)}</p>
              <div className="home-links">
                <MoreLink onClick={() => go('/my-account/plan')}>See plans</MoreLink>
              </div>
            </Card>
          )}
          {person === 'new' && !onFree && (
            <Card label="Your plan" className="home-plan">
              {/* Someone with a plan from before (the hotfix of 8 Dec) isn't told they'll build one in a first session. */}
              {/* Nor is an existing client (an account from before go-live, NEXT.md 8 Dec 19:24 §4): their coaching is under way. */}
              {coach && !suggestionInput.fromLast && !suggestionInput.existing && <p className="home-card-line">You’ll build your plan with your coach in your first session.</p>}
              <PlanSteps steps={steps} />
              {/* M2: Start on my own (coaching clients), then How the system fits together. */}
              <div className="home-links">
                {coach && (suggestionInput.fromLast
                  ? (
                    <>
                      <Button variant="text" onClick={() => go(FROM_LAST_ADDRESS)}>{START_FROM_LAST}</Button>
                      {/* Never the only way in (NEXT.md 8 Dec 00:07). */}
                      <Button variant="text" onClick={() => go('/performance-plan/build')}>{START_BLANK}</Button>
                    </>
                  )
                  // An existing client's main button is already Build my plan, so the same action isn't offered twice.
                  : !suggestionInput.existing && <Button variant="text" onClick={() => go('/performance-plan/build')}>Start on my own</Button>)}
                <SystemLink onClick={() => setSystemOpen(true)} />
              </div>
            </Card>
          )}
          <CarryOnList
            items={carry.map((x) => ({ key: x.key, title: x.title, date: carryOnWhen(x.at, today), onClick: () => go(x.to) }))}
          />
          <div className="home-help">
            <MoreLink onClick={() => setHelpOpen(true)}>Get help with something</MoreLink>
          </div>
        </div>
        <div>
          {!stacked && needsCard}
          {!stacked && upcomingCard}
        </div>
      </div>

      <HelpList
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        // A tool someone can't use carries its plan's tag and opens the plan pop-up, not the tool (follow-up 11c).
        items={HELP.map((h) => { const locked = lockedTool(h.key); return { ...h, tag: locked?.tag || null, label: locked ? `${h.situation}: ${locked.label}` : null, onClick: () => { setHelpOpen(false); if (locked) offer(h.key); else go(h.to); } }; })}
        coach={startChat ? coach : null}
        onChat={() => { setHelpOpen(false); startChat?.(); }}
      />
      {person === 'new' && <PerformanceSystem open={systemOpen} onClose={() => setSystemOpen(false)} />}
    </>
  );
}

/** Recovery on Home (M15): the recovery day's basics, all optional. */
function RecoveryBasics({ userId, today }) {
  const loaded = useRecoveryPage(userId);
  const view = useMemo(() => (loaded.data ? recoveryView(loaded.data, { today }) : null), [loaded.data, today]);
  if (!view || view.state !== 'open' || view.due) return null;
  return (
    <div className="home-recovery">
      <RecoveryDay recovery={{ ...loaded, view, today, userId }} />
    </div>
  );
}

import { pickableClients } from '../../lib/coach/pickableClients';
import { lazy, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FindOnArrival } from '../../components/search/ClientSearch';
import PartnerApp from './PartnerApp';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { Button, ErrorMessage, Loading, PageOpening, setPanelsRise, SlidePanel, useHidePhoneBar, useIsPhone, useToast } from '../../components/design';
import { useOnline } from '../../lib/connection';
import { useSignOut } from '../../components/SignOut';
import { useCoachRole } from '../../lib/coach/role';
import { supabase } from '../../lib/supabase';
import { fromTable, loadCoachScreen, noteRows, rowsOf, saveRow, saveRows, screenKindOf, sessionsOlder, useCoachCopyShown, useCoachLoad, useCoachPartial, useCoachScreenHas, useCoachSomethingToShow, useCoachStore } from '../../lib/coach/store';
import { CoachZoneAsk } from '../../components/ZoneQuestion';
import { loadAdminClients, loadCoaches } from '../../lib/coach/actions';
import { takeFinanceOpening } from '../../lib/coach/earlyScreen';
import { deviceCopyAvailable, readExtra, writeExtra } from '../../lib/coach/deviceCopy';
import { callForBar, dayWords, favouriteViews, nextCallBar } from '../../lib/coach/model';
import { BOARDS_ON, COACH_PAGES, coachFrameMenu, coachTitle, GUESTS_MOVED_TO, NETWORK_MOVED_TO, ownerRoute } from '../../lib/coach/navigation';
import PortalFrame, { MenuButton, useFrame } from '../../components/design/Frame';
import { testCalls } from '../../lib/coach/calls';
import { barCalls, coachZoneOf } from '../../lib/coach/calendar';
// Network's people are moved across before anything that points at one (a lead's Referred by): the module says so to the
// store as it loads, so it is loaded with the frame, whichever page opens first.
import '../../lib/coach/networkData';
import { clockOfInstant, dayOfInstant, deviceZone, isZone, setShownZone, todayIn } from '../../lib/time/index.js';
import { coachShownZone } from '../../lib/time/travelZone.js';
import { CoachPortalContext, InlineLink, TextLink, useCoachPortal, useGreyLines } from './parts';
import { CalSync } from './calSync';
import { CoachHiddenHelp } from './help';
import CoachPhoneBar from './PhoneBar';
import { eventTarget, eventTitle, inTitle, OPEN_BELL } from '../../lib/coach/events';
import { bellCount, callKey, callRemindersDue, inQuietHours, newsSince, reminderToast, toastFor } from '../../lib/coach/alerts';
import { whenWords as callWhen } from '../../lib/coach/day';
import { shownWithPending } from '../../lib/billing/settleByHand';
import { closeDue } from '../../lib/coach/closeEnd';
import './coach.css';

// Clarity Coach, the coach portal (Phase 6a runs 1 and 2; mock-up M11, seq
// 77). Open only to coach accounts: anyone else is sent to their own
// Home, and the database's rules decide what each coach reads whatever a
// page shows. This file is the frame every coach page sits in: the header
// (the bold crosshair menu button, one search box, the bell), the slim
// next-call bar's slot, the menu, the phone bar, search and the bell.

// Each page shows straight away once its part has loaded, never through Suspense: React holds back what a Suspense
// boundary reveals by up to 300 ms, which held a coach's first screen up (coach first screen run; App.jsx's page() does
// the same for the client pages). The page the address opens on is asked for as soon as this file arrives (below).
function part(load) {
  let Loaded = null;
  let asked = null;
  const get = () => {
    if (!asked) {
      asked = load().then((m) => { Loaded = m.default; return m; });
      asked.catch(() => { asked = null; });
    }
    return asked;
  };
  const Lazy = lazy(get);
  function Page(props) {
    // A page whose part is still on its way draws nothing until it arrives, then itself, never through Suspense: the
    // frame now often shows before the page's part is in, and Suspense held the page back a further 300 ms after it
    // came (tidy follow-up 4, part 1). A part that won't load is handed to Suspense (Lazy), which reloads as before.
    const [Ready, setReady] = useState(() => Loaded);
    useEffect(() => {
      if (Ready) return undefined;
      let live = true;
      get().then(() => { if (live) setReady(() => Loaded); }, () => { if (live) setReady(() => Lazy); });
      return () => { live = false; };
    }, [Ready]);
    return Ready ? <Ready {...props} /> : null;
  }
  Page.preload = get;
  return Page;
}

const Today = part(() => import('./Today'));
const Clients = part(() => import('./Clients'));
const ClientPage = part(() => import('./ClientPage'));
const PastClients = part(() => import('./PastClients'));
const GroupPage = part(() => import('./GroupPage'));
const WorkshopPage = part(() => import('./WorkshopPage'));
const OrganisationPage = part(() => import('./OrganisationPage'));
const Settings = part(() => import('./Settings'));
const Todos = part(() => import('./Todos'));
const Tools = part(() => import('./Tools'));
const ToolSaved = part(() => import('./toolSaves'));
const TodoListPage = part(() => import('./TodoListPage'));
const SessionPage = part(() => import('./SessionPage'));
const ClosePage = part(() => import('./ClosePage'));
const Calendar = part(() => import('./Calendar'));
const Leads = part(() => import('./Leads'));
const LeadReports = part(() => import('./LeadReports'));
const LeadPage = part(() => import('./LeadPage'));
const ColdLeads = part(() => import('./ColdLeads'));
const Automations = part(() => import('./Automations'));
const Boards = part(() => import('./Boards'));
const BoardPage = part(() => import('./BoardPage'));
const Network = part(() => import('./Network'));
const OpenForCalls = part(() => import('./OpenForCalls'));
const PollPage = part(() => import('./PollPage'));
const Finances = part(() => import('./Finances'));
// Agreements, quotes and invoicing (Phase 6b run 3): Group B's starting, building and sending, Group D's agreement page,
// hours log and organisations' invoicing.
const AgreementStart = part(() => import('./agreements/AgreementStart'));
const AgreementBuilder = part(() => import('./agreements/Builder'));
const AgreementClauses = part(() => import('./agreements/Clauses'));
const AgreementCheck = part(() => import('./agreements/CheckSend'));
const AgreementPreview = part(() => import('./agreements/Preview'));
const AgreementSign = part(() => import('./agreements/SignSend'));
const AgreementPage = part(() => import('./agreements/AgreementPage'));
const HoursLog = part(() => import('./agreements/HoursLog'));
const WhatToSay = part(() => import('./agreements/WhatToSay'));
const OrgBilling = part(() => import('./orgBilling/OrgBilling'));
const NewInvoice = part(() => import('./orgBilling/NewInvoice'));
const InvoicePage = part(() => import('./orgBilling/InvoicePage'));
// Polish 1, Stage C (M28 v6 "needs" and "sent"): Needs you as its own page, and Sent after an agreement goes.
const NeedsYouPage = part(() => import('./money/NeedsYouPage'));
const SentPage = part(() => import('./money/SentPage'));
const BriefPanel = lazy(() => import('./Brief').then((m) => ({ default: m.BriefPanel || m.default })));
// The menu and search (frameParts.jsx), and the automations and emails arriving (crmParts.jsx, the owner's): their own
// parts, asked for once the frame has drawn, so a first visit never waits for search's index, the CRM's code or
// Network's counts before the frame and its page show (tidy follow-up 4, part 1, item 1).
// A part that fails to arrive (offline, or a new version replacing the old files) never takes the page down: it is
// simply not drawn, and is asked for again when the connection is back or the part is wanted again (break-it tester,
// tidy follow-up 4: a menu chunk failing offline showed "This page hit a problem").
// A browser remembers a failed code download for the page's whole life, so asking again can't bring it: once one has
// failed, pressing what needs it reloads the page while online (the device keeps everything), never a crash.
const kept = {};
const failedParts = new Set();
export const laterPartFailed = (key) => failedParts.has(key);
function useLaterPart(key, load, want) {
  const [mod, setMod] = useState(() => kept[key] || null);
  useEffect(() => {
    if (mod || !want) return undefined;
    let live = true;
    const ask = () => load().then((m) => { kept[key] = m; failedParts.delete(key); if (live) setMod(m); }).catch(() => { failedParts.add(key); });
    ask();
    window.addEventListener('online', ask);
    return () => { live = false; window.removeEventListener('online', ask); };
  }, [key, load, mod, want]);
  return mod;
}
const frameParts = () => import('./frameParts');
/** The automations and emails arriving, once their part is here (never a crash if it can't come). */
function LaterCrm() {
  const m = useLaterPart('crm', crmParts, true);
  if (!m) return null;
  return <><m.AutomationWatch /><m.EmailSync /></>;
}
const crmParts = () => import('./crmParts');

/** True once the frame has drawn (a frame, then a turn), so what can wait is asked for only then. */
function useAfterFrame() {
  const [after, setAfter] = useState(false);
  useEffect(() => {
    let timer = null;
    const frame = window.requestAnimationFrame(() => { timer = window.setTimeout(() => setAfter(true), 0); });
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(timer); };
  }, []);
  return after;
}

// The first screen's page for the address the portal opens on (Today, Clients, a client's page, the calendar or Finances).
if (typeof window !== 'undefined') {
  const opening = { today: Today, clients: Clients, client: ClientPage, calendar: Calendar, finances: Finances }[screenKindOf(window.location.pathname)];
  opening?.preload().catch(() => {});
}

const BELL = <svg className="cc-line-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" /></svg>;
// Search's magnifying glass (walk of Stage C, item 3): 20px, 1.5px lines in the text colour with round ends, drawn as the
// reference's line icons are.
const GLASS = <svg className="cc-glass" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="8.75" cy="8.75" r="6" /><path d="M13.2 13.2 18 18" /></svg>;

/** Search (walk of Stage C, item 3): the magnifying glass that opens the quick jump and search panel. */
function SearchButton({ onSearch, className = '' }) {
  return (
    <button type="button" className={`cc-glass-btn ${className}`.trim()} aria-label="Search" aria-haspopup="dialog" onClick={onSearch}>
      {GLASS}
    </button>
  );
}

/**
 * Guests left the menu (CM; NEXT.md 7 Dec 20:30): its address opens Leads narrowed to "Sent a tool" for the owner (an
 * associate, who has no Leads, their own Clients, where each client's page lists the tools sent). Network is Contacts:
 * its addresses go there with what followed them (a person's panel, a tab).
 */
function GuestsMoved({ isOwner }) {
  return <Navigate to={isOwner ? GUESTS_MOVED_TO.owner : GUESTS_MOVED_TO.associate} replace />;
}
function NetworkMoved() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: NETWORK_MOVED_TO, search, hash }} replace />;
}

/** Boards is switched off (walk of Stage C, item 1): its addresses go to Leads, with what followed them. */
function BoardsToLeads() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: '/coach/leads', search, hash }} replace />;
}

const LIVE = typeof __CLARITY_LIVE__ !== 'undefined' && __CLARITY_LIVE__;
const later = COACH_PAGES.filter((p) => p.later);

/**
 * Today's day key on the coach's own clock (`zone`: Settings' time zone, else the device's; the Friday pack, part 1),
 * kept right when the day turns while the page is open.
 */
function useToday(zone) {
  const [, setKey] = useState(() => todayIn(zone));
  useEffect(() => {
    const check = () => setKey(todayIn(zone));
    const timer = setInterval(check, 60 * 1000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [zone]);
  return todayIn(zone);
}

/** The time now, to the half minute, for the next-call bar. */
function useNow(ms = 15000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, [ms]);
  return now;
}

/**
 * The slim next-call bar: from 10 minutes before a call until 10 minutes
 * in, coral from 5 minutes before, with Join on Zoom as a quiet link. The
 * calls are the coach's own, from their sessions and calendar items
 * (calendar.js's barCalls); the name, and "Open the brief", open a client
 * session's brief where they are. On previews only it can also be given
 * test calls (lib/coach/calls.js), for the suites.
 */
export function CallBar({ calls, now }) {
  const navigate = useNavigate();
  const [briefId, setBriefId] = useState(null);
  const [briefAsked, setBriefAsked] = useState(false);
  const call = callForBar(calls, now);
  const bar = nextCallBar(call, now);
  // B342: under 1024px the bar stays in view under the sticky header while the page scrolls (coach.css), so a toast
  // that makes room for itself at the foot (toastPlace.js scrolls the page) never takes the call away. Its top is the
  // header's own height, measured, since the header grows with the text size and the safe area.
  const barRef = useRef(null);
  const shown = Boolean(bar);
  useLayoutEffect(() => {
    const el = barRef.current;
    const head = el?.parentElement?.querySelector(':scope > .cc-header--frame');
    if (!el || !head) return undefined;
    const fit = () => { el.style.setProperty('--cc-callbar-top', `${head.getBoundingClientRect().height}px`); };
    fit();
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    watch?.observe(head);
    return () => watch?.disconnect();
  }, [shown]);
  const brief = briefAsked ? <Suspense fallback={null}><BriefPanel sessionId={briefId} joinHref={bar?.zoom || null} onClose={() => setBriefId(null)} /></Suspense> : null;
  if (!bar) return brief;
  const open = bar.sessionId ? () => { setBriefAsked(true); setBriefId(bar.sessionId); } : (bar.briefTo ? () => navigate(bar.briefTo) : null);
  return (
    <>
      <div ref={barRef} className={`cc-callbar${bar.coral ? ' cc-callbar--soon' : ''}`} role="status">
        <div className="cc-callbar-in">
          <span className="cc-callbar-who">{open ? <InlineLink aria-label={`${bar.name}: open the brief`} onClick={open}>{bar.name}</InlineLink> : <b>{bar.name}</b>} {bar.words}</span>
          <span className="cc-callbar-links">
            {open && <TextLink onClick={open}>Open the brief</TextLink>}
            {bar.zoom && <a className="ds-link" href={bar.zoom} target="_blank" rel="noreferrer">Join on Zoom</a>}
          </span>
        </div>
      </div>
      {brief}
    </>
  );
}

function whenWords(at, todayKey) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} ${mins === 1 ? 'minute' : 'minutes'} ago`;
  // On the coach's own clock (the shown zone), as every coach page (the Friday pack, part 1).
  const key = dayOfInstant(d);
  if (key === todayKey) return `Today, ${clockOfInstant(d)}`;
  return dayWords(key, todayKey);
}

/**
 * To-do reminders, in the portal only (follow-up 18; follow-up 17: never an email). While the portal is open and
 * shown, it asks the database every minute for the coach's reminders that are due (102's coach_todo_reminders: each
 * told once, as a notification). Each new one joins the bell and Today's What's happened, and says so on screen.
 * pg_cron tells them every five minutes too, so one waits in the bell while the portal is closed.
 */
/** B259: a close planned for after the last session, carried out on its day (closeDue.jsx, loaded only when one is due). */
const DueCloseRun = lazy(() => import('./closeDue'));
function DueCloses() {
  const { clients, sessions, todayKey, now, whole } = useCoachPortal();
  const due = useMemo(() => (whole ? closeDue({ clients, sessions, todayKey, now }) : []), [whole, clients, sessions, todayKey, now]);
  return due.length ? <Suspense fallback={null}><DueCloseRun due={due} /></Suspense> : null;
}

function TodoReminders() {
  const { userId, coach, settings } = useCoachPortal();
  const toast = useToast();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const on = Boolean(userId && coach?.id && coach.role !== 'partner');
  useEffect(() => {
    if (!on) return undefined;
    let stop = false;
    let asking = false;
    const ask = async () => {
      if (stop || asking || document.hidden || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
      asking = true;
      try {
        const { data, error } = await supabase.rpc('coach_todo_reminders');
        if (stop || error || !Array.isArray(data) || data.length === 0) return;
        noteRows(userId, data.map((n) => ['coach_notifications', n]));
        // B189: quiet hours hold the toast; the reminder waits in the bell.
        if (inQuietHours(settingsRef.current, new Date(), coachZoneOf(settingsRef.current, deviceZone()))) return;
        toast.show(data.length === 1 ? data[0].title : `${data.length} reminders: ${data[0].title.replace(/^Reminder: /, '')} and more`, { still: true });
      } catch { /* asked again next minute */ } finally { asking = false; }
    };
    const first = setTimeout(ask, 2000);
    const timer = setInterval(ask, 60 * 1000);
    document.addEventListener('visibilitychange', ask);
    return () => { stop = true; clearTimeout(first); clearInterval(timer); document.removeEventListener('visibilitychange', ask); };
  }, [on, userId, toast]);
  return null;
}

/**
 * B189 (cycle 24): what arrives while the portal is open shows a toast when its type is switched on in Settings ›
 * Notifications and it isn't quiet hours; the bell keeps every one either way. What was already there when the portal
 * opened isn't news, and a to-do's reminder is told by TodoReminders.
 */
function AlertToasts() {
  const { notifications, settings, whole, bookings = [], sessions = [], callTypes = [], todayKey } = useCoachPortal();
  const toast = useToast();
  const seen = useRef(null);
  // B131: when this visit began; only what was written since is news (newsSince), the rest waits in the bell.
  const openedAt = useRef(Date.now());
  useEffect(() => {
    if (!whole) return;
    const ids = new Set(notifications.map((n) => n.id));
    if (!seen.current) { seen.current = ids; return; }
    const fresh = newsSince(notifications, { seen: seen.current, since: openedAt.current });
    seen.current = ids;
    const now = new Date();
    const zone = coachZoneOf(settings, deviceZone());
    const shown = fresh.filter((n) => toastFor(n, settings, { now, zone }));
    if (!shown.length) return;
    // B341: the coach's own zone, worked out above, never the device's clock (time-zones.md rule 12).
    const title = (n) => eventTitle(n, { bookings, sessions, callTypes, when: (at) => inTitle(callWhen(at, todayKey, zone)) });
    toast.show(shown.length === 1 ? title(shown[0]) : `${title(shown[0])}, and ${shown.length - 1} more`, { still: true });
  }, [notifications, settings, whole, toast, bookings, sessions, callTypes, todayKey]);
  return null;
}

/** B497: whether the next-call bar is drawn inside the window now (hidden in focus mode; scrolled away on a laptop). */
function callBarOnScreen() {
  if (typeof document === 'undefined') return false;
  const bar = document.querySelector('.cc-callbar');
  if (!bar || !bar.getClientRects().length) return false;
  const r = bar.getBoundingClientRect();
  return r.height > 0 && r.bottom > 0 && r.top < (window.innerHeight || document.documentElement.clientHeight);
}

/**
 * B189: the reminder 10 minutes before each call, a toast, when "10 minutes before each call" is on. It comes in quiet
 * hours too (Tim). Each call is told once a visit.
 */
function CallReminders({ calls, now }) {
  const { settings, whole } = useCoachPortal();
  // B342: the call's time on the coach's own clock (Settings' zone, else the device's), never the device's alone.
  const zone = coachZoneOf(settings, deviceZone());
  // Settings' zone must be here first: a call can be known before the coach's data has loaded (a first visit on this
  // device), and its reminder then said the device's clock. Once everything is in, a coach with no zone saved reads the
  // device's, as every page does.
  const zoneKnown = whole || isZone(settings?.time_zone);
  const toast = useToast();
  const told = useRef(new Set());
  useEffect(() => {
    if (!zoneKnown) return;
    const due = callRemindersDue(calls, settings, { now, told: told.current });
    if (!due.length) return;
    due.forEach((c) => told.current.add(callKey(c)));
    const c = due[0];
    // B497: the next-call bar on screen already says it ("Sam in 8 minutes"), so no toast repeats it.
    if (!reminderToast(c, { barCall: callForBar(calls, now), barOnScreen: callBarOnScreen() })) return;
    // B498: it arrives on its own, so it never scrolls the page (Today opens at its top, the next-call bar under the header).
    toast.show(`Your call with ${c.name} starts at ${clockOfInstant(new Date(c.startsAt), zone)}.`, { still: true });
  }, [calls, now, settings, toast, zone, zoneKnown]);
  return null;
}

/** The bell: a side panel list, with Mark all as read. */
function Bell({ open, onClose }) {
  const { userId, notifications, todayKey, partial, sessions = [], bookings = [], callTypes = [], agreements = [], leads = [] } = useCoachPortal();
  const navigate = useNavigate();
  const toast = useToast();
  const sorted = useMemo(() => [...notifications].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)), [notifications]);
  const unread = useMemo(() => sorted.filter((n) => !n.read_at), [sorted]);
  const markRead = (rows, at) => saveRows(userId, rows.map((n) => ['coach_notifications', { ...n, read_at: at }])).catch(() => toast.error('That didn’t save. Check your connection and try again.'));
  const openOne = (n) => {
    if (!n.read_at) markRead([n], new Date().toISOString());
    onClose();
    // Where it opens is Today's own rule (follow-up 17, item 6): a session its page, an invoice its page, and so on.
    const target = eventTarget(n, { sessions, agreements, leads });
    const to = target?.brief ? `/coach/sessions/${target.brief}` : target?.to;
    if (to) navigate(to);
  };
  const all = () => {
    if (!unread.length) return;
    const before = unread;
    markRead(before, new Date().toISOString());
    toast.saved({ message: 'All marked as read', long: true, onUndo: () => markRead(before, null) });
  };
  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      title="Notifications"
      footer={!partial && unread.length > 0 ? <div className="cc-panel-foot"><TextLink onClick={all}>Mark all as read</TextLink></div> : null}
    >
      {/* A first visit holds only the notifications not read yet until the rest is in: the list waits for it. */}
      {partial && <Loading label="Loading your notifications" />}
      {!partial && sorted.length === 0 && <p className="cc-quiet">Nothing new. Bookings, agreements and anything else that needs you will show here.</p>}
      {!partial && sorted.map((n) => ({ ...n, title: eventTitle(n, { bookings, sessions, callTypes, when: (at) => inTitle(callWhen(at, todayKey)) }) })).map((n) => (
        <button key={n.id} type="button" className={`cc-notice${n.read_at ? '' : ' cc-notice--new'}`} onClick={() => openOne(n)} aria-label={`${n.read_at ? '' : 'New. '}${n.title}`}>
          <span className="cc-notice-dot" aria-hidden="true" />
          <span>
            <b>{n.title}</b>
            {n.detail && <small>{n.detail}</small>}
          </span>
          <span className="cc-notice-when">{whenWords(n.created_at, todayKey)}</span>
        </button>
      ))}
    </SlidePanel>
  );
}

/** A page of a later run: shown on previews only, calmly. */
function ComingSoon({ title }) {
  return (
    <div className="cc-page">
      <div className="cc-col">
        <PageOpening title={title} line="Coming in this build. It isn’t ready to use yet." />
      </div>
    </div>
  );
}

// While the coach's role is asked for: the same turning crosshair and words the frame shows next, so there is never a
// plain page between the crosshair and "Loading Clarity Coach" (scale check point 3; tidy follow-up 3).
function Blank() {
  return <div className="ui-root cc-app"><main className="cc-main cc-main--first" aria-busy="true"><Loading label="Loading Clarity Coach" className="ds-loading--page" /></main></div>;
}

/**
 * A page only the owner opens (Leads, Network, Finances, an organisation's page and billing): an associate is sent to
 * their own Today, but only once this visit's read of the role has answered (cycle 4, B36: a cold load of /coach/leads
 * once drew Today, the route deciding from an answer not yet confirmed). Until then the page's place shows it loading.
 */
function OwnerOnly({ is, sure, to, children }) {
  const step = ownerRoute({ isOwner: is, sure });
  if (step === 'page') return children;
  if (step === 'away') return <Navigate to={to} replace />;
  return <div className="cc-page"><div className="cc-col"><Loading label="Loading" /></div></div>;
}

/** The coach's role couldn't be read (role.js's `failed`): the calm error, with Try again. */
function RoleProblem({ onRetry }) {
  const online = useOnline();
  // A way out as well as Try again: Sign out, as the menu offers (UI tester, tidy follow-up 4).
  const signOut = useSignOut({ to: '/coach/sign-in' });
  useEffect(() => { document.title = 'Clarity Coach'; }, []);
  return (
    <div className="ui-root cc-app">
      <main className="cc-main" id="cc-main">
        <div className="cc-page">
          <div className="cc-col cc-role-problem">
            <ErrorMessage>{online ? ROLE_PROBLEM : ROLE_OFFLINE}</ErrorMessage>
            <Button variant="primary" onClick={onRetry}>Try again</Button>
            <Button variant="text" onClick={signOut.start}>Sign out</Button>
          </div>
          {signOut.choice}
        </div>
      </main>
    </div>
  );
}
const ROLE_PROBLEM = 'Clarity Coach didn’t load. Check your connection and try again.';
const ROLE_OFFLINE = 'Clarity Coach needs a connection the first time it opens on this device, so try again when you’re back online.';

/**
 * The frame round every page: the header, the call bar, the page, the phone bar, the menu, search and the bell. Its
 * own state (which of the three is open) lives here, so opening one draws only this, never the page under it nor the
 * calendar's sync and the automations (scale check, 22 Nov: 0.1 s of script on a slowed phone for the owner).
 */
function Frame({ pages, calls, now, unread, hold = false, firstLoad = false }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [search, setSearch] = useState(false);
  const [bell, setBell] = useState(false);
  const signOut = useSignOut({ to: '/coach/sign-in' });
  const afterFrame = useAfterFrame();
  const frameMod = useLaterPart('frame', frameParts, (afterFrame && !firstLoad) || search);
  useEffect(() => { setSearch(false); }, [pathname]);
  const closeSearch = useCallback(() => setSearch(false), []);
  const openSearch = () => { if (!frameMod && laterPartFailed('frame') && navigator.onLine) window.location.reload(); else setSearch(true); };
  const closeBell = useCallback(() => setBell(false), []);
  // On a phone the coach's panels rise from the bottom as sheets (follow-up 17, item 5); the client portal's don't.
  useEffect(() => { setPanelsRise(true); return () => setPanelsRise(false); }, []);
  // Today's What's happened "Show all" opens the bell's whole list (follow-up 17, item 6).
  useEffect(() => {
    const open = () => setBell(true);
    window.addEventListener(OPEN_BELL, open);
    return () => window.removeEventListener(OPEN_BELL, open);
  }, []);
  // On a phone every grey line under a row stays one line (tidy follow-up 3, run 6's 33).
  const mainRef = useRef(null);
  useGreyLines(mainRef, useIsPhone());
  // The menu (polish 1, rules 18 and 19): the frame's column on a laptop, the header's crosshair on a phone. Its rows
  // are worked out from what's already here, never asked for as it draws.
  const { isOwner, views, boards } = useCoachPortal();
  const menu = useMemo(() => {
    const favourites = favouriteViews(views || []).filter((v) => v.list !== 'leads' || isOwner);
    const hasShared = BOARDS_ON && !isOwner && (boards || []).length > 0;
    return coachFrameMenu({ isOwner, live: LIVE, hasShared, pathname, favourites });
  }, [isOwner, views, boards, pathname]);
  const onGo = useCallback((item) => navigate(item.to), [navigate]);
  return (
    <PortalFrame
      className={`cc-app${hold ? ' cc-hold' : ''}`}
      rootProps={{ inert: hold || undefined, 'aria-busy': hold || undefined }}
      menu={{ ...menu, onGo, onSignOut: signOut.start, signOutBusy: signOut.busy, privacyHref: '/legal/privacy', markAside: <SearchButton onSearch={openSearch} />, phoneTop: <PhoneMenuTop unread={unread} onBell={() => setBell(true)} /> }}
    >
      {/* On a laptop the bell alone at the panel's top right (Search is the glass at the top of the menu column); on a
          phone the crosshair at the left and the glass at the right, the bell at the top of the phone menu (item 3). */}
      <header className="cc-header cc-header--frame">
        <div className="cc-header-in">
          <MenuButton className="cc-frame-menu" />
          <SearchButton onSearch={openSearch} className="cc-glass-btn--head" />
          <button type="button" className="cc-round cc-bell" aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'} aria-haspopup="dialog" onClick={() => setBell(true)}>
            {BELL}
            {unread > 0 && <span className="cc-count" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
          </button>
        </div>
      </header>
      <CallBar calls={calls} now={now} />
      <CoachPhoneBar pathname={pathname} />
      {/* data-first-screen: the page is drawn with its data (timed by tests/scale/trace-first.mjs and timing.mjs). */}
      <main ref={mainRef} className={`cc-main${firstLoad ? ' cc-main--first' : ''}`} id="cc-main" aria-busy={firstLoad || undefined} data-first-screen={!firstLoad && !hold ? 'ready' : undefined}>
        {firstLoad && <Loading label="Loading Clarity Coach" className="ds-loading--page" />}
        {/* A laptop in another zone than Settings' asks once (NEXT.md 9 Dec 17:22, item 12), in one calm line at the top
            of the page, the page working under it (B440, Google Calendar's banner; ZoneQuestion.jsx's ZoneLine). */}
        {!firstLoad && <CoachZoneQuestion />}
        {pages}
      </main>
      {/* Search, asked for once the frame has drawn with its page, or the moment it is opened before that. */}
      {((afterFrame && !firstLoad) || search) && frameMod && <frameMod.Search open={search} onClose={closeSearch} />}
      {/* Send a tool from search (CM): its panel over the page, once search's part is here. */}
      {frameMod?.SendToolHost && <frameMod.SendToolHost />}
      <Bell open={bell} onClose={closeBell} />
      <TodoReminders />
      <DueCloses />
      <AlertToasts />
      <CallReminders calls={calls} now={now} />
      {/* A search result opens its page at the words (client-search.md, item 8). */}
      <FindOnArrival />
      {signOut.choice}
    </PortalFrame>
  );
}

/**
 * The top of the phone menu (Tim's walk, item 21): the bell. Search is the glass in the phone header since the walk of
 * Stage C (item 3), so it isn't offered here twice. On a laptop the bell stays at the panel's top right. Choosing it
 * closes the menu first.
 */
function PhoneMenuTop({ unread, onBell }) {
  const { closeMenu } = useFrame();
  return (
    <div className="cc-pmenu-top">
      <button type="button" className="cc-round" aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'} aria-haspopup="dialog" onClick={() => { closeMenu(); onBell(); }}>
        {BELL}
        {unread > 0 && <span className="cc-count" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
      </button>
    </div>
  );
}

// A Health Check partner (075) has their own small portal, PartnerApp: the coach portal's store and pages never load.
/** The coach's zone question (ZoneAsk.jsx), saving to Settings' own row. */
function CoachZoneQuestion() {
  const { userId, coach, settings, whole } = useCoachPortal();
  if (!coach || !userId || !whole) return null;
  return <CoachZoneAsk settings={settings} save={(change) => saveRow(userId, 'coach_settings', { ...settings, coach_id: settings?.coach_id || coach.id, ...change })} />;
}

export default function CoachApp() {
  const role = useCoachRole();
  if (role.coach?.role === 'partner') return <PartnerApp me={role.coach} />;
  return <CoachPortal />;
}

function CoachPortal() {
  const { user } = useContext(AuthContext);
  const role = useCoachRole();
  const userId = user?.id || null;
  const coach = role.coach;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useHidePhoneBar(true); // the client portal's own phone bar steps back here

  const state = useCoachStore(coach ? userId : null);
  const copyShown = useCoachCopyShown(coach ? userId : null);
  const somethingToShow = useCoachSomethingToShow(coach ? userId : null);
  // A first visit draws the page's own first screen before the rest of the data (store.js, 060): the kind of page
  // whose first screen alone is here, or null.
  const partial = useCoachPartial(coach ? userId : null);
  // B180: another page's own first screen, read at once while this visit holds only the first page's.
  const pageKind = screenKindOf(pathname);
  const screenHere = useCoachScreenHas(coach ? userId : null, pageKind);
  useEffect(() => { if (partial && pageKind && !screenHere) loadCoachScreen(userId, pageKind); }, [partial, pageKind, screenHere, userId]);
  useCoachLoad(coach ? userId : null);
  // The whole coach portal reads the coach's own time zone (Settings, else the device's until one is set; the Friday
  // pack, part 1): today, every day and clock time on its pages and panels (src/lib/time/shownZone.js).
  const savedRow = coach ? rowsOf(state, 'coach_settings').find((s) => s.coach_id === coach.id) || null : null;
  // B537 (cycle 39; time-zones.md rule 14): a travelling coach's used zone first (calendars.travel_zone, as coachZoneOf
  // and 185's _cal_coach_zone read it), then Settings' zone, else the device's; null when none is a place name (an
  // "Etc/GMT-14" laptop), so the helpers read the device's own clock, never UK time on a guess (the break-it tester).
  const coachZone = coachShownZone(savedRow, deviceZone());
  setShownZone(coachZone); // before the pages draw, so every helper reads it; the same zone each time is a no-op
  // B341, B342: cleared only when the portal closes. Cleared on every change of zone (the device's until Settings' row
  // arrives), it was null while the pages' own effects ran in that same commit (React runs every cleanup before every
  // new effect, children first), so a toast made then read the device's clock.
  useEffect(() => { setShownZone(coachZone); }, [coachZone]);
  useEffect(() => () => { setShownZone(null); }, []);
  const todayKey = useToday(coachZone);
  const now = useNow();

  const [coaches, setCoaches] = useState([]);
  const coachesNoPartners = useMemo(() => coaches.filter((c) => c.role !== 'partner'), [coaches]);
  const [admin, setAdmin] = useState([]);
  // Whether the owner's list of every coach's clients is here (kept on the device, or read this visit): until it is,
  // Clients and search say they're loading rather than show the owner's own clients as everyone (coach first screen run).
  const [adminIn, setAdminIn] = useState(false);
  const [adminFailed, setAdminFailed] = useState(false); // the latest read of every coach's clients got no answer
  // Whether the coach list is here (kept on the device, or read this visit): Finances' first screen counts associates'
  // pay from it, so it waits for it (coach rule 49).
  const [coachesIn, setCoachesIn] = useState(false);
  const [turn, setTurn] = useState(0);
  const reloadCoaches = useCallback(() => setTurn((n) => n + 1), []);
  const coachId = coach?.id || null;
  const isOwner = role.isOwner;
  const roleSure = role.sure;
  // The coaches and (the owner's) every coach's clients: once a visit, again when asked (reloadCoaches) and when the
  // coach's own clients come or go (a client moved). Never again for each change to a client, nor when the device's
  // copy first arrives (scale check, 22 Nov: 1,000 rows read twice on every page).
  const profileCount = Object.keys(state.rows.client_profiles || {}).length;
  const countSeen = useRef(null);
  const [countTurn, setCountTurn] = useState(0);
  useEffect(() => {
    const before = countSeen.current;
    countSeen.current = profileCount;
    if (before !== null && before !== 0 && profileCount !== 0 && before !== profileCount) setCountTurn((n) => n + 1);
  }, [profileCount]);
  // The two lists as this device last had them, shown with the device's copy and replaced by each load
  // (deviceCopy.js readExtra): a warm visit never shows "Your clients" and then "Everyone" (UI tester, scale check).
  const listsFresh = useRef({ coaches: false, admin: false });
  const [listsShown, setListsShown] = useState(() => !deviceCopyAvailable());
  useEffect(() => {
    if (!coachId || !userId) return undefined;
    let live = true;
    const enough = window.setTimeout(() => { if (live) setListsShown(true); }, 1500);
    Promise.all([readExtra(userId, 'coaches'), isOwner ? readExtra(userId, 'admin') : null]).then(([keptCoaches, keptAdmin]) => {
      if (!live) return;
      if (Array.isArray(keptCoaches) && !listsFresh.current.coaches) { setCoaches(keptCoaches); setCoachesIn(true); }
      if (Array.isArray(keptAdmin) && !listsFresh.current.admin) { setAdmin(keptAdmin); setAdminIn(true); }
      setListsShown(true);
    });
    return () => { live = false; window.clearTimeout(enough); };
  }, [userId, coachId, isOwner]);
  useEffect(() => {
    if (!coachId) return undefined;
    let live = true;
    // Finances' first screen asked for it as the app opened (earlyScreen.js): that answer, once, else read now.
    const early = takeFinanceOpening(userId, 'coachList');
    const read = early ? Promise.resolve(early).then((got) => (got && !got.error && Array.isArray(got.data) ? got.data : loadCoaches())) : loadCoaches();
    read.then((list) => {
      if (!live) return;
      listsFresh.current.coaches = true;
      setCoaches(list);
      setCoachesIn(true);
      writeExtra(userId, 'coaches', list);
    }).catch(() => { if (live) setCoachesIn(true); });
    return () => { live = false; };
  }, [coachId, turn, countTurn, userId]);
  // Every coach's clients (the owner's): with Clients' first screen, otherwise once the page has drawn with the rest.
  const whole = somethingToShow && !partial;
  const adminNow = isOwner && (whole || screenKindOf(pathname) === 'clients');
  useEffect(() => {
    if (!coachId || !adminNow) return undefined;
    let live = true;
    loadAdminClients().then((list) => {
      if (!live) return;
      listsFresh.current.admin = true;
      setAdmin(list);
      setAdminIn(true);
      setAdminFailed(false);
      writeExtra(userId, 'admin', list);
    }).catch(() => { if (live) setAdminFailed(true); });
    return () => { live = false; };
  }, [coachId, adminNow, turn, countTurn, userId]);

  useEffect(() => { document.title = coachTitle(pathname); }, [pathname]);

  const value = useMemo(() => {
    if (!coach) return null;
    const mine = (rows) => rows.filter((r) => r.coach_id === coach.id);
    // Each list is worked out once per change to its own table (store.js's fromTable), so a save to one table leaves
    // every other list, and the pages' own memos built on them, as they were (scale check, 22 Nov).
    const own = (table, then = null, name = '') => fromTable(state, table, `mine:${coach.id}${name}`, (rows) => (then ? then(mine(rows)) : mine(rows)));
    const all = (table, then = null, name = '') => fromTable(state, table, `all${name}`, (rows) => (then ? then(rows) : rows));
    return {
      // `coaches`: the coaches a client can be moved to, covered by or shown under; a Health Check partner (075) holds no
      // client, so is left out (the break-it tester). `allCoaches` (Settings, Coaches) lists partners too.
      userId, coach, isOwner, state, todayKey, coaches: coachesNoPartners, allCoaches: coaches, coachesIn, admin, adminReady: !isOwner || adminIn, adminFailed, reloadCoaches, reloadRole: role.reload, partial, whole,
      clients: own('client_profiles', (rows) => rows.filter((p) => !p.merged_into), ':current'),
      groups: own('coach_groups'),
      workshops: own('workshops'),
      organisations: all('organisations'),
      tags: own('coach_tags', (rows) => rows.sort((a, b) => (a.position || 0) - (b.position || 0) || a.name.localeCompare(b.name)), ':sorted'),
      fields: own('coach_fields', (rows) => rows.filter((f) => f.applies_to === 'client').sort((a, b) => (a.position || 0) - (b.position || 0) || a.name.localeCompare(b.name)), ':client'),
      // A lead's own fields (049's coach_fields with applies_to 'lead'): Sector, Value, Renewal date and the coach's own.
      leadFields: own('coach_fields', (rows) => rows.filter((f) => f.applies_to === 'lead').sort((a, b) => (a.position || 0) - (b.position || 0) || a.name.localeCompare(b.name)), ':lead'),
      views: own('coach_views'),
      notifications: own('coach_notifications'),
      settings: rowsOf(state, 'coach_settings').find((s) => s.coach_id === coach.id) || { coach_id: coach.id },
      // The coaching day (run 2): the coach's own to-dos, lists, days, weeks and sessions.
      todos: own('coach_todos'),
      todoLists: own('coach_todo_lists', (rows) => rows.sort((a, b) => (a.position || 0) - (b.position || 0) || a.name.localeCompare(b.name)), ':sorted'),
      todoHeadings: own('coach_todo_headings', (rows) => rows.sort((a, b) => (a.position || 0) - (b.position || 0)), ':sorted'),
      days: own('coach_days'),
      weeks: own('coach_weeks'),
      sessions: own('coach_sessions'),
      sessionPeople: all('coach_session_people'),
      // 057: what the database counted of the sessions not on the device yet (null once they all are): every count of
      // sessions held takes it (day.js's withSessions), so it is whole from the first screen on.
      sessionsOlder: sessionsOlder(state),
      sessionActions: own('coach_session_actions'),
      sessionNotes: own('coach_session_notes'),
      // The calendar and booking (run 3; migration 051): the coach's own, kept on the device until 051 is there.
      calItems: own('coach_cal_items'),
      calGuests: own('coach_cal_guests'),
      callTypes: own('coach_call_types', (rows) => rows.sort((x, y) => (x.position || 0) - (y.position || 0) || x.name.localeCompare(y.name)), ':sorted'),
      openBlocks: own('coach_open_blocks'),
      polls: own('coach_polls'),
      pollPeople: own('coach_poll_people', (rows) => rows.sort((x, y) => (x.position || 0) - (y.position || 0)), ':sorted'),
      pollOptions: own('coach_poll_options'),
      pollVotes: all('coach_poll_votes'),
      bookingLinks: own('coach_booking_links'),
      bookings: own('coach_bookings'),
      leads: own('coach_leads'),
      // B44 (cycle 8): the clients every picker offers, a record that only carries an open lead's quote left out
      // (pickableClients.js); `clients` keeps it, since the lead's page and the agreement builder find it by id.
      pickClients: pickableClients(own('client_profiles', (rows) => rows.filter((p) => !p.merged_into), ':current'), own('coach_leads')),
      reminderSends: own('coach_cal_reminder_sends'),
      // Your other Google calendars (run 8; migration 059): each with its switch, and the busy times of the ones switched on.
      googleCalendars: own('coach_google_calendars', (rows) => rows.sort((x, y) => (x.position || 0) - (y.position || 0)), ':sorted'),
      busyTimes: own('coach_busy_times'),
      // Leads, the CRM and Network's columns (run 4; migration 052): kept on the device until 052 is there. Network's
      // PEOPLE are never here: pages ask networkData.js for a page of them at a time.
      leadStages: own('coach_lead_stages', (rows) => rows.sort((x, y) => (x.position || 0) - (y.position || 0) || String(x.created_at || '').localeCompare(String(y.created_at || ''))), ':sorted'),
      leadEvents: own('coach_lead_events'),
      automations: own('coach_automations', (rows) => rows.sort((x, y) => (x.position || 0) - (y.position || 0) || String(x.created_at || '').localeCompare(String(y.created_at || ''))), ':sorted'),
      automationRuns: own('coach_automation_runs'),
      // The owner's boards; an associate is only ever handed the ones the owner has shared (read only).
      boards: all('coach_boards', (rows) => rows.filter((b) => !b.archived_at && (b.coach_id === coach.id || b.shared === true)).sort((x, y) => (x.position || 0) - (y.position || 0) || x.name.localeCompare(y.name)), ':shown'),
      boardStages: all('coach_board_stages', (rows) => rows.sort((x, y) => (x.position || 0) - (y.position || 0)), ':sorted'),
      boardItems: all('coach_board_items', (rows) => rows.sort((x, y) => (x.position || 0) - (y.position || 0)), ':sorted'),
      emails: own('coach_emails'),
      emailLinks: own('coach_email_links'),
      emailWaiting: own('coach_email_waiting'),
      emailAddresses: own('coach_email_addresses'),
      checkIns: own('client_check_ins'),
      orgDeals: all('organisation_deals'),
      orgGrowth: all('organisation_growth'),
      // Agreements, invoices and payments (Phase 6b run 1; migration 061): the coach's own agreements and versions, and
      // the invoices and payments the server writes (the owner reads every coach's, for Who needs attention).
      agreements: own('agreements'),
      agreementVersions: own('agreement_versions'),
      // A Mark as settled waiting for its Undo (127) reads as settled on every coach page (settleByHand.js's shownWithPending).
      invoices: all('invoices', (rows) => rows.map((r) => shownWithPending(r)), ':pending'),
      payments: all('payments'),
      creditNotes: all('credit_notes'),
      invoiceReminders: all('invoice_reminders'),
      reminderPauses: own('invoice_reminder_pauses'),
      // Finances (Phase 6b run 2; migration 062): the owner's alone; an associate's store holds only their own statements.
      financeSettings: own('finance_settings', (rows) => rows[0] || null, ':one'),
      financeTargets: own('finance_targets'),
      financeSectors: own('finance_sectors', (rows) => rows.filter((r) => !r.archived).sort((x, y) => (x.position || 0) - (y.position || 0)), ':sorted'),
      outgoingGroups: own('finance_outgoing_groups', (rows) => rows.filter((r) => !r.archived).sort((x, y) => (x.position || 0) - (y.position || 0)), ':sorted'),
      outgoings: own('finance_outgoings'),
      bankChecks: own('bank_balance_checks'),
      deadlines: own('company_deadlines', (rows) => rows.sort((x, y) => String(x.due_on).localeCompare(String(y.due_on))), ':sorted'),
      packages: own('pricing_packages', (rows) => rows.filter((r) => !r.archived).sort((x, y) => (x.position || 0) - (y.position || 0)), ':sorted'),
      priceChanges: own('pricing_changes', (rows) => rows.sort((x, y) => String(y.created_at || '').localeCompare(String(x.created_at || ''))), ':sorted'),
      discounts: own('discounts', (rows) => rows.filter((r) => !r.archived), ':shown'),
      purchaseOrders: own('purchase_orders'),
      statements: all('associate_statements'),
      networkColumns: own('network_columns', (rows) => rows.sort((x, y) => (x.position || 0) - (y.position || 0) || x.name.localeCompare(y.name)), ':sorted'),
      now,
    };
  }, [coach, isOwner, state, todayKey, coaches, coachesNoPartners, coachesIn, admin, adminIn, adminFailed, userId, reloadCoaches, role.reload, now, partial, whole]);

  // Worked out when what they come from changes, not each time the menu, search or the bell opens (scale check, 22 Nov).
  // B189: the badge counts only the types switched on in Settings › Notifications (the bell's list keeps everything).
  const notificationsUnread = useMemo(() => (value ? bellCount(value.notifications, value.settings) : 0), [value?.notifications, value?.settings]);
  // The next-call bar: the coach's own calls (sessions and calendar items); on previews the suites can add test calls.
  const barCallsNow = useMemo(() => {
    if (!value) return [];
    const coachZone = coachZoneOf(value.settings, deviceZone());
    return [
      ...barCalls({ items: value.calItems, sessions: value.sessions, clients: value.clients, groups: value.groups, now, coachZone, settings: value.settings }),
      ...(LIVE ? [] : testCalls()),
    ];
    // (pathname: test calls on previews are read again on each page, as they were.)
  }, [value?.calItems, value?.sessions, value?.clients, value?.groups, value?.settings, now, pathname]);

  // The page itself is made once per owner or not: opening the menu, search or the bell re-renders this frame, and the
  // page under them (Today, Clients…) used to be drawn again with it (scale check, 22 Nov). A page still follows the
  // address and the coach's data through the router and CoachPortalContext.
  const pages = useMemo(() => (
    <Suspense fallback={null}>
      <Routes>
        <Route index element={<Today />} />
        <Route path="clients" element={<Clients />} />
        <Route path="clients/past" element={<PastClients />} />
        <Route path="clients/:id" element={<ClientPage />} />
        <Route path="groups/:id" element={<GroupPage />} />
        <Route path="workshops/:id" element={<WorkshopPage />} />
        <Route path="organisations/:id" element={<OwnerOnly is={isOwner} sure={roleSure} to="/coach/clients"><OrganisationPage /></OwnerOnly>} />
        <Route path="todos" element={<Todos />} />
        <Route path="tools" element={<Tools />} />
        <Route path="tools/saved/:id" element={<ToolSaved />} />
        <Route path="todos/lists/:id" element={<TodoListPage />} />
        <Route path="sessions/:id" element={<SessionPage />} />
        <Route path="clients/:id/close" element={<ClosePage />} />
        {/* Leads (run 4) are the owner's alone: an associate is sent to their own Today, whatever address they open. */}
        <Route path="leads" element={<OwnerOnly is={isOwner} sure={roleSure} to="/coach"><Leads /></OwnerOnly>} />
        <Route path="leads/reports" element={<OwnerOnly is={isOwner} sure={roleSure} to="/coach"><LeadReports /></OwnerOnly>} />
        <Route path="leads/cold" element={<OwnerOnly is={isOwner} sure={roleSure} to="/coach"><ColdLeads /></OwnerOnly>} />
        <Route path="leads/automations" element={<OwnerOnly is={isOwner} sure={roleSure} to="/coach"><Automations /></OwnerOnly>} />
        <Route path="leads/:id" element={<OwnerOnly is={isOwner} sure={roleSure} to="/coach"><LeadPage /></OwnerOnly>} />
        <Route path="contacts" element={<OwnerOnly is={isOwner} sure={roleSure} to="/coach"><Network /></OwnerOnly>} />
        <Route path="network/*" element={<NetworkMoved />} />
        <Route path="guests/*" element={roleSure || isOwner ? <GuestsMoved isOwner={isOwner} /> : null} />
        {/* Boards (run 4): the owner's own; an associate opens only a board the owner has shared, and can't change it.
            Switched off until after go-live (walk of Stage C, item 1): every Boards address goes to Leads. */}
        <Route path="boards" element={BOARDS_ON ? <Boards /> : <BoardsToLeads />} />
        <Route path={BOARDS_ON ? 'boards/:id' : 'boards/*'} element={BOARDS_ON ? <BoardPage /> : <BoardsToLeads />} />
        <Route path="business/*" element={<Navigate to="/coach/finances" replace />} />
        {/* Finances (Phase 6b run 2) are the owner's alone: an associate is sent to their own Today, as M11 does. */}
        <Route path="finances" element={<OwnerOnly is={isOwner} sure={roleSure} to="/coach"><Finances /></OwnerOnly>} />
        <Route path="finances/:tab" element={<OwnerOnly is={isOwner} sure={roleSure} to="/coach"><Finances /></OwnerOnly>} />
        {/* Agreements, quotes and invoicing (Phase 6b run 3; M28 version 4). Organisations' billing and invoices are the
            owner's, as an organisation's page is. */}
        <Route path="agreements/new" element={<AgreementStart />} />
        <Route path="agreements/:id" element={<AgreementPage />} />
        <Route path="agreements/:id/edit" element={<AgreementBuilder />} />
        <Route path="agreements/:id/clauses" element={<AgreementClauses />} />
        <Route path="agreements/:id/clauses/:key" element={<AgreementClauses />} />
        <Route path="agreements/:id/check" element={<AgreementCheck />} />
        <Route path="agreements/:id/preview" element={<AgreementPreview />} />
        <Route path="agreements/:id/sign" element={<AgreementSign />} />
        <Route path="agreements/:id/hours" element={<HoursLog />} />
        <Route path="agreements/:id/sent" element={<SentPage />} />
        <Route path="needs-you" element={<NeedsYouPage />} />
        <Route path="what-to-say" element={<WhatToSay />} />
        <Route path="settings/agreements/wording/:kind" element={<AgreementClauses standard />} />
        <Route path="settings/agreements/wording/:kind/:key" element={<AgreementClauses standard />} />
        <Route path="organisations/:id/billing" element={<OwnerOnly is={isOwner} sure={roleSure} to="/coach/clients"><OrgBilling /></OwnerOnly>} />
        <Route path="organisations/:id/invoices/new" element={<OwnerOnly is={isOwner} sure={roleSure} to="/coach/clients"><NewInvoice /></OwnerOnly>} />
        <Route path="invoices/:id" element={<InvoicePage />} />
        <Route path="calendar" element={<Calendar />} />
        {/* Booking (run 3, step 4): Book a call is a side panel over the calendar; Offer times by email and a poll's times
            are picked on the calendar itself; Open for calls and a poll are their own pages. */}
        <Route path="calendar/book" element={<Calendar side="book" />} />
        <Route path="calendar/offer" element={<Calendar side="offer" />} />
        <Route path="calendar/polls/new" element={<Calendar side="poll" />} />
        <Route path="calendar/open" element={<OpenForCalls />} />
        <Route path="calendar/polls/:id" element={<PollPage />} />
        <Route path="calendar/*" element={<Navigate to="/coach/calendar" replace />} />
        {!LIVE && <Route path="renewals/:id" element={<ComingSoon title="Renewal" />} />}
        <Route path="settings" element={<Settings />} />
        <Route path="settings/:section" element={<Settings />} />
        {!LIVE && later.filter((p) => !p.owner || isOwner).map((p) => <Route key={p.key} path={`${p.to.replace('/coach/', '')}/*`} element={<ComingSoon title={p.label} />} />)}
        <Route path="*" element={<Navigate to="/coach" replace />} />
      </Routes>
    </Suspense>
  ), [isOwner, roleSure]);

  if (role.loading) return <Blank />;
  // The role read got no answer, twice, and nothing is kept on this device: it isn't known whether this is a coach, so
  // the coach portal says so calmly, with Try again, and never sends a coach to the clients' Home (tidy follow-up 4).
  if (role.failed) return <RoleProblem onRetry={role.retry} />;
  if (!coach) return <Navigate to="/welcome" replace />;

  const unread = notificationsUnread;
  const calls = barCallsNow;

  return (
    <CoachPortalContext.Provider value={value}>
      <CalSync>
      {/* Run 4: the automations nobody presses a button for, and emails arriving (both the owner's; neither ever sends anything). */}
      {/* Once everything is in (never asked for while the first screen's own read is on its way). */}
      {value.whole && <LaterCrm />}
      {/* The device's copy first (IndexedDB, read in a moment): until it is in, the frame and the page are drawn
          unseen (their parts still load), never empty for an instant before it (UI tester, scale check). */}
      {/* While only one page's first screen is here, any other page shows the crosshair until the rest is in. */}
      {/* B455: every ⓘ and explanation link in the coach portal keeps its "Don’t show me this again" in coach_settings. */}
      <CoachHiddenHelp>
        <Frame pages={pages} calls={calls} now={now} unread={unread} hold={!copyShown || !listsShown} firstLoad={!somethingToShow || Boolean(partial && !screenHere)} />
      </CoachHiddenHelp>
      </CalSync>
    </CoachPortalContext.Provider>
  );
}

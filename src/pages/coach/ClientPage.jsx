import { ClientToolSaves } from './toolSaves';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DONT_RECORD, coachFlagWords, coachFlags } from '../../lib/agreements/signingChoices';
import { useMeaning } from '../../lib/search/useMeaning';
import { offersPack } from '../../lib/coach/engagementForm';
import { closeness, MEANING_MIN } from '../../lib/search/closeness';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { quoteLeadOf } from '../../lib/coach/leadQuote';
import { idFromAddress } from '../../lib/coach/address';
import SuggestQuestionPanel from './SuggestQuestionPanel';
import AdminClient from './AdminClient';
import ZoneSearch from '../../components/design/ZoneSearch';
import { moneyText } from '../../lib/agreements/currency';
import { approximatedLine, approximatedShape, followsLine } from '../../lib/agreements/signedEngagement';
import { draftFrom, EngagementPanel } from './engagementParts';
import { INVOICING, PRICE_LABELS, unitOfRow } from '../../lib/coach/engagementInvoice';
import { EngagementInvoicing } from './engagementInvoices';
import { Button, Crosshair, ErrorMessage, Dropdown, Loading, PageHeader, SearchField, SlidePanel, Stat, StatGroup, SwitchRow, TextBox, TextField, useToast } from '../../components/design';
import { AddLink, Card, Empty, Figure, MoreLink, PageOpening, QuickAdd, Row, Rows } from '../../components/design/Blocks';
import { clientLine } from '../../content/pageLines/coach';
import './people.css';
import { supabase } from '../../lib/supabase';
import { deviceKey, readJson, writeJson } from '../../lib/deviceStore';
import { inviteRow, inviteWent } from '../../lib/coach/inviteLink';
import { parseDbTimestamp } from '../../lib/dateFormatter';
import { coach061ReadyNow, coachReadyNow, ensureClientSessions, keyOf, newId, removeRow, rowsOf, saveRow, saveRows, useCoachFirstLoaded } from '../../lib/coach/store';
import { deleteClient, inviteClient, inviteWords, moveClient, NEEDS_049 } from '../../lib/coach/actions';
import {
  birthdaysOn, birthdayWords, clean, clockWords, dayWords, ENGAGEMENT_KINDS, sessionsLineWords, shownEngagementName, fieldFromTyped, fieldValue, fieldWords, firstName,
  gettingStarted, isEmail, minutesClocked, minutesWords, possessive, quickContacts, runningEntry, sessionsLeft,
  timeCredit, hoursLeftLine, hoursLeftParts, viewAskState,
} from '../../lib/coach/model';
import { EmailPanel } from './LeadPanels';
import { carriedTimeline, leadTimeline } from '../../lib/coach/crm';
import { clientHistory, emptyHistoryHint, FIRST_RESULTS, historyByMeaning, historyInvoices, historyMeaningKey, resultsWords, searchHistory } from '../../lib/coach/clientSearch';
import { landOnNote } from '../../lib/coach/landOnNote';
import { noteTitle, notesPinnedFirst, PIN_REFUSED } from '../../lib/coach/pinnedNotes';
import './leads.css';
import { agreedPlaceOf, engagementLengths, engagementPlace, engagementPlaceLine, engagementToSave, heldWords, lengthPlace, placeLine, nextSession, openWords, sortTodos, whenWords, withHeldTyped, withSessions } from '../../lib/coach/day';
import { Back, Detail, EditCell, EditTitle, Eye, Fold, InlineLink, Line, TextLink, useCoachPortal, useEverySecond } from './parts';
import { AddSessionPanel, SessionRows } from './sessionParts';
import { QuickAddPanel, TodoList, TodoPanel } from './todoParts';
import { currentEngagement } from './clientData';
import { findClientShare } from '../../lib/coach/clientShare';
import { agreementFold, agreementSections } from '../../lib/coach/agreements';
import { signingWords } from '../../lib/billing/agreementText';
import { coachZoneOf } from '../../lib/coach/calendar';
import { clockOfInstant, dayKeyWords, dayOfInstant, deviceZone, zonePlace } from '../../lib/time';
import { TagsPanel } from './ClientPanels';
import { FieldPanel } from './Settings';
import NameNote from './NameNote';
import LinksToSend from './LinksToSend';
import SendTool from './SendTool';
import ClientCards from './money/ClientCards';
import { agreementRows, somethingWaiting } from '../../lib/coach/money';
import { waitPageLine, waitState, withWait } from '../../lib/coach/agreementWaits';
import { ownerFirst } from '../../lib/coach/orgAsks';
import { ExportStatus } from '../../components/DataExport';
import { EXPORT_WORDS } from '../../lib/dataExport/words';
import { useDataExport } from '../../lib/dataExport/useDataExport';

// The coach's own words for an export's status (the Friday pack 2, part 3).
const COACH_EXPORT_WORDS = Object.freeze({
  ...EXPORT_WORDS,
  making: 'We’re preparing the data. It’s usually ready in under a minute.',
  slow: 'It’s taking more than a minute, so we’ll email you a link when it’s ready. Keep this page open until it’s ready.',
  saved: 'The data has downloaded.',
  savedPartly: 'The data has downloaded, but some parts couldn’t be read just now. The read me in it lists them, so try again to add them.',
  ready: 'The data is ready, but the email didn’t go. Save it now to download it.',
  unkept: 'The data is ready, but it can’t be kept for a link just now. Save it now to download it.',
  problem: 'The data didn’t download. Check your connection and try again.',
});
import { countFigure, countWords } from '../../lib/coach/numbers';

// A client's page (M11: Sam, Leo, Marcus, Priya and Jordan): the Mission, the next session (run 3), sessions to go,
// then folding sections that remember what was left open. Sessions and recaps (each session opens After a call) and
// the coach's own to-dos for this client came with run 2. Fix list 1 (h; Tim, 30 Nov, 14:16): one page, the overview
// alone (no Overview and Everything switch), with "Search Nadia's history" under the name and the main button: one
// plain word search over the client's sessions and summaries, private notes, to-dos, files, agreements, invoices and
// emails, each result opening its item (src/lib/coach/clientSearch.js; ClientHistory below).

const SAVE_PROBLEM = 'That didn’t save. Check your connection and try again.';
const PIN = <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 1.5l5 5-2.2.7-2.6 2.6.3 3.2-1 1L5.5 10.5 1.5 14.5M5.5 10.5L2 7l1-1 3.2.3 2.6-2.6z" /></svg>;
const MAX_FILE = 50 * 1024 * 1024;
// The brief before a call (its own file): opened from the next session.
const BriefPanel = lazy(() => import('./Brief'));

function useDone() {
  const toast = useToast();
  return async (work, message = 'Saved', onUndo) => {
    try {
      const status = await work();
      toast.saved({ message: status === 'queued' ? 'Will sync' : message, onUndo, long: true });
      return true;
    } catch (error) {
      toast.error(error?.message && !/fetch|network/i.test(error.message) ? error.message : SAVE_PROBLEM);
      return false;
    }
  };
}

// The engagement panel and its parts (follow-up 16's form, split in follow-up 17 so Add a client's set-up asks the same
// questions): ./engagementParts.jsx.
export { draftFrom, EngagementPanel } from './engagementParts';

/** "45 or 90 minutes, by phone, on +44 7700 900123": what a client books in their engagement (item 61, 118). */
export function bookedAsWords(engagement, versions = []) {
  const lengths = engagementLengths(engagement);
  // B541: an agreement signed for "Zoom or in person" is said in its own words, never just "On Zoom".
  const place = engagementPlaceLine(engagementPlace(engagement), agreedPlaceOf(engagement, versions));
  return `${lengths.length > 1 ? `${lengths.slice(0, -1).join(', ')} or ${lengths[lengths.length - 1]}` : lengths[0]} minutes, ${place.charAt(0).toLowerCase()}${place.slice(1)}`;
}

// ---------------------------------------------------------------- A time zone edited in place (12:45)
/**
 * The client's time zone as a value ("Chicago · 08:14"), or "Add" in grey; tapped, ZoneSearch opens right there with
 * the cursor in it, and picking a place saves it (Saved, with Undo). Escape or leaving the search puts it back.
 */
function ZoneCell({ profile, readerZone, onChange, label = 'Time zone', field = 'time_zone', clearWords = null }) {
  const [editing, setEditing] = useState(false);
  const wrap = useRef(null);
  useEffect(() => { if (editing) wrap.current?.querySelector('input')?.focus(); }, [editing]);
  const zone = profile[field] || null;
  const place = profile[`${field}_place`] || null;
  const words = zone ? `${place || zonePlace(zone)} · ${clockOfInstant(new Date().toISOString(), zone)}` : '';
  if (!editing) {
    return <button type="button" className={`cc-cell${words ? '' : ' cc-cell--empty'}`} aria-label={`${label}, ${words || 'empty'}. Edit`} onClick={() => setEditing(true)}>{words || 'Add'}</button>;
  }
  return (
    <div ref={wrap} className="cc-org-cell" onBlur={(e) => { if (!wrap.current?.contains(e.relatedTarget)) setTimeout(() => setEditing(false), 0); }}
      onKeyDown={(e) => { if (e.key === 'Escape') setTimeout(() => setEditing(false), 0); }}>
      <ZoneSearch label={label} zone={zone} place={place} readerZone={readerZone} onChange={(picked) => { setEditing(false); onChange(picked); }} />
      {/* The travel zone ends with a tap (SC5): back on their own time zone. */}
      {clearWords && zone && <TextLink onClick={() => { setEditing(false); onChange({ zone: null, place: null }); }}>{clearWords}</TextLink>}
    </div>
  );
}

// ---------------------------------------------------------------- About them
function AboutPanel({ open, onClose, profile, about }) {
  const { userId, coach } = useCoachPortal();
  const done = useDone();
  const [f, setF] = useState({});
  const [problem, setProblem] = useState(null);
  useEffect(() => { if (open) { setF({ day: about?.birthday_day ? String(about.birthday_day) : '', month: about?.birthday_month ? String(about.birthday_month) : '', partner: about?.partner || '', children: about?.children || '', other: about?.other || '' }); setProblem(null); } }, [open, about]);
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m, i) => ({ value: String(i + 1), label: m }));
  const save = async () => {
    const day = clean(f.day) === '' ? null : Number(f.day);
    const month = f.month ? Number(f.month) : null;
    if ((day == null) !== (month == null)) { setProblem('A birthday needs its day and its month.'); return; }
    if (day != null && (!Number.isInteger(day) || day < 1 || day > new Date(2024, month, 0).getDate())) { setProblem('That day isn’t in that month.'); return; }
    const row = { profile_id: profile.id, coach_id: coach.id, birthday_day: day, birthday_month: month, partner: clean(f.partner).slice(0, 120) || null, children: clean(f.children).slice(0, 240) || null, other: String(f.other || '').trim().slice(0, 2000) || null };
    if (await done(() => saveRow(userId, 'client_about', row), 'Saved', () => (about ? saveRow(userId, 'client_about', about) : removeRow(userId, 'client_about', keyOf('client_about', row))))) onClose();
  };
  const first = firstName(profile.name);
  return (
    <SlidePanel draftKey={`about:${profile?.id}`} open={open} onClose={onClose} title={`About ${first}`} titleAside={<Eye sentence="Only you can see this." />} footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" onClick={save}>Save my edit</Button></div>}>
      <div className="cc-field cc-two">
        <TextField label="Birthday, day" inputMode="numeric" value={f.day || ''} onChange={(e) => { setF({ ...f, day: e.target.value }); setProblem(null); }} />
        <Dropdown label="Month" placeholder="Choose a month" options={months} value={f.month || null} onChange={(v) => { setF({ ...f, month: v }); setProblem(null); }} />
      </div>
      <div className="cc-field"><TextField label="Partner" value={f.partner || ''} maxLength={120} onChange={(e) => setF({ ...f, partner: e.target.value })} /></div>
      <div className="cc-field"><TextField label="Children" value={f.children || ''} maxLength={240} onChange={(e) => setF({ ...f, children: e.target.value })} /></div>
      <div className="cc-field"><TextBox label="Other" value={f.other || ''} maxLength={2000} onChange={(v) => setF({ ...f, other: v })} /></div>
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
    </SlidePanel>
  );
}

// ---------------------------------------------------------------- the page
/** The price's label: a block of hours priced as the block reads "Price for the block" (cycle 25), never "Package price". */
const priceLabelOf = (e) => (e?.kind === 'hours' && unitOfRow(e) === 'package' ? 'Price for the block' : PRICE_LABELS[unitOfRow(e)]);

export default function ClientPage() {
  const id = idFromAddress(useParams().id); // any case in the address (tidy follow-up 4)
  const navigate = useNavigate();
  const toast = useToast();
  const done = useDone();
  const portal = useCoachPortal();
  const { userId, coach, isOwner, coaches, state, clients, organisations, tags, fields, settings, todayKey, reloadCoaches, sessions: allSessions, sessionPeople, sessionsOlder, todos } = portal;
  const { emails, partial, agreements = [], agreementVersions = [] } = portal;
  useCoachFirstLoaded(userId);
  const profile = clients.find((p) => p.id === id) || null;
  // Every one of this client's sessions at once, on a first visit to the device too (057: the older ones otherwise follow later).
  useEffect(() => { if (id) ensureClientSessions(userId, id); }, [userId, id]);

  const foldsKey = deviceKey('cache', userId, 'coach-folds');
  const [folds, setFolds] = useState(() => readJson(foldsKey) || {});
  const toggle = (key) => setFolds((f) => { const next = { ...f, [key]: !f[key] }; writeJson(foldsKey, next); return next; });
  const [panel, setPanel] = useState(null);
  const [pdfProblem, setPdfProblem] = useState(null);
  const [addingProject, setAddingProject] = useState(false);
  const [engDraft, setEngDraft] = useState(null);
  const [field, setField] = useState(null);
  const [note, setNote] = useState('');
  const [noteProblem, setNoteProblem] = useState(null);
  const [typedName, setTypedName] = useState('');
  const [deleteProblem, setDeleteProblem] = useState(null);
  // The search lives in the address (?q=), so opening a result and pressing the browser's Back comes back to the same
  // search and its results (the break-it tester); typing replaces the entry rather than adding one a letter.
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const setQ = (v) => setParams((now) => { const next = new URLSearchParams(now); if (v) next.set('q', v); else next.delete('q'); return next; }, { replace: true });
  const [over, setOver] = useState(false);
  const [share, setShare] = useState({ for: null, shared: null });
  const [openTodo, setOpenTodo] = useState(null);
  const [openMail, setOpenMail] = useState(null);
  const [briefId, setBriefId] = useState(null);
  const [briefAsked, setBriefAsked] = useState(false);
  const fileRef = useRef(null);
  const busy = useRef(false);
  // The client's Export (the Friday pack 2, part 3): the hook here, with every other hook; its maker is set below.
  const exportMaker = useRef(null);
  const clientExport = useDataExport(useCallback(() => exportMaker.current(), []), { profileId: id });
  // One tap from Past clients: back in the list, with a new engagement to fill in.
  const location = useLocation();
  useEffect(() => {
    if (location.state?.open !== 'engagement') return;
    setEngDraft(draftFrom(null));
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state?.open]);
  // Today's "View the invoice" (Phase 6b run 1), and any page that opens a client at a kind of thing: the search, with
  // that kind's word typed in (fix list 1, h: the search replaced Everything and its kind filter).
  useEffect(() => {
    const word = location.state?.search;
    if (!word) return;
    navigate(`${location.pathname}?q=${encodeURIComponent(String(word))}`, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state?.search]);

  const data = useMemo(() => {
    if (!profile) return null;
    const engagements = rowsOf(state, 'engagements').filter((e) => e.profile_id === profile.id);
    const engagement = currentEngagement(engagements, { profileId: profile.id });
    return {
      engagements, engagement,
      packs: rowsOf(state, 'engagement_packs'),
      projects: engagement ? rowsOf(state, 'engagement_projects').filter((p) => p.engagement_id === engagement.id).sort((a, b) => (a.position || 0) - (b.position || 0)) : [],
      entries: rowsOf(state, 'time_entries'),
      notes: rowsOf(state, 'client_notes').filter((n) => n.profile_id === profile.id && n.coach_id === coach.id).sort((a, b) => String(b.noted_on).localeCompare(String(a.noted_on)) || String(b.created_at).localeCompare(String(a.created_at))),
      files: rowsOf(state, 'client_files').filter((f) => f.profile_id === profile.id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))),
      about: rowsOf(state, 'client_about').find((a) => a.profile_id === profile.id && a.coach_id === coach.id) || null,
      links: rowsOf(state, 'coach_tag_links').filter((l) => l.item_kind === 'client' && l.item_id === profile.id),
      values: rowsOf(state, 'coach_field_values'),
      requests: rowsOf(state, 'client_view_requests').filter((r) => r.profile_id === profile.id),
    };
  }, [state, profile, coach.id]);

  // Cycle 8 (14:22 §2, h1): an agreement asked for while Funded by waited for the owner opens by itself here once the
  // organisation is added (126 links the engagement), once; a wait that no longer applies is let go quietly.
  const wait = useMemo(() => (profile && !partial ? waitState({ profile, engagements: data?.engagements || [], organisations, agreements }) : null), [profile, partial, data, organisations, agreements]);
  const waitActed = useRef(null);
  useEffect(() => {
    if (!wait || wait.state === 'wait' || !profile || waitActed.current === profile.id) return;
    waitActed.current = profile.id;
    saveRow(userId, 'client_profiles', { ...profile, getting_started: withWait(profile, null) }).catch(() => {});
    if (wait.state === 'open') navigate(`/coach/agreements/new?for=client:${profile.id}&engagement=${wait.engagement.id}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wait?.state, profile?.id]);

  // What the client shares (their Mission, their latest week score), through the checked function of 032. The
  // Overview waits for it, so the Mission card and the score never push the page down once drawn (tidy follow-up 4,
  // part 2, item 1); the device's copy draws it at once on a return visit and is refreshed quietly.
  const linked = profile?.user_id || null;
  const shareKey = deviceKey('cache', userId, 'coach-client-shares');
  const keptShares = useMemo(() => readJson(shareKey) || {}, [shareKey]);
  const keptShare = linked && Object.prototype.hasOwnProperty.call(keptShares, linked) ? keptShares[linked] : undefined;
  const shareKnown = !linked || share.for === linked || keptShare !== undefined;
  const shared = !linked ? null : share.for === linked ? share.shared : keptShare ?? null;
  const shareName = profile?.name || '';
  useEffect(() => {
    if (!linked) return undefined;
    let live = true;
    findClientShare((name, args) => supabase.rpc(name, args), linked, shareName).then((r) => {
      if (!live) return;
      if (r.known) writeJson(shareKey, { ...(readJson(shareKey) || {}), [linked]: r.shared });
      // Not reachable (offline): the copy stays, or nothing is shown, rather than holding the Overview.
      const kept = (readJson(shareKey) || {})[linked];
      setShare({ for: linked, shared: r.known ? r.shared : kept ?? null });
    }).catch(() => { if (live) setShare({ for: linked, shared: (readJson(shareKey) || {})[linked] ?? null }); });
    // A slow answer holds the Overview for at most 2 seconds: then the page draws without the Mission and score,
    // which join it when they come (UI tester, tidy follow-up 4: a 6-second read held every fold).
    const late = setTimeout(() => { if (live) setShare((s) => (s.for === linked ? s : { for: linked, shared: (readJson(shareKey) || {})[linked] ?? null })); }, 2000);
    return () => { live = false; clearTimeout(late); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked, shareKey]);

  const running = runningEntry(rowsOf(state, 'time_entries').filter((e) => e.coach_id === coach.id));
  const now = useEverySecond(Boolean(running));

  // B44: a record that only carries an open lead's quote isn't a client yet: its page is the lead's.
  const quoteLead = quoteLeadOf(portal.leads, id);
  if (quoteLead) return <Navigate to={`/coach/leads/${quoteLead.id}`} replace />;
  // The owner opening an associate's client: the admin view (follow-up 5, item 10), never "isn't in your list".
  const adminRow = !profile && isOwner ? (portal.admin || []).find((a) => a.profile_id === id) || null : null;
  if (adminRow) return <AdminClient row={adminRow} />;
  if (!profile && isOwner && !portal.adminReady) {
    // Every coach's clients couldn't be read (offline, with no copy here): the calm error with Try again, never a
    // crosshair for ever (break-it tester, follow-up 5).
    return (
      <div className="cc-page"><div className="cc-col">
        {portal.adminFailed ? (
          <div className="cc-role-problem">
            <ErrorMessage>This client didn’t load. Check your connection and try again.</ErrorMessage>
            <Button variant="primary" onClick={reloadCoaches}>Try again</Button>
          </div>
        ) : <Loading label="Loading the client" />}
      </div></div>
    );
  }
  if (!profile || !data) {
    return (
      <div className="cc-page"><div className="cc-col">
        <Back onClick={() => navigate('/coach/clients')} />
        <PageHeader title="Client" />
        <p className="cc-quiet">This client isn’t in your list any more.</p>
      </div></div>
    );
  }

  const first = firstName(profile.name);
  const { engagement, packs, entries, notes, files, about, links, values, projects, requests } = data;
  // Sessions left follows each recorded session (day.js's withSessions); the kept row itself is never saved from here to change the count.
  const mySessions = allSessions.filter((x) => x.profile_id === profile.id);
  const counted = withSessions(engagement, allSessions, sessionPeople, sessionsOlder);
  const sessions = sessionsLeft(counted, packs);
  const next = nextSession(mySessions, () => true, portal.now);
  // The last coaching session that happened (M28 "client": Last session), and whether a new agreement can start now.
  const last = mySessions.filter((x) => (x.kind || 'coaching') === 'coaching' && Date.parse(x.starts_at) < new Date(portal.now).getTime() && !['cancelled', 'rearranged'].includes(x.outcome))
    .sort((x, y) => Date.parse(y.starts_at) - Date.parse(x.starts_at))[0] || null;
  const myTodos = sortTodos(todos.filter((t) => t.profile_id === profile.id && !t.done_at));
  // Saved for any reason but a typed count, the engagement carries the count as it stands now (never the one it was loaded with).
  const asKept = (e) => engagementToSave(e, allSessions, sessionPeople, sessionsOlder);
  const typeHeld = (total) => done(() => saveRow(userId, 'engagements', withHeldTyped(engagement, total, counted.sessions_recorded)), 'Saved', () => saveRow(userId, 'engagements', asKept(engagement)));
  const credit = timeCredit(engagement, packs, entries, now, mySessions);
  const pinned = notes.filter((n) => n.pinned).slice(0, 3);
  const org = organisations.find((o) => o.id === profile.organisation_id) || null;
  const contacts = quickContacts(profile);
  const started = gettingStarted(profile, { engagement, sessionsHeld: counted?.sessions_held || 0 });
  const save = (change, message) => done(() => saveRow(userId, 'client_profiles', { ...profile, ...change }), message, () => saveRow(userId, 'client_profiles', profile));
  const birthday = birthdaysOn(about ? [about] : [], [profile], todayKey).length > 0;
  const tagNames = links.map((l) => tags.find((t) => t.id === l.tag_id)?.name).filter(Boolean);

  // ---- notes
  const addNote = async (e) => {
    e.preventDefault();
    if (!clean(note)) { setNoteProblem('Type your note to carry on.'); return; }
    if (busy.current) return; // one note a press
    busy.current = true;
    const row = { id: newId(), profile_id: profile.id, coach_id: coach.id, body: note.trim().slice(0, 4000), noted_on: todayKey, pinned: false };
    try {
      if (await done(() => saveRow(userId, 'client_notes', row), 'Note added', () => removeRow(userId, 'client_notes', row.id))) { setNote(''); setNoteProblem(null); }
    } finally { busy.current = false; }
  };
  const pin = (n, on) => {
    if (on && pinned.length >= 3) { toast.say(PIN_REFUSED); return; }
    done(() => saveRow(userId, 'client_notes', { ...n, pinned: on }), on ? 'Pinned to the top' : 'Unpinned', () => saveRow(userId, 'client_notes', n));
  };

  // ---- time credit
  const clock = async (projectId) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const at = new Date().toISOString();
      if (running && running.engagement_id === engagement.id && (running.project_id || null) === projectId) {
        const ended = { ...running, ended_at: at };
        await done(() => saveRow(userId, 'time_entries', ended), `Clocked out. ${minutesWords(minutesClocked([ended], {}))} added`, () => saveRow(userId, 'time_entries', running));
      } else {
        const pairs = [];
        if (running) pairs.push(['time_entries', { ...running, ended_at: at }]);
        const row = { id: newId(), engagement_id: engagement.id, project_id: projectId, coach_id: coach.id, started_at: at, ended_at: null };
        pairs.push(['time_entries', row]);
        await done(() => saveRows(userId, pairs), 'Clocked in', async () => { await removeRow(userId, 'time_entries', row.id); if (running) await saveRow(userId, 'time_entries', running); });
      }
    } finally { busy.current = false; }
  };
  const addProject = async (name) => {
    const row = { id: newId(), engagement_id: engagement.id, name: clean(name).slice(0, 120), position: projects.length };
    await done(() => saveRow(userId, 'engagement_projects', row), 'Project added', () => removeRow(userId, 'engagement_projects', row.id));
  };

  // ---- files, both ways
  const addFiles = async (list) => {
    const picked = [...(list || [])];
    if (!picked.length) return;
    if (coachReadyNow() !== true) { toast.show(NEEDS_049); return; }
    for (const file of picked) {
      if (file.size > MAX_FILE) { toast.show(`${file.name} is over 50 MB, so it wasn’t added.`); continue; }
      const fid = newId();
      const path = `${profile.id}/${fid}-${file.name.replace(/[^\w.\- ]+/g, '_').slice(0, 120)}`;
      const { error } = await supabase.storage.from('client-files').upload(path, file, { upsert: false });
      if (error) { toast.error('That file didn’t upload. Check your connection and try again.'); continue; }
      const row = { id: fid, profile_id: profile.id, name: file.name.slice(0, 200), storage_path: path, size_bytes: file.size, mime: file.type || null, added_by: 'coach', added_by_user: userId };
      await done(() => saveRow(userId, 'client_files', row), 'File added', async () => { await removeRow(userId, 'client_files', fid); await supabase.storage.from('client-files').remove([path]); });
    }
  };
  const openFile = async (f) => {
    const { data: signed, error } = await supabase.storage.from('client-files').createSignedUrl(f.storage_path, 60);
    if (error || !signed?.signedUrl) { toast.error('That file didn’t open. Check your connection and try again.'); return; }
    window.open(signed.signedUrl, '_blank', 'noopener');
  };

  // ---- More
  // Export (the Friday pack 2, part 3): one ZIP of what this coach holds about the client, made on this device from the
  // coach's own copy (read under the coach rules with the code), with the signed agreements' PDFs; no money files
  // when an organisation pays (src/lib/dataExport/coach.js). Past a minute it's emailed to the coach as a link (083).
  const makeExport = async () => {
    const [{ collectClient }, { zipOf }, { loadSignedPdf }] = await Promise.all([
      import('../../lib/dataExport/coach.js'), import('../../lib/dataExport/collect.js'), import('../../lib/coaching/agreements.js'),
    ]);
    const got = await collectClient({
      profile, organisation: org?.name || null, engagements: data.engagements, packs, time: entries, notes, about, files,
      tags: tagNames, fields: fields.map((f) => ({ name: f.name, value: fieldValue(f, values, profile.id) })),
      sessions: allSessions, actions: rowsOf(state, 'coach_session_actions'), agreements, versions: agreementVersions,
      invoices: rowsOf(state, 'invoices'), coachFirst: coach.display_first_name || '',
      // The coach's own clock (the shown zone, time-zones.md rule 12).
      clock: (v) => `${dayOfInstant(v)} ${clockOfInstant(v)}`, when: (v) => `${dayKeyWords(dayOfInstant(v), { today: todayKey })}, ${clockOfInstant(v)}`,
      agreementPdf: (v) => loadSignedPdf({ id: v.id, version: v.version }),
    });
    const zip = zipOf(got, { coach: true, day: todayKey, zone: coachZoneOf(settings, deviceZone()) });
    saveRow(userId, 'data_requests', { id: newId(), coach_id: coach.id, profile_id: profile.id, person_name: profile.name, kind: 'export', requested_on: todayKey, done_at: new Date().toISOString() }).catch(() => {});
    return zip;
  };
  exportMaker.current = makeExport;
  const remove = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      await deleteClient(userId, state, profile, typedName);
      toast.show('Deleted');
      navigate('/coach/clients', { replace: true });
    } catch (error) {
      setDeleteProblem(error.message || SAVE_PROBLEM);
    } finally { busy.current = false; }
  };
  const move = async (toId) => {
    const to = coaches.find((c) => c.coach_id === toId);
    try {
      const from = await moveClient(userId, profile.id, toId);
      reloadCoaches();
      toast.saved({ message: `${first} moved to ${to.first_name}`, long: true, onUndo: () => moveClient(userId, profile.id, from).then(reloadCoaches).catch(() => {}) });
      navigate('/coach/clients');
    } catch (error) { toast.error(error.message || SAVE_PROBLEM); }
  };
  const viewAsk = viewAskState(requests, portal.now);
  const invite = async () => {
    if (busy.current) return; // one request per press
    busy.current = true;
    try {
      const answer = await inviteClient(userId, profile);
      // B54 (cycle 5): the tick only when the email went (or a preview, which never sends); otherwise the toast has no
      // tick, and Getting started says it didn't go with Send the invite.
      if (answer?.sent || answer?.reason === 'preview') toast.saved({ message: inviteWords(first, answer), long: true });
      else toast.error(inviteWords(first, answer));
      setPanel(null);
    } catch (error) { toast.error(error?.message || SAVE_PROBLEM); } finally { busy.current = false; }
  };
  const askToView = () => done(() => saveRow(userId, 'client_view_requests', { id: newId(), profile_id: profile.id, coach_id: coach.id, asked_at: new Date().toISOString(), answered_at: null, allowed: null, expires_at: null }), `${first} has been asked`);

  const saveField = (f, typed) => {
    const row = fieldFromTyped(f, typed);
    if (row === undefined) { toast.show(f.kind === 'number' ? 'Type a number to carry on.' : f.kind === 'date' ? 'Choose a day to carry on.' : 'Choose one from the list to carry on.'); return false; }
    const key = { field_id: f.id, item_id: profile.id };
    const before = values.find((v) => v.field_id === f.id && v.item_id === profile.id) || null;
    done(() => (row === null ? removeRow(userId, 'coach_field_values', keyOf('coach_field_values', key)).then(() => 'saved') : saveRow(userId, 'coach_field_values', { ...key, coach_id: coach.id, value_text: null, value_number: null, value_date: null, ...row })),
      'Saved', () => (before ? saveRow(userId, 'coach_field_values', before) : removeRow(userId, 'coach_field_values', keyOf('coach_field_values', key))));
    return true;
  };
  const saveText = (key, check, problemLine) => (typed) => {
    const v = clean(typed);
    if (v && check && !check(v)) { toast.show(problemLine); return false; }
    save({ [key]: v || null });
    return true;
  };

  // 12:45: About's partner, children and other notes saved in place, with Undo.
  const saveAbout = (change) => {
    const row = { profile_id: profile.id, coach_id: coach.id, birthday_day: null, birthday_month: null, partner: null, children: null, other: null, ...(about || {}), ...change };
    return done(() => saveRow(userId, 'client_about', row), 'Saved', () => (about ? saveRow(userId, 'client_about', about) : removeRow(userId, 'client_about', keyOf('client_about', row))));
  };
  // An engagement's details change together (its kind decides which it asks: follow-up 16), so a tap on one opens its form.
  const engCell = (label, words) => <button type="button" className="cc-cell" aria-haspopup="dialog" aria-label={`${label}, ${words || 'empty'}. Edit the engagement`} onClick={() => setEngDraft(draftFrom(engagement))}>{words || 'Add'}</button>;

  const coachZone = coachZoneOf(settings, deviceZone());
  // Fix list 1 (a; the functionality tester): "Add the email" and the Contact card's details open Details, bring it
  // into view and put the cursor's focus on its Email cell, rather than opening it far below with nothing seen to happen.
  const showDetails = () => {
    if (!folds.det) toggle('det');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const cell = document.querySelector('.cc-people .cc-detail [aria-label^="Email"]');
      cell?.scrollIntoView({ block: 'center' });
      cell?.focus({ preventScroll: true });
    }));
  };
  // Agreements, settled invoices and payments (Phase 6b run 1; 061). A first visit's first screen doesn't carry them
  // (060): until the rest is in, the Agreement fold shows the loading crosshair, never nothing (rule 49).
  // B542 (cycle 39): the signed version the engagement follows, and the line where the engagement only approximates it.
  const followed = engagement?.follows_version_id ? (agreementVersions || []).find((v) => v.id === engagement.follows_version_id) || null : null;
  const engShape = approximatedShape(engagement, followed?.terms || null, followed?.settle_choice || null);
  const engApprox = approximatedLine(engagement, { terms: followed?.terms || null, choice: followed?.settle_choice || null, name: first, zone: coachZone, today: todayKey });
  const fold = agreementFold({ agreements, versions: agreementVersions, profileId: profile.id, engagement, contacts: rowsOf(state, 'organisation_contacts'), organisation: org, credit, zone: coachZone, todayKey });
  const agreementLoading = Boolean(partial) && coach061ReadyNow() !== false;
  const agreementList = agreementRows({ agreements, versions: agreementVersions, quotes: rowsOf(state, 'agreement_quotes'), profileId: profile.id, today: todayKey });
  const newAgreement = !agreementLoading && !somethingWaiting(agreementList) && wait?.state !== 'wait';
  // The opening's one main button (M28 v6 "client"; UI tester F8): New agreement, or, while one is already on its way
  // (nothing new starts then: money.js's somethingWaiting), the way to that one.
  const waitingRow = agreementLoading || newAgreement ? null : agreementList.find((r) => ['draft', 'sent', 'quote'].includes(r.state)) || null;
  const since = clientSince(data.engagements, profile);
  // Only once the agreements are in, so "No consent" never shows for a moment before the signed one arrives.
  const choiceFlags = agreementLoading ? [] : coachFlagWords(coachFlags(profile.id, agreements, agreementVersions, rowsOf(state, 'client_profiles').filter((c) => c.merged_into === profile.id).map((c) => c.id)));
  const engagementWords = engagement ? [ENGAGEMENT_KINDS.find((k) => k.value === engagement.kind)?.label, shownEngagementName(engagement.name)].filter((x, i, all) => x && all.indexOf(x) === i).join(', ') : 'None yet';
  const others = coaches.filter((c) => c.active && c.coach_id !== coach.id);

  return (
    <div className="cc-page">
      <div className="cc-col cc-people">
        <Back onClick={() => navigate(profile.status === 'past' ? '/coach/clients/past' : '/coach/clients')} to={profile.status === 'past' ? 'Past clients' : 'Clients'} />
        <PageOpening
          label={[profile.status === 'past' ? 'Past client' : since ? `Client since ${since}` : null, !isOwner && org ? org.name : null, profile.status === 'paused' ? 'Paused' : null].filter(Boolean).join(', ') || null}
          title={<EditTitle label="Client’s name" value={profile.name} onSave={(typed) => { if (!typed) { toast.show('Type their name to carry on.'); return false; } save({ name: typed.slice(0, 120) }); return true; }} />}
          line={clientLine({ first: firstName(profile.name), role: profile.job_title, city: profile.city || profile.time_zone_place, organisation: org?.name || rowsOf(state, 'coach_leads').find((l) => l.won_profile_id === profile.id)?.organisation || '' })}
          action={newAgreement ? <Button variant="primary" onClick={() => navigate(`/coach/agreements/new?for=client:${profile.id}`)}>New agreement</Button>
            : waitingRow ? <Button variant="primary" onClick={() => navigate(waitingRow.to)}>{waitingRow.state === 'draft' ? 'Carry on the draft agreement' : waitingRow.state === 'quote' ? 'Open the quote sent' : 'Open the agreement sent'}</Button> : null}
        />
        {wait?.state === 'wait' && <p className="cc-note" data-note="agreement-waits">{waitPageLine(ownerFirst(coaches) || 'the owner', wait.name, isOwner)}</p>}
        {isOwner && org && <div className="cc-links"><TextLink onClick={() => navigate(`/coach/organisations/${org.id}`)}>{org.name}</TextLink></div>}
        {/* The client's own signing choices (086; legal M4 and M5): "Don't record" and "No consent to note health
            details", from their newest signed agreement, before anything else about them. */}
        {choiceFlags.length > 0 && (
          <ul className="cc-flags" aria-label={`Before a session with ${first}`}>
            {choiceFlags.map((w) => <li key={w}>{w}</li>)}
          </ul>
        )}
        {/* 082: the client deleted their portal account. Their coaching records stay with the coach for 6 years after the
            coaching ends; the page says so, so it never reads as an active portal user (the Part 5 functionality tester). */}
        {profile.account_deleted_at && !profile.user_id && (
          <p className="cc-quiet cc-account-gone">{`${first} deleted their portal account on ${dayWords(dayOfInstant(profile.account_deleted_at), todayKey)}. Their coaching records stay here for 6 years after the coaching ends, then they’re deleted.`}</p>
        )}
        {birthday && <p className="cc-quiet">It’s <InlineLink onClick={() => setPanel('note')}>{possessive(first)}</InlineLink> birthday today.</p>}
        {pinned.length > 0 && (
          <div className="cc-pins" aria-label="Pinned notes">
            {pinned.map((n) => <p key={n.id}>{PIN}<span>{n.body}</span></p>)}
          </div>
        )}
        {/* Fix list 1 (h): under the name and the main button, the one search of everything held for this client. */}
        <ClientHistory
          q={q} setQ={setQ} profile={profile} first={first} mySessions={mySessions} notes={notes} files={files} todos={todos}
          agreementList={agreementList} zone={coachZone} isOwner={isOwner}
          onOpen={(open) => {
            if (open.type === 'session') navigate(`/coach/sessions/${open.id}`);
            else if (open.type === 'invoice') navigate(`/coach/invoices/${open.id}`);
            else if (open.type === 'todo') setOpenTodo(open.id);
            else if (open.type === 'file') { const f = files.find((x) => x.id === open.id); if (f) openFile(f); }
            else if (open.type === 'email') setOpenMail(open.id);
            else if (open.type === 'lead') navigate(`/coach/leads/${open.id}`);
            else if (open.type === 'agreement') {
              const r = agreementList.find((x) => x.id === open.id);
              // A signed one opens its own page in this tab, Download the PDF there and Back here (fix list 3, item t).
              if (r?.run1) { setPdfProblem(null); if (r.version?.status === 'signed' || r.version?.client_signed_at) navigate(r.to); else setPanel('agreement'); }
              else if (r) navigate(r.to);
            } else if (open.type === 'note') {
              // Back to the page with its Private notes open, the note in view and its words marked (B284, cycle 27:
              // Notion jumps to the match). The overview comes back once the address has changed (?q= cleared) and
              // draws in stages, so the note is scrolled to only once its place has settled, and again if it moves.
              const words = q;
              setQ('');
              if (!folds.notes) toggle('notes');
              landOnNote(`cc-note-${open.id}`, words);
            }
          }}
        />

        {!clean(q) && !shareKnown && (
          // Held until what the client shares is known, so nothing below the Mission moves once drawn (the first
          // screen waits for it too: data-first-wait).
          <div data-first-wait=""><Loading label={`Loading ${possessive(first)} overview`} /></div>
        )}
        {!clean(q) && shareKnown && (
          <div className="cc-fade" key="over">
            {shared?.mission && <Card label={`${possessive(first)} Mission`} className="cc-mission-card"><p className="cc-card-words">{shared.mission}</p></Card>}

            {(!started.complete || (profile.invited_at && !profile.user_id && profile.email)) && profile.status !== 'past' && (
              <Card label="Getting started">
                {started.rows.map((r) => {
                  if (r.key === 'invited') {
                    // Fix list 1 (a): the label once; "Not sent yet" with "Send the invite", then "Sent Mon 30 Nov" as Done.
                    const inv = inviteRow(profile, { zone: coachZone, whose: possessive(first), done: r.done });
                    return (
                      <Line key={r.key} title={r.label} small={inv.small}>
                        {inv.state && inv.action === 'again' ? (
                          // Sent, not joined: the day it went where Done would be, then Send it again beside it (under it on a phone).
                          <span className="cc-line-actions">
                            <span className={`cc-line-state${inv.good ? ' cc-line-state--good' : ''}`}>{inv.state}</span>
                            <TextLink onClick={() => setPanel('invite')}>Send it again</TextLink>
                          </span>
                        ) : inv.state ? <span className={`cc-line-state${inv.good ? ' cc-line-state--good' : ''}`}>{inv.state}</span>
                          : inv.action === 'email' ? <TextLink onClick={showDetails}>Add the email</TextLink>
                            : <TextLink onClick={() => setPanel('invite')}>Send the invite</TextLink>}
                      </Line>
                    );
                  }
                  return (
                    <Line key={r.key} title={r.label}>
                      {r.done ? <span className="cc-line-state cc-line-state--good">Done</span>
                        : r.key === 'engagement' ? <TextLink onClick={() => setEngDraft(draftFrom(null))}>Add engagement</TextLink>
                          : <TextLink aria-label={`Tick ${r.label}`} onClick={() => save({ getting_started: { ...(profile.getting_started || {}), [r.key]: true } })}>Tick as done</TextLink>}
                    </Line>
                  );
                })}
              </Card>
            )}

            {/* Polish 1, Stage C (C2; M28 v6 "client"): Agreements and Coaching sessions, Money and Contact. */}
            <ClientCards
              profile={profile} first={first} next={next} last={last} sessions={sessions} engaged={Boolean(engagement)} loading={agreementLoading}
              onBrief={(sid) => { setBriefAsked(true); setBriefId(sid); }}
              onBook={() => navigate('/coach/calendar/book', { state: { clientId: profile.id } })}
              onRun1={(version) => { setPdfProblem(null); return version?.status === 'signed' || version?.client_signed_at ? navigate(`/coach/agreements/${version.agreement_id}`) : setPanel('agreement'); }}
              pdfProblem={pdfProblem}
              onDetails={showDetails}
              whatsapp={contacts.find((c) => c.key === 'whatsapp') || null}
              imessage={contacts.find((c) => c.key === 'imessage') || null}
            />

            {/* M29: Links to send, with Copy link on every row (073). The coach's own client only. */}
            {/* None for someone who deleted their account (089 refuses new links for them too). */}
            {profile.coach_id === coach?.id && !(profile.account_deleted_at && !profile.user_id) && (
              <LinksToSend profile={profile} first={first} coachFirst={coach?.display_first_name || ''} zone={coachZone} onDetails={showDetails} />
            )}
            {/* The Friday pack, part 3 (078): Tools sent, with Send a tool. */}
            <SendTool person={{ kind: 'client', key: `client:${profile.id}`, id: profile.id, name: profile.name, email: profile.email || null, organisation: null }} />
            {/* NEXT.md 9 Dec 17:55 point 5 (186): what they saved from the coach's tool links, opening its results. */}
            <ClientToolSaves clientId={profile.id} />

            {credit && (
              // A card with one figure, and a sentence rather than a bare "0 minutes" (UI tester F8; Figure's `empty`).
              // A block of hours (cycle 25; NEXT.md 9 Dec 08:22 answer 2): "12 of 20 hours left", each held session off it.
              <Card label={engagement.kind === 'hours' ? 'Hours left' : 'Time credit left'} data-part="block-left">
                <Figure value={engagement.kind === 'hours' && credit.left > 0 ? hoursLeftParts(credit).value : minutesWords(credit.left)} unit={engagement.kind === 'hours' && credit.left > 0 ? hoursLeftParts(credit).unit : undefined} empty={credit.total ? (engagement.kind === 'hours' ? 'All the hours in this block have been used.' : 'All the time credit has been used.') : 'No time credit is set for this engagement yet.'} />
                {credit.total > 0 && credit.used > 0 && <Row name="Used so far" value={`${minutesWords(credit.used)} of ${minutesWords(credit.total)}`} />}
              </Card>
            )}

            {credit && (
              <Card label="Projects" add={<AddLink label="Add a project" expanded={addingProject} controls="cc-add-project" onClick={() => setAddingProject((v) => !v)} />} quickAdd={<QuickAdd id="cc-add-project" open={addingProject} onClose={() => setAddingProject(false)} placeholder="The project’s name" label="Add project: its name" addLabel="Add project" onAdd={(name) => addProject(name)} />}>
                {[...projects, ...(projects.length ? [] : [{ id: null, name: 'Coaching' }])].map((p) => {
                  const on = running && running.engagement_id === engagement.id && (running.project_id || null) === p.id;
                  const total = minutesClocked(entries, { engagementId: engagement.id, projectId: p.id }, now);
                  return (
                    <Line key={p.id || 'none'} title={p.name} small={on ? <>Clocked in for <span className="cc-clock">{clockWords(running.started_at, now)}</span></> : total ? `${minutesWords(total)} so far` : 'Nothing clocked yet.'}>
                      <TextLink aria-label={`${on ? 'Clock out of' : 'Clock in to'} ${p.name}`} onClick={() => clock(p.id)}>{on ? 'Clock out' : 'Clock in'}</TextLink>
                    </Line>
                  );
                })}
              </Card>
            )}

            <div className="cc-folds">
              <Fold title="Progress" open={Boolean(folds.prog)} onToggle={() => toggle('prog')} summary={shared?.latest_week_score != null ? `Performance score this week ${Math.round(shared.latest_week_score)}%` : ''}>
                {shared?.latest_week_score != null
                  ? <StatGroup className="cc-stats"><Stat label="Performance score, latest week" value={`${Math.round(shared.latest_week_score)}%`} good={shared.latest_week_score >= 85} /></StatGroup>
                  : <p className="cc-quiet">{profile.user_id ? `${first} isn’t sharing a score with you yet.` : `${first} has no portal account yet, so there is nothing to show.`}</p>}
              </Fold>
              <Fold title="Sessions and summaries" open={Boolean(folds.ses)} onToggle={() => toggle('ses')} summary={heldWords(counted)}>
                {profile.status !== 'past' && <div className="cc-fold-add"><AddLink square={false} label="Add a session" onClick={() => setPanel('session')} /></div>}
                <SessionRows sessions={mySessions} label="Sessions" dontRecord={choiceFlags.includes(DONT_RECORD)} />
                {engagement && (
                  <Line title="Sessions held" small={counted.sessions_recorded > 0 ? `${counted.sessions_recorded} recorded here, counted with the ones from before.` : 'Each session you write up is counted here.'}>
                    <span className="cc-line-actions">
                      <TextLink aria-label="One fewer session held" onClick={() => { if (counted.sessions_held > 0) typeHeld(counted.sessions_held - 1); }}>Take one off</TextLink>
                      <span className="cc-line-state">{counted.sessions_held || 0}</span>
                      <TextLink aria-label="One more session held" onClick={() => typeHeld((counted.sessions_held || 0) + 1)}>Add one</TextLink>
                    </span>
                  </Line>
                )}
                {!engagement && <p className="cc-quiet">Add an engagement to count sessions against it.</p>}
              </Fold>
              <Fold title="Private notes" eye={<Eye sentence="Only you can see these." />} open={Boolean(folds.notes)} onToggle={() => toggle('notes')} summary={!notes.length ? '' : `${countWords(notes.length, 'note')}${pinned.length ? `, ${countFigure(pinned.length)} pinned` : ''}`}>
                {notesPinnedFirst(notes).map((n) => (
                  <Line key={n.id} id={`cc-note-${n.id}`} title={noteTitle(n, dayWords(n.noted_on, todayKey))} small={n.body}>
                    <span className="cc-line-actions">
                      <TextLink aria-label={`${n.pinned ? 'Unpin' : 'Pin'} the note of ${dayWords(n.noted_on, todayKey)}`} onClick={() => pin(n, !n.pinned)}>{n.pinned ? 'Unpin' : 'Pin to the top'}</TextLink>
                      <TextLink aria-label={`Delete the note of ${dayWords(n.noted_on, todayKey)}`} onClick={() => done(() => removeRow(userId, 'client_notes', n.id).then(() => 'saved'), 'Deleted', () => saveRow(userId, 'client_notes', n))}>Delete</TextLink>
                    </span>
                  </Line>
                ))}
                <form noValidate onSubmit={addNote} className="cc-field">
                  <TextBox label="A new note" value={note} maxLength={4000} onChange={(v) => { setNote(v); setNoteProblem(null); }} />
                  {noteProblem && <p className="cc-problem" role="alert">{noteProblem}</p>}
                  <div className="cc-acts"><Button variant="outline" type="submit">Add my note</Button></div>
                </form>
              </Fold>
              <Fold title="To-dos" open={Boolean(folds.todo)} onToggle={() => toggle('todo')} summary={myTodos.length ? openWords(myTodos) : ''}
                add={<AddLink label="Add a to-do" haspopup="dialog" onClick={() => { if (!folds.todo) toggle('todo'); setPanel('todo'); }} />}>
                {myTodos.length === 0 && <p className="cc-quiet">Your own to-dos for {first} show here.</p>}
                {myTodos.length > 0 && <TodoList todos={myTodos} view="list" label={`Your to-dos for ${first}`} onOpen={setOpenTodo} />}
              </Fold>
              <Fold title="Files" eye={<Eye sentence={`You and ${first} can see these.`} shared />} open={Boolean(folds.files)} onToggle={() => toggle('files')} summary={files.length ? countWords(files.length, 'file') : ''}>
                {files.map((f) => (
                  <Line key={f.id} title={f.name} small={`Added by ${f.added_by === 'client' ? first : 'you'}, ${dayWords(dayOfInstant(f.created_at), todayKey)}`}>
                    <span className="cc-line-actions">
                      <TextLink aria-label={`Open ${f.name}`} onClick={() => openFile(f)}>Open</TextLink>
                      {f.added_by_user === userId && <TextLink aria-label={`Delete ${f.name}`} onClick={() => done(async () => { await removeRow(userId, 'client_files', f.id); await supabase.storage.from('client-files').remove([f.storage_path]); return 'saved'; }, 'Deleted')}>Delete</TextLink>}
                    </span>
                  </Line>
                ))}
                <div
                  className={`cc-drop${over ? ' cc-drop--over' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                  onDragLeave={() => setOver(false)}
                  onDrop={(e) => { e.preventDefault(); setOver(false); addFiles(e.dataTransfer.files); }}
                >
                  Drag files here to share them with {first}.
                </div>
                <div className="cc-acts"><TextLink onClick={() => fileRef.current?.click()}>Add file</TextLink></div>
                <input ref={fileRef} className="cc-hidden-file" type="file" multiple tabIndex={-1} aria-hidden="true" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
              </Fold>
              {/* On a first visit the agreement is read with the rest: the folds after it wait with it, so its place
                  going when there is none never moves a fold drawn under it (tidy follow-up 4, part 2, item 1). */}
              {!agreementLoading && (
                <>
                <Fold title="Engagement" open={Boolean(folds.eng)} onToggle={() => toggle('eng')} summary={engagementWords}>
                  {engagement ? (
                    <>
                      {/* B492 (cycle 37): what's signed is what's billed; the engagement says it follows the agreement signed.
                          B542 (cycle 39): where it can only approximate what was signed, the invoicing lines say so instead
                          (approximatedLine), once. */}
                      {!(isOwner && engApprox) && followsLine(engagement, { zone: coachZone, today: todayKey }) && <p className="cc-quiet cc-eng-follows" data-part="engagement-follows">{followsLine(engagement, { zone: coachZone, today: todayKey })}</p>}
                      <Detail label="Kind" edit>{engCell('Kind', ENGAGEMENT_KINDS.find((k) => k.value === engagement.kind)?.label)}</Detail>
                      {engagement.name && <Detail label="Name" edit>{engCell('Name', shownEngagementName(engagement.name))}</Detail>}
                      {sessions && <Detail label="Coaching sessions" edit>{engCell('Coaching sessions', sessionsLineWords({ total: sessions.total, minutes: engagement.default_minutes, everyWeeks: engagement.every_weeks }))}</Detail>}
                      {/* Item 61 (118): the lengths the client books and where, as their engagement says. */}
                      <Detail label="Booked as" edit>{engCell('Booked as', bookedAsWords(engagement, agreementVersions))}</Detail>
                      {credit && engagement.kind !== 'hours' && <Detail label="Time credit">{`${minutesWords(credit.total)}, ${minutesWords(credit.left)} left`}</Detail>}
                      {/* A block of hours (cycle 25): "12 of 20 hours left", each held session off it. */}
                      {credit && engagement.kind === 'hours' && <Detail label="Hours left">{hoursLeftLine(credit)}</Detail>}
                      {engagement.price_minor != null && engagement.currency && <Detail label={priceLabelOf(engagement)} edit>{engCell(priceLabelOf(engagement), moneyText(Number(engagement.price_minor), engagement.currency))}</Detail>}
                      {engagement.funded_by && (
                        <Detail label="Funded by">
                          {isOwner && engagement.organisation_id && organisations.some((o) => o.id === engagement.organisation_id)
                            ? <InlineLink onClick={() => navigate(`/coach/organisations/${engagement.organisation_id}`)}>{engagement.funded_by}</InlineLink>
                            : engagement.funded_by}
                        </Detail>
                      )}
                      {engagement.starts_on && <Detail label="Starts" edit>{engCell('Starts', dayWords(engagement.starts_on, todayKey))}</Detail>}
                      {engagement.ends_on && <Detail label="Ends" edit>{engCell('Ends', dayWords(engagement.ends_on, todayKey))}</Detail>}
                      {engagement.invoicing && <Detail label="Invoiced" edit>{engCell('Invoiced', engShape ? `${engShape[0].toUpperCase()}${engShape.slice(1)}` : INVOICING.find((o) => o.value === engagement.invoicing)?.label)}</Detail>}
                      {isOwner && <EngagementInvoicing engagement={engagement} profile={profile} approx={engApprox} />}
                      <div className="cc-acts">
                        {/* B195 (cycle 24): the rows open the form, and a visible way in says so (HubSpot's pencil): the panel's own name. */}
                        <TextLink data-action="edit-engagement" onClick={() => setEngDraft(draftFrom(engagement))}>Edit engagement</TextLink>
                        {offersPack(engagement, packs) && <TextLink onClick={() => setPanel('pack')}>Add session pack</TextLink>}
                        <TextLink onClick={() => done(() => saveRow(userId, 'engagements', asKept({ ...engagement, status: 'ended' })), 'Engagement ended', () => saveRow(userId, 'engagements', asKept(engagement)))}>End this engagement</TextLink>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="cc-quiet">{first} has no engagement running.</p>
                      <div className="cc-fold-add"><AddLink square={false} label="Add an engagement" onClick={() => setEngDraft(draftFrom(null))} /></div>
                    </>
                  )}
                </Fold>
                <Fold title={`About ${first}`} eye={<Eye sentence="Only you can see this." />} open={Boolean(folds.about)} onToggle={() => toggle('about')} summary={about?.birthday_day ? `Birthday ${birthdayWords(about.birthday_month, about.birthday_day)}` : ''}>
                  {/* 12:45: each edited where it shows; the birthday's day and month change together, in their own sheet. */}
                  {!about && <p className="cc-quiet">A birthday, the people who matter to them, anything you want to remember.</p>}
                  <Detail label="Birthday" edit><button type="button" className={`cc-cell${about?.birthday_day ? '' : ' cc-cell--empty'}`} aria-haspopup="dialog" aria-label={`Birthday, ${about?.birthday_day ? birthdayWords(about.birthday_month, about.birthday_day) : 'empty'}. Edit`} onClick={() => setPanel('about')}>{about?.birthday_day ? birthdayWords(about.birthday_month, about.birthday_day) : 'Add'}</button></Detail>
                  <Detail label="Partner" edit><EditCell label="Partner" value={about?.partner || ''} onSave={(typed) => { saveAbout({ partner: clean(typed).slice(0, 120) || null }); return true; }} /></Detail>
                  <Detail label="Children" edit><EditCell label="Children" value={about?.children || ''} onSave={(typed) => { saveAbout({ children: clean(typed).slice(0, 240) || null }); return true; }} /></Detail>
                  <Detail label="Other" edit><EditCell label="Other" kind="long" value={about?.other || ''} onSave={(typed) => { saveAbout({ other: String(typed || '').trim().slice(0, 2000) || null }); return true; }} /></Detail>
                </Fold>
                <Fold title="Details" open={Boolean(folds.det)} onToggle={() => toggle('det')} summary={tagNames.join(', ')}>
                  <Detail label="Email" edit><EditCell label="Email" value={profile.email || ''} onSave={saveText('email', (v) => isEmail(v.toLowerCase()), 'That email doesn’t look right. Check it and try again.')} /></Detail>
                  <Detail label="Mobile" edit><EditCell label="Mobile" value={profile.mobile || ''} onSave={(typed) => { const v = clean(typed).replace(/[\s()-]/g, ''); if (v && !/^\+[0-9]{6,15}$/.test(v)) { toast.show('Type the number with its country code, such as +44 7700 900123.'); return false; } save({ mobile: v || null }); return true; }} /></Detail>
                  <Detail label="Role" edit><EditCell label="Role" value={profile.job_title || ''} onSave={saveText('job_title')} /></Detail>
                  <Detail label="City" edit><EditCell label="City" value={profile.city || ''} onSave={saveText('city')} /></Detail>
                  <Detail label="Referred by" edit><EditCell label="Referred by" value={profile.referred_by || ''} onSave={saveText('referred_by')} /></Detail>
                  <Detail label="Time zone" edit><ZoneCell profile={profile} readerZone={coachZoneOf(settings, deviceZone())} onChange={({ zone, place }) => save({ time_zone: zone, time_zone_place: place })} /></Detail>
                  {/* SC5 (171): a client away has their travel zone, picked here or kept from their own "Use Chicago time"
                      (ZoneAsk.jsx); shown once 171 has given the row its column. */}
                  {Object.prototype.hasOwnProperty.call(profile, 'travel_zone') && (
                    <Detail label="Travelling" edit><ZoneCell profile={profile} label="Travelling" field="travel_zone" clearWords={`${first} is home again`} readerZone={coachZoneOf(settings, deviceZone())} onChange={({ zone, place }) => save({ travel_zone: zone, travel_zone_place: place })} /></Detail>
                  )}
                  {fields.map((f) => {
                    const v = fieldValue(f, values, profile.id);
                    return <Detail key={f.id} label={f.name} edit><EditCell label={f.name} value={v} words={fieldWords(f, v, todayKey)} kind={f.kind} options={f.options || []} onSave={(typed) => saveField(f, typed)} /></Detail>;
                  })}
                  <Detail label="Tags" edit><button type="button" className={`cc-cell${tagNames.length ? '' : ' cc-cell--empty'}`} aria-label={`Tags, ${tagNames.join(', ') || 'none'}. Edit`} onClick={() => setPanel('tags')}>{tagNames.join(', ') || 'Add'}</button></Detail>
                  {/* B158: named by what it adds, so it never reads as a second, unlabelled add under Tags' own "Add". */}
                  <div className="cc-fold-add"><AddLink square={false} label="Add field" onClick={() => setField({ id: newId(), name: '', kind: 'text', optionsText: '' })}>Add field</AddLink></div>
                  <div className="cc-field"><SwitchRow label="Frequent traveller" note={`Session emails say the calendar invite moves with ${first}.`} checked={profile.frequent_traveller === true} onChange={(on) => save({ frequent_traveller: on })} /></div>
                  {profile.status !== 'past' && <div className="cc-field"><SwitchRow label="Paused" note="A paused client stays in your list, in the board’s Paused column." checked={profile.status === 'paused'} onChange={(on) => save({ status: on ? 'paused' : 'active' })} /></div>}
                </Fold>
                <Fold title="More" open={Boolean(folds.more)} onToggle={() => toggle('more')} summary="Suggest a question, view as client, close, export or delete">
                  <div className="cc-links">
                    {profile.user_id && profile.status !== 'past' && <TextLink onClick={() => setPanel('question')}>Suggest a question</TextLink>}
                    {profile.user_id && (!viewAsk || viewAsk.state === 'no') && <TextLink onClick={askToView}>Ask to view {possessive(first)} portal</TextLink>}
                    {profile.status === 'past'
                      ? <TextLink onClick={() => save({ status: 'active', ended_on: null }, `${first} is back in your clients`).then(() => setEngDraft(draftFrom(null)))}>Start a new engagement</TextLink>
                      : <TextLink onClick={() => navigate(`/coach/clients/${profile.id}/close`)}>Start the guided close</TextLink>}
                    <TextLink onClick={clientExport.busy ? undefined : clientExport.start}>{clientExport.busy ? `Preparing ${possessive(first)} data` : `Export ${possessive(first)} data`}</TextLink>
                    <TextLink onClick={() => { setTypedName(''); setDeleteProblem(null); setPanel('delete'); }}>Delete {possessive(first)} data</TextLink>
                  </div>
                  {profile.user_id && viewAsk?.state === 'yes' && <p className="cc-quiet" role="status">{first} said yes. You can view what {first} shares until {clockOfInstant(viewAsk.until)}.</p>}
                  {profile.user_id && viewAsk?.state === 'asked' && <p className="cc-note" role="status">{first} has been asked, and the answer will show here.</p>}
                  {profile.user_id && viewAsk?.state === 'no' && <p className="cc-note" role="status">{first} said no.</p>}
                  {profile.user_id && <p className="cc-note">{first} is asked first. A yes lets you view for 30 minutes.</p>}
                  <ExportStatus state={clientExport.state} saveNow={clientExport.saveNow} words={COACH_EXPORT_WORDS} />
                  {isOwner && others.length > 0 && (
                    <div className="cc-field"><Dropdown label="Move to a coach" placeholder="Choose a coach" options={others.map((c) => ({ value: c.coach_id, label: c.full_name || c.first_name }))} value={null} onChange={move} /></div>
                  )}
                </Fold>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <EngagementPanel draft={engDraft} setDraft={setEngDraft} profile={profile} />
      {profile.user_id && <SuggestQuestionPanel open={panel === 'question'} onClose={() => setPanel(null)} clientUserId={profile.user_id} first={first} />}
      <AboutPanel open={panel === 'about'} onClose={() => setPanel(null)} profile={profile} about={about} />
      <TagsPanel profile={panel === 'tags' ? profile : null} onClose={() => setPanel(null)} />
      <FieldPanel draft={field} setDraft={setField} />
      <NameNote profile={panel === 'note' ? profile : null} reason="It’s their birthday today." onClose={() => setPanel(null)} />
      <PackPanel open={panel === 'pack'} onClose={() => setPanel(null)} engagement={engagement} />
      <AddSessionPanel open={panel === 'session'} onClose={() => setPanel(null)} profile={profile} engagement={engagement} />
      <QuickAddPanel open={panel === 'todo'} onClose={() => setPanel(null)} defaults={{ profile_id: profile.id }} />
      <TodoPanel id={openTodo} onClose={() => setOpenTodo(null)} />
      <EmailPanel email={openMail ? (emails || []).find((e) => e.id === openMail) || null : null} onClose={() => setOpenMail(null)} />
      <AgreementPanel open={panel === 'agreement' && Boolean(fold)} onClose={() => setPanel(null)} version={fold?.version || null} profile={profile} coach={coach} />
      {briefAsked && <Suspense fallback={null}><BriefPanel sessionId={briefId} onClose={() => setBriefId(null)} /></Suspense>}
      <SlidePanel
        open={panel === 'invite'}
        onClose={() => setPanel(null)}
        title={inviteWent(profile) && !profile.user_id ? 'Send the invite again' : 'Invite to the portal'}
        footer={<div className="cc-panel-foot"><TextLink onClick={() => setPanel(null)}>Not now</TextLink><Button variant="primary" onClick={invite}>{inviteWent(profile) && !profile.user_id ? 'Send it again' : `Invite ${first}`}</Button></div>}
      >
        <p className="cc-quiet">{first} gets an email at <span className="ds-address">{profile.email}</span>, with a link to create their account. The link works for 7 days{inviteWent(profile) && !profile.user_id ? ', and the one sent before stops working' : ''}.</p>
        <p className="cc-note">When {first} accepts in The Clarity Portal, their account joins this page and you become their coach.</p>
      </SlidePanel>
      <SlidePanel
        open={panel === 'delete'}
        onClose={() => setPanel(null)}
        title={`Delete ${possessive(first)} data`}
        footer={<div className="cc-panel-foot"><TextLink onClick={() => setPanel(null)}>Keep it</TextLink><Button variant="primary" onClick={remove}>Delete {possessive(first)} data</Button></div>}
      >
        <p className="cc-quiet">Everything on this page goes, and it can’t be undone. Invoices stay for 6 years, as the law requires.</p>
        <div className="cc-field"><TextField label={`Type ${profile.name} to confirm`} value={typedName} autoComplete="off" onChange={(e) => { setTypedName(e.target.value); setDeleteProblem(null); }} /></div>
        {deleteProblem && <p className="cc-problem" role="alert">{deleteProblem}</p>}
      </SlidePanel>
    </div>
  );
}

/**
 * The agreement's full text in the side panel (Phase 6b run 1): its sections as sent, for a version waiting to be
 * signed. A signed version opens the agreement's own page instead, with Download the PDF there (fix list 3, item t).
 */
function AgreementPanel({ open, onClose, version, profile, coach }) {
  const sections = version ? agreementSections(version, { clientName: profile.name, clientEmail: profile.email || '', coachName: coach.full_name || coach.display_first_name || '' }) : [];
  return (
    <SlidePanel open={open} onClose={onClose} title={signingWords('').pdfTitle}>
      {sections.length === 0 && <p className="cc-quiet">The full text of this agreement isn’t here yet.</p>}
      <div className="cc-agreement-text">
        {sections.map((c) => (
          <section key={c.key}>
            {c.title && <h3>{c.title}</h3>}
            {c.paragraphs.map((line, i) => <p key={`${c.key}:${i}`}>{line}</p>)}
          </section>
        ))}
      </div>
    </SlidePanel>
  );
}

function PackPanel({ open, onClose, engagement }) {
  const { userId, todayKey } = useCoachPortal();
  const done = useDone();
  const [sessions, setSessions] = useState('');
  const [hours, setHours] = useState('');
  const [problem, setProblem] = useState(null);
  useEffect(() => { if (open) { setSessions(''); setHours(''); setProblem(null); } }, [open]);
  const add = async () => {
    const s = clean(sessions) === '' ? null : Number(sessions);
    const h = clean(hours) === '' ? null : Number(hours);
    if (s == null && h == null) { setProblem('Type the sessions or the hours in this pack to carry on.'); return; }
    if ((s != null && (!Number.isInteger(s) || s < 1 || s > 1000)) || (h != null && !(h > 0 && h <= 10000))) { setProblem('Type a whole number of sessions, or the hours.'); return; }
    const row = { id: newId(), engagement_id: engagement.id, sessions: s, minutes: h == null ? null : Math.round(h * 60), bought_on: todayKey };
    if (await done(() => saveRow(userId, 'engagement_packs', row), 'Pack added', () => removeRow(userId, 'engagement_packs', row.id))) onClose();
  };
  return (
    <SlidePanel draftKey={`session-pack:${engagement?.id || 'new'}`} open={open} onClose={onClose} title="Add session pack" footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" onClick={add}>Add the pack</Button></div>}>
      <div className="cc-field cc-two">
        <TextField label="Sessions" inputMode="numeric" value={sessions} onChange={(e) => { setSessions(e.target.value); setProblem(null); }} />
        <TextField label="Or hours of time credit" inputMode="decimal" value={hours} onChange={(e) => { setHours(e.target.value); setProblem(null); }} />
      </div>
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
      <p className="cc-note">A pack adds to what’s left on this engagement.</p>
    </SlidePanel>
  );
}

/**
 * "Search Nadia's history" (fix list 1, h; the client search mock-up's result rows): under the page's opening, one box;
 * while something is typed the overview steps aside for the results, newest first, each a row naming the item, its
 * kind and day, and the words around the match, opening the item. Only what this coach's own reads hold for this
 * client is searched (clientSearch.js), so another coach's client can never show here.
 */
function ClientHistory({ q, setQ, profile, first, mySessions, notes, files, todos, agreementList, zone, onOpen, isOwner }) {
  const { todayKey, sessionNotes = [], agreements = [], invoices = [], emails = [], emailLinks = [], leads = [], leadEvents = [], callTypes = [], state, organisations = [] } = useCoachPortal();
  const carried = useMemo(() => carriedTimeline(leadEvents, leads, profile.id), [leadEvents, leads, profile.id]);
  const leadHistory = useMemo(() => leadTimeline(carried, { emails, todayKey, callNames: Object.fromEntries(callTypes.map((t) => [t.key, t.name])) }), [carried, emails, todayKey, callTypes]);
  // B285: their own invoices, and the funding organisation's for their coaching ("To Tessaline Partners").
  const engagementRows = useMemo(() => rowsOf(state, 'engagements'), [state]);
  const theirInvoices = useMemo(() => historyInvoices({ profileId: profile.id, invoices, agreements, engagements: engagementRows, organisations, clientName: profile.name }), [profile.id, profile.name, invoices, agreements, engagementRows, organisations]);
  // Built once something is typed, and again only when what it reads changes, never for each letter (the tester).
  const typing = Boolean(clean(q));
  const items = useMemo(() => (typing ? clientHistory({
    profileId: profile.id, person: profile, zone, todayKey, sessions: mySessions, sessionNotes, notes, todos, files, emails, emailLinks,
    leadHistory, leadOf: (eventId) => carried.find((e) => e.id === eventId)?.lead_id || null,
    agreements: agreementList.map((r) => ({ ...r, at: agreements.find((a) => a.id === r.id)?.created_at || null })),
    invoices: theirInvoices,
  }) : []), [typing, profile, zone, todayKey, mySessions, sessionNotes, notes, todos, files, emails, emailLinks, agreementList, agreements, theirInvoices, leadHistory, carried]);
  const { userId } = useCoachPortal();
  // Meaning too (client-search.md): what's close in meaning follows what matches the words, by Supabase's own model.
  const meaningItems = useMemo(() => items.map((i) => ({ key: historyMeaningKey(i), title: i.title, words: i.body })), [items]);
  const { vectors, queryVector } = useMeaning(meaningItems, q, { ownerId: userId });
  const found = useMemo(() => {
    const byWords = searchHistory(items, q, { todayKey });
    return [...byWords, ...historyByMeaning(items, byWords, { vectors, queryVector, todayKey, closeness, min: MEANING_MIN })];
  }, [items, q, todayKey, vectors, queryVector]);
  const [all, setAll] = useState(false);
  const shown = all ? found : found.slice(0, FIRST_RESULTS);
  const typed = clean(q);
  const label = `Search ${possessive(first)} history`;
  const hits = (list) => list.map((p, i) => (p.hit ? <mark key={i} className="cc-hist-hit">{p.text}</mark> : <span key={i}>{p.text}</span>));
  return (
    <div className="cc-hist">
      <SearchField label={label} placeholder={label} value={q} onChange={(v) => { setAll(false); setQ(v); }} />
      <p className="ds-sr" aria-live="polite">{typed ? resultsWords(found.length) : ''}</p>
      {typed && (
        <Card label={found.length ? resultsWords(found.length) : 'Results'} className="cc-hist-card" id="cc-hist-card">
          {found.length === 0 ? (
            <Empty>{`Nothing in ${possessive(first)} history matches “${typed}”.`}</Empty>
          ) : (
            <Rows label={`${possessive(first)} history`}>
              {shown.map((r) => (
                <Row
                  key={r.key}
                  className="cc-hist-row"
                  name={<span className="cc-hist-name">{hits(r.titleParts)}</span>}
                  sub={<>{r.kindLine}{r.snippet && <span className="cc-hist-snip">{hits(r.snippet)}</span>}</>}
                  label={r.open.type === 'lead' && !(isOwner && r.open.id) ? undefined : `${r.title}, ${r.kindLine}. Open it`}
                  onClick={r.open.type === 'lead' && !(isOwner && r.open.id) ? undefined : () => onOpen(r.open)}
                />
              ))}
            </Rows>
          )}
          {found.length > FIRST_RESULTS && (
            <div className="cc-acts"><MoreLink bare aria-expanded={all} aria-controls="cc-hist-card" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${found.length}`}</MoreLink></div>
          )}
          {found.length === 0 && <p className="cc-note">{emptyHistoryHint(typed)}</p>}
        </Card>
      )}
    </div>
  );
}

/** "September 2025": the month the client's first engagement started, or the month they were added. */
function clientSince(engagements, profile) {
  const starts = (engagements || []).map((e) => e.starts_on).filter((d) => /^\d{4}-\d{2}-\d{2}/.test(String(d || ''))).sort();
  let key = starts[0] || null;
  if (!key && profile?.created_at) {
    const at = parseDbTimestamp(profile.created_at);
    if (at && !Number.isNaN(at.getTime())) key = dayOfInstant(at);
  }
  if (!key) return null;
  const [y, m] = String(key).split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

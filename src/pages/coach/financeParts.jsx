import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRefusalInView } from './refusalInView.js';
import { reminderPauseFor, reminderPauseKey } from '../../lib/billing/invoicePayer.js';
import { AddButton, Bar, Button, Card, ChartTips, Chevron, DatePicker, Figure, Dropdown, IconButton, InlineChoice, SlidePanel, SwitchRow, TextField, tipProps, useIsPhone, useToast } from '../../components/design';
import { loadCoach, newId, noteRows, removeRow, rowNow, rowsOf, saveChange, saveRow, saveRows } from '../../lib/coach/store';
import { ask as askServer } from '../../lib/agreements/askClient';
import { SUPERSEDED_MESSAGE } from '../../lib/friendlyError';
import { supabase } from '../../lib/supabase';
import { keptAssociateSessions, loadFinanceAssociateSessions } from '../../lib/coach/associateSessions';
import { takeFinanceOpening } from '../../lib/coach/earlyScreen';
import { draftDue, draftForm, editLinesFor, lockedWords, financeModel, invoiceNo, invoiceTitle, invoiceWho, overdueWords, paidDay, reminderLines, resendQuestion, dayWordsFrom, typedInvoiceLines, undoOf, amountProblem, poundsFromTyped, typedPounds, withReadyLine, blankInvoiceLine } from '../../lib/coach/financeData';
import { MAX_LINES } from '../../lib/billing/invoiceLines';
import { CardHead, MoreLink, Row, Rows } from '../../components/design/Blocks';
import { useNavigate } from 'react-router-dom';
import { pendingInvoiceWords } from '../../lib/agreements/orgInvoice';
import { orgInvoiceRows, scheduledProfiles } from '../../lib/agreements/duringAgreement';
import { coachZoneOf } from '../../lib/coach/calendar';
import { deviceZone } from '../../lib/time/index.js';
import { useMoneyBack } from './orgBilling/MoneyBack';
import { downloadKeptInvoice } from './orgBilling/invoicePdfDownload';
import { coachBilling, receiptProblem, uploadReceipt } from '../../lib/coach/financeActions';
import { moneyWords, owedMinor, sentWithinADay } from '../../lib/billing/money';
import { CURRENCY, CURRENCY_OPTIONS, toMajor } from '../../lib/agreements/currency';
import { dueStart } from '../../lib/billing/dueDate';
import { currencyChoice, orgMadeWithCurrency } from '../../lib/billing/invoiceCurrency';
import { addMonths, cashAxisLabels, DEFAULT_SECTORS, financialYear, monthKey, lastOneOffGroup, offeredGroups, PAID_BY_WORDS, paidByOf, retiredGroupLine } from '../../lib/finance/index.js';
import { TextLink, useCoachPortal, useGreyLineNow } from './parts';
import { CurrencyEdit } from './engagementParts';
import { useRates } from './agreements/builderParts';
import { NO_RATE, TYPE_THE_RATE, paidColumns, paidInPounds, paidLine, typedRateOf } from '../../lib/finance/paidIn';
import { copyText, invoiceShareText } from '../../lib/oneClick/copy';

// Finances' shared parts (Phase 6b run 2; M11 C4 to C9): the data every tab reads, the months chart, the cash flow's
// line, a row with a figure at its right, who an invoice or payment is for, a receipt, and the invoice panels
// (a draft waiting to send, an overdue one, a new one), which Overview and Invoices both open. Every sum is
// src/lib/finance's (through financeData.js); nothing here works a figure out.

/** The settings row as the page uses it: the database's, or 062's defaults until it is there. */
export function settingsOf(row, coachId) {
  return { coach_id: coachId, year_start_month: 5, minimum_minor: 200000, targets_mode: 'each', tax_share_percent: 25, keep_above_minor: null,
    bank_balance_minor: null, bank_checked_at: null, no_shows_paid: false, vat_registered: false, vat_registered_on: null, cash_months: 6, ...(row || {}) };
}

/** Clients' and organisations' names by id (the owner's own clients, and every coach's from the admin list). */
export function useNames() {
  const { admin, clients, organisations } = useCoachPortal();
  return useMemo(() => {
    const person = {};
    for (const a of admin || []) person[a.profile_id] = a.name;
    for (const c of clients || []) person[c.id] = c.name;
    const org = {};
    for (const o of organisations || []) org[o.id] = o.name;
    return { person, org };
  }, [admin, clients, organisations]);
}

/** Everything Finances shows, worked out once per change to the rows it reads. */
/**
 * Associates' booked and held sessions (058's owner view: time and length only), 3 months back to a year ahead, for
 * their pay in the forecast: the device's copy at once, then the database's. Finances, Today's Finances line and
 * Settings, Coaches all read them here, so their figures always agree (UI tester, run 2).
 */
export function useAssociateSessions(userId, enabled = true, { withAnswered = false } = {}) {
  const [assoc, setAssoc] = useState(() => (enabled ? keptAssociateSessions(userId) : []));
  // Whether this visit's read has answered (or couldn't be made): Finances' first screen waits for it (rule 49).
  const [answered, setAnswered] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    setAssoc(keptAssociateSessions(userId));
    loadFinanceAssociateSessions(userId).then((rows) => { if (live && rows) setAssoc(rows); }).catch(() => {})
      .finally(() => { if (live) setAnswered(true); });
    return () => { live = false; };
  }, [userId, enabled]);
  return withAnswered ? { rows: assoc, answered } : assoc;
}

// 062's associate_month_minutes, by account and month, read at most once every 5 minutes (each Finances tab and Today
// ask for the same months). In memory only: numbers, never a client or a time.
const minutesRead = new Map();
const MINUTES_FRESH_MS = 5 * 60 * 1000;

/** The months whose delivered minutes Finances needs: this financial year so far, and the 3 before this month (the average). */
export function minutesMonths(todayKey, startMonth) {
  const now = monthKey(todayKey);
  const fy = financialYear(todayKey, startMonth).months.filter((m) => m <= now);
  return [...new Set([addMonths(now, -3), addMonths(now, -2), addMonths(now, -1), ...fy])].sort();
}

/**
 * Each associate's delivered minutes for `months` from 062's associate_month_minutes (the owner with the code), as
 * { 'YYYY-MM': rows }: only the months that answered, so a month that couldn't be read (offline, or 062 not there yet)
 * quietly falls back to 058's reading of the sessions.
 */
export function useMonthMinutesMap(userId, months, enabled = true, { withAnswered = false } = {}) {
  const key = (months || []).join(',');
  const [map, setMap] = useState(() => {
    const out = {};
    for (const m of months || []) { const hit = minutesRead.get(`${userId}#${m}`); if (hit?.rows) out[m] = hit.rows; }
    return out;
  });
  // The months this visit's reads have answered for (or couldn't be read): Finances' first screen waits for them.
  const [answeredKey, setAnsweredKey] = useState(null);
  useEffect(() => {
    if (!enabled || !userId || !key) return undefined;
    let live = true;
    const now = Date.now();
    // The months Finances' first screen asked for as the app opened (earlyScreen.js), once: their answers count here.
    const early = takeFinanceOpening(userId, 'minutes');
    const takeEarly = early ? Promise.resolve(early).then((byMonth) => {
      if (!(byMonth instanceof Map)) return;
      for (const [m, promise] of byMonth) {
        const k = `${userId}#${m}`;
        if (minutesRead.has(k)) continue;
        const entry = { at: now, promise, rows: null };
        minutesRead.set(k, entry);
        promise.then((rows) => { if (rows) entry.rows = rows; else if (minutesRead.get(k) === entry) minutesRead.delete(k); });
      }
    }).catch(() => {}) : Promise.resolve();
    takeEarly.then(() => Promise.all(key.split(',').map((m) => {
      const k = `${userId}#${m}`;
      const hit = minutesRead.get(k);
      if (hit && now - hit.at < MINUTES_FRESH_MS) return hit.promise.then((rows) => [m, rows]);
      const promise = Promise.resolve(supabase.rpc('associate_month_minutes', { p_month: `${m}-01` }))
        .then(({ data, error }) => (!error && Array.isArray(data) ? data : null)).catch(() => null);
      const entry = { at: now, promise, rows: hit?.rows ?? null };
      minutesRead.set(k, entry);
      promise.then((rows) => { if (rows) entry.rows = rows; else if (minutesRead.get(k) === entry) minutesRead.delete(k); });
      return promise.then((rows) => [m, rows]);
    }))).then((pairs) => {
      if (!live) return;
      setMap(Object.fromEntries(pairs.filter(([, rows]) => Array.isArray(rows))));
      setAnsweredKey(key);
    });
    return () => { live = false; };
  }, [userId, key, enabled]);
  return withAnswered ? { map, answered: answeredKey === key } : map;
}

export function useFinance({ includeLikely = false } = {}) {
  const portal = useCoachPortal();
  const { userId, coach, todayKey } = portal;
  const { rows: assoc, answered: assocIn } = useAssociateSessions(userId, true, { withAnswered: true });
  const settings = useMemo(() => settingsOf(portal.financeSettings, coach.id), [portal.financeSettings, coach.id]);
  const months = [3, 6, 12].includes(Number(settings.cash_months)) ? Number(settings.cash_months) : 6;
  const startMonth = Number(settings.year_start_month) || 5;
  const wanted = useMemo(() => minutesMonths(todayKey, startMonth), [todayKey, startMonth]);
  const { map: monthMinutes, answered: minutesIn } = useMonthMinutesMap(userId, wanted, Boolean(portal.isOwner), { withAnswered: true });
  const model = useMemo(() => financeModel({ ...portal, financeSettings: settings, associateSessions: assoc, monthMinutes }, { today: todayKey, months, includeLikely, nowMs: Date.now() }),
    [settings, portal.payments, portal.creditNotes, portal.invoices, portal.agreementVersions, portal.orgDeals, portal.coaches, portal.statements, portal.outgoings,
      portal.deadlines, portal.leads, portal.leadStages, portal.financeTargets, assoc, monthMinutes, todayKey, months, includeLikely]);
  const names = useNames();
  const sectors = (portal.financeSectors || []).length ? portal.financeSectors.map((s) => s.name) : [...DEFAULT_SECTORS];
  // A first visit's first screen (store.js's partial 'finances'; coach rule 49): the figures wait for associates' pay to
  // be known (the coach list, their sessions and each month's minutes), so none of them shows a figure that then changes.
  const waiting = Boolean(portal.partial) && (!portal.coachesIn || !assocIn || (Boolean(portal.isOwner) && !minutesIn));
  return { ...portal, settings, months, model, names, sectors, associateSessions: assoc, waiting };
}

/**
 * Save, then the toast with Undo for 10 seconds (coach rule 5); the calm line when it can't. A save refused because the
 * row changed in another tab or device since (store.js saveChange) says so, and the page shows the newest row.
 */
export function useDone() {
  const toast = useToast();
  return async (work, message = 'Saved.', onUndo) => {
    try {
      const status = await work();
      if (status === 'superseded') { toast.error(SUPERSEDED_MESSAGE); return false; }
      toast.saved({ message: status === 'queued' ? 'Will sync' : message, onUndo, long: true });
      return true;
    } catch (error) {
      toast.error(error?.message || 'That didn’t save. Check your connection and try again.');
      return false;
    }
  };
}

/**
 * Saves only the settings a panel changed (062's one row a coach), onto the row as it is now, never the panel's older
 * copy; refused when the row moved on since `basedOn` (its updated_at as the panel opened it). Undo puts back only
 * those settings.
 */
export function useSaveSettings() {
  const { userId, coach } = useCoachPortal();
  const done = useDone();
  return (change, message = 'Saved.', { basedOn } = {}) => {
    const key = { coach_id: coach.id };
    const was = settingsOf(rowNow(userId, 'finance_settings', key), coach.id);
    return done(() => saveChange(userId, 'finance_settings', key, change, { basedOn }), message, () => saveChange(userId, 'finance_settings', key, undoOf(change, was)));
  };
}

/** A section heading with something quiet at its right (M11's "Share of income, November", "£1,810/month"). */
export function FinPart({ title, aside, asideHide = true, add, children, className = '' }) {
  // A card (polish 1, rule 13): the label at its padding, anything quiet (a figure, Edit, How to read the chart) and
  // "+ Add" (rule 10) at the label's right without moving it, rows under it with hairlines.
  const right = (aside || add) ? (
    <span className="fin-head-right">
      {aside && <span className={`fin-head-aside${asideHide ? ' fin-hide-phone' : ''}`}>{aside}</span>}
      {add}
    </span>
  ) : null;
  return (
    <Card label={title} add={right} className={`cc-part fin-part ${className}`.trim()}>
      {children}
    </Card>
  );
}

/**
 * Finances' headline figures (rule 13 and Tim's walk: one 24px figure to a card): each figure its own card, its name as
 * the card's label, the figure 24px light with its unit 16px grey, and its bar under it. Side by side on a laptop, one
 * per line on a phone. `items`: [{ label, value, unit?, bar?, empty? }]; a bare £0 reads as the item's `empty`
 * sentence (rule 16)
 */
export function FinFigures({ items }) {
  return (
    <div className={`fin-figs fin-figs--${items.length}`}>
      {items.map((i) => (
        <Card key={i.label} label={i.label} className="fin-fig-card">
          <Figure value={i.value} unit={i.unit || undefined} empty={i.empty} />
          {i.bar != null && <Bar value={i.bar} />}
          {/* One quiet line under the figure (B126's "£413 in · £800 refunded", Secured ahead's day). */}
          {i.note && <p className="cc-note fin-fig-note">{i.note}</p>}
        </Card>
      ))}
    </div>
  );
}

/**
 * A row (rule 14): its title, quiet facts under it, and a figure (or a link) at its right in grey; on a phone the figure
 * goes under the title. `onClick` makes the whole row open its item.
 */
export function FigRow({ title, facts = [], value, onClick, label, children, className = '', keep = [], drops = null }) {
  const line = useRef(null);
  useGreyLineNow(line); // trimmed as it is drawn, so the first screen shows the line the whole page keeps (coach rule 49)
  // A fact that only repeats the title (a group called Marketing holding one outgoing called Marketing) is left out.
  // `keep`: facts never left out on a phone, the line wrapping instead (a part-settled invoice's number and amounts).
  // `drops` (B431, cycle 33): each fact's place in the order a phone leaves them out (the highest first), where it isn't
  // simply their order; given beside `facts`, one number each.
  const kept = new Set(keep.filter(Boolean));
  const shown = facts.map((f, i) => [f, Array.isArray(drops) && Number.isFinite(drops[i]) ? drops[i] : i]).filter(([f]) => Boolean(f))
    .filter(([f]) => typeof f !== 'string' || typeof title !== 'string' || f.trim().toLowerCase() !== title.trim().toLowerCase());
  const inner = (
    <>
      <span className="ds-li-name fin-row-words">
        {title}
        {shown.length > 0 && <small ref={line} className="ds-li-sub fin-row-facts" data-grey-line>{shown.map(([f, drop], i) => <span key={`${i}:${f}`} data-drop={drop} data-keep={kept.has(f) ? '' : undefined}>{f}</span>)}</small>}
      </span>
      {/* A row that opens something ends in the row's chevron, on the name's line at every width (walk item 20). */}
      {onClick ? <span className="ds-li-value fin-row-value">{value != null && value !== '' && <span>{value}</span>}<Chevron direction="right" /></span>
        : value != null && value !== '' && <span className="ds-li-value fin-row-value">{value}</span>}
      {children}
    </>
  );
  if (!onClick) return <div className={`ds-li fin-row ${className}`.trim()}>{inner}</div>;
  return <button type="button" className={`ds-li ds-li--go fin-row fin-row--go ${className}`.trim()} onClick={onClick} aria-label={label}>{inner}</button>;
}

/** The readout's words in the shared pop-up: the figure first and larger, then when, then the rest. */
function readoutTip(readout) {
  const [when, value, ...extra] = String(readout).split(', ');
  return value ? tipProps({ value, when, extra }) : tipProps({ value: when });
}

/**
 * The months chart (M11 C4): twelve bars, or the running total as a line, with each month's own target as a short
 * dashed line, a month at its target in mint, a past month under the minimum as a soft coral outline, this month in
 * the text colour with its projected part dashed, and months to come as dashed outlines. Every bar reads out.
 */
export function IncomeChart({ chart, mode }) {
  const isPhone = useIsPhone();
  const max = chart.scaleMax || 1;
  const pct = (v) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;
  const running = mode === 'running';
  const points = chart.bars.map((b, i) => ({ x: ((i + 0.5) / chart.bars.length) * 100, paid: b.paid, all: b.paid + b.projected, target: b.target, state: b.state }));
  const y = (v) => 100 - Math.max(0, Math.min(100, (v / max) * 100));
  const solid = points.filter((p) => p.state !== 'future').map((p) => `${p.x},${y(p.paid)}`).join(' ');
  const nowAt = points.findIndex((p) => p.state === 'current');
  const dashed = points.filter((p, i) => i >= Math.max(0, nowAt) && p.all > 0).map((p) => `${p.x},${y(p.state === 'current' ? p.all : p.all)}`).join(' ');
  const targets = points.filter((p) => p.target).map((p) => `${p.x},${y(p.target)}`).join(' ');
  return (
    <ChartTips className="fin-chart-wrap">
      <div className={`fin-chart${running ? ' fin-chart--running' : ''}${chart.line ? ' fin-chart--labelled' : ''}`}>
        {running && (
          <svg className="fin-chart-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {targets && <polyline className="fin-line fin-line--target" points={targets} vectorEffect="non-scaling-stroke" />}
            {dashed && <polyline className="fin-line fin-line--projected" points={dashed} vectorEffect="non-scaling-stroke" />}
            {solid && <polyline className="fin-line fin-line--paid" points={solid} vectorEffect="non-scaling-stroke" />}
          </svg>
        )}
        {chart.bars.map((b) => {
          const cls = ['fin-bar', `fin-bar--${b.state}`, b.reached ? 'fin-bar--reached' : '', b.belowMinimum ? 'fin-bar--low' : ''].filter(Boolean).join(' ');
          return (
            <span key={b.month} className={cls} {...readoutTip(b.readout)}>
              {!running && b.projected > 0 && <i className="fin-bar-projected" style={{ height: pct(b.projected) }} />}
              {!running && b.paid > 0 && <i className="fin-bar-paid" style={{ height: pct(b.paid) }} />}
              {!running && b.target > 0 && <em className="fin-bar-target" style={{ bottom: pct(b.target) }} />}
            </span>
          );
        })}
        {chart.line && (
          <div className={`fin-chart-line${running ? ' fin-chart-line--target' : ''}`} style={{ bottom: pct(chart.line.value) }}>
            <span data-chart-label>{chart.line.words}</span>
          </div>
        )}
      </div>
      <div className="fin-chart-x" aria-hidden="true">
        {chart.bars.map((b) => <span key={b.month}>{isPhone ? b.letter : b.label}</span>)}
      </div>
    </ChartTips>
  );
}

/** The cash flow's line (M11 C6): today, then each month's end, with the dotted soft coral "Keep above" line. */
export function CashChart({ cash }) {
  const pts = [{ key: 'today', label: 'Today', value: cash.cashNow, readout: cash.todayReadout }, ...cash.rows.map((r) => ({ key: r.month, label: r.label.startsWith('Rest of ') ? r.label.slice(8, 11) : r.label.slice(0, 3), value: r.cash, readout: r.readout }))];
  const values = [...pts.map((p) => p.value), cash.keepAbove];
  const hi = Math.max(...values, 1);
  const lo = Math.min(...values, 0);
  const span = hi - lo || 1;
  const x = (i) => (i / (pts.length - 1 || 1)) * 100;
  const y = (v) => 8 + (1 - (v - lo) / span) * 84;
  const line = pts.map((p, i) => `${x(i)},${y(p.value)}`).join(' ');
  // The month labels never overlap (10:45 item 4: "Today" sat on "Dec"): which show is measured at the row's width.
  const axis = useRef(null);
  const [axisWidth, setAxisWidth] = useState(0);
  useLayoutEffect(() => {
    const el = axis.current;
    if (!el) return undefined;
    const measure = () => setAxisWidth(el.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const shown = cashAxisLabels(pts.map((p) => p.label), axisWidth || 320);
  return (
    <ChartTips className="fin-cash-wrap">
      <div className="fin-cash">
        <svg className="fin-chart-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline className="fin-line fin-line--projected" points={line} vectorEffect="non-scaling-stroke" />
        </svg>
        {cash.known !== false && <div className="fin-keep" style={{ top: `${y(cash.keepAbove)}%` }}><span data-chart-label>{`Keep above ${moneyWords(Math.round(cash.keepAbove / 100) * 100)}`}</span></div>}
        {pts.map((p, i) => <span key={p.key} className={`fin-dot${i === 0 ? ' fin-dot--now' : ''}`} style={{ left: `${x(i)}%`, top: `${y(p.value)}%` }} {...readoutTip(p.readout)} />)}
      </div>
      <div ref={axis} className="fin-cash-x" aria-hidden="true">
        {pts.map((p, i) => <span key={p.key} className={i === 0 ? 'fin-x-first' : i === pts.length - 1 ? 'fin-x-last' : undefined} style={{ left: `${x(i)}%` }} hidden={!shown[i]}>{p.label}</span>)}
      </div>
    </ChartTips>
  );
}

/**
 * B270: the one client or organisation whose name is exactly these words (case and spaces aside), as a pick, or null
 * when none or more than one is. A restored draft's name only ever comes back as the pick it was.
 */
export function restoredPick(words, clients = [], organisations = []) {
  const want = String(words || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!want) return null;
  const same = (n) => String(n || '').replace(/\s+/g, ' ').trim().toLowerCase() === want;
  const hits = [
    ...(organisations || []).filter((o) => same(o.name)).map((o) => ({ kind: 'org', id: o.id, name: o.name, sector: o.sector })),
    ...(clients || []).filter((c) => c.status !== 'past' && same(c.name)).map((c) => ({ kind: 'person', id: c.id, name: c.name, sector: c.sector })),
  ];
  return hits.length === 1 ? hits[0] : null;
}

/** Who an invoice or a payment is for: a client or an organisation, found as it is typed; a bank payment may name anyone. */
export function WhoPicker({ label, value, onChange, anyName = false, detail = null, canAddOrg = false }) {
  // B44 (cycle 8): New invoice's search offers clients, never a record that only carries a lead's quote.
  const { pickClients: clients, organisations } = useCoachPortal();
  const [q, setQ] = useState(value?.name || '');
  const [open, setOpen] = useState(false);
  useEffect(() => { setQ(value?.name || ''); }, [value?.name]);
  const typed = q.trim().toLowerCase();
  const found = useMemo(() => {
    // B198 (cycle 23): a name typed into Add bank payment is held as the value with each key, so only a picked client or
    // organisation stops the search (it never did for a typed name, so nobody was ever suggested).
    if (!typed || (value && value.kind !== 'name' && value.name === q)) return [];
    const people = (clients || []).filter((c) => c.status !== 'past' && String(c.name || '').toLowerCase().includes(typed)).slice(0, 5).map((c) => ({ kind: 'person', id: c.id, name: c.name, sector: c.sector }));
    const orgs = (organisations || []).filter((o) => String(o.name || '').toLowerCase().includes(typed)).slice(0, 5).map((o) => ({ kind: 'org', id: o.id, name: o.name, sector: o.sector }));
    // Invoicing 0021 and 0048 (NEXT.md 9 Dec 18:22 answer 5; Stripe adds a customer from its own invoice): a name that
    // isn't an organisation yet is offered as one, made when the invoice is saved or sent ("Add “…” as a new organisation",
    // Add client's words, OrganisationPick.jsx).
    const exact = (organisations || []).some((o) => String(o.name || '').trim().toLowerCase() === typed);
    const add = canAddOrg && !exact ? [{ kind: 'org', id: null, newName: q.replace(/\s+/g, ' ').trim().slice(0, 120), name: q.replace(/\s+/g, ' ').trim().slice(0, 120) }] : [];
    return [...[...orgs, ...people].slice(0, 8), ...add];
  }, [typed, clients, organisations, value, q, canAddOrg]);
  return (
    <div className="fin-who">
      <TextField label={label} value={q} placeholder="Search clients and organisations" autoComplete="off" role="combobox" aria-expanded={open && found.length > 0} aria-autocomplete="list"
        onChange={(e) => {
          const words = e.target.value;
          setQ(words);
          // B270 (cycle 26): a name put back by a kept draft ("Draft restored", usePanelDraft's own input event, never a
          // key pressed) is the pick it was: the one client or organisation with exactly that name, chosen, the list shut.
          const kept = e.nativeEvent && e.nativeEvent.isTrusted === false ? restoredPick(words, clients, organisations) : null;
          if (kept) { setOpen(false); onChange(kept); return; }
          setOpen(true);
          onChange(anyName && words.trim() ? { kind: 'name', id: null, name: words.trim() } : null);
        }} />
      {open && found.length > 0 && (
        <div className="fin-who-list" role="listbox" aria-label={label}>
          {found.map((f) => (
            <button key={`${f.kind}:${f.id || `new:${f.newName}`}`} type="button" role="option" aria-selected="false" className="fin-who-item" data-option={f.newName ? 'new-org' : undefined} onClick={() => { onChange(f); setQ(f.name); setOpen(false); }}>
              {f.newName ? <span>{`Add “${f.newName}” as a new organisation`}</span> : <><span>{f.name}</span><small>{detail ? detail(f) : f.kind === 'org' ? 'Organisation' : 'Client'}</small></>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A receipt: a drop row that also opens the file chooser (on a phone, a photo or a file). */
export function ReceiptField({ file, onChange }) {
  const isPhone = useIsPhone();
  const toast = useToast();
  const ref = useRef(null);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState(null);
  useRefusalInView(problem); // B371: a refusal is brought into view, its box focused
  const take = (f) => {
    if (!f) return;
    const p = receiptProblem(f);
    setProblem(p);
    if (p) return;
    onChange(f);
    toast.show('Receipt attached.');
  };
  return (
    <div className="cc-field">
      <span className="cc-field-label">Receipt</span>
      {file ? (
        <div className="cc-line fin-receipt"><span><b>{file.name}</b></span><TextLink onClick={() => onChange(null)}>Remove</TextLink></div>
      ) : (
        // The shared add row (M11 draws the drop row as one: the coral cross, the words in the secondary grey), which
        // also takes a file dropped on it.
        <AddButton className={`fin-drop${over ? ' fin-drop--over' : ''}`} onClick={() => ref.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer?.files?.[0]); }}>
          {isPhone ? 'Take a photo or choose a file' : 'Drop a file here, or choose one'}
        </AddButton>
      )}
      <input ref={ref} className="cc-hidden-file" type="file" accept="image/*,application/pdf" tabIndex={-1} aria-hidden="true" onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
    </div>
  );
}

/** A browser download: the file is made here, never sent anywhere. */
export function download(name, bytes, type) {
  const url = URL.createObjectURL(new window.Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * New invoice's lines (follow-up 14, Tim, 7 Dec): one line by default, each a description, a quantity and a unit price,
 * with an empty line always ready at the foot (invoicing 0035, cycle 29: no "Add a line") and the running total under them (typedInvoiceLines, as the server adds it
 * up). A lone line's description may stay empty: it then reads what the invoice is for. Each line after the first can be
 * taken off with the thin ×, but the ready one.
 */
function InvoiceLines({ form, typed, at, onChange, onRemove }) {
  // Cycle 5, DE: an agreed line (a draft set by an agreement or an engagement) keeps its quantity and price, shown with
  // "Set by the agreement"; only its words change, and it can't be taken off. Lines added beside it are the coach's own.
  const set = (l) => Boolean(form.lockedBy && l.locked);
  const many = form.lines.length > 1;
  const symbol = CURRENCY[form.currency]?.symbol.trim() || '£';
  return (
    <div className="cc-field fin-lines">
      {/* Invoicing 0035: the empty line at the foot is the next line, so there is no "Add a line" to press. */}
      <CardHead label="Lines" as="h3" />
      {form.lines.map((l, i) => (
        <div key={l.key} className="fin-line" role="group" aria-label={many ? `Line ${i + 1}` : 'The line'}>
          {many && (
            <div className="fin-line-head">
              <span className="ds-label">{`Line ${i + 1}`}</span>
              {!set(l) && !(i === form.lines.length - 1 && blankInvoiceLine(l)) && <IconButton label={`Remove line ${i + 1}`} onClick={() => onRemove(l.key)} />}
            </div>
          )}
          <div className="fin-line-field">
            <TextField label="Description" value={l.description} maxLength={200} autoComplete="off"
              placeholder={many && i > 0 ? 'What this line is for' : (form.what.trim() || 'The same as what it’s for')} onChange={(e) => onChange(l.key, { description: e.target.value })} />
            {at(`${l.key}:description`)}
          </div>
          {set(l) ? (
            <Row name={lockedWords(form.lockedBy)} sub={Number(l.quantity) > 1 ? `${l.quantity} × ${moneyWords(Math.round(Number(l.price) * 10 ** (CURRENCY[form.currency]?.exponent ?? 2)), form.currency)}` : undefined}
              value={moneyWords(Math.round(Number(l.quantity) * Number(l.price) * 10 ** (CURRENCY[form.currency]?.exponent ?? 2)), form.currency)} className="fin-line-set" />
          ) : (
          <div className="fin-line-field fin-line-nums">
            <div>
              <TextField label="Quantity" inputMode="numeric" value={l.quantity} maxLength={3} autoComplete="off" onChange={(e) => onChange(l.key, { quantity: e.target.value })} />
              {at(`${l.key}:quantity`)}
            </div>
            <div>
              <TextField label="Unit price" inputMode="decimal" value={l.price} placeholder={symbol} autoComplete="off" onChange={(e) => onChange(l.key, { price: e.target.value })} />
              {at(`${l.key}:price`)}
            </div>
          </div>
          )}
        </div>
      ))}
      {typed.total > 0 && <Row name="Total" value={moneyWords(typed.total, form.currency)} className="fin-lines-total" />}
      {at('total')}
    </div>
  );
}

const DUE_OPTIONS = [{ value: 'in_14', label: 'In 14 days' }, { value: 'in_30', label: 'In 30 days' }, { value: 'on_receipt', label: 'On receipt' }];

/**
 * The invoice panels (M11 C7): `panel` is { kind: 'new' } | { kind: 'draft', id } | { kind: 'overdue', id } | { kind: 'view', id }
 * (a sent or paid one with no Stripe page yet).
 * New invoice and Send in Stripe ask the server (coach-billing 'one_off' and 'send'); Send a reminder now sends the
 * newest reminder drafted for it ('send_reminder'); Pause reminders keeps 061's pause for the client or organisation.
 */
export function InvoicePanels({ panel, onClose }) {
  const portal = useCoachPortal();
  const { userId, coach, state, agreements, agreementVersions, invoices, invoiceReminders, reminderPauses, todayKey } = portal;
  const navigate = useNavigate();
  const names = useNames();
  const toast = useToast();
  const busy = useRef(false);
  const [form, setForm] = useState(null);
  const [problem, setProblem] = useState(null);
  useRefusalInView(problem); // B371: a refusal is brought into view, its box focused
  // B282: the last reminder's time when Send a reminder now asks "Send another?" first (within 24 hours of it).
  const [askAgain, setAskAgain] = useState(null);
  const lineKey = useRef(1);
  // B529: the organisation's payment terms ("They settle in", 065's org_billing_profiles.terms_days); null for a client.
  const orgTermsOf = (who) => (who?.kind === 'org' ? rowsOf(state, 'org_billing_profiles').find((r) => r.organisation_id === who.id && r.coach_id === coach?.id)?.terms_days ?? null : null);
  useEffect(() => {
    // One line by default (follow-up 14): a description, a quantity and a unit price; "Add a line" adds another.
    // B305 (NEXT.md 9 Dec 17:22, slice 3 answer 3): opened from an organisation's page, it's for that organisation already
    // (`panel.who`), its currency the organisation's own, as Stripe's customer page and HubSpot's company record start
    // an invoice from the record.
    if (panel?.kind === 'new') {
      const who = panel.who || null;
      const known = { engagements: rowsOf(state, 'engagements'), agreements, agreementVersions, orgBillingProfiles: rowsOf(state, 'org_billing_profiles'), invoices, coachId: coach?.id };
      const c = who ? currencyChoice(who, { ...known, clients: portal.clients, organisations: portal.organisations }) : { currency: 'GBP', line: null, from: null };
      // B529 (cycle 39): an organisation's own "They settle in" picks the due choice (Xero), "In 60 days" added when needed.
      const d = dueStart(orgTermsOf(who));
      setForm({ who, what: '', currency: c.currency, currencyWhy: c.why, currencyFrom: c.from, due: d.due, dueOptions: d.options, lines: [{ key: 'l1', description: '', quantity: '1', price: '' }] });
    }
    // Edit on a draft (cycle 2, B5): the same form, filled from the draft; who it's for stays as it is.
    if (panel?.kind === 'edit') {
      const was = (invoices || []).find((i) => i.id === panel.id);
      if (was) { const f = draftForm(was); lineKey.current = f.lines.length; setForm(withReadyLine({ ...f, currencyPicked: true }, () => { lineKey.current += 1; return `l${lineKey.current}`; }, MAX_LINES)); }
    }
    setProblem(null);
    setAskAgain(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel]);
  const inv = panel?.id ? (invoices || []).find((i) => i.id === panel.id) : null;
  // Refund and Void on a sent or settled one-off (cycle 4, B23): the invoice page's own flow (MoneyBack.jsx), never a copy.
  const moneyBack = useMoneyBack(panel?.kind === 'view' || panel?.kind === 'overdue' ? inv : null, { onDone: onClose });
  // B269 (cycle 26): a sent invoice's panel opens its own page and gives its PDF (the kept one, B266), as Stripe's invoice
  // offers Download invoice wherever it's opened; an invoice from before the portal (097) has no PDF of ours.
  const sentHere = inv && ['sent', 'paid', 'void'].includes(inv.status) && inv.source !== 'stripe_history' && invoiceNo(inv);
  const fileRows = sentHere ? [
    <Row key="open-invoice" name="Open the invoice" value={<Chevron direction="right" />} data-action="open-invoice" onClick={() => { onClose(); navigate(`/coach/invoices/${inv.id}`); }} />,
    <Row key="pdf" name="Download the PDF" value={<Chevron direction="right" />} data-action="download-invoice"
      onClick={() => downloadKeptInvoice(inv, { number: invoiceNo(inv) }).catch(() => toast.error('Your PDF wasn’t made. Try again in a moment.'))} />,
  ] : [];
  const moneyPart = moneyBack.check || (moneyBack.rows.length + fileRows.length > 0 ? <Rows>{[...fileRows, ...moneyBack.rows]}</Rows> : null);
  // Cycle 6 (04:25's small things): while a check is open its own action is the one black button, so the panel's foot
  // steps back to an outlined button.
  const footMain = moneyBack.check ? 'outline' : 'primary';
  const ask = async (body, message) => {
    if (busy.current) return false; // one request per press
    busy.current = true;
    try {
      // A reminder is asked as Needs you's Send a reminder is (askClient.js; B216, cycle 23), so the local stand-in runs
      // the server's own code for it too; the rest as before.
      const { kind, ...rest } = body;
      const answer = kind === 'send_reminder' ? await askServer('billing', kind, rest) : await coachBilling(userId, body);
      // B282: the server's own 24-hour check (another tab sent one meanwhile) asks the same question.
      if (!answer.ok && answer.recent) { setAskAgain(answer.recent); return false; }
      if (!answer.ok) { setProblem(answer.message); return false; }
      if (kind === 'send_reminder') loadCoach(userId, { again: true }).catch(() => {});
      // The invoice as the server now has it, on the device at once, so the list moves it without a reload (follow-up 14).
      if (answer.invoice?.id) noteRows(userId, [['invoices', answer.invoice]]);
      // Finalised in Stripe with nowhere to email it (M29: Stripe's own emails are off): said, so the coach sends its link.
      toast.saved({ message: answer.noEmail ? 'Ready in Stripe, but there’s no email address to send it to. Copy its link from the invoice.' : message });
      onClose();
      return true;
    } finally { busy.current = false; }
  };
  const typed = form?.lines ? typedInvoiceLines(form.lines, form.currency) : null;
  // B231: the organisation's sessions and time waiting since its last invoice, read as its own New invoice reads them.
  const waitingFor = (orgId) => orgInvoiceRows({
    organisationId: orgId, clients: portal.clients, sessions: portal.sessions, entries: rowsOf(state, 'time_entries'), engagements: rowsOf(state, 'engagements'),
    sources: rowsOf(state, 'invoice_sources'), zone: coachZoneOf(portal.settings, deviceZone()), now: portal.now, covered: scheduledProfiles(agreements, agreementVersions || rowsOf(state, 'agreement_versions'), portal.clients, rowsOf(state, 'engagements')),
  });
  // Who it's for chosen: the currency follows them (their engagement's, their agreement's, else the organisation's;
  // invoiceCurrency.js), as Stripe opens an invoice in the customer's currency. A currency picked by hand wins (SC1).
  const pickWho = (who) => {
    const known = { engagements: rowsOf(state, 'engagements'), agreements, agreementVersions, orgBillingProfiles: rowsOf(state, 'org_billing_profiles'), invoices, coachId: coach?.id };
    setForm((f) => {
      // B529: until a due choice is picked by hand it follows who it's for (an organisation's own terms).
      const d = f.duePicked ? null : dueStart(orgTermsOf(who));
      const due = d ? { due: d.due, dueOptions: d.options } : {};
      if (f.currencyPicked || !who) return { ...f, who, currencyWhy: null, ...due };
      // The billing currency when it's set; else one from where they are (currencyChoice).
      const c = currencyChoice(who, { ...known, clients: portal.clients, organisations: portal.organisations });
      return { ...f, who, currency: c.currency, currencyWhy: c.why, currencyFrom: c.from, ...due };
    });
    setProblem(null);
  };
  // Invoicing 0014, 0037 and 0048 (cycle 29): the records that say a currency (billing profiles, engagements, agreements)
  // can arrive after the person is picked (a first visit draws its first screen first, coach rule 49), so until a
  // currency is picked by hand it follows them as they come, never staying on pounds by default.
  const profilesNow = rowsOf(state, 'org_billing_profiles');
  const engagementsNow = rowsOf(state, 'engagements');
  // B529: the same for the due choice, while it isn't picked by hand (the billing profile can arrive after the panel opens).
  useEffect(() => {
    if (panel?.kind !== 'new' || !form?.who || form.duePicked) return;
    const d = dueStart(orgTermsOf(form.who));
    if (d.due !== form.due || d.options.length !== (form.dueOptions || DUE_OPTIONS).length) setForm((f) => (f && !f.duePicked && f.who === form.who ? { ...f, due: d.due, dueOptions: d.options } : f));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel?.kind, form?.who, form?.duePicked, profilesNow]);
  useEffect(() => {
    if (panel?.kind !== 'new' || !form?.who || form.who.newName || form.currencyPicked) return;
    const known = { engagements: engagementsNow, agreements, agreementVersions, orgBillingProfiles: profilesNow, invoices, coachId: coach?.id };
    const c = currencyChoice(form.who, { ...known, clients: portal.clients, organisations: portal.organisations });
    if (c.currency !== form.currency || c.why !== (form.currencyWhy || null)) setForm((f) => (f && !f.currencyPicked && f.who === form.who ? { ...f, currency: c.currency, currencyWhy: c.why, currencyFrom: c.from } : f));
  // Only when what's known changes, or who it's for.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel?.kind, form?.who, form?.currencyPicked, profilesNow, engagementsNow, agreements, agreementVersions, invoices, portal.clients, portal.organisations]);
  const sendNew = async (send) => {
    if (!form.who || form.who.kind === 'name') { setProblem({ at: 'who', words: 'Choose who it’s for to carry on.' }); return; }
    if (!form.what.trim()) { setProblem({ at: 'what', words: 'Type what it’s for to carry on.' }); return; }
    if (typed.problem) { setProblem(typed.problem); return; }
    let who = form.who;
    if (who.newName) {
      // Invoicing 0021 and 0048: the organisation is made first, with its billing profile in the invoice's currency
      // (B181's shape: never 026's pounds by default), then invoiced as any other.
      if (busy.current) return;
      busy.current = true;
      const made = { id: newId(), name: who.newName, created_by: userId };
      const billing = { id: newId(), coach_id: coach.id, organisation_id: made.id, currency: form.currency };
      try { await saveRows(userId, [['organisations', orgMadeWithCurrency(made, billing)], ['org_billing_profiles', billing]]); } catch (error) { setProblem(error?.message || 'That didn’t save. Check your connection and try again.'); return; } finally { busy.current = false; }
      who = { kind: 'org', id: made.id, name: made.name };
      setForm((f) => ({ ...f, who }));
    }
    ask({ kind: 'one_off', lines: typed.lines, [who.kind === 'org' ? 'organisationId' : 'profileId']: who.id, whatFor: form.what.trim(), currency: form.currency, due: form.due, sector: who.sector || undefined, send },
      send ? 'Sent in Stripe. It shows under Sent and due.' : 'Saved.');
  };
  const saveEdit = () => {
    if (!form.what.trim()) { setProblem({ at: 'what', words: 'Type what it’s for to carry on.' }); return; }
    if (typed.problem) { setProblem(typed.problem); return; }
    // Cycle 5, DE: an agreed line goes as { from, description }; its price stays the server's to keep.
    editDraft({ invoiceId: panel.id, lines: editLinesFor(form.lines, typed, { lockedBy: form.lockedBy }), whatFor: form.what.trim(),
      ...(form.lockedBy ? {} : { currency: form.currency }), due: form.due, note: form.note.trim() });
  };
  // Edit on a draft (cycle 2, B5) goes through the agreements' ask (askClient.js), as Refund and Void do, so the local
  // stand-in runs the server's own edit too.
  const editDraft = async (body) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const answer = await askServer('billing', 'edit_draft', body);
      if (!answer.ok) { setProblem(answer.message); return; }
      if (answer.invoice?.id) noteRows(userId, [['invoices', answer.invoice]]);
      loadCoach(userId, { again: true }).catch(() => {});
      toast.saved({ message: 'Saved.' });
      onClose();
    } finally { busy.current = false; }
  };
  // Invoicing 0035 (18:22 answer 5, as Stripe's invoice editor): one empty line is always ready at the foot, so the next
  // line is typed straight in, never added first (withReadyLine; an empty line is never sent, typedInvoiceLines).
  const setLine = (key, change) => {
    setForm((f) => withReadyLine({ ...f, lines: f.lines.map((l) => (l.key === key ? { ...l, ...change } : l)) }, () => { lineKey.current += 1; return `l${lineKey.current}`; }, MAX_LINES));
    setProblem(null);
  };
  const removeLine = (key) => { setForm((f) => ({ ...f, lines: f.lines.filter((l) => l.key !== key) })); setProblem(null); };
  const at = (key) => (problem && typeof problem === 'object' && problem.at === key ? <p className="cc-problem" role="alert">{problem.words}</p> : null);
  const general = problem && typeof problem === 'string' ? <p className="cc-problem" role="alert">{problem}</p> : null;

  if (panel?.kind === 'new') {
    const pendingWords = form?.who?.kind === 'org' ? pendingInvoiceWords(waitingFor(form.who.id)) : null;
    return (
      <SlidePanel open onClose={onClose} title="New invoice" draftKey={panel.who ? `fin-invoice:new:${panel.who.id}` : 'fin-invoice:new'}
        footer={<div className="cc-panel-foot"><TextLink onClick={() => form && sendNew(false)}>Save as a draft</TextLink><Button variant="primary" onClick={() => form && sendNew(true)}>Send in Stripe</Button></div>}>
        {form && (
          <>
            <div className="cc-field"><WhoPicker label="Who is it for?" value={form.who} onChange={pickWho} canAddOrg={Boolean(portal.isOwner)} />{at('who')}</div>
            {/* B231 (cycle 25; Stripe's pending invoice items): an organisation with sessions or time waiting since its
                last invoice is offered its own invoice for them, as its Billing page's New invoice is. */}
            {pendingWords && <div className="cc-field fin-pending"><MoreLink onClick={() => { onClose(); navigate(`/coach/organisations/${form.who.id}/invoices/new`); }}>{pendingWords}</MoreLink></div>}
            <div className="cc-field"><TextField label="What is it for?" value={form.what} maxLength={200} placeholder="A talk, a workshop day or anything else" autoComplete="off" onChange={(e) => { { const v = e.target.value; setForm((f) => ({ ...f, what: v })); }; setProblem(null); }} />{at('what')}</div>
            {/* Every currency an agreement may be in (currency.js's one list), picked, never typed (SC1). */}
            {/* NEXT.md 10 Dec 02:22 answer 3 (Stripe opens an invoice in the customer's currency): the currency is said on one
                line, "Currency: CAD · Edit" (the client's own, their last invoice's, else their place's; invoiceCurrency.js),
                and Edit opens every currency, a pick by hand winning. (Tim wrote "Change"; rule 29am's opener is Edit.) */}
            <div className="cc-field" data-field="invoice-currency" data-from={form.currencyPicked ? 'picked' : form.currencyFrom || ''}>
              <CurrencyEdit oneLine why={form.currencyPicked ? null : form.currencyWhy} currency={form.currency} options={CURRENCY_OPTIONS} onCurrency={(v) => { setForm((f) => ({ ...f, currency: v, currencyPicked: true, currencyWhy: null })); setProblem(null); }} />
            </div>
            <div className="cc-field" data-field="invoice-due"><InlineChoice label="When is it due?" options={form.dueOptions || DUE_OPTIONS} value={form.due} onChange={(v) => setForm((f) => ({ ...f, due: v, duePicked: true }))} semantics="radio" /></div>
            {/* The lines last, their total just above Send (follow-up 14). */}
            <InvoiceLines form={form} typed={typed} at={at} onChange={setLine} onRemove={removeLine} />
            {general}
          </>
        )}
      </SlidePanel>
    );
  }
  if (!inv) return null;
  const who = invoiceWho(inv, names);
  if (panel.kind === 'edit') {
    return (
      <SlidePanel open onClose={onClose} title="Edit the draft" draftKey={`fin-invoice:edit:${inv.id}`}
        footer={<div className="cc-panel-foot"><TextLink onClick={onClose}>Not now</TextLink><Button variant="primary" data-action="save-draft-edit" onClick={() => form && saveEdit()}>Save</Button></div>}>
        {form && (
          <>
            <p className="cc-quiet fin-meta">{who}</p>
            <div className="cc-field"><TextField label="What is it for?" value={form.what} maxLength={200} placeholder="A talk, a workshop day or anything else" autoComplete="off" onChange={(e) => { { const v = e.target.value; setForm((f) => ({ ...f, what: v })); }; setProblem(null); }} />{at('what')}</div>
            {/* An agreement's or engagement's currency is set with its price (cycle 5, DE). */}
            {form.lockedBy ? <Row name="Currency" sub={lockedWords(form.lockedBy)} value={CURRENCY_OPTIONS.find((o) => o.value === form.currency)?.label || form.currency} />
              : <div className="cc-field" data-field="invoice-currency"><Dropdown label="Currency" options={CURRENCY_OPTIONS} value={form.currency} onChange={(v) => { setForm((f) => ({ ...f, currency: v, currencyPicked: true })); setProblem(null); }} /></div>}
            <div className="cc-field"><InlineChoice label="When is it due?" options={form.due === 'keep' || form.keepDays && ![0, 14, 30].includes(form.keepDays) ? [...DUE_OPTIONS, { value: 'keep', label: `In ${form.keepDays} days` }] : DUE_OPTIONS} value={form.due} onChange={(v) => setForm((f) => ({ ...f, due: v }))} semantics="radio" /></div>
            <InvoiceLines form={form} typed={typed} at={at} onChange={setLine} onRemove={removeLine} />
            <div className="cc-field" data-field="invoice-note"><TextField label="Note on the invoice" value={form.note || ''} maxLength={500} autoComplete="off" placeholder="Optional, shown at the foot of the invoice"
              onChange={(e) => { { const v = e.target.value; setForm((f) => ({ ...f, note: v })); }; setProblem(null); }} /></div>
            {general}
          </>
        )}
      </SlidePanel>
    );
  }
  if (panel.kind === 'draft') {
    return (
      <SlidePanel open onClose={onClose} title={invoiceTitle(inv)}
        footer={<div className="cc-panel-foot"><TextLink onClick={onClose}>Not now</TextLink><Button variant="primary" onClick={() => ask({ kind: 'send', invoiceId: inv.id }, 'Sent in Stripe. It shows under Sent and due.')}>Send in Stripe</Button></div>}>
        <p className="cc-quiet fin-meta">{[who, inv.payer_name && inv.payer_name !== who ? `Invoices go to ${inv.payer_name}` : null].filter(Boolean).join('   ')}</p>
        <FigRow title="Amount" value={moneyWords(Number(inv.total_minor), inv.currency || 'GBP')} />
        <FigRow title="Due" facts={[draftDue(inv, todayKey).fact]} value={draftDue(inv, todayKey).value} />
        {inv.po_number && <FigRow title="PO number" facts={['On the invoice']} value={inv.po_number} />}
        {general}
      </SlidePanel>
    );
  }
  // A sent or paid invoice: its facts, with Stripe's own page and Copy link (M29: the words for WhatsApp with Stripe's
  // link, "Hi Sam, here's your invoice for December's coaching: …"). With no Stripe page yet, its facts only.
  if (panel.kind === 'view') {
    const paidOn = paidDay(inv);
    const stripePage = /^https:\/\//.test(inv.hosted_url || '') ? inv.hosted_url : null;
    const words = stripePage ? invoiceShareText(inv, { firstName: String(who).split(/\s+/)[0] || '', coachFirst: coach?.display_first_name || '' }) : null;
    const copyInvoice = async () => { if (words && await copyText(words)) toast.show('Stripe’s link copied, ready to paste.'); else toast.error('That didn’t copy. Try again.'); };
    return (
      <SlidePanel open onClose={onClose} title={invoiceTitle(inv)} footer={stripePage ? (
        <div className="cc-panel-foot"><TextLink onClick={copyInvoice}>Copy link</TextLink><Button variant={footMain} onClick={() => window.open(stripePage, '_blank', 'noopener')}>Open Stripe’s page</Button></div>
      ) : <div className="cc-panel-foot cc-panel-foot--end"><Button variant={footMain} onClick={onClose}>Done</Button></div>}>
        {/* An invoice from before the portal, brought in by the Stripe history import (097): a quiet From Stripe. */}
        <p className="cc-quiet fin-meta">{[who, inv.source === 'stripe_history' ? 'From Stripe' : null].filter(Boolean).join('   ')}</p>
        {invoiceNo(inv) && <FigRow title="Invoice" value={invoiceNo(inv)} />}
        <FigRow title="Amount" value={moneyWords(Number(inv.total_minor), inv.currency || 'GBP')}
          facts={[Number(inv.lowered_minor) > 0 ? `Lowered by ${moneyWords(Number(inv.lowered_minor), inv.currency || 'GBP')}` : null]} />
        {/* Cycle 4, B25: a credit note made before it was settled lowers what's still owed, as Stripe's amount due. */}
        {/* Cycle 5, B71: part settled, Stripe's Amount paid beside Amount due, as the invoice's page says it. */}
        {inv.status === 'sent' && Number(inv.paid_minor) > 0 && <FigRow title="Amount paid" value={moneyWords(Number(inv.paid_minor), inv.currency || 'GBP')} />}
        {inv.status === 'sent' && (Number(inv.lowered_minor) > 0 || Number(inv.paid_minor) > 0) && <FigRow title="Amount due" value={moneyWords(owedMinor(inv), inv.currency || 'GBP')} />}
        {inv.status === 'paid' && paidOn ? <FigRow title="Settled" value={dayWordsFrom(paidOn, todayKey)} />
          : inv.due_on && inv.status !== 'void' && !inv.voided_at ? <FigRow title="Due" value={dayWordsFrom(inv.due_on, todayKey)} /> : null}
        {moneyPart}
      </SlidePanel>
    );
  }
  // A sent invoice (overdue or not, B144): its reminders, Pause reminders, and Send a reminder now.
  // B377 (cycle 31): keyed by the invoice's own payer, so a client-billed invoice for an organisation's client pauses
  // that client's reminders only, never every one of the organisation's.
  const pause = reminderPauseFor(inv, reminderPauses);
  // B501 (cycle 37): paused, the line says "Reminders are paused." and promises no day (reminderLines).
  const rem = reminderLines({ invoice: inv, reminders: invoiceReminders, today: todayKey, now: Date.now(), paused: Boolean(pause) });
  const firstWord = String(who).split(/\s+/)[0] || who;
  const togglePause = async (on) => {
    try {
      if (on) {
        const row = { id: newId(), coach_id: coach.id, ...reminderPauseKey(inv) };
        await saveRow(userId, 'invoice_reminder_pauses', row);
        toast.saved({ message: 'On', onUndo: () => removeRow(userId, 'invoice_reminder_pauses', row.id), long: true });
      } else if (pause) {
        await removeRow(userId, 'invoice_reminder_pauses', pause.id);
        toast.saved({ message: 'Off', onUndo: () => saveRow(userId, 'invoice_reminder_pauses', pause), long: true });
      }
    } catch (error) { toast.error(error?.message || 'That didn’t save. Check your connection and try again.'); }
  };
  const copyLink = async () => {
    if (!/^https:\/\//.test(inv.hosted_url || '')) { toast.show('This invoice has no payment link yet.'); return; }
    // The words for WhatsApp with Stripe's link (M29), as Copy link gives them everywhere.
    const words = invoiceShareText(inv, { firstName: firstWord, coachFirst: coach?.display_first_name || '' });
    if (await copyText(words)) toast.show('Stripe’s link copied, ready to paste.'); else toast.error('That didn’t copy. Try again.');
  };
  const remindNow = (confirmed = false) => {
    // One that may have gone is sent again only through Send again, once checked: never a second one beside it.
    if (rem.unsure) { ask({ kind: 'send_reminder', reminderId: rem.unsure.id, again: true }, 'Reminder sent, with the payment link.'); return; }
    // B282 (NEXT.md 9 Dec 16:22, Stripe's way): within 24 hours of the last reminder, ask once before another goes.
    const recent = sentWithinADay((invoiceReminders || []).filter((r) => r.invoice_id === inv.id), Date.now());
    if (recent && !confirmed) { setAskAgain(recent); return; }
    setAskAgain(null);
    // Owed and not drafted yet (Stage D, item 15): the server drafts the reminder owed now, then sends it.
    if (!rem.waiting && rem.owed) { ask({ kind: 'send_reminder', invoiceId: inv.id }, 'Reminder sent, with the payment link.'); return; }
    // None due (B144, as Stripe's Send reminder): the first one goes now ("is due on" before its due day); after that the
    // newest one sent goes again, the same stage, never a harsher one before its day (B282).
    if (!rem.waiting) { ask({ kind: 'send_reminder', invoiceId: inv.id, anyTime: true, ...(confirmed ? { confirmed: true } : {}) }, 'Reminder sent, with the payment link.'); return; }
    ask({ kind: 'send_reminder', reminderId: rem.waiting.id }, 'Reminder sent, with the payment link.');
  };
  const payerFirst = inv.settles_to === 'organisation' ? (String(inv.payer_name || '').trim().split(/\s+/)[0] || firstWord) : firstWord;
  return (
    <SlidePanel open onClose={onClose} title={invoiceTitle(inv)}
      footer={askAgain
        ? <div className="cc-panel-foot"><TextLink onClick={() => setAskAgain(null)}>Not now</TextLink><Button variant={footMain} data-action="send-another" onClick={() => remindNow(true)}>Send another</Button></div>
        : <div className="cc-panel-foot"><TextLink onClick={copyLink}>Copy link</TextLink><Button variant={footMain} data-action="send-reminder-now" onClick={() => remindNow(false)}>{rem.unsure ? 'Send again' : 'Send a reminder now'}</Button></div>}>
      <p className="cc-quiet fin-meta">{[who, inv.due_on && inv.due_on < todayKey ? overdueWords(inv.due_on, todayKey) : null].filter(Boolean).join('   ')}</p>
      {/* C31-SUITES (cycle 32): a part paid or lowered invoice keeps B71 and B72's facts here too, as Stripe shows Amount
          paid and Amount remaining on a part paid invoice: the whole amount, what's been paid, then what's still due. */}
      {Number(inv.paid_minor) > 0 || Number(inv.lowered_minor) > 0 ? (
        <>
          <FigRow title="Amount" value={moneyWords(Number(inv.total_minor), inv.currency || 'GBP')}
            facts={[inv.due_on ? `Due ${dayWordsFrom(inv.due_on, todayKey)}` : null, Number(inv.lowered_minor) > 0 ? `Lowered by ${moneyWords(Number(inv.lowered_minor), inv.currency || 'GBP')}` : null]} />
          {Number(inv.paid_minor) > 0 && <FigRow title="Amount paid" value={moneyWords(Number(inv.paid_minor), inv.currency || 'GBP')} />}
          <FigRow title="Amount due" value={moneyWords(owedMinor(inv), inv.currency || 'GBP')} />
        </>
      ) : <FigRow title="Amount" facts={[inv.due_on ? `Due ${dayWordsFrom(inv.due_on, todayKey)}` : null]} value={moneyWords(owedMinor(inv), inv.currency || 'GBP')} />}
      {/* B280: one line of whole sentences, wrapping, never cut or run together. */}
      <FigRow title="Reminders" facts={rem.lines} value={rem.count} className="fin-row--sentences" />
      {askAgain && <p className="cc-note fin-ask-again" role="status" data-ask="send-another">{resendQuestion(payerFirst, askAgain, todayKey)}</p>}
      {rem.unsure && <p className="cc-note">Check before sending again.</p>}
      {/* B216 (cycle 23): a sent invoice opened from Finances › Invoices keeps Stripe's own page here too. */}
      {/^https:\/\//.test(inv.hosted_url || '') && <p className="cc-note"><TextLink onClick={() => window.open(inv.hosted_url, '_blank', 'noopener')}>Open Stripe’s page</TextLink></p>}
      <SwitchRow label={`Pause reminders for ${firstWord}`} note="For when you’ve agreed a later date." checked={Boolean(pause)} onChange={togglePause} />
      {moneyPart}
      {general}
    </SlidePanel>
  );
}

const EVERY_OPTIONS = [{ value: 'month', label: 'Each month' }, { value: 'quarter', label: 'Each quarter' }, { value: 'year', label: 'Each year' }];

/** Add recurring outgoing and Add one-off cost (M11 C6), and editing either; Cash flow's, and the quick + on Today and
 * Overview (NEXT.md 8 Dec 15:22 §2: the same panel wherever it opens). */
export function OutgoingPanel({ panel, groups: given, onClose }) {
  const { userId, coach, outgoings, outgoingGroups, todayKey } = useCoachPortal();
  const groups = given || offeredGroups((outgoingGroups || []).map((g) => g.name)); // B291, B292
  const done = useDone();
  const [form, setForm] = useState(null);
  const [problem, setProblem] = useState(null);
  useRefusalInView(problem); // B371: a refusal is brought into view, its box focused
  const once = panel?.kind === 'oneoff';
  const rates = useRates(Boolean(panel) && once);
  const before = panel?.id ? (outgoings || []).find((o) => o.id === panel.id) : null;
  useEffect(() => {
    if (!panel) { setForm(null); return; }
    const firstOfNext = `${addMonths(monthKey(todayKey), 1)}-01`;
    // B291: an old Your pay row opens with no group picked (it's Me already), as Your pay is no longer offered.
    // B210 (159): a cost paid in another currency opens in what was paid, its pounds worked out again on save.
    const paidIn = before?.paid_currency && Number(before.paid_minor) > 0 ? before.paid_currency : 'GBP';
    setForm(before ? { name: before.name, amount: paidIn === 'GBP' ? typedPounds(before.amount_minor) : String(toMajor(Number(before.paid_minor), paidIn)), currency: paidIn, every: before.every, group: groups.includes(before.group_name) ? before.group_name : '', day: before.starts_on, ends: before.ends_on || '', file: null, paidBy: paidByOf(before) }
      : { name: '', amount: '', currency: 'GBP', every: 'month', group: (groups.includes(panel.group) ? panel.group : '') || (once ? lastOneOffGroup(outgoings, groups) : ''), day: once ? todayKey : firstOfNext, ends: '', file: null, paidBy: panel.me ? 'me' : 'business' });
    setProblem(null);
  }, [panel?.kind, panel?.id]);
  if (!panel || !form) return null;
  // B210 (cycle 24, 159): a one-off cost's currency beside its amount ("£ · Edit", M30), turned into pounds at the day's
  // rate for every total (B148's date rule); recurring outgoings stay in pounds.
  const cur = once ? form.currency || 'GBP' : 'GBP';
  const paidMinor = poundsFromTyped(form.amount, { currency: cur });
  // B482 s (cycle 35; NEXT.md 10 Dec 12:22 s): with no rate for the currency, the agreement builder's "Type today's
  // rate" (B375) in place, never "Add it in pounds for now"; a typed rate is for this cost only, kept on its row (159).
  const typedHere = form.currency === cur && form.rateFor === cur ? form.typedRate : null;
  const conv = cur !== 'GBP' && paidMinor != null ? paidInPounds(paidMinor, cur, rates, { today: todayKey, typed: typedHere }) : null;
  const keepRate = () => {
    const n = typedRateOf(form.rateTyping);
    if (!n) { setProblem({ at: 'rate', words: 'Type the rate as a number, such as 1.27.' }); return; }
    setForm((f) => ({ ...f, typedRate: n, rateFor: cur, rateOpen: false }));
    setProblem(null);
  };
  const save = async () => {
    if (conv?.noRate) { setForm((f) => ({ ...f, rateOpen: true })); setProblem({ at: 'rate', words: TYPE_THE_RATE }); return; }
    const amount = cur === 'GBP' ? paidMinor : conv && !conv.problem ? conv.poundsMinor : null;
    // B371 (cycle 31): each refusal under the box it's about, brought into view with that box focused (refusalInView.js).
    if (!form.name.trim()) { setProblem({ at: 'name', words: 'Type what it is to carry on.' }); return; }
    if (paidMinor == null) { setProblem({ at: 'amount', words: amountProblem(form.amount, '95', { currency: cur }) }); return; }
    if (conv?.problem) { setProblem({ at: 'amount', words: conv.problem }); return; }
    if (!form.group) { setProblem({ at: 'group', words: 'Pick a group to carry on.' }); return; }
    if (!once && form.ends && form.ends < form.day) { setProblem({ at: 'ends', words: 'Pick an end on or after the day it starts.' }); return; }
    let receipt = before?.receipt_path || null;
    if (form.file) {
      try { receipt = await uploadReceipt(userId, form.file); } catch (error) { setProblem(error.message); return; }
    }
    const row = { ...(before || {}), id: before?.id || newId(), coach_id: coach.id, name: form.name.trim().slice(0, 120), group_name: form.group, amount_minor: amount, currency: 'GBP',
      every: once ? 'once' : form.every, starts_on: form.day, ends_on: once ? null : (form.ends || null), receipt_path: receipt };
    // Business or Me (146): sent once the column is known to be there (a row read back has it), or when it's Me; before
    // 146 a Business outgoing saves as it always did, and the "Your pay" group reads as Me.
    if (form.paidBy === 'me' || (outgoings || []).some((o) => 'paid_by' in o)) row.paid_by = form.paidBy;
    // 159's columns: sent once they're known to be there (a row read back has them) or when it was paid in another
    // currency; before 159 the pounds are still right, only what was paid isn't kept.
    if (cur !== 'GBP' || (outgoings || []).some((o) => 'paid_currency' in o)) Object.assign(row, paidColumns(paidMinor, cur, conv));
    const ok = await done(() => saveRow(userId, 'finance_outgoings', row), 'Saved.', () => (before ? saveRow(userId, 'finance_outgoings', before) : removeRow(userId, 'finance_outgoings', row.id)));
    if (ok) onClose();
  };
  const remove = async () => {
    const ok = await done(async () => { await removeRow(userId, 'finance_outgoings', before.id); return 'saved'; }, 'Deleted', () => saveRow(userId, 'finance_outgoings', before));
    if (ok) onClose();
  };
  const outAt = (key) => (problem && typeof problem === 'object' && problem.at === key ? <p className="cc-problem" role="alert">{problem.words}</p> : null);
  const title = once ? (before ? 'Edit one-off cost' : 'Add one-off cost') : (before ? 'Edit recurring outgoing' : 'Add recurring outgoing');
  const nameField = <div className="cc-field"><TextField label={once ? 'What was it for?' : 'What is it?'} value={form.name} maxLength={120} placeholder={once ? 'Such as a conference ticket' : 'Such as Zoom'} autoComplete="off" onChange={(e) => { setForm({ ...form, name: e.target.value }); setProblem(null); }} />{outAt('name')}</div>;

  return (
    <SlidePanel open onClose={onClose} title={title} draftKey={`fin-outgoing:${before?.id || (once ? 'new-once' : 'new')}`}
      footer={<div className="cc-panel-foot">{before ? <TextLink onClick={remove}>Delete</TextLink> : <TextLink onClick={onClose}>Cancel</TextLink>}<Button variant="primary" onClick={save}>{before ? 'Save my edit' : once ? 'Add cost' : 'Add outgoing'}</Button></div>}>
      {/* B254 (cycle 25; NEXT.md 9 Dec 09:22): a recurring outgoing's name comes first, and no group is picked for it
          (nothing pre-filled that doesn't apply). A one-off keeps its amount first (11:05 item 6). */}
      {!once && nameField}
      {/* A one-off in a few taps on a phone (11:05 item 6): the amount first, today already picked, Business by default. */}
      <div className="cc-field cc-two">
        <TextField label="Amount" inputMode="decimal" value={form.amount} placeholder={(CURRENCY[cur]?.symbol || '£').trim()} autoComplete="off" onChange={(e) => { setForm({ ...form, amount: e.target.value }); setProblem(null); }} />
        {/* B210 (cycle 24): a one-off cost's currency beside its amount, as M30's price ("£ · Edit"). */}
        {once ? <div data-field="cost-currency"><CurrencyEdit currency={cur} onCurrency={(c) => { setForm((f) => ({ ...f, currency: c })); setProblem(null); }} /></div>
          : <Dropdown label="How often?" options={EVERY_OPTIONS} value={form.every} onChange={(v) => setForm({ ...form, every: v })} />}
      </div>
      {problem?.at === 'amount' && <div data-line="amount-problem">{outAt('amount')}</div>}
      {once && cur !== 'GBP' && paidMinor != null && !conv?.noRate && (
        <p className="cc-note" data-line="paid-in-pounds">{paidLine(paidMinor, cur, conv, { today: todayKey })}
          {conv?.typed && !form.rateOpen && <>{' '}<button type="button" className="ds-link cc-rate-link" data-action="edit-rate" onClick={() => setForm((f) => ({ ...f, rateOpen: true, rateTyping: String(f.typedRate || '') }))}>Edit the rate</button></>}</p>
      )}
      {once && cur !== 'GBP' && conv?.noRate && !form.rateOpen && (
        <p className="cc-note" data-line="no-rate">{NO_RATE}{' '}<button type="button" className="ds-link cc-rate-link" data-action="type-rate" onClick={() => { setForm((f) => ({ ...f, rateOpen: true })); setProblem(null); }}>Type today’s rate</button></p>
      )}
      {once && cur !== 'GBP' && form.rateOpen && (
        <div className="cc-field" data-part="cost-rate">
          <TextField label={`How many ${(CURRENCY[cur]?.symbol || `${cur} `).trim()} to £1 today?`} inputMode="decimal" value={form.rateTyping || ''} placeholder="Such as 1.27" autoComplete="off" autoFocus
            onChange={(e) => { setForm({ ...form, rateTyping: e.target.value }); setProblem(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); keepRate(); } if (e.key === 'Escape') { e.preventDefault(); setForm((f) => ({ ...f, rateOpen: false })); } }} />
          {outAt('rate')}
          <div className="cc-rate-keep"><Button onClick={keepRate}>Keep this rate</Button></div>
        </div>
      )}
      {once && <div className="cc-field"><DatePicker label="When?" value={form.day} min="2000-01-01" onChange={(day) => setForm({ ...form, day })} /></div>}
      {once && nameField}
      <div className="cc-field"><Dropdown label="Which group?" options={groups.map((g) => ({ value: g, label: g }))} value={form.group} placeholder="Pick a group" onChange={(v) => { setForm({ ...form, group: v }); setProblem(null); }} />
        {/* An old Your pay outgoing (18:22 answer 4): no group picked, and the reason, until one is chosen. */}
        {!form.group && retiredGroupLine(before?.group_name) && <p className="cc-note" data-line="retired-group">{retiredGroupLine(before.group_name)}</p>}{outAt('group')}</div>
      <div className="cc-field"><InlineChoice label="Who is it for?" options={[{ value: 'business', label: PAID_BY_WORDS.business }, { value: 'me', label: PAID_BY_WORDS.me }]} value={form.paidBy} onChange={(v) => setForm({ ...form, paidBy: v })} /></div>
      {!once && <div className="cc-field"><DatePicker label="From when?" value={form.day} min="2000-01-01" onChange={(day) => setForm({ ...form, day })} /></div>}
      {/* A recurring outgoing can end (10:45 item 6): left empty, it carries on. */}
      {!once && <div className="cc-field"><DatePicker label="Until when?" value={form.ends || ''} min={form.day} placeholder="It carries on" clearLabel="It carries on" onChange={(ends) => { setForm({ ...form, ends: ends || '' }); setProblem(null); }} />{outAt('ends')}</div>}
      {once && <ReceiptField file={form.file} onChange={(file) => setForm((f) => ({ ...f, file }))} />}
      {once && !form.file && before?.receipt_path && <p className="cc-note">A receipt is attached.</p>}
      {typeof problem === 'string' && <p className="cc-problem" role="alert">{problem}</p>}
    </SlidePanel>
  );
}

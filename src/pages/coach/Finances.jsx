import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AddButton, AddLink, Button, Card, dayTitle, DatePicker, Dropdown, Empty, ExplainLink, InlineChoice, Loading, PageOpening, SegmentedControl, SentenceInfo, SlidePanel, TextField, useIsPhone, useToast,
} from '../../components/design';
import { FINANCES, financesLine } from '../../content/pageLines/coach';
import { coach062ReadyNow, loadCoach, newId, removeRow, rowNow, rowsOf, saveChange, saveChanges, saveRow, saveRows } from '../../lib/coach/store';
import { SUPERSEDED_MESSAGE } from '../../lib/friendlyError';
import { refreshPins, updatePreference, usePreferences } from '../../lib/menuPins';
import { dayKeyWords, dayOfInstant } from '../../lib/time/index.js';
import { moneyWords, owedMinor, rateWords, shownInvoiceNumber } from '../../lib/billing/money';
import {
  addMonths, clientRows, copyToNewYear, financialYear, incomeChart, expectedIncome, monthKey, monthName, moneyFigures, ofWords, offeredGroups, poundsWords,
  proBono, sameEveryMonth, sameEveryMonthSums, sectorsFor, shareWords, stripeFees, targetRows, targetsByMonth, targetsShown, outgoingRows, threeMonthAverage, yearExport,
  EXPORT_COLUMNS, EXPORT_HELP, yearStartWords, hoursWords, bankCheckDue, newYearCheckDue, newYearCopyRows, targetsToSave, waitingForPounds, securedAhead, PAID_BY_WORDS, paidByOf,
} from '../../lib/finance/index.js';
import { instantAt, shownZone } from '../../lib/time/index.js';
import { CashWarningLine, CloseGapPanel } from './closeGap';
import { toCsv } from '../../lib/finance/csv.js';
import { xlsxBytes } from '../../lib/coach/xlsx';
import {
  amountProblem, associateSessionsForForecast, cashSettingsChange, clientRowFacts, dayWordsFrom, needsYouRows, percentFromTyped, pipelineLine, poundsFromTyped, TOO_MUCH, typedPounds, undoOf,
} from '../../lib/coach/financeData';
import { renewals, renewalsLine } from '../../lib/coach/associatePay';
import { coachBilling, uploadReceipt } from '../../lib/coach/financeActions';
import { ask } from '../../lib/agreements/askClient';
import { amountBoxWords, invoiceChoiceWords, likelyInvoice, openInvoicesFor, payerDetail, paymentAddedWords, paymentFit, restOf } from '../../lib/billing/bankMatch';
import { UnderTabs } from './todoParts';
import { useNeedsYouItems } from './needsYou/NeedsYou';
import { draftedInvoiceCount } from '../../lib/agreements/needsYou';
import { TextLink, useCoachPortal } from './parts';
import {
  CashChart, download, FigRow, FinFigures, FinPart, IncomeChart, InvoicePanels, OutgoingPanel, ReceiptField, settingsOf, useDone, useFinance, useSaveSettings, WhoPicker,
} from './financeParts';
import { InvoicesTab, OtherTab, PricingTab } from './FinancesMore';
import { isProBono } from '../../lib/coach/engagementInvoice';
import './todos.css';
import './finances.css';

// Finances (Phase 6b run 2; M11 C3 to C9, seq 77 with the 19 Nov Finances layers), the owner's alone: Overview,
// Money, Cash flow, Invoices, Pricing and Other as underlined tabs, each its own address (/coach/finances/money).
// An associate opening any of them is sent to Today (CoachApp's route). Every figure is src/lib/finance's; the
// screens' lists come from financeData.js. The brief wins over M11 where they differ (Tim, 23 Nov): no VAT words
// while VAT is off, a missed instalment never pauses sessions (no Paused section), CLARITY- numbers.

export const FINANCE_TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'money', label: 'Money' },
  { value: 'cash-flow', label: 'Cash flow' },
  { value: 'invoices', label: 'Invoices' },
  { value: 'pricing', label: 'Pricing' },
  { value: 'other', label: 'Other' },
];

/**
 * A first visit's first screen (coach rule 49): while associates' pay isn't known yet, the tab waits on the quiet
 * crosshair (data-first-wait: the first screen isn't drawn until it goes), never on a figure that then changes.
 */
const FirstWait = () => <div data-first-wait=""><Loading label="Loading your finances" /></div>;

export default function Finances() {
  const { tab: raw } = useParams();
  const navigate = useNavigate();
  const tab = FINANCE_TABS.some((t) => t.value === raw) ? raw : 'overview';
  const { todayKey, financeSettings } = useCoachPortal();
  const startMonth = Number(financeSettings?.year_start_month) || 5;
  // The page's one main button (polish 1, rule 12): New invoice, on every tab, opening the same panel the Invoices tab did.
  const [invoicePanel, setInvoicePanel] = useState(null);
  useEffect(() => { if (raw && !FINANCE_TABS.some((t) => t.value === raw)) navigate('/coach/finances', { replace: true }); }, [raw, navigate]);
  return (
    <div className="cc-page">
      <div className="cc-col cc-col--wide fin-page">
        <PageOpening
          label={dayTitle(todayKey)}
          title="Finances"
          line={financesLine(monthName(`2000-${String(startMonth).padStart(2, '0')}-01`))}
          action={<Button variant="primary" onClick={() => setInvoicePanel({ kind: 'new' })}>{FINANCES.newInvoice}</Button>}
        />
        <div className="fin-tabs">
          <UnderTabs label="Finances" tabs={FINANCE_TABS} value={tab} panelId="fin-panel" onChange={(v) => navigate(v === 'overview' ? '/coach/finances' : `/coach/finances/${v}`)} />
        </div>
        <div id="fin-panel" role="tabpanel" aria-labelledby={`fin-panel-${tab}`}>
          {tab === 'overview' && <Overview />}
          {tab === 'money' && <Money />}
          {tab === 'cash-flow' && <CashFlow />}
          {tab === 'invoices' && <InvoicesTab />}
          {tab === 'pricing' && <PricingTab />}
          {tab === 'other' && <OtherTab />}
        </div>
      </div>
      {invoicePanel && <InvoicePanels panel={invoicePanel} onClose={() => setInvoicePanel(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- Overview (M11 C4)

/** How to read the chart, with the minimum's own figure (M11: "Your minimum, £2,000/month."). */
const chartHelp = (mode, minimumMinor) => (mode === 'running' ? CHART_HELP.running : {
  title: 'How to read the chart',
  terms: [
    { term: 'Dashed line over each bar', meaning: 'That month’s own target.' },
    { term: 'Mint bar', meaning: 'The month reached its target.' },
    { term: 'Grey bar', meaning: ['Below the target.', minimumMinor > 0 ? `An outline means below your ${poundsWords(minimumMinor)} minimum.` : 'An outline means below your minimum.'] },
    { term: 'Dashed outline', meaning: 'Projected income, from signed agreements, repeating income and drafted invoices.' },
    { term: 'Dotted line', meaning: minimumMinor > 0 ? `Your minimum, ${rateWords(minimumMinor, 'month')}.` : 'Your minimum each month.' },
  ],
});

/** A monthly figure in whole pounds, as M11 shows them ("£1,050/month"); the sums underneath stay exact. */
const monthlyWords = (minor) => rateWords(Math.round((Number(minor) || 0) / 100) * 100, 'month');
/** B415 (cycle 34): a monthly figure as people read it and as a screen reader says it ("£1,050 per month", never "slash"). */
const monthlySpoken = (minor) => monthlyWords(minor).replace('/month', ' per month');
const MonthlyFigure = ({ minor }) => <><span aria-hidden="true">{monthlyWords(minor)}</span><span className="ds-sr">{monthlySpoken(minor)}</span></>;

/** A box's figure for editing, as M11 shows it: "£5,000" ("£5,000.50" with pence); '' for none. Typing either works. */
const poundsBox = (minor) => {
  if (minor == null || minor === '') return '';
  const n = Number(minor);
  return `£${(n / 100).toLocaleString('en-GB', { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
};

const CHART_HELP = {
  running: {
    title: 'How to read the chart',
    terms: [
      { term: 'Solid line', meaning: 'Income so far this year.' },
      { term: 'Dashed line', meaning: 'Projected income, from signed agreements, repeating income and drafted invoices.' },
      { term: 'Fine grey line', meaning: 'Your targets, adding up month by month.' },
    ],
  },
};

function Overview() {
  const fin = useFinance();
  const { model, settings, todayKey, financeTargets, sectors, leads, leadStages, names } = fin;
  const navigate = useNavigate();
  const isPhone = useIsPhone();
  const [mode, setMode] = useState('month');
  const [sector, setSector] = useState('all');
  const [showProjected, setShowProjected] = useState(true);
  const [panel, setPanel] = useState(null); // 'targets' | invoice panel
  // The minimum is measured after associate pay: this month's for Your targets, each month's for the chart's outline.
  const rows = useMemo(() => targetRows({ today: todayKey, lines: model.lines, targets: financeTargets, minimumMinor: Number(settings.minimum_minor) || 0,
    associatePayMinor: model.associatePay?.[monthKey(todayKey)] || 0, startMonth: model.startMonth }), [model, financeTargets, settings.minimum_minor, todayKey]);
  const fy = financialYear(todayKey, model.startMonth);
  const expected = useMemo(() => expectedIncome({ today: todayKey, untilMonth: fy.months[11], invoices: fin.invoices || [], versions: model.versions, agreements: model.agreements, repeating: model.repeating }), [todayKey, fy.months, fin.invoices, model]);
  const chart = useMemo(() => incomeChart({ today: todayKey, lines: model.lines, expected, targets: financeTargets, minimumMinor: Number(settings.minimum_minor) || 0,
    associatePay: model.associatePay || {}, sector: sector === 'all' ? null : sector, mode, showProjected, startMonth: model.startMonth }), [todayKey, model, expected, financeTargets, settings.minimum_minor, sector, mode, showProjected]);
  const newYear = useNewYearTargets(fin, fy);
  const associatesToPay = (model.associates || []).map((a) => ({ coach_id: a.coach_id, first: String(a.name || 'your associate').split(/\s+/)[0] }));
  // The same low-cash month as Today's line: the cash flow's chosen months (cash_months), signed work only.
  const { userId, invoiceReminders } = useCoachPortal();
  const toast = useToast();
  const sending = useRef(false);
  // The invoices Needs you holds drafted, so this card counts what Needs you lists (cycle 3, B20).
  const needsItems = useNeedsYouItems(todayKey, Boolean(fin.partial));
  const needs = needsYouRows({ cash: model.cashChosen || model.cash, invoices: fin.invoices || [], deadlines: fin.deadlines || [], today: todayKey, names, targetsToCheck: newYear.toCheck, associatesToPay, reminders: invoiceReminders || [], coachId: fin.coach?.id || null, now: Date.now(), draftedInNeedsYou: draftedInvoiceCount(needsItems) });
  // Send again, for a reminder whose sending couldn't be confirmed, once the coach has checked (follow-up 5, item 5).
  const sendAgain = async (reminderId) => {
    if (sending.current) return; // one request per press
    sending.current = true;
    try {
      const answer = await coachBilling(userId, { kind: 'send_reminder', reminderId, again: true });
      if (answer.ok && answer.sent) toast.saved({ message: 'Reminder sent, with the payment link.' });
      else if (answer.ok) toast.show('That reminder has already gone.');
      else toast.error(answer.message || 'That reminder didn’t send. Check your connection and try again.');
    } finally { sending.current = false; }
  };
  if (bankCheckDue({ settings, today: todayKey })) needs.push({ key: 'bank', title: `Check your bank balance for ${monthName(todayKey)}.`, link: 'Check the balance', to: '/coach/finances/cash-flow?bank=1' });
  const pipe = pipelineLine(leads, leadStages);
  // The same renewals as Clients' Renewals tab (one function), so the two counts and amounts always agree.
  const renew = renewalsLine(renewals({ today: todayKey, admin: fin.admin, coachId: fin.coach.id, engagements: rowsOf(fin.state, 'engagements'),
    agreements: fin.agreements, versions: fin.agreementVersions, orgDeals: fin.orgDeals, organisations: fin.organisations }));
  const repeatingMonthly = model.repeating.reduce((a, r) => a + r.amount_minor, 0);
  const oneOffThisMonth = (fin.outgoings || []).filter((o) => o.every === 'once' && String(o.starts_on || '').slice(0, 7) === monthKey(todayKey)).reduce((a, o) => a + (Number(o.amount_minor) || 0), 0);
  const secured = securedAhead({ today: todayKey, invoices: fin.invoices || [], versions: model.versions, agreements: model.agreements, monthlyOut: model.cash.goingOut });
  const sectorOptions = [{ value: 'all', label: 'All income' }, ...sectors.map((s) => ({ value: s, label: s }))];
  const month = rows.month;
  const year = rows.year;
  // The whole year with nothing paid and nothing projected, for all income: the calm empty state replaces the chart.
  const chartEmpty = sector === 'all' && chart.bars.every((b) => !Number(b.paid) && !Number(b.projected));
  if (fin.waiting) return <FirstWait />;
  // While only Finances' first screen is here (store.js's partial), the parts drawn from the rest (names, leads,
  // renewals) show the quiet crosshair in their own spot.
  const partial = Boolean(fin.partial);
  return (
    <>
      <FinFigures items={[
        // Each label stays on one line at every width (Tim's walk of Stage B, item 9): short words, the month and year
        // being the page's own.
        // B126 (11:22): money in, never net of refunds, with the refunds beside it ("£413 in · £800 refunded").
        { label: 'This month so far', value: poundsWords(month.paid), unit: ofWords(month.paid, month.target), bar: month.paid && month.target ? Math.min(1, month.paid / month.target) : null, empty: 'Nothing settled yet this month.', note: month.inWords },
        { label: 'This year so far', value: poundsWords(year.paid), unit: ofWords(year.paid, year.target), bar: year.paid && year.target ? Math.min(1, year.paid / year.target) : null, empty: 'Nothing settled yet this year.', note: year.inWords },
        // Secured ahead (11:05 item 3): where Tim looks first, to nudge him towards longer agreements.
        securedFigure(secured, todayKey),
      ]} />

      {/* Nothing in or due this year yet: a sentence and one next step (rule 16), never an empty chart with its lines. */}
      {chartEmpty ? (
        <FinPart title={chart.title}>
          <Empty action={{ children: FINANCES.chartEmptyAction, onClick: () => navigate('/coach/finances/money?add=payment') }}>{FINANCES.chartEmpty}</Empty>
        </FinPart>
      ) : (
        <FinPart title={chart.title} asideHide={false} aside={<ExplainLink explain={chartHelp(mode, Number(settings.minimum_minor) || 0)} helpKey={mode === 'running' ? 'finance-chart-total' : 'finance-chart'}>How to read the chart</ExplainLink>}>
          <div className="fin-ctl">
            <SegmentedControl label="Show" options={[{ value: 'month', label: 'Each month' }, { value: 'running', label: 'Running total' }]} value={mode} onChange={setMode} />
            <div className="fin-ctl-dd"><Dropdown label="Which income" options={sectorOptions} value={sector} onChange={setSector} /></div>
            <TextLink aria-pressed={!showProjected} onClick={() => setShowProjected((v) => !v)}>{chart.toggle}</TextLink>
          </div>
          <IncomeChart chart={chart} mode={mode} />
          <p className="cc-note fin-chart-note">{chart.note}</p>
        </FinPart>
      )}

      <FinPart title="Your targets" asideHide={false} aside={<TextLink onClick={() => setPanel({ kind: 'targets' })}>Edit targets</TextLink>}>
        {targetsShown([month, rows.quarter, year]).map((r) => (
          // Nothing in and no target: a sentence, never a bare £0 (rule 16; Tim's walk of Stage B, item 9), said once
          // for the rows that have neither (walk of 27 Nov, item 20).
          <FigRow key={r.label} title={r.label} facts={[r.paid || r.target ? r.figure : TARGETS_NONE, r.detail, isPhone ? null : r.minimum]} value={r.paid ? r.percentWords : null} onClick={() => setPanel({ kind: 'targets' })} label={`${r.label}: ${r.paid || r.target ? `${r.figure}.` : TARGETS_NONE} Edit targets`} />
        ))}
      </FinPart>

      {partial && <Loading label="Loading what needs you" />}
      {!partial && needs.length > 0 && (
        <FinPart title="Needs you">
          {needs.map((n) => (
            <FigRow key={n.key} title={n.title} facts={[n.small]} className="fin-needs-row" value={(
              <TextLink aria-label={`${n.link}: ${n.title}`} onClick={() => (n.reminderId ? sendAgain(n.reminderId) : n.invoiceId ? setPanel({ kind: 'overdue', id: n.invoiceId }) : n.open ? setPanel({ kind: n.open }) : navigate(n.to))}>{n.link}</TextLink>
            )} />
          ))}
        </FinPart>
      )}

      <FinPart title="Coming in">
        {partial ? <Loading label="Loading what’s coming in" /> : (
          <>
            <FigRow title="Pipeline" facts={pipe.facts} value={pipe.figure} onClick={() => navigate('/coach/leads/reports')} label={`Pipeline, ${pipe.figure || pipe.facts[0]}. Open lead reports`} />
            <FigRow title="Renewals in the next 90 days" facts={renew.facts} value={renew.figure} onClick={() => navigate('/coach/clients?tab=renewals')} label={`Renewals in the next 90 days, ${[renew.facts[0], renew.figure].filter(Boolean).join(', ')}. Open renewals`} />
            <FigRow title="Repeating income" facts={[repeatingMonthly ? 'Portal seats and memberships' : 'No portal seats or memberships yet.']} value={repeatingMonthly ? rateWords(repeatingMonthly, 'month') : null} />
          </>
        )}
      </FinPart>

      {/* Going out, with the quick + for a one-off cost (NEXT.md 8 Dec 15:22 §2, F1105-6): Cash flow's own panel, here. */}
      <FinPart title="Going out" add={<AddLink label="Add a one-off cost" haspopup="dialog" onClick={() => setPanel({ kind: 'oneoff' })} />}>
        <FigRow title="Going out each month" facts={[model.cash.goingOut ? 'Recurring outgoings and your own costs' : 'Nothing going out each month yet.', oneOffThisMonth ? `${poundsWords(oneOffThisMonth)} in one-off costs this month` : null]} value={model.cash.goingOut ? poundsWords(model.cash.goingOut) : null}
          onClick={() => navigate('/coach/finances/cash-flow')} label={`Going out each month${model.cash.goingOut ? `, ${poundsWords(model.cash.goingOut)}` : ''}. Open cash flow`} />
      </FinPart>

      <TargetsPanel open={panel?.kind === 'targets'} onClose={() => setPanel(null)} />
      <CloseGapPanel open={panel?.kind === 'gap'} onClose={() => setPanel(null)} />
      <OutgoingPanel panel={panel?.kind === 'oneoff' ? panel : null} onClose={() => setPanel(null)} />
      {panel && !['targets', 'gap', 'oneoff'].includes(panel.kind) && <InvoicePanels panel={panel} onClose={() => setPanel(null)} />}
    </>
  );
}

/** Secured ahead's figure (11:05 item 3): "4.5 months" of outgoings, "Covered to Mon 26 Apr."; a sentence when none. */
function securedFigure(secured, todayKey) {
  if (!secured.months) return { label: 'Secured ahead', value: '', empty: secured.note };
  const [n, ...unit] = secured.monthsWords.split(' ');
  if (secured.capped) return { label: 'Secured ahead', value: n, unit: unit.join(' '), note: 'Signed agreements cover your outgoings for the next 12 months.' };
  return { label: 'Secured ahead', value: n, unit: unit.join(' '), note: `Signed agreements cover your outgoings to ${dayWordsFrom(secured.until, todayKey)}.` };
}

/**
 * A new financial year (run 2's brief): when it has no targets and last year had, last year's are copied in, month for
 * month, once, as a real save; then Needs you asks Tim to check them until he saves Edit targets. Whether they were
 * copied and checked is kept with the account's page settings (finance_new_year: { year, copied_at, checked_at }).
 * Copied only once the whole store has loaded with 062 there, so a stale device copy never writes over another
 * device's targets.
 */
function useNewYearTargets(fin, fy) {
  const { userId, coach, financeTargets, whole, todayKey } = fin;
  const prefs = usePreferences(userId);
  useEffect(() => { if (userId) refreshPins(userId); }, [userId]); // at most every half a minute
  const copying = useRef(false);
  const toCopy = newYearCopyRows({ targets: financeTargets, today: todayKey, startMonth: fin.model.startMonth });
  useEffect(() => {
    if (!whole || coach062ReadyNow() !== true || !toCopy.length || copying.current) return;
    copying.current = true;
    saveRows(userId, toCopy.map((r) => ['finance_targets', { coach_id: coach.id, month: r.month, target_minor: r.target_minor }]))
      .then(() => updatePreference(userId, 'finance_new_year', () => ({ year: fy.label, copied_at: new Date().toISOString(), checked_at: null })))
      .catch(() => { copying.current = false; });
  }, [whole, toCopy.length, fy.label]);
  const ny = prefs?.finance_new_year;
  return { toCheck: Boolean(ny && Number(ny.year) === fy.label && newYearCheckDue({ copiedAt: ny.copied_at, checkedAt: ny.checked_at })) };
}

/** Edit targets saved: the new year's copied targets are checked. */
const targetsChecked = (userId, yearLabel) => updatePreference(userId, 'finance_new_year', (was) => (was && Number(was.year) === yearLabel && !was.checked_at
  ? { ...was, checked_at: new Date().toISOString() } : was)).catch(() => {});

/** Edit targets (M11 C4): Set each month, or Same every month; the minimum; footnote; Cancel and Save. */
function TargetsPanel({ open, onClose }) {
  const { userId, coach, todayKey, financeTargets, financeSettings } = useCoachPortal();
  const done = useDone();
  const settings = settingsOf(financeSettings, coach.id);
  const fy = financialYear(todayKey, Number(settings.year_start_month) || 5);
  const [form, setForm] = useState(null);
  const [problem, setProblem] = useState(null);
  useEffect(() => {
    if (!open) return;
    const have = targetsByMonth(financeTargets, fy.months);
    // A new year with none set starts from last year's, month for month, for Tim to check.
    const copied = Object.values(have).every((v) => !v) ? Object.fromEntries(copyToNewYear({ targets: financeTargets, fromYear: fy.label - 1, toYear: fy.label, startMonth: Number(settings.year_start_month) || 5 }).map((r) => [monthKey(r.month), r.target_minor])) : {};
    const each = Object.fromEntries(fy.months.map((m) => [m, poundsBox(have[m] || copied[m] || '')]));
    const thisMonth = monthKey(todayKey);
    const sameFrom = fy.months.find((m) => m >= thisMonth) || fy.months[0];
    // What the panel opened with, and each row's version then: Save sends only what changed, onto the rows as they are
    // by then, and is refused if one of them changed in another tab or device meanwhile (break-it tester, 6b run 2).
    const bases = { settings: financeSettings?.updated_at ?? null,
      months: Object.fromEntries(fy.months.map((m) => [m, (financeTargets || []).find((t) => monthKey(t.month) === m)?.updated_at ?? null])) };
    setForm({ mode: settings.targets_mode === 'same' ? 'same' : 'each', each, start: have, same: poundsBox(have[sameFrom] || copied[sameFrom] || ''), minimum: poundsBox(settings.minimum_minor), raise: '',
      startSettings: { minimum_minor: Number(settings.minimum_minor), targets_mode: settings.targets_mode }, bases });
    setProblem(null);
    // Read once as the panel opens.
  }, [open]);
  if (!form) return null;
  const read = (t) => (String(t).trim() === '' ? 0 : poundsFromTyped(t, { allowZero: true }));
  const eachTotal = fy.months.reduce((a, m) => a + (read(form.each[m]) || 0), 0);
  const sameMinor = read(form.same);
  const sums = sameMinor != null ? sameEveryMonthSums(sameMinor) : null;
  const save = () => {
    const minimum = read(form.minimum);
    if (minimum == null) { setProblem('Type your minimum as an amount, such as 2,000.'); return; }
    let raise = null;
    if (String(form.raise).trim()) {
      raise = percentFromTyped(form.raise, { min: -99.99, max: 100 });
      if (raise == null) { setProblem('Type the rise as a percentage, such as 3.'); return; }
    }
    if (form.mode === 'same' && sameMinor == null) { setProblem('Type each month’s target as an amount, such as 5,000.'); return; }
    const bad = form.mode === 'each' && fy.months.find((m) => read(form.each[m]) == null);
    if (bad) { setProblem(`Type ${monthName(bad)}’s target as an amount, such as 5,000.`); return; }
    // Only the months changed here are written, each its own row (newest wins per month), so another tab's edit to a
    // different month is never lost; Same every month never changes a month gone by.
    let changed;
    try {
      changed = targetsToSave({ mode: form.mode, each: Object.fromEntries(fy.months.map((m) => [m, read(form.each[m])])), same: sameMinor, raise, start: form.start,
        yearLabel: fy.label, today: todayKey, startMonth: Number(settings.year_start_month) || 5 });
    } catch (error) { setProblem(error.message); return; }
    // Only the settings and months changed here, each onto its row as it is now (never this panel's older copy), and
    // none of them if one changed elsewhere since the panel opened; Undo puts back only those.
    const settingsChange = {};
    if (minimum !== form.startSettings.minimum_minor) settingsChange.minimum_minor = minimum;
    if (form.mode !== form.startSettings.targets_mode) settingsChange.targets_mode = form.mode;
    const settingsKey = { coach_id: coach.id };
    const steps = [...(Object.keys(settingsChange).length ? [{ table: 'finance_settings', key: settingsKey, change: settingsChange, basedOn: form.bases.settings }] : []),
      ...changed.map((r) => ({ table: 'finance_targets', key: { coach_id: coach.id, month: r.month }, change: { target_minor: r.target_minor }, basedOn: form.bases.months[monthKey(r.month)] ?? null }))];
    const undo = async () => {
      if (Object.keys(settingsChange).length) await saveChange(userId, 'finance_settings', settingsKey, undoOf(settingsChange, form.startSettings));
      for (const r of changed) {
        const key = { coach_id: coach.id, month: r.month };
        if (form.bases.months[monthKey(r.month)] != null) await saveChange(userId, 'finance_targets', key, { target_minor: Number(form.start[monthKey(r.month)]) || 0 });
        else if (rowNow(userId, 'finance_targets', key)) await removeRow(userId, 'finance_targets', `${coach.id}|${r.month}`);
      }
    };
    const work = async () => {
      const status = steps.length ? await saveChanges(userId, steps) : 'saved';
      if (status !== 'superseded') targetsChecked(userId, fy.label);
      return status;
    };
    done(work, 'Saved.', undo).then((ok) => { if (ok) onClose(); });
  };
  const box = (label, value, onChange) => <TextField label={label} inputMode="decimal" value={value} placeholder="£" autoComplete="off" onChange={(e) => { onChange(e.target.value); setProblem(null); }} />;
  return (
    <SlidePanel open={open} onClose={onClose} title="Edit targets" draftKey="fin-targets"
      footer={<div className="cc-panel-foot"><TextLink onClick={onClose}>Cancel</TextLink><Button variant="primary" onClick={save}>Save</Button></div>}>
      <div className="cc-field"><InlineChoice label="Each month’s target" options={[{ value: 'each', label: 'Set each month' }, { value: 'same', label: 'Same every month' }]} value={form.mode} onChange={(v) => setForm({ ...form, mode: v })} semantics="radio" /></div>
      {form.mode === 'each' ? (
        <>
          <div className="cc-field fin-months">{fy.months.map((m) => <div key={m}>{box(monthName(m), form.each[m], (v) => setForm((f) => ({ ...f, each: { ...f.each, [m]: v } })))}</div>)}</div>
          <FigRow title="This financial year, adding up the months" value={poundsWords(eachTotal)} />
        </>
      ) : (
        <>
          <div className="cc-field">{box('Each month', form.same, (v) => setForm((f) => ({ ...f, same: v })))}</div>
          <FigRow title="Each quarter" value={sums ? poundsWords(sums.quarter) : ''} />
          <FigRow title="This financial year" value={sums ? poundsWords(sums.year) : ''} />
        </>
      )}
      <div className="cc-field"><TextField label="Raise them all by a percentage" inputMode="decimal" value={form.raise} placeholder="%" autoComplete="off" onChange={(e) => { setForm({ ...form, raise: e.target.value }); setProblem(null); }} /></div>
      <p className="cc-note">This month and the months after it, when you save.</p>
      <div className="cc-field">{box('Your minimum each month', form.minimum, (v) => setForm((f) => ({ ...f, minimum: v })))}</div>
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
      <p className="cc-note">Today’s Finances line and the chart follow these.</p>
    </SlidePanel>
  );
}

// ---------------------------------------------------------------- Money (M11 C5)

/** A target row with nothing in and no target set. */
const TARGETS_NONE = 'Nothing settled yet, and no target set.';


const PERIODS = [{ value: 'month', label: 'This month' }, { value: 'quarter', label: 'This quarter' }, { value: 'year', label: 'This year' }];
// On a phone the three are a joined switch of equal parts (Stage E UI tester, item 14): "This month", "This quarter" and
// "This year" can't sit side by side in 350px, so the switch reads Month, Quarter, Year under its name, Period.
const PERIODS_SHORT = [{ value: 'month', label: 'Month' }, { value: 'quarter', label: 'Quarter' }, { value: 'year', label: 'Year' }];
const PERIOD_WORDS = { month: 'this month', quarter: 'this quarter', year: 'this year' };

function Money() {
  const fin = useFinance();
  const isPhone = useIsPhone();
  const { model, todayKey, names, sectors, packages } = fin;
  const [period, setPeriod] = useState('month');
  // ?add=payment (Overview's empty chart, "Add a payment") opens Add bank payment straight away, once.
  const [params, setParams] = useSearchParams();
  const [panel, setPanel] = useState(() => (params.get('add') === 'payment' ? 'bank' : null)); // 'bank' | 'export'
  useEffect(() => { if (params.get('add')) setParams({}, { replace: true }); }, [params, setParams]);
  const figures = useMemo(() => moneyFigures({ period, today: todayKey, lines: model.lines, invoices: fin.invoices || [], versions: model.versions, agreements: model.agreements, startMonth: model.startMonth }), [period, todayKey, model, fin.invoices]);
  const bySector = sectorsFor({ figures, lines: model.lines, sectors });
  const sectorMax = Math.max(1, ...bySector.map((s) => s.paid + s.toCome));
  const sectorsShown = bySector.filter((s) => s.paid || s.toCome);
  const clients = clientRows(model.lines, figures.months);
  // A client's line: its newest line's own invoice (a refund labelled with the invoice it refunded, cycle 3 B15), else
  // what it was for as typed and Added by you (clientRowFacts in financeData.js).
  const forWhat = (c) => clientRowFacts(c, fin.invoices || []);
  // Pro bono this year: held sessions of pro bono engagements, worth the hours at your rates (the personal price per hour,
  // the middle of your packages'). Never income, never counted towards targets.
  const fy = financialYear(todayKey, model.startMonth);
  const engagements = rowsOf(fin.state, 'engagements');
  const proBonoIds = new Set(engagements.filter((e) => isProBono(e)).map((e) => e.id));
  const proBonoProfiles = new Set(engagements.filter((e) => isProBono(e)).map((e) => e.profile_id));
  const rates = (packages || []).filter((p) => Number(p.hours) > 0 && Number(p.personal_price_minor ?? p.org_price_minor) > 0).map((p) => Number(p.personal_price_minor ?? p.org_price_minor) / Number(p.hours)).sort((a, b) => a - b);
  const hourly = rates.length ? Math.round(rates[Math.floor(rates.length / 2)]) : 0;
  const pro = proBono({ sessions: (fin.sessions || []).filter((s) => proBonoIds.has(s.engagement_id) || (!s.engagement_id && proBonoProfiles.has(s.profile_id))), hourlyRateMinor: hourly, from: fy.start, to: todayKey });
  const fees = stripeFees(model.lines, [monthKey(todayKey)]);
  const waiting = waitingForPounds(model.lines);
  if (fin.waiting) return <FirstWait />;
  // While only Finances' first screen is here: clients' names and the sessions wait on the crosshair (rule 49).
  const partial = Boolean(fin.partial);
  return (
    <>
      <div className="fin-ctl fin-ctl--top"><SegmentedControl label="Period" options={isPhone ? PERIODS_SHORT : PERIODS} value={period} onChange={setPeriod} /></div>
      <FinFigures items={[
        { label: 'Settled', value: poundsWords(figures.moneyIn), empty: 'Nothing settled yet.', note: figures.refunded > 0 ? `${figures.moneyIn > 0 ? `${poundsWords(figures.moneyIn)} in · ` : ''}${poundsWords(figures.refunded)} refunded` : null },
        { label: 'Due', value: poundsWords(figures.due), empty: 'Nothing due.' },
        { label: 'Overdue', value: poundsWords(figures.overdue), empty: 'Nothing overdue.' },
        { label: 'Not invoiced yet', value: poundsWords(figures.notInvoiced), empty: 'Everything is invoiced.' },
      ]} />

      <FinPart title="By sector" aside={shareWords(period, todayKey, model.startMonth)}>
        {/* Nothing settled and nothing to come: the sentence, never a column of £0 (Stage E UI tester, item 14); a sector
            with nothing in either column is left out. */}
        {!sectorsShown.length ? <p className="cc-quiet">{`Nothing settled yet ${PERIOD_WORDS[period]}.`}</p> : (
          <div className="fin-sector-head fin-hide-phone" aria-hidden="true"><span /><span /><span>Settled</span><span>To come</span></div>
        )}
        {sectorsShown.map((s) => (
          <div key={s.sector ?? 'none'} className="fin-sector">
            <span className="fin-sector-name">{s.sector ?? 'No sector'}</span>
            <span className="fin-track" aria-hidden="true">
              <i className="fin-track-paid" style={{ width: `${(s.paid / sectorMax) * 100}%` }} />
              {s.toCome > 0 && <i className="fin-track-come" style={{ width: `${(s.toCome / sectorMax) * 100}%` }} />}
            </span>
            {/* No bare zeros (the Part 5 UI tester): a column with nothing in it says so in words. */}
            <span className="fin-sector-fig" aria-label={s.paid ? `Settled ${poundsWords(s.paid)}, ${s.share}% of income` : 'Nothing settled yet'}>{s.paid ? poundsWords(s.paid) : 'None yet'}</span>
            <span className="fin-sector-fig fin-sector-fig--come" aria-label={s.toCome ? `To come ${poundsWords(s.toCome)}` : 'Nothing to come'}>{s.toCome ? poundsWords(s.toCome) : 'None yet'}</span>
          </div>
        ))}
      </FinPart>

      <FinPart title="By client" add={<AddLink label="Add a bank payment" expanded={panel === 'bank'} onClick={() => setPanel('bank')} />}>
        {partial && <Loading label="Loading your clients" />}
        {!partial && clients.length === 0 && <p className="cc-quiet">Nothing has come in yet in this period.</p>}
        {!partial && clients.slice(0, 30).map((c) => (
          <FigRow key={c.key} title={(c.organisation_id && names.org[c.organisation_id]) || (c.profile_id && names.person[c.profile_id]) || c.payer_name || 'Settled into your bank'} facts={forWhat(c)} value={<PoundsWithOriginal pounds={c.pounds} originals={c.originals} />} />
        ))}
        <div className="cc-acts"><TextLink onClick={() => setPanel('export')}>Export to a spreadsheet</TextLink></div>
      </FinPart>

      <FinPart title="Pro bono">
        {partial ? <Loading label="Loading your pro bono hours" />
          // No hours yet: a sentence, never "0 hours" and "Worth £0" (no bare zeros, Stage E).
          : !pro.minutes ? <p className="cc-quiet">No pro bono hours yet this year.</p>
            : <FigRow title="Pro bono this year" facts={[`${hoursWords(pro.minutes)}, never counted towards targets`]} value={`Worth ${poundsWords(pro.worth)}`} />}
      </FinPart>
      {fees > 0 && <p className="cc-note">{`Stripe took ${moneyWords(fees)} in fees this month.`}</p>}
      <p className="cc-note fin-footnote">Payments in other currencies show in pounds at the rate they landed, with the amount settled underneath.</p>
      {waiting.count > 0 && <p className="cc-note">{waiting.words}</p>}
      {figures.notInPounds > 0 && <p className="cc-note">{figures.notInPounds === 1 ? 'One invoice in another currency is left out until it lands in pounds.' : `${figures.notInPounds} invoices in other currencies are left out until they land in pounds.`}</p>}

      <BankPaymentPanel open={panel === 'bank'} onClose={() => setPanel(null)} sectors={sectors} />
      <ExportPanel open={panel === 'export'} onClose={() => setPanel(null)} period={period} months={figures.months} />
    </>
  );
}

/** A pounds figure, with what was paid in another currency small and grey underneath ("$2,160"). */
function PoundsWithOriginal({ pounds, originals = {} }) {
  const other = Object.entries(originals || {}).filter(([, minor]) => minor);
  if (!other.length) return poundsWords(pounds);
  return (
    <span className="fin-fig-stack">
      <span>{poundsWords(pounds)}</span>
      {other.map(([currency, minor]) => <small key={currency} className="fin-fig-original">{moneyWords(minor, currency)}</small>)}
    </span>
  );
}

/**
 * B198 (cycle 23): a payer picked with one open invoice has it picked, and an empty amount filled with what an invoice in
 * pounds owes, so nothing is typed that could be picked (Xero's suggested match).
 */
function withOnlyInvoice(form, open) {
  if (open.length !== 1) return form;
  const inv = open[0];
  // A payment amount reads with its currency and thousands ("£12,900.00"; NEXT.md 9 Dec 08:22 polish).
  const amount = !String(form.amount).trim() && (inv.currency || 'GBP') === 'GBP' ? amountBoxWords(owedMinor(inv)) : form.amount;
  return { ...form, invoice: inv.id, amount };
}

/** Add bank payment (M11 C5; the brief's "Add a payment made to your bank"): the server saves it, marked Added by you. */
function BankPaymentPanel({ open, onClose, sectors }) {
  const { userId, todayKey, invoices } = useCoachPortal();
  const toast = useToast();
  const busy = useRef(false);
  const [form, setForm] = useState(null);
  const [problem, setProblem] = useState(null);
  useEffect(() => { if (open) { setForm({ who: null, amount: '', day: todayKey, sector: '', what: '', file: null, invoice: null }); setProblem(null); } }, [open, todayKey]);
  // B198 (cycle 23): the picked payer's open invoices, one picked for the coach when it owes exactly what was typed (or is
  // the only one), as Xero's bank reconciliation suggests the match; 'none' is the coach's own None of these.
  const openOnes = useMemo(() => openInvoicesFor(invoices, form?.who), [invoices, form?.who]);
  if (!form) return null;
  const typedMinor = poundsFromTyped(form.amount);
  const suggested = likelyInvoice(openOnes, typedMinor);
  const picked = form.invoice === 'none' ? null : openOnes.find((inv) => inv.id === form.invoice) || suggested;
  const pickInvoice = (id) => setForm((f) => {
    const inv = openOnes.find((i) => i.id === id);
    // Picking an invoice in pounds fills an empty amount with what it owes, so nothing is typed that could be picked.
    const amount = inv && !String(f.amount).trim() && (inv.currency || 'GBP') === 'GBP' ? amountBoxWords(owedMinor(inv)) : f.amount;
    return { ...f, invoice: id, amount, rest: null };
  });
  // B198 part payments (cycle 25; NEXT.md 9 Dec 08:22, Xero and Stripe Invoicing): less than what's owed goes against the
  // picked invoice; more asks where the rest goes, another of their open invoices in pounds or credit, picked, never assumed.
  const fit = picked ? paymentFit(picked, typedMinor) : null;
  const rest = fit === 'over' ? restOf(picked, typedMinor) : 0;
  const restHomes = fit === 'over' ? openOnes.filter((inv) => inv.id !== picked.id && (inv.currency || 'GBP') === 'GBP' && owedMinor(inv) >= rest) : [];
  const add = async () => {
    const amount = poundsFromTyped(form.amount);
    if (!form.who) { setProblem({ at: 'who', words: 'Type who it’s from to carry on.' }); return; }
    if (amount == null) { setProblem({ at: 'amount', words: amountProblem(form.amount, '1,200') }); return; }
    if (fit === 'over' && !form.rest) { setProblem({ at: 'rest', words: `Choose where the other ${moneyWords(rest, 'GBP')} goes to carry on.` }); return; }
    if (busy.current) return;
    busy.current = true;
    try {
      let receiptPath;
      if (form.file) receiptPath = await uploadReceipt(userId, form.file);
      // B198 (cycle 23): asked as every billing ask is (askClient.js), so the local stand-in runs the server's own code too.
      const answer = await ask('billing', 'bank_payment', { amount, arrivedOn: form.day,
        ...(form.who.kind === 'org' ? { organisationId: form.who.id } : form.who.kind === 'person' ? { profileId: form.who.id } : { payerName: form.who.name }),
        ...(picked ? { invoiceId: picked.id } : {}),
        ...(fit === 'over' ? (form.rest === 'credit' ? { restCredit: true } : { restInvoiceId: form.rest }) : {}),
        sector: form.sector || form.who.sector || undefined, whatFor: form.what.trim() || undefined, receiptPath });
      if (!answer.ok) { setProblem(answer.message); return; }
      loadCoach(userId, { again: true }).catch(() => {});
      const counts = monthKey(form.day) === monthKey(todayKey) ? 'It counts towards this month.' : `It counts towards ${monthName(form.day)}.`;
      const restWords = !answer.rest ? '' : answer.rest.credit ? ` ${moneyWords(answer.rest.credit, 'GBP')} is kept as credit for them.`
        : ` ${paymentAddedWords(answer.rest.number, answer.rest.owedMinor).replace(/^Payment added\. /, '')}`;
      // B334 (sweep slice 4, approved 18:22): "Payment added" with Undo, as every other save. A payment that settles an
      // invoice is undone inside the 12 seconds before the server settles it (settle_undo, with the rest's invoice too);
      // one that settled nothing is taken out again (bank_payment_undo). A part payment has already lowered what Stripe
      // asks for, so it has no Undo (said in the cycle 29 report).
      const undoWork = answer.settles ? async () => {
        await ask('billing', 'settle_undo', { invoiceId: answer.settles });
        if (answer.rest?.settles) await ask('billing', 'settle_undo', { invoiceId: answer.rest.settles });
        if (answer.rest?.id) await ask('billing', 'bank_payment_undo', { paymentId: answer.rest.id });
      } : !picked && answer.id ? () => ask('billing', 'bank_payment_undo', { paymentId: answer.id }) : null;
      const onUndo = undoWork && !(answer.rest && !answer.rest.settles && !answer.rest.id) ? async () => {
        try { await undoWork(); } catch (error) { toast.error(error?.message || 'That didn’t undo. Check your connection and try again.'); }
        loadCoach(userId, { again: true }).catch(() => {});
      } : undefined;
      toast.saved({ message: picked ? `${paymentAddedWords(shownInvoiceNumber(picked), Number(answer.owedMinor) || 0, picked.currency || 'GBP')}${restWords}` : `Payment added. ${counts}`, onUndo, ...(answer.rest ? { long: true } : {}) });
      onClose();
    } catch (error) {
      setProblem(error?.message || 'That didn’t save. Check your connection and try again.');
    } finally { busy.current = false; }
  };
  const at = (key) => (problem && typeof problem === 'object' && problem.at === key ? <p className="cc-problem" role="alert">{problem.words}</p> : null);
  return (
    <SlidePanel open={open} onClose={onClose} title="Add bank payment" draftKey="fin-bank-payment"
      footer={<div className="cc-panel-foot"><TextLink onClick={onClose}>Cancel</TextLink><Button variant="primary" onClick={add}>Add payment</Button></div>}>
      <div className="cc-field"><WhoPicker label="Who’s it from?" value={form.who} anyName detail={(f) => payerDetail(f.kind, openInvoicesFor(invoices, f).length)}
        onChange={(who) => { setForm((f) => withOnlyInvoice({ ...f, who, invoice: null }, openInvoicesFor(invoices, who))); setProblem(null); }} />{at('who')}</div>
      {openOnes.length > 0 && (
        <div className="cc-field"><Dropdown label="Which invoice does it settle?" value={picked ? picked.id : 'none'} onChange={pickInvoice}
          options={[...openOnes.map((inv) => ({ value: inv.id, label: invoiceChoiceWords(inv, todayKey) })), { value: 'none', label: 'None of these' }]} /></div>
      )}
      <div className="cc-field cc-two">
        <TextField label="Amount" inputMode="decimal" value={form.amount} placeholder="£" autoComplete="off" onChange={(e) => { setForm({ ...form, amount: e.target.value, rest: null }); setProblem(null); }} />
        <DatePicker label="When did it arrive?" value={form.day} min="2000-01-01" max={todayKey} onChange={(day) => setForm({ ...form, day })} />
      </div>
      {at('amount')}
      {fit === 'over' && (
        <div className="cc-field"><Dropdown label={`Where does the other ${moneyWords(rest, 'GBP')} go?`} value={form.rest || ''} placeholder="Choose one"
          onChange={(v) => { setForm((f) => ({ ...f, rest: v })); setProblem(null); }}
          options={[...restHomes.map((inv) => ({ value: inv.id, label: invoiceChoiceWords(inv, todayKey) })), { value: 'credit', label: 'Keep it as credit' }]} />{at('rest')}</div>
      )}
      <div className="cc-field"><Dropdown label="Which sector?" options={sectors.map((s) => ({ value: s, label: s }))} value={form.sector || form.who?.sector || sectors[0]} onChange={(v) => setForm({ ...form, sector: v })} /></div>
      {!picked && <div className="cc-field"><TextField label="What was it for?" value={form.what} maxLength={200} placeholder="Such as an invoice number" autoComplete="off" onChange={(e) => setForm({ ...form, what: e.target.value })} /></div>}
      <ReceiptField file={form.file} onChange={(file) => setForm((f) => ({ ...f, file }))} />
      {typeof problem === 'string' && <p className="cc-problem" role="alert">{problem}</p>}
    </SlidePanel>
  );
}

/** Export to a spreadsheet (M11 C5, with its leftover put right): this period's payments and refunds, Excel or CSV. */
function ExportPanel({ open, onClose, period, months }) {
  const fin = useFinance();
  const { model, todayKey, names, clients, organisations } = fin;
  const toast = useToast();
  const [what, setWhat] = useState(period);
  const [format, setFormat] = useState('xlsx');
  useEffect(() => { if (open) setWhat(period); }, [open, period]);
  const go = () => {
    const ms = what === period ? months : moneyFigures({ period: what, today: todayKey, lines: [], startMonth: model.startMonth }).months;
    const label = financialYear(`${ms[0]}-01`, model.startMonth).label;
    const people = Object.fromEntries(Object.entries(names.person).map(([id, name]) => [id, { name, country: (clients || []).find((c) => c.id === id)?.country || '' }]));
    const orgs = Object.fromEntries((organisations || []).map((o) => [o.id, { name: o.name, country: o.country || '' }]));
    const exp = yearExport({ yearLabel: label, startMonth: model.startMonth, today: todayKey, lines: model.lines, invoices: fin.invoices || [], people, organisations: orgs });
    const rows = exp.rows.filter((r) => (r[1] === 'Payment' || r[1] === 'Refund') && ms.includes(monthKey(r[0])));
    const name = `payments-${PERIODS.find((p) => p.value === what).label.toLowerCase().replace(/\s+/g, '-')}-${todayKey}`;
    if (format === 'csv') download(`${name}.csv`, `﻿${toCsv([[...EXPORT_COLUMNS], ...rows])}`, 'text/csv;charset=utf-8');
    else download(`${name}.xlsx`, xlsxBytes([[...EXPORT_COLUMNS], ...rows], 'Payments'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast.show('Downloading the spreadsheet.');
    onClose();
  };
  const count = (p) => {
    const ms = moneyFigures({ period: p, today: todayKey, lines: [], startMonth: model.startMonth }).months;
    return model.lines.filter((l) => ms.includes(l.month)).length;
  };
  const options = PERIODS.map((p) => ({ value: p.value, label: `${p.label}’s payments, ${count(p.value)}` }));
  return (
    <SlidePanel open={open} onClose={onClose} title="Export to a spreadsheet" footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" onClick={go}>Download</Button></div>}>
      <div className="cc-field"><Dropdown label="What to export" options={options} value={what} onChange={setWhat} /></div>
      <div className="cc-field"><InlineChoice label="Format" options={[{ value: 'xlsx', label: 'Excel' }, { value: 'csv', label: 'CSV' }]} value={format} onChange={setFormat} semantics="radio" /></div>
      {/* Two help lines (NEXT.md 10 Dec 09:22 answer 3): one sentence, what each row holds behind the ⓘ. */}
      <p className="cc-note" data-help="export"><SentenceInfo explain={EXPORT_HELP.payments} helpKey="finance-export">Every payment and refund in the period.</SentenceInfo></p>
    </SlidePanel>
  );
}

// ---------------------------------------------------------------- Cash flow (M11 C6)

const HORIZON_OPTIONS = [{ value: '3', label: '3 months' }, { value: '6', label: '6 months' }, { value: '12', label: '12 months' }];

function CashFlow() {
  const [likely, setLikely] = useState(false);
  // Likely deals come from the leads, which aren't here while only Finances' first screen is (rule 49).
  const { partial } = useCoachPortal();
  const fin = useFinance({ includeLikely: likely && !partial });
  const navigate = useNavigate();
  const { model, todayKey, userId, settings, outgoings, outgoingGroups } = fin;
  const [params, setParams] = useSearchParams();
  const [panel, setPanel] = useState(() => (params.get('bank') === '1' ? { kind: 'bank' } : params.get('gap') === '1' ? { kind: 'gap' } : params.get('add') === 'cost' ? { kind: 'oneoff' } : null));
  useEffect(() => { if (params.get('bank') || params.get('gap') || params.get('add')) setParams({}, { replace: true }); }, [params, setParams]);
  const cash = model.cash;
  // Each associate at their 3-month average, from the same read of their sessions as the forecast (useFinance).
  const monthly = (model.associates || []).map((a) => ({ name: a.name, monthlyMinor: threeMonthAverage({ coachId: a.coach_id, rateMinor: a.hourly_rate_minor, sessions: associateSessionsForForecast(fin.associateSessions, Date.now()), month: monthKey(todayKey), noShowsPaid: settings.no_shows_paid, monthMinutes: model.monthMinutes }) }));
  const list = outgoingRows({ outgoings, today: todayKey, associates: monthly });
  const businessRows = list.rows.filter((r) => r.paidBy !== 'me');
  const meRows = list.rows.filter((r) => r.paidBy === 'me');
  const fy = financialYear(todayKey, model.startMonth);
  const oneOffs = (outgoings || []).filter((o) => o.every === 'once' && o.starts_on >= fy.start).sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const secured = securedAhead({ today: todayKey, invoices: fin.invoices || [], versions: model.versions, agreements: model.agreements, monthlyOut: cash.goingOut });
  const toast = useToast();
  // Only how far ahead, onto the settings as they are now; refused (and said) when another device changed them since.
  const setMonths = (v) => saveChange(userId, 'finance_settings', { coach_id: settings.coach_id }, { cash_months: Number(v) })
    .then((status) => { if (status === 'superseded') toast.error(SUPERSEDED_MESSAGE); }).catch(() => {});
  const groups = offeredGroups((outgoingGroups || []).map((g) => g.name)); // B291, B292: never Your pay; Premises and office, Other
  const single = (r) => (r.items || []).length === 1 && r.items[0].name;
  const rowTitle = (r) => single(r) || r.group;
  const rowFacts = (r) => (single(r) ? r.group : r.names);
  const keepWords = settings.keep_above_minor == null ? 'About 2 months of outgoings' : 'The level you set';
  const noBalance = settings.bank_balance_minor == null && !settings.bank_checked_at;
  // C24-F2 (cycle 25; NEXT.md 9 Dec 09:22): with no balance and no outgoing yet there's nothing to draw, so the part is
  // the one line and Add your bank balance alone: no flat chart, no rows of £0 and no How far ahead until there's one.
  const nothingAdded = noBalance && !(outgoings || []).length;
  if (fin.waiting) return <FirstWait />;
  return (
    <>
      <FinFigures items={[
        // Cash now (11:05 item 1): the one starting figure with its day, then every settlement in and outgoing since.
        { label: 'Cash now', value: noBalance ? '' : poundsWords(cash.cashNow), empty: 'Your bank balance isn’t added yet.',
          note: settings.bank_checked_at ? `From your balance on ${dayWordsFrom(dayOfInstant(settings.bank_checked_at), todayKey)}.` : null },
        securedFigure(secured, todayKey),
        { label: 'Going out each month', value: poundsWords(cash.goingOut), empty: 'Nothing going out each month.' },
        // The lowest point only from a forecast that knows enough (10:45 item 1): never an alarming figure from nothing.
        cash.known ? { label: 'Lowest point', value: poundsWords(cash.lowest.cash), unit: cash.lowest.words } : { label: 'Lowest point', value: '', empty: 'Not known yet.' },
      ]} />

      <FinPart title="Cash at the end of each month">
        {/* An empty forecast says what's missing, with the one step to add it (10:45 item 1). */}
        {cash.missing && <Empty className="fin-missing" action={noBalance ? { children: 'Add your bank balance', onClick: () => setPanel({ kind: 'bank' }) } : { children: 'Add an invoice', onClick: () => navigate('/coach/finances/invoices') }}>{cash.missing}</Empty>}
        <CashWarningLine warning={cash.warning} onOpen={() => setPanel({ kind: 'gap' })} />
        {/* A balance with nothing signed coming in and no dip (15:22 §2): said once, quietly. */}
        {cash.note && <p className="cc-note fin-nothing-in">{cash.note}</p>}
        {!nothingAdded && <>
        <div className="fin-ctl">
          <SegmentedControl label="How far ahead" options={HORIZON_OPTIONS} value={String(fin.months)} onChange={setMonths} />
          <TextLink aria-pressed={likely} onClick={() => setLikely((v) => !v)}>{likely ? 'Leave out likely deals' : 'Include likely deals'}</TextLink>
        </div>
        <CashChart cash={cash} />
        <div className="fin-table" role="table" aria-label="Cash at the end of each month">
          <div className="fin-trow fin-trow--head" role="row"><span role="columnheader"><span className="fin-sr">Month</span></span><span role="columnheader">In</span><span role="columnheader">Out</span><span role="columnheader">Cash</span></div>
          {cash.rows.map((r) => (
            <div key={r.month} className="fin-trow" role="row">
              <span role="rowheader"><b>{r.label}</b>{r.belowWords && <small>{r.belowWords}</small>}</span>
              {/* What's coming in, marked as 11:05 item 2 asks: the part a signed agreement secures under the figure. */}
              <span role="cell">{poundsWords(r.in)}{r.inSecured > 0 && <small className="fin-in-secured">{r.inSecured === r.in ? 'Secured' : `${poundsWords(r.inSecured)} secured`}</small>}</span>
              <span role="cell" className="fin-quiet-fig">{poundsWords(r.out)}</span>
              <span role="cell">{poundsWords(r.cash)}</span>
            </div>
          ))}
        </div>
        {cash.notInPounds > 0 && <p className="cc-note">Money in other currencies is left out until it lands in pounds.</p>}
        <p className="cc-note">Money in comes only from invoices and signed agreements. Secured is what a signed agreement still has to come.</p>
        </>}
      </FinPart>

      <FinPart title="One-off costs" add={<AddLink label="Add a one-off cost" expanded={panel?.kind === 'oneoff' && !panel.id} onClick={() => setPanel({ kind: 'oneoff' })} />}>
        {oneOffs.length === 0 && <p className="cc-quiet fin-none">No one-off costs this year.</p>}
        {oneOffs.map((o) => <FigRow key={o.id} title={o.name} facts={[dayWordsFrom(o.starts_on, todayKey), o.group_name, paidByOf(o) === 'me' ? 'Me' : null]} value={poundsWords(o.amount_minor)} onClick={() => setPanel({ kind: 'oneoff', id: o.id })} label={`Edit ${o.name}`} />)}
      </FinPart>

      {/* B415 (cycle 34): no "£0/month" over "No business outgoings yet." (a bare zero beside its own sentence), and the
          figure is spoken "per month". */}
      <FinPart title="Recurring outgoings" aside={businessRows.length ? <MonthlyFigure minor={list.businessTotal} /> : null} add={<AddLink label="Add a recurring outgoing" expanded={panel?.kind === 'outgoing' && !panel.id && !panel.me} onClick={() => setPanel({ kind: 'outgoing' })} />}>
        {businessRows.length === 0 && <p className="cc-quiet fin-none">No business outgoings yet.</p>}
        {/* B254 (cycle 25): an outgoing's own name comes first; a group of one reads as that outgoing, its group under it. */}
        {businessRows.map((r) => <FigRow key={`b:${r.group}`} title={rowTitle(r)} facts={[rowFacts(r)]} value={monthlyWords(r.monthly)} onClick={() => setPanel({ kind: 'group', group: r.group, paidBy: 'business' })} label={`${rowTitle(r)}, ${monthlySpoken(r.monthly)}`} />)}
      </FinPart>

      {/* Me (paid by the business), 11:05 item 5: Tim's own costs the business pays. The forecast counts them; profit doesn't. */}
      <FinPart title={PAID_BY_WORDS.me} aside={meRows.length ? <MonthlyFigure minor={list.meTotal} /> : null} add={<AddLink label="Add one of your own costs" expanded={panel?.kind === 'outgoing' && !panel.id && Boolean(panel.me)} onClick={() => setPanel({ kind: 'outgoing', me: true })} />}>
        {meRows.length === 0 && <p className="cc-quiet fin-none">None of your own costs yet, such as your salary or rent.</p>}
        {meRows.map((r) => <FigRow key={`m:${r.group}`} title={rowTitle(r)} facts={[rowFacts(r)]} value={monthlyWords(r.monthly)} onClick={() => setPanel({ kind: 'group', group: r.group, paidBy: 'me' })} label={`${rowTitle(r)}, ${monthlySpoken(r.monthly)}`} />)}
        <p className="cc-note">The cash forecast counts these. Profit, and what’s set aside for tax, counts business costs only. Your accountant confirms how you take it.</p>
      </FinPart>

      <FinPart title="Settings">
        <FigRow title="Tax pot" facts={['An estimate, set aside from profit and paid out on each tax date']} value={poundsWords(cash.taxPotNow || 0)} onClick={() => setPanel({ kind: 'settings' })} />
        <FigRow title="Your bank balance" facts={[settings.bank_checked_at ? `On ${dayWordsFrom(dayOfInstant(settings.bank_checked_at), todayKey)}` : 'Not added yet']} value={settings.bank_balance_minor == null ? '' : poundsWords(settings.bank_balance_minor)} onClick={() => setPanel({ kind: 'bank' })} />
        <FigRow title="Set aside for tax" facts={['Of profit, each month, an estimate']} value={`${Number(settings.tax_share_percent)}%`} onClick={() => setPanel({ kind: 'settings' })} />
        <FigRow title="Keep cash above" facts={[keepWords]} value={poundsWords(cash.keepAbove)} onClick={() => setPanel({ kind: 'settings' })} />
      </FinPart>

      <GroupPanel panel={panel?.kind === 'group' ? panel : null} rows={list.rows} onClose={() => setPanel(null)} onOpen={(id) => setPanel({ kind: 'outgoing', id, back: panel })} onAdd={() => setPanel({ kind: 'outgoing', group: panel.group, me: panel.paidBy === 'me' })} />
      <OutgoingPanel panel={panel?.kind === 'outgoing' || panel?.kind === 'oneoff' ? panel : null} groups={groups} onClose={() => setPanel(null)} />
      <BankBalancePanel open={panel?.kind === 'bank'} onClose={() => setPanel(null)} />
      <CashSettingsPanel open={panel?.kind === 'settings'} onClose={() => setPanel(null)} keepAbove={cash.keepAbove} />
      <CloseGapPanel open={panel?.kind === 'gap'} onClose={() => setPanel(null)} />
    </>
  );
}

/** A group of outgoings (M11's "Software" panel): each with its monthly average, then Add recurring outgoing and Done. */
function GroupPanel({ panel, rows, onClose, onOpen, onAdd }) {
  const { outgoings, todayKey } = useCoachPortal();
  if (!panel) return null;
  const paidBy = panel.paidBy || 'business';
  const row = rows.find((r) => r.group === panel.group && (r.paidBy || 'business') === paidBy);
  const mine = (outgoings || []).filter((o) => o.every !== 'once' && (o.group_name || 'Other') === panel.group && paidByOf(o) === paidBy && (!o.ends_on || o.ends_on >= todayKey));
  return (
    <SlidePanel open onClose={onClose} title={panel.group} footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" onClick={onClose}>Done</Button></div>}>
      {(row?.items || []).map((it) => {
        const o = mine.find((x) => x.name === it.name);
        return <FigRow key={it.name} title={it.name} value={monthlyWords(it.monthly)} onClick={o ? () => onOpen(o.id) : undefined} label={o ? `Edit ${it.name}` : undefined} />;
      })}
      <div className="cc-add"><AddButton onClick={onAdd}>Add recurring outgoing</AddButton></div>
    </SlidePanel>
  );
}

/** Your bank balance (M11 C6): what's in the business account today, kept with when it was checked. */
function BankBalancePanel({ open, onClose }) {
  const { userId, coach, financeSettings, todayKey } = useCoachPortal();
  const done = useDone();
  const settings = settingsOf(financeSettings, coach.id);
  const [typed, setTyped] = useState('');
  const [day, setDay] = useState(todayKey);
  const [problem, setProblem] = useState(null);
  const basedOn = useRef(null); // the settings' version as the panel opened
  useEffect(() => { if (open) { setTyped(typedPounds(settings.bank_balance_minor)); setDay(todayKey); setProblem(null); basedOn.current = financeSettings?.updated_at ?? null; } }, [open]);
  const save = async () => {
    const t = String(typed).trim();
    const minus = t.startsWith('-') || t.startsWith('−');
    const minor = poundsFromTyped(t.replace(/^[-−]/, ''), { allowZero: true });
    if (minor == null) { setProblem(amountProblem(t.replace(/^[-−]/, ''), '4,200', { allowZero: true }) === TOO_MUCH ? TOO_MUCH : 'Type the balance as an amount, such as 4,200.'); return; }
    const balance = minus ? -minor : minor;
    // Cash now's starting figure with its day (11:05 item 1): today's is as of now; an earlier day's is as of that day's
    // end on Tim's clock, so everything settled and paid out after it is counted from there.
    const on = day && day < todayKey ? day : todayKey;
    const check = { id: newId(), coach_id: coach.id, balance_minor: balance, checked_on: on };
    // Only the balance and when it was checked, onto the settings as they are now; nothing if they changed elsewhere since.
    const key = { coach_id: coach.id };
    const change = { bank_balance_minor: balance, bank_checked_at: on === todayKey ? new Date().toISOString() : instantAt(on, '23:59', shownZone()).toISOString() };
    const was = settingsOf(rowNow(userId, 'finance_settings', key), coach.id);
    const ok = await done(async () => {
      const status = await saveChange(userId, 'finance_settings', key, change, { basedOn: basedOn.current });
      if (status === 'superseded') return status;
      await saveRow(userId, 'bank_balance_checks', check);
      return status;
    }, 'Saved.', async () => { await saveChange(userId, 'finance_settings', key, undoOf(change, was)); await removeRow(userId, 'bank_balance_checks', check.id); });
    if (ok) onClose();
  };
  return (
    <SlidePanel open={open} onClose={onClose} title="Your bank balance" draftKey="fin-bank-balance"
      footer={<div className="cc-panel-foot"><TextLink onClick={onClose}>Cancel</TextLink><Button variant="primary" onClick={save}>Save</Button></div>}>
      <div className="cc-field"><TextField label={day === todayKey ? 'What’s in your business account today?' : 'What was in your business account?'} inputMode="decimal" value={typed} placeholder="£" autoComplete="off" onChange={(e) => { setTyped(e.target.value); setProblem(null); }} /></div>
      <div className="cc-field"><DatePicker label="On which day?" value={day} min="2000-01-01" max={todayKey} onChange={(d) => setDay(d && d > todayKey ? todayKey : d)} /></div>
      <p className="cc-note">From then on, every payment in and every outgoing on its day is counted for you. Edit it at any time.</p>
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
    </SlidePanel>
  );
}

/** Cash flow settings (M11 C6): the share of profit to set aside for tax, and the level to keep cash above. */
function CashSettingsPanel({ open, onClose, keepAbove }) {
  const { coach, financeSettings } = useCoachPortal();
  const saveSettings = useSaveSettings();
  const settings = settingsOf(financeSettings, coach.id);
  const [form, setForm] = useState({ tax: '', keep: '', start: { tax: '', keep: '' } });
  const [problem, setProblem] = useState(null);
  const basedOn = useRef(null); // the settings' version as the panel opened
  useEffect(() => {
    if (!open) return;
    basedOn.current = financeSettings?.updated_at ?? null;
    // "Keep cash above" shows only a level Tim set; empty is the default (about 2 months of outgoings).
    const start = { tax: String(Number(settings.tax_share_percent)), keep: typedPounds(settings.keep_above_minor) };
    setForm({ ...start, start });
    setProblem(null);
  }, [open]);
  const save = async () => {
    // Only what was changed here is saved: saving one never fixes the other.
    const { change, problem: why } = cashSettingsChange({ start: form.start, tax: form.tax, keep: form.keep });
    if (why) { setProblem(why); return; }
    if (!change) { onClose(); return; }
    if (await saveSettings(change, 'Saved.', { basedOn: basedOn.current })) onClose();
  };
  return (
    <SlidePanel open={open} onClose={onClose} title="Cash flow settings" draftKey="fin-cash-settings"
      footer={<div className="cc-panel-foot"><TextLink onClick={onClose}>Cancel</TextLink><Button variant="primary" onClick={save}>Save</Button></div>}>
      <div className="cc-field"><TextField label="Share of profit to set aside for tax" inputMode="decimal" value={form.tax} placeholder="%" autoComplete="off" onChange={(e) => { setForm({ ...form, tax: e.target.value }); setProblem(null); }} /></div>
      <div className="cc-field"><TextField label="Keep cash above" inputMode="decimal" value={form.keep} placeholder={poundsWords(keepAbove)} autoComplete="off" onChange={(e) => { setForm({ ...form, keep: e.target.value }); setProblem(null); }} /></div>
      <p className="cc-note">Leave it empty to keep about 2 months of outgoings.</p>
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
    </SlidePanel>
  );
}

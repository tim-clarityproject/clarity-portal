import { useRef, useState } from 'react';
import { TOAST_UNDO_MS } from '../../components/design/timing';
import { useLocation, useNavigate } from 'react-router-dom';
import DesignHeader from '../../components/DesignHeader';
import { B2_LINES } from '../../content/pageLines/client';
import {
  Button, Card, ChartTips, Choice, DatePicker, Empty, EmptyState, IconButton, MoreLink, PageOpening, SegmentedControl, useToast,
} from '../../components/design';
import WheelSectional from '../../components/wheelOfLife/WheelSectional';
import WheelRadar from '../../components/wheelOfLife/WheelRadar';
import WheelDelta from '../../components/wheelOfLife/WheelDelta';
import WheelSpark from '../../components/wheelOfLife/WheelSpark';
import { formatClockTime } from '../../lib/dateFormatter';
import { getAppDay } from '../../lib/time/appDay.js';
import {
  DEFAULT_PRESET, RANGE_PRESETS, activeAreas, areaName, checkinAverage, computeStats,
  effectiveChartStyle, focusToShow, formatCheckinDate, inRange, isInRange, newestCheckin,
  oneDecimal, presetRange, rangeEndingOn, removedAreaNames, tableRows,
} from '../../lib/wheelOfLife';
import { deleteCheckin, restoreCheckin, setChartStyle } from '../../lib/wheelOfLifeApi';
import useWheelData from './useWheelData';
import useArrivalToast from './useArrivalToast';
import useIsPhone from './useIsPhone';
import WheelLoadState from './WheelLoadState';
import '../../styles/wheelOfLife.css';

const fd = formatCheckinDate;
// A check-in named by its day, with its time when another check-in it's set beside is on the same day ("30 Nov, 09:12"),
// so two the same day are never "30 Nov with 30 Nov" (the Stage E UI tester, 2).
const named = (c, others = []) => (others.some((o) => o && o !== c && o.date === c.date) && c.checkinAt
  ? `${fd(c.date)}, ${formatClockTime(c.checkinAt)}`
  : fd(c.date));
// The table's column heads: the day alone, or the time alone when both ends are on the same day.
const head = (c, other) => (other && other !== c && other.date === c.date && c.checkinAt ? formatClockTime(c.checkinAt) : fd(c.date, false));
const MINUS = '−';
const PRESET_OPTIONS = RANGE_PRESETS.map((p) => ({ value: p.key, label: p.label }));

// /life-balance-review/results - the one-pager of the approved mock-up
// (wheel-of-life.html R.onepager, legend, delta, spark), with real data
// and the logic in src/lib/wheelOfLife.js (spec section 6). Everything is
// worked out from the areas on the wheel NOW; the date range picks which
// check-ins are compared. /life-balance-review/results?to=YYYY-MM-DD (from
// My reviews) opens the six months up to that date.
export default function WheelResults() {
  const location = useLocation();
  const toast = useToast();
  useArrivalToast(toast.show);
  const data = useWheelData({ withChartStyle: true });

  if (data.loading || data.error) {
    return <WheelLoadState loading={data.loading} error={data.error} onRetry={data.reload} />;
  }
  const to = new URLSearchParams(location.search).get('to');
  return (
    <OnePager
      all={data.areas.all}
      initialCheckins={data.checkins}
      initialStyle={data.chartStyle}
      initialTo={/^\d{4}-\d{2}-\d{2}$/.test(to || '') ? to : null}
      savedId={location.state?.savedId || null}
    />
  );
}

// What the wheel shows, said in words under it (Tim, 26 Oct: no keys,
// label things directly). One sentence per line. Every area also has
// its own pop-up.
function WheelWords({ style, range, hasTargets }) {
  const one = range.length === 1;
  const ends = [range[0], range[range.length - 1]];
  const first = named(ends[0], ends);
  const last = named(ends[1], ends);
  const lines = [];
  if (style === 'sectional') {
    lines.push(`Each slice is filled to your score on ${last}.`);
    if (!one) lines.push(`The faint line in each slice marks your score on ${first}, and green slices went up.`);
    if (hasTargets) lines.push('The dashed arc is your target, and it turns green once reached.');
  } else {
    lines.push(`The outline is your latest check-in, on ${last}.`);
    if (!one) lines.push(`The faint dashed outline is ${first}, and green dots show the areas that went up.`);
    if (hasTargets) lines.push('The dotted line shows your targets.');
  }
  return (
    <div className="wol-words">
      {lines.map((l) => <p key={l}>{l}</p>)}
    </div>
  );
}

// good: a rise, in green (Tim, 26 Oct).
function Stat({ label, value, note, good = false }) {
  return <div><b>{label}</b><strong className={good ? 'wol-good' : undefined}>{value}</strong><span>{note}</span></div>;
}

// The average's line under it, a full sentence: up, down, or the same (never "Up 0.0 from 7.2"; the Stage E UI tester, 2).
function averageLine(s) {
  const move = oneDecimal(s.averageMove);
  if (move === oneDecimal(0)) return `It’s the same as at the start, ${oneDecimal(s.averageFrom)}.`;
  return `It’s ${s.averageUp ? 'up' : 'down'} ${move} from ${oneDecimal(s.averageFrom)}.`;
}

function OnePager({ all, initialCheckins, initialStyle, initialTo, savedId }) {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const phone = useIsPhone();
  const here = `${location.pathname}${location.search}`;
  const [checkins, setCheckins] = useState(initialCheckins);
  const [rangeChoice, setRangeChoice] = useState(() => (initialTo ? rangeEndingOn(initialTo) : { preset: DEFAULT_PRESET }));
  const [style, setStyle] = useState(initialStyle);

  const areas = activeAreas(all);
  const today = getAppDay();
  // The page's one main button sits in its opening (rule 12); the quiet links at its foot.
  const newCheckin = <Button variant="primary" onClick={() => navigate('/life-balance-review/check-in')}>New check-in</Button>;
  const acts = (
    <div className="wol-foot-links">
      <MoreLink onClick={() => navigate('/life-balance-review/targets', { state: { from: here } })}>Set targets</MoreLink>
      <MoreLink onClick={() => navigate('/life-balance-review/areas', { state: { from: here } })}>Edit your areas</MoreLink>
    </div>
  );

  // Deleted at once, "Deleted" with Undo, like every other saved item (Tim's answer, Stage E Q2: no dialog). Undo brings
  // back the check-in and its Draft 6 answers (071's row, or this device's copy before it). Deletes made while the
  // last one's Undo still shows join it: one toast, "2 deleted", whose Undo brings every one back (the Stage E break-it
  // tester, P1: the second toast used to replace the first, which then couldn't be undone).
  const recentDeletes = useRef({ items: [], until: 0 });
  const remove = async (id) => {
    const res = await deleteCheckin(id);
    if (res.error) {
      toast.error(res.error.message);
      return;
    }
    setCheckins((list) => list.filter((c) => c.id !== id));
    const now = Date.now();
    const items = now < recentDeletes.current.until ? [...recentDeletes.current.items, res.data] : [res.data];
    recentDeletes.current = { items, until: now + TOAST_UNDO_MS };
    toast.saved({
      message: items.length > 1 ? `${items.length} deleted` : 'Deleted',
      // Its Undo brings back every one, so it takes the last toast's place (B545's `replaces`).
      replaces: items.length > 1,
      onUndo: async () => {
        recentDeletes.current = { items: [], until: 0 };
        const backs = [];
        let problem = null;
        for (const deleted of items) {
          const back = await restoreCheckin(deleted);
          if (back.error) problem = back.error.message;
          else backs.push(back.data);
        }
        if (problem) toast.error(problem);
        // Back in their places, newest first as listCheckins gives them.
        setCheckins((list) => [...list, ...backs.filter((b) => !list.some((c) => c.id === b.id))]
          .sort((a, b) => (b.checkinAt?.getTime?.() || 0) - (a.checkinAt?.getTime?.() || 0)));
      },
    });
  };

  // No check-ins at all.
  if (!checkins.length) {
    return (
      <div className="ui-root">
        <DesignHeader />
        <main className="plan-page wol-page wol-page--open wol-enter">
          <PageOpening
            title="Life balance review"
            line={B2_LINES.lifeBalance}
            action={<Button variant="primary" onClick={() => navigate('/life-balance-review/check-in')}>Start check-in</Button>}
          />
          <Card label="Your wheel">
            <Empty>No check-ins yet. Your wheel shows after your first check-in.</Empty>
          </Card>
        </main>
      </div>
    );
  }

  // The range: a preset is counted back from the newest check-in, so it
  // follows a deletion; custom dates stay as typed.
  const r = rangeChoice.preset ? presetRange(rangeChoice.preset, checkins) : rangeChoice;
  const rg = inRange(checkins, r.from, r.to);
  const newest = newestCheckin(checkins);
  const setDate = (k, v) => {
    if (!v) return;
    setRangeChoice({ preset: '', from: k === 'from' ? v : r.from, to: k === 'to' ? v : r.to });
  };

  let summary;
  const ends = [rg[0], rg[rg.length - 1]];
  if (rg.length > 1) summary = <>Comparing <b>{named(ends[0], ends)}</b> with <b>{named(ends[1], ends)}</b>{`, across ${rg.length} check-ins.`}</>;
  else if (rg.length === 1) summary = <>One check-in in this range, <b>{fd(rg[0].date)}</b>. Widen the range to compare.</>;
  else summary = 'No check-ins in this range.';

  const header = (
    <>
      <PageOpening label={`Latest check-in ${fd(newest.date)}`} title="Life balance review" line={B2_LINES.lifeBalance} action={newCheckin} />
      <div className="wol-range wol-rv" style={{ '--i': 3 }}>
        <div className="wol-rtop">
          <small>Date range</small>
          <Choice
            className="wol-pre"
            ariaLabel="Date range"
            options={PRESET_OPTIONS}
            value={rangeChoice.preset}
            onChange={(key) => setRangeChoice({ preset: key })}
          />
        </div>
        <div className="wol-dates">
          <div>
            <DatePicker label="From" value={r.from} min="1900-01-01" max={today} onChange={(key) => setDate('from', key)} />
          </div>
          <div>
            <DatePicker label="To" value={r.to} min="1900-01-01" max={today} onChange={(key) => setDate('to', key)} />
          </div>
        </div>
        <div className="wol-rsum">{summary}</div>
      </div>
    </>
  );

  if (!rg.length) {
    return (
      <div className="ui-root">
        <DesignHeader />
        <div className="plan-page wol-page wol-page--open wol-enter">
          {header}
          <EmptyState question="No check-ins between these dates. Choose a wider range, or start a new check-in." />
          {acts}
        </div>
      </div>
    );
  }

  const first = rg[0];
  const last = rg[rg.length - 1];
  const one = rg.length === 1;
  const firstWhen = named(first, ends);
  const lastWhen = named(last, ends);
  const view = effectiveChartStyle(style, areas.length, rg.length);
  const targets = Object.fromEntries(areas.map((a) => [a.key, a.target ?? null]));
  const hasTargets = areas.some((a) => a.target != null);
  const series = [];
  if (!one) {
    rg.slice(1, -1).forEach((c) => series.push({ cls: 'o', scores: c.scores }));
    series.push({ cls: 'start', scores: first.scores });
  }
  series.push({ cls: 'now', scores: last.scores });

  const chooseStyle = (next) => {
    if (next === style) return;
    setStyle(next);
    setChartStyle(next);
  };

  const s = computeStats(rg, areas);
  const name = (x) => (x ? areaName(x.area) : '');
  let fourth;
  if (s.targets) {
    fourth = s.targets.allMet
      ? <Stat label="Targets" value="All met" note={`${s.targets.onTarget} of ${s.targets.withTarget} on target`} />
      : <Stat label="Furthest from target" value={`${s.targets.gap} below`} note={`${areaName(s.targets.area)} has the furthest to go. ${s.targets.onTarget} of ${s.targets.withTarget} areas are on target.`} />;
  }
  let stats;
  if (one) {
    stats = (
      <>
        <Stat label="Average" value={oneDecimal(s.average)} note="out of 10" />
        <Stat label="Highest" value={s.highest ? s.highest.score : 'None'} note={name(s.highest)} />
        <Stat label="Lowest" value={s.lowest ? s.lowest.score : 'None'} note={name(s.lowest)} />
        {fourth || <Stat label="Areas at 7+" value={s.atSevenPlus.count || 'None'} note={`of ${s.atSevenPlus.of}`} />}
      </>
    );
  } else {
    stats = (
      <>
        <Stat label="Average" value={oneDecimal(s.average)} good={s.averageUp && s.averageMove > 0} note={averageLine(s)} />
        <Stat label="Biggest rise" value={s.biggestRise ? `+${s.biggestRise.change}` : 'None'} good={!!s.biggestRise} note={s.biggestRise ? name(s.biggestRise) : 'No rises'} />
        <Stat label="Biggest drop" value={s.biggestDrop ? `${MINUS}${Math.abs(s.biggestDrop.change)}` : 'None'} note={s.biggestDrop ? name(s.biggestDrop) : 'No drops'} />
        {fourth || <Stat label="Lowest now" value={s.lowest ? s.lowest.score : 'None'} note={name(s.lowest)} />}
      </>
    );
  }

  const focus = focusToShow(rg, areas);
  const rows = tableRows(rg, areas);
  const gone = removedAreaNames(all);
  const history = [...checkins].sort((x, y) => (y.date === x.date ? y.checkinAt - x.checkinAt : (y.date > x.date ? 1 : -1)));
  const Chart = view.style === 'radar' ? WheelRadar : WheelSectional;
  const size = phone ? 'phone' : 'desktop';

  return (
    <div className="ui-root">
      <DesignHeader />
      <div className="plan-page wol-page wol-page--open wol-enter">
        {header}

        <div className="wol-whd">
          <span className="wol-lab">Your wheel</span>
          {/* The one joined switch, its parts equal, rows when they won't fit (`fit`; the Stage E UI tester, 2). */}
          <SegmentedControl
            label="Chart style"
            className="wol-style"
            fit
            value={view.style}
            onChange={chooseStyle}
            options={[
              { value: 'sectional', label: 'Sectional' },
              { value: 'radar', label: 'Radar', disabled: !view.radarAllowed, describedBy: view.radarAllowed ? undefined : 'wol-why-radar' },
              { value: 'delta', label: 'Delta', disabled: !view.deltaAllowed, describedBy: view.deltaAllowed ? undefined : 'wol-why-delta' },
            ]}
          />
        </div>
        {/* Why a chart style can't be chosen, in words rather than the
            browser's own hover label (Tim, 26 Oct). */}
        {!view.radarAllowed || !view.deltaAllowed ? (
          <div className="wol-why">
            {!view.radarAllowed ? <p id="wol-why-radar">Radar needs at least three areas.</p> : null}
            {!view.deltaAllowed ? <p id="wol-why-delta">Delta needs two check-ins in the date range.</p> : null}
          </div>
        ) : null}

        {view.style === 'delta' ? (
          <div key="delta" className="wol-panel wol-delta wol-enter">
            <ChartTips><WheelDelta range={rg} areas={areas} phone={phone} /></ChartTips>
          </div>
        ) : (
          <div key={view.style} className="wol-wheel wol-enter">
            <ChartTips>
            <Chart
              areas={areas}
              series={series}
              targets={targets}
              labelValues={last.scores}
              size={size}
              labels
              ticks
              aria={`Life balance wheel, ${lastWhen}`}
              when={lastWhen}
              startWhen={one ? undefined : firstWhen}
            />
            </ChartTips>
            <WheelWords style={view.style} range={rg} hasTargets={hasTargets} />
          </div>
        )}

        <div className="wol-panel wol-stats">{stats}</div>

        {s.showTargetsCard ? (
          <Card label="Set your targets" className="wol-tgcard-b2">
            <Empty action={{ children: 'Set targets', onClick: () => navigate('/life-balance-review/targets', { state: { from: here } }) }}>
              Not every area needs to be a 10. Choose the score you’d be happy with in each area, and your wheel will show how close you are.
            </Empty>
          </Card>
        ) : null}

        {focus ? (
          <div className="wol-focus">
            <b>Your focus from this check-in</b>
            <p>{focus.name}{focus.note ? <>. <em>{focus.note}</em></> : null}</p>
          </div>
        ) : null}

        <span className="wol-lab">{one ? 'Your scores' : 'Area by area'}</span>
        {/* One check-in has one column of scores, never the same day twice with the first empty (B163). */}
        <div className={`wol-panel wol-tb${one ? ' wol-tb--one' : ''}`}>
          <div className="wol-th">
            <span>Area</span>{one ? null : <span>{head(first, last)}</span>}<span>{head(last, first)}</span>{one ? null : <span>Change</span>}<span>Target</span><span>Over time</span>
          </div>
          {rows.map((row) => {
            const tg = row.targetStatus ? <em className={row.targetStatus.met ? 'wol-ok' : undefined}>{row.targetStatus.text}</em> : null;
            return (
              <div className="wol-tr" key={row.area.key}>
                <span className="wol-nm">
                  {row.name}
                  {row.own ? <small className="wol-was">{`Your own area${row.addedSince ? `, added since ${row.addedSince}` : ''}`}</small> : null}
                  {row.target != null ? <small className="wol-tgm">{`Target ${row.target}`}{tg ? <>{', '}{tg}</> : null}</small> : null}
                </span>
                <span className="wol-ch">
                  {one ? null : <span className="wol-v wol-v--s">{row.isNew ? 'None' : row.start}</span>}
                  <span className="wol-v wol-v--n">{row.latest == null ? 'None' : row.latest}</span>
                  {/* No change is said in words, never a bare 0 (the Stage E UI tester, 2). */}
                  {/* One check-in has nothing to compare: no Change column, never "No change" (B163). */}
                  {one ? null : <span className={`wol-dl wol-${row.changeClass}`}>{row.changeClass === 'eq' ? 'No change' : row.changeText}</span>}
                </span>
                <span className="wol-tgc">{row.target == null ? <span className="wol-nt">No target</span> : <><b>{row.target}</b>{tg}</>}</span>
                <span className="wol-sp"><WheelSpark vals={row.history} w={phone ? 200 : 140} /></span>
              </div>
            );
          })}
        </div>

        {gone.length ? (
          <p className="wol-gone">
            {`Not on your wheel: ${gone.join(', ')}. Past scores are kept. `}
            <MoreLink bare onClick={() => navigate('/life-balance-review/areas', { state: { from: here } })}>Edit your areas</MoreLink>
          </p>
        ) : null}

        <span className="wol-lab">All check-ins</span>
        <div className="wol-hist">
          {history.map((c) => {
            const on = isInRange(c, r.from, r.to);
            return (
              <div className={`wol-hr${on ? '' : ' wol-hr--out'}`} key={c.id}>
                <div className="wol-hw">
                  <b>{named(c, checkins)}{c.id === savedId ? <span className="wol-tg wol-tg--c">New</span> : null}</b>
                  <span>{on ? 'In this range' : 'Outside this range'}</span>
                </div>
                <span className="wol-avg">{`${oneDecimal(checkinAverage(c, areas))} avg`}</span>
                <IconButton label={`Delete check-in, ${named(c, checkins)}`} onClick={() => remove(c.id)} />
              </div>
            );
          })}
        </div>

        {acts}
      </div>
    </div>
  );
}

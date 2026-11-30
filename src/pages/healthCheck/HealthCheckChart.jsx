import { useId, useLayoutEffect, useRef, useState } from 'react';
import ChartTips, { tipProps } from '../../components/design/ChartTips';
import { stateSentence } from '../../health-check/words';
import './healthCheck.css';

// Strategic importance against progress (mock-up M7b version 51, to the
// 26 Oct design rules), one shared drawing for the outside Health Check, the
// example report and the Health Check inside the portal: thin lines and space
// on a fine dotted background; a filled mint dot is moving well; needs
// attention is an outline in the text colour with a second fine ring, never a fill (no coral);
// needs managing is an outline in the text colour; less important or too
// early to tell is a grey ring. Every outline is 1.5px. Dot size shows
// resource (m20DotSize). One line at Fair and one at the Health Check's own
// line; both axes named with only their ends labelled, and two area names. No
// project name on the chart: every dot has a 44px tap area at any size and
// the shared pop-up (ChartTips). Where close dots' tap areas overlap, a tap
// opens the dot whose centre is nearest it (ChartTips' nearest; follow-up 1).
//
// rows:  resultRows (src/health-check/words.js)
// line:  the Health Check's line for important
// lit:   a project id: its dot is lit and the others fade (a question pointed at)
// was:   for Compare two versions (M7): { [projectId]: { progress, importance } },
//        where each project stood in the earlier version. A dashed ring is
//        drawn there with a fine line to where it is now.
// notes: for Compare, one more line in each dot's pop-up, by project id
//        ("On Tue 14 Jul, its progress was “Fair”.", "It’s new since Tue 14 Jul.").

/** The dot radii from m20DotSize, as the mock-up draws them (x0.85 on a phone). */
const RADIUS = { small: 8, middle: 12, large: 17 };
const dotRadius = (size, phone) => (phone ? Math.round(RADIUS[size] * 0.85) : RADIUS[size]);

/**
 * Where each dot goes. Dots that would touch are moved apart, but only within
 * the dot's own area of the chart (the same side of the Fair line and of the
 * Health Check's line; Fair stays on its line), so a moved dot never shows a
 * false state. A dot that isn't moved sits at its true place. When the area is full, a dot takes the spot that overlaps least.
 * geo: X, Y, PL, PT, pw, ph, cx (the Fair line), cy (the line for important),
 * line, and radius(row).
 */
export function placeDots(rows, geo) {
  const { X, Y, PL, PT, pw, ph, cx, cy, line, radius } = geo;
  const placed = [];
  const clash = (x, y, r) => placed.reduce((m, o) => Math.min(m, Math.hypot(o.x - x, o.y - y) - o.r - r), Infinity);
  const free = (x, y, r) => !placed.some((o) => Math.abs(o.x - x) < r + o.r + 8 && Math.abs(o.y - y) < r + o.r + 8);
  return rows.filter((row) => row.progress >= 1 && row.progress <= 5).map((row) => {
    const r = radius(row);
    const step = 2 * r + 10;
    const x0 = X(row.progress);
    const y0 = Y(row.importance);
    const [x1, x2] = row.progress < 3 ? [PL + r, cx - r - 2] : row.progress > 3 ? [cx + r + 2, PL + pw - r] : [cx - step * 1.5, cx + step * 1.5];
    // A dot just either side of the line may cross it at its true place, as
    // the mock-up draws it; a moved one stays on its own side.
    const [y1, y2] = row.importance > line ? [PT + r, Math.max(y0, cy - r - 2)] : [Math.min(y0, cy + r + 2), PT + ph - r];
    const inArea = ([x, y]) => x >= x1 && x <= x2 && y >= y1 && y <= y2;
    const ring = (unit, rings) => {
      const out = [[x0, y0]];
      const dir = row.progress === 5 ? -1 : 1; // the mock-up's first moves: sideways, away from the edge
      for (let t = 1; t <= 6; t += 1) out.push([x0 + dir * unit * t, y0]);
      for (let k = 1; k <= rings; k += 1) {
        for (let dy = -k; dy <= k; dy += 1) for (let dx = -k; dx <= k; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) === k) out.push([x0 + dx * unit, y0 + dy * unit * 0.8]);
        }
      }
      return out.filter(inArea);
    };
    let spot = ring(step, 14).find(([x, y]) => free(x, y, r));
    if (!spot) {
      // The area is full: the spot furthest from every other dot.
      const fine = ring(step / 3, 40);
      spot = (fine.length ? fine : [[Math.min(x2, Math.max(x1, x0)), Math.min(y2, Math.max(y1, y0))]])
        .reduce((best, c) => (clash(c[0], c[1], r) > clash(best[0], best[1], r) ? c : best));
    }
    const dot = { row, x: spot[0], y: spot[1], r };
    placed.push(dot);
    return dot;
  });
}

/**
 * What a dot's pop-up says, as every chart read-out (Tim, 16 Nov, 23:31):
 * the kind first, small, then the name, its strategic importance, then at
 * most one more fact: how it moved since the earlier version (Compare), or
 * where it stands. Progress and resource are in the list under the chart.
 */
export function dotTip(row, note = null) {
  return {
    kind: `Project ${row.n}`,
    name: row.text,
    extra: [
      row.rated ? `${row.pct}% strategic importance` : 'Strategic importance isn’t rated yet.',
      note || stateSentence(row),
    ],
  };
}

function Dot({ dot, lit, hit, note, k = 1 }) {
  const { row, x, y, r } = dot;
  const q = row.q || 'no';
  return (
    <g className={`hc-dot hc-dot--${q}${lit ? ' hc-dot--lit' : ''}`} data-n={row.n} {...tipProps(dotTip(row, note))} role="button" aria-label={`Project ${row.n}, ${row.text}. ${stateSentence(row)}`}>
      <circle className="hc-dot-tap" cx={x} cy={y} r={hit} />
      {row.q === 'co' && <circle className="hc-dot-ring" cx={x} cy={y} r={r + 4 * k} />}
      <circle className="hc-dot-mark" cx={x} cy={y} r={r} />
      <text className={`hc-dot-n${r < 11 * k ? ' hc-dot-n--small' : ''}`} x={x} y={y + 4 * k} textAnchor="middle">{row.n}</text>
    </g>
  );
}

/** M7b's own measures: 700 by 440 on a laptop, 340 by 340 on a phone. */
export function chartFrame(phone) {
  const W = phone ? 340 : 700;
  const H = phone ? 340 : 440;
  const PL = phone ? 40 : 46;
  const PR = phone ? 10 : 18;
  const PT = 36;
  const PB = phone ? 48 : 54;
  return { W, H, PL, PR, PT, PB, pw: W - PL - PR, ph: H - PT - PB, IN: phone ? 20 : 26 };
}

const GAP = 8; // the least room between two of the chart's words, and between a word and the plot

/**
 * Where the chart's words go, and how big its dots are, for the words as the page draws them (the Health Check UI
 * tester's finding 1, 30 Nov). At the standard text size every place is M7b's own (chartFrame), so nothing moves.
 * As the device's text size grows (up to twice), the words grow with it, inside the same width:
 *   - the dots grow with their numbers (k: the text's own scale; each by what the smallest needs), so each number
 *     stays inside its dot;
 *   - "High" and "Low" sit between the turned axis title and the plot when they would meet the title or run off
 *     the left edge, and the plot starts after them;
 *   - the two area names take a line each, over their own halves, when they would meet on one;
 *   - "Embryonic" and "Excellent" take a line each when they would meet, and "Progress" goes under them;
 *   - the top and the foot grow to hold what is above and under the plot. The plot's height never changes.
 * m: the words' measures in the drawing's own units ({ fs, w: { high, low, emb, exc, soft, good, prog, axis } }),
 * read from the drawn words (HealthCheckChart's measure); null before they are read.
 */
function chartLayout(phone, m) {
  const f = chartFrame(phone);
  const k = m ? Math.max(1, m.fs / 13) : 1;
  const base = {
    ...f,
    k,
    axisY: { x: phone ? 12 : 14 },
    ends: { x: f.PL - 8, highY: f.PT + 12, lowY: f.PT + f.ph },
    areaY: [f.PT - 14, f.PT - 14],
    rows: { emb: f.PT + f.ph + 18, exc: f.PT + f.ph + 18, prog: f.PT + f.ph + 40 },
    split: { left: false, top: false, foot: false },
  };
  if (!m || k <= 1) return base;
  const { fs, w } = m;
  const asc = fs * 0.75; // the words' own ascent and descent, near enough for room (DM Sans)
  const desc = fs * 0.25;
  const lh = fs * 1.3;
  let { PL, PT, PB, IN } = f;
  const { W, H, PR } = f;
  const ph = f.ph;
  // Left: the turned title against "High" and "Low".
  const ax = phone ? 12 : 14;
  const endW = Math.max(w.high, w.low);
  const titleTop = PT + ph / 2 - w.axis / 2;
  const titleBottom = PT + ph / 2 + w.axis / 2;
  const meetsTitle = ax + desc + GAP / 2 > PL - 8 - endW && (titleTop < PT + 12 + desc + GAP / 2 || titleBottom > PT + ph - asc - GAP / 2);
  const splitLeft = meetsTitle || PL - 8 - endW < 0;
  let axX = ax;
  if (splitLeft) {
    axX = Math.ceil(asc + 1);
    PL = Math.max(PL, Math.ceil(axX + desc + GAP + endW + 8));
  }
  // The dots grow with their numbers, and sit in from the plot's edges by at least the largest.
  IN = Math.max(IN, Math.ceil(dotRadius('large', phone) + (k - 1) * dotRadius('small', phone) + 2));
  const pw = W - PL - PR;
  const X = (pg) => PL + IN + ((pg - 1) / 4) * (pw - 2 * IN);
  // Top: the two area names.
  const soft = [X(2) - w.soft / 2, X(2) + w.soft / 2];
  const good = phone ? [PL + pw - w.good, PL + pw] : [X(4.5) - w.good / 2, X(4.5) + w.good / 2];
  const splitTop = soft[1] + GAP > good[0] || soft[0] < 0 || good[1] > W;
  PT = Math.max(PT, Math.ceil(14 + asc + 2 + (splitTop ? lh : 0)));
  // The foot: the axis's two ends, then its title.
  const splitFoot = w.emb + GAP * 2 + w.exc > pw;
  const bottom = PT + ph;
  const emb = bottom + Math.max(18, Math.ceil(asc + 6));
  const exc = splitFoot ? emb + lh : emb;
  const prog = exc + Math.max(22, Math.ceil(lh + 2));
  PB = Math.max(PB, Math.ceil(prog - bottom + desc + 4));
  return {
    W, H: Math.max(H, PT + ph + PB), PL, PR, PT, PB, pw, ph, IN, k,
    axisY: { x: axX },
    ends: { x: PL - 8, highY: PT + 12 * k, lowY: bottom },
    areaY: splitTop ? [PT - 14 - lh, PT - 14] : [PT - 14, PT - 14],
    rows: { emb, exc, prog },
    split: { left: splitLeft, top: splitTop, foot: splitFoot },
  };
}

/** Reads the drawn words' measures, in the drawing's own units (they don't depend on where the words are). */
function measureWords(svg) {
  const get = (key) => svg.querySelector(`[data-measure="${key}"]`);
  const high = get('high');
  if (!high || typeof high.getBBox !== 'function') return null;
  const fs = parseFloat(getComputedStyle(high).fontSize);
  if (!fs) return null;
  const w = {};
  for (const key of ['high', 'low', 'emb', 'exc', 'soft', 'good', 'prog', 'axis']) {
    const el = get(key);
    w[key] = el ? Math.ceil(el.getBBox().width) : 0;
  }
  return { fs: Math.round(fs * 4) / 4, w };
}

export default function HealthCheckChart({ rows, line, phone, lit = null, was = null, notes = null }) {
  const gid = `hc-dots-${useId().replace(/:/g, '')}`;
  // The words' measures, read once they are drawn (and again when the fonts arrive or the chart's width changes):
  // at the standard text size the layout is chartFrame's own; larger words get room (chartLayout).
  const [measured, setMeasured] = useState(null);
  const L = chartLayout(phone, measured);
  const { W, H, PL, PT, pw, ph, IN, k } = L;
  // Dots sit inset from the plot's edges.
  const X = (pg) => PL + IN + ((pg - 1) / 4) * (pw - 2 * IN);
  const Y = (im) => PT + (1 - im / 100) * ph;
  const cx = X(3);
  const cy = Y(line);
  // Larger words: every dot grows by what the smallest needs to hold its number, so bigger dots still need more
  // resource at a glance.
  const radius = (size) => dotRadius(size, phone) + (k - 1) * dotRadius('small', phone);
  const dots = placeDots(rows, { X, Y, PL, PT, pw, ph, cx, cy, line, radius: (row) => radius(row.size) });
  // Every dot keeps a 44px tap area, even when the chart is drawn smaller
  // than its own size (between a phone and a laptop). M7b draws 48px.
  const ref = useRef(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg) return undefined;
    let gone = false;
    const read = () => {
      if (gone) return;
      const m = measureWords(svg);
      setMeasured((was0) => (JSON.stringify(was0) === JSON.stringify(m) ? was0 : m));
    };
    read();
    document.fonts?.ready?.then(read).catch(() => {});
    if (typeof ResizeObserver === 'undefined') return () => { gone = true; };
    const ro = new ResizeObserver(() => {
      const w = svg.getBoundingClientRect().width;
      if (w) setScale(Math.max(1, W / w));
      read();
    });
    ro.observe(svg);
    return () => { gone = true; ro.disconnect(); };
  }, [W]);
  const hit = Math.max(Math.ceil(24 * scale), ...dots.map((d) => Math.ceil(d.r + 4 * k)));
  const bottom = PT + ph;
  const small = phone ? ' hc-chart-area--phone' : '';
  // Where the words go: M7b's own places at the standard size (chartLayout keeps them), moved only to make room.
  const wid = measured?.w || {};
  const big = k > 1 && measured;
  const softX = big ? Math.max(1, Math.min(X(2) - wid.soft / 2, W - wid.soft - 1)) : X(2);
  const goodX = phone ? PL + pw : (big ? Math.min(W - 1, X(4.5) + wid.good / 2) : X(4.5));
  return (
    <ChartTips className="hc-chart" nearest>
      <svg ref={ref} className={lit ? 'hc-chart--lit' : undefined} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Strategic importance against progress, one numbered dot for each project">
        <defs>
          <pattern id={gid} width={10} height={10} patternUnits="userSpaceOnUse" x={PL} y={PT}>
            <circle cx={5} cy={5} r={0.9} className="hc-chart-grain" />
          </pattern>
        </defs>
        <rect x={PL} y={PT} width={pw} height={ph} fill={`url(#${gid})`} />
        <g className="hc-chart-lines">
          <line x1={PL} x2={PL + pw} y1={cy} y2={cy} />
          <line x1={cx} x2={cx} y1={PT} y2={bottom} />
          <line x1={PL} x2={PL + pw} y1={bottom} y2={bottom} />
        </g>
        <g aria-hidden="true">
          <text className="hc-chart-axis" data-measure="axis" transform={`translate(${L.axisY.x} ${PT + ph / 2}) rotate(-90)`} textAnchor="middle">Strategic importance</text>
          <text className="hc-chart-end" data-measure="high" x={L.ends.x} y={L.ends.highY} textAnchor="end">High</text>
          <text className="hc-chart-end" data-measure="low" x={L.ends.x} y={L.ends.lowY} textAnchor="end">Low</text>
          <text className="hc-chart-end" data-measure="emb" x={PL} y={L.rows.emb}>Embryonic</text>
          <text className="hc-chart-end" data-measure="exc" x={PL + pw} y={L.rows.exc} textAnchor="end">Excellent</text>
          <text className="hc-chart-axis" data-measure="prog" x={PL + pw / 2} y={L.rows.prog} textAnchor="middle">Progress</text>
          <text className={`hc-chart-area hc-chart-area--soft${small}`} data-measure="soft" data-chart-label x={softX} y={L.areaY[0]} textAnchor={big ? 'start' : 'middle'}>Needs attention</text>
          <text className={`hc-chart-area hc-chart-area--good${small}`} data-measure="good" data-chart-label x={goodX} y={L.areaY[1]} textAnchor={phone || big ? 'end' : 'middle'}>Moving well</text>
        </g>
        {was && (
          <g aria-hidden="true">
            {dots.filter((d) => was[d.row.id] && was[d.row.id].progress >= 1).map((d) => {
              const w = was[d.row.id];
              const wx = X(w.progress);
              const wy = Y(w.importance);
              // M7: drawn only where the project has moved, at the size it had then.
              if (Math.hypot(wx - d.x, wy - d.y) <= 8 * k) return null;
              return (
                <g key={d.row.id}>
                  <line className="hc-chart-moved" x1={wx} y1={wy} x2={d.x} y2={d.y} />
                  <circle className="hc-chart-was" cx={wx} cy={wy} r={w.size ? radius(w.size) : d.r} />
                </g>
              );
            })}
          </g>
        )}
        {dots.map((d) => <Dot key={d.row.id} dot={d} lit={lit === d.row.id} hit={hit} note={notes?.[d.row.id] || null} k={k} />)}
      </svg>
    </ChartTips>
  );
}

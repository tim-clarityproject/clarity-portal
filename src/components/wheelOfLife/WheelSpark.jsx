// "Over time" in the Area by area table, ported line for line from the
// approved mock-up's spark() (wheel-of-life.html): one small bar per
// check-in in the range on a 0 to 10 scale, the latest in the text colour
// (coral is never a data colour, Tim 26 Oct), earlier ones in grey, each with its score above it at 13px (when the bars are
// wide enough). A check-in with no score for the area shows a tiny dot.

/** The device's text size against the standard 16px, from 1 to 2 (the root font size; rule: text follows the device). */
function textScale() {
  if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') return 1;
  const root = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return Math.min(2, Math.max(1, root / 16));
}

/**
 * @param {object} props
 * @param {Array<number|null>} props.vals - the area's score in each check-in in the range, oldest first
 * @param {number} props.w - the room available (the mock-up: 140 on desktop, 200 on phone)
 */
export default function WheelSpark({ vals, w }) {
  const n = vals.length;
  // The scores grow with the device's text size, so the bars and their room do too (up to twice; the Stage E
  // break-it tester, P4: two "10"s ran into each other at twice the size).
  const t = textScale();
  // Room above the tallest bar for its 13px score (the Stage E UI tester: never under 13px on screen).
  const top = 18 * t;
  const h = top + 38;
  const gap = 5 * t;
  const bw = Math.max(4, Math.min(16 * t, (w * t - (n - 1) * gap) / n));
  const tw = n * bw + (n - 1) * gap;
  const base = h - 1;
  const sc = h - top - 2;
  // A score shows only where its bar is wide enough to hold "10" at 13px without touching the next one.
  const lab = bw >= 12 * t;
  let lastI = -1;
  vals.forEach((v, k) => { if (v != null) lastI = k; });

  return (
    <svg className="wol-hb2" width={tw.toFixed(0)} height={h} viewBox={`0 0 ${tw.toFixed(1)} ${h}`} aria-hidden="true">
      <line x1="0" y1={base} x2={tw.toFixed(1)} y2={base} style={{ stroke: 'var(--line)' }} strokeWidth="1" />
      {vals.map((v, k) => {
        const x = k * (bw + gap);
        if (v == null) {
          return <circle key={k} cx={(x + bw / 2).toFixed(1)} cy={base - 2} r="1.2" style={{ fill: 'var(--wol-between)' }} />;
        }
        const bh = Math.max(1.5, (v / 10) * sc);
        const last = k === lastI;
        const colour = last ? 'var(--text)' : 'var(--text-2)';
        return (
          <g key={k}>
            <rect x={x.toFixed(1)} y={(base - bh).toFixed(1)} width={bw.toFixed(1)} height={bh.toFixed(1)} rx="1.5" style={{ fill: colour }} fillOpacity={last ? 1 : 0.32} />
            {lab ? (
              <text
                x={(x + bw / 2).toFixed(1)}
                y={(base - bh - 3).toFixed(1)}
                textAnchor="middle"
                paintOrder="stroke"
                strokeWidth="3"
                style={{ fontFamily: 'var(--font-body)', fontSize: 'var(--fs-small)', fontVariantNumeric: 'lining-nums tabular-nums', stroke: 'var(--surface)', fill: colour }}
              >
                {v}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

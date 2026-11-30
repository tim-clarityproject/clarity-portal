// What must hold at any text size up to twice the standard (the Health Check UI tester's findings 1 and 2,
// 30 Nov), read in the page by tests/healthcheck/screens.mjs:
//
//   - the chart (HealthCheckChart): no two of its words overlap (the axis titles, the axes' ends, the two area
//     names), none runs past the drawing's own edges or over a dot, and each dot's number stays inside its dot;
//   - a project's labelled lines on a phone (.hc-pcell): the label, the bar and the value never overlap, the value on one
//     line (a label may take two lines where the row is narrow; brokenWords keeps its words whole), and nothing
//     runs past the row;
//   - a drop-down's words are one line (ending in "…" when they don't fit: words never wrap inside a control).
//
// Words are measured by their ink, not their font box (canvas measureText's actual bounds), so two labels whose
// line boxes merely touch don't count.

/** Runs in the page. Returns a list of problems, each a short sentence. */
export function textCollisions() {
  const out = [];
  const shown = (el) => {
    const b = el.getBoundingClientRect();
    if (!(b.width > 0 && b.height > 0)) return false;
    if (el.closest('[hidden],[inert]')) return false;
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const st = getComputedStyle(p);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.05) return false;
    }
    return true;
  };
  const meet = (a, b, t = 0.5) => a.left < b.right - t && b.left < a.right - t && a.top < b.bottom - t && b.top < a.bottom - t;
  const ctx = document.createElement('canvas').getContext('2d');
  // An SVG text's ink on screen: its advance box across, its glyphs' own ascent and descent up and down, through
  // the element's own transform (the rotated axis title).
  const ink = (el) => {
    const st = getComputedStyle(el);
    ctx.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
    const m = ctx.measureText(el.textContent);
    const bb = el.getBBox();
    const y = Number(el.getAttribute('y') || 0);
    const m2 = el.getScreenCTM();
    const pts = [[bb.x, y - m.actualBoundingBoxAscent], [bb.x + bb.width, y - m.actualBoundingBoxAscent], [bb.x, y + m.actualBoundingBoxDescent], [bb.x + bb.width, y + m.actualBoundingBoxDescent]]
      .map(([px, py]) => new DOMPoint(px, py).matrixTransform(m2));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  };
  const words = (el) => `"${el.textContent.trim().slice(0, 30)}"`;

  for (const svg of document.querySelectorAll('.hc-chart svg')) {
    if (!shown(svg)) continue;
    const box = svg.getBoundingClientRect();
    const labels = [...svg.querySelectorAll('text:not(.hc-dot-n)')].map((el) => ({ el, r: ink(el) }));
    labels.forEach((a, i) => {
      if (a.r.left < box.left - 0.5 || a.r.right > box.right + 0.5 || a.r.top < box.top - 0.5 || a.r.bottom > box.bottom + 0.5) {
        out.push(`chart: ${words(a.el)} runs past the chart's edge`);
      }
      labels.slice(i + 1).forEach((b) => { if (meet(a.r, b.r)) out.push(`chart: ${words(a.el)} overlaps ${words(b.el)}`); });
    });
    for (const dot of svg.querySelectorAll('.hc-dot')) {
      const mark = dot.querySelector('.hc-dot-mark');
      const outer = dot.querySelector('.hc-dot-ring') || mark;
      const ob = outer.getBoundingClientRect();
      for (const l of labels) if (meet(l.r, ob)) out.push(`chart: ${words(l.el)} overlaps dot ${dot.dataset.n}`);
      const n = dot.querySelector('.hc-dot-n');
      const nr = ink(n);
      const mb = mark.getBoundingClientRect();
      const half = (parseFloat(getComputedStyle(mark).strokeWidth) || 0) / 2 * (mb.width / (2 * Number(mark.getAttribute('r')) + 1e-9));
      if (nr.left < mb.left + half - 0.5 || nr.right > mb.right - half + 0.5 || nr.top < mb.top + half - 0.5 || nr.bottom > mb.bottom - half + 0.5) {
        out.push(`chart: dot ${dot.dataset.n}'s number runs outside its dot`);
      }
    }
  }

  const textBox = (el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const rects = [...r.getClientRects()].filter((b) => b.width > 0);
    return { box: r.getBoundingClientRect(), lines: new Set(rects.map((b) => Math.round(b.top))).size };
  };
  for (const cell of document.querySelectorAll('.hc-pcell')) {
    if (!shown(cell)) continue;
    const row = cell.closest('.hc-prow').getBoundingClientRect();
    const ml = cell.querySelector('.hc-ml');
    const labelled = Boolean(ml && shown(ml));
    const parts = [];
    for (const el of cell.querySelectorAll('.hc-ml, .hc-imb-figure, .ds-stepbars-word')) {
      if (!shown(el)) continue;
      const t = textBox(el);
      // On a phone a value sits beside its bars, so it stays on one line; on a laptop it sits under them, in its column.
      if (t.lines > 1 && !el.matches('.hc-ml') && labelled) out.push(`project row: ${words(el)} wraps onto ${t.lines} lines`);
      parts.push({ el, r: t.box });
    }
    for (const el of cell.querySelectorAll('.hc-imb-track, .ds-stepbars')) if (shown(el)) parts.push({ el, r: el.getBoundingClientRect() });
    parts.forEach((a, i) => {
      if (a.r.right > row.right + 0.5 || a.r.left < row.left - 0.5) out.push(`project row: ${words(a.el) === '""' ? a.el.className : words(a.el)} runs past the row`);
      parts.slice(i + 1).forEach((b) => {
        if (meet(a.r, b.r)) out.push(`project row: ${words(a.el) === '""' ? a.el.className : words(a.el)} overlaps ${words(b.el) === '""' ? b.el.className : words(b.el)}`);
      });
    });
  }

  for (const dd of document.querySelectorAll('.ds-dd')) {
    const v = dd.querySelector('.ds-dd-value');
    if (!v || !shown(dd)) continue;
    const st = getComputedStyle(v);
    const lh = parseFloat(st.lineHeight) || parseFloat(st.fontSize) * 1.3;
    if (v.getBoundingClientRect().height > lh * 1.5) out.push(`drop-down: ${words(v)} wraps (words never wrap inside a control)`);
    if (v.scrollWidth > v.clientWidth + 1 && st.textOverflow !== 'ellipsis') out.push(`drop-down: ${words(v)} is cut off without "…"`);
  }
  return [...new Set(out)];
}

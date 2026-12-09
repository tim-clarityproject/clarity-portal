// A coach row's one grey line on a phone (parts.jsx's useGreyLines and useGreyLineNow), plain so it can be tested.
/** One grey line, trimmed as useGreyLines trims it: every part back, then (on a phone) the highest data-drop first while it wraps. */
export function trimGreyLine(line, on, { styleOf = (el) => getComputedStyle(el) } = {}) {
  if (!line) return;
  const all = [...line.children].filter((c) => c.tagName === 'SPAN');
  all.forEach((p) => { if (p.dataset.trimmed) { p.style.display = ''; delete p.dataset.trimmed; } });
  if (!on) return;
  const wraps = (el) => {
    const cs = styleOf(el);
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.45;
    return el.offsetHeight > lh * 1.5;
  };
  let guard = all.length;
  while (guard-- > 0 && wraps(line)) {
    const shown = all.filter((p) => !p.dataset.trimmed);
    if (shown.length < 2) break;
    // A part marked data-keep is never left out (the part-settled invoice's number, cycle 29): the line wraps instead.
    const can = shown.filter((p) => p.dataset.keep == null);
    if (!can.length) break;
    const rank = (p) => (p.dataset.drop == null ? 0 : Number(p.dataset.drop) + 1);
    const top = Math.max(...can.map(rank));
    const go = can.filter((p) => rank(p) === top).pop();
    go.dataset.trimmed = '1';
    go.style.display = 'none';
  }
}


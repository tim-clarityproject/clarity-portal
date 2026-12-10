// Chevrons centred on their text (Tim, 11 Nov, 14:36; decisions part 5,
// 15:20): a chevron (the half crosshair) beside text sits centred on that
// text: its centre lines up with the middle of the capitals, beside
// lowercase words too (fix list 6, item 1, Tim, 3 Dec, the rule of 13 Nov;
// until then lowercase words were held to the x-height's middle, which left
// every chevron 1.4 to 1.7px under the capitals' middle). Within 0.5px,
// measured in a browser, open and closed, everywhere: folds, drop-downs,
// Back, links that go somewhere.
//
// measureChevrons(page) is shared by tests/phase5/calm-rules.mjs (every
// page in scope) and by anything else that wants the numbers.
//
// How it measures:
//   - the chevron's centre is read from the screen's own pixels (the
//     strokes that can be seen), so the clip, the mask and every transform
//     are in it;
//   - the text's middle is read the same way, from one plain letter of the
//     words as it was really drawn (a flat capital; failing that a round
//     one, O, whose middle is the same). Where the words have no capital, a
//     plain H is drawn in their place for a moment and read; failing that it
//     comes from the font's own measures: the baseline, less half the height
//     of "H".
//
// What it will not pass over (break-it, 11 Nov): the chevron is read with
// the words around it left undrawn, so a first letter close by is never
// taken for part of it; and a chevron built to sit beside words that is
// left on a row of its own, pushed off the side of the screen or not drawn
// at all is listed by chevronsOff as a fault; so is one that is hidden
// while its words can be seen, one with no mask (a filled corner), and one
// with nothing drawn that no open list lies over (break-it, 12 Nov).
// Everything else it could not measure is in the list's `skipped`, each
// with its reason.
//
// A chevron counts as "beside text" when it and one line of words share a
// row inside the same control (a button, a link, a summary or a label), or
// the control's own row. The words are the control's own: the first on the
// chevron's row, in reading order. A chevron beside several lines of words (a name
// with a line under it) is centred on the block as a whole, and one with no
// words beside it (a calendar's arrows, a row's "more" chevron under a
// two-line name) isn't measured here.

// Each chevron is read from its own small screenshot. Playwright would wait
// for every font on the page before each one (and can wait for ever on a
// font that is only fetched when first used); the callers wait for the
// fonts once, themselves, before measuring.
process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY = '1';

/**
 * Runs in the page. With no number: tags every chevron that can be seen and
 * says how many. With a number: brings that one into view and gives its box
 * and its words' middle as they then stand.
 */
function collect(only = null) {
  const vis = (el) => {
    const b = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    return b.width > 0 && b.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && Number(st.opacity) > 0.05 && !el.closest('[hidden],[inert]');
  };
  const out = [];
  const seen = new Set();
  if (only === null) {
    let n = 0;
    for (const el of document.querySelectorAll('[data-chev-n]')) el.removeAttribute('data-chev-n');
    for (const chev of document.querySelectorAll('.ds-chevron, .ui-back-link-icon, .hc .chev')) {
      if (!vis(chev)) continue;
      chev.setAttribute('data-chev-n', String(n));
      n += 1;
    }
    return n;
  }
  for (const chev of document.querySelectorAll(`[data-chev-n="${only}"]`)) {
    if (!vis(chev) || seen.has(chev)) continue;
    seen.add(chev);
    // B495 (cycle 36): brought into view only when it isn't wholly on the screen already. Centring a chevron that is
    // already in view scrolled a panel holding an open list, which the list then answered by scrolling it back a frame
    // later, so the box read here and the pixels read after it were 6 to 8px apart (book-settings-limit at 1440,
    // net-import-empty at 400: a closed drop-down "above the middle by 6.50px", 1 run in 3).
    const pre = chev.getBoundingClientRect();
    if (pre.top < 0 || pre.left < 0 || pre.bottom > window.innerHeight || pre.right > window.innerWidth) chev.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const control = chev.closest('button, a, summary, label, [role=button], [role=combobox]') || chev.parentElement;
    if (!control || !vis(control)) continue;
    const cb = chev.getBoundingClientRect();
    // Built to sit beside words (Chevron's `beside`, the Health Check's own line).
    const beside = Boolean(chev.closest('.ds-chevron-line, .chev-line'));
    const name = `${String(control.className?.baseVal ?? control.className ?? '').split(' ')[0] || control.tagName.toLowerCase()} "${(control.innerText || control.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 34)}"`;
    // Its square as it stands before it is turned (a turned square's own box is wider than its strokes).
    const square = { x: cb.left + cb.width / 2 - chev.offsetWidth / 2, y: cb.top + cb.height / 2 - chev.offsetHeight / 2, width: chev.offsetWidth, height: chev.offsetHeight };
    const skip = (why, lines = 0) => out.push({ skip: why, label: name, beside, lines, box: square });
    // Its shape is the mask: without one it is a filled corner, not a chevron,
    // wherever its middle lands (break-it, 12 Nov).
    const cst = getComputedStyle(chev);
    if ((cst.maskImage || cst.webkitMaskImage || 'none') === 'none') { skip('no mask'); continue; }
    // Covered by something else (an open drop-down's list lying over the sort
    // link): its pixels are the list's, not the chevron's, so it isn't read.
    // (Its middle and its four corners: a list may lie over part of it.)
    const over = (x, y) => { const onTop = document.elementFromPoint(x, y); return Boolean(onTop && onTop !== chev && !control.contains(onTop) && !onTop.contains(chev)); };
    if (over(cb.left + cb.width / 2, cb.top + cb.height / 2) || [[1, 1], [cb.width - 1, 1], [1, cb.height - 1], [cb.width - 1, cb.height - 1]].some(([dx, dy]) => over(cb.left + dx, cb.top + dy))) { skip('covered'); continue; }
    // The words on the chevron's own row: text nodes inside the control whose line crosses the chevron's middle band.
    const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
    const lines = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim() || chev.contains(n)) continue;
      const parent = n.parentElement;
      if (!parent || !vis(parent) || parent.closest('.ds-sr, [aria-hidden=true]')) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      for (const r of rects) lines.push({ r, parent, text: n.textContent.trim() });
    }
    // A button that is the chevron alone (Back beside a guided tool's name): the words are the name right after it.
    // (Not a button whose own words are only hidden, as the Health Check's phone Back is: what comes after that is another button.)
    // The step frame's Back at the top (NEXT.md 8 Dec 00:00, item 3) is the chevron alone: the tool's name after it isn't
    // its words (its place is design-rules' `tool-frame`; C5-12).
    if (!lines.length && control.matches('.ds-tool-backtop')) { skip('no words'); continue; }
    // A calendar's previous and next (`.ds-btn--square`) have no words on their row (rule 29ao: "a calendar's arrows leave
    // `beside` out"): the Today button after Next isn't its words (B415, cycle 34).
    if (!lines.length && control.matches('.ds-btn--square')) { skip('no words'); continue; }
    if (!lines.length && !control.textContent.trim() && control.nextElementSibling && vis(control.nextElementSibling)) {
      const after = document.createTreeWalker(control.nextElementSibling, NodeFilter.SHOW_TEXT);
      for (let n = after.nextNode(); n; n = after.nextNode()) {
        if (!n.textContent.trim() || !n.parentElement || !vis(n.parentElement)) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of [...range.getClientRects()].filter((x) => x.width > 0 && x.height > 0)) lines.push({ r, parent: n.parentElement, text: n.textContent.trim() });
      }
    }
    if (!lines.length) { skip('no words'); continue; }
    // Distinct lines of words (by their tops), anywhere in the control: tops
    // within 3px of each other are one line (words of two sizes on one row).
    const tops = [];
    for (const t of lines.map((l) => l.r.top + l.r.height / 2).sort((a, b) => a - b)) if (!tops.length || t - tops[tops.length - 1] > 3) tops.push(t);
    const mid = cb.top + cb.height / 2;
    const onRow = lines.filter((l) => l.r.top - 2 <= mid && l.r.bottom + 2 >= mid);
    // Several lines of words (12 Nov). Three cases:
    //   - the chevron shares one line's own box (Home's "View your week" under
    //     the date): it is measured against that line, like any other;
    //   - a name with a line under it, the chevron beside the two (a dashboard
    //     fold, Home's "This week"): it is centred on the block of words, from
    //     the top of the first line's capitals to the last line's baseline
    //     (the lines stacked on the block's own left edge; a figure in
    //     another column isn't part of it);
    //   - one run of words that has wrapped: no rule says where it belongs,
    //     so it is passed over, with its reason.
    let ownRow = false;
    if (tops.length > 1) {
      const within = (el) => {
        const t = [];
        for (const v of lines.filter((l) => el.contains(l.parent)).map((l) => l.r.top + l.r.height / 2).sort((a, b) => a - b)) if (!t.length || v - t[t.length - 1] > 3) t.push(v);
        return t.length;
      };
      let holder = onRow[0]?.parent || null;
      while (holder && holder !== control && holder.parentElement && within(holder.parentElement) === 1) holder = holder.parentElement;
      ownRow = Boolean(holder && within(holder) === 1 && holder.contains(chev));
      if (!ownRow) {
        const left = Math.min(...lines.map((l) => l.r.left));
        const stack = lines.filter((l) => l.r.left - left < 4).sort((a, b) => a.r.top - b.r.top);
        if (new Set(stack.map((l) => l.parent)).size < 2) { skip('one run of words, wrapped', tops.length); continue; }
        const inked = (l) => {
          const st = getComputedStyle(l.parent);
          const c2 = document.createElement('canvas').getContext('2d');
          c2.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
          const m = c2.measureText('H');
          const base = l.r.top + (l.r.height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
          return { top: base - m.actualBoundingBoxAscent, base };
        };
        const top = inked(stack[0]).top;
        const bottom = inked(stack[stack.length - 1]).base;
        // A chevron under the words, not beside them (a row's "more"), isn't one of these.
        if (mid < stack[0].r.top - 2 || mid > stack[stack.length - 1].r.bottom + 2) { skip('off its row', tops.length); continue; }
        // Polish 1, Stage B (walk item 8, `chevron-line`): a row's chevron sits on the name's line, beside the name's
        // words, not centred on the name and its grey line together. One drawn on the first line and not built for the
        // block (no .ds-chevron--block) is measured against that line like any other (Stage D, DG item 3).
        const onFirst = mid >= stack[0].r.top - 2 && mid <= stack[0].r.bottom + 2;
        if (onFirst && !chev.closest('.ds-chevron--block') && !chev.classList.contains('ds-chevron--block')) {
          onRow.splice(0, onRow.length, ...lines.filter((l) => l.parent === stack[0].parent));
          ownRow = true;
        }
      }
      if (!ownRow) {
        const left = Math.min(...lines.map((l) => l.r.left));
        const stack = lines.filter((l) => l.r.left - left < 4).sort((a, b) => a.r.top - b.r.top);
        const inked = (l) => {
          const st = getComputedStyle(l.parent);
          const c2 = document.createElement('canvas').getContext('2d');
          c2.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
          const m = c2.measureText('H');
          const base = l.r.top + (l.r.height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
          return { top: base - m.actualBoundingBoxAscent, base };
        };
        const top = inked(stack[0]).top;
        const bottom = inked(stack[stack.length - 1]).base;
        out.push({ block: true, label: name, beside, square, box: { x: cb.left, y: cb.top, width: cb.width, height: cb.height }, lines: tops.length, wordsMiddle: (top + bottom) / 2, capitals: false, font: '', chevEm: 0, line: '', dir: (chev.className.match(/ds-chevron--(up|down|left|right)|\b(up|dn|lf)\b/) || []).slice(1).find(Boolean) || '', state: control.getAttribute('aria-expanded') === 'true' ? 'open' : control.hasAttribute('aria-expanded') ? 'closed' : '' });
        continue;
      }
    }
    if (!onRow.length) { skip('off its row', tops.length); continue; }
    // The control's own words: the first on that row, in reading order (a
    // fold's name, not the figure that may sit between it and the chevron).
    const line = onRow[0];
    const cs = getComputedStyle(line.parent);
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const h = ctx.measureText('H');
    const baseline = line.r.top + (line.r.height - h.fontBoundingBoxAscent - h.fontBoundingBoxDescent) / 2 + h.fontBoundingBoxAscent;
    const shown = cs.textTransform === 'uppercase' ? line.text.toUpperCase() : line.text;
    const capitals = shown === shown.toUpperCase() && /[A-Z]/.test(shown);
    // One plain letter of those words, to read where they were really drawn:
    // a capital with a flat top and foot beside capitals, a lowercase letter
    // as tall as "x" and no taller beside lowercase words.
    let letter = null;
    // Flat letters first; then round ones, which overshoot the line by the
    // same hair above and below, so their middle is the same middle. A
    // letter is passed over when a neighbour's own strokes reach into its
    // box (the bar of the T in "Tue" lies over its u, and would be read as
    // the u's top).
    const wants = [/[HEFILTNMZKXBDPRU]/, /[OCSG]/]; // capitals always (fix list 6, item 1)
    const reachesOn = /[TVWYFPfr'’"“/]/;
    const reachesBack = /[TVWYfjy'’"”/]/;
    const node = [...line.parent.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim()) || null;
    if (node && node.textContent.toUpperCase().length === node.textContent.length) {
      const raw = node.textContent;
      const drawn = cs.textTransform === 'uppercase' ? raw.toUpperCase() : raw;
      for (const want of wants) {
        for (let i = 0; i < drawn.length && !letter; i += 1) {
          if (!want.test(drawn[i])) continue;
          if (reachesOn.test(drawn[i - 1] || '') || reachesBack.test(drawn[i + 1] || '')) continue;
          const one = document.createRange();
          one.setStart(node, i);
          one.setEnd(node, i + 1);
          const r = one.getClientRects()[0];
          if (r && r.width > 2 && Math.abs(r.top - line.r.top) < 2) letter = { x: r.left, y: r.top, width: r.width, height: r.height };
        }
        if (letter) break;
      }
    }
    // No plain letter ("Today": its o sits under the T's bar, its a beside the y's tail): the words' own line is marked, so
    // the measuring can read a plain x drawn in their place for a moment (tidy follow-up 3, scale check point 7: the font's
    // measures alone were up to 0.73px from where the letters are really drawn, which pixel snapping decides).
    if (!letter && node) line.parent.setAttribute('data-chev-words', String(only));
    out.push({
      letter,
      probe: !letter && Boolean(node),
      label: name,
      beside,
      square,
      box: { x: cb.left, y: cb.top, width: cb.width, height: cb.height },
      capitals,
      font: `${parseFloat(cs.fontSize)}px ${cs.fontFamily.split(',')[0].replace(/["']/g, '')}`,
      chevEm: parseFloat(getComputedStyle(chev).fontSize),
      line: (() => { const w = chev.closest('.ds-chevron-line, .chev-line'); if (!w) return 'no line'; const ws = getComputedStyle(w); return `${parseFloat(ws.fontSize)}px ${ws.fontFamily.split(',')[0].replace(/["']/g, '')} lh${ws.lineHeight}${(w.classList.contains('ds-chevron-line--caps') || w.classList.contains('caps')) ? ' caps' : ''} vs text lh${cs.lineHeight}`; })(),
      dir: (chev.className.match(/ds-chevron--(up|down|left|right)|\b(up|dn|lf)\b/) || []).slice(1).find(Boolean) || '',
      lines: ownRow ? 1 : tops.length,
      wordsMiddle: baseline - h.actualBoundingBoxAscent / 2,
      state: control.getAttribute('aria-expanded') === 'true' ? 'open' : control.hasAttribute('aria-expanded') ? 'closed' : '',
    });
  }
  return out;
}

/**
 * Runs in the page: chevrons built to sit beside words whose own line is
 * laid out inside a control that can be seen, but which are themselves
 * hidden (display none, visibility hidden or no opacity on the chevron or
 * its line). They are never tagged for measuring, so without this a chevron
 * that had vanished was simply not counted (break-it, 12 Nov). A line that
 * takes no room, or one inside something hidden, is hidden on purpose.
 */
function hiddenBeside() {
  const shown = (el) => { const b = el.getBoundingClientRect(); const st = getComputedStyle(el); return b.width > 0 && b.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && Number(st.opacity) > 0.05 && !el.closest('[hidden],[inert]'); };
  const out = [];
  for (const chev of document.querySelectorAll('.ds-chevron-line .ds-chevron, .chev-line .chev')) {
    const line = chev.closest('.ds-chevron-line, .chev-line');
    const control = chev.closest('button, a, summary, label, [role=button], [role=combobox]') || line.parentElement;
    if (!control || !shown(control) || !control.contains(line)) continue;
    // A tool's foot on a phone: Back is the word alone, its chevron hidden on purpose (rule 29t's Polish 1 note,
    // blocks.css .ds-tool-foot .ds-chevron).
    if (control.closest('.ds-tool-foot') && window.innerWidth < 1024) continue;
    const lb = line.getBoundingClientRect();
    if (!(lb.width > 0) || getComputedStyle(line).display === 'none') continue;
    // Everything from the control down to the line can be seen; the chevron, or its line, cannot.
    let outerHidden = false;
    for (let p = line.parentElement; p && p !== control.parentElement; p = p.parentElement) { const st = getComputedStyle(p); if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) <= 0.05) outerHidden = true; }
    if (outerHidden) continue;
    let gone = false;
    for (let p = chev; p && p !== line.parentElement; p = p.parentElement) { const st = getComputedStyle(p); if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) <= 0.05) gone = true; }
    if (!gone) continue;
    out.push(`${String(control.className?.baseVal ?? control.className ?? '').split(' ')[0] || control.tagName.toLowerCase()} "${(control.innerText || control.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 34)}"`);
  }
  return out;
}

/** The visible strokes' top and bottom inside a box, in CSS pixels, from the screen's own pixels. */
export async function strokeMiddle(page, box, pad = 3, view = null) {
  const clip = { x: Math.max(0, Math.floor(box.x) - pad), y: Math.max(0, Math.floor(box.y) - pad), width: Math.ceil(box.width) + 2 * pad, height: Math.ceil(box.height) + 2 * pad };
  // Kept inside the screen: a chevron at the very edge is still read.
  if (view) {
    clip.width = Math.min(clip.width, view.width - clip.x);
    clip.height = Math.min(clip.height, view.height - clip.y);
    if (clip.width < 1 || clip.height < 1) return null;
  }
  const png = (await page.screenshot({ clip })).toString('base64');
  const scan = await page.evaluate(async ({ data, cssHeight }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    // The background is the commonest colour (a letter's own ink may be in the corner).
    const counts = new Map();
    for (let i = 0; i < px.length; i += 4) { const k = `${px[i]},${px[i + 1]},${px[i + 2]}`; counts.set(k, (counts.get(k) || 0) + 1); }
    const bg = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
    // How strongly each row is drawn; the edges are where half the strongest pixel's strength is reached.
    let top = null; let bottom = null; let strongest = 0;
    const rows = [];
    for (let y = 0; y < c.height; y += 1) {
      let most = 0;
      for (let x = 0; x < c.width; x += 1) {
        const i = (y * c.width + x) * 4;
        most = Math.max(most, Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]));
      }
      rows.push(most);
      strongest = Math.max(strongest, most);
    }
    if (strongest < 60) return null;
    for (let y = 0; y < rows.length; y += 1) {
      if (rows[y] >= strongest / 2) { if (top === null) top = y; bottom = y + 1; }
    }
    const scale = c.height / cssHeight;
    return { top: top / scale, bottom: bottom / scale };
  }, { data: png, cssHeight: clip.height });
  if (!scan) return null;
  return clip.y + (scan.top + scan.bottom) / 2;
}

/**
 * Every chevron beside one line of words on the page as it stands.
 * @returns {Promise<{ label: string, off: number, capitals: boolean, state: string }[]>}
 *   `off` is the chevron's centre less the words' middle, in CSS pixels (below is positive).
 */
/**
 * B495 (cycle 36): runs in the page. Waits until chevron `n` stands still on the screen (any transition on it or round it
 * finished, then its box the same for 2 frames running, at most 60 each), and gives its box. A scroll the page answers a frame later (an open list keeping itself in view,
 * a panel keeping its place) is over before the chevron is read; counted in frames, as the page's clock may be pinned.
 */
async function standStill(n) {
  const el = document.querySelector(`[data-chev-n="${n}"]`);
  if (!el) return null;
  const frame = () => new Promise((r) => { requestAnimationFrame(() => r()); });
  const look = () => { const b = el.getBoundingClientRect(); return `${b.top},${b.left},${b.width},${b.height}`; };
  // A transition still running on it or round it (a fold opening, a list fading in) is let finish first: its box can
  // stand still while its pixels are still fading (a fold's "Book a coaching session" read as nothing drawn).
  const running = document.getAnimations().filter((a) => {
    const t = a.effect?.target;
    return t && (t === el || t.contains(el)) && a.playState === 'running' && Number.isFinite(a.effect.getComputedTiming().endTime);
  });
  if (running.length) {
    let k = 0;
    const capped = new Promise((r) => { const tick = () => { k += 1; if (k > 60) r(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    await Promise.race([Promise.all(running.map((a) => a.finished.catch(() => null))), capped]);
  }
  let last = look();
  for (let same = 0, k = 0; same < 2 && k < 60; k += 1) { await frame(); const now = look(); same = now === last ? same + 1 : 0; last = now; }
  return last;
}
/** B495: chevron `n`'s box as it stands now (to see whether it moved while it was read). */
function boxNow(n) {
  const b = document.querySelector(`[data-chev-n="${n}"]`)?.getBoundingClientRect();
  return b ? `${b.top},${b.left},${b.width},${b.height}` : null;
}

export async function measureChevrons(page) {
  const count = await page.evaluate(collect, null);
  const out = [];
  // What could not be measured, and why: { label, why, fault }. A chevron
  // built to sit beside words (Chevron's `beside`) that is left on a row of
  // its own, pushed off the side of the screen or not drawn at all is a
  // fault, not something to pass over (chevronsOff lists those too).
  const skipped = [];
  const view = page.viewportSize();
  for (const label of await page.evaluate(hiddenBeside)) skipped.push({ n: -1, label, why: 'hidden', fault: 'is hidden, beside words that can be seen' });
  for (let i = 0; i < count; i += 1) {
    // Read once it stands still, and read again if it moved while its pixels were being read (B495).
    let got = 'moved';
    for (let tries = 0; tries < 3 && got === 'moved'; tries += 1) got = await measureOne(i, tries === 2);
    if (got === 'moved') skipped.push({ n: i, label: `chevron ${i}`, why: 'never stood still', fault: 'moved every time it was read' });
    else if (got?.skip) skipped.push(got.skip);
    else if (got?.out) out.push(got.out);
  }
  async function measureOne(i, lastTry) {
    await page.evaluate(collect, i);
    const still = await page.evaluate(standStill, i);
    const [c] = await page.evaluate(collect, i);
    if (!c) return null;
    if (c.skip) {
      // Beside one line of its own words, but not on that line.
      return { skip: { n: i, label: c.label, why: c.skip, fault: c.skip === 'no mask' ? 'has lost its shape: it has no mask' : c.beside && c.skip === 'off its row' && c.lines === 1 ? 'is not on the row of its words' : '' } };
    }
    // Off the side of the screen (its square as it stands, not the wider box of a turned square).
    if (c.square.x < -1 || c.square.x + c.square.width > view.width + 1) {
      return { skip: { n: i, label: c.label, why: 'off the side', fault: c.beside ? 'is off the side of the screen' : '' } };
    }
    if (c.lines !== 1 && !c.block) { return { skip: { n: i, label: c.label, why: `${c.lines} lines of words`, fault: '' } }; }
    // Only what is on the screen can be read from its pixels.
    if (c.square.y < 0 || c.square.y + c.square.height > view.height) { return { skip: { n: i, label: c.label, why: 'above or below the screen', fault: '' } }; }
    // The chevron's own strokes only: the words around it are left undrawn
    // while it is read. (Its box, turned, is wider than its strokes and
    // reaches a first letter 6px away, whose taller strokes were then read
    // as the chevron's and hid a chevron 1.75px low: break-it, 11 Nov.)
    await page.evaluate((n) => {
      const chev = document.querySelector(`[data-chev-n="${n}"]`);
      const control = chev?.closest('button, a, summary, label, [role=button], [role=combobox]') || chev?.parentElement;
      const around = control?.parentElement || control;
      if (!around) return;
      if (!document.getElementById('chev-quiet-style')) {
        const st = document.createElement('style');
        st.id = 'chev-quiet-style';
        // (Edges too: an open button's coral edge, close to its chevron at the largest text sizes, was read as part of it: 12 Nov.)
        st.textContent = '[data-chev-quiet], [data-chev-quiet] * { -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; border-color: transparent !important; outline-color: transparent !important; box-shadow: none !important; }';
        document.head.appendChild(st);
      }
      around.setAttribute('data-chev-quiet', '');
    }, i);
    const middle = await strokeMiddle(page, c.box, 3, view);
    await page.evaluate(() => { for (const el of document.querySelectorAll('[data-chev-quiet]')) el.removeAttribute('data-chev-quiet'); });
    if (middle == null) {
      // An open drop-down's list lies over whatever is under it, and a list that takes no taps isn't found by asking what is on top.
      // (Only a list that lies over this chevron: an open list elsewhere on the page let any chevron that wasn't drawn through as "covered": break-it, 12 Nov.)
      const listOpen = await page.evaluate((box) => [...document.querySelectorAll('[role=listbox]')].some((l) => { const r = l.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left < box.x + box.width && r.right > box.x && r.top < box.y + box.height && r.bottom > box.y; }), c.box);
      // Nothing drawn beside its words may be a moment too soon (still fading in): looked at again before it's a fault (B495).
      if (c.beside && !listOpen && !lastTry) return 'moved';
      return { skip: { n: i, label: c.label, why: listOpen ? 'covered' : 'nothing drawn', fault: c.beside && !listOpen ? 'cannot be seen: nothing is drawn where it stands' : '' } };
    }
    // The words' middle as drawn (one letter's own pixels), or from the font's measures when no plain letter is there.
    // An underline is not part of the letters (Polish 1: links that open more are underlined, the reference's .lk, and
    // the line under the letter was read as its lowest stroke, putting the x-height's middle 2px low): it is left
    // undrawn while the letters are read, which moves nothing.
    await page.evaluate(() => {
      const st = document.createElement('style');
      st.id = 'chev-no-underline';
      st.textContent = '* { text-decoration-color: transparent !important; }';
      document.head.appendChild(st);
    });
    let drawn = c.letter && !c.block ? await strokeMiddle(page, c.letter, 0, view) : null;
    if (drawn == null && c.probe && !c.block) {
      // A plain capital H in the words' place, read from its pixels, then the words put back exactly as they were
      // (fix list 6, item 1: always the capitals' middle, never the x-height's).
      const probe = await page.evaluate(([n, caps]) => {
        const holder = document.querySelector(`[data-chev-words="${n}"]`);
        const node = holder && [...holder.childNodes].find((t) => t.nodeType === 3 && t.textContent.trim());
        if (!node) return null;
        window.__chevWords = { node, text: node.textContent };
        // The shorter words can reflow a wrapped row (the sprint page's foot on a debrief day at 390px moved "View your
        // year" a row): how far the words' holder moved is taken off the reading, so the H is read where the words were.
        const before = holder.getBoundingClientRect().top;
        node.textContent = 'H';
        const moved = holder.getBoundingClientRect().top - before;
        const one = document.createRange();
        one.setStart(node, 0);
        one.setEnd(node, 1);
        const r = one.getClientRects()[0];
        return r && r.width > 2 ? { x: r.left, y: r.top, width: r.width, height: r.height, moved } : null;
      }, [i, c.capitals]);
      if (probe) {
        drawn = await strokeMiddle(page, probe, 0, view);
        if (drawn != null) drawn -= probe.moved || 0;
      }
      await page.evaluate(() => { const w = window.__chevWords; if (w) { w.node.textContent = w.text; delete window.__chevWords; } });
    }
    await page.evaluate(() => document.getElementById('chev-no-underline')?.remove());
    const wordsMiddle = drawn ?? c.wordsMiddle;
    // Moved while its pixels were read (a scroll the page made after it was measured): read again (B495).
    if (await page.evaluate(boxNow, i) !== still) return 'moved';
    return { out: { n: i, label: c.label, off: middle - wordsMiddle, block: Boolean(c.block), lines: c.lines, read: c.block ? 'block' : drawn == null ? 'measures' : 'pixels', capitals: c.capitals, state: c.state, font: c.font, chevEm: c.chevEm, dir: c.dir, line: c.line } };
  }
  await page.evaluate(() => { for (const el of document.querySelectorAll('[data-chev-n], [data-chev-words]')) { el.removeAttribute('data-chev-n'); el.removeAttribute('data-chev-words'); } document.getElementById('chev-quiet-style')?.remove(); });
  out.skipped = skipped;
  return out;
}

/**
 * The ones more than 0.5px off, as words for a failing check; and, when the
 * list is measureChevrons' own, the chevrons beside words that could not be
 * measured because they are plainly wrong (off their row, off the screen,
 * not drawn).
 */
// (A chevron beside a name with a line under it is allowed 1px: the browser
// places the row and each line of its words on whole screen pixels
// separately, so the same chevron reads up to about 0.85px either way from
// one place on a page to another. Beside one line it shares that line's
// own baseline, and 0.5px holds.)
export const chevronsOff = (list, tolerance = 0.5, blockTolerance = 1) => [
  ...list.filter((c) => !Number.isFinite(c.off) || Math.abs(c.off) > (c.block ? blockTolerance : tolerance))
    .map((c) => (Number.isFinite(c.off)
      ? `${c.label}${c.state ? ` (${c.state})` : ''}: ${c.off > 0 ? 'below' : 'above'} the middle of ${c.block ? `its ${c.lines} lines of words` : `the capitals`} by ${Math.abs(c.off).toFixed(2)}px`
      : `${c.label}${c.state ? ` (${c.state})` : ''}: could not be measured`)),
  ...(list.skipped || []).filter((c) => c.fault).map((c) => `${c.label}: ${c.fault}`),
];

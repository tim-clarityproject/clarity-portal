// The lasting design check for the 25 Nov design reference (polish 1, "A lasting check"; design-reference-25nov.html,
// example-pages-25nov.html). Run in the page: page.evaluate(designProblems, { phone, scale }). It gives
// { problems: [...], counts } with one line per fault, each starting with its rule's name:
//
//   nekst         Nekst on anything but a page title or the product's name, or on mixed case or a figure
//   size          a text size outside 13, 16, 20, 22, 24px (24px digits in the code squares included)
//   radius        more than one control radius (the floating Breathe button excepted)
//   row-heights   controls in one row with different heights
//   short         a control under 40px (44px on a phone)
//   coral         a coral button, or coral anywhere that isn't a mistake
//   arrow         "→" in text
//   card          a card whose label isn't its padding from the top and left (±1px), or whose last row doesn't end
//                 its padding from the bottom
//   width         on a phone, a card, main button or answer box not spanning the content column
//   centre-icon   a centred link with an icon under a full-width button
//   wrap          words wrapping inside a control
//   repeat        a row whose first two lines are the same
//   main          more than one main button
//   scroll        sideways scroll
//   contrast      13px or 16px text under 4.5 to 1 against what's behind it (walk item 4: small grey text is --text-2;
//                 --placeholder only inside empty boxes); disabled controls are left out, as WCAG leaves them out
//   chevron-line  a row that opens something with its chevron off the name's line or away from the row's right end
//                 (walk item 8)
//   divider       rows of one list (lists one after another included) with different dividers (walk item 8)
//   bare-zero     a bare 0, 0% or £0 as a headline figure (rule 16; walk item 9: Figure's `empty` sentence instead)
//   figures       more than one 24px figure in a card (walk item 13: a row's value is row-sized)
//   fold-in-fold  a fold (a heading that opens a section) inside another fold (walk item 15)
//   card-gap      cards one above another not 20px apart, or the first card not 32px under the page opening (item 22)
//   empty-box     an outlined box with no words, no picture and no role (walk item 31)
//   overlap       anything drawn over the header's crosshair (walk item 32); what lies under it in the stack, or is
//                 scrolled out of its own sheet (cut by a box that clips it), is not
//   mission       (follow-up 7, part 5, 3 Dec; replaces walk item 33) My Mission in the phone header not hugging its
//                 words, not 40px high, not left after the crosshair, nearer than 24px to the search glass, cut short
//                 of its room or without "…", wrapping, or without the full Mission as its title
//
// Tim's walk of Stage B (26 Nov; WALK-B.md):
//   who-line      a page's opening line saying who can see it in words (item 5: the eye alone, 5e rule 10)
//   label-wrap    a section label (13px spaced capitals) on more than one line (item 9)
//   switch        a joined switch with unequal parts where equal ones fit, or stretched past its parts while it shares
//                 its row (item 7)
//   tap           a link or fold whose tap area (its box, or its invisible ::after or ::before) is under 44px high
//                 (items 6 and 8; rule 29g); a link inside a sentence is left out, as WCAG leaves it out
//   tap44         anything to tap or click whose hit area (its box, or its invisible ::after or ::before) is under 44
//                 by 44px, at every width (fix list 2, item l); links inside a sentence and chart marks left out
//   bare-zero     also a row's value reading a bare 0, 0%, £0 or £0/month (item 9)
//   breathe       Breathe drawn over something to press in a fixed bar at the foot (item 2); a panel drawn over
//                 Breathe hides it, so it isn't drawn over that panel's foot (read from the stacking, as overlap);
//                 the floating button not a 48px circle, with words or coral, on a laptop (1024px and wider: Breathe
//                 is the menu's item) or on the Breathe page (NEXT-BREATHE.md, option D)
//   breathe-room  scrolled to the very bottom, the page's last content still under the round Breathe button's band
//                 (B556, NEXT.md 11 Dec 04:22; the 8 Dec rule: the button never covers content at any scroll position)
//   year          a date this year shown with its year (item 4; writing rule 28)
//   focus         a tool's address (TOOL_ROUTES) showing the menu, the phone header, My Mission or Breathe: a tool runs
//                 in focus mode (item 1; rule 21). Give `route` (the runner passes the address it landed on).
//   duplicate     the same action (three words or more) offered twice on one screen, outside list rows (item 10);
//   one-sign-out  Sign out offered anywhere but the menu as well as in it (follow-up 14, item 6: one per screen)
//   action-once   a sentence naming an action that is offered again as its own button or link (follow-up 12);
//                 answers (radios, toggles, options) are not actions, and an objective's editor is its own card
//   card          also a card with no label whose first row doesn't start at its padding (item 11)
//
// The UI tester's findings (FX2, 26 Nov):
//   focus         also anything but the tool drawn while the frame is in focus mode, on any address: the menu, the
//                 phone header, My Mission, the coach's Search and bell, the next-session strip (F1)
//   title-wrap    a page title on two lines that fits its column on one (F12: room kept for a My Mission box that
//                 isn't there, or wider than the box)
//   edge          a page opening not on the frame's left edge: the frame's padding on a laptop, 20px under 1024px (F15)
//   progress      a tool's progress line with nothing filled: step 1 shows a short filled start (P15; no 8% floor, C7-T14)
//   bare-zero     also a nought with its unit in words ("0 minutes") as a headline figure (F8); a price among prices
//                 (data-price: the Free plan's "£0" beside the others, M28 s-levels) is not one (Stage D)
//   coral-fill    any coral background, a mistake's included: a mistake is one coral line of words (Tim, 26 Nov, 15:55)
//   mistake-mark  a mistake (.ds-error, .si-err) with a "!", shown or hidden, or drawn in a box (B450, cycle 34)
//
// Tim's walk fixes (27 Nov):
//   add           "+ Add" in a card's head not the 32px square (soft grey, no outline, 8px corners, 16px plus, level with
//                 the label, at the head's right, a 44px tap area, named by what it adds) (item 4)
//   mission       (changed) on a laptop no My Mission box in the header; the Mission line under the title on one 13px line
//                 with "…", a hairline, 24px to what follows; never under 1024px (item 5)
//   squeeze       two columns with the main one under 560px; a row's name, a figure's label, a section label or a card
//                 narrower than its longest word (item 17); an email address isn't a word here: it breaks (Stage D)
//
// The Breathe tools (Tim, 26 Nov, decisions part 12; NEXT-BREATHE-TOOLS.md "Checks"), on any screen with the orb
// (Breathe and Sleep wind down):
//   breathe-colour   coral or mint anywhere on a Breathe screen: the orb's lines, fills, words, buttons and edges are
//                    the text, line and surface colours only
//   breathe-words    the words beside the orb drawn over it (they sit beside it on a laptop and under it on a phone)
//   breathe-square   Box breathing drawn with a circle (every part of its orb is a rounded square), or another
//                    exercise drawn square
//   breathe-height   a button, joined switch or drop-down on a Breathe screen not 40px high (44px on a phone); the
//                    exercises' answer boxes are 56px (52px), and the × and quiet links keep their 44px tap height
//
// Fix list 6 (Tim, 3 Dec):
//   chevron-centre  a chevron's centre (its strokes' middle) more than 0.5px from the middle of the capitals of the words
//                   on its row, read from the font's own measures (the baseline less half the cap height), lowercase
//                   words included (item 1; the rule of 13 Nov). The result also lists every offset (`chevrons`).
//   centred-top     on a page whose title is centred, a link, button or line of words above the title off its middle
//                   (item 2: "Back to sign in" goes under the main button on a centred page)
//   tap44           also My Mission in the phone header with a hit area under 44px high, or one reaching into another
//                   hit area in the header, the crosshair's included (item 4)
//
// Follow-up 7 (Tim, 3 Dec), part 4:
//   one-h1          a client page without exactly one level-1 heading (an <h1>, or role=heading with aria-level 1) that
//                   a screen reader reaches: a tool's title is the page's h1, never an h2 with none above it. Headings
//                   hidden with display none, visibility hidden, hidden, inert or aria-hidden don't count; one shown to
//                   screen readers only (.ds-sr) does. Read only when `route` is given (a whole page). The coach portal
//                   (.cc-app, /coach) and an open dialog's own heading are
//                   left out (a guided tool's full-screen layer, .ds-guide, is the page itself and counts).
//
// Follow-up 18 (Tim, 7 Dec):
//   tick-line       a tick box that starts a list's row (coach and client to-dos, checklists, picks) with its centre more
//                   than 1px from the centre of its words' first line (item 1). The result also lists every offset (`ticks`).
//
// Cycle 4 (NEXT.md 8 Dec 00:35):
//   bar-room        a bar fixed at the screen's foot (the coach's phone bottom bar, a page's own bottom bar) with the
//                   page's last words or controls under it once the page is scrolled to its end
// The step frame (NEXT.md 8 Dec 00:00, item 3, and 00:35, answer 6):
//   tool-frame      a step counter drawn anywhere ("Step 6 of 11", "Question 2 of 5": the progress line shows how far
//                   along); a Back at the foot of a tool (the tool's own foot, or a stepped panel's: Back is the chevron
//                   at the top left beside the tool's name, rule 29o); or Next and a skip ("Skip this step", "Skip",
//                   "Leave it out", "Skip for now") together in one foot on a step that can be left empty. A skip beside
//                   Next passes only when the frame says Next is blocked (data-skip="blocked": the step's check still has
//                   something to say) or that it does another job (data-skip="leave": "Do this later" leaves the tool).
//                   Also (B75, cycle 5): the tool's name in the top row drawn cut (it takes its short name, or wraps).
// Cycle 6 (NEXT.md 8 Dec 04:25, small things):
//   toast-clear     a shown toast over words, a control or a row a person can see: what lies under it in the stack (a
//                   panel's scrim, the page's room for the toast, src/components/design/toastPlace.js) is not seen;
//                   and (B582, cycle 41) the focused control under the toast or its strip, where it can't be seen
//
// Starting points: client-audit-25nov.md's measuring script (Claude, 25 Nov) and the example pages' own checks.
// Only the standard text size is held to the sizes (scale 1): larger device text grows them.
export function designProblems({ phone = false, scale = 1, route = null, tools = null, toolNames = null } = {}) {
  const out = [];
  const say = (rule, msg) => out.push(`${rule}: ${msg}`);
  const W = window.innerWidth;
  const vis = (el) => {
    const b = el.getBoundingClientRect();
    if (!(b.width > 0 && b.height > 0)) return false;
    if (el.closest('[hidden],[inert],[aria-hidden=true],.ds-sr,.sr,.ds-seg-measure')) return false;
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const st = getComputedStyle(p);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.05) return false;
    }
    return true;
  };
  const words = (el) => (el.innerText || el.value || el.getAttribute?.('aria-label') || '').replace(/\s+/g, ' ').trim();
  const name = (el) => `"${words(el).slice(0, 36)}"`;
  const clear = (c) => !c || /rgba\(0, 0, 0, 0\)|transparent/.test(c);
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
  // Coral: the brand's #FF6F5C and the deeper coral of light mode's mistakes (#C2412E), hover shades and soft coral.
  const isCoral = (c) => {
    if (clear(c)) return false;
    const [r, g, b, a = 1] = rgb(c);
    if (a < 0.5) return false;
    return (r > 180 && g > 50 && g < 145 && b > 35 && b < 125 && r - g > 80) || (r > 240 && g > 170 && g < 200 && b > 140 && b < 175);
  };
  const MISTAKE = '[role=alert], [aria-invalid=true], .ds-error, [class*="error"], [class*="-err"], [class*="problem"], .code.err, [data-mistake]';
  const BREATHE = '.ds-floating-orb, .ds-fab, .ds-breathe, [class*="borb"], [class*="orb-"], .ds-orb';
  // A list row (the reference's .li, .li.go: a hairline above, no box), the coach's to-do rows and the calendar's
  // Schedule rows (a phone's week) are rows, not boxed controls; the coach calendar's tiles are calendar events (coach
  // rule 28: 4px corners, the peach client tile).
  // The Dashboard's folded rows (.dash-fold-h) and the coach portal's own list rows (.cc-row, .cc-timeline-row,
  // .cc-auto-open, .cc-line) are hairline rows that open, as .ds-li (requests-b1 10, requests-b4 5, requests-b5 2), and so
  // is a ListRows row's name (.ds-lrow-name: NEXT.md 8 Dec 00:05), which opens the row's sheet.
  const ROWS = '.ds-li, .cc-today-call, .ds-todo-open, .cc-todo-row, .cc-sched-row, .dash-fold-h, .cc-row, .cc-timeline-row, .cc-auto-open, .cc-line, .ds-search-row, .cc-jump-item, .ds-lrow-name';
  const CAL_TILES = '.cc-cal-tile, .cc-cal-more';
  const textNodesOf = (el) => [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
  const lines = (el, fs) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const mids = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1).map((r) => r.top + r.height / 2).sort((x, y) => x - y);
    return mids.reduce((n, t, i) => (i && t - mids[i - 1] > fs * 0.6 ? n + 1 : n), mids.length ? 1 : 0);
  };

  // scroll
  if (document.documentElement.scrollWidth > W + 1) say('scroll', `the page is ${document.documentElement.scrollWidth}px wide at ${W}px`);

  // nekst, size, arrow
  const TITLE = 'h1, .ds-page-title, .ds-open-title, .si-ttl, .si-account-title, .auth-headline, .ds-guest-title, .cl-cover-title';
  const PRODUCT = /^THE CLARITY (PORTAL|PROJECT)$/;
  const ALLOWED = [13, 16, 20, 22, 24];
  const seenSize = new Set();
  for (const el of document.querySelectorAll('body *')) {
    const own = textNodesOf(el).map((n) => n.textContent.trim()).join(' ');
    if (!own || el.closest('svg, script, style, noscript, template') || !vis(el)) continue;
    const cs = getComputedStyle(el);
    if (own.includes('→')) say('arrow', `"→" in ${name(el)}`);
    if (/nekst/i.test(cs.fontFamily.split(',')[0])) {
      const shown = cs.textTransform === 'uppercase' ? own.toUpperCase() : own;
      if (shown !== shown.toUpperCase() || /\d/.test(own)) say('nekst', `Nekst on words or figures: "${own.slice(0, 36)}"`);
      else if (!el.closest(TITLE) && !PRODUCT.test(shown)) say('nekst', `Nekst on something that isn't a page title or the product's name: "${own.slice(0, 36)}"`);
    }
    if (scale === 1) {
      const fs = Math.round(parseFloat(cs.fontSize) * 10) / 10;
      // A typed signature is drawn at 28px (M28 v6 .sigprev; --fs-signature): a hand's mark, not words on the scale.
      const ok = ALLOWED.some((a) => near(fs, a, 0.3)) || Boolean(el.closest('[data-signature], .cl-sigprev, .cl-sig-typed'));
      if (!ok && !seenSize.has(`${fs}|${own.slice(0, 20)}`)) {
        seenSize.add(`${fs}|${own.slice(0, 20)}`);
        say('size', `${fs}px text: "${own.slice(0, 36)}"`);
      }
    }
  }

  // The top layer (an open panel or dialog, or an open Quick Add: its Add is that layer's own main button), else the page.
  const top = [...document.querySelectorAll('[role=dialog], [aria-modal=true], .ds-guide--fullscreen, .ds-pmenu, .ds-qa')].filter(vis).pop() || document.body;

  // Controls: anything you press or type into that is drawn as a box.
  const CTRL = 'button, a[href].ds-btn, [role=button], [role=radio]:not(input), [role=tab], input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, .ds-count, .ds-numbox, .ds-stepper, .ds-seg, .hdr-mbox';
  const OWN = `${BREATHE}, ${ROWS}, ${CAL_TILES}, ${CAL_TILES.replace(/, /g, ' *, ')} *, [role=switch], [role=checkbox], .ds-check-box, [role=gridcell] *, .ds-cal-day, .ds-tab, [role=tab], .ds-seg-btn, .seg > button, .ds-count > button, .ds-stepper-btn, .ds-numbox input, .ds-mi, .ds-mbtn, svg, [class*="-dot"], .ds-chart *, .ds-google, .ds-addsq`;
  const drawn = (st) => (parseFloat(st.borderTopWidth) > 0 && st.borderTopStyle !== 'none' && !clear(st.borderTopColor)) || !clear(st.backgroundColor) || (/inset/.test(st.boxShadow) && /0px 0px 0px 1px/.test(st.boxShadow));
  const controls = [...top.querySelectorAll(CTRL)].filter((el) => vis(el) && !el.matches(OWN) && !el.closest('.ds-count, .ds-numbox, .ds-seg') ? true : el.matches('.ds-seg, .ds-count, .ds-numbox') && vis(el));
  const boxed = controls.filter((el) => drawn(getComputedStyle(el)));
  const radii = new Map();
  for (const el of boxed) {
    const st = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    const r = parseFloat(st.borderTopLeftRadius) || 0;
    const shape = r >= b.height / 2 - 1 ? 'pill' : `${Math.round(r)}px`;
    if (!radii.has(shape)) radii.set(shape, []);
    radii.get(shape).push(el);
    // short: textareas grow, so they're left out.
    // My Mission in the phone header is a 40px box by the reference's own rule (rule 20); a textarea grows.
    if (el.tagName !== 'TEXTAREA' && !el.matches('.hdr-mbox') && b.height < (phone ? 44 : 40) - 0.5 && scale === 1) say('short', `${Math.round(b.height)}px control ${name(el)} (at least ${phone ? 44 : 40}px)`);
  }
  if (radii.size > 1) say('radius', [...radii].map(([k, v]) => `${k} ×${v.length} (${[...new Set(v.map(name))].slice(0, 3).join(' | ')})`).join('; '));

  // row-heights: controls whose middles share a line inside one row (the same parent row box), at least 20px high.
  const byRow = new Map();
  for (const el of boxed) {
    const b = el.getBoundingClientRect();
    if (b.height < 20 || el.tagName === 'TEXTAREA') continue;
    const row = el.parentElement?.closest('div, form, li, section, header, footer, nav, fieldset') || document.body;
    const key = `${Math.round((b.top + b.height / 2) / 6)}`;
    const k = [...byRow.keys()].find((x) => x.row === row && x.key === key) || { row, key };
    if (!byRow.has(k)) byRow.set(k, []);
    byRow.get(k).push(el);
  }
  for (const group of byRow.values()) {
    if (group.length < 2) continue;
    const hs = group.map((el) => el.getBoundingClientRect().height);
    if (Math.max(...hs) - Math.min(...hs) > 1) say('row-heights', group.map((el, i) => `${Math.round(hs[i])}px ${name(el).slice(0, 20)}`).join(' / '));
  }

  // wrap: words on more than one line inside a control (at the standard size).
  if (scale === 1) {
    for (const el of controls) {
      // Breathe's answer boxes (.ds-bt-ans) hold the name and its grey line, one under the other on a phone, each on one line.
      // A Strategy's tile (.ds-stile-btn) is a card that opens, its name a Strategy's own words, which wrap as a row's
      // name does (DG's leftover: "Maintain my availability to do good work" at 1024).
      // A coach phone bar item (.cc-tab; follow-up 17, item 5) is an icon over its one word, the tab bar's own pattern;
      // its word never wraps (nowrap, ending in "…").
      // A record's title edited in place (.cc-title-edit; NEXT.md 8 Dec 12:45) is the page's title, wrapping as a title does.
      if (el.matches('textarea, input, select, .ds-answer:not(.ds-answer--box), [role=radio].ds-answer, [role=radio].ds-bt-ans, .ds-stile-btn, .cc-tab, .cc-title-edit') || el.closest(`.ds-rows, .ds-row, ${ROWS}, ${CAL_TILES}`)) continue; // a saved-items row (ListRow, .ds-row) is a row: its type line may wrap
      const w = words(el);
      if (!w || w.length > 60) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (lines(el, fs) > 1) say('wrap', `words wrap inside ${name(el)}`);
    }
  }

  // main: more than one main button (black in light, white in dark: filled in the text colour) on the top layer.
  const textColour = getComputedStyle(document.querySelector('.ui-root') || document.body).color;
  const mains = [...top.querySelectorAll('button, a, [role=button]')].filter((el) => {
    if (!vis(el) || el.disabled || el.matches(OWN) || el.closest('.ds-seg, .seg, .ds-choices, .choices, .ds-rows, [role=radiogroup], [role=tablist], .ds-cal, .cal')) return false;
    const st = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    return b.height >= 30 && words(el) && st.backgroundColor === textColour && !el.matches('[aria-pressed=true], [aria-checked=true], [aria-current]');
  });
  if (mains.length > 1) say('main', `${mains.length} main buttons: ${mains.slice(0, 4).map(name).join(', ')}`);

  // coral: a coral fill, words or edge that isn't a mistake.
  const corals = new Set();
  for (const el of top.querySelectorAll('*')) {
    if (el.closest(`${MISTAKE}, ${BREATHE}, ${CAL_TILES}, svg`) || !vis(el)) continue;
    const st = getComputedStyle(el);
    const fill = isCoral(st.backgroundColor);
    const ink = textNodesOf(el).length && isCoral(st.color);
    const edge = parseFloat(st.borderTopWidth) > 0 && isCoral(st.borderTopColor);
    if (fill || ink || edge) corals.add(`${fill ? 'filled' : ink ? 'words' : 'edge'} ${name(el)}`);
  }
  if (corals.size) say('coral', `coral that isn't a mistake: ${[...corals].slice(0, 5).join(', ')}`);

  // coral-fill: nothing has a coral background, a mistake included (Tim, 26 Nov, 15:55): a mistake is one short line of
  // coral words under what it is about, as M28 v6 draws it, never a filled or tinted box. Soft coral tints count too.
  const coralFill = (c) => {
    if (clear(c)) return false;
    const [r, g, b, a = 1] = rgb(c);
    if (a < 0.04) return false;
    return (r > 180 && g > 50 && g < 145 && b > 35 && b < 125 && r - g > 80) || (r > 240 && g > 170 && g < 200 && b > 140 && b < 175)
      || (r > 245 && g > 215 && g < 240 && b > 195 && b < 230 && r - b > 20);
  };
  const filled = new Set();
  for (const el of top.querySelectorAll('*')) {
    if (el.closest(`${BREATHE}, ${CAL_TILES}, svg`) || !vis(el)) continue;
    if (coralFill(getComputedStyle(el).backgroundColor)) filled.add(name(el));
  }
  if (filled.size) say('coral-fill', `a coral background (a mistake is a coral line of words, never a box): ${[...filled].slice(0, 5).join(', ')}`);

  // mistake-mark (B450, cycle 34): a mistake is one 13px coral line of words (Tim, 26 Nov, 15:55), so it carries no "!"
  // (shown or hidden: the shared ErrorMessage has none) and no box round it (an edge all the way round, or a fill).
  for (const el of top.querySelectorAll('.ds-error, .si-err, [data-mistake]')) {
    if (!vis(el)) continue;
    const st = getComputedStyle(el);
    const bang = [...el.querySelectorAll('*')].some((n) => n.textContent.trim() === '!');
    const boxed = ['Top', 'Right', 'Bottom', 'Left'].every((side) => parseFloat(st[`border${side}Width`]) > 0) || !clear(st.backgroundColor);
    if (bang || boxed) say('mistake-mark', `${name(el)} is a mistake ${bang ? 'with a "!"' : 'in a box'} (a mistake is one coral line of words)`);
  }

  // card: the label at the padding from the top and left, the last row ending the padding from the bottom.
  for (const card of top.querySelectorAll('.ds-card')) {
    if (!vis(card)) continue;
    const cs = getComputedStyle(card);
    const cb = card.getBoundingClientRect();
    const padT = parseFloat(cs.paddingTop);
    const padL = parseFloat(cs.paddingLeft);
    const padB = parseFloat(cs.paddingBottom);
    const bt = parseFloat(cs.borderTopWidth) || 0;
    const bl = parseFloat(cs.borderLeftWidth) || 0;
    const bb = parseFloat(cs.borderBottomWidth) || 0;
    const label = card.querySelector(':scope > .ds-card-head > .ds-label') || card.querySelector(':scope > .ds-label') || card.querySelector(':scope > .ds-card-head');
    if (label && vis(label)) {
      const lb = label.getBoundingClientRect();
      const head = label.closest('.ds-card-head')?.getBoundingClientRect() || lb;
      if (!near(head.top - cb.top - bt, padT, 1)) say('card', `label ${name(label)} is ${Math.round(head.top - cb.top - bt)}px from the card's top, not ${padT}`);
      if (!near(lb.left - cb.left - bl, padL, 1)) say('card', `label ${name(label)} is ${Math.round(lb.left - cb.left - bl)}px from the card's left, not ${padL}`);
    }
    // No label: the first row's words start at the padding (item 11), as the label's would.
    const firstKid = [...card.children].find(vis);
    if (!label && firstKid && firstKid.matches('.ds-li, .ds-rows-list')) {
      const row = firstKid.matches('.ds-rows-list') ? [...firstKid.children].find(vis) : firstKid;
      if (row) {
        const rs = getComputedStyle(row);
        const wordsTop = row.getBoundingClientRect().top + (parseFloat(rs.paddingTop) || 0) + (parseFloat(rs.borderTopWidth) || 0) - cb.top - bt;
        if (!near(wordsTop, padT, 1)) say('card', `the first row of a card with no label, ${name(row)}, starts ${Math.round(wordsTop)}px from the card's top, not ${padT}`);
      }
    }
    const kids = [...card.children].filter(vis);
    const last = kids[kids.length - 1];
    // Cards side by side are one height (the shorter one's last row has room under it): only a card standing alone, or
    // the one whose content fills its row, is held to its foot.
    const parent = card.parentElement;
    const pd = parent ? getComputedStyle(parent).display : '';
    const stretched = /grid|flex/.test(pd) && [...parent.children].some((sib) => sib !== card && sib.matches('.ds-card') && vis(sib) && near(sib.getBoundingClientRect().top, cb.top, 1) && near(sib.getBoundingClientRect().height, cb.height, 1));
    if (last && !stretched) {
      // The last thing's own box, or its last row's, whichever ends lower.
      const lastRow = last.matches('.ds-rows-list') ? [...last.children].filter(vis).pop() || last : last;
      // Where its words end: the row's box less its own padding at the foot.
      const inner = (el) => el.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(el).paddingBottom) || 0) - (parseFloat(getComputedStyle(el).borderBottomWidth) || 0);
      const end = lastRow === last ? inner(last) : Math.max(inner(lastRow), last.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(last).paddingBottom) || 0));
      const gap = cb.bottom - bb - end;
      if (!near(gap, padB, 1)) say('card', `the last row of ${name(card).slice(0, 24)} ends ${Math.round(gap)}px from the card's bottom, not ${padB}`);
    }
  }

  // width: on a phone, cards, main buttons and answer boxes span the content column.
  if (phone) {
    // The objective and habit editors are drawn as the one card (requests-b2 3): what's inside spans their column.
    const CARDISH = '.ds-card, .ds-objed, .ds-habed';
    const spanners = [...top.querySelectorAll(`${CARDISH}, .ds-open-act > .ds-btn--primary, .ds-tool-foot > .ds-btn--primary, .ds-choices`)].filter(vis);
    if (spanners.length) {
      const col = spanners.reduce((a, el) => { const b = el.getBoundingClientRect(); return { l: Math.min(a.l, b.left), r: Math.max(a.r, b.right) }; }, { l: Infinity, r: -Infinity });
      for (const el of spanners) {
        if (el.parentElement?.closest(CARDISH)) continue;
        const b = el.getBoundingClientRect();
        if (!near(b.left, col.l, 1) || !near(b.right, col.r, 1)) say('width', `${name(el).slice(0, 24)} spans ${Math.round(b.left)} to ${Math.round(b.right)}, not the column ${Math.round(col.l)} to ${Math.round(col.r)}`);
      }
    }
  }

  // centre-icon: a link centred under a full-width button, with an icon.
  const fullButtons = [...top.querySelectorAll('button, a')].filter((el) => {
    if (!vis(el)) return false;
    const st = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    const host = el.parentElement.getBoundingClientRect();
    return drawn(st) && b.height >= 36 && b.width >= host.width - 2 && b.width > 200;
  });
  for (const btn of fullButtons) {
    const bb = btn.getBoundingClientRect();
    const mid = bb.left + bb.width / 2;
    for (const link of top.querySelectorAll('a, button')) {
      if (link === btn || !vis(link) || drawn(getComputedStyle(link))) continue;
      const lb = link.getBoundingClientRect();
      if (lb.top < bb.bottom - 1 || lb.top - bb.bottom > 60) continue;
      const lr = document.createRange();
      lr.selectNodeContents(link);
      const tr = lr.getBoundingClientRect();
      const tmid = tr.left + tr.width / 2;
      if (Math.abs(tmid - mid) > 3 || tr.width > bb.width - 40) continue;
      const icon = [...link.querySelectorAll('.ds-chevron, .cv, svg, img, [class*="icon"]')].some(vis);
      if (icon) say('centre-icon', `${name(link)} is centred under ${name(btn)} with an icon (words only, rule 11)`);
    }
  }

  // repeat: a row whose first two lines are the same.
  for (const el of top.querySelectorAll('li, a, button, [role=listitem], .ds-li, .ds-row')) {
    if (!vis(el)) continue;
    const ls = (el.innerText || '').split('\n').map((x) => x.trim()).filter(Boolean);
    if (ls.length >= 2 && ls[0] === ls[1]) say('repeat', `"${ls[0].slice(0, 36)}" twice`);
  }

  // contrast: 13px and 16px text at 4.5 to 1 at least.
  const parse = (c) => { const v = rgb(c); return v.length >= 3 ? [v[0], v[1], v[2], v.length > 3 ? v[3] : 1] : null; };
  const over = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
  const lum = ([r, g, b]) => { const f = (x) => { const c = x / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const behind = (el) => {
    const layers = [];
    for (let p = el; p; p = p.parentElement) {
      const st = getComputedStyle(p);
      if (/url\(/.test(st.backgroundImage)) return null;
      const c = parse(st.backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
    }
    let base = [255, 255, 255, 1];
    if (!layers.length || layers[layers.length - 1][3] < 1) base = parse(getComputedStyle(document.documentElement).backgroundColor) || base;
    if (base[3] < 1) base = [255, 255, 255, 1];
    return layers.reverse().reduce((b, l) => over(l, b), base);
  };
  const lowContrast = new Set();
  if (scale === 1) {
    for (const el of top.querySelectorAll('*')) {
      const own = textNodesOf(el).map((n) => n.textContent.trim()).join(' ');
      if (!own || !/[\p{L}\p{N}]/u.test(own) || el.closest('svg, script, style, noscript, template, [disabled], [aria-disabled=true], .ds-cal-day--out, [class*="placeholder"]') || !vis(el)) continue;
      const st = getComputedStyle(el);
      const fs = parseFloat(st.fontSize);
      if (!(near(fs, 13, 0.6) || near(fs, 16, 0.6))) continue;
      const bg = behind(el);
      const fg = parse(st.color);
      if (!bg || !fg) continue;
      let op = 1;
      for (let p = el; p; p = p.parentElement) op *= Number(getComputedStyle(p).opacity);
      const ink = over([fg[0], fg[1], fg[2], fg[3] * op], bg);
      const r = ratio(ink, bg);
      if (r < 4.5 - 0.005) lowContrast.add(`${r.toFixed(2)} to 1 for ${Math.round(fs)}px "${own.slice(0, 30)}"`);
    }
  }
  if (lowContrast.size) say('contrast', `text under 4.5 to 1: ${[...lowContrast].slice(0, 6).join(', ')}${lowContrast.size > 6 ? ` and ${lowContrast.size - 6} more` : ''}`);

  // Seen on screen, whatever aria-hidden says (a chevron, a mark).
  const seen = (el) => {
    const b = el.getBoundingClientRect();
    if (!(b.width > 0 && b.height > 0)) return false;
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const st = getComputedStyle(p);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.05) return false;
    }
    return !el.closest('[hidden]');
  };

  // chevron-line: a row that opens something keeps its chevron at its right end, on the name's line.
  const ROWLIKE = `${ROWS}, .ds-row, .cc-row, .dash-fold-h, .ds-expand-head, .ds-collapse-head, [role=listitem]`;
  for (const row of top.querySelectorAll(ROWLIKE)) {
    if (!vis(row)) continue;
    const rb = row.getBoundingClientRect();
    if (rb.width < 200) continue;
    const chev = [...row.querySelectorAll('.ds-chevron, .cv')].filter((c) => seen(c) && !c.matches('.ds-chevron--left, .ds-more-back')).pop();
    const link = chev?.closest('.ds-more, .ds-link');
    if (!chev || (link && link !== row && row.contains(link))) continue;
    // The name's first line: the first words in the row.
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent.trim() && vis(n.parentElement) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
    const first = walker.nextNode();
    if (!first) continue;
    const range = document.createRange();
    range.selectNodeContents(first);
    const line = [...range.getClientRects()].find((r) => r.width > 0 && r.height > 0);
    if (!line) continue;
    const cb = chev.getBoundingClientRect();
    const mid = cb.top + cb.height / 2;
    const rs = getComputedStyle(row);
    const inner = rb.right - (parseFloat(rs.paddingRight) || 0) - (parseFloat(rs.borderRightWidth) || 0);
    if (mid < line.top - 1 || mid > line.bottom + 1) say('chevron-line', `the chevron of ${name(row)} is off the name's line (${Math.round(mid - line.top)}px from its top)`);
    else if (inner - cb.right > 8) say('chevron-line', `the chevron of ${name(row)} is ${Math.round(inner - cb.right)}px from the row's right end`);
  }

  // divider: every row after the first in one list (or lists one after another) has the same divider.
  const ROW_ITEM = '.ds-li';
  for (const parent of top.querySelectorAll('*')) {
    let run = [];
    const flush = () => {
      if (run.length >= 3) {
        const lineOf = (el) => { const st = getComputedStyle(el); return parseFloat(st.borderTopWidth) > 0 && st.borderTopStyle !== 'none' && !clear(st.borderTopColor) ? 'line' : 'none'; };
        const kinds = run.slice(1).map(lineOf);
        if (new Set(kinds).size > 1) say('divider', `rows of one list differ in their dividers: ${run.slice(1).map((el, i) => `${name(el).slice(0, 22)} ${kinds[i]}`).slice(0, 4).join(', ')}`);
      }
      run = [];
    };
    for (const kid of parent.children) {
      if (!vis(kid)) continue;
      if (kid.matches(ROW_ITEM)) run.push(kid);
      else if (kid.matches('.ds-rows-list') && [...kid.children].filter(vis).every((k) => k.matches(ROW_ITEM))) run.push(...[...kid.children].filter(vis));
      else flush();
    }
    flush();
  }

  // bare-zero: a 24px figure reading 0, 0% or £0.
  // figures: at most one 24px figure in a card.
  const perCard = new Map();
  for (const el of top.querySelectorAll('*')) {
    const own = textNodesOf(el).map((n) => n.textContent.trim()).join(' ');
    if (!own || el.closest(`${TITLE}, svg, input, .ds-code, [class*="code-sq"]`) || !vis(el)) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    // At a larger device text, a 24px figure grows by at most a quarter (--u-big) while 13px and 16px words grow with
    // the text (26px and 32px at twice it), so the window follows the figure, never the words (the Stage D break-it
    // round: Sign-in security's 13px state lines read as figures at twice the text).
    const big = 24 * Math.min(scale, 1.25);
    if (scale === 1 ? (fs < 23.5 || fs > 25.5) : (fs < big - 1.5 || fs > big + 1.5)) continue;
    // A price set beside other prices (a plan's "£0" among "£16/month" and "£40/month", as M28 draws s-levels) is a
    // price, not a count that says nothing yet: marked data-price (DG, Stage D item 4).
    if ((/^[£$€]?\s*0+(?:[.,]0+)?\s*%?$/.test(own) || /^0+\s+[a-z]+$/i.test(own)) && !el.closest('[data-price]')) say('bare-zero', `a bare "${own}" as a headline figure (say it in words: Figure's \`empty\`)`);
    const card = el.closest('.ds-card');
    if (card && /\d/.test(own)) { if (!perCard.has(card)) perCard.set(card, []); perCard.get(card).push(own); }
  }
  for (const [card, figs] of perCard) if (figs.length > 1) say('figures', `${figs.length} 24px figures in one card (${figs.slice(0, 4).map((f) => `"${f.slice(0, 16)}"`).join(', ')}): a row's value is 16px`);

  // fold-in-fold: a heading fold inside another fold's body (a closed fold's body counts: it is there, just shut).
  const FOLD = '.ds-collapse-head, details > summary, [aria-expanded][aria-controls]:not([aria-haspopup]):not([role=combobox]):not(.ds-mbtn):not(.ds-addrow):not(.ds-dd)';
  const folds = [...document.querySelectorAll(FOLD)].filter((t) => t.matches('.ds-collapse-head, summary') || t.querySelector('h2, h3, h4, .ds-label, .ds-section-title') || t.closest('h2, h3, h4'));
  const regionOf = (t) => (t.matches('summary') ? t.parentElement : document.getElementById(t.getAttribute('aria-controls') || '') || t.closest('.ds-collapse'));
  for (const inner of folds) {
    for (const outer of folds) {
      if (outer === inner) continue;
      const region = regionOf(outer);
      if (!region || (region.contains(outer) && !outer.matches('summary')) || !vis(outer)) continue;
      if (region.contains(inner) && region !== regionOf(inner)) { say('fold-in-fold', `${name(inner)} folds inside ${name(outer)}: make it a plain label`); break; }
    }
  }

  // card-gap: 20px between cards one above another, 32px from the page opening to the first card.
  // B494 (cycle 36): where a card's column steps aside (display: contents) so the cards of two columns are ordered as one
  // list by CSS `order` (Home's stacked order, B442), the card above it on screen is the one measured, not its neighbour
  // in the page's source, which may be drawn far below.
  const flowSiblings = (el) => {
    let box = el.parentElement;
    while (box && box !== top && getComputedStyle(box).display === 'contents') box = box.parentElement;
    const out = [];
    const walk = (p) => { for (const c of p.children) { if (getComputedStyle(c).display === 'contents') walk(c); else out.push(c); } };
    if (box) walk(box);
    return out;
  };
  const visualPrev = (card) => {
    const b = card.getBoundingClientRect();
    let best = null; let bestBottom = -Infinity;
    for (const x of flowSiblings(card)) {
      if (x === card || !vis(x)) continue;
      const r = x.getBoundingClientRect();
      if (r.bottom > b.top + 1 || !near(r.left, b.left, 1)) continue;
      if (r.bottom > bestBottom) { best = x; bestBottom = r.bottom; }
    }
    return best;
  };
  for (const card of top.querySelectorAll('.ds-card')) {
    if (!vis(card)) continue;
    let prev = card.previousElementSibling;
    while (prev && !vis(prev)) prev = prev.previousElementSibling;
    if (card.parentElement && getComputedStyle(card.parentElement).display === 'contents') prev = visualPrev(card);
    if (!prev) continue;
    const a = prev.getBoundingClientRect();
    const b = card.getBoundingClientRect();
    if (b.top < a.bottom - 1 || !near(a.left, b.left, 1)) continue;
    const gap = b.top - a.bottom;
    if (prev.matches('.ds-card') && !near(gap, 20, 1)) say('card-gap', `${Math.round(gap)}px between ${name(prev).slice(0, 20)} and ${name(card).slice(0, 20)}, not 20`);
    if (prev.matches('.ds-open') && !near(gap, 32, 1)) say('card-gap', `${Math.round(gap)}px from the page opening to the first card, not 32`);
  }

  // empty-box: an outlined box with nothing in it and no role.
  const MARKS = '.ds-important-mark, .ds-mark-space, .ds-check-box, [role=checkbox], [role=switch], [role=radio], [role=progressbar], [role=img], [role=separator], [role=gridcell], button, a, input, select, textarea, label, .ds-switch, .ds-dot, [class*="-dot"], [class*="swatch"], [class*="ring"], [class*="orb"], [class*="logweek"], [class*="rate-"], [class*="week-sq"], [class*="skel"], [aria-label], [title]';
  for (const el of document.body.querySelectorAll('div, span, i, b, section, p')) {
    if (el.textContent.trim() || el.querySelector('svg, img, canvas, video, input, textarea, select, button, a, [role]') || el.closest(MARKS) || el.closest('svg')) continue;
    const st = getComputedStyle(el);
    const ring = ['Top', 'Right', 'Bottom', 'Left'].every((s) => parseFloat(st[`border${s}Width`]) > 0 && st[`border${s}Style`] !== 'none' && !clear(st[`border${s}Color`])) || /0px 0px 0px [\d.]+px/.test(st.boxShadow) && !/none/.test(st.boxShadow);
    if (!ring || /mask|url\(/.test(st.maskImage || '') || /url\(/.test(st.backgroundImage)) continue;
    const b = el.getBoundingClientRect();
    if (b.width < 8 || b.height < 8 || !seen(el)) continue;
    // A small square mark beside its row's words (a plan step's circle, a status box) says something by where it is.
    const square = Math.abs(b.width - b.height) <= 2 && b.width <= 28;
    if (square && el.parentElement && (el.parentElement.innerText || '').trim()) continue;
    // A box drawn for a field that sits beside it (the code's six squares over their one input) is that field's.
    if (el.parentElement?.parentElement?.querySelector(':scope > input, :scope > textarea')) continue;
    say('empty-box', `an empty outlined box, ${Math.round(b.width)} by ${Math.round(b.height)}px at ${Math.round(b.left)}, ${Math.round(b.top)} (${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0] || 'no class'})`);
  }

  // overlap: nothing drawn over the header's crosshair.
  const cross = [...document.querySelectorAll('.ds-mbtn, .hdr-menu')].find(seen);
  if (cross) {
    const r = cross.getBoundingClientRect();
    const bits = cross.querySelector('svg, .ds-bold-cross, .ds-x')?.getBoundingClientRect() || r;
    // What of a box is drawn: its box cut to every box round it that clips (a sheet that scrolls, overflow hidden), up to
    // a fixed layer, which its ancestors above don't clip (B526, cycle 38: Book a call's "Show more times" scrolled out
    // of view inside its phone sheet lay under the crosshair only as a box, and was never drawn there).
    const drawnBox = (el) => {
      let { left, top, right, bottom } = el.getBoundingClientRect();
      for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
        if (getComputedStyle(el).position === 'fixed' && p === el.parentElement) break;
        const st = getComputedStyle(p);
        if (st.overflowX !== 'visible' || st.overflowY !== 'visible') {
          const c = p.getBoundingClientRect();
          if (st.overflowX !== 'visible') { left = Math.max(left, c.left); right = Math.min(right, c.right); }
          if (st.overflowY !== 'visible') { top = Math.max(top, c.top); bottom = Math.min(bottom, c.bottom); }
        }
        if (st.position === 'fixed') break;
      }
      return { left, top, right, bottom, width: right - left, height: bottom - top };
    };
    for (const el of document.body.querySelectorAll('button, a, [role=button], svg, img')) {
      if (el === cross || cross.contains(el) || el.contains(cross) || !seen(el) || el.closest('.ds-pmenu')) continue;
      const b = drawnBox(el);
      if (b.width <= 0 || b.height <= 0) continue;
      if (b.left < bits.right - 1 && b.right > bits.left + 1 && b.top < bits.bottom - 1 && b.bottom > bits.top + 1) {
        const st = getComputedStyle(el);
        if (Number(st.opacity) < 0.05) continue;
        // Stacking (Polish 1, Stage C): a row scrolled under the sticky header, or under a full-screen panel that also
        // covers the crosshair, sits below the crosshair and its header's background, so it isn't drawn over it. At the
        // middle of the two boxes' overlap: the crosshair nearer the eye, with an opaque part between them.
        const x = (Math.max(b.left, bits.left) + Math.min(b.right, bits.right)) / 2;
        const y = (Math.max(b.top, bits.top) + Math.min(b.bottom, bits.bottom)) / 2;
        const stack = document.elementsFromPoint(x, y);
        const at = (fn) => stack.findIndex(fn);
        const crossAt = at((k) => k === cross || cross.contains(k));
        const elAt = at((k) => k === el || el.contains(k));
        // Underneath and hidden: something opaque lies between the two (the header's own background).
        const opaque = (k) => { const m = getComputedStyle(k).backgroundColor.match(/[\d.]+/g); return m && (m.length < 4 || Number(m[3]) > 0.9); };
        if (crossAt >= 0 && elAt >= 0 && crossAt < elAt && stack.slice(crossAt, elAt).some((k) => !k.contains(el) && opaque(k))) continue;
        // Over it but on a full-screen layer that hides it (the search panel on a phone, its × where the crosshair was):
        // something opaque that isn't the crosshair's lies between them, so the crosshair isn't seen at all.
        if (crossAt >= 0 && elAt >= 0 && elAt < crossAt && stack.slice(elAt + 1, crossAt).some((k) => !k.contains(cross) && opaque(k))) continue;
        say('overlap', `${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).split(' ')[0]} ${name(el)} is drawn over the menu's crosshair`);
      }
    }
  }

  // mission: on a phone header, the box fills the row from the crosshair to the right margin, 40px high. On a laptop
  // (walk item 5, Tim, 27 Nov, option C) there is no box: the Mission is one 13px line straight under the page title
  // (MissionLine), "My Mission" grey then the Mission, one line ending in "…", a hairline under it, 24px to what follows.
  const mbox = [...document.querySelectorAll('.hdr-frame .hdr-mbox')].find(seen);
  if (mbox && W >= 1024) say('mission', 'a My Mission box is drawn in the laptop header (the Mission is a line under the title on Home and Dashboard)');
  for (const ml of document.querySelectorAll('.ds-mline')) {
    if (!seen(ml)) continue;
    if (W < 1024) { say('mission', 'the laptop\'s Mission line shows under 1024px (the phone header box is the Mission there)'); continue; }
    const st = getComputedStyle(ml);
    const b = ml.getBoundingClientRect();
    const prev = ml.previousElementSibling;
    if (!prev || !prev.matches('.ds-open-title, h1')) say('mission', 'the Mission line is not straight under the page title');
    if (scale === 1 && !near(parseFloat(st.fontSize), 13, 0.3)) say('mission', `the Mission line is ${parseFloat(st.fontSize)}px, not 13`);
    const v = ml.querySelector('.ds-mline-v');
    if (v && lines(v, parseFloat(st.fontSize)) > 1) say('mission', 'the Mission line wraps (one line ending in "…")');
    if (v && v.scrollWidth > v.clientWidth + 1 && getComputedStyle(v).textOverflow !== 'ellipsis') say('mission', 'a long Mission is cut without "…"');
    const k = ml.querySelector('.ds-mline-k');
    if (k && v && !ml.matches('.ds-mline--none') && getComputedStyle(k).color === getComputedStyle(v).color) say('mission', '"My Mission" and the Mission are the same colour (grey, then the text colour)');
    if (!(parseFloat(st.borderBottomWidth) > 0) || clear(st.borderBottomColor)) say('mission', 'the Mission line has no hairline under it');
    const next = ml.nextElementSibling;
    if (next && seen(next)) {
      const gap = next.getBoundingClientRect().top - b.bottom;
      if (!near(gap, 24, 1)) say('mission', `${Math.round(gap)}px from the Mission line's hairline to ${name(next).slice(0, 20)}, not 24`);
    }
  }
  // ---- Follow-up 7, part 5 (Tim, 3 Dec, 15:00; replaces walk item 33's full row) ----
  // In the phone header My Mission hugs its words: the label, the Mission, then its padding, with no empty space
  // inside the box; left-aligned after the crosshair; at least 24px clear of the search glass (or the header's right
  // margin), growing up to there and then ending in "…" on one line; 40px high; the full Mission in its title.
  if (mbox && W < 1024) {
    const b = mbox.getBoundingClientRect();
    const head = mbox.closest('.hdr-frame');
    const hb = head.getBoundingClientRect();
    const hs = getComputedStyle(head);
    const ms = getComputedStyle(mbox);
    const right = hb.right - parseFloat(hs.paddingRight);
    const menuBtn = [...head.querySelectorAll('.ds-mbtn')].find(seen);
    if (!near(b.height, 40, 0.5)) say('mission', `My Mission is ${Math.round(b.height)}px high in the phone header, not 40`);
    const glass = [...head.querySelectorAll('.ds-glass-btn')].find(seen);
    const end = glass ? glass.getBoundingClientRect().left - 24 : right;
    if (b.right > end + 1) say('mission', `My Mission comes ${Math.round(b.right - end)}px too close to ${glass ? 'the search glass (24px clear)' : "the header's right margin"}`);
    if (menuBtn && b.left - menuBtn.getBoundingClientRect().right > 24) say('mission', `My Mission starts ${Math.round(b.left - menuBtn.getBoundingClientRect().right)}px after the crosshair`);
    const v = mbox.querySelector('b');
    if (v) {
      const vb = v.getBoundingClientRect();
      const cut = v.scrollWidth > v.clientWidth + 1;
      const inner = b.right - parseFloat(ms.paddingRight) - parseFloat(ms.borderRightWidth);
      // Hugging: the Mission's words end at the box's padding, and the words' own box is no wider than its words.
      if (inner - vb.right > 1.5 || vb.width > v.scrollWidth + 1.5) say('mission', `My Mission is ${Math.round(Math.max(inner - vb.right, vb.width - v.scrollWidth))}px wider than its words (it hugs them)`);
      if (cut && getComputedStyle(v).textOverflow !== 'ellipsis') say('mission', 'a long Mission in the phone header is cut without "…"');
      if (cut && b.right < end - 1) say('mission', `a long Mission ends in "…" ${Math.round(end - b.right)}px before the room it has`);
      if (lines(v, parseFloat(getComputedStyle(v).fontSize)) > 1) say('mission', 'the Mission in the phone header wraps (one line ending in "…")');
      if (!mbox.matches('.hdr-mbox--none') && !mbox.getAttribute('aria-busy') && (mbox.getAttribute('title') || '') !== (v.textContent || '')) say('mission', 'My Mission has no title with the full Mission for hover');
    }
  }


  // ------------------------------------------------------------------ Tim's walk of Stage B (26 Nov)

  // who-line: a page line saying who can see the page in words (the eye says it).
  for (const el of top.querySelectorAll('.ds-open-line, .ds-page-line, .ds-tool-hint')) {
    if (!vis(el)) continue;
    // Widened (FX7, 26 Nov): "who can read it", "sees the same …" and "shared with …" say it too.
    const w = words(el);
    if (/\b(only you|you and [A-Z][\w’']*|your (coach|team)) can (see|read)\b/i.test(w)
      || /\bwho can (see|read)\b/i.test(w)
      || /\b(sees?|see) the same\b/i.test(w)
      || /\bshared with\b/i.test(w)) say('who-line', `${name(el)} says who can see it in words (the eye says it)`);
  }

  // label-wrap: a section label on one line.
  if (scale === 1) {
    for (const el of top.querySelectorAll('.ds-label, .ds-section-title, .ds-open-label, .cc-fold-title, .ds-card-head > h2, .ds-card-head > h3')) {
      if (!vis(el) || el.closest('.ds-li, .ds-rows')) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (lines(el, fs) > 1) say('label-wrap', `the label ${name(el)} wraps onto ${lines(el, fs)} lines`);
    }
  }

  // switch: equal parts where they fit; sized to its parts while it shares its row.
  for (const seg of top.querySelectorAll('.ds-seg')) {
    if (!vis(seg) || seg.matches('.ds-seg-measure')) continue;
    const parts = [...seg.querySelectorAll(':scope > button, :scope > [role=radio]')].filter(vis);
    if (parts.length < 2) continue;
    const ws = parts.map((b) => b.getBoundingClientRect().width);
    const natural = parts.map((b) => {
      const st = getComputedStyle(b);
      const r = document.createRange();
      r.selectNodeContents(b);
      return r.getBoundingClientRect().width + parseFloat(st.paddingLeft) + parseFloat(st.paddingRight);
    });
    const sb = seg.getBoundingClientRect();
    const host = seg.parentElement.getBoundingClientRect();
    const frame = sb.width - ws.reduce((a, b) => a + b, 0);
    // Equal parts fit when the switch plus the room its line leaves free could hold the widest part each time; a row
    // crowded below that keeps the parts' own widths (one line wins).
    const even = Math.max(...natural) * parts.length + frame;
    // Its holder: the switch with the wrappers it sits alone in (InlineChoice's .ds-choice and .ds-inline, a page's own).
    let holder = seg;
    while (holder.parentElement && holder.parentElement !== top && [...holder.parentElement.children].filter((k) => vis(k) && getComputedStyle(k).position !== 'absolute').length === 1) holder = holder.parentElement;
    const row = holder.parentElement;
    const hb = holder.getBoundingClientRect();
    const sameLine = [...row.children].filter((k) => vis(k) && (() => { const b = k.getBoundingClientRect(); return b.top < hb.bottom - 1 && b.bottom > hb.top + 1; })());
    const rs = getComputedStyle(row);
    const gapX = parseFloat(rs.columnGap) || 0;
    const used = sameLine.reduce((a, k) => a + k.getBoundingClientRect().width, 0) + gapX * Math.max(0, sameLine.length - 1);
    const free = row.getBoundingClientRect().width - (parseFloat(rs.paddingLeft) || 0) - (parseFloat(rs.paddingRight) || 0) - used;
    const fits = even <= sb.width + Math.max(0, free) + 1 && even <= host.width + 1;
    if (fits && Math.max(...ws) - Math.min(...ws) > 1.5) say('switch', `the joined switch ${name(seg).slice(0, 28)} has unequal parts (${ws.map((w) => Math.round(w)).join(' and ')}px)`);
    const own = Math.max(...natural) * parts.length + frame;
    if (sb.width > own + 4) {
      const mid = sb.top + sb.height / 2;
      const sharing = [...top.querySelectorAll('a, button, [role=tab], input, select, .ds-dd')].some((el) => !seg.contains(el) && !el.contains(seg) && vis(el) && (() => { const b = el.getBoundingClientRect(); return b.top < mid && b.bottom > mid && b.width > 0; })());
      if (sharing) say('switch', `the joined switch ${name(seg).slice(0, 28)} is ${Math.round(sb.width)}px wide, stretched past its parts (${Math.round(own)}px), in a row it shares`);
    }
  }

  // tap: links and folds keep a 44px tap area (their box, or an invisible ::after or ::before laid over it).
  if (scale === 1) {
    const reach = (el) => {
      let h = el.getBoundingClientRect().height;
      for (const pseudo of ['::after', '::before']) {
        const ps = getComputedStyle(el, pseudo);
        if (ps.content && ps.content !== 'none' && ps.position === 'absolute' && ps.display !== 'none') h = Math.max(h, parseFloat(ps.height) || 0);
      }
      return h;
    };
    for (const el of top.querySelectorAll('a[href], button, [role=button], summary')) {
      if (!vis(el) || el.matches(OWN) || el.closest(`${ROWS}, ${CAL_TILES}, .ds-seg, .ds-choices, .ds-rows, [role=tablist], [role=grid], .ds-cal, svg, .ds-chart`)) continue;
      const st = getComputedStyle(el);
      if (drawn(st) && el.matches(CTRL)) continue; // a boxed control: the short rule measures it
      const host = el.parentElement;
      if (host && /^(P|LI|SPAN|SMALL)$/.test(host.tagName) && (host.innerText || '').trim().length > (el.innerText || '').trim().length + 12) continue; // inside a sentence
      const h = reach(el);
      if (h < 44 - 0.5) say('tap', `the ${el.getAttribute('aria-expanded') != null ? 'fold' : 'link'} ${name(el)} has a ${Math.round(h)}px tap area (44px)`);
    }
  }

  // tap44 (fix list 2, item l; Tim, 1 Dec): everything that can be tapped or clicked has a hit area at least 44 by 44, at
  // every width: its own box, or an invisible ::after or ::before laid over it (the reference's look kept). A link
  // inside a sentence is left out, as WCAG leaves it out; so are chart marks, which have their own read-out.
  if (scale === 1) {
    // The hit area: its own box joined with an invisible ::after or ::before laid over it (where that sits, read from
    // its offsets), or the label holding it.
    const hit = (el) => {
      const b = el.getBoundingClientRect();
      let r = { l: b.left, t: b.top, r: b.right, b: b.bottom };
      const join = (x) => { r = { l: Math.min(r.l, x.l), t: Math.min(r.t, x.t), r: Math.max(r.r, x.r), b: Math.max(r.b, x.b) }; };
      for (const pseudo of ['::after', '::before']) {
        const ps = getComputedStyle(el, pseudo);
        if (!ps.content || ps.content === 'none' || ps.display === 'none' || ps.position !== 'absolute') continue;
        const pw = parseFloat(ps.width) || 0; const ph = parseFloat(ps.height) || 0;
        // An absolute ::after is placed from its element when that is positioned, else from the nearest positioned
        // ancestor (a fold's button whose ::after covers its whole heading row).
        const base = getComputedStyle(el).position !== 'static' ? b : el.offsetParent?.getBoundingClientRect();
        if (!base) continue;
        const px = (v) => (/px$/.test(v) ? parseFloat(v) : null);
        const left = px(ps.left) ?? (px(ps.right) != null ? base.width - px(ps.right) - pw : 0);
        const topv = px(ps.top) ?? (px(ps.bottom) != null ? base.height - px(ps.bottom) - ph : 0);
        const tx = /matrix\(([^)]+)\)/.exec(ps.transform || '');
        const [dx, dy] = tx ? tx[1].split(',').slice(4).map(Number) : [0, 0];
        join({ l: base.left + left + dx, t: base.top + topv + dy, r: base.left + left + dx + pw, b: base.top + topv + dy + ph });
      }
      // A switch or tick box whose whole row is its label is tapped through that label; a button inside a label (a
      // drop-down under its words) is tapped only where it is (the UI tester: a 40px drop-down passed on its label).
      const label = el.matches('[role=switch], [role=checkbox], [role=radio], input') ? el.closest('label') : null;
      if (label && label !== el) { const lb = label.getBoundingClientRect(); join({ l: lb.left, t: lb.top, r: lb.right, b: lb.bottom }); }
      return r;
    };
    const TAPS = 'a[href], button, [role=button], [role=radio]:not(input), [role=tab], [role=switch], [role=checkbox]:not(input), [role=option], summary, select';
    for (const el of top.querySelectorAll(TAPS)) {
      if (!vis(el) || el.disabled || el.closest('svg, .ds-chart, [class*="-chart"], .ds-sr')) continue;
      // A calendar event is drawn at its own time's height (a 15-minute call is 22px on the week's grid), as Google
      // Calendar draws it, so its height is its meaning, as a chart mark's is (coach rule 27, the calendar's tiles are
      // events, not controls). Its width is still checked, by hitting it too, so side-by-side events each keep 44px; every
      // event is also a 44px row in the day's list and the Schedule, and reached by keyboard (Tim, 3 Dec, Part 4).
      const calEvent = el.matches(CAL_TILES);
      const host = el.parentElement;
      if (host && /^(P|LI|SPAN|SMALL|DD|TD)$/.test(host.tagName) && (host.innerText || '').trim().length > (el.innerText || '').trim().length + 12) continue; // inside a sentence
      const r = hit(el);
      const label = el.matches('[role=switch], [role=checkbox], [role=radio], input') ? el.closest('label') : null;
      let w = r.r - r.l; let h = r.b - r.t;
      // Measured by hitting it too: the hit area answers to it at the middle of each side, unless something tappable of
      // its own owns that spot (a neighbour) or it is off the screen.
      if (w >= 44 - 0.5 && (h >= 44 - 0.5 || calEvent)) {
        const b = el.getBoundingClientRect();
        const cx = (r.l + r.r) / 2; const cy = (r.t + r.b) / 2;
        const mine = (n) => n && (n === el || el.contains(n) || (label && label.contains(n)));
        for (const [x, y, axis] of [[cx, r.t + 1.5, 'h'], [cx, r.b - 1.5, 'h'], [r.l + 1.5, cy, 'w'], [r.r - 1.5, cy, 'w']]) {
          if (x < 0 || y < 0 || x >= W || y >= window.innerHeight) continue;
          const at = document.elementFromPoint(x, y);
          if (!at || mine(at)) continue;
          const other = at.closest(TAPS);
          // (Side-by-side calendar events are the exception: each needs 44px of its own, never a neighbour's.)
          if (other && !other.contains(el) && !(calEvent && other.matches(CAL_TILES))) continue;
          if (axis === 'h') { if (!calEvent) h = Math.min(h, b.height); } else w = Math.min(w, b.width);
        }
      }
      if (calEvent) h = Math.max(h, 44);
      if (w < 44 - 0.5 || h < 44 - 0.5) say('tap44', `${name(el)} (${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/)[0]}` : ''}) has a ${Math.round(w)} by ${Math.round(h)}px tap area (44 by 44)`);
    }
    // The phone header's My Mission box (fix list 6, item 4; Tim, 3 Dec): drawn 40px, its hit area at least 44px high
    // through its invisible ::after, and no hit area in the header reaching into another's (the crosshair's, Search's).
    for (const box of document.querySelectorAll('.hdr-mbox')) {
      if (!vis(box)) continue;
      const r = hit(box);
      if (r.b - r.t < 44 - 0.5) say('tap44', `My Mission in the header has a ${Math.round(r.b - r.t)}px high tap area (44)`);
      const head = box.parentElement;
      for (const other of head ? head.querySelectorAll(TAPS) : []) {
        if (other === box || box.contains(other) || !vis(other)) continue;
        const o = hit(other);
        const x = Math.min(r.r, o.r) - Math.max(r.l, o.l);
        const y = Math.min(r.b, o.b) - Math.max(r.t, o.t);
        if (x > 0.5 && y > 0.5) say('tap44', `My Mission's tap area in the header overlaps ${name(other)}'s by ${Math.round(x)} by ${Math.round(y)}px`);
      }
    }
  }

  // bare-zero in a row: a row's value reading a bare 0, 0%, £0 or £0/month.
  for (const el of top.querySelectorAll('.ds-li-value, .fin-row-value, .cc-row-value')) {
    if (!vis(el)) continue;
    const v = words(el);
    if (/^[£$€]?\s*0+(?:[.,]0+)?\s*%?(?:\s*\/\s*\w+)?$/.test(v)) say('bare-zero', `a row's value reads a bare "${v}" (say it in words)`);
  }

  // breathe: Breathe never sits on something to press in a fixed bar at the foot.
  const orb = [...document.querySelectorAll('.ds-orb--fixed .ds-breathe')].find(seen);
  if (orb) {
    const ob = orb.getBoundingClientRect();
    const fixedAncestor = (el) => { for (let p = el; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).position === 'fixed') return p; return null; };
    for (const el of document.body.querySelectorAll('button, a[href], input, textarea, select, [role=button]')) {
      if (orb.contains(el) || el.closest('.ds-orb') || !seen(el)) continue;
      const bar = fixedAncestor(el);
      if (!bar) continue;
      const b = el.getBoundingClientRect();
      if (!(b.left < ob.right - 1 && b.right > ob.left + 1 && b.top < ob.bottom - 1 && b.bottom > ob.top + 1)) continue;
      // Stacking (FX8, 26 Nov), as `overlap` reads it: at the middle of the two boxes' overlap, Breathe is drawn over the
      // control only when it is nearer the eye. A side panel or dialog drawn over Breathe (its own foot's "Done"
      // included) hides Breathe there, so Breathe isn't drawn over anything of it.
      const x = (Math.max(b.left, ob.left) + Math.min(b.right, ob.right)) / 2;
      const y = (Math.max(b.top, ob.top) + Math.min(b.bottom, ob.bottom)) / 2;
      const stack = document.elementsFromPoint(x, y);
      const orbAt = stack.findIndex((k) => k === orb || orb.contains(k) || Boolean(k.closest?.('.ds-orb')));
      const elAt = stack.findIndex((k) => k === el || el.contains(k));
      if (orbAt < 0 || (elAt >= 0 && elAt < orbAt)) continue;
      say('breathe', `Breathe is drawn over ${name(el)} in a fixed bar`);
    }
  }

  // breathe-room (B556, NEXT.md 11 Dec 04:22; the 8 Dec rule: the round button never covers content at any scroll
  // position): scrolled to the very bottom, the page's last content (the lowest thing in the frame's own flow with words,
  // a control, a picture or a drawn edge or fill, as far as no ancestor clips it) ends above the button's band, so
  // nothing is left under the band for good. Read from the document's height, so it holds at any scroll position.
  const bandEl = orb?.closest('.ds-orb')?.querySelector('.ds-orb-band');
  const roomMain = document.querySelector('.ds-frame-main');
  if (orb && bandEl && seen(bandEl) && roomMain) {
    const sc = document.scrollingElement || document.documentElement;
    const bandFromFoot = innerHeight - bandEl.getBoundingClientRect().top;
    const floor = Math.max(sc.scrollHeight, innerHeight) - bandFromFoot;
    const inLayer = (el) => { for (let k = el; k && k !== roomMain; k = k.parentElement) { const pos = getComputedStyle(k).position; if (pos === 'fixed' || pos === 'sticky') return true; } return false; };
    let worst = null; let worstBottom = floor + 0.5;
    for (const el of roomMain.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width <= 2 || r.height <= 2 || r.bottom + scrollY <= worstBottom) continue;
      if (el.closest('.ds-orb, [role="dialog"], .ds-toast-region, .ds-modal')) continue;
      const st = getComputedStyle(el);
      if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0) continue;
      const own = [...el.childNodes].some((k) => k.nodeType === 3 && k.textContent.trim());
      const drawn = parseFloat(st.borderBottomWidth) > 0 || !clear(st.backgroundColor);
      if (!own && !drawn && !el.matches('button, a[href], input, textarea, select, [role="button"], img, svg, canvas')) continue;
      if (inLayer(el)) continue;
      let bottom = r.bottom; let top = r.top;
      for (let a = el.parentElement; a && a !== roomMain; a = a.parentElement) {
        const as = getComputedStyle(a);
        if (/hidden|clip|auto|scroll/.test(`${as.overflowY}${as.overflow}`)) { const ar = a.getBoundingClientRect(); bottom = Math.min(bottom, ar.bottom); top = Math.max(top, ar.top); }
      }
      if (bottom - top <= 2 || bottom + scrollY <= worstBottom) continue;
      worst = el; worstBottom = bottom + scrollY;
    }
    if (worst) say('breathe-room', `scrolled to the bottom, ${name(worst)} ends ${Math.round(worstBottom - floor)}px under the top of the Breathe button's band, so it never scrolls clear of it`);
  }

  // breathe, the button itself (Tim, 26 Nov, decisions part 12; NEXT-BREATHE.md, option D): a 48px round button with no
  // word and no coral, under 1024px only (on a laptop Breathe is the menu's plain item and nothing floats over the
  // page), and never on the Breathe page.
  const breathePath = (route || location.pathname || '').split(/[?#]/)[0].replace(/\/$/, '');
  for (const fb of [...document.querySelectorAll('.ds-orb--fixed .ds-breathe')].filter(seen)) {
    const r = fb.getBoundingClientRect();
    const s = getComputedStyle(fb);
    if (W >= 1024) say('breathe', 'the Breathe button floats over the page on a laptop (Breathe is the menu’s item there)');
    if (breathePath === '/breathe') say('breathe', 'the Breathe button shows on the Breathe page');
    if (Math.abs(r.width - 48) > 0.5 || Math.abs(r.height - 48) > 0.5 || parseFloat(s.borderTopLeftRadius) < 23.5) say('breathe', `the Breathe button is ${Math.round(r.width)} by ${Math.round(r.height)}px and not round (a 48px circle)`);
    // Its band (NEXT.md 8 Dec 17:22, 19:24 §2.1): the page's colour across the screen's whole width behind the button,
    // so nothing scrolls under it. Missing, too narrow or not reaching over the button, the page shows under it.
    const band = fb.closest('.ds-orb')?.querySelector('.ds-orb-band');
    const bb = band && seen(band) ? band.getBoundingClientRect() : null;
    if (!bb || bb.left > 0.5 || bb.right < W - 0.5 || bb.top > r.top + 0.5 || bb.bottom < r.bottom - 0.5) say('breathe', 'the Breathe button has no band of the page’s colour across the foot, so the page shows under it');
    if ((fb.innerText || '').trim()) say('breathe', `the Breathe button has words ("${fb.innerText.trim().slice(0, 20)}"; its name is read out, never shown)`);
    const marks = [s.borderTopColor, s.backgroundColor, s.color, ...(s.boxShadow.match(/rgba?\([^)]*\)/g) || []), ...[...fb.querySelectorAll('svg, svg *')].flatMap((k) => { const ks = getComputedStyle(k); return [ks.stroke, ks.fill]; })];
    if (marks.some((c) => /^rgb/.test(c) && isCoral(c))) say('breathe', 'the Breathe button uses coral (coral is for mistakes only)');
  }

  // year: a date this year never shows its year (writing rule 28).
  const yearNow = new Date().getFullYear();
  const MONTHS = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
  const dated = new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)? ${MONTHS},? ${yearNow}\\b|\\b${MONTHS} \\d{1,2},? ${yearNow}\\b`, 'i');
  const seenYear = new Set();
  for (const el of top.querySelectorAll('body *')) {
    const own = textNodesOf(el).map((n) => n.textContent.trim()).join(' ');
    if (!own || el.closest('svg, script, style, input, textarea, [contenteditable], .ds-legal, [data-year]') || !vis(el)) continue;
    const m = own.match(dated);
    if (m && !seenYear.has(m[0])) { seenYear.add(m[0]); say('year', `"${m[0]}" shows this year's date with its year`); }
  }

  // focus: a tool runs in focus mode, with no menu, header, My Mission or Breathe.
  const path = (route || '').split(/[?#]/)[0].replace(/\/$/, '') || null;
  // The tools' addresses (inside the function: the page receives it as text, so nothing outside travels with it).
  const TOOL_ROUTES = tools || ['/daily-journal', '/daily-plan', '/plan-meeting', '/pressure-plan', '/time-audit', '/pre-mortem', '/give-difficult-feedback', '/give-difficult-feedback/questions', '/breathe', '/sleep-wind-down'];
  // A client still being prepared sees the preparing page at a tool's address (walk item 15): no tool, so no focus mode.
  // A tool on a plan someone isn't on shows its locked page there (PlanGate, data-locked; paid plans): no tool, so no focus mode.
  if (path && TOOL_ROUTES.includes(path) && !document.querySelector('[data-preparing], [data-locked]')) {
    const shown = ['.ds-frame-side .ds-mi', '.ds-mbtn', '.hdr-mbox', '.ds-orb--fixed .ds-breathe'].filter((sel) => [...document.querySelectorAll(sel)].some(seen));
    if (shown.length) say('focus', `the tool at ${path} isn't in focus mode: ${shown.join(', ')} show${shown.length === 1 ? 's' : ''}`);
  }

  // focus, on any address: while the frame is in focus mode nothing but the tool shows (F1).
  if (document.querySelector('.ds-frame-root--focus')) {
    const extra = ['.ds-frame-side .ds-mi', '.ds-frame-phead .ds-mbtn', '.hdr-mbox', '.cc-header--frame .cc-search', '.cc-glass-btn', '.cc-callbar'].filter((sel) => [...document.querySelectorAll(sel)].some(seen));
    if (extra.length) say('focus', `focus mode shows more than the tool: ${extra.join(', ')}`);
  }

  // title-wrap: a page title on two lines that would fit its column on one (F12).
  for (const t of top.querySelectorAll('.ds-open-title, .ds-page-title')) {
    if (!vis(t) || t.closest('[role=dialog]')) continue;
    const st = getComputedStyle(t);
    const lh = parseFloat(st.lineHeight) || parseFloat(st.fontSize) * 1.2;
    const textH = t.getBoundingClientRect().height - parseFloat(st.paddingTop) - parseFloat(st.paddingBottom);
    if (textH < lh * 1.5) continue;
    // The title as drawn on one line, its eye or ⓘ beside it included: a copy beside it with nothing to wrap.
    const probe = t.cloneNode(true);
    probe.removeAttribute('id');
    Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'nowrap', width: 'max-content', maxWidth: 'none', paddingLeft: '0px', paddingRight: '0px', left: '0px', top: '0px' });
    t.parentElement.appendChild(probe);
    const one = probe.getBoundingClientRect().width;
    probe.remove();
    const column = t.getBoundingClientRect().width - parseFloat(st.paddingLeft);
    if (one <= column - 1) say('title-wrap', `the title ${name(t)} wraps onto two lines though it fits its ${Math.round(column)}px column on one (${Math.round(one)}px)`);
  }

  // edge: the page opening starts on the frame's left edge (F15).
  const frameMain = document.querySelector('.ds-frame-main');
  if (frameMain && !document.querySelector('.ds-frame-root--focus')) {
    const fm = frameMain.getBoundingClientRect();
    const want = W < 1024 ? fm.left + 20 : fm.left + parseFloat(getComputedStyle(frameMain).paddingLeft);
    const open = [...frameMain.querySelectorAll('.ds-open')].find((o) => vis(o) && !o.closest('[role=dialog], .ds-card'));
    if (open && Math.abs(open.getBoundingClientRect().left - want) > 1) say('edge', `the page opening starts at ${Math.round(open.getBoundingClientRect().left)}px, not on the frame's edge at ${Math.round(want)}px`);
  }

  // progress: a tool's progress line shows a short filled start from step 1 (P15).
  for (const fill of document.querySelectorAll('.ds-tool-prog > i, .ds-guide-pct-track > span')) {
    const track = fill.parentElement;
    if (!seen(track)) continue;
    const tw = track.getBoundingClientRect().width;
    // Any short start passes: the 8% floor went in cycle 8 (C7-T14, NEXT.md 8 Dec 17:22 §3.9), so a long tool's line
    // moves on from the first screen; an empty line on a step still fails.
    if (tw > 0 && fill.getBoundingClientRect().width < 1) say('progress', `the progress line is ${Math.round(fill.getBoundingClientRect().width)}px of ${Math.round(tw)}px filled (step 1 shows a short filled start)`);
  }

  // add: "+ Add" in a card's head is the square (walk item 4, Tim, 27 Nov, option B): 32 by 32, the soft surface grey with
  // no outline, 8px corners, a 16px plus, centred on the card label's line at the head's right end, a 44px tap area, and
  // named by what it adds ("Add a to-do"). An add in a card's head drawn as the words "+ Add" fails.
  for (const head of top.querySelectorAll('.ds-card-head')) {
    if (!vis(head)) continue;
    const label = head.querySelector(':scope > .ds-label, :scope > h2, :scope > h3, :scope > .ds-card-head-l .ds-label');
    for (const old of head.querySelectorAll('.ds-addrow')) {
      if (vis(old) && words(old) === 'Add') say('add', `"+ Add" in the head of ${name(label || head)} is drawn as words, not the square`);
    }
    for (const sq of head.querySelectorAll('.ds-addsq')) {
      if (!vis(sq)) continue;
      const st = getComputedStyle(sq);
      const b = sq.getBoundingClientRect();
      const who = `the "+ Add" square of ${name(label || head)}`;
      if (!near(b.width, 32, 0.5) || !near(b.height, 32, 0.5)) say('add', `${who} is ${Math.round(b.width)} by ${Math.round(b.height)}px, not 32 by 32`);
      if (!near(parseFloat(st.borderTopLeftRadius) || 0, 8, 0.5)) say('add', `${who} has ${parseFloat(st.borderTopLeftRadius) || 0}px corners, not 8`);
      if (parseFloat(st.borderTopWidth) > 0 && st.borderTopStyle !== 'none' && !clear(st.borderTopColor)) say('add', `${who} has an outline`);
      if (clear(st.backgroundColor)) say('add', `${who} has no fill`);
      const plus = sq.querySelector('.ds-addsq-plus')?.getBoundingClientRect();
      if (plus && !near(plus.width, 16, 0.5)) say('add', `${who}'s plus is ${Math.round(plus.width)}px, not 16`);
      const lab = (sq.getAttribute('aria-label') || '').trim();
      if (!/^Add \S/.test(lab) || lab === 'Add') say('add', `${who} isn't named by what it adds ("${lab}")`);
      let tap = Math.min(b.width, b.height);
      const ps = getComputedStyle(sq, '::after');
      if (ps.content && ps.content !== 'none' && ps.position === 'absolute') tap = Math.max(tap, Math.min(parseFloat(ps.width) || 0, parseFloat(ps.height) || 0));
      if (tap < 44 - 0.5) say('add', `${who} has a ${Math.round(tap)}px tap area (44px)`);
      if (label && vis(label)) {
        const lb = label.getBoundingClientRect();
        if (Math.abs((b.top + b.height / 2) - (lb.top + lb.height / 2)) > 1.5) say('add', `${who} isn't level with the label (${Math.round((b.top + b.height / 2) - (lb.top + lb.height / 2))}px off its middle)`);
        const card = head.closest('.ds-card');
        if (card) {
          const cb = card.getBoundingClientRect();
          const cs = getComputedStyle(card);
          const inner = cb.right - (parseFloat(cs.borderRightWidth) || 0) - (parseFloat(cs.paddingRight) || 0);
          if (inner - b.right > 1) say('add', `${who} ends ${Math.round(inner - b.right)}px short of the card's right padding`);
        }
      }
    }
  }

  // squeeze (walk item 17, 27 Nov): two columns only while the main column is at least 560px wide; and a row's name, a
  // figure's label or a card never narrower than its longest word (the value moves under the name instead).
  if (W >= 1024) {
    for (const cols of top.querySelectorAll('.ds-cols')) {
      if (!vis(cols)) continue;
      const kids = [...cols.children].filter(vis);
      if (kids.length < 2) continue;
      const [a, b2] = kids.map((k) => k.getBoundingClientRect());
      const side = a.right <= b2.left + 1 || b2.right <= a.left + 1;
      if (side) {
        const main = Math.max(a.width, b2.width) === a.width ? a : b2;
        if (main.width < 560 - 0.5) say('squeeze', `two columns with the main one ${Math.round(main.width)}px wide (one column under 560px)`);
      }
    }
  }
  if (scale === 1) {
    const canvas = document.createElement('canvas').getContext('2d');
    const longest = (el) => {
      const st = getComputedStyle(el);
      canvas.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
      const ls = parseFloat(st.letterSpacing) || 0;
      // An email address may break anywhere (.ds-address; Stage D, DG item 6), so it never sets a column's width.
      const ws = (el.innerText || '').split(/\s+/).filter((w) => w.length >= 4 && /\p{L}/u.test(w) && !/^[^@]+@[^@]+$/.test(w));
      let best = { w: 0, word: '' };
      for (const word of ws) {
        const shown = st.textTransform === 'uppercase' ? word.toUpperCase() : word;
        const w = canvas.measureText(shown).width + ls * shown.length;
        if (w > best.w) best = { w, word };
      }
      return best;
    };
    const SQUEEZE = '.ds-li-name, .ds-fig-label, .ds-stat-label, .ds-label, .ds-card-head > h2, .ds-card-head > h3';
    const said = new Set();
    for (const el of top.querySelectorAll(SQUEEZE)) {
      if (!vis(el) || el.closest('[role=dialog] .ds-chart, svg')) continue;
      const st = getComputedStyle(el);
      const room = el.getBoundingClientRect().width - (parseFloat(st.paddingLeft) || 0) - (parseFloat(st.paddingRight) || 0);
      const { w, word } = longest(el);
      if (word && room < w - 1 && !said.has(word)) { said.add(word); say('squeeze', `${name(el)} is ${Math.round(room)}px wide, narrower than its word "${word.slice(0, 24)}" (${Math.round(w)}px)`); }
    }
    for (const card of top.querySelectorAll('.ds-card')) {
      if (!vis(card)) continue;
      const cs = getComputedStyle(card);
      const room = card.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const { w, word } = longest(card);
      if (word && room < w - 1) say('squeeze', `the card ${name(card).slice(0, 24)} is ${Math.round(room)}px wide inside, narrower than "${word.slice(0, 24)}" (${Math.round(w)}px)`);
    }
  }

  // duplicate: one action offered twice on one screen (outside list rows, where each row has its own).
  // Each card's own action, like each row's, belongs to that card ("Show as a table" under each of two charts, "Edit
  // this objective" on each objective's card): counted within its card, or across the page outside cards. An objective's
  // own editor (.ds-objed, its own box in Build your plan) and a carried row (.ds-carry-row, KeepChangeRow in the sprint
  // review) are each their own card. An answer is not an action (FX8, 26 Nov): a choice (role radio, option, checkbox
  // or switch, a pressed or unpressed toggle, anything in a radio group) is what one thing is, so each objective's "I’ll
  // track a number" or each row's "Keep it as it is" is that row's own answer, never one action offered again.
  const ANSWER = '[role=radio], [role=option], [role=checkbox], [role=switch], [role=menuitemradio], [role=menuitemcheckbox], [aria-pressed], [role=radiogroup] *';
  const actions = new Map();
  const scopes = new Map();
  for (const el of top.querySelectorAll('a[href], button, [role=button]')) {
    // A pick row's own "Move to top" (.ds-pick-wrap, the Daily plan's Do list; Stage D, Draft 11) is that row's, as a list row's is.
    if (!vis(el) || el.closest(`${ROWS}, li, tr, [role=row], [role=listitem], .ds-rows-list, [role=menu], .ds-pick-wrap`) || el.matches(ANSWER)) continue;
    const w = (el.innerText || '').replace(/\s+/g, ' ').trim();
    if (w.split(' ').length < 3) continue;
    const scope = el.closest('.ds-card, .ds-objective, .ds-objed, .ds-carry-row, section[class*="card"]');
    if (!scopes.has(scope)) scopes.set(scope, scopes.size);
    // An action whose name says what it is for is that thing's own (Stage D: the Dashboard's "Plan it into this week"
    // under each Strategy below the standard is named "Plan it into this week, for “…”"): counted by that name.
    const named = (el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
    const key = `${scopes.get(scope)}|${named || w}`;
    actions.set(key, (actions.get(key) || 0) + 1);
  }
  for (const [key, n] of actions) if (n > 1) say('duplicate', `"${key.slice(key.indexOf('|') + 1).slice(0, 40)}" is offered ${n} times`);

  // one-sign-out (follow-up 14, item 6; Tim, 7 Dec): Sign out is the menu's alone. The frame's menu counts once, shown or
  // folded away (a phone's menu is closed); any other Sign out on the page is a second one.
  {
    const isSignOut = (el) => /^sign out$/i.test((el.textContent || '').replace(/\s+/g, ' ').trim());
    const outs = [...document.querySelectorAll('.ui-root button, .ui-root a[href], .ui-root [role=button]')].filter(isSignOut);
    const inMenu = outs.some((el) => el.closest('.ds-menu, .ds-dmenu'));
    const others = outs.filter((el) => !el.closest('.ds-menu, .ds-dmenu') && !el.closest('[role=dialog], .ds-modal') && vis(el));
    const n = others.length + (inMenu ? 1 : 0);
    if (n > 1) say('one-sign-out', `Sign out is offered ${n} times (the menu's, and ${others.map(name).join(', ')})`);
  }

  // action-once (follow-up 12; Tim, 4 Dec: "manage my plan should only be there once and be the link"): a sentence that
  // names an action (three words or more) while the action is offered again as its own button or link on the screen.
  // The sentence should hold the action as its link (InlineLink), or not name it at all.
  const offered = new Set();
  for (const el of top.querySelectorAll('a[href], button, [role=button]')) {
    // A value edited in place (.cc-cell, .cc-title-edit; NEXT.md 8 Dec 12:45) is the value itself, not an action.
    if (!vis(el) || el.matches(ANSWER) || el.matches('.cc-cell, .cc-title-edit') || el.closest('nav, [role=menu], .ds-menu, .ds-dmenu')) continue;
    const w = (el.innerText || '').replace(/\s+/g, ' ').trim();
    if (w.split(' ').length >= 3 && /^[A-Z]/.test(w)) offered.add(w);
  }
  if (offered.size) {
    for (const p of top.querySelectorAll('p')) {
      if (!vis(p) || p.closest('a, button, [role=button], nav')) continue;
      // The sentence's own words, without any link it holds (the action as its link is the fix).
      const c = p.cloneNode(true);
      c.querySelectorAll('a, button, [role=button]').forEach((x) => x.remove());
      const words = c.textContent.replace(/\s+/g, ' ').trim();
      for (const w of offered) {
        if (words !== w && words.includes(w)) say('action-once', `"${words.slice(0, 50)}" names "${w}", which is offered again under it`);
      }
    }
  }

  // The Breathe tools (NEXT-BREATHE-TOOLS.md "Checks"): a screen with the orb, or Breathe's own page.
  const orbs = [...document.querySelectorAll('[data-breathe-orb]')].filter(seen);
  const breatheScreen = document.querySelector('[data-breathe]') || orbs[0]?.closest('.ds-night-breathe, .ds-guide, .ui-root');
  if (breatheScreen && seen(breatheScreen)) {
    // breathe-colour: no coral and no mint, in any colour, edge, line or fill (the orb's SVG included).
    const isMint = (c) => {
      if (clear(c) || !/rgb/.test(c)) return false;
      const [r, g, b, a = 1] = rgb(c);
      return a >= 0.3 && g > 100 && g - r > 60 && g - b > 15;
    };
    const tinted = new Set();
    for (const el of [breatheScreen, ...breatheScreen.querySelectorAll('*')]) {
      if (!seen(el) && !(el instanceof SVGElement && el.closest('svg') && seen(el.closest('svg')))) continue;
      const st = getComputedStyle(el);
      const paints = [st.color, st.backgroundColor];
      if (parseFloat(st.borderTopWidth) > 0 && st.borderTopStyle !== 'none') paints.push(st.borderTopColor);
      if (el instanceof SVGElement) paints.push(st.stroke, st.fill);
      const bad = paints.find((c) => c && (isCoral(c) || isMint(c)));
      if (bad) tinted.add(`${isCoral(bad) ? 'coral' : 'mint'} on ${el instanceof SVGElement ? `the orb's ${el.tagName}` : name(el)}`);
    }
    if (tinted.size) say('breathe-colour', `coral or mint on a Breathe screen: ${[...tinted].slice(0, 5).join(', ')}`);

    // breathe-words: the words never on the orb.
    for (const words of document.querySelectorAll('[data-breathe-words]')) {
      if (!seen(words)) continue;
      const wb = words.getBoundingClientRect();
      for (const orb of orbs) {
        const ob = orb.getBoundingClientRect();
        const x = Math.min(wb.right, ob.right) - Math.max(wb.left, ob.left);
        const y = Math.min(wb.bottom, ob.bottom) - Math.max(wb.top, ob.top);
        if (x > 0.5 && y > 0.5) say('breathe-words', `the words ${name(words)} are drawn over the orb (${Math.round(x)} by ${Math.round(y)}px)`);
      }
    }

    // breathe-square: Box breathing is squares only, the others round.
    for (const orb of orbs) {
      const words = orb.closest('.ds-bstage, [data-breathe], .ds-night-breathe')?.querySelector('[data-breathe-words]');
      const box = /Box breathing/.test(words?.innerText || '') || orb.dataset.orbShape === 'square';
      const circles = orb.querySelectorAll('circle').length;
      if (box && circles) say('breathe-square', `Box breathing's orb draws ${circles} circle${circles === 1 ? '' : 's'} (every part a rounded square)`);
      if (box && words && !/Box breathing/.test(words.innerText)) say('breathe-square', `${name(words)} is drawn square (only Box breathing is)`);
    }

    // breathe-height: the tools' controls are 40px (44px on a phone).
    const want = phone || W <= 600 ? 44 : 40; // the phone sizes start at 600px and under (tokens.css)
    for (const el of breatheScreen.querySelectorAll('.ds-btn, .ds-seg, button.ds-dd, select')) {
      if (!vis(el)) continue;
      const h = el.getBoundingClientRect().height;
      if (Math.abs(h - want) > 0.5 && scale === 1) say('breathe-height', `${name(el)} is ${Math.round(h)}px high on a Breathe screen (${want}px)`);
    }
  }

  // centred-top (fix list 6, item 2; sign-in rule 49, one alignment per centred page): on a page whose title is centred,
  // nothing to read or tap above the title sits off the middle: a left-aligned "Back to sign in" over a centred title
  // is a fault (Back goes under the main button there, as a centred link). Read from what is drawn: each line of words'
  // own middle, and each link's or button's box, against the title's middle, within 2px.
  for (const h of document.querySelectorAll(TITLE)) {
    if (!vis(h) || h.closest('[role=dialog], .ds-pmenu, .ds-qa')) continue;
    const hs = getComputedStyle(h);
    if (!/center/.test(hs.textAlign)) continue;
    const hb = h.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(h);
    const inked = [...range.getClientRects()].filter((r) => r.width > 0);
    if (!inked.length) continue;
    const hl = Math.min(...inked.map((r) => r.left)); const hr = Math.max(...inked.map((r) => r.right));
    const mid = (hl + hr) / 2;
    // A centred title in a left-aligned column isn't a centred page (its column's own middle is the test).
    const col = h.parentElement?.getBoundingClientRect();
    if (!col || Math.abs(col.left + col.width / 2 - mid) > 2) continue;
    const region = h.closest('main') || document.body;
    const off = [];
    for (const el of region.querySelectorAll('a[href], button, [role=button], p, span, div, label, small')) {
      if (el === h || el.contains(h) || h.contains(el) || !vis(el)) continue;
      const tap = el.matches('a[href], button, [role=button]');
      if (!tap && !textNodesOf(el).length) continue;
      if (!tap && el.closest('a[href], button, [role=button]')) continue;
      let l; let r; let bottom;
      if (tap) { const b = el.getBoundingClientRect(); l = b.left; r = b.right; bottom = b.bottom; } else {
        const rr = document.createRange();
        rr.selectNodeContents(el);
        const rs = [...rr.getClientRects()].filter((x) => x.width > 0);
        if (!rs.length) continue;
        l = Math.min(...rs.map((x) => x.left)); r = Math.max(...rs.map((x) => x.right)); bottom = Math.max(...rs.map((x) => x.bottom));
      }
      if (bottom > hb.top + 1) continue;
      if (Math.abs((l + r) / 2 - mid) > 2) off.push(name(el));
    }
    if (off.length) say('centred-top', `above the centred title ${name(h)}, ${[...new Set(off)].slice(0, 3).join(', ')} ${off.length === 1 ? 'is' : 'are'} off its middle (one alignment per centred page)`);
  }

  // one-h1 (follow-up 7, part 4; Claude's client walk, 3 Dec): every client page has exactly one level-1 heading a screen
  // reader reaches. Self-contained: its own reachability (a .ds-sr heading counts; hidden, inert or aria-hidden doesn't).
  {
    const reached = (el) => {
      if (el.closest('[hidden],[inert],[aria-hidden=true]')) return false;
      for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
        const st = getComputedStyle(p);
        if (st.display === 'none' || st.visibility === 'hidden') return false;
      }
      return true;
    };
    // Read only on a whole page (the runner gives the address it landed on); a fixture of a few parts with no `route`
    // isn't a page. The coach portal's pages are left out.
    const coach = document.querySelector('.cc-app') || /^\/coach(\/|$)/.test(route || '');
    if (route != null && !coach) {
      const h1s = [...document.querySelectorAll('h1, [role=heading][aria-level="1"]')]
        // A guided tool's full-screen layer (.ds-guide, a dialog) is the page itself; any other dialog is a layer over it.
        .filter((h) => reached(h) && !h.closest('[role=dialog]:not(.ds-guide), [role=alertdialog], dialog'));
      if (h1s.length !== 1) {
        const top = [...document.querySelectorAll('h2, [role=heading][aria-level="2"]')].find(reached);
        say('one-h1', h1s.length === 0
          ? `no level-1 heading${top ? ` (the first heading is the h2 ${name(top)})` : ''}`
          : `${h1s.length} level-1 headings: ${h1s.slice(0, 3).map(name).join(', ')}`);
      }
      // On a tool's page (a focus-mode tool, a guided tool, Breathe) the level-1 heading is the tool's name, never its
      // question (follow-up 8, item 3; Tim, 3 Dec): the question is the h2 under it. `toolNames` are the names the
      // runner knows for the address (TOOLS' name, short and menu names); a heading may add the day after a comma
      // ("Daily plan, Monday's plan").
      const toolFrame = document.querySelector('.ds-tool, .ds-guide--fullscreen, .bt-page');
      if (toolFrame && h1s.length === 1) {
        const h = h1s[0];
        const text = h.textContent.replace(/\s+/g, ' ').trim();
        if (h.matches('.ds-q, .ds-tool-q, .ds-guide-question, .bt-q')) say('one-h1', `the level-1 heading is the question ${name(h)}, not the tool's name`);
        else if (toolNames?.length && !toolNames.some((n) => text === n || text.startsWith(`${n}, `))) say('one-h1', `the level-1 heading ${name(h)} isn't the tool's name (${toolNames.join(' or ')})`);
      }
    }
  }

  // chevron-centre (fix list 6, item 1; Tim's rule of 13 Nov, 5e rule 29d): every chevron beside words has its centre
  // within 0.5px of the middle of those words' capitals, read from the font's own measures: the baseline less half the
  // cap height (the canvas's measure of a capital H's ink, which is DM Sans's capHeight, 0.70em), never the line box.
  // The chevron's centre is its strokes' middle: its square's middle, moved by where the strokes sit in it (the 25 Nov
  // path, M4 1.5 8.5 6 4 10.5 at 1.6 wide: pointing down the strokes run 3.43 to 9.3 of 12, 0.37 of 12 low; up, as
  // much high; left and right centred). A chevron beside a name with a line under it (.ds-chevron--block) is centred on
  // the two lines (rule 29ao), and one with no words on its row (a calendar's arrows) isn't measured.
  const chevrons = [];
  {
    const ctx = document.createElement('canvas').getContext('2d');
    // (A chevron is always aria-hidden, its control carrying the words: it is seen when it is drawn.)
    const drawn = (el) => {
      const b = el.getBoundingClientRect();
      if (!(b.width > 0 && b.height > 0) || el.closest('[hidden],[inert],.ds-sr,.sr,.ds-seg-measure')) return false;
      for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
        const st = getComputedStyle(p);
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.05) return false;
      }
      return true;
    };
    for (const chev of document.querySelectorAll('.ds-chevron')) {
      if (!drawn(chev) || chev.classList.contains('ds-chevron--block')) continue;
      const control = chev.closest('button, a, summary, label, [role=button], [role=combobox], [role=tab], .ds-li') || chev.parentElement?.parentElement || chev.parentElement;
      if (!control) continue;
      const cb = chev.getBoundingClientRect();
      const size = chev.offsetHeight || cb.height;
      const dir = (chev.className.match(/ds-chevron--(up|down|left|right)/) || [])[1] || 'right';
      const mid = cb.top + cb.height / 2 + (dir === 'down' ? 1 : dir === 'up' ? -1 : 0) * 0.37 * (size / 12);
      let best = null;
      const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim() || chev.contains(n)) continue;
        const parent = n.parentElement;
        if (!parent || !vis(parent)) continue;
        const pcs = getComputedStyle(parent);
        if (pcs.webkitTextFillColor === 'rgba(0, 0, 0, 0)' || clear(pcs.color)) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        // The control's own words: the first on the chevron's row, in reading order (a fold's name, not the grey line
        // or figure between it and the chevron), as tests/phase5/chevrons.mjs reads them; of words that wrap, the line
        // the chevron is on.
        const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
        const on = rects.filter((r) => r.top - 2 <= mid && r.bottom + 2 >= mid);
        if (on.length) {
          // One run of words that has wrapped, the chevron beside the block (a section label at 390 wide): no rule
          // says where it belongs, so it is passed over, as chevrons.mjs passes it over (label-wrap fails the wrapping).
          const tops = new Set(rects.map((r) => Math.round(r.top)));
          if (tops.size > 1 && !on.some((r) => r.top <= mid && r.bottom >= mid)) break;
          const r = on.sort((a, b) => Math.abs(a.top + a.height / 2 - mid) - Math.abs(b.top + b.height / 2 - mid))[0];
          best = { r, parent, text: n.textContent.trim() };
          break;
        }
      }
      if (!best) continue;
      const cs = getComputedStyle(best.parent);
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const m = ctx.measureText('H');
      const asc = m.fontBoundingBoxAscent; const desc = m.fontBoundingBoxDescent;
      const baseline = best.r.top + (best.r.height - asc - desc) / 2 + asc;
      const off = mid - (baseline - m.actualBoundingBoxAscent / 2);
      const label = `"${best.text.slice(0, 30)}" (${dir})`;
      chevrons.push({ label, off: Math.round(off * 100) / 100 });
      if (Math.abs(off) > 0.5) say('chevron-centre', `the chevron beside ${label} is ${Math.abs(off).toFixed(2)}px ${off > 0 ? 'below' : 'above'} the middle of the capitals`);
    }
  }

  // tick-line (follow-up 18, item 1; Tim, 7 Dec: "The tick box isn't in line with the actual thing"): on every list with
  // tick boxes, coach and client, a tick box that starts its row (to-dos, a checklist, a plan's picks) has its centre
  // within 1px of the centre of its words' first line. The box is the drawn square (a .ds-check-box's own span, or the
  // checkbox itself); the line is the first line box of the first words after it, its height the words' line-height.
  // A control at a row's right end (a habit's tick in Log today) isn't a leading tick box and is left to row-heights.
  // The result also lists every offset (`ticks`).
  const ticks = [];
  {
    const boxes = [...top.querySelectorAll('[role=checkbox], input[type=checkbox]')].filter((b) => vis(b) && !b.closest('[role=switch], .ds-switch'));
    for (const b of boxes) {
      const row = b.closest('.ds-todo, .cc-check-item, [role=listitem], li');
      if (!row) continue;
      const drawnBox = b.matches('.ds-check-box') ? (b.querySelector(':scope > span') || b) : b;
      const br = drawnBox.getBoundingClientRect();
      if (!(br.width > 0 && br.height > 0)) continue;
      let first = null;
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim() || b.contains(n)) continue;
        const parent = n.parentElement;
        if (!parent || !vis(parent) || parent.closest('.ds-sr, [aria-hidden=true]')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const r = [...range.getClientRects()].find((x) => x.width > 0 && x.height > 0);
        if (!r) continue;
        first = { r, parent };
        break;
      }
      if (!first || first.r.left < br.right - 1) continue; // the box isn't before its words: not a leading tick box
      // The first line box: the words' block's content top, and one line-height under it, when the words start on its
      // first line (a block's text starts at its content top); otherwise the words' own box.
      let block = first.parent;
      while (block && block !== row && getComputedStyle(block).display.startsWith('inline')) block = block.parentElement;
      const cs = getComputedStyle(first.parent);
      const lh = parseFloat(cs.lineHeight) || first.r.height;
      let mid = first.r.top + first.r.height / 2;
      if (block) {
        const bs = getComputedStyle(block);
        const bb = block.getBoundingClientRect();
        const contentTop = bb.top + parseFloat(bs.borderTopWidth || 0) + parseFloat(bs.paddingTop || 0);
        if (first.r.top - contentTop >= -1 && first.r.top - contentTop < lh) mid = contentTop + lh / 2;
      }
      const off = br.top + br.height / 2 - mid;
      const label = `"${(first.parent.textContent || '').trim().slice(0, 30)}"`;
      ticks.push({ label, off: Math.round(off * 100) / 100 });
      if (Math.abs(off) > 1) say('tick-line', `the tick box beside ${label} is ${Math.abs(off).toFixed(1)}px ${off > 0 ? 'below' : 'above'} the middle of its first line`);
    }
  }

  // bar-room (cycle 4; NEXT.md 8 Dec 00:35): a bar fixed at the screen's foot (the coach's phone bottom bar, a page's
  // own bottom bar) with the page's last words or controls still under it once the page is scrolled to its end: the
  // page keeps room at its foot for the bar. Read from where the page can scroll to (the document, or the scroller
  // holding the words), so it holds whatever the page is scrolled to now.
  {
    const H = window.innerHeight;
    const bars = [...document.querySelectorAll('[class*="bar"], nav, footer')].filter((el) => {
      if (getComputedStyle(el).position !== 'fixed' || !vis(el)) return false;
      const r = el.getBoundingClientRect();
      return r.bottom >= H - 1 && r.top > H / 2 && r.width >= W * 0.9;
    });
    const bar = bars.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0] || null;
    // An open dialog, sheet or menu is its own layer: the page under it isn't read.
    const layer = [...document.querySelectorAll('[role=dialog], [aria-modal=true], .ds-pmenu')].some((d) => vis(d));
    if (bar && !layer) {
      const barTop = bar.getBoundingClientRect().top;
      const fixedOnes = [...document.querySelectorAll('body *')].filter((el) => ['fixed', 'sticky'].includes(getComputedStyle(el).position));
      const scrollerOf = (el) => {
        for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
          const o = getComputedStyle(p).overflowY;
          if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
        }
        return null;
      };
      const se = document.scrollingElement || document.documentElement;
      let worst = null;
      const content = [...document.querySelectorAll('main *, .ds-frame-main *, .cc-page *')].filter((el) => {
        if (fixedOnes.some((f) => f.contains(el))) return false;
        const leaf = !el.children.length && (el.textContent || '').trim();
        return (leaf || el.matches('button, a[href], input, select, textarea, img, svg')) && vis(el);
      });
      for (const el of content) {
        const r = el.getBoundingClientRect();
        const sc = scrollerOf(el);
        // How far under the bar's top it would sit with its scroller at its end.
        const under = sc
          ? (r.bottom - sc.getBoundingClientRect().top + sc.scrollTop) - Math.max(sc.scrollHeight, sc.clientHeight) + Math.max(0, sc.getBoundingClientRect().bottom - barTop)
          : (r.bottom + se.scrollTop) - Math.max(se.scrollHeight, H) + (H - barTop);
        if (under > 1 && (!worst || under > worst.under)) worst = { under, el };
      }
      if (worst) say('bar-room', `${name(worst.el)} sits ${Math.round(worst.under)}px under the bar at the foot once the page is scrolled to its end`);
    }
  }

  // tool-frame (NEXT.md 8 Dec 00:00, item 3; 00:35, answer 6): no step counter, no Back at a tool's foot, and never Next
  // and a skip together on a step that can be left empty. Self-contained: it reads the page's own words and the frames'
  // own marks (data-skip).
  {
    const COUNTER = /^(?:step|question)\s+\d+\s+of\s+\d+\b/i;
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('svg, script, style, noscript, template')) continue;
      const own = textNodesOf(el).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
      if (!own || !COUNTER.test(own) || !vis(el)) continue;
      say('tool-frame', `a step counter "${own.slice(0, 36)}" (the progress line shows how far along)`);
    }
    const FEET = '.ds-tool-foot, .ds-guide-foot, .ds-dialog-foot';
    const SKIP = /^(?:skip(?: this step| this one| for now)?|leave it out)$/i;
    for (const foot of document.querySelectorAll(FEET)) {
      if (!vis(foot)) continue;
      const dialog = foot.closest('.ds-dialog');
      const tool = foot.closest('.ds-tool, .ds-guide') || (dialog && dialog.querySelector('.ds-tool-prog, [role=progressbar]') ? dialog : null);
      if (!tool) continue;
      const acts = [...foot.querySelectorAll('button, a[href]')].filter(vis);
      for (const b of acts) if (/^back$/i.test(words(b))) say('tool-frame', 'Back at the foot of a tool (it is the chevron at the top left, beside the tool\'s name)');
      const next = acts.filter((b) => b.matches('.ds-btn--primary, .ds-guide-next, .ds-tool-next, .ds-panel-go'));
      if (!next.length) continue;
      for (const b of acts) {
        if (next.includes(b)) continue;
        const skipLike = b.matches('.ds-tool-skip, .ds-guide-skip, [data-action=skip]') || SKIP.test(words(b));
        if (skipLike && !['blocked', 'leave'].includes(b.dataset.skip)) say('tool-frame', `Next and ${name(b)} together on a step that can be left empty (Next simply moves on there)`);
      }
    }
    // B75 (cycle 5): the tool's name in the top row is never cut ("WEEKLY PERFORMANCE DE…"): its short name, or wrapped.
    // Drawn for the eye only (aria-hidden: the tool's name is the screen-reader h1), so seen by its box, not by vis().
    for (const el of document.querySelectorAll('.ds-tool-name, .ds-guide-name')) {
      const box = el.getBoundingClientRect();
      if (!(box.width > 0 && box.height > 0) || el.closest('[hidden],[inert],.ds-sr') || getComputedStyle(el).visibility === 'hidden') continue;
      if (el.scrollWidth > el.clientWidth + 1) say('tool-frame', `the tool's name "${(el.textContent || '').trim().slice(0, 40)}" is cut in its top row (its short name, or wrapped)`);
    }
  }

  // toast-clear (cycle 6; NEXT.md 8 Dec 04:25): a toast never covers content or buttons. For each shown toast, every
  // line of words, control or row whose box meets the toast's is looked at where they meet: if the first thing under
  // the toast there (read from the stack, the toast's own layer left out) is that thing, the toast covers it.
  // Self-contained (it runs in the page): the same reading as toastPlace.js's seenUnder.
  {
    const THINGS = 'button, a[href], input, select, textarea, [role=button], [role=checkbox], [role=switch], [role=radio], [role=tab], [role=link], img, svg:not([aria-hidden=true]), canvas, video, .ds-li, .cc-row, [role=row], tr';
    const meets = (a, b) => b.right > a.left + 1 && b.left < a.right - 1 && b.bottom > a.top + 1 && b.top < a.bottom - 1;
    for (const t of document.querySelectorAll('.ds-toast--shown')) {
      const box = t.getBoundingClientRect();
      if (!(box.width > 0) || Number(getComputedStyle(t).opacity) < 0.05) continue;
      const skip = t.closest('.ds-toast-region') || t;
      const seenAt = (el, x, y) => {
        for (const h of document.elementsFromPoint(x, y)) {
          if (skip.contains(h)) continue;
          return h === el || el.contains(h) || h.contains(el);
        }
        return false;
      };
      const seenIn = (el, r) => {
        const x1 = Math.max(box.left, r.left) + 1; const x2 = Math.min(box.right, r.right) - 1;
        const y1 = Math.max(box.top, r.top) + 1; const y2 = Math.min(box.bottom, r.bottom) - 1;
        if (x2 < x1 || y2 < y1) return false;
        return [[(x1 + x2) / 2, (y1 + y2) / 2], [x1, y1], [x2, y1], [x1, y2], [x2, y2]].some(([x, y]) => seenAt(el, x, y));
      };
      const toastWords = `"${(t.textContent || '').trim().slice(0, 36)}"`;
      // B476 (cycle 37; NEXT.md 10 Dec 16:22): in a phone sheet the toast takes the sheet's header line on purpose
      // (toastPlace.js marks it): the sheet's title and eyebrow under it are given up for its seconds; its × never is.
      const inHead = skip.getAttribute('data-toast-place') === 'sheet';
      const headWords = (el) => inHead && el.closest('.ds-dialog-head') && !el.closest('button, a[href], [role=button]');
      const covered = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (!n.textContent.trim() || !el || skip.contains(el) || el.closest('script, style, noscript, template') || headWords(el)) continue;
        range.selectNodeContents(n);
        if ([...range.getClientRects()].some((r) => meets(box, r) && seenIn(el, r))) covered.push(`"${n.textContent.trim().slice(0, 30)}"`);
      }
      for (const el of document.querySelectorAll(THINGS)) {
        if (skip.contains(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && meets(box, r) && seenIn(el, r)) covered.push(`${el.tagName.toLowerCase()} ${name(el)}`);
      }
      // B582 (cycle 41; NEXT.md 11 Dec 05:22): the control a person has just reached (keyboard focus, or a tap brought it
      // into view) is never under the toast or the room kept for it, where it can't be seen to press.
      const ae = document.activeElement;
      if (ae && ae !== document.body && !skip.contains(ae) && ae.matches(THINGS)) {
        const r = ae.getBoundingClientRect();
        const strips = [...document.querySelectorAll('.ds-toast-strip')].map((x) => x.getBoundingClientRect()).filter((x) => x.height > 0);
        if (r.width > 0 && r.height > 0 && (meets(box, r) || strips.some((x) => meets(x, r)))) covered.push(`the focused ${ae.tagName.toLowerCase()} ${name(ae)}`);
      }
      if (covered.length) say('toast-clear', `the toast ${toastWords} covers ${[...new Set(covered)].slice(0, 3).join(', ')}`);
    }
  }

  // plan-words (follow-up 7, parts 6 and 7b; Tim, 3 Dec): the plans are Basic, Pro and Executive, so no screen says
  // "Individual plan", "Free plan", "On Individual" or names a plan "Free" ("Free" only as Basic's price, data-price);
  // and a price or rate reads "£19/month", never "£19 a month", "a year", "an hour", "per month" or "/ month".
  // Self-contained (helper A, follow-up 7): it reads the page's own words only.
  {
    const seen = (document.body.innerText || '').replace(/\s+/g, ' ');
    for (const [re, what] of [[/\bIndividual plan\b/i, 'Individual plan'], [/\bFree plan\b/i, 'Free plan'], [/\bOn Individual\b/i, 'On Individual'],
      [/\b(?:on|to) Free\b/, 'a plan called Free'], [/£\s?\d[\d,.]*(?: a month| a year| an hour| per month| \/ month)/, 'a rate in words']]) {
      const m = seen.match(re);
      if (m) say('plan-words', `the page says "${m[0]}" (${what})`);
    }
    for (const el of document.querySelectorAll('.cl-plans *, [data-locked] *, .ds-hub-tile *, .cl-tile *')) {
      if (el.children.length || !vis(el) || el.closest('[data-price]')) continue;
      if ((el.textContent || '').trim() === 'Free') say('plan-words', 'a plan is named "Free" (Basic\'s price only, with data-price)');
    }
  }

  return { problems: [...new Set(out)], counts: { controls: controls.length, cards: top.querySelectorAll('.ds-card').length }, chevrons, ticks };
}

// Both Strategic Alignment Health Checks against their approved mock-up, M7b version 52.2 (Tim, 27 Nov, 14:22
// and 14:32), side by side, part by part: every screen in the mock-up's switcher (Welcome, Email and code, the
// return visit, Objective, Success Factors, Weights, Projects, Contribution, When, Progress, Resource required,
// Results, Example report, Quick guide, Who can see this), at a laptop (1280) and a phone (390), light and dark.
// The outside page (health-check.html) on every screen; the inside Health Check (/strategic-alignment) on each
// screen it shares (the questions, a version's results and the example). Replaces the version 51 comparison
// (the restyle's Step 6, 30 Nov; built from helpers HB's and HF's measuring scripts).
//
//   node --import ./tests/scores/register.mjs tests/healthcheck/compare-m7b.mjs <folder>
//   ONLY=<regex on side, screen, width, mode>  WIDTHS=1280,390  MODES=light,dark  SIDES=outside,inside
//   M7B_FILE=<path>  the mock-up (default ~/Downloads/clarity-phase-6a/health-check-restyle/m7b-v52.html)
//
// Both sides use the app's own fonts: the mock-up's DM Sans (asked of Google Fonts) is answered with the
// portal's own variable file (src/styles/dm-sans.css's), and its Nekst, which it carries inside, with
// public/fonts/Nekst-Regular.woff2. Nothing else leaves the machine: the outside page's database calls are
// stand-ins (hc-shared.mjs), the inside signs in once on the local stand-in with its Health Check rows answered
// here (inside-shared.mjs), and every email is answered as sent.
//
// How the two are lined up: M7b draws its screens in a review frame, so each part is measured from the page
// column's own content box (`.col` in the mock-up; the outside frame's column, the focus-mode column, or the
// inside page). Across: each part's left edge, width and height. Down: each part's gap to the part above it on
// the same side, so one difference higher up is read once, where it starts, not again in every part under it.
// Then its font, size, weight, colours, edge colour and case. Anything over 2px, or any style that differs,
// fails unless it is listed in ALLOW with its reason.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { STEPS, appPage, signIn } from './hc-shared.mjs';
import { BASE, IDS, insidePage, m7Row, open, sleep } from './inside-shared.mjs';

const out = process.argv[2] || join(process.cwd(), 'tmp-hc-compare');
mkdirSync(out, { recursive: true });
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
const WIDTHS = (process.env.WIDTHS || '1280,390').split(',').map(Number);
const MODES = (process.env.MODES || 'light,dark').split(',');
const SIDES = (process.env.SIDES || 'outside,inside').split(',');
const M7B_FILE = process.env.M7B_FILE || join(homedir(), 'Downloads', 'clarity-phase-6a', 'health-check-restyle', 'm7b-v52.html');
const DM_SANS = join(process.cwd(), 'node_modules', '@fontsource-variable', 'dm-sans', 'files', 'dm-sans-latin-opsz-normal.woff2');
const NEKST = join(process.cwd(), 'public', 'fonts', 'Nekst-Regular.woff2');
const DIALOG = '[role=dialog]:not(.ds-guide)';

// ---------------------------------------------------------------- the mock-up, with the app's own fonts
const NEKST_FACE = /@font-face\{font-family:"Nekst";font-weight:400;font-style:normal;font-display:swap;src:url\(data:font\/woff2;base64,[^)]*\) format\("woff2"\)\}/;
const mockHtml = (() => {
  const html = readFileSync(M7B_FILE, 'utf8');
  if (!NEKST_FACE.test(html)) throw new Error(`${M7B_FILE}: its own Nekst wasn't found, so the fonts can't be matched`);
  return html.replace(NEKST_FACE, '@font-face{font-family:"Nekst";font-weight:400;font-style:normal;font-display:swap;src:url(http://mock.local/Nekst-Regular.woff2) format("woff2")}');
})();
const FONT_CSS = "@font-face{font-family:'DM Sans';font-style:normal;font-weight:100 1000;src:url(https://fonts.gstatic.com/local/var.woff2) format('woff2-variations')}";

async function mockPage(browser, mode, width, screen, js) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1100 }, colorScheme: mode, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  await ctx.route(/fonts\.googleapis\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: FONT_CSS }));
  await ctx.route(/fonts\.gstatic\.com\/local\//, (r) => r.fulfill({ status: 200, contentType: 'font/woff2', body: readFileSync(DM_SANS) }));
  await ctx.route('http://mock.local/**', (r) => (r.request().url().endsWith('.woff2')
    ? r.fulfill({ status: 200, contentType: 'font/woff2', body: readFileSync(NEKST) })
    : r.fulfill({ status: 200, contentType: 'text/html', body: mockHtml })));
  await ctx.route(/^https?:\/\/(?!mock\.local)/, (r) => (/fonts\./.test(r.request().url()) ? r.fallback() : r.abort()));
  const page = await ctx.newPage();
  await page.goto('http://mock.local/m7b.html');
  await page.evaluate(() => document.fonts.ready);
  await page.click(`[data-t="${mode}"]`);
  await page.click(`[data-w="${width < 641 ? 'p' : 'd'}"]`);
  await page.evaluate((k) => window.__jump(k), screen);
  if (js) await page.evaluate(js);
  // The review frame's own height and scrolling put aside, so every part is laid out at once, as the app's page.
  await page.addStyleTag({ content: '.frame{height:auto!important;min-height:860px} .frame main{overflow:visible!important;flex:none!important}' });
  await page.waitForTimeout(400);
  return { ctx, page };
}

// ---------------------------------------------------------------- the parts
// [name, the mock-up's selector, the outside page's, the inside page's]
const ONE = [
  ['title', '.t1', '.hc-out-t1', '.ds-open-title'],
  ['question', 'h1.q', '.hc-out-q, .ds-guide-question', '.ds-guide-question'],
  ['lead', '.lead', '.hc-out-lead', null],
  ['email label', '.field label', '.hc-out-field .ds-label-row', null],
  ['email box', 'input.box', '.hc-out-field input', null],
  ['who line', '.bsent', '.hc-out-sent', null],
  ['submit', 'form .btn.big, .book > .btn', '.hc-out-big', null],
  ['legal', '.legal', '.hc-out-legal', null],
  ['guide card', '.vcard', '.hc-vcard', '.hc-vcard'],
  ['play circle', '.bigplay .bpc', '.hc-bigplay-mark', '.hc-bigplay-mark'],
  ['watch words', '.bigplay b', '.hc-bigplay b', '.hc-bigplay b'],
  ['watch line', '.bigplay small', '.hc-bigplay small', '.hc-bigplay small'],
  ['begin', '.bnote .btn, .bnote .ghost', '.hc-out-begin .ds-btn', null],
  ['begin time', '.bnote small', '.hc-out-begin .ds-btn-note-text', null],
  ['close', '.tbar .xclose', '.ds-guide-close', '.ds-guide-close'],
  // 'step words' (M7b's .tbar .sm, "Step n of 4" and "Project n of 7") is gone since NEXT.md 8 Dec 00:00, item 3.
  ['progress', '.prog', '.ds-guide-pct-track', '.ds-guide-pct-track'],
  ['eyebrow', '.eyebrow', '.ds-guide-label', '.ds-guide-label'],
  ['nudge', '.nudge', '.ds-guide-nudge', '.ds-guide-nudge'],
  ['textarea', 'textarea.box', '.ds-guide-body textarea', '.ds-guide-body textarea'],
  ['field label', '.flab', '.hc-flab, .hc-dates .ds-label-row-text, .hc-ctl--card .ds-label-row-text', '.hc-flab, .hc-dates .ds-label-row-text, .hc-ctl--card .ds-label-row-text'],
  ['add row', '.addr', '.ds-rowlist-add', '.ds-rowlist-add'],
  ['weights', '.wts', '.hc-weights', '.hc-weights'],
  ['dates', '.dts', '.hc-dates', '.hc-dates'],
  ['month box', '.dts .dd', '.hc-dates .ds-dd', '.hc-dates .ds-dd'],
  ['exact date', '.dts + .lk, [data-a="exact"]', '.hc-exact .ds-link', '.hc-exact .ds-link'],
  ['next', '.stepfoot .btn', '.ds-guide-next', '.ds-guide-next'],
  // 'foot back' (M7b's .stepfoot .lk): Back is the chevron at the top left since NEXT.md 8 Dec 00:00, item 3 (rule 29o).
  ['meta', '.meta', '.hc-meta--open', '.ds-open-line .hc-meta'],
  ['pdf', '.act .btn', '.hc-out-act .ds-btn', '.ds-open-act .ds-btn'],
  ['headline', '.headl', '.hc-headl', '.hc-headl'],
  ['headline line', '.headl2', '.hc-headl2', '.hc-headl2'],
  ['card label', '.chead .t2', '.hc-chead .ds-label', '.hc-chead .ds-label'],
  ['card edit', '.chead .lk', '.hc-card-edit', '.hc-card-edit'],
  ['line box', '.ctl .dd', '.hc-ctl--card .ds-dd', '.hc-ctl--card .ds-dd'],
  ['example end', '.endb .btn', '.hc-out-end .ds-btn', '.hc-end .ds-btn'],
];
// A panel's own parts (the Quick guide and Who can see this?), measured inside the panel alone.
const PANEL_ONE = [
  ['panel title', '.shh h2', '.ds-dialog-title'],
  ['panel close', '.shh .xclose', '.ds-dialog-head .ds-icon-btn'],
  ['guide card', '.vcard', '.hc-vcard'],
  ['captions', '.capbar', '.hc-capbar'],
  ['player controls', '.vpc', '.hc-vcontrols'],
  ['who line', '.whon', '.ds-who-line'],
];
const PANEL_MANY = [
  ['answers', '.pick', '.ds-answer'],
];
const ONE_PARTS = ONE;
const MANY = [
  ['cards', '.card', '.hc-card', '.hc-card'],
  ['rows', '.rw', '.ds-rowlist-row', '.ds-rowlist-row'],
  ['weight rows', '.wrow', '.hc-weight', '.hc-weight'],
  ['answers', '.pick', '.ds-guide .ds-answer', '.ds-guide .ds-answer'],
  ['projects', '.prow:not(.h)', '.hc-prow:not(.hc-prow--head)', '.hc-prow:not(.hc-prow--head)'],
  ['factors', '.csfr', '.hc-csfr', '.hc-csfr'],
  ['questions', '.qi', '.hc-qi', '.hc-qi'],
  ['keep', '.kp', '.hc-out-kp', null],
  ['intro lines', '.exb p', '.hc-example-intro p', '.hc-example-intro p'],
];
const MANY_PARTS = MANY;

/** Runs in either page: each part's box from the column's content box, and its look. */
function measure({ pairs, many, side, column, titleAnchor, panel }) {
  const vis = (el) => { const b = el.getBoundingClientRect(); const s = getComputedStyle(el); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && !el.closest('.sim, [hidden]'); };
  // panel: the selector of the panel on top; everything is read inside it, from its own corner.
  const scope = panel ? [...document.querySelectorAll(panel)].filter(vis).pop() : (side === 'mock' ? document.querySelector('#fr') : document);
  if (!scope) return null;
  const col = panel ? scope : [...scope.querySelectorAll(column)].filter(vis).pop();
  if (!col) return null;
  const cs = getComputedStyle(col);
  const cb = col.getBoundingClientRect();
  const ox = cb.left + parseFloat(cs.paddingLeft);
  let oy = cb.top + parseFloat(cs.paddingTop);
  // The inside's results and example have Back over the title where the outside has the crosshair: from the title.
  if (titleAnchor) { const t = [...scope.querySelectorAll(titleAnchor)].find(vis); if (t) oy = t.getBoundingClientRect().top; }
  const box = (el) => {
    const b = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return {
      x: b.left - ox, y: b.top - oy, w: b.width, h: b.height,
      font: s.fontFamily.split(',')[0].replace(/["']/g, '').trim(), size: s.fontSize, weight: s.fontWeight, colour: s.color,
      fill: s.backgroundColor, edge: s.borderTopWidth === '0px' || s.borderTopStyle === 'none' ? 'none' : s.borderTopColor, case: s.textTransform,
    };
  };
  const at = side === 'mock' ? 1 : 2;
  const one = {};
  for (const p of pairs) { const sel = p[at]; if (!sel) continue; const el = [...scope.querySelectorAll(sel)].find(vis); if (el) one[p[0]] = box(el); }
  const mny = {};
  for (const p of many) { const sel = p[at]; if (sel) mny[p[0]] = [...scope.querySelectorAll(sel)].filter(vis).map(box); }
  return { one, many: mny };
}

// ---------------------------------------------------------------- the screens
const DONE = { complete: true, step: { screen: 'done' } };
const rows = (p) => p.locator('button.hc-prow').first().waitFor({ timeout: 15000 });
const begin = async (p) => { await p.getByRole('button', { name: 'Begin the Health Check' }).click(); await p.locator('.hc-out-q').waitFor({ timeout: 10000 }); };
// [id, the mock-up's screen, script after it, the outside page's options and how to reach it, the inside's draft step ('results', 'example' or none)]
const SCREENS = [
  ['welcome', 'welcome', null, { watched: false }, async () => {}],
  ['welcome once watched', 'welcome', 'window.__st && (window.__st.watched = true); window.__render && window.__render()', {}, async () => {}],
  ['email and code', 'signin', null, {}, begin],
  ['return visit', 'ret', null, { step: STEPS.objective }, async (p, s) => { await signIn(p, s); await p.locator('.ds-guide-close').click(); await p.getByRole('button', { name: 'Pick up where you left off' }).waitFor({ timeout: 10000 }); await sleep(5500); }],
  ['objective', 'objective', null, { step: STEPS.objective }, signIn, { screen: 'objective' }],
  ['Success Factors', 'csf', null, { step: STEPS.csf }, signIn, { screen: 'csf' }],
  ['weights', 'weight', null, { step: STEPS.weight }, signIn, { screen: 'weight' }],
  ['projects', 'projects', null, { step: STEPS.projects }, signIn, { screen: 'projects' }],
  ['contribution', 'contrib', null, { step: STEPS.contrib }, signIn, STEPS.contrib],
  ['when', 'when', null, { step: STEPS.when }, signIn, STEPS.when],
  ['progress', 'progress', null, { step: STEPS.progress }, signIn, STEPS.progress],
  ['resource required', 'resource', null, { step: STEPS.resource }, signIn, STEPS.resource],
  ['results', 'results', null, { ...DONE, height: 3400 }, async (p, s) => { await signIn(p, s); await rows(p); }, 'results'],
  ['example report', 'example', null, { height: 3400 }, async (p) => { await begin(p); await p.getByRole('button', { name: 'See an example report' }).click(); await rows(p); }, 'example'],
  ['Quick guide', 'video', null, DONE, async (p, s) => { await signIn(p, s); await rows(p); await p.locator('.hc-out-t1 .ds-play').click(); await p.locator(`${DIALOG} .hc-vcard`).waitFor({ timeout: 10000 }); await sleep(700); }],
  ['who can see this', 'who', null, { step: STEPS.objective }, async (p, s) => { await signIn(p, s); await p.locator('.ds-guide-question .ds-who:not(.ds-play)').click(); await p.locator(DIALOG).waitFor({ timeout: 10000 }); await sleep(700); }],
];

// ---------------------------------------------------------------- the differences that are meant, each with its reason
// side: 'outside' | 'inside' | any; screen and part: regexes; key: x, w, h, gap (the space above), or a style;
// upTo: for a size, the largest difference allowed in px. Built from HB's (Step 1) and HF's (Step 5) reports.
const ALLOW = [
  // The page and its frame
  { part: /^title$/, key: 'colour', screen: /./, why: 'the mock-up’s crosshair and title sit in a link the browser colours its own blue; the app’s title is the text colour, as the reference draws it' },
  { side: 'inside', part: /^(title|meta|pdf)$/, key: /^(x|gap|w)$/, screen: /results|example/, upTo: 40, why: 'inside, the opening is the portal’s PageOpening (Back over the title, the menu column beside it): M7 keeps the portal’s frame, 52.2 its own' },
  { side: 'inside', part: /^cards$/, key: 'w', screen: /results|example/, upTo: 120, why: 'inside, the cards take the portal panel’s column (52.2’s own width on a laptop, the frame’s padding on a phone)' },
  // Fix list 2 (Tim, 1 Dec): every list-foot add row runs the list's width with the reference's line above it, so "Add a
  // Success Factor" and "Add a project" are as wide as the list (its words and plus where 52.2 draws them).
  { part: /^add row$/, key: 'w', screen: /Success Factors|projects/, why: 'fix list 2: a list-foot add row runs the list’s width with the reference’s line above it' },
  // The inside's own differences, as M7 approved them
  { side: 'inside', part: /^step words$/, key: /^(x|w)$/, screen: /objective|Success Factors|weights|projects/, upTo: 6, why: 'inside, the team’s name is its first step (M7), so the list questions read “Step 2 of 5” where the outside’s read “Step 1 of 4”' },
  { side: 'inside', part: /^(cards|keep)$/, key: /^(h|count)$/, screen: /results/, upTo: 200, why: 'inside, Versions is the card after Questions to start with (M7, drawn as 52.2’s Keep your results card); results are kept on the account, so there is no Keep your results' },
  // Edges people rely on: CLAUDE.md design rule 8a (3 to 1), the lead's call of Polish 1 Stage A
  { part: /./, key: 'edge', screen: /./, why: 'box and answer edges take --field-line (3 to 1, rule 8a) where the reference draws the fainter --line (the lead’s call, Polish 1 Stage A)' },
  { part: /^(email box|textarea|rows|month box|line box)$/, key: 'h', screen: /./, upTo: 4, why: 'boxes are --field-h (56px, 52px on a phone) with the stronger edge inside; the reference’s box is drawn 1px edge outside its 54px' },
  // Words the portal says its own way
  { part: /^who line$/, key: /^(h|gap)$/, screen: /email and code/, upTo: 26, why: '“your coach” before sign-in (HA’s choice, kept by HB): the longer line wraps to two on a phone' },
  { part: /^(submit|legal)$/, key: 'gap', screen: /email and code/, upTo: 24, why: 'follows the who line’s second line on a phone' },
  // Legal amend (Tim, 3 Dec): "Health data notice (US)" sits beside the Privacy Policy, so the legal links take a second row.
  { part: /^legal$/, key: 'h', screen: /email and code|return visit/, upTo: 44, why: 'the legal amend of 3 Dec adds “Health data notice (US)” beside the Privacy Policy, so the links wrap onto a second row' },
  { part: /^(begin|begin time)$/, key: /^(w|x)$/, screen: /welcome/, upTo: 4, why: 'Begin, outlined, draws its hairline as an inset shadow (rule 4a: the buttons’ one look) inside the same 18px sides, where the reference’s .ghost has a 1px border outside them: 3.7px narrower, and the time beside it moves with it' },
  { part: /^begin time$/, key: 'colour', screen: /welcome/, why: 'the time beside Begin is --text-2 (13px grey reaches 4.5 to 1, Polish 1 Stage B), where the reference’s .bnote small is the paler --ph' },
  { part: /^(email label|field label)$/, key: 'w', screen: /./, why: 'the label is measured by its own words (the shared FieldLabel’s row), where the reference’s label is a block as wide as its column: same left edge, same words' },
  // The results and the example
  { part: /^(line box|field label)$/, key: 'gap', screen: /results/, upTo: 8, why: 'the chart card’s ⓘ (44px round its 13px label) and “Important means above” (44px round its 40px box) are 16px apart, not the reference’s 8px, so no two tap areas overlap (HB, Step 1; outside.css)' },
  { part: /^cards$/, key: 'h', screen: /results|example/, upTo: 8, why: 'the chart card follows the 8px above “Important means above”' },
  { part: /^line box$/, key: 'w', screen: /example|results/, upTo: 8, why: 'the shared Dropdown is as wide as its words with 18px sides and 20px before its chevron, where the reference’s .dd has 16px; Sort by’s longest choice makes it 8px wider' },
  { part: /^(cards|example end)$/, key: /^(h|gap)$/, screen: /results|example/, upTo: 60, phone: true, why: 'on a phone the Projects card follows its rows (HA’s choice, below)' },
  // The guided steps
  { part: /^(weight rows|weights|next|foot back)$/, key: /^(h|gap)$/, screen: /weights/, upTo: 120, why: 'on a laptop the joined switch’s parts are equal (Tim’s walk of Stage B, 26 Nov: .ds-seg--equal), so it is 433px where the reference’s word-width switch is 314px, and each Success Factor’s name beside it wraps onto more lines' },
  { part: /^weight rows$/, key: /^(h|gap)$/, screen: /weights/, upTo: 130, phone: true, why: 'on a phone the three levels are answer rows: the portal’s joined switch has equal parts, and equal parts that won’t fit become rows (Tim, 26 Nov; Stage C)' },
  { part: /^(weights|next|foot back)$/, key: /^(h|gap)$/, screen: /weights/, upTo: 520, phone: true, why: 'follows the weight rows' },
  { part: /^answers$/, key: 'count', screen: /weights/, phone: true, why: 'the weight rows’ answer rows (three for each Success Factor) are the portal’s answer boxes' },
  { part: /^projects$/, key: /^(h|gap)$/, screen: /results|example/, upTo: 24, phone: true, why: 'phone project rows: a 128px label, a 56px bar and 8px gaps, so each label stays on one line (HA’s choice, kept by HB)' },
  { part: /^(nudge|eyebrow|question)$/, key: 'gap', screen: /./, upTo: 4, why: 'the question at 20px on the portal’s 1.35 line (GuidedTool), the reference’s at 1.3' },
  { part: /^chart$/, key: /./, screen: /results|example/, why: 'the chart’s meanings sit behind the ⓘ beside its label (the reference’s “How to read the chart” link is the portal’s ExplainInfo, CLAUDE.md Explanations)' },
  // The toast's Undo has a 44px tap area (HA's choice); the Quick guide panel and the eye panel are the shared ones.
  // The two panels are the portal's shared ones (SlidePanel; the one Who can see this? panel for every eye, CLAUDE.md
  // 26 Oct rule 7), which every other page uses too: they keep their own measures. Listed for Tim in Step 6's report.
  { part: /^panel title$/, key: 'w', screen: /Quick guide|who can see this/, why: 'the panel’s title is measured by its words; the reference’s h2 is a block as wide as the head' },
  { part: /^(panel close|panel title|guide card|captions|player controls)$/, key: /^(x|w|h|gap)$/, screen: /Quick guide/, upTo: 36, why: 'the shared wide SlidePanel: a 68px head with 24px sides (the reference’s sheet: 72px, 28px sides; a phone’s 99px head under its status bar), so the card sits 4px further left and is 8px wider' },
  { part: /^(panel close|panel title|who line|answers)$/, key: /^(x|w|gap)$/, screen: /who can see this/, upTo: 48, why: 'the shared Who can see this? panel: on a phone 16px sides and no status bar (the reference: 20px, under its 47px status bar)' },
  { part: /^answers$/, key: 'h', screen: /who can see this/, upTo: 4, why: 'the shared panel’s answer rows are M9’s 52px, where 52.2 draws 56px' },
  { part: /^who line$/, key: /^(h|size)$/, screen: /who can see this/, upTo: 5, why: 'the shared panel’s line under the answers is 16px (M9), where 52.2 draws 13px grey' },
];

const allowed = (side, screen, part, key, diff, width) => ALLOW.find((a) => (!a.side || a.side === side) && a.screen.test(screen) && a.part.test(part) && (!a.phone || width <= 600)
  && (typeof a.key === 'string' ? a.key === key : a.key.test(key)) && (a.upTo == null || Math.abs(diff) <= a.upTo));

// ---------------------------------------------------------------- comparing
function differences(mock, app, isPanel = false) {
  const [ONE, MANY] = isPanel ? [PANEL_ONE, PANEL_MANY] : [ONE_PARTS, MANY_PARTS];
  const list = [];
  const order = Object.keys(mock.one).filter((k) => app.one[k]).sort((a, b) => mock.one[a].y - mock.one[b].y);
  for (const [name] of ONE) {
    const x = mock.one[name];
    const y = app.one[name];
    if (!x && !y) continue;
    if (!x || !y) { list.push({ part: name, key: 'only', text: `only in ${x ? 'the mock-up' : 'the app'}` }); continue; }
    const prev = order[order.indexOf(name) - 1];
    const gapMock = prev ? x.y - mock.one[prev].y : x.y;
    const gapApp = prev ? y.y - app.one[prev].y : y.y;
    for (const [key, a, b] of [['x', x.x, y.x], ['w', x.w, y.w], ['h', x.h, y.h], ['gap', gapMock, gapApp]]) {
      if (Math.abs(a - b) > 2.05) list.push({ part: name, key, diff: b - a, text: `${key} ${a.toFixed(1)}→${b.toFixed(1)}${key === 'gap' ? ` (from ${prev || 'the top'})` : ''}` });
    }
    for (const key of ['font', 'size', 'weight', 'colour', 'fill', 'edge', 'case']) if (x[key] !== y[key]) list.push({ part: name, key, text: `${key} ${x[key]}→${y[key]}` });
  }
  for (const [name] of MANY) {
    const xs = mock.many[name] || [];
    const ys = app.many[name] || [];
    if (!xs.length && !ys.length) continue;
    if (xs.length !== ys.length) list.push({ part: name, key: 'count', text: `count ${xs.length}→${ys.length}` });
    for (let i = 0; i < Math.min(xs.length, ys.length); i += 1) {
      const gm = i ? xs[i].y - xs[i - 1].y - xs[i - 1].h : null;
      const ga = i ? ys[i].y - ys[i - 1].y - ys[i - 1].h : null;
      for (const [key, a, b] of [['x', xs[i].x, ys[i].x], ['w', xs[i].w, ys[i].w], ['h', xs[i].h, ys[i].h], ...(i ? [['gap', gm, ga]] : [])]) {
        if (Math.abs(a - b) > 2.05) list.push({ part: name, key, diff: b - a, text: `[${i}] ${key} ${a.toFixed(1)}→${b.toFixed(1)}` });
      }
    }
  }
  return list;
}

const draftRows = (step) => {
  const r = m7Row('lt3', null);
  if (step === 'results' || step === 'example') return [r];
  return [{ ...r, status: 'draft', draft: true, form_data: { ...r.form_data, step, data: { ...r.form_data.data, completedAt: undefined } } }];
};

const report = [];
const table = [];
let failures = 0;
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  for (const [id, mockScreen, mockJs, opts, reach, inside] of SCREENS) {
    for (const width of WIDTHS) {
      for (const mode of MODES) {
        for (const side of SIDES) {
          if (side === 'inside' && !inside) continue;
          const tag = `${side}, ${id}, ${width} ${mode}`;
          if (ONLY && !ONLY.test(tag)) continue;
          try {
            const isPanel = /Quick guide|who can see/.test(id);
            // The inside's results and example are measured from the title on both sides (Back sits over it inside).
            const anchor = side === 'inside' && (inside === 'results' || inside === 'example');
            const m = await mockPage(browser, mode, width, mockScreen, mockJs);
            const mock = await m.page.evaluate(measure, isPanel
              ? { pairs: PANEL_ONE, many: PANEL_MANY, side: 'mock', panel: '#fr .sheet' }
              : { pairs: ONE, many: MANY, side: 'mock', column: '#fr .col', titleAnchor: anchor ? '.t1' : null });
            await m.ctx.close();
            let app;
            if (side === 'outside') {
              const b = await appPage(browser, width, mode, opts);
              await reach(b.page, b.session);
              await b.page.mouse.move(2, 2);
              await sleep(500);
              app = await b.page.evaluate(measure, isPanel
                ? { pairs: PANEL_ONE, many: PANEL_MANY, side: 'app', panel: DIALOG }
                : { pairs: ONE, many: MANY, side: 'app', column: '.hc-out-col, .ds-guide-col' });
              if (process.env.SHOTS) await b.page.screenshot({ path: join(out, `${tag.replace(/[^a-z0-9]+/gi, '-')}.png`), fullPage: true });
              await b.ctx.close();
            } else {
              const b = await insidePage(browser, width, mode, { rows: draftRows(inside), dir: join(out, 'auth'), scale: width <= 600 ? 2 : 1, height: anchor ? 3400 : undefined });
              await open(b.page, inside === 'example' ? `${BASE}/example` : `${BASE}/version/${IDS.lt3}`);
              await b.page.mouse.move(2, 2);
              await sleep(600);
              app = await b.page.evaluate(measure, { pairs: ONE.map(([n, mk, , i]) => [n, mk, i]), many: MANY.map(([n, mk, , i]) => [n, mk, i]), side: 'app', column: '.ds-guide-col, main.hc-in-page', titleAnchor: anchor ? '.ds-open-title' : null });
              await b.ctx.close();
            }
            if (!mock || !app) { failures += 1; table.push(`${tag}: FAIL, the screen wasn’t found (${mock ? 'app' : 'mock-up'})`); continue; }
            const diffs = differences(mock, app, isPanel);
            const meant = [];
            const wrong = [];
            for (const d of diffs) {
              const a = allowed(side, id, d.part, d.key, d.diff ?? 0, width);
              (a ? meant : wrong).push(`${d.part}: ${d.text}${a ? ` — ${a.why}` : ''}`);
            }
            if (wrong.length) failures += 1;
            table.push(`${tag}: ${wrong.length ? `FAIL, ${wrong.length} to look at` : 'matches'}${meant.length ? `; ${meant.length} meant` : ''}`);
            report.push(`\n=== ${tag}`, ...wrong.map((d) => `  FAIL  ${d}`), ...meant.map((d) => `  meant ${d}`));
          } catch (e) {
            failures += 1;
            table.push(`${tag}: FAIL, ${e.message.split('\n')[0].slice(0, 160)}`);
          }
        }
      }
    }
  }
} finally {
  await browser.close();
}
writeFileSync(join(out, 'compare-report.txt'), report.join('\n'));
writeFileSync(join(out, 'compare-table.txt'), table.join('\n'));
for (const t of table) console.log(t);
console.log(`${table.length - failures} of ${table.length} match M7b version 52.2 (or differ only as ALLOW says). Report: ${join(out, 'compare-report.txt')}`);
process.exit(failures ? 1 : 0);

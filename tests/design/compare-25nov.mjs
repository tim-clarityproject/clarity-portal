// The built pages against the 25 Nov reference and example pages (Polish 1's specification: CLAUDE.md, "The 25 Nov 2026
// design reference wins"), part by part, as tests/healthcheck/compare-m7b.mjs measures the Health Check against M7b
// 52.2. Replaces tests/phase8/compare-m9.mjs (M9) and part 6 of tests/phase4/nav.mjs (M3), which measured against the
// mock-ups the 25 Nov reference replaced (Polish 1, Stage E; Tim's Stage D answer, "Out-of-date comparisons").
//
//   node --import ./tests/scores/register.mjs tests/design/compare-25nov.mjs <folder>
//   ONLY=<regex on page, width and mode>  WIDTHS=1280,390  MODES=light,dark
//   EXAMPLES_FILE=<path>   (default ~/Downloads/clarity-phase-6a/example-pages-25nov.html)
//   REFERENCE_FILE=<path>  (default ~/Downloads/clarity-phase-6a/design-reference-25nov.html)
//   APP_URL (the app on this machine), LOCAL_SUPABASE_URL (the local stand-in, tests/target.mjs)
//
// Two halves:
//   pages     each example page the portal builds (Sign-in, Home, Dashboard, the Daily plan's first step, My Account,
//             coach Today and coach Calendar) beside the built page, signed in on the LOCAL STAND-IN through its
//             /__session (never the hosted project). The words differ (the example's Sam is invented, the stand-in's
//             people are others), so a part is compared only where its look doesn't follow its words: each part
//             names the measures it is held to (place, size, font, colours, edge, corners, case);
//   controls  the reference's controls (the main button, an outlined button, a box, the switch, a tick box, answer
//             boxes, the joined switch, a card) against the same control on a built page: size, corners, font,
//             colours and edge.
// Places are measured from the page column's content box on each side (the example's `.main`, the sign-in form, the
// tool's column; the portal's frame column, `.si-col`, `.ds-tool`), and a gap is the space from the part above it.
// Anything over 2px, or any style that differs, fails unless ALLOW lists it with its reason.
//
// Both sides use the portal's own fonts: the mock-ups' DM Sans (they name it but carry no file) is answered with the
// portal's variable file (src/styles/dm-sans.css's), their Nekst is their own. Nothing leaves the machine: the app's
// every request off this machine is stopped, and the mock-ups are served from memory.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { LOCAL_URL, LOCAL_ACCOUNTS } from '../target.mjs';

const out = process.argv[2] || join(process.cwd(), 'tmp-compare-25nov');
mkdirSync(out, { recursive: true });
const APP = (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '');
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
const WIDTHS = (process.env.WIDTHS || '1280,390').split(',').map(Number);
const MODES = (process.env.MODES || 'light,dark').split(',');
const DIR = join(homedir(), 'Downloads', 'clarity-phase-6a');
const EXAMPLES_FILE = process.env.EXAMPLES_FILE || join(DIR, 'example-pages-25nov.html');
const REFERENCE_FILE = process.env.REFERENCE_FILE || join(DIR, 'design-reference-25nov.html');
const DM_SANS = join(process.cwd(), 'node_modules', '@fontsource-variable', 'dm-sans', 'files', 'dm-sans-latin-opsz-normal.woff2');
const local = (u) => { try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(u).hostname); } catch { return false; } };
if (!local(APP) || !local(LOCAL_URL)) { console.error('The comparison runs on this machine only (the local stand-in and a local server).'); process.exit(2); }

const WHO = { client: LOCAL_ACCOUNTS.TEST_CLIENT_EMAIL, coach: LOCAL_ACCOUNTS.TEST_COACH_OWNER_EMAIL };
const sessions = {};
async function sessionOf(who) {
  if (!sessions[who]) {
    const r = await fetch(`${LOCAL_URL}/__session?email=${encodeURIComponent(WHO[who])}`);
    if (!r.ok) throw new Error(`the stand-in has no session for the ${who}`);
    sessions[who] = await r.json();
  }
  return sessions[who];
}

// ---------------------------------------------------------------- the mock-ups, with the portal's own DM Sans
const FONT_FACE = "<style>@font-face{font-family:'DM Sans';font-style:normal;font-weight:100 1000;src:url(http://mock.local/dm-sans.woff2) format('woff2-variations')}</style>";
const withFont = (file) => readFileSync(file, 'utf8').replace('<head>', `<head>${FONT_FACE}`);
const MOCKS = { examples: withFont(EXAMPLES_FILE), reference: withFont(REFERENCE_FILE) };

async function mockPage(browser, which, { mode, phone, page: pg, js }) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1100 }, colorScheme: mode, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  await ctx.route('**/*', (r) => {
    const url = r.request().url();
    if (url === 'http://mock.local/dm-sans.woff2') return r.fulfill({ status: 200, contentType: 'font/woff2', body: readFileSync(DM_SANS) });
    if (url.startsWith('http://mock.local/')) return r.fulfill({ status: 200, contentType: 'text/html', body: MOCKS[which] });
    return /^(data|blob):/.test(url) ? r.continue() : r.abort();
  });
  const page = await ctx.newPage();
  await page.goto(`http://mock.local/${which}.html`);
  await page.evaluate(() => document.fonts.ready);
  await page.click(`#themeSeg button[data-v="${mode}"]`);
  if (phone) await page.click('#widthSeg button[data-v="phone"]');
  if (pg) await page.click(`#pages a[data-p="${pg}"]`);
  if (js) await page.evaluate(js);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  await page.waitForTimeout(300);
  return { ctx, page };
}

async function appPage(browser, { width, mode, who, route, wait }) {
  const phone = width <= 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1, colorScheme: mode, reducedMotion: 'reduce', locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' });
  // Nothing leaves this machine, and nothing is saved: the stand-in answers reads, every write is answered here.
  await ctx.route('**/*', (r) => {
    const req = r.request();
    const url = req.url();
    if (/^(data|blob):/.test(url)) return r.continue();
    if (!local(url)) return r.abort('blockedbyclient');
    if (/\/(functions\/v1|api)\//.test(url)) return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    if (/\/rest\/v1\//.test(url) && !/\/rpc\//.test(url) && !['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    return r.continue();
  });
  await ctx.addInitScript((m) => { try { localStorage.setItem('clarity-colour-mode', m); } catch { /* the device's mode */ } }, mode);
  if (who) {
    const v = JSON.stringify(await sessionOf(who));
    await ctx.addInitScript((s) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', s); } catch { /* none */ } }, v);
  }
  // The example pages are drawn by day: the portal's pages change with the clock (Sleep wind down from 21:00 to 03:00
  // becomes Home's main button, with "Not tonight"), so a client's page is measured at 19:00, today's or yesterday's
  // (the coach's pages follow their own seeded day).
  if (!/^\/coach/.test(route)) {
    const at = new Date();
    if (at.getHours() < 19) at.setDate(at.getDate() - 1);
    at.setHours(19, 0, 0, 0);
    await ctx.clock.install({ time: at });
  }
  const page = await ctx.newPage();
  await page.goto(APP + route, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
  await page.waitForSelector(wait, { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  await page.mouse.move(1, 1);
  await page.waitForTimeout(700);
  return { ctx, page };
}

// ---------------------------------------------------------------- the parts
// [name, the example's selector, the portal's selector, the measures it is held to, { in: a part it sits inside }]
// x: left edge from the column; w, h: size; gap: the space from the bottom of the part above it in the list (or, with
// `in`, from the top of that part); r: corners; and the styles font, size, weight, colour, fill, edge, case.
const STYLE = ['font', 'size', 'weight', 'colour', 'case'];
const OPENING = [
  ['label', '.pg:not([hidden]) .open .eyebrow', '.ds-open-label', ['x', ...STYLE]],
  ['title', '.pg:not([hidden]) .open .t1', '.ds-open .ds-page-title', ['x', 'gap', ...STYLE]],
  ['line', '.pg:not([hidden]) .open .lead', '.ds-open .ds-open-line', ['x', ...STYLE]],
  ['main button', '.pg:not([hidden]) .open .act .btn', '.ds-open-act .ds-btn--primary', ['x', 'gap', 'h', 'r', 'fill', ...STYLE]],
  ['card', '.pg:not([hidden]) .card', '.ds-frame-main .ds-card', ['x', 'gap', 'r', 'fill', 'edge']],
  ['card label', '.t2', '.ds-label', ['x', 'gap', ...STYLE], { in: 'card' }],
];
const FRAME = [
  ['panel', '#app', '.ds-frame', ['r', 'edge', 'fill'], { laptop: true }],
  ['menu column', '#side', '.ds-frame-side', ['w'], { laptop: true }],
  ['menu item', '#side .mi:not(.on)', '.ds-frame-side .ds-mi:not([aria-current=page])', ['h', 'r', ...STYLE], { laptop: true }],
  ['menu item, the page you’re on', '#side .mi.on', '.ds-frame-side .ds-mi[aria-current=page]', ['h', ...STYLE], { laptop: true }],
  ['menu button', '.phead .mbtn', '.ds-frame-phead .ds-mbtn, .hdr-frame .ds-mbtn, .cc-header .ds-mbtn', ['w', 'h'], { phone: true }],
];
const PAGES = [
  { id: 'sign-in', mock: 'signin', who: null, route: '/auth/login', wait: '.si-col', column: ['#f-signin', '.si-col'], parts: [
    ['title', '#f-signin .t1', '.si-ttl', ['size', 'font', 'weight', 'colour', 'case']],
    ['email box', '#em', '.si-col .si-inp', ['x', 'w', 'h', 'r', 'fill', 'size']],
    ['sign in', '#go-code', '.si-btn', ['x', 'w', 'h', 'r', 'fill', ...STYLE]],
    ['or', '#f-signin .or', '.si-or', ['gap', 'size', 'colour']],
    ['Google', '#f-signin .ghost.full', '.si-google', ['x', 'w', 'h', 'r', 'size', 'weight', 'colour']],
    ['forgotten', '#f-signin .lk.c', '.si-link', ['size', 'colour']],
    ['brand', '.pg[data-page=signin] .o-foot', '.si-brand', ['size', 'font', 'case', 'colour']],
  ] },
  { id: 'home', mock: 'home', who: 'client', route: '/welcome', wait: '.ds-open .ds-page-title', parts: [...OPENING, ...FRAME] },
  { id: 'dashboard', mock: 'dash', who: 'client', route: '/dashboard', wait: '.ds-open .ds-page-title', parts: OPENING },
  { id: 'my account', mock: 'acct', who: 'client', route: '/my-account', wait: '.ds-open .ds-page-title', parts: [
    ...OPENING.filter(([n]) => /^(title|line)$/.test(n)),
    ['tab', '#acctTabs a:not(.on)', '.acct-tabs .ds-tab:not([aria-selected=true])', ['h', ...STYLE]],
    ['tab chosen', '#acctTabs a.on', '.acct-tabs .ds-tab[aria-selected=true]', ['h', ...STYLE]],
    ['field label', '.acpane:not([hidden]) .field label', '.ds-textbox-field .ds-label-row-text', ['x', ...STYLE]],
    ['box', '.acpane:not([hidden]) .field .box', '.ds-textbox-field .ds-field', ['x', 'h', 'r', 'fill', 'edge', 'size']],
  ] },
  { id: 'daily plan', mock: 'tool', who: 'client', route: '/daily-plan', wait: '.ds-tool-q', column: ['.pg[data-page=tool]', '.ds-tool'], parts: [
    ['close', '#t-close', '.ds-tool-x', ['w', 'h']],
    // 'step words' (#t-step, "Step 2 of 3") is gone from the portal since NEXT.md 8 Dec 00:00, item 3: the progress line shows it.
    ['progress', '.pg[data-page=tool] .prog', '.ds-tool-prog', ['x', 'w', 'h']],
    ['eyebrow', '.tstep:not([hidden]) .eyebrow', '.ds-tool-step-body .ds-open-label', ['x', 'gap', ...STYLE]],
    ['question', '.tstep:not([hidden]) h1.q', '.ds-tool-q', ['x', 'gap', 'size', 'weight', 'colour', 'font']],
    ['counter', '#hrs', '.ds-tool .ds-count', ['h', 'r']],
    ['answer', '#qual button:not(.on)', '.ds-tool .ds-answer:not([aria-checked=true])', ['h', 'r', 'edge', 'size', 'colour']],
    ['next', '#t-next', '.ds-tool-foot .ds-btn--primary', ['h', 'r', 'fill', ...STYLE]],
    ['skip', '#t-skip', '.ds-tool-foot .ds-more', ['size', 'colour']],
  ] },
  { id: 'coach today', mock: 'today', who: 'coach', route: '/coach', wait: '.ds-open .ds-page-title', parts: [...OPENING, ...FRAME.filter(([n]) => !/My Mission/.test(n))] },
  { id: 'coach calendar', mock: 'cal', who: 'coach', route: '/coach/calendar', wait: '.ds-cal', parts: [
    ...OPENING.filter(([n]) => /^(title|line|main button)$/.test(n)),
    ['day', '#cal button:not(.out):not(.sel):not(.today)', '.ds-cal .ds-cal-day:not(.ds-cal-day--out):not(.ds-cal-day--today):not([aria-pressed=true])', ['size', 'colour', 'r']],
    ['today', '#cal button.today', '.ds-cal .ds-cal-day--today', ['size', 'colour']],
  ] },
];

// The reference's controls, each beside the same control on a built page: [name, reference selector, page, portal selector, measures].
const CONTROLS = [
  ['main button', '#ref .btn:not(:disabled)', 'home', '.ds-open-act .ds-btn--primary', ['h', 'r', 'fill', 'size', 'weight', 'colour', 'font']],
  ['square outlined button', '#ref .ghost.sq', 'coach calendar', '.ds-calbar-nav .ds-btn--outline', ['w', 'h', 'r', 'fill', 'colour']],
  ['box', '#ref input.box', 'my account', '.ds-textbox-field .ds-field', ['h', 'r', 'fill', 'edge', 'size', 'colour', 'font']],
  ['answer box', '#ref .choices button:not(.on)', 'daily plan', '.ds-tool .ds-answer:not([aria-checked=true])', ['h', 'r', 'fill', 'edge', 'size', 'colour']],
  ['joined switch', '#ref .seg:not(.sm)', 'coach calendar', '.ds-calbar .ds-seg', ['h', 'r']],
  ['card', '#ref .card', 'home', '.ds-frame-main .ds-card', ['r', 'fill', 'edge']],
  ['card label', '#ref .card .t2', 'home', '.ds-frame-main .ds-card .ds-label', ['size', 'weight', 'colour', 'case', 'font']],
];

/** Runs in either page: each part's box from the column's content box, and its look. */
function measure({ parts, column, at }) {
  const vis = (el) => { const b = el.getBoundingClientRect(); const s = getComputedStyle(el); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('[hidden]'); };
  const col = column ? [...document.querySelectorAll(column)].find(vis) : null;
  let ox = 0;
  let oy = 0;
  if (col) { const cs = getComputedStyle(col); const cb = col.getBoundingClientRect(); ox = cb.left + parseFloat(cs.paddingLeft); oy = cb.top + parseFloat(cs.paddingTop); }
  const out = {};
  const chosen = {};
  for (const p of parts) {
    // The topmost match on screen, then the leftmost (a phone puts Home's right column first, `.ds-cols--needs-first`);
    // a part `in` another is looked for inside the one chosen for that part (a card's own label).
    const within = p[4]?.in ? chosen[p[4].in] : null;
    if (p[4]?.in && !within) continue;
    const el = [...(within || document).querySelectorAll(p[at])].filter(vis).sort((u, v) => { const a = u.getBoundingClientRect(); const b = v.getBoundingClientRect(); return (a.top - b.top) || (a.left - b.left); })[0];
    if (!el) continue;
    chosen[p[0]] = el;
    const b = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    out[p[0]] = {
      x: b.left - ox, y: b.top - oy, w: b.width, h: b.height, r: s.borderTopLeftRadius,
      font: s.fontFamily.split(',')[0].replace(/["']/g, '').trim(), size: s.fontSize, weight: s.fontWeight, colour: s.color,
      fill: s.backgroundColor, edge: s.borderTopWidth === '0px' || s.borderTopStyle === 'none' ? 'none' : s.borderTopColor, case: s.textTransform,
    };
  }
  return out;
}

// ---------------------------------------------------------------- the differences that are meant, each with its reason
// page and part: regexes; key: a measure; upTo: for a size, the largest difference allowed in px; phone/laptop: only there.
const ALLOW = [
  // Edges people rely on (CLAUDE.md design rule 8a, 3 to 1; the lead's call of Polish 1 Stage A).
  { page: /./, part: /^(box|answer|answer box)$/, key: 'edge', why: 'box and answer edges take --field-line (3 to 1, rule 8a) where the reference draws the fainter --line (the lead’s call, Polish 1 Stage A)' },
  { page: /^sign-in$/, part: /^brand$/, key: 'case', why: 'the same capitals: the example types “THE CLARITY PORTAL” in capitals, the portal draws its words in capitals (text-transform)' },
  { page: /^coach today$/, part: /^card$/, key: 'gap', upTo: 240, why: 'coach Today’s opening also offers Plan my day (with Not now) beside its main button, stacked under it on a phone, and its quiet line (a recap waiting to be sent, with its link) sits before the first card when there is one; the example has neither that day' },
  // The client search (client-search.md; Tim approved 30 Nov; 077): Home's "Search everything" box sits between the
  // opening and the first card, one box (56px, 52 on a phone) and the card gap (20px), so the first card is that much lower.
  { page: /^home$/, part: /^card$/, key: 'gap', upTo: 76, why: 'Home’s Search everything box (the client search, approved 30 Nov) sits between the opening and the first card: one box and the 20px card gap' },
];
const allowed = (page, part, key, diff, width) => ALLOW.find((a) => a.page.test(page) && a.part.test(part) && (!a.phone || width <= 600) && (!a.laptop || width > 600)
  && (typeof a.key === 'string' ? a.key === key : a.key.test(key)) && (a.upTo == null || Math.abs(diff) <= a.upTo));

function differences(parts, mock, app, width) {
  const list = [];
  const order = parts.filter(([n]) => mock[n] && app[n]).map(([n]) => n);
  for (const [name, , , keys, opts = {}] of parts) {
    if (opts.laptop && width <= 600) continue;
    if (opts.phone && width > 600) continue;
    const a = mock[name];
    const b = app[name];
    if (!a && !b) continue;
    if (!a || !b) { list.push({ part: name, key: 'only', text: `only in ${a ? 'the example' : 'the portal'}` }); continue; }
    const within = opts.in && mock[opts.in] && app[opts.in] ? [mock[opts.in], app[opts.in]] : null;
    const prev = order[order.indexOf(name) - 1];
    for (const key of keys) {
      if (['x', 'w', 'h', 'gap'].includes(key)) {
        let [m, p] = [a[key], b[key]];
        if (key === 'x' && within) [m, p] = [a.x - within[0].x, b.x - within[1].x];
        if (key === 'gap') {
          if (within) [m, p] = [a.y - within[0].y, b.y - within[1].y];
          else if (prev && !opts.in) [m, p] = [a.y - (mock[prev].y + mock[prev].h), b.y - (app[prev].y + app[prev].h)];
          else continue;
        }
        if (Math.abs(m - p) > 2.05) list.push({ part: name, key, diff: p - m, text: `${key} ${m.toFixed(1)}→${p.toFixed(1)}${key === 'gap' && !within ? ` (from ${prev})` : ''}` });
      } else if (a[key] !== b[key]) list.push({ part: name, key, text: `${key} ${a[key]}→${b[key]}` });
    }
  }
  return list;
}

// ---------------------------------------------------------------- comparing
const report = [];
const table = [];
let failures = 0;
const note = (tag, diffs, width, page, both) => {
  const meant = [];
  const wrong = [];
  for (const d of diffs) {
    const a = allowed(page, d.part, d.key, d.diff ?? 0, width);
    (a ? meant : wrong).push(`${d.part}: ${d.text}${a ? ` — ${a.why}` : ''}`);
  }
  if (wrong.length) failures += 1;
  table.push(`${tag}: ${wrong.length ? `FAIL, ${wrong.length} to look at` : 'matches'} (${both.length} parts measured on both sides${meant.length ? `, ${meant.length} differences meant` : ''})`);
  report.push(`\n=== ${tag}`, `  measured: ${both.join(', ')}`);
  report.push(...wrong.map((d) => `  FAIL  ${d}`), ...meant.map((d) => `  meant ${d}`));
};

const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  for (const width of WIDTHS) {
    const phone = width <= 600;
    for (const mode of MODES) {
      const appParts = {};
      for (const pg of PAGES) {
        const tag = `${pg.id}, ${width} ${mode}`;
        if (ONLY && !ONLY.test(tag)) continue;
        try {
          const parts = pg.parts.filter(([, , , , o = {}]) => !(o.laptop && phone) && !(o.phone && !phone));
          const [mockCol, appCol] = pg.column || ['.pg:not([hidden])', '.ds-frame-main .ds-open'];
          const m = await mockPage(browser, 'examples', { mode, phone, page: pg.mock });
          const mock = await m.page.evaluate(measure, { parts, column: mockCol, at: 1 });
          await m.ctx.close();
          const a = await appPage(browser, { width, mode, who: pg.who, route: pg.route, wait: pg.wait });
          const app = await a.page.evaluate(measure, { parts, column: appCol, at: 2 });
          // The controls part reads the same open page.
          appParts[pg.id] = await a.page.evaluate(measure, { parts: CONTROLS.filter((c) => c[2] === pg.id).map(([n, r, , s, k]) => [n, r, s, k]), column: null, at: 2 });
          if (process.env.SHOTS) await a.page.screenshot({ path: join(out, `${tag.replace(/[^a-z0-9]+/gi, '-')}.png`) });
          await a.ctx.close();
          note(tag, differences(parts, mock, app, width), width, pg.id, parts.map(([n]) => n).filter((n) => mock[n] && app[n]));
        } catch (e) {
          failures += 1;
          table.push(`${tag}: FAIL, ${e.message.split('\n')[0].slice(0, 160)}`);
        }
      }
      // The reference's controls beside the built ones read above.
      const tag = `controls, ${width} ${mode}`;
      if (ONLY && !ONLY.test(tag)) continue;
      try {
        const r = await mockPage(browser, 'reference', { mode, phone });
        const ref = await r.page.evaluate(measure, { parts: CONTROLS.map(([n, s, , a, k]) => [n, s, a, k]), column: null, at: 1 });
        await r.ctx.close();
        const app = Object.assign({}, ...Object.values(appParts));
        const parts = CONTROLS.filter(([, , page]) => appParts[page]).map(([n, s, , a, k]) => [n, s, a, k]);
        note(tag, differences(parts, ref, app, width), width, 'controls', parts.map(([n]) => n).filter((n) => ref[n] && app[n]));
      } catch (e) {
        failures += 1;
        table.push(`${tag}: FAIL, ${e.message.split('\n')[0].slice(0, 160)}`);
      }
    }
  }
} finally {
  await browser.close();
}
writeFileSync(join(out, 'compare-report.txt'), report.join('\n'));
writeFileSync(join(out, 'compare-table.txt'), table.join('\n'));
for (const t of table) console.log(t);
console.log(`${table.length - failures} of ${table.length} match the 25 Nov reference and example pages (or differ only as ALLOW says). Report: ${join(out, 'compare-report.txt')}`);
process.exit(failures ? 1 : 0);

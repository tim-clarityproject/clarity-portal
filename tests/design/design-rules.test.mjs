// The lasting design check (tests/design/design-rules.mjs designProblems) read on small pages of its own, with the
// portal's real tokens and shared styles (tokens.css, buttons.css, design.css, blocks.css), so each rule is known to
// pass the 25 Nov reference's own parts and to fail what it should (polish 1, "A lasting check").
//
//   node --import ./tests/scores/register.mjs --test tests/design/design-rules.test.mjs
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { designProblems } from './design-rules.mjs';

const css = (p) => fileURLToPath(new URL(`../../src/${p}`, import.meta.url));
const STYLES = ['styles/tokens.css', 'styles/buttons.css', 'components/design/design.css', 'components/design/blocks.css', 'components/design/frame.css'].map(css);
const FONTS = "@font-face{font-family:'Nekst';src:local('Arial')}";

let browser;
let tab;
before(async () => {
  browser = await chromium.launch({ args: ['--mute-audio'] });
  tab = await browser.newPage({ viewport: { width: 1280, height: 800 } });
});
after(async () => { await browser?.close(); });

async function check(body, { phone = false, theme = 'light', extra = '', width, route = null, scale = 1, toolNames = null } = {}) {
  await tab.setViewportSize(width ? { width, height: 800 } : phone ? { width: 390, height: 844 } : { width: 1280, height: 800 });
  await tab.setContent(`<!doctype html><html data-theme="${theme}"><head><style>${FONTS} body{margin:0}</style></head><body><div class="ui-root" style="padding:20px">${body}</div></body></html>`);
  for (const path of STYLES) await tab.addStyleTag({ path });
  await tab.addStyleTag({ content: `.ui-root * { transition: none !important; animation: none !important; } ${extra}` });
  return tab.evaluate(designProblems, { phone, scale, route, toolNames });
}
const rules = (r) => r.problems.map((p) => p.split(':')[0]);

// The reference's own parts, built as the shared components draw them (the joined switch with equal parts, as
// InlineChoice gives it since Tim's walk of Stage B, item 7).
const OPENING = '<header class="ds-open"><div class="ds-open-label">Wednesday 25 November</div><h1 class="ds-page-title ds-open-title">Good morning, Sam</h1><p class="ds-open-line">Two things need you today.</p><div class="ds-open-act"><button class="ds-btn ds-btn--primary">Start my daily plan</button></div></header>';
const CARD = '<section class="ds-card"><div class="ds-card-head"><h2 class="ds-label">What needs you</h2><a class="ds-more ds-more--small" href="#"><span>View all</span></a></div><div class="ds-li"><span class="ds-li-name">Sign your coaching agreement</span><span class="ds-li-value">Fri 27 Nov</span></div><div class="ds-li"><span class="ds-li-name">Prepare for tomorrow’s session</span><span class="ds-li-value">~2 minutes</span></div></section>';
const CONTROLS = '<div style="display:flex;gap:12px;align-items:center"><button class="ds-btn ds-btn--outline">Today</button><div class="ds-count"><button aria-label="Less">−</button><span>7</span><button aria-label="More">+</button></div><div class="ds-seg ds-seg--equal" role="group" aria-label="Late"><button class="ds-seg-btn" aria-pressed="false">No</button><button class="ds-seg-btn" aria-pressed="true">Yes</button></div></div>';

test('the reference’s page opening, card and controls pass, laptop and phone, light and dark', async () => {
  for (const phone of [false, true]) {
    for (const theme of ['light', 'dark']) {
      const r = await check(OPENING + CARD + CONTROLS, { phone, theme });
      assert.deepEqual(r.problems, [], `${phone ? 'phone' : 'laptop'} ${theme}: ${r.problems.join('; ')}`);
    }
  }
});

test('nekst: Nekst on a figure, mixed case or a label fails; the title and THE CLARITY PORTAL pass', async () => {
  const r = await check('<header class="ds-open"><h1 class="ds-page-title ds-open-title">Today</h1></header><div style="font-family:Nekst;font-size:24px">72%</div><div style="font-family:Nekst;font-size:13px;text-transform:uppercase">Section</div><div style="font-family:Nekst;font-size:13px">THE CLARITY PORTAL</div>');
  const all = r.problems.join('; ');
  assert.match(all, /nekst: Nekst on words or figures: "72%"/);
  assert.match(all, /nekst: Nekst on something that isn't a page title or the product's name: "Section"/);
  assert.equal(r.problems.filter((p) => /CLARITY PORTAL|Today/.test(p)).length, 0);
});

test('size: 14px, 15px and 17px text fail; 13, 16, 20, 22 and 24 pass', async () => {
  const r = await check(['13', '14', '15', '16', '17', '20', '22', '24'].map((s) => `<p style="font-size:${s}px">Size ${s}</p>`).join(''));
  assert.deepEqual(r.problems.filter((p) => p.startsWith('size')).map((p) => p.match(/(\d+)px/)[1]), ['14', '15', '17']);
});

test('radius: a control with 8px corners beside 12px ones fails, and a pill does too', async () => {
  const r = await check('<button class="ds-btn ds-btn--outline">Edit</button><button class="ds-btn ds-btn--outline" style="border-radius:8px !important">Share</button><button class="ds-btn ds-btn--outline" style="border-radius:999px !important">Book</button>');
  assert.match(r.problems.join('; '), /radius: 12px ×1.*8px ×1.*pill ×1|radius: .*12px.*8px.*pill/);
});

test('row-heights and short: a 34px button beside a 40px one fails both', async () => {
  const r = await check('<div style="display:flex;gap:12px;align-items:center"><button class="ds-btn ds-btn--outline">Today</button><button class="ds-btn ds-btn--outline" style="min-height:34px !important;height:34px">This week</button></div>');
  assert.ok(rules(r).includes('row-heights'), r.problems.join('; '));
  assert.match(r.problems.join('; '), /short: 34px control "This week"/);
});

test('short: a 40px control on a phone fails (44px there)', async () => {
  const r = await check('<div class="ds-seg" role="group" aria-label="Late" style="min-height:40px !important;height:40px"><button class="ds-seg-btn" aria-pressed="true" style="min-height:38px !important">Yes</button><button class="ds-seg-btn" aria-pressed="false" style="min-height:38px !important">No</button></div>', { phone: true });
  assert.match(r.problems.join('; '), /short: 40px control/);
});

test('coral: a coral button and coral words fail; a mistake in coral passes', async () => {
  const r = await check('<button class="ds-btn" style="background:#FF6F5C;color:#000">Save</button><p style="color:#C2412E">Needs you</p><p role="alert" style="color:#C2412E">That code didn’t work.</p><input aria-invalid="true" class="ds-field" style="border-color:#FF6F5C" aria-label="Code">');
  const all = r.problems.join('; ');
  assert.match(all, /coral: coral that isn't a mistake: filled "Save", words "Needs you"/);
  assert.doesNotMatch(all, /That code/);
});

test('arrow: "→" in a link fails', async () => {
  const r = await check('<a href="#">View all →</a>');
  assert.match(r.problems.join('; '), /arrow: "→" in "View all →"/);
});

test('card: a label off the padding, or a last row with room under it, fails', async () => {
  const r = await check(CARD, { extra: '.ui-root .ds-card-head { margin-top: 6px; } .ui-root .ds-card > .ds-li:last-child { padding-bottom: 14px; }' });
  const all = r.problems.join('; ');
  assert.match(all, /card: label "WHAT NEEDS YOU" is 30px from the card's top, not 24/);
  assert.match(all, /card: the last row of .* ends 38px from the card's bottom, not 24/);
});

test('width: on a phone a card narrower than the column fails', async () => {
  const r = await check(CARD + CARD.replace('class="ds-card"', 'class="ds-card" style="margin-right:30px"'), { phone: true });
  assert.ok(rules(r).includes('width'), r.problems.join('; '));
});

test('centre-icon: a link with a chevron centred under a full-width button fails; words only pass', async () => {
  const chev = '<span class="ds-chevron ds-chevron--left"></span>';
  const foot = (link) => `<div style="display:flex;flex-direction:column;align-items:stretch;width:350px"><button class="ds-btn ds-btn--primary" style="width:100%">Next</button><button class="ds-more" style="justify-content:center">${link}</button></div>`;
  let r = await check(foot(`${chev}<span>Back</span>`), { phone: true });
  assert.match(r.problems.join('; '), /centre-icon: "Back" is centred under "Next" with an icon/);
  r = await check(foot('<span>Back</span>'), { phone: true });
  assert.ok(!rules(r).includes('centre-icon'), r.problems.join('; '));
});

test('wrap: words on two lines inside a button fail', async () => {
  const r = await check('<button class="ds-btn ds-btn--outline" style="width:90px;white-space:normal !important">Start my daily plan</button>');
  assert.match(r.problems.join('; '), /wrap: words wrap inside "Start my daily plan"/);
});

test('repeat: a row whose first two lines are the same fails', async () => {
  const r = await check('<a href="#" style="display:block">Daily plan<br>Daily plan<br>Today</a>');
  assert.match(r.problems.join('; '), /repeat: "Daily plan" twice/);
});

test('main: two main buttons fail', async () => {
  const r = await check('<button class="ds-btn ds-btn--primary">Start my daily plan</button> <button class="ds-btn ds-btn--primary">Book a session</button>');
  assert.match(r.problems.join('; '), /main: 2 main buttons/);
});

test('scroll: a page wider than the window fails', async () => {
  const r = await check('<div style="width:1600px;height:10px"></div>');
  assert.match(r.problems.join('; '), /scroll: the page is \d+px wide at 1280px/);
});

test('rows: an opening list row (a hairline, no box) and its grey sub-line are a row, not a control', async () => {
  const rows = '<section class="ds-card"><div class="ds-card-head"><h2 class="ds-label">What needs you</h2></div><button class="ds-li ds-li--go"><span class="ds-li-name">Sign your coaching agreement<span class="ds-li-sub">Sent by Robin on Monday</span></span><span class="ds-li-value">Fri 27 Nov</span></button></section>';
  for (const phone of [false, true]) {
    const r = await check(OPENING + rows + CONTROLS, { phone });
    assert.ok(!rules(r).some((x) => ['radius', 'wrap', 'short'].includes(x)), `${phone ? 'phone' : 'laptop'}: ${r.problems.join('; ')}`);
  }
});

test('calendar tiles: a coach calendar tile (4px corners, short, peach) is an event, not a control', async () => {
  const tile = '<div style="position:relative;width:120px"><div class="cc-cal-tile" role="button" tabindex="0" style="border-radius:4px;height:22px;background:#FF6F5C;color:#000;font-size:13px;width:60px">Sam Carter, coaching session</div><button class="cc-cal-more" style="border-radius:4px;height:20px;font-size:13px;border:1px solid #999">2 more</button></div>';
  const r = await check(CONTROLS + tile);
  assert.ok(!rules(r).some((x) => ['radius', 'wrap', 'short', 'coral'].includes(x)), r.problems.join('; '));
});

// Tim's walk of Stage A (25 Nov), items 4 to 33: each new rule passes the shared parts and fails what it should.

test('contrast (item 4): 13px text in the placeholder grey fails; --text-2 passes; a disabled control is left out', async () => {
  for (const theme of ['light', 'dark']) {
    const r = await check('<p style="font-size:13px;color:var(--placeholder)">Habit, 0 of 4 this week</p><p style="font-size:13px;color:var(--text-2)">Suggested for adults</p><p style="font-size:16px;color:var(--label)">A label</p><button class="ds-btn ds-btn--outline" disabled style="color:var(--placeholder)">Later</button>', { theme });
    const all = r.problems.filter((p) => p.startsWith('contrast')).join('; ');
    if (theme === 'light') assert.match(all, /contrast: text under 4.5 to 1: 4\.\d\d to 1 for 13px "Habit, 0 of 4 this week"/);
    assert.doesNotMatch(all, /Suggested|A label|Later/, `${theme}: ${all}`);
  }
});

const GO_ROW = (name, value) => `<button class="ds-li ds-li--go" type="button"><span class="ds-li-name">${name}</span><span class="ds-li-value">${value}<span class="ds-chevron ds-chevron--right" aria-hidden="true"></span></span></button>`;
test('chevron-line (item 8): on a phone an opening row keeps its chevron on the name’s line; dropped under it fails', async () => {
  const list = `<div class="ds-rows-list">${GO_ROW('Customise my dashboard', '')}${GO_ROW('About The Clarity Portal', '')}</div>`;
  let r = await check(list, { phone: true });
  assert.ok(!rules(r).includes('chevron-line'), r.problems.join('; '));
  r = await check(list, { phone: true, extra: '.ui-root .ds-li.ds-li--go { flex-direction: column !important; }' });
  assert.match(r.problems.join('; '), /chevron-line: the chevron of "Customise my dashboard" is off the name's line/);
  // The name grows to fill its row since walk item 17 (27 Nov), so the fault is a name that doesn't, packed to the left.
  r = await check(list, { extra: '.ui-root .ds-li.ds-li--go { justify-content: flex-start; } .ui-root .ds-li.ds-li--go > .ds-li-name { flex: none; }' });
  assert.match(r.problems.join('; '), /chevron-line: the chevron of .* from the row's right end/);
});

test('divider (item 8): lists one after another keep one divider; a first row with none fails', async () => {
  const rows = '<div class="acct"><div class="ds-rows-list"><div class="ds-li"><span class="ds-li-name">Sleep target</span></div></div><div class="ds-rows-list"><div class="ds-li"><span class="ds-li-name">Customise my dashboard</span></div><div class="ds-li"><span class="ds-li-name">About</span></div></div></div>';
  let r = await check(rows);
  assert.ok(!rules(r).includes('divider'), r.problems.join('; '));
  r = await check(rows, { extra: '.ui-root .acct .ds-rows-list > .ds-li:first-child { border-top: 0 !important; }' });
  assert.match(r.problems.join('; '), /divider: rows of one list differ in their dividers: "Customise my dashboar[^,]* none, "About" line/);
});

test('bare-zero (item 9): a 24px "0", "0%" or "£0" fails; a real figure and the empty sentence pass', async () => {
  const r = await check('<div class="ds-fig">£0<span class="ds-fig-unit"> of £18,000</span></div><div class="ds-fig">0%</div><div class="ds-fig">0</div><div class="ds-fig">72<span class="ds-fig-unit">%</span></div><p class="ds-fig-empty">Nothing settled yet this month.</p>');
  const zeros = r.problems.filter((p) => p.startsWith('bare-zero'));
  assert.equal(zeros.length, 3, zeros.join('; '));
  assert.match(zeros.join('; '), /"£0"/);
});

test('bare-zero (Stage D, DG item 4): a plan’s "£0" among priced plans (data-price, M28 s-levels) passes; bare it fails', async () => {
  const plans = (attr) => `<div class="ds-fig"${attr}>£0</div><div class="ds-fig"${attr}>£16/month</div>`;
  assert.ok(!rules(await check(plans(' data-price'))).includes('bare-zero'));
  assert.ok(rules(await check(plans(''))).includes('bare-zero'));
});

test('figures (item 13): two 24px figures in one card fail; one passes', async () => {
  const card = (figs) => `<section class="ds-card"><div class="ds-card-head"><h2 class="ds-label">Your weeks</h2></div>${figs}</section>`;
  let r = await check(card('<div class="ds-fig">72<span class="ds-fig-unit">%</span></div><div class="ds-li"><span class="ds-li-name">Revenue</span><span class="ds-li-value">Up £32k</span></div>'));
  assert.ok(!rules(r).includes('figures'), r.problems.join('; '));
  r = await check(card('<div class="ds-fig">72<span class="ds-fig-unit">%</span></div><div class="ds-li"><span class="ds-li-name">Revenue</span><span class="ds-fig">+£32k</span></div>'));
  assert.match(r.problems.join('; '), /figures: 2 24px figures in one card \("72", "\+£32k"\)/);
  // At twice the text, 13px state lines (26px) aren't figures; two figures grown by their quarter (30px) still are
  // (the Stage D break-it round: Sign-in security at 360px).
  const rows = (px) => card(`<div class="ds-li"><span class="ds-li-name">Authenticator app</span><span style="font-size:${px}px">On since Tue 27 Oct</span></div><div class="ds-li"><span class="ds-li-name">Recovery codes</span><span style="font-size:${px}px">10 of 10 left</span></div>`);
  r = await check(rows(26), { scale: 2 });
  assert.ok(!rules(r).includes('figures'), r.problems.join('; '));
  r = await check(rows(30), { scale: 2 });
  assert.ok(rules(r).includes('figures'), r.problems.join('; '));
});

const FOLD = (id, title, body, open = true) => `<div class="ds-collapse${open ? ' ds-collapse--open' : ''}"><button type="button" class="ds-collapse-head" aria-expanded="${open}" aria-controls="${id}"><h2 class="ds-label">${title}</h2></button><div id="${id}" class="ds-collapse-body"${open ? '' : ' inert'}><div class="ds-collapse-inner">${body}</div></div></div>`;
test('fold-in-fold (item 15): a fold inside a fold fails, shut or open; folds side by side pass', async () => {
  let r = await check(FOLD('f1', 'Objectives and strategies', '<p>Outcome Objectives</p>') + FOLD('f2', 'Habits', '<p>Sleep</p>'));
  assert.ok(!rules(r).includes('fold-in-fold'), r.problems.join('; '));
  for (const open of [true, false]) {
    r = await check(FOLD('f1', 'Objectives and strategies', FOLD('f3', 'Outcome Objectives', '<p>Grow revenue</p>', open)));
    assert.match(r.problems.join('; '), /fold-in-fold: "OUTCOME OBJECTIVES" folds inside "OBJECTIVES AND STRATEGIES"/);
  }
});

test('card-gap (item 22): 20px between cards and 32px under the opening pass, laptop and phone; 32px between cards fails', async () => {
  for (const phone of [false, true]) {
    const r = await check(OPENING + CARD + CARD, { phone });
    assert.ok(!rules(r).includes('card-gap'), r.problems.join('; '));
  }
  const r = await check(OPENING + CARD + CARD.replace('class="ds-card"', 'class="ds-card" style="margin-top:32px"'));
  assert.match(r.problems.join('; '), /card-gap: 32px between/);
});

test('card-gap (B494, cycle 36): columns that step aside (display: contents) and are ordered by CSS measure the card above on screen', async () => {
  // Home's stacked order (B442): the left column's second card is drawn after the right column's cards, so its neighbour
  // in the source is far above it; the gaps on screen are 20px and pass.
  const named = (label) => CARD.replace('What needs you', label);
  const cols = (shift = '') => `<div style="display:flex;flex-direction:column"><div style="display:contents">${named('Log today').replace('class="ds-card"', 'class="ds-card" style="order:0"')}${named('Today').replace('class="ds-card"', 'class="ds-card" style="order:-3"')}${named('Your plan').replace('class="ds-card"', `class="ds-card" style="order:0${shift}"`)}</div><div style="display:contents">${named('Needs').replace('class="ds-card"', 'class="ds-card" style="order:-2"')}${named('Upcoming').replace('class="ds-card"', 'class="ds-card" style="order:-1"')}</div></div>`;
  for (const phone of [false, true]) {
    const r = await check(OPENING + cols(), { phone });
    assert.ok(!rules(r).includes('card-gap'), r.problems.join('; '));
  }
  const r = await check(OPENING + cols(';margin-top:32px'));
  assert.match(r.problems.join('; '), /card-gap: 52px between "LOG TODAY/i);
});

test('empty-box (item 31): an empty outlined box with no role fails; the important mark and a tick box pass', async () => {
  const r = await check('<div style="width:80px;height:12px;border:1px solid var(--field-line);border-radius:12px"></div><span class="ds-mark-row"><span class="ds-important-mark" aria-hidden="true"></span>Call Robin</span><span class="ds-check-box" role="checkbox" aria-checked="false" aria-label="Done"><span></span></span>');
  const boxes = r.problems.filter((p) => p.startsWith('empty-box'));
  assert.equal(boxes.length, 1, boxes.join('; '));
  assert.match(boxes[0], /an empty outlined box, 82 by 14px/);
});

test('empty-box: the code’s six squares, drawn over their one input, are that field’s and pass', async () => {
  const sq = '<span style="display:inline-block;width:48px;height:56px;border:1px solid var(--field-line);border-radius:12px"></span>';
  const r = await check(`<div class="si-code"><input class="si-code-input" aria-label="Code" style="position:absolute;opacity:0;width:1px;height:1px"><div class="si-code-squares" aria-hidden="true">${sq.repeat(6)}</div></div>`);
  assert.deepEqual(r.problems.filter((p) => p.startsWith('empty-box')), []);
});

const PHEAD = (mission) => `<div class="ds-frame"><div class="ds-frame-main"><div class="ui-root hdr-frame-root"><div class="hdr hdr-frame"><button type="button" class="ds-mbtn hdr-frame-menu" aria-label="Menu"><svg class="ds-bold-cross" viewBox="0 0 10 10"><path d="M0 5h10M5 0v10" stroke="currentColor"/></svg></button><button type="button" class="hdr-mbox" title="${mission}">My Mission<b>${mission}</b></button></div></div></div></div>`;
test('overlap (item 32): a button over the header’s crosshair fails at 600, 768, 960 and 1023px; the header alone passes', async () => {
  for (const width of [600, 768, 960, 1023]) {
    let r = await check(PHEAD('Lead well'), { width, extra: '.ui-root { padding: 0 !important; }' });
    assert.ok(!rules(r).includes('overlap'), `${width}: ${r.problems.join('; ')}`);
    r = await check(`${PHEAD('Lead well')}<button class="ds-btn ds-btn--outline" style="position:fixed;left:16px;top:16px;z-index:10" aria-label="Menu">≡</button>`, { width, extra: '.ui-root { padding: 0 !important; }' });
    assert.match(r.problems.join('; '), /overlap: button.ds-btn .* is drawn over the menu's crosshair/, `${width}`);
  }
});

test('overlap (client search): a × on a full-screen opaque panel that hides the crosshair passes; on a see-through one it fails', async () => {
  const lift = '.ui-root { padding: 0 !important; }';
  const panel = (bg) => `<div style="position:fixed;inset:0;z-index:20;background:${bg}"><button class="ds-search-x" style="all:unset;position:absolute;left:8px;top:8px;width:44px;height:44px" aria-label="Close search">×</button></div>`;
  let r = await check(`${PHEAD('Lead well')}${panel('var(--card)')}`, { width: 390, extra: lift });
  assert.ok(!rules(r).includes('overlap'), `an opaque panel: ${r.problems.join('; ')}`);
  r = await check(`${PHEAD('Lead well')}${panel('transparent')}`, { width: 390, extra: lift });
  assert.match(r.problems.join('; '), /overlap: button.ds-search-x .* is drawn over the menu's crosshair/);
});

test('overlap (Stage C): a row scrolled under the header, with a full-screen panel over both, is not drawn over the crosshair', async () => {
  const ROW = '<button class="ds-li" style="position:fixed;left:8px;top:12px;width:300px;height:56px;z-index:1">Sign your coaching agreement</button>';
  const PANEL = '<div style="position:fixed;inset:0;z-index:20;background:var(--bg)"><button class="ds-btn ds-btn--outline" style="margin:200px 20px">Send it</button></div>';
  const lift = '.ui-root { padding: 0 !important; } .ui-root .hdr-frame { position: relative; z-index: 5; background: var(--bg); }';
  let r = await check(`${PHEAD('Lead well')}${ROW}`, { width: 390, extra: lift });
  assert.ok(!rules(r).includes('overlap'), `under the header: ${r.problems.join('; ')}`);
  r = await check(`${PHEAD('Lead well')}${ROW}${PANEL}`, { width: 390, extra: lift });
  assert.ok(!rules(r).includes('overlap'), `under a panel: ${r.problems.join('; ')}`);
  // The same row lifted above the header is drawn over the crosshair and still fails.
  r = await check(`${PHEAD('Lead well')}${ROW.replace('z-index:1', 'z-index:9')}`, { width: 390, extra: lift });
  assert.match(r.problems.join('; '), /overlap: button.ds-li .* is drawn over the menu's crosshair/);
});

// B526 (cycle 38): Book a call's "Show more times", scrolled out of view inside its phone sheet, lay under the crosshair
// only as a box: what its sheet clips isn't drawn, so it passes; the same button showing out of a sheet that doesn't clip
// still fails.
test('overlap (B526): a button scrolled out of view inside its own sheet is not drawn over the crosshair; one that shows still fails', async () => {
  const lift = '.ui-root { padding: 0 !important; }';
  const sheet = (overflow) => `<div class="sheet" style="position:fixed;left:0;right:0;top:120px;bottom:0;z-index:20;overflow:${overflow};background:var(--card)"><div style="height:2000px"><button class="ds-link cc-more-times" style="display:block;height:44px;margin-top:0">Show more times</button></div></div>`;
  const scrim = '<div style="position:fixed;inset:0;z-index:19;background:rgba(0,0,0,0.3)"></div>';
  const at = async (overflow, scroll) => {
    await tab.setViewportSize({ width: 390, height: 844 });
    await tab.setContent(`<!doctype html><html data-theme="light"><head><style>${FONTS} body{margin:0}</style></head><body><div class="ui-root" style="padding:20px">${PHEAD('Lead well')}${scrim}${sheet(overflow)}</div></body></html>`);
    for (const path of STYLES) await tab.addStyleTag({ path });
    await tab.addStyleTag({ content: `.ui-root * { transition: none !important; animation: none !important; } ${lift}` });
    await tab.evaluate((y) => { const s = document.querySelector('.sheet'); if (y) s.scrollTop = y; else s.querySelector('button').style.marginTop = '-110px'; }, scroll);
    return tab.evaluate(designProblems, { phone: true, scale: 1, route: null, toolNames: null });
  };
  // Scrolled 110px: the button's box is at the top of the screen, over the crosshair, but its sheet cuts it away.
  let r = await at('auto', 110);
  assert.ok(await tab.evaluate(() => document.querySelector('.cc-more-times').getBoundingClientRect().top < 20), 'the box is up at the crosshair');
  assert.ok(!rules(r).includes('overlap'), `scrolled out of its sheet: ${r.problems.join('; ')}`);
  // A sheet that doesn't clip: the same button pulled up out of it is drawn over the crosshair.
  r = await at('visible', 0);
  assert.match(r.problems.join('; '), /overlap: button.ds-link .* is drawn over the menu's crosshair/);
});

// ---- Follow-up 7, part 5 (Tim, 3 Dec, 15:00; replaces walk item 33's full row) ----
// The phone header's My Mission hugs its words, left after the crosshair, at least 24px clear of the search glass; a
// long Mission grows to that room and ends in "…" on one line; the full Mission is its title.
const GLASS = '<button type="button" class="ds-glass-btn" aria-label="Search"><svg class="ds-glass" viewBox="0 0 20 20"><circle cx="9" cy="9" r="6"/></svg></button>';
const PHEAD7 = (mission, { glass = true, title = mission, none = false } = {}) => `<div class="ds-frame"><div class="ds-frame-main"><div class="ui-root hdr-frame-root"><div class="hdr hdr-frame"><button type="button" class="ds-mbtn hdr-frame-menu" aria-label="Menu"><svg class="ds-bold-cross" viewBox="0 0 10 10"><path d="M0 5h10M5 0v10" stroke="currentColor"/></svg></button><button type="button" class="hdr-mbox${none ? ' hdr-mbox--none' : ''}"${title != null ? ` title="${title}"` : ''}>My Mission<b>${mission}</b></button>${glass ? GLASS : ''}</div></div></div></div>`;
const GLASS_CSS = '.ui-root .ds-glass-btn { all: unset; flex: none; width: 44px; height: 44px; } .ui-root .ds-glass { width: 20px; height: 20px; fill: none; stroke: currentColor; } @media (max-width: 1023px) { .ui-root .hdr-frame .ds-glass-btn { margin-left: auto; } } @media (min-width: 1024px) { .ui-root .hdr-frame .ds-glass-btn { display: none; } }';
const LONG7 = 'Lead a calm, focused and generous team that does the right thing for every client, every season, and leaves each person stronger, wiser and kinder than they were when they first joined us here.';
const all7 = (r) => r.problems.join('; ');
test('mission (follow-up 7, part 5): My Mission hugs its words in the phone header, short, Sam’s and 200 characters, light and dark', async () => {
  for (const width of [375, 600, 768, 1000]) {
    for (const theme of ['light', 'dark']) {
      for (const m of ['Lead well', 'Run a world-class fund my clients trust', LONG7]) {
        for (const glass of [true, false]) {
          const r = await check(PHEAD7(m, { glass }), { width, theme, extra: `.ui-root { padding: 0 !important; } ${GLASS_CSS}` });
          assert.ok(!rules(r).includes('mission'), `${width} ${theme} ${m.length} ${glass}: ${all7(r)}`);
        }
      }
      const none = await check(PHEAD7('Add your Mission when you’re ready', { none: true, title: null }), { width, theme, extra: `.ui-root { padding: 0 !important; } ${GLASS_CSS}` });
      assert.ok(!rules(none).includes('mission'), `${width} ${theme} none: ${all7(none)}`);
    }
  }
});
test('mission (follow-up 7, part 5): the old full row, too near the glass, cut early, no "…", wrapping, no title or far from the crosshair fails', async () => {
  const base = `.ui-root { padding: 0 !important; } ${GLASS_CSS}`;
  const box = '.ui-root .hdr-frame .hdr-mbox:not(#_):not(#_)';
  let r = await check(PHEAD7('Lead well'), { width: 390, extra: `${base} ${box} { flex: 1 1 0; }` });
  assert.match(all7(r), /mission: My Mission is \d+px wider than its words/);
  r = await check(PHEAD7(LONG7), { width: 390, extra: `${base} ${box} { margin-right: 0; }` });
  assert.match(all7(r), /mission: My Mission comes \d+px too close to the search glass/);
  r = await check(PHEAD7(LONG7), { width: 390, extra: `${base} ${box} { max-width: 150px; }` });
  assert.match(all7(r), /mission: a long Mission ends in "…" \d+px before the room it has/);
  r = await check(PHEAD7(LONG7), { width: 390, extra: `${base} .ui-root .hdr-mbox b { text-overflow: clip !important; }` });
  assert.match(all7(r), /mission: a long Mission in the phone header is cut without "…"/);
  r = await check(PHEAD7(LONG7), { width: 390, extra: `${base} ${box} { white-space: normal; height: auto; } .ui-root .hdr-mbox b { white-space: normal; overflow: visible; }` });
  assert.match(all7(r), /mission: (the Mission in the phone header wraps|My Mission is \d+px high)/);
  r = await check(PHEAD7('Lead well', { title: null }), { width: 390, extra: base });
  assert.match(all7(r), /mission: My Mission has no title with the full Mission/);
  r = await check(PHEAD7('Lead well'), { width: 390, extra: `${base} ${box} { margin-left: 60px; }` });
  assert.match(all7(r), /mission: My Mission starts \d+px after the crosshair/);
  // On a laptop there is no box (walk item 5, 27 Nov): frame.css hides it, and one drawn there fails.
  r = await check(PHEAD7('Lead well'), { width: 1280, extra: GLASS_CSS });
  assert.ok(!rules(r).includes('mission'), all7(r));
  r = await check(PHEAD7('Lead well'), { width: 1280, extra: `${GLASS_CSS} ${box} { display: inline-flex; }` });
  assert.match(all7(r), /mission: a My Mission box is drawn in the laptop header/);
});
// ---- end of follow-up 7, part 5 ----

const MLINE = (mission, more = '') => `<div class="ds-frame"><div class="ds-frame-main"><header class="ds-open ds-open--mission"><div class="ds-open-label">Friday 27 November</div><h1 class="ds-page-title ds-open-title">Good morning, Sam</h1><a class="ds-mline${mission ? '' : ' ds-mline--none'}" href="#" aria-label="My Mission"${more}><span class="ds-mline-k">My Mission</span><span class="ds-mline-gap" aria-hidden="true">\u00a0\u00a0</span><span class="ds-mline-v">${mission || 'Add your Mission when you’re ready'}</span></a><p class="ds-open-line">Two things need you today.</p></header></div></div>`;

test('mission (walk item 5): the laptop line under the title passes, light and dark; a long Mission ends in "…" on one line', async () => {
  for (const theme of ['light', 'dark']) {
    for (const width of [1024, 1280, 1440]) {
      const r = await check(MLINE('Lead well and stay well'), { width, theme });
      assert.ok(!has(r, 'mission'), `${width} ${theme}: ${all(r)}`);
    }
    const long = await check(MLINE('To lead with clarity and calm, '.repeat(12)), { width: 1280, theme });
    assert.ok(!has(long, 'mission'), all(long));
  }
  const geom = await tab.evaluate(() => {
    const ml = document.querySelector('.ds-mline');
    const t = document.querySelector('.ds-open-title').getBoundingClientRect();
    const b = ml.getBoundingClientRect();
    return { gapAbove: b.top - t.bottom, h: b.height, fs: getComputedStyle(ml).fontSize, after: getComputedStyle(ml, '::after').height, ell: getComputedStyle(ml.querySelector('.ds-mline-v')).textOverflow };
  });
  assert.equal(geom.fs, '13px');
  assert.equal(geom.after, '44px');
  assert.equal(geom.ell, 'ellipsis');
});

test('mission (walk item 5): the line under 1024px, one off the title, wrapping, or without its gap or hairline fails', async () => {
  let r = await check(MLINE('Lead well'), { width: 1280, extra: '.ui-root .ds-mline { display: flex !important; }' });
  assert.ok(!has(r, 'mission'), all(r));
  r = await check(MLINE('Lead well'), { width: 768, extra: '.ui-root .ds-mline { display: flex !important; }' });
  assert.match(all(r), /mission: the laptop's Mission line shows under 1024px/);
  r = await check(MLINE('Lead well'), { width: 1280, extra: '.ui-root .ds-mline { border-bottom: 0 !important; }' });
  assert.match(all(r), /mission: the Mission line has no hairline under it/);
  r = await check(MLINE('Lead well'), { width: 1280, extra: '.ui-root .ds-mline { margin-bottom: 8px !important; }' });
  assert.match(all(r), /mission: 8px from the Mission line's hairline/);
  r = await check(MLINE('To lead with clarity and calm, '.repeat(12)), { width: 1280, extra: '.ui-root .ds-mline, .ui-root .ds-mline-v { white-space: normal !important; }' });
  assert.match(all(r), /mission: the Mission line wraps/);
  r = await check(MLINE('Lead well'), { width: 1280, extra: '.ui-root .ds-mline-k, .ui-root .ds-mline-gap { color: var(--text) !important; }' });
  assert.match(all(r), /mission: "My Mission" and the Mission are the same colour/);
});

const ADDCARD = (add) => `<section class="ds-card" style="max-width:520px"><div class="ds-card-head"><h2 class="ds-label">Today</h2>${add}</div><div class="ds-li ds-li--go"><span class="ds-li-name">Daily plan</span><span class="ds-li-value">~4 minutes</span></div><div class="ds-li"><span class="ds-li-name">Daily review</span><span class="ds-li-value">This evening</span></div></section>`;
const SQUARE = (label = 'Add a to-do') => `<button type="button" class="ds-addsq ds-addlink" aria-label="${label}"><span class="ds-addsq-plus" aria-hidden="true"></span></button>`;
const WORDS = '<button type="button" class="ds-addrow ds-addlink" aria-label="Add a to-do"><span class="ds-addrow-mark" aria-hidden="true"></span><span class="ds-addrow-words">Add</span></button>';

test('add (walk item 4): the square in a card’s head passes, laptop and phone, light and dark; its size, corners, level and tap measured', async () => {
  for (const phone of [false, true]) {
    for (const theme of ['light', 'dark']) {
      const r = await check(ADDCARD(SQUARE()), { phone, theme });
      assert.deepEqual(r.problems, [], `${phone ? 'phone' : 'laptop'} ${theme}: ${all(r)}`);
    }
  }
  const m = await tab.evaluate(() => {
    const sq = document.querySelector('.ds-addsq').getBoundingClientRect();
    const lab = document.querySelector('.ds-label').getBoundingClientRect();
    const head = document.querySelector('.ds-card-head').getBoundingClientRect();
    return { w: sq.width, h: sq.height, mid: (sq.top + sq.height / 2) - (lab.top + lab.height / 2), headH: head.height, labH: lab.height };
  });
  assert.equal(m.w, 32);
  assert.equal(m.h, 32);
  assert.ok(Math.abs(m.mid) <= 1, `off the label's middle by ${m.mid}`);
  assert.ok(m.headH - m.labH < 1, `the head grew by ${m.headH - m.labH}px`);
});

test('add (walk item 4): "+ Add" as words, a square with an outline, 12px corners or no name for what it adds fails', async () => {
  let r = await check(ADDCARD(WORDS));
  assert.match(all(r), /add: "\+ Add" in the head of "Today" is drawn as words/i);
  r = await check(ADDCARD(SQUARE()), { extra: '.ui-root .ds-addsq:not(#_):not(#_) { border: 1px solid var(--field-line); border-radius: 12px; }' });
  assert.match(all(r), /add: the "\+ Add" square of "Today" has 12px corners/i);
  assert.match(all(r), /add: the "\+ Add" square of "Today" has an outline/i);
  r = await check(ADDCARD(SQUARE('Add')));
  assert.match(all(r), /add: the "\+ Add" square of "Today" isn't named by what it adds/i);
  r = await check(ADDCARD(SQUARE()), { extra: '.ui-root .ds-card-head .ds-addsq:not(#_):not(#_) { margin-block: 0 -24px; }' });
  assert.match(all(r), /add: the "\+ Add" square of "Today" isn't level with the label/i);
});

const COLS = (main) => `<div style="width:${main}px"><div class="ds-cols ds-cols--needs-first"><div><section class="ds-card"><div class="ds-card-head"><h2 class="ds-label">Log today</h2></div><div class="ds-li"><span class="ds-li-name">Performance score this week</span><span class="ds-li-value">40%, usually 66 to 86%</span></div></section></div><div><section class="ds-card"><div class="ds-card-head"><h2 class="ds-label">What needs you</h2></div><div class="ds-li"><span class="ds-li-name">Sign your agreement</span><span class="ds-li-value">Thu 26 Nov</span></div></section></div></div></div>`;

test('squeeze (walk item 17): the columns stack under a 560px main column, in the phone order, at 1024 to 1280', async () => {
  for (const width of [1024, 1100, 1180, 1280]) {
    for (const theme of ['light', 'dark']) {
      // The holder as Home's page is between the frame's padding: the window less the menu column and padding.
      const r = await check(COLS(width - 330), { width, theme });
      assert.ok(!has(r, 'squeeze'), `${width} ${theme}: ${all(r)}`);
    }
  }
  await check(COLS(700), { width: 1280 });
  const stacked = await tab.evaluate(() => { const [a, b] = [...document.querySelectorAll('.ds-cols > div')].map((d) => d.getBoundingClientRect()); return { aboveIsNeeds: b.bottom <= a.top + 1, sameLeft: Math.abs(a.left - b.left) < 1 }; });
  assert.deepEqual(stacked, { aboveIsNeeds: true, sameLeft: true });
  await check(COLS(1000), { width: 1280 });
  const side = await tab.evaluate(() => { const [a, b] = [...document.querySelectorAll('.ds-cols > div')].map((d) => d.getBoundingClientRect()); return a.right <= b.left && a.width >= 560; });
  assert.ok(side, 'two columns with a main column of at least 560px');
});

test('squeeze (walk item 17): a forced 340px side column squeezing the main one fails; a row name narrower than its word fails; the value moves under instead', async () => {
  let r = await check(COLS(800), { width: 1280, extra: '.ui-root .ds-cols:not(#_) { display: grid !important; grid-template-columns: minmax(0, 1fr) 340px !important; }' });
  assert.match(all(r), /squeeze: two columns with the main one \d+px wide/);
  r = await check('<section class="ds-card" style="width:200px"><div class="ds-li"><span class="ds-li-name" style="flex:0 0 40px;min-width:0;overflow-wrap:anywhere">Performance score</span><span class="ds-li-value">40%, usually 66 to 86%</span></div></section>');
  assert.match(all(r), /squeeze: "Performance score" is \d+px wide, narrower than its word "Performance"/);
  r = await check('<section class="ds-card" style="width:240px"><div class="ds-li"><span class="ds-li-name">Performance score this week</span><span class="ds-li-value">40%, usually 66 to 86%</span></div></section>');
  assert.ok(!has(r, 'squeeze'), all(r));
  const moved = await tab.evaluate(() => { const n = document.querySelector('.ds-li-name').getBoundingClientRect(); const v = document.querySelector('.ds-li-value').getBoundingClientRect(); return v.top >= n.bottom - 1; });
  assert.ok(moved, 'the value sits under the name');
});

test('squeeze (Stage D, DG item 6): an email address under a row’s name breaks (.ds-address) and passes; a long word still fails', async () => {
  let r = await check('<section class="ds-card" style="width:200px"><div class="ds-li"><span class="ds-li-name">Sent to<small class="ds-li-sub"><span class="ds-address">invoices@halden-freight.example.com</span></small></span></div></section>', { phone: true });
  assert.ok(!has(r, 'squeeze'), all(r));
  r = await check('<section class="ds-card" style="width:200px"><div class="ds-li"><span class="ds-li-name" style="flex:0 0 40px;min-width:0;overflow-wrap:anywhere">Performance score</span><span class="ds-li-value">40%</span></div></section>');
  assert.ok(has(r, 'squeeze'), all(r));
});

// ------------------------------------------------------------------ Tim's walk of Stage B (26 Nov; WALK-B.md)
const has = (r, rule) => rules(r).includes(rule);
const all = (r) => r.problems.join('; ');
const year = new Date().getFullYear();

test('who-line (walk B, item 5): a page line saying who can see it fails; the eye beside the title and a plain line pass', async () => {
  let r = await check('<header class="ds-open"><h1 class="ds-page-title ds-open-title">To-dos</h1><p class="ds-open-line">Everything you plan to do, by day. Only you can see it.</p></header>');
  assert.match(all(r), /who-line: "Everything you plan to do, by day\./);
  r = await check('<header class="ds-open"><h1 class="ds-page-title ds-open-title">To-dos</h1><p class="ds-open-line">Everything you plan to do, by day.</p></header>');
  assert.ok(!has(r, 'who-line'), all(r));
});

test('who-line, widened (FX7): "who can read", "sees the same" and "shared with" fail; a line about the page passes', async () => {
  const open = (line) => `<header class="ds-open"><h1 class="ds-page-title ds-open-title">Board</h1><p class="ds-open-line">${line}</p></header>`;
  for (const line of [
    'Shared with your associates, who can read it but not change it.',
    'Imogen sees the same balance and every entry in their portal.',
    'They see the same balance in their portal.',
    'Your team’s plan, shared with everyone in it.',
    'Notes who can see them is up to you.',
  ]) assert.ok(has(await check(open(line)), 'who-line'), line);
  for (const line of ['The cards on this board move through it stage by stage.', 'Each entry here comes off the block, and the balance shows what’s left.', 'Here is what you shared last week.']) {
    assert.ok(!has(await check(open(line)), 'who-line'), line);
  }
});

test('label-wrap (walk B, item 9): a card label on two lines fails; on one line it passes', async () => {
  const card = (label, w) => `<section class="ds-card" style="width:${w}px"><div class="ds-card-head"><h2 class="ds-label">${label}</h2></div><div class="ds-fig">£5,605</div></section>`;
  let r = await check(card('Income in November so far', 180));
  assert.match(all(r), /label-wrap: the label "Income in November so far" wraps onto \d+ lines/i);
  r = await check(card('This month so far', 260));
  assert.ok(!has(r, 'label-wrap'), all(r));
});

const TABS = '<div role="tablist" aria-label="To-dos" style="display:flex;gap:16px"><button role="tab" class="ds-tab" aria-selected="true">Today</button><button role="tab" class="ds-tab" aria-selected="false">Upcoming</button></div>';
const SEG = (cls = 'ds-seg ds-seg--equal', style = '') => `<div class="${cls}" role="group" aria-label="Show as" style="${style}"><button class="ds-seg-btn" aria-pressed="true">List</button><button class="ds-seg-btn" aria-pressed="false">Calendar</button></div>`;
test('switch (walk B, item 7): unequal parts, or stretched across a row it shares, fail; equal parts sized to the words pass', async () => {
  for (const phone of [false, true]) {
    const bar = (seg) => `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px">${TABS}${seg}</div>`;
    let r = await check(bar(SEG()), { phone });
    assert.ok(!has(r, 'switch'), `equal ${phone}: ${all(r)}`);
    r = await check(bar(SEG('ds-seg')), { phone });
    assert.match(all(r), /switch: the joined switch "List Calendar" has unequal parts/, `${phone}`);
    // On a phone the switch wraps under the tabs (its basis the whole line, now that its parts keep the reference's
    // 16px sides and would otherwise fit beside them), the only control on its line, where it may span the column.
    r = await check(bar(SEG('ds-seg ds-seg--equal', phone ? 'flex:1 1 100%' : 'flex:1 1 auto')), { phone });
    if (phone) assert.ok(!has(r, 'switch'), `alone on its line: ${all(r)}`);
    else assert.match(all(r), /switch: the joined switch "List Calendar" is \d+px wide, stretched past its parts/);
  }
});

test('tap (walk B, items 6 and 8): a link or a fold under 44px fails; a 44px ::after or a 44px box passes; a link in a sentence is left out', async () => {
  const link = (style, after = '') => `<style>.t-link{all:unset;cursor:pointer;position:relative;font-size:13px;line-height:20px;text-decoration:underline;${style}} ${after}</style><div><button type="button" class="t-link">Mark as done</button></div>`;
  let r = await check(link(''), { phone: true });
  assert.match(all(r), /tap: the link "Mark as done" has a 20px tap area/);
  r = await check(link('', '.t-link::after{content:"";position:absolute;left:0;right:0;top:-12px;height:44px}'), { phone: true });
  assert.ok(!has(r, 'tap'), all(r));
  r = await check(link('display:inline-flex;align-items:center;min-height:44px'), { phone: true });
  assert.ok(!has(r, 'tap'), all(r));
  r = await check('<section><h2 class="cc-fold-title"><button type="button" aria-expanded="false" aria-controls="x" style="all:unset">Done</button></h2><div id="x" hidden></div></section>', { phone: true });
  assert.match(all(r), /tap: the fold "Done" has a \d+px tap area/);
  r = await check('<p>Read <a href="#">the terms</a> before you sign, then come back here to carry on.</p>', { phone: true });
  assert.ok(!has(r, 'tap'), all(r));
});

test('tap44 (fix list 2, item l): a button 75 by 40 or 32 wide fails at 1280 and 390; an invisible 44 by 44 ::after passes; a covered ::after fails; a link in a sentence is left out', async () => {
  const btn = (w, h, after = '') => `<style>.t-b{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;position:relative;width:${w}px;height:${h}px;font-size:16px} ${after}</style><div style="padding:40px"><button type="button" class="t-b">Go</button></div>`;
  for (const phone of [false, true]) {
    let r = await check(btn(75, 40), { phone });
    assert.match(all(r), /tap44: "Go" \(button\.t-b\) has a 75 by 40px tap area/);
    r = await check(btn(32, 44), { phone });
    assert.match(all(r), /tap44: "Go" \(button\.t-b\) has a 32 by 44px tap area/);
    r = await check(btn(75, 40, '.t-b::after{content:"";position:absolute;left:0;right:0;top:50%;height:44px;transform:translateY(-50%)}'), { phone });
    assert.ok(!has(r, 'tap44'), all(r));
    r = await check(btn(32, 32, '.t-b::after{content:"";position:absolute;top:50%;right:0;width:44px;height:44px;transform:translateY(-50%)}'), { phone });
    assert.ok(!has(r, 'tap44'), all(r));
  }
  // An ::after that something else lies over doesn't count where it is covered.
  const r = await check(`${btn(75, 40, '.t-b::after{content:"";position:absolute;left:0;right:0;top:50%;height:44px;transform:translateY(-50%)}')}<div style="position:fixed;left:0;right:0;top:0;height:42px;background:var(--bg);z-index:5"></div>`.replace('padding:40px', 'padding:0'), {});
  assert.match(all(r), /tap44: "Go"/);
  const s2 = await check('<p>Read <a href="#">the terms</a> before you sign, then come back here to carry on.</p>', { phone: true });
  assert.ok(!has(s2, 'tap44'), all(s2));
});

test('tap44: a calendar event keeps the height of its time (a 22px tile passes), but a narrow one still fails', async () => {
  const tile = (w, h) => `<div style="position:relative;height:200px;padding:20px"><div role="button" tabindex="0" class="cc-cal-tile" style="all:unset;position:absolute;display:block;width:${w}px;height:${h}px;font-size:13px">Discovery call: Joel</div></div>`;
  let r = await check(tile(143, 22), {});
  assert.ok(!has(r, 'tap44'), all(r));
  r = await check(tile(30, 22), {});
  assert.match(all(r), /tap44: .* has a 30 by 44px tap area/);
});

test('tap44: two short events side by side each need 44px of their own width; an ::after reaching into the other one does not count (Part 4)', async () => {
  const pair = (w, after = '') => `<style>.t-ev{all:unset;position:absolute;display:block;top:20px;height:22px;font-size:13px}${after}</style><div style="position:relative;height:200px;margin:20px;width:${2 * w + 12}px"><div role="button" tabindex="0" class="cc-cal-tile t-ev" style="left:3px;width:${w}px">Sam</div><div role="button" tabindex="0" class="cc-cal-tile t-ev" style="left:${w + 9}px;width:${w}px">Joel</div></div>`;
  assert.ok(!has(await check(pair(48), {}), 'tap44'));
  const r = await check(pair(30, '.t-ev::after{content:"";position:absolute;top:0;height:22px;left:-12px;width:54px}'), {});
  assert.match(all(r), /tap44: "(Sam|Joel)" .* has a 30 by 44px tap area/);
});

test('tap44: a 40px drop-down inside a label with its words fails; a switch whose whole row is its label passes', async () => {
  const dd = `<style>.t-dd{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;width:180px;height:40px}</style><label style="display:block;padding:20px">Which income<br><button type="button" class="t-dd">All income</button></label>`;
  const r = await check(dd, {});
  assert.match(all(r), /tap44: "All income" \(button\.t-dd\) has a 180 by 40px tap area/);
  const sw = `<label style="display:flex;align-items:center;justify-content:space-between;min-height:48px;padding:0 8px">Show the Breathe button<span role="switch" aria-checked="true" tabindex="0" style="display:inline-block;width:40px;height:24px"></span></label>`;
  const r2 = await check(sw, {});
  assert.ok(!has(r2, 'tap44'), all(r2));
});

test('bare-zero in a row (walk B, item 9): a row’s value of £0 or £0/month fails; a sentence passes', async () => {
  const row = (v) => `<section class="ds-card"><div class="ds-card-head"><h2 class="ds-label">Your targets</h2></div><div class="ds-li"><span class="ds-li-name">This year, from 1 May<small class="ds-li-sub">${v[1]}</small></span>${v[0] ? `<span class="ds-li-value">${v[0]}</span>` : ''}</div></section>`;
  for (const v of ['£0', '£0/month', '0%']) assert.match(all(await check(row([v, 'So far']))), /bare-zero: a row's value reads a bare/, v);
  assert.ok(!has(await check(row(['', 'Nothing settled yet, and no target set.'])), 'bare-zero'));
});

test('breathe (walk B, item 2): Breathe over a fixed bar’s button fails; lifted over the bar it passes', async () => {
  const page = '<div style="position:fixed;left:0;right:0;bottom:0;display:flex;gap:12px;padding:12px 20px;background:var(--bg)"><button class="ds-btn ds-btn--primary" style="flex:1">Save journal</button><button class="ds-btn ds-btn--outline" style="flex:1">Save as draft</button></div><div class="ds-orb ds-orb--fixed"><div class="ds-orb-band" aria-hidden="true"></div><button type="button" class="ds-breathe" aria-label="Breathe"></button></div>';
  let r = await check(page, { phone: true });
  assert.match(all(r), /breathe: Breathe is drawn over "Save as draft" in a fixed bar/);
  r = await check(page, { phone: true, extra: '.ui-root .ds-orb--fixed { --bottom-bar-h: 72px; }' });
  assert.ok(!has(r, 'breathe'), all(r));
});

test('breathe (FX8): a side panel drawn over Breathe hides it, so its foot’s button passes; Breathe over the panel fails', async () => {
  const panel = (z) => `<div role="dialog" aria-modal="true" style="position:fixed;top:0;right:0;bottom:0;width:390px;background:var(--bg);z-index:${z};display:flex;flex-direction:column;justify-content:flex-end"><div style="display:flex;padding:12px 20px"><button class="ds-btn ds-btn--primary" style="flex:1">Done</button></div></div>`;
  const orb = '<div class="ds-orb ds-orb--fixed" style="z-index:100"><div class="ds-orb-band" aria-hidden="true"></div><button type="button" class="ds-breathe" aria-label="Breathe"></button></div>';
  let r = await check(panel(5200) + orb, { phone: true });
  assert.ok(!has(r, 'breathe'), all(r));
  r = await check(panel(10) + orb, { phone: true });
  assert.match(all(r), /breathe: Breathe is drawn over "Done" in a fixed bar/);
});

test('breathe-room (B556): the frame’s room keeps the last content clear of the round button’s band; with no room it fails', async () => {
  const orb = '<div class="ds-orb ds-orb--fixed"><div class="ds-orb-band" aria-hidden="true"></div><button type="button" class="ds-breathe" aria-label="Breathe"></button></div>';
  const page = `<div class="ds-frame"><main class="ds-frame-main"><section class="ds-card" style="height:1100px">Your sessions</section><section class="ds-card"><div class="ds-li"><span class="ds-li-name">Billing</span></div></section></main></div>${orb}`;
  let r = await check(page, { phone: true });
  assert.ok(!has(r, 'breathe-room'), all(r));
  r = await check(page, { phone: true, extra: '.ui-root .ds-frame-main { padding-bottom: 0 !important; } .ui-root { padding: 0 !important; }' });
  assert.match(all(r), /breathe-room: scrolled to the bottom, "Billing" ends \d+px under the top of the Breathe button's band/);
  // A closed fold’s rows, clipped by their fold, aren't drawn, so they don't count.
  r = await check(`<div class="ds-frame"><main class="ds-frame-main"><section class="ds-card" style="height:1100px">Today</section><div style="height:0;overflow:hidden"><p style="margin-top:400px">Cases I fixed myself</p></div></main></div>${orb}`, { phone: true });
  assert.ok(!has(r, 'breathe-room'), all(r));
});

test('breathe (NEXT-BREATHE.md, option D): the round 48px button passes on a phone; on a laptop, on the Breathe page, with words, square or coral it fails', async () => {
  const ring = '<svg class="ds-breathe-ring" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8"/><circle cx="10" cy="10" r="3"/></svg>';
  const button = (inside = ring, band = true) => `<div class="ds-orb ds-orb--fixed">${band ? '<div class="ds-orb-band" aria-hidden="true"></div>' : ''}<button type="button" class="ds-breathe" aria-label="Breathe">${inside}</button></div>`;
  let r = await check(button(), { phone: true });
  assert.ok(!has(r, 'breathe'), all(r));
  // Without its band (NEXT.md 8 Dec 19:24 §2.1) the page would scroll under the button.
  r = await check(button(ring, false), { phone: true });
  assert.match(all(r), /breathe: the Breathe button has no band/);
  r = await check(button(), { width: 960 });
  assert.ok(!has(r, 'breathe'), all(r));
  // On a laptop the stylesheet hides it; drawn there anyway, it fails.
  r = await check(button(), { width: 1280, extra: '.ui-root .ds-orb--fixed { display: block !important; }' });
  assert.match(all(r), /breathe: the Breathe button floats over the page on a laptop/);
  r = await check(button(), { phone: true, route: '/breathe' });
  assert.match(all(r), /breathe: the Breathe button shows on the Breathe page/);
  r = await check(button(`${ring}Breathe`), { phone: true, extra: '.ui-root .ds-breathe { width: auto !important; border-radius: 999px !important; padding: 0 16px !important; }' });
  assert.match(all(r), /breathe: the Breathe button is \d+ by 48px and not round/);
  assert.match(all(r), /breathe: the Breathe button has words \("Breathe"/);
  r = await check(button(), { phone: true, extra: '.ui-root .ds-breathe { box-shadow: inset 0 0 0 1px #FF6F5C !important; }' });
  assert.match(all(r), /breathe: the Breathe button uses coral/);
});

test('year (walk B, item 4): a date this year with its year fails; without it, or last year’s, passes', async () => {
  assert.match(all(await check(`<div class="ds-open-label">Thursday 26 November ${year}</div>`)), new RegExp(`year: "26 November ${year}"`));
  assert.ok(!has(await check('<div class="ds-open-label">Thursday 26 November</div>'), 'year'));
  assert.ok(!has(await check(`<div class="ds-open-label">Wednesday 26 November ${year - 1}</div>`), 'year'));
});

test('focus (walk B, item 1): a tool’s address with the menu’s crosshair, My Mission or Breathe showing fails; in focus mode it passes', async () => {
  const header = '<div class="hdr-frame"><button type="button" class="ds-mbtn" aria-label="Menu"><svg class="ds-bold-cross" viewBox="0 0 10 10" width="20" height="20"><path d="M0 5h10M5 0v10" stroke="currentColor"/></svg></button></div>';
  const tool = '<div class="ds-tool"><div class="ds-tool-bar"><button type="button" class="ds-tool-x" aria-label="Close and save my place"><span class="ds-x"></span></button></div></div>';
  let r = await check(header + tool, { phone: true, route: '/daily-journal' });
  assert.match(all(r), /focus: the tool at \/daily-journal isn't in focus mode: \.ds-mbtn shows/);
  r = await check(tool, { phone: true, route: '/daily-journal' });
  assert.ok(!has(r, 'focus'), all(r));
  r = await check(header, { phone: true, route: '/daily-journals' });
  assert.ok(!has(r, 'focus'), all(r));
});

test('one-sign-out (follow-up 14, item 6): the menu’s Sign out alone passes; one on the page as well fails', async () => {
  const menu = '<nav class="ds-menu"><div class="ds-mfoot"><a class="ds-mi" href="/my-account">My Account</a><button class="ds-mi ds-mi--out">Sign out</button></div></nav>';
  let r = await check(`${menu}<main><h1>My Account</h1><button class="ds-link acct-delete">Delete my account</button></main>`);
  assert.ok(!has(r, 'one-sign-out'), all(r));
  r = await check(`${menu}<main><h1>My Account</h1><button class="ds-btn ds-btn--outline">Sign out</button></main>`);
  assert.match(all(r), /one-sign-out: Sign out is offered 2 times/);
  r = await check('<main><p>Clarity Coach didn’t load.</p><button class="ds-link">Sign out</button></main>');
  assert.ok(!has(r, 'one-sign-out'), all(r));
});

test('duplicate (walk B, item 10): one action offered twice fails; each row’s own action passes', async () => {
  let r = await check('<p>No leads yet.</p><button class="ds-more ds-more--bare">Import from a spreadsheet</button><div class="cc-pfoot"><button class="ds-more ds-more--bare">Import from a spreadsheet</button></div>');
  assert.match(all(r), /duplicate: "Import from a spreadsheet" is offered 2 times/);
  r = await check('<section class="ds-card"><div class="ds-card-head"><h2 class="ds-label">Needs you</h2></div><div class="ds-li"><span class="ds-li-name">Invoice 1031</span><button class="ds-more ds-more--bare">View the invoice</button></div><div class="ds-li"><span class="ds-li-name">Invoice 1032</span><button class="ds-more ds-more--bare">View the invoice</button></div></section>');
  assert.ok(!has(r, 'duplicate'), all(r));  // Stage D, Draft 11: each chosen to-do's own "Move to top" beside its pick row is that row's.
  const pickRow = (n) => `<div class="ds-pick-wrap"><button class="ds-answer ds-answer--pick" aria-pressed="true">To-do ${n}</button><button class="ds-pick-act" aria-label="Move “To-do ${n}” to the top">Move to top</button></div>`;
  r = await check(`<div class="ds-rows ds-rows--pick" role="group" aria-label="What will you do today?">${pickRow(1)}${pickRow(2)}${pickRow(3)}</div>`);
  assert.ok(!has(r, 'duplicate'), all(r));
  // Stage D: the Dashboard's "Plan it into this week" under each Strategy below the standard, each named for its
  // Strategy, is three actions; the same words with no name, or the same name twice, is one action offered again.
  const fixItem = (name, label) => `<div class="dash-si"><div class="dash-sit"><b>“${name}” has been below your standard for 2 weeks.</b><button class="ds-link dash-fix"${label ? ` aria-label="${label}"` : ''}>Plan it into this week</button></div></div>`;
  r = await check(['Grow through referrals', 'Sustain my energy', 'Lead the team'].map((n) => fixItem(n, `Plan it into this week, for “${n}”`)).join(''));
  assert.ok(!has(r, 'duplicate'), all(r));
  r = await check(['Grow through referrals', 'Sustain my energy'].map((n) => fixItem(n)).join(''));
  assert.match(all(r), /duplicate: "Plan it into this week" is offered 2 times/);
  r = await check(['Grow through referrals', 'Grow through referrals'].map((n) => fixItem(n, `Plan it into this week, for “${n}”`)).join(''));
  assert.ok(has(r, 'duplicate'), all(r));
});

test('card with no label (walk B, item 11): its first row starts at the padding; pushed down it fails', async () => {
  const card = (style = '') => `<section class="ds-card"><a class="ds-li ds-li--go" href="#a" style="${style}"><span class="ds-li-name">Your details</span></a><a class="ds-li ds-li--go" href="#b"><span class="ds-li-name">Booking</span></a></section>`;
  for (const phone of [false, true]) {
    let r = await check(card(), { phone });
    assert.ok(!has(r, 'card'), `${phone}: ${all(r)}`);
    r = await check(card('padding-top:16px'), { phone });
    assert.match(all(r), /card: the first row of a card with no label, "Your details", starts \d+px from the card's top/, `${phone}`);
  }
});

// The UI tester's findings (FX2, 26 Nov).
test('focus (F1): in focus mode the next-session strip or the coach’s Search showing fails, on any address; hidden it passes', async () => {
  const frame = (inner) => `<div class="ui-root ds-frame-root ds-frame-root--focus"><div class="ds-frame"><div class="ds-frame-main">${inner}<div class="ds-tool"><h1 class="ds-q ds-tool-q">Who is paying?</h1></div></div></div></div>`;
  const strip = '<div class="cc-callbar" style="display:block"><span>Elena Vasquez is starting now</span></div>';
  let r = await check(frame(strip), { route: '/coach/agreements/x/edit' });
  assert.ok(rules(r).includes('focus'), r.problems.join('; '));
  r = await check(frame(strip.replace('display:block', 'display:none')), { route: '/coach/agreements/x/edit' });
  assert.ok(!rules(r).includes('focus'), r.problems.join('; '));
});

test('title-wrap (F12): a title kept off half its column wraps and fails; with its whole column, one line, it passes', async () => {
  const title = (pad) => `<header class="ds-open" style="width:760px"><h1 class="ds-page-title ds-open-title" style="padding-right:${pad}px">Strategic alignment health check</h1></header>`;
  let r = await check(title(344));
  assert.ok(rules(r).includes('title-wrap'), r.problems.join('; '));
  r = await check(title(0));
  assert.ok(!rules(r).includes('title-wrap'), r.problems.join('; '));
});

test('edge (F15): at 768px an opening 20px in passes; centred in the window it fails', async () => {
  const page = (style) => `<div class="ds-frame-root"><div class="ds-frame"><div class="ds-frame-main" style="padding:0"><div style="${style}"><header class="ds-open"><h1 class="ds-page-title ds-open-title">Peak moments</h1></header></div></div></div></div>`;
  const extra = '.ui-root[style]{padding:0!important}';
  let r = await check(page('padding:0 20px'), { width: 768, extra });
  assert.ok(!rules(r).includes('edge'), r.problems.join('; '));
  r = await check(page('max-width:696px;margin:0 auto;padding:0 32px'), { width: 768, extra });
  assert.ok(rules(r).includes('edge'), r.problems.join('; '));
});

test('progress (P15): a progress line empty at step 1 fails; a short filled start passes', async () => {
  const line = (pct) => `<div class="ds-tool" style="width:560px"><div class="ds-tool-prog"><i style="width:${pct}%"></i></div></div>`;
  let r = await check(line(0));
  assert.ok(rules(r).includes('progress'), r.problems.join('; '));
  r = await check(line(11));
  assert.ok(!rules(r).includes('progress'), r.problems.join('; '));
  // C7-T14: a long tool's first share (a third of 1 in 27, about 1.2%) passes; there's no 8% floor.
  r = await check(line(1.2));
  assert.ok(!rules(r).includes('progress'), r.problems.join('; '));
});

test('bare-zero (F8): "0 minutes" as a headline figure fails; a sentence instead passes', async () => {
  let r = await check('<section class="ds-card"><div class="ds-card-head"><h2 class="ds-label">Time credit left</h2></div><div class="ds-fig">0 minutes</div></section>');
  assert.ok(rules(r).includes('bare-zero'), r.problems.join('; '));
  r = await check('<section class="ds-card"><div class="ds-card-head"><h2 class="ds-label">Time credit left</h2></div><p class="ds-fig-empty">No time credit is set for this engagement yet.</p></section>');
  assert.ok(!rules(r).includes('bare-zero'), r.problems.join('; '));
});

test('duplicate: each card’s own action ("Show as a table" under two charts) passes; twice in one card fails', async () => {
  const card = (n) => `<section class="ds-card"><div class="ds-card-head"><h2 class="ds-label">Chart ${n}</h2></div><button class="ds-more ds-more--bare">Show as a table</button></section>`;
  let r = await check(card(1) + card(2));
  assert.ok(!rules(r).includes('duplicate'), r.problems.join('; '));
  r = await check('<section class="ds-card"><div class="ds-card-head"><h2 class="ds-label">Chart</h2></div><button class="ds-more ds-more--bare">Show as a table</button><button class="ds-more ds-more--bare">Show as a table</button></section>');
  assert.ok(rules(r).includes('duplicate'), r.problems.join('; '));
});

test('duplicate (FX8): each objective’s own answers and date, and each carried row’s answers, pass; an action twice still fails', async () => {
  const answers = (n) => `<div class="ds-rows" role="radiogroup" aria-label="How will you track it?"><button role="radio" aria-checked="${n === 1}" class="ds-row">I’ll track a number</button><button role="radio" aria-checked="${n !== 1}" class="ds-row">I’ll track a milestone</button></div>`;
  const objed = (n) => `<div class="ds-objed">${answers(n)}<div class="ds-objed-date"><button type="button" class="ds-dd">14 Jun 2027</button></div></div>`;
  let r = await check(objed(1) + objed(2) + objed(3));
  assert.ok(!has(r, 'duplicate'), all(r));
  const carry = (name) => `<div class="ds-carry-row"><span class="ds-carry-name">${name}</span><div class="ds-seg" role="radiogroup" aria-label="What happens to ${name}?"><button role="radio" aria-checked="true" class="ds-seg-btn">Keep it as it is</button><button role="radio" aria-checked="false" class="ds-seg-btn">Change it</button></div></div>`;
  r = await check(carry('Sleep 7 hours') + carry('Run three times a week'));
  assert.ok(!has(r, 'duplicate'), all(r));
  r = await check(`${objed(1)}<button class="ds-more ds-more--bare">Add another objective</button><button class="ds-more ds-more--bare">Add another objective</button>`);
  assert.match(all(r), /duplicate: "Add another objective" is offered 2 times/);
});

test('coral-fill (Tim, 26 Nov): a mistake in a coral or soft coral box fails, light and dark; ErrorMessage’s coral line passes', async () => {
  for (const theme of ['light', 'dark']) {
    let r = await check('<div class="ds-error" role="alert" style="background:var(--error);padding:12px">That didn’t save.</div>', { theme });
    assert.ok(rules(r).includes('coral-fill'), `${theme}: ${r.problems.join('; ')}`);
    r = await check('<div class="ds-error" role="alert" style="background:var(--coral-soft-tint);padding:12px">That didn’t save.</div>', { theme });
    assert.ok(rules(r).includes('coral-fill'), `${theme} tint: ${r.problems.join('; ')}`);
    r = await check('<div class="ds-error" role="alert"><span>That didn’t save. Check your connection and try again.</span></div>', { theme });
    assert.ok(!rules(r).includes('coral-fill') && !rules(r).includes('coral') && !rules(r).includes('mistake-mark'), `${theme} line: ${r.problems.join('; ')}`);
  }
});

test('mistake-mark (B450, cycle 34): a mistake with a "!", shown or hidden, or in a box fails; the plain coral line passes', async () => {
  let r = await check('<div class="ds-error" role="alert"><span aria-hidden="true">!</span><span>Type your email to carry on.</span></div>');
  assert.ok(rules(r).includes('mistake-mark'), r.problems.join('; '));
  r = await check('<div class="ds-error" role="alert"><span aria-hidden="true" style="display:none">!</span><span>Type your email to carry on.</span></div>');
  assert.ok(rules(r).includes('mistake-mark'), `hidden mark: ${r.problems.join('; ')}`);
  r = await check('<div class="si-err" role="alert" style="border:1px solid var(--line);padding:12px"><span>That code isn’t right.</span></div>');
  assert.ok(rules(r).includes('mistake-mark'), `boxed: ${r.problems.join('; ')}`);
  r = await check('<div class="ds-error" role="alert"><span>Type your email to carry on.</span></div>');
  assert.ok(!rules(r).includes('mistake-mark'), r.problems.join('; '));
});

// The Breathe tools (Tim, 26 Nov, decisions part 12; NEXT-BREATHE-TOOLS.md "Checks"): the orb in thin lines of the text
// colour, no coral or mint, the words beside it never on it, Box breathing in rounded squares, the controls 40px (44).
const ROUNDED_SQUARE = (h, r) => `M${-h} ${h - r}V${-h + r}A${r} ${r} 0 0 1 ${-h + r} ${-h}H${h - r}A${r} ${r} 0 0 1 ${h} ${-h + r}V${h - r}A${r} ${r} 0 0 1 ${h - r} ${h}H${-h + r}A${r} ${r} 0 0 1 ${-h} ${h - r}Z`;
const RINGS = (ink = 'var(--text)') => `<svg viewBox="-100 -100 200 200" width="100%" height="100%"><circle r="92" fill="none" style="stroke:var(--line)"/><circle r="60" fill="none" style="stroke:${ink}"/><circle r="14" fill="none" style="stroke:var(--text)"/></svg>`;
const SQUARES = `<svg viewBox="-100 -100 200 200" width="100%" height="100%"><path d="${ROUNDED_SQUARE(88, 22)}" fill="none" style="stroke:var(--line)"/><path d="${ROUNDED_SQUARE(60, 15)}" fill="none" style="stroke:var(--text)"/><path d="${ROUNDED_SQUARE(13, 4)}" fill="none" style="stroke:var(--text)"/></svg>`;
const breatheScreen = ({ art = RINGS(), shape = 'round', name = 'Physiological sigh', wordsStyle = '', button = '' } = {}) => `<div data-breathe="breathe"><div class="ds-bstage"><span class="ds-borb ds-borb--tool" data-breathe-orb="" data-orb-shape="${shape}" role="img" aria-label="Breathe in as it grows, and out as it shrinks."><span class="ds-borb-art">${art}</span></span><div class="ds-bwords" data-breathe-words="" style="${wordsStyle}"><div class="ds-bwords-word">Breathe in</div><div class="ds-bwords-how">through your nose</div><div class="ds-bwords-count"><strong>4</strong><span>seconds</span></div><div class="ds-bwords-name">${name}</div></div></div><div class="ds-bsession-foot"><button class="ds-btn ds-btn--outline" ${button}>Finish breathing</button></div></div>`;
const breatheRules = (r) => r.problems.filter((p) => p.startsWith('breathe-'));

test('breathe tools: the orb in thin text-colour lines with its words beside it passes, laptop and phone, light and dark; Box breathing in squares passes', async () => {
  for (const phone of [false, true]) {
    for (const theme of ['light', 'dark']) {
      let r = await check(breatheScreen(), { phone, theme });
      assert.deepEqual(breatheRules(r), [], `${phone ? 'phone' : 'laptop'} ${theme}: ${all(r)}`);
      r = await check(breatheScreen({ art: SQUARES, shape: 'square', name: 'Box breathing' }), { phone, theme });
      assert.deepEqual(breatheRules(r), [], `box ${phone ? 'phone' : 'laptop'} ${theme}: ${all(r)}`);
    }
  }
});

test('breathe-colour: a coral or mint line in the orb, or mint words, fails', async () => {
  let r = await check(breatheScreen({ art: RINGS('#FF6F5C') }));
  assert.match(all(r), /breathe-colour: coral or mint on a Breathe screen: coral on the orb's circle/);
  r = await check(breatheScreen({ art: RINGS('#5FEFBB') }), { theme: 'dark' });
  assert.match(all(r), /breathe-colour: .*mint on the orb's circle/);
  r = await check(breatheScreen({ art: RINGS('#12A672') }));
  assert.match(all(r), /breathe-colour: .*mint on the orb's circle/);
  r = await check(breatheScreen({ wordsStyle: 'color:#0B7A52' }));
  assert.match(all(r), /breathe-colour: .*mint on "Breathe in/);
});

test('breathe-words: the words drawn on top of the orb fail', async () => {
  const r = await check(breatheScreen({ wordsStyle: 'position:relative;left:-200px' }));
  assert.match(all(r), /breathe-words: the words "Breathe in/);
});

test('breathe-square: Box breathing drawn with circles fails; another exercise drawn square fails', async () => {
  let r = await check(breatheScreen({ name: 'Box breathing' }));
  assert.match(all(r), /breathe-square: Box breathing's orb draws 3 circles/);
  r = await check(breatheScreen({ art: SQUARES, shape: 'square', name: 'Vagal breathing' }));
  assert.match(all(r), /breathe-square: "Breathe in.*" is drawn square/);
});

test('breathe-height: a button off 40px on a laptop (44px on a phone) fails; the shared button passes', async () => {
  const squat = '.ui-root .ds-bsession-foot .ds-btn:not(#_):not(#_) { min-height: 0 !important; height: auto !important; padding-block: 0 !important; }';
  let r = await check(breatheScreen(), { extra: squat });
  assert.match(all(r), /breathe-height: "Finish breathing" is (?!40px)\d+px high on a Breathe screen \(40px\)/);
  r = await check(breatheScreen(), { phone: true, extra: squat });
  assert.match(all(r), /breathe-height: "Finish breathing" is (?!44px)\d+px high on a Breathe screen \(44px\)/);
});

// Fix list 6 (Tim, 3 Dec).
const CHEV = (dir) => `<span class="ds-chevron-line" aria-hidden="true"><span class="ds-chevron-base"><span class="ds-chevron ds-chevron--${dir}" aria-hidden="true"></span></span></span>`;
const CHEVRONS = `<p><a class="ds-more" href="#"><span>View all</span>${CHEV('right')}</a></p>`
  + `<p><a class="ds-more" href="#">${CHEV('left')}<span>Back to sign in</span></a></p>`
  + `<p><button type="button" class="ds-btn ds-btn--outline" aria-expanded="false"><span>Filter</span>${CHEV('down')}</button></p>`
  + `<p><button type="button" class="ds-btn ds-btn--outline" aria-expanded="true"><span>Newest first</span>${CHEV('up')}</button></p>`;

test('chevron-centre (item 1): the shared chevron beside words is centred on their capitals, every direction; on the x-height it fails', async () => {
  for (const phone of [false, true]) {
    const r = await check(CHEVRONS, { phone });
    assert.ok(!has(r, 'chevron-centre'), all(r));
    assert.equal(r.chevrons.length, 4);
    for (const c of r.chevrons) assert.ok(Math.abs(c.off) <= 0.5, `${c.label} ${c.off}`);
  }
  // The rule before fix list 6: half the x-height above the baseline, about 1.4px under the capitals' middle.
  const r = await check(CHEVRONS, { extra: '.ui-root .ds-chevron-line { --chev-half: 0.5ex !important; }' });
  assert.match(all(r), /chevron-centre: the chevron beside "View all" \(right\) is \d\.\d\dpx below the middle of the capitals/);
  assert.match(all(r), /chevron-centre: the chevron beside "Back to sign in" \(left\) is/);
});

test('chevron-centre: a chevron beside a two-line name (.ds-chevron--block) and one with no words are not measured', async () => {
  const r = await check('<button type="button" class="ds-btn" aria-label="Next month"><span class="ds-chevron ds-chevron--right"></span></button><button type="button" class="ds-btn"><span>Name</span><span class="ds-chevron ds-chevron--down ds-chevron--block" style="--chev-block-shift: 9px"></span></button>');
  assert.ok(!has(r, 'chevron-centre'), all(r));
});

const CENTRED = (above, under = '') => `<main><div style="width:360px;margin:0 auto">${above}<div style="text-align:center"><h1 class="si-ttl" style="text-align:center;margin:0">Reset your password</h1><p style="text-align:center">Type your email.</p><button type="button" class="ds-btn ds-btn--primary" style="width:100%">Email my reset link</button>${under}</div></div></main>`;
test('centred-top (item 2): a left-aligned back link above a centred title fails; the same link centred under the main button passes', async () => {
  for (const phone of [false, true]) {
    let r = await check(CENTRED('<a href="#" style="display:inline-block">Back to sign in</a>'), { phone });
    assert.match(all(r), /centred-top: above the centred title "Reset your password", "Back to sign in" is off its middle/);
    r = await check(CENTRED('', '<p style="text-align:center"><a href="#">Back to sign in</a></p>'), { phone });
    assert.ok(!has(r, 'centred-top'), all(r));
    // Centred above the title (a short message's own line) passes; a left-aligned page keeps Back at the top.
    r = await check(CENTRED('<p style="text-align:center;margin:0">One more step</p>'), { phone });
    assert.ok(!has(r, 'centred-top'), all(r));
    r = await check('<main><div style="width:360px;margin:0 auto"><a href="#">Back to My Account</a><h1 class="si-ttl" style="margin:0">Your email</h1><p>Type your new email.</p></div></main>', { phone });
    assert.ok(!has(r, 'centred-top'), all(r));
  }
});

const HEADER = '<div class="hdr hdr-frame" style="padding:16px 20px"><button type="button" class="ds-mbtn hdr-frame-menu" aria-label="Menu" style="all:unset;display:inline-block;width:44px;height:44px;flex:none"></button><button type="button" class="hdr-mbox" title="Lead a calm, focused team.">My Mission<b>Lead a calm, focused team.</b></button></div>';
test('tap44 (item 4): the phone header’s My Mission box is drawn 40px and tapped 44px, clear of the crosshair; a 40px hit area or one over the crosshair fails', async () => {
  let r = await check(HEADER, { phone: true });
  assert.ok(!/My Mission/.test(all(r)), all(r));
  r = await check(HEADER, { phone: true, extra: '.ui-root .hdr-mbox:not(#_)::after { display: none; }' });
  assert.match(all(r), /tap44: My Mission in the header has a 40px high tap area \(44\)/);
  r = await check(HEADER, { phone: true, extra: '.ui-root .hdr-mbox:not(#_)::after { left: -40px; }' });
  assert.match(all(r), /tap44: My Mission's tap area in the header overlaps "Menu"'s by \d+ by \d+px/);
});

// plan-words (follow-up 7, parts 6 and 7b; helper A): the old plan names and a rate in words fail; Basic's "Free" price
// (data-price) and "£19/month" pass.
test('plan-words: "Individual plan", "On Individual", a plan named Free and "£19 a month" fail; Basic, Free as a price and £19/month pass', async () => {
  let r = await check('<div class="cl-plans"><div class="cl-plan"><h2 class="cl-plan-name">Basic</h2><p class="cl-plan-price" data-price="">Free</p></div><div class="cl-plan"><h2 class="cl-plan-name">Pro</h2><p class="cl-plan-price" data-price="">£19<span class="cl-plan-unit">/month</span></p></div></div>');
  assert.equal(r.problems.filter((p) => p.startsWith('plan-words')).length, 0, r.problems.join('; '));
  r = await check('<div class="cl-plans"><div class="cl-plan"><h2 class="cl-plan-name">Free</h2></div></div><p>Your Individual plan ends soon.</p><p>On Individual and Executive</p><p>It costs £19 a month.</p>');
  const said = r.problems.filter((p) => p.startsWith('plan-words')).join('; ');
  for (const must of ['Individual plan', 'On Individual', 'a rate in words', 'named "Free"']) assert.ok(said.includes(must), `fails ${must}: ${said}`);
});

// one-h1 (follow-up 7, part 4; Claude's client walk, 3 Dec): every client page has exactly one level-1 heading a screen
// reader reaches. A guided tool's title is a screen-reader-only h1 over its h2 question (GuidedTool), drawn as before.
const TOOLPAGE = (h1 = '') => `<main><div class="ds-guide ds-guide--fullscreen ds-guide--focus" role="dialog" aria-modal="true" aria-label="Pressure plan"><div class="ds-tool">${h1}<div class="ds-guide-label ds-guide-name"><span aria-hidden="true">Pressure plan</span></div><h2 class="ds-q ds-guide-question" tabindex="-1">What’s the moment?</h2></div></div></main>`;
test('one-h1 (follow-up 7, part 4): a tool whose question is an h2 with no h1 fails; its title as a screen-reader h1 passes, laptop and phone, light and dark', async () => {
  for (const phone of [false, true]) {
    for (const theme of ['light', 'dark']) {
      let r = await check(TOOLPAGE(), { phone, theme, route: '/pressure-plan' });
      assert.match(all(r), /one-h1: no level-1 heading \(the first heading is the h2 "What’s the moment\?"\)/);
      r = await check(TOOLPAGE('<h1 class="ds-sr ds-guide-h1">Pressure plan</h1>'), { phone, theme, route: '/pressure-plan' });
      assert.ok(!has(r, 'one-h1'), all(r));
    }
  }
});

test('one-h1 (follow-up 8, item 3): on a tool page the level-1 heading is the tool\'s name, never its question', async () => {
  const FRAME = (inner) => `<main><div class="ds-tool">${inner}<div class="ds-open-label">Daily plan</div></div></main>`;
  for (const phone of [false, true]) {
    // The question as the h1 fails.
    let r = await check(FRAME('<h1 class="ds-q ds-tool-q">How did you sleep last night?</h1>'), { phone, route: '/daily-plan', toolNames: ['Daily plan'] });
    assert.match(all(r), /one-h1: the level-1 heading is the question "How did you sleep last night\?"/);
    // Another name fails.
    r = await check(FRAME('<h1 class="ds-sr ds-tool-h1">Plan</h1><h2 class="ds-q ds-tool-q">How did you sleep last night?</h2>'), { phone, route: '/daily-plan', toolNames: ['Daily plan'] });
    assert.match(all(r), /one-h1: the level-1 heading "Plan" isn't the tool's name \(Daily plan\)/);
    // The name, or the name and the day, passes.
    for (const h1 of ['Daily plan', 'Daily plan, Monday’s plan']) {
      r = await check(FRAME(`<h1 class="ds-sr ds-tool-h1">${h1}</h1><h2 class="ds-q ds-tool-q">How did you sleep last night?</h2>`), { phone, route: '/daily-plan', toolNames: ['Daily plan'] });
      assert.ok(!has(r, 'one-h1'), all(r));
    }
    // Breathe's own page.
    r = await check('<main class="bt-page"><h1 class="ds-q bt-q">Which breathing do you want?</h1></main>', { phone, route: '/breathe', toolNames: ['Breathe'] });
    assert.match(all(r), /one-h1: the level-1 heading is the question/);
    r = await check('<main class="bt-page"><h1 class="ds-sr bt-h1">Breathe</h1><h2 class="ds-q bt-q">Which breathing do you want?</h2></main>', { phone, route: '/breathe', toolNames: ['Breathe'] });
    assert.ok(!has(r, 'one-h1'), all(r));
  }
});

test('one-h1: two level-1 headings fail; a hidden, inert or aria-hidden one, an open panel\'s own h1, a coach page and a fixture with no route are not counted', async () => {
  const PAGE = '<main><header class="ds-open"><h1 class="ds-page-title ds-open-title">Home</h1></header></main>';
  let r = await check(PAGE + '<section><h1>Second</h1></section>', { route: '/welcome' });
  assert.match(all(r), /one-h1: 2 level-1 headings: "HOME", "Second"/);
  r = await check(PAGE + '<div role="heading" aria-level="1">Also</div>', { route: '/welcome' });
  assert.match(all(r), /one-h1: 2 level-1 headings/);
  for (const hidden of ['<h1 hidden>X</h1>', '<div inert><h1>X</h1></div>', '<div aria-hidden="true"><h1>X</h1></div>', '<h1 style="display:none">X</h1>', '<div class="ds-panel" role="dialog" aria-modal="true"><h1>Panel</h1></div>']) {
    r = await check(PAGE + hidden, { route: '/welcome' });
    assert.ok(!has(r, 'one-h1'), `${hidden}: ${all(r)}`);
  }
  r = await check('<main><h2>Only an h2</h2></main>', { route: '/coach/today' });
  assert.ok(!has(r, 'one-h1'), all(r));
  r = await check('<main><h2>Only an h2</h2></main>');
  assert.ok(!has(r, 'one-h1'), all(r));
});

test('action-once (follow-up 12): a sentence naming an action offered again under it fails; the action as the sentence’s link passes', async () => {
  let r = await check('<p class="cl-say">To switch plans or cancel, use Manage my plan.</p><button class="ds-btn ds-btn--text">Manage my plan</button>');
  assert.match(all(r), /action-once: "To switch plans or cancel, use Manage my plan\." names "Manage my plan"/);
  r = await check('<p class="cl-say">To switch plans or cancel, use <button type="button" class="ds-inline-link">Manage my plan</button>.</p>');
  assert.ok(!has(r, 'action-once'), all(r));
  r = await check('<p class="cl-say">Your plan stays on until Fri 18 Dec, so check your card.</p><button class="ds-btn ds-btn--primary">Manage my plan</button>');
  assert.ok(!has(r, 'action-once'), all(r));
});

// Follow-up 18, item 1 (Tim, 7 Dec): the tick box on its words' first line, within 1px, on every list with tick boxes.
const TICK_SVG = '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const todoRow = (title, line = '', open = '') => `<div role="listitem"><div class="ds-todo"><button type="button" role="checkbox" class="ds-check-box" aria-checked="false" aria-label="Mark ${title} as done"><span>${TICK_SVG}</span></button><button type="button" class="ds-todo-open"${open}><span class="ds-todo-text">${title}</span>${line ? `<span class="ds-todo-line"><span class="ds-todo-tag">${line}</span></span>` : ''}</button></div></div>`;

test('tick-line: the shared to-do row, one line or two, passes at both sizes; its offsets are listed', async () => {
  for (const phone of [false, true]) {
    const r = await check(`<div role="list">${todoRow('Reply to Amelia Hart')}${todoRow('Chase Chloe’s overdue invoice', 'Overdue since yesterday')}${todoRow('Send the October timesheet to Tessaline Partners before Friday’s board meeting so they can approve it', 'Due Wed')}</div>`, { phone });
    assert.deepEqual(r.problems.filter((p) => p.startsWith('tick-line')), [], r.problems.join('; '));
    assert.equal(r.ticks.length, 3);
    assert.ok(r.ticks.every((t) => Math.abs(t.off) <= 1), JSON.stringify(r.ticks));
  }
});

test('tick-line: a one-line title centred in a 44px open button (the coach row of 7 Dec) fails; so does a box centred on two lines', async () => {
  const r = await check(`<div role="list">${todoRow('Reply to Amelia Hart', '', ' style="min-height:44px;display:grid;align-content:center"')}</div>`);
  assert.match(r.problems.join('; '), /tick-line: the tick box beside "Reply to Amelia Hart" is \d+\.\dpx above the middle of its first line/);
  const two = await check('<ul><li style="display:flex;align-items:center;gap:12px"><input type="checkbox" aria-label="Done" style="width:24px;height:24px;margin:0"><span><span style="display:block;font-size:16px;line-height:24px">Weekly strategic block</span><span style="display:block;font-size:13px;line-height:20px">Once this week</span></span></li></ul>');
  assert.match(two.problems.join('; '), /tick-line: the tick box beside "Weekly strategic block" is 10\.0px below/);
});

test('tick-line: a tick at the end of its row (a habit in Log today) is not a leading tick box and is left alone', async () => {
  const r = await check('<ul><li style="display:flex;align-items:center;justify-content:space-between"><span><span style="display:block;font-size:16px;line-height:24px">Weekly strategic block</span><span style="display:block;font-size:13px;line-height:20px">Once this week</span></span><input type="checkbox" aria-label="Done" style="width:24px;height:24px;margin:0"></li></ul>');
  assert.deepEqual(r.problems.filter((p) => p.startsWith('tick-line')), []);
  assert.equal(r.ticks.length, 0);
});

// Cycle 4 (NEXT.md 8 Dec 00:35): the coach's phone bottom bar over the part-refunded invoice's rows.
const BAR = '<nav class="cc-phonebar cc-tabbar" style="position:fixed;left:0;right:0;bottom:0;height:64px;background:var(--bg)"><a class="ds-link" href="#">Today</a></nav>';
const ROWS = Array.from({ length: 30 }, (_, i) => `<div class="ds-li"><span class="ds-li-name">Row ${i + 1}</span></div>`).join('');
test('bar-room: a page whose last rows stay under the fixed bottom bar fails; room at its foot passes, long or short', async () => {
  const bad = await check(`<main>${ROWS}<div class="ds-li"><span class="ds-li-name">Refunded</span></div></main>${BAR}`, { phone: true });
  assert.ok(bad.problems.some((p) => /^bar-room: "Refunded" sits \d+px under the bar/.test(p)), bad.problems.join('; '));
  const good = await check(`<main style="padding-bottom:104px">${ROWS}<div class="ds-li"><span class="ds-li-name">Refunded</span></div></main>${BAR}`, { phone: true });
  assert.deepEqual(good.problems.filter((p) => p.startsWith('bar-room')), []);
  const short = await check(`<main style="padding-bottom:104px"><div class="ds-li"><span class="ds-li-name">Due</span></div></main>${BAR}`, { phone: true });
  assert.deepEqual(short.problems.filter((p) => p.startsWith('bar-room')), []);
  // Scrolled half way, the check still reads the page's end.
  await tab.evaluate(() => window.scrollTo(0, 300));
  const mid = await tab.evaluate(designProblems, { phone: true });
  assert.deepEqual(mid.problems.filter((p) => p.startsWith('bar-room')), [], 'read from the end, wherever it is scrolled');
  // An open panel is its own layer.
  const panel = await check(`<main>${ROWS}<div class="ds-li"><span class="ds-li-name">Refunded</span></div></main>${BAR}<div role="dialog" aria-label="Refund" style="position:fixed;inset:0;background:var(--bg)">Refund</div>`, { phone: true });
  assert.deepEqual(panel.problems.filter((p) => p.startsWith('bar-room')), []);
});

// The step frame (NEXT.md 8 Dec 00:00, item 3; 00:35, answer 6): no step counter, Back at the top, and Next alone on a
// step that can be left empty. The fixtures are drawn as ToolFrame, GuidedTool and a stepped panel draw them.
const TOP = '<div class="ds-tool-bar"><div class="ds-tool-lead"><button type="button" class="ds-tool-backtop" aria-label="Back"><span class="ds-chevron ds-chevron--left" aria-hidden="true"></span></button><span class="ds-tool-name" aria-hidden="true">Daily plan</span></div><div class="ds-tool-end"><button type="button" class="ds-tool-x" aria-label="Close and save my place"><span class="ds-x" aria-hidden="true"></span></button></div></div>';
const PROG = '<div class="ds-tool-prog" role="progressbar" aria-label="Daily plan: progress" aria-valuenow="40" aria-valuetext="40% done"><i style="width:40%"></i></div>';
const tool = (foot, bar = TOP) => `<div class="ds-tool">${bar}${PROG}<div class="ds-tool-step-body"><h2 class="ds-q ds-tool-q">What would make today a good day?</h2></div><div class="ds-tool-foot">${foot}</div></div>`;
const NEXT = '<button type="button" class="ds-btn ds-btn--primary ds-tool-next">Next</button>';

test('tool-frame: the new frame passes: Back and the name at the top, the progress line, Next alone, laptop and phone', async () => {
  for (const phone of [false, true]) {
    const r = await check(tool(NEXT), { phone });
    assert.deepEqual(r.problems.filter((p) => p.startsWith('tool-frame')), [], all(r));
    // A one-tap step: no Next, so its skip stands alone.
    const one = await check(tool('<button type="button" class="ds-more ds-more--bare ds-tool-skip" data-skip="no-next">Skip this step</button>'), { phone });
    assert.ok(!has(one, 'tool-frame'), all(one));
    // Next would be blocked (the step's check still has something to say), or the quiet word does another job.
    for (const why of ['blocked', 'leave']) {
      const ok = await check(tool(`${NEXT}<button type="button" class="ds-more ds-more--bare ds-tool-skip" data-skip="${why}">${why === 'leave' ? 'Do this later' : 'Skip this step'}</button>`), { phone });
      assert.ok(!has(ok, 'tool-frame'), `${why}: ${all(ok)}`);
    }
  }
});

test('tool-frame: "Step 6 of 11" and "Question 2 of 5" fail wherever they are drawn; hidden ones and ordinary words pass', async () => {
  const bar = '<div class="ds-tool-bar"><button type="button" class="ds-tool-x" aria-label="Close and save my place"><span class="ds-x"></span></button><span class="ds-tool-step">Step 6 of 11</span></div>';
  let r = await check(tool(NEXT, bar));
  assert.match(all(r), /tool-frame: a step counter "Step 6 of 11"/);
  r = await check('<div class="ds-dialog-titles"><p class="ds-dialog-eyebrow">Question 2 of 5</p><h2>Add client</h2></div>');
  assert.match(all(r), /tool-frame: a step counter "Question 2 of 5"/);
  r = await check('<p class="cc-today-step"><span>Step 1 of 3</span><span>~3 minutes</span></p>');
  assert.match(all(r), /tool-frame: a step counter "Step 1 of 3"/);
  r = await check('<span class="ds-sr">Step 1 of 3</span><p>Take one step at a time.</p><p>Project 2 of 7 is next.</p>');
  assert.ok(!has(r, 'tool-frame'), all(r));
});

test('tool-frame: Back at a tool\'s foot fails, in the tool and in a stepped panel; "Back to results" and a page\'s own Back pass', async () => {
  let r = await check(tool(`${NEXT}<button type="button" class="ds-more ds-tool-back"><span>Back</span></button>`));
  assert.match(all(r), /tool-frame: Back at the foot of a tool/);
  r = await check('<div class="ds-guide"><div class="ds-tool ds-guide-tool"><div class="ds-tool-foot ds-guide-foot"><button type="button" class="ds-btn ds-btn--primary ds-guide-next">Next</button><button type="button" class="ds-more ds-guide-back">Back</button></div></div></div>');
  assert.match(all(r), /tool-frame: Back at the foot of a tool/);
  r = await check(`<div class="ds-dialog" role="dialog">${PROG}<div class="ds-dialog-body"><p>Pick today’s to-dos.</p></div><div class="ds-dialog-foot"><button type="button" class="ds-link">Back</button><button type="button" class="ds-btn ds-btn--primary ds-panel-go">Next</button></div></div>`);
  assert.match(all(r), /tool-frame: Back at the foot of a tool/);
  r = await check(tool(`${NEXT}<button type="button" class="ds-btn ds-btn--text">Back to results</button>`));
  assert.ok(!has(r, 'tool-frame'), all(r));
  r = await check('<main><a class="ds-more" href="#">Back</a><div class="ds-dialog-foot"><button class="ds-link">Back</button><button class="ds-btn ds-btn--primary">Save</button></div></main>');
  assert.ok(!has(r, 'tool-frame'), all(r));
});

test('tool-frame: Next with "Skip this step", "Skip", "Leave it out" or "Skip for now" on a step that can be left empty fails, on a phone too', async () => {
  for (const phone of [false, true]) {
    for (const words of ['Skip this step', 'Skip', 'Leave it out']) {
      const r = await check(tool(`${NEXT}<button type="button" class="ds-more ds-more--bare ds-tool-skip">${words}</button>`), { phone });
      assert.match(all(r), new RegExp(`tool-frame: Next and "${words}" together on a step that can be left empty`), `${words}: ${all(r)}`);
    }
    const unsaid = await check(tool(`${NEXT}<button type="button" class="ds-more ds-more--bare ds-tool-skip" data-skip="unsaid">Skip this step</button>`), { phone });
    assert.ok(has(unsaid, 'tool-frame'), all(unsaid));
    const panel = await check(`<div class="ds-dialog" role="dialog">${PROG}<div class="ds-dialog-body"><p>Where are they?</p></div><div class="ds-dialog-foot"><button type="button" class="ds-link" data-action="skip">Skip for now</button><button type="button" class="ds-btn ds-btn--primary">Next</button></div></div>`, { phone });
    assert.match(all(panel), /tool-frame: Next and "Skip for now" together/);
  }
});

// B75 (cycle 5): a long tool name cut in the top row on a phone ("WEEKLY PERFORMANCE DE…") fails; the short name or
// the name wrapped onto two lines passes.
test('tool-frame: a tool name cut in the top row fails on a phone; its short name, or the name wrapped, passes', async () => {
  const bar = (name, cls = '') => `<div class="ds-tool-bar" style="width:240px"><div class="ds-tool-lead"><button type="button" class="ds-tool-backtop" aria-label="Back"><span class="ds-chevron ds-chevron--left" aria-hidden="true"></span></button><span class="ds-tool-name${cls}" aria-hidden="true">${name}</span></div><div class="ds-tool-end"><button type="button" class="ds-tool-x" aria-label="Close and save my place"><span class="ds-x" aria-hidden="true"></span></button></div></div>`;
  const cut = await check(tool(NEXT, bar('Weekly performance debrief')), { phone: true });
  assert.match(all(cut), /tool-frame: the tool's name "Weekly performance debrief" is cut in its top row/);
  const short = await check(tool(NEXT, bar('Debrief')), { phone: true });
  assert.ok(!has(short, 'tool-frame'), all(short));
  const wrapped = await check(tool(NEXT, bar('Weekly performance debrief', ' ds-tool-name--wrap')), { phone: true });
  assert.ok(!has(wrapped, 'tool-frame'), all(wrapped));
});

// Cycle 6 (NEXT.md 8 Dec 04:25): a toast never covers content or buttons (toast-clear), and the shared placement
// (src/components/design/toastPlace.js) always finds it a clear place: a free corner, or room the page keeps for it.
const TOAST = (words = 'Added to today and this week.') => `<div class="ui-root ds-portal"><div class="ds-toast-region" role="status"><div class="ds-toast ds-toast--shown"><span class="ds-toast-text">${words}</span><button type="button" class="ds-toast-undo">Undo</button></div></div></div>`;
const LONG = Array.from({ length: 40 }, (_, i) => `<div class="ds-li"><span class="ds-li-name">Row ${i + 1}</span><button class="ds-btn ds-btn--outline">Edit</button></div>`).join('');
const placer = readFileSync(fileURLToPath(new URL('../../src/components/design/toastPlace.js', import.meta.url)), 'utf8');
async function place() {
  await tab.addScriptTag({ type: 'module', content: `${placer}\nwindow.__placed = placeToast({ region: document.querySelector('.ds-toast-region'), toast: document.querySelector('.ds-toast'), layer: document.querySelector('.ds-portal') });` });
  await tab.waitForFunction(() => typeof window.__placed === 'function');
  await tab.waitForTimeout(700);
  return tab.evaluate(designProblems, { phone: false });
}

test('toast-clear: a toast over rows and their buttons fails, phone and laptop, light and dark', async () => {
  for (const phone of [false, true]) {
    for (const theme of ['light', 'dark']) {
      const r = await check(`<main>${LONG}</main>${TOAST()}`, { phone, theme });
      assert.ok(r.problems.some((p) => /^toast-clear: the toast "Added to today and this week\.Undo" covers /.test(p)), `${phone} ${theme}: ${r.problems.join('; ')}`);
    }
  }
});

test('toast-clear: a toast over nothing passes; what lies under a panel\'s scrim is not seen', async () => {
  const empty = await check(`<main><div class="ds-li"><span class="ds-li-name">Only row</span></div></main>${TOAST()}`, { phone: true });
  assert.deepEqual(empty.problems.filter((p) => p.startsWith('toast-clear')), []);
  const scrim = await check(`<main>${LONG}</main><div class="ds-scrim" style="position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:10"></div>${TOAST()}`, { phone: true });
  assert.deepEqual(scrim.problems.filter((p) => p.startsWith('toast-clear')), []);
});

test('toast-clear: the shared placement makes room on a full phone page and on a laptop, so nothing is covered', async () => {
  for (const [phone, width] of [[true, 390], [false, 1280]]) {
    await check(`<main>${LONG}</main>${TOAST()}`, { phone, width });
    await tab.evaluate(() => window.scrollTo(0, 400));
    const before = await tab.evaluate(() => window.scrollY);
    const r = await place();
    assert.deepEqual(r.problems.filter((p) => p.startsWith('toast-clear')), [], `${width}: ${r.problems.join('; ')}`);
    assert.ok(await tab.evaluate(() => window.scrollY) > before, 'what was under the toast scrolled up clear of it');
    await tab.evaluate(() => window.__placed());
    assert.equal(await tab.evaluate(() => document.querySelector('.ds-toast-strip')), null, 'put back as it goes');
  }
});

// B514 (cycle 37): the scroll that made the toast's room is given back as the toast goes, unless the person scrolled.
test('toast-clear: the room\'s scroll is given back as the toast goes; a person\'s own scroll since then stands', async () => {
  for (const own of [false, true]) {
    await check(`<main>${LONG}</main>${TOAST()}`, { phone: true, width: 390 });
    await tab.evaluate(() => window.scrollTo(0, 400));
    const r = await place();
    assert.deepEqual(r.problems.filter((p) => p.startsWith('toast-clear')), [], r.problems.join('; '));
    const during = await tab.evaluate(() => window.scrollY);
    assert.ok(during > 400, `scrolled for its room: ${during}`);
    if (own) { await tab.mouse.move(195, 300); await tab.mouse.wheel(0, -100); await tab.waitForTimeout(300); }
    const mine = await tab.evaluate(() => window.scrollY);
    await tab.evaluate(() => window.__placed(true));
    await tab.waitForTimeout(900);
    const after = await tab.evaluate(() => window.scrollY);
    if (own) assert.ok(Math.abs(after - mine) <= 2, `the person's scroll stands: ${mine} → ${after}`);
    else assert.ok(Math.abs(after - 400) <= 2, `given back: ${after}`);
  }
});

// B582 (cycle 41; NEXT.md 11 Dec 05:22): a control reached while the toast's room shows (Tab, or a row tapped open below
// it) is brought into view above the strip, never left under the toast; one left there fails, phone and laptop.
test('toast-clear: a control focused while the toast shows lands above its room; one left under the strip fails', async () => {
  for (const [phone, width] of [[true, 390], [false, 1280]]) {
    await check(`<main>${LONG}</main>${TOAST()}`, { phone, width });
    await tab.evaluate(() => window.scrollTo(0, 400));
    const r = await place();
    assert.deepEqual(r.problems.filter((p) => p.startsWith('toast-clear')), [], `${width}: ${r.problems.join('; ')}`);
    // The first row's Edit whose box lies under the strip, as Send lay under "Invoice for £200 sent" on Needs you.
    const at = await tab.evaluate(() => {
      const strip = document.querySelector('.ds-toast-strip').getBoundingClientRect();
      const b = [...document.querySelectorAll('main .ds-btn')].find((x) => { const q = x.getBoundingClientRect(); return q.top > strip.top + 2 && q.bottom < innerHeight; });
      if (!b) return null;
      b.focus();
      const q = b.getBoundingClientRect();
      return { top: q.top, bottom: q.bottom, strip: document.querySelector('.ds-toast-strip').getBoundingClientRect().top };
    });
    assert.ok(at, `${width}: a button lay under the strip`);
    assert.ok(at.bottom <= at.strip + 0.5, `${width}: focused, it is brought above the strip: ${JSON.stringify(at)}`);
    const after = await tab.evaluate(designProblems, { phone });
    assert.deepEqual(after.problems.filter((p) => p.startsWith('toast-clear')), [], `${width}: ${after.problems.join('; ')}`);
    // Without the room's scroll padding the focused button stays under the strip: the check says so.
    await tab.evaluate(() => {
      document.documentElement.style.scrollPaddingBottom = '0px';
      const strip = document.querySelector('.ds-toast-strip').getBoundingClientRect();
      const b = [...document.querySelectorAll('main .ds-btn')].find((x) => { const q = x.getBoundingClientRect(); return q.top > strip.top + 2 && q.bottom < innerHeight; });
      b.focus({ preventScroll: true });
    });
    const left = await tab.evaluate(designProblems, { phone });
    assert.ok(left.problems.some((p) => /^toast-clear: .* covers the focused button/.test(p)), `${width}: ${left.problems.join('; ')}`);
    await tab.evaluate(() => window.__placed(true));
    assert.equal(await tab.evaluate(() => document.documentElement.style.scrollPaddingBottom), '', 'the padding is put back');
  }
});

// B476 (cycle 37; NEXT.md 10 Dec 16:22): in a phone sheet the toast takes the sheet's header line, clear of the ×, and
// covers none of the body's fields; the sheet's title under it is given up on purpose (data-toast-place="sheet").
const SHEET = `<div class="ui-root ds-modal--shown"><div class="ds-dialog ds-dialog--phone" style="position:fixed;left:0;right:0;top:20px;bottom:0;display:flex;flex-direction:column;background:var(--bg);z-index:5"><div class="ds-dialog-head" style="display:flex;justify-content:space-between;align-items:center;box-sizing:border-box;height:68px;padding:0 16px"><h2 class="ds-dialog-title" style="margin:0">Setting up Ottilie</h2><button type="button" aria-label="Close" style="width:44px;height:44px">x</button></div><div class="ds-dialog-body" style="flex:1;overflow:auto;padding:0 16px">${LONG}</div></div></div>`;
test('toast-clear: in a phone sheet the toast sits in its header line, clear of the × and of every field', async () => {
  const before = await check(`<main></main>${SHEET}${TOAST('Ottilie Brennan is in your clients')}`, { phone: true, width: 390 });
  assert.ok(before.problems.some((p) => p.startsWith('toast-clear')), 'at the foot it covers the sheet\'s rows');
  const r = await place();
  assert.deepEqual(r.problems.filter((p) => p.startsWith('toast-clear')), [], r.problems.join('; '));
  const g = await tab.evaluate(() => {
    const t = document.querySelector('.ds-toast').getBoundingClientRect();
    const h = document.querySelector('.ds-dialog-head').getBoundingClientRect();
    const x = document.querySelector('.ds-dialog-head button').getBoundingClientRect();
    return { top: t.top, bottom: t.bottom, right: t.right, headTop: h.top, headBottom: h.bottom, xLeft: x.left, mark: document.querySelector('.ds-toast-region').getAttribute('data-toast-place') };
  });
  assert.ok(g.top >= g.headTop - 1 && g.top < g.headBottom && g.right <= g.xLeft, JSON.stringify(g));
  assert.equal(g.mark, 'sheet');
  await tab.evaluate(() => window.__placed(true));
  assert.equal(await tab.evaluate(() => document.querySelector('.ds-toast-region').getAttribute('data-toast-place')), null, 'put back as it goes');
});

test('toast-clear: on a laptop page with room beside its column the toast moves to the free corner, nothing scrolled', async () => {
  await check(`<div class="ds-frame"><nav class="ds-frame-side"></nav><div class="ds-frame-main"><main style="max-width:520px">${LONG}</main></div></div>${TOAST()}`, { width: 1280 });
  await tab.evaluate(() => window.scrollTo(0, 400));
  const r = await place();
  assert.deepEqual(r.problems.filter((p) => p.startsWith('toast-clear')), [], r.problems.join('; '));
  assert.equal(await tab.evaluate(() => window.scrollY), 400);
  assert.equal(await tab.evaluate(() => document.querySelector('.ds-toast-strip')), null);
});

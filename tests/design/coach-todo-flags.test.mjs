// Follow-up 18's coach to-dos, as the design checks read them (NEXT.md 19:25, item 3; Claude confirming Tim's 14:55
// decision, 7 Dec 2026): an overdue to-do says "Overdue since Tue 8 Dec" in grey words, never red, and its priority is
// one of four flags in greys and black, never a coral box. These fixtures prove the lasting checks leave that alone
// (designProblems' coral and coral-fill, importantMarks, sideLines) and still fail the coral forms it replaced.
//
//   node --import ./tests/scores/register.mjs --test tests/design/coach-todo-flags.test.mjs
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { designProblems } from './design-rules.mjs';
import { importantMarks, sideLines } from '../buttons/buttons-check.mjs';

const css = (p) => fileURLToPath(new URL(`../../src/${p}`, import.meta.url));
const STYLES = ['styles/tokens.css', 'styles/buttons.css', 'components/design/design.css', 'components/design/blocks.css', 'pages/coach/todos.css'].map(css);
const FLAG = (p) => `<svg class="cc-flag cc-flag--p${p}" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M3.5 14.5V2.5M3.5 3h8.5l-2 3.25 2 3.25H3.5"/></svg>`;
// CoachTodoRow's markup (src/pages/coach/todoParts.jsx): the tick box, the title, then the quiet line with when, the
// flag and its "P1", and the client.
const ROW = (p, when) => `<div class="cc-todo-row" role="listitem" data-priority="${p}" data-overdue="${when.startsWith('Overdue') ? 'true' : ''}"><div class="ds-todo cc-todo">`
  + `<button type="button" role="checkbox" class="ds-check-box" aria-checked="false" aria-label="Mark “Send Ellie the notes”, priority ${p}, as done"><span></span></button>`
  + `<button type="button" class="ds-todo-open cc-todo-open"><span class="ds-todo-text">Send Ellie the notes<span class="ds-sr">, priority ${p}</span></span>`
  + `<span class="ds-todo-line"><span class="ds-todo-tag" data-fact="${when.startsWith('Overdue') ? 'overdue' : 'when'}">${when}</span>`
  + `<span class="ds-todo-tag cc-todo-flag" data-fact="priority" aria-hidden="true">${FLAG(p)}P${p}</span><span class="ds-todo-tag">Ellie Dubuque</span></span></button></div></div>`;
const LIST = `<div class="ds-todos" role="list" style="width:520px">${ROW(1, 'Overdue since Tue 8 Dec')}${ROW(2, 'Today, 15:00')}${ROW(3, 'Tomorrow')}${ROW(4, 'Overdue since yesterday')}</div>`;

let browser;
let tab;
before(async () => {
  browser = await chromium.launch({ args: ['--mute-audio'] });
  tab = await browser.newPage({ viewport: { width: 1280, height: 800 } });
});
after(async () => { await browser?.close(); });

async function load(body, theme, extra = '') {
  await tab.setContent(`<!doctype html><html data-theme="${theme}"><head><style>body{margin:0}</style></head><body><div class="ui-root" data-theme="${theme}" style="padding:20px">${body}</div></body></html>`);
  for (const path of STYLES) await tab.addStyleTag({ path });
  await tab.addStyleTag({ content: `.ui-root * { transition: none !important; animation: none !important; } ${extra}` });
}

for (const theme of ['light', 'dark']) {
  test(`${theme}: grey "Overdue since" words and grey and black flags pass every check`, async () => {
    await load(LIST, theme);
    const r = await tab.evaluate(designProblems, { phone: false, scale: 1, route: null, toolNames: null });
    const coral = r.problems.filter((p) => /^coral/.test(p));
    assert.deepEqual(coral, [], 'no coral and no coral fill');
    const marks = await tab.evaluate(importantMarks);
    assert.deepEqual(marks.problems, [], 'importantMarks asks for no soft coral box');
    assert.equal(marks.checked, 0, 'a priority 1 coach to-do is not the client\'s Important item');
    assert.deepEqual(await tab.evaluate(sideLines), []);
    // The words really are grey, and the flags greys and black.
    const seen = await tab.evaluate(() => {
      const root = getComputedStyle(document.querySelector('.ui-root'));
      const probe = (v) => { const s = document.createElement('span'); s.style.color = v; document.querySelector('.ui-root').appendChild(s); const c = getComputedStyle(s).color; s.remove(); return c; };
      const text = probe(root.getPropertyValue('--text').trim());
      const text2 = probe(root.getPropertyValue('--text-2').trim());
      const field = probe(root.getPropertyValue('--field-line').trim());
      const overdue = getComputedStyle(document.querySelector('[data-fact=overdue]')).color;
      const flags = [...document.querySelectorAll('.cc-flag')].map((f) => getComputedStyle(f).stroke);
      return { text, text2, field, overdue, flags };
    });
    assert.ok([seen.text2, seen.text].includes(seen.overdue), `"Overdue since" is ${seen.overdue}, not grey`);
    for (const s of seen.flags) assert.ok([seen.text, seen.text2, seen.field].includes(s), `a flag drawn in ${s}`);
  });
}

test('coral "Overdue since" words still fail, and the client’s own Important to-do is still checked', async () => {
  await load(LIST, 'light', '.ui-root [data-fact=overdue] { color: #C2412E !important; }');
  const r = await tab.evaluate(designProblems, { phone: false, scale: 1, route: null, toolNames: null });
  assert.match(r.problems.join('; '), /coral: coral that isn't a mistake: words "Overdue since/);
  // The client's Important to-do (TodoRow's ds-todo--important) is still held to its soft coral tick box edge.
  await load(LIST.replace('class="ds-todo cc-todo"', 'class="ds-todo cc-todo ds-todo--important"'), 'light');
  const kept = await tab.evaluate(importantMarks);
  assert.equal(kept.checked, 1);
  assert.deepEqual(kept.problems, [], 'drawn with its soft coral edge, it passes');
  await load(LIST.replace('class="ds-todo cc-todo"', 'class="ds-todo cc-todo ds-todo--important"'), 'light', '.ui-root .ds-todo--important .ds-check-box, .ui-root .ds-todo--important .ds-check-box > span { border-color: #1A1A1A !important; }');
  assert.match((await tab.evaluate(importantMarks)).problems.join('; '), /not soft coral/, 'the client\'s Important item is still checked where it is used');
});

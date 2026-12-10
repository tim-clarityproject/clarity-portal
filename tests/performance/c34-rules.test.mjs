// Cycle 34, helper "rules": the lasting unit checks for B450, B451, B454 and B455 (the browser half is tests/c34/rules.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  COACH_HIDDEN_HELP_TOAST, HIDDEN_HELP_TOAST, coachHiddenOf, coachSettingsWithHidden, isHelpHidden, withHelpHidden,
} from '../../src/lib/hiddenHelp.js';

const ROOT = new URL('../../', import.meta.url).pathname;
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
function filesUnder(dir, out = []) {
  for (const name of readdirSync(join(ROOT, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(ROOT, rel)).isDirectory()) filesUnder(rel, out);
    else if (/\.(jsx?|css)$/.test(name)) out.push(rel);
  }
  return out;
}

test('B450: no mistake carries a "!" mark anywhere in src (one 13px coral line, Tim, 26 Nov, 15:55)', () => {
  const bad = [];
  for (const f of filesUnder('src')) {
    const s = read(f);
    if (s.includes('ds-error-mark')) bad.push(`${f}: ds-error-mark`);
    if (/aria-hidden="true">!<\//.test(s)) bad.push(`${f}: a hidden "!"`);
  }
  assert.deepEqual(bad, []);
});

test('B450: the straight-in and guest pages say their mistakes through the shared ErrorMessage', () => {
  for (const f of ['src/pages/guest/StraightIn.jsx', 'src/pages/guest/GuestLink.jsx']) {
    const s = read(f);
    assert.ok(!/className="ds-error[ "]/.test(s), `${f} builds its own mistake box`);
    assert.match(s, /<ErrorMessage className="ds-guest-problem">/, f);
  }
  const status = read('src/components/design/Status.jsx');
  const em = status.slice(status.indexOf('export function ErrorMessage'), status.indexOf('export function LoadError'));
  assert.ok(!em.includes('!</span>'), 'ErrorMessage draws no "!"');
});

test('B451: the Guided tool frame\'s Next is full width at the foot at every width (not only on a phone)', () => {
  const design = read('src/components/design/design.css');
  const blocks = read('src/components/design/blocks.css');
  const outside = (css, from) => css.slice(0, css.indexOf(from));
  // The rule stands outside any width query.
  const guide = design.slice(design.indexOf('/* B451 (cycle 34)'), design.indexOf('@container guide (max-width: 600px)', design.indexOf('/* B451 (cycle 34)')));
  assert.match(guide, /\.ui-root \.ds-guide-foot \{\s*flex-direction: column;/);
  assert.match(guide, /\.ds-guide-foot > \.ds-guide-next \{ width: 100%; \}/);
  const tool = blocks.slice(blocks.indexOf('B451, cycle 34'));
  assert.match(tool, /\.ui-root \.ds-tool-foot \{[^}]*flex-direction: column;/);
  assert.match(tool, /\.ds-tool-foot > \.ds-btn \{ width: 100%; \}/);
  assert.ok(!/@media \(max-width: 600px\) \{\s*\.ui-root \.ds-tool-foot \{/.test(blocks), 'the phone-only foot is gone');
  assert.ok(outside(design, '/* B451 (cycle 34)').length > 0);
});

test('B451: a straight-in link keeps its calm "Step n of m" for screen sharing (Tim, NEXT.md 9 Dec 17:55 point 4)', () => {
  const g = read('src/components/design/GuidedTool.jsx');
  assert.match(g, /straightIn && !last && <span className="ds-guide-count">/);
});

test('B454: New invoice\'s "Edit the currency" has an invisible 44 by 44 tap area, its look kept', () => {
  const css = read('src/pages/coach/engagement.css');
  assert.match(css, /\.cc-currency-pick \.ds-link \{ position: relative; \}/);
  const after = css.slice(css.indexOf('.cc-currency-pick .ds-link::after'));
  assert.match(after, /content: '';/);
  assert.match(after, /position: absolute;/);
  assert.match(after, /width: max\(100%, var\(--tap-min\)\);/);
  assert.match(after, /height: max\(100%, var\(--tap-min\)\);/);
  assert.match(after, /transform: translate\(-50%, -50%\);/);
});

test('B455: a coach\'s hidden help is read from and written to coach_settings.hidden_help', () => {
  const settings = { coach_id: 'c1', time_zone: 'Europe/London', hidden_help: { 'finance-chart': true, junk: 'yes' } };
  const hidden = coachHiddenOf(settings);
  assert.deepEqual(hidden, { 'finance-chart': true });
  assert.ok(isHelpHidden(hidden, 'finance-chart'));
  const next = coachSettingsWithHidden(settings, withHelpHidden(hidden, 'finance-vat-counts'));
  assert.deepEqual(next.hidden_help, { 'finance-chart': true, 'finance-vat-counts': true });
  assert.equal(next.time_zone, 'Europe/London', 'the rest of the row is kept');
  assert.deepEqual(coachHiddenOf(null), {});
  assert.deepEqual(coachSettingsWithHidden(undefined, {}), { hidden_help: {} });
  assert.notEqual(COACH_HIDDEN_HELP_TOAST, HIDDEN_HELP_TOAST);
  assert.match(COACH_HIDDEN_HELP_TOAST, /Settings, Appearance/);
});

test('B455: the shared explanations use the coach portal\'s store inside it, and the person\'s outside', () => {
  const hook = read('src/components/design/useHiddenHelp.js');
  assert.match(hook, /useContext\(HiddenHelpContext\)/);
  assert.match(hook, /if \(own\) return own;/);
  assert.match(hook, /if \(userId && !own\) refreshPins\(userId\)/, 'the person\'s settings are not read for a coach');
  assert.match(read('src/components/design/Explain.jsx'), /const help = useHiddenHelp\(\);/);
  const help = read('src/pages/coach/help.jsx');
  assert.match(help, /export function CoachHiddenHelp/);
  assert.match(help, /saveRow\(userId, 'coach_settings', coachSettingsWithHidden\(settings, next\)\)/);
  assert.match(read('src/pages/coach/CoachApp.jsx'), /<CoachHiddenHelp>\s*<Frame /);
});

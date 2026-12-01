// Polish 1, Stage E (helper ED): the design-wide fixes that live in the source, kept by reading it.
//   - Stage D decision 6: inside a tool (focus mode) the toast sits at the top of the screen on a phone, its sides clear
//     of the × at the top left; the open phone menu does the same, so the toast never sits on its foot.
//   - No bare zeros: an associate's month on Settings, Coaches shows its hours and the pay they bring only once there's
//     some coaching to count, and "What their clients settled" says so in words when nothing is settled.
//   - The comparisons: compare-m9 and nav's part 6 (M9 and M3) are retired for compare-25nov (the 25 Nov reference).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('the toast region knows focus mode and moves to the top of a phone screen there', () => {
  const toast = read('src/components/design/Toast.jsx');
  assert.match(toast, /useFocusModeOn\(\)/);
  assert.match(toast, /ds-toast-region--top/);
  const css = read('src/components/design/design.css');
  const phone = css.indexOf('@media (max-width: 768px), (pointer: coarse) and (max-height: 500px) {\n  .ui-root .ds-toast-region');
  assert.ok(phone > 0, 'the toast’s phone rules are where they were');
  const block = css.slice(phone, css.indexOf('\n}\n', phone));
  assert.match(block, /\.ui-root \.ds-toast-region--top,/);
  assert.match(block, /:root:has\(\.ds-pmenu\) \.ui-root \.ds-toast-region[,\s]/);
  // Fix list 1: an open Quick add sheet on a phone sends the toast to the top too, clear of its Add and Cancel.
  assert.match(block, /:root:has\(\.ds-qa--sheet\) \.ui-root \.ds-toast-region \{/);
  assert.match(block, /top: calc\(env\(safe-area-inset-top, 0px\) \+ var\(--space-2\)\);\s*bottom: auto;/);
  // Clear of the × (a 44px tap area 20px in from the edge), on both sides so the toast stays centred.
  assert.match(block, /padding: 0 calc\(var\(--tap-min\) \+ var\(--space-px20\) \+ var\(--space-2\)\);/);
});

test('the toast check treats the open phone menu as the layer on top', () => {
  const check = read('tests/phase5/toasts.mjs');
  assert.match(check, /'\.ds-guide--fullscreen, \[role=dialog\], \[aria-modal=true\], \.ds-pmenu'/);
  assert.doesNotMatch(check, /\.cc-menu, \.ds-tmenu, \.ds-pmenu'\)/);
});

test('an associate’s month shows no bare 0 hours or £0', () => {
  const src = read('src/pages/coach/AssociatePay.jsx');
  assert.match(src, /const hasHours = Boolean\(pay\.delivered\) && Number\(pay\.delivered\.minutes\) > 0;/);
  assert.match(src, /\{hasHours && <Stat className="cc-pay-hours" label=\{labels\.hours\}/);
  assert.match(src, /\{hasHours && <Stat label=\{labels\.owed\}/);
  assert.match(src, /label="What their clients settled" value=\{poundsWords\(paid\)\} empty="Nothing settled yet this month\."/);
});

test('the old comparisons are retired for the 25 Nov one', () => {
  assert.equal(existsSync(new URL('../phase8/compare-m9.mjs', import.meta.url)), false);
  assert.doesNotMatch(read('tests/phase4/nav.mjs'), /m3-hub-pages\.html|if \(part\(6\)\)/);
  const cmp = read('tests/design/compare-25nov.mjs');
  assert.match(cmp, /example-pages-25nov\.html/);
  assert.match(cmp, /design-reference-25nov\.html/);
  assert.match(cmp, /const ALLOW = \[/);
  // Every meant difference says why.
  for (const m of cmp.matchAll(/\{ page: [^\n]*\}/g)) assert.match(m[0], /why: '/);
});

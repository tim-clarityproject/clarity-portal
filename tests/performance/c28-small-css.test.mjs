// Cycle 28 (small): the CSS halves of B315 and B307, held in the source (their browser walks are tests/coach/c28-small.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('B315: a toast is only as tall as its words, and the coach’s phone-bar rule never pairs its bottom with the top place', () => {
  const design = read('src/components/design/design.css');
  const region = design.slice(design.indexOf('.ui-root .ds-toast-region {'), design.indexOf('}', design.indexOf('.ui-root .ds-toast-region {')));
  assert.match(region, /align-items:\s*flex-start/);
  const coach = read('src/pages/coach/coach.css');
  const rule = coach.split('\n').find((l) => l.includes(':root:has(.cc-phonebar)') && l.includes('.ds-toast-region'));
  assert.ok(rule, 'the phone bar’s toast rule is there');
  assert.match(rule, /:not\(:has\([^)]*\.ds-qa--sheet[^)]*\)\)/, 'not while Quick add’s sheet is open');
  assert.match(rule, /:not\(:has\([^)]*\.ds-pmenu[^)]*\)\)/, 'not while the phone menu is open');
  assert.match(rule, /\.ds-toast-region:not\(\.ds-toast-region--top\)/, 'not for a toast at the top');
});

test('B307: Lead reports’ figures keep 32px above the first card', () => {
  assert.match(read('src/pages/coach/pay.css'), /\.ui-root \.cc-rep-figures \{ margin-bottom: var\(--space-5\); \}/);
});

test('B315: with Quick add’s sheet or the phone menu open, a toast at the top stays there and draws no strip at the foot', () => {
  const placer = read('src/components/design/toastPlace.js');
  const held = placer.indexOf("document.querySelector('.ds-qa--sheet, .ds-pmenu')) return done('held')");
  assert.ok(held > 0 && held < placer.indexOf('const moveTo'), 'checked before any other place or strip is tried');
});

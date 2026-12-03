// The coach's sign-in pages name their tab from the first paint (fix list 6, item 3, Tim, 3 Dec): index.html's first
// script sets the title before the app runs, and it must be the very title tabTitle (src/lib/navigation.js) gives once
// the app runs, so the tab never shows "Clarity Coach" and then changes.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/coach-sign-in-title.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { tabTitle } from '../../src/lib/navigation.js';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
// The first inline script: the coach portal's own Home Screen app and its first title.
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function firstTitle(pathname) {
  const el = () => ({ setAttribute() {}, parentNode: { removeChild() {} } });
  const document = {
    title: 'The Clarity Portal',
    head: { querySelector: el, querySelectorAll: () => [], appendChild() {} },
    createElement: () => ({ setAttribute() {} }),
  };
  runInNewContext(script, { window: { location: { pathname } }, document, String });
  return document.title;
}

test('the coach sign-in pages have their own title from the first paint, the one the app then keeps', () => {
  for (const path of ['/coach/sign-in', '/coach/sign-in/', '/coach/sign-in/code', '/coach/sign-in/help']) {
    assert.equal(firstTitle(path), tabTitle(path), path);
  }
  assert.equal(firstTitle('/coach/sign-in'), 'Coach sign in, The Clarity Portal');
});

test('the rest of the coach portal keeps "Clarity Coach" until its own page names itself; client pages are untouched', () => {
  assert.equal(firstTitle('/coach'), 'Clarity Coach');
  assert.equal(firstTitle('/coach/clients'), 'Clarity Coach');
  assert.equal(firstTitle('/auth/login'), 'The Clarity Portal');
});

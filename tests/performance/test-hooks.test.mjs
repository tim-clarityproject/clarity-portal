// Test hooks never ship (NEXT.md 8 Dec 14:22, h11): Toast.jsx's toast event for tests/design/toast-clear.mjs is in a
// build only when it is made with VITE_TEST_HOOKS=1 (the local stand-in's suites), and the build's last step,
// scripts/check-test-hooks.mjs, fails a build that holds it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hooksIn, TEST_HOOK_NAMES } from '../../scripts/check-test-hooks.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('the build runs the guard after vite build', () => {
  const build = JSON.parse(read('package.json')).scripts.build;
  assert.match(build, /vite build && node scripts\/check-test-hooks\.mjs/);
});

test('the toast hook is behind VITE_TEST_HOOKS, a constant the minifier can drop', () => {
  const src = read('src/components/design/Toast.jsx');
  assert.match(src, /const TEST_HOOKS = import\.meta\.env\.VITE_TEST_HOOKS === '1';/);
  assert.match(src, /const TEST_TOAST_EVENT = TEST_HOOKS \? 'clarity-test-toast' : '';/);
  assert.equal(src.split('clarity-test-toast').length - 1, 1, 'the name is written once, behind the constant');
  assert.match(src, /if \(!TEST_HOOKS \|\|/);
});

test('the stand-in suites build with the hooks', () => {
  assert.match(read('tests/suites/run-suites.mjs'), /VITE_TEST_HOOKS: '1'/);
});

test('the guard finds a hook in a build and passes a clean one', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hooks-'));
  try {
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'assets', 'index-abc.js'), 'window.addEventListener("x",()=>{});');
    writeFileSync(join(dir, 'index.html'), '<html></html>');
    assert.deepEqual(hooksIn(dir), []);
    writeFileSync(join(dir, 'assets', 'Toast-def.js'), `addEventListener("${TEST_HOOK_NAMES[0]}",r)`);
    assert.deepEqual(hooksIn(dir), [{ file: join('assets', 'Toast-def.js'), name: 'clarity-test-toast' }]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

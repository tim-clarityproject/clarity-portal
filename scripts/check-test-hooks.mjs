// The test hooks guard (NEXT.md 8 Dec 14:22, h11: "The `clarity-test-toast` event must not ship in the production
// build: strip it and add a build guard"). A test hook (Toast.jsx's local-only toast event for tests/design/toast-clear.mjs)
// is in a build only when it is made with VITE_TEST_HOOKS=1, as the local stand-in's suites make theirs
// (tests/suites/run-suites.mjs). Run after `vite build`: it reads every file the build wrote and stops the build when
// one holds a test hook's name, unless VITE_TEST_HOOKS=1. Tested by tests/performance/test-hooks.test.mjs.
//
// Run: node scripts/check-test-hooks.mjs [dist folder] (the build runs it last, on dist).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Every test hook's name that must never ship. */
export const TEST_HOOK_NAMES = ['clarity-test-toast'];

/** The files under `dir` (js, mjs, html, css) that hold a test hook's name: [{ file, name }]. */
export function hooksIn(dir) {
  const found = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(m?js|html|css)$/.test(e.name)) {
        const text = fs.readFileSync(p, 'utf8');
        for (const name of TEST_HOOK_NAMES) if (text.includes(name)) found.push({ file: path.relative(dir, p), name });
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return found;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const dir = path.resolve(ROOT, process.argv[2] || 'dist');
  if (process.env.VITE_TEST_HOOKS === '1') {
    console.log('check-test-hooks: a build for the local stand-in (VITE_TEST_HOOKS=1), so its test hooks stay.');
    process.exit(0);
  }
  if (!fs.existsSync(dir)) { console.error(`check-test-hooks: no build at ${dir}.`); process.exit(1); }
  const found = hooksIn(dir);
  if (found.length) {
    console.error('check-test-hooks: a test hook is in the build. Test hooks ship only in builds made with VITE_TEST_HOOKS=1:');
    for (const f of found) console.error(`  ${f.file}: ${f.name}`);
    process.exit(1);
  }
  console.log('check-test-hooks: no test hooks in the build.');
}

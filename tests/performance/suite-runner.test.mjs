// The suite runner (tests/suites/run-suites.mjs, build list SR): every suite in its table is a file in the repo, and the
// stand-in it starts answers the /__sql and /__exec the suites ask for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));

test('every suite in the runner\'s table is a file in the repo', () => {
  const out = execFileSync('node', [join(ROOT, 'tests/suites/run-suites.mjs'), '--list'], { cwd: ROOT }).toString().trim().split('\n');
  assert.ok(out.length >= 12, `${out.length} suites`);
  for (const line of out) {
    const file = line.split(/\s+/)[1];
    assert.ok(existsSync(join(ROOT, file)), `${file} is missing`);
  }
  for (const name of ['fu18-todos', 'fu16', 'app-errors', 'fu17-today-phone', 'fu17-booking', 'fu17-setup-invoicing', 'coach-auth-flows', 'code-required', 'bugs7dec-lane1', 'plan-offer', 'session-notices-e2e', 'coach-auth-breakit']) {
    assert.ok(out.some((l) => l.startsWith(`${name} `)), `${name} is in the table`);
  }
});

test('the stand-in answers /__sql and /__exec', () => {
  const stack = readFileSync(join(ROOT, 'tests/scale/stack.mjs'), 'utf8');
  assert.match(stack, /url\.pathname === '\/__sql'/);
  assert.match(stack, /url\.pathname === '\/__exec'/);
});

test('the runner keeps to its own ports and never a hosted target', () => {
  const src = readFileSync(join(ROOT, 'tests/suites/run-suites.mjs'), 'utf8');
  // 54440 and 4357 by default; a helper's lane gives its own (cycle 4), always on 127.0.0.1.
  assert.match(src, /API_PORT = Number\(process\.env\.SUITES_API_PORT\) \|\| 54440/);
  assert.match(src, /APP_PORT = Number\(process\.env\.SUITES_APP_PORT\) \|\| 4357/);
  assert.match(src, /const API = `http:\/\/127\.0\.0\.1:\$\{API_PORT\}`/);
  assert.match(src, /delete env\.HOSTED/);
  assert.match(src, /delete e\.VERCEL_ENV/);
});

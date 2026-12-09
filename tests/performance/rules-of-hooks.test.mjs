// B369 (cycle 30; NEXT.md 9 Dec 20:22): the React hooks rules are part of the lint, and src has no rules-of-hooks
// problem (B336 was one: a hook called only on some renders). oxlint is the lint the portal runs (.oxlintrc.json);
// eslint.config.js adds the same rules wherever eslint-plugin-react-hooks is installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

test('the lint config makes rules-of-hooks an error and exhaustive-deps a warning', () => {
  const ox = JSON.parse(readFileSync(new URL('.oxlintrc.json', `file://${root}`), 'utf8'));
  assert.equal(ox.rules['react/rules-of-hooks'], 'error');
  assert.equal(ox.rules['react/exhaustive-deps'], 'warn');
  const es = readFileSync(new URL('eslint.config.js', `file://${root}`), 'utf8');
  assert.match(es, /'react-hooks\/rules-of-hooks': 'error'/);
  assert.match(es, /'react-hooks\/exhaustive-deps': 'warn'/);
});

test('src has no rules-of-hooks problem (a hook after an early return, in a condition or a loop)', () => {
  let out = '';
  try {
    out = execFileSync(`${root}node_modules/.bin/oxlint`, ['-A', 'all', '-D', 'react/rules-of-hooks', 'src'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  const problems = out.split('\n').filter((l) => /rules-of-hooks/.test(l));
  assert.deepEqual(problems, []);
});

// B393 (cycle 31): the page's smooth scrolling stops under Reduce motion (CLAUDE.md design rule 10).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('index.css turns smooth scrolling off under prefers-reduced-motion', () => {
  const css = readFileSync(new URL('../../src/index.css', import.meta.url), 'utf8');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*html, body \{ scroll-behavior: auto; \}/);
});

// The Portal's one copy (follow-up 10, item 4; Tim, 4 Dec): src/lib/copyText.js tries the clipboard, gives a browser
// that never answers a short time, falls back to the older copy command, and leaves the words selected when both fail.
// Every Copy button uses it: no other file in src writes to the clipboard itself.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/copy-text.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyText } from '../../src/lib/copyText.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

// A small stand-in for the page: a body, a textarea that can be selected, and the older copy command.
function page({ clipboard, execOk }) {
  const made = [];
  let selected = null;
  const body = { appendChild: (el) => { made.push(el); el.parentNode = body; }, removeChild: () => {} };
  const doc = {
    body,
    activeElement: null,
    createElement: () => {
      const el = { style: {}, setAttribute() {}, focus() {}, select() { selected = el.value; }, setSelectionRange() {}, remove() { made.splice(made.indexOf(el), 1); } };
      return el;
    },
    execCommand: (cmd) => cmd === 'copy' && execOk && selected != null,
    createRange: () => ({ selectNodeContents(n) { this.node = n; } }),
  };
  const ranges = [];
  globalThis.document = doc;
  globalThis.getSelection = () => ({ removeAllRanges() { ranges.length = 0; }, addRange(r) { ranges.push(r); } });
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard }, configurable: true });
  return { made, ranges, copied: () => selected };
}

test('the clipboard first: true when it answers', async () => {
  let got = null;
  page({ clipboard: { writeText: async (t) => { got = t; } }, execOk: false });
  assert.equal(await copyText('A1B2-C3D4'), true);
  assert.equal(got, 'A1B2-C3D4');
});

test('a refused clipboard falls back to the older copy command', async () => {
  const p = page({ clipboard: { writeText: async () => { throw new Error('NotAllowedError'); } }, execOk: true });
  assert.equal(await copyText('codes'), true);
  assert.equal(p.copied(), 'codes');
  assert.equal(p.made.length, 0, 'the hidden box is taken away again');
});

test('a clipboard that never answers is given up on, then the older way is tried', async () => {
  const p = page({ clipboard: { writeText: () => new Promise(() => {}) }, execOk: true });
  const started = Date.now();
  assert.equal(await copyText('codes', { waitMs: 50 }), true);
  assert.ok(Date.now() - started < 1000, 'never left hanging');
  assert.equal(p.copied(), 'codes');
});

test('when both fail it says so, and leaves the words on the page selected', async () => {
  const p = page({ clipboard: undefined, execOk: false });
  const codes = { id: 'the codes' };
  assert.equal(await copyText('codes', { selectOnFail: codes }), false);
  assert.equal(p.ranges.length, 1);
  assert.equal(p.ranges[0].node, codes);
});

test('no other file in src writes to the clipboard itself', () => {
  const found = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(jsx?|mjs)$/.test(name) && /\.writeText\(|execCommand\??\.?\(\s*['"]copy/.test(readFileSync(path, 'utf8'))) found.push(relative(ROOT, path));
    }
  };
  walk(join(ROOT, 'src'));
  assert.deepEqual(found, ['src/lib/copyText.js']);
});

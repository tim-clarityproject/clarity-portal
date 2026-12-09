// No exclamation marks in the portal's words (C7-T16, NEXT.md 8 Dec 17:22 §3.11): the calm voice says "Great week,
// Margaret. You beat your standard.", never "Great week, Margaret! You smashed your standard.". Every string and JSX
// text in src and api (the same files and reader as the capitals check, scripts/check-capitals.mjs) is read, code-like
// strings left out (scripts/check-words.mjs's isCodeText), and a "!" after a word or at a line's end fails.
// Exceptions are listed with their reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** file: words in the string that may keep its "!", each with its reason. */
const EXCEPTIONS = {
  // The coach's own drafted birthday note to a client, in the coach's voice and edited by the coach before it's sent
  // from their own email app (coach-portal.md's birthday row): it's the coach's words, not the portal's voice.
  'src/lib/coach/model.js': ['I hope you get some proper time off today.'], // "Happy birthday, Sam!" (birthdayNote)
};

/** A "!" ending a word or a line, as words use it (never "!==", "!x" or a "!" inside code). */
export const BANG = /(?:[\p{L}\p{N}’”)]|^\s*)!(?=\s|$)/u;

test('no exclamation mark in any words people read, but the listed exceptions', async () => {
  const cwd = process.cwd();
  process.chdir(ROOT);
  try {
    const { capitalsFiles, stringsIn } = await import('../../scripts/check-capitals.mjs');
    const { isCodeText } = await import('../../scripts/check-words.mjs');
    const found = [];
    for (const f of capitalsFiles()) {
      const rel = path.relative(ROOT, path.resolve(ROOT, f)).split(path.sep).join('/');
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      for (const { text, line } of stringsIn(f, src)) {
        if (isCodeText(text) || !BANG.test(text)) continue;
        const allowed = (EXCEPTIONS[rel] || []).some((w) => text.includes(w));
        if (!allowed) found.push(`${rel}:${line}: ${text.slice(0, 90)}`);
      }
    }
    assert.deepEqual(found, [], `"!" in the portal's words (C7-T16):\n${found.join('\n')}`);
  } finally {
    process.chdir(cwd);
  }
});

test('the rule itself: a word\'s "!" fails; code and "!==" pass', () => {
  assert.ok(BANG.test('Great week, Margaret! You smashed your standard.'));
  assert.ok(BANG.test('Progress Saved!'));
  assert.ok(!BANG.test('Great week, Margaret. You beat your standard.'));
  assert.ok(!BANG.test('a !== b'));
  assert.ok(!BANG.test('!done'));
});

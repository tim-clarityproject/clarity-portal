// C5-13 (cycle 6): Withdraw the quote said "That didn't save" while the device showed it withdrawn. The coach store's
// plain save is an upsert, and 065's agreement_quotes_guard refuses any insert that isn't a draft before the conflict
// turns it into an update, so a sent quote was never withdrawn on the database. Withdrawing is now a save based on the
// row's version, which the store sends as an update matched by id and updated_at, and there is no Undo (the guard
// refuses withdrawn back to sent).
//
//   node --import ./tests/scores/register.mjs --test tests/performance/withdraw-quote.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withdrawQuote } from '../../src/lib/coach/withdrawQuote.js';

const QUOTE = { id: 'q1', status: 'sent', number: 1, updated_at: '2026-12-08T09:12:10.53+00:00', version_id: 'v1' };

test('withdrawing a sent quote is a save based on its version, so the store sends an update, never an upsert', async () => {
  const calls = [];
  const save = async (...a) => { calls.push(a); return 'saved'; };
  assert.equal(await withdrawQuote(save, 'u1', QUOTE), 'saved');
  assert.equal(calls.length, 1);
  const [userId, table, row, sendAs] = calls[0];
  assert.equal(userId, 'u1');
  assert.equal(table, 'agreement_quotes');
  assert.equal(row.status, 'withdrawn');
  assert.equal(row.id, 'q1');
  assert.equal(sendAs.basedOn, QUOTE.updated_at, 'based on the version the device holds');
  assert.equal(QUOTE.status, 'sent', 'the device copy passed in is not changed');
});

test('the store sends a based save as an update (performBased), which 065\'s insert check never sees', () => {
  const store = readFileSync(new URL('../../src/lib/coach/store.js', import.meta.url), 'utf8');
  assert.match(store, /\.\.\.\(basedOn && !MARK_ONLY\[table\] \? \{ basedOn \} : \{\}\)/);
  const queue = readFileSync(new URL('../../src/lib/syncQueue.js', import.meta.url), 'utf8');
  assert.match(queue, /if \(op\.basedOn && \(op\.kind === 'update' \|\| op\.kind === 'upsert'\)\) return performBased\(op\)/);
  assert.match(queue, /supabase\.from\(op\.table\)\.update\(op\.values\)/);
});

test('the builder withdraws through withdrawQuote, says so once, and offers no Undo the database would refuse', () => {
  const src = readFileSync(new URL('../../src/pages/coach/agreements/Builder.jsx', import.meta.url), 'utf8');
  assert.match(src, /withdrawQuote\(saveRow, d\.userId, quoteOut\)/);
  assert.doesNotMatch(src, /saveRow\(d\.userId, 'agreement_quotes', \{ \.\.\.quoteOut, status: 'withdrawn' \}\)/);
  const block = src.slice(src.indexOf('withdrawQuote(saveRow'), src.indexOf('Withdraw the quote</Button>'));
  assert.doesNotMatch(block, /onUndo/);
  assert.match(block, /SUPERSEDED_MESSAGE/);
});

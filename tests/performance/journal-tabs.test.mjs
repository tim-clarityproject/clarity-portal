// The Journal in two tabs keeps the latest writing (Polish 1, Stage E, decision 14): src/lib/journalTabs.js.
// Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JOURNAL_CHANGED, journalChannelName, newerElsewhere, savedAt } from '../../src/lib/journalTabs.js';

test('the one calm line, in Tim’s words', () => {
  assert.equal(JOURNAL_CHANGED, 'This entry changed on another device. You’re seeing the latest.');
});

test('a save is read as UTC whether or not it has an ending (rule 19)', () => {
  assert.equal(savedAt({ updated_at: '2026-11-30T09:00:00' }), Date.UTC(2026, 10, 30, 9));
  assert.equal(savedAt({ updated_at: '2026-11-30T09:00:00Z' }), Date.UTC(2026, 10, 30, 9));
  assert.equal(savedAt({ updated_at: null }), 0);
  assert.equal(savedAt(null), 0);
});

test('only a later save with other writing replaces what a page shows', () => {
  const known = { at: Date.UTC(2026, 10, 30, 9), text: 'Morning words' };
  const later = { updated_at: '2026-11-30T09:01:00Z' };
  const earlier = { updated_at: '2026-11-30T08:59:00Z' };
  assert.equal(newerElsewhere(later, 'Morning words, and more from the laptop', known), true);
  assert.equal(newerElsewhere(later, 'Morning words', known), false, 'the same words: nothing to say');
  assert.equal(newerElsewhere(earlier, 'Older words', known), false, 'an older save never replaces newer writing');
  assert.equal(newerElsewhere({ updated_at: '2026-11-30T09:00:00Z' }, 'x', known), false, 'the same moment is this page’s own');
  assert.equal(newerElsewhere(null, 'x', known), false);
  assert.equal(newerElsewhere(later, 'x', { at: 0, text: null }), true, 'a page that knew of no save takes the first');
});

test('each person and day has its own channel', () => {
  assert.equal(journalChannelName('u1', '2026-11-30'), 'journal-latest:u1:2026-11-30');
  assert.notEqual(journalChannelName('u1', '2026-11-30'), journalChannelName('u2', '2026-11-30'));
});

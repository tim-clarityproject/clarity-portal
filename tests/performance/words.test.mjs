// Retired words (fix list 3, item p; 2 Dec 2026) and their lasting check, scripts/check-words.mjs, which the build
// runs: "recap" became "summary" in Phase 6c, everywhere a coach or client can read it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RETIRED, isCodeText, wordsIn, wordsProblems } from '../../scripts/check-words.mjs';

const found = (text) => wordsIn(text).map((p) => p.word);

test('item p: "recap" in words a person reads fails, in any case and as a plural', () => {
  for (const text of [
    'Harriet’s recap from Fri 27 Nov hasn’t been sent yet.', 'Sessions and recaps', 'Recaps sent', 'Recap sent',
    'Check the recap', ' recap', 'Tim sent a recap of your session.', 'RECAP to send',
  ]) assert.deepEqual(found(text), ['recap'], text);
});

test('item p: code’s own words never fail', () => {
  for (const text of [
    'recap', 'session-recap', 'recap_sent_at', 'id, recap, updated_at', 'cc-soft cc-ses-recap', 'coaching-recap-part',
    'Send the summary', 'What you talked about', 'Recapture the moment', 'recapitulate',
  ]) assert.deepEqual(found(text), [], text);
  assert.equal(isCodeText('id, recap, updated_at'), true);
  assert.equal(isCodeText('Sessions and recaps'), false);
});

test('titles take no full stop: "Dr." fails, "Dr" and words that merely end in dr. never do (refine loop, 7 Dec)', () => {
  for (const text of ['Dr. Tim Dutton', 'From Dr. Dutton', 'Ask Mrs. Reid', 'Signed by Mr. Evans today']) {
    assert.equal(found(text).length, 1, text);
  }
  for (const text of ['Dr Tim Dutton', 'From Dr Dutton', 'Ask Mrs Reid', 'Visit 12 Bedr. Lane', 'Dr.Who']) {
    assert.deepEqual(found(text), [], text);
  }
});

test('every retired word names the word that replaced it and why', () => {
  for (const r of RETIRED) assert.ok(r.word && r.use && r.why);
});

test('the whole portal: no retired word anywhere a coach or client reads', () => {
  assert.deepEqual(wordsProblems(), []);
});

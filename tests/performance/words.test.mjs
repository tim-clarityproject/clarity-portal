// Retired words (fix list 3, item p; 2 Dec 2026) and their lasting check, scripts/check-words.mjs, which the build
// runs: "recap" became "summary" in Phase 6c, everywhere a coach or client can read it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXCEPTIONS, RETIRED, isCodeText, wordsIn, wordsProblems } from '../../scripts/check-words.mjs';
import { stringsIn } from '../../scripts/check-capitals.mjs';
import fs from 'node:fs';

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

test('"Edit", never "Change": an opener saying Change fails; answers, nouns and sentences never do (rule 29am; cycle 4)', () => {
  for (const text of ['Change', 'Change the time zone', 'Change your weekly hours for calls', 'Change the time', ' Change ', 'Change who can see this']) {
    assert.deepEqual(found(text), ['Change'], text);
  }
  for (const text of ['Edit', 'Edit the time zone', 'Change it', 'Change my password', 'Change from 6 to 8', 'Change asked for',
    'Change the fee to a smaller one to carry on.', 'Keep it, change it or drop it', 'Changes saved', 'Exchange rate']) {
    assert.deepEqual(found(text), [], text);
  }
});

test('cycle 6: every check screen says Edit, the agreement builder and the agreement flows too; "Change:" labels are caught', () => {
  for (const text of ['Change:', 'Change: ', 'Change: the fee', 'Change ']) assert.deepEqual(found(text), ['Change'], text);
  assert.ok(!EXCEPTIONS.some((e) => /agreements\/(Builder|agreementPanels)\.jsx$/.test(e.file)), 'no exception for the agreement check screens');
  for (const file of ['src/pages/coach/agreements/Builder.jsx', 'src/pages/coach/agreements/agreementPanels.jsx']) {
    const strings = stringsIn(file, fs.readFileSync(file, 'utf8')).map((x) => x.text);
    assert.ok(strings.some((t) => /^Edit\b/.test(t.trim())), `${file} says Edit on its check rows`);
    assert.deepEqual(strings.filter((t) => wordsIn(t).some((w) => w.word === 'Change')), [], file);
  }
});

test('the whole portal: no retired word anywhere a coach or client reads', () => {
  assert.deepEqual(wordsProblems(), []);
});

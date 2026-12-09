// A tool's time label must be true (C7-T4, NEXT.md 8 Dec 17:22 §3.2): each label is its walked median rounded up to
// whole minutes, written "~N minutes" (CLAUDE.md rule 27). The medians are kept in tests/personas/tool-medians.json,
// written by tests/personas/tool-medians.mjs from the test people's walks (walk-reviews.mjs). This fails when a walked
// median goes over the label people see, so a tool that grows must have its label raised (or be cut).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TOOLS } from '../../src/lib/navigation.js';
import { CHECKIN_TIME, FIRST_CHECKIN_TIME } from '../../src/lib/performance/checkin.js';
import { pageText as PAGE_TEXT } from '../../src/content/pageText.js';
import { HC_TIME } from '../../src/health-check/words.js';

const MEDIANS = JSON.parse(readFileSync(fileURLToPath(new URL('../personas/tool-medians.json', import.meta.url)), 'utf8'));
const minutesOf = (label) => { const m = /~(\d+) minutes?\b/.exec(String(label)); return m ? Number(m[1]) : null; };

/** Every label people read for each walked tool. */
const LABELS = {
  debrief: [['the debrief\'s tile', TOOLS.debrief.time]],
  checkin: [['the First check-in (Home)', FIRST_CHECKIN_TIME]],
  monthly: [['the Monthly review (Home)', CHECKIN_TIME], ['the Monthly review\'s tile', TOOLS.check.time], ['the Monthly review\'s ⓘ', PAGE_TEXT.checkIn[0]]],
  hc: [['the Health Check link\'s first screen', HC_TIME], ['the Health Check\'s tile', TOOLS.hc.time]],
};

test('every walked tool has a median from at least 3 people and 6 runs', () => {
  for (const tool of Object.keys(LABELS)) {
    const m = MEDIANS[tool];
    assert.ok(m, `${tool} has no walked median (run tests/personas/tool-medians.mjs after walking it)`);
    assert.ok(m.people >= 3 && m.runs >= 6, `${tool}: ${m.people} people, ${m.runs} runs`);
  }
});

test('no label is under its walked median, rounded up to whole minutes', () => {
  for (const [tool, labels] of Object.entries(LABELS)) {
    const need = Math.ceil(MEDIANS[tool].medianMinutes);
    for (const [where, label] of labels) {
      const said = minutesOf(label);
      assert.ok(said != null, `${where}: "${label}" isn't written "~N minutes"`);
      assert.ok(said >= need, `${where} says ~${said} minutes but the walked median is ${MEDIANS[tool].medianMinutes} (~${need})`);
    }
  }
});

test('one tool, one label: the places that show a tool\'s time agree', () => {
  for (const [tool, labels] of Object.entries(LABELS)) {
    const all = new Set(labels.map(([, l]) => minutesOf(l)));
    assert.equal(all.size, 1, `${tool}: ${labels.map(([w, l]) => `${w} "${l}"`).join(', ')}`);
  }
});

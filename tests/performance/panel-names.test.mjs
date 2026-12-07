// Follow-up 15, item 8 (Tim, 7 Dec 2026, 13:00: "what font is that name in"): a panel's title is drawn in the small
// spaced-capitals label style, so a panel named by a person says what it is in that label (`eyebrow`: "Coaching
// session", "A note", "Network") and takes the person's name as its title, in DM Sans at 20px, sentence case. This
// fails any SlidePanel whose title is a person's name (`…name`, `e.title` of a call, `tell.name`) with no eyebrow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../../src/pages/', import.meta.url).pathname;
const files = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : p.endsWith('.jsx') ? [p] : []; });
// A title that is only a person's name (not a sentence with a name in it, and not a habit's, a package's or a moment's).
const PERSON_TITLE = /title=\{\s*(?:client|profile|person|lead|tell|contact|guest)\??\.name\s*\}/;

/** Each SlidePanel's opening tag. */
function openingTags(src) {
  const out = [];
  let i = src.indexOf('<SlidePanel');
  while (i !== -1) {
    let depth = 0;
    let j = i;
    for (; j < src.length; j += 1) {
      const c = src[j];
      if (c === '{') depth += 1;
      else if (c === '}') depth -= 1;
      else if (c === '>' && depth === 0) break;
    }
    out.push(src.slice(i, j + 1));
    i = src.indexOf('<SlidePanel', j);
  }
  return out;
}

test('no panel draws a person\'s name in the label style', () => {
  const bad = [];
  for (const f of files(ROOT)) {
    for (const tag of openingTags(readFileSync(f, 'utf8'))) {
      if (PERSON_TITLE.test(tag) && !/\beyebrow=/.test(tag)) bad.push(`${f.replace(ROOT, '')}: ${tag.slice(0, 120).replace(/\s+/g, ' ')}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('the session panel and a call\'s panel name the client as the title under their label', () => {
  const brief = readFileSync(join(ROOT, 'coach/Brief.jsx'), 'utf8');
  assert.match(brief, /eyebrow=\{label\}\s+title=\{client\.name\}/);
  const panels = readFileSync(join(ROOT, 'coach/calendarPanels.jsx'), 'utf8');
  assert.match(panels, /eyebrow=\{e && CALL_LABEL\[e\.kind\]/);
});

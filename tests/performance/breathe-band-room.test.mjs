// Cycle 40, client: B556 (NEXT.md 11 Dec 04:22; the 8 Dec rule: the round Breathe button never covers content or a
// control at any scroll position). Under 1024px the button sits on a band of the page's colour across the screen's foot
// (design.css, .ds-orb-band), and the frame keeps room at the page's foot (frame.css, --breathe-room) so the last
// content scrolls clear of that band. This holds the two in step: the room is never less than the band, the safe area
// included, the room is kept once in the frame (never per page), it is 0 where nothing floats, and the lasting checks
// stay in place (the design check's breathe-room, the c40-client browser suite over the client pages at 390 and 1280).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const frame = read('src/components/design/frame.css');
const design = read('src/components/design/design.css');
const tokens = read('src/styles/tokens.css');
const px = (name) => Number((tokens.match(new RegExp(`${name}:\\s*(\\d+(?:\\.\\d+)?)px`)) || [])[1]);

// The band's height and the frame's room, worked out for a safe area at the foot (0 on most phones, 34 on a notched
// iPhone as a Home Screen app), from the rules as written.
const H = px('--breathe-h');
const INSET = px('--breathe-inset');
const band = (safe) => Math.max(INSET, safe) + H + INSET;
const room = (safe) => H + 2 * INSET + safe;

test('the tokens the band and the room are built from are there', () => {
  assert.equal(H, 48, 'the round button is 48px');
  assert.ok(INSET > 0, '--breathe-inset is a length');
  assert.match(tokens, /--breathe-room:\s*0px/, '--breathe-room is 0 where nothing floats');
});

test('the band is exactly the button and its insets, as written in design.css', () => {
  const rule = design.match(/\.ds-orb--fixed \.ds-orb-band \{[^}]*\}/)?.[0] || '';
  assert.match(rule, /position:\s*fixed/);
  assert.match(rule, /left:\s*0;[\s\S]*right:\s*0;/);
  assert.match(rule, /height:\s*calc\(max\(var\(--breathe-inset\), env\(safe-area-inset-bottom, 0px\)\) \+ var\(--breathe-h\) \+ var\(--breathe-inset\)\)/);
});

test('the frame keeps room at the foot for the band, once, under 1024px only while the button shows', () => {
  assert.match(frame, /:root:has\(\.ds-orb--fixed\) \.ui-root \{\s*--breathe-room: calc\(var\(--breathe-h\) \+ 2 \* var\(--breathe-inset\)\);/);
  assert.match(frame, /\.ds-frame-main \{\s*padding: 0 0 calc\(var\(--breathe-room\) \+ env\(safe-area-inset-bottom, 0px\)\);/);
  // On a laptop the room is the larger of the frame's own foot and --breathe-room (0 there).
  assert.match(frame, /padding: var\(--frame-main-y\) var\(--frame-main-x\) max\(var\(--frame-main-bottom\), var\(--breathe-room\)\)/);
});

test('the room is never less than the band, whatever the safe area', () => {
  for (const safe of [0, 10, INSET, 21, 34, 48]) {
    assert.ok(room(safe) >= band(safe), `safe area ${safe}px: room ${room(safe)} under band ${band(safe)}`);
  }
  assert.equal(band(0), 88, 'the band Claude measured (about 87px) is the button and its two insets');
});

test('the lasting checks stay: the design check’s breathe-room and the c40-client suite', () => {
  assert.match(read('tests/design/design-rules.mjs'), /say\('breathe-room'/);
  assert.match(read('tests/design/design-rules.test.mjs'), /breathe-room \(B556\)/);
  const suites = read('tests/suites/run-suites.mjs');
  assert.match(suites, /name: 'c40-client', file: 'tests\/c40\/client\.mjs'/);
  const suite = read('tests/c40/client.mjs');
  for (const path of ['/coaching', '/welcome', '/performance-sprint', '/dashboard', '/personal', '/my-account', '/daily-plan']) {
    assert.ok(suite.includes(`'${path}'`), `the browser check walks ${path}`);
  }
});

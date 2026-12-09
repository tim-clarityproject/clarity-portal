// B157 (cycle 8; sweep slice 2): the coach portal's early first-screen read (earlyScreen.js) was sent before the
// sign-in had given its 6-digit code, so 054 refused it ("coach_first_screen_lean answered 403 (42501)") and the
// refusal filled the error log from /coach/sign-in/code. It now waits for aal2, read from the stored token.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { levelOfStored as storedLevel } from '../../src/lib/signIn/coachAuth.js';

const tokenWith = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
const kept = (claims) => JSON.stringify({ access_token: tokenWith(claims), refresh_token: 'r', user: { id: 'u1' } });

test('the stored sign-in’s level comes from its token', () => {
  assert.equal(storedLevel(kept({ sub: 'u1', aal: 'aal2' })), 'aal2');
  assert.equal(storedLevel(kept({ sub: 'u1', aal: 'aal1' })), 'aal1');
  assert.equal(storedLevel(kept({ sub: 'u1' })), null, 'no level said: not known, so not aal2');
  assert.equal(storedLevel('not json'), null);
  assert.equal(storedLevel(JSON.stringify({})), null);
});

test('the first screen (and Finances’ reads) are asked only at aal2', () => {
  const src = readFileSync(new URL('../../src/lib/coach/earlyScreen.js', import.meta.url), 'utf8');
  const start = src.slice(src.indexOf('export function startCoachOpening'));
  const gate = start.indexOf("if (storedLevel() !== 'aal2') return 1;");
  assert.ok(gate > 0, 'the gate is there');
  assert.ok(gate < start.indexOf('return startFinanceOpening(') && gate < start.indexOf('screenRead(ask)'), 'before any coach read that needs the code');
});

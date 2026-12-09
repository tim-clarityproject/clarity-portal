// B314 (sweep slice 3, against C7-T12): the Health Check's start page had an empty Email box, a code box cut to 6 and
// refused a pasted message. It now shows the link's email masked with "Not you?" and reads a pasted line for its code,
// as guest links do (one shared reader: codeFromPaste and maskEmail in src/lib/guest/rules.js). The browser walk is
// tests/healthcheck/start-paste-b314.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { codeFromPaste, maskEmail } from '../../src/lib/guest/rules.js';

const page = readFileSync(new URL('../../src/health-check/HealthCheckPage.jsx', import.meta.url), 'utf8');
const signin = page.slice(page.indexOf("if (phase === 'signin')"), page.indexOf("if (phase === 'example')"));

test('the start page uses the guest links’ own reader and mask, and its code box is never cut to 6', () => {
  assert.match(page, /import \{[^}]*codeFromPaste[^}]*maskEmail[^}]*\} from '\.\.\/lib\/guest\/rules'/);
  assert.match(page, /healthCheckLinkEmail\(token\)/);
  assert.doesNotMatch(signin, /maxLength=\{6\}/, 'a pasted line must reach the reader whole');
  assert.match(signin, /onPaste=/);
  assert.match(signin, /Not you\?/);
});

test('the line Brian pasted in the sweep gives its code, and the email shows masked', () => {
  assert.equal(codeFromPaste('Hi Brian, here’s the link. Your access code: K7MP2Q. Rowan'), 'K7MP2Q');
  assert.equal(maskEmail('brian.okafor@example.com'), 'b•••@example.com');
});

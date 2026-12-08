// B53 (Claude, 8 Dec 04:25 answer 11): coach Clients on a brand-new device draws from one round of requests once the
// coach's role is known. The sweep (C69) and tests/coach/clients-first-paint.mjs found four rounds (5 s at 1.2 s a
// request): the calendar sync's session_notices_ready (a read-only function sent as a POST) made every opening look be
// forgotten and asked again, and 062's and 065's looks waited one after another behind 061's. These are the lasting
// checks on the two causes; the browser timing check is tests/coach/clients-first-paint.mjs (stand-in, 2 rounds at most
// before the first name, the role's included, and under 1 second with no hold).
//
//   node --import ./tests/scores/register.mjs --test tests/performance/clients-one-round.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shareReads, forgetSharedReads } from '../../src/lib/readShare.js';

const BASE = 'http://db.example/rest/v1';
const auth = { Authorization: 'Bearer alex', apikey: 'k', Accept: 'application/json' };

function server() {
  const calls = [];
  const send = (input, init = {}) => {
    calls.push(`${init.method || 'GET'} ${String(input).replace(BASE, '')}`);
    return Promise.resolve(new Response(JSON.stringify([{ id: 1 }]), { status: 200, headers: { 'content-type': 'application/json' } }));
  };
  return { send, calls };
}

test('the calendar sync’s session_notices_ready never makes the opening looks be asked twice', async () => {
  forgetSharedReads();
  const s = server();
  const f = shareReads(s.send);
  const look = `${BASE}/client_profiles?select=id&limit=1`;
  await f(look, { method: 'GET', headers: auth });
  await f(`${BASE}/rpc/session_notices_ready`, { method: 'POST', headers: auth, body: '{}' });
  await f(look, { method: 'GET', headers: auth });
  assert.deepEqual(s.calls, ['GET /client_profiles?select=id&limit=1', 'POST /rpc/session_notices_ready'], 'the look is asked once');
  // A real write still forgets (readShare's own rule stands).
  await f(`${BASE}/rpc/guest_claim`, { method: 'POST', headers: auth, body: '{}' });
  await f(look, { method: 'GET', headers: auth });
  assert.equal(s.calls.filter((c) => c.startsWith('GET /client_profiles')).length, 2);
});

test('062’s and 065’s looks go out with the rest once the role is known, never one after another behind 061’s', () => {
  const src = readFileSync(new URL('../../src/lib/coach/store.js', import.meta.url), 'utf8');
  const body = /export function startProbes\(userId = null\) \{([\s\S]*?)\n\}/.exec(src)?.[1] || '';
  assert.ok(body, 'startProbes takes the coach’s account');
  assert.match(body, /roleHere\(userId\)/, 'it reads the role the device knows (kept, or the opening’s answer)');
  assert.match(body, /probe\(owner \? 'finance_settings' : 'associate_statements'\)/, '062’s look for the owner and for an associate');
  assert.doesNotMatch(body, /ready061Now === true\) probe\('agreement_extras'\)/, '065’s look no longer waits for 061’s answer');
  assert.match(body, /probe\('agreement_extras'\)/);
  assert.match(src, /\n {4}startProbes\(userId\);\n/, 'the load starts them with the account');
});

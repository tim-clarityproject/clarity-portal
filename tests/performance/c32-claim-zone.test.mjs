// Cycle 32 triage (c31-clients K3 and K4): the claims file a guest's or a straight-in save's step "today once its day
// has passed" on the person's saved zone (163, 187, 191; time-zones.md rule 13). A brand-new account has no zone saved
// yet, so the device's zone is saved first (zoneInStep), and only then is the claim asked: a Dubuque guest's "Today"
// (9 Dec on their own clock, 02:30) stays 9 Dec, never London's 10 Dec.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { claimOutsideWork, claimToolLinkSaves } from '../../src/lib/guest/claimRules.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('the tool link claim waits for the zone before it is asked', async () => {
  const order = [];
  const first = async () => { await new Promise((r) => setTimeout(r, 5)); order.push('zone'); };
  const rpc = async (name) => { order.push(name); return { data: 1, error: null }; };
  const n = await claimToolLinkSaves('u1', { rpc, storage: memory(), first });
  assert.equal(n, 1);
  assert.deepEqual(order, ['zone', 'tool_link_claim']);
});

test('the guest and Health Check claims wait for the zone too', async () => {
  const order = [];
  const first = async () => { await new Promise((r) => setTimeout(r, 5)); order.push('zone'); };
  const rpc = async (name) => { order.push(name); return { data: 0, error: null }; };
  await claimOutsideWork('u1', { rpc, storage: memory(), first });
  assert.equal(order[0], 'zone');
  assert.deepEqual(order.slice(1).sort(), ['alignment_claim', 'guest_claim']);
});

test('asked once per sign-in: a second claim asks neither the zone nor the server', async () => {
  const storage = memory();
  let calls = 0;
  const first = async () => { calls += 1; };
  const rpc = async () => { calls += 1; return { data: 0, error: null }; };
  await claimToolLinkSaves('u1', { rpc, storage, first });
  await claimOutsideWork('u1', { rpc, storage, first });
  const before = calls;
  await claimToolLinkSaves('u1', { rpc, storage, first });
  await claimOutsideWork('u1', { rpc, storage, first });
  assert.equal(calls, before);
});

test('a zone that cannot be saved never stops the claim', async () => {
  const n = await claimToolLinkSaves('u1', { rpc: async () => ({ data: 2, error: null }), storage: memory(), first: async () => { throw new Error('offline'); } });
  assert.equal(n, 2); // the claim goes ahead as before (London's day), never lost
});

test('the portal passes zoneInStep to both claims, and the server-day calls keep it', () => {
  const claim = read('src/lib/guest/claim.js');
  assert.match(claim, /claimWith\(userId, \{ rpc: \(name\) => supabase\.rpc\(name\), first: zoneInStep \}\)/);
  assert.match(claim, /claimSavesWith\(userId, \{ rpc: \(name\) => supabase\.rpc\(name\), storage, first: zoneInStep \}\)/);
  assert.match(read('src/lib/performance/api.js'), /import \{ zoneInStep \} from '\.\.\/zoneInStep';/);
  assert.match(read('src/lib/zoneInStep.js'), /if \(!isZone\(data\?\.\[0\]\?\.time_zone\)\)/); // a saved zone is never replaced
});

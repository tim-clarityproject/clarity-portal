// The coach test people (cycle 6, h10; working rules 6 and 13): tests/personas/coaches/, four invented coaches of
// different practices (an owner like Tim, an associate, a new coach, a coach abroad), each tied to a standing account
// on the local stand-in. This keeps their shape whole so a walk can rely on every field.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/coach-personas.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const DIR = new URL('../personas/coaches/', import.meta.url);
const files = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();
const coaches = files.map((f) => ({ file: f, ...JSON.parse(readFileSync(new URL(f, DIR), 'utf8')) }));
const STANDING = new Set(['local-coach-owner@example.com', 'local-coach-two@example.com', 'local-coach-new@example.com']);
const FIELDS = ['id', 'name', 'kind', 'practice', 'country', 'city', 'timeZone', 'currency', 'standIn', 'clients', 'money', 'howTheyWork', 'time', 'techComfort', 'bestTools', 'jobs', 'mood', 'devices'];

test('four coaches: an owner, an associate, a new coach and one abroad', () => {
  assert.ok(coaches.length >= 4);
  for (const kind of ['owner', 'associate', 'new', 'abroad']) assert.ok(coaches.some((c) => c.kind === kind), kind);
});

test('each has every field, a real zone, a standing stand-in account and both sizes or one', () => {
  for (const c of coaches) {
    for (const f of FIELDS) assert.ok(c[f] != null && c[f] !== '', `${c.file}: ${f}`);
    assert.equal(c.file, `${c.id}.json`);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('en-GB', { timeZone: c.timeZone }), c.timeZone);
    assert.ok(STANDING.has(c.standIn.account), `${c.file}: ${c.standIn.account}`);
    assert.ok(c.devices.length && c.devices.every((d) => d === 390 || d === 1280));
    assert.ok(c.bestTools.length && c.jobs.length);
  }
});

test('their names are unique and no address is a real one', () => {
  assert.equal(new Set(coaches.map((c) => c.name)).size, coaches.length);
  const text = JSON.stringify(coaches);
  for (const m of text.match(/[\w.+-]+@[\w.-]+/g) || []) assert.match(m, /@example\.com$/);
});

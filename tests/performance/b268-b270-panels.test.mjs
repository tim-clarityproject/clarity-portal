// B268 and B270 (cycle 26; NEXT.md 9 Dec 11:22, accepted): Back with a side panel open closes the panel at every width
// (Dialogs.jsx takes its history entry on a laptop too), and New invoice reopened with its draft shows the restored
// client as picked, its suggestion list shut (financeParts.jsx's restoredPick). The browser checks are
// tests/coach/c26-money.mjs's parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('B268: a side panel takes a history entry at every width, a pop-up only in phone form', () => {
  const src = read('src/components/design/Dialogs.jsx');
  assert.match(src, /const removeEntry = kind === 'panel' \|\| \(phoneForm && kind === 'popup'\) \? pushPanelEntry/);
});

test('B270: a restored name is the one pick with exactly that name, never a guess', async () => {
  // financeParts.jsx is a page module; its pure helper is read out of it and run on its own.
  const src = read('src/pages/coach/financeParts.jsx');
  const start = src.indexOf('export function restoredPick');
  const end = src.indexOf('\n}\n', start) + 2;
  const restoredPick = new Function(`${src.slice(start, end).replace('export function', 'return function')}`)();
  const clients = [{ id: 'c1', name: 'Nina Price' }, { id: 'c2', name: 'Sam Reid' }, { id: 'c3', name: 'Sam Reid ' }, { id: 'c4', name: 'Oliver Grant', status: 'past' }];
  const orgs = [{ id: 'o1', name: 'Harbour Rowing' }];
  assert.deepEqual(restoredPick('nina  price', clients, orgs), { kind: 'person', id: 'c1', name: 'Nina Price', sector: undefined });
  assert.equal(restoredPick('Harbour Rowing', clients, orgs).kind, 'org');
  assert.equal(restoredPick('Sam Reid', clients, orgs), null, 'two with the same name: no guess');
  assert.equal(restoredPick('Nina', clients, orgs), null, 'part of a name: no pick');
  assert.equal(restoredPick('Oliver Grant', clients, orgs), null, 'a past client is never offered');
  assert.equal(restoredPick('', clients, orgs), null);
  // Only a restored draft's own input event picks (never a key pressed).
  assert.match(src, /e\.nativeEvent\.isTrusted === false \? restoredPick\(/);
  // The draft is put back one box after another in one go: New invoice's boxes update from the latest form, so the
  // words put back after the pick never put an older form (no client) back over it.
  const newPanel = src.slice(src.indexOf("if (panel?.kind === 'new')"), src.indexOf("if (panel.kind === 'edit')"));
  assert.ok(!/setForm\(\{ \.\.\.form/.test(newPanel), 'no update from a stale form in New invoice');
});

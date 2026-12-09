// Tools open straight in from one link (NEXT.md 9 Dec 17:55; migration 175): the rules with no Supabase in them.
// The browser test is tests/guests/straight-in.mjs (the 30-second pass test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  KEEP_DAYS, KEEP_PREFIX, STRAIGHT_IN_TOOLS, TAB_PREFIX, keepCopy, linkLine, purgeOld, readCopy, saveProblem, searchTools, tabCopyId, tokenOf,
} from '../../src/lib/guest/straightIn.js';
import { toolReturnEmail } from '../../src/lib/email/emails.js';

function memory() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    m,
  };
}
const HEX = 'a'.repeat(64);

test('search as you type: every tool when empty, the name first, any word of the tool', () => {
  assert.equal(searchTools(STRAIGHT_IN_TOOLS, '').length, 4);
  assert.deepEqual(searchTools(STRAIGHT_IN_TOOLS, 'unst').map((t) => t.tool), ['grow']);
  assert.deepEqual(searchTools(STRAIGHT_IN_TOOLS, 'Get').map((t) => t.tool), ['grow']);
  assert.deepEqual(searchTools(STRAIGHT_IN_TOOLS, 'difficult').map((t) => t.tool), ['give-feedback', 'prepare-conversation']);
  assert.deepEqual(searchTools(STRAIGHT_IN_TOOLS, 'prep').map((t) => t.tool), ['prepare-conversation']);
  assert.deepEqual(searchTools(STRAIGHT_IN_TOOLS, 'script').map((t) => t.tool), ['give-feedback']);
  assert.deepEqual(searchTools(STRAIGHT_IN_TOOLS, 'zebra'), []);
});

test('Copy link puts Tim\'s Zoom-ready line on the clipboard', () => {
  assert.equal(linkLine(' https://x.example/t/abc '), 'Here’s the link: https://x.example/t/abc');
});

test('a link is 64 hex characters, nothing else', () => {
  assert.equal(tokenOf(HEX), HEX);
  assert.equal(tokenOf('A'.repeat(64)), null);
  assert.equal(tokenOf(`${HEX}0`), null);
  assert.equal(tokenOf(undefined), null);
});

test('each opening is a fresh copy; a reload in the same tab keeps it', () => {
  const tab = memory();
  let n = 0;
  const make = () => `${++n}`.padStart(16, '0');
  const first = tabCopyId(HEX, tab, make);
  assert.equal(tabCopyId(HEX, tab, make), first, 'a reload keeps the copy');
  assert.notEqual(tabCopyId(HEX, memory(), make), first, 'another tab (a new opening) is a fresh copy');
  assert.ok(tab.getItem(TAB_PREFIX + HEX));
});

test('unsaved work stays only 7 days in the browser, then is deleted', () => {
  const s = memory();
  const now = Date.UTC(2026, 11, 9, 18, 0);
  keepCopy(s, '0000000000000001', { tool: 'grow', plan: { goal: 'x' } }, now - (KEEP_DAYS * 864e5) - 1000);
  keepCopy(s, '0000000000000002', { tool: 'grow', plan: { goal: 'y' } }, now - 864e5);
  s.setItem(`${KEEP_PREFIX}0000000000000003`, '{not json');
  s.setItem('clarity-other', 'kept');
  assert.equal(purgeOld(s, now), 2);
  assert.equal(readCopy(s, '0000000000000001'), null);
  assert.equal(readCopy(s, '0000000000000002').plan.goal, 'y');
  assert.equal(s.getItem('clarity-other'), 'kept');
});

test('what a browser kept is read safely', () => {
  const s = memory();
  s.setItem(`${KEEP_PREFIX}x`, JSON.stringify({ tool: 'grow', phase: 'nonsense', view: 'nope', plan: 5 }));
  assert.deepEqual(readCopy(s, 'x'), { tool: 'grow', plan: null, phase: 'tool', view: null, email: '', shared: true, reached: false, account: false, at: 0 });
  s.setItem(`${KEEP_PREFIX}y`, JSON.stringify({ tool: 'grow', phase: 'saved', view: HEX, email: 'a@b.co' }));
  assert.equal(readCopy(s, 'y').view, HEX);
  assert.equal(readCopy(memory(), 'z'), null);
});

test('a refused save says what happened, then what to do', () => {
  assert.match(saveProblem('email'), /doesn’t look right\. Check it and try again\./);
  assert.match(saveProblem(null), /That didn’t save\. Check your connection and try again\./);
  for (const e of ['email', 'too_long', 'limit', 'invalid', null]) assert.doesNotMatch(saveProblem(e), /fail/i);
});

test('the return email carries the one-time link and no password', () => {
  const doc = toolReturnEmail({ link: `https://portal.example/t/back/${HEX}`, toolName: 'Get unstuck', coachName: 'Alex' });
  assert.equal(doc.subject, 'Your Get unstuck link');
  assert.ok(doc.blocks.some((b) => b.type === 'button' && b.href.endsWith(`/t/back/${HEX}`)));
  assert.doesNotMatch(JSON.stringify(doc), /password:/i);
});

test('the straight-in page never opens a new window or a browser dialog (screen-share rule)', () => {
  for (const f of ['src/pages/guest/StraightIn.jsx', 'src/pages/coach/Tools.jsx']) {
    const src = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /window\.open\(|target="_blank"|\balert\(|\bconfirm\(|\bprompt\(/, f);
  }
});

test('migration 175 keeps its tables closed and records itself', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/175_straight_in_tool_links.sql', import.meta.url), 'utf8');
  for (const t of ['coach_tool_links', 'tool_link_saves', 'tool_link_emails']) {
    assert.match(sql, new RegExp(`revoke all on table public\\.${t} from public, anon, authenticated;`));
  }
  assert.match(sql, /grant execute on function public\.tool_link_outbox_take\(text\) to service_role;/);
  assert.match(sql, /select public\.record_migration\(175, '175_straight_in_tool_links'\);\s*$/);
});

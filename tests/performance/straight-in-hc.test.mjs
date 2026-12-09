// The outside Health Check straight in from the coach's standing link, "For a client" and saved results (NEXT.md 9 Dec
// 17:55 points 1, 2 and 5; migration 186; cycle 30, straight). The rules with no browser in them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  STRAIGHT_IN_TOOLS, keepCopy, pickClients, readCopy, searchTools, standInSendUrl,
} from '../../src/lib/guest/straightIn.js';
import { toolReturnSend } from '../../api/_toolReturn.js';
import { toolReturnEmail } from '../../src/lib/email/emails.js';

const HEX = 'a'.repeat(64);
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), get length() { return m.size; }, key: (i) => [...m.keys()][i] }; };

test('the Health Check is a fourth standing link, found by its words', () => {
  assert.equal(STRAIGHT_IN_TOOLS.at(-1).tool, 'health-check');
  assert.equal(STRAIGHT_IN_TOOLS.at(-1).label, 'Strategic Alignment Health Check');
  for (const q of ['health', 'Health Check', 'alignment', 'hc', 'strategic']) assert.deepEqual(searchTools(STRAIGHT_IN_TOOLS, q).map((t) => t.tool), ['health-check'], q);
});

test('a kept copy remembers who sees it, whether the results were seen, and an account', () => {
  const s = memory();
  keepCopy(s, '0123456789abcdef', { tool: 'health-check', plan: { objective: 'x' }, phase: 'end', email: 'a@b.co', shared: false, reached: true, account: true });
  const c = readCopy(s, '0123456789abcdef');
  assert.equal(c.shared, false);
  assert.equal(c.reached, true);
  assert.equal(c.account, true);
  keepCopy(s, '0123456789abcdef', { tool: 'grow', plan: {}, phase: 'tool' });
  const d = readCopy(s, '0123456789abcdef');
  assert.equal(d.shared, true, 'You and Tim by default (rule 12)');
  assert.equal(d.reached, false);
});

test('the emails after Save go to the stand-in only off the live site, with no /api and a local database', () => {
  assert.equal(standInSendUrl({ status: 404, live: false, base: 'http://127.0.0.1:54740' }), 'http://127.0.0.1:54740/standin/v1/tool-return');
  assert.equal(standInSendUrl({ status: 404, live: true, base: 'http://127.0.0.1:54740' }), null);
  assert.equal(standInSendUrl({ status: 200, live: false, base: 'http://127.0.0.1:54740' }), null);
  assert.equal(standInSendUrl({ status: 404, live: false, base: 'https://x.supabase.co' }), null);
});

test('For a client: picked from the coach\'s clients only once something is typed, never a past client', () => {
  const clients = [{ id: 1, name: 'Sam Okafor' }, { id: 2, name: 'Samira Haddad' }, { id: 3, name: 'Priya Nair', status: 'past' }, { id: 4, name: 'Bea Samson' }];
  assert.deepEqual(pickClients(clients, ''), []);
  assert.deepEqual(pickClients(clients, 'sam').map((c) => c.id), [1, 2, 4]);
  assert.deepEqual(pickClients(clients, 'priya'), []);
  assert.deepEqual(pickClients(clients, 'sam ok').map((c) => c.id), [1]);
});

test('the return email says the PDF is attached only when it is', () => {
  const words = (doc) => doc.blocks.map((b) => b.text || b.label || '').join(' ');
  assert.match(words(toolReturnEmail({ link: 'x', toolName: 'Strategic Alignment Health Check', attached: true })), /Your results are attached as a PDF\./);
  assert.doesNotMatch(words(toolReturnEmail({ link: 'x', toolName: 'Get unstuck' })), /attached/);
});

function fakeDb({ tool = 'health-check', shared = true } = {}) {
  const calls = [];
  let told = false;
  const data = { objective: 'Win back the Northern region by June', csfs: [{ id: 'f1', text: 'Keep the best account managers' }], projects: [{ id: 'p1', text: 'Regional pricing review' }], ratings: {} };
  const rpc = async (name, args) => {
    calls.push(name);
    if (name === 'tool_link_outbox_take') return { ok: true, email: 'rowan@example.invalid', link_path: `/t/back/${'b'.repeat(64)}`, tool, tool_label: tool === 'health-check' ? 'Strategic Alignment Health Check' : 'Get unstuck', coach_name: 'Alex', form_data: tool === 'health-check' ? data : null, saved_at: '2026-12-09T20:00:00Z' };
    if (name === 'tool_link_coach_take') {
      if (tool !== 'health-check' || !shared || told) return { ok: false };
      told = true;
      return { ok: true, save_id: '11111111-1111-1111-1111-111111111111', respondent_email: 'rowan@example.invalid', form_data: data, saved_at: '2026-12-09T20:00:00Z', coach_email: 'alex@example.invalid', client_name: null };
    }
    if (name === 'tool_link_coach_untold') { told = false; return null; }
    return { ok: false, args };
  };
  return { rpc, calls };
}

test('Save on a shared Health Check: the link with its PDF to the person, then the coach\'s results email, once', async () => {
  const sent = [];
  const { rpc } = fakeDb();
  const makePdf = async () => ({ fileName: 'health-check.pdf', bytes: new Uint8Array([37, 80, 68, 70]) });
  const out = await toolReturnSend({ kind: 'return', secret: HEX, rpc, send: async (m) => sent.push(m), origin: 'https://portal.example', makePdf });
  assert.deepEqual(out, { status: 200, body: { ok: true, sent: true } });
  assert.equal(sent.length, 2);
  assert.equal(sent[0].to, 'rowan@example.invalid');
  assert.match(sent[0].text, /\/t\/back\/b{64}/);
  assert.match(sent[0].text, /attached as a PDF/);
  assert.ok(sent[0].attachments.some((a) => a.content_type === 'application/pdf'));
  assert.equal(sent[1].to, 'alex@example.invalid');
  assert.match(sent[1].subject, /Health Check has finished/);
  assert.match(sent[1].text, /\/coach\/tools\/saved\/11111111-1111-1111-1111-111111111111/);
  assert.match(sent[1].text, /rowan@example\.invalid/);
  // A second Save (an edit) sends the person a new link but never the coach again.
  await toolReturnSend({ kind: 'return', secret: HEX, rpc, send: async (m) => sent.push(m), origin: 'https://portal.example', makePdf });
  assert.equal(sent.length, 3);
});

test('Only you: the person gets their link, the coach gets nothing', async () => {
  const sent = [];
  const { rpc } = fakeDb({ shared: false });
  await toolReturnSend({ kind: 'return', secret: HEX, rpc, send: async (m) => sent.push(m), origin: 'https://portal.example', makePdf: async () => null });
  assert.equal(sent.length, 1);
  assert.doesNotMatch(sent[0].text, /attached/);
});

test('a coach email that does not go is put back to be tried again; a person email that does not go says so', async () => {
  const { rpc, calls } = fakeDb();
  let n = 0;
  const send = async () => { n += 1; if (n === 2) throw new Error('down'); };
  const out = await toolReturnSend({ kind: 'return', secret: HEX, rpc, send, origin: 'https://p', makePdf: null });
  assert.equal(out.body.sent, true);
  assert.ok(calls.includes('tool_link_coach_untold'));
  const again = await toolReturnSend({ kind: 'coach', secret: HEX, rpc, send: async () => {}, origin: 'https://p' });
  assert.deepEqual(again.body, { ok: true, sent: true });
  const bad = await toolReturnSend({ kind: 'return', secret: HEX, rpc: fakeDb().rpc, send: async () => { throw new Error('x'); }, origin: 'https://p' });
  assert.equal(bad.status, 502);
  assert.equal((await toolReturnSend({ kind: 'return', secret: 'nope', rpc, send, origin: 'https://p' })).status, 400);
});

test('other tools keep their plain link, with no coach email', async () => {
  const sent = [];
  const { rpc, calls } = fakeDb({ tool: 'grow' });
  await toolReturnSend({ kind: 'return', secret: HEX, rpc, send: async (m) => sent.push(m), origin: 'https://p', makePdf: async () => { throw new Error('never'); } });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].attachments.filter((a) => a.content_type === 'application/pdf').length, 0);
  assert.ok(calls.includes('tool_link_coach_take'));
});

test('the straight-in Health Check: no email or code before the first question, one tab, the results rules', () => {
  const src = readFileSync(new URL('../../src/pages/guest/StraightHealthCheck.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /label="Access code"|codeFromPaste/);
  assert.doesNotMatch(src, /window\.open|target="_blank"|window\.(alert|confirm|prompt)\(/);
  assert.match(src, /StraightInContext\.Provider value/);
  assert.match(src, /Email me a link to come back to this/);
  assert.match(src, /sharingLine\(coachName, shared\)/);
  const page = readFileSync(new URL('../../src/pages/guest/StraightIn.jsx', import.meta.url), 'utf8');
  assert.match(page, /'health-check'/);
  const mig = readFileSync(new URL('../../supabase/migrations/186_straight_in_health_check.sql', import.meta.url), 'utf8');
  assert.match(mig, /select public\.record_migration\(186, '186_straight_in_health_check'\);\s*$/);
});

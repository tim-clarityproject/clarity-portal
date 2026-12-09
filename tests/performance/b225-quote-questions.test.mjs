// B225 and B248 (cycle 25; NEXT.md 9 Dec 09:22 item 3): nothing typed on the quote is lost. A second question within the
// minute is joined to the first one's notice on the server, and the page says "Sent. Alex gets both questions
// together." in the normal colour, never coral; the question box is the shared TextBox that grows (rule 18).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { joinToFirst } from '../../api/_routes/agreement-link.js';
import { LINK_WORDS } from '../../src/lib/coaching/clientMoney.js';

function fake(rows) {
  const b = (table) => {
    const q = { f: [] };
    for (const m of ['select', 'order', 'limit']) q[m] = () => q;
    q.eq = (k, v) => { q.f.push([k, '=', v]); return q; };
    q.gte = (k, v) => { q.f.push([k, '>=', v]); return q; };
    q.delete = () => { q.del = true; return q; };
    const hit = () => rows.filter((r) => q.f.every(([k, op, v]) => (op === '=' ? r[k] === v : r[k] >= v)));
    q.maybeSingle = async () => ({ data: hit().sort((x, y) => y.created_at.localeCompare(x.created_at))[0] || null, error: null });
    q.then = (ok, bad) => { const h = hit(); if (q.del) h.forEach((r) => rows.splice(rows.indexOf(r), 1)); return Promise.resolve({ data: h, error: null }).then(ok, bad); };
    return q;
  };
  // 099's coach_event_note: a new notice, unread.
  const rpc = async (name, a) => { rows.push({ id: `n${rows.length + 2}`, coach_id: a.p_coach, kind: a.p_kind, title: a.p_title, detail: a.p_detail, item_kind: a.p_item_kind, item_id: a.p_item, created_at: '2026-12-09T10:00:21.000Z', read_at: null }); return { error: null }; };
  return { from: b, rpc };
}

const quote = { coach_id: 'c1', agreement_id: 'a1' };
test('a second question within the minute joins the first: one notice with both, whole, unread', async () => {
  const rows = [{ id: 'n1', coach_id: 'c1', kind: 'agreement', title: 'Nathan Cole asked about quote Q-1', item_kind: 'agreement', item_id: 'a1', detail: 'Can we start in January?', created_at: '2026-12-09T10:00:00.000Z', read_at: '2026-12-09T10:00:10.000Z' }];
  assert.equal(await joinToFirst(fake(rows), quote, 'هل يمكن الدفع بالدولار؟ And can we pay in dollars? 🙂', new Date('2026-12-09T10:00:20.000Z')), true);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].detail, 'Can we start in January?\n\nهل يمكن الدفع بالدولار؟ And can we pay in dollars? 🙂');
  assert.equal(rows[0].title, 'Nathan Cole asked about quote Q-1');
  assert.equal(rows[0].read_at, null);
});

test('no first notice to join (older than two minutes, or another quote): false, and the page keeps the words', async () => {
  const rows = [{ id: 'n1', coach_id: 'c1', kind: 'agreement', item_kind: 'agreement', item_id: 'a1', detail: 'x', created_at: '2026-12-09T09:50:00.000Z', read_at: null }];
  assert.equal(await joinToFirst(fake(rows), quote, 'y', new Date('2026-12-09T10:00:20.000Z')), false);
  assert.equal(await joinToFirst(fake(rows), { ...quote, agreement_id: 'a2' }, 'y', new Date('2026-12-09T09:50:30.000Z')), false);
  assert.equal(rows.length, 1);
});

test('the page: approved words, never coral for the wait, the shared TextBox', () => {
  assert.equal(LINK_WORDS.questionsJoined('Alex'), 'Sent. Alex gets both questions together.');
  const page = readFileSync(new URL('../../src/pages/agreementLink/QuotePage.jsx', import.meta.url), 'utf8');
  assert.match(page, /<TextBox label=\{LINK_WORDS\.questionLabel\}/);
  assert.doesNotMatch(page, /QuickAdd/);
  assert.match(page, /\{askWait && <p className="cc-book-note" role="status">\{askWait\}<\/p>\}/);
  assert.match(page, /a\.joined \? LINK_WORDS\.questionsJoined\(coachFirst\)/);
});

// Fix list 1 (Claude's walks of the Stage D and Stage E previews, 30 Nov): the pure parts of (a), (b), (g) and (h).
// (d), (e) and (f) have their own tests: the plan page's tap areas in the design check, Sam's seed in the browser
// suites, and the Health Check's progress in tests/healthcheck/flow.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inviteRow } from '../../src/lib/coach/inviteLink.js';
import { noAgreementLine } from '../../src/lib/coach/money.js';
import { chosenCsfLevel } from '../../src/health-check/words.js';
import { clientHistory, fold, HISTORY_KINDS, parts, resultsWords, searchHistory } from '../../src/lib/coach/clientSearch.js';

const zone = 'Europe/London';
const now = new Date('2026-11-30T12:00:00Z');

// (a) Getting started's invite row: the label once, never again as its link.
test('(a) the invite row: "Not sent yet" with "Send the invite", then "Sent Mon 30 Nov" as Done', () => {
  assert.deepEqual(inviteRow({ email: 'a@example.com' }, { zone, now }), { state: null, good: false, small: 'Not sent yet', action: 'send' });
  assert.deepEqual(inviteRow({}, { zone, now, whose: 'Nadia’s' }), { state: null, good: false, small: 'Add Nadia’s email first.', action: 'email' });
  const sent = inviteRow({ email: 'a@example.com', invited_at: '2026-11-30 09:00:00' }, { zone, now });
  assert.equal(sent.state, 'Sent Mon\u00a030\u00a0Nov');
  assert.equal(sent.good, true);
  assert.equal(sent.small, 'The link works until Mon\u00a07\u00a0Dec.');
  assert.equal(sent.action, 'again');
  const ended = inviteRow({ email: 'a@example.com', invited_at: '2026-11-10 09:00:00' }, { zone, now });
  assert.equal(ended.small, 'The link has ended.');
  assert.equal(ended.good, false, 'an ended, unanswered link is never mint');
  // Joined: still the day it went, nothing more to do.
  assert.deepEqual(inviteRow({ email: 'a@example.com', invited_at: '2026-11-30 09:00:00', user_id: 'u' }, { zone, now }), { state: 'Sent Mon\u00a030\u00a0Nov', good: true, small: null, action: null });
  // Ticked by hand, or joined with no invite kept: Done, like the other rows.
  assert.equal(inviteRow({ email: 'a@example.com' }, { zone, now, done: true }).state, 'Done');
  // Never the label again as the link's words.
  for (const p of [{ email: 'a@example.com' }, {}, { email: 'a@example.com', invited_at: '2026-11-30 09:00:00' }]) {
    const r = inviteRow(p, { zone, now });
    assert.notEqual(r.small, 'Invite to the portal');
    assert.notEqual(r.state, 'Invite to the portal');
  }
});

// (b) A client being coached is never told they have no agreement.
test('(b) no agreement in the portal: said truly for a client with sessions or invoices', () => {
  assert.equal(noAgreementLine('Nadia', { coached: true }), 'No agreement for Nadia is kept in the portal yet.');
  assert.equal(noAgreementLine('Nadia'), 'Nadia has no agreement yet.');
  assert.doesNotMatch(noAgreementLine('Nadia', { coached: true }), /has no agreement/);
});

// (g) How much each Success Factor matters: nothing chosen in advance.
test('(g) a Success Factor\'s level is chosen only once answered, or kept for one already rated against a project', () => {
  assert.equal(chosenCsfLevel({ id: 'f1' }, {}), null);
  assert.equal(chosenCsfLevel({ id: 'f1', level: 3 }, {}), 3);
  assert.equal(chosenCsfLevel({ id: 'f1', level: 1 }, {}), 1);
  // An older Health Check, rated before the change with no level: Very important, as it was scored.
  assert.equal(chosenCsfLevel({ id: 'f1' }, { p1: { contrib: { f1: 2 } } }), 2);
  // A factor added after the results, not yet rated: asked.
  assert.equal(chosenCsfLevel({ id: 'f9' }, { p1: { contrib: { f1: 2 } } }), null);
});

// (h) Search Nadia's history.
const NADIA = 'p-nadia';
const OTHER = 'p-other';
const rows = {
  profileId: NADIA, zone, todayKey: '2026-11-30', person: { name: 'Nadia Kerr' },
  sessions: [
    { id: 's1', profile_id: NADIA, kind: 'coaching', starts_at: '2026-11-26T10:00:00Z', minutes: 60, outcome: 'held', recap: 'We worked on the board offsite.', recap_sent_at: '2026-11-29T10:00:00Z' },
    { id: 's2', profile_id: NADIA, kind: 'coaching', starts_at: '2026-12-02T10:00:00Z', minutes: 60, outcome: null, recap: null },
    { id: 's3', profile_id: OTHER, kind: 'coaching', starts_at: '2026-11-27T10:00:00Z', minutes: 60, outcome: 'held', recap: 'Another client’s offsite.' },
  ],
  sessionNotes: [{ session_id: 's1', focus: 'Delegation', insight: 'Holds on to hiring.' }, { session_id: 's3', focus: 'Someone else’s secret' }],
  notes: [{ id: 'n1', profile_id: NADIA, body: 'Prefers Monday mornings.', created_at: '2026-11-27T09:00:00Z', noted_on: '2026-11-27' }, { id: 'n2', profile_id: OTHER, body: 'Prefers Monday too.', created_at: '2026-11-28T09:00:00Z' }],
  todos: [{ id: 't1', profile_id: NADIA, title: 'Send Nadia the reading', planned_on: '2026-12-01', created_at: '2026-11-29T09:00:00Z' }, { id: 't2', profile_id: OTHER, title: 'Send the other one the reading' }],
  files: [{ id: 'f1', profile_id: NADIA, name: 'Board offsite agenda.pdf', added_by: 'client', created_at: '2026-11-25T09:00:00Z' }],
  agreements: [{ id: 'a1', name: '3-month leadership coaching', sub: 'Version 1', value: 'Running', at: '2026-10-20T09:00:00Z' }],
  invoices: [{ id: 'i1', number: 9703, status: 'sent', total_minor: 90000, currency: 'GBP', sent_at: '2026-11-07T08:00:00Z', lines: [{ description: 'Leadership coaching, November' }] }],
  emails: [{ id: 'e1', subject: 'Moving our next session', snippet: 'Could we move to Tuesday?', direction: 'in', sent_at: '2026-11-28T09:00:00Z' }, { id: 'e2', subject: 'Not hers', sent_at: '2026-11-28T09:00:00Z' }],
  emailLinks: [{ email_id: 'e1', person_kind: 'client', person_id: NADIA }, { email_id: 'e2', person_kind: 'client', person_id: OTHER }],
  // A won lead's history, carried over: the email it shares with the client's own is shown once.
  leadHistory: [{ id: 'ev1', title: 'Won', lines: ['Leadership Accelerator'], tag: '', at: '2026-10-15T09:00:00Z' }, { id: 'ev2', title: 'Moving our next session', lines: [], tag: 'Email', emailId: 'e1', at: '2026-11-28T09:00:00Z' }],
  leadOf: (id) => (id === 'ev1' ? 'lead-1' : null),
};
const items = clientHistory(rows);
const find = (q) => searchHistory(items, q, { todayKey: '2026-11-30' });

test('(h) only this client\'s rows are ever searched', () => {
  const all = JSON.stringify(items);
  assert.doesNotMatch(all, /Another client|Someone else|Monday too|other one|Not hers/);
  assert.equal(find('offsite').length, 2);
});

test('(h) every kind is found by its own word, and newest first', () => {
  const kinds = (q) => find(q).map((r) => r.kind);
  // The summary itself, and the session whose own line says "Summary sent" (fix list 3, item p).
  assert.deepEqual(kinds('summary').sort(), ['session', 'summary']);
  assert.ok(kinds('recap').includes('summary')); // the older word still finds a summary
  assert.deepEqual(kinds('invoice'), ['invoice']);
  assert.deepEqual(kinds('agreement'), ['agreement']);
  assert.deepEqual(kinds('email'), ['email']);
  assert.deepEqual(kinds('message'), ['email']);
  assert.deepEqual(kinds('to-do'), ['todo']);
  assert.deepEqual(kinds('file'), ['file']);
  assert.deepEqual(kinds('won'), ['lead']);
  assert.deepEqual(find('won')[0].open, { type: 'lead', id: 'lead-1' });
  assert.equal(find('moving').length, 1, 'an email on both the lead and the client shows once');
  assert.deepEqual(kinds('note').sort(), ['note', 'sessionNote']);
  const s = find('session');
  assert.ok(s.length >= 2);
  for (let i = 1; i < s.length; i += 1) assert.ok(s[i - 1].at >= s[i].at, 'newest first');
  for (const k of Object.keys(HISTORY_KINDS)) assert.ok(items.some((i) => i.kind === k), `the rows hold a ${k}`);
});

test('(h) words inside, every word must match, a day finds its items, and each says its kind and day', () => {
  const [summary] = find('board offsite worked');
  assert.equal(summary.kind, 'summary');
  assert.equal(summary.kindLine, 'Session summary, Sun 29 Nov');
  assert.deepEqual(find('offsite nothinglikethis'), []);
  assert.ok(find('november').length >= 3);
  const [mail] = find('tuesday');
  assert.equal(mail.title, 'Nadia emailed: Moving our next session'); // as the old timeline named it (emailTitle)
  assert.ok(mail.snippet.some((p) => p.hit && p.text.toLowerCase() === 'tuesday'));
  assert.deepEqual(find('   '), []);
  assert.equal(resultsWords(0), 'No results');
  assert.equal(resultsWords(1), '1 result');
  assert.equal(resultsWords(3), '3 results');
});

test('(h) the functionality tester: plurals, live\'s zone-less times, and newest first by the real moment', () => {
  assert.deepEqual(find('sessions').map((r) => r.kind).sort(), find('session').map((r) => r.kind).sort());
  // Live's timestamps have no zone ending (rule 19): read as UTC, so 23:30 UTC on 30 Nov is Mon 30 Nov in London.
  const live = clientHistory({ ...rows, notes: [{ id: 'n9', profile_id: NADIA, body: 'Late note', created_at: '2026-11-30 23:30:00' }], todos: [{ id: 't9', profile_id: NADIA, title: 'Planned later today', planned_on: '2026-11-30' }] });
  const late = searchHistory(live, 'late note', { todayKey: '2026-11-30' })[0];
  assert.equal(late.day, '2026-11-30');
  const order = live.map((i) => i.key);
  assert.ok(order.indexOf('note:n9') < order.indexOf('todo:t9'), 'a time late on 30 Nov comes before a to-do planned for that day (noon)');
  // "proposal" or "won" no longer lists a lead's whole history: only the lines that say it.
  assert.deepEqual(find('proposal'), []);
});

test('(h) the break-it tester: apostrophes either way, length-changing letters, unpaid invoices and short words', () => {
  const odd = clientHistory({ ...rows, notes: [{ id: 'n7', profile_id: NADIA, body: 'Nadia’s board doesn’t meet until spring', created_at: '2026-11-29T09:00:00Z' }, { id: 'n8', profile_id: NADIA, body: 'İstanbul offsite quokka plan', created_at: '2026-11-28T09:00:00Z' }] });
  const f = (q) => searchHistory(odd, q, { todayKey: '2026-11-30' });
  for (const q of ['doesn’t', 'doesn\'t', 'nadia’s', 'nadia\'s']) assert.equal(f(q).filter((r) => r.open.id === 'n7').length, 1, q);
  assert.equal(fold('İx').length, 2);
  const [q1] = f('quokka');
  assert.deepEqual(q1.titleParts.filter((p) => p.hit).map((p) => p.text), ['quokka']);
  assert.equal(f('istanbul').length, 1);
  // An unpaid invoice is never found by "paid" or "settled".
  assert.deepEqual(find('paid'), []);
  assert.deepEqual(find('settled'), []);
  // "not" isn't the start of every note, "cal" of every session.
  assert.ok(!find('not').some((r) => r.kind === 'note')); // a session note's own name, "Notes on…", is a fair match
  assert.ok(!find('cal').some((r) => r.kind === 'session'));
  assert.ok(find('note').length >= 2);
});

test('(h) highlights are parts of plain text, never markup', () => {
  assert.deepEqual(parts('Board offsite', ['off']), [{ text: 'Board ', hit: false }, { text: 'off', hit: true }, { text: 'site', hit: false }]);
  assert.deepEqual(parts('<b>x</b>', ['<b>']), [{ text: '<b>', hit: true }, { text: 'x</b>', hit: false }]);
});

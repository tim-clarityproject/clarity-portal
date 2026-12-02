// Fathom's webhook (Phase 6c): the signature check (good, bad, old, replayed, several signatures, size) and the meeting
// read, from the same file the fathom-webhook Edge Function uses. Invented secrets only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_BODY_BYTES, plainSummary, readMeeting, signFathom, verifyFathom } from '../../supabase/functions/_shared/fathom.js';

const SECRET = `whsec_${Buffer.from('an invented secret for tests only').toString('base64')}`;
const now = Date.parse('2026-12-01T12:00:00Z');
const ts = String(Math.floor(now / 1000));
const body = JSON.stringify({ recording_id: 123, title: 'Coaching', default_summary: { markdown_formatted: '## Summary\n- **We** talked about the board.' } });

test('a delivery Fathom signed is good; any change to it, its id or its time is refused', async () => {
  const sig = await signFathom(SECRET, 'msg_1', ts, body);
  assert.match(sig, /^v1,[A-Za-z0-9+/=]+$/);
  assert.deepEqual(await verifyFathom({ secret: SECRET, id: 'msg_1', timestamp: ts, signature: sig, rawBody: body, now }), { ok: true });
  assert.equal((await verifyFathom({ secret: SECRET, id: 'msg_1', timestamp: ts, signature: sig, rawBody: `${body} `, now })).why, 'signature');
  assert.equal((await verifyFathom({ secret: SECRET, id: 'msg_2', timestamp: ts, signature: sig, rawBody: body, now })).why, 'signature');
  assert.equal((await verifyFathom({ secret: `whsec_${Buffer.from('another invented secret, also wrong').toString('base64')}`, id: 'msg_1', timestamp: ts, signature: sig, rawBody: body, now })).why, 'signature');
});

test('older or newer than 5 minutes is refused, even signed', async () => {
  const old = String(Math.floor(now / 1000) - 301);
  const sig = await signFathom(SECRET, 'msg_1', old, body);
  assert.equal((await verifyFathom({ secret: SECRET, id: 'msg_1', timestamp: old, signature: sig, rawBody: body, now })).why, 'old');
  const future = String(Math.floor(now / 1000) + 301);
  assert.equal((await verifyFathom({ secret: SECRET, id: 'msg_1', timestamp: future, signature: await signFathom(SECRET, 'msg_1', future, body), rawBody: body, now })).why, 'old');
});

test('several signatures: any one good one passes; v2 alone or garbage does not', async () => {
  const sig = await signFathom(SECRET, 'msg_1', ts, body);
  assert.deepEqual(await verifyFathom({ secret: SECRET, id: 'msg_1', timestamp: ts, signature: `v1,AAAA ${sig}`, rawBody: body, now }), { ok: true });
  assert.equal((await verifyFathom({ secret: SECRET, id: 'msg_1', timestamp: ts, signature: sig.replace('v1,', 'v2,'), rawBody: body, now })).why, 'signature');
  assert.equal((await verifyFathom({ secret: SECRET, id: 'msg_1', timestamp: ts, signature: 'v1,', rawBody: body, now })).why, 'signature');
});

test('missing or odd headers, a missing secret, an oversized body', async () => {
  assert.equal((await verifyFathom({ secret: SECRET, id: null, timestamp: ts, signature: 'v1,x', rawBody: body, now })).why, 'headers');
  assert.equal((await verifyFathom({ secret: SECRET, id: 'a b', timestamp: ts, signature: 'v1,x', rawBody: body, now })).why, 'headers');
  assert.equal((await verifyFathom({ secret: SECRET, id: 'm', timestamp: '12x', signature: 'v1,x', rawBody: body, now })).why, 'headers');
  assert.equal((await verifyFathom({ secret: '', id: 'm', timestamp: ts, signature: 'v1,x', rawBody: body, now })).why, 'secret');
  const big = 'x'.repeat(MAX_BODY_BYTES + 1);
  assert.equal((await verifyFathom({ secret: SECRET, id: 'm', timestamp: ts, signature: await signFathom(SECRET, 'm', ts, big), rawBody: big, now })).why, 'size');
});

test('the meeting is read and bounded: no transcript, emails folded, actions trimmed', () => {
  const m = readMeeting({
    recording_id: 42, meeting_title: 'Sam / Tim coaching', recording_start_time: '2026-12-01T10:00:00Z', recording_end_time: '2026-12-01T11:00:00Z',
    recorded_by: { email: 'Tim@Example.invalid' },
    calendar_invitees: [{ email: 'SAM@example.invalid', name: 'Sam', is_external: true }, { email: 'not an email' }],
    default_summary: { markdown_formatted: '## Summary\nWe talked.' },
    action_items: [{ description: '  Send the plan  ', assignee: { email: 'sam@example.invalid' } }, { description: '' }],
    transcript: [{ text: 'secret words' }],
  });
  assert.equal(m.recordingId, 42);
  assert.equal(m.recorderEmail, 'tim@example.invalid');
  assert.deepEqual(m.invitees, [{ email: 'sam@example.invalid', name: 'Sam', external: true }]);
  assert.deepEqual(m.actions, [{ text: 'Send the plan', assigneeEmail: 'sam@example.invalid' }]);
  assert.ok(!JSON.stringify(m).includes('secret words'), 'never the transcript');
  assert.equal(readMeeting({ recording_id: 'x' }), null);
  assert.equal(plainSummary('## Summary\n- **We** reviewed the [plan](https://x).\n1. Next: the board'), 'We reviewed the plan.\nNext: the board');
});

test('a malformed secret is refused, never thrown', async () => {
  assert.equal((await verifyFathom({ secret: 'whsec_YW5vdGhlcg==AAAAAAAAAAAA', id: 'm', timestamp: ts, signature: 'v1,x', rawBody: body, now })).why, 'secret');
});

// ---------------------------------------------------------------- the handler (the Edge Function's own code)
import { handleFathom } from '../../supabase/functions/_shared/fathomIntake.js';

const meetingBody = JSON.stringify({
  recording_id: 777, meeting_title: 'Sam and Tim', recording_start_time: '2026-12-01T10:00:00Z', recording_end_time: '2026-12-01T11:00:00Z',
  recorded_by: { email: 'tim@example.invalid' }, calendar_invitees: [{ email: 'sam@example.invalid', name: 'Sam', is_external: true }],
  default_summary: { markdown_formatted: '## Summary\n- We talked about the **board**.' }, action_items: [{ description: 'Send the pack' }],
  transcript: [{ text: 'never kept' }],
});
const delivery = async ({ id = 'msg_h1', body = meetingBody, at = ts, sign = true, method = 'POST' } = {}) => new Request('https://x.example/fathom', {
  method, body: method === 'POST' ? body : undefined,
  headers: { 'webhook-id': id, 'webhook-timestamp': at, 'webhook-signature': sign ? await signFathom(SECRET, id, at, body) : 'v1,AAAA' },
});

test('the handler: a good delivery is taken once, with the meeting read and plain, never the transcript', async () => {
  const taken = [];
  const takeMeeting = async (id, m) => { taken.push([id, m]); return { status: taken.length === 1 ? 'attached' : 'duplicate' }; };
  const r1 = await handleFathom(await delivery(), { secret: SECRET, takeMeeting, now });
  assert.equal(r1.status, 200);
  assert.deepEqual(await r1.json(), { ok: true, status: 'attached' });
  const [id, m] = taken[0];
  assert.equal(id, 'msg_h1');
  assert.equal(m.summary, 'We talked about the board.');
  assert.deepEqual(m.actions, [{ text: 'Send the pack', assigneeEmail: null }]);
  assert.ok(!JSON.stringify(m).includes('never kept'));
  const r2 = await handleFathom(await delivery(), { secret: SECRET, takeMeeting, now });
  assert.deepEqual([r2.status, (await r2.json()).status], [200, 'duplicate'], 'the same delivery again is answered, so Fathom stops');
});

test('the handler refuses a forged, old, wrong-method or oversized delivery before reading it', async () => {
  let asked = 0;
  const takeMeeting = async () => { asked += 1; return { status: 'attached' }; };
  assert.equal((await handleFathom(await delivery({ sign: false }), { secret: SECRET, takeMeeting, now })).status, 401);
  assert.equal((await handleFathom(await delivery({ at: String(Number(ts) - 600) }), { secret: SECRET, takeMeeting, now })).status, 401);
  assert.equal((await handleFathom(await delivery({ method: 'GET' }), { secret: SECRET, takeMeeting, now })).status, 405);
  const big = JSON.stringify({ recording_id: 1, pad: 'x'.repeat(MAX_BODY_BYTES) });
  assert.equal((await handleFathom(await delivery({ body: big }), { secret: SECRET, takeMeeting, now })).status, 413);
  assert.equal((await handleFathom(await delivery(), { secret: '', takeMeeting, now })).status, 500, 'no secret set: refused, and Fathom tries again later');
  assert.equal(asked, 0, 'nothing reached the database');
});

test('the handler: a database that doesn\'t answer gives 500 (Fathom sends it again); no recording id is taken and dropped', async () => {
  const r = await handleFathom(await delivery(), { secret: SECRET, takeMeeting: async () => { throw new Error('down'); }, now });
  assert.equal(r.status, 500);
  const none = JSON.stringify({ title: 'no id' });
  const r2 = await handleFathom(await delivery({ body: none }), { secret: SECRET, takeMeeting: async () => ({ status: 'x' }), now });
  assert.deepEqual([r2.status, (await r2.json()).status], [200, 'ignored']);
  const r3 = await handleFathom(await delivery({ body: '{not json' }), { secret: SECRET, takeMeeting: async () => ({ status: 'x' }), now });
  assert.equal(r3.status, 400);
});

// ---------------------------------------------------------------- the recap email carries the reader's summary link
import { sessionRecapEmail } from '../../src/lib/email/emails.js';

test('the recap email opens the reader\'s own summary link, with the brief\'s two parts, and falls back to Coaching', () => {
  const token = 'a'.repeat(43);
  const withLink = sessionRecapEmail({ origin: 'https://portal.example', coach: 'Tim', link: token });
  assert.equal(withLink.blocks.find((b) => b.type === 'button').href, `https://portal.example/l/${token}`);
  const none = sessionRecapEmail({ origin: 'https://portal.example', coach: 'Tim', link: 'not a token' });
  assert.equal(none.blocks.find((b) => b.type === 'button').href, 'https://portal.example/coaching');
  const inEmail = sessionRecapEmail({ origin: 'https://portal.example', coach: 'Tim', inPortal: false, recap: 'We talked.', actions: ['Send the pack'], link: token });
  assert.deepEqual(inEmail.blocks.filter((b) => b.type === 'label').map((b) => b.text), ['What you talked about', 'What you committed to']);
  assert.equal(inEmail.blocks.find((b) => b.type === 'button').href, `https://portal.example/l/${token}`);
});

// ---------------------------------------------------------------- what comes back, and the sessions to choose from
import { lastCommitments, latestCommitments, sessionChoices } from '../../src/lib/coach/summaries.js';

test('Did it happen?: the last sent summary\'s commitments for the same client or group, never another\'s', () => {
  const sessions = [
    { id: 'now', profile_id: 'sam', starts_at: '2026-12-08T10:00:00Z' },
    { id: 'last', profile_id: 'sam', starts_at: '2026-12-01T10:00:00Z', recap_sent_at: '2026-12-01T12:00:00Z' },
    { id: 'older', profile_id: 'sam', starts_at: '2026-11-24T10:00:00Z', recap_sent_at: '2026-11-24T12:00:00Z' },
    { id: 'ann', profile_id: 'ann', starts_at: '2026-12-02T10:00:00Z', recap_sent_at: '2026-12-02T12:00:00Z' },
    { id: 'unsent', profile_id: 'sam', starts_at: '2026-12-05T10:00:00Z' },
  ];
  const actions = [
    { id: 'a2', session_id: 'last', title: 'Second', send: true, position: 2 },
    { id: 'a1', session_id: 'last', title: 'First', send: true, position: 1 },
    { id: 'a3', session_id: 'last', title: 'Not sent', send: false, position: 3 },
    { id: 'b1', session_id: 'ann', title: 'Ann\'s', send: true, position: 1 },
    { id: 'c1', session_id: 'older', title: 'Older', send: true, position: 1 },
  ];
  assert.deepEqual(lastCommitments(sessions[0], sessions, actions).map((a) => a.id), ['a1', 'a2']);
  assert.deepEqual(lastCommitments({ id: 'g1', group_id: 'g', starts_at: '2026-12-08T10:00:00Z' }, sessions, actions), [], 'a group has its own');
});

test('the client\'s commitments: the newest sent summary in the last 3 weeks', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const recaps = [
    { session_id: 's1', starts_at: '2026-12-01T10:00:00Z', sent_at: '2026-12-01T12:00:00Z', actions: [{ id: 'x', title: 'Do it', happened: null }] },
    { session_id: 's0', starts_at: '2026-11-01T10:00:00Z', sent_at: '2026-11-01T12:00:00Z', actions: [{ id: 'y', title: 'Old' }] },
  ];
  assert.deepEqual(latestCommitments(recaps, now).map((a) => a.id), ['x']);
  assert.deepEqual(latestCommitments(recaps, Date.parse('2026-12-30T12:00:00Z')), [], 'older than 3 weeks: none');
});

test('Which session was it?: within a day, not sent, nearest first, named for the client or group', () => {
  const rec = { starts_at: '2026-12-01T10:05:00Z' };
  const sessions = [
    { id: 'near', profile_id: 'sam', starts_at: '2026-12-01T10:00:00Z' },
    { id: 'far', profile_id: 'ann', starts_at: '2026-12-01T16:00:00Z' },
    { id: 'group', group_id: 'g', starts_at: '2026-12-01T09:00:00Z' },
    { id: 'sent', profile_id: 'sam', starts_at: '2026-12-01T10:00:00Z', recap_sent_at: 'x' },
    { id: 'moved', profile_id: 'sam', starts_at: '2026-12-01T10:00:00Z', outcome: 'moved' },
    { id: 'days', profile_id: 'sam', starts_at: '2026-12-04T10:00:00Z' },
  ];
  const out = sessionChoices(rec, sessions, [{ id: 'sam', name: 'Sam' }, { id: 'ann', name: 'Ann' }], [{ id: 'g', name: 'Board team' }]);
  assert.deepEqual(out.map((s) => [s.id, s.name]), [['near', 'Sam'], ['group', 'Board team'], ['far', 'Ann']]);
});

test('Fathom\'s own headings never become stray lines in the summary', () => {
  const md = '## Summary\n### Key Takeaways\n- We talked about the **board**.\n**Next Steps:**\n## Next\n1. Prepare the three questions.';
  assert.equal(plainSummary(md), 'We talked about the board.\nPrepare the three questions.');
});

test('cuts never split an emoji, drop control and direction characters, and a recording id is a whole number', () => {
  const m = readMeeting({ recording_id: 5, action_items: [{ description: `${'a'.repeat(499)}😀z` }], default_summary: { markdown_formatted: `x\u0007y‮z` } });
  assert.equal(m.actions[0].text, `${'a'.repeat(499)}😀`);
  assert.equal(m.summary, 'xyz');
  assert.ok(!/[\ud800-\udfff]/.test(plainSummary(`${'b'.repeat(11999)}😀😀`).slice(-1)) || plainSummary(`${'b'.repeat(11999)}😀😀`).endsWith('😀'));
  assert.equal(JSON.stringify(plainSummary(`${'b'.repeat(11999)}😀😀`)).includes('\\ud83d"'), false);
  for (const bad of [true, [9], '0x1f', '1e3', -4, 1.5]) assert.equal(readMeeting({ recording_id: bad }), null, String(bad));
  assert.equal(readMeeting({ recording_id: '42' }).recordingId, 42);
});

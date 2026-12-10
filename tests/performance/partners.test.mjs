// Health Check partners (fix list 2, part B; migration 075): the server route that makes and sends a partner's link,
// its words for the database's refusals, and the list's lines. The database's own rules are tested by
// supabase/075_health_check_partners_test.sql and _breakit_test.sql, and the whole flow by tests/partner/partner.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partnerRefusal, sendPartnerLink } from '../../api/_routes/partner-health-check.js';
import { partnerStatusLine } from '../../src/pages/coach/partnerLines.js';
import { PARTNER, clientLine, coachTodayLine } from '../../src/content/pageLines/coach.js';
import { needsCount, summaryItems } from '../../src/lib/coach/day.js';

// An invented sign-in token: only its "aal" is read here, never checked as real.
const tokenWith = (aal) => `x.${Buffer.from(JSON.stringify({ aal })).toString('base64url')}.y`;
const made = { token: 'T'.repeat(43), access_code: 'ABCDEF', link_path: `/health-check/${'T'.repeat(43)}`, coach_name: 'Pax' };
const fakeClient = (answer) => { const asked = []; return { asked, rpc: async (name, args) => { asked.push([name, args]); return answer; } }; };
const ok = { label: 'Harbour Rowing', email: 'Sam@Example.invalid', firstName: 'Sam' };

test('a partner\'s link is made as the partner, through 075, with the words tidied; its link and code come back once', async () => {
  const client = fakeClient({ data: made, error: null });
  const out = await sendPartnerLink({ env: {}, origin: 'https://portal.example', token: tokenWith('aal2'), body: { ...ok, label: '  Harbour\n Rowing ' }, client });
  assert.deepEqual(client.asked, [['partner_hc_create', { p_label: 'Harbour Rowing', p_email: 'sam@example.invalid' }]]);
  assert.deepEqual(out, { status: 200, body: { ok: true, link: `https://portal.example${made.link_path}`, code: 'ABCDEF', emailed: false } });
});

test('only the live site emails it, from the partner by first name, through the one template', async () => {
  const sent = [];
  const send = async (_env, m) => { sent.push(m); return 'sent'; };
  const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' };
  const out = await sendPartnerLink({ env, origin: 'https://portal.example', token: tokenWith('aal2'), body: ok, client: fakeClient({ data: made, error: null }), send });
  assert.equal(out.body.emailed, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'sam@example.invalid');
  assert.equal(sent[0].subject, 'Your Strategic Alignment Health Check from Pax');
  assert.match(sent[0].text, /ABCDEF/);
  const preview = await sendPartnerLink({ env: { ...env, VERCEL_ENV: 'preview' }, origin: 'https://p.example', token: tokenWith('aal2'), body: ok, client: fakeClient({ data: made, error: null }), send });
  assert.equal(preview.body.emailed, false, 'never from a preview');
  assert.equal(sent.length, 1);
});

test('refused without the code, and before asking the database for a missing name or a wrong email', async () => {
  const client = fakeClient({ data: made, error: null });
  assert.equal((await sendPartnerLink({ env: {}, origin: 'o', token: tokenWith('aal1'), body: ok, client })).status, 403);
  assert.equal((await sendPartnerLink({ env: {}, origin: 'o', token: tokenWith('aal2'), body: { ...ok, label: ' ' }, client })).body.message, 'Type the organisation’s name to carry on.');
  assert.equal((await sendPartnerLink({ env: {}, origin: 'o', token: tokenWith('aal2'), body: { ...ok, email: 'nope' }, client })).status, 400);
  assert.equal(client.asked.length, 0);
});

test('the database\'s refusals in the portal\'s words, never its own', async () => {
  assert.deepEqual(partnerRefusal({ code: '42501', message: 'x' }), { status: 403, message: 'Only a Health Check partner can send these.' });
  assert.equal(partnerRefusal({ code: 'CC429' }).status, 429);
  assert.equal(partnerRefusal({ code: '22023', message: 'Type their email to carry on.' }).message, 'Type their email to carry on.');
  assert.equal(partnerRefusal({ code: 'XX000', message: 'relation does not exist' }).message, 'That didn’t work. Try again in a moment.');
  const out = await sendPartnerLink({ env: {}, origin: 'o', token: tokenWith('aal2'), body: ok, client: fakeClient({ data: null, error: { code: '42501' } }) });
  assert.deepEqual(out, { status: 403, body: { message: 'Only a Health Check partner can send these.' } });
});

test('the list says how far each link has got, in a sentence', () => {
  const today = new Date().toISOString();
  // NEXT.md 9 Dec 20:22, answer 8: "Sent today, not started yet. Works until …" (replacing C5-10's "Link made today").
  // B244 (cycle 28): an unstarted link also says how long it works ("Works until …", 30 days from sending).
  // NEXT.md 10 Dec 00:22, answer 5: a copied link wasn't sent: "Link copied …"; an emailed one keeps "Sent …".
  assert.match(partnerStatusLine({ status: 'invited', created_at: today }), /^Link copied today, not started yet\. Works until .+\.$/);
  assert.match(partnerStatusLine({ status: 'invited', created_at: today, emailed_at: null }), /^Link copied today, not started yet\. Works until /);
  assert.match(partnerStatusLine({ status: 'invited', created_at: today, emailed_at: today }), /^Sent today, not started yet\. Works until /);
  assert.equal(partnerStatusLine({ status: 'in_progress' }), 'Started, not finished yet.');
  assert.equal(partnerStatusLine({ status: 'complete', completed_at: today, shared: true }), 'Finished today.');
  assert.equal(partnerStatusLine({ status: 'complete', completed_at: today, shared: false }), 'Finished today, kept to themselves.');
  assert.equal(partnerStatusLine({ disabled: true }), 'This link is switched off.');
  assert.equal(PARTNER.sentLine(''), 'We’ve emailed them their link and access code.');
});

test('fix list 2: the client page\'s line and Today\'s headline', () => {
  assert.equal(clientLine({ first: 'Nadia', role: 'Chief people officer', city: 'Manchester' }), 'Nadia is Chief people officer, based in Manchester.');
  assert.equal(clientLine({ first: 'Nadia', role: 'Chief people officer' }), 'Nadia is Chief people officer.');
  assert.equal(clientLine({ first: '', city: 'Manchester' }), 'They’re based in Manchester.');
  assert.equal(clientLine({ first: 'Nadia' }), null);
  assert.equal(clientLine({ first: 'Nadia', role: 'Chief people officer.', city: 'Manchester.' }), 'Nadia is Chief people officer, based in Manchester.');
  // Today counts what needs the coach from Needs you and Who needs attention together.
  assert.equal(coachTodayLine({ sessions: 1, needs: 0 + 4 }), 'One coaching session and four things that need you.');
});

test('fix list 2 (j; the UI tester): Today counts each thing once, every waiting recap included', () => {
  const now = new Date('2026-12-01T17:00:00Z');
  const r = needsCount({
    needsItems: [{ kind: 'renew', data: { agreementId: 'a1' } }, { kind: 'hours', data: { agreementId: 'a2' } }],
    attention: [{ key: 'l:p1', profileId: 'p1' }, { key: 'c:p2', profileId: 'p2' }, { key: 'r:s9', profileId: 'p3' }, { key: 'o:i1', profileId: null }],
    agreements: [{ id: 'a1', profile_id: 'p1' }, { id: 'a2', profile_id: 'p2' }],
    sessions: [{ id: 's9', outcome: 'held', starts_at: '2026-11-20T10:00:00Z', minutes: 60 }, { id: 's8', outcome: 'held', group_id: 'g', starts_at: '2026-11-26T10:00:00Z', minutes: 60 }],
    older: { nudges: 2 },
    now,
  });
  // Follow-up 10, item 1: the waiting summaries on the device are Needs you rows (summaryItems), so Who needs attention
  // drops r:s9 and lists no summary rows of its own; only the two older than the device's copy stay, as one row.
  assert.deepEqual(r.rows.map((x) => x.key), ['o:i1', 'n:older'], 'a renewal and a block of hours in Needs you aren\'t offered again');
  assert.equal(r.count, 2 + 2);
  assert.equal(r.rows.find((x) => x.key === 'n:older').line, '2 older summaries haven’t been sent yet.');
});

test('fix list 3 (q) and follow-up 10: each waiting summary is one Needs you row, never also in Who needs attention', () => {
  const now = new Date('2026-12-02T11:00:00Z');
  const clients = [{ id: 'p1', name: 'Harriet Cole' }, { id: 'p2', name: 'Ellis Grant' }];
  const groups = [{ id: 'g1', name: 'Kestrel leadership team' }];
  const sessions = [
    // Harriet: two summaries waiting, each its own Needs you row.
    { id: 'h1', profile_id: 'p1', outcome: 'held', starts_at: '2026-11-27T10:00:00Z', minutes: 60, recap: 'x' },
    { id: 'h2', profile_id: 'p1', outcome: 'held', starts_at: '2026-11-30T10:00:00Z', minutes: 60, recap: 'y' },
    // The group's.
    { id: 'g', group_id: 'g1', outcome: 'held', starts_at: '2026-11-28T10:00:00Z', minutes: 60, recap: 'z' },
    // Sent: never counted.
    { id: 'sent', profile_id: 'p2', outcome: 'held', starts_at: '2026-11-25T10:00:00Z', minutes: 60, recap: 'w', recap_sent_at: '2026-11-25T12:00:00Z' },
  ];
  const attention = [
    { key: 'r:h1', profileId: 'p1', name: 'Harriet Cole' },
    { key: 'o:inv', profileId: 'p2', name: 'Ellis Grant' },
  ];
  const needsItems = [{ kind: 'reminder', key: 'k1', data: {} }];
  const r = needsCount({ needsItems, attention, sessions, now, todayKey: '2026-12-02', clients, groups });
  const listed = needsItems.length + r.rows.length;
  assert.equal(r.count, listed, 'the number is the items listed');
  // Follow-up 10, item 1: every waiting summary is a Needs you row, oldest first, and Who needs attention holds none.
  assert.deepEqual(r.rows.map((x) => x.key), ['o:inv'], 'no summary rows in Who needs attention');
  const items = summaryItems({ sessions, clients, groups, now, todayKey: '2026-12-02' });
  assert.deepEqual(items.map((i) => i.title), ['Harriet’s summary from Fri 27 Nov', 'The summary for Kestrel leadership team from Sat 28 Nov', 'Harriet’s summary from Mon 30 Nov']);
  assert.deepEqual(items.map((i) => i.data.to), ['/coach/sessions/h1', '/coach/sessions/g', '/coach/sessions/h2']);
  assert.ok(items.every((i) => i.kind === 'summary' && i.line === 'It hasn’t been sent yet.'));
  assert.deepEqual(summaryItems({ sessions: [sessions[3]], clients, groups, now, todayKey: '2026-12-02' }), [], 'a sent summary is never listed');
});

// Follow-up 14, item 5 (Tim, 7 Dec): the owner and the associates send the Health Check from Guests' Send a tool.
test('a coach\'s Health Check link is made as the coach, through 094\'s coach_hc_create; the answer is the same', async () => {
  const client = fakeClient({ data: { ...made, coach_name: 'Tim' }, error: null });
  const out = await sendPartnerLink({ env: {}, origin: 'https://portal.example', token: tokenWith('aal2'), body: { ...ok, as: 'coach' }, client });
  assert.deepEqual(client.asked, [['coach_hc_create', { p_label: 'Harbour Rowing', p_email: 'sam@example.invalid' }]]);
  assert.deepEqual(out, { status: 200, body: { ok: true, link: `https://portal.example${made.link_path}`, code: 'ABCDEF', emailed: false } });
  assert.equal((await sendPartnerLink({ env: {}, origin: 'o', token: tokenWith('aal1'), body: { ...ok, as: 'coach' }, client })).status, 403, 'the code is still needed');
});

test('on the live site a coach\'s Health Check email replies to the email their clients see; a partner\'s has no Reply-To', async () => {
  const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' };
  const sent = [];
  const send = async (_env, m) => { sent.push(m); return 'sent'; };
  await sendPartnerLink({ env, origin: 'https://portal.example', token: tokenWith('aal2'), body: { ...ok, as: 'coach' }, client: fakeClient({ data: { ...made, reply_to: 'tim@example.invalid' }, error: null }), send });
  await sendPartnerLink({ env, origin: 'https://portal.example', token: tokenWith('aal2'), body: ok, client: fakeClient({ data: { ...made, reply_to: 'tim@example.invalid' }, error: null }), send });
  assert.deepEqual(sent.map((m) => m.replyTo || null), ['tim@example.invalid', null]);
});

test('a coach\'s refusals: not a coach, and the database before 094', () => {
  assert.deepEqual(partnerRefusal({ code: '42501' }, { asCoach: true }), { status: 403, message: 'Only a coach can send these.' });
  assert.equal(partnerRefusal({ code: 'PGRST202' }, { asCoach: true }).status, 503);
  assert.equal(partnerRefusal({ code: 'PGRST202' }).status, 502, 'a partner\'s answer is unchanged');
});

test('C5-10 (132): once the email went, the server marks the link emailed as the one who made it; not before, not on a preview', async () => {
  const send = async () => 'sent';
  const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' };
  const live = fakeClient({ data: made, error: null });
  await sendPartnerLink({ env, origin: 'https://portal.example', token: tokenWith('aal2'), body: ok, client: live, send });
  assert.deepEqual(live.asked.map(([n]) => n), ['partner_hc_create', 'hc_link_emailed']);
  assert.deepEqual(live.asked[1][1], { p_token: made.token });
  const failed = fakeClient({ data: made, error: null });
  await sendPartnerLink({ env, origin: 'https://portal.example', token: tokenWith('aal2'), body: ok, client: failed, send: async () => 'failed' });
  assert.deepEqual(failed.asked.map(([n]) => n), ['partner_hc_create'], 'an email that didn\'t go is never marked');
  const preview = fakeClient({ data: made, error: null });
  await sendPartnerLink({ env: { ...env, VERCEL_ENV: 'preview' }, origin: 'https://p.example', token: tokenWith('aal2'), body: ok, client: preview, send });
  assert.deepEqual(preview.asked.map(([n]) => n), ['partner_hc_create']);
  // Before 132 the mark is refused: the link is still made and its answer unchanged.
  const before = { asked: [], rpc: async (name) => { before.asked.push(name); return name === 'hc_link_emailed' ? { data: null, error: { code: 'PGRST202' } } : { data: made, error: null }; } };
  const out = await sendPartnerLink({ env, origin: 'https://portal.example', token: tokenWith('aal2'), body: ok, client: before, send });
  assert.equal(out.status, 200);
  assert.equal(out.body.emailed, true);
});

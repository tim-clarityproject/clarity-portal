// Health Check partners (fix list 2, part B; migration 075): the server route that makes and sends a partner's link,
// its words for the database's refusals, and the list's lines. The database's own rules are tested by
// supabase/075_health_check_partners_test.sql and _breakit_test.sql, and the whole flow by tests/partner/partner.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partnerRefusal, sendPartnerLink } from '../../api/_routes/partner-health-check.js';
import { partnerStatusLine } from '../../src/pages/coach/partnerLines.js';
import { PARTNER, clientLine, coachTodayLine } from '../../src/content/pageLines/coach.js';
import { needsCount } from '../../src/lib/coach/day.js';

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
  assert.equal(partnerStatusLine({ status: 'invited', created_at: today }), 'Sent today, not started yet.');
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
  assert.deepEqual(r.rows.map((x) => x.key), ['r:s9', 'o:i1'], 'a renewal and a block of hours in Needs you aren\'t offered again');
  assert.equal(r.count, 2 + 2 + 1 + 2, 'two drafted, two rows, the group\'s recap and two older ones');
});

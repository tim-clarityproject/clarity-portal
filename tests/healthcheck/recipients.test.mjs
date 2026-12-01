// Health Check 4, part 2: only the coach who sent the link sees the answers.
// Runs the real email handler with the database and the email provider
// stood in for (fetch is replaced), so nothing is ever sent, and checks who
// each email would go to. Every address here is an invented placeholder, and
// a failure names people by role, never by address.
// Run with npm run test:healthcheck.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../../api/_routes/alignment-email.js';
import { completionRecipients, finishedEmail, ownerList } from '../../api/_alignmentEmails.js';

const OWNER = 'owner@example.invalid';
const PARTNER = 'partner@example.invalid';
const COACH = 'second-coach@example.invalid';
const GUEST = 'guest@example.invalid';
const WHO = { [OWNER]: 'the owner', [PARTNER]: 'the owner list\'s second address', [COACH]: 'the second coach', [GUEST]: 'the guest' };
const who = (to) => to.map((a) => WHO[a] || 'someone else');

const ANSWERS = {
  objective: 'Double recurring revenue by the end of 2027.',
  csfs: [{ id: 'f1', text: 'Win enterprise customers', level: 3 }],
  projects: [{ id: 'p1', text: 'Enterprise sales team', started: '2026-02', due: '2026-12' }],
  ratings: { owner: { p1: { contrib: { f1: 3 }, progress: 2, resource: 4 } } },
};

const ENV = {
  SUPABASE_URL: 'https://database.example.invalid',
  SUPABASE_ANON_KEY: 'anon-key-placeholder',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key-placeholder',
  RESEND_API_KEY: 'resend-key-placeholder',
  ALIGNMENT_EMAIL_FROM: 'sender@example.invalid',
  ALIGNMENT_NOTIFY_TO: `${OWNER}, ${PARTNER}`,
  // Only the live site sends (maySend); every send here is stood in for.
  VERCEL_ENV: 'production',
};

let saved;
let realFetch;
let calls;
beforeEach(() => {
  saved = {};
  for (const k of [...Object.keys(ENV), 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) saved[k] = process.env[k];
  delete process.env.VITE_SUPABASE_URL;
  delete process.env.VITE_SUPABASE_ANON_KEY;
  Object.assign(process.env, ENV);
  realFetch = globalThis.fetch;
  calls = [];
});
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

// The database and Resend, stood in for. Anything else is refused.
let newCodeAnswer = null;
function standIn({ hasCoach, coachEmail, sendFails = () => false, check: checkAnswer = null, newCode = null, recipients = null }) {
  newCodeAnswer = newCode;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    const u = String(url);
    calls.push({ url: u, key: init.headers.apikey || init.headers.Authorization, body });
    const ok = (json) => ({ ok: true, json: async () => json });
    if (u === `${ENV.SUPABASE_URL}/rest/v1/rpc/alignment_email_check`) {
      if (checkAnswer) return ok(checkAnswer);
      const check = {
        ok: true, client_label: 'Northfield Logistics', respondent_email: GUEST, status: 'complete',
        completed_at: '2026-10-29T09:30:00', data: ANSWERS,
      };
      if (hasCoach !== undefined) check.has_coach = hasCoach; // undefined: 036 not run yet
      return ok(check);
    }
    if (u === `${ENV.SUPABASE_URL}/rest/v1/rpc/alignment_recipients`) return ok(recipients ?? { ok: true, coach_email: coachEmail ?? null });
    if (u === `${ENV.SUPABASE_URL}/rest/v1/rpc/alignment_email_failed`) return ok({ ok: true });
    if (u === `${ENV.SUPABASE_URL}/rest/v1/rpc/alignment_new_code_to_send`) {
      return ok(newCodeAnswer ?? { ok: true, respondent_email: GUEST, client_label: 'Northfield Logistics', code: 'K7MPQ2' });
    }
    if (u === 'https://api.resend.com/emails') return sendFails(body) ? { ok: false, json: async () => ({}) } : ok({ id: 'not-sent' });
    throw new Error('the test reached outside the stand-ins');
  };
}

async function finish() {
  const res = { statusCode: 0, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({
    method: 'POST',
    headers: { host: 'preview.example.invalid' },
    body: { token: 'test-token-not-real', email: GUEST, code: 'ABCDEF', kind: 'complete' },
  }, res);
  const sent = calls.filter((c) => c.url === 'https://api.resend.com/emails').map((c) => c.body);
  return { res, sent, answers: sent.find((m) => m.subject.includes('finished their Health Check')), notice: sent.find((m) => m.subject.includes('finished a Health Check')) };
}

const holdsAnswers = (m) => [ANSWERS.objective, 'Enterprise sales team', 'Win enterprise customers', 'Questions to start with', 'At a glance', GUEST, 'test-token-not-real']
  .some((words) => m.html.includes(words) || m.text.includes(words));

test('a second coach\'s link: the answers go only to that coach, the owner list gets the notice', async () => {
  standIn({ hasCoach: true, coachEmail: COACH });
  const { res, sent, answers, notice } = await finish();
  assert.equal(res.statusCode, 200);
  assert.equal(sent.length, 2, 'two emails would be sent');
  assert.deepEqual(who(answers.to), ['the second coach']);
  assert.ok(holdsAnswers(answers), 'the coach\'s email holds the answers');
  assert.deepEqual(who(notice.to), ['the owner', 'the owner list\'s second address']);
  assert.equal(holdsAnswers(notice), false, 'the owner\'s notice holds no answers, no respondent and no link');
  assert.equal(notice.subject, 'Northfield Logistics finished a Health Check');
  assert.ok(notice.text.includes('Northfield Logistics finished a Health Check.'));
  assert.ok(notice.text.includes('They finished on Thu 29 Oct 2026.'));
  assert.ok(notice.attachments.every((a) => a.content_type === 'image/png' && a.disposition === 'inline'), 'no PDF, only the logo');
  // the coach's address was asked for with the server's key, never the public one
  const asked = calls.find((c) => c.url.endsWith('/alignment_recipients'));
  assert.equal(asked.key, ENV.SUPABASE_SERVICE_ROLE_KEY);
  assert.deepEqual(asked.body, { p_token: 'test-token-not-real' });
  assert.equal(calls.find((c) => c.url.endsWith('/alignment_email_check')).key, ENV.SUPABASE_ANON_KEY);
});

test('a switched-off partner\'s started guest finishes: the answers go to the partner, and the owner hears nothing (076)', async () => {
  standIn({ hasCoach: true, recipients: { ok: true, coach_email: COACH, partner_owned: true, partner_off: true } });
  const { res, sent, answers, notice } = await finish();
  assert.equal(res.statusCode, 200);
  assert.equal(sent.length, 1, 'one email, to the partner');
  assert.deepEqual(who(answers.to), ['the second coach']);
  assert.ok(holdsAnswers(answers));
  assert.equal(notice, undefined, 'no notice to the owner list');
});

test('the coach reads the finished time on their own clock, the owner the day on theirs (the Friday pack, part 1)', async () => {
  // Finished 29 Oct 2026 at 09:30 UTC: 05:30 in New York; still 28 Oct in Honolulu.
  standIn({ hasCoach: true, recipients: { ok: true, coach_email: COACH, coach_zone: 'America/New_York', owner_zone: 'Pacific/Honolulu' } });
  const { answers, notice } = await finish();
  assert.ok(answers.text.includes('5:30 am New York time'), 'the coach\'s own clock');
  assert.ok(!answers.text.includes('UK time'));
  assert.ok(notice.text.includes('They finished on Wed 28 Oct 2026.'), 'the owner\'s own day');
  // No zone set, or one that isn't a place name: UK time, as before.
  calls = [];
  standIn({ hasCoach: true, recipients: { ok: true, coach_email: COACH, coach_zone: '-05:00', owner_zone: null } });
  const again = await finish();
  assert.ok(again.answers.text.includes('09:30 UK time'));
  assert.ok(again.notice.text.includes('They finished on Thu 29 Oct 2026.'));
});

test('a partner who is still on: the owner list still gets only the notice, as 075 had it', async () => {
  standIn({ hasCoach: true, recipients: { ok: true, coach_email: COACH, partner_owned: true, partner_off: false } });
  const { sent, answers, notice } = await finish();
  assert.equal(sent.length, 2);
  assert.deepEqual(who(answers.to), ['the second coach']);
  assert.equal(holdsAnswers(notice), false);
});

test('an older or gone partner\'s link whose recipients don\'t answer: nothing is sent, and it can be tried again (076)', async () => {
  standIn({ hasCoach: false });
  const realFetch2 = globalThis.fetch;
  globalThis.fetch = async (url, init) => (String(url).endsWith('/rpc/alignment_recipients') ? { ok: false, status: 500, json: async () => ({}) } : realFetch2(url, init));
  const { res, sent } = await finish();
  assert.equal(sent.length, 0, 'never the owner list on a guess');
  assert.equal(res.statusCode, 502);
  assert.ok(calls.some((c) => c.url.endsWith('/alignment_email_failed')), 'marked so it is tried again');
});

test('a partner\'s link whose partner has gone: nothing goes to anyone, the owner included (076)', async () => {
  standIn({ hasCoach: false, recipients: { ok: true, coach_email: null, partner_owned: true, partner_off: true } });
  const { res, sent } = await finish();
  assert.equal(res.statusCode, 200);
  assert.equal(sent.length, 0);
});

test('the owner\'s own link: the answers go to the owner only, the rest of the owner list gets the notice', async () => {
  standIn({ hasCoach: true, coachEmail: 'Owner@Example.invalid' });
  const { answers, notice } = await finish();
  assert.deepEqual(answers.to, ['Owner@Example.invalid']);
  assert.deepEqual(who(notice.to), ['the owner list\'s second address']);
  assert.equal(holdsAnswers(notice), false);
});

test('an older link with no coach recorded: the answers go to the owner list, as before', async () => {
  for (const hasCoach of [false, undefined]) { // undefined: before 036 is run
    calls = [];
    standIn({ hasCoach });
    const { res, sent, answers } = await finish();
    assert.equal(res.statusCode, 200);
    assert.equal(sent.length, 1);
    assert.deepEqual(who(answers.to), ['the owner', 'the owner list\'s second address']);
    assert.ok(holdsAnswers(answers));
    // 075 asks once, with the server's key, only to learn whether it was a partner's link (it isn't here).
    const asked = calls.filter((c) => c.url.endsWith('/alignment_recipients'));
    assert.ok(asked.length <= 1 && asked.every((c) => c.key === ENV.SUPABASE_SERVICE_ROLE_KEY), 'asked at most once, as the server');
  }
});

test('a coach\'s link whose coach can\'t be found sends nothing, and can be tried again', async () => {
  standIn({ hasCoach: true, coachEmail: null });
  const { res, sent } = await finish();
  assert.equal(res.statusCode, 502);
  assert.equal(sent.length, 0, 'the answers never go to anyone else');
  assert.ok(calls.some((c) => c.url.endsWith('/alignment_email_failed')), 'the send is undone so it can be tried again');

  calls = [];
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  standIn({ hasCoach: true, coachEmail: COACH });
  const second = await finish();
  assert.equal(second.res.statusCode, 502, 'without the server\'s key, nothing is sent');
  assert.equal(second.sent.length, 0);
});

test('if the coach\'s email doesn\'t go, the owner gets no notice and it can be tried again', async () => {
  standIn({ hasCoach: true, coachEmail: COACH, sendFails: (m) => m.subject.includes('finished their Health Check') });
  const { res, sent } = await finish();
  assert.equal(res.statusCode, 502);
  assert.equal(sent.filter((m) => m.subject.includes('finished a Health Check')).length, 0);
  assert.ok(calls.some((c) => c.url.endsWith('/alignment_email_failed')));
});

test('if only the owner\'s notice doesn\'t go, the coach\'s email still counts as sent', async () => {
  standIn({ hasCoach: true, coachEmail: COACH, sendFails: (m) => m.subject.includes('finished a Health Check') });
  const { res } = await finish();
  assert.equal(res.statusCode, 200);
  assert.equal(calls.some((c) => c.url.endsWith('/alignment_email_failed')), false);
});

test('the recipient rules on their own', () => {
  assert.deepEqual(ownerList(' a@example.invalid, ,b@example.invalid '), ['a@example.invalid', 'b@example.invalid']);
  assert.deepEqual(completionRecipients({ coachEmail: null, owners: [OWNER] }), { answersTo: [OWNER], noticeTo: [] });
  assert.deepEqual(completionRecipients({ coachEmail: ' ', owners: [OWNER] }), { answersTo: [OWNER], noticeTo: [] });
  assert.deepEqual(completionRecipients({ coachEmail: COACH, owners: [] }), { answersTo: [COACH], noticeTo: [] });
  const m = finishedEmail({ clientLabel: 'A & B\nLtd', dateText: '29 October 2026' });
  assert.equal(m.subject, 'A & B Ltd finished a Health Check');
  assert.ok(m.html.includes('A &amp; B Ltd'));
});

// ---------------------------------------------------------------- the break-it pass (10 Nov)
// The handler run directly with any headers and body; the database and Resend are still stood in for.
async function post({ headers = { host: 'preview.example.invalid' }, body }) {
  const res = { statusCode: 0, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ method: 'POST', headers, body }, res);
  return { res, sent: calls.filter((c) => c.url === 'https://api.resend.com/emails').map((c) => c.body) };
}
const ASK = { token: 'test-token-not-real', email: GUEST, code: 'Zq7#Kp', kind: 'link' };

test('the request’s host never becomes the link: a forged or odd host gets the live address (allow-list, 11 Nov)', async () => {
  const LIVE = 'https://portal.theclarityproject.co.uk/health-check/test-token-not-real';
  for (const host of ['evil.example', 'preview.example.invalid', 'portal.example.invalid@other.example', 'with space.example', '"><script>alert(1)</script>', 'javascript:alert(1)//', 'other.example\r\nX: y', '', 'a.example.invalid, b.example.invalid', 'portal.theclarityproject.co.uk.evil.example']) {
    for (const headers of [{ host }, { 'x-forwarded-host': host, host: 'portal.theclarityproject.co.uk' }]) {
      calls = [];
      standIn({ hasCoach: true, coachEmail: COACH });
      const { res, sent } = await post({ headers, body: ASK });
      assert.equal(res.statusCode, 200, host);
      assert.equal(sent.length, 1, host);
      // every link that is sent is the live address, ending in the Health Check's own path
      assert.deepEqual([...sent[0].html.matchAll(/<a[^>]*href="([^"]*)"/g)].map((m) => m[1]), [LIVE], host);
      assert.ok(sent[0].text.includes(LIVE) && !/evil\.example|example\.invalid\/health-check|other\.example/.test(sent[0].html + sent[0].text), host);
    }
  }
  // The portal's own address is kept as it is.
  calls = [];
  standIn({ hasCoach: true, coachEmail: COACH });
  const { sent } = await post({ headers: { host: 'portal.theclarityproject.co.uk' }, body: ASK });
  assert.deepEqual([...sent[0].html.matchAll(/<a[^>]*href="([^"]*)"/g)].map((m) => m[1]), [LIVE]);
});

test('a request that is not the right shape is refused before the database is asked, and no reply or log ever holds the address, the code or the link', async () => {
  const logged = [];
  const real = {};
  for (const k of ['log', 'error', 'warn', 'info', 'debug']) { real[k] = console[k]; console[k] = (...a) => logged.push(a.map(String).join(' ')); }
  const replies = [];
  try {
    for (const body of [undefined, null, 'x', [], [ASK], 5, {}, { ...ASK, token: undefined }, { ...ASK, token: 12345678 }, { ...ASK, token: ['a'.repeat(10)] }, { ...ASK, token: 'short' }, { ...ASK, token: 'x'.repeat(100000) }, { ...ASK, email: 'x'.repeat(100000) }, { ...ASK, email: 5 }, { ...ASK, code: ['1'] }, { ...ASK, code: '1'.repeat(13) }, { ...ASK, kind: 'owner' }, { ...ASK, kind: '__proto__' }, { ...ASK, kind: ['link'] }]) {
      calls = [];
      standIn({ hasCoach: true, coachEmail: COACH });
      const { res } = await post({ body });
      assert.deepEqual([res.statusCode, res.body], [400, { ok: false, error: 'invalid' }]);
      assert.equal(calls.length, 0, 'nothing was asked or sent');
      replies.push(JSON.stringify(res.body));
    }
    // sends that go, a send that doesn't, and a coach who can't be found
    for (const [kind, options] of [['link', {}], ['complete', {}], ['complete', { sendFails: () => true }], ['complete', { coachEmail: null }]]) {
      calls = [];
      standIn({ hasCoach: true, coachEmail: COACH, ...options });
      const { res, sent } = await post({ body: { ...ASK, kind } });
      replies.push(JSON.stringify(res.body));
      const note = sent.find((m) => m.subject.includes('finished a Health Check'));
      if (note) for (const secret of [ASK.code, GUEST, ASK.token, 'Access code']) assert.ok(!`${note.subject} ${note.html} ${note.text}`.includes(secret), 'the owner\'s note holds no code, address or link');
      const answers = sent.find((m) => m.subject.includes('finished their Health Check'));
      if (answers) assert.ok(!`${answers.subject} ${answers.html} ${answers.text}`.includes(ASK.code) && !answers.text.includes('Access code'), 'the coach\'s email never has the code (follow-up 1)');
    }
  } finally {
    for (const k of Object.keys(real)) console[k] = real[k];
  }
  assert.deepEqual(logged, [], 'nothing is logged');
  for (const secret of [ASK.code, GUEST, ASK.token]) assert.ok(!replies.join(' ').includes(secret));
});

test('a Health Check with no organisation, no address or no answers still makes an email with no markup of its own', async () => {
  const realStandIn = globalThis.fetch;
  for (const change of [{ client_label: null }, { respondent_email: null }, { data: null }, { data: {} }, { data: { objective: '<b>x</b>', projects: 'x', csfs: 5, ratings: 'y' } }]) {
    calls = [];
    standIn({ hasCoach: true, coachEmail: COACH });
    const inner = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const r = await inner(url, init);
      if (!String(url).endsWith('/alignment_email_check')) return r;
      const check = await r.json();
      return { ok: true, json: async () => ({ ...check, ...change }) };
    };
    const { res, sent } = await post({ body: { ...ASK, kind: 'complete' } });
    assert.equal(res.statusCode, 200, JSON.stringify(change));
    for (const m of sent) {
      assert.ok(!/[\r\n]/.test(m.subject));
      assert.ok(!m.html.includes('<b>x</b>') && !/undefined|null|NaN|\[object/.test(m.text), JSON.stringify(change));
    }
  }
  globalThis.fetch = realStandIn;
});

test('a guest who chose Only you (044): nothing goes to the coach or the owner list, and nobody is asked who made it', async () => {
  standIn({ hasCoach: true, coachEmail: COACH, check: { ok: false, error: 'private' } });
  const { res, sent } = await finish();
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ok: false, error: 'private' });
  assert.equal(sent.length, 0, 'no email at all');
  assert.equal(calls.some((c) => c.url.endsWith('/alignment_recipients')), false);
  assert.equal(calls.some((c) => c.url.endsWith('/alignment_email_failed')), false, 'nothing to take back: nothing was marked as sent');
});

test('a preview or a developer\'s machine never sends, and never asks the database', async () => {
  for (const env of ['preview', 'development', undefined]) {
    calls = [];
    if (env === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = env;
    standIn({ hasCoach: true, coachEmail: COACH });
    const { res, sent } = await finish();
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { ok: true, sent: false });
    assert.equal(sent.length, 0);
    assert.equal(calls.length, 0, 'not even the database is asked');
  }
});


test('the guest’s new code (045): asked with the server’s key, sent only to the address on the link, never handed back', async () => {
  const ask = async (extra = {}, opts = {}) => {
    calls = [];
    standIn({ hasCoach: true, coachEmail: COACH, ...opts });
    const res = { statusCode: 0, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await handler({ method: 'POST', headers: { host: 'preview.example.invalid' }, body: { token: 'test-token-not-real', email: 'someone-else@example.invalid', code: 'OLDONE', kind: 'code', ...extra } }, res);
    return { res, sent: calls.filter((c) => c.url === 'https://api.resend.com/emails').map((c) => c.body), asked: calls.filter((c) => c.url.includes('/rpc/')) };
  };
  const { res, sent, asked } = await ask();
  assert.deepEqual([res.statusCode, res.body], [200, { ok: true, sent: true }]);
  assert.deepEqual(asked.map((c) => c.url.split('/rpc/')[1]), ['alignment_new_code_to_send'], 'only the new-code function is asked');
  assert.equal(asked[0].key, ENV.SUPABASE_SERVICE_ROLE_KEY, 'with the server’s key');
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, [GUEST], 'to the address the database gives, not the one in the request');
  assert.ok(sent[0].text.includes('Access code: K7MPQ2'));
  assert.ok(!JSON.stringify(res.body).includes('K7MPQ2'), 'the code is never handed back');
  const refused = await ask({}, { newCode: { ok: false, error: 'invalid' } });
  assert.deepEqual([refused.res.statusCode, refused.sent.length], [400, 0]);
  const limited = await ask({}, { newCode: { ok: false, error: 'limit' } });
  assert.deepEqual([limited.res.statusCode, limited.res.body.error, limited.sent.length], [429, 'limit', 0]);
  const failing = await ask({}, { sendFails: () => true });
  assert.deepEqual([failing.res.statusCode, failing.res.body], [502, { ok: false, error: 'failed' }]);
});

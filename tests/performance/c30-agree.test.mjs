// Cycle 30, helper "agree" (NEXT.md 9 Dec 20:22, answers 3 and 10; BUILD-LIST B304, B337, B362, B363).
// B304: an organisation's sent agreement offers Send a reminder now and Copy link (180 keeps the signer's link, as
//       one-click links do; it ends when signed or withdrawn; only the agreement's coach reads it; Copy never ends it).
// B337: organisation invoices and their facts JSON join 087's clean-up, 6 years after the coaching ended (182).
// B362: a team agreement's page lists its people's coaching sessions.
// B363: a Health Check link sent again replies to the sender's "Email clients see".
// Nothing here sends an email: every send is a stand-in that records what would have gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { replyToOf, sendPartnerLink, senderOf } from '../../api/_routes/partner-health-check.js';
import { agreementSessions } from '../../src/lib/agreements/duringAgreement.js';

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const SENDER = '6b1f6c3e-6a43-4d5b-9a51-2f1c7d1e9a01';
const jwtOf = (claims) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y`;
const LIVE = { VERCEL_ENV: 'production', RESEND_API_KEY: 'stood-in', COACH_EMAIL_FROM: 'portal@example.com' };

// ---------------------------------------------------------------- B363
function callerWith({ email = null, refuse = false } = {}) {
  const reads = [];
  const again = { ok: true, token: 'tok123', access_code: 'K7MPQ2', link_path: '/health-check/tok123', email: 'zoe@example.com', label: 'Ōtautahi Rowing', coach_name: 'Rowan' };
  return {
    reads,
    rpc: async (name) => ({ data: name === 'hc_link_send_again' ? again : null, error: null }),
    from: (table) => {
      const q = { filters: [], table };
      const chain = {
        select: () => chain,
        eq: (k, v) => { q.filters.push([k, v]); return chain; },
        maybeSingle: async () => { reads.push(q); if (refuse) throw new Error('refused'); return { data: email == null ? null : { email }, error: null }; },
      };
      return chain;
    },
  };
}

test('B363: a link sent again replies to the sender\'s "Email clients see", read as the sender, their own row only', async () => {
  const sent = [];
  const client = callerWith({ email: 'rowan@ashbykerr.example' });
  const out = await sendPartnerLink({ env: LIVE, origin: 'https://portal.example', token: jwtOf({ sub: SENDER, aal: 'aal2' }), body: { again: 'tok123', as: 'coach' }, client,
    send: async (_env, message) => { sent.push(message); return 'sent'; } });
  assert.equal(out.status, 200);
  assert.equal(out.body.emailed, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'zoe@example.com');
  assert.equal(sent[0].replyTo, 'rowan@ashbykerr.example');
  assert.deepEqual(client.reads[0].filters, [['user_id', SENDER], ['active', true]]);
  assert.equal(client.reads[0].table, 'coaches');
});

test('B363: no Reply-To when the sender has none, is a partner (no coach row to read) or the read fails; never a bad address', async () => {
  for (const c of [callerWith({ email: null }), callerWith({ email: '' }), callerWith({ refuse: true }), callerWith({ email: 'not an address' })]) {
    const sent = [];
    const out = await sendPartnerLink({ env: LIVE, origin: 'https://portal.example', token: jwtOf({ sub: SENDER, aal: 'aal2' }), body: { again: 'tok123' }, client: c,
      send: async (_env, message) => { sent.push(message); return 'sent'; } });
    assert.equal(out.status, 200);
    assert.equal(sent.length, 1);
    assert.ok(!('replyTo' in sent[0]), JSON.stringify(sent[0].replyTo));
  }
  assert.equal(senderOf('nonsense'), null);
  assert.equal(senderOf(jwtOf({ sub: 'not-an-id' })), null);
  assert.equal(await replyToOf(callerWith({ email: 'a@b.example' }), 'nonsense'), null, 'no sign-in, no read');
});

test('B363: off the live site nothing is sent, and nothing is read for a Reply-To', async () => {
  const sent = [];
  const client = callerWith({ email: 'rowan@ashbykerr.example' });
  const out = await sendPartnerLink({ env: {}, origin: 'https://portal.example', token: jwtOf({ sub: SENDER, aal: 'aal2' }), body: { again: 'tok123' }, client, send: async (_e, m) => { sent.push(m); return 'sent'; } });
  assert.equal(out.body.emailed, false);
  assert.equal(sent.length, 0);
  assert.equal(client.reads.length, 0);
});

// ---------------------------------------------------------------- B362
test('B362: a team agreement lists its people\'s coaching sessions from its start, each with its person; a person who left stops counting', () => {
  const agreement = { id: 'ag-team', profile_id: null, organisation_id: 'org-1' };
  const terms = { kind: 'team', startsOn: '2026-09-07', endsOn: '2027-03-06', team: { people: [{ profileId: 'p-1', name: 'Ines Okafor' }, { profileId: 'p-2', name: 'Tom Reyes' }] } };
  const sessions = [
    { id: 's0', profile_id: 'p-1', kind: 'coaching', starts_at: '2026-09-01T09:00:00Z' }, // before the start
    { id: 's1', profile_id: 'p-1', kind: 'coaching', starts_at: '2026-09-14T09:00:00Z' },
    { id: 's2', profile_id: 'p-2', kind: 'coaching', starts_at: '2026-10-02T09:00:00Z' },
    { id: 's3', profile_id: 'p-3', kind: 'coaching', starts_at: '2026-10-03T09:00:00Z' }, // not on the team
    { id: 's4', profile_id: 'p-2', kind: 'discovery', starts_at: '2026-10-05T09:00:00Z' }, // not a coaching session
    { id: 's5', profile_id: 'p-2', kind: 'coaching', starts_at: '2026-11-20T09:00:00Z' }, // after Tom left
  ];
  const left = [{ agreementId: 'ag-team', profileId: 'p-2', on: '2026-11-01' }];
  const got = agreementSessions({ agreement, terms, sessions, zone: 'Europe/London', left });
  assert.deepEqual(got.map((s) => s.id), ['s1', 's2']);
  // A client's own agreement is as before.
  const own = agreementSessions({ agreement: { id: 'a', profile_id: 'p-1' }, terms: { kind: 'sessions', startsOn: '2026-09-07' }, sessions });
  assert.deepEqual(own.map((s) => s.id), ['s1']);
  const page = read('src/pages/coach/agreements/AgreementPage.jsx');
  assert.match(page, /agreementSessions\(\{ agreement: a, terms: t, sessions: p\.sessions, zone, left: /);
  assert.match(page, /teamPersonOf\(s\)/);
  assert.match(page, /a && \(a\.profile_id \|\| isSigned\(v\)\) \? agreementSessions/, 'a team agreement not yet signed holds none');
});

// ---------------------------------------------------------------- B304
const { fakeDb } = await import('./_fakeDb.mjs');
const { agreementsApi, askedFor, SPONSOR_LINK_GONE } = await import('../../api/_routes/coach-agreements.js');
const { RECENT_WORDS } = await import('../../src/lib/reminders/again.js');
const { createHash } = await import('node:crypto');
const hashOf = (t) => createHash('sha256').update(t).digest('hex');
// Harbour Rowing's team agreement (an invented organisation of c01 Rowan's practice), out to its sponsor since Mon 7 Dec.
const RC = { id: 'c0000000-0000-4000-8000-0000000000c1', user_id: 'u1', display_first_name: 'Rowan', full_name: 'Rowan Ashby-Kerr', email: 'rowan@example.com' };
const ORG = { id: 'e0000000-0000-4000-8000-0000000000e1', name: 'Harbour Rowing' };
const SAG = { id: 'a0000000-0000-4000-8000-0000000000a2', coach_id: RC.id, profile_id: null, organisation_id: ORG.id, kind: 'sponsor', status: 'sent', current_version: 1 };
const SV = { id: 'd0000000-0000-4000-8000-0000000000d2', coach_id: RC.id, agreement_id: SAG.id, version: 1, status: 'sent', client_signed_at: null, sponsor_signed_at: null, sent_at: '2026-12-07T10:00:00Z', terms: { kind: 'team', fundedBy: 'Harbour Rowing' } };
const TOKEN = 'c'.repeat(64);
const linkRow = (over = {}) => ({ id: 'f0000000-0000-4000-8000-0000000000f1', coach_id: RC.id, agreement_id: SAG.id, version_id: SV.id, token_hash: hashOf(TOKEN), token: TOKEN,
  sponsor_name: 'Margaret Hale', sponsor_email: 'margaret.hale@example.com', sponsor_role: 'Performance director', expires_at: '2027-01-06T10:00:00Z', ended_at: null, created_at: '2026-12-07T10:00:00Z', ...over });
function sponsorPractice(at, link = linkRow()) {
  const db = fakeDb({ agreements: [{ ...SAG }], agreement_versions: [{ ...SV }], agreement_reminders: [], coaches: [RC], coach_settings: [{ coach_id: RC.id, time_zone: 'Europe/London' }],
    organisations: [ORG], sponsor_sign_links: link ? [link] : [], client_profiles: [] });
  const clock = { value: new Date(at) };
  const sent = [];
  const send = async (_env, m) => { sent.push(m); return 'sent'; };
  const api = agreementsApi({ db, server: db, coach: RC, env: LIVE, now: () => clock.value, send });
  const press = (body = {}) => api.sendReminder(askedFor({ kind: 'send_sign_reminder', versionId: SV.id, reminder: 'sign_3', press: true, ...body }));
  return { db, clock, sent, press };
}

test('B304: Send a reminder now on an organisation\'s agreement emails its sponsor the very link they were sent', async () => {
  const p = sponsorPractice('2026-12-09T21:10:00Z');
  const r = await p.press();
  assert.ok(r.sentAt);
  assert.equal(p.sent.length, 1);
  const m = p.sent[0];
  assert.equal(m.to, 'margaret.hale@example.com');
  assert.equal(m.fromName, 'Rowan Ashby-Kerr'); // B383 (follow-up 14): every agreement email from the coach's full name
  assert.equal(m.replyTo, 'rowan@example.com');
  assert.equal(m.doc.subject, 'Reminder: coaching agreement for Harbour Rowing'); // NEXT.md 10 Dec 00:22 answer 11
  const words = JSON.stringify(m.doc);
  assert.match(words, /Hi Margaret/);
  assert.match(words, /Just a nudge that the agreement for Harbour Rowing’s coaching is waiting for your signature\./);
  assert.ok(words.includes(`https://portal.theclarityproject.co.uk/sign/${TOKEN}`), 'the same link');
  assert.equal(p.db.tables.sponsor_sign_links.length, 1, 'no new link');
  assert.equal(p.db.tables.sponsor_sign_links[0].ended_at, null, 'the emailed link keeps working');
  assert.deepEqual(p.db.tables.agreement_reminders.map((x) => x.kind), ['sign_3']);
  // The one reminder rule: a second press within 24 hours asks first, and sends nothing.
  p.clock.value = new Date('2026-12-09T21:10:12Z');
  await assert.rejects(p.press(), (e) => e.calm && e.message === RECENT_WORDS);
  assert.equal(p.sent.length, 1);
  const again = await p.press({ confirmed: true });
  assert.ok(again.sentAt);
  assert.equal(p.sent.length, 2);
  assert.deepEqual(p.db.tables.agreement_reminders.map((x) => x.kind), ['sign_3'], 'the 7-day one is kept for its day');
});

test('B304: a link sent before 180 (its fingerprint only) is replaced by the reminder\'s, with the same last day; one run out is never reminded', async () => {
  const p = sponsorPractice('2026-12-09T21:10:00Z', linkRow({ token: null }));
  await p.press();
  const links = p.db.tables.sponsor_sign_links;
  assert.equal(links.length, 2);
  const [old, made] = links;
  assert.ok(old.ended_at, 'the old link ends');
  assert.match(made.token, /^[0-9a-f]{64}$/);
  assert.equal(made.token_hash, hashOf(made.token));
  assert.equal(made.expires_at, '2027-01-06T10:00:00Z');
  assert.equal(made.ended_at ?? null, null);
  assert.ok(JSON.stringify(p.sent[0].doc).includes(`/sign/${made.token}`));
  const gone = sponsorPractice('2027-01-07T10:00:00Z');
  await assert.rejects(gone.press(), (e) => e.calm && e.message === SPONSOR_LINK_GONE);
  assert.equal(gone.sent.length, 0);
  const ended = sponsorPractice('2026-12-09T21:10:00Z', linkRow({ ended_at: '2026-12-08T10:00:00Z', token: null }));
  await assert.rejects(ended.press(), (e) => e.calm && e.message === SPONSOR_LINK_GONE);
  const signed = sponsorPractice('2026-12-09T21:10:00Z');
  signed.db.tables.agreement_versions[0].sponsor_signed_at = '2026-12-09T09:00:00Z';
  await assert.rejects(signed.press(), (e) => e.calm && /already signed/.test(e.message));
});

test('B304: a reminder that didn\'t send never ends the sponsor\'s emailed link (a link from before 180)', async () => {
  const p = sponsorPractice('2026-12-09T21:10:00Z', linkRow({ token: null }));
  const db = p.db;
  const api = agreementsApi({ db, server: db, coach: RC, env: LIVE, now: () => p.clock.value, send: async () => 'refused' });
  await assert.rejects(api.sendReminder(askedFor({ kind: 'send_sign_reminder', versionId: SV.id, reminder: 'sign_3', press: true })), (e) => e.calm && /didn’t send/.test(e.message));
  assert.equal(db.tables.sponsor_sign_links.length, 1, 'the new link went again');
  assert.equal(db.tables.sponsor_sign_links[0].ended_at, null, 'the emailed link still works');
});

test('B304: sponsorSend keeps the link it emails (180), and before 180 keeps its fingerprint only, as before', async () => {
  for (const before180 of [false, true]) {
    const db = fakeDb({ agreements: [{ ...SAG }], agreement_versions: [{ ...SV }], coaches: [RC], organisations: [ORG], sponsor_sign_links: [], signatures: [] });
    if (before180) {
      const from = db.from;
      db.from = (table) => {
        const b = from(table);
        if (table !== 'sponsor_sign_links') return b;
        const insert = b.insert.bind(b);
        b.insert = (v) => ('token' in v ? { then: (res) => Promise.resolve({ data: null, error: { code: 'PGRST204', message: 'no column' } }).then(res) } : insert(v));
        return b;
      };
    }
    const sent = [];
    const api = agreementsApi({ db, server: db, coach: RC, env: LIVE, now: () => new Date('2026-12-09T10:00:00Z'), send: async (_e, m) => { sent.push(m); return 'sent'; } });
    await api.sponsorSend(askedFor({ kind: 'sponsor_send', agreementId: SAG.id, versionId: SV.id, sponsor: { name: 'Margaret Hale', email: 'margaret.hale@example.com' } }));
    const row = db.tables.sponsor_sign_links[0];
    const token = JSON.stringify(sent[0].doc).match(/\/sign\/([0-9a-f]{64})/)[1];
    assert.equal(row.token_hash, hashOf(token));
    assert.equal(row.token ?? null, before180 ? null : token);
  }
});

test('B304: the page offers both for an organisation\'s agreement out to sign; Copy reads 180\'s sponsor_link_copy, never making a link', () => {
  const page = read('src/pages/coach/agreements/AgreementPage.jsx');
  assert.match(page, /\(!client && a\.kind === 'sponsor'\)\) \? \(nextSignReminder/);
  assert.match(page, /!client && a\.kind === 'sponsor' && outToSign && \(/);
  assert.match(page, /<CopySignerLink agreementId=\{a\.id\}/);
  const copy = read('src/lib/oneClick/copy.js');
  assert.match(copy, /supabase\.rpc\('sponsor_link_copy', \{ p_agreement: agreementId \}\)/);
  assert.match(copy, /\/sign\/\$\{token\}/);
  const m = read('supabase/migrations/180_agreement_signer_link_kept.sql');
  assert.match(m, /a\.coach_id = v_coach/);
  assert.doesNotMatch(m, /raise (notice|warning|log)/i, 'a token is never logged');
  assert.match(m, /select public\.record_migration\(180, '180_agreement_signer_link_kept'\);\s*$/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 180 \|/);
  assert.match(read('docs/rules/go-live.md'), /180_agreement_signer_link_kept/);
});

// ---------------------------------------------------------------- B337
test('B337: organisation invoices and their facts JSON join the 6-year clean-up (182), and the facts path is the server\'s own', async () => {
  const m = read('supabase/migrations/182_org_invoices_six_years.sql');
  const { orgFactsPath } = await import('../../src/lib/billing/invoicePdfFile.js');
  // The SQL builds the same path the server writes the facts to.
  assert.equal(orgFactsPath('U', 'I'), 'U/finances/invoices/I.json');
  assert.match(m, /c\.user_id::text \|\| '\/finances\/invoices\/' \|\| i\.id::text \|\| '\.json'/);
  assert.match(m, /begin oi := public\.org_invoices_purge_old\(\);/);
  assert.match(m, /and not exists \(select 1 from public\._org_invoice_people\(kp\.invoice_id\)/, 'a team invoice waits for the last of its people');
  assert.match(m, /select public\.record_migration\(182, '182_org_invoices_six_years'\);\s*$/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 182 \|/);
  assert.match(read('docs/rules/go-live.md'), /182_org_invoices_six_years/);
  assert.match(read('supabase/088_complaint_sends_test.sql'), /number = 182\) then '7:0' else '6:0'/);
});

test('B304: the nightly round drafts an organisation\'s signing reminders too (its page promises one), and Send uses the sponsor\'s link', async () => {
  const { agreementsNightly } = await import('../../api/_routes/billing-nightly.js');
  const p = sponsorPractice('2026-12-10T05:00:00Z');
  const out = await agreementsNightly({ server: p.db, now: () => new Date('2026-12-10T05:00:00Z'), fetchRates: async () => [] });
  assert.equal(out.signReminders, 1, 'day 3 after Mon 7 Dec');
  const [drafted] = p.db.tables.agreement_reminders;
  assert.equal(drafted.kind, 'sign_3');
  assert.equal(drafted.version_id, SV.id);
  // Needs you's Send of that drafted reminder
  const api = agreementsApi({ db: p.db, server: p.db, coach: RC, env: LIVE, now: () => new Date('2026-12-10T09:00:00Z'), send: async (_e, m) => { p.sent.push(m); return 'sent'; } });
  const r = await api.sendReminder(askedFor({ kind: 'send_sign_reminder', versionId: SV.id, reminder: 'sign_3' }));
  assert.ok(r.sentAt);
  assert.equal(p.sent[0].to, 'margaret.hale@example.com');
  assert.ok(JSON.stringify(p.sent[0].doc).includes(`/sign/${TOKEN}`));
});

// ---------------------------------------------------------------- B141, B142 (sweep-slice2-cycle7.md)
test('B141: a per-session agreement from an engagement with no price never takes a monthly package\'s fee; with one, its own', async () => {
  const { withCarriedShape } = await import('../../src/lib/agreements/fromEngagement.js');
  const pkg = { kind: 'retainer', currency: 'CAD', coaching: 'Leadership Sounding Board', retainer: { feeMinor: 194000, invoice: 'monthly', sessions: 'Up to 2 a month, 60 minutes each' } };
  const none = withCarriedShape({ ...pkg, carried: { perSession: true, minutes: 60, currency: 'CAD' } });
  assert.equal(none.retainer.feeMinor, null, 'the box starts empty');
  assert.equal(none.retainer.perSession, true);
  const own = withCarriedShape({ ...pkg, carried: { perSession: true, minutes: 60, currency: 'CAD', price: { minor: 78000, currency: 'CAD', per: 'session' } } });
  assert.equal(own.retainer.feeMinor, 78000);
});

test('B142: the Sent page prices a per-session agreement a session, never a month', async () => {
  const { sentFacts } = await import('../../src/lib/coach/money.js');
  const per = sentFacts({ terms: { kind: 'retainer', currency: 'CAD', retainer: { perSession: true, feeMinor: 78000, invoice: 'delivered' } }, fx_rate: 1.74 }, '2026-12-09');
  assert.equal(per.unit, '/session');
  const month = sentFacts({ terms: { kind: 'retainer', currency: 'GBP', retainer: { feeMinor: 75000, invoice: 'monthly' } } }, '2026-12-09');
  assert.equal(month.unit, '/month');
});

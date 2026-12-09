// Stage E (Tim, 30 Nov), helper EB's items: Cancel the early end on the server (Extend refused while an early end is
// kept), the coach's own words on an agreement's Main points, the coach's to-do lists inside To-dos (never the menu),
// an older invoice line's "payment 2 of 3" read as "instalment 2 of 3", the Free plan's price as a word, and the
// recovery codes' Back words. The browser parts are in tests/signin (backnew) and tests/coach.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve as resolvePath } from 'node:path';

const stub = pathToFileURL(resolvePath('tests/coach/supabase-stub.mjs')).href;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(s, c, n) { if (/(^|\\/)supabase(\\.js)?$/.test(s) && String(c.parentURL || '').includes('/src/lib/')) return { url: ${JSON.stringify(stub)}, shortCircuit: true }; return n(s, c); }`)}`);

const { agreementsApi, askedFor } = await import('../../api/_routes/coach-agreements.js');
const { EARLY_END_SET, NO_EARLY_END } = await import('../../src/lib/agreements/endDate.js');
const { blankTerms } = await import('../../src/lib/agreements/terms.js');
const { forCoach, mainPoints } = await import('../../src/lib/agreements/clauses.js');
const { coachFrameMenu } = await import('../../src/lib/coach/navigation.js');
const { invoiceTitle, shownInvoiceLine } = await import('../../src/lib/coach/financeData.js');
const { PLANS } = await import('../../src/lib/levels.js');
const { COACH_AUTH_WORDS } = await import('../../src/lib/signIn/coachAuth.js');
const { ENGAGEMENT_KINDS } = await import('../../src/lib/coach/model.js');
const { fakeDb065 } = await import('./_fakeDb065.mjs');

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COACH = { id: U(1), role: 'owner', active: true, user_id: U(2) };

function world(agreement = {}) {
  const t = { ...blankTerms('sessions'), coachName: 'Dr. Tim Dutton', startsOn: '2026-11-02', endsOn: '2027-07-02', totalMinor: 1800000, settle: 'equal' };
  const sent = [];
  const db = fakeDb065({
    coaches: [{ id: COACH.id, user_id: COACH.user_id, role: 'owner', display_first_name: 'Tim', email: 'tim@example.invalid', active: true }],
    client_profiles: [{ id: U(12), coach_id: COACH.id, name: 'Sam Reid', email: 'sam@example.invalid', time_zone: 'Europe/London', user_id: U(22) }],
    agreements: [{ id: U(30), coach_id: COACH.id, kind: 'coaching', profile_id: U(12), status: 'signed', current_version: 1, agreement_kind: 'sessions', ...agreement }],
    agreement_versions: [{ id: U(31), agreement_id: U(30), coach_id: COACH.id, version: 1, status: 'signed', terms: t, clauses: [], currency: 'GBP', client_signed_at: '2026-11-01T10:00:00Z' }],
  });
  const api = agreementsApi({ db, server: db, coach: COACH, env: {}, send: async (m) => { sent.push(m); return 'sent'; }, now: () => new Date('2026-11-30T12:00:00Z') });
  return { db, api, sent, row: () => db.from('agreements').select('*').eq('id', U(30)).maybeSingle().then((r) => r.data) };
}
const refusal = async (p) => { try { await p; return null; } catch (e) { return e; } };

test('item 16: cancel_early_end is a server ask of its own, with the agreement and nothing else', () => {
  assert.deepEqual(askedFor({ kind: 'cancel_early_end', agreementId: U(30), endsOn: '2027-01-01' }), { kind: 'cancel_early_end', agreementId: U(30) });
  assert.equal(askedFor({ kind: 'cancel_early_end' }), null);
});

test('item 16: Extend is refused while an early end is kept; Cancel the early end clears it, once, and the client is told the end', async () => {
  const w = world({ ending_on: '2027-01-29', ending_by: 'client' });
  const no = await refusal(w.api.extend({ agreementId: U(30), endsOn: '2027-09-03' }));
  assert.equal(no?.status ?? no?.code ?? 409, 409);
  assert.match(String(no?.message || no?.body?.message || ''), new RegExp(EARLY_END_SET.slice(0, 30)));
  assert.equal((await w.row()).ends_on ?? null, null, 'nothing moved');
  const out = await w.api.cancelEarlyEnd({ agreementId: U(30) });
  assert.equal(out.endsOn, '2027-07-02', 'back to the end it had before');
  assert.equal(out.emailed, true);
  const after = await w.row();
  assert.deepEqual([after.ending_on, after.ending_by], [null, null]);
  assert.equal(w.sent.length, 1, 'the client hears the end it runs to now');
  // A second press, another tab: nothing more changes.
  const again = await refusal(w.api.cancelEarlyEnd({ agreementId: U(30) }));
  assert.match(String(again?.message || again?.body?.message || ''), new RegExp(NO_EARLY_END.slice(0, 30)));
  assert.equal(w.sent.length, 1, 'one email only');
  // Extend works again once the early end is gone.
  const ext = await w.api.extend({ agreementId: U(30), endsOn: '2027-09-03' });
  assert.equal(ext.endsOn, '2027-09-03');
});

test('item 16: with no early end, Cancel the early end changes nothing', async () => {
  const w = world();
  const no = await refusal(w.api.cancelEarlyEnd({ agreementId: U(30) }));
  assert.ok(no, 'refused');
  assert.equal(w.sent.length, 0);
});

test('item 4: the coach reads "Investment" and "Coach" on their own pages; the client keeps "Your …"', () => {
  const t = { ...blankTerms('sessions'), coachName: 'Dr. Tim Dutton', coaching: '6-month coaching', totalMinor: 1800000, startsOn: '2026-11-02', endsOn: '2027-05-02' };
  const client = mainPoints(t, { seesMoney: true });
  assert.ok(client.some((r) => r.label === 'Your investment') && client.some((r) => r.label === 'Your coach'));
  const coach = forCoach(client).map((r) => r.label);
  assert.ok(coach.includes('Investment') && coach.includes('Coach') && coach.includes('Coaching'));
  assert.ok(!coach.some((l) => /^Your /.test(l)));
  assert.deepEqual(forCoach(client).map((r) => r.value), client.map((r) => r.value), 'the values never change');
});

test('item 4: Per session, Settled and instalment on the coach side', () => {
  assert.equal(ENGAGEMENT_KINDS.find((k) => k.value === 'pay_as_you_go').label, 'Per session');
  assert.equal(shownInvoiceLine('Leadership Partnership, 12 months, payment 3 of 12'), 'Leadership Partnership, 12 months, instalment 3 of 12');
  assert.equal(invoiceTitle({ lines: [{ description: '6-month coaching, payment 2 of 3' }] }), '6-month coaching, instalment 2 of 3');
  assert.equal(invoiceTitle({ lines: [{ description: '6-month coaching, instalment 2 of 6' }] }), '6-month coaching, instalment 2 of 6');
  assert.equal(invoiceTitle({ lines: [] }), 'Invoice');
});

test('your calls: the coach’s own to-do lists sit inside To-dos, never in the menu, and To-dos stays current on them', () => {
  const menu = coachFrameMenu({ isOwner: true, pathname: '/coach/todos/lists/abc', lists: [{ id: 'abc', name: 'Kestrel renewal' }] });
  const names = menu.groups.flat().map((r) => r.name);
  assert.deepEqual(menu.groups[0].map((r) => r.name), ['Today', 'Calendar', 'To-dos', 'Needs you']);
  assert.ok(!names.includes('Kestrel renewal'));
  assert.equal(menu.groups[0].find((r) => r.key === 'todos').current, true);
});

test('older problems: the Free plan’s price is the word Free, never £0', () => {
  assert.equal(PLANS.find((p) => p.level === 'free').price, 'Free');
  assert.ok(!PLANS.some((p) => /£0\b/.test(p.price)));
});

test('item 15, since 151 (C56): after Make new codes the old codes keep working until Done, so the page offers Keep my old codes, never "stopped working"', () => {
  assert.equal(COACH_AUTH_WORDS.codes.saveFirst, undefined);
  assert.equal(COACH_AUTH_WORDS.codes.keepOld, 'Keep my old codes');
  assert.equal(COACH_AUTH_WORDS.security.makeNewNote, 'Your old codes work until you save new ones.');
});

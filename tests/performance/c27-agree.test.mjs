// Cycle 27, agree (NEXT.md 9 Dec 16:22): B278 (no stray Version 2 after a send), B279 (today's rate typed on the check,
// with where it came from), B290 (New agreement with nobody chosen asks who), B293 (Edit engagement's name as shown),
// B294 (each price labelled on a phone) and B295 ("12 sessions of 60 minutes, every 2 weeks"). The browser check is
// tests/agree/c27-agree.mjs (run-suites `c27-agree`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { statusLine, versionInForce } from '../../src/lib/agreements/duringAgreement.js';
import { builderOpening, rateOf, rateSource, rateSourceWords, rateWords, sendProblems, typedRate } from '../../src/lib/coach/agreementBuilder.js';
import { draftOf as draftFrom } from '../../src/lib/coach/engagementForm.js';
import { sessionsLineWords } from '../../src/lib/coach/model.js';
import { NEW_AGREEMENT_WHO } from '../../src/content/pageLines/coach.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const A = { id: 'a-1', status: 'sent' };

test('B278: the agreement page reads the newest sent or signed version, never a draft written after it', () => {
  const sent = { id: 'v1', agreement_id: 'a-1', version: 1, status: 'sent' };
  const stray = { id: 'v2', agreement_id: 'a-1', version: 2, status: 'draft' };
  assert.equal(versionInForce([sent, stray], 'a-1').id, 'v1');
  assert.equal(statusLine(A, versionInForce([sent, stray], 'a-1')), 'Version 1, not signed yet');
  // Signed wins over a later sent change; a later sent change wins over an older sent one.
  const signed = { id: 'v1', agreement_id: 'a-1', version: 1, status: 'signed', client_signed_at: '2026-12-01T10:00:00Z' };
  assert.equal(versionInForce([signed, { id: 'v2', agreement_id: 'a-1', version: 2, status: 'sent' }], 'a-1').id, 'v1');
  assert.equal(versionInForce([sent, { id: 'v2', agreement_id: 'a-1', version: 2, status: 'sent' }], 'a-1').id, 'v2');
  // A draft never sent is still read while it's all there is.
  assert.equal(versionInForce([{ id: 'v1', agreement_id: 'a-1', version: 1, status: 'draft' }], 'a-1').id, 'v1');
});

test('B278: the builder drafts a next version only when a change was asked for, never after its own send', () => {
  const agreement = { id: 'a-1' };
  const sent = [{ id: 'v1', agreement_id: 'a-1', version: 1, status: 'sent' }];
  // Make a change (state.newVersion): the next version.
  assert.equal(builderOpening({ asked: true, agreement, versions: sent }), 'next');
  // The visit that sent had a draft: nothing more is made.
  assert.equal(builderOpening({ asked: false, hadDraft: true, agreement, versions: sent }), null);
  assert.equal(builderOpening({ asked: true, hadDraft: true, agreement, versions: sent }), null);
  // Opened by its address with nothing to edit and no change asked for: the agreement's own page.
  assert.equal(builderOpening({ asked: false, agreement, versions: sent }), 'page');
  // Not before the whole portal is here; never while a draft exists.
  assert.equal(builderOpening({ asked: false, agreement, versions: sent, whole: false }), null);
  assert.equal(builderOpening({ asked: true, agreement, versions: [...sent, { id: 'v2', agreement_id: 'a-1', version: 2, status: 'draft' }] }), null);
  assert.equal(builderOpening({ asked: true, agreement, draft: { id: 'v2' }, versions: sent }), null);
  // The builder asks it, with Make a change's state, and the page passes it.
  const builder = read('src/pages/coach/agreements/Builder.jsx');
  assert.match(builder, /location\.state\?\.newVersion/);
  assert.match(builder, /builderOpening\(/);
  assert.match(read('src/pages/coach/agreements/AgreementPage.jsx'), /state: \{ newVersion: true \}/);
});

test('B279: a rate typed on the check keeps the day it was typed, said as "Typed by you, Wed 9 Dec"', () => {
  const t = { currency: 'CAD', fxTyped: 1.75, fxTypedOn: '2026-12-09' };
  const r = rateOf(null, 'CAD', typedRate(t));
  assert.equal(r.source, 'typed');
  assert.equal(r.unitsPerGbp, 1.75);
  assert.equal(r.day, '2026-12-09');
  assert.deepEqual(rateSource(r), { kind: 'typed', day: '2026-12-09' });
  assert.equal(rateSourceWords(r, { today: '2026-12-09' }), 'Typed by you, Wed 9 Dec');
  assert.equal(rateWords(1.75, 'CAD'), 'C$1.75 to £1');
  // An older typed rate with no day still says who typed it.
  assert.equal(rateSourceWords(rateOf(null, 'CAD', { typed: 1.7 }), { today: '2026-12-09' }), 'Typed by you');
  // Today's kept rate says nothing.
  assert.equal(rateSourceWords(rateOf({ day: '2026-12-09', rates: { CAD: 1.74 } }, 'CAD', { today: '2026-12-09' }), { today: '2026-12-09' }), '');
});

test('B279: with no kept rate the send points to the check, never to a currency question that may be skipped', () => {
  const p = sendProblems({ currency: 'CAD' }, { rate: rateOf(null, 'CAD') });
  assert.equal(p.length, 1);
  assert.doesNotMatch(p[0], /currency question/);
  assert.match(p[0], /Type today’s rate/);
  // A typed rate sends.
  assert.deepEqual(sendProblems({ currency: 'CAD' }, { rate: rateOf(null, 'CAD', { typed: 1.75 }) }), []);
  // The check's money row offers it in place.
  const builder = read('src/pages/coach/agreements/Builder.jsx');
  assert.match(builder, /function CheckRate\(/);
  assert.match(builder, /Type today’s rate<\/button>/);
  assert.match(builder, /l\.key === 'fee' \? <CheckRate/);
});

test('B290: New agreement with nobody chosen asks "Who is it for?" with New invoice\'s search, then carries on', () => {
  const start = read('src/pages/coach/agreements/AgreementStart.jsx');
  assert.match(start, /<WhoPicker label="Who is it for\?"/);
  assert.match(start, /\/coach\/agreements\/new\?for=\$\{at\}/);
  assert.doesNotMatch(start, /Start an agreement from a client’s or an organisation’s page\./);
  assert.match(NEW_AGREEMENT_WHO, /^[A-Z].*\.$/);
});

test('B293: Edit engagement fills its Name as every screen shows it', () => {
  assert.equal(draftFrom({ id: 'e', kind: 'per_session', name: 'Pay as you go' }).name, 'Per session');
  assert.equal(draftFrom({ id: 'e', kind: 'sessions', name: 'Leadership Sprint' }).name, 'Leadership Sprint');
  assert.equal(draftFrom({ id: 'e', kind: 'sessions', name: null }).name, '');
});

test('B294: on a phone each price on Pricing carries its own label, and a missing price leaves no line', () => {
  const page = read('src/pages/coach/FinancesMore.jsx');
  assert.match(page, /fin-price-label" aria-hidden="true">Organisations </);
  assert.match(page, /fin-price-label" aria-hidden="true">Personally </);
  assert.match(page, /fin-price--none/);
  const css = read('src/pages/coach/finances.css');
  assert.match(css, /\.fin-price-row \.fin-price-label \{ display: inline;/);
  assert.match(css, /\.fin-price-row \.fin-price--none \{ display: none; \}/);
});

test('B295: the engagement fold says its coaching sessions as a sentence', () => {
  assert.equal(sessionsLineWords({ total: 12, minutes: 60, everyWeeks: 2 }), '12 sessions of 60 minutes, every 2 weeks');
  assert.equal(sessionsLineWords({ total: 1, minutes: 90, everyWeeks: 1 }), '1 session of 90 minutes, every week');
  assert.equal(sessionsLineWords({ total: 6, minutes: null, everyWeeks: null }), '6 sessions');
  assert.doesNotMatch(read('src/pages/coach/ClientPage.jsx'), /\$\{sessions\.total\} of \$\{engagement\.default_minutes\} minutes/);
});

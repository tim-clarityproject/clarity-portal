// Cycle 6, h1-addclient (NEXT.md 8 Dec 08:35 and 04:25; BUILD-LIST F17.2, C5-4, C5-5, B82): the lasting unit checks.
//   1  a picker list never fades in: it is solid the moment it shows (design.css .ds-pop)
//   2  Add client's set-up has no "Skip for now": Done finishes, one action per name, the same foot on every path
//   4  Funded by for associates: "Ask Tim to add “…”" lets the set-up finish with the name waiting, the owner's Needs you
//      row is worked out from it, and goes once the organisation is there
//   5  cover asks the coach to tick the client's yes (B82)
//   6  an agreement from a set number of sessions booked "When they book" never asks how often (C5-5)
// The browser side is tests/coach/c6-addclient.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as q from '../../src/lib/agreements/questions.js';
import * as fe from '../../src/lib/agreements/fromEngagement.js';
import { blankTerms } from '../../src/lib/agreements/terms.js';
import { draftOf, draftProblem, engagementRow, setupBlocked } from '../../src/lib/coach/engagementForm.js';
import { askWords, orgAskItems, ownerFirst, waitingWords } from '../../src/lib/coach/orgAsks.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('1: the picker list (.ds-pop) never fades its opacity in, so it is never see-through over the form', () => {
  const css = read('src/components/design/design.css');
  const rule = /\.ui-root \.ds-pop \{([^}]*)\}/.exec(css)?.[1] || '';
  assert.ok(rule, 'the .ds-pop rule is there');
  const transition = /transition:([^;]*);/.exec(rule)?.[1] || '';
  assert.ok(!/opacity/.test(transition), `no opacity in its transition: ${transition}`);
  assert.match(rule, /z-index: var\(--z-pop\)/, 'above panels');
  assert.match(rule, /overflow-y: auto/, 'scrolls inside itself');
  const shown = /\.ui-root \.ds-pop--shown \{([^}]*)\}/.exec(css)?.[1] || '';
  assert.match(shown, /opacity: 1/);
  const list = /\.ui-root \.ds-listbox \{([^}]*)\}/.exec(css)?.[1] || '';
  assert.match(list, /background: var\(--card\)/, 'the list is filled');
});

test('2: the set-up has no "Skip for now"; Done and Make their agreement are its only actions', () => {
  const src = read('src/pages/coach/ClientPanels.jsx');
  const panel = src.slice(src.indexOf('export function AddClientPanel'), src.indexOf('// ---------------------------------------------------------------- Add team'));
  assert.ok(!/>Skip for now</.test(panel) && !/data-action="skip"/.test(panel), 'no Skip for now');
  // B221 (cycle 24): a third Done, the one black button while Funded by waits for the owner.
  assert.equal((panel.match(/data-action="done"/g) || []).length, 3, 'Done (beside Make their agreement, alone, or the waiting set-up\'s own)');
  assert.equal((panel.match(/data-action="make-agreement"/g) || []).length, 1);
  // Done drops a way of invoicing only when the coach never picked one nor typed a price (B29's start); otherwise it
  // says what's missing, so nothing picked is dropped quietly.
  assert.match(panel, /const invoicingUntouched = !eng\.invoicingPicked && eng\.price == null;/);
  // B124 (cycle 7): Per session's own start (invoicingDefault) isn't the coach's pick.
  assert.match(panel, /set=\{\(c\) => setE\('invoicing' in c && !c\.invoicingDefault \? \{ \.\.\.c, invoicingPicked: true \} : c\)\}/);
});

test('4: an associate\'s asked organisation lets the set-up finish, the engagement keeping the name with no organisation', () => {
  const fresh = draftOf(null, { id: 'e1', today: '2026-12-08' });
  const d = { ...fresh, kind: 'ongoing', every: '2', minutes: 60, funder: 'org', orgId: null };
  assert.equal(setupBlocked('pays', { eng: d }), true, 'an organisation chosen, none named');
  const asked = { ...d, fundedText: 'Kestrel Sailing Trust' };
  assert.equal(setupBlocked('pays', { eng: asked }), false, 'asked: Done finishes');
  assert.equal(draftProblem(asked), null);
  const row = engagementRow(asked, null, { coachId: 'assoc', profileId: 'p1', org: null, today: '2026-12-08' });
  assert.equal(row.organisation_id, null);
  assert.equal(row.funded_by, 'Kestrel Sailing Trust');
  assert.equal(askWords('Tim', 'Kestrel Sailing Trust'), 'Ask Tim to add “Kestrel Sailing Trust”');
  assert.match(waitingWords('Tim', 'Kestrel Sailing Trust'), /^Waiting for Tim to add “Kestrel Sailing Trust”\./);
  assert.equal(ownerFirst([{ coach_id: 'a', role: 'associate', first_name: 'Rhys' }, { coach_id: 'o', role: 'owner', first_name: 'Alex', active: true }]), 'Alex');
});

test('4: the owner\'s Needs you row comes from an associate\'s waiting engagement and goes once the organisation exists', () => {
  const coaches = [{ coach_id: 'own', role: 'owner', first_name: 'Alex' }, { coach_id: 'as1', role: 'associate', first_name: 'Rhys', full_name: 'Rhys Evans' }];
  const clients = [{ id: 'p1', name: 'Oriel Stanbury' }, { id: 'p2', name: 'Pell Ashgrove' }];
  const engagements = [
    { id: 'e1', coach_id: 'as1', profile_id: 'p1', funded_by: 'Kestrel Sailing Trust', organisation_id: null, status: 'active', created_at: '2026-12-08T09:00:00Z' },
    { id: 'e2', coach_id: 'as1', profile_id: 'p2', funded_by: 'kestrel sailing  trust', organisation_id: null, status: 'active', created_at: '2026-12-08T09:30:00Z' },
    { id: 'e3', coach_id: 'own', profile_id: 'p2', funded_by: 'Owner Typed Ltd', organisation_id: null, status: 'active' }, // the owner's own: never asked of themself
    { id: 'e4', coach_id: 'as1', profile_id: 'p2', funded_by: 'Harbour Rowing', organisation_id: 'hr', status: 'active' }, // linked already
    { id: 'e5', coach_id: 'as1', profile_id: 'p2', funded_by: 'Gone Ltd', organisation_id: null, status: 'ended' },
  ];
  const items = orgAskItems({ engagements, organisations: [{ id: 'hr', name: 'Harbour Rowing' }], coaches, clients, myCoachId: 'own', today: '2026-12-08' });
  assert.equal(items.length, 1, JSON.stringify(items.map((i) => i.title)));
  assert.equal(items[0].kind, 'org_ask');
  assert.equal(items[0].title, 'Rhys asked you to add “Kestrel Sailing Trust”');
  assert.equal(items[0].line, 'It funds 2 clients’ coaching.');
  assert.deepEqual(items[0].data.engagementIds, ['e1', 'e2']);
  assert.equal(items[0].when, 'Today');
  const one = orgAskItems({ engagements: engagements.slice(0, 1), coaches, clients, myCoachId: 'own', today: '2026-12-08' });
  assert.equal(one[0].line, 'It funds Oriel Stanbury’s coaching.');
  // Once the owner adds it (any case), the row goes.
  assert.equal(orgAskItems({ engagements, organisations: [{ id: 'k', name: 'KESTREL SAILING TRUST' }], coaches, clients, myCoachId: 'own', today: '2026-12-08' }).length, 0);
});

test('4: an associate\'s Send a tool hides Someone new and says once who they can send to', () => {
  const src = read('src/pages/coach/SendTool.jsx');
  assert.match(src, /\.\.\.\(isOwner \? \[\{ value: NEW, label: GUEST_WORDS\.someoneNew \}\] : \[\]\)/);
  assert.match(src, /!isOwner && !noClients && <p className="cc-note" data-part="who-can">\{GUEST_WORDS\.associateCan\}<\/p>/);
  assert.match(read('src/lib/coach/guestLinkWords.js'), /associateCan: 'You can send to your clients and leads\.'/);
});

test('5 (B82): cover asks the coach to tick the client\'s yes, and starts only once ticked', () => {
  const src = read('src/pages/coach/Settings.jsx');
  assert.match(src, /`Ask \$\{whoFirst\} first, then tick when they’ve said yes\.`/); // B243 (cycle 25): its full stop
  assert.match(src, /`\$\{coverFirst \? coverFirst : 'They'\} said yes`/);
  assert.match(src, /client_agreed_at: draft\.said_yes \? new Date\(\)\.toISOString\(\) : null/);
  assert.ok(!/The client is asked first/.test(src), 'the old line has gone');
});

test('6 (C5-5): a set number of sessions booked "When they book" carries "As we agree" and never asks how often', () => {
  const start = () => ({ ...q.asQuestionnaire({ ...blankTerms('sessions'), startsOn: '2027-01-04', clientFirst: 'Oriel' }) });
  const london = { id: 'p1', name: 'Oriel Stanbury', time_zone: 'Europe/London', time_zone_place: 'London, England, UK' };
  const e = { id: 'e1', profile_id: 'p1', kind: 'sessions', sessions_total: 6, every_weeks: null, default_minutes: 60, status: 'active', currency: 'GBP', price_minor: 20000, invoicing: 'per_session', starts_on: '2027-01-04' };
  const t = fe.carryInto(start(), { engagement: e, profile: london, today: '2026-12-08' });
  assert.equal(t.carried.often, 'As we agree');
  assert.equal(t.rhythm, 'As we agree');
  const opening = fe.openingQuestion(t, q.questionKeys(t));
  assert.ok(!opening.ask.includes('often'), JSON.stringify(opening));
  // C5-4: funded by a name still waiting for the owner, the agreement never says the client pays.
  const waiting = fe.carryInto(start(), { engagement: { ...e, every_weeks: 1, funded_by: 'Kestrel Sailing Trust', organisation_id: null }, profile: london, today: '2026-12-08' });
  assert.equal(waiting.funder, 'org');
  assert.equal(waiting.fundedBy, 'Kestrel Sailing Trust');
  assert.ok(q.questionKeys(waiting).includes('org'), 'which organisation record stays the agreement’s own question');
  // Weekly still says weekly.
  assert.equal(fe.carryInto(start(), { engagement: { ...e, every_weeks: 1 }, profile: london, today: '2026-12-08' }).rhythm, 'Weekly');
});
